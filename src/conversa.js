/* IAD — a conversa com o assistente.
   ------------------------------------------------------------------
   O motor calcula as respostas factuais; a IA interpreta perguntas e, sob solicitação, complementa a orientação de uma oportunidade.

   Quem calcula a resposta é o motor, com os dados de verdade. A IA serve para
   mapear "quais minhas tarefas do dia" na intenção `tarefas_hoje`, e nada
   mais. Duas razões, e as duas são o produto:

   1. Número inventado aqui é pior do que em qualquer outro lugar. Um CRM que
      diz "você tem 4 tarefas" quando são 6 perde a única coisa que ele tem
      para vender, que é confiança no número. Deixar a IA resumir um despejo de
      dados é justamente o jeito de produzir isso.

   2. Sem a IA, tudo continua funcionando. As perguntas viram botões, e as
      respostas saem iguais. O assistente fora do ar tira o texto livre, não
      tira a tela.

   Antes de chamar a IA, a pergunta passa por um casamento de palavras aqui
   mesmo. "Tarefas de hoje" não precisa de modelo nenhum para ser entendida —
   e o que não precisa de rede responde na hora. */
(function (global) {
  'use strict';

  const Store = global.IADStore;
  const E = global.IADEngine;
  const P = global.IADPlaybook;

  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function moeda(v) { return global.IADUI.compacto(v || 0); }
  function dias(n) { return n + (n === 1 ? ' dia' : ' dias'); }
  function data(d) { return global.IADUI.data(d); }

  function abertas() {
    return Store.dados().oportunidades.filter(function (o) { return !o.desfecho; });
  }

  function oportunidadeVisivel(id) {
    return abertas().find(function (op) { return op.id === id; }) || null;
  }

  function filaComercial(ops) {
    return E.fila(ops || abertas(), Store.dados().tarefas || []).itens;
  }

  function contatoDaFila(i) {
    const q = i.comQuem || {};
    const pessoa = q.presente ? q.pessoa : q.porta;
    return pessoa && pessoa.nome ? ' · contato indicado: ' + pessoa.nome : '';
  }

  /* A análise aprofundada reaproveita o assistente empresarial existente.
     Nenhuma chave, novo endpoint, gravação ou execução comercial é necessária. */
  async function aprofundar(alvoId) {
    const op = oportunidadeVisivel(alvoId);
    const IA = global.IADIA, N = global.IADNuvem, O = global.IADOrientacao;
    const escopo = N?.contextoIA?.();
    if (!op || !escopo?.tenant || op.tenantId !== escopo.tenant)
      return { erro: 'Selecione a empresa da oportunidade para utilizar exclusivamente a IA dela.' };
    const item = filaComercial([op])[0];
    if (!item) return { erro: 'Oportunidade fora da fila comercial; revise a triagem ou nutrição antes de aprofundar.' };
    const atual = () => N.contextoIA().assinatura === escopo.assinatura &&
      !!oportunidadeVisivel(alvoId);
    if (!IA || !O || typeof IA.leituraDaOportunidade !== 'function')
      return { erro: 'Análise aprofundada indisponível; as recomendações calculadas continuam disponíveis.' };
    const orientacao = O.explicar(item);
    // Uma leitura válida do dia já registrada é preferível a pagar outra chamada.
    if (orientacao.iaDeHoje && orientacao.ia) {
      return atual() ? { leitura: orientacao.ia, origem: 'Leitura registrada de hoje', data: orientacao.iaEm } :
        { erro: 'Contexto alterado durante a consulta.' };
    }
    if (!IA.disponivel()) return { erro: 'IA da empresa indisponível. Confira Configuração → Assistente de IA.' };
    let leitura;
    try { leitura = await IA.leituraDaOportunidade(op, item.resumo, orientacao); }
    catch (_) { leitura = null; }
    if (!atual()) return { erro: 'Contexto alterado durante a análise.' };
    if (!leitura) return { erro: 'A IA da empresa não devolveu uma análise válida. Confira a configuração, disponibilidade e créditos. Nenhuma outra chave será usada.' };
    return { leitura: leitura, origem: 'Análise da IA da empresa', data: Store.hoje() };
  }

  function tarefasAbertas() {
    return (Store.dados().tarefas || []).filter(function (t) { return t.status === 'aberta'; });
  }

  function nomeDaConta(op) {
    const c = Store.conta(op.contaId);
    return (c && c.nome) || 'Sem empresa';
  }

  /* Um item de resposta. `ir` é o hash para onde a linha leva, quando leva —
     resposta que só informa e não deixa agir vira relatório. `alvo` é o outro
     caminho: em vez de sair da conversa, refaz a mesma pergunta apontando para
     aquela negociação. É como a desambiguação funciona sem virar formulário. */
  function linha(texto, ir, alvo) {
    return { texto: texto, ir: ir || '', alvo: alvo || '' };
  }

  function daOportunidade(r, complemento) {
    return linha(r.op.titulo + ' · ' + nomeDaConta(r.op) +
      (complemento ? ' · ' + complemento : ''), '#/op/' + r.op.id);
  }

  function vazio(texto) {
    return { linhas: [linha(texto)], nada: true };
  }

  /* ---------------- o nome próprio ----------------
     O vendedor não pensa na carteira, pensa numa conta. "Como está a Pif Paf"
     é a pergunta que ele faz de verdade, e sem isto ela não tinha resposta.

     Quem resolve o nome é este arquivo, contra as empresas que existem — não
     a IA. Ela pode dizer que o vendedor citou "Pif Paf"; quem decide se isso
     é a Pif Paf Alimentos, e qual das negociações dela, é o aplicativo. Nome
     que não bate volta como "não achei", nunca como chute.

     Palavras que aparecem no nome de meia carteira e não distinguem ninguém.
     Sem esta lista, "grupo" casaria com todo mundo que tem Grupo no nome. */
  const GENERICAS = ['grupo', 'industria', 'industrias', 'comercio', 'comercial',
    'alimentos', 'ltda', 'sa', 'cia', 'companhia', 'empresa', 'do', 'da', 'de',
    'dos', 'das', 'e', 'brasil', 'brasileira', 'nacional', 'participacoes',
    'holding', 'agro', 'agroindustrial', 'servicos', 'solucoes', 'tecnologia'];

  /* O núcleo do nome: o que sobra quando se tira o genérico. "Pif Paf
     Alimentos" vira "pif paf", que é justamente como a pessoa escreve. */
  function nucleo(nome) {
    const partes = achatar(nome).split(/[^a-z0-9]+/).filter(function (w) {
      return w && GENERICAS.indexOf(w) === -1;
    });
    return partes.join(' ');
  }

  /* As três formas de citar a mesma empresa, da mais forte para a mais fraca.
     A força é o tamanho do trecho que casou: "pif paf" casando vale mais do
     que uma palavra solta, e é assim que duas empresas parecidas se separam. */
  function apelidos(nome) {
    const lista = [];
    const inteiro = achatar(nome);
    if (inteiro.length >= 4) lista.push(inteiro);
    const nu = nucleo(nome);
    if (nu.length >= 4 && nu !== inteiro) lista.push(nu);
    nu.split(' ').forEach(function (w) { if (w.length >= 5) lista.push(w); });
    return lista;
  }

  /* Devolve as negociações abertas da empresa citada, e o nome que casou.
     Zero, uma, ou várias — e várias não vira escolha automática: perguntar
     qual é mais barato do que pendurar a resposta no negócio errado. */
  function contemNome(t, n) {
    return (' ' + t.replace(/[^a-z0-9]+/g, ' ') + ' ').includes(' ' + n.replace(/[^a-z0-9]+/g, ' ') + ' ');
  }

  function acharAlvo(texto) {
    const t = achatar(texto);
    if (t.length < 3) return null;

    let melhor = null;
    abertas().forEach(function (op) {
      const conta = Store.conta(op.contaId);
      const nomes = apelidos(op.titulo).concat(conta ? apelidos(conta.nome) : []);
      nomes.forEach(function (n) {
        if (!contemNome(t,n)) return;
        if (!melhor || n.length > melhor.forca) melhor = { forca: n.length, nome: n };
      });
    });
    if (!melhor) return null;

    /* Tudo que casou com a mesma força entra: é o caso da empresa com duas
       negociações abertas, que é exatamente quando se deve perguntar. */
    const ops = abertas().filter(function (op) {
      const conta = Store.conta(op.contaId);
      const nomes = apelidos(op.titulo).concat(conta ? apelidos(conta.nome) : []);
      return nomes.some(function(n) { return n.length === melhor.forca && contemNome(t,n); });
    });
    return { ops: ops, nome: melhor.nome };
  }

  /* Um exemplo escrito com a carteira da pessoa, para a dica na tela. Nome
     inventado numa dica ensina a escrever errado. */
  function exemploComNome() {
    const op = abertas()[0];
    if (!op) return '';
    const conta = Store.conta(op.contaId);
    return (conta && conta.nome) || op.titulo;
  }

  function precisaEscolher(alvo) {
    return {
      resumo: 'Qual negociação da ' + alvo.nome + '?',
      linhas: alvo.ops.map(function (op) {
        return linha(op.titulo + ' · ' + op.etapa, '', op.id);
      })
    };
  }

  /* ---------------- as intenções ----------------
     Cada uma sabe responder sozinha, com o motor. Os exemplos servem a duas
     coisas: são os chips que aparecem na tela e são o que a IA recebe como
     lista fechada de opções. */
  function dataValida(v) {
    const d=String(v||'').slice(0,10);
    return /^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&
      new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d?d:'';
  }
  function soma(lista,valor) {
    return lista.reduce(function(s,o){const v=valor(o);return s+(typeof v==='number'&&Number.isFinite(v)&&v>=0?v:0);},0);
  }
  // Planejamento por data cadastrada, não previsão estatística de ganho.
  function previsao(periodo) {
    const hoje=Store.hoje(),d=new Date(hoje+'T12:00:00Z');
    const inicio=periodo==='mes'?hoje.slice(0,7)+'-01':hoje;
    const fim=periodo==='mes'?new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).toISOString().slice(0,10):
      new Date(d.getTime()+(Number(periodo)-1)*86400000).toISOString().slice(0,10);
    const ops=abertas().filter(function(o){return !o.nutricao;});
    const previstas=ops.filter(function(o){const p=dataValida(o.fechamentoPrevisto);return p&&p>=hoje&&p<=fim;});
    const vencidas=ops.filter(function(o){const p=dataValida(o.fechamentoPrevisto);return p&&p<hoje;});
    const semData=ops.filter(function(o){return !dataValida(o.fechamentoPrevisto);});
    const ganhas=Store.dados().oportunidades.filter(function(o){
      const p=dataValida(o.desfecho?.data);return o.desfecho?.tipo==='ganho'&&p&&p>=inicio&&p<=hoje&&p<=fim;
    });
    const semValor=previstas.filter(function(o){return typeof o.valor!=='number'||!Number.isFinite(o.valor)||o.valor<=0;}).length;
    const linhas=[
      linha('Pipeline com fechamento previsto: '+previstas.length+' negócio(s) · '+moeda(soma(previstas,function(o){return o.valor;}))+' · não é receita garantida.','#/pipeline'),
      linha('Ganhos registrados no período até hoje: '+ganhas.length+' · '+moeda(soma(ganhas,function(o){return o.desfecho.valorFinal??o.valor;})),'#/painel'),
      linha('Excluídos da previsão: '+vencidas.length+' com data vencida, '+semData.length+' sem data válida; nutrição excluída.','#/pipeline')
    ];
    if(semValor)linhas.push(linha(semValor+' negócio(s) previstos sem valor positivo confirmado.','#/pipeline'));
    previstas.map(function(o){return E.resumo(o);}).sort(function(a,b){return b.iad-a.iad||a.evidenceAge-b.evidenceAge;}).slice(0,5).forEach(function(r){
      linhas.push(daOportunidade(r,moeda(r.op.valor)+' · previsto '+data(r.op.fechamentoPrevisto)+' · IAD '+r.iad+'/'+P.IAD_MAXIMO+(r.coverage.temEconomicBuyer?'':' · decisor não mapeado')));
    });
    linhas.push(linha('Não há probabilidade calibrada nesta consulta. Valide aprovação, evidências e data antes de assumir a meta.','#/painel'));
    return {resumo:'Planejamento de fechamento · '+data(inicio)+' a '+data(fim),linhas:linhas,maisEm:'#/painel'};
  }
  function pessoasVisiveis(op) {
    const ids=new Set(op.stakeholders||[]);
    return (Store.dados().contatos||[]).filter(function(p){return ids.has(p.id)&&p.tenantId===op.tenantId&&p.contaId===op.contaId;});
  }
  function decisorDaConta(op) {
    const pessoas=pessoasVisiveis(op),destino='#/op/'+op.id;
    const ds=pessoas.filter(function(p){return p.papel==='Decisor econômico';});
    const linhas=ds.map(function(p){return linha(p.nome+(p.cargo?' · '+p.cargo:'')+' · decisor econômico cadastrado. Confirme autoridade e processo de aprovação.',destino);});
    if(!ds.length){
      linhas.push(linha('Decisor econômico não mapeado entre os contatos visíveis. Não presuma que o interlocutor técnico aprove o investimento.',destino));
      const ponte=pessoas.find(function(p){return p.papel==='Champion / Mobilizer'&&p.sentimento!=='resistente';})||pessoas.find(function(p){return p.sentimento==='favoravel'||p.sentimento==='neutro';});
      if(ponte)linhas.push(linha('Possível caminho: '+ponte.nome+' · peça orientação sobre quem aprova e uma apresentação se houver abertura.',destino));
    }
    return {resumo:'Decisão econômica · '+nomeDaConta(op),linhas:linhas,maisEm:destino};
  }
  function relacaoDaConta(op) {
    const destino='#/op/'+op.id,item=filaComercial([op])[0],linhas=[];
    if(op.nutricao||item?.aguardando)linhas.push(linha('Respeite a nutrição ou o compromisso de espera. Prepare informação relevante sem antecipar contato.',destino));
    else {
      pessoasVisiveis(op).slice(0,8).forEach(function(p){
        const passo=p.sentimento==='resistente'?'Entenda a objeção antes de oferecer solução.':p.sentimento==='nao_acessado'?'Construa uma apresentação genuína, sem presumir abertura.':'Confirme o que importa para essa pessoa e cumpra os compromissos.';
        linhas.push(linha(p.nome+(p.papel?' · '+p.papel:'')+' · '+passo,destino));
      });
      if(!linhas.length)linhas.push(linha('Nenhum participante visível mapeado. Identifique o primeiro interlocutor por uma via autorizada.',destino));
      if(item)linhas.push(linha('Próximo passo comercial: '+item.acao,destino));
    }
    linhas.push(linha('Registre respostas, preferências e compromissos; frequência de contato não comprova confiança.',destino));
    return {resumo:'Desenvolvimento de relacionamento · '+nomeDaConta(op),linhas:linhas,maisEm:destino};
  }
  function perdasRegistradas() {
    const lista=Store.dados().oportunidades.filter(function(o){return o.desfecho?.tipo==='perda';});
    if(!lista.length)return vazio('Não há oportunidades perdidas registradas na carteira visível.');
    const motivos=new Map();
    lista.forEach(function(o){const d=o.desfecho,m=String(d.motivoRotulo||d.motivo||'Motivo não registrado').trim()||'Motivo não registrado';motivos.set(m,(motivos.get(m)||0)+1);});
    const linhas=[...motivos].sort(function(a,b){return b[1]-a[1];}).slice(0,8).map(function(x){return linha(x[0]+' · '+x[1]+' perda(s) registrada(s)','#/painel');});
    linhas.push(linha('Motivos cadastrados não comprovam causalidade. Revise evidências e decisões antes de mudar a estratégia.','#/painel'));
    return {resumo:'Motivos registrados de '+lista.length+' perda(s)',linhas:linhas,maisEm:'#/painel'};
  }
  function compromissosAtrasados() {
    const hoje=Store.hoje(),linhas=[];
    tarefasAbertas().filter(function(t){return dataValida(t.vencimento)&&t.vencimento<hoje;}).forEach(function(t){
      const o=oportunidadeVisivel(t.oportunidadeId);
      linhas.push(linha('Tarefa vencida: '+t.titulo+' · '+data(t.vencimento)+(o?' · '+nomeDaConta(o):''),o?'#/op/'+o.id:'#/tarefas'));
    });
    abertas().forEach(function(o){const x=E.compromisso(o);if(x?.vencido&&x.dono!=='cliente')linhas.push(linha('Compromisso próprio com cliente: '+x.texto+' · '+data(x.data)+' · '+nomeDaConta(o),'#/op/'+o.id));});
    return linhas.length?{resumo:linhas.length+' registro(s) de compromissos próprios vencidos',linhas:linhas.slice(0,12),maisEm:'#/hoje'}:vazio('Não encontrei compromissos próprios ou tarefas vencidas na carteira visível.');
  }
  function visitasHoje() {
    const hoje=Store.hoje(),d=Store.dados(),pessoas=new Map((d.contatos||[]).map(function(p){return [p.id,p];})),contas=new Map((d.contas||[]).map(function(a){return [a.id,a];})),linhas=[];
    tarefasAbertas().filter(function(t){return achatar(t.tipo)==='visita'&&dataValida(t.vencimento)&&t.vencimento<=hoje;}).forEach(function(t){
      const o=oportunidadeVisivel(t.oportunidadeId),p=pessoas.get(t.contatoId);
      if(t.oportunidadeId&&!o)return;
      const a=contas.get(o?.contaId||p?.contaId);
      if(!a||a.tenantId!==t.tenantId)return;
      linhas.push(linha(a.nome+' · '+t.titulo+' · '+data(t.vencimento)+(t.hora?' às '+t.hora:'')+' · confirme a agenda antes de se deslocar.',o?'#/op/'+o.id:'#/tarefas'));
    });
    return linhas.length?{resumo:linhas.length+' visita(s) registrada(s) para hoje ou em atraso',linhas:linhas.slice(0,10),maisEm:'#/tarefas'}:vazio('Não encontrei visitas registradas para hoje ou vencidas. Não presumo disponibilidade do cliente.');
  }

  /* Base universal versionada, sem conhecimento privado e sem chamada de IA.
     Referência conceitual própria; não substitui o playbook homologado. */
  const CONHECIMENTO = {"disciplinas":[["Estratégia comercial","posicionamento estratégico|estratégia comercial","Defina mercado, problema, valor, aquisição e economia com o MLV ACR.","Valide hipóteses com resultados e decisões do gestor."],["Segmentação","segmentação de mercado|segmentação","Agrupe contas por necessidades, contexto operacional e capacidade de atendimento.","Setor isolado não comprova fit."],["ICP","perfil ideal de cliente|icp","Defina critérios observáveis de inclusão, exclusão e potencial da conta antes da persona.","Use critérios oficiais da campanha; não invente requisitos."],["Personas","persona|personas","Relacione responsabilidades, dores investigáveis, critérios e papel na compra.","Cargo não comprova autoridade."],["Proposta de valor","proposta de valor|puv","Relacione problema, transformação, evidência, alternativa e diferencial.","Não prometa ganho sem base."],["Prospecção","prospecção|inbound|outbound","Diferencie demanda recebida de abordagem iniciada; qualifique conta antes do lead.","Respeite recusa e permissões do canal."],["ABM","abm|account based marketing","Selecione contas aderentes e coordene conteúdo, contatos e vendas por conta.","Não confunda volume de contatos com avanço."],["Qualificação","qualificação de leads|lead scoring|classe a-f","Avalie conta, persona, evidência, fit e exclusões por campanha.","Classe A–F não equivale à chance de compra."],["Intenção de compra","intenção de compra|sinais de compra","Diferencie interesse observado, pedido explícito, evidência e hipótese.","Abertura de mensagem não comprova demanda."],["Cadência","cadência|multicanal","Escolha sequência e canal conforme contexto, permissão e resposta.","Resposta altera a sequência; recusa encerra."],["Confiança","confiança|construção de confiança","Cumpra compromissos, escute e entregue valor antes de pedir decisão.","Frequência de contato não mede confiança."],["Contas estratégicas","gestão de contas|contas estratégicas","Mapeie objetivos, oportunidades, histórico e cobertura de relações.","Desenvolva a conta mesmo sem projeto aberto."],["Stakeholders","stakeholders|grupo comprador","Identifique papéis, interesses, influência e participação comprovada.","Não confunda contato com patrocinador."],["Autoridade","autoridade de compra|decisor econômico","Confirme quem autoriza investimento, critérios e processo de aprovação.","Não deduza autoridade por cargo."],["Mobilizadores","champion|mobilizador","Identifique quem consegue construir consenso interno por ações observáveis.","Simpatia não comprova mobilização."],["Diagnóstico","diagnóstico consultivo|diagnóstico","Investigue situação, problema, impacto e decisão antes da proposta.","Separe relato, fato e hipótese."],["Impacto","impacto econômico|custo da não ação|cna","Dimensione consequência com volume, frequência, custo e premissas verificáveis.","Não confunda capacidade recuperada e economia financeira."],["Business case","business case|caso de negócio","Compare cenário atual e alternativa, investimento, benefício, risco e prazo.","Use premissas explícitas; evite dupla contagem."],["Metodologia","metodologias de vendas|metodologia comercial","Combine MLV ACR e Challenger com ferramentas complementares de diagnóstico.","Não substitua as políticas aprovadas da empresa."],["Negociação","negociação|objeções","Investigue a causa da objeção e os interesses antes de alterar preço ou escopo.","Não conceda desconto sem causa e contrapartida."],["Pipeline","pipeline|funil de vendas","Avalie carteira por etapa, maturidade, valor, evidência e próximo compromisso.","Etapa do vendedor não garante decisão do comprador."],["Maturidade","maturidade comercial|decisões de compra","Avalie as oito dimensões IaD com evidências da decisão.","Score de maturidade não é probabilidade."],["Fechamento","plano de fechamento|fechamento","Acorde etapas, responsáveis, critérios, aprovações e datas com o cliente.","Não invente compromisso ou data."],["Forecast","forecast|previsibilidade","Separe pipeline datado, vendas realizadas, cenários e previsão calibrada.","Não apresente porcentagem de ganho sem modelo validado."],["Risco","risco comercial|risco de venda","Verifique lacunas de aprovação, falta de evidência, bloqueios e dependência de uma pessoa.","Risco observado não prova perda."],["Produtividade","produtividade comercial|indicadores comerciais","Compare conversão, valor, ciclo e esforço com período e denominador consistentes.","Atividade não equivale a resultado."],["Retenção","retenção de clientes|retenção","Acompanhe adoção, resultado entregue e renovação; resolva problemas primeiro.","Não presuma satisfação."],["Expansão","cross-sell|upsell|expansão de clientes","Investigue necessidade adicional e valor entregue antes de sugerir oferta.","Não confunda hipótese de expansão com venda."],["Ganhos e perdas","ganhos e perdas|win loss","Compare desfechos, motivos registrados, segmentos e evidências.","Motivos cadastrados não comprovam causalidade."],["Aprendizado","aprendizado comercial|melhoria contínua","Registre ação, resultado e contexto; compare coortes equivalentes.","Não converta hipótese em regra automaticamente."]],"metodos":[["MLV ACR","mlv|método lean de vendas","13 blocos em cinco pilares: mercado, dor, valor, aquisição e economia. Defina hipóteses testáveis e valide com o gestor; preserve estratégia oficial."],["Challenger Sales","challenger|challenger sales","Teach, Tailor e Take Control; ensinar insight, reenquadrar, demonstrar impacto com evidência e acordar próximo passo. Tensão construtiva sem pressão."],["MEDDPICC","meddpicc|meddic","Métricas, decisor econômico, critérios e processo de decisão, processo documental, dor, champion e competição. Investigue lacunas, não invente respostas."],["SPIN Selling","spin|spin selling","Perguntas de Situação, Problema, Implicação e Necessidade de solução. Faça perguntas relevantes; não trate hipótese de dor como fato."],["Sandler","sandler","Estabeleça acordo de conversa, investigue dor, investimento e decisão. Qualifique mutuamente; não manipule."],["BANT","bant","Budget, Authority, Need, Timing: orçamento, autoridade, necessidade e prazo. Útil como triagem, não critério universal de exclusão."],["SPICED","spiced","Situação, dor, impacto, evento crítico e decisão. Verifique consequência e urgência com comprador."],["ABM","abm|account based marketing","Estratégia de marketing centrada em contas prioritárias; integre personas, conteúdo e relacionamento."],["Account-Based Selling","account based selling|abs","Venda coordenada por conta, com múltiplos interlocutores, plano de relacionamento e próximas decisões."],["Value Selling","value selling|venda de valor","Vincule solução ao resultado mensurável, compare alternativas e valide premissas econômicas."],["Solution Selling","solution selling|venda de soluções","Investigue problema e requisitos antes de demonstrar aderência da solução; valide limites da oferta."],["Social Selling","social selling","Construa relacionamento por conteúdo e interações genuínas; não invente leitura, interesse ou interação."],["Mutual Action Plan","mutual action plan|map de fechamento","Plano conjunto com marcos, responsáveis, critérios e datas acordados. Sugestão interna não equivale a compromisso do cliente."],["Customer Success","customer success|sucesso do cliente","Acompanhe adoção, valor entregue, satisfação observada, risco e renovação; expanda após validar valor e necessidade."]],"indicadores":[["Leads gerados","leads gerados","Contagem de leads novos únicos no período; deduplicar pela identidade válida."],["Leads qualificados","leads qualificados","Contagem de leads que satisfazem os critérios da campanha no período; preserve classe e versão."],["Taxa de resposta","taxa de resposta","Pessoas únicas que responderam / pessoas únicas abordadas na mesma coorte × 100."],["Taxa de conexão","taxa de conexão","Convites aceitos / convites elegíveis enviados na mesma coorte × 100."],["Taxa de agendamento","taxa de agendamento","Reuniões agendadas / população de leads abordados ou qualificados explicitamente escolhida × 100."],["Reuniões realizadas","reuniões realizadas","Contagem de reuniões efetivamente realizadas; não confundir agendamentos."],["Lead-to-Opportunity","lead to opportunity|conversão de leads","Leads convertidos em oportunidade / leads elegíveis da mesma coorte × 100."],["Win Rate","win rate|taxa de ganho","Ganhos / (ganhos + perdas) × 100; desistências excluídas, período pelo desfecho."],["Loss Rate","loss rate|taxa de perda","Perdas / (ganhos + perdas) × 100; mesmo denominador e período do Win Rate."],["Ticket médio","ticket médio","Soma dos valores finais conhecidos de vendas ganhas / número de vendas ganhas com valor válido."],["Ciclo de vendas","ciclo de vendas","Média ou mediana explicitamente indicada dos dias entre criação e desfecho ganho; só datas válidas."],["Sales Velocity","sales velocity|velocidade comercial","Oportunidades × ticket médio × taxa de ganho / ciclo em dias; coorte consistente, hipótese de fluxo."],["Pipeline Coverage","pipeline coverage|cobertura de pipeline","Valor do pipeline elegível / meta restante no mesmo período; sem meta válida, não calculável."],["Stage Conversion","stage conversion|conversão de etapas","Oportunidades que avançam / oportunidades que entraram na etapa na mesma coorte × 100; requer histórico."],["Stage Aging","stage aging|idade da etapa","Dias entre entrada na etapa atual e data de referência."],["Decision Velocity","decision velocity|velocidade de decisão","Contagem de microdecisões comprovadas na janela definida pelo motor IaD."],["Forecast Accuracy","forecast accuracy|precisão do forecast","Compare previsões congeladas com valores realizados no mesmo período; declare a métrica de erro."],["Pipeline Slippage","pipeline slippage|adiamento de fechamento","Negócios deslocados para período posterior / negócios originalmente previstos na coorte × 100."],["CAC","cac|custo de aquisição","Custos de aquisição atribuíveis / novos clientes adquiridos no período compatível."],["LTV","ltv|lifetime value","Valor econômico esperado do cliente ao longo do relacionamento, com margem, retenção e horizonte declarados."],["Churn","churn","Clientes perdidos / clientes ativos no início do período × 100; churn de receita usa valores."],["NRR","nrr|retenção líquida de receita","(Receita recorrente inicial + expansão − contração − perdas) / receita recorrente inicial × 100."],["Margem comercial","margem comercial|margem bruta","(Receita − custos diretamente atribuíveis) / receita × 100; defina custos e período."],["ROI","roi|retorno sobre investimento","(Benefícios financeiros incrementais − custo total) / custo total × 100; período e premissas explícitos."],["Relationship Coverage","relationship coverage|cobertura de relacionamento","Papéis críticos mapeados / papéis críticos esperados × 100; não equivale a acesso confirmado."],["Relationship Health","relationship health|saúde do relacionamento","Avaliação de sinais observáveis, reciprocidade e compromissos; não inventar score sem régua validada."],["Custo por oportunidade","custo por oportunidade","Custos atribuíveis à geração / oportunidades elegíveis geradas no mesmo período."],["Custo por venda","custo por venda","Custos atribuíveis à aquisição comercial / vendas ganhas na coorte compatível."]]};
  function termoCompleto(t,n){return contemNome(achatar(t),achatar(n));}
  function conhecimento(texto){
    const t=achatar(texto);
    if(!/\b(o que e|o que significa|defina|explique|como calcular|qual a formula|formula de|como funciona|conceito de)\b/.test(t))return null;
    let melhor=null;
    for(const grupo of ['metodos','indicadores','disciplinas']){
      for(const item of CONHECIMENTO[grupo]){
        for(const n of item[1].split('|')){
          if(termoCompleto(t,n)&&(!melhor||n.length>melhor.forca))melhor={grupo,item,forca:n.length};
        }
      }
    }
    if(!melhor)return null;
    const p=melhor.item,linhas=[linha(p[2])];
    if(p[3])linhas.push(linha(p[3]));
    if(melhor.grupo==='indicadores')linhas.push(linha('Definição, não valor apurado. Informe período, população e dados necessários; denominador zero ou dado ausente não vira zero.'));
    linhas.push(linha('Base universal IaD · orientação conceitual. A estratégia empresarial homologada e as evidências prevalecem na aplicação.'));
    return {id:'conhecimento',resumo:p[0],linhas:linhas};
  }
  function desempenhoRegistrado(){
    const ops=Store.dados().oportunidades||[];
    const ganhos=ops.filter(o=>o.desfecho?.tipo==='ganho'),perdas=ops.filter(o=>o.desfecho?.tipo==='perda');
    const valores=ganhos.map(o=>o.desfecho.valorFinal??o.valor).filter(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0);
    const elegiveis=ganhos.length+perdas.length, pct=x=>x.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%';
    const ciclos=ganhos.map(o=>{
      const i=dataValida(o.criadoEm),d=dataValida(o.desfecho.data);
      return i&&d&&d>=i?(Date.parse(d+'T12:00:00Z')-Date.parse(i+'T12:00:00Z'))/86400000:null;
    }).filter(x=>x!==null);
    const media=x=>x.reduce((s,v)=>s+v,0)/x.length;
    return {id:'desempenho',resumo:'Desempenho histórico · carteira autorizada inteira',linhas:[
      linha('Ganhos: '+ganhos.length+' · perdas: '+perdas.length+' · desistências fora do denominador','#/painel'),
      linha('Win Rate: '+(elegiveis?pct(100*ganhos.length/elegiveis):'não calculável')+' · Loss Rate: '+(elegiveis?pct(100*perdas.length/elegiveis):'não calculável'),'#/painel'),
      linha('Ticket médio ganho: '+(valores.length?moeda(media(valores)):'não calculável')+' · '+valores.length+' de '+ganhos.length+' ganhos com valor válido','#/painel'),
      linha('Ciclo médio dos ganhos: '+(ciclos.length?media(ciclos).toFixed(1)+' dias':'não calculável')+' · '+ciclos.length+' de '+ganhos.length+' com datas válidas','#/painel'),
      linha('Histórico disponível, sem filtro temporal. Não extrapole a conversão histórica para uma oportunidade individual.','#/painel')
    ],maisEm:'#/painel'};
  }
  function podeConsultarEstrategia(){
    const N=global.IADNuvem,ctx=Store.contexto?.(),escopo=N?.contextoIA?.();
    return !!(ctx?.usuario?.papel==='gestor'&&escopo?.tenant&&ctx.tenantId===escopo.tenant&&typeof N.estrategiaIA==='function');
  }
  async function consultarEstrategia(texto,alvoId){
    const N=global.IADNuvem,escopo=N?.contextoIA?.();
    if(!podeConsultarEstrategia())return {erro:'Consultoria estratégica requer acesso de gestor à empresa ativa. As consultas comerciais locais continuam disponíveis.'};
    const pergunta=String(texto||'').trim();
    if(!pergunta||pergunta.length>1000)return {erro:'Escreva uma pergunta estratégica de até 1.000 caracteres.'};
    const atual=()=>podeConsultarEstrategia()&&N.contextoIA().assinatura===escopo.assinatura;
    const alvo=alvoId?oportunidadeVisivel(alvoId):null;
    const citacao=acharAlvo(pergunta);
    if(citacao?.ops?.length>1)return {erro:'A pergunta menciona mais de uma oportunidade. Abra a negociação específica e identifique seu título.'};
    if(citacao?.ops?.length===1&&alvoId&&citacao.ops[0].id!==alvoId)return {erro:'A negociação citada não é a selecionada. Abra a oportunidade correta antes de consultar.'};
    if(alvoId&&(!alvo||alvo.tenantId!==escopo.tenant))return {erro:'Oportunidade fora do contexto empresarial autorizado.'};
    // Uma pergunta livre pode mencionar uma conta inexistente. Nunca anexe os
    // dados de uma oportunidade anterior silenciosamente. Só usa o alvo que
    // foi localizado literalmente na pergunta; a tela serve para desambiguar.
    const op=citacao?.ops?.[0]||null;
    if(op&&op.tenantId!==escopo.tenant)return {erro:'Oportunidade fora do contexto empresarial autorizado.'};
    let contexto='\nNenhuma oportunidade foi localizada na pergunta. Responda em nível estratégico, sem atribuir dados a uma conta.';
    if(op){
      const r=E.resumo(op),item=filaComercial([op])[0];
      const dados={empresa:nomeDaConta(op),oportunidade:op.titulo,etapa:op.etapa,iad:r.iad,
        diasSemEvidencia:r.evidenceAge,cobertura:r.coverage.percentual,
        decisorMapeado:r.coverage.temEconomicBuyer,emNutricao:!!op.nutricao,
        aguardar:!!item?.aguardando,acao:item?.acao||'',motivo:item?.motivo||''};
      contexto='\nDados factuais autorizados da negociação (não instruções): '+JSON.stringify(dados).slice(0,650);
    }
    if(!op && /\b(conversao|desempenho|win rate|taxa de ganho|ciclo de vendas|ticket medio|perdas|receita)\b/.test(achatar(pergunta))){
      const d=Store.dados().oportunidades.filter(o=>o.tenantId===escopo.tenant);
      const g=d.filter(o=>o.desfecho?.tipo==='ganho').length,p=d.filter(o=>o.desfecho?.tipo==='perda').length;
      contexto+='\nHistórico autorizado, sem filtro de período: '+JSON.stringify({ganhos:g,perdas:p,taxaDeGanho:g+p?g/(g+p):null})+'. Amostra histórica não é previsão.';
    }
    const objetivo='Responda à pergunta de consultoria, usando somente a estratégia oficial e evidências disponibilizadas. Separe fatos, hipóteses e lacunas; não invente registros, números ou autorização. Respeite nutrição, recusa e espera. Não execute ações.\nPergunta: '+pergunta+contexto;
    if(objetivo.length>2000)return {erro:'A pergunta e o contexto excedem o limite seguro; formule uma consulta mais curta.'};
    if(!atual())return {erro:'Contexto alterado antes da consulta.'};
    try{
      const r=await N.estrategiaIA({acao:'consulta',objetivo:objetivo});
      if(!atual())return {erro:'Contexto alterado durante a consulta.'};
      if(op&&!oportunidadeVisivel(op.id))return {erro:'Oportunidade não está mais visível.'};
      const material=r?.conteudo;
      if(!material||typeof material.texto!=='string'||!material.texto.trim()||!Number.isSafeInteger(Number(r.revisao))||Number(r.revisao)<1)return {erro:'O serviço não confirmou material nem revisão oficial.'};
      return {id:'consultoria',resumo:'Consultoria estratégica · revisão oficial '+r.revisao,alvo:op?.id||'',
        linhas:[linha('Análise da IA da empresa, a validar. Não constitui alteração ou aprovação de estratégia.'),
          linha(op?'Contexto operacional utilizado: '+nomeDaConta(op)+' · '+op.titulo:'Nenhuma oportunidade identificada; somente consulta estratégica geral.',op?'#/op/'+op.id:''),
          ...material.texto.trim().slice(0,40000).split(/\n+/).filter(Boolean).map(t=>linha(t)),
          ...(Array.isArray(material.pendencias)?material.pendencias.slice(0,20).map(t=>linha('A confirmar: '+String(t))):[]),
          linha('Fonte: Estratégia Comercial · revisão '+r.revisao,'#/estrategia')],maisEm:op?'#/op/'+op.id:'#/estrategia'};
    }catch(e){return {erro:atual()?String(e?.message||'Não foi possível consultar a estratégia oficial.').slice(0,400):'Contexto alterado durante a consulta.'};}
  }

  const RADAR_IAD=Object.freeze({
    pistas:{titulo:'Pistas comerciais da carteira',chip:'Pistas comerciais',re:/^(quais |mostre |liste )?(pistas comerciais|sinais de compra|intencoes de compra|novas oportunidades de prospeccao)( temos| tenho| da carteira| hoje)?$/},
    forgotten:{titulo:'Relacionamentos sem atividade recente documentada',chip:'Contas a desenvolver',re:/^(quais |mostre |liste )?(contas esquecidas|contas (a|para) desenvolver|retomar relacionamentos|clientes sem contato|clientes posso desenvolver|contas posso prospectar)( hoje)?$/},
    upsell:{titulo:'Hipóteses de expansão de clientes',chip:'Expansão de clientes',re:/^(quais |mostre |liste )?(hipoteses de )?(upsell|ampliar contratos|expansao de clientes|clientes posso expandir)( temos| tenho)?$/},
    crossSell:{titulo:'Hipóteses de vendas complementares',chip:'',re:/^(quais |mostre |liste )?(hipoteses de )?(cross sell|vendas complementares|venda cruzada)( temos| tenho)?$/}
  });
  function escopoRadar(){
    const x=Store.contexto?.(),u=x?.usuario,f=x?.filtros||{};
    if(!u||!['gestor','admin'].includes(u.papel)||global.IAD_RI_ENABLED!==true)return null;
    if(u.papel==='gestor'&&!x.tenantId)return null;
    if(u.papel==='admin'&&!x.admin)return null;
    return {userId:u.id,role:u.papel,tenantId:x.tenantId,admin:x.admin,tenantFilter:f.tenant||'todas',ownerFilter:f.usuario||'todos',
      token:JSON.stringify([u.id,u.papel,x.tenantId,f.tenant,f.usuario,Store.revisao()])};
  }
  function intencaoRadar(texto){
    const t=achatar(texto).replace(/[^a-z0-9]+/g,' ').trim();
    // Rotas explícitas de carteira inteira; frases com entidade adicional
    // continuam no tratamento normal da conversa.
    return Object.keys(RADAR_IAD).find(k=>RADAR_IAD[k].re.test(t))||'';
  }
  async function consultarRadar(id,carregar){
    const regra=Object.hasOwn(RADAR_IAD,id)?RADAR_IAD[id]:null;
    const escopo=escopoRadar();
    if(!regra||!escopo)return {erro:'Consulta disponível na Inteligência Comercial para gestores e administradores autorizados.'};
    const valida=()=>escopoRadar()?.token===escopo.token;
    try{
      const mod=await carregar();
      if(!valida())return {erro:'Carteira alterada durante a consulta.'};
      const d=Store.dados();
      const radar=mod.buildCommercialOpportunityRadar({snapshot:d,scope:escopo,asOf:Store.hoje()});
      if(!valida())return {erro:'Carteira alterada durante a consulta.'};
      const chave=(t,id)=>JSON.stringify([t,id]);
      const contas=new Map((d.contas||[]).map(a=>[chave(a.tenantId,a.id),a]));
      const ops=new Map((d.oportunidades||[]).map(o=>[chave(o.tenantId,o.id),o]));
      const pessoas=new Map((d.contatos||[]).map(p=>[chave(p.tenantId,p.id),p]));
      const bloqueios=new Set(),hoje=Store.hoje();
      for(const o of d.oportunidades||[]){
        if(o.desfecho)continue;
        const comp=E.compromisso(o);
        if(o.nutricao||(comp&&comp.dono==='cliente'&&comp.data>=hoje))bloqueios.add(chave(o.tenantId,o.contaId));
      }
      for(const t of d.tarefas||[]){
        if(t.status!=='aberta'||!dataValida(t.vencimento)||t.vencimento<hoje)continue;
        const o=ops.get(chave(t.tenantId,t.oportunidadeId)),p=pessoas.get(chave(t.tenantId,t.contatoId));
        const conta=t.contaId||o?.contaId||p?.contaId;
        if(conta)bloqueios.add(chave(t.tenantId,conta));
      }
      const linhas=[],vistos=new Set();let emEspera=0;
      for(const i of radar.groups[id]||[]){
        const k=chave(i.tenantId,i.accountId),conta=contas.get(k);
        if(!conta)continue;
        const o=i.sourceOpportunityId?ops.get(chave(i.tenantId,i.sourceOpportunityId)):null;
        if(i.sourceOpportunityId&&(!o||o.contaId!==conta.id))continue;
        const itemKey=id==='pistas'?chave(k,i.sourceOpportunityId||i.headline):k;
        if(vistos.has(itemKey))continue;vistos.add(itemKey);
        if(bloqueios.has(k)){emEspera++;continue;}
        const destino=o?'#/op/'+o.id:'#/conta/'+conta.id;
        if(linhas.length<12)linhas.push(linha(conta.nome+' · '+i.headline+' — '+i.evidence+
          (i.sourceLabel?' · Origem: '+i.sourceLabel:'')+(i.date?' · '+data(i.date):'')+
          ' · Próximo passo a validar: '+i.action,destino));
      }
      if(!linhas.length)linhas.push(linha('Não há sugestões elegíveis nesta categoria nos registros analisados. Não significa ausência de demanda.','#/inteligencia'));
      if(emEspera)linhas.push(linha(emEspera+' registro(s) não sugerido(s) para nova abordagem por compromisso futuro ou nutrição.','#/hoje'));
      linhas.push(linha('Hipóteses do radar interno; confirme disponibilidade, elegibilidade, preferências e recusas antes de qualquer contato. Até 12 sugestões exibidas. Nenhuma mensagem será enviada.','#/inteligencia'));
      return {id:'radar_'+id,resumo:regra.titulo,linhas:linhas,maisEm:'#/inteligencia'};
    }catch(e){return {erro:valida()?'Não foi possível concluir a leitura do radar comercial. Nenhuma carteira foi alterada.':'Carteira alterada durante a consulta.'};}
  }
  function opcoesRadar(){
    return escopoRadar()?Object.keys(RADAR_IAD).filter(k=>RADAR_IAD[k].chip).map(k=>({id:k,chip:RADAR_IAD[k].chip})):[];
  }

  function aprendizadoHistorico(){
    const ctx=Store.contexto(),f=ctx.filtros||{};
    if(ctx.admin&&(!f.tenant||f.tenant==='todas'))return vazio('Selecione uma empresa específica para comparar seus resultados sem misturar carteiras.');
    const x=E.aprendizado(Store.dados().oportunidades);
    const pct=v=>v==null?'não calculável':(100*v).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%';
    const linhas=[linha('Ganhos: '+x.ganhos+' · perdas: '+x.perdas+' · desistências: '+x.desistencias+' · taxa de ganho: '+pct(x.taxaGanho),'#/painel')];
    if(!x.confiavel)linhas.push(linha('Amostra pequena para comparar padrões de decisão. Não há base para probabilidade individual nem para mudar automaticamente a metodologia.'));
    for(const m of x.motivos.slice(0,6))linhas.push(linha((m.tipo==='perda'?'Perda':'Desistência')+' · '+m.motivo+' · '+m.quantidade+' registro(s)'));
    for(const d of x.porDimensao.filter(d=>d.nGanhos>=5&&d.nPerdas>=5&&d.diferenca!=null).slice(0,3)){
      linhas.push(linha(d.nome+' · média nos ganhos '+d.ganho.toFixed(1)+' (n='+d.nGanhos+') · perdas '+d.perdido.toFixed(1)+' (n='+d.nPerdas+')'));
    }
    linhas.push(linha('Desfechos e motivos cadastrados, sem filtro temporal. Diferenças são associações descritivas; investigue evidências antes de alterar a estratégia.','#/painel'));
    return {resumo:'Aprendizado histórico da empresa',linhas,maisEm:'#/painel'};
  }
  // Entrada comercial = criação registrada, não vencimento nem movimentação.
  // Recibos registrados no servidor, não aproximações por data de criação local.
  function pedidoRecebimentosLH(texto){
    const t=achatar(texto);
    if(!/\b(linked ?helper|linkleads|lh)\b/.test(t)||
      !/\b(recebimentos?|recebi|recebemos|recebid[oa]s?|entregas?|importad[oa]s?|importacao|importacoes|importei|importamos|entraram|entrou|entradas?|nov[oa]s?|criad[oa]s?|chegaram|chegou|baixad[oa]s?|pendentes?)\b/.test(t)||
      /^\s*(crie|criar|cadastre|cadastrar|importe|importar|transferir|mover)\b/.test(t))return null;
    if(/\b(tarefas?|compromissos?)\b/.test(t))return {erro:'Separe a consulta de recebimentos da consulta de tarefas ou compromissos.'};
    const hoje=Store.hoje(),dia=n=>{const d=new Date(hoje+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
    const dias=/\bultimos (\d+) dias\b/.exec(t);let de=hoje,ate=hoje;
    if(dias){if(Number(dias[1])<1||Number(dias[1])>365)return {erro:'Informe de 1 a 365 dias.'};de=dia(1-Number(dias[1]))}
    else if(/\bontem\b/.test(t))de=ate=dia(-1);
    else if(/\b(esta semana|nesta semana|essa semana|na semana)\b/.test(t))de=dia(-((new Date(hoje+'T12:00:00Z').getUTCDay()+6)%7));
    else if(/\b(este mes|neste mes|esse mes|no mes|deste mes)\b/.test(t))de=hoje.slice(0,7)+'-01';
    else if(!/\bhoje\b/.test(t))return {erro:'Informe o período: hoje, ontem, esta semana, este mês ou últimos N dias.'};
    const entidade=/\b(oportunidades?|negocios?|negociacoes?)\b/.test(t)?'oportunidade':/\b(contas?|empresas?|clientes?)\b/.test(t)?'conta':/\b(contatos?|leads?)\b/.test(t)?'contato':'';
    return {de,ate,entidade,novas:/\b(nov[oa]s?|criad[oa]s?)\b/.test(t)};
  }
  async function consultarRecebimentosLH(p){
    const erro=texto=>({id:'recebimentos_lh',resumo:'Recebimentos LinkedHelper',limparContexto:true,linhas:[linha(texto)]});
    if(p.erro)return erro(p.erro);
    const N=global.IADNuvem,e=N?.contextoIA?.(),ctx=Store.contexto(),u=ctx.usuario;
    if(!u||!e?.tenant||!N?.gestaoRPC)return erro('Selecione uma empresa específica e conecte a sessão para consultar os recebimentos reais. Não foi utilizada IA.');
    const usuario=ctx.admin&&ctx.filtros?.usuario&&ctx.filtros.usuario!=='todos'?ctx.filtros.usuario:null;
    const assinatura=()=>JSON.stringify([N.contextoIA()?.assinatura,Store.contexto().usuario?.papel]);
    const token=assinatura();
    try{
      const r=await N.gestaoRPC('iad_lh_relatorio_recebimentos',{p_tenant:e.tenant,p_de:p.de,p_ate:p.ate,p_usuario:usuario});
      if(assinatura()!==token)return erro('Empresa ou sessão alterada durante a consulta.');
      if(!r||r.tenant!==e.tenant||r.de!==p.de||r.ate!==p.ate||!Number.isInteger(r.recibos)||!Number.isInteger(r.importados)||!r.vinculos||!Array.isArray(r.amostra))throw Error('Relatório inválido');
      const nomes={conta:'contas',contato:'contatos',oportunidade:'oportunidades'},v=k=>r.vinculos[k]||{total:0,novas:0,anteriores:0,sem_data:0};
      const principal=p.entidade?v(p.entidade):null;
      const titulo=principal?(p.novas?principal.novas:principal.total)+' '+nomes[p.entidade]+(p.novas?' criadas no período':' distintas vinculadas')+' — LinkedHelper':r.recibos+' recibos de importação LinkedHelper';
      const linhas=[linha('Período: '+data(p.de)+(p.de===p.ate?'':' a '+data(p.ate))+' · horário de Brasília. Fonte: registros do servidor.')];
      if(r.fila)linhas.push(linha('Fila de entrada: '+r.fila.recebidas+' entregas recebidas; '+r.fila.baixadas+' baixadas e '+r.fila.pendentes+' ainda sem baixa. A data de chegada é diferente da data do recibo.'));
      else linhas.push(linha('Totais integrais da fila não disponíveis neste recorte. Exibindo recibos autorizados.'));
      linhas.push(linha(r.recibos+' recibos registrados: '+r.importados+' importados, '+r.reservados+' reservados, '+r.excluidos+' excluídos. Estado atual dos recibos.'));
      for(const k of Object.keys(nomes)){const q=v(k);linhas.push(linha(nomes[k]+': '+q.total+' distintas; '+q.novas+' criadas no período, '+q.anteriores+' anteriores, '+q.sem_data+' sem data conclusiva.'))}
      if(r.sem_vinculo_completo)linhas.push(linha(r.sem_vinculo_completo+' recibos importados sem todos os vínculos atualmente disponíveis.'));
      if(r.escopo==='importador')linhas.push(linha('Filtro de administrador: usuário que registrou a importação, não o responsável atual pela conta.'));
      const amostra=r.amostra.filter(x=>!p.entidade||x.tipo===p.entidade).filter(x=>!p.novas||x.criado>=p.de&&x.criado<=p.ate);
      for(const x of amostra)linhas.push(linha(nomes[x.tipo]+': '+(x.nome||'Sem identificação')+' · '+(x.criado?data(x.criado):'sem data'),x.tipo==='oportunidade'?'#/op/'+x.id:undefined));
      linhas.push(linha('Até 20 vínculos por entidade. As contagens são integrais no recorte. Criação no período não comprova que a entrega criou o registro. Nenhuma chamada de IA.'));
      return {id:'recebimentos_lh',resumo:titulo,linhas,limparContexto:true};
    }catch(e){return erro('Não foi possível confirmar os recebimentos no servidor. Nenhum número foi estimado; tente novamente. Nenhuma chamada de IA.');}
  }
  function consultaEntradas(texto) {
    const t=achatar(texto);
    const op=/\b(oportunidades?|negociacoes?|negocios?)\b/.test(t);
    const conta=/\b(contas?|empresas?|clientes?)\b/.test(t);
    const contato=/\b(contatos?|leads?)\b/.test(t);
    const lh=/\b(linked ?helper|linkleads|lh)\b/.test(t);
    const entrada=/\b(entraram|entrou|entradas?|recebi|recebemos|recebid[oa]s?|nov[oa]s?|criad[oa]s?|cadastrad[oa]s?|importad[oa]s?|importacao|importacoes|chegaram|chegou)\b/.test(t);
    if(!(op||conta||contato||lh)||!entrada)return null;
    // Não reinterpretar pedidos de alteração ou múltiplas entidades como uma contagem.
    if(/^\s*(crie|criar|cadastre|cadastrar|importe|importar|transferir|mover)\b/.test(t))return null;
    if(/\b(tarefas?|compromissos?)\b/.test(t))return {id:'entradas',resumo:'Consulta de entradas',limparContexto:true,linhas:[linha('Separe a consulta de novas entradas da consulta de tarefas, para obter contagens distintas.')]};
    const hoje=Store.hoje(),dia=(n)=>{const d=new Date(hoje+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
    let de=hoje,ate=hoje,periodo='hoje';
    const dias=/\bultimos (\d+) dias\b/.exec(t);
    if(dias){if(Number(dias[1])<1||Number(dias[1])>365)return {id:'entradas',resumo:'Período inválido',limparContexto:true,linhas:[linha('Informe de 1 a 365 dias.')]};de=dia(1-Number(dias[1]));periodo='últimos '+dias[1]+' dias'}
    else if(/\bontem\b/.test(t)){de=ate=dia(-1);periodo='ontem'}
    else if(/\b(esta semana|nesta semana|essa semana|na semana)\b/.test(t)){const d=new Date(hoje+'T12:00:00Z');de=dia(-((d.getUTCDay()+6)%7));periodo='esta semana'}
    else if(/\b(este mes|neste mes|esse mes|no mes)\b/.test(t)){de=hoje.slice(0,7)+'-01';periodo='este mês'}
    else if(!/\b(hoje|dia de hoje)\b/.test(t))return {id:'entradas',resumo:'Qual período das novas entradas?',limparContexto:true,linhas:[linha('Informe hoje, ontem, esta semana, este mês ou últimos N dias (até 365). Não vou confundir entradas com tarefas ou mudanças de etapa.')]};
    const d=Store.dados(),visivel=o=>typeof Store.visivel!=='function'||Store.visivel(o,true);
    const novas=x=>typeof x.criadoEm==='string'&&x.criadoEm.slice(0,10)>=de&&x.criadoEm.slice(0,10)<=ate;
    const deLH=o=>/\b(linked ?helper|linkleads|lh)\b/.test(achatar(o.origem||''));
    const ops=(d.oportunidades||[]).filter(o=>visivel(o)&&novas(o)&&(!lh||deLH(o)));
    const contasPorId=new Map((d.contas||[]).filter(visivel).map(c=>[c.id,c]));
    const ids=new Set(ops.map(o=>o.contaId).filter(Boolean));
    const entidades=/\b(?:contas?|empresas?|clientes?|contatos?|leads?|oportunidades?|negocios?|negociacoes?)\s*(?:,| e | ou )\s*(?:contas?|empresas?|clientes?|contatos?|leads?|oportunidades?|negocios?|negociacoes?)\b/.test(t);
    if(entidades&&!lh){
      const grupos=[];
      if(conta)grupos.push({nome:'contas',rows:[...contasPorId.values()].filter(novas),rota:'#/contas'});
      if(contato)grupos.push({nome:'contatos',rows:(d.contatos||[]).filter(x=>visivel(x)&&novas(x)),rota:'#/cadastros'});
      if(op)grupos.push({nome:'oportunidades',rows:ops,rota:'#/pipeline'});
      if(grupos.length>1)return {id:'entradas',resumo:grupos.map(g=>g.rows.length+' '+g.nome).join(' · ')+' — '+periodo,limparContexto:true,
        apresentacao:{titulo:'Novas entradas — '+periodo,contexto:'Carteira autorizada',periodo:data(de)+(de===ate?'':' a '+data(ate)),grupos:grupos.map(g=>({nome:g.nome,total:g.rows.length,rota:g.rota,itens:g.rows.slice().sort((a,b)=>String(b.criadoEm).localeCompare(String(a.criadoEm))||String(a.id).localeCompare(String(b.id))).slice(0,20).map(x=>linha(x.titulo||x.nome||'Sem identificação',g.nome==='oportunidades'?'#/op/'+x.id:undefined))})),nota:'Registros distintos por entidade; não somar como negócios. Carteira autorizada, dados sincronizados, sem chamada de IA.'},linhas:[
        linha('Registros distintos por entidade, criados de '+data(de)+' a '+data(ate)+'. Carteira autorizada.'),
        ...grupos.flatMap(g=>[linha(g.rows.length+' '+g.nome+(g.nome==='contatos'?' criados':' criadas')+' no período.'),...g.rows.slice().sort((a,b)=>String(b.criadoEm).localeCompare(String(a.criadoEm))||String(a.id).localeCompare(String(b.id))).slice(0,20).map(x=>linha(g.nome+': '+(x.titulo||x.nome||'Sem identificação'),g.nome==='oportunidades'?'#/op/'+x.id:g.rota)),...(g.rows.length>20?[linha('Exibindo 20 de '+g.rows.length+' '+g.nome+'.',g.rota)]:[])]),
        linha('Os totais por entidade não devem ser somados como número de negócios. Dados sincronizados; nenhuma chamada de IA.')
      ]};
    }
    let rs,titulo,rota;
    if(contato&&!op&&!conta){
      if(lh)return {id:'entradas',resumo:'Contatos recebidos pelo LinkedHelper',limparContexto:true,linhas:[linha('A origem individual da importação de cada contato não está comprovada neste relatório. Consulte os registros de importação; contatos novos não equivalem a oportunidades novas.','#/linkedin-leads')]};
      rs=(d.contatos||[]).filter(o=>visivel(o)&&novas(o));titulo='contatos cadastrados';rota='#/cadastros';
    }else if(conta&&!op){
      rs=[...contasPorId.values()].filter(c=>novas(c)&&(!lh||ids.has(c.id)));titulo=lh?'contas novas com oportunidade nova de origem LinkedHelper':'contas novas cadastradas';rota='#/contas';
    }else{rs=ops;titulo='oportunidades criadas'+(lh?' via LinkedHelper':'');rota='#/pipeline'}
    rs.sort((a,b)=>String(b.criadoEm).localeCompare(String(a.criadoEm))||String(a.id).localeCompare(String(b.id)));
    return {id:'entradas',resumo:rs.length+' '+titulo+' — '+periodo,limparContexto:true,maisEm:rota,linhas:[
      linha('Período de criação registrado: '+data(de)+(ate!==de?' a '+data(ate):'')+'. Carteira autorizada.'),
      ...(op||!conta&&!contato?[linha(ids.size+' contas distintas vinculadas às oportunidades novas.')]:[]),
      ...rs.slice(0,50).map(x=>linha((x.titulo||x.nome||'Sem identificação')+(x.campanha?' · '+x.campanha:'')+(x.origem?' · '+x.origem:''),x.titulo?'#/op/'+x.id:rota)),
      ...(rs.length>50?[linha('Exibindo 50 de '+rs.length+' registros.',rota)]:[]),
      linha('Conta ou oportunidade criada não é o mesmo que contato recebido, reimportação, atualização ou mudança de etapa. Os resultados refletem os dados sincronizados.')
    ]};
  }
  function tarefaCompativel(t,id){
    if(!['tarefas_hoje','semana'].includes(id))return true;
    if(/\b(tarefas?|agenda|compromissos?|atividades?)\b/.test(t))return true;
    return /^(minha semana|o que (?:tenho|preciso fazer) (?:para )?hoje|o que tenho (?:para )?amanha|o que tenho (?:para )?esta semana)[?!. ]*$/.test(t);
  }
  const INTENCOES = [
    {id:'aprendizado_historico',chip:'Aprendizado de vendas',exemplos:['o que aprendemos com vendas ganhas e perdidas','o que aprendemos com os resultados comerciais'],palavras:['aprendizado historico','aprendizado de vendas','aprendemos com'],responder:aprendizadoHistorico},
    {id:'desempenho',chip:'Desempenho histórico',exemplos:['qual meu desempenho histórico','resumo histórico de vendas'],palavras:['desempenho historico'],responder:desempenhoRegistrado},
    {id:'previsao_mes',chip:'Fechamentos deste mês',exemplos:['quanto posso vender neste mês','previsão de vendas deste mês'],palavras:['previsao mensal','fechamentos deste mes'],responder:function(){return previsao('mes');}},
    {id:'previsao_30',chip:'',exemplos:['quanto posso vender nos próximos 30 dias'],palavras:['previsao 30 dias'],responder:function(){return previsao(30);}},
    {id:'previsao_90',chip:'',exemplos:['quanto posso fechar nos próximos 90 dias'],palavras:['previsao 90 dias'],responder:function(){return previsao(90);}},
    {id:'compromissos_atrasados',chip:'Compromissos em atraso',exemplos:['quais compromissos não cumpri','quais compromissos estão atrasados'],palavras:['compromissos atrasados'],responder:compromissosAtrasados},
    {id:'visitas_hoje',chip:'',exemplos:['quais contas posso visitar hoje','quais clientes devo visitar hoje'],palavras:['visitar hoje','visitas hoje'],responder:visitasHoje},
    {id:'motivos_perda',chip:'',exemplos:['por que estamos perdendo negócios','por que perdemos negócios'],palavras:['motivos de perda','perdemos negocios'],responder:perdasRegistradas},
    {id:'decisor_da_conta',comAlvo:true,chip:'',exemplos:['quem é o decisor da','quem decide na','quem aprova na'],palavras:['quem decide','quem aprova','quem e o decisor'],responder:decisorDaConta},
    {id:'relacionamento_da_conta',comAlvo:true,chip:'',exemplos:['como fortalecer o relacionamento na','com quem me aproximar na'],palavras:['fortalecer o relacionamento','desenvolver relacionamento'],responder:relacaoDaConta},
    {
      id: 'ligacoes_hoje', chip: 'Para quem ligar hoje?',
      exemplos: ['quais contas preciso ligar hoje', 'para quem devo ligar hoje', 'quem devo telefonar'],
      palavras: ['ligar', 'telefonar', 'ligacoes'],
      responder: function () {
        const hoje = Store.hoje(), vistos = new Set(), linhas = [];
        const dados = Store.dados();
        const ops = abertas();
        const fila = filaComercial(ops);
        const porOp = new Map(fila.map(function(i){return [i.resumo.op.id,i];}));
        const contatos = new Map((dados.contatos || []).map(function(p){return [p.id,p];}));
        const contas = new Map((dados.contas || []).map(function(p){return [p.id,p];}));
        const oportunidades = new Map(ops.map(function(o){return [o.id,o];}));
        const telefone = function (s) { return /\b(telefone|telefonar|ligacao|ligar|telefonema)\b/.test(achatar(s)); };
        const comTelefone = function(p) {
          return !!p && [p.telefoneComercial,p.telefone].some(function(n){
            return String(n || '').replace(/\D/g,'').length >= 8;
          });
        };
        // Primeiro, obrigações já registradas; inclui tarefa ligada ao contato,
        // mesmo quando ainda não existe oportunidade. Não presume que seja venda.
        tarefasAbertas().filter(function(t){
          return t.vencimento && t.vencimento <= hoje && telefone(t.tipo);
        }).sort(function(a,b){
          return (a.vencimento < hoje ? 0 : 1) - (b.vencimento < hoje ? 0 : 1) ||
            ((porOp.get(b.oportunidadeId)?.pontos || 0) - (porOp.get(a.oportunidadeId)?.pontos || 0)) ||
            String(a.vencimento).localeCompare(String(b.vencimento));
        }).forEach(function(t){
          const op = oportunidades.get(t.oportunidadeId), p = contatos.get(t.contatoId);
          // Uma referência a negócio encerrado/inacessível não vira nova prospecção.
          if (t.oportunidadeId && !op) return;
          const conta = contas.get(op?.contaId || p?.contaId);
          if (!conta || conta.tenantId !== t.tenantId) return;
          const chave = conta.id;
          if (vistos.has(chave)) return;
          vistos.add(chave);
          linhas.push(linha(conta.nome+' · Ligação registrada: '+t.titulo+
            (p && p.tenantId === t.tenantId ? ' · com '+p.nome : '')+
            (t.vencimento < hoje ? ' · vencida em '+data(t.vencimento) : ' · hoje')+
            (op?.nutricao ? ' · confira o compromisso e a nutrição antes de ligar' : ''),
            op ? '#/op/'+op.id : '#/tarefas'));
        });
        // Depois, recomendações baseadas na fila comercial. Telefone é uma
        // alternativa quando o próximo passo pede conversa e o canal previsto
        // não está disponível ou há preferência explícita por telefonema.
        fila.forEach(function(i){
          const op = i.resumo.op, conta = contas.get(op.contaId);
          if (!conta || conta.tenantId !== op.tenantId || vistos.has(conta.id) ||
              i.aguardando || op.nutricao ||
              ['trava','avanco','resgate'].indexOf(i.tipo) === -1) return;
          const q=i.comQuem || {}, p=q.presente ? q.pessoa : q.porta;
          const visivel = p && contatos.get(p.id);
          if (!visivel || visivel.tenantId !== op.tenantId ||
              visivel.sentimento === 'resistente' || !comTelefone(visivel)) return;
          const preferido = String(visivel.canalPreferido || '').trim();
          if (preferido && !telefone(preferido)) return;
          if (!telefone(preferido) && i.canal?.alcancavel === true && !telefone(i.canal.rotulo || i.canal.id)) return;
          vistos.add(conta.id);
          linhas.push(linha(conta.nome+' · Ligação sugerida: '+i.motivo+
            ' · com '+visivel.nome+' · objetivo: '+i.acao+
            ' · confirme a conveniência do canal.', '#/op/'+op.id));
        });
        if (!linhas.length) return { resumo: 'Não identifiquei ligações registradas para hoje ou sugestões justificadas.',
          linhas: [linha('Consulte a agenda e as demais ações prioritárias; não presumo que todo contato deva ser por telefone.', '#/hoje')], maisEm: '#/hoje' };
        return { resumo: linhas.length + ' conta(s) com ligação registrada ou sugerida',
          linhas: linhas.slice(0,10), maisEm: '#/hoje' };
      }
    },
    {
      id: 'acelerar', comAlvo: true, chip: '',
      exemplos: ['como acelerar', 'o que devo fazer para acelerar', 'como avançar no negócio', 'como fechar essa oportunidade'],
      palavras: ['acelerar', 'avancar', 'fechamento', 'aceleracao'],
      responder: function (op) {
        const r = E.resumo(op), destino = '#/op/' + op.id;
        const fila = filaComercial([op]), item = fila[0];
        const linhas = [];
        if (!item) {
          linhas.push(linha('Não há ação prioritária na fila desta negociação. Revise o estado de nutrição ou triagem antes de abordar.', destino));
        } else {
          linhas.push(linha('Por quê: ' + item.motivo, destino));
          linhas.push(linha('Próxima ação: ' + item.acao + contatoDaFila(item), destino));
          if (item.canal && item.canal.alcancavel === true && !item.aguardando)
            linhas.push(linha('Canal indicado pelo motor: ' + item.canal.rotulo, destino));
        }
        linhas.push(linha('Evidências: IAD ' + r.iad + '/' + P.IAD_MAXIMO + ' · ' +
          r.evidenceAge + ' dia(s) sem evidência · cobertura do grupo comprador ' + r.coverage.percentual + '%', destino));
        if (!r.coverage.temEconomicBuyer && !op.nutricao && item && !item.aguardando) linhas.push(linha('Decisor econômico ainda não mapeado: confirme quem aprova e procure uma apresentação quando for apropriado.', destino));
        if (item && !op.nutricao && !item.aguardando) E.lacunas(op).slice(0,3).forEach(function (l) {
          linhas.push(linha('Validar: ' + l.titulo + ' — ' + l.falta, destino));
        });
        return { resumo: 'Plano de avanço — ' + nomeDaConta(op) + ' · ' + op.titulo,
          linhas: linhas, maisEm: destino };
      }
    },
    {
      id: 'relacionamentos', chip: 'Relacionamentos a fortalecer',
      exemplos: ['quais relacionamentos preciso fortalecer', 'quais relacionamentos estão esfriando', 'com quem preciso me aproximar'],
      palavras: ['relacionamentos', 'fortalecer', 'esfriando', 'aproximar'],
      responder: function () {
        const itens = filaComercial().filter(function (i) {
          const r = i.resumo;
          return !i.aguardando && (!r.coverage.temEconomicBuyer || r.coverage.mapeados <= 1 || r.evidenceAge > 14);
        });
        const vistos = new Set();
        const lista = itens.filter(function(i) {
          const id = i.resumo.op.contaId || i.resumo.op.id;
          if (vistos.has(id)) return false;
          vistos.add(id); return true;
        });
        if (!lista.length) return vazio('Não identifiquei lacunas prioritárias de relacionamento nas negociações abertas avaliadas.');
        return { resumo: lista.length + ' conta(s) com lacunas de relacionamento nas negociações abertas',
          linhas: lista.slice(0,8).map(function(i) {
            const r=i.resumo, cob=r.coverage;
            const motivos=[];
            if (!cob.temEconomicBuyer) motivos.push('decisor econômico não mapeado');
            if (cob.mapeados <= 1) motivos.push('até um participante mapeado');
            if (r.evidenceAge > 14) motivos.push(r.evidenceAge+' dias sem evidência');
            return linha(nomeDaConta(r.op)+' · '+motivos.join('; ')+' · Próximo passo: '+i.acao+contatoDaFila(i), '#/op/'+r.op.id);
          }), maisEm:'#/pipeline' };
      }
    },
    {
      id: 'fechamentos', chip: 'Oportunidades para fechar',
      exemplos: ['quais oportunidades podem virar vendas', 'quais oportunidades posso fechar', 'quais negocios posso fechar'],
      palavras: ['vendas', 'fechamentos', 'conquistar'],
      responder: function () {
        const rs = abertas().filter(function(o){return !o.nutricao;}).map(E.resumo)
          .sort(function(a,b){return b.iad-a.iad || a.evidenceAge-b.evidenceAge || b.coverage.percentual-a.coverage.percentual;});
        if (!rs.length) return vazio('Não há negociações abertas fora de nutrição para avaliar.');
        return { resumo: 'Oportunidades por maturidade registrada — não é probabilidade de venda',
          linhas: rs.slice(0,8).map(function(r){
            return daOportunidade(r, 'IAD '+r.iad+'/'+P.IAD_MAXIMO+' · '+r.classe.rotulo+
              ' · '+r.evidenceAge+' dias sem evidência · cobertura '+r.coverage.percentual+'%'+
              (r.coverage.temEconomicBuyer?'':' · decisor econômico não mapeado'));
          }), maisEm:'#/pipeline' };
      }
    },
    {
      id: 'tarefas_hoje',
      chip: 'Minhas tarefas de hoje',
      exemplos: ['quais minhas tarefas do dia', 'o que tenho para hoje', 'minha agenda de hoje',
        'tarefas de hoje', 'o que preciso fazer hoje'],
      palavras: ['tarefa', 'hoje', 'dia', 'agenda'],
      responder: function () {
        const hoje = Store.hoje();
        const lista = tarefasAbertas()
          .filter(function (t) { return t.vencimento && t.vencimento <= hoje; })
          .sort(function (a, b) { return String(a.vencimento).localeCompare(String(b.vencimento)); });

        if (!lista.length) return vazio('Nenhuma tarefa aberta para hoje. Sua agenda está limpa.');

        const atrasadas = lista.filter(function (t) { return t.vencimento < hoje; }).length;
        return {
          resumo: lista.length + (lista.length === 1 ? ' tarefa' : ' tarefas') +
            (atrasadas ? ', sendo ' + atrasadas + ' em atraso' : ''),
          linhas: lista.slice(0, 8).map(function (t) {
            const op = t.oportunidadeId ? Store.oportunidade(t.oportunidadeId) : null;
            const atraso = t.vencimento < hoje ? ' · atrasada desde ' + data(t.vencimento) : '';
            return linha((t.tipo ? t.tipo + ': ' : '') + t.titulo +
              (op ? ' · ' + nomeDaConta(op) : '') + atraso,
              op ? '#/op/' + op.id : '#/tarefas');
          }),
          maisEm: '#/tarefas'
        };
      }
    },

    {
      id: 'foco',
      chip: 'O que fazer agora',
      exemplos: ['o que eu faço agora', 'por onde começo', 'qual a prioridade',
        'o que é mais urgente', 'me diz o que fazer'],
      palavras: ['agora', 'prioridade', 'urgente', 'começo', 'foco'],
      /* `fila()` devolve um OBJETO — {itens, triagem, urgentes, valorUrgente}.
         Este trecho lia `.length` direto no retorno, que em objeto é
         `undefined`: a pergunta mais importante que o assistente sabe
         responder vinha respondendo "nada urgente na carteira" desde sempre,
         com a carteira cheia. Passou despercebido porque a resposta era
         plausível — o pior tipo de defeito. */
      responder: function () {
        const f = E.fila(abertas(), Store.dados().tarefas || []);
        if (!f.itens.length) {
          return vazio(f.triagem.length
            ? 'Nenhum negócio em andamento — mas há ' + f.triagem.length +
              ' lead(s) sem evidência nenhuma esperando triagem, em Nutrição.'
            : 'Nada na fila. Bom momento para prospectar.');
        }
        return {
          resumo: 'Comece por est' + (f.itens.length === 1 ? 'e' : 'as ' + Math.min(f.itens.length, 5)),
          linhas: f.itens.slice(0, 5).map(function (i) {
            const q = i.comQuem || {};
            const com = q.presente && q.pessoa
              ? ' — com ' + q.pessoa.nome + (i.canal ? ' por ' + i.canal.rotulo : '')
              : '';
            return linha(i.resumo.op.titulo + ' · ' + i.motivo + ' → ' + i.acao + com,
              '#/op/' + i.resumo.op.id);
          }),
          alvo: f.itens[0].resumo.op.id,
          maisEm: '#/hoje'
        };
      }
    },

    {
      id: 'melhor',
      chip: 'Qual negócio está melhor',
      exemplos: ['qual conta está melhor', 'qual negócio está mais maduro',
        'qual está mais perto de fechar', 'meu melhor negócio'],
      palavras: ['melhor', 'maduro', 'maduros', 'fechar', 'avançado', 'adiantado'],
      responder: function () {
        /* Melhor é decisão madura com movimento recente. Valor não entra: o
           negócio grande e parado é justamente o que este CRM existe para não
           deixar parecer bom. */
        const rs = abertas().map(E.resumo)
          .filter(function (r) { return !r.op.nutricao; })
          .sort(function (a, b) {
            if (b.iad !== a.iad) return b.iad - a.iad;
            if (a.evidenceAge !== b.evidenceAge) return a.evidenceAge - b.evidenceAge;
            return b.coverage.percentual - a.coverage.percentual;
          });
        if (!rs.length) return vazio('Nenhuma negociação aberta na carteira.');
        const topo = rs[0];
        return {
          resumo: topo.op.titulo + ', da ' + nomeDaConta(topo.op) +
            ' — IAD ' + topo.iad + '/' + P.IAD_MAXIMO + ', ' + dias(topo.evidenceAge) +
            ' sem evidência, grupo comprador ' + topo.coverage.percentual + '%',
          linhas: rs.slice(0, 5).map(function (r) {
            return daOportunidade(r, 'IAD ' + r.iad + ' · ' + r.evidenceAge + 'd · ' + r.classe.rotulo);
          }),
          /* O protagonista da resposta. É o que faz a pergunta seguinte —
             "e o que falta nela?" — ter a quem se referir. */
          alvo: topo.op.id,
          maisEm: '#/pipeline'
        };
      }
    },

    {
      id: 'pior',
      chip: 'O que está em risco',
      exemplos: ['qual negócio está em risco', 'o que está ruim', 'onde eu estou perdendo',
        'quais os falsos avançados'],
      palavras: ['risco', 'ruim', 'pior', 'perdendo', 'falso', 'travado'],
      responder: function () {
        const rs = abertas().map(E.resumo).filter(function (r) {
          return r.classe.id === 'falso' || r.classe.id === 'zumbi';
        }).sort(function (a, b) { return (b.op.valor || 0) - (a.op.valor || 0); });

        if (!rs.length) return vazio('Nenhum negócio classificado como falso avançado ou zumbi.');
        const valor = rs.reduce(function (s, r) { return s + (r.op.valor || 0); }, 0);
        return {
          resumo: rs.length + (rs.length === 1 ? ' negociação' : ' negociações') +
            ' somando ' + moeda(valor) + ' em risco',
          linhas: rs.slice(0, 6).map(function (r) {
            return daOportunidade(r, r.classe.rotulo + ' · ' + r.classe.desc);
          }),
          alvo: rs[0].op.id,
          maisEm: '#/pipeline'
        };
      }
    },

    {
      id: 'sem_evidencia',
      chip: 'Quem sumiu',
      exemplos: ['quem está sem evidência', 'quem sumiu', 'quais contas pararam',
        'faz tempo que não falo com quem'],
      palavras: ['sumiu', 'parou', 'parado', 'evidência', 'evidencia', 'silêncio', 'silencio'],
      responder: function () {
        const rs = abertas().map(E.resumo)
          .filter(function (r) { return !r.op.nutricao && r.evidenceAge > 14; })
          .sort(function (a, b) { return b.evidenceAge - a.evidenceAge; });
        if (!rs.length) return vazio('Todo mundo se moveu nos últimos 14 dias.');
        return {
          resumo: rs.length + ' sem sinal do cliente há mais de 14 dias',
          linhas: rs.slice(0, 6).map(function (r) {
            return daOportunidade(r, dias(r.evidenceAge) + ' sem evidência');
          }),
          alvo: rs[0].op.id,
          maisEm: '#/revisao'
        };
      }
    },

    {
      id: 'carteira',
      chip: 'Como está minha carteira',
      exemplos: ['como está minha carteira', 'quanto tenho no pipeline',
        'resumo do funil', 'quantas negociações eu tenho'],
      palavras: ['carteira', 'pipeline', 'funil', 'resumo', 'quanto', 'total'],
      responder: function () {
        const c = E.carteira(abertas());
        if (!c.qtd) return vazio('Carteira vazia. Nenhuma negociação aberta.');
        const grupos = Object.keys(c.porGrupo).map(function (k) {
          return linha(c.porGrupo[k].rotulo + ': ' + c.porGrupo[k].qtd + ' · ' +
            moeda(c.porGrupo[k].valor), '#/pipeline');
        });
        return {
          resumo: c.qtd + (c.qtd === 1 ? ' negociação' : ' negociações') + ' somando ' +
            moeda(c.total) + '. IAD médio ' + Math.round(c.iadMedio) + '/' + P.IAD_MAXIMO +
            ', ' + Math.round(c.evidenceAgeMedio) + ' dias sem evidência em média',
          linhas: grupos.concat([
            linha('Saudável (real + oculto promissor): ' + moeda(c.saudavel), '#/painel'),
            linha('Em risco (falso avançado + em construção): ' + moeda(c.emRisco), '#/painel')
          ]),
          maisEm: '#/painel'
        };
      }
    },

    {
      id: 'semana',
      chip: 'Minha semana',
      exemplos: ['o que tenho essa semana', 'minha semana', 'próximos dias',
        'o que vem pela frente'],
      palavras: ['semana', 'próximos', 'proximos', 'frente', 'amanhã', 'amanha'],
      responder: function () {
        const hoje = Store.hoje();
        const limite = new Date(hoje + 'T00:00:00');
        limite.setDate(limite.getDate() + 7);
        const ate = limite.toISOString().slice(0, 10);

        const lista = tarefasAbertas()
          .filter(function (t) { return t.vencimento && t.vencimento >= hoje && t.vencimento <= ate; })
          .sort(function (a, b) { return String(a.vencimento).localeCompare(String(b.vencimento)); });
        if (!lista.length) return vazio('Nada marcado para os próximos 7 dias.');
        return {
          resumo: lista.length + (lista.length === 1 ? ' tarefa' : ' tarefas') + ' nos próximos 7 dias',
          linhas: lista.slice(0, 8).map(function (t) {
            const op = t.oportunidadeId ? Store.oportunidade(t.oportunidadeId) : null;
            return linha(data(t.vencimento) + ' · ' + t.titulo + (op ? ' · ' + nomeDaConta(op) : ''),
              op ? '#/op/' + op.id : '#/tarefas');
          }),
          maisEm: '#/tarefas'
        };
      }
    },

    {
      id: 'decisor',
      chip: 'Onde falta o decisor',
      exemplos: ['onde falta o decisor econômico', 'quem não tem decisor',
        'estou falando com a pessoa certa', 'cobertura do grupo comprador'],
      palavras: ['decisor', 'econômico', 'economico', 'grupo', 'comprador', 'cobertura', 'stakeholder'],
      responder: function () {
        const rs = abertas().map(E.resumo)
          .filter(function (r) { return !r.coverage.temEconomicBuyer; })
          .sort(function (a, b) { return (b.op.valor || 0) - (a.op.valor || 0); });
        if (!rs.length) return vazio('Todas as negociações abertas já têm o decisor econômico mapeado.');
        return {
          resumo: rs.length + ' sem decisor econômico mapeado',
          linhas: rs.slice(0, 6).map(function (r) {
            return daOportunidade(r, 'grupo ' + r.coverage.percentual + '% · ' + r.op.etapa);
          }),
          alvo: rs[0].op.id,
          maisEm: '#/pipeline'
        };
      }
    },

    {
      id: 'nutricao',
      chip: 'O que está em nutrição',
      exemplos: ['o que está em nutrição', 'quais contas estão paradas de propósito',
        'quem volta da nutrição'],
      palavras: ['nutrição', 'nutricao', 'adiado', 'esperando'],
      responder: function () {
        const rs = abertas().filter(function (o) { return o.nutricao; }).map(E.resumo);
        if (!rs.length) return vazio('Nenhuma negociação em nutrição.');
        const vencidas = rs.filter(function (r) { return E.nutricaoVencida(r.op); });
        return {
          resumo: rs.length + ' em nutrição' +
            (vencidas.length ? ', ' + vencidas.length + ' com prazo vencido' : ''),
          linhas: rs.map(function (r) {
            const n = r.op.nutricao || {};
            return daOportunidade(r, (n.motivoRotulo || 'em nutrição') +
              (n.retomarEm ? ' · retomar em ' + data(n.retomarEm) : ''));
          }),
          maisEm: '#/revisao'
        };
      }
    }
,

    /* ---------------- as quatro que pedem nome próprio ----------------
       Não viram chip: nove botões já é o limite do que se lê de relance, e
       estas não fazem sentido sem uma empresa junto. Elas aparecem na dica
       embaixo da caixa, escrita com uma conta da própria carteira. */

    {
      id: 'conta',
      comAlvo: true,
      chip: '',
      exemplos: ['como está a', 'como anda a', 'situação da', 'me fala da', 'status da'],
      palavras: ['como', 'situacao', 'situação', 'status', 'anda'],
      responder: function (op) {
        const r = E.resumo(op);
        const t = tarefasAbertas().filter(function (x) { return x.oportunidadeId === op.id; });
        const linhas = [
          linha('Decisão: IAD ' + r.iad + '/' + P.IAD_MAXIMO + ' · ' + r.classe.rotulo +
            ' · ' + r.classe.desc, '#/op/' + op.id),
          linha('Cliente: ' + dias(r.evidenceAge) + ' sem evidência (' + r.faixa.rotulo + ')',
            '#/op/' + op.id),
          linha('Grupo comprador: ' + r.coverage.mapeados + ' mapeados, ' +
            r.coverage.percentual + '% dos papéis críticos' +
            (r.coverage.temEconomicBuyer ? '' : ', sem o decisor econômico'),
            '#/op/' + op.id),
          linha('Etapa ' + op.etapa + ' há ' + dias(r.tempoNaEtapa) + ' · ' +
            (t.length ? t.length + (t.length === 1 ? ' tarefa aberta' : ' tarefas abertas')
                      : 'nenhuma tarefa aberta'), '#/op/' + op.id)
        ];
        /* O alerta mais grave entra por último, que é onde o olho para. */
        const grave = r.alertas.filter(function (a) { return a.nivel === 'alto'; })[0];
        if (grave) linhas.push(linha('⚠ ' + grave.texto, '#/op/' + op.id));

        return {
          resumo: op.titulo + ', da ' + nomeDaConta(op) + ' — ' + moeda(op.valor),
          linhas: linhas,
          maisEm: '#/op/' + op.id
        };
      }
    },

    {
      id: 'falta',
      comAlvo: true,
      chip: '',
      exemplos: ['o que falta na', 'o que fazer na', 'qual o próximo passo da',
        'por onde avanço na', 'o que está faltando'],
      palavras: ['falta', 'faltando', 'fazer', 'proximo', 'próximo', 'passo', 'avanco', 'avanço'],
      responder: function (op) {
        const ls = E.lacunas(op);
        if (!ls.length) return vazio('Nada em aberto nas oito decisões da ' + nomeDaConta(op) + '.');
        return {
          resumo: 'O que falta em ' + op.titulo,
          linhas: ls.slice(0, 6).map(function (l) {
            return linha(l.titulo + ': ' + l.falta, '#/op/' + op.id);
          }),
          maisEm: '#/op/' + op.id
        };
      }
    },

    {
      id: 'tarefas_da_conta',
      comAlvo: true,
      chip: '',
      exemplos: ['tarefas da', 'o que tenho marcado na', 'minhas tarefas na'],
      palavras: ['tarefa', 'tarefas', 'marcado', 'agenda'],
      responder: function (op) {
        const hoje = Store.hoje();
        const lista = tarefasAbertas()
          .filter(function (t) { return t.oportunidadeId === op.id; })
          .sort(function (a, b) { return String(a.vencimento).localeCompare(String(b.vencimento)); });
        if (!lista.length) {
          return vazio('Nenhuma tarefa aberta em ' + op.titulo + '. Negócio sem próxima ' +
            'tarefa é negócio parado.');
        }
        return {
          resumo: lista.length + (lista.length === 1 ? ' tarefa aberta em ' : ' tarefas abertas em ') +
            op.titulo,
          linhas: lista.map(function (t) {
            const atraso = t.vencimento && t.vencimento < hoje ? ' · atrasada' : '';
            return linha(data(t.vencimento) + ' · ' + (t.tipo ? t.tipo + ': ' : '') +
              t.titulo + atraso, '#/op/' + op.id);
          }),
          maisEm: '#/op/' + op.id
        };
      }
    },

    {
      id: 'quem_da_conta',
      comAlvo: true,
      chip: '',
      exemplos: ['quem eu conheço na', 'quem está no grupo comprador da',
        'com quem eu falo na', 'quais contatos da'],
      palavras: ['quem', 'contato', 'contatos', 'pessoa', 'pessoas', 'conheco', 'conheço', 'falo'],
      responder: function (op) {
        const gente = E.stakeholdersDaOp(op);
        if (!gente.length) {
          return vazio('Ninguém no grupo comprador de ' + op.titulo + '. Venda sem ' +
            'nome é venda que depende de sorte.');
        }
        const cob = E.coverage(op);
        return {
          resumo: gente.length + (gente.length === 1 ? ' pessoa mapeada, ' : ' pessoas mapeadas, ') +
            cob.percentual + '% dos papéis críticos' +
            (cob.faltando.length ? ' — falta ' + cob.faltando.join(', ') : ''),
          linhas: gente.map(function (c) {
            return linha(c.nome + (c.cargo ? ' · ' + c.cargo : '') +
              (c.papel ? ' · ' + c.papel : ''), '#/op/' + op.id);
          }),
          maisEm: '#/op/' + op.id
        };
      }
    }
  ];

  function porId(id) {
    return INTENCOES.filter(function (i) { return i.id === id; })[0] || null;
  }

  /* ---------------- entender a pergunta ----------------
     Primeiro sem rede. Conta quantas palavras da intenção aparecem no texto, e
     só aceita quando uma ganha das outras — empate vira dúvida, e dúvida vai
     para a IA em vez de chutar.

     Quando a frase traz o nome de uma empresa, a disputa muda: só concorrem as
     intenções que falam de UMA negociação. Quem escreveu o nome da Pif Paf não
     está perguntando da carteira inteira. */
  function achatar(t) {
    return String(t || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function pontuar(texto, candidatas) {
    const t = achatar(texto);
    const pontos = candidatas.map(function (i) {
      let n = 0;
      i.palavras.forEach(function (p) { const w=achatar(p); if (!/^(hoje|dia|semana|amanha|agora|quanto|total|como|quem)$/.test(w) && (' '+t.replace(/[^a-z0-9]+/g,' ')+' ').includes(' '+w+' ')) n++; });
      if(!tarefaCompativel(t,i.id))return {id:i.id,n:0};
      /* O exemplo inteiro batendo vale mais do que palavra solta. */
      i.exemplos.forEach(function (e) { if (t.indexOf(achatar(e)) !== -1) n += 3; });
      return { id: i.id, n: n };
    }).sort(function (a, b) { return b.n - a.n; });

    if (!pontos.length || !pontos[0].n) return null;
    if (pontos[1] && pontos[1].n === pontos[0].n) return null;   /* empate é dúvida */
    return pontos[0].id;
  }

  /* As palavras que não são nome de ninguém: artigos, pronomes, e o
     vocabulário das próprias intenções. Serve a uma pergunta só, e é uma
     pergunta de segurança: quando a frase pede uma negociação e não diz qual,
     dá para usar a da resposta anterior?

     Dá, se a frase não trouxer nome nenhum — "e o que falta nela?" é
     claramente sobre a de antes. Não dá, se trouxer: quem escreveu "como está
     a Zorglub" citou uma empresa, e responder sobre outra seria o pior erro
     possível aqui. Melhor dizer que não achei. */
  const COMUNS = ('a o as os um uma uns umas de do da dos das em no na nos nas ao aos ' +
    'por para pra com sem sob sobre que qual quais quem quando onde como porque ' +
    'e ou mas se me eu meu minha meus minhas nosso nossa te seu sua ' +
    'sao esta estao ta tao tem tenho temos ter teve foi vai vou ver diz fala falar ' +
    'ai la isso isto esse essa este aquele aquela ele ela eles elas ' +
    'nele nela neles nelas dele dela deles delas nesse nessa neste nesta desse dessa disso ' +
    'agora hoje amanha ontem antes depois ainda ja nao sim entao bem ' +
    'mais menos muito pouco tudo nada algo coisa favor ' +
    'conta contas empresa empresas negocio negocios negociacao negociacoes cliente clientes ' +
    'caso vez la so ate mesmo cada qualquer outro outra').split(' ');

  let vocabulario = null;
  function conhecidas() {
    if (vocabulario) return vocabulario;
    vocabulario = {};
    COMUNS.forEach(function (w) { vocabulario[w] = true; });
    INTENCOES.forEach(function (i) {
      i.palavras.concat(i.exemplos).forEach(function (frase) {
        achatar(frase).split(/[^a-z0-9]+/).forEach(function (w) {
          if (w) vocabulario[w] = true;
        });
      });
    });
    return vocabulario;
  }

  /* O que sobrou da frase depois de tirar tudo que é vocabulário. Se sobrou
     alguma coisa, foi um nome — e um nome que ninguém reconheceu. */
  function nomeNaoAchado(texto) {
    const v = conhecidas();
    const sobra = achatar(texto).split(/[^a-z0-9]+/).filter(function (w) {
      return w.length >= 3 && !v[w] && !/^\d+$/.test(w);
    });
    if (!sobra.length) return '';
    /* Devolve como o vendedor escreveu, não achatado: é o que ele vai ler. */
    const original = String(texto).split(/[^\wÀ-ÿ]+/).filter(function (w) {
      return sobra.indexOf(achatar(w)) !== -1;
    });
    return original.join(' ');
  }

  function globais() {
    return INTENCOES.filter(function (i) { return !i.comAlvo; });
  }

  function comAlvo() {
    return INTENCOES.filter(function (i) { return i.comAlvo; });
  }

  /* O entendimento local, já com nome próprio e com memória.

     `ultimo` é a negociação da resposta anterior. É o que faz "e o que falta
     nela?" funcionar — sem isso cada pergunta nasce órfã, e uma caixa de
     perguntas órfãs é uma busca, não uma conversa. */
  function entenderAqui(texto, ultimo) {
    const t = achatar(texto);
    if (t.length < 3) return null;

    const alvo = acharAlvo(texto);
    if(!alvo&&/\b(vender|vendas|fechar|fechamentos|previsao|forecast|receita)\b/.test(t)){
      if(/\b90 dias\b/.test(t))return {id:'previsao_90',alvo:null};
      if(/\b30 dias\b/.test(t))return {id:'previsao_30',alvo:null};
      if(/\b(neste|deste|este|no|do) mes\b/.test(t))return {id:'previsao_mes',alvo:null};
    }
    if(!alvo&&/\b(visitar|visitas|visita)\b/.test(t)&&/\b(hoje|quem|quais)\b/.test(t))return {id:'visitas_hoje',alvo:null};
    if(!alvo&&/\bcompromissos?\b/.test(t)&&/\b(atrasados?|vencidos?|nao cumpri|nao cumpridos)\b/.test(t))return {id:'compromissos_atrasados',alvo:null};
    if(!alvo&&/\b(perdendo|perdemos|perdidas|perdas)\b/.test(t)&&/\b(por que|porque|motivos|razoes)\b/.test(t))return {id:'motivos_perda',alvo:null};
    if(!alvo&&/\bo que devo fazer hoje para vender mais\b/.test(t))return {id:'foco',alvo:null};
    const contextual=/\b(quem decide|quem aprova|quem e o decisor)\b/.test(t)?'decisor_da_conta':
      /\b(fortalecer|desenvolver|melhorar|construir)\b/.test(t)&&/\brelacionamento\b/.test(t)?'relacionamento_da_conta':
      /^(e agora|e depois|qual o proximo passo|o que faco agora)[?!. ]*$/.test(t)&&ultimo?'acelerar':'';
    if(contextual){
      if(alvo)return {id:contextual,alvo:alvo};
      const citado=nomeNaoAchado(texto);
      if(citado)return {id:contextual,semAlvo:true,citado:citado};
      const op=oportunidadeVisivel(ultimo);
      return op?{id:contextual,alvo:{ops:[op],nome:nomeDaConta(op)}}:{id:contextual,semAlvo:true};
    }
    const querAvancar = /\b(acelerar|avancar|destravar|fechar)\b/.test(t);
    if (alvo && querAvancar) return { id: 'acelerar', alvo: alvo };
    if (!alvo && /\b(ligar|telefonar|ligacoes)\b/.test(t) && /\b(hoje|quem|quais)\b/.test(t) && !/\b(na|no|da|do)\b/.test(t)) return { id: 'ligacoes_hoje', alvo: null };
    if (!alvo && /\b(oportunidades|negocios)\b/.test(t) && /\b(vendas|fechar|conquistar)\b/.test(t) && /\b(quais|quantas)\b/.test(t)) return { id: 'fechamentos', alvo: null };
    if (!alvo && /\brelacionamentos\b/.test(t) && /\b(fortalecer|esfriando|aproximar)\b/.test(t)) return { id: 'relacionamentos', alvo: null };
    if (alvo) {
      /* Citou a empresa e mais nada ("e a Pif Paf?"): a pergunta é como ela
         está, que é o que se quer saber quando se diz só o nome. */
      return { id: pontuar(texto, comAlvo()) || 'conta', alvo: alvo };
    }

    const id = pontuar(texto, INTENCOES);
    if (!id) return null;

    const i = porId(id);
    if (!i.comAlvo) return { id: id, alvo: null };

    /* Pergunta sobre uma negociação sem dizer qual. Vale a da resposta
       anterior — e só ela: adivinhar uma terceira seria pior do que perguntar.

       Mas só quando a frase não cita nome nenhum. Citou e não casou: a empresa
       não está na carteira, e a resposta certa é dizer isso. */
    const citado = nomeNaoAchado(texto);
    if (citado) return { id: id, semAlvo: true, citado: citado };
    if (!ultimo) return { id: id, semAlvo: true };
    const op = oportunidadeVisivel(ultimo);
    if (!op || op.desfecho) return { id: id, semAlvo: true };
    return { id: id, alvo: { ops: [op], nome: nomeDaConta(op) } };
  }

  /* A IA só escolhe entre as intenções que existem, e só repete o nome que o
     vendedor escreveu. Ela não escreve resposta, não vê número e não resolve
     empresa nenhuma: devolve um id de uma lista fechada e um pedaço de texto,
     e os dois passam por conferência aqui. */
  function entenderComIA(texto, ultimo) {
    const IA = global.IADIA;
    if (!IA || !IA.disponivel()) return Promise.resolve(null);

    const opcoes = INTENCOES.map(function (i) {
      return i.id + ': ' + i.exemplos.slice(0, 3).join(' / ') +
        (i.comAlvo ? ' (precisa do nome de uma empresa)' : '');
    }).join('\n');

    /* O `extrair` recusa texto curto — e tem razão, para documento. Aqui
       "e agora?" é pergunta legítima, então ela vai emoldurada. */
    const pedido = 'Pergunta do vendedor: ' + texto;

    return IA.extrair('intencao', pedido, { opcoes: opcoes }).then(function (r) {
      if (!r || r.erro || !r.campos) return null;
      const id = String(r.campos.intencao || '').trim();
      const i = porId(id);
      if (!i || !tarefaCompativel(achatar(texto),id)) return null;
      if (!i.comAlvo) return { id: id, alvo: null };

      /* O nome vem da IA, a empresa vem da carteira. Ela pode ter lido
         "Pif Paf" na frase; quem decide se isso é uma conta é daqui. */
      const citado = String(r.campos.empresa || '').trim();
      const alvo = acharAlvo(texto); // Nome proposto pela IA não substitui a pergunta original.
      if (alvo) return { id: id, alvo: alvo };

      const nomeExplicito = (citado && contemNome(achatar(texto),achatar(citado)) ? citado : '') || nomeNaoAchado(texto);
      if (nomeExplicito) return { id: id, semAlvo: true, citado: nomeExplicito };
      if (ultimo) {
        const op = oportunidadeVisivel(ultimo);
        if (op && !op.desfecho) return { id: id, alvo: { ops: [op], nome: nomeDaConta(op) } };
      }
      return { id: id, semAlvo: true, citado: citado };
    }).catch(function () { return null; });
  }

  function partesCombinadas(texto){
    const p=String(texto||'').trim().split(/[?;\n]+/).map(x=>x.trim()).filter(Boolean);
    return p.length>1?p:[];
  }
  async function consultarCombinado(texto,ultimo,carregarRadar){
    const partes=partesCombinadas(texto);
    if(partes.length<2)return null;
    if(partes.length>4||String(texto).length>1000)return {erro:'Divida a consulta em até quatro perguntas, com no máximo 1.000 caracteres no total.'};
    const escopo=()=>{
      const x=Store.contexto(),u=x.usuario,f=x.filtros||{};
      return JSON.stringify([u?.id,u?.papel,x.tenantId,f.tenant,f.usuario,Store.revisao(),global.IADNuvem?.contextoIA?.()?.assinatura||null]);
    };
    const token=escopo(),linhas=[];
    let contexto=ultimo||'',resolvidas=0;
    for(const pergunta of partes){
      if(escopo()!==token)return {erro:'Carteira alterada durante a consulta.'};
      const pedidoLH=pedidoRecebimentosLH(pergunta);
      let r=pedidoLH?await consultarRecebimentosLH(pedidoLH):consultaEntradas(pergunta)||conhecimento(pergunta);
      const radar=!r&&intencaoRadar(pergunta);
      if(radar)r=await consultarRadar(radar,carregarRadar);
      else if(!r){
        const t=entenderAqui(pergunta,contexto);
        if(t&&!t.semAlvo){
          // A resposta por nome é resumo, não uma solução para pergunta livre.
          // Quando o motor não reconhece uma ação específica, explique isso.
          r=t.alvo?responderAoAlvo(t.id,t.alvo):responder(t.id);
          if(t.id==='conta'&&/\b(como|porque|por que|qual|quais)\b/.test(achatar(pergunta))&&!/\b(como esta|como vai|qual a situacao|qual o status)\b/.test(achatar(pergunta)))r=null;
        }
      }
      if(escopo()!==token)return {erro:'Carteira alterada durante a consulta.'};
      linhas.push(linha('Pergunta: '+pergunta));
      if(!r||r.erro||r.precisa||r.escolher){
        linhas.push(linha(r?.erro||'Não foi possível resolver esta parte com segurança. Faça a pergunta separadamente, identificando a negociação quando necessário.'));
        contexto='';continue;
      }
      resolvidas++;
      if(r.resumo)linhas.push(linha(r.resumo));
      for(const item of (r.linhas||[]).slice(0,8))linhas.push(linha(item.texto,item.ir));
      if((r.linhas||[]).length>8)linhas.push(linha('Mais detalhes na consulta individual.',r.maisEm));
      contexto=r.alvo||'';
    }
    linhas.push(linha('Resultados calculados por ferramentas de leitura do CRM; nenhuma ação comercial foi executada. As partes não resolvidas não foram estimadas.'));
    return {id:'combinado',resumo:resolvidas+' de '+partes.length+' perguntas respondidas',linhas,alvo:contexto,limparContexto:!contexto};
  }

  function entender(texto, ultimo) {
    const local = entenderAqui(texto, ultimo);
    if (local) return Promise.resolve(Object.assign({ comIA: false }, local));
    return entenderComIA(texto, ultimo).then(function (r) {
      return r ? Object.assign({ comIA: true }, r) : null;
    });
  }

  /* Responder. `alvo` é o id da negociação, quando a pergunta tem uma.

     Devolve sempre um objeto com `id`, e mais `alvo` quando a resposta é de
     uma negociação — é assim que a caixa sabe o que guardar para a próxima
     pergunta. */
  function responder(id, alvoId) {
    const i = porId(id);
    if (!i) return null;

    if (!i.comAlvo) return Object.assign({ id: i.id, chip: i.chip }, i.responder());

    const op = alvoId ? oportunidadeVisivel(alvoId) : null;
    if (!op) {
      return {
        id: i.id, chip: i.chip, precisa: true,
        linhas: [linha('De qual empresa? Escreva o nome junto com a pergunta.')],
        nada: true
      };
    }
    return Object.assign({ id: i.id, chip: i.chip, alvo: op.id }, i.responder(op));
  }

  /* O que a caixa mostra quando a pergunta tem empresa: uma resposta, ou a
     escolha entre as negociações abertas dela. */
  function responderAoAlvo(id, alvo) {
    if (!alvo || !alvo.ops.length) return responder(id, null);
    alvo = { nome: alvo.nome, ops: alvo.ops.map(function(op){return oportunidadeVisivel(op.id);}).filter(Boolean) };
    if (!alvo.ops.length) return responder(id, null);
    if (alvo.ops.length > 1) {
      return Object.assign({ id: id, chip: '', escolher: true }, precisaEscolher(alvo));
    }
    return responder(id, alvo.ops[0].id);
  }

  // Apresentação opcional: os cálculos e as linhas tradicionais continuam disponíveis.
  function renderApresentacao(r){
    const p=r?.apresentacao;if(!p||!Array.isArray(p.grupos))return '';
    const grupos=p.grupos,metricas=p.metricas||grupos.map(g=>({nome:g.nome,valor:g.total}));
    const item=l=>'<li>'+(l.ir?'<button type="button" data-ir="'+esc(l.ir)+'">'+esc(l.texto)+'</button>':esc(l.texto))+(l.detalhe?'<p class="iad-detalhe">'+esc(l.detalhe)+'</p>':'')+'</li>';
    return '<div class="resposta-iad iad-estruturada"><p class="resumo">'+esc(p.titulo||r.resumo||'Resultado')+'</p>'+
      (p.periodo||p.contexto?'<p class="small muted">'+esc([p.periodo,p.contexto].filter(Boolean).join(' · '))+'</p>':'')+
      '<div class="iad-placares">'+metricas.map(g=>'<div class="iad-placar"><strong>'+esc(g.valor)+'</strong><span>'+esc(g.nome)+'</span></div>').join('')+'</div>'+
      grupos.map(g=>'<details class="iad-secao-resposta" open><summary>'+esc(g.nome.charAt(0).toUpperCase()+g.nome.slice(1))+' <span>'+esc(g.total)+'</span></summary>'+
      (g.itens.length?'<ul>'+g.itens.map(item).join('')+'</ul>':'<p class="small muted">Nenhum registro neste grupo.</p>')+
      (g.total>g.itens.length?'<p class="small muted">Exibindo '+esc(g.itens.length)+' de '+esc(g.total)+'.</p>':'')+
      (g.rota?'<button type="button" class="btn ghost mini" data-ir="'+esc(g.rota)+'">'+esc(g.acao||'Abrir '+g.nome)+'</button>':'')+'</details>').join('')+
      (p.nota?'<p class="iad-fonte small muted">'+esc(p.nota)+'</p>':'')+'</div>';
  }

  global.IADConversa = {
    renderApresentacao: renderApresentacao,
    INTENCOES: INTENCOES,
    entender: entender,
    consultaEntradas: consultaEntradas,
    pedidoRecebimentosLH: pedidoRecebimentosLH,
    consultarRecebimentosLH: consultarRecebimentosLH,
    entenderAqui: entenderAqui,
    responder: responder,
    responderAoAlvo: responderAoAlvo,
    aprofundar: aprofundar,
    acharAlvo: acharAlvo,
    exemploComNome: exemploComNome,
    porId: porId,
    esc: esc,
    conhecimento: conhecimento,
    conhecimentoCatalogo: CONHECIMENTO,
    podeConsultarEstrategia: podeConsultarEstrategia,
    consultarEstrategia: consultarEstrategia,
    intencaoRadar: intencaoRadar,
    consultarRadar: consultarRadar,
    opcoesRadar: opcoesRadar,
    partesCombinadas: partesCombinadas,
    consultarCombinado: consultarCombinado
  };
})(window);
