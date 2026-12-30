// One small, explicitly requested provider call. Never transmit CRM data or return a key.
type Config={base:string;service:string;actor:string;tenant:string;rapido:boolean;permitirOpus:boolean;modeloSemOpus:string;http?:typeof fetch};
const urls:Record<string,string>={anthropic:'https://api.anthropic.com/v1/messages',openai:'https://api.openai.com/v1/chat/completions',groq:'https://api.groq.com/openai/v1/chat/completions'};
const uuid=(v:unknown)=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const count=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=1000000?v:null;
// Nunca devolve o corpo de erro do provedor: ele pode conter dados sensíveis.
function diagnosticarRecusa(status:number,payload:unknown):string{
 const error=(payload as {error?:{message?:unknown}}|null)?.error;
 const msg=String(error?.message||'').toLowerCase();
 if(/credit balance|insufficient (credits|funds|balance|quota)|billing hard limit|purchase credits|payment required/.test(msg)||status===402)return 'Créditos insuficientes na conta de API desta empresa. Confira o faturamento do provedor.';
 if(/spend limit|spending limit|budget (limit|exceeded)|monthly limit/.test(msg))return 'Limite financeiro atingido na organização ou workspace da empresa. Confira os limites no provedor.';
 if(status===401)return 'A chave de API desta empresa foi recusada. Confira se está válida e ativa no provedor.';
 if(status===403)return 'Acesso recusado pelo provedor. Confira as permissões da chave e do workspace.';
 if(status===404)return 'Modelo ou recurso não disponível para esta chave. Confira o identificador e a disponibilidade no provedor.';
 if(status===429)return 'Limite de requisições ou tokens atingido. Confira os limites da API desta empresa.';
 if(status>=500)return 'Provedor temporariamente indisponível (HTTP '+status+').';
 return 'Requisição recusada pelo provedor (HTTP '+status+'). Confira modelos, faturamento e permissões da conta.';
}
export async function testarEmpresa(c:Config):Promise<{status:number;body:Record<string,unknown>}>{
 const http=c.http||fetch;
 const resposta=(status:number,body:Record<string,unknown>)=>({status,body});
 if(!c.base||!c.service||!uuid(c.actor)||!uuid(c.tenant)||typeof c.rapido!=='boolean')return resposta(400,{erro:'Teste inválido ou indisponível.'});
 const rpc=async(n:string,body:Record<string,unknown>)=>{const r=await http(c.base+'/rest/v1/rpc/'+n,{method:'POST',headers:{apikey:c.service,authorization:'Bearer '+c.service,'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(6500)});if(!r.ok)throw Error('rpc');return await r.json();};
 let z;try{z=await rpc('iad_ia_teste_iniciar',{p_usuario:c.actor,p_tenant:c.tenant,p_rapido:c.rapido});}catch{return resposta(503,{erro:'Não foi possível confirmar autorização do teste.'});}
 if(z?.estado==='aguarde')return resposta(429,{erro:'Aguarde 30 segundos entre testes da empresa.'});
 if(z?.estado==='inacessivel')return resposta(403,{erro:'Empresa não autorizada.'});
 if(z?.estado!=='ok'||!uuid(z.id)||!Object.hasOwn(urls,z.provedor)||typeof z.chave!=='string'||!z.chave||typeof z.modelo!=='string')return resposta(409,{erro:'Configure a chave e os modelos próprios antes de testar.'});
 let modelo=String(z.modelo);if(!c.rapido&&z.provedor==='anthropic'&&!c.permitirOpus&&/^claude-opus-/.test(modelo))modelo=c.modeloSemOpus;
 let estado='falha',status:number|null=null,input:number|null=null,output:number|null=null,diagnostico='';
 const anth=z.provedor==='anthropic';const headers:Record<string,string>={'content-type':'application/json'};
 if(anth){headers['x-api-key']=z.chave;headers['anthropic-version']='2023-06-01';}else headers.authorization='Bearer '+z.chave;
 const body:Record<string,unknown>={model:modelo,messages:[{role:'user',content:'Responda somente OK.'}]};
 body[z.provedor==='openai'?'max_completion_tokens':'max_tokens']=128;
 try{
  let r=await http(urls[z.provedor],{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
  // Only retry an explicit rejection of the parameter name (no generation).
  if(z.provedor==='openai'&&r.status===400){const b=await r.clone().json().catch(()=>null);if(b?.error?.param==='max_completion_tokens'&&/unsupported|unknown|unrecognized/i.test(String(b?.error?.message||''))){delete body.max_completion_tokens;body.max_tokens=128;r=await http(urls[z.provedor],{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});}}
  status=r.status;
  if(!r.ok){estado='recusada';diagnostico=diagnosticarRecusa(r.status,await r.json().catch(()=>null));}
  else{
   const j=await r.json();input=count(anth?j?.usage?.input_tokens:j?.usage?.prompt_tokens);output=count(anth?j?.usage?.output_tokens:j?.usage?.completion_tokens);
   const conteudo=anth?(Array.isArray(j?.content)?j.content.map((b:{text?:string})=>b.text||'').join(''):''):String(j?.choices?.[0]?.message?.content||'');
   estado=input===null||output===null?'sem_medicao':conteudo.trim()?'ok':'falha';
  }
 }catch{estado='falha';}
 try{const saved=await rpc('iad_ia_teste_finalizar',{p_id:z.id,p_usuario:c.actor,p_estado:estado,p_input:input,p_output:output,p_http:status,p_modelo:modelo});if(saved?.estado!=='ok')throw Error('receipt');}catch{return resposta(503,{erro:'Consumo ou resposta não confirmados no registro; consulte o gestor. Não repetir automaticamente.'});}
 return resposta(200,{estado,provedor:z.provedor,modelo,input_tokens:input,output_tokens:output,http_status:status,...(diagnostico?{erro:diagnostico}:{})});
}
