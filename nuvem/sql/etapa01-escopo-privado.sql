-- Etapa 01: escopo ativo das entidades privadas. Não altera dados nem papéis.
-- Mantém notas/recibos pessoais até para admin; caixas mantêm admin global.
alter policy notas_minhas on public.notas
 using ((dono_id=(select auth.uid())) and ((select public.sou_admin()) or tenant_id=(select public.meu_tenant())))
 with check ((dono_id=(select auth.uid())) and ((select public.sou_admin()) or tenant_id=(select public.meu_tenant())));
alter policy caixas_email_minha on public.caixas_email
 using ((select public.sou_admin()) or (dono_id=(select auth.uid()) and tenant_id=(select public.meu_tenant())))
 with check ((select public.sou_admin()) or (dono_id=(select auth.uid()) and tenant_id=(select public.meu_tenant())));
alter policy iad_cas_receipts_owner_select on public.iad_cas_receipts
 using ((usuario_id=(select auth.uid())) and ((select public.sou_admin()) or tenant_id=(select public.meu_tenant())));
