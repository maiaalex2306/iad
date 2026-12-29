-- Memória privada de perguntas explicitamente salvas; nenhum texto de IA ou chave.
-- Executar como migração em ambiente validado antes de liberar a interface.
begin;
create table public.iad_consultas_salvas (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 dono_id uuid not null default auth.uid() references public.perfis(id) on delete cascade,
 pergunta text not null check (char_length(btrim(pergunta)) between 1 and 1000),
 criado_em timestamptz not null default now()
);
create index iad_consultas_salvas_escopo on public.iad_consultas_salvas(dono_id,tenant_id,criado_em desc,id desc);
alter table public.iad_consultas_salvas enable row level security;
revoke all on table public.iad_consultas_salvas from public, anon, authenticated;
grant select,delete on public.iad_consultas_salvas to authenticated;
grant insert(tenant_id,pergunta) on public.iad_consultas_salvas to authenticated;
create policy consultas_proprias_select on public.iad_consultas_salvas for select to authenticated
using (dono_id=(select auth.uid()) and
 (tenant_id=(select public.meu_tenant()) or (select public.sou_admin())) and
 exists(select 1 from public.tenants t where t.id=tenant_id and t.ativo));
create policy consultas_proprias_insert on public.iad_consultas_salvas for insert to authenticated
with check (dono_id=(select auth.uid()) and
 (tenant_id=(select public.meu_tenant()) or (select public.sou_admin())) and
 exists(select 1 from public.tenants t where t.id=tenant_id and t.ativo));
create policy consultas_proprias_delete on public.iad_consultas_salvas for delete to authenticated
using (dono_id=(select auth.uid()) and
 (tenant_id=(select public.meu_tenant()) or (select public.sou_admin())) and
 exists(select 1 from public.tenants t where t.id=tenant_id and t.ativo));
commit;
