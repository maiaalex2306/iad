import assert from 'node:assert/strict';
import {autorizarEmail,filtroCaixas,escopoFila,mensagemDaCaixa} from './escopo.ts';
const u='11111111-1111-4111-8111-111111111111',v='22222222-2222-4222-8222-222222222222',a='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const base='https://test.invalid',token='Bearer synthetic-token',chave='synthetic-key';
const profile={id:u,papel:'usuario',ativo:true,tenant_id:a,tenants:{ativo:true}};
function fake(p:unknown,status=200,loginStatus=200){
 let calls=0;
 const http=(async(input:RequestInfo|URL,init?:RequestInit)=>{
  calls++;
  assert.equal(new Headers(init?.headers).get('authorization'),token);
  const path=String(input);
  if(path.endsWith('/auth/v1/user'))return Response.json({id:u},{status:loginStatus});
  assert.ok(path.includes('id=eq.'+u)&&path.includes('tenants!perfis_tenant_id_fkey(ativo)'));
  return Response.json(p===null?[]:[p],{status});
 }) as typeof fetch;
 return {http,count:()=>calls};
}
Deno.test('authorized seller and manager scope, exactly two HTTP requests',async()=>{
 for(const papel of ['usuario','gestor']){
  const f=fake({...profile,papel});
  assert.deepEqual(await autorizarEmail(base,chave,token,f.http),{ok:true,donoId:u,tenantId:a});assert.equal(f.count(),2);
 }
});
Deno.test('active global admin retains own mailboxes across tenants',async()=>{
 const f=fake({...profile,papel:'admin',tenant_id:null,tenants:null});
 assert.deepEqual(await autorizarEmail(base,chave,token,f.http),{ok:true,donoId:u});
});
Deno.test('inactive user, finder, blocked company, missing company or profile, foreign identity and failed lookup denied',async()=>{
 for(const p of [{...profile,ativo:false},{...profile,papel:'finder'},{...profile,tenants:{ativo:false}},{...profile,tenant_id:null},{...profile,tenants:null},{...profile,id:v},null]){
  const f=fake(p);assert.equal((await autorizarEmail(base,chave,token,f.http)).ok,false);
 }
 const f=fake(profile,403);assert.equal((await autorizarEmail(base,chave,token,f.http)).ok,false);
});
Deno.test('invalid/missing token and login failure do not reach profile',async()=>{
 const f=fake(profile,200,401);
 assert.equal((await autorizarEmail(base,chave,'',f.http)).ok,false);assert.equal(f.count(),0);
 assert.equal((await autorizarEmail(base,chave,token,f.http)).ok,false);assert.equal(f.count(),1);
});
Deno.test('same address, different owner or company cannot be dispatched',()=>{
 const box={id:'box',tenant_id:a,dono_id:u,endereco:'same@example.test'};
 const msg={estado:'fila',tenant_id:a,dono_id:u,caixa:box.endereco};
 assert.ok(mensagemDaCaixa(msg,box));
 for(const m of [{...msg,tenant_id:b},{...msg,dono_id:v},{...msg,dono_id:undefined},{...msg,estado:'enviada'},{...msg,caixa:'other@example.test'}])assert.equal(mensagemDaCaixa(m,box),false);
 const q=new URLSearchParams(escopoFila(box).slice(1));assert.equal(q.get('tenant_id'),'eq.'+a);assert.equal(q.get('dono_id'),'eq.'+u);assert.equal(q.get('caixa'),'eq.'+box.endereco);
 assert.equal(filtroCaixas(u,a),'&dono_id=eq.'+u+'&tenant_id=eq.'+a);assert.equal(filtroCaixas(),'');
});

Deno.test('Finder autenticado requer vínculo confirmado; não usa tenant fornecido pelo cliente',async()=>{
 for(const allowed of [true,false]){
 const http=(async(input:RequestInfo|URL,init?:RequestInit)=>{
  assert.equal(new Headers(init?.headers).get('authorization'),token);
  const path=String(input);if(path.endsWith('/auth/v1/user'))return Response.json({id:u});
  if(path.includes('/perfis?'))return Response.json([{id:u,papel:'finder',ativo:false,tenant_id:null}]);
  assert.ok(path.endsWith('/rpc/iad_finder_email_contexto'));assert.equal(init?.method,'POST');
  return allowed?Response.json({usuario_id:u,tenant_id:a,finder_id:v}):Response.json({message:'denied'},{status:403});
 }) as typeof fetch;
 assert.equal((await autorizarEmail(base,chave,token,http)).ok,allowed);
 }
});
