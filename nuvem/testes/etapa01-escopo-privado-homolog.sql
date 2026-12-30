-- Somente ambiente de homologação. Transação revertida por completo.
begin;
do $test$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();u uuid:=gen_random_uuid();v uuid:=gen_random_uuid();adm uuid:=gen_random_uuid();
begin
 insert into public.tenants(id,nome,ativo) values(a,'ETAPA01 synthetic A',true),(b,'ETAPA01 synthetic B',true);
 insert into public.convites(email,tenant_id,papel) values(u||'@example.test',a,'usuario'),(v||'@example.test',a,'usuario'),(adm||'@example.test',a,'admin');
 insert into auth.users(id,email) values(u,u||'@example.test'),(v,v||'@example.test'),(adm,adm||'@example.test');
 insert into public.notas(id,tenant_id,dono_id,texto) values('e01-a-'||u,a,u,'fixture'),('e01-b-'||u,b,u,'fixture'),('e01-v-'||u,a,v,'fixture'),('e01-adm-'||u,b,adm,'fixture');
 insert into public.caixas_email(tenant_id,dono_id,endereco) values(a,u,'a-'||u||'@example.test'),(b,u,'b-'||u||'@example.test'),(a,v,'v-'||u||'@example.test');
 insert into public.iad_cas_receipts(usuario_id,tenant_id,operation_id,request_hash,record_id,revisao_atual) values(u,a,'e01-a-'||u,repeat('a',64),'fixture',1),(u,b,'e01-b-'||u,repeat('b',64),'fixture',1),(v,a,'e01-v-'||u,repeat('c',64),'fixture',1),(adm,b,'e01-adm-'||u,repeat('d',64),'fixture',1);
 perform set_config('iad.e01.fixture',jsonb_build_object('a',a,'b',b,'u',u,'v',v,'adm',adm)::text,true);
end $test$;
\ir ../sql/etapa01-escopo-privado.sql
do $test$
declare f jsonb:=current_setting('iad.e01.fixture')::jsonb; a uuid:=(f->>'a')::uuid;b uuid:=(f->>'b')::uuid;u uuid:=(f->>'u')::uuid;v uuid:=(f->>'v')::uuid;adm uuid:=(f->>'adm')::uuid;n int;c int;r int;denied boolean;
begin
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',u::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 select count(*) into n from public.notas where dono_id in(u,v,adm);
 select count(*) into c from public.caixas_email where dono_id in(u,v,adm);
 select count(*) into r from public.iad_cas_receipts where usuario_id in(u,v,adm);
 if (n,c,r) is distinct from (1,1,1) then raise exception 'Owner visibility failed: %,%,%',n,c,r;end if;
 if exists(select 1 from public.notas where dono_id=u and tenant_id=b) or exists(select 1 from public.caixas_email where dono_id=u and tenant_id=b) or exists(select 1 from public.iad_cas_receipts where usuario_id=u and tenant_id=b) then raise exception 'cross tenant read';end if;
 denied:=false;begin insert into public.notas(id,tenant_id,dono_id) values('e01-forged-'||u,b,u);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'note insert cross tenant';end if;
 denied:=false;begin update public.caixas_email set tenant_id=b where dono_id=u and tenant_id=a;exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'box reassignment cross tenant';end if;
 update public.notas set texto='valid edit' where dono_id=u and tenant_id=a;get diagnostics n=row_count;if n<>1 then raise exception 'valid note update';end if;
 update public.caixas_email set nome_exibicao='valid edit' where dono_id=u and tenant_id=a;get diagnostics n=row_count;if n<>1 then raise exception 'valid box update';end if;
 execute 'reset role';update public.perfis set ativo=false where id=u;
 execute 'set local role authenticated';
 if exists(select 1 from public.notas where dono_id=u) or exists(select 1 from public.caixas_email where dono_id=u) or exists(select 1 from public.iad_cas_receipts where usuario_id=u) then raise exception 'inactive user read';end if;
 execute 'reset role';update public.perfis set ativo=true,tenant_id=b where id=u;
 execute 'set local role authenticated';
 if exists(select 1 from public.notas where dono_id=u and tenant_id=a) or exists(select 1 from public.caixas_email where dono_id=u and tenant_id=a) or exists(select 1 from public.iad_cas_receipts where usuario_id=u and tenant_id=a) then raise exception 'old tenant read';end if;
 if not exists(select 1 from public.notas where dono_id=u and tenant_id=b) or not exists(select 1 from public.caixas_email where dono_id=u and tenant_id=b) or not exists(select 1 from public.iad_cas_receipts where usuario_id=u and tenant_id=b) then raise exception 'new tenant legitimate read';end if;
 execute 'reset role';update public.tenants set ativo=false where id=b;execute 'set local role authenticated';
 if exists(select 1 from public.notas where dono_id=u) or exists(select 1 from public.caixas_email where dono_id=u) or exists(select 1 from public.iad_cas_receipts where usuario_id=u) then raise exception 'inactive tenant read';end if;
 perform set_config('request.jwt.claim.sub',adm::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',adm,'role','authenticated')::text,true);
 select count(*) into n from public.notas where dono_id in(u,v,adm);select count(*) into c from public.caixas_email where dono_id in(u,v,adm);select count(*) into r from public.iad_cas_receipts where usuario_id in(u,v,adm);
 if (n,c,r) is distinct from (1,3,1) then raise exception 'admin legacy behavior lost: %,%,%',n,c,r;end if;
 execute 'reset role';perform set_config('iad.e01.after','{"cross_tenant_read":0,"forged_note_insert_denied":true,"box_reassignment_denied":true,"legitimate_updates":true,"inactive_user_denied":true,"old_tenant_denied":true,"new_tenant_allowed":true,"inactive_tenant_denied":true,"admin_behavior_preserved":true}',true);
end $test$;
select current_setting('iad.e01.after')::jsonb as evidence;
rollback;
