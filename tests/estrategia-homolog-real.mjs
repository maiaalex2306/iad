// Real Auth, Storage, PostgREST and fail-closed BYOK in iadcrm-homolog only. No real customer data or provider credentials.
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir,mkdtemp,rm,stat} from 'node:fs/promises';
import {resolve,join,extname} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const base='https://bvlfzeblpewlqhssprpv.supabase.co',root=process.cwd();
const report={environment:'iadcrm-homolog',synthetic:true,tests:[],provedorReal:'NÃO EXECUTADO: ambiente sintético sem chave BYOK própria. Não se utilizou chave de outra empresa.'};let stage='oidc',browser,server,dir,started=false,page;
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
 if(p==='/src/config.js'){res.setHeader('content-type','application/javascript');return res.end('window.IADConfig='+JSON.stringify({supabase:{url:base,chave:anon}})+';window.IAD_ESTRATEGIA_ENABLED=true;window.IAD_RI_ENABLED=true;window.IAD_MARKET_ENABLED=true;window.IAD_LINKEDIN_LEADS_ENABLED=true;window.IADVersao={numero:"v286.172",data:"2026-12-28"};');}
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
 stage='provisionamento';started=true;const cfg=await qa('iniciar');assert.equal(cfg.base,base);assert.ok(cfg.anon);
 const files=await fixtures(),origin=await serve(cfg.anon);browser=await chromium.launch({headless:true});
 const g=cfg.credentials.Agestor,v=cfg.credentials.Ausuario,h=cfg.credentials.Bgestor,g2=cfg.credentials.Agestor2;
 stage='login_gestor';const manager=await login(origin,g),p=manager.page;await p.locator('nav.tabs a[href="#/estrategia"]').click({timeout:45000});
 const area=p.locator('#iad-estrategia-root'),button=name=>area.getByRole('button',{name,exact:true});
 await button('Atas e conhecimento').waitFor({timeout:45000});pass('login real gestor e menu exclusivo');
 const cfgA=await direct(p,'/rest/v1/rpc/iad_ia_config','POST',{p_tenant:g.tenant});assert.equal(cfgA.status,200);assert.equal(cfgA.data.modo,'desativado');assert.equal(cfgA.data.tem_segredo,false);pass('sem BYOK: status real desativado');
 const noKey=await direct(p,'/functions/v1/estrategia-ia','POST',{tipo:'estrategia',acao:'construir'});assert.equal(noKey.status,403);pass('sem chave: backend recusa IA, nenhum fallback');
 for(const f of files){
  stage='upload_'+f.name;await button('Atas e conhecimento').click();await area.locator('input[type=file]').setInputFiles(f.path);
  await area.getByText('1 documento(s) carregado(s).',{exact:true}).waitFor({timeout:45000});
  const docs=await direct(p,'/rest/v1/iad_estrategia_documentos?tenant_id=eq.'+g.tenant+'&select=id,titulo,texto');assert.equal(docs.status,200);assert.ok(docs.data.find(d=>d.titulo===f.name)?.texto.includes(f.text));
  await button('Visão estratégica').click();const resumo=area.getByText('Revisar documentos',{exact:true});const det=resumo.locator('..');if(!await det.evaluate(n=>n.open))await resumo.click();
  const d=area.locator('section.es-card').filter({has:p.getByRole('heading',{name:f.name,exact:true})});await d.getByRole('button',{name:'Baixar original',exact:true}).click();
  const down=button('Baixar '+f.name);await down.waitFor({timeout:45000});
  const pending=p.waitForEvent('download',{timeout:45000});await down.click();const download=await pending,got=await readFile(await download.path()),orig=await readFile(f.path);assert.equal(sha(got),sha(orig));pass('extracao, upload e recuperacao '+f.name,{bytes:orig.length,sha256:sha(orig)});
 }
 stage='aprovacao_manual';await button('MLV Canvas').click();const bloco=area.locator('details.es-block').first();await bloco.locator('summary').first().click();await bloco.getByText('Editar',{exact:true}).click();
 await bloco.locator('textarea').first().fill('Mercado industrial B2B — hipótese sintética de QA, a confirmar.');
 await button('Visão estratégica').click();await button('Aprovar estratégia').click();await button('Selecionar todos os conteúdos elegíveis').click();await button('Confirmar aprovação').click();await area.getByText('Versão oficial aprovada e gravada.').waitFor({timeout:45000});
 const app=await direct(p,'/rest/v1/iad_estrategia_revisoes?tenant_id=eq.'+g.tenant+'&estado=eq.aprovado&select=revisao,conteudo&order=revisao.desc&limit=1');assert.equal(app.status,200);assert.equal(app.data.length,1);const official=app.data[0];assert.ok(Object.values(official.conteudo.mlv).some(x=>x.estado==='A'&&x.texto));
 await p.reload({waitUntil:'domcontentloaded'});await p.waitForFunction(id=>window.IADNuvem?.sessao()?.user?.id===id&&window.IADAuth?.atual()?.id===id,g.id,{timeout:45000});await p.locator('nav.tabs a[href="#/estrategia"]').waitFor({timeout:45000});await p.locator('nav.tabs a[href="#/estrategia"]').click();await button('Central de criação').waitFor({timeout:45000});await button('Visão estratégica').click();await area.locator('.es-hero-stat').getByText('Revisão '+official.revisao,{exact:true}).waitFor({timeout:20000});const depois=await direct(p,'/rest/v1/iad_estrategia_revisoes?tenant_id=eq.'+g.tenant+'&estado=eq.aprovado&select=revisao,conteudo&order=revisao.desc&limit=1');assert.equal(depois.status,200);assert.equal(depois.data[0].revisao,official.revisao);pass('aprovacao manual e persistencia real apos recarga',{revisao:official.revisao});
 stage='central_campanha_sintetica';
 // Dados declarados exclusivamente para QA, no tenant efêmero. Não são resultados do provedor.
 const source=await direct(p,'/rest/v1/iad_estrategia_documentos?tenant_id=eq.'+g.tenant+'&select=id,titulo&limit=1');
 const conhecimento={...official.conteudo.conhecimento,[source.data[0].id]:{titulo:source.data[0].titulo,tipo:'manual_campanhas',validado:true,itens:[{categoria:'campanha',campanha:'C01 — Custos QA',texto:'Campanha sintética para testar a interface.'}]}};
 const rev=official.revisao+1;
 const nr=await direct(p,'/rest/v1/iad_estrategia_revisoes','POST',{tenant_id:g.tenant,revisao:rev,revisao_base:official.revisao,estado:'aprovado',conteudo:{...official.conteudo,conhecimento}});
 assert.equal(nr.status,201);
 const item=id=>({id,tema:'Abordagem '+id,objetivo:'Avaliar processo '+id,orientacao:'Investigar o fluxo associado a '+id,cta:'Perguntar pelo indicador'});
 const msg=['MSG-LIKE','MSG-CONECTA','MSG-01','MSG-02','MSG-03','MSG-04','MSG-05'],posts=['POST-01','POST-02','POST-03','POST-04','POST-05'];
 const campanha={titulo:'Custos QA',objetivo:'Investigar custos industriais',oferta:'Revisão de custos industriais',prioridade:'Alta',icp:'Indústria',exclusoes:'Clientes',personas:{A:'Gestor',B:'Coordenador',C:'Analista'},pesquisas:[{codigo:'P01',campo:'Cargo',expressao:'"Gestor"',filtros:'SP'}],tese:Array.from({length:9},(_,i)=>'Etapa de diagnóstico '+(i+1)),coreografia:Array.from({length:6},(_,i)=>'Movimento consultivo '+(i+1)),mapa:'Decisor',cna:'Medir esforço',mensagens:msg.map(item),posts:posts.map(item),cadencia:'Parar na resposta',indicadores:'Reuniões',pendencias:[]};
 const conteudo={titulo:campanha.titulo,campanha_id:'C01',campanha,texto:'Briefing sintético'};
 const draft=await direct(p,'/rest/v1/iad_estrategia_acoes','POST',{tenant_id:g.tenant,revisao:rev,tipo:'campanha',estado:'rascunho',conteudo});assert.equal(draft.status,201);
 const approved=await direct(p,'/rest/v1/iad_estrategia_acoes','POST',{tenant_id:g.tenant,revisao:rev,tipo:'campanha',estado:'aprovado',anterior_id:draft.data[0].id,conteudo});assert.equal(approved.status,201);
 await p.reload({waitUntil:'domcontentloaded'});await p.waitForFunction(id=>window.IADNuvem?.sessao()?.user?.id===id&&window.IADAuth?.atual()?.id===id,g.id,{timeout:45000});await p.locator('nav.tabs a[href="#/estrategia"]').click({timeout:45000});
 await button('Central de criação').click();await area.getByText('Briefing aprovado na revisão vigente',{exact:true}).waitFor({timeout:45000});
 await area.getByRole('heading',{name:'Preparar campanha LinkedIn',exact:true}).waitFor();
 await area.getByLabel('Importar CSV de leads').setInputFiles({name:'lote-qa.csv',mimeType:'text/csv',buffer:Buffer.from('profile_url,original_first_name,original_last_name,current_company,current_company_position\nhttps://www.linkedin.com/in/qa-sintetico/,Ana,QA,Indústria QA,Diretora')});
 await area.getByText('lote-qa.csv · 1 linhas · 1 perfis válidos · 0 duplicados · 0 inválidos',{exact:true}).waitFor({timeout:45000});
 assert.equal(await area.locator('.es-central-passos li').count(),7);
 assert.equal(await button('Conferir e classificar').isEnabled(),false);
 const escopoQA=await p.evaluate(async()=>{const {importarLote,entradaLead}=await import('/src/estrategia-lote-core.mjs');const x=importarLote('profile_url;nome;empresa;cargo;C01_PERSONA;C02_PERSONA;ERP_MAPA_STATUS_EVIDENCIA\nhttps://www.linkedin.com/in/qa-escopo/;Ana QA;Indústria QA;Gestora;Hipótese C01;Hipótese C02;ERP geral','C02');const l=entradaLead(x.leads[0],'classificar_lote',x.header);return {atual:l.dados_profissional.includes('Hipótese C02'),outra:l.dados_profissional.includes('Hipótese C01'),geral:l.dados_conta.includes('ERP geral'),original:x.leads[0].originais[4]==='Hipótese C01'};});assert.deepEqual(escopoQA,{atual:true,outra:false,geral:true,original:true});pass('leitura de evidencias restrita a campanha ativa no navegador real');
 const blocked=await direct(p,'/functions/v1/estrategia-ia','POST',{tipo:'estrategia',acao:'classificar_lote',briefing_id:approved.data[0].id,revisao:rev,leads:[]});assert.equal(blocked.status,403);
 p.on('dialog',d=>d.accept());await area.getByText('Arquivo de origem, cópias e diagnóstico',{exact:true}).click();
 stage='copia_compartilhada';await area.getByText('Cópias compartilhadas na empresa',{exact:true}).click();
 await button('Salvar cópia na empresa').click();await area.getByText('Cópia versionada salva na empresa.',{exact:true}).waitFor({timeout:60000});
 const copies=await direct(p,'/rest/v1/iad_estrategia_lotes_copias?tenant_id=eq.'+g.tenant+'&select=*');assert.equal(copies.status,200);assert.equal(copies.data.length,1);const cp=copies.data[0];assert.equal(cp.manifesto.linhas,1);assert.equal(cp.criado_por,g.id);
 const invalid=await direct(p,'/rest/v1/iad_estrategia_lotes_copias','POST',{tenant_id:g.tenant,briefing_id:approved.data[0].id,revisao:rev,sha256:'f'.repeat(64),manifesto:{...cp.manifesto,sha256:'f'.repeat(64),partes:[{...cp.manifesto.partes[0],caminho:h.tenant+'/'+cp.manifesto.partes[0].hash+'.txt'}]}});assert.ok(invalid.status>=400);
 const immutable=await direct(p,'/rest/v1/iad_estrategia_lotes_copias?id=eq.'+cp.id,'DELETE');assert.ok(immutable.status>=400);
 const second=await login(origin,g2);const p2=second.page;await p2.locator('nav.tabs a[href="#/estrategia"]').click({timeout:45000});const a2=p2.locator('#iad-estrategia-root');const b2=name=>a2.getByRole('button',{name,exact:true});
 await b2('Central de criação').click();await a2.getByText('Briefing aprovado na revisão vigente',{exact:true}).waitFor({timeout:45000});await a2.getByLabel('Importar CSV de leads').waitFor();
 p2.on('dialog',d=>d.accept());await a2.getByText('Cópias compartilhadas na empresa',{exact:true}).click();await b2('Consultar cópias da empresa').click();await a2.getByText('1 cópia(s) disponível(is) para este briefing.',{exact:true}).waitFor({timeout:45000});
 const details=a2.getByText('Cópias compartilhadas na empresa',{exact:true}).locator('..');if(!await details.evaluate(n=>n.open))await details.locator('summary').click();
 await b2('Recuperar cópia selecionada').click();await a2.getByText('Cópia recuperada integralmente; versão original preservada na empresa.',{exact:true}).waitFor({timeout:60000});await a2.getByText('lote-qa.csv · 1 linhas · 1 perfis válidos · 0 duplicados · 0 inválidos',{exact:true}).waitFor();assert.equal(await b2('Conferir e classificar').isEnabled(),false);
 await second.context.close();pass('copia privada imutavel e recuperacao em outro gestor',{linhas:cp.manifesto.linhas,partes:cp.manifesto.partes.length,sha256:cp.sha256});
 // Preserve the original lot until ephemeral cleanup; no destructive action is necessary.
 for(const canal of ['email','telefone','whatsapp','post','reuniao','consulta','multicanal']){await area.getByLabel('Canal / material',{exact:true}).selectOption(canal);assert.ok(await area.locator('.es-flow button').count()>=5);}
 stage='editorial_real';await area.getByLabel('Canal / material',{exact:true}).selectOption('post');await area.getByLabel('Caracteres exatos',{exact:true}).waitFor({timeout:45000});assert.equal(await area.getByLabel('Caracteres exatos',{exact:true}).inputValue(),'2500');assert.equal(await area.locator('.es-flow button').count(),8);
 await button('Salvar planejamento').click();await area.getByText('Planejamento salvo. Confira as fontes antes da aprovação.',{exact:true}).waitFor({timeout:45000});
 await button('02 · Conferir fontes e evidências').click();await area.getByLabel('Fontes conferidas (URL, data, evidência e contexto)',{exact:true}).fill('Fixture editorial sintética; não publicar.');
 await button('Aprovar planejamento editorial').click();await area.getByText('Planejamento aprovado. Gere o primeiro post.',{exact:true}).waitFor({timeout:45000});
 const editorial=await direct(p,'/rest/v1/iad_estrategia_acoes?tipo=eq.post&conteudo->>editorial_tipo=eq.plano&estado=eq.aprovado&select=*');assert.equal(editorial.status,200);assert.equal(editorial.data.length,1);assert.equal(editorial.data[0].conteudo.briefing_id,approved.data[0].id);assert.equal(editorial.data[0].conteudo.plano.caracteres,2500);
 await button('03 · Gerar primeiro post').click();await button('Gerar primeiro post').waitFor();assert.equal(await button('Gerar primeiro post').isEnabled(),false);
 const deniedPost=await direct(p,'/functions/v1/estrategia-ia','POST',{tipo:'estrategia',acao:'post',campanha:'C01',revisao:rev,briefing_id:approved.data[0].id,roteiro_canal:'post',roteiro_etapa:'criar',objetivo:'Fixture',editorial_operacao:'gerar',post_id:'POST-01',plano_id:editorial.data[0].id});assert.equal(deniedPost.status,403);
 await button('05 · Gerar e revisar os demais').click();await area.getByText('Aprove a amostra antes de gerar os demais.',{exact:true}).waitFor();
 await p.reload({waitUntil:'domcontentloaded'});await p.waitForFunction(id=>window.IADNuvem?.sessao()?.user?.id===id&&window.IADAuth?.atual()?.id===id,g.id,{timeout:45000});await p.locator('nav.tabs a[href="#/estrategia"]').click({timeout:45000});await button('Central de criação').click();await area.getByText('Briefing aprovado na revisão vigente',{exact:true}).waitFor();await area.getByLabel('Canal / material',{exact:true}).selectOption('post');await area.getByText('Plano aprovado · 2500 caracteres · 5 hashtags · imagem 1600×2000',{exact:true}).waitFor({timeout:45000});
 pass('editorial real: plano versionado persistente, oito etapas e bloqueio sem BYOK',{caracteres:2500,hashtags:5,etapas:8});
 await area.getByLabel('Canal / material',{exact:true}).selectOption('linkedin');
 pass('central real, briefing aprovado, CSV local persistente por etapa, canais e bloqueio sem BYOK');
 stage='indicadores';await button('Prospecção e pipeline').click();await button('Consultar indicadores').click();await area.getByText('Indicadores atualizados.').waitFor({timeout:45000});const ind=await direct(p,'/rest/v1/rpc/iad_estrategia_indicadores','POST',{p_tenant:g.tenant,p_dias:90});assert.equal(ind.status,200);assert.equal(ind.data.total,0);const atividade=await direct(p,'/rest/v1/rpc/iad_estrategia_atividade','POST',{p_tenant:g.tenant,p_dias:90});assert.equal(atividade.status,200);assert.equal(atividade.data.atividades_concluidas,0);assert.equal(atividade.data.vendas_fechadas,0);pass('indicadores reais sem IA',{total:ind.data.total,atividades:atividade.data.atividades_concluidas,vendas:atividade.data.vendas_fechadas});
 stage='consumo_real';const qaMaterial={titulo:'Material sintético QA',texto:'Rascunho não enviado',briefing_id:approved.data[0].id,campanha_id:'C01',roteiro_canal:'email',roteiro_etapa:'produzir',consumo_ia:[{provedor:'qa-sintetico',modelo:'fixture',entrada:11,saida:4}]};
 const qaOriginal=await direct(p,'/rest/v1/iad_estrategia_acoes','POST',{tenant_id:g.tenant,revisao:rev,tipo:'email',estado:'rascunho',conteudo:qaMaterial});assert.equal(qaOriginal.status,201);
 const qaAudit=await direct(p,'/rest/v1/iad_estrategia_acoes','POST',{tenant_id:g.tenant,revisao:rev,tipo:'email',estado:'rascunho',conteudo:{...qaMaterial,texto:'Rascunho sintético revisado',auditoria_origem_id:qaOriginal.data[0].id,consumo_ia:[{provedor:'qa-sintetico',modelo:'fixture',entrada:3,saida:1}]}});assert.equal(qaAudit.status,201);
 const qaApproved=await direct(p,'/rest/v1/iad_estrategia_acoes','POST',{tenant_id:g.tenant,revisao:rev,tipo:'email',estado:'aprovado',anterior_id:qaAudit.data[0].id,conteudo:qaAudit.data[0].conteudo});assert.equal(qaApproved.status,201);
 const originalCheck=await direct(p,'/rest/v1/iad_estrategia_acoes?id=eq.'+qaOriginal.data[0].id+'&select=conteudo');assert.equal(originalCheck.data[0].conteudo.texto,qaMaterial.texto);
 const usage=await p.evaluate(async()=>{const rows=await window.IADNuvem.estrategiaDados('listar',{tabela:'acoes',estado:'rascunho',com_consumo_ia:true,select:'id,estado,criado_em,consumo_ia:conteudo->consumo_ia',order:'criado_em.desc,id.desc',limit:100});const {consolidarConsumoMateriais}=await import('/src/estrategia-core.mjs');return consolidarConsumoMateriais(rows);});
 assert.equal(usage.materiais,2);assert.equal(usage.consumo[0].entrada,14);assert.equal(usage.consumo[0].saida,5);pass('rascunho de auditoria preserva original no banco real; consumo sintético sem duplicar aprovacao',{registros:usage.materiais,entrada:14,saida:5});
 stage='indicadores_com_dados';const today=new Date().toISOString().slice(0,10),old=new Date(Date.now()-100*86400000).toISOString().slice(0,10),prefix='qa-'+g.tenant+'-';
 const cont=await direct(p,'/rest/v1/contatos','POST',{tenant_id:g.tenant,id:prefix+'contato',nome:'Contato sintético',dono_id:g.id});assert.equal(cont.status,201,'contatos: '+JSON.stringify(cont.data).slice(0,500));
 const opp=await direct(p,'/rest/v1/oportunidades','POST',[{tenant_id:g.tenant,id:prefix+'ganho',titulo:'Venda sintética',dono_id:g.id,campanha:'C01',criado_em:old,desfecho:{tipo:'ganho',data:today,valorFinal:1250.5}},{tenant_id:g.tenant,id:prefix+'antiga',titulo:'Venda antiga',dono_id:g.id,campanha:'C01',criado_em:old,desfecho:{tipo:'ganho',data:old,valorFinal:999}},{tenant_id:g.tenant,id:prefix+'sem-data',titulo:'Venda sem data válida',dono_id:g.id,campanha:'',criado_em:today,desfecho:{tipo:'ganho',data:'2026-99-99',valorFinal:10}}]);assert.equal(opp.status,201,'oportunidades: '+JSON.stringify(opp.data).slice(0,500));
 const baseTask={tenant_id:g.tenant,dono_id:g.id,titulo:'Atividade sintética',contato_id:prefix+'contato',oportunidade_id:prefix+'ganho',tipo:'Ligar',status:'concluida',concluida_em:today,com_relato:true,sem_registro:false};
 const task=await direct(p,'/rest/v1/tarefas','POST',[{...baseTask,id:prefix+'t1'},{...baseTask,id:prefix+'t2',sem_registro:true},{...baseTask,id:prefix+'t3',concluida_em:old},{...baseTask,id:prefix+'t4',status:'aberta'}]);assert.equal(task.status,201,'tarefas: '+JSON.stringify(task.data).slice(0,500));
 const metric=await direct(p,'/rest/v1/rpc/iad_estrategia_atividade','POST',{p_tenant:g.tenant,p_dias:90});assert.equal(metric.status,200);assert.equal(metric.data.atividades_concluidas,2);assert.equal(metric.data.contatos_com_atividade,1);assert.equal(metric.data.atividades_com_relato,1);assert.equal(metric.data.vendas_fechadas,1);assert.equal(Number(metric.data.valor_final_registrado),1250.5);assert.equal(metric.data.ganhos_sem_data_valida,1);assert.equal(metric.data.atividades_por_campanha[0].campanha,'C01');assert.equal(metric.data.vendas_por_campanha[0].total,1);pass('indicadores conferidos com datas, contatos distintos e vínculo de campanha',{atividades:2,contatos:1,relatos:1,vendas:1,valor:1250.5});
 stage='isolamento';const docs=await direct(p,'/rest/v1/iad_estrategia_documentos?tenant_id=eq.'+g.tenant+'&select=id');assert.equal(docs.data.length,2);const attachments=await direct(p,'/rest/v1/iad_estrategia_anexos?tenant_id=eq.'+g.tenant+'&select=caminho');assert.equal(attachments.data.length,2);
 const dup=await direct(p,'/rest/v1/iad_estrategia_revisoes','POST',{tenant_id:g.tenant,revisao:official.revisao,revisao_base:official.revisao===1?null:official.revisao-1,estado:'rascunho',conteudo:{}});assert.ok(dup.status>=400);pass('revisao duplicada recusada',{http:dup.status});
 const other=await login(origin,h);await other.page.locator('nav.tabs a[href="#/estrategia"]').click({timeout:45000});await other.page.locator('#iad-estrategia-root').getByRole('button',{name:'Atas e conhecimento',exact:true}).waitFor({timeout:45000});
 const cross=await direct(other.page,'/rest/v1/iad_estrategia_documentos?tenant_id=eq.'+g.tenant+'&select=id');assert.ok(cross.status===200&&cross.data.length===0);
 const forbid=await direct(other.page,'/rest/v1/iad_estrategia_documentos','POST',{tenant_id:g.tenant,titulo:'QA tentativa cruzada',texto:'bloqueado'});assert.ok(forbid.status>=400);
 const sd=await direct(other.page,'/storage/v1/object/authenticated/iad-estrategia-privada/'+attachments.data[0].caminho);assert.ok(sd.status>=400);const crossConfig=await direct(other.page,'/rest/v1/rpc/iad_ia_config','POST',{p_tenant:g.tenant});assert.ok(crossConfig.status>=400);const cc=await direct(other.page,'/rest/v1/iad_estrategia_lotes_copias?tenant_id=eq.'+g.tenant+'&select=id');assert.equal(cc.status,200);assert.equal(cc.data.length,0);const cs=await direct(other.page,'/storage/v1/object/authenticated/iad-estrategia-privada/'+cp.manifesto.partes[0].caminho);assert.ok(cs.status>=400);const ci=await direct(other.page,'/rest/v1/rpc/iad_estrategia_atividade','POST',{p_tenant:g.tenant,p_dias:90});assert.ok(ci.status>=400);await other.context.close();pass('isolamento real entre empresas',{leitura:cross.status,escrita:forbid.status,storage:sd.status,config:crossConfig.status});
 const seller=await login(origin,v);await seller.page.locator('nav.tabs').waitFor();assert.equal(await seller.page.locator('nav.tabs a[href="#/estrategia"]').count(),0);await seller.page.evaluate(()=>window.App.ir('#/estrategia'));await seller.page.getByRole('heading',{name:'Acesso restrito',exact:true}).waitFor({timeout:20000});
 const denyIA=await direct(seller.page,'/functions/v1/estrategia-ia','POST',{tipo:'estrategia',acao:'indicadores'});assert.equal(denyIA.status,403);const deny=await direct(seller.page,'/rest/v1/iad_estrategia_documentos?tenant_id=eq.'+g.tenant+'&select=id');assert.ok(deny.status===200&&deny.data.length===0);pass('vendedor sem menu, dados ou IA',{httpIA:denyIA.status});const nc=await direct(seller.page,'/rest/v1/iad_estrategia_lotes_copias?tenant_id=eq.'+g.tenant+'&select=id');assert.equal(nc.status,200);assert.equal(nc.data.length,0);const na=await direct(seller.page,'/rest/v1/rpc/iad_estrategia_atividade','POST',{p_tenant:g.tenant,p_dias:90});assert.ok(na.status>=400);await seller.context.close();await manager.context.close();report.success=true;
}catch(e){report.success=false;report.failure={stage,message:String(e?.message||e).slice(0,500)};console.error('FAIL '+JSON.stringify(report.failure));if(page){const s=await page.locator('#iad-estrategia-root [data-es-status]').textContent({timeout:1000}).catch(()=>null);if(s)console.error('status '+String(s).slice(0,300));}}
finally{
 await browser?.close();if(server)await new Promise(r=>server.close(r));if(dir)await rm(dir,{recursive:true,force:true});
 if(started)try{const d=await qa('limpar');report.cleanup=d;pass('limpeza de fixtures',d);}catch(e){report.success=false;report.cleanup={limpeza:false,error:String(e?.message||e).slice(0,220)};}
 await writeFile('estrategia-homolog-real.json',JSON.stringify(report,null,2));console.log('RESULTADO '+JSON.stringify(report));if(!report.success)process.exitCode=1;
}
