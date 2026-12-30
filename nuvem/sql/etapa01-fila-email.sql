-- Etapa 01: autorização do remetente antes de enfileirar, inclusive cliente legado.
-- Não altera mensagens antigas. Não permite que um usuário fabrique uma fila para caixa alheia.
create schema if not exists iad_seguranca_interno;
revoke all on schema iad_seguranca_interno from public,anon;
create or replace function iad_seguranca_interno.validar_fila_email()
returns trigger language plpgsql security definer set search_path='' as $guard$
declare u uuid:=auth.uid(); admin boolean:=public.sou_admin(); candidatos uuid[]; dono uuid;
begin
 if new.estado is distinct from 'fila' then return new; end if;
 if new.direcao is distinct from 'saida' or new.caixa is null or new.caixa='' or new.de is distinct from new.caixa then
   raise exception 'Remetente da fila inválido.' using errcode='42501';
 end if;
 if u is not null and not admin and (public.meu_tenant() is distinct from new.tenant_id or (new.dono_id is not null and new.dono_id<>u)) then
   raise exception 'Caixa não autorizada.' using errcode='42501';
 end if;
 select array_agg(c.dono_id) into candidatos
 from public.caixas_email c join public.perfis p on p.id=c.dono_id join public.tenants t on t.id=c.tenant_id
 where c.tenant_id=new.tenant_id and c.endereco=new.caixa and c.ativo is true and c.envia is not false
 and p.ativo is true and t.ativo is true and p.papel in ('admin','gestor','usuario')
 and (p.papel='admin' or p.tenant_id=c.tenant_id)
 and ((u is not null and not admin and c.dono_id=u) or ((admin or u is null) and (new.dono_id is null or new.dono_id=c.dono_id)));
 if coalesce(array_length(candidatos,1),0)<>1 then raise exception 'Caixa não autorizada ou ambígua.' using errcode='42501';end if;
 dono:=candidatos[1]; new.dono_id:=dono; return new;
end $guard$;
revoke all on function iad_seguranca_interno.validar_fila_email() from public,anon,authenticated;
create trigger iad_validar_fila_email before insert or update of estado,tenant_id,dono_id,caixa,de,direcao on public.emails
for each row when (new.estado='fila') execute function iad_seguranca_interno.validar_fila_email();
create policy fila_email_update_escopo on public.emails as restrictive for update to authenticated
using (estado<>'fila' or dono_id=(select auth.uid()) or (select public.sou_admin()))
with check (estado<>'fila' or dono_id=(select auth.uid()) or (select public.sou_admin()));
create policy fila_email_delete_escopo on public.emails as restrictive for delete to authenticated
using (estado<>'fila' or dono_id=(select auth.uid()) or (select public.sou_admin()));
