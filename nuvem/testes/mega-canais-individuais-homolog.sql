begin;
\ir ../sql/etapa02-cadastro-finders.sql
\ir ../sql/mega-gestao-carteiras.sql
\ir ../sql/mega-portal-finder.sql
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
select current_setting('iad.canais.result')::jsonb evidence;

do $email$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();u uuid:=gen_random_uuid();v uuid:=gen_random_uuid();c uuid;d uuid;k text:=gen_random_uuid()::text;r jsonb;j jsonb;
begin
 insert into public.tenants(id,nome,ativo) values(a,'Mail A',true),(b,'Mail B',true);
 insert into public.convites(email,tenant_id,papel) values(u||'@example.test',a,'usuario'),(v||'@example.test',b,'usuario');
 insert into auth.users(id,email) values(u,u||'@example.test'),(v,v||'@example.test');
 insert into public.caixas_email(tenant_id,dono_id,endereco,provedor,ativo) values(a,u,'a@example.test','gmail',true) returning id into c;
 insert into public.caixas_email(tenant_id,dono_id,endereco,provedor,ativo) values(b,v,'b@example.test','gmail',true) returning id into d;
 insert into public.emails(id,tenant_id,dono_id,caixa,direcao,assunto,thread,enviada_em) values(k,a,u,'a@example.test','entrada','Legado',k,now());
 j:=jsonb_build_object('id',k,'tenant_id',a,'dono_id',u,'caixa','a@example.test','direcao','entrada','de','remetente@example.test','de_nome','','para','a@example.test','copia','','assunto','Mesmo ID','corpo','Histórico','thread',k,'responde_a','','enviada_em',now(),'estado','recebida');
 execute 'set local role service_role';
 r:=public.iad_email_receber(c,jsonb_build_array(j));if (r->>'confirmados')::int<>1 or (r->>'novos')::int<>0 then raise exception 'legacy replay';end if;
 j:=j||jsonb_build_object('tenant_id',b,'dono_id',v,'caixa','b@example.test');
 r:=public.iad_email_receber(d,jsonb_build_array(j));if (r->>'novos')::int<>1 then raise exception 'copy lost';end if;
 r:=public.iad_email_receber(d,jsonb_build_array(j));if (r->>'novos')::int<>0 then raise exception 'duplicate';end if;
 begin perform public.iad_email_receber(c,jsonb_build_array(j));raise exception 'wrong owner accepted';exception when invalid_parameter_value then null;end;
 execute 'reset role';if (select count(*) from public.emails where coalesce(message_id,id)=k)<>2 then raise exception 'identity';end if;
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',u::text,true);
 if (select count(*) from public.emails where coalesce(message_id,id)=k)<>1 then raise exception 'email cross tenant';end if;
 execute 'reset role';perform set_config('iad.email.scope','{"legacy_preserved":true,"same_message_two_mailboxes":true,"idempotent":true,"wrong_owner_denied":true,"isolated":true}',true);
end $email$;
select current_setting('iad.email.scope')::jsonb email_evidence;

do $wa_finder$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();g uuid:=gen_random_uuid();h uuid:=gen_random_uuid();f uuid:=gen_random_uuid();f2 uuid:=gen_random_uuid();u uuid:=gen_random_uuid();fa uuid;fb uuid;k text:=gen_random_uuid()::text;r jsonb;denied boolean;
begin
 insert into public.tenants(id,nome,ativo) values(a,'WA Finder A',true),(b,'WA Finder B',true);
 insert into public.convites(email,tenant_id,papel) values(g||'@example.test',a,'gestor'),(h||'@example.test',b,'gestor'),(u||'@example.test',a,'usuario');
 insert into auth.users(id,email) values(g,g||'@example.test'),(h,h||'@example.test'),(u,u||'@example.test');
 insert into public.finders(tenant_id,tipo,nome,criado_por) values(a,'PJ','Finder A',g) returning id into fa;
 insert into public.finders(tenant_id,tipo,nome,criado_por) values(b,'PF','Finder B',h) returning id into fb;
 insert into public.whatsapp_numeros(phone_number_id,tenant_id,waba_id,numero,ativo) values(k||'n1',a,'fixture-waba','111',true),(k||'n2',b,'fixture-waba','222',true);
 insert into public.mensagens_whatsapp(id,tenant_id,phone_number_id,telefone,telefone_curto,direcao,texto,enviada_em) values(k||'m1',a,k||'n1','123','123','entrada','Finder A',now()),(k||'m2',b,k||'n2','123','123','entrada','Finder B',now());
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);
 perform public.iad_reservar_finder(a,fa,f||'@example.test','A');
 if public.iad_whatsapp_titular_salvar(a,k||'n1',null,null,null,fa)->>'estado'<>'ok' then raise exception 'finder assignment';end if;
 if public.iad_whatsapp_titular_salvar(a,k||'n1',null,null,u,null)->>'estado'<>'conflito_ou_inacessivel' then raise exception 'CAS';end if;
 if public.iad_whatsapp_atribuir_numero(a,k||'n1',null,u)->>'estado'<>'conflito_ou_inacessivel' then raise exception 'legacy bypass';end if;
 denied:=false;begin perform public.iad_whatsapp_titular_salvar(a,k||'n1',null,fa,null,fb);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'cross tenant assignment';end if;
 perform set_config('request.jwt.claim.sub',h::text,true);
 perform public.iad_reservar_finder(b,fb,f2||'@example.test','B');
 perform public.iad_whatsapp_titular_salvar(b,k||'n2',null,null,null,fb);
 execute 'reset role';insert into auth.users(id,email,email_confirmed_at) values(f,f||'@example.test',now()),(f2,f2||'@example.test',now());
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',f::text,true);
 if (select count(*) from public.iad_finder_whatsapp())<>1 or not exists(select 1 from public.iad_finder_whatsapp() where texto='Finder A') then raise exception 'Finder A inbox';end if;
 if exists(select 1 from public.mensagens_whatsapp where id=k||'m1') then raise exception 'internal table exposed';end if;
 perform set_config('request.jwt.claim.sub',f2::text,true);if (select count(*) from public.iad_finder_whatsapp())<>1 or exists(select 1 from public.iad_finder_whatsapp() where texto='Finder A') then raise exception 'cross read';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);if exists(select 1 from public.mensagens_whatsapp where id=k||'m1') then raise exception 'seller reads finder';end if;
 execute 'reset role';update public.whatsapp_numeros set ativo=false where phone_number_id=k||'n1';
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',f::text,true);if exists(select 1 from public.iad_finder_whatsapp()) then raise exception 'inactive number';end if;
 execute 'reset role';perform set_config('iad.wa.finder','{"finder_inbox":true,"owner_cas":true,"legacy_bypass_denied":true,"cross_tenant_denied":true,"private_internal":true,"inactive_denied":true}',true);
