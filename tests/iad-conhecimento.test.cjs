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
 return {W,S,C,make,calls,setRole:r=>role=r,setScope:s=>scope=s,setReply:r=>reply=r,setDuring:f=>during=f};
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

test('Radar da conversa reutiliza módulo real e respeita escopo, compromissos e feature flag',async()=>{
 const {S,C,make,calls,setRole,W}=fixture();
 W.IAD_RI_ENABLED=true;
 const v=make('1','Valeo'),espera=make('2','Espera'),hidden=make('3','OUTRA_EMPRESA','B');
 const conta=S.criarConta({id:'semnegocio',nome:'Conta sem negócio',tenantId:'A'});
 const contato=S.criarContato({id:'p-futuro',nome:'Contato futuro',contaId:conta.id,tenantId:'A'});
 S.criarTarefa({id:'t-futuro',titulo:'Retorno futuro',tipo:'Telefonema',contatoId:contato.id,vencimento:S.daquiADias(7),tenantId:'A'});
 S.definirCompromisso(espera.id,{texto:'Aguardar cliente',data:S.daquiADias(8),dono:'cliente'});
 const load=()=>import('../src/ri/opportunity-radar.mjs');
 assert.equal(C.intencaoRadar('Quais pistas comerciais temos?'),'pistas');
 assert.equal(C.intencaoRadar('Quais hipóteses de cross-sell?'),'crossSell');
 assert.equal(C.intencaoRadar('O que é upsell?'),'');
 assert.equal(C.intencaoRadar('Quais pistas comerciais na Valeo?'),'');
 const r=await C.consultarRadar('forgotten',load);
 assert.match(JSON.stringify(r),/Valeo/);
 assert.doesNotMatch(JSON.stringify(r),/Conta sem negócio|Espera|OUTRA_EMPRESA/);
 assert.equal(calls.length,0);
 setRole('usuario');assert.ok((await C.consultarRadar('pistas',load)).erro);setRole('gestor');
 const late=await C.consultarRadar('pistas',async()=>{setRole('usuario');return load();});
 assert.ok(late.erro);setRole('gestor');W.IAD_RI_ENABLED=false;
 assert.ok((await C.consultarRadar('pistas',load)).erro);
});

test('Consultas compostas combinam ferramentas autorizadas e identificam partes não resolvidas',async()=>{
 const {C,make,calls}=fixture();
 const v=make('1','Valeo'),hidden=make('2','OUTRA_EMPRESA','B');
 const r=await C.consultarCombinado('O que é MEDDPICC?; Quais contas preciso ligar hoje?',v.id);
 assert.match(r.resumo,/2 de 2/);assert.match(JSON.stringify(r),/MEDDPICC/);
 assert.doesNotMatch(JSON.stringify(r),/OUTRA_EMPRESA/);
 assert.equal(calls.length,0);
 const parcial=await C.consultarCombinado('O que é MEDDPICC?; Zorglub xyz abc',v.id);
 assert.match(parcial.resumo,/1 de 2/);assert.match(JSON.stringify(parcial),/Não foi possível resolver/);
 assert.ok((await C.consultarCombinado('a;b;c;d;e')).erro);
 assert.equal(await C.consultarCombinado('uma pergunta'),null);
 const contexto=await C.consultarCombinado('Como acelerar a Valeo?; E agora?','');
 assert.match(contexto.resumo,/2 de 2/);assert.equal(contexto.alvo,v.id);
});
test('Memória na nuvem usa escopo autenticado, não recebe resposta de IA, valida confirmação',async()=>{
 const tenant='10000000-0000-0000-0000-000000000001',uid='20000000-0000-0000-0000-000000000001',id='30000000-0000-0000-0000-000000000001';
 let active=tenant,calls=[],data={};
 const storage={getItem:k=>data[k]||null,setItem:(k,v)=>data[k]=v,removeItem:k=>delete data[k]};
 const W={IADConfig:{supabase:{url:'https://example.invalid',chave:'sb_publishable_test'}},IADStore:{contexto:()=>({usuario:{id:uid,papel:'gestor'},tenantId:active,filtros:{tenant:'todas',usuario:'todos'}})}};
 storage.setItem('iad-crm:nuvem-sessao:v1',JSON.stringify({user:{id:uid},access_token:'synthetic'}));
 vm.runInContext(fs.readFileSync('src/nuvem.js','utf8'),vm.createContext({window:W,localStorage:storage,URLSearchParams}));
 const N=W.IADNuvem,row={id,tenant_id:tenant,dono_id:uid,pergunta:'Consulta A'};
 N.__trocarChamar((path,opts)=>{calls.push({path,opts});return Promise.resolve([row]);});
 await N.memoriaConsulta('listar');assert.match(calls[0].path,/limit=30/);
 await N.memoriaConsulta('salvar',{pergunta:'Consulta A',resposta:'não guardar'});
 assert.equal(calls[1].opts.corpo.pergunta,'Consulta A');assert.equal(calls[1].opts.corpo.resposta,undefined);
 await N.memoriaConsulta('remover',{id});assert.equal(calls[2].opts.metodo,'DELETE');
 await assert.rejects(N.memoriaConsulta('remover',{id:'invalid'}));assert.equal(calls.length,3);
 N.__trocarChamar(()=>Promise.resolve([{...row,tenant_id:'OUTRA'}]));
 await assert.rejects(N.memoriaConsulta('listar'),/fora do escopo/);
 N.__trocarChamar(()=>{active='10000000-0000-0000-0000-000000000002';return Promise.resolve([row]);});
 await assert.rejects(N.memoriaConsulta('listar'),/alterada/);
});

