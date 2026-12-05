'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'../src/nuvem.js'),'utf8');
const start=source.indexOf('  function filaCASDaSessao(tenantId) {');
const end=source.indexOf('  function enfileirarEdicaoCAS(op) {',start);
assert.ok(start>=0&&end>start,'Production CAS adapter must exist');
function subject({remote=[{id:'record-1',tenant_id:'tenant-a',revisao:8}],rpc='conflito_ou_inacessivel',role='gestor'}={}){
 const paths=[];let capture=null;
 const context={
  global:{localStorage:{},IADCAS:{},IADCASQueue:{create:(storage,identity,send)=>{capture=send;return {identity};}}},
  sessao:()=>({user:{id:'user-a'},perfil:{tenant_id:'tenant-a',papel:role}}),
  chamar:async (url,options)=>{
   paths.push({url,method:options?.metodo||'GET'});
   if(url.startsWith('/rest/v1/rpc/'))return [{estado:rpc}];
   if(remote instanceof Error)throw remote;
   return remote;
  },
  Promise,Error,Array,Number,String,encodeURIComponent
 };
 vm.runInNewContext(source.slice(start,end)+'globalThis.make=filaCASDaSessao;',context);
 const queue=context.make('tenant-a');
 return {call:()=>capture({userId:'user-a',tenantId:'tenant-a',recordId:'record-1',expectedRevision:7,operationId:'op-1',patch:{etapa:'proposta'}}),
   paths,queue,context};
}
test('remote revision advanced under authenticated tenant RLS yields verified conflict',async()=>{
 const s=subject();const r=await s.call();
 assert.equal(r.estado,'conflito');
 assert.equal(s.paths.length,2);
 assert.match(s.paths[1].url,/tenant_id=eq.tenant-a/);
 assert.match(s.paths[1].url,/id=eq.record-1/);
 assert.equal(s.paths[1].method,'GET');
});
test('no readable row means ambiguous access, not a skip-able revision conflict',async()=>{
 const s=subject({remote:[]});
 assert.equal((await s.call()).estado,'permissao_ou_registro_indisponivel');
});
test('wrong tenant, wrong ID and unchanged revision never release independent edits',async()=>{
 for(const remote of [[{id:'record-1',tenant_id:'tenant-b',revisao:100}],
   [{id:'record-x',tenant_id:'tenant-a',revisao:100}],
   [{id:'record-1',tenant_id:'tenant-a',revisao:7}]]){
  const s=subject({remote});
  assert.equal((await s.call()).estado,'permissao_ou_registro_indisponivel');
 }
});
test('authorization/RLS read failure never creates a fabricated conflict proof',async()=>{
 const s=subject({remote:new Error('401 expired')});
 await assert.rejects(s.call(),/401 expired/);
});
test('successful CAS has no redundant read and returns server revision untouched',async()=>{
 const s=subject({rpc:'ok'}),r=await s.call();
 assert.equal(r.estado,'ok');assert.equal(s.paths.length,1);
});
test('non-admin cannot open queue from another tenant',()=>{
 const s=subject({role:'gestor'});
 assert.throws(()=>s.context.make('tenant-b'),/fora da empresa/);
});
