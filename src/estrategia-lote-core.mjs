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
  const field=(keys,n)=>{for(const k of keys){const j=header.findIndex(h=>normalizeHeader(h)===k);if(j>=0&&val(cells[j],n))return val(cells[j],n);}return '';};
  const nome=field(['fullname','nomecompleto','name','nome'],160)||val([field(['customfirstname','originalfirstname','firstname'],80),field(['customlastname','originallastname','lastname'],80)].filter(Boolean).join(' '),160)||read('nome',160);
  const empresa=field(['currentcompany','companyname','empresa','company'],240)||read('empresa',240);
  const cargo=field(['currentcompanyposition','jobtitle','cargo','position'],240)||read('cargo',240);
  const interacaoIndex=header.findIndex(h=>['interacaoreal','interacao','comentariodolead','comentariolead'].includes(normalizeHeader(h)));
  // Somente campos profissionais pertinentes entram no contexto da IA.
  const pertinentes=/^(nome|name|fullname|nomecompleto|firstname|lastname|customfirstname|customlastname|originalfirstname|originallastname|currentcompany|currentcompanyposition|locationname|staffcount|staffcountrangestart|staffcountrangeend|cargo|funcao|jobtitle|position|headline|role|empresa|company|companyname|organizacao|account|industry|setor|segmento|localizacao|location|city|cidade|state|estado|country|pais|porte|employees|headcount|tamanhodaempresa|companysize|erp|tecnologia|technology|resumoperfil|about|summary|descricao|evidencia|evidencias|contexto|observacoesprofissionais|website|site|posttexto|postcontent|interacaoreal|interacao|comentariolead|comentariodolead)$/;
  const contexto=val(header.flatMap((h,j)=>pertinentes.test(normalizeHeader(h))?[h+': '+cells[j]]:[]).join('\n'),3500);
  leads.push({linha,id:String(linha),perfil:found.profile,nome,empresa,cargo,contexto,interacao:interacaoIndex>=0?val(cells[interacaoIndex],1800):'',originais:cells,estado:'pendente'});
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
 return {total:csv.length-1,conciliados:resultados.length,perfisUnicos:new Set(resultados.map(r=>r.id)).size,semCorrespondencia,resultados,indicadores:indicadoresRetorno(header,resultados)};
}

