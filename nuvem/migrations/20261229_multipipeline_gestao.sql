-- Gestão transacional do catálogo multipipeline. Aplicar somente após as duas migrações anteriores.
begin;
alter table public.pipelines add column revisao bigint not null default 0 check(revisao>=0);
alter table public.pipeline_etapas drop constraint pipeline_etapas_tenant_id_pipeline_id_ordem_key;
drop index public.pipeline_etapas_nome_unico;
drop index public.pipeline_etapas_venda_unica;
create unique index pipeline_etapas_ordem_ativa on public.pipeline_etapas(pipeline_id,ordem) where ativo;
create unique index pipeline_etapas_nome_unico on public.pipeline_etapas(pipeline_id,lower(nome)) where ativo;
create unique index pipeline_etapas_venda_unica on public.pipeline_etapas(pipeline_id) where ativo and tipo='ganha';

create function iad_multipipeline_interno.autorizar(p_tenant uuid) returns void
language plpgsql security invoker set search_path=pg_catalog as $$
begin
 if auth.uid() is null or not exists(select 1 from public.perfis p join public.tenants t on t.id=p_tenant
 where p.id=auth.uid() and p.ativo is true and t.ativo is true
 and (p.papel='admin' or (p.papel='gestor' and p.tenant_id=p_tenant)))
 then raise exception 'Sem autorização para configurar pipeline' using errcode='42501'; end if;
end $$;
revoke all on function iad_multipipeline_interno.autorizar(uuid) from public,anon,authenticated;

create function iad_multipipeline_interno.editar(p_tenant uuid,p_pipeline uuid,p_revisao bigint,p_nome text,p_etapas jsonb) returns bigint
language plpgsql security definer set search_path=pg_catalog as $$
declare v_pipeline public.pipelines%rowtype; v_item jsonb; v_etapa public.pipeline_etapas%rowtype;
 v_ids uuid[]:='{}'; v_id uuid; v_nome text; v_funcao text; v_cor text; v_total integer; v_ordem integer:=0;
begin
 perform iad_multipipeline_interno.autorizar(p_tenant);
 perform pg_advisory_xact_lock(hashtextextended('iad-multipipeline:'||p_pipeline::text,0));
 select * into v_pipeline from public.pipelines where tenant_id=p_tenant and id=p_pipeline for update;
 if not found or v_pipeline.padrao or not v_pipeline.ativo then raise exception 'Pipeline indisponível para edição' using errcode='42501'; end if;
 if v_pipeline.revisao is distinct from p_revisao then raise exception 'Configuração alterada por outro usuário. Recarregue.' using errcode='40001'; end if;
 if p_nome is null or char_length(btrim(p_nome)) not between 1 and 120 or jsonb_typeof(p_etapas) is distinct from 'array'
 then raise exception 'Configuração inválida' using errcode='22023'; end if;
 v_total:=jsonb_array_length(p_etapas);
 if v_total not between 2 and 100 then raise exception 'São necessárias 2 a 100 etapas' using errcode='22023'; end if;
 -- Validar todos os IDs e garantir que nenhuma etapa ocupada será retirada.
 for v_item in select value from jsonb_array_elements(p_etapas) loop
  if jsonb_typeof(v_item) is distinct from 'object' then raise exception 'Etapa inválida' using errcode='22023'; end if;
  if v_item ? 'id' and v_item->>'id' is not null then
   v_id:=(v_item->>'id')::uuid;
   if v_id=any(v_ids) or not exists(select 1 from public.pipeline_etapas where tenant_id=p_tenant and pipeline_id=p_pipeline and id=v_id and ativo)
   then raise exception 'Identificador de etapa duplicado ou indisponível' using errcode='22023'; end if;
   v_ids:=array_append(v_ids,v_id);
  end if;
 end loop;
 if exists(select 1 from public.oportunidades o where o.tenant_id=p_tenant and o.pipeline_id=p_pipeline and not(o.etapa_id=any(v_ids)))
 then raise exception 'Transfira as oportunidades antes de retirar a etapa' using errcode='23514'; end if;
 -- A trava do pipeline serializa a edição com a movimentação de oportunidades.
 -- Desativação temporária permite troca de ordem e nomes sem conflitos de índices.
 update public.pipeline_etapas set ativo=false where tenant_id=p_tenant and pipeline_id=p_pipeline and ativo;
 for v_item in select value from jsonb_array_elements(p_etapas) loop
  v_ordem:=v_ordem+1;
  if jsonb_typeof(v_item->'nome') is distinct from 'string' or jsonb_typeof(v_item->'funcao_comercial') is distinct from 'string'
   or (v_item ? 'cor' and jsonb_typeof(v_item->'cor') not in ('string','null'))
  then raise exception 'Etapa inválida' using errcode='22023'; end if;
  v_nome:=btrim(v_item->>'nome'); v_funcao:=v_item->>'funcao_comercial'; v_cor:=upper(coalesce(v_item->>'cor','#64748B'));
  if char_length(v_nome) not between 1 and 120 or v_funcao not in ('Prospecção','Conexão','Diagnóstico','Benefícios','Proposta','Validação','Fechamento','Venda')
   or (v_funcao='Venda')<>(v_ordem=v_total) or v_cor !~ '^#[0-9A-F]{6}$'
  then raise exception 'Etapa inválida: somente a última representa venda' using errcode='22023'; end if;
  if v_item->>'id' is null then
   insert into public.pipeline_etapas(tenant_id,pipeline_id,nome,ordem,funcao_comercial,tipo,cor)
   values(p_tenant,p_pipeline,v_nome,v_ordem,v_funcao,case when v_ordem=v_total then 'ganha' else 'aberta' end,v_cor);
  else
   v_id:=(v_item->>'id')::uuid;
   select * into v_etapa from public.pipeline_etapas where id=v_id and tenant_id=p_tenant and pipeline_id=p_pipeline;
   if v_etapa.funcao_comercial<>v_funcao and exists(select 1 from public.oportunidades where tenant_id=p_tenant and pipeline_id=p_pipeline and etapa_id=v_id)
   then raise exception 'Função comercial não pode ser alterada enquanto a etapa estiver ocupada' using errcode='23514'; end if;
   update public.pipeline_etapas set nome=v_nome,ordem=v_ordem,funcao_comercial=v_funcao,
   tipo=case when v_ordem=v_total then 'ganha' else 'aberta' end,cor=v_cor,ativo=true
   where id=v_id and tenant_id=p_tenant and pipeline_id=p_pipeline;
  end if;
 end loop;
 update public.pipelines set nome=btrim(p_nome),revisao=revisao+1 where id=p_pipeline returning revisao into p_revisao;
 return p_revisao;
