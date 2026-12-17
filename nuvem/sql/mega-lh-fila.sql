-- Fila durável LH por conexão. Recebimento não é baixa nem criação de oportunidade.
create table iad_gestao_interno.lh_entradas(
 conexao_id uuid not null references iad_gestao_interno.conexoes(id) on delete restrict,
 entrega_id text not null check(entrega_id ~ '^[A-Za-z0-9-]{1,128}$'),
 tenant_id uuid not null references public.tenants(id),
 dados jsonb not null, recebido_em timestamptz not null default now(),
 destino uuid, distribuido_por uuid, distribuido_em timestamptz,
 primary key(conexao_id,entrega_id)
);
create index iad_lh_entradas_tenant on iad_gestao_interno.lh_entradas(tenant_id,conexao_id,recebido_em desc,entrega_id);
alter table iad_gestao_interno.lh_entradas enable row level security;
revoke all on iad_gestao_interno.lh_entradas from public,anon,authenticated;
-- Só o servidor pode materializar payload recebido da ponte, após verificar a sessão.
create function public.iad_lh_registrar_entradas(p_usuario uuid,p_conexao uuid,p_itens jsonb)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare c iad_gestao_interno.conexoes; n int; novos int; total int; scope jsonb;
begin
 scope:=public.iad_lh_conexao_resolver(p_usuario,p_conexao);
 if scope is null then raise exception 'Conexão não autorizada' using errcode='42501';end if;
 select * into c from iad_gestao_interno.conexoes where id=p_conexao and ativo for share;
 if not found then raise exception 'Conexão inativa' using errcode='42501';end if;
 if jsonb_typeof(p_itens) is distinct from 'array' or jsonb_array_length(p_itens)>500 or octet_length(p_itens::text)>8388608 then raise exception 'Lote inválido' using errcode='22023';end if;
 if exists(select 1 from jsonb_array_elements(p_itens) x where jsonb_typeof(x)<>'object' or coalesce(x->>'id','')!~'^[A-Za-z0-9-]{1,128}$' or not(x?'dados')) then raise exception 'Entrega inválida' using errcode='22023';end if;
 if exists(select 1 from jsonb_array_elements(p_itens) x group by x->>'id' having count(distinct x)>1) then raise exception 'Entrega conflitante' using errcode='23505';end if;
 -- Uma conexão serializa suas gravações, não outras empresas/conexões.
 perform pg_advisory_xact_lock(hashtextextended(p_conexao::text,7612));
 if exists(select 1 from jsonb_array_elements(p_itens) x join iad_gestao_interno.lh_entradas e on e.conexao_id=p_conexao and e.entrega_id=x->>'id' where e.dados is distinct from x) then raise exception 'Entrega conflitante' using errcode='23505';end if;
 insert into iad_gestao_interno.lh_entradas(conexao_id,entrega_id,tenant_id,dados,destino)
 select distinct p_conexao,x->>'id',c.tenant_id,x,case when c.escopo='usuario' then c.responsavel else null end from jsonb_array_elements(p_itens) x on conflict(conexao_id,entrega_id) do nothing;
 get diagnostics novos=row_count;
 select count(distinct x->>'id') into total from jsonb_array_elements(p_itens) x;
 return jsonb_build_object('estado','ok','novos',novos,'confirmados',total);
end $f$;
revoke all on function public.iad_lh_registrar_entradas(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.iad_lh_registrar_entradas(uuid,uuid,jsonb) to service_role;
-- O gestor enxerga toda a fila da própria empresa; destinatário vê somente atribuições dele.
create function public.iad_lh_fila(p_tenant uuid,p_conexao uuid,p_offset int default 0)
returns table(entrega_id text,dados jsonb,destino uuid,recebido_em timestamptz)
language sql stable security definer set search_path='' as $f$
 select e.entrega_id,e.dados,e.destino,e.recebido_em from iad_gestao_interno.lh_entradas e
 join iad_gestao_interno.conexoes c on c.id=e.conexao_id and c.tenant_id=e.tenant_id
 where e.tenant_id=p_tenant and e.conexao_id=p_conexao and auth.uid() is not null
 and (iad_gestao_interno.gestor_tenant(p_tenant) or
  (c.ativo and c.escopo<>'empresa' and iad_gestao_interno.pode_conexao(c.tenant_id,c.escopo,c.responsavel)) or
  (c.ativo and c.escopo<>'finder' and e.destino=auth.uid() and p_tenant=public.meu_tenant()))
 order by e.recebido_em desc,e.entrega_id limit 101 offset greatest(coalesce(p_offset,0),0)
$f$;
revoke all on function public.iad_lh_fila(uuid,uuid,int) from public,anon,authenticated;
grant execute on function public.iad_lh_fila(uuid,uuid,int) to authenticated;
-- Distribuição explícita com CAS sobre destinatário anterior. Não altera carteira existente.
create function public.iad_lh_distribuir(p_tenant uuid,p_conexao uuid,p_entrega text,p_anterior uuid,p_destino uuid)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare e iad_gestao_interno.lh_entradas;
begin
 if not coalesce(iad_gestao_interno.gestor_tenant(p_tenant),false) then raise exception 'Acesso não autorizado' using errcode='42501';end if;
 if exists(select 1 from iad_gestao_interno.conexoes c where c.id=p_conexao and c.tenant_id=p_tenant and c.escopo='finder') then return jsonb_build_object('estado','carteira_finder');end if;
 if not exists(select 1 from public.perfis where id=p_destino and tenant_id=p_tenant and ativo and papel in ('gestor','usuario')) then raise exception 'Destino inválido' using errcode='42501';end if;
 select * into e from iad_gestao_interno.lh_entradas where tenant_id=p_tenant and conexao_id=p_conexao and entrega_id=p_entrega for update;
 if not found or e.destino is distinct from p_anterior then return jsonb_build_object('estado','conflito_ou_inacessivel');end if;
 if e.destino is distinct from p_destino then
 update iad_gestao_interno.lh_entradas set destino=p_destino,distribuido_por=auth.uid(),distribuido_em=now() where conexao_id=p_conexao and entrega_id=p_entrega;
 end if;
 return jsonb_build_object('estado','ok');
end $f$;
revoke all on function public.iad_lh_distribuir(uuid,uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.iad_lh_distribuir(uuid,uuid,text,uuid,uuid) to authenticated;
