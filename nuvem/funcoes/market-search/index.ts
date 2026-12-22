/* RI-M01 /market-search — consulta MANUAL read-only, sem credenciais no browser.
 * A funcao nao cria/atualiza contas, contatos nem oportunidades.
 * Reutiliza IA_CHAVE_OPENAI e IA_CHAVE_ANTHROPIC de servidor; nenhuma API de leads obrigatoria.
 * verify_jwt=false no gateway, porque o OPTIONS precisa atravessar o CORS;
 * o JWT da pessoa e validado explicitamente pelo Auth REST antes da consulta.
 */
const ORIGINS=new Set(['https://www.iadcrm.com.br','https://iadcrm.com.br','https://maiaalex2306.github.io']);
function headers(origin){return {'content-type':'application/json','Access-Control-Allow-Origin':ORIGINS.has(origin)?origin:'https://www.iadcrm.com.br','Access-Control-Allow-Methods':'POST,OPTIONS','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Vary':'Origin','Cache-Control':'no-store'};}
function output(body,status,origin){return new Response(JSON.stringify(body),{status,headers:headers(origin)});}
const str=(v,n=120)=>typeof v==='string'?v.trim().slice(0,n):'';
const digits=v=>String(v??'').replace(/\D/g,'');
function number(v,max=1e12){if(v===null||v===undefined||v==='')return null;const n=Number(v);if(!Number.isSafeInteger(n)||n<0||n>max)throw Error('Faixa numerica invalida');return n;}
// Allowed catalog keys; labels for segments are independently authorized
// through the tenant-scoped segmentos table before any paid provider call.
const UF_IBGE={AC:12,AL:27,AP:16,AM:13,BA:29,CE:23,DF:53,ES:32,GO:52,MA:21,MT:51,MS:50,MG:31,PA:15,PB:25,PR:41,PE:26,PI:22,RJ:33,RN:24,RS:43,RO:11,RR:14,SC:42,SP:35,SE:28,TO:17};
const MARKET_DDDS=new Set([11,12,13,14,15,16,17,18,19,21,22,24,27,28,31,32,33,34,35,37,38,41,42,43,44,45,46,47,48,49,51,53,54,55,61,62,63,64,65,66,67,68,69,71,73,74,75,77,79,81,82,83,84,85,86,87,88,89,91,92,93,94,95,96,97,98,99].map(String));
const BAND_LIMITS={ '0_10':[0,10],'11_100':[11,100],'101_200':[101,200],'201_500':[201,500],'501_1000':[501,1000],'1001_5000':[1001,5000],'5001_10000':[5001,10000],'10001_plus':[10001,null] };
function boundedList(value,name,max,map){
 if(value===undefined||value===null)return [];
 if(!Array.isArray(value)||value.length>max)throw Error(name+' invalido');
 const mapped=value.map(map);
 if(mapped.some(v=>v===null||v===''))throw Error(name+' invalido');
 return [...new Map(mapped.map(x=>[typeof x==='string'?x:JSON.stringify(x),x])).values()];
}
function filters(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Filtros ausentes');
 const uf=str(raw.uf,2).toUpperCase(),cidade=str(raw.cidade),regiao=str(raw.regiao),ddd=digits(raw.ddd).replace(/^0+(?=\d)/,''),segmento=str(raw.segmento),cnae=digits(raw.cnae).slice(0,7),porte=str(raw.porte,40);
 if(uf&&!Object.hasOwn(UF_IBGE,uf))throw Error('UF invalida');
 if(ddd&&!MARKET_DDDS.has(ddd))throw Error('DDD invalido');
 const municipios=boundedList(raw.municipios,'Municipios',15,v=>{
  if(!v||typeof v!=='object'||Array.isArray(v))return null;
  const codigoIBGE=String(v.codigoIBGE??''),nome=str(v.nome,120),state=str(v.uf,2).toUpperCase();
  return /^\d{7}$/.test(codigoIBGE)&&nome&&state===uf&&Number(codigoIBGE.slice(0,2))===UF_IBGE[state]?{codigoIBGE,nome,uf:state}:null;
 });
 const ddds=boundedList(raw.ddds,'DDDs',20,v=>{const c=digits(v).replace(/^0+(?=\d)/,'');return MARKET_DDDS.has(c)?c:null;});
 const segmentos=boundedList(raw.segmentos,'Segmentos',12,v=>{const name=str(v,120);return name&&name.length>=2?name:null;});
 const faixasFuncionarios=boundedList(raw.faixasFuncionarios,'Faixas de funcionarios',8,v=>Object.hasOwn(BAND_LIMITS,v)?v:null);
 if((cidade&&municipios.length)||(ddd&&ddds.length)||(segmento&&segmentos.length))throw Error('Filtros singulares e multiplos simultaneos');
 if(!uf&&!cidade&&!regiao&&!ddd&&!municipios.length&&!ddds.length)throw Error('Informe territorio');
 if(!segmento&&!segmentos.length&&!cnae)throw Error('Informe segmento ou CNAE');
 const funcionariosMin=number(raw.funcionariosMin,1e9),funcionariosMax=number(raw.funcionariosMax,1e9),faturamentoMin=number(raw.faturamentoMin),faturamentoMax=number(raw.faturamentoMax);
 if(faixasFuncionarios.length&&(funcionariosMin!==null||funcionariosMax!==null))throw Error('Nao misture faixas e limites de empregados');
 if(funcionariosMax!==null&&funcionariosMin!==null&&funcionariosMax<funcionariosMin)throw Error('Faixa de empregados invertida');
 if(faturamentoMax!==null&&faturamentoMin!==null&&faturamentoMax<faturamentoMin)throw Error('Faixa de faturamento invertida');
 const limit=raw.limit===undefined?20:Number(raw.limit);if(!Number.isInteger(limit)||limit<1||limit>50)throw Error('Limite 1 a 50');
 return {uf,cidade,regiao,ddd,segmento,cnae,porte,municipios,ddds,segmentos,faixasFuncionarios,funcionariosMin,funcionariosMax,faturamentoMin,faturamentoMax,limit,catalogRequired:Array.isArray(raw.segmentos)&&segmentos.length>0};
}

function normalize(data){
 const rows=Array.isArray(data)?data:Array.isArray(data?.empresas)?data.empresas:Array.isArray(data?.companies)?data.companies:Array.isArray(data?.data)?data.data:Array.isArray(data?.resultados)?data.resultados:null;
 if(!rows)throw Error('Resposta do fornecedor nao reconhecida');
 return rows.slice(0,50).map(x=>({
  cnpj:str(x.cnpj||x.CNPJ,20),razaoSocial:str(x.razaoSocial||x.razao_social||x.nome,160),
  nome:str(x.nomeFantasia||x.nome_fantasia||x.nome||x.razaoSocial,160),
  cidade:str(x.cidade||x.municipio),uf:str(x.uf,2).toUpperCase(),porte:str(x.porte,70),
  segmento:str(x.segmento||x.cnaePrimario?.descricao||x.cnaePrimario,120),cnae:str(x.cnae||x.cnaePrimario?.codigo,15),
  site:str(x.site||x.website||x.websites?.[0],200),
  telefone:str(typeof x.telefone==='string'?x.telefone:x.telefones?.[0]?.numero,50),
  funcionarios:x.funcionarios??null,faturamento:x.faturamento??null,
  contatos:Array.isArray(x.decisores)?x.decisores.slice(0,15).map(y=>({nome:str(y.nome),cargo:str(y.cargo||y.funcao),email:str(y.email,140),telefone:str(y.telefone,50),fonte:'Econodata'})):[],
  noticias:[],insights:[]
 }));
}

/* Pesquisa web nativa dos dois provedores ja integrados ao IaD.
   Exigimos web_search_call / server_tool_use e URL citada pelo provedor. */
