-- Gestão integrada: atribuição de origem independente do responsável, e distribuição CAS.
-- Não reclassifica nem transfere a carteira existente.
create unique index iad_finders_tenant_id on public.finders(tenant_id,id);
create unique index iad_ops_tenant_id on public.oportunidades(tenant_id,id);
create table public.finder_origens (
 tenant_id uuid not null,
 oportunidade_id text not null,
 finder_id uuid not null,
 registrado_por uuid not null,
 registrado_em timestamptz not null default now(),
 primary key(tenant_id,oportunidade_id),
 foreign key(tenant_id,finder_id) references public.finders(tenant_id,id) on delete restrict,
 foreign key(tenant_id,oportunidade_id) references public.oportunidades(tenant_id,id) on delete cascade
);
create index iad_finder_origens_carteira on public.finder_origens(tenant_id,finder_id,oportunidade_id);
alter table public.finder_origens enable row level security;
revoke all on public.finder_origens from public,anon,authenticated;
grant select on public.finder_origens to authenticated;
grant select,insert,update on public.finder_origens to service_role;
create policy finder_origens_gestao on public.finder_origens for select to authenticated using (
 (select public.sou_admin()) or ((select public.sou_gestor()) and tenant_id=(select public.meu_tenant()))
);
create schema if not exists iad_gestao_interno;
revoke all on schema iad_gestao_interno from public,anon,authenticated;
create table iad_gestao_interno.historico (
 id bigint generated always as identity primary key,
 tenant_id uuid not null, oportunidade_id text not null, ator uuid not null,
 operacao text not null check(operacao in ('origem','distribuicao')),
 anterior jsonb, novo jsonb not null, em timestamptz not null default now()
);
alter table iad_gestao_interno.historico enable row level security;
revoke all on iad_gestao_interno.historico from public,anon,authenticated;

-- A lista de responsáveis não divulga outros tenants nem credenciais.
create function public.iad_equipe_comercial(p_tenant uuid)
returns table(id uuid,nome text,papel text,ativo boolean)
language sql stable security definer set search_path='' as $f$
 select p.id,p.nome,p.papel,p.ativo from public.perfis p
 where auth.uid() is not null and p.tenant_id=p_tenant and p.papel in ('gestor','usuario','finder')
 and ((select public.sou_admin()) or ((select public.sou_gestor()) and p_tenant=(select public.meu_tenant())))
 order by p.nome,p.id
$f$;
revoke all on function public.iad_equipe_comercial(uuid) from public,anon,authenticated;
grant execute on function public.iad_equipe_comercial(uuid) to authenticated;

-- Origem não altera o proprietário, revisão, histórico comercial ou demais dados.
-- Alteração de origem exige a origem anterior esperada (CAS próprio).
create function public.iad_atribuir_finder(p_tenant uuid,p_oportunidade text,p_finder uuid,p_anterior uuid)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare anterior uuid; u uuid:=auth.uid();
begin
 if u is null or not coalesce((select public.sou_admin()) or ((select public.sou_gestor()) and p_tenant=(select public.meu_tenant())),false) then raise exception 'Acesso não autorizado' using errcode='42501';end if;
 if not exists(select 1 from public.tenants where id=p_tenant and ativo) then raise exception 'Empresa inativa' using errcode='42501';end if;
 perform 1 from public.oportunidades where tenant_id=p_tenant and id=p_oportunidade for update;
 if not found then return jsonb_build_object('estado','inacessivel');end if;
 select finder_id into anterior from public.finder_origens where tenant_id=p_tenant and oportunidade_id=p_oportunidade;
 if anterior is distinct from p_anterior then return jsonb_build_object('estado','conflito');end if;
 if p_finder is null or not exists(select 1 from public.finders where tenant_id=p_tenant and id=p_finder and ativo) then raise exception 'Finder inválido ou inativo' using errcode='42501';end if;
 if anterior is not distinct from p_finder then return jsonb_build_object('estado','ok','finder_id',p_finder);end if;
 insert into public.finder_origens(tenant_id,oportunidade_id,finder_id,registrado_por) values(p_tenant,p_oportunidade,p_finder,u)
 on conflict(tenant_id,oportunidade_id) do update set finder_id=excluded.finder_id,registrado_por=excluded.registrado_por,registrado_em=now();
 insert into iad_gestao_interno.historico(tenant_id,oportunidade_id,ator,operacao,anterior,novo)
 values(p_tenant,p_oportunidade,u,'origem',jsonb_build_object('finder_id',anterior),jsonb_build_object('finder_id',p_finder));
 return jsonb_build_object('estado','ok','finder_id',p_finder);
