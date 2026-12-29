-- Roteamento determinístico por empresa, nome exato da campanha (trim/case)
-- e função comercial. Não altera oportunidades existentes nem a ponte LH.
begin;
create table public.pipeline_campanha_rotas(
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 campanha text not null check(char_length(campanha) between 1 and 300 and campanha=lower(btrim(campanha))),
 funcao_comercial text not null check(funcao_comercial in ('Prospecção','Conexão','Diagnóstico','Benefícios','Proposta','Validação','Fechamento','Venda')),
 pipeline_id uuid not null,
 etapa_id uuid not null,
 primary key(tenant_id,campanha,funcao_comercial),
 foreign key(tenant_id,pipeline_id,etapa_id) references public.pipeline_etapas(tenant_id,pipeline_id,id)
);
alter table public.pipeline_campanha_rotas enable row level security;
revoke all on public.pipeline_campanha_rotas from public,anon,authenticated;
grant select on public.pipeline_campanha_rotas to authenticated;
create policy pipeline_rotas_leitura on public.pipeline_campanha_rotas for select to authenticated
using(exists(select 1 from public.pipelines p where p.tenant_id=pipeline_campanha_rotas.tenant_id and p.id=pipeline_campanha_rotas.pipeline_id));
create function iad_multipipeline_interno.rota_salvar(p_tenant uuid,p_campanha text,p_funcao text,p_pipeline uuid,p_etapa uuid) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare c text:=lower(btrim(p_campanha));
begin
 perform iad_multipipeline_interno.autorizar(p_tenant);
 if c is null or char_length(c) not between 1 and 300 or p_funcao is null or p_funcao not in ('Prospecção','Conexão','Diagnóstico','Benefícios','Proposta','Validação','Fechamento','Venda')
 then raise exception 'Campanha ou função comercial inválida' using errcode='22023'; end if;
 if p_pipeline is null and p_etapa is null then
  delete from public.pipeline_campanha_rotas where tenant_id=p_tenant and campanha=c and funcao_comercial=p_funcao;
  return;
 end if;
 if p_pipeline is null or p_etapa is null then raise exception 'Informe pipeline e etapa' using errcode='22023';end if;
 perform pg_advisory_xact_lock_shared(hashtextextended('iad-multipipeline:'||p_pipeline::text,0));
 if not exists(select 1 from public.pipeline_etapas e join public.pipelines p on p.id=e.pipeline_id and p.tenant_id=e.tenant_id
  where e.tenant_id=p_tenant and e.pipeline_id=p_pipeline and e.id=p_etapa and e.funcao_comercial=p_funcao and e.ativo and p.ativo)
 then raise exception 'Destino incompatível ou indisponível' using errcode='23514';end if;
 insert into public.pipeline_campanha_rotas values(p_tenant,c,p_funcao,p_pipeline,p_etapa)
 on conflict(tenant_id,campanha,funcao_comercial) do update set pipeline_id=excluded.pipeline_id,etapa_id=excluded.etapa_id;
end $$;
revoke all on function iad_multipipeline_interno.rota_salvar(uuid,text,text,uuid,uuid) from public,anon,authenticated;
grant execute on function iad_multipipeline_interno.rota_salvar(uuid,text,text,uuid,uuid) to authenticated;
create function public.iad_pipeline_rota_salvar(p_tenant uuid,p_campanha text,p_funcao text,p_pipeline uuid,p_etapa uuid) returns void
language sql security invoker set search_path=pg_catalog as $$select iad_multipipeline_interno.rota_salvar(p_tenant,p_campanha,p_funcao,p_pipeline,p_etapa)$$;
revoke all on function public.iad_pipeline_rota_salvar(uuid,text,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.iad_pipeline_rota_salvar(uuid,text,text,uuid,uuid) to authenticated;
-- Trigger interno usa apenas os IDs configurados pelo gestor. A função
-- comercial permanece exatamente a recebida (inclusive ACK de clientes antigos).
create function iad_multipipeline_interno.rota_nova_oportunidade() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
declare r public.pipeline_campanha_rotas%rowtype;
begin
 if new.pipeline_id is not null or new.etapa_id is not null or nullif(btrim(new.campanha),'') is null then return new;end if;
 select * into r from public.pipeline_campanha_rotas where tenant_id=new.tenant_id and campanha=lower(btrim(new.campanha)) and funcao_comercial=new.etapa;
 if found then
  perform pg_advisory_xact_lock_shared(hashtextextended('iad-multipipeline:'||r.pipeline_id::text,0));
  if exists(select 1 from public.pipeline_etapas e join public.pipelines p on p.id=e.pipeline_id and p.tenant_id=e.tenant_id
   where e.tenant_id=new.tenant_id and e.pipeline_id=r.pipeline_id and e.id=r.etapa_id and e.ativo and p.ativo and e.funcao_comercial=new.etapa)
  then new.pipeline_id:=r.pipeline_id;new.etapa_id:=r.etapa_id;end if;
 end if;
 return new;
end $$;
revoke all on function iad_multipipeline_interno.rota_nova_oportunidade() from public,anon,authenticated;
create trigger aa_iad_multipipeline_rota before insert on public.oportunidades
for each row execute function iad_multipipeline_interno.rota_nova_oportunidade();
-- Catálogo é editado transacionalmente: conferir vínculos no fim da operação.
create function iad_multipipeline_interno.rotas_integras() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
 if exists(select 1 from public.pipeline_campanha_rotas r join public.pipeline_etapas e on e.id=r.etapa_id and e.pipeline_id=r.pipeline_id and e.tenant_id=r.tenant_id
  join public.pipelines p on p.id=r.pipeline_id and p.tenant_id=r.tenant_id
  where r.tenant_id=new.tenant_id and (not p.ativo or not e.ativo or e.funcao_comercial<>r.funcao_comercial))
 then raise exception 'Reconfigure as rotas de campanha antes de alterar ou arquivar o destino' using errcode='23514';end if;
 return null;
end $$;
revoke all on function iad_multipipeline_interno.rotas_integras() from public,anon,authenticated;
create constraint trigger iad_mp_rotas_pipeline after update on public.pipelines deferrable initially deferred for each row execute function iad_multipipeline_interno.rotas_integras();
create constraint trigger iad_mp_rotas_etapa after update on public.pipeline_etapas deferrable initially deferred for each row execute function iad_multipipeline_interno.rotas_integras();
create function public.iad_pipeline_rotas_listar(p_tenant uuid)
returns setof public.pipeline_campanha_rotas language sql stable security invoker set search_path=pg_catalog
as $$select * from public.pipeline_campanha_rotas where tenant_id=p_tenant order by campanha,funcao_comercial$$;
revoke all on function public.iad_pipeline_rotas_listar(uuid) from public,anon,authenticated;
grant execute on function public.iad_pipeline_rotas_listar(uuid) to authenticated;
commit;
