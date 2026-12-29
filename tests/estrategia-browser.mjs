import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
const root=process.cwd();
let dir;
const sha=b=>createHash('sha256').update(b).digest('hex');
async function fixtures(){
 dir=await mkdtemp(join(tmpdir(),'iadqa-'));const pdf=join(dir,'ata-qa.pdf'),docx=join(dir,'ata-qa.docx'),d=join(dir,'word');
 const stream='BT /F1 12 Tf 50 740 Td (ATA QA PDF. Decidimos atender industrias B2B. Problema: retrabalho no cadastro. Oferta: automacao de cadastro.) Tj ET\n';
 const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'endstream'];
 let s='%PDF-1.4\n',off=[];objs.forEach((x,i)=>{off.push(Buffer.byteLength(s));s+=(i+1)+' 0 obj\n'+x+'\nendobj\n';});const pos=Buffer.byteLength(s);s+='xref\n0 6\n0000000000 65535 f \n'+off.map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+pos+'\n%%EOF\n';await writeFile(pdf,s);
 await mkdir(join(d,'word'),{recursive:true});await mkdir(join(d,'_rels'),{recursive:true});
 await writeFile(join(d,'[Content_Types].xml'),'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
 await writeFile(join(d,'_rels','.rels'),'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
 await writeFile(join(d,'word','document.xml'),'<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>ATA QA WORD. A gente quer falar c/ gestores de operações.</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Mercado-alvo</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Unidades fabris; responsáveis pela produção</w:t></w:r></w:p></w:tc></w:tr><w:tr><w:tc><w:p><w:r><w:t>Hipótese</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Pretendemos reduzir retrabalho, a confirmar.</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p><w:r><w:t>Validar custo da não acção com o cliente.</w:t></w:r></w:p></w:body></w:document>');
 execFileSync('zip',['-q','-r',docx,'[Content_Types].xml','_rels','word'],{cwd:d});return [{path:pdf,name:'ata-qa.pdf',text:'ATA QA PDF'},{path:docx,name:'ata-qa.docx',text:'ATA QA WORD'}];
}

const server=createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');if(url.pathname==='/'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/assets/styles.css"><link rel="stylesheet" href="/assets/paleta-acp.css"></head><body><main id="root"><section class="card"><h1>Estratégia Comercial</h1><div id="iad-estrategia-root"></div></section></main></body></html>');}const f=resolve(root,'.'+url.pathname);if(!f.startsWith(root+'/'))throw Error();res.setHeader('Content-Type',f.endsWith('.css')?'text/css':'text/javascript');res.end(await readFile(f));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let b;
try{
b=await chromium.launch({headless:true});
const p=await b.newPage({acceptDownloads:true});const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto('http://127.0.0.1:'+server.address().port);
await p.addScriptTag({url:'/src/documentos.js'});
await p.addScriptTag({url:'/src/ajuda.js'});await p.evaluate(()=>{IADAjuda.ligar();IADAjuda.ligar();});
await p.evaluate(async()=>{
const {mountEstrategia}=await import('/src/estrategia-view.mjs');const {normalizar,converterLeituraDocumental,unidadesLeitura,aplicarProposta,incorporarConhecimento,prepararConsolidacao,aplicarConsolidacao,validarPropostaSeis,MSG_IDS,compilarPoliticaMupac,construirDecisaoMupac,prepararQualificacaoCompacta,referenciaFichaMestre}=await import('/src/estrategia-core.mjs');
window.db={documentos:[],revisoes:[],acoes:[],monitor:[],anexos:[]};window.byok=true;window.iaChamadas=0;window.qaLeiturasRevisao=0;window.qaExtracoes=0;
const db=window.db;const originals=new Map();const u={id:'g',tenantId:'t',papel:'gestor'};
const n={sessao:()=>({user:{id:'g'},access_token:'token'}),meuPerfil:async()=>({papel:'gestor',ativo:true,tenant_id:'t',tenants:{nome:'Teste'}}),estrategiaDados:async(op,a)=>{const arr=db[a.tabela];if(op==='listar'&&a.tabela==='revisoes')window.qaLeiturasRevisao++;if(op==='inserir'&&a.tabela==='revisoes'&&window.qaFalharSalvar){const err=Error('Limite de gravação sintético');err.code='23514';err.status=400;throw err;}if(op==='listar')return arr.filter(x=>['id','estado','revisao','hash_texto','documento_id'].every(k=>a[k]===undefined||a[k]===x[k])).slice().reverse().slice(0,a.limit||100);const x={id:String(arr.length+1),...(a.tabela==='documentos'?{hash_texto:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(a.dados.texto))),b=>b.toString(16).padStart(2,'0')).join('')}:{}),...(a.tabela==='acoes'?{estado:'rascunho',anterior_id:null}:{}),...a.dados,criado_por:'g',criado_em:new Date().toISOString()};arr.push(x);if(a.tabela==='revisoes'&&window.qaTimeoutAposCommit){window.qaTimeoutAposCommit=false;const err=Error('canceling statement due to statement timeout');err.code='57014';err.status=500;throw err;}if(a.tabela==='revisoes'&&a.recibo){const {conteudo,...meta}=x;return [meta];}return [x]},estrategiaArquivo:async(path,file)=>{if(file){originals.set(path,file);return {ok:true}}if(!originals.has(path))throw Error('Original inexistente');return originals.get(path)},estrategiaStatusIA:async()=>({modo:window.byok?'byok':'desativado',tem_segredo:window.byok}),estrategiaIndicadores:async()=>({total:0,inicio:'2026-09-21',fim:'2026-12-21',etapas:[],campanhas:[]}),estrategiaIA:async a=>{window.iaChamadas++;
 if(['classificar_lote','mensagens_lote','auditar_lote'].includes(a.acao)){
 window.qaIntegracaoLote=(window.qaIntegracaoLote||[]).concat([{acao:a.acao,briefing:a.briefing_id,ids:a.leads.map(l=>l.id),fichas:a.leads.map(l=>l.ficha_mestre||null)}]);if(window.qaFalharLoteUmaVez&&a.acao==='classificar_lote'){window.qaFalharLoteUmaVez=false;throw Error('Falha de classificação simulada para retomada');}
 if(a.acao==='classificar_lote'){const b=db.acoes.find(x=>x.id===a.briefing_id),politica=compilarPoliticaMupac(b.conteudo.campanha,{briefingId:b.id,revisao:a.revisao,campanhaId:b.conteudo.campanha_id});return {briefing_id:a.briefing_id,revisao:a.revisao,versao_prompt:a.versao_prompt,protocolo_qualificacao:a.protocolo_qualificacao,conteudo:{itens:a.leads.map(l=>{const r=construirDecisaoMupac({id:l.id,q:'Q3',p:'P1',ec:['c1'],ep:['p1'],s:'SIM',f:'MEDIA',x:'',xt:'',j:'Conta e função compatíveis',h:'Diagnóstico',l:'Autoridade a confirmar'},l,politica);if(!r.item)throw Error('Fixture MUPAC: '+r.motivo);return r.item;})},falhas:[],consumo:[{provedor:'mock',modelo:'qa',entrada:10,saida:3}]};}
 return {briefing_id:a.briefing_id,revisao:a.revisao,...(a.acao==='mensagens_lote'?{protocolo_mensagens:a.protocolo_mensagens,falhas:[]}:{}),conteudo:{itens:a.leads.map(l=>a.acao==='mensagens_lote'?{id:l.id,mensagens:MSG_IDS.map(id=>({id,estado:id==='MSG-LIKE'?'nao_aplicavel':'rascunho',texto:id==='MSG-LIKE'?'':'Mensagem específica '+l.nome+' '+id,condicao:'Usar apenas quando condição confirmada'}))}:{id:l.id,estado:'apto',problemas:[]})}};
 }if(a.acao==='pesquisar_alvos'){const g=db.revisoes.filter(r=>r.estado==='aprovado').at(-1).conteudo.portfolio.segmentos.find(g=>g.campanhas.some(c=>c.id===a.campanha));return {revisao:a.revisao,conteudo:{prospeccao_v:1,prospeccao_etapa:'mercado',campanha_id:a.campanha,segmento:g.nome,titulo:'Pesquisa QA',texto:'Pesquisa simulada',mercado:{estado:'concluida',empresas:[{nome:'Rede QA',url:'https://example.org/rede-qa',caracteristicas:'Rede com várias unidades'}]}}};}if(a.acao==='preparar_prospeccao'){const m=db.acoes.find(x=>x.id===a.pesquisa_id).conteudo;return {revisao:a.revisao,conteudo:{prospeccao_v:1,prospeccao_etapa:'filtros',campanha_id:a.campanha,segmento:m.segmento,titulo:'Prospecção QA',texto:'Medir conversão',prospeccao:{objetivo:'Medir conversão',referencia_case:'Case de referência QA',empresas:m.mercado.empresas.map(x=>({...x,aderencia:'Modelo de rede',qualificar:'Confirmar conversão'})),caracteristicas:[{criterio:'Estrutura',orientacao:'Rede de unidades'}],personas:[{classe:'A',cargos:['Diretor Comercial','CEO'],responsabilidade:'Receita',dor:'Conversão',indicador:'Matrículas'}],termos_empresas:['rede de ensino'],setores:['Educação'],localizacao:'',porte:'',tecnologia:'',exclusoes:'Unidade isolada'}}};}if(a.acao==='pesquisar_portfolio'){window.qaPesquisas=(window.qaPesquisas||0)+1;return {revisao:a.revisao,pesquisa:{segmento:a.segmento,consultado_em:new Date().toISOString(),estado:'concluida',provedor:'mock',fontes:[{url:'https://example.org/estudo-portfolio-qa',titulo:'Estudo de mercado QA',publicacao:new Date().toISOString().slice(0,10),resumo:'Evidência simulada sobre o processo',oportunidade:'Oportunidade QA'}]}};}
 if(a.acao==='propor_portfolio'){const last=db.revisoes.at(-1),raw={segmentos:[{nome:a.segmento,campanhas:Array.from({length:6},(_,i)=>({id:i===0?'EDU01':'',titulo:'Oportunidade pesquisada '+i,dor:'Dor do cliente '+i,solucao:'Solução existente '+i,beneficios:'Capacidade e qualidade '+i,diferenciais:'Aderência ao processo a confirmar',valor:'Medir horas de trabalho recuperadas',personas:'Gestor responsável',tese:'Crença atual → medir o processo antes de contratar',confirmar:'Confirmar indicador',potencial:'Alto',justificativa:'Aderência fundamentada '+i,resultado:'Diagnóstico '+i,blocos:['mlv:02','mlv:04'],fontes_mercado:i===0?['https://example.org/estudo-portfolio-qa']:[]}))}]};const portfolio=validarPropostaSeis(last.conteudo,raw,a.segmento);if(!portfolio)throw Error('Fixture de seis propostas inválida');return {revisao:a.revisao,portfolio};}
 if(a.acao==='consolidar'){const last=db.revisoes.at(-1);if(window.qaRejeitarSintese)return {conteudo:last.conteudo,revisao:last.revisao,confirmados:[],checkpoints:[],pendencias:['Resposta não informativa de teste']};const p=prepararConsolidacao(last.conteudo,a.destinos);return {...aplicarConsolidacao(last.conteudo,p,{blocos:p.blocos.map(b=>({destino:b.destino,texto:'Mercado industrial confirmado.',tipo:'hipotese',pendencia:'',origens:b.itens.map(i=>i.id),irrelevantes:[]}))}),revisao:last.revisao};}if(a.acao==='construir'){window.qaExtracoes++;if(window.qaPausarNaIA){await new Promise(resolve=>{window.qaLiberarIA=resolve;});}if(window.falharDocumento===a.documento_id)throw Error('A IA não devolveu JSON estratégico válido após uma nova tentativa.');if(window.pendenciaDocumento===a.documento_id){window.faixasPendentes.push([a.inicio,a.fim]);if(window.falhaLocal&&a.inicio===0){const err=Error('Cobertura localizada incompleta');err.code='IA_COBERTURA_INCOMPLETA';throw err;}}if(window.limiteDocumento===a.documento_id){window.faixas.push([a.inicio,a.fim]);if(a.fim-a.inicio>2300){const err=Error('Limite de saída');err.code='IA_LIMITE_SAIDA';throw err;}}const doc=db.documentos.find(d=>d.id===a.documento_id),fonte=doc.texto.slice(a.inicio,a.fim),us=unidadesLeitura(fonte);const raw={classificacao:{tipo:'ata',finalidade:'Mercado e processos',grupos_completos:[]},cobertura:us.map(u=>({id:u.id,estado:'extraida',justificativa:''})),itens:us.map(u=>({categoria:'fato',tema:'Mercado',campanha:'',codigo:'',texto:u.texto.trim()||'Separador do documento',tipo:'hipotese',origens:[u.id],destinos:['mlv:01']})),teses:[]};const proposta=converterLeituraDocumental(raw,doc.id,fonte);if(!proposta)throw Error('Fixture semântica inválida');const x=incorporarConhecimento(aplicarProposta(a.base,proposta,doc.id,fonte).conteudo,proposta.extracao,doc.id,doc.titulo,a.inicio,a.fim);x.mlv['01'].texto='<img src=x onerror=alert(1)>';return {conteudo:x,inicio:a.inicio,fim:a.fim}}if(a.acao==='mercado')return {revisao:db.revisoes.at(-1).revisao,conteudo:{termos:a.termos,noticias:[{titulo:'Reportagem de teste QA',url:'https://example.org/noticia-qa',publicacao:'2026-12-22',evento:'2026-12-21',resumo:'Resumo de teste',oportunidade:'Hipótese comercial QA',acao:'Conferir a fonte'}]}};if(a.origem?.tipo==='radar'){const n=db.acoes.find(x=>x.id===a.origem.id).conteudo.noticias[a.origem.indice];return {revisao:a.revisao,conteudo:{titulo:'Material de reportagem QA',texto:'Rascunho de email QA',origem:{...a.origem,titulo:n.titulo,url:n.url,publicacao:n.publicacao}}}}if(a.auditar_material===true){const mat=db.acoes.find(x=>x.id===a.material_id);if(!mat||mat.conteudo.briefing_id!==a.briefing_id)throw Error('Escopo QA inválido');window.qaAuditorias=(window.qaAuditorias||0)+1;const texto=a.texto_material.replace('garantia sem fonte','hipótese a investigar');return {revisao:a.revisao,material_id:mat.id,consumo:[{provedor:'mock',modelo:'qa',entrada:10,saida:4}],conteudo:{...mat.conteudo,texto,auditoria_obrigatoria:true,auditoria_material:{versao:1,estado:'apto',texto,aplicadas:[{criterio:'evidencia',motivo:'Garantia sem fonte',trecho:'garantia sem fonte',substituicao:'hipótese a investigar'}],pendentes:[]}}};}if(a.roteiro_canal&&a.ficha_mestre){window.qaFichasCanais=(window.qaFichasCanais||[]).concat([{canal:a.roteiro_canal,ficha:a.ficha_mestre}]);return {revisao:a.revisao,consumo:[{provedor:'mock',modelo:'qa',entrada:10,saida:3}],conteudo:{titulo:'Material com ficha QA',texto:'Rascunho específico '+a.ficha_mestre.profissional.nome+' para '+a.roteiro_canal,briefing_id:a.briefing_id,campanha_id:a.campanha,roteiro_canal:a.roteiro_canal,roteiro_etapa:a.roteiro_etapa,ficha_ref:referenciaFichaMestre(a.ficha_mestre),ficha_mestre:a.ficha_mestre,auditoria_obrigatoria:a.roteiro_canal==='multicanal'}};}return {revisao:db.revisoes.at(-1).revisao,conteudo:{titulo:'Material de teste',texto:'Conteúdo preparado'}}}};
