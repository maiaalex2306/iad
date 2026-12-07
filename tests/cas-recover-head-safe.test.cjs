'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const Queue=require('../src/cas-queue.js');
const src=fs.readFileSync('src/nuvem.js','utf8');
const app=fs.readFileSync('src/app.js','utf8');
const a=src.indexOf('  function conciliarCASJaAplicadasSomenteLeitura(');
const b=src.indexOf('  /* P0 CAS: comparar em memoria',a);
assert.ok(a>=0&&b>a,'rotina de recuperação encontrada');
const codigo=src.slice(a,b);
function setup(quantidade, scenario='aplicada'){
  const db=new Map(),storage={getItem:k=>db.get(k)||null,setItem:(k,v)=>db.set(k,v)};
  const fila=Queue.create(storage,{userId:'u1',tenantId:'t1'},async()=>{throw Error('RPC proibida');});
  for(let i=0;i<quantidade;i++)fila.enqueue({userId:'u1',tenantId:'t1',table:'oportunidades',
    recordId:'r'+i,operationId:'op'+i,expectedRevision:1,patch:{etapa:'proposta'}});
  const session={user:{id:'u1'},perfil:{tenant_id:'t1',papel:'gestor'}};
  let gets=0,posts=0;
  const ctx={Promise,Number,String,Array,Object,Error,encodeURIComponent,
    sessao:()=>session,tenantsComFilaCAS:()=>['t1'],filaCASDaSessao:()=>fila,
    diagnosticoPendenciasCAS:()=>({disponivel:true,quantidade:fila.pending().length+fila.pendingAcks().length}),
    chamar:async(path,opcoes)=>{
      gets++;if(opcoes&&opcoes.metodo&&opcoes.metodo!=='GET')posts++;
      if(scenario==='troca'&&gets===1)session.perfil.tenant_id='t2';
      const id=decodeURIComponent(path.match(/id=eq\.([^&]+)/)[1]);
      return [{id,tenant_id:'t1',revisao:2,etapa:scenario==='conflito'?'perdida':'proposta'}];
    }
  };
  vm.createContext(ctx);
  vm.runInContext(codigo,ctx);
  return {ctx,fila,session,reads:()=>gets,posts:()=>posts,storage};
}
test('CAS: 37 operações já aplicadas são conciliadas com prova, sem POST ou perda',async()=>{
 const h=setup(37);
 const r=await h.ctx.conciliarCASJaAplicadasSomenteLeitura();
 assert.equal(r.reconhecidas,37);
 assert.equal(r.recibosConciliados,37);
 assert.equal(r.restantes,0);
 assert.equal(h.fila.pending().length,0);
 assert.equal(h.fila.pendingAcks().length,0);
 assert.equal(h.reads(),74);
 assert.equal(h.posts(),0);
});
test('CAS: primeira operação conflitante mantém todas as 37 edições',async()=>{
 const h=setup(37,'conflito');
 const r=await h.ctx.conciliarCASJaAplicadasSomenteLeitura();
 assert.equal(r.reconhecidas,0);
 assert.equal(r.restantes,37);
 assert.equal(h.fila.pending().length,37);
 assert.match(r.motivo,/Primeira edição/);
 assert.equal(h.posts(),0);
});
test('CAS: alteração de sessão/empresa interrompe sem apagar fila',async()=>{
 const h=setup(2,'troca');
 await assert.rejects(h.ctx.conciliarCASJaAplicadasSomenteLeitura(),/Sessão ou empresa mudou/);
 assert.equal(h.fila.pending().length,2);
});
test('CAS: UI exige confirmação de backup e oferece leitura protegida',()=>{
 assert.match(app,/conciliarCASComprovadas: function/);
 assert.match(app,/você salvou a cópia das edições pendentes/);
 assert.match(app,/Reconhecer automaticamente edições já confirmadas/);
 assert.match(app,/Consultar carteira do servidor \(somente leitura\)/);
 assert.doesNotMatch(codigo,/retomarFilaCASSeguro|\.flush\(|metodo:\s*'POST'|metodo:\s*'DELETE'/);
});


test('startup concilia ACKs novos após recuperar backup, antes de puxar a carteira',async()=>{
 const a=app.indexOf('  function baixarDoServidor() {'),b=app.indexOf('  /* O perfil fica guardado',a);
 assert.ok(a>=0&&b>a);
 let pending=3,attempts=0;const order=[];
 const N={conectado:()=>true,retomarFilaCAS:async()=>{attempts++;order.push('ack');pending=0;},
  diagnosticoPendenciasCAS:()=>({disponivel:true,quantidade:pending}),
  puxar:async()=>{order.push('pull');assert.equal(pending,0);}};
 const ctx={global:{IADNuvem:N},A:{atual:()=>({})},Store:{obter:()=>({oportunidades:[],contas:[]})},Promise,baixando:false,semServidor:'',definirAviso(){},render(){},espelharEmpresaDoServidor(){},colherAberturas(){},pintarEmails(){},tratarSessaoExpirada:()=>false,
 resgatarFilaPendente:async()=>{order.push('recover');pending=3;}};
 vm.runInNewContext(app.slice(a,b)+'globalThis.go=baixarDoServidor;',ctx);
 await ctx.go();assert.equal(attempts,2);assert.deepEqual(order,['ack','recover','ack','pull']);
});
test('startup sem novos ACKs não repete conciliação',async()=>{
 const a=app.indexOf('  function baixarDoServidor() {'),b=app.indexOf('  /* O perfil fica guardado',a);
 let attempts=0,pulls=0;const N={conectado:()=>true,retomarFilaCAS:async()=>{attempts++;},diagnosticoPendenciasCAS:()=>({disponivel:true,quantidade:0}),puxar:async()=>{pulls++;}};
 const ctx={global:{IADNuvem:N},A:{atual:()=>({})},Store:{obter:()=>({oportunidades:[],contas:[]})},Promise,baixando:false,semServidor:'',definirAviso(){},render(){},espelharEmpresaDoServidor(){},colherAberturas(){},pintarEmails(){},tratarSessaoExpirada:()=>false,resgatarFilaPendente:async()=>{}};
 vm.runInNewContext(app.slice(a,b)+'globalThis.go=baixarDoServidor;',ctx);await ctx.go();assert.equal(attempts,1);assert.equal(pulls,1);
});
test('recuperação do backup e sincronização normal não limpam antes de conciliar ACK novo',()=>{
 const sync=fs.readFileSync('src/sincronia.js','utf8');
 const s=app.slice(app.indexOf('      return N.empurrar().then(function(r){'),app.indexOf('      /* Depois de baixar'));
 assert.ok(s.indexOf('N.retomarFilaCAS()')>=0&&s.indexOf('N.retomarFilaCAS()')<s.indexOf('S.limparFila()'));
 const t=sync.slice(sync.indexOf('.then(function () { return N.empurrar(); })'),sync.indexOf("definir('ocioso', '')",sync.indexOf('.then(function () { return N.empurrar(); })')));
 assert.ok(t.indexOf('N.retomarFilaCAS()')>=0&&t.indexOf('N.retomarFilaCAS()')<t.indexOf('return limparFila()'));
});


test('no-op exato na mesma revisão é arquivado sem POST nem recibo fictício',async()=>{
 const h=setup(0);const op={userId:'u1',tenantId:'t1',table:'oportunidades',recordId:'r0',operationId:'noop',expectedRevision:2,patch:{etapa:'proposta'}};
 h.fila.enqueue(op);const r=await h.ctx.conciliarCASJaAplicadasSomenteLeitura();
 assert.equal(r.restantes,0);assert.equal(r.reconhecidas,1);assert.equal(h.reads(),1);assert.equal(h.posts(),0);
 assert.deepEqual(h.fila.archived()[0].operation,op);assert.equal(h.fila.pendingAcks().length,0);
 h.fila.enqueue(op);assert.equal(h.fila.pending().length,0);
});
test('recuperação explícita isola conflito e mantém ordem do mesmo registro',async()=>{
 const h=setup(0);const mk=(id,op,patch,rev=1)=>({userId:'u1',tenantId:'t1',table:'oportunidades',recordId:id,operationId:op,expectedRevision:rev,patch});
 [mk('r0','a',{etapa:'diferente'}),mk('r0','b',{etapa:'proposta'}),mk('r1','c',{etapa:'proposta'}),mk('r2','d',{etapa:'proposta'},2)].forEach(op=>h.fila.enqueue(op));
 const r=await h.ctx.conciliarCASJaAplicadasSomenteLeitura(true);
 assert.equal(r.reconhecidas,2);assert.equal(r.restantes,2);assert.equal(h.posts(),0);
 assert.deepEqual(h.fila.pending().map(x=>x.operationId),['a','b']);
 assert.deepEqual(h.fila.archived().map(x=>x.operation.operationId),['c','d']);
});
test('no-op não aceita NULL normalizado, revisão inferior ou outro tenant',()=>{
 const h=setup(0);const op={userId:'u1',tenantId:'t1',table:'oportunidades',recordId:'r0',operationId:'n',expectedRevision:2,patch:{orientacao:null}};
 h.fila.enqueue(op);for(const remote of [{id:'r0',tenant_id:'t1',revisao:2,orientacao:{}},{id:'r0',tenant_id:'t2',revisao:2,orientacao:null},{id:'r0',tenant_id:'t1',revisao:1,orientacao:null}]){
 assert.equal(h.fila.provaExata(op,remote),false);assert.throws(()=>h.fila.arquivarComprovadaIndependente('n',remote,false));}
 assert.equal(h.fila.pending().length,1);
});
test('falha ao gravar arquivo mantém fila original',()=>{
 const h=setup(1);const op=h.fila.pending()[0];const setter=h.storage.setItem;
 h.storage.setItem=(k,v)=>{if(k.endsWith(':resolved-v1'))throw Error('quota');setter(k,v);};
 assert.throws(()=>h.fila.arquivarComprovadaIndependente(op.operationId,{id:'r0',tenant_id:'t1',revisao:2,etapa:'proposta'},false),/quota/);
 assert.equal(h.fila.pending().length,1);
});


test('conflito de revisão abre recuperação e não tela de conexão',()=>{
 const a=app.indexOf('  function erroDeRecuperacaoCAS('),b=app.indexOf('\n  }',a)+4;
 const fn=vm.runInNewContext(app.slice(a,b)+';erroDeRecuperacaoCAS');
 assert.equal(fn('Conflito de revisão no servidor. 5 registros aguardam resolução'),true);
 assert.equal(fn('Failed to fetch'),false);
 assert.match(app,/ligar\('copia', function \(\) \{ App.exportarIncidenteSync\(\); \}\)/);
});
test('agendador não envia nem grava snapshot durante entrada protegida',()=>{
 const s=fs.readFileSync('src/sincronia.js','utf8'),a=s.indexOf('  function enviar() {'),b=s.indexOf('  function agendar() {',a),c=s.indexOf('  /* Mandar agora',b);
 let calls=0;const ctx={global:{IADEntradaProtegida:true,IADNuvem:{}},temSessao:()=>{calls++;return true;},guardarFila:()=>{calls++;throw Error('backup overwrite');}};
 vm.runInNewContext(s.slice(a,c)+';enviar();agendar();',ctx);assert.equal(calls,0);
});
test('snapshot com recuperação anterior não é restaurado nem enviado',async()=>{
 const a=app.indexOf('  function resgatarFilaPendente() {'),b=app.indexOf('  /* A carteira desce do servidor',a);
 let sends=0,clears=0,restores=0;const N={exportarPendenciasCAS:()=>({historicoResolvidoPreservado:[{operation:{recordId:'r'}}]}),empurrar:()=>{sends++;}},S={filaPendente:async()=>({estado:{oportunidades:[{id:'r'}]}}),marcarNaFila(){},limparFila:()=>{clears++;}};
 const ctx={global:{IADSincronia:S,IADNuvem:N,IADPendencias:{}},Store:{substituir(){restores++;}},Promise};
 vm.runInNewContext(app.slice(a,b)+'globalThis.go=resgatarFilaPendente;',ctx);
 await assert.rejects(ctx.go(),/Backup preservado/);assert.equal(sends+clears+restores,0);
});

test('histórico anterior não bloqueia snapshot posterior à recuperação',async()=>{
 const a=app.indexOf('  function resgatarFilaPendente() {'),b=app.indexOf('  /* A carteira desce do servidor',a);
 let sends=0,clears=0;const estado={contas:[{id:'a'}],oportunidades:[{id:'r'}]};
 const N={exportarPendenciasCAS:()=>({historicoResolvidoPreservado:[{operation:{recordId:'r'},arquivadaEm:'2026-12-07T12:00:00Z'}]}),empurrar:async()=>{sends++;return {enviados:0}}};
 const S={filaPendente:async()=>({quando:'2026-12-07T13:00:00Z',estado}),marcarNaFila(){},limparFila:async()=>{clears++}};
 const ctx={global:{IADSincronia:S,IADNuvem:N,IADPendencias:{}},Store:{obter:()=>estado,semSincronizar:f=>f(),substituir(){}},Promise,U:{data:()=>''},definirAviso(){},render(){}};
 vm.runInNewContext(app.slice(a,b)+'globalThis.go=resgatarFilaPendente;',ctx);
 await ctx.go();assert.equal(sends,1);assert.equal(clears,1);
});