async function resolverIAEmpresa(base, usuario, service, tenant) {
 if(!service||!usuario)throw Error('IA_SCOPE_UNAVAILABLE');
 const r=await fetch(base+'/rest/v1/rpc/iad_ia_resolver',{method:'POST',headers:{apikey:service,Authorization:'Bearer '+service,'content-type':'application/json'},body:JSON.stringify(tenant?{p_usuario:usuario,p_tenant:tenant}:{p_usuario:usuario}),signal:AbortSignal.timeout(6500)});
 if(!r.ok)throw Error('IA_SCOPE_UNAVAILABLE');
 const c=await r.json();
 if(!c||!['legado','byok','desativado'].includes(c.modo)||(c.modo==='byok'&&(!['openai','anthropic','groq'].includes(c.provedor)||!c.chave||!c.modelo)))throw Error('IA_SCOPE_UNAVAILABLE');
 return c;
}
function aiKey(id, config) {
 if(config?.modo==='byok')return config.provedor===id?config.chave:'';
 if(config?.modo==='desativado')return '';
 const direct=(Deno.env.get('IA_CHAVE_'+id.toUpperCase())||'').trim();
 const legacy=(Deno.env.get('IA_PROVEDOR')||'').trim().toLowerCase()===id?(Deno.env.get('IA_CHAVE')||'').trim():'';
 return direct||legacy;
}
function canonicalUrl(s) {
 try { const u=new URL(String(s||''));return (u.protocol==='https:'||u.protocol==='http:')&&!u.username&&!u.password?u.href:''; } catch{return '';}
}
function cnpjReal(s){
 const v=String(s||'').toUpperCase().replace(/[^0-9A-Z]/g,'');
 if(!/^[A-Z0-9]{12}[0-9]{2}$/.test(v))return '';
 // Match the transactional import guard: a repeated 12-char CNPJ root
 // is invalid even when the mathematical check digits happen to match.
 if(v.slice(0,12)===v[0].repeat(12))return '';
 const digit=(s,w)=>{const mod=[...s].reduce((sum,c,i)=>sum+(c.charCodeAt(0)-48)*w[i],0)%11;return mod<2?'0':String(11-mod)};
 return v[12]===digit(v.slice(0,12),[5,4,3,2,9,8,7,6,5,4,3,2])&&v[13]===digit(v.slice(0,13),[6,5,4,3,2,9,8,7,6,5,4,3,2])?v:'';
}
// Investigação individual explícita: somente CNPJ com DV válido, nome limitado.
// Não usar o alvo para conceder privilégios; a RPC de quota continua obrigatória.
function targetedCompany(raw,allowNameOnly=false){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||
  Object.keys(raw).some(k=>!['cnpj','nome'].includes(k)))throw Error('Alvo de investigação inválido');
 const supplied=str(raw.cnpj,40),cnpj=cnpjReal(supplied),nome=str(raw.nome,160);
 if((supplied&&!cnpj)||(!cnpj&&!allowNameOnly)||
    nome.length<(cnpj?3:5)||/[\r\n\u0000-\u001f<>]/.test(nome))
  throw Error('CNPJ ou nome inválido para investigação');
 return {cnpj,nome};
}
function parseAI(s) {
 const text=String(s||'').trim();
 const fence=text.match(/```(?:json)?\s*([\s\S]*?)```/i);
 try{return JSON.parse(fence?fence[1]:text)}catch {
  try{return JSON.parse(text.slice(text.indexOf('{'),text.lastIndexOf('}')+1))}catch{return {}}
 }
}
/* RI-M20 — classificar interrupções sem registrar resposta, prompts, URLs ou PII.
 * A API pode retornar HTTP 200 com status=incomplete/max_output_tokens,
 * stop_reason=max_tokens/pause_turn ou erro de web tool. Nenhum desses
 * estados pode ser promovido a pesquisa web concluída.
 */
function researchCompletion(engine,result,blocks,finalResponse,completedSearch) {
 const openai=engine==='OpenAI';
 const calls=openai
  ?blocks.filter(b=>b.type==='web_search_call')
  :blocks.filter(b=>b.type==='server_tool_use'&&b.name==='web_search');
 const completed=openai
  ?calls.filter(b=>b.status==='completed').length
  :calls.filter(b=>blocks.some(r=>r.type==='web_search_tool_result'&&
   r.tool_use_id===b.id&&Array.isArray(r.content)&&
   !r.content.some(c=>c?.type==='web_search_tool_result_error'))).length;
 const toolErrors=openai
  ?calls.filter(b=>b.status==='failed').length
  :blocks.filter(b=>b.type==='web_search_tool_result'&&
   Array.isArray(b.content)&&b.content.some(c=>c?.type==='web_search_tool_result_error')).length;
 const status=openai?String(result?.status||'unknown'):String(result?.stop_reason||'unknown');
 const incompleteReason=openai?String(result?.incomplete_details?.reason||''):''; 
 let failureCategory=null;
 if(!finalResponse||!completedSearch){
  if((openai&&incompleteReason==='max_output_tokens')||(!openai&&status==='max_tokens'))
   failureCategory='OUTPUT_TOKEN_LIMIT';
  else if(!openai&&status==='pause_turn')failureCategory='SERVER_TOOL_PAUSED';
  else if(toolErrors)failureCategory='WEB_TOOL_FAILED';
  else if(!calls.length)failureCategory='WEB_TOOL_MISSING';
  else if(!completedSearch)failureCategory='WEB_TOOL_INCOMPLETE';
  else failureCategory='PROVIDER_RESPONSE_INCOMPLETE';
 }
 // Somente categorias fechadas e contadores: sem dados de empresas, URLs ou tokens secretos.
 return {failureCategory,diagnostic:{status:status.slice(0,40),
  incompleteReason:incompleteReason==='max_output_tokens'?'max_output_tokens':
   incompleteReason==='content_filter'?'content_filter':'',
  webCalls:Math.min(20,calls.length),webCompleted:Math.min(20,completed),
  webErrors:Math.min(20,toolErrors)}};
}
function aiSummary(result,engine) {
 const blocks=engine==='OpenAI'?(Array.isArray(result.output)?result.output:[]):(Array.isArray(result.content)?result.content:[]);
 // A web_search *attempt* is not evidence of a completed search.
 // OpenAI exposes a per-tool status; Anthropic may return HTTP 200
 // while embedding web_search_tool_result_error in the message body.
 // Claude pause_turn/tool_use/max_tokens is not a finished research turn.
 const finalResponse=engine==='OpenAI'
  ? result.status==='completed' || result.status===undefined
  : result.stop_reason==='end_turn' || result.stop_reason==null;
 const completedSearch=engine==='OpenAI'
  ? blocks.some(b=>b.type==='web_search_call'&&b.status==='completed')
  : blocks.some(b=>{
     if(b.type!=='server_tool_use'||b.name!=='web_search'||!b.id)return false;
     return blocks.some(r=>r.type==='web_search_tool_result'&&r.tool_use_id===b.id&&
      Array.isArray(r.content)&&!r.content.some(x=>x?.type==='web_search_tool_result_error'));
    });
 const searched=finalResponse&&completedSearch;
 const completion=researchCompletion(engine,result,blocks,finalResponse,completedSearch);
 const textBlocks=engine==='OpenAI'?blocks.filter(b=>b.type==='message').flatMap(b=>b.content||[]):blocks.filter(b=>b.type==='text');
 const texts=textBlocks.map(b=>b.text||'').join('\n');
 // URLs realmente CITADAS e URLs apenas CONSULTADAS pela ferramenta não
 // comprovam a mesma coisa. As consultadas nunca autorizam importação.
 const urls=new Set(),consultedUrls=new Set();
 for(const b of blocks) {
  if(engine==='OpenAI'&&b.type==='web_search_call'&&b.status==='completed'){
   for(const item of (Array.isArray(b.action?.sources)?b.action.sources:[])){
    const u=signalPublicURL(item?.url);if(u)consultedUrls.add(u);
   }
  }
  for(const item of (Array.isArray(b.content)?b.content:[])){
   if(item.url&&canonicalUrl(item.url))urls.add(canonicalUrl(item.url));
   for(const an of (Array.isArray(item.annotations)?item.annotations:[])){const u=canonicalUrl(an.url||(an.url_citation&&an.url_citation.url));if(u)urls.add(u)}
  }
  for(const an of (Array.isArray(b.citations)?b.citations:[])){const u=canonicalUrl(an.url);if(u)urls.add(u)}
 }
 // Preserve provider-reported usage; no price conversion without a vetted
 // per-model price table, exchange rate and billed web search quantities.
 const safeCount=v=>Number.isSafeInteger(v)&&v>=0?v:null;
 const metering=result&&typeof result.usage==='object'?result.usage:{};
 const usage={
  provider:engine,
  inputTokens:safeCount(engine==='OpenAI'?metering.input_tokens:metering.input_tokens),
  outputTokens:safeCount(metering.output_tokens),
  webSearchRequests:engine==='OpenAI'
   ?blocks.filter(b=>b.type==='web_search_call').length
   :safeCount(metering.server_tool_use?.web_search_requests),
  costBRL:null
 };
 return {engine,searched,urls,consultedUrls,parsed:parseAI(texts),usage,
  failureCategory:completion.failureCategory,diagnostic:completion.diagnostic};
}
// RI-M09: sinais externos são HIPÓTESES auditáveis, não intenção de compra.
const SIGNAL_TYPES=new Set(['expansao','investimento','contratacao','licenciamento',
 'projeto','mudanca_operacional','outro']);
function signalPublicURL(value){
 const url=canonicalUrl(value);
 if(!url)return '';
 try{
  const u=new URL(url),host=u.hostname.toLowerCase().replace(/\.$/,'');
  if(u.protocol!=='https:'||u.username||u.password||(u.port&&u.port!=='443')||
     host==='localhost'||host.endsWith('.localhost')||host.endsWith('.local')||
     host.endsWith('.internal')||host.endsWith('.lan')||host.endsWith('.onion')||
     host.endsWith('.home.arpa')||host.startsWith('[')||!host.includes('.')||
     /^[0-9.]+$/.test(host))return '';
  return u.href;
 }catch{return ''}
}
function signalDate(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
 const date=new Date(value+'T00:00:00Z');
 if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==value||
    date.getTime()>Date.now())return null;
 return value;
}
function combineSignals(results,target){
 const all=new Map(),stats={relatados:0,semCnpjExato:0,semFonteCitada:0,
  tipoInvalido:0,dataInvalida:0,duplicados:0};
 for(const r of results){
  if(!r.searched)continue;
  const list=Array.isArray(r.parsed?.sinais)?r.parsed.sinais:[];
  for(const item of list.slice(0,15)){
   stats.relatados++;
   if(!item||typeof item!=='object'||cnpjReal(item.cnpj)!==target.cnpj){
    stats.semCnpjExato++;continue;
   }
   const tipo=str(item.tipo,40).toLowerCase(),titulo=str(item.titulo,160);
   if(!SIGNAL_TYPES.has(tipo)||titulo.length<8){stats.tipoInvalido++;continue;}
   const url=signalPublicURL(item.url);
   if(!url||!r.urls.has(url)){stats.semFonteCitada++;continue;}
   const rawDate=item.dataPublicacao;
   const publicationDate=signalDate(rawDate);
   if(rawDate!==null&&rawDate!==undefined&&rawDate!==''&&!publicationDate){
    stats.dataInvalida++;continue;
   }
   const key=tipo+'|'+url;
   if(all.has(key)){stats.duplicados++;continue;}
   all.set(key,{cnpj:target.cnpj,tipo,titulo,
    resumo:str(item.resumo,350),dataPublicacao:publicationDate,
    url,provider:r.engine,
    status:'FONTE_CITADA_NAO_VERIFICADA'});
  }
 }
 const sinais=[...all.values()].sort((a,b)=>
  (b.dataPublicacao||'').localeCompare(a.dataPublicacao||'')||
  a.titulo.localeCompare(b.titulo,'pt-BR')).slice(0,8);
 return {sinais,diagnostico:{...stats,apresentados:sinais.length}};
}
// RI-M10 — Enricher: só perfis profissionais com fonte web citada.
const PERSONAL_EMAILS=new Set(['gmail.com','googlemail.com','hotmail.com','outlook.com',
 'live.com','yahoo.com','yahoo.com.br','icloud.com','bol.com.br','uol.com.br',
 'proton.me','protonmail.com','aol.com','terra.com.br']);