test('Aprendizado distingue desfechos atuais, legados, desistências e ausência de dados',()=>{
 const {W,S,C,make}=fixture(),E=W.IADEngine,P=W.IADPlaybook,dim=P.DIMENSOES[0].id;
 const d=(tipo,extra={})=>({desfecho:{tipo,...extra}});
 const sample=[d('ganho',{iadFinal:12,dimsFinal:{[dim]:0},coverageFinal:25,diasEmAberto:10,valorFinal:100}),d('ganho',{dimsFinal:{[dim]:4}}),d('perda',{motivoId:'preco',dimsFinal:{[dim]:2}}),d('perdido_concorrente',{motivo:'concorrente'}),d('desistencia',{motivoId:'orcamento'}),d('perdido_inacao'),d('adiado'),{desfecho:''},{desfecho:{tipo:'invalido'}}];
 const r=E.aprendizado(sample);
 assert.equal(r.total,7);assert.equal(r.ganhos,2);assert.equal(r.perdas,2);assert.equal(r.desistencias,3);
 assert.equal(r.taxaGanho,0.5);assert.equal(r.taxaDesistencia,3/7);
 assert.equal(r.iadGanhos,12);assert.equal(r.iadPerdidos,null);assert.equal(r.coverageGanhos,25);
 const p=r.porDimensao.find(x=>x.id===dim);
 assert.equal(p.ganho,2);assert.equal(p.perdido,2);assert.equal(p.nGanhos,2);assert.equal(p.nPerdas,1);
 assert.equal(r.confiavel,false);assert.equal(E.aprendizado([d('desistencia')]).taxaGanho,null);
 assert.ok(r.motivos.some(x=>x.tipo==='perda'&&x.motivo==='preco'));
 assert.ok(r.motivos.some(x=>x.tipo==='desistencia'&&x.motivo==='orcamento'));
 const a=make('1','Conta A'),b=make('2','Outra','B');
 S.fecharOportunidade(a.id,{tipo:'perda',motivo:'Preço'});S.fecharOportunidade(b.id,{tipo:'ganho',valorFinal:999999});
 const ans=JSON.stringify(C.responder('aprendizado_historico'));
 assert.match(ans,/Ganhos: 0 · perdas: 1/);assert.doesNotMatch(ans,/999999/);
});


