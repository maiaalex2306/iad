'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('src/nuvem.js','utf8'),app=fs.readFileSync('src/app.js','utf8'),views=fs.readFileSync('src/views.js','utf8');
const api=src.slice(src.indexOf('  function gestaoRPC('),src.indexOf('  function empresasDaNuvem('));
test('one scoped RPC per portfolio request, CAS owner and independent origin',async()=>{
 const calls=[],ctx={URLSearchParams,chamar:(url,opt)=>{calls.push({url,opt});return Promise.resolve({estado:'ok'});}};vm.runInNewContext(api,ctx);
 await ctx.carteiraGestao('tenant','finder','f',null,100,'busca');
 await ctx.atribuirFinder('tenant','op','f','prior');
 await ctx.distribuirOportunidade('tenant','op',5,'seller');
 assert.equal(calls[0].url,'/rest/v1/rpc/iad_carteira_gestao');assert.equal(calls[0].opt.corpo.p_offset,100);
 assert.equal(calls[1].opt.corpo.p_anterior,'prior');assert.equal(calls[1].opt.corpo.p_finder,'f');
 assert.equal(calls[2].opt.corpo.p_revisao,5);assert.equal(calls[2].opt.corpo.p_destino,'seller');
 assert.equal(calls[1].opt.corpo.p_destino,undefined);assert.equal(calls[2].opt.corpo.p_finder,undefined);
});
test('manager tab is lazy, scoped, reports conflict instead of pretending success',()=>{assert.match(views,/function gestaoComercial\(\)/);assert.match(views,/id="gestao-carteiras"/);assert.match(views,/!global\.IADAuth\.ehGestor\(\)/);assert.match(views,/data-modo="recebimentos-pessoais"/);assert.match(app,/if\(!el\|\|!ctx\)return;/);assert.match(app,/conta_sem_acesso/);assert.match(app,/contextoFinder\(\)===ctx/);});
