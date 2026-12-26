// Roteiros operacionais: configuração declarativa sem chamada de IA, sem disparos.
import {validarCampanha,promptsCampanha,normalizar,codigoCampanha,prioridadeCampanha,promptCanalComercial} from './estrategia-core.mjs';
export const CANAIS_CRIACAO=Object.freeze([
 ['linkedin','LinkedIn'],['email','E-mails'],['telefone','Telefonemas'],['whatsapp','WhatsApp'],['post','Posts'],['reuniao','Reuniões'],['consulta','Consultor estratégico'],['multicanal','Multicanal']
]);
const etapa=(id,titulo,orientacao,entrega,acao)=>Object.freeze({id,titulo,orientacao,entrega,acao});
const s=etapa;
const roteiros={
 linkedin:[
 s('pesquisa','Preparar filtros do Sales Navigator','Use o segmento e a campanha escolhidos para identificar empresas semelhantes aos cases, o perfil de conta e os profissionais responsáveis.','Pesquisas e filtros conferidos','pesquisas'),
 s('perfis','Obter os perfis','Pesquise os profissionais usando os filtros da etapa 1 e exporte os perfis obtidos por meios autorizados.','Base original de perfis','orientacao'),
 s('download','Baixar e importar a base CSV','Selecione o CSV original. O IaD mostra os dados e conta os perfis automaticamente.','CSV original conciliado','lote'),
 s('abc','Classificar e aprovar A/B/C','Classifique todos os registros de A a F. Confira os motivos e aprove os grupos A, B e C para prospecção.','Base A/B/C aprovada','lote'),
 s('mensagens','Gerar LIKE, conexão e M1 a M5','Gere cinco exemplos de leads, confira os sete tipos de mensagem e aprove a amostra antes de gerar o restante.','Sete diretrizes e mensagens revisáveis por lead','lote'),
 s('auditoria','Auditar e aprovar mensagens','Confira a qualidade das mensagens. Corrija apenas o necessário e aprove as mensagens aptas.','Material aprovado pelo gestor','lote'),
 s('producao','Preparar planilha de produção','Confira os leads e mensagens aprovados. Aprove e baixe os arquivos para utilizar na ferramenta externa.','Arquivo final para execução autorizada','lote'),
 s('resultados','Importar resultados e melhorar','Importe o CSV de resultados para comparar respostas, conexões e desempenho dos grupos A/B/C.','Análise de resultados e propostas de melhoria','lote')
 ],
 email:[
 s('segmentar','Qualificar destinatários','Selecione contas e pessoas elegíveis, origem legítima e autorização de contato.','Lista revisada','pesquisas'),
 s('planejar','Planejar assuntos e cadência','Defina a sequência, intervalos, critérios de parada e objetivo por persona.','Briefing de e-mail','prompts'),
 s('produzir','Produzir e-mails','Prepare assunto, corpo, evidência, assinatura e CTA individualizados.','Rascunhos','material'),
 s('auditar','Revisar conteúdo e aprovação','Confira personalização, limites, endereços e possibilidade de descadastro.','Material aprovado','revisao'),
 s('executar','Preparar execução autorizada','Use o canal aprovado pelo gestor e respeite recusa ou descadastro.','Registro de execução','orientacao'),
 s('retorno','Analisar respostas e conversões','Use dados de entrega e resposta efetivamente registrados; compare por coorte.','Relatório e recomendações','indicadores')
 ],
 telefone:[
 s('priorizar','Selecionar contas e contatos','Revise ICP, persona, histórico, telefone e legitimidade do contato.','Lista priorizada','pesquisas'),
 s('preparar','Preparar diagnóstico','Mapeie objetivo, hipóteses, dados da conta e perguntas para confirmar.','Contexto da ligação','prompts'),
 s('roteiro','Criar roteiro de telefonema','Abertura, permissão para conversar, insight, diagnóstico, CNA, objeções e próximo compromisso.','Roteiro individualizável','material'),
 s('aprovar','Revisar e praticar','Simule objeções sem inventar respostas do comprador; aprove argumentos.','Roteiro revisado','revisao'),
 s('tarefas','Executar e registrar','Use Tarefas e Pipeline para registrar contato, resultado e próximo passo real.','Registros do CRM','tarefas'),
 s('retorno','Analisar resultados','Meça contatos, conversas e reuniões com denominadores verificáveis.','Recomendações','indicadores')
 ],
 whatsapp:[
 s('autorizar','Confirmar autorização','Verifique origem, contexto e autorização antes de utilizar o canal.','Contatos autorizados','pesquisas'),
 s('abordar','Planejar abordagem','Adapte argumento ao histórico e objetivo; não duplique abordagem em outro canal.','Diretrizes da sequência','prompts'),
 s('produzir','Produzir mensagens','Prepare mensagens breves e contextuais, com uma pergunta por vez.','Rascunhos','material'),
 s('aprovar','Revisar e aprovar','Confira tom, limites, identificação, consentimento e parada.','Mensagens aprovadas','revisao'),
 s('retorno','Registrar respostas e próximos passos','Respeite recusa, registre compromisso e compare resultados.','Indicadores e ações','indicadores')
 ],
 post:[
 s('planejar','Planejar os cinco posts','Confira os temas e ajuste o padrão editorial da empresa.','Planejamento editorial','editorial'),
 s('pesquisar','Conferir fontes e evidências','Registre fontes verificadas e aprove o planejamento.','Plano aprovado','editorial'),
 s('criar','Gerar primeiro post','Gere um exemplo completo antes de produzir em escala.','Primeiro texto','editorial'),
 s('revisar','Revisar e aprovar exemplo','Confira caracteres, hashtags, evidências e qualidade.','Amostra aprovada','editorial'),
 s('escala','Gerar e revisar os demais','Use o exemplo aprovado e mantenha cada tema distinto.','Cinco posts revisáveis','editorial'),
 s('imagens','Preparar imagens','Gere com provedor compatível ou anexe a imagem. Confira a composição.','Imagens aprovadas','editorial'),
 s('publicar','Preparar publicação','Organize datas, baixe textos e imagens e registre publicações reais.','Calendário e biblioteca','editorial'),
 s('medir','Analisar resultados','Registre indicadores observados e analise os conteúdos publicados.','Resultados e recomendações','editorial')
 ],
 reuniao:[
 s('contexto','Preparar contexto','Recupere dados comprovados da conta, histórico, oportunidade e participantes.','Contexto confirmado','prompts'),
 s('diagnostico','Preparar reunião consultiva','Aplique nove etapas, seis movimentos, perguntas, insight e reframe.','Roteiro da reunião','material'),
 s('valor','Dimensionar valor e CNA','Levante operandos e hipóteses sem confundir capacidade com economia de caixa.','Cenário financeiro revisado','cna'),
 s('decisao','Preparar objeções e decisão','Mapeie papéis a confirmar, alternativas e critérios de decisão.','Mapa decisório e roteiro aprovado','revisao'),
 s('registro','Registrar reunião e próximos passos','Registre ata, compromissos, responsáveis e prazos efetivamente acordados.','Ata e tarefa','atas'),
 s('retorno','Acompanhar oportunidade','Compare próximos compromissos com a etapa atual no Pipeline.','Ações comerciais','indicadores')
 ],
 consulta:[
 s('desafio','Definir desafio','Selecione campanha ou conta e formule a questão comercial.','Questão clara','prompts'),
 s('evidencias','Analisar evidências','Cruze dados confirmados, estratégia aprovada, teses e histórico fornecido.','Diagnóstico contextual','material'),
 s('alternativas','Comparar alternativas','Avalie hipóteses, impacto, riscos e custo da não ação.','Alternativas e recomendação','material'),
 s('decidir','Revisar decisão','Confira evidências e critérios de sucesso antes de aprovar.','Decisão revisada','revisao'),
 s('retorno','Acompanhar resultado','Consulte indicadores e proponha ajustes sem alterar estratégia automaticamente.','Recomendação atualizada','indicadores')
 ],
 multicanal:[
 s('planejar','Planejar jornada por persona','Escolha canais pertinentes, ordem, objetivos e critérios de parada.','Jornada proposta','material'),
 s('qualificar','Qualificar conta e contatos','Aplique ICP, exclusões e autorização por canal.','Base elegível','pesquisas'),
 s('coordenar','Coordenar mensagens e tarefas','Evite abordagens duplicadas; adapte conteúdo ao contexto de cada canal.','Sequência multicanal revisável','material'),
 s('aprovar','Auditar e aprovar','Conferir coerência entre canais, limites e resposta/recusa.','Plano aprovado','revisao'),
 s('medir','Avaliar resultado e ajustar','Consolide eventos com identificação confiável e preserve atribuição.','Recomendações por canal','indicadores')
 ]
};
export function roteiroCanal(canal){return roteiros[canal]||roteiros.linkedin;}
// Agrupamento exclusivamente visual. IDs de execução, registros e permissões
// continuam os mesmos oito, inclusive os saltos vindos dos painéis de lote.
export const FASES_LINKEDIN=Object.freeze([
 {titulo:'Filtros de Leads e Empresas',descricao:'Defina o público e obtenha os perfis.',entrega:'Base original de perfis',icone:'search',ids:['pesquisa','perfis']},
 {titulo:'Preparação da Planilha de Leads',descricao:'Importe, classifique e aprove os leads.',entrega:'Base A/B/C aprovada',icone:'sheet',ids:['download','abc']},
 {titulo:'Geração de Conteúdo',descricao:'Crie, revise e exporte as mensagens.',entrega:'Planilhas prontas para produção',icone:'message',ids:['mensagens','auditoria','producao']},
 {titulo:'Resultados e Melhoria',descricao:'Avalie o retorno e aprimore a abordagem.',entrega:'Resultados e recomendações',icone:'chart',ids:['resultados']}
].map(f=>Object.freeze({...f,ids:Object.freeze(f.ids)})));
export function fasesRoteiro(canal){
 const etapas=roteiroCanal(canal);
 if(canal!=='linkedin')return etapas.map((x,i)=>({titulo:x.titulo,descricao:x.orientacao,entrega:x.entrega,ids:[x.id],indices:[i]}));
 return FASES_LINKEDIN.map(f=>({...f,indices:f.ids.map(id=>etapas.findIndex(e=>e.id===id))}));
}
export function tituloCanal(canal){return CANAIS_CRIACAO.find(x=>x[0]===canal)?.[1]||'LinkedIn';}
export function acaoMaterialCanal(canal){return ['telefone','multicanal','consulta'].includes(canal)?'consulta':canal;}
export function promptsRoteiro(campanha,canal){
 if(!validarCampanha(campanha))return [];
 if(canal==='telefone'||canal==='multicanal'){
  const base=promptsCampanha(campanha,canal==='telefone'?'reuniao':'consulta')[0];
  return [{...base,id:canal==='telefone'?'TELEFONE':'MULTICANAL',tema:canal==='telefone'?'Telefonema consultivo':'Jornada coordenada',funcao:canal==='telefone'?'Preparar ligação individual':'Coordenar canais',formato:canal==='telefone'?'Abertura, perguntas, objeções, próximo compromisso e registro':'Sequência por canal, gatilhos, responsável e critérios de parada',prompt:base.prompt.replace(promptCanalComercial(canal==='telefone'?'reuniao':'consulta'),promptCanalComercial(canal))+'\n\n'+(canal==='telefone'?'Adapte ao telefonema: identifique-se, confirme disponibilidade, respeite autorização e recusa, faça perguntas breves, prepare objeções e não presuma reunião ou compromisso.':'Coordene LinkedIn, e-mail, telefonema, WhatsApp e reuniões conforme autorização, histórico e pertinência. Interrompa sequências na resposta, evite contatos duplicados e registre o resultado efetivo.')}];
 }
 return promptsCampanha(campanha,canal);
}
export function campanhaOperacional(acao,oficial,ids){
 return !!(acao?.estado==='aprovado'&&oficial&&Number(acao.revisao)===Number(oficial.revisao)&&ids.includes(acao.conteudo?.campanha_id)&&validarCampanha(acao.conteudo?.campanha));
}
export function tituloCampanha(id,titulo){const t=String(titulo||id),k=String(id);if(t.toUpperCase()===k.toUpperCase())return k;return t.slice(0,k.length).toUpperCase()===k.toUpperCase()&&/^[\s·—:-]/.test(t.slice(k.length))?t.slice(k.length).replace(/^[\s·—:-]+/,'').trim()||k:t;}


