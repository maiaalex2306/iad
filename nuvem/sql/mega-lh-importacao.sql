-- Reutiliza recibos LH existentes; não cria segundo importador.
alter table iad_gestao_interno.lh_entradas add constraint lh_entrada_unica_tenant unique(tenant_id,entrega_id);
alter table iad_gestao_interno.lh_entradas add column baixado_em timestamptz;

-- Carteira própria Finder: mesmo registro durável, sem duplicar payload.
alter table iad_gestao_interno.lh_entradas
 add column finder_etapa text not null default 'revisao' check(finder_etapa in ('revisao','pipeline','nutricao')),
 add column finder_notas text not null default '',
 add column finder_proximo text not null default '',
 add column finder_rev bigint not null default 0,
 add column finder_indicacao_id uuid references iad_gestao_interno.finder_entradas(id);
create function public.iad_finder_carteira_lh(p_etapa text default 'todas',p_offset int default 0)
returns table(conexao_id uuid,entrega_id text,dados jsonb,etapa text,notas text,proximo text,rev bigint,indicacao_id uuid,baixado boolean)
language plpgsql stable security definer set search_path='' as $f$
declare m iad_gestao_interno.finder_membros;
begin
 m:=iad_gestao_interno.finder_identidade();
 if m.usuario_id is null then raise exception 'Finder não autorizado' using errcode='42501';end if;
 if p_etapa not in ('todas','revisao','pipeline','nutricao') or p_etapa is null then raise exception 'Filtro inválido' using errcode='22023';end if;
 return query select e.conexao_id,e.entrega_id,e.dados,e.finder_etapa,e.finder_notas,e.finder_proximo,e.finder_rev,e.finder_indicacao_id,e.baixado_em is not null
 from iad_gestao_interno.lh_entradas e join iad_gestao_interno.conexoes c on c.id=e.conexao_id and c.tenant_id=e.tenant_id
 where e.tenant_id=m.tenant_id and c.escopo='finder' and c.canal='lh' and c.responsavel=m.finder_id
 and (p_etapa='todas' or e.finder_etapa=p_etapa)
 order by e.recebido_em desc,e.entrega_id,e.conexao_id limit 101 offset greatest(coalesce(p_offset,0),0);
end $f$;
create function public.iad_finder_carteira_salvar(p_conexao uuid,p_entrega text,p_rev bigint,p_etapa text,p_notas text,p_proximo text)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare m iad_gestao_interno.finder_membros;n int;
begin
 m:=iad_gestao_interno.finder_identidade();if m.usuario_id is null then raise exception 'Finder não autorizado' using errcode='42501';end if;
 if p_etapa not in ('revisao','pipeline','nutricao') or p_etapa is null or p_rev is null or length(coalesce(p_notas,''))>16000 or length(coalesce(p_proximo,''))>1000 then raise exception 'Dados inválidos' using errcode='22023';end if;
 update iad_gestao_interno.lh_entradas e set finder_etapa=p_etapa,finder_notas=coalesce(p_notas,''),finder_proximo=coalesce(p_proximo,''),finder_rev=e.finder_rev+1
 from iad_gestao_interno.conexoes c
 where e.conexao_id=p_conexao and e.entrega_id=p_entrega and e.tenant_id=m.tenant_id and e.finder_rev=p_rev
 and c.id=e.conexao_id and c.tenant_id=e.tenant_id and c.escopo='finder' and c.canal='lh' and c.responsavel=m.finder_id;
 get diagnostics n=row_count;return jsonb_build_object('estado',case when n=1 then 'ok' else 'conflito_ou_inacessivel' end);
