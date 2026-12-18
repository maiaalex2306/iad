-- Provisiona a ponte compartilhada pelas SDRs na ativação de cada gestor.
-- Não recria pontes existentes, não troca credenciais nem altera carteiras legadas.
create function iad_gestao_interno.criar_ponte_gestor()
returns trigger language plpgsql security definer set search_path='' as $f$
begin
 if new.papel is distinct from 'gestor' or new.ativo is distinct from true or new.tenant_id is null then return new;end if;
 if tg_op='UPDATE' then
  if old.papel is not distinct from new.papel and old.ativo is not distinct from new.ativo and old.tenant_id is not distinct from new.tenant_id then return new;end if;
 end if;
 if not exists(select 1 from public.tenants t where t.id=new.tenant_id and t.ativo) then return new;end if;
 if exists(select 1 from iad_gestao_interno.conexoes c where c.tenant_id=new.tenant_id and c.escopo='usuario' and c.responsavel=new.id and c.canal='lh') then return new;end if;
 insert into iad_gestao_interno.conexoes(tenant_id,escopo,responsavel,canal,nome,configuracao,ativo,criado_por)
 values(new.tenant_id,'usuario',new.id,'lh','Minha ponte LH — Gestor e SDRs','{}',true,coalesce(auth.uid(),new.id));
 return new;
end $f$;
revoke all on function iad_gestao_interno.criar_ponte_gestor() from public,anon,authenticated;
create trigger iad_lh_gestor_auto after insert or update of papel,ativo,tenant_id on public.perfis for each row execute function iad_gestao_interno.criar_ponte_gestor();
