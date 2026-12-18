-- Conexões e configuração IA isoladas por empresa. Segredos no Vault, nunca em tabelas REST.
create table iad_gestao_interno.conexoes(
 id uuid primary key default gen_random_uuid(),tenant_id uuid not null references public.tenants(id),
 escopo text not null check(escopo in ('empresa','usuario','finder')),
 responsavel uuid, canal text not null check(canal in ('lh','email','whatsapp')),
 nome text not null check(length(btrim(nome)) between 1 and 160),
 configuracao jsonb not null default '{}'::jsonb, segredo_id uuid,
 ativo boolean not null default true,criado_por uuid not null,atualizado_em timestamptz not null default now(),
 check((escopo='empresa' and responsavel is null) or (escopo<>'empresa' and responsavel is not null))
);
create index iad_conexoes_scope on iad_gestao_interno.conexoes(tenant_id,escopo,responsavel,canal);
create table iad_gestao_interno.campanhas(
 id uuid primary key default gen_random_uuid(),tenant_id uuid not null references public.tenants(id),conexao_id uuid not null references iad_gestao_interno.conexoes(id),
 nome text not null check(length(btrim(nome)) between 1 and 160),planejamento jsonb not null,
 ativo boolean not null default true,criado_por uuid not null,atualizado_em timestamptz not null default now()
);
create index iad_campanhas_conexao on iad_gestao_interno.campanhas(tenant_id,conexao_id);
create table iad_gestao_interno.ia_config(
 tenant_id uuid primary key references public.tenants(id),modo text not null check(modo in ('legado','byok','desativado')),
 provedor text check(provedor in ('anthropic','openai','groq')),modelo text,modelo_rapido text,segredo_id uuid,
 atualizado_por uuid not null,atualizado_em timestamptz not null default now(),
 check(modo<>'byok' or (provedor is not null and modelo is not null and modelo_rapido is not null and segredo_id is not null))
);
alter table iad_gestao_interno.conexoes enable row level security;
alter table iad_gestao_interno.campanhas enable row level security;
alter table iad_gestao_interno.ia_config enable row level security;
revoke all on iad_gestao_interno.conexoes,iad_gestao_interno.campanhas,iad_gestao_interno.ia_config from public,anon,authenticated;
create function iad_gestao_interno.gestor_tenant(p_tenant uuid)
returns boolean language sql stable security invoker set search_path='' as $f$
 select auth.uid() is not null and coalesce(public.sou_admin() or (public.sou_gestor() and p_tenant=public.meu_tenant()),false)
 and exists(select 1 from public.tenants where id=p_tenant and ativo)
$f$;
revoke all on function iad_gestao_interno.gestor_tenant(uuid) from public,anon,authenticated;
create function iad_gestao_interno.pode_conexao(p_tenant uuid,p_escopo text,p_responsavel uuid)
returns boolean language plpgsql stable security definer set search_path='' as $f$
declare m iad_gestao_interno.finder_membros;
begin
 if iad_gestao_interno.gestor_tenant(p_tenant) then return true;end if;
 if auth.uid() is null then return false;end if;
 if p_escopo='usuario' then return coalesce(p_responsavel=auth.uid() and exists(select 1 from public.perfis p join public.tenants t on t.id=p.tenant_id and t.ativo where p.id=auth.uid() and p.ativo and p.papel in ('usuario','gestor') and p.tenant_id=p_tenant),false);end if;
 if p_escopo='finder' then m:=iad_gestao_interno.finder_identidade();return coalesce(m.tenant_id=p_tenant and m.finder_id=p_responsavel,false);end if;
 return false;
