-- Separar modelo protegido (padrao) do destino padrão de recebimento.
-- Nenhuma oportunidade histórica é atualizada.
begin;
alter table public.pipelines add column recebimento_padrao boolean not null default false;
alter table public.pipelines add constraint pipeline_recebimento_ativo check(not recebimento_padrao or ativo);
create unique index pipelines_recebimento_unico on public.pipelines(tenant_id) where recebimento_padrao;
create function iad_multipipeline_interno.semear_recebimento() returns trigger
language plpgsql set search_path=pg_catalog as $$
begin if new.padrao then new.recebimento_padrao:=true;end if;return new;end $$;
revoke all on function iad_multipipeline_interno.semear_recebimento() from public,anon,authenticated;
create trigger iad_mp_semear_recebimento before insert on public.pipelines for each row execute function iad_multipipeline_interno.semear_recebimento();

create table public.pipeline_campanha_destinos(
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 campanha text not null check(char_length(campanha) between 1 and 300 and campanha=lower(btrim(campanha))),
 pipeline_id uuid not null,
 primary key(tenant_id,campanha),
 foreign key(tenant_id,pipeline_id) references public.pipelines(tenant_id,id)
);
alter table public.pipeline_campanha_destinos enable row level security;
revoke all on public.pipeline_campanha_destinos from public,anon,authenticated;
grant select on public.pipeline_campanha_destinos to authenticated;
create policy pipeline_campanha_destinos_leitura on public.pipeline_campanha_destinos for select to authenticated
using(exists(select 1 from public.pipelines p where p.tenant_id=pipeline_campanha_destinos.tenant_id and p.id=pipeline_campanha_destinos.pipeline_id));
-- Não resolver ambiguidades históricas por suposição.
do $$begin
 if exists(select 1 from public.pipeline_campanha_rotas group by tenant_id,campanha having count(distinct pipeline_id)>1)
 then raise exception 'Campanha com destinos históricos conflitantes; revise antes de migrar';end if;
end $$;
insert into public.pipeline_campanha_destinos(tenant_id,campanha,pipeline_id)
select distinct tenant_id,campanha,pipeline_id from public.pipeline_campanha_rotas;

create function iad_multipipeline_interno.validar_recebimento() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
declare t uuid:=case when tg_op='DELETE' then old.tenant_id else new.tenant_id end;
begin
 if exists(select 1 from public.tenants where id=t) and
 (select count(*) from public.pipelines where tenant_id=t and recebimento_padrao and ativo)<>1
 then raise exception 'A empresa deve ter exatamente um pipeline padrão ativo' using errcode='23514';end if;
 if exists(select 1 from public.pipeline_campanha_destinos d join public.pipelines p on p.tenant_id=d.tenant_id and p.id=d.pipeline_id where d.tenant_id=t and not p.ativo)
 then raise exception 'Remova ou redirecione as campanhas antes de desativar o pipeline' using errcode='23514';end if;
 return null;
end $$;
revoke all on function iad_multipipeline_interno.validar_recebimento() from public,anon,authenticated;
create constraint trigger iad_mp_recebimento_integridade after insert or update or delete on public.pipelines
deferrable initially deferred for each row execute function iad_multipipeline_interno.validar_recebimento();

create function iad_multipipeline_interno.definir_recebimento(p_tenant uuid,p_pipeline uuid,p_anterior uuid) returns uuid
language plpgsql security definer set search_path=pg_catalog as $$
declare v uuid;
begin
 perform iad_multipipeline_interno.autorizar(p_tenant);
 perform pg_advisory_xact_lock(hashtextextended('iad-mp-recebimento:'||p_tenant::text,0));
 select id into v from public.pipelines where tenant_id=p_tenant and recebimento_padrao;
 if v is distinct from p_anterior then raise exception 'Padrão alterado por outro usuário. Atualize.' using errcode='40001';end if;
 perform pg_advisory_xact_lock(hashtextextended('iad-multipipeline:'||p_pipeline::text,0));
 if not exists(select 1 from public.pipelines where tenant_id=p_tenant and id=p_pipeline and ativo) then
 raise exception 'Escolha um pipeline ativo da empresa' using errcode='23514';end if;
 if v=p_pipeline then return v;end if;
 update public.pipelines set recebimento_padrao=false,revisao=revisao+1 where tenant_id=p_tenant and id=v;
 update public.pipelines set recebimento_padrao=true,revisao=revisao+1 where tenant_id=p_tenant and id=p_pipeline;
 return p_pipeline;
