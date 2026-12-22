'use strict';
const assert=require('node:assert/strict'), crypto=require('node:crypto'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const base=process.env.API_URL,anon=process.env.ANON_KEY,service=process.env.SERVICE_ROLE_KEY;
assert.match(base,/^http:\/\/(127\.0\.0\.1|localhost):54321$/);assert.ok(anon&&service);
const password='FixturePortal!'+crypto.randomUUID();
async function call(p,method,key,body){const r=await fetch(base+p,{method,headers:{apikey:key===service?service:anon,authorization:'Bearer '+key,'content-type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json().catch(()=>null)};}
async function ok(p,method,key,body){const r=await call(p,method,key,body);assert.ok(r.status<300,p.split('?')[0]+' HTTP '+r.status+' '+JSON.stringify(r.data).slice(0,300));return r.data;}
const rpc=(n,key,p)=>ok('/rest/v1/rpc/'+n,'POST',key,p);
async function login(email){return (await ok('/auth/v1/token?grant_type=password','POST',anon,{email,password})).access_token;}
const email=()=>crypto.randomUUID()+'@example.test';
async function internal(tenant,papel){const e=email();await ok('/rest/v1/convites','POST',service,{email:e,tenant_id:tenant,papel,nome:papel});const u=await ok('/auth/v1/admin/users','POST',service,{email:e,password,email_confirm:true});return {id:u.id,token:await login(e)};}
async function main(){
 const tenants=await ok('/rest/v1/tenants','POST',service,[{nome:'Finder real A',ativo:true},{nome:'Finder real B',ativo:true}]);const [a,b]=tenants.map(x=>x.id);
 const g=await internal(a,'gestor'),h=await internal(b,'gestor'),v=await internal(a,'usuario'),ad=await internal(a,'admin');
 const ownG=await rpc('iad_conexoes',g.token,{p_tenant:a});assert.equal(ownG.filter(r=>r.canal==='lh'&&r.escopo==='empresa'&&r.tem_segredo).length,1);const bridgeG=ownG.find(r=>r.canal==='lh'&&r.escopo==='empresa');assert.ok(bridgeG?.tem_segredo);assert.equal(ownG.filter(r=>r.canal==='lh'&&r.escopo==='usuario').length,0);
 const ownH=await rpc('iad_conexoes',h.token,{p_tenant:b});const bridgeH=ownH.find(r=>r.canal==='lh'&&r.escopo==='empresa');assert.ok(bridgeH?.tem_segredo);assert.equal(ownH.filter(r=>r.canal==='lh'&&r.escopo==='usuario').length,0);assert.notEqual(bridgeG.id,bridgeH.id);
 const webhookG=await rpc('iad_lh_webhook',g.token,{p_tenant:a,p_conexao:bridgeG.id});assert.equal(webhookG.estado,'ok');assert.match(webhookG.url,/&k=iad1_w_[a-f0-9]{64}$/);
 assert.ok((await call('/rest/v1/rpc/iad_lh_webhook','POST',v.token,{p_tenant:a,p_conexao:bridgeG.id})).status>=400);
 const f=await ok('/rest/v1/finders','POST',g.token,{tenant_id:a,tipo:'PJ',nome:'Parceiro A'}),fb=await ok('/rest/v1/finders','POST',h.token,{tenant_id:b,tipo:'PF',nome:'Parceiro B'});
 assert.equal((await rpc('iad_equipe_comercial',g.token,{p_tenant:a})).length,2);
 assert.equal((await rpc('iad_equipe_comercial',ad.token,{p_tenant:b})).length,1);
 const fa=f[0].id,other=fb[0].id,ea=email(),eb=email();
 assert.equal((await rpc('iad_reservar_finder',g.token,{p_tenant:a,p_finder:fa,p_email:ea,p_nome:'Representante A'})).estado,'ok');
 assert.equal((await rpc('iad_reservar_finder',h.token,{p_tenant:b,p_finder:other,p_email:eb,p_nome:'Representante B'})).estado,'ok');
 // Real GoTrue user creation with confirmation simulated by the administrator in a disposable instance.
 const u=await ok('/auth/v1/admin/users','POST',service,{email:ea,password,email_confirm:true});
 const x=await ok('/auth/v1/admin/users','POST',service,{email:eb,password,email_confirm:true});
 const ut=await login(ea),xt=await login(eb);
 const own=await ok('/rest/v1/perfis?select=papel,ativo,tenant_id&id=eq.'+u.id,'GET',ut);
 assert.deepEqual(own,[{papel:'finder',ativo:false,tenant_id:null}]);
 assert.equal((await call('/rest/v1/rpc/iad_finder_portal','POST',v.token,{p_offset:0})).status>=400,true);
 const account='fixture-'+crypto.randomUUID();
 await ok('/rest/v1/contas','POST',service,{id:account,tenant_id:a,dono_id:v.id,nome:'Conta do vendedor'});
 assert.equal((await ok('/rest/v1/contas?select=id&id=eq.'+account,'GET',ut)).length,0);
 const server=http.createServer((req,res)=>{const p=new URL(req.url,'http://localhost').pathname;
  if(p==='/src/config.js'){res.setHeader('Content-Type','application/javascript');res.end('window.IADConfig='+JSON.stringify({supabase:{url:base,chave:anon}}));return;}
  if(!['/finder.html','/src/finder-portal.js','/src/integracoes.js','/src/lh-briefing.js'].includes(p)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',p.endsWith('.js')?'application/javascript':'text/html; charset=utf-8');res.end(fs.readFileSync(path.join(process.cwd(),p.slice(1))));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({headless:true});const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port+'/finder.html');
  await page.locator('#acesso [name=email]').fill(ea);await page.locator('#acesso [name=senha]').fill(password);
  const start=Date.now();await page.getByRole('button',{name:'Entrar',exact:true}).click();await page.locator('#painel').waitFor({state:'visible',timeout:15000});const loginMs=Date.now()-start;
  await page.getByRole('button',{name:'Gerenciar conexões'}).click();await page.locator('#conexoes').waitFor({state:'visible'});
  await page.locator('#conexao-form [name=nome]').fill('Ponte Finder fixture');await page.getByRole('button',{name:'Salvar conexão'}).click();
  await page.locator('#conexoes-status').filter({hasText:'Configuração gravada'}).waitFor();
  const cn=await rpc('iad_conexoes',ut,{p_tenant:a});assert.equal(cn.length,1);assert.equal(cn[0].responsavel,fa);assert.equal(cn[0].escopo,'finder');assert.equal(cn[0].tem_segredo,true);assert.ok(!JSON.stringify(cn).includes('iad1_r_'));assert.ok(!JSON.stringify(cn).includes('iad1_w_'));
  const webhookF=await rpc('iad_lh_webhook',ut,{p_tenant:a,p_conexao:cn[0].id});assert.equal(webhookF.estado,'ok');assert.match(webhookF.url,/&k=iad1_w_[a-f0-9]{64}$/);assert.notEqual(webhookF.url.split('&k=')[1],webhookG.url.split('&k=')[1]);
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__fixtureCopied=value;}}}));await page.getByRole('button',{name:'Copiar webhook LH'}).click();await page.locator('#conexoes-status').filter({hasText:'Webhook copiado'}).waitFor();assert.equal(await page.evaluate(()=>window.__fixtureCopied===undefined?false:/&k=iad1_w_[a-f0-9]{64}$/.test(window.__fixtureCopied)),true);
  assert.equal((await rpc('iad_conexoes',xt,{p_tenant:a})).length,0);
  assert.equal((await rpc('iad_conexoes',v.token,{p_tenant:a})).length,0);
  assert.equal((await rpc('iad_conexao_salvar',v.token,{p_id:null,p_tenant:a,p_escopo:'usuario',p_responsavel:v.id,p_canal:'lh',p_nome:'Vendedor fixture',p_config:{},p_segredo:null,p_ativo:true})).estado,'ok');
  assert.equal((await rpc('iad_conexoes',v.token,{p_tenant:a})).length,1);assert.equal((await rpc('iad_conexoes',ut,{p_tenant:a})).length,1);
  const fixture={id:'finder-fixture-lh',dados:{full_name:'Contato LH fixture',company_name:'Empresa LH fixture',campaign_name:'Campanha fixture'}};
  assert.equal((await rpc('iad_lh_registrar_entradas',service,{p_usuario:u.id,p_conexao:cn[0].id,p_itens:[fixture]})).confirmados,1);
  assert.equal((await rpc('iad_finder_fila',g.token,{p_tenant:a,p_offset:0})).length,0);
  await page.getByRole('button',{name:'Consultar carteira',exact:true}).click();
  const item=page.locator('#carteira-lista details').filter({hasText:'Contato LH fixture'});await item.waitFor();await item.locator('summary').click();
  await item.getByLabel('Observações próprias').fill('Nota de carteira própria');await item.getByLabel('Próxima tarefa / compromisso').fill('Qualificar contato');await item.getByLabel('Destino').selectOption('pipeline');await item.getByRole('button',{name:'Salvar revisão'}).click();
  await page.locator('#carteira-lista summary').filter({hasText:'pipeline'}).waitFor();
  const ownWallet=await rpc('iad_finder_carteira_lh',ut,{p_etapa:'pipeline',p_offset:0});assert.equal(ownWallet.length,1);assert.equal(ownWallet[0].notas,'Nota de carteira própria');
  assert.equal((await rpc('iad_finder_carteira_lh',xt,{p_etapa:'todas',p_offset:0})).length,0);
  assert.equal((await rpc('iad_finder_fila',g.token,{p_tenant:a,p_offset:0})).length,0);
  const mail=(await rpc('iad_finder_email_salvar',ut,{p_endereco:'finder-fixture@example.test',p_nome:'Finder fixture'})).id;
  await ok('/rest/v1/caixas_email?id=eq.'+mail,'PATCH',service,{senha_em:new Date().toISOString()});
  await page.getByRole('button',{name:'Consultar caixas',exact:true}).click();await page.getByRole('button',{name:'Habilitar envio',exact:true}).click();
  await page.getByRole('button',{name:'Desativar envio',exact:true}).waitFor();
  await page.locator('#mail-compose summary').click();await page.locator('#mail-enviar [name=para]').fill('recipient@example.test');await page.locator('#mail-enviar [name=assunto]').fill('Proposta fixture');await page.locator('#mail-enviar [name=corpo]').fill('Histórico por e-mail fixture');
  page.once('dialog',dlg=>dlg.accept());await page.getByRole('button',{name:'Confirmar envio',exact:true}).click();
  const emailItem=page.locator('#mail-lista details').filter({hasText:'Proposta fixture'});await emailItem.waitFor();await emailItem.locator('summary').click();
  const mailrows=await rpc('iad_finder_emails',ut,{p_offset:0});assert.equal(mailrows.length,1);assert.equal(mailrows[0].estado,'fila');assert.equal((await rpc('iad_finder_emails',xt,{p_offset:0})).length,0);
  await emailItem.getByRole('button',{name:'Vincular à carteira'}).click();await page.locator('#vinculo-dialog').waitFor({state:'visible'});await page.locator('#vinculo-busca [name=busca]').fill('Contato LH fixture');await page.locator('#vinculo-busca button').click();await page.locator('#vinculo-op option').waitFor({state:'attached'});await page.locator('#vinculo-op').selectOption('0');await page.getByRole('button',{name:'Confirmar vínculo'}).click();await page.locator('#vinculo-status').filter({hasText:'Vínculo gravado'}).waitFor();await page.getByRole('button',{name:'Cancelar',exact:true}).click();
  const wa='fixture-'+crypto.randomUUID();await ok('/rest/v1/whatsapp_numeros','POST',service,{phone_number_id:wa,tenant_id:a,waba_id:'fixture-waba',numero:'5511990000000',ativo:true});
  assert.equal((await rpc('iad_whatsapp_titular_salvar',g.token,{p_tenant:a,p_numero:wa,p_dono_anterior:null,p_finder_anterior:null,p_dono:null,p_finder:fa})).estado,'ok');
  const waMsg={id:'wa-'+crypto.randomUUID(),phone_number_id:wa,waba_id:'fixture-waba',telefone:'5511991111111',telefone_curto:'91111111',nome_exibicao:'Contato fixture',direcao:'entrada',origem:'api',tipo:'text',texto:'Histórico WA fixture',midia_id:'',enviada_em:new Date().toISOString(),lida:false};
  assert.equal((await rpc('iad_whatsapp_receber',service,{p_linhas:[waMsg]})).roteadas,1);
  await page.getByRole('button',{name:'Consultar mensagens',exact:true}).click();const waItem=page.locator('#wa-lista details').filter({hasText:'5511991111111'});await waItem.waitFor();await waItem.locator('summary').click();await waItem.getByRole('button',{name:'Vincular à carteira'}).click();await page.locator('#vinculo-busca [name=busca]').fill('Contato LH fixture');await page.locator('#vinculo-busca button').click();await page.locator('#vinculo-op option').waitFor({state:'attached'});await page.locator('#vinculo-op').selectOption('0');await page.getByRole('button',{name:'Confirmar vínculo'}).click();await page.locator('#vinculo-status').filter({hasText:'Vínculo gravado'}).waitFor();await page.getByRole('button',{name:'Cancelar',exact:true}).click();
  assert.equal((await rpc('iad_finder_whatsapp',xt,{p_offset:0})).length,0);
  await item.locator('summary').click();await item.getByRole('button',{name:'Histórico de e-mail e WhatsApp'}).click();await item.locator('summary').filter({hasText:'Proposta fixture'}).waitFor();await item.locator('summary').filter({hasText:'whatsapp'}).waitFor();
  assert.equal((await rpc('iad_finder_carteira_mensagens',ut,{p_conexao:cn[0].id,p_entrega:fixture.id,p_offset:0})).length,2);
  page.once('dialog',dlg=>dlg.accept());await item.getByRole('button',{name:'Encaminhar ao gestor'}).click();
  await page.locator('#carteira-lista summary').filter({hasText:'Encaminhada'}).waitFor();
  assert.equal((await rpc('iad_finder_fila',g.token,{p_tenant:a,p_offset:0})).length,1);
  assert.equal((await rpc('iad_finder_carteira_lh',ut,{p_etapa:'pipeline',p_offset:0})).length,1);
  await page.locator('#entrada [name=titulo]').fill('Negócio real sintético');await page.locator('#entrada [name=empresa]').fill('Conta do vendedor');await page.locator('#entrada [name=notas]').fill('Histórico de teste');await page.getByRole('button',{name:'Enviar ao gestor'}).click();await page.getByRole('cell',{name:'Negócio real sintético'}).waitFor();
  const queue=await rpc('iad_finder_fila',g.token,{p_tenant:a,p_offset:0});assert.equal(queue.length,2);const manual=queue.find(q=>q.titulo==='Negócio real sintético');assert.equal(manual.finder_id,fa);
  assert.equal((await rpc('iad_finder_fila',h.token,{p_tenant:a,p_offset:0})).length,0);
  assert.equal((await rpc('iad_finder_portal',xt,{p_offset:0})).entradas.length,0);
  const req={p_tenant:a,p_id:manual.id,p_conta:account,p_dono:v.id};
  const op=await rpc('iad_finder_aceitar',g.token,req);assert.equal(op.estado,'ok');assert.equal((await rpc('iad_finder_aceitar',g.token,req)).oportunidade_id,op.oportunidade_id);
  const saved=await ok('/rest/v1/oportunidades?select=id,dono_id,notas&id=eq.'+op.oportunidade_id,'GET',v.token);assert.equal(saved.length,1);assert.equal(saved[0].dono_id,v.id);assert.match(saved[0].notas,/Histórico de teste/);
  assert.equal((await ok('/rest/v1/oportunidades?select=id&id=eq.'+op.oportunidade_id,'GET',ut)).length,0);
  await page.reload();await page.locator('#acesso [name=email]').fill(ea);await page.locator('#acesso [name=senha]').fill(password);await page.getByRole('button',{name:'Entrar',exact:true}).click();await page.getByRole('cell',{name:'Aceita pelo gestor'}).waitFor();
  await rpc('iad_finder_bloquear',g.token,{p_tenant:a,p_usuario:u.id,p_ativo:false});assert.ok((await call('/rest/v1/rpc/iad_finder_portal','POST',ut,{p_offset:0})).status>=400);
  assert.deepEqual(errors,[]);console.log('MEGA_PORTAL_REAL_PASS '+JSON.stringify({roles:4,users:6,tenants:2,loginMs,realGoTrue:true,realPostgREST:true,chromium:true,acceptReplay:true,blockedToken:true,finderOwnConnection:true,sellerOwnConnection:true,secretNotExposed:true,finderDirectWallet:true,voluntaryForward:true,finderMailQueue:true,finderMailLink:true,finderWhatsAppLink:true,externalSmtp:false,externalMeta:false,production:false}));
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
