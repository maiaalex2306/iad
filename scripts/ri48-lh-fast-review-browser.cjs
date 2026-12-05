/* RI-48: E2E real em Chromium para a revisão rápida de leads LH.
   Ponte e IA totalmente sintéticas. Nenhuma escrita remota. */
'use strict';
const fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript',
 '.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
const server=http.createServer((req,res)=>{
 let url,file;
 try {url=new URL(req.url,'http://127.0.0.1');
  file=path.resolve(root,decodeURIComponent(url.pathname).replace(/^\/+/,''));}
 catch{res.writeHead(400);return res.end();}
 if(url.pathname==='/')file=path.join(root,'index.html');
 if(url.pathname==='/src/config.js'){
  res.writeHead(200,{'content-type':'text/javascript','cache-control':'no-store'});
  return res.end("window.IADConfig={supabase:{url:'',chave:''}};window.IADHomologacao=true;window.IADVersao={numero:'ri48-test',data:'2026-12-05'};");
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
  const page=await browser.newPage({viewport:{width:1365,height:850},serviceWorkers:'block'});
  const errors=[],outside=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>d.dismiss());
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():(outside.push(r.request().url()),r.abort()));
  await page.goto(origin+'/#/pipeline',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.IADStore&&window.IADAuth&&window.App&&window.IADIA&&window.IADIntegracoes,null,{timeout:15000});
  await page.evaluate(()=>{
   const S=window.IADStore,A=window.IADAuth,N=window.IADNuvem;
   N.mandaNoAcesso=()=>false;N.conectado=()=>false;N.configurada=()=>false;
   const user={id:'ri48-test-user',nome:'Gestor de testes',login:'ri48',papel:'gestor',ativo:true,tenantId:'tenant-a'};
   const d=S.obter();
   d.tenants=[{id:'tenant-a',nome:'Indústria A'}];d.usuarios=[user];
   d.contas=[];d.contatos=[];d.oportunidades=[];d.tarefas=[];d.sinais=[];
   d.segmentos=[{id:'seg-test',tenantId:'tenant-a',nome:'Industrial',ativo:true}];
   A.abrirSessao(user);
   S.semSincronizar(()=>S.salvar());
   const leads=Array.from({length:10},(_,i)=>({
    id:'lh-ri48-'+i,nome:'Contato Teste '+i,empresa:'Empresa Sintética '+i,
    cargo:'Gerente de Operações',origem:'lh',
    linkedin:'https://www.linkedin.com/in/ri48-sintetico-'+i,
    conversa:[{nosso:false,de:'Contato Teste '+i,texto:'Tenho interesse em informações técnicas.'}],
    resposta:'Tenho interesse em informações técnicas.'
   }));
   window.__ri48={leads,calls:0,baixas:0};
   window.IADIntegracoes.buscar=async()=>leads.map(l=>({...l}));
   window.IADIntegracoes.marcarProcessados=async()=>{window.__ri48.baixas++;};
   window.IADIA.classificarSegmentos=()=>{window.__ri48.calls++;return new Promise(resolve=>{window.__ri48.resolve=resolve;});};
  });
  // Rede IA permanece sem responder: usuário deve poder continuar sem bloqueio.
  await page.evaluate(()=>window.App.importarLeads('lh'));
  const wait=page.locator('dialog[open] #iad-lh-revisao-rapida');
  await wait.waitFor({timeout:10000});
  assert.equal(await page.locator('dialog.revisao-ia[open]').count(),0,
    'nenhuma importação automática deve ocorrer antes da revisão');
  const t0=Date.now();
  await wait.click();
  const review=page.locator('dialog.revisao-ia[open]');
  await review.waitFor({timeout:10000});
  const elapsed=Date.now()-t0;
  assert.ok(elapsed<1500,'revisão local não pode aguardar o modelo. Levou '+elapsed+'ms');
  let content=await review.textContent();
  assert.match(content,/Revisão imediata escolhida/);
  assert.match(content,/Contato Teste 0/);
  assert.match(content,/Contato Teste 9/);
  assert.equal(await page.locator('dialog[open] #iad-lh-revisao-rapida').count(),0);
  const before=await page.evaluate(()=>({
    opportunities:window.IADStore.obter().oportunidades.length,
    accounts:window.IADStore.obter().contas.length,
    contacts:window.IADStore.obter().contatos.length,
    calls:window.__ri48.calls,baixas:window.__ri48.baixas
  }));
  assert.deepEqual(before,{opportunities:0,accounts:0,contacts:0,calls:1,baixas:0},
   'a revisão rápida nunca grava, nem marca leads processados');
  // Chegada tardia da IA não pode reabrir o modal nem modificar a revisão humana.
  await page.evaluate(()=>window.__ri48.resolve({map:{0:{segmento:'Industrial'}},motivo:'retardataria'}));
  await page.waitForTimeout(170);
  assert.equal(await page.locator('dialog.revisao-ia[open]').count(),1,
    'a conclusão tardia da IA não pode criar segunda revisão');
  content=await review.textContent();
  assert.doesNotMatch(content,/retardataria/);
  assert.equal(await page.evaluate(()=>window.IADStore.obter().oportunidades.length),0);
  assert.deepEqual(errors,[],'não pode haver erros JS: '+errors.join(' | '));
  assert.deepEqual(outside,[],'não deve sair do host de testes');
  // Fluxo aprofundado continua funcionando sem intervenção do modo rápido.
  await page.evaluate(()=>{
   const d=document.querySelector('dialog.revisao-ia');
   if(d){d.close();d.remove();}
   window.IADIA.classificarSegmentos=async leads=>({
    mapa:Object.fromEntries(leads.map((_,i)=>[i,{segmento:'Industrial',confianca:'alta'}])),
    motivo:'classificação IA concluída'
   });
   window.App.importarLeads('lh');
  });
  const reviewIA=page.locator('dialog.revisao-ia[open]');
  await reviewIA.waitFor({timeout:10000});
  await page.waitForFunction(()=>document.querySelector('dialog.revisao-ia[open]')?.textContent?.includes('Contato Teste 0'),null,{timeout:10000});
  assert.equal(await page.locator('#iad-lh-revisao-rapida').count(),0);
  assert.deepEqual(errors,[]);
  console.log('RI48_LH_FAST_REVIEW_PASS '+JSON.stringify({
   leads:10,fastReviewMs:elapsed,aiBlocked:false,
   originalAIMode:true,lateIAIgnored:true,noDatabaseWrites:true,
   noBridgeAck:true,noExternalCalls:true
  }));
  await page.close();
 } finally {
  await browser.close();await new Promise(ok=>server.close(ok));
 }
})().catch(e=>{console.error('RI48_LH_FAST_REVIEW_FAIL',e.stack);process.exitCode=1;server.close();});
