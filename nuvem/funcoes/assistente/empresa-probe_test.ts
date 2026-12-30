import assert from 'node:assert/strict';
import {testarEmpresa} from './empresa-probe.ts';
const actor='11111111-1111-4111-8111-111111111111',tenant='22222222-2222-4222-8222-222222222222',id='33333333-3333-4333-8333-333333333333';
Deno.test('BYOK probe confirms reported usage and never returns key',async()=>{
 for(const provedor of ['anthropic','openai','groq']){
  let calls=0;let recorded:Record<string,unknown>={};
  const http=(async(input:RequestInfo|URL,init?:RequestInit)=>{
   const url=String(input),body=JSON.parse(String(init?.body));calls++;
   if(url.endsWith('iad_ia_teste_iniciar'))return Response.json({estado:'ok',id,provedor,modelo:'tenant-model',chave:'tenant-secret'});
   if(url.endsWith('iad_ia_teste_finalizar')){recorded=body;return Response.json({estado:'ok'});}
   assert.ok(url.startsWith('https://api.'));const h=new Headers(init?.headers);assert.equal(provedor==='anthropic'?h.get('x-api-key'):h.get('authorization'),provedor==='anthropic'?'tenant-secret':'Bearer tenant-secret');assert.equal(body.model,'tenant-model');assert.equal(body.messages[0].content,'Responda somente OK.');
   return Response.json(provedor==='anthropic'?{content:[{text:'OK'}],usage:{input_tokens:8,output_tokens:2}}:{choices:[{message:{content:'OK'}}],usage:{prompt_tokens:8,completion_tokens:2}});
  }) as typeof fetch;
  const r=await testarEmpresa({base:'https://db.invalid',service:'service-fixture',actor,tenant,rapido:true,permitirOpus:false,modeloSemOpus:'sonnet',http});assert.equal(r.status,200);assert.equal(r.body.estado,'ok');assert.equal(r.body.input_tokens,8);assert.equal(r.body.output_tokens,2);assert.equal(recorded.p_input,8);assert.equal(calls,3);assert.ok(!JSON.stringify(r).includes('tenant-secret'));
 }
});
Deno.test('unavailable or forbidden scope makes no paid request',async()=>{let calls=0;const http=(async()=>{calls++;return Response.json({estado:'inacessivel'});}) as typeof fetch;const r=await testarEmpresa({base:'https://db.invalid',service:'fixture',actor,tenant,rapido:true,permitirOpus:false,modeloSemOpus:'sonnet',http});assert.equal(r.status,403);assert.equal(calls,1);});
Deno.test('missing provider usage never passes',async()=>{const http=(async(input:RequestInfo|URL)=>{const url=String(input);if(url.endsWith('iad_ia_teste_iniciar'))return Response.json({estado:'ok',id,provedor:'anthropic',modelo:'fixture',chave:'secret'});if(url.endsWith('iad_ia_teste_finalizar'))return Response.json({estado:'ok'});return Response.json({content:[{text:'OK'}]});}) as typeof fetch;const r=await testarEmpresa({base:'https://db.invalid',service:'fixture',actor,tenant,rapido:true,permitirOpus:false,modeloSemOpus:'sonnet',http});assert.equal(r.body.estado,'sem_medicao');});
