-- Fundação aditiva. Não altera tabelas, políticas, sync ou campanhas existentes.
-- Os documentos estratégicos são texto extraído; arquivos binários terão Storage privado em etapa posterior.
create table public.iad_estrategia_documentos (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete restrict,
  titulo text not null check (length(btrim(titulo)) between 1 and 300),
  texto text not null check (length(btrim(texto)) > 0 and octet_length(texto) <= 2000000),
  hash_texto text not null,
  criado_por uuid not null default auth.uid(),
  criado_em timestamptz not null default now(),
  unique (tenant_id,id),
  unique (tenant_id,hash_texto)
);
create function public.iad_estrategia_calcular_hash() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $hash$
begin
  new.hash_texto := encode(sha256(convert_to(new.texto,'UTF8')),'hex');
  return new;
end $hash$;
revoke all on function public.iad_estrategia_calcular_hash() from public, anon, authenticated;
create trigger iad_estrategia_documento_hash before insert on public.iad_estrategia_documentos
for each row execute function public.iad_estrategia_calcular_hash();
create table public.iad_estrategia_revisoes (
  tenant_id uuid not null references public.tenants(id) on delete restrict,
  revisao bigint not null check (revisao > 0),
  revisao_base bigint,
  documento_id uuid,
  estado text not null default 'rascunho' check (estado in ('rascunho','aprovado')),
  conteudo jsonb not null check (jsonb_typeof(conteudo) = 'object' and octet_length(conteudo::text) <= 2000000),
  criado_por uuid not null default auth.uid(),
  criado_em timestamptz not null default now(),
  primary key (tenant_id,revisao),
  foreign key (tenant_id,revisao_base) references public.iad_estrategia_revisoes(tenant_id,revisao) on delete restrict,
  foreign key (tenant_id,documento_id) references public.iad_estrategia_documentos(tenant_id,id) on delete restrict,
  check ((revisao = 1 and revisao_base is null) or
         (revisao > 1 and revisao_base is not null and revisao_base = revisao - 1))
);
alter table public.iad_estrategia_documentos enable row level security;
alter table public.iad_estrategia_revisoes enable row level security;
revoke all on public.iad_estrategia_documentos, public.iad_estrategia_revisoes from public, anon, authenticated;
grant select on public.iad_estrategia_documentos, public.iad_estrategia_revisoes to authenticated;
grant insert (tenant_id,titulo,texto) on public.iad_estrategia_documentos to authenticated;
grant insert (tenant_id,revisao,revisao_base,documento_id,estado,conteudo) on public.iad_estrategia_revisoes to authenticated;
-- Somente gestor ativo da própria empresa ativa. Sem exceção para admin.
create policy estrategia_documentos_select on public.iad_estrategia_documentos for select to authenticated
using (exists (select 1 from public.perfis p join public.tenants t on t.id=p.tenant_id
where p.id=(select auth.uid()) and p.papel='gestor' and p.ativo is true and t.ativo is true and p.tenant_id=iad_estrategia_documentos.tenant_id));
create policy estrategia_documentos_insert on public.iad_estrategia_documentos for insert to authenticated
with check (criado_por=(select auth.uid()) and exists (select 1 from public.perfis p join public.tenants t on t.id=p.tenant_id
where p.id=(select auth.uid()) and p.papel='gestor' and p.ativo is true and t.ativo is true and p.tenant_id=iad_estrategia_documentos.tenant_id));
create policy estrategia_revisoes_select on public.iad_estrategia_revisoes for select to authenticated
using (exists (select 1 from public.perfis p join public.tenants t on t.id=p.tenant_id
where p.id=(select auth.uid()) and p.papel='gestor' and p.ativo is true and t.ativo is true and p.tenant_id=iad_estrategia_revisoes.tenant_id));
create policy estrategia_revisoes_insert on public.iad_estrategia_revisoes for insert to authenticated
with check (criado_por=(select auth.uid()) and exists (select 1 from public.perfis p join public.tenants t on t.id=p.tenant_id
where p.id=(select auth.uid()) and p.papel='gestor' and p.ativo is true and t.ativo is true and p.tenant_id=iad_estrategia_revisoes.tenant_id));
-- Sem UPDATE/DELETE para usuários: histórico append-only. PK e FK impedem sobreposição e saltos de revisão.
create index iad_estrategia_revisoes_documento_idx on public.iad_estrategia_revisoes(tenant_id,documento_id);
