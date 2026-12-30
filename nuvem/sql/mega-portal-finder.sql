-- Portal externo isolado. Não habilita o perfil legado.
alter table public.perfis drop constraint perfis_papel_check;
alter table public.perfis add constraint perfis_papel_check check(papel in ('usuario','gestor','admin','finder'));
alter table public.perfis add constraint perfis_finder_ativacao_check check(papel<>'finder' or (ativo is false and tenant_id is null));
create table iad_gestao_interno.finder_convites(
 email text primary key, tenant_id uuid not null, finder_id uuid not null, nome text not null,
 criado_por uuid not null, expira_em timestamptz not null default now()+interval '7 days',
 foreign key(tenant_id,finder_id) references public.finders(tenant_id,id) on delete restrict
);
create table iad_gestao_interno.finder_membros(
 usuario_id uuid primary key references auth.users(id) on delete restrict,tenant_id uuid not null,finder_id uuid not null,
 email text not null,nome text not null,ativo boolean not null default true,
 foreign key(tenant_id,finder_id) references public.finders(tenant_id,id) on delete restrict
);
create index iad_finder_membros_tenant on iad_gestao_interno.finder_membros(tenant_id,finder_id);
create table iad_gestao_interno.finder_entradas(
 id uuid primary key,tenant_id uuid not null,finder_id uuid not null,usuario_id uuid not null,
 titulo text not null check(length(btrim(titulo)) between 1 and 200),
 empresa text not null check(length(btrim(empresa)) between 1 and 200),
 contato text not null default '',email text not null default '',telefone text not null default '',
 notas text not null default '',valor numeric not null default 0 check(valor>=0 and valor<=1000000000000),
 estado text not null default 'recebida' check(estado in ('recebida','aceita')),
 oportunidade_id text,criado_em timestamptz not null default now(),
 foreign key(tenant_id,finder_id) references public.finders(tenant_id,id) on delete restrict,
 foreign key(usuario_id) references iad_gestao_interno.finder_membros(usuario_id) on delete restrict
);
create index iad_finder_entradas_usuario on iad_gestao_interno.finder_entradas(usuario_id,criado_em desc,id);
create index iad_finder_entradas_gestor on iad_gestao_interno.finder_entradas(tenant_id,criado_em desc,id);
alter table iad_gestao_interno.finder_convites enable row level security;
alter table iad_gestao_interno.finder_membros enable row level security;
alter table iad_gestao_interno.finder_entradas enable row level security;
revoke all on iad_gestao_interno.finder_convites,iad_gestao_interno.finder_membros,iad_gestao_interno.finder_entradas from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.ao_criar_usuario()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c public.convites%rowtype;
  f iad_gestao_interno.finder_convites%rowtype;
  primeira_instalacao boolean;
  convite_encontrado boolean;
begin
  select * into f from iad_gestao_interno.finder_convites where email=lower(new.email) and expira_em>now() for update;
  if found then
    if exists(select 1 from public.convites where lower(email)=lower(new.email)) then raise exception 'Convites incompatíveis' using errcode='42501';end if;
    if not exists(select 1 from public.finders r join public.tenants t on t.id=r.tenant_id where r.id=f.finder_id and r.tenant_id=f.tenant_id and r.ativo and t.ativo) then raise exception 'Finder não autorizado' using errcode='42501';end if;
    insert into public.perfis(id,nome,tenant_id,papel,ativo) values(new.id,f.nome,null,'finder',false);
    insert into iad_gestao_interno.finder_membros(usuario_id,tenant_id,finder_id,email,nome) values(new.id,f.tenant_id,f.finder_id,f.email,f.nome);
    delete from iad_gestao_interno.finder_convites where email=f.email;
    return new;
  end if;
  select * into c from public.convites
  where lower(email) = lower(new.email)
  for update;
  convite_encontrado := found;

  select not exists (select 1 from public.tenants)
    into primeira_instalacao;

  if not convite_encontrado and not primeira_instalacao then
    -- Não autorizar cadastro aberto com criação silenciosa de perfil.
    raise exception 'Cadastro permitido apenas por convite do administrador.'
      using errcode = '42501';
  end if;

  insert into public.perfis (id, nome, whatsapp, tenant_id, papel)
  values (
    new.id,
    coalesce(nullif(c.nome,''),nullif(new.raw_user_meta_data->>'nome',''),''),
    coalesce(nullif(c.whatsapp,''),nullif(new.raw_user_meta_data->>'whatsapp',''),''),
    c.tenant_id,
    coalesce(c.papel,'usuario')
  )
  on conflict (id) do update
  set nome = coalesce(nullif(public.perfis.nome,''),nullif(excluded.nome,''),''),
      whatsapp = coalesce(nullif(public.perfis.whatsapp,''),nullif(excluded.whatsapp,''),''),
      tenant_id = coalesce(excluded.tenant_id,public.perfis.tenant_id),
      papel = coalesce(excluded.papel,public.perfis.papel);

  if c.email is not null then
    delete from public.convites where email = c.email;
  end if;

  return new;
