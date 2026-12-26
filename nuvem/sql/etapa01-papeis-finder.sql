-- Candidata: quarto papel, sem habilitar acesso externo.
alter table public.perfis drop constraint perfis_papel_check;
alter table public.perfis add constraint perfis_papel_check check(papel in ('usuario','gestor','admin','finder'));
alter table public.perfis add constraint perfis_finder_ativacao_check check(papel<>'finder' or ativo is false);
create schema if not exists iad_seguranca_interno;
revoke all on schema iad_seguranca_interno from public,anon,authenticated;
grant usage on schema iad_seguranca_interno to authenticated;
create or replace function iad_seguranca_interno.eh_finder() returns boolean language sql stable security definer set search_path='' as $r$
 select coalesce((select p.papel='finder' from public.perfis p where p.id=auth.uid()),false)
$r$;
revoke all on function iad_seguranca_interno.eh_finder() from public,anon,authenticated;
grant execute on function iad_seguranca_interno.eh_finder() to authenticated;
alter policy perfis_leitura on public.perfis using (id=(select auth.uid()) or (select public.sou_admin()) or ((select public.sou_gestor()) and tenant_id=(select public.meu_tenant()) and papel in ('usuario','finder')));
do $ddl$ declare t text; begin
 foreach t in array array['contas','contatos','oportunidades','tarefas'] loop
 execute format('create policy finder_escopo on public.%I as restrictive for all to authenticated using (not (select iad_seguranca_interno.eh_finder()) or dono_id=(select auth.uid())) with check (not (select iad_seguranca_interno.eh_finder()) or dono_id=(select auth.uid()))',t);
 end loop;
 foreach t in array array['produtos','segmentos','tipos_tarefa','fontes'] loop
 execute format('create policy finder_sem_insercao on public.%I as restrictive for insert to authenticated with check (not (select iad_seguranca_interno.eh_finder()))',t);
 execute format('create policy finder_sem_atualizacao on public.%I as restrictive for update to authenticated using (not (select iad_seguranca_interno.eh_finder())) with check (not (select iad_seguranca_interno.eh_finder()))',t);
 execute format('create policy finder_sem_exclusao on public.%I as restrictive for delete to authenticated using (not (select iad_seguranca_interno.eh_finder()))',t);
 end loop;
 foreach t in array array['tenants','emails','caixas_email','mensagens_whatsapp','whatsapp_numeros','sinais','iad_sync_usuario_eventos','iad_sync_usuario_versoes','iad_market_research_runs'] loop
 execute format('create policy finder_canal_bloqueado on public.%I as restrictive for all to authenticated using (not (select iad_seguranca_interno.eh_finder())) with check (not (select iad_seguranca_interno.eh_finder()))',t);
 end loop;
end $ddl$;
