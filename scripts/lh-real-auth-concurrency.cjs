'use strict';
// GoTrue and PostgREST real, disposable localhost ONLY. No production data or credentials.
const assert=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');
const {spawn,execFileSync}=require('node:child_process');
const {performance}=require('node:perf_hooks');
const base=process.env.API_URL,anon=process.env.ANON_KEY,service=process.env.SERVICE_ROLE_KEY,db=process.env.DB_URL;
assert.match(base||'',/^http:\/\/(127\.0\.0\.1|localhost):54321$/);
assert.match(db||'',/^postgresql:\/\/postgres:postgres@127\.0\.0\.1:54322\/postgres$/);
assert.ok(anon&&service);
const sql=s=>execFileSync('psql',[db,'-XAt','-v','ON_ERROR_STOP=1','-c',s],{encoding:'utf8',timeout:5000}).trim();
const sha=x=>createHash('sha256').update(x).digest('hex');
async function req(route,method,token,body){
 const r=await fetch(base+route,{method,headers:{apikey:anon,authorization:'Bearer '+token,'content-type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
 const d=await r.json().catch(()=>null);return {status:r.status,data:d};
}
async function ok(...args){const r=await req(...args);assert.ok(r.status>=200&&r.status<300,args[1]+' '+args[0].split('?')[0]+' HTTP '+r.status);return r.data;}
async function user(tenant){
 const email=randomUUID()+'@example.test',password=randomUUID()+'Aa!1';
 const u=await ok('/auth/v1/admin/users','POST',service,{email,password,email_confirm:true});
 await ok('/rest/v1/perfis?id=eq.'+u.id,'PATCH',service,{tenant_id:tenant,papel:'usuario',ativo:true});
 const s=await ok('/auth/v1/token?grant_type=password','POST',anon,{email,password});
 assert.ok(s.access_token);return {id:u.id,token:s.access_token};
}
async function main(){
 const tenants=await ok('/rest/v1/tenants','POST',service,[{nome:'Fixture LH A'},{nome:'Fixture LH B'}]);
 const t=tenants[0].id,other=tenants[1].id;
 const [a,b,c]=await Promise.all([user(t),user(t),user(other)]);
 const g=(label,account)=>[{i:0,key:sha(label),ids:[label],contaKeys:[sha(account)],pessoa:sha(label+'-pessoa')}];
 const reserve=(u,tenant,token,groups)=>req('/rest/v1/rpc/iad_lh_reservar','POST',u.token,{p_tenant:tenant,p_token:token,p_grupos:groups});
 const ta=randomUUID(),tb=randomUUID(),ga=g('same-account-a','same-company'),gb=g('same-account-b','same-company');
 const child=spawn('psql',[db,'-XAt','-v','ON_ERROR_STOP=1'],{stdio:['pipe','pipe','pipe']});
 let output='',err='';child.stderr.on('data',d=>{err+=d});
 const locked=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('lock barrier timeout')),5000);child.on('error',e=>{clearTimeout(timer);reject(e)});child.on('exit',code=>{clearTimeout(timer);reject(Error('lock barrier exit '+code))});child.stdout.on('data',d=>{output+=d;if(output.includes('LOCKED')){clearTimeout(timer);resolve()}})});
 child.stdin.write("BEGIN; SELECT pg_advisory_xact_lock(hashtextextended('iad_lh:"+t+"',0)); SELECT 'LOCKED';\n");
 let pa,pb,waiters=0,start;
 try{
  await locked;start=performance.now();
  pa=reserve(a,t,ta,ga);pb=reserve(b,t,tb,gb);
  for(let i=0;i<40;i++){waiters=Number(sql("select count(*) from pg_locks where locktype='advisory' and not granted"));if(waiters>=2)break;await new Promise(r=>setTimeout(r,100));}
 }finally{child.stdin.end('COMMIT;\\q\n');}
 assert.ok(pa&&pb,'requests dispatched');const [ra,rb]=await Promise.all([pa,pb]);
 assert.ok(waiters>=2,'both independent RPCs actually waiting on the DB barrier');
 assert.equal(ra.status,200);assert.equal(rb.status,200);
 const states=[ra.data[0].estado,rb.data[0].estado];assert.deepEqual(states.slice().sort(),['ocupado','reservado']);
 const rows=Number(sql("select count(*) from iad_lh_interno.recebimentos where tenant_id='"+t+"' and entrega_id in ('same-account-a','same-account-b')"));
 assert.equal(rows,1);const winner=states[0]==='reservado'?{u:a,token:ta,groups:ga}:{u:b,token:tb,groups:gb};
 const replay=await reserve(winner.u,t,winner.token,winner.groups);assert.equal(replay.data[0].estado,'reservado');
 const cross=await reserve(c,t,randomUUID(),g('bad','bad'));assert.ok(cross.status>=400);
 const isolated=await reserve(c,other,randomUUID(),g('other','same-company'));assert.equal(isolated.data[0].estado,'reservado');
 const independent=await reserve(b,t,randomUUID(),g('independent','independent-company'));assert.equal(independent.data[0].estado,'reservado');
 console.log('LH_REAL_AUTH_CONCURRENCY_PASS '+JSON.stringify({authenticatedUsers:3,tenants:2,simultaneousWaiting:waiters,states,receipts:rows,elapsedMs:Math.round(performance.now()-start),crossTenantDenied:true,independentAccount:true,productionData:false}));
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