end $function$;
create function public.iad_reservar_finder(p_tenant uuid,p_finder uuid,p_email text,p_nome text)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare mail text:=lower(btrim(p_email));u uuid:=auth.uid();n int;
begin
 if u is null or not (public.sou_admin() or (public.sou_gestor() and p_tenant is not distinct from public.meu_tenant() and p_tenant is not null)) then raise exception 'Acesso não autorizado' using errcode='42501';end if;
 if mail is null or length(mail)>254 or mail!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or length(btrim(coalesce(p_nome,''))) not between 1 and 160 then raise exception 'Dados inválidos' using errcode='22023';end if;
 if not exists(select 1 from public.finders f join public.tenants t on t.id=f.tenant_id where f.tenant_id=p_tenant and f.id=p_finder and f.ativo and t.ativo) then raise exception 'Finder inválido' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(mail,7341));
 if exists(select 1 from auth.users where lower(email)=mail) or exists(select 1 from public.convites where lower(email)=mail) then return jsonb_build_object('estado','email_em_uso');end if;
 insert into iad_gestao_interno.finder_convites(email,tenant_id,finder_id,nome,criado_por) values(mail,p_tenant,p_finder,btrim(p_nome),u)
 on conflict(email) do update set expira_em=now()+interval '7 days',nome=excluded.nome,criado_por=excluded.criado_por
 where finder_convites.tenant_id=excluded.tenant_id and finder_convites.finder_id=excluded.finder_id;
 get diagnostics n=row_count;return jsonb_build_object('estado',case when n=1 then 'ok' else 'email_em_uso' end);
end $f$;
create function public.iad_finder_membros(p_tenant uuid)
returns table(usuario_id uuid,finder_id uuid,nome text,email text,ativo boolean)
language sql stable security definer set search_path='' as $f$
 select m.usuario_id,m.finder_id,m.nome,m.email,m.ativo from iad_gestao_interno.finder_membros m
 where auth.uid() is not null and m.tenant_id=p_tenant and (public.sou_admin() or (public.sou_gestor() and p_tenant=public.meu_tenant())) order by m.nome,m.usuario_id
$f$;
create function public.iad_finder_bloquear(p_tenant uuid,p_usuario uuid,p_ativo boolean)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare n int;
begin
 if auth.uid() is null or not coalesce(public.sou_admin() or (public.sou_gestor() and p_tenant=public.meu_tenant()),false) then raise exception 'Acesso não autorizado' using errcode='42501';end if;
 update iad_gestao_interno.finder_membros set ativo=p_ativo where tenant_id=p_tenant and usuario_id=p_usuario;
 get diagnostics n=row_count;return jsonb_build_object('estado',case when n=1 then 'ok' else 'inacessivel' end);
end $f$;
create function iad_gestao_interno.finder_identidade()
returns iad_gestao_interno.finder_membros language sql stable security definer set search_path='' as $f$
 select m.* from iad_gestao_interno.finder_membros m join auth.users u on u.id=m.usuario_id
 join public.perfis p on p.id=m.usuario_id join public.finders f on f.id=m.finder_id and f.tenant_id=m.tenant_id join public.tenants t on t.id=m.tenant_id
 where m.usuario_id=auth.uid() and m.ativo and f.ativo and t.ativo and p.papel='finder' and not p.ativo and p.tenant_id is null
 and u.email_confirmed_at is not null and lower(u.email)=m.email
