// Produção editorial por briefing aprovado; usa histórico imutável e API própria.
import {POST_IDS,normalizarPlanoEditorial,sugestaoPlanoEditorial,validarPostEditorial,registroEditorial,amostraEditorial,metricasEditorial,fontesHistoriasEditorial,normalizarHistoriaEditorial,urlPublica} from './estrategia-core.mjs';
const e=(tag,t='',cls='')=>{const n=document.createElement(tag);n.textContent=t;if(cls)n.className=cls;return n;};
const b=(t,fn,help='Executa a ação indicada, sem publicar externamente.',cls='btn')=>{const n=e('button',t,cls);n.type='button';n.dataset.ajudaTitulo=t;n.dataset.ajuda=help;n.addEventListener('click',fn);return n;};
function campo(t,v,type='text',help='Informe o valor conforme o padrão aprovado.'){
 const l=e('label',t,'es-label'),n=e(type==='textarea'?'textarea':'input');if(type!=='textarea')n.type=type;else n.rows=5;if(type==='checkbox')n.checked=!!v;else n.value=v??'';n.setAttribute('aria-label',t);l.dataset.ajudaTitulo=t;l.dataset.ajuda=help;n.dataset.ajudaTitulo=t;n.dataset.ajuda=help;l.append(n);return [l,n];
}
const card=(t)=>{const n=e('section','','es-block');n.append(e('h4',t));return n;};
const hash=async a=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',a)),x=>x.toString(16).padStart(2,'0')).join('');
const toB64=async blob=>{const a=new Uint8Array(await blob.arrayBuffer());let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s);};
const fromB64=(s,mime)=>{if(typeof s!=='string'||s.length>16000000)throw Error('Imagem inválida.');return new Blob([Uint8Array.from(atob(s),c=>c.charCodeAt(0))],{type:mime});};
function baixar(blob,nome){const u=URL.createObjectURL(blob),a=e('a');a.href=u;a.download=nome;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);}
async function prepararImagem(blob,p){
 if(!blob||blob.size<1||blob.size>20000000||!['image/jpeg','image/png','image/webp'].includes(blob.type))throw Error('Escolha uma imagem JPEG, PNG ou WebP de até 20 MB.');
 const img=await createImageBitmap(blob);try{
 const c=document.createElement('canvas');c.width=p.largura;c.height=p.altura;const ctx=c.getContext('2d');if(!ctx)throw Error('Canvas indisponível.');
 const r=Math.max(c.width/img.width,c.height/img.height);ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,(c.width-img.width*r)/2,(c.height-img.height*r)/2,img.width*r,img.height*r);
 const mime='image/'+p.formato;let out=await new Promise(resolve=>c.toBlob(resolve,mime,.92));
 if(p.formato==='jpeg')for(const q of [.85,.75,.65]){if(out&&out.size<=5000000)break;out=await new Promise(resolve=>c.toBlob(resolve,mime,q));}
 if(!out||out.size>5000000||out.type!==mime)throw Error('Não foi possível obter a imagem no formato e limite de 5 MB.');
 return out;
 }finally{img.close();}
}
const metricas=[['impressoes','Impressões'],['alcance','Alcance'],['curtidas','Curtidas'],['comentarios','Comentários'],['compartilhamentos','Compartilhamentos'],['leads','Leads atribuídos'],['oportunidades','Oportunidades atribuídas']];
const csvCell=v=>'"'+String(v??'').replaceAll('"','""')+'"';
export async function montarPosts({root,usuario,briefing,oficial,etapa,nuvem,ia,valido,navegar,iaDisponivel,provedor,radar,arquivosLocais}){
 let rows=[],busy=false,info='',plano=null,p=null,draftPlan=null,edits=new Map(),previas=new Map(),carregado=false,selecionado='';
 const ativo=()=>root.isConnected&&valido(),checar=()=>{if(!ativo())throw Error('Sessão ou tela alterada.');};
 const query=async()=>{const a=[];for(let off=0;off<10000;off+=100){const r=await nuvem.estrategiaDados('listar',{tabela:'acoes',tipo:'post',revisao:briefing.revisao,editorial_briefing:briefing.id,order:'criado_em.desc,id.desc',offset:off,limit:100});checar();if(!Array.isArray(r))throw Error('Consulta editorial inválida.');a.push(...r.filter(v=>registroEditorial(v,briefing)));if(r.length<100)break;if(off===9900)throw Error('Histórico editorial excedeu a consulta.');}rows=a;carregado=true;
 const planos=rows.filter(a=>a.estado==='aprovado'&&a.conteudo.editorial_tipo==='plano'&&normalizarPlanoEditorial(a.conteudo.plano));
 plano=planos.find(x=>x.id===selecionado)||planos[0]||null;selecionado=plano?.id||'';p=plano?normalizarPlanoEditorial(plano.conteudo.plano):null;
 draftPlan=rows.find(a=>a.estado==='rascunho'&&a.conteudo.editorial_tipo==='plano'&&!rows.some(x=>x.anterior_id===a.id))||null;
 };
 const scoped=tipo=>rows.filter(a=>registroEditorial(a,briefing,plano?.id,tipo));
 const post=(id,estado)=>scoped('post').find(a=>a.conteudo.post_id===id&&(!estado||a.estado===estado)&&(!estado||estado!=='rascunho'||!rows.some(x=>x.anterior_id===a.id)));
 const audit=a=>a&&scoped('auditoria').find(x=>x.conteudo.post_registro_id===a.id);
 const approved=id=>{const a=post(id);return a?.estado==='aprovado'&&a.conteudo.revisao_humana&&validarPostEditorial(a.conteudo.texto,p).ok?a:null;};
 const sample=()=>{const a=approved('POST-01');return amostraEditorial(a,briefing,plano)?a:null;};
 const imgRec=a=>a&&scoped('imagem').find(x=>x.estado==='aprovado'&&x.conteudo.post_registro_id===a.id);
 const publicacao=a=>a&&scoped('publicacao').find(x=>x.conteudo.post_registro_id===a.id);
 const regraBase=(tipo,extra={})=>({editorial_v:1,editorial_tipo:tipo,briefing_id:briefing.id,campanha_id:briefing.conteudo.campanha_id,...(plano?{plano_id:plano.id}:{}),...extra});
 const insert=async(conteudo,anterior=null)=>{checar();const a=await nuvem.estrategiaDados('inserir',{tabela:'acoes',dados:{tipo:'post',revisao:briefing.revisao,estado:anterior?'aprovado':'rascunho',...(anterior?{anterior_id:anterior.id}:{}),conteudo}});checar();if(!a?.[0]?.id)throw Error('Gravação editorial não confirmada.');rows.unshift(a[0]);return a[0];};
 const request=async(op,id='',extra={})=>{checar();if(!plano)throw Error('Planejamento não aprovado.');const r=await ia({acao:'post',campanha:briefing.conteudo.campanha_id,revisao:briefing.revisao,briefing_id:briefing.id,roteiro_canal:'post',roteiro_etapa:'criar',objetivo:'Produção editorial da campanha',editorial_operacao:op,post_id:id,plano_id:plano.id,...extra});checar();const c=r?.conteudo;if(Number(r?.revisao)!==Number(briefing.revisao)||!registroEditorial({tipo:'post',revisao:r.revisao,conteudo:c},briefing,plano.id)||c.post_id!==id)throw Error('Resposta não corresponde ao planejamento.');return c;};
 const status=e('p','','es-status');status.setAttribute('role','status');
 const run=async fn=>{if(busy||!ativo())return;busy=true;root.querySelectorAll('button,input,textarea,select').forEach(n=>n.disabled=true);status.textContent='Processando…';try{await fn();if(ativo())await query();}catch(err){info=err?.message||'Falha na operação editorial.';if(ativo())try{await query();}catch{}}finally{busy=false;if(ativo())render();}};
 const entregar=async(blob,nome)=>{const r=await arquivosLocais?.salvar(5,nome,blob);if(!r?.ok){if(!valido())throw Error('Sessão alterada.');baixar(blob,nome);}};
 const action=(t,fn,disabled=false,help)=>{const x=b(t,()=>run(fn),help);x.disabled=!!disabled;return x;};
 const go=(t,id)=>b(t,()=>navegar(id),'Abre a etapa necessária.','btn ghost');
 const note=(p,t,id)=>p.append(e('p',t),go('Ir para '+({planejar:'planejamento',pesquisar:'conferência de fontes',criar:'primeiro post',revisar:'revisão do exemplo',escala:'geração dos demais',imagens:'imagens',publicar:'publicação'}[id]||id),id));
 const temas=()=>{const d=card('Cinco temas da campanha');for(const x of briefing.conteudo.campanha.posts){d.append(e('p',x.id+' · '+x.tema),e('p',x.objetivo,'small muted'));}return d;};
 function planoEditor(dest,aprovar){
  const base=draftPlan?.conteudo?.plano||p||sugestaoPlanoEditorial(oficial.conteudo,briefing),inputs={};
  const specs=[['caracteres','Caracteres exatos','number'],['hashtags','Hashtags distintas','number'],['largura','Largura da imagem (px)','number'],['altura','Altura da imagem (px)','number'],['formato','Formato final (jpeg ou png)','text'],['imagem_obrigatoria','Exigir imagem aprovada','checkbox'],['regras','Regras de redação e identidade visual','textarea'],['fontes','Fontes conferidas (URL, data, evidência e contexto)','textarea']];
  for(const [k,t,type] of specs){const [l,n]=campo(t,base[k],type,k==='fontes'?'Informe fontes públicas realmente conferidas. Não invente evidências.':'Configuração editável desta campanha, não regra fixa para outras empresas.');inputs[k]=n;dest.append(l);}
  let pautas=(base.pautas||[]).slice();
  const obter=()=>normalizarPlanoEditorial({...Object.fromEntries(specs.map(([k,,type])=>[k,type==='checkbox'?inputs[k].checked:inputs[k].value])),...(base.pautas||pautas.length?{pautas}:{})});
  const vinculos=card('Pautas fundamentadas por post');
  const mostrarPautas=()=>{vinculos.replaceChildren(e('h4','Pautas fundamentadas · '+pautas.length+'/5'),e('p','Vincule uma história distinta a cada tema. As notas são avaliações editoriais, não garantia de conversão.','small muted'));for(const x of pautas){const h=x.historia;vinculos.append(e('p',x.post_id+' · '+h.titulo+(h.score==null?'':' · '+h.score+'/100')),b('Remover '+x.post_id,()=>{pautas=pautas.filter(z=>z.post_id!==x.post_id);mostrarPautas();}));}};
  mostrarPautas();dest.append(vinculos);
  if(aprovar){
   const fontes=e('details');fontes.append(e('summary','Descobrir histórias e reutilizar fontes'));
   const [lf,termo]=campo('Tema público para descobrir histórias',briefing.conteudo.campanha.posts[0]?.tema||'','text','Use somente tema público, sem dados privados ou detalhes confidenciais.');termo.maxLength=250;termo.value=termo.value.slice(0,250);
   const resultado=e('div');fontes.append(lf,resultado);
   const listar=async()=>{checar();const rr=await nuvem.estrategiaDados('listar',{tabela:'acoes',tipo:'mercado',order:'criado_em.desc,id.desc',limit:100});checar();if(!Array.isArray(rr))throw Error('Consulta de pesquisas inválida.');resultado.replaceChildren();const vistos=new Set();let n=0;
    for(const a of rr){if(a.tipo!=='mercado'||!Array.isArray(a.conteudo?.noticias))continue;
     for(const item of a.conteudo.noticias){const txt=fontesHistoriasEditorial(item),url=urlPublica(item?.url);if(!txt||vistos.has(url))continue;vistos.add(url);if(n>=24)break;n++;
      const c=e('details');c.append(e('summary',item.titulo),e('p',item.resumo),e('p',item.oportunidade),e('p',item.acao));
      const link=e('a','Conferir fonte original','btn ghost');link.href=url;link.target='_blank';link.rel='noopener noreferrer';const historia=normalizarHistoriaEditorial(item);if(historia){const sel=e('select');sel.setAttribute('aria-label','Post para vincular '+historia.titulo);for(const id of POST_IDS){const o=e('option',id);o.value=id;sel.append(o);}c.append(e('p',historia.score==null?'História ainda sem avaliação ponderada.':'Score editorial: '+historia.score+'/100','small muted'),sel,b('Vincular história ao post',()=>{if(!ativo()||!confirm('Confirma a fonte, o fato, a data, os limites e a ponte deste tema?'))return;if(pautas.some(x=>x.post_id!==sel.value&&x.historia.url===historia.url)){resultado.prepend(e('p','Selecione uma história distinta para cada post.'));return;}pautas=[...pautas.filter(x=>x.post_id!==sel.value),{post_id:sel.value,historia}].sort((a,b)=>POST_IDS.indexOf(a.post_id)-POST_IDS.indexOf(b.post_id));mostrarPautas();c.open=false;},'Vincula à versão editável do planejamento; não publica.','btn ghost'));}
      c.append(link,b('Incluir fonte conferida',()=>{if(!ativo()||!confirm('Você conferiu a fonte, o fato, a data e os limites?'))return;const novo=[inputs.fontes.value,txt].filter(Boolean).join('\n\n');if(novo.length>10000){resultado.prepend(e('p','Limite de fontes atingido; selecione apenas as pertinentes.'));return;}if(!inputs.fontes.value.includes(txt))inputs.fontes.value=novo;c.open=false;},'Adiciona a evidência ao plano editável, sem aprovar automaticamente.','btn ghost'));resultado.append(c);
     }if(n>=24)break;
    }if(!n)resultado.append(e('p','Nenhuma história salva com fonte e data.'));
   };
   const consultar=b('Consultar histórias já pesquisadas',async()=>{if(busy||!ativo())return;try{await listar();}catch(err){resultado.textContent=err.message;}},'Reutiliza pesquisas da empresa sem gastar IA.','btn ghost');
   const pesquisar=b('Descobrir histórias extraordinárias',async()=>{if(busy||!ativo())return;const termos=termo.value.trim();if(termos.length<3){resultado.textContent='Informe tema público.';return;}busy=true;const controles=[...root.querySelectorAll('button,input,textarea,select')].map(n=>[n,n.disabled]);controles.forEach(([n])=>n.disabled=true);resultado.textContent='Pesquisando fontes públicas…';try{const r=await ia({acao:'mercado',termos,revisao:briefing.revisao,modo_pesquisa:'historias'});checar();if(Number(r?.revisao)!==Number(briefing.revisao)||r.conteudo?.modo_pesquisa!=='historias'||!Array.isArray(r.conteudo.noticias))throw Error('Pesquisa não confirmada.');const a=await nuvem.estrategiaDados('inserir',{tabela:'acoes',dados:{tipo:'mercado',revisao:briefing.revisao,estado:'rascunho',conteudo:r.conteudo}});checar();if(!a?.[0]?.id)throw Error('Pesquisa não gravada.');await listar();}catch(err){resultado.textContent=err.message||'Pesquisa indisponível.';}finally{busy=false;if(ativo())controles.forEach(([n,d])=>n.disabled=d);}},'Pesquisa histórica e atual usando a chave própria da empresa; informe somente assunto público.');
   pesquisar.disabled=!iaDisponivel; fontes.append(consultar,pesquisar);dest.append(fontes,b('Abrir Radar estratégico',radar,'Consulte pesquisas e crie outros materiais com as fontes públicas.','btn ghost'));
  }
  dest.append(action(aprovar?'Aprovar planejamento editorial':'Salvar planejamento',async()=>{const v=obter();if(!v)throw Error('Confira os limites, formato e regras editoriais.');if(aprovar&&v.pautas?.length&&v.pautas.length!==POST_IDS.length)throw Error('Complete as cinco pautas fundamentadas antes de aprovar esta seleção.');if(aprovar&&!confirm('Confirma o padrão e as fontes verificadas? Se não houver fontes, não autorize alegações factuais sem evidência.'))return;const c=regraBase('plano',{titulo:'Planejamento editorial',plano:v});delete c.plano_id;const a=await insert(c);if(aprovar){const novo=await insert(c,a);selecionado=novo.id;info='Planejamento aprovado. Gere o primeiro post.';}else info='Planejamento salvo. Confira as fontes antes da aprovação.';}));
  if(p)dest.append(e('p','Já há um plano aprovado. Salvar ou aprovar uma nova versão não apaga os posts anteriores; a nova versão possui seu próprio ciclo.','small muted'));
 }
 const gerar=async id=>{const c=await request('gerar',id,{...(id!=='POST-01'?{amostra_id:sample()?.id}:{})});if(c.editorial_tipo!=='post'||typeof c.texto!=='string'||!c.texto||!c.visual)throw Error('Texto ou briefing visual não retornado.');await insert(c);info=id+' gravado como rascunho. Revise os requisitos antes da aprovação.';};
 function editor(dest,id){
  const tema=briefing.conteudo.campanha.posts.find(x=>x.id===id),a=post(id),d=card(id+' · '+tema.tema);dest.append(d);
  if(!a){d.append(e('p','Ainda não gerado.'));return;}
  const edit=edits.get(a.id)||{texto:a.conteudo.texto,visual:a.conteudo.visual||''},[l,t]=campo('Texto '+id,edit.texto,'textarea','Texto final, incluindo hashtags e quebras de linha.');t.rows=12;const [lv,v]=campo('Direção visual '+id,edit.visual,'textarea'),check=e('p','','es-status'),au=audit(a),isApproved=a.estado==='aprovado';
  t.readOnly=isApproved;v.readOnly=isApproved;
  const validar=()=>validarPostEditorial(t.value,p,POST_IDS.filter(k=>k!==id).map(k=>post(k)?.conteudo.texto).filter(Boolean));
  const alterado=()=>t.value!==a.conteudo.texto||v.value!==(a.conteudo.visual||'');
  const atualizar=()=>{const x=validar();check.textContent=x.caracteres+' / '+p.caracteres+' caracteres · '+x.hashtags+' / '+p.hashtags+' hashtags · '+(x.ok?'Formato conferido.':x.problemas.join(' '));check.className='es-status';check.dataset.editorialValido=String(x.ok);edits.set(a.id,{texto:t.value,visual:v.value});if(btAud)btAud.disabled=alterado()||!x.ok||!iaDisponivel;if(btApr)btApr.disabled=alterado()||!x.ok||!au?.conteudo?.apto;};
  let btAud=null,btApr=null;d.append(e('p',isApproved?'Texto aprovado':'Rascunho — não publicar'),l,check,lv);if(a.conteudo.justificativa){const det=e('details');det.append(e('summary','Aprendizado e evolução editorial'),e('p',a.conteudo.justificativa));d.append(det);}
  if(!isApproved){
   d.append(action('Salvar revisão '+id,async()=>{const texto=t.value.normalize('NFC').replace(/\r\n?/g,'\n'),visual=v.value.trim();if(!texto.trim()||!visual||texto.length>12000||visual.length>3000)throw Error('Preencha texto e direção visual válidos.');await insert({...a.conteudo,texto,visual});edits.delete(a.id);info='Revisão salva. Audite esta versão.';}));
   btAud=action('Auditar '+id,async()=>{if(alterado()||!validar().ok)throw Error('Salve e confira a versão exata antes de auditar.');const r=await request('auditar',id,{post_registro_id:a.id});if(r.editorial_tipo!=='auditoria'||r.post_registro_id!==a.id||typeof r.apto!=='boolean')throw Error('Auditoria não corresponde ao texto.');await insert(r);info=r.apto?'Auditoria de IA apta. Confira manualmente as evidências e a redação.':'Auditoria apontou correções.';},true);d.append(btAud);
   if(au)d.append(e('p',au.conteudo.apto?'Auditoria IA: apta à conferência humana':'Auditoria IA: revisar'),e('p',[...(au.conteudo.problemas||[]),au.conteudo.justificativa||''].filter(Boolean).join(' | '),'es-resumo'));
   btApr=action('Aprovar '+id,async()=>{if(alterado()||!validar().ok||!au?.conteudo.apto)throw Error('Audite e confira a versão exata.');if(id!=='POST-01'&&!sample())throw Error('Amostra não aprovada.');if(!confirm('Confirma português, evidências, voz, originalidade, CTA e metodologia? A IA não substitui a conferência de fontes.'))return;await insert({...a.conteudo,revisao_humana:true,auditoria_id:au.id},a);edits.delete(a.id);info=id+' aprovado.';},true);d.append(btApr);
  }else d.append(action('Criar nova revisão '+id,async()=>{await insert({...a.conteudo,revisao_humana:false,auditoria_id:null});info='Nova versão em rascunho; a aprovação anterior permanece no histórico.';}));
  t.addEventListener('input',atualizar);v.addEventListener('input',atualizar);atualizar();
  d.append(b('Copiar texto '+id,()=>run(async()=>{await navigator.clipboard.writeText(t.value);info='Texto copiado.';}),'Copia somente o texto visível, sem publicar.','btn ghost'));
 }
 async function guardarImagem(a,blob,origem){
  const out=await prepararImagem(blob,p);checar();const mime=out.type,bytes=await out.arrayBuffer(),sha=await hash(bytes);
  // Envelope textual privado e endereçado por hash: mantém o bucket e
  // as políticas existentes sem abrir novos tipos ou caminhos de arquivo.
  const env=new Blob([JSON.stringify({v:1,mime,sha,dados:await toB64(out)})],{type:'text/plain'}),eh=await hash(await env.arrayBuffer()),caminho=usuario.tenantId+'/'+eh+'.txt';
  await nuvem.estrategiaArquivo(caminho,env,'text/plain');checar();
  await insert(regraBase('imagem',{titulo:'Imagem '+a.conteudo.post_id,post_id:a.conteudo.post_id,post_registro_id:a.id,caminho,hash_envelope:eh,hash_imagem:sha,mime,largura:p.largura,altura:p.altura,bytes:out.size,origem}));
  info='Imagem salva no tamanho final. Abra a prévia e aprove a composição.';
 }
 async function lerImagem(r){
  const c=r.conteudo;if(c.caminho!==usuario.tenantId+'/'+c.hash_envelope+'.txt'||!/^[a-f0-9]{64}$/.test(c.hash_envelope||''))throw Error('Referência privada inválida.');
  const blob=await nuvem.estrategiaArquivo(c.caminho);checar();if(await hash(await blob.arrayBuffer())!==c.hash_envelope)throw Error('Integridade da imagem não confirmada.');
  const x=JSON.parse(await blob.text());if(x.v!==1||x.mime!==c.mime||x.sha!==c.hash_imagem||!['image/jpeg','image/png'].includes(x.mime))throw Error('Envelope de imagem inválido.');
  const out=fromB64(x.dados,x.mime);if(out.size!==c.bytes||out.size>5000000||await hash(await out.arrayBuffer())!==x.sha)throw Error('Imagem divergente.');
  const im=await createImageBitmap(out);try{if(im.width!==c.largura||im.height!==c.altura||im.width!==p.largura||im.height!==p.altura)throw Error('Dimensões divergentes.');}finally{im.close();}return out;
 }
 function painelImagem(dest,a){
  const id=a.conteudo.post_id,d=card(id+' · '+a.conteudo.titulo);dest.append(d,e('p',''));
  const r=scoped('imagem').find(x=>x.conteudo.post_registro_id===a.id),[lf,f]=campo('Anexar imagem '+id,'','file','JPEG, PNG ou WebP. O IaD ajusta por recorte central ao formato aprovado.');f.accept='image/jpeg,image/png,image/webp';
  d.append(e('p',a.conteudo.visual,'es-resumo'),b('Copiar briefing visual '+id,()=>run(async()=>{await navigator.clipboard.writeText(a.conteudo.visual+'\n'+p.regras+'\nFormato: '+p.largura+'x'+p.altura);info='Briefing visual copiado.';}),'Copia o briefing visual para geração externa.','btn ghost'),e('p','Formato final: '+p.largura+' × '+p.altura+' · '+p.formato+' · até 5 MB.'),lf,action('Salvar imagem '+id,async()=>{if(!f.files?.[0])throw Error('Selecione a imagem.');await guardarImagem(a,f.files[0],'anexo');}));
  if(provedor==='openai'&&iaDisponivel)d.append(action('Gerar imagem '+id,async()=>{if(!confirm('Gerar uma imagem usando a API própria da empresa? A chamada pode ter custo.'))return;const x=await request('imagem',id,{post_registro_id:a.id});if(x.editorial_tipo!=='imagem_temporaria'||x.post_registro_id!==a.id)throw Error('Imagem não corresponde ao post.');await guardarImagem(a,fromB64(x.b64,'image/jpeg'),'IA OpenAI');}));else d.append(e('p','A chave atual não oferece geração de imagem integrada. Use o briefing e anexe uma imagem.','small muted'));
  if(!r)return;
  d.append(e('p',r.estado==='aprovado'?'Imagem aprovada':'Imagem em revisão'));
  const pv=e('div');d.append(pv);
  const exibir=blob=>{pv.replaceChildren();const im=e('img');im.alt='Prévia do '+id;im.style.maxWidth='240px';im.style.width='100%';im.style.height='auto';const u=URL.createObjectURL(blob);im.src=u;im.addEventListener('load',()=>URL.revokeObjectURL(u),{once:true});im.addEventListener('error',()=>URL.revokeObjectURL(u),{once:true});pv.append(im);};
  d.append(b('Visualizar imagem '+id,async()=>{try{const blob=await lerImagem(r);previas.set(r.id,blob);exibir(blob);if(aprovar)aprovar.disabled=false;}catch(err){pv.textContent=err.message;}},'Verifica integridade e apresenta o recorte final.','btn ghost'));
  let aprovar=null;if(r.estado==='rascunho'){aprovar=action('Aprovar imagem '+id,async()=>{if(!previas.has(r.id))throw Error('Abra a prévia antes de aprovar.');if(!confirm('Confirma a composição, identidade e ausência de alegações visuais indevidas?'))return;await lerImagem(r);await insert(r.conteudo,r);info='Imagem aprovada.';},true);d.append(aprovar);}
  if(r.estado==='aprovado')d.append(action('Baixar imagem '+id,async()=>entregar(await lerImagem(r),id+'.'+(p.formato==='jpeg'?'jpg':'png'))));
 }
 function painelPublicacao(dest,a){
  const id=a.conteudo.post_id,d=card(id+' · '+a.conteudo.titulo),im=imgRec(a),pub=publicacao(a),liberado=!p.imagem_obrigatoria||!!im;dest.append(d);
  const [ld,date]=campo('Data planejada '+id,pub?.conteudo.data_planejada||'','date'),[lp,real]=campo('Data publicada '+id,pub?.conteudo.data_publicada||'','date'),[lu,url]=campo('URL publicada '+id,pub?.conteudo.url||'');
  d.append(e('p',liberado?'Texto e requisitos de publicação conferidos.':'Falta imagem aprovada.'),ld,lp,lu);
  const dataOk=x=>!x||(/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x);
  d.append(action('Registrar calendário '+id,async()=>{if(!liberado||!dataOk(date.value)||!dataOk(real.value)||!date.value&&!real.value)throw Error('Informe uma data válida.');if(real.value){let u;try{u=new URL(url.value);}catch{}if(!u||u.protocol!=='https:'||real.value>new Date().toISOString().slice(0,10)||!confirm('Confirma a publicação externa já realizada?'))throw Error('Informe URL HTTPS e data efetiva confirmada.');}else if(url.value)throw Error('URL publicada exige data efetiva.');await insert(regraBase('publicacao',{titulo:'Calendário '+id,post_id:id,post_registro_id:a.id,imagem_id:im?.id||null,data_planejada:date.value,data_publicada:real.value,url:url.value}));info='Calendário salvo. Nada foi publicado pelo IaD.';},!liberado));
  d.append(action('Baixar texto '+id,async()=>entregar(new Blob([a.conteudo.texto],{type:'text/plain;charset=utf-8'}),id+'.txt'),!liberado));
  if(im)d.append(action('Baixar imagem '+id,async()=>entregar(await lerImagem(im),id+'.'+(p.formato==='jpeg'?'jpg':'png'))));
 }
 function painelMetricas(dest,a){
  const id=a.conteudo.post_id,pub=publicacao(a);if(!pub?.conteudo.data_publicada)return;
  const d=card(id+' · '+a.conteudo.titulo),m=scoped('metrica').find(x=>x.conteudo.post_registro_id===a.id)?.conteudo.metricas||{},inputs={};dest.append(d);d.append(e('p','Publicado em '+pub.conteudo.data_publicada+'. Preencha somente dados observados; vazio é desconhecido, não zero.'));
  for(const [k,label] of [['data','Data da coleta'],...metricas]){const [l,n]=campo(label+' '+id,m[k]??'',k==='data'?'date':'number');if(k!=='data'){n.min='0';n.step='1';}inputs[k]=n;d.append(l);}
  d.append(action('Salvar resultados '+id,async()=>{const valores=metricasEditorial(Object.fromEntries(Object.entries(inputs).map(([k,n])=>[k,n.value])));if(!valores||valores.data<pub.conteudo.data_publicada||valores.data>new Date().toISOString().slice(0,10))throw Error('Confira data e métricas observadas.');await insert(regraBase('metrica',{titulo:'Resultados '+id,post_id:id,post_registro_id:a.id,publicacao_id:pub.id,metricas:valores}));info='Indicadores registrados.';}));
 }
 function render(){
  if(!ativo())return;root.replaceChildren(status);status.textContent=info;
  if(!carregado){root.append(e('p','Não foi possível consultar o histórico editorial.'),action('Consultar novamente',async()=>{await query();info='Histórico consultado.';}));return;}
  const planos=rows.filter(a=>a.estado==='aprovado'&&a.conteudo.editorial_tipo==='plano'&&normalizarPlanoEditorial(a.conteudo.plano));
  if(planos.length>1){const [l,s]=campo('Versão de planejamento','','text');const n=e('select');n.setAttribute('aria-label','Versão de planejamento');n.dataset.ajudaTitulo='Versão de planejamento';n.dataset.ajuda='Selecione um plano aprovado; os conteúdos anteriores são preservados.';for(const a of planos){const o=e('option',String(a.criado_em||'').slice(0,19)+' · '+a.id.slice(0,8));o.value=a.id;n.append(o);}n.value=plano.id;n.addEventListener('change',()=>{selecionado=n.value;plano=planos.find(a=>a.id===selecionado);p=normalizarPlanoEditorial(plano.conteudo.plano);render();});l.replaceChild(n,s);root.append(l);}
  if(p)root.append(e('p','Plano aprovado · '+p.caracteres+' caracteres · '+p.hashtags+' hashtags · imagem '+p.largura+'×'+p.altura,'es-delivery'));
  if(etapa==='planejar'||etapa==='pesquisar'){root.append(temas());planoEditor(root,etapa==='pesquisar');return;}
  if(!p){note(root,'Aprove o planejamento e confira as fontes antes da produção.','pesquisar');return;}
  const ids=POST_IDS.filter(id=>approved(id));root.append(e('p',ids.length+' de cinco textos aprovados.'));
  if(etapa==='criar'){root.append(action('Gerar primeiro post',()=>gerar('POST-01'),!iaDisponivel||!!post('POST-01'),'Gera um texto completo, sem publicar.'));if(post('POST-01')){editor(root,'POST-01');root.append(go('Revisar exemplo','revisar'));}return;}
  if(etapa==='revisar'){if(!post('POST-01')){note(root,'Gere o primeiro texto antes de revisar.','criar');return;}editor(root,'POST-01');if(sample())root.append(go('Gerar demais posts','escala'));else root.append(action('Regenerar primeiro post',()=>gerar('POST-01'),!iaDisponivel));return;}
  if(etapa==='escala'){
   if(!sample()){note(root,'Aprove a amostra antes de gerar os demais.','revisar');return;}
   const faltantes=POST_IDS.slice(1).filter(id=>!post(id));root.append(action('Gerar os demais posts',async()=>{for(const id of faltantes){await gerar(id);checar();status.textContent=id+' salvo; gerando próximo…';}info='Rascunhos registrados. Audite e aprove cada texto.';},!iaDisponivel||!faltantes.length));
   for(const id of POST_IDS.slice(1)){editor(root,id);if(post(id)?.estado==='rascunho')root.append(action('Regenerar '+id,()=>gerar(id),!iaDisponivel));}if(ids.length===5)root.append(go('Preparar imagens','imagens'));return;
  }
  if(etapa==='imagens'){if(!ids.length){note(root,'Aprove os textos para preparar as imagens.','revisar');return;}for(const id of ids)painelImagem(root,approved(id));return;}
  if(etapa==='publicar'){
   if(!ids.length){note(root,'Ainda não há posts aprovados.','revisar');return;}
   for(const id of ids)painelPublicacao(root,approved(id));
   const aptos=ids.map(approved).filter(a=>!p.imagem_obrigatoria||imgRec(a));
   root.append(action('Baixar calendário CSV',async()=>{const linhas=[['post','tema','texto','data_planejada','data_publicada','url','imagem_aprovada'],...aptos.map(a=>{const pub=publicacao(a)?.conteudo;return [a.conteudo.post_id,a.conteudo.titulo,a.conteudo.texto,pub?.data_planejada,pub?.data_publicada,pub?.url,!!imgRec(a)];})];await entregar(new Blob(['\ufeff'+linhas.map(l=>l.map(csvCell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}),'calendario-editorial.csv');},!aptos.length));return;
  }
  if(etapa==='medir'){
   const publicados=ids.map(approved).filter(a=>publicacao(a)?.conteudo.data_publicada);if(!publicados.length){note(root,'Registre publicações reais antes de medir resultados.','publicar');return;}
   for(const a of publicados)painelMetricas(root,a);
   const tem=scoped('metrica').some(a=>metricasEditorial(a.conteudo.metricas));root.append(action('Analisar resultados com IA',async()=>{const x=await request('analisar');if(x.editorial_tipo!=='analise'||!x.texto)throw Error('Análise inválida.');await insert(x);info='Análise editorial registrada.';},!iaDisponivel||!tem));
   const r=scoped('analise')[0];if(r)root.append(e('h4',r.conteudo.titulo),e('p',r.conteudo.texto,'es-resumo'));return;
  }
 }
 root.replaceChildren(e('p','Consultando planejamento e conteúdos…'));try{await query();}catch(err){info=err.message;}if(ativo())render();
}
