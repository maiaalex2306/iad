-- IA exclusivamente por empresa. Sem BYOK ativo, nenhuma chamada paga.
-- Admin geral sem empresa operacional nao recebe chave implicita. Teste explicito de empresa permanece no RPC autorizado.
CREATE OR REPLACE FUNCTION public.iad_ia_config(p_tenant uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c iad_gestao_interno.ia_config;
begin
 if not iad_gestao_interno.gestor_tenant(p_tenant) then raise exception 'Acesso não autorizado' using errcode='42501';end if;
 select * into c from iad_gestao_interno.ia_config where tenant_id=p_tenant;
 return jsonb_build_object('modo',case when c.modo='byok' and c.segredo_id is not null then 'byok' else 'desativado' end,'provedor',c.provedor,'modelo',c.modelo,'modelo_rapido',c.modelo_rapido,'tem_segredo',c.segredo_id is not null);
end $function$;

CREATE OR REPLACE FUNCTION public.iad_ia_config_salvar(p_tenant uuid, p_modo text, p_provedor text, p_modelo text, p_modelo_rapido text, p_chave text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c iad_gestao_interno.ia_config;sid uuid;
begin
 if not iad_gestao_interno.gestor_tenant(p_tenant) then raise exception 'Acesso não autorizado' using errcode='42501';end if;
 if p_modo is null or p_modo not in ('byok','desativado') then raise exception 'Modo inválido' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_tenant::text,918));
 select * into c from iad_gestao_interno.ia_config where tenant_id=p_tenant for update;
 sid:=c.segredo_id;
 if p_modo='byok' then
  if p_provedor is null or p_provedor not in ('anthropic','openai','groq') or coalesce(p_modelo,'')!~'^[A-Za-z0-9._:/-]{1,160}$' or coalesce(p_modelo_rapido,'')!~'^[A-Za-z0-9._:/-]{1,160}$' or length(coalesce(p_chave,''))>2000 then raise exception 'Provedor ou modelo inválido' using errcode='22023';end if;
  if coalesce(p_chave,'')<>'' then
   if sid is null then sid:=vault.create_secret(p_chave,'iad-ia-'||p_tenant::text);
   else perform vault.update_secret(sid,p_chave);end if;
  elsif sid is null or c.provedor is distinct from p_provedor then raise exception 'Informe a chave do provedor' using errcode='22023';end if;
 else p_provedor:=c.provedor;p_modelo:=c.modelo;p_modelo_rapido:=c.modelo_rapido;end if;
 insert into iad_gestao_interno.ia_config(tenant_id,modo,provedor,modelo,modelo_rapido,segredo_id,atualizado_por) values(p_tenant,p_modo,p_provedor,p_modelo,p_modelo_rapido,sid,auth.uid())
 on conflict(tenant_id) do update set modo=excluded.modo,provedor=excluded.provedor,modelo=excluded.modelo,modelo_rapido=excluded.modelo_rapido,segredo_id=excluded.segredo_id,atualizado_por=excluded.atualizado_por,atualizado_em=now();
 return public.iad_ia_config(p_tenant);
end $function$;

CREATE OR REPLACE FUNCTION public.iad_ia_resolver(p_usuario uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.perfis;c iad_gestao_interno.ia_config;chave text;
begin
 select * into p from public.perfis where id=p_usuario and ativo and papel in ('admin','gestor','usuario');
 if not found or p.papel='admin' or not exists(select 1 from public.tenants where id=p.tenant_id and ativo) then return jsonb_build_object('modo','desativado');end if;
 select * into c from iad_gestao_interno.ia_config where tenant_id=p.tenant_id;
 if not found or c.modo is distinct from 'byok' or c.segredo_id is null then return jsonb_build_object('modo','desativado');end if;
 select decrypted_secret into chave from vault.decrypted_secrets where id=c.segredo_id;
 if coalesce(chave,'')='' then return jsonb_build_object('modo','desativado');end if;
 return jsonb_build_object('modo','byok','provedor',c.provedor,'modelo',c.modelo,'modelo_rapido',c.modelo_rapido,'chave',chave);
end $function$;
