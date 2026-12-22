// Fila local, isolada pelo mesmo mecanismo IndexedDB do LinkLeads.
// Nenhuma ação externa é realizada. O gestor controla classificação e aprovação.
import {openLinkedInQueue,metaOf,saveMeta,addLeadBatch,pageOf,putLead,deleteCampaign} from './linkedin-queue-db.mjs';
import {MSG_IDS,CLASSES_LOTE,LOTE_TAMANHOS} from './estrategia-core.mjs';
import {MAX_LOTE_BYTES,importarLote,entradaLead,aplicarLote,aprovarClassificacao,prontoParaProducao,indicadoresLote,exportarLote,conciliarRetorno,exportarCamposLH} from './estrategia-lote-core.mjs';
const e=(tag,t='',cl='')=>{const n=document.createElement(tag);n.textContent=t;if(cl)n.className=cl;return n;};
const help=(n,t,h)=>{n.dataset.ajudaTitulo=t;n.dataset.ajuda=h;return n;};
const b=(t,fn,h=t)=>{const n=help(e('button',t,'btn ghost'),t,h);n.type='button';n.addEventListener('click',fn);return n;};
function baixar(nome,texto,mime='text/csv'){const url=URL.createObjectURL(new Blob([texto],{type:mime+';charset=utf-8'}));const a=e('a');a.href=url;a.download=nome;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
async function lerCsv(f){if(!f||f.size>MAX_LOTE_BYTES)throw Error('Selecione CSV de até 20 MiB.');const buf=await f.arrayBuffer(),bytes=new Uint8Array(buf);if(bytes[0]===255&&bytes[1]===254)return new TextDecoder('utf-16le').decode(buf);if(bytes[0]===254&&bytes[1]===255)return new TextDecoder('utf-16be').decode(buf);try{return new TextDecoder('utf-8',{fatal:true}).decode(buf);}catch{return new TextDecoder('windows-1252').decode(buf);}}
export async function montarLote({root,usuario,briefing,ia,valido,etapa,analisar}){
 const scope={userId:usuario.id,tenantId:usuario.tenantId,role:'gestor-estrategia-lote',ownerFilter:briefing.id};
 const live=()=>valido()&&root.isConnected;
 let db,meta,rows=[],busy=false,stop=false,page=0,msg='';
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
 const processar=async (acao,ids=null)=>{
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
 const render=()=>{
  if(!live())return;root.replaceChildren();root.append(e('h3','Lote da campanha'),e('p','Armazenamento local deste navegador, separado por empresa, gestor e briefing. Não sincroniza entre dispositivos. Preserve o CSV original e os arquivos exportados.','small muted'),status);status.textContent=msg;
  const controls=e('div','','es-row');root.append(controls);
  const add=(t,fn,h=t,disabled=false)=>{const n=b(t,()=>executar(fn),h);n.disabled=busy||disabled;controls.append(n);return n;};
  if(busy){controls.append(b('Pausar após o lote atual',()=>{stop=true;inform('Pausa solicitada.');},'Finaliza apenas a requisição atual e preserva os checkpoints.'));return;}
  if(!meta?.campaign){
   const fi=help(e('input'),'Importar CSV de leads','Arquivo legitimamente obtido, até 20 MiB e 10.000 linhas. Preserva colunas e deduplica perfis.');fi.type='file';fi.accept='.csv,text/csv';fi.setAttribute('aria-label','Importar CSV de leads');fi.addEventListener('change',()=>{const f=fi.files?.[0];if(!f)return;executar(async()=>{
    const x=importarLote(await lerCsv(f));alive();if(meta?.campaign)throw Error('Já existe lote para este briefing.');if(!x.leads.length)throw Error('Nenhum perfil válido no arquivo.');
    const campaign=crypto.randomUUID();const novo={campaign,campanhaId:briefing.conteudo.campanha_id,briefingId:briefing.id,revisao:briefing.revisao,arquivo:f.name,header:x.header,total:x.total,invalidos:x.invalidos,duplicados:x.duplicados,problemas:x.problemas};
    try{for(let i=0;i<x.leads.length;i+=350){alive();await addLeadBatch(db,scope,campaign,x.leads.slice(i,i+350));}await saveMeta(db,scope,novo);}catch(err){await deleteCampaign(db,scope,campaign).catch(()=>{});throw err;}inform('CSV importado. Revise os registros antes de aprovar.');
   });});controls.append(fi);return;
  }
  page=Math.min(page,Math.max(0,Math.ceil(rows.length/20)-1));const m=indicadoresLote(rows);root.append(e('p',meta.arquivo+' · '+meta.total+' linhas · '+m.total+' perfis válidos · '+meta.duplicados+' duplicados · '+meta.invalidos+' inválidos'));
  const stats=e('div','','es-grid');for(const [k,label] of [['A','Persona A'],['B','Persona B'],['C','Persona C'],['EXCLUIDO','Excluídos'],['PENDENTE','A verificar'],['semClassificacao','Sem classificação'],['base','Base aprovada'],['gerados','Mensagens geradas'],['auditados','Auditados'],['aprovados','Aprovados para exportar']]){const z=e('section','','es-lote-stat');z.append(e('span',label,'small muted'),e('strong',String(m[k]),'es-metric'));stats.append(z);}root.append(stats);
  if(meta.problemas?.length)add('Baixar diagnóstico CSV',async()=>baixar('diagnostico-'+meta.campanhaId+'.csv','linha,motivo\r\n'+meta.problemas.map(p=>p.linha+',"'+p.motivo.replace(/"/g,'""')+'"').join('\r\n')),'Exporta os motivos de rejeição ou duplicidade.');
  add('Classificar leads pendentes',()=>processar('classificar_lote'),'IA própria da empresa: classifica somente registros ainda não processados.',!m.semClassificacao);
  add('Aprovar base A/B/C',async()=>{if(!confirm('Confirma a revisão dos critérios e a aprovação dos '+(m.A+m.B+m.C)+' leads elegíveis? Excluídos e pendentes ficam fora.'))return;for(const r of rows.filter(r=>!r.baseAprovada&&['A','B','C'].includes(r.classificacao?.classe)))await atualizar(aprovarClassificacao(r));inform('Base elegível aprovada pelo gestor.');},'Aprovação humana da classificação, após revisar justificativas.',!!m.semClassificacao||!(m.A+m.B+m.C));
  add('Baixar base A/B/C',async()=>baixar(meta.campanhaId+'-ABC.csv',exportarLote(meta,rows,'abc')),'Somente leads A/B/C aprovados; preserva colunas originais.',!m.base);
  add('Gerar mensagens pendentes',()=>processar('mensagens_lote'),'Produz sete rascunhos por lead aprovado; LIKE sem contexto fica pendente.',!rows.some(r=>r.baseAprovada&&!r.mensagens));
  add('Auditar mensagens pendentes',()=>processar('auditar_lote'),'Audita somente mensagens ainda sem resultado de auditoria.',!rows.some(r=>r.baseAprovada&&r.mensagens&&!r.auditoria));
  add('Aprovar mensagens aptas',async()=>{if(!confirm('Confirma a revisão humana de '+m.prontos+' conjuntos aptos? Não haverá envio.'))return;for(const r of rows.filter(r=>!r.aprovacao&&prontoParaProducao(r)))await atualizar({...r,aprovacao:{autor:usuario.id,data:new Date().toISOString()}});inform('Materiais aptos aprovados para exportação.');},'Aprova após revisão humana; pendências, falhas de auditoria e mensagens ausentes impedem exportação.',!rows.some(r=>!r.aprovacao&&prontoParaProducao(r)));
  add('Baixar planilha final',async()=>baixar(meta.campanhaId+'-producao-auditoria.csv',exportarLote(meta,rows,'producao')),'Planilha de auditoria com campos, estados e condições. Não reimporte como CSV original do LH com checksum.',!m.aprovados);
  add('Baixar campos personalizados LH',async()=>baixar(meta.campanhaId+'-campos-LH.csv',exportarCamposLH(rows)),'Arquivo profile_url e variáveis cs_ conforme documentação do LH. Confira o mapeamento e as condições de cada mensagem antes de qualquer execução autorizada.',!m.aprovados);
  const retorno=help(e('input'),'Importar CSV de retorno','Concilia eventos por URL de perfil, sem presumir métricas ou significado dos campos.');retorno.type='file';retorno.accept='.csv,text/csv';retorno.setAttribute('aria-label','Importar CSV de retorno');retorno.addEventListener('change',()=>{const f=retorno.files?.[0];if(f)executar(async()=>{const r=conciliarRetorno(await lerCsv(f),rows.filter(x=>x.aprovacao&&prontoParaProducao(x)));meta={...meta,retorno:{arquivo:f.name,...r}};await saveMeta(db,scope,meta);inform('Retorno conciliado: '+r.conciliados+' de '+r.total+' registros.');});});if(etapa==='resultados'){retorno.disabled=!m.aprovados;controls.append(retorno);}
  if(meta.retorno){const r=meta.retorno;root.append(e('p','Retorno '+r.arquivo+': '+r.conciliados+'/'+r.total+' registros conciliados; '+r.perfisUnicos+' perfis únicos; '+r.semCorrespondencia+' sem correspondência.'));
   for(const [k,label] of [['convites','Convites registrados'],['mensagens','Mensagens registradas'],['respostas','Respostas registradas']]){const ind=r.indicadores?.[k];root.append(e('p',label+': '+(ind?.disponivel?ind.perfis+' perfis únicos no arquivo (A '+ind.porClasse.A+', B '+ind.porClasse.B+', C '+ind.porClasse.C+')':'Fonte indisponível neste arquivo')));}
   root.append(e('p','Contagens observadas no retorno importado. Não representam conversão global; o denominador integral e o período precisam ser confirmados.','small muted'));
   add('Baixar retorno conciliado',async()=>baixar(meta.campanhaId+'-retorno.json',JSON.stringify(meta.retorno,null,2),'application/json'),'Exporta registros conciliados e campos originais, sem inventar eventos.');
   if(analisar)add('Analisar resultados com IA',async()=>{const agregado={campanha:meta.campanhaId,total:r.total,conciliados:r.conciliados,perfisUnicos:r.perfisUnicos,semCorrespondencia:r.semCorrespondencia,indicadores:r.indicadores};await analisar(agregado);inform('Análise solicitada como rascunho estratégico.');},'Usa somente agregados observados, sem transmitir nomes ou conteúdo privado das conversas. Não altera a estratégia automaticamente.');
  }
  add('Limpar lote local',async()=>{if(!confirm('Excluir este lote local e suas aprovações? A estratégia e os arquivos exportados não serão alterados.'))return;await deleteCampaign(db,scope,meta.campaign);await saveMeta(db,scope,{campaign:null});inform('Lote local removido.');},'Remove apenas o lote deste briefing e navegador.');
  root.append(e('h3','Revisão dos leads'),e('p','Página '+(page+1)+' de '+Math.max(1,Math.ceil(rows.length/20))+' · confira os motivos e as mensagens antes de aprovar.','small muted'));
  for(const r of rows.slice(page*20,page*20+20)){
   const d=e('details','','es-block');d.append(e('summary',(r.nome||r.perfil)+' · '+(r.empresa||'Empresa não informada')+' · '+(r.classificacao?.classe||'Não classificado')));
   d.append(e('p',r.cargo||'Cargo não informado'),e('p',r.classificacao?.justificativa||'Aguardando classificação'),e('p','Score: '+(r.classificacao?.score||'Não calculado')),e('p','Evidências: '+(r.classificacao?.evidencias||[]).join(' | ')));
   if(r.classificacao){const edit=e('div','','es-row'),sel=help(e('select'),'Classificação revisada','Altere somente com justificativa verificável; invalida mensagens e aprovações anteriores.');sel.setAttribute('aria-label','Classificação revisada');for(const k of CLASSES_LOTE){const o=e('option',k);o.value=k;sel.append(o);}sel.value=r.classificacao.classe;const j=help(e('textarea'),'Justificativa da revisão','Informe por que a classificação deve mudar.');j.setAttribute('aria-label','Justificativa da revisão');j.value=r.classificacao.justificativa;edit.append(sel,j,b('Salvar classificação revisada',()=>executar(async()=>{if(!j.value.trim()||j.value.length>1000)throw Error('Justifique a revisão em até 1000 caracteres.');if(['A','B','C'].includes(sel.value)&&(!r.empresa||!r.cargo))throw Error('Empresa e cargo obrigatórios para A/B/C.');const atual=rows.find(x=>x.id===r.id);await atualizar({...atual,classificacao:{...atual.classificacao,classe:sel.value,score:'',justificativa:j.value.trim()},baseAprovada:false,mensagens:null,auditoria:null,aprovacao:null});inform('Classificação revisada; aprove novamente a base.');}),'Grava revisão humana e invalida materiais dependentes.'));d.append(edit);}
   if(r.mensagens){
    const edits=[];for(const m of r.mensagens){const a=help(e('textarea'),'Mensagem '+m.id,'Revise o conteúdo e mantenha as condições de envio.');a.setAttribute('aria-label','Mensagem '+m.id);a.value=m.texto;a.rows=3;const label=e('label',m.id+' · '+m.estado);label.append(a);d.append(label,e('p','Condição: '+m.condicao,'small muted'));edits.push([m,a]);}
    d.append(e('p','Auditoria: '+(r.auditoria?.estado||'Pendente')+' · '+(r.auditoria?.problemas||[]).join(' | ')),b('Salvar correções das mensagens',()=>executar(async()=>{const atual=rows.find(x=>x.id===r.id),ms=edits.map(([m,a])=>{const texto=a.value.trim();if(texto.length>3000)throw Error('Mensagem excede 3000 caracteres.');return {...m,texto,estado:texto?'rascunho':'pendente'};});if(!atual.interacao&&ms.find(m=>m.id==='MSG-LIKE').texto)throw Error('LIKE requer interação real registrada.');await atualizar({...atual,mensagens:ms,auditoria:null,aprovacao:null});inform('Correções gravadas; execute a auditoria novamente.');}),'Preserva outras linhas e invalida auditoria somente deste lead.'));
    if(!r.interacao&&r.mensagens.find(m=>m.id==='MSG-LIKE')?.estado==='pendente')d.append(b('Confirmar LIKE não aplicável',()=>executar(async()=>{const atual=rows.find(x=>x.id===r.id);await atualizar({...atual,mensagens:atual.mensagens.map(m=>m.id==='MSG-LIKE'?{...m,estado:'nao_aplicavel',texto:'',condicao:'Não há interação real confirmada; não utilizar.'}:m),auditoria:null,aprovacao:null});inform('LIKE marcado como não aplicável; demais mensagens preservadas.');}),'Não inventa interação nem envia mensagem.'));
    d.append(b('Regenerar mensagens deste lead',()=>executar(async()=>{const atual=rows.find(x=>x.id===r.id);await atualizar({...atual,mensagens:null,auditoria:null,aprovacao:null});await processar('mensagens_lote',[atual.id]);}),'Retira e regenera apenas os rascunhos deste lead.'));
   }root.append(d);
  }
  const nav=e('div','','es-row');const prev=b('Página anterior de leads',()=>{page--;render();}),next=b('Próxima página de leads',()=>{page++;render();});prev.disabled=page===0;next.disabled=(page+1)*20>=rows.length;nav.append(prev,next);root.append(nav);
 };
 try{db=await openLinkedInQueue();if(!live()){db.close();return;}await load();render();}catch(err){if(live())root.append(e('p','Lote indisponível: '+err.message));db?.close();}
 // Fecha a conexão ao sair da etapa, exceto enquanto termina a requisição atual.
 const observer=new MutationObserver(()=>{if(!root.isConnected){observer.disconnect();if(!busy)db?.close();}});
 if(live())observer.observe(document.body,{childList:true,subtree:true});
}
