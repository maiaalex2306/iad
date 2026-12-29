-- PostgreSQL descartável; base real de oportunidades e funções CAS.
create table auth.users(id uuid primary key);
create table if not exists public.oportunidades (
  id                   text primary key,
  tenant_id            uuid not null references public.tenants(id) on delete cascade,
  dono_id              uuid references auth.users(id) on delete set null,
  dono                 text default '',
  conta_id             text,
  titulo               text not null,
  valor                numeric default 0,
  /* Soma dos itens mensais. Nunca somada ao valor único — o valor do negócio é
     unico + mensal * prazo_contrato_meses, com o prazo à vista na conta. */
  valor_mensal         numeric default 0,
  prazo_contrato_meses int default 12,
  etapa                text default 'Prospecção',
  etapa_desde          date,
  tipo                 text default 'Novo negócio',
  concorrentes         text default '',
  produto              text default '',
  origem               text default '',
  /* Aponta para fontes.id. `origem` continua guardando o texto solto do que
     foi criado antes de a tabela de fontes existir. */
  fonte_id             text default '',
  campanha             text default '',
  sdr                  text default '',
  sdr_email            text default '',
  fechamento_previsto  date,
  adiamentos           int default 0,
  gate_liberado_por    text,
  notas                text default '',
  dims                 jsonb default '{}'::jsonb,
  stakeholders         jsonb default '[]'::jsonb,
  eventos              jsonb default '[]'::jsonb,
  snapshots            jsonb default '[]'::jsonb,
  itens                jsonb default '[]'::jsonb,
  insight              jsonb,
  proximo_compromisso  jsonb,
  /* Nulo quer dizer "não está em nutrição", que é diferente de estar com os
     campos vazios. */
  nutricao             jsonb,
  /* As passagens pela nutrição: entrou quando, por quê, e por que voltou.
     Responde "quantas vezes esta conta já entrou e saiu" seis meses depois. */
  historico_nutricao   jsonb not null default '[]'::jsonb,
  /* O quadro financeiro da proposta: escopo, linhas de entrada e de
     mensalidade, premissas e os cenários de forma de negócio, lidos dos
     arquivos do negócio e editados pelo vendedor. Entrada e mensalidade nunca
     somam; só o total do contrato junta as duas, e lá o prazo está na conta.
     Nulo é o estado normal — a maioria dos negócios não chega a ter quadro. */
  quadro               jsonb,
  /* A leitura que o assistente escreve uma vez por dia: o que ele entendeu do
     texto das conversas, por que a conta está urgente, o que está atrasado e o
     que fazer. Datada, porque leitura de ontem apresentada como de hoje é pior
     do que leitura nenhuma. O cálculo da tela Hoje NÃO depende dela. */
  orientacao           jsonb not null default '{}'::jsonb,
  desfecho             jsonb,
  criado_em            date default current_date,
  atualizado_em        timestamptz default now()
);

alter table public.oportunidades add column revisao bigint not null default 0;
grant select,insert,update,delete on public.oportunidades to authenticated;
alter table public.oportunidades enable row level security;
create function public.meu_tenant() returns uuid language sql stable as $$select tenant_id from public.perfis where id=auth.uid()$$;
create function public.sou_admin() returns boolean language sql stable as $$select coalesce((select papel='admin' and ativo from public.perfis where id=auth.uid()),false)$$;
create function public.sou_gestor() returns boolean language sql stable as $$select coalesce((select papel='gestor' and ativo from public.perfis where id=auth.uid()),false)$$;
create policy oportunidades_tudo on public.oportunidades for all to authenticated
 using (public.sou_admin() or (tenant_id=public.meu_tenant() and (public.sou_gestor() or dono_id=auth.uid() or dono_id is null)))
 with check (public.sou_admin() or (tenant_id=public.meu_tenant() and (public.sou_gestor() or dono_id=auth.uid() or dono_id is null)));
CREATE OR REPLACE FUNCTION public.iad_oportunidade_revisar()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.revisao IS DISTINCT FROM OLD.revisao THEN
    RAISE EXCEPTION 'Revisão é controlada pelo servidor' USING ERRCODE='23514';
  END IF;
  IF (to_jsonb(NEW) - 'atualizado_em' - 'revisao')
     IS DISTINCT FROM (to_jsonb(OLD) - 'atualizado_em' - 'revisao') THEN
    NEW.revisao := OLD.revisao + 1;
  END IF;
  RETURN NEW;
