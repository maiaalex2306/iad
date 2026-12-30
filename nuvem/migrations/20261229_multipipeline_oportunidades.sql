-- Candidato isolado: NÃO aplicar em produção antes da integração da interface.
-- etapa é a função comercial canônica; nome personalizado reside no catálogo.
begin;
alter table public.oportunidades add column pipeline_id uuid, add column etapa_id uuid;
-- Associação estrutural, não edição comercial. DDL mantém trava exclusiva.
alter table public.oportunidades disable trigger iad_oportunidade_revision_guard;
update public.oportunidades o set pipeline_id=p.id, etapa_id=e.id
from public.pipelines p join public.pipeline_etapas e on e.tenant_id=p.tenant_id and e.pipeline_id=p.id
where p.padrao and p.tenant_id=o.tenant_id and e.funcao_comercial=o.etapa;
alter table public.oportunidades enable trigger iad_oportunidade_revision_guard;
alter table public.oportunidades alter column pipeline_id set not null, alter column etapa_id set not null,
 add constraint oportunidades_pipeline_fk foreign key(tenant_id,pipeline_id) references public.pipelines(tenant_id,id),
 add constraint oportunidades_pipeline_etapa_fk foreign key(tenant_id,pipeline_id,etapa_id) references public.pipeline_etapas(tenant_id,pipeline_id,id);
create index oportunidades_pipeline_etapa_idx on public.oportunidades(tenant_id,pipeline_id,etapa_id);
create function iad_multipipeline_interno.normalizar_oportunidade() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
declare v_pipeline uuid; v_etapa uuid; v_funcao text; v_count integer; v_explicito boolean;
begin
 if tg_op='UPDATE' and new.tenant_id is distinct from old.tenant_id then raise exception 'Empresa da oportunidade imutável' using errcode='23514'; end if;
 if tg_op='INSERT' then v_explicito:=new.pipeline_id is not null or new.etapa_id is not null;
 else
  if new.pipeline_id is null or new.etapa_id is null then raise exception 'Identificadores obrigatórios' using errcode='23514'; end if;
  v_explicito:=new.pipeline_id is distinct from old.pipeline_id or new.etapa_id is distinct from old.etapa_id;
  if not v_explicito and new.etapa is not distinct from old.etapa then return new; end if;
 end if;
 if v_explicito then
  if new.pipeline_id is null or new.etapa_id is null then raise exception 'Informe pipeline e etapa juntos' using errcode='23514'; end if;
  perform pg_advisory_xact_lock_shared(hashtextextended('iad-multipipeline:'||new.pipeline_id::text,0));
  perform 1 from public.pipelines where tenant_id=new.tenant_id and id=new.pipeline_id and ativo;
  if not found then raise exception 'Pipeline indisponível' using errcode='23514'; end if;
  select e.funcao_comercial into v_funcao from public.pipeline_etapas e join public.pipelines p on p.tenant_id=e.tenant_id and p.id=e.pipeline_id
  where e.tenant_id=new.tenant_id and e.pipeline_id=new.pipeline_id and e.id=new.etapa_id and e.ativo and p.ativo;
  if not found then raise exception 'Pipeline/etapa indisponível' using errcode='23514'; end if;
  new.etapa:=v_funcao;
 else
  if tg_op='INSERT' then select id into v_pipeline from public.pipelines where tenant_id=new.tenant_id and padrao and ativo;
  else v_pipeline:=old.pipeline_id; end if;
  if v_pipeline is null then raise exception 'Pipeline indisponível' using errcode='23514'; end if;
  perform pg_advisory_xact_lock_shared(hashtextextended('iad-multipipeline:'||v_pipeline::text,0));
  perform 1 from public.pipelines where tenant_id=new.tenant_id and id=v_pipeline and ativo;
  if not found then raise exception 'Pipeline indisponível' using errcode='23514'; end if;
  select count(*) into v_count from public.pipeline_etapas e join public.pipelines p on p.id=e.pipeline_id and p.tenant_id=e.tenant_id
   where e.tenant_id=new.tenant_id and e.pipeline_id=v_pipeline and e.funcao_comercial=new.etapa and e.ativo and p.ativo;
  if v_count<>1 then raise exception 'Etapa ambígua ou indisponível: informe os identificadores' using errcode='23514'; end if;
  select id into v_etapa from public.pipeline_etapas where tenant_id=new.tenant_id and pipeline_id=v_pipeline and funcao_comercial=new.etapa and ativo;
  new.pipeline_id:=v_pipeline; new.etapa_id:=v_etapa;
 end if;
 if tg_op='UPDATE' and (new.etapa_id is distinct from old.etapa_id or new.pipeline_id is distinct from old.pipeline_id) then
  if v_explicito then
   -- Apenas um evento novo no topo, correspondente à transição corrente,
   -- satisfaz o contrato. Uma transição histórica idêntica não suprime auditoria.
   if not coalesce(new.eventos->0->>'pipelineId'=new.pipeline_id::text
    and new.eventos->0->>'etapaId'=new.etapa_id::text
    and new.eventos->0->>'pipelineIdAnterior'=old.pipeline_id::text
    and new.eventos->0->>'etapaIdAnterior'=old.etapa_id::text
    and new.eventos->0->>'id' is not null
    and new.eventos->0->>'id' is distinct from old.eventos->0->>'id',false) then
   if new.etapa_desde is not distinct from old.etapa_desde then new.etapa_desde:=current_date; end if;
   new.eventos:=jsonb_build_array(jsonb_build_object('id',gen_random_uuid()::text,'tipo','sistema','data',current_date::text,
    'titulo','Movimentação de pipeline/etapa','pipelineIdAnterior',old.pipeline_id,'etapaIdAnterior',old.etapa_id,
    'pipelineId',new.pipeline_id,'etapaId',new.etapa_id,'funcaoAnterior',old.etapa,'funcao',new.etapa)) || coalesce(new.eventos,'[]'::jsonb);
   end if;
  end if;
 end if;
 return new;
