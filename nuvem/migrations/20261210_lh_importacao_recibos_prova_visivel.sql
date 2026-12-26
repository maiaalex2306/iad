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
     and iad_lh_interno.visivel(p_tenant,a.dono_id) and iad_lh_interno.visivel(p_tenant,c.dono_id) and iad_lh_interno.visivel(p_tenant,o.dono_id)
     and (nullif(g->>'tarefa','') is null or exists(select 1 from public.tarefas t where t.tenant_id=p_tenant and t.id=g->>'tarefa' and t.oportunidade_id=o.id and t.contato_id=c.id and iad_lh_interno.visivel(p_tenant,t.dono_id)))) then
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
