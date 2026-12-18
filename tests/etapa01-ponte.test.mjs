import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../ponte/worker.js';
class KV {
 constructor(){this.map=new Map();this.gets=0;this.lists=0;this.writes=0;this.deletes=0;}
 async get(k){this.gets++;return Array.isArray(k)?new Map(k.map(n=>[n,this.map.get(n)??null])):this.map.get(k)??null;}
 async put(k,v){this.writes++;this.map.set(k,v);}
 async delete(k){this.deletes++;this.map.delete(k);}
 async list({prefix,limit,cursor}){this.lists++;const all=[...this.map.keys()].filter(k=>k.startsWith(prefix)).sort();const start=Number(cursor||0);return {keys:all.slice(start,start+limit).map(name=>({name})),list_complete:start+limit>=all.length,cursor:String(start+limit)};}
}
const env=()=>({LEADS:new KV(),CHAVE_ESCRITA:'legacy-write',CHAVE_LEITURA:'legacy-read',CHAVES_POR_EMPRESA:JSON.stringify({a:{escrita:'a-write',leitura:'a-read'},b:{escrita:'b-write',leitura:'b-read'}}),CONEXOES_POR_EMPRESA:JSON.stringify({a:{one:{escrita:'one-write',leitura:'one-read'},two:{escrita:'two-write',leitura:'two-read'}}})});
const req=(e,path,method='GET',body)=>worker.fetch(new Request('https://example.test'+path,{method,body:body===undefined?undefined:JSON.stringify(body),headers:body===undefined?undefined:{'content-type':'application/json'}}),e);
const read=async(e,path)=>{const r=await req(e,path);assert.equal(r.status,200);return (await r.json()).itens;};
test('unknown, malformed, duplicate and partial scope never use legacy credentials',async()=>{
 const e=env();for(const p of ['/?e=unknown&token=legacy-read','/?e=a!&token=a-read','/?e=&token=legacy-read','/?e=a&e=b&token=a-read','/?e=a&c=unknown&token=a-read','/?c=one&token=legacy-read','/?e=a&token=legacy-read','/?e=b&token=a-read','/?e=a&token=a-write','/?e=a&token=a-read&token=b-read'])assert.equal((await req(e,p)).status,401,p);
 assert.equal((await req(e,'/?e=unknown&k=legacy-write','POST',{name:'bad'})).status,401);
 e.CHAVES_POR_EMPRESA=JSON.stringify({a:{leitura:'a-read'}});assert.equal((await req(e,'/?e=a&k=legacy-write','POST',{})).status,401);
 e.CHAVES_POR_EMPRESA='{broken';assert.equal((await req(e,'/?token=legacy-read')).status,401);
 assert.equal(e.LEADS.gets+e.LEADS.lists+e.LEADS.writes,0);
});
test('reused key across scopes or read/write roles is denied',async()=>{
 const e=env();e.CHAVES_POR_EMPRESA=JSON.stringify({a:{escrita:'a-write',leitura:'legacy-read'},b:{escrita:'b-write',leitura:'b-read'}});
 assert.equal((await req(e,'/?e=a&token=legacy-read')).status,401);assert.equal((await req(e,'/?token=legacy-read')).status,401);
 assert.equal((await req(e,'/?e=b&token=b-read')).status,200);
});
test('corporate, two individual connections and legacy are isolated; existing keys unchanged',async()=>{
 const e=env();await e.LEADS.put('e:a:lead:old',JSON.stringify({id:'old',dados:{name:'existing'}}));
 for(const [scope,k,token] of [['&e=a','a-write','a-read'],['&e=b','b-write','b-read'],['&e=a&c=one','one-write','one-read'],['&e=a&c=two','two-write','two-read'],['','legacy-write','legacy-read']]){
   const r=await req(e,'/?k='+k+scope,'POST',{name:k});assert.equal(r.status,200);
   const items=await read(e,'/?token='+token+scope);assert.equal(items.length,k==='a-write'?2:1);assert.ok(items.some(x=>x.dados.name===k));
 }
 assert.equal((await req(e,'/?e=a&c=two&token=one-read')).status,401);
 const items=await read(e,'/?e=a&c=one&token=one-read');const id=items[0].id;
 await req(e,'/?e=a&c=two&token=two-read','POST',{marcar:[id]});
 assert.equal((await read(e,'/?e=a&c=one&token=one-read')).length,1);
 const ack=await req(e,'/?e=a&c=one&token=one-read','POST',{marcar:[id]});assert.deepEqual(await ack.json(),{ok:true,removidos:1});
 assert.equal((await read(e,'/?e=a&c=one&token=one-read')).length,0);assert.equal((await read(e,'/?e=a&token=a-read')).length,2);
});
test('tracked link records opening only in its connection and HEAD remains read-only',async()=>{
 const e=env(),r=await req(e,'/links?e=a&c=one&token=one-read','POST',{destino:'https://example.org/doc'});assert.equal(r.status,200);
 const link=await r.json();const p=new URL(link.url).pathname;const before=e.LEADS.writes;
 assert.equal((await req(e,p,'HEAD')).status,302);assert.equal(e.LEADS.writes,before);
 assert.equal((await req(e,p)).status,302);
 assert.equal((await read(e,'/aberturas?e=a&c=one&token=one-read')).length,1);
 assert.equal((await read(e,'/aberturas?e=a&token=a-read')).length,0);
});
test('500 items in five bulk reads, one list, no deletes; both routes preserve original keys',async()=>{
 const e=env();for(let i=0;i<510;i++){const id=String(i).padStart(4,'0');e.LEADS.map.set('e:a:lead:'+id,JSON.stringify({id}));e.LEADS.map.set('e:a:abertura:'+id,JSON.stringify({id}));}
 for(const p of ['/?e=a&token=a-read','/aberturas?e=a&token=a-read']){
  e.LEADS.gets=e.LEADS.lists=0;const t=performance.now();const items=await read(e,p);assert.equal(items.length,500);assert.equal(items[0].id,'0000');assert.equal(items[499].id,'0499');assert.equal(e.LEADS.gets,5);assert.equal(e.LEADS.lists,1);assert.equal(e.LEADS.deletes,0);console.log('LH_KV_BULK '+JSON.stringify({path:p.split('?')[0],items:items.length,reads:e.LEADS.gets,lists:e.LEADS.lists,simulatedMs:performance.now()-t}));
 }
 assert.equal(e.LEADS.map.size,1020);
});

