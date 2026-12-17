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
select current_setting('iad.import.result')::jsonb evidence;rollback;
