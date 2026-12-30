-- Etapa 01: ingresso WhatsApp sem tenant presumido. Nenhuma mensagem existente é alterada.
create schema if not exists iad_whatsapp_interno;
revoke all on schema iad_whatsapp_interno from public,anon,authenticated;
grant usage on schema iad_whatsapp_interno to service_role;
create table iad_whatsapp_interno.pendencias (
 phone_number_id text not null, waba_id text not null, id text not null,
 dados jsonb not null, recebida_em timestamptz not null default now(),
 primary key(phone_number_id,waba_id,id)
);
alter table iad_whatsapp_interno.pendencias enable row level security;
revoke all on table iad_whatsapp_interno.pendencias from public,anon,authenticated;
grant select,insert on table iad_whatsapp_interno.pendencias to service_role;
-- Cadastro de identidade Meta por administrador, até existir vínculo verificado do gestor.
create policy wa_numero_admin_insert on public.whatsapp_numeros as restrictive for insert to authenticated
with check ((select public.sou_admin()));
create policy wa_numero_admin_update on public.whatsapp_numeros as restrictive for update to authenticated
using ((select public.sou_admin())) with check ((select public.sou_admin()));
create policy wa_numero_admin_delete on public.whatsapp_numeros as restrictive for delete to authenticated
using ((select public.sou_admin()));
-- Apenas o servidor com chave de serviço chama esta operação. Invoker, sem escalada.
create function public.iad_whatsapp_receber(p_linhas jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $wa$
declare resultado jsonb;
begin
 if jsonb_typeof(p_linhas) is distinct from 'array' or jsonb_array_length(p_linhas)>500 then
  raise exception 'Lote inválido' using errcode='22023';
 end if;
 if exists(select 1 from jsonb_array_elements(p_linhas) j where jsonb_typeof(j) is distinct from 'object' or coalesce(j->>'id','')='' or coalesce(j->>'phone_number_id','')='' or coalesce(j->>'telefone','')='' or coalesce(j->>'direcao','') not in ('entrada','saida') or coalesce(j->>'origem','') not in ('api','celular','historico')) then
  raise exception 'Mensagem inválida' using errcode='22023';
 end if;
 with entrada as materialized (
  select j, j->>'id' id, j->>'phone_number_id' phone, coalesce(j->>'waba_id','') waba
  from jsonb_array_elements(p_linhas) j
 ), numeros as materialized (
  select n.phone_number_id,n.waba_id,n.tenant_id
  from public.whatsapp_numeros n join public.tenants t on t.id=n.tenant_id
  where n.ativo is true and t.ativo is true and coalesce(n.waba_id,'')<>'' and n.phone_number_id in(select phone from entrada)
  for share of n,t
 ), roteadas as materialized (
  select e.*, n.tenant_id from entrada e left join numeros n on n.phone_number_id=e.phone and n.waba_id=e.waba
 ), inseridas as (
  insert into public.mensagens_whatsapp(id,tenant_id,phone_number_id,telefone,telefone_curto,nome_exibicao,direcao,origem,tipo,texto,midia_id,enviada_em,lida)
  select id,tenant_id,phone,j->>'telefone',j->>'telefone_curto',j->>'nome_exibicao',j->>'direcao',j->>'origem',j->>'tipo',j->>'texto',j->>'midia_id',(j->>'enviada_em')::timestamptz,coalesce((j->>'lida')::boolean,false)
  from roteadas where tenant_id is not null
  on conflict(id) do nothing returning id
 ), retidas as (
  insert into iad_whatsapp_interno.pendencias(phone_number_id,waba_id,id,dados)
  select phone,waba,id,j-'tenant_id' from roteadas where tenant_id is null
  on conflict(phone_number_id,waba_id,id) do nothing returning id
 )
 select jsonb_build_object('recebidas',(select count(*) from entrada),'roteadas',(select count(*) from roteadas where tenant_id is not null),'retidas',(select count(*) from roteadas where tenant_id is null),'inseridas',(select count(*) from inseridas),'novas_retidas',(select count(*) from retidas)) into resultado;
 return resultado;
end $wa$;
revoke all on function public.iad_whatsapp_receber(jsonb) from public,anon,authenticated;
grant execute on function public.iad_whatsapp_receber(jsonb) to service_role;
