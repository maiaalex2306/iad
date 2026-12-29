begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000011',true);
do $$
declare t uuid:='00000000-0000-0000-0000-000000000001'; p uuid; e uuid; e2 uuid; v uuid;
begin
 p:=iad_pipeline_criar(t,'Campanhas teste','[{"nome":"Entrada","funcao_comercial":"Prospecção"},{"nome":"Resposta","funcao_comercial":"Conexão"},{"nome":"Venda","funcao_comercial":"Venda"}]');
 select id into e from pipeline_etapas where pipeline_id=p and ordem=1;
 select id into e2 from pipeline_etapas where pipeline_id=p and ordem=2;
 perform iad_pipeline_rota_salvar(t,' Campanha X ','Prospecção',p,e);
 perform iad_pipeline_rota_salvar(t,'Campanha X','Conexão',p,e2);
 begin perform iad_pipeline_rota_salvar(t,'Campanha X','Conexão',p,e);raise exception 'função errada aceita';exception when check_violation then null;end;
 insert into oportunidades(id,tenant_id,titulo,campanha,etapa) values('route-1',t,'Rota','CAMPANHA X','Conexão'),('route-2',t,'Rota','Campanha X','Prospecção'),('route-3',t,'Legado','Outra','Conexão');
 if not exists(select 1 from oportunidades where id='route-1' and pipeline_id=p and etapa_id=e2 and etapa='Conexão') or not exists(select 1 from oportunidades where id='route-2' and pipeline_id=p and etapa_id=e and etapa='Prospecção') then raise exception 'roteamento incorreto';end if;
 if exists(select 1 from oportunidades where id='route-3' and pipeline_id=p) then raise exception 'campanha diferente desviada';end if;
 select id into v from pipelines where tenant_id=t and padrao;
 update oportunidades set campanha='Campanha X' where id='route-3';
 if not exists(select 1 from oportunidades where id='route-3' and pipeline_id=v) then raise exception 'oportunidade antiga deslocada';end if;
 delete from oportunidades where id in ('route-1','route-2');
 begin perform iad_pipeline_ativar(t,p,0,false);set constraints all immediate;raise exception 'pipeline com rotas arquivado';exception when check_violation then null;end;
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000012',true);
 begin perform iad_pipeline_rota_salvar(t,'Campanha X','Conexão',null,null);raise exception 'vendedor modificou rota';exception when insufficient_privilege then null;end;
 insert into oportunidades(id,tenant_id,titulo,campanha,etapa) values('route-seller',t,'Vendedor','Campanha X','Conexão');
 if not exists(select 1 from oportunidades where id='route-seller' and etapa_id=e2) then raise exception 'rota não aplicada ao vendedor';end if;
end $$;
rollback;
