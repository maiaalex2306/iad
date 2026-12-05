-- PERF-41: proteção de histórico append-only. CANDIDATA, não aplicada.
-- Implantar somente após homologação de clientes antigos e backup.
BEGIN;
CREATE OR REPLACE FUNCTION public.iad_oportunidade_normalizar_historico_nutricao()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public','pg_temp' AS $$
DECLARE i integer; n integer;
BEGIN
  IF NEW.historico_nutricao IS NULL THEN
    IF TG_OP='UPDATE' THEN
      NEW.historico_nutricao := COALESCE(OLD.historico_nutricao,'[]'::jsonb);
    ELSE
      NEW.historico_nutricao := '[]'::jsonb;
    END IF;
  END IF;
  IF jsonb_typeof(NEW.historico_nutricao) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Histórico de nutrição deve ser array' USING ERRCODE='23514';
  END IF;
  IF TG_OP='UPDATE' THEN
    IF NEW.historico_nutricao IS NOT DISTINCT FROM OLD.historico_nutricao THEN RETURN NEW; END IF;
    IF jsonb_typeof(OLD.historico_nutricao) IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Histórico anterior requer conciliação' USING ERRCODE='23514';
    END IF;
    n:=jsonb_array_length(OLD.historico_nutricao);
    IF jsonb_array_length(NEW.historico_nutricao)<n THEN
      RAISE EXCEPTION 'Histórico confirmado não pode encolher' USING ERRCODE='23514';
    END IF;
    IF n>0 THEN
      FOR i IN 0..n-1 LOOP
        IF OLD.historico_nutricao->i IS DISTINCT FROM NEW.historico_nutricao->i THEN
          RAISE EXCEPTION 'Histórico confirmado não pode ser substituído' USING ERRCODE='23514';
        END IF;
      END LOOP;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DO $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.oportunidades'::regclass
      AND tgname='aa_iad_oportunidade_historico_nutricao_guard' AND tgenabled IN ('O','A')
      AND tgfoid='public.iad_oportunidade_normalizar_historico_nutricao()'::regprocedure) THEN
    RAISE EXCEPTION 'Trigger de proteção esperado não está ativo';
  END IF;
END;
$$;
COMMIT;