function workEmail(input){
 const email=str(input,150).toLowerCase();
 if(!/^[a-z0-9._%+-]{1,64}@[a-z0-9.-]+\.[a-z]{2,}$/.test(email))return null;
 const domain=email.split('@')[1];
 if(PERSONAL_EMAILS.has(domain)||domain.includes('..')||domain.startsWith('-')||
    domain.endsWith('-')||domain.endsWith('.local')||domain.endsWith('.internal'))return null;
 return email;
}
function combineProfessionalContacts(results,target){
 const contacts=new Map(),stats={relatados:0,semCnpjExato:0,semFonteCitada:0,
  semIdentidadeProfissional:0,emailsDescartados:0,perfisDescartados:0,duplicados:0};
 for(const result of results){
  if(!result.searched)continue;
  const list=Array.isArray(result.parsed?.decisores)?result.parsed.decisores:[];
  for(const item of list.slice(0,12)){
   stats.relatados++;
   if(!item||typeof item!=='object'||cnpjReal(item.cnpj)!==target.cnpj){
    stats.semCnpjExato++;continue;
   }
   const nome=str(item.nome,120),cargo=str(item.cargo,120),fonte=signalPublicURL(item.fonte);
   if(nome.length<5||cargo.length<3||/[<>\u0000-\u001f]/.test(nome+cargo)){
    stats.semIdentidadeProfissional++;continue;
   }
   if(!fonte||!result.urls.has(fonte)){stats.semFonteCitada++;continue;}
   // URLs de perfil são mantidas somente se a ferramenta web citou a própria URL.
   const linkedin=signalPublicURL(item.linkedin);
   const perfil=linkedin&&/^([a-z]{2,3}\.)?linkedin\.com$/i.test(new URL(linkedin).hostname.replace(/^www\./,''))&&
    /^\/in\//.test(new URL(linkedin).pathname)&&result.urls.has(linkedin)?linkedin:null;
   if(item.linkedin&&!perfil)stats.perfisDescartados++;
   // E-mail não corporativo ou inválido nunca é apresentado como contato profissional.
   const email=workEmail(item.emailCorporativo);
   if(item.emailCorporativo&&!email)stats.emailsDescartados++;
   const key=nome.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()+'|'+
    cargo.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
   const old=contacts.get(key);
   if(old){
    stats.duplicados++;
    // Outro provedor pode complementar um campo SEM promover a verificado.
    if(!old.linkedin&&perfil)old.linkedin=perfil;
    if(!old.emailCorporativo&&email)old.emailCorporativo=email;
    continue;
   }
   contacts.set(key,{cnpj:target.cnpj,nome,cargo,fonte,linkedin:perfil,
    emailCorporativo:email,provider:result.engine,status:'VINCULO_PROFISSIONAL_CITADO_NAO_VERIFICADO'});
  }
 }
 const decisores=[...contacts.values()].sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR')).slice(0,8);
 return {decisores,diagnostico:{...stats,apresentados:decisores.length}};
}
// Taxonomia de DESCOBERTA para termos guarda-chuva. Não altera segmento
// autorizado no cadastro, CNAE legal, filtros de porte ou qualificação.
// Cada família exige evidência concreta de atuação/fornecimento no ecossistema.
const AUTOMOTIVE_DISCOVERY_FAMILIES=Object.freeze([
 'montadoras: carros, comerciais leves, SUVs, ônibus, caminhões, motocicletas, micro-ônibus, veículos especiais, implementos rodoviários, carrocerias e reboques',
 'sistemistas Tier 1/Tier 2/Tier 3, fabricantes e distribuidores industriais de autopeças, reposição e componentes OEM',
 'motores, usinagem de motores, transmissões, engrenagens, eixos, redutores, embreagens e conjuntos de powertrain',
 'freios, direção, suspensão, sistemas hidráulicos, pneumática e componentes de segurança veicular',
 'chicotes, cabos, conectores, eletrônica embarcada, sensores, ECUs, painéis, infotainment, telemática e rastreamento de frotas',
 'baterias, eletrificação, motores elétricos, power electronics, inversores, recarga e infraestrutura de mobilidade elétrica',
 'pneus, borracha técnica, vedação, mangueiras, elastômeros, rodas e peças de borracha automotiva',
 'injeção plástica, moldagem técnica, polímeros, termoformagem, peças plásticas e acabamentos internos de veículos',
 'estamparia, metalurgia, chaparia, corte/dobra, caldeiraria, soldagem, estruturas e componentes metálicos para veículos',
 'usinagem CNC, fundição, forjaria, tratamento térmico, ferramentarias, moldes, matrizes, dispositivos e prototipagem automotiva',
 'bancos, estofados, espumas, revestimentos, painéis, vidros, espelhos, faróis, iluminação e interiores',
 'máquinas, automação industrial, robótica, integradores, metrologia, testes, laboratórios e engenharia de desenvolvimento automotivo',
 'frotistas, transportadoras, logística de autopeças, operadores de distribuição e armazéns da cadeia automotiva',
 'concessionárias, revendas de veículos, atacadistas e distribuidores de peças, auto centers, manutenção e oficinas de frotas',
 'locação de veículos, mobilidade compartilhada, gestão de frotas, aplicativos de transporte, ônibus urbanos e transporte coletivo',
 'mobilidade ferroviária, micromobilidade, bicicletas e seus componentes, motocicletas e veículos elétricos leves',
 'remanufatura, recuperação de motores, reciclagem e reaproveitamento de componentes automotivos',
 'softwares e serviços de engenharia, gestão, IoT, manutenção, simulação, segurança e inspeção COM CLIENTES OU PRODUTOS automotivos'
]);
function discoveryTaxonomy(f){
 const names=[...(f.segmentos||[]),...(f.segmento?[f.segmento]:[])];
 return names.some(n=>normalizedPlace(n).includes('automotivo')||
   normalizedPlace(n).includes('mobilidade'))?AUTOMOTIVE_DISCOVERY_FAMILIES:[];
}
function discoveryInstructions(f,engine=''){
 const families=discoveryTaxonomy(f);
 if(!families.length)return '';
 const focus=engine==='OpenAI'?families.filter((_,i)=>i%2===0):
  engine==='Anthropic'?families.filter((_,i)=>i%2===1):[];
 const priority=focus.length?'FOCO DISTINTO DESTE PROVEDOR (sem excluir demais): '+
  focus.map((x,i)=>(i+1)+') '+x).join(' ; ')+'. ':'';

 const cities=f.municipios?.length?f.municipios.map(m=>m.nome):(f.cidade?[f.cidade]:[]);
 return 'O SEGMENTO GUARDA-CHUVA AUTOMOTIVO E MOBILIDADE DEVE ABRANGER TODAS AS 18 FAMÍLIAS DE SUBSEGMENTOS, E NÃO SÓ MONTADORAS. '+
  'Famílias de descoberta (OR entre elas, desde que exista vínculo concreto com automobilístico ou mobilidade): '+
  families.map((x,i)=>(i+1)+'. '+x).join(' | ')+'. '+priority+
  (cities.length?'Territórios municipais a cobrir SEM privilegiar a maior cidade: '+JSON.stringify(cities)+'. ':'')+
  'Distribua a descoberta entre cidades, subsegmentos, fornecedores menores, distribuidores, serviços e indústria; '+
  'busque empresas Tier 2 e Tier 3 e não apenas GM, Volkswagen ou multinacionais. '+
  'Combine variações de pesquisa por município e família, e sinônimos como autopeças, ferramentaria, injeção plástica, '+
  'usinagem, estampagem, frotas e mobilidade elétrica. '+
  'CNAE 29 (veículos/peças) e 45 (comércio/reparação) são pistas, NÃO um corte exclusivo: '+
  'empresas com CNAE principal 22, 25, 26, 27, 28, 30, 33, 49, 52, 62 ou 71 também podem integrar a cadeia, '+
  'MAS exija evidência de produto/cliente/serviço automotivo ou de mobilidade. '+
  'Ao identificar relação efetiva com o setor selecionado, escreva o campo segmento como "Automotivo e Mobilidade - [subsegmento específico]", '+
  'por exemplo "Automotivo e Mobilidade - injeção plástica para sistemistas". NÃO use o rótulo se não houver vínculo. '+
  'Respeite integralmente as faixas de empregados e o território; empregados não informados ficam pendentes, '+
  'sem exclusão automática nem falsa confirmação. ';
}
function prompt(f,target=null,mode='investigate',engine='') {
 if(mode==='enrich'&&target)return 'INVESTIGAÇÃO WEB DE DECISORES PROFISSIONAIS de uma empresa com CNPJ exato '+JSON.stringify(target)+
  ', contexto territorial '+JSON.stringify(f)+'. Encontre APENAS nomes e cargos profissionais publicamente associados à entidade jurídica exata. Priorize site oficial e páginas corporativas. Retorne JSON estrito {"decisores":[{"cnpj":"...","nome":"...","cargo":"...","fonte":"https://...","linkedin":"https://www.linkedin.com/in/... ou null","emailCorporativo":"e-mail corporativo explicitamente publicado ou null"}]}. Até 8. Fonte e LinkedIn somente se citados pela web_search. Não invente e-mails por padrão de domínio, não utilize e-mail pessoal, telefone celular, WhatsApp, perfis privados nem informações sensíveis. Se vínculo não for sustentado, retorne array vazio. Dados são hipóteses e exigem revisão.';

 if(mode==='signals'&&target)return 'PESQUISA WEB EXTERNA DE SINAIS DOCUMENTADOS da empresa com CNPJ exato '+JSON.stringify(target)+
  ', contexto territorial '+JSON.stringify(f)+
  '. Busque SOMENTE acontecimentos sobre esta entidade jurídica: expansões, investimentos, contratações executivas, licenças, projetos e mudanças operacionais. Prefira notícias corporativas e documentos públicos, com data de publicação. Responda ESTRITAMENTE JSON {"sinais":[{"cnpj":"...","tipo":"expansao|investimento|contratacao|licenciamento|projeto|mudanca_operacional|outro","titulo":"...","resumo":"...","dataPublicacao":"YYYY-MM-DD ou null","url":"https://..."}]}. Máximo 8. Cada URL deve ser citada pela sua ferramenta web_search. Sem CNPJ exato, evento, data ou fonte confiável, omita o item. Não deduza interesse em comprar ou orçamento de vendas; retorno vazio é aceitável.';

 if(target&&!target.cnpj)return 'BUSCA DE IDENTIDADE EMPRESARIAL POR NOME E TERRITÓRIO. Nome informado e ainda não validado: '+
   JSON.stringify(target.nome)+'. Recorte exato: '+JSON.stringify(f)+
   '. Investigue em fontes oficiais, sites próprios e publicações empresariais a identidade jurídica desse nome no município. '+
   'Nomes fantasia e razões sociais podem diferir; não substitua por empresa parecida, matriz ou filial sem evidência individual. '+
   'Se encontrar CNPJ exato associado à empresa, informe e cite a fonte pública; se ausente use null. '+
   'Retorne até 3 opções se cada uma tiver página web citada nominalmente. Não invente empregados, contatos, telefone, faturamento ou notícias. '+
   'Responda SOMENTE JSON {"empresas":[{"cnpj":null,"razaoSocial":"...","nome":"...","cidade":"...",'+
   '"uf":"...","segmento":"...","funcionarios":null,"faturamento":null,'+
   '"fontes":[{"url":"https://...","titulo":"..."}],"contatos":[],"noticias":[],"insights":[]}]}. '+
   'Toda URL precisa estar citada pela ferramenta web_search. Sem identidade compatível retorne {"empresas":[]}.';
 if(target)return 'INVESTIGAÇÃO INDEPENDENTE DE UMA EMPRESA ESPECÍFICA. Pesquise na WEB somente a empresa com CNPJ e nome '+JSON.stringify(target)+', localizada no recorte '+JSON.stringify(f)+'. Use fontes primárias e páginas corporativas quando disponíveis. Responda somente JSON com chave empresas, com NO MÁXIMO UMA empresa, contendo cnpj, razaoSocial, nome, cidade, uf, ddd, segmento, porte, site, telefone, funcionarios, faturamento, fontes:[{url,titulo}], contatos:[{nome,cargo,email,telefone,fonte}], noticias:[{titulo,url,data}], insights:[]. Se não conseguir obter o MESMO CNPJ com fonte web citada, devolva {"empresas":[]}. Nunca substitua por CNPJ parecido ou outra filial. Contatos, cargos, números e notícias somente com URL citada; desconhecidos devem ser null ou lista vazia. Evite inventar conclusões e intenção de compra.';
 const targetCount=f.limit; // Teto solicitado (até 50); cobertura NÃO exaustiva.
 return 'MAPEAMENTO B2B COM PESQUISA WEB REAL NO BRASIL. Filtros solicitados: '+JSON.stringify(f)+
  '. '+discoveryInstructions(f,engine)+
  '. Investigue em consultas distintas: (1) empresas com operações no território e segmento; '+
  '(2) fabricantes, fornecedores industriais, filiais e estabelecimentos com atividade identificável; '+
  '(3) CNPJ, porte e empregados em fonte citada. '+
  'Na DESCOBERTA, varra também diretórios empresariais, relações de fornecedores, associações setoriais, listagens locais e sites comerciais; '+
  'use esses resultados para ampliar NOMES, sem afirmar identidade validada, CNPJ, quadro de empregados ou vínculo confirmado. '+
  'Priorize diversidade setorial e geográfica, empresas de médio porte, prestadores especializados e fornecedores menores. '+
  'Validação de identidade, empregados e ICP é etapa posterior — não restrinja a descoberta a quem já publica todos os campos. '+
  'Fontes preferidas: sites corporativos, cadastros públicos, relatórios e imprensa. '+
  'Um ranking geral ou Wikipédia não valida CNPJ, funcionários ou operação industrial. '+
  'Não confunda marca, grupo, matriz, unidade e filial; diferencie indústria, serviços e comércio. '+
  'Nos filtros, use OU dentro de cada lista e E entre campos (município, DDD, segmento e faixas de empregados). '+
  'Número de funcionários deve ser inteiro com referência documental correspondente, senão funcionarios:null. '+
  'Na ausência de identificação documental, use cnpj:null; nunca invente CNPJ, cargo, e-mail, receita ou fonte. '+
  'Busque diversidade até '+targetCount+' empresas COM fontes individuais; não pare nas primeiras 3-4, '+
  'mas retorne menos se não houver evidência. Nunca complete a quantidade inventando. '+
  'Retorne SOMENTE JSON válido sem markdown: {"empresas":[{"cnpj":null,"razaoSocial":"...",'+
  '"nome":"...","cidade":"...","uf":"...","ddd":null,"segmento":"...","porte":null,'+
  '"site":null,"telefone":null,"funcionarios":null,"faturamento":null,'+
  '"fontes":[{"url":"https://...","titulo":"..."}],"contatos":[],"noticias":[],"insights":[]}]}. '+
  'Cada fonte URL deve ter sido citada realmente pela ferramenta web_search e mencionar a empresa indicada; '+
  'todos os desconhecidos ficam null. Pesquisa exploratória, sem garantia de cobertura integral e sem importação automática.';
}
// Localização é exclusivamente o território autorizado nos filtros.
function researchLocation(f){
 const city=f.cidade||(f.municipios?.length===1?f.municipios[0].nome:'');
 return {type:'approximate',country:'BR',
  ...(f.uf?{region:f.uf}:{}),...(city?{city}:{})};
}
async function queryAI(engine,key,f,target=null,mode='investigate',config) {
 const instructions='Pesquisador B2B: use sempre a ferramenta web_search, inclua URLs citadas e retorne JSON sem inventar fatos.';
 let uri,headers,body;
 if(engine==='OpenAI') {
  uri='https://api.openai.com/v1/responses';headers={authorization:'Bearer '+key,'content-type':'application/json'};
  const model=selectedModel(engine,config);
  // GPT-5: esforço baixo deixa orçamento para a busca e a resposta JSON.
  // Não aplicar reasoning a modelos sem suporte (por exemplo gpt-4.1).
  body={model,instructions,input:prompt(f,target,mode,engine),
   tools:[{type:'web_search',search_context_size:'medium',user_location:researchLocation(f)}],tool_choice:'required',
   max_tool_calls:3,max_output_tokens:6000,include:['web_search_call.action.sources'],store:false,
   ...(/^gpt-[56](?:[.-]|$)/i.test(model)?{reasoning:{effort:'low'}}:{})};
 } else {
  uri='https://api.anthropic.com/v1/messages';headers={'x-api-key':key,'anthropic-version':'2023-06-01','content-type':'application/json'};
  body={model:selectedModel(engine,config),system:instructions,max_tokens:6000,messages:[{role:'user',content:prompt(f,target,mode,engine)}],tools:[{type:'web_search_20250305',name:'web_search',max_uses:3,user_location:researchLocation(f)}]};
 }
 // Short searches need enough time for the hosted web tool, but always stay
 // below Supabase's 150s request idle limit. No hidden retry or extra quota.
 const started=Date.now();
 let resp;
 try{
  resp=await fetch(uri,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(80000)});
 }catch(err){
  const code=err?.name==='TimeoutError'||err?.name==='AbortError'?'TIMEOUT': 'FETCH_FAILURE';
  console.warn('[market-search] provider_transport',JSON.stringify({provider:engine,category:code,elapsedMs:Date.now()-started}));
  throw Error('IA_'+code);
 }
 if(!resp.ok){
  console.warn('[market-search] provider_http',JSON.stringify({provider:engine,status:resp.status,elapsedMs:Date.now()-started}));
  throw Error('IA_HTTP_'+resp.status);
 }
 let data;
 try{data=await resp.json()}catch{
  console.warn('[market-search] provider_invalid_json',JSON.stringify({provider:engine,elapsedMs:Date.now()-started}));
  throw Error('IA_INVALID_JSON');
 }
 const summary=aiSummary(data,engine);
 console.info('[market-search] provider_result',JSON.stringify({provider:engine,searched:summary.searched,
  category:summary.failureCategory,status:summary.diagnostic.status,
  incompleteReason:summary.diagnostic.incompleteReason,
  webCalls:summary.diagnostic.webCalls,webCompleted:summary.diagnostic.webCompleted,
  webErrors:summary.diagnostic.webErrors,elapsedMs:Date.now()-started}));
 return summary;
}
// Filter only explicit geographic contradictions; missing fields remain unverified.
function normalizedPlace(value) {
 return str(value,120).normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' ');
}
// Bloqueia empresas alheias ao nome pesquisado, inclusive resultados do mesmo setor.
// Nomes com sufixos societários podem diferir; resultado é apenas hipótese.
function sameCompanyName(entry,requested){
 const norm=v=>normalizedPlace(v).replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
 // Descritores de unidade (ex.: "General Motors — Complexo Industrial") não
 // integram necessariamente a razão social; comparar também o núcleo anterior
 // ao travessão, sempre exigindo vínculo por nome e fonte citada.
 const name=norm(String(requested||'').split(/[–—|]/)[0]);
 const names=[norm(entry?.nome),norm(entry?.razaoSocial)].filter(Boolean);
 if(name.length<5)return false;
 const meaningful=name.split(' ').filter(x=>x.length>=4&&
   !['brasil','industria','comercio','servicos','grupo','empresa','sociedade','limitada'].includes(x));
 return names.some(n=>n===name||n.includes(name)||name.includes(n)||
   (meaningful.length>=2&&meaningful.every(word=>n.split(' ').includes(word))));
}
function inRequestedPlace(entry,f) {
 if(f.uf && entry.uf && normalizedPlace(entry.uf)!==normalizedPlace(f.uf))return false;
 if(f.cidade && entry.cidade && normalizedPlace(entry.cidade)!==normalizedPlace(f.cidade))return false;
 if(f.municipios.length&&entry.cidade&&!f.municipios.some(m=>normalizedPlace(m.nome)===normalizedPlace(entry.cidade)))return false;
 const sourceDDD=digits(entry.ddd).replace(/^0+(?=\d)/,'');
 if(f.ddd&&sourceDDD&&sourceDDD!==f.ddd)return false;
 if(f.ddds.length&&sourceDDD&&!f.ddds.includes(sourceDDD))return false;
 return true;
}
// Qualification reflects only self-reported fields from an AI result. Even
// exact matches are NOT independently verified against the linked sources.
function reportedICP(entry,f,employees){
 const asked={
  municipio:f.municipios.length>0||!!f.cidade,
  ddd:f.ddds.length>0||!!f.ddd,
  segmento:f.segmentos.length>0||!!f.segmento,
  funcionarios:f.faixasFuncionarios.length>0||f.funcionariosMin!==null||f.funcionariosMax!==null
 };
 const segment=normalizedPlace(entry.segmento),ddd=digits(entry.ddd).replace(/^0+(?=\d)/,'');
 const selectedSegments=f.segmentos.length?f.segmentos:(f.segmento?[f.segmento]:[]);
 const values={
  municipio:asked.municipio?(entry.cidade?'declarado':'pendente'):'nao_solicitado',
  ddd:asked.ddd?(ddd?'declarado':'pendente'):'nao_solicitado',
  // "Automotivo e Mobilidade - autopeças" mantém o setor pai declarado;
  // a subcategoria continua texto informado pela IA, nunca fato confirmado.
  segmento:asked.segmento?(segment?(selectedSegments.some(x=>{
   const base=normalizedPlace(x);
   return segment===base||[' - ',': ',' — ',' / ',' ('].some(sep=>segment.startsWith(base+sep));
  })?'declarado':'a_confirmar'):'pendente'):'nao_solicitado',
  funcionarios:asked.funcionarios?(Number.isSafeInteger(employees)&&employees>=0?'declarado':'pendente'):'nao_solicitado'
 };
 const requested=Object.values(values).filter(x=>x!=='nao_solicitado');
 return {...values,statusGeral:requested.length&&requested.every(x=>x==='declarado')?'declarado_nao_verificado':'pendente'};
}
function combineAI(results,limit,f,diagnostics={},options={}) {
 const out=new Map();
 // Aggregate-only diagnostics; never log names, IDs, URLs or prompts.
 const counts={candidates:0,rejectedTerritory:0,rejectedEmployees:0,
  rejectedInvalidCnpj:0,rejectedMissingName:0,rejectedUncitedSource:0,
  pendingUncitedSource:0,mergedDuplicates:0,accepted:0};
 for(const r of results){
  if(!r.searched)continue;
  const list=Array.isArray(r.parsed.empresas)?r.parsed.empresas:[];
  for(const entry of list.slice(0,limit)){
   counts.candidates++;
   if(!entry||typeof entry!=='object'){counts.rejectedMissingName++;continue;}
   if(!inRequestedPlace(entry,f)){counts.rejectedTerritory++;continue;}
   // OR between the selected ranges; missing/ambiguous employee counts stay
   // visible for research, never labeled as confirmed ICP matches.
   const reported=entry.funcionarios;
   const employees=typeof reported==='number'?reported:(typeof reported==='string'&&/^\d+$/.test(reported)?Number(reported):null);
   if(f.faixasFuncionarios.length&&Number.isSafeInteger(employees)&&employees>=0&&
      !f.faixasFuncionarios.some(id=>{const [min,max]=BAND_LIMITS[id];return employees>=min&&(max===null||employees<=max)})){counts.rejectedEmployees++;continue;}
   const icp=reportedICP(entry,f,employees);
   // Preserve legacy numeric employee filters: an explicit out-of-band
   // number is not a prospect that matches this requested ICP.
   if(Number.isSafeInteger(employees)&&employees>=0&&(
      (f.funcionariosMin!==null&&employees<f.funcionariosMin)||
      (f.funcionariosMax!==null&&employees>f.funcionariosMax))){counts.rejectedEmployees++;continue;}
   const rawCnpj=str(entry.cnpj,40),cnpj=cnpjReal(rawCnpj);
   // Invalid supplied CNPJ is discarded; genuinely missing CNPJ can be
   // displayed as a non-importable research candidate with web evidence.
   if(rawCnpj&&!cnpj){counts.rejectedInvalidCnpj++;continue;}
   const nome=str(entry.nome||entry.razaoSocial,160);
   if(!nome){counts.rejectedMissingName++;continue;}
   const reportedSources=(Array.isArray(entry.fontes)?entry.fontes:[]).map(f=>({url:signalPublicURL(f.url),titulo:str(f.titulo,150)})).filter(f=>f.url);
   const sources=reportedSources.filter(f=>r.urls.has(f.url));
   const consultedSources=reportedSources.filter(f=>!r.urls.has(f.url)&&r.consultedUrls?.has(f.url)).slice(0,6);
   // RI-M23: descoberta ≠ validação. Empresas sem URL citada permanecem
    // APENAS na fila de pesquisa não verificável; sem fonte, nenhum
    // contato/notícia, shortlist ou importação. Não promover a fato.
    if(!sources.length){
     if(options.allowUncited===true)counts.pendingUncitedSource++;
     else {counts.rejectedUncitedSource++;continue;}
    }
   const normalizedName=normalizedPlace(nome).replace(/[^a-z0-9]/g,'');
   if(!cnpj&&normalizedName.length<4){counts.rejectedMissingName++;continue;}
   const researchKey=cnpj?'cnpj:'+cnpj:'pending:'+normalizedName+'|'+normalizedPlace(entry.cidade||f.cidade)+'|'+str(entry.uf||f.uf,2).toUpperCase();
   const urls=new Set(sources.map(f=>f.url));
   const contatos=(Array.isArray(entry.contatos)?entry.contatos:[]).filter(c=>c&&urls.has(canonicalUrl(c.fonte))).slice(0,10).map(c=>({nome:str(c.nome),cargo:str(c.cargo),email:str(c.email,180),telefone:str(c.telefone,60),fonte:canonicalUrl(c.fonte)}));
   const noticias=(Array.isArray(entry.noticias)?entry.noticias:[]).filter(n=>n&&urls.has(canonicalUrl(n.url))).slice(0,6).map(n=>({titulo:str(n.titulo),url:canonicalUrl(n.url),data:str(n.data,40)}));
   const existing=out.get(researchKey);
   if(existing){
    counts.mergedDuplicates++;
    // Same CNPJ is an identity key, not proof that all provider facts agree.
    for(const campo of ['cidade','uf','razaoSocial','segmento']){
     const first=str(existing[campo],160),other=str(entry[campo],160);
     if(first&&other&&normalizedPlace(first)!==normalizedPlace(other)){
      if(existing.conflitos.length<12&&!existing.conflitos.some(x=>x.campo===campo&&x.valorDivergente===other))
       existing.conflitos.push({campo,valorOriginal:first,valorDivergente:other,provedor:r.engine});
      if(campo==='cidade'||campo==='uf')existing.territorioCorroborado=false;
     }
    }
    if(!existing.providers.includes(r.engine))existing.providers.push(r.engine);
    // Never promote a conflicting field to confirmed merely because two
    // providers cite URLs; declarations stay explicitly unverified.
    if(existing.conflitos.length)existing.qualificacaoICP.statusGeral='pendente';
    for(const key of ['municipio','ddd','segmento','funcionarios']){
     if(existing.qualificacaoICP[key]!=='declarado'&&icp[key]==='declarado')
      existing.qualificacaoICP[key]='declarado';
    }
    for(const src of sources)if(!existing.fontes.some(x=>x.url===src.url))existing.fontes.push(src);
    for(const src of consultedSources)if(!existing.fontesConsultadas.some(x=>x.url===src.url))existing.fontesConsultadas.push(src);
    if(existing.fontes.length)existing.fonteStatus='citada_pelo_provedor';
    else if(existing.fontesConsultadas.length)existing.fonteStatus='consultada_sem_citacao';
    // Merge only contacts whose source was independently cited by this
    // provider; never borrow another provider's global citation set.
    for(const c of contatos){
     if(existing.contatos.length>=10)break;
     if(!existing.contatos.some(x=>x.nome===c.nome&&x.cargo===c.cargo&&x.fonte===c.fonte))existing.contatos.push(c);
    }
    for(const n of noticias){
     if(existing.noticias.length>=6)break;
     if(!existing.noticias.some(x=>x.url===n.url))existing.noticias.push(n);
    }
    continue;
   }
   out.set(researchKey,{fonteStatus:sources.length?'citada_pelo_provedor':consultedSources.length?'consultada_sem_citacao':'pendente_sem_fonte',
     fontesConsultadas:consultedSources,cnpj,identidadeStatus:cnpj?'cnpj_validado':'pendente_cnpj',razaoSocial:str(entry.razaoSocial||entry.nome),nome:str(entry.nome||entry.razaoSocial),cidade:str(entry.cidade),uf:str(entry.uf,2).toUpperCase(),porte:str(entry.porte),segmento:str(entry.segmento),site:str(entry.site,200),telefone:str(entry.telefone,60),funcionarios:entry.funcionarios??null,faixaFuncionariosStatus:f.faixasFuncionarios.length?(Number.isSafeInteger(employees)?'aderente_nao_verificado':'pendente'):'nao_solicitado',qualificacaoICP:icp,faturamento:entry.faturamento??null,contatos,noticias,insights:Array.isArray(entry.insights)?entry.insights.slice(0,6).map(s=>str(s,250)):[],fontes:sources,providers:[r.engine],conflitos:[],territorioCorroborado:false});
  }
 }
 counts.accepted=Math.min(out.size,limit);
 Object.assign(diagnostics,counts);
 return [...out.values()].slice(0,limit);
}


