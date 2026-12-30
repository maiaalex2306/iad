import test from 'node:test';
import {removerDocumentoAtivo,restaurarDocumentoAtivo,documentosValidados as fontesAtivas,METODOLOGIA_ACR,contextoInterdocumental,prepararConsolidacao,aplicarConsolidacao,reconciliarDocumento,planejarConsolidacao,prepararContextoCampanha,estadoEstrategico,reconciliarAvisosFontes,campanhasPlanejadas,promptsCampanha,prepararContextoMaterial,incorporarTeseCampanha,normalizarCNA,resumoPipeline,recuperarEstrategiaAnterior,validarNovaCampanha,PAPEIS_DECISAO,preservarDiretrizesCampanha} from '../src/estrategia-core.mjs';
import assert from 'node:assert/strict';
import {MLV,CHALLENGER,TESE,COREOGRAFIA,normalizar,aplicarProposta,contextoAprovado,divisaoTexto,temValidacao,podeAcessar,urlPublica,calcularCNA,lerProcessamento,marcarProcessamento,obterJSONEstrategico,validarPropostaIA,SCHEMA_PROPOSTA_ESTRATEGICA,SCHEMA_CONHECIMENTO,SCHEMA_CAMPANHA,parametrosJSONClaude,extrairJSONClaude,LimiteSaidaEstrategica,trechosEstrategicos,subdividirTrechoEstrategico,CODIGO_LIMITE_SAIDA,converterPropostaEstruturada,converterConhecimento,incorporarConhecimento,documentosValidados,validarCampanha,textoCampanha,MSG_IDS,POST_IDS,codigoCampanha,listarCampanhas,selecionarFontesCampanha,coberturaFonte,secaoDocumento,pesquisasLiterais,preservarPesquisasCampanha,SCHEMA_LEITURA_DOCUMENTAL,converterLeituraDocumental,unidadesLeitura,avaliarDocumento,textoInformativo,RespostaEstrategicaInvalida,converterLeituraIncremental,planejarLeitura,registrarFaixaPendente} from '../src/estrategia-core.mjs';
test('estrutura metodológica universal',()=>{assert.deepEqual([MLV.length,CHALLENGER.length,TESE.length,COREOGRAFIA.length],[13,7,9,6]);assert.equal(Object.keys(normalizar(null).mlv).length,13);});
test('fato sem evidência vira hipótese; IA não aprova',()=>{const r=aplicarProposta({}, {mlv:{'01':{texto:'Indústria',tipo:'fato',estado:'A',evidencias:[{documento:'d',trecho:'inventado'}]}}},'d','A reunião aprovou o mercado industrial.');assert.equal(r.conteudo.mlv['01'].tipo,'hipotese');assert.equal(r.conteudo.mlv['01'].estado,'P');});
test('preserva campos anteriores e valida fonte literal',()=>{const base={mlv:{'02':{texto:'Dor anterior',estado:'A'}}};const r=aplicarProposta(base,{mlv:{'01':{texto:'Mercado B2B',tipo:'decisao',evidencias:[{documento:'d',trecho:'Mercado B2B'}]}}},'d','Mercado B2B confirmado');assert.equal(r.conteudo.mlv['02'].texto,'Dor anterior');assert.equal(r.conteudo.mlv['01'].tipo,'decisao');assert.equal(r.conteudo.mlv['01'].evidencias.length,1);assert.equal(r.conteudo.mlv['01'].estado,'P');});
test('somente estratégia validada compõe contexto de criação',()=>{const x={mlv:{'01':{texto:'A',estado:'A'},'02':{texto:'B',estado:'P'}},teses:[{titulo:'A',estado:'A'},{titulo:'B',estado:'P'}]};const s=contextoAprovado(x);assert.equal(s.mlv['01'].texto,'A');assert.equal(s.mlv['02'].texto,'');assert.equal(s.teses.length,1);assert.equal(temValidacao(x),true);assert.equal(temValidacao({}),false);});
test('divisão não trunca nem perde caracteres',()=>{const t=('Texto de reunião 😀\n').repeat(6000);const p=divisaoTexto(t);assert.ok(p.length>1);assert.equal(p.map(x=>t.slice(x.inicio,x.fim)).join(''),t);assert.throws(()=>divisaoTexto(''));});
test('gestor autenticado apenas',()=>{const s={user:{id:'u'},access_token:'t'};assert.ok(podeAcessar({id:'u',papel:'gestor',tenantId:'e'},s));for(const papel of ['admin','usuario','finder','sdr'])assert.equal(podeAcessar({id:'u',papel,tenantId:'e'},s),false);assert.equal(podeAcessar({id:'outro',papel:'gestor',tenantId:'e'},s),false);});
test('URL segura',()=>{assert.equal(urlPublica('javascript:alert(1)'),'');assert.equal(urlPublica('https://a.example/news'),'https://a.example/news');});

test('CNA separa capacidade e economia, sem ROI artificial',()=>{const c=calcularCNA({volume:1000,minutos:6,custoHora:45,percentual:40,investimento:5000,mensalidade:500});assert.equal(c.horas,100);assert.equal(c.capacidade,4500);assert.equal(c.economia,1800);assert.equal(c.liquido,1300);assert.equal(calcularCNA().payback,null);assert.equal(calcularCNA().roi,null);});
test('atualizar uma tese nunca mantém aprovação automática',()=>{const b={teses:[{titulo:'Tese A',oferta:'X',estado:'A',etapas:['Original']}]};const r=aplicarProposta(b,{teses:[{titulo:'Tese A',oferta:'Y'}]},'d','Texto');assert.equal(r.conteudo.teses[0].oferta,'Y');assert.equal(r.conteudo.teses[0].etapas[0],'Original');assert.equal(r.conteudo.teses[0].estado,'P');});

test('recupera JSON inválido uma única vez sem aplicar resposta truncada',async()=>{const chamadas=[];const r=await obterJSONEstrategico(async(retry)=>{chamadas.push(retry);return retry?'{"mlv":{"01":{"texto":"Indústria"}}}':'{"mlv":';},JSON.parse,validarPropostaIA);assert.deepEqual(chamadas,[false,true]);assert.equal(r.mlv['01'].texto,'Indústria');});
test('recuperação também exige a estrutura real e não inventa fatos',async()=>{let n=0;await assert.rejects(obterJSONEstrategico(async()=>{n++;return '{"mlv":[]}'},JSON.parse,validarPropostaIA),/JSON estratégico válido/);assert.equal(n,2);});
test('recusa do provedor não gera retry de JSON',async()=>{let n=0;await assert.rejects(obterJSONEstrategico(async()=>{n++;throw Error('HTTP 400')},JSON.parse),/HTTP 400/);assert.equal(n,1);});
test('checkpoint legado e lotes mantêm progresso de documentos independentes',()=>{let p=normalizar({processamento:{documento:'a',fim:100,total:200,completo:false}}).processamento;assert.equal(lerProcessamento(p,'a',200).fim,100);p=marcarProcessamento(p,'b',300,300);assert.equal(lerProcessamento(p,'a',200).fim,100);assert.equal(lerProcessamento(p,'b',300).completo,true);p=marcarProcessamento(p,'a',200,200);assert.equal(lerProcessamento(p,'b',300).fim,300);assert.equal(lerProcessamento(p,'b',301).fim,0);assert.equal(lerProcessamento(normalizar({processamento:p}).processamento,'a',200).completo,true);});

test('Sonnet 5.5: contrato enviado sem tools nem tool_choice forçado',()=>{for(const schema of [SCHEMA_PROPOSTA_ESTRATEGICA,SCHEMA_CONHECIMENTO,SCHEMA_CAMPANHA]){const body={model:'claude-sonnet-5-5',max_tokens:11000,messages:[{role:'user',content:'Teste'}],...parametrosJSONClaude(schema)};assert.equal(Object.hasOwn(body,'tools'),false);assert.equal(Object.hasOwn(body,'tool_choice'),false);assert.deepEqual(body.output_config,{format:{type:'json_schema',schema}});}assert.deepEqual(parametrosJSONClaude(),{});});
test('Claude JSON nativo exclui thinking e mantém evidência e proposta',()=>{const entrada={blocos:[{grupo:'mlv',id:'01',texto:'Indústrias',tipo:'decisao',evidencias:['Indústrias'],pendencia:''}],teses:[]};const raw=extrairJSONClaude({stop_reason:'end_turn',content:[{type:'thinking',thinking:'{texto não JSON}'},{type:'text',text:JSON.stringify(entrada)}]});const p=converterPropostaEstruturada(JSON.parse(raw),'doc');assert.ok(validarPropostaIA(p));assert.equal(aplicarProposta({},p,'doc','Indústrias').conteudo.mlv['01'].tipo,'decisao');assert.equal(p.mlv['01'].evidencias[0].documento,'doc');});
test('Claude incompleto, recusado, inválido ou tool_use não confirma progresso',()=>{const b={type:'text',text:'{"blocos":[],"teses":[]}'};assert.throws(()=>extrairJSONClaude({stop_reason:'max_tokens',content:[b]}),/limite/);assert.throws(()=>extrairJSONClaude({stop_reason:'refusal',content:[b]}),/refusal/);assert.throws(()=>extrairJSONClaude({stop_reason:'end_turn',content:[{type:'text',text:'texto {"blocos":[]}'}]}),/sintaticamente/);assert.throws(()=>extrairJSONClaude({stop_reason:'end_turn',content:[{type:'tool_use',name:'registrar',input:{}}]}),/ferramenta/);assert.throws(()=>extrairJSONClaude({stop_reason:'end_turn',content:[{type:'thinking',thinking:'{}'}]}),/não devolveu/);});
test('contrato estruturado recusa IDs inválidos, duplicatas e teses incompletas',()=>{const b={grupo:'challenger',id:'01',texto:'Insight',tipo:'hipotese',evidencias:[],pendencia:''};assert.equal(converterPropostaEstruturada({blocos:[{...b,id:'13'}],teses:[]},'d'),null);assert.equal(converterPropostaEstruturada({blocos:[b,b],teses:[]},'d'),null);assert.equal(converterPropostaEstruturada({blocos:[b],teses:[{titulo:'incompleta'}]},'d'),null);assert.ok(validarPropostaIA(converterPropostaEstruturada({blocos:[],teses:[]},'d')));assert.equal(SCHEMA_PROPOSTA_ESTRATEGICA.additionalProperties,false);});

test('inventário diferencia documento MLV de manual, preserva itens entre trechos e exige evidência literal',()=>{const raw={classificacao:{tipo:'mlv',finalidade:'Estratégia'},blocos:[],teses:[],itens:[{categoria:'metrica',tema:'Meta',campanha:'',codigo:'',texto:'2 clientes/mês',tipo:'decisao',evidencias:['2 clientes/mês']}],sem_informacao:''};const a=converterConhecimento(raw,'a','Meta: 2 clientes/mês');assert.ok(a);assert.equal(converterConhecimento(raw,'a','Texto diferente'),null);let b=incorporarConhecimento({},a.extracao,'a','MLV',0,20);const r={...raw,classificacao:{tipo:'manual_campanhas',finalidade:'Campanhas'},itens:[{...raw.itens[0],categoria:'mensagem',campanha:'C01',codigo:'MSG-LIKE',texto:'Agradecer interação',evidencias:['Agradecer interação']}]};const p=converterConhecimento(r,'b','Agradecer interação');b=incorporarConhecimento(b,p.extracao,'b','Manual',0,20);b=incorporarConhecimento(b,a.extracao,'a','MLV',20,40);assert.equal(b.conhecimento.a.itens.length,1);assert.equal(b.conhecimento.a.trechos.length,2);assert.equal(b.conhecimento.b.itens[0].codigo,'C01-MSG-LIKE');assert.deepEqual(documentosValidados(b),{});b.conhecimento.a.validado=true;assert.equal(Object.keys(contextoAprovado(b).conhecimento).length,1);});
test('acréscimos com inventário preservam informação anterior',()=>{const base={mlv:{'01':{texto:'Indústria SP',tipo:'decisao',estado:'A',evidencias:[{documento:'a',trecho:'Indústria SP'}]}}};const r=aplicarProposta(base,{extracao:{},mlv:{'01':{texto:'Protheus',tipo:'decisao',evidencias:[{documento:'b',trecho:'Protheus'}]}}},'b','Protheus');assert.ok(r.conteudo.mlv['01'].texto.includes('Indústria SP'));assert.ok(r.conteudo.mlv['01'].texto.includes('Protheus'));assert.equal(r.conteudo.mlv['01'].evidencias.length,2);assert.equal(r.conteudo.mlv['01'].estado,'P');});
test('campanha exige sete diretrizes distintas e cinco posts, com tese e coreografia',()=>{const item=id=>({id,tema:'Abordagem '+id,objetivo:'Avaliar processo '+id,orientacao:'Investigar o fluxo associado a '+id,cta:'Perguntar pelo indicador'});const x={titulo:'Campanha de custos',objetivo:'Investigar custos industriais',oferta:'Oferta',prioridade:'Alta',icp:'Indústria',exclusoes:'Clientes',personas:{A:'Gestor',B:'Coordenador',C:'Analista'},pesquisas:[{codigo:'P01',campo:'Cargo',expressao:'"Gestor"',filtros:'SP'}],tese:Array.from({length:9},(_,i)=>'Etapa de diagnóstico '+(i+1)),coreografia:Array.from({length:6},(_,i)=>'Movimento consultivo '+(i+1)),mapa:'Decisor',cna:'Medir',mensagens:MSG_IDS.map(item),posts:POST_IDS.map(item),cadencia:'Parar na resposta',indicadores:'Reuniões',pendencias:[]};assert.ok(validarCampanha(x));assert.ok(textoCampanha(x).includes('MSG-CONECTA'));assert.ok(textoCampanha(x).includes('POST-05'));const linkedin=promptsCampanha(x,'linkedin');assert.equal(linkedin.length,12);assert.equal(linkedin.filter(p=>MSG_IDS.includes(p.id)).length,7);assert.ok(linkedin[0].prompt.includes('{post}')&&linkedin[0].prompt.includes('Persona A: Gestor'));assert.ok(linkedin[1].prompt.includes('Convite breve'));assert.ok(linkedin[2].prompt.includes('Somente após conexão aceita'));assert.match(linkedin[0].prompt,/agradeça a interação específica/);assert.match(linkedin.find(p=>p.id==='MSG-03').prompt,/abertura confirmada/);assert.match(linkedin.find(p=>p.id==='MSG-05').prompt,/encerramento cordial/);assert.equal(promptsCampanha(x,'post').length,5);assert.equal(promptsCampanha(x,'email').length,5);assert.ok(promptsCampanha(x,'email')[0].prompt.includes('Assunto'));assert.equal(promptsCampanha(x,'whatsapp').length,5);assert.ok(promptsCampanha(x,'reuniao')[0].prompt.includes('CNA: Medir'));assert.ok(promptsCampanha(x,'consulta')[0].prompt.includes('{pergunta_gestor}'));assert.ok(promptsCampanha(x,'consulta')[0].prompt.includes('{historico_conta}'));assert.ok(promptsCampanha(x,'reuniao')[0].prompt.includes('objeções'));assert.ok(promptsCampanha(x,'email')[0].prompt.includes('Assunto, saudação'));assert.ok(promptsCampanha(x,'whatsapp')[0].prompt.includes('Primeiro contato autorizado'));assert.ok(promptsCampanha(x,'post')[0].prompt.includes('{regras_editoriais}'));const r=incorporarTeseCampanha({},'C01',x);assert.equal(r.adicionada,true);assert.equal(r.conteudo.teses[0].estado,'P');assert.deepEqual(r.conteudo.teses[0].etapas,x.tese);assert.equal(incorporarTeseCampanha(r.conteudo,'C01',x).adicionada,false);assert.equal(validarNovaCampanha(x),false);const novo={...x,mapa_papeis:Object.fromEntries(PAPEIS_DECISAO.map(k=>[k,'Papel '+k+' a confirmar'])),regras_comunicacao:'Não citar fornecedores sem autorização; voz profissional.'};assert.equal(validarNovaCampanha(novo),true);assert.equal(validarNovaCampanha({...novo,mapa_papeis:{dono:'Gestor'}}),false);assert.equal(incorporarTeseCampanha({},'C02',novo).conteudo.teses[0].mapa.decisor,'Papel decisor a confirmar');assert.match(promptsCampanha(novo,'email')[0].prompt,/Não citar fornecedores sem autorização/);assert.equal(validarCampanha({...x,mensagens:x.mensagens.slice(1)}),false);assert.equal(validarCampanha({...x,posts:Array(5).fill(x.posts[0])}),false);});

