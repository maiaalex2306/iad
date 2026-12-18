begin;
\ir ../sql/mega-lh-onboarding-gestor.sql
do $test$
declare a uuid:=gen_random_uuid();g uuid:=gen_random_uuid();u uuid:=gen_random_uuid();g2 uuid:=gen_random_uuid();c uuid;d uuid;sid uuid;corp uuid;z jsonb;denied boolean;
begin
 insert into public.tenants(id,nome,ativo) values(a,'Fixture onboarding LH',true);
 select id into corp from iad_gestao_interno.conexoes where tenant_id=a and escopo='empresa' and canal='lh';
 if corp is null then raise exception 'corporate';end if;
 insert into public.convites(email,tenant_id,papel) values(g||'@example.test',a,'gestor'),(u||'@example.test',a,'usuario'),(g2||'@example.test',a,'gestor');
 insert into auth.users(id,email) values(g,g||'@example.test'),(u,u||'@example.test'),(g2,g2||'@example.test');
 select id,segredo_id into c,sid from iad_gestao_interno.conexoes where tenant_id=a and responsavel=g and escopo='usuario' and canal='lh';
 select id into d from iad_gestao_interno.conexoes where tenant_id=a and responsavel=g2 and escopo='usuario' and canal='lh';
 if c is null or d is null or c=d or sid is null or not exists(select 1 from iad_gestao_interno.conexoes where id=c and lh_escrita_id is not null) then raise exception 'manager generation';end if;
 if exists(select 1 from iad_gestao_interno.conexoes where tenant_id=a and responsavel=u) then raise exception 'seller only on demand';end if;
 update public.perfis set ativo=false where id=g;update public.perfis set ativo=true where id=g;
 if (select count(*) from iad_gestao_interno.conexoes where tenant_id=a and responsavel=g and canal='lh')<>1 or not exists(select 1 from iad_gestao_interno.conexoes where id=c and segredo_id=sid) then raise exception 'duplicate or rotation';end if;
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);
 z:=public.iad_lh_webhook(a,c);if z->>'estado' is distinct from 'ok' or z->>'url' not like '%&c='||c||'&k=iad1_w_%' then raise exception 'webhook';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);
 denied:=false;begin perform public.iad_lh_webhook(a,c);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'seller access';end if;
 execute 'reset role';
 perform set_config('iad.onboard.evidence','{"corporate":true,"manager_auto":true,"separate_managers":true,"seller_on_demand":true,"reactivation_preserves":true,"webhook_available":true,"unauthorized_denied":true}',true);
end $test$;
select current_setting('iad.onboard.evidence')::jsonb as evidence;

rollback;