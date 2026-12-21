import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
const root=process.cwd();
let dir;
const sha=b=>createHash('sha256').update(b).digest('hex');
async function fixtures(){
 dir=await mkdtemp(join(tmpdir(),'iadqa-'));const pdf=join(dir,'ata-qa.pdf'),docx=join(dir,'ata-qa.docx'),d=join(dir,'word');
 const stream='BT /F1 12 Tf 50 740 Td (ATA QA PDF. Decidimos atender industrias B2B. Problema: retrabalho no cadastro. Oferta: automacao de cadastro.) Tj ET\n';
 const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'endstream'];
 let s='%PDF-1.4\n',off=[];objs.forEach((x,i)=>{off.push(Buffer.byteLength(s));s+=(i+1)+' 0 obj\n'+x+'\nendobj\n';});const pos=Buffer.byteLength(s);s+='xref\n0 6\n0000000000 65535 f \n'+off.map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+pos+'\n%%EOF\n';await writeFile(pdf,s);
 await mkdir(join(d,'word'),{recursive:true});await mkdir(join(d,'_rels'),{recursive:true});
 await writeFile(join(d,'[Content_Types].xml'),'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
 await writeFile(join(d,'_rels','.rels'),'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
 await writeFile(join(d,'word','document.xml'),'<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>ATA QA WORD. A gente quer falar c/ gestores de operações.</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Mercado-alvo</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Unidades fabris; responsáveis pela produção</w:t></w:r></w:p></w:tc></w:tr><w:tr><w:tc><w:p><w:r><w:t>Hipótese</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Pretendemos reduzir retrabalho, a confirmar.</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p><w:r><w:t>Validar custo da não acção com o cliente.</w:t></w:r></w:p></w:body></w:document>');
 execFileSync('zip',['-q','-r',docx,'[Content_Types].xml','_rels','word'],{cwd:d});return [{path:pdf,name:'ata-qa.pdf',text:'ATA QA PDF'},{path:docx,name:'ata-qa.docx',text:'ATA QA WORD'}];
}

const server=createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');if(url.pathname==='/'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><html><head></head><body><main id="root"></main></body></html>');}const f=resolve(root,'.'+url.pathname);if(!f.startsWith(root+'/'))throw Error();res.setHeader('Content-Type',f.endsWith('.css')?'text/css':'text/javascript');res.end(await readFile(f));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let b;
try{
b=await chromium.launch({headless:true});
const p=await b.newPage({acceptDownloads:true});const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto('http://127.0.0.1:'+server.address().port);
await p.addScriptTag({url:'/src/documentos.js'});
await p.evaluate(async()=>{
const {mountEstrategia}=await import('/src/estrategia-view.mjs');const {normalizar,converterLeituraDocumental,unidadesLeitura,aplicarProposta,incorporarConhecimento}=await import('/src/estrategia-core.mjs');
window.db={documentos:[],revisoes:[],acoes:[],monitor:[],anexos:[]};window.byok=true;window.iaChamadas=0;
const db=window.db;const originals=new Map();const u={id:'g',tenantId:'t',papel:'gestor'};
const n={sessao:()=>({user:{id:'g'},access_token:'token'}),meuPerfil:async()=>({papel:'gestor',ativo:true,tenant_id:'t',tenants:{nome:'Teste'}}),estrategiaDados:async(op,a)=>{const arr=db[a.tabela];if(op==='listar')return arr.filter(x=>['id','estado','revisao','hash_texto','documento_id'].every(k=>a[k]===undefined||a[k]===x[k])).slice().reverse().slice(0,a.limit||100);const x={id:String(arr.length+1),...(a.tabela==='documentos'?{hash_texto:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(a.dados.texto))),b=>b.toString(16).padStart(2,'0')).join('')}:{}),...(a.tabela==='acoes'?{estado:'rascunho',anterior_id:null}:{}),...a.dados,criado_em:new Date().toISOString()};arr.push(x);return [x]},estrategiaArquivo:async(path,file)=>{if(file){originals.set(path,file);return {ok:true}}if(!originals.has(path))throw Error('Original inexistente');return originals.get(path)},estrategiaStatusIA:async()=>({modo:window.byok?'byok':'desativado',tem_segredo:window.byok}),estrategiaIndicadores:async()=>({total:0,inicio:'2026-09-21',fim:'2026-12-21',etapas:[],campanhas:[]}),estrategiaIA:async a=>{window.iaChamadas++;if(a.acao==='construir'){if(window.falharDocumento===a.documento_id)throw Error('A IA não devolveu JSON estratégico válido após uma nova tentativa.');if(window.pendenciaDocumento===a.documento_id){window.faixasPendentes.push([a.inicio,a.fim]);if(window.falhaLocal&&a.inicio===0){const err=Error('Cobertura localizada incompleta');err.code='IA_COBERTURA_INCOMPLETA';throw err;}}if(window.limiteDocumento===a.documento_id){window.faixas.push([a.inicio,a.fim]);if(a.fim-a.inicio>2300){const err=Error('Limite de saída');err.code='IA_LIMITE_SAIDA';throw err;}}const doc=db.documentos.find(d=>d.id===a.documento_id),fonte=doc.texto.slice(a.inicio,a.fim),us=unidadesLeitura(fonte);const raw={classificacao:{tipo:'ata',finalidade:'Mercado e processos',grupos_completos:[]},cobertura:us.map(u=>({id:u.id,estado:'extraida',justificativa:''})),itens:us.map(u=>({categoria:'fato',tema:'Mercado',campanha:'',codigo:'',texto:u.texto.trim()||'Separador do documento',tipo:'hipotese',origens:[u.id],destinos:['mlv:01']})),teses:[]};const proposta=converterLeituraDocumental(raw,doc.id,fonte);if(!proposta)throw Error('Fixture semântica inválida');const x=incorporarConhecimento(aplicarProposta(a.base,proposta,doc.id,fonte).conteudo,proposta.extracao,doc.id,doc.titulo,a.inicio,a.fim);x.mlv['01'].texto='<img src=x onerror=alert(1)>';return {conteudo:x,inicio:a.inicio,fim:a.fim}}return {revisao:db.revisoes.at(-1).revisao,conteudo:{titulo:'Material de teste',texto:'Conteúdo preparado'}}}};
window.remount=()=>mountEstrategia({root:document.getElementById('root'),nuvem:n,usuario:u,valido:()=>true,lerDocumentos:async()=>window.IADDocumentos});await window.remount();
});
await p.getByRole('button',{name:'Atas e conhecimento'}).click();
await p.locator('label').filter({hasText:/^Título$/}).locator('input').fill('Ata de teste');
await p.locator('label').filter({hasText:/^Texto da ata$/}).locator('textarea').fill('Mercado B2B confirmado');
await p.getByRole('button',{name:'Registrar ata e original'}).click();
await p.getByRole('button',{name:'Analisar com IA'}).click();
await p.getByRole('dialog').getByRole('heading',{name:'Análise concluída'}).waitFor();
await p.getByRole('button',{name:'Conferir resultados'}).click();
await p.locator('summary').first().waitFor();
await p.locator('summary').first().click();
await p.locator('details').first().locator('select').nth(1).selectOption('A');
await p.getByRole('button',{name:'Aprovar estratégia'}).click();
await p.getByText('Versão oficial aprovada e gravada.').waitFor();
assert.equal(await p.locator('img').count(),0);
await p.getByRole('button',{name:'Central de criação'}).click();
await p.locator('label').filter({hasText:/^Objetivo e contexto$/}).locator('textarea').fill('Campanha');
await p.getByRole('button',{name:'Gerar com IA'}).click();
await p.getByText('Resultado gravado como rascunho. Nenhum conteúdo foi enviado.').waitFor();
await p.getByRole('button',{name:'Aprovar material editado'}).click();
await p.getByText('Material aprovado. Não foi disparado.').waitFor();
assert.equal(await p.evaluate(()=>db.revisoes.filter(r=>r.estado==='aprovado').length),1);
assert.equal(await p.evaluate(()=>db.acoes.length),2);
// Real PDF/DOCX parsers and browser upload/download; storage adapter is simulated.
const files=await fixtures();
for(const f of files){
 await p.getByRole('button',{name:'Atas e conhecimento',exact:true}).click();
 await p.locator('input[type=file]').setInputFiles(f.path);
 await p.getByText('Texto extraído; confira antes de registrar.').waitFor({timeout:15000});
 const textoExtraido=await p.locator('textarea').first().inputValue();assert.ok(textoExtraido.includes(f.text),'Extração: '+f.name);if(f.name==='ata-qa.docx'){for(const termo of ['A gente quer falar c/ gestores de operações','Mercado-alvo','Unidades fabris; responsáveis pela produção','Pretendemos reduzir retrabalho, a confirmar.','custo da não acção'])assert.ok(textoExtraido.includes(termo),'Texto Word variado: '+termo);}
 await p.getByRole('button',{name:'Registrar ata e original'}).click();
 await p.getByText('Ata registrada. Selecione Analisar com IA para construir ou atualizar a estratégia.').waitFor();
 const card=p.locator('section.es-card').filter({has:p.getByRole('heading',{name:f.name,exact:true})});
 await card.getByRole('button',{name:'Originais privados'}).click();
 const down=p.getByRole('button',{name:'Baixar '+f.name,exact:true});await down.waitFor();
 const pending=p.waitForEvent('download');await down.click();const d=await pending;
 assert.equal(sha(await readFile(await d.path())),sha(await readFile(f.path)),f.name);
 await p.getByRole('button',{name:'Atas e conhecimento',exact:true}).click();
 console.log('PASS: arquivo binário real '+f.name+'; extração e SHA-256 no download (adaptador Storage simulado).');
}
assert.equal(await p.evaluate(()=>db.anexos.length),2);
assert.equal(await p.evaluate(()=>db.documentos.length),3);
await p.evaluate(()=>window.remount());
await p.getByRole('button',{name:'Atas e conhecimento',exact:true}).click();
for(const f of files)await p.getByRole('heading',{name:f.name,exact:true}).waitFor();
// Lote de arquivos, prévia separada, análise de selecionados, checkpoint e falha isolada.
await p.locator('input[type=file]').setInputFiles([{name:'lote-a.txt',mimeType:'text/plain',buffer:Buffer.from('Mercado industrial A confirmado')},{name:'lote-b.txt',mimeType:'text/plain',buffer:Buffer.from('Mercado industrial B confirmado')}]);
await p.getByRole('heading',{name:'Conferir lote — 2 arquivo(s)'}).waitFor();
await p.getByRole('button',{name:'Registrar documentos do lote'}).click();
await p.getByText('Lote de importação: 2 documento(s) registrado(s), 0 pendente(s).',{exact:false}).waitFor();
assert.equal(await p.evaluate(()=>db.documentos.length),5);
assert.equal(await p.evaluate(()=>db.anexos.length),4);
await p.evaluate(()=>{window.falharDocumento=db.documentos.find(d=>d.titulo==='lote-a.txt').id;});
await p.getByRole('button',{name:'Analisar selecionados com IA (2)',exact:true}).click();
await p.getByRole('dialog').getByRole('heading',{name:'Análise finalizada com pendências'}).waitFor();
assert.match(await p.getByRole('dialog').innerText(),/Documentos concluídos: 1/);
await p.getByRole('button',{name:'Conferir resultados'}).click();
assert.equal(await p.evaluate(()=>db.revisoes.at(-1).conteudo.processamento.documentos[db.documentos.find(d=>d.titulo==='lote-b.txt').id].completo),true);
await p.evaluate(()=>{window.falharDocumento=null;});
await p.getByRole('button',{name:'Analisar selecionados com IA (1)',exact:true}).click();
await p.getByRole('dialog').getByRole('heading',{name:'Análise concluída'}).waitFor();
await p.getByRole('button',{name:'Conferir resultados'}).click();
assert.equal(await p.evaluate(()=>Object.values(db.revisoes.at(-1).conteudo.processamento.documentos).filter(x=>x.completo).length),3);
console.log('PASS: lote, falha isolada, retomada e checkpoints independentes; diálogo de progresso real.');
// Regressão do incidente real: limite no trecho inicial; subdivisão e
// checkpoints confirmados em todas as faixas menores, sem reenviar o arquivo.
await p.getByRole('button',{name:'Atas e conhecimento',exact:true}).click();
await p.locator('label').filter({hasText:/^Título$/}).locator('input').fill('Documento longo QA');
await p.locator('label').filter({hasText:/^Texto da ata$/}).locator('textarea').fill(('Dados industriais e indicadores.\n').repeat(190));
await p.getByRole('button',{name:'Registrar ata e original'}).click();
await p.getByText('Ata registrada. Selecione Analisar com IA para construir ou atualizar a estratégia.').waitFor();
await p.evaluate(()=>{window.limiteDocumento=db.documentos.find(d=>d.titulo==='Documento longo QA').id;window.faixas=[];});
await p.locator('section.es-card').filter({has:p.getByRole('heading',{name:'Documento longo QA',exact:true})}).getByRole('button',{name:'Analisar com IA',exact:true}).click();
await p.getByRole('dialog').getByRole('heading',{name:'Análise concluída'}).waitFor();
await p.getByRole('button',{name:'Conferir resultados'}).click();
const rLimite=await p.evaluate(()=>({faixas:window.faixas,total:db.documentos.find(d=>d.id===window.limiteDocumento).texto.length,checkpoint:db.revisoes.at(-1).conteudo.processamento.documentos[window.limiteDocumento]}));
assert.ok(rLimite.faixas.some(([a,b])=>b-a>2300));
const validas=rLimite.faixas.filter(([a,b])=>b-a<=2300);
assert.equal(validas[0][0],0);for(let k=1;k<validas.length;k++)assert.equal(validas[k][0],validas[k-1][1]);
assert.equal(validas.at(-1)[1],rLimite.total);assert.equal(rLimite.checkpoint.completo,true);
console.log('PASS: limite de saída recuperado com subdivisão automática, faixas contínuas e checkpoint final.');
// Uma falha localizada deve deixar uma lacuna persistida e não impedir
// a leitura dos trechos seguintes. A retomada consulta somente essa lacuna.
await p.getByRole('button',{name:'Atas e conhecimento',exact:true}).click();
await p.locator('label').filter({hasText:/^Título$/}).locator('input').fill('Documento com lacuna QA');
await p.locator('label').filter({hasText:/^Texto da ata$/}).locator('textarea').fill(('Processos fabris e custos de manutenção.\n').repeat(190));
await p.getByRole('button',{name:'Registrar ata e original'}).click();
await p.getByText('Ata registrada. Selecione Analisar com IA para construir ou atualizar a estratégia.').waitFor();
await p.getByRole('heading',{name:'Documento com lacuna QA',exact:true}).waitFor();
await p.evaluate(()=>{window.pendenciaDocumento=db.documentos.find(d=>d.titulo==='Documento com lacuna QA').id;window.faixasPendentes=[];window.falhaLocal=true;});
await p.locator('section.es-card').filter({has:p.getByRole('heading',{name:'Documento com lacuna QA',exact:true})}).getByRole('button',{name:'Analisar com IA',exact:true}).click();
await p.getByRole('dialog').getByRole('heading',{name:'Análise finalizada com pendências'}).waitFor();
await p.getByRole('button',{name:'Conferir resultados'}).click();
const rLacuna=await p.evaluate(()=>({faixas:window.faixasPendentes,checkpoint:db.revisoes.at(-1).conteudo.processamento.documentos[window.pendenciaDocumento],trechos:db.revisoes.at(-1).conteudo.conhecimento[window.pendenciaDocumento].trechos}));
assert.equal(rLacuna.checkpoint.completo,false);assert.equal(rLacuna.checkpoint.fim,rLacuna.checkpoint.total);assert.ok(rLacuna.faixas.some(([a,b])=>a>0));const fimPendente=rLacuna.trechos[0].fim;
await p.evaluate(()=>{window.falhaLocal=false;window.faixasPendentes=[];});
await p.locator('section.es-card').filter({has:p.getByRole('heading',{name:'Documento com lacuna QA',exact:true})}).getByRole('button',{name:'Analisar com IA',exact:true}).click();
await p.getByRole('dialog').getByRole('heading',{name:'Análise concluída'}).waitFor();
await p.getByRole('button',{name:'Conferir resultados'}).click();
const rRetomada=await p.evaluate(()=>({faixas:window.faixasPendentes,checkpoint:db.revisoes.at(-1).conteudo.processamento.documentos[window.pendenciaDocumento]}));
assert.ok(rRetomada.faixas.length>0&&rRetomada.faixas.every(([a,b])=>a>=0&&b<=fimPendente));assert.equal(rRetomada.checkpoint.completo,true);
console.log('PASS: faixa problemática isolada, leitura posterior gravada e retomada exclusiva da lacuna.');
await p.evaluate(()=>{window.byok=false;window.iaChamadas=0;return window.remount()});
await p.getByText('IA indisponível: configure a chave própria da empresa',{exact:false}).waitFor();
await p.getByRole('button',{name:'Atas e conhecimento',exact:true}).click();
await p.locator('section.es-card').filter({has:p.getByRole('heading',{name:'ata-qa.docx',exact:true})}).getByRole('button',{name:'Analisar com IA',exact:true}).click();
await p.getByRole('dialog').getByText('Cadastre a chave de IA própria da empresa',{exact:false}).waitFor();
await p.getByRole('button',{name:'Conferir resultados'}).click();
assert.equal(await p.evaluate(()=>window.iaChamadas),0);
await p.getByRole('button',{name:'Prospecção e pipeline',exact:true}).click();
await p.getByRole('button',{name:'Consultar indicadores',exact:true}).click();
await p.getByText('Indicadores atualizados.',{exact:true}).waitFor();
await p.getByRole('button',{name:'MLV Canvas',exact:true}).click();
await p.getByRole('button',{name:'Gravar rascunho',exact:true}).click();
await p.getByText('Rascunho gravado.',{exact:true}).waitFor();
assert.equal(await p.evaluate(()=>window.iaChamadas),0);
assert.deepEqual(errors,[]);
console.log('PASS: sem BYOK, zero chamadas de IA; atas, indicadores e rascunhos disponíveis.');
console.log('PASS: Chromium real, serviços simulados; ata, MLV, aprovação, criação, proteção XSS.');
}finally{await b?.close();if(dir)await rm(dir,{recursive:true,force:true});await new Promise(r=>server.close(r));}
