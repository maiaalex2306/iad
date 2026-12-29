\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create schema auth;
grant usage on schema auth to authenticated,anon;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table public.tenants(id uuid primary key,ativo boolean not null);
create table public.perfis(id uuid primary key,tenant_id uuid,papel text,ativo boolean not null);
create function public.meu_tenant() returns uuid language sql stable security definer set search_path=public as $$
 select p.tenant_id from public.perfis p join public.tenants t on t.id=p.tenant_id where p.id=auth.uid() and p.ativo and t.ativo
$$;
create function public.sou_admin() returns boolean language sql stable security definer set search_path=public as $$
 select coalesce((select papel='admin' and ativo from public.perfis where id=auth.uid()),false)
$$;
alter table public.tenants enable row level security;
grant select on public.tenants to authenticated;
create policy tenants_visiveis on public.tenants for select to authenticated using(id=public.meu_tenant() or public.sou_admin());
insert into public.tenants values ('10000000-0000-0000-0000-000000000001',true),('10000000-0000-0000-0000-000000000002',true),('10000000-0000-0000-0000-000000000003',false);
insert into public.perfis values
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','gestor',true),
 ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','gestor',true),
 ('20000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000002','gestor',true),
 ('20000000-0000-0000-0000-000000000004',null,'admin',true);
\i /tmp/iad-consultas-salvas.sql
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',false);
insert into public.iad_consultas_salvas(tenant_id,pergunta) values('10000000-0000-0000-0000-000000000001','Consulta A');
do $$ begin
 if (select count(*) from public.iad_consultas_salvas)<>1 then raise exception 'own read failed';end if;
 begin insert into public.iad_consultas_salvas(tenant_id,pergunta) values('10000000-0000-0000-0000-000000000002','blocked');raise exception 'cross tenant insert allowed';exception when insufficient_privilege then null;end;
 begin insert into public.iad_consultas_salvas(tenant_id,dono_id,pergunta) values('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','blocked');raise exception 'owner override allowed';exception when insufficient_privilege then null;end;
 begin update public.iad_consultas_salvas set pergunta='blocked';raise exception 'update allowed';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000002',false);
do $$ begin if exists(select 1 from public.iad_consultas_salvas) then raise exception 'same tenant owner leak';end if;delete from public.iad_consultas_salvas;end $$;
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000003',false);
do $$ begin if exists(select 1 from public.iad_consultas_salvas) then raise exception 'cross tenant read';end if;end $$;
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000004',false);
do $$ begin
 if exists(select 1 from public.iad_consultas_salvas) then raise exception 'admin sees others';end if;
 begin insert into public.iad_consultas_salvas(tenant_id,pergunta) values('10000000-0000-0000-0000-000000000003','blocked');raise exception 'inactive tenant allowed';exception when insufficient_privilege then null;end;
end $$;
insert into public.iad_consultas_salvas(tenant_id,pergunta) values('10000000-0000-0000-0000-000000000002','Admin private');
reset role;
update public.perfis set ativo=false where id='20000000-0000-0000-0000-000000000004';
set role authenticated;
do $$ begin if exists(select 1 from public.iad_consultas_salvas) then raise exception 'inactive admin sees history';end if;end $$;
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',false);
do $$ begin if (select count(*) from public.iad_consultas_salvas)<>1 then raise exception 'other owner deleted record';end if;end $$;
delete from public.iad_consultas_salvas;
do $$ begin if exists(select 1 from public.iad_consultas_salvas) then raise exception 'own deletion failed';end if;end $$;
reset role;
set role anon;
do $$ begin begin perform * from public.iad_consultas_salvas;raise exception 'anonymous read';exception when insufficient_privilege then null;end;end $$;
reset role;
select 'RLS passed: owner, tenant, administrator, inactive tenant/user, no update, explicit deletion, anonymous denial' as result;
