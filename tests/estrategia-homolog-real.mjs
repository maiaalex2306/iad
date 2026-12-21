// Real Auth, Storage, PostgREST and configured AI in iadcrm-homolog only. No real customer data.
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir,mkdtemp,rm,stat} from 'node:fs/promises';
import {resolve,join,extname} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const base='https://bvlfzeblpewlqhssprpv.supabase.co',root=process.cwd();
const report={environment:'iadcrm-homolog',synthetic:true,tests:[]};let stage='oidc',browser,server,dir,started=false,page;
const pass=(name,data={})=>{report.tests.push({name,pass:true,...data});console.log('PASS '+name+' '+JSON.stringify(data));};
async function qa(acao){
 const url=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);url.searchParams.set('audience','iad-estrategia-qa');
 const r=await fetch(url,{headers:{authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('OIDC HTTP '+r.status);
 const {value}=await r.json();
 const x=await fetch(base+'/functions/v1/estrategia-qa-efemera',{method:'POST',headers:{authorization:'Bearer '+value,'content-type':'application/json'},body:JSON.stringify({acao}),signal:AbortSignal.timeout(100000)});
 const d=await x.json();if(!x.ok)throw Error('QA HTTP '+x.status+' '+String(d.erro||'').slice(0,240));return d;
}
const sha=b=>createHash('sha256').update(b).digest('hex');
async function fixtures(){
 dir=await mkdtemp(join(tmpdir(),'iadqa-'));const pdf=join(dir,'ata-qa.pdf'),docx=join(dir,'ata-qa.docx'),d=join(dir,'word');
 const stream='BT /F1 12 Tf 50 740 Td (ATA QA PDF. Decidimos atender industrias B2B. Problema: retrabalho no cadastro. Oferta: automacao de cadastro.) Tj ET\n';
 const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'endstream'];
 let s='%PDF-1.4\n',off=[];objs.forEach((x,i)=>{off.push(Buffer.byteLength(s));s+=(i+1)+' 0 obj\n'+x+'\nendobj\n';});const pos=Buffer.byteLength(s);s+='xref\n0 6\n0000000000 65535 f \n'+off.map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+pos+'\n%%EOF\n';await writeFile(pdf,s);
 await mkdir(join(d,'word'),{recursive:true});await mkdir(join(d,'_rels'),{recursive:true});
 await writeFile(join(d,'[Content_Types].xml'),'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
 await writeFile(join(d,'_rels','.rels'),'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
 await writeFile(join(d,'word','document.xml'),'<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>ATA QA WORD. Decidimos priorizar gerentes de operacoes. Hipotese: reduzir retrabalho. Validar custo da nao acao com cliente.</w:t></w:r></w:p></w:body></w:document>');
 execFileSync('zip',['-q','-r',docx,'[Content_Types].xml','_rels','word'],{cwd:d});return [{path:pdf,name:'ata-qa.pdf',text:'ATA QA PDF'},{path:docx,name:'ata-qa.docx',text:'ATA QA WORD'}];
}
async function serve(anon){
 const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json','.webmanifest':'application/manifest+json'};
 server=createServer(async(req,res)=>{try{const p=new URL(req.url,'http://localhost').pathname;
 if(p==='/src/config.js'){res.setHeader('content-type','application/javascript');return res.end('window.IADConfig='+JSON.stringify({supabase:{url:base,chave:anon}})+';window.IAD_ESTRATEGIA_ENABLED=true;window.IAD_RI_ENABLED=true;window.IAD_MARKET_ENABLED=true;window.IAD_LINKEDIN_LEADS_ENABLED=true;window.IADVersao={numero:"v286.123",data:"2026-12-18"};');}
 const f=resolve(root,'.'+(p==='/'?'/index.html':p));if(!f.startsWith(root+'/')||!(await stat(f)).isFile())throw Error('not found');res.setHeader('content-type',types[extname(f)]||'application/octet-stream');res.setHeader('cache-control','no-store');res.end(await readFile(f));}catch{res.writeHead(404);res.end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));return 'http://127.0.0.1:'+server.address().port;
}
async function login(origin,cred){
 const context=await browser.newContext({viewport:{width:1360,height:900},serviceWorkers:'block',acceptDownloads:true});page=await context.newPage();
 await page.route('**/*',r=>{const u=r.request().url();return u.startsWith(origin+'/')||u.startsWith(base+'/')?r.continue():r.abort()});
 await page.goto(origin+'/#/hoje',{waitUntil:'domcontentloaded'});await page.locator('#ac-login').waitFor({timeout:30000});
 await page.evaluate(({email,password})=>{document.querySelector('#ac-login').value=email;document.querySelector('#ac-senha').value=password;window.App.entrar();},{email:cred.email,password:cred.password});
 await page.waitForFunction(id=>window.IADNuvem?.sessao()?.user?.id===id&&window.IADAuth?.atual()?.id===id,cred.id,{timeout:45000});return {page,context};
}
async function direct(p,path,method='GET',body){
 return p.evaluate(async({path,method,body})=>{const n=window.IADNuvem,c=n.config(),s=n.sessao();const r=await fetch(c.url+path,{method,headers:{apikey:c.chave,authorization:'Bearer '+s.access_token,'content-type':'application/json',Prefer:'return=representation'},...(body===undefined?{}:{body:JSON.stringify(body)})});let data=null;try{data=await r.json()}catch{}return {status:r.status,data};},{path,method,body});
}
async function iaClick(p,b){const pending=p.waitForResponse(r=>r.url()===base+'/functions/v1/estrategia-ia'&&r.request().method()==='POST',{timeout:145000});await b.click();const r=await pending,d=await r.json();if(!r.ok())throw Error('IA HTTP '+r.status()+' '+String(d.erro||'').slice(0,300));return d;}
try{
 stage='provisionamento';started=true;const cfg=await qa('iniciar');assert.equal(cfg.base,base);assert.match(cfg.anon,/^sb_publishable_/);
 const files=await fixtures(),origin=await serve(cfg.anon);browser=await chromium.launch({headless:true});
 const g=cfg.credentials.Agestor,v=cfg.credentials.Ausuario,h=cfg.credentials.Bgestor;
 stage='login_gestor';const manager=await login(origin,g),p=manager.page;await p.locator('nav.tabs a[href="#/estrategia"]').click({timeout:45000});
 const area=p.locator('#iad-estrategia-root'),button=name=>area.getByRole('button',{name,exact:true});
 await button('Atas e conhecimento').waitFor({timeout:45000});pass('login real gestor e menu exclusivo');
 for(const f of files){
  stage='upload_'+f.name;await button('Atas e conhecimento').click();await area.locator('input[type=file]').setInputFiles(f.path);
  await area.getByText('Texto extraído; confira antes de registrar.').waitFor({timeout:30000});
  assert.ok((await area.locator('textarea').first().inputValue()).includes(f.text));
  await button('Registrar ata e original').click();await area.getByText('Ata registrada. Selecione Analisar com IA para construir ou atualizar a estratégia.').waitFor({timeout:45000});
  const d=area.locator('section.es-card').filter({has:p.getByRole('heading',{name:f.name,exact:true})});
  await d.getByRole('button',{name:'Originais privados'}).click();const down=button('Baixar '+f.name);await down.waitFor();
  const pending=p.waitForEvent('download',{timeout:45000});await down.click();const download=await pending,got=await readFile(await download.path()),orig=await readFile(f.path);assert.equal(sha(got),sha(orig));pass('extracao, upload e recuperacao '+f.name,{bytes:orig.length,sha256:sha(orig)});
  stage='ia_'+f.name;const result=await iaClick(p,d.getByRole('button',{name:'Analisar com IA'}));assert.ok(result.provedor&&result.modelo&&result.conteudo);
  await area.getByText('Rascunho atualizado com IA. Revise os blocos pendentes e compare com a versão oficial.').waitFor({timeout:45000});
  assert.ok(Object.values(result.conteudo.mlv||{}).some(x=>x.texto));pass('IA real interpreta '+f.name,{provedor:result.provedor,modelo:result.modelo});
 }
 stage='aprovacao';const ds=area.locator('details.es-block');let found=false;
 for(let i=0;i<await ds.count();i++){const d=ds.nth(i);await d.locator('summary').click();if((await d.locator('textarea').first().inputValue()).trim()){await d.locator('select').nth(1).selectOption('A');found=true;break;}await d.locator('summary').click();}
 assert.ok(found);await button('Aprovar estratégia').click();await area.getByText('Versão oficial aprovada e gravada.').waitFor({timeout:45000});
 const app=await direct(p,'/rest/v1/iad_estrategia_revisoes?tenant_id=eq.'+g.tenant+'&estado=eq.aprovado&select=revisao,conteudo&order=revisao.desc&limit=1');assert.equal(app.status,200);assert.equal(app.data.length,1);const official=app.data[0];assert.ok(Object.values(official.conteudo.mlv).some(x=>x.estado==='A'&&x.texto));
 await p.reload({waitUntil:'domcontentloaded'});await button('Central de criação').waitFor({timeout:45000});pass('aprovacao e persistencia real apos recarga',{revisao:official.revisao});
 stage='campanha';await button('Central de criação').click();await area.locator('label').filter({hasText:/^Objetivo e contexto$/}).locator('textarea').fill('Criar campanha Challenger para mercado industrial B2B, com e-mail, LinkedIn, WhatsApp e post. Use somente dados validados.');
 const gen=await iaClick(p,button('Gerar com IA'));assert.ok(gen.conteudo?.texto?.length>30&&gen.conteudo.provedor&&gen.conteudo.modelo);
 await area.getByText('Resultado gravado como rascunho. Nenhum conteúdo foi enviado.').waitFor({timeout:45000});
 await button('Aprovar material editado').click();await area.getByText('Material aprovado. Não foi disparado.').waitFor({timeout:45000});
 const actions=await direct(p,'/rest/v1/iad_estrategia_acoes?tenant_id=eq.'+g.tenant+'&tipo=eq.campanha&select=estado,anterior_id,conteudo');assert.equal(actions.status,200);assert.ok(actions.data.some(x=>x.estado==='aprovado'&&x.anterior_id&&x.conteudo.texto.length>30));pass('campanha real e aprovacao',{provedor:gen.conteudo.provedor,modelo:gen.conteudo.modelo});
 stage='indicadores';await button('Prospecção e pipeline').click();const ind=await iaClick(p,button('Consultar indicadores'));assert.ok(Array.isArray(ind.conteudo?.indicadores?.campanhas));assert.equal(ind.conteudo.indicadores.total,0);await area.getByText('Indicadores atualizados.').waitFor({timeout:45000});
 const an=await iaClick(p,button('Analisar e recomendar com IA'));assert.ok(an.conteudo?.texto&&an.conteudo.provedor);await area.getByText('Resultado gravado como rascunho. Nenhum conteúdo foi enviado.').waitFor({timeout:45000});pass('indicadores reais e recomendacoes IA',{provedor:an.conteudo.provedor,modelo:an.conteudo.modelo,total:ind.conteudo.indicadores.total});
 stage='isolamento';const docs=await direct(p,'/rest/v1/iad_estrategia_documentos?tenant_id=eq.'+g.tenant+'&select=id');assert.equal(docs.data.length,2);const attachments=await direct(p,'/rest/v1/iad_estrategia_anexos?tenant_id=eq.'+g.tenant+'&select=caminho');assert.equal(attachments.data.length,2);
 const dup=await direct(p,'/rest/v1/iad_estrategia_revisoes','POST',{tenant_id:g.tenant,revisao:official.revisao,revisao_base:official.revisao-1,estado:'rascunho',conteudo:{}});assert.ok(dup.status>=400);pass('revisao duplicada recusada',{http:dup.status});
 const other=await login(origin,h);await other.page.locator('nav.tabs a[href="#/estrategia"]').click({timeout:45000});await other.page.locator('#iad-estrategia-root').getByRole('button',{name:'Atas e conhecimento',exact:true}).waitFor({timeout:45000});
 const cross=await direct(other.page,'/rest/v1/iad_estrategia_documentos?tenant_id=eq.'+g.tenant+'&select=id');assert.ok(cross.status===200&&cross.data.length===0);
 const forbid=await direct(other.page,'/rest/v1/iad_estrategia_documentos','POST',{tenant_id:g.tenant,titulo:'QA tentativa cruzada',texto:'bloqueado'});assert.ok(forbid.status>=400);
 const sd=await direct(other.page,'/storage/v1/object/authenticated/iad-estrategia-privada/'+attachments.data[0].caminho);assert.ok(sd.status>=400);await other.context.close();pass('isolamento real entre empresas',{leitura:cross.status,escrita:forbid.status,storage:sd.status});
 const seller=await login(origin,v);await seller.page.locator('nav.tabs').waitFor();assert.equal(await seller.page.locator('nav.tabs a[href="#/estrategia"]').count(),0);await seller.page.evaluate(()=>window.App.ir('#/estrategia'));await seller.page.getByRole('heading',{name:'Acesso restrito',exact:true}).waitFor({timeout:20000});
 const denyIA=await direct(seller.page,'/functions/v1/estrategia-ia','POST',{tipo:'estrategia',acao:'indicadores'});assert.equal(denyIA.status,403);const deny=await direct(seller.page,'/rest/v1/iad_estrategia_documentos?tenant_id=eq.'+g.tenant+'&select=id');assert.ok(deny.status===200&&deny.data.length===0);pass('vendedor sem menu, dados ou IA',{httpIA:denyIA.status});await seller.context.close();await manager.context.close();report.success=true;
}catch(e){report.success=false;report.failure={stage,message:String(e?.message||e).slice(0,500)};console.error('FAIL '+JSON.stringify(report.failure));if(page){const s=await page.locator('#iad-estrategia-root [data-es-status]').textContent({timeout:1000}).catch(()=>null);if(s)console.error('status '+String(s).slice(0,300));}}
finally{
 await browser?.close();if(server)await new Promise(r=>server.close(r));if(dir)await rm(dir,{recursive:true,force:true});
 if(started)try{const d=await qa('limpar');report.cleanup=d;pass('limpeza de fixtures',d);}catch(e){report.success=false;report.cleanup={limpeza:false,error:String(e?.message||e).slice(0,220)};}
 await writeFile('estrategia-homolog-real.json',JSON.stringify(report,null,2));console.log('RESULTADO '+JSON.stringify(report));if(!report.success)process.exitCode=1;
}