window.qaAtividade=0;window.remount=()=>mountEstrategia({root:document.getElementById('iad-estrategia-root'),nuvem:n,usuario:u,valido:()=>true,registrarAtividade:()=>{window.qaAtividade++;},lerDocumentos:async()=>window.IADDocumentos});await window.remount();
});
await p.getByRole('button',{name:'Atas e conhecimento'}).click();
await p.getByText('Inserir texto',{exact:true}).click();
await p.locator('label').filter({hasText:/^Título$/}).locator('input').fill('Ata de teste');
await p.locator('label').filter({hasText:/^Texto da ata$/}).locator('textarea').fill('Mercado B2B confirmado');
await p.getByRole('button',{name:'Registrar documento'}).click();
await p.getByRole('button',{name:'Analisar selecionados com IA (1)',exact:true}).click();
await p.getByRole('dialog').getByRole('heading',{name:'Análise concluída'}).waitFor();
assert.ok(await p.evaluate(()=>qaAtividade>=2),'IA e checkpoint confirmados devem registrar atividade real');
await p.getByRole('button',{name:'Conferir resultados'}).click();
await p.getByRole('button',{name:'Visão estratégica',exact:true}).click();
await p.getByRole('button',{name:'Aprovar estratégia'}).click();
await p.getByRole('button',{name:'Selecionar todos os conteúdos elegíveis'}).click();
await p.getByRole('button',{name:'Confirmar aprovação'}).click();
await p.getByText('Versão oficial aprovada e gravada.').waitFor();
assert.equal(await p.locator('img').count(),0);
await p.getByRole('button',{name:'Central de criação'}).click();
await p.getByRole('heading',{name:'Sugestão de roteiro — LinkedIn'}).waitFor();
assert.equal(await p.locator('.es-flow button').count(),4);assert.equal(await p.getByRole('button',{name:'Gerar todas as campanhas',exact:true}).count(),0);
await p.getByRole('button',{name:'02 · Preparação da Planilha de Leads',exact:true}).click();
await p.getByRole('button',{name:'Classificar e aprovar A/B/C',exact:true}).click();
await p.getByRole('heading',{name:'O que falta para continuar',exact:true}).waitFor();assert.ok(await p.getByRole('button',{name:/Revisar e aprovar estratégia|Revisar e aprovar campanha|Gerar campanha|Configurar IA da empresa|Usar campanha aprovada|Revisar documentos/}).count());
for(const [value,label] of [['telefone','Telefonemas'],['email','E-mails'],['whatsapp','WhatsApp'],['post','Posts'],['reuniao','Reuniões'],['consulta','Consultor estratégico'],['multicanal','Multicanal']]){await p.getByLabel('Canal / material',{exact:true}).selectOption(value);await p.getByRole('heading',{name:'Sugestão de roteiro — '+label}).waitFor();assert.ok(await p.locator('.es-flow button').count()>=5);}
await p.getByLabel('Canal / material',{exact:true}).selectOption('linkedin');
await p.getByText('Criar outro material (opcional)',{exact:true}).click();
await p.locator('label').filter({hasText:/^Objetivo e contexto$/}).locator('textarea').fill('Campanha');
await p.getByRole('button',{name:'Gerar com IA'}).click();
await p.getByText('Resultado gravado como rascunho. Nenhum conteúdo foi enviado.').waitFor();await p.getByRole('dialog',{name:'Acompanhamento da criação'}).getByText('100% · 4 de 4 etapas concluídas',{exact:true}).waitFor();await p.getByRole('button',{name:'Conferir resultado',exact:true}).click();
await p.getByRole('button',{name:'Aprovar material editado'}).click();
await p.getByText('Material aprovado. Não foi disparado.').waitFor();
assert.equal(await p.evaluate(()=>db.revisoes.filter(r=>r.estado==='aprovado').length),1);
assert.equal(await p.evaluate(()=>db.acoes.length),2);
// Radar: mocked search, explicit source confirmation, one chosen material and persisted provenance.
await p.getByRole('button',{name:'Radar estratégico',exact:true}).click();
await p.getByLabel('Assunto da pesquisa',{exact:true}).fill('Automação industrial QA');
await p.getByRole('button',{name:'Pesquisar notícias agora',exact:true}).click();
await p.getByRole('dialog',{name:'Acompanhamento da criação'}).getByText('100% · 4 de 4 etapas concluídas',{exact:true}).waitFor();
await p.getByRole('button',{name:'Conferir resultado',exact:true}).click();
await p.getByRole('heading',{name:'Reportagem de teste QA',exact:true}).waitFor();
await p.getByRole('button',{name:'Usar esta reportagem',exact:true}).click();
assert.equal(await p.getByRole('button',{name:'Criar rascunho com IA',exact:true}).isEnabled(),false);
await p.getByLabel('Material desejado',{exact:true}).selectOption('email');
await p.getByLabel('Conferi a fonte original e o contexto',{exact:true}).check();
await p.getByRole('button',{name:'Criar rascunho com IA',exact:true}).click();
await p.getByRole('dialog',{name:'Acompanhamento da criação'}).getByText('100% · 4 de 4 etapas concluídas',{exact:true}).waitFor();
await p.getByRole('button',{name:'Conferir resultado',exact:true}).click();
await p.getByRole('heading',{name:'Materiais criados a partir das notícias',exact:true}).waitFor();
assert.ok(await p.evaluate(()=>db.acoes.some(x=>x.tipo==='email'&&x.conteudo.origem?.url==='https://example.org/noticia-qa'&&x.estado==='rascunho')));
console.log('PASS: Radar, escolha e confirmação da reportagem, e-mail em rascunho com origem persistida (provedor simulado).');
// Real PDF/DOCX parsers and browser upload/download; storage adapter is simulated.
const files=await fixtures();
for(const f of files){
 await p.getByRole('button',{name:'Atas e conhecimento',exact:true}).click();
 await p.locator('input[type=file]').setInputFiles(f.path);
 await p.getByText('1 documento(s) carregado(s).',{exact:true}).waitFor({timeout:15000});
 const textoExtraido=await p.evaluate(nome=>db.documentos.find(d=>d.titulo===nome)?.texto,f.name);assert.ok(textoExtraido.includes(f.text),'Extração: '+f.name);if(f.name==='ata-qa.docx'){for(const termo of ['A gente quer falar c/ gestores de operações','Mercado-alvo','Unidades fabris; responsáveis pela produção','Pretendemos reduzir retrabalho, a confirmar.','custo da não acção'])assert.ok(textoExtraido.includes(termo),'Texto Word variado: '+termo);}
 await p.getByRole('heading',{name:f.name,exact:true}).waitFor();
 assert.equal(await p.getByRole('button',{name:'Originais privados'}).count(),0);
 assert.equal(await p.getByRole('button',{name:'Consultar texto'}).count(),0);
 await p.getByRole('button',{name:'Visão estratégica',exact:true}).click();
 const revisao=p.locator('details').filter({has:p.getByText('Revisar documentos',{exact:true})}).first();
 if(!await revisao.evaluate(n=>n.open))await p.getByText('Revisar documentos',{exact:true}).click();
 const card=p.locator('section.es-card').filter({has:p.getByRole('heading',{name:f.name,exact:true})});
 await card.getByRole('button',{name:'Baixar original',exact:true}).click();
 const down=p.getByRole('button',{name:'Baixar '+f.name,exact:true});await down.waitFor();
 const pending=p.waitForEvent('download');await down.click();const d=await pending;
 assert.equal(sha(await readFile(await d.path())),sha(await readFile(f.path)),f.name);
 await p.getByRole('button',{name:'Atas e conhecimento',exact:true}).click();
 console.log('PASS: arquivo binário real '+f.name+'; extração e SHA-256 no download (adaptador Storage simulado).');
}
assert.equal(await p.evaluate(()=>db.anexos.length),2);
assert.equal(await p.evaluate(()=>db.documentos.length),3);
await p.evaluate(()=>window.remount());
await p.getByRole('button',{name:'Atas e conhecimento',exact:true}).click();
for(const f of files)await p.getByRole('heading',{name:f.name,exact:true}).waitFor();
// Lote de arquivos, prévia separada, análise de selecionados, checkpoint e falha isolada.
await p.locator('input[type=file]').setInputFiles([{name:'lote-a.txt',mimeType:'text/plain',buffer:Buffer.from('Mercado industrial A confirmado')},{name:'lote-b.txt',mimeType:'text/plain',buffer:Buffer.from('Mercado industrial B confirmado')}]);
await p.getByText('2 documento(s) carregado(s).',{exact:true}).waitFor();
assert.equal(await p.getByRole('button',{name:'Reanalisar documento'}).count(),0);
assert.equal(await p.getByText('Conferir inventário documental',{exact:true}).count(),0);
assert.equal(await p.evaluate(()=>db.documentos.length),5);
assert.equal(await p.evaluate(()=>db.anexos.length),4);
await p.evaluate(()=>{window.falharDocumento=db.documentos.find(d=>d.titulo==='lote-a.txt').id;window.qaSintesesAntes=db.revisoes.length;});
await p.getByRole('button',{name:'Analisar selecionados com IA (2)',exact:true}).click();
await p.getByRole('dialog').getByRole('heading',{name:'Análise finalizada com pendências'}).waitFor();
assert.match(await p.getByRole('dialog').innerText(),/1 de 2 documentos concluídos/);
assert.match(await p.getByRole('dialog').innerText(),/Síntese MLV e Challenger — Concluída/);
await p.getByRole('button',{name:'Conferir resultados'}).click();
assert.equal(await p.evaluate(()=>db.revisoes.at(-1).conteudo.processamento.documentos[db.documentos.find(d=>d.titulo==='lote-b.txt').id].completo),true);
await p.evaluate(()=>{window.falharDocumento=null;});
await p.getByRole('button',{name:'Analisar selecionados com IA (1)',exact:true}).click();
await p.getByRole('dialog').getByRole('heading',{name:'Análise concluída'}).waitFor();
await p.getByRole('button',{name:'Conferir resultados'}).click();
assert.equal(await p.evaluate(()=>Object.values(db.revisoes.at(-1).conteudo.processamento.documentos).filter(x=>x.completo).length),3);
console.log('PASS: lote, falha isolada, retomada e checkpoints independentes; diálogo de progresso real.');
// Regressão do incidente real: limite no trecho inicial; subdivisão e
// checkpoints confirmados em todas as faixas menores, sem reenviar o arquivo.
await p.getByRole('button',{name:'Atas e conhecimento',exact:true}).click();
await p.getByText('Inserir texto',{exact:true}).click();
await p.locator('label').filter({hasText:/^Título$/}).locator('input').fill('Documento longo QA');
await p.locator('label').filter({hasText:/^Texto da ata$/}).locator('textarea').fill(('Dados industriais e indicadores.\n').repeat(190));
await p.getByRole('button',{name:'Registrar documento'}).click();
await p.getByText('Documento carregado.').waitFor();
await p.evaluate(()=>{window.limiteDocumento=db.documentos.find(d=>d.titulo==='Documento longo QA').id;window.faixas=[];});
await p.getByRole('checkbox',{name:'Selecionar Documento longo QA',exact:true}).check();
await p.getByRole('button',{name:'Analisar selecionados com IA (1)',exact:true}).click();
await p.getByRole('dialog').getByRole('heading',{name:'Análise concluída'}).waitFor();
await p.getByRole('button',{name:'Conferir resultados'}).click();
const rLimite=await p.evaluate(()=>({faixas:window.faixas,total:db.documentos.find(d=>d.id===window.limiteDocumento).texto.length,checkpoint:db.revisoes.at(-1).conteudo.processamento.documentos[window.limiteDocumento]}));
assert.ok(rLimite.faixas.some(([a,b])=>b-a>2300));
const validas=rLimite.faixas.filter(([a,b])=>b-a<=2300);
assert.equal(validas[0][0],0);for(let k=1;k<validas.length;k++)assert.equal(validas[k][0],validas[k-1][1]);
assert.equal(validas.at(-1)[1],rLimite.total);assert.equal(rLimite.checkpoint.completo,true);
console.log('PASS: limite de saída recuperado com subdivisão automática, faixas contínuas e checkpoint final.');
// Uma falha localizada deve deixar uma lacuna persistida e não impedir
// a leitura dos trechos seguintes. A retomada consulta somente essa lacuna.
await p.getByRole('button',{name:'Atas e conhecimento',exact:true}).click();
await p.getByText('Inserir texto',{exact:true}).click();
await p.locator('label').filter({hasText:/^Título$/}).locator('input').fill('Documento com lacuna QA');
await p.locator('label').filter({hasText:/^Texto da ata$/}).locator('textarea').fill(('Processos fabris e custos de manutenção.\n').repeat(190));
await p.getByRole('button',{name:'Registrar documento'}).click();
await p.getByText('Documento carregado.').waitFor();
await p.getByRole('heading',{name:'Documento com lacuna QA',exact:true}).waitFor();
await p.evaluate(()=>{window.pendenciaDocumento=db.documentos.find(d=>d.titulo==='Documento com lacuna QA').id;window.faixasPendentes=[];window.falhaLocal=true;});
await p.getByRole('checkbox',{name:'Selecionar Documento com lacuna QA',exact:true}).check();
await p.getByRole('button',{name:'Analisar selecionados com IA (1)',exact:true}).click();
await p.getByRole('dialog').getByRole('heading',{name:'Análise finalizada com pendências'}).waitFor();
await p.getByRole('button',{name:'Conferir resultados'}).click();
const rLacuna=await p.evaluate(()=>({faixas:window.faixasPendentes,checkpoint:db.revisoes.at(-1).conteudo.processamento.documentos[window.pendenciaDocumento],trechos:db.revisoes.at(-1).conteudo.conhecimento[window.pendenciaDocumento].trechos}));
assert.equal(rLacuna.checkpoint.completo,false);assert.equal(rLacuna.checkpoint.fim,rLacuna.checkpoint.total);assert.ok(rLacuna.faixas.some(([a,b])=>a>0));const fimPendente=rLacuna.trechos[0].fim;
await p.evaluate(()=>{window.falhaLocal=false;window.faixasPendentes=[];});
await p.getByRole('checkbox',{name:'Selecionar Documento com lacuna QA',exact:true}).check();
await p.getByRole('button',{name:'Analisar selecionados com IA (1)',exact:true}).click();
await p.getByRole('dialog').getByRole('heading',{name:'Análise concluída'}).waitFor();
await p.getByRole('button',{name:'Conferir resultados'}).click();
const rRetomada=await p.evaluate(()=>({faixas:window.faixasPendentes,checkpoint:db.revisoes.at(-1).conteudo.processamento.documentos[window.pendenciaDocumento]}));
assert.ok(rRetomada.faixas.length>0&&rRetomada.faixas.every(([a,b])=>a>=0&&b<=fimPendente));assert.equal(rRetomada.checkpoint.completo,true);
console.log('PASS: faixa problemática isolada, leitura posterior gravada e retomada exclusiva da lacuna.');
// Alterações pendentes são gravadas antes da análise; documento concluído
// não é reprocessado. Remoção lógica não apaga o histórico.
await p.getByRole('button',{name:'Atas e conhecimento',exact:true}).click();
const lacuna=p.locator('section.es-card').filter({has:p.getByRole('heading',{name:'Documento com lacuna QA',exact:true})});
await p.getByRole('button',{name:'Visão estratégica',exact:true}).click();
if(!await p.locator('details').filter({has:p.getByText('Revisar documentos',{exact:true})}).first().evaluate(n=>n.open))await p.getByText('Revisar documentos',{exact:true}).click();
await lacuna.getByRole('checkbox',{name:'Validar conhecimento para a estratégia',exact:true}).check();
await p.getByRole('button',{name:'Atas e conhecimento',exact:true}).click();
const antesAuto=await p.evaluate(()=>({ia:window.iaChamadas,revisoes:db.revisoes.length}));
await p.getByRole('checkbox',{name:'Selecionar Documento com lacuna QA',exact:true}).check();
await p.getByRole('button',{name:'Analisar selecionados com IA (1)',exact:true}).click();
await p.getByRole('dialog').getByRole('heading',{name:'Análise concluída'}).waitFor();
await p.getByRole('button',{name:'Conferir resultados'}).click();
assert.ok(await p.evaluate(()=>db.revisoes.length)>=antesAuto.revisoes);
await p.getByRole('button',{name:'Atas e conhecimento',exact:true}).click();
p.once('dialog',d=>d.accept());
await p.locator('.es-doc-row').filter({has:p.getByRole('heading',{name:'Documento com lacuna QA',exact:true})}).getByRole('button',{name:'Remover documento',exact:true}).click();
await p.getByText('Documento removido da lista ativa.',{exact:true}).waitFor();
assert.equal(await p.getByRole('heading',{name:'Documento com lacuna QA',exact:true}).count(),0);
assert.ok(await p.evaluate(()=>db.revisoes.at(-1).conteudo.documentos_removidos.includes(window.pendenciaDocumento)&&db.documentos.some(d=>d.id===window.pendenciaDocumento)));
await p.getByRole('button',{name:'Log',exact:true}).click();
const arquivoLog=p.waitForEvent('download');
await p.locator('[data-es-log]').getByRole('button',{name:'Exportar log (TXT)',exact:true}).click();
const logTexto=await readFile(await (await arquivoLog).path(),'utf8');
assert.ok(logTexto.includes('Documento retirado da lista ativa')&&logTexto.includes('Checkpoint confirmado')&&logTexto.includes('REVISÕES DISPONÍVEIS')&&logTexto.includes('IA_COBERTURA_INCOMPLETA'));
await p.locator('[data-es-log]').getByRole('button',{name:'Fechar',exact:true}).click();
console.log('PASS: autosave antes da análise, remoção lógica e exportação de log.');
await p.evaluate(()=>{window.byok=false;window.iaChamadas=0;return window.remount()});
await p.getByText('IA indisponível: configure a chave própria da empresa',{exact:false}).waitFor();
await p.getByRole('button',{name:'Atas e conhecimento',exact:true}).click();
await p.getByRole('checkbox',{name:'Selecionar ata-qa.docx',exact:true}).check();
await p.getByRole('button',{name:'Analisar selecionados com IA (1)',exact:true}).click();
await p.getByRole('dialog').getByRole('heading',{name:'Análise finalizada com pendências'}).waitFor();
 await p.getByRole('dialog').getByRole('button',{name:'Log',exact:true}).click();
 assert.match(await p.locator('[data-es-log] pre').innerText(),/Cadastre a chave de IA própria da empresa/);
 await p.locator('[data-es-log]').getByRole('button',{name:'Fechar',exact:true}).click();
