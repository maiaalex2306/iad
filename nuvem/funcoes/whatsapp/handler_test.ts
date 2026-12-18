import assert from 'node:assert/strict';
import {payload,signed,secret} from './fixture.ts';
Deno.env.set('SUPABASE_URL','https://test.invalid');Deno.env.set('IAD_CHAVE_SECRETA','synthetic-key');Deno.env.set('WA_SEGREDO_APP',secret);Deno.env.set('WA_TOKEN_VERIFICACAO','fixture-token');Deno.env.set('WA_TENANT_PADRAO','forbidden-fallback');
const {handle}=await import('./handler.ts');
const original=globalThis.fetch;
type Row=Record<string,unknown>;
async function run(data:unknown,mode='ok',good=true){
 const batches:Row[][]=[];
 globalThis.fetch=(async(input:RequestInfo|URL,init?:RequestInit)=>{
  assert.equal(String(input),'https://test.invalid/rest/v1/rpc/iad_whatsapp_receber');
  const rows=JSON.parse(String(init?.body)).p_linhas as Row[];batches.push(rows);
  if(mode==='fail')return new Response(null,{status:500});
  if(mode==='network')throw Error('network unavailable');
  return Response.json({recebidas:mode==='bad'?0:rows.length,roteadas:0,retidas:rows.length});
 }) as typeof fetch;
 try{return {response:await handle(await signed(data,good)),batches};}finally{globalThis.fetch=original;}
}
Deno.test('challenge unchanged and invalid signature makes no request',async()=>{
 assert.equal(await (await handle(new Request('https://example.test/?hub.mode=subscribe&hub.verify_token=fixture-token&hub.challenge=123'))).text(),'123');
 assert.equal((await handle(new Request('https://example.test/?hub.mode=subscribe&hub.verify_token=wrong'))).status,403);
 const a=await run(payload(), 'ok',false);assert.equal(a.response.status,401);assert.equal(a.batches.length,0);
});
Deno.test('signed entry carries WABA and phone but never a guessed tenant',async()=>{
 const a=await run(payload());assert.equal(a.response.status,200);assert.equal(a.batches.length,1);
 const row=a.batches[0][0];assert.equal(row.waba_id,'98765432');assert.equal(row.phone_number_id,'12345678');assert.equal(row.tenant_id,undefined);assert.equal(row.texto,'synthetic');
});
Deno.test('1,001 messages are batched 500/500/1 with no individual routing query',async()=>{
 const a=await run(payload(1001));assert.equal(a.response.status,200);assert.deepEqual(a.batches.map(x=>x.length),[500,500,1]);
});
Deno.test('HTTP failure, network failure and invalid receipt return 503',async()=>{
 for(const mode of ['fail','network','bad']){const a=await run(payload(),mode);assert.equal(a.response.status,503);}
});
Deno.test('echoes and history remain supported and status-only events need no write',async()=>{
 const p=payload();const c=p.entry[0].changes[0];
 const changes=[{...c,field:'smb_message_echoes',value:{...c.value,message_echoes:[{id:'echo',from:'5511000000000',to:'5511999999999',type:'text',text:{body:'echo'}}]}},{...c,field:'history',value:{...c.value,history:[{threads:[{messages:[{id:'hist',from:'5511999999999',type:'text',text:{body:'history'}}]}]}]}}];
 const a=await run({...p,entry:[{...p.entry[0],changes}]});assert.equal(a.response.status,200);assert.deepEqual(a.batches[0].map(x=>x.origem),['celular','historico']);assert.deepEqual(a.batches[0].map(x=>x.direcao),['saida','entrada']);
 const b=await run({entry:[{id:'x',changes:[{field:'messages',value:{statuses:[{id:'status'}]}}]}]});assert.equal(b.response.status,200);assert.equal(b.batches.length,0);
});
Deno.test('messages with missing number do not get a success acknowledgement',async()=>{
 const a=await run(payload(1,''));assert.equal(a.response.status,422);assert.equal(a.batches.length,0);
});
