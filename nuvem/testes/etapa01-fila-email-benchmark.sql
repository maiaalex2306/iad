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
do $bench$
declare j jsonb:=current_setting('iad.mail.fixture')::jsonb;a uuid:=(j->>'a')::uuid;b uuid:=(j->>'b')::uuid;u uuid:=(j->>'u')::uuid;x uuid:=(j->>'x')::uuid;k text:=j->>'k';e text:=j->>'e';n int;wrong_old int;wrong_new int;old_ms numeric;new_ms numeric;s timestamptz;
begin
 insert into public.emails(id,tenant_id,dono_id,caixa,de,direcao,enviada_em,estado)
 select k||'-bench-b-'||i,b,x,e,e,'saida',now()-interval '1 day'+i*interval '1 second','fila' from generate_series(1,500) i;
 insert into public.emails(id,tenant_id,dono_id,caixa,de,direcao,enviada_em,estado)
 select k||'-bench-a-'||i,a,u,e,e,'saida',now()+i*interval '1 second','fila' from generate_series(1,500) i;
 select count(*) filter(where z.tenant_id<>a or z.dono_id<>u) into wrong_old from (select tenant_id,dono_id from public.emails where estado='fila' and caixa=e order by enviada_em asc limit 20) z;
 select count(*),count(*) filter(where z.tenant_id<>a or z.dono_id<>u) into n,wrong_new from (select tenant_id,dono_id from public.emails where estado='fila' and caixa=e and tenant_id=a and dono_id=u order by enviada_em asc limit 20) z;
 if n<>20 or wrong_old<>20 or wrong_new<>0 then raise exception 'routing evidence mismatch: % % %',n,wrong_old,wrong_new;end if;
 s:=clock_timestamp();for i in 1..100 loop perform id from public.emails where estado='fila' and caixa=e order by enviada_em asc limit 20;end loop;old_ms:=round(extract(epoch from clock_timestamp()-s)*1000,3);
 s:=clock_timestamp();for i in 1..100 loop perform id from public.emails where estado='fila' and caixa=e and tenant_id=a and dono_id=u order by enviada_em asc limit 20;end loop;new_ms:=round(extract(epoch from clock_timestamp()-s)*1000,3);
 perform set_config('iad.email.bench',jsonb_build_object('synthetic_queue',1000,'old_wrong_first_batch',wrong_old,'new_wrong_first_batch',wrong_new,'new_valid_first_batch',n,'queries',100,'old_ms',old_ms,'new_ms',new_ms)::text,true);
end $bench$;
select current_setting('iad.email.bench')::jsonb evidence;
rollback;
