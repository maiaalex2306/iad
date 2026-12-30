begin;
do $t$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();u uuid:=gen_random_uuid();g uuid:=gen_random_uuid();k text:=gen_random_uuid()::text;
begin
 insert into public.tenants(id,nome,ativo) values(a,'WA fixture A',true),(b,'WA fixture B',true);
 insert into public.convites(email,tenant_id,papel) values(u||'@example.test',a,'usuario'),(g||'@example.test',a,'gestor');
 insert into auth.users(id,email) values(u,u||'@example.test'),(g,g||'@example.test');
 insert into public.whatsapp_numeros(phone_number_id,tenant_id,waba_id,ativo) values(k||'a',a,k||'wa',true),(k||'b',b,k||'wb',true),(k||'off',a,k||'wa',false);
 perform set_config('iad.wa.fixture',jsonb_build_object('a',a,'b',b,'u',u,'g',g,'k',k)::text,true);
end $t$;
\ir ../sql/etapa01-whatsapp-ingresso.sql
do $t$
declare f jsonb:=current_setting('iad.wa.fixture')::jsonb;a uuid:=(f->>'a')::uuid;b uuid:=(f->>'b')::uuid;u uuid:=(f->>'u')::uuid;g uuid:=(f->>'g')::uuid;k text:=f->>'k';base jsonb;rows jsonb;r jsonb;denied boolean;s timestamptz;ms numeric;
begin
 base:=jsonb_build_object('telefone','5511999999999','telefone_curto','99999999','nome_exibicao','fixture','direcao','entrada','origem','api','tipo','text','texto','synthetic','midia_id','','enviada_em','2026-12-17T00:00:00Z','lida',false,'tenant_id',b);
 select jsonb_agg(base||jsonb_build_object('id',k||id,'phone_number_id',k||phone,'waba_id',k||waba)) into rows from (values ('1','a','wa'),('2','b','wb'),('3','missing','wa'),('4','a','wb'),('5','off','wa')) z(id,phone,waba);
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',u::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 denied:=false;begin perform public.iad_whatsapp_receber(rows);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'user RPC allowed';end if;
 denied:=false;begin insert into public.whatsapp_numeros(phone_number_id,tenant_id,waba_id) values(k||'claim',a,k||'wa');exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'user number claim allowed';end if;
 perform set_config('request.jwt.claim.sub',g::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',g,'role','authenticated')::text,true);
 denied:=false;begin insert into public.whatsapp_numeros(phone_number_id,tenant_id,waba_id) values(k||'claim2',a,k||'wa');exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'unverified manager claim allowed';end if;
 execute 'reset role';execute 'set local role anon';
 denied:=false;begin perform public.iad_whatsapp_receber(rows);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'anon RPC allowed';end if;
 execute 'reset role';execute 'set local role service_role';
 r:=public.iad_whatsapp_receber(rows);if r<> '{"recebidas":5,"roteadas":2,"retidas":3,"inseridas":2,"novas_retidas":3}'::jsonb then raise exception 'first receipt %',r;end if;
 r:=public.iad_whatsapp_receber(rows);if (r->>'inseridas')::int<>0 or (r->>'novas_retidas')::int<>0 then raise exception 'replay duplicate';end if;
 if not exists(select 1 from public.mensagens_whatsapp where id=k||'1' and tenant_id=a) or not exists(select 1 from public.mensagens_whatsapp where id=k||'2' and tenant_id=b) then raise exception 'routing';end if;
 if exists(select 1 from public.mensagens_whatsapp where id in(k||'3',k||'4',k||'5')) then raise exception 'quarantine leak';end if;
 if (select count(*) from iad_whatsapp_interno.pendencias where id in(k||'3',k||'4',k||'5'))<>3 then raise exception 'quarantine missing';end if;
 execute 'reset role';update public.tenants set ativo=false where id=b;execute 'set local role service_role';
 r:=public.iad_whatsapp_receber(jsonb_build_array(base||jsonb_build_object('id',k||'inactive','phone_number_id',k||'b','waba_id',k||'wb')));if (r->>'retidas')::int<>1 then raise exception 'inactive tenant';end if;
 select jsonb_agg(base||jsonb_build_object('id',k||'bench-'||i,'phone_number_id',k||'a','waba_id',k||'wa')) into rows from generate_series(1,500) i;
 s:=clock_timestamp();r:=public.iad_whatsapp_receber(rows);ms:=round(extract(epoch from clock_timestamp()-s)*1000,3);
 if (r->>'inseridas')::int<>500 then raise exception 'benchmark insert';end if;
 execute 'reset role';execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',u::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 denied:=false;begin perform count(*) from iad_whatsapp_interno.pendencias;exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'private retention exposed';end if;
 execute 'reset role';perform set_config('iad.wa.result',jsonb_build_object('routed',2,'held',3,'replay_no_duplicates',true,'wrong_tenant_ignored',true,'inactive_tenant_held',true,'user_and_anon_rpc_denied',true,'unverified_number_claim_denied',true,'private_retention_denied',true,'batch',500,'batch_ms',ms)::text,true);
end $t$;
select current_setting('iad.wa.result')::jsonb evidence;
rollback;
