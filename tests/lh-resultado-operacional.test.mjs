import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
function trecho(a,b){const i=src.indexOf(a),j=src.indexOf(b,i+1);assert.ok(i>=0&&j>i);return src.slice(i,j);}
function motor(opcoes={}){
 const origem={tenant:'T',usuario:'U',conexao:null},calls=[],ops=new Map(),contas=new Map(),pessoas=new Map();
 const registros=Array.from({length:11},(_,i)=>({lead:{id:'e'+i,nome:'Contato '+i,empresa:'Conta '+i,op:i<3?'nova'+i:'antiga'+Math.min(i-3,6),novo:i<3,contatoNovo:i!==10},destino:'importado',marcado:true,segmento:'QA'}));
 for(const x of registros){const l=x.lead;if(!ops.has(l.op))ops.set(l.op,{id:l.op,contaId:l.op,titulo:l.op,eventos:[]});contas.set(l.op,{id:l.op,nome:l.op,tenantId:'T'});pessoas.set(l.id,{id:l.id,contaId:l.op,tenantId:'T'});}
 const Store={contexto:()=>({usuario:{id:'U'}}),chaveDoLead:l=>l.id,conta:id=>contas.get(id),contato:id=>pessoas.get(id),oportunidade:id=>ops.get(id),visivel:()=>true,uid:()=> 'evt'+calls.length,hoje:()=> '2026-12-28',atualizarOportunidade:(id,p)=>Object.assign(ops.get(id),p),descartarLead:()=>{}};
 const global={IADNuvem:{reservarImportacaoLH:async(t,token,g)=>g.map(x=>({i:x.i,estado:opcoes.anterior===x.i?'concluido':'reservado'})),concluirImportacaoLH:()=>{},haMudancas:()=>false,puxar:async()=>{}},IADIntegracoes:{empresaAtual:()=> 'T',marcarProcessados:async(ids)=>{calls.push({baixa:ids});if(opcoes.falhaBaixa)throw Error('Ponte offline');}},crypto:{subtle:{digest:async()=>new Uint8Array([1,2,3]).buffer},randomUUID:()=> 'token'},localStorage:{getItem:()=>null,setItem:()=>{}},navigator:{locks:{request:async(k,fn)=>fn()}}};
 const confirmarRecibosLoteLH=async(N,o,t,grupos)=>{calls.push({conclusoes:grupos});return grupos.map(g=>({i:g.i,estado:g.i===opcoes.semProva?'sem_prova':'concluido'}));};
 const importarUmLead=l=>{calls.push({lead:l.id});return {op:ops.get(l.op),contaId:l.op,contatoId:l.id,tarefaId:'t'+l.id,novo:l.novo,contatoNovo:l.contatoNovo,nutricao:!!l.nutricao};};
 const defs={global,Store,idsDosLeads:ls=>ls.map(l=>l.id),dominioDe:()=>'',achatarNome:x=>String(x||''),perfilLinkedin:()=>'',aguardarGravacaoLH:async()=>{},confirmarRecibosLoteLH,importarUmLead,TextEncoder:class{encode(){return new Uint8Array([1]);}}};
 const code=trecho('async function processarLoteLH','  function confirmarBaixaLH');
 const fn=new Function(...Object.keys(defs),'let leads=[];'+code+';return {processarLoteLH,resumoResultadoLH};')(...Object.values(defs));
 return {fn,registros,origem,calls};
}
test('11 entregas comprovadas em 10 oportunidades, sem confundir contatos e negócios',async()=>{
 const {fn,registros,origem,calls}=motor();
 const r=await fn.processarLoteLH(registros,origem),s=fn.resumoResultadoLH(r);
 assert.equal(r.importados,11);assert.equal(r.detalhes.length,11);assert.equal(r.ids.length,11);
 assert.deepEqual(s,{novas:3,atualizadas:7,contatosNovos:10,contatosExistentes:1,entregasGravadas:11,entregasPendentes:0,tarefas:11});
 assert.equal(calls.filter(x=>x.lead).length,11);
 assert.ok(calls.find(x=>x.conclusoes).conclusoes.every(x=>!('nome' in x)&&!('novo' in x)));
});
test('sem prova não recebe link, não entra na contagem de sucesso nem recebe baixa',async()=>{
 const {fn,registros,origem,calls}=motor({semProva:4});const r=await fn.processarLoteLH(registros,origem);
 assert.equal(r.importados,10);assert.equal(r.pendentes,1);assert.equal(r.ids.length,10);
 const d=r.detalhes.find(x=>x.estado==='pendente');assert.equal(d.op,undefined);assert.equal(d.contato,undefined);
 assert.ok(!calls.find(x=>x.baixa).baixa.includes('e4'));assert.equal(fn.resumoResultadoLH(r).entregasGravadas,10);
});
test('falha da ponte não apaga gravação confirmada; recibo anterior não reimporta',async()=>{
 const {fn,registros,origem,calls}=motor({anterior:0,falhaBaixa:true});const r=await fn.processarLoteLH(registros,origem);
 assert.equal(r.importados,10);assert.equal(r.jaConcluidos,1);assert.equal(r.baixaPendente,11);assert.equal(r.ids.length,0);
 assert.equal(fn.resumoResultadoLH(r).entregasGravadas,11);assert.ok(!calls.some(x=>x.lead==='e0'));
});
test('conhecimento interno só para identidade inequívoca, sem substituir dado recebido',()=>{
 const c={id:'c',tenantId:'T',nome:'Empresa QA',site:'qa.test',segmento:'Indústria',descricao:'Descrição cadastral comprovada. '.repeat(6)};
 let contas=[c];const Store={visivel:a=>!a.oculto,dados:()=>({contas})},global={IADEmpresaCadastro:{validarCnpj:v=>v||''}};
 const f=new Function('Store','global','dominioDe','achatarNome',trecho('function conhecimentoContaLH','  function contaJaExistente')+';return conhecimentoContaLH;')(Store,global,s=>String(s||''),s=>String(s||'').toLowerCase());
 const l={empresa:'Empresa QA',empresaDominio:'qa.test'};const cand={conta:c,porque:'mesmo site: qa.test'};
 assert.equal(f(l,cand,'T').descricao,c.descricao.trim());
 assert.equal(f({...l,empresaDescricao:'Descrição recebida'},cand,'T').descricao,'');
 assert.equal(f(l,cand,'outra'),null);
 assert.equal(f({...l,empresaDominio:'outra.test'},{conta:c,porque:'mesmo nome'},'T'),null);
 assert.equal(f({...l,empresaCnpj:'1'},{conta:{...c,cnpj:'2'},porque:cand.porque},'T'),null);
 contas=[c,{...c,id:'outro'}];assert.equal(f(l,cand,'T'),null);
 assert.equal(f({empresa:'Empresa'},{conta:c,porque:'reconhecida pelo assistente'},'T'),null);
});

