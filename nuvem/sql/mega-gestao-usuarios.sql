-- Gestão interna de vendedores. Não cria gestor/admin, não converte Finder.
create function public.iad_gestor_reservar_vendedor(p_tenant uuid,p_email text,p_nome text,p_whatsapp text default '')
returns jsonb language plpgsql security definer set search_path='' as $f$
declare mail text:=lower(btrim(p_email));n integer;
begin
 if not coalesce(iad_gestao_interno.gestor_tenant(p_tenant),false) then raise exception 'Acesso não autorizado' using errcode='42501';end if;
 if mail is null or length(mail)>254 or mail!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or length(btrim(coalesce(p_nome,''))) not between 1 and 160 or length(coalesce(p_whatsapp,''))>40 then raise exception 'Dados inválidos' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(mail,7341));
 if exists(select 1 from auth.users where lower(email)=mail) or exists(select 1 from iad_gestao_interno.finder_convites where email=mail) or exists(select 1 from public.convites where lower(email)=mail) then return jsonb_build_object('estado','email_em_uso');end if;
 insert into public.convites(email,tenant_id,papel,nome,whatsapp,criado_por)
 values(mail,p_tenant,'usuario',btrim(p_nome),coalesce(p_whatsapp,''),auth.uid()) on conflict(email) do nothing;
 get diagnostics n=row_count;return jsonb_build_object('estado',case when n=1 then 'ok' else 'email_em_uso' end);
end $f$;
create function public.iad_gestor_convites_vendedores(p_tenant uuid)
returns table(email text,nome text,criado_em timestamptz)
language sql stable security definer set search_path='' as $f$
 select c.email,c.nome,c.criado_em from public.convites c where c.tenant_id=p_tenant and c.papel='usuario' and iad_gestao_interno.gestor_tenant(p_tenant) order by c.criado_em desc,c.email
$f$;
create function public.iad_gestor_bloquear_vendedor(p_tenant uuid,p_usuario uuid,p_ativo boolean)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare n integer;
begin
 if not coalesce(iad_gestao_interno.gestor_tenant(p_tenant),false) then raise exception 'Acesso não autorizado' using errcode='42501';end if;
 if p_ativo is null then raise exception 'Situação inválida' using errcode='22023';end if;
 update public.perfis set ativo=p_ativo where id=p_usuario and tenant_id=p_tenant and papel='usuario';
 get diagnostics n=row_count;return jsonb_build_object('estado',case when n=1 then 'ok' else 'inacessivel' end);
end $f$;
do $g$ declare fn text;begin
 foreach fn in array array['iad_gestor_reservar_vendedor(uuid,text,text,text)','iad_gestor_convites_vendedores(uuid)','iad_gestor_bloquear_vendedor(uuid,uuid,boolean)'] loop
 execute 'revoke all on function public.'||fn||' from public,anon,authenticated';
 execute 'grant execute on function public.'||fn||' to authenticated';end loop;end $g$;
