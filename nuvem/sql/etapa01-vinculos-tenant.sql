-- Etapa 01: valida novos donos e referências já existentes no banco.
-- Referência ainda não sincronizada é aceita: lotes legados chegam em paralelo.
-- Não reclassifica registros nem impede recuperação de dados legados.
create schema if not exists iad_seguranca_interno;
revoke all on schema iad_seguranca_interno from public,anon,authenticated;
create or replace function iad_seguranca_interno.validar_dono()
returns trigger language plpgsql security definer set search_path='' as $guard$
begin
 if new.dono_id is not null and not exists (
   select 1 from public.perfis p where p.id=new.dono_id
     and (p.tenant_id=new.tenant_id or p.papel='admin')
 ) then
   raise exception 'Responsável não pertence à empresa.' using errcode='42501';
 end if;
 return new;
end $guard$;
revoke all on function iad_seguranca_interno.validar_dono() from public,anon,authenticated;
create or replace function iad_seguranca_interno.validar_referencias()
returns trigger language plpgsql security definer set search_path='' as $guard$
begin
 if tg_table_name in ('contatos','oportunidades') then
   if exists(select 1 from public.contas c where c.id=new.conta_id and c.tenant_id<>new.tenant_id) then
     raise exception 'Referência não pertence à empresa.' using errcode='42501';
   end if;
 elsif tg_table_name='tarefas' then
   if exists(select 1 from public.oportunidades o where o.id=new.oportunidade_id and o.tenant_id<>new.tenant_id)
      or exists(select 1 from public.contatos c where c.id=new.contato_id and c.tenant_id<>new.tenant_id) then
     raise exception 'Referência não pertence à empresa.' using errcode='42501';
   end if;
 end if;
 return new;
end $guard$;
revoke all on function iad_seguranca_interno.validar_referencias() from public,anon,authenticated;
do $ddl$
declare t text;
begin
 foreach t in array array['contas','contatos','oportunidades','tarefas'] loop
   execute format('drop trigger if exists iad_validar_dono_insert on public.%I',t);
   execute format('create trigger iad_validar_dono_insert before insert on public.%I for each row execute function iad_seguranca_interno.validar_dono()',t);
   execute format('drop trigger if exists iad_validar_dono_update on public.%I',t);
   execute format('create trigger iad_validar_dono_update before update of dono_id,tenant_id on public.%I for each row when (old.dono_id is distinct from new.dono_id or old.tenant_id is distinct from new.tenant_id) execute function iad_seguranca_interno.validar_dono()',t);
 end loop;
 foreach t in array array['contatos','oportunidades','tarefas'] loop
   execute format('drop trigger if exists iad_validar_refs_insert on public.%I',t);
   execute format('create trigger iad_validar_refs_insert before insert on public.%I for each row execute function iad_seguranca_interno.validar_referencias()',t);
   execute format('drop trigger if exists iad_validar_refs_update on public.%I',t);
   if t='tarefas' then
     execute format('create trigger iad_validar_refs_update before update of oportunidade_id,contato_id,tenant_id on public.%I for each row when (old.oportunidade_id is distinct from new.oportunidade_id or old.contato_id is distinct from new.contato_id or old.tenant_id is distinct from new.tenant_id) execute function iad_seguranca_interno.validar_referencias()',t);
   else
     execute format('create trigger iad_validar_refs_update before update of conta_id,tenant_id on public.%I for each row when (old.conta_id is distinct from new.conta_id or old.tenant_id is distinct from new.tenant_id) execute function iad_seguranca_interno.validar_referencias()',t);
   end if;
 end loop;
end $ddl$;
