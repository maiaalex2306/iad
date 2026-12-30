// Supabase descartável, sem credenciais externas e sem envio SMTP.
import assert from 'node:assert/strict';
import {autorizarEmail} from './escopo.ts';
const base=Deno.env.get('API_URL')||'',anon=Deno.env.get('ANON_KEY')||'',service=Deno.env.get('SERVICE_ROLE_KEY')||'';
assert.match(base,/^http:\/\/(127\.0\.0\.1|localhost):54321$/);assert.ok(anon&&service);
async function call(path:string,method:string,key:string,body?:unknown){
 const r=await fetch(base+path,{method,headers:{apikey:key,authorization:'Bearer '+key,'content-type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body)});
 assert.ok(r.ok,method+' '+path.split('?')[0]+' HTTP '+r.status);return await r.json().catch(()=>null);
}
const tenants=await call('/rest/v1/tenants','POST',service,[{nome:'Email fixture A',ativo:true},{nome:'Email fixture B',ativo:true}]);
const a=tenants[0].id,b=tenants[1].id;
async function create(tenant:string,papel:string){
 const email=crypto.randomUUID()+'@example.test',password=crypto.randomUUID()+'Aa!1';
 await call('/rest/v1/convites','POST',service,{email,tenant_id:tenant,papel});
 const u=await call('/auth/v1/admin/users','POST',service,{email,password,email_confirm:true});
 const s=await call('/auth/v1/token?grant_type=password','POST',anon,{email,password});
 return {id:u.id,auth:'Bearer '+s.access_token};
}
const u=await create(a,'usuario'),m=await create(b,'gestor'),ad=await create(a,'admin');
const start=performance.now();
assert.deepEqual(await autorizarEmail(base,anon,u.auth),{ok:true,donoId:u.id,tenantId:a});
assert.deepEqual(await autorizarEmail(base,anon,m.auth),{ok:true,donoId:m.id,tenantId:b});
assert.deepEqual(await autorizarEmail(base,anon,ad.auth),{ok:true,donoId:ad.id});
await call('/rest/v1/perfis?id=eq.'+u.id,'PATCH',service,{ativo:false});
assert.equal((await autorizarEmail(base,anon,u.auth)).ok,false);
await call('/rest/v1/tenants?id=eq.'+b,'PATCH',service,{ativo:false});
assert.equal((await autorizarEmail(base,anon,m.auth)).ok,false);
assert.equal((await autorizarEmail(base,anon,'Bearer invalid')).ok,false);
console.log('EMAIL_REAL_AUTH_PASS '+JSON.stringify({profiles:3,tenants:2,checks:6,elapsedMs:Math.round(performance.now()-start),externalEmail:false}));
