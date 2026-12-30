// Pipeline de preparação humana de campanhas. Reutiliza o parser CSV do LinkLeads.
import {parseCsvTable,columnsFromCsvHeader,findLinkedInProfileInCells,normalizeHeader,profileFailureReason,normalizeProfile} from './linkedin-csv.mjs';
import {MSG_IDS,CLASSES_LOTE,PROMPT_QUALIFICACAO_VERSAO,VERSAO_MUPAC,motivosRevisaoMupac,validarDecisaoMupac,chaveEquivalenciaMupac,reaproveitarDecisaoMupac,normalizarEntradaLote,validarResultadoLote,mensagensLoteValidas,problemasRedacaoMensagem,primeiroNomeLead,prepararReparoEditorial,prepararQualificacaoCompacta,chaveContaMupac,normalizarFichaMestre} from './estrategia-core.mjs';
export const MAX_LOTE_BYTES=64*1024*1024;
export const MAX_LOTE_ROWS=10000;
// Ondas limitadas; nenhuma chamada em segundo plano após sair ou pausar.
export function* ondasLote(rows,n,concorrencia=1){if(!Number.isInteger(n)||n<1||![1,2].includes(concorrencia))throw Error('Limite de lote inválido.');for(let i=0;i<rows.length;i+=n*concorrencia){const onda=[];for(let k=0;k<concorrencia&&i+k*n<rows.length;k++)onda.push(rows.slice(i+k*n,i+(k+1)*n));yield onda;}}
// Uma resposta parcial precisa conciliar todos os IDs, sem inventar decisões.
export function separarClassificacaoParcial(batch,result,header=[],politica=null){
 const ids=new Set(batch.map(r=>r.id)),itens=result?.conteudo?.itens,falhas=result?.falhas??[];
 if(!Array.isArray(itens)||!Array.isArray(falhas)||itens.length+falhas.length!==ids.size)throw Error('Cobertura da classificação não conciliada.');
 const recebidos=new Set(),validos=[],recuperar=[];
 for(const i of itens){if(!ids.has(i?.id)||recebidos.has(i.id))throw Error('Identificador inválido ou duplicado na classificação.');recebidos.add(i.id);const r=batch.find(x=>x.id===i.id);
  try{validos.push(...aplicarLote('classificar_lote',[r],{itens:[i]},header,politica));}catch{recuperar.push({row:r,motivo:'VALIDACAO_LOCAL'});}
 }
 for(const i of falhas){if(!ids.has(i?.id)||recebidos.has(i.id)||typeof i.motivo!=='string'||!/^[A-Z_]{2,50}$/.test(i.motivo))throw Error('Falha de classificação não conciliada.');recebidos.add(i.id);recuperar.push({row:batch.find(r=>r.id===i.id),motivo:i.motivo});}
 return {validos,recuperar};
}
// Cache restrito ao briefing atual. Exige identidade empresarial explícita, evidências idênticas e decisão revalidada.
// Revisão seletiva não altera aprovações, dados ou histórico até uma nova decisão gravada.
export function candidatosRevisaoMupac(rows,header=[]){
 return rows.filter(r=>r.classificacao?.motor===VERSAO_MUPAC&&r.classificacao?.origem!=='humana'&&['A','B','C'].includes(r.classificacao?.classe)).flatMap(r=>{
  const motivos=motivosRevisaoMupac(r.classificacao,entradaLead(r,'classificar_lote',header));
  return motivos.length?[{id:r.id,motivos}]:[];
 });
}
export function criarCacheMupac(rows,header,politica){
 const cache=new Map();
 function adicionar(row){
  const item=row.classificacao;if(item?.motor!==VERSAO_MUPAC||item.versao!==VERSAO_MUPAC)return;const lead=entradaLead(row,'classificar_lote',header),key=chaveEquivalenciaMupac(lead);
  if(key&&!motivosRevisaoMupac(item,lead).length&&validarDecisaoMupac(item,lead,politica))cache.set(key,{item,lead});
 }
 function recuperar(row){
  const lead=entradaLead(row,'classificar_lote',header),key=chaveEquivalenciaMupac(lead);
  if(!key||!cache.has(key))return null;
  const item=reaproveitarDecisaoMupac(cache.get(key),lead,politica);
  if(!item)return null;
  return {...aplicarLote('classificar_lote',[row],{itens:[item]},header,politica)[0],classificacaoReutilizadaDe:cache.get(key).lead.id};
 }
 for(const row of rows)adicionar(row);
 return {adicionar,recuperar};
}
// Agrupa apenas contas com identidade e evidências idênticas, pelo mesmo
// contrato do servidor. A fila muda de ordem, nunca os registros ou suas classes.
export function agruparFilaMupac(rows,header=[]){
 const grupos=[],porConta=new Map();
 for(const row of rows){
  const entrada=normalizarEntradaLote('classificar_lote',[entradaLead(row,'classificar_lote',header)])?.[0];
  const chave=entrada?chaveContaMupac(prepararQualificacaoCompacta([entrada])[0]):null;
  if(!chave){grupos.push([row]);continue;}
  let grupo=porConta.get(chave);if(!grupo){grupo=[];porConta.set(chave,grupo);grupos.push(grupo);}
  grupo.push(row);
 }
 return grupos.flat();
}
// Conclui os grupos independentes, grava cada resposta imediatamente e só repete IDs inválidos.
// Falha de conexão/crédito/segurança interrompe novas chamadas; nunca vira classe comercial.
export async function processarQualificacaoResiliente({alvos,n=10,continuar,solicitar,gravar,evento=()=>{},atividade=()=>{}}){
 if(!Number.isInteger(n)||n<1)throw Error('Limite de lote inválido.');
 let restantes=[],ok=0,interrompido=false,ativos=0,tentativas=0;
 const notificar=(passo,tamanho)=>atividade({ativos,tentativas,passo,tamanho,ok,total:alvos.length});
 async function rodar(registros,tamanho,passo){
  const falhas=[];let proximo=0,semValidos=0,limitesSeguidos=0,reduzir=false,erro=null;
  // Dois trabalhadores independentes. O rápido não fica aguardando o lento.
  async function trabalhador(){
   while(!erro&&!reduzir&&continuar()&&proximo<registros.length){
    const batch=registros.slice(proximo,proximo+tamanho);proximo+=batch.length;
    ativos++;tentativas++;
    try{
     notificar(passo,tamanho);
     const r=await solicitar(batch);let gravados=0;
     for(const v of r.validos){await gravar(v);ok++;gravados++;}
     for(const x of r.recuperar){falhas.push(x.row);evento('recuperavel',{id:x.row.id,motivo:x.motivo,passo});}
     semValidos=gravados?0:semValidos+1;
     // Truncamento total repetido prova que o tamanho atual não está servindo.
     // Reduzir cedo, sem repetir IDs válidos nem alterar o teto do provedor.
     const truncado=gravados===0&&r.recuperar.length===batch.length&&r.recuperar.every(x=>x.motivo==='LIMITE_SAIDA');
     limitesSeguidos=truncado?limitesSeguidos+1:0;
     if(tamanho>1&&limitesSeguidos>=2)reduzir=true;
     // Outros motivos mantêm o circuito de proteção anterior.
     if(semValidos>=6)reduzir=true;
    }catch(e){erro??={causa:e};}
    finally{ativos--;try{notificar(passo,tamanho);}catch(e){erro??={causa:e};}}
   }
  }
  await Promise.all([trabalhador(),trabalhador()]);
  if(erro)throw erro.causa;
  if(!continuar()){interrompido=true;return falhas;}
  if(reduzir){
   if(passo<3){evento('reduzir',{passo});return [...falhas,...registros.slice(proximo)];}
   evento('circuito',{passo});interrompido=true;
  }
  return falhas;
 }
 restantes=await rodar(alvos,n,1);
 if(!interrompido&&restantes.length&&continuar())restantes=await rodar(restantes,Math.min(n,3),2);
 if(!interrompido&&restantes.length&&continuar())restantes=await rodar(restantes,1,3);
 return {ok,total:alvos.length,restantes:alvos.length-ok,interrompido:interrompido||!continuar()};
}

