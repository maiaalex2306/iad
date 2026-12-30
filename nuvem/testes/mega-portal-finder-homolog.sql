begin;
\ir ../sql/etapa02-cadastro-finders.sql
\ir ../sql/mega-gestao-carteiras.sql
\ir ../sql/mega-portal-finder.sql
do $t$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();g uuid:=gen_random_uuid();h uuid:=gen_random_uuid();u uuid:=gen_random_uuid();v uuid:=gen_random_uuid();f1 uuid;f2 uuid;req uuid:=gen_random_uuid();op text;k text:=gen_random_uuid()::text;r jsonb;denied boolean;
begin
 insert into public.tenants(id,nome,ativo) values(a,'MEGA portal A',true),(b,'MEGA portal B',true);
 insert into public.convites(email,tenant_id,papel) values(g||'@example.test',a,'gestor'),(h||'@example.test',b,'gestor');
 insert into auth.users(id,email) values(g,g||'@example.test'),(h,h||'@example.test');
 insert into public.finders(tenant_id,tipo,nome,criado_por) values(a,'PJ','Parceiro A',g) returning id into f1;
 insert into public.finders(tenant_id,tipo,nome,criado_por) values(b,'PF','Parceiro B',h) returning id into f2;
 insert into public.contas(id,tenant_id,dono_id,nome) values(k,a,g,'Conta A');
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',g,'role','authenticated')::text,true);
 r:=public.iad_reservar_finder(a,f1,u||'@example.test','Rep A');if r->>'estado'<>'ok' then raise exception 'reserve %',r;end if;
 denied:=false;begin perform public.iad_reservar_finder(a,f2,v||'@example.test','wrong');exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'cross partner';end if;
 r:=public.iad_reservar_finder(a,f1,g||'@example.test','manager');if r->>'estado'<>'email_em_uso' then raise exception 'internal identity collision';end if;
 perform set_config('request.jwt.claim.sub',h::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',h,'role','authenticated')::text,true);
 r:=public.iad_reservar_finder(b,f2,v||'@example.test','Rep B');if r->>'estado'<>'ok' then raise exception 'reserve B';end if;
 execute 'reset role';insert into auth.users(id,email,email_confirmed_at) values(u,u||'@example.test',null),(v,v||'@example.test',now());
 if not exists(select 1 from public.perfis where id=u and papel='finder' and not ativo and tenant_id is null) then raise exception 'legacy isolation';end if;
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',u::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 denied:=false;begin perform public.iad_finder_portal();exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'unconfirmed identity';end if;
 execute 'reset role';update auth.users set email_confirmed_at=now() where id=u;execute 'set local role authenticated';
 if public.meu_tenant() is not null or public.sou_gestor() or public.sou_admin() or exists(select 1 from public.contas where id=k) then raise exception 'legacy access';end if;
 r:=public.iad_finder_enviar(req,'Negócio A','Empresa A','Contato','a@example.test','123','Histórico',100);if r->>'estado'<>'ok' then raise exception 'submit';end if;
 perform public.iad_finder_enviar(req,'Negócio A','Empresa A','Contato','a@example.test','123','Histórico',100);
 if jsonb_array_length(public.iad_finder_portal()->'entradas')<>1 then raise exception 'idempotent submit';end if;
 perform set_config('request.jwt.claim.sub',v::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',v,'role','authenticated')::text,true);
 if jsonb_array_length(public.iad_finder_portal()->'entradas')<>0 then raise exception 'cross portal';end if;
 denied:=false;begin perform public.iad_finder_enviar(req,'Negócio A','Empresa A','Contato','a@example.test','123','Histórico',100);exception when unique_violation then denied:=true;end;if not denied then raise exception 'cross replay';end if;
 perform set_config('request.jwt.claim.sub',g::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',g,'role','authenticated')::text,true);
 if (select count(*) from public.iad_finder_fila(a))<>1 or (select count(*) from public.iad_finder_fila(b))<>0 then raise exception 'manager queue';end if;
 r:=public.iad_finder_aceitar(a,req,k,g);if r->>'estado'<>'ok' then raise exception 'accept %',r;end if;op:=r->>'oportunidade_id';
 r:=public.iad_finder_aceitar(a,req,k,g);if r->>'oportunidade_id'<>op then raise exception 'accept duplicate';end if;
 if not exists(select 1 from public.finder_origens where oportunidade_id=op and finder_id=f1) or not exists(select 1 from public.oportunidades where id=op and dono_id=g and notas like '%Histórico%') then raise exception 'actual opportunity';end if;
 if (public.iad_finder_bloquear(a,u,false)->>'estado')<>'ok' then raise exception 'block';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 denied:=false;begin perform public.iad_finder_portal();exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'blocked access';end if;
 execute 'reset role';perform set_config('iad.portal.evidence','{"invitation_scope":true,"verified_email":true,"legacy_isolation":true,"own_portal":true,"submission_idempotent":true,"manager_queue":true,"accept_creates_opportunity":true,"origin_preserved":true,"block_access":true}',true);
end $t$;
select current_setting('iad.portal.evidence')::jsonb evidence;
rollback;