end $$;
revoke all on function iad_multipipeline_interno.definir_recebimento(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function iad_multipipeline_interno.definir_recebimento(uuid,uuid,uuid) to authenticated;
create function public.iad_pipeline_definir_recebimento(p_tenant uuid,p_pipeline uuid,p_anterior uuid) returns uuid
language sql security invoker set search_path=pg_catalog as $$select iad_multipipeline_interno.definir_recebimento(p_tenant,p_pipeline,p_anterior)$$;
revoke all on function public.iad_pipeline_definir_recebimento(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.iad_pipeline_definir_recebimento(uuid,uuid,uuid) to authenticated;

create function public.iad_pipeline_campanhas_listar(p_tenant uuid) returns setof public.pipeline_campanha_destinos
language sql stable security invoker set search_path=pg_catalog as $$select * from public.pipeline_campanha_destinos where tenant_id=p_tenant order by campanha$$;
revoke all on function public.iad_pipeline_campanhas_listar(uuid) from public,anon,authenticated;
grant execute on function public.iad_pipeline_campanhas_listar(uuid) to authenticated;

-- Salva o conjunto COMPLETO de exceções de um pipeline, de forma atômica.
-- Esperado contém todo o mapa observado; uma edição concorrente não é sobrescrita.
create function iad_multipipeline_interno.campanhas_salvar(p_tenant uuid,p_pipeline uuid,p_campanhas text[],p_esperado jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare v_atual jsonb; nomes text[];
begin
 perform iad_multipipeline_interno.autorizar(p_tenant);
 if p_campanhas is null or cardinality(p_campanhas)>2000 or exists(select 1 from unnest(p_campanhas) n where n is null or char_length(btrim(n)) not between 1 and 300)
 then raise exception 'Seleção de campanhas inválida' using errcode='22023';end if;
 select coalesce(array_agg(distinct lower(btrim(n))),'{}'::text[]) into nomes from unnest(p_campanhas) n;
 perform pg_advisory_xact_lock(hashtextextended('iad-mp-recebimento:'||p_tenant::text,0));
 perform pg_advisory_xact_lock(hashtextextended('iad-multipipeline:'||p_pipeline::text,0));
 if not exists(select 1 from public.pipelines where tenant_id=p_tenant and id=p_pipeline and ativo)
 then raise exception 'Escolha um pipeline ativo da empresa' using errcode='23514';end if;
 select coalesce(jsonb_object_agg(campanha,pipeline_id::text),'{}'::jsonb) into v_atual from public.pipeline_campanha_destinos where tenant_id=p_tenant;
 if v_atual is distinct from p_esperado then raise exception 'Direcionamentos alterados por outro usuário. Atualize.' using errcode='40001';end if;
 delete from public.pipeline_campanha_rotas r where r.tenant_id=p_tenant and
 ((r.campanha=any(nomes) and r.pipeline_id<>p_pipeline) or
 (not(r.campanha=any(nomes)) and exists(select 1 from public.pipeline_campanha_destinos d where d.tenant_id=p_tenant and d.campanha=r.campanha and d.pipeline_id=p_pipeline)));
 delete from public.pipeline_campanha_destinos where tenant_id=p_tenant and pipeline_id=p_pipeline and not(campanha=any(nomes));
 insert into public.pipeline_campanha_destinos(tenant_id,campanha,pipeline_id)
 select p_tenant,n,p_pipeline from unnest(nomes) n
 on conflict(tenant_id,campanha) do update set pipeline_id=excluded.pipeline_id;
 select coalesce(jsonb_object_agg(campanha,pipeline_id::text),'{}'::jsonb) into v_atual from public.pipeline_campanha_destinos where tenant_id=p_tenant;
 return v_atual;
end $$;
revoke all on function iad_multipipeline_interno.campanhas_salvar(uuid,uuid,text[],jsonb) from public,anon,authenticated;
grant execute on function iad_multipipeline_interno.campanhas_salvar(uuid,uuid,text[],jsonb) to authenticated;
create function public.iad_pipeline_campanhas_salvar(p_tenant uuid,p_pipeline uuid,p_campanhas text[],p_esperado jsonb) returns jsonb
language sql security invoker set search_path=pg_catalog as $$select iad_multipipeline_interno.campanhas_salvar(p_tenant,p_pipeline,p_campanhas,p_esperado)$$;
revoke all on function public.iad_pipeline_campanhas_salvar(uuid,uuid,text[],jsonb) from public,anon,authenticated;
grant execute on function public.iad_pipeline_campanhas_salvar(uuid,uuid,text[],jsonb) to authenticated;

-- Clientes antigos continuam podendo configurar uma coluna de função, mas nunca dividir a campanha entre pipelines.
create or replace function iad_multipipeline_interno.rota_salvar(p_tenant uuid,p_campanha text,p_funcao text,p_pipeline uuid,p_etapa uuid) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare c text:=lower(btrim(p_campanha)); v uuid;
begin
 perform iad_multipipeline_interno.autorizar(p_tenant);
 if c is null or char_length(c) not between 1 and 300 or p_funcao is null or p_funcao not in ('Prospecção','Conexão','Diagnóstico','Benefícios','Proposta','Validação','Fechamento','Venda') then raise exception 'Campanha ou função inválida' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('iad-mp-recebimento:'||p_tenant::text,0));
 if p_pipeline is null and p_etapa is null then
  delete from public.pipeline_campanha_rotas where tenant_id=p_tenant and campanha=c and funcao_comercial=p_funcao;
  if found and not exists(select 1 from public.pipeline_campanha_rotas where tenant_id=p_tenant and campanha=c) then delete from public.pipeline_campanha_destinos where tenant_id=p_tenant and campanha=c;end if;
  return;
 end if;
 if p_pipeline is null or p_etapa is null then raise exception 'Informe pipeline e etapa' using errcode='22023';end if;
 perform pg_advisory_xact_lock_shared(hashtextextended('iad-multipipeline:'||p_pipeline::text,0));
 if not exists(select 1 from public.pipeline_etapas e join public.pipelines p on p.tenant_id=e.tenant_id and p.id=e.pipeline_id where e.tenant_id=p_tenant and e.pipeline_id=p_pipeline and e.id=p_etapa and e.funcao_comercial=p_funcao and e.ativo and p.ativo)
 then raise exception 'Destino incompatível ou indisponível' using errcode='23514';end if;
 select pipeline_id into v from public.pipeline_campanha_destinos where tenant_id=p_tenant and campanha=c;
 if v is not null and v<>p_pipeline then raise exception 'Campanha já direcionada. Atualize o aplicativo para alterar o destino completo.' using errcode='23514';end if;
 insert into public.pipeline_campanha_destinos values(p_tenant,c,p_pipeline) on conflict(tenant_id,campanha) do nothing;
 insert into public.pipeline_campanha_rotas values(p_tenant,c,p_funcao,p_pipeline,p_etapa)
 on conflict(tenant_id,campanha,funcao_comercial) do update set pipeline_id=excluded.pipeline_id,etapa_id=excluded.etapa_id;
end $$;

-- Regra única no servidor para LH, CSV e demais inserções sem destino explícito.
create or replace function iad_multipipeline_interno.rota_nova_oportunidade() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
declare p uuid; e uuid; c text:=lower(btrim(new.campanha));
begin
 if new.pipeline_id is not null or new.etapa_id is not null then return new;end if;
 if new.etapa is null or new.etapa not in ('Prospecção','Conexão','Diagnóstico','Benefícios','Proposta','Validação','Fechamento','Venda') then return new;end if;
 perform pg_advisory_xact_lock_shared(hashtextextended('iad-mp-recebimento:'||new.tenant_id::text,0));
 select pipeline_id into p from public.pipeline_campanha_destinos where tenant_id=new.tenant_id and campanha=c;
 if p is null then select id into p from public.pipelines where tenant_id=new.tenant_id and recebimento_padrao and ativo;end if;
 if p is null then raise exception 'Pipeline padrão de recebimento indisponível' using errcode='23514';end if;
 perform pg_advisory_xact_lock_shared(hashtextextended('iad-multipipeline:'||p::text,0));
 if not exists(select 1 from public.pipelines where tenant_id=new.tenant_id and id=p and ativo) then raise exception 'Pipeline de recebimento indisponível' using errcode='23514';end if;
 -- Preservar configuração de coluna específica preexistente, se compatível.
 select r.etapa_id into e from public.pipeline_campanha_rotas r join public.pipeline_etapas s on s.tenant_id=r.tenant_id and s.pipeline_id=r.pipeline_id and s.id=r.etapa_id where r.tenant_id=new.tenant_id and r.campanha=c and r.pipeline_id=p and r.funcao_comercial=new.etapa and s.ativo and s.funcao_comercial=new.etapa;
 if e is null then
  select id into e from public.pipeline_etapas where tenant_id=new.tenant_id and pipeline_id=p and ativo and funcao_comercial=new.etapa order by ordem limit 1;
 end if;
 if e is null and new.etapa<>'Venda' then
  select id into e from public.pipeline_etapas where tenant_id=new.tenant_id and pipeline_id=p and ativo and tipo='aberta' order by ordem limit 1;
 end if;
 if e is null then raise exception 'Nenhuma etapa de entrada válida' using errcode='23514';end if;
 new.pipeline_id:=p;new.etapa_id:=e;return new;
end $$;
-- Backfill depois de todo DDL: evita eventos pendentes de constraint triggers.
update public.pipelines set recebimento_padrao=true where padrao;
notify pgrst,'reload schema';
commit;
