import {MLV,CHALLENGER,TESE,COREOGRAFIA,ESTADOS,TIPOS,ACOES,normalizar,divisaoTexto,temValidacao,podeAcessar,urlPublica,calcularCNA,lerProcessamento,marcarProcessamento,listarCampanhas,trechosEstrategicos,subdividirTrechoEstrategico,CODIGO_LIMITE_SAIDA,CODIGO_COBERTURA,avaliarDocumento,planejarLeitura,registrarFaixaPendente,removerDocumentoAtivo,restaurarDocumentoAtivo,prepararConsolidacao,reconciliarDocumento,planejarConsolidacao} from './estrategia-core.mjs';
const tabs=[['visao','Visão estratégica'],['atas','Atas e conhecimento'],['mlv','MLV Canvas'],['challenger','Challenger Sales'],['radar','Radar estratégico'],['analise','Prospecção e pipeline'],['criacao','Central de criação'],['historico','Histórico e aprovações']];
const nomes={campanha:'Campanha completa',post:'Post',email:'E-mail',linkedin:'LinkedIn',whatsapp:'WhatsApp',consulta:'Consultor estratégico',reuniao:'Roteiro de reunião'};
const mime={pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',txt:'text/plain',md:'text/markdown',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',csv:'text/csv',vtt:'text/vtt',srt:'application/x-subrip'};
function e(tag,text='',cls=''){const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;}
function add(parent,...nodes){parent.append(...nodes.filter(Boolean));return parent;}
function btn(t,fn,cls='btn'){const b=e('button',t,cls);b.type='button';b.addEventListener('click',fn);return b;}
function field(t,control){const l=e('label',t,'es-label');l.append(control);return l;}
function input(value,fn,placeholder=''){const n=e('input');n.type='text';n.value=value||'';n.placeholder=placeholder;n.addEventListener('input',()=>fn(n.value));return n;}
function area(value,fn,rows=4){const n=e('textarea');n.rows=rows;n.value=value||'';n.addEventListener('input',()=>fn(n.value));return n;}
function select(items,value,fn){const n=e('select');for(const [v,t] of items){const o=e('option',t);o.value=v;n.append(o);}n.value=value;n.addEventListener('change',()=>fn(n.value));return n;}
const status={P:'Pendente',A:'Aprovado',AJ:'Aprovado com ajuste',N:'Não aplicável'};
const tipo={fato:'Fato registrado',decisao:'Decisão registrada',hipotese:'Hipótese',pendencia:'Pendente'};
function card(t,desc){const c=e('section','','es-card');if(t)c.append(e('h3',t));if(desc)c.append(e('p',desc,'small muted'));return c;}
function dataBR(v){return v?new Date(v).toLocaleString('pt-BR'):'';}
async function sha(buffer){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',buffer))].map(v=>v.toString(16).padStart(2,'0')).join('');}
export async function mountEstrategia({root,nuvem,usuario,valido,lerDocumentos}){
 if(!valido()||!podeAcessar(usuario,nuvem.sessao()))return;
 const perfil=await nuvem.meuPerfil();if(!valido())return;
 if(!perfil||perfil.papel!=='gestor'||perfil.ativo!==true||perfil.tenant_id!==usuario.tenantId){root.textContent='Acesso restrito ao gestor ativo da empresa.';return;}
 if(!document.getElementById('iad-estrategia-css')){const link=e('link');link.id='iad-estrategia-css';link.rel='stylesheet';link.href=new URL('assets/estrategia.css',document.baseURI).href;document.head.append(link);}
 const state={tab:'visao',working:normalizar(null),latest:null,oficial:null,docs:[],history:[],actions:[],dirty:false,busy:false,message:'',docId:null,ataTitulo:'',ataTexto:'',file:null,termos:'',objetivo:'',tipoAcao:'campanha',campanhaAlvo:'',monitor:[],docOffset:0,actOffset:0,historyOffset:0,baseRevision:0,actionEdits:{},cna:{},iaAtiva:false,imports:[],selectedDocs:new Set(),progress:null,logs:[]};
 const logKey='iad:estrategia:log:'+usuario.tenantId+':'+usuario.id;
 try{const l=JSON.parse(sessionStorage.getItem(logKey)||'[]');if(Array.isArray(l))state.logs=l.slice(-500);}catch{}
 const q=(t,p={})=>nuvem.estrategiaDados('listar',{tabela:t,...p});
 const insert=(t,dados)=>nuvem.estrategiaDados('inserir',{tabela:t,dados});
 const atualizarIA=async()=>{try{const c=await nuvem.estrategiaStatusIA();check();state.iaAtiva=c?.modo==='byok'&&c?.tem_segredo===true;}catch{state.iaAtiva=false;}};
 const ia=async p=>{await atualizarIA();check();if(!state.iaAtiva)throw Error('Cadastre a chave de IA própria da empresa em Configuração → IA por empresa. Seus documentos e rascunhos continuam disponíveis.');return nuvem.estrategiaIA(p);};
 const check=()=>{if(!valido())throw Error('Sessão ou tela alterada.');};
 const mark=()=>{state.dirty=true;const n=root.querySelector('[data-es-dirty]');if(n)n.textContent='Alterações não gravadas';};
 async function load(reset=true){
 const [docs,last,approved,history,actions,monitor]=await Promise.all([
 q('documentos',{select:'id,titulo,criado_em,hash_texto',order:'criado_em.desc',limit:100,offset:state.docOffset}),
 q('revisoes',{order:'revisao.desc',limit:1}),
 q('revisoes',{estado:'aprovado',order:'revisao.desc',limit:1}),
 q('revisoes',{select:'revisao,revisao_base,estado,documento_id,criado_em',order:'revisao.desc',limit:100,offset:state.historyOffset}),
 q('acoes',{order:'criado_em.desc',limit:50,offset:state.actOffset}),q('monitor',{order:'criado_em.desc',limit:20})]);
 check();state.docs=docs;state.latest=last[0]||null;state.oficial=approved[0]||null;state.history=history;state.actions=actions;state.monitor=monitor;
 if(reset){state.working=normalizar(state.latest?.conteudo);state.baseRevision=state.latest?.revisao||0;state.docId=state.latest?.documento_id||null;state.termos=state.oficial?.conteudo?.radar?.termos||'';state.dirty=false;}
 state.docs=state.docs.filter(d=>!state.working.documentos_removidos.includes(d.id));for(const id of state.working.documentos_removidos)state.selectedDocs.delete(id);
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
 function abrirLog(){
 const existente=root.querySelector('[data-es-log]');if(existente){existente.close();existente.remove();}
 const d=e('dialog','','es-progress');d.dataset.esLog='1';d.setAttribute('aria-label','Log da estratégia comercial');
 const conteudo=e('pre',textoLog());conteudo.style.whiteSpace='pre-wrap';conteudo.style.overflowWrap='anywhere';conteudo.style.maxHeight='55vh';conteudo.style.overflow='auto';conteudo.tabIndex=0;
 const fechar=()=>{d.close();d.remove();};
 d.addEventListener('cancel',ev=>{ev.preventDefault();fechar();});
 add(d,e('h3','Log'),e('p','Eventos desta sessão, checkpoints, pendências e histórico de revisões.','small muted'),conteudo,add(e('div','','es-row'),btn('Exportar log (TXT)',()=>{const url=URL.createObjectURL(new Blob([textoLog()],{type:'text/plain;charset=utf-8'}));const a=e('a');a.href=url;a.download='IaD_Estrategia_Log_'+new Date().toISOString().replace(/[:.]/g,'-')+'.txt';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}),btn('Fechar',fechar,'btn ghost')));root.append(d);d.showModal();
 }
 function show(msg){log('Estado',msg);state.message=msg;const n=root.querySelector('[data-es-status]');if(n)n.textContent=msg;}
 async function run(fn){if(state.busy||!valido())return;state.busy=true;root.querySelectorAll('button,input,textarea,select').forEach(n=>{n.disabled=true;});try{await fn();check();}
 catch(err){if(valido()){log('Erro',err?.message||'Falha na operação.',{codigo:err?.code||'',status:err?.status||null});state.message='Operação com pendências. Consulte o Log.';}}
 finally{state.busy=false;if(valido())render();}}
 async function save(estado){
 log('Gravação iniciada',estado,{revisao:state.baseRevision+1});
 if(estado==='aprovado'&&!temValidacao(state.working))throw Error('Valide pelo menos um bloco antes de aprovar a versão.');
 const r=state.baseRevision+1;
 try{const rows=await insert('revisoes',{revisao:r,revisao_base:state.baseRevision||null,documento_id:state.docId,estado,conteudo:normalizar(state.working)});check();if(!rows?.length)throw Error('Não houve confirmação de gravação.');state.baseRevision=rows[0].revisao;state.latest=rows[0];state.working=normalizar(rows[0].conteudo);state.dirty=false;if(estado==='aprovado')state.oficial=rows[0];}
 catch(err){if(err.status===409||err.code==='23505')throw Error('Outro gestor criou uma revisão. Seu texto foi preservado nesta tela; copie ou compare com a revisão nova antes de reaplicar.');throw err;}
 await load(false);log('Revisão gravada',estado,{revisao:state.baseRevision});show(estado==='aprovado'?'Versão oficial aprovada e gravada.':'Rascunho gravado.');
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
 await registrarDocumento({texto:state.ataTexto,titulo:state.ataTitulo,file:state.file});
 state.ataTitulo='';state.ataTexto='';state.file=null;state.docOffset=0;await load(false);show('Ata registrada. Selecione Analisar com IA para construir ou atualizar a estratégia.');
 }
 async function selecionarArquivos(files){
 if(files.length===1&&!state.imports.length){
 const f=files[0];state.file=f;state.ataTitulo=f.name;state.ataTexto='';validarArquivo(f);
 const leitor=await lerDocumentos();check();state.ataTexto=await leitor.ler(f);check();
 if(!state.ataTexto||state.ataTexto.endsWith('[…cortado…]')){state.ataTexto='';throw Error('Texto não extraído integralmente. Cole a transcrição conferida (até 2 MB). O original continua selecionado.');}
 show('Texto extraído; confira antes de registrar.');return;
 }
 const novos=[];for(const f of files){
 if(state.imports.some(a=>a.file.name===f.name&&a.file.size===f.size&&a.file.lastModified===f.lastModified))continue;
 const a={file:f,titulo:f.name,texto:'',erro:''};state.imports.push(a);novos.push(a);
 }
 const leitor=await lerDocumentos();check();
 for(const a of novos){try{validarArquivo(a.file);a.texto=await leitor.ler(a.file);check();if(!a.texto||a.texto.endsWith('[…cortado…]')){a.texto='';throw Error('Texto não extraído integralmente. Cole o texto conferido.');}}catch(err){check();a.erro=err.message||'Não foi possível extrair o texto.';}}
 show('Lote preparado: '+state.imports.length+' arquivo(s). Confira o texto de cada documento antes de registrar.');
 }
 async function gravarLote(){
 let ok=0;const falhas=[];
 for(const a of state.imports){check();try{const doc=await registrarDocumento(a);check();state.selectedDocs.add(doc.id);ok++;}
 catch(err){check();a.erro=err.message||'Falha ao registrar.';falhas.push(a);}}
 state.imports=falhas;state.docOffset=0;await load(false);
 show('Lote de importação: '+ok+' documento(s) registrado(s), '+falhas.length+' pendente(s). Os documentos registrados foram selecionados para análise.');
 }
 function desenharProgresso(){
 if(!valido()||!state.progress)return;const p=state.progress;
 let dialog=root.querySelector('[data-es-progress]');
 if(!dialog){dialog=e('dialog','','es-progress');dialog.dataset.esProgress='1';dialog.setAttribute('aria-labelledby','es-progress-title');dialog.addEventListener('cancel',ev=>{ev.preventDefault();if(!state.progress?.running){state.progress=null;dialog.close();dialog.remove();}});root.append(dialog);}
 const h=e('h3',p.running?'Análise estratégica com IA':p.erros.length?'Análise finalizada com pendências':'Análise concluída');h.id='es-progress-title';
 const total=e('p',p.finalizados+' de '+p.total+' documento(s) examinados · '+p.ok+' concluídos · '+p.erros.length+' com pendências','small muted');
 const bar=e('progress');bar.max=Math.max(1,p.total);bar.value=p.ok;bar.setAttribute('aria-label','Documentos concluídos com sucesso');
 const etapa=e('p',p.etapa,'es-progress-stage');etapa.setAttribute('role','status');
 const atual=e('p',p.titulo?'Documento: '+p.titulo:'Preparando documentos…','small muted');
 const tempo=e('p','Tempo decorrido: '+Math.floor(((p.fim||Date.now())-p.inicio)/1000)+' s','small muted');tempo.dataset.esTempo='1';
 const partes=e('progress');partes.max=Math.max(1,p.caracteres);partes.value=p.gravados;partes.setAttribute('aria-label','Caracteres com checkpoint confirmado do documento atual');
 dialog.replaceChildren(h,total,bar,atual,etapa);
 if(p.caracteres){dialog.append(e('p','Texto com checkpoint confirmado: '+p.gravados+' / '+p.caracteres+' caracteres','small muted'),partes);}
 dialog.append(tempo);
 if(p.erros.length)dialog.append(e('p','Há pendências. Consulte o Log.','small muted'));
 if(!p.running){
 const preenchidos=g=>Object.values(state.working[g]).filter(v=>v.texto).length;
 dialog.append(e('p','Documentos concluídos: '+p.ok+' · MLV preenchidos: '+preenchidos('mlv')+'/13 · Challenger preenchidos: '+preenchidos('challenger')+'/7 · Teses: '+state.working.teses.length));
 dialog.append(e('p','Resultados confirmados permanecem como rascunho. Nenhuma aprovação automática.'));
 dialog.append(add(e('div','','es-row'),btn('Log',abrirLog,'btn ghost'),btn('Conferir resultados',()=>{state.progress=null;dialog.close();dialog.remove();})));
 }
 if(!dialog.open)dialog.showModal();
 }
 function progresso(patch){if(state.progress){Object.assign(state.progress,patch);desenharProgresso();}}
 async function reconciliarLocal(id,texto,titulo){
 const r=reconciliarDocumento(state.working,id,texto);
 if(!r.eventos.length)return;
 state.working=r.conteudo;state.docId=id;mark();await save('rascunho');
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
 if(!partes.length&&!avaliacao.ok)throw Error('O texto já foi examinado; revise as pendências de consolidação. '+avaliacao.pendencias.join(' | '));
 for(let i=0;i<partes.length;i++){
  check();const parte=partes[i],etapa='Analisando trecho '+(i+1)+' de '+partes.length+'…';log('Extração iniciada',etapa,{documento:docs[0].titulo,...parte});progresso({etapa});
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
  if(Array.isArray(r.diagnosticos))for(const d of r.diagnosticos)log(d.pendente?'Pendência de validação':'Normalização aplicada',String(d.campo||'')+' · unidades '+(Array.isArray(d.unidades)?d.unidades.join(', '):''),{documento:docs[0].titulo,...parte,codigo:String(d.codigo||'')});
  state.working=normalizar(r.conteudo);avaliacao=avaliarDocumento(state.working,id,texto.length);
  state.working.processamento=marcarProcessamento(state.working.processamento,id,avaliacao.caracteres,texto.length,avaliacao.ok);
  state.docId=id;mark();progresso({etapa:'Gravando trecho '+(i+1)+' de '+partes.length+'…'});await save('rascunho');
  log('Checkpoint confirmado',avaliacao.confirmados+'/'+texto.length+' caracteres confirmados; '+avaliacao.examinados+' examinados.',{documento:docs[0].titulo,...parte,revisao:state.baseRevision});
  progresso({gravados:avaliacao.confirmados,etapa:avaliacao.confirmados<avaliacao.examinados?'Trecho gravado. Pendências isoladas.':'Trecho gravado.'});
 }
 await reconciliarLocal(id,texto,docs[0].titulo);avaliacao=avaliarDocumento(state.working,id,texto.length);
 if(!avaliacao.ok)throw Error('Leitura examinada: '+avaliacao.examinados+' / '+texto.length+' caracteres; confirmados: '+avaliacao.confirmados+'. Pendências: '+avaliacao.pendencias.join(' | '));
 }
 async function analisarLote(ids,reprocessar=false){
 // Gravar alterações deliberadas antes da análise, sem aprová-las; em
 // conflito, preservar a edição local e não consumir créditos de IA.
 if(state.dirty){log('Sincronização','Gravação automática do rascunho antes da análise.');await save('rascunho');}else await load(true);
 const unicos=[...new Set(ids)].filter(id=>!state.working.documentos_removidos.includes(id));if(!unicos.length)throw Error('Selecione pelo menos um documento ativo.');
 const p={running:true,total:unicos.length,finalizados:0,ok:0,erros:[],titulo:'',etapa:'Preparando análise…',caracteres:0,gravados:0,inicio:Date.now()};
 state.progress=p;desenharProgresso();
 const timer=setInterval(()=>{if(!valido())return;const n=root.querySelector('[data-es-tempo]');if(n)n.textContent='Tempo decorrido: '+Math.floor((Date.now()-p.inicio)/1000)+' s';},1000);
 try{
 for(const id of unicos){
  check();p.titulo=state.docs.find(d=>d.id===id)?.titulo||id;progresso({etapa:'Preparando documento…',gravados:0,caracteres:0});
  try{await analisarAta(id,reprocessar);check();p.ok++;state.selectedDocs.delete(id);}
  catch(err){check();const detalhe=err.message||'Falha na análise.';p.erros.push(p.titulo+': '+detalhe);log('Documento com pendências',detalhe,{documento:p.titulo,codigo:err.code||''});}
  p.finalizados++;progresso({});
  // Conflitos ou gravações não confirmadas não permitem sobrescrever o
  // rascunho local. Pendências de IA em outros documentos são independentes.
  if(state.dirty)break;
 }
 if(!p.erros.length&&p.ok===p.total){state.tab='mlv';show('Rascunho atualizado com IA. Revise os blocos pendentes e compare com a versão oficial.');}
 else{state.tab='atas';show('Análise: '+p.ok+' concluído(s), '+p.erros.length+' com pendências, '+(p.total-p.finalizados)+' não iniciados. Consulte o Log.');}
 }finally{clearInterval(timer);p.running=false;p.fim=Date.now();p.etapa=p.erros.length?'Confira as pendências. Retome os documentos selecionados sem reenviar os originais.':'Processamento finalizado.';if(valido())desenharProgresso();}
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
 async function consolidarEstrategia(){
 if(state.dirty)await save('rascunho');else await load(true);
 const destinos=[...MLV.map(b=>'mlv:'+b[0]),...CHALLENGER.map(b=>'challenger:'+b[0])];
 const plano=planejarConsolidacao(state.working,destinos),fila=plano.lotes.flat();
 let ok=0,falhas=plano.pendencias.length;log('Consolidação iniciada',fila.length+' blocos elegíveis.');
 for(const d of plano.pendencias)log('Pendência de consolidação',d+': contexto individual excede o limite; fontes preservadas.');
 if(!fila.length){show(plano.pendencias.length?'Consolidação com pendências. Consulte o Log.':'Não há blocos com fontes elegíveis para consolidação.');return;}
 for(let i=0;i<plano.lotes.length;i++){
  const lote=plano.lotes[i];check();show('Consolidando estratégia '+(i+1)+'/'+plano.lotes.length+'…');
  let r;
  try{r=await ia({acao:'consolidar',revisao:state.baseRevision,destinos:lote});check();}
  catch(err){check();log('Consolidação não confirmada',err.message||'Falha de IA.',{codigo:err.code||'',status:err.status||null});falhas+=plano.lotes.slice(i).flat().length;break;}
  if(!r?.conteudo||Number(r.revisao)!==Number(state.baseRevision))throw Error('Revisão de consolidação não confirmada. Rascunho preservado.');
  for(const p of r.pendencias||[])log('Pendência de consolidação',p);
  falhas+=(r.pendencias||[]).length;
  if(r.confirmados?.length){state.working=normalizar(r.conteudo);state.docId=null;mark();await save('rascunho');ok+=r.confirmados.length;log('Consolidação gravada',r.confirmados.join(', '),{revisao:state.baseRevision});}
 }
 show('Consolidação: '+ok+' bloco(s) atualizado(s). '+(falhas?'Pendências no Log.':'Revise antes de aprovar.'));
 }
 async function gerarTodasCampanhas(){
 await load(false);const oficial=state.oficial;if(!oficial)throw Error('Aprove a estratégia antes de gerar campanhas.');
 const campanhas=listarCampanhas(oficial.conteudo);if(!campanhas.length)throw Error('Não há campanhas identificadas em documentos validados.');
 const existentes=await q('acoes',{revisao:oficial.revisao,limit:100});check();
 const feitos=new Set(existentes.filter(a=>a.tipo==='campanha'&&Number(a.revisao)===Number(oficial.revisao)&&a.conteudo?.campanha_id&&a.conteudo?.campanha).map(a=>a.conteudo.campanha_id));
 let ok=0,erros=0;for(const c of campanhas){
  if(feitos.has(c.id))continue;check();
  if(Number(state.oficial?.revisao)!==Number(oficial.revisao))throw Error('A estratégia oficial mudou; materiais anteriores preservados.');
  show('Gerando campanha '+c.id+'…');
  try{await gerar('campanha',{objetivo:'Desenvolver campanha '+c.id+' conforme os documentos validados',campanha:c.id,revisao:oficial.revisao});ok++;log('Campanha gravada',c.id,{revisao:oficial.revisao});}
  catch(err){check();log('Campanha com pendência',c.id+': '+(err.message||'Falha na criação.'),{codigo:err.code||'',status:err.status||null});erros++;break;}
 }
 show('Campanhas: '+ok+' gerada(s), '+campanhas.filter(c=>feitos.has(c.id)).length+' já registrada(s). '+(erros?'Operação interrompida; consulte o Log.':'Materiais em rascunho.'));
 }
 async function gerar(acao,extra={}){
 if(acao==='indicadores'){state.indicadores=await nuvem.estrategiaIndicadores();check();show('Indicadores atualizados.');return;}
 if(!state.oficial)throw Error('Aprove uma estratégia antes de gerar ações.');
 const r=await ia({acao,...extra});check();if(!r||r.erro||!r.conteudo)throw Error(r?.erro||'Resposta inválida.');
 if(extra.revisao!=null&&Number(r.revisao)!==Number(extra.revisao))throw Error('A versão oficial mudou; material não gravado.');
 const tipoAcao=acao;
 const rows=await insert('acoes',{revisao:r.revisao,tipo:tipoAcao,conteudo:r.conteudo});check();if(!rows?.length)throw Error('Resultado não confirmado.');
 await load(false);state.selecionada=rows[0].id;show('Resultado gravado como rascunho. Nenhum conteúdo foi enviado.');
 }
 function bloco(grupo,b){
 const id=b[0],v=state.working[grupo][id],d=e('details','','es-block');d.append(e('summary',id+' · '+b[b.length-1]+' — '+status[v.estado]));
 const official=state.oficial?.conteudo?.[grupo]?.[id];
 if(official?.texto&&official.texto!==v.texto)d.append(e('p','Versão oficial: '+official.texto,'es-prev'));
 add(d,field('Conteúdo',area(v.texto,x=>{v.texto=x;v.estado='P';v.evidencias=[];mark();d.querySelector('summary').textContent=id+' · '+b[b.length-1]+' — Pendente';d.querySelectorAll('select')[1].value='P';})),field('Natureza',select(TIPOS.map(t=>[t,tipo[t]]),v.tipo,x=>{v.tipo=x;v.estado='P';mark();d.querySelector('summary').textContent=id+' · '+b[b.length-1]+' — Pendente';d.querySelectorAll('select')[1].value='P';})),
 field('Validação do gestor',select(ESTADOS.map(t=>[t,status[t]]),v.estado,x=>{v.estado=x;mark();d.querySelector('summary').textContent=id+' · '+b[b.length-1]+' — '+status[x];})),
 field('Pendência / responsável / prazo',input(v.pendencia,x=>{v.pendencia=x;mark();})));
 if(v.evidencias.length){const list=e('ul');for(const ev of v.evidencias)list.append(e('li',ev.trecho+' · ata '+ev.documento));d.append(e('strong','Evidências da ata'),list);}
 return d;
 }
 function tese(t,i){
 const d=e('details','','es-block');d.append(e('summary',(t.campanha?t.campanha+' · ':'')+(t.titulo||'Nova tese')+' — '+status[t.estado]));
 for(const [k,label] of [['titulo','Título'],['oferta','Oferta'],['segmento','Segmento'],['persona','Persona'],['decisao','Mapa decisório / próximo compromisso']])d.append(field(label,input(t[k],x=>{t[k]=x;t.estado='P';mark();})));
 d.append(e('h4','Decision Map'));for(const [k,label] of [['dono','Dono do problema'],['mobilizador','Mobilizador'],['validador','Validador técnico'],['patrocinador','Patrocinador'],['decisor','Decisor econômico'],['bloqueador','Influenciadores e bloqueadores']])d.append(field(label,input(t.mapa?.[k],x=>{t.mapa=t.mapa||{};t.mapa[k]=x;t.estado='P';mark();})));if(t.evidencias?.length)d.append(e('p',t.evidencias.map(v=>v.trecho+' · ata '+v.documento).join('\n')));
 d.append(e('h4','9 etapas da tese ACR'));TESE.forEach((k,j)=>d.append(field((j+1)+'. '+k,area(t.etapas[j],x=>{t.etapas[j]=x;t.estado='P';mark();},2))));
 d.append(e('h4','6 movimentos da conversa'));COREOGRAFIA.forEach((k,j)=>d.append(field((j+1)+'. '+k,area(t.coreografia[j],x=>{t.coreografia[j]=x;t.estado='P';mark();},2))));
 d.append(field('Validação',select(ESTADOS.map(x=>[x,status[x]]),t.estado,x=>{t.estado=x;mark();})));
 d.append(btn('Remover do rascunho',()=>{state.working.teses.splice(i,1);mark();render();},'btn ghost'));return d;
 }
 function actionView(a){
 const c=card((a.conteudo?.titulo||a.tipo)+' · '+(a.estado==='aprovado'?'Aprovado':'Rascunho'),dataBR(a.criado_em)+' · revisão '+(a.revisao||'—'));
 if(Array.isArray(a.conteudo?.noticias)){for(const n of a.conteudo.noticias){const d=card(n.titulo,n.publicacao+' · '+(n.evento||'Data do evento não informada'));d.append(e('p',n.resumo),e('p','Oportunidade: '+n.oportunidade),e('p','Ação: '+n.acao));d.append(btn('Planejar campanha',()=>{state.tipoAcao='campanha';state.objetivo='Avaliar a oportunidade a partir da notícia: '+n.titulo+' | '+n.url+' | '+n.oportunidade;state.tab='criacao';render();},'btn ghost'));const u=urlPublica(n.url);if(u){const l=e('a','Fonte citada');l.href=u;l.target='_blank';l.rel='noopener noreferrer';d.append(l);}c.append(d);}
 if(!a.conteudo.noticias.length)c.append(e('p','Nenhuma notícia com fonte e data elegíveis retornada.'));
 }else if(a.tipo==='analise'){
 c.append(e('p',a.conteudo?.texto||'Análise registrada.'));
 for(const r of a.conteudo?.recomendacoes||[]){
 const d=card('Recomendação: '+r.grupo+' '+r.id,r.justificativa||'');d.append(e('p',r.mudanca||''),e('p','Evidência: '+(r.evidencia||'A validar')));
 if(state.working[r.grupo]?.[r.id]&&r.mudanca)d.append(btn('Aplicar ao rascunho',()=>{const v=state.working[r.grupo][r.id];v.texto=r.mudanca;v.tipo='hipotese';v.estado='P';v.evidencias=[];v.pendencia='Recomendação de análise '+a.id+' — '+(r.evidencia||'Validar evidência');mark();state.tab=r.grupo;render();},'btn ghost'));
 c.append(d);
 }
 for(const r of a.conteudo?.acoes||[])c.append(e('p',r.titulo+' · '+r.canal+' — '+r.motivo));
 }else{const txt=a.conteudo?.texto||JSON.stringify(a.conteudo,null,2);const editor=area(state.actionEdits[a.id]??txt,x=>{state.actionEdits[a.id]=x;},8);if(a.estado==='aprovado')editor.readOnly=true;c.append(editor);
 c.append(btn('Copiar material',()=>run(async()=>{await navigator.clipboard.writeText(editor.value);show('Copiado.');}),'btn ghost'));
 if(a.estado==='rascunho'&&ACOES.includes(a.tipo)&&!state.actions.some(x=>x.anterior_id===a.id))c.append(btn('Aprovar material editado',()=>run(async()=>{await insert('acoes',{tipo:a.tipo,revisao:a.revisao,estado:'aprovado',anterior_id:a.id,conteudo:{...a.conteudo,texto:editor.value}});await load(false);show('Material aprovado. Não foi disparado.');})));
 }
 return c;
 }
 function render(){
 if(!valido())return;root.replaceChildren();const dirty=e('span',state.dirty?'Alterações não gravadas':'Rascunho sincronizado','small muted');dirty.dataset.esDirty='1';
 const controls=e('div','','es-row');add(controls,e('strong','Empresa: '+(perfil.tenants?.nome||'autorizada')),dirty,btn('Gravar rascunho',()=>run(()=>save('rascunho'))),btn('Aprovar estratégia',()=>run(()=>save('aprovado'))),btn('Log',abrirLog,'btn ghost'));
 root.append(controls);
 if(!state.iaAtiva)root.append(e('p','IA indisponível: configure a chave própria da empresa em Configuração → IA por empresa. Atas, MLV, Challenger, cálculos e histórico continuam disponíveis.','small muted'));
 const nav=e('nav','','es-tabs');for(const [id,t] of tabs){const b=btn(t,()=>{state.tab=id;render();},'btn '+(state.tab===id?'':'ghost'));b.setAttribute('aria-pressed',String(state.tab===id));nav.append(b);}root.append(nav);
 const msg=e('p',state.message,'es-status');msg.dataset.esStatus='1';msg.setAttribute('role','status');root.append(msg);
 if(state.tab==='visao'){
 const g=e('div','','es-grid');for(const [label,val] of [['MLV validados',Object.values(state.working.mlv).filter(v=>['A','AJ','N'].includes(v.estado)).length+' / 13'],['Challenger validados',Object.values(state.working.challenger).filter(v=>['A','AJ','N'].includes(v.estado)).length+' / 7'],['Teses',state.working.teses.length],['Versão oficial',state.oficial?.revisao||'Pendente']]){const c=card(label);c.append(e('strong',String(val),'es-metric'));g.append(c);}root.append(g,btn('Consolidar estratégia com IA',()=>run(consolidarEstrategia)),card('Como começar','Insira atas e documentos, analise com IA, valide os blocos do MLV e do Challenger e aprove uma versão. Use somente a estratégia aprovada para conteúdos e diagnóstico. A IA não envia mensagens.'));
 }else if(state.tab==='atas'){
 const c=card('Registrar ata','PDF textual, DOCX e demais formatos suportados. Máximo de 20 MB por original. Selecione um ou vários arquivos e confira os textos antes de registrar.');
 const fi=e('input');fi.type='file';fi.multiple=true;fi.accept=Object.keys(mime).map(x=>'.'+x).join(',');fi.addEventListener('change',()=>{const files=[...(fi.files||[])];if(files.length)run(()=>selecionarArquivos(files));});
 add(c,fi,state.file?e('p','Original selecionado: '+state.file.name):null,field('Título',input(state.ataTitulo,x=>state.ataTitulo=x)),field('Texto da ata',area(state.ataTexto,x=>state.ataTexto=x,8)),btn('Registrar ata e original',()=>run(gravarAta)));
 if(state.imports.length){
 const lote=card('Conferir lote — '+state.imports.length+' arquivo(s)','Cada documento será registrado separadamente. Corrija textos ou remova arquivos antes de confirmar.');
 for(const a of state.imports){
 const item=card(a.file.name,a.erro||'Texto extraído; confira antes de registrar.');
 add(item,field('Título',input(a.titulo,x=>a.titulo=x)),field('Texto da ata',area(a.texto,x=>a.texto=x,5)),btn('Remover do lote',()=>{state.imports=state.imports.filter(x=>x!==a);render();},'btn ghost'));lote.append(item);}
 lote.append(btn('Registrar documentos do lote',()=>run(gravarLote)));c.append(lote);}
 root.append(c);const out=e('div');out.dataset.esArquivos='1';for(const f of state.arquivos||[])out.append(btn('Baixar '+f.nome,()=>run(async()=>{const b=await nuvem.estrategiaArquivo(f.caminho);check();const u=URL.createObjectURL(b),a=e('a');a.href=u;a.download=f.nome;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);}),'btn ghost'));root.append(out);
 const selecionar=e('input');selecionar.type='checkbox';selecionar.checked=state.docs.length>0&&state.docs.every(d=>state.selectedDocs.has(d.id));
 selecionar.addEventListener('change',()=>{for(const d of state.docs){if(selecionar.checked)state.selectedDocs.add(d.id);else state.selectedDocs.delete(d.id);}render();});
 const analisarSelecionados=btn('Analisar selecionados com IA ('+state.selectedDocs.size+')',()=>run(()=>analisarLote([...state.selectedDocs])));analisarSelecionados.disabled=!state.selectedDocs.size;
 root.append(add(e('div','','es-row'),field('Selecionar documentos desta página',selecionar),analisarSelecionados));
 for(const d of state.docs){const r=card(d.titulo,dataBR(d.criado_em));const cb=e('input');cb.type='checkbox';cb.checked=state.selectedDocs.has(d.id);cb.addEventListener('change',()=>{if(cb.checked)state.selectedDocs.add(d.id);else state.selectedDocs.delete(d.id);render();});add(r,field('Selecionar '+d.titulo,cb),btn('Analisar com IA',()=>run(()=>analisarLote([d.id]))),btn('Consultar texto',()=>run(async()=>{const a=await q('documentos',{id:d.id,limit:1});check();state.ataTitulo=a[0].titulo;state.ataTexto=a[0].texto;state.file=null;show('Texto carregado para consulta.');}),'btn ghost'),btn('Originais privados',()=>run(()=>baixar(d.id)),'btn ghost'));const k=state.working.conhecimento[d.id];if(k){r.append(e('p',k.tipo+' · '+k.itens.length+' informações extraídas','small muted'));const detalhes=e('details');detalhes.append(e('summary','Conferir inventário documental'));for(const item of k.itens){const z=card([item.campanha,item.codigo,item.tema].filter(Boolean).join(' · '),item.categoria+' · '+item.tipo);z.append(e('p',item.texto));for(const ev of item.evidencias)z.append(e('p','Fonte literal: '+ev.trecho,'small muted'));detalhes.append(z);}r.append(detalhes);const valid=e('input');valid.type='checkbox';valid.checked=k.validado;const proc=state.working.processamento.documentos[d.id];const avaliacao=proc?avaliarDocumento(state.working,d.id,proc.total):null;if(avaliacao)r.append(e('p',avaliacao.ok?'Análise concluída':Math.round(100*avaliacao.confirmados/Math.max(1,proc.total))+'% confirmado · Pendências no Log','small muted'));valid.disabled=!proc?.completo||!avaliacao?.ok;valid.addEventListener('change',()=>{k.validado=valid.checked;mark();});r.append(field('Validar conhecimento deste documento para uso após aprovação da estratégia',valid));}if(state.working.processamento.documentos[d.id]?.fim>0)r.append(btn('Reanalisar documento',()=>run(()=>analisarLote([d.id],true)),'btn ghost'));r.append(btn('Remover documento',()=>run(()=>removerDocumento(d)),'btn ghost'));root.append(r);}
 root.append(btn('Página anterior',()=>run(async()=>{state.docOffset=Math.max(0,state.docOffset-100);await load(false);}),'btn ghost'),btn('Mais atas',()=>run(async()=>{state.docOffset+=100;await load(false);}),'btn ghost'));
 }else if(state.tab==='mlv'){
 root.append(e('p','Cinco pilares · 13 blocos · Cada alteração é um rascunho até aprovação do gestor.'));
 for(const p of ['Mercado','Dor','Valor','Aquisição','Economia']){const group=card(p);const grid=e('div','','es-grid');for(const b of MLV.filter(b=>b[1]===p))grid.append(bloco('mlv',b));group.append(grid);root.append(group);}
 }else if(state.tab==='challenger'){
 const c=card('Sete blocos de aplicação','Teach, Tailor, Take Control e tensão construtiva, com insight, reframe e CNA.');const g=e('div','','es-grid');CHALLENGER.forEach(b=>g.append(bloco('challenger',b)));c.append(g);root.append(c);
 const ts=card('Biblioteca de teses','Arquitetura ACR de nove etapas e seis movimentos de conversa.');state.working.teses.forEach((t,i)=>ts.append(tese(t,i)));ts.append(btn('Nova tese',()=>{state.working.teses.push({titulo:'Nova tese '+(state.working.teses.length+1),oferta:'',segmento:'',persona:'',etapas:TESE.map(()=>''),coreografia:COREOGRAFIA.map(()=>''),decisao:'',estado:'P'});mark();render();}));root.append(ts);
 const cna=card('Simulador CNA e retorno','Cenário calculado com dados informados pelo gestor. Capacidade liberada não é automaticamente economia de caixa.');
 const result=e('p');const moeda=x=>x===null?'Não calculável':x.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 const atualizar=()=>{const x=calcularCNA(state.cna);result.textContent='Horas/mês: '+x.horas.toFixed(1)+' · Capacidade: '+moeda(x.capacidade)+' · Economia: '+moeda(x.economia)+' · Benefício líquido: '+moeda(x.liquido)+' · Payback: '+(x.payback===null?'Não atingido':x.payback.toFixed(1)+' meses')+' · ROI 12m: '+(x.roi===null?'N/D':x.roi.toFixed(1)+'%');};
 const campos=e('div','','es-grid');for(const [k,l] of [['volume','Operações/mês'],['minutos','Minutos evitáveis'],['custoHora','Custo/hora R$'],['percentual','Conversão em economia %'],['investimento','Investimento R$'],['mensalidade','Custo mensal R$']]){const n=e('input');n.type='number';n.min='0';n.value=state.cna[k]||'';n.addEventListener('input',()=>{state.cna[k]=n.value;atualizar();});campos.append(field(l,n));}cna.append(campos,result);atualizar();root.append(cna);
 }else if(state.tab==='radar'){
 const c=card('Radar de mercado','A pesquisa envia somente termos públicos ao provedor web. Notícias exigem URL citada e data recente.');const cb=e('input');cb.type='checkbox';cb.checked=state.working.radar.automatico;cb.addEventListener('change',()=>{state.working.radar.automatico=cb.checked;mark();});
 add(c,field('Temas públicos a monitorar',input(state.working.radar.termos,x=>{state.working.radar.termos=x;mark();},'Setor, tecnologia, legislação…')),field('Solicitar monitoramento periódico após aprovação',cb),
 field('Pesquisa pontual (termos públicos)',input(state.termos,x=>state.termos=x)),
 btn('Pesquisar notícias agora',()=>run(()=>gerar('mercado',{termos:state.termos}))));
 const monitor=card('Monitoramento em servidor',state.oficial?.conteudo?.radar?.automatico?'Ativado na versão oficial; notícias diárias e análise semanal, conforme disponibilidade da IA.':'Desativado. Configure temas públicos e aprove a estratégia para ativar.');for(const j of state.monitor)monitor.append(e('p',j.tipo+' · '+j.status+' · '+dataBR(j.criado_em)+(j.erro?' · '+j.erro:'')));root.append(c,monitor);state.actions.filter(a=>a.tipo==='mercado').forEach(a=>root.append(actionView(a)));
 }else if(state.tab==='analise'){
 const c=card('Prospecção e pipeline','Oportunidades registradas no período de 90 dias, agrupadas por campanha e etapa. Não equivale à taxa de resposta ou conversão.');
 add(c,btn('Consultar indicadores',()=>run(()=>gerar('indicadores'))),btn('Analisar e recomendar com IA',()=>run(()=>gerar('analise'))));
 if(state.indicadores){const p=state.indicadores;c.append(e('p','Total: '+p.total+' · '+p.inicio+' a '+p.fim));for(const s of p.etapas||[])c.append(e('p',s.etapa+': '+s.total));for(const s of p.campanhas||[])c.append(e('p',s.campanha+': '+s.total+' oportunidades / '+s.contas+' contas'));}
 root.append(c);state.actions.filter(a=>a.tipo==='analise').forEach(a=>root.append(actionView(a)));
 }else if(state.tab==='criacao'){
 const c=card('Central de criação e consultor IA','Utiliza a última estratégia oficial e os documentos validados. Gere uma campanha por vez com ICP, pesquisas, sete diretrizes de mensagens e cinco temas de posts. Não publica nem dispara.');
 const campanhas=listarCampanhas(state.oficial?.conteudo);
 add(c,field('Tipo de material',select(ACOES.map(k=>[k,nomes[k]]),state.tipoAcao,x=>{state.tipoAcao=x;render();})));
 if(state.tipoAcao==='campanha'&&campanhas.length){if(!campanhas.some(x=>x.id===state.campanhaAlvo))state.campanhaAlvo=campanhas[0].id;add(c,field('Campanha identificada nos documentos validados',select(campanhas.map(x=>[x.id,x.titulo]),state.campanhaAlvo,x=>state.campanhaAlvo=x)));}
 add(c,field('Objetivo e contexto',area(state.objetivo,x=>state.objetivo=x,5)),btn('Gerar com IA',()=>run(()=>gerar(state.tipoAcao,{objetivo:state.objetivo||(state.tipoAcao==='campanha'&&state.campanhaAlvo?'Desenvolver campanha '+state.campanhaAlvo+' conforme os documentos validados':''),...(state.tipoAcao==='campanha'&&campanhas.length?{campanha:state.campanhaAlvo}:{})}))));
 if(campanhas.length)c.append(btn('Gerar todas as campanhas',()=>run(gerarTodasCampanhas)));root.append(c);state.actions.filter(a=>ACOES.includes(a.tipo)).forEach(a=>root.append(actionView(a)));
 }else if(state.tab==='historico'){
 const c=card('Histórico de revisões','A versão oficial é a última aprovada. Abrir uma versão anterior cria um rascunho local; não sobrescreve histórico.');
 for(const h of state.history){const r=e('div','','es-row');add(r,e('span','Versão '+h.revisao+' · '+h.estado+' · '+dataBR(h.criado_em)),btn('Abrir para comparar',()=>run(async()=>{if(state.dirty)throw Error('Grave o rascunho antes de abrir outra versão.');const a=await q('revisoes',{revisao:h.revisao,limit:1});check();if(!a.length)throw Error('Revisão não encontrada.');state.working=normalizar(a[0].conteudo);for(const id of normalizar(state.latest?.conteudo).documentos_removidos)state.working=removerDocumentoAtivo(state.working,id);state.baseRevision=state.latest?.revisao||0;state.docId=a[0].documento_id;mark();state.tab='mlv';show('Versão histórica aberta como rascunho, sem alteração da oficial.');}),'btn ghost'));c.append(r);}
 add(c,btn('Atualizar histórico',()=>run(async()=>{if(state.dirty)throw Error('Grave o rascunho primeiro.');await load(true);show('Histórico atualizado.');}),'btn ghost'),btn('Mais revisões',()=>run(async()=>{state.historyOffset+=100;await load(false);}),'btn ghost'));
 root.append(c);
 }
 if(['radar','analise','criacao'].includes(state.tab))root.append(btn('Mais registros de ações',()=>run(async()=>{state.actOffset+=50;await load(false);}),'btn ghost'));
 if(state.progress)desenharProgresso();
 }
 await Promise.all([load(),atualizarIA()]);check();render();
}
