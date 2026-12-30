import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MSG_IDS,normalizarEntradaLote,validarResultadoLote} from '../src/estrategia-core.mjs';
import {importarLote,entradaLead,aplicarLote,aprovarClassificacao,prontoParaProducao,indicadoresLote,exportarLote,conciliarRetorno} from '../src/estrategia-lote-core.mjs';
const csv='profileUrl,nome,cargo,empresa,ERP,Interação real\nhttps://www.linkedin.com/in/ana/,Ana,Diretora,Indústria Alfa,Protheus,\nhttps://www.linkedin.com/in/ana/?x=1,Ana,Diretora,Indústria Alfa,Protheus,\nhttps://example.com/x,X,Y,Z,,\nhttps://www.linkedin.com/in/bia/,Bia,Analista,Indústria Beta,,\n';
const fixture=()=>importarLote(csv);
test('importa, preserva colunas, rejeita inválidos e deduplica',()=>{const x=fixture();assert.equal(x.total,4);assert.equal(x.leads.length,2);assert.equal(x.duplicados,1);assert.equal(x.invalidos,1);assert.equal(x.leads[0].originais[4],'Protheus');assert.equal(x.leads[0].interacao,'');});
test('classificação exige evidência literal e mantém identidade',()=>{const [r]=fixture().leads;const i=entradaLead(r,'classificar_lote');const data={itens:[{id:r.id,classe:'A',score:'',justificativa:'Cargo e ERP a confirmar pelo gestor',fit_conta:'FORTE',fit_persona:'FORTE',persona:'Diretora',confianca:'MEDIA',hipotese_abordagem:'Investigar custos',limites:'Orçamento não conhecido',proxima_acao:'Prospectar',evidencias:['Diretora','Protheus']}]};assert.ok(normalizarEntradaLote('classificar_lote',[i]));assert.ok(validarResultadoLote('classificar_lote',data,[i]));assert.equal(validarResultadoLote('classificar_lote',{itens:[{...data.itens[0],evidencias:['SAP']}]},[i]),false);assert.throws(()=>aplicarLote('classificar_lote',[r],{itens:[]}));const out=aplicarLote('classificar_lote',[r],data)[0];assert.equal(out.baseAprovada,false);assert.equal(aprovarClassificacao(out).baseAprovada,true);});
test('produção exige base, sete mensagens, auditoria e aprovação humana',()=>{const x=fixture(),r=aprovarClassificacao({...x.leads[0],classificacao:{classe:'A',justificativa:'Diretora',score:''}});const ms=MSG_IDS.map(id=>({id,estado:id==='MSG-LIKE'?'pendente':'rascunho',texto:id==='MSG-LIKE'?'':'Mensagem '+id,condicao:'Usar somente no contexto confirmado'}));const i=entradaLead(r,'mensagens_lote');assert.ok(validarResultadoLote('mensagens_lote',{itens:[{id:r.id,mensagens:ms}]},[i]));assert.equal(validarResultadoLote('mensagens_lote',{itens:[{id:r.id,mensagens:ms.map(m=>({...m,estado:'rascunho',texto:'texto'}))}]},[i]),false);const a={...r,mensagens:ms,auditoria:{estado:'apto'}};assert.equal(prontoParaProducao(a),false);const b={...a,mensagens:ms.map(m=>m.id==='MSG-LIKE'?{...m,estado:'nao_aplicavel'}:m)};assert.equal(prontoParaProducao(b),true);const meta={header:x.header,campanhaId:'C01',briefingId:'b',revisao:1};assert.throws(()=>exportarLote(meta,[b],'producao'));assert.match(exportarLote(meta,[{...b,aprovacao:{autor:'g'}}],'producao'),/MSG-CONECTA/);assert.equal(indicadoresLote([b]).prontos,1);});
test('retorno concilia somente por perfil e não inventa métricas',()=>{const x=fixture();const r=conciliarRetorno('profileUrl,event\nhttps://www.linkedin.com/in/ana/,sent\nhttps://www.linkedin.com/in/ana/,reply\nhttps://www.linkedin.com/in/other/,sent',x.leads);assert.equal(r.conciliados,2);assert.equal(r.perfisUnicos,1);assert.equal(r.semCorrespondencia,1);assert.equal(r.resultados[1].campos[1].valor,'reply');});
test('exportação neutraliza fórmulas CSV',()=>{const x=fixture(),r={...x.leads[0],originais:['=1+1',...x.leads[0].originais.slice(1)],classificacao:{classe:'A',justificativa:'Diretora'},baseAprovada:true};assert.match(exportarLote({header:x.header,campanhaId:'C01',briefingId:'b',revisao:1},[r],'abc'),/"'=1\+1"/);});

test('contexto profissional não transmite credenciais ou colunas não pertinentes',()=>{const x=importarLote('profileUrl,nome,cargo,empresa,ERP,password,token\nhttps://www.linkedin.com/in/a/,Ana,Diretora,Empresa,Protheus,senha-secreta,token-secreto');assert.match(x.leads[0].contexto,/Protheus/);assert.doesNotMatch(x.leads[0].contexto,/secreta|secreto/);assert.equal(x.leads[0].originais[5],'senha-secreta');});

test('reconhece cabeçalhos nativos LH e exporta campos personalizados separados',async()=>{const {exportarCamposLH}=await import('../src/estrategia-lote-core.mjs');const x=importarLote('profile_url,original_first_name,original_last_name,current_company,current_company_position,staff_count\nhttps://www.linkedin.com/in/qa/,Ana,Silva,Indústria QA,Diretora,200');assert.equal(x.leads[0].nome,'Ana Silva');assert.equal(x.leads[0].empresa,'Indústria QA');assert.equal(x.leads[0].cargo,'Diretora');assert.match(x.leads[0].contexto,/staff_count: 200/);const r={...x.leads[0],classificacao:{classe:'A',justificativa:'Cargo confirmado'},baseAprovada:true,auditoria:{estado:'apto'},aprovacao:{autor:'g'},mensagens:MSG_IDS.map(id=>({id,estado:'rascunho',texto:'Texto '+id,condicao:'Conferir'}))};const t=exportarCamposLH([r]);assert.match(t,/"profile_url","cs_msg_like","cs_msg_conecta","cs_m1","cs_m2","cs_m3","cs_m4","cs_m5"/);assert.doesNotMatch(t,/staff_count/);});
test('métricas LH observadas por perfil sem denominador inventado',()=>{const x=fixture(),r=conciliarRetorno('profile_url,invited_date_iso,message_1_text,replied_message_1_text\nhttps://www.linkedin.com/in/ana/,2026-12-01,Olá,Obrigado\nhttps://www.linkedin.com/in/ana/,2026-12-01,Olá,Obrigado\nhttps://www.linkedin.com/in/bia/,,Olá,',x.leads.map((r,i)=>({...r,classificacao:{classe:i?'B':'A'}})));assert.equal(r.indicadores.convites.perfis,1);assert.equal(r.indicadores.mensagens.perfis,2);assert.equal(r.indicadores.respostas.porClasse.A,1);assert.equal(conciliarRetorno('profile_url,event\nhttps://www.linkedin.com/in/ana/,reply',x.leads).indicadores.respostas.perfis,null);});

test('auditoria global atravessa lotes e identifica repetição de modelos após personalização',async()=>{const {qualidadeGlobal,qualidadeRevisada}=await import('../src/estrategia-lote-core.mjs');const rows=[{id:'1',nome:'Ana Silva',empresa:'Alfa',baseAprovada:true,classificacao:{classe:'A'},mensagens:[{id:'MSG-01',estado:'rascunho',texto:'Ana, como a Alfa mede custos?'},{id:'MSG-02',estado:'rascunho',texto:'Podemos conversar?'}]},{id:'2',nome:'Bia Costa',empresa:'Beta',baseAprovada:true,classificacao:{classe:'B'},mensagens:[{id:'MSG-01',estado:'rascunho',texto:'Bia, como a Beta mede custos?'},{id:'MSG-02',estado:'rascunho',texto:'Podemos conversar?'}]}];const q=qualidadeGlobal(rows);assert.equal(q.repeticoes.length,1);assert.equal(q.templates.length,2);assert.equal(qualidadeRevisada(q,null),false);assert.ok(qualidadeRevisada(q,{assinatura:q.assinatura,motivo:'Contextos revisados'}));rows[1].mensagens[0].texto='Bia, quais indicadores usam?';assert.equal(qualidadeRevisada(qualidadeGlobal(rows),{assinatura:q.assinatura,motivo:'Contextos revisados'}),false);});
test('exportações preservam a coorte mesmo após edição e retornos idênticos não duplicam',async()=>{const {coorteExportada,registrarCoorte,registrarRetorno}=await import('../src/estrategia-lote-core.mjs');const r={...fixture().leads[0],baseAprovada:true,classificacao:{classe:'A'},aprovacao:{autor:'g'},auditoria:{estado:'apto'},mensagens:MSG_IDS.map(id=>({id,estado:'rascunho',texto:'Texto '+id,condicao:'Conferir'}))};const m={briefingId:'b',revisao:1,campanhaId:'C01'},c=coorteExportada(m,[r],'lh','a'.repeat(64),'g');let z=registrarCoorte(m,c);z=registrarCoorte(z,c);assert.equal(z.exportacoes.length,1);r.classificacao.classe='B';assert.equal(z.exportacoes[0].perfis[0].classificacao.classe,'A');const ret={hash:'b'.repeat(64),exportacaoId:c.id};z=registrarRetorno(z,ret);z=registrarRetorno(z,ret);assert.equal(z.retornos.length,1);});
test('retorno reconhece campos de conexão e mensagens de ordem variável',()=>{const x=fixture();const r=conciliarRetorno('profile_url,connected_at,message_3_text,replied_message_5_text\nhttps://www.linkedin.com/in/ana/,2026-12-01,Mensagem,Resposta',x.leads);assert.equal(r.indicadores.conexoes.perfis,1);assert.equal(r.indicadores.mensagens.perfis,1);assert.equal(r.indicadores.respostas.perfis,1);});

test('cópia valida escopo, ids, perfis e remove chaves do IndexedDB',async()=>{const {snapshotLote,validarCopiaLote}=await import('../src/estrategia-lote-copia.mjs');const x=fixture(),brief={id:'b',revisao:1,conteudo:{campanha_id:'C01'}},meta={header:x.header,briefingId:'b',revisao:1,campanhaId:'C01',scope:'privado',campaign:'local'};const s=snapshotLote(meta,x.leads.map(r=>({...r,scope:'privado',campaign:'local'})),brief);assert.ok(validarCopiaLote(s,brief));assert.equal(s.meta.scope,undefined);assert.equal(s.rows[0].campaign,undefined);assert.equal(validarCopiaLote(s,{...brief,id:'outro'}),false);assert.equal(validarCopiaLote({...s,rows:[s.rows[0],s.rows[0]]},brief),false);});

test('cópia compactada: outro gestor recupera dados, deduplicação e corrupção são verificadas',async()=>{
 const {clienteCopias,snapshotLote}=await import('../src/estrategia-lote-copia.mjs');
 const x=fixture(),brief={id:'brief',revisao:7,conteudo:{campanha_id:'C01'}},meta={header:x.header,briefingId:'brief',revisao:7,campanhaId:'C01',arquivo:'qa.csv',scope:'local-A',campaign:'local-1'};
 const rows=x.leads.map(r=>({...r,classificacao:{classe:'A',justificativa:'Dados QA'},baseAprovada:true,mensagens:MSG_IDS.map(id=>({id,estado:'rascunho',texto:'QA '+id,condicao:'Contexto autorizado'})),auditoria:{estado:'apto'},aprovacao:{autor:'gestor-a',data:'2026-12-22T10:00:00Z'}}));
 const parts=new Map(),records=[];let reads=0,writes=0;
 const client=uid=>({estrategiaDados:async(op,p)=>{if(op==='listar')return structuredClone(records);const r={...structuredClone(p.dados),tenant_id:'empresa-a',criado_por:uid,id:'copia-'+(records.length+1)};records.push(r);return [structuredClone(r)];},estrategiaArquivo:async(path,blob)=>{assert.ok(path.startsWith('empresa-a/'));if(blob){writes++;parts.set(path,blob);return {ok:true};}reads++;return parts.get(path);}});
 const a=clienteCopias(client('gestor-a'),{id:'gestor-a',tenantId:'empresa-a'},brief),b=clienteCopias(client('gestor-b'),{id:'gestor-b',tenantId:'empresa-a'},brief);
 const rec=await a.salvar(meta,rows);assert.equal(rec.manifesto.linhas,2);assert.equal(rec.criado_por,'gestor-a');assert.equal(writes,1);
 assert.equal((await a.salvar(meta,rows)).id,rec.id);assert.equal(writes,1);
 assert.deepEqual(await b.recuperar((await b.listar())[0]),snapshotLote(meta,rows,brief));
 const before=reads;await assert.rejects(()=>b.recuperar({...rec,tenant_id:'outra-empresa'}),/outro contexto/);assert.equal(reads,before);
 await assert.rejects(()=>b.recuperar({...rec,manifesto:{...rec.manifesto,partes:[{...rec.manifesto.partes[0],caminho:'outra-empresa/'+rec.manifesto.partes[0].hash+'.txt'}]}}),/fora do escopo/);assert.equal(reads,before);
 const part=rec.manifesto.partes[0];parts.set(part.caminho,new Blob([new Uint8Array(part.bytes)]));await assert.rejects(()=>b.recuperar(rec),/Integridade da parte/);
});
test('falha durante upload não cria manifesto de cópia recuperável',async()=>{
 const {clienteCopias}=await import('../src/estrategia-lote-copia.mjs');const x=fixture(),brief={id:'b',revisao:1,conteudo:{campanha_id:'C01'}};let inserted=0;
 const cloud=clienteCopias({estrategiaDados:async op=>{if(op==='listar')return [];inserted++;return [];},estrategiaArquivo:async()=>{throw Error('rede interrompida');}},{tenantId:'t'},brief);
 await assert.rejects(()=>cloud.salvar({header:x.header,briefingId:'b',revisao:1,campanhaId:'C01'},x.leads),/rede interrompida/);assert.equal(inserted,0);
});

