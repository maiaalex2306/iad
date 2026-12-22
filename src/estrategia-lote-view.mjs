import {clienteCopias} from './estrategia-lote-copia.mjs';
// Fila local, isolada pelo mesmo mecanismo IndexedDB do LinkLeads.
// Nenhuma ação externa é realizada. O gestor controla classificação e aprovação.
import {openLinkedInQueue,metaOf,saveMeta,addLeadBatch,pageOf,putLead,deleteCampaign,recuperarCopiaLocal} from './linkedin-queue-db.mjs';
import {MSG_IDS,CLASSES_LOTE,LOTE_TAMANHOS} from './estrategia-core.mjs';
import {MAX_LOTE_BYTES,importarLote,entradaLead,aplicarLote,aprovarClassificacao,prontoParaProducao,indicadoresLote,exportarLote,conciliarRetorno,exportarCamposLH,qualidadeGlobal,qualidadeRevisada,coorteExportada,registrarCoorte,registrarRetorno,selecionarAmostra,assinaturaAmostra,amostraAprovada,diagnosticoImportacao,JORNADA_MENSAGENS} from './estrategia-lote-core.mjs';
const e=(tag,t='',cl='')=>{const n=document.createElement(tag);n.textContent=t;if(cl)n.className=cl;return n;};
const help=(n,t,h)=>{n.dataset.ajudaTitulo=t;n.dataset.ajuda=h;return n;};
const b=(t,fn,h=t)=>{const n=help(e('button',t,'btn ghost'),t,h);n.type='button';n.addEventListener('click',fn);return n;};
function baixar(nome,texto,mime='text/csv'){const url=URL.createObjectURL(new Blob([texto],{type:mime+';charset=utf-8'}));const a=e('a');a.href=url;a.download=nome;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
const hashBytes=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
async function lerCsv(f){if(!f||f.size>MAX_LOTE_BYTES)throw Error('Selecione CSV de até 64 MiB.');const buf=await f.arrayBuffer(),bytes=new Uint8Array(buf);if(bytes[0]===255&&bytes[1]===254)return new TextDecoder('utf-16le').decode(buf);if(bytes[0]===254&&bytes[1]===255)return new TextDecoder('utf-16be').decode(buf);try{return new TextDecoder('utf-8',{fatal:true}).decode(buf);}catch{return new TextDecoder('windows-1252').decode(buf);}}
function tabelaPrevia(root,meta,rows,campos=['nome','empresa','cargo','perfil','localizacao','setor','porte']){
 const d=diagnosticoImportacao(meta,rows);root.append(e('p',d.colunas+' colunas · '+d.semContextoEssencial+' perfis sem nome, empresa ou cargo'));
 const cover=e('details','','es-block');cover.append(e('summary','Cobertura dos campos e cabeçalhos'),...d.campos.map(x=>e('p',x.campo+': '+x.preenchidos+' preenchidos / '+x.ausentes+' ausentes')),e('p',meta.header.join(' · '),'es-resumo'));root.append(cover);
 const wrap=e('div','','es-table-scroll'),t=e('table','','es-lote-table'),head=e('thead'),tr=e('tr');for(const k of campos)tr.append(e('th',k));head.append(tr);t.append(head);const body=e('tbody');for(const r of rows.slice(0,10)){const row=e('tr');for(const k of campos)row.append(e('td',String(r[k]||'—')));body.append(row);}t.append(body);wrap.append(t);root.append(e('h4','Prévia dos primeiros 10 registros'),wrap);
}
export function montarPreviaCsv(root){
 const fi=help(e('input'),'Ler CSV','Prévia local, sem gravar ou classificar até aprovação do briefing.');fi.type='file';fi.accept='.csv,text/csv';fi.setAttribute('aria-label','Ler CSV em rascunho');const out=e('div');root.append(e('p','Você pode conferir o arquivo antes de aprovar a estratégia. Esta prévia não grava o lote nem usa IA.'),fi,out);fi.addEventListener('change',async()=>{const f=fi.files?.[0];if(!f)return;out.replaceChildren(e('p','Lendo CSV…'));try{const x=importarLote(await lerCsv(f));out.replaceChildren(e('p',f.name+' · '+x.total+' linhas · '+x.leads.length+' perfis válidos · '+x.duplicados+' duplicados · '+x.invalidos+' inválidos'));tabelaPrevia(out,x,x.leads);}catch(err){out.replaceChildren(e('p',err.message));}});
}
export async function montarLote({root,usuario,briefing,ia,valido,etapa,analisar,nuvem}){
 const scope={userId:usuario.id,tenantId:usuario.tenantId,role:'gestor-estrategia-lote',ownerFilter:briefing.id};
 const live=()=>valido()&&root.isConnected;
 const cloud=nuvem?clienteCopias(nuvem,usuario,briefing):null;let copias=[],copiaEscolhida='',cloudMsg='',cloudAberta=false;
 let db,meta,rows=[],busy=false,stop=false,page=0,msg='',exportacaoEscolhida='',classeFiltro='';
 const alive=()=>{if(!valido())throw Error('Sessão alterada.');};
 const load=async()=>{meta=await metaOf(db,scope);rows=[];if(meta?.campaign){let from=0;while(true){alive();const rs=await pageOf(db,scope,meta.campaign,from,100);if(!rs.length)break;rows.push(...rs);from=rs.at(-1).linha+1;}}};
 const status=e('p','','small muted');status.setAttribute('role','status');
 const inform=t=>{msg=t;status.textContent=t;};
 const atualizar=async r=>{alive();await putLead(db,r);const i=rows.findIndex(v=>v.id===r.id);if(i>=0)rows[i]=r;};
 const executar=async fn=>{
  if(busy||!live())return;busy=true;stop=false;render();
  try{
   if(!navigator.locks)throw Error('Este navegador não oferece bloqueio seguro de edição em lote.');
   await navigator.locks.request('iad-estrategia-lote:'+JSON.stringify(scope),{ifAvailable:true},async lock=>{if(!lock)throw Error('Outro painel está processando este lote.');await load();await fn();});
  }catch(err){inform(err.message||'Falha no lote. Checkpoints anteriores preservados.');}
  finally{busy=false;if(live()){await load().catch(err=>inform(err.message));render();}else db?.close();}
 };
 const gravarMeta=async m=>{alive();await saveMeta(db,scope,m);meta=m;};
 const exportar=async(tipo)=>{
  const q=qualidadeGlobal(rows);if(!qualidadeRevisada(q,meta.qualidade))throw Error('Revise as repetições do lote antes de exportar.');
  const texto=tipo==='lh'?exportarCamposLH(rows):exportarLote(meta,rows,'producao');
  const hash=await hashBytes(new TextEncoder().encode(texto));
  const coorte=coorteExportada(meta,rows,tipo,hash,usuario.id);
  await gravarMeta(registrarCoorte(meta,coorte));exportacaoEscolhida=coorte.id;
  baixar(meta.campanhaId+'-'+(tipo==='lh'?'campos-LH':'producao-auditoria')+'.csv',texto);inform('Exportação registrada com SHA-256 e perfis aprovados.');
 };
 const processar=async (acao,ids=null)=>{
  if(acao==='classificar_lote'&&!meta.importacao&&!rows.some(r=>r.classificacao))throw Error('Confira e aprove a leitura do CSV primeiro.');
  if(acao==='mensagens_lote'&&!amostraAprovada(rows,meta.amostra)&&(!ids||!ids.every(id=>meta.amostra?.ids?.includes(id))))throw Error('Gere e aprove a amostra antes da produção em massa.');
  const alvos=rows.filter(r=>(!ids||ids.includes(r.id))&&(acao==='classificar_lote'?!r.classificacao:acao==='mensagens_lote'?r.baseAprovada&&!r.mensagens:r.baseAprovada&&r.mensagens&&!r.auditoria));
  let ok=0;const n=LOTE_TAMANHOS[acao];
  for(let i=0;i<alvos.length;i+=n){
   if(stop||!live())break;
   const batch=alvos.slice(i,i+n);inform('Processando '+ok+' de '+alvos.length+' registros desta operação…');
   const result=await ia({acao,briefing_id:briefing.id,revisao:briefing.revisao,leads:batch.map(r=>entradaLead(r,acao))});
   alive();if(result.briefing_id!==briefing.id||Number(result.revisao)!==Number(briefing.revisao))throw Error('A referência aprovada mudou; lote interrompido.');
   for(const r of aplicarLote(acao,batch,result.conteudo)){await atualizar(r);ok++;}
   inform('Gravados '+ok+' de '+alvos.length+' registros.');
  }
  inform((stop?'Pausado. ':'')+ok+' de '+alvos.length+' registros gravados; resultados anteriores preservados.');
 };
 const atualizarCopias=async()=>{copias=await cloud.listar();cloudMsg=copias.length+' cópia(s) disponível(is) para este briefing.';};
 const render=()=>{
  if(!live())return;root.replaceChildren();root.append(e('h3','Lote da campanha'),e('p','Checkpoints locais por empresa, gestor e briefing. Salve uma cópia versionada na empresa para recuperar em outro dispositivo. A cópia não sincroniza alterações automaticamente.','small muted'),status);status.textContent=msg;
  const controls=e('div','','es-row');root.append(controls);const escopo=t=>({download:['Baixar diagnóstico CSV','Aprovar base importada'],abc:['Classificar leads pendentes','Aprovar base A/B/C','Baixar base A/B/C'],mensagens:['Gerar 5 exemplos','Aprovar amostra','Gerar mensagens pendentes'],auditoria:['Auditar mensagens pendentes','Baixar relatório de repetição','Aprovar mensagens aptas'],producao:['Baixar planilha final','Baixar campos personalizados LH'],resultados:['Baixar retorno conciliado','Analisar resultados com IA']}[etapa]||[]).includes(t)||t==='Limpar lote local';
  const add=(t,fn,h=t,disabled=false)=>{const n=b(t,()=>executar(fn),h);n.disabled=busy||disabled;if(escopo(t))controls.append(n);return n;};
  if(busy){controls.append(b('Pausar após o lote atual',()=>{stop=true;inform('Pausa solicitada.');},'Finaliza apenas a requisição atual e preserva os checkpoints.'));return;}
  if(cloud){
   const box=e('details','','es-block');box.open=cloudAberta;box.addEventListener('toggle',()=>{cloudAberta=box.open;});box.append(e('summary','Cópias compartilhadas na empresa'),e('p','Somente gestores ativos desta empresa podem acessar as cópias. Cada versão é imutável; contém a base original e resultados do lote. Confira a legitimidade dos dados antes de compartilhar.'),e('p',cloudMsg,'small muted'));
   const carregar=b('Consultar cópias da empresa',()=>executar(atualizarCopias),'Lista versões deste briefing, sem consumir IA.');box.append(carregar);
   if(meta?.campaign){box.append(b('Salvar cópia na empresa',()=>executar(async()=>{if(!confirm('Salvar uma versão integral deste lote na área privada da empresa, disponível a seus gestores autorizados?'))return;inform('Compactando e salvando cópia…');const x=await cloud.salvar(meta,rows);if(!x?.id)throw Error('Cópia não confirmada pelo servidor.');await atualizarCopias();inform('Cópia versionada salva na empresa.');}),'Salva todos os registros e aprovações atuais em versão separada, sem sobrescrever outras versões.'));}
   if(copias.length){const sel=help(e('select'),'Cópia compartilhada','Selecione versão por data, autor e total de linhas.');sel.setAttribute('aria-label','Cópia compartilhada');for(const x of copias){const o=e('option',new Date(x.criado_em).toLocaleString('pt-BR')+' · '+x.manifesto.linhas+' leads · '+x.criado_por.slice(0,8));o.value=x.id;sel.append(o);}if(!copias.some(x=>x.id===copiaEscolhida))copiaEscolhida=copias[0].id;sel.value=copiaEscolhida;sel.addEventListener('change',()=>{copiaEscolhida=sel.value;});box.append(sel);
    const rec=b('Recuperar cópia selecionada',()=>executar(async()=>{if(meta?.campaign)throw Error('Preserve o lote local antes de recuperar outra versão.');const x=copias.find(x=>x.id===copiaEscolhida);if(!x||!confirm('Recuperar esta versão no navegador atual?'))return;const snapshot=await cloud.recuperar(x);alive();await recuperarCopiaLocal(db,scope,crypto.randomUUID(),snapshot);inform('Cópia recuperada integralmente; versão original preservada na empresa.');}),'Recupera somente quando não há lote ativo local; verifica SHA-256 das partes e grava em transação única.');rec.disabled=!!meta?.campaign;box.append(rec);}
   root.append(box);
  }
  if(!meta?.campaign){
   if(etapa!=='download'){root.append(e('p','Importe a base na etapa 03 para começar.'));return;}
   const fi=help(e('input'),'Importar CSV de leads','Arquivo legitimamente obtido, até 64 MiB e 10.000 linhas. Preserva colunas e deduplica perfis.');fi.type='file';fi.accept='.csv,text/csv';fi.setAttribute('aria-label','Importar CSV de leads');fi.addEventListener('change',()=>{const f=fi.files?.[0];if(!f)return;executar(async()=>{
    const x=importarLote(await lerCsv(f));alive();if(meta?.campaign)throw Error('Já existe lote para este briefing.');if(!x.leads.length)throw Error('Nenhum perfil válido no arquivo.');
    const campaign=crypto.randomUUID();const novo={campaign,campanhaId:briefing.conteudo.campanha_id,briefingId:briefing.id,revisao:briefing.revisao,arquivo:f.name,header:x.header,total:x.total,invalidos:x.invalidos,duplicados:x.duplicados,problemas:x.problemas};
    try{for(let i=0;i<x.leads.length;i+=350){alive();await addLeadBatch(db,scope,campaign,x.leads.slice(i,i+350));}await saveMeta(db,scope,novo);}catch(err){await deleteCampaign(db,scope,campaign).catch(()=>{});throw err;}inform('CSV importado. Revise os registros antes de aprovar.');
   });});controls.append(fi);return;
  }
  page=Math.min(page,Math.max(0,Math.ceil(rows.length/20)-1));const m=indicadoresLote(rows);root.append(e('p',meta.arquivo+' · '+meta.total+' linhas · '+m.total+' perfis válidos · '+meta.duplicados+' duplicados · '+meta.invalidos+' inválidos'));
  if(etapa==='download'){tabelaPrevia(root,meta,rows);add('Aprovar base importada',async()=>{if(confirm('Confirma a conferência do CSV e suas pendências?')){await gravarMeta({...meta,importacao:{autor:usuario.id,data:new Date().toISOString()}});inform('Base importada conferida.');}},'Registra conferência da estrutura, não a classificação.',!!meta.importacao);if(meta.importacao)root.append(e('p','Base importada conferida pelo gestor.'));}
  const stats=e('div','','es-grid');for(const [k,label] of [['A','Persona A'],['B','Persona B'],['C','Persona C'],['EXCLUIDO','Excluídos'],['PENDENTE','A verificar'],['semClassificacao','Sem classificação'],['base','Base aprovada'],['gerados','Mensagens geradas'],['auditados','Auditados'],['aprovados','Aprovados para exportar']]){const z=e('section','','es-lote-stat');z.append(e('span',label,'small muted'),e('strong',String(m[k]),'es-metric'));stats.append(z);}root.append(stats);
  if(meta.problemas?.length)add('Baixar diagnóstico CSV',async()=>baixar('diagnostico-'+meta.campanhaId+'.csv','linha,motivo\r\n'+meta.problemas.map(p=>p.linha+',"'+p.motivo.replace(/"/g,'""')+'"').join('\r\n')),'Exporta os motivos de rejeição ou duplicidade.');
  add('Classificar leads pendentes',()=>processar('classificar_lote'),'IA própria da empresa: classifica somente registros ainda não processados.',!m.semClassificacao||!meta.importacao&&!rows.some(r=>r.classificacao));
  add('Aprovar base A/B/C',async()=>{if(!confirm('Confirma a revisão dos critérios e a aprovação dos '+(m.A+m.B+m.C)+' leads elegíveis? Excluídos e pendentes ficam fora.'))return;for(const r of rows.filter(r=>!r.baseAprovada&&['A','B','C'].includes(r.classificacao?.classe)))await atualizar(aprovarClassificacao(r));inform('Base elegível aprovada pelo gestor.');},'Aprovação humana da classificação, após revisar justificativas.',!!m.semClassificacao||!(m.A+m.B+m.C));
  add('Baixar base A/B/C',async()=>baixar(meta.campanhaId+'-ABC.csv',exportarLote(meta,rows,'abc')),'Somente leads A/B/C aprovados; preserva colunas originais.',!m.base);
  if(etapa==='abc'){
   root.append(e('h4','Critérios: conta antes do profissional'),e('p','Aderência ao ICP, exclusões, responsabilidade, evidências e prioridade da persona. A/B/C não equivale à consciência do comprador.'));
   const p=briefing.conteudo?.campanha?.personas||{};for(const k of ['A','B','C']){const a=rows.filter(r=>r.classificacao?.classe===k),g=e('section','','es-block');g.append(e('h4','Classe '+k+' · '+a.length),e('p',p[k]||'Confira o critério do briefing.'));for(const r of a.slice(0,3))g.append(e('p',r.nome+' · '+r.empresa+' · '+r.cargo+' — '+r.classificacao.justificativa));root.append(g);}
  }
  const aprovAmostra=amostraAprovada(rows,meta.amostra);
  if(etapa==='mensagens'){
   root.append(e('h4','Jornada Challenger — sete diretrizes'),...JORNADA_MENSAGENS.map(([id,t,d])=>e('p',id+' · '+t+' — '+d)));
   const ids=meta.amostra?.ids||[],assinatura=assinaturaAmostra(rows,ids);
   add('Gerar 5 exemplos',async()=>{const atuais=selecionarAmostra(rows);if(!atuais.length)throw Error('Aprove a base A/B/C primeiro.');const escolhidos=meta.amostra?.ids?.every(id=>atuais.includes(id))?meta.amostra.ids:atuais;await gravarMeta({...meta,amostra:{ids:escolhidos,aprovacao:null}});await processar('mensagens_lote',escolhidos);},'Amostra A/A, B/B, C quando disponíveis; completa com as outras classes. Se houver menos de cinco, usa todos.',!m.base||aprovAmostra);
   add('Aprovar amostra',async()=>{const sig=assinaturaAmostra(rows,meta.amostra?.ids);if(!sig)throw Error('Amostra incompleta.');if(!confirm('Confirma que revisou as mensagens da amostra? A geração em massa ainda é uma ação separada.'))return;await gravarMeta({...meta,amostra:{...meta.amostra,aprovacao:{assinatura:sig,autor:usuario.id,data:new Date().toISOString()}}});inform('Amostra aprovada. Geração em massa liberada.');},'A aprovação depende dos textos e contexto exatos; edição posterior invalida a amostra.',!assinatura||aprovAmostra);
   root.append(e('p',aprovAmostra?'Amostra aprovada — geração em massa liberada.':ids.length?ids.length+' exemplos selecionados. Revise todos antes de aprovar.':'Gere primeiro até cinco exemplos representativos.','es-delivery'));
  }
  add('Gerar mensagens pendentes',()=>processar('mensagens_lote'),'Somente após aprovação da amostra. Produz os rascunhos restantes, sem envio.',!aprovAmostra||!rows.some(r=>r.baseAprovada&&!r.mensagens));
  add('Auditar mensagens pendentes',()=>processar('auditar_lote'),'Audita somente mensagens ainda sem resultado de auditoria.',!rows.some(r=>r.baseAprovada&&r.mensagens&&!r.auditoria));
  const q=qualidadeGlobal(rows),globalOK=qualidadeRevisada(q,meta.qualidade);
  const global=e('details','','es-block');global.append(e('summary','Auditoria global · '+q.total+' mensagens · '+q.repeticoes.length+' grupos de textos repetidos · '+q.templates.length+' grupos de modelos repetidos'),e('p','A comparação considera todo o lote, não apenas as chamadas individuais da IA. Modelos iguais não provam baixa qualidade; revise o contexto antes de aceitar.'));
  if(q.repeticoes.length||q.templates.length){
   for(const [nome,grupos] of [['Texto repetido',q.repeticoes],['Modelo repetido',q.templates]])for(const g of grupos.slice(0,50))global.append(e('p',nome+' · '+g.codigo+' · '+g.ids.length+' leads · linhas '+g.ids.slice(0,20).join(', ')));
   const motivo=help(e('textarea'),'Justificativa de repetição','Explique por que a repetição identificada é aceitável, após revisar o conjunto.');motivo.setAttribute('aria-label','Justificativa de repetição');motivo.value=globalOK?(meta.qualidade?.motivo||''):'';
   const aceitar=b('Registrar revisão global',()=>executar(async()=>{const atual=qualidadeGlobal(rows);if(atual.assinatura!==q.assinatura)throw Error('O lote mudou. Revise novamente.');if(!motivo.value.trim()||motivo.value.length>2000)throw Error('Informe justificativa em até 2000 caracteres.');await gravarMeta({...meta,qualidade:{assinatura:atual.assinatura,motivo:motivo.value.trim(),autor:usuario.id,data:new Date().toISOString()}});inform('Revisão global registrada.');}),'Aceita somente os grupos de repetição efetivamente revisados; alterações invalidam a revisão.');
   global.append(motivo,aceitar,e('p',globalOK?'Revisão global registrada.':'Revisão global pendente antes de aprovar ou exportar.'));
  }if(etapa==='auditoria')root.append(global);
  add('Baixar relatório de repetição',async()=>baixar(meta.campanhaId+'-repeticoes.json',JSON.stringify(qualidadeGlobal(rows),null,2),'application/json'),'Exporta todos os grupos identificados; nenhuma comparação gera novo consumo de IA.',!q.total);
  add('Aprovar mensagens aptas',async()=>{if(!qualidadeRevisada(qualidadeGlobal(rows),meta.qualidade))throw Error('Revise primeiro as repetições globais.');if(!confirm('Confirma a revisão humana de '+m.prontos+' conjuntos aptos? Não haverá envio.'))return;for(const r of rows.filter(r=>!r.aprovacao&&prontoParaProducao(r)))await atualizar({...r,aprovacao:{autor:usuario.id,data:new Date().toISOString()}});inform('Materiais aptos aprovados para exportação.');},'Aprova após revisão humana; pendências, falhas de auditoria e mensagens ausentes impedem exportação.',!globalOK||!rows.some(r=>!r.aprovacao&&prontoParaProducao(r)));
  add('Baixar planilha final',()=>exportar('auditoria'),'Planilha de auditoria com campos, estados e condições. Não reimporte como CSV original do LH com checksum.',!m.aprovados||!globalOK);
  add('Baixar campos personalizados LH',()=>exportar('lh'),'Arquivo profile_url e variáveis cs_ conforme documentação do LH. Confira o mapeamento e as condições de cada mensagem antes de qualquer execução autorizada.',!m.aprovados||!globalOK);
  const exportacoes=meta.exportacoes||[];
  if(exportacoes.length){const sel=help(e('select'),'Exportação de referência','Escolha a exportação que corresponde ao arquivo de retorno; alterações posteriores não mudam essa coorte.');sel.setAttribute('aria-label','Exportação de referência');
   for(const x of exportacoes){const o=e('option',x.tipo+' · '+x.data+' · '+x.perfis.length+' perfis');o.value=x.id;sel.append(o);}
   if(!exportacoes.some(x=>x.id===exportacaoEscolhida))exportacaoEscolhida=exportacoes.at(-1).id;sel.value=exportacaoEscolhida;sel.addEventListener('change',()=>{exportacaoEscolhida=sel.value;});if(etapa==='resultados')controls.append(sel);
   root.append(e('p',exportacoes.length+' exportação(ões) registrada(s) · '+(meta.retornos||[]).length+' retorno(s) registrado(s).'));
  }
  const retorno=help(e('input'),'Importar CSV de retorno','Concilia por URL contra os perfis da exportação selecionada; o arquivo original é identificado por SHA-256.');retorno.type='file';retorno.accept='.csv,text/csv';retorno.setAttribute('aria-label','Importar CSV de retorno');retorno.addEventListener('change',()=>{const f=retorno.files?.[0];if(f)executar(async()=>{const coorte=(meta.exportacoes||[]).find(x=>x.id===exportacaoEscolhida);
   if(!coorte&&!confirm('Não há exportação rastreada. Conciliar com os aprovados atuais como retorno legado, sem comprovar a coorte de envio?'))return;
   const hash=await hashBytes(await f.arrayBuffer()),r=conciliarRetorno(await lerCsv(f),coorte?.perfis||rows.filter(x=>x.aprovacao&&prontoParaProducao(x)));
   const anterior=(meta.retornos||[]).some(x=>x.hash===hash&&x.exportacaoId===(coorte?.id||'legado'));
   await gravarMeta(registrarRetorno(meta,{arquivo:f.name,hash,exportacaoId:coorte?.id||'legado',data:new Date().toISOString(),autor:usuario.id,...r}));inform(anterior?'Retorno já registrado; sem duplicar.':'Retorno conciliado: '+r.conciliados+' de '+r.total+' registros.');
  });});if(etapa==='resultados'){retorno.disabled=!m.aprovados&&!exportacoes.length;controls.append(retorno);}
  if(meta.retorno&&etapa==='resultados'){const r=meta.retorno;root.append(e('p','Retorno '+r.arquivo+': '+r.conciliados+'/'+r.total+' registros conciliados; '+r.perfisUnicos+' perfis únicos; '+r.semCorrespondencia+' sem correspondência.'));
   for(const [k,label] of [['convites','Convites registrados'],['conexoes','Conexões registradas'],['mensagens','Mensagens registradas'],['respostas','Respostas registradas']]){const ind=r.indicadores?.[k];root.append(e('p',label+': '+(ind?.disponivel?ind.perfis+' perfis únicos no arquivo (A '+ind.porClasse.A+', B '+ind.porClasse.B+', C '+ind.porClasse.C+')':'Fonte indisponível neste arquivo')));}
   for(const k of r.porMensagem||[])root.append(e('p','Ordem exportada '+k.ordem+': '+k.enviadas+' perfis com mensagem / '+k.respostas+' com resposta (não equivale automaticamente a M'+k.ordem+').'));for(const v of r.resultados.slice(0,5))root.append(e('p',v.perfil+' · '+(v.classe||'Sem classe')+' · '+v.campos.filter(c=>/message|invited|connected/i.test(c.campo)&&c.valor).slice(0,5).map(c=>c.campo+': '+String(c.valor).slice(0,160)).join(' | '),'es-resumo'));
   root.append(e('p','Referência: '+(r.exportacaoId&&r.exportacaoId!=='legado'?r.exportacaoId.slice(0,12)+'…':'legado, sem coorte de exportação confirmada')+'. Contagens observadas no arquivo, sem inferir atribuição temporal ou conversão global.','small muted'));if((meta.retornos||[]).length>1){const seletor=help(e('select'),'Retorno registrado','Escolha um arquivo de retorno anterior; não soma arquivos que podem se sobrepor.');seletor.setAttribute('aria-label','Retorno registrado');for(const z of meta.retornos){const o=e('option',z.arquivo+' · '+z.data);o.value=z.hash+'|'+z.exportacaoId;seletor.append(o);}seletor.value=r.hash+'|'+r.exportacaoId;seletor.addEventListener('change',()=>executar(async()=>{const z=meta.retornos.find(v=>v.hash+'|'+v.exportacaoId===seletor.value);if(z)await gravarMeta({...meta,retorno:z});}));root.append(seletor);}
   add('Baixar retorno conciliado',async()=>baixar(meta.campanhaId+'-retorno.json',JSON.stringify(meta.retorno,null,2),'application/json'),'Exporta registros conciliados e campos originais, sem inventar eventos.');
   if(analisar)add('Analisar resultados com IA',async()=>{const agregado={campanha:meta.campanhaId,total:r.total,conciliados:r.conciliados,perfisUnicos:r.perfisUnicos,semCorrespondencia:r.semCorrespondencia,indicadores:r.indicadores};await analisar(agregado);inform('Análise solicitada como rascunho estratégico.');},'Usa somente agregados observados, sem transmitir nomes ou conteúdo privado das conversas. Não altera a estratégia automaticamente.');
  }
  add('Limpar lote local',async()=>{if(!confirm('Excluir este lote local e suas aprovações? A estratégia e os arquivos exportados não serão alterados.'))return;await deleteCampaign(db,scope,meta.campaign);await saveMeta(db,scope,{campaign:null});inform('Lote local removido.');},'Remove apenas o lote deste briefing e navegador.');
  if(etapa==='download'||etapa==='resultados')return;
  let visiveis=etapa==='mensagens'&&!aprovAmostra?rows.filter(r=>meta.amostra?.ids?.includes(r.id)):etapa==='producao'?rows.filter(r=>r.aprovacao&&prontoParaProducao(r)):rows;
  if(etapa==='abc'||etapa==='auditoria'){const f=e('select');f.setAttribute('aria-label','Filtrar classe');for(const k of ['','A','B','C','EXCLUIDO','PENDENTE']){const o=e('option',k||'Todas as classes');o.value=k;f.append(o);}f.value=classeFiltro;f.addEventListener('change',()=>{classeFiltro=f.value;page=0;render();});root.append(f);if(classeFiltro)visiveis=visiveis.filter(r=>r.classificacao?.classe===classeFiltro);}
  page=Math.min(page,Math.max(0,Math.ceil(visiveis.length/20)-1));
  root.append(e('h3',etapa==='mensagens'?'Amostra e mensagens':etapa==='producao'?'Perfis liberados para produção':'Revisão dos leads'),e('p','Página '+(page+1)+' de '+Math.max(1,Math.ceil(visiveis.length/20))+' · '+visiveis.length+' registros.','small muted'));
  for(const r of visiveis.slice(page*20,page*20+20)){
   const d=e('details','','es-block');d.open=etapa==='mensagens'&&!!meta.amostra?.ids?.includes(r.id);d.append(e('summary',(r.nome||r.perfil)+' · '+(r.empresa||'Empresa não informada')+' · '+(r.classificacao?.classe||'Não classificado')));
   d.append(e('p',r.cargo||'Cargo não informado'),e('p',r.classificacao?.justificativa||'Aguardando classificação'),e('p','Score: '+(r.classificacao?.score||'Não calculado')),e('p','Evidências: '+(r.classificacao?.evidencias||[]).join(' | ')));
   if(r.classificacao&&etapa==='abc'){const edit=e('div','','es-row'),sel=help(e('select'),'Classificação revisada','Altere somente com justificativa verificável; invalida mensagens e aprovações anteriores.');sel.setAttribute('aria-label','Classificação revisada');for(const k of CLASSES_LOTE){const o=e('option',k);o.value=k;sel.append(o);}sel.value=r.classificacao.classe;const j=help(e('textarea'),'Justificativa da revisão','Informe por que a classificação deve mudar.');j.setAttribute('aria-label','Justificativa da revisão');j.value=r.classificacao.justificativa;edit.append(sel,j,b('Salvar classificação revisada',()=>executar(async()=>{if(!j.value.trim()||j.value.length>1000)throw Error('Justifique a revisão em até 1000 caracteres.');if(['A','B','C'].includes(sel.value)&&(!r.empresa||!r.cargo))throw Error('Empresa e cargo obrigatórios para A/B/C.');const atual=rows.find(x=>x.id===r.id);await atualizar({...atual,classificacao:{...atual.classificacao,classe:sel.value,score:'',justificativa:j.value.trim()},baseAprovada:false,mensagens:null,auditoria:null,aprovacao:null});inform('Classificação revisada; aprove novamente a base.');}),'Grava revisão humana e invalida materiais dependentes.'));d.append(edit);}
   if(r.mensagens&&['mensagens','auditoria','producao'].includes(etapa)){
    const edits=[];for(const m of r.mensagens){const a=help(e('textarea'),'Mensagem '+m.id,'Revise o conteúdo e mantenha as condições de envio.');a.setAttribute('aria-label','Mensagem '+m.id);a.value=m.texto;a.rows=3;a.readOnly=etapa==='producao';const label=e('label',m.id+' · '+m.estado);label.append(a);d.append(label,e('p','Condição: '+m.condicao,'small muted'));edits.push([m,a]);}
    d.append(e('p','Auditoria: '+(r.auditoria?.estado||'Pendente')+' · '+(r.auditoria?.problemas||[]).join(' | ')),b('Salvar correções das mensagens',()=>executar(async()=>{const atual=rows.find(x=>x.id===r.id),ms=edits.map(([m,a])=>{const texto=a.value.trim();if(texto.length>3000)throw Error('Mensagem excede 3000 caracteres.');return {...m,texto,estado:texto?'rascunho':'pendente'};});if(!atual.interacao&&ms.find(m=>m.id==='MSG-LIKE').texto)throw Error('LIKE requer interação real registrada.');await atualizar({...atual,mensagens:ms,auditoria:null,aprovacao:null});inform('Correções gravadas; execute a auditoria novamente.');}),'Preserva outras linhas e invalida auditoria somente deste lead.'));
    if(!r.interacao&&r.mensagens.find(m=>m.id==='MSG-LIKE')?.estado==='pendente')d.append(b('Confirmar LIKE não aplicável',()=>executar(async()=>{const atual=rows.find(x=>x.id===r.id);await atualizar({...atual,mensagens:atual.mensagens.map(m=>m.id==='MSG-LIKE'?{...m,estado:'nao_aplicavel',texto:'',condicao:'Não há interação real confirmada; não utilizar.'}:m),auditoria:null,aprovacao:null});inform('LIKE marcado como não aplicável; demais mensagens preservadas.');}),'Não inventa interação nem envia mensagem.'));
    if(etapa!=='producao')d.append(b('Regenerar mensagens deste lead',()=>executar(async()=>{const atual=rows.find(x=>x.id===r.id);if(!amostraAprovada(rows,meta.amostra)&&!meta.amostra?.ids?.includes(atual.id))throw Error('Aprove a amostra primeiro.');await atualizar({...atual,mensagens:null,auditoria:null,aprovacao:null});await processar('mensagens_lote',[atual.id]);}),'Regenera somente este lead.'));
   }root.append(d);
  }
  const nav=e('div','','es-row');const prev=b('Página anterior de leads',()=>{page--;render();}),next=b('Próxima página de leads',()=>{page++;render();});prev.disabled=page===0;next.disabled=(page+1)*20>=visiveis.length;nav.append(prev,next);root.append(nav);
 };
 try{db=await openLinkedInQueue();if(!live()){db.close();return;}await load();render();}catch(err){if(live())root.append(e('p','Lote indisponível: '+err.message));db?.close();}
 // Fecha a conexão ao sair da etapa, exceto enquanto termina a requisição atual.
 const observer=new MutationObserver(()=>{if(!root.isConnected){observer.disconnect();if(!busy)db?.close();}});
 if(live())observer.observe(document.body,{childList:true,subtree:true});
}