const val=(s,n)=>String(s??'').trim().slice(0,n);
const elegivel=r=>['A','B','C'].includes(r.classificacao?.classe);
export function historicoClassificacao(r){const h=Array.isArray(r.historicoClassificacoes)?[...r.historicoClassificacoes]:[];for(const c of [r.classificacaoAnterior,r.classificacao])if(c&&!h.some(x=>JSON.stringify(x)===JSON.stringify(c)))h.push(c);return h;}
export function ordenarPrioridadeMupac(rows){const q={Q4:0,Q3:1,Q2:2,Q1:3,Q0:4,QX:5},f={ALTA:0,MEDIA:1,BAIXA:2};return [...rows].sort((a,b)=>{const x=a.classificacao||{},y=b.classificacao||{};return (CLASSES_LOTE.indexOf(x.classe)<0?6:CLASSES_LOTE.indexOf(x.classe))-(CLASSES_LOTE.indexOf(y.classe)<0?6:CLASSES_LOTE.indexOf(y.classe))||(q[x.qualificacao_conta]??6)-(q[y.qualificacao_conta]??6)||(f[x.confianca]??3)-(f[y.confianca]??3);});}
// Classificação legada aprovada continua válida; decisões legadas não aprovadas serão reavaliadas.
export const classificacaoAtual=r=>CLASSES_LOTE.includes(r.classificacao?.classe)&&(r.baseAprovada===true||r.classificacao?.origem==='humana'||r.classificacao?.versao===VERSAO_MUPAC&&r.classificacao?.motor===VERSAO_MUPAC);
const camposConta=/^(?:originalcurrentcompany|currentcompanycustom|industry|setor|segmento|companyindustry|currentcompanyindustry|staffcount|staffcountrangestart|staffcountrangeend|employees|headcount|companysize|porte|tamanhodaempresa|currentcompanystaffcount|currentcompanysize|companydescription|descricaoempresa|descricaodaempresa|currentcompanydescription|companywebsite|currentcompanywebsite|companyurl|currentcompanyurl|companylinkedinurl|currentcompanylinkedinurl|website|site|companytype|currentcompanytype|companylocation|currentcompanylocation|companyheadquarters|erp|tecnologia|technology|organizacao|account)$/;
// Seleção por significado de campos enriquecidos, sem copiar letras, scores ou mensagens anteriores.
function campoEnriquecido(k,dim,campanhaId=''){
 const m=/^(?:c|campanha)(\d{2,4})(.+)$/.exec(k),s=m?m[2]:k;
 // Um campo de campanha anterior pode conter uma hipótese de outra tese. Sem escopo explícito, não o reutilize como evidência da atual.
 if(m&&/^(?:c|campanha)(\d{2,4})$/.exec(normalizeHeader(campanhaId))?.[1]!==m[1])return false;
 if(dim==='c'){
  if(/^(?:erpmapa|tecnologiamapa)(?:empresa|chaveconta|segmentobase|localizacoesdosleads|perfilporte|sitebase|erpdocumentadooumencionado|statusevidencia|erpprioritariopesquisa|outroserpsoualternativas|motivoindividual|confianca|fonteespecifica|fonteadicional|dataevidencia|referenciamercado|coberturapesquisa|proximaacao)$/.test(k))return true;
  if(m&&/^(?:segmento|evidencia|fonte|confianca|status|localizacao|pendencias|requisitos|compatibilidade|operacao|porte|infraestrutura|tecnologia|erp)(?!.*(?:mensagem|classificacao|score|persona|leadscore))/.test(s))return true;
  return /^(?:conta|empresa|account|company)(?:segmento|atividade|operacao|operation|industry|evidencia|evidence|fonte|source|dataevidencia|porte|headcount|localizacao|location|unidade|tecnologia|technology|erp|infraestrutura|compatibilidade|requisitos|pendencias|confianca)/.test(k);
 }
 return !!m&&/^(?:persona|papeldecisorio|responsabilidadepotencial|responsabilidades|funcao|cargo|departamento|resumoprofissional)$/.test(s)||/^(?:lead|profissional|person)(?:persona|papeldecisorio|responsabilidades|responsabilidadepotencial|role|responsibilities|department|funcao|resumo|summary)$/.test(k);
}
const camposPessoa=/^(?:originalcurrentcompanyposition|currentcompanycustomposition|cargo|funcao|jobtitle|position|headline|role|currentcompanyposition|currentcompanyjobtitle|currentcompanypositiondescription|positiondescription|jobfunction|function|departamento|department|responsabilidades|responsibilities|resumoperfil|resumo|sumario|sumarioprofissional|about|summary|experiencia|experience|experiencias|competencias|skills|observacoesprofissionais|evidencia|evidencias|contexto|locationname|localizacao|location|city|cidade|state|estado|country|pais)$/;
function dadosQualificacao(header,cells,rx,basicos,dim,campanhaId=''){
 const linhas=Object.entries(basicos).filter(([,v])=>String(v||'').trim()).map(([k,v])=>k+': '+val(v,240));
 const itens=header.map((h,j)=>({h,k:normalizeHeader(h),v:cells[j]})).filter(x=>(rx.test(x.k)||campoEnriquecido(x.k,dim,campanhaId))&&String(x.v||'').trim());
 // Campos objetivos primeiro, independentemente da ordem original do CSV.
 const longo=/description|descricao|about|summary|resumo|sumario|experienc|contexto|observacoes/;
 const prioridade=x=>/segmento|industry|statusevidencia|erpdocumentado|erpprioritario|responsabilidade|persona|papeldecisorio|pendencias|dataevidencia|fonteespecifica|motivoindividual/.test(x.k)?0:campoEnriquecido(x.k,dim,campanhaId)?1:longo.test(x.k)?3:2;
 itens.sort((a,b)=>prioridade(a)-prioridade(b));
 for(const x of itens){const linha=x.h+': '+val(x.v,longo.test(x.k)?1000:400).replace(/\r?\n/g,' ').replace(/\r/g,' ');if(!linhas.includes(linha)&&linhas.join('\n').length+linha.length+1<=3000)linhas.push(linha);}
 return val(linhas.join('\n'),3000);
}
function contextoQualificacao(r,header=[],campanhaId=r.campanhaId||''){
 const cells=r.originais||[];
 return {dados_conta:header.length?dadosQualificacao(header,cells,camposConta,{empresa:r.empresa,setor:r.setor,porte:r.porte},'c',campanhaId):r.dados_conta||dadosQualificacao([],[],camposConta,{empresa:r.empresa,setor:r.setor,porte:r.porte}),dados_profissional:header.length?dadosQualificacao(header,cells,camposPessoa,{cargo:r.cargo,localizacao:r.localizacao},'p',campanhaId):r.dados_profissional||dadosQualificacao([],[],camposPessoa,{cargo:r.cargo,localizacao:r.localizacao})};
}
export function importarLote(texto,campanhaId=''){
 const {rows,separator}=parseCsvTable(texto,{maxRows:MAX_LOTE_ROWS});
 if(rows.length<2)throw Error('Inclua cabeçalho e linhas de dados.');
 const header=rows[0].map(s=>String(s).trim());if(header.some(x=>!x)||new Set(header.map(normalizeHeader)).size!==header.length)throw Error('Cabeçalhos vazios ou duplicados. Revise o CSV.');
 const fields=columnsFromCsvHeader(header),leads=[],problemas=[],seen=new Set(),indices=new Map();
 const normalizados=header.map(normalizeHeader);normalizados.forEach((h,j)=>indices.set(h,j));
 const pertinentes=/^(nome|name|fullname|nomecompleto|firstname|lastname|customfirstname|customlastname|originalfirstname|originallastname|currentcompany|currentcompanyposition|locationname|staffcount|staffcountrangestart|staffcountrangeend|cargo|funcao|jobtitle|position|headline|role|empresa|company|companyname|organizacao|account|industry|setor|segmento|localizacao|location|city|cidade|state|estado|country|pais|porte|employees|headcount|tamanhodaempresa|companysize|erp|tecnologia|technology|resumoperfil|resumo|sumario|sumarioprofissional|about|summary|descricao|descricaodaempresa|companydescription|experiencia|experience|experiencias|competencias|skills|jobfunction|function|departamento|department|responsabilidades|responsibilities|evidencia|evidencias|contexto|observacoesprofissionais|website|site|posttexto|postcontent|interacaoreal|interacao|comentariolead|comentariodolead)$/;
 const contextoCols=normalizados.flatMap((h,j)=>pertinentes.test(h)?[j]:[]);
 const interacaoIndex=normalizados.findIndex(h=>['interacaoreal','interacao','comentariodolead','comentariolead'].includes(h));
 let invalidos=0,duplicados=0;
 for(let i=1;i<rows.length;i++){
  const cells=rows[i],linha=i+1;
  if(cells.length!==header.length){invalidos++;problemas.push({linha,motivo:'Quantidade de colunas divergente'});continue;}
  const preferidos=[...new Set(fields.perfilCandidatos.map(j=>normalizeProfile(cells[j])).filter(Boolean))];
  const found=preferidos.length===1?{profile:preferidos[0]}:findLinkedInProfileInCells(cells,fields);
  if(!found.profile){invalidos++;problemas.push({linha,motivo:profileFailureReason(cells,fields)});continue;}
  if(seen.has(found.profile)){duplicados++;problemas.push({linha,motivo:'Perfil duplicado'});continue;}
  seen.add(found.profile);
  const read=(k,n)=>fields[k]>=0?val(cells[fields[k]],n):'';
  const field=(keys,n)=>{for(const k of keys){const j=indices.get(k);if(j!==undefined&&val(cells[j],n))return val(cells[j],n);}return '';};
  const nome=field(['fullname','nomecompleto','name','nome'],160)||val([field(['customfirstname','originalfirstname','firstname'],80),field(['customlastname','originallastname','lastname'],80)].filter(Boolean).join(' '),160)||read('nome',160);
  const empresa=field(['currentcompany','companyname','empresa','company'],240)||read('empresa',240);
  const cargo=field(['currentcompanyposition','jobtitle','cargo','position','funcao','jobfunction','function','role','headline'],240)||read('cargo',240);
  const primeiro_nome=field(['customfirstname','originalfirstname','firstname','primeironome'],80)||nome.split(/\s+/)[0]||'';
  const contexto=val(contextoCols.filter(j=>String(cells[j]??'').trim()).map(j=>header[j]+': '+val(cells[j],/^(resumoperfil|resumo|sumario|sumarioprofissional|about|summary|descricao|descricaodaempresa|companydescription)$/.test(normalizados[j])?1800:600)).join('\n'),3500);
  const localizacao=field(['locationname','localizacao','location','cidade','city'],240),setor=field(['industry','setor','segmento'],240),porte=field(['staffcount','employees','companysize','porte','headcount'],120);
  const lead={linha,id:String(linha),perfil:found.profile,nome,primeiro_nome,empresa,cargo,localizacao,setor,porte,...(campanhaId?{campanhaId}:{}),contexto,interacao:interacaoIndex>=0?val(cells[interacaoIndex],1800):'',originais:cells,estado:'pendente'};leads.push({...lead,...contextoQualificacao(lead,header)});
 }
 return {header,separator,leads,problemas,total:rows.length-1,invalidos,duplicados};
}

