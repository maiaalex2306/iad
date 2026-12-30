import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogoValido,resolverOportunidade,agrupar,etapaUnica,criarRuntime} from '../src/multipipeline-view.mjs';
const t='00000000-0000-0000-0000-000000000001', p='00000000-0000-0000-0000-000000000002', d='00000000-0000-0000-0000-000000000003', e='00000000-0000-0000-0000-000000000004', e2='00000000-0000-0000-0000-000000000005';
const etapa=(id,ordem,nome)=>({id,tenant_id:t,pipeline_id:p,ordem,nome,funcao_comercial:'Diagnóstico',ativo:true});
const rows=[{id:d,tenant_id:t,padrao:true,recebimento_padrao:true,ativo:true,pipeline_etapas:[]},{id:p,tenant_id:t,padrao:false,recebimento_padrao:false,ativo:true,pipeline_etapas:[etapa(e,1,'Visita'),etapa(e2,2,'Projeto')]}];
const cat=catalogoValido(rows,t);
test('rejeita catálogo de outra empresa',()=>assert.throws(()=>catalogoValido(rows,'00000000-0000-0000-0000-000000000099')));
test('etapas de função repetida são distintas',()=>{assert.equal(etapaUnica(cat[1],'Diagnóstico'),null);assert.equal(resolverOportunidade(cat,{tenantId:t,pipelineId:p,etapaId:e2,etapa:'Diagnóstico'}).etapa.nome,'Projeto')});
test('agrupar respeita tenant, pipeline, IDs, status e não duplica',()=>{const base={tenantId:t,pipelineId:p,etapaId:e,titulo:'Negócio'};const g=agrupar(cat[1],[base,{...base,etapaId:e2},{...base,desfecho:{}},{...base,pipelineId:d},{...base,tenantId:'outro'},{...base,etapaId:'indisponível'}]);assert.deepEqual(g.cols.map(x=>x.oportunidades.length),[1,1]);assert.equal(g.semEtapa.length,1)});
test('troca de contexto não reutiliza catálogo da sessão anterior',async()=>{let user={id:'u',papel:'gestor',tenantId:t};const N={sessao:()=>({user:{id:user.id},access_token:'fixture',perfil:{papel:user.papel,tenant_id:user.tenantId}}),config:()=>({url:'fixture'}),listarPipelines:async()=>rows};const m=criarRuntime({N,A:{atual:()=>user},Store:{contexto:()=>({})}});await m.ensure();assert.equal(m.ready(),true);assert.equal(m.pipeline(p).id,p);user={...user,tenantId:'00000000-0000-0000-0000-000000000099'};assert.equal(m.pipeline(p),null);await m.ensure();assert.equal(m.ready(),false)});

test('nutrição não compõe o Kanban ativo; recorte preserva todos os estados',()=>{
 const op={id:'nutrida',tenantId:t,pipelineId:p,etapaId:e,nutricao:{motivo:'aguardar'}};
 assert.equal(agrupar(cat[1],[op]).cols[0].oportunidades.length,0);
 assert.equal(agrupar(cat[1],[op],{status:'nutricao'}).cols[0].oportunidades.length,1);
 assert.equal(agrupar(cat[1],[op],{status:'todas'}).cols[0].oportunidades.length,1);
});

import {painelPorPipeline} from '../src/multipipeline-view.mjs';
test('painel consolida sem duplicar e filtra pipeline padrão e adicional por tenant',()=>{
 const tenant='a', ps=[{id:'p',tenant_id:tenant,padrao:true,ativo:true,nome:'Padrão'},{id:'q',tenant_id:tenant,ativo:true,nome:'<script>'}];
 const original={oportunidades:[{id:'1',tenantId:tenant,valor:100},{id:'2',tenantId:tenant,pipelineId:'p',valor:200},{id:'3',tenantId:tenant,pipelineId:'q',valor:300},{id:'4',tenantId:'b',pipelineId:'q',valor:400}]};
 const esc=s=>s.replaceAll('<','&lt;').replaceAll('>','&gt;');
 assert.equal(painelPorPipeline(original,ps,'todos',esc).est,original);
 assert.deepEqual(painelPorPipeline(original,ps,'p',esc).est.oportunidades.map(o=>o.id),['1','2']);
 const x=painelPorPipeline(original,ps,'q',esc);
 assert.deepEqual(x.est.oportunidades.map(o=>o.id),['3']);
 assert.ok(x.filtroMP.includes('&lt;script&gt;'));assert.ok(!x.filtroMP.includes('<script>'));
 assert.equal(painelPorPipeline(original,ps,'desconhecido',esc).est,original);
});

test('modelo original e padrão de recebimento são independentes',()=>{const trocado=rows.map(x=>({...x,recebimento_padrao:x.id===p}));const c=catalogoValido(trocado,t);assert.equal(c.find(x=>x.padrao).id,d);assert.equal(c.find(x=>x.recebimento_padrao).id,p);assert.throws(()=>catalogoValido(rows.map(x=>({...x,recebimento_padrao:false})),t));assert.throws(()=>catalogoValido(rows.map(x=>({...x,recebimento_padrao:true})),t));});
