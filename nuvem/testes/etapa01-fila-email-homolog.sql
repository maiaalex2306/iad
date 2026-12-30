begin;
do $t$ declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();u uuid:=gen_random_uuid();v uuid:=gen_random_uuid();x uuid:=gen_random_uuid();ad uuid:=gen_random_uuid();k text:=gen_random_uuid()::text;e text;
begin
 e:=k||'@example.test';
 insert into public.tenants(id,nome,ativo) values(a,'E01 MAIL A',true),(b,'E01 MAIL B',true);
 insert into public.convites(email,tenant_id,papel) values(u||'@example.test',a,'usuario'),(v||'@example.test',a,'gestor'),(x||'@example.test',b,'usuario'),(ad||'@example.test',a,'admin');
 insert into auth.users(id,email) values(u,u||'@example.test'),(v,v||'@example.test'),(x,x||'@example.test'),(ad,ad||'@example.test');
 insert into public.caixas_email(tenant_id,dono_id,endereco) values(a,u,e),(a,v,e),(b,x,e),(a,v,'v-'||e);
 perform set_config('iad.mail.fixture',jsonb_build_object('a',a,'b',b,'u',u,'v',v,'x',x,'ad',ad,'k',k,'e',e)::text,true);
end $t$;
\ir ../sql/etapa01-fila-email.sql
do $t$ declare j jsonb:=current_setting('iad.mail.fixture')::jsonb;a uuid:=(j->>'a')::uuid;b uuid:=(j->>'b')::uuid;u uuid:=(j->>'u')::uuid;v uuid:=(j->>'v')::uuid;x uuid:=(j->>'x')::uuid;ad uuid:=(j->>'ad')::uuid;k text:=j->>'k';e text:=j->>'e';cmd text;denied boolean;n int;ms numeric;s timestamptz;
begin
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',u::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 insert into public.emails(id,tenant_id,caixa,de,direcao,enviada_em,estado) values(k||'-legacy',a,e,e,'saida',now(),'fila');
 if not exists(select 1 from public.emails where id=k||'-legacy' and dono_id=u) then raise exception 'legacy owner';end if;
 foreach cmd in array array[
 format('insert into public.emails(id,tenant_id,dono_id,caixa,de,direcao,enviada_em,estado) values(%L,%L,%L,%L,%L,%L,now(),%L)',k||'-forged',a,v,e,e,'saida','fila'),
 format('insert into public.emails(id,tenant_id,caixa,de,direcao,enviada_em,estado) values(%L,%L,%L,%L,%L,now(),%L)',k||'-otherbox',a,'v-'||e,'v-'||e,'saida','fila'),
 format('insert into public.emails(id,tenant_id,caixa,de,direcao,enviada_em,estado) values(%L,%L,%L,%L,%L,now(),%L)',k||'-othercompany',b,e,e,'saida','fila'),
 format('insert into public.emails(id,tenant_id,caixa,de,direcao,enviada_em,estado) values(%L,%L,%L,%L,%L,now(),%L)',k||'-otherfrom',a,e,'v-'||e,'saida','fila')
 ] loop denied:=false;begin execute cmd;exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'forged queue accepted';end if;end loop;
 perform set_config('request.jwt.claim.sub',v::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',v,'role','authenticated')::text,true);
 update public.emails set corpo='unauthorized' where id=k||'-legacy';get diagnostics n=row_count;if n<>0 then raise exception 'peer update';end if;
 delete from public.emails where id=k||'-legacy';get diagnostics n=row_count;if n<>0 then raise exception 'peer delete';end if;
 perform set_config('request.jwt.claim.sub',ad::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',ad,'role','authenticated')::text,true);
 denied:=false;begin insert into public.emails(id,tenant_id,caixa,de,direcao,enviada_em,estado) values(k||'-ambiguous',a,e,e,'saida',now(),'fila');exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'ambiguous admin';end if;
 insert into public.emails(id,tenant_id,dono_id,caixa,de,direcao,enviada_em,estado) values(k||'-admin',a,v,e,e,'saida',now(),'fila');
 if not exists(select 1 from public.emails where id=k||'-admin' and dono_id=v) then raise exception 'admin explicit owner';end if;
 execute 'reset role';perform set_config('request.jwt.claim.sub','',true);perform set_config('request.jwt.claims','{}',true);
 update public.emails set estado='enviada' where id=k||'-legacy';
 if not exists(select 1 from public.emails where id=k||'-legacy' and estado='enviada') then raise exception 'worker transition';end if;
 perform set_config('iad.mail.result','{"legacy_owner":true,"forged_requests_denied":4,"peer_update_delete_denied":true,"ambiguous_admin_denied":true,"explicit_admin_allowed":true,"worker_transition_allowed":true}',true);
end $t$;
select current_setting('iad.mail.result')::jsonb evidence;
rollback;
