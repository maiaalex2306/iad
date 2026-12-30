-- Cadastro comercial independente da identidade de login e da carteira.
create table public.finders (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete restrict,
 tipo text not null check(tipo in ('PF','PJ')),
 nome text not null check(length(btrim(nome)) between 1 and 200),
 email text not null default '' check(length(email)<=254),
 telefone text not null default '' check(length(telefone)<=40),
 observacao text not null default '' check(length(observacao)<=4000),
 ativo boolean not null default true,
 criado_por uuid not null default auth.uid(),
 criado_em timestamptz not null default now(),
 atualizado_em timestamptz not null default now()
);
create index idx_finders_empresa_nome on public.finders(tenant_id,nome,id);
alter table public.finders enable row level security;
revoke all on public.finders from public,anon,authenticated;
grant select on public.finders to authenticated;
grant insert(tenant_id,tipo,nome,email,telefone,observacao,ativo) on public.finders to authenticated;
grant update(tipo,nome,email,telefone,observacao,ativo) on public.finders to authenticated;
grant select,insert,update on public.finders to service_role;
create policy finders_leitura on public.finders for select to authenticated
 using ((select public.sou_admin()) or ((select public.sou_gestor()) and tenant_id=(select public.meu_tenant())));
create policy finders_criacao on public.finders for insert to authenticated
 with check (criado_por=(select auth.uid()) and ((select public.sou_admin()) or ((select public.sou_gestor()) and tenant_id=(select public.meu_tenant()))) and exists(select 1 from public.tenants t where t.id=tenant_id and t.ativo is true));
create policy finders_edicao on public.finders for update to authenticated
 using ((select public.sou_admin()) or ((select public.sou_gestor()) and tenant_id=(select public.meu_tenant())))
 with check (((select public.sou_admin()) or ((select public.sou_gestor()) and tenant_id=(select public.meu_tenant()))) and exists(select 1 from public.tenants t where t.id=tenant_id and t.ativo is true));
create schema if not exists iad_seguranca_interno;
revoke all on schema iad_seguranca_interno from public,anon;
create or replace function iad_seguranca_interno.finder_atualizado()
returns trigger language plpgsql security invoker set search_path='' as $f$
begin new.atualizado_em:=clock_timestamp();return new;end $f$;
revoke all on function iad_seguranca_interno.finder_atualizado() from public,anon,authenticated;
create trigger finder_atualizado before update on public.finders for each row execute function iad_seguranca_interno.finder_atualizado();