await p.getByRole('button',{name:'Conferir resultados'}).click();
assert.equal(await p.evaluate(()=>window.iaChamadas),0);
await p.getByRole('button',{name:'Prospecção e pipeline',exact:true}).click();
await p.getByRole('button',{name:'Consultar indicadores',exact:true}).click();
await p.getByText('Indicadores atualizados.',{exact:true}).waitFor();
await p.getByRole('button',{name:'MLV Canvas',exact:true}).click();
assert.equal(await p.getByRole('button',{name:'Gravar rascunho',exact:true}).count(),0);
assert.equal(await p.locator('nav.es-tabs button').first().innerText(),'Atas e conhecimento');
assert.equal(await p.locator('nav.es-tabs button[data-ajuda]').count(),8);
await p.getByRole('button',{name:'Challenger Sales',exact:true}).click();
assert.equal(await p.locator('[data-ajuda-titulo="Operações/mês"]').count(),1);
assert.equal(await p.locator('[data-ajuda-titulo="Resultados do CNA"]').count(),1);
await p.getByRole('button',{name:'Nova tese',exact:true}).click();
await p.locator('details.es-block').filter({hasText:'Nova tese'}).locator('summary').click();
assert.equal(await p.locator('[data-ajuda-titulo="Dono do problema"]').count(),1);
assert.equal(await p.locator('[data-ajuda-titulo="Decisor econômico"]').count(),1);
for(const aba of ['Atas e conhecimento','MLV Canvas','Challenger Sales','Visão estratégica','Central de criação','Radar estratégico','Prospecção e pipeline','Histórico e aprovações']){
 await p.getByRole('button',{name:aba,exact:true}).click();
 assert.ok(await p.locator('#root button:visible').count()>8,aba+' deve renderizar controles');
 const semAjuda=await p.locator('#root button:visible, #root input:visible, #root select:visible, #root textarea:visible').evaluateAll(ns=>ns.filter(n=>!n.closest('[data-ajuda]')).map(n=>n.textContent||n.getAttribute('aria-label')||n.tagName));
 assert.deepEqual(semAjuda,[],aba+' controles sem ajuda');
}
assert.equal(await p.evaluate(()=>window.iaChamadas),0);
// Testa as oito abas com a paleta institucional real, nos dois temas e três larguras.
const abasVisuais=['Atas e conhecimento','MLV Canvas','Challenger Sales','Visão estratégica','Central de criação','Radar estratégico','Prospecção e pipeline','Histórico e aprovações'];
for(const tema of ['claro','escuro']){
 await p.evaluate(t=>document.documentElement.setAttribute('data-tema',t),tema);
 for(const width of [1366,1024,390]){
  await p.setViewportSize({width,height:850});
  for(const aba of abasVisuais){
   await p.getByRole('button',{name:aba,exact:true}).click();
   const layout=await p.locator('#iad-estrategia-root').evaluate(root=>{
    const rgb=t=>{const n=document.createElement('span');n.style.color=t;root.append(n);const c=getComputedStyle(n).color;n.remove();return c;};
    const style=getComputedStyle(root),rect=root.getBoundingClientRect(),hero=root.querySelector('.es-hero'),cards=[...root.querySelectorAll('.es-card')].filter(n=>n.getClientRects().length),tabs=root.querySelector('nav.es-tabs');
    const surface=rgb('var(--surface)'),text=rgb('var(--text)');
    return {surface,text,rootColor:style.color,heroBg:getComputedStyle(hero).backgroundImage,heroColor:getComputedStyle(hero.querySelector('h2')).color,tabBg:getComputedStyle(tabs).backgroundColor,cards:cards.map(n=>({bg:getComputedStyle(n).backgroundColor,w:n.getBoundingClientRect().width})),rootW:rect.width,inner:innerWidth,scroll:document.documentElement.scrollWidth,rootScroll:root.scrollWidth};
   });
   assert.equal(layout.rootColor,layout.text,JSON.stringify({tema,width,aba,layout}));
   assert.equal(layout.tabBg,layout.surface,JSON.stringify({tema,width,aba,layout}));
   assert.ok(layout.cards.length>0,aba+' sem cartões');
   assert.ok(layout.cards.every(c=>c.bg===layout.surface&&c.w<=layout.rootW+1),JSON.stringify({tema,width,aba,layout}));
   assert.match(layout.heroBg,/linear-gradient/);
   assert.equal(layout.heroColor,'rgb(255, 255, 255)');
   assert.ok(layout.scroll<=layout.inner+1&&layout.rootScroll<=layout.rootW+1,JSON.stringify({tema,width,aba,layout}));
  }
 }
}
await p.evaluate(()=>document.documentElement.removeAttribute('data-tema'));
await p.setViewportSize({width:1366,height:850});
console.log('PASS: oito abas, 48 combinações de tema/largura, superfícies/tipografia ACP e ausência de overflow.');
// Regressão visual: folhas reais, seletor real, nomes longos e larguras desktop/mobile.
await p.evaluate(()=>{const removidos=new Set(db.revisoes.at(-1)?.conteudo?.documentos_removidos||[]);const ativos=db.documentos.filter(d=>!removidos.has(d.id));if(ativos.length<2)throw Error('Fixture exige dois documentos ativos');ativos[0].titulo='GASS_System_MLV_Completo_2027.docx';ativos[1].titulo='GASS_System_Challenger_Sales_Completo_2027.docx';return window.remount()});
await p.getByRole('heading',{name:'GASS_System_MLV_Completo_2027.docx',exact:true}).waitFor();
await p.waitForFunction(()=>[...document.styleSheets].some(s=>s.href?.endsWith('/assets/estrategia.css')));
for(const width of [1366,1024,390]){
 await p.setViewportSize({width,height:850});
 const layout=await p.locator('#iad-estrategia-root .es-doc-row').evaluateAll(rows=>rows.map(r=>{const rect=n=>{const b=n.getBoundingClientRect();return {x:b.x,y:b.y,right:b.right,bottom:b.bottom,w:b.width,h:b.height}};return {row:rect(r),check:rect(r.querySelector('input')),title:rect(r.querySelector('h3')),state:rect(r.querySelector('.es-doc-state')),button:rect(r.querySelector('button'))}}));
 assert.ok(layout.length>=2);
 for(const l of layout){assert.ok(l.check.w>=14&&l.check.w<=20,JSON.stringify({width,l}));assert.ok(l.title.w>=100&&l.title.h<=100,JSON.stringify({width,l}));assert.ok(l.title.x>=l.check.right&&l.row.h<=145,JSON.stringify({width,l}));assert.ok(l.button.right<=l.row.right+1,JSON.stringify({width,l}));if(width>520)assert.ok(l.title.right<=l.state.x+1&&l.state.right<=l.button.x+1,JSON.stringify({width,l}));}
 const todos=await p.getByRole('checkbox',{name:'Selecionar todos',exact:true}).boundingBox();assert.ok(todos.width<=20&&todos.width>=14);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Overflow horizontal a '+width+'px');
}
await p.setViewportSize({width:1366,height:850});
console.log('PASS: CSS real, nomes de documentos legíveis, checkboxes dimensionados, sem sobreposição/overflow em 1366, 1024 e 390 px.');
// Testa as quatro fases e as oito atividades, sem IA ou dados reais.
await p.getByRole('button',{name:'Central de criação',exact:true}).click();
await p.getByRole('heading',{name:'Perfil de empresa e lead buscado',exact:true}).waitFor();assert.equal(await p.getByRole('button',{name:'Gerar filtros',exact:true}).count(),0);assert.equal(await p.getByRole('link',{name:'Abrir LinkLeads',exact:true}).count(),0);
await p.getByRole('button',{name:'Obter os perfis',exact:true}).click();assert.equal(await p.getByLabel('Quantidade de perfis efetivamente coletados').count(),0);assert.equal(await p.getByRole('button',{name:'Registrar coleta',exact:true}).count(),0);await p.getByRole('button',{name:'Importar meu CSV',exact:true}).waitFor();
await p.getByRole('button',{name:'Importar meu CSV',exact:true}).click();assert.equal(await p.getByRole('link',{name:'Abrir LinkLeads',exact:true}).count(),0);for(const [fase,titulo] of [['02 · Preparação da Planilha de Leads','Classificar e aprovar A/B/C'],['03 · Geração de Conteúdo','Gerar LIKE, conexão e M1 a M5'],['03 · Geração de Conteúdo','Auditar e aprovar mensagens'],['03 · Geração de Conteúdo','Preparar planilha de produção'],['04 · Resultados e Melhoria','Importar resultados e melhorar']]){await p.getByRole('button',{name:fase,exact:true}).click();await p.getByRole('button',{name:titulo,exact:true}).click();await p.getByRole('heading',{name:'O que falta para continuar',exact:true}).waitFor();assert.equal(await p.getByRole('button',{name:/Revisar e aprovar estratégia|Revisar e aprovar campanha|Gerar campanha|Configurar IA da empresa|Usar campanha aprovada|Revisar documentos/}).count(),1);}await p.getByRole('button',{name:'02 · Preparação da Planilha de Leads',exact:true}).click();await p.getByRole('button',{name:'Baixar e importar a base CSV',exact:true}).click();
// Ajuda real em elementos redesenhados e focados, posicionada fora do alvo.
const faseQA=p.getByRole('button',{name:'01 · Filtros de Leads e Empresas',exact:true});const tipQA=p.locator('#iad-ajuda-contextual');
await faseQA.hover();await tipQA.waitFor({state:'visible'});assert.match(await tipQA.innerText(),/Defina o público/);assert.equal(await faseQA.getAttribute('aria-describedby'),'iad-ajuda-contextual');
const [aRect,tRect]=await Promise.all([faseQA.boundingBox(),tipQA.boundingBox()]);assert.ok(tRect.x+tRect.width<=aRect.x||tRect.x>=aRect.x+aRect.width||tRect.y+tRect.height<=aRect.y||tRect.y>=aRect.y+aRect.height,'Tooltip sobreposto ao alvo');
await p.mouse.move(tRect.x+tRect.width/2,tRect.y+tRect.height/2);await p.waitForTimeout(250);assert.ok(await tipQA.isVisible());assert.equal(await tipQA.evaluate(n=>getComputedStyle(n).pointerEvents),'none');await p.keyboard.press('Escape');await tipQA.waitFor({state:'hidden'});
await p.getByRole('button',{name:'03 · Geração de Conteúdo',exact:true}).focus();await tipQA.waitFor({state:'visible'});assert.match(await tipQA.innerText(),/Crie, revise/);await p.keyboard.press('Escape');
for(const width of [1366,1024,390]){await p.setViewportSize({width,height:850});const cards=await p.locator('.es-fases-linkedin .es-step').evaluateAll(ns=>ns.map(n=>({w:n.clientWidth,sw:n.scrollWidth,h:n.clientHeight,sh:n.scrollHeight})));assert.equal(cards.length,4);assert.ok(cards.every(x=>x.sw<=x.w+1&&x.sh<=x.h+1),JSON.stringify({width,cards}));}
await p.setViewportSize({width:1366,height:850});console.log('PASS: quatro fases, oito atividades, tooltip real por hover/foco/Escape e layout responsivo.');
// Fluxo com Chromium e IndexedDB reais; IA e nuvem simuladas.
await p.evaluate(async()=>{
 const {montarLote}=await import('/src/estrategia-lote-view.mjs');
 const {MSG_IDS,compilarPoliticaMupac,construirDecisaoMupac}=await import('/src/estrategia-core.mjs');
 const campanha={icp:'Empresas B2B',exclusoes:'Empresas excluídas',objetivo:'Diagnóstico de processos',oferta:'Projeto consultivo',personas:{A:'Diretor responsável',B:'Patrocinador',C:'Validador'}};const politica=compilarPoliticaMupac(campanha,{briefingId:'qa-briefing',revisao:1,campanhaId:'C01'});
 const blobs=new Map(),copias=[];window.qaCopiaNuvem={estrategiaDados:async(op,p)=>{if(op==='listar')return structuredClone(copias);const r={...structuredClone(p.dados),id:'qa-copia-'+(copias.length+1),tenant_id:'qa-t',criado_por:'qa-g',criado_em:'2026-12-22T10:00:00Z'};copias.push(r);return [structuredClone(r)];},estrategiaArquivo:async(path,blob)=>{if(blob){blobs.set(path,blob);return {ok:true};}return blobs.get(path);}};
 window.qaLoteChamadas=[];
 const ia=async pedido=>{qaLoteChamadas.push({acao:pedido.acao,ids:pedido.leads.map(l=>l.id),exemplos:pedido.exemplos?.length||0,cache:pedido.cache_prompt,preservadas:pedido.mensagens_preservadas?.filter(m=>m.estado==='rascunho').map(m=>m.id)||[]});
 if(pedido.acao==='mensagens_lote'&&pedido.leads[0].nome==='Bia'){
  const l=pedido.leads[0],anterior=pedido.mensagens_preservadas||[],ms=MSG_IDS.map(id=>({id,estado:id==='MSG-LIKE'?'nao_aplicavel':'rascunho',texto:id==='MSG-LIKE'?'':id==='MSG-01'?'Bia,\n\nObrigada pela conexão!\n\nComo vocês acompanham os indicadores?':id==='MSG-CONECTA'?'Bia,\n\nSerá um prazer trocar experiências profissionais.':'Bia,\n\nConhecer os indicadores ajuda a avaliar oportunidades.\n\nComo vocês acompanham esse processo?',condicao:'Usar apenas quando condição confirmada'}));
  const base={briefing_id:pedido.briefing_id,revisao:pedido.revisao,protocolo_mensagens:pedido.protocolo_mensagens,prompt_geracao:{instrucao:'Prompt sintético de QA',entrada:JSON.stringify(pedido.leads),provedor:'simulado',modelo:'fixture'}};
  if(!anterior.length){const parcial=ms.map(m=>m.id==='MSG-03'?{...m,texto:'',estado:'pendente'}:m);return {...base,conteudo:{itens:[]},falhas:[{id:l.id,motivo:'REVISAO_REDACAO',mensagens:parcial,problemas:[{id:'MSG-03',erros:['Uma única pergunta final']}]}]};}
  return {...base,conteudo:{itens:[{id:l.id,mensagens:ms}]},falhas:[]};
 }return {briefing_id:'qa-briefing',revisao:1,...(pedido.acao==='classificar_lote'?{versao_prompt:pedido.versao_prompt,protocolo_qualificacao:pedido.protocolo_qualificacao,falhas:[]}:{}),...(pedido.acao==='mensagens_lote'?{protocolo_mensagens:pedido.protocolo_mensagens,falhas:[]}:{}),...(pedido.mostrar_prompt?{prompt_geracao:{instrucao:'Prompt sintético de QA',entrada:JSON.stringify(pedido.leads),provedor:'simulado',modelo:'fixture'}}:{}),conteudo:{itens:pedido.leads.map(l=>pedido.acao==='classificar_lote'?construirDecisaoMupac({id:l.id,q:'Q3',p:Number(l.id)<=3?'P1':Number(l.id)<=5?'P2':'P3',ec:['c1'],ep:['p1'],s:'SIM',f:'MEDIA',x:'',xt:'',j:'Conta e função compatíveis',h:'Diagnóstico',l:'Autoridade a confirmar'},l,politica).item:pedido.acao==='mensagens_lote'?{id:l.id,mensagens:MSG_IDS.map(id=>({id,estado:id==='MSG-LIKE'?'nao_aplicavel':'rascunho',texto:id==='MSG-LIKE'?'':'Mensagem específica '+l.nome+' '+id,condicao:'Usar apenas quando condição confirmada'}))}:{id:l.id,estado:'apto',problemas:[]})}};};
 window.qaMountLote=async(etapa,gestor='qa-g')=>{document.getElementById('qa-lote')?.remove();const raiz=document.createElement('section');raiz.id='qa-lote';document.getElementById('iad-estrategia-root').append(raiz);await montarLote({root:raiz,nuvem:window.qaCopiaNuvem,usuario:{id:gestor,tenantId:'qa-t'},briefing:{id:'qa-briefing',revisao:1,conteudo:{campanha_id:'C01',campanha}},valido:()=>true,etapa,ia});};
 window.qaUnificadoChamadas=[];
 window.qaMountUnificado=async()=>{document.getElementById('qa-unificado')?.remove();const raiz=document.createElement('section');raiz.id='qa-unificado';document.getElementById('iad-estrategia-root').append(raiz);
  const iaUnificada=async pedido=>{
   qaUnificadoChamadas.push({acao:pedido.acao,ids:pedido.leads.map(l=>l.id),reparo:pedido.problemas_editoriais||[],preservadas:pedido.mensagens_preservadas||[]});
   if(pedido.acao==='classificar_lote'){const resposta=await ia(pedido);if(window.qaUnificadoFalhaPendente){const falhos=pedido.leads.filter(l=>l.nome==='Fabio').map(l=>({id:l.id,motivo:'VALIDACAO_LOCAL'}));resposta.conteudo.itens=resposta.conteudo.itens.filter(i=>!falhos.some(f=>f.id===i.id));resposta.falhas=falhos;}return resposta;}
   const result={briefing_id:pedido.briefing_id,revisao:pedido.revisao};
   if(pedido.acao==='auditar_lote')return {...result,conteudo:{itens:pedido.leads.map(l=>{const ruim=l.mensagens.some(m=>m.id==='MSG-03'&&m.texto.includes('diagnóstico genérico'));return {id:l.id,estado:ruim?'revisar':'apto',problemas:ruim?['MSG-03: diagnóstico genérico']:[]};})}};
   const l=pedido.leads[0],tema=['estoques','matrículas','compras','logística','custos','projetos'][Number(l.id)-2],ant=pedido.mensagens_preservadas||[];
   const mensagens=MSG_IDS.map(id=>{const m=ant.find(x=>x.id===id);if(m?.estado==='rascunho')return m;const texto=id==='MSG-LIKE'?'':l.nome+',\n\n'+(id==='MSG-01'?'Obrigada pela conexão.\n\n':'')+(id==='MSG-CONECTA'?'Prazer em conhecer sua experiência com '+tema+'.':id==='MSG-03'&&l.nome==='Ana'&&!pedido.problemas_editoriais?.length?'O diagnóstico genérico pode ser útil.\n\nComo avaliam '+tema+'?':id==='MSG-03'&&l.nome==='Ana'?'A diferença entre custo previsto e realizado pode indicar perdas.\n\nComo medem '+tema+'?':'Como acompanham '+tema+' na etapa '+id+'?');return {id,texto,estado:id==='MSG-LIKE'?'nao_aplicavel':'rascunho',condicao:'Condição de teste'};});
   return {...result,protocolo_mensagens:pedido.protocolo_mensagens,falhas:[],conteudo:{itens:[{id:l.id,mensagens}]}};
  };
  await montarLote({root:raiz,usuario:{id:'qa-unificado-g',tenantId:'qa-t'},briefing:{id:'qa-briefing',revisao:1,conteudo:{campanha_id:'C01',campanha}},valido:()=>true,etapa:'download',unificado:true,ia:iaUnificada});
 };
 await qaMountLote('download');
});
const lote=p.locator('#qa-lote'),go=async(etapa,gestor='qa-g')=>p.evaluate(([e,g])=>qaMountLote(e,g),[etapa,gestor]);p.on('dialog',dialog=>dialog.accept());
const inputCsv='profileUrl,nome,cargo,empresa\n'+['Ana','Bia','Clara','Davi','Eva','Fabio'].map((n,i)=>'https://www.linkedin.com/in/qa-lead-'+i+'/,'+n+',Diretor,Empresa QA '+i).join('\n');
await lote.getByLabel('Importar CSV de leads').setInputFiles({name:'qa.csv',mimeType:'text/csv',buffer:Buffer.from(inputCsv)});
await lote.getByText('qa.csv · 6 linhas · 6 perfis válidos · 0 duplicados · 0 inválidos',{exact:true}).waitFor();
await lote.getByText('4 colunas · 0 perfis sem nome, empresa ou cargo',{exact:true}).waitFor();await lote.getByRole('button',{name:'Aprovar base importada',exact:true}).click();await lote.getByText('Base importada conferida pelo gestor.',{exact:true}).waitFor();
assert.equal(await lote.getByRole('button',{name:'Classificar leads A–F',exact:true}).count(),0);
await go('abc');await lote.getByRole('button',{name:'Classificar leads A–F',exact:true}).click();
await lote.getByRole('heading',{name:'Classe A · 2',exact:true}).waitFor();await lote.getByRole('heading',{name:'Classe B · 2',exact:true}).waitFor();await lote.getByRole('heading',{name:'Classe C · 2',exact:true}).waitFor();
await lote.getByRole('button',{name:'Aprovar base A/B/C',exact:true}).click();await lote.getByText('Base elegível aprovada pelo gestor.',{exact:true}).waitFor();
await go('mensagens');assert.equal(await lote.getByRole('button',{name:'Gerar mensagens pendentes',exact:true}).count(),0);
await lote.getByRole('button',{name:'Gerar 5 exemplos',exact:true}).click();await lote.getByText('5 de 5 exemplos gerados. Revise os textos e aprove a amostra.',{exact:true}).waitFor();assert.equal(await lote.getByLabel('Mensagem MSG-01',{exact:true}).count(),5);assert.ok(await lote.getByLabel('Mensagem MSG-01',{exact:true}).first().evaluate(el=>el.clientHeight>=el.scrollHeight-2));assert.equal(await lote.getByRole('button',{name:'Recriar somente conexão',exact:true,includeHidden:true}).count(),5);assert.equal(await lote.getByText('Prompt efetivamente enviado à IA (sete mensagens em conjunto)',{exact:true}).count(),5);await lote.getByText('Dados e instruções técnicas',{exact:true}).first().click();await lote.getByText('Prompt efetivamente enviado à IA (sete mensagens em conjunto)',{exact:true}).first().click();assert.ok(await lote.getByText('Prompt sintético de QA',{exact:true}).first().isVisible());
assert.equal(await lote.getByRole('button',{name:'Gerar mensagens pendentes',exact:true}).count(),0);
assert.equal(await lote.getByRole('button',{name:'Confirmar LIKE sem interação',exact:true}).count(),0);
await go('auditoria');await lote.getByText('Próxima ação: Revise e aprove os exemplos',{exact:true}).waitFor();assert.equal(await lote.locator('[data-iad-lead-id]').count(),5);assert.equal(await lote.getByRole('button',{name:'Auditar mensagens pendentes',exact:true}).count(),0);assert.equal(await lote.getByRole('button',{name:'Confirmar LIKE sem interação',exact:true}).count(),0);assert.equal(await lote.getByText(/^Diagnóstico de redação ·/).locator('..').evaluate(el=>el.open),false);await go('mensagens');
await lote.getByRole('button',{name:'Aprovar amostra',exact:true}).click();await lote.getByText('Amostra aprovada — geração em massa liberada.',{exact:true}).waitFor();
const first=await p.evaluate(()=>qaLoteChamadas.filter(x=>x.acao==='mensagens_lote').flatMap(x=>x.ids));assert.equal(new Set(first).size,5);const chamadasAmostra=await p.evaluate(()=>qaLoteChamadas.filter(x=>x.acao==='mensagens_lote'));assert.equal(chamadasAmostra.length,6);assert.ok(chamadasAmostra.every(x=>x.cache===true));assert.deepEqual(chamadasAmostra.find(x=>x.preservadas.length)?.preservadas,['MSG-CONECTA','MSG-01','MSG-02','MSG-04','MSG-05']);
await lote.getByRole('button',{name:'Gerar mensagens pendentes',exact:true}).click();await lote.getByText('1 sequências concluídas. Acesse a conferência de qualidade.',{exact:true}).waitFor();
assert.equal(await p.evaluate(()=>qaLoteChamadas.filter(x=>x.acao==='mensagens_lote').at(-1).exemplos>0),true);
await go('auditoria');
await lote.getByRole('button',{name:'Auditar mensagens pendentes',exact:true}).click();await lote.getByText('6 de 6 registros gravados; resultados anteriores preservados.',{exact:true}).waitFor();
const global=lote.getByText(/^Auditoria global ·/);if(!await global.locator('..').evaluate(el=>el.open))await global.click();const motivo=lote.getByLabel('Justificativa de repetição');if(await motivo.count()){await motivo.fill('Exemplos sintéticos revisados para QA');await lote.getByRole('button',{name:'Registrar revisão global',exact:true}).click();await lote.getByText('Revisão global registrada.',{exact:true}).first().waitFor();}
const liberarQA=async(root,quantidade=6)=>{const painel=root.locator('[data-iad-liberacao]');if(!await painel.evaluate(el=>el.open))await painel.locator('summary').click();const checks=painel.locator('input[type=checkbox]');assert.equal(await checks.count(),quantidade);for(const ck of await checks.all())await ck.check();await painel.getByLabel('Evidências e critérios verificados',{exact:true}).fill('QA sintético: identidade, vínculo e critérios verificados na fixture.');await painel.getByRole('button',{name:'Liberar selecionados',exact:true}).click();await painel.getByText('Liberação comercial · '+quantidade+' liberados · 0 pendentes',{exact:true}).waitFor();};
assert.equal(await lote.getByRole('button',{name:'Aprovar mensagens aptas',exact:true}).count(),0);
await liberarQA(lote);
await lote.getByRole('button',{name:'Aprovar mensagens aptas',exact:true}).click();await lote.getByText('Materiais aptos aprovados para exportação.',{exact:true}).waitFor();
await go('producao');await lote.getByRole('heading',{name:'Prévia real dos primeiros 5 leads liberados',exact:true}).waitFor();assert.equal(await lote.getByRole('button',{name:'Baixar planilha final',exact:true}).isEnabled(),false);await lote.getByRole('button',{name:'Aprovar planilha final',exact:true}).click();await lote.getByText('Planilha final conferida e aprovada.',{exact:true}).waitFor();
const downloadLote=p.waitForEvent('download');await lote.getByRole('button',{name:'Baixar planilha final',exact:true}).click();const finalCsv=await readFile(await (await downloadLote).path(),'utf8');assert.match(finalCsv,/Mensagem específica Ana MSG-05/);assert.match(finalCsv,/nao_aplicavel/);assert.match(finalCsv.split('\r\n')[0],/"M1","M2","M3","M4","M5"$/);
await lote.getByText('Exportação registrada com SHA-256 e perfis aprovados.',{exact:true}).waitFor();
await go('resultados');await lote.getByLabel('Importar CSV de retorno').setInputFiles({name:'retorno.csv',mimeType:'text/csv',buffer:Buffer.from('profileUrl,message_1_text,replied_message_1_text\nhttps://www.linkedin.com/in/qa-lead-0/,Mensagem,Obrigado\n')});
await lote.getByText('Retorno retorno.csv: 1/1 registros conciliados; 1 perfis únicos; 0 sem correspondência.',{exact:true}).waitFor();await lote.getByText('Ordem exportada 1: 1 perfis com mensagem / 1 com resposta (não equivale automaticamente a M1).',{exact:true}).waitFor();
await lote.getByText('Revisar respostas por perfil · 1 registros',{exact:true}).click();await lote.getByLabel('Classificação da resposta 2').selectOption('positiva');await lote.getByRole('button',{name:'Salvar avaliação',exact:true}).click();await lote.getByText('Positivas: 1 · Neutras: 0 · Negativas: 0 · A revisar: 0 · Perfis com texto: 1',{exact:true}).waitFor();
await lote.getByText('Cópias compartilhadas na empresa',{exact:true}).click();await lote.getByRole('button',{name:'Ativar cópia automática',exact:true}).click();await lote.getByText('Cópia automática confirmada.',{exact:true}).first().waitFor();await lote.getByRole('button',{name:'Salvar cópia na empresa',exact:true}).click();await lote.getByText('Cópia versionada salva na empresa.',{exact:true}).waitFor();
const painel=lote.getByText('Cópias compartilhadas na empresa',{exact:true}).locator('..');if(!await painel.evaluate(n=>n.open))await painel.locator('summary').click();assert.equal(await lote.getByRole('button',{name:'Recuperar cópia selecionada',exact:true}).isEnabled(),false);
const chamadas=await p.evaluate(()=>qaLoteChamadas.length);
await go('download','qa-g-2');await lote.getByText('Cópias compartilhadas na empresa',{exact:true}).click();await lote.getByRole('button',{name:'Consultar cópias da empresa',exact:true}).click();await lote.getByText('1 cópia(s) disponível(is) para este briefing.',{exact:true}).waitFor();
const painel2=lote.getByText('Cópias compartilhadas na empresa',{exact:true}).locator('..');if(!await painel2.evaluate(n=>n.open))await painel2.locator('summary').click();
await lote.getByRole('button',{name:'Recuperar cópia selecionada',exact:true}).click();await lote.getByText('Cópia recuperada integralmente; versão original preservada na empresa.',{exact:true}).waitFor();await lote.getByText('Proteção automática desativada.',{exact:true}).waitFor();
await go('producao','qa-g-2');const download2=p.waitForEvent('download');await lote.getByRole('button',{name:'Baixar planilha final',exact:true}).click();const csv2=await readFile(await (await download2).path(),'utf8');assert.equal(csv2,finalCsv);assert.equal(await p.evaluate(()=>qaLoteChamadas.length),chamadas);
await lote.getByText('Exportação registrada com SHA-256 e perfis aprovados.',{exact:true}).waitFor();await go('download','qa-g-2');await lote.getByRole('button',{name:'Limpar lote local',exact:true}).click();await lote.getByLabel('Importar CSV de leads').waitFor();
await go('download');await lote.getByText('qa.csv · 6 linhas · 6 perfis válidos · 0 duplicados · 0 inválidos',{exact:true}).waitFor();await lote.getByRole('button',{name:'Limpar lote local',exact:true}).click();await lote.getByLabel('Importar CSV de leads').waitFor();
 // Homologa o caminho integral sem alternar etapa, utilizando Chromium/IndexedDB.
 await p.evaluate(()=>{window.qaUnificadoFalhaPendente=true;return qaMountUnificado();});const uni=p.locator('#qa-unificado');
 await uni.getByLabel('Importar CSV de leads').setInputFiles({name:'unificado.csv',mimeType:'text/csv',buffer:Buffer.from(inputCsv)});
 await uni.getByRole('button',{name:'Conferir e classificar',exact:true}).click();
 await uni.getByText('Classificação parcial · 1 pendente(s)',{exact:true}).waitFor();
 assert.equal(await uni.getByRole('button',{name:'Baixar base A–F',exact:true}).isEnabled(),false);
 assert.equal(await uni.getByRole('button',{name:'Baixar base A–F parcial',exact:true}).isEnabled(),true);
 await uni.getByRole('button',{name:'Aprovar público A/B/C',exact:true}).click();
 await uni.getByRole('button',{name:'Classificar somente pendentes (1)',exact:true}).waitFor();
 await uni.getByRole('button',{name:'Gerar 5 exemplos',exact:true}).click();
 await uni.getByRole('button',{name:'Aprovar amostra e preparar campanha',exact:true}).click();
 await uni.getByText(/Rascunhos auditados. Valide os requisitos comerciais/).waitFor({timeout:60000});
 assert.equal(await uni.getByRole('button',{name:'Aprovar campanha e gerar arquivos',exact:true}).count(),0);
 await liberarQA(uni,5);
 await uni.getByRole('button',{name:'Aprovar campanha e gerar arquivos',exact:true}).waitFor({timeout:60000});
 const reparos=await p.evaluate(()=>qaUnificadoChamadas.filter(x=>x.reparo.some(p=>p.erros.some(e=>e.startsWith('Auditoria comercial:')))));
 assert.equal(reparos.length,1);assert.deepEqual(reparos[0].reparo.map(x=>x.id),['MSG-03']);assert.equal(reparos[0].preservadas.filter(m=>m.estado==='rascunho').length,5);
 await uni.getByRole('button',{name:'Aprovar campanha e gerar arquivos',exact:true}).click();
 await uni.getByText('Campanha aprovada. Os arquivos de produção estão disponíveis abaixo.',{exact:true}).waitFor();
 const excelDownload=p.waitForEvent('download');await uni.getByRole('button',{name:'Baixar Excel A/B/C com mensagens',exact:true}).click();const excel=await readFile(await(await excelDownload).path());assert.equal(excel.readUInt32LE(0),0x04034b50);assert.match(excel.toString('utf8'),/A diferença entre custo previsto e realizado/);assert.match(excel.toString('utf8'),/MSG-CONECTA/);
 const lhDownload=p.waitForEvent('download');await uni.getByRole('button',{name:'Baixar campos personalizados LH',exact:true}).click();const lhUnificado=await readFile(await(await lhDownload).path(),'utf8');assert.match(lhUnificado,/cs_m5/);assert.match(lhUnificado,/A diferença entre custo previsto e realizado/);
 for(const width of [1366,1024,390]){await p.setViewportSize({width,height:850});assert.ok(await uni.evaluate(n=>n.scrollWidth<=n.clientWidth+1),'Overflow da central '+width);}
 await p.setViewportSize({width:1366,height:850});const antesPend=await p.evaluate(()=>qaUnificadoChamadas.length);await p.evaluate(()=>{window.qaUnificadoFalhaPendente=false;});await uni.getByRole('button',{name:'Classificar somente pendentes (1)',exact:true}).click();await uni.getByRole('button',{name:'Aprovar público A/B/C',exact:true}).waitFor();const retomada=await p.evaluate(n=>qaUnificadoChamadas.slice(n),antesPend);assert.ok(retomada.length>=1&&retomada.every(x=>x.acao==='classificar_lote'&&x.ids.length===1&&x.ids[0]==='7'));await p.evaluate(()=>document.getElementById('qa-unificado').remove());console.log('PASS: fluxo unificado integral, recuperação seletiva, uma aprovação final, Excel e CSV LH, responsividade.');
