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

test('entradas comerciais distinguem entidades, período e origem sem tokens',async()=>{const {S,C,make,calls}=fixture();const a=make('1','Nova LH'),b=make('2','Manual'),c=make('3','OUTRA_EMPRESA','B');S.atualizarOportunidade(a.id,{origem:'Linked Helper'});S.criarOportunidade({id:'antiga',titulo:'Ontem LH',contaId:a.contaId,tenantId:'A',origem:'Linked Helper',criadoEm:S.daquiADias(-1)});for(const q of ['Quais oportunidades entraram hoje?','Quantas novas oportunidades recebemos hoje?','Quais negócios foram cadastrados hoje?']){const r=C.consultaEntradas(q);assert.match(r.resumo,/^2 oportunidades criadas/);assert.doesNotMatch(JSON.stringify(r),/OUTRA_EMPRESA|Ontem LH/);}const lh=C.consultaEntradas('Quais oportunidades chegaram hoje pelo LinkedHelper?');assert.match(lh.resumo,/^1 oportunidades criadas via LinkedHelper/);assert.match(C.consultaEntradas('Quais contas novas do LH hoje?').resumo,/^1 contas novas/);assert.match(C.consultaEntradas('Quais oportunidades entraram ontem?').resumo,/^1 oportunidades/);assert.match(C.consultaEntradas('Quais oportunidades entraram?').resumo,/Qual período/);assert.notEqual(C.entenderAqui('Quais oportunidades entraram hoje?')?.id,'tarefas_hoje');assert.equal(C.entenderAqui('Quais minhas tarefas do dia?').id,'tarefas_hoje');assert.equal(C.entenderAqui('Minha semana').id,'semana');assert.equal(calls.length,0);const combo=await C.consultarCombinado('Quais oportunidades entraram hoje?; O que é MEDDPICC?');assert.match(combo.resumo,/2 de 2/);});

test('Recebimentos LH: consulta autorizada, data, ausência de IA e falha segura',async()=>{const {W,S,C,calls,setScope}=fixture();const rpc=[];const hoje=S.hoje();W.IADNuvem.gestaoRPC=async(n,p)=>{rpc.push([n,p]);return {tenant:'A',de:p.p_de,ate:p.p_ate,recibos:12,importados:12,reservados:0,excluidos:0,fila:{recebidas:12,baixadas:12,pendentes:0},vinculos:{conta:{total:11,novas:6,anteriores:5,sem_data:0},contato:{total:12,novas:7,anteriores:5,sem_data:0},oportunidade:{total:11,novas:6,anteriores:5,sem_data:0}},amostra:[{tipo:'oportunidade',id:'o1',nome:'QA',criado:hoje}]};};for(const q of ['Quantos recebimentos do LH hoje?','Quais contas novas do LinkedHelper hoje?','Quais oportunidades entraram hoje pelo LH?','Quais contatos importados ontem pelo LinkedHelper?']){const p=C.pedidoRecebimentosLH(q);assert.ok(p);const r=await C.consultarRecebimentosLH(p);assert.match(JSON.stringify(r),/12 recibos|12 importados/);assert.doesNotMatch(JSON.stringify(r),/tarefas em atraso/);}assert.equal(rpc.length,4);assert.equal(calls.length,0);assert.equal(C.pedidoRecebimentosLH('Quais minhas tarefas hoje?'),null);assert.ok(C.pedidoRecebimentosLH('Recebimentos LH').erro);assert.ok(C.pedidoRecebimentosLH('Recebimentos LH últimos 999 dias').erro);assert.equal(rpc[0][0],'iad_lh_relatorio_recebimentos');assert.equal(rpc[0][1].p_de,hoje);assert.equal(rpc[0][1].p_tenant,'A');const comp=await C.consultarCombinado('Quantos recebimentos LH hoje?; O que é MEDDPICC?');assert.match(comp.resumo,/2 de 2/);W.IADNuvem.gestaoRPC=async()=>{throw Error('off')};assert.match(JSON.stringify(await C.consultarRecebimentosLH(C.pedidoRecebimentosLH('Recebimentos LH hoje'))),/Nenhum número foi estimado/);W.IADNuvem.gestaoRPC=async()=>{setScope({tenant:'B',assinatura:'B:user'});return {tenant:'A'}};assert.match(JSON.stringify(await C.consultarRecebimentosLH(C.pedidoRecebimentosLH('Recebimentos LH hoje'))),/alterada durante/);assert.equal(calls.length,0);});

test('Entradas: período inválido nunca vira hoje; consultas conjuntas preservam entidades',()=>{const {C,S,make,calls}=fixture();make('1','Conta A');make('2','Outra empresa','B');S.criarConta({id:'somente-conta',nome:'Conta sem oportunidade',tenantId:'A'});for(const n of [0,366,999,1000,99999]){const q='Quais oportunidades entraram hoje nos últimos '+n+' dias?';assert.equal(C.consultaEntradas(q).resumo,'Período inválido');assert.ok(C.pedidoRecebimentosLH('Recebimentos LH hoje nos últimos '+n+' dias').erro);}assert.match(C.consultaEntradas('Quais oportunidades entraram nos últimos 365 dias?').resumo,/^1 oportunidades/);const a=C.consultaEntradas('Quais contas e oportunidades entraram hoje?');assert.match(a.resumo,/2 contas · 1 oportunidades/);assert.match(JSON.stringify(a),/Conta sem oportunidade/);assert.doesNotMatch(JSON.stringify(a),/Outra empresa/);assert.match(C.consultaEntradas('Quais oportunidades entraram hoje?').resumo,/^1 oportunidades criadas/);assert.equal(calls.length,0);});

test('Apresentação de entradas: totais e listas estruturados sem alterar linhas ou consumir IA',()=>{const {C,make,calls}=fixture();make('1','Conta A');make('2','Empresa oculta','B');const r=C.consultaEntradas('Quais contas e oportunidades entraram hoje?');assert.equal(r.apresentacao.grupos.length,2);assert.equal(r.apresentacao.grupos[0].total,1);assert.equal(r.apresentacao.grupos[1].itens[0].ir,'#/op/o1');assert.doesNotMatch(JSON.stringify(r),/Empresa oculta/);assert.equal(calls.length,0);});
