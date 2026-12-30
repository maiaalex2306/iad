-- Banco DESCARTÁVEL de CI. Não rodar no Supabase de produção.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to authenticated,anon;
create table public.tenants(id uuid primary key, ativo boolean not null default true);
create table public.perfis(id uuid primary key, tenant_id uuid references public.tenants, papel text not null, ativo boolean not null default true);
grant select on public.tenants,public.perfis to authenticated;
insert into tenants(id) values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
insert into perfis(id,tenant_id,papel) values
 ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000001','gestor'),
 ('00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000001','usuario');
