begin;
\ir ../sql/etapa02-cadastro-finders.sql
\ir ../sql/mega-gestao-carteiras.sql
do $t$ declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();g uuid:=gen_random_uuid();h uuid:=gen_random_uuid();f uuid;k text:=gen_random_uuid()::text;denied boolean;
begin
 insert into public.tenants(id,nome,ativo) values(a,'Inactive scope A',true),(b,'Inactive scope B',true);
 insert into public.convites(email,tenant_id,papel) values(g||'@example.test',a,'gestor'),(h||'@example.test',b,'gestor');
 insert into auth.users(id,email) values(g,g||'@example.test'),(h,h||'@example.test');
 insert into public.finders(tenant_id,tipo,nome,criado_por) values(b,'PF','B',h) returning id into f;
 insert into public.oportunidades(id,tenant_id,dono_id,titulo) values(k,b,h,'B');
 update public.tenants set ativo=false where id=a;
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',g,'role','authenticated')::text,true);
 denied:=false;begin perform public.iad_atribuir_finder(b,k,f,null);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'NULL tenant gate origin';end if;
 denied:=false;begin perform public.iad_distribuir_oportunidade(b,k,0,h);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'NULL tenant gate distribution';end if;
 execute 'reset role';perform set_config('iad.mega.nullgate','passed',true);
end $t$;
select current_setting('iad.mega.nullgate') evidence;rollback;
