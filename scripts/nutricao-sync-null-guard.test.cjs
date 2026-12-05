'use strict';
/* Testa a serializacao real do frontend sem navegador/segredos e sem gravar dados.
   O SQL de producao tem segunda camada que preserva o historico remoto. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../src/nuvem.js'),'utf8');
function extrair(){
 const start=source.indexOf('  const IGNORAR_AO_ENVIAR =');
 const end=source.indexOf('  /* O PostgREST recusa um lote',start);
 assert.ok(start>=0&&end>start,'bloco de serializacao encontrado');
 const code="function paraColuna(nome) { return nome.replace(/[A-Z]/g, function (l) { return '_' + l.toLowerCase(); }); }\n"+
 source.slice(start,end)+"\nthis.paraBanco=paraBanco;";
 const sandbox={Date};
 vm.runInNewContext(code,sandbox,{timeout:1000});
 return sandbox.paraBanco;
}
const paraBanco=extrair();
function linha(x){return paraBanco(x,'tenant-exemplo','usuario-exemplo')}
test('historico nulo camelCase nunca chega como SQL NULL',()=>{
 const input={id:'exemplo-1',historicoNutricao:null,contaId:'empresa-A'};
 const out=linha(input);
 assert.deepEqual(Array.from(out.historico_nutricao),[]);
 assert.equal(out.conta_id,'empresa-A');
 assert.equal(input.historicoNutricao,null,'nao modificar dados locais');
});
test('historico nulo snake_case legado tambem nunca chega como SQL NULL',()=>{
 const out=linha({id:'legado',historico_nutricao:null});
 assert.deepEqual(Array.from(out.historico_nutricao),[]);
});
test('historico array permanece integral, sem apagamento nem reordenacao',()=>{
 const eventos=[{motivo:'Sem orçamento neste ciclo',revisarEm:'2027-02-14'}];
 const out=linha({id:'registro',historicoNutricao:eventos});
 assert.deepEqual(out.historico_nutricao,eventos);
 assert.equal(out.historico_nutricao,eventos);
});
test('campo historico ausente ou undefined nao e inventado no patch',()=>{
 for(const v of [{id:'x'},{id:'x',historicoNutricao:undefined}]){
  const out=linha(v);
  assert.equal(Object.hasOwn(out,'historico_nutricao'),false);
 }
});
test('protecao CAS append-only continua bloqueando historico ausente, nulo ou encurtado',()=>{
 assert.match(source,/if\(k==='historicoNutricao' \|\| k==='historico_nutricao'\)/);
 assert.match(source,/if\(!Array\.isArray\(recebido\) \|\|/);
 assert.match(source,/recebido\.length<anterior\.length/);
 assert.match(source,/anterior\.some\(function\(evento,i\)/);
 assert.match(source,/return enfileirarEdicaoCAS\(/);
 assert.match(source,/if\(!ack\)/);
});

test('aliases misturados nao perdem historico valido por NULL legado',()=>{
 const evento=[{motivo:'Sem orçamento neste ciclo',revisarEm:'2027-02-14'}];
 for(const entrada of [
  {id:'legado',historicoNutricao:evento,historico_nutricao:null},
  {id:'legado',historico_nutricao:null,historicoNutricao:evento},
  {id:'legado',historico_nutricao:evento,historicoNutricao:null}
 ]){
  const out=linha(entrada);
  assert.deepEqual(out.historico_nutricao,evento);
 }
});
