create function public.iad_distribuir_oportunidade_com_tarefas(p_tenant uuid,p_oportunidade text,p_revisao bigint,p_destino uuid,p_mover_tarefas boolean)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare op public.oportunidades%rowtype; destino public.perfis%rowtype; rev bigint; movidas integer:=0; u uuid:=auth.uid();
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
 -- Nunca transferir automaticamente conta ou contatos privados, nem tarefas de outro profissional.
 if destino.papel='usuario' and exists (
   select 1 from jsonb_array_elements(case when jsonb_typeof(op.stakeholders)='array' then op.stakeholders else '[]'::jsonb end) s
   cross join lateral (select case when jsonb_typeof(s)='string' then s#>>'{}' else s->>'contatoId' end id) x
   where coalesce(x.id,'')<>'' and not exists(select 1 from public.contatos c where c.id=x.id and c.tenant_id=p_tenant and (c.dono_id is null or c.dono_id=p_destino))
 ) then return jsonb_build_object('estado','contato_sem_acesso');end if;
 if p_mover_tarefas is true and op.dono_id is not null then
  perform 1 from public.tarefas t where t.tenant_id=p_tenant and t.oportunidade_id=op.id and t.dono_id=op.dono_id and t.status='aberta' for update;
  if destino.papel='usuario' and exists(
   select 1 from public.tarefas t where t.tenant_id=p_tenant and t.oportunidade_id=op.id and t.dono_id=op.dono_id and t.status='aberta' and coalesce(t.contato_id,'')<>''
   and not exists(select 1 from public.contatos c where c.id=t.contato_id and c.tenant_id=p_tenant and (c.dono_id is null or c.dono_id=p_destino))
  ) then return jsonb_build_object('estado','tarefa_contato_sem_acesso');end if;
  update public.tarefas set dono_id=p_destino,atualizado_em=now()
   where tenant_id=p_tenant and oportunidade_id=op.id and dono_id=op.dono_id and status='aberta';
  get diagnostics movidas=row_count;
 end if;
 update public.oportunidades set dono_id=p_destino,dono=coalesce(destino.nome,''),atualizado_em=now()
 where id=p_oportunidade and tenant_id=p_tenant and revisao=p_revisao returning revisao into rev;
 insert into iad_gestao_interno.historico(tenant_id,oportunidade_id,ator,operacao,anterior,novo)
 values(p_tenant,p_oportunidade,u,'distribuicao',jsonb_build_object('dono_id',op.dono_id,'revisao',op.revisao),jsonb_build_object('dono_id',p_destino,'revisao',rev,'tarefas_movidas',movidas));
 return jsonb_build_object('estado','ok','revisao',rev,'tarefas_movidas',movidas);
end $f$;
revoke all on function public.iad_distribuir_oportunidade_com_tarefas(uuid,text,bigint,uuid,boolean) from public,anon,authenticated;
grant execute on function public.iad_distribuir_oportunidade_com_tarefas(uuid,text,bigint,uuid,boolean) to authenticated;
-- Compatibilidade com API anterior; mesma validação de contatos, sem mover tarefas implicitamente.
create or replace function public.iad_distribuir_oportunidade(p_tenant uuid,p_oportunidade text,p_revisao bigint,p_destino uuid)
returns jsonb language sql security invoker set search_path='' as $f$
 select public.iad_distribuir_oportunidade_com_tarefas(p_tenant,p_oportunidade,p_revisao,p_destino,false)
$f$;