test('painel de resultado: apenas registros comprovados têm ações; texto literal e escopo protegido',()=>{
 class No{constructor(tag){this.tag=tag;this.children=[];this.style={};this.events={};this.textContent='';}append(...ns){this.children.push(...ns);}addEventListener(k,v){this.events[k]=v;}close(){this.closed=true;}remove(){this.removed=true;}showModal(){this.shown=true;}}
 const document={createElement:tag=>new No(tag),body:new No('body')},location={hash:'#/pipeline'},abertos=[];let tenant='T';
 const Store={contexto:()=>({usuario:{id:'U'}}),oportunidade:id=>({id}),contato:id=>({id,contaId:'a'}),visivel:()=>true};
 const global={IADIntegracoes:{empresaAtual:()=>tenant}},App={editarContato:id=>abertos.push(id)},render=()=>{};
 const defs={document,location,Store,global,App,render};
 const show=new Function(...Object.keys(defs),trecho('function resumoResultadoLH','  function confirmarBaixaLH')+';return mostrarResultadoLH;')(...Object.values(defs));
 const r={detalhes:[{estado:'importado',nome:'<b>Nome literal</b>',empresa:'Conta',entregas:1,op:'o',conta:'a',contato:'c',novo:true,contatoNovo:true,tarefa:'t'},{estado:'pendente',nome:'Pendente',entregas:1,motivo:'Sem prova'}],ids:['e1'],gravadas:1,importados:1,nutridos:0,pendentes:1,baixaPendente:0,erros:[]};
 const flat=n=>[n,...n.children.flatMap(flat)];show(r,{tenant:'T',usuario:'U'});const d=document.body.children[0];assert.ok(d.shown);const ns=flat(d);assert.equal(ns.filter(n=>n.textContent==='Abrir oportunidade').length,1);assert.equal(ns.filter(n=>n.textContent==='Abrir contato').length,1);assert.ok(ns.some(n=>n.textContent==='<b>Nome literal</b> · Conta'));
 ns.find(n=>n.textContent==='Abrir contato').events.click();assert.deepEqual(abertos,['c']);assert.ok(d.removed);
 show(r,{tenant:'T',usuario:'U'});const d2=document.body.children[1];tenant='X';flat(d2).find(n=>n.textContent==='Abrir oportunidade').events.click();assert.equal(location.hash,'#/pipeline');assert.ok(d2.removed);
});
