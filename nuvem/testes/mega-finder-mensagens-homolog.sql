begin;
\ir ../sql/etapa02-cadastro-finders.sql
\ir ../sql/mega-gestao-carteiras.sql
\ir ../sql/mega-portal-finder.sql
\ir ../sql/mega-conexoes-ia.sql
\ir ../sql/mega-lh-conexao.sql
\ir ../sql/mega-lh-fila.sql
\ir ../sql/mega-lh-importacao.sql
\ir ../sql/etapa01-fila-email.sql
\ir ../sql/mega-canais-individuais.sql
\ir ../sql/mega-finder-mensagens.sql

do $sendlink$
declare a uuid:=gen_random_uuid();g uuid:=gen_random_uuid();u uuid:=gen_random_uuid();v uuid:=gen_random_uuid();fa uuid;fb uuid;c uuid;cn uuid;cn2 uuid;request uuid:=gen_random_uuid();msg text;r jsonb;denied boolean;
begin
 insert into public.tenants(id,nome,ativo) values(a,'Finder send link',true);
 insert into public.convites(email,tenant_id,papel) values(g||'@example.test',a,'gestor');insert into auth.users(id,email) values(g,g||'@example.test');
 insert into public.finders(tenant_id,tipo,nome,criado_por) values(a,'PF','Finder A',g) returning id into fa;
 insert into public.finders(tenant_id,tipo,nome,criado_por) values(a,'PJ','Finder B',g) returning id into fb;
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);
 cn:=(public.iad_conexao_salvar(null,a,'finder',fa,'lh','Ponte A','{}','fixture',true)->>'id')::uuid;
 cn2:=(public.iad_conexao_salvar(null,a,'finder',fb,'lh','Ponte B','{}','fixture',true)->>'id')::uuid;
 perform public.iad_reservar_finder(a,fa,u||'@example.test','A');perform public.iad_reservar_finder(a,fb,v||'@example.test','B');
 execute 'reset role';insert into auth.users(id,email,email_confirmed_at) values(u,u||'@example.test',now()),(v,v||'@example.test',now());
 execute 'set local role service_role';perform public.iad_lh_registrar_entradas(u,cn,'[{"id":"find-a","dados":{"full_name":"Cliente A"}}]');perform public.iad_lh_registrar_entradas(v,cn2,'[{"id":"find-b","dados":{"full_name":"Cliente B"}}]');execute 'reset role';
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',u::text,true);
 c:=(public.iad_finder_email_salvar('fixture@example.test','Fixture')->>'id')::uuid;
 if public.iad_finder_email_envio(c,true)->>'estado'='ok' then raise exception 'unverified mailbox';end if;
 execute 'reset role';update public.caixas_email set senha_em=now() where id=c;
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',u::text,true);
 if public.iad_finder_email_envio(c,true)->>'estado'<>'ok' then raise exception 'enable';end if;
 r:=public.iad_finder_email_enfileirar(request,c,'recipient@example.test','Proposta','Conteúdo',null);msg:=r->>'id';
 if r->>'estado'<>'ok' or msg is null or public.iad_finder_email_enfileirar(request,c,'recipient@example.test','Proposta','Conteúdo',null)->>'id'<>msg then raise exception 'queue replay';end if;
 if (select count(*) from public.iad_finder_emails() where id=msg and estado='fila')<>1 then raise exception 'queue count';end if;
 if public.iad_finder_mensagem_vincular('email',msg,cn,'find-a')->>'estado'<>'ok' or public.iad_finder_mensagem_vincular('email',msg,cn,'find-a')->>'estado'<>'ok' then raise exception 'link';end if;
 if (select count(*) from public.iad_finder_carteira_mensagens(cn,'find-a') where id=msg and corpo='Conteúdo')<>1 then raise exception 'history';end if;
 if (select count(*) from public.iad_finder_buscar_carteira('Cliente A'))<>1 then raise exception 'search';end if;
 denied:=false;begin perform public.iad_finder_mensagem_vincular('email',msg,cn2,'find-b');exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'foreign target';end if;
 perform set_config('request.jwt.claim.sub',v::text,true);
 denied:=false;begin perform public.iad_finder_mensagem_vincular('email',msg,cn2,'find-b');exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'foreign message';end if;
 denied:=false;begin perform public.iad_finder_email_enfileirar(gen_random_uuid(),c,'recipient@example.test','Proposta','Conteúdo',null);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'foreign send';end if;
 execute 'reset role';execute 'set local role service_role';
 if not public.iad_email_finder_claim(c,msg) or public.iad_email_finder_claim(c,msg) then raise exception 'exclusive claim';end if;
 execute 'reset role';perform set_config('iad.send.link','{"verified_box":true,"queue_replay":true,"exclusive_claim":true,"history":true,"search":true,"foreign_target_denied":true,"foreign_message_denied":true,"foreign_send_denied":true}',true);
end $sendlink$;
select current_setting('iad.send.link')::jsonb send_link_evidence;

rollback;