/* Autenticacao e permissao precedem esta leitura de metadados.
 * Nunca realiza geracao de tokens, pesquisa web ou reserva de quota.
 * GET /models e documentado pelas APIs, mas NAO comprova web_search. */
const preflightCooldown=new Map();
function selectedModel(engine,config){
 if(config?.modo==='byok')return config.modelo;
 return engine==='OpenAI'
  ? Deno.env.get('IA_MODELO_PESQUISA_OPENAI')||Deno.env.get('IA_MODELO_OPENAI')||'gpt-5'
  : Deno.env.get('IA_MODELO_PESQUISA_ANTHROPIC')||Deno.env.get('IA_MODELO_ANTHROPIC')||'claude-opus-5';
}
async function modelPreflight(engine,config){
 const started=Date.now(),key=aiKey(engine==='OpenAI'?'openai':'anthropic',config);
 if(!key)return {provider:engine,status:'NOT_CONFIGURED',elapsedMs:0,webSearchSupport:'unknown'};
 const model=str(selectedModel(engine,config),110);
 const url=engine==='OpenAI'
  ?'https://api.openai.com/v1/models/'+encodeURIComponent(model)
  :'https://api.anthropic.com/v1/models/'+encodeURIComponent(model);
 const headers=engine==='OpenAI'
  ?{Authorization:'Bearer '+key}
  :{'x-api-key':key,'anthropic-version':'2023-06-01'};
 let status='UNAVAILABLE',webSearchSupport='unknown',httpStatus=null,resolvedModel=null;
 try{
  const response=await fetch(url,{method:'GET',headers,signal:AbortSignal.timeout(8000)});
  httpStatus=response.status;
  if(response.ok){
   try{
    const meta=await response.json();
    if(meta?.id&&typeof meta.id==='string'){
     resolvedModel=str(meta.id,110);
     const supported=meta?.capabilities?.server_tools?.web_search?.supported;
     webSearchSupport=supported===true?'supported':supported===false?'not_supported':'unknown';
     status=webSearchSupport==='not_supported'?'MODEL_NO_WEB_SEARCH':'MODEL_AVAILABLE';
    }else status='INVALID_RESPONSE';
   }catch{status='INVALID_RESPONSE';}
  }else if(response.status===401)status='AUTH_REJECTED';
  else if(response.status===403)status='ACCESS_DENIED';
  else if(response.status===404)status='MODEL_NOT_FOUND';
  else if(response.status===429)status='PROVIDER_RATE_LIMIT';
  else status='PROVIDER_HTTP_ERROR';
 }catch(e){status=e?.name==='TimeoutError'||e?.name==='AbortError'?'TIMEOUT':'NETWORK_ERROR';}
 const out={provider:engine,status,elapsedMs:Date.now()-started,webSearchSupport};
 if(resolvedModel)out.model=resolvedModel;
 if(httpStatus!==null)out.httpStatus=httpStatus;
 console.info('[market-search] model_preflight',JSON.stringify({provider:engine,status,elapsedMs:out.elapsedMs}));
 return out;
}


