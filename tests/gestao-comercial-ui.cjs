'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const app=fs.readFileSync('src/app.js','utf8'),views=fs.readFileSync('src/views.js','utf8');assert.match(app,/const ROTAS = \[\s*\{ hash: '#\/gestao-comercial'/);assert.match(app,/ROTAS.find\(r=>r.hash==='#\/hoje'\)/);assert.match(views,/class="gc-page"/);
 const browser=await chromium.launch({headless:true});try{
 const page=await browser.newPage({viewport:{width:1500,height:900}}),errors=[];
 page.on('pageerror',x=>errors.push(x.message));page.on('dialog',d=>d.accept());
 await page.setContent('<main class="gc-page"><div id="mega-admin" data-modo="lh"></div></main>');
 for(const path of ['assets/styles.css','assets/paleta-acp.css'])await page.addStyleTag({path});
 await page.evaluate(()=>{
 const fixture=[{entrega_id:'r1',destino:null,recebido_em:'2026-12-22T10:00:00Z',dados:{nome:'Contato <script>',operador:'SDR teste',cargo:'Controller',empresa:'Indústria teste',campanha:'C01',resposta:'Resposta real da fixture'}},{entrega_id:'r2',destino:'u1',recebido_em:'2026-12-22T11:00:00Z',dados:{nome:'Contato dois',empresa:'Conta dois',resposta:'Segunda resposta'}}];
 window.qaCalls=[];window.qaRows=fixture;window.qaMode='ok';window.qaTenant='gass';window.qaLegacyReads=0;window.qaLegacyImports=0;window.qaLegacyFail=false;window.qaFilaImports=[];
 window.IADAuth={atual:()=>({tenantId:'gass',papel:'admin'}),ehGestor:()=>true,ehAdmin:()=>true,filtros:()=>({tenant:'gass'})};
 window.IADNuvem={sessao:()=>({user:{id:'admin'}}),empresasParaFinders:async()=>[{id:'gass',nome:'Gass System'},{id:'bio',nome:'Bio Water Care'}],equipeComercial:async()=>[{id:'u1',nome:'Gestor teste',papel:'gestor',ativo:true}],chamarFuncao:async(n,p)=>{qaCalls.push([n,p]);return qaMode==='ok'?{recebimento:{estado:'ok',confirmados:2}}:{recebimento:{estado:'erro'}}},gestaoRPC:async(n,p)=>{qaCalls.push([n,p]);if(n==='iad_conexoes')return p.p_tenant==='bio'?[]:[{id:'user',nome:'Ponte gestor',escopo:'usuario',canal:'lh',ativo:true,tem_segredo:true},{id:'corp',nome:'Ponte corporativa LH',escopo:'empresa',canal:'lh',ativo:true,tem_segredo:true}];if(n==='iad_lh_fila')return p.p_conexao==='corp'?qaRows:[];if(n==='iad_lh_conexoes_importaveis')return p.p_tenant==='gass'?[{id:'corp',nome:'Ponte corporativa LH',pendentes:2}]:[];if(n==='iad_lh_distribuir'){qaRows[0].destino=p.p_destino;return {estado:'ok'}};if(n==='iad_lh_webhook')return {estado:'ok',url:'https://example.invalid/fixture'};throw Error(n);}};
 window.IADUI={esc:s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;'),formulario:(title,fields,initial,fn)=>fn({destino:'u1'})};window.IADIntegracoes={normalizar:x=>x,empresaAtual:()=>qaTenant,configurada:()=>qaTenant==='bio',buscar:async origem=>{assertLegacyScope();qaLegacyReads++;if(qaLegacyFail)throw Error('Ponte indisponível na fixture');return [{nome:'Contato Bio QA <script>',empresa:'Empresa Bio QA',cargo:'Gerente',resposta:'Resposta QA',operador:'SDR QA',campanha:'BIO QA'}];}};function assertLegacyScope(){if(qaTenant!=='bio')throw Error('Escopo indevido');}window.App={importarFilaLH:conexao=>qaFilaImports.push(conexao),importarLeads:origem=>{assertLegacyScope();if(origem!=='lh')throw Error('Origem errada');qaLegacyImports++;}};window.IADLHBriefing={classify:()=>({priority:'A'})};window.IADCarregarOpcional=async()=>{};Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.qaCopied=t;}}});
 });
 await page.addScriptTag({path:'src/mega-admin.js'});await page.evaluate(()=>IADMegaAdmin.pintar());
 await page.locator('select[name=conexao]').waitFor();assert.equal(await page.locator('select[name=conexao]').inputValue(),'');assert.equal(await page.getByRole('button',{name:'Receber da ponte',exact:true}).isEnabled(),false);await page.locator('select[name=conexao]').selectOption('corp');await page.getByText('Contato <script>',{exact:true}).waitFor();assert.equal(await page.locator('select[name=conexao]').inputValue(),'corp');assert.equal(await page.locator('[data-gc-kpi=pagina]').textContent(),'2');assert.equal(await page.locator('[data-gc-kpi=pendentes]').textContent(),'1');assert.equal(await page.locator('[data-gc-kpi=distribuidos]').textContent(),'1');assert.equal(await page.evaluate(()=>qaCalls.filter(x=>x[0]==='lh-conexao').length),0);
 await page.getByRole('button',{name:'Revisar e importar',exact:true}).click();assert.deepEqual(await page.evaluate(()=>qaFilaImports),['corp']);assert.ok(await page.getByRole('button',{name:'Receber da ponte',exact:true}).getAttribute('data-ajuda'));await page.getByRole('button',{name:'Copiar webhook',exact:true}).click();assert.equal(await page.evaluate(()=>qaCopied),'https://example.invalid/fixture');assert.equal(await page.evaluate(()=>qaCalls.find(x=>x[0]==='iad_lh_webhook')[1].p_conexao),'corp');
 await page.getByRole('button',{name:'Receber da ponte',exact:true}).click();await page.getByText('Recebimento confirmado: 2 entrega(s).',{exact:true}).waitFor();await page.getByRole('button',{name:'Distribuir',exact:true}).first().click();await page.waitForFunction(()=>document.querySelector('[data-gc-kpi=pendentes]').textContent==='0');
 assert.ok(await page.evaluate(()=>qaCalls.some(x=>x[0]==='iad_lh_distribuir'&&x[1].p_anterior===null&&x[1].p_tenant==='gass')));
 await page.evaluate(()=>qaMode='erro');await page.getByRole('button',{name:'Receber da ponte',exact:true}).click();await page.getByText('Recebimento não confirmado. Consulte a fila antes de tentar novamente.',{exact:true}).waitFor();assert.equal(await page.locator('[data-gc-kpi=pagina]').textContent(),'—');
 await page.locator('select[name=conexao]').selectOption('user');await page.getByText('Nenhum recebimento nesta página.',{exact:true}).waitFor();
 for(const width of [1500,1024,390]){await page.setViewportSize({width,height:900});await page.locator('select[name=conexao]').selectOption('corp');await page.getByText('Contato <script>',{exact:true}).waitFor();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'overflow '+width);await page.locator('select[name=conexao]').selectOption('user');await page.getByText('Nenhum recebimento nesta página.',{exact:true}).waitFor();}
 await page.locator('[data-empresa]').selectOption('bio');await page.getByText('Nenhuma fila disponível. Configure a conexão em Acessos e conexões.',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Receber da ponte',exact:true}).isEnabled(),false);assert.equal(await page.evaluate(()=>qaLegacyReads),0);
 await page.evaluate(()=>{qaTenant='bio';IADMegaAdmin.pintar();});
 await page.locator('[data-empresa]').selectOption('bio');
 await page.getByRole('heading',{name:'Recebimentos do Linked Helper',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Buscar e revisar respostas',exact:true}).isEnabled(),true);
 await page.getByRole('button',{name:'Consultar respostas da ponte',exact:true}).click();
 await page.getByText('Contato Bio QA <script>',{exact:true}).waitFor();
 assert.equal(await page.locator('[data-gc-kpi=pagina]').textContent(),'1');
 await page.getByRole('button',{name:'Buscar e revisar respostas',exact:true}).click();
 assert.equal(await page.evaluate(()=>qaLegacyImports),1);
 await page.evaluate(()=>qaLegacyFail=true);await page.getByRole('button',{name:'Consultar respostas da ponte',exact:true}).click();
 await page.getByText('Não foi possível consultar a ponte: Ponte indisponível na fixture',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Buscar e revisar respostas',exact:true}).isEnabled(),true);
 await page.locator('[data-empresa]').selectOption('gass');await page.locator('select[name=conexao]').selectOption('corp');await page.getByText('Contato <script>',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Revisar e importar',exact:true}).isEnabled(),false);
 assert.equal(await page.getByText('Contato Bio QA <script>',{exact:true}).count(),0);assert.equal(await page.evaluate(()=>qaLegacyReads),2);assert.deepEqual(errors,[]);
 // Vendedor: somente carteira autorizada, sem gestão administrativa.
 await page.evaluate(()=>{qaTenant='gass';IADAuth.atual=()=>({tenantId:'gass',papel:'usuario'});IADAuth.ehGestor=()=>false;IADNuvem.sessao=()=>({user:{id:'u1'}});document.getElementById('mega-admin').dataset.modo='recebimentos-pessoais';IADMegaAdmin.pintar();});
 await page.getByRole('heading',{name:'Respostas da sua carteira'}).waitFor();assert.equal(await page.locator('[data-empresa]').count(),0);assert.equal(await page.getByRole('button',{name:'Distribuir',exact:true}).count(),0);
 await page.getByRole('button',{name:'Revisar e importar',exact:true}).click();assert.equal(await page.evaluate(()=>qaFilaImports.length),2);
 console.log('PASS: escolha explícita de conexão, importação autorizada, ponte legada, carteira pessoal, help, isolamento e responsividade (backend simulado).');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
