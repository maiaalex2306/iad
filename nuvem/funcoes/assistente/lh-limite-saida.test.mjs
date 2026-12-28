import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.Deno={env:{get:()=>undefined},serve:()=>{}};
const {chamarIA}=await import('./index.ts');
const prov={id:'anthropic',nome:'Anthropic',chave:'sk-ant-tenant-synthetic',modelo:'claude-sonnet-5-5',modeloRapido:'claude-haiku-5-5'};
const valido=JSON.stringify({itens:[{n:1,segmento:'Automotivo'}]});
const ok=(texto=valido,stop_reason='end_turn')=>({content:[{type:'text',text:texto}],stop_reason});
function preparar(t,respostas,recuperar=true){
 const calls=[]; const original=globalThis.fetch;
 t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=async(url,opt)=>{
  assert.equal(url,'https://api.anthropic.com/v1/messages');
  const body=JSON.parse(opt.body); calls.push({body,key:opt.headers['x-api-key']});
  assert.equal(opt.headers['x-api-key'],prov.chave);
  assert.ok(respostas.length,'chamada extra não autorizada');
  const resposta=respostas.shift();
  return Response.json(resposta.body||resposta,{status:resposta.status||200});
 };
 const marca={fila:[prov],recuperarLimiteSaida:recuperar};
 return {calls,marca,pedir:()=>chamarIA('Sistema','Material de teste',3000,true,marca)};
}
test('Haiku válido: uma chamada, sem escalonamento',async t=>{
 const h=preparar(t,[ok()]);assert.equal(await h.pedir(),valido);
 assert.equal(h.calls.length,1);assert.equal(h.marca.modelo,prov.modeloRapido);
});
test('max_tokens vazio: recupera com Sonnet e a mesma chave, uma vez',async t=>{
 const h=preparar(t,[ok('','max_tokens'),ok()]);
 assert.equal(await h.pedir(),valido);assert.equal(h.calls.length,2);
 assert.deepEqual(h.calls.map(x=>x.body.model),[prov.modeloRapido,prov.modelo]);
 assert.deepEqual(h.calls.map(x=>x.body.max_tokens),[3000,6000]);
 assert.equal(h.calls[0].body.messages[0].content,h.calls[1].body.messages[0].content);
 assert.equal(h.marca.modelo,prov.modelo);assert.equal(h.marca.recuperouLimiteSaida,true);
});
test('max_tokens com JSON incompleto não é tratado como classificação válida',async t=>{
 const h=preparar(t,[ok('{"itens":[','max_tokens'),ok()]);
 assert.equal(await h.pedir(),valido);assert.equal(h.calls.length,2);
});
test('limite persistente encerra após duas chamadas',async t=>{
 const h=preparar(t,[ok('','max_tokens'),ok('','max_tokens')]);
 await assert.rejects(h.pedir(),/esgotou o espaço/);assert.equal(h.calls.length,2);
});
test('recusa HTTP não provoca retry de limite de saída',async t=>{
 const h=preparar(t,[{status:429,body:{error:{message:'rate limit'}}}]);
 await assert.rejects(h.pedir());assert.equal(h.calls.length,1);
});
test('escopo desativado não altera comportamento antigo',async t=>{
 const h=preparar(t,[ok('','max_tokens')],false);
 await assert.rejects(h.pedir(),/esgotou o espaço/);assert.equal(h.calls.length,1);
});
test('texto vazio com stop_reason diferente não escala',async t=>{
 const h=preparar(t,[ok('','end_turn')]);await assert.rejects(h.pedir(),/sem conteúdo/);assert.equal(h.calls.length,1);
});


test('cache opt-in preserva integralmente contexto, modelo, credencial e formato',async t=>{
 const h=preparar(t,[{...ok(),usage:{input_tokens:100,output_tokens:20,cache_creation_input_tokens:0,cache_read_input_tokens:3500}}],false);
 const fixo='{"politica":{"id":"tenant-qa-briefing","criterios":{"I":"Indústrias"}}';
 const input=fixo+',"leads":[{"id":"1","refs":[]}]}';
 h.marca.cachePrefixo=fixo.length;h.marca.uso=[];
 assert.equal(await chamarIA('Sistema',input,3000,false,h.marca),valido);
 const b=h.calls[0].body;assert.equal(b.model,prov.modelo);assert.equal(h.calls[0].key,prov.chave);
 assert.deepEqual(b.messages[0].content,[{type:'text',text:fixo,cache_control:{type:'ephemeral'}},{type:'text',text:input.slice(fixo.length)}]);
 assert.equal(b.messages[0].content.map(x=>x.text).join(''),input);
 assert.equal(h.marca.uso[0].cache_leitura,3500);
 assert.equal(h.calls.length,1);
});
test('cache recusado explicitamente: fallback sem cache; demais erros não repetem',async t=>{
 const h=preparar(t,[{status:400,body:{error:{message:'cache_control unsupported'}}},ok()],false);
 h.marca.cachePrefixo=8;
 assert.equal(await h.pedir(),valido);assert.equal(h.calls.length,2);
 assert.ok(Array.isArray(h.calls[0].body.messages[0].content));
 assert.equal(h.calls[1].body.messages[0].content,'Material de teste');
});
test('cache não contorna limite do provedor',async t=>{
 const h=preparar(t,[{status:429,body:{error:{message:'rate limit'}}}],false);
 h.marca.cachePrefixo=8;
 await assert.rejects(h.pedir());assert.equal(h.calls.length,1);
});
