-- Contexto explícito e autorizado para IA e cotas; compatibilidade com RPCs anteriores.
create or replace function iad_gestao_interno.ia_tenant_autorizado(p_usuario uuid,p_tenant uuid)
returns uuid language sql stable security invoker set search_path='' as $$
 select t.id from public.perfis p
 join public.tenants t on t.id=case when p.papel='admin' then p_tenant else coalesce(p_tenant,p.tenant_id) end
 where p.id=p_usuario and p.ativo is true and t.ativo is true
 and p.papel in ('admin','gestor','usuario')
 and (p.papel='admin' or p.tenant_id=t.id)
$$;
revoke all on function iad_gestao_interno.ia_tenant_autorizado(uuid,uuid) from public,anon,authenticated;
grant execute on function iad_gestao_interno.ia_tenant_autorizado(uuid,uuid) to service_role;

create or replace function public.iad_ia_resolver(p_usuario uuid,p_tenant uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_tenant uuid; c iad_gestao_interno.ia_config; chave text;
begin
 v_tenant:=iad_gestao_interno.ia_tenant_autorizado(p_usuario,p_tenant);
 if v_tenant is null then return jsonb_build_object('modo','desativado','tenant_id',null);end if;
 select * into c from iad_gestao_interno.ia_config where tenant_id=v_tenant;
 if not found or c.modo is distinct from 'byok' or c.segredo_id is null then
  return jsonb_build_object('modo','desativado','tenant_id',v_tenant);
 end if;
 select decrypted_secret into chave from vault.decrypted_secrets where id=c.segredo_id;
 if coalesce(chave,'')='' then return jsonb_build_object('modo','desativado','tenant_id',v_tenant);end if;
 return jsonb_build_object('modo','byok','tenant_id',v_tenant,'provedor',c.provedor,'modelo',c.modelo,'modelo_rapido',c.modelo_rapido,'chave',chave);
end $$;
revoke all on function public.iad_ia_resolver(uuid,uuid) from public,anon,authenticated;
grant execute on function public.iad_ia_resolver(uuid,uuid) to service_role;

create or replace function public.iad_market_search_reserve(p_usuario uuid,p_tenant uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_user uuid:=p_usuario; v_tenant uuid;
 v_day date:=(pg_catalog.now() at time zone 'UTC')::date;
 v_used_user integer:=0; v_used_tenant integer:=0;
begin
 v_tenant:=iad_gestao_interno.ia_tenant_autorizado(v_user,p_tenant);
 if v_tenant is null then return pg_catalog.jsonb_build_object('allowed',false,'scope','tenant');end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_tenant::text,314159));
 select coalesce(sum(q.used),0) into v_used_tenant from iad_private.market_search_daily q where q.tenant_id=v_tenant and q.day_utc=v_day;
 select coalesce(max(q.used),0) into v_used_user from iad_private.market_search_daily q where q.tenant_id=v_tenant and q.user_id=v_user and q.day_utc=v_day;
 if v_used_user>=3 then return pg_catalog.jsonb_build_object('allowed',false,'scope','user','remaining',0);end if;
 if v_used_tenant>=12 then return pg_catalog.jsonb_build_object('allowed',false,'scope','tenant','remaining',0);end if;
 insert into iad_private.market_search_daily(tenant_id,user_id,day_utc,used)
 values(v_tenant,v_user,v_day,1)
 on conflict(tenant_id,user_id,day_utc) do update set used=iad_private.market_search_daily.used+1;
 return pg_catalog.jsonb_build_object('allowed',true,'scope','ok','remaining_user',2-v_used_user,'remaining_tenant',11-v_used_tenant);
end $$;
revoke all on function public.iad_market_search_reserve(uuid,uuid) from public,anon,authenticated;
grant execute on function public.iad_market_search_reserve(uuid,uuid) to service_role;
notify pgrst,'reload schema';