end $wa_finder$;
select current_setting('iad.wa.finder')::jsonb wa_finder_evidence;

do $mail_finder$
declare a uuid:=gen_random_uuid();g uuid:=gen_random_uuid();f uuid:=gen_random_uuid();f2 uuid:=gen_random_uuid();fa uuid;fb uuid;c uuid;r jsonb;j jsonb;denied boolean;
begin
 insert into public.tenants(id,nome,ativo) values(a,'Finder Email',true);
 insert into public.convites(email,tenant_id,papel) values(g||'@example.test',a,'gestor');insert into auth.users(id,email) values(g,g||'@example.test');
 insert into public.finders(tenant_id,tipo,nome,criado_por) values(a,'PJ','Email A',g) returning id into fa;
 insert into public.finders(tenant_id,tipo,nome,criado_por) values(a,'PF','Email B',g) returning id into fb;
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);
 perform public.iad_reservar_finder(a,fa,f||'@example.test','A');perform public.iad_reservar_finder(a,fb,f2||'@example.test','B');
 execute 'reset role';insert into auth.users(id,email,email_confirmed_at) values(f,f||'@example.test',now()),(f2,f2||'@example.test',now());
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',f::text,true);
 if public.iad_finder_email_contexto()->>'tenant_id'<>a::text then raise exception 'context';end if;
 c:=(public.iad_finder_email_salvar('fixture@example.test','Fixture')->>'id')::uuid;
 if (select count(*) from public.iad_finder_email_caixas())<>1 then raise exception 'own box';end if;
 denied:=false;begin perform public.iad_email_caixas_ativas(f,a,null);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'server only';end if;
 execute 'reset role';execute 'set local role service_role';
 if (select count(*) from public.iad_email_caixas_ativas(f,a,null) where id=c and finder_id=fa and not envia)<>1 then raise exception 'eligible';end if;
 j:=jsonb_build_object('id','fixture-'||a,'tenant_id',a,'dono_id',f,'caixa','fixture@example.test','direcao','entrada','de','remetente@example.test','de_nome','','para','fixture@example.test','copia','','assunto','Finder mensagem','corpo','Conteúdo','thread','fixture','responde_a','','enviada_em',now(),'estado','recebida');
 r:=public.iad_email_receber(c,jsonb_build_array(j));if (r->>'novos')::int<>1 then raise exception 'received';end if;
 execute 'reset role';execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',f::text,true);
 if (select count(*) from public.iad_finder_emails() where assunto='Finder mensagem')<>1 then raise exception 'own message';end if;
 perform set_config('request.jwt.claim.sub',f2::text,true);if exists(select 1 from public.iad_finder_emails()) or exists(select 1 from public.iad_finder_email_caixas()) then raise exception 'other finder';end if;
 execute 'reset role';update iad_gestao_interno.finder_membros set ativo=false where usuario_id=f;
 execute 'set local role service_role';if exists(select 1 from public.iad_email_caixas_ativas(f,a,null)) then raise exception 'blocked sync';end if;
 denied:=false;begin perform public.iad_email_receber(c,jsonb_build_array(j));exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'blocked receipt';end if;
 execute 'reset role';perform set_config('iad.mail.finder','{"private_mailbox":true,"authenticated_context":true,"receive":true,"other_finder_denied":true,"cron_revocation":true,"blocked_receipt":true}',true);
end $mail_finder$;
select current_setting('iad.mail.finder')::jsonb finder_email_evidence;

rollback;
