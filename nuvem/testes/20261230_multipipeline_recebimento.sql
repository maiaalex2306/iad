-- Teste exclusivamente em PostgreSQL descartável.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000011',true);
do $$
declare t uuid:='00000000-0000-0000-0000-000000000001'; outra uuid:='00000000-0000-0000-0000-000000000002'; original uuid; p uuid; q uuid; entrada uuid; conexao uuid; mapa jsonb; velho jsonb; rev bigint;
begin
 select id into original from pipelines where tenant_id=t and padrao and recebimento_padrao;
 if original is null then raise exception 'backfill do padrão falhou';end if;
 select to_jsonb(o) into velho from oportunidades o where id='legado';
 p:=iad_pipeline_criar(t,'Recepção simplificada','[{"nome":"Entrada","funcao_comercial":"Prospecção"},{"nome":"Venda","funcao_comercial":"Venda"}]');
 q:=iad_pipeline_criar(t,'Campanhas especiais','[{"nome":"Captação","funcao_comercial":"Prospecção"},{"nome":"Resposta","funcao_comercial":"Conexão"},{"nome":"Venda","funcao_comercial":"Venda"}]');
 select id into entrada from pipeline_etapas where pipeline_id=q and ordem=1;
 select id into conexao from pipeline_etapas where pipeline_id=q and ordem=2;
 -- Um só padrão; original permanece modelo protegido e ativo.
 perform iad_pipeline_definir_recebimento(t,p,original);
 if (select count(*) from pipelines where recebimento_padrao and tenant_id=t)<>1 or not exists(select 1 from pipelines where id=original and padrao and ativo and not recebimento_padrao) then raise exception 'modelo original alterado';end if;
 begin perform iad_pipeline_definir_recebimento(t,q,original);raise exception 'CAS padrão antigo aceito';exception when serialization_failure then null;end;
 begin perform iad_pipeline_definir_recebimento(outra,p,null);raise exception 'empresa alheia alterada';exception when insufficient_privilege then null;end;
 select revisao into rev from pipelines where id=p;
 begin perform iad_pipeline_ativar(t,p,rev,false);raise exception 'padrão desativado';exception when check_violation then null;end;
 mapa:=iad_pipeline_campanhas_salvar(t,q,array[' Campanha X ','CAMPANHA Y','campanha x'],'{}'::jsonb);
 if mapa<>jsonb_build_object('campanha x',q::text,'campanha y',q::text) then raise exception 'seleção múltipla falhou';end if;
 begin perform iad_pipeline_campanhas_salvar(t,p,array['Campanha X'],'{}'::jsonb);raise exception 'CAS rota antigo aceito';exception when serialization_failure then null;end;
 begin perform iad_pipeline_campanhas_salvar(t,p,array['Campanha X',' '],mapa);raise exception 'nome vazio aceito';exception when invalid_parameter_value then null;end;
 begin perform iad_pipeline_rota_salvar(t,'Campanha X','Prospecção',p,(select id from pipeline_etapas where pipeline_id=p and ordem=1));raise exception 'destinos concorrentes';exception when check_violation then null;end;
 begin perform iad_pipeline_ativar(t,q,0,false);set constraints all immediate;raise exception 'destino com campanhas desativado';exception when check_violation then null;end;
 insert into oportunidades(id,tenant_id,titulo,etapa,campanha,origem) values
 ('rec-x',t,'X','Conexão',' CAMPANHA X ','Linked Helper'),
 ('rec-y',t,'Y','Prospecção','Campanha Y','CSV'),
 ('rec-z',t,'Z','Conexão','Outra','Linked Helper'),
 ('rec-sem',t,'Sem','Prospecção','','Linked Helper'),
 ('rec-null',t,'Sem nome','Prospecção',null,'CSV');
 if (select count(*) from oportunidades where id in ('rec-x','rec-y') and pipeline_id=q)<>2 or not exists(select 1 from oportunidades where id='rec-x' and etapa_id=conexao and etapa='Conexão') or not exists(select 1 from oportunidades where id='rec-y' and etapa_id=entrada) then raise exception 'campanhas direcionadas incorretamente';end if;
 if (select count(*) from oportunidades where id in ('rec-z','rec-sem','rec-null') and pipeline_id=p and etapa='Prospecção')<>3 then raise exception 'fallback incorreto';end if;
 insert into oportunidades(id,tenant_id,titulo,etapa,campanha,pipeline_id,etapa_id) values('rec-explicito',t,'Manual','Prospecção','Outra',q,entrada);
 if not exists(select 1 from oportunidades where id='rec-explicito' and pipeline_id=q) then raise exception 'destino explícito ignorado';end if;
 -- Reatribuição é exclusiva; desmarcação devolve ao padrão.
 mapa:=iad_pipeline_campanhas_salvar(t,p,array['Campanha X'],mapa);
 if mapa<>jsonb_build_object('campanha x',p::text,'campanha y',q::text) then raise exception 'reatribuição incorreta';end if;
 mapa:=iad_pipeline_campanhas_salvar(t,q,array[]::text[],mapa);
 if mapa<>jsonb_build_object('campanha x',p::text) then raise exception 'limpar seleção incorreto';end if;
 perform iad_pipeline_definir_recebimento(t,original,p);
 insert into oportunidades(id,tenant_id,titulo,etapa,campanha) values('rec-new-y',t,'Y novo','Conexão','Campanha Y'),('rec-new-x',t,'X novo','Conexão','Campanha X');
 if not exists(select 1 from oportunidades where id='rec-new-y' and pipeline_id=original and etapa='Conexão') or not exists(select 1 from oportunidades where id='rec-new-x' and pipeline_id=p) then raise exception 'troca de padrão não respeitou exceções';end if;
 if not exists(select 1 from oportunidades where id='rec-x' and pipeline_id=q) or (select to_jsonb(o) from oportunidades o where id='legado') is distinct from velho then raise exception 'histórico alterado retroativamente';end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000012',true);
 begin perform iad_pipeline_definir_recebimento(t,p,original);raise exception 'vendedor alterou padrão';exception when insufficient_privilege then null;end;
 begin perform iad_pipeline_campanhas_salvar(t,p,array[]::text[],mapa);raise exception 'vendedor alterou campanhas';exception when insufficient_privilege then null;end;
 if exists(select 1 from iad_pipeline_campanhas_listar(outra)) then raise exception 'RLS falhou';end if;
 insert into oportunidades(id,tenant_id,titulo,etapa,campanha) values('rec-seller',t,'Vendedor','Conexão','Campanha X');
 if not exists(select 1 from oportunidades where id='rec-seller' and pipeline_id=p) then raise exception 'roteamento vendedor incorreto';end if;
end $$;
set constraints all immediate;
reset role;
insert into tenants(id) values('00000000-0000-0000-0000-000000000009');
do $$begin
 if not exists(select 1 from pipelines where tenant_id='00000000-0000-0000-0000-000000000009' and padrao and recebimento_padrao and ativo) then raise exception 'onboarding novo não semeou padrão';end if;
end $$;
rollback;
