'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs');
const {chromium}=require('playwright');
(async()=>{
 const server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Offline isolated test</title>');});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true});
 try{
  const context=await browser.newContext(),a=await context.newPage(),b=await context.newPage(),url='http://127.0.0.1:'+server.address().port;
  for(const page of [a,b]){await page.goto(url);await page.addScriptTag({path:'src/pendencias.js'});}
  const first=await a.evaluate(async()=>{
   const p=IADPendencias,s={contas:[{id:'before',tenantId:'A'}]};
   const task=p.guardar(s,'user',[],'A');s.contas[0].id='after';
   const r=await task;return {r,actual:(await p.ler('user','A')).estado.contas[0].id};
  });
  assert.equal(first.actual,'before');
  await b.evaluate(async()=>IADPendencias.guardar({contas:[{id:'other',tenantId:'B'}]},'user',[],'B'));
  const fail=await b.evaluate(async()=>{try{await IADPendencias.guardar({contas:[{id:'collision',tenantId:'A'}]},'user',[],'A');return false;}catch(e){return /Outra aba/.test(e.message);}});
  assert.equal(fail,true);
  assert.equal(await a.evaluate(r=>IADPendencias.limpar('user','A',r),first.r),false);
  const preserved=await a.evaluate(async()=>{
   const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('iad-crm-pendencias',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   const rows=await new Promise((resolve,reject)=>{const r=db.transaction('fila').objectStore('fila').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});db.close();
   return rows.filter(r=>r.estado).map(r=>r.estado.contas[0].id).sort();
  });
  assert.deepEqual(preserved,['before','collision','other']);
  const perf=await a.evaluate(async()=>{
   const p=IADPendencias,s={contas:Array.from({length:10000},(_,i)=>({id:'c'+i,tenantId:'C',nome:'Conta '+i}))};
   const start=performance.now(),receipt=await p.guardar(s,'bench',[],'C');
   const saveMs=performance.now()-start;const readStart=performance.now();const r=await p.ler('bench','C');
   return {saveMs,readMs:performance.now()-readStart,records:r.estado.contas.length,receipt:!!receipt};
  });
  assert.equal(perf.records,10000);assert.ok(perf.receipt);
  console.log('PERF42_REAL_INDEXEDDB_PASS '+JSON.stringify(perf));
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
