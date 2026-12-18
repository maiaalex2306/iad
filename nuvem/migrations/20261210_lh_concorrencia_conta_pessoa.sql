-- Proteção adicional da mesma empresa ou pessoa em campanhas distintas.
alter table iad_lh_interno.recebimentos add column if not exists conta_chaves text[] not null default '{}'::text[];
alter table iad_lh_interno.recebimentos add column if not exists pessoa_chave text;
create index if not exists lh_recebimentos_conta_chaves on iad_lh_interno.recebimentos using gin(conta_chaves);
create index if not exists lh_recebimentos_pessoa_chave on iad_lh_interno.recebimentos(tenant_id,pessoa_chave,estado);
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


