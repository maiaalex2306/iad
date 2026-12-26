begin;
\ir ../sql/mega-lh-onboarding-gestor.sql
do $test$
declare a uuid:=gen_random_uuid();g uuid:=gen_random_uuid();u uuid:=gen_random_uuid();g2 uuid:=gen_random_uuid();c uuid;sid uuid;corp uuid;z jsonb;denied boolean;
begin
 insert into public.tenants(id,nome,ativo) values(a,'Fixture onboarding LH',true);
 select id into corp from iad_gestao_interno.conexoes where tenant_id=a and escopo='empresa' and canal='lh';
 if corp is null then raise exception 'corporate';end if;
 insert into public.convites(email,tenant_id,papel) values(g||'@example.test',a,'gestor'),(u||'@example.test',a,'usuario'),(g2||'@example.test',a,'gestor');
 insert into auth.users(id,email) values(g,g||'@example.test'),(u,u||'@example.test'),(g2,g2||'@example.test');
 if (select count(*) from iad_gestao_interno.conexoes where tenant_id=a and canal='lh')<>1 then raise exception 'only shared corporate';end if;
 update public.perfis set ativo=false where id=g;update public.perfis set ativo=true where id=g;
 if (select count(*) from iad_gestao_interno.conexoes where tenant_id=a and canal='lh')<>1 then raise exception 'reactivation generated extra';end if;
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);
 z:=public.iad_lh_webhook(a,corp);if z->>'estado' is distinct from 'ok' or z->>'url' not like '%&c='||corp||'&k=iad1_w_%' then raise exception 'webhook';end if;
 z:=public.iad_conexao_salvar(null,a,'usuario',g,'lh','LH próprio','{}',null,true);c:=(z->>'id')::uuid;if z->>'tem_segredo'<>'true' then raise exception 'opt in';end if;
 denied:=false;begin perform public.iad_conexao_salvar(null,a,'usuario',g,'lh','Duplicado','{}',null,true);exception when unique_violation then denied:=true;end;if not denied then raise exception 'duplicate owner';end if;
 denied:=false;begin perform public.iad_conexao_salvar(null,a,'empresa',null,'lh','Duplicado','{}',null,true);exception when unique_violation then denied:=true;end;if not denied then raise exception 'duplicate corporate';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);
 denied:=false;begin perform public.iad_lh_webhook(a,c);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'seller access';end if;
 execute 'reset role';
 select segredo_id into sid from iad_gestao_interno.conexoes where id=c;
 update public.perfis set ativo=false where id=g;update public.perfis set ativo=true where id=g;
 if (select count(*) from iad_gestao_interno.conexoes where tenant_id=a and canal='lh')<>2 or not exists(select 1 from iad_gestao_interno.conexoes where id=c and segredo_id=sid) then raise exception 'duplicate or rotation';end if;
 perform set_config('iad.onboard.evidence','{"corporate":true,"manager_opt_in":true,"no_extra_manager":true,"duplicate_denied":true,"reactivation_preserves":true,"webhook_available":true,"unauthorized_denied":true}',true);
end $test$;
select current_setting('iad.onboard.evidence')::jsonb as evidence;
rollback;
