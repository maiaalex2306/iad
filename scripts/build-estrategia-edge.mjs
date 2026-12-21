// Monta a função isolada sem duplicar o assistente de produção.
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const src='nuvem/funcoes/assistente',dest=process.argv[2]||'.tmp/estrategia-ia';
mkdirSync(dest,{recursive:true});
let index=readFileSync(join(src,'index.ts'),'utf8');
const anchor="  const tipo = String(pedido.tipo || '');\n  if (tipo === 'estrategia'";
if(!index.includes(anchor))throw Error('Contrato da entrada estratégica ausente.');
index=index.replace(anchor,()=> "  const tipo = String(pedido.tipo || '');\n  if(tipo!=='estrategia')return responder({erro:'Função exclusiva de estratégia.'},400);\n  if (tipo === 'estrategia'");
writeFileSync(join(dest,'index.ts'),index);
for(const n of ['empresa-probe.ts','estrategia.ts','estrategia-core.mjs'])writeFileSync(join(dest,n),readFileSync(join(src,n),'utf8'));