test('cobertura detecta pesquisa e post identificados no cabeçalho do documento',()=>{const fonte='C01-A1 | Direção e controladoria\n("CFO" OR "Controller")\nC01-P01 | DESPERTAR\nTema\nTexto menciona C02-P01';assert.deepEqual(coberturaFonte(fonte,[{codigo:'C01-A1'}]).ausentes,['C01-P01']);assert.deepEqual(coberturaFonte(fonte,[{codigo:'C01-A1'},{codigo:'C01-P01'}]).ausentes,[]);});
test('campanha selecionada por ID utiliza regras gerais e somente os itens correspondentes',()=>{const x={conhecimento:{d:{titulo:'Manual',tipo:'manual_campanhas',validado:true,itens:[{campanha:'C01 — Custos',categoria:'campanha',texto:'Custos'},{campanha:'C01',texto:'Pesquisa'},{campanha:'C02',texto:'Não pertence'},{texto:'Regra geral'}]}}};assert.equal(codigoCampanha('C01 — Custos'),'C01');assert.deepEqual(listarCampanhas(x).map(c=>c.id),['C01']);assert.deepEqual(selecionarFontesCampanha(x,'C01')[0].itens.map(i=>i.texto),['Custos','Pesquisa','Regra geral']);});

test('mensagens em tabelas DOCX achatadas mantêm campanha mesmo em novo trecho',()=>{const s=secaoDocumento('C01 / 04 — CONVERSAS\nSete orientações');const fonte='MSG-01\nConhecer a realidade\nMSG-LIKE\nAgradecer';assert.deepEqual(coberturaFonte(fonte,[{codigo:'C01-MSG-01'}],s).ausentes,['C01-MSG-LIKE']);});
test('preserva expressão booleana literal sem depender da reformulação da IA',()=>{const fonte='C01-A1 | Direção\n("CFO" OR "Controller")';const raw={classificacao:{tipo:'manual_campanhas',finalidade:'Campanhas'},blocos:[],teses:[],itens:[],sem_informacao:'Nenhum outro dado'};const p=converterConhecimento(raw,'d',fonte);assert.ok(p);assert.equal(p.extracao.itens[0].texto,'("CFO" OR "Controller")');assert.equal(p.extracao.itens[0].campanha,'C01');assert.equal(p.extracao.itens[0].codigo,'C01-A1');});

test('campanha não pode omitir pesquisa literal da fonte nem substituir a expressão original',()=>{const fontes=[{itens:[{categoria:'pesquisa',codigo:'C01-A1',expressao:'("CFO" OR "Controller")'}]}];assert.equal(preservarPesquisasCampanha({pesquisas:[]},fontes),null);const x=preservarPesquisasCampanha({pesquisas:[{codigo:'c01-a1',campo:'Cargo',expressao:'CFO',filtros:'SP'}]},fontes);assert.equal(x.pesquisas[0].codigo,'C01-A1');assert.equal(x.pesquisas[0].expressao,'("CFO" OR "Controller")');});

test('Sonnet 5.5 reserva saída para extração e briefing operacional, sem alterar descoberta e outros modelos',()=>{const p=parametrosJSONClaude(SCHEMA_CONHECIMENTO,'claude-sonnet-5-5');assert.deepEqual(p.thinking,{type:'between_tools'});assert.equal(p.output_config.effort,'high');assert.equal(p.output_config.format.schema,SCHEMA_CONHECIMENTO);const b=parametrosJSONClaude(SCHEMA_CAMPANHA,'claude-sonnet-5-5');assert.deepEqual(b.thinking,{type:'between_tools'});assert.equal(b.output_config.effort,'high');assert.equal(b.output_config.format.schema,SCHEMA_CAMPANHA);assert.equal(parametrosJSONClaude(SCHEMA_PROPOSTA_ESTRATEGICA,'claude-sonnet-5-5').thinking,undefined);assert.equal(parametrosJSONClaude(SCHEMA_CONHECIMENTO,'claude-sonnet-4-6').thinking,undefined);assert.equal(parametrosJSONClaude(SCHEMA_CAMPANHA,'claude-sonnet-4-6').thinking,undefined);assert.throws(()=>extrairJSONClaude({stop_reason:'max_tokens'}),LimiteSaidaEstrategica);});
test('subdivisão de trechos mantém texto integral e offsets, não repete faixa mínima',()=>{const fonte=('Dados industriais e indicadores.\n').repeat(250);const partes=trechosEstrategicos(fonte);assert.equal(partes.map(p=>fonte.slice(p.inicio,p.fim)).join(''),fonte);assert.ok(partes.length>1);const menores=subdividirTrechoEstrategico(fonte,partes[0]);assert.ok(menores.length>1);assert.equal(menores.map(p=>fonte.slice(p.inicio,p.fim)).join(''),fonte.slice(0,partes[0].fim));assert.deepEqual(subdividirTrechoEstrategico(fonte,{inicio:0,fim:1000}),[]);assert.equal(CODIGO_LIMITE_SAIDA,'IA_LIMITE_SAIDA');});

const leitura=(fonte,itens,opts={})=>({classificacao:{tipo:opts.tipo||'ata',finalidade:'Planejamento comercial',grupos_completos:opts.grupos||[]},cobertura:unidadesLeitura(fonte).map(u=>({id:u.id,estado:itens.some(i=>i.origens.includes(u.id))?'extraida':'sem_relevancia',justificativa:'Rodapé ou informação administrativa'})),itens,teses:opts.teses||[]});
const info=(texto,destinos=[],extra={})=>({categoria:'decisao',tema:'Estratégia',campanha:'',codigo:'',texto,tipo:'decisao',origens:['u1'],destinos,...extra});
function aplicarLeitura(fonte,raw,id='doc'){const p=converterLeituraDocumental(raw,id,fonte);assert.ok(p);return incorporarConhecimento(aplicarProposta({},p,id,fonte).conteudo,p.extracao,id,'Documento',0,fonte.length);}
test('texto corrido informal e português europeu alimentam o mesmo bloco sem códigos',()=>{for(const fonte of ['A gente quer vender para fábricas pequenas do interior, principalmente gestores de produção.','O nosso público-alvo são pequenas unidades fabris no interior; pretendemos contactar os responsáveis pela produção.','P/ 2027 foco: fábricas pequenas do interior; falar c/ gestores produção.']){const raw=leitura(fonte,[info('Pequenas fábricas do interior; gestores de produção',['mlv:01'])]);const b=aplicarLeitura(fonte,raw);assert.equal(b.mlv['01'].texto,'Pequenas fábricas do interior; gestores de produção');assert.equal(b.mlv['01'].evidencias[0].trecho,fonte);assert.equal(avaliarDocumento(b,'doc',fonte.length).ok,true);}});
test('documento complementar não é obrigado a preencher 20 blocos',()=>{const fonte='Preço da implantação: R$ 2.500. Mensalidade: R$ 300.';const b=aplicarLeitura(fonte,leitura(fonte,[info(fonte,['mlv:06'],{categoria:'oferta'})],{tipo:'catalogo'}));assert.equal(avaliarDocumento(b,'doc',fonte.length).ok,true);assert.equal(Object.values(b.mlv).filter(v=>v.texto).length,1);});
test('não confunde texto examinado com conhecimento completo',()=>{const fonte='Mercado, problemas e proposta de valor são os três assuntos apresentados.';const vazio=aplicarLeitura(fonte,leitura(fonte,[],{tipo:'mlv',grupos:['mlv']}));const a=avaliarDocumento(vazio,'doc',fonte.length);assert.equal(a.ok,false);assert.ok(a.pendencias.some(s=>s.includes('Nenhum conhecimento')));const parcial=aplicarLeitura(fonte,leitura(fonte,[info('Mercado de empresas',['mlv:01'])],{tipo:'mlv',grupos:['mlv']}));assert.equal(avaliarDocumento(parcial,'doc',fonte.length).ok,false);assert.equal(lerProcessamento(marcarProcessamento({},'doc',fonte.length,fonte.length,false),'doc',fonte.length).completo,false);});
test('cobertura de todas as unidades, offsets e vínculo de fonte são exigidos',()=>{const fonte=('Informação sobre produção e custos.\n').repeat(50);const us=unidadesLeitura(fonte);assert.equal(us.map(u=>u.texto).join(''),fonte);const raw=leitura(fonte,[info('Investigar custos industriais',['mlv:02'])]);assert.ok(converterLeituraDocumental(raw,'doc',fonte));assert.equal(converterLeituraDocumental({...raw,cobertura:raw.cobertura.slice(1)},'doc',fonte),null);assert.equal(converterLeituraDocumental({...raw,itens:[info('Investigar custos',['mlv:02'],{origens:['fantasma']})]},'doc',fonte),null);assert.equal(converterLeituraDocumental({...raw,cobertura:raw.cobertura.map(u=>({...u,estado:'extraida'}))},'doc',fonte),null);});
test('marcadores sem conteúdo ou vinculados a categoria incorreta são recusados',()=>{const fonte='C01-P01 | DESPERTAR\nSua indústria conhece o custo real?\nC01-P02 | RESSIGNIFICAR\nRevisar os dados de produção.';const itens=[info('Genérico',[],{categoria:'post',codigo:'C01-P01',campanha:'C01'}),info('Revisar dados da produção',[],{categoria:'post',codigo:'C01-P02',campanha:'C01'})];assert.equal(converterLeituraDocumental(leitura(fonte,itens),'doc',fonte),null);itens[0].texto='Contrastar custo calculado e custo real';itens[0].categoria='outro';assert.equal(converterLeituraDocumental(leitura(fonte,itens),'doc',fonte),null);itens[0].categoria='post';assert.ok(converterLeituraDocumental(leitura(fonte,itens),'doc',fonte));});
test('seis teses explícitas no mesmo trecho são preservadas e nenhuma é aprovada',()=>{const fonte=Array.from({length:6},(_,i)=>'Tese '+(i+1)+': fato | paradoxo | problema | consequência | perspectiva | evidência | forma | solução | ação').join('\n');const teses=Array.from({length:6},(_,i)=>({titulo:'Tese de campanha '+(i+1),oferta:'Oferta '+(i+1),segmento:'Indústria',persona:'Gestor',etapas:['fato','paradoxo','problema','consequência','perspectiva','evidência','forma','solução','ação'],coreografia:Array(6).fill(''),decisao:'Diagnóstico',mapa:{dono:'',mobilizador:'',validador:'',patrocinador:'',decisor:'',bloqueador:''},origens:['u1']}));const b=aplicarLeitura(fonte,leitura(fonte,[info('Seis hipóteses de campanhas',[],{categoria:'tese'})],{tipo:'challenger',teses}));assert.equal(b.teses.length,6);assert.ok(b.teses.every(t=>t.estado==='P'));});
test('pendência semântica preserva informação parcial, sem declarar conclusão',()=>{const fonte='O mercado é indústria. O preço ainda depende da reunião.';const raw=leitura(fonte,[info('Mercado industrial',['mlv:01'])]);raw.cobertura[0]={id:'u1',estado:'pendente',justificativa:'Preço depende de reunião posterior'};const b=aplicarLeitura(fonte,raw);assert.equal(b.mlv['01'].texto,'Mercado industrial');assert.equal(avaliarDocumento(b,'doc',fonte.length).ok,false);});
test('o novo esquema de leitura usa JSON nativo com controle de raciocínio',()=>{assert.equal(parametrosJSONClaude(SCHEMA_LEITURA_DOCUMENTAL,'claude-sonnet-5-5').thinking.type,'between_tools');assert.equal(textoInformativo('Informação não especificada'),false);assert.equal(textoInformativo('CFO'),true);});

