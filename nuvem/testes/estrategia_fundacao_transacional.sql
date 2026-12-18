-- Executar em transacao com tabelas novas e vazias, sempre com rollback.
DO $test$
declare a uuid; ta uuid; b uuid; tb uuid; adm uuid; disabled uuid; d uuid; n integer;
begin
 select p.id,p.tenant_id into a,ta from public.perfis p join public.tenants t on t.id=p.tenant_id where p.papel='gestor' and p.ativo and t.ativo order by p.id limit 1;
 select p.id,p.tenant_id into b,tb from public.perfis p join public.tenants t on t.id=p.tenant_id where p.papel='gestor' and p.ativo and t.ativo and p.tenant_id<>ta order by p.id limit 1;
 select id into adm from public.perfis where papel='admin' and ativo limit 1;
 select id into disabled from public.perfis where not ativo limit 1;
 if a is null or b is null or adm is null or disabled is null then raise exception 'Fixtures insuficientes'; end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 execute 'set local role authenticated';
 insert into public.iad_estrategia_documentos(tenant_id,titulo,texto) values(ta,'QA transacional','Texto sintetico sem dados reais') returning id into d;
 insert into public.iad_estrategia_revisoes(tenant_id,revisao,documento_id,conteudo) values(ta,1,d,'{"mlv":{},"challenger":{}}');
 insert into public.iad_estrategia_revisoes(tenant_id,revisao,revisao_base,documento_id,estado,conteudo) values(ta,2,1,d,'aprovado','{"mlv":{},"challenger":{}}');
 select count(*) into n from public.iad_estrategia_revisoes; if n<>2 then raise exception 'Falha leitura gestor';end if;
 begin insert into public.iad_estrategia_documentos(tenant_id,titulo,texto) values(ta,'duplicado','Texto sintetico sem dados reais'); raise exception 'Duplicata aceita';exception when unique_violation then null;end;
 begin insert into public.iad_estrategia_revisoes(tenant_id,revisao,revisao_base,conteudo) values(ta,2,1,'{}');raise exception 'Revisao concorrente aceita';exception when unique_violation then null;end;
 begin insert into public.iad_estrategia_revisoes(tenant_id,revisao,revisao_base,conteudo) values(ta,4,3,'{}');raise exception 'Salto aceito';exception when foreign_key_violation then null;end;
 begin update public.iad_estrategia_revisoes set conteudo='{}' where tenant_id=ta;raise exception 'Sobrescrita aceita';exception when insufficient_privilege then null;end;
 begin delete from public.iad_estrategia_documentos where id=d;raise exception 'Exclusao aceita';exception when insufficient_privilege then null;end;
 begin insert into public.iad_estrategia_documentos(tenant_id,titulo,texto) values(tb,'QA','invasao');raise exception 'Gravacao cruzada aceita';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
 if exists(select 1 from public.iad_estrategia_documentos) or exists(select 1 from public.iad_estrategia_revisoes) then raise exception 'Vazamento entre empresas';end if;
 begin insert into public.iad_estrategia_revisoes(tenant_id,revisao,documento_id,conteudo) values(tb,1,d,'{}');raise exception 'Vinculo cruzado aceito';exception when foreign_key_violation then null;end;
 perform set_config('request.jwt.claim.sub',adm::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',adm,'role','authenticated')::text,true);
 if exists(select 1 from public.iad_estrategia_documentos) or exists(select 1 from public.iad_estrategia_revisoes) then raise exception 'Admin teve acesso';end if;
 begin insert into public.iad_estrategia_documentos(tenant_id,titulo,texto) values(ta,'QA','admin');raise exception 'Admin gravou';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',disabled::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',disabled,'role','authenticated')::text,true);
 if exists(select 1 from public.iad_estrategia_documentos) or exists(select 1 from public.iad_estrategia_revisoes) then raise exception 'Inativo teve acesso';end if;
 execute 'reset role';
 execute 'set local role anon';
 begin perform 1 from public.iad_estrategia_documentos;raise exception 'Anon teve acesso';exception when insufficient_privilege then null;end;
 execute 'reset role';
end $test$;
