'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../src/nuvem.js'),'utf8');
function boot(src,n,bad){
 const tenant='d1111111-1111-4111-8111-111111111111', user='user-a';
 const mem=new Map();
 const key='iad-crm:nuvem-sessao:v1';
 mem.set(key,JSON.stringify({access_token:'synthetic',user:{id:user},perfil:{tenant_id:tenant,papel:'gestor'}}));
 const localStorage={getItem:k=>mem.get(k)||null,setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)};
 const state={contas:Array.from({length:n},(_,i)=>({id:'c'+i,tenantId:tenant,nome:i===bad?null:'Conta '+i})),contatos:[],oportunidades:[],tarefas:[],produtos:[],segmentos:[],tiposTarefa:[],fontes:[],sinais:[],notas:[]};
 const Store={obter:()=>state,exclusoesPendentes:()=>[],esquecerExclusoes(){}};
 const win={IADStore:Store,IADConfig:{supabase:{url:'https://homolog.supabase.co',chave:'sb_publishable_test'}},IADCAS:{},IADCASQueue:{create:()=>({pending:()=>[]})}};
 new Function('window','localStorage',src)(win,localStorage);
 const N=win.IADNuvem, remote=new Map(),calls=[];
 let mode=null,change=false;
 N.__trocarChamar((url,o)=>{
  const rows=o.corpo;calls.push({url,count:rows.length,ids:rows.map(r=>r.id)});
  if(change){change=false;const a=JSON.parse(mem.get(key));a.user.id='other';mem.set(key,JSON.stringify(a));}
  if(mode){const e=new Error('Falha simulada');e.status=mode.status;e.codigoPostgrest=mode.code;return Promise.reject(e);}
  if(rows.some(r=>r.nome===null)){const e=new Error('sensitive rejected value');e.status=400;e.codigoPostgrest='23502';return Promise.reject(e);}
  rows.forEach(r=>remote.set(r.id,r));return Promise.resolve(null);
 });
 return {N,state,remote,calls,setMode:x=>{mode=x},changeSession:()=>{change=true},marks:()=>JSON.parse(mem.get('iad-crm:nuvem-marcas')||'null')};
}
test('10k linhas saudáveis: um POST; delta limpo: zero chamadas adicionais',async()=>{
 const a=boot(src,10000,-1);await a.N.empurrar();
 assert.equal(a.calls.length,1);assert.equal(a.remote.size,10000);
 await a.N.empurrar();assert.equal(a.calls.length,1);
});
test('1 inválida em 101: confirmar 100, preservar pendência, retry unitário e corrigir',async()=>{
 const a=boot(src,101,49);
 await assert.rejects(a.N.empurrar(),e=>/1 registro/.test(e.message)&&!e.message.includes('sensitive rejected value'));
 assert.equal(a.remote.size,100);assert.equal(Object.keys(a.marks().tabelas.contas).length,100);
 assert.ok(a.N.haMudancas());const prev=a.calls.length;assert.ok(prev<=15);
 await assert.rejects(a.N.empurrar());assert.equal(a.calls.length-prev,1);assert.equal(a.calls.at(-1).count,1);
 a.state.contas[49].nome='Corrigida';await a.N.empurrar();
 assert.equal(a.remote.size,101);assert.equal(a.N.haMudancas(),false);
});
test('sem bissecção para autenticação/RLS/conflito unicidade/5xx/rede',async()=>{
 for(const mode of [{status:401,code:'23502'},{status:403,code:'42501'},{status:409,code:'23505'},{status:500,code:'23502'},{}]){
  const a=boot(src,101,-1);a.setMode(mode);await assert.rejects(a.N.empurrar());
  assert.equal(a.calls.length,1);assert.equal(a.remote.size,0);
  assert.equal(Object.keys(a.marks()?.tabelas?.contas||{}).length,0);
 }
});
test('500 inválidas: orçamento global e por tabela impede tempestade de requests',async()=>{
 const a=boot(src,500,-1);a.state.contas.forEach(r=>r.nome=null);
 await assert.rejects(a.N.empurrar());
 assert.ok(a.calls.length>1&&a.calls.length<=33);assert.equal(a.remote.size,0);assert.ok(a.N.haMudancas());
});
test('troca de sessão durante resposta rejeitada não dispara novos POSTs nem grava marcas',async()=>{
 const a=boot(src,101,49);a.changeSession();await assert.rejects(a.N.empurrar(),/Contexto/);
 assert.equal(a.calls.length,1);assert.equal(a.marks(),null);
});
test('coluna desconhecida: nenhum reenvio truncado nem marca de sucesso',async()=>{
 const a=boot(src,10,-1);
 let attempts=0;
 a.N.__trocarChamar((url,o)=>{
  attempts++;const e=new Error("Could not find the 'nome' column of 'contas' in the schema cache");
  e.status=400;e.codigoPostgrest='PGRST204';return Promise.reject(e);
 });
 await assert.rejects(a.N.empurrar(),/nome/);
 assert.equal(attempts,1);assert.ok(a.N.haMudancas());
 assert.equal(Object.keys(a.marks()?.tabelas?.contas||{}).length,0);
});
