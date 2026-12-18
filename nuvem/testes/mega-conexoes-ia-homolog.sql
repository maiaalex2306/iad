begin;
\ir ../sql/etapa02-cadastro-finders.sql
\ir ../sql/mega-gestao-carteiras.sql
\ir ../sql/mega-portal-finder.sql
\ir ../sql/mega-conexoes-ia.sql
do $t$ declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();g uuid:=gen_random_uuid();h uuid:=gen_random_uuid();u uuid:=gen_random_uuid();c uuid;personal uuid;f uuid;r jsonb;denied boolean;
begin
 insert into public.tenants(id,nome,ativo) values(a,'Conn A',true),(b,'Conn B',true);
 insert into public.convites(email,tenant_id,papel) values(g||'@example.test',a,'gestor'),(h||'@example.test',b,'gestor'),(u||'@example.test',a,'usuario');
 insert into auth.users(id,email) values(g,g||'@example.test'),(h,h||'@example.test'),(u,u||'@example.test');
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',g,'role','authenticated')::text,true);
 r:=public.iad_conexao_salvar(null,a,'empresa',null,'lh','Corporate','{}','synthetic-secret',true);c:=(r->>'id')::uuid;
 r:=public.iad_conexao_salvar(null,a,'usuario',u,'lh','Personal','{}','synthetic-personal',true);personal:=(r->>'id')::uuid;
 perform public.iad_campanha_salvar(null,a,c,'Campanha','{"regiao":"SP","icp":"Industria"}',true);
 if (select count(*) from public.iad_conexoes(a))<>2 or (select count(*) from public.iad_campanhas(a))<>1 then raise exception 'manager registry';end if;
 r:=public.iad_ia_config_salvar(a,'byok','anthropic','claude-sonnet-test','claude-fast-test','synthetic-key-a');
 if r ? 'chave' or not (r->>'tem_segredo')::boolean then raise exception 'secret exposure';end if;
 denied:=false;begin perform public.iad_ia_resolver(g);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'secret resolver exposed';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 if (select count(*) from public.iad_conexoes(a))<>1 or exists(select 1 from public.iad_conexoes(a) where id=c) or exists(select 1 from public.iad_campanhas(a)) then raise exception 'seller connection isolation';end if;
 denied:=false;begin perform public.iad_conexao_salvar(c,a,'empresa',null,'lh','Wrong','{}','wrong',true);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'seller corporate write';end if;
 perform public.iad_campanha_salvar(null,a,personal,'Individual','{"icp":"Test"}',true);
 perform set_config('request.jwt.claim.sub',h::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',h,'role','authenticated')::text,true);
 if exists(select 1 from public.iad_conexoes(a)) or exists(select 1 from public.iad_campanhas(a)) then raise exception 'cross tenant';end if;
 perform public.iad_ia_config_salvar(b,'desativado',null,null,null,null);
 execute 'reset role';execute 'set local role service_role';
 r:=public.iad_ia_resolver(u);if r->>'modo'<>'byok' or r->>'chave'<>'synthetic-key-a' then raise exception 'BYOK resolution';end if;
 if public.iad_ia_resolver(h)->>'modo'<>'desativado' then raise exception 'disabled mode';end if;
 execute 'reset role';perform set_config('iad.conn.evidence','{"corporate_individual":true,"cross_tenant":true,"campaigns":true,"secret_no_client":true,"byok_resolved":true,"disabled":true}',true);
end $t$;
select current_setting('iad.conn.evidence')::jsonb evidence;

do $probe$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();g uuid:=gen_random_uuid();h uuid:=gen_random_uuid();u uuid:=gen_random_uuid();r jsonb;i uuid;denied boolean;
begin
 insert into public.tenants(id,nome,ativo) values(a,'IA probe A',true),(b,'IA probe B',true);
 insert into public.convites(email,tenant_id,papel) values(g||'@example.test',a,'gestor'),(h||'@example.test',b,'gestor'),(u||'@example.test',a,'usuario');
 insert into auth.users(id,email) values(g,g||'@example.test'),(h,h||'@example.test'),(u,u||'@example.test');
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);
 perform public.iad_ia_config_salvar(a,'byok','anthropic','sonnet-fixture','haiku-fixture','probe-secret');
 denied:=false;begin perform public.iad_ia_teste_iniciar(g,a,true);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'client key';end if;
 execute 'reset role';execute 'set local role service_role';
 if public.iad_ia_teste_iniciar(h,a,true)->>'estado'<>'inacessivel' or public.iad_ia_teste_iniciar(u,a,true)->>'estado'<>'inacessivel' then raise exception 'scope';end if;
 r:=public.iad_ia_teste_iniciar(g,a,true);i:=(r->>'id')::uuid;
 if r->>'chave'<>'probe-secret' or r->>'modelo'<>'haiku-fixture' or i is null then raise exception 'BYOK';end if;
 if public.iad_ia_teste_iniciar(g,a,true)->>'estado'<>'aguarde' then raise exception 'rate';end if;
 if public.iad_ia_teste_finalizar(i,g,'ok',8,2,200,'haiku-fixture')->>'estado'<>'ok' then raise exception 'receipt';end if;
 execute 'reset role';execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);
 if (select count(*) from public.iad_ia_teste_status(a) where estado='ok' and input_tokens=8 and output_tokens=2)<>1 then raise exception 'usage';end if;
 perform set_config('request.jwt.claim.sub',h::text,true);
 denied:=false;begin perform public.iad_ia_teste_status(a);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'other tenant';end if;
 execute 'reset role';perform set_config('iad.probe.evidence','{"byok":true,"scope":true,"rate_limit":true,"usage_receipt":true,"secret_private":true}',true);
end $probe$;
select current_setting('iad.probe.evidence')::jsonb ia_probe_evidence;

rollback;
