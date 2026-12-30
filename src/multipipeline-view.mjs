/* IaD MultiPipeline: configuração e operação sobre o Store existente. */
import {ETAPAS,normalizar,criarCatalogoPadrao} from './multipipeline-core.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const safe=v=>typeof v==='string'&&UUID.test(v);
// Oportunidades legadas usam IDs textuais (opp_...), não UUIDs de pipelines.
const safeOp=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(v);
const stages=p=>(p?.etapas||[]).filter(e=>e.ativo===true).sort((a,b)=>a.ordem-b.ordem);
export function etapaUnica(p,f){const a=stages(p).filter(e=>e.funcao_comercial===f);return a.length===1?a[0]:null}
export function catalogoValido(rows,t){
 if(!Array.isArray(rows)||!safe(t))throw Error('Catálogo não confirmado');
 const ids=new Set(),cat=rows.map(p=>{
  if(!safe(p.id)||p.tenant_id!==t||ids.has(p.id)||!Array.isArray(p.pipeline_etapas))throw Error('Pipeline de outra empresa ou inválido');ids.add(p.id);
  const es=new Set(),etapas=p.pipeline_etapas.map(e=>{if(!safe(e.id)||es.has(e.id)||e.tenant_id!==t||e.pipeline_id!==p.id||!ETAPAS.includes(e.funcao_comercial))throw Error('Etapa inválida');es.add(e.id);return e});
  return {...p,etapas};
 });
 if(cat.filter(p=>p.padrao&&p.ativo).length!==1)throw Error('Modelo original IaD não confirmado');
 if(cat.filter(p=>p.recebimento_padrao===true&&p.ativo).length!==1||cat.some(p=>p.recebimento_padrao&&!p.ativo))throw Error('Pipeline padrão de recebimento não confirmado');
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
 function limpar(){chave='';tenant='';cat=[];pronto=false;erro='';pendente=null;draft=null;selected=null;saving=false;boardState={};passo=1;origem='manual';modelo='padrao';aviso=''}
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
 let passo=1,origem='manual',modelo='padrao',aviso='';
 const funcoes=['Identificar e abordar contas','Estabelecer contato profissional','Investigar necessidade e impacto','Demonstrar valor e resultado','Formalizar solução e condições','Validar aspectos técnicos e econômicos','Negociar compromissos finais','Registrar negócio efetivamente ganho'];
 function modeloEtapas(tipo){return criarCatalogoPadrao().filter(e=>tipo==='padrao'||(tipo==='curto'?['Prospecção','Diagnóstico','Proposta','Venda']:['Prospecção','Venda']).includes(e.funcao_comercial))}
 function setDraft(p,copiar=false){selected=copiar?null:p?.id||null;passo=p&&!copiar?3:1;origem='manual';modelo=p?'existente':'padrao';draft={nome:p?(copiar?p.nome+' — cópia':p.nome):'',revisao:copiar?0:p?.revisao??0,etapas:p?stages(p).map(e=>({...(!copiar?{id:e.id}:{}),nome:e.nome,funcao_comercial:e.funcao_comercial,cor:e.cor})):modeloEtapas('padrao')}}
 function ajudaMP(titulo,descricao){const d=el(doc,'details',undefined,'mp-ajuda');d.append(el(doc,'summary',titulo),el(doc,'p',descricao,'small muted'));return d}
 function irPipeline(p){if(!atual()||!p?.ativo)return;App.ir(p.padrao?'#/pipeline':'#/pipeline/'+p.id)}
 function seletorPipeline(p){const ativos=listar().filter(x=>x.ativo);return field(doc,'Pipeline comercial',select(doc,ativos.map(x=>[x.id,x.nome]),p?.id||ativos.find(x=>x.padrao)?.id,id=>irPipeline(pipeline(id))))}
 function campanhasDisponiveis(rows=[]){const nomes=new Map();for(const o of Store.dados().oportunidades||[]){if(o.tenantId!==tenant||!String(o.campanha||'').trim())continue;const n=o.campanha.trim();nomes.set(n.toLowerCase(),n)}for(const r of rows){if(r.tenant_id===tenant&&r.campanha&&!nomes.has(r.campanha))nomes.set(r.campanha,r.campanha)}return [...nomes.values()].sort((a,b)=>a.localeCompare(b))}

 function mountRotas(root){
  const sec=el(doc,'section',undefined,'card mp-secao'),my=chave;
  sec.id='mp-rotas';const padrao=cat.find(p=>p.recebimento_padrao&&p.ativo);
  sec.append(el(doc,'h3','Direcionamento de campanhas'),el(doc,'p','Configure somente as exceções. Todas as novas entradas sem destino explícito e sem campanha selecionada chegam a '+padrao.nome+'. Nenhum negócio existente será transferido.','mp-preview'));
  sec.append(ajudaMP('De onde vêm as campanhas?','Nomes recebidos do Linked Helper ou CSV e identificados na carteira autorizada ou em regras já cadastradas. Escolha várias campanhas ou informe o nome de uma campanha futura. Maiúsculas e espaços nas extremidades não fazem diferença.'));
  let rows=[],sel=new Set(),nomes=new Map(),pid=padrao.id,busy=false,loaded=false,filtro='';
  const list=el(doc,'div',undefined,'mp-selecao-campanhas'),status=el(doc,'p','','small muted'),msg=el(doc,'p',''),resumo=el(doc,'p','','mp-preview'),mapa=el(doc,'div',undefined,'mp-mapa-campanhas');msg.setAttribute('role','status');
  const search=input(doc,'',v=>{filtro=v.toLowerCase().trim();desenhar()});search.placeholder='Pesquisar campanhas';search.setAttribute('aria-label','Pesquisar campanhas');
  const future=input(doc,'',()=>{});future.placeholder='Nome exato de campanha futura (opcional)';future.maxLength=300;
  const ps=listar().filter(p=>p.ativo),dest=select(doc,ps.map(p=>[p.id,p.nome]),pid,id=>{if(busy)return;const alterado=JSON.stringify([...sel].sort())!==JSON.stringify(rows.filter(r=>r.pipeline_id===pid).map(r=>r.campanha).sort());if(alterado&&!globalThis.confirm('Descartar a seleção ainda não salva?')){dest.value=pid;return}pid=id;selecionarAtuais()});
  const add=btn(doc,'Adicionar campanha futura',()=>{if(busy||!loaded)return;const nome=future.value.trim(),key=nome.toLowerCase();if(!nome||nome.length>300){msg.textContent='Informe um nome de campanha válido.';return}nomes.set(key,nome);sel.add(key);future.value='';filtro='';search.value='';desenhar()});
  const all=btn(doc,'Selecionar resultados',()=>{if(busy||!loaded)return;for(const [key,nome] of nomes)if(nome.toLowerCase().includes(filtro))sel.add(key);desenhar()});
  const clear=btn(doc,'Limpar seleção',()=>{if(busy||!loaded)return;sel.clear();desenhar()});
  const save=btn(doc,'Salvar direcionamento',async()=>{
   if(busy||!loaded||!atual()||my!==chave)return;
   const nomesEscolhidos=[...sel],anterior=rows.filter(r=>r.pipeline_id===pid).map(r=>r.campanha),mudam=rows.filter(r=>sel.has(r.campanha)&&r.pipeline_id!==pid),removidas=anterior.filter(c=>!sel.has(c));
   if((mudam.length||removidas.length)&&!globalThis.confirm(mudam.length+' campanha(s) passarão a este pipeline e '+removidas.length+' retornarão ao padrão de recebimento. Confirmar?'))return;
   const esperado=Object.fromEntries(rows.map(r=>[r.campanha,r.pipeline_id])),alvo=pid,tenantAtual=tenant;
   busy=true;dest.disabled=true;desenhar();msg.textContent='Salvando…';
   try{await N.gestaoRPC('iad_pipeline_campanhas_salvar',{p_tenant:tenantAtual,p_pipeline:alvo,p_campanhas:nomesEscolhidos,p_esperado:esperado});await load();if(!sec.isConnected||!atual()||my!==chave)return;
    if(JSON.stringify(rows.filter(r=>r.pipeline_id===alvo).map(r=>r.campanha).sort())!==JSON.stringify(nomesEscolhidos.sort()))throw Error('Gravação não confirmada na releitura. Atualize antes de repetir.');
    msg.textContent='Direcionamento confirmado no servidor.';
   }catch(e){if(sec.isConnected&&atual()&&my===chave)msg.textContent=e.message}
   finally{busy=false;dest.disabled=false;if(sec.isConnected&&atual()&&my===chave)desenhar()}
  },'btn');
  function desenhar(){
   list.replaceChildren();const porNome=new Map(rows.map(r=>[r.campanha,r.pipeline_id]));
   for(const [key,nome] of [...nomes].sort((a,b)=>a[1].localeCompare(b[1]))){if(!nome.toLowerCase().includes(filtro))continue;const label=el(doc,'label',undefined,'mp-campanha'),box=el(doc,'input');box.type='checkbox';box.checked=sel.has(key);box.disabled=busy||!loaded;box.onchange=()=>{if(box.checked)sel.add(key);else sel.delete(key);desenhar()};label.append(box,el(doc,'span',nome),el(doc,'small',porNome.has(key)?'Destino atual: '+(pipeline(porNome.get(key))?.nome||'indisponível'):'Recebimento padrão','muted'));list.append(label)}
   if(!list.children.length)list.append(el(doc,'p',loaded?'Nenhuma campanha encontrada.':'Carregando campanhas…','small muted'));
   status.textContent=sel.size+' selecionadas · '+nomes.size+' campanhas identificadas';
   resumo.textContent=sel.size+' campanha(s) explicitamente destinadas a '+(pipeline(pid)?.nome||'—')+'. As demais sem direcionamento seguem '+padrao.nome+'. Desmarcar uma campanha já atribuída a este pipeline devolve suas futuras entradas ao padrão.';
   save.disabled=busy||!loaded;all.disabled=clear.disabled=add.disabled=busy||!loaded;
  }
  function selecionarAtuais(){sel=new Set(rows.filter(r=>r.pipeline_id===pid).map(r=>r.campanha));desenhar()}
  async function load(){
   const result=await N.gestaoRPC('iad_pipeline_campanhas_listar',{p_tenant:tenant});
   if(!atual()||chave!==my||!sec.isConnected)return;
   if(!Array.isArray(result)||result.some(r=>r.tenant_id!==tenant||!pipeline(r.pipeline_id)||!r.campanha))throw Error('Direcionamento indisponível ou fora do contexto.');
   rows=result;nomes=new Map(campanhasDisponiveis(rows).map(n=>[n.trim().toLowerCase(),n]));
   for(const r of rows)if(!nomes.has(r.campanha))nomes.set(r.campanha,r.campanha);
   loaded=true;mapa.replaceChildren(el(doc,'strong','Destinos atuais'));
   if(!rows.length)mapa.append(el(doc,'p','Nenhuma exceção. Todas as novas entradas automáticas seguem o padrão.','small muted'));
   for(const p of ps){const cs=rows.filter(r=>r.pipeline_id===p.id);if(!cs.length)continue;mapa.append(el(doc,'p',p.nome+': '+cs.map(r=>nomes.get(r.campanha)||r.campanha).join(', '),'small'))}
   selecionarAtuais();
  }
  const toolbar=el(doc,'div',undefined,'row');toolbar.append(all,clear);
  const nova=el(doc,'div',undefined,'row');nova.append(future,add);
  sec.append(mapa,field(doc,'Pipeline de destino',dest),el(doc,'p','Selecione todas as campanhas que devem entrar neste pipeline. Uma campanha pode pertencer a um único destino.','small muted'),search,toolbar,status,list,nova,ajudaMP('Como a coluna de entrada é escolhida?','O servidor usa a coluna da mesma função comercial recebida (por exemplo, Prospecção ou Conexão), pela ordem do pipeline. Se não existir essa função para uma entrada aberta, usa a primeira coluna aberta. Venda só entra em Venda; mudar a coluna não comprova uma decisão do comprador.'),resumo,save,msg);
  root.append(sec);desenhar();load().catch(e=>{if(sec.isConnected)msg.textContent=e.message});
 }
 function mountConfig(root){
  if(!root?.isConnected)return;if(!ready()){unavailable(root);return}
  if(!A.ehGestor()){root.textContent='Somente gestores ou administradores podem configurar pipelines.';return}
  root.replaceChildren();
  const top=el(doc,'section',undefined,'card mp-secao');top.append(el(doc,'h3','Pipelines comerciais da empresa'),el(doc,'p','Ative os processos que utiliza e defina exatamente um como padrão de recebimento. O modelo original IaD é protegido; não precisa ser o padrão de recebimento.','small muted'));
  const controles=el(doc,'div',undefined,'row');controles.append(btn(doc,'+ Novo pipeline',()=>{if(saving)return;setDraft(null);aviso='';mountConfig(root)},'btn alt mini'),btn(doc,'Atualizar',refresh),btn(doc,'Manual de pipelines',()=>App.irNoManual?.('m-multipipeline')));top.append(controles);
  for(const item of cat){const row=el(doc,'div',undefined,'mp-item'),header=el(doc,'div',undefined,'row');header.append(el(doc,'strong',item.nome),el(doc,'span',(item.padrao?'Modelo IaD · ':'')+(item.recebimento_padrao?'Padrão de recebimento · ':'')+(item.ativo?'Ativo':'Inativo'),'pill'),el(doc,'span',stages(item).length+' etapas','small muted'));row.append(header);
   const actions=el(doc,'div',undefined,'row');
   if(item.ativo)actions.append(btn(doc,'Abrir pipeline',()=>irPipeline(item)));
   if(item.ativo&&!item.recebimento_padrao)actions.append(btn(doc,'Definir como padrão',async()=>{if(saving||!atual()||!globalThis.confirm('Novas entradas sem exceção passarão a '+item.nome+'. Oportunidades existentes não serão movidas. Confirmar?'))return;const my=chave,anterior=cat.find(p=>p.recebimento_padrao)?.id;saving=true;try{await N.gestaoRPC('iad_pipeline_definir_recebimento',{p_tenant:tenant,p_pipeline:item.id,p_anterior:anterior});await ensure(true);if(!atual()||my!==chave)return;if(!cat.some(p=>p.id===item.id&&p.recebimento_padrao))throw Error('Padrão não confirmado; atualize.');aviso='Pipeline padrão de recebimento confirmado.';saving=false;menu();render()}catch(e){if(atual()&&my===chave)alertar(e.message)}finally{if(my===chave)saving=false}}));
   if(item.recebimento_padrao)row.append(el(doc,'p','Recebe todas as campanhas não direcionadas e entradas sem campanha. Escolha outro padrão antes de desativar.','small muted'));
   if(!item.padrao&&item.ativo)actions.append(btn(doc,'Editar',()=>{if(!saving){setDraft(item);aviso='';mountConfig(root)}}));
   if(stages(item).length>=2)actions.append(btn(doc,'Duplicar modelo',()=>{if(!saving){setDraft(item,true);aviso='';mountConfig(root)}}));
   if(!item.padrao&&!item.recebimento_padrao)actions.append(btn(doc,item.ativo?'Desativar':'Ativar',async()=>{if(saving)return;if(item.ativo&&!globalThis.confirm('Arquivar? O servidor recusa pipelines com oportunidades ou rotas vinculadas.'))return;const my=chave;saving=true;try{await N.gestaoRPC('iad_pipeline_ativar',{p_tenant:tenant,p_pipeline:item.id,p_revisao:item.revisao,p_ativo:!item.ativo});if(atual()&&my===chave){if(selected===item.id){draft=null;selected=null}await ensure(true);saving=false;menu();render()}}catch(e){if(atual()&&my===chave)alertar(e.message)}finally{if(my===chave)saving=false}}));
   row.append(actions);top.append(row);
  }
  if(aviso){const p=el(doc,'p',aviso,'mp-preview');p.setAttribute('role','status');top.append(p)}root.append(top);
  if(!draft){mountRotas(root);return}
  const form=el(doc,'section',undefined,'card mp-secao');form.append(el(doc,'h3',selected?'Editar pipeline':'Criar novo pipeline'));
  form.append(el(doc,'p','Passo '+passo+' de 6 · '+['Identificação','Modelo','Etapas','Origem','Revisão','Ativação'][passo-1],'small muted'));
  const msg=el(doc,'p','');msg.setAttribute('role','status');
  if(passo===1||selected&&passo===3){const n=input(doc,draft.nome,v=>draft.nome=v);n.maxLength=120;form.append(field(doc,'Nome do pipeline',n),ajudaMP('Qual nome utilizar?','Ex.: Projetos industriais, Renovações ou Expansão de clientes. Não é obrigatório criar um pipeline por campanha.'))}
  if(passo===2){form.append(el(doc,'p','Escolha como começar. O padrão IaD possui as oito funções comerciais.','small muted'),field(doc,'Modelo comercial',select(doc,[['padrao','Modelo padrão IaD (8 etapas)'],['curto','Venda consultiva simplificada (4 etapas)'],['personalizado','Personalizado (2 etapas)'],...(modelo==='existente'?[['existente','Estrutura duplicada']]:[])],modelo,v=>{modelo=v;if(v!=='existente')draft.etapas=modeloEtapas(v)})))}
  if(passo===3){form.append(el(doc,'p','O nome é o que a equipe vê. A função comercial integra a coluna ao método IaD. Mover um cartão não comprova uma decisão do comprador.','small muted'));
   draft.etapas.forEach((e,i)=>{const ultima=i===draft.etapas.length-1,r=el(doc,'div',undefined,'mp-etapa'),name=input(doc,e.nome,v=>e.nome=v),color=input(doc,e.cor,v=>e.cor=v,'color'),f=select(doc,(ultima?['Venda']:ETAPAS.slice(0,-1)).map(x=>[x,x]),e.funcao_comercial,v=>{e.funcao_comercial=v;desc.textContent=funcoes[ETAPAS.indexOf(v)]});const desc=el(doc,'p',funcoes[ETAPAS.indexOf(e.funcao_comercial)],'small muted');name.maxLength=120;
    name.setAttribute('aria-label','Nome da etapa '+(i+1));f.setAttribute('aria-label','Função comercial da etapa '+(i+1));color.setAttribute('aria-label','Cor da etapa '+(i+1));f.disabled=ultima;
    const up=btn(doc,'↑',()=>{[draft.etapas[i-1],draft.etapas[i]]=[draft.etapas[i],draft.etapas[i-1]];mountConfig(root)});up.disabled=i===0||ultima;up.title='Subir etapa';
    const down=btn(doc,'↓',()=>{[draft.etapas[i+1],draft.etapas[i]]=[draft.etapas[i],draft.etapas[i+1]];mountConfig(root)});down.disabled=i>=draft.etapas.length-2;down.title='Descer etapa';
    const remove=btn(doc,'Retirar',()=>{draft.etapas.splice(i,1);mountConfig(root)});remove.disabled=ultima||draft.etapas.length<=2;
    const fields=el(doc,'div',undefined,'mp-grid');fields.append(field(doc,'Nome da coluna',name),field(doc,'Função comercial',f),field(doc,'Cor',color));const row=el(doc,'div',undefined,'row');row.append(up,down,remove);r.append(el(doc,'strong','Etapa '+(i+1)+(ultima?' · Venda final':'')),fields,desc,row);form.append(r);
   });
   const add=btn(doc,'+ Coluna',()=>{draft.etapas.splice(draft.etapas.length-1,0,{nome:'',funcao_comercial:'Diagnóstico',cor:'#64748B'});mountConfig(root)});add.disabled=draft.etapas.length>=100;form.append(add,ajudaMP('Regras das etapas','Entre 2 e 100 colunas; nomes distintos e obrigatórios. Apenas a última é Venda. O servidor protege etapas ocupadas e rotas existentes.'))
  }
  if(passo===4){form.append(field(doc,'Como chegarão as oportunidades?',select(doc,[['manual','Cadastro manual e transferência'],['campanha','Também por campanhas Linked Helper ou CSV']],origem,v=>{origem=v})),el(doc,'p','Campanhas são opcionais. Se escolher campanhas, configure as rotas depois de ativar. O pipeline não será alimentado automaticamente sem uma regra.','small muted'))}
  if(passo===5||passo===6){form.append(el(doc,'strong',draft.nome),el(doc,'p',origem==='campanha'?'Campanhas a configurar após salvar.':'Entrada manual e transferência; sem novas rotas.','small muted'));const ol=el(doc,'ol');for(const e of draft.etapas)ol.append(el(doc,'li',e.nome+' — '+e.funcao_comercial));form.append(ol,el(doc,'p','Nenhuma oportunidade ou rota existente será copiada ou transferida. '+(selected?'Alterações em etapas ocupadas podem ser recusadas pelo servidor.':'Ao salvar, o novo pipeline fica ativo.'),'mp-preview'))}
  const footer=el(doc,'div',undefined,'row');
  footer.append(btn(doc,'Cancelar',()=>{if(!saving){draft=null;selected=null;mountConfig(root)}}));
  if(passo>(selected?3:1))footer.append(btn(doc,'Voltar',()=>{if(!saving){passo--;mountConfig(root)}}));
  if(passo<6)footer.append(btn(doc,'Continuar',()=>{try{if(passo===1&&(!draft.nome.trim()||draft.nome.trim().length>120))throw Error('Informe um nome válido de até 120 caracteres.');if(passo===3)normalizar(draft.nome,draft.etapas);passo++;mountConfig(root)}catch(e){msg.textContent=e.message}},'btn'));
  else{const save=btn(doc,selected?'Salvar alterações':'Salvar e ativar pipeline',async()=>{
   if(saving||!ready())return;const my=chave,editId=selected,entrada=origem;let body;
   try{const v=normalizar(draft.nome,draft.etapas);body={p_tenant:tenant,p_nome:v.nome,p_etapas:v.etapas.map((e,i)=>draft.etapas[i].id?{...e,id:draft.etapas[i].id}:e)};if(editId){body.p_pipeline=editId;body.p_revisao=draft.revisao}}catch(e){msg.textContent=e.message;return}
   saving=true;save.disabled=true;msg.textContent='Salvando…';
   try{const result=await N.gestaoRPC(editId?'iad_pipeline_editar':'iad_pipeline_criar',body);if(!atual()||my!==chave)return;await ensure(true);if(!atual()||my!==chave)return;const found=cat.find(p=>p.id===(editId||result));if(!found||!found.ativo||editId&&Number(found.revisao)!==Number(result))throw Error('Gravação não confirmada por releitura. Atualize antes de tentar novamente.');draft=null;selected=null;aviso='Configuração confirmada no servidor.';menu();saving=false;if(root.isConnected){mountConfig(root);if(entrada==='campanha')root.querySelector('#mp-rotas')?.scrollIntoView()}else render()}
   catch(e){if(atual()&&my===chave&&root.isConnected)msg.textContent=e.message}finally{if(my===chave)saving=false;if(save.isConnected)save.disabled=false}
  },'btn');save.disabled=saving;footer.append(save)}
  form.append(footer,msg);root.append(form);
 }
 function mountBoard(root,id){
  if(!root?.isConnected)return;if(!ready()){unavailable(root);return}
  const p=pipeline(id);if(!p||p.padrao){root.textContent='Pipeline indisponível nesta empresa.';return}
  // O aplicativo usa a mesma Lista e os mesmos cartões do pipeline padrão.
  if(globalThis.IADViews?.pipeline){root.innerHTML=globalThis.IADViews.pipeline(p);return}
  const f=boardState[id]||(boardState[id]={status:'abertas',busca:'',limites:{}});
  root.replaceChildren();const top=el(doc,'div',undefined,'row');top.append(seletorPipeline(p),btn(doc,'+ Oportunidade',()=>App.novaOportunidade(null,{},p.id),'btn alt mini'),btn(doc,'Atualizar catálogo',refresh));root.append(top);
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
     if(!op.desfecho){const dest=select(doc,options(p).map(x=>[x.valor,x.rotulo]),op.etapaId,v=>App.moverEtapaPersonalizada(op.id,p.id,v));dest.setAttribute('aria-label','Mover '+op.titulo);card.append(dest,btn(doc,'Transferir pipeline',()=>transferir(op.id)),btn(doc,'Encerrar',()=>App.encerrar(op.id)))}
     else card.append(el(doc,'span',op.desfecho.tipo,'pill'));cards.append(card);
    }
    section.append(cards);if(col.oportunidades.length>limit)section.append(btn(doc,'Mostrar mais',()=>{f.limites[e.id]=limit+12;desenhar()}));kanban.append(section);
   }
   quadro.append(kanban);if(g.semEtapa.length){const warn=el(doc,'div',undefined,'card');warn.append(el(doc,'strong','Oportunidades sem etapa reconhecida'));for(const o of g.semEtapa)warn.append(btn(doc,o.titulo,()=>App.abrir(o.id)));quadro.append(warn)}
  }
  desenhar();
 }
 function transferir(opId,validarAntes){
  const op=Store.oportunidade(opId);if(!ready()||!op||!Store.visivel(op,true)||op.tenantId!==tenant){alertar('Selecione a empresa da oportunidade e atualize o catálogo.');return}
  const my=chave,origemId=op.pipelineId,etapaId=op.etapaId,desfecho=op.desfecho?.tipo,dlg=el(doc,'dialog');dlg.className='revisao-ia';const body=el(doc,'div',undefined,'corpo');body.append(el(doc,'h2','Transferir oportunidade'),el(doc,'p',op.titulo));
  const origem=info(op),available=listar().filter(p=>p.ativo&&p.id!==origem?.pipeline.id);body.append(el(doc,'p','Origem: '+(origem?.pipeline.nome||'—')+' / '+(origem?.etapa.nome||op.etapa),'mp-preview'));if(!available.length){alertar('Não há outro pipeline ativo nesta empresa. Crie ou reative um pipeline antes de transferir.');return}let pId=available[0]?.id,eId='';const holder=el(doc,'div'),terminal=op.desfecho?.tipo==='ganho';
  const redraw=()=>{const list=stages(pipeline(pId)).filter(e=>terminal?e.tipo==='ganha':e.tipo!=='ganha');eId=list[0]?.id||'';holder.replaceChildren(field(doc,'Etapa de destino',select(doc,list.map(e=>[e.id,e.nome]),eId,v=>eId=v)))};
  body.append(field(doc,'Pipeline de destino',select(doc,available.map(p=>[p.id,p.nome]),pId,v=>{pId=v;redraw()})),holder,el(doc,'p','A mesma oportunidade mantém conta, contatos, valor, responsável, tarefas, campanha, evidências e histórico. A etapa e o pipeline mudam; não é criada uma cópia.','small muted'));redraw();
  const footer=el(doc,'div',undefined,'rodape');footer.append(btn(doc,'Cancelar',()=>dlg.close()),btn(doc,'Transferir',()=>{if(typeof validarAntes==='function'){const problema=validarAntes();if(problema){alertar(problema);return;}}const atualOp=Store.oportunidade(opId);if(!atual()||my!==chave||!atualOp||atualOp.pipelineId!==origemId||atualOp.etapaId!==etapaId||atualOp.desfecho?.tipo!==desfecho||!Store.visivel(atualOp,true)||!preparar(pId,eId,op.tenantId,terminal)){alertar('Destino indisponível.');return}dlg.close();App.moverEtapaPersonalizada(opId,pId,eId,true)},'btn'));
  dlg.append(body,footer);dlg.addEventListener('close',()=>dlg.remove());doc.body.append(dlg);dlg.showModal();
 }
 function contexto(op){const x=info(op);return x?{id:x.pipeline.id,nome:x.pipeline.nome,etapaAtual:x.etapa.nome,funcaoComercial:x.etapa.funcao_comercial,etapas:stages(x.pipeline).map(e=>({id:e.id,nome:e.nome,funcaoComercial:e.funcao_comercial,ordem:e.ordem}))}:null}
 function seletorHTML(esc,selecionado){const ativos=listar().filter(p=>p.ativo);return ativos.length?'<label class="campo mp-seletor"><span>Pipeline comercial</span><select aria-label="Pipeline comercial" onchange="App.ir(this.value)" data-ajuda="Selecione o quadro que deseja visualizar. Não transfere oportunidades.">'+ativos.map(p=>'<option value="'+esc(p.padrao?'#/pipeline':'#/pipeline/'+p.id)+'"'+((selecionado?p.id===selecionado.id:p.padrao)?' selected':'')+'>'+esc(p.nome)+'</option>').join('')+'</select></label>':''}
 function transferirHTML(op){return ready()&&safeOp(op.id)&&op.tenantId===tenant&&cat.filter(p=>p.ativo).length>1?'<button type="button" class="btn ghost mini" onclick="event.stopPropagation();App.transferirPipeline(\''+op.id+'\')">Transferir pipeline</button>':''}
 function filtroQuadro(op,p){return ready()&&!!pipeline(p?.id)&&op.tenantId===tenant&&op.pipelineId===p.id}
 function pipelineDaTela(){const h=String(loc.hash||'');return h.startsWith('#/pipeline/')?pipeline(h.slice(11)):null}
 function etapaDaTela(id){return stages(pipelineDaTela()).find(e=>e.id===id)}
 function opcoesDaTela(){const p=pipelineDaTela();return p?stages(p).map(e=>({valor:e.id,rotulo:e.nome})):null}
 function novaAcao(p,e){return "App.novaOportunidade(null,{"+(e?"etapaId:'"+e.id+"'":"")+"},'"+p.id+"')"}
 function tituloKanbanHTML(op,esc){return isCustom(op)&&safeOp(op.id)?'<button type="button" class="link titulo" onclick="event.stopPropagation();App.abrir(\''+op.id+'\')">'+esc(op.titulo)+'</button>':''}
 function controlesEtapaHTML(op,esc){const x=info(op);if(!x||x.pipeline.padrao||!safeOp(op.id))return '';if(op.desfecho)return '<span class="pill">'+esc(op.desfecho.tipo)+'</span>';const p=x.pipeline;
  return '<select aria-label="Mover '+esc(op.titulo)+'" onclick="event.stopPropagation()" onchange="event.stopPropagation();App.moverEtapaPersonalizada(\''+op.id+'\',\''+p.id+'\',this.value)">'+options(p).map(e=>'<option value="'+e.valor+'"'+(e.valor===op.etapaId?' selected':'')+'>'+esc(e.rotulo)+'</option>').join('')+'</select><button type="button" class="btn ghost mini" onclick="event.stopPropagation();App.encerrar(\''+op.id+'\')">Encerrar</button>'}
 function kanbanHTML(p,rs,limites,lote,card,esc,U){
  if(!ready()||!pipeline(p.id))return '';
  const cols=stages(p),idx=new Map(cols.map(e=>[e.id,{total:0,valor:0,rows:[]} ])),sem=[];
  for(const r of rs){const b=idx.get(r.op.etapaId);if(!b){sem.push(r);continue}b.total++;b.valor+=Number(r.op.valor)||0;if(b.rows.length<(limites[r.op.etapaId]||lote))b.rows.push(r)}
  const html=cols.map(e=>{const b=idx.get(e.id),rest=b.total-b.rows.length,mais=rest?'<button type="button" class="btn ghost mini kanban-mais" onclick="App.pipelineMaisKanban(\''+e.id+'\')">+ '+Math.min(lote,rest)+' cartões</button>':'';
   const terminal=e.tipo==='ganha',attrs=terminal?'':' ondragover="event.preventDefault()" ondrop="App.soltarPersonalizado(event,\''+p.id+'\',\''+e.id+'\')"';
   const cor=/^#[0-9a-f]{6}$/i.test(e.cor)?e.cor:'#64748B';
   return '<section class="coluna"'+attrs+'><header style="border-top:4px solid '+cor+'"><div class="row" style="gap:6px"><strong>'+esc(e.nome)+'</strong><span class="espaco"></span>'+(terminal?'':'<button class="mais" title="Cadastro rápido nesta etapa" onclick="'+novaAcao(p,e)+'">+</button>')+'</div><span class="tiny muted">'+b.total+' negociações · '+U.compacto(b.valor)+'</span><div class="tiny muted kanban-visibilidade">'+(b.total?'Mostrando '+b.rows.length+' de '+b.total:'Sem negociações')+'</div>'+mais+'</header><div class="cartoes">'+(b.rows.map(r=>card(r,[])).join('')||'<div class="vazio tiny">—</div>')+'</div>'+mais+'</section>';
  }).join('');
  return '<div class="kanban">'+html+'</div>'+(sem.length?'<section class="card"><strong>Oportunidades sem etapa reconhecida</strong>'+sem.map(r=>card(r,[])).join('')+'</section>':'')+'<p class="tiny muted">Até '+lote+' cartões por coluna inicialmente. Arraste ou escolha a etapa no cartão. Venda exige o encerramento do negócio.</p>';
 }
 function itemListaHTML(op,card,selecao){const b=!selecao&&transferirHTML(op);return b?'<div class="mp-lista-item">'+card+b+'</div>':card}
 return {ensure,ready,limpar,listar,pipeline,info,isCustom,defaultFilter,label,route,destino,preparar,options,menu,mountConfig,mountBoard,transferir,contexto,refresh,seletorHTML,transferirHTML,itemListaHTML,filtroQuadro,pipelineDaTela,etapaDaTela,opcoesDaTela,novaAcao,tituloKanbanHTML,controlesEtapaHTML,kanbanHTML,painel:(est,id,esc)=>painelPorPipeline(est,listar(),id,esc)};
}
