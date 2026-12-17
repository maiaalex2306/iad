// Segurança do e-mail: escopo derivado do usuário autenticado, nunca do pedido.
export type EscopoEmail = {ok:boolean; donoId?:string; tenantId?:string; erro?:string};
type CaixaEscopo = {id:string; tenant_id:string; dono_id:string; endereco:string};
type MensagemEscopo = {tenant_id?:string; dono_id?:string; caixa?:string; estado?:string};
const uuid = (v:unknown):v is string => typeof v==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export async function autorizarEmail(base:string, chave:string, auth:string, http:typeof fetch=fetch):Promise<EscopoEmail>{
 if(!base||!chave||!/^Bearer\s+\S+$/i.test(auth)||auth.replace(/^Bearer\s+/i,'')===chave)return {ok:false,erro:'entre na sua conta antes'};
 try{
  const headers={apikey:chave,authorization:auth};
  const login=await http(base+'/auth/v1/user',{headers,signal:AbortSignal.timeout(6500)});
  if(!login.ok)return {ok:false,erro:'sessão inválida'};
  const u=await login.json();
  if(!uuid(u?.id))return {ok:false,erro:'sessão inválida'};
  const perfil=await http(base+'/rest/v1/perfis?id=eq.'+encodeURIComponent(u.id)+'&select=id,papel,ativo,tenant_id,tenants!perfis_tenant_id_fkey(ativo)&limit=1',{headers,signal:AbortSignal.timeout(6500)});
  if(!perfil.ok)return {ok:false,erro:'acesso não autorizado'};
  const rows=await perfil.json();
  const p=Array.isArray(rows)&&rows.length===1?rows[0]:null;
  if(!p||p.id!==u.id)return {ok:false,erro:'acesso não autorizado'};
  if(p.papel==='finder'&&p.ativo===false&&p.tenant_id===null){
   const r=await http(base+'/rest/v1/rpc/iad_finder_email_contexto',{method:'POST',headers:{...headers,'content-type':'application/json'},body:'{}',signal:AbortSignal.timeout(6500)});
   if(!r.ok)return {ok:false,erro:'Finder não autorizado'};
   const f=await r.json();if(f?.usuario_id!==u.id||!uuid(f.tenant_id)||!uuid(f.finder_id))return {ok:false,erro:'Finder não autorizado'};
   return {ok:true,donoId:u.id,tenantId:f.tenant_id};
  }
  if(p.ativo!==true||!['admin','gestor','usuario'].includes(p.papel))return {ok:false,erro:'acesso não autorizado'};
  if(p.papel==='admin')return {ok:true,donoId:u.id};
  if(!uuid(p.tenant_id)||p.tenants?.ativo!==true)return {ok:false,erro:'empresa não autorizada'};
  return {ok:true,donoId:u.id,tenantId:p.tenant_id};
 }catch{return {ok:false,erro:'não foi possível conferir o acesso'};}
}
export function filtroCaixas(donoId?:string,tenantId?:string):string{
 return (donoId?'&dono_id=eq.'+encodeURIComponent(donoId):'')+(tenantId?'&tenant_id=eq.'+encodeURIComponent(tenantId):'');
}
export function escopoFila(caixa:CaixaEscopo):string{
 return '&tenant_id=eq.'+encodeURIComponent(caixa.tenant_id)+'&dono_id=eq.'+encodeURIComponent(caixa.dono_id)+'&caixa=eq.'+encodeURIComponent(caixa.endereco);
}
export function mensagemDaCaixa(msg:MensagemEscopo,caixa:CaixaEscopo):boolean{
 return msg.estado==='fila'&&msg.tenant_id===caixa.tenant_id&&msg.dono_id===caixa.dono_id&&msg.caixa===caixa.endereco;
}
