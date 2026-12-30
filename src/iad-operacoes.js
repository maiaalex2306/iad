/* IaD — catálogo operacional. Sem acesso SQL, sem chamadas de IA, sem
   gravação direta. Cada proposta é efêmera, vinculada à sessão, empresa,
   revisão local e alvo. A confirmação abre o fluxo nativo; não é recibo. */
(function(global){
 'use strict';
 const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
 const linha=(texto,ir='')=>({texto,ir});
 const rotas=Object.freeze([
  ['hoje','Hoje','hoje|agenda','#/hoje'],
  ['painel','Painel comercial','painel|cockpit|indicadores','#/painel'],
  ['pipeline','Pipeline','pipeline|pipelines|funil','#/pipeline'],
  ['contas','Contas','contas|empresas','#/contas'],
  ['cadastros','Cadastros e contatos','cadastros|contatos','#/cadastros'],
  ['tarefas','Tarefas','tarefas|atividades','#/tarefas'],
  ['nutricao','Nutrição','nutricao','#/nutricao'],
  ['conversas','Relacionamentos e conversas','conversas|relacionamentos','#/conversas'],
  ['estrategia','Estratégia, MLV, Challenger e campanhas','estrategia|estrategia comercial|mlv|challenger|challenger sales|campanhas|central de criacao','#/estrategia','estrategia'],
  ['inteligencia','Inteligência Comercial','inteligencia comercial','#/inteligencia','gestor'],
  ['mercado','Inteligência de Mercado','inteligencia de mercado|mercado','#/mercado','gestor'],
  ['linkleads','LinkLeads e LinkedHelper','linkleads|linkedhelper|linked helper','#/linkedin-leads','gestor'],
  ['config','Configuração','configuracao|configuracoes','#/dados'],
  ['manual','Manual e treinamento','manual|treinamento de vendas','#/playbook']
 ].map(([id,titulo,aliases,rota,restricao])=>Object.freeze({id,titulo,aliases:Object.freeze(aliases.split('|')),rota,restricao:restricao||'',efeito:'leitura_navegacao'})));
 const consultas=Object.freeze([
  ['contas','contas|empresas','contas','nome','#/contas'],
  ['contatos','contatos','contatos','nome','#/cadastros'],
  ['oportunidades','oportunidades|negociacoes','oportunidades','titulo','#/pipeline'],
  ['tarefas','tarefas|atividades','tarefas','titulo','#/tarefas']
 ].map(([id,aliases,colecao,campo,rota])=>Object.freeze({id,aliases:Object.freeze(aliases.split('|')),colecao,campo,rota,efeito:'leitura'})));
 const acoes=Object.freeze([
  Object.freeze({id:'preparar_tarefa',titulo:'Preparar tarefa para uma oportunidade',entrada:'Nome exato da oportunidade ou conta única e assunto',efeito:'formulario_nativo',confirmacao:true}),
  Object.freeze({id:'transferir_pipeline',titulo:'Preparar transferência de pipeline',entrada:'Nome exato da oportunidade ou conta única',efeito:'formulario_nativo',confirmacao:true})
 ]);
 function criar({Store,N,Conversa,Multipipeline=()=>global.IADMultiPipeline,agora=()=>Date.now()}){
  let pendente=null,contador=0;
  const erro=texto=>({id:'operacoes',resumo:'Operação não realizada',linhas:[linha(texto)],limparContexto:true});
  function escopo(){
   const c=Store.contexto(),u=c?.usuario,s=N?.contextoIA?.(),f=c?.filtros||{};
   if(!u?.id||!s?.tenant||!N?.conectado?.())return null;
   const t=c.admin?(f.tenant&&f.tenant!=='todas'?f.tenant:null):c.tenantId;
   if(t!==s.tenant||!['admin','gestor','usuario'].includes(u.papel))return null;
   return {tenant:t,papel:u.papel,token:JSON.stringify([u.id,u.papel,t,f.tenant,f.usuario,s.assinatura]),revisao:Store.revisao()};
  }
  const daEmpresa=(d,k,e)=>(Array.isArray(d[k])?d[k]:[]).filter(x=>x?.tenantId===e.tenant);
  function permitido(r,e){
   if(r.restricao==='estrategia')return e.papel==='gestor'&&global.IAD_ESTRATEGIA_ENABLED===true&&Conversa.podeConsultarEstrategia?.();
   if(r.restricao==='gestor'&&!['gestor','admin'].includes(e.papel))return false;
   if(r.id==='inteligencia')return global.IAD_RI_ENABLED===true;
   if(r.id==='mercado')return global.IAD_MARKET_ENABLED===true;
   if(r.id==='linkleads')return global.IAD_LINKEDIN_LEADS_ENABLED===true;
   return true;
  }
  function catalogo(e){
   return {id:'operacoes',resumo:'O que a IaD pode fazer',limparContexto:true,linhas:[
    linha('Consultas locais sem tokens: listar contas, contatos, oportunidades, tarefas e pipelines; plano de atividades prioritárias. No pipeline aberto: resumo, riscos, prioridades, perdas e campanhas.'),
    ...(['gestor','admin'].includes(e.papel)?[linha('Como criar um pipeline? Abre a orientação e a configuração original.')]:[]),
    ...rotas.filter(r=>permitido(r,e)).map(r=>linha('Abrir '+r.titulo,r.rota)),
    ...(['gestor','usuario'].includes(e.papel)?[linha('Preparar tarefa para NOME DA OPORTUNIDADE: ASSUNTO'),linha('Transferir oportunidade NOME DA OPORTUNIDADE (escolha do destino e confirmação no formulário original).')]:[]),
    linha('Cadastros, nutrição, campanhas e demais alterações continuam nos fluxos originais. Nenhuma gravação automática ou envio de mensagens.')
   ]};
  }
  function encontrar(nome,hash,d,e){
   const ops=daEmpresa(d,'oportunidades',e).filter(o=>!o.desfecho);
   if(norm(nome)==='nesta oportunidade'||norm(nome)==='oportunidade atual')return ops.filter(o=>hash==='#/op/'+o.id);
   const n=norm(nome),contas=new Map(daEmpresa(d,'contas',e).map(c=>[c.id,c]));
   if(!n)return [];
   // Título e nome empresarial exatos. Não escolher silenciosamente entre homônimos.
   return ops.filter(o=>norm(o.titulo)===n||norm(contas.get(o.contaId)?.nome)===n);
  }
  function validar(p,titulo){
   const e=escopo();
   if(!e||e.token!==p.token||e.revisao!==p.revisao||agora()>=p.expira)return 'Contexto ou dados alterados; solicite uma nova proposta.';
   const d=Store.dados(),op=daEmpresa(d,'oportunidades',e).find(o=>o.id===p.alvo&&!o.desfecho);
   if(!op||!Store.visivel(op,true))return 'Oportunidade não está mais disponível.';
   if(p.acao==='preparar_tarefa'){
    const assunto=norm(titulo===undefined?p.titulo:titulo);
    if(!assunto||assunto.length>160)return 'Informe um assunto válido de até 160 caracteres.';
    if(daEmpresa(d,'tarefas',e).some(t=>t.status==='aberta'&&t.oportunidadeId===op.id&&norm(t.titulo)===assunto))return 'Já existe uma tarefa aberta com esse assunto nesta oportunidade.';
   }else if(p.acao==='transferir_pipeline'){
    if(global.IAD_MULTIPIPELINE_ENABLED!==true||!Multipipeline()?.ready?.())return 'Catálogo de pipelines indisponível.';
   }else return 'Operação não autorizada.';
   return '';
  }
  function preparar(acao,nome,titulo,hash,e){
   if(!['gestor','usuario'].includes(e.papel))return erro('Selecione uma sessão de gestor ou vendedor da própria empresa para preparar esta alteração.');
   if(acao==='preparar_tarefa'&&(!titulo||titulo.length>160))return erro('Use: preparar tarefa para NOME DA OPORTUNIDADE: ASSUNTO (até 160 caracteres).');
   const d=Store.dados(),ops=encontrar(nome,hash,d,e);
   if(ops.length!==1)return erro(ops.length?'Há mais de uma negociação com esse nome. Informe o título exato da oportunidade.':'Não encontrei uma oportunidade aberta com esse nome nesta carteira. Confira o título exato.');
   const op=ops[0],p={id:String(++contador),acao,alvo:op.id,titulo,token:e.token,revisao:e.revisao,expira:agora()+300000};
   const problema=validar(p);if(problema)return erro(problema);
   pendente=p;
   return {id:'operacoes',resumo:acao==='preparar_tarefa'?'Proposta de tarefa':'Proposta de transferência',alvo:op.id,
    linhas:[linha('Oportunidade: '+op.titulo,'#/op/'+op.id),...(titulo?[linha('Assunto: '+titulo)]:[]),
    linha(acao==='preparar_tarefa'?'Confira responsável, prazo e demais campos no formulário original.':'Escolha o pipeline e a etapa de destino no formulário original.'),
    linha('Nenhum registro foi alterado. A proposta expira em cinco minutos ou se os dados mudarem.')],
    proposta:{id:p.id,rotulo:acao==='preparar_tarefa'?'Abrir formulário de tarefa':'Escolher destino da transferência'}};
  }
  function resolver(texto,hash=''){
   pendente=null;
   const raw=String(texto||'').trim().replace(/^iad\s*[,!:]\s*/i,''),t=norm(raw.replace(/[?!.]+$/,''));
   const ajuda=/^(?:o que (?:voce|a iad) pode fazer|o que posso fazer com a iad|operacoes (?:da iad|disponiveis)|ajuda da iad|catalogo de operacoes)$/.test(t);
   const nav=/^(?:abrir|abra|ir para|acesse|acessar) (?:o |a |os |as )?(.+)$/.exec(t);
   const lista=/^(?:listar|liste|mostrar|mostre) (?:as |os |minhas |meus )?(.+)$/.exec(t);
   const plano=/^(?:preparar|prepare|organizar|organize) (?:um |o )?(?:plano de atividades|plano comercial|minhas atividades prioritarias|atividades prioritarias)$/.test(t);
   const tarefa=/^(?:preparar|prepare|criar|crie) (?:uma )?tarefa (?:para|na|no)\s+([^:\n;?]+):\s*([^\n;]+)$/i.exec(raw);
   const transfer=/^(?:transferir|transfira) (?:a )?(?:oportunidade|negociacao|negociação)\s+([^:\n;?]+)$/i.exec(raw.replace(/[?!.]+$/,''));
   const acaoExplicita=/^(?:criar|crie|preparar|prepare|transferir|transfira) (?:uma |a )?(?:tarefa|oportunidade|negociacao)\b/.test(t);
   const rota=nav&&rotas.find(r=>r.aliases.includes(nav[1]));
   const query=lista&&consultas.find(q=>q.aliases.includes(lista[1]));
   const pipelines=lista&&['pipelines','multiplos pipelines'].includes(lista[1]);
   const resumoPipeline=/^(como esta (este|o) pipeline|resumo (deste|do) pipeline|listar oportunidades deste pipeline)$/.test(t);
   const noQuadro=hash==='#/pipeline'||hash.startsWith('#/pipeline/');
   const riscoPipeline=/^(?:quais (?:sao )?(?:as )?oportunidades (?:estao )?em risco|o que esta em risco|riscos?)(?: deste pipeline| neste pipeline| neste funil)?$/.test(t)&&(noQuadro||/pipeline|funil/.test(t));
   const focoPipeline=/^(?:o que fazer agora|quais (?:negocios|oportunidades) devo priorizar|prioridades)(?: deste pipeline| neste pipeline| neste funil)?$/.test(t)&&(noQuadro||/pipeline|funil/.test(t));
   const perdasPipeline=/^(?:onde estamos perdendo negocios|perdas|negocios perdidos)(?: deste pipeline| neste pipeline| neste funil)?$/.test(t)&&(noQuadro||/pipeline|funil/.test(t));
   const campanhasPipeline=/^(?:mostre minhas campanhas|listar campanhas|campanhas)(?: deste pipeline| neste pipeline| neste funil)?$/.test(t)&&(noQuadro||/pipeline|funil/.test(t));
   const ajudaPipeline=/^(?:como criar (?:um )?(?:novo )?pipeline|quero criar (?:um )?(?:novo )?pipeline|criar (?:um )?(?:novo )?pipeline)(?: .{1,160})?$/.test(t);
   if(!ajuda&&!rota&&!query&&!pipelines&&!plano&&!tarefa&&!transfer&&!acaoExplicita&&!resumoPipeline&&!riscoPipeline&&!focoPipeline&&!perdasPipeline&&!campanhasPipeline&&!ajudaPipeline)return null;
   if(raw.length>1000||/[;\n]/.test(raw))return erro('Faça uma operação por solicitação. Nenhuma alteração foi feita.');
   const e=escopo();if(!e)return erro('Selecione uma empresa específica com sessão autenticada. As consultas comerciais habituais continuam disponíveis.');
   if(ajuda)return catalogo(e);
   if(ajudaPipeline){if(!['gestor','admin'].includes(e.papel))return erro('A criação de pipelines é reservada ao gestor ou administrador.');return {id:'operacoes',resumo:'Preparar um novo pipeline',limparContexto:true,abrirConfigPipeline:true,linhas:[linha('Abra o assistente, escolha o modelo e confira as etapas e a origem das oportunidades. Para processos complexos, o modelo IaD é a referência inicial. Para ciclos curtos, use o modelo simplificado.'),linha('Nenhum pipeline foi criado. O salvamento e a ativação dependem da sua confirmação no formulário original.')]};}
   if(resumoPipeline||riscoPipeline||focoPipeline||perdasPipeline||campanhasPipeline){
    const M=Multipipeline();if(!M?.ready?.())return erro('Catálogo de pipelines indisponível.');
    const p=(M.listar()||[]).find(p=>p.ativo&&p.tenant_id===e.tenant&&(hash==='#/pipeline'?p.padrao:hash==='#/pipeline/'+p.id));if(!p)return erro('Abra o pipeline que deseja analisar.');
    const d=Store.dados(),rows=daEmpresa(d,'oportunidades',e).filter(o=>Store.visivel(o,true)&&(o.pipelineId===p.id||p.padrao&&!o.pipelineId)),abertas=rows.filter(o=>!o.desfecho&&!o.nutricao);
    const base={id:'operacoes',resumo:p.nome,limparContexto:true,maisEm:hash},E=global.IADEngine,moeda=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
    const link=(o,t)=>linha(o.titulo+(t?' · '+t:''),'#/op/'+o.id);
    const apresentar=(titulo,metricas,grupos,nota)=>({titulo,contexto:p.nome,metricas,grupos,nota:nota||'Dados sincronizados do CRM. Nenhuma chamada de IA.'});
    const grupo=(nome,total,itens)=>({nome,total,itens,rota:hash,acao:'Abrir pipeline'});
    const item=(op,detalhe)=>({texto:op.titulo,ir:'#/op/'+op.id,detalhe});
    if(riscoPipeline){
      if(!E?.resumo)return erro('Motor comercial indisponível.');
      const rs=abertas.map(E.resumo).filter(r=>['falso','zumbi'].includes(r.classe.id)).sort((a,b)=>(b.op.valor||0)-(a.op.valor||0));
      const falsos=rs.filter(r=>r.classe.id==='falso'),zumbis=rs.filter(r=>r.classe.id==='zumbi');
      return {...base,apresentacao:apresentar('Oportunidades em risco',[{nome:'Em risco',valor:rs.length},{nome:'Falso avançado',valor:falsos.length},{nome:'Zumbi',valor:zumbis.length}],[grupo('Falso avançado',falsos.length,falsos.slice(0,20).map(r=>item(r.op,r.classe.desc))),grupo('Zumbi',zumbis.length,zumbis.slice(0,20).map(r=>item(r.op,r.classe.desc)))],'Classificação do motor comercial, não probabilidade de perda. Dados sincronizados; sem chamada de IA.'),linhas:[linha(rs.length+' negociações classificadas como falso avançado ou zumbi.'),...rs.slice(0,20).map(r=>link(r.op,r.classe.rotulo+' · '+r.classe.desc))]};
    }
    if(focoPipeline){
      if(!E?.fila)return erro('Motor comercial indisponível.');
      const ids=new Set(abertas.map(o=>o.id)),f=E.fila(abertas,daEmpresa(d,'tarefas',e).filter(t=>ids.has(t.oportunidadeId)));
      const top=f.itens.slice(0,5);
      return {...base,apresentacao:apresentar('O que fazer agora',[{nome:'Na fila comercial',valor:f.itens.length},{nome:'Prioridades exibidas',valor:top.length}],[grupo('Próximas ações',f.itens.length,top.map((i,n)=>item(i.resumo.op,(n+1)+'. '+i.motivo+' → '+i.acao)))],'Ordem calculada pelo motor comercial. Nenhuma tarefa criada; sem chamada de IA.'),linhas:[linha(f.itens.length+' oportunidades na fila comercial deste pipeline.'),...top.map(i=>link(i.resumo.op,i.motivo+' → '+i.acao))]};
    }
    if(perdasPipeline){const perdidas=rows.filter(o=>o.desfecho?.tipo==='perda');return {...base,linhas:[linha(perdidas.length+' perdas registradas · '+moeda(perdidas.reduce((n,o)=>n+(Number(o.valor)||0),0))+'. Não é possível inferir causas não registradas.'),...perdidas.slice(0,20).map(o=>link(o,String(o.desfecho.motivo||'Motivo não registrado')))]};}
    if(campanhasPipeline){const grupos=new Map();for(const o of rows){const nome=String(o.campanha||'').trim()||'Sem campanha';grupos.set(nome,(grupos.get(nome)||0)+1);}return {...base,linhas:[linha('Campanhas nas oportunidades visíveis deste pipeline; não representa regras futuras de direcionamento.'),...Array.from(grupos).sort((a,b)=>b[1]-a[1]).slice(0,20).map(([n,q])=>linha(n+' · '+q))]};}
    const nutricao=rows.filter(o=>o.nutricao&&!o.desfecho).length,encerradas=rows.filter(o=>o.desfecho).length,valor=moeda(abertas.reduce((s,o)=>s+(Number(o.valor)||0),0));
    return {...base,apresentacao:apresentar('Visão do pipeline',[{nome:'Em andamento',valor:abertas.length},{nome:'Em nutrição',valor:nutricao},{nome:'Encerradas',valor:encerradas},{nome:'Valor em andamento',valor}],[grupo('Oportunidades em andamento',abertas.length,abertas.slice(0,20).map(op=>item(op)))]),linhas:[linha(abertas.length+' oportunidades em andamento · '+nutricao+' em nutrição · '+encerradas+' encerradas'),linha('Valor em andamento: '+valor),...abertas.slice(0,20).map(o=>link(o))]};
   }
   if(rota)return permitido(rota,e)?{id:'operacoes',resumo:'Abrir '+rota.titulo,linhas:[linha('Acessar '+rota.titulo,rota.rota)],limparContexto:true}:erro('Área indisponível para seu perfil.');
   if(tarefa)return preparar('preparar_tarefa',tarefa[1].trim(),tarefa[2].trim(),hash,e);
   if(transfer)return preparar('transferir_pipeline',norm(transfer[1])==='atual'?'oportunidade atual':transfer[1].trim(),'',hash,e);
   if(acaoExplicita)return erro('Para preparar uma tarefa, use: preparar tarefa para NOME DA OPORTUNIDADE: ASSUNTO. Para transferir, use: transferir oportunidade NOME. Outras alterações permanecem nos formulários originais.');
   if(plano){const x=Conversa.responder('foco');return {...x,id:'operacoes',limparContexto:true,alvo:'',linhas:[...(x?.linhas||[]),linha('Plano de prioridades calculado pelo motor comercial. Nenhuma tarefa criada.')]};}
   if(pipelines){
    const M=Multipipeline();if(global.IAD_MULTIPIPELINE_ENABLED!==true||!M?.ready?.())return erro('Catálogo de pipelines ainda indisponível.');
    const ps=(M.listar()||[]).filter(p=>p.tenant_id===e.tenant&&p.ativo);
    return {id:'operacoes',resumo:ps.length+' pipelines ativos',limparContexto:true,linhas:ps.slice(0,20).map(p=>linha(p.nome,p.padrao?'#/pipeline':'#/pipeline/'+p.id)),maisEm:'#/pipeline'};
   }
   const d=Store.dados(),rows=daEmpresa(d,query.colecao,e);
   return {id:'operacoes',resumo:rows.length+' registros visíveis · '+query.id,limparContexto:true,
    linhas:[...rows.slice(0,20).map(x=>linha(String(x[query.campo]||'Sem identificação'),query.id==='oportunidades'?'#/op/'+x.id:query.rota)),...(rows.length>20?[linha('Exibindo 20 registros; consulte a lista completa.',query.rota)]:[])],maisEm:query.rota};
  }
  function consumir(id){
   const p=pendente;pendente=null;
   if(!p||p.id!==String(id))return {erro:'Proposta inexistente ou já utilizada.'};
   const problema=validar(p);if(problema)return {erro:problema};
   return {acao:p.acao,alvo:p.alvo,titulo:p.titulo,validar:(titulo)=>validar(p,titulo)};
  }
  return Object.freeze({resolver,consumir,cancelar:()=>{pendente=null;}});
 }
 global.IADOperacoes=Object.freeze({criar,catalogo:Object.freeze({rotas,consultas,acoes})});
})(window);