end $f$;
create function public.iad_finder_carteira_encaminhar(p_conexao uuid,p_entrega text,p_rev bigint,p_titulo text,p_empresa text,p_contato text,p_email text,p_telefone text,p_dossie text)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare m iad_gestao_interno.finder_membros;e iad_gestao_interno.lh_entradas;i uuid;
begin
 m:=iad_gestao_interno.finder_identidade();if m.usuario_id is null then raise exception 'Finder não autorizado' using errcode='42501';end if;
 select x.* into e from iad_gestao_interno.lh_entradas x join iad_gestao_interno.conexoes c on c.id=x.conexao_id and c.tenant_id=x.tenant_id
 where x.conexao_id=p_conexao and x.entrega_id=p_entrega and x.tenant_id=m.tenant_id and c.escopo='finder' and c.canal='lh' and c.responsavel=m.finder_id for update of x;
 if not found then return jsonb_build_object('estado','inacessivel');end if;
 if e.finder_indicacao_id is not null then return jsonb_build_object('estado','ok','id',e.finder_indicacao_id);end if;
 if e.finder_rev is distinct from p_rev or e.finder_etapa<>'pipeline' then return jsonb_build_object('estado','conflito_ou_revisao');end if;
 if length(coalesce(p_dossie,''))>200000 or length(coalesce(p_contato,''))>200 or length(coalesce(p_email,''))>254 or length(coalesce(p_telefone,''))>40 then raise exception 'Dados inválidos' using errcode='22023';end if;
 i:=gen_random_uuid();
 insert into iad_gestao_interno.finder_entradas(id,tenant_id,finder_id,usuario_id,titulo,empresa,contato,email,telefone,notas)
 values(i,m.tenant_id,m.finder_id,m.usuario_id,btrim(p_titulo),btrim(p_empresa),coalesce(p_contato,''),coalesce(p_email,''),coalesce(p_telefone,''),concat_ws(E'\n','Origem LH: '||p_conexao::text||' / '||p_entrega,coalesce(p_dossie,''),e.finder_notas,'Próxima ação: '||e.finder_proximo));
 update iad_gestao_interno.lh_entradas set finder_indicacao_id=i,finder_rev=finder_rev+1 where conexao_id=p_conexao and entrega_id=p_entrega;
 return jsonb_build_object('estado','ok','id',i);