// Fonte direta para o LinkedIn: somente os blocos do MLV, sem briefing,
// inventário documental, inferência de cargos, pesquisa externa ou chamadas de IA.
export function perfilProspeccaoMLV(base,{somenteAprovado=false}={}){
 const s=normalizar(base);
 return [['01','Empresas que devemos procurar'],['11','Perfil dos primeiros clientes e sinais de oportunidade']].flatMap(([id,titulo])=>{
  const b=s.mlv[id],texto=String(b?.texto||'').trim();
  if(!texto||somenteAprovado&&!['A','AJ'].includes(b?.estado))return [];
  const linhas=texto.split(/\n+/).map(l=>l.replace(/^\s*[•●▪]\s*/u,'').trim()).filter(Boolean);
  return [{id,titulo,linhas,aprovado:['A','AJ'].includes(b.estado)}];
 });
}
// Filtros operacionais derivados somente do MLV e da persona da campanha
// selecionada no portfólio. São sugestões editáveis de pesquisa, não fatos novos.
const chaveFiltro=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
function termosFiltro(valores){
 const vistos=new Set(),r=[];
 for(const x of valores){const t=String(x||'').replace(/["“”]/g,'').replace(/\s+/g,' ').trim().replace(/^[\s:;,.—-]+|[\s:;,.—-]+$/g,'');const k=chaveFiltro(t);
  if(t.length<2||t.length>100||vistos.has(k)||/^(?:and|or|not)$/i.test(t))continue;vistos.add(k);r.push(t);
 }return r.slice(0,12);
}
const booleanaFiltro=xs=>termosFiltro(xs).map(t=>'"'+t+'"').join(' OR ');
const separarFiltro=t=>String(t||'').split(/\s*(?:[,;/]|\s+e\s+|\s+ou\s+)\s*/i);
function termosPersonaFiltro(texto){
 const r=[];
 for(const frase of String(texto||'').split(/\n+|[.;]\s*/)){
  const s=frase.trim();
  if(!s||/^(?:mapear|identificar|confirmar|validar|verificar|investigar|envolver|priorizar)\b/i.test(s))continue;
  // Preserva as funções explícitas; não transforma papéis abstratos em cargos.
  const limpo=s.replace(/(?:validador(?:a)? t[eé]cnic[oa]|dire[cç][aã]o)\s*\(([^)]+)\)/gi,'$1').replace(/\([^)]*\)/g,'').replace(/\s+(?:como|para|respons[aá]vel por)\s+.*$/i,'');
  for(const x of separarFiltro(limpo)){const t=x.replace(/^(?:persona|classe|lead)\s+[ABC]\s*[:—-]\s*/i,'').trim();if(!/^(?:dono do processo|patrocinador(?: interno)?|validador(?: t[eé]cnico)?|influenciador|decisor|comit[eê])$/i.test(t))r.push(t);}
 }
 return termosFiltro(r);
}
export function filtrosProspeccaoMLV(base,alvo,{somenteAprovado=false}={}){
 const blocos=perfilProspeccaoMLV(base,{somenteAprovado}),mercado=blocos.find(b=>b.id==='01'),linhas=mercado?.linhas||[],prioridade=prioridadeCampanha(base,alvo);
 if(!mercado)return {segmento:'',empresas:'',cargos:'',campos:[],criterios:[],personas:'',blocos};
 const segmento=String(prioridade?.segmento||'').split('(')[0].trim();
 const inicial=linhas.find(x=>/^(?:mercado inicial|segmento priorit[aá]rio|segmento inicial)\s*:/i.test(x));
 // Não reutiliza subsegmentos de outro mercado quando a campanha muda.
 const podeUsar=!!segmento&&!!inicial&&chaveFiltro(inicial).includes(chaveFiltro(segmento));
 const sub=podeUsar?linhas.filter(x=>/^subsegmentos?\s*:/i.test(x)).flatMap(x=>separarFiltro(x.replace(/^[^:]+:\s*/,'').split(/\.\s+/)[0]).map(y=>y.replace(/\s+(?:com|sem)\s+.+$/i,''))):[];
 const campos=[
 ['Setor',segmento],
 ['Localização da empresa',podeUsar?linhas.find(x=>/^(?:localiza[cç][aã]o|geografia|regi[aã]o|pa[ií]s|estado|sede)(?: da empresa)?\s*:/i.test(x))?.replace(/^[^:]+:\s*/,''):''],
 ['Porte / funcionários',podeUsar?linhas.find(x=>/^(?:porte|funcion[aá]rios|n[uú]mero de funcion[aá]rios|headcount)\s*:/i.test(x))?.replace(/^[^:]+:\s*/,''):''],
 ['Tecnologia / ERP',podeUsar?linhas.find(x=>/^(?:tecnologia(?:\s*\/\s*ERP)?|ERP)\s*:/i.test(x))?.replace(/^[^:]+:\s*/,''):'']
 ].map(([campo,valor])=>({campo,valor:valor||''}));
 const personas=String(prioridade?.personas||'');
 const criterios=podeUsar?linhas.filter(x=>/^crit[eé]rios de (?:inclus[aã]o|exclus[aã]o)\s*:/i.test(x)):[];
 return {segmento,empresas:booleanaFiltro([segmento,...sub]),cargos:booleanaFiltro(termosPersonaFiltro(personas)),campos,criterios,personas,blocos};
}
// Prévia determinística a partir dos dados já analisados; nunca inventa
// região, porte ou ERP. Rascunhos são explicitamente não aprovados.
export function filtrosSalesNavigator(base,alvo,briefing,somenteValidados=false){
 const id=codigoCampanha(alvo),s=normalizar(base),itens=[];
 for(const [doc,d] of Object.entries(s.conhecimento)){
  if(s.documentos_removidos.includes(doc)||somenteValidados&&!d.validado)continue;
  for(const v of d.itens||[]){
   const esc=String(v.campanha||''),ids=[...new Set(esc.toUpperCase().match(/\bC\d{2,4}\b/g)||[])],codigo=String(v.codigo||'').toUpperCase();
   const codigoExplicito=codigo.match(/^(C\d{2,4})(?:[-_]|$)/)?.[1];if(codigoExplicito&&codigoExplicito!==id)continue;
   if(ids.length===1&&codigoCampanha(esc)===id||!ids.length&&v.categoria==='pesquisa'&&/^MASTER[-_]/.test(codigo)||/^(?:geral|todas?|todos|regras universais)(?:\s*\([^)]*\))?$/i.test(esc)&&['icp','regra'].includes(v.categoria))itens.push({...v,fonte:d.titulo,validado:!!d.validado});
  }
 }
 const x=validarCampanha(briefing)?briefing:null,by=new Map();
 for(const v of itens.filter(v=>v.categoria==='pesquisa'&&v.expressao&&v.codigo)){
  const k=v.codigo.toUpperCase(),p=by.get(k)||{codigo:k,campo:v.tema||'Campo a conferir',expressoes:[],orientacoes:[],fontes:[]};
  if(!p.expressoes.includes(v.expressao))p.expressoes.push(v.expressao);if(!p.orientacoes.includes(v.texto))p.orientacoes.push(v.texto);if(!p.fontes.includes(v.fonte))p.fontes.push(v.fonte);by.set(k,p);
 }
 for(const v of x?.pesquisas||[]){const k=v.codigo.toUpperCase(),p=by.get(k)||{codigo:k,campo:v.campo,expressoes:[],orientacoes:[],fontes:[]};p.campo=v.campo;if(!p.expressoes.includes(v.expressao))p.expressoes.push(v.expressao);if(!p.orientacoes.includes(v.filtros))p.orientacoes.push(v.filtros);if(!p.fontes.includes('Briefing selecionado'))p.fontes.push('Briefing selecionado');by.set(k,p);}
 const pesquisas=[...by.values()].sort((a,b)=>a.codigo.localeCompare(b.codigo));
 const extrair=cat=>[...new Set(itens.filter(v=>v.categoria===cat).map(v=>v.texto).filter(Boolean))];
 return {id,icp:x?.icp||extrair('icp').join('\n\n'),exclusoes:x?.exclusoes||extrair('regra').filter(t=>/exclu|não incl|não prioriz/i.test(t)).join('\n\n'),oferta:x?.oferta||extrair('oferta').join('\n\n'),personas:x?.personas||null,perfis:extrair('persona'),pesquisas,conflitos:pesquisas.filter(p=>p.expressoes.length!==1).map(p=>p.codigo)};
}