console.log('PASS: filtros, coleta, prévia CSV, classes A/B/C, cinco exemplos, aprovação, escala, auditoria, planilha final, retorno, resposta e recuperação entre gestores; serviços externos simulados.');

// Ciclo editorial isolado: Chromium, armazenamento e provedor simulados.
await p.evaluate(async()=>{
 const {montarPosts}=await import('/src/estrategia-posts-view.mjs');const {POST_IDS}=await import('/src/estrategia-core.mjs');
 const rows=[],blobs=new Map();window.qaEditorialRows=rows;window.qaEditorialCalls=[];
 const briefing={id:'ed-b',revisao:7,conteudo:{campanha_id:'C01',campanha:{regras_comunicacao:'Padrão: 2.500 caracteres, cinco hashtags, 1600x2000.',posts:POST_IDS.map((id,i)=>({id,tema:'Tema '+i,objetivo:'Objetivo '+i,orientacao:'Ensinar',cta:'Refletir'}))}}};
 const nuvem={estrategiaDados:async(op,p)=>{if(op==='listar')return rows.slice().reverse().slice(p.offset||0,(p.offset||0)+(p.limit||100));const r={id:'ed-'+(rows.length+1),criado_em:new Date().toISOString(),...structuredClone(p.dados)};rows.push(r);return [r];},estrategiaArquivo:async(path,file)=>{if(file){blobs.set(path,file);return {ok:true}}if(!blobs.has(path))throw Error('Arquivo ausente');return blobs.get(path);}};
 const ia=async q=>{if(q.acao==='mercado'){qaEditorialCalls.push({op:'historias',termos:q.termos});return {revisao:7,conteudo:{modo_pesquisa:'historias',termos:q.termos,noticias:Array.from({length:5},(_,i)=>({titulo:i?'História de QA '+(i+1):'História de QA',url:'https://example.org/historia'+(i?'-'+i:''),publicacao:'2020-01-01',evento:'2018',resumo:'Capacidade de projeto, não resultado realizado.',oportunidade:'Ponte empresarial de QA',acao:'Contraste visual de QA',notas:{curiosidade:8,relevancia:8,evidencia:8,compartilhamento:8,ponte:8,reframe:8,conversao:8}}))}};}qaEditorialCalls.push({op:q.editorial_operacao,post:q.post_id,amostra:q.amostra_id});const ref={editorial_v:1,briefing_id:q.briefing_id,campanha_id:q.campanha,plano_id:q.plano_id,post_id:q.post_id};let dados;
 if(q.editorial_operacao==='gerar'){const suffix='\n\n#custos #industria #gestao #margem #dados',inicio=q.post_id+' · ';dados={editorial_tipo:'post',titulo:'Texto '+q.post_id,texto:inicio+'A'.repeat(2500-[...inicio].length-[...suffix].length)+suffix,visual:'Foto industrial realista'};}
 else if(q.editorial_operacao==='auditar')dados={editorial_tipo:'auditoria',post_registro_id:q.post_registro_id,apto:true,problemas:[],justificativa:'Revisão de fixture'};
 else dados={editorial_tipo:'analise',titulo:'Resultados',texto:'Recomendação sintética de QA'};
 return {revisao:7,conteudo:{...ref,...dados}};};
 window.qaPostMount=async etapa=>{document.getElementById('qa-editorial')?.remove();const raiz=document.createElement('section');raiz.id='qa-editorial';document.getElementById('iad-estrategia-root').append(raiz);await montarPosts({root:raiz,usuario:{tenantId:'ed-t',id:'ed-g'},briefing,oficial:{conteudo:{}},etapa,nuvem,ia,valido:()=>true,navegar:window.qaPostMount,iaDisponivel:true,provedor:'anthropic',radar:()=>{}});};
 await qaPostMount('planejar');
});
const ed=p.locator('#qa-editorial'),edGo=etapa=>p.evaluate(x=>qaPostMount(x),etapa);
await ed.getByLabel('Caracteres exatos',{exact:true}).waitFor();assert.equal(await ed.getByLabel('Caracteres exatos',{exact:true}).inputValue(),'2500');
await ed.getByRole('button',{name:'Salvar planejamento',exact:true}).click();await ed.getByText('Planejamento salvo. Confira as fontes antes da aprovação.',{exact:true}).waitFor();
await edGo('pesquisar');const fontes=ed.getByLabel('Fontes conferidas (URL, data, evidência e contexto)',{exact:true});await fontes.fill('Fonte sintética conferida para QA');
await ed.getByText('Descobrir histórias e reutilizar fontes',{exact:true}).click();
await ed.getByRole('button',{name:'Descobrir histórias extraordinárias',exact:true}).click();
await ed.getByText('História de QA',{exact:true}).click();await ed.getByText('História de QA',{exact:true}).locator('..').getByRole('button',{name:'Incluir fonte conferida',exact:true}).click();
assert.match(await fontes.inputValue(),/Fonte sintética conferida para QA/);assert.match(await fontes.inputValue(),/Capacidade de projeto, não resultado realizado/);assert.match(await fontes.inputValue(),/https:\/\/example.org\/historia/);
await ed.getByRole('button',{name:'Consultar histórias já pesquisadas',exact:true}).click();await ed.getByText('História de QA',{exact:true}).waitFor();assert.equal(await p.evaluate(()=>qaEditorialCalls.filter(x=>x.op==='historias').length),1);
for(let i=0;i<5;i++){const titulo=i?'História de QA '+(i+1):'História de QA',box=ed.getByText(titulo,{exact:true}).locator('..');if(!await box.evaluate(el=>el.open))await box.locator('summary').click();await box.getByLabel('Post para vincular '+titulo,{exact:true}).selectOption('POST-0'+(i+1));await box.getByRole('button',{name:'Vincular história ao post',exact:true}).click();}
await ed.getByText('Pautas fundamentadas · 5/5',{exact:true}).waitFor();
await ed.getByRole('button',{name:'Aprovar planejamento editorial',exact:true}).click();await ed.getByText('Planejamento aprovado. Gere o primeiro post.',{exact:true}).waitFor();assert.equal(await p.evaluate(()=>qaEditorialRows.filter(x=>x.conteudo.editorial_tipo==='plano'&&x.estado==='aprovado').at(-1).conteudo.plano.pautas.length),5);
await edGo('escala');await ed.getByText('Aprove a amostra antes de gerar os demais.',{exact:true}).waitFor();assert.equal(await p.evaluate(()=>qaEditorialCalls.filter(x=>x.op!=='historias').length),0);
await edGo('criar');await ed.getByRole('button',{name:'Gerar primeiro post',exact:true}).click();await ed.getByLabel('Texto POST-01',{exact:true}).waitFor();await ed.locator('[data-editorial-valido=true]').waitFor();
await edGo('revisar');assert.equal(await ed.getByRole('button',{name:'Aprovar POST-01',exact:true}).isEnabled(),false);
const textoOriginal=await ed.getByLabel('Texto POST-01',{exact:true}).inputValue();await ed.getByLabel('Texto POST-01',{exact:true}).fill(textoOriginal+' ');assert.equal(await ed.getByRole('button',{name:'Auditar POST-01',exact:true}).isEnabled(),false);await ed.getByLabel('Texto POST-01',{exact:true}).fill(textoOriginal);await ed.getByRole('button',{name:'Auditar POST-01',exact:true}).click();await ed.getByText('Auditoria IA: apta à conferência humana',{exact:true}).waitFor();await ed.getByRole('button',{name:'Aprovar POST-01',exact:true}).click();await ed.getByText('POST-01 aprovado.',{exact:true}).waitFor();
await edGo('escala');await ed.getByRole('button',{name:'Gerar os demais posts',exact:true}).click();await ed.getByText('Rascunhos registrados. Audite e aprove cada texto.',{exact:true}).waitFor();assert.equal(await p.evaluate(()=>qaEditorialCalls.filter(x=>x.op==='gerar').length),5);assert.ok(await p.evaluate(()=>qaEditorialCalls.filter(x=>x.op==='gerar'&&x.post!=='POST-01').every(x=>!!x.amostra)));
for(const id of ['POST-02','POST-03','POST-04','POST-05']){await ed.getByRole('button',{name:'Auditar '+id,exact:true}).click();await ed.getByRole('button',{name:'Aprovar '+id,exact:true}).click();await ed.getByText(id+' aprovado.',{exact:true}).waitFor();}
await ed.getByText('5 de cinco textos aprovados.',{exact:true}).waitFor();
await edGo('imagens');const png=await p.evaluate(()=>{const c=document.createElement('canvas');c.width=800;c.height=1000;c.getContext('2d').fillRect(0,0,800,1000);return c.toDataURL('image/png').split(',')[1]});await ed.getByLabel('Anexar imagem POST-01',{exact:true}).setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});await ed.getByRole('button',{name:'Salvar imagem POST-01',exact:true}).click();await ed.getByText('Imagem salva no tamanho final. Abra a prévia e aprove a composição.',{exact:true}).waitFor();assert.equal(await ed.getByRole('button',{name:'Aprovar imagem POST-01',exact:true}).isEnabled(),false);await ed.getByRole('button',{name:'Visualizar imagem POST-01',exact:true}).click();await ed.getByRole('img',{name:'Prévia do POST-01',exact:true}).waitFor();await ed.getByRole('button',{name:'Aprovar imagem POST-01',exact:true}).click();await ed.getByText('Imagem aprovada.',{exact:true}).waitFor();
await edGo('publicar');assert.equal(await ed.getByRole('button',{name:'Baixar texto POST-02',exact:true}).isEnabled(),false);const dia=new Date().toISOString().slice(0,10);await ed.getByLabel('Data planejada POST-01',{exact:true}).fill(dia);await ed.getByLabel('Data publicada POST-01',{exact:true}).fill(dia);await ed.getByLabel('URL publicada POST-01',{exact:true}).fill('https://www.linkedin.com/posts/qa');await ed.getByRole('button',{name:'Registrar calendário POST-01',exact:true}).click();await ed.getByText('Calendário salvo. Nada foi publicado pelo IaD.',{exact:true}).waitFor();const edDownload=p.waitForEvent('download');await ed.getByRole('button',{name:'Baixar texto POST-01',exact:true}).click();assert.equal(await readFile(await (await edDownload).path(),'utf8'),textoOriginal);
await edGo('medir');await ed.getByLabel('Data da coleta POST-01',{exact:true}).fill(dia);await ed.getByLabel('Impressões POST-01',{exact:true}).fill('0');await ed.getByRole('button',{name:'Salvar resultados POST-01',exact:true}).click();await ed.getByText('Indicadores registrados.',{exact:true}).waitFor();assert.equal(await p.evaluate(()=>qaEditorialRows.find(x=>x.conteudo.editorial_tipo==='metrica').conteudo.metricas.alcance),null);await ed.getByRole('button',{name:'Analisar resultados com IA',exact:true}).click();await ed.getByText('Recomendação sintética de QA',{exact:true}).waitFor();
console.log('PASS: produção editorial com 5 posts, amostra obrigatória, contagem, auditoria, imagem 1600x2000, calendário, download e indicadores; IA e Storage simulados.');

