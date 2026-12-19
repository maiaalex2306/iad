import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const root=process.cwd();
const server=createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');if(url.pathname==='/'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><html><head></head><body><main id="root"></main></body></html>');}const f=resolve(root,'.'+url.pathname);if(!f.startsWith(root+'/'))throw Error();res.setHeader('Content-Type',f.endsWith('.css')?'text/css':'text/javascript');res.end(await readFile(f));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let b;
try{
b=await chromium.launch({headless:true});
const p=await b.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto('http://127.0.0.1:'+server.address().port);
await p.evaluate(async()=>{
const {mountEstrategia}=await import('/src/estrategia-view.mjs');const {normalizar}=await import('/src/estrategia-core.mjs');
window.db={documentos:[],revisoes:[],acoes:[],monitor:[],anexos:[]};
const db=window.db;const u={id:'g',tenantId:'t',papel:'gestor'};
const n={sessao:()=>({user:{id:'g'},access_token:'token'}),meuPerfil:async()=>({papel:'gestor',ativo:true,tenant_id:'t',tenants:{nome:'Teste'}}),estrategiaDados:async(op,a)=>{const arr=db[a.tabela];if(op==='listar')return arr.filter(x=>['id','estado','revisao','hash_texto','documento_id'].every(k=>a[k]===undefined||a[k]===x[k])).slice().reverse().slice(0,a.limit||100);const x={id:String(arr.length+1),...a.dados,criado_em:new Date().toISOString()};arr.push(x);return [x]},estrategiaIA:async a=>{if(a.acao==='construir'){const x=normalizar(a.base);x.mlv['01']={texto:'<img src=x onerror=alert(1)>',tipo:'hipotese',estado:'P',evidencias:[],pendencia:''};return {conteudo:x}}return {revisao:db.revisoes.at(-1).revisao,conteudo:{titulo:'Material de teste',texto:'Conteúdo preparado'}}}};
await mountEstrategia({root:document.getElementById('root'),nuvem:n,usuario:u,valido:()=>true,lerDocumentos:async()=>({ler:async()=>''})});
});
await p.getByRole('button',{name:'Atas e conhecimento'}).click();
await p.locator('label').filter({hasText:/^Título$/}).locator('input').fill('Ata de teste');
await p.locator('label').filter({hasText:/^Texto da ata$/}).locator('textarea').fill('Mercado B2B confirmado');
await p.getByRole('button',{name:'Registrar ata e original'}).click();
await p.getByRole('button',{name:'Analisar com IA'}).click();
await p.locator('summary').first().waitFor();
await p.locator('summary').first().click();
await p.locator('details').first().locator('select').nth(1).selectOption('A');
await p.getByRole('button',{name:'Aprovar estratégia'}).click();
await p.getByText('Versão oficial aprovada e gravada.').waitFor();
assert.equal(await p.locator('img').count(),0);
await p.getByRole('button',{name:'Central de criação'}).click();
await p.locator('label').filter({hasText:/^Objetivo e contexto$/}).locator('textarea').fill('Campanha');
await p.getByRole('button',{name:'Gerar com IA'}).click();
await p.getByRole('button',{name:'Aprovar material editado'}).click();
await p.getByText('Material aprovado. Não foi disparado.').waitFor();
assert.equal(await p.evaluate(()=>db.revisoes.filter(r=>r.estado==='aprovado').length),1);
assert.equal(await p.evaluate(()=>db.acoes.length),2);
assert.deepEqual(errors,[]);
console.log('PASS: Chromium real, serviços simulados; ata, MLV, aprovação, criação, proteção XSS.');
}finally{await b?.close();await new Promise(r=>server.close(r));}
