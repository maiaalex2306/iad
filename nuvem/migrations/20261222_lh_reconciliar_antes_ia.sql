-- Reconcilia somente IDs recebidos pelo cliente autorizado, com prova persistida.
create or replace function iad_lh_interno.reconciliar(p_tenant uuid,p_ids text[])
returns text[] language plpgsql security definer set search_path='' as $$
declare ator uuid:=auth.uid(); resultado text[];
begin
 perform iad_lh_interno.autorizar(p_tenant);
 if coalesce(cardinality(p_ids),0)>500 or exists(select 1 from unnest(p_ids) x where x is null or x !~ '^[A-Za-z0-9_-]{1,128}$') then raise exception 'IDs LH inválidos';end if;
 if exists(select 1 from iad_gestao_interno.lh_entradas e where e.tenant_id=p_tenant and e.entrega_id=any(p_ids) and not iad_gestao_interno.lh_pode_importar(ator,e.tenant_id,e.conexao_id,e.destino)) then raise exception 'Entrega fora da carteira autorizada' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('iad_lh:'||p_tenant::text,0));
 with provados as (
  select r.entrega_id,iad_lh_interno.prova_entrega(p_tenant,r.entrega_id,r.identidade,r.token) prova
  from iad_lh_interno.recebimentos r where r.tenant_id=p_tenant and r.entrega_id=any(p_ids) and r.estado='reservado'
   and (r.reservado_por=ator or public.sou_admin() or public.sou_gestor())
 )
 update iad_lh_interno.recebimentos r set estado='importado',concluido_em=now(),conta_id=p.prova->>'conta',contato_id=p.prova->>'contato',oportunidade_id=p.prova->>'op',tarefa_id=nullif(p.prova->>'tarefa','')
 from provados p where r.tenant_id=p_tenant and r.entrega_id=p.entrega_id and r.estado='reservado' and p.prova is not null;
 select coalesce(array_agg(r.entrega_id order by r.entrega_id),'{}'::text[]) into resultado
 from iad_lh_interno.recebimentos r where r.tenant_id=p_tenant and r.entrega_id=any(p_ids) and r.estado in ('importado','excluido')
 and (r.reservado_por=ator or public.sou_admin() or public.sou_gestor() or exists(select 1 from iad_gestao_interno.lh_entradas e where e.tenant_id=p_tenant and e.entrega_id=r.entrega_id and iad_gestao_interno.lh_pode_importar(ator,e.tenant_id,e.conexao_id,e.destino)));
 return resultado;
end $$;
revoke all on function iad_lh_interno.reconciliar(uuid,text[]) from public,anon,authenticated;
grant execute on function iad_lh_interno.reconciliar(uuid,text[]) to authenticated;
create or replace function public.iad_lh_reconciliar(p_tenant uuid,p_ids text[])
returns text[] language sql security invoker set search_path='' as $$select iad_lh_interno.reconciliar(p_tenant,p_ids)$$;
revoke all on function public.iad_lh_reconciliar(uuid,text[]) from public,anon,authenticated;
grant execute on function public.iad_lh_reconciliar(uuid,text[]) to authenticated;
notify pgrst,'reload schema';