// Arquivo de campos personalizados, separado do CSV original com checksum.
// Referência: https://support.linkedhelper.com/hc/en-us/articles/9035773558034-Custom-template-variables-plug-in
export function exportarCamposLH(rows){
 const chaves=['cs_msg_like','cs_msg_conecta','cs_m1','cs_m2','cs_m3','cs_m4','cs_m5'];
 const aprovados=rows.filter(r=>r.aprovacao&&prontoParaProducao(r));
 if(!aprovados.length)throw Error('Nenhum lead aprovado para exportar.');
 return '\ufeff'+[['profile_url',...chaves],...aprovados.map(r=>[r.perfil,...MSG_IDS.map(id=>r.mensagens.find(m=>m.id===id).texto)])].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
// Campos explicitamente documentados do LH. Contagens de evidências no arquivo,
// nunca taxas de campanha total se a exportação não provar o denominador.
export function indicadoresRetorno(header,resultados){
 const fields=header.map(normalizeHeader);
 const specs={convites:n=>/^inviteddate(?:iso)?$/.test(n),conexoes:n=>/^connectedat(?:iso)?$/.test(n),mensagens:n=>/^message\d+(?:text|sendat|sendatiso)$/.test(n),respostas:n=>/^repliedmessage\d+(?:text|sendat|sendatiso)$/.test(n)};
 const out={};
 for(const [key,match] of Object.entries(specs)){
  const disponivel=fields.some(match),ids=new Set(),porClasse={A:new Set(),B:new Set(),C:new Set()};
  if(disponivel)for(const r of resultados)if(r.campos.some(c=>match(normalizeHeader(c.campo))&&String(c.valor||'').trim())){
    ids.add(r.id);if(Object.hasOwn(porClasse,r.classe))porClasse[r.classe].add(r.id);
  }
  out[key]={disponivel,perfis:disponivel?ids.size:null,porClasse:disponivel?Object.fromEntries(Object.entries(porClasse).map(([k,v])=>[k,v.size])):null};
 }
 return out;
}

// Auditoria transversal: identifica textos integrais repetidos e modelos idênticos
// após substituir nome/empresa. Não atribui percentuais arbitrários de qualidade.
const normalizarMensagem=v=>String(v||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function qualidadeGlobal(rows){
 const exatos=new Map(),modelos=new Map();let total=0;
 for(const r of rows){if(!r.baseAprovada||!elegivel(r))continue;
  for(const m of r.mensagens||[]){if(m.estado!=='rascunho'||!m.texto?.trim())continue;
   const t=normalizarMensagem(m.texto);if(!t)continue;total++;
   const nomes=[r.nome,r.empresa,String(r.nome||'').split(/\s+/)[0]].map(normalizarMensagem).filter(x=>x.length>=2).sort((a,b)=>b.length-a.length);
   let modelo=' '+t+' ';for(const nome of new Set(nomes))modelo=modelo.replaceAll(' '+nome+' ',' {campo} ');
   for(const [map,key] of [[exatos,m.id+'\u0000'+t],[modelos,m.id+'\u0000'+modelo.trim()]]){const g=map.get(key)||{codigo:m.id,ids:[],texto:key.split('\u0000')[1]};g.ids.push(r.id);map.set(key,g);}
  }
 }
 const grupos=map=>[...map.values()].filter(g=>new Set(g.ids).size>1).map(g=>({...g,ids:[...new Set(g.ids)].sort()})).sort((a,b)=>a.codigo.localeCompare(b.codigo)||a.texto.localeCompare(b.texto));
 const repeticoes=grupos(exatos),templates=grupos(modelos);
 return {total,repeticoes,templates,assinatura:JSON.stringify({repeticoes,templates})};
}
export function qualidadeRevisada(q,revisao){return !q.repeticoes.length&&!q.templates.length||!!(revisao?.motivo?.trim()&&revisao.assinatura===q.assinatura);}
export function coorteExportada(meta,rows,tipo,hash,autor,data=new Date().toISOString()){
 if(!/^[a-f0-9]{64}$/.test(hash)||!['auditoria','lh'].includes(tipo)||!autor)throw Error('Identificação de exportação inválida.');
 const perfis=rows.filter(r=>r.aprovacao&&prontoParaProducao(r)).map(r=>({id:r.id,perfil:r.perfil,classificacao:{classe:r.classificacao.classe}}));
 if(!perfis.length)throw Error('Nenhum perfil aprovado para exportar.');
 return {id:hash,tipo,briefingId:meta.briefingId,revisao:meta.revisao,campanhaId:meta.campanhaId,hash,autor,data,perfis};
}
export function registrarCoorte(meta,coorte){
 const antigas=Array.isArray(meta.exportacoes)?meta.exportacoes:[];
 if(antigas.some(x=>x.id===coorte.id&&x.tipo===coorte.tipo))return meta;
 return {...meta,exportacoes:[...antigas,coorte]};
}
export function registrarRetorno(meta,retorno){
 const anteriores=Array.isArray(meta.retornos)?meta.retornos:meta.retorno?[{...meta.retorno,hash:null,exportacaoId:'legado',data:meta.retorno.data||'Data não registrada'}]:[];
 if(anteriores.some(x=>x.hash===retorno.hash&&x.exportacaoId===retorno.exportacaoId))return {...meta,retorno:anteriores.find(x=>x.hash===retorno.hash&&x.exportacaoId===retorno.exportacaoId)};
 return {...meta,retorno,retornos:[...anteriores,retorno]};
}
