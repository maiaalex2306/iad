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
  if(o.recordId==='registro-conflitante')return {estado:'conflito'};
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

test('cross-tenant restore drains independent queues before surfacing remaining conflicts',async()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const source=fs.readFileSync(require('node:path').join(__dirname,'../src/nuvem.js'),'utf8');
 const start=source.indexOf('  function retomarFilaCAS() {');
 const end=source.indexOf('  /* CAS P0: reenvios simultâneos',start);
 assert.ok(start>0&&end>start,'retomarFilaCAS exported from protected source');
 const disk=storage(),calls=[],reads=[];
 const a=Queue.create(disk,{tenantId:'tenant-a',userId:'admin'},async x=>{
  calls.push(x.tenantId+':'+x.operationId);return {estado:'conflito'};
 });
 const b=Queue.create(disk,{tenantId:'tenant-b',userId:'admin'},async x=>{
  calls.push(x.tenantId+':'+x.operationId);return {estado:'ok',revisao_atual:12};
 });
 a.enqueue(op('a1','record-a','tenant-a','admin',11));
 b.enqueue(op('b1','record-b','tenant-b','admin',11));
 const local=[{id:'record-b',tenantId:'tenant-b',revisao:11}];
 const ctx={
  Promise,Error,String,Number,encodeURIComponent,
  tenantsComFilaCAS:()=>['tenant-a','tenant-b'],
  filaCASDaSessao:tenant=>tenant==='tenant-a'?a:b,
  chamar:async url=>{
   reads.push(url);
   if(!url.includes('tenant_id=eq.tenant-b'))throw Error('Cross-tenant read');
   return [{id:'record-b',tenant_id:'tenant-b',tenantId:'tenant-b',revisao:12}];
  },
  paraApp:r=>r,
  Store:{obter:()=>({oportunidades:local}),memorizarRevisoesRemotas:()=>{}}
 };
 vm.runInNewContext(source.slice(start,end)+'globalThis.go=retomarFilaCAS;',ctx);
 await assert.rejects(ctx.go(),/Conflito de revisão no servidor/);
 assert.deepEqual(calls,['tenant-a:op-a1','tenant-b:op-b1']);
 assert.equal(a.pending().length,1);
 assert.equal(b.pending().length,0);
 assert.equal(b.pendingAcks().length,0,'second tenant ACK reconciled');
 assert.equal(local[0].revisao,12);
 assert.equal(reads.length,1);
});
test('legacy flush remains fail-closed for unaffected consumers',async()=>{
 const disk=storage(),seen=[];
 const q=Queue.create(disk,{tenantId:'tenant-a',userId:'user-a'},async x=>{
  seen.push(x.operationId);
  return x.operationId==='op-1'?{estado:'conflito'}:{estado:'ok',revisao_atual:5};
 });
 q.enqueue(op(1,'a'));q.enqueue(op(2,'b'));
 const r=await q.flush();
 assert.equal(r.blocked,true);
 assert.deepEqual(seen,['op-1']);
 assert.equal(q.pending().length,2);
});

test('ambiguous conflict or record inaccessible cannot release independent pending writes',async()=>{
 const disk=storage(),seen=[];
 const q=Queue.create(disk,{tenantId:'tenant-a',userId:'user-a'},async x=>{
  seen.push(x.operationId);
  return x.operationId==='op-1'?{estado:'conflito_ou_inacessivel'}:{estado:'ok',revisao_atual:5};
 });
 q.enqueue(op(1,'registro-a'));q.enqueue(op(2,'registro-b'));
 const r=await q.flushIndependentes();
 assert.equal(r.blocked,true);
 assert.equal(r.reason,'conflito_ou_inacessivel');
 assert.deepEqual(seen,['op-1'],'no independent writes before proof of authenticated revision');
 assert.equal(q.pending().length,2);
});

test('ACK de sucesso sem revisão numérica monotônica nunca remove uma edição',async()=>{
 for(const revision of [undefined,null,4,'n/a',Number.MAX_SAFE_INTEGER+1]){
  const disk=storage();
  const q=Queue.create(disk,{tenantId:'tenant-a',userId:'user-a'},async()=>({estado:'ok',revisao_atual:revision}));
  q.enqueue(op('invalid','record-a','tenant-a','user-a',4));
  await assert.rejects(q.flushIndependentes(),/ACK sem revisão válida/);
  assert.equal(q.pending().length,1,'operação sem prova precisa permanecer');
  assert.equal(q.pendingAcks().length,0,'recibo não pode ser fabricado');
 }
});

