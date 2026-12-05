\set ON_ERROR_STOP on
CREATE TABLE public.oportunidades(id text PRIMARY KEY,historico_nutricao jsonb NOT NULL DEFAULT '[]'::jsonb);
CREATE FUNCTION public.iad_oportunidade_normalizar_historico_nutricao() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END; $$;
CREATE TRIGGER aa_iad_oportunidade_historico_nutricao_guard BEFORE INSERT OR UPDATE ON public.oportunidades FOR EACH ROW EXECUTE FUNCTION public.iad_oportunidade_normalizar_historico_nutricao();
\ir ../sql/p0-perf41-nutricao-append-only.sql
INSERT INTO public.oportunidades VALUES('a',NULL);
UPDATE public.oportunidades SET historico_nutricao='[{"evento":1}]' WHERE id='a';
UPDATE public.oportunidades SET historico_nutricao='[{"evento":1},{"evento":2}]' WHERE id='a';
UPDATE public.oportunidades SET historico_nutricao=NULL WHERE id='a';
DO $$ DECLARE ruim jsonb; BEGIN
 IF (SELECT historico_nutricao FROM public.oportunidades WHERE id='a') <> '[{"evento":1},{"evento":2}]'::jsonb THEN RAISE EXCEPTION 'histórico perdeu eventos'; END IF;
 FOREACH ruim IN ARRAY ARRAY['[]'::jsonb,'[{"evento":9},{"evento":2}]'::jsonb,'null'::jsonb,'{}'::jsonb] LOOP
  BEGIN
   UPDATE public.oportunidades SET historico_nutricao=ruim WHERE id='a';
   RAISE EXCEPTION 'histórico inválido aceito';
  EXCEPTION WHEN check_violation THEN NULL; END;
 END LOOP;
 IF (SELECT historico_nutricao FROM public.oportunidades WHERE id='a') <> '[{"evento":1},{"evento":2}]'::jsonb THEN RAISE EXCEPTION 'histórico alterado'; END IF;
END $$;
SELECT 'PERF41_NUTRICAO_SQL_PASS' AS status;
