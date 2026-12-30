begin;
\ir ../sql/etapa02-cadastro-finders.sql
\ir ../sql/mega-gestao-carteiras.sql
\ir ../sql/mega-portal-finder.sql
\ir ../sql/mega-conexoes-ia.sql
\ir ../sql/mega-lh-conexao.sql
\ir ../sql/mega-lh-fila.sql
do $t$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();g uuid:=gen_random_uuid();h uuid:=gen_random_uuid();u uuid:=gen_random_uuid();v uuid:=gen_random_uuid();c uuid;d uuid;mg uuid;g2 uuid:=gen_random_uuid();it jsonb:='[{"id":"fixture-1","dados":{"full_name":"Teste","history":"preservado"}}]';r jsonb;denied boolean;s timestamptz;ms numeric;lote jsonb;
begin
 insert into public.tenants(id,nome,ativo) values(a,'Fila A',true),(b,'Fila B',true);
 insert into public.convites(email,tenant_id,papel) values(g||'@example.test',a,'gestor'),(h||'@example.test',b,'gestor'),(u||'@example.test',a,'usuario'),(v||'@example.test',a,'usuario'),(g2||'@example.test',a,'gestor');
 insert into auth.users(id,email) values(g,g||'@example.test'),(h,h||'@example.test'),(u,u||'@example.test'),(v,v||'@example.test'),(g2,g2||'@example.test');
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',g,'role','authenticated')::text,true);
 c:=(public.iad_conexao_salvar(null,a,'empresa',null,'lh','Corporativa','{}','fixture-corp',true)->>'id')::uuid;
 d:=(public.iad_conexao_salvar(null,a,'usuario',u,'lh','Individual','{}','fixture-personal',true)->>'id')::uuid;
 mg:=(public.iad_conexao_salvar(null,a,'usuario',g,'lh','Ponte compartilhada SDR','{}','fixture-gestor',true)->>'id')::uuid;
 denied:=false;begin perform public.iad_lh_registrar_entradas(g,c,it);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'client injection';end if;
 execute 'reset role';execute 'set local role service_role';
 r:=public.iad_lh_registrar_entradas(g,c,it);if (r->>'novos')::int<>1 then raise exception 'persist';end if;
 r:=public.iad_lh_registrar_entradas(g,c,it);if (r->>'novos')::int<>0 or (r->>'confirmados')::int<>1 then raise exception 'replay';end if;
 denied:=false;begin perform public.iad_lh_registrar_entradas(g,c,'[{"id":"fixture-1","dados":{"changed":true}}]');exception when unique_violation then denied:=true;end;if not denied then raise exception 'overwrite';end if;
 denied:=false;begin perform public.iad_lh_registrar_entradas(h,c,it);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'cross';end if;
 perform public.iad_lh_registrar_entradas(u,d,it);
 perform public.iad_lh_registrar_entradas(g,mg,'[{"id":"sdr-1","dados":{"campaign":"A","sdr":"A"}},{"id":"sdr-2","dados":{"campaign":"B","sdr":"B"}}]');
 execute 'reset role';execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',u::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 if exists(select 1 from public.iad_lh_fila(a,c)) or (select count(*) from public.iad_lh_fila(a,d))<>1 then raise exception 'individual separation';end if;
 perform set_config('request.jwt.claim.sub',g::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',g,'role','authenticated')::text,true);
 if (select count(*) from public.iad_lh_fila(a,c))<>1 then raise exception 'manager';end if;
 if (select count(*) from public.iad_lh_fila(a,mg) where destino=g)<>2 then raise exception 'SDRs gestor inicial';end if;
 if public.iad_lh_distribuir(a,mg,'sdr-1',g,g2)->>'estado'<>'ok' then raise exception 'transferir outro gestor';end if;
 if public.iad_lh_distribuir(a,mg,'sdr-2',g,u)->>'estado'<>'ok' then raise exception 'transferir vendedor';end if;
 r:=public.iad_lh_distribuir(a,c,'fixture-1',null,u);if r->>'estado'<>'ok' then raise exception 'assign';end if;
 r:=public.iad_lh_distribuir(a,c,'fixture-1',null,v);if r->>'estado'<>'conflito_ou_inacessivel' then raise exception 'CAS';end if;
 denied:=false;begin perform public.iad_lh_distribuir(a,c,'fixture-1',u,h);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'cross assignment';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 if not exists(select 1 from public.iad_lh_fila(a,c) where dados->'dados'->>'history'='preservado') then raise exception 'assigned read';end if;
 if (select count(*) from public.iad_lh_fila(a,d) where destino=u)<>1 then raise exception 'vendedor inicial';end if;
 if (select count(*) from public.iad_lh_fila(a,mg) where destino=u and dados->'dados'->>'sdr'='B')<>1 then raise exception 'origem SDR';end if;
 perform set_config('request.jwt.claim.sub',v::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',v,'role','authenticated')::text,true);
 if exists(select 1 from public.iad_lh_fila(a,c)) then raise exception 'other seller';end if;
 execute 'reset role';execute 'set local role service_role';
 r:=public.iad_lh_registrar_entradas(g,mg,'[{"id":"sdr-1","dados":{"campaign":"A","sdr":"A"}},{"id":"sdr-2","dados":{"campaign":"B","sdr":"B"}}]');if (r->>'novos')::int<>0 then raise exception 'replay SDR';end if;
 execute 'reset role';if (select count(*) from iad_gestao_interno.lh_entradas where conexao_id=mg and ((entrega_id='sdr-1' and destino=g2) or (entrega_id='sdr-2' and destino=u)))<>2 then raise exception 'replay resetou destino';end if;
 update iad_gestao_interno.conexoes set ativo=false where id=mg;
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',u::text,true);if exists(select 1 from public.iad_lh_fila(a,mg)) then raise exception 'inativa visivel ao vendedor';end if;
 execute 'reset role';execute 'set local role service_role';
 select jsonb_agg(jsonb_build_object('id','bench-'||i,'dados',jsonb_build_object('history','fixture'))) into lote from generate_series(1,500) i;
 s:=clock_timestamp();r:=public.iad_lh_registrar_entradas(g,c,lote);ms:=round(extract(epoch from clock_timestamp()-s)*1000,3);if (r->>'novos')::int<>500 then raise exception 'batch';end if;
 execute 'reset role';perform set_config('iad.lh.fila',jsonb_build_object('durable',true,'replay',true,'conflict_preserved',true,'manager_first',true,'individual_scope',true,'assignment_cas',true,'cross_tenant_denied',true,'server_only',true,'batch',500,'ms',ms,'shared_manager',true,'initial_owner',true,'transfer_manager',true,'transfer_seller',true,'replay_keeps_owner',true,'inactive_denied',true)::text,true);
end $t$;
select current_setting('iad.lh.fila')::jsonb evidence;rollback;
