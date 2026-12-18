-- Recibo específico da entrega, não apenas existência de uma conta.
create or replace function iad_lh_interno.prova_entrega(p_tenant uuid,p_entrega text,p_key text,p_token uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('conta',a.id,'contato',c.id,'op',o.id,'tarefa',coalesce(m->>'tarefa',''),'nutricao',m->'nutricao')
 from public.oportunidades o
 cross join lateral jsonb_array_elements(case when jsonb_typeof(o.eventos)='array' then o.eventos else '[]'::jsonb end) e
 cross join lateral (select e->'lhRecibo' as m) j
 join public.contas a on a.tenant_id=o.tenant_id and a.id=o.conta_id and a.id=m->>'conta'
 join public.contatos c on c.tenant_id=o.tenant_id and c.conta_id=a.id and c.id=m->>'contato'
 where o.tenant_id=p_tenant and m->>'op'=o.id and m->>'key'=p_key
   and m->>'tokenHash'=encode(sha256(convert_to(p_token::text,'UTF8')),'hex')
   and jsonb_typeof(m->'ids')='array' and (m->'ids') ? p_entrega
   and e->>'contatoId'=c.id
   and (coalesce(m->>'tarefa','')='' or exists(select 1 from public.tarefas t where t.tenant_id=p_tenant and t.id=m->>'tarefa' and t.oportunidade_id=o.id and t.contato_id=c.id))
 order by o.id limit 1
$$;
revoke all on function iad_lh_interno.prova_entrega(uuid,text,text,uuid) from public,anon,authenticated;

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
  elsif destino='importado' and exists(
    select 1 from iad_lh_interno.recebimentos r
    cross join lateral (select iad_lh_interno.prova_entrega(p_tenant,r.entrega_id,r.identidade,r.token) as prova) p
    where r.tenant_id=p_tenant and r.entrega_id=any(ids) and r.estado='reservado'
      and (p.prova is null or p.prova->>'conta' is distinct from g->>'conta' or p.prova->>'contato' is distinct from g->>'contato'
       or p.prova->>'op' is distinct from g->>'op' or coalesce(p.prova->>'tarefa','') is distinct from coalesce(g->>'tarefa',''))
  ) then estado:='sem_prova';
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
