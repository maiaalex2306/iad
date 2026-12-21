// Contrato universal, sem nomes ou hipóteses de clientes específicos.
export const MLV = [
 ['01','Mercado','Segmentos de clientes'],['02','Dor','Problemas'],['03','Valor','Proposta única de valor'],
 ['04','Valor','Solução'],['05','Aquisição','Canais de tração'],['06','Economia','Fluxos de receitas'],
 ['07','Economia','Estrutura de custos'],['08','Economia','Métricas-chave'],['09','Valor','Vantagem injusta'],
 ['10','Dor','Alternativas existentes'],['11','Mercado','Adotantes iniciais'],['12','Valor','Conceito de alto nível'],
 ['13','Mercado','Tendências do segmento']];
export const CHALLENGER = [['01','Commercial Insight'],['02','Teach'],['03','Reframe'],['04','CNA — Custo da não ação'],['05','Tailor'],['06','Constructive Tension'],['07','Take Control']];
export const TESE = ['Fato conhecido','Paradoxo','Problema oculto','Consequência','Nova perspectiva','Evidência','Nova forma de trabalhar','Solução','Próxima ação'];
export const COREOGRAFIA = ['Abertura contextualizada','Mudança de perspectiva','Demonstração racional','Impacto humano e empresarial','Nova forma de trabalhar','Apresentação da solução'];
export const TIPOS = ['fato','decisao','hipotese','pendencia'];
export const ESTADOS = ['P','A','AJ','N'];
export const ACOES = ['campanha','post','email','linkedin','whatsapp','consulta','reuniao'];
const obj = x => x && typeof x==='object' && !Array.isArray(x) ? x : {};
const str = (x,n=5000) => typeof x==='string'?x.trim().slice(0,n):'';
export function normalizarCampo(x){
 x=obj(x);const evidencias=Array.isArray(x.evidencias)?x.evidencias.slice(0,12).map(e=>({documento:str(e?.documento,80),trecho:str(e?.trecho,800)})).filter(e=>e.documento&&e.trecho):[];
 const texto=str(x.texto,20000);return {texto,tipo:TIPOS.includes(x.tipo)?x.tipo:'pendencia',estado:ESTADOS.includes(x.estado)&&(!['A','AJ'].includes(x.estado)||texto)?x.estado:'P',evidencias,pendencia:str(x.pendencia,1000)};
}
// Mantém o cursor legado e checkpoints independentes por documento.
function cursorValido(x){
 x=obj(x);const total=Math.max(0,Math.floor(Number(x.total)||0)),fim=Math.min(total,Math.max(0,Math.floor(Number(x.fim)||0)));
 return {fim,total,completo:total>0&&fim===total&&x.completo===true};
}
function normalizarProcessamento(x){
 x=obj(x);const documento=str(x.documento,80),cursor=cursorValido(x),entradas=new Map();
 for(const [id,v] of Object.entries(obj(x.documentos)).slice(-1000))if(/^[a-zA-Z0-9_-]{1,80}$/.test(id))entradas.set(id,cursorValido(v));
 if(documento&&/^[a-zA-Z0-9_-]{1,80}$/.test(documento)){entradas.delete(documento);entradas.set(documento,cursor);}
 return {documento,...cursor,documentos:Object.fromEntries([...entradas].slice(-1000))};
}
export function lerProcessamento(x,id,total){
 const p=normalizarProcessamento(x),c=Object.hasOwn(p.documentos,id)?p.documentos[id]:null;
 return c&&c.total===total?c:{fim:0,total,completo:false};
}
export function marcarProcessamento(x,id,fim,total){
 const p=normalizarProcessamento(x);return normalizarProcessamento({...p,documento:id,fim,total,completo:fim===total});
}
// Uma recuperação limitada ao caso de resposta inválida. Recusas da API
// continuam sendo informadas sem repetir nem trocar de chave/provedor.
/**
 * @param {(recuperacao: boolean) => Promise<string>} chamar
 * @param {(raw: string) => any} parse
 * @param {(x: any) => boolean} [validar]
 */
