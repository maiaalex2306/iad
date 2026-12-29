// Real GoTrue JWT + PostgREST + PostgreSQL local. Nunca utiliza produção.
import assert from 'node:assert/strict';
const base=process.env.API_URL,anon=process.env.ANON_KEY,service=process.env.SERVICE_ROLE_KEY;
if(!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base||'')||!anon||!service)throw Error('Exige Supabase local descartável');
async function call(path,method,token,body){
 const r=await fetch(base+path,{method,headers:{apikey:token===service?service:anon,authorization:'Bearer '+token,'content-type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body)});
 let data=await r.text();try{data=JSON.parse(data)}catch{}
 return {status:r.status,data};
}
async function ok(path,method,token,body){const r=await call(path,method,token,body);assert.ok(r.status>=200&&r.status<300,method+' '+path+' '+r.status+' '+JSON.stringify(r.data).slice(0,500));return r.data}
const rpc=(name,token,body)=>ok('/rest/v1/rpc/'+name,'POST',token,body);
const denied=async(name,token,body)=>{const r=await call('/rest/v1/rpc/'+name,'POST',token,body);assert.ok(r.status>=400,name+' permitiu operação indevida')};
const tag=Date.now().toString(36);
const [ta,tb]=await ok('/rest/v1/tenants','POST',service,[{nome:'MP-A-'+tag},{nome:'MP-B-'+tag}]);
async function user(name,tenant,papel){
 const email='mp-'+tag+'-'+name+'@homolog.invalid',password='Local-Only-2026!mp';
 const u=await ok('/auth/v1/admin/users','POST',service,{email,password,email_confirm:true});
 await ok('/rest/v1/perfis?id=eq.'+u.id,'PATCH',service,{tenant_id:tenant,papel,ativo:true});
 const s=await ok('/auth/v1/token?grant_type=password','POST',anon,{email,password});
 return {id:u.id,token:s.access_token};
}
const manager=await user('gestor',ta.id,'gestor'),seller=await user('vendedor',ta.id,'usuario'),other=await user('outra',tb.id,'gestor');
const g=manager.token,s=seller.token,o=other.token;
const cat=t=>ok('/rest/v1/pipelines?select=id,tenant_id,nome,padrao,ativo,revisao,pipeline_etapas(id,tenant_id,pipeline_id,nome,ordem,funcao_comercial,tipo,cor,ativo)','GET',t);
assert.equal((await cat(g)).length,1);assert.equal((await cat(o)).length,1);
const cols=[{nome:'Mapear',funcao_comercial:'Prospecção'},{nome:'Atender',funcao_comercial:'Conexão'},{nome:'Diagnóstico 1',funcao_comercial:'Diagnóstico'},{nome:'Diagnóstico 2',funcao_comercial:'Diagnóstico'},{nome:'Contrato',funcao_comercial:'Venda'}];
const body={p_tenant:ta.id,p_nome:'Operação '+tag,p_etapas:cols};
await denied('iad_pipeline_criar',s,body);await denied('iad_pipeline_criar',o,body);
const p=await rpc('iad_pipeline_criar',g,body);
const pipeline=(await cat(s)).find(x=>x.id===p),es=pipeline.pipeline_etapas.sort((a,b)=>a.ordem-b.ordem);
assert.equal(es.length,5);assert.ok(!(await cat(o)).some(x=>x.id===p));
const route={p_tenant:ta.id,p_campanha:'Campanha '+tag,p_funcao:'Conexão',p_pipeline:p,p_etapa:es[1].id};
await rpc('iad_pipeline_rota_salvar',g,route);await denied('iad_pipeline_rota_salvar',s,route);await denied('iad_pipeline_rota_salvar',o,route);
const id='mp-'+tag;
const payload={id,tenant_id:ta.id,dono_id:seller.id,titulo:'Oportunidade teste',valor:500,etapa:'Conexão',campanha:'Campanha '+tag,eventos:[{titulo:'Resposta real de fixture'}]};
const [created]=await ok('/rest/v1/oportunidades','POST',s,payload);
assert.equal(created.pipeline_id,p);assert.equal(created.etapa_id,es[1].id);assert.equal(created.etapa,payload.etapa);
assert.equal((await ok('/rest/v1/oportunidades?id=eq.'+id,'GET',o)).length,0);
const patch={p_id:id,p_tenant_id:ta.id,p_revisao:created.revisao,p_patch:{pipeline_id:p,etapa_id:es[2].id},p_operation_id:'mp-cas-'+tag};
const [moved]=await rpc('iad_oportunidade_cas_idempotente',s,patch);assert.equal(moved.estado,'ok');
const [again]=await rpc('iad_oportunidade_cas_idempotente',s,patch);assert.equal(again.revisao_atual,moved.revisao_atual);
const [m2]=await rpc('iad_oportunidade_cas',s,{p_id:id,p_tenant_id:ta.id,p_revisao:moved.revisao_atual,p_patch:{pipeline_id:p,etapa_id:es[3].id}});assert.equal(m2.estado,'ok');
const [outside]=await rpc('iad_oportunidade_cas',o,{p_id:id,p_tenant_id:ta.id,p_revisao:m2.revisao_atual,p_patch:{valor:0}});assert.equal(outside.estado,'conflito_ou_inacessivel');
const [saved]=await ok('/rest/v1/oportunidades?id=eq.'+id,'GET',g);
assert.equal(saved.etapa_id,es[3].id);assert.equal(saved.etapa,'Diagnóstico');assert.equal(Number(saved.valor),500);assert.equal(saved.eventos.length,3);
await denied('iad_pipeline_ativar',g,{p_tenant:ta.id,p_pipeline:p,p_revisao:0,p_ativo:false});
const edited=es.map(({id,nome,funcao_comercial,cor})=>({id,nome,funcao_comercial,cor}));edited[3].nome='Diagnóstico final';
assert.equal(Number(await rpc('iad_pipeline_editar',g,{p_tenant:ta.id,p_pipeline:p,p_revisao:0,p_nome:pipeline.nome,p_etapas:edited})),1);
assert.equal((await cat(s)).find(x=>x.id===p).pipeline_etapas.find(x=>x.id===es[3].id).nome,'Diagnóstico final');
const [legacy]=await ok('/rest/v1/oportunidades','POST',service,{id:'legacy-'+tag,tenant_id:ta.id,titulo:'Integração legada',etapa:'Conexão'});
assert.ok(legacy.pipeline_id&&legacy.etapa_id);assert.notEqual(legacy.pipeline_id,p);
console.log('MP_AUTH_HTTP_PASS: 2 tenants, 3 sessões JWT reais, rota, CAS, idempotência, isolamento, edição, persistência e integração legada.');
