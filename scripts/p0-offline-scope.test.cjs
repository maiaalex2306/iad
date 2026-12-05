'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('src/pendencias.js','utf8');
function disk(){
 const rows=new Map();let seq=0,chain=Promise.resolve();
 const db={transaction(){
  let pending=0,started=false,finish;const tx={};
  const barrier=new Promise(r=>finish=r),old=chain;chain=chain.then(()=>barrier);
  const op=fn=>{const req={};pending++;old.then(()=>{req.result=fn();req.onsuccess?.();pending--;if(!pending&&!started){started=true;Promise.resolve().then(()=>{tx.oncomplete?.();finish();});}});return req;};
  tx.objectStore=()=>({get:k=>op(()=>rows.get(k)),put:r=>{rows.set(r.id,JSON.parse(JSON.stringify(r)));},delete:k=>rows.delete(k)});
  return tx;
 }};
 const indexedDB={open:()=>{const r={};Promise.resolve().then(()=>{r.result=db;r.onsuccess();});return r;}};
 const boot=()=>{const w={indexedDB,crypto:{randomUUID:()=>String(++seq)}};vm.runInNewContext(src,{window:w,indexedDB,Promise,Date,Math,Map,JSON,encodeURIComponent});return w.IADPendencias;};
 return {rows,boot};
}
const state=(t,id)=>({contas:[{id,tenantId:t}],contatos:[],oportunidades:[],tarefas:[]});
test('escopo usuario/tenant e ACK da geração exata',async()=>{
 const d=disk(),p=d.boot();
 const a=await p.guardar(state('a','one'),'u',[],'a');
 const b=await p.guardar(state('b','two'),'u',[],'b');
 await p.guardar(state('a','three'),'v',[],'a');
 assert.equal((await p.ler('u','a')).estado.contas[0].id,'one');
 assert.equal((await p.ler('u','b')).estado.contas[0].id,'two');
 assert.equal((await p.ler('v','a')).estado.contas[0].id,'three');
 assert.equal(await p.limpar('u','a',b),false);
 const next=await p.guardar(state('a','new'),'u',[],'a');
 assert.equal(await p.limpar('u','a',a),false);
 assert.equal(await p.limpar('u','a',next),true);
 assert.ok(await p.ler('u','b'));assert.ok(await p.ler('v','a'));
});
test('duas abas preservam cópias conflitantes',async()=>{
 const d=disk(),p=d.boot(),q=d.boot();
 const first=await p.guardar(state('a','one'),'u',[],'a');
 await assert.rejects(q.guardar(state('a','two'),'u',[],'a'),/Outra aba/);
 assert.deepEqual(Array.from(d.rows.values()).filter(r=>r.estado).map(r=>r.estado.contas[0].id).sort(),['one','two']);
 await assert.rejects(p.ler('u','a'),/concorrentes/);
 assert.equal(await p.limpar('u','a',first),false);
});
test('legado preservado e escopo comprovado antes de recuperar',async()=>{
 const d=disk();d.rows.set('unica',{id:'unica',donoId:'u',quando:'old',estado:state('a','old')});
 const p=d.boot();await assert.rejects(p.ler('u','b'),/legada/);assert.equal(await p.ler('v','a'),null);
 const r=await p.ler('u','a');assert.equal(r.estado.contas[0].id,'old');
 assert.equal(await p.limpar('u','b',{id:r.id,geracao:r.quando}),false);
 assert.equal(await p.limpar('u','a',{id:r.id,geracao:r.quando}),true);
 assert.equal(d.rows.size,0);
});
test('sem identidade não grava nem apaga',async()=>{
 const p=disk().boot();assert.equal(await p.guardar(state('a','x'),'u',[],''),false);assert.equal(await p.limpar('u','a'),false);
});
test('snapshot capturado antes de mutação posterior',async()=>{
 const d=disk(),p=d.boot(),s=state('a','before');
 const save=p.guardar(s,'u',[],'a');s.contas[0].id='after';
 await save;assert.equal((await p.ler('u','a')).estado.contas[0].id,'before');
});
