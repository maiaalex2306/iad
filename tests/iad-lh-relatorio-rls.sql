\set ON_ERROR_STOP on
-- Isolated PostgreSQL only; runs after iad-memoria-rls.sql.
reset role;
create function public.sou_gestor() returns boolean language sql stable security definer set search_path=public as $$select coalesce((select papel='gestor' and ativo from public.perfis where id=auth.uid()),false)$$;
insert into public.perfis values
 ('20000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000001','usuario',true),
 ('20000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000001','usuario',true);
update public.perfis set ativo=true where id='20000000-0000-0000-0000-000000000004';
create schema iad_lh_interno;
create schema iad_gestao_interno;
grant usage on schema iad_lh_interno to authenticated;
create function iad_lh_interno.autorizar(p_tenant uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_tenant is null or not(public.sou_admin() or coalesce(public.meu_tenant()=p_tenant,false)) or not exists(select 1 from public.tenants t where t.id=p_tenant and t.ativo)
 then raise exception 'Empresa ou sessão não autorizada.' using errcode='42501';end if;
end $$;
create function iad_lh_interno.visivel(p_tenant uuid,p_dono uuid) returns boolean language sql stable security definer set search_path='' as $$select public.sou_admin() or(coalesce(public.meu_tenant()=p_tenant,false) and(public.sou_gestor() or p_dono is null or p_dono=auth.uid()))$$;
revoke all on function iad_lh_interno.autorizar(uuid),iad_lh_interno.visivel(uuid,uuid) from public,anon,authenticated;
create table public.contas(id text primary key,tenant_id uuid,nome text,criado_em date,dono_id uuid);
create table public.contatos(like public.contas including all);
create table public.oportunidades(id text primary key,tenant_id uuid,titulo text,criado_em date,dono_id uuid);
create table iad_lh_interno.recebimentos(tenant_id uuid,entrega_id text,reservado_por uuid,estado text,conta_id text,contato_id text,oportunidade_id text,criado_em timestamptz,primary key(tenant_id,entrega_id));
create table iad_gestao_interno.lh_entradas(tenant_id uuid,entrega_id text,recebido_em timestamptz,baixado_em timestamptz);
alter table iad_lh_interno.recebimentos enable row level security;
alter table iad_gestao_interno.lh_entradas enable row level security;
insert into contas values
 ('a1','10000000-0000-0000-0000-000000000001','Conta nova','2025-01-05','20000000-0000-0000-0000-000000000005'),
 ('a2','10000000-0000-0000-0000-000000000001','Conta anterior','2025-01-01','20000000-0000-0000-0000-000000000006'),
 ('b1','10000000-0000-0000-0000-000000000002','SEGREDO','2025-01-05',null);
insert into contatos select * from contas;
insert into oportunidades select * from contas;
insert into iad_lh_interno.recebimentos values
 ('10000000-0000-0000-0000-000000000001','1','20000000-0000-0000-0000-000000000005','importado','a1','a1','a1','2025-01-05 03:00:00+00'),
 ('10000000-0000-0000-0000-000000000001','2','20000000-0000-0000-0000-000000000005','importado','a1','a1','a1','2025-01-05 06:00:00+00'),
 ('10000000-0000-0000-0000-000000000001','3','20000000-0000-0000-0000-000000000006','importado','a2','a2','a2','2025-01-05 12:00:00+00'),
 ('10000000-0000-0000-0000-000000000001','4','20000000-0000-0000-0000-000000000005','reservado',null,null,null,'2025-01-06 02:59:59+00'),
 ('10000000-0000-0000-0000-000000000001','5','20000000-0000-0000-0000-000000000005','excluido',null,null,null,'2025-01-06 03:00:00+00'),
 ('10000000-0000-0000-0000-000000000001','6','20000000-0000-0000-0000-000000000005','importado','b1','b1','b1','2025-01-05 12:00:00+00'),
 ('10000000-0000-0000-0000-000000000002','1','20000000-0000-0000-0000-000000000003','importado','b1','b1','b1','2025-01-05 12:00:00+00');
insert into iad_gestao_interno.lh_entradas values
 ('10000000-0000-0000-0000-000000000001','1','2025-01-05 03:00:00+00','2025-01-05 04:00:00+00'),
 ('10000000-0000-0000-0000-000000000001','2','2025-01-06 02:59:59+00',null),
 ('10000000-0000-0000-0000-000000000001','3','2025-01-06 03:00:00+00',null),
 ('10000000-0000-0000-0000-000000000002','1','2025-01-05 12:00:00+00',null);
\i /tmp/iad-lh-relatorio.sql
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',false);
do $$declare r jsonb;t uuid:='10000000-0000-0000-0000-000000000001';begin
 r:=iad_lh_relatorio_recebimentos(t,'2025-01-05','2025-01-05');
 if (r->>'recibos')::int<>5 or (r->>'importados')::int<>4 or (r->>'reservados')::int<>1 or (r->>'sem_vinculo_completo')::int<>1 or (r#>>'{fila,recebidas}')::int<>2 or (r#>>'{fila,pendentes}')::int<>1 or (r#>>'{vinculos,conta,total}')::int<>2 or (r#>>'{vinculos,contato,novas}')::int<>1 or (r#>>'{vinculos,oportunidade,anteriores}')::int<>1 or r::text like '%SEGREDO%' then raise exception 'total, dedup, fuso ou isolamento incorreto: %',r;end if;
 begin perform iad_lh_relatorio_recebimentos('10000000-0000-0000-0000-000000000002','2025-01-05','2025-01-05');raise exception 'cross tenant permitido';exception when insufficient_privilege then null;end;
 begin perform iad_lh_relatorio_recebimentos(t,'2025-01-05','2026-01-06');raise exception 'intervalo excessivo';exception when invalid_parameter_value then null;end;
 begin perform iad_lh_relatorio_recebimentos(t,'2025-01-05','2025-01-05','20000000-0000-0000-0000-000000000005');raise exception 'filtro permitido ao não admin';exception when insufficient_privilege then null;end;
 r:=iad_lh_relatorio_recebimentos(t,'2025-01-04','2025-01-04');if (r->>'recibos')::int<>0 then raise exception 'zero incorreto';end if;
end $$;
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000005',false);
do $$declare r jsonb;begin
 r:=iad_lh_relatorio_recebimentos('10000000-0000-0000-0000-000000000001','2025-01-05','2025-01-05');
 if (r->>'recibos')::int<>3 or (r->>'importados')::int<>2 or r->>'fila' is not null or (r#>>'{vinculos,conta,total}')::int<>1 or r::text like '%Conta anterior%' then raise exception 'carteira vendedor indevida: %',r;end if;
end $$;
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000004',false);
do $$declare r jsonb;begin
 r:=iad_lh_relatorio_recebimentos('10000000-0000-0000-0000-000000000001','2025-01-05','2025-01-05','20000000-0000-0000-0000-000000000006');
 if (r->>'recibos')::int<>1 or r->>'fila' is not null or r->>'escopo'<>'importador' then raise exception 'filtro admin incorreto';end if;
end $$;
reset role;
update perfis set ativo=false where id='20000000-0000-0000-0000-000000000005';
set role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000005',false);
do $$begin begin perform iad_lh_relatorio_recebimentos('10000000-0000-0000-0000-000000000001','2025-01-05','2025-01-05');raise exception 'inativo permitido';exception when insufficient_privilege then null;end;end $$;
reset role;
set role anon;
do $$begin begin perform iad_lh_relatorio_recebimentos('10000000-0000-0000-0000-000000000001','2025-01-05','2025-01-05');raise exception 'anon permitido';exception when insufficient_privilege then null;end;end $$;
reset role;
select 'IAD_LH_REPORT_PASS: deduplicação, fuso Brasília, autorização, vendedor, admin, vínculos ausentes e zero' as result;
