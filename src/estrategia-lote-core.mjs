// Pipeline de preparação humana de campanhas. Reutiliza o parser CSV do LinkLeads.
import {parseCsvTable,columnsFromCsvHeader,findLinkedInProfileInCells,normalizeHeader,profileFailureReason} from './linkedin-csv.mjs';
import {MSG_IDS,CLASSES_LOTE,normalizarEntradaLote,validarResultadoLote,mensagensLoteValidas} from './estrategia-core.mjs';
export const MAX_LOTE_BYTES=20*1024*1024;
export const MAX_LOTE_ROWS=10000;
const val=(s,n)=>String(s??'').trim().slice(0,n);
const elegivel=r=>['A','B','C'].includes(r.classificacao?.classe);
export function importarLote(texto){
 const {rows,separator}=parseCsvTable(texto,{maxRows:MAX_LOTE_ROWS});
 if(rows.length<2)throw Error('Inclua cabeçalho e linhas de dados.');
 const header=rows[0].map(s=>String(s).trim());if(header.some(x=>!x)||new Set(header.map(normalizeHeader)).size!==header.length)throw Error('Cabeçalhos vazios ou duplicados. Revise o CSV.');
 const fields=columnsFromCsvHeader(header),leads=[],problemas=[],seen=new Set();
 let invalidos=0,duplicados=0;
 for(let i=1;i<rows.length;i++){
  const cells=rows[i],linha=i+1;
  if(cells.length!==header.length){invalidos++;problemas.push({linha,motivo:'Quantidade de colunas divergente'});continue;}
  const found=findLinkedInProfileInCells(cells,fields);
  if(!found.profile){invalidos++;problemas.push({linha,motivo:profileFailureReason(cells,fields)});continue;}
  if(seen.has(found.profile)){duplicados++;problemas.push({linha,motivo:'Perfil duplicado'});continue;}
  seen.add(found.profile);
  const read=(k,n)=>fields[k]>=0?val(cells[fields[k]],n):'';
  const interacaoIndex=header.findIndex(h=>['interacaoreal','interacao','comentariodolead','comentariolead'].includes(normalizeHeader(h)));
  // Somente campos profissionais pertinentes entram no contexto da IA.
  const pertinentes=/^(nome|name|fullname|firstname|lastname|cargo|funcao|jobtitle|position|headline|role|empresa|company|companyname|organizacao|account|industry|setor|segmento|localizacao|location|city|cidade|state|estado|country|pais|porte|employees|headcount|tamanhodaempresa|companysize|erp|tecnologia|technology|resumoperfil|about|summary|descricao|evidencia|evidencias|contexto|observacoesprofissionais|website|site|posttexto|postcontent|interacaoreal|interacao|comentariolead|comentariodolead)$/;
  const contexto=val(header.flatMap((h,j)=>pertinentes.test(normalizeHeader(h))?[h+': '+cells[j]]:[]).join('\n'),3500);
  leads.push({linha,id:String(linha),perfil:found.profile,nome:read('nome',160),empresa:read('empresa',240),cargo:read('cargo',240),contexto,interacao:interacaoIndex>=0?val(cells[interacaoIndex],1800):'',originais:cells,estado:'pendente'});
 }
 return {header,separator,leads,problemas,total:rows.length-1,invalidos,duplicados};
}
export function entradaLead(r,acao){
 const item={id:r.id,nome:r.nome,empresa:r.empresa,cargo:r.cargo,contexto:r.contexto,interacao:r.interacao};
 if(acao!=='classificar_lote')Object.assign(item,{classe:r.classificacao?.classe,justificativa:r.classificacao?.justificativa});
 if(acao==='auditar_lote')item.mensagens=r.mensagens;
 return item;
}
export function aplicarLote(acao,rows,result){
 const inputs=rows.map(r=>entradaLead(r,acao));
 if(!normalizarEntradaLote(acao,inputs)||!validarResultadoLote(acao,result,inputs))throw Error('Resposta não cobre exatamente os leads solicitados.');
 const byId=new Map(result.itens.map(i=>[i.id,i]));
 return rows.map(r=>{const a=byId.get(r.id);
  if(acao==='classificar_lote')return {...r,classificacao:a,baseAprovada:false,mensagens:null,auditoria:null,aprovacao:null};
  if(acao==='mensagens_lote')return {...r,mensagens:a.mensagens,auditoria:null,aprovacao:null};
  return {...r,auditoria:a,aprovacao:null};
 });
}
export function aprovarClassificacao(r){
 if(!elegivel(r)||!r.classificacao.justificativa?.trim()||!r.empresa||!r.cargo)throw Error('Lead sem evidência suficiente para aprovação.');
 return {...r,baseAprovada:true};
}
export function prontoParaProducao(r){
 return !!(r.baseAprovada&&elegivel(r)&&mensagensLoteValidas(r.mensagens,true)&&r.mensagens.every(m=>m.estado==='rascunho'||m.id==='MSG-LIKE'&&m.estado==='nao_aplicavel')&&r.auditoria?.estado==='apto');
}
export function indicadoresLote(rows){
 const c=Object.fromEntries(CLASSES_LOTE.map(k=>[k,0]));let semClassificacao=0,base=0,gerados=0,auditados=0,prontos=0,aprovados=0;
 for(const r of rows){const k=r.classificacao?.classe;if(Object.hasOwn(c,k))c[k]++;else semClassificacao++;if(r.baseAprovada)base++;if(r.mensagens)gerados++;if(r.auditoria)auditados++;if(prontoParaProducao(r)){prontos++;if(r.aprovacao)aprovados++;}}
 return {...c,semClassificacao,base,gerados,auditados,prontos,aprovados,total:rows.length};
}
const csvCell=v=>{let s=String(v??'');if(/^[\s\u0000-\u001f]*[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
export function exportarLote(meta,rows,tipo){
 const baseHeaders=['IAD_PERFIL','IAD_CAMPANHA','IAD_BRIEFING','IAD_REVISAO','IAD_CLASSE','IAD_SCORE','IAD_JUSTIFICATIVA'];
 const msgHeaders=MSG_IDS.flatMap(id=>[id,id+'_CONDICAO',id+'_ESTADO']);
 const extras=tipo==='producao'?[...baseHeaders,...msgHeaders]:baseHeaders;
 // Não sobrescreve colunas originais, inclusive cabeçalhos reservados.
 const used=new Set(meta.header.map(normalizeHeader));const names=extras.map(n=>{let h=n,i=1;while(used.has(normalizeHeader(h)))h=n+'_'+(++i);used.add(normalizeHeader(h));return h;});
 const selecionados=rows.filter(r=>r.baseAprovada&&elegivel(r)&&(tipo!=='producao'||r.aprovacao&&prontoParaProducao(r)));
 if(!selecionados.length)throw Error('Nenhum lead aprovado para exportar.');
 const lines=[[...meta.header,...names].map(csvCell).join(',')];
 for(const r of selecionados){
  const vals=[r.perfil,meta.campanhaId,meta.briefingId,meta.revisao,r.classificacao.classe,r.classificacao.score,r.classificacao.justificativa];
  if(tipo==='producao')for(const id of MSG_IDS){const m=r.mensagens.find(x=>x.id===id);vals.push(m.texto,m.condicao,m.estado);}
  lines.push([...r.originais,...vals].map(csvCell).join(','));
 }
 return '\ufeff'+lines.join('\r\n')+'\r\n';
}
// Concilia apenas identificadores verificáveis. Não presume significado de eventos.
export function conciliarRetorno(texto,rows){
 const {rows:csv}=parseCsvTable(texto,{maxRows:MAX_LOTE_ROWS});
 if(csv.length<2)throw Error('Arquivo de retorno sem registros.');
 const header=csv[0],fields=columnsFromCsvHeader(header),byPerfil=new Map(rows.map(r=>[r.perfil,r]));
 const resultados=[];let semCorrespondencia=0;
 for(const cells of csv.slice(1)){const p=findLinkedInProfileInCells(cells,fields);const r=byPerfil.get(p.profile);if(!r){semCorrespondencia++;continue;}resultados.push({id:r.id,perfil:r.perfil,classe:r.classificacao?.classe||'',campos:header.map((h,i)=>({campo:h,valor:cells[i]||''}))});}
 return {total:csv.length-1,conciliados:resultados.length,perfisUnicos:new Set(resultados.map(r=>r.id)).size,semCorrespondencia,resultados};
}
