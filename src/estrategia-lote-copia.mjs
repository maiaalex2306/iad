// Cópia explícita, versionada e íntegra. Nenhum dado sai do tenant.
import {normalizeProfile,normalizeHeader} from './linkedin-csv.mjs';
import {mensagensLoteValidas,CLASSES_LOTE,CLASSES_LOTE_LEGADO} from './estrategia-core.mjs';
import {MAX_LOTE_ROWS} from './estrategia-lote-core.mjs';
const PARTE=4*1024*1024,MAX=64*PARTE;
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
const obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
export function validarCopiaLote(x,briefing){
 if(!obj(x)||x.versao!==1||x.briefingId!==briefing.id||Number(x.revisao)!==Number(briefing.revisao)||!obj(x.meta)||!Array.isArray(x.rows)||!x.rows.length||x.rows.length>MAX_LOTE_ROWS)return false;
 const m=x.meta;if(m.briefingId!==briefing.id||Number(m.revisao)!==Number(briefing.revisao)||m.campanhaId!==briefing.conteudo?.campanha_id||!Array.isArray(m.header)||!m.header.length||m.header.some(h=>typeof h!=='string'||!h.trim())||new Set(m.header.map(normalizeHeader)).size!==m.header.length)return false;
 const ids=new Set(),perfis=new Set(),linhas=new Set();
 for(const r of x.rows){
  if(!obj(r)||typeof r.id!=='string'||!/^\d{1,8}$/.test(r.id)||!Number.isInteger(r.linha)||r.linha<2||r.id!==String(r.linha)||ids.has(r.id)||linhas.has(r.linha)||typeof r.perfil!=='string'||!r.perfil||normalizeProfile(r.perfil)!==r.perfil||perfis.has(r.perfil)||!Array.isArray(r.originais)||r.originais.length!==m.header.length||r.originais.some(v=>typeof v!=='string'))return false;
  if(['nome','empresa','cargo','contexto','interacao'].some(k=>typeof r[k]!=='string'))return false;
  if(r.classificacao&&![...CLASSES_LOTE,...CLASSES_LOTE_LEGADO].includes(r.classificacao.classe))return false;
  if(r.baseAprovada&&(!['A','B','C'].includes(r.classificacao?.classe)||!r.empresa||!r.cargo||!r.classificacao?.justificativa?.trim()))return false;
  if(r.mensagens&&!mensagensLoteValidas(r.mensagens,true))return false;
  ids.add(r.id);perfis.add(r.perfil);linhas.add(r.linha);
 }
 return true;
}
export function snapshotLote(meta,rows,briefing){
 const {scope,campaign,...dados}=meta;const snapshot={versao:1,briefingId:briefing.id,revisao:briefing.revisao,meta:dados,rows:rows.map(({scope,campaign,...r})=>r)};
 if(!validarCopiaLote(snapshot,briefing))throw Error('Lote inválido para cópia. Nenhum dado foi modificado.');
 return snapshot;
}
export function clienteCopias(nuvem,usuario,briefing){
 const listar=()=>nuvem.estrategiaDados('listar',{tabela:'copias_lote',briefing_id:briefing.id,order:'criado_em.desc',limit:100});
 const salvar=async(meta,rows)=>{
  const snapshot=snapshotLote(meta,rows,briefing);
  if(typeof CompressionStream==='undefined')throw Error('Compressão indisponível neste navegador.');
  const blob=await new Response(new Blob([JSON.stringify(snapshot)]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
  if(blob.size<1||blob.size>MAX)throw Error('Cópia excede o limite de 256 MiB compactados.');
  const sha256=await hash(await blob.arrayBuffer()),existentes=await listar();
  if(existentes.some(c=>c.sha256===sha256))return existentes.find(c=>c.sha256===sha256);
  const partes=[];
  for(let i=0;i<blob.size;i+=PARTE){const b=blob.slice(i,i+PARTE,'application/octet-stream'),h=await hash(await b.arrayBuffer()),caminho=usuario.tenantId+'/'+h+'.txt';await nuvem.estrategiaArquivo(caminho,b,'application/octet-stream');partes.push({caminho,hash:h,bytes:b.size});}
  const manifesto={formato:'iad-lote-gzip-v1',sha256,bytes:blob.size,linhas:rows.length,partes};
  try{const r=await nuvem.estrategiaDados('inserir',{tabela:'copias_lote',dados:{briefing_id:briefing.id,revisao:briefing.revisao,sha256,manifesto}});return r[0];}
  catch(err){if(err.status===409){const x=(await listar()).find(x=>x.sha256===sha256);if(x)return x;}throw err;}
 };
 const recuperar=async registro=>{
  if(registro?.tenant_id!==usuario.tenantId||registro?.briefing_id!==briefing.id||Number(registro.revisao)!==Number(briefing.revisao))throw Error('Cópia pertence a outro contexto.');
  const m=registro.manifesto;if(m?.formato!=='iad-lote-gzip-v1'||m.sha256!==registro.sha256||!Array.isArray(m.partes)||!m.partes.length||m.partes.length>64||!Number.isInteger(m.bytes)||m.bytes<1||m.bytes>MAX)throw Error('Manifesto inválido.');
  const blobs=[];let total=0;
  for(const p of m.partes){if(!/^[a-f0-9]{64}$/.test(p.hash)||p.caminho!==usuario.tenantId+'/'+p.hash+'.txt'||!Number.isInteger(p.bytes)||p.bytes<1||p.bytes>PARTE)throw Error('Parte fora do escopo.');
   const b=await nuvem.estrategiaArquivo(p.caminho);if(b.size!==p.bytes||await hash(await b.arrayBuffer())!==p.hash)throw Error('Integridade da parte não confirmada.');blobs.push(b);total+=b.size;}
  const blob=new Blob(blobs);if(total!==m.bytes||await hash(await blob.arrayBuffer())!==m.sha256)throw Error('Integridade da cópia não confirmada.');
  if(typeof DecompressionStream==='undefined')throw Error('Descompressão indisponível.');
  const stream=blob.stream().pipeThrough(new DecompressionStream('gzip')),reader=stream.getReader(),chunks=[];let n=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>512*1024*1024)throw Error('Cópia expandida excede 512 MiB.');chunks.push(value);}}catch(err){await reader.cancel().catch(()=>{});throw err;}
  const x=JSON.parse(await new Blob(chunks).text());if(!validarCopiaLote(x,briefing)||x.rows.length!==m.linhas)throw Error('Conteúdo recuperado inválido.');
  return x;
 };
 return {listar,salvar,recuperar};
}
