begin;
\ir ../sql/etapa02-cadastro-finders.sql
\ir ../sql/mega-gestao-carteiras.sql
\ir ../sql/mega-indicadores.sql
do $t$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();g uuid:=gen_random_uuid();v uuid:=gen_random_uuid();h uuid:=gen_random_uuid();f uuid;k text:=gen_random_uuid()::text;s timestamptz;ms numeric;n int;
begin
 insert into public.tenants(id,nome,ativo) values(a,'Indicadores A',true),(b,'Indicadores B',true);
 insert into public.convites(email,tenant_id,papel,nome) values(g||'@example.test',a,'gestor','Gestor A'),(v||'@example.test',a,'usuario','Vendedor A'),(h||'@example.test',b,'gestor','Gestor B');
 insert into auth.users(id,email) values(g,g||'@example.test'),(v,v||'@example.test'),(h,h||'@example.test');
 insert into public.finders(tenant_id,tipo,nome,criado_por) values(a,'PJ','Origem A',g) returning id into f;
 insert into public.oportunidades(id,tenant_id,dono_id,titulo,valor,desfecho,nutricao) values
 (k||'1',a,v,'Ganho',100,'{"tipo":"ganho","valorFinal":120}',null),
 (k||'2',a,v,'Aberto',200,null,'{"motivo":"teste"}'),
 (k||'3',a,g,'Ganho sem valor',300,'{"tipo":"ganho"}',null),
 (k||'4',a,g,'Perda',400,'{"tipo":"perdido"}',null),
 (k||'5',b,h,'Outra empresa',999,null,null);
 insert into public.finder_origens(tenant_id,oportunidade_id,finder_id,registrado_por) values(a,k||'1',f,g),(a,k||'2',f,g);
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',g,'role','authenticated')::text,true);
 if not exists(select 1 from public.iad_indicadores_carteira(a) where dimensao='empresa' and total=4 and abertas=1 and nutricao=1 and ganhas=2 and encerradas_outras=1 and valor_aberto=200 and valor_ganho=120 and ganhas_sem_valor=1) then raise exception 'totals';end if;
 if not exists(select 1 from public.iad_indicadores_carteira(a) where dimensao='finder' and referencia=f and total=2 and valor_ganho=120) then raise exception 'finder origin';end if;
 if not exists(select 1 from public.iad_indicadores_carteira(a) where dimensao='responsavel' and referencia=v and nome='Vendedor A' and total=2 and valor_ganho=120) then raise exception 'responsible';end if;
 if (select sum(total) from public.iad_indicadores_carteira(a) where dimensao='finder')<>4 or (select sum(total) from public.iad_indicadores_carteira(a) where dimensao='responsavel')<>4 then raise exception 'dimension parity';end if;
 if exists(select 1 from public.iad_indicadores_carteira(b)) then raise exception 'cross tenant';end if;
 perform set_config('request.jwt.claim.sub',v::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',v,'role','authenticated')::text,true);
 if exists(select 1 from public.iad_indicadores_carteira(a)) then raise exception 'seller sees management';end if;
 execute 'reset role';
 insert into public.oportunidades(id,tenant_id,dono_id,titulo,valor) select k||'-bench-'||i,a,v,'Benchmark',1 from generate_series(1,5000) i;
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',g::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',g,'role','authenticated')::text,true);
 s:=clock_timestamp();for i in 1..20 loop select count(*) into n from public.iad_indicadores_carteira(a);if n<>5 then raise exception 'benchmark dimensions %',n;end if;end loop;ms:=round(extract(epoch from clock_timestamp()-s)*1000,3);
 execute 'reset role';perform set_config('iad.indicadores.result',jsonb_build_object('total_correct',true,'finder_origin',true,'responsible',true,'no_double_count_per_dimension',true,'tenant_isolation',true,'seller_denied',true,'rows',5004,'queries',20,'ms',ms)::text,true);
end $t$;
select current_setting('iad.indicadores.result')::jsonb evidence;
rollback;