export async function obterJSONEstrategico(chamar,parse,validar=(_x)=>true){
 for(let tentativa=0;tentativa<2;tentativa++){
  const raw=await chamar(tentativa===1);
  let json=null;try{json=parse(raw);}catch{}
  if(json&&typeof json==='object'&&!Array.isArray(json)&&validar(json))return json;
 }
 throw Error('A IA não devolveu JSON estratégico válido após uma nova tentativa. Os resultados já gravados permanecem; tente analisar novamente. Nada foi aprovado.');
}
// Contrato de extração com lista de blocos, sem chaves dinâmicas geradas pela IA.
const schemaStr={type:'string'};
const schemaObj=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});

export const SCHEMA_PROPOSTA_ESTRATEGICA=schemaObj({
 blocos:{type:'array',items:schemaObj({grupo:{type:'string',enum:['mlv','challenger']},id:{type:'string',enum:MLV.map(b=>b[0])},texto:schemaStr,tipo:{type:'string',enum:TIPOS},evidencias:{type:'array',items:schemaStr},pendencia:schemaStr})},
 teses:{type:'array',items:schemaObj({titulo:schemaStr,oferta:schemaStr,segmento:schemaStr,persona:schemaStr,etapas:{type:'array',items:schemaStr},coreografia:{type:'array',items:schemaStr},decisao:schemaStr,mapa:schemaObj(Object.fromEntries(['dono','mobilizador','validador','patrocinador','decisor','bloqueador'].map(k=>[k,schemaStr]))),evidencias:{type:'array',items:schemaStr}})}
});
// Inventário documental independente do resumo dos blocos. O tipo é interpretado
// pelo conteúdo; título e início são pistas, não uma classificação automática.
export const TIPOS_DOCUMENTO=['mlv','challenger','ata','manual_campanhas','catalogo','case','proposta','pesquisa','misto','outro'];
export const CATEGORIAS_CONHECIMENTO=['fato','decisao','hipotese','pendencia','oferta','metrica','regra','campanha','icp','persona','pesquisa','mensagem','post','tese','outro'];
export const SCHEMA_CONHECIMENTO=schemaObj({
 ...SCHEMA_PROPOSTA_ESTRATEGICA.properties,
 classificacao:schemaObj({tipo:{type:'string',enum:TIPOS_DOCUMENTO},finalidade:schemaStr}),
 itens:{type:'array',items:schemaObj({categoria:{type:'string',enum:CATEGORIAS_CONHECIMENTO},tema:schemaStr,campanha:schemaStr,codigo:schemaStr,texto:schemaStr,tipo:{type:'string',enum:TIPOS},evidencias:{type:'array',items:schemaStr}})},
 sem_informacao:schemaStr
});
function normalizarItem(x){
 x=obj(x);return {categoria:CATEGORIAS_CONHECIMENTO.includes(x.categoria)?x.categoria:'outro',tema:str(x.tema,300),campanha:str(x.campanha,200),codigo:str(x.codigo,100),expressao:str(x.expressao,12000),texto:str(x.texto,12000),tipo:TIPOS.includes(x.tipo)?x.tipo:'hipotese',evidencias:normalizarCampo({evidencias:x.evidencias}).evidencias};
}
function normalizarConhecimento(x){
 return Object.fromEntries(Object.entries(obj(x)).filter(([id,d])=>/^[a-zA-Z0-9_-]{1,80}$/.test(id)&&d&&typeof d==='object').map(([id,d])=>[id,{titulo:str(d.titulo,300),tipo:TIPOS_DOCUMENTO.includes(d.tipo)?d.tipo:'outro',finalidade:str(d.finalidade,2000),validado:d.validado===true,itens:Array.isArray(d.itens)?d.itens.map(normalizarItem).filter(i=>i.texto):[],trechos:Array.isArray(d.trechos)?d.trechos.filter(p=>Number.isInteger(p.inicio)&&Number.isInteger(p.fim)&&p.inicio>=0&&p.fim>p.inicio).map(p=>({inicio:p.inicio,fim:p.fim,sem_informacao:str(p.sem_informacao,1000)})):[]}]));
}
/** @param {any} x @param {string} documento @param {string} fonte @param {string} [secaoAnterior] */
export function converterConhecimento(x,documento,fonte,secaoAnterior=''){
 const p=converterPropostaEstruturada(x,documento);
 if(!p||!TIPOS_DOCUMENTO.includes(x.classificacao?.tipo)||typeof x.classificacao.finalidade!=='string'||!x.classificacao.finalidade.trim()||!Array.isArray(x.itens)||typeof x.sem_informacao!=='string')return null;
 const itens=[];
 for(const i of x.itens){
  if(!i||!CATEGORIAS_CONHECIMENTO.includes(i.categoria)||!TIPOS.includes(i.tipo)||!['tema','campanha','codigo','texto'].every(k=>typeof i[k]==='string')||!i.texto.trim()||i.texto.length>12000||!Array.isArray(i.evidencias)||!i.evidencias.length||!i.evidencias.every(s=>typeof s==='string'&&s.trim()&&s.length<=800&&fonte.includes(s)))return null;
  const codigo=/^MSG-(LIKE|CONECTA|0[1-5])$/i.test(i.codigo)&&/^C\d{2,4}$/i.test(codigoCampanha(i.campanha))?codigoCampanha(i.campanha)+'-'+i.codigo.toUpperCase():i.codigo;
  itens.push(normalizarItem({...i,codigo,evidencias:i.evidencias.map(trecho=>({documento,trecho}))}));
 }
 // Expressões explícitas são copiadas literalmente do documento, nunca
 // reconstruídas pelo modelo. Complementam a interpretação sem outra chamada.
 for(const p of pesquisasLiterais(fonte)){
  const existente=itens.find(i=>i.codigo.toUpperCase()===p.codigo);
  if(existente){existente.expressao=p.expressao;if(!existente.texto.includes(p.expressao)){if(existente.texto.length+p.expressao.length+30>12000)return null;existente.texto+='\nExpressão original: '+p.expressao;}
   if(!existente.evidencias.some(e=>e.trecho===p.expressao.slice(0,800)))existente.evidencias.push({documento,trecho:p.expressao.slice(0,800)});}
  else itens.push(normalizarItem({categoria:'pesquisa',tema:p.tema,campanha:codigoCampanha(p.codigo).startsWith('C')?codigoCampanha(p.codigo):'',codigo:p.codigo,expressao:p.expressao,texto:p.expressao,tipo:'hipotese',evidencias:[{documento,trecho:p.expressao.slice(0,800)}]}));
 }
 if(!itens.length&&!x.sem_informacao.trim())return null;
 if(coberturaFonte(fonte,itens,secaoAnterior).ausentes.length)return null;
 return {...p,extracao:{...x.classificacao,itens,sem_informacao:x.sem_informacao}};
}
export function incorporarConhecimento(base,extracao,documento,titulo,inicio,fim){
 const out=normalizar(base),old=out.conhecimento[documento]||{itens:[],trechos:[],validado:false};
 const key=i=>JSON.stringify([i.categoria,i.campanha,i.codigo,i.tema,i.texto,i.tipo]);
 const items=new Map(old.itens.map(i=>[key(i),i]));
 for(const i of extracao.itens){const k=key(i),prior=items.get(k);if(prior){const ev=new Map([...prior.evidencias,...i.evidencias].map(e=>[e.documento+'\u0000'+e.trecho,e]));items.set(k,{...prior,evidencias:[...ev.values()]});}else items.set(k,i);}
 const trechos=old.trechos.filter(p=>p.inicio!==inicio||p.fim!==fim);
 out.conhecimento[documento]={titulo,tipo:extracao.tipo,finalidade:extracao.finalidade,validado:false,itens:[...items.values()],trechos:[...trechos,{inicio,fim,sem_informacao:extracao.sem_informacao}].sort((a,b)=>a.inicio-b.inicio)};
 return normalizar(out);
}
export function documentosValidados(x){return Object.fromEntries(Object.entries(normalizar(x).conhecimento).filter(([,d])=>d.validado));}
// Mantém códigos explícitos encontrados em cabeçalhos e associa os registros
// à campanha sem depender de similaridade de nomes ou da posição no documento.
export function codigoCampanha(x){const s=String(x||'').trim();return s.match(/^(C\d{2,4})(?=\b|[-_])/i)?.[1].toUpperCase()||s.toLocaleLowerCase('pt-BR');}
export function listarCampanhas(x){
 const m=new Map();for(const d of Object.values(documentosValidados(x)))for(const i of d.itens){if(i.campanha){const k=codigoCampanha(i.campanha);if(!m.has(k)||i.categoria==='campanha')m.set(k,i.campanha.length>k.length?i.campanha:k);}}
 return [...m].map(([id,titulo])=>({id,titulo})).sort((a,b)=>a.id.localeCompare(b.id));
}
export function selecionarFontesCampanha(x,alvo){
 const id=codigoCampanha(alvo);
 return Object.values(documentosValidados(x)).map(d=>({titulo:d.titulo,tipo:d.tipo,itens:d.itens.filter(i=>!i.campanha||codigoCampanha(i.campanha)===id)}));
}
// Os marcadores são um controle determinístico de cobertura, não um
// julgamento semântico. Contabiliza cabeçalhos, não simples menções no texto.
export function secaoDocumento(texto){
 let secao='';for(const line of String(texto||'').split(/\r?\n/)){if(/^C\d{2,4}\s*\/\s*\d{2}\s*[—–-]/i.test(line.trim()))secao=line.trim();else if(/^(REGRAS UNIVERSAIS|EXECUÇÃO|MÉTODO CHALLENGER|CONTRATO DE RETORNO)\s*\/|^BLOCO\s+\d+/i.test(line.trim()))secao='';}return secao;
}
export function marcadoresFonte(texto,secaoAnterior=''){
 const out=new Set();let secao=secaoAnterior;
 for(const line of String(texto||'').split(/\r?\n/)){
 const s=line.trim();if(/^C\d{2,4}\s*\/\s*\d{2}\s*[—–-]/i.test(s))secao=s;else if(/^(REGRAS UNIVERSAIS|EXECUÇÃO|MÉTODO CHALLENGER|CONTRATO DE RETORNO)\s*\/|^BLOCO\s+\d+/i.test(s))secao='';
 const m=s.match(/^(C\d{2,4}-(?:A\d*|B\d*|C\d*|APOIO|P0[1-5]|MSG-(?:LIKE|CONECTA|0[1-5]))|MASTER[- ]0[1-9])\s*(?:[|—:–]|$)/i);
 if(m)out.add(m[1].toUpperCase().replace(/^MASTER /,'MASTER-'));
 const msg=s.match(/^MSG-(LIKE|CONECTA|0[1-5])$/i);if(msg&&/^C\d{2,4}\s*\/\s*04\b/i.test(secao))out.add(codigoCampanha(secao)+'-MSG-'+msg[1].toUpperCase());
 }return [...out];
}
export function pesquisasLiterais(texto){
 const linhas=String(texto||'').split(/\r?\n/),out=[];for(let j=0;j<linhas.length-1;j++){
 const m=linhas[j].trim().match(/^(C\d{2,4}-(?:A\d*|B\d*|C\d*|APOIO)|MASTER[- ]0[1-9])\s*\|\s*(.+)$/i);if(!m)continue;
 const expressao=linhas[j+1].trim();if(!expressao.startsWith('(')||!expressao.includes('"')||expressao.length>12000)continue;
 out.push({codigo:m[1].toUpperCase().replace(/^MASTER /,'MASTER-'),tema:m[2],expressao});
 }return out;
}
export function coberturaFonte(texto,itens,secaoAnterior=''){
 const esperados=marcadoresFonte(texto,secaoAnterior),registrados=new Set(itens.map(i=>String(i.codigo||'').trim().toUpperCase().replace(/^MASTER /,'MASTER-')));
 return {esperados,ausentes:esperados.filter(k=>!registrados.has(k))};
}
export const MSG_IDS=['MSG-LIKE','MSG-CONECTA','MSG-01','MSG-02','MSG-03','MSG-04','MSG-05'];
export const POST_IDS=['POST-01','POST-02','POST-03','POST-04','POST-05'];
const entradaCampanha=ids=>({type:'array',items:schemaObj({id:{type:'string',enum:ids},tema:schemaStr,objetivo:schemaStr,orientacao:schemaStr,cta:schemaStr})});
export const SCHEMA_CAMPANHA=schemaObj({titulo:schemaStr,objetivo:schemaStr,oferta:schemaStr,prioridade:schemaStr,icp:schemaStr,exclusoes:schemaStr,personas:schemaObj({A:schemaStr,B:schemaStr,C:schemaStr}),pesquisas:{type:'array',items:schemaObj({codigo:schemaStr,campo:schemaStr,expressao:schemaStr,filtros:schemaStr})},tese:{type:'array',items:schemaStr},coreografia:{type:'array',items:schemaStr},mapa:schemaStr,cna:schemaStr,mensagens:entradaCampanha(MSG_IDS),posts:entradaCampanha(POST_IDS),cadencia:schemaStr,indicadores:schemaStr,pendencias:{type:'array',items:schemaStr}});
export function validarCampanha(x){
 const texto=v=>typeof v==='string'&&v.trim().length>0;
 const seq=(a,ids)=>Array.isArray(a)&&a.length===ids.length&&ids.every(id=>a.filter(v=>v?.id===id&&['tema','objetivo','orientacao','cta'].every(k=>texto(v[k]))).length===1);
 return !!(x&&['titulo','objetivo','oferta','prioridade','icp','exclusoes','mapa','cna','cadencia','indicadores'].every(k=>texto(x[k]))&&['A','B','C'].every(k=>texto(x.personas?.[k]))&&Array.isArray(x.pesquisas)&&x.pesquisas.length&&x.pesquisas.every(p=>['codigo','campo','expressao','filtros'].every(k=>texto(p?.[k])))&&new Set(x.pesquisas.map(p=>p.codigo.trim().toUpperCase())).size===x.pesquisas.length&&Array.isArray(x.tese)&&x.tese.length===9&&x.tese.every(texto)&&Array.isArray(x.coreografia)&&x.coreografia.length===6&&x.coreografia.every(texto)&&seq(x.mensagens,MSG_IDS)&&seq(x.posts,POST_IDS)&&Array.isArray(x.pendencias)&&x.pendencias.every(v=>typeof v==='string'));
}
// Preserva os identificadores e as expressões documentais verificáveis.
export function preservarPesquisasCampanha(x,fontes){
 if(!x||!Array.isArray(x.pesquisas))return null;
 const literais=new Map();
 for(const d of fontes)for(const i of d.itens||[])if(i.categoria==='pesquisa'&&i.codigo&&i.expressao){
  const k=i.codigo.toUpperCase();if(literais.has(k)&&literais.get(k)!==i.expressao)return null;literais.set(k,i.expressao);
 }
 const pesquisas=x.pesquisas.map(p=>({...p,codigo:String(p.codigo||'').trim().toUpperCase()}));
 for(const [codigo,expressao] of literais){const p=pesquisas.find(p=>p.codigo===codigo);if(!p)return null;p.expressao=expressao;}
 return {...x,pesquisas};
}
export function textoCampanha(x){
 const linhas=[x.titulo,'Objetivo: '+x.objetivo,'Oferta: '+x.oferta,'Prioridade: '+x.prioridade,'ICP: '+x.icp,'Exclusões: '+x.exclusoes,'Personas A/B/C:',...['A','B','C'].map(k=>k+': '+x.personas[k]),'Pesquisas LinkedIn:',...x.pesquisas.map(p=>p.codigo+' | '+p.campo+' | '+p.expressao+' | '+p.filtros),'Tese ACR:',...TESE.map((k,i)=>k+': '+x.tese[i]),'Coreografia:',...COREOGRAFIA.map((k,i)=>k+': '+x.coreografia[i]),'Decision Map: '+x.mapa,'CNA: '+x.cna,'Diretrizes de mensagens (não textos prontos):',...MSG_IDS.map(id=>x.mensagens.find(m=>m.id===id)).map(m=>m.id+' — '+m.tema+'\nObjetivo: '+m.objetivo+'\nOrientação: '+m.orientacao+'\nCTA: '+m.cta),'Temas de posts:',...POST_IDS.map(id=>x.posts.find(m=>m.id===id)).map(m=>m.id+' — '+m.tema+'\nObjetivo: '+m.objetivo+'\nOrientação: '+m.orientacao+'\nCTA: '+m.cta),'Cadência: '+x.cadencia,'Indicadores: '+x.indicadores,'Pendências: '+x.pendencias.join('; ')];
 return linhas.join('\n\n');
}
// Claude Sonnet 5.5 rejeita tool_choice forçado, mesmo sem thinking.
// JSON outputs é o contrato próprio da API para extração, sem ferramentas.
// https://platform.claude.com/docs/en/build-with-claude/structured-outputs
// Extração documental é leitura e classificação, não elaboração de seis
// campanhas. Sonnet 5.5 pensa por padrão e consome o teto junto com o JSON.
// between_tools é o modo documentado para leitura sem raciocínio prévio.
// Mantém pensamento adaptativo na criação/consultoria e demais modelos.
/** @param {Record<string, unknown>} [schema] @param {string} [modelo] */
export function parametrosJSONClaude(schema,modelo=''){
 if(!schema)return {};
 const leitura=schema===SCHEMA_CONHECIMENTO&&/^claude-sonnet-5-5(?:$|-)/i.test(modelo);
 return {output_config:{format:{type:'json_schema',schema},...(leitura?{effort:'high'}:{})},...(leitura?{thinking:{type:'between_tools'}}:{})};
}
export class LimiteSaidaEstrategica extends Error{
 constructor(){super('O Claude atingiu o limite de resposta durante a extração estratégica; nenhum trecho incompleto foi gravado.');this.name='LimiteSaidaEstrategica';}
}
export const CODIGO_LIMITE_SAIDA='IA_LIMITE_SAIDA';
// Faixas contíguas de texto, preferindo quebras de linha. Uma pesquisa
// booleana não pode ficar separada do cabeçalho se ambos couberem no trecho.
export function trechosEstrategicos(texto,inicio=0,fim=texto.length,max=4000){
 if(typeof texto!=='string'||!Number.isInteger(inicio)||!Number.isInteger(fim)||inicio<0||fim>texto.length||fim<=inicio||!Number.isInteger(max)||max<1000)throw Error('Faixa de documento inválida.');
 const partes=[];for(let p=inicio;p<fim;){
  let q=Math.min(p+max,fim);
  if(q<fim){
   let quebra=texto.lastIndexOf('\n',q-1);
   while(quebra>=p+Math.floor(max/2)){
    const anterior=texto.slice(texto.lastIndexOf('\n',quebra-1)+1,quebra).trim();
    if(!/^(?:C\d{2,4}-(?:A\d*|B\d*|C\d*|APOIO)|MASTER[- ]0[1-9])\s*\|/i.test(anterior)&&!/^MSG-(?:LIKE|CONECTA|0[1-5])$/i.test(anterior)){q=quebra+1;break;}
    quebra=texto.lastIndexOf('\n',quebra-1);
   }
   if(/[\uD800-\uDBFF]/.test(texto[q-1]))q--;
  }
  if(q<=p)throw Error('Não foi possível delimitar trecho.');
  partes.push({inicio:p,fim:q});p=q;
 }
 return partes;
}
export function subdividirTrechoEstrategico(texto,parte){
 const tamanho=parte.fim-parte.inicio;
 if(tamanho<=1600)return [];
 const max=Math.max(1000,Math.ceil(tamanho/2));
 const partes=trechosEstrategicos(texto,parte.inicio,parte.fim,max);
 return partes.length>1?partes:[];
}
/** @param {any} resp */
export function extrairJSONClaude(resp){
 const motivo=String(resp?.stop_reason||'desconhecido').replace(/[^a-z_]/gi,'').slice(0,40);
 if(motivo==='max_tokens')throw new LimiteSaidaEstrategica();
 if(motivo!=='end_turn')throw Error('O Claude não concluiu a saída JSON estruturada (motivo: '+motivo+').');
 const blocos=Array.isArray(resp?.content)?resp.content:[];
 if(blocos.some(b=>b?.type==='tool_use'||b?.type==='server_tool_use'))throw Error('Resposta estratégica inesperada: ferramenta em vez de JSON.');
 const raw=blocos.filter(b=>b?.type==='text'&&typeof b.text==='string').map(b=>b.text).join('').trim();
 if(!raw)throw Error('O Claude não devolveu conteúdo JSON estruturado.');
 // A validação de esquema semântico continua no conversor. Não extrair
 // fragmentos de objetos nem misturar blocos de raciocínio com a resposta.
 let parsed;try{parsed=JSON.parse(raw);}catch{throw Error('O Claude devolveu JSON estruturado sintaticamente inválido. Nenhum trecho foi confirmado.');}
 if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error('O Claude devolveu uma resposta que não é um objeto JSON.');
 return raw;
}
/** Converte a resposta de extração para o contrato persistido, sem confiar em IDs de fonte do modelo. */
export function converterPropostaEstruturada(x,documento){
 if(!x||typeof x!=='object'||!Array.isArray(x.blocos)||!Array.isArray(x.teses))return null;
 const out={mlv:{},challenger:{},teses:[]};
 const ev=v=>Array.isArray(v)&&v.every(s=>typeof s==='string')?v.filter(s=>s.trim()).map(trecho=>({documento,trecho})):null;
 for(const b of x.blocos){
  if(!b||!['mlv','challenger'].includes(b.grupo)||!(b.grupo==='mlv'?MLV:CHALLENGER).some(k=>k[0]===b.id)||typeof b.texto!=='string'||!TIPOS.includes(b.tipo)||typeof b.pendencia!=='string'||!ev(b.evidencias)||Object.hasOwn(out[b.grupo],b.id))return null;
  if(b.texto.trim())out[b.grupo][b.id]={texto:b.texto,tipo:b.tipo,estado:'P',pendencia:b.pendencia,evidencias:ev(b.evidencias)};
 }
 if(x.teses.length>6)return null;
 for(const t of x.teses){
  if(!t||!['titulo','oferta','segmento','persona','decisao'].every(k=>typeof t[k]==='string')||!t.titulo.trim()||!Array.isArray(t.etapas)||t.etapas.length!==9||!t.etapas.every(v=>typeof v==='string')||!Array.isArray(t.coreografia)||t.coreografia.length!==6||!t.coreografia.every(v=>typeof v==='string')||!t.mapa||!['dono','mobilizador','validador','patrocinador','decisor','bloqueador'].every(k=>typeof t.mapa[k]==='string')||!ev(t.evidencias))return null;
  out.teses.push({...t,estado:'P',evidencias:ev(t.evidencias)});
 }
 return out;
}
export function validarPropostaIA(x){
 const grupos=['mlv','challenger'];
 if(!grupos.some(g=>Object.hasOwn(x,g))&&!Object.hasOwn(x,'teses'))return false;
 for(const g of grupos)if(Object.hasOwn(x,g)&&(x[g]===null||typeof x[g]!=='object'||Array.isArray(x[g])||Object.entries(x[g]).some(([id,v])=>!(g==='mlv'?MLV:CHALLENGER).some(b=>b[0]===id)||!v||typeof v!=='object'||Array.isArray(v)||typeof v.texto!=='string')))return false;
 return !Object.hasOwn(x,'teses')||(Array.isArray(x.teses)&&x.teses.every(t=>t&&typeof t==='object'&&!Array.isArray(t)&&typeof t.titulo==='string'&&t.titulo.trim()));
}
export function normalizar(x){
 x=obj(x);const blocos=(lista,m)=>Object.fromEntries(lista.map(b=>[b[0],normalizarCampo(obj(m)[b[0]])]));
 return {mlv:blocos(MLV,x.mlv),challenger:blocos(CHALLENGER,x.challenger),
 teses:Array.isArray(x.teses)?x.teses.slice(0,12).map(t=>({titulo:str(t?.titulo,200),oferta:str(t?.oferta,300),segmento:str(t?.segmento,300),persona:str(t?.persona,300),
 etapas:TESE.map((_,i)=>str(t?.etapas?.[i],1500)),coreografia:COREOGRAFIA.map((_,i)=>str(t?.coreografia?.[i],1500)),
 decisao:str(t?.decisao,1500),mapa:Object.fromEntries(['dono','mobilizador','validador','patrocinador','decisor','bloqueador'].map(k=>[k,str(t?.mapa?.[k],300)])),
 evidencias:normalizarCampo({evidencias:t?.evidencias}).evidencias,
 estado:ESTADOS.includes(t?.estado)?t.estado:'P'})).filter(t=>t.titulo):[],
 radar:{termos:str(x.radar?.termos,250),automatico:x.radar?.automatico===true},
 processamento:normalizarProcessamento(x.processamento),conhecimento:normalizarConhecimento(x.conhecimento)};
}
export function aplicarProposta(base, proposta, documento, textoFonte){
 const out=normalizar(base),p=normalizar(proposta),alteracoes=[];
 for(const grupo of ['mlv','challenger'])for(const id of Object.keys(out[grupo])){
 const novo=p[grupo][id],antigo=out[grupo][id];
 if(!novo.texto || novo.texto===antigo.texto)continue;
 novo.evidencias=novo.evidencias.filter(e=>e.documento===documento&&textoFonte.includes(e.trecho));
 if(['fato','decisao'].includes(novo.tipo)&&!novo.evidencias.length)novo.tipo='hipotese';
 // Extrações incrementais não apagam o conteúdo anterior nem suas fontes.
 if(proposta.extracao&&antigo.texto){const combinado=antigo.texto.includes(novo.texto)?antigo.texto:novo.texto.includes(antigo.texto)?novo.texto:antigo.texto+'\n\n'+novo.texto;
 if(combinado.length>20000){novo.texto=antigo.texto;novo.pendencia='Novas informações no inventário documental; revisar consolidação deste bloco.';}else novo.texto=combinado;
 const ev=new Map([...antigo.evidencias,...novo.evidencias].map(e=>[e.documento+'\u0000'+e.trecho,e]));novo.evidencias=[...ev.values()].slice(-12);
 if(antigo.tipo!==novo.tipo)novo.tipo='hipotese';
 }
 novo.estado='P';out[grupo][id]=novo;alteracoes.push(grupo+':'+id);
 }
 // Uma tese existente aprovada não é substituída automaticamente. Sugestões novas ficam pendentes.
 for(const tese of p.teses){
  tese.evidencias=tese.evidencias.filter(e=>e.documento===documento&&textoFonte.includes(e.trecho));
  const i=out.teses.findIndex(t=>t.titulo.toLowerCase()===tese.titulo.toLowerCase());
  if(i<0){if(out.teses.length<12)out.teses.push({...tese,estado:'P'});continue;}
  const old=out.teses[i],novo={...old};for(const k of ['oferta','segmento','persona','decisao'])if(tese[k])novo[k]=tese[k];
  for(const k of ['etapas','coreografia'])novo[k]=old[k].map((v,j)=>tese[k][j]||v);
  novo.mapa={...old.mapa};for(const k of Object.keys(novo.mapa))if(tese.mapa[k])novo.mapa[k]=tese.mapa[k];
  if(JSON.stringify(novo)!==JSON.stringify(old)){novo.evidencias=[...old.evidencias,...tese.evidencias].slice(-12);novo.estado='P';out.teses[i]=novo;}
 }
 return {conteudo:out,alteracoes};
}
export function contextoAprovado(x){
 const s=normalizar(x);for(const g of ['mlv','challenger'])for(const k of Object.keys(s[g]))if(!['A','AJ'].includes(s[g][k].estado))s[g][k]=normalizarCampo(null);
 s.teses=s.teses.filter(t=>['A','AJ'].includes(t.estado));s.conhecimento=documentosValidados(x);return s;
}
export function divisaoTexto(texto,max=36000){
 if(typeof texto!=='string'||!texto.trim())throw Error('Ata sem texto utilizável.');
 if(!Number.isInteger(max)||max<1000)throw Error('Limite inválido.');
 const partes=[];for(let i=0;i<texto.length;){let fim=Math.min(i+max,texto.length);if(fim<texto.length){const quebra=texto.lastIndexOf('\n',fim);if(quebra>i+max/2)fim=quebra+1; if(/[\uD800-\uDBFF]/.test(texto[fim-1]))fim--;}partes.push({inicio:i,fim});i=fim;}return partes;
}
export function temValidacao(x){const s=normalizar(x);return ['mlv','challenger'].some(g=>Object.values(s[g]).some(v=>v.texto&&['A','AJ'].includes(v.estado)));}
export function podeAcessar(u,s){return !!(u&&s&&s.user&&s.access_token&&u.id===s.user.id&&u.papel==='gestor'&&u.tenantId);}
export function urlPublica(x){try{const u=new URL(x);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}}

export function calcularCNA({volume=0,minutos=0,custoHora=0,percentual=0,investimento=0,mensalidade=0}={}){
 const num=x=>Number.isFinite(Number(x))?Math.max(0,Number(x)):0;
 const horas=num(volume)*num(minutos)/60,capacidade=horas*num(custoHora),economia=capacidade*Math.min(100,num(percentual))/100;
 const liquido=economia-num(mensalidade),custoAnual=num(investimento)+12*num(mensalidade);
 return {horas,capacidade,economia,liquido,payback:liquido>0?num(investimento)/liquido:null,roi:custoAnual>0?(12*economia-custoAnual)/custoAnual*100:null};
}