test('ACK igual à revisão só reconhecido mediante prova remota integral autorizada',async()=>{
 for(const proof of [null,{id:'other',tenant_id:'tenant-a',revisao:4,etapa:'proposta-1'},{id:'a',tenant_id:'tenant-b',revisao:4,etapa:'proposta-1'},{id:'a',tenant_id:'tenant-a',revisao:4,etapa:'divergente'},{id:'a',tenant_id:'tenant-a',revisao:null,etapa:'proposta-1'}]){
  const q=Queue.create(storage(),{tenantId:'tenant-a',userId:'user-a'},async()=>({estado:'ok',revisao_atual:4,provaRemota:proof}));
  q.enqueue(op(1,'a'));await assert.rejects(q.flushIndependentes(),/ACK sem revisão válida/);assert.equal(q.pending().length,1);
 }
 const q=Queue.create(storage(),{tenantId:'tenant-a',userId:'user-a'},async()=>({estado:'ok',revisao_atual:4,provaRemota:{id:'a',tenant_id:'tenant-a',revisao:4,etapa:'proposta-1'}}));
 q.enqueue(op(1,'a'));assert.equal((await q.flushIndependentes()).sent,1);assert.equal(q.pending().length,0);assert.equal(q.pendingAcks().length,1);
});
test('ACK legado NULL orientação preserva valor remoto somente com recibo e prova',async()=>{
 const q=Queue.create(storage(),{tenantId:'tenant-a',userId:'user-a'},async()=>({estado:'ok',revisao_atual:4,provaRemota:{id:'a',tenant_id:'tenant-a',revisao:4,orientacao:{preservada:true}}}));
 q.enqueue({...op(1,'a'),patch:{orientacao:null}});assert.equal((await q.flushIndependentes()).sent,1);assert.equal(q.pendingAcks().length,1);
});

function importFixture(){
 const dims=Object.fromEntries(['problema','prioridade','impacto','criterios','stakeholders','consenso','risco','processo'].map(k=>[k,0]));
 const patch={gate_liberado_por:null,dims,eventos:[{id:'e1',tipo:'sistema',titulo:'Insight comercial: formulado'},{id:'e2',tipo:'decision',canal:'LinkedIn'},{id:'e3',tipo:'sistema',titulo:'Conversa no LinkedIn com exemplo'}],snapshots:[{data:'2026-12-01',iad:0,dims}],proximo_compromisso:null,desfecho:null,nutricao:null,historico_nutricao:null,orientacao:null,quadro:null};
 const x={...op(1,'a','tenant-a','user-a',0),operationId:'cas-123-a',patch};
 const r={...JSON.parse(JSON.stringify(patch)),id:'a',tenant_id:'tenant-a',revisao:4,historico_nutricao:[],orientacao:{},desfecho:{status:'posterior'}};
 r.eventos.push({id:'e4',tipo:'posterior'});return {x,r};
}
test('importação legada comprovada é arquivada sem POST e preserva eventos posteriores',()=>{
 const {x,r}=importFixture();const q=Queue.create(storage(),{tenantId:'tenant-a',userId:'user-a'},async()=>{throw Error('POST proibido');});
 q.enqueue(x);assert.equal(q.provaImportacaoLegada(x,r,false),false);
 assert.equal(q.provaImportacaoLegada(x,r,true),true);
 assert.equal(q.arquivarImportacaoComprovada(x.operationId,r,true).arquivada,true);
 assert.equal(q.pending().length,0);assert.equal(q.pendingAcks().length,0);assert.deepEqual(q.archived()[0].operation,x);
 q.enqueue(x);assert.equal(q.pending().length,0);
});
test('importação parcial, alterada, fora do tenant ou edição real jamais arquivada',()=>{
 const {x,r}=importFixture();const q=Queue.create(storage(),{tenantId:'tenant-a',userId:'user-a'},async()=>{throw Error('POST proibido');});q.enqueue(x);
 for(const bad of [{...r,tenant_id:'other'},{...r,eventos:r.eventos.slice(1)},{...r,snapshots:[]},{...r,dims:{...r.dims,risco:1}},{...r,revisao:null},{...r,eventos:[...r.eventos,{...r.eventos[0]}]}]){
  assert.equal(q.provaImportacaoLegada(x,bad,true),false);assert.throws(()=>q.arquivarImportacaoComprovada(x.operationId,bad,true));
 }
 assert.equal(q.provaImportacaoLegada({...x,patch:{...x.patch,valor:7}},r,true),false);
 assert.equal(q.pending().length,1);assert.equal(q.archived().length,0);
});
test('importação de revisão zero comprovada sem recibo é arquivada sem escrita',()=>{
 const {x,r}=importFixture();const same={...r,revisao:0,desfecho:null,eventos:x.patch.eventos};
 const q=Queue.create(storage(),{tenantId:'tenant-a',userId:'user-a'},async()=>{throw Error('POST proibido');});q.enqueue(x);
 assert.equal(q.provaImportacaoLegada(x,same,true),true);
 q.arquivarImportacaoComprovada(x.operationId,same,true);assert.equal(q.pending().length,0);
});

test('adapter refuses to POST a legacy initialization patch even with compatible revision',async()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const source=fs.readFileSync('src/nuvem.js','utf8'),start=source.indexOf('  function filaCASDaSessao(tenantId) {'),end=source.indexOf('  function enfileirarEdicaoCAS(op) {',start);
 const {x}=importFixture();let posts=0;
 const ctx={global:{IADCAS:{},IADCASQueue:Queue,localStorage:storage()},sessao:()=>({user:{id:'user-a'},perfil:{tenant_id:'tenant-a',papel:'gestor'}}),chamar:async()=>{posts++;throw Error('POST prohibited');},Promise,Error,Array,Number,String,encodeURIComponent};
 vm.runInNewContext(source.slice(start,end)+'globalThis.make=filaCASDaSessao;',ctx);
 const q=ctx.make('tenant-a');q.enqueue(x);
 const r=await q.flushIndependentes();assert.equal(r.reason,'importacao_legada_pendente');assert.equal(posts,0);assert.equal(q.pending().length,1);
});
