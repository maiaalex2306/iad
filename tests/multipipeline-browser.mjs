import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import {chromium} from 'playwright';
const server=http.createServer(async(req,res)=>{
 try{
  if(req.url==='/'){res.setHeader('Content-Type','text/html');return res.end('<nav class="tabs"><a href="#/pipeline">Pipeline</a></nav><main id="config"></main><section id="board"></section>');}
  if(!['/src/multipipeline-view.mjs','/src/multipipeline-core.mjs'].includes(req.url)){res.statusCode=404;return res.end();}
  res.setHeader('Content-Type','text/javascript');res.end(await fs.readFile('.'+req.url));
 }catch(e){res.statusCode=500;res.end(String(e))}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.evaluate(async()=>{
  const {criarRuntime}=await import('/src/multipipeline-view.mjs');
  const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
  let tenant=id(1),role='gestor',rows=[],ops=[{id:'src1',tenantId:tenant,campanha:'Campanha X'},{id:'src2',tenantId:tenant,campanha:'Campanha Y'},{id:'src3',tenantId:id(21),campanha:'Campanha secreta'}],calls=[],rotas=[];
  function standard(t){return {id:t===id(1)?id(2):id(22),tenant_id:t,nome:'Pipeline Padrão IaD',padrao:true,recebimento_padrao:true,ativo:true,revisao:0,pipeline_etapas:[]}}
  rows=[standard(tenant),standard(id(21))];
  const N={sessao:()=>({user:{id:id(4)},access_token:'fixture',perfil:{ativo:true,papel:role,tenant_id:tenant}}),config:()=>({url:'fixture'}),listarPipelines:async t=>structuredClone(rows.filter(p=>p.tenant_id===t)),gestaoRPC:async(name,b)=>{
   calls.push(name);
   if(name==='iad_pipeline_campanhas_listar')return structuredClone(rotas.filter(r=>r.tenant_id===b.p_tenant));
   if(name==='iad_pipeline_campanhas_salvar'){rotas=rotas.filter(r=>r.tenant_id!==b.p_tenant||r.pipeline_id!==b.p_pipeline&&!b.p_campanhas.includes(r.campanha));for(const c of b.p_campanhas)rotas.push({tenant_id:b.p_tenant,campanha:c,pipeline_id:b.p_pipeline});return Object.fromEntries(rotas.filter(r=>r.tenant_id===b.p_tenant).map(r=>[r.campanha,r.pipeline_id]));}
   if(name==='iad_pipeline_definir_recebimento'){for(const p of rows.filter(p=>p.tenant_id===b.p_tenant))p.recebimento_padrao=p.id===b.p_pipeline;return b.p_pipeline}
   if(name==='iad_pipeline_rotas_listar')return structuredClone(rotas.filter(r=>r.tenant_id===b.p_tenant));
   if(name==='iad_pipeline_rota_salvar'){const key=r=>r.tenant_id===b.p_tenant&&r.campanha===b.p_campanha.toLowerCase()&&r.funcao_comercial===b.p_funcao;rotas=rotas.filter(r=>!key(r));if(b.p_pipeline)rotas.push({tenant_id:b.p_tenant,campanha:b.p_campanha.toLowerCase(),funcao_comercial:b.p_funcao,pipeline_id:b.p_pipeline,etapa_id:b.p_etapa});return null}
   if(name==='iad_pipeline_criar'){const p={id:id(5),tenant_id:tenant,nome:b.p_nome,padrao:false,recebimento_padrao:false,ativo:true,revisao:0};p.pipeline_etapas=b.p_etapas.map((e,i)=>({...e,id:id(10+i),ordem:i+1,tenant_id:tenant,pipeline_id:p.id,ativo:true,tipo:e.funcao_comercial==='Venda'?'ganha':'aberta'}));rows.push(p);return p.id}
   if(name==='iad_pipeline_editar'){const p=rows.find(p=>p.id===b.p_pipeline);p.nome=b.p_nome;p.revisao++;p.pipeline_etapas=b.p_etapas.map((e,i)=>({...e,id:e.id||id(10+i),ordem:i+1,tenant_id:tenant,pipeline_id:p.id,ativo:true,tipo:e.funcao_comercial==='Venda'?'ganha':'aberta'}));return p.revisao}
   throw Error('RPC inesperada');
  }};
  const Store={contexto:()=>({}),dados:()=>({oportunidades:ops}),conta:()=>({nome:'Conta teste'}),oportunidade:i=>ops.find(o=>o.id===i),visivel:()=>true};
  const A={atual:()=>({id:id(4),tenantId:tenant,papel:role}),ehGestor:()=>role==='gestor'};
  globalThis.IADUI={moeda:String,compacto:String};globalThis.IADEngine={resumo:()=>({iad:50,tempoNaEtapa:1})};
  const App={novaOportunidade:()=>{},abrir:()=>{},encerrar:()=>{},moverEtapaPersonalizada:(o,p,e)=>{Object.assign(ops.find(x=>x.id===o),{pipelineId:p,etapaId:e});M.mountBoard(document.querySelector('#board'),p)}};
  const M=criarRuntime({N,Store,A,App,render:()=>{},alertar:m=>{throw Error(m)}});
  await M.ensure();M.mountConfig(document.querySelector('#config'));
  globalThis.fixture={M,id,rows,ops,calls,change:async(t,r)=>{tenant=t;role=r;await M.ensure();M.menu();M.mountConfig(document.querySelector('#config'));M.mountBoard(document.querySelector('#board'),id(5))}};
 });
 assert.equal(await page.getByLabel('Nome do pipeline').count(),0);
 await page.getByRole('button',{name:'+ Novo pipeline',exact:true}).click();
 await page.getByLabel('Nome do pipeline').fill('Renovação');
 await page.getByRole('button',{name:'Continuar',exact:true}).click();
 await page.getByLabel('Modelo comercial').selectOption('personalizado');
 await page.getByRole('button',{name:'Continuar',exact:true}).click();
 await page.getByRole('button',{name:'+ Coluna',exact:true}).click();
 await page.getByLabel('Nome da etapa 1').fill('Mapear');
 await page.getByLabel('Nome da etapa 2').fill('Analisar');
 await page.getByLabel('Nome da etapa 3').fill('Renovado');
 for(let i=0;i<3;i++)await page.getByRole('button',{name:'Continuar',exact:true}).click();
 await page.getByRole('button',{name:'Salvar e ativar pipeline',exact:true}).click();
 await page.getByText('Configuração confirmada no servidor.').waitFor();
 assert.equal(await page.locator('nav a[data-iad-multipipeline]').textContent(),'Renovação');
 await page.getByRole('button',{name:'Editar',exact:true}).click();
 await page.getByLabel('Nome do pipeline').fill('Renovação anual');
 for(let i=0;i<3;i++)await page.getByRole('button',{name:'Continuar',exact:true}).click();
 await page.getByRole('button',{name:'Salvar alterações',exact:true}).click();
 await page.locator('nav a[data-iad-multipipeline]').filter({hasText:'Renovação anual'}).waitFor();
 await page.getByLabel('Pipeline de destino').selectOption(await page.evaluate(()=>fixture.id(5)));
 await page.getByRole('checkbox',{name:/Campanha X/}).check();
 await page.getByRole('checkbox',{name:/Campanha Y/}).check();
 assert.equal(await page.getByRole('checkbox',{name:/Campanha secreta/}).count(),0);
 await page.getByRole('button',{name:'Salvar direcionamento',exact:true}).click();
 await page.getByText('Direcionamento confirmado no servidor.',{exact:true}).waitFor();
 await page.getByText(/Renovação anual: Campanha X, Campanha Y/).waitFor();
 assert.equal(await page.evaluate(()=>fixture.calls.filter(x=>x==='iad_pipeline_campanhas_salvar').length),1);
 await page.evaluate(()=>{const {M,id,ops}=fixture;ops.push({id:'o1',tenantId:id(1),pipelineId:id(5),etapaId:id(10),titulo:'Contrato A',valor:100});M.mountBoard(document.querySelector('#board'),id(5))});
 await page.locator('#board .coluna').first().getByText('Contrato A').waitFor();
 await page.getByLabel('Mover Contrato A').selectOption(await page.evaluate(()=>fixture.id(11)));
 await page.locator('#board .coluna').nth(1).getByText('Contrato A').waitFor();
 await page.getByPlaceholder('Buscar oportunidade, conta ou campanha').fill('não existe');
 assert.equal(await page.getByRole('button',{name:'Contrato A'}).count(),0);
 await page.evaluate(()=>fixture.change(fixture.id(1),'usuario'));
 await page.getByText('Somente gestores ou administradores podem configurar pipelines.').waitFor();
 await page.evaluate(()=>fixture.change(fixture.id(21),'gestor'));
 assert.equal(await page.locator('nav a[data-iad-multipipeline]').count(),0);
 assert.match(await page.locator('#board').textContent(),/Pipeline indisponível/);
 assert.equal(errors.length,0,errors.join('\n'));
 console.log('Chromium: criação, edição, menu, Kanban, busca, permissão e isolamento aprovados.');
}finally{await browser?.close();await new Promise(r=>server.close(r))}
