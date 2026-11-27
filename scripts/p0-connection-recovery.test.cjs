const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const viewsSource=fs.readFileSync(path.join(__dirname,'../src/views.js'),'utf8');
const appSource=fs.readFileSync(path.join(__dirname,'../src/app.js'),'utf8');
const official={url:'https://drhonmdffhnwamwzynrs.supabase.co',chave:'sb_publishable_test_public'};
const foreign={url:'https://outro-projeto.supabase.co',chave:'sb_publishable_other_public'};

function renderError(config,hostname='www.iadcrm.com.br',motivo='Não foi possível falar com o servidor.'){
 const win={
   IADPlaybook:{DIMENSOES:[],NIVEIS_DA_ESCADA:[],ETAPAS:[],CANAIS:[],FORCAS:[],FAIXAS_POTENCIAL:[],PAPEIS:[]},IADStore:{},IADEngine:{},
   IADUI:{esc:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;')},
   IADConfig:{supabase:official},IADNuvem:{config:()=>config},
   location:{hostname}
 };
 vm.runInNewContext(viewsSource,{window:win,URL,Date});
 assert.equal(typeof win.IADViews?.semServidor,'function','view needs to export semServidor');
 return win.IADViews.semServidor(motivo);
}

function actions(options={}){
 const target={textContent:'',isConnected:true};
 const state={saved:[],alerts:[],confirms:0,reloads:0,requestUrls:[]};
 const base=options.base||official;
 const current=options.current||foreign;
 const N={
  config:()=>current,
  salvarConfig:o=>state.saved.push(o),
  diagnosticoPendenciasCAS:()=>options.cas||{disponivel:true,quantidade:0}
 };
 const glob={
  IADConfig:{supabase:base},IADNuvem:N,
  IADSincronia:{estado:()=>options.sync||{naFila:false}},
  location:{hostname:options.hostname||'www.iadcrm.com.br'}
 };
 const start=appSource.indexOf('    diagnosticarConexao: async function () {');
 const end=appSource.indexOf('    configurarNuvem: function () {',start);
 assert.ok(start>0&&end>start,'App connection actions not found');
 const fragment=appSource.slice(start,end);
 const ctx={
   global:glob,document:{getElementById:id=>id==='diagnostico-conexao'?target:null},
   fetch:async (url,request)=>{state.requestUrls.push({url,request});if(options.failFetch)throw Error('network error');return {status:200};},
   U:{confirmar:()=>{state.confirms++;return options.confirm!==false;}},
   alert:text=>state.alerts.push(text),
   location:{reload:()=>{state.reloads++;}},
   URL
 };
 const app=vm.runInNewContext('({'+fragment+'})',ctx);
 return {app,state,target};
}

test('tela sem servidor exibe diagnóstico e alerta somente em caso de configuração divergente',()=>{
 const different=renderError(foreign);
 assert.match(different,/Diagnosticar conexão/);
 assert.match(different,/configuração do Supabase diferente da oficial/);
 assert.match(different,/Usar servidor oficial com confirmação/);
 assert.doesNotMatch(different,/sb_publishable_/);
 const original=renderError(official);
 assert.match(original,/Diagnosticar conexão/);
 assert.doesNotMatch(original,/Usar servidor oficial com confirmação/);
 const otherDomain=renderError(foreign,'localhost');
 assert.doesNotMatch(otherDomain,/Usar servidor oficial com confirmação/);
});

test('tela CAS mantém suas ações próprias e não oferece troca de servidor',()=>{
 const html=renderError(foreign,'www.iadcrm.com.br','CAS: 3 edições pendentes');
 assert.match(html,/Salvar cópia das edições/);
 assert.doesNotMatch(html,/Usar servidor oficial com confirmação/);
});

test('diagnóstico é só GET de health oficial, sem token, dados do CRM ou mutação',async()=>{
 const {app,state,target}=actions();
 await app.diagnosticarConexao();
 assert.equal(state.requestUrls.length,1);
 assert.equal(state.requestUrls[0].url,official.url+'/auth/v1/health');
 assert.equal(state.requestUrls[0].request.method,'GET');
 assert.equal(state.requestUrls[0].request.headers.apikey,official.chave);
 assert.equal(state.saved.length,0);
 assert.match(target.textContent,/HTTP 200/);
 assert.match(target.textContent,/não usa integralmente a configuração oficial/i);
 assert.doesNotMatch(target.textContent,/sb_publishable_/);
});

test('erro de rede no próprio navegador é informado sem mexer em dados',async()=>{
 const {app,state,target}=actions({failFetch:true});
 await app.diagnosticarConexao();
 assert.match(target.textContent,/não conseguiu concluir a consulta oficial/i);
 assert.equal(state.saved.length,0);
});

test('não restaura configuração se houver edições CAS não confirmadas',()=>{
 const {app,state}=actions({cas:{disponivel:true,quantidade:4}});
 app.restaurarConexaoOficial();
 assert.equal(state.saved.length,0);
 assert.equal(state.confirms,0);
 assert.equal(state.reloads,0);
 assert.match(state.alerts.join(' '),/edições ainda não confirmadas/i);
});

test('não restaura se diagnóstico CAS indisponível, fila ativa ou domínio errado',()=>{
 for(const opts of [
  {cas:{disponivel:false,quantidade:null}},
  {sync:{naFila:true}},
  {hostname:'exemplo.com'}
 ]){
  const {app,state}=actions(opts);
  app.restaurarConexaoOficial();
  assert.equal(state.saved.length,0);
  assert.equal(state.reloads,0);
 }
});

test('restaura SOMENTE endereço e chave pública após consentimento, sem apagar dados',()=>{
 const {app,state}=actions({confirm:true});
 app.restaurarConexaoOficial();
 assert.equal(state.confirms,1);
 assert.deepEqual(JSON.parse(JSON.stringify(state.saved[0])),official);
 assert.equal(state.saved.length,1);
 assert.equal(state.reloads,1);
 const declined=actions({confirm:false});
 declined.app.restaurarConexaoOficial();
 assert.equal(declined.state.saved.length,0);
});

test('arquivos não contêm comando de limpeza de sessão ou Store no fluxo da recuperação',()=>{
 const begin=appSource.indexOf('    restaurarConexaoOficial: function () {');
 const end=appSource.indexOf('    configurarNuvem: function () {',begin);
 const fragment=appSource.slice(begin,end);
 assert.doesNotMatch(fragment,/localStorage\.clear|removeItem|Store\.limpar|descartar|sessionStorage\.clear/i);
 assert.match(fragment,/diagnosticoPendenciasCAS/);
 assert.match(fragment,/N\.salvarConfig/);
});
