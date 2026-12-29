-- Somente banco descartável.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000011',true);
do $$
declare t uuid:='00000000-0000-0000-0000-000000000001'; p uuid; e1 uuid; e2 uuid; e3 uuid; pad uuid; dados jsonb; rev bigint;
begin
 p:=iad_pipeline_criar(t,'Projetos','[{"nome":"Visita","funcao_comercial":"Diagnóstico"},{"nome":"Orçamento","funcao_comercial":"Proposta"},{"nome":"Contrato","funcao_comercial":"Venda"}]');
 select id into e1 from pipeline_etapas where pipeline_id=p and ordem=1;
 select id into e2 from pipeline_etapas where pipeline_id=p and ordem=2;
 select id into e3 from pipeline_etapas where pipeline_id=p and ordem=3;
 insert into oportunidades(id,tenant_id,titulo,etapa,pipeline_id,etapa_id) values('ocupada',t,'Ocupada','Diagnóstico',p,e1);
 dados:=jsonb_build_array(jsonb_build_object('id',e2,'nome','Orçamento','funcao_comercial','Proposta'),
 jsonb_build_object('id',e1,'nome','Inspeção','funcao_comercial','Diagnóstico'),
 jsonb_build_object('nome','Engenharia','funcao_comercial','Diagnóstico','cor','#008800'),
 jsonb_build_object('id',e3,'nome','Contrato','funcao_comercial','Venda'));
 rev:=iad_pipeline_editar(t,p,0,'Projetos industriais',dados);
 if rev<>1 or not exists(select 1 from pipeline_etapas e join oportunidades o on o.etapa_id=e.id where o.id='ocupada' and e.id=e1 and e.nome='Inspeção' and e.ordem=2) then raise exception 'edição não preservou ID'; end if;
 begin perform iad_pipeline_editar(t,p,0,'Concorrente',dados); raise exception 'revisão antiga aceita'; exception when serialization_failure then null; end;
 begin perform iad_pipeline_editar(t,p,1,'Remove ocupada',dados-1); raise exception 'etapa ocupada removida'; exception when check_violation then null; end;
 begin perform iad_pipeline_editar(t,p,1,'Muda função',jsonb_set(dados,'{1,funcao_comercial}','"Conexão"')); raise exception 'função ocupada alterada'; exception when check_violation then null; end;
 begin perform iad_pipeline_ativar(t,p,1,false); raise exception 'pipeline ocupado arquivado'; exception when check_violation then null; end;
 select id into pad from pipelines where tenant_id=t and padrao;
 begin perform iad_pipeline_ativar(t,pad,0,false); raise exception 'padrão arquivado'; exception when insufficient_privilege then null; end;
 if (select revisao from pipelines where id=p)<>1 or (select count(*) from pipeline_etapas where pipeline_id=p and ativo)<>4 then raise exception 'rollback da edição falhou'; end if;
 delete from oportunidades where id='ocupada';
 rev:=iad_pipeline_ativar(t,p,1,false);
 if rev<>2 or exists(select 1 from pipelines where id=p and ativo) then raise exception 'arquivamento falhou'; end if;
 rev:=iad_pipeline_ativar(t,p,2,true);
 if rev<>3 or not exists(select 1 from pipelines where id=p and ativo) then raise exception 'reativação falhou'; end if;
end $$;
rollback;
