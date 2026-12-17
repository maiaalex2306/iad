import assert from 'node:assert/strict';
import {payload,signed,secret} from './fixture.ts';
const base=Deno.env.get('API_URL')||'',service=Deno.env.get('SERVICE_ROLE_KEY')||'',anon=Deno.env.get('ANON_KEY')||'';
assert.match(base,/^http:\/\/(127\.0\.0\.1|localhost):54321$/);assert.ok(service&&anon);
Deno.env.set('SUPABASE_URL',base);Deno.env.set('IAD_CHAVE_SECRETA',service);Deno.env.set('WA_SEGREDO_APP',secret);
const {handle}=await import('./handler.ts');
async function rest(path:string,method='GET',body?:unknown,key=service){
 const r=await fetch(base+path,{method,headers:{apikey:key,authorization:'Bearer '+key,'content-type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body)});
 return r;
}
const tenants=await (await rest('/rest/v1/tenants','POST',[{nome:'WA API synthetic A',ativo:true},{nome:'WA API synthetic B',ativo:true}])).json();
assert.equal(tenants.length,2);const a=tenants[0].id,b=tenants[1].id;
assert.ok((await rest('/rest/v1/whatsapp_numeros','POST',[{phone_number_id:'12345678',waba_id:'98765432',tenant_id:a},{phone_number_id:'22222222',waba_id:'33333333',tenant_id:b}])).ok);
const start=performance.now();assert.equal((await handle(await signed(payload(500)))).status,200);
assert.equal((await handle(await signed(payload(500)))).status,200);
const result=await (await rest('/rest/v1/mensagens_whatsapp?select=id,tenant_id&phone_number_id=eq.12345678&limit=1000')).json();
assert.equal(result.length,500);assert.ok(result.every((r:{tenant_id:string})=>r.tenant_id===a));
const unknown=payload(1,'99999999','98765432');unknown.entry[0].changes[0].value.messages[0].id='unmatched';
assert.equal((await handle(await signed(unknown))).status,200);
const rows=await (await rest('/rest/v1/mensagens_whatsapp?select=id&id=eq.unmatched')).json();assert.equal(rows.length,0);
const forbidden=await rest('/rest/v1/rpc/iad_whatsapp_receber','POST',{p_linhas:[]},anon);assert.ok(!forbidden.ok);
console.log('WA_REAL_RPC_PASS '+JSON.stringify({rows:result.length,tenantIsolation:true,replayNoDuplicates:true,unmatchedNotExposed:true,anonDenied:true,elapsedMs:Math.round(performance.now()-start)}));