/* RI-M11: observabilidade sem prompts, nomes, URLs ou dados de prospects.
 * Service role somente em memória da Edge Function, jamais no navegador.
 */
function auditHeaders(service,returnRows=false){
 return {apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json',
  ...(returnRows?{Prefer:'return=representation'}:{Prefer:'return=minimal'})};
}
async function auditStart(base,service,actor,action,provider){
 try{
  const response=await fetch(base+'/rest/v1/iad_market_research_runs',{
   method:'POST',headers:auditHeaders(service,true),
   body:JSON.stringify({tenant_id:actor.tenant_id,user_id:actor.id,action,
    provider_requested:provider,status:'started'}),signal:AbortSignal.timeout(6500)});
  if(!response.ok)return null;
  const rows=await response.json(),id=rows?.[0]?.id;
  return /^[0-9a-f-]{36}$/i.test(String(id||''))?id:null;
 }catch{return null;}
}
async function auditFinish(base,service,id,actor,results,failedProviders,records){
 if(!id)return false;
 const fulfilled=results.length,failed=failedProviders.length;
 const citations=new Set(),used={web:0,input:0,output:0};
 for(const r of results){
  for(const url of (r.urls||[]))if(citations.size<100)citations.add(url);
  used.web+=Number.isSafeInteger(r.usage?.webSearchRequests)?r.usage.webSearchRequests:0;
  used.input+=Number.isSafeInteger(r.usage?.inputTokens)?r.usage.inputTokens:0;
  used.output+=Number.isSafeInteger(r.usage?.outputTokens)?r.usage.outputTokens:0;
 }
 const status=fulfilled===0?'failed':failed>0?'partial':'completed';
 try{
  const response=await fetch(base+'/rest/v1/iad_market_research_runs?id=eq.'+encodeURIComponent(id)+
   '&tenant_id=eq.'+encodeURIComponent(actor.tenant_id)+'&user_id=eq.'+encodeURIComponent(actor.id)+
   '&status=eq.started',{
   method:'PATCH',headers:auditHeaders(service),
   body:JSON.stringify({status,finished_at:new Date().toISOString(),
    completed_providers:Math.min(2,fulfilled),failed_providers:Math.min(2,failed),
    web_searches:Math.min(20,used.web),cited_sources:citations.size,
    records_returned:Math.min(50,Math.max(0,records)),
    input_tokens:Math.min(1000000,used.input),output_tokens:Math.min(1000000,used.output),
    failure_category:fulfilled===0?'ALL_PROVIDERS_FAILED':
     failed>0?'PARTIAL_PROVIDER_FAILURE':null
   }),signal:AbortSignal.timeout(6500)});
  return response.ok;
 }catch{return false;}
}
async function auditMetrics(base,service,tenantId){
 const since=new Date(Date.now()-7*86400000).toISOString();
 const request=base+'/rest/v1/iad_market_research_runs?select=action,status,started_at,finished_at,completed_providers,failed_providers,web_searches,cited_sources,records_returned'+
  '&tenant_id=eq.'+encodeURIComponent(tenantId)+'&started_at=gte.'+encodeURIComponent(since)+
  '&order=started_at.desc&limit=400';
 try{
  const response=await fetch(request,{headers:auditHeaders(service),signal:AbortSignal.timeout(6500)});
  if(!response.ok)return null;
  const rows=await response.json();
  if(!Array.isArray(rows))return null;
  const metrics={periodDays:7,scope:'tenant',executions:rows.length,completed:0,partial:0,
   failed:0,inProgress:0,staleStarted:0,webSearches:0,citedSources:0,recordsReturned:0,
   actions:{search:0,investigate:0,signals:0,enrich:0},truncated:rows.length===400};
  for(const row of rows){
   if(Object.hasOwn(metrics.actions,row.action))metrics.actions[row.action]++;
   if(row.status==='completed')metrics.completed++;
   else if(row.status==='partial')metrics.partial++;
   else if(row.status==='failed')metrics.failed++;
   else if(row.status==='started'){
    metrics.inProgress++;
    if(Date.now()-new Date(row.started_at).getTime()>5*60000)metrics.staleStarted++;
   }
   metrics.webSearches+=Number(row.web_searches)||0;
   metrics.citedSources+=Number(row.cited_sources)||0;
   metrics.recordsReturned+=Number(row.records_returned)||0;
  }
  return metrics;
 }catch{return null;}
}

Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'';
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:headers(origin)});
 if(req.method!=='POST')return output({error:'METHOD_NOT_ALLOWED'},405,origin);
 if(origin&&!ORIGINS.has(origin))return output({error:'ORIGIN_NOT_ALLOWED'},403,origin);
 if(Number(req.headers.get('content-length')||0)>12000)return output({error:'REQUEST_TOO_LARGE'},413,origin);
 const access=req.headers.get('authorization')||'';
 if(!/^Bearer [A-Za-z0-9._-]{60,}$/.test(access))return output({error:'AUTH_REQUIRED'},401,origin);
 const url=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('IAD_CHAVE_PUBLICA')||Deno.env.get('SUPABASE_PUBLISHABLE_KEY')||Deno.env.get('SUPABASE_ANON_KEY');
 if(!url||!anon)return output({error:'SERVER_NOT_CONFIGURED'},503,origin);
 try {
  const identity=await fetch(url+'/auth/v1/user',{headers:{Authorization:access,apikey:anon},signal:AbortSignal.timeout(6500)});
  if(!identity.ok)return output({error:'AUTH_REQUIRED'},401,origin);
  const user=await identity.json();if(!/^[0-9a-f-]{36}$/i.test(String(user?.id||'')))return output({error:'AUTH_REQUIRED'},401,origin);
  const profileRes=await fetch(url+'/rest/v1/perfis?select=id,tenant_id,papel,ativo,tenants!perfis_tenant_id_fkey(ativo)&id=eq.'+encodeURIComponent(user.id)+'&limit=1',{headers:{Authorization:access,apikey:anon},signal:AbortSignal.timeout(6500)});
  if(!profileRes.ok)return output({error:'AUTH_SCOPE_UNAVAILABLE'},403,origin);
  const profile=(await profileRes.json())?.[0];
  if(!profile||profile.id!==user.id||profile.ativo!==true||!['usuario','gestor','admin'].includes(profile.papel)||(!profile.tenant_id&&profile.papel!=='admin')||(profile.tenant_id&&profile.tenants?.ativo!==true))
   return output({error:'AUTH_SCOPE_UNAVAILABLE'},403,origin);
  // Release pilot: only an authenticated tenant admin may spend provider credits
  // in the production project. Homologation remains available to normal users.
  // Use the trusted server-side Supabase project URL, never a client header.
  if(url==='https://drhonmdffhnwamwzynrs.supabase.co'&&!['admin','gestor'].includes(profile.papel))
   return output({error:'PILOT_ADMIN_OR_MANAGER_ONLY'},403,origin);
  // Byte-limited streaming read: never buffer an unbounded body even if the
  // client omits or lies about Content-Length. Enforce the same 12 KB cap
  // for multibyte UTF-8 input, before contacting any AI provider.
  let body;
  try {
   if(!req.body)return output({error:'INVALID_JSON'},400,origin);
   const reader=req.body.getReader();
   const decoder=new TextDecoder('utf-8',{fatal:true});
   let bytes=0,raw='',overflow=false;
   try {
    while(true){
     const chunk=await reader.read();
     if(chunk.done)break;
     bytes+=chunk.value.byteLength;
     if(bytes>12000){overflow=true;break;}
     raw+=decoder.decode(chunk.value,{stream:true});
    }
    if(!overflow)raw+=decoder.decode();
   } finally {
    if(overflow)await reader.cancel().catch(()=>{});
    reader.releaseLock();
   }
   if(overflow)return output({error:'REQUEST_TOO_LARGE'},413,origin);
   body=JSON.parse(raw);
  }catch{return output({error:'INVALID_JSON'},400,origin)}
  const service=Deno.env.get('IAD_CHAVE_SECRETA')||Deno.env.get('SUPABASE_SECRET_KEY')||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'';
  let config;
  if(!service)return output({error:'RESEARCH_AUDIT_UNAVAILABLE'},503,origin);
  const selecionado=body?.tenant_id;
  if(selecionado!=null&&(typeof selecionado!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(selecionado)))return output({error:'INVALID_TENANT_CONTEXT'},400,origin);
  if(profile.papel==='admin'&&!selecionado)return output({error:'TENANT_SELECTION_REQUIRED'},403,origin);
  if(profile.papel!=='admin'&&selecionado&&selecionado!==profile.tenant_id)return output({error:'AUTH_SCOPE_UNAVAILABLE'},403,origin);
  const tenantAlvo=selecionado||profile.tenant_id;
  if(!tenantAlvo)return output({error:'AUTH_SCOPE_UNAVAILABLE'},403,origin);
  if(selecionado||body?.action!=='metrics'){
   try{config=await resolverIAEmpresa(url,user.id,service,selecionado);}catch{return output({error:'IA_SCOPE_UNAVAILABLE'},503,origin);}
   if(selecionado&&(config.tenant_id!==tenantAlvo||!['byok','desativado'].includes(config.modo)))return output({error:'AUTH_SCOPE_UNAVAILABLE'},403,origin);
   if(body?.action!=='metrics'&&config.modo==='desativado')return output({error:'IA_DISABLED_FOR_TENANT'},403,origin);
  }
  if(body?.action==='preflight'){
   const selected=body.provider===undefined?'both':body.provider;
   if(!['both','OpenAI','Anthropic'].includes(selected))
    return output({error:'INVALID_PROVIDER'},422,origin);
   // Best-effort per-isolate cooldown; no paid model generation or search.
   const cooldownKey=user.id+'|'+tenantAlvo+'|'+selected;
   const last=preflightCooldown.get(cooldownKey)||0;
   if(Date.now()-last<30000)return output({error:'PREFLIGHT_RATE_LIMIT'},429,origin);
   if(preflightCooldown.size>500)preflightCooldown.clear();
   preflightCooldown.set(cooldownKey,Date.now());
   const choices=selected==='both'?['OpenAI','Anthropic']:[selected];
   const results=await Promise.all(choices.map(engine=>modelPreflight(engine,config)));
   return output({action:'preflight',results,
    note:'Metadados de modelo: nao executa web_search, nao usa quota de pesquisa e nao homologa a busca real.'},200,origin);
  }
  if(body?.action==='metrics'){
   if(!service)return output({error:'RESEARCH_AUDIT_UNAVAILABLE'},503,origin);
   const metrics=await auditMetrics(url,service,tenantAlvo);
   if(!metrics)return output({error:'RESEARCH_AUDIT_UNAVAILABLE'},503,origin);
   return output({action:'metrics',metrics,
    note:'Somente metadados agregados da empresa autorizada. Reservas anteriores ao diário não estão incluídas.'},200,origin);
  }
  const action=body?.action;
  if(!['search','investigate','signals','enrich'].includes(action))return output({error:'SEARCH_ONLY'},400,origin);
  let target=null;
  if(action==='investigate'||action==='signals'||action==='enrich'){
   try{target=targetedCompany(body.target,action==='investigate')}
   catch{return output({error:'INVALID_INVESTIGATION_TARGET'},422,origin)}
  }
  let f;try{f=filters(body.filters)}catch(e){return output({error:'INVALID_FILTERS',message:e.message},422,origin)}
  if(target){
   if(!f.uf||!f.cidade||!f.segmento||f.municipios.length||f.ddds.length||f.segmentos.length)
    return output({error:'INVESTIGATION_REQUIRES_EXACT_TERRITORY'},422,origin);
   f={...f,limit:target.cnpj?1:3};
  }
  // Explicit provider selection helps diagnose a failed provider without
  // charging for both. Invalid values are rejected before quota reservation.
  const provider=body.provider===undefined?'both':body.provider;
  if(!['both','OpenAI','Anthropic'].includes(provider))
   return output({error:'INVALID_PROVIDER'},422,origin);
  // User-provided segment names must belong to this authenticated tenant,
  // not to a catalog controlled by another tenant or an arbitrary prompt.
  if(f.catalogRequired){
   if(!tenantAlvo)return output({error:'SEGMENT_CATALOG_UNAVAILABLE'},503,origin);
   let catalog;
   try{
    const response=await fetch(url+'/rest/v1/segmentos?select=nome,ativo&tenant_id=eq.'+encodeURIComponent(tenantAlvo)+'&ativo=eq.true&limit=120',{
     headers:{Authorization:access,apikey:anon},signal:AbortSignal.timeout(6500)});
    if(!response.ok)return output({error:'SEGMENT_CATALOG_UNAVAILABLE'},503,origin);
    catalog=await response.json();
   }catch{return output({error:'SEGMENT_CATALOG_UNAVAILABLE'},503,origin)}
   if(!Array.isArray(catalog))return output({error:'SEGMENT_CATALOG_UNAVAILABLE'},503,origin);
   const allowed=new Set(catalog.filter(x=>x?.ativo!==false).map(x=>normalizedPlace(x.nome)));
   if(!f.segmentos.length||f.segmentos.some(x=>!allowed.has(normalizedPlace(x))))
    return output({error:'SEGMENT_NOT_AUTHORIZED'},422,origin);
  }
  const openai=aiKey('openai',config),claude=aiKey('anthropic',config);
  if((provider==='OpenAI'&&!openai)||(provider==='Anthropic'&&!claude))
   return output({error:'AI_PROVIDER_NOT_CONFIGURED',provider},503,origin);
  if(!openai&&!claude)return output({error:'AI_NOT_CONFIGURED',message:'A pesquisa precisa de uma das IAs ja configuradas no IaD.'},503,origin);
  if(!service)return output({error:'RESEARCH_AUDIT_UNAVAILABLE'},503,origin);
  // Reserve one research credit in Postgres BEFORE any external paid API call.
  // This RPC authenticates the actor from JWT, checks active tenant membership,
  // serializes concurrent requests per tenant and enforces daily quotas.
  // No database quota service -> no AI calls (fail closed).
  let quota;
  try {
   const reserved=await fetch(url+'/rest/v1/rpc/iad_market_search_reserve',{
    method:'POST',
    headers:selecionado?{Authorization:'Bearer '+service,apikey:service,'content-type':'application/json'}:{Authorization:access,apikey:anon,'content-type':'application/json'},
    body:selecionado?JSON.stringify({p_usuario:user.id,p_tenant:tenantAlvo}):'{}',signal:AbortSignal.timeout(6500)
   });
   if(!reserved.ok)return output({error:'SEARCH_QUOTA_UNAVAILABLE'},503,origin);
   quota=await reserved.json();
  }catch{return output({error:'SEARCH_QUOTA_UNAVAILABLE'},503,origin)}
  if(quota?.allowed===false)return output({error:'SEARCH_QUOTA_EXCEEDED',scope:quota.scope||'unknown'},429,origin);
  if(quota?.allowed!==true)return output({error:'SEARCH_QUOTA_UNAVAILABLE'},503,origin);
  // Após a reserva, iniciar diário ANTES de custear qualquer provedor.
  const auditId=await auditStart(url,service,{tenant_id:tenantAlvo,id:user.id},action,provider);
  if(!auditId)return output({error:'RESEARCH_AUDIT_UNAVAILABLE',
   note:'A cota pode ter sido reservada, mas nenhuma IA foi chamada.'},503,origin);
  const auditActor={tenant_id:tenantAlvo,id:user.id};
  const jobs=[];
  if(openai&&provider!=='Anthropic')jobs.push({engine:'OpenAI',promise:queryAI('OpenAI',openai,f,target,action,config)});
  if(claude&&provider!=='OpenAI')jobs.push({engine:'Anthropic',promise:queryAI('Anthropic',claude,f,target,action,config)});
  const outcomes=await Promise.allSettled(jobs.map(x=>x.promise));
  // A provider returning JSON without a recorded web_search execution
  // is not a successful market search, even when its text looks plausible.
  const results=outcomes.filter(x=>x.status==='fulfilled'&&x.value?.searched===true).map(x=>x.value);
  const failedProviders=jobs.filter((x,i)=>outcomes[i].status==='rejected'||(outcomes[i].status==='fulfilled'&&outcomes[i].value?.searched!==true)).map(x=>x.engine);
  // Only coarse diagnostic categories: no prompts, API keys, identities or company data.
  const failures=[];
  for(let i=0;i<outcomes.length;i++){
   const outcome=outcomes[i];
   if(outcome.status==='rejected'){
    const reason=String(outcome.reason?.message||'').slice(0,100);
    const category=/^IA_HTTP_\d{3}$/.test(reason)?reason:/^IA_(TIMEOUT|FETCH_FAILURE|INVALID_JSON)$/.test(reason)?reason.slice(3):'UNKNOWN_FAILURE';
    failures.push({provider:jobs[i].engine,category});
    console.warn('[market-search] provider_failure',JSON.stringify({provider:jobs[i].engine,category}));
   }else if(outcome.value?.searched!==true){
    const category=outcome.value?.failureCategory||'WEB_SEARCH_NOT_COMPLETED';
    failures.push({provider:jobs[i].engine,category});
    console.warn('[market-search] provider_failure',JSON.stringify({provider:jobs[i].engine,category}));
   }
  }
  if(!results.length){
   const stored=await auditFinish(url,service,auditId,auditActor,results,failedProviders,0);
   return output({error:'AI_SEARCH_UNAVAILABLE',failedProviders,failures,
    researchId:auditId,auditStatus:stored?'RECORDED':'INCOMPLETE'},502,origin);
  }
  const partial=failedProviders.length>0;
  if(action==='enrich'){
   const enriched=combineProfessionalContacts(results,target);
   console.info('[market-search] enrichment_summary',JSON.stringify({
    completedProviders:results.length,...enriched.diagnostico}));
   const stored=await auditFinish(url,service,auditId,auditActor,results,failedProviders,enriched.decisores.length);
   return output({researchId:auditId,auditStatus:stored?'RECORDED':'INCOMPLETE',
    action:'enrich',decisores:enriched.decisores,diagnostico:enriched.diagnostico,
    providers:results.map(x=>x.engine),failedProviders,failures,partial,
    usage:results.map(x=>x.usage),retrievedAt:new Date().toISOString(),
    verifiedContacts:0,contactStatus:'PROFISSIONAIS_CITADOS_NAO_VERIFICADOS',
    warning:'Contatos profissionais relatados por IAs e associados a URLs citadas. Cargos, vínculos e e-mails NÃO foram verificados independentemente. Sem telefones pessoais, sem enriquecimento oculto e nenhuma gravação no CRM.'},200,origin);
  }
  if(action==='signals'){
   const signals=combineSignals(results,target);
   // Não inserir eventos nas tabelas nem afetar score ou Pipeline.
   console.info('[market-search] signals_summary',JSON.stringify({
    completedProviders:results.length,...signals.diagnostico}));
   const stored=await auditFinish(url,service,auditId,auditActor,results,failedProviders,signals.sinais.length);
   return output({researchId:auditId,auditStatus:stored?'RECORDED':'INCOMPLETE',
    action:'signals',sinais:signals.sinais,diagnostico:signals.diagnostico,
    providers:results.map(x=>x.engine),failedProviders,failures,partial,
    usage:results.map(x=>x.usage),retrievedAt:new Date().toISOString(),
    verifiedSignals:0,signalStatus:'HIPOTESES_COM_URL_CITADA',
    warning:'Sinais externos relatados pela IA e associados a URLs citadas. A ligação do evento com o CNPJ, a data e o conteúdo ainda exigem revisão humana. Não significa intenção de compra. Nenhum dado foi importado.'},200,origin);
  }
  const diagnostics={};
  // Um provedor pode mencionar outras empresas no texto. Nunca permitir que
  // elas contaminem uma investigação com CNPJ exato, nem herdar suas fontes.
  const focusedResults=target?results.map(r=>({...r,parsed:{empresas:
   (Array.isArray(r.parsed?.empresas)?r.parsed.empresas:[])
    .filter(entry=>target.cnpj?cnpjReal(entry?.cnpj)===target.cnpj:
      sameCompanyName(entry,target.nome)).slice(0,target.cnpj?1:3)}})):results;
  const companies=combineAI(focusedResults,f.limit,f,diagnostics,{allowUncited:action==='search'});
  console.info('[market-search] filtering_summary',JSON.stringify({completedProviders:results.length,...diagnostics}));
  const stored=await auditFinish(url,service,auditId,auditActor,results,failedProviders,companies.length);
  return output({researchId:auditId,auditStatus:stored?'RECORDED':'INCOMPLETE',
   action,data:companies,diagnostics,
   source:'Pesquisa web '+results.map(x=>x.engine==='OpenAI'?'ChatGPT':'Claude').join(' + '),
   providers:results.map(x=>x.engine),failedProviders,failures,partial,
   usage:results.map(x=>x.usage),retrievedAt:new Date().toISOString(),
   ...(target?{targetMatch:target.cnpj?
    (companies.length?'CNPJ_RELATADO_PELO_PROVEDOR':'CNPJ_NAO_CORROBORADO'):
    (companies.length?'IDENTIDADE_SUGERIDA_NAO_VERIFICADA':'IDENTIDADE_NAO_LOCALIZADA')}:{}),
   ...(action==='search'?{discoveryPlan:{
     sectorExpansion:discoveryTaxonomy(f).length?'automotivo_mobilidade':'sem_taxonomia_expandida',
     familyCount:discoveryTaxonomy(f).length,
     families:[...discoveryTaxonomy(f)],
     municipalityCount:f.municipios.length||(f.cidade?1:0),
     requestedLimit:f.limit,
     coverage:'amostragem_exploratoria',
     allFamiliesIndividuallySearched:false
   }}:{}),
   total:null,hasMore:target?false:null,coverage:'exploratoria',coverageStatus:'unknown',
   territoryVerified:false,warning:(partial?'Uma ou mais IAs nao concluiram a pesquisa; cobertura parcial. ':'')+
   (target?(target.cnpj?
    'Investigação adicional com pesquisa web independente. O CNPJ foi relatado pela IA, mas vínculo empresarial e fontes exigem revisão humana. ':
    'Busca por nome e território: identidade e CNPJ eventualmente relatado exigem validação em fonte independente. Nenhuma empresa foi confirmada. '):
    'Pesquisa exploratoria; nao equivale ao universo integral de CNPJs. ')+
   'Nenhum registro foi importado.'},200,origin);
 }catch{return output({error:'SEARCH_UNAVAILABLE'},502,origin)}
});
