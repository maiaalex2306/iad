-- Somente banco descartável.
begin;
do $$ begin
 if (select count(*) from oportunidades where pipeline_id is not null and etapa_id is not null)<>2 then raise exception 'backfill incompleto'; end if;
 if not exists(select 1 from oportunidades where id='legado' and etapa='Diagnóstico' and etapa_desde='2026-12-01' and revisao=0 and valor=500 and eventos='[{"titulo":"histórico anterior"}]') then raise exception 'perda de dados'; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000011',true);
do $$
declare t uuid:='00000000-0000-0000-0000-000000000001'; p uuid; e1 uuid; e2 uuid; r record; rev bigint; patch jsonb; op text:='legado';
begin
 insert into oportunidades(id,tenant_id,titulo,etapa) values('novo',t,'Novo','Conexão');
 if not exists(select 1 from oportunidades o join pipeline_etapas e on e.id=o.etapa_id where o.id='novo' and e.nome='Conexão') then raise exception 'inserção legada'; end if;
 select revisao into rev from oportunidades where id=op;
 select * into r from iad_oportunidade_cas(op,t,rev,'{"etapa":"Proposta"}');
 if r.estado<>'ok' or not exists(select 1 from oportunidades o join pipeline_etapas e on e.id=o.etapa_id where o.id=op and e.nome='Proposta') then raise exception 'CAS legado'; end if;
 p:=iad_pipeline_criar(t,'Engenharia','[{"nome":"Inspeção","funcao_comercial":"Diagnóstico"},{"nome":"Projeto","funcao_comercial":"Diagnóstico"},{"nome":"Contrato","funcao_comercial":"Venda"}]');
 select id into e1 from pipeline_etapas where pipeline_id=p and ordem=1;
 select id into e2 from pipeline_etapas where pipeline_id=p and ordem=2;
 patch:=jsonb_build_object('pipeline_id',p,'etapa_id',e1);
 select * into r from iad_oportunidade_cas_idempotente(op,t,r.revisao_atual,patch,'transferencia-01');
 if r.estado<>'ok' or not exists(select 1 from oportunidades where id=op and pipeline_id=p and etapa_id=e1 and etapa='Diagnóstico') then raise exception 'CAS IDs'; end if;
 select revisao into rev from oportunidades where id=op;
 select * into r from iad_oportunidade_cas_idempotente(op,t,rev-1,patch,'transferencia-01');
 if r.revisao_atual<>rev then raise exception 'idempotência'; end if;
 select * into r from iad_oportunidade_cas(op,t,rev,jsonb_build_object('pipeline_id',p,'etapa_id',e2));
 if r.estado<>'ok' or not exists(select 1 from oportunidades where id=op and etapa_id=e2 and etapa='Diagnóstico' and jsonb_array_length(eventos)=3 and valor=500) then raise exception 'mudança dentro da mesma função'; end if;
 begin perform iad_oportunidade_cas(op,t,r.revisao_atual,jsonb_build_object('etapa_id',e1)); raise exception 'patch parcial aceito'; exception when invalid_parameter_value then null; end;
 begin perform iad_oportunidade_cas(op,t,r.revisao_atual,jsonb_build_object('pipeline_id',p,'etapa_id','00000000-0000-0000-0000-000000000099')); raise exception 'etapa inexistente aceita'; exception when check_violation then null; end;
 begin perform iad_oportunidade_cas(op,t,r.revisao_atual,'{"etapa":"Proposta"}'); raise exception 'etapa indisponível aceita'; exception when check_violation then null; end;
 select * into r from iad_oportunidade_cas('outra','00000000-0000-0000-0000-000000000002',1,'{"valor":0}');
 if r.estado<>'conflito_ou_inacessivel' then raise exception 'isolamento CAS'; end if;
end $$;
rollback;