test('tese isolada não precisa ser duplicada em outro item para representar conhecimento',()=>{const fonte='Tese: o custo do cadastro excede o tempo de digitação.';const t={titulo:'Custo do cadastro',oferta:'Revisão do processo',segmento:'',persona:'',etapas:['Cadastro no ERP','Custo além da digitação','','','','','','',''],coreografia:Array(6).fill(''),decisao:'',mapa:{dono:'',mobilizador:'',validador:'',patrocinador:'',decisor:'',bloqueador:''},origens:['u1']};const raw=leitura(fonte,[],{tipo:'challenger',teses:[t]});raw.cobertura[0].estado='extraida';const base=aplicarLeitura(fonte,raw);assert.equal(base.teses.length,1);assert.equal(base.conhecimento.doc.itens[0].categoria,'tese');assert.equal(avaliarDocumento(base,'doc',fonte.length).ok,true);});
test('pesquisa MASTER é comum às campanhas e não se transforma em uma campanha falsa',()=>{const fonte='MASTER-01 | Pesquisa de contas\n("ERP" OR "Protheus")';const i=info('Buscar evidência técnica',[],{categoria:'pesquisa',codigo:'MASTER-01',campanha:'MASTER'});assert.equal(converterLeituraDocumental(leitura(fonte,[i]),'doc',fonte),null);i.campanha='';const b=aplicarLeitura(fonte,leitura(fonte,[i]));b.conhecimento.doc.validado=true;assert.deepEqual(listarCampanhas(b),[]);});
test('erro de cobertura retorna para subdivisão sem repetir a chamada idêntica',async()=>{let chamadas=0;await assert.rejects(obterJSONEstrategico(async()=>{chamadas++;return '{}'},()=>{throw new RespostaEstrategicaInvalida()}),/JSON estratégico válido/);assert.equal(chamadas,1);});
test('resposta de campanha com frases repetidas ou genéricas não é aprovada por mera contagem',()=>{const item=id=>({id,tema:'Tema '+id,objetivo:'Avaliar fluxo',orientacao:'Diagnosticar problema '+id,cta:'Perguntar por indicador'});const x={titulo:'Projeto de custos',objetivo:'Investigar fechamento',oferta:'Revisão de custos',prioridade:'Alta',icp:'Indústria',exclusoes:'Clientes',personas:{A:'Gestor',B:'Coordenador',C:'Analista'},pesquisas:[{codigo:'Q1',campo:'Cargo',expressao:'"Gestor"',filtros:'SP'}],tese:Array.from({length:9},(_,i)=>'Etapa '+i),coreografia:Array.from({length:6},(_,i)=>'Movimento '+i),mapa:'Decisor',cna:'Medir esforço',mensagens:MSG_IDS.map(item),posts:POST_IDS.map(item),cadencia:'Parar na resposta',indicadores:'Reuniões',pendencias:[]};assert.ok(validarCampanha(x));assert.equal(validarCampanha({...x,mensagens:x.mensagens.map(m=>({...m,orientacao:'Investigar a rotina'}))}),false);assert.equal(validarCampanha({...x,oferta:'Genérico'}),false);});

test('transição de regra universal para campanha não invalida o trecho por referência MSG',()=>{const fonte='Após conexão: MSG-01. Toda resposta interrompe a cadência.\n\nC01 / 01 — ICP E PERSONAS\nCustos industriais\nOferta: revisão de custos.';const r=leitura(fonte,[info('Após conexão, MSG-01; parar na resposta.',[],{categoria:'regra',campanha:'C01',codigo:'MSG-01'}),info('Revisão de custos industriais',['mlv:04'],{categoria:'oferta',campanha:'C01'})]);assert.equal(converterLeituraDocumental(r,'doc',fonte),null);const p=converterLeituraIncremental(r,'doc',fonte);assert.ok(p);assert.equal(p.extracao.itens[0].codigo,'');assert.equal(p.extracao.itens[0].campanha,'');assert.deepEqual(p.extracao.itens[0].referencias,['MSG-01']);assert.ok(p.extracao.unidades.every(u=>u.estado==='extraida'));assert.equal(p.mlv['04'].texto,'Revisão de custos industriais');});
test('item inválido não descarta os itens válidos; registra diagnóstico localizado',()=>{const fonte=('Informação de mercado industrial e produção.\n').repeat(27);const us=unidadesLeitura(fonte);assert.ok(us.length>1);const r=leitura(fonte,[info('Mercado de indústrias',['mlv:01']),info('Genérico',[],{origens:[us[1].id]})]);const p=converterLeituraIncremental(r,'doc',fonte);assert.ok(p);assert.equal(p.extracao.itens.length,1);assert.equal(p.extracao.unidades[0].estado,'extraida');assert.equal(p.extracao.unidades[1].estado,'pendente');assert.ok(p.extracao.diagnosticos.some(d=>d.codigo==='ITEM_SEM_CONTEUDO_OU_FONTE'));});
test('tese parcial é preservada sem inventar nove etapas e seis movimentos',()=>{const fonte='Calcular o custo industrial não significa conhecer o custo real.';const t={titulo:'Custo real',oferta:'Diagnóstico',segmento:'',persona:'',decisao:'',etapas:[fonte],coreografia:[],mapa:{},origens:['u1']};const r=leitura(fonte,[],{tipo:'challenger',teses:[t]});r.cobertura[0].estado='extraida';const p=converterLeituraIncremental(r,'doc',fonte);assert.ok(p);assert.equal(p.teses[0].etapas[0],fonte);assert.equal(p.teses[0].etapas.filter(Boolean).length,1);assert.equal(p.teses[0].coreografia.filter(Boolean).length,0);assert.equal(p.teses[0].estado,'P');assert.ok(p.extracao.itens.length);});
test('marcador explícito faltante mantém os demais itens e a faixa pendente',()=>{const fonte='C01-P01 | DESPERTAR\nTema sobre custo real.\nC01-P02 | RESSIGNIFICAR\nTema sobre dados confiáveis.';const r=leitura(fonte,[info('Contrastar custo real e calculado',[],{categoria:'post',campanha:'C01',codigo:'C01-P01'})]);const p=converterLeituraIncremental(r,'doc',fonte);assert.ok(p);assert.equal(p.extracao.itens[0].codigo,'C01-P01');assert.equal(p.extracao.unidades[0].estado,'pendente');assert.ok(p.extracao.diagnosticos.some(d=>d.codigo==='MARCADOR_NAO_EXTRAIDO'));});
test('faixa mínima pendente não bloqueia leitura posterior; retomada só da lacuna',()=>{const texto='Mercado industrial.\nCadência comercial.\nOferta de diagnóstico.';const a=20,b=39;let base=normalizar({});function ok(inicio,fim){const fonte=texto.slice(inicio,fim),r=leitura(fonte,[info(fonte.trim(),['mlv:01'])]);const p=converterLeituraIncremental(r,'doc',fonte);base=incorporarConhecimento(aplicarProposta(base,p,'doc',fonte).conteudo,p.extracao,'doc','Documento',inicio,fim);}ok(0,a);base=registrarFaixaPendente(base,'doc','Documento',texto,{inicio:a,fim:b},'IA_COBERTURA_INCOMPLETA');ok(b,texto.length);const antes=avaliarDocumento(base,'doc',texto.length);assert.equal(antes.examinados,texto.length);assert.equal(antes.confirmados,texto.length-(b-a));assert.equal(antes.ok,false);assert.deepEqual(planejarLeitura(base,'doc',texto),[{inicio:a,fim:b}]);ok(a,b);const depois=avaliarDocumento(base,'doc',texto.length);assert.equal(depois.ok,true);assert.equal(depois.confirmados,texto.length);assert.deepEqual(planejarLeitura(base,'doc',texto),[]);});
test('reanalisar unidade intermediária preserva vizinhas da mesma faixa',()=>{const texto=('Informação comercial sobre mercado e produção.\n').repeat(35),us=unidadesLeitura(texto);assert.ok(us.length>=3);const raw=leitura(texto,us.map(u=>info('Mercado industrial '+u.id,['mlv:01'],{origens:[u.id]})));raw.cobertura[1]={id:us[1].id,estado:'pendente',justificativa:'Revisar uma passagem'};const p=converterLeituraIncremental(raw,'doc',texto);let base=incorporarConhecimento(aplicarProposta({},p,'doc',texto).conteudo,p.extracao,'doc','Documento',0,texto.length);const faixa=planejarLeitura(base,'doc',texto);assert.deepEqual(faixa,[{inicio:us[1].inicio,fim:us[1].fim}]);const trecho=texto.slice(faixa[0].inicio,faixa[0].fim);const q=converterLeituraIncremental(leitura(trecho,[info('Detalhe revisado do mercado',['mlv:01'])]),'doc',trecho);base=incorporarConhecimento(aplicarProposta(base,q,'doc',trecho).conteudo,q.extracao,'doc','Documento',faixa[0].inicio,faixa[0].fim);assert.equal(avaliarDocumento(base,'doc',texto.length).ok,true);assert.equal(avaliarDocumento(base,'doc',texto.length).confirmados,texto.length);});

test('referência MSG pré-prefixada não transforma regra geral em mensagem da campanha',()=>{const fonte='Após conexão: MSG-01. Parar quando houver resposta.\nC01 / 01 — ICP E PERSONAS\nCustos industriais';const r=leitura(fonte,[info('Após conexão, enviar MSG-01; parar na resposta.',[],{categoria:'regra',campanha:'C01',codigo:'C01-MSG-01'})]);const p=converterLeituraIncremental(r,'doc',fonte);assert.ok(p);assert.equal(p.extracao.itens[0].campanha,'');assert.deepEqual(p.extracao.itens[0].referencias,['MSG-01']);assert.equal(p.extracao.unidades[0].estado,'extraida');});
test('cabeçalho real MSG permite recuperar deterministicamente a campanha omitida',()=>{const fonte='MSG-01\nAgradecer conexão e investigar custos industriais.';const r=leitura(fonte,[info('Agradecer conexão e investigar custos industriais',[],{categoria:'mensagem',campanha:'',codigo:'MSG-01'})]);const p=converterLeituraIncremental(r,'doc',fonte,'C01 / 04 — CONVERSAS');assert.ok(p);assert.equal(p.extracao.itens[0].codigo,'C01-MSG-01');assert.equal(p.extracao.itens[0].campanha,'C01');assert.equal(p.extracao.unidades[0].estado,'extraida');});
test('código sem evidência não é inventado nem provoca descarte do conteúdo sustentado',()=>{const fonte='A indústria quer revisar seu fechamento de custos.';const r=leitura(fonte,[info('Revisar fechamento de custos',['mlv:02'],{categoria:'regra',campanha:'C01',codigo:'MSG-04'})]);const p=converterLeituraIncremental(r,'doc',fonte);assert.ok(p);assert.equal(p.extracao.itens[0].codigo,'');assert.deepEqual(p.extracao.itens[0].referencias,[]);assert.equal(p.extracao.unidades[0].estado,'pendente');assert.equal(p.mlv['02'].texto,'Revisar fechamento de custos');});

test('remoção lógica preserva histórico e exclui documento do conhecimento validado',()=>{const fonte='Mercado industrial e produção.';const p=converterLeituraIncremental(leitura(fonte,[info(fonte,['mlv:01'])]),'doc',fonte);const b=incorporarConhecimento(aplicarProposta({},p,'doc',fonte).conteudo,p.extracao,'doc','Documento',0,fonte.length);b.conhecimento.doc.validado=true;b.mlv['01'].estado='A';const r=removerDocumentoAtivo(b,'doc');assert.deepEqual(r.documentos_removidos,['doc']);assert.ok(r.conhecimento.doc);assert.equal(r.conhecimento.doc.validado,false);assert.equal(r.mlv['01'].estado,'P');assert.equal(r.mlv['01'].texto,b.mlv['01'].texto);assert.deepEqual(fontesAtivas(r),{});assert.equal(b.conhecimento.doc.validado,true);assert.deepEqual(restaurarDocumentoAtivo(r,'doc').documentos_removidos,[]);});

test('metodologia ACR ensina finalidade de cada bloco, tese, movimento e aba',()=>{
 const m=METODOLOGIA_ACR;assert.deepEqual(Object.keys(m.mlv.blocos).sort(),MLV.map(b=>b[0]).sort());assert.deepEqual(Object.keys(m.challenger.blocos),CHALLENGER.map(b=>b[0]));
 assert.equal(m.challenger.tese.length,9);assert.equal(m.challenger.coreografia.length,6);assert.equal(Object.keys(m.abas).length,8);
 assert.ok(m.mlv.blocos['06'].interpretacao.includes('recorrência'));assert.ok(m.challenger.blocos['04'].interpretacao.includes('economia efetiva'));
 for(const id of MSG_IDS)assert.ok(m.campanha.mensagens.includes(id));for(const id of POST_IDS)assert.ok(m.campanha.posts.includes(id));
 assert.ok(!JSON.stringify(m).includes('GASS'));assert.ok(m.campanha.pesquisa.includes('Conta antes do lead'));
});
test('contexto interdocumental distingue fontes, rascunho e documentos removidos',()=>{
 const fonte='Uma empresa fabrica peças e prioriza melhorar seus custos.';
 const p=converterLeituraIncremental(leitura(fonte,[info(fonte,['mlv:01'],{categoria:'campanha',campanha:'Projeto de custos'})]),'mlv-doc',fonte);
 const b=incorporarConhecimento(aplicarProposta({},p,'mlv-doc',fonte).conteudo,p.extracao,'mlv-doc','Modelo comercial',0,fonte.length);
 const x=contextoInterdocumental(b,'challenger-doc');assert.equal(x.documentos[0].id,'mlv-doc');assert.equal(x.documentos[0].validado,false);assert.equal(x.campanhas.length,1);assert.ok(x.blocos['mlv:01'].texto);
 assert.equal(contextoInterdocumental(b,'mlv-doc').documentos.length,0);assert.equal(contextoInterdocumental(b,'mlv-doc').campanhas.length,0);
 const r=contextoInterdocumental(removerDocumentoAtivo(b,'mlv-doc'),'challenger-doc');assert.equal(r.documentos.length,0);assert.equal(r.campanhas.length,0);assert.equal(Object.keys(r.blocos).length,0);
});

test('consolidar inventário de documentos distintos mantém dados e fontes e não aprova',()=>{
 const item=(doc,txt,tipo)=>({categoria:'fato',tema:'Mercado',texto:txt,tipo,destinos:['mlv:01'],evidencias:[{documento:doc,trecho:txt}]});
 const base=normalizar({mlv:{'01':{texto:'Rascunho anterior',evidencias:[{documento:'a',trecho:'Indústria paulista'}]}},conhecimento:{a:{titulo:'MLV',itens:[item('a','Indústria paulista','decisao')]},b:{titulo:'Challenger',itens:[item('b','Produção e logística','hipotese')]},c:{titulo:'Excluído',itens:[item('c','Mercado retirado','fato')]}},documentos_removidos:['c']});
 const p=prepararConsolidacao(base,['mlv:01']);assert.equal(p.blocos[0].itens.length,2);
 const r=aplicarConsolidacao(base,p,{blocos:[{destino:'mlv:01',texto:'Indústrias paulistas; investigar produção e logística.',tipo:'decisao',pendencia:'Validar perfil operacional.',origens:['a:0','b:0'],irrelevantes:[]}]});
 assert.deepEqual(r.confirmados,['mlv:01']);assert.equal(r.conteudo.mlv['01'].estado,'P');assert.equal(r.conteudo.mlv['01'].tipo,'hipotese');assert.equal(r.conteudo.mlv['01'].evidencias.length,2);assert.deepEqual(r.conteudo.conhecimento,base.conhecimento);
 const falha=aplicarConsolidacao(base,p,{blocos:[{destino:'mlv:01',texto:'Texto sem todas as fontes',tipo:'fato',origens:['a:0']}]});assert.equal(falha.confirmados.length,0);assert.equal(falha.conteudo.mlv['01'].texto,'Rascunho anterior');
 base.mlv['01'].estado='A';assert.equal(prepararConsolidacao(base,['mlv:01']).blocos.length,0);
});
test('mesma campanha complementa tese ainda que título mude',()=>{
 const a=normalizar({teses:[{campanha:'C01',titulo:'Custos',etapas:['Fato inicial']}]});
 const b=aplicarProposta(a,{teses:[{campanha:'C01',titulo:'Custo industrial',etapas:['','Paradoxo']}],extracao:{}},'doc','texto').conteudo;
 assert.equal(b.teses.length,1);assert.equal(b.teses[0].etapas[0],'Fato inicial');assert.equal(b.teses[0].etapas[1],'Paradoxo');
});

