'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
function fixture(){
 let role='gestor',scope={tenant:'A',assinatura:'A:user'},calls=[],reply={revisao:4,conteudo:{texto:'Investigue critérios de decisão.',pendencias:['Orçamento a confirmar']}},during=null;
 const W={IADAuth:{atual:()=>({id:'user',tenantId:'A',papel:role}),filtros:()=>({tenant:'todas',usuario:'todos'})},
   IADUI:{compacto:v=>String(v),data:d=>d},
   IADNuvem:{contextoIA:()=>scope,estrategiaIA:async p=>{calls.push(p);if(during)await during();return reply;}}};
 const ctx=vm.createContext({window:W,localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}}});
 for(const p of ['playbook','store','engine','conversa'])vm.runInContext(fs.readFileSync('src/'+p+'.js','utf8'),ctx,{filename:p+'.js'});
 const S=W.IADStore,C=W.IADConversa;
 function make(id,name,tenant='A',valor=100){
   const a=S.criarConta({id:'a'+id,nome:name,tenantId:tenant});
   S.criarOportunidade({id:'o'+id,contaId:a.id,titulo:'Projeto '+name,tenantId:tenant,etapa:'Proposta',valor,fechamentoPrevisto:S.hoje()});
   return S.oportunidade('o'+id);
 }
 return {S,C,make,calls,setRole:r=>role=r,setScope:s=>scope=s,setReply:r=>reply=r,setDuring:f=>during=f};
}
test('Base universal: 30 disciplinas, 14 metodologias, 28 indicadores sem chamada de IA',()=>{
 const {C,calls}=fixture();
 assert.equal(C.conhecimentoCatalogo.disciplinas.length,30);
 assert.equal(C.conhecimentoCatalogo.metodos.length,14);
 assert.equal(C.conhecimentoCatalogo.indicadores.length,28);
 for(const group of Object.values(C.conhecimentoCatalogo)){
   for(const [nome,aliases] of group)assert.ok(C.conhecimento('O que é '+aliases.split('|')[0]+'?'),nome);
 }
 assert.equal(C.conhecimento('Quais contas preciso ligar hoje?'),null);
 assert.equal(calls.length,0);
});
test('Indicadores históricos não inventam valores nem misturam empresas',()=>{
 const {S,C,make}=fixture();
 const win=make('1','Ganha'),loss=make('2','Perdida'),other=make('3','OUTRA_EMPRESA', 'B',999999);
 S.fecharOportunidade(win.id,{tipo:'ganho',valorFinal:500});
 S.fecharOportunidade(loss.id,{tipo:'perda',motivo:'Preço'});
 S.fecharOportunidade(other.id,{tipo:'ganho',valorFinal:999999});
 const result=JSON.stringify(C.responder('desempenho'));
 assert.match(result,/50%/);assert.match(result,/500/);assert.doesNotMatch(result,/999999|OUTRA_EMPRESA/);
});
test('Consulta estratégica: somente gestor e oportunidade literalmente identificada, com revisão',async()=>{
 const {C,make,calls,setRole,setScope,setReply,setDuring}=fixture();
 const v=make('1','Valeo'),b=make('2','Beta'),hidden=make('3','OUTRA_EMPRESA','B');
 const first=await C.consultarEstrategia('Como aplicar Challenger na Valeo?',v.id);
 assert.equal(first.alvo,v.id);assert.match(first.resumo,/revisão oficial 4/);
 assert.equal(calls[0].acao,'consulta');assert.match(calls[0].objetivo,/Projeto Valeo/);
 const unknown=await C.consultarEstrategia('Como abordar Zorglub?',v.id);
 assert.equal(unknown.alvo,'');assert.doesNotMatch(calls[1].objetivo,/Projeto Valeo/);
 assert.match(calls[1].objetivo,/Nenhuma oportunidade/);
 assert.ok((await C.consultarEstrategia('Como avançar na Beta?',v.id)).erro);
 assert.ok((await C.consultarEstrategia('Como avançar?',hidden.id)).erro);
 setRole('usuario');assert.ok((await C.consultarEstrategia('Qual estratégia?')).erro);setRole('gestor');
 setScope({tenant:'B',assinatura:'B:user'});assert.ok((await C.consultarEstrategia('Qual estratégia?')).erro);
 assert.equal(calls.length,2);setScope({tenant:'A',assinatura:'A:user'});
 setReply({conteudo:{texto:'Sem revisão'}});assert.ok((await C.consultarEstrategia('Qual estratégia?')).erro);
 setReply({revisao:4,conteudo:{texto:'Resposta'}});setDuring(async()=>setScope({tenant:'B',assinatura:'B:user'}));
 assert.ok((await C.consultarEstrategia('Qual estratégia?')).erro);assert.equal(calls.length,4);
 assert.doesNotMatch(JSON.stringify(calls),/OUTRA_EMPRESA/);
});
