'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'../src/nuvem.js'),'utf8');
const start=code.indexOf('  function paraBanco(registro, tenantId, donoId) {');
assert.ok(start>=0,'mapper must exist');
const end=code.indexOf('\n  /* O PostgREST recusa um lote',start);
assert.ok(end>start,'mapper boundary');
const source=code.slice(start,end);
const paraBanco=new Function('IGNORAR_AO_ENVIAR','paraColuna',source+'\nreturn paraBanco;')(
 ['donoId','criadaAgora'], name=>name.replace(/[A-Z]/g,l=>'_'+l.toLowerCase())
);
test('historico_nutricao null nao e serializado e nao apaga o servidor',()=>{
 const out=paraBanco({id:'op-test',historicoNutricao:null,nutricao:null},'tenant-example','');
 assert.equal(Object.hasOwn(out,'historico_nutricao'),false);
 assert.equal(out.nutricao,null);
});
test('historico explicito e preservado sem modificar seu conteudo',()=>{
 const events=[{motivo:'Sem orçamento',revisarEm:'2027-02-14'}];
 const out=paraBanco({id:'op-test',historicoNutricao:events},'tenant-example','');
 assert.deepEqual(out.historico_nutricao,events);
 assert.equal(out.tenant_id,'tenant-example');
});
test('historico vazio explicito continua sendo array e undefined e omitido',()=>{
 const empty=paraBanco({historicoNutricao:[]},'tenant-example','');
 const missing=paraBanco({historicoNutricao:undefined},'tenant-example','');
 assert.deepEqual(empty.historico_nutricao,[]);
 assert.equal(Object.hasOwn(missing,'historico_nutricao'),false);
});
test('historico local e marcadores tecnicos continuam protegidos',()=>{
 const out=paraBanco({id:'op-test',_criadaAgora:true,criadaAgora:true,nome:'Teste'},'tenant-example','');
 assert.equal(Object.hasOwn(out,'_criada_agora'),false);
 assert.equal(Object.hasOwn(out,'criada_agora'),false);
 assert.equal(out.nome,'Teste');
});
