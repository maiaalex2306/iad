// Roteiros operacionais: configuração declarativa sem chamada de IA, sem disparos.
import {validarCampanha,promptsCampanha,normalizar,codigoCampanha} from './estrategia-core.mjs';
export const CANAIS_CRIACAO=Object.freeze([
 ['linkedin','LinkedIn'],['email','E-mails'],['telefone','Telefonemas'],['whatsapp','WhatsApp'],['post','Posts'],['reuniao','Reuniões'],['consulta','Consultor estratégico'],['multicanal','Multicanal']
]);
const etapa=(id,titulo,orientacao,entrega,acao)=>Object.freeze({id,titulo,orientacao,entrega,acao});
const s=etapa;
const roteiros={
 linkedin:[
 s('pesquisa','Preparar filtros do Sales Navigator','Confirme ICP, exclusões, empresas, localização, porte, tecnologia, cargos e expressões booleanas. Preserve os filtros documentais e qualifique a conta antes do profissional.','Pesquisas e filtros conferidos','pesquisas'),
 s('perfis','Obter os perfis','Utilize dados obtidos legitimamente e métodos autorizados pela plataforma. Confira URL, nome, empresa, cargo e evidências relevantes.','Base original de perfis','orientacao'),
 s('download','Baixar e importar a base CSV','Exporte o arquivo da ferramenta autorizada, preserve o original e associe à campanha. Confira cabeçalhos, duplicidades e registros inválidos.','CSV original conciliado','lote'),
 s('abc','Classificar e aprovar A/B/C','Avalie primeiro a empresa, depois o profissional. Separe elegíveis A/B/C, excluídos e pendentes. Justifique a classificação e aprove a base antes de gerar mensagens.','Base A/B/C aprovada','lote'),
 s('mensagens','Gerar LIKE, conexão e M1 a M5','Use os sete prompts da campanha. Não invente interações ou dores; mensagens condicionadas à conexão, curtida ou abertura dependem do evento real.','Sete diretrizes e mensagens revisáveis por lead','lote'),
 s('auditoria','Auditar e aprovar mensagens','Conferir personalização, fontes, limites, repetição, tom, CTA e condições de parada. Corrija somente registros reprovados.','Material aprovado pelo gestor','lote'),
 s('producao','Preparar planilha de produção','Valide variáveis, identificadores e formato exigido pela ferramenta autorizada. Exporte somente conteúdo aprovado; não dispare pelo IaD.','Arquivo final para execução autorizada','lote'),
 s('resultados','Importar resultados e melhorar','Compare resultados reais por campanha, persona, mensagem e período; registre respostas e oportunidades. Ausência de evento não é ausência de resultado.','Análise de resultados e propostas de melhoria','lote')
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
 s('planejar','Planejar calendário editorial','Defina persona, oferta, tema, objetivo, formato e periodicidade.','Calendário e temas','prompts'),
 s('pesquisar','Pesquisar evidências','Use o Radar para verificar fontes públicas, datas e dados.','Referências verificáveis','radar'),
 s('criar','Criar textos e briefings visuais','Prepare abertura, argumento, evidência, CTA, regras de marca e descrição visual.','Rascunhos editoriais','material'),
 s('revisar','Revisar e aprovar','Confira originalidade, português, fontes, identidade visual e limites.','Conteúdos aprovados','revisao'),
 s('publicar','Preparar publicação','Organize materiais aprovados e datas; publicação é ação autorizada externa.','Plano de publicação','orientacao'),
 s('medir','Avaliar alcance e resultados','Importe ou informe somente indicadores reais atribuíveis ao conteúdo.','Análise e recomendações','indicadores')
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
export function tituloCanal(canal){return CANAIS_CRIACAO.find(x=>x[0]===canal)?.[1]||'LinkedIn';}
export function acaoMaterialCanal(canal){return ['telefone','multicanal','consulta'].includes(canal)?'consulta':canal;}
export function promptsRoteiro(campanha,canal){
 if(!validarCampanha(campanha))return [];
 if(canal==='telefone'||canal==='multicanal'){
  const base=promptsCampanha(campanha,canal==='telefone'?'reuniao':'consulta')[0];
  return [{...base,id:canal==='telefone'?'TELEFONE':'MULTICANAL',tema:canal==='telefone'?'Telefonema consultivo':'Jornada coordenada',funcao:canal==='telefone'?'Preparar ligação individual':'Coordenar canais',formato:canal==='telefone'?'Abertura, perguntas, objeções, próximo compromisso e registro':'Sequência por canal, gatilhos, responsável e critérios de parada',prompt:base.prompt+'\n\n'+(canal==='telefone'?'Adapte ao telefonema: identifique-se, confirme disponibilidade, respeite autorização e recusa, faça perguntas breves, prepare objeções e não presuma reunião ou compromisso.':'Coordene LinkedIn, e-mail, telefonema, WhatsApp e reuniões conforme autorização, histórico e pertinência. Interrompa sequências na resposta, evite contatos duplicados e registre o resultado efetivo.')}];
 }
 return promptsCampanha(campanha,canal);
}
export function campanhaOperacional(acao,oficial,ids){
 return !!(acao?.estado==='aprovado'&&oficial&&Number(acao.revisao)===Number(oficial.revisao)&&ids.includes(acao.conteudo?.campanha_id)&&validarCampanha(acao.conteudo?.campanha));
}
export function tituloCampanha(id,titulo){const t=String(titulo||id),k=String(id);if(t.toUpperCase()===k.toUpperCase())return k;return t.slice(0,k.length).toUpperCase()===k.toUpperCase()&&/^[\s·—:-]/.test(t.slice(k.length))?t.slice(k.length).replace(/^[\s·—:-]+/,'').trim()||k:t;}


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