export function fichaMestreLote(r,header,escopo,meta={}){
 const c=r?.classificacao;if(!c||!CLASSES_LOTE.includes(c.classe)||!c.justificativa||!r.perfil||!r.nome||!r.empresa||!r.cargo||!escopo)return null;
 const lead={id:r.id,nome:r.nome,primeiro_nome:primeiroNomeLead(r),empresa:r.empresa,cargo:r.cargo,...contextoQualificacao(r,header,escopo.campanha_id)};
 const refs=prepararQualificacaoCompacta([lead])[0].refs,selecionadas=new Set([...(c.avaliacao?.ec||[]),...(c.avaliacao?.ep||[])]),trechos=new Set(c.evidencias||[]);
 const evidencias=refs.filter(x=>selecionadas.has(x.id)&&trechos.has(x.texto)||!selecionadas.size&&trechos.has(x.texto)).slice(0,6).map(x=>({dimensao:x.id.startsWith('c')?'conta':x.id.startsWith('p')?'profissional':'declarada',campo:x.campo.slice(0,240),texto:x.texto}));
 const retornos=Array.isArray(meta.retornos)?meta.retornos:meta.retorno?[meta.retorno]:[];
 let resposta='sem_registro',data='';
 for(const z of retornos.slice().reverse()){const hit=(z.resultados||[]).find(x=>x.perfil===r.perfil&&x.campos?.some(y=>/^repliedmessage\d+text$/.test(normalizeHeader(y.campo))&&String(y.valor||'').trim()));if(hit){const cls=z.revisaoRespostas?.[hit.id]?.classe;resposta=['positiva','neutra','negativa'].includes(cls)?cls:'recebida';data=String(z.data||'').slice(0,40);break;}}
 return normalizarFichaMestre({versao:1,escopo,conta:{empresa:r.empresa},profissional:{id:r.id,perfil:r.perfil,nome:r.nome,primeiro_nome:primeiroNomeLead(r),cargo:r.cargo},decisao:{classe:c.classe,motor:c.motor||c.versao||'',politica_id:c.politica_id||'',qualificacao_conta:c.qualificacao_conta||'',qualificacao_persona:c.qualificacao_persona||'',persona:c.persona||'',confianca:c.confianca||'',justificativa:c.justificativa,hipotese:c.hipotese_abordagem||'',limites:c.limites||'',proxima_acao:c.proxima_acao||'',interpretacao:c.interpretacao||'',liberacao:liberacaoOperacional(r)},evidencias,historico:{resposta,data,interacao:r.interacao||''}});
}
export function historicoMateriaisLote(r){
 const h=Array.isArray(r.historicoMateriais)?[...r.historicoMateriais]:[];
 if(r.mensagens||r.auditoria||r.aprovacao||r.validacaoOperacional){const antigo={classificacao:r.classificacao||null,mensagens:r.mensagens||null,auditoria:r.auditoria||null,aprovacao:r.aprovacao||null,validacaoOperacional:r.validacaoOperacional||null};if(!h.some(x=>JSON.stringify(x)===JSON.stringify(antigo)))h.push(antigo);}
 return h;
}
export function entradaLead(r,acao,header=[]){
 const item={id:r.id,nome:r.nome,empresa:r.empresa,cargo:r.cargo,contexto:acao==='classificar_lote'&&(header.length||r.dados_conta&&r.dados_profissional)?'':r.contexto,interacao:acao==='classificar_lote'?'':r.interacao,...contextoQualificacao(r,header),...(primeiroNomeLead(r)?{primeiro_nome:primeiroNomeLead(r)}:{})};
 if(acao!=='classificar_lote'){const c=r.classificacao||{};Object.assign(item,{classe:c.classe,justificativa:c.justificativa,...([PROMPT_QUALIFICACAO_VERSAO,VERSAO_MUPAC].includes(c.versao)?{inteligencia:val(JSON.stringify({fit_conta:c.fit_conta,fit_persona:c.fit_persona,qualificacao_conta:c.qualificacao_conta,qualificacao_persona:c.qualificacao_persona,persona:c.persona,confianca:c.confianca,hipotese_abordagem:c.hipotese_abordagem,limites:c.limites,proxima_acao:c.proxima_acao,interpretacao:c.interpretacao}),2000)}:{})});}
 if(acao!=='classificar_lote'&&r.fichaMestre){const f=normalizarFichaMestre(r.fichaMestre);if(f&&f.profissional.id===r.id&&f.decisao.classe===r.classificacao?.classe&&f.decisao.justificativa===r.classificacao?.justificativa)item.ficha_mestre=f;}
 if(acao==='auditar_lote')item.mensagens=r.mensagens;
 return item;
}
// Resposta de geração individual: exatamente um resultado completo ou uma falha identificada.
export function separarMensagensParciais(batch,r,header=[]){
 if(batch.length!==1)throw Error('A geração editorial requer um profissional por chamada.');
 const itens=r?.conteudo?.itens,falhas=r?.falhas??[],lead=batch[0];
 if(!Array.isArray(itens)||!Array.isArray(falhas)||itens.length+falhas.length!==1)throw Error('Resposta editorial não conciliada.');
 if(falhas.length){
  const f=falhas[0];if(f.id!==lead.id||typeof f.motivo!=='string'||!/^[A-Z_]{2,50}$/.test(f.motivo))throw Error('Falha editorial não conciliada.');
  let parcial=null,problemas=[];
  if(f.mensagens!==undefined){
   if(!mensagensLoteValidas(f.mensagens,true))throw Error('Checkpoint editorial inválido.');
   const l=entradaLead(lead,'mensagens_lote',header),p=prepararReparoEditorial(l,f.mensagens);
   if(!p.gerar.length)throw Error('Checkpoint editorial não conciliado.');
   parcial=p.mensagens;problemas=Array.isArray(f.problemas)?f.problemas.filter(x=>MSG_IDS.includes(x?.id)&&Array.isArray(x.erros)).map(x=>({id:x.id,erros:x.erros.filter(v=>typeof v==='string').map(v=>v.slice(0,150)).slice(0,8)})):[];
  }
  return {validos:[],recuperar:[{row:lead,motivo:f.motivo}],parcial,problemas};
 }
 if(itens[0]?.id!==lead.id)throw Error('Identidade editorial divergente.');
 try{return {validos:aplicarLote('mensagens_lote',batch,r.conteudo,header),recuperar:[]};}catch{return {validos:[],recuperar:[{row:lead,motivo:'VALIDACAO_LOCAL'}]};}
}
export function aplicarLote(acao,rows,result,header=[],politica=null){
 const inputs=rows.map(r=>entradaLead(r,acao,header));
 const validos=acao==='classificar_lote'&&politica?Array.isArray(result?.itens)&&result.itens.length===inputs.length&&new Set(result.itens.map(i=>i?.id)).size===inputs.length&&inputs.every(l=>validarDecisaoMupac(result.itens.find(i=>i?.id===l.id),l,politica)):validarResultadoLote(acao,result,inputs);
 if(!normalizarEntradaLote(acao,inputs)||!validos)throw Error('Resposta não cobre exatamente os leads solicitados ou a decisão MUPAC diverge.');
 const byId=new Map(result.itens.map(i=>[i.id,i]));
 return rows.map(r=>{const a=byId.get(r.id);
  if(acao==='classificar_lote')return {...r,...(r.classificacao&&!r.classificacaoAnterior?{classificacaoAnterior:r.classificacao}:{}),...(r.classificacao?{historicoClassificacoes:historicoClassificacao(r)}:{}),classificacao:{...a,versao:politica?VERSAO_MUPAC:PROMPT_QUALIFICACAO_VERSAO},classificacaoReutilizadaDe:null,validacaoOperacional:null,fichaMestre:null,historicoMateriais:historicoMateriaisLote(r),baseAprovada:false,mensagens:null,auditoria:null,aprovacao:null};
  if(acao==='mensagens_lote')return {...r,mensagens:a.mensagens,auditoria:null,aprovacao:null};
  return {...r,auditoria:a,aprovacao:null};
 });
}
export function aprovarClassificacao(r){
 if(!elegivel(r)||!r.classificacao.justificativa?.trim()||!r.empresa||!r.cargo)throw Error('Lead sem evidência suficiente para aprovação.');
 return {...r,baseAprovada:true};
}
// A/B/C autoriza preparar rascunho, não contato. Legado aprovado permanece válido.
export function liberacaoOperacional(r){
 if(!elegivel(r))return r.classificacao?.classe==='F'?'BLOQUEADA':'NAO_PRIORITARIA';
 const c=r.classificacao||{};
 if(c.motor!==VERSAO_MUPAC&&c.versao!==VERSAO_MUPAC)return 'LEGADO';
 const v=r.validacaoOperacional;
 return v?.estado==='LIBERADA'&&v.autor&&v.data&&v.evidencia?.trim()&&v.classe===c.classe&&v.politica_id===(c.politica_id||'')&&v.justificativa===c.justificativa?'LIBERADA':'PENDENTE';
}
export function registrarLiberacaoOperacional(r,{autor,evidencia,data=new Date().toISOString(),liberar=true}={}){
 if(!elegivel(r)||!classificacaoAtual(r)||!autor||typeof evidencia!=='string'||!evidencia.trim()||evidencia.length>2000||!Number.isFinite(Date.parse(data)))throw Error('Informe evidência de validação, autor e decisão A/B/C vigente.');
 const c=r.classificacao;
 const v={estado:liberar?'LIBERADA':'PENDENTE',autor,data,evidencia:evidencia.trim(),classe:c.classe,politica_id:c.politica_id||'',justificativa:c.justificativa};
 return {...r,validacaoOperacional:v,historicoLiberacoes:[...(r.historicoLiberacoes||[]),v],aprovacao:null};
}
export function aptoEditorial(r){
 return !!(r.baseAprovada&&elegivel(r)&&mensagensLoteValidas(r.mensagens,true)&&r.mensagens.every(m=>m.estado==='rascunho'||m.id==='MSG-LIKE'&&m.estado==='nao_aplicavel')&&r.auditoria?.estado==='apto');
}
export function prontoParaProducao(r){return aptoEditorial(r)&&['LEGADO','LIBERADA'].includes(liberacaoOperacional(r));}
// A seleção de um perfil ou uma sequência incompleta não equivale a texto gerado.
export function sequenciaCompleta(r){
 return mensagensLoteValidas(r?.mensagens,true)&&r.mensagens.every(m=>m.estado==='rascunho'||m.id==='MSG-LIKE'&&!String(r.interacao||'').trim()&&['pendente','nao_aplicavel'].includes(m.estado));
}
export function indicadoresLote(rows){
 const c=Object.fromEntries(CLASSES_LOTE.map(k=>[k,0]));let semClassificacao=0,base=0,gerados=0,auditados=0,prontos=0,aprovados=0;
 for(const r of rows){const k=r.classificacao?.classe;if(classificacaoAtual(r)&&Object.hasOwn(c,k))c[k]++;else semClassificacao++;if(r.baseAprovada&&elegivel(r)){base++;if(sequenciaCompleta(r)){gerados++;if(r.auditoria)auditados++;}}if(prontoParaProducao(r)){prontos++;if(r.aprovacao)aprovados++;}}
 return {...c,semClassificacao,base,gerados,auditados,prontos,aprovados,total:rows.length};
}
const csvCell=v=>{let s=String(v??'');if(/^[\s\u0000-\u001f]*[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
export function exportarLote(meta,rows,tipo){
 const baseHeaders=['IAD_PERFIL','IAD_CAMPANHA','IAD_BRIEFING','IAD_REVISAO','IAD_CLASSE','IAD_SCORE','IAD_JUSTIFICATIVA'];
 const msgHeaders=MSG_IDS.flatMap(id=>[id,id+'_CONDICAO',id+'_ESTADO']);
 const intelCampos=['fit_conta','fit_persona','persona','evidencias','confianca','hipotese_abordagem','limites','proxima_acao','versao'];
 const noEscopo=r=>tipo==='af'||r.baseAprovada&&(tipo!=='producao'||r.aprovacao&&prontoParaProducao(r));
 const incluirMupac=rows.some(r=>['MUPAC-1',VERSAO_MUPAC].includes(r.classificacao?.motor)&&noEscopo(r));
 const incluirLiberacao=rows.some(r=>[r.classificacao?.motor,r.classificacao?.versao].includes(VERSAO_MUPAC)&&noEscopo(r));
 if(incluirMupac)intelCampos.push('qualificacao_conta','qualificacao_persona','interpretacao','criterio_exclusao','politica_id','motor');
 if(incluirLiberacao)intelCampos.push('liberacao_operacional','evidencia_liberacao');
 // Preserve byte-for-byte the format of already approved historical exports.
 const incluirIntel=tipo==='af'||rows.some(r=>r.baseAprovada&&[PROMPT_QUALIFICACAO_VERSAO,'MUPAC-1',VERSAO_MUPAC].includes(r.classificacao?.versao)&&(tipo!=='producao'||r.aprovacao&&prontoParaProducao(r)));
 const intelHeaders=incluirIntel?intelCampos.map(k=>'IAD_'+k.toUpperCase()):[];
 const extras=tipo==='producao'?[...baseHeaders,...intelHeaders,...msgHeaders,'M1','M2','M3','M4','M5']:[...baseHeaders,...intelHeaders];
 // Não sobrescreve colunas originais, inclusive cabeçalhos reservados.
 const used=new Set(meta.header.map(normalizeHeader));
 const origHeader=meta.header.map(h=>{if(tipo!=='producao'||!/^m[1-5]$/.test(normalizeHeader(h)))return h;used.delete(normalizeHeader(h));let k=h+'_LEGADO',i=1;while(used.has(normalizeHeader(k)))k=h+'_LEGADO_'+(++i);used.add(normalizeHeader(k));return k;});
 const names=extras.map(n=>{let h=n,i=1;while(used.has(normalizeHeader(h)))h=n+'_'+(++i);used.add(normalizeHeader(h));return h;});
 if(tipo==='af'&&rows.some(r=>!classificacaoAtual(r)))throw Error('Conclua a classificação A–F de todos os registros antes de exportar.');
 let selecionados=tipo==='af'?rows:rows.filter(r=>r.baseAprovada&&elegivel(r)&&(tipo!=='producao'||r.aprovacao&&prontoParaProducao(r)));
 if(tipo!=='af'&&incluirMupac)selecionados=ordenarPrioridadeMupac(selecionados);
 if(!selecionados.length)throw Error('Nenhum lead aprovado para exportar.');
 const lines=[[...origHeader,...names].map(csvCell).join(',')];
 for(const r of selecionados){
  const vals=[r.perfil,meta.campanhaId,meta.briefingId,meta.revisao,r.classificacao.classe,r.classificacao.score,r.classificacao.justificativa];
  if(incluirIntel){for(const k of intelCampos)vals.push(k==='evidencias'?(r.classificacao.evidencias||[]).join(' | '):k==='liberacao_operacional'?liberacaoOperacional(r):k==='evidencia_liberacao'?r.validacaoOperacional?.evidencia||'':r.classificacao[k]||'');}
  if(tipo==='producao'){for(const id of MSG_IDS){const m=r.mensagens.find(x=>x.id===id);vals.push(m.texto,m.condicao,m.estado);}for(const id of MSG_IDS.filter(id=>/^MSG-0[1-5]$/.test(id)))vals.push(r.mensagens.find(m=>m.id===id).texto);}
  lines.push([...r.originais,...vals].map(csvCell).join(','));
 }
 return '\ufeff'+lines.join('\r\n')+'\r\n';
}
// Rascunhos em arquivo de conferência separado, inclusive pendências; nunca exportar variáveis LH.
export function exportarRascunhosABC(meta,rows){
 const selecionados=rows.filter(r=>r.baseAprovada&&elegivel(r));
 if(!selecionados.length)throw Error('Nenhum público A/B/C selecionado.');
 const usados=new Set(meta.header.map(normalizeHeader));
 const extras=['IAD_FINALIDADE','IAD_CLASSE_POTENCIAL','IAD_LIBERACAO_OPERACIONAL','IAD_JUSTIFICATIVA','IAD_PENDENCIAS',...MSG_IDS.flatMap(id=>[id+'_RASCUNHO',id+'_CONDICAO',id+'_ESTADO'])];
 const nomes=extras.map(n=>{let h=n,i=1;while(usados.has(normalizeHeader(h)))h=n+'_'+(++i);usados.add(normalizeHeader(h));return h;});
 const linhas=[[...meta.header,...nomes].map(csvCell).join(',')];
 for(const r of selecionados){const dados=['RASCUNHO - NAO ENVIAR',r.classificacao.classe,liberacaoOperacional(r),r.classificacao.justificativa,r.classificacao.limites||'',...MSG_IDS.flatMap(id=>{const m=r.mensagens?.find(x=>x.id===id);return [m?.texto||'',m?.condicao||'',m?.estado||'pendente'];})];linhas.push([...r.originais,...dados].map(csvCell).join(','));}
 return '\ufeff'+linhas.join('\r\n')+'\r\n';
}
// Amostra de revisão: não concede aprovação nem produz variáveis de envio do LH.
export function exportarAmostraLote(meta,rows){
 const ids=meta.amostra?.ids||[];if(!assinaturaAmostra(rows,ids))throw Error('Amostra incompleta. Gere e confira os exemplos primeiro.');
 const usados=new Set(meta.header.map(normalizeHeader));
 const adicionais=['IAD_PERFIL','IAD_CAMPANHA','IAD_BRIEFING','IAD_REVISAO','IAD_CLASSE','IAD_JUSTIFICATIVA','IAD_FINALIDADE',...MSG_IDS.flatMap(id=>[id,id+'_CONDICAO',id+'_ESTADO'])].map(n=>{let h=n,i=1;while(usados.has(normalizeHeader(h)))h=n+'_'+(++i);usados.add(normalizeHeader(h));return h;});
 const linhas=[[...meta.header,...adicionais].map(csvCell).join(',')];
 for(const id of ids){const r=rows.find(x=>x.id===id);const vals=[r.perfil,meta.campanhaId,meta.briefingId,meta.revisao,r.classificacao?.classe,r.classificacao?.justificativa,'AMOSTRA PARA REVISAO - NAO ENVIAR'];for(const k of MSG_IDS){const m=r.mensagens.find(x=>x.id===k);vals.push(m.texto,m.condicao,m.estado);}linhas.push([...r.originais,...vals].map(csvCell).join(','));}
 return '\ufeff'+linhas.join('\r\n')+'\r\n';
}
// Concilia apenas identificadores verificáveis. Não presume significado de eventos.
export function conciliarRetorno(texto,rows){
 const {rows:csv}=parseCsvTable(texto,{maxRows:MAX_LOTE_ROWS});
 if(csv.length<2)throw Error('Arquivo de retorno sem registros.');
 const header=csv[0],fields=columnsFromCsvHeader(header),byPerfil=new Map(rows.map(r=>[r.perfil,r]));
 const resultados=[];let semCorrespondencia=0;
 for(const cells of csv.slice(1)){const p=findLinkedInProfileInCells(cells,fields);const r=byPerfil.get(p.profile);if(!r){semCorrespondencia++;continue;}resultados.push({id:r.id,perfil:r.perfil,classe:r.classificacao?.classe||'',campos:header.map((h,i)=>({campo:h,valor:cells[i]||''}))});}
 return {total:csv.length-1,conciliados:resultados.length,perfisUnicos:new Set(resultados.map(r=>r.id)).size,semCorrespondencia,resultados,indicadores:indicadoresRetorno(header,resultados),porMensagem:indicadoresPorMensagem(resultados)};
}

// Arquivo de campos personalizados, separado do CSV original com checksum.
// Referência: https://support.linkedhelper.com/hc/en-us/articles/9035773558034-Custom-template-variables-plug-in
export function exportarCamposLH(rows){
 const chaves=['cs_msg_like','cs_msg_conecta','cs_m1','cs_m2','cs_m3','cs_m4','cs_m5'];
 const aprovados=rows.filter(r=>r.aprovacao&&prontoParaProducao(r));
 if(!aprovados.length)throw Error('Nenhum lead aprovado para exportar.');
 return '\ufeff'+[['profile_url',...chaves],...aprovados.map(r=>[r.perfil,...MSG_IDS.map(id=>r.mensagens.find(m=>m.id===id).texto)])].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
// Campos explicitamente documentados do LH. Contagens de evidências no arquivo,
// nunca taxas de campanha total se a exportação não provar o denominador.
export function indicadoresRetorno(header,resultados){
 const fields=header.map(normalizeHeader);
 const specs={convites:n=>/^inviteddate(?:iso)?$/.test(n),conexoes:n=>/^connectedat(?:iso)?$/.test(n),mensagens:n=>/^message\d+(?:text|sendat|sendatiso)$/.test(n),respostas:n=>/^repliedmessage\d+(?:text|sendat|sendatiso)$/.test(n)};
 const out={};
 for(const [key,match] of Object.entries(specs)){
  const disponivel=fields.some(match),ids=new Set(),porClasse={A:new Set(),B:new Set(),C:new Set()};
  if(disponivel)for(const r of resultados)if(r.campos.some(c=>match(normalizeHeader(c.campo))&&String(c.valor||'').trim())){
    ids.add(r.id);if(Object.hasOwn(porClasse,r.classe))porClasse[r.classe].add(r.id);
  }
  out[key]={disponivel,perfis:disponivel?ids.size:null,porClasse:disponivel?Object.fromEntries(Object.entries(porClasse).map(([k,v])=>[k,v.size])):null};
 }
 return out;
}

// Auditoria transversal: identifica textos integrais repetidos e modelos idênticos
// após substituir nome/empresa. Não atribui percentuais arbitrários de qualidade.
const normalizarMensagem=v=>String(v||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function qualidadeGlobal(rows){
 const exatos=new Map(),modelos=new Map();let total=0;
 for(const r of rows){if(!r.baseAprovada||!elegivel(r))continue;
  for(const m of r.mensagens||[]){if(m.estado!=='rascunho'||!m.texto?.trim())continue;
   const t=normalizarMensagem(m.texto);if(!t)continue;total++;
   const nomes=[r.nome,r.empresa,String(r.nome||'').split(/\s+/)[0]].map(normalizarMensagem).filter(x=>x.length>=2).sort((a,b)=>b.length-a.length);
   let modelo=' '+t+' ';for(const nome of new Set(nomes))modelo=modelo.replaceAll(' '+nome+' ',' {campo} ');
   for(const [map,key] of [[exatos,m.id+'\u0000'+t],[modelos,m.id+'\u0000'+modelo.trim()]]){const g=map.get(key)||{codigo:m.id,ids:[],texto:key.split('\u0000')[1]};g.ids.push(r.id);map.set(key,g);}
  }
 }
 const grupos=map=>[...map.values()].filter(g=>new Set(g.ids).size>1).map(g=>({...g,ids:[...new Set(g.ids)].sort()})).sort((a,b)=>a.codigo.localeCompare(b.codigo)||a.texto.localeCompare(b.texto));
 const repeticoes=grupos(exatos),templates=grupos(modelos);
 return {total,repeticoes,templates,assinatura:JSON.stringify({repeticoes,templates})};
}
// Apenas problemas objetivos ou semânticos, nunca avisos de tamanho visual.
export function planoQualidadeAutomatica(rows,amostraIds=[]){
 const base=rows.filter(r=>r.baseAprovada&&elegivel(r)&&sequenciaCompleta(r)),porId=new Map(base.map(r=>[r.id,r])),alvos=new Map();
 const alvo=r=>{if(!alvos.has(r.id))alvos.set(r.id,{id:r.id,campos:new Map(),semCodigo:false});return alvos.get(r.id);};
 const incluir=(r,id,motivo)=>{const m=r?.mensagens?.find(x=>x.id===id&&x.estado==='rascunho');if(!m)return;const a=alvo(r),erros=a.campos.get(id)||[];if(!erros.includes(motivo))erros.push(motivo);a.campos.set(id,erros);};
 for(const r of base){
  if(r.auditoria?.estado==='revisar'){const ps=r.auditoria.problemas||[];if(!ps.length)alvo(r).semCodigo=true;for(const p of ps){const ids=MSG_IDS.filter(id=>String(p).includes(id));if(!ids.length)alvo(r).semCodigo=true;for(const id of ids)incluir(r,id,'Auditoria comercial: '+String(p).slice(0,700));}}
  for(const m of r.mensagens)for(const p of problemasRedacaoMensagem(r,m))incluir(r,m.id,p);
 }
 const q=qualidadeGlobal(base);
 // Um modelo semelhante pode ser pertinente a profissionais da mesma conta
 // e função. Textos exatamente iguais, ou modelos em contextos distintos,
 // requerem diversificação. Não invente fatos para produzir variações.
 const contexto=r=>JSON.stringify([r.empresa,r.cargo,r.classificacao?.classe].map(x=>normalizarMensagem(String(x||''))));
 for(const [exato,grupos] of [[true,q.repeticoes],[false,q.templates]])for(const g of grupos){
  const rs=g.ids.map(id=>porId.get(id)).filter(Boolean);
  if(!exato&&new Set(rs.map(contexto)).size===1&&rs.every(r=>r.auditoria?.estado==='apto'))continue;
  rs.sort((a,b)=>Number(!!alvos.get(a.id)?.campos.has(g.codigo))-Number(!!alvos.get(b.id)?.campos.has(g.codigo))||Number(amostraIds.includes(b.id))-Number(amostraIds.includes(a.id))||Number(b.auditoria?.estado==='apto')-Number(a.auditoria?.estado==='apto')||Number(a.id)-Number(b.id));
  for(const r of rs.slice(1))incluir(r,g.codigo,'Diversidade contextual: diferencie a abordagem do texto anterior usando atribuições, indicadores e contexto reais; preserve a finalidade da etapa.');
 }
 return [...alvos.values()].map(a=>({id:a.id,semCodigo:a.semCodigo,problemas:[...a.campos].map(([id,erros])=>({id,erros:[...erros.slice(0,6),'Texto anterior: '+porId.get(a.id).mensagens.find(m=>m.id===id).texto.slice(0,420)]}))}));
}
export function mesclarQualidadeAutomatica(r,novas,ids){
 if(!mensagensLoteValidas(novas,true)||!ids.length||ids.some(id=>!MSG_IDS.includes(id)))throw Error('Correção editorial inválida.');
 const mensagens=r.mensagens.map(m=>ids.includes(m.id)?novas.find(x=>x.id===m.id):m);
 if(!sequenciaCompleta({...r,mensagens})||mensagens.some(m=>problemasRedacaoMensagem(r,m).length))throw Error('Correção não atende às regras de redação.');
 return {...r,mensagens,auditoria:null,aprovacao:null};
}
export function estadoCentralUnificada(rows,meta={}){
 const m=indicadoresLote(rows),o=painelOperacional(rows,meta),elegiveis=m.A+m.B+m.C;
 const plano=o.base&&o.completos===o.base&&o.auditados===o.base?planoQualidadeAutomatica(rows,meta.amostra?.ids||[]):[];
 const apto=o.base>0&&o.completos===o.base&&o.auditados===o.base&&o.aptos===o.base&&!plano.length;
 const proxima=!rows.length?'importar':!meta.importacao&&!rows.some(r=>r.classificacao)?'conferir':!elegiveis?(m.semClassificacao?'classificar':'sem_publico'):m.base<elegiveis?'publico':!o.amostra?(assinaturaAmostra(rows,meta.amostra?.ids)?'aprovar_amostra':'amostra'):o.faltam?'preparar':!apto?'qualidade':!o.aptosLiberados?'liberar':o.aprovados!==o.aptosLiberados||!meta.producao||!o.globalOK?'aprovar':'exportar';
 return {m,o,plano,apto,proxima,elegiveis,pendentesLiberacao:rows.filter(r=>liberacaoOperacional(r)==='PENDENTE').length};
}
export function qualidadeRevisada(q,revisao){return !q.repeticoes.length&&!q.templates.length||!!(revisao?.motivo?.trim()&&revisao.assinatura===q.assinatura);}
export function coorteExportada(meta,rows,tipo,hash,autor,data=new Date().toISOString()){
 if(!/^[a-f0-9]{64}$/.test(hash)||!['auditoria','lh'].includes(tipo)||!autor)throw Error('Identificação de exportação inválida.');
 const perfis=rows.filter(r=>r.aprovacao&&prontoParaProducao(r)).map(r=>({id:r.id,perfil:r.perfil,classificacao:{classe:r.classificacao.classe}}));
 if(!perfis.length)throw Error('Nenhum perfil aprovado para exportar.');
 return {id:hash,tipo,briefingId:meta.briefingId,revisao:meta.revisao,campanhaId:meta.campanhaId,hash,autor,data,perfis};
}
export function registrarCoorte(meta,coorte){
 const antigas=Array.isArray(meta.exportacoes)?meta.exportacoes:[];
 if(antigas.some(x=>x.id===coorte.id&&x.tipo===coorte.tipo))return meta;
 return {...meta,exportacoes:[...antigas,coorte]};
}
export function registrarRetorno(meta,retorno){
 const anteriores=Array.isArray(meta.retornos)?meta.retornos:meta.retorno?[{...meta.retorno,hash:null,exportacaoId:'legado',data:meta.retorno.data||'Data não registrada'}]:[];
 if(anteriores.some(x=>x.hash===retorno.hash&&x.exportacaoId===retorno.exportacaoId))return {...meta,retorno:anteriores.find(x=>x.hash===retorno.hash&&x.exportacaoId===retorno.exportacaoId)};
 return {...meta,retorno,retornos:[...anteriores,retorno]};
}


// Amostra estratificada e determinística: A/A, B/B, C; completa com
// elegíveis das demais classes quando a distribuição não permite.
export function selecionarAmostra(rows){
 const candidatos=rows.filter(r=>r.baseAprovada&&elegivel(r)),out=[];
 for(const [k,n] of [['A',2],['B',2],['C',1]]){
  const pool=candidatos.filter(r=>r.classificacao.classe===k);
  for(let i=0;i<Math.min(n,pool.length);i++){const j=n===1?Math.floor(pool.length/2):Math.floor(i*(pool.length-1)/Math.max(1,Math.min(n,pool.length)-1));out.push(pool[j].id);}
 }
 for(const r of candidatos)if(out.length<5&&!out.includes(r.id))out.push(r.id);
 return out;
}
export function assinaturaAmostra(rows,ids){
 if(!Array.isArray(ids)||!ids.length||ids.length!==Math.min(5,rows.filter(r=>r.baseAprovada&&elegivel(r)).length)||new Set(ids).size!==ids.length)return '';
 const rs=ids.map(id=>rows.find(r=>r.id===id));
 if(rs.some(r=>!r?.baseAprovada||!elegivel(r)||!sequenciaCompleta(r)))return '';
 return JSON.stringify(rs.map(r=>({id:r.id,perfil:r.perfil,classe:r.classificacao.classe,justificativa:r.classificacao.justificativa,nome:r.nome,cargo:r.cargo,empresa:r.empresa,contexto:r.contexto,interacao:r.interacao,mensagens:r.mensagens})));
}
export function amostraAprovada(rows,amostra){
 const assinatura=assinaturaAmostra(rows,amostra?.ids);
 if(!assinatura||!amostra?.aprovacao?.autor)return false;
 if(amostra.aprovacao.assinatura===assinatura)return true;
 // Reparos automáticos somente depois de reauditoria apta; a assinatura
 // humana original é preservada e edições manuais continuam a invalidá-la.
 const originais=rows.map(r=>{const a=r.reparoAmostra;return amostra.ids.includes(r.id)&&a&&r.auditoria?.estado==='apto'&&JSON.stringify(r.mensagens)===a.atual&&mensagensLoteValidas(a.original,true)?{...r,mensagens:a.original}:r;});
 return assinaturaAmostra(originais,amostra.ids)===amostra.aprovacao.assinatura;
}
export function diagnosticoImportacao(meta,rows){
 const campos=['nome','empresa','cargo','localizacao','setor','porte'];
 return {colunas:meta.header.length,campos:campos.map(k=>({campo:k,preenchidos:rows.filter(r=>r[k]?.trim()).length,ausentes:rows.filter(r=>!r[k]?.trim()).length})),semContextoEssencial:rows.filter(r=>!r.nome||!r.empresa||!r.cargo).length};
}
export const JORNADA_MENSAGENS=Object.freeze([
 ['MSG-LIKE','Reconhecer interação real','Agradecer apenas uma interação confirmada; sem ela, não aplicar.'],
 ['MSG-CONECTA','Estabelecer conexão','Contexto profissional pertinente, sem vender ou pressupor aceitação.'],
 ['MSG-01','Despertar · Warmer + Insight','Primeiro nome, agradecimento pela conexão, reflexão relevante e CTA investigativa.'],
 ['MSG-02','Ressignificar · Teach + Reframe','Acrescentar conhecimento, revelar causa possível e perguntar sobre o processo.'],
 ['MSG-03','Quantificar · CNA','Investigar variável econômica; números somente comprovados ou explicitamente hipotéticos.'],
 ['MSG-04','Transformar · A New Way','Mostrar alternativa e resultado potencial; preservar investimentos existentes quando adequado.'],
 ['MSG-05','Conduzir · Take Control','Diagnóstico com abertura confirmada; encerramento cordial se não houver resposta.']
]);
export function indicadoresPorMensagem(resultados){
 const out=new Map();
 for(const r of resultados)for(const c of r.campos){const k=normalizeHeader(c.campo).match(/^(replied)?message(\d+)(?:text|sendat|sendatiso)$/);if(!k||!String(c.valor||'').trim())continue;
  const v=out.get(k[2])||{ordem:Number(k[2]),enviadas:new Set(),respostas:new Set()};v[k[1]?'respostas':'enviadas'].add(r.id);out.set(k[2],v);
 }
 return [...out.values()].sort((a,b)=>a.ordem-b.ordem).map(v=>({ordem:v.ordem,enviadas:v.enviadas.size,respostas:v.respostas.size}));
}

export function exemplosParaGeracao(rows,amostra,alvos){
 if(!amostraAprovada(rows,amostra))return [];
 const classes=new Set(alvos.map(r=>r.classificacao?.classe)),rs=amostra.ids.map(id=>rows.find(r=>r.id===id));
 const escolhidos=[...new Set([...classes].map(k=>rs.find(r=>r.classificacao.classe===k)||rs[0]))].filter(Boolean);
 return escolhidos.map(r=>({classe:r.classificacao.classe,mensagens:r.mensagens.filter(m=>/^(?:MSG-CONECTA|MSG-0[1-5])$/.test(m.id)&&m.estado==='rascunho').map(m=>{
  let texto=m.texto;const nomes=[r.nome,r.empresa,String(r.nome||'').split(/\s+/)[0]].filter(x=>x&&x.length>1).sort((a,b)=>b.length-a.length);
  for(const n of nomes)texto=texto.split(n).join('[referência do exemplo]');
  return {id:m.id,texto:texto.slice(0,600)};
 })}));
}
// Durante a geração em massa, os exemplos aprovados não mudam se nenhum
// deles for alvo. Reutilize a referência sanitizada por classe, sem varrer
// toda a carteira a cada lead. Ao editar a própria amostra, revalide ao vivo.
export function prepararExemplosLote(rows,amostra,alvos){
 const ids=new Set(amostra?.ids||[]);
 if(alvos.some(r=>ids.has(r.id)))return lead=>exemplosParaGeracao(rows,amostra,[lead]);
 const porClasse=new Map();
 for(const lead of alvos){const classe=lead.classificacao?.classe;if(!porClasse.has(classe))porClasse.set(classe,exemplosParaGeracao(rows,amostra,[lead]));}
 return lead=>porClasse.get(lead.classificacao?.classe)||[];
}
// Estado operacional da campanha; nunca confundir a base original com o público aprovado.
export function painelOperacional(rows,meta={}){
 const base=rows.filter(r=>r.baseAprovada&&elegivel(r)),completos=base.filter(sequenciaCompleta),auditados=completos.filter(r=>r.auditoria),aptos=completos.filter(aptoEditorial),aptosLiberados=aptos.filter(prontoParaProducao),aprovados=aptosLiberados.filter(r=>r.aprovacao);
 const amostra=amostraAprovada(rows,meta.amostra),assinatura=assinaturaAmostra(rows,meta.amostra?.ids);
 const revisar=auditados.filter(r=>r.auditoria.estado==='revisar'),faltam=base.length-completos.length;
 const qualidade=qualidadeGlobal(rows),globalOK=qualidadeRevisada(qualidade,meta.qualidade);
 const proxima=!base.length?'classificar':!amostra?(assinatura?'aprovar_amostra':'gerar_amostra'):faltam?'gerar_restantes':(auditados.length<completos.length||completos.some(r=>!r.interacao&&r.mensagens.some(m=>m.id==='MSG-LIKE'&&m.estado==='pendente')))?'auditar':!globalOK?'repeticoes':revisar.length?'corrigir':!aptosLiberados.length&&aptos.length?'liberar':aprovados.length<aptosLiberados.length?'aprovar_mensagens':'exportar';
 return {base:base.length,completos:completos.length,auditados:auditados.length,aptos:aptos.length,aptosLiberados:aptosLiberados.length,aprovados:aprovados.length,revisar:revisar.length,faltam,amostra,proxima,globalOK,qualidade};
}
export function leadsParaEtapa(rows,etapa,meta={}){
 if(etapa==='auditoria')return rows.filter(r=>r.baseAprovada&&elegivel(r)&&sequenciaCompleta(r));
 if(etapa==='producao')return rows.filter(r=>r.aprovacao&&prontoParaProducao(r));
 if(etapa==='mensagens')return amostraAprovada(rows,meta.amostra)?rows.filter(r=>r.baseAprovada&&elegivel(r)):(meta.amostra?.ids||[]).map(id=>rows.find(r=>r.id===id)).filter(r=>r&&r.baseAprovada&&elegivel(r));
 return rows;
}
export function verificarRedacao(r){
 return (r.mensagens||[]).flatMap(m=>{const avisos=problemasRedacaoMensagem(r,m),t=String(m.texto||'').trim(),n=[...t.normalize('NFC').replace(/\r\n?/g,'\n')].length;
 if(m.estado==='rascunho'&&t.split(/\n\s*\n/).some(p=>p.length>180))avisos.push('Conferir parágrafos longos; linhas variam pela largura');
 return avisos.length?[{id:m.id,caracteres:n,avisos}]:[];});
}
export function assinaturaProducao(meta,rows){
 return JSON.stringify({briefing:meta.briefingId,revisao:meta.revisao,rows:rows.filter(r=>r.aprovacao&&prontoParaProducao(r)).map(r=>({id:r.id,perfil:r.perfil,classe:r.classificacao.classe,mensagens:r.mensagens,aprovacao:r.aprovacao}))});
}
export function respostasConferidas(retorno){
 const porClasse={A:{positiva:0,neutra:0,negativa:0},B:{positiva:0,neutra:0,negativa:0},C:{positiva:0,neutra:0,negativa:0}},totais={positiva:0,neutra:0,negativa:0},vistos=new Set();
 for(const r of retorno?.resultados||[]){if(vistos.has(r.id)||!r.campos.some(c=>/^repliedmessage\d+text$/.test(normalizeHeader(c.campo))&&c.valor?.trim()))continue;vistos.add(r.id);const k=retorno.revisaoRespostas?.[r.id]?.classe;if(Object.hasOwn(totais,k)){totais[k]++;if(Object.hasOwn(porClasse,r.classe))porClasse[r.classe][k]++;}}
 return {perfisComTexto:vistos.size,totais,porClasse,pendentes:vistos.size-Object.values(totais).reduce((a,b)=>a+b,0)};
}

/* XLSX nativo, sem CDN, macros, fórmulas ou dependência de IA.
   Strings inline e ZIP armazenado (OOXML), com CRC-32 e estilos de leitura. */
export function exportarABCExcel(meta,rows){
 const selecionados=rows.filter(r=>r.baseAprovada&&elegivel(r));
 if(!selecionados.length||selecionados.some(r=>!r.aprovacao||!prontoParaProducao(r)))throw Error('A planilha comercial exige todos os leads selecionados aptos e aprovados.');
 const headers=['Primeiro nome','Nome completo','Empresa','Cargo','Localização','Segmento','LinkedIn','E-mail','Telefone','Classe','Justificativa','Fit conta','Fit persona','Persona','Resumo estratégico','Hipótese de abordagem',...MSG_IDS,'Qualidade','Situação','Condições de uso'];
 const indice=aliases=>meta.header.findIndex(h=>aliases.includes(normalizeHeader(h)));
 const email=indice(['email','emailaddress','workemail','businessmail','businessemail','personalemail']),fone=indice(['phone','phone1','phonenumber','telephone','telefone','mobile','mobilephone']);
 const dados=[headers,...selecionados.map(r=>{const q=r.classificacao||{};return [primeiroNomeLead(r),r.nome,r.empresa,r.cargo,r.localizacao,r.setor,r.perfil,email<0?'':r.originais[email],fone<0?'':r.originais[fone],q.classe,q.justificativa,q.fit_conta,q.fit_persona,q.persona,r.contexto,q.hipotese_abordagem,...MSG_IDS.map(id=>r.mensagens.find(m=>m.id===id)?.texto||''),'Apta','Aprovado',r.mensagens.map(m=>m.id+': '+m.condicao).join('\n')];})];
 const xml=s=>String(s??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
 const col=i=>{let s='';for(i++;i;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s;};
 const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships',pre='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
 const largura=i=>i>=16&&i<=22?52:[10,14,15,25].includes(i)?44:i===6?45:i===1||i===2||i===3?30:20;
 const sheet=pre+'<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0"><pane xSplit="4" ySplit="1" topLeftCell="E2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="17"/><cols>'+headers.map((_,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+largura(i)+'" customWidth="1"/>').join('')+'</cols><sheetData>'+dados.map((r,j)=>'<row r="'+(j+1)+'" ht="'+(j===0?32:Math.min(409,Math.max(78,...r.map((x,i)=>String(x??'').split('\n').reduce((n,linha)=>n+Math.max(1,Math.ceil(linha.length/(largura(i)-4))),0)*16+12))))+'" customHeight="1">'+r.map((x,i)=>'<c r="'+col(i)+(j+1)+'" t="inlineStr" s="'+(j===0?1:2)+'"><is><t xml:space="preserve">'+xml(x)+'</t></is></c>').join('')+'</row>').join('')+'</sheetData><autoFilter ref="A1:'+col(headers.length-1)+dados.length+'"/></worksheet>';
 const types=pre+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
 const rels=a=>pre+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+a.map(([id,type,target])=>'<Relationship Id="'+id+'" Type="'+rel+'/'+type+'" Target="'+target+'"/>').join('')+'</Relationships>';
 const estilos=pre+'<styleSheet xmlns="'+ns+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF4B1278"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
 const entradas={'[Content_Types].xml':types,'_rels/.rels':rels([['rId1','officeDocument','xl/workbook.xml']]),'xl/workbook.xml':pre+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><bookViews><workbookView/></bookViews><sheets><sheet name="ABC - Mensagens" sheetId="1" r:id="rId1"/></sheets></workbook>','xl/_rels/workbook.xml.rels':rels([['rId1','worksheet','worksheets/sheet1.xml'],['rId2','styles','styles.xml']]),'xl/styles.xml':estilos,'xl/worksheets/sheet1.xml':sheet};
 const enc=new TextEncoder(),crcTable=Array.from({length:256},(_,i)=>{for(let k=0;k<8;k++)i=i&1?0xedb88320^(i>>>1):i>>>1;return i>>>0;}),crc=a=>{let n=0xffffffff;for(const x of a)n=crcTable[(n^x)&255]^(n>>>8);return (n^0xffffffff)>>>0;};
 const partes=[],diretorio=[];let off=0,central=0;const buffer=n=>{const a=new Uint8Array(n);return [a,new DataView(a.buffer)];};
 for(const [nome,conteudo] of Object.entries(entradas)){const n=enc.encode(nome),a=enc.encode(conteudo),hash=crc(a),[h,d]=buffer(30),[k,z]=buffer(46);d.setUint32(0,0x04034b50,true);d.setUint16(4,20,true);d.setUint32(14,hash,true);d.setUint32(18,a.length,true);d.setUint32(22,a.length,true);d.setUint16(26,n.length,true);z.setUint32(0,0x02014b50,true);z.setUint16(4,20,true);z.setUint16(6,20,true);z.setUint32(16,hash,true);z.setUint32(20,a.length,true);z.setUint32(24,a.length,true);z.setUint16(28,n.length,true);z.setUint32(42,off,true);partes.push(h,n,a);diretorio.push(k,n);off+=h.length+n.length+a.length;central+=k.length+n.length;}
 const [end,d]=buffer(22),n=Object.keys(entradas).length;d.setUint32(0,0x06054b50,true);d.setUint16(8,n,true);d.setUint16(10,n,true);d.setUint32(12,central,true);d.setUint32(16,off,true);
 const out=new Uint8Array(off+central+22);let pos=0;for(const a of [...partes,...diretorio,end]){out.set(a,pos);pos+=a.length;}return out;
}
