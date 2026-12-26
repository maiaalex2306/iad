-- IaD LH: reservation and durable receipts. No CRM data migration or RLS changes.
-- Internal tables are not exposed through PostgREST. Only narrowly scoped RPCs.
create schema if not exists iad_lh_interno;
revoke all on schema iad_lh_interno from public, anon, authenticated;
grant usage on schema iad_lh_interno to authenticated;
create table if not exists iad_lh_interno.recebimentos (
 tenant_id uuid not null,
 entrega_id text not null check (length(entrega_id) between 1 and 128),
 identidade text not null check (identidade ~ '^[a-f0-9]{64}$'),
 reservado_por uuid not null,
 token uuid not null,
 estado text not null check (estado in ('reservado','importado','excluido')),
 conta_id text,
 contato_id text,
 oportunidade_id text,
 tarefa_id text,
 criado_em timestamptz not null default now(),
 concluido_em timestamptz,
 primary key (tenant_id,entrega_id)
);
alter table iad_lh_interno.recebimentos enable row level security;
revoke all on iad_lh_interno.recebimentos from public, anon, authenticated;
create index if not exists lh_recebimentos_identidade on iad_lh_interno.recebimentos(tenant_id,identidade,estado);
-- Existing authoritative auth helpers enforce active profile and tenant.
create or replace function iad_lh_interno.autorizar(p_tenant uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_tenant is null or
   not (public.sou_admin() or coalesce(public.meu_tenant()=p_tenant,false)) or
   not exists(select 1 from public.tenants t where t.id=p_tenant and t.ativo)
 then raise exception 'Empresa ou sessão não autorizada.' using errcode='42501'; end if;
end $$;
revoke all on function iad_lh_interno.autorizar(uuid) from public,anon,authenticated;
create or replace function iad_lh_interno.visivel(p_tenant uuid,p_dono uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select public.sou_admin() or (coalesce(public.meu_tenant()=p_tenant,false)
 and (public.sou_gestor() or p_dono is null or p_dono=auth.uid()))
$$;
revoke all on function iad_lh_interno.visivel(uuid,uuid) from public,anon,authenticated;

create or replace function iad_lh_interno.reservar(p_tenant uuid,p_token uuid,p_grupos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g jsonb; ids text[]; k text; idx int; resultado jsonb:='[]'::jsonb;
 antigo iad_lh_interno.recebimentos%rowtype; dono uuid:=auth.uid(); estado text; refs jsonb;
begin
 perform iad_lh_interno.autorizar(p_tenant);
 if p_token is null or jsonb_typeof(p_grupos) is distinct from 'array' or jsonb_array_length(p_grupos)>500
 then raise exception 'Lote inválido'; end if;
 -- Serializa a decisão de reserva por empresa; a transação não contém chamadas de rede.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('iad_lh:'||p_tenant::text,0));
 for g in select value from jsonb_array_elements(p_grupos) loop
  idx:=(g->>'i')::int;k:=g->>'key';refs:=null;
  select array_agg(distinct x) into ids from jsonb_array_elements_text(g->'ids') x;
  if k is null or k !~ '^[a-f0-9]{64}$' or coalesce(cardinality(ids),0)=0 or cardinality(ids)>500
      or exists(select 1 from unnest(ids) x where x !~ '^[A-Za-z0-9_-]{1,128}$')
  then raise exception 'Identidade ou entrega inválida'; end if;
  if (select count(*) from iad_lh_interno.recebimentos r where r.tenant_id=p_tenant and r.entrega_id=any(ids) and r.estado in ('importado','excluido'))=cardinality(ids) then
    estado:='concluido';
  elsif exists(select 1 from iad_lh_interno.recebimentos r where r.tenant_id=p_tenant and
      (r.identidade=k or r.entrega_id=any(ids)) and r.estado='reservado'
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
    else estado:='reservado'; end if;
    if estado='reservado' then
      insert into iad_lh_interno.recebimentos(tenant_id,entrega_id,identidade,reservado_por,token,estado)
      select p_tenant,x,k,dono,p_token,'reservado' from unnest(ids) x
      on conflict(tenant_id,entrega_id) do nothing;
    end if;
  end if;
  resultado:=resultado||jsonb_build_array(jsonb_build_object('i',idx,'estado',estado,'refs',refs));
 end loop;
 return resultado;
end $$;
revoke all on function iad_lh_interno.reservar(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function iad_lh_interno.reservar(uuid,uuid,jsonb) to authenticated;

create or replace function iad_lh_interno.concluir(p_tenant uuid,p_token uuid,p_grupos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g jsonb; ids text[]; k text; idx int; dono uuid:=auth.uid(); destino text; resultado jsonb:='[]'::jsonb; estado text;
begin
 perform iad_lh_interno.autorizar(p_tenant);
 if p_token is null or jsonb_typeof(p_grupos) is distinct from 'array' or jsonb_array_length(p_grupos)>500
 then raise exception 'Lote inválido'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('iad_lh:'||p_tenant::text,0));
 for g in select value from jsonb_array_elements(p_grupos) loop
  idx:=(g->>'i')::int;k:=g->>'key';destino:=g->>'destino';
  select array_agg(distinct x) into ids from jsonb_array_elements_text(g->'ids') x;
  if k is null or k !~ '^[a-f0-9]{64}$' or coalesce(cardinality(ids),0)=0 or cardinality(ids)>500
      or destino not in ('importado','excluido') then raise exception 'Conclusão inválida';end if;
  if (select count(*) from iad_lh_interno.recebimentos r where r.tenant_id=p_tenant and r.entrega_id=any(ids) and
        (r.estado in ('importado','excluido') or (r.identidade=k and r.estado='reservado' and r.reservado_por=dono and r.token=p_token)))<>cardinality(ids) then
    estado:='sem_reserva';
  elsif destino='importado' and not exists(select 1 from public.contas a
     join public.contatos c on c.conta_id=a.id and c.tenant_id=a.tenant_id
     join public.oportunidades o on o.conta_id=a.id and o.tenant_id=a.tenant_id
     where a.tenant_id=p_tenant and a.id=g->>'conta' and c.id=g->>'contato' and o.id=g->>'op'
     and (nullif(g->>'tarefa','') is null or exists(select 1 from public.tarefas t where t.tenant_id=p_tenant and t.id=g->>'tarefa' and t.oportunidade_id=o.id))) then
    estado:='sem_prova';
  else
    update iad_lh_interno.recebimentos r set estado=destino,concluido_em=now(),
      conta_id=g->>'conta',contato_id=g->>'contato',oportunidade_id=g->>'op',tarefa_id=g->>'tarefa'
    where r.tenant_id=p_tenant and r.entrega_id=any(ids) and r.identidade=k and r.estado='reservado'
      and r.reservado_por=dono and r.token=p_token;
    estado:='concluido';
  end if;
  resultado:=resultado||jsonb_build_array(jsonb_build_object('i',idx,'estado',estado));
 end loop;
 return resultado;
end $$;
revoke all on function iad_lh_interno.concluir(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function iad_lh_interno.concluir(uuid,uuid,jsonb) to authenticated;
create or replace function public.iad_lh_reservar(p_tenant uuid,p_token uuid,p_grupos jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select iad_lh_interno.reservar(p_tenant,p_token,p_grupos)
$$;
create or replace function public.iad_lh_concluir(p_tenant uuid,p_token uuid,p_grupos jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select iad_lh_interno.concluir(p_tenant,p_token,p_grupos)
$$;
revoke all on function public.iad_lh_reservar(uuid,uuid,jsonb) from public,anon,authenticated;
revoke all on function public.iad_lh_concluir(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.iad_lh_reservar(uuid,uuid,jsonb) to authenticated;
grant execute on function public.iad_lh_concluir(uuid,uuid,jsonb) to authenticated;
