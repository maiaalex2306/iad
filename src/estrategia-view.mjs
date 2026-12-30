import {montarPosts} from './estrategia-posts-view.mjs';
import {montarLote,montarPreviaCsv} from './estrategia-lote-view.mjs';
import {openLinkedInQueue,metaOf,pageOf} from './linkedin-queue-db.mjs';
import {fichaMestreLote,classificacaoAtual} from './estrategia-lote-core.mjs';
import {clienteCopias} from './estrategia-lote-copia.mjs';
import {criarArquivosLocais} from './estrategia-arquivos-locais.mjs';
import {CANAIS_CRIACAO,roteiroCanal,fasesRoteiro,tituloCanal,acaoMaterialCanal,promptsRoteiro,campanhaOperacional,tituloCampanha,filtrosProspeccaoMLV,pendenciaCampanha} from './estrategia-roteiros.mjs';
import {MLV,CHALLENGER,TESE,COREOGRAFIA,ESTADOS,TIPOS,ACOES,normalizar,divisaoTexto,temValidacao,podeAcessar,urlPublica,calcularCNA,lerProcessamento,marcarProcessamento,listarCampanhas,trechosEstrategicos,subdividirTrechoEstrategico,CODIGO_LIMITE_SAIDA,CODIGO_COBERTURA,avaliarDocumento,planejarLeitura,registrarFaixaPendente,removerDocumentoAtivo,restaurarDocumentoAtivo,prepararConsolidacao,reconciliarDocumento,planejarConsolidacao,planejarConsolidacaoProgressiva,reconciliarConhecimento,auditoriaConhecimento,normalizarPortfolio,validarPortfolio,pesquisaPortfolio,registrarPesquisaPortfolio,prepararPrioridades,LIMITE_CAMPANHAS_SEGMENTO,METODOLOGIA_ACR,estadoEstrategico,contratoBloco,destinosAtualizacaoEstrategica,rotuloBlocoEstrategico,bloqueioAprovacaoBloco,montarRascunhoDocumental,LIMITE_FALHAS_SINTESE_SEGUIDAS,mesmoConteudoRevisao,reciboRevisaoConfere,falhaGravacaoAmbigua,falhaLocalEstrategia,erroDocumentoPendente,fontesBloco,reconciliarAvisosFontes,campanhasPlanejadas,promptsCampanha,incorporarTeseCampanha,normalizarCNA,resumoPipeline,recuperarEstrategiaAnterior,validarCampanha,textoCampanha,PAPEIS_DECISAO,validarPostEditorial,contextoProspeccao,expressaoProspeccao,expressoesProspeccao,referenciaFichaMestre,normalizarConsumoIA,auditoriaMaterialVigente,consolidarConsumoMateriais} from './estrategia-core.mjs';
const tabs=[['atas','Atas e conhecimento'],['mlv','MLV Canvas'],['challenger','Challenger Sales'],['visao','Visão estratégica'],['criacao','Central de criação'],['radar','Radar estratégico'],['analise','Prospecção e pipeline'],['historico','Histórico e aprovações']];
const ajudaAbas={atas:'Carregue, selecione e analise os documentos. A IA preserva as fontes e consolida o planejamento.',mlv:'Os 13 blocos descrevem mercado, dor, valor, aquisição e economia. Revise as conclusões.',challenger:'Os sete conceitos transformam a estratégia em argumentos e decisões. Consulte as teses por campanha.',visao:'Confira prioridades e lacunas. Aprovar torna a versão a referência oficial, sem disparar mensagens.',criacao:'Prepare as campanhas da estratégia aprovada. Os materiais ficam em rascunho.',radar:'Escolha temas públicos e consulte mudanças que afetam a estratégia.',analise:'Consulte oportunidades reais e recomendações. Ausência de dados não significa resultado zero.',historico:'Consulte versões aprovadas. Os checkpoints técnicos ficam no Log.'};
function ajuda(n,t,desc){n.dataset.ajudaTitulo=t;n.dataset.ajuda=desc;return n;}
const nomes={campanha:'Campanha completa',post:'Post',email:'E-mail',linkedin:'LinkedIn',whatsapp:'WhatsApp',consulta:'Consultor estratégico',reuniao:'Roteiro de reunião'};
const mime={pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',txt:'text/plain',md:'text/markdown',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',csv:'text/csv',vtt:'text/vtt',srt:'application/x-subrip'};
function e(tag,text='',cls=''){const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;}
function add(parent,...nodes){parent.append(...nodes.filter(Boolean));return parent;}
function btn(t,fn,cls='btn'){const b=e('button',t,cls);b.type='button';b.addEventListener('click',fn);const h=textoAjuda(t);return h?ajuda(b,t,h):b;}
function field(t,control){const l=e('label',t,'es-label');if(!control.hasAttribute('aria-label'))control.setAttribute('aria-label',t);l.append(control);const h=textoAjuda(t);return h?ajuda(l,t,h):l;}
function input(value,fn,placeholder=''){const n=e('input');n.type='text';n.value=value||'';n.placeholder=placeholder;n.addEventListener('input',()=>fn(n.value));return n;}
function area(value,fn,rows=4){const n=e('textarea');n.rows=rows;n.value=value||'';n.addEventListener('input',()=>fn(n.value));return n;}
function select(items,value,fn){const n=e('select');for(const [v,t] of items){const o=e('option',t);o.value=v;n.append(o);}n.value=value;n.addEventListener('change',()=>fn(n.value));return n;}
const helpCampos={'Título':'Nome curto que identifica o argumento comercial.','Oferta':'Produto ou serviço autorizado para a necessidade investigada.','Segmento':'Mercado ou perfil de empresa para a tese.','Persona':'Cargo, responsabilidade, interesse e critérios de decisão.','Mapa decisório / próximo compromisso':'Papéis, critérios de decisão e próximo passo a combinar; não presuma nomes ou autoridade.','Dono do problema':'Responsável pela operação ou resultado afetado.','Mobilizador':'Mobiliza envolvidos e apoia a mudança.','Validador técnico':'Avalia viabilidade, integração, segurança e requisitos.','Patrocinador':'Apoia a iniciativa e mobiliza recursos.','Decisor econômico':'Pessoa ou comitê com autoridade para aprovar investimento.','Influenciadores e bloqueadores':'Atores que influenciam, validam, condicionam ou podem impedir a decisão.','Validação':'A revisar: proposta não oficial. Aprovado: conferido. Aprovado com ajuste: revisto e aceito. Não aplicável: excluído do uso estratégico.','Operações/mês':'Ocorrências mensais do processo analisado.','Minutos evitáveis':'Tempo comprovadamente evitável por operação.','Custo/hora R$':'Custo completo de uma hora do recurso.','Conversão em economia %':'Percentual da capacidade liberada convertido em redução de caixa, de 0 a 100%.','Investimento R$':'Desembolso inicial do projeto.','Custo mensal R$':'Custos recorrentes adicionais.','ICP, personas e pesquisas':'ICP define contas elegíveis; personas definem papéis; booleanas localizam perfis e contas.','Objetivo e contexto':'Informe finalidade, conta, persona, estágio e interações relevantes. Não repita dados aprovados.','Validação do gestor':'Valide apenas conteúdo conferido; aprovar estratégia é decisão separada.','Informação necessária':'Lacuna real que exige dado ou decisão adicional.','Natureza':'Diferencie fato documentado, decisão, hipótese e pendência.','Conteúdo':'Síntese curta e pertinente, com fontes sob demanda.','Tipo de material':'Escolha a finalidade; prompts e regras variam por canal.','Temas públicos a monitorar':'Temas públicos associados ao negócio, nunca documentos privados.','Pesquisa pontual (termos públicos)':'Termos públicos para verificar notícias atuais.','Campanha':'Selecione a campanha oficial associada à tese.'};
Object.assign(helpCampos,{"Objetivo":"Resultado comercial específico que se deseja alcançar; declare a ação esperada.","Prioridade":"Ordem de execução fundamentada em aderência, impacto, capacidade e evidência.","ICP":"Critérios verificáveis para identificar contas com aderência à oferta; qualifique a conta antes do lead.","Exclusões":"Critérios que impedem a inclusão da conta na campanha.","Persona A":"Perfil prioritário, decisor ou patrocinador potencial; confirme sua responsabilidade real.","Persona B":"Validador ou influenciador relevante, conforme a campanha.","Persona C":"Apoio operacional ou técnico que contribui para o diagnóstico.","Decision Map":"Mapa de papéis, responsabilidades, bloqueios, critérios e próximo compromisso. Não presuma autoridade.","CNA":"Custo da não ação: impacto de manter o processo atual, com operandos e hipóteses separados.","Cadência":"Ordem de contatos e condições para avançar ou parar; resposta e recusa interrompem a sequência.","Indicadores":"Métricas e critérios de sucesso com unidade, fonte e período; não confunda metas e resultados.","Regras de comunicação":"Voz, formato, limites, marcas, consentimento e regras editoriais confirmadas da empresa.","Campo":"Campo da ferramenta de pesquisa ao qual a expressão se aplica.","Filtros":"Condições da busca que preservam o ICP; não alteram a expressão literal.","Tema":"Assunto específico da interação ou conteúdo.","Orientação":"Diretrizes para gerar conteúdo individualizado a partir dos dados disponíveis.","CTA":"Próxima ação apropriada à etapa, ao canal e à resposta do comprador.","Pendências":"Dados ou decisões que ainda precisam de confirmação.","O que falta confirmar":"Somente a informação que falta neste bloco. Uma hipótese comercial pode ser revisada e aprovada sem afirmar que seu resultado foi comprovado.","Texto da ata":"Cole a transcrição integral conferida. Mantenha decisões, fontes e contexto; não inclua credenciais.","Selecionar todos":"Seleciona todos os documentos desta página, sem enviar ou analisar automaticamente.","Validar conhecimento para a estratégia":"Marca o inventário completo para eventual aprovação; a validação isolada não publica a estratégia.","Ata analisada":"Selecione uma ata com leitura integral para fundamentar uma proposta.","Solicitar monitoramento periódico após aprovação":"O monitoramento é ativado somente ao aprovar a configuração; usa a chave da empresa.","Destino da proposta":"Escolha uma campanha existente ou proponha outra; nenhuma versão é substituída automaticamente.","Consultar campanha":"Escolha a campanha cujo briefing, teses e prompts serão exibidos.","Campanha identificada nos documentos validados":"Campanha explícita no inventário aprovado da empresa.","Campanha para materiais":"Escolha o contexto geral aprovado ou uma campanha específica.","Canal / material":"Define o canal para consultar seus prompts reutilizáveis.","Material da campanha":"Escolha a revisão do briefing; proposta e material aprovado são registros distintos.","Tese associada":"Vincule o cenário financeiro à tese pertinente, sem modificar a estratégia oficial.","Exportar log (TXT)":"Baixe eventos de execução, checkpoints, erros e revisões, sem chaves ou tokens.","Fechar":"Fecha esta janela sem alterar registros.","Log":"Consulte diagnósticos técnicos e exporte os registros disponíveis.","Conferir resultados":"Feche o acompanhamento e revise os resultados gravados, inclusive pendências.","Remover do rascunho":"Retira somente a tese do rascunho; versões históricas permanecem.","Atualizar prévia":"Recalcula a prévia dos prompts a partir dos campos editados, sem chamar a IA.","Propor campanha":"Cria um rascunho de campanha fundamentado na origem escolhida; não aprova nem envia.","Aplicar ao rascunho":"Transfere a recomendação como hipótese para revisão do gestor.","Levar tese à Biblioteca":"Importa a tese do briefing como rascunho sem substituir uma existente.","Copiar prompt":"Copia a instrução reutilizável, não uma mensagem enviada.","Copiar material":"Copia o briefing ou material exibido, sem disparar conteúdo.","Aprovar material editado":"Grava uma versão aprovada do material estruturado conferido; não envia mensagens.","Selecionar todos os conteúdos elegíveis":"Marca somente os conteúdos elegíveis já apresentados; confira antes de confirmar.","Cancelar":"Fecha a confirmação sem aprovar.","Confirmar aprovação":"Grava a nova estratégia oficial somente com as seleções conferidas.","Consultar texto":"Exibe a transcrição original para verificar evidências.","Baixar original":"Lista os arquivos originais privados vinculados ao documento.","Reanalisar documento":"Recomeça a análise desse documento por escolha explícita; pode consumir créditos.","Restaurar":"Reativa o documento retirado, mantendo histórico, inventário e checkpoints disponíveis.","Fechar consulta":"Fecha a leitura do documento; não altera a fonte.","Tentar salvar":"Tenta persistir o rascunho local; não aprova a estratégia.","Aprovar estratégia":"Abre revisão seletiva da estratégia; a confirmação grava a versão oficial.","Atualizar conteúdo estratégico":"Revisa apenas os blocos que precisam de conteúdo novo, usando o conhecimento já analisado. Utiliza a IA da empresa somente quando necessário.","Carregar documentos":"Carrega arquivos e texto para a empresa; a análise é uma ação separada.","Remover":"Retira o documento da lista ativa; o original e o histórico são preservados.","Página anterior":"Consulta a página anterior da lista de documentos.","Mais documentos":"Consulta a página seguinte da lista de documentos.","Registrar documento":"Persiste a transcrição como documento privado; não dispara análise.","Descartar":"Descarta somente a importação local ainda não registrada.","Registrar documentos pendentes":"Persiste os arquivos corrigidos da fila de importação.","Propor tese com IA":"Reutiliza briefing existente ou gera proposta; nenhuma tese é aprovada automaticamente.","Nova tese":"Cria tese manual em rascunho, com nove etapas e seis movimentos.","Vincular cenário à tese":"Grava os seis parâmetros informados em um cenário associado à tese; exige revisão.","Pesquisar notícias agora":"Pesquisa temas públicos na fonte de IA da empresa, com URL e data verificáveis.","Consultar indicadores":"Consulta agregados do CRM; não chama IA.","Analisar e recomendar com IA":"Interpreta indicadores registrados e propõe ações, distinguindo fatos e hipóteses.","Gerar campanha":"Gera briefing de uma campanha a partir da estratégia aprovada.","Gerar todas as campanhas":"Gera campanhas aprovadas ainda não materializadas, preservando resultados anteriores.","Gerar com IA":"Gera material da finalidade selecionada com o contexto oficial, sem envio automático.","Abrir para comparar":"Consulta a revisão histórica sem alterar o rascunho vigente.","Atualizar histórico":"Atualiza a lista de revisões disponíveis.","Mais revisões":"Consulta outra página de revisões.","Recuperar como novo rascunho":"Recupera direcionamentos anteriores em nova revisão; preserva fontes atuais e estratégia oficial.","Fechar comparação":"Fecha a comparação sem alterar a estratégia.","Mais registros de ações":"Consulta outra página de materiais, notícias ou recomendações."});
Object.assign(helpCampos,{"Limpar assunto":"Limpa apenas o termo da pesquisa, sem apagar notícias salvas.","Configurar IA da empresa":"Abra Configuração e informe a chave própria da empresa.","Usar assunto da pesquisa":"Copia o termo da pesquisa pontual para o monitoramento.","Salvar e revisar monitoramento":"Salva a configuração em rascunho e abre a aprovação da estratégia.","Pesquisar este assunto":"Preenche o campo de pesquisa com o nome da campanha; confira o termo antes de pesquisar.","Usar esta reportagem":"Abre a escolha do material e a confirmação da fonte.","Criar rascunho com IA":"Gera somente o material escolhido, usando a reportagem salva e as regras da empresa.","Fechar e revisar":"Fecha o acompanhamento sem descartar resultados salvos.","Conferir resultado":"Fecha o acompanhamento e permite revisar o rascunho.","Voltar à revisão das mensagens":"Abre a etapa de auditoria para liberar os contatos aptos."});
Object.assign(helpCampos,{'Consolidar consumo registrado':'Consulta registros da própria empresa, sem chamar IA; não é extrato financeiro.','Auditar e corrigir material':'Audita o texto atual e salva correções verificáveis em novo rascunho, sem enviar.','Consultar fichas deste briefing':'Recupera fichas locais do mesmo briefing, sem IA.','Consultar fichas compartilhadas':'Lista cópias autorizadas da empresa e do briefing.','Consultar fichas da cópia selecionada':'Verifica e consulta a versão compartilhada escolhida, sem modificar o lote local.','Cópia compartilhada de fichas':'Escolha a versão autorizada para consultar as fichas.'});
function textoAjuda(t){
 if(helpCampos[t])return helpCampos[t];
 const aba=tabs.find(a=>a[1]===t);if(aba)return ajudaAbas[aba[0]];
 if(t.startsWith('Analisar selecionados com IA'))return 'Analisa os documentos selecionados com a API da própria empresa, reaproveitando checkpoints e consolidando os resultados.';
 if(t.startsWith('Conhecimento: '))return 'Selecione apenas o inventário documental cuja cobertura e conteúdo foram conferidos.';
 if(t.startsWith('Tese: '))return 'Selecione a tese revisada para integrar a versão oficial; confirme papéis e evidências.';
 if(t.startsWith('Copiar '))return 'Copia a expressão de pesquisa literal, sem executar a busca.';
 if(t.startsWith('Baixar '))return 'Baixa o arquivo privado vinculado ao documento, mediante acesso autorizado.';
 for(const grupo of ['mlv','challenger'])for(const b of Object.values(METODOLOGIA_ACR[grupo].blocos))if(b.nome===t)return b.interpretacao;
 const etapa=TESE.indexOf(t);if(etapa>=0)return METODOLOGIA_ACR.challenger.tese[etapa].interpretacao;
 const movimento=COREOGRAFIA.indexOf(t);if(movimento>=0)return METODOLOGIA_ACR.challenger.coreografia[movimento].interpretacao;
 return '';
}
const campo=(t,control)=>ajuda(field(t,control),t,textoAjuda(t)||'Informe o dado específico deste campo no briefing; preserve as fontes e explicite lacunas.');
const status={P:'A revisar',A:'Aprovado',AJ:'Aprovado com ajuste',N:'Não aplicável'};
const tipo={fato:'Fato registrado',decisao:'Decisão registrada',hipotese:'Hipótese',pendencia:'Pendente'};
function card(t,desc){const c=e('section','','es-card');if(t)c.append(e('h3',t));if(desc)c.append(e('p',desc,'small muted'));return c;}
function dataBR(v){return v?new Date(v).toLocaleString('pt-BR'):'';}
async function sha(buffer){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',buffer))].map(v=>v.toString(16).padStart(2,'0')).join('');}
// Sonda de disponibilidade da UI, nunca autorização. O servidor resolve e
// valida a credencial própria a cada pedido. Cache positivo breve, somente na
// instância do painel, sem segredo, e compartilhamento de sondas concorrentes.
export function criarSondaIAEstrategia(ler,validar=()=>{},agora=()=>Date.now(),ttl=30000){
 let cache=null,pendente=null,geracao=0;
 const invalidar=()=>{cache=null;pendente=null;geracao++;};
 const consultar=async()=>{
  validar();if(cache&&agora()<cache.ate)return cache.valor;
  if(pendente)return pendente;
  const g=geracao;
  const p=Promise.resolve().then(()=>{validar();return ler();}).then(c=>{
   validar();if(g!==geracao)throw Error('Sonda de IA invalidada.');
   const valor={modo:c?.modo,tem_segredo:c?.tem_segredo===true,provedor:c?.provedor};
   if(valor.modo==='byok'&&valor.tem_segredo)cache={valor,ate:agora()+ttl};
   return valor;
  }).finally(()=>{if(pendente===p)pendente=null;});
  pendente=p;return p;
 };
 return {consultar,invalidar};
}
export async function mountEstrategia({root,nuvem,usuario,valido,lerDocumentos,registrarAtividade=()=>{}}){
 if(!valido()||!podeAcessar(usuario,nuvem.sessao()))return;
 const perfil=await nuvem.meuPerfil();if(!valido())return;
 if(!perfil||perfil.papel!=='gestor'||perfil.ativo!==true||perfil.tenant_id!==usuario.tenantId){root.textContent='Acesso restrito ao gestor ativo da empresa.';return;}
 if(!document.getElementById('iad-estrategia-css')){const link=e('link');link.id='iad-estrategia-css';link.rel='stylesheet';link.href=new URL('assets/estrategia.css',document.baseURI).href;document.head.append(link);}
 const state={tab:'atas',working:normalizar(null),latest:null,oficial:null,docs:[],history:[],actions:[],dirty:false,busy:false,message:'',docId:null,ataTitulo:'',ataTexto:'',file:null,termos:'',objetivo:'',tipoAcao:'campanha',campanhaAlvo:'',monitor:[],docOffset:0,actOffset:0,historyOffset:0,baseRevision:0,actionEdits:{},actionStructuredEdits:{},radarAlvos:{},ataCampanhaAlvo:'',materialSelecionado:'',cna:{},cnaAlvo:'',iaAtiva:false,imports:[],selectedDocs:new Set(),progress:null,logs:[]};
 const logKey='iad:estrategia:log:'+usuario.tenantId+':'+usuario.id;
 try{const l=JSON.parse(sessionStorage.getItem(logKey)||'[]');if(Array.isArray(l))state.logs=l.slice(-500);}catch{}
 const q=(t,p={})=>nuvem.estrategiaDados('listar',{tabela:t,...p});
 const insert=(t,dados,recibo=false)=>nuvem.estrategiaDados('inserir',{tabela:t,dados,...(recibo?{recibo:true}:{})});
 const check=()=>{if(!valido())throw Error('Sessão ou tela alterada.');};
 const sondaIA=criarSondaIAEstrategia(()=>nuvem.estrategiaStatusIA(),check);
 const atualizarIA=async()=>{try{const c=await sondaIA.consultar();check();state.iaAtiva=c?.modo==='byok'&&c?.tem_segredo===true;state.iaProvedor=state.iaAtiva?c?.provedor:'';}catch{state.iaAtiva=false;state.iaProvedor='';}};
 const ia=async p=>{await atualizarIA();check();if(!state.iaAtiva)throw Error('Cadastre a chave de IA própria da empresa em Configuração → IA por empresa. Seus documentos e rascunhos continuam disponíveis.');try{const resposta=await nuvem.estrategiaIA(p);check();registrarAtividade();return resposta;}catch(err){sondaIA.invalidar();if(err?.status===401||err?.status===403){state.iaAtiva=false;state.iaProvedor='';}throw err;}};
 let autosaveTimer=null;
 const mark=()=>{state.dirty=true;const n=root.querySelector('[data-es-dirty]');if(n)n.textContent='Alterações a salvar';agendarSalvar();};
 function agendarSalvar(){
  clearTimeout(autosaveTimer);
  autosaveTimer=setTimeout(()=>{if(!valido()||!state.dirty||state.busy||root.querySelector('dialog[open]'))return;const el=document.activeElement;if(root.contains(el)&&el.matches('textarea,input:not([type=checkbox]),select')){agendarSalvar();return;}run(()=>save('rascunho'));},900);
 }
 root.addEventListener('focusout',()=>{if(state.dirty&&!state.busy)agendarSalvar();});
 async function mudarAba(id){if(state.dirty)await save('rascunho');state.tab=id;state.message='';}

 async function load(reset=true){
 const [docs,last,approved,history,actions,monitor]=await Promise.all([
 q('documentos',{select:'id,titulo,criado_em,hash_texto',order:'criado_em.desc',limit:100,offset:state.docOffset}),
 q('revisoes',{order:'revisao.desc',limit:1}),
 q('revisoes',{estado:'aprovado',order:'revisao.desc',limit:1}),
 q('revisoes',{select:'revisao,revisao_base,estado,documento_id,criado_em,criado_por',order:'revisao.desc',limit:100,offset:state.historyOffset}),
 q('acoes',{order:'criado_em.desc',limit:50,offset:state.actOffset,sem_editorial:true}),q('monitor',{order:'criado_em.desc',limit:20})]);
 check();state.docs=docs;state.latest=last[0]||null;state.oficial=approved[0]||null;state.history=history;state.actions=actions;state.monitor=monitor;
 if(reset){state.working=normalizar(state.latest?.conteudo);state.baseRevision=state.latest?.revisao||0;state.docId=state.latest?.documento_id||null;state.termos=state.oficial?.conteudo?.radar?.termos||'';state.dirty=false;}
 state.removidos=state.docs.filter(d=>state.working.documentos_removidos.includes(d.id));state.docs=state.docs.filter(d=>!state.working.documentos_removidos.includes(d.id));for(const id of state.working.documentos_removidos)state.selectedDocs.delete(id);
 }
 function log(evento,detalhe='',extra={}){
 const registro={hora:new Date().toISOString(),evento:String(evento),detalhe:String(detalhe),...extra};
 // Não registrar documentos integrais, cabeçalhos HTTP, chaves ou tokens.
 const ultimo=state.logs.at(-1);if(ultimo&&ultimo.evento===registro.evento&&ultimo.detalhe===registro.detalhe&&ultimo.documento===registro.documento&&ultimo.inicio===registro.inicio&&ultimo.fim===registro.fim)return;
 state.logs.push(registro);state.logs=state.logs.slice(-500);try{sessionStorage.setItem(logKey,JSON.stringify(state.logs));}catch{}
 }
 function textoLog(){
 const linhas=['IaD CRM — Log de Estratégia Comercial','Empresa: '+(perfil.tenants?.nome||'autorizada'),'Versão: '+(globalThis.IADVersao?.numero||'não informada'),'Exportado: '+new Date().toISOString(),'Revisão gravada: '+state.baseRevision,'Rascunho: '+(state.dirty?'alterações não gravadas':'sincronizado'),'','EVENTOS DA SESSÃO (até 500; não inclui logs internos do provedor)'];
 for(const a of state.logs)linhas.push([a.hora,a.evento,a.documento||'',a.inicio!=null?'faixa '+a.inicio+'–'+a.fim:'',a.revisao!=null?'revisão '+a.revisao:'',a.codigo?'código '+a.codigo:'',a.status?'HTTP '+a.status:'',a.detalhe].filter(Boolean).join(' | '));
 linhas.push('','ESTADO DOCUMENTAL DO RASCUNHO');
 for(const [id,k] of Object.entries(state.working.conhecimento)){const proc=state.working.processamento.documentos[id];linhas.push(k.titulo+' | '+k.tipo+' | '+k.itens.length+' informações | '+(state.working.documentos_removidos.includes(id)?'retirado da lista ativa':'ativo'));linhas.push('Finalidade identificada: '+k.finalidade);if(proc){const a=avaliarDocumento(state.working,id,proc.total);linhas.push('Examinados: '+a.examinados+'/'+proc.total+' | Confirmados: '+a.confirmados+' | Completo: '+a.ok);for(const p of a.pendencias)linhas.push('Pendência: '+p);}linhas.push('');}
 linhas.push('REVISÕES DISPONÍVEIS (página carregada)');for(const h of state.history)linhas.push('Revisão '+h.revisao+' | '+h.estado+' | '+h.criado_em+' | Documento '+(h.documento_id||'—'));
 return linhas.join('\n');
 }
 let arquivosAtivos=null;
 function abrirLog(){
 const existente=root.querySelector('[data-es-log]');if(existente){existente.close();existente.remove();}
 const d=e('dialog','','es-progress');d.dataset.esLog='1';d.setAttribute('aria-label','Log da estratégia comercial');
 const conteudo=e('pre',textoLog());conteudo.style.whiteSpace='pre-wrap';conteudo.style.overflowWrap='anywhere';conteudo.style.maxHeight='55vh';conteudo.style.overflow='auto';conteudo.tabIndex=0;
 const fechar=()=>{d.close();d.remove();};
 d.addEventListener('cancel',ev=>{ev.preventDefault();fechar();});
 add(d,e('h3','Log'),e('p','Eventos desta sessão, checkpoints, pendências e histórico de revisões.','small muted'),conteudo,add(e('div','','es-row'),btn('Exportar log (TXT)',async()=>{const nome='IaD_Estrategia_Log_'+new Date().toISOString().replace(/[:.]/g,'-')+'.txt',blob=new Blob([textoLog()],{type:'text/plain;charset=utf-8'});if(arquivosAtivos&&(await arquivosAtivos.salvar(8,nome,blob)).ok){conteudo.textContent=textoLog();return;}if(!valido())return;const url=URL.createObjectURL(blob);const a=e('a');a.href=url;a.download=nome;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}),btn('Fechar',fechar,'btn ghost')));root.append(d);d.showModal();
 }
 function show(msg){log('Estado',msg);state.message=msg;const n=root.querySelector('[data-es-status]');if(n)n.textContent=msg;}
 async function run(fn){if(state.busy||!valido())return;state.busy=true;root.querySelectorAll('button,input,textarea,select').forEach(n=>{n.disabled=true;});try{await fn();check();}
 catch(err){if(valido()){log('Erro',err?.message||'Falha na operação.',{codigo:err?.code||'',status:err?.status||null});state.message=state.dirty?'Gravação pendente: '+(err?.message||'Falha na operação.')+' Use Tentar salvar, sem reanalisar.':'Operação com pendências. Consulte o Log.';}}
 finally{state.busy=false;if(valido())render();}}
 async function save(estado,checkpoint=false){
 clearTimeout(autosaveTimer);log('Gravação iniciada',estado,{revisao:state.baseRevision+1});
 if(estado==='aprovado'&&!temValidacao(state.working))throw Error('Valide pelo menos um bloco antes de aprovar a versão.');
 if(estado==='aprovado'){const p=validarPortfolio(state.working,true);if(!p.ok)throw Error(p.erros.join(' '));}
 const r=state.baseRevision+1,pedido={revisao:r,revisao_base:state.baseRevision||null,documento_id:state.docId,estado,conteudo:normalizar(state.working)};
 let row;
 try{
  const rows=await insert('revisoes',pedido,true);check();row=rows?.[0];
  if(!reciboRevisaoConfere(row,pedido,usuario.id)){const err=Error('Não houve confirmação de gravação.');err.code='57014';throw err;}
 }catch(err){
  check();
  if(!falhaGravacaoAmbigua(err))throw err;
  // Não refazer POST nem IA cegamente: verificar a revisão e o conteúdo exatos.
  let existente;try{const rows=await q('revisoes',{revisao:r,limit:1});check();existente=rows?.[0];}catch(erroConsulta){check();log('Confirmação de gravação indisponível',erroConsulta.message||'Consulta falhou.');throw err;}
  if(existente&&reciboRevisaoConfere(existente,pedido,usuario.id)&&mesmoConteudoRevisao(existente.conteudo,pedido.conteudo)){
   row=existente;log('Gravação reconciliada','Revisão existente com conteúdo idêntico; nenhuma nova solicitação de IA.',{revisao:r});
  }else if(existente||err.status===409||err.code==='23505')throw Error('Outro gestor criou uma revisão ou o conteúdo diverge. Seu rascunho foi preservado nesta tela; compare antes de reaplicar.');
  else throw err;
 }
 state.baseRevision=Number(row.revisao);state.latest={...row,conteudo:pedido.conteudo};state.working=normalizar(pedido.conteudo);state.dirty=false;if(estado==='aprovado')state.oficial=state.latest;registrarAtividade();
 // O POST já retorna a revisão persistida. Durante a extração/consolidação,
 // não repetir as seis consultas (incluindo a revisão integral e a oficial)
 // para cada trecho. Manter histórico de metadados e o rascunho confirmado.
 if(checkpoint&&estado==='rascunho'){
  const {conteudo,...meta}=state.latest;
  if(state.historyOffset===0)state.history=[meta,...state.history.filter(x=>Number(x.revisao)!==Number(meta.revisao))].slice(0,100);
 }else await load(false);
 log('Revisão gravada',estado,{revisao:state.baseRevision});show(estado==='aprovado'?'Versão oficial aprovada e gravada.':'Alterações salvas.');
 }
 function validarArquivo(file){
 const ext=file.name.split('.').pop().toLowerCase();if(!mime[ext]||file.size>20971520||!file.size)throw Error('Arquivo não suportado, vazio ou maior que 20 MB.');return ext;
 }
 async function registrarDocumento({texto,titulo,file}){
 texto=texto.trim();titulo=titulo.trim();
 if(!titulo||!texto)throw Error('Informe o título e o texto da ata.');
 if(new TextEncoder().encode(texto).length>2000000)throw Error('Texto excede 2 MB.');
 if(texto.endsWith('[…cortado…]'))throw Error('O leitor atingiu o limite. Confira e complete o texto antes de registrar.');
 const ext=file?validarArquivo(file):null;
 const hash=await sha(new TextEncoder().encode(texto));let docs=await q('documentos',{hash_texto:hash,limit:1});
 if(!docs.length){try{docs=await insert('documentos',{titulo,texto});}catch(err){if(err.status!==409&&err.code!=='23505')throw err;docs=await q('documentos',{hash_texto:hash,limit:1});}}
 check();const doc=docs[0];if(!doc?.id)throw Error('Ata não confirmada pelo servidor.');if(file){
 const caminho=usuario.tenantId+'/'+await sha(await file.arrayBuffer())+'.'+ext;
 const anexos=await q('anexos',{documento_id:doc.id,limit:100});
 if(!anexos.some(a=>a.caminho===caminho)){
 try{await nuvem.estrategiaArquivo(caminho,file,mime[ext]);check();await insert('anexos',{documento_id:doc.id,caminho,nome:file.name.slice(0,300),tamanho:file.size});}
 catch(err){if(err.status!==409&&err.code!=='23505')throw Error('Texto registrado. Original ainda não confirmado; mantenha o arquivo e tente registrar novamente. '+err.message);
 const confirmados=await q('anexos',{documento_id:doc.id,limit:100});if(!confirmados.some(a=>a.caminho===caminho))throw Error('Original ainda não confirmado. Tente registrar novamente.');}
 }
 }
 if(state.working.documentos_removidos.includes(doc.id)){state.working=restaurarDocumentoAtivo(state.working,doc.id);mark();await save('rascunho');log('Documento restaurado',doc.titulo);}
 return doc;
 }
 async function removerDocumento(d){
 if(!globalThis.confirm('Retirar "'+d.titulo+'" da lista ativa? O original e o histórico serão preservados. Os blocos vinculados serão marcados para revisão; a versão oficial anterior não será alterada. Para restaurar, registre novamente o mesmo texto.'))return;
 if(state.dirty)await save('rascunho');else await load(true);
 state.working=removerDocumentoAtivo(state.working,d.id);state.selectedDocs.delete(d.id);if(state.docId===d.id)state.docId=null;state.arquivos=[];mark();await save('rascunho');log('Documento retirado da lista ativa',d.titulo);show('Documento removido da lista ativa.');
 }
 async function gravarAta(){
 const doc=await registrarDocumento({texto:state.ataTexto,titulo:state.ataTitulo,file:state.file});state.selectedDocs.clear();state.selectedDocs.add(doc.id);
 state.ataTitulo='';state.ataTexto='';state.file=null;state.docOffset=0;await load(false);show('Documento carregado.');
 }
 async function selecionarArquivos(files){
 // Selecionar arquivos registra os originais e seleciona o lote.
 // A análise permanece uma ação explícita do gestor.
 state.selectedDocs.clear();
 const leitor=await lerDocumentos();check();let ok=0;
 for(const file of files){
  const a={file,titulo:file.name,texto:'',erro:''};
  try{validarArquivo(file);a.texto=await leitor.ler(file);check();
   if(!a.texto||a.texto.endsWith('[…cortado…]')){a.texto='';throw Error('Texto não extraído integralmente.');}
   const doc=await registrarDocumento(a);check();state.selectedDocs.add(doc.id);ok++;log('Documento carregado',a.titulo);
   state.imports=state.imports.filter(x=>!(x.file.name===file.name&&x.file.size===file.size&&x.file.lastModified===file.lastModified));
  }catch(err){check();a.erro=err.message||'Falha ao carregar.';state.imports=state.imports.filter(x=>!(x.file.name===file.name&&x.file.size===file.size&&x.file.lastModified===file.lastModified));state.imports.push(a);log('Falha na importação',a.erro,{documento:a.titulo});}
 }
 state.docOffset=0;await load(false);show(ok+' documento(s) carregado(s).'+(state.imports.length?' Consulte o Log.':''));
 }
 async function gravarLote(){
 let ok=0;const falhas=[];
 for(const a of state.imports){check();try{const doc=await registrarDocumento(a);check();state.selectedDocs.add(doc.id);ok++;log('Documento carregado',a.titulo);}
 catch(err){check();a.erro=err.message||'Falha ao registrar.';falhas.push(a);log('Falha na importação',a.erro,{documento:a.titulo});}}
 state.imports=falhas;state.docOffset=0;await load(false);show(ok+' documento(s) carregado(s).'+(falhas.length?' Consulte o Log.':''));
 }
 function desenharProgresso(){
 if(!valido()||!state.progress)return;const p=state.progress;
 let dialog=root.querySelector('[data-es-progress]');
 if(!dialog){dialog=e('dialog','','es-progress');dialog.dataset.esProgress='1';dialog.setAttribute('aria-labelledby','es-progress-title');dialog.addEventListener('cancel',ev=>{ev.preventDefault();if(!state.progress?.running){state.progress=null;dialog.close();dialog.remove();}});root.append(dialog);}
 const h=e('h3',p.running?'Análise estratégica com IA':p.erros.length?'Análise finalizada com pendências':'Análise concluída');h.id='es-progress-title';
 const total=e('p',p.somenteSintese?(p.sinteseFeitas||0)+' de '+(p.sinteseTotal||0)+' etapas de síntese confirmadas':p.ok+' de '+p.total+' documentos concluídos','small muted');
 const bar=e('progress');bar.max=1;if(!p.running)bar.value=p.erros.length?0:1;bar.setAttribute('aria-label','Progresso global da análise e consolidação; indeterminado durante execução');
 const etapa=e('p',p.running?(p.etapa||'Analisando…'):p.erros.length?(state.dirty?'Gravação não confirmada. Preserve esta tela e tente salvar sem reanalisar.':p.erros.at(-1)||'Consulte o Log.'):'','es-progress-stage');etapa.setAttribute('role','status');
 const atual=e('p',p.somenteSintese?'Reutilizando conhecimento extraído; sem reler os documentos.':p.titulo?'Documento: '+p.titulo:'Preparando documentos…','small muted');
 const tempo=e('p','Tempo decorrido: '+Math.floor(((p.fim||Date.now())-p.inicio)/1000)+' s','small muted');tempo.dataset.esTempo='1';
 const partes=e('progress');partes.max=Math.max(1,p.caracteres);partes.value=p.gravados;partes.setAttribute('aria-label','Caracteres com checkpoint confirmado do documento atual');
 dialog.replaceChildren(h,total,bar,atual,etapa);const etapas=e('ul');for(const [nome,situacao] of [['Preparação e seleção',p.phase==='preparacao'?'Em processamento':'Concluída'],['Leitura, extração e checkpoints',p.finalizados===p.total?(p.ok===p.total?'Concluída':'Com pendências'):p.phase==='leitura'?'Em processamento':p.running?'Aguardando':'Não concluída'],['Síntese MLV e Challenger',p.sinteseOK?'Concluída':p.phase==='consolidacao'&&p.running?'Em processamento':!p.running&&p.sinteseIniciada?'Com pendências':p.running?'Aguardando':'Não executada'],['Gravação e disponibilização',!p.running?(state.dirty?'Não confirmada':p.erros.length?'Parcial, conforme checkpoints':'Concluída'):'Aguardando conclusão']])etapas.append(e('li',nome+' — '+situacao));dialog.append(etapas);
 if(p.running&&p.caracteres&&p.phase==='leitura'){dialog.append(e('p','Documento atual: '+Math.floor(100*p.gravados/p.caracteres)+'% confirmado','small muted'),partes);}
 if(p.phase==='consolidacao'&&p.sinteseTotal){const s=e('progress');s.max=p.sinteseTotal;s.value=p.sinteseFeitas||0;s.setAttribute('aria-label','Etapas de síntese efetivamente gravadas');dialog.append(e('p',(p.sinteseFeitas||0)+' de '+p.sinteseTotal+' etapas confirmadas','small muted'),s);}
 dialog.append(tempo);
 
 if(!p.running){
 const gravado=p.resumoGravado||(p.resumoGravado=normalizar(state.latest?.conteudo)),ativo=Object.entries(gravado.conhecimento).filter(([id])=>!gravado.documentos_removidos.includes(id));const itens=ativo.flatMap(([,d])=>d.itens);const totalCategoria=c=>new Set(itens.filter(i=>i.categoria===c&&i.codigo).map(i=>i.codigo.toUpperCase())).size;const resumo=card('Resultados gravados no rascunho');resumo.append(e('p','Sínteses gravadas — MLV: '+Object.values(gravado.mlv).filter(b=>b.sintese&&estadoEstrategico(b)!=='Atualização necessária').length+'/13 · Challenger: '+Object.values(gravado.challenger).filter(b=>b.sintese&&estadoEstrategico(b)!=='Atualização necessária').length+'/7'),e('p','Campanhas identificadas: '+campanhasPlanejadas(gravado).length+' · Teses: '+gravado.teses.length+' · Registros de ICP: '+itens.filter(i=>i.categoria==='icp').length+' · Registros de personas: '+itens.filter(i=>i.categoria==='persona').length),e('p','Pesquisas: '+totalCategoria('pesquisa')+' · Diretrizes de mensagens: '+totalCategoria('mensagem')+' · Temas de posts: '+totalCategoria('post')),e('p','Conteúdo disponível para revisão; não representa aprovação ou campanhas operacionais geradas.','small muted'));dialog.append(resumo);

 dialog.append(add(e('div','','es-row'),btn('Log',abrirLog,'btn ghost'),btn('Conferir resultados',()=>{state.progress=null;dialog.close();dialog.remove();})));
 }
 if(p.running){
  const pausa=btn(p.stopRequested?'Pausa solicitada':'Pausar após o trecho atual',()=>{p.stopRequested=true;log('Pausa solicitada','Nenhuma nova chamada de IA será iniciada após a gravação do trecho em curso.');desenharProgresso();},'btn ghost');
  pausa.disabled=!!p.stopRequested;dialog.append(pausa,e('p',p.stopRequested?'A solicitação já enviada pode consumir créditos; o resultado será preservado antes da pausa.':'A pausa preserva os checkpoints e impede novas solicitações após a atual.','small muted'));
 }
 if(!dialog.open)dialog.showModal();
 }
 function progresso(patch){if(state.progress){Object.assign(state.progress,patch);desenharProgresso();}}
 async function reconciliarLocal(id,texto,titulo){
 const r=reconciliarDocumento(state.working,id,texto);
 if(!r.eventos.length)return;
 state.working=r.conteudo;state.docId=id;mark();await save('rascunho',true);
 for(const ev of r.eventos)log('Reconciliação documental',ev.detalhe,{documento:titulo,codigo:ev.codigo,inicio:ev.inicio,fim:ev.fim,revisao:state.baseRevision});
 }
 async function analisarAta(id,reprocessar=false){
 if(state.dirty)throw Error('Gravação anterior não confirmada. O rascunho local foi preservado.');
 if(state.working.documentos_removidos.includes(id))throw Error('Documento retirado da lista ativa.');
 progresso({etapa:'Consultando texto registrado…',gravados:0,caracteres:0});
 const docs=await q('documentos',{id,select:'id,texto,titulo',limit:1});check();if(!docs[0])throw Error('Ata indisponível.');
 const texto=docs[0].texto;
 state.working=normalizar(state.latest?.conteudo);state.baseRevision=state.latest?.revisao||0;state.docId=id;
 if(!reprocessar)await reconciliarLocal(id,texto,docs[0].titulo);
 const proc=lerProcessamento(state.working.processamento,id,texto.length);
 if(proc.completo&&!reprocessar&&avaliarDocumento(state.working,id,texto.length).ok){log('Documento já concluído','Nenhuma chamada de IA necessária.',{documento:docs[0].titulo});progresso({titulo:docs[0].titulo,etapa:'Documento já analisado.',gravados:texto.length,caracteres:texto.length});return;}
 const partes=planejarLeitura(state.working,id,texto,reprocessar);
 let avaliacao=avaliarDocumento(state.working,id,texto.length);
 progresso({titulo:docs[0].titulo,gravados:avaliacao.confirmados,caracteres:texto.length});
 if(!partes.length&&!avaliacao.ok)throw erroDocumentoPendente('O texto já foi examinado; revise as pendências de consolidação. '+avaliacao.pendencias.join(' | '));
 for(let i=0;i<partes.length;i++){
  check();if(state.progress?.stopRequested)throw Error('Análise pausada. Checkpoints confirmados preservados.');const parte=partes[i],etapa='Analisando trecho '+(i+1)+' de '+partes.length+'…';log('Extração iniciada',etapa,{documento:docs[0].titulo,...parte});progresso({etapa});
  let r;
  try{r=await ia({acao:'construir',documento_id:id,...parte,base:state.working});check();}
  catch(err){check();log('Falha de extração',err.message||'Falha na IA.',{documento:docs[0].titulo,...parte,codigo:err.code||'',status:err.status||null});if(![CODIGO_LIMITE_SAIDA,CODIGO_COBERTURA].includes(err.code))throw err;
   const menores=subdividirTrechoEstrategico(texto,parte);
   if(menores.length){partes.splice(i,1,...menores);i--;progresso({etapa:'Resposta não confirmada. Dividindo trecho automaticamente…'});continue;}
   // Falha localizada no mínimo: persistir a pendência e avançar.
   r={conteudo:registrarFaixaPendente(state.working,id,docs[0].titulo,texto,parte,err.code+': '+err.message),inicio:parte.inicio,fim:parte.fim};
  }
  if(!r?.conteudo)throw Error(r?.erro||'Resposta da IA incompleta.');
  if((r.inicio!=null&&r.inicio!==parte.inicio)||(r.fim!=null&&r.fim!==parte.fim))throw Error('A IA retornou uma faixa diferente da solicitada. Checkpoint preservado.');
  if(r.provedor||r.modelo)log('Resposta da IA',String(r.provedor||'')+' · '+String(r.modelo||''),{documento:docs[0].titulo,...parte});
 if(r.consumo?.length)log('Consumo de IA informado pelo provedor',r.consumo.map(x=>x.modelo+': '+(x.entrada??'indisponível')+' entrada / '+(x.saida??'indisponível')+' saída').join('; '),{documento:docs[0].titulo,...parte});
  if(Array.isArray(r.diagnosticos))for(const d of r.diagnosticos)log(d.pendente?'Pendência de validação':'Normalização aplicada',String(d.campo||'')+' · unidades '+(Array.isArray(d.unidades)?d.unidades.join(', '):''),{documento:docs[0].titulo,...parte,codigo:String(d.codigo||'')});
  state.working=normalizar(r.conteudo);avaliacao=avaliarDocumento(state.working,id,texto.length);
  state.working.processamento=marcarProcessamento(state.working.processamento,id,avaliacao.caracteres,texto.length,avaliacao.ok);
  state.docId=id;mark();progresso({etapa:'Gravando trecho '+(i+1)+' de '+partes.length+'…'});await save('rascunho',true);
  log('Checkpoint confirmado',avaliacao.confirmados+'/'+texto.length+' caracteres confirmados; '+avaliacao.examinados+' examinados.',{documento:docs[0].titulo,...parte,revisao:state.baseRevision});
  progresso({gravados:avaliacao.confirmados,etapa:avaliacao.confirmados<avaliacao.examinados?'Trecho gravado. Pendências isoladas.':'Trecho gravado.'});
 }
 await reconciliarLocal(id,texto,docs[0].titulo);avaliacao=avaliarDocumento(state.working,id,texto.length);
 if(!avaliacao.ok)throw erroDocumentoPendente('Leitura examinada: '+avaliacao.examinados+' / '+texto.length+' caracteres; confirmados: '+avaliacao.confirmados+'. Pendências: '+avaliacao.pendencias.join(' | '));
 }
 async function analisarLote(ids,reprocessar=false){
 // Gravar alterações deliberadas antes da análise, sem aprová-las; em
 // conflito, preservar a edição local e não consumir créditos de IA.
 if(state.dirty){log('Sincronização','Gravação automática do rascunho antes da análise.');await save('rascunho');}else await load(true);
 const unicos=[...new Set(ids)].filter(id=>!state.working.documentos_removidos.includes(id));if(!unicos.length)throw Error('Selecione pelo menos um documento ativo.');
 const p={running:true,phase:'preparacao',sinteseIniciada:false,sinteseOK:false,total:unicos.length,finalizados:0,ok:0,erros:[],titulo:'',etapa:'Preparando análise…',caracteres:0,gravados:0,inicio:Date.now()};
 state.progress=p;desenharProgresso();
 const timer=setInterval(()=>{if(!valido())return;const n=root.querySelector('[data-es-tempo]');if(n)n.textContent='Tempo decorrido: '+Math.floor((Date.now()-p.inicio)/1000)+' s';},1000);
 try{
 for(const id of unicos){
  check();if(p.stopRequested)break;p.phase='leitura';p.titulo=state.docs.find(d=>d.id===id)?.titulo||id;progresso({etapa:'Preparando documento…',gravados:0,caracteres:0});
  try{await analisarAta(id,reprocessar);check();p.ok++;state.selectedDocs.delete(id);}
  catch(err){check();const detalhe=err.message||'Falha na análise.';p.erros.push(p.titulo+': '+detalhe);log('Documento com pendências',detalhe,{documento:p.titulo,codigo:err.code||''});if(!falhaLocalEstrategia(err)&&!p.stopRequested)p.bloqueio=true;}
  p.finalizados++;progresso({});
  // Conflitos ou gravações não confirmadas não permitem sobrescrever o
  // rascunho local. Pendências de IA em outros documentos são independentes.
  if(state.dirty||p.stopRequested||p.bloqueio)break;
 }
 if(p.stopRequested&&!p.erros.length)p.erros.push('Análise pausada; resultados gravados preservados.');
 if(!state.dirty&&!p.stopRequested&&!p.bloqueio&&Object.values(state.working.conhecimento).some(d=>d.itens?.length)){
   p.phase='consolidacao';p.sinteseIniciada=true;progresso({etapa:'Consolidando estratégia…'});
   try{const resultado=await consolidarEstrategia();p.sinteseOK=!resultado?.falhas;if(resultado?.falhas)p.erros.push('Síntese com pendências.');}
   catch(err){check();log('Consolidação não confirmada',err.message||'Falha');p.erros.push('Síntese não confirmada.');}
   state.tab=p.erros.length?'atas':'mlv';show(p.erros.length?'Resultados disponíveis em rascunho. Pendências documentais e de síntese permanecem identificadas no Log.':'Análise concluída.');
  }
 else{state.tab='atas';log('Resultado do lote',p.ok+' concluídos; '+p.erros.length+' com pendências; '+(p.total-p.finalizados)+' não iniciados.');show(state.dirty?'Gravação pendente. Use Tentar salvar sem solicitar nova análise.':p.stopRequested?'Análise pausada. Checkpoints gravados preservados.':'Análise com pendências. Consulte o Log.');}
 }finally{clearInterval(timer);p.running=false;p.fim=Date.now();p.etapa=p.erros.length?'Confira as pendências. Retome os documentos selecionados sem reenviar os originais.':'Processamento finalizado.';}
 }
 async function baixar(doc){
 const files=await q('anexos',{documento_id:doc,limit:100});check();
 if(!files.length)throw Error('Esta ata não possui original anexado.');
 state.message='Originais disponíveis: '+files.length;
 const out=root.querySelector('[data-es-arquivos]');if(!out)return;out.replaceChildren();
 for(const f of files)out.append(btn(f.nome,()=>run(async()=>{const b=await nuvem.estrategiaArquivo(f.caminho);check();const u=URL.createObjectURL(b);const a=e('a');a.href=u;a.download=f.nome;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);show('Original recebido do armazenamento privado.');}),'btn ghost'));
 // render posterior recupera a lista da memória, não do armazenamento local.
 state.arquivos=files;
 }
 async function organizarConhecimento(){
 if(state.dirty)await save('rascunho');else await load(true);
 let trabalho=state.working,recuperados=0;
 for(const [id,k] of Object.entries(trabalho.conhecimento)){
  if(trabalho.documentos_removidos.includes(id)||trabalho.processamento.documentos[id]?.completo)continue;
  const docs=await q('documentos',{id,select:'id,texto,titulo',limit:1});check();if(!docs[0])continue;
  const rr=reconciliarDocumento(trabalho,id,docs[0].texto);trabalho=rr.conteudo;recuperados+=rr.eventos.length;
  for(const ev of rr.eventos)log('Reconciliação documental',ev.detalhe,{documento:k.titulo,codigo:ev.codigo,inicio:ev.inicio,fim:ev.fim});
 }
 const r=reconciliarConhecimento(trabalho);
 if(recuperados||r.vinculadas||r.duplicatas){state.working=r.conteudo;mark();await save('rascunho',true);}
 log('Organização sem IA',recuperados+' reconciliações documentais; '+r.vinculadas+' vínculos recuperados; '+r.duplicatas+' duplicatas exatas; '+r.semVinculo+' teses sem vínculo explícito.');
 show('Conhecimento organizado sem IA. '+recuperados+' reconciliações documentais; '+r.vinculadas+' vínculos recuperados; '+r.semVinculo+' teses sem vínculo explícito permanecem para revisão.');
 return r;
 }
 async function prepararRascunhoDocumental(recompor=false){
  if(recompor&&!globalThis.confirm('Recompor os blocos afetados pela retirada de fontes usando apenas documentos temáticos ativos e completos? As sínteses anteriores permanecem no histórico; nenhuma aprovação ou chamada à IA será realizada.'))return;
  const r=montarRascunhoDocumental(state.working,recompor);
  if(!r.preenchidos.length){show('Nenhum bloco adicional elegível nos documentos temáticos completos. Sínteses e edições existentes preservadas.');return;}
  state.working=r.conteudo;mark();await save('rascunho',true);log('Rascunho documental sem IA',r.preenchidos.join(', '));show(r.preenchidos.length+' blocos preparados a partir dos documentos temáticos. Revise o conteúdo e as fontes antes de aprovar. Não representa síntese de todo o inventário.');
 }
 function controleAtualizacao(destinos=destinosAtualizacaoEstrategica(state.working)){
 const c=e('div','','es-atualizacao'),n=destinos.length,blocos=[...Object.values(state.working.mlv),...Object.values(state.working.challenger)],semInformacao=blocos.filter(b=>b.estado!=='N'&&(!b.texto||estadoEstrategico(b)==='Informação necessária'||estadoEstrategico(b)==='Atualização necessária'||estadoEstrategico(b)==='A sintetizar')).length;
 const b=ajuda(btn('Atualizar conteúdo estratégico',()=>run(atualizarSintese),n?'btn':'btn ghost'),'Atualizar conteúdo estratégico','Usa o conhecimento já analisado para preparar ou revisar somente os blocos necessários do MLV e Challenger. Pode consumir créditos da IA da empresa. Não aprova nem altera blocos aprovados.');
 b.disabled=!n||!state.iaAtiva;c.append(b,e('p',n?(state.iaAtiva?n+' bloco(s) precisam ser preparados ou atualizados. Não é necessário reler os documentos.':n+' bloco(s) aguardam atualização. Configure a IA da empresa.'):semInformacao?'Não há novas informações para atualizar. '+semInformacao+' bloco(s) precisam de informação ou revisão de fontes; consulte cada bloco.':'Conteúdo atualizado. Revise e aprove os blocos; nenhuma nova análise é necessária agora.','small muted'));return c;
 }
 async function atualizarSintese(){
 if(!destinosAtualizacaoEstrategica(state.working).length){show('Não há blocos com informações disponíveis para nova atualização. Consulte os dados a confirmar.');return;}
 const p={running:true,phase:'consolidacao',somenteSintese:true,sinteseIniciada:true,sinteseOK:false,total:0,finalizados:0,ok:0,erros:[],titulo:'',etapa:'Preparando inventário confirmado…',caracteres:0,gravados:0,inicio:Date.now()};
 state.progress=p;desenharProgresso();
 const timer=setInterval(()=>{if(!valido())return;const n=root.querySelector('[data-es-tempo]');if(n)n.textContent='Tempo decorrido: '+Math.floor((Date.now()-p.inicio)/1000)+' s';},1000);
 try{const r=await consolidarEstrategia();p.sinteseOK=!r.falhas;if(r.falhas)p.erros.push(r.motivo||'Etapas de síntese pendentes.');}
 catch(err){p.erros.push(err?.message||'Falha de síntese');throw err;}
 finally{clearInterval(timer);p.running=false;p.fim=Date.now();}
 }
 async function consolidarEstrategia(){
 if(state.dirty)await save('rascunho');else await load(true);
 const revisto=reconciliarAvisosFontes(reconciliarConhecimento(state.working).conteudo);if(JSON.stringify(revisto)!==JSON.stringify(state.working)){state.working=revisto;mark();await save('rascunho',true);}
 const destinos=[...MLV.map(b=>'mlv:'+b[0]),...CHALLENGER.map(b=>'challenger:'+b[0])];
 const plano=planejarConsolidacaoProgressiva(state.working,destinos),fila=plano.lotes.flat();
 let ok=0,falhas=plano.pendencias.length,seguidas=0,motivo='';const destinosBloqueados=new Set();progresso({sinteseTotal:fila.length,sinteseFeitas:0});log('Consolidação iniciada',fila.length+' etapa(s) pendentes; reutilizando sínteses intermediárias confirmadas.');
 for(const d of plano.pendencias)log('Pendência de consolidação',d+': contexto individual excede o limite; fontes preservadas.');
 if(!fila.length){show(plano.pendencias.length?'Consolidação com pendências. Consulte o Log.':'Estratégia atualizada.');return {ok:0,falhas:plano.pendencias.length};}
 for(let i=0;i<plano.lotes.length;i++){
  const lote=plano.lotes[i];check();if(seguidas>=LIMITE_FALHAS_SINTESE_SEGUIDAS){motivo='Consolidação interrompida após '+seguidas+' rejeições consecutivas para evitar novas despesas de IA. Confira os motivos no Log; não repita automaticamente.';log('Proteção de consumo',motivo);falhas+=plano.lotes.slice(i).flat().length;break;}if(lote.some(d=>destinosBloqueados.has(d))){falhas+=lote.length;continue;}if(state.progress?.running&&state.progress.stopRequested){falhas+=plano.lotes.slice(i).flat().length;log('Síntese pausada','Resultados anteriores preservados.');break;}const etapa='Consolidando estratégia '+(i+1)+'/'+plano.lotes.length+' — '+lote.map(d=>d.replace('mlv:','MLV ').replace('challenger:','Challenger ')).join(', ')+'…';show(etapa);if(state.progress?.running)progresso({etapa});
  let r;
  try{r=await ia({acao:'consolidar',modo:'progressivo',revisao:state.baseRevision,destinos:lote});check();}
  catch(err){check();log('Consolidação não confirmada',err.message||'Falha de IA.',{codigo:err.code||'',status:err.status||null});if(falhaLocalEstrategia(err)){seguidas++;lote.forEach(d=>destinosBloqueados.add(d));falhas+=lote.length;continue;}falhas+=plano.lotes.slice(i).flat().length;break;}
  if(!r?.conteudo||Number(r.revisao)!==Number(state.baseRevision))throw Error('Revisão de consolidação não confirmada. Rascunho preservado.');
  if(r.consumo?.length)log('Consumo de IA informado pelo provedor',r.consumo.map(x=>x.modelo+': '+(x.entrada??'indisponível')+' entrada / '+(x.saida??'indisponível')+' saída').join('; '));
  for(const p of r.pendencias||[])log('Pendência de consolidação',p);
  falhas+=(r.pendencias||[]).length;
  if(r.confirmados?.length||r.checkpoints?.length){seguidas=0;state.working=normalizar(r.conteudo);state.docId=null;mark();await save('rascunho',true);ok+=(r.confirmados||[]).length;progresso({sinteseFeitas:(state.progress?.sinteseFeitas||0)+1});log(r.confirmados?.length?'Consolidação gravada':'Checkpoint de síntese gravado',r.confirmados?.length?r.confirmados.join(', '):(r.checkpoints||[]).map(x=>x.destino+' '+x.etapa).join(', '),{revisao:state.baseRevision});}
  else if((r.pendencias||[]).length){seguidas++;lote.forEach(d=>destinosBloqueados.add(d));}
  else{seguidas++;log('Síntese sem confirmação','Nenhuma etapa confirmada pelo servidor; bloco isolado para evitar chamadas redundantes.');lote.forEach(d=>destinosBloqueados.add(d));falhas+=lote.length;}
 }
 show(motivo||(falhas?'Síntese com pendências. Consulte o Log.':'Estratégia atualizada. Revise antes de aprovar.'));return {ok,falhas,motivo};
 }
 function desenharCriacao(){
 if(!valido()||!state.criando)return;
 const p=state.criando;let d=root.querySelector('[data-es-criando]');
 if(!d){d=e('dialog','','es-progress');d.dataset.esCriando='1';d.setAttribute('aria-label','Acompanhamento da criação');d.addEventListener('cancel',ev=>{ev.preventDefault();if(!state.criando?.running)fecharCriacao();});root.append(d);}
 const bar=e('progress');bar.max=4;bar.value=p.done;bar.setAttribute('aria-label','Etapas confirmadas da criação');
 d.replaceChildren(e('h3',p.error?'Criação interrompida':p.title),e('p',p.label),e('strong',p.done*25+'% · '+p.done+' de 4 etapas concluídas','es-metric'),bar,e('p',p.error||p.status,'es-progress-stage'));
 const ol=e('ol','','es-simple-list');(p.etapas||['Preparar solicitação','Receber e conferir resposta da IA','Salvar rascunho','Disponibilizar resultado']).forEach((t,i)=>ol.append(e('li',t+' — '+(i<p.done?'Concluído':i===p.done&&p.running?'Em andamento':'Aguardando'))));d.append(ol,e('p','O percentual representa etapas confirmadas, não tempo restante nem processamento interno da IA.','small muted'));
 if(!p.running)d.append(btn(p.error?'Fechar e revisar':'Conferir resultado',fecharCriacao));if(!d.open)d.showModal();
 }
 function fecharCriacao(){state.criando=null;const d=root.querySelector('[data-es-criando]');if(d){d.close();d.remove();}root.querySelector(state.tab==='radar'?'[data-radar-resultados]':state.tab==='visao'?'.es-port-cards':'[data-es-revisar-campanha]')?.scrollIntoView({block:'start'});}
 async function gerar(acao,extra={}){
 if(acao==='indicadores'){state.indicadores=await nuvem.estrategiaIndicadores();check();show('Indicadores atualizados.');return;}
 if(!state.oficial)throw Error('Aprove uma estratégia antes de gerar ações.');
 const p={title:acao==='campanha'?'Preparar plano da campanha':acao==='mercado'?'Pesquisar notícias':'Criar material comercial',label:extra.campanha||extra.termos||'Contexto da empresa',done:0,running:true,status:'Preparando dados…'};
 const passo=(n,status)=>{p.done=n;p.status=status;desenharCriacao();};
 state.criando=p;desenharCriacao();
 try{
 passo(1,'Solicitação preparada. Aguardando a IA própria da empresa…');
 const r=await ia({acao,...extra});check();if(!r||r.erro||!r.conteudo)throw Error(r?.erro||'Resposta inválida.');
 if(extra.revisao!=null&&Number(r.revisao)!==Number(extra.revisao))throw Error('A versão oficial mudou; material não gravado.');
 if(extra.briefing_id&&(r.conteudo.briefing_id!==extra.briefing_id||r.conteudo.campanha_id!==extra.campanha||r.conteudo.roteiro_canal!==extra.roteiro_canal||r.conteudo.roteiro_etapa!==extra.roteiro_etapa))throw Error('O servidor não confirmou o briefing e a etapa; material não gravado.');
 if(extra.origem?.tipo==='radar'&&(r.conteudo.origem?.id!==extra.origem.id||r.conteudo.origem?.indice!==extra.origem.indice||!urlPublica(r.conteudo.origem?.url)))throw Error('A fonte selecionada não foi confirmada.');
 if(extra.ficha_mestre&&JSON.stringify(r.conteudo.ficha_ref)!==JSON.stringify(referenciaFichaMestre(extra.ficha_mestre)))throw Error('O servidor não confirmou a ficha selecionada; material não gravado.');
 if(r.consumo?.length)log('Consumo de IA informado pelo provedor',r.consumo.map(x=>x.modelo+': '+(x.entrada??'indisponível')+' entrada / '+(x.saida??'indisponível')+' saída').join('; '));
 if(r.contexto_selecionado)log('Contexto de criação organizado',r.contexto_selecionado.itens_enviados+' de '+r.contexto_selecionado.itens_total+' registros selecionados; '+r.contexto_selecionado.suplementares_nao_enviados+' suplementares permanecem no inventário.');
 passo(2,'Resposta conferida. Salvando rascunho…');
 const tipoAcao=acao;
 const consumo=normalizarConsumoIA(r.consumo);const rows=await insert('acoes',{revisao:r.revisao,tipo:tipoAcao,conteudo:{...r.conteudo,...(consumo.length?{consumo_ia:consumo}:{})}});check();if(!rows?.length)throw Error('Resultado não confirmado.');
 passo(3,'Rascunho salvo. Carregando resultado…');state.actOffset=0;await load(false);state.selecionada=rows[0].id;if(r.conteudo.campanha_id){state.playbookAlvo=r.conteudo.campanha_id;if(r.conteudo.campanha)state.materialSelecionado=rows[0].id;}if(state.tab==='criacao'){if(r.conteudo.campanha)state.revisarCampanha=true;else state.verRegistros=true;}if(acao==='mercado')state.radarPesquisa=rows[0].id;p.running=false;passo(4,acao==='campanha'?'Plano salvo. Revise o público, os critérios A/B/C e as diretrizes antes de aprovar.':'Resultado salvo. Confira antes de usar.');show('Resultado gravado como rascunho. Nenhum conteúdo foi enviado.');return r.conteudo;
 }catch(err){p.running=false;p.error=String(err?.message||'Falha na operação.').slice(0,1000);desenharCriacao();throw err;}
 }
 function bloco(grupo,b,pendentes=[]){
 const id=b[0],v=state.working[grupo][id],d=e('details','','es-block'),destino=grupo+':'+id;const nome=b[b.length-1],contrato=contratoBloco(destino),def=contrato.pergunta+' '+contrato.entrega;
 const summary=ajuda(e('summary'),nome,def);summary.title=contrato.pergunta;const titulo=e('span',id+' · '+nome),situacao=e('span',rotuloBlocoEstrategico(v,pendentes.includes(destino)),'es-bloco-situacao');summary.append(titulo,situacao);d.append(summary);
 const resumo=e('div','','es-resumo es-conteudo-bloco');
 const escrever=()=>{resumo.replaceChildren();const txt=v.texto.length>1400&&!v.sintese&&!v.base_documental&&v.evidencias.length?'O conhecimento deste bloco ainda precisa ser organizado. Use Atualizar conteúdo estratégico quando disponível.':v.texto||'Ainda não há informação para este bloco.';for(const linha of txt.split(/\n+/).map(x=>x.trim()).filter(Boolean)){const m=linha.match(/^(?:[•-]|\d+[.)])?\s*([^:]{1,65}):\s*(.+)$/);const p=e('p');if(m)p.append(e('strong',m[1]+': '),document.createTextNode(m[2]));else p.textContent=linha.replace(/^•\s*/, '');resumo.append(p);}};
 escrever();d.append(resumo);
 const fontesInfo=fontesBloco(state.working,grupo+':'+id);
 if(v.base_documental)d.append(e('p','Conteúdo dos documentos temáticos completos, sem síntese interdocumental. Conhecimento adicional preservado; confira antes de aprovar.','small muted'));
 if(v.pendencia){const falta=e('div','','es-bloco-confirmar');falta.append(e('strong','O que falta confirmar'),e('p',v.pendencia));if(!bloqueioAprovacaoBloco(v,state.working))falta.append(e('p','Você pode revisar e aprovar o conteúdo; essa confirmação comercial continua registrada.','small muted'));d.append(falta);}
 
 const editar=e('details');editar.append(e('summary','Editar'));const mudou=()=>{v.estado='P';v.sintese='';delete v.base_documental;mark();situacao.textContent=rotuloBlocoEstrategico(v,false);escrever();};
 add(editar,campo('Conteúdo',area(v.texto,x=>{v.texto=x;v.evidencias=[];mudou();})),campo('Natureza',select(TIPOS.map(t=>[t,tipo[t]]),v.tipo,x=>{v.tipo=x;mudou();})),campo('O que falta confirmar',input(v.pendencia,x=>{v.pendencia=x;mudou();})),campo('Validação do gestor',select(ESTADOS.map(t=>[t,status[t]]),v.estado,x=>{v.estado=x;mark();situacao.textContent=rotuloBlocoEstrategico(v,false);})));
 d.append(editar);
 if(v.evidencias.length||fontesInfo.itens){const fontes=e('details');fontes.append(e('summary','Consultar fontes'));if(fontesInfo.itens)fontes.append(e('p',fontesInfo.itens+' informações associadas em '+fontesInfo.fontes+' fonte(s).'+(fontesInfo.parciais?' '+fontesInfo.parciais+' fonte(s) ainda parcial(is).':''),'small muted'));if(v.sintese&&v.cobertura_sintese)fontes.append(e('p',v.cobertura_sintese.origens.length+' referências pertinentes; '+v.cobertura_sintese.irrelevantes.length+' preservadas no inventário.','small muted'));fontes.addEventListener('toggle',()=>{if(!fontes.open||fontes.querySelector('ul'))return;const list=e('ul');for(const ev of v.evidencias)list.append(e('li',ev.trecho));fontes.append(list);});d.append(fontes);}
 return d;
 }
 async function importarTese(id,campanha){
 const r=incorporarTeseCampanha(state.working,id,campanha);
 if(!r.adicionada){show('Já existe uma tese para esta campanha ou o briefing está incompleto. Nenhuma tese foi substituída.');return;}
 state.working=r.conteudo;mark();await save('rascunho');state.tab='challenger';show('Tese proposta gravada para revisão. Não foi aprovada.');
 }
 function tese(t,i){
 const d=e('details','','es-block');d.append(ajuda(e('summary',(t.campanha?t.campanha+' · ':'')+(t.titulo||'Nova tese')+' — '+(t.estado==='P'?'A revisar':status[t.estado])),'Tese comercial','Nove etapas da tese e seis movimentos Challenger aplicados à campanha.'));
 for(const [k,label] of [['titulo','Título'],['oferta','Oferta'],['segmento','Segmento'],['persona','Persona'],['decisao','Mapa decisório / próximo compromisso']])d.append(campo(label,input(t[k],x=>{t[k]=x;t.estado='P';mark();})));
 d.append(e('h4','Decision Map'));for(const [k,label] of [['dono','Dono do problema'],['mobilizador','Mobilizador'],['validador','Validador técnico'],['patrocinador','Patrocinador'],['decisor','Decisor econômico'],['bloqueador','Influenciadores e bloqueadores']])d.append(campo(label,input(t.mapa?.[k],x=>{t.mapa=t.mapa||{};t.mapa[k]=x;t.estado='P';mark();})));if(t.evidencias?.length){const fontes=e('details');fontes.append(e('summary','Consultar fontes'),e('p',t.evidencias.map(v=>v.trecho).join('\n')));d.append(fontes);}
 d.append(e('h4','9 etapas da tese ACR'));TESE.forEach((k,j)=>d.append(ajuda(field((j+1)+'. '+k,area(t.etapas[j],x=>{t.etapas[j]=x;t.estado='P';mark();},2)),k,METODOLOGIA_ACR.challenger.tese[j].interpretacao)));
 d.append(e('h4','6 movimentos da conversa'));COREOGRAFIA.forEach((k,j)=>d.append(ajuda(field((j+1)+'. '+k,area(t.coreografia[j],x=>{t.coreografia[j]=x;t.estado='P';mark();},2)),k,METODOLOGIA_ACR.challenger.coreografia[j].interpretacao)));
 d.append(campo('Validação',select(ESTADOS.map(x=>[x,status[x]]),t.estado,x=>{t.estado=x;mark();})));
 d.append(btn('Remover do rascunho',()=>{state.working.teses.splice(i,1);mark();render();},'btn ghost'));return d;
 }
 function editarBriefing(c,a,x,atualizar){
 const ed=e('details');ed.append(e('summary','Editar briefing estruturado'));
 const campoTexto=(pai,nome,obj,k)=>pai.append(campo(nome,area(obj[k],val=>{obj[k]=val;state.actionStructuredEdits[a.id]=x;atualizar(false);},2)));
 for(const [k,n] of [['titulo','Título'],['objetivo','Objetivo'],['oferta','Oferta'],['prioridade','Prioridade'],['icp','ICP'],['exclusoes','Exclusões'],['mapa','Decision Map'],['cna','CNA'],['cadencia','Cadência'],['indicadores','Indicadores']])campoTexto(ed,n,x,k);if(Object.hasOwn(x,'regras_comunicacao'))campoTexto(ed,'Regras de comunicação',x,'regras_comunicacao');if(x.mapa_papeis){const d=e('details');d.append(e('summary','Papéis do Decision Map'));const nomesMapa=['Dono do problema','Mobilizador','Validador técnico','Patrocinador','Decisor econômico','Influenciadores e bloqueadores'];PAPEIS_DECISAO.forEach((k,i)=>campoTexto(d,nomesMapa[i],x.mapa_papeis,k));ed.append(d);}
 const personas=e('details');personas.append(e('summary','Personas'));for(const k of ['A','B','C'])campoTexto(personas,'Persona '+k,x.personas,k);ed.append(personas);
 const pesquisas=e('details');pesquisas.append(e('summary','Pesquisas — expressões originais preservadas'));for(const p of x.pesquisas){const d=card(p.codigo);campoTexto(d,'Campo',p,'campo');campoTexto(d,'Filtros',p,'filtros');d.append(e('p',p.expressao));if(p.fonte_documental){const f=e('details');f.append(e('summary','Referência documental'),e('p',p.fonte_documental));d.append(f);}pesquisas.append(d);}ed.append(pesquisas);
 for(const [titulo,lista,valores] of [['Tese ACR',TESE,x.tese],['Coreografia',COREOGRAFIA,x.coreografia]]){const d=e('details');d.append(e('summary',titulo));lista.forEach((n,i)=>campoTexto(d,n,valores,i));ed.append(d);}
 for(const [titulo,itens] of [['Diretrizes de mensagens',x.mensagens],['Temas de posts',x.posts]]){const d=e('details');d.append(e('summary',titulo));for(const m of itens){const z=card(m.id);for(const [k,n] of [['tema','Tema'],['objetivo','Objetivo'],['orientacao','Orientação'],['cta','CTA']])campoTexto(z,n,m,k);if(m.fonte_documental){const f=e('details');f.append(e('summary','Referência documental'),e('p',m.fonte_documental));z.append(f);}d.append(z);}ed.append(d);}
 ed.append(campo('Pendências',area(x.pendencias.join('\n'),val=>{x.pendencias=val.split('\n').map(t=>t.trim()).filter(Boolean);state.actionStructuredEdits[a.id]=x;atualizar(false);},3)));
 ed.append(btn('Atualizar prévia',()=>atualizar(true),'btn ghost'));c.append(ed);
 }
 function actionView(a){
 const c=card((a.conteudo?.titulo||a.tipo)+' · '+(a.estado==='aprovado'?'Aprovado':a.conteudo?.proposta?'Proposta a revisar':'Rascunho'));if(a.conteudo?.origem){const o=a.conteudo.origem;const p=e('p','Origem: '+o.titulo+(o.publicacao?' · '+o.publicacao:''),'small muted');const u=urlPublica(o.url);if(u){const l=e('a','Consultar fonte');ajuda(l,'Consultar fonte','Abre a fonte pública da oportunidade em outra aba.');l.href=u;l.target='_blank';l.rel='noopener noreferrer';p.append(document.createTextNode(' · '),l);}c.append(p);}
 if(a.conteudo?.historico_materiais?.length){const h=e('details','','es-block');h.append(e('summary','Histórico de materiais deste perfil na empresa · '+a.conteudo.historico_materiais.length),e('p','Materiais registrados não comprovam envio ou autorização.'));for(const x of a.conteudo.historico_materiais)h.append(e('p',x.campanha_id+' · '+x.canal+' · '+x.estado+' · '+(x.criado_em||'data não informada')+(x.resposta_declarada==='negativa'?' · resposta negativa declarada: revisar antes de abordar':'')));c.append(h);}
 if(a.conteudo?.briefing_id)c.append(e('p','Campanha: '+a.conteudo.campanha_id+' · revisão '+a.revisao+' · canal '+tituloCanal(a.conteudo.roteiro_canal)+' · etapa '+a.conteudo.roteiro_etapa+' · briefing '+a.conteudo.briefing_id,'small muted'));
 if(Array.isArray(a.conteudo?.noticias)){
 const grid=e('div','','es-radar-grid'),campanhas=listarCampanhas(state.oficial?.conteudo);
 for(const [indice,n] of a.conteudo.noticias.entries()){
 const u=urlPublica(n.url),k=a.id+':'+indice,d=card(n.titulo||'Reportagem sem título');d.classList.add('es-radar-tile');
 d.append(e('p',(u?new URL(u).hostname:'Fonte indisponível')+' · Publicação: '+(n.publicacao||'Não informada')+' · Evento: '+(n.evento||'Não informado'),'small muted'),e('p',n.resumo||'Resumo não informado.'),e('strong',a.conteudo.modo_pesquisa==='historias'?'Aprendizado e ponte empresarial':'Por que isso pode importar'),e('p',n.oportunidade||'Avalie a relação com seu negócio.'),e('strong','Ação sugerida'),e('p',n.acao||'Confira a fonte e decida como usar.'));
 if(u){const l=ajuda(e('a','Ler reportagem original','btn ghost'),'Fonte original','Confira a notícia original, a data e o contexto.');l.href=u;l.target='_blank';l.rel='noopener noreferrer';d.append(l);}
 const usar=btn('Usar esta reportagem',()=>{state.radarSelecionada=k;state.radarTipo='post';state.radarDestino=campanhas.some(x=>x.id===state.radarTema)?state.radarTema:'';state.radarObjetivo='';state.radarConferida=false;render();},'btn ghost');usar.disabled=!u||!n.publicacao;d.append(usar);
 if(state.radarSelecionada===k){
 const box=e('div','','es-next-action');box.append(e('h4','O que deseja criar com esta notícia?'));
 const ops=[['post','Post'],['linkedin','Mensagem LinkedIn'],['email','E-mail'],['whatsapp','WhatsApp'],['telefone','Roteiro de ligação'],['consulta','Argumento ou tese comercial'],['campanha','Proposta de campanha']];
 box.append(campo('Material desejado',select(ops,state.radarTipo,x=>{state.radarTipo=x;render();})),campo('Campanha relacionada',select([['',state.radarTipo==='campanha'?'Propor nova campanha':'Contexto geral'],...campanhas.map(x=>[x.id,tituloCampanha(x.id,x.titulo)])],state.radarDestino,x=>state.radarDestino=x)),campo('Objetivo ou público do material',area(state.radarObjetivo,x=>state.radarObjetivo=x,3)));
 const conf=e('input');conf.type='checkbox';conf.checked=state.radarConferida;const criar=btn('Criar rascunho com IA',()=>run(async()=>{if(!state.radarConferida||!u||!n.publicacao||!state.oficial)return;const tipo=state.radarTipo==='telefone'?'consulta':state.radarTipo;const objetivo='Produza '+ops.find(x=>x[0]===state.radarTipo)[1]+' a partir da notícia selecionada. '+(state.radarTipo==='linkedin'?'Redija uma mensagem utilizável após conferência e indique as condições de uso; não invente interação. ':state.radarTipo==='consulta'?'Proponha argumento Challenger e tese em nove etapas para revisão. ':'')+(state.radarObjetivo||'');await gerar(tipo,{objetivo,campanha:state.radarDestino||'',origem:{tipo:'radar',id:a.id,indice},revisao:state.oficial.revisao});}));
 const enable=()=>criar.disabled=!state.radarConferida||!state.iaAtiva||!state.oficial;conf.addEventListener('change',()=>{state.radarConferida=conf.checked;enable();});box.append(campo('Conferi a fonte original e o contexto',conf),criar);enable();if(!state.oficial||!state.iaAtiva)box.append(e('p','A geração exige estratégia aprovada e IA configurada.','small muted'));d.append(box);}
 grid.append(d);
 }c.append(grid);if(!a.conteudo.noticias.length)c.append(e('p','Nenhuma notícia elegível com fonte e data. Tente outro assunto.'));
 }else if(a.tipo==='analise'){
 c.append(e('p',a.conteudo?.texto||'Análise registrada.'));
 for(const r of a.conteudo?.recomendacoes||[]){
 const d=card('Recomendação: '+r.grupo+' '+r.id,r.justificativa||'');d.append(e('p',r.mudanca||''),e('p','Evidência: '+(r.evidencia||'A validar')));
 if(state.working[r.grupo]?.[r.id]&&r.mudanca)d.append(btn('Aplicar ao rascunho',()=>{const v=state.working[r.grupo][r.id];v.texto=r.mudanca;v.tipo='hipotese';v.estado='P';v.evidencias=[];v.pendencia='Recomendação de análise '+a.id+' — '+(r.evidencia||'Validar evidência');mark();state.tab=r.grupo;render();},'btn ghost'));
 c.append(d);
 }
 for(const r of a.conteudo?.acoes||[])c.append(e('p',r.titulo+' · '+r.canal+' — '+r.motivo));
 }else{
 const original=a.conteudo?.campanha;
 let editor,obterConteudo;
 if(original&&validarCampanha(original)){
  const x=state.actionStructuredEdits[a.id]||structuredClone(original),prev=e('div');
  const atualizar=(completo=true)=>{prev.replaceChildren();if(!completo){prev.append(e('p','Briefing alterado. Clique em Atualizar prévia para conferir os prompts.','small muted'));return;}if(!validarCampanha(x)){prev.append(e('p','Revise o briefing: faltam campos válidos ou há diretrizes repetidas.','small muted'));return;}
   const plano=e('details');plano.append(ajuda(e('summary','ICP, personas e pesquisas'),'ICP, personas e pesquisas',helpCampos['ICP, personas e pesquisas']),e('p','Oferta: '+x.oferta),e('p','Objetivo: '+x.objetivo),e('p','ICP: '+x.icp),e('p','Exclusões: '+x.exclusoes));
   for(const k of ['A','B','C'])plano.append(e('p',k+': '+x.personas[k]));
   for(const p of x.pesquisas){const item=card(p.codigo);item.append(e('p',p.campo+' — '+p.expressao+' · '+p.filtros),btn('Copiar '+p.codigo,()=>run(()=>navigator.clipboard.writeText(p.expressao)),'btn ghost'));if(p.fonte_documental){const f=e('details');f.append(e('summary','Referência documental'),e('p',p.fonte_documental));item.append(f);}plano.append(item);}
   prev.append(plano);if(a.conteudo.campanha_id)prev.append(ajuda(btn('Levar tese à Biblioteca',()=>run(()=>importarTese(a.conteudo.campanha_id,x)),'btn ghost'),'Biblioteca de teses','Copia a tese como rascunho sem substituir uma existente.'));
   for(const m of promptsRoteiro(x,state.canalPlaybook||'linkedin')){const d=e('details');d.append(ajuda(e('summary',m.id+' — '+m.tema),m.id,'Função, formato e prompt reutilizável; preencha as variáveis com dados reais.'),e('p','Função: '+m.funcao),e('p','Formato: '+m.formato));const prompt=ajuda(area(m.prompt,()=>{},6),'Prompt reutilizável','Copie a instrução e preencha as variáveis com dados reais; não envia conteúdo.');prompt.readOnly=true;d.append(prompt,btn('Copiar prompt',()=>run(()=>navigator.clipboard.writeText(m.prompt)),'btn ghost'));prev.append(d);}
   const d=e('details');editor=ajuda(area(textoCampanha(x),()=>{},8),'Briefing completo','Prévia gerada dos campos estruturados; edite nos campos do briefing.');editor.readOnly=true;d.append(e('summary','Briefing completo'),editor);prev.append(d);
  };
  if(a.estado==='rascunho')editarBriefing(c,a,x,atualizar);
  c.append(prev);atualizar();
  obterConteudo=()=>{if(!validarCampanha(x))throw Error('Revise o briefing estruturado antes de aprovar ou copiar.');return {...a.conteudo,titulo:x.titulo,campanha:x,texto:textoCampanha(x),pendencias:x.pendencias};};
 }else{
  const txt=a.conteudo?.texto||JSON.stringify(a.conteudo,null,2);editor=ajuda(area(state.actionEdits[a.id]??txt,x=>{state.actionEdits[a.id]=x;},8),'Material comercial','Revise o material antes de copiar ou aprovar; conteúdo em rascunho não é enviado.');if(a.estado==='aprovado'||original)editor.readOnly=true;c.append(editor);
  obterConteudo=()=>{if(original)throw Error('Briefing estruturado inválido; gere novamente a campanha.');return {...a.conteudo,texto:editor.value};};
  if(a.conteudo?.radar_post_plano){const p=a.conteudo.radar_post_plano,info=e('p','','small muted');const conferir=()=>{const x=validarPostEditorial(editor.value,p);info.textContent=x.caracteres+' / '+p.caracteres+' caracteres · '+x.hashtags+' / '+p.hashtags+' hashtags. '+(x.ok?'Formato conferido. Revise fonte e conteúdo.':x.problemas.join(' '));};editor.addEventListener('input',conferir);conferir();c.append(info);if(a.conteudo.visual)c.append(e('p','Direção de imagem: '+a.conteudo.visual),btn('Copiar briefing visual',()=>run(()=>navigator.clipboard.writeText(a.conteudo.visual)),'btn ghost'));}
 }

 if(!original&&a.estado==='rascunho'&&a.conteudo?.auditoria_obrigatoria&&a.conteudo?.briefing_id){
  const au=a.conteudo.auditoria_material;
  c.append(e('p',au?'Auditoria: '+au.estado+' · '+(au.aplicadas?.length||0)+' correções seletivas · '+(au.pendentes?.length||0)+' pendências.':'Auditoria independente ainda não realizada.','small muted'));
  for(const p of au?.pendentes||[])c.append(e('p',p.criterio+': '+p.motivo,'small muted'));
  const auditar=btn('Auditar e corrigir material',()=>run(async()=>{const texto=obterConteudo().texto;if(auditoriaMaterialVigente(au,texto)){show('Auditoria vigente; nenhuma nova chamada de IA.');return;}const r=await ia({acao:a.tipo,briefing_id:a.conteudo.briefing_id,campanha:a.conteudo.campanha_id,revisao:a.revisao,roteiro_canal:a.conteudo.roteiro_canal,roteiro_etapa:a.conteudo.roteiro_etapa,objetivo:'Auditoria independente do rascunho existente',auditar_material:true,material_id:a.id,texto_material:texto});check();if(r.material_id!==a.id||r.revisao!==a.revisao||!r.conteudo?.auditoria_material||r.conteudo.auditoria_material.texto!==r.conteudo.texto)throw Error('Auditoria não confirmada pelo servidor.');const consumo=normalizarConsumoIA(r.consumo);const rows=await insert('acoes',{tipo:a.tipo,revisao:a.revisao,conteudo:{...r.conteudo,auditoria_origem_id:a.id,consumo_ia:consumo}});if(!rows?.length)throw Error('Auditoria não gravada.');await load(false);state.selecionada=rows[0].id;show('Auditoria gravada em nova versão; original preservado. Nenhum material enviado.');}),'btn ghost');auditar.disabled=!state.iaAtiva||state.actions.some(x=>x.anterior_id===a.id||x.conteudo?.auditoria_origem_id===a.id);c.append(auditar);
 }
 c.append(btn('Copiar material',()=>run(async()=>{await navigator.clipboard.writeText(obterConteudo().texto);show('Copiado.');}),'btn ghost'));
 if(a.estado==='rascunho'&&ACOES.includes(a.tipo)&&!state.actions.some(x=>x.anterior_id===a.id||x.conteudo?.auditoria_origem_id===a.id))c.append(btn('Aprovar material editado',()=>run(async()=>{const conteudo=obterConteudo();if(conteudo.auditoria_obrigatoria&&!auditoriaMaterialVigente(conteudo.auditoria_material,conteudo.texto))throw Error('Audite a versão atual e resolva as pendências antes de aprovar.');if(conteudo.radar_post_plano){const x=validarPostEditorial(conteudo.texto,conteudo.radar_post_plano);if(!x.ok)throw Error(x.problemas.join(' '));}const aprovados=await insert('acoes',{tipo:a.tipo,revisao:a.revisao,estado:'aprovado',anterior_id:a.id,conteudo});await load(false);if(a.tipo==='campanha'&&state.materialSelecionado===a.id&&aprovados?.[0]?.id){state.materialSelecionado=aprovados[0].id;state.revisarCampanha=false;}show('Material aprovado. Não foi disparado.');})));
 }
 return c;
 }
 function abrirAprovacao(){
 clearTimeout(autosaveTimer);const d=e('dialog','','es-progress');d.setAttribute('aria-label','Revisar e aprovar estratégia');d.append(e('h3','Revisar e aprovar estratégia'),e('p','Selecione somente o conteúdo que você conferiu. A aprovação não envia mensagens.'));
 const escolhidos=[],docs=[],teses=[],bloqueados=[];d.append(e('p','Aprovar a estratégia valida o conteúdo como referência de trabalho. Hipóteses e pendências comerciais continuam registradas; não se tornam fatos comprovados.','small muted'));
 for(const g of ['mlv','challenger'])for(const [id,b] of Object.entries(state.working[g])){
  const motivo=bloqueioAprovacaoBloco(b,state.working);if(motivo){bloqueados.push(METODOLOGIA_ACR[g].blocos[id].nome+': '+motivo);continue;}
  const cb=e('input');cb.type='checkbox';cb.checked=['A','AJ'].includes(b.estado);escolhidos.push([g,id,cb]);d.append(field(METODOLOGIA_ACR[g].blocos[id].nome,cb));if(b.pendencia)d.append(e('p','Pendência preservada: '+b.pendencia,'small muted'));
 }
 for(const [id,k] of Object.entries(state.working.conhecimento)){
  const p=state.working.processamento.documentos[id];if(state.working.documentos_removidos.includes(id)||!p?.completo||!avaliarDocumento(state.working,id,p.total).ok)continue;
  const cb=e('input');cb.type='checkbox';cb.checked=k.validado;docs.push([id,cb]);d.append(field('Conhecimento: '+k.titulo,cb));
 }
 state.working.teses.forEach((t,i)=>{if(!t.etapas.every(Boolean)||!t.coreografia.every(Boolean)||t.evidencias?.some(ev=>state.working.documentos_removidos.includes(ev.documento)||!state.working.conhecimento[ev.documento]))return;const cb=e('input');cb.type='checkbox';cb.checked=['A','AJ'].includes(t.estado);teses.push([i,cb]);d.append(field('Tese: '+t.titulo,cb));});
 if(bloqueados.length){const info=e('details');info.append(e('summary',bloqueados.length+' bloco(s) indisponível(is) para aprovação'));for(const motivo of bloqueados)info.append(e('p',motivo,'small muted'));d.append(info);}
  const todos=btn('Selecionar todos os conteúdos elegíveis',()=>{[...escolhidos.map(x=>x[2]),...docs.map(x=>x[1]),...teses.map(x=>x[1])].forEach(cb=>cb.checked=true);},'btn ghost');d.append(todos);
 const fechar=()=>{d.close();d.remove();if(state.dirty)agendarSalvar();};d.addEventListener('cancel',ev=>{ev.preventDefault();fechar();});
 const erro=e('p','','small muted');d.append(erro);
 add(d,btn('Cancelar',fechar,'btn ghost'),btn('Confirmar aprovação',()=>{if(!escolhidos.some(x=>x[2].checked)){erro.textContent=escolhidos.length?'Selecione pelo menos um bloco estratégico.':'Nenhum bloco estratégico elegível. Consulte os motivos acima.';log('Aprovação bloqueada',erro.textContent);return;}const escolha=escolhidos.map(([g,id,cb])=>[g,id,cb.checked]);const fontes=docs.map(([id,cb])=>[id,cb.checked]);const ts=teses.map(([i,cb])=>[i,cb.checked]);
 const candidato=normalizar(state.working);for(const [id,k] of Object.entries(candidato.conhecimento))k.validado=fontes.some(([i,sim])=>i===id&&sim);
 const plano=validarPortfolio(candidato,true);if(!plano.ok){erro.textContent=plano.erros.join(' ');log('Aprovação bloqueada',erro.textContent);return;}
 fechar();run(async()=>{for(const g of ['mlv','challenger'])for(const [id,b] of Object.entries(state.working[g]))if(b.estado!=='N')b.estado=escolha.some(([gg,ii,sim])=>gg===g&&ii===id&&sim)?(['A','AJ'].includes(b.estado)?b.estado:'A'):'P';for(const [id,k] of Object.entries(state.working.conhecimento))k.validado=fontes.some(([i,sim])=>i===id&&sim);state.working.teses.forEach((t,i)=>{if(t.estado!=='N')t.estado=ts.some(([j,sim])=>i===j&&sim)?(['A','AJ'].includes(t.estado)?t.estado:'A'):'P';});mark();await save('aprovado');});}));root.append(d);d.showModal();
 }

 // Visão executiva: decisões primeiro; dados brutos permanecem na biblioteca.
 const nomesLacuna={oferta:'Oferta',icp:'ICP',persona:'Personas',pesquisa:'Pesquisa de contas e perfis',mensagem:'Mensagens',post:'Posts'};
 const ajudaPort=(t,fn,desc,cls='btn ghost')=>ajuda(btn(t,fn,cls),t,desc);
 const semSegmento='Sem segmento definido';
 const grupoChave=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').trim();
 function abrirPrioridade(c,grupo='',atual=null){
  const d=e('dialog','','es-progress');d.setAttribute('aria-label','Definir prioridade comercial');
  d.append(e('h3',c.titulo_exibicao),e('p','Defina onde concentrar o esforço comercial. O conhecimento original e os materiais existentes não serão alterados.'));
  let nome=grupo||c.segmento_sugerido||'',justificativa=atual?.justificativa||c.descoberta?.justificativa||'',resultado=atual?.resultado||c.descoberta?.resultado||'';
  const erro=e('p','','small muted');erro.setAttribute('role','alert');
  d.append(ajuda(field('Segmento prioritário',input(nome,x=>nome=x,'Ex.: Indústria de alimentos')),'Segmento prioritário','Mercado de empresas com necessidade e perfil de compra semelhantes.'),
   ajuda(field('Por que priorizar?',area(justificativa,x=>justificativa=x,3)),'Por que priorizar?','Explique aderência, impacto potencial, acesso e evidências. Não invente resultados.'),
   ajuda(field('Resultado comercial buscado',area(resultado,x=>resultado=x,2)),'Resultado comercial buscado','Resultado ou indicador a investigar, não uma promessa de desempenho.'),erro);
  const fechar=()=>{d.close();d.remove();};d.addEventListener('cancel',ev=>{ev.preventDefault();fechar();});
  d.append(add(e('div','','es-row'),ajudaPort('Cancelar',fechar,'Fecha sem modificar o portfólio.'),ajudaPort('Salvar prioridade',()=>{
   const p=normalizarPortfolio(state.working.portfolio||{}),anterior=p.segmentos.find(g=>g.campanhas.some(x=>x.id===c.id)),pos=anterior?.campanhas.findIndex(x=>x.id===c.id)??-1;
   for(const g of p.segmentos)g.campanhas=g.campanhas.filter(x=>x.id!==c.id);
   const n=nome.trim();let alvo=p.segmentos.find(g=>grupoChave(g.nome)===grupoChave(n));
   if(!alvo){alvo={nome:n,campanhas:[]};p.segmentos.push(alvo);}
   const dados={...(atual||c.descoberta||{}),id:c.id,justificativa,resultado};if(alvo===anterior&&pos>=0)alvo.campanhas.splice(pos,0,dados);else alvo.campanhas.push(dados);
   p.segmentos=p.segmentos.filter(g=>g.campanhas.length);const novo=normalizar({...state.working,portfolio:p}),valid=validarPortfolio(novo);
   if(!valid.ok){erro.textContent=valid.erros.join(' ');return;}
   state.working=novo;state.visaoSegmento=alvo.nome;mark();fechar();run(()=>save('rascunho'));
  },'Grava a escolha no rascunho. Máximo de seis campanhas por segmento.','btn')));
  root.append(d);d.showModal();
 }
 async function proporPrioridades(){
  const segmento=String(state.visaoSegmento===semSegmento?state.novoSegmento||'':state.visaoSegmento||'').trim();
  if(segmento.length<3){show('Informe o segmento de mercado que deseja planejar.');return;}
  if(!globalThis.confirm('Propor seis campanhas para '+segmento+'? A versão atual ficará no histórico. A pesquisa pública usa apenas o nome do segmento e a IA da empresa; nenhuma campanha ou mensagem será aprovada ou enviada.'))return;
  if(state.dirty)await save('rascunho');else await load(true);
  if(!prepararPrioridades(state.working,segmento).blocos_estrategicos.length){show('Prepare o conteúdo estratégico antes de propor campanhas.');return;}
  const p={title:'Planejar seis campanhas',label:segmento,done:0,running:true,status:'Preparando dados…',etapas:['Pesquisar mercado e dores','Construir e conferir seis propostas','Salvar portfólio','Disponibilizar resultado']};
  const passo=(n,status)=>{p.done=n;p.status=status;desenharCriacao();};state.criando=p;desenharCriacao();
  try{
   let pesquisa=pesquisaPortfolio(state.working,segmento);
   if(!pesquisa){
    passo(0,'Pesquisando fontes públicas do setor com a IA da empresa…');
    const r=await ia({acao:'pesquisar_portfolio',segmento,revisao:state.baseRevision});check();
    if(Number(r.revisao)!==Number(state.baseRevision)||!r.pesquisa||grupoChave(r.pesquisa.segmento)!==grupoChave(segmento))throw Error('Pesquisa sem confirmação da revisão.');
    state.working=registrarPesquisaPortfolio(state.working,r.pesquisa);mark();await save('rascunho');pesquisa=pesquisaPortfolio(state.working,segmento);
   }
   log('Pesquisa de mercado do portfólio',segmento+' · '+(pesquisa?.estado||'indisponível')+' · '+(pesquisa?.fontes?.length||0)+' fontes.');
   passo(1,(pesquisa?.estado==='concluida'?'Pesquisa disponível.':'Sem fontes públicas confirmadas; as propostas serão hipóteses.')+' Cruzando dores, soluções, benefícios e personas…');
   const r=await ia({acao:'propor_portfolio',segmento,revisao:state.baseRevision});check();
   if(Number(r.revisao)!==Number(state.baseRevision)||!r.portfolio)throw Error('Proposta sem revisão confirmada.');
   const novo=normalizar({...state.working,portfolio:r.portfolio}),valid=validarPortfolio(novo),grupo=novo.portfolio.segmentos.find(g=>grupoChave(g.nome)===grupoChave(segmento));
   if(!valid.ok||grupo?.campanhas.length!==LIMITE_CAMPANHAS_SEGMENTO)throw Error('A IA não devolveu seis propostas distintas e fundamentadas. As prioridades anteriores foram preservadas.');
   if(r.consumo?.length)log('Consumo de IA informado pelo provedor',r.consumo.map(x=>x.modelo+': '+(x.entrada??'indisponível')+' entrada / '+(x.saida??'indisponível')+' saída').join('; '));
   passo(2,'Seis propostas conferidas. Salvando portfólio…');state.working=novo;state.visaoSegmento=grupo.nome;mark();await save('rascunho');
   passo(3,'Portfólio salvo. Preparando visualização…');p.running=false;passo(4,'Seis campanhas disponíveis para revisão. Escolha depois quais materiais produzir na Central de criação.');
   show('Seis propostas gravadas para '+segmento+'. Nenhuma campanha foi aprovada ou enviada automaticamente.');
  }catch(err){p.running=false;p.error=String(err?.message||'Falha na operação.').slice(0,1000);desenharCriacao();throw err;}
 }
 function modificarPrioridade(nome,id,delta){
  const p=normalizarPortfolio(state.working.portfolio),g=p.segmentos.find(x=>x.nome===nome),i=g?.campanhas.findIndex(x=>x.id===id)??-1;
  if(i<0)return;
  if(delta===0)g.campanhas.splice(i,1);else{const j=i+delta;if(j<0||j>=g.campanhas.length)return;[g.campanhas[i],g.campanhas[j]]=[g.campanhas[j],g.campanhas[i]];}
  p.segmentos=p.segmentos.filter(g=>g.campanhas.length);
  state.working=normalizar({...state.working,portfolio:p});mark();return save('rascunho');
 }
 function detalheCampanha(c){
  const d=e('details','','es-port-detail');d.append(e('summary','Conhecimento, público e evidências'));
  if(c.oferta)d.append(e('h4','Oferta documentada'),e('p',c.oferta));
  if(c.persona)d.append(e('h4','Personas registradas'),e('p',c.persona));
  if(c.decisao)d.append(e('h4','Próxima decisão da tese'),e('p',c.decisao));
  if(c.lacunas.length)d.append(e('h4','O que precisa ser conferido'),e('p',c.lacunas.map(x=>nomesLacuna[x]||x).join(' · ')));
  for(const f of c.fontes_exemplo)d.append(e('p',f.documento+' · '+f.categoria,'small muted'),e('p',f.trecho,'es-port-quote'));
  return d;
 }
 function renderVisaoExecutiva(){
  const a=auditoriaConhecimento(state.working),catalogo=a.campanhas,porId=new Map(catalogo.map(c=>[c.id,c])),portfolio=state.working.portfolio?.segmentos||[],selecionadas=new Set(portfolio.flatMap(g=>g.campanhas.map(c=>c.id))),oficiais=listarCampanhas(state.oficial?.conteudo);
  const m=Object.values(state.working.mlv).filter(b=>['A','AJ','N'].includes(b.estado)).length,ch=Object.values(state.working.challenger).filter(b=>['A','AJ','N'].includes(b.estado)).length;
  const kpis=e('div','','es-port-kpis');
  for(const [label,valor,desc] of [['Base de conhecimento',a.completos+' / '+a.documentos,'Documentos completos · '+a.itens+' informações preservadas'],['Estratégia validada',(m+ch)+' / 20','MLV '+m+'/13 · Challenger '+ch+'/7'],['Campanhas prioritárias',selecionadas.size+'','Rascunho em '+portfolio.length+' segmento(s)'],['Execução oficial',oficiais.length+'',state.oficial?'Revisão '+state.oficial.revisao+' · campanhas liberadas no plano':'Ainda não aprovada']]){
   const k=card();k.classList.add('es-port-kpi');k.append(e('p',label,'es-port-label'),e('strong',valor,'es-port-number'),e('p',desc,'small muted'));kpis.append(k);
  }root.append(kpis);
  const next=card('Próxima decisão','Conhecimento extraído não é estratégia aprovada. Conclua a revisão e escolha onde concentrar o esforço.');
  next.classList.add('es-port-next');
  const pendentes=destinosAtualizacaoEstrategica(state.working),faltaSintese=pendentes.length>0,etapas=e('div','','es-port-steps');
  for(const [n,t,txt,feito] of [['01','Conhecimento',a.completos+' de '+a.documentos+' documentos completos',a.documentos>0&&a.completos===a.documentos],['02','Estratégia',faltaSintese?pendentes.length+' bloco(s) precisam de atualização':a.consolidados+' sínteses de 20 · '+[...Object.values(state.working.mlv),...Object.values(state.working.challenger)].filter(b=>b.base_documental).length+' bases documentais para revisão',a.consolidados===20&&!faltaSintese],['03','Prioridades',selecionadas.size?selecionadas.size+' campanhas propostas':'Propor seis por segmento',portfolio.length>0&&portfolio.every(g=>g.campanhas.length===LIMITE_CAMPANHAS_SEGMENTO)],['04','Aprovação',state.oficial?'Revisão '+state.oficial.revisao:'Aguardando revisão do gestor',!!state.oficial]]){
   const k=e('div','','es-port-step');k.append(e('span',n,'es-port-step-number'),e('strong',t),e('p',txt,'small muted'),e('span',feito?'Concluído':'A revisar','es-port-state'));etapas.append(k);
  }next.append(etapas);
  const actions=e('div','','es-row');actions.append(ajudaPort('Montar rascunho documental sem IA',()=>run(prepararRascunhoDocumental),'Preenche blocos pendentes com conteúdo explícito de documentos temáticos MLV e Challenger completos. Não substitui sínteses existentes, não aprova e não chama a IA.'),controleAtualizacao(pendentes),ajudaPort('Aprovar estratégia',abrirAprovacao,'Confira blocos, fontes, teses e portfólio antes de publicar a estratégia; não dispara mensagens.',faltaSintese?'btn ghost':'btn'));
  if([...Object.values(state.working.mlv),...Object.values(state.working.challenger)].some(b=>b.sintese&&b.pendencia==='Fonte retirada da lista ativa. Revise o conteúdo consolidado antes de aprovar.'))actions.append(ajudaPort('Recompor blocos afetados sem IA',()=>run(()=>prepararRascunhoDocumental(true)),'Apenas com sua confirmação, recompõe blocos com fontes retiradas usando os documentos temáticos ativos. Revisões anteriores e checkpoints preservados.'));
  next.append(actions);root.append(next);
  const port=card('Portfólio de campanhas prioritárias','Seis propostas por segmento, ordenadas por potencial comercial. Aprovar o portfólio não ativa todas as campanhas: escolha os conteúdos que deseja produzir na Central de criação.');
  const grupos=new Map();for(const g of portfolio)grupos.set(grupoChave(g.nome),g.nome);
  for(const c of catalogo){const n=c.segmento_sugerido;if(n&&!grupos.has(grupoChave(n)))grupos.set(grupoChave(n),n);}
  grupos.set(grupoChave(semSegmento),semSegmento);
  const nomes=[...grupos.values()];if(!nomes.includes(state.visaoSegmento))state.visaoSegmento=nomes[0];
  const filtros=e('div','','es-port-filters'),n=state.visaoSegmento,g=portfolio.find(g=>grupoChave(g.nome)===grupoChave(n));
  filtros.append(ajuda(field('Consultar segmento',select(nomes.map(n=>[n,n]),n,x=>{state.visaoSegmento=x;render();})),'Consultar segmento','Mostra as prioridades e oportunidades do segmento selecionado.'));
  if(n===semSegmento)filtros.append(ajuda(field('Segmento para analisar',input(state.novoSegmento||'',x=>state.novoSegmento=x,'Ex.: Redes educacionais')),'Segmento para analisar','Informe o nome público do mercado que deseja investigar; não inclua dados privados da empresa.'));
  const propor=ajudaPort('Propor seis campanhas com IA',()=>run(proporPrioridades),'Pesquisa fontes públicas do segmento quando necessário e cruza dores, soluções, benefícios e personas. Entrega seis propostas em rascunho, sem gerar ou enviar materiais. Reutiliza pesquisa recente.','btn');propor.disabled=!state.iaAtiva||!Object.values(state.working.mlv).some(b=>!bloqueioAprovacaoBloco(b,state.working));filtros.append(propor);
  port.append(filtros,e('p',(g?.campanhas.length||0)+' / '+LIMITE_CAMPANHAS_SEGMENTO+' prioridades neste segmento','es-port-count'));
  const pesquisa=(state.working.portfolio?.pesquisas||[]).find(x=>grupoChave(x.segmento)===grupoChave(n));
  if(pesquisa){const fonte=e('details');fonte.append(e('summary',pesquisa.estado==='concluida'?'Pesquisa de mercado · '+pesquisa.fontes.length+' fontes públicas':pesquisa.estado==='sem_fontes'?'Pesquisa sem fontes confirmadas':'Pesquisa indisponível — hipóteses internas'));fonte.append(e('p','Consultado em '+dataBR(pesquisa.consultado_em)+'. '+(pesquisa.motivo||'Evidência setorial, não comprovação de dor em cada cliente.'),'small muted'));for(const x of pesquisa.fontes){const a=e('a',x.titulo);a.href=x.url;a.target='_blank';a.rel='noopener noreferrer';fonte.append(a,e('p',x.publicacao+' · '+x.resumo,'small muted'));}port.append(fonte);}
  if(g&&g.campanhas.length<LIMITE_CAMPANHAS_SEGMENTO)port.append(e('p','Portfólio incompleto. Use Propor seis campanhas com IA para preparar as oportunidades restantes.','small muted'));
  const cards=e('div','','es-port-cards');
  for(const [i,p] of (g?.campanhas||[]).entries()){
   const c=porId.get(p.id);if(!c){cards.append(e('p',p.id+' — fonte indisponível; revise antes de aprovar.'));continue;}
   const tile=e('article','','es-port-tile');const top=e('div','','es-port-tile-head');top.append(e('span',String(i+1).padStart(2,'0'),'es-port-rank'),e('span',c.id,'es-port-code'));tile.append(top,e('h3',c.titulo_exibicao));if(p.potencial)tile.append(e('p','Potencial: '+p.potencial+' · '+(c.descoberta?'Oportunidade descoberta (hipótese)':'Proposta comercial a validar'),'small muted'));
   for(const [label,valor] of [['Dor do cliente',p.dor],['Solução',p.solucao],['Benefícios esperados',p.beneficios],['Diferenciais',p.diferenciais],['Valor agregado',p.valor],['Personas',p.personas],['Resultado buscado',p.resultado]])if(valor)tile.append(e('h4',label),e('p',valor));
   const racional=e('details','','es-port-detail');racional.append(e('summary','Por que priorizar? Tese Challenger e evidências'),e('p',p.justificativa));if(p.tese)racional.append(e('h4','Tese Challenger'),e('p',p.tese));if(p.confirmar)racional.append(e('h4','O que confirmar'),e('p',p.confirmar));for(const url of p.fontes_mercado||[]){const x=(p.evidencias_mercado?.fontes||pesquisa?.fontes||[]).find(f=>f.url===url);if(x){const a=e('a',x.titulo);a.href=x.url;a.target='_blank';a.rel='noopener noreferrer';racional.append(a,e('p',x.publicacao,'small muted'));}}racional.append(detalheCampanha(c));tile.append(racional);
   const row=e('div','','es-row');row.append(ajudaPort('Editar prioridade',()=>abrirPrioridade(c,g.nome,p),'Altera segmento, justificativa e resultado no rascunho.'));
   if(i>0)row.append(ajudaPort('Subir',()=>run(()=>modificarPrioridade(g.nome,p.id,-1)),'Move a campanha uma posição acima.'));
   if(i<g.campanhas.length-1)row.append(ajudaPort('Descer',()=>run(()=>modificarPrioridade(g.nome,p.id,1)),'Move a campanha uma posição abaixo.'));
   row.append(ajudaPort('Retirar do plano',()=>run(()=>modificarPrioridade(g.nome,p.id,0)),'Retira somente a prioridade; conhecimento e histórico continuam na biblioteca.'));tile.append(row);cards.append(tile);
  }if(!g?.campanhas.length)cards.append(e('p','Nenhuma prioridade definida neste segmento. Use a proposta com IA ou escolha uma oportunidade na biblioteca.','es-port-empty'));port.append(cards);root.append(port);
  const biblioteca=card('Biblioteca de oportunidades','Campanhas ainda não priorizadas não são campanhas ativas. Consulte, compare e aproveite as fontes sem perder informações.');
  const disp=catalogo.filter(c=>!selecionadas.has(c.id)&&(!c.segmento_sugerido||grupoChave(c.segmento_sugerido)===grupoChave(n))),d=e('details');d.append(e('summary','Ver oportunidades de '+n+' ('+disp.length+')'));
  if(!disp.length)d.append(e('p','Nenhuma outra oportunidade identificada neste segmento.'));
  for(const c of disp){const item=e('article','','es-port-library-row'),info=e('div');info.append(e('h4',c.titulo_exibicao),e('p',c.id+' · '+c.teses+' tese(s) · '+c.itens+' informações','small muted'),detalheCampanha(c));item.append(info,ajudaPort('Priorizar campanha',()=>abrirPrioridade(c,n===semSegmento?'':n),'Adiciona a oportunidade ao portfólio somente após justificar prioridade e segmento.'));d.append(item);}biblioteca.append(d);
  biblioteca.append(e('p',(catalogo.length-selecionadas.size)+' oportunidades preservadas em todos os segmentos. '+a.semVinculo+' teses sem vínculo individual permanecem na Biblioteca de teses.','small muted'),ajudaPort('Organizar conhecimento sem IA',()=>run(organizarConhecimento),'Recupera vínculos documentais explícitos; não apaga documentos nem chama a IA.'));
  root.append(biblioteca);
  const suporte=e('section','','es-port-support');suporte.append(e('h3','Fundamentação e revisão'),e('p','Acesse os documentos e as evidências quando precisar aprofundar a decisão.','small muted'),revisaoFontes());root.append(suporte);
 }

 function revisaoFontes(){
 const painel=e('details');painel.append(e('summary','Revisar documentos'));
 for(const d of state.docs){
 const r=card(d.titulo);const k=state.working.conhecimento[d.id],proc=state.working.processamento.documentos[d.id],avaliacao=proc?avaliarDocumento(state.working,d.id,proc.total):null;
 if(k){
 const valid=e('input');valid.type='checkbox';valid.checked=k.validado;valid.disabled=!proc?.completo||!avaliacao?.ok;valid.addEventListener('change',()=>{k.validado=valid.checked;mark();});r.append(field('Validar conhecimento para a estratégia',valid));
 const detalhes=e('details');detalhes.append(e('summary','Conhecimento extraído'));for(const item of k.itens){const z=card([item.campanha,item.codigo,item.tema].filter(Boolean).join(' · '),item.categoria+' · '+item.tipo);z.append(e('p',item.texto));for(const ev of item.evidencias)z.append(e('p','Fonte literal: '+ev.trecho,'small muted'));detalhes.append(z);}r.append(detalhes);
 }
 add(r,btn('Consultar texto',()=>run(async()=>{const a=await q('documentos',{id:d.id,limit:1});check();if(!a.length)throw Error('Documento não encontrado.');state.consulta={titulo:a[0].titulo,texto:a[0].texto};}),'btn ghost'),btn('Baixar original',()=>run(()=>baixar(d.id)),'btn ghost'));
 if(proc?.fim>0)r.append(btn('Reanalisar documento',()=>{if(globalThis.confirm('Reanalisar todo o documento? Isso pode consumir novos créditos de IA.'))run(()=>analisarLote([d.id],true));},'btn ghost'));painel.append(r);
 }
 if(state.working.documentos_removidos.length){const retirados=e('details');retirados.append(e('summary','Documentos retirados ('+state.working.documentos_removidos.length+')'));for(const id of state.working.documentos_removidos){const titulo=state.removidos?.find(d=>d.id===id)?.titulo||state.working.conhecimento[id]?.titulo||'Documento '+id;retirados.append(add(e('div','','es-row'),e('span',titulo),btn('Restaurar',()=>run(async()=>{if(!globalThis.confirm('Restaurar este documento à lista ativa? Nenhuma aprovação será realizada.'))return;if(state.dirty)await save('rascunho');else await load(true);state.working=restaurarDocumentoAtivo(state.working,id);mark();await save('rascunho');show('Documento restaurado. Revise as informações antes de aprovar.');}),'btn ghost')));}painel.append(retirados);}
 const out=e('div');out.dataset.esArquivos='1';for(const f of state.arquivos||[])out.append(btn('Baixar '+f.nome,()=>run(async()=>{const b=await nuvem.estrategiaArquivo(f.caminho);check();const u=URL.createObjectURL(b),a=e('a');a.href=u;a.download=f.nome;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);}),'btn ghost'));painel.append(out);
 if(state.consulta){const leitura=card(state.consulta.titulo);const texto=e('pre',state.consulta.texto);texto.style.whiteSpace='pre-wrap';add(leitura,texto,btn('Fechar consulta',()=>{state.consulta=null;render();},'btn ghost'));painel.append(leitura);}
 if(state.arquivos?.length||state.consulta)painel.open=true;return painel;
 }
 function irEtapa(id){
 const etapas=roteiroCanal(state.canalPlaybook||'linkedin'),i=etapas.findIndex(x=>x.id===id);if(i<0)return;state.roteiroEtapa=i;render();queueMicrotask(()=>root.querySelector('.es-step-detail')?.scrollIntoView({block:'start'}));
 }
 function acaoPendencia(escolhida){
 const alvo=state.playbookAlvo,ids=listarCampanhas(state.oficial?.conteudo).map(x=>x.id),versoes=state.actions.filter(a=>a.conteudo?.campanha_id===alvo&&a.conteudo?.campanha);
 const motivo=pendenciaCampanha({alvo,oficial:state.oficial,ids,escolhida,versoes});
 const b=(titulo,fn,desc)=>ajuda(btn(titulo,fn),titulo,desc);
 if(motivo==='sem-campanha')return {texto:'Nenhuma campanha foi identificada. Confira os documentos e a estratégia comercial.',botao:b('Revisar documentos',()=>run(()=>mudarAba('atas')),'Abre os documentos da empresa.')};
 if(motivo==='estrategia'||motivo==='fora-estrategia')return {texto:motivo==='estrategia'?'A estratégia comercial ainda não foi aprovada.':'Esta campanha ainda não consta da estratégia aprovada.',botao:b('Revisar e aprovar estratégia',()=>run(()=>mudarAba('visao')),'Abre a Visão estratégica para conferir e aprovar os conteúdos.')};
 if(motivo==='selecionar-aprovado')return {texto:'Há uma versão aprovada desta campanha disponível.',botao:b('Usar campanha aprovada',()=>{state.materialSelecionado=versoes.find(a=>campanhaOperacional(a,state.oficial,ids)).id;render();},'Seleciona a versão já aprovada, sem gerar ou aprovar novamente.')};
 if(motivo==='gerar'){
  const botao=b(state.iaAtiva?'Gerar campanha — preparar plano':'Configurar IA da empresa',()=>{if(!state.iaAtiva){location.hash='#/dados';return;}run(async()=>{await gerar('campanha',{objetivo:'Desenvolver campanha '+alvo,campanha:alvo,revisao:state.oficial.revisao});state.revisarCampanha=true;});},'Gera o plano da campanha usando a estratégia aprovada e a IA própria da empresa.');
  return {texto:state.iaAtiva?'Prepare o plano da campanha escolhida. O IaD organiza empresas-alvo, cargos, critérios A/B/C, argumentos e diretrizes de mensagens a partir da estratégia aprovada. Isso não importa leads nem dispara mensagens.':'Falta gerar o plano desta campanha. Para isso, configure a chave de IA própria da empresa.',botao};
 }
 if(motivo==='revisar')return {texto:'O plano desta campanha está pronto para revisão, mas ainda não foi aprovado.',botao:b('Revisar e aprovar campanha',()=>{state.revisarCampanha=true;render();queueMicrotask(()=>root.querySelector('[data-es-revisar-campanha]')?.scrollIntoView({block:'start'}));},'Abre o plano da campanha para conferência e aprovação.')};
 return null;
 }
 async function prepararProspeccao({atualizar=false}={}){
 const oficial=state.oficial,ctx=contextoProspeccao(oficial?.conteudo,state.playbookAlvo);if(!oficial||!ctx)throw Error('Selecione uma campanha aprovada na Visão estratégica.');
 const revisao=oficial.revisao,segmento=ctx.segmento,id=ctx.id;
 const escolhido=state.actions.find(a=>a.id===state.materialSelecionado&&a.conteudo?.campanha_id===id&&campanhaOperacional(a,oficial,[id]));const briefingId=escolhido?.id||'';
 const p={title:'Preparar prospecção',label:ctx.titulo,done:0,running:true,status:'Consultando pesquisa existente…',etapas:['Identificar empresas reais do segmento','Cruzar cases, dores, soluções e personas','Salvar filtros e orientações','Disponibilizar resultado']};
 const passo=(n,status)=>{p.done=n;p.status=status;desenharCriacao();};state.criando=p;desenharCriacao();
 try{
  const anteriores=await q('acoes',{tipo:'consulta',revisao,prospeccao_segmento:segmento,order:'criado_em.desc',limit:100});check();
  const salvo=anteriores.find(a=>a.conteudo?.prospeccao_v===1&&a.conteudo.prospeccao_etapa==='filtros'&&a.conteudo.campanha_id===id&&(a.conteudo.briefing_id||'')===briefingId);
  if(salvo&&!atualizar){state.prospeccaoSalva=salvo;state.filtrosDiretos=null;p.running=false;passo(4,'Prospecção existente recuperada. Nenhuma chamada de IA necessária.');return;}
  let pesquisa=atualizar?null:anteriores.find(a=>a.conteudo?.prospeccao_v===1&&a.conteudo.prospeccao_etapa==='mercado');
  if(!pesquisa){
   passo(0,'Pesquisando empresas em fontes públicas…');
   const z=await ia({acao:'pesquisar_alvos',campanha:id,revisao});check();if(Number(z.revisao)!==Number(revisao)||z.conteudo?.segmento!==segmento||z.conteudo?.prospeccao_etapa!=='mercado')throw Error('Pesquisa não confirmada.');
   const rows=await insert('acoes',{tipo:'consulta',revisao,conteudo:z.conteudo});check();if(!rows?.[0])throw Error('Pesquisa não gravada.');pesquisa=rows[0];state.actions.unshift(pesquisa);
  }
  passo(1,'Relacionando as empresas ao case e à campanha; preparando critérios e cargos…');
  const z=await ia({acao:'preparar_prospeccao',campanha:id,revisao,pesquisa_id:pesquisa.id,...(briefingId?{briefing_id:briefingId}:{})});check();if(Number(z.revisao)!==Number(revisao)||z.conteudo?.campanha_id!==id||z.conteudo?.segmento!==segmento||z.conteudo?.prospeccao_etapa!=='filtros'||!z.conteudo.prospeccao)throw Error('Prospecção não confirmada.');
  passo(2,'Salvando a prospecção da campanha…');const rows=await insert('acoes',{tipo:'consulta',revisao,conteudo:z.conteudo});check();if(!rows?.[0])throw Error('Filtros não gravados.');
  state.prospeccaoSalva=rows[0];state.actions.unshift(rows[0]);state.filtrosDiretos=null;p.running=false;passo(4,'Empresas, perfil, personas e filtros disponíveis.');show('Prospecção preparada e salva. Nenhuma mensagem foi enviada.');
 }catch(err){p.running=false;p.error=String(err?.message||'Falha na prospecção.');desenharCriacao();throw err;}
 }
 function renderPesquisaOperacional(etapa){
 const seguir=(titulo,id)=>ajuda(btn(titulo,()=>irEtapa(id)),titulo,'Abre a atividade indicada, sem executar ações externas.');
 const p=card(etapa==='pesquisa'?'Perfil de empresa e lead buscado':'Como coletar os leads');
 if(etapa==='perfis'){
  p.append(e('p','Use o perfil do MLV para pesquisar as empresas e os profissionais. Exporte o CSV original da sua ferramenta autorizada.'));
  const link=ajuda(e('a','Abrir Sales Navigator','btn ghost'),'Sales Navigator','Abre a ferramenta externa em outra aba.');link.href='https://www.linkedin.com/sales/';link.target='_blank';link.rel='noopener noreferrer';
  p.append(link,seguir('Importar meu CSV','download'));return p;
 }
 const oficial=state.oficial,ctx=contextoProspeccao(oficial?.conteudo,state.playbookAlvo),dados=filtrosProspeccaoMLV(oficial?.conteudo||state.working,state.playbookAlvo,{somenteAprovado:!!oficial}),blocos=dados.blocos;
 const escolhido=state.actions.find(a=>a.id===state.materialSelecionado&&a.conteudo?.campanha_id===state.playbookAlvo&&campanhaOperacional(a,oficial,[state.playbookAlvo]));const briefingId=escolhido?.id||'';if(escolhido){const c=escolhido.conteudo.campanha;dados.personas=['A','B','C'].map(k=>k+' · '+c.personas[k]).join('\n');dados.criterios=[c.exclusoes];}
 const salvo=[state.prospeccaoSalva,...state.actions].find(a=>a&&Number(a.revisao)===Number(oficial?.revisao)&&a.conteudo?.prospeccao_v===1&&a.conteudo.prospeccao_etapa==='filtros'&&a.conteudo.campanha_id===state.playbookAlvo&&a.conteudo.segmento===ctx?.segmento&&(a.conteudo.briefing_id||'')===briefingId),pros=salvo?.conteudo?.prospeccao;
 if(ctx)p.append(e('p','Segmento: '+ctx.segmento),e('p','Campanha: '+ctx.titulo),e('p','Dor a investigar: '+(ctx.prioridade.dor||'Conforme estratégia aprovada.')));
 if(pros){
  p.append(e('h4','Empresas de referência para prospecção'));
  if(pros.referencia_case)p.append(e('p',pros.referencia_case));
  if(!pros.empresas.length){p.append(e('p','Pesquisa pública sem empresas confirmadas. Os critérios abaixo derivam da estratégia; não são uma lista de empresas pesquisadas.'));const retry=ajuda(btn('Pesquisar empresas novamente',()=>run(()=>prepararProspeccao({atualizar:true})),'btn ghost'),'Pesquisar empresas novamente','Nova pesquisa pública e análise da campanha usando a IA da empresa. O resultado anterior permanece no histórico.');retry.disabled=!state.iaAtiva;p.append(retry);}
  for(const x of pros.empresas){const z=e('section','','es-card'),a=ajuda(e('a',x.nome),'Fonte de mercado','Abre a página pública que sustenta o exemplo.');const u=urlPublica(x.url);if(u){a.href=u;a.target='_blank';a.rel='noopener noreferrer';}z.append(a,e('p',x.caracteristicas),e('p','Aderência: '+x.aderencia),e('p','Confirmar: '+x.qualificar,'small muted'));p.append(z);}
  p.append(e('h4','Características das empresas'));for(const x of pros.caracteristicas)p.append(e('p',x.criterio+': '+x.orientacao));
  p.append(e('h4','Quem procurar'));for(const x of pros.personas)p.append(e('p',x.classe+' · '+x.cargos.join(', ')),e('p',x.responsabilidade+' | Dor: '+x.dor+' | Indicador: '+x.indicador,'small'));
  dados.empresas=expressaoProspeccao(pros.termos_empresas);dados.cargos=expressaoProspeccao(pros.personas.flatMap(x=>x.cargos));
  dados.campos=[{campo:'Setores',valor:pros.setores.join(', ')},{campo:'Localização da empresa',valor:pros.localizacao},{campo:'Porte / funcionários',valor:pros.porte},{campo:'Tecnologia / ERP',valor:pros.tecnologia}];dados.criterios=pros.exclusoes?[pros.exclusoes]:[];
 }else if(ctx){const preparar=ajuda(btn('Pesquisar empresas e preparar filtros',()=>run(prepararProspeccao)),'Preparar prospecção','Pesquisa empresas públicas e usa case, dores, soluções e personas aprovados. Usa a IA da empresa somente quando não houver resultado salvo nesta revisão.');preparar.disabled=!state.iaAtiva;p.append(preparar,e('p','Os filtros abaixo são iniciais; prepare a prospecção para obter exemplos reais de empresas e perfis por responsabilidade.','small muted'));}
 p.append(e('p',oficial?(escolhido?'Fonte: briefing aprovado e MLV · revisão ':'Fonte: MLV e personas da campanha aprovada · revisão ')+oficial.revisao:'Rascunho: MLV e personas da campanha em revisão. Confira antes de usar.','small muted'));
 const chave=[oficial?.revisao||'rascunho',state.playbookAlvo,dados.empresas,dados.cargos].join('|');
 if(state.filtrosDiretos?.chave!==chave)state.filtrosDiretos={chave,empresas:dados.empresas,cargos:dados.cargos};
 const filtro=(titulo,rotulo,k,desc)=>{
  const box=e('section','','es-card');box.append(ajuda(e('h4',titulo),titulo,desc));
  const controle=area(state.filtrosDiretos[k],x=>{state.filtrosDiretos[k]=x;copiar.disabled=!x.trim();},3);
  controle.setAttribute('aria-label',rotulo);controle.placeholder='Informe os termos de pesquisa, se necessário';
  const copiar=ajuda(btn('Copiar '+(k==='empresas'?'filtro de empresas':'filtro de cargos'),()=>run(async()=>{await navigator.clipboard.writeText(controle.value.trim());show('Filtro copiado.');}),'btn ghost'),'Copiar filtro',desc);
  copiar.disabled=!controle.value.trim();box.append(ajuda(field(rotulo,controle),rotulo,desc),copiar);return box;
 };
 if(!blocos.length)p.append(e('p','O MLV ainda não contém perfil disponível. Você pode preencher as buscas manualmente ou consultar o MLV.'),btn('Consultar MLV',()=>run(()=>mudarAba('mlv')),'btn ghost'));
 p.append(e('p','Copie as expressões para os campos indicados no Sales Navigator. São termos iniciais de busca, editáveis; não é necessário preparar um plano nem chamar a IA.'));
 const empresas=filtro('01 · Pesquisar empresas','Palavras-chave de empresas','empresas','No Sales Navigator, abra Filtros de contas e use a busca por palavras-chave. Confira o setor e os critérios de qualificação.');
 for(const x of dados.campos)empresas.append(e('p',x.campo+': '+(x.valor||'Não restringir — sem definição explícita para este segmento.'),'small'));
 p.append(empresas);
 const cargos=filtro('02 · Pesquisar profissionais','Cargo atual','cargos','Em Filtros de leads, use Cargo atual e restrinja a busca às empresas selecionadas. Os termos vêm das personas da campanha.');
 if(!dados.personas&&!pros)cargos.append(e('p','A campanha ainda não tem personas especificadas. Informe os cargos que deseja pesquisar; nenhuma classificação foi presumida.','small muted'));
 p.append(cargos);
 if(pros){
 const extra=(titulo,exp)=>{const z=e('section','','es-card');const a=area(exp,x=>{copy.disabled=!x.trim();},2),copy=ajuda(btn('Copiar '+titulo,()=>run(async()=>{await navigator.clipboard.writeText(a.value.trim());show('Filtro copiado.');}),'btn ghost'),titulo,'Copia esta pesquisa independente; execute cada parte separadamente.');z.append(ajuda(field(titulo,a),titulo,'Busca independente limitada a 15 operadores booleanos.'),copy);p.append(z);};
 const partesEmp=expressoesProspeccao(pros.termos_empresas);partesEmp.slice(1).forEach((x,i)=>extra('empresas — parte '+(i+2),x));
 const partesCargos=expressoesProspeccao(pros.personas.flatMap(x=>x.cargos));partesCargos.slice(1).forEach((x,i)=>extra('cargos — parte '+(i+2),x));
 for(const classe of ['A','B','C']){const xs=pros.personas.filter(x=>x.classe===classe).flatMap(x=>x.cargos),partes=expressoesProspeccao(xs);for(const [i,exp] of partes.entries()){const label='cargos '+classe+(partes.length>1?' — parte '+(i+1):'');p.append(ajuda(btn('Copiar '+label,()=>run(async()=>{await navigator.clipboard.writeText(exp);show('Filtro de cargos copiado.');}),'btn ghost'),label,'Copia uma pesquisa independente de perfis desta prioridade.'));}}
 }
 if(dados.criterios.length||dados.personas||blocos.length){const detalhes=e('details');detalhes.append(e('summary','Conferir critérios e fontes da pesquisa'));
  for(const x of dados.criterios)detalhes.append(e('p',x));
  if(dados.personas)detalhes.append(e('h4','Personas da campanha'),e('p',dados.personas));
  for(const bloco of blocos){detalhes.append(e('h4',bloco.titulo));const lista=e('ul','','es-simple-list');for(const linha of bloco.linhas)lista.append(e('li',linha));detalhes.append(lista);}
  p.append(detalhes);}
 const link=ajuda(e('a','Abrir Sales Navigator','btn ghost'),'Sales Navigator','Abre a ferramenta externa; nenhuma pesquisa é executada automaticamente.');link.href='https://www.linkedin.com/sales/';link.target='_blank';link.rel='noopener noreferrer';p.append(link);
 p.append(seguir('Ir para coleta de perfis','perfis'));return p;
 }
 function renderRoteiro(escolhida,operacional,arquivosLocais){
 const canal=state.canalPlaybook||'linkedin',etapas=roteiroCanal(canal),i=Math.min(etapas.length-1,Math.max(0,state.roteiroEtapa||0)),etapa=etapas[i],x=escolhida?.conteudo?.campanha;
 const linkedin=canal==='linkedin';
 if(linkedin&&operacional&&!state.roteiroAvancado){const c=card('Preparar campanha LinkedIn','Da planilha ao arquivo de produção. Siga a próxima ação.');const lote=e('section','','es-lote-panel');c.append(lote);queueMicrotask(()=>{if(lote.isConnected&&valido())void montarLote({root:lote,usuario,briefing:escolhida,ia,valido,nuvem,arquivosLocais,etapa:'download',unificado:true,iaDisponivel:state.iaAtiva,segmento:contextoProspeccao(state.oficial?.conteudo,state.playbookAlvo)?.segmento||state.visaoSegmento||'',permitirLegado:(state.oficial?.conteudo?.portfolio?.segmentos||[]).filter(g=>g.campanhas.some(c=>c.id===state.playbookAlvo)).length===1,logEvento:log});});const d=e('details','','es-block');d.append(e('summary','Pesquisa de leads, resultados e ferramentas avançadas'),ajuda(btn('Abrir roteiro avançado',()=>{state.roteiroAvancado=true;state.roteiroEtapa=0;render();},'btn ghost'),'Roteiro avançado','Abre pesquisa, retorno e controles individuais existentes. A campanha é preservada.'));c.append(d);return c;}
 const c=card('Sugestão de roteiro — '+tituloCanal(canal),linkedin?'Acompanhe a campanha e siga a próxima ação indicada em cada etapa.':'Abra uma etapa para ver o que fazer, o resultado esperado e o que ainda falta.');
 if(linkedin&&operacional)c.append(ajuda(btn('Voltar ao fluxo simplificado',()=>{state.roteiroAvancado=false;render();},'btn ghost'),'Fluxo simplificado','Retoma a próxima ação real da campanha, sem alterar os dados.'));
 c.classList.add('es-route-card');const flow=e('ol','','es-flow'+(linkedin?' es-fases-linkedin':''));flow.setAttribute('aria-label',linkedin?'Fases do LinkedIn':'Etapas do roteiro');
 const fases=fasesRoteiro(canal),faseIndex=fases.findIndex(f=>f.indices.includes(i)),fase=fases[faseIndex];
 // A navegação não é progresso: selecionar uma fase não significa concluí-la.
 const escolher=(j,classe,indice)=>{state.roteiroEtapa=j;render();root.querySelector(classe+'[data-roteiro-nav="'+indice+'"]')?.focus({preventScroll:true});};
 const icones={search:'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm6-2 4 4',sheet:'M6 3h9l4 4v14H6z M14 3v5h5 M9 12h7 M9 15h7 M9 18h7',message:'M21 11a8 8 0 0 1-8 8H8l-5 3 1.5-6A8 8 0 0 1 11 3h2a8 8 0 0 1 8 8Z M8 9h8 M8 13h6',chart:'M4 3v17h17 M8 16l4-5 4 2 5-7'};
 fases.forEach((item,j)=>{const li=e('li'),ativo=j===faseIndex,numero=String(j+1).padStart(2,'0'),nome=numero+' · '+item.titulo;
 const b=ajuda(btn(linkedin?'':nome,()=>escolher(ativo?i:item.indices[0],'.es-step',j),'es-step'),item.titulo,item.descricao+' Entrega: '+item.entrega+'.');b.setAttribute('aria-pressed',String(ativo));b.setAttribute('aria-label',nome);b.dataset.roteiroNav=String(j);
 if(linkedin){const topo=e('span','','es-phase-top'),ico=document.createElementNS('http://www.w3.org/2000/svg','svg');ico.setAttribute('viewBox','0 0 24 24');ico.setAttribute('aria-hidden','true');ico.setAttribute('class','es-phase-icon');const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',icones[item.icone]);path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','1.7');path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');ico.append(path);topo.append(ico,e('span',numero,'es-phase-number'));b.append(topo,e('span',item.titulo,'es-phase-title'),e('span',item.descricao,'es-phase-description'),e('span',ativo?'Fase selecionada':item.ids.length+' '+(item.ids.length===1?'atividade':'atividades'),'es-phase-state'));}
 li.append(b);flow.append(li);});c.append(flow);
 const d=e('section','','es-step-detail');
 if(linkedin){const head=e('div','','es-phase-heading');head.append(e('span','FASE '+(faseIndex+1)+' DE 4','es-phase-kicker'),e('h3',fase.titulo),e('p',fase.descricao));d.append(head);const atividades=e('div','','es-activity-nav');atividades.setAttribute('role','group');atividades.setAttribute('aria-label','Atividades desta fase');
 for(const j of fase.indices){const a=etapas[j],ativo=j===i,b=ajuda(btn(a.titulo,()=>escolher(j,'.es-activity',j),'es-activity'),a.titulo,a.orientacao+' Entrega: '+a.entrega+'.');b.dataset.roteiroNav=String(j);b.setAttribute('aria-pressed',String(ativo));atividades.append(b);}d.append(atividades,e('h4',etapa.titulo,'es-activity-title'));}
 else d.append(e('h3',etapa.titulo));
 d.append(e('p',etapa.orientacao),e('p','Resultado esperado: '+etapa.entrega,'es-delivery'));
 const aba=(t,id)=>ajuda(btn(t,()=>run(()=>mudarAba(id)),'btn ghost'),t,'Abre a área existente do IaD. O roteiro não executa ações externas.');
 const link=(t,href)=>{const a=ajuda(e('a',t,'btn ghost'),t,'Abre a funcionalidade existente. Nenhum conteúdo será enviado automaticamente.');a.href=href;return a;};
 if(etapa.acao==='editorial'){
  if(!operacional){const falta=acaoPendencia(escolhida);if(falta)d.append(e('p',falta.texto),falta.botao);if(x?.posts){const pre=e('details');pre.append(e('summary','Consultar os temas documentados'));for(const p of x.posts)pre.append(e('p',p.id+' · '+p.tema));d.append(pre);}}else{const painel=e('section','','es-card es-post-panel');c.append(painel);queueMicrotask(()=>{if(painel.isConnected&&valido())void montarPosts({root:painel,usuario,briefing:escolhida,oficial:state.oficial,etapa:etapa.id,nuvem,ia,valido,arquivosLocais,navegar:irEtapa,iaDisponivel:state.iaAtiva,provedor:state.iaProvedor,radar:()=>run(()=>mudarAba('radar'))});});}
 }
 if(etapa.acao==='pesquisas'&&canal!=='linkedin'){
  if(validarCampanha(x)){d.append(e('p','ICP: '+x.icp),e('p','Exclusões: '+x.exclusoes));for(const k of ['A','B','C'])d.append(e('p','Persona '+k+': '+x.personas[k]));for(const p of x.pesquisas){const q=e('details');q.append(e('summary',p.codigo+' · '+p.campo),e('p',p.expressao),e('p',p.filtros),btn('Copiar '+p.codigo,()=>run(()=>navigator.clipboard.writeText(p.expressao)),'btn ghost'));d.append(q);}if(!operacional)d.append(e('p','Pesquisa em revisão: confira e aprove antes de utilizar.','small muted'));}
  else d.append(e('p','Gere e revise o briefing para obter os filtros desta campanha.'));
 }
 if(etapa.acao==='prompts'||etapa.acao==='material'){
  if(validarCampanha(x)){for(const p of promptsRoteiro(x,canal)){const q=e('details');q.append(e('summary',p.id+' · '+p.tema),e('p',p.funcao),e('p',p.formato),btn('Copiar prompt',()=>run(()=>navigator.clipboard.writeText(p.prompt)),'btn ghost'));d.append(q);}}
  if(etapa.acao==='material'){
   let fichaSelecionada=null;
   if(operacional&&canal!=='post'){
    const fichas=e('details','','es-block'),res=e('div'),seletor=e('select'),busca=e('input');fichas.append(e('summary','Personalizar com ficha de lead do lote'),e('p','Opcional: selecione um profissional deste briefing. Sem seleção, o material será geral da campanha. Nenhum contato será enviado.'));busca.placeholder='Nome, empresa ou cargo';busca.setAttribute('aria-label','Buscar ficha individual');seletor.setAttribute('aria-label','Ficha individual do material');let candidatos=[];
    const filtrar=()=>{const termo=busca.value.toLocaleLowerCase('pt-BR');const filtrados=candidatos.filter(x=>[x.profissional.nome,x.conta.empresa,x.profissional.cargo].join(' ').toLocaleLowerCase('pt-BR').includes(termo));seletor.replaceChildren();const vazio=e('option','Material geral da campanha');vazio.value='';seletor.append(vazio);for(const f of filtrados.slice(0,100)){const o=e('option',f.profissional.nome+' · '+f.conta.empresa+' · '+f.decisao.classe);o.value=f.profissional.id;seletor.append(o);}seletor.value='';fichaSelecionada=null;res.textContent=filtrados.length+' ficha(s) encontradas; até 100 exibidas por busca.';};
    const carregar=btn('Consultar fichas deste briefing',async()=>{if(carregar.disabled||!valido()||!fichas.isConnected)return;carregar.disabled=true;fichaSelecionada=null;seletor.disabled=true;let db;try{res.textContent='Consultando lote local…';db=await openLinkedInQueue();const scope={userId:usuario.id,tenantId:usuario.tenantId,role:'gestor-estrategia-lote',ownerFilter:escolhida.id},meta=await metaOf(db,scope);candidatos=[];if(meta?.campaign&&meta.briefingId===escolhida.id&&meta.campanhaId===escolhida.conteudo.campanha_id&&Number(meta.revisao)===Number(escolhida.revisao)){let linha=0;while(true){check();if(!fichas.isConnected)return;const rows=await pageOf(db,scope,meta.campaign,linha,100);if(!rows.length)break;for(const r of rows){if(!classificacaoAtual(r)||!['A','B','C'].includes(r.classificacao?.classe))continue;const f=fichaMestreLote(r,meta.header,{tenant_id:usuario.tenantId,briefing_id:escolhida.id,campanha_id:meta.campanhaId,revisao:escolhida.revisao},meta);if(f)candidatos.push(f);}linha=rows.at(-1).linha+1;}}check();if(fichas.isConnected)filtrar();}catch(err){if(fichas.isConnected)res.textContent=err.message||'Consulta local indisponível.';}finally{db?.close();if(fichas.isConnected){carregar.disabled=false;seletor.disabled=false;}}},'btn ghost');
    busca.addEventListener('input',filtrar);seletor.addEventListener('change',()=>{fichaSelecionada=candidatos.find(x=>x.profissional.id===seletor.value)||null;res.textContent=fichaSelecionada?'Potencial '+fichaSelecionada.decisao.classe+' · '+fichaSelecionada.decisao.liberacao+' · '+fichaSelecionada.historico.restricao:'Material geral da campanha.';});
    const copias=clienteCopias(nuvem,usuario,escolhida),listaCopias=e('select');listaCopias.setAttribute('aria-label','Cópia compartilhada de fichas');let registros=[];
    const consultarCopias=btn('Consultar fichas compartilhadas',async()=>{if(!valido()||!fichas.isConnected||consultarCopias.disabled)return;consultarCopias.disabled=true;try{registros=await copias.listar();check();if(!fichas.isConnected)return;listaCopias.replaceChildren();for(const r of registros){const o=e('option',String(r.criado_em||'')+' · '+(r.manifesto?.linhas||0)+' leads');o.value=r.id;listaCopias.append(o);}res.textContent=registros.length+' cópia(s) disponível(is); escolha uma versão.';}catch(err){res.textContent=err.message||'Consulta indisponível.';}finally{consultarCopias.disabled=false;}},'btn ghost');
    const recuperar=btn('Consultar fichas da cópia selecionada',async()=>{if(!valido()||!fichas.isConnected||recuperar.disabled)return;const registro=registros.find(r=>r.id===listaCopias.value);if(!registro)return;recuperar.disabled=true;fichaSelecionada=null;seletor.disabled=true;try{res.textContent='Verificando integridade da cópia…';const x=await copias.recuperar(registro);check();if(!fichas.isConnected)return;candidatos=x.rows.filter(r=>classificacaoAtual(r)&&['A','B','C'].includes(r.classificacao?.classe)).map(r=>fichaMestreLote(r,x.meta.header,{tenant_id:usuario.tenantId,briefing_id:escolhida.id,campanha_id:x.meta.campanhaId,revisao:escolhida.revisao},x.meta)).filter(Boolean);filtrar();res.textContent+=' · Cópia compartilhada; nenhuma base local alterada.';}catch(err){res.textContent=err.message||'Cópia indisponível.';}finally{recuperar.disabled=false;seletor.disabled=false;}},'btn ghost');
    fichas.append(carregar,consultarCopias,listaCopias,recuperar,busca,seletor,res);d.append(fichas);filtrar();
   }
   const b=ajuda(btn('Gerar material desta etapa',()=>run(()=>gerar(acaoMaterialCanal(canal),{campanha:escolhida.conteudo.campanha_id,revisao:state.oficial.revisao,briefing_id:escolhida.id,roteiro_canal:canal,roteiro_etapa:etapa.id,...(fichaSelecionada?{ficha_mestre:fichaSelecionada}:{}),objetivo:'Canal: '+tituloCanal(canal)+'. Etapa: '+etapa.titulo+'. '+etapa.orientacao+' Entrega: '+etapa.entrega}))), 'Gerar material desta etapa','Usa a IA própria da empresa e a estratégia aprovada; grava rascunho, sem envio.');b.disabled=!operacional||!state.iaAtiva;d.append(b);if(!operacional)d.append(e('p','Aprove o briefing vigente antes de gerar material operacional.'));
  }
 }
 if(etapa.acao==='lote'&&operacional){const lote=e('section','','es-lote-panel es-card');c.append(lote);queueMicrotask(()=>{if(lote.isConnected&&valido())void montarLote({root:lote,usuario,briefing:escolhida,ia,valido,nuvem,arquivosLocais,etapa:etapa.id,navegar:irEtapa,iaDisponivel:state.iaAtiva,segmento:contextoProspeccao(state.oficial?.conteudo,state.playbookAlvo)?.segmento||state.visaoSegmento||'',permitirLegado:(state.oficial?.conteudo?.portfolio?.segmentos||[]).filter(g=>g.campanhas.some(c=>c.id===state.playbookAlvo)).length===1,logEvento:log,analisar:async dados=>{await gerar('consulta',{campanha:escolhida.conteudo.campanha_id,revisao:escolhida.revisao,objetivo:'Analise os agregados observados no retorno desta campanha: '+JSON.stringify(dados)+'. Explique limites de cobertura, hipóteses e próximos testes. Não calcule taxa sem denominador nem invente objeções ou causas.'});if(valido())render();}});});}else if(etapa.acao==='lote'){const bloqueio=card(etapa.id==='download'?'Ler e conferir a base CSV':'O que falta para continuar');if(etapa.id==='download'){
 const ctx=contextoProspeccao(state.oficial?.conteudo||state.working,state.playbookAlvo);
 const segmento=ctx?.segmento||state.visaoSegmento||'';
 if(state.playbookAlvo&&segmento){const painel=e('section','','es-lote-panel es-card');bloqueio.append(painel);
 const pre={id:'base-local',revisao:state.oficial?.revisao||0,conteudo:{campanha_id:state.playbookAlvo}};
 queueMicrotask(()=>{if(painel.isConnected&&valido())void montarLote({root:painel,usuario,briefing:pre,ia,valido,arquivosLocais,etapa:'download',somenteImportacao:true,segmento,iaDisponivel:false,logEvento:log});});
 }else montarPreviaCsv(bloqueio);
 }const falta=acaoPendencia(escolhida);if(falta)bloqueio.append(e('p',falta.texto),falta.botao);if(etapa.id==='producao')bloqueio.append(e('h4','O que você receberá'),e('p','CSV completo: dados originais, classe A/B/C, justificativa, sete mensagens e condições de uso.'),e('p','CSV para Linked Helper: URL do perfil e sete variáveis de mensagem. Só inclui leads aprovados.'),btn('Voltar à revisão das mensagens',()=>irEtapa('auditoria'),'btn ghost'));bloqueio.append(e('p',({download:'Selecione o CSV para salvar a base desta campanha. Para classificar os perfis, prepare e aprove o plano; a base salva será recuperada sem nova importação.',abc:'Depois, importe e confira o CSV. Todos os registros analisados recebem A–F; aprove A/B/C para prospecção.',mensagens:'Depois, aprove a classificação A/B/C e gere cinco exemplos para conferir antes de produzir em escala.',auditoria:'Depois, gere as mensagens para conferir a qualidade e aprovar os materiais.',producao:'Aqui você verá quantos leads estão liberados, uma prévia das mensagens e os dois arquivos CSV: um completo para conferência e outro com os campos personalizados do Linked Helper. Primeiro gere, audite e aprove as mensagens na fase Geração de Conteúdo.',resultados:'Depois, selecione a exportação de referência e importe o CSV de retorno para avaliar os resultados.'})[etapa.id]||'','small muted'));c.append(bloqueio);}if(etapa.id==='resultados')d.append(link('Abrir Gestão Comercial','#/gestao-comercial'),aba('Consultar indicadores','analise'));
 if(etapa.acao==='revisao')d.append(e('p','Confira o briefing e os materiais abaixo. A aprovação grava uma nova versão sem disparar conteúdo.'));
 if(etapa.acao==='indicadores')d.append(aba('Consultar indicadores','analise'),link('Abrir Gestão Comercial','#/gestao-comercial'));
 if(etapa.acao==='radar')d.append(aba('Abrir Radar estratégico','radar'));
 if(etapa.acao==='cna')d.append(aba('Abrir Challenger e CNA','challenger'));
 if(etapa.acao==='atas')d.append(aba('Registrar ata','atas'));
 if(etapa.acao==='tarefas')d.append(link('Abrir Tarefas','#/tarefas'),link('Abrir Pipeline','#/pipeline'));
 const nav=e('div','','es-row es-activity-footer');const anterior=ajuda(btn(linkedin?'Atividade anterior':'Etapa anterior',()=>{state.roteiroEtapa=i-1;render();},'btn ghost'),'Anterior','Consulta a orientação anterior; não modifica a aprovação.'),proxima=ajuda(btn(linkedin?'Próxima atividade':'Próxima etapa',()=>{state.roteiroEtapa=i+1;render();},'btn ghost'),'Próxima','Consulta a próxima orientação; não marca execução como concluída.');anterior.disabled=i===0;proxima.disabled=i===etapas.length-1;nav.append(anterior,proxima);d.append(nav);flow.after(d);if(canal==='linkedin'&&['pesquisa','perfis'].includes(etapa.id))c.append(renderPesquisaOperacional(etapa.id));return c;
 }
 function render(){
 arquivosAtivos=null;
 if(!valido())return;root.replaceChildren();const dirty=e('span',state.dirty?'Alterações a salvar':'Alterações salvas','small muted');dirty.dataset.esDirty='1';ajuda(dirty,'Gravação automática','Alterações são gravadas ao sair de um campo ou trocar de aba; salvar rascunho não equivale a aprovar. Em conflito, a edição local é preservada.');
 const controls=e('div','','es-row es-hero-controls');add(controls,e('strong','Empresa: '+(perfil.tenants?.nome||'autorizada')));add(controls,dirty,ajuda(btn('Log',abrirLog,'btn ghost'),'Log','Consultar e exportar eventos técnicos, erros, fontes e revisões.'));if(state.dirty)controls.append(btn('Tentar salvar',()=>run(()=>save('rascunho')),'btn ghost'));
 const hero=e('header','','es-hero');const copy=e('div','','es-hero-copy');copy.append(e('p','IaD CRM · Gestão comercial','es-eyebrow'),e('h2','Inteligência para planejar e executar'),e('p','Conhecimento, MLV, Challenger e decisões comerciais em um único ambiente.','es-hero-subtitle'));const stat=e('div','','es-hero-stat');stat.append(e('span','Estratégia oficial','es-eyebrow'),e('strong',state.oficial?'Revisão '+state.oficial.revisao:'A revisar'));hero.append(copy,stat);root.append(hero,controls);
 if(!state.iaAtiva)root.append(e('p','IA indisponível: configure a chave própria da empresa em Configuração → IA por empresa. Atas, MLV, Challenger, cálculos e histórico continuam disponíveis.','small muted'));
 const nav=e('nav','','es-tabs');for(const [id,t] of tabs){const b=ajuda(btn(t,()=>{if(id!==state.tab)run(()=>mudarAba(id));},'btn '+(state.tab===id?'':'ghost')),t,ajudaAbas[id]);b.setAttribute('aria-pressed',String(state.tab===id));nav.append(b);}root.append(nav);
 const msg=e('p',state.message,'es-status');msg.dataset.esStatus='1';msg.setAttribute('role','status');root.append(msg);
 if(state.tab==='visao'){
 renderVisaoExecutiva();
 }else if(state.tab==='atas'){
 const c=card('Documentos');
 const fi=e('input');fi.type='file';fi.multiple=true;fi.accept=Object.keys(mime).map(x=>'.'+x).join(',');fi.hidden=true;fi.setAttribute('aria-label','Carregar documentos');ajuda(fi,'Carregar documentos',helpCampos['Carregar documentos']);fi.addEventListener('change',()=>{const files=[...(fi.files||[])];if(files.length)run(()=>selecionarArquivos(files));});
 const analisar=btn('Analisar selecionados com IA ('+state.selectedDocs.size+')',()=>run(()=>analisarLote([...state.selectedDocs])));analisar.disabled=!state.selectedDocs.size;
 add(c,add(e('div','','es-row'),btn('Carregar documentos',()=>fi.click(),'btn ghost'),analisar),fi);
 if(state.docs.length){
 const todos=e('input');todos.type='checkbox';todos.checked=state.docs.every(d=>state.selectedDocs.has(d.id));todos.indeterminate=!todos.checked&&state.docs.some(d=>state.selectedDocs.has(d.id));
 todos.addEventListener('change',()=>{for(const d of state.docs){if(todos.checked)state.selectedDocs.add(d.id);else state.selectedDocs.delete(d.id);}render();});c.append(field('Selecionar todos',todos));
 }
 for(const d of state.docs){
 const r=card();r.classList.add('es-doc-row');const cb=e('input');cb.type='checkbox';cb.checked=state.selectedDocs.has(d.id);cb.setAttribute('aria-label','Selecionar '+d.titulo);cb.addEventListener('change',()=>{if(cb.checked)state.selectedDocs.add(d.id);else state.selectedDocs.delete(d.id);render();});
 const label=ajuda(e('label','','es-doc-name'),'Selecionar documento','Seleciona a fonte para análise; não remove nem modifica o original.');label.append(cb,e('h3',d.titulo));const proc=state.working.processamento.documentos[d.id],avaliacao=proc?avaliarDocumento(state.working,d.id,proc.total):null;
 const estado=e('span',avaliacao?.ok?'Analisado':proc?'A retomar':'Não analisado','es-doc-state');if(avaliacao?.ok)estado.classList.add('es-doc-ok');
 const remover=btn('Remover',()=>run(()=>removerDocumento(d)),'btn ghost');remover.setAttribute('aria-label','Remover documento');add(r,label,estado,remover);c.append(r);
 }
 if(!state.docs.length)c.append(e('p','Nenhum documento carregado.','small muted'));
 if(state.docOffset>0)c.append(btn('Página anterior',()=>run(async()=>{state.docOffset=Math.max(0,state.docOffset-100);await load(false);}),'btn ghost'));
 if(state.docs.length===100)c.append(btn('Mais documentos',()=>run(async()=>{state.docOffset+=100;await load(false);}),'btn ghost'));
 const manual=e('details');manual.append(e('summary','Inserir texto'));add(manual,field('Título',input(state.ataTitulo,x=>state.ataTitulo=x)),field('Texto da ata',area(state.ataTexto,x=>state.ataTexto=x,5)),btn('Registrar documento',()=>run(gravarAta)));c.append(manual);
 if(state.imports.length){
 const lote=e('details');lote.append(e('summary','Corrigir importações ('+state.imports.length+')'));
 for(const a of state.imports){const item=card(a.file.name);add(item,field('Título',input(a.titulo,x=>a.titulo=x)),field('Texto da ata',area(a.texto,x=>a.texto=x,5)),btn('Descartar',()=>{state.imports=state.imports.filter(x=>x!==a);render();},'btn ghost'));lote.append(item);}
 lote.append(btn('Registrar documentos pendentes',()=>run(gravarLote)));c.append(lote);}
 root.append(c);
 }else if(state.tab==='mlv'){
 const pendentes=destinosAtualizacaoEstrategica(state.working);root.append(e('p','Cinco pilares · 13 blocos. Confira as respostas e aprove a estratégia na Visão estratégica.'),controleAtualizacao(pendentes));
 for(const p of ['Mercado','Dor','Valor','Aquisição','Economia']){const group=card(p);const grid=e('div','','es-grid');for(const b of MLV.filter(b=>b[1]===p))grid.append(bloco('mlv',b,pendentes));group.append(grid);root.append(group);}
 }else if(state.tab==='challenger'){
 const pendentes=destinosAtualizacaoEstrategica(state.working),c=card('Sete blocos de aplicação','Como ensinar o comprador, mudar sua percepção, demonstrar valor e conduzir a decisão.');c.append(controleAtualizacao(pendentes));const g=e('div','','es-grid');CHALLENGER.forEach(b=>g.append(bloco('challenger',b,pendentes)));c.append(g);root.append(c);
 const ts=card('Biblioteca de teses','Arquitetura ACR de nove etapas e seis movimentos de conversa. Alternativas e complementos permanecem separados quando há divergências.');
 const gruposTeses=new Map();state.working.teses.forEach((t,i)=>{const k=t.campanha||'Sem vínculo explícito / estratégia transversal';const g=gruposTeses.get(k)||[];g.push([t,i]);gruposTeses.set(k,g);});
 for(const [campanha,grupo] of gruposTeses){const g=e('section','','es-teses-grupo');g.append(e('h4',campanha+' — '+grupo.length+' tese(s)'));for(const [t,i] of grupo)g.append(tese(t,i));ts.append(g);}const disponiveis=listarCampanhas(state.oficial?.conteudo).filter(c=>!state.working.teses.some(t=>t.campanha===c.id));if(disponiveis.length){if(!disponiveis.some(c=>c.id===state.teseAlvo))state.teseAlvo=disponiveis[0].id;add(ts,campo('Campanha',select(disponiveis.map(c=>[c.id,c.titulo]),state.teseAlvo,x=>state.teseAlvo=x)),ajuda(btn('Propor tese com IA',()=>run(async()=>{const id=state.teseAlvo;const existente=state.actions.find(a=>a.conteudo?.campanha_id===id&&Number(a.revisao)===Number(state.oficial?.revisao));const x=existente?.conteudo||await gerar('campanha',{objetivo:'Desenvolver campanha e tese comercial '+id,campanha:id,revisao:state.oficial.revisao});await importarTese(id,x.campanha);})), 'Propor tese','Reutiliza briefing existente; caso contrário gera campanha e grava sua tese para revisão.'));}ts.append(btn('Nova tese',()=>{state.working.teses.push({titulo:'Nova tese '+(state.working.teses.length+1),oferta:'',segmento:'',persona:'',etapas:TESE.map(()=>''),coreografia:COREOGRAFIA.map(()=>''),decisao:'',estado:'P'});mark();render();}));root.append(ts);
 const cna=card('Simulador CNA e retorno','Cenário calculado com dados informados pelo gestor. Capacidade liberada não é automaticamente economia de caixa.');if(state.working.teses.length){const opcoes=[['','Sem vínculo'],...state.working.teses.map((t,i)=>[String(i),t.titulo])];if(!opcoes.some(o=>o[0]===state.cnaAlvo))state.cnaAlvo='';cna.append(ajuda(field('Tese associada',select(opcoes,state.cnaAlvo,x=>{state.cnaAlvo=x;state.cna=x===''?{}:{...(state.working.teses[Number(x)]?.cna_simulacao||{})};render();})),'Tese associada','Selecione uma tese para recuperar ou vincular o cenário informado pelo gestor.'));}
 const result=e('p');const moeda=x=>x===null?'Não calculável':x.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 const atualizar=()=>{const x=calcularCNA(state.cna);result.textContent='Horas/mês: '+x.horas.toFixed(1)+' · Capacidade: '+moeda(x.capacidade)+' · Economia: '+moeda(x.economia)+' · Benefício líquido: '+moeda(x.liquido)+' · Payback: '+(x.payback===null?'Não atingido':x.payback.toFixed(1)+' meses')+' · ROI 12m: '+(x.roi===null?'N/D':x.roi.toFixed(1)+'%');};
 const campos=e('div','','es-grid');for(const [k,l] of [['volume','Operações/mês'],['minutos','Minutos evitáveis'],['custoHora','Custo/hora R$'],['percentual','Conversão em economia %'],['investimento','Investimento R$'],['mensalidade','Custo mensal R$']]){const n=e('input');n.type='number';n.min='0';n.value=state.cna[k]??'';n.addEventListener('input',()=>{state.cna[k]=n.value;atualizar();});if(k==='percentual')n.max='100';campos.append(campo(l,n));}cna.append(campos,ajuda(result,'Resultados do CNA','Horas/mês: volume × minutos ÷ 60. Capacidade: horas × custo/hora. Economia: capacidade × conversão. Benefício líquido: economia menos mensalidade. Payback: investimento ÷ benefício líquido positivo. ROI 12m: (economia de 12 meses menos investimento e custos recorrentes) ÷ custos de 12 meses. Cenário, não promessa.'));atualizar();if(state.cnaAlvo!=='')cna.append(btn('Vincular cenário à tese',()=>run(async()=>{const t=state.working.teses[Number(state.cnaAlvo)];if(!t)throw Error('Selecione uma tese.');if(['volume','minutos','custoHora','percentual','investimento','mensalidade'].some(k=>state.cna[k]==null||state.cna[k]===''))throw Error('Informe os seis parâmetros; use zero quando aplicável.');t.cna_simulacao=normalizarCNA(state.cna);t.estado='P';mark();await save('rascunho');show('Cenário vinculado à tese para revisão.');})));root.append(cna);
 }else if(state.tab==='radar'){
 const intro=card('Radar de mercado','Encontre fatos públicos relevantes para seu negócio. Escolha uma reportagem e transforme o assunto em post, mensagem, e-mail ou argumento comercial.');
 const roteiro=e('div','','es-radar-grid');for(const [n,t,d] of [['01','Escolha o assunto','Use uma campanha ou digite um tema.'],['02','Confira as notícias','Leia a fonte original, a data e o impacto.'],['03','Crie material','Escolha o formato, gere e revise o rascunho.']]){const item=e('div','','es-radar-tile');item.append(e('strong',n+' · '+t),e('p',d,'small muted'));roteiro.append(item);}intro.append(roteiro);root.append(intro);
 const busca=card('O que você deseja pesquisar?','Sugestões de assuntos a partir das campanhas identificadas. Edite o termo antes de pesquisar; use somente informações públicas.');
 const temas=[...new Map([...campanhasPlanejadas(state.working),...listarCampanhas(state.oficial?.conteudo)].map(x=>[x.id,x])).values()];const grid=e('div','','es-radar-grid');
 for(const t of temas){const nome=tituloCampanha(t.id,t.titulo);if(nome===t.id)continue;const item=e('div','','es-radar-tile');item.append(e('h4',nome),e('p','Tendências, mudanças e sinais de mercado relacionados a este tema.','small muted'),btn('Pesquisar este assunto',()=>{state.termos=nome.slice(0,250);state.radarTema=t.id;render();},'btn ghost'));grid.append(item);}if(grid.children.length)busca.append(grid);
 const campoTermo=input(state.termos,x=>{state.termos=x;state.radarTema='';},'Ex.: custos de produção, automação industrial, reforma tributária');campoTermo.maxLength=250;
 busca.append(campo('Assunto da pesquisa',campoTermo));const pesquisar=btn('Pesquisar notícias agora',()=>run(async()=>{const termos=state.termos.trim();if(termos.length<3)throw Error('Digite o assunto da pesquisa.');await gerar('mercado',{termos,revisao:state.oficial.revisao});}));pesquisar.disabled=!state.oficial||!state.iaAtiva;const historias=ajuda(btn('Descobrir histórias extraordinárias',()=>run(async()=>{const termos=state.termos.trim();if(termos.length<3)throw Error('Digite um tema público para descobrir histórias.');await gerar('mercado',{termos,revisao:state.oficial.revisao,modo_pesquisa:'historias'});})), 'Descobrir histórias extraordinárias','Pesquisa fatos históricos e atuais com fonte citada, contraste, aprendizado, ponte comercial e ângulo visual. Usa somente a IA da empresa.');historias.disabled=pesquisar.disabled;busca.append(pesquisar,historias,btn('Limpar assunto',()=>{state.termos='';render();},'btn ghost'));if(!state.oficial)busca.append(e('p','Aprove a estratégia antes de pesquisar com IA.'),btn('Revisar e aprovar estratégia',()=>run(()=>mudarAba('visao')),'btn ghost'));else if(!state.iaAtiva)busca.append(e('p','Configure a chave de IA da própria empresa para pesquisar.'),btn('Configurar IA da empresa',()=>{location.hash='#/dados';},'btn ghost'));else busca.append(e('p','Pesquisa pontual em fontes públicas recentes, usando a IA da empresa.','small muted'));root.append(busca);
 const resultados=card('Reportagens encontradas','Selecione uma reportagem. O resumo e o impacto são sugestões para conferência, não fatos verificados independentemente pelo IaD.');resultados.dataset.radarResultados='1';
 const pesquisas=state.actions.filter(a=>a.tipo==='mercado'&&Array.isArray(a.conteudo?.noticias));if(!pesquisas.some(a=>a.id===state.radarPesquisa))state.radarPesquisa=pesquisas[0]?.id||'';
 if(pesquisas.length){resultados.append(campo('Pesquisa salva',select(pesquisas.map(a=>[a.id,(a.conteudo.modo_pesquisa==='historias'?'Histórias · ':'Notícias · ')+(a.conteudo.termos||'Pesquisa de mercado')+' · '+dataBR(a.criado_em)]),state.radarPesquisa,x=>{state.radarPesquisa=x;state.radarSelecionada='';render();})));const a=pesquisas.find(x=>x.id===state.radarPesquisa);resultados.append(actionView(a));}else resultados.append(e('p','Ainda não há resultados nesta consulta. Digite um assunto acima e pesquise.','es-next-action'));root.append(resultados);
 const monitor=card('Monitorar assuntos automaticamente','O IaD consulta notícias diariamente e produz análise semanal, conforme disponibilidade da IA própria e aprovação da estratégia.');monitor.append(e('p',state.oficial?.conteudo?.radar?.automatico?'Ativo na estratégia aprovada: '+state.oficial.conteudo.radar.termos:'Desativado na estratégia aprovada.','es-next-action'));
 const cb=e('input');cb.type='checkbox';cb.checked=state.working.radar.automatico;cb.addEventListener('change',()=>{state.working.radar.automatico=cb.checked;mark();});
 const mt=input(state.working.radar.termos,x=>{state.working.radar.termos=x;mark();},'Ex.: novidades de tecnologia e legislação do setor');mt.maxLength=250;
 monitor.append(campo('Assuntos públicos a acompanhar',mt),btn('Usar assunto da pesquisa',()=>{state.working.radar.termos=state.termos.slice(0,250);mark();render();},'btn ghost'),campo('Solicitar monitoramento diário',cb),btn('Salvar e revisar monitoramento',()=>run(async()=>{if(state.working.radar.automatico&&state.working.radar.termos.trim().length<3)throw Error('Informe um tema público para acompanhar.');if(state.dirty)await save('rascunho');await mudarAba('visao');show('Confira e aprove a estratégia para aplicar o monitoramento.');}),'btn ghost'));
 const hist=e('details');hist.append(e('summary','Histórico do monitoramento'));for(const j of state.monitor)hist.append(e('p',j.tipo+' · '+j.status+(j.erro?' · '+j.erro:'')));if(!state.monitor.length)hist.append(e('p','Nenhuma execução registrada nesta consulta.'));monitor.append(hist);root.append(monitor);
 const materiais=state.actions.filter(a=>a.tipo!=='mercado'&&a.conteudo?.origem?.tipo==='radar');if(materiais.length){const mat=card('Materiais criados a partir das notícias','Confira os rascunhos, as fontes e aprove somente o que estiver pronto.');for(const a of materiais){const d=e('details','','es-block');d.open=a.id===state.selecionada;d.append(e('summary',(a.conteudo.titulo||a.tipo)+' · '+(a.estado==='aprovado'?'Aprovado':'A revisar')),actionView(a));mat.append(d);}root.append(mat);}

 }else if(state.tab==='analise'){
 const c=card('Desempenho comercial','Oportunidades reais dos últimos 90 dias.');
 add(c,btn('Consultar indicadores',()=>run(()=>gerar('indicadores'))),btn('Analisar e recomendar com IA',()=>run(()=>gerar('analise'))));
 if(state.indicadores){const p=state.indicadores,r=resumoPipeline(p),g=e('div','','es-grid');for(const [n,val] of [['Oportunidades',r.oportunidades],['Em diagnóstico',r.emDiagnostico],['Em proposta',r.emProposta],['Ganhos registrados',r.ganhos],['Leads trabalhados',r.leadsTrabalhados],['Respostas',r.respostas],['Diagnósticos realizados',r.diagnosticosRealizados],['Propostas enviadas',r.propostasEnviadas],['Conversão',r.conversao]]){const m=card(n);m.append(e('strong',String(val??'—'),'es-metric'));g.append(m);}c.append(g,e('p',p.inicio+' a '+p.fim+' · '+(p.criterio||'Oportunidades criadas no período e etapa atual.'),'small muted'),e('p','— significa indicador sem fonte ou denominador comprovado; não significa zero. Ganhos são desfechos registrados das oportunidades do recorte, não vendas fechadas no período.','small muted'));if(p.atividade_indisponivel)c.append(e('p','Indicadores complementares temporariamente indisponíveis. Os dados do pipeline permanecem válidos.','small muted'));if(p.atividade){const a=p.atividade,ac=card('Atividades realizadas e vendas fechadas','Datas efetivas de conclusão e desfecho, não etapa atual.');const grid=e('div','','es-grid');for(const [n,val] of [['Atividades concluídas',a.atividades_concluidas],['Contatos com atividade',a.contatos_com_atividade],['Atividades com relato',a.atividades_com_relato],['Vendas fechadas no período',a.vendas_fechadas],['Valor final registrado',a.valor_final_registrado==null?null:Number(a.valor_final_registrado).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})]]){const m=card(n);m.append(e('strong',String(val??'—'),'es-metric'));grid.append(m);}ac.append(grid,e('p',a.inicio+' a '+a.fim+' · '+a.fonte_atividade+' · '+a.fonte_vendas,'small muted'),e('p','Contatos com atividade não significam necessariamente leads prospectados. Ganhos sem data válida: '+a.ganhos_sem_data_valida+'; vendas sem valor final: '+a.vendas_sem_valor+'.','small muted'));for(const [t,ls,fmt] of [['Atividades por tipo',a.atividades_por_tipo,x=>x.tipo+': '+x.total+' atividades / '+x.contatos+' contatos'],['Atividades por campanha vinculada',a.atividades_por_campanha,x=>x.campanha+': '+x.total+' atividades / '+x.contatos+' contatos'],['Vendas por campanha vinculada',a.vendas_por_campanha,x=>x.campanha+': '+x.total+' vendas; '+x.sem_valor+' sem valor final']])if(ls?.length){const d=e('details');d.append(e('summary',t));for(const x of ls)d.append(e('p',fmt(x)));ac.append(d);}c.append(ac);}if(p.total===0)c.append(e('p','Nenhuma oportunidade registrada no período. Prepare as campanhas e inicie a prospecção autorizada.'));const metas=state.oficial?.conteudo?.mlv?.['08'];if(metas?.texto&&['A','AJ'].includes(metas.estado))c.append(card('Metas da estratégia aprovada',metas.texto));for(const [titulo,ls,fmt] of [['Etapas atuais',p.etapas,s=>s.etapa+': '+s.total],['Campanhas',p.campanhas,s=>s.campanha+': '+s.total+' oportunidades / '+s.contas+' contas'],['Desfechos',p.desfechos,s=>s.tipo+' · '+s.motivo+': '+s.total],['Origens',p.origens,s=>s.origem+': '+s.total],['Sinais de intenção',p.sinais_intencao,s=>s.tipo+': '+s.total],['Motivos de nutrição',p.motivos_nutricao,s=>s.motivo+': '+s.total]])if(ls?.length){const d=e('details');d.append(e('summary',titulo));for(const s of ls)d.append(e('p',fmt(s)));c.append(d);}}
 const economia=card('Consumo registrado de IA da empresa','Consulta somente materiais gravados com consumo informado pelo provedor; não chama IA.');
 economia.append(btn('Consolidar consumo registrado',()=>run(async()=>{const itens=[];const limite=1000;let completo=false;for(let offset=0;offset<limite;offset+=100){const lote=await q('acoes',{estado:'rascunho',com_consumo_ia:true,select:'id,estado,criado_em,consumo_ia:conteudo->consumo_ia',order:'criado_em.desc,id.desc',limit:100,offset});check();if(!Array.isArray(lote))throw Error('Consulta de consumo indisponível.');itens.push(...lote);if(lote.length<100){completo=true;break;}}state.consumoEmpresa={...consolidarConsumoMateriais(itens),completo};show('Consumo registrado consultado; nenhuma chamada de IA.');}),'btn ghost'));
 if(state.consumoEmpresa){const u=state.consumoEmpresa;economia.append(e('p',u.materiais+' registros de materiais com uso informado · '+(u.completo?'recorte consultado integralmente':'limite de 1.000 registros; resultado parcial')+'.','small muted'));for(const x of u.consumo)economia.append(e('p',x.provedor+' · '+x.modelo+' · '+x.chamadas+' registros de uso · entrada '+x.entrada+' (ausentes '+x.ausentes.entrada+') · saída '+x.saida+' (ausentes '+x.ausentes.saida+') · cache leitura '+x.cache_leitura+' (ausentes '+x.ausentes.cache_leitura+') · cache gravação '+x.cache_gravacao+' (ausentes '+x.ausentes.cache_gravacao+')'));if(!u.materiais)economia.append(e('p','Nenhum registro de uso encontrado no recorte; não equivale a consumo zero.'));}
 economia.append(e('p','Não soma cópias aprovadas, nem estima tarifa. Lotes locais, chamadas sem uso retornado e serviços sem registro não estão neste total. Valor faturado depende da fonte financeira do provedor.','small muted'));c.append(economia);
 root.append(c);state.actions.filter(a=>a.tipo==='analise').forEach(a=>root.append(actionView(a)));
 }else if(state.tab==='criacao'){
 const c=card('Central de criação','Escolha uma campanha e o que deseja produzir. O IaD prepara, você confere e aprova. Nenhum material é enviado automaticamente.');
 const campanhas=listarCampanhas(state.oficial?.conteudo),planejadas=campanhasPlanejadas(state.working),ids=campanhas.map(x=>x.id);
 const todosDisponiveis=[...new Map([...campanhas,...planejadas.filter(x=>!ids.includes(x.id)),...state.actions.filter(a=>a.tipo==='campanha'&&a.conteudo?.campanha&&a.conteudo?.campanha_id).map(a=>({id:a.conteudo.campanha_id,titulo:a.conteudo.campanha.titulo}))].map(x=>[x.id,x])).values()];
 const gruposCriacao=(state.oficial?.conteudo?.portfolio?.segmentos||state.working.portfolio?.segmentos||[]).filter(g=>g.campanhas.length);
 const grupoCriacao=gruposCriacao.find(g=>g.nome===state.visaoSegmento)||gruposCriacao.find(g=>g.campanhas.some(c=>c.id===state.playbookAlvo))||gruposCriacao[0];
 const disponiveis=grupoCriacao?todosDisponiveis.filter(x=>grupoCriacao.campanhas.some(c=>c.id===x.id)):todosDisponiveis;
 if(!disponiveis.some(x=>x.id===state.playbookAlvo)){const novo=disponiveis[0]?.id||'';if((state.playbookAlvo||'')!==novo){state.materialSelecionado='';state.roteiroEtapa=0;}state.playbookAlvo=novo;}
 const escolhidaId=state.playbookAlvo,versoes=state.actions.filter(a=>a.conteudo?.campanha&&a.conteudo.campanha_id===escolhidaId);
 if(!versoes.some(a=>a.id===state.materialSelecionado))state.materialSelecionado=(versoes.find(a=>campanhaOperacional(a,state.oficial,ids))||versoes[0])?.id||'';
 const escolhida=versoes.find(a=>a.id===state.materialSelecionado),briefing=escolhida?.conteudo?.campanha,operacional=campanhaOperacional(escolhida,state.oficial,ids);
 const seletores=e('div','','es-creation-selectors');
 if(grupoCriacao)seletores.append(ajuda(field('Segmento da campanha',select(gruposCriacao.map(g=>[g.nome,g.nome]),grupoCriacao.nome,x=>{state.visaoSegmento=x;state.playbookAlvo='';state.materialSelecionado='';state.roteiroEtapa=0;render();})),'Segmento da campanha','Utiliza as campanhas do segmento definido na Visão estratégica. Não mistura mercados.'));
 if(disponiveis.length)seletores.append(campo('Consultar campanha',select(disponiveis.map(x=>[x.id,(x.descoberta?'':x.id+' · ')+tituloCampanha(x.id,x.titulo)+(ids.includes(x.id)?' — disponível':' — a revisar')]),escolhidaId,x=>{state.playbookAlvo=x;state.materialSelecionado='';state.roteiroEtapa=0;render();})));
 else seletores.append(e('p','Nenhuma campanha identificada nos documentos. Revise Atas e conhecimento e Visão estratégica.'));
 seletores.append(campo('Canal / material',select(CANAIS_CRIACAO,state.canalPlaybook||'linkedin',x=>{state.canalPlaybook=x;state.roteiroEtapa=0;render();})));
 if(versoes.length>1)seletores.append(campo('Material da campanha',select(versoes.map(a=>[a.id,(a.estado==='aprovado'?'Aprovado':a.conteudo.proposta?'Proposta':'Rascunho')+' · revisão '+a.revisao+' · '+dataBR(a.criado_em)]),state.materialSelecionado,x=>{state.materialSelecionado=x;render();})));
 c.append(e('h4','1. Escolha o que deseja produzir'),e('p','O portfólio contém propostas de oportunidades. Selecione somente a campanha e o material que deseja desenvolver agora.','small muted'),seletores);
 const contexto=e('div','','es-creation-context');contexto.append(e('strong',operacional?'Briefing aprovado na revisão vigente':!state.oficial?'Estratégia ainda não aprovada':!escolhida?'Plano da campanha ainda não preparado':'Plano preparado — falta sua aprovação'));
 if(briefing){const detalhe=e('details');detalhe.append(e('summary','Consultar oferta e objetivo da campanha'),e('p','Oferta: '+briefing.oferta),e('p','Objetivo: '+briefing.objetivo));contexto.append(detalhe);}else contexto.append(e('p','Você pode preparar filtros e conferir o CSV antes de aprovar a campanha.'));
 if(state.canalPlaybook&&state.canalPlaybook!=='linkedin'&&!state.oficial)contexto.append(ajuda(btn('Revisar estratégia',()=>run(()=>mudarAba('visao')),'btn ghost'),'Revisar estratégia','Revise e aprove os conteúdos conferidos na Visão estratégica.'));
 if(state.canalPlaybook&&state.canalPlaybook!=='linkedin'&&ids.includes(escolhidaId)&&!escolhida)contexto.append(btn('Gerar campanha',()=>run(()=>gerar('campanha',{objetivo:'Desenvolver campanha '+escolhidaId,campanha:escolhidaId,revisao:state.oficial.revisao})),'btn ghost'));
 if(operacional||(state.canalPlaybook||'linkedin')!=='linkedin'||(state.roteiroEtapa||0)>=2)c.append(contexto);
 const pasta=e('section','','es-card'),campanhaPasta=disponiveis.find(x=>x.id===escolhidaId);const arquivosLocais=criarArquivosLocais({usuario,empresa:perfil.tenants?.nome||'',segmento:grupoCriacao?.nome||'',campanhaId:campanhaPasta?.id||'',titulo:campanhaPasta?.titulo||'',valido:()=>valido()&&pasta.isConnected,log});c.append(pasta);arquivosAtivos=arquivosLocais;arquivosLocais.montar(pasta);
 c.append(renderRoteiro(escolhida,operacional,arquivosLocais));const atas=state.docs.filter(d=>{const p=state.working.processamento.documentos[d.id];return p?.completo&&avaliarDocumento(state.working,d.id,p.total).ok;});if(state.oficial&&atas.length){const oportunidade=e('details');oportunidade.append(e('summary','Campanha a partir de ata'));if(!atas.some(d=>d.id===state.ataOportunidade))state.ataOportunidade=atas[0].id;add(oportunidade,ajuda(field('Destino da proposta',select([['','Nova campanha'],...campanhas.map(c=>[c.id,'Atualizar '+c.titulo])],state.ataCampanhaAlvo||'',x=>state.ataCampanhaAlvo=x)),'Destino da proposta','Crie nova campanha ou proponha atualização da oficial.'),field('Ata analisada',select(atas.map(d=>[d.id,d.titulo]),state.ataOportunidade,x=>state.ataOportunidade=x)),btn('Propor campanha',()=>run(()=>gerar('campanha',{objetivo:'Identificar oportunidade aderente à estratégia e propor campanha nova ou atualização da selecionada a partir da ata.',origem:{tipo:'ata',id:state.ataOportunidade},campanha:state.ataCampanhaAlvo||'',revisao:state.oficial.revisao}))));c.append(oportunidade);}const livre=e('details');livre.append(e('summary','Criar outro material (opcional)'));c.append(livre);
 add(livre,campo('Tipo de material',select(ACOES.map(k=>[k,nomes[k]]),state.tipoAcao,x=>{state.tipoAcao=x;render();})));
 if(state.tipoAcao!=='campanha'&&campanhas.length){if(state.materialAlvo===undefined)state.materialAlvo=campanhas.some(c=>c.id===state.playbookAlvo)?state.playbookAlvo:'';add(livre,ajuda(field('Campanha para materiais',select([['','Contexto geral aprovado'],...campanhas.map(c=>[c.id,c.titulo])],state.materialAlvo,x=>state.materialAlvo=x)),'Campanha para materiais','Utiliza o contexto aprovado da campanha escolhida, ou o contexto geral.'));}if(state.tipoAcao==='campanha'&&campanhas.length){if(!campanhas.some(x=>x.id===state.campanhaAlvo))state.campanhaAlvo=campanhas[0].id;add(livre,field('Campanha identificada nos documentos validados',select(campanhas.map(x=>[x.id,x.titulo]),state.campanhaAlvo,x=>state.campanhaAlvo=x)));}
 add(livre,campo('Objetivo e contexto',area(state.objetivo,x=>state.objetivo=x,5)),btn('Gerar com IA',()=>run(()=>gerar(state.tipoAcao,{objetivo:state.objetivo||(state.tipoAcao==='campanha'&&state.campanhaAlvo?'Desenvolver campanha '+state.campanhaAlvo+' conforme os documentos validados':''),...(state.tipoAcao==='campanha'&&campanhas.length?{campanha:state.campanhaAlvo}:state.materialAlvo&&campanhas.some(c=>c.id===state.materialAlvo)?{campanha:state.materialAlvo}:{})}))));
 if(escolhida){const detalhe=e('details','','es-block');detalhe.dataset.esRevisarCampanha='1';detalhe.open=!!state.revisarCampanha;detalhe.append(e('summary','Revisar plano da campanha'),actionView(escolhida));c.append(detalhe);}const registros=e('details','','es-block');registros.append(e('summary','Consultar outros materiais gerados'));state.actions.filter(a=>ACOES.includes(a.tipo)&&!a.conteudo?.campanha&&!a.conteudo?.editorial_v).forEach(a=>registros.append(actionView(a)));registros.append(btn('Mais registros de ações',()=>run(async()=>{state.actOffset+=50;await load(false);state.verRegistros=true;}),'btn ghost'));registros.open=!!state.verRegistros;root.append(c,registros);
 }else if(state.tab==='historico'){
 const c=card('Histórico gerencial','Versões aprovadas. Gravações técnicas e checkpoints estão no Log.');if(!state.oficial)c.append(e('p','Nenhuma estratégia aprovada.'));else c.append(e('p','Estratégia vigente: revisão '+state.oficial.revisao+' · '+dataBR(state.oficial.criado_em)));if(state.latest&&state.latest.estado==='rascunho')c.append(e('p','Alterações salvas, aguardando aprovação.'));
 for(const h of state.history.filter(h=>h.estado==='aprovado')){const r=e('div','','es-row');add(r,e('span','Versão '+h.revisao+' · '+h.estado+' · '+dataBR(h.criado_em)+' · '+(h.criado_por===usuario.id?(perfil.nome||'Você'):h.criado_por?'Gestor '+h.criado_por:'Autor não informado')),btn('Abrir para comparar',()=>run(async()=>{if(state.dirty)throw Error('Grave o rascunho antes de abrir outra versão.');const a=await q('revisoes',{revisao:h.revisao,limit:1});check();if(!a.length)throw Error('Revisão não encontrada.');state.comparacao=a[0];show('Versão histórica consultada sem alterar o rascunho.');}),'btn ghost'));c.append(r);}
 add(c,btn('Atualizar histórico',()=>run(async()=>{if(state.dirty)throw Error('Grave o rascunho primeiro.');await load(true);show('Histórico atualizado.');}),'btn ghost'),btn('Mais revisões',()=>run(async()=>{state.historyOffset+=100;await load(false);}),'btn ghost'));
 if(state.comparacao){const anterior=normalizar(state.comparacao.conteudo),p=card('Comparação — revisão '+state.comparacao.revisao);for(const g of ['mlv','challenger'])for(const [id,b] of Object.entries(anterior[g]))if(b.texto!==state.working[g][id].texto){const z=e('details');z.append(e('summary',METODOLOGIA_ACR[g].blocos[id].nome),e('p','Anterior: '+b.texto),e('p','Atual: '+state.working[g][id].texto));p.append(z);}if(JSON.stringify(anterior.teses)!==JSON.stringify(state.working.teses)){const z=e('details');z.append(e('summary','Teses — anterior / atual'),e('p',anterior.teses.map(t=>t.titulo+' · '+t.estado).join('\n')||'Nenhuma'),e('p',state.working.teses.map(t=>t.titulo+' · '+t.estado).join('\n')||'Nenhuma'));p.append(z);}if(JSON.stringify(anterior.radar)!==JSON.stringify(state.working.radar))p.append(e('p','Configuração do Radar alterada.'));p.append(btn('Recuperar como novo rascunho',()=>run(async()=>{if(!globalThis.confirm('Recuperar os direcionamentos da versão consultada como novo rascunho? Os documentos atuais e a estratégia oficial serão preservados.'))return;if(state.dirty)await save('rascunho');else await load(true);state.working=recuperarEstrategiaAnterior(state.working,anterior);state.docId=null;mark();await save('rascunho');state.comparacao=null;show('Versão recuperada para revisão; oficial preservada.');}),'btn ghost'),btn('Fechar comparação',()=>{state.comparacao=null;render();},'btn ghost'));c.append(p);}root.append(c);
 }
 if(['radar','analise'].includes(state.tab))root.append(btn('Mais registros de ações',()=>run(async()=>{state.actOffset+=50;await load(false);}),'btn ghost'));
 if(state.progress)desenharProgresso();if(state.criando)desenharCriacao();
 }
 await Promise.all([load(),atualizarIA()]);check();render();
}
