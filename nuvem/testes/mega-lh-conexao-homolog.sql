begin;
\ir ../sql/etapa02-cadastro-finders.sql
\ir ../sql/mega-gestao-carteiras.sql
\ir ../sql/mega-portal-finder.sql
\ir ../sql/mega-conexoes-ia.sql
\ir ../sql/mega-lh-conexao.sql
do $t$ declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();g uuid:=gen_random_uuid();h uuid:=gen_random_uuid();u uuid:=gen_random_uuid();v uuid:=gen_random_uuid();f uuid:=gen_random_uuid();r uuid;corp uuid;personal uuid;partner uuid;mail text:=f||'@example.test';res jsonb;denied boolean;
begin
 insert into public.tenants(id,nome,ativo) values(a,'LH A',true),(b,'LH B',true);
 insert into public.convites(email,tenant_id,papel) values(g||'@example.test',a,'gestor'),(h||'@example.test',b,'gestor'),(u||'@example.test',a,'usuario'),(v||'@example.test',a,'usuario');
 insert into auth.users(id,email) values(g,g||'@example.test'),(h,h||'@example.test'),(u,u||'@example.test'),(v,v||'@example.test');
 insert into public.finders(tenant_id,tipo,nome,criado_por) values(a,'PJ','Parceiro',g) returning id into r;
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',g,'role','authenticated')::text,true);
 corp:=(public.iad_conexao_salvar(null,a,'empresa',null,'lh','Corporativa','{}','fixture-corp',true)->>'id')::uuid;
 personal:=(public.iad_conexao_salvar(null,a,'usuario',u,'lh','Pessoal','{}','fixture-personal',true)->>'id')::uuid;
 partner:=(public.iad_conexao_salvar(null,a,'finder',r,'lh','Parceiro','{}','fixture-finder',true)->>'id')::uuid;
 perform public.iad_reservar_finder(a,r,mail,'Rep');
 denied:=false;begin perform public.iad_lh_conexao_resolver(g,corp);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'resolver exposed';end if;
 execute 'reset role';insert into auth.users(id,email,email_confirmed_at) values(f,mail,now());
 execute 'set local role service_role';
 if public.iad_lh_conexao_resolver(g,corp)->>'chave' is distinct from 'fixture-corp' or public.iad_lh_conexao_resolver(u,personal)->>'chave' is distinct from 'fixture-personal' or public.iad_lh_conexao_resolver(f,partner)->>'chave' is distinct from 'fixture-finder' then raise exception 'allowed scope';end if;
 execute 'reset role';execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',f::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',f,'role','authenticated')::text,true);
 res:=public.iad_finder_portal(0);if res->>'tenant_id'<>a::text or res->>'finder_id'<>r::text then raise exception 'portal identity';end if;
 if (select count(*) from public.iad_conexoes(a))<>1 or exists(select 1 from public.iad_conexoes(b)) then raise exception 'finder list scope';end if;
 perform public.iad_conexao_salvar(partner,a,'finder',r,'lh','Ponte própria','{}',null,true);
 denied:=false;begin perform public.iad_conexao_salvar(personal,a,'usuario',u,'lh','Wrong','{}',null,true);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'finder writes seller';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 perform public.iad_conexao_salvar(personal,a,'usuario',u,'lh','Ponte própria vendedor','{}',null,true);
 if (select count(*) from public.iad_conexoes(a))<>1 then raise exception 'seller list scope';end if;
 execute 'reset role';execute 'set local role service_role';
 if public.iad_lh_conexao_resolver(h,corp) is not null or public.iad_lh_conexao_resolver(u,corp) is not null or public.iad_lh_conexao_resolver(v,personal) is not null or public.iad_lh_conexao_resolver(f,corp) is not null or public.iad_lh_conexao_resolver(f,personal) is not null then raise exception 'scope leakage';end if;
 execute 'reset role';update iad_gestao_interno.finder_membros set ativo=false where usuario_id=f;update public.perfis set ativo=false where id=u;
 execute 'set local role service_role';if public.iad_lh_conexao_resolver(f,partner) is not null or public.iad_lh_conexao_resolver(u,personal) is not null or public.iad_lh_conexao_resolver(g,personal) is not null then raise exception 'blocked owner';end if;
 execute 'reset role';update public.tenants set ativo=false where id=a;execute 'set local role service_role';
 if public.iad_lh_conexao_resolver(g,corp) is not null then raise exception 'disabled tenant';end if;
 execute 'reset role';perform set_config('iad.lh.scope','{"corporate":true,"individual":true,"finder":true,"cross_tenant_denied":true,"owner_denied":true,"blocked_denied":true,"secret_server_only":true,"finder_self_config":true,"seller_self_config":true}',true);
end $t$;
select current_setting('iad.lh.scope')::jsonb evidence;rollback;