end $f$;
revoke all on function iad_gestao_interno.pode_conexao(uuid,text,uuid) from public,anon,authenticated;
create function public.iad_conexoes(p_tenant uuid)
returns table(id uuid,escopo text,responsavel uuid,canal text,nome text,configuracao jsonb,tem_segredo boolean,ativo boolean)
language sql stable security definer set search_path='' as $f$
 select c.id,c.escopo,c.responsavel,c.canal,c.nome,c.configuracao,c.segredo_id is not null,c.ativo
 from iad_gestao_interno.conexoes c where c.tenant_id=p_tenant and iad_gestao_interno.pode_conexao(c.tenant_id,c.escopo,c.responsavel) order by c.nome,c.id
$f$;
create function public.iad_conexao_salvar(p_id uuid,p_tenant uuid,p_escopo text,p_responsavel uuid,p_canal text,p_nome text,p_config jsonb,p_segredo text,p_ativo boolean)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare c iad_gestao_interno.conexoes;sid uuid;newid uuid:=coalesce(p_id,gen_random_uuid());
begin
 if not iad_gestao_interno.pode_conexao(p_tenant,p_escopo,p_responsavel) then raise exception 'Conexão não autorizada' using errcode='42501';end if;
 if p_escopo='usuario' and not exists(select 1 from public.perfis where id=p_responsavel and tenant_id=p_tenant and papel in ('usuario','gestor') and ativo) then raise exception 'Responsável inválido' using errcode='42501';end if;
 if p_escopo='finder' and not exists(select 1 from public.finders where id=p_responsavel and tenant_id=p_tenant and ativo) then raise exception 'Finder inválido' using errcode='42501';end if;
 if jsonb_typeof(p_config) is distinct from 'object' or length(p_config::text)>4000 or exists(select 1 from jsonb_object_keys(p_config) k where k not in ('identificador','endereco','observacao')) then raise exception 'Configuração inválida' using errcode='22023';end if;
 if p_canal not in ('lh','email','whatsapp') or length(btrim(coalesce(p_nome,''))) not between 1 and 160 or length(coalesce(p_segredo,''))>8000 or p_ativo is null then raise exception 'Dados inválidos' using errcode='22023';end if;
 if p_id is not null then
  select * into c from iad_gestao_interno.conexoes where id=p_id and tenant_id=p_tenant for update;
  if not found or c.escopo is distinct from p_escopo or c.responsavel is distinct from p_responsavel or c.canal is distinct from p_canal then raise exception 'Conexão inacessível' using errcode='42501';end if;
  sid:=c.segredo_id;
 end if;
 if coalesce(p_segredo,'')<>'' then
  if sid is null then sid:=vault.create_secret(p_segredo,'iad-conexao-'||newid::text);
  else perform vault.update_secret(sid,p_segredo);end if;
 end if;
 insert into iad_gestao_interno.conexoes(id,tenant_id,escopo,responsavel,canal,nome,configuracao,segredo_id,ativo,criado_por) values(newid,p_tenant,p_escopo,p_responsavel,p_canal,btrim(p_nome),p_config,sid,p_ativo,auth.uid())
 on conflict(id) do update set nome=excluded.nome,configuracao=excluded.configuracao,segredo_id=excluded.segredo_id,ativo=excluded.ativo,atualizado_em=now();
 return jsonb_build_object('estado','ok','id',newid,'tem_segredo',sid is not null);
end $f$;
create function public.iad_campanhas(p_tenant uuid)
returns table(id uuid,conexao_id uuid,nome text,planejamento jsonb,ativo boolean)
language sql stable security definer set search_path='' as $f$
 select p.id,p.conexao_id,p.nome,p.planejamento,p.ativo from iad_gestao_interno.campanhas p join iad_gestao_interno.conexoes c on c.id=p.conexao_id and c.tenant_id=p.tenant_id
 where p.tenant_id=p_tenant and iad_gestao_interno.pode_conexao(c.tenant_id,c.escopo,c.responsavel) order by p.nome,p.id
