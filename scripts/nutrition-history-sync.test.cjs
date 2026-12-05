'use strict';
/* Rastreabilidade da correção do histórico de nutrição, sem banco, segredos ou usuários. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../src/nuvem.js'),'utf8');
const start=src.indexOf('  function paraBanco(registro, tenantId, donoId) {');
const end=src.indexOf('\n  /* O PostgREST recusa',start);
assert.ok(start>=0 && end>start,'localizar implementação real de paraBanco');
const fn=src.slice(start,end);
const paraBanco=new Function('paraColuna','IGNORAR_AO_ENVIAR',fn+'\nreturn paraBanco;')(
 n=>n.replace(/[A-Z]/g,l=>'_'+l.toLowerCase()),['donoId','criadaAgora']
);
const tenant='e4d960ad-5b67-46ba-9b68-4b0ec94ef05b';
test('null, campo ausente e texto vazio não são enviados como limpeza do histórico',()=>{
 for(const value of [null,undefined,'']){
  const registro={id:'o-1',titulo:'Conta de teste',historicoNutricao:value,nutricao:null};
  const result=paraBanco(registro,tenant,null);
  assert.equal(Object.hasOwn(result,'historico_nutricao'),false);
  assert.equal(result.nutricao,null,'outras colunas não são alteradas');
  assert.equal(result.tenant_id,tenant);
  assert.equal(registro.historicoNutricao,value,'objeto local preservado');
 }
 assert.equal(Object.hasOwn(paraBanco({id:'o-2'},tenant,null),'historico_nutricao'),false);
});
test('eventos existentes são transportados sem transformação',()=>{
 const events=[{motivo:'Sem orçamento neste ciclo',revisarEm:'2027-02-14'}];
 const row=paraBanco({id:'o-3',historicoNutricao:events},tenant,null);
 assert.deepEqual(row.historico_nutricao,events);
 assert.equal(row.historico_nutricao,events);
});
test('array vazio explícito permanece válido e outros campos continuam inalterados',()=>{
 const row=paraBanco({id:'o-4',historicoNutricao:[],nutricao:{motivo:'retomar'},valor:12000},tenant,null);
 assert.deepEqual(row.historico_nutricao,[]);
 assert.deepEqual(row.nutricao,{motivo:'retomar'});
 assert.equal(row.valor,12000);
});
test('patch CAS não envia historico_nutricao nulo ao alterar outros campos',()=>{
 const expected=/if \(coluna === 'historico_nutricao' &&\s*\(registro\[k\] === null \|\| registro\[k\] === '' \|\| registro\[k\] === undefined\)\) continue;/;
 assert.match(src,expected,'CAS deve preservar base remota para histórico ausente');
 assert.match(src,/const assinatura=\[linha\.tenant_id,linha\.id,base\.revisao,JSON\.stringify\(mudancas\)\]/);
 assert.match(src,/return enfileirarEdicaoCAS\(/,'journal CAS mantido');
});
test('evita criação ou mutação de histórico substituto artificial',()=>{
 const row=paraBanco({id:'o-5',historicoNutricao:null},tenant,null);
 assert.equal(Object.hasOwn(row,'historico_nutricao'),false,'default somente no servidor');
 assert.doesNotMatch(fn,/registro\.historicoNutricao\s*=/);
});
