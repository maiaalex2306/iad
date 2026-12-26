begin;
\ir ../sql/etapa02-cadastro-finders.sql
\ir ../sql/mega-gestao-carteiras.sql
do $t$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();g uuid:=gen_random_uuid();h uuid:=gen_random_uuid();u uuid:=gen_random_uuid();v uuid:=gen_random_uuid();x uuid:=gen_random_uuid();k text:=gen_random_uuid()::text;fa uuid;fb uuid;fc uuid;r jsonb;n int;denied boolean;s timestamptz;ms numeric;
begin
 insert into public.tenants(id,nome,ativo) values(a,'MEGA fixture A',true),(b,'MEGA fixture B',true);
 insert into public.convites(email,tenant_id,papel) values(g||'@example.test',a,'gestor'),(h||'@example.test',b,'gestor'),(u||'@example.test',a,'usuario'),(v||'@example.test',a,'usuario'),(x||'@example.test',b,'usuario');
 insert into auth.users(id,email) values(g,g||'@example.test'),(h,h||'@example.test'),(u,u||'@example.test'),(v,v||'@example.test'),(x,x||'@example.test');
 insert into public.contas(id,tenant_id,dono_id,nome) values(k||'shared',a,null,'Shared'),(k||'private',a,u,'Private');
 insert into public.oportunidades(id,tenant_id,dono_id,conta_id,titulo,notas) values(k||'op',a,u,k||'shared','Opportunity','Preserve'),(k||'blocked',a,u,k||'private','Private','Preserve'),(k||'foreign',b,x,null,'Foreign','Preserve');
 insert into public.finders(tenant_id,tipo,nome,criado_por) values(a,'PF','Finder A',g) returning id into fa;
 insert into public.finders(tenant_id,tipo,nome,criado_por) values(a,'PJ','Finder C',g) returning id into fc;
 insert into public.finders(tenant_id,tipo,nome,criado_por) values(b,'PJ','Finder B',h) returning id into fb;
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',g,'role','authenticated')::text,true);
 if (select count(*) from public.iad_equipe_comercial(a))<>3 or (select count(*) from public.iad_equipe_comercial(b))<>0 then raise exception 'team scope';end if;
 r:=public.iad_atribuir_finder(a,k||'op',fa,null);if r->>'estado'<>'ok' then raise exception 'origin %',r;end if;
 if not exists(select 1 from public.oportunidades where id=k||'op' and dono_id=u and revisao=0 and notas='Preserve') then raise exception 'origin modified opportunity';end if;
 r:=public.iad_atribuir_finder(a,k||'op',fc,null);if r->>'estado'<>'conflito' then raise exception 'origin conflict';end if;
 r:=public.iad_atribuir_finder(a,k||'op',fc,fa);if r->>'estado'<>'ok' then raise exception 'origin correction';end if;
 denied:=false;begin perform public.iad_atribuir_finder(a,k||'op',fb,fc);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'cross finder';end if;
 denied:=false;begin perform public.iad_distribuir_oportunidade(a,k||'op',0,x);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'cross distribution';end if;
 r:=public.iad_distribuir_oportunidade(a,k||'blocked',0,v);if r->>'estado'<>'conta_sem_acesso' then raise exception 'private account';end if;
 r:=public.iad_distribuir_oportunidade(a,k||'op',0,v);if r->>'estado'<>'ok' or (r->>'revisao')::int<>1 then raise exception 'distribution %',r;end if;
 r:=public.iad_distribuir_oportunidade(a,k||'op',0,u);if r->>'estado'<>'conflito_ou_inacessivel' then raise exception 'stale revision';end if;
 if (select count(*) from public.iad_carteira_gestao(a,'finder',fc))<>1 or (select count(*) from public.iad_carteira_gestao(a,'responsavel',null,v))<>1 or (select count(*) from public.iad_carteira_gestao(b))<>0 then raise exception 'filters';end if;
 if not exists(select 1 from public.finder_origens where oportunidade_id=k||'op' and finder_id=fc) then raise exception 'origin lost on transfer';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 if exists(select 1 from public.oportunidades where id=k||'op') then raise exception 'old owner read';end if;
 if exists(select 1 from public.finder_origens) then raise exception 'seller origin read';end if;
 denied:=false;begin perform public.iad_distribuir_oportunidade(a,k||'op',1,u);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'seller transfer';end if;
 perform set_config('request.jwt.claim.sub',v::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',v,'role','authenticated')::text,true);
 if not exists(select 1 from public.oportunidades where id=k||'op' and notas='Preserve') then raise exception 'new owner read';end if;
 execute 'reset role';
 if (select count(*) from iad_gestao_interno.historico where oportunidade_id=k||'op')<>3 then raise exception 'audit history';end if;
 if not exists(select 1 from public.iad_sync_usuario_eventos where usuario_id=u and registro_id=k||'op' and operacao='D') or not exists(select 1 from public.iad_sync_usuario_eventos where usuario_id=v and registro_id=k||'op' and operacao='I') then raise exception 'journal transfer';end if;
 insert into public.oportunidades(id,tenant_id,dono_id,titulo) select k||'-bench-'||i,a,v,'Benchmark '||i from generate_series(1,500) i;
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',g,'role','authenticated')::text,true);
 s:=clock_timestamp();for i in 1..100 loop select count(*) into n from public.iad_carteira_gestao(a);if n<>101 then raise exception 'pagination';end if;end loop;
 ms:=round(extract(epoch from clock_timestamp()-s)*1000,3);
 execute 'reset role';perform set_config('iad.mega.result',jsonb_build_object('origem_independente',true,'correcao_auditada',true,'cas',true,'tenant_isolado',true,'carteira',true,'journal',true,'conta_protegida',true,'vendedor_bloqueado',true,'auditoria',true,'consultas',100,'registros',502,'ms',ms)::text,true);
end $t$;
select current_setting('iad.mega.result')::jsonb evidence;
rollback;
