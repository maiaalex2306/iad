begin;
\ir ../sql/mega-canais-individuais.sql
do $t$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();g uuid:=gen_random_uuid();h uuid:=gen_random_uuid();u uuid:=gen_random_uuid();v uuid:=gen_random_uuid();k text:=gen_random_uuid()::text;r jsonb;denied boolean;
begin
 insert into public.tenants(id,nome,ativo) values(a,'Canal A',true),(b,'Canal B',true);
 insert into public.convites(email,tenant_id,papel) values(g||'@example.test',a,'gestor'),(h||'@example.test',b,'gestor'),(u||'@example.test',a,'usuario'),(v||'@example.test',a,'usuario');
 insert into auth.users(id,email) values(g,g||'@example.test'),(h,h||'@example.test'),(u,u||'@example.test'),(v,v||'@example.test');
 insert into public.emails(id,tenant_id,dono_id,caixa,direcao,assunto,enviada_em) values(k||'e1',a,u,'one@example.test','entrada','Privado U',now()),(k||'e2',a,v,'two@example.test','entrada','Privado V',now()),(k||'e3',a,null,'historic@example.test','entrada','Histórico',now()),(k||'e4',b,h,'foreign@example.test','entrada','Outra empresa',now());
 insert into public.whatsapp_numeros(phone_number_id,tenant_id,waba_id,numero,ativo) values(k||'n1',a,'fixture-waba','111',true),(k||'n2',a,'fixture-waba','222',true),(k||'n3',b,'fixture-waba','333',true);
 insert into public.mensagens_whatsapp(id,tenant_id,phone_number_id,telefone,telefone_curto,direcao,texto,enviada_em) values(k||'m1',a,k||'n1','123','123','entrada','Corporativa',now()),(k||'m2',a,k||'n2','123','123','entrada','Individual',now()),(k||'m3',a,k||'old','123','123','entrada','Histórico',now()),(k||'m4',b,k||'n3','123','123','entrada','Outra empresa',now());
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',g,'role','authenticated')::text,true);
 if (select count(*) from public.emails where id like k||'%')<>3 or (select count(*) from public.mensagens_whatsapp where id like k||'%')<>3 then raise exception 'manager history';end if;
 r:=public.iad_whatsapp_atribuir_numero(a,k||'n2',null,u);if r->>'estado'<>'ok' then raise exception 'assignment';end if;
 if public.iad_whatsapp_atribuir_numero(a,k||'n2',null,v)->>'estado'<>'conflito_ou_inacessivel' then raise exception 'CAS';end if;
 denied:=false;begin perform public.iad_whatsapp_atribuir_numero(a,k||'n2',u,h);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'cross owner';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 if (select count(*) from public.emails where id like k||'%')<>1 or not exists(select 1 from public.emails where id=k||'e1') then raise exception 'email owner';end if;
 if (select count(*) from public.mensagens_whatsapp where id like k||'%')<>1 or not exists(select 1 from public.mensagens_whatsapp where id=k||'m2') then raise exception 'WA owner';end if;
 if (select count(*) from public.whatsapp_numeros where phone_number_id like k||'%')<>1 then raise exception 'number owner';end if;
 denied:=false;begin perform public.iad_whatsapp_atribuir_numero(a,k||'n1',null,u);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'seller manages';end if;
 perform set_config('request.jwt.claim.sub',v::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',v,'role','authenticated')::text,true);
 if (select count(*) from public.emails where id like k||'%')<>1 or exists(select 1 from public.mensagens_whatsapp where id like k||'%') then raise exception 'other seller';end if;
 execute 'reset role';update public.whatsapp_numeros set ativo=false where phone_number_id=k||'n2';
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',u::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 if exists(select 1 from public.mensagens_whatsapp where id like k||'%') then raise exception 'inactive number';end if;
 execute 'reset role';perform set_config('iad.canais.result','{"email_owner":true,"wa_owner":true,"manager_history":true,"corporate_private":true,"cross_tenant_denied":true,"cas":true,"inactive_denied":true}',true);
end $t$;
select current_setting('iad.canais.result')::jsonb evidence;rollback;
