-- Uma ponte corporativa para SDRs; individual somente sob solicitação.
-- Mantém conexões, segredos, campanhas e filas existentes.
drop trigger if exists iad_lh_gestor_auto on public.perfis;
create unique index if not exists iad_lh_uma_corporativa on iad_gestao_interno.conexoes(tenant_id) where canal='lh' and escopo='empresa';
create unique index if not exists iad_lh_um_titular on iad_gestao_interno.conexoes(tenant_id,escopo,responsavel) where canal='lh' and escopo<>'empresa';
-- Bio Water Care é a operação legada explicitamente preservada.
insert into iad_gestao_interno.conexoes(tenant_id,escopo,canal,nome,configuracao,ativo,criado_por)
select t.id,'empresa','lh','Ponte corporativa LH','{}',true,'00000000-0000-0000-0000-000000000000'::uuid
from public.tenants t where t.ativo and t.id<>'26506113-bdf5-4ddf-be56-4c0a77efe20d'::uuid
and not exists(select 1 from iad_gestao_interno.conexoes c where c.tenant_id=t.id and c.canal='lh' and c.escopo='empresa')
on conflict do nothing;
