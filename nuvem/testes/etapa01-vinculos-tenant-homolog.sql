begin;
do $t$ declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();m uuid:=gen_random_uuid();u uuid:=gen_random_uuid();v uuid:=gen_random_uuid();ad uuid:=gen_random_uuid(); k text:=gen_random_uuid()::text;
begin
 insert into public.tenants(id,nome,ativo) values(a,'E01 guard fixture A',true),(b,'E01 guard fixture B',true);
 insert into public.convites(email,tenant_id,papel) values(m||'@example.test',a,'gestor'),(u||'@example.test',a,'usuario'),(v||'@example.test',b,'usuario'),(ad||'@example.test',b,'admin');
 insert into auth.users(id,email) values(m,m||'@example.test'),(u,u||'@example.test'),(v,v||'@example.test'),(ad,ad||'@example.test');
 insert into public.contas(id,tenant_id,dono_id,nome) values(k||'a',a,u,'A'),(k||'b',b,v,'B');
 insert into public.contatos(id,tenant_id,dono_id,conta_id,nome) values(k||'ca',a,u,k||'a','A'),(k||'cb',b,v,k||'b','B');
 insert into public.oportunidades(id,tenant_id,dono_id,conta_id,titulo) values(k||'oa',a,u,k||'a','A'),(k||'ob',b,v,k||'b','B');
 insert into public.tarefas(id,tenant_id,dono_id,oportunidade_id,contato_id,titulo) values(k||'ta',a,u,k||'oa',k||'ca','A');
 perform set_config('iad.guard.fixture',jsonb_build_object('a',a,'b',b,'m',m,'u',u,'v',v,'ad',ad,'k',k)::text,true);
end $t$;
do $t$ declare f jsonb:=current_setting('iad.guard.fixture')::jsonb; a uuid:=(f->>'a')::uuid; m uuid:=(f->>'m')::uuid;k text:=f->>'k';s timestamptz;ms numeric;
begin
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',m::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',m,'role','authenticated')::text,true);
 s:=clock_timestamp();
 insert into public.contas(id,tenant_id,dono_id,nome) select k||'-before-'||i,a,m,'bench' from generate_series(1,500) i;
 ms:=round(extract(epoch from clock_timestamp()-s)*1000,2);
 execute 'reset role';perform set_config('iad.guard.before',ms::text,true);
end $t$;
\ir ../sql/etapa01-vinculos-tenant.sql
do $t$
declare f jsonb:=current_setting('iad.guard.fixture')::jsonb;a uuid:=(f->>'a')::uuid;b uuid:=(f->>'b')::uuid;m uuid:=(f->>'m')::uuid;u uuid:=(f->>'u')::uuid;v uuid:=(f->>'v')::uuid;ad uuid:=(f->>'ad')::uuid;k text:=f->>'k';cmd text;n int:=0;denied boolean;affected int;
begin
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',m::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',m,'role','authenticated')::text,true);
 foreach cmd in array array[
 format('insert into public.contas(id,tenant_id,dono_id,nome) values(%L,%L,%L,%L)',k||'-badowner',a,v,'bad'),
 format('update public.contas set dono_id=%L where id=%L',v,k||'a'),
 format('update public.contatos set dono_id=%L where id=%L',v,k||'ca'),
 format('update public.oportunidades set dono_id=%L where id=%L',v,k||'oa'),
 format('update public.tarefas set dono_id=%L where id=%L',v,k||'ta'),
 format('insert into public.contatos(id,tenant_id,dono_id,conta_id,nome) values(%L,%L,%L,%L,%L)',k||'-badref',a,m,k||'b','bad'),
 format('update public.contatos set conta_id=%L where id=%L',k||'b',k||'ca'),
 format('update public.oportunidades set conta_id=%L where id=%L',k||'b',k||'oa'),
 format('update public.tarefas set oportunidade_id=%L where id=%L',k||'ob',k||'ta'),
 format('update public.tarefas set contato_id=%L where id=%L',k||'cb',k||'ta')
 ] loop
 denied:=false;begin execute cmd;exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'cross tenant operation unexpectedly allowed: %',n;end if;n:=n+1;
 end loop;
 update public.contas set dono_id=m where id=k||'a';get diagnostics affected=row_count;if affected<>1 then raise exception 'valid transfer';end if;
 update public.contas set nome='valid edit' where id=k||'a';get diagnostics affected=row_count;if affected<>1 then raise exception 'valid edit';end if;
 insert into public.contas(id,tenant_id,dono_id,nome) values(k||'-shared',a,null,'shared'),(k||'-admin',a,ad,'global admin');
 insert into public.contatos(id,tenant_id,dono_id,conta_id,nome) values(k||'-pending',a,m,k||'-not-yet-synced','pending');
 insert into public.contas(id,tenant_id,dono_id,nome) values(k||'-not-yet-synced',a,m,'parent arrives later');
 execute 'reset role';
 perform set_config('iad.guard.test',jsonb_build_object('denied',n,'valid_transfer',true,'valid_edit',true,'shared_and_admin_preserved',true,'offline_parent_arrives_later',true)::text,true);
end $t$;
do $t$ declare f jsonb:=current_setting('iad.guard.fixture')::jsonb; a uuid:=(f->>'a')::uuid; m uuid:=(f->>'m')::uuid;k text:=f->>'k';s timestamptz;ms numeric;
begin
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',m::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',m,'role','authenticated')::text,true);
 s:=clock_timestamp();
 insert into public.contas(id,tenant_id,dono_id,nome) select k||'-after-'||i,a,m,'bench' from generate_series(1,500) i;
 ms:=round(extract(epoch from clock_timestamp()-s)*1000,2);
 execute 'reset role';perform set_config('iad.guard.after',ms::text,true);
end $t$;
select current_setting('iad.guard.test')::jsonb evidence,current_setting('iad.guard.before')::numeric before_ms,current_setting('iad.guard.after')::numeric after_ms;
rollback;