test('amostra de cinco estratificada, aprovação vinculada aos textos e contexto',async()=>{const {selecionarAmostra,assinaturaAmostra,amostraAprovada}=await import('../src/estrategia-lote-core.mjs');const rows=Array.from({length:8},(_,i)=>({id:String(i+2),perfil:'p'+i,nome:'Pessoa '+i,empresa:'Empresa',cargo:'Cargo',contexto:'Dado',interacao:'',baseAprovada:true,classificacao:{classe:i<4?'A':i<7?'B':'C',justificativa:'Perfil'},mensagens:MSG_IDS.map(id=>({id,estado:id==='MSG-LIKE'?'pendente':'rascunho',texto:id==='MSG-LIKE'?'':'Texto '+i+' '+id,condicao:'Contexto confirmado'}))}));const ids=selecionarAmostra(rows);assert.equal(ids.length,5);assert.deepEqual(ids.map(id=>rows.find(r=>r.id===id).classificacao.classe),['A','A','B','B','C']);const sig=assinaturaAmostra(rows,ids),a={ids,aprovacao:{autor:'g',assinatura:sig}};assert.ok(amostraAprovada(rows,a));rows[0].mensagens[1].texto='Mudança';assert.equal(amostraAprovada(rows,a),false);assert.equal(selecionarAmostra(rows.slice(0,2)).length,2);});
test('CSV amplo de 2178 leads e 1414 colunas, acima do limite antigo',()=>{const header=['profile_url','nome','empresa','cargo',...Array.from({length:1410},(_,i)=>'coluna_'+i)];const tail=';'+Array(1410).fill('dado sintético').join(';');const raw=header.join(';')+'\n'+Array.from({length:2178},(_,i)=>'https://www.linkedin.com/in/qa-'+i+'/;Nome '+i+';Empresa QA;Gestor'+tail).join('\n');assert.ok(Buffer.byteLength(raw)>40*1000*1000);const x=importarLote(raw);assert.equal(x.leads.length,2178);assert.equal(x.header.length,1414);assert.equal(x.leads.at(-1).originais.length,1414);assert.equal(x.leads.at(-1).originais.at(-1),'dado sintético');});
test('exportação mantém M1 legado e acrescenta as cinco colunas finais',()=>{const x=importarLote('profile_url,nome,empresa,cargo,M1,M1_LEGADO\nhttps://www.linkedin.com/in/qa/,Ana,Empresa,Gestora,Texto anterior,Outro legado');const r={...x.leads[0],baseAprovada:true,classificacao:{classe:'A',justificativa:'Cargo'},aprovacao:{autor:'g'},auditoria:{estado:'apto'},mensagens:MSG_IDS.map(id=>({id,estado:'rascunho',texto:'Texto '+id,condicao:'Conferir'}))};const csv=exportarLote({header:x.header,campanhaId:'C01',briefingId:'b',revisao:1},[r],'producao');assert.match(csv,/"M1_LEGADO_2","M1_LEGADO"/);assert.match(csv.split('\r\n')[0],/"M1","M2","M3","M4","M5"$/);assert.match(csv,/Texto anterior/);});

test('exemplos aprovados orientam escala sem copiar identificadores do exemplo',async()=>{const {selecionarAmostra,assinaturaAmostra,exemplosParaGeracao}=await import('../src/estrategia-lote-core.mjs');const r={id:'2',perfil:'p',nome:'Ana Silva',empresa:'Empresa Alfa',cargo:'Gestora',contexto:'',interacao:'',baseAprovada:true,classificacao:{classe:'A',justificativa:'Cargo'},mensagens:MSG_IDS.map(id=>({id,estado:id==='MSG-LIKE'?'nao_aplicavel':'rascunho',texto:id==='MSG-LIKE'?'':'Ana, como a Empresa Alfa mede custos?',condicao:'Conferir'}))};const ids=selecionarAmostra([r]),a={ids,aprovacao:{autor:'g',assinatura:assinaturaAmostra([r],ids)}};const ex=exemplosParaGeracao([r],a,[r]);assert.equal(ex.length,1);assert.equal(ex[0].mensagens.length,6);assert.ok(ex[0].mensagens.some(m=>m.id==='MSG-CONECTA'));assert.doesNotMatch(JSON.stringify(ex),/Ana|Empresa Alfa/);assert.deepEqual(exemplosParaGeracao([r],{ids},[r]),[]);});
test('avaliação de retorno conta apenas textos comprovados e revisão explícita',async()=>{const {respostasConferidas}=await import('../src/estrategia-lote-core.mjs');const a={id:'2',classe:'A',campos:[{campo:'replied_message_1_text',valor:'Obrigado'}]};const r={resultados:[a,a,{id:'3',classe:'B',campos:[{campo:'replied_message_1_text',valor:'Não'}]},{id:'4',classe:'C',campos:[{campo:'replied_message_1_text',valor:''}]}],revisaoRespostas:{'2':{classe:'positiva'},'4':{classe:'negativa'}}};const z=respostasConferidas(r);assert.equal(z.perfisComTexto,2);assert.equal(z.totais.positiva,1);assert.equal(z.totais.negativa,0);assert.equal(z.pendentes,1);});

import {PROMPT_MENSAGENS_HUMANIZADAS,problemasRedacaoMensagem,auditarRedacaoLote,LIMITES_MENSAGENS_LINKEDIN} from '../src/estrategia-core.mjs';
test('prompt universal cobre sete passos, regras de idioma e personalização sem empresa fixa',()=>{for(const id of MSG_IDS)assert.ok(PROMPT_MENSAGENS_HUMANIZADAS.includes(id));for(const s of ['sumário','Challenger','linha em branco','voz padrão é feminina','não invente','primeiro nome'])assert.ok(PROMPT_MENSAGENS_HUMANIZADAS.toLowerCase().includes(s.toLowerCase()));assert.equal(LIMITES_MENSAGENS_LINKEDIN['MSG-CONECTA'],200);});
test('CSV com função e sumário alimenta a IA e mantém as colunas originais',()=>{const x=importarLote('profileUrl,Nome,Empresa,Função,Sumário,Competências\nhttps://www.linkedin.com/in/alice/,Alice Rocha,Rede Exemplo,Gestora de Operações,Integra processos e unidades,Planejamento');const r=x.leads[0];assert.equal(r.cargo,'Gestora de Operações');assert.match(r.contexto,/Integra processos e unidades/);assert.match(r.contexto,/Planejamento/);assert.equal(r.originais[4],'Integra processos e unidades');assert.equal(entradaLead(r,'classificar_lote').primeiro_nome,'Alice');});
test('auditoria objetiva separa nome, espaços, pergunta e comprimento sem perder análise semântica',()=>{const lead={id:'1',nome:'Ana Silva'},m={id:'MSG-01',estado:'rascunho',texto:'Ana,\n\nObrigada pela conexão.\n\nNa gestão de redes, medir diferenças entre unidades pode revelar oportunidades.\n\nVocês acompanham esse indicador?'};assert.deepEqual(problemasRedacaoMensagem(lead,m),[]);assert.ok(problemasRedacaoMensagem(lead,{...m,texto:'Ana, obrigada. '+ 'x'.repeat(401)}).length>=3);assert.ok(problemasRedacaoMensagem(lead,{...m,texto:m.texto+'\n\nOutra pergunta?'}).length);const bad={...m,texto:'Olá, tudo bem?'};const a=auditarRedacaoLote({itens:[{id:'1',estado:'apto',problemas:[]}]},[{...lead,mensagens:[bad]}]);assert.equal(a.itens[0].estado,'revisar');assert.match(a.itens[0].problemas[0],/MSG-01/);assert.equal(auditarRedacaoLote({itens:[{id:'1',estado:'apto',problemas:[]}]},[{...lead,mensagens:[m]}]).itens[0].estado,'apto');});


test('qualificação A–F: rejeita pendência, score inventado, nome isolado e exclusão sem fundamento',async()=>{
 const {CLASSES_LOTE,PROMPT_CLASSIFICACAO_UNIVERSAL,promptCanalComercial,PROMPTS_CANAL_COMERCIAL}=await import('../src/estrategia-core.mjs');
 const [r]=fixture().leads,l=entradaLead(r,'classificar_lote');
 const item={id:l.id,classe:'A',score:'',fit_conta:'FORTE',fit_persona:'FORTE',persona:'Diretora',justificativa:'Indústria e direção aderentes à campanha',evidencias:['Indústria Alfa','Diretora'],confianca:'MEDIA',hipotese_abordagem:'Investigar custos',limites:'Autoridade a confirmar',proxima_acao:'Prospectar'};
 const ok=x=>validarResultadoLote('classificar_lote',{itens:[x]},[l]);
 assert.deepEqual(CLASSES_LOTE,['A','B','C','D','E','F']);assert.ok(ok(item));
 for(const bad of [{classe:'PENDENTE'},{classe:'EXCLUIDO'},{score:'99'},{evidencias:['Ana']},{evidencias:['Diretora']},{evidencias:['Indústria Alfa']},{evidencias:['empresa','cargo']},{fit_conta:'INSUFICIENTE'},{classe:'F',evidencias:[]},{classe:'F',fit_conta:'INCOMPATIVEL',evidencias:['Diretora']}])assert.equal(ok({...item,...bad}),false);
 for(const classe of ['B','C'])assert.ok(ok({...item,classe,fit_conta:'COMPATIVEL',fit_persona:'COMPATIVEL'}));
 assert.ok(ok({...item,classe:'D',fit_conta:'PARCIAL',fit_persona:'COMPATIVEL',proxima_acao:'Qualificar rede'}));
 assert.ok(ok({...item,classe:'E',fit_conta:'INSUFICIENTE',fit_persona:'INSUFICIENTE',evidencias:[],confianca:'BAIXA',proxima_acao:'Não ativar agora'}));
 assert.ok(ok({...item,classe:'F',fit_conta:'INCOMPATIVEL',evidencias:['Indústria Alfa'],proxima_acao:'Não prospectar'}));
 assert.match(PROMPT_CLASSIFICACAO_UNIVERSAL,/triagem de prospecção/);assert.match(PROMPT_CLASSIFICACAO_UNIVERSAL,/Não use PENDENTE/);
 assert.equal(Object.keys(PROMPTS_CANAL_COMERCIAL).length,8);
 for(const canal of Object.keys(PROMPTS_CANAL_COMERCIAL)){assert.ok(promptCanalComercial(canal).includes(PROMPTS_CANAL_COMERCIAL[canal]));assert.match(promptCanalComercial(canal),/Teach, Tailor, Take Control/);}
});
test('qualificação recupera campos prioritários do CSV legado, sem transmitir credenciais',()=>{
 const x=importarLote('profileUrl,nome,empresa,cargo,summary,companydescription,industry,staffcount,department,password\nhttps://www.linkedin.com/in/qa-af/,Ana Silva,Rede QA,Diretora Comercial,'+'x'.repeat(1800)+','+'y'.repeat(1800)+',Educação,500,Captação,segredo');
 const r=x.leads[0];const {dados_conta,dados_profissional,...legado}=r;
 const l=entradaLead(legado,'classificar_lote',x.header);
 assert.match(l.dados_conta,/Educação/);assert.match(l.dados_conta,/500/);assert.match(l.dados_profissional,/Captação/);
 assert.doesNotMatch(JSON.stringify(l),/segredo/);assert.equal(legado.originais.at(-1),'segredo');
});
test('reclassificação preserva decisão legada, retoma somente não aprovados e exporta A–F integral',async()=>{
 const {classificacaoAtual}=await import('../src/estrategia-lote-core.mjs');const x=fixture();
 const rows=x.leads.map(r=>({...r,classificacao:{classe:'PENDENTE',justificativa:'Legado'}}));
 assert.equal(indicadoresLote(rows).semClassificacao,2);assert.throws(()=>exportarLote({header:x.header},rows,'af'));
 const {compilarPoliticaMupac,construirDecisaoMupac}=await import('../src/estrategia-core.mjs');
 const politica=compilarPoliticaMupac({icp:'Indústrias',exclusoes:'Clientes atuais',objetivo:'Reduzir custos',oferta:'Projeto',personas:{A:'Diretoria',B:'Gestão',C:'Analistas'}},{briefingId:'b',revisao:1,campanhaId:'C01'});
 const itens=rows.map((r,i)=>construirDecisaoMupac({id:r.id,q:i?'Q1':'Q2',p:i?'P0':'P4',ec:i?[]:['c1'],ep:i?[]:['p1'],s:i?'NAO':'SIM',f:'MEDIA',x:'',xt:'',j:'Qualificar contexto comercial',h:'',l:'Responsabilidade não comprovada'},entradaLead(r,'classificar_lote',x.header),politica).item);
 const novos=aplicarLote('classificar_lote',rows,{itens},x.header,politica);assert.ok(novos.every(classificacaoAtual));assert.equal(novos[0].classificacaoAnterior.classe,'PENDENTE');assert.equal(rows[0].classificacao.classe,'PENDENTE');
 const m=indicadoresLote(novos);assert.equal(m.semClassificacao,0);assert.equal(m.D,2);assert.equal(m.E,0); // Q1 sem dados permanece D, não E.
 const csv=exportarLote({header:x.header,campanhaId:'C01',briefingId:'b',revisao:1},novos,'af');assert.match(csv,/IAD_FIT_CONTA/);assert.match(csv,/IAD_PROXIMA_ACAO/);assert.equal(csv.trim().split('\r\n').length,3);
 assert.ok(classificacaoAtual({...rows[0],baseAprovada:true,classificacao:{classe:'A',justificativa:'Aprovada antes'}}));
});