test('catálogo exclui produto, regra geral e referências múltiplas; mantém nome explícito',()=>{
 const item=(campanha,categoria,texto)=>({campanha,categoria,texto});
 const x={conhecimento:{d:{validado:true,itens:[item('C01 — Custos','campanha','Oferta de custos'),item('C01, C02','campanha','Resumo'),item('C02','campanha','Integração'),item('Geral','regra','Parar na resposta'),item('Produto X','oferta','Escopo'),item('Todas (regras universais)','mensagem','Agradecer'),item('Expansão regional','campanha','Nova campanha')]}}};
 assert.deepEqual(listarCampanhas(x).map(c=>c.id),['C01','C02','expansão regional']);
 const f=selecionarFontesCampanha(x,'C01')[0];assert.ok(f.itens.some(i=>i.texto==='Parar na resposta'));assert.ok(f.contexto_nao_classificado.some(i=>i.campanha==='Produto X'));assert.ok(!f.itens.some(i=>i.campanha==='C02'));
});
test('continuação de cabeçalho comprovado preserva referência sem falso erro',()=>{
 const fonte='Foco da pergunta/CTA: Controle que deve ser preservado.';
 const r=leitura(fonte,[info('MSG-04: investigar o controle a preservar.',[],{categoria:'mensagem',campanha:'C04',codigo:'MSG-04'})]);
 const p=converterLeituraIncremental(r,'doc',fonte,'C04 / 04 — CONVERSAS','MSG-04\nRelacionar responsabilidades aos objetivos.\n');
 assert.equal(p.extracao.unidades[0].estado,'extraida');assert.deepEqual(p.extracao.itens[0].referencias,['C04-MSG-04']);
 const q=converterLeituraIncremental(r,'doc',fonte,'C04 / 04 — CONVERSAS','MSG-03\nDimensionar volume.\n');
 assert.equal(q.extracao.unidades[0].estado,'pendente');
});
test('reconciliação recupera somente pendência comprovada, não apaga itens nem pendências independentes',()=>{
 const a='C04 / 02 — PESQUISAS\nC04-A2 | Compras\n',b='("Compras" OR "Procurement") AND ("Gerente" OR "Diretor")\n',texto=a+b;
 const item={categoria:'pesquisa',campanha:'C04',texto:b.trim(),evidencias:[{documento:'doc',trecho:b.trim()}]};
 const base=normalizar({conhecimento:{doc:{itens:[{...item,codigo:'C04-A2',expressao:b.trim()},{...item,codigo:''}],trechos:[{inicio:0,fim:texto.length,unidades:[{inicio:0,fim:a.length,estado:'extraida'},{inicio:a.length,fim:texto.length,estado:'pendente',justificativa:'CODIGO_SEM_FONTE (itens[1].codigo)'}]}]}}});
 const r=reconciliarDocumento(base,'doc',texto);assert.equal(r.eventos.length,1);assert.equal(r.conteudo.conhecimento.doc.itens.length,2);assert.equal(avaliarDocumento(r.conteudo,'doc',texto.length).ok,true);assert.equal(reconciliarDocumento(r.conteudo,'doc',texto).eventos.length,0);
 base.conhecimento.doc.trechos[0].unidades[1].justificativa+='; OUTRA_PENDENCIA';assert.equal(reconciliarDocumento(base,'doc',texto).eventos.length,0);
});

test('contexto compacto preserva texto manual, referências e fonte literal sem duplicação',()=>{
 const a='Indústria paulista com produção própria.',b='Campanha de integração logística.',q='("CFO" OR "Controller")';
 const x=normalizar({mlv:{'01':{texto:a+'\n\n'+b+'\n\nObservação manual aprovada.',estado:'A'}},conhecimento:{d:{validado:true,titulo:'MLV',itens:[{categoria:'campanha',campanha:'C01',texto:a},{categoria:'campanha',campanha:'C02',texto:b},{categoria:'pesquisa',campanha:'C01',codigo:'C01-A',texto:q,expressao:q}]}}});
 const before=JSON.stringify(x),r=prepararContextoCampanha(x,'C01'),bloco=r.estrategia.mlv['01'];
 assert.equal(bloco.texto,'Observação manual aprovada.');assert.equal(bloco.referencias.length,1);assert.equal(bloco.paragrafos_de_outros_escopos,1);assert.ok(r.fontes[0].itens.some(i=>i.texto===q&&i.codigo==='C01-A'));assert.ok(!r.fontes[0].itens.some(i=>i.texto===b));assert.equal(JSON.stringify(x),before);
});
test('planejamento de consolidação limita tamanho de cada lote e preserva bloco isolado grande como pendência',()=>{
 const items=['01','02','03'].flatMap(id=>[0,1].map(n=>({categoria:'fato',tema:'Tema '+id,texto:('Informação '+id+n+' ').repeat(600),tipo:'hipotese',destinos:['mlv:'+id],evidencias:[{documento:'d',trecho:'Fonte comprovada'}]})));
 const base=normalizar({conhecimento:{d:{titulo:'Ata',itens:items}}}),dest=['mlv:01','mlv:02','mlv:03'];
 const single=JSON.stringify({metodologia:METODOLOGIA_ACR,blocos:prepararConsolidacao(base,[dest[0]]).blocos}).length;
 const plano=planejarConsolidacao(base,dest,single+1000);assert.deepEqual(plano.lotes,dest.map(x=>[x]));assert.deepEqual(plano.pendencias,[]);
 assert.deepEqual(planejarConsolidacao(base,dest,100).pendencias,dest);
});

test('síntese distingue informação pertinente e inventário, limita extensão e evita repetição',()=>{
 const item=(txt,categoria)=>({categoria,tema:'Mercado',texto:txt,tipo:'decisao',destinos:['mlv:01'],evidencias:[{documento:'a',trecho:txt}]});
 const b=normalizar({conhecimento:{a:{titulo:'Ata',itens:[item('Indústria paulista','decisao'),item('MSG-01 deve agradecer','mensagem')]}}});
 const p=prepararConsolidacao(b,['mlv:01']);
 const raw={blocos:[{destino:'mlv:01',texto:'Indústria paulista',tipo:'decisao',pendencia:'',origens:['a:0'],irrelevantes:['a:1']}]};
 const r=aplicarConsolidacao(b,p,raw);assert.deepEqual(r.confirmados,['mlv:01']);assert.equal(r.conteudo.conhecimento.a.itens.length,2);assert.equal(estadoEstrategico(r.conteudo.mlv['01']),'A revisar');assert.equal(prepararConsolidacao(r.conteudo,['mlv:01']).blocos.length,0);
 raw.blocos[0].texto='x'.repeat(4001);assert.equal(aplicarConsolidacao(b,p,raw).confirmados.length,0);
 raw.blocos[0].texto='Indústria paulista';raw.blocos[0].irrelevantes=['a:0','a:1'];assert.equal(aplicarConsolidacao(b,p,raw).confirmados.length,0);
});
test('estados gerenciais distinguem conteúdo, lacuna e validação',()=>{assert.equal(estadoEstrategico({estado:'P',texto:''}),'Não preenchido');assert.equal(estadoEstrategico({estado:'P',texto:'Mercado',pendencia:'Confirmar região'}),'Informação necessária');assert.equal(estadoEstrategico({estado:'A',texto:'Mercado'}),'Validado');});

test('prompts não são gerados de campanha incompleta',()=>{assert.deepEqual(promptsCampanha({titulo:'Incompleta'},'linkedin'),[]);});

test('contexto de material livre preserva fontes aprovadas, não leva fontes pendentes ou removidas',()=>{const x=normalizar({mlv:{'01':{texto:'Mercado aprovado',estado:'A'},'02':{texto:'Dor não validada',estado:'P'}},conhecimento:{a:{titulo:'Fonte aprovada',validado:true,itens:[{categoria:'fato',texto:'Dado confirmado'}]},b:{titulo:'Fonte pendente',validado:false,itens:[{categoria:'fato',texto:'Dado pendente'}]},c:{titulo:'Fonte retirada',validado:true,itens:[{categoria:'fato',texto:'Dado retirado'}]}},documentos_removidos:['c']});const r=prepararContextoMaterial(x);assert.equal(r.estrategia.mlv['01'].texto,'Mercado aprovado');assert.equal(r.estrategia.mlv['02'].texto,'');assert.deepEqual(r.fontes.map(d=>d.titulo),['Fonte aprovada']);assert.throws(()=>prepararContextoMaterial(x,'C99'));});

test('CNA vinculado à tese é persistido, limitado e não altera fórmula financeira',()=>{const cna=normalizarCNA({volume:'100',minutos:30,custoHora:100,percentual:150,investimento:1000,mensalidade:500});assert.equal(cna.percentual,100);const s=normalizar({teses:[{titulo:'CNA',estado:'P',cna_simulacao:cna}]});assert.deepEqual(s.teses[0].cna_simulacao,cna);assert.equal(calcularCNA(cna).liquido,4500);});
test('recuperação preserva documentos e processamento atual, e não aprova a versão',()=>{const b=normalizar({documentos_removidos:['d'],conhecimento:{d:{titulo:'Documento',itens:[]}},processamento:{documentos:{d:{fim:4,total:4,completo:true}}}}),a=normalizar({mlv:{'01':{texto:'Mercado antigo',estado:'A',evidencias:[{documento:'d',trecho:'Fonte antiga'}]}},teses:[{titulo:'Tese antiga',estado:'A'}]});const r=recuperarEstrategiaAnterior(b,a);assert.equal(r.mlv['01'].estado,'P');assert.match(r.mlv['01'].pendencia,/Fonte histórica/);assert.equal(r.teses[0].estado,'P');assert.deepEqual(r.conhecimento,b.conhecimento);assert.deepEqual(r.processamento,b.processamento);assert.deepEqual(r.documentos_removidos,b.documentos_removidos);});
test('pipeline separa etapa atual de evento realizado e ausência de dados',()=>{const r=resumoPipeline({total:10,etapas:[{etapa:'Diagnóstico',total:3},{etapa:'Proposta',total:2}],desfechos:[{tipo:'ganho',total:1}]});assert.equal(r.oportunidades,10);assert.equal(r.emDiagnostico,3);assert.equal(r.emProposta,2);assert.equal(r.ganhos,1);assert.equal(r.diagnosticosRealizados,null);assert.equal(r.respostas,null);assert.equal(r.conversao,null);assert.equal(resumoPipeline({}).ganhos,null);});

test('preserva referências de pesquisas, mensagens e posts por código e não mistura campanhas',()=>{const base={pesquisas:[{codigo:'C01-A1',campo:'Cargo',expressao:'alterada',filtros:'SP'}],mensagens:[{id:'MSG-LIKE',orientacao:'Revisada'}],posts:[{id:'POST-01',orientacao:'Revisada'}]};const f=[{titulo:'Documento validado',itens:[{categoria:'pesquisa',codigo:'C01-A1',expressao:'"Controller"',texto:'Campo Cargo atual'}, {categoria:'mensagem',codigo:'C01-MSG-LIKE',campanha:'C01',texto:'Agradecer a curtida recebida'}, {categoria:'mensagem',codigo:'C02-MSG-LIKE',campanha:'C02',texto:'Não pertence à C01'}, {categoria:'post',codigo:'C01-P01',campanha:'C01',texto:'Custos reais da operação'}]}];const r=preservarDiretrizesCampanha(base,f,'C01');assert.equal(r.pesquisas[0].expressao,'"Controller"');assert.match(r.pesquisas[0].fonte_documental,/Campo Cargo atual/);assert.match(r.mensagens[0].fonte_documental,/Agradecer a curtida recebida/);assert.doesNotMatch(r.mensagens[0].fonte_documental,/Não pertence/);assert.equal(r.mensagens[0].orientacao,'Revisada');assert.match(r.posts[0].fonte_documental,/Custos reais/);});

