-- Leitura individual; mensagens históricas sem dono ficam com a gestão.
alter policy emails_tudo on public.emails using ((select public.sou_admin()) or (tenant_id=(select public.meu_tenant()) and ((select public.sou_gestor()) or dono_id=(select auth.uid())))) with check ((select public.sou_admin()) or (tenant_id=(select public.meu_tenant()) and ((select public.sou_gestor()) or dono_id=(select auth.uid()))));
alter table public.whatsapp_numeros add column dono_id uuid references public.perfis(id) on delete restrict;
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
 if not found or n.dono_id is distinct from p_anterior then return jsonb_build_object('estado','conflito_ou_inacessivel');end if;
 update public.whatsapp_numeros set dono_id=p_destino where tenant_id=p_tenant and phone_number_id=p_numero;
 return jsonb_build_object('estado','ok');
end $f$;
revoke all on function public.iad_whatsapp_atribuir_numero(uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.iad_whatsapp_atribuir_numero(uuid,text,uuid,uuid) to authenticated;
