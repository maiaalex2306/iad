'use strict';
/* Regression for incident: Postgres 23502 historico_nutricao NULL.
   Pure serializer/CAS contract tests; no live user data or credentials. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'../src/nuvem.js'),'utf8');
const start=code.indexOf("  const IGNORAR_AO_ENVIAR =");
const end=code.indexOf("  /* O PostgREST recusa um lote",start);
assert.ok(start>0 && end>start,'Localizar serializador de produção');
const snippet=code.slice(start,end);
const impl=vm.runInNewContext(`(function(){
 function paraColuna(n){return n.replace(/[A-Z]/g,function(l){return '_'+l.toLowerCase();});}
 ${snippet}
 return {historicoNutricaoParaEnvio,historicoNutricaoParaCAS,protegerPatchHistorico,paraBanco};
})()`,{});
const asJson=x=>JSON.parse(JSON.stringify(x));
test('upsert: null, ausente, vazio ou formato antigo jamais escrevem NULL nem limpam historico',()=>{
 for(const v of [null,undefined,'',{},[]]){
  const x=impl.paraBanco({id:'op-test',titulo:'Seguro',historicoNutricao:v},'tenant-a','user-a');
  assert.equal(Object.prototype.hasOwnProperty.call(x,'historico_nutricao'),false);
  assert.equal(x.tenant_id,'tenant-a');
  assert.equal(x.titulo,'Seguro');
 }
});
test('upsert: eventos reais persistem; sem campos artificiais',()=>{
 const ev=[{desde:'2026-11-16',motivo:'Sem orçamento',revisarEm:'2027-02-14'}];
 const x=asJson(impl.paraBanco({id:'op-test',historicoNutricao:ev,_editando:true},'tenant-a',null));
 assert.deepEqual(x.historico_nutricao,ev);
 assert.equal('_editando' in x,false);
 assert.equal('dono_id' in x,false);
});
test('CAS: null e [] são ausência, nunca comando para apagar história remota',()=>{
 const antes=[{motivo:'Histórico existente'}];
 assert.equal(impl.historicoNutricaoParaCAS(antes,null),null);
 assert.equal(impl.historicoNutricaoParaCAS(antes,[]),null);
 assert.equal(impl.historicoNutricaoParaCAS(antes,''),null);
 assert.equal(impl.historicoNutricaoParaCAS(antes,undefined),null);
});
test('CAS: só permite append, proibindo redução e reescrita do passado',()=>{
 const a={motivo:'Atual',revisarEm:'2027-02-14'};
 const b={motivo:'Retomada',retomadaEm:'2027-02-14'};
 assert.deepEqual(asJson(impl.historicoNutricaoParaCAS([a],[a,b])),[a,b]);
 assert.throws(()=>impl.historicoNutricaoParaCAS([a,b],[a]),/divergente/);
 assert.throws(()=>impl.historicoNutricaoParaCAS([a],[{motivo:'Alterado'}]),/divergente/);
});
test('patch CAS manual: descarta NULL sem alterar outros campos nem identidade',()=>{
 const orig={titulo:'Novo título',historico_nutricao:null};
 const patch=asJson(impl.protegerPatchHistorico(orig));
 assert.deepEqual(patch,{titulo:'Novo título'});
 assert.equal(orig.historico_nutricao,null);
 assert.deepEqual(asJson(impl.protegerPatchHistorico({historico_nutricao:[]})),{});
 const real=[{motivo:'Retorno'}];
 assert.deepEqual(asJson(impl.protegerPatchHistorico({historico_nutricao:real})),{historico_nutricao:real});
});
test('integração: serializer, CAS direto, CAS enfileirado e leitura não transportam histórico NULL',()=>{
 assert.match(code,/const valido = historicoNutricaoParaEnvio\(valor\)/);
 assert.match(code,/const seguro = protegerPatchHistorico\(patch\)/);
 assert.match(code,/operationId:op\.operationId,patch:protegerPatchHistorico\(op\.patch\)/);
 assert.match(code,/historico=historicoNutricaoParaCAS\(antes,depois\)/);
 assert.match(code,/catch\(e\) \{ return Promise\.reject\(e\); \}/);
 assert.match(code,/coluna === 'historico_nutricao'/);
});