test('continuações explícitas sem código próprio preservam a diretriz e não contaminam outras campanhas',()=>{
 const base={pesquisas:[],mensagens:[{id:'MSG-LIKE',orientacao:'Edição do gestor'},{id:'MSG-01',orientacao:'Primeiro contato'}],posts:[{id:'POST-01',orientacao:'Editorial'}]};
 const r=preservarDiretrizesCampanha(base,[{titulo:'Fonte',itens:[
 {categoria:'mensagem',campanha:'C05',codigo:'C05-MSG-LIKE',texto:'Cabeçalho de interação'},
 {categoria:'mensagem',campanha:'C05',codigo:'',texto:'Diretriz MSG-LIKE da C05: agradecer a curtida real.'},
 {categoria:'mensagem',campanha:'C06',codigo:'',texto:'Diretriz MSG-LIKE da C06: outro escopo.'},
 {categoria:'mensagem',campanha:'C05',codigo:'',texto:'MSG-LIKE da C06: conflito de campanha.'},
 {categoria:'mensagem',campanha:'C05',codigo:'',texto:'MSG-LIKE e MSG-01: regra com dois códigos.'},
 {categoria:'mensagem',campanha:'C05–C06',codigo:'',texto:'MSG-LIKE: escopo múltiplo.'},
 {categoria:'mensagem',campanha:'Geral',codigo:'',texto:'MSG-LIKE: escopo geral sem código próprio.'},
 {categoria:'post',campanha:'C05',codigo:'',texto:'P01: complemento editorial.'}
 ]}],'C05');
 assert.match(r.mensagens[0].fonte_documental,/Cabeçalho de interação/);
 assert.match(r.mensagens[0].fonte_documental,/agradecer a curtida real/);
 assert.doesNotMatch(r.mensagens[0].fonte_documental,/outro escopo|conflito|dois códigos|múltiplo|geral/);
 assert.equal(r.mensagens[0].orientacao,'Edição do gestor');
 assert.equal(r.mensagens[1].fonte_documental,undefined);
 assert.match(r.posts[0].fonte_documental,/complemento editorial/);
});
test('material operacional exige etapa, campanha e briefing aprovado da revisão vigente',async()=>{
 const {contextoBriefingMaterial,normalizar}=await import('../src/estrategia-core.mjs');
 const item=id=>({id,tema:'Tema '+id,objetivo:'Objetivo '+id,orientacao:'Orientação '+id,cta:'Pergunta '+id});
 const campanha={titulo:'Campanha de custos',objetivo:'Avaliar custos industriais',oferta:'Diagnóstico especializado',prioridade:'Alta',icp:'Indústria com ERP',exclusoes:'Clientes atuais',mapa:'Gestor financeiro',cna:'Horas de conferência',cadencia:'Parar na resposta',indicadores:'Diagnósticos',personas:{A:'Gestor de custos',B:'Coordenador de custos',C:'Analista de custos'},pesquisas:[{codigo:'C01-A1',campo:'Cargo atual',expressao:'"Controller"',filtros:'São Paulo'}],tese:Array.from({length:9},(_,i)=>'Etapa distinta '+i),coreografia:Array.from({length:6},(_,i)=>'Movimento distinto '+i),mensagens:['MSG-LIKE','MSG-CONECTA','MSG-01','MSG-02','MSG-03','MSG-04','MSG-05'].map(item),posts:['POST-01','POST-02','POST-03','POST-04','POST-05'].map(item),pendencias:[]};
 const oficial={revisao:34,conteudo:normalizar({conhecimento:{'11111111-1111-4111-8111-111111111111':{titulo:'Fonte aprovada',validado:true,itens:[{categoria:'campanha',campanha:'C01',codigo:'C01',texto:'Campanha de custos industriais',tipo:'decisao',destinos:[]}]}}})};
 const reg={id:'briefing',tipo:'campanha',estado:'aprovado',revisao:34,conteudo:{campanha_id:'C01',campanha}};
 const c=contextoBriefingMaterial('consulta',reg,oficial,'C01','telefone','roteiro');assert.ok(c);assert.equal(c.briefing,campanha);assert.equal(c.briefing_id,'briefing');
 for(const invalido of [{...reg,estado:'rascunho'},{...reg,revisao:33},{...reg,tipo:'post'}])assert.equal(contextoBriefingMaterial('consulta',invalido,oficial,'C01','telefone','roteiro'),null);
 assert.equal(contextoBriefingMaterial('email',reg,oficial,'C01','telefone','roteiro'),null);
 assert.equal(contextoBriefingMaterial('consulta',reg,oficial,'C02','telefone','roteiro'),null);
 assert.equal(contextoBriefingMaterial('consulta',reg,oficial,'C01','telefone','priorizar'),null);
 assert.equal(contextoBriefingMaterial('consulta',reg,oficial,'C01','__proto__','roteiro'),null);
});

test('editorial conta Unicode, espaços, quebras e hashtags distintas; exige padrão aprovado',async()=>{const {normalizarPlanoEditorial,contarPost,validarPostEditorial,registroEditorial,amostraEditorial,metricasEditorial}=await import('../src/estrategia-core.mjs');const texto='Á'.repeat(92)+'\n\n#custos',p={caracteres:101,hashtags:1,largura:1600,altura:2000,formato:'jpeg',imagem_obrigatoria:true,regras:'Voz profissional',fontes:''};assert.equal(contarPost(texto),101);assert.ok(normalizarPlanoEditorial(p));assert.ok(validarPostEditorial(texto,p).ok);assert.equal(validarPostEditorial(texto+' ',p).ok,false);assert.equal(validarPostEditorial(texto,p,[texto]).ok,false);assert.equal(normalizarPlanoEditorial({...p,caracteres:0}),null);const b={id:'b',revisao:1,conteudo:{campanha_id:'C01'}},plano={id:'p',conteudo:{plano:p}},a={tipo:'post',estado:'aprovado',revisao:1,conteudo:{editorial_v:1,editorial_tipo:'post',briefing_id:'b',campanha_id:'C01',plano_id:'p',post_id:'POST-01',texto,revisao_humana:true,auditoria_id:'a'}};assert.ok(registroEditorial(a,b,'p','post'));assert.ok(amostraEditorial(a,b,plano));assert.ok(!amostraEditorial({...a,estado:'rascunho'},b,plano));assert.ok(!amostraEditorial(a,{...b,id:'outro'},plano));assert.equal(metricasEditorial({data:'2026-02-30',impressoes:5}),null);assert.equal(metricasEditorial({data:'2026-12-22',impressoes:0}).impressoes,0);assert.equal(metricasEditorial({data:'2026-12-22',impressoes:0}).alcance,null);});


import {reconciliarConhecimento,auditoriaConhecimento,planejarConsolidacaoProgressiva,prepararConsolidacaoProgressiva,aplicarConsolidacaoProgressiva} from '../src/estrategia-core.mjs';
test('identidade universal: campanhas de diferentes prefixos, cabeçalhos por canal e escopo explícito',()=>{
 const x=normalizar({conhecimento:{d:{validado:true,itens:[{categoria:'campanha',campanha:'EDU01',tema:'Matrículas',texto:'EDU01 · Matrículas',evidencias:[{documento:'d',trecho:'EDU01 · Matrículas'}]},{categoria:'campanha',campanha:'SAU02',tema:'Agenda',texto:'SAU02 · Agenda',evidencias:[{documento:'d',trecho:'SAU02 · Agenda'}]},{categoria:'campanha',campanha:'EDU01 / SAU02',texto:'Referência múltipla'},{categoria:'regra',campanha:'Geral',texto:'Parar na resposta'},{categoria:'mensagem',campanha:'VAR01',texto:'Outro mercado'}]}}});
 assert.equal(codigoCampanha('EDU01 · Matrículas'),'EDU01');assert.equal(codigoCampanha('sau02 / LINKEDIN'),'SAU02');assert.equal(codigoCampanha('ABC123 — teste'),'ABC123');
 assert.deepEqual(listarCampanhas(x).map(c=>c.id),['EDU01','SAU02']);
 assert.equal(secaoDocumento('EDU01  /  LINKEDIN\nMSG-01\nTexto'),'EDU01  /  LINKEDIN');
 assert.deepEqual(coberturaFonte('MSG-01\nTexto',[{codigo:'EDU01-MSG-01'}],'EDU01 / LINKEDIN').ausentes,[]);
 assert.ok(!selecionarFontesCampanha(x,'EDU01')[0].itens.some(i=>i.campanha==='VAR01'));
});
test('recuperação sem IA usa fonte da mesma campanha, preserva ambiguidade, aprovação e conteúdo',()=>{
 const item=(id,tema)=>({categoria:'campanha',campanha:id,tema,texto:id+' · '+tema,evidencias:[{documento:'d',trecho:id+' · '+tema}]});
 const tese=(titulo,trecho,estado='P')=>({titulo,estado,evidencias:[{documento:'d',trecho}]});
 const x=normalizar({conhecimento:{d:{itens:[item('EDU01','Matrículas'),item('EDU02','Redes e franquias')]}},teses:[tese('EDU01 — Matrículas','EDU01 e EDU02'),tese('Redes e franquias: crescer','EDU01 EDU02'),tese('Ambígua','EDU01 EDU02'),tese('Aprovada','EDU01','A'),tese('Matrículas','EDU01'),tese('Matrículas','EDU01')]});
 const before=JSON.stringify(x.conhecimento),r=reconciliarConhecimento(x);
 assert.deepEqual(r.conteudo.teses.map(t=>t.campanha),['EDU01','EDU02','','','EDU01']);
 assert.equal(r.duplicatas,1);assert.equal(r.conteudo.teses[3].estado,'A');assert.equal(JSON.stringify(r.conteudo.conhecimento),before);
 assert.equal(reconciliarConhecimento(r.conteudo).vinculadas,0);
 assert.equal(auditoriaConhecimento(r.conteudo).campanhas.length,2);
});
test('síntese hierárquica cobre contexto grande, salva cada etapa e retoma sem reprocessar fontes',()=>{
 const itens=Array.from({length:230},(_,i)=>({categoria:'fato',tema:'Tema '+i,campanha:'EDU01',texto:('Contexto comercial específico '+i+' ').repeat(55),tipo:'fato',destinos:['challenger:05'],evidencias:[{documento:'d',trecho:'Fonte '+i}]}));
 let b=normalizar({conhecimento:{d:{titulo:'Manual',itens}}});const destino='challenger:05',antes=JSON.stringify(b.conhecimento),p0=planejarConsolidacaoProgressiva(b,[destino]);
 assert.ok(p0.lotes.length>3);let quantidade=0;
 while(planejarConsolidacaoProgressiva(b,[destino]).lotes.length){
  const p=prepararConsolidacaoProgressiva(b,[destino]),ids=p.blocos[0].itens.map(i=>i.id);
  assert.ok(JSON.stringify(p.blocos).length<80000);
  const raw={blocos:[{destino,texto:'Contexto específico por segmento e função.',tipo:'fato',pendencia:'',origens:ids,irrelevantes:[]}]};
  if(!quantidade){const falha=aplicarConsolidacaoProgressiva(b,p,{blocos:[{...raw.blocos[0],origens:ids.slice(1)}]});assert.equal(falha.checkpoints.length,0);assert.equal(falha.pendencias.length,1);}
  const r=aplicarConsolidacaoProgressiva(b,p,raw);assert.equal(r.pendencias.length,0);
  b=normalizar(JSON.parse(JSON.stringify(r.conteudo)));quantidade++;assert.ok(quantidade<=p0.lotes.length);
 }
 assert.equal(quantidade,p0.lotes.length);assert.equal(JSON.stringify(b.conhecimento),antes);
 assert.equal(b.challenger['05'].estado,'P');assert.equal(b.challenger['05'].cobertura_sintese.origens.length,itens.length);assert.ok(!b.sinteses_parciais);
});
test('checkpoint deixa de ser reutilizado quando fonte muda; estratégia oficial não é sobrescrita',()=>{
 const itens=Array.from({length:80},(_,i)=>({categoria:'fato',texto:'Fonte específica '+i,tipo:'fato',destinos:['mlv:01'],evidencias:[{documento:'d',trecho:'Fonte específica '+i}]}));
 let b=normalizar({conhecimento:{d:{itens}}});const p=prepararConsolidacaoProgressiva(b,['mlv:01']);
 const r=aplicarConsolidacaoProgressiva(b,p,{blocos:[{destino:'mlv:01',texto:'Mercado específico.',tipo:'fato',pendencia:'',origens:p.blocos[0].itens.map(i=>i.id),irrelevantes:[]}]});b=r.conteudo;
 assert.equal(prepararConsolidacaoProgressiva(b,['mlv:01']).no.id,'p0_1');b.conhecimento.d.itens[0].texto='Informação revisada';
 assert.equal(prepararConsolidacaoProgressiva(b,['mlv:01']).no.id,'p0_0');
 b.mlv['01'].texto='Aprovado';b.mlv['01'].estado='A';assert.equal(planejarConsolidacaoProgressiva(b,['mlv:01']).lotes.length,0);
});

test('não usa menção ao cabeçalho seguinte para associar uma tese transversal',()=>{
 const x={conhecimento:{d:{itens:[{categoria:'campanha',campanha:'SAU02',tema:'Capacidade de atendimento',texto:'SAU02 · Capacidade de atendimento',evidencias:[{documento:'d',trecho:'SAU02 · Capacidade de atendimento'}]}]}},teses:[{titulo:'Da conversa ao diagnóstico',evidencias:[{documento:'d',trecho:'Conclusão de outra tese.\nSAU02 / CONTEÚDO'}]}]};
 assert.equal(reconciliarConhecimento(x).conteudo.teses[0].campanha,'');
});
test('teses de mesma campanha com personas ou etapas divergentes não substituem aprovadas',()=>{
 const a=normalizar({teses:[{campanha:'SAU01',titulo:'Agendamento',persona:'Gestor de operações',estado:'A',etapas:['Fato documentado']}]});
 const r=aplicarProposta(a,{teses:[{campanha:'SAU01',titulo:'Agendamento',persona:'Diretor comercial',etapas:['Outro fato']}],extracao:{}},'d','texto').conteudo;
 assert.equal(r.teses.length,2);assert.equal(r.teses[0].estado,'A');assert.equal(r.teses[0].persona,'Gestor de operações');assert.equal(r.teses[1].estado,'P');
});

import {validarPortfolio,normalizarPortfolio,prepararPrioridades,LIMITE_CAMPANHAS_SEGMENTO} from '../src/estrategia-core.mjs';
const basePortfolio=(quantidade=8)=>normalizar({conhecimento:{doc:{titulo:'Manual',validado:true,itens:Array.from({length:quantidade},(_,i)=>{const id='EDU'+String(i+1).padStart(2,'0'),tema='Objetivo '+(i+1);return {categoria:'campanha',campanha:id,tema,texto:id+' · '+tema,evidencias:[{documento:'doc',trecho:id+' · '+tema}]};})}},teses:[{campanha:'EDU01',titulo:'Objetivo 1',segmento:'Educação — redes de ensino'}]});
const prioridade=(i)=>({id:'EDU'+String(i).padStart(2,'0'),justificativa:'Investigar aderência à oferta '+i,resultado:'Medir conversão '+i});
test('portfólio: seis por segmento, biblioteca e identidade separadas',()=>{
 const b=basePortfolio(),antes=JSON.stringify(b.conhecimento);
 assert.equal(LIMITE_CAMPANHAS_SEGMENTO,6);
 b.portfolio={segmentos:[{nome:'Educação',campanhas:Array.from({length:7},(_,i)=>prioridade(i+1))}]};
 assert.equal(validarPortfolio(b).ok,false);assert.deepEqual(listarCampanhas(b),[]);
 b.portfolio.segmentos[0].campanhas.pop();assert.equal(validarPortfolio(b,true).ok,true);
 assert.equal(listarCampanhas(b).length,6);assert.equal(campanhasPlanejadas(b).length,8);
 assert.equal(JSON.stringify(b.conhecimento),antes);
 assert.deepEqual(normalizar(b).portfolio,normalizarPortfolio(b.portfolio));
});
test('portfólio permite seis em cada segmento, recusa duplicidade e fonte ausente',()=>{
 const b=basePortfolio(12);b.portfolio={segmentos:[{nome:'Segmento A',campanhas:Array.from({length:6},(_,i)=>prioridade(i+1))},{nome:'Segmento B',campanhas:Array.from({length:6},(_,i)=>prioridade(i+7))}]};
 assert.equal(validarPortfolio(b,true).ok,true);assert.equal(listarCampanhas(b).length,12);
 b.portfolio.segmentos[1].campanhas[0]=prioridade(1);assert.equal(validarPortfolio(b).ok,false);
 b.portfolio.segmentos[1].campanhas[0]=prioridade(99);assert.equal(validarPortfolio(b).ok,false);
});
test('nova aprovação exige organizar catálogo amplo; oficial legado não perde acesso',()=>{
 const b=basePortfolio();assert.equal(validarPortfolio(b,true).ok,false);assert.equal(listarCampanhas(b).length,8);
 const p=basePortfolio(3);assert.equal(validarPortfolio(p,true).ok,true);
 b.portfolio={segmentos:[{nome:'Educação',campanhas:[prioridade(1)]}]};b.conhecimento.doc.validado=false;
 assert.equal(validarPortfolio(b,true).ok,false);assert.deepEqual(listarCampanhas(b),[]);
});
test('sugestão por evidência não inventa nomes, preserva campanha e segmento',()=>{
 const b=basePortfolio(),r=prepararPrioridades(b);assert.equal(r.candidatos.length,8);
 assert.equal(r.candidatos[0].titulo,'Objetivo 1');assert.equal(r.candidatos[0].segmento_sugerido,'Educação');
 assert.equal(r.candidatos[1].segmento_sugerido,'');assert.equal(r.candidatos[0].fontes[0].documento,'Manual');
});

