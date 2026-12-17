-- Leitura individual; mensagens históricas sem dono ficam com a gestão.
alter policy emails_tudo on public.emails using ((select public.sou_admin()) or (tenant_id=(select public.meu_tenant()) and ((select public.sou_gestor()) or dono_id=(select auth.uid())))) with check ((select public.sou_admin()) or (tenant_id=(select public.meu_tenant()) and ((select public.sou_gestor()) or dono_id=(select auth.uid()))));
alter table public.whatsapp_numeros add column dono_id uuid references public.perfis(id) on delete restrict;
alter table public.whatsapp_numeros add column finder_id uuid;
alter table public.whatsapp_numeros add constraint iad_wa_finder_tenant foreign key(tenant_id,finder_id) references public.finders(tenant_id,id) on delete restrict;
alter table public.whatsapp_numeros add constraint iad_wa_titular_unico check(dono_id is null or finder_id is null);
create index iad_wa_numeros_dono on public.whatsapp_numeros(tenant_id,dono_id,phone_number_id);
alter policy whatsapp_numeros_tudo on public.whatsapp_numeros using ((select public.sou_admin()) or (tenant_id=(select public.meu_tenant()) and ((select public.sou_gestor()) or dono_id=(select auth.uid())))) with check ((select public.sou_admin()) or (tenant_id=(select public.meu_tenant()) and ((select public.sou_gestor()) or dono_id=(select auth.uid()))));
alter policy mensagens_whatsapp_tudo on public.mensagens_whatsapp using ((select public.sou_admin()) or (tenant_id=(select public.meu_tenant()) and ((select public.sou_gestor()) or exists(select 1 from public.whatsapp_numeros n where n.tenant_id=mensagens_whatsapp.tenant_id and n.phone_number_id=mensagens_whatsapp.phone_number_id and n.dono_id=(select auth.uid()) and n.ativo)))) with check ((select public.sou_admin()) or (tenant_id=(select public.meu_tenant()) and ((select public.sou_gestor()) or exists(select 1 from public.whatsapp_numeros n where n.tenant_id=mensagens_whatsapp.tenant_id and n.phone_number_id=mensagens_whatsapp.phone_number_id and n.dono_id=(select auth.uid()) and n.ativo))));
create function public.iad_whatsapp_atribuir_numero(p_tenant uuid,p_numero text,p_anterior uuid,p_destino uuid)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare n public.whatsapp_numeros;
begin
 if auth.uid() is null or not coalesce(public.sou_admin() or (public.sou_gestor() and p_tenant=public.meu_tenant()),false) or not exists(select 1 from public.tenants where id=p_tenant and ativo) then raise exception 'Acesso não autorizado' using errcode='42501';end if;
 if p_destino is not null and not exists(select 1 from public.perfis where id=p_destino and tenant_id=p_tenant and ativo and papel in ('usuario','gestor')) then raise exception 'Responsável inválido' using errcode='42501';end if;
 select * into n from public.whatsapp_numeros where tenant_id=p_tenant and phone_number_id=p_numero for update;
 if not found or n.finder_id is not null or n.dono_id is distinct from p_anterior then return jsonb_build_object('estado','conflito_ou_inacessivel');end if;
 update public.whatsapp_numeros set dono_id=p_destino where tenant_id=p_tenant and phone_number_id=p_numero;
 return jsonb_build_object('estado','ok');
