-- O pg_net gerenciado concede privilégios ao PUBLIC que postgres não pode revogar.
-- Nunca incluir credencial reutilizável na fila: ticket aleatório, hash privado,
-- uso único no claim, vinculado à execução e validade curta para finish.
create table iad_estrategia_interno.tickets (
 digest bytea primary key, expira_em timestamptz not null,
 consumido boolean not null default false, job_id uuid unique
);
revoke all on iad_estrategia_interno.tickets from public,anon,authenticated;
create function iad_estrategia_interno.emitir_ticket() returns text
language plpgsql security definer set search_path='' as $f$
declare t text:=gen_random_uuid()::text||gen_random_uuid()::text;
begin
 delete from iad_estrategia_interno.tickets where expira_em<now();
 insert into iad_estrategia_interno.tickets(digest,expira_em) values(sha256(convert_to(t,'UTF8')),now()+interval '5 minutes');
 return t;
end $f$;
revoke all on function iad_estrategia_interno.emitir_ticket() from public,anon,authenticated;
create or replace function public.iad_estrategia_monitor_claim(p_token text) returns jsonb
language plpgsql security definer set search_path='' as $claim$
declare job public.iad_estrategia_monitor_execucoes%rowtype; hoje date:=timezone('America/Sao_Paulo',now())::date;
begin
 update iad_estrategia_interno.tickets set consumido=true where digest=sha256(convert_to(p_token,'UTF8')) and not consumido and expira_em>now();
 if not found then raise exception 'Monitor não autorizado' using errcode='42501';end if;
 update public.iad_estrategia_monitor_execucoes set status='falha',erro='Prazo de execução excedido',terminado_em=now()
 where status='executando' and criado_em<now()-interval '10 minutes';
 with ultima as (
  select distinct on(r.tenant_id) r.tenant_id,r.revisao,r.conteudo
  from public.iad_estrategia_revisoes r join public.tenants t on t.id=r.tenant_id
  where r.estado='aprovado' and t.ativo is true order by r.tenant_id,r.revisao desc
 ), candidatos as (
  select u.tenant_id,u.revisao,g.id gestor_id,k.tipo,k.periodo
  from ultima u cross join lateral (select p.id from public.perfis p where p.tenant_id=u.tenant_id and p.papel='gestor' and p.ativo is true order by p.id limit 1)g
  cross join lateral (values ('mercado',hoje),('analise',date_trunc('week',hoje::timestamp)::date)) k(tipo,periodo)
  where u.conteudo->'radar'->>'automatico'='true'
  and (k.tipo='analise' or length(btrim(coalesce(u.conteudo->'radar'->>'termos','')))>=3)
  and not exists(select 1 from public.iad_estrategia_monitor_execucoes j where j.tenant_id=u.tenant_id and j.tipo=k.tipo and j.periodo=k.periodo)
  and not exists(select 1 from public.iad_estrategia_monitor_execucoes j where j.tenant_id=u.tenant_id and j.status='executando')
  order by k.periodo,u.tenant_id,k.tipo limit 1
 )
 insert into public.iad_estrategia_monitor_execucoes(tenant_id,gestor_id,revisao,tipo,periodo)
 select tenant_id,gestor_id,revisao,tipo,periodo from candidatos on conflict(tenant_id,tipo,periodo) do nothing returning * into job;
 if job.id is null then return null;end if;
 update iad_estrategia_interno.tickets set job_id=job.id where digest=sha256(convert_to(p_token,'UTF8'));
 return jsonb_build_object('id',job.id,'tenant_id',job.tenant_id,'gestor_id',job.gestor_id,'tipo',job.tipo,'revisao',job.revisao,
 'conteudo',(select r.conteudo from public.iad_estrategia_revisoes r where r.tenant_id=job.tenant_id and r.revisao=job.revisao));
end $claim$;

create or replace function public.iad_estrategia_monitor_finish(p_token text,p_id uuid,p_ok boolean,p_conteudo jsonb,p_erro text default null) returns boolean
language plpgsql security definer set search_path='' as $finish$
declare j public.iad_estrategia_monitor_execucoes%rowtype;
begin
 if not exists(select 1 from iad_estrategia_interno.tickets where digest=sha256(convert_to(p_token,'UTF8')) and consumido and job_id=p_id and expira_em>now()) then raise exception 'Monitor não autorizado' using errcode='42501';end if;
 select * into j from public.iad_estrategia_monitor_execucoes where id=p_id and status='executando' for update;
 if j.id is null then return false;end if;
 if not exists(select 1 from public.perfis p join public.tenants t on t.id=p.tenant_id where p.id=j.gestor_id and p.tenant_id=j.tenant_id and p.papel='gestor' and p.ativo is true and t.ativo is true)
 or not exists(select 1 from public.iad_estrategia_revisoes r where r.tenant_id=j.tenant_id and r.estado='aprovado'
 and r.revisao=(select max(r2.revisao) from public.iad_estrategia_revisoes r2 where r2.tenant_id=j.tenant_id and r2.estado='aprovado')
 and r.conteudo->'radar'->>'automatico'='true') then
 update public.iad_estrategia_monitor_execucoes set status='cancelado',erro='Autorização ou monitoramento revogado',terminado_em=now() where id=j.id;
 return false;end if;
 if p_ok then
 if p_conteudo is null or jsonb_typeof(p_conteudo)<>'object' or octet_length(p_conteudo::text)>2000000 then raise exception 'Resultado inválido';end if;
 insert into public.iad_estrategia_acoes(tenant_id,revisao,tipo,conteudo,criado_por)
 values(j.tenant_id,j.revisao,j.tipo,p_conteudo||jsonb_build_object('automatico',true,'execucao_id',j.id),j.gestor_id);
 end if;
 update public.iad_estrategia_monitor_execucoes set status=case when p_ok then 'concluido' else 'falha' end,
 erro=case when p_ok then null else left(coalesce(p_erro,'Falha de execução'),300) end,terminado_em=now() where id=j.id;
 return p_ok;
end $finish$;

create function iad_estrategia_interno.disparar_monitor() returns bigint
language plpgsql security definer set search_path='' as $f$
begin
 if not exists(select 1 from (select distinct on(tenant_id) tenant_id,conteudo from public.iad_estrategia_revisoes where estado='aprovado' order by tenant_id,revisao desc) s join public.tenants t on t.id=s.tenant_id and t.ativo where s.conteudo->'radar'->>'automatico'='true' and exists(select 1 from public.perfis p where p.tenant_id=s.tenant_id and p.papel='gestor' and p.ativo)) then return null;end if;
 return net.http_post(url:='https://drhonmdffhnwamwzynrs.supabase.co/functions/v1/estrategia-ia',headers:=jsonb_build_object('Content-Type','application/json','X-IAD-Monitor',iad_estrategia_interno.emitir_ticket()),body:='{"tipo":"monitor"}'::jsonb,timeout_milliseconds:=145000);
end $f$;
revoke all on function iad_estrategia_interno.disparar_monitor() from public,anon,authenticated;
