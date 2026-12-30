create or replace function public.iad_atribuir_finder(p_tenant uuid,p_oportunidade text,p_finder uuid,p_anterior uuid)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare anterior uuid; u uuid:=auth.uid();
begin
 if u is null or not coalesce((select public.sou_admin()) or ((select public.sou_gestor()) and p_tenant=(select public.meu_tenant())),false) then raise exception 'Acesso não autorizado' using errcode='42501';end if;
 if not exists(select 1 from public.tenants where id=p_tenant and ativo) then raise exception 'Empresa inativa' using errcode='42501';end if;
 perform 1 from public.oportunidades where tenant_id=p_tenant and id=p_oportunidade for update;
 if not found then return jsonb_build_object('estado','inacessivel');end if;
 select finder_id into anterior from public.finder_origens where tenant_id=p_tenant and oportunidade_id=p_oportunidade;
 if anterior is distinct from p_anterior then return jsonb_build_object('estado','conflito');end if;
 if p_finder is null or not exists(select 1 from public.finders where tenant_id=p_tenant and id=p_finder and ativo) then raise exception 'Finder inválido ou inativo' using errcode='42501';end if;
 if anterior is not distinct from p_finder then return jsonb_build_object('estado','ok','finder_id',p_finder);end if;
 insert into public.finder_origens(tenant_id,oportunidade_id,finder_id,registrado_por) values(p_tenant,p_oportunidade,p_finder,u)
 on conflict(tenant_id,oportunidade_id) do update set finder_id=excluded.finder_id,registrado_por=excluded.registrado_por,registrado_em=now();
 insert into iad_gestao_interno.historico(tenant_id,oportunidade_id,ator,operacao,anterior,novo)
 values(p_tenant,p_oportunidade,u,'origem',jsonb_build_object('finder_id',anterior),jsonb_build_object('finder_id',p_finder));
 return jsonb_build_object('estado','ok','finder_id',p_finder);
end $f$;
create or replace function public.iad_distribuir_oportunidade(p_tenant uuid,p_oportunidade text,p_revisao bigint,p_destino uuid)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare op public.oportunidades%rowtype; destino public.perfis%rowtype; rev bigint; u uuid:=auth.uid();
begin
 if u is null or not coalesce((select public.sou_admin()) or ((select public.sou_gestor()) and p_tenant=(select public.meu_tenant())),false) then raise exception 'Acesso não autorizado' using errcode='42501';end if;
 if not exists(select 1 from public.tenants where id=p_tenant and ativo) then raise exception 'Empresa inativa' using errcode='42501';end if;
 select * into destino from public.perfis where id=p_destino and tenant_id=p_tenant and ativo and papel in ('usuario','gestor') for share;
 if not found then raise exception 'Responsável inválido ou inativo' using errcode='42501';end if;
 select * into op from public.oportunidades where id=p_oportunidade and tenant_id=p_tenant for update;
 if not found or op.revisao is distinct from p_revisao then return jsonb_build_object('estado','conflito_ou_inacessivel');end if;
 if op.dono_id=p_destino then return jsonb_build_object('estado','ok','revisao',op.revisao);end if;
 if destino.papel='usuario' and coalesce(op.conta_id,'')<>'' and not exists(
   select 1 from public.contas c where c.id=op.conta_id and c.tenant_id=p_tenant and (c.dono_id is null or c.dono_id=p_destino)
 ) then return jsonb_build_object('estado','conta_sem_acesso');end if;
 update public.oportunidades set dono_id=p_destino,dono=coalesce(destino.nome,''),atualizado_em=now()
 where id=p_oportunidade and tenant_id=p_tenant and revisao=p_revisao returning revisao into rev;
 insert into iad_gestao_interno.historico(tenant_id,oportunidade_id,ator,operacao,anterior,novo)
 values(p_tenant,p_oportunidade,u,'distribuicao',jsonb_build_object('dono_id',op.dono_id,'revisao',op.revisao),jsonb_build_object('dono_id',p_destino,'revisao',rev));
 return jsonb_build_object('estado','ok','revisao',rev);
end $f$;