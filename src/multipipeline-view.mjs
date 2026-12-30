/* IaD MultiPipeline: configuração e operação sobre o Store existente. */
import {ETAPAS,normalizar} from './multipipeline-core.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const safe=v=>typeof v==='string'&&UUID.test(v);
const stages=p=>(p?.etapas||[]).filter(e=>e.ativo===true).sort((a,b)=>a.ordem-b.ordem);
export function etapaUnica(p,f){const a=stages(p).filter(e=>e.funcao_comercial===f);return a.length===1?a[0]:null}
export function catalogoValido(rows,t){
 if(!Array.isArray(rows)||!safe(t))throw Error('Catálogo não confirmado');
 const ids=new Set(),cat=rows.map(p=>{
  if(!safe(p.id)||p.tenant_id!==t||ids.has(p.id)||!Array.isArray(p.pipeline_etapas))throw Error('Pipeline de outra empresa ou inválido');ids.add(p.id);
  const es=new Set(),etapas=p.pipeline_etapas.map(e=>{if(!safe(e.id)||es.has(e.id)||e.tenant_id!==t||e.pipeline_id!==p.id||!ETAPAS.includes(e.funcao_comercial))throw Error('Etapa inválida');es.add(e.id);return e});
  return {...p,etapas};
 });
 if(cat.filter(p=>p.padrao&&p.ativo).length!==1)throw Error('Pipeline padrão não confirmado');
 return cat;
}
export function resolverOportunidade(cat,op){
 const p=cat.find(x=>x.tenant_id===op?.tenantId&&(op.pipelineId?x.id===op.pipelineId:x.padrao));if(!p)return null;
 const e=op.etapaId?stages(p).find(x=>x.id===op.etapaId):etapaUnica(p,op.etapa);return e?{pipeline:p,etapa:e}:null;
}
export function painelPorPipeline(original,pipelines,selecionadoId,esc){
 const p=pipelines.find(p=>p.ativo&&p.id===selecionadoId);
 const est=p?{...original,oportunidades:original.oportunidades.filter(o=>o.tenantId===p.tenant_id&&(o.pipelineId===p.id||p.padrao&&!o.pipelineId))}:original;
 const ativos=pipelines.filter(p=>p.ativo);
 const filtroMP=ativos.length>1?'<label class="campo"><span>Pipeline comercial</span><select onchange="App.filtrarPipelinePainel(this.value)"><option value="todos">Todos os pipelines</option>'+ativos.map(x=>'<option value="'+esc(x.id)+'"'+(p?.id===x.id?' selected':'')+'>'+esc(x.nome)+'</option>').join('')+'</select></label>':'';
 return {est,filtroMP};
}
export function agrupar(p,ops,{status='abertas',busca='',conta=()=>null}={}){
 const cols=stages(p).map(e=>({etapa:e,oportunidades:[]})),idx=new Map(cols.map(c=>[c.etapa.id,c])),semEtapa=[],q=busca.trim().toLowerCase();
 for(const op of ops){
  if(op.tenantId!==p.tenant_id||op.pipelineId!==p.id||status==='abertas'&&(op.desfecho||op.nutricao)||status==='encerradas'&&!op.desfecho||status==='nutricao'&&(!op.nutricao||op.desfecho))continue;
  if(q&&![op.titulo,conta(op.contaId)?.nome,op.campanha,op.dono].some(v=>String(v||'').toLowerCase().includes(q)))continue;
  (idx.get(op.etapaId)?.oportunidades||semEtapa).push(op);
 }
 return {cols,semEtapa};
}
const el=(doc,tag,txt,cls)=>{const x=doc.createElement(tag);if(txt!==undefined)x.textContent=txt;if(cls)x.className=cls;return x};
const btn=(doc,txt,fn,cls='btn ghost mini')=>{const b=el(doc,'button',txt,cls);b.type='button';b.onclick=fn;return b};
const select=(doc,items,value,fn)=>{const s=el(doc,'select');for(const [v,t] of items){const o=el(doc,'option',t);o.value=v;s.append(o)}s.value=value;s.onchange=()=>fn(s.value);return s};
const input=(doc,value,fn,type='text')=>{const x=el(doc,'input');x.type=type;x.value=value||'';x.oninput=()=>fn(x.value);return x};
const field=(doc,name,node)=>{const l=el(doc,'label',undefined,'campo');l.append(el(doc,'span',name),node);return l};
export function criarRuntime({N,Store,A,App,render,doc=globalThis.document,loc=globalThis.location,alertar=globalThis.alert}){
 let chave='',tenant='',cat=[],pronto=false,erro='',pendente=null,draft=null,selected=null,saving=false,boardState={};
 function escopo(){
  const u=A.atual(),s=N.sessao(),c=Store.contexto();
  if(!u||!s?.user?.id||!s.access_token||s.user.id!==u.id||s.perfil?.ativo===false||s.perfil?.papel!==u.papel||!['admin','gestor','usuario'].includes(u.papel))return null;
  const t=u.papel==='admin'?c.filtros?.tenant:u.tenantId;
  return safe(t)&&(u.papel==='admin'||s.perfil?.tenant_id===t)?{tenant:t,key:JSON.stringify([s.user.id,u.papel,t,N.config().url])}:null;
 }
 function limpar(){chave='';tenant='';cat=[];pronto=false;erro='';pendente=null;draft=null;selected=null;saving=false;boardState={}}
 const atual=()=>!!chave&&escopo()?.key===chave;
 async function ensure(force=false){
  const s=escopo();if(!s){const mudou=!!chave;limpar();return mudou}
  if(s.key!==chave){limpar();chave=s.key;tenant=s.tenant}
  if(pendente)return pendente;if(!force&&(pronto||erro))return false;
  const my=chave,job=Promise.resolve().then(()=>N.listarPipelines(s.tenant)).then(rows=>{
   if(!atual()||chave!==my)return false;cat=catalogoValido(rows,s.tenant);pronto=true;erro='';return true;
  }).catch(e=>{if(atual()&&chave===my){erro=e.message;pronto=false;cat=[]}return false}).finally(()=>{if(pendente===job)pendente=null});
  pendente=job;return job;
 }
 const ready=()=>atual()&&pronto,listar=()=>ready()?cat.slice():[],pipeline=id=>listar().find(p=>p.id===id&&p.ativo)||null;
 const info=op=>ready()?resolverOportunidade(cat,op):null;
 const isCustom=op=>{const p=info(op)?.pipeline||pipeline(op?.pipelineId);return !!p&&!p.padrao};
 const defaultFilter=op=>!ready()||op.tenantId!==tenant||!op.pipelineId||!cat.some(p=>!p.padrao&&p.ativo&&p.id===op.pipelineId);
 const label=op=>info(op)?.etapa.nome||op?.etapa||'';
 const route=op=>isCustom(op)&&safe(op.pipelineId)?'#/pipeline/'+op.pipelineId:'#/pipeline';
 function destino(op,f){const x=info(op),e=x&&etapaUnica(x.pipeline,f);return e?{pipelineId:x.pipeline.id,etapaId:e.id,etapa:e.funcao_comercial}:null}
 function preparar(pId,eId,t,terminal=false){const p=pipeline(pId),e=p&&stages(p).find(x=>x.id===eId);return p&&p.tenant_id===t&&e&&(terminal||e.tipo!=='ganha')?{pipelineId:p.id,etapaId:e.id,etapa:e.funcao_comercial}:null}
 function options(p,terminal=false){return stages(p).filter(e=>terminal||e.tipo!=='ganha').map(e=>({valor:e.id,rotulo:e.nome}))}
 function menu(){
  const nav=doc.querySelector('nav.tabs');if(!nav)return;
  const desired=listar().filter(p=>p.ativo&&!p.padrao),old=[...nav.querySelectorAll('[data-iad-multipipeline]')];
  if(old.map(x=>x.dataset.iadMultipipeline+'|'+x.textContent).join('\n')===desired.map(p=>p.id+'|'+p.nome).join('\n'))return;
  old.forEach(x=>x.remove());let after=nav.querySelector('a[href="#/pipeline"]');if(!after)return;
  for(const p of desired){const a=el(doc,'a',p.nome);a.href='#/pipeline/'+p.id;a.dataset.iadMultipipeline=p.id;a.classList.toggle('ativo',loc.hash===a.getAttribute('href'));after.after(a);after=a}
 }
 function refresh(){return ensure(true).then(()=>{menu();render()})}
 function unavailable(root){root.replaceChildren(el(doc,'p',!escopo()?'Selecione uma empresa e conecte-se ao servidor.':erro?'Catálogo indisponível: '+erro:'Carregando catálogo…'));if(escopo())root.append(btn(doc,'Atualizar',refresh))}
 function setDraft(p){selected=p?.id||null;draft={nome:p?.nome||'',revisao:p?.revisao??0,etapas:p?stages(p).map(e=>({id:e.id,nome:e.nome,funcao_comercial:e.funcao_comercial,cor:e.cor})):[{nome:'Prospecção',funcao_comercial:'Prospecção',cor:'#64748B'},{nome:'Venda',funcao_comercial:'Venda',cor:'#16A34A'}]}}
 function mountRotas(root){
  const sec=el(doc,'section',undefined,'card'),my=chave;
  sec.append(el(doc,'h3','Direcionamento de campanhas'),el(doc,'p','Use o nome exato recebido da campanha. Configure cada função comercial utilizada (por exemplo, Prospecção e Conexão). Sem rota, novas oportunidades permanecem no pipeline padrão. O histórico não é alterado.','small muted'));
  const list=el(doc,'div'),form=el(doc,'div'),msg=el(doc,'p','');msg.setAttribute('role','status');
  let name='',funcao='Prospecção',pid='',eid='';
  const destinos=el(doc,'div');
  function optionsDestino(){
   const ps=listar().filter(p=>p.ativo&&stages(p).some(e=>e.funcao_comercial===funcao));
   if(!ps.some(p=>p.id===pid))pid=ps[0]?.id||'';
   const es=stages(pipeline(pid)).filter(e=>e.funcao_comercial===funcao);
   if(!es.some(e=>e.id===eid))eid=es[0]?.id||'';
   destinos.replaceChildren(field(doc,'Pipeline de destino',select(doc,ps.map(p=>[p.id,p.nome]),pid,v=>{pid=v;optionsDestino()})),field(doc,'Coluna de destino',select(doc,es.map(e=>[e.id,e.nome]),eid,v=>eid=v)));
  }
  const camp=input(doc,'',v=>name=v);camp.placeholder='Nome recebido do Linked Helper ou CSV';
  form.append(field(doc,'Campanha',camp),field(doc,'Função comercial de entrada',select(doc,ETAPAS.map(x=>[x,x]),funcao,v=>{funcao=v;optionsDestino()})),destinos);
  optionsDestino();
  async function load(){
   const rows=await N.gestaoRPC('iad_pipeline_rotas_listar',{p_tenant:tenant});
   if(!atual()||chave!==my||!sec.isConnected)return;
   list.replaceChildren();
   if(!rows.length)list.append(el(doc,'p','Nenhuma rota personalizada.'));
   for(const r of rows){const p=pipeline(r.pipeline_id),e=stages(p).find(e=>e.id===r.etapa_id);const line=el(doc,'div',undefined,'row');
    line.append(el(doc,'span',r.campanha+' · '+r.funcao_comercial+' → '+(p?.nome||'—')+' / '+(e?.nome||'—')),btn(doc,'Remover rota',async()=>{if(!atual()||chave!==my||!globalThis.confirm('Retornar ao direcionamento padrão para novas oportunidades?'))return;try{await N.gestaoRPC('iad_pipeline_rota_salvar',{p_tenant:tenant,p_campanha:r.campanha,p_funcao:r.funcao_comercial,p_pipeline:null,p_etapa:null});await load()}catch(e){if(sec.isConnected)msg.textContent=e.message}}));list.append(line);
   }
  }
  const save=btn(doc,'Salvar rota',async()=>{if(!atual()||chave!==my||!name.trim()||!pid||!eid){msg.textContent='Preencha campanha e destino.';return}save.disabled=true;try{await N.gestaoRPC('iad_pipeline_rota_salvar',{p_tenant:tenant,p_campanha:name,p_funcao:funcao,p_pipeline:pid,p_etapa:eid});await load();if(sec.isConnected)msg.textContent='Rota salva.'}catch(e){if(sec.isConnected)msg.textContent=e.message}finally{save.disabled=false}},'btn');
  form.append(save,msg);sec.append(list,form);root.append(sec);
  load().catch(e=>{if(sec.isConnected)msg.textContent=e.message});
 }
 function mountConfig(root){
  if(!root?.isConnected)return;if(!ready()){unavailable(root);return}
  if(!A.ehGestor()){root.textContent='Somente gestores ou administradores podem configurar pipelines.';return}
  if(!draft)setDraft(null);root.replaceChildren();
  const top=el(doc,'div',undefined,'row');top.append(btn(doc,'+ Novo pipeline',()=>{setDraft(null);mountConfig(root)},'btn alt mini'),btn(doc,'Atualizar',refresh));root.append(top);
  for(const item of cat){const row=el(doc,'div',undefined,'row');row.append(el(doc,'strong',item.nome+(item.padrao?' · padrão':!item.ativo?' · arquivado':'')));
   if(!item.padrao&&item.ativo)row.append(btn(doc,'Editar',()=>{setDraft(item);mountConfig(root)}));
   if(!item.padrao)row.append(btn(doc,item.ativo?'Arquivar':'Reativar',async()=>{if(saving)return;if(item.ativo&&!globalThis.confirm('Arquivar somente se não houver oportunidades vinculadas?'))return;const my=chave;saving=true;try{await N.gestaoRPC('iad_pipeline_ativar',{p_tenant:tenant,p_pipeline:item.id,p_revisao:item.revisao,p_ativo:!item.ativo});if(atual()&&my===chave){if(selected===item.id)setDraft(null);await ensure(true);saving=false;menu();render()}}catch(e){if(atual()&&my===chave)alertar(e.message)}finally{if(my===chave)saving=false}}));
   root.append(row);
  }
  const form=el(doc,'section',undefined,'card');form.append(el(doc,'h3',selected?'Editar pipeline':'Novo pipeline'),field(doc,'Nome do pipeline',input(doc,draft.nome,v=>draft.nome=v)));
  draft.etapas.forEach((e,i)=>{const r=el(doc,'div',undefined,'row'),name=input(doc,e.nome,v=>e.nome=v),color=input(doc,e.cor,v=>e.cor=v,'color'),f=select(doc,ETAPAS.map(x=>[x,x]),e.funcao_comercial,v=>e.funcao_comercial=v);
   name.setAttribute('aria-label','Nome da etapa '+(i+1));f.setAttribute('aria-label','Função comercial da etapa '+(i+1));color.setAttribute('aria-label','Cor da etapa '+(i+1));
   const up=btn(doc,'↑',()=>{[draft.etapas[i-1],draft.etapas[i]]=[draft.etapas[i],draft.etapas[i-1]];mountConfig(root)});up.disabled=i===0;
   const down=btn(doc,'↓',()=>{[draft.etapas[i+1],draft.etapas[i]]=[draft.etapas[i],draft.etapas[i+1]];mountConfig(root)});down.disabled=i===draft.etapas.length-1;
   const remove=btn(doc,'Retirar',()=>{draft.etapas.splice(i,1);mountConfig(root)});remove.disabled=draft.etapas.length<=2;
   r.append(el(doc,'span',String(i+1)),name,f,color,up,down,remove);form.append(r);
  });
  form.append(el(doc,'p','A função comercial mantém a integração com o IaD. Somente a última etapa representa venda.','small muted'),btn(doc,'+ Coluna',()=>{draft.etapas.splice(draft.etapas.length-1,0,{nome:'',funcao_comercial:'Diagnóstico',cor:'#64748B'});mountConfig(root)}));
  const msg=el(doc,'p','');msg.setAttribute('role','status');
  const save=btn(doc,'Salvar pipeline',async()=>{
   if(saving||!ready())return;const my=chave,editId=selected;let body;
   try{const v=normalizar(draft.nome,draft.etapas);body={p_tenant:tenant,p_nome:v.nome,p_etapas:v.etapas.map((e,i)=>draft.etapas[i].id?{...e,id:draft.etapas[i].id}:e)};if(editId){body.p_pipeline=editId;body.p_revisao=draft.revisao}}
   catch(e){msg.textContent=e.message;return}
   saving=true;save.disabled=true;msg.textContent='Salvando…';
   try{const result=await N.gestaoRPC(editId?'iad_pipeline_editar':'iad_pipeline_criar',body);if(!atual()||my!==chave)return;
    await ensure(true);if(!atual()||my!==chave)return;const found=cat.find(p=>p.id===(editId||result));
    if(!found||editId&&Number(found.revisao)!==Number(result))throw Error('Gravação não confirmada por releitura. Atualize antes de tentar novamente.');
    setDraft(found);menu();saving=false;if(root.isConnected){mountConfig(root);root.prepend(el(doc,'p','Configuração confirmada no servidor.','small'))}else render();
   }catch(e){if(atual()&&my===chave&&root.isConnected)msg.textContent=e.message}
   finally{if(my===chave)saving=false;if(save.isConnected)save.disabled=false}
  },'btn');save.disabled=saving;form.append(save,msg);root.append(form);mountRotas(root);
 }
 function mountBoard(root,id){
  if(!root?.isConnected)return;if(!ready()){unavailable(root);return}
  const p=pipeline(id);if(!p||p.padrao){root.textContent='Pipeline indisponível nesta empresa.';return}
  const f=boardState[id]||(boardState[id]={status:'abertas',busca:'',limites:{}});
  root.replaceChildren();const top=el(doc,'div',undefined,'row');top.append(el(doc,'h1',p.nome),btn(doc,'+ Oportunidade',()=>App.novaOportunidade(null,{},p.id),'btn alt mini'),btn(doc,'Atualizar catálogo',refresh));root.append(top);
  const controls=el(doc,'div',undefined,'row'),q=input(doc,f.busca,v=>{f.busca=v;desenhar()});q.placeholder='Buscar oportunidade, conta ou campanha';
  controls.append(field(doc,'Buscar',q),field(doc,'Status',select(doc,[['abertas','Em andamento'],['nutricao','Em nutrição'],['encerradas','Encerradas'],['todas','Todas']],f.status,v=>{f.status=v;desenhar()})));root.append(controls);
  const quadro=el(doc,'div');root.append(quadro);
  function desenhar(){
   if(!ready()||!root.isConnected||!pipeline(id))return;
   const g=agrupar(p,Store.dados().oportunidades,{...f,conta:Store.conta}),U=globalThis.IADUI;
   quadro.replaceChildren();quadro.append(el(doc,'p',g.cols.reduce((a,c)=>a+c.oportunidades.length,0)+' oportunidades · '+U.moeda(g.cols.reduce((a,c)=>a+c.oportunidades.reduce((v,o)=>v+(Number(o.valor)||0),0),0)),'small muted'));
   const kanban=el(doc,'div',undefined,'kanban');
   for(const col of g.cols){const e=col.etapa,section=el(doc,'section',undefined,'coluna'),header=el(doc,'header');header.style.borderTop='4px solid '+(/^#[0-9a-f]{6}$/i.test(e.cor)?e.cor:'#64748B');header.append(el(doc,'strong',e.nome),el(doc,'p',col.oportunidades.length+' negócios · '+U.compacto(col.oportunidades.reduce((v,o)=>v+(Number(o.valor)||0),0)),'tiny muted'));
    if(e.tipo!=='ganha')header.append(btn(doc,'+',()=>App.novaOportunidade(null,{etapaId:e.id},p.id)));section.append(header);
    section.ondragover=ev=>{if(e.tipo!=='ganha')ev.preventDefault()};
    section.ondrop=ev=>{ev.preventDefault();const op=Store.oportunidade(ev.dataTransfer.getData('text/plain'));if(op&&op.pipelineId===p.id&&!op.desfecho&&e.tipo!=='ganha')App.moverEtapaPersonalizada(op.id,p.id,e.id)};
    const cards=el(doc,'div',undefined,'cartoes'),limit=f.limites[e.id]||12;
    for(const op of col.oportunidades.slice(0,limit)){const card=el(doc,'article',undefined,'mini');card.draggable=!op.desfecho;card.ondragstart=ev=>ev.dataTransfer.setData('text/plain',op.id);
     card.append(btn(doc,op.titulo||'Oportunidade',()=>App.abrir(op.id),'link'),el(doc,'div',Store.conta(op.contaId)?.nome||'','tiny muted'),el(doc,'strong',U.compacto(op.valor||0)));
     const r=globalThis.IADEngine.resumo(op);card.append(el(doc,'div','IAD '+r.iad+' · '+r.tempoNaEtapa+'d nesta etapa','tiny muted'));
     if(!op.desfecho){const dest=select(doc,options(p).map(x=>[x.valor,x.rotulo]),op.etapaId,v=>App.moverEtapaPersonalizada(op.id,p.id,v));dest.setAttribute('aria-label','Mover '+op.titulo);card.append(dest,btn(doc,'Encerrar',()=>App.encerrar(op.id)))}
     else card.append(el(doc,'span',op.desfecho.tipo,'pill'));cards.append(card);
    }
    section.append(cards);if(col.oportunidades.length>limit)section.append(btn(doc,'Mostrar mais',()=>{f.limites[e.id]=limit+12;desenhar()}));kanban.append(section);
   }
   quadro.append(kanban);if(g.semEtapa.length){const warn=el(doc,'div',undefined,'card');warn.append(el(doc,'strong','Oportunidades sem etapa reconhecida'));for(const o of g.semEtapa)warn.append(btn(doc,o.titulo,()=>App.abrir(o.id)));quadro.append(warn)}
  }
  desenhar();
 }
 function transferir(opId,validarOperacao){
  const op=Store.oportunidade(opId);if(!ready()||!op||!Store.visivel(op,true)||op.tenantId!==tenant){alertar('Selecione a empresa da oportunidade e atualize o catálogo.');return}
  const my=chave,dlg=el(doc,'dialog');dlg.className='revisao-ia';const body=el(doc,'div',undefined,'corpo');body.append(el(doc,'h2','Transferir oportunidade'),el(doc,'p',op.titulo));
  const available=listar().filter(p=>p.ativo);let pId=info(op)?.pipeline.id||available[0]?.id,eId='';const holder=el(doc,'div'),terminal=op.desfecho?.tipo==='ganho';
  const redraw=()=>{const list=stages(pipeline(pId)).filter(e=>terminal?e.tipo==='ganha':e.tipo!=='ganha');eId=list[0]?.id||'';holder.replaceChildren(field(doc,'Etapa de destino',select(doc,list.map(e=>[e.id,e.nome]),eId,v=>eId=v)))};
  body.append(field(doc,'Pipeline de destino',select(doc,available.map(p=>[p.id,p.nome]),pId,v=>{pId=v;redraw()})),holder);redraw();
  const footer=el(doc,'div',undefined,'rodape');footer.append(btn(doc,'Cancelar',()=>dlg.close()),btn(doc,'Transferir',()=>{if(typeof validarOperacao==='function'&&!validarOperacao()){alertar('Contexto alterado. Prepare novamente a transferência na IaD.');return}if(!atual()||my!==chave||!preparar(pId,eId,op.tenantId,terminal)){alertar('Destino indisponível.');return}dlg.close();App.moverEtapaPersonalizada(opId,pId,eId,true)},'btn'));
  dlg.append(body,footer);dlg.addEventListener('close',()=>dlg.remove());doc.body.append(dlg);dlg.showModal();
 }
 function contexto(op){const x=info(op);return x?{id:x.pipeline.id,nome:x.pipeline.nome,etapaAtual:x.etapa.nome,funcaoComercial:x.etapa.funcao_comercial,etapas:stages(x.pipeline).map(e=>({id:e.id,nome:e.nome,funcaoComercial:e.funcao_comercial,ordem:e.ordem}))}:null}
 return {ensure,ready,limpar,listar,pipeline,info,isCustom,defaultFilter,label,route,destino,preparar,options,menu,mountConfig,mountBoard,transferir,contexto,refresh,painel:(est,id,esc)=>painelPorPipeline(est,listar(),id,esc)};
}