end $$;
revoke all on function iad_multipipeline_interno.editar(uuid,uuid,bigint,text,jsonb) from public,anon,authenticated;
grant execute on function iad_multipipeline_interno.editar(uuid,uuid,bigint,text,jsonb) to authenticated;
create function public.iad_pipeline_editar(p_tenant uuid,p_pipeline uuid,p_revisao bigint,p_nome text,p_etapas jsonb) returns bigint
language sql security invoker set search_path=pg_catalog as $$select iad_multipipeline_interno.editar(p_tenant,p_pipeline,p_revisao,p_nome,p_etapas)$$;
revoke all on function public.iad_pipeline_editar(uuid,uuid,bigint,text,jsonb) from public,anon,authenticated;
grant execute on function public.iad_pipeline_editar(uuid,uuid,bigint,text,jsonb) to authenticated;

create function iad_multipipeline_interno.ativar(p_tenant uuid,p_pipeline uuid,p_revisao bigint,p_ativo boolean) returns bigint
language plpgsql security definer set search_path=pg_catalog as $$
declare v public.pipelines%rowtype;
begin
 perform iad_multipipeline_interno.autorizar(p_tenant);
 perform pg_advisory_xact_lock(hashtextextended('iad-multipipeline:'||p_pipeline::text,0));
 select * into v from public.pipelines where tenant_id=p_tenant and id=p_pipeline for update;
 if not found or v.padrao then raise exception 'Pipeline indisponível para arquivamento' using errcode='42501'; end if;
 if v.revisao is distinct from p_revisao then raise exception 'Configuração alterada por outro usuário. Recarregue.' using errcode='40001'; end if;
 if p_ativo is null then raise exception 'Situação inválida' using errcode='22023'; end if;
 if not p_ativo and exists(select 1 from public.oportunidades where tenant_id=p_tenant and pipeline_id=p_pipeline)
 then raise exception 'Transfira as oportunidades antes de arquivar o pipeline' using errcode='23514'; end if;
 update public.pipelines set ativo=p_ativo,revisao=revisao+1 where id=p_pipeline returning revisao into p_revisao;
 return p_revisao;
end $$;
revoke all on function iad_multipipeline_interno.ativar(uuid,uuid,bigint,boolean) from public,anon,authenticated;
grant execute on function iad_multipipeline_interno.ativar(uuid,uuid,bigint,boolean) to authenticated;
create function public.iad_pipeline_ativar(p_tenant uuid,p_pipeline uuid,p_revisao bigint,p_ativo boolean) returns bigint
language sql security invoker set search_path=pg_catalog as $$select iad_multipipeline_interno.ativar(p_tenant,p_pipeline,p_revisao,p_ativo)$$;
revoke all on function public.iad_pipeline_ativar(uuid,uuid,bigint,boolean) from public,anon,authenticated;
grant execute on function public.iad_pipeline_ativar(uuid,uuid,bigint,boolean) to authenticated;
commit;
