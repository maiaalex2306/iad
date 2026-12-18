// Scoped bridge gateway: persist before receipt; acknowledge only after proof in the database.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'};
const out=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json'}});
async function limitedJson(r,max){
 if(!r.body)throw Error('empty');
 const reader=r.body.getReader();let size=0;const dec=new TextDecoder();let text='';
 try{while(true){const v=await reader.read();if(v.done)break;size+=v.value.byteLength;if(size>max)throw Error('limit');text+=dec.decode(v.value,{stream:true});}return JSON.parse(text+dec.decode());}finally{await reader.cancel().catch(()=>{});}
}
// Production's canonical bridge is the same fixed origin used by the webhook issuer.
export function resolverConfigLH(get){
 const base=get('SUPABASE_URL')||'';
 const explicit=get('IAD_LH_BRIDGE_ORIGIN')||'';
 const origin=explicit||(base.replace(/\/+$/,'')==='https://drhonmdffhnwamwzynrs.supabase.co'?'https://gentle-forest-155e.maia-alex-2306.workers.dev':'');
 return {base,pub:get('IAD_CHAVE_PUBLICA')||get('SUPABASE_ANON_KEY')||'',service:get('IAD_CHAVE_SECRETA')||get('SUPABASE_SECRET_KEY')||get('SUPABASE_SERVICE_ROLE_KEY')||'',origin};
}
export function createHandler({base,pub,service,origin,request=fetch}){
 let bridge;
 try{const u=new URL(origin);if(u.protocol!=='https:'||u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash||!u.hostname.endsWith('.workers.dev'))throw Error('origin');bridge=u.origin;}catch{}
 return async req=>{
  if(req.method==='OPTIONS')return new Response(null,{headers:cors});
  if(req.method!=='POST')return out({erro:'Método não permitido.'},405);
  if(!base||!pub||!service||!bridge)return out({erro:'Ponte LH não configurada no servidor.'},503);
  const auth=req.headers.get('authorization')||'';
  if(!/^Bearer [^\s]+$/.test(auth))return out({erro:'Sessão necessária.'},401);
  let body;try{body=await limitedJson(req,32768);}catch{return out({erro:'Pedido inválido.'},400);}
  if(!body||typeof body!=='object'||Array.isArray(body)||!uuid.test(body.conexao||''))return out({erro:'Conexão inválida.'},400);
  const ack=body.acao==='baixar';
  if(ack?Object.keys(body).some(k=>!['conexao','acao','ids'].includes(k)):Object.keys(body).some(k=>k!=='conexao'))return out({erro:'Pedido inválido.'},400);
  if(ack&&(!Array.isArray(body.ids)||body.ids.length<1||body.ids.length>500||body.ids.some(id=>typeof id!=='string'||!/^[A-Za-z0-9-]{1,128}$/.test(id))))return out({erro:'Entregas inválidas.'},400);
  const ids=ack?[...new Set(body.ids)]:[];
  try{
   const ur=await request(base+'/auth/v1/user',{headers:{apikey:pub,authorization:auth},redirect:'error',signal:AbortSignal.timeout(6000)});
   if(!ur.ok)return out({erro:'Sessão não confirmada.'},401);
   const user=await ur.json();if(!uuid.test(user.id||''))return out({erro:'Sessão não confirmada.'},401);
   const rpcHeaders={apikey:service,authorization:'Bearer '+service,'content-type':'application/json'};
   const params={p_usuario:user.id,p_conexao:body.conexao,...(ack?{p_ids:ids}:{})};
   const sr=await request(base+'/rest/v1/rpc/'+(ack?'iad_lh_baixa_resolver':'iad_lh_conexao_resolver'),{method:'POST',headers:rpcHeaders,body:JSON.stringify(params),redirect:'error',signal:AbortSignal.timeout(6000)});
   if(!sr.ok)return out({erro:'Autorização da conexão indisponível.'},503);
   const scope=await sr.json();
   if(!scope||scope.conexao!==body.conexao||!uuid.test(scope.tenant||'')||!scope.chave||!['empresa','usuario','finder'].includes(scope.escopo))return out({erro:'Conexão não autorizada ou inativa.'},403);
   const url=new URL(bridge+'/');url.searchParams.set('e',scope.tenant);url.searchParams.set('c',scope.conexao);
   if(ack){
    const r=await request(url.href,{method:'POST',headers:{'x-token':scope.chave,'content-type':'application/json'},body:JSON.stringify({marcar:ids}),redirect:'error',signal:AbortSignal.timeout(15000)});
    if(!r.ok)return out({erro:'Baixa não confirmada; recibo preservado para nova tentativa.'},502);
    const result=await limitedJson(r,32768);
    if(result?.ok!==true||result.removidos!==ids.length)return out({erro:'Baixa não confirmada.'},502);
    const cr=await request(base+'/rest/v1/rpc/iad_lh_baixa_confirmar',{method:'POST',headers:rpcHeaders,body:JSON.stringify(params),redirect:'error',signal:AbortSignal.timeout(6000)});
    if(!cr.ok)return out({erro:'Baixa pendente de confirmação; recibo preservado.'},503);
    const confirm=await cr.json();
    if(confirm?.estado!=='ok'||confirm.confirmados!==ids.length)return out({erro:'Baixa pendente de confirmação.'},503);
    return out({estado:'ok',confirmados:ids.length});
   }
   const r=await request(url.href,{method:'GET',headers:{'x-token':scope.chave},redirect:'error',signal:AbortSignal.timeout(15000)});
   if(!r.ok)return out({erro:'Ponte recusou a leitura. Confira as credenciais e a publicação do Worker.'},502);
   const data=await limitedJson(r,8*1024*1024);
   if(!Array.isArray(data?.itens)||data.itens.length>500)return out({erro:'Resposta inválida da ponte.'},502);
   // Empty polling has no durable payload to register; scope was already verified.
   if(data.itens.length===0)return out({itens:[],escopo:scope.escopo,conexao:scope.conexao,recebimento:{estado:'ok',novos:0,confirmados:0}});
   const saved=await request(base+'/rest/v1/rpc/iad_lh_registrar_entradas',{method:'POST',headers:{apikey:service,authorization:'Bearer '+service,'content-type':'application/json'},body:JSON.stringify({p_usuario:user.id,p_conexao:scope.conexao,p_itens:data.itens}),redirect:'error',signal:AbortSignal.timeout(12000)});
   if(!saved.ok)return out({erro:'Recebimento não confirmado; entregas preservadas na ponte.'},503);
   const receipt=await saved.json();
   if(receipt?.estado!=='ok'||receipt.confirmados!==new Set(data.itens.map(x=>x.id)).size)return out({erro:'Recebimento não confirmado; entregas preservadas na ponte.'},503);
   return out({itens:data.itens,escopo:scope.escopo,conexao:scope.conexao,recebimento:receipt});
  }catch{return out({erro:'Não foi possível consultar a ponte LH.'},502);}
 };
}
