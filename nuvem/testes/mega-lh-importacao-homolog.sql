begin;
\ir ../sql/etapa02-cadastro-finders.sql
\ir ../sql/mega-gestao-carteiras.sql
\ir ../sql/mega-portal-finder.sql
\ir ../sql/mega-conexoes-ia.sql
\ir ../sql/mega-lh-conexao.sql
\ir ../sql/mega-lh-fila.sql
\ir ../sql/mega-lh-importacao.sql
do $t$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();g uuid:=gen_random_uuid();h uuid:=gen_random_uuid();u uuid:=gen_random_uuid();v uuid:=gen_random_uuid();c uuid;d uuid;tok uuid:=gen_random_uuid();key text:=repeat('a',64);it jsonb:='[{"id":"fixture-1","dados":{"full_name":"Teste","history":"preservado"}}]';grp jsonb;res jsonb;denied boolean;
begin
 insert into public.tenants(id,nome,ativo) values(a,'Import A',true),(b,'Import B',true);
 insert into public.convites(email,tenant_id,papel) values(g||'@example.test',a,'gestor'),(h||'@example.test',b,'gestor'),(u||'@example.test',a,'usuario'),(v||'@example.test',a,'usuario');
 insert into auth.users(id,email) values(g,g||'@example.test'),(h,h||'@example.test'),(u,u||'@example.test'),(v,v||'@example.test');
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',g,'role','authenticated')::text,true);
 c:=(public.iad_conexao_salvar(null,a,'empresa',null,'lh','Corporativa','{}','fixture-corp',true)->>'id')::uuid;
 d:=(public.iad_conexao_salvar(null,a,'usuario',v,'lh','Individual','{}','fixture-personal',true)->>'id')::uuid;
 execute 'reset role';execute 'set local role service_role';
 perform public.iad_lh_registrar_entradas(g,c,it);
 denied:=false;begin perform public.iad_lh_registrar_entradas(v,d,it);exception when unique_violation then denied:=true;end;if not denied then raise exception 'collision';end if;
 if public.iad_lh_baixa_resolver(g,c,array['fixture-1']) is not null then raise exception 'early ack';end if;
 execute 'reset role';execute 'set local role authenticated';
 grp:=jsonb_build_array(jsonb_build_object('i',0,'key',key,'ids',jsonb_build_array('fixture-1')));
 if (select count(*) from public.iad_lh_importaveis(a,c))<>1 then raise exception 'manager first';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 if exists(select 1 from public.iad_lh_importaveis(a,c)) then raise exception 'unassigned seller';end if;
 denied:=false;begin perform iad_lh_interno.reservar(a,tok,grp);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'reservation bypass';end if;
 perform set_config('request.jwt.claim.sub',g::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',g,'role','authenticated')::text,true);
 if public.iad_lh_distribuir(a,c,'fixture-1',null,u)->>'estado'<>'ok' then raise exception 'assign';end if;
 if exists(select 1 from public.iad_lh_importaveis(a,c)) then raise exception 'manager cannot import assigned';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 if (select count(*) from public.iad_lh_conexoes_importaveis(a))<>1 or (select count(*) from public.iad_lh_importaveis(a,c))<>1 then raise exception 'assigned seller';end if;
 res:=iad_lh_interno.reservar(a,tok,grp);if res->0->>'estado'<>'reservado' then raise exception 'reserve %',res;end if;
 execute 'reset role';execute 'set local role service_role';
 if public.iad_lh_baixa_resolver(u,c,array['fixture-1']) is not null then raise exception 'reserved not finished';end if;
 execute 'reset role';execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',g::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',g,'role','authenticated')::text,true);
 if public.iad_lh_distribuir(a,c,'fixture-1',u,v)->>'estado'<>'importacao_iniciada' then raise exception 'assignment race';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 res:=iad_lh_interno.concluir(a,tok,jsonb_build_array((grp->0)||jsonb_build_object('destino','excluido')));if res->0->>'estado'<>'concluido' then raise exception 'discard %',res;end if;
 execute 'reset role';execute 'set local role service_role';
 if public.iad_lh_baixa_resolver(u,c,array['fixture-1'])->>'chave' is distinct from 'fixture-corp' then raise exception 'ack denied';end if;
 if public.iad_lh_baixa_resolver(v,c,array['fixture-1']) is not null or public.iad_lh_baixa_resolver(u,d,array['fixture-1']) is not null or public.iad_lh_baixa_resolver(u,c,array['fixture-1','unknown']) is not null then raise exception 'ack scope';end if;
 res:=public.iad_lh_baixa_confirmar(u,c,array['fixture-1']);if (res->>'confirmados')::int<>1 then raise exception 'confirm';end if;
 execute 'reset role';execute 'set local role authenticated';
 if exists(select 1 from public.iad_lh_importaveis(a,c)) then raise exception 'acked reappears';end if;
 execute 'reset role';execute 'set local role service_role';
 perform public.iad_lh_registrar_entradas(g,c,'[{"id":"fixture-2","dados":{"full_name":"Teste prova"}}]');
 execute 'reset role';execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',g::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',g,'role','authenticated')::text,true);
 if public.iad_lh_distribuir(a,c,'fixture-2',null,u)->>'estado'<>'ok' then raise exception 'assign proof';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 key:=repeat('b',64);grp:=jsonb_build_array(jsonb_build_object('i',0,'key',key,'ids',jsonb_build_array('fixture-2')));
 res:=iad_lh_interno.reservar(a,tok,grp);if res->0->>'estado'<>'reservado' then raise exception 'reserve proof';end if;
 insert into public.contas(id,tenant_id,dono_id,nome) values('lh-a-'||a,a,u,'Conta prova');
 insert into public.contatos(id,tenant_id,dono_id,conta_id,nome) values('lh-c-'||a,a,u,'lh-a-'||a,'Contato prova');
 insert into public.oportunidades(id,tenant_id,dono_id,conta_id,titulo,notas) values('lh-o-'||a,a,u,'lh-a-'||a,'Oportunidade prova','Histórico preservado');
 grp:=jsonb_build_array((grp->0)||jsonb_build_object('destino','importado','conta','lh-a-'||a,'contato','lh-c-'||a,'op','lh-o-'||a,'tarefa',''));
 res:=iad_lh_interno.concluir(a,tok,grp);if res->0->>'estado'<>'sem_prova' then raise exception 'no proof accepted';end if;
 update public.oportunidades set eventos=jsonb_build_array(jsonb_build_object('tipo','sistema','contatoId','lh-c-'||a,'lhRecibo',jsonb_build_object('key',key,'ids',jsonb_build_array('fixture-2'),'conta','lh-a-'||a,'contato','lh-c-'||a,'op','lh-o-'||a,'tarefa','','tokenHash',encode(sha256(convert_to(tok::text,'UTF8')),'hex')))) where id='lh-o-'||a;
 res:=iad_lh_interno.concluir(a,tok,grp);if res->0->>'estado'<>'concluido' then raise exception 'real proof %',res;end if;
 execute 'reset role';execute 'set local role service_role';
 if public.iad_lh_baixa_resolver(u,c,array['fixture-2']) is null then raise exception 'ack after import denied';end if;
 res:=public.iad_lh_baixa_confirmar(u,c,array['fixture-2']);if (res->>'confirmados')::int<>1 then raise exception 'ack confirmation';end if;
 execute 'reset role';perform set_config('iad.import.result','{"manager_first":true,"assigned_only":true,"reservation_guard":true,"assignment_locked":true,"early_ack_denied":true,"wrong_connection_denied":true,"replay_confirmed":true,"id_collision_denied":true,"import_without_proof_denied":true,"import_proof_acknowledged":true}',true);