end $f$;
revoke all on function public.iad_finder_carteira_lh(text,int),public.iad_finder_carteira_salvar(uuid,text,bigint,text,text,text),public.iad_finder_carteira_encaminhar(uuid,text,bigint,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.iad_finder_carteira_lh(text,int),public.iad_finder_carteira_salvar(uuid,text,bigint,text,text,text),public.iad_finder_carteira_encaminhar(uuid,text,bigint,text,text,text,text,text,text) to authenticated;

create function iad_gestao_interno.lh_pode_importar(p_usuario uuid,p_tenant uuid,p_conexao uuid,p_destino uuid)
returns boolean language sql stable security definer set search_path='' as $f$
 select exists(select 1 from public.perfis p join public.tenants t on t.id=p_tenant and t.ativo
 join iad_gestao_interno.conexoes c on c.id=p_conexao and c.tenant_id=t.id and c.ativo and c.canal='lh'
 where p.id=p_usuario and p.ativo and p.papel in ('admin','gestor','usuario')
 and c.escopo<>'finder' and (p.papel='admin' or p.tenant_id=t.id)
 and (case when p_destino is not null then p.id=p_destino
 when c.escopo='empresa' then p.papel in ('admin','gestor')
 when c.escopo='usuario' then p.id=c.responsavel
 else false end))
$f$;
revoke all on function iad_gestao_interno.lh_pode_importar(uuid,uuid,uuid,uuid) from public,anon,authenticated;
create function public.iad_lh_conexoes_importaveis(p_tenant uuid)
returns table(id uuid,nome text,pendentes bigint)
language sql stable security definer set search_path='' as $f$
 select c.id,c.nome,count(*) from iad_gestao_interno.lh_entradas e join iad_gestao_interno.conexoes c on c.id=e.conexao_id
 where e.tenant_id=p_tenant and e.baixado_em is null and iad_gestao_interno.lh_pode_importar(auth.uid(),e.tenant_id,e.conexao_id,e.destino)
 group by c.id,c.nome order by c.nome,c.id
$f$;
create function public.iad_lh_importaveis(p_tenant uuid,p_conexao uuid)
returns table(entrega_id text,dados jsonb)
language sql stable security definer set search_path='' as $f$
 select e.entrega_id,e.dados from iad_gestao_interno.lh_entradas e
 where e.tenant_id=p_tenant and e.conexao_id=p_conexao and e.baixado_em is null
 and iad_gestao_interno.lh_pode_importar(auth.uid(),e.tenant_id,e.conexao_id,e.destino)
 order by e.recebido_em,e.entrega_id limit 100
$f$;
-- Baixa somente de entregas reservadas/concluídas pelo importador autorizado.
-- O segredo sai exclusivamente para Edge Function com service_role.
create function public.iad_lh_baixa_resolver(p_usuario uuid,p_conexao uuid,p_ids text[])
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare c iad_gestao_interno.conexoes; chave text; total int;
begin
 if coalesce(cardinality(p_ids),0) not between 1 and 500 or exists(select 1 from unnest(p_ids) x where x is null or x!~'^[A-Za-z0-9-]{1,128}$') then return null;end if;
 select * into c from iad_gestao_interno.conexoes where id=p_conexao and ativo and canal='lh';
 if not found or c.segredo_id is null then return null;end if;
 if c.escopo='finder' then
  if public.iad_lh_conexao_resolver(p_usuario,p_conexao) is null or not exists(select 1 from public.perfis where id=p_usuario and papel='finder') then return null;end if;
  select count(*) into total from iad_gestao_interno.lh_entradas e where e.conexao_id=c.id and e.tenant_id=c.tenant_id and e.entrega_id=any(p_ids) and e.finder_rev>0 and e.finder_etapa in ('pipeline','nutricao');
 else
 select count(*) into total from iad_gestao_interno.lh_entradas e join iad_lh_interno.recebimentos r on r.tenant_id=e.tenant_id and r.entrega_id=e.entrega_id
 where e.conexao_id=c.id and e.tenant_id=c.tenant_id and e.entrega_id=any(p_ids) and r.reservado_por=p_usuario and r.estado in ('importado','excluido')
 and iad_gestao_interno.lh_pode_importar(p_usuario,e.tenant_id,e.conexao_id,e.destino);
 end if;
 if total<>(select count(distinct x) from unnest(p_ids) x) then return null;end if;
 select decrypted_secret into chave from vault.decrypted_secrets where id=c.segredo_id;
 if coalesce(chave,'')='' then return null;end if;
 return jsonb_build_object('tenant',c.tenant_id,'conexao',c.id,'escopo',c.escopo,'chave',chave);
end $f$;
create function public.iad_lh_baixa_confirmar(p_usuario uuid,p_conexao uuid,p_ids text[])
returns jsonb language plpgsql security definer set search_path='' as $f$
declare n int;
begin
 if public.iad_lh_baixa_resolver(p_usuario,p_conexao,p_ids) is null then raise exception 'Baixa não autorizada' using errcode='42501';end if;
 update iad_gestao_interno.lh_entradas set baixado_em=coalesce(baixado_em,now()) where conexao_id=p_conexao and entrega_id=any(p_ids);
 get diagnostics n=row_count;return jsonb_build_object('estado','ok','confirmados',n);
end $f$;
revoke all on function public.iad_lh_conexoes_importaveis(uuid),public.iad_lh_importaveis(uuid,uuid),public.iad_lh_baixa_resolver(uuid,uuid,text[]),public.iad_lh_baixa_confirmar(uuid,uuid,text[]) from public,anon,authenticated;
grant execute on function public.iad_lh_conexoes_importaveis(uuid),public.iad_lh_importaveis(uuid,uuid) to authenticated;
grant execute on function public.iad_lh_baixa_resolver(uuid,uuid,text[]),public.iad_lh_baixa_confirmar(uuid,uuid,text[]) to service_role;
create or replace function iad_lh_interno.reservar(p_tenant uuid,p_token uuid,p_grupos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g jsonb; ids text[]; k text; idx int; resultado jsonb:='[]'::jsonb; chaves_conta text[]; chave_pessoa text;
 antigo iad_lh_interno.recebimentos%rowtype; dono uuid:=auth.uid(); estado text; refs jsonb;
begin
 perform iad_lh_interno.autorizar(p_tenant);
 if p_token is null or jsonb_typeof(p_grupos) is distinct from 'array' or jsonb_array_length(p_grupos)>500
 then raise exception 'Lote inválido'; end if;
 -- Serializa a decisão de reserva por empresa; a transação não contém chamadas de rede.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('iad_lh:'||p_tenant::text,0));
 for g in select value from jsonb_array_elements(p_grupos) loop
  idx:=(g->>'i')::int;k:=g->>'key';refs:=null;
  chave_pessoa:=nullif(g->>'pessoa','');
  select coalesce(array_agg(distinct x),'{}'::text[]) into chaves_conta from jsonb_array_elements_text(coalesce(g->'contaKeys','[]'::jsonb)) x;
  if cardinality(chaves_conta)>3 or exists(select 1 from unnest(chaves_conta) x where x !~ '^[a-f0-9]{64}$') or (chave_pessoa is not null and chave_pessoa !~ '^[a-f0-9]{64}$') then raise exception 'Chaves de concorrência inválidas';end if;
  select array_agg(distinct x) into ids from jsonb_array_elements_text(g->'ids') x;
  if k is null or k !~ '^[a-f0-9]{64}$' or coalesce(cardinality(ids),0)=0 or cardinality(ids)>500
      or exists(select 1 from unnest(ids) x where x !~ '^[A-Za-z0-9_-]{1,128}$')
  then raise exception 'Identidade ou entrega inválida'; end if;
  if exists(select 1 from iad_gestao_interno.lh_entradas e where e.tenant_id=p_tenant and e.entrega_id=any(ids) and not iad_gestao_interno.lh_pode_importar(dono,e.tenant_id,e.conexao_id,e.destino)) then raise exception 'Entrega fora da carteira autorizada' using errcode='42501';end if;
  -- Reconcilia somente reservas cuja prova específica já está gravada. Não expira
  -- reservas sem prova: uma fila CAS ainda pode entregar alterações legítimas.
  with provados as (
    select r.entrega_id, iad_lh_interno.prova_entrega(p_tenant,r.entrega_id,r.identidade,r.token) as prova
    from iad_lh_interno.recebimentos r
    where r.tenant_id=p_tenant and r.entrega_id=any(ids) and r.identidade=k and r.estado='reservado'
  )
  update iad_lh_interno.recebimentos r set estado='importado',concluido_em=now(),
    conta_id=p.prova->>'conta',contato_id=p.prova->>'contato',oportunidade_id=p.prova->>'op',tarefa_id=nullif(p.prova->>'tarefa','')
  from provados p where r.tenant_id=p_tenant and r.entrega_id=p.entrega_id and p.prova is not null;
  if (select count(*) from iad_lh_interno.recebimentos r where r.tenant_id=p_tenant and r.entrega_id=any(ids) and r.estado in ('importado','excluido'))=cardinality(ids) then
    estado:='concluido';
  elsif exists(select 1 from iad_lh_interno.recebimentos r where r.tenant_id=p_tenant and
      (r.identidade=k or r.entrega_id=any(ids) or r.conta_chaves && chaves_conta or (chave_pessoa is not null and r.pessoa_chave=chave_pessoa)) and r.estado='reservado'
      and (r.reservado_por<>dono or r.token<>p_token)) then
    estado:='ocupado';
  elsif exists(select 1 from iad_lh_interno.recebimentos r where r.tenant_id=p_tenant and
      r.entrega_id=any(ids) and r.identidade<>k) then
    estado:='revisar';
  else
    select * into antigo from iad_lh_interno.recebimentos r
      where r.tenant_id=p_tenant and r.identidade=k and r.estado='importado'
      order by r.concluido_em desc limit 1;
    if found then
      -- A identidade já importada é reconciliada, mas nunca se devolve
      -- uma referência que as permissões atuais não permitem acessar.
      if not exists(select 1 from public.contas a join public.contatos c on c.conta_id=a.id and c.tenant_id=a.tenant_id
          join public.oportunidades o on o.conta_id=a.id and o.tenant_id=a.tenant_id
          where a.tenant_id=p_tenant and a.id=antigo.conta_id and c.id=antigo.contato_id and o.id=antigo.oportunidade_id
          and iad_lh_interno.visivel(p_tenant,a.dono_id) and iad_lh_interno.visivel(p_tenant,c.dono_id) and iad_lh_interno.visivel(p_tenant,o.dono_id)) then
        estado:='revisar';
      else
        refs:=jsonb_build_object('conta',antigo.conta_id,'contato',antigo.contato_id,'op',antigo.oportunidade_id);
        estado:='reservado';
      end if;
    elsif exists(select 1 from iad_lh_interno.recebimentos r join public.contas a on a.tenant_id=r.tenant_id and a.id=r.conta_id
      where r.tenant_id=p_tenant and r.estado='importado' and (r.conta_chaves && chaves_conta or (chave_pessoa is not null and r.pessoa_chave=chave_pessoa))
      and not iad_lh_interno.visivel(p_tenant,a.dono_id)) then
      estado:='revisar'; -- não duplicar uma conta oculta pela política de acesso
    else estado:='reservado'; end if;
    if estado='reservado' then
      insert into iad_lh_interno.recebimentos(tenant_id,entrega_id,identidade,reservado_por,token,estado,conta_chaves,pessoa_chave)
      select p_tenant,x,k,dono,p_token,'reservado',chaves_conta,chave_pessoa from unnest(ids) x
      on conflict(tenant_id,entrega_id) do nothing;
    end if;
  end if;
  resultado:=resultado||jsonb_build_array(jsonb_build_object('i',idx,'estado',estado,'refs',refs));
 end loop;
 return resultado;
end $$;
revoke all on function iad_lh_interno.reservar(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function iad_lh_interno.reservar(uuid,uuid,jsonb) to authenticated;



create or replace function public.iad_lh_distribuir(p_tenant uuid,p_conexao uuid,p_entrega text,p_anterior uuid,p_destino uuid)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare e iad_gestao_interno.lh_entradas;
begin
 if not coalesce(iad_gestao_interno.gestor_tenant(p_tenant),false) then raise exception 'Acesso não autorizado' using errcode='42501';end if;
 if exists(select 1 from iad_gestao_interno.conexoes c where c.id=p_conexao and c.tenant_id=p_tenant and c.escopo='finder') then return jsonb_build_object('estado','carteira_finder');end if;
 if not exists(select 1 from public.perfis where id=p_destino and tenant_id=p_tenant and ativo and papel in ('gestor','usuario')) then raise exception 'Destino inválido' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('iad_lh:'||p_tenant::text,0));
 select * into e from iad_gestao_interno.lh_entradas where tenant_id=p_tenant and conexao_id=p_conexao and entrega_id=p_entrega for update;
 if not found or e.destino is distinct from p_anterior then return jsonb_build_object('estado','conflito_ou_inacessivel');end if;
 if e.destino is distinct from p_destino and exists(select 1 from iad_lh_interno.recebimentos r where r.tenant_id=p_tenant and r.entrega_id=p_entrega) then return jsonb_build_object('estado','importacao_iniciada');end if;
 if e.destino is distinct from p_destino then
 update iad_gestao_interno.lh_entradas set destino=p_destino,distribuido_por=auth.uid(),distribuido_em=now() where conexao_id=p_conexao and entrega_id=p_entrega;
 end if;
 return jsonb_build_object('estado','ok');
end $f$;
revoke all on function public.iad_lh_distribuir(uuid,uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.iad_lh_distribuir(uuid,uuid,text,uuid,uuid) to authenticated;
