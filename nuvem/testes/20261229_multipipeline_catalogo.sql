-- Executar exclusivamente no banco descartável criado pela fixture.
begin;
do $$ begin
 if (select count(*) from pipelines where padrao)<>2 or (select count(*) from pipeline_etapas)<>16 then raise exception 'backfill incorreto'; end if;
end $$;
insert into tenants(id) values('00000000-0000-0000-0000-000000000003');
do $$ begin
 if (select count(*) from pipelines where padrao)<>3 or (select count(*) from pipeline_etapas)<>24 then raise exception 'onboarding incorreto'; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000011',true);
do $$
declare v uuid;
begin
 if (select count(*) from pipelines)<>1 or (select count(*) from pipeline_etapas)<>8 then raise exception 'isolamento de leitura falhou'; end if;
 v:=public.iad_pipeline_criar('00000000-0000-0000-0000-000000000001','Projetos','[{"nome":"Visita","funcao_comercial":"Diagnóstico"},{"nome":"Contrato","funcao_comercial":"Venda"}]');
 if (select count(*) from pipeline_etapas where pipeline_id=v)<>2 then raise exception 'criação falhou'; end if;
 begin perform public.iad_pipeline_criar('00000000-0000-0000-0000-000000000002','Invasão','[{"nome":"A","funcao_comercial":"Diagnóstico"},{"nome":"B","funcao_comercial":"Venda"}]'); raise exception 'autorização cruzada'; exception when insufficient_privilege then null; end;
 begin perform public.iad_pipeline_criar('00000000-0000-0000-0000-000000000001','Inválido','[{"nome":"A","funcao_comercial":"Venda"},{"nome":"B","funcao_comercial":"Diagnóstico"}]'); raise exception 'validação terminal'; exception when invalid_parameter_value then null; end;
 if exists(select 1 from pipelines where nome='Inválido') then raise exception 'criação parcial'; end if;
 begin update pipelines set nome='Alterado' where padrao; raise exception 'padrão editável'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000012',true);
do $$ begin
 if (select count(*) from pipelines)<>2 then raise exception 'usuário não vê catálogo próprio'; end if;
 begin perform public.iad_pipeline_criar('00000000-0000-0000-0000-000000000001','Não autorizado','[{"nome":"A","funcao_comercial":"Diagnóstico"},{"nome":"B","funcao_comercial":"Venda"}]'); raise exception 'vendedor configura catálogo'; exception when insufficient_privilege then null; end;
end $$;
rollback;
