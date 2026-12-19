-- Monitor em servidor: somente estratégia oficial com opt-in do gestor.
-- Não instala extensões nem ativa o cron; a ativação é etapa operacional separada.
create schema iad_estrategia_interno;
revoke all on schema iad_estrategia_interno from public,anon,authenticated;
select vault.create_secret(gen_random_uuid()::text||gen_random_uuid()::text,
 'iad_estrategia_monitor_token','Token dedicado somente ao agendador estratégico',null);
create table public.iad_estrategia_monitor_execucoes (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete restrict,
 gestor_id uuid not null,
 revisao bigint not null,
 tipo text not null check(tipo in ('mercado','analise')),
 periodo date not null,
 status text not null default 'executando' check(status in ('executando','concluido','falha','cancelado')),
 erro text check(length(erro)<=300),
 criado_em timestamptz not null default now(),
 terminado_em timestamptz,
 unique(tenant_id,tipo,periodo),
 foreign key(tenant_id,revisao) references public.iad_estrategia_revisoes(tenant_id,revisao) on delete restrict
);
create index iad_estrategia_monitor_tenant_data on public.iad_estrategia_monitor_execucoes(tenant_id,criado_em desc);
alter table public.iad_estrategia_monitor_execucoes enable row level security;
revoke all on public.iad_estrategia_monitor_execucoes from public,anon,authenticated;
grant select on public.iad_estrategia_monitor_execucoes to authenticated;
create policy estrategia_monitor_leitura on public.iad_estrategia_monitor_execucoes for select to authenticated
using(exists(select 1 from public.perfis p join public.tenants t on t.id=p.tenant_id where p.id=(select auth.uid()) and p.papel='gestor' and p.ativo is true and t.ativo is true and p.tenant_id=iad_estrategia_monitor_execucoes.tenant_id));
create function iad_estrategia_interno.validar_token(p_token text) returns boolean
language sql stable security definer set search_path='' as $tok$
 select coalesce(length(p_token) between 60 and 100 and exists(
 select 1 from vault.decrypted_secrets v where v.name='iad_estrategia_monitor_token'
 and sha256(convert_to(v.decrypted_secret,'UTF8'))=sha256(convert_to(p_token,'UTF8'))),false)
$tok$;
revoke all on function iad_estrategia_interno.validar_token(text) from public,anon,authenticated;
create function public.iad_estrategia_monitor_claim(p_token text) returns jsonb
language plpgsql security definer set search_path='' as $claim$
declare job public.iad_estrategia_monitor_execucoes%rowtype; hoje date:=timezone('America/Sao_Paulo',now())::date;
begin
 if not iad_estrategia_interno.validar_token(p_token) then raise exception 'Monitor não autorizado' using errcode='42501';end if;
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
 return jsonb_build_object('id',job.id,'tenant_id',job.tenant_id,'gestor_id',job.gestor_id,'tipo',job.tipo,'revisao',job.revisao,
 'conteudo',(select r.conteudo from public.iad_estrategia_revisoes r where r.tenant_id=job.tenant_id and r.revisao=job.revisao));
end $claim$;
revoke all on function public.iad_estrategia_monitor_claim(text) from public,anon,authenticated;
grant execute on function public.iad_estrategia_monitor_claim(text) to service_role;
create function public.iad_estrategia_monitor_finish(p_token text,p_id uuid,p_ok boolean,p_conteudo jsonb,p_erro text default null) returns boolean
language plpgsql security definer set search_path='' as $finish$
declare j public.iad_estrategia_monitor_execucoes%rowtype;
begin
 if not iad_estrategia_interno.validar_token(p_token) then raise exception 'Monitor não autorizado' using errcode='42501';end if;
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
revoke all on function public.iad_estrategia_monitor_finish(text,uuid,boolean,jsonb,text) from public,anon,authenticated;
grant execute on function public.iad_estrategia_monitor_finish(text,uuid,boolean,jsonb,text) to service_role;