test('ondas de classificação limitam concorrência e cobrem cada lead exatamente uma vez',async()=>{const {ondasLote}=await import('../src/estrategia-lote-core.mjs');const ids=Array.from({length:2498},(_,i)=>i);const ondas=[...ondasLote(ids,10,2)];assert.equal(ondas.length,125);assert.ok(ondas.every(o=>o.length<=2&&o.every(l=>l.length<=10)));assert.deepEqual(ondas.flat(2),ids);assert.deepEqual([...ondasLote(ids.slice(0,5),4,1)].flat(2),ids.slice(0,5));assert.throws(()=>[...ondasLote(ids,0,2)]);});


test('pastas operacionais: identidade, nomes, isolamento, versões e bytes físicos',async()=>{
 const {mkdtemp,mkdir,readdir,readFile,writeFile,stat,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os'),{join,basename}=await import('node:path');
 const {PASTAS_OPERACIONAIS,nomeSeguro,nomesOperacionais,prepararEstrutura,salvarArquivoOperacional}=await import('../src/estrategia-arquivos-locais.mjs');
 const dir=await mkdtemp(join(tmpdir(),'iad-pastas-'));
 const erro=(msg,name)=>Object.assign(Error(msg),{name});
 const dirHandle=(path,permissao='granted')=>({
  kind:'directory',name:basename(path),queryPermission:async()=>permissao,
  async getDirectoryHandle(n,opts={}){const p=join(path,n);if(opts.create)await mkdir(p,{recursive:true});let st;try{st=await stat(p);}catch(e){if(e.code==='ENOENT')throw erro('ausente','NotFoundError');throw e;}if(!st.isDirectory())throw erro('não é pasta','TypeMismatchError');return dirHandle(p,permissao);},
  async getFileHandle(n,opts={}){const p=join(path,n);if(opts.create)try{await writeFile(p,'',{flag:'wx'});}catch(e){if(e.code!=='EEXIST')throw e;}let st;try{st=await stat(p);}catch(e){if(e.code==='ENOENT')throw erro('ausente','NotFoundError');throw e;}if(!st.isFile())throw erro('não é arquivo','TypeMismatchError');return {kind:'file',name:n,async getFile(){return new File([await readFile(p)],n);},async createWritable(){let dados;return {async write(x){dados=typeof x==='string'?Buffer.from(x):Buffer.from(await x.arrayBuffer());},async close(){await writeFile(p,dados);},async abort(){}};}};},
  async *entries(){for(const x of await readdir(path,{withFileTypes:true}))yield [x.name,x.isDirectory()?dirHandle(join(path,x.name),permissao):{kind:'file',name:x.name}];}
 });
 try{
 const raiz=join(dir,'IaD-CRM-Dados');await mkdir(raiz);const root=dirHandle(raiz),ctx={tenantId:'irrah-qa',empresa:'Irrah Tech',segmento:'Educação (redes e grupos)',campanhaId:'C01',titulo:'C01 · Matrículas e conversão: aproveitar a demanda'};
 assert.deepEqual(nomesOperacionais(ctx),{empresa:'IRRAH TECH',segmento:'Educação',campanha:'C01 - Matrículas e conversão'});
 assert.equal(nomeSeguro('CON'),'_CON');assert.ok(!/[\\/]/.test(nomeSeguro('../A/B')));assert.equal(nomesOperacionais({...ctx,empresa:'AcP - Advanced Channel Partners'}).empresa,'ACP');
 const base=join(raiz,'IRRAH TECH','Educação','C01 - Matrículas e conversão');
 for(const etapa of PASTAS_OPERACIONAIS)await mkdir(join(base,etapa),{recursive:true});
 const e=await prepararEstrutura(root,ctx);assert.equal(e.pastas.length,8);
 const bytes=new Uint8Array([0,239,187,191,13,10,255]);const blob=new Blob([bytes]);
 const a=await salvarArquivoOperacional(root,ctx,1,'original.csv',blob),b=await salvarArquivoOperacional(root,ctx,1,'original.csv',blob);assert.notEqual(a.arquivo,b.arquivo);
 assert.deepEqual(new Uint8Array(await readFile(join(base,PASTAS_OPERACIONAIS[0],a.arquivo))),bytes);
 for(let i=2;i<=8;i++){const x=await salvarArquivoOperacional(root,ctx,i,'resultado.csv',new Blob(['texto '+i]));assert.equal(await readFile(join(base,PASTAS_OPERACIONAIS[i-1],x.arquivo),'utf8'),'texto '+i);}
 await assert.rejects(prepararEstrutura(root,{...ctx,tenantId:'outra-empresa'}),/outro contexto/);
 await assert.rejects(prepararEstrutura(root,{...ctx,segmento:'Educação (outro segmento)'}),/outro contexto/);
 await assert.rejects(prepararEstrutura(dirHandle(raiz,'denied'),ctx),/Permissão/);
 await assert.rejects(prepararEstrutura(dirHandle(dir),ctx),/raiz/);
 await assert.rejects(salvarArquivoOperacional(root,ctx,9,'x',blob),/Etapa/);
 await assert.rejects(prepararEstrutura(root,ctx,()=>{throw Error('Sessão alterada');}),/Sessão alterada/);
 const nova={...ctx,tenantId:'nova-qa',empresa:'Empresa Nova',segmento:'',campanhaId:'',titulo:''};assert.equal((await prepararEstrutura(root,nova)).pastas.length,0);
 const outra={...nova,segmento:'Saúde',campanhaId:'C02',titulo:'Gestão'};assert.equal((await prepararEstrutura(root,outra)).pastas.length,8);
 const legado=join(raiz,'EMPRESA LEGADO');await mkdir(legado);await writeFile(join(legado,'preservar.csv'),'dados existentes');
 await assert.rejects(prepararEstrutura(root,{...nova,empresa:'Empresa Legado'}),/sem vínculo/);assert.equal(await readFile(join(legado,'preservar.csv'),'utf8'),'dados existentes');
 assert.deepEqual(new Uint8Array(await readFile(join(base,PASTAS_OPERACIONAIS[0],a.arquivo))),bytes);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('planilha de exemplos preserva dados, identifica revisão e não concede aprovação',async()=>{
 const {exportarAmostraLote}=await import('../src/estrategia-lote-core.mjs');const x=fixture(),r=aprovarClassificacao({...x.leads[0],classificacao:{classe:'A',justificativa:'Diretora',score:''}});
 const row={...r,mensagens:MSG_IDS.map(id=>({id,estado:id==='MSG-LIKE'?'pendente':'rascunho',texto:id==='MSG-LIKE'?'':'Mensagem '+id,condicao:'Usar somente no contexto confirmado'}))};
 const meta={header:x.header,campanhaId:'C01',briefingId:'b',revisao:1,amostra:{ids:[row.id]}};
 const csv=exportarAmostraLote(meta,[row]);assert.match(csv,/AMOSTRA PARA REVISAO - NAO ENVIAR/);assert.match(csv,/MSG-05_CONDICAO/);assert.match(csv,/Protheus/);assert.equal(row.aprovacao,undefined);assert.throws(()=>exportarAmostraLote(meta,[r]));assert.throws(()=>exportarLote(meta,[row],'producao'));
});


test('transporte compacto: reconstrói evidências e isola item inválido sem alterar classe',async()=>{
 const {prepararQualificacaoCompacta,recuperarQualificacaoCompacta}=await import('../src/estrategia-core.mjs');
 const x=fixture(),leads=x.leads.map(r=>entradaLead(r,'classificar_lote',x.header)),compactos=prepararQualificacaoCompacta(leads);
 const itens=leads.map(l=>({id:l.id,c:'A',fc:'FORTE',fp:'FORTE',p:l.cargo,j:'Conta industrial e função compatíveis',e:['c1','p1'],q:'MEDIA',h:'Investigar custos',l:'Orçamento desconhecido',a:'Prospectar'}));
 const r=recuperarQualificacaoCompacta({itens},leads,compactos);assert.equal(r.itens.length,2);assert.equal(r.falhas.length,0);assert.ok(validarResultadoLote('classificar_lote',{itens:r.itens},leads));
 assert.deepEqual(r.itens[0].evidencias,[leads[0].empresa,leads[0].cargo]);
 const parcial=recuperarQualificacaoCompacta({itens:[itens[0],{...itens[1],e:['c999','p1']}]},leads,compactos);
 assert.equal(parcial.itens.length,1);assert.deepEqual(parcial.falhas,[{id:leads[1].id,motivo:'REFERENCIA_INVALIDA'}]);
 assert.equal(recuperarQualificacaoCompacta({itens:[itens[0],itens[0]]},leads,compactos).itens.length,0);
 assert.equal(recuperarQualificacaoCompacta(null,leads,compactos).falhas.length,2);
 assert.equal(recuperarQualificacaoCompacta({itens:[{...itens[0],e:['c1']},itens[1]]},leads,compactos).falhas[0].motivo,'EVIDENCIA_CONTA_PERSONA');
 assert.equal(recuperarQualificacaoCompacta({itens:[{...itens[0],c:'F',fc:'INCOMPATIVEL',e:['p1']},itens[1]]},leads,compactos).falhas[0].motivo,'EVIDENCIA_EXCLUSAO');
 const {separarClassificacaoParcial}=await import('../src/estrategia-lote-core.mjs');const split=separarClassificacaoParcial(x.leads,{conteudo:{itens:parcial.itens},falhas:parcial.falhas},x.header);assert.equal(split.validos.length,1);assert.equal(split.recuperar[0].row.id,leads[1].id);assert.throws(()=>separarClassificacaoParcial(x.leads,{conteudo:{itens:parcial.itens},falhas:[]},x.header));
});
test('recuperação: base 2498, salva respostas independentes e repete apenas IDs inválidos',async()=>{
 const {processarQualificacaoResiliente}=await import('../src/estrategia-lote-core.mjs');
 const alvos=Array.from({length:2498},(_,i)=>({id:String(i+1)})),chamadas=[],gravados=[],contagem=new Map();
 const r=await processarQualificacaoResiliente({alvos,n:10,continuar:()=>true,solicitar:async batch=>{chamadas.push(batch.map(x=>x.id));const validos=[],recuperar=[];for(const x of batch){const n=(contagem.get(x.id)||0)+1;contagem.set(x.id,n);if(Number(x.id)%101===0&&n===1)recuperar.push({row:x,motivo:'REFERENCIA_INVALIDA'});else validos.push(x);}return {validos,recuperar};},gravar:async r=>gravados.push(r.id)});
 assert.equal(r.ok,2498);assert.equal(r.restantes,0);assert.equal(new Set(gravados).size,2498);assert.ok([...contagem].every(([id,n])=>n===(Number(id)%101===0?2:1)));assert.equal(chamadas.length,258);
 let liberar;const bloqueio=new Promise(r=>liberar=r),vistos=[];const p=processarQualificacaoResiliente({alvos:alvos.slice(0,20),n:10,continuar:()=>true,solicitar:async batch=>{if(batch[0].id==='11')await bloqueio;return {validos:batch,recuperar:[]};},gravar:async r=>vistos.push(r.id)});
 await new Promise(r=>setImmediate(r));assert.equal(vistos.length,10);liberar();assert.equal((await p).ok,20);
 const preservados=[];await assert.rejects(processarQualificacaoResiliente({alvos:alvos.slice(0,30),n:10,continuar:()=>true,solicitar:async b=>{if(b[0].id==='11')throw Error('sem crédito');return {validos:b,recuperar:[]};},gravar:async r=>preservados.push(r.id)}),/sem crédito/);assert.equal(preservados.length,10);
 const circuito=await processarQualificacaoResiliente({alvos,n:10,continuar:()=>true,solicitar:async b=>({validos:[],recuperar:b.map(row=>({row,motivo:'ID_AUSENTE'}))}),gravar:async()=>{throw Error('não gravar');}});assert.equal(circuito.ok,0);assert.equal(circuito.interrompido,true);
});


test('MUPAC: matriz completa Q/P e ausência não é exclusão',async()=>{
 const {NIVEIS_CONTA,NIVEIS_PERSONA,classeMupac}=await import('../src/estrategia-core.mjs');
 const esperada=['ABCDEF','ABCDEF','ABCDDF','DDDDDF','EEEEEF','FFFFFF'];
 for(let i=0;i<6;i++)for(let j=0;j<6;j++)assert.equal(classeMupac(NIVEIS_CONTA[i],NIVEIS_PERSONA[j],true),esperada[i][j]);
 assert.equal(classeMupac('Q1','P1',false),'D');assert.equal(classeMupac('Q1','P2',false),'D');assert.equal(classeMupac('Q1','P3',false),'D');assert.equal(classeMupac('Q2','P0',true),'D');
 assert.equal(classeMupac('Q4','P1',true),'A');assert.equal(classeMupac('Q3','P1',true),'A');assert.equal(classeMupac('Q3','P2',true),'B');assert.equal(classeMupac('Q3','P3',true),'C');assert.equal(classeMupac('Q4','P99',true),null);
});
test('MUPAC: mesma função recebe prioridades diferentes conforme campanha; evidências e ação não são arbitrárias',async()=>{
 const {compilarPoliticaMupac,construirDecisaoMupac,validarDecisaoMupac,decisaoSemDadosMupac}=await import('../src/estrategia-core.mjs');
 const l={id:'1',nome:'Ana QA',primeiro_nome:'Ana',empresa:'Rede QA',cargo:'Diretora de TI',dados_conta:'setor: Educação',dados_profissional:'responsabilidade: Sistemas',contexto:''};
 const base={icp:'Redes de ensino',exclusoes:'Clientes atuais não prospectar',objetivo:'Conversão',oferta:'Projeto',personas:{A:'Diretor comercial',B:'CEO',C:'Diretora de TI'}};
 const p=compilarPoliticaMupac(base,{briefingId:'b1',revisao:57,campanhaId:'C01'}),p2=compilarPoliticaMupac({...base,objetivo:'Segurança',personas:{A:'Diretora de TI',B:'CEO',C:'Diretor comercial'}},{briefingId:'b2',revisao:57,campanhaId:'C02'});
 const i={id:'1',q:'Q3',p:'P3',ec:['c1','c2'],ep:['p1','p2'],s:'SIM',f:'MEDIA',x:'',xt:'',j:'Função compatível',h:'Investigar sistemas',l:'Orçamento desconhecido'};
 const c=construirDecisaoMupac(i,l,p).item,a=construirDecisaoMupac({...i,p:'P1'},l,p2).item;
 assert.equal(c.classe,'C');assert.equal(a.classe,'A');assert.notEqual(c.politica_id,a.politica_id);assert.equal(validarDecisaoMupac(c,l,p),true);assert.equal(validarDecisaoMupac(c,l,p2),false);
 for(const alteracao of [{classe:'A'},{proxima_acao:'Prospectar imediatamente'},{justificativa:'Contradição'},{evidencias:['Inventada']}])assert.equal(validarDecisaoMupac({...c,...alteracao},l,p),false);
 assert.equal(construirDecisaoMupac({...i,ep:[]},l,p).motivo,'EVIDENCIA_DIMENSAO');assert.equal(construirDecisaoMupac({...i,ec:['c999']},l,p).motivo,'REFERENCIA_INVALIDA');
 assert.equal(construirDecisaoMupac({...i,q:'QX',s:'NAO',x:'I',xt:'Redes de ensino'},l,p).motivo,'EXCLUSAO_SEM_CRITERIO');
 assert.equal(construirDecisaoMupac({...i,q:'QX',s:'NAO',x:'X',xt:'Clientes atuais não prospectar',f:'BAIXA'},l,p).motivo,'EXCLUSAO_SEM_CRITERIO');
 assert.equal(construirDecisaoMupac({...i,q:'QX',s:'NAO',x:'X',xt:'Clientes atuais não prospectar',ec:['c1']},l,p).motivo,'EXCLUSAO_SEM_EVIDENCIA_ESPECIFICA');
 const cliente={...l,dados_conta:'setor: Educação\nrelacionamento: Cliente atual'};
 assert.equal(construirDecisaoMupac({...i,q:'QX',s:'NAO',x:'X',xt:'Clientes atuais não prospectar',ec:['c3']},cliente,p).item.classe,'F');
 assert.equal(construirDecisaoMupac({...i,q:'Q1',s:'NAO',ec:[]},l,p).item.classe,'D');
 assert.equal(decisaoSemDadosMupac({id:'2',nome:'Pessoa QA',empresa:'',cargo:'',dados_conta:'',dados_profissional:'',contexto:''},p).classe,'D');
});
test('MUPAC: agrupamento conservador, dimensões independentes, retorno parcial e reaproveitamento',async()=>{
 const {compilarPoliticaMupac,prepararQualificacaoCompacta,prepararGruposMupac,recuperarMupacAgrupado,reaproveitarDecisaoMupac}=await import('../src/estrategia-core.mjs');
 const base={icp:'Empresas B2B',exclusoes:'Clientes atuais',objetivo:'Custos',oferta:'Projeto',personas:{A:'Diretoria',B:'Gestores',C:'Validação'}};
 const politica=compilarPoliticaMupac(base,{briefingId:'b',revisao:1,campanhaId:'C01'});
 const l={id:'1',nome:'Pessoa QA',empresa:'Empresa QA',cargo:'Diretora',dados_conta:'companyLinkedInUrl: https://www.linkedin.com/company/empresa-qa/\nsetor: Indústria',dados_profissional:'cargo: Diretora',contexto:''};
 const leads=[l,{...l,id:'2',nome:'Outra pessoa'},{...l,id:'3',nome:'Terceira pessoa',cargo:'Gerente',dados_profissional:'cargo: Gerente'},{...l,id:'4',dados_conta:'setor: Indústria'},{...l,id:'5',dados_conta:'companyLinkedInUrl: https://www.linkedin.com/company/outra-qa/\nsetor: Indústria'}];
 const compactos=prepararQualificacaoCompacta(leads),grupos=prepararGruposMupac(leads,compactos);
 assert.equal(grupos.contas.length,3);assert.equal(grupos.pessoas.length,5);
 assert.equal(grupos.pessoas[0].conta,grupos.pessoas[2].conta);assert.notEqual(grupos.pessoas[0].conta,grupos.pessoas[3].conta);
 const raw={contas:grupos.contas.map(x=>({id:x.id,q:'Q3',ec:['c1'],s:'SIM',f:'MEDIA',x:'',xt:'',j:'Aderente',l:''})),pessoas:grupos.pessoas.map((x,i)=>({id:x.id,p:i===2?'P2':'P1',ep:['p1'],f:'MEDIA',x:'',xt:'',j:'Função aderente',h:'Diagnóstico',l:''}))};
 const r=recuperarMupacAgrupado(raw,leads,politica,compactos,grupos);assert.equal(r.falhas.length,0);assert.deepEqual(r.itens.map(x=>x.classe),['A','A','B','A','A']);
 assert.equal(reaproveitarDecisaoMupac({item:r.itens[0],lead:l},leads[1],politica).id,'2');assert.equal(reaproveitarDecisaoMupac({item:r.itens[0],lead:l},leads[2],politica),null);
 assert.equal(reaproveitarDecisaoMupac({item:r.itens[0],lead:l},leads[4],politica),null);
 const invalido=recuperarMupacAgrupado({...raw,pessoas:raw.pessoas.slice(0,4)},leads,politica,compactos,grupos);assert.equal(invalido.itens.length,4);assert.equal(invalido.falhas[0].id,'5');
});


test('MUPAC: lotes reduzem de 10 para 3 sem perder os IDs ainda não processados',async()=>{
 const {processarQualificacaoResiliente}=await import('../src/estrategia-lote-core.mjs');
 const alvos=Array.from({length:2498},(_,i)=>({id:String(i+1)})),gravados=[],eventos=[];
 let max=0;
 const r=await processarQualificacaoResiliente({alvos,continuar:()=>true,solicitar:async b=>{max=Math.max(max,b.length);return b.length>3?{validos:[],recuperar:b.map(row=>({row,motivo:'LIMITE_SAIDA'}))}:{validos:b,recuperar:[]};},gravar:async x=>gravados.push(x.id),evento:t=>eventos.push(t)});
 assert.equal(max,10);assert.equal(r.ok,2498);assert.equal(r.restantes,0);assert.equal(new Set(gravados).size,2498);assert.ok(eventos.includes('reduzir'));assert.ok(!eventos.includes('circuito'));
});
test('MUPAC: cache local só reutiliza evidências idênticas com política vigente',async()=>{
 const {criarCacheMupac}=await import('../src/estrategia-lote-core.mjs');
 const {compilarPoliticaMupac,construirDecisaoMupac}=await import('../src/estrategia-core.mjs');
 const p=compilarPoliticaMupac({icp:'Indústrias',exclusoes:'Clientes atuais',objetivo:'Custos',oferta:'Projeto',personas:{A:'Diretora financeira',B:'Gerente',C:'Analista'}},{briefingId:'b',revisao:1,campanhaId:'C01'});
 const x=importarLote('profileUrl,nome,cargo,empresa,companyLinkedInUrl,industry\nhttps://www.linkedin.com/in/qa1/,Ana,Diretora financeira,Empresa QA,https://www.linkedin.com/company/empresa-qa/,Indústria\nhttps://www.linkedin.com/in/qa2/,Bia,Diretora financeira,Empresa QA,https://www.linkedin.com/company/empresa-qa/,Indústria\nhttps://www.linkedin.com/in/qa3/,Eva,Gerente,Empresa QA,https://www.linkedin.com/company/empresa-qa/,Indústria');
 const l=entradaLead(x.leads[0],'classificar_lote',x.header);
 const item=construirDecisaoMupac({id:l.id,q:'Q3',p:'P1',ec:['c1'],ep:['p1'],s:'SIM',f:'MEDIA',x:'',xt:'',j:'Conta e função compatíveis',h:'Investigar custos',l:''},l,p).item;
 const row=aplicarLote('classificar_lote',[x.leads[0]],{itens:[item]},x.header,p)[0],cache=criarCacheMupac([row],x.header,p);
 const b=cache.recuperar(x.leads[1]);assert.equal(b.id,x.leads[1].id);assert.equal(b.classificacao.classe,'A');assert.equal(b.classificacaoReutilizadaDe,row.id);assert.equal(b.baseAprovada,false);assert.deepEqual(b.originais,x.leads[1].originais);
 const generico=importarLote('profileUrl,nome,cargo,empresa,companyLinkedInUrl,industry\nhttps://www.linkedin.com/in/qag1/,Ana,Diretora,Empresa QA,https://www.linkedin.com/company/empresa-qa/,Indústria\nhttps://www.linkedin.com/in/qag2/,Bia,Diretora,Empresa QA,https://www.linkedin.com/company/empresa-qa/,Indústria');
 const lg=entradaLead(generico.leads[0],'classificar_lote',generico.header);
 const ig=construirDecisaoMupac({...item.avaliacao,id:lg.id,q:'Q3',p:'P1',ec:['c1'],ep:['p1'],s:'SIM',f:'MEDIA',x:'',xt:'',j:'Cargo genérico de decisão legada',h:'Diagnóstico',l:''},lg,p).item;
 const rg=aplicarLote('classificar_lote',[generico.leads[0]],{itens:[ig]},generico.header,p)[0];
 assert.equal(criarCacheMupac([rg],generico.header,p).recuperar(generico.leads[1]),null);
 assert.equal(cache.recuperar(x.leads[2]),null);assert.equal(criarCacheMupac([row],x.header,{...p,id:'outra-politica'}).recuperar(x.leads[1]),null);
});


test('MUPAC: preserva decisões legadas sucessivas e ordena prioridades sem score artificial',async()=>{
 const {historicoClassificacao,ordenarPrioridadeMupac}=await import('../src/estrategia-lote-core.mjs');
 const a={classe:'PENDENTE',justificativa:'Primeira decisão'},b={classe:'B',justificativa:'AF-1',versao:'ACR-Qualificacao-AF-1'};
 assert.deepEqual(historicoClassificacao({classificacaoAnterior:a,classificacao:b}),[a,b]);
 assert.deepEqual(historicoClassificacao({historicoClassificacoes:[a,b],classificacao:b}),[a,b]);
 const row=(id,classe,qualificacao_conta,confianca)=>({id,classificacao:{classe,qualificacao_conta,confianca}});
 const rows=[row('1','B','Q4','ALTA'),row('2','A','Q3','ALTA'),row('3','A','Q4','MEDIA'),row('4','A','Q4','ALTA'),row('5','C','Q4','ALTA')];
 assert.deepEqual(ordenarPrioridadeMupac(rows).map(r=>r.id),['4','3','2','1','5']);assert.equal(rows[0].id,'1');
});


test('MUPAC: preserva campos originais LH e não perde empresa coincidente com nome do perfil',async()=>{
 const {compilarPoliticaMupac,prepararQualificacaoCompacta,prepararGruposMupac,construirDecisaoMupac}=await import('../src/estrategia-core.mjs');
 const x=importarLote('profile_url;full_name;original_first_name;current_company;original_current_company;current_company_position;original_current_company_position;headline;location_name;email\nhttps://www.linkedin.com/in/qa-empresa/;Empresa QA;Empresa QA;Empresa QA;Empresa QA - Rede de Ensino;Diretor;Diretor Comercial;Diretor at Empresa QA;São Paulo;privado@example.org');
 const l=entradaLead(x.leads[0],'classificar_lote',x.header),c=prepararQualificacaoCompacta([l])[0];
 assert.deepEqual(c.refs.filter(r=>r.id.startsWith('c')).map(r=>r.texto),['Empresa QA','Empresa QA - Rede de Ensino']);
 assert.ok(c.refs.some(r=>r.texto==='Diretor Comercial'));
 assert.ok(!c.refs.some(r=>r.campo==='headline'||r.texto.includes('@example.org')));
 assert.equal(prepararGruposMupac([l],[c]).contas.length,1);
 const politica=compilarPoliticaMupac({icp:'Redes de ensino',exclusoes:'Ausência de dados disponíveis na conta não equivale a inviabilidade e não exclui a conta.',oferta:'Projeto consultivo',objetivo:'Conversão',personas:{A:'Diretor comercial',B:'CEO',C:'TI'}});
 const i={id:l.id,q:'Q3',p:'P1',ec:['c2'],ep:[c.refs.find(r=>r.texto==='Diretor Comercial').id],s:'SIM',f:'MEDIA',x:'',xt:'',j:'Rede e função compatíveis',h:'Diagnóstico',l:'Estrutura a confirmar'};
 assert.equal(construirDecisaoMupac(i,l,politica,c).item.classe,'A');
 const excl=construirDecisaoMupac({...i,q:'QX',s:'NAO',x:'X',xt:politica.criterios.X},l,politica,c);
 assert.ok(['EXCLUSAO_SEM_EVIDENCIA_ESPECIFICA','EXCLUSAO_SEM_CRITERIO'].includes(excl.motivo));
 const extra={...l,dados_conta:l.dados_conta+'\nsetor: Educação'},cc=prepararQualificacaoCompacta([extra])[0];
 assert.equal(construirDecisaoMupac({...i,q:'QX',ec:[cc.refs.find(r=>r.texto==='Educação').id],s:'NAO',x:'X',xt:politica.criterios.X},extra,politica,cc).motivo,'EXCLUSAO_SEM_CRITERIO');
});


test('MUPAC: fila contínua ocupa a vaga livre sem esperar lote lento',async()=>{
 const {processarQualificacaoResiliente}=await import('../src/estrategia-lote-core.mjs');
 const alvos=Array.from({length:40},(_,i)=>({id:String(i+1)})),iniciados=[],gravados=[],telemetria=[];
 let liberar;const lento=new Promise(r=>liberar=r);
 const operacao=processarQualificacaoResiliente({alvos,continuar:()=>true,solicitar:async b=>{iniciados.push(b[0].id);if(b[0].id==='11')await lento;return {validos:b,recuperar:[]};},gravar:async r=>gravados.push(r.id),atividade:d=>telemetria.push(d)});
 await new Promise(r=>setImmediate(r));assert.deepEqual(iniciados,['1','11','21','31']);assert.equal(gravados.length,30);liberar();
 assert.equal((await operacao).ok,40);assert.equal(new Set(gravados).size,40);assert.ok(telemetria.every(x=>x.ativos>=0&&x.ativos<=2));assert.equal(telemetria.at(-1).ativos,0);
});
test('MUPAC: pausa preserva lotes ativos e não inicia novos',async()=>{
 const {processarQualificacaoResiliente}=await import('../src/estrategia-lote-core.mjs');
 const alvos=Array.from({length:40},(_,i)=>({id:String(i+1)})),iniciados=[],gravados=[];
 let ativo=true,liberar;const bloqueio=new Promise(r=>liberar=r);
 const operacao=processarQualificacaoResiliente({alvos,continuar:()=>ativo,solicitar:async b=>{iniciados.push(b[0].id);await bloqueio;return {validos:b,recuperar:[]};},gravar:async r=>gravados.push(r.id)});
 ativo=false;liberar();const r=await operacao;assert.equal(r.ok,20);assert.equal(r.restantes,20);assert.equal(r.interrompido,true);assert.deepEqual(iniciados,['1','11']);
});


test('protocolo editorial compacto: sete IDs, LIKE automático, conteúdo e condições válidos',async()=>{
 const {recuperarTextosMensagens}=await import('../src/estrategia-core.mjs');
 const {separarMensagensParciais}=await import('../src/estrategia-lote-core.mjs');
 const x=fixture(),r=aprovarClassificacao({...x.leads[0],classificacao:{classe:'A',justificativa:'Diretora',score:''}}),l=entradaLead(r,'mensagens_lote',x.header);
 const textos={'MSG-LIKE':'','MSG-CONECTA':'Ana,\n\nGostaria de trocar experiências sobre gestão industrial.','MSG-01':'Ana,\n\nObrigada pela conexão!\n\nComo vocês medem os custos?','MSG-02':'Ana,\n\nMedir perdas pode ajudar a direcionar melhorias.\n\nComo acompanham o processo?','MSG-03':'Ana,\n\nUma perda recorrente pode afetar a margem.\n\nComo medem esse impacto?','MSG-04':'Ana,\n\nIntegrar os indicadores pode facilitar a decisão.\n\nFaz sentido avaliar essa abordagem?','MSG-05':'Ana,\n\nPodemos conversar sobre os indicadores e avaliar se há potencial de melhoria?'};
 const a=recuperarTextosMensagens({itens:[{id:l.id,textos}]},[l]);assert.equal(a.falhas.length,0);assert.equal(a.itens.length,1);assert.equal(a.itens[0].mensagens[0].estado,'nao_aplicavel');assert.equal(a.itens[0].mensagens[1].texto,textos['MSG-CONECTA']);assert.equal(validarResultadoLote('mensagens_lote',a,[l]),true);
 const b=separarMensagensParciais([r],{conteudo:{itens:a.itens},falhas:[]},x.header);assert.equal(b.validos.length,1);assert.equal(b.validos[0].mensagens.length,7);
 assert.equal(recuperarTextosMensagens({itens:[{id:l.id,textos:{...textos,'MSG-LIKE':'Ana,\n\nObrigada pela curtida.'}}]},[l]).falhas[0].motivo,'LIKE_SEM_INTERACAO');
 assert.equal(recuperarTextosMensagens({itens:[{id:l.id,textos:{...textos,'MSG-03':'Ana,\n\nTexto incompleto.'}}]},[l]).falhas[0].motivo,'REVISAO_REDACAO');
 assert.equal(separarMensagensParciais([r],{conteudo:{itens:[]},falhas:[{id:r.id,motivo:'LIMITE_SAIDA'}]},x.header).recuperar[0].row.id,r.id);
 assert.throws(()=>separarMensagensParciais([r],{conteudo:{itens:[]},falhas:[{id:'999',motivo:'LIMITE_SAIDA'}]},x.header));
});
test('geração individual: cinco exemplos e 194 sequências, recuperação não aumenta lote nem repete resultados válidos',async()=>{
 const {processarQualificacaoResiliente}=await import('../src/estrategia-lote-core.mjs');
 for(const total of [5,194]){const alvos=Array.from({length:total},(_,i)=>({id:String(i+1)})),vistos=new Map(),gravados=[];
 const r=await processarQualificacaoResiliente({alvos,n:1,continuar:()=>true,solicitar:async b=>{assert.equal(b.length,1);const x=b[0],n=(vistos.get(x.id)||0)+1;vistos.set(x.id,n);return x.id==='3'&&n===1?{validos:[],recuperar:[{row:x,motivo:'LIMITE_SAIDA'}]}:{validos:b,recuperar:[]};},gravar:async x=>gravados.push(x.id)});
 assert.equal(r.ok,total);assert.equal(new Set(gravados).size,total);assert.equal(vistos.get('3'),2);assert.ok([...vistos].every(([id,n])=>n===(id==='3'?2:1)));}
});
test('MUPAC: proteção de confiança, cargo genérico e força da conta, sem reescrever histórico',async()=>{
 const {compilarPoliticaMupac,construirDecisaoMupac,recuperarMupac,motivosRevisaoMupac}=await import('../src/estrategia-core.mjs');
 const l={id:'2',nome:'Ana',empresa:'Empresa QA',cargo:'Diretora',dados_conta:'',dados_profissional:'',contexto:''};
 const politica=compilarPoliticaMupac({icp:'Indústrias',exclusoes:'Clientes atuais',objetivo:'Custos',oferta:'Projeto',personas:{A:'Diretora financeira',B:'CEO',C:'TI'}});
 const i={id:'2',q:'Q4',p:'P1',ec:['c1'],ep:['p1'],s:'SIM',f:'BAIXA',x:'',xt:'',j:'Potencial',h:'Diagnóstico',l:''};
 assert.equal(construirDecisaoMupac(i,l,politica).item.classe,'A');assert.equal(motivosRevisaoMupac(i,l).length,3);
 const r=recuperarMupac({itens:[i]},[l],politica,undefined,true);assert.equal(r.falhas.length,0);assert.equal(r.itens[0].classe,'D');assert.equal(i.q,'Q4');assert.equal(i.p,'P1');
 const especifico={...l,cargo:'Diretora financeira',dados_conta:'setor: Indústria'};const ok=recuperarMupac({itens:[{...i,f:'MEDIA'}]},[especifico],politica,undefined,true);assert.equal(ok.itens[0].classe,'A');
});


test('editorial v3: capitalização, acentuação e formatação não descartam textos da mesma identidade',async()=>{
 const {nomeEditorial,normalizarTextoEditorial,problemasRedacaoMensagem}=await import('../src/estrategia-core.mjs');
 const l={id:'980',nome:'Livia Ferreira',primeiro_nome:'livia'};
 assert.equal(nomeEditorial(l),'Livia');assert.equal(nomeEditorial({...l,primeiro_nome:'lívia'}),'Lívia');
 for(const nome of ['livia','LIVIA','Livia','Lívia']){
  const t=normalizarTextoEditorial(l,nome+',  \r\nObrigada pela conexão!\r\n\r\nComo acompanham as matrículas?');
  assert.deepEqual(problemasRedacaoMensagem(l,{id:'MSG-01',estado:'rascunho',texto:t}),[]);
  assert.ok(/^L[íi]via,\n\n/.test(t));
 }
 const t=normalizarTextoEditorial(l,'Maria,\n\nObrigada pela conexão!\n\nComo acompanham as matrículas?');
 assert.ok(problemasRedacaoMensagem(l,{id:'MSG-01',estado:'rascunho',texto:t}).length);
 assert.equal(l.primeiro_nome,'livia');
});
test('editorial v3: checkpoint por mensagem, LIKE sem IA e reparo exclusivo sem sobrescrever textos válidos',async()=>{
 const {prepararReparoEditorial,conciliarReparoEditorial,schemaTextosEditoriais,compactarLeadEditorial}=await import('../src/estrategia-core.mjs');
 const {separarMensagensParciais,sequenciaCompleta}=await import('../src/estrategia-lote-core.mjs');
 const x=fixture(),r=aprovarClassificacao({...x.leads[0],classificacao:{classe:'A',justificativa:'Diretora',score:''}}),l=entradaLead(r,'mensagens_lote',x.header);
 const nome=l.nome.split(' ')[0],saudacao=nome+',\n\n';
 const textos={'MSG-CONECTA':saudacao+'Será um prazer me conectar e trocar experiências sobre gestão industrial.','MSG-01':saudacao+'Obrigada pela conexão!\n\nComo vocês medem os custos?','MSG-02':saudacao+'Medir perdas pode ajudar a direcionar melhorias.\n\nComo acompanham o processo?','MSG-03':saudacao+'Uma perda recorrente pode afetar a margem.\n\nComo medem esse impacto?','MSG-04':saudacao+'Integrar os indicadores pode facilitar a decisão.\n\nFaz sentido avaliar essa abordagem?','MSG-05':saudacao+'Podemos conversar sobre os indicadores e avaliar se há potencial de melhoria?'};
 assert.equal(prepararReparoEditorial(l).gerar.length,6);
 const parcial=conciliarReparoEditorial({itens:[{id:l.id,textos:{...textos,'MSG-03':saudacao+'Texto sem pergunta.'}}]},l);
 assert.deepEqual(parcial.gerar,['MSG-03']);
 assert.equal(parcial.mensagens.filter(m=>m.estado==='rascunho').length,5);
 assert.equal(parcial.mensagens[0].estado,'nao_aplicavel');
 const p=separarMensagensParciais([r],{conteudo:{itens:[]},falhas:[{id:l.id,motivo:'REVISAO_REDACAO',mensagens:parcial.mensagens,problemas:parcial.problemas}]},x.header);
 assert.equal(sequenciaCompleta({...r,mensagens:p.parcial}),false);
 assert.deepEqual(prepararReparoEditorial(l,p.parcial).gerar,['MSG-03']);
 assert.deepEqual(schemaTextosEditoriais(['MSG-03']).properties.itens.items.properties.textos.required,['MSG-03']);
 const final=conciliarReparoEditorial({itens:[{id:l.id,textos:{'MSG-03':textos['MSG-03'],'MSG-01':'Não sobrescrever'}}]},l,p.parcial);
 assert.equal(final.gerar.length,0);
 assert.equal(final.mensagens.find(m=>m.id==='MSG-01').texto,textos['MSG-01']);
 assert.ok(sequenciaCompleta({...r,mensagens:final.mensagens}));
 assert.deepEqual(conciliarReparoEditorial({itens:[{id:'999',textos}]},l,p.parcial).gerar,['MSG-03']);
 const c=compactarLeadEditorial({...l,contexto:'Setor: indústria\nFunção: gestão\nSetor: indústria',dados_conta:'Setor: indústria'});
 assert.equal(c.contexto,'Função: gestão');
 const conexao=final.mensagens.map(m=>m.id==='MSG-CONECTA'?{...m,texto:'',estado:'pendente'}:m);
 assert.deepEqual(prepararReparoEditorial(l,conexao).gerar,['MSG-CONECTA']);
});


test('central operacional: 2498 importados, 164 aprovados, cinco completos; somente cinco na auditoria',async()=>{
 const {painelOperacional,leadsParaEtapa,assinaturaAmostra,indicadoresLote}=await import('../src/estrategia-lote-core.mjs');
 const rows=Array.from({length:2498},(_,i)=>({id:String(i+2),perfil:'p'+i,nome:'Pessoa '+i,empresa:'Conta '+i,cargo:'Diretor',classificacao:{classe:i<164?'A':'E',justificativa:'QA'},baseAprovada:i<164,mensagens:i<5?MSG_IDS.map(id=>({id,texto:id==='MSG-LIKE'?'':'Texto '+id+' '+i,estado:id==='MSG-LIKE'?'nao_aplicavel':'rascunho',condicao:'QA'})):null}));
 const ids=rows.slice(0,5).map(r=>r.id),meta={amostra:{ids}};
 const antes=painelOperacional(rows,meta);assert.equal(antes.base,164);assert.equal(antes.completos,5);assert.equal(antes.faltam,159);assert.equal(antes.proxima,'aprovar_amostra');assert.equal(antes.qualidade.total,30);
 assert.equal(leadsParaEtapa(rows,'auditoria',meta).length,5);assert.equal(leadsParaEtapa(rows,'mensagens',meta).length,5);assert.equal(leadsParaEtapa(rows,'abc',meta).length,2498);assert.equal(leadsParaEtapa(rows,'producao',meta).length,0);
 meta.amostra.aprovacao={autor:'g',assinatura:assinaturaAmostra(rows,ids)};
 assert.equal(painelOperacional(rows,meta).proxima,'gerar_restantes');assert.equal(leadsParaEtapa(rows,'mensagens',meta).length,164);
 const pequena=rows.slice(0,5);assert.equal(painelOperacional(pequena,meta).proxima,'auditar');
 for(const r of pequena)r.auditoria={estado:'apto',problemas:[]};
 assert.equal(painelOperacional(pequena,meta).proxima,'aprovar_mensagens');
 pequena[0].auditoria={estado:'revisar',problemas:['M1']};assert.equal(painelOperacional(pequena,meta).proxima,'corrigir');
 pequena[0].auditoria={estado:'apto',problemas:[]};for(const r of pequena)r.aprovacao={autor:'g'};
 assert.equal(painelOperacional(pequena,meta).proxima,'exportar');assert.equal(leadsParaEtapa(pequena,'producao',meta).length,5);
 const fora={...pequena[0],id:'99999',baseAprovada:false,classificacao:{classe:'E'}};
 assert.equal(indicadoresLote([...pequena,fora]).gerados,5);
 assert.equal(leadsParaEtapa([...pequena,fora],'auditoria',meta).length,5);
});

test('central unificada mantém amostra e exige a base integral; XLSX contém as mensagens reais',async()=>{
 const {estadoCentralUnificada,planoQualidadeAutomatica,mesclarQualidadeAutomatica,exportarABCExcel,assinaturaAmostra,amostraAprovada}=await import('../src/estrategia-lote-core.mjs');
 const {MSG_IDS,problemasReparoEditorial}=await import('../src/estrategia-core.mjs');
 const criar=(id,nome,empresa,tema)=>({id,nome,empresa,cargo:'Diretor',perfil:'https://www.linkedin.com/in/qa-'+id,originais:[nome,empresa,'Diretor'],contexto:'',interacao:'',baseAprovada:true,classificacao:{classe:'A',justificativa:'Teste'},auditoria:{estado:'apto',problemas:[]},mensagens:MSG_IDS.map(k=>({id:k,estado:k==='MSG-LIKE'?'nao_aplicavel':'rascunho',texto:k==='MSG-LIKE'?'':nome+',\n\n'+(k==='MSG-01'?'Obrigada pela conexão.\n\n':'')+(k==='MSG-CONECTA'?'Prazer em conhecer '+tema+'.':'Como vocês acompanham '+tema+' '+k+'?'),condicao:'Conferir'}))});
 const a=criar('2','Ana','Alfa','estoques'),b=criar('3','Bia','Beta','matrículas');
 b.auditoria={estado:'revisar',problemas:['MSG-05: convite genérico']};
 const meta={header:['Nome','Empresa','Cargo'],amostra:{ids:['2','3']}};meta.amostra.aprovacao={autor:'g',assinatura:assinaturaAmostra([a,b],meta.amostra.ids)};
 const p=planoQualidadeAutomatica([a,b],meta.amostra.ids);assert.equal(p.length,1);assert.deepEqual(p[0].problemas.map(x=>x.id),['MSG-05']);assert.ok(problemasReparoEditorial(p[0].problemas,['MSG-05'])[0].erros.some(x=>x.startsWith('Texto anterior:')));
 assert.equal(estadoCentralUnificada([a,b],meta).proxima,'qualidade');assert.throws(()=>exportarABCExcel(meta,[a,b]));
 const novas=b.mensagens.map(m=>m.id==='MSG-05'?{...m,texto:'Bia,\n\nPodemos conversar sobre matrículas e indicadores?'}:m),r=mesclarQualidadeAutomatica(b,novas,['MSG-05']);assert.deepEqual(r.mensagens.filter(m=>m.id!=='MSG-05'),b.mensagens.filter(m=>m.id!=='MSG-05'));
 r.auditoria={estado:'apto',problemas:[]};r.reparoAmostra={original:b.mensagens,atual:JSON.stringify(r.mensagens)};assert.equal(amostraAprovada([a,r],meta.amostra),true);
 assert.equal(estadoCentralUnificada([a,r],meta).proxima,'aprovar');
 const aprovados=[a,r].map(x=>({...x,aprovacao:{autor:'g'}}));const excel=exportarABCExcel(meta,aprovados);assert.equal(new DataView(excel.buffer).getUint32(0,true),0x04034b50);const raw=new TextDecoder().decode(excel);assert.ok(raw.includes('ABC - Mensagens'));assert.ok(raw.includes('Podemos conversar sobre matrículas e indicadores?'));assert.ok(raw.includes('MSG-05'));assert.ok(raw.includes('MSG-CONECTA'));
 r.mensagens=r.mensagens.map(m=>m.id==='MSG-05'?{...m,texto:'Bia,\n\nOutra edição?'}:m);assert.equal(amostraAprovada([a,r],meta.amostra),false);
});


test('inteligência de conteúdo ACR alcança oito canais e protocolo compacto',async()=>{
 const m=await import('../src/estrategia-core.mjs');
 for(const canal of Object.keys(m.PROMPTS_CANAL_COMERCIAL)){const p=m.promptCanalComercial(canal);assert.ok(p.includes(m.PROMPT_INTELIGENCIA_CONTEUDO));assert.match(p,/FACT, HOOK, EVIDENCE, INSIGHT, BRIDGE, REFRAME, SOLUTION, ACTION/);assert.match(p,/Personalização intelectual/);}
 assert.ok(m.PROMPT_EDITORIAL_COMPACTO.includes(m.PROMPT_INTELIGENCIA_CONTEUDO));assert.ok(m.PROMPT_MENSAGENS_TEXTOS.includes(m.PROMPT_INTELIGENCIA_CONTEUDO));assert.match(m.PROMPT_EDITORIAL_COMPACTO,/exatamente as chaves solicitadas em gerar/);assert.match(m.PROMPT_AUDITORIA_INTELIGENCIA,/ID exato/);assert.match(m.promptCanalComercial('email'),/E1 educativo/);assert.match(m.promptCanalComercial('whatsapp'),/W1 contexto/);assert.match(m.promptCanalComercial('post'),/IMPACTO 2500/);
});
test('evidências compactas não promovem hipótese, não truncam e respeitam limite',async()=>{
 const {compactarEvidenciasConteudo}=await import('../src/estrategia-core.mjs');
 const fato={categoria:'fato',tipo:'fato',tema:'indicador',texto:'Dado documentado',evidencias:[{trecho:'Trecho literal'}]};const fontes=[{titulo:'Ata validada',itens:[fato,{...fato},{...fato,tipo:'hipotese',texto:'Não confirmado'},{...fato,texto:'Sem fonte',evidencias:[]},{...fato,texto:'x'.repeat(901)},{...fato,texto:'Outro fato'}]}];const r=compactarEvidenciasConteudo(fontes);assert.deepEqual(r.map(x=>x.texto),['Dado documentado','Outro fato']);assert.equal(r[0].trecho,'Trecho literal');assert.equal(compactarEvidenciasConteudo(fontes,10).length,0);assert.ok(JSON.stringify(r).length<=3200);assert.deepEqual(compactarEvidenciasConteudo(null),[]);
});

test('memória editorial usa somente briefing, plano e revisão corretos; anterior primeiro',async()=>{
 const {contextoHistoricoEditorial,fontesHistoriasEditorial,PROMPT_HISTORIAS_ACR}=await import('../src/estrategia-core.mjs');
 const b={id:'b',revisao:57,conteudo:{campanha_id:'C01'}};
 const mk=(id,texto,extra={})=>({tipo:'post',estado:'rascunho',revisao:57,conteudo:{editorial_v:1,editorial_tipo:'post',briefing_id:'b',campanha_id:'C01',plano_id:'p',post_id:id,texto,...extra}});
 const r=contextoHistoricoEditorial([mk('POST-01','primeiro'),mk('POST-02','segundo atualizado'),mk('POST-02','antigo'),mk('POST-03','atual'),mk('POST-04','outro plano',{plano_id:'q'}),mk('POST-05','outro briefing',{briefing_id:'x'})],b,'p','POST-03');
 assert.deepEqual(r.map(x=>x.texto),['segundo atualizado','primeiro']);
 assert.equal(fontesHistoriasEditorial({url:'javascript:alert(1)',publicacao:'2026-01-01',resumo:'fato'}),'');
 assert.equal(fontesHistoriasEditorial({url:'https://example.org',publicacao:'2026-02-30',resumo:'fato'}),'');
 assert.match(fontesHistoriasEditorial({url:'https://example.org/fato',publicacao:'2020-01-01',resumo:'capacidade prevista',titulo:'História'}),/Evidência a conferir: capacidade prevista/);
 assert.match(PROMPT_HISTORIAS_ACR,/históricas/);assert.match(PROMPT_HISTORIAS_ACR,/capacidade de projeto/);
});

test('MUPAC 2: contexto enriquecido, prioridade condicional, liberação independente',async()=>{
 const {classeMupac,compilarPoliticaMupac,construirDecisaoMupac,prepararQualificacaoCompacta}=await import('../src/estrategia-core.mjs');
 const {entradaLead,liberacaoOperacional,registrarLiberacaoOperacional,prontoParaProducao}=await import('../src/estrategia-lote-core.mjs');
 const h=['profile_url','full_name','current_company','current_company_position','C01_SEGMENTO_INDUSTRIAL','ERP_MAPA_STATUS_EVIDENCIA','C01_PERSONA','C01_CLASSIFICACAO_POTENCIAL','C01_PENDENCIAS'];
 const v=['https://www.linkedin.com/in/teste-qa/','Pessoa QA','Indústria QA','Diretora financeira','Indústria química','Hipótese de perfil','Direção financeira','A','Confirmar compatibilidade'];
 const r={id:'1',nome:v[1],empresa:v[2],cargo:v[3],originais:v};
 const l=entradaLead({...r,campanhaId:'C01'},'classificar_lote',h);assert.ok(l.dados_conta.includes('Indústria química'));assert.ok(l.dados_conta.includes('Hipótese de perfil'));assert.ok(l.dados_profissional.includes('Direção financeira'));assert.ok(!l.dados_profissional.includes('CLASSIFICACAO_POTENCIAL'));assert.deepEqual(r.originais,v);
 assert.equal(classeMupac('Q2','P1',true),'A');assert.equal(classeMupac('Q2','P1',false),'D');assert.equal(classeMupac('Q1','P1',false),'D');assert.equal(classeMupac('QX','P1',false),'F');
 const politica=compilarPoliticaMupac({icp:'Indústrias; validar compatibilidade',exclusoes:'Clientes atuais',objetivo:'Custos',oferta:'Projeto',personas:{A:'Diretora financeira',B:'Gerente',C:'Analista'}});
 const refs=prepararQualificacaoCompacta([l])[0].refs;
 const i={id:'1',q:'Q2',p:'P1',ec:[refs.find(x=>x.texto==='Indústria química').id],ep:['p1'],s:'SIM',f:'BAIXA',x:'',xt:'',j:'Potencial financeiro',h:'Investigar custos',l:'Validar compatibilidade'};
 const item=construirDecisaoMupac(i,l,politica).item;assert.equal(item.classe,'A');assert.equal(item.liberacao,'PENDENTE');assert.equal(construirDecisaoMupac({...i,ec:['c1']},l,politica).item.classe,'D');
 const row={...r,classificacao:{...item,versao:item.motor},baseAprovada:true};assert.equal(liberacaoOperacional(row),'PENDENTE');assert.equal(prontoParaProducao(row),false);assert.throws(()=>registrarLiberacaoOperacional(row,{autor:'g',evidencia:''}));
 const lib=registrarLiberacaoOperacional(row,{autor:'g',evidencia:'Fonte, data e requisitos verificados'});assert.equal(liberacaoOperacional(lib),'LIBERADA');assert.equal(liberacaoOperacional({...lib,classificacao:{...lib.classificacao,justificativa:'Nova decisão'}}),'PENDENTE');assert.equal(liberacaoOperacional(registrarLiberacaoOperacional(lib,{autor:'g',evidencia:'Requisito revogado',liberar:false})),'PENDENTE');
});

test('MUPAC 2: potencial pendente é rascunho; exportação LH inclui somente liberado',async()=>{
 const {exportarCamposLH,exportarRascunhosABC,aptoEditorial,prontoParaProducao,registrarLiberacaoOperacional}=await import('../src/estrategia-lote-core.mjs');
 const {MSG_IDS,VERSAO_MUPAC}=await import('../src/estrategia-core.mjs');
 const a={id:'1',nome:'Ana QA',empresa:'Indústria QA',cargo:'Diretora financeira',perfil:'https://www.linkedin.com/in/qa-ana/',originais:['qa'],classificacao:{classe:'A',motor:VERSAO_MUPAC,versao:VERSAO_MUPAC,politica_id:'b',justificativa:'Aderência funcional',score:''},baseAprovada:true,mensagens:MSG_IDS.map(id=>({id,estado:id==='MSG-LIKE'?'nao_aplicavel':'rascunho',texto:id==='MSG-LIKE'?'':'Ana,\n\nPodemos avaliar um indicador relevante?',condicao:'Condição de uso conforme etapa.'})),auditoria:{estado:'apto',problemas:[]},aprovacao:{autor:'qa'}};
 const b={...a,id:'2',perfil:'https://www.linkedin.com/in/qa-pendente/',originais:['pending']};const lib={...registrarLiberacaoOperacional(a,{autor:'qa',evidencia:'Requisitos confirmados'}),aprovacao:{autor:'qa'}};
 assert.ok(aptoEditorial(b));assert.equal(prontoParaProducao(b),false);assert.ok(prontoParaProducao(lib));
 const csv=exportarCamposLH([lib,b]);assert.ok(csv.includes(lib.perfil));assert.ok(!csv.includes(b.perfil));assert.ok(exportarRascunhosABC({header:['id']},[lib,b]).includes('RASCUNHO - NAO ENVIAR'));
});

test('Ficha mestre é derivada da classificação e preserva histórico de material sem IA',async()=>{
 const {fichaMestreLote,historicoMateriaisLote,entradaLead}=await import('../src/estrategia-lote-core.mjs');
 const h=['profile_url','full_name','current_company','current_company_position'];
 const r={id:'2',perfil:'https://www.linkedin.com/in/qa/',nome:'Ana QA',primeiro_nome:'Ana',empresa:'Indústria QA',cargo:'Controller industrial',contexto:'',interacao:'',originais:['https://www.linkedin.com/in/qa/','Ana QA','Indústria QA','Controller industrial'],classificacao:{classe:'A',motor:'MUPAC-2',versao:'MUPAC-2',justificativa:'Responsabilidade pertinente',evidencias:['Controller industrial'],hipotese_abordagem:'Investigar margem',limites:'Confirmar tecnologia'},mensagens:[{id:'MSG-01',texto:'Histórico'}]};
 const escopo={tenant_id:'t',briefing_id:'b',campanha_id:'C01',revisao:1};
 const f=fichaMestreLote(r,h,escopo,{retornos:[{data:'2026-01-01',resultados:[{id:'2',perfil:r.perfil,campos:[{campo:'replied_message_1_text',valor:'Não quero contato'}]}],revisaoRespostas:{'2':{classe:'negativa'}}}]});
 assert.ok(f);assert.equal(f.historico.resposta,'negativa');assert.equal(f.decisao.liberacao,'PENDENTE');assert.equal(f.evidencias[0].campo,'cargo');assert.equal(entradaLead({...r,fichaMestre:f},'mensagens_lote',h).ficha_mestre.escopo.briefing_id,'b');assert.equal(historicoMateriaisLote(r)[0].mensagens[0].texto,'Histórico');
});

test('Campos enriquecidos pertencem à campanha ativa, sem reutilizar persona ou pendência de outra tese',()=>{const csv='profile_url;nome;empresa;cargo;C01_PERSONA;C01_PENDENCIAS;C02_PERSONA;C02_PENDENCIAS;ERP_MAPA_STATUS_EVIDENCIA;C02_CLASSIFICACAO_POTENCIAL\nhttps://www.linkedin.com/in/qa/;Ana QA;Indústria QA;Controller;Persona C01;Pendência C01;Persona C02;Pendência C02;ERP documentado;A';const x=importarLote(csv,'C02'),r=x.leads[0],l=entradaLead(r,'classificar_lote',x.header);assert.match(l.dados_profissional,/Persona C02/);assert.doesNotMatch(l.dados_profissional,/Persona C01|CLASSIFICACAO/);assert.match(l.dados_conta,/Pendência C02/);assert.doesNotMatch(l.dados_conta,/Pendência C01/);assert.match(l.dados_conta,/ERP documentado/);assert.equal(r.originais[4],'Persona C01');const sem=entradaLead({...r,campanhaId:''},'classificar_lote',x.header);assert.doesNotMatch(sem.dados_profissional,/Persona C0/);assert.match(sem.dados_conta,/ERP documentado/);});


test('classificação parcial de 965/966 não bloqueia 479 A/B/C nem inclui registro pendente',async()=>{
 const {estadoCentralUnificada,classificacaoAtual,aprovarClassificacao,selecionarAmostra}=await import('../src/estrategia-lote-core.mjs');
 const rows=Array.from({length:966},(_,i)=>({id:String(i+2),linha:i+2,nome:'Pessoa '+i,empresa:'Empresa '+i,cargo:'Diretor',perfil:'https://www.linkedin.com/in/qa-'+i,originais:['Pessoa '+i],baseAprovada:false,...(i<965?{classificacao:{classe:i<479?'A':'D',origem:'humana',justificativa:'Evidência de teste'}}:{})}));
 const meta={header:['Nome'],campanhaId:'C01',briefingId:'b',revisao:1,importacao:{autor:'g'}};
 const s=estadoCentralUnificada(rows,meta);assert.equal(s.m.semClassificacao,1);assert.equal(s.elegiveis,479);assert.equal(s.proxima,'publico');
 const aprovadas=rows.map(r=>classificacaoAtual(r)&&['A','B','C'].includes(r.classificacao?.classe)?aprovarClassificacao(r):r);assert.equal(estadoCentralUnificada(aprovadas,meta).proxima,'amostra');assert.equal(estadoCentralUnificada(aprovadas,meta).m.base,479);assert.equal(aprovadas[965],rows[965]);assert.equal(selecionarAmostra(aprovadas).length,5);assert.ok(!selecionarAmostra(aprovadas).includes(rows[965].id));
 assert.throws(()=>exportarLote(meta,aprovadas,'af'));assert.equal(exportarLote(meta,aprovadas.filter(classificacaoAtual),'af').trim().split('\r\n').length,966);assert.equal(exportarLote(meta,aprovadas,'abc').trim().split('\r\n').length,480);
 assert.equal(estadoCentralUnificada([rows[965]],meta).proxima,'classificar');assert.equal(estadoCentralUnificada([rows[600]],meta).proxima,'sem_publico');
 const recuperado={...rows[965],classificacao:{classe:'B',origem:'humana',justificativa:'Nova evidência de teste'}};assert.equal(estadoCentralUnificada([...aprovadas.slice(0,-1),recuperado],meta).proxima,'publico');assert.equal(estadoCentralUnificada([...aprovadas.slice(0,-1),recuperado],meta).m.base,479);
});


test('editorial individual: recupera M3–M5 sem ecoar ID, mantém identidade e checkpoints',async()=>{
 const {schemaTextosEditoriaisIndividuais,PROMPT_EDITORIAL_INDIVIDUAL,conciliarTextosEditoriaisIndividuais,prepararReparoEditorial,conciliarReparoEditorial}=await import('../src/estrategia-core.mjs');
 const lead={id:'918',nome:'Ana Teste',primeiro_nome:'Ana',empresa:'Empresa QA',cargo:'Diretora',interacao:''};
 const textos={'MSG-CONECTA':'Ana,\n\nSerá um prazer trocar experiências sobre gestão industrial.','MSG-01':'Ana,\n\nObrigada pela conexão!\n\nComo vocês medem os custos?','MSG-02':'Ana,\n\nMedir perdas pode orientar melhorias.\n\nComo acompanham esse processo?','MSG-03':'Ana,\n\nPerdas recorrentes podem afetar a margem.\n\nComo avaliam esse impacto?','MSG-04':'Ana,\n\nIntegrar indicadores pode facilitar decisões.\n\nFaz sentido avaliar essa abordagem?','MSG-05':'Ana,\n\nPodemos conversar sobre os indicadores de custo?'};
 const parcial=conciliarReparoEditorial({itens:[{id:lead.id,textos:Object.fromEntries(Object.entries(textos).slice(0,3))}]},lead);const ids=['MSG-03','MSG-04','MSG-05'];assert.deepEqual(parcial.gerar,ids);
 const schema=schemaTextosEditoriaisIndividuais(ids);assert.deepEqual(schema.required,['textos']);assert.deepEqual(schema.properties.textos.required,ids);assert.equal(schema.additionalProperties,false);assert.equal(schema.properties.textos.additionalProperties,false);assert.ok(!JSON.stringify(schema).includes('918'));assert.match(PROMPT_EDITORIAL_INDIVIDUAL,/devolva exclusivamente \{textos:/);assert.doesNotMatch(PROMPT_EDITORIAL_INDIVIDUAL,/devolva exclusivamente \{itens:/);
 const retorno={textos:Object.fromEntries(ids.map(id=>[id,textos[id]]))};const ok=conciliarTextosEditoriaisIndividuais(retorno,lead,parcial.mensagens,ids);assert.ok(ok.formatoValido);assert.deepEqual(ok.gerar,[]);assert.deepEqual(ok.mensagens.filter(m=>['MSG-CONECTA','MSG-01','MSG-02'].includes(m.id)),parcial.mensagens.filter(m=>['MSG-CONECTA','MSG-01','MSG-02'].includes(m.id)));
 for(const raw of [{itens:[]},{itens:[{id:'999',textos}]},{id:'999',textos:retorno.textos},null,{textos:[]}]){const z=conciliarTextosEditoriaisIndividuais(raw,lead,parcial.mensagens,ids);assert.equal(z.formatoValido,false);assert.deepEqual(z.gerar,ids);}
 const wrong=conciliarTextosEditoriaisIndividuais({textos:{...retorno.textos,'MSG-03':textos['MSG-03'].replace('Ana,','Bia,')}},lead,parcial.mensagens,ids);assert.deepEqual(wrong.gerar,['MSG-03']);
 const extra=conciliarTextosEditoriaisIndividuais({textos:{...retorno.textos,'MSG-01':'Não alterar'}},lead,parcial.mensagens,ids);assert.equal(extra.mensagens.find(m=>m.id==='MSG-01').texto,textos['MSG-01']);
 const um=conciliarTextosEditoriaisIndividuais(retorno,lead,parcial.mensagens,['MSG-03']);assert.deepEqual(um.gerar,['MSG-04','MSG-05']);
});


test('PERF: agrupa somente contas com identidade e evidências idênticas sem alterar leads',async()=>{
 const {agruparFilaMupac}=await import('../src/estrategia-lote-core.mjs');
 const {prepararQualificacaoCompacta,prepararGruposMupac}=await import('../src/estrategia-core.mjs');
 const header='profileUrl,nome,cargo,empresa,companyLinkedInUrl,industry';
 const linhas=Array.from({length:20},(_,i)=>'https://www.linkedin.com/in/perf'+i+'/,Pessoa '+i+',Cargo '+i+',Empresa '+(i%10)+',https://www.linkedin.com/company/perf'+(i%10)+'/,'+(i===19?'Comércio':'Indústria'));
 const x=importarLote([header,...linhas].join('\n')),antes=JSON.stringify(x.leads),agrupados=agruparFilaMupac(x.leads,x.header);
 assert.equal(JSON.stringify(x.leads),antes);assert.deepEqual(agrupados.map(r=>r.id).sort(),x.leads.map(r=>r.id).sort());
 const contas=(rows)=>{let n=0;for(let i=0;i<rows.length;i+=10){const entrada=rows.slice(i,i+10).map(r=>entradaLead(r,'classificar_lote',x.header));n+=prepararGruposMupac(entrada,prepararQualificacaoCompacta(entrada)).contas.length;}return n;};
 assert.equal(contas(x.leads),20);assert.ok(contas(agrupados)<20);
 const incerto=importarLote(header+'\nhttps://www.linkedin.com/in/qa-x/,Ana,Cargo,Homônimo,,Indústria\nhttps://www.linkedin.com/in/qa-y/,Bia,Cargo,Outro,,Indústria\nhttps://www.linkedin.com/in/qa-z/,Eva,Cargo,Homônimo,,Indústria');
 assert.deepEqual(agruparFilaMupac(incerto.leads,incerto.header),incerto.leads);
 console.log('IAD_PERF_CONTA '+JSON.stringify({leads:x.leads.length,avaliacoes_conta_antes:contas(x.leads),avaliacoes_conta_depois:contas(agrupados)}));
});
test('PERF: exemplos por classe têm paridade e amostra editada invalida a referência',async()=>{
 const {prepararExemplosLote,exemplosParaGeracao,assinaturaAmostra,selecionarAmostra}=await import('../src/estrategia-lote-core.mjs');
 const rows=Array.from({length:20},(_,i)=>({id:String(i),perfil:'p'+i,nome:'Pessoa '+i,empresa:'Empresa '+i,cargo:'Gestor',contexto:'Dado',interacao:'',baseAprovada:true,classificacao:{classe:['A','B','C'][i%3],justificativa:'Perfil'},mensagens:MSG_IDS.map(id=>({id,estado:id==='MSG-LIKE'?'nao_aplicavel':'rascunho',texto:id==='MSG-LIKE'?'':'Pessoa, vamos conversar sobre a Empresa '+i+'?',condicao:'Contexto confirmado'}))}));
 const ids=selecionarAmostra(rows),amostra={ids,aprovacao:{autor:'g',assinatura:assinaturaAmostra(rows,ids)}};
 assert.ok(amostra.aprovacao.assinatura);const alvos=rows.filter(r=>!ids.includes(r.id));const ler=prepararExemplosLote(rows,amostra,alvos);
 for(const r of alvos)assert.deepEqual(ler(r),exemplosParaGeracao(rows,amostra,[r]));
 assert.ok(ler(alvos[0]).length);
 const editar=rows.find(r=>ids.includes(r.id)),dinamico=prepararExemplosLote(rows,amostra,[editar]);
 assert.ok(dinamico(editar).length);editar.mensagens=editar.mensagens.map(m=>m.id==='MSG-01'?{...m,texto:'Texto alterado'}:m);assert.deepEqual(dinamico(editar),[]);
});
test('PERF: sonda positiva breve, concorrência, revogação e falhas sem cache negativo',async()=>{
 const {criarSondaIAEstrategia}=await import('../src/estrategia-view.mjs');
 let chamadas=0,tempo=0,ativo=true,status={modo:'byok',tem_segredo:true,provedor:'anthropic',chave:'nao armazenar'};
 const s=criarSondaIAEstrategia(async()=>{chamadas++;return status;},()=>{if(!ativo)throw Error('Sessão alterada.');},()=>tempo,30000);
 const res=await Promise.all(Array.from({length:100},()=>s.consultar()));assert.equal(chamadas,1);assert.equal(res[0].chave,undefined);
 tempo=29999;await s.consultar();assert.equal(chamadas,1);tempo=30000;await s.consultar();assert.equal(chamadas,2);
 s.invalidar();status={modo:'desativado'};assert.equal((await s.consultar()).modo,'desativado');await s.consultar();assert.equal(chamadas,4);
 status={modo:'byok',tem_segredo:true};await s.consultar();assert.equal(chamadas,5);ativo=false;await assert.rejects(s.consultar(),/Sessão alterada/);
 let liberar;const bloqueio=new Promise(r=>liberar=r);const z=criarSondaIAEstrategia(()=>bloqueio);const p=z.consultar();await Promise.resolve();z.invalidar();liberar({modo:'byok',tem_segredo:true});await assert.rejects(p,/invalidada/);
 console.log('IAD_PERF_SONDA '+JSON.stringify({pedidos_simultaneos:100,sondas_antes:100,sondas_depois:1}));
});


test('PERF: dois truncamentos totais consecutivos reduzem o lote antes de desperdiçar seis blocos',async()=>{
 const {processarQualificacaoResiliente}=await import('../src/estrategia-lote-core.mjs');
 const alvos=Array.from({length:100},(_,i)=>({id:String(i)})),chamadas=[],gravados=[];
 const r=await processarQualificacaoResiliente({alvos,n:10,continuar:()=>true,solicitar:async b=>{chamadas.push(b.length);return b.length>3?{validos:[],recuperar:b.map(row=>({row,motivo:'LIMITE_SAIDA'}))}:{validos:b,recuperar:[]};},gravar:async x=>gravados.push(x.id)});
 const grandes=chamadas.filter(n=>n>3).length;
 assert.ok(grandes<=3);assert.equal(r.ok,100);assert.equal(r.restantes,0);assert.equal(new Set(gravados).size,100);
 console.log('IAD_PERF_TRUNCAMENTO '+JSON.stringify({leads:100,limite_anterior_de_lotes_consecutivos:6,lotes_grandes_truncados:grandes,gravados:r.ok}));
 // Uma única truncagem não reduz preventivamente um lote saudável.
 let inicial=true;const gravados2=[],eventos=[];
 const z=await processarQualificacaoResiliente({alvos,n:10,continuar:()=>true,solicitar:async b=>{if(inicial){inicial=false;return {validos:[],recuperar:b.map(row=>({row,motivo:'LIMITE_SAIDA'}))};}return {validos:b,recuperar:[]};},gravar:async x=>gravados2.push(x.id),evento:t=>eventos.push(t)});
 assert.equal(z.ok,100);assert.equal(new Set(gravados2).size,100);assert.ok(!eventos.includes('reduzir'));
});
test('PERF: indicadores e atividade independentes começam juntos, preservam a falha opcional e negam acesso',async()=>{
 const {readFileSync}=await import('node:fs'),{runInNewContext}=await import('node:vm');
 const source=readFileSync(new URL('../src/nuvem.js',import.meta.url),'utf8');
 const start=source.indexOf('  async function estrategiaIndicadores(){'),end=source.indexOf('  function estrategiaIA(pedido){',start);
 assert.ok(start>=0&&end>start);
 const montar=estrategiaHttp=>runInNewContext('('+source.slice(start,end).trim()+')',{estrategiaHttp,estrategiaIdentidade:()=>({tenant:'empresa-qa'})});
 const pedidos=[],pendentes=[];const f=montar((path,o)=>{pedidos.push({path,o});return new Promise(r=>pendentes.push(r));});
 const resultado=f();assert.equal(pedidos.length,2);assert.ok(pedidos.every(x=>JSON.parse(x.o.body).p_tenant==='empresa-qa'));
 pendentes[0]({total:3});pendentes[1]({atividades_concluidas:7});
 assert.deepEqual(JSON.parse(JSON.stringify(await resultado)),{total:3,atividade:{atividades_concluidas:7}});
 const falha=montar(async path=>{if(path.endsWith('atividade'))throw Error('indisponível');return {total:3};});
 assert.deepEqual(JSON.parse(JSON.stringify(await falha())),{total:3,atividade_indisponivel:true});
 for(const status of [401,403]){const negar=montar(async path=>{if(path.endsWith('atividade'))throw Object.assign(Error('Negado'),{status});return {total:3};});await assert.rejects(negar(),/Negado/);}
 const essencial=montar(async path=>{if(path.endsWith('indicadores'))throw Error('Indicadores falharam');return {atividades_concluidas:7};});await assert.rejects(essencial(),/Indicadores falharam/);
});
