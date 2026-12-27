// Diretório autorizado pelo gestor. Nenhum caminho absoluto é acessível ao site.
export const PASTAS_OPERACIONAIS=Object.freeze(['01 - Planilhas originais','02 - Classificação A-F','03 - Leads ABC','04 - Exemplos de mensagens','05 - Mensagens completas','06 - Produção Linked Helper','07 - Retorno das campanhas','08 - Logs e auditoria']);
export function nomePasta(v,max=90){
 let s=String(v??'').normalize('NFC').replace(/[\x00-\x1f\x7f<>:"/\\|?*]/g,'-').replace(/\s+/g,' ').trim().replace(/^[. ]+|[. ]+$/g,'').slice(0,max).replace(/[. ]+$/g,'');
 if(!s)throw Error('Nome de pasta inválido.');
 if(/^(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(s))s='_'+s;
 return s;
}
export function caminhoCampanha(ctx){
 if(!ctx?.tenantId||!ctx?.userId||!ctx?.empresa||!ctx?.segmento||!ctx?.campanhaId||!ctx?.titulo)throw Error('Selecione empresa, segmento e campanha.');
 const id=nomePasta(ctx.campanhaId,30),titulo=String(ctx.titulo).replace(new RegExp('^'+String(ctx.campanhaId).replace(/[.*+?^\${}()|[\]\\]/g,'\\$&')+'\\s*[·:–—-]?\\s*','i'),'').trim();
 return [nomePasta(ctx.pastaEmpresa||ctx.empresa.toLocaleUpperCase('pt-BR'),65),nomePasta(ctx.segmento,65),nomePasta(id+' - '+(titulo.split(':')[0].trim()||id),85)];
}
const scope=ctx=>{if(!ctx?.userId||!ctx?.tenantId)throw Error('Sessão sem empresa.');return JSON.stringify([ctx.userId,ctx.tenantId]);};
function banco(){return new Promise((resolve,reject)=>{const r=indexedDB.open('iad-diretorios-operacionais-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('config');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Armazenamento local ocupado.'));});}
async function config(ctx,modo,valor){const key=scope(ctx),db=await banco();try{return await new Promise((resolve,reject)=>{const t=db.transaction('config',modo),s=t.objectStore('config'),r=modo==='readonly'?s.get(key):valor?s.put(valor,key):s.delete(key);t.oncomplete=()=>resolve(r.result);t.onabort=()=>reject(t.error||Error('Operação local cancelada.'));t.onerror=()=>reject(t.error);});}finally{db.close();}}
export const lerDiretorio=ctx=>config(ctx,'readonly');
export const esquecerDiretorio=ctx=>config(ctx,'readwrite',null);
async function gravar(handle,conteudo){const w=await handle.createWritable();try{await w.write(conteudo);await w.close();}catch(err){try{await w.abort();}catch{}throw err;}}
async function identidade(dir,nome,valor,ativo){
 // Um diretório com o mesmo nome não pode ser reutilizado por outra empresa/campanha.
 let f;try{f=await dir.getFileHandle(nome); }catch(err){if(err.name!=='NotFoundError')throw err;}
 if(f){const atual=JSON.parse(await (await f.getFile()).text());if(JSON.stringify(atual)!==JSON.stringify(valor))throw Error('Pasta já pertence a outro contexto do IaD. Escolha outro nome.');return;}
 if(!ativo())throw Error('Sessão alterada.');
 f=await dir.getFileHandle(nome,{create:true});await gravar(f,JSON.stringify(valor));
}
async function preparar(root,ctx,ativo){
 const partes=caminhoCampanha(ctx);if(!ativo())throw Error('Sessão alterada.');
 const empresa=await root.getDirectoryHandle(partes[0],{create:true});
 await identidade(empresa,'_iad_empresa.json',{tenantId:ctx.tenantId},ativo);
 if(!ativo())throw Error('Sessão alterada.');
 const segmento=await empresa.getDirectoryHandle(partes[1],{create:true});
 await identidade(segmento,'_iad_segmento.json',{tenantId:ctx.tenantId,segmento:ctx.segmento},ativo);
 const campanha=await segmento.getDirectoryHandle(partes[2],{create:true});
 await identidade(campanha,'_iad_campanha.json',{tenantId:ctx.tenantId,segmento:ctx.segmento,campanhaId:ctx.campanhaId},ativo);
 for(const p of PASTAS_OPERACIONAIS){if(!ativo())throw Error('Sessão alterada.');await campanha.getDirectoryHandle(p,{create:true});}
 return {campanha,partes};
}
async function exclusivo(fn){if(!globalThis.navigator?.locks)throw Error('Bloqueio seguro de arquivos indisponível.');return navigator.locks.request('iad-diretorios-operacionais',fn);}
export async function autorizarDiretorio(ctx,pastaEmpresa,ativo=()=>true){
 if(!ativo()||typeof globalThis.showDirectoryPicker!=='function')throw Error('Use Chrome ou Edge compatível, ou mantenha os downloads.');
 const novo={...ctx,pastaEmpresa:nomePasta(pastaEmpresa||ctx.empresa.toLocaleUpperCase('pt-BR'),65)};
 caminhoCampanha(novo);
 const root=await globalThis.showDirectoryPicker({id:'iad-dados-operacionais',mode:'readwrite'});
 if(root.name.toLocaleLowerCase('pt-BR')!=='iad-crm-dados')throw Error('Selecione a pasta raiz IaD-CRM-Dados, não o drive ou a pasta do código.');
 return exclusivo(async()=>{const {partes}=await preparar(root,novo,ativo);if(!ativo())throw Error('Sessão alterada.');await config(ctx,'readwrite',{root,pastaEmpresa:novo.pastaEmpresa});return partes;});
}
export async function prepararDiretorioVinculado(ctx,ativo=()=>true){const c=await lerDiretorio(ctx);if(!c)return null;if(await c.root.queryPermission({mode:'readwrite'})!=='granted')throw Error('Autorize novamente a pasta operacional.');return exclusivo(async()=>{const {partes}=await preparar(c.root,{...ctx,pastaEmpresa:c.pastaEmpresa},ativo);return partes;});}
export async function situacaoDiretorio(ctx){
 const c=await lerDiretorio(ctx);if(!c)return {configurado:false};
 const partes=caminhoCampanha({...ctx,pastaEmpresa:c.pastaEmpresa});const permissao=await c.root.queryPermission({mode:'readwrite'});return {configurado:true,permissao,partes,pastaEmpresa:c.pastaEmpresa};
}
export async function salvarOperacional(ctx,etapa,nome,conteudo,ativo=()=>true){
 if(!Number.isInteger(etapa)||etapa<1||etapa>8)throw Error('Etapa inválida.');
 if(!ativo())throw Error('Sessão alterada.');
 const c=await lerDiretorio(ctx);if(!c)return null;
 if(await c.root.queryPermission({mode:'readwrite'})!=='granted')throw Error('Autorize novamente a pasta operacional.');
 return exclusivo(async()=>{if(!ativo())throw Error('Sessão alterada.');
 const {campanha,partes}=await preparar(c.root,{...ctx,pastaEmpresa:c.pastaEmpresa},ativo);
 const dir=await campanha.getDirectoryHandle(PASTAS_OPERACIONAIS[etapa-1]);
 // Arquivos novos, sem sobrescrever versões ou originais. O sufixo aleatório evita colisões.
 const seguro=nomePasta(nome,220),i=seguro.lastIndexOf('.'),ext=i>0&&seguro.length-i<=12?seguro.slice(i):'',base=nomePasta(ext?seguro.slice(0,i):seguro,70);
 const stamp=new Date().toISOString().replace(/[:.]/g,'-');
 let arquivo;for(let k=0;k<5;k++){const candidato=stamp+'_'+crypto.randomUUID().slice(0,8)+'_'+base+ext;try{await dir.getFileHandle(candidato);}catch(err){if(err.name==='NotFoundError'){arquivo=candidato;break;}throw err;}}
 if(!arquivo)throw Error('Não foi possível reservar um nome de arquivo exclusivo.');
 if(!ativo())throw Error('Sessão alterada.');
 const f=await dir.getFileHandle(arquivo,{create:true});await gravar(f,conteudo);return [...partes,PASTAS_OPERACIONAIS[etapa-1],arquivo].join('\\');
 });
}
export function baixarOperacional(nome,conteudo,mime='text/csv'){
 const url=URL.createObjectURL(conteudo instanceof Blob?conteudo:new Blob([conteudo],{type:mime+';charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=nome;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
// Retorna resultado explícito; não anuncia gravação em D: quando só solicitou download.
export async function entregarOperacional(ctx,etapa,nome,conteudo,ativo=()=>true,mime='text/csv'){
 if(!ativo())throw Error('Sessão alterada.');
 let aviso='';try{const caminho=ctx?await salvarOperacional(ctx,etapa,nome,conteudo,ativo):null;if(caminho)return {salvo:true,mensagem:'Arquivo salvo na pasta autorizada: '+caminho};}catch(err){aviso=String(err.message||err);}
 if(!ativo())throw Error('Sessão alterada.');
 baixarOperacional(nome,conteudo,mime);return {salvo:false,mensagem:'Download solicitado ao navegador.'+(aviso?' Pasta operacional: '+aviso:'')};
}
export function painelDiretorio(ctx,ativo=()=>true){
 const e=(tag,t='')=>{const n=document.createElement(tag);n.textContent=t;return n;},box=e('section'),status=e('p','Consultando pasta operacional…'),campo=e('input'),autorizar=e('button','Autorizar pasta operacional'),desativar=e('button','Desvincular pasta'),criar=e('button','Criar estrutura da campanha');
 box.className='es-block';status.setAttribute('role','status');campo.value=nomePasta(ctx.empresa.toLocaleUpperCase('pt-BR'),65);campo.maxLength=65;campo.setAttribute('aria-label','Nome da pasta da empresa');
 autorizar.type=desativar.type=criar.type='button';autorizar.className=desativar.className=criar.className='btn ghost';criar.disabled=true;desativar.disabled=true;
 const atualizar=async()=>{try{const r=await situacaoDiretorio(ctx);if(!ativo())return;desativar.disabled=!r.configurado;criar.disabled=!r.configurado||r.permissao!=='granted';if(r.configurado){campo.value=r.pastaEmpresa;status.textContent='Pasta '+(r.permissao==='granted'?'autorizada: ':'requer nova autorização: ')+r.partes.join(' / ');}else status.textContent='Sem pasta vinculada. Os arquivos serão baixados normalmente.';}catch(err){status.textContent='Pasta local indisponível; downloads normais disponíveis.';}};
 autorizar.disabled=typeof globalThis.showDirectoryPicker!=='function';autorizar.onclick=async()=>{autorizar.disabled=true;try{const partes=await autorizarDiretorio(ctx,campo.value,ativo);if(ativo()){await atualizar();status.textContent='Estrutura criada: '+partes.join(' / ');}}catch(err){if(ativo())status.textContent=err.name==='AbortError'?'Seleção cancelada. Nenhum arquivo alterado.':err.message;}finally{if(ativo())autorizar.disabled=false;}};
 criar.onclick=async()=>{criar.disabled=true;try{const partes=await prepararDiretorioVinculado(ctx,ativo);if(ativo())status.textContent='Estrutura criada: '+partes.join(' / ');}catch(err){if(ativo())status.textContent=err.message;}finally{if(ativo())criar.disabled=false;}};
 desativar.onclick=async()=>{try{if(!ativo())return;await esquecerDiretorio(ctx);await atualizar();}catch(err){status.textContent=err.message;}};
 const label=e('label','Nome da pasta da empresa');label.append(campo);box.append(e('h4','Arquivos operacionais da campanha'),e('p','Selecione D:\\IaD-CRM-Dados uma vez para esta empresa. O IaD organiza os arquivos por segmento e campanha. Nenhum arquivo é excluído.'),label,autorizar,criar,desativar,status);void atualizar();return box;
}
