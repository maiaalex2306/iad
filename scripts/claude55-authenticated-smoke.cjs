#!/usr/bin/env node
'use strict';
/* IaD CRM — authenticated staging smoke. No real leads, no credentials printed.
   Usage:
   IAD_STAGING_ACCESS_TOKEN=<token> node scripts/claude55-authenticated-smoke.cjs
   Requires an existing *staging* end-user access token, never service_role.
*/
const { performance } = require('node:perf_hooks');
const endpoint='https://bvlfzeblpewlqhssprpv.supabase.co/functions/v1/assistente';
const token=process.env.IAD_STAGING_ACCESS_TOKEN || '';
const timeoutMs=20000;
const tests=[
 {name:'haiku_intencao',type:'intencao',prompt:'Qual é o próximo passo da empresa Alfa Sintética?',
  contexto:{opcoes:'proximo_passo: qual o próximo passo; resumo: resumo da oportunidade'},
  expectedModel:'claude-haiku-5-5',
  assert:(body)=>body?.campos?.intencao==='proximo_passo'||body?.intencao==='proximo_passo'},
 {name:'sonnet_contato',type:'contato',
  prompt:'A pessoa fictícia Mariana Teste ocupa o cargo de Diretora Industrial na Alfa Sintética.',
  contexto:{},
  expectedModel:'claude-sonnet-5-5',
  assert:(body)=>Boolean(body && typeof body==='object' && body.campos && typeof body.campos==='object')}
];
async function main(){
 if(!token || token.startsWith('sb_secret_') || token.startsWith('sb_publishable_') || token.startsWith('eyJ')===false){
  console.error('BLOCKED: set IAD_STAGING_ACCESS_TOKEN to a valid staging end-user JWT. Never use service_role.');
  process.exitCode=2;return;
 }
 const results=[];
 for(const tc of tests){
  const ctrl=new AbortController();
  const timer=setTimeout(()=>ctrl.abort(),timeoutMs);
  const start=performance.now();let status=null,passed=false,provider=null,model=null,err=null;
  try {
   const response=await fetch(endpoint,{method:'POST',signal:ctrl.signal,
     headers:{authorization:'Bearer '+token,'content-type':'application/json'},
     body:JSON.stringify({tipo:tc.type,texto:tc.prompt,contexto:tc.contexto,semBusca:true})});
   status=response.status;
   const body=await response.json().catch(()=>null);
   provider=typeof body?.provedor==='string'?body.provedor:null;
   model=typeof body?.modelo==='string'?body.modelo:null;
   passed=response.ok && provider==='Anthropic' && model===tc.expectedModel && tc.assert(body);
   if(!passed) err='HTTP/model/response contract failed';
  }catch(e){err=e?.name==='AbortError'?'timeout':'transport_error'}
  finally{clearTimeout(timer)}
  results.push({test:tc.name,http_status:status,provider,model,latency_ms:Math.round(performance.now()-start),pass:passed,error:err});
 }
 const success=results.every(r=>r.pass);
 console.log(JSON.stringify({environment:'homologation',date:new Date().toISOString(),success,
    note:'Provider, latency and response schema only; token usage and billing need server-side instrumentation.',results},null,2));
 if(!success) process.exitCode=1;
}
main().catch(()=>{console.error('BLOCKED: unexpected smoke harness failure');process.exitCode=1});
