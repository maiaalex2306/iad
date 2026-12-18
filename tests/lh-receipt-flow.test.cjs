'use strict';
const {readFileSync}=require('node:fs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const paths=["src/playbook.js","src/store.js","src/engine.js","src/integracoes.js","src/lh-briefing.js","src/app.js"];
const src=Object.fromEntries(paths.map(p=>[p,readFileSync(p,'utf8')]));
const suite=(async function suite(src,crypto,Encoder){
 const out=[];const assert=(x,m)=>{if(!x)throw Error(m||"assert")};const eq=(a,b,m)=>assert(a===b,(m||"different")+": "+JSON.stringify(a)+" != "+JSON.stringify(b));
 const test=async(n,f)=>{try{await f();out.push({n,ok:true})}catch(e){out.push({n,ok:false,error:String(e)})}};
 function env(){
  const calls=[],data=new Map(),user={id:"u1",nome:"Gestor",login:"teste",papel:"gestor",tenantId:"tenant-a",ativo:true},storage={getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)},document={addEventListener(){}},console={log(){},warn(){},error(){}};
  const state={synced:true,reserved:false,fail:false,mode:"reservado",finish:"concluido",change:false,refs:null};
  const w={console,localStorage:storage,sessionStorage:storage,document,crypto,navigator:{locks:{request:async(k,f)=>{calls.push("lock");return f();}}},addEventListener(){},IADAuth:{atual:()=>user,filtros:()=>({tenant:user.tenantId,usuario:"todos"}),porLogin:()=>null},IADViews:new Proxy({},{get:()=>()=>""}),IADUI:{data:s=>String(s||"").slice(0,10).split("-").reverse().join("/")}};
  w.window=w;
  for(const p of ["src/playbook.js","src/store.js","src/engine.js","src/integracoes.js","src/lh-briefing.js","src/app.js"])new Function("window","document","localStorage","console","TextEncoder",src[p])(w,document,storage,console,Encoder);
  const S=w.IADStore;S.obter().tenants=[{id:"tenant-a",nome:"A"},{id:"tenant-b",nome:"B"}];S.obter().usuarios=[user];S.salvar();
  const N=w.IADNuvem={conectado:()=>true,haMudancas:()=>!state.synced,diagnosticoPendenciasCAS:()=>({disponivel:true,quantidade:0}),puxar:async()=>{assert(state.synced,"pull with pending edits");calls.push("pull");return 0;},reservarImportacaoLH:async(t,token,g)=>{calls.push("reserve");assert(g.every(x=>/^[a-f0-9]{64}$/.test(x.key)),"hash");if(state.mode==="reservado"){state.reserved=true;}if(state.change)user.tenantId="tenant-b";return g.map(x=>({i:x.i,estado:state.mode,refs:state.refs}));},concluirImportacaoLH:async(t,token,g)=>{calls.push("finish");assert(g.every(x=>x.destino==="excluido"||state.synced),"finish before sync");return g.map(x=>({i:x.i,estado:state.finish}));}};
  const originalSalvar=S.salvar;S.salvar=function(){const r=originalSalvar.apply(S,arguments);if(state.reserved)state.synced=false;return r;};
  w.IADSincronia={temSessao:()=>true,tentarDeNovo:()=>{calls.push("sync");if(!(state.fail&&state.reserved))state.synced=true;},estado:()=>({situacao:state.synced?"ocioso":"erro",naFila:!state.synced,atrasadas:[],recado:state.synced?"":"falha sintética"})};
  w.IADIntegracoes.marcarProcessados=async(ids,strict)=>{assert(strict===true,"strict ACK");calls.push("ack");return {ok:true,removidos:ids.length};};
  const mk=(id="lh-a",msg="Sim")=>w.IADIntegracoes.normalizar({id,dados:{full_name:"Pessoa Teste",organization_1:"Empresa Teste",my_full_name:"SDR Teste",profile_url:"https://linkedin.com/in/pessoa-teste",campaign:"Campanha",last_received_message_text:"Quer conversar?",last_received_message_send_at_iso:"2026-12-08T10:00:00Z",last_sent_message_text:msg,last_sent_message_send_at_iso:"2026-12-09T10:00:00Z"}});
  const run=(lead=mk(),marked=true,destino="importado")=>w.App.__processarLoteLH([{lead,segmento:"Teste",marcado:marked,destino}],{tenant:"tenant-a",usuario:"u1",antigo:false,balde:""});
  return {w,S,N,user,state,calls,mk,run};
 }
 await test("Reserva -> gravação -> recibo -> baixa",async()=>{const x=env(),r=await x.run();eq(r.importados,1);eq(r.ids[0],"lh-a");assert(x.calls.lastIndexOf("pull")>x.calls.indexOf("reserve"));assert(x.S.obter().oportunidades[0].eventos.some(e=>e.lhRecibo&&e.lhRecibo.ids.includes("lh-a")));assert(x.calls.indexOf("reserve")<x.calls.indexOf("finish"));assert(x.calls.lastIndexOf("sync")<x.calls.indexOf("finish"));assert(x.calls.indexOf("finish")<x.calls.indexOf("ack"));eq(x.S.obter().oportunidades.length,1);});
 await test("Reserva ocupada não cria registro nem dá baixa",async()=>{const x=env();x.state.mode="ocupado";const r=await x.run();eq(r.pendentes,1);eq(x.S.obter().oportunidades.length,0);assert(!x.calls.includes("ack"));});
 await test("Reentrega concluída dá baixa sem duplicar",async()=>{const x=env();x.state.mode="concluido";const r=await x.run();eq(r.jaConcluidos,1);eq(x.S.obter().oportunidades.length,0);assert(x.calls.includes("ack"));assert(!x.calls.includes("finish"));});
 await test("Falha de sincronização preserva entrega; retry não duplica",async()=>{const x=env();x.state.fail=true;let failed=false;try{await x.run()}catch(e){failed=true}assert(failed);assert(!x.calls.includes("finish"));assert(!x.calls.includes("ack"));eq(x.S.obter().oportunidades.length,1);x.state.fail=false;const r=await x.run();eq(r.importados,1);eq(x.S.obter().oportunidades.length,1);eq(x.S.obter().tarefas.length,1);});
 await test("Recibo sem prova mantém webhook",async()=>{const x=env();x.state.finish="sem_prova";const r=await x.run();eq(r.pendentes,1);assert(!x.calls.includes("ack"));});
 await test("Exclusão confirma recibo sem criar oportunidade",async()=>{const x=env();const r=await x.run(x.mk(),false,"excluido");eq(r.ids[0],"lh-a");eq(x.S.obter().oportunidades.length,0);assert(x.calls.indexOf("finish")<x.calls.indexOf("ack"));});
 await test("Troca de tenant após reserva interrompe mutações",async()=>{const x=env();x.state.change=true;let failed=false;try{await x.run()}catch(e){failed=true}assert(failed);eq(x.S.obter().oportunidades.length,0);assert(!x.calls.includes("ack"));});
 await test("Referência anterior não visível fica preservada",async()=>{const x=env();x.state.refs={conta:"oculta",contato:"oculto",op:"oculta"};const r=await x.run();eq(r.pendentes,1);eq(x.S.obter().oportunidades.length,0);assert(!x.calls.includes("ack"));});
 await test("P7 anterior continua bloqueado em nova entrega",async()=>{const x=env();await x.run(x.mk("lh-a","Não me envie mensagens"));const r=await x.run(x.mk("lh-b","Sim"));eq(r.nutridos,1);eq(x.S.obter().tarefas.length,0);assert(x.S.obter().oportunidades[0].nutricao);});
 return out;
});
test('Fluxo seguro LH — integração com contratos simulados',async(t)=>{for(const r of await suite(src,webcrypto,TextEncoder))await t.test(r.n,()=>assert.equal(r.ok,true,r.error));});
