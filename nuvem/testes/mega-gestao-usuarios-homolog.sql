begin;
\ir ../sql/etapa02-cadastro-finders.sql
\ir ../sql/mega-gestao-carteiras.sql
\ir ../sql/mega-portal-finder.sql
\ir ../sql/mega-conexoes-ia.sql
\ir ../sql/mega-gestao-usuarios.sql
do $t$ declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();g uuid:=gen_random_uuid();h uuid:=gen_random_uuid();u uuid:=gen_random_uuid();v uuid:=gen_random_uuid();f uuid;mail text:=gen_random_uuid()||'@example.test';fm text:=gen_random_uuid()||'@example.test';r jsonb;denied boolean;
begin
 insert into public.tenants(id,nome,ativo) values(a,'Equipe A',true),(b,'Equipe B',true);
 insert into public.convites(email,tenant_id,papel) values(g||'@example.test',a,'gestor'),(h||'@example.test',b,'gestor'),(u||'@example.test',a,'usuario'),(v||'@example.test',b,'usuario');
 insert into auth.users(id,email) values(g,g||'@example.test'),(h,h||'@example.test'),(u,u||'@example.test'),(v,v||'@example.test');
 insert into public.finders(tenant_id,tipo,nome,criado_por) values(a,'PF','Finder A',g) returning id into f;
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',g,'role','authenticated')::text,true);
 r:=public.iad_gestor_reservar_vendedor(a,mail,'Vendedor novo','');if r->>'estado'<>'ok' then raise exception 'invite';end if;
 if (select count(*) from public.iad_gestor_convites_vendedores(a))<>1 or exists(select 1 from public.iad_gestor_convites_vendedores(b)) then raise exception 'invites scope';end if;
 if public.iad_reservar_finder(a,f,mail,'Finder')->>'estado'<>'email_em_uso' then raise exception 'same email internal->finder';end if;
 perform public.iad_reservar_finder(a,f,fm,'Finder');
 if public.iad_gestor_reservar_vendedor(a,fm,'Vendedor','')->>'estado'<>'email_em_uso' then raise exception 'same email finder->internal';end if;
 if public.iad_gestor_bloquear_vendedor(a,g,false)->>'estado'<>'inacessivel' or public.iad_gestor_bloquear_vendedor(a,v,false)->>'estado'<>'inacessivel' then raise exception 'manager privilege';end if;
 denied:=false;begin perform public.iad_gestor_reservar_vendedor(b,mail,'Outro','');exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'cross invite';end if;
 if public.iad_gestor_bloquear_vendedor(a,u,false)->>'estado'<>'ok' then raise exception 'block';end if;
 if public.iad_gestor_bloquear_vendedor(a,u,true)->>'estado'<>'ok' then raise exception 'unblock';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 denied:=false;begin perform public.iad_gestor_bloquear_vendedor(a,u,false);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'seller admin';end if;
 execute 'reset role';insert into auth.users(id,email) values(gen_random_uuid(),mail);
 if not exists(select 1 from public.perfis p join auth.users au on au.id=p.id where au.email=mail and p.papel='usuario' and p.tenant_id=a) then raise exception 'signup';end if;
 perform set_config('iad.equipe.result','{"manager_invite":true,"seller_role_only":true,"cross_tenant_denied":true,"finder_collision_denied":true,"block_restore":true,"no_privilege_escalation":true,"signup":true}',true);
end $t$;
select current_setting('iad.equipe.result')::jsonb evidence;rollback;
