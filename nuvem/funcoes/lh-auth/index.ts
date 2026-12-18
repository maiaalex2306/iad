// Verificação de credenciais da ponte; nenhuma chave ou lead é retornado.
Deno.serve(async(req:Request)=>{
 const out=(status:number)=>new Response(JSON.stringify({ok:status===200}),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
 if(req.method!=='POST')return out(405);
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 try{
  const reader=req.body?.getReader();if(!reader)return out(400);let size=0,s='';const dec=new TextDecoder();
  try{while(true){const v=await reader.read();if(v.done)break;size+=v.value.byteLength;if(size>2048)return out(400);s+=dec.decode(v.value,{stream:true});}s+=dec.decode();}finally{await reader.cancel().catch(()=>{});}
  const b=JSON.parse(s);if(!b||!uuid.test(b.tenant)||!uuid.test(b.conexao)||!['escrita','leitura'].includes(b.tipo)||typeof b.chave!=='string'||!(b.tipo==='escrita'?/^iad1_w_[a-f0-9]{64}$/:/^iad1_r_[a-f0-9]{64}$/).test(b.chave))return out(401);
  const base=Deno.env.get('SUPABASE_URL'),service=Deno.env.get('IAD_CHAVE_SECRETA')||Deno.env.get('SUPABASE_SECRET_KEY')||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if(!base||!service)return out(503);
  const r=await fetch(base+'/rest/v1/rpc/iad_lh_autorizar_ponte',{method:'POST',headers:{apikey:service,authorization:'Bearer '+service,'content-type':'application/json'},body:JSON.stringify({p_tenant:b.tenant,p_conexao:b.conexao,p_tipo:b.tipo,p_chave:b.chave}),redirect:'error',signal:AbortSignal.timeout(6000)});
  if(!r.ok)return out(503);return out(await r.json()===true?200:401);
 }catch{return out(503);}
});