end $f$;
revoke all on function public.iad_whatsapp_atribuir_numero(uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.iad_whatsapp_atribuir_numero(uuid,text,uuid,uuid) to authenticated;

-- Message-ID de transporte não é chave global de uma caixa.
-- IDs antigos permanecem; uma segunda caixa recebe cópia própria.
alter table public.emails add column message_id text;
create unique index iad_emails_identidade_caixa on public.emails(tenant_id,dono_id,caixa,(coalesce(message_id,id))) where dono_id is not null;
create function public.iad_email_receber(p_caixa uuid,p_linhas jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $f$
declare c public.caixas_email;n int;
begin
 if jsonb_typeof(p_linhas) is distinct from 'array' or jsonb_array_length(p_linhas)>100 or octet_length(p_linhas::text)>8388608 then raise exception 'Lote inválido' using errcode='22023';end if;
 select * into c from public.caixas_email where id=p_caixa and ativo for share;
 if not found or not exists(select 1 from public.tenants where id=c.tenant_id and ativo) then raise exception 'Caixa inativa' using errcode='42501';end if;
 if exists(select 1 from jsonb_array_elements(p_linhas) j where jsonb_typeof(j) is distinct from 'object' or coalesce(j->>'id','')='' or length(j->>'id')>1000 or (j->>'tenant_id') is distinct from c.tenant_id::text or (j->>'dono_id') is distinct from c.dono_id::text or (j->>'caixa') is distinct from c.endereco or coalesce(j->>'direcao','') not in ('entrada','saida') or (j->>'estado') is distinct from 'recebida') then raise exception 'Mensagem ou caixa inválida' using errcode='22023';end if;
 -- Uma trava por caixa protege repetição concorrente. Chave física derivada
 -- do tenant, dono, endereço e ID de transporte; não muda o ID no cabeçalho.
 perform pg_advisory_xact_lock(hashtextextended(c.id::text,8197));
 insert into public.emails(id,message_id,tenant_id,dono_id,caixa,direcao,de,de_nome,para,copia,assunto,corpo,thread,responde_a,enviada_em,estado)
 select 'iad-mail-'||encode(sha256(convert_to(jsonb_build_array(c.tenant_id,c.dono_id,c.endereco,j->>'id')::text,'UTF8')),'hex'),j->>'id',c.tenant_id,c.dono_id,c.endereco,j->>'direcao',j->>'de',j->>'de_nome',j->>'para',j->>'copia',j->>'assunto',j->>'corpo',coalesce(nullif(j->>'thread',''),j->>'id'),j->>'responde_a',(j->>'enviada_em')::timestamptz,'recebida'
 from jsonb_array_elements(p_linhas) j on conflict do nothing;
 get diagnostics n=row_count;
 if exists(select 1 from jsonb_array_elements(p_linhas) j where not exists(select 1 from public.emails x where x.tenant_id=c.tenant_id and x.dono_id=c.dono_id and x.caixa=c.endereco and coalesce(x.message_id,x.id)=j->>'id')) then raise exception 'Gravação não confirmada' using errcode='23505';end if;
 return jsonb_build_object('estado','ok','confirmados',jsonb_array_length(p_linhas),'novos',n);
end $f$;
revoke all on function public.iad_email_receber(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.iad_email_receber(uuid,jsonb) to service_role;

-- Número já registrado pelo administrador com WABA comprovado; não cria
-- registro Meta por declaração do usuário. A posse e a ativação são externas.
create function public.iad_whatsapp_titulares(p_tenant uuid)
returns table(phone_number_id text,numero text,nome text,ativo boolean,dono_id uuid,finder_id uuid)
language plpgsql stable security definer set search_path='' as $f$
begin
 if auth.uid() is null or not coalesce(public.sou_admin() or (public.sou_gestor() and p_tenant=public.meu_tenant()),false) then raise exception 'Acesso não autorizado' using errcode='42501';end if;
 return query select n.phone_number_id,n.numero,n.nome,n.ativo,n.dono_id,n.finder_id from public.whatsapp_numeros n where n.tenant_id=p_tenant and coalesce(n.waba_id,'')<>'' order by n.numero,n.phone_number_id;
end $f$;
create function public.iad_whatsapp_titular_salvar(p_tenant uuid,p_numero text,p_dono_anterior uuid,p_finder_anterior uuid,p_dono uuid,p_finder uuid)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare n public.whatsapp_numeros;
begin
 if auth.uid() is null or not coalesce(public.sou_admin() or (public.sou_gestor() and p_tenant=public.meu_tenant()),false) or not exists(select 1 from public.tenants where id=p_tenant and ativo) then raise exception 'Acesso não autorizado' using errcode='42501';end if;
 if p_dono is not null and p_finder is not null then raise exception 'Titular ambíguo' using errcode='22023';end if;
 if p_dono is not null and not exists(select 1 from public.perfis where id=p_dono and tenant_id=p_tenant and ativo and papel in ('usuario','gestor')) then raise exception 'Responsável inválido' using errcode='42501';end if;
 if p_finder is not null and not exists(select 1 from public.finders where id=p_finder and tenant_id=p_tenant and ativo) then raise exception 'Finder inválido' using errcode='42501';end if;
 select * into n from public.whatsapp_numeros where tenant_id=p_tenant and phone_number_id=p_numero and ativo and coalesce(waba_id,'')<>'' for update;
 if not found or n.dono_id is distinct from p_dono_anterior or n.finder_id is distinct from p_finder_anterior then return jsonb_build_object('estado','conflito_ou_inacessivel');end if;
 update public.whatsapp_numeros set dono_id=p_dono,finder_id=p_finder where tenant_id=p_tenant and phone_number_id=p_numero;
 return jsonb_build_object('estado','ok');
end $f$;
create function public.iad_finder_whatsapp(p_offset int default 0)
returns table(id text,phone_number_id text,numero text,telefone text,direcao text,tipo text,texto text,enviada_em timestamptz,origem text)
language plpgsql stable security definer set search_path='' as $f$
declare m iad_gestao_interno.finder_membros;
begin
 m:=iad_gestao_interno.finder_identidade();if m.usuario_id is null then raise exception 'Finder não autorizado' using errcode='42501';end if;
 return query select w.id,w.phone_number_id,n.numero,w.telefone,w.direcao,w.tipo,w.texto,w.enviada_em,w.origem
 from public.mensagens_whatsapp w join public.whatsapp_numeros n on n.tenant_id=w.tenant_id and n.phone_number_id=w.phone_number_id
 where w.tenant_id=m.tenant_id and n.finder_id=m.finder_id and n.ativo and coalesce(n.waba_id,'')<>'' order by w.enviada_em desc,w.id limit 101 offset greatest(coalesce(p_offset,0),0);
end $f$;
revoke all on function public.iad_whatsapp_titulares(uuid),public.iad_whatsapp_titular_salvar(uuid,text,uuid,uuid,uuid,uuid),public.iad_finder_whatsapp(int) from public,anon,authenticated;
grant execute on function public.iad_whatsapp_titulares(uuid),public.iad_whatsapp_titular_salvar(uuid,text,uuid,uuid,uuid,uuid),public.iad_finder_whatsapp(int) to authenticated;
