-- Relatório factual de recebimentos LH; sem dados brutos, sem IA e sem gravações.
begin;
create function iad_lh_interno.relatorio_recebimentos(p_tenant uuid,p_de date,p_ate date,p_usuario uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare resultado jsonb; fila jsonb:=null; amplo boolean; ini timestamptz; fim timestamptz;
begin
 perform iad_lh_interno.autorizar(p_tenant);
 if p_de is null or p_ate is null or p_ate<p_de or p_ate-p_de>364 or p_ate>(now() at time zone 'America/Sao_Paulo')::date then
  raise exception 'Período inválido: máximo 365 dias, sem datas futuras' using errcode='22023';
 end if;
 if p_usuario is not null and not public.sou_admin() then raise exception 'Filtro não autorizado' using errcode='42501';end if;
 amplo:=public.sou_admin() or public.sou_gestor();
 ini:=p_de::timestamp at time zone 'America/Sao_Paulo';
 fim:=(p_ate+1)::timestamp at time zone 'America/Sao_Paulo';
 -- A fila original é separada dos recibos de importação (datas e fontes diferentes).
 -- Totais integrais da fila somente para gestores/admin, sem filtro individual.
 if amplo and p_usuario is null then
  select jsonb_build_object('recebidas',count(*),'baixadas',count(*) filter(where baixado_em is not null),'pendentes',count(*) filter(where baixado_em is null))
  into fila from iad_gestao_interno.lh_entradas where tenant_id=p_tenant and recebido_em>=ini and recebido_em<fim;
 end if;
 with vis as materialized (
  select r.estado,r.reservado_por,
   a.id conta,a.nome conta_nome,a.criado_em conta_data,
   c.id contato,c.nome contato_nome,c.criado_em contato_data,
   o.id oportunidade,o.titulo oportunidade_nome,o.criado_em oportunidade_data
  from iad_lh_interno.recebimentos r
  left join public.contas a on a.tenant_id=r.tenant_id and a.id=r.conta_id
  left join public.contatos c on c.tenant_id=r.tenant_id and c.id=r.contato_id
  left join public.oportunidades o on o.tenant_id=r.tenant_id and o.id=r.oportunidade_id
  where r.tenant_id=p_tenant and r.criado_em>=ini and r.criado_em<fim
    and (p_usuario is null or r.reservado_por=p_usuario)
    and (amplo or (r.estado='importado' and a.id is not null and c.id is not null and o.id is not null
       and iad_lh_interno.visivel(p_tenant,a.dono_id) and iad_lh_interno.visivel(p_tenant,c.dono_id) and iad_lh_interno.visivel(p_tenant,o.dono_id))
       or (r.estado<>'importado' and r.reservado_por=auth.uid()))
 ), vinculos as (
  select distinct v.conta id,v.conta_nome nome,v.conta_data criado,'conta' tipo from vis v where v.estado='importado' and v.conta is not null
  union all
  select distinct v.contato,v.contato_nome,v.contato_data,'contato' from vis v where v.estado='importado' and v.contato is not null
  union all
  select distinct v.oportunidade,v.oportunidade_nome,v.oportunidade_data,'oportunidade' from vis v where v.estado='importado' and v.oportunidade is not null
 ), agregado as (
  select tipo,count(*) total,count(*) filter(where criado between p_de and p_ate) novas,
   count(*) filter(where criado<p_de) anteriores,count(*) filter(where criado is null or criado>p_ate) sem_data
  from vinculos group by tipo
 ), amostras as (
  select tipo,id,nome,criado,row_number() over(partition by tipo order by criado desc nulls last,id) ordem from vinculos
 )
 select jsonb_build_object('tenant',p_tenant,'de',p_de,'ate',p_ate,'fila',fila,'escopo',case when p_usuario is not null then 'importador' when amplo then 'empresa' else 'carteira' end,
 'recibos',(select count(*) from vis),'importados',(select count(*) from vis where estado='importado'),
 'reservados',(select count(*) from vis where estado='reservado'),'excluidos',(select count(*) from vis where estado='excluido'),
 'sem_vinculo_completo',(select count(*) from vis where estado='importado' and (conta is null or contato is null or oportunidade is null)),
 'vinculos',coalesce((select jsonb_object_agg(tipo,jsonb_build_object('total',total,'novas',novas,'anteriores',anteriores,'sem_data',sem_data)) from agregado),'{}'::jsonb),
 'amostra',coalesce((select jsonb_agg(jsonb_build_object('tipo',tipo,'id',id,'nome',nome,'criado',criado) order by tipo,ordem) from amostras where ordem<=20),'[]'::jsonb))
 into resultado;
 return resultado;
end $$;
revoke all on function iad_lh_interno.relatorio_recebimentos(uuid,date,date,uuid) from public,anon,authenticated;
grant execute on function iad_lh_interno.relatorio_recebimentos(uuid,date,date,uuid) to authenticated;
create function public.iad_lh_relatorio_recebimentos(p_tenant uuid,p_de date,p_ate date,p_usuario uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$
 select iad_lh_interno.relatorio_recebimentos(p_tenant,p_de,p_ate,p_usuario)
$$;
revoke all on function public.iad_lh_relatorio_recebimentos(uuid,date,date,uuid) from public,anon,authenticated;
grant execute on function public.iad_lh_relatorio_recebimentos(uuid,date,date,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