// Incidente Irrah: pausa após chamada iniciada, checkpoint sem releitura global,
// falha de persistência não gera nova IA, tentativa de salvar reaproveita resultado.
await p.evaluate(async()=>{window.byok=true;window.qaPausarNaIA=true;window.qaFalharSalvar=false;window.qaLiberarIA=null;await window.remount();});
await p.getByRole('button',{name:'Atas e conhecimento',exact:true}).click();
await p.getByText('Inserir texto',{exact:true}).click();
await p.locator('label').filter({hasText:/^Título$/}).locator('input').fill('QA pausa checkpoint');
await p.locator('label').filter({hasText:/^Texto da ata$/}).locator('textarea').fill(Array.from({length:120},(_,i)=>'Mercado B2B '+i+': processos industriais, validar oferta e perfil do comprador.').join('\n'));
await p.getByRole('button',{name:'Registrar documento'}).click();
await p.getByRole('button',{name:'Analisar selecionados com IA (1)',exact:true}).click();
await p.waitForFunction(()=>typeof window.qaLiberarIA==='function');
const pauseBase=await p.evaluate(()=>({extracoes:window.qaExtracoes,leituras:window.qaLeiturasRevisao}));
await p.getByRole('button',{name:'Pausar após o trecho atual',exact:true}).click();
await p.evaluate(()=>{window.qaPausarNaIA=false;window.qaLiberarIA();});
await p.getByRole('button',{name:'Conferir resultados',exact:true}).click();
assert.equal(await p.evaluate(()=>window.qaExtracoes),pauseBase.extracoes);
assert.equal(await p.evaluate(()=>window.qaLeiturasRevisao),pauseBase.leituras);
const pausado=await p.evaluate(()=>{const d=db.documentos.find(x=>x.titulo==='QA pausa checkpoint'),r=db.revisoes.at(-1).conteudo.processamento.documentos[d.id];return {fim:r.fim,total:r.total,completo:r.completo};});
assert.ok(pausado.fim>0&&pausado.fim<pausado.total&&!pausado.completo);
await p.evaluate(()=>{window.qaFalharSalvar=true;});
await p.getByRole('button',{name:'Analisar selecionados com IA (1)',exact:true}).click();
await p.getByRole('button',{name:'Conferir resultados',exact:true}).click();
assert.equal(await p.evaluate(()=>window.qaExtracoes),pauseBase.extracoes+1);
await p.getByRole('button',{name:'Tentar salvar',exact:true}).waitFor();
const iaAntesSalvar=await p.evaluate(()=>window.iaChamadas);
await p.evaluate(()=>{window.qaFalharSalvar=false;});
await p.evaluate(()=>{window.qaTimeoutAposCommit=true;window.qaAntesReconciliar={ia:iaChamadas,n:db.revisoes.length};});
await p.getByRole('button',{name:'Tentar salvar',exact:true}).click();
await p.getByText('Alterações salvas',{exact:true}).first().waitFor();
assert.equal(await p.evaluate(()=>window.iaChamadas),iaAntesSalvar);
assert.ok(await p.evaluate(()=>{const d=db.documentos.find(x=>x.titulo==='QA pausa checkpoint');return db.revisoes.at(-1).conteudo.processamento.documentos[d.id].fim;})>pausado.fim);
assert.ok(await p.evaluate(()=>!window.qaTimeoutAposCommit&&iaChamadas===qaAntesReconciliar.ia&&db.revisoes.length===qaAntesReconciliar.n+1),'timeout após commit deve reconciliar uma única revisão sem chamar IA');
console.log('PASS: pausa preserva checkpoint, recibo leve e timeout após commit reconciliado sem IA adicional.');
// Portfólio: a biblioteca não é o plano. Limite testado em navegador.
await p.evaluate(()=>{
 const last=db.revisoes.at(-1),conteudo=structuredClone(last.conteudo);
 conteudo.conhecimento['qa-portfolio']={titulo:'Manual de campanhas QA',validado:false,itens:Array.from({length:8},(_,i)=>{const id='QA'+String(i+1).padStart(2,'0'),tema='Oportunidade QA '+(i+1);return {categoria:'campanha',campanha:id,tema,texto:id+' · '+tema,evidencias:[{documento:'qa-portfolio',trecho:id+' · '+tema}]};})};
 conteudo.teses=[...conteudo.teses,...Array.from({length:8},(_,i)=>({campanha:'QA'+String(i+1).padStart(2,'0'),titulo:'Oportunidade QA '+(i+1),segmento:'Mercado QA',estado:'P'}))];
 conteudo.portfolio={segmentos:[{nome:'Mercado QA',campanhas:Array.from({length:6},(_,i)=>({id:'QA'+String(i+1).padStart(2,'0'),justificativa:'Aderência documentada',resultado:'Investigar indicador'}))}]};
 db.revisoes.push({...last,revisao:last.revisao+1,estado:'rascunho',conteudo});
});
await p.evaluate(()=>window.remount());await p.getByRole('button',{name:'Visão estratégica',exact:true}).click();
await p.getByLabel('Consultar segmento',{exact:true}).selectOption('Mercado QA');
assert.equal(await p.locator('.es-port-tile').count(),6);
await p.getByText(/^Ver oportunidades de Mercado QA \(\d+\)$/).click();
const candidatoQA=p.locator('.es-port-library-row').filter({has:p.getByRole('heading',{name:'Oportunidade QA 7',exact:true})});
await candidatoQA.getByRole('button',{name:'Priorizar campanha',exact:true}).click();
const dlgQA=p.getByRole('dialog',{name:'Definir prioridade comercial'});
await dlgQA.getByLabel('Por que priorizar?',{exact:true}).fill('Investigar aderência à oferta.');
await dlgQA.getByLabel('Resultado comercial buscado',{exact:true}).fill('Medir oportunidade.');
await dlgQA.getByRole('button',{name:'Salvar prioridade',exact:true}).click();
await dlgQA.getByRole('alert').filter({hasText:'selecione de uma a seis campanhas'}).waitFor();
await dlgQA.getByRole('button',{name:'Cancelar',exact:true}).click();
assert.equal(await p.locator('.es-port-tile').count(),6);
await p.locator('.es-port-tile').first().getByRole('button',{name:'Retirar do plano',exact:true}).click();
await p.getByText('5 / 6 prioridades neste segmento',{exact:true}).waitFor();
assert.equal(await p.evaluate(()=>db.revisoes.at(-1).conteudo.conhecimento['qa-portfolio'].itens.length),8);
assert.equal(await p.evaluate(()=>db.revisoes.at(-1).conteudo.portfolio.segmentos[0].campanhas.length),5);
console.log('PASS: portfólio por segmento, seis prioridades, recusa da sétima e retirada sem apagar fontes.');
// Rascunho explícito e proteção contra consumo improdutivo, com provedor simulado.
await p.evaluate(()=>{const last=db.revisoes.at(-1),conteudo=structuredClone(last.conteudo),txt='Documento metodológico explícito para homologação.';conteudo.conhecimento['qa-mlv-tematico']={tipo:'mlv',titulo:'MLV QA',itens:['02','03','04','06'].map(id=>({tema:'Bloco '+id,categoria:'regra',tipo:'hipotese',texto:txt+' '+id,destinos:['mlv:'+id],evidencias:[{documento:'qa-mlv-tematico',trecho:txt}]})),trechos:[{inicio:0,fim:txt.length,unidades:[{inicio:0,fim:txt.length,estado:'extraida',justificativa:''}]}]};conteudo.processamento.documentos['qa-mlv-tematico']={fim:txt.length,total:txt.length,completo:true};for(const id of ['02','03','04','06'])conteudo.mlv[id]={texto:'',estado:'P',tipo:'hipotese',evidencias:[],pendencia:'',sintese:''};db.revisoes.push({...last,revisao:last.revisao+1,estado:'rascunho',conteudo});window.qaAntesBase=iaChamadas;});
await p.evaluate(()=>window.remount());await p.getByRole('button',{name:'Visão estratégica',exact:true}).click();
await p.getByRole('button',{name:'Montar rascunho documental sem IA',exact:true}).click();
await p.getByText(/4 blocos preparados a partir dos documentos temáticos/).first().waitFor();
assert.ok(await p.evaluate(()=>iaChamadas===qaAntesBase&&['02','03','04','06'].every(id=>db.revisoes.at(-1).conteudo.mlv[id].base_documental===true)));
await p.evaluate(()=>{window.qaRejeitarSintese=true;window.qaAntesProtecao=iaChamadas;});
await p.getByRole('button',{name:'Atualizar conteúdo estratégico',exact:true}).click();await p.getByRole('button',{name:'Conferir resultados',exact:true}).waitFor();
assert.equal(await p.evaluate(()=>iaChamadas-qaAntesProtecao),3);assert.match(await p.getByRole('dialog').innerText(),/3 rejeições consecutivas/);
await p.getByRole('button',{name:'Conferir resultados',exact:true}).click();await p.evaluate(()=>{window.qaRejeitarSintese=false;});
console.log('PASS: base documental sem IA, quatro blocos preparados, proteção interrompe após três rejeições.');
// Regressão do fluxo com 20 sínteses completas e ressalvas comerciais (sem IA real).
await p.evaluate(async()=>{const {normalizar,MLV,CHALLENGER}=await import('/src/estrategia-core.mjs');const last=db.revisoes.at(-1),doc='qa-rev-pendencias',txt='EDU01 — Matrículas. Educação: diagnóstico e conversão.';const ev=[{documento:doc,trecho:txt}];const conteudo=normalizar({conhecimento:{[doc]:{tipo:'misto',titulo:'Direcionamento QA',itens:[{categoria:'campanha',campanha:'EDU01',tema:'Matrículas',texto:txt,tipo:'hipotese',evidencias:ev}],trechos:[{inicio:0,fim:txt.length,unidades:[{inicio:0,fim:txt.length,estado:'extraida',justificativa:''}]}]}},processamento:{documentos:{[doc]:{fim:txt.length,total:txt.length,completo:true}}},portfolio:{segmentos:[{nome:'Educação',campanhas:[{id:'EDU01',justificativa:'Mercado inicial',resultado:'Medir conversão',personas:'Diretor Comercial e CEO.'}]}]}});for(const [grupo,blocos] of [['mlv',MLV],['challenger',CHALLENGER]])for(const [id] of blocos)conteudo[grupo][id]={texto:'Estratégia fundamentada para o bloco '+grupo+':'+id,tipo:'hipotese',estado:'P',sintese:'acr2:qa',pendencia:'Validar indicador e hipótese com o cliente.',evidencias:ev};db.revisoes.push({...last,revisao:last.revisao+1,estado:'rascunho',conteudo});window.qaAntesAprovacao=iaChamadas;window.byok=true;});
await p.evaluate(()=>window.remount());await p.getByRole('button',{name:'Visão estratégica',exact:true}).click();
await p.getByRole('button',{name:'Aprovar estratégia',exact:true}).click();const aprovacao=p.getByRole('dialog',{name:'Revisar e aprovar estratégia'});
assert.equal(await aprovacao.getByRole('checkbox').count(),21);assert.equal(await aprovacao.getByText('Pendência preservada: Validar indicador e hipótese com o cliente.',{exact:true}).count(),20);
await aprovacao.getByRole('button',{name:'Selecionar todos os conteúdos elegíveis'}).click();await aprovacao.getByRole('button',{name:'Confirmar aprovação'}).click();
await p.getByText('Versão oficial aprovada e gravada.').waitFor();
assert.ok(await p.evaluate(()=>{const r=db.revisoes.at(-1);return r.estado==='aprovado'&&[...Object.values(r.conteudo.mlv),...Object.values(r.conteudo.challenger)].every(b=>b.estado==='A'&&b.pendencia==='Validar indicador e hipótese com o cliente.')&&r.conteudo.conhecimento['qa-rev-pendencias'].validado&&iaChamadas===qaAntesAprovacao;}));
await p.getByRole('button',{name:'Central de criação',exact:true}).click();await p.getByRole('button',{name:'01 · Filtros de Leads e Empresas',exact:true}).click();await p.getByRole('heading',{name:'Perfil de empresa e lead buscado',exact:true}).waitFor();assert.equal(await p.getByRole('textbox',{name:'Palavras-chave de empresas',exact:true}).inputValue(),'"Educação"');assert.equal(await p.getByRole('textbox',{name:'Cargo atual',exact:true}).inputValue(),'"Diretor Comercial" OR "CEO"');assert.ok(await p.getByRole('button',{name:'Copiar filtro de empresas',exact:true}).isEnabled());assert.ok(await p.getByRole('button',{name:'Copiar filtro de cargos',exact:true}).isEnabled());await p.getByText('Conferir critérios e fontes da pesquisa',{exact:true}).click();await p.getByText('Estratégia fundamentada para o bloco mlv:01',{exact:true}).waitFor();await p.getByText('Estratégia fundamentada para o bloco mlv:11',{exact:true}).waitFor();assert.equal(await p.getByText('Estratégia fundamentada para o bloco challenger:01',{exact:true}).count(),0);assert.equal(await p.getByRole('button',{name:'Gerar campanha — preparar plano',exact:true}).count(),0);assert.equal(await p.evaluate(()=>iaChamadas),await p.evaluate(()=>qaAntesAprovacao));await p.getByRole('button',{name:'02 · Preparação da Planilha de Leads',exact:true}).click();await p.getByRole('button',{name:'Gerar campanha — preparar plano',exact:true}).first().waitFor();assert.ok(await p.getByRole('button',{name:'Gerar campanha — preparar plano',exact:true}).first().isEnabled());
console.log('PASS: 20 blocos com ressalvas aprovados pelo gestor, campanha elegível para criação, zero chamadas extras de IA.');
await p.getByRole('button',{name:'MLV Canvas',exact:true}).click();
assert.ok(await p.getByRole('button',{name:'Atualizar conteúdo estratégico',exact:true}).isDisabled());
const mercadoQA=p.locator('summary').filter({hasText:'01 · Segmentos de clientes'}).first();
assert.match(await mercadoQA.getAttribute('data-ajuda'),/Quem são as empresas/);
assert.match(await mercadoQA.innerText(),/Aprovado/);
await mercadoQA.click();assert.ok(await p.getByText('O que falta confirmar',{exact:true}).first().isVisible());
assert.equal(await p.evaluate(()=>iaChamadas-qaAntesAprovacao),0);
console.log('PASS: botão inativo sem atualização necessária, ajuda contextual e ressalvas separadas do status.');
// Uma pesquisa, seis propostas e nenhuma geração de material; reuso da pesquisa.
await p.getByRole('button',{name:'Visão estratégica',exact:true}).click();
await p.getByLabel('Consultar segmento',{exact:true}).selectOption('Educação');
const antesSeis=await p.evaluate(()=>({acoes:db.acoes.length,ia:iaChamadas,conhecimento:JSON.stringify(db.revisoes.at(-1).conteudo.conhecimento),oficial:db.revisoes.filter(r=>r.estado==='aprovado').at(-1).revisao}));
await p.getByRole('button',{name:'Propor seis campanhas com IA',exact:true}).click();
await p.getByRole('dialog',{name:'Acompanhamento da criação'}).getByText('100% · 4 de 4 etapas concluídas',{exact:true}).waitFor();await p.getByRole('button',{name:'Conferir resultado',exact:true}).click();
await p.getByText('6 / 6 prioridades neste segmento',{exact:true}).waitFor();assert.equal(await p.locator('.es-port-tile').count(),6);assert.equal(await p.getByText('Valor agregado',{exact:true}).count(),6);
assert.ok(await p.getByText('Pesquisa de mercado · 1 fontes públicas',{exact:true}).isVisible());
assert.deepEqual(await p.evaluate(()=>({acoes:db.acoes.length,ia:iaChamadas,conhecimento:JSON.stringify(db.revisoes.at(-1).conteudo.conhecimento),oficial:db.revisoes.filter(r=>r.estado==='aprovado').at(-1).revisao})),{...antesSeis,ia:antesSeis.ia+2});
await p.getByRole('button',{name:'Propor seis campanhas com IA',exact:true}).click();
await p.getByRole('dialog',{name:'Acompanhamento da criação'}).getByText('100% · 4 de 4 etapas concluídas',{exact:true}).waitFor();await p.getByRole('button',{name:'Conferir resultado',exact:true}).click();
assert.equal(await p.evaluate(()=>qaPesquisas),1);assert.equal(await p.evaluate(()=>iaChamadas),antesSeis.ia+3);
await p.getByRole('button',{name:'Aprovar estratégia',exact:true}).click();const aprovSeis=p.getByRole('dialog',{name:'Revisar e aprovar estratégia'});await aprovSeis.getByRole('button',{name:'Selecionar todos os conteúdos elegíveis'}).click();await aprovSeis.getByRole('button',{name:'Confirmar aprovação'}).click();await p.getByText('Versão oficial aprovada e gravada.').waitFor();
await p.getByRole('button',{name:'Central de criação',exact:true}).click();assert.equal(await p.getByLabel('Consultar campanha',{exact:true}).locator('option').filter({hasText:/disponível/}).count(),6);assert.equal(await p.evaluate(()=>db.acoes.length),antesSeis.acoes);
await p.getByRole('button',{name:'01 · Filtros de Leads e Empresas',exact:true}).click();assert.equal(await p.getByLabel('Segmento da campanha',{exact:true}).inputValue(),'Educação');
const antesProsp=await p.evaluate(()=>({ia:iaChamadas,acoes:db.acoes.length,revisao:JSON.stringify(db.revisoes.at(-1))}));await p.getByRole('button',{name:'Pesquisar empresas e preparar filtros',exact:true}).click();
await p.getByRole('dialog',{name:'Acompanhamento da criação'}).getByText('100% · 4 de 4 etapas concluídas',{exact:true}).waitFor();await p.getByRole('button',{name:'Conferir resultado',exact:true}).click();
await p.getByRole('link',{name:'Rede QA',exact:true}).waitFor();await p.getByText('Case de referência QA',{exact:true}).waitFor();assert.equal(await p.getByRole('textbox',{name:'Palavras-chave de empresas',exact:true}).inputValue(),'"rede de ensino"');assert.ok(await p.getByRole('button',{name:'Copiar cargos A',exact:true}).isEnabled());assert.equal(await p.getByRole('button',{name:'Pesquisar empresas e preparar filtros',exact:true}).count(),0);
assert.deepEqual(await p.evaluate(()=>({ia:iaChamadas,acoes:db.acoes.length,revisao:JSON.stringify(db.revisoes.at(-1))})),{...antesProsp,ia:antesProsp.ia+2,acoes:antesProsp.acoes+2});
console.log('PASS: segmento oficial, pesquisa de empresas, case, personas e filtros persistidos sem nova revisão estratégica.');
console.log('PASS: pesquisa pública simulada, seis propostas com valor, cache, aprovação e escolha na Central sem gerar materiais.');
 // Regressão do incidente real: importar antes da aprovação, reabrir a Central,
 // aprovar outro ID de briefing e processar o MESMO CSV sem nova seleção.
 const campanhaContinuidade=await p.getByLabel('Consultar campanha',{exact:true}).inputValue();
 await p.getByRole('button',{name:'02 · Preparação da Planilha de Leads',exact:true}).click();
 await p.getByRole('button',{name:'Baixar e importar a base CSV',exact:true}).click();
 let painelReal=p.locator('.es-lote-panel');
 await painelReal.getByLabel('Importar CSV de leads').setInputFiles({name:'continuidade.csv',mimeType:'text/csv',buffer:Buffer.from(inputCsv)});
 await painelReal.getByText('continuidade.csv · 6 linhas · 6 perfis válidos · 0 duplicados · 0 inválidos',{exact:true}).waitFor();
 await painelReal.getByRole('button',{name:'Aprovar base importada',exact:true}).click();
 await painelReal.getByText('Base importada conferida pelo gestor.',{exact:true}).waitFor();
 await p.evaluate(async id=>{
  const {MSG_IDS,POST_IDS,validarCampanha}=await import('/src/estrategia-core.mjs');
  const item=id=>({id,tema:'Abordagem '+id,objetivo:'Avaliar processo '+id,orientacao:'Investigar o fluxo associado a '+id,cta:'Perguntar pelo indicador'});
  const campanha={titulo:'Campanha de continuidade',objetivo:'Investigar conversão de matrículas',oferta:'Diagnóstico especializado',prioridade:'Alta',icp:'Rede de ensino',exclusoes:'Clientes atuais',personas:{A:'Gestor comercial',B:'Coordenador comercial',C:'Analista comercial'},pesquisas:[{codigo:'P01',campo:'Cargo',expressao:'"Gestor"',filtros:'Educação'}],tese:Array.from({length:9},(_,i)=>'Etapa de diagnóstico '+(i+1)),coreografia:Array.from({length:6},(_,i)=>'Movimento consultivo '+(i+1)),mapa:'Decisor',cna:'Medir',mensagens:MSG_IDS.map(item),posts:POST_IDS.map(item),cadencia:'Parar na resposta',indicadores:'Reuniões',pendencias:[]};
  if(!validarCampanha(campanha))throw Error('Fixture continuidade inválida');
  db.acoes.push({id:'qa-continuidade-draft',tipo:'campanha',estado:'rascunho',revisao:db.revisoes.filter(r=>r.estado==='aprovado').at(-1).revisao,conteudo:{titulo:campanha.titulo,campanha_id:id,campanha},criado_em:new Date().toISOString(),criado_por:'g'});
  await window.remount();
 },campanhaContinuidade);
 await p.getByRole('button',{name:'Central de criação',exact:true}).click();
 await p.getByLabel('Segmento da campanha',{exact:true}).selectOption('Educação');
 await p.getByLabel('Consultar campanha',{exact:true}).selectOption(campanhaContinuidade);
 await p.getByRole('button',{name:'02 · Preparação da Planilha de Leads',exact:true}).click();
 await p.getByRole('button',{name:'Baixar e importar a base CSV',exact:true}).click();
 await painelReal.getByText('continuidade.csv · 6 linhas · 6 perfis válidos · 0 duplicados · 0 inválidos',{exact:true}).waitFor();
 await p.getByRole('button',{name:'Revisar e aprovar campanha',exact:true}).click();
 await p.getByRole('button',{name:'Aprovar material editado',exact:true}).click();
 await p.getByText('Material aprovado. Não foi disparado.',{exact:true}).waitFor();
 await painelReal.locator('[data-central-acao]').waitFor();assert.equal(await p.locator('.es-fases-linkedin').count(),0);await p.getByText('Pesquisa de leads, resultados e ferramentas avançadas',{exact:true}).click();await p.getByRole('button',{name:'Abrir roteiro avançado',exact:true}).click();await p.getByRole('button',{name:'02 · Preparação da Planilha de Leads',exact:true}).click();await p.getByRole('button',{name:'Baixar e importar a base CSV',exact:true}).click();
 await painelReal.getByText('continuidade.csv · 6 linhas · 6 perfis válidos · 0 duplicados · 0 inválidos',{exact:true}).waitFor();
 await painelReal.getByText('Base importada conferida pelo gestor.',{exact:true}).waitFor();
 assert.equal(await painelReal.getByLabel('Importar CSV de leads').count(),0);
 await painelReal.getByRole('button',{name:'Ir para classificação A/B/C',exact:true}).click();
 await p.evaluate(()=>{window.qaFalharLoteUmaVez=true;});await painelReal.getByRole('button',{name:'Classificar leads A–F',exact:true}).click();await painelReal.getByText('Falha de classificação simulada para retomada',{exact:true}).waitFor();await painelReal.getByText('continuidade.csv · 6 linhas · 6 perfis válidos · 0 duplicados · 0 inválidos',{exact:true}).waitFor();
 await painelReal.getByRole('button',{name:'Classificar leads A–F',exact:true}).click();
 await painelReal.getByRole('heading',{name:'Classe A · 6',exact:true}).waitFor();
 const afReal=p.waitForEvent('download');await painelReal.getByRole('button',{name:'Baixar base completa A–F',exact:true}).click();const afTexto=await readFile(await (await afReal).path(),'utf8');assert.match(afTexto,/IAD_FIT_CONTA/);assert.match(afTexto,/IAD_PROXIMA_ACAO/);assert.equal(afTexto.trim().split('\r\n').length,7);
 await painelReal.getByRole('button',{name:'Aprovar base A/B/C',exact:true}).click();
 await painelReal.getByText('Base elegível aprovada pelo gestor.',{exact:true}).waitFor();
 const abcReal=p.waitForEvent('download');await painelReal.getByRole('button',{name:'Baixar base A/B/C',exact:true}).click();const abcTexto=await readFile(await (await abcReal).path(),'utf8');assert.match(abcTexto,/IAD_CLASSE/);assert.match(abcTexto,/Empresa QA 0/);
 await p.getByRole('button',{name:'03 · Geração de Conteúdo',exact:true}).click();
 await painelReal.getByRole('button',{name:'Gerar 5 exemplos',exact:true}).click();
 await painelReal.getByText('5 de 5 exemplos gerados. Revise os textos e aprove a amostra.',{exact:true}).waitFor();
 assert.equal(await painelReal.getByRole('button',{name:'Confirmar LIKE sem interação',exact:true}).count(),0);
 await painelReal.getByRole('button',{name:'Aprovar amostra',exact:true}).click();
 await painelReal.getByText('Amostra aprovada — geração em massa liberada.',{exact:true}).waitFor();
 await painelReal.getByRole('button',{name:'Gerar mensagens pendentes',exact:true}).click();
 await painelReal.getByText('1 sequências concluídas. Acesse a conferência de qualidade.',{exact:true}).waitFor();
 await p.getByRole('button',{name:'Auditar e aprovar mensagens',exact:true}).click();
 await painelReal.getByRole('button',{name:'Auditar mensagens pendentes',exact:true}).click();
 await painelReal.getByText('6 de 6 registros gravados; resultados anteriores preservados.',{exact:true}).waitFor();
 const globalReal=painelReal.getByText(/^Auditoria global ·/);if(!await globalReal.locator('..').evaluate(el=>el.open))await globalReal.click();
 const motivoReal=painelReal.getByLabel('Justificativa de repetição');if(await motivoReal.count()){await motivoReal.fill('Textos sintéticos de homologação');await painelReal.getByRole('button',{name:'Registrar revisão global',exact:true}).click();await painelReal.getByText('Revisão global registrada.',{exact:true}).first().waitFor();}
 assert.equal(await painelReal.getByRole('button',{name:'Aprovar mensagens aptas',exact:true}).count(),0);
 await liberarQA(painelReal);
 await painelReal.getByRole('button',{name:'Aprovar mensagens aptas',exact:true}).click();
 await painelReal.getByText('Materiais aptos aprovados para exportação.',{exact:true}).waitFor();
 await p.getByRole('button',{name:'Preparar planilha de produção',exact:true}).click();
 await painelReal.getByRole('button',{name:'Aprovar planilha final',exact:true}).click();
 await painelReal.getByText('Planilha final conferida e aprovada.',{exact:true}).waitFor();
 const finalReal=p.waitForEvent('download');await painelReal.getByRole('button',{name:'Baixar planilha final',exact:true}).click();const csvReal=await readFile(await (await finalReal).path(),'utf8');assert.match(csvReal,/Mensagem específica Ana MSG-05/);assert.match(csvReal,/"M1","M2","M3","M4","M5"/);
 await painelReal.getByText('Exportação registrada com SHA-256 e perfis aprovados.',{exact:true}).waitFor();
 const lhReal=p.waitForEvent('download');await painelReal.getByRole('button',{name:'Baixar campos personalizados LH',exact:true}).click();assert.match(await readFile(await (await lhReal).path(),'utf8'),/cs_m5/);
 assert.ok(await p.evaluate(()=>qaIntegracaoLote.every(x=>x.briefing!=='qa-continuidade-draft')));

 // A mesma ficha persistida alimenta os seis canais individuais adicionais; posts usam pauta pública.
 assert.ok(await p.evaluate(()=>qaIntegracaoLote.filter(x=>x.acao==='mensagens_lote'&&x.briefing!=='qa-continuidade-draft').some(x=>x.fichas.some(f=>f?.escopo?.tenant_id==='t'))));
 const consumoLocal=await p.evaluate(async()=>{const {openLinkedInQueue,metaOf}=await import('/src/linkedin-queue-db.mjs');const db=await openLinkedInQueue();try{return (await metaOf(db,{userId:'g',tenantId:'t',role:'gestor-estrategia-lote',ownerFilter:document.querySelector('[aria-label="Material da campanha"]').value})).consumoIA;}finally{db.close();}});
 assert.ok(consumoLocal.some(x=>x.provedor==='mock'&&x.entrada>0&&x.ausentes.cache_leitura>0));
 const briefingFicha=await p.getByLabel('Material da campanha',{exact:true}).inputValue();
 for(const [canal,etapa] of [['email','03 · Produzir e-mails'],['telefone','03 · Criar roteiro de telefonema'],['whatsapp','03 · Produzir mensagens'],['reuniao','02 · Preparar reunião consultiva'],['consulta','02 · Analisar evidências'],['multicanal','01 · Planejar jornada por persona']]){
  await p.getByLabel('Canal / material',{exact:true}).selectOption(canal);
  await p.getByRole('button',{name:etapa,exact:true}).click();
  await p.getByText('Personalizar com ficha de lead do lote',{exact:true}).click();
  await p.getByRole('button',{name:'Consultar fichas deste briefing',exact:true}).click();
  await p.getByText(/6 ficha\(s\) encontradas/).waitFor();
  const select=p.getByLabel('Ficha individual do material',{exact:true});await select.selectOption({index:1});
  await p.getByRole('button',{name:'Gerar material desta etapa',exact:true}).click();
  await p.getByRole('dialog',{name:'Acompanhamento da criação'}).getByRole('button',{name:'Conferir resultado',exact:true}).click();
  const ultimo=await p.evaluate(()=>qaFichasCanais.at(-1));assert.equal(ultimo.canal,canal);assert.equal(ultimo.ficha.escopo.briefing_id,briefingFicha);assert.equal(ultimo.ficha.decisao.classe,'A');
 }
 assert.equal(await p.evaluate(()=>qaFichasCanais.length),6);assert.equal(await p.evaluate(()=>new Set(qaFichasCanais.map(x=>x.ficha.profissional.perfil)).size),1);assert.equal(await p.evaluate(()=>db.acoes.filter(x=>x.conteudo?.ficha_ref&&x.conteudo?.consumo_ia?.length).length),6);
 console.log('PASS: mesma ficha individual isolada em seis canais adicionais, consumo persistido e LinkedIn com ficha; serviços simulados.');
 const matAntes=await p.evaluate(()=>db.acoes.findLast(x=>x.conteudo?.roteiro_canal==='multicanal'&&x.conteudo?.ficha_ref));
 const alvo=p.locator('section.es-card').filter({has:p.getByRole('heading',{name:'Material com ficha QA · Rascunho',exact:true})}).filter({has:p.getByRole('button',{name:'Auditar e corrigir material',exact:true})}).filter({has:p.getByText('Auditoria independente ainda não realizada.',{exact:true})}).last();
 await alvo.locator('textarea').fill('Abertura válida; garantia sem fonte; fechamento válido.');
 await alvo.getByRole('button',{name:'Auditar e corrigir material',exact:true}).click();
 await p.getByText('Auditoria: apto · 1 correções seletivas · 0 pendências.',{exact:true}).waitFor();
 const depois=await p.evaluate(id=>({original:db.acoes.find(x=>x.id===id),novo:db.acoes.find(x=>x.conteudo?.auditoria_origem_id===id),chamadas:qaAuditorias}),matAntes.id);
 assert.equal(depois.original.conteudo.texto,matAntes.conteudo.texto);assert.equal(depois.novo.conteudo.texto,'Abertura válida; hipótese a investigar; fechamento válido.');assert.equal(depois.novo.estado,'rascunho');assert.equal(depois.novo.anterior_id,null);assert.equal(depois.chamadas,1);
 console.log('PASS: auditoria seletiva persistida em nova versão, original preservado, sem aprovação automática (provedor simulado).');

 await p.getByLabel('Canal / material',{exact:true}).selectOption('linkedin');

 await p.getByRole('button',{name:'Log',exact:true}).click();
 await p.getByRole('dialog',{name:'Log da estratégia comercial'}).getByText(/Importação CSV confirmada/).waitFor();
 await p.getByRole('dialog',{name:'Log da estratégia comercial'}).getByText(/Lote recuperado/).waitFor();await p.getByRole('dialog',{name:'Log da estratégia comercial'}).getByText(/Falha de classificação simulada para retomada/).waitFor();
 await p.getByRole('dialog',{name:'Log da estratégia comercial'}).getByRole('button',{name:'Fechar',exact:true}).click();
 // Um novo briefing aprovado não pode selecionar silenciosamente uma base ambígua
 // nem apagar as mensagens e aprovações do briefing anterior.
 const originalBriefing=await p.getByLabel('Material da campanha',{exact:true}).inputValue();
 await p.evaluate(async id=>{const a=db.acoes.find(x=>x.id===id);db.acoes.push({...structuredClone(a),id:'qa-continuidade-novo',anterior_id:a.id,criado_em:new Date().toISOString()});await window.remount();},originalBriefing);
 await p.getByRole('button',{name:'Central de criação',exact:true}).click();
 await p.getByLabel('Segmento da campanha',{exact:true}).selectOption('Educação');
 await p.getByLabel('Consultar campanha',{exact:true}).selectOption(campanhaContinuidade);
 await p.getByLabel('Material da campanha',{exact:true}).selectOption('qa-continuidade-novo');
 if(await p.getByRole('button',{name:'Abrir roteiro avançado',exact:true,includeHidden:true}).count()){await p.getByText('Pesquisa de leads, resultados e ferramentas avançadas',{exact:true}).click();await p.getByRole('button',{name:'Abrir roteiro avançado',exact:true}).click();}
 await p.getByRole('button',{name:'02 · Preparação da Planilha de Leads',exact:true}).click();
 await p.getByRole('button',{name:'Baixar e importar a base CSV',exact:true}).click();
 await painelReal.getByRole('heading',{name:'Bases importadas anteriormente',exact:true}).waitFor();
 await painelReal.getByRole('button',{name:/Recuperar continuidade.csv.*briefing/}).click();
 await painelReal.getByText('continuidade.csv · 6 linhas · 6 perfis válidos · 0 duplicados · 0 inválidos',{exact:true}).waitFor();
 await painelReal.getByRole('button',{name:'Ir para classificação A/B/C',exact:true}).click();
 await painelReal.getByRole('heading',{name:'Classe A · 0',exact:true}).waitFor();
 await p.getByLabel('Material da campanha',{exact:true}).selectOption(originalBriefing);
 await painelReal.getByRole('heading',{name:'Classe A · 6',exact:true}).waitFor();
 await p.getByRole('button',{name:'03 · Geração de Conteúdo',exact:true}).click();
 await p.getByRole('button',{name:'Preparar planilha de produção',exact:true}).click();
 await painelReal.getByRole('heading',{name:'Prévia real dos primeiros 5 leads liberados',exact:true}).waitFor();
 assert.ok(await painelReal.getByRole('button',{name:'Baixar planilha final',exact:true}).isEnabled());
 console.log('PASS: múltiplas bases exigem seleção, novo briefing usa originais e histórico anterior permanece exportável.');
 console.log('PASS: Central oficial, importação antes da aprovação, novo briefing, recuperação, classificação, mensagens, três CSVs e Log; IA simulada.');

