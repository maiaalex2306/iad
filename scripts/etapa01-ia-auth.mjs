// Importa o handler real no runtime de teste Bun, sem rede nem credenciais reais.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const uid='11111111-1111-4111-8111-111111111111';
const profile={id:uid,papel:'usuario',ativo:true,tenant_id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',tenants:{ativo:true}};
let handler, current, calls=[],loginStatus=200,profileStatus=200;
const env={SUPABASE_URL:'https://safe.invalid',IAD_CHAVE_PUBLICA:'sb_publishable_synthetic',IA_CHAVE_ANTHROPIC:'sk-ant-synthetic',IA_MODELO_ANTHROPIC:'claude-sonnet-5-5'};
globalThis.Deno={env:{get:k=>env[k]},serve:fn=>{handler=fn}};
globalThis.fetch=async(url,opts)=>{
 calls.push(String(url));assert.equal(opts?.headers?.authorization,'Bearer synthetic-token');
 if(String(url).endsWith('/auth/v1/user'))return Response.json({id:uid},{status:loginStatus});
 if(String(url).includes('/rest/v1/perfis?')){assert.ok(String(url).includes('tenants!perfis_tenant_id_fkey(ativo)'));return Response.json(current===null?[]:[current],{status:profileStatus});}
 throw Error('Provider must not be contacted in this test');
};
const target=process.argv[2]||'nuvem/funcoes/assistente/index.ts';
await import(pathToFileURL(resolve(target)).href);
assert.equal(typeof handler,'function');
const req=()=>new Request('https://safe.invalid/functions/v1/assistente',{method:'POST',headers:{authorization:'Bearer synthetic-token','content-type':'application/json'},body:JSON.stringify({tipo:'diagnostico'})});
let passed=0;
for(const [p,allowed] of [[profile,true],[{...profile,papel:'gestor'},true],[{...profile,papel:'admin',tenant_id:null,tenants:null},true],[{...profile,ativo:false},false],[{...profile,papel:'finder'},false],[{...profile,tenants:{ativo:false}},false],[{...profile,tenant_id:null},false],[{...profile,id:'22222222-2222-4222-8222-222222222222'},false],[null,false]]){
 current=p;calls=[];const r=await handler(req());assert.equal(r.status,allowed?200:401);assert.equal(calls.length,2);
 const body=await r.json();if(allowed)assert.ok(body.provedores.length>0);else assert.equal(body.token,false);passed++;
}
current=profile;calls=[];profileStatus=503;assert.equal((await handler(req())).status,401);assert.equal(calls.length,2);passed++;
profileStatus=200;loginStatus=401;calls=[];assert.equal((await handler(req())).status,401);assert.equal(calls.length,1);passed++;
console.log('IA_AUTH_SCOPE_PASS '+JSON.stringify({checks:passed,providerCalls:0,validRoleRequests:2}));
