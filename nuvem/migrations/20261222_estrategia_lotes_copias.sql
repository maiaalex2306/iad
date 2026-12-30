-- Cópias imutáveis, por briefing aprovado, reutilizando Storage privado existente.
-- A cópia não substitui dados de outro gestor e não altera estratégia oficial.
create table public.iad_estrategia_lotes_copias (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete restrict,
 briefing_id uuid not null,
 revisao bigint not null,
 sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),
 manifesto jsonb not null check(jsonb_typeof(manifesto)='object' and octet_length(manifesto::text)<=100000),
 criado_por uuid not null default auth.uid(),
 criado_em timestamptz not null default now(),
 foreign key(tenant_id,briefing_id) references public.iad_estrategia_acoes(tenant_id,id) on delete restrict,
 foreign key(tenant_id,revisao) references public.iad_estrategia_revisoes(tenant_id,revisao) on delete restrict,
 unique(tenant_id,briefing_id,sha256)
);
create index iad_estrategia_lotes_copias_busca on public.iad_estrategia_lotes_copias(tenant_id,briefing_id,criado_em desc);
alter table public.iad_estrategia_lotes_copias enable row level security;
revoke all on public.iad_estrategia_lotes_copias from public,anon,authenticated;
grant select on public.iad_estrategia_lotes_copias to authenticated;
grant insert(tenant_id,briefing_id,revisao,sha256,manifesto) on public.iad_estrategia_lotes_copias to authenticated;
create policy estrategia_copias_leitura on public.iad_estrategia_lotes_copias for select to authenticated
using(exists(select 1 from public.perfis p join public.tenants t on t.id=p.tenant_id
 where p.id=(select auth.uid()) and p.papel='gestor' and p.ativo is true and t.ativo is true and p.tenant_id=iad_estrategia_lotes_copias.tenant_id));
create policy estrategia_copias_escrita on public.iad_estrategia_lotes_copias for insert to authenticated
with check(criado_por=(select auth.uid()) and exists(select 1 from public.perfis p join public.tenants t on t.id=p.tenant_id
 where p.id=(select auth.uid()) and p.papel='gestor' and p.ativo is true and t.ativo is true and p.tenant_id=iad_estrategia_lotes_copias.tenant_id)
 and exists(select 1 from public.iad_estrategia_acoes a where a.tenant_id=iad_estrategia_lotes_copias.tenant_id and a.id=iad_estrategia_lotes_copias.briefing_id and a.revisao=iad_estrategia_lotes_copias.revisao and a.tipo='campanha' and a.estado='aprovado'));
create function public.iad_estrategia_validar_copia_lote() returns trigger
language plpgsql security invoker set search_path='' as $copia$
declare part jsonb; total bigint:=0; n integer; tamanho integer; caminho text;
begin
 if new.manifesto->>'formato' is distinct from 'iad-lote-gzip-v1'
 or coalesce(new.manifesto->>'sha256','')<>new.sha256
 or coalesce(new.manifesto->>'linhas','') !~ '^[0-9]{1,5}$'
 or coalesce(new.manifesto->>'bytes','') !~ '^[0-9]{1,9}$'
 or coalesce(jsonb_typeof(new.manifesto->'partes'),'')<>'array' then
  raise exception 'Manifesto inválido' using errcode='23514';end if;
 n:=jsonb_array_length(new.manifesto->'partes');
 if n not between 1 and 64 or (new.manifesto->>'linhas')::integer not between 1 and 10000 then
  raise exception 'Limites de cópia inválidos' using errcode='23514';end if;
 for part in select value from jsonb_array_elements(new.manifesto->'partes') loop
  caminho:=part->>'caminho';
  if coalesce(part->>'hash','') !~ '^[a-f0-9]{64}$'
   or caminho is distinct from (new.tenant_id::text||'/'||(part->>'hash')||'.txt')
   or coalesce(part->>'bytes','') !~ '^[0-9]{1,7}$' then
   raise exception 'Parte inválida' using errcode='23514';end if;
  tamanho:=(part->>'bytes')::integer;
  if tamanho not between 1 and 4194304 or not exists(select 1 from storage.objects o where o.bucket_id='iad-estrategia-privada' and o.name=caminho) then
   raise exception 'Parte ausente ou inválida' using errcode='23514';end if;
  total:=total+tamanho;
 end loop;
 if total<>(new.manifesto->>'bytes')::bigint then raise exception 'Tamanho divergente' using errcode='23514';end if;
 return new;