// Estado derivado de registros reais, nunca de cliques no roteiro.
export function pendenciaCampanha({alvo,oficial,ids=[],escolhida,versoes=[]}){
 if(!alvo)return 'sem-campanha';
 if(!oficial)return 'estrategia';
 if(!ids.includes(alvo))return 'fora-estrategia';
 if(campanhaOperacional(escolhida,oficial,ids))return '';
 if(versoes.some(a=>campanhaOperacional(a,oficial,ids)))return 'selecionar-aprovado';
 if(!escolhida||Number(escolhida.revisao)!==Number(oficial.revisao)||!validarCampanha(escolhida.conteudo?.campanha))return 'gerar';
 return 'revisar';
}
export function organizarPesquisas(pesquisas){
 const grupos={cargos:[],tecnologia:[],publica:[],conferir:[]};
 for(const p of pesquisas){
  const contexto=[p.campo,...p.orientacoes.map(t=>String(t).replace(/"[^"]*"/g,''))].join(' ');
  const grupo=/pesquisa p[uú]blica|consultar vagas|pesquisa web/i.test(contexto)?'publica':/^MASTER[-_]/i.test(p.codigo)||/keywords|palavras.chave/i.test(contexto)?'tecnologia':/cargo atual|current job title/i.test(contexto)?'cargos':'conferir';
  const titulo=String(p.campo||'').replace(/^Booleana\s*/i,'').replace(p.codigo,'').replace(/^Pesquisa\s*[-—:· ]*/i,'').replace(/^[\s—:·-]+/,'').trim()||p.campo;
  grupos[grupo].push({...p,titulo,campoDestino:grupo==='publica'?'Busca pública (fora do Sales Navigator)':/cargo atual|current job title/i.test(contexto)?'Cargo atual':/keywords|palavras.chave/i.test(contexto)?'Palavras-chave':p.campo});
 }
 return grupos;
}
// Mantém as frases de origem: não deduz valores de filtros não informados.
export function resumoConta(plano){
 const linhas=[...new Set(String(plano.icp||'').split(/\n+|(?<=\.)\s+/).map(s=>s.trim()).filter(Boolean))];
 const campos=[['Localização da empresa',/localiza|sede|unidades em|regi[aã]o|DDD|geografi/i],['Setores',/^(?:setores?|segmentos?)\s*:/i],['Porte',/funcion[aá]rios|headcount|porte|colaboradores/i],['Tecnologia / ERP',/ERP|Protheus|Microsiga|SAP|TOTVS|sistema de gest[aã]o/i]];
 return campos.map(([titulo,padrao])=>({titulo,valores:linhas.filter(s=>padrao.test(s)).slice(0,2)}));
}

export function organizarPersonas(plano){
 const r={A:[],B:[],C:[],outros:[]};
 if(plano.personas){for(const k of ['A','B','C'])if(plano.personas[k])r[k].push(plano.personas[k]);return r;}
 for(const p of plano.perfis||[]){const m=String(p).match(/^(?:classe|persona|lead)\s+([ABC])\b(?:\s*\([^)]*\))?\s*[:—-]?\s*/i);if(m){const t=p.slice(m[0].length).trim();if(t&&!r[m[1].toUpperCase()].includes(t))r[m[1].toUpperCase()].push(t);}else if(!r.outros.includes(p))r.outros.push(p);}
 return r;
}
