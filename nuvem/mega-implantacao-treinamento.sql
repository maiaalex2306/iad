-- IaD: aceite operacional independente da carteira; uma linha por etapa e empresa.
create table iad_gestao_interno.implantacao_etapas (
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 etapa smallint not null check (etapa between 1 and 18),
 estado text not null check (estado in ('pendente','aprovado','bloqueado','nao_aplicavel')),
 evidencia text not null check (char_length(evidencia)<=1000 and (estado='pendente' or char_length(btrim(evidencia))>=5)),
 revisao bigint not null default 1 check (revisao>0),
 ator uuid not null,
 atualizado_em timestamptz not null default clock_timestamp(),
 primary key(tenant_id,etapa)
);
alter table iad_gestao_interno.implantacao_etapas enable row level security;
revoke all on iad_gestao_interno.implantacao_etapas from public,anon,authenticated;
create function public.iad_implantacao_listar(p_tenant uuid)
returns table(etapa smallint,estado text,evidencia text,revisao bigint,ator_nome text,atualizado_em timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if not coalesce(iad_gestao_interno.gestor_tenant(p_tenant),false) then raise exception 'Acesso não autorizado' using errcode='42501'; end if;
 return query select e.etapa,e.estado,e.evidencia,e.revisao,coalesce(p.nome,'Usuário'),e.atualizado_em from iad_gestao_interno.implantacao_etapas e left join public.perfis p on p.id=e.ator where e.tenant_id=p_tenant order by e.etapa;
end $$;
create function public.iad_implantacao_salvar(p_tenant uuid,p_etapa integer,p_estado text,p_evidencia text,p_revisao bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v bigint; data timestamptz; ev text:=btrim(coalesce(p_evidencia,'')); who uuid:=auth.uid();
begin
 if not coalesce(iad_gestao_interno.gestor_tenant(p_tenant),false) then raise exception 'Acesso não autorizado' using errcode='42501'; end if;
 if p_etapa is null or p_etapa not between 1 and 18 or p_estado is null or p_estado not in ('pendente','aprovado','bloqueado','nao_aplicavel') or p_revisao is null or p_revisao<0 or char_length(ev)>1000 or (p_estado<>'pendente' and char_length(ev)<5) then raise exception 'Etapa, evidência ou revisão inválida' using errcode='22023'; end if;
 if p_revisao=0 then
  insert into iad_gestao_interno.implantacao_etapas(tenant_id,etapa,estado,evidencia,ator) values(p_tenant,p_etapa,p_estado,ev,who) on conflict(tenant_id,etapa) do nothing returning revisao,atualizado_em into v,data;
 else
  update iad_gestao_interno.implantacao_etapas set estado=p_estado,evidencia=ev,ator=who,atualizado_em=clock_timestamp(),revisao=revisao+1 where tenant_id=p_tenant and etapa=p_etapa and revisao=p_revisao returning revisao,atualizado_em into v,data;
 end if;
 return jsonb_build_object('estado',case when v is null then 'conflito' else 'ok' end,'revisao',v,'atualizado_em',data,'ator_nome',(select nome from public.perfis where id=who));
end $$;
revoke all on function public.iad_implantacao_listar(uuid) from public,anon,authenticated;
revoke all on function public.iad_implantacao_salvar(uuid,integer,text,text,bigint) from public,anon,authenticated;
grant execute on function public.iad_implantacao_listar(uuid),public.iad_implantacao_salvar(uuid,integer,text,text,bigint) to authenticated;