// Teste com FileSystemDirectoryHandle e IndexedDB reais no Chromium.
 // O seletor físico do Windows é substituído pelo diretório privado de teste (OPFS).
 await p.evaluate(async()=>{const root=await navigator.storage.getDirectory();window.qaPastaArquivos=await root.getDirectoryHandle('IaD-CRM-Dados',{create:true});window.showDirectoryPicker=async()=>window.qaPastaArquivos;});
 await p.getByText('Pasta de arquivos da empresa',{exact:true}).click();
 await p.getByRole('button',{name:'Autorizar pasta IaD-CRM-Dados',exact:true}).click();
 await p.getByText(/^Pasta autorizada: IaD-CRM-Dados/).waitFor();
 await painelReal.getByRole('button',{name:'Baixar planilha final',exact:true}).click();
 await p.getByText(/^Arquivo salvo: IaD-CRM-Dados/).waitFor();
 const arquivados=await p.evaluate(async()=>{const empresa=await qaPastaArquivos.getDirectoryHandle('TESTE');const segmento=await empresa.getDirectoryHandle('Educação');const out=[];for await(const [k,c] of segmento.entries()){if(c.kind!=='directory')continue;const etapas=[];for await(const [n,d] of c.entries()){if(d.kind!=='directory')continue;etapas.push(n);if(n==='05 - Mensagens completas'){for await(const [nome,f] of d.entries())if(f.kind==='file')out.push({nome,texto:await (await f.getFile()).text()});}}if(out.length)out[0].etapas=etapas.sort();}return out;});
 assert.equal(arquivados.length,1);assert.equal(arquivados[0].texto,csvReal.replace(/^\ufeff/,''));assert.equal(arquivados[0].etapas.length,8);
 // A mesma campanha pode ser exportada novamente sem sobrescrever a versão anterior.
 await painelReal.getByRole('button',{name:'Baixar planilha final',exact:true}).click();
 await p.waitForFunction(async()=>{const e=await qaPastaArquivos.getDirectoryHandle('TESTE'),s=await e.getDirectoryHandle('Educação');for await(const [,c] of s.entries()){if(c.kind!=='directory')continue;const d=await c.getDirectoryHandle('05 - Mensagens completas');let n=0;for await(const [,f] of d.entries())if(f.kind==='file')n++;if(n===2)return true;}return false;});
 // Verifica o retorno para download convencional ao revogar o vínculo local.
 await p.getByRole('button',{name:'Desvincular pasta',exact:true}).click();
 await p.getByText(/^Pasta desvinculada deste gestor e empresa/).waitFor();
 const fallback=p.waitForEvent('download');await painelReal.getByRole('button',{name:'Baixar planilha final',exact:true}).click();assert.match(await readFile(await (await fallback).path(),'utf8'),/Mensagem específica Ana MSG-05/);
 assert.equal(await p.evaluate(async()=>{const e=await qaPastaArquivos.getDirectoryHandle('TESTE'),s=await e.getDirectoryHandle('Educação');let n=0;for await(const [,c] of s.entries()){if(c.kind!=='directory')continue;const d=await c.getDirectoryHandle('05 - Mensagens completas');for await(const [,f] of d.entries())if(f.kind==='file')n++;}return n;}),2);
 console.log('PASS: diretório autorizado, FileSystem e IndexedDB reais no Chromium (seletor OPFS simulado), oito pastas, exportação íntegra, versões e fallback.');
assert.deepEqual(errors,[]);
console.log('PASS: sem BYOK, zero chamadas de IA; atas, indicadores e rascunhos disponíveis.');
console.log('PASS: Chromium real, serviços simulados; ata, MLV, aprovação, criação, proteção XSS.');
}finally{await b?.close();if(dir)await rm(dir,{recursive:true,force:true});await new Promise(r=>server.close(r));}
