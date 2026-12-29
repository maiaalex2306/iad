// IaD MultiPipeline — núcleo determinístico, ainda não conectado ao runtime.
export const ETAPAS=Object.freeze(["Prospecção","Conexão","Diagnóstico","Benefícios","Proposta","Validação","Fechamento","Venda"]);
const CORES=Object.freeze(["#64748B","#0284C7","#0891B2","#0D9488","#CA8A04","#EA580C","#9333EA","#16A34A"]);
export function criarCatalogoPadrao(){return ETAPAS.map((nome,i)=>({nome,ordem:i+1,funcao_comercial:nome,tipo:nome==="Venda"?"ganha":"aberta",cor:CORES[i]}))}
export function normalizar(nome,etapas){
 const limpar=(v,campo)=>{if(typeof v!=="string"||!v.trim()||v.trim().length>120)throw Error(campo+" inválido");return v.trim()};
 const n=limpar(nome,"Pipeline");
 if(!Array.isArray(etapas)||etapas.length<2||etapas.length>100)throw Error("São necessárias 2 a 100 etapas");
 const usados=new Set();
 const cols=etapas.map((e,i)=>{if(!e||typeof e!=="object")throw Error("Etapa inválida");const nome=limpar(e.nome,"Etapa"),key=nome.toLowerCase();if(usados.has(key))throw Error("Etapa duplicada");usados.add(key);
 if(!ETAPAS.includes(e.funcao_comercial))throw Error("Função comercial inválida");
 const ultima=i===etapas.length-1;if((e.funcao_comercial==="Venda")!==ultima)throw Error("Somente a última etapa pode representar venda");
 const cor=e.cor??"#64748B";if(typeof cor!=="string"||!/^#[0-9a-fA-F]{6}$/.test(cor))throw Error("Cor inválida");
 return {nome,ordem:i+1,funcao_comercial:e.funcao_comercial,tipo:ultima?"ganha":"aberta",cor:cor.toUpperCase()};
 });
 return {nome:n,etapas:cols};
}
export function resolverEtapa(catalogo,tenantId,pipelineId,etapaId){
 if(!tenantId||!pipelineId||!etapaId)throw Error("Contexto incompleto");
 const p=catalogo.find(p=>p.tenant_id===tenantId&&p.id===pipelineId&&p.ativo===true);
 if(!p)throw Error("Pipeline indisponível neste contexto");
 const e=p.etapas.find(e=>e.id===etapaId&&e.ativo===true&&e.tenant_id===tenantId&&e.pipeline_id===pipelineId);
 if(!e)throw Error("Etapa indisponível neste pipeline");
 return e;
}