test('referência cruzada literal não se torna segunda prioridade no mesmo segmento',()=>{
 const b=basePortfolio(3);
 b.conhecimento.doc.itens.push({categoria:'campanha',campanha:'EDU01 / EDU02',texto:'Correspondência',evidencias:[{documento:'doc',trecho:'EDU01 / EDU02'}]});
 b.portfolio={segmentos:[{nome:'Educação',campanhas:[prioridade(1),prioridade(2)]}]};
 assert.equal(campanhasPlanejadas(b).length,3);
 assert.equal(validarPortfolio(b).ok,false);
 assert.deepEqual(prepararPrioridades(b).referencias_cruzadas,[['EDU01','EDU02']]);
 b.portfolio.segmentos[0].campanhas.pop();assert.equal(validarPortfolio(b).ok,true);
});

// Exercita o relógio real do app com tempo controlado, sem provedor nem navegador.
import {readFileSync as lerArquivoOcio} from 'node:fs';
import {runInNewContext as executarOcio} from 'node:vm';
test('inatividade: progresso real prolonga sessão; 20 minutos sem progresso encerram',()=>{
 const app=lerArquivoOcio(new URL('../src/app.js',import.meta.url),'utf8');
 const trecho=app.slice(app.indexOf('  const MINUTOS_ATE_SAIR ='),app.indexOf('  function mostrarContagem()'));
 let agora=0,saidas=0,avisos=0;const ctx={Date:{now:()=>agora},A:{atual:()=>({id:'gestor'})},sairPorOcio:()=>{saidas++;},mostrarContagem:()=>{avisos++;}};
 executarOcio(trecho+'\nthis.atividade=houveAcao;this.vigiar=vigiarOcio;',ctx);
 for(let i=1;i<=12;i++){agora=i*10*60000;ctx.atividade();ctx.vigiar();assert.equal(saidas,0);}
 agora+=19*60000;ctx.vigiar();assert.equal(saidas,0);assert.equal(avisos,1);
 agora+=60000;ctx.vigiar();assert.equal(saidas,1);
 assert.match(app,/registrarAtividade:\(\)=>\{if\(valido\(\)\)houveAcao\(\);\}/);
 const view=lerArquivoOcio(new URL('../src/estrategia-view.mjs',import.meta.url),'utf8');
 assert.match(view,/await nuvem\.estrategiaIA\(p\);check\(\);registrarAtividade\(\)/);
 assert.match(view,/state\.dirty=false;if\(estado==='aprovado'\)state\.oficial=state\.latest;registrarAtividade\(\)/);
});

import {falhaLocalEstrategia,erroDocumentoPendente,fontesBloco,marcadoresFonte} from '../src/estrategia-core.mjs';
test('sinal técnico não é lacuna comercial e síntese anterior é protegida',()=>{
 const pendencia='Novas informações no inventário documental; revisar consolidação deste bloco.';
 assert.equal(estadoEstrategico({estado:'P',texto:'Mercado',pendencia}),'A sintetizar');
 assert.equal(estadoEstrategico({estado:'P',texto:'Mercado',pendencia,sintese:'acr2:old'}),'Atualização necessária');
 const base={mlv:{'01':{texto:'Síntese anterior',sintese:'acr2:old',evidencias:[{documento:'d',trecho:'Mercado'}]}}};
 const x=aplicarProposta(base,{extracao:{},mlv:{'01':{texto:'Nova fonte',evidencias:[{documento:'d',trecho:'Nova fonte'}]}}},'d','Nova fonte').conteudo;
 assert.equal(x.mlv['01'].texto,'Síntese anterior');assert.equal(x.mlv['01'].sintese,'acr2:old');assert.equal(estadoEstrategico(x.mlv['01']),'Atualização necessária');
});
test('pendências independentes não são recusas de autenticação, crédito ou rede',()=>{
 for(const err of [erroDocumentoPendente('lacuna'),{code:'IA_SINTESE_COBERTURA',status:422},{code:'IA_COBERTURA_INCOMPLETA',status:422}])assert.equal(falhaLocalEstrategia(err),true);
 for(const err of [{status:401},{status:403},{status:429},{status:502},Error('Sem crédito'),Error('Rede indisponível')])assert.equal(falhaLocalEstrategia(err),false);
});
test('aliases de mensagem são cabeçalhos de LinkedIn, não menções gerais',()=>{
 const texto='EDU01  /  LINKEDIN\nLike / comentário opcional\nConexão\nM1 · Teach\nM2 · Reframe\nEm M1, agradeça.\nEDU02 / EMAIL\nM3 · Impact';
 assert.deepEqual(marcadoresFonte(texto),['EDU01-MSG-LIKE','EDU01-MSG-CONECTA','EDU01-MSG-01','EDU01-MSG-02']);
 assert.deepEqual(marcadoresFonte('Em M1, agradeça.\nConexão'),[]);
});
test('fonte parcial tem evidências e continua distinta da conclusão integral',()=>{
 const s=normalizar({conhecimento:{d:{itens:[{texto:'Mercado',destinos:['mlv:01'],evidencias:[{documento:'d',trecho:'Mercado'}]}]}}});
 assert.deepEqual(fontesBloco(s,'mlv:01'),{itens:1,fontes:1,parciais:1});
 assert.equal(prepararConsolidacao(s,['mlv:01']).blocos.length,1);
});

test('reconciliação de aliases não atribui M1 ao convite anterior na mesma unidade',()=>{
 const prefixo='EDU01 / LINKEDIN\nConexão\n',unidade='Texto do convite de conexão anterior.\nM1 · Teach\nMuito obrigada por aceitar a conexão.\n',texto=prefixo+unidade;
 const item={categoria:'mensagem',campanha:'EDU01',tema:'Convite de conexão',texto:'Convite de conexão anterior.',evidencias:[{documento:'doc',trecho:unidade.trim()}]};
 const base=normalizar({conhecimento:{doc:{itens:[item],trechos:[{inicio:0,fim:texto.length,unidades:[{inicio:0,fim:prefixo.length,estado:'extraida'},{inicio:prefixo.length,fim:texto.length,estado:'pendente',justificativa:'CODIGO_SEM_FONTE (itens[0].codigo)'}]}]}}});
 const errado=reconciliarDocumento(base,'doc',texto);
 assert.equal(errado.eventos.length,0);assert.equal(errado.conteudo.conhecimento.doc.itens[0].codigo,'');
 base.conhecimento.doc.itens[0].tema='M1 Teach';base.conhecimento.doc.itens[0].texto='Muito obrigada por aceitar a conexão.';
 const certo=reconciliarDocumento(base,'doc',texto);
 assert.equal(certo.eventos.length,1);assert.equal(certo.conteudo.conhecimento.doc.itens[0].codigo,'EDU01-MSG-01');
});

import {limitarContextoCriacao} from '../src/estrategia-core.mjs';
test('manual multicanal não transforma texto sem escopo em regra de outra campanha',()=>{
 const x=normalizar({conhecimento:{d:{tipo:'manual_campanhas',validado:true,itens:[
 {categoria:'campanha',campanha:'C01',texto:'Campanha um'},{categoria:'campanha',campanha:'C02',texto:'Campanha dois'},
 {categoria:'mensagem',campanha:'',texto:'Modelo sem vínculo'},{categoria:'regra',campanha:'Geral',texto:'Regra geral validada'},
 {categoria:'mensagem',campanha:'C01',texto:'Mensagem específica'}
 ]}}});
 const f=selecionarFontesCampanha(x,'C01')[0];assert.ok(f.itens.some(i=>i.texto==='Regra geral validada'));assert.ok(f.itens.some(i=>i.texto==='Mensagem específica'));assert.ok(!f.itens.some(i=>i.texto==='Modelo sem vínculo'));assert.ok(f.contexto_nao_classificado.some(i=>i.texto==='Modelo sem vínculo'));
 assert.ok(!prepararContextoMaterial(x).fontes[0].itens.some(i=>i.campanha==='C02'));
});
test('limite do pedido completo mantém textos obrigatórios e referências, sem apagar inventário',()=>{
 const q='("CFO" OR "Controller")',itens=[
 {ref:'r1',categoria:'regra',campanha:'',texto:'Regra obrigatória'},
 {ref:'r2',categoria:'pesquisa',campanha:'C01',codigo:'C01-A',texto:q,expressao:q},
 {ref:'r3',categoria:'fato',campanha:'',texto:'Fonte citada no bloco'},
 ...Array.from({length:12},(_,n)=>({ref:'s'+n,categoria:'outro',campanha:'',texto:'Suplemento '+n+' '+ 'x'.repeat(1500)}))];
 const ctx={estrategia:{mlv:{'01':{texto:'Síntese',referencias:['r3']}},challenger:{}},fontes:[{titulo:'Fonte',itens}]},antes=JSON.stringify(ctx);
 const r=limitarContextoCriacao(ctx,{campanha:'C01',operacional:{briefing:'y'.repeat(1000)}},6000);
 assert.ok(JSON.stringify(r).length<=6000);assert.ok(r.contexto_selecionado.suplementares_nao_enviados>0);for(const id of ['r1','r2','r3'])assert.ok(r.fontes[0].itens.some(i=>i.ref===id));
 assert.equal(r.fontes[0].itens.find(i=>i.ref==='r2').expressao,q);assert.equal(JSON.stringify(ctx),antes);assert.ok(r.fontes[0].itens.every(i=>itens.some(o=>JSON.stringify(o)===JSON.stringify(i))));
 assert.throws(()=>limitarContextoCriacao(ctx,{campanha:'C01',operacional:{briefing:'y'.repeat(6000)}},6000),/contexto obrigatório/);
});

test('pesquisa geral codificada permanece obrigatória mesmo quando expressão está dentro do texto',()=>{
 const query='("CEO" OR "Diretor")';const ctx={estrategia:{mlv:{},challenger:{}},fontes:[{titulo:'Fonte',itens:[{ref:'q',categoria:'pesquisa',campanha:'',codigo:'MASTER-01',texto:query},...Array.from({length:20},(_,n)=>({ref:'f'+n,categoria:'fato',campanha:'',texto:'x'.repeat(1000)}))]}]};
 const r=limitarContextoCriacao(ctx,{campanha:'C01'},4000);assert.ok(r.fontes[0].itens.some(i=>i.codigo==='MASTER-01'&&i.texto===query));assert.ok(r.contexto_selecionado.suplementares_nao_enviados>0);
});

import {mesmoConteudoRevisao,reciboRevisaoConfere,falhaGravacaoAmbigua,compactarIdsSintese} from '../src/estrategia-core.mjs';
test('recibo de revisão não depende do retorno integral; timeout não prova ausência de gravação',()=>{
 const pedido={revisao:197,revisao_base:196,estado:'rascunho',documento_id:null,conteudo:{b:[1,2],a:{x:3,y:4}}};
 const row={...pedido,criado_por:'g',conteudo:{a:{y:4,x:3},b:[1,2]}};
 assert.ok(reciboRevisaoConfere(row,pedido,'g'));assert.ok(mesmoConteudoRevisao(row.conteudo,pedido.conteudo));
 assert.ok(!mesmoConteudoRevisao(row.conteudo,{...pedido.conteudo,b:[2,1]}));assert.ok(!reciboRevisaoConfere({...row,criado_por:'outro'},pedido,'g'));
 assert.ok(falhaGravacaoAmbigua({code:'57014',status:500}));assert.ok(!falhaGravacaoAmbigua({status:403}));
});
test('aliases de síntese são reversíveis por bloco e IDs inexistentes não são aceitos',()=>{
 const a='b4c6d098-56c2-4aa7-8b8f-56ad4c4b29ee:215',b='b4c6d098-56c2-4aa7-8b8f-56ad4c4b29ee:216';
 const p=compactarIdsSintese([{destino:'mlv:01',itens:[{id:a,texto:'Mercado'},{id:b,texto:'Dor'}]},{destino:'mlv:02',itens:[{id:b,texto:'Dor'}]}]);
 assert.deepEqual(p.blocos[0].itens.map(i=>i.id),['F1','F2']);
 const r=p.restaurar({blocos:[{destino:'mlv:01',origens:['F1'],irrelevantes:['F2']},{destino:'mlv:02',origens:['F1'],irrelevantes:['F9']}]});
 assert.deepEqual(r.blocos[0].origens,[a]);assert.deepEqual(r.blocos[0].irrelevantes,[b]);assert.deepEqual(r.blocos[1].origens,[b]);assert.match(r.blocos[1].irrelevantes[0],/^ID_INVALIDO/);
});

