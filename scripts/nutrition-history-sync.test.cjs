'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../src/nuvem.js'),'utf8');
const begin=source.indexOf('  function paraBanco(registro, tenantId, donoId) {');
const end=source.indexOf('  /* O PostgREST',begin);
assert.ok(begin>=0&&end>begin,'converter de payload encontrado');
const paraColuna=(k)=>k.replace(/[A-Z]/g,c=>'_'+c.toLowerCase());
const paraBanco=new Function('paraColuna','IGNORAR_AO_ENVIAR',source.slice(begin,end)+'\nreturn paraBanco;')(paraColuna,['donoId','criadaAgora']);
const s=source.indexOf('            const ignorados=new Set(',end);
const e=source.indexOf('            if(!Object.keys(mudancas).length)',s);
assert.ok(s>=0&&e>s,'rotina diferencial CAS encontrada');
const diferencas=new Function('base','registro','paraColuna',source.slice(s,e)+'\nreturn mudancas;');
test('criação com historicoNutricao null omite a coluna para utilizar default SQL sem risco de sobrescrita',()=>{
 const row=paraBanco({id:'op-teste',historicoNutricao:null,nota:'mantida'},'tenant-teste',null);
 assert.equal(Object.hasOwn(row,'historico_nutricao'),false);
 assert.equal(row.nota,'mantida');
});
test('criação sem campo de histórico não injeta null artificial',()=>{
 const row=paraBanco({id:'op-teste'},'tenant-teste',null);
 assert.equal(Object.hasOwn(row,'historico_nutricao'),false);
});
test('array válido permanece íntegro na serialização',()=>{
 const evento={motivo:'Sem orçamento neste ciclo',revisarEm:'2027-02-14'};
 const row=paraBanco({id:'op-teste',historicoNutricao:[evento]},'tenant-teste',null);
 assert.deepEqual(row.historico_nutricao,[evento]);
});
test('CAS com valor null ou ausente não apaga histórico remoto',()=>{
 const base={id:'op',historicoNutricao:[{motivo:'preservar'}],titulo:'Antigo'};
 for(const registro of [{id:'op',historicoNutricao:null,titulo:'Novo'},{id:'op',titulo:'Novo'}]){
  const patch=diferencas(base,registro,paraColuna);
  assert.equal(Object.hasOwn(patch,'historico_nutricao'),false);
  assert.equal(patch.titulo,'Novo');
 }
});
test('CAS preserva arrays explícitos e diferenças dos demais campos',()=>{
 const base={id:'op',historicoNutricao:[],titulo:'Antigo'};
 const evento={motivo:'Retomada',revisarEm:'2027-02-14'};
 const patch=diferencas(base,{id:'op',historicoNutricao:[evento],titulo:'Novo'},paraColuna);
 assert.deepEqual(patch.historico_nutricao,[evento]);
 assert.equal(patch.titulo,'Novo');
});

test('CAS nunca reduz nem reescreve eventos de histórico previamente confirmados',()=>{
 const remoto={id:'op',historicoNutricao:[{motivo:'Sem orçamento neste ciclo',revisarEm:'2027-02-14'}],titulo:'Anterior'};
 for(const antigo of [[],[{motivo:'Alterado indevidamente',revisarEm:'2027-02-14'}]]){
  const patch=diferencas(remoto,{id:'op',historicoNutricao:antigo,titulo:'Atual'},paraColuna);
  assert.equal(Object.hasOwn(patch,'historico_nutricao'),false);
  assert.equal(patch.titulo,'Atual');
 }
});
