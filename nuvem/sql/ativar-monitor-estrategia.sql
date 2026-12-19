-- Ativar apenas no projeto IaD confirmado, após deploy e validação da Edge Function.
create extension if not exists pg_cron;
create extension if not exists pg_net;
revoke all on net.http_request_queue,net._http_response from public,anon,authenticated;
-- Envia apenas token dedicado, nunca service_role. Não envia documentos, credenciais de IA ou dados de clientes.
-- O endpoint exige o token, e a RPC que o valida é restrita a service_role.
select cron.schedule('iad-estrategia-monitor','*/15 * * * *',$cron$
select net.http_post(
 url:='https://drhonmdffhnwamwzynrs.supabase.co/functions/v1/estrategia-ia',
 headers:=jsonb_build_object('Content-Type','application/json','X-IAD-Monitor',
 (select decrypted_secret from vault.decrypted_secrets where name='iad_estrategia_monitor_token')),
 body:='{"tipo":"monitor"}'::jsonb,timeout_milliseconds:=145000
) where exists(select 1 from (
 select distinct on(tenant_id) tenant_id,conteudo from public.iad_estrategia_revisoes
 where estado='aprovado' order by tenant_id,revisao desc) s
 join public.tenants t on t.id=s.tenant_id and t.ativo
 where s.conteudo->'radar'->>'automatico'='true'
 and exists(select 1 from public.perfis p where p.tenant_id=s.tenant_id and p.papel='gestor' and p.ativo));
$cron$);
