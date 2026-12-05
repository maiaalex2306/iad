'use strict';
/* Zero network/database writes: behavioral test of the production serializer. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const s=fs.readFileSync(path.join(__dirname,'../src/nuvem.js'),'utf8');
const start=s.indexOf('  function paraBanco(registro, tenantId, donoId) {');
const end=s.indexOf('\n  /* O PostgREST recusa um lote',start);
assert.ok(start>=0&&end>start,'Production serializer must be present');
const code=s.slice(start,end);
const make=new Function('paraColuna','IGNORAR_AO_ENVIAR',code+'\nreturn paraBanco;');
const paraBanco=make(n=>n.replace(/[A-Z]/g,ch=>'_'+ch.toLowerCase()),['donoId','criadaAgora']);
const tenant='99999999-9999-4999-8999-999999999999';
function convert(history,extra={}){
 return paraBanco({id:'fake-only',titulo:'Lead fictício',historicoNutricao:history,...extra},tenant,null);
}
test('null history is OMITTED rather than being turned into []',()=>{
 const record=convert(null);
 assert.equal(Object.hasOwn(record,'historico_nutricao'),false);
 assert.equal(record.titulo,'Lead fictício');
 assert.equal(record.tenant_id,tenant);
});
test('undefined, string and object histories do not corrupt the server column',()=>{
 for(const invalid of [undefined,'',{},'null',42]){
   const row=convert(invalid);
   assert.equal(Object.hasOwn(row,'historico_nutricao'),false,JSON.stringify(invalid));
 }
});
test('explicit arrays are retained without changing entries or order',()=>{
 const events=[{desde:'2026-11-16',motivo:'Sem orçamento',revisarEm:'2027-02-14'}];
 const row=convert(events);
 assert.deepEqual(row.historico_nutricao,events);
 assert.strictEqual(row.historico_nutricao,events);
 const empty=convert([]);
 assert.deepEqual(empty.historico_nutricao,[]);
});
test('serializing never mutates the local object or removes other fields',()=>{
 const original={id:'fake',historicoNutricao:null,proximoCompromisso:null,valor:2500,_temporary:'do not transmit'};
 const before=JSON.stringify(original);
 const row=paraBanco(original,tenant,null);
 assert.equal(JSON.stringify(original),before);
 assert.equal(row.valor,2500);
 assert.equal(row.proximo_compromisso,null);
 assert.equal(Object.hasOwn(row,'_temporary'),false);
 assert.equal(Object.hasOwn(row,'historico_nutricao'),false);
});
test('CAS still rejects stale/truncated histories and keeps its revision guard',()=>{
 assert.match(s,/if\(k==='historicoNutricao'\)/);
 assert.match(s,/recebido\.length<anterior\.length/);
 assert.match(s,/JSON\.stringify\(evento\)!==JSON\.stringify\(recebido\[i\]\)/);
 assert.match(s,/expectedRevision:base\.revisao/);
 assert.match(s,/snapshotBaseRemoto/);
 assert.match(s,/Base CAS pertence a outra empresa/);
});