end $$;
revoke all on function iad_multipipeline_interno.normalizar_oportunidade() from public,anon,authenticated;
create trigger ab_iad_multipipeline_oportunidade before insert or update on public.oportunidades
for each row execute function iad_multipipeline_interno.normalizar_oportunidade();
CREATE OR REPLACE FUNCTION public.iad_oportunidade_cas(p_id text, p_tenant_id uuid, p_revisao bigint, p_patch jsonb)
 RETURNS TABLE(estado text, revisao_atual bigint)
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  atual public.oportunidades%ROWTYPE;
  proposta public.oportunidades%ROWTYPE;
  r bigint;
  proibidas text[] := ARRAY['id','tenant_id','dono_id','revisao','criado_em','atualizado_em'];
BEGIN
 IF auth.uid() IS NULL OR p_id IS NULL OR p_tenant_id IS NULL
   OR p_revisao IS NULL OR p_revisao < 0
   OR jsonb_typeof(p_patch) IS DISTINCT FROM 'object'
   OR p_patch = '{}'::jsonb
   OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_patch) k
       WHERE k=ANY(proibidas) OR NOT EXISTS(
        SELECT 1 FROM information_schema.columns c
        WHERE c.table_schema='public' AND c.table_name='oportunidades' AND c.column_name=k
       ))
 THEN RAISE EXCEPTION 'Patch CAS inválido' USING ERRCODE='22023'; END IF;
 SELECT * INTO atual FROM public.oportunidades
 WHERE id=p_id AND tenant_id=p_tenant_id AND revisao=p_revisao FOR UPDATE;
 IF NOT FOUND THEN RETURN QUERY SELECT 'conflito_ou_inacessivel'::text,NULL::bigint; RETURN; END IF;
 IF (p_patch ? 'pipeline_id') <> (p_patch ? 'etapa_id') OR
  (p_patch ? 'pipeline_id' AND (p_patch->>'pipeline_id' IS NULL OR p_patch->>'etapa_id' IS NULL)) THEN
  RAISE EXCEPTION 'Informe pipeline_id e etapa_id juntos' USING ERRCODE='22023';
 END IF;
 SELECT * INTO proposta FROM jsonb_populate_record(atual,p_patch);
 UPDATE public.oportunidades o SET
  (pipeline_id,etapa_id,conta_id,titulo,valor,etapa,etapa_desde,tipo,concorrentes,produto,fechamento_previsto,
  adiamentos,gate_liberado_por,notas,dims,stakeholders,eventos,snapshots,itens,
  insight,proximo_compromisso,desfecho,dono,origem,campanha,sdr,sdr_email,
  nutricao,fonte_id,prazo_contrato_meses,valor_mensal,historico_nutricao,orientacao,quadro)
  = (proposta.pipeline_id,proposta.etapa_id,proposta.conta_id,proposta.titulo,proposta.valor,proposta.etapa,proposta.etapa_desde,
  proposta.tipo,proposta.concorrentes,proposta.produto,proposta.fechamento_previsto,
  proposta.adiamentos,proposta.gate_liberado_por,proposta.notas,proposta.dims,
  proposta.stakeholders,proposta.eventos,proposta.snapshots,proposta.itens,
  proposta.insight,proposta.proximo_compromisso,proposta.desfecho,proposta.dono,
  proposta.origem,proposta.campanha,proposta.sdr,proposta.sdr_email,
  proposta.nutricao,proposta.fonte_id,proposta.prazo_contrato_meses,proposta.valor_mensal,
  proposta.historico_nutricao,proposta.orientacao,proposta.quadro),
 atualizado_em=now()
 WHERE o.id=p_id AND o.tenant_id=p_tenant_id AND o.revisao=p_revisao
 RETURNING o.revisao INTO r;
 RETURN QUERY SELECT 'ok'::text,r;
END; $function$;
commit;
