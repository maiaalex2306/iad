// Real GoTrue JWT + PostgREST + PostgreSQL local. Nunca utiliza produção.
import assert from 'node:assert/strict';
const base=process.env.API_URL,anon=process.env.ANON_KEY,service=process.env.SERVICE_ROLE_KEY;
if(!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base||'')||!anon||!service)throw Error('Exige Supabase local descartável');
async function call(path,method,token,body){
 const r=await fetch(base+path,{method,headers:{apikey:token===service?service:anon,authorization:'Bearer '+token,'content-type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body)});
 let data=await r.text();try{data=JSON.parse(data)}catch{}
 return {status:r.status,data};
}
async function ok(path,method,token,body){const r=await call(path,method,token,body);assert.ok(r.status>=200&&r.status<300,method+' '+path+' '+r.status+' '+JSON.stringify(r.data).slice(0,500));return r.data}
const rpc=(name,token,body)=>ok('/rest/v1/rpc/'+name,'POST',token,body);
const denied=async(name,token,body)=>{const r=await call('/rest/v1/rpc/'+name,'POST',token,body);assert.ok(r.status>=400,name+' permitiu operação indevida')};
const tag=Date.now().toString(36);
const [ta,tb]=await ok('/rest/v1/tenants','POST',service,[{nome:'MP-A-'+tag},{nome:'MP-B-'+tag}]);
async function user(name,tenant,papel){
 const email='mp-'+tag+'-'+name+'@homolog.invalid',password='Local-Only-2026!mp';
 const u=await ok('/auth/v1/admin/users','POST',service,{email,password,email_confirm:true});
 await ok('/rest/v1/perfis?id=eq.'+u.id,'PATCH',service,{tenant_id:tenant,papel,ativo:true});
 const s=await ok('/auth/v1/token?grant_type=password','POST',anon,{email,password});
 return {id:u.id,token:s.access_token,email,password};
}
const manager=await user('gestor',ta.id,'gestor'),seller=await user('vendedor',ta.id,'usuario'),other=await user('outra',tb.id,'gestor');
const g=manager.token,s=seller.token,o=other.token;
const cat=t=>ok('/rest/v1/pipelines?select=id,tenant_id,nome,padrao,ativo,revisao,pipeline_etapas(id,tenant_id,pipeline_id,nome,ordem,funcao_comercial,tipo,cor,ativo)','GET',t);
assert.equal((await cat(g)).length,1);assert.equal((await cat(o)).length,1);
const cols=[{nome:'Mapear',funcao_comercial:'Prospecção'},{nome:'Atender',funcao_comercial:'Conexão'},{nome:'Diagnóstico 1',funcao_comercial:'Diagnóstico'},{nome:'Diagnóstico 2',funcao_comercial:'Diagnóstico'},{nome:'Contrato',funcao_comercial:'Venda'}];
const body={p_tenant:ta.id,p_nome:'Operação '+tag,p_etapas:cols};
await denied('iad_pipeline_criar',s,body);await denied('iad_pipeline_criar',o,body);
const p=await rpc('iad_pipeline_criar',g,body);
const pipeline=(await cat(s)).find(x=>x.id===p),es=pipeline.pipeline_etapas.sort((a,b)=>a.ordem-b.ordem);
assert.equal(es.length,5);assert.ok(!(await cat(o)).some(x=>x.id===p));
const route={p_tenant:ta.id,p_campanha:'Campanha '+tag,p_funcao:'Conexão',p_pipeline:p,p_etapa:es[1].id};
await rpc('iad_pipeline_rota_salvar',g,route);await denied('iad_pipeline_rota_salvar',s,route);await denied('iad_pipeline_rota_salvar',o,route);
const id='mp-'+tag;
const contaId='mp-conta-'+tag;
await ok('/rest/v1/contas','POST',service,{id:contaId,tenant_id:ta.id,nome:'Conta teste IaD'});
const payload={id,conta_id:contaId,tenant_id:ta.id,dono_id:seller.id,titulo:'Oportunidade teste',valor:500,etapa:'Conexão',campanha:'Campanha '+tag,eventos:[{titulo:'Resposta real de fixture'}]};
const [created]=await ok('/rest/v1/oportunidades','POST',s,payload);
assert.equal(created.pipeline_id,p);assert.equal(created.etapa_id,es[1].id);assert.equal(created.etapa,payload.etapa);
assert.equal((await ok('/rest/v1/oportunidades?id=eq.'+id,'GET',o)).length,0);
const patch={p_id:id,p_tenant_id:ta.id,p_revisao:created.revisao,p_patch:{pipeline_id:p,etapa_id:es[2].id},p_operation_id:'mp-cas-'+tag};
const [moved]=await rpc('iad_oportunidade_cas_idempotente',s,patch);assert.equal(moved.estado,'ok');
const [again]=await rpc('iad_oportunidade_cas_idempotente',s,patch);assert.equal(again.revisao_atual,moved.revisao_atual);
const [m2]=await rpc('iad_oportunidade_cas',s,{p_id:id,p_tenant_id:ta.id,p_revisao:moved.revisao_atual,p_patch:{pipeline_id:p,etapa_id:es[3].id}});assert.equal(m2.estado,'ok');
const [outside]=await rpc('iad_oportunidade_cas',o,{p_id:id,p_tenant_id:ta.id,p_revisao:m2.revisao_atual,p_patch:{valor:0}});assert.equal(outside.estado,'conflito_ou_inacessivel');
const [saved]=await ok('/rest/v1/oportunidades?id=eq.'+id,'GET',g);
assert.equal(saved.etapa_id,es[3].id);assert.equal(saved.etapa,'Diagnóstico');assert.equal(Number(saved.valor),500);assert.equal(saved.eventos.length,3);
await denied('iad_pipeline_ativar',g,{p_tenant:ta.id,p_pipeline:p,p_revisao:0,p_ativo:false});
const edited=es.map(({id,nome,funcao_comercial,cor})=>({id,nome,funcao_comercial,cor}));edited[3].nome='Diagnóstico final';
assert.equal(Number(await rpc('iad_pipeline_editar',g,{p_tenant:ta.id,p_pipeline:p,p_revisao:0,p_nome:pipeline.nome,p_etapas:edited})),1);
assert.equal((await cat(s)).find(x=>x.id===p).pipeline_etapas.find(x=>x.id===es[3].id).nome,'Diagnóstico final');
const [legacy]=await ok('/rest/v1/oportunidades','POST',service,{id:'legacy-'+tag,tenant_id:ta.id,titulo:'Integração legada',etapa:'Conexão'});
assert.ok(legacy.pipeline_id&&legacy.etapa_id);assert.notEqual(legacy.pipeline_id,p);
console.log('MP_AUTH_HTTP_PASS: 2 tenants, 3 sessões JWT reais, rota, CAS, idempotência, isolamento, edição, persistência e integração legada.');

/* Operação integrada no aplicativo completo, com navegador e Supabase local.
   Nenhuma chamada à produção, nenhuma IA externa, nenhuma credencial real. */
const {chromium}=await import('playwright');
const http=await import('node:http');
const fs=await import('node:fs/promises');
const path=await import('node:path');
const root=process.cwd();
const mime={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
const server=http.createServer(async(req,res)=>{
 try{
  const pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
  if(pathname==='/src/config.js'){res.setHeader('Content-Type','application/javascript');return res.end('window.IADConfig='+JSON.stringify({supabase:{url:base,chave:anon}})+';window.IAD_MULTIPIPELINE_ENABLED=true;window.IADVersao={numero:"MP-local",data:"2026-12-29"};');}
  const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
  if(!file.startsWith(root+path.sep)){res.statusCode=403;return res.end();}
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.setHeader('Cache-Control','no-store');res.end(await fs.readFile(file));
 }catch(e){res.statusCode=404;res.end('Not found');}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const site='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch({headless:true});
 async function login(person){
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width:1440,height:900}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.dismiss());
  await page.route('**/*',r=>{const u=r.request().url();return u.startsWith(site+'/')||u.startsWith(base+'/')?r.continue():r.abort('blockedbyclient')});
  await page.goto(site+'/#/hoje',{waitUntil:'domcontentloaded'});
  await page.locator('#ac-login').fill(person.email);await page.locator('#ac-senha').fill(person.password);
  await page.evaluate(()=>window.App.entrar());
  await page.waitForFunction(()=>window.IADMultiPipeline?.ready()&&window.IADAuth?.atual(),null,{timeout:45000});
  await page.waitForFunction(()=>!!window.IADNuvem.ultimaSincronizacao()||window.IADNuvem.estadoCarga().concluidas===window.IADNuvem.estadoCarga().total,null,{timeout:45000});
  return {page,errors};
 }
 const gm=await login(manager);
 await gm.page.evaluate(()=>{window.App.ir('#/dados');window.App.abaConfig('pipelines')});
 const cfg=gm.page.locator('#iad-multipipeline-config');
 await cfg.locator('strong').filter({hasText:pipeline.nome}).waitFor();
 await cfg.getByRole('button',{name:'+ Novo pipeline',exact:true}).click();
 await cfg.getByLabel('Nome do pipeline',{exact:true}).fill('CRM navegador '+tag);
 await cfg.getByRole('button',{name:'Continuar',exact:true}).click();
 await cfg.getByLabel('Modelo comercial').selectOption('personalizado');
 await cfg.getByRole('button',{name:'Continuar',exact:true}).click();
 await cfg.getByLabel('Nome da etapa 1',{exact:true}).fill('Entrada navegador');
 for(let i=0;i<3;i++)await cfg.getByRole('button',{name:'Continuar',exact:true}).click();
 await cfg.getByRole('button',{name:'Salvar e ativar pipeline',exact:true}).click();
 const newName='CRM navegador '+tag;
 await gm.page.locator('nav.tabs a[data-iad-multipipeline]').filter({hasText:newName}).waitFor({timeout:30000});
 assert.ok((await cat(g)).some(x=>x.nome===newName),'criação pelo aplicativo real não persistiu');
 const sellerUI=await login(seller);
 const page=sellerUI.page;
 await page.locator('nav.tabs a[data-iad-multipipeline]').filter({hasText:pipeline.nome}).click();
 await page.locator('#iad-multipipeline-root').getByRole('button',{name:/Oportunidade teste/}).first().waitFor({timeout:45000});
 await page.locator('#iad-multipipeline-root').getByRole('button',{name:/Kanban/}).click();
 await page.locator('#iad-multipipeline-root').getByRole('button',{name:'Oportunidade teste',exact:true}).waitFor();
 await page.locator('#iad-multipipeline-root').getByRole('button',{name:'Transferir pipeline',exact:true}).waitFor();
 const move=page.getByLabel('Mover Oportunidade teste',{exact:true});
 await move.selectOption(es[2].id);
 await page.waitForFunction(({id,stage})=>window.IADStore.oportunidade(id)?.etapaId===stage,{id,stage:es[2].id});
 let serverConfirmed=false;
 for(let i=0;i<40;i++){
  const [row]=await ok('/rest/v1/oportunidades?id=eq.'+id,'GET',s);
  if(row.etapa_id===es[2].id){serverConfirmed=true;break}
  await new Promise(r=>setTimeout(r,500));
 }
 assert.ok(serverConfirmed,'movimentação pelo App/Store/CAS não confirmada no banco');
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForFunction(({id,stage})=>window.IADMultiPipeline?.ready()&&window.IADStore.oportunidade(id)?.etapaId===stage,{id,stage:es[2].id},{timeout:45000});
 await page.locator('#iad-multipipeline-root').getByRole('button',{name:/Kanban/}).click();
 await page.locator('#iad-multipipeline-root .coluna').nth(2).getByRole('button',{name:'Oportunidade teste',exact:true}).waitFor();
 await page.locator('#iad-multipipeline-root').getByRole('button',{name:/Lista/}).click();
 await page.locator('#iad-multipipeline-root').getByRole('button',{name:/Oportunidade teste/}).first().waitFor();
 await page.locator('#iad-multipipeline-root').getByLabel('Pipeline comercial').selectOption('#/pipeline');
 await page.waitForFunction(()=>location.hash==='#/pipeline');
 await page.getByLabel('Pipeline comercial').selectOption('#/pipeline/'+p);
 await page.locator('#iad-multipipeline-root').getByRole('button',{name:/Oportunidade teste/}).first().waitFor();
 console.log('MP_PARIDADE_PASS: Lista, Kanban, seletor, mudança persistida.');
 // IaD: fluxo real no aplicativo com JWT, PostgREST e banco descartável.
 // Nada é escrito pela proposta nem pela abertura do formulário.
 async function perguntarIad(pg,texto){
  await pg.evaluate(()=>window.App.conversar());
  const dlg=pg.locator('dialog.conversa[open]');
  await dlg.locator('[data-pergunta]').fill(texto);await dlg.locator('[data-pergunta]').press('Enter');
  return dlg;
 }
 // Avatar, acesso global, painel, categorias, catálogo e manual em Chromium real.
 const acesso=page.getByRole('button',{name:'Falar com a IaD',exact:true});
 await acesso.waitFor({state:'visible'});
 await page.waitForFunction(()=>document.querySelector('.chamar-iad img')?.naturalWidth===96);
 await acesso.click();
 let painel=page.locator('dialog.conversa[open]');
 await painel.waitFor();
 await page.waitForFunction(()=>document.querySelector('dialog.conversa[open] .fala-iad img')?.naturalWidth===96);
 assert.match(await painel.locator('[data-contexto-iad]').textContent(),/Tela: Pipeline comercial/);
 assert.equal(await painel.locator('details.iad-grupo').count(),4);
 await painel.locator('[data-atalhos-iad] summary').first().click();
 await painel.locator('details.iad-grupo summary').first().click();
 await painel.locator('[data-intencao="tarefas_hoje"]').click();
 await painel.locator('[data-resposta] .resposta-iad').waitFor();
 await painel.locator('[data-pergunta]').fill('Quais contas e oportunidades entraram hoje?');
 await painel.locator('[data-perguntar]').click();
 await painel.locator('.iad-placares').waitFor();
 assert.equal(await painel.locator('.iad-placar').count(),2);
 assert.equal(await painel.locator('.iad-secao-resposta').count(),2);
 const inp=await painel.locator('[data-pergunta]').boundingBox(),send=await painel.locator('[data-perguntar]').boundingBox();assert.ok(Math.abs(send.y-inp.y)<100,'Envio distante da entrada');
 await painel.locator('.iad-secao-resposta summary').first().click();
 assert.equal(await painel.locator('.iad-secao-resposta').first().getAttribute('open'),null);
 await painel.locator('[data-atalhos-iad] summary').first().click();
 await painel.locator('[data-catalogo-iad]').click();
 await painel.getByText('O que a IaD pode fazer',{exact:true}).waitFor();
 await painel.locator('[data-expandir]').click();
 assert.equal(await painel.locator('[data-expandir]').getAttribute('aria-pressed'),'true');
 await painel.locator('[data-expandir]').click();
 await painel.locator('[data-atalhos-iad] summary').first().click();
 await painel.locator('[data-manual-iad]').click();
 await page.locator('#m-iad-cognitiva').waitFor({state:'attached'});
 assert.match(await page.locator('#m-iad-cognitiva').textContent(),/Transferir oportunidade atual/);
 await page.evaluate(pid=>window.App.ir('#/pipeline/'+pid),p);
 await page.locator('#iad-multipipeline-root').waitFor();
 for(const w of [360,768,1440]){
  await page.setViewportSize({width:w,height:900});await acesso.waitFor({state:'visible'});
  const rect=await acesso.boundingBox();assert.ok(rect.x>=0&&rect.x+rect.width<=w+1,'acesso IaD fora da viewport '+w);
  await acesso.click();painel=page.locator('dialog.conversa[open]');await painel.waitFor();
  const b=await painel.boundingBox();assert.ok(b.x>=-1&&b.x+b.width<=w+1,'painel fora da viewport '+w);
  await painel.locator('[data-fechar]').click();
 }
 console.log('IAD_INTERFACE_AUTH_PASS: avatar decodificado, acesso global, grupos, catálogo, expansão, manual e 360/768/1440px.');
 const tarefaTitulo='Preparar diagnóstico IaD '+tag;
 const tarefasIad=()=>ok('/rest/v1/tarefas?oportunidade_id=eq.'+id,'GET',s);
 let iad=await perguntarIad(page,'Como está este pipeline?');
 await iad.getByText('Oportunidade teste',{exact:true}).waitFor();
 assert.equal(await iad.locator('.iad-placar').count(),4);
 await iad.locator('[data-pergunta]').fill('Quais oportunidades estão em risco?');await iad.locator('[data-perguntar]').click();await iad.getByText('Oportunidades em risco',{exact:true}).waitFor();assert.equal(await iad.locator('.iad-placar').count(),3);
 await iad.locator('[data-pergunta]').fill('O que fazer agora?');await iad.locator('[data-perguntar]').click();await iad.locator('.iad-estruturada .resumo').filter({hasText:'O que fazer agora'}).waitFor();assert.equal(await iad.locator('.iad-placar').count(),2);
 await iad.locator('[data-fechar]').click();
 iad=await perguntarIad(page,'Listar pipelines');
 assert.match(await iad.locator('[data-resposta]').textContent(),/pipelines ativos/);
 iad=await perguntarIad(page,'Preparar tarefa para Oportunidade teste: '+tarefaTitulo);
 await iad.locator('[data-operacao-iad]').waitFor();
 assert.ok(!(await tarefasIad()).some(t=>t.titulo===tarefaTitulo));
 await iad.locator('[data-operacao-iad]').click();
 let formulario=page.locator('dialog[open]').filter({has:page.getByRole('heading',{name:'Nova tarefa',exact:true})});
 await formulario.locator('[name="titulo"]').waitFor();
 assert.equal(await formulario.locator('[name="titulo"]').inputValue(),tarefaTitulo);
 await formulario.getByRole('button',{name:'Cancelar',exact:true}).click();
 assert.ok(!(await tarefasIad()).some(t=>t.titulo===tarefaTitulo));
 iad=await perguntarIad(page,'Preparar tarefa para Oportunidade teste: '+tarefaTitulo);
 await iad.locator('[data-operacao-iad]').click();
 formulario=page.locator('dialog[open]').filter({has:page.getByRole('heading',{name:'Nova tarefa',exact:true})});
 await formulario.locator('[name="titulo"]').waitFor();
 await formulario.getByRole('button',{name:'Salvar',exact:true}).click();
 let gravadas=[];
 for(let i=0;i<40;i++){gravadas=(await tarefasIad()).filter(t=>t.titulo===tarefaTitulo);if(gravadas.length)break;await new Promise(r=>setTimeout(r,500));}
 assert.equal(gravadas.length,1,'tarefa da IaD não confirmada no servidor');
 assert.equal(gravadas[0].tenant_id,ta.id);assert.equal(gravadas[0].oportunidade_id,id);assert.equal(gravadas[0].status,'aberta');
 iad=await perguntarIad(page,'Preparar tarefa para Oportunidade teste: '+tarefaTitulo);
 await iad.getByText(/Já existe uma tarefa aberta/).waitFor();assert.equal(await iad.locator('[data-operacao-iad]').count(),0);
 iad=await perguntarIad(page,'Preparar tarefa para Oportunidade teste: Não gravar proposta obsoleta');
 await iad.locator('[data-operacao-iad]').waitFor();
 await page.evaluate(()=>{const S=window.IADStore;S.semSincronizar(()=>S.salvar());});
 await iad.locator('[data-operacao-iad]').click();
 await iad.getByText(/Contexto ou dados alterados/).waitFor();
 assert.ok(!(await tarefasIad()).some(t=>t.titulo==='Não gravar proposta obsoleta'));
 const novo=(await cat(s)).find(x=>x.nome===newName),destino=novo.pipeline_etapas.find(e=>e.ativo&&e.tipo!=='ganha');
 iad=await perguntarIad(page,'Transferir oportunidade Oportunidade teste');
 await iad.locator('[data-operacao-iad]').click();
 let transferencia=page.locator('dialog[open]').filter({has:page.getByRole('heading',{name:'Transferir oportunidade',exact:true})});
 await transferencia.getByLabel('Pipeline de destino').selectOption(novo.id);
 await transferencia.getByLabel('Etapa de destino').selectOption(destino.id);
 await transferencia.getByRole('button',{name:'Transferir',exact:true}).click();
 let transferida=false;
 for(let i=0;i<40;i++){const [row]=await ok('/rest/v1/oportunidades?id=eq.'+id,'GET',s);if(row.pipeline_id===novo.id&&row.etapa_id===destino.id){assert.equal(Number(row.valor),500);transferida=true;break;}await new Promise(r=>setTimeout(r,500));}
 assert.ok(transferida,'transferência via IaD não confirmada no banco');
 console.log('IAD_OPERACOES_AUTH_PASS: navegação, proposta sem gravação, cancelamento, tarefa persistida, duplicata recusada, revisão obsoleta bloqueada e transferência confirmada.');
 await page.evaluate(()=>{window.App.ir('#/dados');window.App.abaConfig('pipelines')});
 assert.equal(await page.getByRole('button',{name:'Pipelines comerciais',exact:true}).count(),0);
 const third=await login(other);
 await third.page.goto(site+'/#/pipeline/'+p);
 await third.page.getByText('Pipeline indisponível nesta empresa.',{exact:true}).waitFor();
 assert.equal(await third.page.locator('nav.tabs a[data-iad-multipipeline]').count(),0);
 const iadOutro=await perguntarIad(third.page,'Transferir oportunidade Oportunidade teste');
 await iadOutro.getByText(/Não encontrei uma oportunidade aberta/).waitFor();
 assert.equal(await iadOutro.locator('[data-operacao-iad]').count(),0);
 console.log('IAD_OPERACOES_TENANT_PASS: proposta de outra empresa recusada no aplicativo.');
 for(const x of [gm,sellerUI,third]){assert.deepEqual(x.errors,[]);await x.page.close();}
 console.log('MP_APP_BROWSER_AUTH_PASS: aplicação real, gestor, vendedor, terceiro tenant, criação, CAS confirmado no banco e recarga.');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