end $f$;
revoke all on function public.iad_atribuir_finder(uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.iad_atribuir_finder(uuid,text,uuid,uuid) to authenticated;

-- Distribuição explícita, revisão esperada, proprietário ativo da mesma empresa.
-- Não concede acesso implícito a conta, contatos ou tarefas de outro vendedor.
create function public.iad_distribuir_oportunidade(p_tenant uuid,p_oportunidade text,p_revisao bigint,p_destino uuid)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare op public.oportunidades%rowtype; destino public.perfis%rowtype; rev bigint; u uuid:=auth.uid();
begin
 if u is null or not coalesce((select public.sou_admin()) or ((select public.sou_gestor()) and p_tenant=(select public.meu_tenant())),false) then raise exception 'Acesso não autorizado' using errcode='42501';end if;
 if not exists(select 1 from public.tenants where id=p_tenant and ativo) then raise exception 'Empresa inativa' using errcode='42501';end if;
 select * into destino from public.perfis where id=p_destino and tenant_id=p_tenant and ativo and papel in ('usuario','gestor') for share;
 if not found then raise exception 'Responsável inválido ou inativo' using errcode='42501';end if;
 select * into op from public.oportunidades where id=p_oportunidade and tenant_id=p_tenant for update;
 if not found or op.revisao is distinct from p_revisao then return jsonb_build_object('estado','conflito_ou_inacessivel');end if;
 if op.dono_id=p_destino then return jsonb_build_object('estado','ok','revisao',op.revisao);end if;
 if destino.papel='usuario' and coalesce(op.conta_id,'')<>'' and not exists(
   select 1 from public.contas c where c.id=op.conta_id and c.tenant_id=p_tenant and (c.dono_id is null or c.dono_id=p_destino)
 ) then return jsonb_build_object('estado','conta_sem_acesso');end if;
 update public.oportunidades set dono_id=p_destino,dono=coalesce(destino.nome,''),atualizado_em=now()
 where id=p_oportunidade and tenant_id=p_tenant and revisao=p_revisao returning revisao into rev;
 insert into iad_gestao_interno.historico(tenant_id,oportunidade_id,ator,operacao,anterior,novo)
 values(p_tenant,p_oportunidade,u,'distribuicao',jsonb_build_object('dono_id',op.dono_id,'revisao',op.revisao),jsonb_build_object('dono_id',p_destino,'revisao',rev));
 return jsonb_build_object('estado','ok','revisao',rev);
end $f$;
revoke all on function public.iad_distribuir_oportunidade(uuid,text,bigint,uuid) from public,anon,authenticated;
grant execute on function public.iad_distribuir_oportunidade(uuid,text,bigint,uuid) to authenticated;

-- Consulta de carteira gerencial, com origem separada e paginação.
create function public.iad_carteira_gestao(p_tenant uuid,p_filtro text default 'todos',p_finder uuid default null,p_dono uuid default null,p_offset int default 0,p_busca text default '')
returns table(id text,titulo text,etapa text,valor numeric,dono_id uuid,dono text,revisao bigint,finder_id uuid,finder_nome text,nutricao boolean)
language sql stable security invoker set search_path='' as $f$
 select o.id,o.titulo,o.etapa,o.valor,o.dono_id,o.dono,o.revisao,fo.finder_id,f.nome,(o.nutricao is not null)
 from public.oportunidades o left join public.finder_origens fo on fo.tenant_id=o.tenant_id and fo.oportunidade_id=o.id
 left join public.finders f on f.tenant_id=o.tenant_id and f.id=fo.finder_id
 where auth.uid() is not null and o.tenant_id=p_tenant
 and ((select public.sou_admin()) or ((select public.sou_gestor()) and p_tenant=(select public.meu_tenant())))
 and (p_filtro='todos' or (p_filtro='finders' and fo.finder_id is not null) or (p_filtro='sem_finder' and fo.finder_id is null) or (p_filtro='finder' and fo.finder_id=p_finder) or (p_filtro='responsavel' and o.dono_id=p_dono))
 and (coalesce(p_busca,'')='' or strpos(lower(o.titulo),lower(left(p_busca,200)))>0)
 order by o.titulo,o.id limit 101 offset greatest(coalesce(p_offset,0),0)
$f$;
revoke all on function public.iad_carteira_gestao(uuid,text,uuid,uuid,int,text) from public,anon,authenticated;
grant execute on function public.iad_carteira_gestao(uuid,text,uuid,uuid,int,text) to authenticated;
