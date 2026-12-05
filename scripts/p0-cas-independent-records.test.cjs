'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Queue=require('../src/cas-queue.js');

function storage(){
 const map=new Map();
 return {
  getItem:k=>map.get(k)??null,
  setItem:(k,v)=>map.set(k,String(v)),
  removeItem:k=>map.delete(k),
  dump:()=>new Map(map)
 };
}
function op(n,record,tenant='tenant-a',user='user-a',rev=4){
 return {table:'oportunidades',tenantId:tenant,userId:user,
  recordId:record,expectedRevision:rev,operationId:'op-'+n,
  patch:{etapa:'proposta-'+n}};
}
test('seis operações: um registro em conflito não bloqueia outros; mesma oportunidade mantém ordem',async()=>{
 const disk=storage(),sent=[];
 const q=Queue.create(disk,{tenantId:'tenant-a',userId:'user-a'},async o=>{
  sent.push(o.operationId);
  if(o.recordId==='registro-conflitante')return {estado:'conflito_ou_inacessivel'};
  return {estado:'ok',revisao_atual:o.expectedRevision+1};
 });
 const all=[op(1,'registro-conflitante'),op(2,'registro-b'),op(3,'registro-c'),
  op(4,'registro-conflitante'),op(5,'registro-d'),op(6,'registro-e')];
 all.forEach(o=>q.enqueue(o));
 const r=await q.flushIndependentes();
 assert.equal(r.sent,4); assert.equal(r.blocked,true);
 assert.equal(r.gruposBloqueados,1);
 assert.deepEqual(sent,['op-1','op-2','op-3','op-5','op-6']);
 assert.deepEqual(q.pending().map(o=>o.operationId),['op-1','op-4']);
 assert.equal(q.pendingAcks().length,4);
 assert.equal(q.pendingAcks()[0].operation.operationId,'op-2');
});
test('operações da mesma oportunidade respeitam a ordem mesmo quando primeira falha',async()=>{
 const calls=[];const disk=storage();let conflict=true;
 const q=Queue.create(disk,{tenantId:'tenant-a',userId:'user-a'},async x=>{
  calls.push(x.operationId);
  if(x.recordId==='registro-a'&&conflict)return {estado:'conflito'};
  return {estado:'ok',revisao_atual:x.expectedRevision+1};
 });
 q.enqueue(op(1,'registro-a'));
 q.enqueue(op(2,'registro-a'));
 q.enqueue(op(3,'registro-b'));
 await q.flushIndependentes();
 assert.deepEqual(calls,['op-1','op-3']);
 assert.deepEqual(q.pending().map(x=>x.operationId),['op-1','op-2']);
 conflict=false;
 const r=await q.flushIndependentes();
 assert.equal(r.sent,2);
 assert.deepEqual(calls,['op-1','op-3','op-1','op-2']);
 assert.equal(q.pending().length,0);
});
test('falha de rede ou autenticação não pode virar conflito nem liberar operação seguinte',async()=>{
 const disk=storage(),seen=[];
 const q=Queue.create(disk,{tenantId:'tenant-a',userId:'user-a'},async x=>{
  seen.push(x.operationId);throw Error('Sem rede');});
 q.enqueue(op(1,'a'));q.enqueue(op(2,'b'));
 await assert.rejects(q.flushIndependentes(),/Sem rede/);
 assert.deepEqual(seen,['op-1']);
 assert.equal(q.pending().length,2);
 assert.equal(q.pendingAcks().length,0);
});
test('tenant e usuário permanecem isolados no journal CAS',async()=>{
 const disk=storage(),calls=[];
 const qa=Queue.create(disk,{tenantId:'tenant-a',userId:'user-a'},async x=>{
  calls.push(x.tenantId+':'+x.operationId);return {estado:'ok',revisao_atual:5};
 });
 const qb=Queue.create(disk,{tenantId:'tenant-b',userId:'user-b'},async x=>{
  calls.push(x.tenantId+':'+x.operationId);return {estado:'ok',revisao_atual:5};
 });
 qa.enqueue(op(1,'registro-a'));qb.enqueue(op(2,'registro-b','tenant-b','user-b'));
 await qa.flushIndependentes();
 assert.deepEqual(calls,['tenant-a:op-1']);
 assert.equal(qb.pending().length,1);
 assert.throws(()=>qa.enqueue(op(3,'outro','tenant-b','user-b')),/outra sessão/);
 await qb.flushIndependentes();
 assert.equal(qb.pending().length,0);
});
test('ack gravado antes de remoção recupera interrupção sem reenviar RPC',async()=>{
 const raw=storage();let fail=true,sendCount=0;
 const disk={
  getItem:k=>raw.getItem(k),
  setItem:(k,v)=>{
   if(fail&&k.endsWith(':user-a')&&String(v)==='[]') {
    fail=false;throw Error('interrompido após ACK');
   }
   raw.setItem(k,v);
  }
 };
 const sender=async()=>{sendCount++;return {estado:'ok',revisao_atual:5};};
 const q=Queue.create(disk,{tenantId:'tenant-a',userId:'user-a'},sender);
 q.enqueue(op(1,'registro-a'));
 await assert.rejects(q.flushIndependentes(),/interrompido/);
 assert.equal(q.pending().length,1);
 assert.equal(q.pendingAcks().length,1);
 const reopened=Queue.create(disk,{tenantId:'tenant-a',userId:'user-a'},sender);
 const r=await reopened.flushIndependentes();
 assert.equal(r.sent,1);
 assert.equal(sendCount,1,'ACK idempotente não deve repetir RPC');
 assert.equal(reopened.pending().length,0);
 assert.equal(reopened.pendingAcks().length,1);
});
test('duas instâncias na mesma aba compartilham voo por usuário/empresa',async()=>{
 const disk=storage();let calls=0;
 const send=async()=>{calls++;await new Promise(r=>setImmediate(r));return {estado:'ok',revisao_atual:5};};
 const a=Queue.create(disk,{tenantId:'tenant-a',userId:'user-a'},send);
 const b=Queue.create(disk,{tenantId:'tenant-a',userId:'user-a'},send);
 a.enqueue(op(1,'registro-a'));
 const [r1,r2]=await Promise.all([a.flushIndependentes(),b.flushIndependentes()]);
 assert.equal(calls,1);
 assert.equal(r1.sent,1);assert.equal(r2.sent,1);
});
test('142 operações independentes não ficam atrás de um único registro em conflito',async()=>{
 const disk=storage();let sent=0;
 const q=Queue.create(disk,{tenantId:'tenant-a',userId:'user-a'},async x=>{
  if(x.recordId==='blocked')return {estado:'conflito'};
  sent++;return {estado:'ok',revisao_atual:5};
 });
 for(let i=0;i<142;i++)q.enqueue(op(i,i===0?'blocked':'record-'+i));
 const r=await q.flushIndependentes();
 assert.equal(sent,141);assert.equal(r.sent,141);
 assert.deepEqual(q.pending().map(x=>x.operationId),['op-0']);
 assert.equal(q.pendingAcks().length,141);
});
