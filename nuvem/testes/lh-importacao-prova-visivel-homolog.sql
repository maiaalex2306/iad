begin;
do $test$
declare t uuid:=gen_random_uuid();u1 uuid:=gen_random_uuid();u2 uuid:=gen_random_uuid();tok1 uuid:=gen_random_uuid();tok2 uuid:=gen_random_uuid();k text:=repeat('b',64);g jsonb;g2 jsonb;r jsonb;cid text:='lh-ct-'||t::text;aid text:='lh-ac-'||t::text;oid text:='lh-op-'||t::text;tid text:='lh-task-'||t::text;
begin
 insert into public.tenants(id,nome,ativo) values(t,'LH TESTE PROVA',true);
 insert into public.convites(email,tenant_id,papel) values(u1::text||'@example.test',t,'usuario'),(u2::text||'@example.test',t,'usuario');
 insert into auth.users(id,email) values(u1,u1::text||'@example.test'),(u2,u2::text||'@example.test');
 insert into public.contas(id,tenant_id,dono_id,nome) values(aid,t,u1,'Empresa Teste');
 insert into public.contatos(id,tenant_id,dono_id,conta_id,nome) values(cid,t,u1,aid,'Contato Teste');
 insert into public.oportunidades(id,tenant_id,dono_id,conta_id,titulo) values(oid,t,u1,aid,'Oportunidade Teste');
 insert into public.tarefas(id,tenant_id,dono_id,oportunidade_id,contato_id,titulo) values(tid,t,u1,oid,cid,'Tarefa Teste');
 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',u2::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u2,'role','authenticated')::text,true);
 g:=jsonb_build_array(jsonb_build_object('i',0,'key',repeat('c',64),'ids',jsonb_build_array('lh-prova-terceiro')));
 r:=public.iad_lh_reservar(t,tok2,g);if r->0->>'estado'<>'reservado' then raise exception 'reserva independente: %',r;end if;
 r:=public.iad_lh_concluir(t,tok2,jsonb_build_array((g->0)||jsonb_build_object('destino','importado','conta',aid,'contato',cid,'op',oid,'tarefa',tid)));if r->0->>'estado'<>'sem_prova' then raise exception 'prova de outro vendedor: %',r;end if;
 perform set_config('request.jwt.claim.sub',u1::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u1,'role','authenticated')::text,true);
 g:=jsonb_build_array(jsonb_build_object('i',0,'key',k,'ids',jsonb_build_array('lh-prova-a')));
 r:=public.iad_lh_reservar(t,tok1,g);if r->0->>'estado'<>'reservado' then raise exception 'reserva legítima: %',r;end if;
 r:=public.iad_lh_concluir(t,tok1,jsonb_build_array((g->0)||jsonb_build_object('destino','importado','conta',aid,'contato',cid,'op',oid,'tarefa','inexistente')));if r->0->>'estado'<>'sem_prova' then raise exception 'tarefa falsa: %',r;end if;
 r:=public.iad_lh_concluir(t,tok1,jsonb_build_array((g->0)||jsonb_build_object('destino','importado','conta',aid,'contato',cid,'op',oid,'tarefa',tid)));if r->0->>'estado'<>'sem_prova' then raise exception 'existência não é prova da entrega: %',r;end if;
 update public.oportunidades set eventos=coalesce(eventos,'[]'::jsonb)||jsonb_build_array(jsonb_build_object('tipo','sistema','contatoId',cid,'lhRecibo',jsonb_build_object('key',k,'ids',jsonb_build_array('lh-prova-a'),'conta',aid,'contato',cid,'op',oid,'tarefa',tid,'tokenHash',encode(sha256(convert_to(tok1::text,'UTF8')),'hex')))) where id=oid;
 r:=public.iad_lh_concluir(t,tok1,jsonb_build_array((g->0)||jsonb_build_object('destino','importado','conta',aid,'contato',cid,'op',oid,'tarefa',tid)));if r->0->>'estado'<>'concluido' then raise exception 'prova válida: %',r;end if;
 g2:=jsonb_build_array(jsonb_build_object('i',0,'key',k,'ids',jsonb_build_array('lh-prova-b')));
 perform set_config('request.jwt.claim.sub',u2::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u2,'role','authenticated')::text,true);
 r:=public.iad_lh_reservar(t,tok2,g2);if r->0->>'estado'<>'revisar' or r->0->'refs'<>'null'::jsonb then raise exception 'referência indevida: %',r;end if;
 perform set_config('request.jwt.claim.sub',u1::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u1,'role','authenticated')::text,true);
 r:=public.iad_lh_reservar(t,tok1,g2);if r->0->>'estado'<>'reservado' or r->0->'refs'->>'op'<>oid then raise exception 'reconciliação válida: %',r;end if;
 -- Gravação concluída, navegador perdido antes da baixa. Outro usuário não
 -- recebe dados da carteira, apenas confirmação de que a entrega foi salva.
 update public.oportunidades set eventos=coalesce(eventos,'[]'::jsonb)||jsonb_build_array(jsonb_build_object('tipo','sistema','contatoId',cid,'lhRecibo',jsonb_build_object('key',k,'ids',jsonb_build_array('lh-prova-b'),'conta',aid,'contato',cid,'op',oid,'tarefa',tid,'tokenHash',encode(sha256(convert_to(tok1::text,'UTF8')),'hex')))) where id=oid;
 perform set_config('request.jwt.claim.sub',u2::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u2,'role','authenticated')::text,true);
 r:=public.iad_lh_reservar(t,tok2,g2);if r->0->>'estado'<>'concluido' or r->0->'refs'<>'null'::jsonb then raise exception 'recuperação sem nova importação: %',r;end if;
 execute 'reset role';
end $test$;
select '9 assertions passed; synthetic data rolled back' resultado;
rollback;