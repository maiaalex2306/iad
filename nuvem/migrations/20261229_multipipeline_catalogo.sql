-- IaD MultiPipeline: catálogo isolado. NÃO aplicar isoladamente em produção.
-- A associação das oportunidades e o CAS serão entregues na integração.
begin;
create schema if not exists iad_multipipeline_interno;
revoke all on schema iad_multipipeline_interno from public, anon, authenticated;
create table public.pipelines (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 nome text not null check (nome=btrim(nome) and char_length(nome) between 1 and 120),
 padrao boolean not null default false,
 ativo boolean not null default true,
 criado_em timestamptz not null default now(),
 unique (tenant_id,id),
 check (not padrao or ativo)
);
create unique index pipelines_nome_unico on public.pipelines(tenant_id,lower(nome));
create unique index pipelines_padrao_unico on public.pipelines(tenant_id) where padrao;
create table public.pipeline_etapas (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null,
 pipeline_id uuid not null,
 nome text not null check(nome=btrim(nome) and char_length(nome) between 1 and 120),
 ordem integer not null check(ordem between 1 and 100),
 funcao_comercial text not null check(funcao_comercial in ('Prospecção','Conexão','Diagnóstico','Benefícios','Proposta','Validação','Fechamento','Venda')),
 tipo text not null check(tipo in ('aberta','ganha')),
 cor text not null default '#64748B' check(cor ~ '^#[0-9A-Fa-f]{6}$'),
 ativo boolean not null default true,
 unique(tenant_id,pipeline_id,id),
 unique(tenant_id,pipeline_id,ordem),
 foreign key(tenant_id,pipeline_id) references public.pipelines(tenant_id,id) on delete cascade,
 check((funcao_comercial='Venda')=(tipo='ganha'))
);
create unique index pipeline_etapas_nome_unico on public.pipeline_etapas(pipeline_id,lower(nome));
create unique index pipeline_etapas_venda_unica on public.pipeline_etapas(pipeline_id) where tipo='ganha';
alter table public.pipelines enable row level security;
alter table public.pipeline_etapas enable row level security;
revoke all on public.pipelines, public.pipeline_etapas from public, anon, authenticated;
grant select on public.pipelines, public.pipeline_etapas to authenticated,service_role;
create policy pipelines_leitura on public.pipelines for select to authenticated using (
 exists(select 1 from public.perfis p join public.tenants t on t.id=pipelines.tenant_id
 where p.id=(select auth.uid()) and p.ativo is true and t.ativo is true
 and (p.papel='admin' or (p.tenant_id=pipelines.tenant_id and p.papel in ('gestor','usuario'))))
);
create policy pipeline_etapas_leitura on public.pipeline_etapas for select to authenticated using (
 exists(select 1 from public.pipelines p where p.tenant_id=pipeline_etapas.tenant_id and p.id=pipeline_etapas.pipeline_id)
);
-- O modelo padrão não pode ser modificado por clientes; não há GRANT de escrita.
create function iad_multipipeline_interno.semear(p_tenant uuid) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare v_pipeline uuid;
begin
 insert into public.pipelines(tenant_id,nome,padrao) values(p_tenant,'Pipeline Padrão IaD',true)
 on conflict (tenant_id) where padrao do nothing returning id into v_pipeline;
 if v_pipeline is null then return; end if;
 insert into public.pipeline_etapas(tenant_id,pipeline_id,nome,ordem,funcao_comercial,tipo,cor)
 select p_tenant,v_pipeline,v.nome,v.ordem,v.nome,case when v.nome='Venda' then 'ganha' else 'aberta' end,v.cor
 from (values ('Prospecção',1,'#64748B'),('Conexão',2,'#0284C7'),('Diagnóstico',3,'#0891B2'),('Benefícios',4,'#0D9488'),('Proposta',5,'#CA8A04'),('Validação',6,'#EA580C'),('Fechamento',7,'#9333EA'),('Venda',8,'#16A34A')) v(nome,ordem,cor);
