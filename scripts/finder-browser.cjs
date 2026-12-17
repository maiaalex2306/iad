/* Cadastro Finder no Chromium com API simulada. Nenhum dado de clientes. */
'use strict';
const fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript',
 '.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1');
 let file;try{file=path.resolve(root,decodeURIComponent(url.pathname).replace(/^\/+/,''));}
 catch{res.writeHead(400);return res.end();}
 if(url.pathname==='/')file=path.join(root,'index.html');
 if(url.pathname==='/src/config.js'){
  res.writeHead(200,{'content-type':'text/javascript','cache-control':'no-store'});
  return res.end("window.IADConfig={supabase:{url:'',chave:''}};window.IADHomologacao=true;window.IAD_RI_ENABLED=true;window.IADVersao={numero:'ri08-staging',data:'2026-11-06'};");
 }
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){
  res.writeHead(404);return res.end('Not found');
 }
 res.writeHead(200,{'content-type':mime[path.extname(file)]||'application/octet-stream','cache-control':'no-store'});
 fs.createReadStream(file).pipe(res);
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:850},serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>d.dismiss());
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await page.goto(origin+'/#/hoje',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.IADStore&&window.IADAuth&&window.App&&window.IADNuvem,
   null,{timeout:15000});
  await page.evaluate(()=>{
   const S=window.IADStore,A=window.IADAuth,N=window.IADNuvem,Y=window.IADSincronia;
   N.mandaNoAcesso=()=>false;N.configurada=()=>false;N.conectado=()=>true;N.haMudancas=()=>false;
   N.diagnosticoPendenciasCAS=()=>({disponivel:true,quantidade:0});
   Y.temSessao=()=>true;Y.tentarDeNovo=()=>{};Y.estado=()=>({situacao:'ocioso',naFila:false,atrasadas:[]});Y.agendar=()=>{};
   const user={id:'fixture-manager',nome:'Gestor Teste',login:'fixture',papel:'gestor',ativo:true,tenantId:'tenant-a'};
   const d=S.obter();d.tenants=[{id:'tenant-a',nome:'Empresa A'}];d.usuarios=[user];d.contas=[];d.contatos=[];d.oportunidades=[];d.tarefas=[];
   A.abrirSessao(user);S.semSincronizar(()=>S.salvar());
   N.sessao=()=>({user:{id:A.atual()?.id}});N.puxar=async()=>0;
   window.__finders=[];window.__reads=0;
   N.listarFinders=async(offset,busca)=>{window.__reads++;return window.__finders.filter(x=>x.nome.toLowerCase().includes(busca.toLowerCase())).slice(offset,offset+101);};
   N.empresasParaFinders=async()=>[{id:'tenant-a',nome:'Empresa A'}];
   N.salvarFinder=async(id,data)=>{if(id){const f=window.__finders.find(x=>x.id===id);Object.assign(f,data);return f;}const f={...data,id:'finder-'+(window.__finders.length+1),tenants:{nome:'Empresa A'}};window.__finders.push(f);return f;};
   N.gestaoRPC=async()=>[];location.hash='#/dados';
  });
  const tab=page.getByRole('button',{name:'Finders',exact:true});
  await tab.waitFor({timeout:15000});
  assert.equal(await page.evaluate(()=>window.__reads),0,'no eager query');
  const t=Date.now();await tab.click();
  await page.getByText('Nenhum Finder encontrado.').waitFor();
  const openMs=Date.now()-t;
  await page.getByRole('button',{name:'+ Novo Finder',exact:true}).click();
  let dlg=page.locator('dialog[open]');await dlg.waitFor();
  await dlg.locator('[name="tipo"]').selectOption('PJ');
  await dlg.locator('[name="nome"]').fill('Empresa parceira teste');
  await dlg.locator('[name="email"]').fill('finder@example.test');
  await dlg.locator('button[value="ok"]').click();
  await page.getByText('Empresa parceira teste',{exact:true}).waitFor();
  await page.locator('[data-finder-editar]').click();dlg=page.locator('dialog[open]');await dlg.waitFor();
  await dlg.locator('[name="ativo"]').selectOption('false');
  await dlg.locator('button[value="ok"]').click();
  await page.getByRole('cell',{name:'Inativo',exact:true}).waitFor();
  const r=await page.evaluate(()=>({finders:window.__finders.length,ativo:window.__finders[0].ativo,reads:window.__reads,ops:window.IADStore.obter().oportunidades.length}));
  assert.equal(r.finders,1);assert.equal(r.ativo,false);assert.equal(r.ops,0);
  await page.evaluate(()=>{const A=window.IADAuth,S=window.IADStore;const u={...A.atual(),id:'seller-fixture',papel:'usuario'};S.obter().usuarios.push(u);A.abrirSessao(u);window.App.abaConfig('finders');});
  await tab.waitFor({state:'hidden'});assert.equal(await page.locator('#finders-nuvem').count(),0);
  assert.deepEqual(errors,[],'Erros JS: '+errors.join(' | '));
  console.log('FINDER_BROWSER_PASS '+JSON.stringify({create:true,edit:true,deactivate:true,sellerHidden:true,openMs,reads:r.reads,synthetic:true}));
  await page.close();
 }finally{await browser.close();await new Promise(ok=>server.close(ok));}
})().catch(e=>{console.error('FINDER_BROWSER_FAIL',e.stack);process.exitCode=1;server.close();});