$f$;
revoke all on function iad_gestao_interno.finder_identidade() from public,anon,authenticated;
create function public.iad_finder_portal(p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare m iad_gestao_interno.finder_membros;linhas jsonb;
begin
 m:=iad_gestao_interno.finder_identidade();
 if m.usuario_id is null then raise exception 'Acesso Finder não autorizado' using errcode='42501';end if;
 select coalesce(jsonb_agg(to_jsonb(s)),'[]'::jsonb) into linhas from (
 select id,titulo,empresa,valor,estado,criado_em from iad_gestao_interno.finder_entradas where usuario_id=m.usuario_id order by criado_em desc,id limit 101 offset greatest(coalesce(p_offset,0),0)) s;
 return jsonb_build_object('nome',m.nome,'entradas',linhas,'tenant_id',m.tenant_id,'finder_id',m.finder_id);
end $f$;
create function public.iad_finder_enviar(p_id uuid,p_titulo text,p_empresa text,p_contato text,p_email text,p_telefone text,p_notas text,p_valor numeric)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare m iad_gestao_interno.finder_membros; old iad_gestao_interno.finder_entradas;
begin
 m:=iad_gestao_interno.finder_identidade();
 if m.usuario_id is null then raise exception 'Acesso Finder não autorizado' using errcode='42501';end if;
 if p_id is null or length(coalesce(p_contato,''))>200 or length(coalesce(p_email,''))>254 or length(coalesce(p_telefone,''))>40 or length(coalesce(p_notas,''))>8000 then raise exception 'Dados inválidos' using errcode='22023';end if;
 insert into iad_gestao_interno.finder_entradas(id,tenant_id,finder_id,usuario_id,titulo,empresa,contato,email,telefone,notas,valor)
 values(p_id,m.tenant_id,m.finder_id,m.usuario_id,btrim(p_titulo),btrim(p_empresa),coalesce(p_contato,''),coalesce(p_email,''),coalesce(p_telefone,''),coalesce(p_notas,''),coalesce(p_valor,0)) on conflict(id) do nothing;
 select * into old from iad_gestao_interno.finder_entradas where id=p_id and usuario_id=m.usuario_id;
 if not found or (old.titulo,old.empresa,old.contato,old.email,old.telefone,old.notas,old.valor) is distinct from (btrim(p_titulo),btrim(p_empresa),coalesce(p_contato,''),coalesce(p_email,''),coalesce(p_telefone,''),coalesce(p_notas,''),coalesce(p_valor,0)) then raise exception 'Identificador já utilizado' using errcode='23505';end if;
 return jsonb_build_object('estado','ok','id',p_id);
end $f$;
create function public.iad_finder_fila(p_tenant uuid,p_offset int default 0)
returns table(id uuid,finder_id uuid,finder_nome text,titulo text,empresa text,contato text,email text,telefone text,notas text,valor numeric,estado text,oportunidade_id text,criado_em timestamptz)
language sql stable security definer set search_path='' as $f$
 select e.id,e.finder_id,f.nome,e.titulo,e.empresa,e.contato,e.email,e.telefone,e.notas,e.valor,e.estado,e.oportunidade_id,e.criado_em
 from iad_gestao_interno.finder_entradas e join public.finders f on f.id=e.finder_id and f.tenant_id=e.tenant_id
 where auth.uid() is not null and e.tenant_id=p_tenant and (public.sou_admin() or (public.sou_gestor() and p_tenant=public.meu_tenant()))
 order by e.criado_em desc,e.id limit 101 offset greatest(coalesce(p_offset,0),0)
$f$;
create function public.iad_finder_aceitar(p_tenant uuid,p_id uuid,p_conta text,p_dono uuid)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare e iad_gestao_interno.finder_entradas;dest public.perfis;op text;u uuid:=auth.uid();
begin
 if u is null or not coalesce(public.sou_admin() or (public.sou_gestor() and p_tenant=public.meu_tenant()),false) then raise exception 'Acesso não autorizado' using errcode='42501';end if;
 if not exists(select 1 from public.tenants where id=p_tenant and ativo) then raise exception 'Empresa inativa' using errcode='42501';end if;
 select * into e from iad_gestao_interno.finder_entradas where tenant_id=p_tenant and id=p_id for update;
 if not found then return jsonb_build_object('estado','inacessivel');end if;
 if e.estado='aceita' then return jsonb_build_object('estado','ok','oportunidade_id',e.oportunidade_id);end if;
 select * into dest from public.perfis where id=p_dono and tenant_id=p_tenant and ativo and papel in ('gestor','usuario') for share;
 if not found then raise exception 'Responsável inválido' using errcode='42501';end if;
 if not exists(select 1 from public.contas c where c.id=p_conta and c.tenant_id=p_tenant and (dest.papel='gestor' or c.dono_id is null or c.dono_id=p_dono)) then return jsonb_build_object('estado','conta_sem_acesso');end if;
 op:=gen_random_uuid()::text;
 insert into public.oportunidades(id,tenant_id,dono_id,dono,conta_id,titulo,valor,origem,notas) values(op,p_tenant,p_dono,coalesce(dest.nome,''),p_conta,e.titulo,e.valor,'Finder',concat_ws(E'\n','Origem Finder — empresa informada: '||e.empresa,'Contato: '||e.contato,'E-mail: '||e.email,'Telefone: '||e.telefone,e.notas));
 insert into public.finder_origens(tenant_id,oportunidade_id,finder_id,registrado_por) values(p_tenant,op,e.finder_id,u);
 insert into iad_gestao_interno.historico(tenant_id,oportunidade_id,ator,operacao,novo) values(p_tenant,op,u,'origem',jsonb_build_object('finder_id',e.finder_id,'entrada_id',e.id));
 update iad_gestao_interno.finder_entradas set estado='aceita',oportunidade_id=op where id=e.id;
 return jsonb_build_object('estado','ok','oportunidade_id',op);
end $f$;
do $g$ declare fn text;begin
 foreach fn in array array['iad_reservar_finder(uuid,uuid,text,text)','iad_finder_membros(uuid)','iad_finder_bloquear(uuid,uuid,boolean)','iad_finder_portal(integer)','iad_finder_enviar(uuid,text,text,text,text,text,text,numeric)','iad_finder_fila(uuid,integer)','iad_finder_aceitar(uuid,uuid,text,uuid)'] loop
 execute 'revoke all on function public.'||fn||' from public,anon,authenticated';
 execute 'grant execute on function public.'||fn||' to authenticated';end loop;end $g$;