end $$;
revoke all on function iad_multipipeline_interno.semear(uuid) from public, anon, authenticated;
create function iad_multipipeline_interno.ao_criar_empresa() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin perform iad_multipipeline_interno.semear(new.id); return new; end $$;
revoke all on function iad_multipipeline_interno.ao_criar_empresa() from public, anon, authenticated;
-- Bloqueio curto de criação durante o backfill evita janela sem catálogo.
lock table public.tenants in share row exclusive mode;
create trigger iad_multipipeline_empresa after insert on public.tenants
for each row execute function iad_multipipeline_interno.ao_criar_empresa();
select iad_multipipeline_interno.semear(id) from public.tenants;
-- RPC de criação atômica; o catálogo não é publicado na interface nesta fase.
create function iad_multipipeline_interno.criar(p_tenant uuid,p_nome text,p_etapas jsonb) returns uuid
language plpgsql security definer set search_path=pg_catalog as $$
declare v_pipeline uuid; v_etapa jsonb; v_nome text; v_funcao text; v_cor text; v_ordem integer:=0; v_total integer;
begin
 if auth.uid() is null or not exists(
  select 1 from public.perfis p join public.tenants t on t.id=p_tenant
  where p.id=auth.uid() and p.ativo is true and t.ativo is true
  and (p.papel='admin' or (p.papel='gestor' and p.tenant_id=p_tenant))
 ) then raise exception 'Sem autorização para configurar pipeline' using errcode='42501'; end if;
 if p_nome is null or char_length(btrim(p_nome)) not between 1 and 120
  or jsonb_typeof(p_etapas) is distinct from 'array'
 then raise exception 'Configuração inválida' using errcode='22023'; end if;
 v_total:=jsonb_array_length(p_etapas);
 if v_total not between 2 and 100 then raise exception 'São necessárias 2 a 100 etapas' using errcode='22023'; end if;
 insert into public.pipelines(tenant_id,nome) values(p_tenant,btrim(p_nome)) returning id into v_pipeline;
 for v_etapa in select value from jsonb_array_elements(p_etapas) loop
  v_ordem:=v_ordem+1;
  if jsonb_typeof(v_etapa) is distinct from 'object' or jsonb_typeof(v_etapa->'nome') is distinct from 'string'
   or jsonb_typeof(v_etapa->'funcao_comercial') is distinct from 'string'
   or (v_etapa ? 'cor' and jsonb_typeof(v_etapa->'cor') not in ('string','null'))
  then raise exception 'Etapa inválida' using errcode='22023'; end if;
  v_nome:=btrim(v_etapa->>'nome'); v_funcao:=v_etapa->>'funcao_comercial'; v_cor:=upper(coalesce(v_etapa->>'cor','#64748B'));
  if char_length(v_nome) not between 1 and 120 or v_funcao not in ('Prospecção','Conexão','Diagnóstico','Benefícios','Proposta','Validação','Fechamento','Venda')
   or (v_funcao='Venda')<>(v_ordem=v_total) or v_cor !~ '^#[0-9A-F]{6}$'
  then raise exception 'Etapa inválida: somente a última representa venda' using errcode='22023'; end if;
  insert into public.pipeline_etapas(tenant_id,pipeline_id,nome,ordem,funcao_comercial,tipo,cor)
   values(p_tenant,v_pipeline,v_nome,v_ordem,v_funcao,case when v_ordem=v_total then 'ganha' else 'aberta' end,v_cor);
 end loop;
 return v_pipeline;
end $$;
revoke all on function iad_multipipeline_interno.criar(uuid,text,jsonb) from public, anon, authenticated;
grant usage on schema iad_multipipeline_interno to authenticated;
grant execute on function iad_multipipeline_interno.criar(uuid,text,jsonb) to authenticated;
create function public.iad_pipeline_criar(p_tenant uuid,p_nome text,p_etapas jsonb) returns uuid
language sql security invoker set search_path=pg_catalog as $$
 select iad_multipipeline_interno.criar(p_tenant,p_nome,p_etapas)
$$;
revoke all on function public.iad_pipeline_criar(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.iad_pipeline_criar(uuid,text,jsonb) to authenticated;
commit;
