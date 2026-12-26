-- Leitura operacional LH: credencial somente para servidor após GoTrue.
-- A conexão tem ID próprio e nunca herda a chave de outro escopo.
create function public.iad_lh_conexao_resolver(p_usuario uuid,p_conexao uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare c iad_gestao_interno.conexoes; p public.perfis; chave text; permitido boolean:=false;
begin
 select * into c from iad_gestao_interno.conexoes where id=p_conexao and canal='lh' and ativo;
 if not found or c.segredo_id is null or not exists(select 1 from public.tenants where id=c.tenant_id and ativo) then return null;end if;
 select * into p from public.perfis where id=p_usuario;
 if not found then return null;end if;
 if p.ativo and (p.papel='admin' or (p.papel='gestor' and p.tenant_id=c.tenant_id)) then permitido:=true;
 elsif p.ativo and p.papel='usuario' and p.tenant_id=c.tenant_id and c.escopo='usuario' and c.responsavel=p_usuario then permitido:=true;
 elsif p.papel='finder' and not p.ativo and p.tenant_id is null and c.escopo='finder' then
  permitido:=exists(select 1 from iad_gestao_interno.finder_membros m join auth.users u on u.id=m.usuario_id
   join public.finders f on f.id=m.finder_id and f.tenant_id=m.tenant_id
   where m.usuario_id=p_usuario and m.ativo and m.tenant_id=c.tenant_id and m.finder_id=c.responsavel
   and f.ativo and u.email_confirmed_at is not null and lower(u.email)=m.email);
 end if;
 if not permitido then return null;end if;
 if c.escopo='usuario' and not exists(select 1 from public.perfis where id=c.responsavel and tenant_id=c.tenant_id and ativo and papel in ('gestor','usuario')) then return null;end if;
 if c.escopo='finder' and not exists(select 1 from public.finders where id=c.responsavel and tenant_id=c.tenant_id and ativo) then return null;end if;
 select decrypted_secret into chave from vault.decrypted_secrets where id=c.segredo_id;
 if coalesce(chave,'')='' then return null;end if;
 return jsonb_build_object('tenant',c.tenant_id,'conexao',c.id,'escopo',c.escopo,'chave',chave);
end $f$;
revoke all on function public.iad_lh_conexao_resolver(uuid,uuid) from public,anon,authenticated;
grant execute on function public.iad_lh_conexao_resolver(uuid,uuid) to service_role;