end $t$;
select current_setting('iad.import.result')::jsonb evidence;

do $finder$
declare a uuid:=gen_random_uuid();g uuid:=gen_random_uuid();u uuid:=gen_random_uuid();f uuid:=gen_random_uuid();f2 uuid:=gen_random_uuid();partner uuid;partner2 uuid;c uuid;c2 uuid;ind uuid;r jsonb;denied boolean;
begin
 insert into public.tenants(id,nome,ativo) values(a,'Finder carteira A',true);
 insert into public.convites(email,tenant_id,papel) values(g||'@example.test',a,'gestor'),(u||'@example.test',a,'usuario');
 insert into auth.users(id,email) values(g,g||'@example.test'),(u,u||'@example.test');
 insert into public.finders(tenant_id,tipo,nome,criado_por) values(a,'PJ','Parceiro A',g) returning id into partner;
 insert into public.finders(tenant_id,tipo,nome,criado_por) values(a,'PF','Parceiro B',g) returning id into partner2;
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);
 c:=(public.iad_conexao_salvar(null,a,'finder',partner,'lh','Finder A','{}','fixture-a',true)->>'id')::uuid;
 c2:=(public.iad_conexao_salvar(null,a,'finder',partner2,'lh','Finder B','{}','fixture-b',true)->>'id')::uuid;
 perform public.iad_reservar_finder(a,partner,f||'@example.test','Finder A');
 perform public.iad_reservar_finder(a,partner2,f2||'@example.test','Finder B');
 execute 'reset role';insert into auth.users(id,email,email_confirmed_at) values(f,f||'@example.test',now()),(f2,f2||'@example.test',now());
 execute 'set local role service_role';
 perform public.iad_lh_registrar_entradas(f,c,'[{"id":"finder-a","dados":{"full_name":"Teste A","history":"original"}}]');
 perform public.iad_lh_registrar_entradas(f2,c2,'[{"id":"finder-b","dados":{"full_name":"Teste B"}}]');
 if public.iad_lh_baixa_resolver(f,c,array['finder-a']) is not null then raise exception 'early ack';end if;
 execute 'reset role';execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);
 if public.iad_lh_distribuir(a,c,'finder-a',null,u)->>'estado'<>'carteira_finder' or exists(select 1 from public.iad_lh_importaveis(a,c)) then raise exception 'finder internal bypass';end if;
 if exists(select 1 from public.iad_finder_fila(a)) then raise exception 'implicit indication';end if;
 perform set_config('request.jwt.claim.sub',f::text,true);
 if (select count(*) from public.iad_finder_carteira_lh())<>1 or not exists(select 1 from public.iad_finder_carteira_lh('revisao') where dados->'dados'->>'history'='original') then raise exception 'direct own receipt';end if;
 if public.iad_finder_carteira_salvar(c2,'finder-b',0,'pipeline','','')->>'estado'<>'conflito_ou_inacessivel' then raise exception 'other finder write';end if;
 if public.iad_finder_carteira_salvar(c,'finder-a',0,'pipeline','Nota própria','Ligar amanhã')->>'estado'<>'ok' then raise exception 'review';end if;
 if public.iad_finder_carteira_salvar(c,'finder-a',0,'nutricao','','')->>'estado'<>'conflito_ou_inacessivel' then raise exception 'CAS';end if;
 if (select count(*) from public.iad_finder_carteira_lh('pipeline') where notas='Nota própria' and proximo='Ligar amanhã')<>1 then raise exception 'persist';end if;
 r:=public.iad_finder_carteira_encaminhar(c,'finder-a',1,'Teste','Empresa','Contato','','','Dossiê');ind:=(r->>'id')::uuid;
 if ind is null or public.iad_finder_carteira_encaminhar(c,'finder-a',1,'Teste','Empresa','Contato','','','Dossiê')->>'id'<>ind::text then raise exception 'forward replay';end if;
 if (select count(*) from public.iad_finder_carteira_lh('pipeline') where indicacao_id=ind)<>1 then raise exception 'own retained';end if;
 perform set_config('request.jwt.claim.sub',f2::text,true);
 if (select count(*) from public.iad_finder_carteira_lh())<>1 or exists(select 1 from public.iad_finder_carteira_lh() where entrega_id='finder-a') then raise exception 'finder cross read';end if;
 perform set_config('request.jwt.claim.sub',g::text,true);
 if (select count(*) from public.iad_finder_fila(a) where id=ind and finder_id=partner and notas like '%Dossiê%')<>1 then raise exception 'forward origin';end if;
 denied:=false;begin perform public.iad_finder_carteira_lh();exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'internal role wallet';end if;
 execute 'reset role';execute 'set local role service_role';
 if public.iad_lh_baixa_resolver(f,c,array['finder-a']) is null or public.iad_lh_baixa_resolver(f2,c,array['finder-a']) is not null then raise exception 'ack scope';end if;
 r:=public.iad_lh_baixa_confirmar(f,c,array['finder-a']);if (r->>'confirmados')::int<>1 then raise exception 'ack';end if;
 execute 'reset role';execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',f::text,true);
 if not exists(select 1 from public.iad_finder_carteira_lh() where baixado and entrega_id='finder-a') then raise exception 'ack removed wallet';end if;
 execute 'reset role';update iad_gestao_interno.finder_membros set ativo=false where usuario_id=f;
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',f::text,true);denied:=false;begin perform public.iad_finder_carteira_lh();exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'blocked token';end if;
 execute 'reset role';perform set_config('iad.finder.wallet','{"direct":true,"isolated":true,"cas":true,"notes":true,"voluntary":true,"replay":true,"origin":true,"early_ack_denied":true,"ack_preserves":true,"blocked_denied":true}',true);
end $finder$;
select current_setting('iad.finder.wallet')::jsonb finder_evidence;

rollback;
