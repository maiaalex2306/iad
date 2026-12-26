/* RI-08: replay sintético de importação no navegador real. Nenhum dado de clientes. */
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
   const S=window.IADStore,A=window.IADAuth,N=window.IADNuvem,I=window.IADIntegracoes,Y=window.IADSincronia;
   N.mandaNoAcesso=()=>false;N.configurada=()=>false;
   N.conectado=()=>true;N.haMudancas=()=>!window.__commitOK;
   N.diagnosticoPendenciasCAS=()=>({disponivel:true,quantidade:0});
   Y.temSessao=()=>true;Y.tentarDeNovo=()=>{};
   Y.estado=()=>({situacao:window.__commitOK?(window.__globalPendente?'salvando':'ocioso'):window.__fail?'erro':'salvando',naFila:!window.__commitOK,atrasadas:[],recado:window.__fail?'Falha sintética':''});
   Y.agendar=()=>{};window.__ack=[];window.__commitOK=true;window.__receipts=[];window.__reserved=false;
   const salvar=S.salvar;S.salvar=function(){const r=salvar.apply(S,arguments);if(window.__reserved)window.__commitOK=false;return r;};
   N.puxar=async()=>0;
   N.reconciliarEntregasLH=async(t,ids)=>{if(t!=='tenant-a')throw Error('tenant incorreto');return ids.filter(id=>window.__receipts.includes(id));};
   N.reservarImportacaoLH=async(t,token,grupos)=>{window.__reserved=true;return grupos.map(g=>({i:g.i,estado:'reservado',refs:null}));};
   N.concluirImportacaoLH=async(t,token,grupos)=>{if(!window.__commitOK)return grupos.map(g=>({i:g.i,estado:'sem_prova'}));if(!grupos.every(g=>g.destino==='excluido'||S.obter().oportunidades.some(o=>o.id===g.op&&(o.eventos||[]).some(e=>e.lhRecibo&&g.ids.every(id=>e.lhRecibo.ids.includes(id))))))throw Error('prova específica ausente');window.__reserved=false;window.__receipts.push(...grupos.flatMap(g=>g.ids));return grupos.map(g=>({i:g.i,estado:'concluido'}));};
   I.marcarProcessados=async(ids,strict)=>{if(!window.__commitOK||!ids.every(id=>window.__receipts.includes(id)))throw Error('baixa prematura');window.__ack.push({ids,strict});return {ok:true,removidos:ids.length};};
   const user={id:'lh-v286120-test',nome:'Gestor teste',login:'lh-test',papel:'gestor',ativo:true,tenantId:'tenant-a'};
   const d=S.obter();d.tenants=[{id:'tenant-a',nome:'Empresa A'}];d.usuarios=[user];
   d.contas=[];d.contatos=[];d.oportunidades=[];d.tarefas=[];d.sinais=[];d.notas=[];d.fontes=[];d.tiposTarefa=[];
   A.abrirSessao(user);S.semSincronizar(()=>S.salvar());S.semSincronizar(()=>S.adotarOrfaos());
   const mk=(id,nome,empresa,texto)=>I.normalizar({id,dados:{full_name:nome,organization_1:empresa,profile_url:'https://www.linkedin.com/in/'+id,email:id+'@example.test',phone:'11999999999',my_full_name:'Rosa SDR',campaign:'Campanha Teste',last_received_message_text:'Vocês pretendem modernizar as utilidades?',last_received_message_send_at_iso:'2026-12-08T10:00:00Z',last_sent_message_text:texto,last_sent_message_send_at_iso:'2026-12-09T10:00:00Z'}});
   const quente=mk('lh-quente','Marina Teste','Indústria Alfa','Gostaria de agendar uma reunião.');
   quente.sinaisLocais=[{type:'reuniao',evidence:'Gostaria de agendar uma reunião.'}];
   const frio=mk('lh-frio','Carlos Teste','Indústria Beta','Obrigado pelo contato.');frio.respostaDaIA='neutra';
   const recusa=mk('lh-recusa','Pessoa Teste','Indústria Gama','Não me envie mensagens');
   window.__leads=[quente,frio,recusa];
   window.App.revisarImportacao(window.__leads,'');
  });
  const modal=page.locator('dialog.revisao-ia[open]');
  await modal.waitFor({timeout:15000});
  assert.match(await modal.textContent(),/Nutrição/);
  assert.equal(await modal.locator('[data-lead="0"]').isChecked(),true);
  assert.equal(await modal.locator('[data-lead="1"]').isChecked(),false);
  assert.equal(await modal.locator('[data-lead="2"]').isChecked(),false);
  await modal.getByRole('button',{name:'Confirmar importação'}).click();
  await page.waitForFunction(()=>window.IADStore.obter().oportunidades.length===3,null,{timeout:15000});
  let r=await page.evaluate(()=>({ops:window.IADStore.obter().oportunidades,tasks:window.IADStore.obter().tarefas,ack:window.__ack}));
  assert.equal(r.ack.length,0,'sem baixa antes da confirmação');
  assert.equal(r.ops.filter(x=>x.nutricao).length,2);
  assert.equal(r.ops.filter(x=>!x.nutricao).length,1);
  assert.match(r.ops.find(x=>!x.nutricao).notas,/Marina Teste/);
  assert.match(r.ops.find(x=>!x.nutricao).notas,/lh-quente@example.test/);
  assert.match(r.ops.find(x=>!x.nutricao).notas,/Telefonema/);
  assert.equal(r.tasks.length,2,'opt-out não gera tarefa de contato');
  await page.evaluate(()=>{window.__commitOK=true;window.__globalPendente=true;});
  const inicio=Date.now();
  await page.waitForFunction(()=>window.__ack.length===1,null,{timeout:5000});
  assert.ok(Date.now()-inicio<5000,'não aguardar sincronização global para baixa comprovada');
  await page.evaluate(()=>{window.__globalPendente=false;});
  const ack=await page.evaluate(()=>window.__ack[0]);
  assert.equal(ack.strict,true);
  assert.deepEqual(ack.ids.sort(),['lh-frio','lh-quente','lh-recusa'].sort());
  // A nova fila usa o importador de verdade, mas RPCs e gateway são fixtures.
  await page.evaluate(()=>{
   const N=window.IADNuvem,U=window.IADUI,IA=window.IADIA;
   const conn='fixture-conexao-A';
   N.gestaoRPC=async(name,p)=>{
    if(p.p_tenant!=='tenant-a')throw Error('tenant incorreto');
    if(name==='iad_lh_conexoes_importaveis')return [{id:conn,nome:'Minha conexão',pendentes:1}];
    if(name==='iad_lh_importaveis'&&p.p_conexao===conn)return [{entrega_id:'lh-fila',dados:{id:'lh-fila',dados:{full_name:'Cliente Fila',organization_1:'Indústria Fila',profile_url:'https://linkedin.com/in/lh-fila',email:'fila@example.test',campaign:'Fila SDR',my_full_name:'Rosa SDR',last_received_message_text:'Podemos conversar?',last_received_message_send_at_iso:'2026-12-08T10:00:00Z',last_sent_message_text:'Obrigado pelo contato',last_sent_message_send_at_iso:'2026-12-09T10:00:00Z'}}}];
    throw Error('RPC inesperada '+name);
   };
   const form=U.formulario;
   U.formulario=(title,fields,initial,cb)=>title==='Recebimentos LH da carteira'?cb({conexao:conn}):form(title,fields,initial,cb);
   IA.classificarSegmentos=async()=>({mapa:{0:{resposta:'neutra'}},motivo:'Fixture sem IA paga'});
   N.chamarFuncao=async(name,body)=>{
    if(name!=='lh-conexao'||body.conexao!==conn||body.acao!=='baixar'||!window.__commitOK||!body.ids.every(id=>window.__receipts.includes(id)))throw Error('baixa da fila sem prova');
    window.__ack.push({ids:body.ids,conexao:body.conexao});return {estado:'ok',confirmados:body.ids.length};
   };
   window.App.importarFilaLH();
  });
  await modal.waitFor({timeout:15000});
  assert.equal(await modal.locator('[data-lead="0"]').isChecked(),false);
  await modal.getByRole('button',{name:'Confirmar importação'}).click();
  await page.waitForFunction(()=>window.IADStore.obter().oportunidades.length===4,null,{timeout:15000});
  assert.equal(await page.evaluate(()=>window.__ack.length),1);
  assert.ok(await page.evaluate(()=>window.IADStore.obter().oportunidades.some(o=>o.nutricao&&o.notas.includes('Cliente Fila'))));
  await page.evaluate(()=>{window.__commitOK=true;});
  await page.waitForFunction(()=>window.__ack.length===2,null,{timeout:10000});
  assert.deepEqual(await page.evaluate(()=>window.__ack[1]),{ids:['lh-fila'],conexao:'fixture-conexao-A'});
  console.log('LH_QUEUE_BROWSER_PASS '+JSON.stringify({pipelineAndNutritionReused:true,queueAckOnlyAfterProof:true,originalConnection:true,productionData:false}));
  // Outro lote com falha de sincronização: não deve receber baixa.
  await page.evaluate(()=>{window.__commitOK=true;window.__reserved=false;window.__fail=true;const l={...window.__leads[0],id:'lh-falha',nome:'Outra Pessoa',empresa:'Indústria Delta',linkedin:'https://linkedin.com/in/lh-falha'};window.App.revisarImportacao([l],'');});
  const second=page.locator('dialog.revisao-ia[open]');
  await second.getByRole('button',{name:'Confirmar importação'}).click();
  await page.waitForFunction(()=>window.IADStore.obter().oportunidades.length===5,null,{timeout:10000});
  assert.equal(await page.evaluate(()=>window.__ack.length),2);
  assert.deepEqual(errors,[],'Erros JS inesperados: '+errors.join(' | '));
  console.log('LH_V286120_BROWSER_PASS '+JSON.stringify({pipeline:1,nutricao:2,semBaixaAntes:true,baixaConfirmada:true,erroPreservado:true,productionData:false}));
  await page.close();
 }finally{await browser.close();await new Promise(ok=>server.close(ok));}
})().catch(e=>{console.error('RI08_BROWSER_IMPORT_FAIL',e.stack);process.exitCode=1;server.close();});