import {montarRascunhoDocumental,textoSinteseCabe,LIMITE_FALHAS_SINTESE_SEGUIDAS} from '../src/estrategia-core.mjs';
test('resposta informativa acima da meta editorial não é perdida; limites técnicos e referências permanecem',()=>{
 const item=(txt)=>({categoria:'decisao',tema:'Mercado',texto:txt,tipo:'decisao',destinos:['mlv:01'],evidencias:[{documento:'a',trecho:txt}]});
 const b=normalizar({conhecimento:{a:{titulo:'Ata',itens:[item('Indústria paulista')]}}});
 const p=prepararConsolidacao(b,['mlv:01']),texto='Mercado industrial, validar contas elegíveis. '.repeat(60);
 assert.ok(texto.length>1400&&texto.length<4000);
 const raw={blocos:[{destino:'mlv:01',texto,tipo:'decisao',pendencia:'',origens:['a:0'],irrelevantes:[]}]};
 const r=aplicarConsolidacao(b,p,raw);assert.equal(r.confirmados.length,1);assert.equal(r.conteudo.mlv['01'].texto,texto.trim());
 raw.blocos[0].origens=['a:0','a:0'];assert.equal(aplicarConsolidacao(b,p,raw).confirmados.length,0);
 assert.ok(textoSinteseCabe('Conteúdo estratégico. '.repeat(400),'',false));assert.ok(!textoSinteseCabe('"'.repeat(12000),'',false));assert.equal(LIMITE_FALHAS_SINTESE_SEGUIDAS,3);
});
test('base documental sem IA: só fonte temática completa, preserva síntese existente, inventário e checkpoints',()=>{
 const txt='Segmento explícito e verificável.',item={categoria:'icp',tema:'Mercado',texto:txt,tipo:'hipotese',destinos:['mlv:01'],evidencias:[{documento:'d',trecho:txt}]};
 const b=normalizar({conhecimento:{d:{titulo:'MLV',tipo:'mlv',itens:[item],trechos:[{inicio:0,fim:txt.length,unidades:[{inicio:0,fim:txt.length,estado:'extraida',justificativa:''}]}]},x:{tipo:'manual_campanhas',itens:[{...item,evidencias:[{documento:'x',trecho:txt}]}]}},processamento:{documentos:{d:{fim:txt.length,total:txt.length,completo:true}}},mlv:{'02':{texto:'Síntese preservada',sintese:'acr2:old',evidencias:[{documento:'d',trecho:txt}]}}});
 const r=montarRascunhoDocumental(b);assert.deepEqual(r.preenchidos,['mlv:01']);assert.equal(r.conteudo.mlv['01'].texto,txt);assert.equal(r.conteudo.mlv['01'].sintese,'');assert.equal(estadoEstrategico(r.conteudo.mlv['01']),'Base documental — A revisar');assert.equal(r.conteudo.mlv['02'].sintese,'acr2:old');assert.deepEqual(r.conteudo.conhecimento,b.conhecimento);assert.deepEqual(montarRascunhoDocumental(r.conteudo).preenchidos,[]);
 const afetado=normalizar(r.conteudo);afetado.mlv['01'].base_documental=false;afetado.mlv['01'].sintese='acr2:old';afetado.mlv['01'].pendencia='Fonte retirada da lista ativa. Revise o conteúdo consolidado antes de aprovar.';assert.deepEqual(montarRascunhoDocumental(afetado).preenchidos,[]);const recomposto=montarRascunhoDocumental(afetado,true);assert.deepEqual(recomposto.preenchidos,['mlv:01']);assert.equal(recomposto.conteudo.mlv['01'].pendencia,'');assert.equal(afetado.mlv['01'].sintese,'acr2:old');
 b.processamento.documentos.d.completo=false;assert.deepEqual(montarRascunhoDocumental(b).preenchidos,[]);
});

import {bloqueioAprovacaoBloco} from '../src/estrategia-core.mjs';
test('sínteses fundamentadas com pendências comerciais permanecem elegíveis sem apagar ressalvas',()=>{
 const b=normalizar({conhecimento:{doc:{titulo:'Direcionamento',itens:[]}},mlv:{'01':{texto:'Mercado inicial documentado, com hipótese de retorno.',estado:'P',tipo:'hipotese',sintese:'acr2:qa',pendencia:'Validar conversão e ROI com o cliente.',evidencias:[{documento:'doc',trecho:'Mercado inicial'}]}}});const v=b.mlv['01'];
 assert.equal(bloqueioAprovacaoBloco(v,b),'');assert.equal(estadoEstrategico(v),'A revisar — com pendências');
 v.estado='A';assert.equal(estadoEstrategico(v),'Validado — com pendências');assert.equal(contextoAprovado(b).mlv['01'].pendencia,'Validar conversão e ROI com o cliente.');assert.equal(temValidacao(b),true);
 for(const pendencia of ['Novas informações no inventário documental; revisar consolidação deste bloco.','Fonte retirada da lista ativa. Revise o conteúdo consolidado antes de aprovar.','Fonte histórica indisponível na lista ativa. Revise antes de aprovar.'])assert.ok(bloqueioAprovacaoBloco({...v,pendencia},b));
 assert.ok(bloqueioAprovacaoBloco({...v,estado:'N'},b));assert.ok(bloqueioAprovacaoBloco({...v,texto:'',estado:'P'},b));assert.ok(bloqueioAprovacaoBloco({...v,sintese:'',base_documental:false},b));assert.ok(bloqueioAprovacaoBloco(v,{...b,documentos_removidos:['doc']}));assert.ok(bloqueioAprovacaoBloco(v,{...b,conhecimento:{}}));assert.ok(bloqueioAprovacaoBloco({...v,evidencias:[]},b));
});
test('priorização mantém direção e decisão transversal mesmo com lacunas comerciais',()=>{
 const b=basePortfolio(3),texto='Ativação sugerida: EDU01 e EDU02 no segmento Educação.';
 b.conhecimento.doc.itens.push({categoria:'decisao',tema:'Ativação inicial',campanha:'',texto,tipo:'hipotese',evidencias:[{documento:'doc',trecho:texto}]});b.processamento.documentos.doc={fim:50,total:50,completo:true};b.mlv['01']={texto:'Educação é o mercado inicial.',estado:'P',tipo:'hipotese',sintese:'acr2:qa',pendencia:'Confirmar prioridade com gestor.',evidencias:[{documento:'doc',trecho:texto}]};
 const r=prepararPrioridades(b);assert.equal(r.direcionamento[0].pendencia,'Confirmar prioridade com gestor.');assert.ok(r.contexto_geral.some(x=>x.texto===texto&&x.tipo==='hipotese'));assert.equal(r.candidatos.length,3);assert.equal(r.contexto_geral_omitido,0);assert.equal(b.mlv['01'].estado,'P');
});

import {CONTRATOS_BLOCOS,PROMPT_CONTEUDO_ESTRATEGICO,contratoBloco,destinosAtualizacaoEstrategica,rotuloBlocoEstrategico,VERSAO_CONTEUDO_ESTRATEGICO} from '../src/estrategia-core.mjs';
test('20 contratos editoriais específicos; dores do cliente e não do vendedor',()=>{assert.equal(Object.keys(CONTRATOS_BLOCOS.mlv).length,13);assert.equal(Object.keys(CONTRATOS_BLOCOS.challenger).length,7);for(const g of ['mlv','challenger'])for(const [id,c] of Object.entries(CONTRATOS_BLOCOS[g])){assert.ok(c.pergunta&&c.entrega&&c.excluir);assert.equal(contratoBloco(g+':'+id),c);}assert.match(contratoBloco('mlv:02').excluir,/dores internas/);assert.match(contratoBloco('challenger:03').excluir,/marketing/);assert.match(PROMPT_CONTEUDO_ESTRATEGICO,/empresa vendedora, clientes e mercado/);});
test('atualização metodológica uma vez por rascunho, sem sobrescrever aprovados ou edição manual',()=>{const txt='Redes de ensino são o mercado inicial.';const b=normalizar({conhecimento:{d:{titulo:'Mercado',itens:[{texto:txt,tipo:'decisao',categoria:'icp',destinos:['mlv:01'],evidencias:[{documento:'d',trecho:txt}]}]}},mlv:{'01':{texto:txt,sintese:'acr2:old',estado:'P',evidencias:[{documento:'d',trecho:txt}]}}});assert.deepEqual(destinosAtualizacaoEstrategica(b),['mlv:01']);assert.equal(rotuloBlocoEstrategico(b.mlv['01'],true),'Atualização necessária');const p=prepararConsolidacao(b,['mlv:01']);assert.ok(p.blocos[0].assinatura.startsWith(VERSAO_CONTEUDO_ESTRATEGICO+':'));const r=aplicarConsolidacao(b,p,{blocos:[{destino:'mlv:01',texto:'• Educação: redes de ensino.',tipo:'decisao',pendencia:'Confirmar porte.',origens:p.blocos[0].itens.map(i=>i.id),irrelevantes:[]}]});assert.deepEqual(r.confirmados,['mlv:01']);assert.deepEqual(destinosAtualizacaoEstrategica(r.conteudo),[]);assert.equal(rotuloBlocoEstrategico(r.conteudo.mlv['01']),'Pronto para sua revisão');b.mlv['01'].estado='A';assert.deepEqual(destinosAtualizacaoEstrategica(b),[]);b.mlv['01'].estado='P';b.mlv['01'].evidencias=[];assert.deepEqual(destinosAtualizacaoEstrategica(b),[]);});

import {validarPropostaSeis,PROMPT_SEIS_CAMPANHAS,registrarPesquisaPortfolio,pesquisaPortfolio,prioridadeCampanha,normalizarPesquisaPortfolio} from '../src/estrategia-core.mjs';
const baseDescoberta=(n=2)=>{const b=basePortfolio(n);b.mlv['01']={...b.mlv['01'],texto:'Educação: redes de ensino com gestão centralizada.',estado:'P'};b.mlv['02']={...b.mlv['02'],texto:'Dores do cliente: matrículas, retrabalho, escala, integração, atendimento e conhecimento.',estado:'P'};b.mlv['04']={...b.mlv['04'],texto:'Oferta documentada: automação de processos e gestão do conhecimento.',estado:'P'};return b;};
const oportunidadeQA=(i,id='')=>({id,titulo:'Oportunidade específica '+i,dor:'Perda operacional no processo '+i,solucao:'Automação do processo '+i,beneficios:'Reduzir retrabalho e melhorar qualidade',diferenciais:'Integração com processos existentes, hipótese a confirmar',valor:'Medir horas de trabalho recuperadas',personas:'Gestor de operações responsável pelo processo',tese:'Crença: aumentar equipe. Nova perspectiva: medir retrabalho e capacidade.',confirmar:'Confirmar processo e indicador na conta',potencial:i<=2?'Muito alto':'Alto',justificativa:'Aderência entre dor e oferta, hipótese de valor '+i,resultado:'Diagnosticar o processo '+i,blocos:['mlv:02','mlv:04'],fontes_mercado:[]});
const seisQA=(nome='Educação',ids=['EDU01','EDU02'])=>({segmentos:[{nome,campanhas:Array.from({length:6},(_,i)=>oportunidadeQA(i+1,ids[i]||''))}]});
test('gera exatamente seis propostas distintas mesmo com dois códigos documentados, sem inventar fontes',()=>{
 const b=baseDescoberta(),antes=JSON.stringify(b.conhecimento),raw=seisQA(),p=validarPropostaSeis(b,raw,'Educação');assert.ok(p);assert.equal(p.segmentos[0].campanhas.length,6);assert.equal(p.descobertas.length,4);assert.equal(JSON.stringify(b.conhecimento),antes);
 assert.deepEqual(validarPropostaSeis(b,raw,'Educação'),p);assert.equal(p.segmentos[0].campanhas[0].id,'EDU01');
 const z=normalizar({...b,portfolio:p});assert.equal(validarPortfolio(z).ok,true);assert.equal(validarPortfolio(z,true).ok,false);assert.equal(campanhasPlanejadas(z).length,6);
 for(const id of ['01','02','04'])z.mlv[id].estado='A';assert.equal(validarPortfolio(z,true).ok,true);assert.equal(listarCampanhas(z).length,6);
 const nova=p.descobertas[0];assert.equal(prioridadeCampanha(z,nova.id).segmento,'Educação');assert.equal(prepararContextoCampanha(z,nova.id).estrategia.prioridade_campanha.dor,nova.dor);
 assert.deepEqual(normalizar(z).portfolio,z.portfolio);assert.match(PROMPT_SEIS_CAMPANHAS,/EXATAMENTE SEIS/);
 const vazio=baseDescoberta(0),soHipoteses=validarPropostaSeis(vazio,seisQA('Educação',[]),'Educação');assert.equal(soHipoteses?.descobertas.length,6);
});
test('recusa cinco, sete, ID inventado, duplicata, referência falsa e alias cruzado; não altera o portfólio anterior',()=>{
 const b=baseDescoberta(),raw=seisQA(),antes=JSON.stringify(b);
 const truncado=structuredClone(raw);truncado.segmentos[0].campanhas.pop();assert.equal(validarPropostaSeis(b,truncado,'Educação'),null);
 const sete=structuredClone(raw);sete.segmentos[0].campanhas.push(oportunidadeQA(7));assert.equal(validarPropostaSeis(b,sete,'Educação'),null);
 const errado=structuredClone(raw);errado.segmentos[0].campanhas[2].id='EDU99';assert.equal(validarPropostaSeis(b,errado,'Educação'),null);
 const dupla=structuredClone(raw);dupla.segmentos[0].campanhas[2].id='EDU01';assert.equal(validarPropostaSeis(b,dupla,'Educação'),null);
 const ref=structuredClone(raw);ref.segmentos[0].campanhas[2].blocos=['mlv:99'];assert.equal(validarPropostaSeis(b,ref,'Educação'),null);
 const fonte=structuredClone(raw);fonte.segmentos[0].campanhas[2].fontes_mercado=['https://example.org/inventada'];assert.equal(validarPropostaSeis(b,fonte,'Educação'),null);
 assert.equal(JSON.stringify(b),antes);
 b.conhecimento.doc.itens.push({categoria:'campanha',campanha:'EDU01 / EDU02',texto:'Correspondência',evidencias:[{documento:'doc',trecho:'EDU01 / EDU02'}]});assert.equal(validarPropostaSeis(b,raw,'Educação'),null);
});
test('pesquisa pública cacheada por segmento, URLs verificadas e evidência preservada na proposta',()=>{
 const now=Date.now(),url='https://example.org/estudo-qa',pesquisa={segmento:'Educação',consultado_em:new Date(now).toISOString(),estado:'concluida',provedor:'openai',fontes:[{url,titulo:'Estudo setorial QA',publicacao:new Date(now).toISOString().slice(0,10),resumo:'Evidência de teste sobre a demanda',oportunidade:'Medir conversão'}]};
 let b=registrarPesquisaPortfolio(baseDescoberta(),pesquisa);assert.equal(pesquisaPortfolio(b,'educação',now+1).fontes.length,1);assert.equal(pesquisaPortfolio(b,'Indústria',now+1),null);assert.equal(pesquisaPortfolio(b,'Educação',now+8*86400000),null);
 assert.equal(normalizarPesquisaPortfolio({...pesquisa,fontes:[{...pesquisa.fontes[0],url:'javascript:alert(1)'}]}).estado,'sem_fontes');
 const raw=seisQA();raw.segmentos[0].campanhas[0].fontes_mercado=[url];raw.segmentos[0].campanhas[0].evidencias_mercado={...pesquisa,fontes:[{...pesquisa.fontes[0],resumo:'Texto inventado'}]};
 const p=validarPropostaSeis(b,raw,'Educação');assert.ok(p);b=normalizar({...b,portfolio:p});const pr=prioridadeCampanha(b,'EDU01');assert.equal(pr.pesquisa_mercado.fontes[0].resumo,pesquisa.fontes[0].resumo);
 assert.equal(prepararPrioridades(b,'Educação').pesquisa_mercado.fontes[0].url,url);
 const b2=registrarPesquisaPortfolio(b,{...pesquisa,consultado_em:new Date(now+1).toISOString(),estado:'indisponivel',fontes:[]});assert.equal(prioridadeCampanha(b2,'EDU01').pesquisa_mercado.fontes[0].url,url);assert.equal(pesquisaPortfolio(b2,'Educação',now+2).estado,'indisponivel');assert.equal(pesquisaPortfolio(b2,'Educação',now+3600002),null);
});
test('seis propostas em segundo segmento preservam o primeiro e distinguem identidades operacionais',()=>{
 const b=baseDescoberta(),p=validarPropostaSeis(b,seisQA(),'Educação');const a=normalizar({...b,portfolio:p});
 const outro=validarPropostaSeis(a,seisQA('Indústria'),'Indústria');assert.ok(outro);assert.deepEqual(outro.segmentos[0],p.segmentos[0]);assert.equal(outro.segmentos[1].campanhas.length,6);assert.equal(new Set(outro.segmentos.flatMap(g=>g.campanhas.map(c=>c.id))).size,12);
 assert.ok(outro.descobertas.some(x=>x.origem_id==='EDU01'&&x.segmento==='Indústria'));
});

