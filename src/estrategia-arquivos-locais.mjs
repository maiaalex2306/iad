// Arquivos operacionais opcionais, locais e isolados por gestor/empresa.
// Nenhuma operação de disco sem autorização explícita do navegador.
export const PASTAS_OPERACIONAIS=Object.freeze(['01 - Planilhas originais','02 - Classificação A-F','03 - Leads ABC','04 - Exemplos de mensagens','05 - Mensagens completas','06 - Produção Linked Helper','07 - Retorno das campanhas','08 - Logs e auditoria']);
const RAIZ='IaD-CRM-Dados',DB='iad-arquivos-operacionais-v1',LOCK='iad-arquivos-operacionais-v1';
export function nomeSeguro(valor,max=48){
 let s=String(valor||'').normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'-').replace(/\s+/g,' ').trim().replace(/^[. ]+|[. ]+$/g,'');
 s=Array.from(s).slice(0,max).join('').replace(/[. ]+$/g,'');
 if(!s||/^(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(s))s='_'+(s||'Sem nome');
 return s;
}
export function nomesOperacionais({empresa,segmento,campanhaId,titulo}){
 const n=String(empresa||'').trim().toUpperCase();
 // Aliases dos quatro nomes explicitamente aprovados para a estrutura inicial.
 const alias={'BIO WATER CARE - VALE DO PARAÍBA':'BIO WATER CARE','ACP - ADVANCED CHANNEL PARTNERS':'ACP'};
 const id=String(campanhaId||'').trim(),t=String(titulo||'').trim().replace(new RegExp('^'+id.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&')+'\\s*[·–—-]\\s*','i'),'').split(':')[0];
 return {empresa:nomeSeguro(alias[n]||n,42),segmento:nomeSeguro(String(segmento||'').split(' (')[0],38),campanha:nomeSeguro(id+' - '+(t||id),52)};
}
const chave=usuario=>JSON.stringify([String(usuario.id||''),String(usuario.tenantId||'')]);
function configuracao(usuario,op,valor){
 return new Promise((resolve,reject)=>{
  if(!usuario?.id||!usuario?.tenantId||!globalThis.indexedDB){reject(Error('Armazenamento de autorização indisponível.'));return;}
  const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('vinculos');
  r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Configuração de pasta bloqueada por outra aba.'));
  r.onsuccess=()=>{const db=r.result;let out;try{const tx=db.transaction('vinculos',op==='get'?'readonly':'readwrite'),store=tx.objectStore('vinculos'),q=op==='get'?store.get(chave(usuario)):op==='set'?store.put(valor,chave(usuario)):store.delete(chave(usuario));q.onsuccess=()=>out=q.result;tx.oncomplete=()=>{db.close();resolve(out);};tx.onabort=tx.onerror=()=>{db.close();reject(tx.error||Error('Não foi possível registrar a autorização.'));};}catch(e){db.close();reject(e);}};
 });
}
const ausente=e=>e?.name==='NotFoundError';
async function existente(dir,nome){try{return await dir.getDirectoryHandle(nome);}catch(e){if(ausente(e))return null;throw e;}}
async function arquivoExistente(dir,nome){try{return await dir.getFileHandle(nome);}catch(e){if(ausente(e))return null;throw e;}}
async function escrever(dir,nome,dados,check){
 check();if(await arquivoExistente(dir,nome))throw Error('Arquivo já existe; nada foi sobrescrito.');
 check();const h=await dir.getFileHandle(nome,{create:true});check();const w=await h.createWritable();try{check();await w.write(dados);check();await w.close();}catch(e){try{await w.abort();}catch{}throw e;}
 const f=await h.getFile(),esperado=typeof dados==='string'?new TextEncoder().encode(dados):await dados.arrayBuffer();
 if(f.size!==esperado.byteLength)throw Error('Gravação não conciliada pelo tamanho.');
 const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
 if(await digest(esperado)!==await digest(await f.arrayBuffer()))throw Error('Gravação não conciliada pelo SHA-256.');
 return f;
}
async function semArquivos(dir,depth=0){
 if(depth>4)return false;
 for await(const [,h] of dir.entries()){if(h.kind==='file'||h.kind!=='directory'||!await semArquivos(h,depth+1))return false;}
 return true;
}
async function identificada(pai,nome,identidade,check){
 const esperado=JSON.stringify(identidade),marker='.iad-identidade.json';
 let d=await existente(pai,nome);check();
 if(!d)d=await pai.getDirectoryHandle(nome,{create:true});
 const m=await arquivoExistente(d,marker);check();
 if(m){let x;try{x=JSON.parse(await (await m.getFile()).text());}catch{throw Error('Identidade da pasta inválida. Escolha outra raiz ou confira a pasta.');}if(JSON.stringify(x)!==esperado)throw Error('Pasta pertence a outro contexto. Nenhum arquivo foi sobrescrito.');return d;}
 if(!await semArquivos(d))throw Error('Pasta existente contém arquivos sem vínculo IaD. Preserve-os e escolha outra pasta de dados.');
 await escrever(d,marker,esperado,check);return d;
}
export async function prepararEstrutura(root,ctx,check=()=>{}){
 check();if(root?.kind!=='directory'||root.name.toLowerCase()!==RAIZ.toLowerCase()||!ctx.tenantId||!String(ctx.empresa||'').trim())throw Error('Selecione a raiz IaD-CRM-Dados e um contexto de empresa válido.');
 if(await root.queryPermission({mode:'readwrite'})!=='granted')throw Error('Permissão de gravação não concedida.');
 const n=nomesOperacionais(ctx),empresa=await identificada(root,n.empresa,{tenant:String(ctx.tenantId)},check);
 if(!ctx.campanhaId||!ctx.segmento)return {empresa:n.empresa,caminho:n.empresa,pastas:[]};
 const seg=await identificada(empresa,n.segmento,{tenant:String(ctx.tenantId),segmento:String(ctx.segmento)},check);
 const camp=await identificada(seg,n.campanha,{tenant:String(ctx.tenantId),segmento:String(ctx.segmento),campanha:String(ctx.campanhaId)},check);
 const pastas=[];for(const etapa of PASTAS_OPERACIONAIS){check();pastas.push(await camp.getDirectoryHandle(etapa,{create:true}));}
 return {empresa:n.empresa,caminho:[n.empresa,n.segmento,n.campanha].join(' / '),pastas};
}
export async function salvarArquivoOperacional(root,ctx,etapa,nome,dados,check=()=>{}){
 if(!Number.isInteger(etapa)||etapa<1||etapa>8)throw Error('Etapa de arquivo inválida.');
 const estrutura=await prepararEstrutura(root,ctx,check),dir=estrutura.pastas[etapa-1];if(!dir)throw Error('Selecione a campanha.');
 const base=String(nome||'arquivo').split(/[\\/]/).pop(),ext=/\.[a-z0-9]{1,8}$/i.exec(base)?.[0]||'',stem=nomeSeguro(ext?base.slice(0,-ext.length):base,30);
 const carimbo=new Date().toISOString().replace(/[-:.]/g,'').slice(0,15),arquivo=stem+'-'+carimbo+'-'+crypto.randomUUID().replace(/-/g,'').slice(0,12)+ext;
 const f=await escrever(dir,arquivo,dados,check);
 return {ok:true,arquivo:f.name,caminho:estrutura.caminho+' / '+PASTAS_OPERACIONAIS[etapa-1]+' / '+f.name};
}
export function criarArquivosLocais({usuario,empresa,segmento='',campanhaId='',titulo='',valido=()=>true,log=()=>{}}){
 const ctx={tenantId:usuario.tenantId,empresa,segmento,campanhaId,titulo};
 let painel=null,mensagem='';
 const check=()=>{if(!valido())throw Error('Sessão alterada.');};
 const registrar=(evento,detalhe)=>{try{log(evento,detalhe);}catch{}};
 const mostrar=t=>{mensagem=t;if(painel)painel.textContent=t;};
 const ler=async()=>{check();return configuracao(usuario,'get');};
 const bloqueio=async fn=>{check();if(!navigator.locks)throw Error('Bloqueio seguro de arquivos indisponível.');return navigator.locks.request(LOCK,async()=>{check();return fn();});};
 async function atualizar(){
  try{const v=await ler();if(!v){mostrar('Nenhuma pasta autorizada. Downloads normais permanecem disponíveis.');return;}
   if(await v.root.queryPermission({mode:'readwrite'})!=='granted'){mostrar('Permissão da pasta não disponível. Autorize novamente para salvar no diretório.');return;}
   const r=await bloqueio(async()=>{const atual=await ler();if(!atual)throw Error('Pasta desvinculada.');return prepararEstrutura(atual.root,ctx,check);});mostrar('Pasta autorizada: '+RAIZ+' / '+r.caminho);
  }catch(e){mostrar('Pasta não preparada: '+String(e?.message||e));}
 }
 async function selecionar(){
  try{check();if(typeof globalThis.showDirectoryPicker!=='function')throw Error('Use Chrome ou Edge compatível em HTTPS.');const root=await globalThis.showDirectoryPicker({mode:'readwrite',id:'iad-crm-dados'});check();
   const r=await bloqueio(async()=>{const x=await prepararEstrutura(root,ctx,check);check();await configuracao(usuario,'set',{root});return x;});mostrar('Pasta autorizada: '+RAIZ+' / '+r.caminho);registrar('Pasta operacional autorizada',r.caminho);
  }catch(e){if(e?.name==='AbortError'){mostrar('Seleção cancelada. A configuração anterior foi preservada.');return;}mostrar('Pasta não autorizada: '+String(e?.message||e));}
 }
 async function desvincular(){try{check();await bloqueio(()=>configuracao(usuario,'delete'));mostrar('Pasta desvinculada deste gestor e empresa. Arquivos preservados.');registrar('Pasta operacional desvinculada','Arquivos preservados.');}catch(e){mostrar(String(e?.message||e));}}
 async function salvar(etapa,nome,dados){
  try{const r=await bloqueio(async()=>{const v=await ler();if(!v)return {ok:false,motivo:'sem autorização'};return salvarArquivoOperacional(v.root,ctx,etapa,nome,dados,check);});if(!r.ok)return r;mostrar('Arquivo salvo: '+RAIZ+' / '+r.caminho);registrar('Arquivo operacional salvo',r.caminho);return r;
  }catch(e){const motivo=String(e?.message||e);mostrar('Não gravado na pasta: '+motivo+'. Use o download normal.');registrar('Arquivo operacional não gravado',motivo);return {ok:false,motivo};}
 }
 function montar(root){
  const e=(tag,t)=>{const n=document.createElement(tag);n.textContent=t||'';return n;};const box=e('details');box.className='es-block';const resumo=e('summary','Pasta de arquivos da empresa');painel=e('p',mensagem);painel.setAttribute('role','status');const a=e('button','Autorizar pasta IaD-CRM-Dados'),b=e('button','Desvincular pasta');for(const n of [a,b]){n.type='button';n.className='btn ghost';}a.addEventListener('click',selecionar);b.addEventListener('click',desvincular);
  box.append(resumo,e('p','Selecione D:\\IaD-CRM-Dados no seu computador. Cada gestor autoriza o acesso da empresa atual. As oito pastas da campanha são criadas automaticamente; exportações são versionadas, sem sobrescrever. Se a gravação falhar, o download normal continua disponível.'),painel,a,b);root.append(box);queueMicrotask(()=>{if(valido())void atualizar();});
 }
 return {montar,salvar};
}