test('webhook preserves non-array envelopes and scalar payloads without false zero receipt',async()=>{
 const e=env();const cases=[{data:{name:'one'}},{items:'raw'},null,42,{data:[{name:'two'}]},{items:[{name:'three'}]},[{name:'four'}],{name:'five'}];
 for(const body of cases){const r=await req(e,'/?e=a&k=a-write','POST',body);assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,recebidos:1});}
 const items=(await read(e,'/?e=a&token=a-read')).map(x=>JSON.stringify(x.dados)).sort();
 assert.deepEqual(items,[{data:{name:'one'}},{items:'raw'},{conteudo_bruto:'null'},{conteudo_bruto:'42'},{name:'two'},{name:'three'},{name:'four'},{name:'five'}].map(x=>JSON.stringify(x)).sort());
 const empty=await req(e,'/?e=a&k=a-write','POST',{data:[]});assert.deepEqual(await empty.json(),{ok:true,recebidos:0});assert.equal(e.LEADS.writes,8);
});

test('legacy fallback is restricted to the explicitly named company',async()=>{
 const e=env();e.IAD_LH_LEGADO_EMPRESA='bio';assert.equal((await req(e,'/?e=bio&k=legacy-write','POST',{name:'existing'})).status,200);
 assert.equal((await read(e,'/?e=bio&token=legacy-read')).length,1);
 assert.equal((await req(e,'/?e=other&token=legacy-read')).status,401);assert.equal((await req(e,'/?e=bio&c=one&token=legacy-read')).status,401);
});
test('generated keys authorize dynamically and never fall back on denial',async()=>{
 const e=env(),a='11111111-1111-4111-8111-111111111111',c='22222222-2222-4222-8222-222222222222',w='iad1_w_'+'a'.repeat(64),r='iad1_r_'+'b'.repeat(64);
 e.IAD_LH_AUTH_URL='https://fixture.supabase.co/functions/v1/lh-auth';const old=globalThis.fetch;let calls=0;
 globalThis.fetch=async(u,o)=>{calls++;const b=JSON.parse(o.body);return Response.json({ok:b.tenant===a&&b.conexao===c&&(b.tipo==='escrita'?b.chave===w:b.chave===r)},{status:b.tenant===a&&b.conexao===c&&(b.tipo==='escrita'?b.chave===w:b.chave===r)?200:401});};
 try{assert.equal((await req(e,'/?e='+a+'&c='+c+'&k='+w,'POST',{fixture:true})).status,200);assert.equal((await read(e,'/?e='+a+'&c='+c+'&token='+r)).length,1);assert.equal((await req(e,'/?e='+a+'&c='+c+'&token='+w)).status,401);assert.equal((await req(e,'/?e='+c+'&c='+c+'&token='+r)).status,401);assert.equal(calls,3);assert.equal((await read(e,'/?token=legacy-read')).length,0);assert.equal(calls,3);}finally{globalThis.fetch=old;}
});

test('dynamic authorization is compatible with older Worker runtimes and refuses redirects',async()=>{
 const e=env(),a='11111111-1111-4111-8111-111111111111',c='22222222-2222-4222-8222-222222222222',r='iad1_r_'+'b'.repeat(64);
 e.IAD_LH_AUTH_URL='https://fixture.supabase.co/functions/v1/lh-auth';const old=globalThis.fetch;let calls=0,redirect=false;
 globalThis.fetch=async(url,opt)=>{calls++;if(opt.redirect==='error')throw new TypeError('fetch_redirect_error not enabled');assert.equal(opt.redirect,'manual');return redirect?new Response(null,{status:302,headers:{location:'https://untrusted.example/'}}):Response.json({ok:true});};
 try{assert.equal((await req(e,'/?e='+a+'&c='+c+'&token='+r)).status,200);redirect=true;assert.equal((await req(e,'/?e='+a+'&c='+c+'&token='+r)).status,401);assert.equal(calls,2);}finally{globalThis.fetch=old;}
});
