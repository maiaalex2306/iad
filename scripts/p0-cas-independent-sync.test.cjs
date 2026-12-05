'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'../src/sincronia.js'),'utf8');

function scenario(mode,opts={}){
 const counters={saves:0,clears:0,pushes:0,cas:0,timers:0};
 const mock={
  IADStore:{
   obter:()=>({contas:[{id:'account-1'}],contatos:[],oportunidades:[],tarefas:[]}),
   exportarBasesRemotasPendentes:()=>[]
  },
  IADPendencias:{
   disponivel:()=>true,
   guardar:async()=>{counters.saves++;return true;},
   limpar:async()=>{counters.clears++;return true;}
  },
  IADAuth:{atual:()=>({id:'user-a',tenantId:'tenant-a'})},
  IADNuvem:{
   sessao:()=>({user:{id:'user-a'},perfil:{tenant_id:'tenant-a'}}),
   conectado:()=>true,haMudancas:()=>!opts.noChanges,
   diagnosticoPendenciasCAS:()=>({disponivel:true,quantidade:opts.pendingCAS||0}),
   precisaRenovar:()=>false,
   retomarFilaCAS:async()=>{
    counters.cas++;
    if(mode==='conflict')throw Error('Conflito de revisão no servidor. 1 registro pendente.');
    if(mode==='network')throw Error('Falha de rede, HTTP 0');
    return {sent:2};
   },
   empurrar:async()=>{counters.pushes++;return {atrasadas:[]};}
  }
 };
 const ctx={window:mock,Promise,Error,Date,Math,
  setTimeout:()=>{counters.timers++;return counters.timers;},clearTimeout:()=>{}};
 vm.runInNewContext(code,ctx,{filename:'src/sincronia.js'});
 return {sync:mock.IADSincronia,counters};
}
async function drain(){
 for(let i=0;i<15;i++)await new Promise(resolve=>setImmediate(resolve));
}
test('CAS conflict allows independent table sync but MUST preserve local offline backup',async()=>{
 const x=scenario('conflict');
 x.sync.enviar();await drain();
 assert.equal(x.counters.cas,1);
 assert.equal(x.counters.pushes,1,'unrelated tables must keep sending');
 assert.equal(x.counters.clears,0,'failed CAS must not clear IndexedDB');
 assert.equal(x.sync.estado().situacao,'erro');
 assert.ok(x.sync.estado().naFila,'protected offline queue remains visible');
 assert.match(x.sync.estado().recado,/Conflito de revisão no servidor/);
});
test('network or 401 error prevents unrelated sync and keeps backup',async()=>{
 const x=scenario('network');
 x.sync.enviar();await drain();
 assert.equal(x.counters.pushes,0,'network failure is not a safe CAS conflict');
 assert.equal(x.counters.clears,0);
 assert.equal(x.sync.estado().situacao,'erro');
});
test('complete ACK of CAS and independent tables clears backup only after confirmation',async()=>{
 const x=scenario('success');
 x.sync.enviar();await drain();
 assert.equal(x.counters.cas,1);assert.equal(x.counters.pushes,1);
 assert.equal(x.counters.clears,1);
 assert.equal(x.sync.estado().situacao,'ocioso');
 assert.equal(x.sync.estado().naFila,false);
});

test('CAS pendente impede limpeza de backup mesmo quando Store não apresenta diff',async()=>{
 const x=scenario('conflict',{noChanges:true,pendingCAS:2});
 x.sync.enviar();await drain();
 assert.equal(x.counters.clears,0,'no diff cannot drop protected pending CAS backup');
 assert.ok(x.counters.saves>=1);
 assert.equal(x.sync.estado().situacao,'erro');
});