function operacionalFixture(){
 const f=fixture(),{W,S}=f;
 W.IADNuvem.sessao=()=>({user:{id:'user'},access_token:'teste'});
 W.IADNuvem.conectado=()=>true;
 W.IAD_ESTRATEGIA_ENABLED=true;W.IAD_MULTIPIPELINE_ENABLED=true;W.IAD_MARKET_ENABLED=true;W.IAD_RI_ENABLED=true;W.IAD_LINKEDIN_LEADS_ENABLED=true;
 W.IADMultiPipeline={ready:()=>true,info:()=>({}),label:o=>o.etapa,listar:()=>[{id:'p-a',tenant_id:'A',nome:'Principal',ativo:true,padrao:true},{id:'p-b',tenant_id:'B',nome:'SIGILO',ativo:true,padrao:true}]};
 return f;
}
test('Fundação: catálogo real, consultas de contas, contatos e oportunidades sem IA, isolamento e áreas por papel',()=>{
 const {W,S,C,make,calls,setRole}=operacionalFixture();
 const a=make('1','Alfa'),b=make('2','SIGILO','B');
 S.criarContato({id:'c1',nome:'Pessoa A',contaId:a.contaId,tenantId:'A'});S.criarContato({id:'c2',nome:'SIGILO',contaId:b.contaId,tenantId:'B'});
 S.criarTarefa({id:'ta',titulo:'Tarefa A',oportunidadeId:a.id,tenantId:'A'});S.criarTarefa({id:'tb',titulo:'SIGILO',oportunidadeId:b.id,tenantId:'B'});
 for(const q of ['listar contas','listar contatos','listar oportunidades','listar tarefas','listar pipelines','catálogo de operações','consultar indicadores','consultar nutrição','consultar relacionamentos']){
  const out=C.consultarOperacao(q);assert.ok(out,q);assert.doesNotMatch(JSON.stringify(out),/SIGILO/);
 }
 assert.match(JSON.stringify(C.consultarOperacao('listar contas')),/Alfa/);
 assert.match(JSON.stringify(C.consultarOperacao('listar contatos')),/Pessoa A/);
 assert.match(JSON.stringify(C.consultarOperacao('listar pipelines')),/Principal/);
 assert.match(JSON.stringify(C.consultarOperacao('listar tarefas')),/Tarefa A/);
 assert.ok(C.catalogoOperacional().some(x=>x.id==='preparar_tarefa'));
 setRole('usuario');assert.ok(!C.catalogoOperacional().some(x=>x.id==='mlv'||x.id==='mercado'));
 assert.match(JSON.stringify(C.consultarOperacao('abrir inteligência de mercado')),/não está disponível/);
 assert.equal(calls.length,0);
 assert.equal(C.consultarOperacao('O que é Challenger Sales?'),null);
});
test('Fundação: planejamento composto, sem alterações e sem chamada de IA',()=>{
 const {S,C,make,calls}=operacionalFixture();make('1','Alfa');const antes=S.revisao();
 const x=C.consultarOperacao('Planejar meu dia');
 assert.match(x.resumo,/Plano do dia/);assert.match(JSON.stringify(x),/Nenhuma atividade foi criada/);
 assert.equal(S.revisao(),antes);assert.equal(calls.length,0);
});
test('Fundação: tarefa e transferência usam somente formulário original, token privado de uso único, validação na confirmação',()=>{
 const {W,S,C,make,calls,setScope}=operacionalFixture(),o=make('1','Alfa');
 const before=S.revisao(),out=C.consultarOperacao('Criar tarefa para Alfa');
 assert.equal(out.operacoes.length,1);let guard,abertas=0;
 const adapters={tarefa:(id,validar)=>{assert.equal(id,o.id);guard=validar;abertas++;}};
 assert.throws(()=>C.abrirOperacao({...out.operacoes[0]},adapters),/inválida/);
 const r=C.abrirOperacao(out.operacoes[0],adapters);assert.equal(r.gravado,false);assert.equal(abertas,1);assert.equal(S.revisao(),before);assert.equal(guard(),true);
 assert.throws(()=>C.abrirOperacao(out.operacoes[0],adapters),/já utilizada/);
 const p=C.consultarOperacao('Transferir oportunidade Projeto Alfa');
 let g2;C.abrirOperacao(p.operacoes[0],{transferir:(id,g)=>{assert.equal(id,o.id);g2=g;}});
 assert.equal(g2(),true);
 setScope({tenant:'B',assinatura:'B:user'});assert.equal(guard(),false);assert.equal(g2(),false);assert.equal(calls.length,0);
});
test('Fundação: alvo inexistente, homônimo, sessão ausente, alteração de revisão e contexto explícito não escrevem',()=>{
 const {W,S,C,make,setScope,setRole}=operacionalFixture();
 const a=make('1','Alfa'),b=make('2','Alfa'),hidden=make('3','SIGILO','B');
 assert.equal(C.consultarOperacao('Criar tarefa para SIGILO').operacoes,undefined);
 assert.equal(C.consultarOperacao('Criar tarefa para Alfa').operacoes,undefined);
 assert.equal(C.consultarOperacao('Criar tarefa para oportunidade atual','#/hoje').operacoes,undefined);
 const x=C.consultarOperacao('Criar tarefa para oportunidade atual','#/op/'+a.id);
 assert.equal(x.operacoes.length,1);
 S.criarTarefa({titulo:'Atividade existente',oportunidadeId:a.id,tenantId:'A'});
 let called=0;
 assert.throws(()=>C.abrirOperacao(x.operacoes[0],{tarefa:()=>called++}),/mudou/);assert.equal(called,0);
 const y=C.consultarOperacao('Criar tarefa para oportunidade atual','#/op/'+b.id);
 setRole('usuario');assert.throws(()=>C.abrirOperacao(y.operacoes[0],{tarefa:()=>called++}),/mudou/);
 W.IADNuvem.conectado=()=>false;
 assert.equal(C.consultarOperacao('Criar tarefa para oportunidade atual','#/op/'+b.id).operacoes,undefined);
 assert.equal(called,0);
 assert.equal(C.consultarOperacao('Criar tarefa para Alfa; transferir oportunidade Alfa'),null);
 assert.equal(C.consultarOperacao('Não criar tarefa para Alfa'),null);
});
test('Fundação: integração do formulário original valida autorização antes de gravar e não usa SQL livre',()=>{
 const app=fs.readFileSync('src/app.js','utf8'),multi=fs.readFileSync('src/multipipeline-view.mjs','utf8');
 const inicio=app.indexOf("U.formulario(op ? 'Nova tarefa' : 'Criar tarefa'");
 const guarda=app.indexOf("typeof o.validarOperacao==='function'",inicio);
 const gravar=app.indexOf('Store.criarTarefa({',inicio);
 assert.ok(inicio>=0&&guarda>inicio&&gravar>guarda);
 const transfer=multi.slice(multi.indexOf('function transferir(opId,validarOperacao)'));
 assert.ok(transfer.indexOf("!validarOperacao()")<transfer.indexOf('App.moverEtapaPersonalizada'));
 assert.match(app,/C\.abrirOperacao\(ticket,\{tarefa:/);
 assert.match(app,/C\.consultarOperacao\?\.\(texto/);
});

test('Fundação: vínculo de conta cruzado não permite preparar ação',()=>{
 const {S,C,make}=operacionalFixture(),a=make('1','Alfa'),b=make('2','SIGILO','B');
 S.atualizarOportunidade(a.id,{contaId:b.contaId});
 const out=C.consultarOperacao('Criar tarefa para oportunidade atual','#/op/'+a.id);
 assert.equal(out.operacoes,undefined);assert.doesNotMatch(JSON.stringify(out),/SIGILO/);
});
