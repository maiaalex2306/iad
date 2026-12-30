// Importa o handler real no runtime de teste Bun, sem rede nem credenciais reais.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const uid='11111111-1111-4111-8111-111111111111';
const profile={id:uid,papel:'usuario',ativo:true,tenant_id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',tenants:{ativo:true}};
let handler, current, calls=[],loginStatus=200,profileStatus=200,iaConfig={modo:'byok',provedor:'anthropic',modelo:'claude-sonnet-5-5',modelo_rapido:'claude-haiku-5-5',chave:'sk-ant-synthetic',tenant_id:profile.tenant_id},iaConfigStatus=200;
const env={SUPABASE_URL:'https://safe.invalid',IAD_CHAVE_PUBLICA:'sb_publishable_synthetic',IAD_CHAVE_SECRETA:'synthetic-service',IA_CHAVE_ANTHROPIC:'sk-ant-synthetic',IA_MODELO_ANTHROPIC:'claude-sonnet-5-5'};
globalThis.Deno={env:{get:k=>env[k]},serve:fn=>{handler=fn}};
globalThis.fetch=async(url,opts)=>{
 calls.push(String(url));
 if(String(url).includes('/rpc/iad_ia_resolver')){assert.equal(opts?.headers?.authorization,'Bearer synthetic-service');assert.equal(JSON.parse(opts.body).p_usuario,uid);return Response.json(iaConfig,{status:iaConfigStatus});}
 assert.equal(opts?.headers?.authorization,'Bearer synthetic-token');
 if(String(url).endsWith('/auth/v1/user'))return Response.json({id:uid},{status:loginStatus});
 if(String(url).includes('/rest/v1/perfis?')){assert.ok(String(url).includes('tenants!perfis_tenant_id_fkey(ativo)'));return Response.json(current===null?[]:[current],{status:profileStatus});}
 throw Error('Provider must not be contacted in this test');
};
const target=process.argv[2]||'nuvem/funcoes/assistente/index.ts';
const scoped=readFileSync(target,'utf8').includes('resolverIAEmpresa(');
await import(pathToFileURL(resolve(target)).href);
assert.equal(typeof handler,'function');
const req=(tenant)=>new Request('https://safe.invalid/functions/v1/assistente',{method:'POST',headers:{authorization:'Bearer synthetic-token','content-type':'application/json'},body:JSON.stringify({tipo:'diagnostico',...(tenant?{tenant_id:tenant}:{})})});
let passed=0;
for(const [p,allowed] of [[profile,true],[{...profile,papel:'gestor'},true],[{...profile,papel:'admin',tenant_id:null,tenants:null},true],[{...profile,ativo:false},false],[{...profile,papel:'finder'},false],[{...profile,tenants:{ativo:false}},false],[{...profile,tenant_id:null},false],[{...profile,id:'22222222-2222-4222-8222-222222222222'},false],[null,false]]){
 current=p;calls=[];const r=await handler(req(p?.papel==='admin'&&scoped?profile.tenant_id:undefined));assert.equal(r.status,allowed?200:401);assert.equal(calls.length,allowed&&scoped?3:2);
 const body=await r.json();if(allowed)assert.ok(body.provedores.length>0);else assert.equal(body.token,false);passed++;
}
current=profile;calls=[];profileStatus=503;assert.equal((await handler(req())).status,401);assert.equal(calls.length,2);passed++;
profileStatus=200;loginStatus=401;calls=[];assert.equal((await handler(req())).status,401);assert.equal(calls.length,1);passed++;
if(scoped){
 current=profile;loginStatus=200;profileStatus=200;calls=[];
 iaConfig={modo:'byok',provedor:'anthropic',modelo:'claude-tenant-model',modelo_rapido:'claude-fast',chave:'sk-ant-tenant-secret'};
 let r=await handler(req());assert.equal(r.status,200);let data=await r.json();assert.equal(data.provedores.length,1);assert.equal(data.provedores[0].modelo,'claude-tenant-model');assert.ok(!JSON.stringify(data).includes('sk-ant-tenant-secret'));passed++;
 current={...profile,papel:'admin',tenant_id:null,tenants:null};calls=[];assert.equal((await handler(req())).status,403);assert.equal(calls.length,2);passed++;
 current=profile;calls=[];assert.equal((await handler(req('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'))).status,403);assert.equal(calls.length,2);passed++;
 iaConfig={modo:'desativado'};assert.equal((await handler(req())).status,403);passed++;
 iaConfigStatus=503;assert.equal((await handler(req())).status,503);passed++;
}
console.log('IA_AUTH_SCOPE_PASS '+JSON.stringify({checks:passed,providerCalls:0,validRoleRequests:2}));
