begin;
\ir ../sql/mega-lh-chaves-automaticas.sql

do $t$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();g uuid:=gen_random_uuid();u uuid:=gen_random_uuid();c uuid;d uuid;s uuid;rw text;rr text;other text;v jsonb;denied boolean;
begin
 insert into public.tenants(id,nome,ativo) values(a,'Auto LH A',true),(b,'Auto LH B',true);
 select id into c from iad_gestao_interno.conexoes where tenant_id=a and escopo='empresa' and canal='lh';
 select id into d from iad_gestao_interno.conexoes where tenant_id=b and escopo='empresa' and canal='lh';
 if c is null or d is null or c=d then raise exception 'corporate auto';end if;
 select x.decrypted_secret into rw from vault.decrypted_secrets x join iad_gestao_interno.conexoes k on k.lh_escrita_id=x.id where k.id=c;
 select x.decrypted_secret into rr from vault.decrypted_secrets x join iad_gestao_interno.conexoes k on k.segredo_id=x.id where k.id=c;
 select x.decrypted_secret into other from vault.decrypted_secrets x join iad_gestao_interno.conexoes k on k.lh_escrita_id=x.id where k.id=d;
 if rw is null or rr is null or other is null or rw=rr or rw=other then raise exception 'unique pairs';end if;
 insert into public.convites(email,tenant_id,papel) values(g||'@example.test',a,'gestor'),(u||'@example.test',a,'usuario');insert into auth.users(id,email) values(g,g||'@example.test'),(u,u||'@example.test');
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);
 v:=public.iad_lh_webhook(a,c);if v->>'estado'<>'ok' or v->>'url' not like '%'||rw or v::text like '%'||rr||'%' then raise exception 'webhook';end if;
 denied:=false;begin perform public.iad_lh_webhook(b,d);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'cross tenant';end if;
 denied:=false;begin perform public.iad_lh_autorizar_ponte(a,c,'escrita',rw);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'auth rpc exposed';end if;
 v:=public.iad_conexao_salvar(null,a,'usuario',g,'lh','Ponte SDR','{}',null,true);s:=(v->>'id')::uuid;if v->>'tem_segredo'<>'true' then raise exception 'auto owner';end if;
 perform public.iad_conexao_salvar(s,a,'usuario',g,'lh','Ponte SDR editada','{}',null,true);
 denied:=false;begin perform public.iad_conexao_salvar(s,a,'usuario',g,'lh','Ponte SDR','{}','overwrite',true);exception when invalid_parameter_value then denied:=true;end;if not denied then raise exception 'overwrite';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);
 denied:=false;begin perform public.iad_lh_webhook(a,s);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'other owner';end if;
 execute 'reset role';execute 'set local role service_role';
 if not public.iad_lh_autorizar_ponte(a,c,'escrita',rw) or not public.iad_lh_autorizar_ponte(a,c,'leitura',rr) or public.iad_lh_autorizar_ponte(a,c,'leitura',rw) or public.iad_lh_autorizar_ponte(b,d,'escrita',rw) or public.iad_lh_autorizar_ponte(a,s,'escrita',rw) then raise exception 'scope';end if;
 if public.iad_lh_conexao_resolver(g,c)->>'chave' is distinct from rr then raise exception 'gateway compatibility';end if;
 execute 'reset role';update public.tenants set ativo=false where id=a;execute 'set local role service_role';
 if public.iad_lh_autorizar_ponte(a,c,'escrita',rw) then raise exception 'inactive';end if;
 execute 'reset role';perform set_config('iad.auto.result','{"auto_company":true,"unique":true,"owner":true,"gateway":true,"cross_denied":true,"direction_denied":true,"overwrite_denied":true,"inactive_denied":true}',true);
end $t$;
select current_setting('iad.auto.result')::jsonb evidence;

rollback;