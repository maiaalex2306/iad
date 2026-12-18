begin;
\ir ../sql/etapa02-cadastro-finders.sql
\ir ../sql/mega-gestao-carteiras.sql
\ir ../sql/mega-distribuicao-vinculos.sql
do $t$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();g uuid:=gen_random_uuid();u uuid:=gen_random_uuid();v uuid:=gen_random_uuid();w uuid:=gen_random_uuid();k text:=gen_random_uuid()::text;r jsonb;
begin
 insert into public.tenants(id,nome,ativo) values(a,'Distribuição A',true),(b,'Distribuição B',true);
 insert into public.convites(email,tenant_id,papel) values(g||'@example.test',a,'gestor'),(u||'@example.test',a,'usuario'),(v||'@example.test',a,'usuario'),(w||'@example.test',b,'usuario');
 insert into auth.users(id,email) values(g,g||'@example.test'),(u,u||'@example.test'),(v,v||'@example.test'),(w,w||'@example.test');
 insert into public.contas(id,tenant_id,dono_id,nome) values(k||'c',a,null,'Conta compartilhada');
 insert into public.contatos(id,tenant_id,dono_id,conta_id,nome) values(k||'p',a,u,k||'c','Privado'),(k||'s',a,null,k||'c','Compartilhado');
 insert into public.oportunidades(id,tenant_id,dono_id,conta_id,titulo,stakeholders) values(k||'o',a,u,k||'c','Oportunidade',jsonb_build_array(k||'p'));
 insert into public.tarefas(id,tenant_id,dono_id,oportunidade_id,contato_id,titulo,status) values
 (k||'1',a,u,k||'o',k||'s','Aberta antiga','aberta'),(k||'2',a,u,k||'o',k||'s','Concluída','concluida'),(k||'3',a,g,k||'o',k||'s','Outro responsável','aberta'),(k||'4',a,u,k||'o',k||'p','Contato privado','aberta');
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',g,'role','authenticated')::text,true);
 r:=public.iad_distribuir_oportunidade_com_tarefas(a,k||'o',0,v,true);if r->>'estado'<>'contato_sem_acesso' then raise exception 'private contact %',r;end if;
 execute 'reset role';update public.oportunidades set stakeholders=jsonb_build_array(k||'s') where id=k||'o';execute 'set local role authenticated';
 r:=public.iad_distribuir_oportunidade_com_tarefas(a,k||'o',1,v,true);if r->>'estado'<>'tarefa_contato_sem_acesso' then raise exception 'private task contact %',r;end if;
 execute 'reset role';update public.tarefas set contato_id=k||'s' where id=k||'4';execute 'set local role authenticated';
 r:=public.iad_distribuir_oportunidade_com_tarefas(a,k||'o',1,v,true);if r->>'estado'<>'ok' or (r->>'tarefas_movidas')::int<>2 then raise exception 'move %',r;end if;
 if (select count(*) from public.tarefas where id in(k||'1',k||'4') and dono_id=v)<>2 or not exists(select 1 from public.tarefas where id=k||'2' and dono_id=u) or not exists(select 1 from public.tarefas where id=k||'3' and dono_id=g) then raise exception 'task ownership';end if;
 if not exists(select 1 from public.contatos where id=k||'p' and dono_id=u) or not exists(select 1 from public.contas where id=k||'c' and dono_id is null) then raise exception 'account/contact modified';end if;
 r:=public.iad_distribuir_oportunidade_com_tarefas(a,k||'o',1,u,true);if r->>'estado'<>'conflito_ou_inacessivel' then raise exception 'stale CAS';end if;
 execute 'reset role';perform set_config('iad.distribuicao.result','{"private_stakeholder_blocked":true,"private_task_contact_blocked":true,"atomic_move":true,"completed_and_other_owner_preserved":true,"accounts_contacts_preserved":true,"cas":true}',true);
end $t$;
select current_setting('iad.distribuicao.result')::jsonb evidence;rollback;