$f$;
create function public.iad_campanha_salvar(p_id uuid,p_tenant uuid,p_conexao uuid,p_nome text,p_planejamento jsonb,p_ativo boolean)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare c iad_gestao_interno.conexoes;newid uuid:=coalesce(p_id,gen_random_uuid());n int;
begin
 select * into c from iad_gestao_interno.conexoes where id=p_conexao and tenant_id=p_tenant and canal='lh' and ativo;
 if not found or not iad_gestao_interno.pode_conexao(c.tenant_id,c.escopo,c.responsavel) then raise exception 'Campanha não autorizada' using errcode='42501';end if;
 if length(btrim(coalesce(p_nome,''))) not between 1 and 160 or jsonb_typeof(p_planejamento) is distinct from 'object' or length(p_planejamento::text)>16000 or exists(select 1 from jsonb_object_keys(p_planejamento) k where k not in ('regiao','segmento','icp','personas','palavras','mensagens','cadencia','destino','criterios')) or p_ativo is null then raise exception 'Planejamento inválido' using errcode='22023';end if;
 if p_id is not null and not exists(select 1 from iad_gestao_interno.campanhas where id=p_id and tenant_id=p_tenant and conexao_id=p_conexao) then raise exception 'Campanha inacessível' using errcode='42501';end if;
 insert into iad_gestao_interno.campanhas(id,tenant_id,conexao_id,nome,planejamento,ativo,criado_por) values(newid,p_tenant,p_conexao,btrim(p_nome),p_planejamento,p_ativo,auth.uid())
 on conflict(id) do update set nome=excluded.nome,planejamento=excluded.planejamento,ativo=excluded.ativo,atualizado_em=now() where campanhas.tenant_id=p_tenant and campanhas.conexao_id=p_conexao;
 get diagnostics n=row_count;if n<>1 then raise exception 'Campanha inacessível' using errcode='42501';end if;
 return jsonb_build_object('estado','ok','id',newid);
end $f$;
create function public.iad_ia_config(p_tenant uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare c iad_gestao_interno.ia_config;
begin
 if not iad_gestao_interno.gestor_tenant(p_tenant) then raise exception 'Acesso não autorizado' using errcode='42501';end if;
 select * into c from iad_gestao_interno.ia_config where tenant_id=p_tenant;
 return jsonb_build_object('modo',coalesce(c.modo,'legado'),'provedor',c.provedor,'modelo',c.modelo,'modelo_rapido',c.modelo_rapido,'tem_segredo',c.segredo_id is not null);
end $f$;
create function public.iad_ia_config_salvar(p_tenant uuid,p_modo text,p_provedor text,p_modelo text,p_modelo_rapido text,p_chave text)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare c iad_gestao_interno.ia_config;sid uuid;
begin
 if not iad_gestao_interno.gestor_tenant(p_tenant) then raise exception 'Acesso não autorizado' using errcode='42501';end if;
 if p_modo is null or p_modo not in ('legado','byok','desativado') then raise exception 'Modo inválido' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_tenant::text,918));
 select * into c from iad_gestao_interno.ia_config where tenant_id=p_tenant for update;
 sid:=c.segredo_id;
 if p_modo='byok' then
  if p_provedor is null or p_provedor not in ('anthropic','openai','groq') or coalesce(p_modelo,'')!~'^[A-Za-z0-9._:/-]{1,160}$' or coalesce(p_modelo_rapido,'')!~'^[A-Za-z0-9._:/-]{1,160}$' or length(coalesce(p_chave,''))>2000 then raise exception 'Provedor ou modelo inválido' using errcode='22023';end if;
  if coalesce(p_chave,'')<>'' then
   if sid is null then sid:=vault.create_secret(p_chave,'iad-ia-'||p_tenant::text);
   else perform vault.update_secret(sid,p_chave);end if;
  elsif sid is null or c.provedor is distinct from p_provedor then raise exception 'Informe a chave do provedor' using errcode='22023';end if;
 else p_provedor:=c.provedor;p_modelo:=c.modelo;p_modelo_rapido:=c.modelo_rapido;end if;
 insert into iad_gestao_interno.ia_config(tenant_id,modo,provedor,modelo,modelo_rapido,segredo_id,atualizado_por) values(p_tenant,p_modo,p_provedor,p_modelo,p_modelo_rapido,sid,auth.uid())
 on conflict(tenant_id) do update set modo=excluded.modo,provedor=excluded.provedor,modelo=excluded.modelo,modelo_rapido=excluded.modelo_rapido,segredo_id=excluded.segredo_id,atualizado_por=excluded.atualizado_por,atualizado_em=now();
 return public.iad_ia_config(p_tenant);
