
-- Provisionamento automatico, preserva ponte_url e ponte_chave legadas.
alter table iad_gestao_interno.conexoes add column lh_escrita_id uuid,add column lh_escrita_hash bytea,add column lh_leitura_hash bytea;
alter table iad_gestao_interno.conexoes add constraint iad_lh_par_completo check((lh_escrita_id is null and lh_escrita_hash is null and lh_leitura_hash is null) or (canal='lh' and segredo_id is not null and lh_escrita_id is not null and lh_escrita_hash is not null and lh_leitura_hash is not null));
create unique index iad_lh_escrita_unica on iad_gestao_interno.conexoes(lh_escrita_hash) where lh_escrita_hash is not null;
create unique index iad_lh_leitura_unica on iad_gestao_interno.conexoes(lh_leitura_hash) where lh_leitura_hash is not null;
create function iad_gestao_interno.gerar_par_lh()
returns trigger language plpgsql security definer set search_path='' as $f$
declare w text;r text;
begin
 if new.canal='lh' and new.segredo_id is null then
  w:='iad1_w_'||encode(extensions.gen_random_bytes(32),'hex');r:='iad1_r_'||encode(extensions.gen_random_bytes(32),'hex');
  new.segredo_id:=vault.create_secret(r,'iad-lh-leitura-'||new.id);
  new.lh_escrita_id:=vault.create_secret(w,'iad-lh-escrita-'||new.id);
  new.lh_escrita_hash:=extensions.digest(w,'sha256');new.lh_leitura_hash:=extensions.digest(r,'sha256');
 end if;
 return new;
end $f$;
revoke all on function iad_gestao_interno.gerar_par_lh() from public,anon,authenticated;
create trigger iad_lh_par_auto before insert or update of segredo_id on iad_gestao_interno.conexoes for each row execute function iad_gestao_interno.gerar_par_lh();
create function iad_gestao_interno.criar_ponte_empresa()
returns trigger language plpgsql security definer set search_path='' as $f$
begin
 insert into iad_gestao_interno.conexoes(tenant_id,escopo,canal,nome,configuracao,ativo,criado_por)
 values(new.id,'empresa','lh','Ponte corporativa LH','{}',true,coalesce(auth.uid(),'00000000-0000-0000-0000-000000000000'::uuid));
 return new;
end $f$;
revoke all on function iad_gestao_interno.criar_ponte_empresa() from public,anon,authenticated;
create trigger iad_ponte_empresa_auto after insert on public.tenants for each row execute function iad_gestao_interno.criar_ponte_empresa();
-- UUID zero representa a operacao de sistema, nao uma pessoa.
insert into iad_gestao_interno.conexoes(tenant_id,escopo,canal,nome,configuracao,ativo,criado_por)
select t.id,'empresa','lh','Ponte corporativa LH','{}',true,'00000000-0000-0000-0000-000000000000'::uuid from public.tenants t
where t.ativo and coalesce(btrim(t.ponte_chave),'')='' and not exists(select 1 from iad_gestao_interno.conexoes c where c.tenant_id=t.id and c.escopo='empresa' and c.canal='lh');
create function public.iad_lh_webhook(p_tenant uuid,p_conexao uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare c iad_gestao_interno.conexoes;w text;
begin
 select * into c from iad_gestao_interno.conexoes where id=p_conexao and tenant_id=p_tenant and canal='lh' and ativo;
 if not found or not iad_gestao_interno.pode_conexao(c.tenant_id,c.escopo,c.responsavel) then raise exception 'Conexão não autorizada' using errcode='42501';end if;
 if c.lh_escrita_id is null then return jsonb_build_object('estado','manual');end if;
 select decrypted_secret into w from vault.decrypted_secrets where id=c.lh_escrita_id;
 if coalesce(w,'')='' then return jsonb_build_object('estado','indisponivel');end if;
 return jsonb_build_object('estado','ok','url','https://gentle-forest-155e.maia-alex-2306.workers.dev/?e='||c.tenant_id||'&c='||c.id||'&k='||w);
end $f$;
create function public.iad_lh_autorizar_ponte(p_tenant uuid,p_conexao uuid,p_tipo text,p_chave text)
returns boolean language sql stable security definer set search_path='' as $f$
 select coalesce(p_tipo in ('escrita','leitura') and p_chave ~ (case when p_tipo='escrita' then '^iad1_w_[a-f0-9]{64}$' else '^iad1_r_[a-f0-9]{64}$' end) and exists(
 select 1 from iad_gestao_interno.conexoes c join public.tenants t on t.id=c.tenant_id and t.ativo
 where c.tenant_id=p_tenant and c.id=p_conexao and c.canal='lh' and c.ativo and c.lh_escrita_id is not null
 and (case when p_tipo='escrita' then c.lh_escrita_hash else c.lh_leitura_hash end)=extensions.digest(p_chave,'sha256')
 and (c.escopo='empresa' or (c.escopo='usuario' and exists(select 1 from public.perfis p where p.id=c.responsavel and p.tenant_id=c.tenant_id and p.ativo and p.papel in ('usuario','gestor'))) or (c.escopo='finder' and exists(select 1 from public.finders f where f.id=c.responsavel and f.tenant_id=c.tenant_id and f.ativo) and exists(select 1 from iad_gestao_interno.finder_membros m join auth.users u on u.id=m.usuario_id and u.email_confirmed_at is not null and lower(u.email)=m.email where m.tenant_id=c.tenant_id and m.finder_id=c.responsavel and m.ativo)))
 ),false)
$f$;
revoke all on function public.iad_lh_webhook(uuid,uuid),public.iad_lh_autorizar_ponte(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.iad_lh_webhook(uuid,uuid) to authenticated;
grant execute on function public.iad_lh_autorizar_ponte(uuid,uuid,text,text) to service_role;
create or replace function public.iad_conexao_salvar(p_id uuid,p_tenant uuid,p_escopo text,p_responsavel uuid,p_canal text,p_nome text,p_config jsonb,p_segredo text,p_ativo boolean)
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
  if c.lh_escrita_id is not null and coalesce(p_segredo,'')<>'' then raise exception 'Credenciais automáticas não podem ser substituídas manualmente' using errcode='22023';end if;
 end if;
 if coalesce(p_segredo,'')<>'' then
  if sid is null then sid:=vault.create_secret(p_segredo,'iad-conexao-'||newid::text);
  else perform vault.update_secret(sid,p_segredo);end if;
 end if;
 insert into iad_gestao_interno.conexoes(id,tenant_id,escopo,responsavel,canal,nome,configuracao,segredo_id,ativo,criado_por) values(newid,p_tenant,p_escopo,p_responsavel,p_canal,btrim(p_nome),p_config,sid,p_ativo,auth.uid())
 on conflict(id) do update set nome=excluded.nome,configuracao=excluded.configuracao,segredo_id=excluded.segredo_id,lh_escrita_id=coalesce(excluded.lh_escrita_id,conexoes.lh_escrita_id),lh_escrita_hash=coalesce(excluded.lh_escrita_hash,conexoes.lh_escrita_hash),lh_leitura_hash=coalesce(excluded.lh_leitura_hash,conexoes.lh_leitura_hash),ativo=excluded.ativo,atualizado_em=now();
 select segredo_id into sid from iad_gestao_interno.conexoes where id=newid;
 return jsonb_build_object('estado','ok','id',newid,'tem_segredo',sid is not null);
end $f$;