import {PROMPT_BRIEFING_COMPACTO,MARCADOR_PESQUISA_LITERAL} from '../src/estrategia-core.mjs';
test('briefing compacto conserva expressões documentais completas, recusa marcador sem fonte e não dispensa campos',()=>{const expressao='("Diretor Comercial" OR "Head de Captação") AND ("Educação" OR "Franquias")';const fontes=[{titulo:'Pesquisa original',itens:[{categoria:'pesquisa',codigo:'C01-A1',expressao,texto:'Busca literal e filtros da conta'}]}];const p={codigo:'C01-A1',campo:'Cargo',expressao:MARCADOR_PESQUISA_LITERAL,filtros:'Rede com gestão centralizada'};const r=preservarPesquisasCampanha({pesquisas:[p]},fontes);assert.equal(r.pesquisas[0].expressao,expressao);assert.match(r.pesquisas[0].fonte_documental,/Pesquisa original/);assert.equal(p.expressao,MARCADOR_PESQUISA_LITERAL);assert.equal(preservarPesquisasCampanha({pesquisas:[p]},[]),null);assert.equal(preservarPesquisasCampanha({pesquisas:[]},fontes),null);assert.match(PROMPT_BRIEFING_COMPACTO,/nove|9 etapas/);assert.match(PROMPT_BRIEFING_COMPACTO,/sete diretrizes/);assert.match(PROMPT_BRIEFING_COMPACTO,/cinco de posts/);assert.equal(validarCampanha({pesquisas:r.pesquisas}),false);});

import {contextoProspeccao,validarProspeccao,expressaoProspeccao,expressoesProspeccao} from '../src/estrategia-core.mjs';
test('prospecção vincula empresas à pesquisa e não inventa fontes ou títulos de conta',()=>{
 const ctx={id:'C01',segmento:'Mercado QA'},mercado={estado:'concluida',empresas:[{nome:'Rede QA',url:'https://example.org/rede',caracteristicas:'Várias unidades'}]};
 const raw={objetivo:'Medir conversão',referencia_case:'Case interno: replicação',caracteristicas:[{criterio:'Estrutura',orientacao:'Várias unidades'}],empresas:[{nome:'Rede QA',url:'https://example.org/rede',aderencia:'Modelo de rede',qualificar:'Confirmar processo'}],personas:[{classe:'A',cargos:['Diretor Comercial','Head Comercial'],responsabilidade:'Receita',dor:'Conversão',indicador:'Matrículas'}],termos_empresas:['rede de ensino','Rede de ensino'],setores:['Educação'],localizacao:'',porte:'',tecnologia:'',exclusoes:'Unidade isolada'};
 const p=validarProspeccao(raw,ctx,mercado);assert.equal(p.empresas[0].caracteristicas,'Várias unidades');assert.equal(p.campanha,'C01');assert.equal(expressaoProspeccao(p.termos_empresas),'"Rede de ensino"');assert.equal(validarProspeccao({...raw,empresas:[{...raw.empresas[0],nome:'Inventada'}]},ctx,mercado),null);assert.equal(validarProspeccao({...raw,empresas:[]},ctx,mercado),null);assert.equal(validarProspeccao({...raw,empresas:[]},ctx,{estado:'indisponivel',empresas:[]}).pesquisa_estado,'indisponivel');assert.equal(contextoProspeccao({},'C01'),null);
});

test('buscas de prospecção preservam todos os cargos e não ultrapassam 15 operadores por consulta',()=>{const termos=Array.from({length:35},(_,i)=>'Cargo '+(i+1)),r=expressoesProspeccao(termos);assert.equal(r.length,3);assert.deepEqual(r.map(x=>x.split(' OR ').length),[16,16,3]);assert.deepEqual(r.flatMap(x=>x.split(' OR ').map(y=>y.slice(1,-1))),termos);});

test('ACR V2: avaliação ponderada e pauta com fonte e ponte, sem duplicar posts ou histórias',async()=>{const {scoreHistoriaEditorial,normalizarHistoriaEditorial,normalizarPautasEditoriais,normalizarPlanoEditorial}=await import('../src/estrategia-core.mjs');const notas={curiosidade:10,relevancia:8,evidencia:10,compartilhamento:6,ponte:8,reframe:8,conversao:6};assert.equal(scoreHistoriaEditorial(notas),81);assert.equal(scoreHistoriaEditorial({...notas,ponte:11}),null);const historia={url:'https://example.org/fato-qa',titulo:'História sintética',publicacao:'2026-01-01',evento:'2025',resumo:'Evidência sintética',oportunidade:'Ponte legítima para diagnóstico',acao:'Aprendizado e CTA',notas};assert.equal(normalizarHistoriaEditorial(historia).score,81);assert.equal(normalizarHistoriaEditorial({...historia,oportunidade:''}),null);assert.equal(normalizarHistoriaEditorial({...historia,notas:{...notas,evidencia:0}}),null);const pauta={post_id:'POST-01',historia};assert.equal(normalizarPautasEditoriais([pauta]).length,1);assert.equal(normalizarPautasEditoriais([pauta,{...pauta,post_id:'POST-02'}]),null);assert.equal(normalizarPautasEditoriais([pauta,pauta]),null);const base={caracteres:2500,hashtags:5,largura:1600,altura:2000,formato:'png',imagem_obrigatoria:true,regras:'Padrão ACR',fontes:''};assert.deepEqual(normalizarPlanoEditorial(base),base);assert.equal(normalizarPlanoEditorial({...base,pautas:[pauta]}).pautas[0].historia.score,81);});

test('Ficha mestre: escopo, identidade, história pertinente e consumo observado',async()=>{
 const {normalizarFichaMestre,fichaConfereLead,referenciaFichaMestre,escolherHistoriaFicha,acumularConsumoIA}=await import('../src/estrategia-core.mjs');
 const escopo={tenant_id:'qa-t',briefing_id:'qa-b',campanha_id:'C01',revisao:1};
 const f=normalizarFichaMestre({versao:1,escopo,conta:{empresa:'Indústria QA'},profissional:{id:'2',perfil:'https://www.linkedin.com/in/qa/',nome:'Ana QA',primeiro_nome:'Ana',cargo:'Controller industrial'},decisao:{classe:'A',liberacao:'PENDENTE',justificativa:'Responsabilidade pertinente',hipotese:'Rentabilidade e margem industrial'},evidencias:[{dimensao:'profissional',campo:'cargo',texto:'Controller industrial'}],historico:{resposta:'negativa'}});
 assert.ok(f);assert.match(f.historico.restricao,/Pausar/);assert.equal(normalizarFichaMestre(f,{...escopo,tenant_id:'outro'}),null);assert.equal(normalizarFichaMestre(f,{...escopo,briefing_id:'outro'}),null);
 assert.ok(fichaConfereLead(f,{id:'2',nome:'Ana QA',empresa:'Indústria QA',cargo:'Controller industrial',classe:'A',justificativa:'Responsabilidade pertinente'},escopo));assert.equal(referenciaFichaMestre(f).perfil,'https://www.linkedin.com/in/qa/');
 const hist=i=>({url:'https://example.org/qa-'+i,titulo:'História '+i,publicacao:'2026-01-01',resumo:'Dado sintético',oportunidade:i===0?'Margem e rentabilidade industrial':'Matrículas e atendimento',acao:'Pergunta de diagnóstico',personas:i===0?'Controller industrial':'Direção de ensino'});
 const plano={caracteres:2500,hashtags:5,largura:1600,altura:2000,formato:'png',imagem_obrigatoria:true,regras:'Padrão',fontes:'',pautas:Array.from({length:5},(_,i)=>({post_id:'POST-0'+(i+1),historia:hist(i)}))};
 assert.equal(escolherHistoriaFicha(plano,f).post_id,'POST-01');assert.equal(escolherHistoriaFicha({...plano,pautas:[]},f),null);
 const x=acumularConsumoIA([], [{provedor:'anthropic',modelo:'qa',entrada:10,saida:3,cache_leitura:0},{provedor:'anthropic',modelo:'qa',entrada:null,saida:2}]);assert.equal(x[0].entrada,10);assert.equal(x[0].saida,5);assert.equal(x[0].ausentes.entrada,1);assert.equal(x[0].ausentes.cache_leitura,1);assert.equal(x[0].chamadas,2);
});

test('Auditoria independente: corrige exclusivamente trechos únicos, preserva conflitos e invalida edição posterior',async()=>{
 const {normalizarAuditoriaMaterial,corrigirTrechosMaterial,auditoriaMaterialVigente}=await import('../src/estrategia-core.mjs');
 const texto='Abertura válida. Resultado garantido. Final válido. rep rep.';
 const problema={criterio:'evidencia',motivo:'Garantia sem fonte',trecho:'Resultado garantido.',substituicao:'Resultado a investigar.'};
 const amb={criterio:'linguagem',motivo:'Ambíguo',trecho:'rep',substituicao:'novo'};
 const r=corrigirTrechosMaterial(texto,{problemas:[problema,amb]});
 assert.equal(r.texto,'Abertura válida. Resultado a investigar. Final válido. rep rep.');assert.equal(r.aplicadas.length,1);assert.equal(r.pendentes.length,1);
 assert.equal(normalizarAuditoriaMaterial({problemas:[{...problema,criterio:'inventado'}]},texto),null);
 const conflito=corrigirTrechosMaterial(texto,{problemas:[problema,{...problema,trecho:'garantido.',substituicao:'a verificar.'}]});assert.equal(conflito.texto,texto);assert.equal(conflito.pendentes.length,2);
 assert.equal(auditoriaMaterialVigente({versao:1,estado:'apto',texto:r.texto,pendentes:[]},r.texto),true);assert.equal(auditoriaMaterialVigente({versao:1,estado:'apto',texto:r.texto,pendentes:[]},r.texto+' edição'),false);
});

test('Consumo empresarial observado: ignora aprovações, não duplica ids e separa ausência de zero',async()=>{
 const {consolidarConsumoMateriais}=await import('../src/estrategia-core.mjs');
 const a={id:'1',estado:'rascunho',consumo_ia:[{provedor:'anthropic',modelo:'qa',entrada:10,saida:3}]};
 const r=consolidarConsumoMateriais([a,a,{...a,id:'2',estado:'aprovado'},{id:'3',estado:'rascunho',conteudo:{consumo_ia:[{provedor:'anthropic',modelo:'qa',entrada:0,saida:null}]}},{id:'4',estado:'rascunho'}]);
 assert.equal(r.materiais,2);assert.equal(r.registros,3);assert.equal(r.consumo[0].entrada,10);assert.equal(r.consumo[0].saida,3);assert.equal(r.consumo[0].ausentes.saida,1);assert.equal(r.consumo[0].chamadas,2);
});

test('Histórico compartilhado: somente perfil exato e empresa, sem copiar classe nem presumir envio',async()=>{
 const {normalizarFichaMestre,referenciaFichaMestre,historicoMateriaisPerfil}=await import('../src/estrategia-core.mjs');
 const escopo={tenant_id:'t',briefing_id:'b',campanha_id:'C01',revisao:1};
 const f=normalizarFichaMestre({versao:1,escopo,conta:{empresa:'QA'},profissional:{id:'2',perfil:'https://www.linkedin.com/in/qa/',nome:'Ana QA',primeiro_nome:'Ana',cargo:'Controller'},decisao:{classe:'A',liberacao:'PENDENTE',justificativa:'Fit'},evidencias:[],historico:{resposta:'negativa'}});
 const a={id:'1',tenant_id:'t',estado:'rascunho',revisao:1,criado_em:'2026-01-01',ficha_ref:referenciaFichaMestre(f),ficha_mestre:f,roteiro_canal:'email'};
 const x=historicoMateriaisPerfil([a,a,{...a,id:'2',tenant_id:'outro'},{...a,id:'3',ficha_ref:{...a.ficha_ref,perfil:'https://www.linkedin.com/in/outro/'}},{...a,id:'4',ficha_ref:{...a.ficha_ref,briefing_id:'b2',campanha_id:'C02'}}],f);
 assert.equal(x.length,2);assert.equal(x[0].resposta_declarada,'negativa');assert.equal(x[1].campanha_id,'C02');assert.equal(x[1].resposta_declarada,'sem_registro');assert.equal('classe' in x[0],false);assert.match(x[0].limite,/não comprova envio/);
});