end $copia$;
revoke all on function public.iad_estrategia_validar_copia_lote() from public,anon,authenticated;
create trigger iad_estrategia_copia_validar before insert on public.iad_estrategia_lotes_copias for each row execute function public.iad_estrategia_validar_copia_lote();
-- Indicadores complementares com datas efetivas e vínculos explícitos.
create function public.iad_estrategia_atividade(p_tenant uuid,p_dias integer default 90)
returns jsonb language plpgsql stable security invoker set search_path='' as $ind$
declare inicio date; fim date:=current_date; resultado jsonb;
begin
 if current_user<>'service_role' and not exists(select 1 from public.perfis p join public.tenants t on t.id=p.tenant_id
 where p.id=(select auth.uid()) and p.papel='gestor' and p.ativo is true and t.ativo is true and p.tenant_id=p_tenant) then
 raise exception 'Acesso restrito a gestor da empresa' using errcode='42501';end if;
 inicio:=fim-greatest(1,least(coalesce(p_dias,90),365));
 with a as (select t.id,t.contato_id,t.tipo,t.com_relato,t.sem_registro,coalesce(nullif(o.campanha,''),'Sem vínculo de campanha') campanha
 from public.tarefas t left join public.oportunidades o on o.tenant_id=t.tenant_id and o.id=t.oportunidade_id
 where t.tenant_id=p_tenant and t.status='concluida' and t.concluida_em between inicio and fim),
 v as (select o.id,coalesce(nullif(o.campanha,''),'Sem vínculo de campanha') campanha,
 case when coalesce(o.desfecho->>'data','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}($|T)' and pg_input_is_valid(left(o.desfecho->>'data',10),'date') then left(o.desfecho->>'data',10)::date end data,
 case when jsonb_typeof(o.desfecho->'valorFinal')='number' then (o.desfecho->>'valorFinal')::numeric
 when coalesce(o.desfecho->>'valorFinal','') ~ '^[0-9]{1,18}([.][0-9]{1,8})?$' then (o.desfecho->>'valorFinal')::numeric end valor
 from public.oportunidades o where o.tenant_id=p_tenant and o.desfecho->>'tipo'='ganho'),
 vf as (select * from v where data between inicio and fim)
 select jsonb_build_object('inicio',inicio,'fim',fim,'fonte_atividade','tarefas.status=concluida; tarefas.concluida_em',
 'fonte_vendas','oportunidades.desfecho.tipo=ganho; desfecho.data; valorFinal',
 'atividades_concluidas',(select count(*) from a),'contatos_com_atividade',(select count(distinct nullif(contato_id,'')) from a),
 'atividades_com_relato',(select count(*) from a where com_relato is true and coalesce(sem_registro,false)=false),
 'atividades_por_tipo',coalesce((select jsonb_agg(to_jsonb(x) order by x.total desc) from(select coalesce(nullif(tipo,''),'Sem tipo') tipo,count(*) total,count(distinct nullif(contato_id,'')) contatos from a group by 1)x),'[]'::jsonb),
 'atividades_por_campanha',coalesce((select jsonb_agg(to_jsonb(x) order by x.total desc) from(select campanha,count(*) total,count(distinct nullif(contato_id,'')) contatos from a group by 1)x),'[]'::jsonb),
 'vendas_fechadas',(select count(*) from vf),'valor_final_registrado',(select sum(valor) from vf),
 'vendas_sem_valor',(select count(*) from vf where valor is null),'ganhos_sem_data_valida',(select count(*) from v where data is null),
 'vendas_por_campanha',coalesce((select jsonb_agg(to_jsonb(x) order by x.total desc) from(select campanha,count(*) total,sum(valor) valor_final,count(*) filter(where valor is null) sem_valor from vf group by 1)x),'[]'::jsonb))
 into resultado;return resultado;
end $ind$;
revoke all on function public.iad_estrategia_atividade(uuid,integer) from public,anon;
grant execute on function public.iad_estrategia_atividade(uuid,integer) to authenticated,service_role;
