-- Estratégia comercial, fluxo de atas e histórico de ações (aditivo).
-- Executar apenas depois da fundação 20261218.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('iad-estrategia-privada','iad-estrategia-privada',false,20971520,
array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
'text/plain','text/markdown','text/csv','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
'application/vnd.openxmlformats-officedocument.presentationml.presentation','text/vtt','application/x-subrip','application/octet-stream']);
-- RESTRICTIVE impede que políticas permissivas futuras de outros módulos abram o bucket.
create policy estrategia_bucket_limite on storage.objects as restrictive for all to public
using (bucket_id <> 'iad-estrategia-privada' or exists (
 select 1 from public.perfis p join public.tenants t on t.id=p.tenant_id
 where p.id=(select auth.uid()) and p.papel='gestor' and p.ativo is true and t.ativo is true
 and p.tenant_id::text=(storage.foldername(name))[1]))
with check (bucket_id <> 'iad-estrategia-privada' or exists (
 select 1 from public.perfis p join public.tenants t on t.id=p.tenant_id
 where p.id=(select auth.uid()) and p.papel='gestor' and p.ativo is true and t.ativo is true
 and name ~ ('^'||p.tenant_id::text||'/[0-9a-f]{64}[.](pdf|docx|txt|md|xlsx|pptx|csv|vtt|srt)$')));
create policy estrategia_bucket_leitura on storage.objects for select to authenticated
using (bucket_id='iad-estrategia-privada' and exists (
 select 1 from public.perfis p join public.tenants t on t.id=p.tenant_id
 where p.id=(select auth.uid()) and p.papel='gestor' and p.ativo is true and t.ativo is true
 and p.tenant_id::text=(storage.foldername(name))[1]));
create policy estrategia_bucket_envio on storage.objects for insert to authenticated
with check (bucket_id='iad-estrategia-privada' and exists (
 select 1 from public.perfis p join public.tenants t on t.id=p.tenant_id
 where p.id=(select auth.uid()) and p.papel='gestor' and p.ativo is true and t.ativo is true
 and name ~ ('^'||p.tenant_id::text||'/[0-9a-f]{64}[.](pdf|docx|txt|md|xlsx|pptx|csv|vtt|srt)$')));
create policy estrategia_bucket_sem_update on storage.objects as restrictive for update to public
using (bucket_id <> 'iad-estrategia-privada') with check (bucket_id <> 'iad-estrategia-privada');
create policy estrategia_bucket_sem_delete on storage.objects as restrictive for delete to public
using (bucket_id <> 'iad-estrategia-privada');

create table public.iad_estrategia_acoes (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete restrict,
 revisao bigint,
 tipo text not null check(tipo in ('mercado','analise','campanha','post','email','linkedin','whatsapp','consulta','recomendacao','reuniao')),
 estado text not null default 'rascunho' check (estado in ('rascunho','aprovado')),
 anterior_id uuid,
 conteudo jsonb not null check(jsonb_typeof(conteudo)='object' and octet_length(conteudo::text)<=2000000),
 criado_por uuid not null default auth.uid(),
 criado_em timestamptz not null default now(),
 unique(tenant_id,id),
 unique(tenant_id,anterior_id),
 foreign key(tenant_id,revisao) references public.iad_estrategia_revisoes(tenant_id,revisao),
 foreign key(tenant_id,anterior_id) references public.iad_estrategia_acoes(tenant_id,id),
 check ((estado='rascunho' and anterior_id is null) or (estado='aprovado' and anterior_id is not null))
);
create index iad_estrategia_acoes_tenant_data on public.iad_estrategia_acoes(tenant_id,criado_em desc);
alter table public.iad_estrategia_acoes enable row level security;
revoke all on public.iad_estrategia_acoes from public,anon,authenticated;
grant select on public.iad_estrategia_acoes to authenticated;
grant insert(tenant_id,revisao,tipo,estado,anterior_id,conteudo) on public.iad_estrategia_acoes to authenticated;
create policy estrategia_acoes_leitura on public.iad_estrategia_acoes for select to authenticated
using(exists(select 1 from public.perfis p join public.tenants t on t.id=p.tenant_id
 where p.id=(select auth.uid()) and p.papel='gestor' and p.ativo is true and t.ativo is true and p.tenant_id=iad_estrategia_acoes.tenant_id));
