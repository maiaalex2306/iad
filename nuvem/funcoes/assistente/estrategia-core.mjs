// Contrato universal, sem nomes ou hipóteses de clientes específicos.
export const MLV = [
 ['01','Mercado','Segmentos de clientes'],['02','Dor','Problemas'],['03','Valor','Proposta única de valor'],
 ['04','Valor','Solução'],['05','Aquisição','Canais de tração'],['06','Economia','Fluxos de receitas'],
 ['07','Economia','Estrutura de custos'],['08','Economia','Métricas-chave'],['09','Valor','Vantagem injusta'],
 ['10','Dor','Alternativas existentes'],['11','Mercado','Adotantes iniciais'],['12','Valor','Conceito de alto nível'],
 ['13','Mercado','Tendências do segmento']];
export const CHALLENGER = [['01','Commercial Insight'],['02','Teach'],['03','Reframe'],['04','CNA — Custo da não ação'],['05','Tailor'],['06','Constructive Tension'],['07','Take Control']];
export const TESE = ['Fato conhecido','Paradoxo','Problema oculto','Consequência','Nova perspectiva','Evidência','Nova forma de trabalhar','Solução','Próxima ação'];
export const COREOGRAFIA = ['Abertura contextualizada','Mudança de perspectiva','Demonstração racional','Impacto humano e empresarial','Nova forma de trabalhar','Apresentação da solução'];
export const TIPOS = ['fato','decisao','hipotese','pendencia'];
export const ESTADOS = ['P','A','AJ','N'];
export const ACOES = ['campanha','post','email','linkedin','whatsapp','consulta','reuniao'];
const obj = x => x && typeof x==='object' && !Array.isArray(x) ? x : {};
const str = (x,n=5000) => typeof x==='string'?x.trim().slice(0,n):'';
export function normalizarCampo(x){
 x=obj(x);const evidencias=Array.isArray(x.evidencias)?x.evidencias.slice(0,12).map(e=>({documento:str(e?.documento,80),trecho:str(e?.trecho,800)})).filter(e=>e.documento&&e.trecho):[];
 return {texto:str(x.texto),tipo:TIPOS.includes(x.tipo)?x.tipo:'pendencia',estado:ESTADOS.includes(x.estado)?x.estado:'P',evidencias,pendencia:str(x.pendencia,1000)};
}
export function normalizar(x){
 x=obj(x);const blocos=(lista,m)=>Object.fromEntries(lista.map(b=>[b[0],normalizarCampo(obj(m)[b[0]])]));
 return {mlv:blocos(MLV,x.mlv),challenger:blocos(CHALLENGER,x.challenger),
 teses:Array.isArray(x.teses)?x.teses.slice(0,12).map(t=>({titulo:str(t?.titulo,200),oferta:str(t?.oferta,300),segmento:str(t?.segmento,300),persona:str(t?.persona,300),
 etapas:TESE.map((_,i)=>str(t?.etapas?.[i],1500)),coreografia:COREOGRAFIA.map((_,i)=>str(t?.coreografia?.[i],1500)),
 decisao:str(t?.decisao,1500),estado:ESTADOS.includes(t?.estado)?t.estado:'P'})).filter(t=>t.titulo):[],
 radar:{termos:str(x.radar?.termos,250),automatico:x.radar?.automatico===true}};
}
export function aplicarProposta(base, proposta, documento, textoFonte){
 const out=normalizar(base),p=normalizar(proposta),alteracoes=[];
 for(const grupo of ['mlv','challenger'])for(const id of Object.keys(out[grupo])){
 const novo=p[grupo][id],antigo=out[grupo][id];
 if(!novo.texto || novo.texto===antigo.texto)continue;
 novo.evidencias=novo.evidencias.filter(e=>e.documento===documento&&textoFonte.includes(e.trecho));
 if(['fato','decisao'].includes(novo.tipo)&&!novo.evidencias.length)novo.tipo='hipotese';
 novo.estado='P';out[grupo][id]=novo;alteracoes.push(grupo+':'+id);
 }
 // Uma tese existente aprovada não é substituída automaticamente. Sugestões novas ficam pendentes.
 for(const tese of p.teses){if(out.teses.length>=12)break;if(!out.teses.some(t=>t.titulo.toLowerCase()===tese.titulo.toLowerCase()))out.teses.push({...tese,estado:'P'});}
 return {conteudo:out,alteracoes};
}
export function contextoAprovado(x){
 const s=normalizar(x);for(const g of ['mlv','challenger'])for(const k of Object.keys(s[g]))if(!['A','AJ'].includes(s[g][k].estado))s[g][k]=normalizarCampo(null);
 s.teses=s.teses.filter(t=>['A','AJ'].includes(t.estado));return s;
}
export function divisaoTexto(texto,max=36000){
 if(typeof texto!=='string'||!texto.trim())throw Error('Ata sem texto utilizável.');
 if(!Number.isInteger(max)||max<1000)throw Error('Limite inválido.');
 const partes=[];for(let i=0;i<texto.length;){let fim=Math.min(i+max,texto.length);if(fim<texto.length){const quebra=texto.lastIndexOf('\n',fim);if(quebra>i+max/2)fim=quebra+1; if(/[\uD800-\uDBFF]/.test(texto[fim-1]))fim--;}partes.push({inicio:i,fim});i=fim;}return partes;
}
export function temValidacao(x){const s=normalizar(x);return ['mlv','challenger'].some(g=>Object.values(s[g]).some(v=>v.texto&&['A','AJ'].includes(v.estado)));}
export function podeAcessar(u,s){return !!(u&&s&&s.user&&s.access_token&&u.id===s.user.id&&u.papel==='gestor'&&u.tenantId);}
export function urlPublica(x){try{const u=new URL(x);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}}
