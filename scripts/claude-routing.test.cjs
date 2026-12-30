'use strict';
/* Sem chamadas externas, sem segredos e sem tocar banco:
   contrato de roteamento Claude do assistente do IaD CRM. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'../nuvem/funcoes/assistente/index.ts'),'utf8');
test('Claude Sonnet 5.5 é padrão profundo e Haiku 5.5 é padrão rápido',()=>{
 const a=/anthropic:\s*\{([\s\S]*?)\n\s*\},?\s*\n\s*groq:/.exec(code);
 assert.ok(a,'Catálogo Anthropic preservado');
 assert.match(a[1],/modelo:\s*'claude-sonnet-5-5'/);
 assert.match(a[1],/rapido:\s*'claude-haiku-5-5'/);
 assert.match(a[1],/base:\s*'https:\/\/api\.anthropic\.com\/v1'/);
});
test('Anthropic precede provedores de contingência apenas se não houver IA_ORDEM',()=>{
 assert.match(code,/const ordem = pedida\.length \? pedida : \['anthropic', 'openai', 'groq'\]/);
 assert.match(code,/const pedida = segredo\('IA_ORDEM'\)/);
 assert.match(code,/if \(!chave\) return;/,'sem chave, não força Anthropic nem perde fallback');
 assert.match(code,/const velhoId = \(segredo\('IA_PROVEDOR'\)/,'modo legado preservado');
});
test('Haiku é usado para lote LH; análises profundas continuam usando modelo principal',()=>{
 assert.match(code,/const usaRapido = tipo === 'segmentos' \|\| tipo === 'pessoas'/);
 assert.match(code,/tipo === 'intencao' \|\| tipo === 'linkedin_comment_draft'/);
 assert.match(code,/\(tipo === 'plano' && !!ctx\.etapaNova\)/);
 assert.match(code,/chamarIA\(promptDe\(tipo, ctx\), entrada, tetoDeSaida\(tipo, quantosLeads\), primeiroRapido, quem\)/);
});
test('chaves ficam no Edge Function e o frontend nunca recebe segredo',()=>{
 assert.match(code,/Deno\.env\.get\(nome\)/);
 assert.match(code,/segredo\('IA_CHAVE_' \+ sufixo\)/);
 assert.doesNotMatch(code,/console\.log\(prov\.chave\)/);
 assert.match(code,/function responderIA|const responderIA/);
});

test('secret legado de Opus nao substitui Sonnet 5.5 sem opt-in explicito',()=>{
 const m=/export function resolverModeloPrincipal\(id: string, configurado: string, permitirOpus: boolean\): string \{([\s\S]*?)\n\}/.exec(code);
 assert.ok(m,'resolver de modelos deve ser puro e testavel');
 const resolver=new Function('CATALOGO','id','configurado','permitirOpus',m[1]);
 const catalogo={anthropic:{modelo:'claude-sonnet-5-5'},openai:{modelo:'gpt-5'},groq:{modelo:'openai/gpt-oss-120b'}};
 const f=(id,configurado,optin=false)=>resolver(catalogo,id,configurado,optin);
 assert.equal(f('anthropic','claude-opus-5'),'claude-sonnet-5-5');
 assert.equal(f('anthropic','claude-opus-5',true),'claude-opus-5');
 assert.equal(f('anthropic','claude-sonnet-5-5'),'claude-sonnet-5-5');
 assert.equal(f('anthropic',''),'claude-sonnet-5-5');
 assert.equal(f('openai','gpt-5.2'),'gpt-5.2');
 assert.match(code,/modelo: resolverModeloPrincipal\(id, segredo\('IA_MODELO_' \+ sufixo\), segredo\('IA_PERMITIR_OPUS'\) === 'true'\)/);
 assert.match(code,/modelo: resolverModeloPrincipal\(velhoId, segredo\('IA_MODELO'\), segredo\('IA_PERMITIR_OPUS'\) === 'true'\)/);
});
