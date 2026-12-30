-- Aplicada em produção após teste transacional isolado em homologação.
CREATE OR REPLACE FUNCTION public.iad_oportunidade_normalizar_historico_nutricao() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public','pg_temp' AS $$
BEGIN
 IF NEW.historico_nutricao IS NULL THEN
  IF TG_OP='UPDATE' THEN NEW.historico_nutricao:=COALESCE(OLD.historico_nutricao,'[]'::jsonb);
  ELSE NEW.historico_nutricao:='[]'::jsonb; END IF;
 END IF;
 IF NEW.orientacao IS NULL OR NEW.orientacao='null'::jsonb THEN
  IF TG_OP='UPDATE' THEN NEW.orientacao:=COALESCE(OLD.orientacao,'{}'::jsonb);
  ELSE NEW.orientacao:='{}'::jsonb; END IF;
 END IF;
 RETURN NEW;
END $$;
