
-- Histórico comercial sem copiar o conteúdo da mensagem nem abrir o CRM interno.
create table iad_gestao_interno.finder_mensagem_vinculos(
 tenant_id uuid not null,finder_id uuid not null,canal text not null check(canal in ('email','whatsapp')),mensagem_id text not null,
 conexao_id uuid not null,entrega_id text not null,criado_por uuid not null,criado_em timestamptz not null default now(),
 primary key(tenant_id,finder_id,canal,mensagem_id),
 foreign key(tenant_id,finder_id) references public.finders(tenant_id,id),
 foreign key(conexao_id,entrega_id) references iad_gestao_interno.lh_entradas(conexao_id,entrega_id) on delete restrict
);
create index iad_finder_msg_carteira on iad_gestao_interno.finder_mensagem_vinculos(tenant_id,finder_id,conexao_id,entrega_id);
alter table iad_gestao_interno.finder_mensagem_vinculos enable row level security;
revoke all on iad_gestao_interno.finder_mensagem_vinculos from public,anon,authenticated;
create function public.iad_finder_buscar_carteira(p_busca text default '')
returns table(conexao_id uuid,entrega_id text,dados jsonb)
language plpgsql stable security definer set search_path='' as $f$
declare m iad_gestao_interno.finder_membros;
begin
 m:=iad_gestao_interno.finder_identidade();if m.usuario_id is null then raise exception 'Finder não autorizado' using errcode='42501';end if;
 if length(coalesce(p_busca,''))>200 then raise exception 'Busca inválida' using errcode='22023';end if;
 return query select e.conexao_id,e.entrega_id,e.dados from iad_gestao_interno.lh_entradas e join iad_gestao_interno.conexoes c on c.id=e.conexao_id and c.tenant_id=e.tenant_id where e.tenant_id=m.tenant_id and c.escopo='finder' and c.canal='lh' and c.responsavel=m.finder_id and (coalesce(btrim(p_busca),'')='' or strpos(lower(e.dados::text),lower(btrim(p_busca)))>0) order by e.recebido_em desc,e.entrega_id limit 30;
end $f$;
create function public.iad_finder_mensagem_vincular(p_canal text,p_mensagem text,p_conexao uuid,p_entrega text)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare m iad_gestao_interno.finder_membros;r iad_gestao_interno.finder_mensagem_vinculos;
begin
 m:=iad_gestao_interno.finder_identidade();if m.usuario_id is null then raise exception 'Finder não autorizado' using errcode='42501';end if;
 if not exists(select 1 from iad_gestao_interno.lh_entradas e join iad_gestao_interno.conexoes c on c.id=e.conexao_id and c.tenant_id=e.tenant_id where e.conexao_id=p_conexao and e.entrega_id=p_entrega and e.tenant_id=m.tenant_id and c.escopo='finder' and c.canal='lh' and c.responsavel=m.finder_id) then raise exception 'Oportunidade inacessível' using errcode='42501';end if;
 if p_canal='email' then
  if not exists(select 1 from public.emails e join public.caixas_email c on c.tenant_id=e.tenant_id and c.dono_id=e.dono_id and c.endereco=e.caixa where e.id=p_mensagem and e.tenant_id=m.tenant_id and e.dono_id=m.usuario_id and c.finder_id=m.finder_id) then raise exception 'Mensagem inacessível' using errcode='42501';end if;
 elsif p_canal='whatsapp' then
  if not exists(select 1 from public.mensagens_whatsapp w join public.whatsapp_numeros n on n.tenant_id=w.tenant_id and n.phone_number_id=w.phone_number_id where w.id=p_mensagem and w.tenant_id=m.tenant_id and n.finder_id=m.finder_id and n.ativo and coalesce(n.waba_id,'')<>'') then raise exception 'Mensagem inacessível' using errcode='42501';end if;
 else raise exception 'Canal inválido' using errcode='22023';end if;
 insert into iad_gestao_interno.finder_mensagem_vinculos(tenant_id,finder_id,canal,mensagem_id,conexao_id,entrega_id,criado_por) values(m.tenant_id,m.finder_id,p_canal,p_mensagem,p_conexao,p_entrega,m.usuario_id) on conflict do nothing;
 select * into r from iad_gestao_interno.finder_mensagem_vinculos v where v.tenant_id=m.tenant_id and v.finder_id=m.finder_id and v.canal=p_canal and v.mensagem_id=p_mensagem;
 return jsonb_build_object('estado',case when r.conexao_id=p_conexao and r.entrega_id=p_entrega then 'ok' else 'ja_vinculada' end);
end $f$;
create function public.iad_finder_carteira_mensagens(p_conexao uuid,p_entrega text,p_offset int default 0)
returns table(canal text,id text,direcao text,remetente text,destino text,assunto text,corpo text,enviada_em timestamptz)
language plpgsql stable security definer set search_path='' as $f$
declare m iad_gestao_interno.finder_membros;
begin
 m:=iad_gestao_interno.finder_identidade();if m.usuario_id is null then raise exception 'Finder não autorizado' using errcode='42501';end if;
 if not exists(select 1 from iad_gestao_interno.lh_entradas e join iad_gestao_interno.conexoes c on c.id=e.conexao_id and c.tenant_id=e.tenant_id where e.conexao_id=p_conexao and e.entrega_id=p_entrega and e.tenant_id=m.tenant_id and c.escopo='finder' and c.canal='lh' and c.responsavel=m.finder_id) then raise exception 'Oportunidade inacessível' using errcode='42501';end if;
 return query select x.* from (
 select 'email'::text as canal,e.id,e.direcao,e.de as remetente,e.para as destino,e.assunto,e.corpo,e.enviada_em from iad_gestao_interno.finder_mensagem_vinculos v join public.emails e on e.id=v.mensagem_id and e.tenant_id=v.tenant_id join public.caixas_email c on c.tenant_id=e.tenant_id and c.dono_id=e.dono_id and c.endereco=e.caixa where v.tenant_id=m.tenant_id and v.finder_id=m.finder_id and v.conexao_id=p_conexao and v.entrega_id=p_entrega and v.canal='email' and e.dono_id=m.usuario_id and c.finder_id=m.finder_id
 union all
 select 'whatsapp'::text,w.id,w.direcao,case when w.direcao='entrada' then w.telefone else n.numero end,case when w.direcao='entrada' then n.numero else w.telefone end,''::text,w.texto,w.enviada_em from iad_gestao_interno.finder_mensagem_vinculos v join public.mensagens_whatsapp w on w.id=v.mensagem_id and w.tenant_id=v.tenant_id join public.whatsapp_numeros n on n.tenant_id=w.tenant_id and n.phone_number_id=w.phone_number_id where v.tenant_id=m.tenant_id and v.finder_id=m.finder_id and v.conexao_id=p_conexao and v.entrega_id=p_entrega and v.canal='whatsapp' and n.finder_id=m.finder_id and n.ativo and coalesce(n.waba_id,'')<>''
 ) x order by x.enviada_em desc,x.canal,x.id limit 101 offset greatest(coalesce(p_offset,0),0);
end $f$;
revoke all on function public.iad_finder_buscar_carteira(text),public.iad_finder_mensagem_vincular(text,text,uuid,text),public.iad_finder_carteira_mensagens(uuid,text,int) from public,anon,authenticated;
grant execute on function public.iad_finder_buscar_carteira(text),public.iad_finder_mensagem_vincular(text,text,uuid,text),public.iad_finder_carteira_mensagens(uuid,text,int) to authenticated;