create policy estrategia_acoes_escrita on public.iad_estrategia_acoes for insert to authenticated
with check(criado_por=(select auth.uid()) and exists(select 1 from public.perfis p join public.tenants t on t.id=p.tenant_id
 where p.id=(select auth.uid()) and p.papel='gestor' and p.ativo is true and t.ativo is true and p.tenant_id=iad_estrategia_acoes.tenant_id));
-- Não confundir oportunidades recebidas com tentativas de contato, nem inferir conversão.
create function public.iad_estrategia_indicadores(p_tenant uuid, p_dias integer default 90)
returns jsonb language plpgsql stable security invoker set search_path='' as $ind$
declare inicio date; resultado jsonb;
begin
 if not exists(select 1 from public.perfis p join public.tenants t on t.id=p.tenant_id
 where p.id=(select auth.uid()) and p.papel='gestor' and p.ativo is true and t.ativo is true and p.tenant_id=p_tenant) then
 raise exception 'Acesso restrito a gestor da empresa' using errcode='42501'; end if;
 inicio:=current_date-greatest(1,least(coalesce(p_dias,90),365));
 select jsonb_build_object('fonte','public.oportunidades','inicio',inicio,'fim',current_date,
 'criterio','Oportunidades criadas no período; etapa atual; não representa taxa de resposta ou coorte de fechamento',
 'total',count(*),'valor_cadastrado',coalesce(sum(valor),0),
 'etapas',coalesce((select jsonb_agg(to_jsonb(e) order by e.total desc) from
 (select coalesce(nullif(etapa,''),'Sem etapa') etapa,count(*) total from public.oportunidades
 where tenant_id=p_tenant and criado_em>=inicio group by 1)e),'[]'::jsonb),
 'campanhas',coalesce((select jsonb_agg(to_jsonb(c) order by c.total desc) from
 (select coalesce(nullif(campanha,''),'Sem campanha') campanha,count(*) total,
 count(distinct conta_id) contas from public.oportunidades where tenant_id=p_tenant and criado_em>=inicio
 group by 1 order by 2 desc limit 100)c),'[]'::jsonb))
 into resultado from public.oportunidades where tenant_id=p_tenant and criado_em>=inicio;
 return resultado;
end $ind$;
revoke all on function public.iad_estrategia_indicadores(uuid,integer) from public,anon;
grant execute on function public.iad_estrategia_indicadores(uuid,integer) to authenticated;

-- Uma ata pode ter mais de um original com o mesmo texto extraído. Preservar todos os binários.
create table public.iad_estrategia_anexos(
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete restrict,
 documento_id uuid not null,
 caminho text not null check (caminho ~ ('^'||tenant_id::text||'/[0-9a-f]{64}[.](pdf|docx|txt|md|xlsx|pptx|csv|vtt|srt)$')),
 nome text not null check(length(btrim(nome)) between 1 and 300),
 tamanho integer not null check(tamanho between 1 and 20971520),
 criado_por uuid not null default auth.uid(), criado_em timestamptz not null default now(),
 foreign key(tenant_id,documento_id) references public.iad_estrategia_documentos(tenant_id,id) on delete restrict,
 unique(tenant_id,documento_id,caminho)
);
alter table public.iad_estrategia_anexos enable row level security;
revoke all on public.iad_estrategia_anexos from public,anon,authenticated;
grant select on public.iad_estrategia_anexos to authenticated;
grant insert(tenant_id,documento_id,caminho,nome,tamanho) on public.iad_estrategia_anexos to authenticated;
create policy estrategia_anexos_leitura on public.iad_estrategia_anexos for select to authenticated
using(exists(select 1 from public.perfis p join public.tenants t on t.id=p.tenant_id where p.id=(select auth.uid()) and p.papel='gestor' and p.ativo is true and t.ativo is true and p.tenant_id=iad_estrategia_anexos.tenant_id));
create policy estrategia_anexos_escrita on public.iad_estrategia_anexos for insert to authenticated
with check(criado_por=(select auth.uid()) and exists(select 1 from public.perfis p join public.tenants t on t.id=p.tenant_id where p.id=(select auth.uid()) and p.papel='gestor' and p.ativo is true and t.ativo is true and p.tenant_id=iad_estrategia_anexos.tenant_id)
and exists(select 1 from storage.objects o where o.bucket_id='iad-estrategia-privada' and o.name=iad_estrategia_anexos.caminho));