END;
$function$;
create trigger iad_oportunidade_revision_guard before update on public.oportunidades for each row execute function public.iad_oportunidade_revisar();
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
 SELECT * INTO proposta FROM jsonb_populate_record(atual,p_patch);
 UPDATE public.oportunidades o SET
  (conta_id,titulo,valor,etapa,etapa_desde,tipo,concorrentes,produto,fechamento_previsto,
  adiamentos,gate_liberado_por,notas,dims,stakeholders,eventos,snapshots,itens,
  insight,proximo_compromisso,desfecho,dono,origem,campanha,sdr,sdr_email,
  nutricao,fonte_id,prazo_contrato_meses,valor_mensal,historico_nutricao,orientacao,quadro)
  = (proposta.conta_id,proposta.titulo,proposta.valor,proposta.etapa,proposta.etapa_desde,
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
create table public.iad_cas_receipts(usuario_id uuid,tenant_id uuid,operation_id text,request_hash text,record_id text,revisao_atual bigint,primary key(usuario_id,tenant_id,operation_id));
CREATE OR REPLACE FUNCTION public.iad_oportunidade_cas_idempotente(p_id text, p_tenant_id uuid, p_revisao bigint, p_patch jsonb, p_operation_id text)
 RETURNS TABLE(estado text, revisao_atual bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE achado public.iad_cas_receipts%ROWTYPE; h text; resultado record;
BEGIN
 IF auth.uid() IS NULL OR p_tenant_id IS NULL OR p_id IS NULL OR p_revisao IS NULL
 OR p_revisao<0 OR p_operation_id IS NULL OR length(p_operation_id)<8 OR length(p_operation_id)>180
 OR jsonb_typeof(p_patch) IS DISTINCT FROM 'object' THEN
  RAISE EXCEPTION 'Argumentos CAS inválidos' USING ERRCODE='22023';
 END IF;
 -- SECURITY DEFINER bypasses RLS: explicitly enforce the same opportunity policy.
 IF NOT EXISTS (
   SELECT 1 FROM public.oportunidades o WHERE o.id=p_id AND o.tenant_id=p_tenant_id
   AND (public.sou_admin() OR
      (o.tenant_id=public.meu_tenant() AND
        (public.sou_gestor() OR o.dono_id=auth.uid() OR o.dono_id IS NULL)))
 ) THEN RETURN QUERY SELECT 'conflito_ou_inacessivel'::text,NULL::bigint; RETURN; END IF;
 h:=md5(jsonb_build_object('id',p_id,'tenant',p_tenant_id,'rev',p_revisao,'patch',p_patch)::text);
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text||'|'||p_tenant_id::text||'|'||p_operation_id,0));
 SELECT * INTO achado FROM public.iad_cas_receipts
 WHERE usuario_id=auth.uid() AND tenant_id=p_tenant_id AND operation_id=p_operation_id;
 IF FOUND THEN
  IF achado.request_hash<>h OR achado.record_id<>p_id THEN
   RAISE EXCEPTION 'Idempotency key changed payload' USING ERRCODE='23505';
  END IF;
  RETURN QUERY SELECT 'ok'::text,achado.revisao_atual; RETURN;
 END IF;
 SELECT * INTO resultado FROM public.iad_oportunidade_cas(p_id,p_tenant_id,p_revisao,p_patch);
 IF resultado.estado<>'ok' THEN RETURN QUERY SELECT resultado.estado::text,NULL::bigint; RETURN; END IF;
 INSERT INTO public.iad_cas_receipts(usuario_id,tenant_id,operation_id,request_hash,record_id,revisao_atual)
 VALUES(auth.uid(),p_tenant_id,p_operation_id,h,p_id,resultado.revisao_atual);
 RETURN QUERY SELECT 'ok'::text,resultado.revisao_atual::bigint;
END;$function$;
insert into public.oportunidades(id,tenant_id,titulo,etapa,etapa_desde,valor,eventos)
 values('legado','00000000-0000-0000-0000-000000000001','Legado','Diagnóstico','2026-12-01',500,'[{"titulo":"histórico anterior"}]'),
 ('outra','00000000-0000-0000-0000-000000000002','Outra','Conexão','2026-12-02',700,'[]');