end $f$;
-- Serviço resolve a identidade já autenticada; o navegador nunca recebe a chave.
create function public.iad_ia_resolver(p_usuario uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare p public.perfis;c iad_gestao_interno.ia_config;chave text;
begin
 select * into p from public.perfis where id=p_usuario and ativo and papel in ('admin','gestor','usuario');
 if not found or (p.papel<>'admin' and not exists(select 1 from public.tenants where id=p.tenant_id and ativo)) then return jsonb_build_object('modo','desativado');end if;
 select * into c from iad_gestao_interno.ia_config where tenant_id=p.tenant_id;
 if not found or c.modo='legado' then return jsonb_build_object('modo','legado');end if;
 if c.modo='desativado' then return jsonb_build_object('modo','desativado');end if;
 select decrypted_secret into chave from vault.decrypted_secrets where id=c.segredo_id;
 if coalesce(chave,'')='' then return jsonb_build_object('modo','desativado');end if;
 return jsonb_build_object('modo','byok','provedor',c.provedor,'modelo',c.modelo,'modelo_rapido',c.modelo_rapido,'chave',chave);
end $f$;
do $g$ declare fn text;begin
 foreach fn in array array['iad_conexoes(uuid)','iad_conexao_salvar(uuid,uuid,text,uuid,text,text,jsonb,text,boolean)','iad_campanhas(uuid)','iad_campanha_salvar(uuid,uuid,uuid,text,jsonb,boolean)','iad_ia_config(uuid)','iad_ia_config_salvar(uuid,text,text,text,text,text)'] loop
 execute 'revoke all on function public.'||fn||' from public,anon,authenticated';
 execute 'grant execute on function public.'||fn||' to authenticated';end loop;end $g$;
revoke all on function public.iad_ia_resolver(uuid) from public,anon,authenticated;
grant execute on function public.iad_ia_resolver(uuid) to service_role;

-- Teste BYOK explícito, com consumo reportado pelo provedor e sem dados de clientes.
create table iad_gestao_interno.ia_testes(
 id uuid primary key default gen_random_uuid(),tenant_id uuid not null references public.tenants(id),
 usuario_id uuid not null references auth.users(id),provedor text not null,modelo text not null,rapido boolean not null,
 configurado_em timestamptz not null,iniciado_em timestamptz not null default now(),finalizado_em timestamptz,
 estado text not null default 'iniciado' check(estado in ('iniciado','ok','recusada','sem_medicao','falha')),
 input_tokens bigint,output_tokens bigint,http_status int,
 check(input_tokens is null or input_tokens between 0 and 1000000),check(output_tokens is null or output_tokens between 0 and 1000000)
);
create index iad_ia_testes_empresa on iad_gestao_interno.ia_testes(tenant_id,iniciado_em desc);
alter table iad_gestao_interno.ia_testes enable row level security;
revoke all on iad_gestao_interno.ia_testes from public,anon,authenticated;
create function public.iad_ia_teste_iniciar(p_usuario uuid,p_tenant uuid,p_rapido boolean)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare p public.perfis;c iad_gestao_interno.ia_config;keyval text;i uuid;modelo text;
begin
 select * into p from public.perfis where id=p_usuario and ativo and papel in ('admin','gestor');
 if not found or (p.papel<>'admin' and p.tenant_id is distinct from p_tenant) or not exists(select 1 from public.tenants where id=p_tenant and ativo) then return jsonb_build_object('estado','inacessivel');end if;
 if p_rapido is null then return jsonb_build_object('estado','invalido');end if;
 perform pg_advisory_xact_lock(hashtextextended(p_tenant::text,7286));
 select * into c from iad_gestao_interno.ia_config where tenant_id=p_tenant;
 if not found or c.modo<>'byok' or c.segredo_id is null then return jsonb_build_object('estado','sem_byok');end if;
 if exists(select 1 from iad_gestao_interno.ia_testes x where x.tenant_id=p_tenant and x.iniciado_em>now()-interval '30 seconds') then return jsonb_build_object('estado','aguarde');end if;
 select decrypted_secret into keyval from vault.decrypted_secrets where id=c.segredo_id;
 if coalesce(keyval,'')='' then return jsonb_build_object('estado','sem_byok');end if;
 modelo:=case when p_rapido then c.modelo_rapido else c.modelo end;
 insert into iad_gestao_interno.ia_testes(tenant_id,usuario_id,provedor,modelo,rapido,configurado_em) values(p_tenant,p_usuario,c.provedor,modelo,p_rapido,c.atualizado_em) returning id into i;
 return jsonb_build_object('estado','ok','id',i,'provedor',c.provedor,'modelo',modelo,'chave',keyval);
end $f$;
create function public.iad_ia_teste_finalizar(p_id uuid,p_usuario uuid,p_estado text,p_input bigint,p_output bigint,p_http int,p_modelo text)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare n int;
begin
 if p_estado not in ('ok','recusada','sem_medicao','falha') or p_estado is null or (p_estado='ok' and (p_input is null or p_output is null)) or (p_http is not null and p_http not between 100 and 599) or (p_input is not null and p_input not between 0 and 1000000) or (p_output is not null and p_output not between 0 and 1000000) or coalesce(p_modelo,'')!~'^[A-Za-z0-9._:/-]{1,160}$' then raise exception 'Resultado inválido' using errcode='22023';end if;
 update iad_gestao_interno.ia_testes set estado=p_estado,input_tokens=p_input,output_tokens=p_output,http_status=p_http,modelo=p_modelo,finalizado_em=now() where id=p_id and usuario_id=p_usuario and estado='iniciado';
 get diagnostics n=row_count;return jsonb_build_object('estado',case when n=1 then 'ok' else 'nao_confirmado' end);
end $f$;
create function public.iad_ia_teste_status(p_tenant uuid)
returns table(rapido boolean,provedor text,modelo text,estado text,input_tokens bigint,output_tokens bigint,http_status int,iniciado_em timestamptz,finalizado_em timestamptz)
language plpgsql stable security definer set search_path='' as $f$
begin
 if not iad_gestao_interno.gestor_tenant(p_tenant) then raise exception 'Acesso não autorizado' using errcode='42501';end if;
 return query select distinct on (t.rapido) t.rapido,t.provedor,t.modelo,t.estado,t.input_tokens,t.output_tokens,t.http_status,t.iniciado_em,t.finalizado_em
 from iad_gestao_interno.ia_testes t join iad_gestao_interno.ia_config c on c.tenant_id=t.tenant_id and c.atualizado_em=t.configurado_em
 where t.tenant_id=p_tenant and c.modo='byok' order by t.rapido,t.iniciado_em desc,t.id desc;
end $f$;
revoke all on function public.iad_ia_teste_iniciar(uuid,uuid,boolean),public.iad_ia_teste_finalizar(uuid,uuid,text,bigint,bigint,int,text),public.iad_ia_teste_status(uuid) from public,anon,authenticated;
grant execute on function public.iad_ia_teste_iniciar(uuid,uuid,boolean),public.iad_ia_teste_finalizar(uuid,uuid,text,bigint,bigint,int,text) to service_role;
grant execute on function public.iad_ia_teste_status(uuid) to authenticated;
