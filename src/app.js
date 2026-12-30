/* Router, ações e boot. */
(function (global) {
  'use strict';

  const P = global.IADPlaybook, Store = global.IADStore, E = global.IADEngine,
    U = global.IADUI, V = global.IADViews, Arq = global.IADArquivos, Csv = global.IADCsv,
    A = global.IADAuth, IA = global.IADIA, C = global.IADConversa,
    W = global.IADWhatsapp, Mail = global.IADEmail;

  /* PERF-36B1: scripts opcionais só são analisados quando o vendedor aciona
     leitura de documentos ou demonstração. Usa import() de arquivo estático
     já incluído no cache offline do PWA. Falha explícita, sem segundo click,
     sem importar módulo pago, sem mudar global App nem a ordem do shell.
     A Promise é compartilhada entre ações simultâneas e revogada ao falhar. */
  const modulosOpcionais = Object.create(null);
  function carregarOpcional(nome,arquivo) {
    if (global[nome]) return Promise.resolve(global[nome]);
    if (!modulosOpcionais[nome]) {
      const url = new URL('src/' + arquivo, document.baseURI).href;
      modulosOpcionais[nome] = import(url).then(function () {
        if (!global[nome]) throw new Error('Módulo opcional não inicializado: ' + nome);
        return global[nome];
      }).catch(function (e) {
        delete modulosOpcionais[nome];
        throw e;
      });
    }
    return modulosOpcionais[nome];
  }
  /* Exposto porque o `ui.js` também precisa de módulo opcional, e precisa do
     MESMO cache: dois carregadores importariam `documentos.js` duas vezes. */
  global.IADCarregarOpcional = carregarOpcional;
  function iniciarMegaAdminSobDemanda(){
    const alvo=document.getElementById('mega-admin');
    if(!alvo)return;
    if(['minhas','recebimentos-pessoais'].includes(alvo.dataset.modo)&&!A.ehGestor()){const ctx=contextoConexoesPessoais();if(!ctx)return;carregarOpcional('IADMegaAdmin','mega-admin.js').then(m=>{if(document.getElementById('mega-admin')===alvo&&contextoConexoesPessoais()===ctx)m.pintar();}).catch(e=>{if(document.getElementById('mega-admin')===alvo&&contextoConexoesPessoais()===ctx)alvo.textContent=e.message;});return;}
    if(!A.ehGestor())return;
    const ctx=contextoFinder();
    if(!ctx)return;
    if(global.IADMegaAdmin){global.IADMegaAdmin.pintar();return;}
    carregarOpcional('IADMegaAdmin','mega-admin.js').then(function(m){
      if(document.getElementById('mega-admin')===alvo&&contextoFinder()===ctx)m.pintar();
    }).catch(function(e){
      if(document.getElementById('mega-admin')===alvo&&contextoFinder()===ctx)alvo.textContent='Não foi possível carregar administração: '+e.message;
    });
  }
  let carregandoDemo = false;

  /* PERF-36K1: o Método é conteúdo estático, não deve ser analisado no shell.
     Conserva o mesmo contrato síncrono de V.playbook via carregador compartilhado.
     O token e a rota impedem render tardio depois de uma navegação ou logout. */
  let geracaoDoManual = 0;
  function iniciarManualSobDemanda() {
    if (global.IADViewsManual) return;
    const token = ++geracaoDoManual;
    carregarOpcional('IADViewsManual', 'views-manual.js').then(function () {
      if (token !== geracaoDoManual || location.hash !== '#/playbook' || !A.atual() ||
          (global.IADNuvem.mandaNoAcesso() && !global.IADNuvem.sessao())) return;
      render();
    }).catch(function () {
      if (token !== geracaoDoManual || location.hash !== '#/playbook' || !A.atual()) return;
      const destino = document.getElementById('conteudo');
      if (!destino || !destino.querySelector('#iad-manual-loading')) return;
      destino.innerHTML = '<section class="card" role="alert">' +
        '<h2>Treinamento de Vendas indisponível</h2>' +
        '<p>O conteúdo do Manual não pôde ser carregado. As outras telas continuam disponíveis.</p>' +
        '<button type="button" class="btn alt" onclick="location.reload()">Tentar novamente</button>' +
        '</section>';
    });
  }


  function escopoEstrategia() {
    const u=A.atual(),n=global.IADNuvem,s=n&&n.sessao();
    return u&&u.papel==='gestor'&&u.tenantId&&s&&s.user&&s.access_token&&s.user.id===u.id
      ? JSON.stringify([s.user.id,u.tenantId,n.config().url]) : '';
  }
  const ROTAS = [
    { hash: '#/gestao-comercial', ico: '📊', nome: 'Gestão comercial', render: V.gestaoComercial, ajuda: 'Carteiras, recebimentos e distribuição da equipe.' },
    { hash: '#/hoje', ico: '⚡', nome: 'Hoje', render: V.hoje,
      ajuda: 'O que precisa de você agora, em ordem de urgência. Comece o dia por aqui.' },
    { hash: '#/painel', ico: '📊', nome: 'Painel', render: V.painel,
      ajuda: 'A carteira em números e gráficos: quanto do pipeline tem decisão madura, por mês e por segmento.' },
    { hash: '#/pipeline', ico: '🗂️', nome: 'Pipeline', render: V.pipeline,
      ajuda: 'Todos os negócios abertos, em lista ou kanban, agrupados pela saúde da decisão.' },
    /* Debaixo do Pipeline de propósito: o pipeline é a foto das contas, a
       tarefa é o que muda a foto. Quem abre o app para trabalhar desce um
       item e está no lugar certo. */
    { hash: '#/tarefas', ico: '✅', nome: 'Tarefas', render: V.tarefas,
      ajuda: 'Todas as suas tarefas numa lista só: filtre por responsável, período, tipo e status, aja em lote, e conclua contando o que aconteceu — que é o que faz as oito decisões andarem.' },
    /* Depois das Tarefas: a conversa é matéria-prima de
       tarefa, não relatório de semana. Quem terminou a lista do dia olha aqui
       se alguém respondeu. */
    /* O único item do menu com símbolo desenhado em vez de emoji: aqui o
       ícone identifica o canal, e o emoji de balãozinho não diz WhatsApp em
       sistema nenhum. */
    { hash: '#/conversas', ico: V.iconeWhatsapp(17), nome: 'Conversas', render: V.conversas,
      ajuda: 'As conversas de WhatsApp, por pessoa. Mensagem não é evidência: você lê, e quando alguma coisa valeu a pena, registra o que aconteceu — e aí a IA lê e as oito decisões andam.' },
    { hash: '#/cadastros', ico: '📇', nome: 'Cadastros', render: V.cadastros,
      ajuda: 'Contas, contatos, oportunidades, segmentos, tipos de tarefa, produtos e fontes.' },
    /* Saiu da engrenagem do topo e entrou no menu: era a única tela do app
       escondida atrás de um ícone, e ninguém procura nuvem, backup e
       importação num símbolo. */
    ...(global.IAD_ESTRATEGIA_ENABLED === true ? [{
      hash:'#/estrategia',ico:'🎯',nome:'Estratégia Comercial',
      render:function(){return '<section class="card"><h1>Estratégia Comercial</h1><div id="iad-estrategia-root" aria-live="polite">Validando acesso do gestor...</div></section>';},
      ajuda:'Atas, MLV, Challenger Sales, radar de mercado, análise de prospecção e criação comercial com IA. Exclusivo ao gestor da empresa.'
    }] : []),
    ...(global.IAD_RI_ENABLED === true ? [{
      hash: '#/inteligencia', ico: '🧠', nome: 'Inteligência Comercial',
      render: function () {
        return '<section class="card"><h1>Inteligência Comercial</h1>' +
          '<p class="small muted">Análise de contas existentes, com triagem manual das pistas e histórico preservado.</p>' +
          '<div id="iad-ri-root" aria-live="polite">Preparando a visualização...</div></section>';
      },
      ajuda: 'Consulta das contas com pistas e ações recomendadas. Permite marcar uma pista como trabalhada sem excluir ou mover negócios automaticamente.'
    }] : []),
    ...(global.IAD_MARKET_ENABLED === true ? [{
      hash: '#/mercado', ico: '🌐', nome: 'Inteligência de Mercado',
      render: function () {
        return '<section class="card"><h1>Inteligência de Mercado</h1>' +
          '<p class="small muted">Pesquisa externa acionada manualmente; nenhuma empresa é importada automaticamente.</p>' +
          '<div id="iad-market-root" aria-live="polite">Preparando a pesquisa...</div></section>';
      },
      ajuda: 'BUSCAR empresas externas por territorio e segmento, revisar contatos e conferir duplicidades. Importacao somente com aprovacao.'
    }] : []),
    /* Logo abaixo de Gestão comercial, e fora de Cadastros. Era uma aba lá dentro, entre
       Oportunidades e Segmentos, e aba de cadastro é lugar de lista que
       quase não muda. Isto aqui é trabalho de todo mês: decidir quem sai da
       previsão e quem volta. Trabalho que mora dentro de um cadastro é
       trabalho que ninguém faz. */
    { hash: '#/nutricao', ico: '🌱', nome: 'Nutrição', render: V.nutricao,
      ajuda: 'A triagem em lote entre a carteira ativa e a nutrição: tirar da previsão quem ainda não está pronto, e devolver quem já está — sem encerrar ninguém.' },
    ...(global.IAD_LINKEDIN_LEADS_ENABLED === true ? [{
      hash: '#/linkedin-leads', ico: '🔗', nome: 'LinkLeads',
      /* O LinkLeads é o app desktop de prospecção: roda no computador do
         vendedor, com a sessão do LinkedIn dele. Entrar aqui abre o app pelo
         link linkleads:// — o navegador pede confirmação na primeira vez.
         O modo assistido no navegador continua logo abaixo, para quem ainda
         não instalou o app e para a fila que já existe neste computador. */
      render: function () {
        return '<section class="card"><h1>LinkLeads</h1>' +
          '<div id="iad-linkleads-launcher" aria-live="polite"></div></section>' +
          '<section class="card"><details id="iad-linkedin-assistido">' +
          '<summary><strong>Modo assistido no navegador</strong> <span class="tiny muted">— sem o app: fila do CSV e comentários com IA, você executa no LinkedIn</span></summary>' +
          '<div id="iad-linkedin-root" aria-live="polite" style="margin-top:10px">Preparando a campanha...</div>' +
          '</details></section>';
      },
      ajuda: 'Abre o LinkLeads, o app desktop de prospecção (convites, sequências, comentários com IA e comitê de compra). As respostas voltam para o Pipeline pelo botão LinkLeads.'
    }] : []),
    { hash: '#/revisao', ico: '🔄', nome: 'Revisão', render: V.revisao,
      ajuda: 'A reunião semanal numa tela: o que mudou na decisão de cada cliente nos últimos 7 dias.' },
    { hash: '#/dados', ico: '⚙️', nome: 'Configuração', render: V.dados,
      ajuda: 'Nuvem, Linked Helper, backup, importação de planilha, instalação no celular e demonstração.' },
    { hash: '#/contas', ico: '🏢', nome: 'Contas', render: V.contas, foraDasAbas: true },
    /* Deixou de ser tela escondida: é a teoria que o vendedor precisa antes de
       marcar a próxima reunião, e teoria fora do menu é teoria que ninguém lê. */
    { hash: '#/playbook', ico: '🎓', nome: 'Treinamento de Vendas', render: V.playbook,
      ajuda: 'Aprenda Vendendo: roteiro prático das primeiras 24 horas, geração de leads qualificados e Manual completo do IAD CRM.' },
    /* Logo abaixo do Método, que é o fim do menu: o caderninho não é uma
       etapa do trabalho, é o que sobra dele. Fica onde a mão alcança sem
       disputar lugar com as telas que movem a carteira. */
    { hash: '#/notas', ico: '📝', nome: 'Notas rápidas', render: V.notasRapidas,
      ajuda: 'O que você não pode esquecer, escrito ou ditado em uma linha. Só você vê, e cada anotação vira tarefa com um clique.' }
  ];

  /* Uma função do servidor pode faltar por dois motivos, e o navegador não
     sabe distinguir os dois: ou ela não foi publicada, ou foi publicada com o
     "Verify JWT" ligado — e aí o porteiro do Supabase recusa o pedido de
     permissão que todo navegador manda antes (o preflight, que por definição
     vai sem token), o navegador bloqueia a chamada e o erro chega aqui sem
     status nenhum. Dizer só "não está publicado" manda a pessoa procurar no
     lugar errado, então a mensagem cita os dois. */
  const SEM_FUNCAO = 'não foi publicada, ou foi publicada com o "Verify JWT" ' +
    'ligado — e nesse caso o navegador nem chega a mandar o pedido.';

  /* A rolagem de cada tela de lista, e qual tela estava aberta no render
     anterior. O navegador tem uma memória própria para isto, e ela brigaria
     com a nossa em cada troca de hash — por isso a desligamos aqui: manda
     quem sabe se a tela foi trocada ou só repintada. */
  const ondeParei = {};
  let rolagemAnterior = null;
  try { if (global.history && 'scrollRestoration' in global.history) global.history.scrollRestoration = 'manual'; } catch (e) {}

  function ehTelaDeLista(hash) {
    return ROTAS.some(function (r) { return r.hash === hash; });
  }

  let promptInstalacao = null;
  let leads = null;
  /* Lote resgatado de outro balde: a baixa tem de ir para o balde de onde ele
     veio, senão as mesmas respostas voltam a cada busca, para sempre. */
  let vindosDoBaldeAntigo = false;
  let baldeDeOrigem = '';
  /* Quantos ficaram de fora por já terem sido descartados. Filtrar em
     silêncio faria a pessoa achar que a ponte perdeu entrega. */
  let avisoDeDescartados = 0;
  /* Falha da última sincronização, para a tela poder dizer o que houve. */
  /* O recado da sincronização, e a forma dele.

     Era uma string, e a faixa colava um botão "Tentar de novo" em TODA
     mensagem que caísse ali — inclusive na que diz que deu tudo certo. Uma
     faixa laranja que anuncia "nada se perdeu" e oferece repetir alguma coisa
     é uma contradição em duas linhas, e quem lê conclui que houve problema.

     Agora o recado diz o que é: `tom` escolhe a cor, `botao` existe só onde
     repetir resolve alguma coisa. Quem assina a mensagem é quem sabe qual das
     duas ela é. */
  let avisoSincronizacao = null;

  function definirAviso(texto, opcoes) {
    const o = opcoes || {};
    avisoSincronizacao = texto ? { texto: texto, tom: o.tom || 'alerta', botao: !!o.botao } : null;
  }

  /* Por que a tela está sem nada para mostrar. Com o servidor sendo a única
     fonte, "não consegui falar com ele" não é um aviso em cima da carteira
     velha — não existe carteira velha. É a tela inteira. */
  let semServidor = '';

  /* PERF-13E: assinatura da tela, nao do estado operacional da sincronizacao.
     Somente dados, escopo, rota e FAIXA visual podem exigir nova renderizacao.
     Fila CAS / ACK nunca sao alterados por esta otimizacao. */
  let ultimaAssinaturaSync = null;
  function assinaturaDaTelaParaSync() {
    const usuario = A.atual();
    const nuvem = global.IADNuvem;
    if (!usuario || !nuvem || (nuvem.mandaNoAcesso() && !nuvem.sessao()) ||
        baixando || semServidor || typeof Store.revisao !== 'function') return null;
    const filtros = A.filtros() || {};
    return JSON.stringify([
      usuario.id, usuario.papel, usuario.tenantId || '',
      Store.revisao(), location.hash || '#/hoje',
      filtros.tenant || '', filtros.usuario || '',
      faixaDeAviso()
    ]);
  }

  /* P0: a carteira do servidor é uma tabela de CONSULTA separada.
     Jamais importar estes registros para o Store enquanto houver CAS.
     Criar texto via textContent evita executar HTML dos negócios. */
  function visualizarCarteiraCASProtegida() {
    const N=global.IADNuvem,card=document.querySelector('#conteudo .card');
    if(!N||!N.consultarCarteiraCASProtegida||!card)return;
    let painel=document.getElementById('carteira-cas-leitura');
    if(painel) {painel.remove();return;}
    painel=document.createElement('section');
    painel.id='carteira-cas-leitura';
    painel.style.cssText='margin-top:16px;padding:14px;border:1px solid #ddd;border-radius:10px';
    card.appendChild(painel);
    const titulo=document.createElement('h3');
    titulo.textContent='Carteira no servidor — somente leitura';
    painel.appendChild(titulo);
    const nota=document.createElement('p');
    nota.textContent='Dados atuais do servidor. As edições CAS locais continuam protegidas e podem ser diferentes. Nenhuma edição será enviada ou sobrescrita por esta consulta.';
    painel.appendChild(nota);
    const status=document.createElement('p');
    painel.appendChild(status);
    const filtro=document.createElement('input');
    filtro.type='search';filtro.placeholder='Filtrar esta página por nome ou etapa';
    filtro.setAttribute('aria-label','Filtrar oportunidades desta página');
    filtro.style.cssText='width:100%;padding:10px;margin:8px 0';
    painel.appendChild(filtro);
    const lista=document.createElement('div');painel.appendChild(lista);
    const proximo=document.createElement('button');
    proximo.type='button';proximo.className='btn ghost';
    proximo.textContent='Próximas 100 oportunidades';
    painel.appendChild(proximo);
    let itens=[],cursor=null,geracao=0;
    function desenhar() {
      lista.replaceChildren();
      const busca=filtro.value.trim().toLowerCase();
      const filtrados=itens.filter(function(o) {
        return String(o.nome||o.titulo||o.empresa||o.id||'').toLowerCase().includes(busca)||
          String(o.etapa||o.estagio||'').toLowerCase().includes(busca);
      });
      filtrados.forEach(function(o) {
        const linha=document.createElement('div');
        linha.style.cssText='padding:9px 0;border-bottom:1px solid #ddd';
        const nome=document.createElement('strong');
        nome.textContent=String(o.nome||o.titulo||o.empresa||o.id||'Oportunidade');
        linha.appendChild(nome);
        const detalhe=document.createElement('span');
        detalhe.textContent=' | '+String(o.etapa||o.estagio||'Sem etapa')+
          ' | revisão '+String(o.revisao??'não informada');
        linha.appendChild(detalhe);lista.appendChild(linha);
      });
      if(!filtrados.length) {
        const vazio=document.createElement('p');
        vazio.textContent='Nenhum registro encontrado nesta página.';
        lista.appendChild(vazio);
      }
    }
    function carregar(next) {
      const token=++geracao;
      status.textContent='Consultando servidor…';
      proximo.disabled=true;
      N.consultarCarteiraCASProtegida(next).then(function(p) {
        if(token!==geracao||!painel.isConnected)return;
        itens=p.itens||[];cursor=p.proximo;
        status.textContent=itens.length+' oportunidades nesta página; sem alterações locais.';
        proximo.disabled=!cursor;
        proximo.hidden=!cursor;
        desenhar();
      }).catch(function() {
        if(token!==geracao||!painel.isConnected)return;
        status.textContent='Falha na consulta. A fila CAS e a carteira local não foram alteradas.';
        proximo.disabled=true;
      });
    }
    filtro.oninput=desenhar;
    proximo.onclick=function(){if(cursor)carregar(cursor);};
    carregar(null);
  }

  function render() {
    const conteudo = document.getElementById('conteudo');
    let logado = A.atual();

    /* Com o servidor no comando, só vale sessão que veio dele. Uma sessão local
       antiga — ou o Adm de fábrica — não pode abrir a porta de um app público. */
    if (logado && global.IADNuvem.mandaNoAcesso() && !logado.naNuvem) {
      A.encerrarSessao();
      logado = null;
    }

    /* ---------- E `naNuvem` É UMA MARCA, NÃO UMA SESSÃO ----------

       A linha acima conferia a MARCA que ficou gravada no aparelho no dia em
       que a pessoa entrou pela nuvem. A marca não vence; a sessão vence.

       Quando a sessão do Supabase some — venceu e a renovação falhou, ou
       alguém clicou em "Sair da nuvem" na Configuração, que derruba a sessão
       do servidor e NÃO a daqui — a marca continua lá dizendo "esta pessoa
       entrou pela nuvem". O `render` acreditava nela e abria o app.

       Só que sem sessão a carteira não desce. O app abria inteiro, com zero
       empresas, e a tela de primeira vez convidava quem tem 277 delas no
       servidor a "Criar primeira conta". Foi exatamente o que apareceu na
       tela do Alexandre, e os quatro 401 em /auth/v1/logout no console são a
       assinatura disso.

       Carteira que vive no servidor exige sessão viva. Sem ela a resposta
       certa é a tela de entrada — que é onde se conserta isso em dez
       segundos — e nunca a tela de quem não tem nada. */
    if (logado && global.IADNuvem.mandaNoAcesso() && !global.IADNuvem.sessao()) {
      A.encerrarSessao();
      logado = null;
      /* O recado é escrito uma vez. `render` roda muitas vezes seguidas, e
         reescrevê-lo apagaria um recado mais específico — o de empresa
         bloqueada, por exemplo — que outro caminho acabou de pôr ali. */
      if (!V.recadoDoAcesso()) {
        V.definirTelaAcesso('login', null,
          'Sua sessão expirou. Entre de novo — sua carteira está guardada no ' +
          'servidor e desce inteira assim que você entrar.');
      }
    }

    /* Trocou a pessoa, trocam os filtros. Sem isto, quem filtrava "as
       negociações do Alexandre", saía e entrava como outra pessoa via um
       pipeline vazio — o filtro continuava valendo, apontando para alguém que
       não existe na empresa nova. A tela dizia "0 negociações" e não tinha
       como estar mais certa nem mais inútil. */
    V.conferirSessao(logado ? logado.id : null);
    /* Expiração da sessão também remove o cache, inclusive quando semServidor
       interrompe o render antes da tela de login. */
    if (!logado && global.IADPerf02) global.IADPerf02.limpar();
    if (!logado && global.IADPipelinePerf) global.IADPipelinePerf.limpar();
    if (!logado && W) W.esquecer();

    /* Registro sem empresa fica invisível. Aqui, com a sessão já conhecida,
       o que tiver nascido assim é adotado antes de a tela ser desenhada. */
    if (logado) {
      const perfAdocao = global.IADPerformance;
      if (perfAdocao) perfAdocao.medir('perf17.render.adocao', function () {
        Store.adotarOrfaos();
      });
      else Store.adotarOrfaos();
    }

    /* As conversas moram só no servidor, e a contagem de não lidas aparece no
       cartão do pipeline e no topo de Hoje — ou seja, em telas que não são a
       de Conversas. Por isso a busca acontece uma vez por sessão, aqui, e não
       ao abrir aquela tela. */
    if (logado && W && W.disponivel() && !W.carregadas()) pintarConversas();

    /* Com sessão de nuvem viva e servidor mudo, a tela é "sem conexão" — não a
       de login. Pedir a senha de novo a quem já está autenticado é a mensagem
       mais confusa possível: sugere que a conta sumiu. */
    if (semServidor && global.IADNuvem.conectado()) {
      document.body.classList.remove('sem-sessao');
      conteudo.innerHTML = V.semServidor(semServidor);
      if(/CAS|edições pendentes/i.test(String(semServidor))) {
        /* Ao entrar na tela CAS, fechar imediatamente eventual aviso modal
           que chegou antes do bloqueio, sem alterar a falha de sincronizacao. */
        if (relogioDoAviso) { clearTimeout(relogioDoAviso); relogioDoAviso = null; }
        if (caixaDoAviso && caixaDoAviso.isConnected) {
          try { caixaDoAviso.close(); } catch(e) {}
        }
        caixaDoAviso = null;
        const card=conteudo.querySelector('.card');
        if(card && !conteudo.querySelector('#conciliar-cas-comprovadas')) {
          const recuperar=document.createElement('button');
          recuperar.id='conciliar-cas-comprovadas';
          recuperar.className='btn';
          recuperar.type='button';
          recuperar.textContent='Reconhecer automaticamente edições já confirmadas';
          recuperar.onclick=function(){ global.App.conciliarCASComprovadas(); };
          card.appendChild(recuperar);
        }
        if(card && !conteudo.querySelector('#diagnosticar-cas')) {
          const botao=document.createElement('button');
          botao.id='diagnosticar-cas';
          botao.className='btn ghost';
          botao.type='button';
          botao.textContent='Diagnosticar pendências';
          botao.onclick=function(){ global.App.diagnosticarPendenciasCAS(); };
          card.appendChild(botao);
        }
        if(card && !conteudo.querySelector('#reconhecer-cas-aplicada')) {
          const confirmar=document.createElement('button');
          confirmar.id='reconhecer-cas-aplicada';
          confirmar.className='btn ghost';
          confirmar.type='button';
          confirmar.textContent='Reconhecer edição já aplicada';
          confirmar.onclick=function(){ global.App.reconhecerEdicaoCASJaAplicada(); };
          card.appendChild(confirmar);
        }
        if(card && !conteudo.querySelector('#resolver-conflito-cas')) {
          const resolver=document.createElement('button');
          resolver.id='resolver-conflito-cas';
          resolver.className='btn ghost';
          resolver.type='button';
          resolver.textContent='Comparar e resolver conflito';
          resolver.onclick=function(){global.App.resolverConflitoCASManterServidor();};
          card.appendChild(resolver);
        }
        if(card && !conteudo.querySelector('#reaplicar-local-cas')) {
          const reaplicar=document.createElement('button');
          reaplicar.id='reaplicar-local-cas';
          reaplicar.className='btn';
          reaplicar.type='button';
          reaplicar.textContent='Recuperar minha edição (comparar campo a campo)';
          reaplicar.onclick=function(){global.App.resolverConflitoCASReaplicarLocal();};
          card.appendChild(reaplicar);
        }
        if(card && !conteudo.querySelector('#abrir-carteira-cas-leitura')) {
          const leitura=document.createElement('button');
          leitura.id='abrir-carteira-cas-leitura';
          leitura.className='btn ghost';
          leitura.type='button';
          leitura.textContent='Consultar carteira do servidor (somente leitura)';
          leitura.onclick=visualizarCarteiraCASProtegida;
          card.appendChild(leitura);
        }
      }
      return;
    }

    /* RI-M18: atualização de menu somente quando o papel muda; não repinta a cada render. */
    montarNav();
    document.body.classList.toggle('sem-sessao', !logado);
    if (!logado) {
      global.IADMultiPipeline?.limpar();global.IADMultiPipeline?.menu();
      conteudo.innerHTML = V.acesso();
      const primeiro = document.querySelector('.cartao-acesso input');
      if (primeiro) primeiro.focus();
      return;
    }
    pintarTopo();

    /* Primeiro login: não desenhar contadores/decisões em cima de carteira
       incompleta. A barra de progresso é informativa, o commit dos dados
       continua sendo feito somente depois da leitura de todas as tabelas. */
    if (baixando && !Store.obter().oportunidades.length && !Store.obter().contas.length) {
      const carga = global.IADNuvem.estadoCarga ? global.IADNuvem.estadoCarga() : {};
      conteudo.innerHTML = '<section class="cartao" role="status" aria-live="polite">' +
        '<h2>Carregando sua carteira comercial</h2>' +
        '<p id="progresso-carteira">' + (carga.concluidas || 0) + ' de ' + (carga.total || 10) +
        ' conjuntos de dados carregados. Os indicadores aparecerão quando a carteira estiver completa.</p>' +
        '<progress id="barra-progresso-carteira" max="' + (carga.total || 10) +
        '" value="' + (carga.concluidas || 0) + '"></progress></section>';
      return;
    }

    const hash = location.hash || '#/hoje';
    /* Navegacao interrompida nao pode contaminar o P95 do cockpit. */
    if (hash.indexOf('#/op/') !== 0 && global.IADPerformance &&
        global.IADPerformance.cancelarAbertura) {
      global.IADPerformance.cancelarAbertura();
    }
    /* Onde a pessoa estava em cada tela.

       Sem isto, entrar num negócio a partir da lista e voltar devolvia o topo
       — e quem estava triando a linha noventa recomeçava a rolagem toda vez.
       Vale só para as telas de lista: um negócio a gente ABRE, e quem abre
       espera começar do começo. Vive na memória e morre com a aba, como toda
       escolha de tela. */
    if (rolagemAnterior !== null && ehTelaDeLista(rolagemAnterior)) {
      ondeParei[rolagemAnterior] = window.scrollY;
    }
    /* Saiu de Conversas, fechou a conversa: voltar depois e cair no meio de um
       fio antigo é desorientador. */
    if (hash !== '#/conversas' && V.conversaAberta()) V.definirConversa('');
    /* Seleção em lote é de uma sessão de triagem, não um estado da carteira.
       Voltar ao Pipeline horas depois e achar quarenta cartões marcados é a
       receita para mover em lote sem querer. Abrir um negócio não conta como
       sair: quem confere uma conta antes de marcar precisa voltar para o que
       já tinha marcado. */
    if (hash !== '#/pipeline' && hash.indexOf('#/op/') !== 0) V.esquecerSelecaoDoPipeline();
    if(hash!==rolagemAnterior&&hash.startsWith('#/pipeline')&&rolagemAnterior?.startsWith('#/pipeline')){V.pipelineFiltrar({etapa:''});V.esquecerSelecaoDoPipeline();}

    /* A faixa entra DENTRO do conteúdo, e não entre a barra e ele: no desktop
       o topo é fixo, quem fica antes do <main> nasce embaixo dele, e a faixa
       aparecia como um risco laranja de dez pixels. Aqui ela herda o
       espaçamento que já existe e não precisa saber a altura do topo. */
    const faixa = faixaDeAviso();
    /* RI-M18: URL direta, histórico e App.ir também exigem Gestor/Admin.
       Não importar módulos restritos, não consumir IA, não ler a carteira RI. */
    if ((hash === '#/inteligencia' || hash === '#/mercado' || hash === '#/linkedin-leads') && !A.ehGestor()) {
      conteudo.innerHTML = faixa + '<section class="card" role="alert">' +
        '<h2>Acesso restrito</h2><p>Inteligência Comercial e Inteligência de Mercado ' +
        'estão disponíveis apenas para Gestores e Administradores.</p></section>';
      return;
    }

    if (hash === '#/estrategia') {
      const escopo=escopoEstrategia();
      if(global.IAD_ESTRATEGIA_ENABLED!==true||!escopo){
        conteudo.innerHTML=faixa+'<section class="card" role="alert"><h2>Acesso restrito</h2><p>Somente gestores autenticados da própria empresa.</p></section>';
        return;
      }
      const atual=document.getElementById('iad-estrategia-root');
      // Sincronizações de outras rotinas não repintam o rascunho privado do gestor.
      if(atual&&atual.dataset.escopo===escopo&&atual.isConnected&&rolagemAnterior===hash)return;
    }

    if (hash.indexOf('#/op/') === 0) {
      const id = hash.slice(5);
      const perf = global.IADPerformance;
      const inicioVisual = perf && perf.ativo() && global.performance ? global.performance.now() : null;
      /* PERF-17: token numerico isolado; nao guardar/opinar sobre ID comercial. */
      const tokenAbertura = perf && perf.aberturaPendente ? perf.aberturaPendente() : 0;
      if (tokenAbertura) perf.etapaAbertura(tokenAbertura, 'rota');
      const html = perf ? perf.medir('tela.cockpit', function () { return V.cockpit(id); }) : V.cockpit(id);
      if (tokenAbertura) perf.etapaAbertura(tokenAbertura, 'html');
      if (perf) perf.medir('dom.cockpit', function () { conteudo.innerHTML = faixa + html; });
      else conteudo.innerHTML = faixa + html;
      if (tokenAbertura) perf.etapaAbertura(tokenAbertura, 'dom');
      /* PERF-10: isolar o custo dos inicializadores da abertura do card.
         Não mudar sem provar que os widgets são dispensáveis nessa rota. */
      /* PERF-12B: a lista de anexos não pode concorrer com a primeira pintura.
         Só agenda quando a aba possui o destino no DOM. */
      if (document.getElementById('lista-arquivos')) {
        const destinoArquivos = document.getElementById('lista-arquivos');
        const iniciarArquivos = function () {
          if (document.getElementById('lista-arquivos') !== destinoArquivos ||
              location.hash !== '#/op/' + id) return;
          if (perf) perf.medir('perf10.cockpit.inicializar-arquivos', function () { pintarArquivos(id); });
          else pintarArquivos(id);
        };
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(iniciarArquivos);
        else setTimeout(iniciarArquivos, 0);
      }
      if (perf) perf.medir('perf10.cockpit.inicializar-quadro', pintarSoltaQuadro);
      else pintarSoltaQuadro();
      if (tokenAbertura) {
        perf.etapaAbertura(tokenAbertura, 'widgets');
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(function () {
            if (location.hash !== '#/op/' + id) {
              perf.cancelarAbertura(tokenAbertura); return;
            }
            if (!perf.etapaAbertura(tokenAbertura, 'frame1')) return;
            requestAnimationFrame(function () {
              if (location.hash !== '#/op/' + id) {
                perf.cancelarAbertura(tokenAbertura); return;
              }
              perf.etapaAbertura(tokenAbertura, 'frame2');
            });
          });
        } else perf.cancelarAbertura(tokenAbertura);
      }
      /* Medida real de clique/rota até próximo frame (não equivale a paint confirmado). */
      if (inicioVisual !== null) {
        perf.medirDoisFrames('perf10.cockpit.dois-frames', inicioVisual);
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(function () {
            perf.registrar('perf10.cockpit.proximo-frame', global.performance.now() - inicioVisual);
          });
        }
      }
    } else {
      const personalizada=global.IAD_MULTIPIPELINE_ENABLED===true&&/^#\/pipeline\/[0-9a-f-]{36}$/i.test(hash);
      const rota = personalizada?{hash,render:()=>'<section id="iad-multipipeline-root" aria-live="polite">Carregando pipeline…</section>'}:ROTAS.find(function (r) { return r.hash === hash; }) || ROTAS.find(r=>r.hash==='#/hoje');
      const perf = global.IADPerformance;
      const html = perf ? perf.medir('tela.' + rota.hash, function () { return rota.render(); }) : rota.render();
      conteudo.innerHTML = faixa + html;
      /* Duas telas se completam depois de desenhadas: Dados mede o espaço
         usado e busca os leads na ponte; Cadastros lista quem está no
         servidor. Nenhuma das duas pode segurar o render. */
      if (rota.hash === '#/estrategia') iniciarEstrategia();
      else if (rota.hash === '#/playbook') iniciarManualSobDemanda();
      else if (rota.hash === '#/inteligencia') iniciarInteligenciaComercial();
      else if (rota.hash === '#/mercado') iniciarMercadoManual();
      else if (rota.hash === '#/linkedin-leads') iniciarLinkedInLeads();
      else if (rota.hash === '#/dados') { pintarUso(); pintarLeads(); pintarVersao(); pintarUsuariosNuvem(); pintarFinders(); iniciarMegaAdminSobDemanda(); }
      else if (rota.hash === '#/gestao-comercial') { pintarGestaoCarteiras(); iniciarMegaAdminSobDemanda(); }
      else { pintarUsuariosNuvem(); pintarFinders(); pintarGestaoCarteiras(); iniciarMegaAdminSobDemanda(); }
      /* O ditado vivia dentro de formulário, onde alguem sempre chamava
         ligarVoz ao abrir o diálogo. Nas Notas o botão está na página, e
         página nenhuma tinha esse gancho — sem esta linha o microfone é um
         botão que não faz nada. */
      if (rota.hash === '#/notas') U.ligarVoz(conteudo);
    }

    iniciarMultipipeline();
    document.querySelectorAll('nav.tabs a').forEach(function (a) {
      const alvo = a.getAttribute('href');
      a.classList.toggle('ativo', alvo === hash || (hash.indexOf('#/op/') === 0 && alvo === '#/pipeline'));
    });

    const barra = document.getElementById('barra-admin');
    if (barra) barra.innerHTML = V.barraAdmin();

    /* Repintura da MESMA tela (marcar, filtrar, concluir, mover em lote) não
       mexe na rolagem: quem está trabalhando continua onde estava. Troca de
       tela devolve o lugar guardado daquela tela — ou o topo, se for a
       primeira vez. */
    if (hash !== rolagemAnterior) {
      window.scrollTo(0, ehTelaDeLista(hash) ? (ondeParei[hash] || 0) : 0);
    }
    rolagemAnterior = hash;
    ultimaAssinaturaSync = assinaturaDaTelaParaSync();

    /* PERF-38: marcar conclusão apenas após a tela principal estar no DOM.
       Intelligence e Mercado são lazy: concluem após o mount autorizado. */
    if (hash !== '#/inteligencia' && hash !== '#/mercado' && hash !== '#/linkedin-leads' &&
        global.IADPerformance?.concluirNavegacao)
      global.IADPerformance.concluirNavegacao(hash);

    /* A IaD aparece uma vez por dia, na primeira tela depois do login — e
       depois do render, nunca antes: abrir um diálogo modal sobre uma tela
       ainda em branco assusta e não dá contexto nenhum. O setTimeout é isso,
       e nada mais. */
    /* PERF-13B: abrir a sessao ou a tela Hoje NAO deve disparar modal nem
       varredura de IA. A acao explicita App.analisarPendencias permanece ativa,
       assim como o assistente de conversa acionado pelo usuario. */

  }

  /* RI-01B: carregamento de módulo apenas ao abrir a rota, nunca no boot.
     A consulta é feita sobre Store.dados(), já limitado por perfil e RLS.
     Mudança de sessão, filtros, tenant ou revisão invalida carregamento tardio. */
  let moduloMultipipeline=null, cargaMultipipeline=null;
  function pintarMultipipeline(){
    const M=global.IADMultiPipeline;if(!M)return;
    M.menu();
    const cfg=document.getElementById('iad-multipipeline-config');
    if(cfg)M.mountConfig(cfg);
    const board=document.getElementById('iad-multipipeline-root');
    if(board)M.mountBoard(board,location.hash.slice('#/pipeline/'.length));
  }
  function iniciarMultipipeline(){
    if(global.IAD_MULTIPIPELINE_ENABLED!==true||!global.IADNuvem.conectado()||!A.atual()){
      global.IADMultiPipeline?.limpar();global.IADMultiPipeline?.menu();return;
    }
    if(global.IADMultiPipeline){
      const M=global.IADMultiPipeline;
      pintarMultipipeline();
      M.ensure().then(mudou=>{
        if(mudou){
          pintarMultipipeline();
          if(location.hash==='#/pipeline'||location.hash==='#/painel'||location.hash.startsWith('#/op/'))render();
        }else if(!M.ready())pintarMultipipeline();
      }).catch(()=>{});
      return;
    }
    if(cargaMultipipeline)return;
    if(!moduloMultipipeline)moduloMultipipeline=import(new URL('src/multipipeline-view.mjs',document.baseURI).href).catch(e=>{moduloMultipipeline=null;throw e;});
    cargaMultipipeline=moduloMultipipeline.then(m=>{
      if(!global.IADMultiPipeline)global.IADMultiPipeline=m.criarRuntime({N:global.IADNuvem,Store,A,App,render});
      return global.IADMultiPipeline.ensure();
    }).then(mudou=>{
      pintarMultipipeline();
      if(mudou&&(location.hash==='#/pipeline'||location.hash==='#/painel'||location.hash.startsWith('#/op/')))render();
    }).catch(e=>{
      for(const id of ['iad-multipipeline-root','iad-multipipeline-config']){const root=document.getElementById(id);if(root)root.textContent='Catálogo indisponível: '+e.message;}
    }).finally(()=>{cargaMultipipeline=null;});
  }
  let moduloEstrategia=null;
  function iniciarEstrategia(){
    const root=document.getElementById('iad-estrategia-root'),escopo=escopoEstrategia();
    if(!root||!escopo)return;
    root.dataset.escopo=escopo;
    const valido=()=>root.isConnected&&location.hash==='#/estrategia'&&escopoEstrategia()===escopo;
    const pendente=moduloEstrategia||(moduloEstrategia=import(new URL('src/estrategia-view.mjs',document.baseURI).href).catch(e=>{moduloEstrategia=null;throw e;}));
    pendente.then(m=>{if(valido())return m.mountEstrategia({root,nuvem:global.IADNuvem,usuario:A.atual(),valido,registrarAtividade:()=>{if(valido())houveAcao();},lerDocumentos:()=>carregarOpcional('IADDocumentos','documentos.js')});})
      .catch(()=>{if(valido())root.textContent='Não foi possível abrir a estratégia. Recarregue a página. Nenhuma carteira foi alterada.';});
  }
  let moduloInteligencia = null;
  let geracaoInteligencia = 0;
  function assinaturaInteligencia() {
    const u=A.atual(),n=global.IADNuvem;
    if(!u||!n||(n.mandaNoAcesso()&&(!n.sessao()||!n.sessao().user)))return '';
    const c=Store.contexto(),f=c.filtros||{};
    return JSON.stringify([u.id,u.papel,u.tenantId||'',c.tenantId||'',
      f.tenant||'todas',f.usuario||'todos',Store.revisao()]);
  }
  function iniciarInteligenciaComercial() {
    const root=document.getElementById('iad-ri-root');
    if(!root||global.IAD_RI_ENABLED!==true)return;
    const token=++geracaoInteligencia;
    const assinatura=assinaturaInteligencia(),usuario=A.atual();
    if(!assinatura||!usuario){root.textContent='Sessão autorizada necessária.';return;}
    if(!A.ehGestor()){root.textContent='Acesso restrito a Gestores e Administradores.';return;}
    const endereco=new URL('src/ri/account-view.mjs',document.baseURI).href;
    const pendente=moduloInteligencia || (moduloInteligencia=import(endereco).catch(function(e){
      moduloInteligencia=null;
      throw e;
    }));
    pendente.then(function(m) {
      if(token!==geracaoInteligencia||!root.isConnected||
          location.hash!=='#/inteligencia'||assinatura!==assinaturaInteligencia())return;
      const c=Store.contexto(),f=c.filtros||{};
      m.mountAccountIntelligence({
        root, snapshot:Store.dados(),
        scope: {
          userId:usuario.id,tenantId:c.tenantId,role:usuario.papel,admin:c.admin,
          tenantFilter:f.tenant||'todas',ownerFilter:f.usuario||'todos',token:assinatura
        },
        getScopeToken:assinaturaInteligencia
      });
      if(global.IADPerformance?.concluirNavegacao)
        global.IADPerformance.concluirNavegacao('#/inteligencia');
    }).catch(function() {
      if(token===geracaoInteligencia&&root.isConnected&&
          location.hash==='#/inteligencia'&&assinatura===assinaturaInteligencia())
        root.textContent='Não foi possível carregar a inteligência comercial. A carteira não foi alterada.';
    });
  }


  /* LINKEDIN-01: módulo opt-in, carregado apenas quando o gestor abre a rota.
     Não coleta credenciais nem executa curtidas/publicações externamente. */
  let moduloLinkedin = null;
  let geracaoLinkedin = 0;

  /* ---------- abrir o app LinkLeads ----------
     Uma página da web não abre programa do computador; o que ela pode é
     chamar um link de protocolo, e o LinkLeads se registra como dono de
     linkleads:// ao ser instalado. O link leva só a empresa escolhida (o
     mesmo e= da ponte), para o app saber de quem é o balde — nunca dados de
     clientes, nunca comando de campanha.

     Abre uma vez por ENTRADA na tela: esta rota redesenha quando os dados
     mudam, e reabrir o app a cada sincronização seria um app que pula na
     frente sozinho. Quem já está aqui usa o botão. */
  let linkleadsAbertoNestaVisita = false;
  window.addEventListener('hashchange', function () {
    if (location.hash !== '#/linkedin-leads') linkleadsAbertoNestaVisita = false;
  });

  function linkDoLinkLeads() {
    const I = global.IADIntegracoes;
    const empresa = I ? I.empresaAtual() : '';
    const nome = I ? I.nomeDaEmpresaAtual() : '';
    return 'linkleads://abrir?origem=iadcrm' +
      (empresa ? '&empresa=' + encodeURIComponent(empresa) : '') +
      (nome ? '&empresaNome=' + encodeURIComponent(nome) : '');
  }

  function pintarLauncherLinkLeads(estado) {
    const alvo = document.getElementById('iad-linkleads-launcher');
    if (!alvo) return;
    const textos = {
      abrindo: '<p>Abrindo o LinkLeads… Se o navegador perguntar, clique em <strong>Abrir LinkLeads</strong> (marque "sempre permitir" para não perguntar de novo).</p>',
      aberto: '<p>O LinkLeads foi aberto no seu computador. As respostas das campanhas voltam para o <a href="#/pipeline">Pipeline</a> pelo botão <strong>LinkLeads</strong>.</p>',
      naoAbriu: '<div class="aviso"><p><strong>O LinkLeads não abriu.</strong> Ele precisa estar instalado neste computador (Windows ou Mac) e ter sido aberto ao menos uma vez — é nessa hora que ele se registra para os links linkleads://.</p>' +
        '<p class="tiny">Ainda não tem? Peça o instalador ao administrador. Enquanto isso, use o modo assistido abaixo.</p></div>',
      parado: '<p>O LinkLeads roda no seu computador, com a sua sessão do LinkedIn. Use o botão para abri-lo.</p>'
    };
    alvo.innerHTML = (textos[estado] || textos.parado) +
      '<div class="row" style="gap:8px;margin-top:8px">' +
      '<button class="btn mini" onclick="App.abrirLinkLeads()">Abrir o LinkLeads</button>' +
      '<a class="btn ghost mini" href="#/pipeline">Ir para o Pipeline</a></div>';
  }

  /* manual=true: clique no botão (sempre abre). false: entrada na tela (uma vez). */
  function abrirAppLinkLeads(manual) {
    if (!manual && linkleadsAbertoNestaVisita) { pintarLauncherLinkLeads('parado'); return; }
    linkleadsAbertoNestaVisita = true;
    pintarLauncherLinkLeads('abrindo');
    /* Sem API para saber se o protocolo existe: o sinal é a página perder o
       foco (o sistema mostrou a confirmação ou trouxe o app para a frente). */
    let saiu = false;
    const marcar = function () { saiu = true; };
    window.addEventListener('blur', marcar);
    document.addEventListener('visibilitychange', marcar);
    try {
      /* IADAbrirProtocolo existe só nos testes de navegador: o Chromium entrega
         linkleads:// ao sistema operacional, fora do alcance do teste. */
      (global.IADAbrirProtocolo || function (u) { window.location.assign(u); })(linkDoLinkLeads());
    } catch (_) { /* protocolo bloqueado */ }
    setTimeout(function () {
      window.removeEventListener('blur', marcar);
      document.removeEventListener('visibilitychange', marcar);
      if (location.hash !== '#/linkedin-leads') return;
      pintarLauncherLinkLeads(saiu ? 'aberto' : 'naoAbriu');
      /* Sem o app, o trabalho continua no modo assistido: abre a seção. */
      const assistido = document.getElementById('iad-linkedin-assistido');
      if (!saiu && assistido) assistido.open = true;
    }, 2500);
  }
  function iniciarLinkedInLeads() {
    const root = document.getElementById('iad-linkedin-root');
    if (!root || global.IAD_LINKEDIN_LEADS_ENABLED !== true) return;
    abrirAppLinkLeads(false);
    const token = ++geracaoLinkedin;
    const assinatura = assinaturaInteligencia(), usuario = A.atual(), nuvem = global.IADNuvem;
    if (!usuario || !A.ehGestor() || !assinatura || !nuvem) {
      root.textContent = 'Acesso permitido somente a Gestores e Administradores autenticados.';
      return;
    }
    const arquivo = new URL('src/linkedin-leads-console.mjs', document.baseURI).href;
    const pendente = moduloLinkedin || (moduloLinkedin = import(arquivo).catch(function (e) {
      moduloLinkedin = null; throw e;
    }));
    pendente.then(function (m) {
      if (token !== geracaoLinkedin || !root.isConnected ||
          location.hash !== '#/linkedin-leads' || assinatura !== assinaturaInteligencia()) return;
      m.mountLinkedInLeads({
        root, snapshot: Store.dados(),
        scope: { token: assinatura, userId: usuario.id, tenantId: Store.contexto().tenantId,
          role: usuario.papel, tenantFilter: (Store.contexto().filtros || {}).tenant || 'todas',
          ownerFilter: (Store.contexto().filtros || {}).usuario || 'todos' },
        getScopeToken: assinaturaInteligencia, nuvem: nuvem
      });
      if (global.IADPerformance?.concluirNavegacao)
        global.IADPerformance.concluirNavegacao('#/linkedin-leads');
    }).catch(function () {
      if (token === geracaoLinkedin && root.isConnected &&
          location.hash === '#/linkedin-leads' && assinatura === assinaturaInteligencia())
        root.textContent = 'Não foi possível carregar o modo assistido. Nenhum dado foi alterado.';
    });
  }

  /* RI-M01: carregamento lazy; flag desligada ate existir provedor homologado.
     A pesquisa exige clique BUSCAR e nao altera o Store nem o CAS. */
  let moduloMercado = null;
  let geracaoMercado = 0;
  function iniciarMercadoManual() {
    const root = document.getElementById('iad-market-root');
    if (!root || global.IAD_MARKET_ENABLED !== true) return;
    const token = ++geracaoMercado;
    const assinatura = assinaturaInteligencia(), usuario = A.atual();
    const ctx = Store.contexto(), filtros = ctx.filtros || {}, nuvem = global.IADNuvem;
    if (!assinatura || !usuario || !nuvem) {
      root.textContent = 'Sessão autenticada necessária.';
      return;
    }
    // RI-M18: Gestores e Administradores autorizados, na mesma regra do backend.
    // Não altera proteção do tenant, cotas, preflight ou bloqueio de importação.
    if (!A.ehGestor()) {
      root.textContent = 'Inteligência de Mercado disponível apenas para Gestores e Administradores.';
      return;
    }
    if (ctx.admin && (!filtros.tenant || filtros.tenant === 'todas')) {
      root.textContent = 'Selecione uma empresa no filtro administrativo antes de pesquisar o mercado.';
      return;
    }
    const tenantId = ctx.admin ? filtros.tenant : ctx.tenantId;
    if (!tenantId) {
      root.textContent = 'Selecione uma empresa autorizada.';
      return;
    }
    const endereco = new URL('src/ri/market-view.mjs', document.baseURI).href;
    const pendente = moduloMercado || (moduloMercado = import(endereco).catch(function (e) {
      moduloMercado = null; throw e;
    }));
    pendente.then(function (m) {
      if (token !== geracaoMercado || !root.isConnected ||
          location.hash !== '#/mercado' || assinatura !== assinaturaInteligencia()) return;
      m.mountMarketDiscovery({
        root, snapshot: Store.dados(),
        scope: {userId: usuario.id, tenantId, role: usuario.papel, token: assinatura},
        getScopeToken: assinaturaInteligencia, nuvem,
        getSnapshot: function () { return Store.dados(); }
      });
      if(global.IADPerformance?.concluirNavegacao)
        global.IADPerformance.concluirNavegacao('#/mercado');
    }).catch(function () {
      if (token === geracaoMercado && root.isConnected &&
          location.hash === '#/mercado' && assinatura === assinaturaInteligencia())
        root.textContent = 'Não foi possível abrir a pesquisa. A carteira não foi alterada.';
    });
  }

  /* ---------------- a varredura diária, disparada pela tela ----------------
     Roda ao abrir o Hoje e não no boot, por dois motivos. Primeiro, é a tela
     que usa o resultado: varrer para quem abre o app no Pipeline e fecha é
     gastar chamada sem ninguém ler. Segundo, no boot a carteira do servidor
     ainda não desceu, e varrer a cópia velha produziria leitura de dados que
     estão a um segundo de serem substituídos.

     Sai do caminho da repintura com `setTimeout`: a tela tem de aparecer
     primeiro. A leitura chega depois, negócio por negócio, e cada uma repinta
     só o conteúdo — a pessoa vê o parágrafo nascer em vez de descobrir amanhã
     que ele existia. */
  let diaVarrido = '';

  function varrerOrientacoesDoDia() {
    const IA = global.IADIA;
    if (!IA || !IA.disponivel || !IA.disponivel()) return;
    const hoje = Store.hoje();
    const escopo = global.IADNuvem?.contextoIA?.();
    if (!escopo?.tenant) return;
    const diaEscopo = JSON.stringify([hoje, escopo.assinatura]);
    if (diaVarrido === diaEscopo || IA.varrendoAgora()) return;

    const est = Store.dados();
    if (!est.oportunidades || !est.oportunidades.length) return;
    const foco = global.IADPerf02 ? global.IADPerf02.filaDados(est) : E.fila(est.oportunidades, est.tarefas);
    if (!foco.itens.length) return;
    /* Marcado ANTES de começar: `render` roda a cada clique, e duas
       navegações rápidas dispariam duas varreduras da mesma fila. */
    diaVarrido = diaEscopo;

    setTimeout(function () {
      if (global.IADNuvem?.contextoIA?.().assinatura !== escopo.assinatura) {
        if (diaVarrido === diaEscopo) diaVarrido = '';
        return;
      }
      IA.varrerOrientacoes(foco.itens, function (feitos, total, item) {
        /* PERF-01: só modifica a orientação do cartão visível, sem E.fila().
           O callback inclui o item original, que contém a mesma referência à
           oportunidade onde Store.guardarOrientacao acabou de gravar a IA. */
        if (global.IADNuvem?.contextoIA?.().assinatura === escopo.assinatura && global.IADPerfHoje)
          global.IADPerfHoje.atualizarOrientacao(item);
      }).then(function () {
        /* Não é necessária uma repintura final: outras telas são calculadas
           normalmente quando abertas e os cartões visíveis já estão atuais. */
      }, function () { /* leitura é extra: falhar nela não avisa ninguém */ });
    }, 600);
  }

  /* Repintar só o conteúdo, sem sair do lugar.

     Marcar uma linha não pode reconstruir a página inteira: a caixa de busca
     perderia o foco e a rolagem voltaria ao topo a cada clique. Numa lista de
     noventa e oito negócios isso é a diferença entre triar em dois minutos e
     desistir na terceira marcação — foi exatamente o que o Alexandre relatou
     na tela de Nutrição.

     Guarda três coisas e devolve as três: a rolagem, o campo que estava com o
     foco e a posição do cursor dentro dele. Devolve `false` quando a tela
     pedida não é a que está aberta, para quem chamou decidir o que fazer. */
  function repintarConteudo(hash, desenhar) {
    if ((location.hash || '') !== hash) return false;

    /* ---------- E SÓ COM ALGUÉM DENTRO ----------

       Esta função é a SEGUNDA porta para a tela, e durante muito tempo a
       única coisa que ela conferia era o endereço. Só que o endereço não muda
       quando a sessão acaba: sair por ociosidade deixa o `#/hoje` onde estava.

       O estrago, relatado assim: "eu estava logado, deu 20 minutos, deslogou
       e foi para a tela de boas-vindas". A cadeia inteira:

         1. a varredura diária começa ao abrir o Hoje — uma chamada de IA por
            negócio urgente, e ela leva minutos;
         2. vinte minutos parado, o app encerra a sessão e o `render` pinta a
            tela de entrada, com a marca `sem-sessao` no corpo;
         3. o próximo retorno da varredura chama esta função, que vê o mesmo
            `#/hoje` e escreve POR CIMA da tela de entrada;
         4. e `V.hoje()` pergunta a carteira ao `Store`, que sem usuário filtra
            tudo e devolve zero — então sai a tela de primeira vez, convidando
            a "Criar primeira conta" quem tem 282 negócios no servidor.

       O topo some e o conteúdo fica: é a assinatura de duas pinturas
       disputando a mesma tela, e foi exatamente isso que apareceu na foto.

       A regra do `render` vale aqui também, e pelo mesmo motivo: carteira que
       vive no servidor não se mostra a quem não está dentro. */
    if (!A.atual()) return false;

    const conteudo = document.getElementById('conteudo');
    if (!conteudo) return false;

    const rolagem = window.scrollY;
    const ativo = document.activeElement;
    const digitando = ativo && ativo.tagName === 'INPUT' &&
      (ativo.type === 'search' || ativo.type === 'text');
    /* Pelo id quando existe; senão, pelo primeiro campo de busca da tela —
       que é como as telas antigas se identificavam. */
    const marca = digitando ? (ativo.id || '@busca') : '';
    let posicao = 0;
    if (digitando) { try { posicao = ativo.selectionStart; } catch (e) {} }

    conteudo.innerHTML = faixaDeAviso() + desenhar();

    if (marca) {
      const campo = marca === '@busca'
        ? conteudo.querySelector('input[type="search"]')
        : document.getElementById(marca);
      if (campo) { campo.focus(); try { campo.setSelectionRange(posicao, posicao); } catch (e) {} }
    }
    window.scrollTo(0, rolagem);
    return true;
  }

  function repintarTarefas() { return repintarConteudo('#/tarefas', V.tarefas); }
  function repintarPipeline() { const p=global.IADMultiPipeline?.pipelineDaTela?.();return p?repintarConteudo(location.hash,()=>'<section id="iad-multipipeline-root" aria-live="polite">'+V.pipeline(p)+'</section>'):repintarConteudo('#/pipeline', V.pipeline); }
  function repintarNutricao() { return repintarConteudo('#/nutricao', V.nutricao); }

  /* Concluir várias contando o que aconteceu em cada uma: abre o relato da
     primeira e, quando ela fecha, chama a próxima. Uma fila, não cinco
     janelas empilhadas. */
  function contarUmaAUma(ids) {
    const proxima = function () {
      const id = ids.shift();
      if (!id) { render(); return; }
      const t = Store.tarefa(id);
      if (!t || t.status !== 'aberta' || !t.oportunidadeId) { proxima(); return; }
      App.concluirComRelato(t.oportunidadeId, id, proxima);
    };
    proxima();
  }

  /* Para o administrador, "onde foram parar os registros" tem resposta dentro
     do app: o RLS devolve as linhas das outras empresas só para ele. */
  function mostrarOndeEstao() {
    const alvo = document.getElementById('onde-estao');
    if (!alvo) return;
    alvo.innerHTML = '<p class="small muted">Procurando em todas as empresas…</p>';
    global.IADNuvem.ondeEstaoOsRegistros().then(function (r) {
      const bloco = r.map(function (t) {
        if (t.erro) return '<li>' + U.esc(t.tabela) + ': ' + U.esc(t.erro) + '</li>';
        const ids = Object.keys(t.por);
        if (!ids.length) return '<li><strong>' + U.esc(t.tabela) + '</strong>: nenhuma linha em empresa alguma.</li>';
        return '<li><strong>' + U.esc(t.tabela) + '</strong>: ' + ids.map(function (id) {
          const e = A.tenant(id);
          return U.esc((e && e.nome) || id) + ' — ' + t.por[id];
        }).join(' · ') + '</li>';
      }).join('');
      alvo.innerHTML = '<p class="small" style="margin:10px 0 4px"><strong>Onde estão, olhando todas as empresas:</strong></p>' +
        '<ul class="small">' + bloco + '</ul>';
    }, function (e) {
      alvo.innerHTML = '<p class="small muted">Não consegui procurar: ' + U.esc(e.message) + '</p>';
    });
  }

  /* Duas faixas, e a diferença entre elas importa.

     A falha de sincronização é um acontecimento: guardo numa variável e ela
     some quando dá certo. Já "o servidor não devolveu carteira nenhuma" é um
     ESTADO — continua verdadeiro no recarregamento seguinte, quando a variável
     já morreu. Guardar a mensagem faria a segunda desaparecer justamente para
     quem fechou e abriu o app tentando resolver. Então ela é recalculada do
     que está guardado, toda vez. */
  /* Por que o servidor está vazio para esta conta, dito com nome.

     A faixa de vazio-sobre-cheio dizia o numero de registros deste aparelho e
     mandava sincronizar. Quando sincronizar não é o conserto, esse conselho
     custa o dia de quem o segue: a gestora entrou na AcP, viu 303 registros
     anunciados na faixa e um pipeline zerado, e sincronizou — e nada mudou,
     porque aqueles registros são de outra empresa e nenhum login desta os
     manda para cima.

     Este texto separa os tres casos. A subida falhou (banco atras do app), a
     subida recusou registros de outra empresa, ou nao ha nem uma coisa nem
     outra e aí sincronizar é mesmo o caminho. Os dois primeiros o app já sabia
     e não contava. */
  function deOutraEmpresaAqui() {
    const d = Store.diagnostico();
    if (!d.usuario || d.filtrosDoAdmin) return null;
    const meu = String(d.meuTenantId || '');
    const nome = function (id) {
      const t = (d.empresasEspelhadas || []).filter(function (x) { return x.id === id; })[0];
      return (t && t.nome) || id;
    };
    let quantos = 0;
    const nomes = [];
    Object.keys(d.registrosPorEmpresa || {}).forEach(function (id) {
      if (id === meu || id === '(sem empresa)') return;
      quantos += d.registrosPorEmpresa[id];
      nomes.push(nome(id));
    });
    return quantos ? { quantos: quantos, nomes: nomes } : null;
  }

  function conselhoDoVazio(e) {
    const subida = e && e.subida;
    if (subida && subida.erroAoEnviar) {
      return 'E sincronizar não resolve enquanto isto não for resolvido: a subida já foi ' +
        'tentada agora e falhou. ' + subida.erroAoEnviar;
    }
    const fora = deOutraEmpresaAqui();
    if ((subida && subida.retidos) || fora) {
      const quantos = (subida && subida.retidos) || fora.quantos;
      const onde = fora && fora.nomes.length ? ' Eles são de ' + fora.nomes.join(' e ') + '.' : '';
      return quantos + ' registro(s) deste aparelho não sobem por este login.' + onde +
        ' Sincronizar não os manda nem os torna visíveis: quem entra por esta empresa ' +
        'não enxerga a carteira de outra. Entre com o login da empresa dona deles.';
    }
    return 'Sincronize para mandar esta carteira ao servidor.';
  }

  /* ---------- quando o app não consegue salvar ----------

     A faixa no alto da tela estava certa e não bastava, e a diferença entre
     as duas coisas custou dezessete oportunidades.

     Quem está trabalhando está olhando para o MEIO da tela — para a caixa de
     Nova oportunidade, para o formulário da tarefa. A faixa fica no alto, e
     no alto ela não é lida. Enquanto isso o app continua aceitando tudo: mais
     um negócio, mais um contato, mais uma hora de trabalho empilhada em cima
     de um envio que não está acontecendo.

     ACEITAR TRABALHO QUE NÃO SE CONSEGUE GRAVAR, EM SILÊNCIO, É O QUE FABRICA
     A PERDA. A falha em si é banal — internet cai, sessão vence. O que não é
     banal é a pessoa descobrir meia hora depois.

     Então o app interrompe: uma caixa modal, no meio da tela, onde ela está
     olhando. Não bloqueia para sempre — depois da v217 o trabalho fica mesmo
     guardado no aparelho, e travar um vendedor no meio de uma ligação seria
     trocar um problema por outro. Mas a escolha de continuar passa a ser
     DELA, e informada.

     Volta a aparecer de cinco em cinco minutos enquanto não gravar. Um aviso
     que se diz uma vez e cala é um aviso que a sessão de duas horas engole. */
  const ESPERA_PARA_INTERROMPER = 12000;   /* dá tempo de uma repetição resolver sozinha */
  const REPETIR_O_AVISO = 5 * 60 * 1000;
  let avisadoEm = 0;
  let relogioDoAviso = null;
  let caixaDoAviso = null;

  function vigiarGravacao(sinc) {
    /* Na tela de login não há o que avisar: sem sessão o servidor recusa
       tudo, a recusa não é falha de ninguém, e quem está ali não tem o que
       fazer a respeito. O aviso mais grave do app aparecendo onde não cabe é
       como ele perde o crédito para o dia em que couber. */
    const S = global.IADSincronia;
    if (S && S.temSessao && !S.temSessao()) {
      avisadoEm = 0;
      if (relogioDoAviso) { clearTimeout(relogioDoAviso); relogioDoAviso = null; }
      if (caixaDoAviso && caixaDoAviso.isConnected) { try { caixaDoAviso.close(); } catch (e) {} }
      caixaDoAviso = null;
      return;
    }
    if (!sinc || sinc.situacao !== 'erro' || !sinc.desde) {
      /* Gravou: o episódio acabou. A caixa aberta some sozinha — deixar na
         tela um aviso que já não é verdade ensina a ignorar os próximos. */
      avisadoEm = 0;
      if (relogioDoAviso) { clearTimeout(relogioDoAviso); relogioDoAviso = null; }
      if (caixaDoAviso && caixaDoAviso.isConnected) { try { caixaDoAviso.close(); } catch (e) {} }
      caixaDoAviso = null;
      return;
    }

    /* P0 v286.43: a carteira ja esta bloqueada com recuperacao CAS e
       instrucoes de backup. Nao sobrepor um segundo modal automatico
       dizendo que uma divergencia permanente vai "subir sozinha".
       Mantemos o estado da falha, fila, RLS e bloqueio integralmente. */
    if (semServidor && /CAS|edições pendentes/i.test(String(semServidor))) {
      if (relogioDoAviso) { clearTimeout(relogioDoAviso); relogioDoAviso = null; }
      if (caixaDoAviso && caixaDoAviso.isConnected) {
        try { caixaDoAviso.close(); } catch(e) {}
      }
      caixaDoAviso = null;
      return;
    }

    const parado = Date.now() - sinc.desde;
    const naHora = avisadoEm ? (Date.now() - avisadoEm >= REPETIR_O_AVISO) : (parado >= ESPERA_PARA_INTERROMPER);
    if (!naHora) {
      /* Ainda não é hora, mas vai ser: sem este relógio o aviso só apareceria
         na próxima falha, e entre uma e outra pode passar um minuto inteiro. */
      if (!relogioDoAviso) {
        relogioDoAviso = setTimeout(function () {
          relogioDoAviso = null;
          vigiarGravacao(global.IADSincronia.estado());
        }, Math.max(1000, ESPERA_PARA_INTERROMPER - parado));
      }
      return;
    }
    if (caixaDoAviso && caixaDoAviso.isConnected) return;   /* já está na tela */
    avisadoEm = Date.now();
    mostrarQueNaoEstaSalvando(sinc);
  }

  function minutosDe(ms) {
    const m = Math.floor(ms / 60000);
    if (m < 1) return 'menos de um minuto';
    return m === 1 ? 'um minuto' : m + ' minutos';
  }

  function mostrarQueNaoEstaSalvando(sinc) {
    const parado = sinc.desde ? Date.now() - sinc.desde : 0;
    const guardado = !!sinc.naFila;

    const corpo =
      '<p class="nota-form"><strong>Faz ' + U.esc(minutosDe(parado)) +
      ' que eu não consigo gravar no servidor.</strong></p>' +
      '<p class="small">O motivo que o servidor deu: <em>' + U.esc(sinc.recado || 'sem explicação') + '</em></p>' +
      (guardado
        ? '<p class="small"><strong>O que você fez não se perdeu.</strong> Está gravado neste aparelho e ' +
          'precisa de confirmação do servidor. Se houver conflito de dados, a edição exige conciliação ' +
          'assistida e não será enviada automaticamente. O que <em>não</em> acontece enquanto ' +
          'isso: ninguém mais vê. Nos outros aparelhos e para o resto da equipe, este trabalho ainda não existe.</p>'
        : '<p class="small"><strong>E não consegui nem guardar aqui.</strong> O que está na tela existe só ' +
          'nesta aba: fechar ou recarregar perde. Baixe a cópia antes de qualquer outra coisa.</p>') +
      '<p class="small muted">Você pode continuar trabalhando — só precisa saber disto antes de continuar.</p>';

    const acoes =
      '<button class="btn" type="button" data-copia>⬇ Baixar cópia</button>' +
      '<button class="btn alt" type="button" data-agora>Tentar gravar agora</button>';

    const dlg = U.ficha('O seu trabalho não está indo para o servidor', corpo, acoes);
    caixaDoAviso = dlg;
    /* "Fechar" já é "continuar assim mesmo", e é o rótulo honesto para o que
       o botão faz: some o aviso, o trabalho segue guardado, o envio segue
       tentando. Renomear é só dizer isso em voz alta. */
    const fechar = dlg.querySelector('[data-fechar]');
    if (fechar) fechar.textContent = 'Continuar assim mesmo';
    const ligar = function (marca, fn) {
      const b = dlg.querySelector('[data-' + marca + ']');
      if (b) b.addEventListener('click', fn);
    };
    ligar('copia', function () { App.exportar(); });
    ligar('agora', function () { dlg.close(); App.tentarSalvarDeNovo(); });
    dlg.addEventListener('close', function () { caixaDoAviso = null; });
  }

  /* ---------- sair sozinho depois de parado ----------

     Pedido com todas as letras: "se a aplicação ficar mais de 20 minutos sem
     ação, desconecta o usuário e volta para a tela de login".

     Eu tinha argumentado contra, e o argumento era bom ENQUANTO o trabalho
     morria com a aba: um logout automático teria sido a forma mais rápida de
     perder o que estava na tela. A v217 mudou o terreno — o que não subiu fica
     gravado no aparelho, com o dono carimbado, e volta no próximo login da
     mesma pessoa. Com isso, sair por inatividade deixou de custar dado e passa
     a valer pelo que ele sempre valeu: a carteira da empresa não fica aberta
     numa máquina de sala de reunião.

     O que conta como ação: clicar, digitar, rolar, tocar na tela, e voltar
     para a aba, além de respostas reais da IA e gravações confirmadas da estratégia.
     O relógio visual e as chamadas pendentes não contam. MOVER O MOUSE NÃO CONTA, de propósito: um mouse encostado numa
     mesa que treme mantém a sessão viva para sempre, e aí o recurso existe no
     código e não existe na prática.

     Antes de sair, o app tenta gravar o que estiver pendente e espera um
     pouco. Se não conseguir, sai mesmo assim — a fila da v217 segura — e a
     tela de login diz isso. */
  const MINUTOS_ATE_SAIR = 20;
  const AVISO_ANTES = 60 * 1000;          /* um minuto de contagem na tela */
  const ESPERA_PARA_GRAVAR = 6000;

  let ultimaAcao = Date.now();
  let relogioOcioso = null;
  let caixaDaContagem = null;
  let saindoPorOcio = false;

  function limiteDeOcio() { return MINUTOS_ATE_SAIR * 60 * 1000; }

  function houveAcao() {
    ultimaAcao = Date.now();
    if (caixaDaContagem) {
      /* Voltou a trabalhar: a contagem some e o relógio recomeça do zero. */
      if (caixaDaContagem.isConnected) { try { caixaDaContagem.close(); } catch (e) {} }
      caixaDaContagem = null;
    }
  }

  function tempoParado() { return Date.now() - ultimaAcao; }

  /* Só vale quando há alguém dentro. Na tela de login não existe sessão para
     encerrar, e um relógio correndo ali seria só gasto. */
  function alguemDentro() { return !!(A.atual && A.atual()); }

  function vigiarOcio() {
    if (!alguemDentro() || saindoPorOcio) return;
    const parado = tempoParado();

    if (parado >= limiteDeOcio()) { sairPorOcio(); return; }

    if (parado >= limiteDeOcio() - AVISO_ANTES && !caixaDaContagem) {
      mostrarContagem();
    }
  }

  function mostrarContagem() {
    const corpo =
      '<p class="nota-form"><strong>Você vai sair do sistema em instantes.</strong></p>' +
      '<p class="small">Faz ' + MINUTOS_ATE_SAIR + ' minutos que não há nenhuma ação aqui. ' +
      'Por segurança, o app encerra a sessão — a carteira da empresa não fica aberta numa tela ' +
      'que ninguém está olhando.</p>' +
      '<p class="small">O que você fez está salvo. Se alguma coisa não tiver subido ainda, ela fica ' +
      'guardada neste aparelho e volta quando você entrar de novo.</p>' +
      '<p class="small muted">Qualquer clique ou tecla continua a sessão.</p>';
    const dlg = U.ficha('Ainda está aí?', corpo,
      '<button class="btn" type="button" data-fico>Continuar trabalhando</button>');
    caixaDaContagem = dlg;
    const b = dlg.querySelector('[data-fico]');
    if (b) b.addEventListener('click', function () { houveAcao(); dlg.close(); });
    const fechar = dlg.querySelector('[data-fechar]');
    if (fechar) fechar.textContent = 'Sair agora';
    if (fechar) fechar.addEventListener('click', function () { sairPorOcio(); });
    dlg.addEventListener('close', function () {
      if (caixaDaContagem === dlg) caixaDaContagem = null;
    });
  }

  /* Grava o que dá, espera um pouco, e sai. A espera é curta de propósito:
     ninguém está na frente da tela, e travar a saída por causa de um servidor
     fora do ar seria deixar a sessão aberta justamente no caso ruim. */
  function sairPorOcio() {
    if (saindoPorOcio) return;
    saindoPorOcio = true;
    if (caixaDaContagem && caixaDaContagem.isConnected) { try { caixaDaContagem.close(); } catch (e) {} }
    caixaDaContagem = null;

    const S = global.IADSincronia;
    const pendente = function () {
      const e = S && S.estado ? S.estado() : null;
      return !!(e && (e.situacao !== 'ocioso' || e.naFila));
    };

    const terminar = function () {
      const sobrou = pendente();
      saindoPorOcio = false;
      ultimaAcao = Date.now();
      App.sair(true, sobrou
        ? 'Você saiu depois de ' + MINUTOS_ATE_SAIR + ' minutos parado. Ficou coisa para subir — ' +
          'ela está guardada neste aparelho e sobe quando você entrar de novo.'
        : 'Você saiu depois de ' + MINUTOS_ATE_SAIR + ' minutos parado. Tudo foi salvo no servidor.');
    };

    if (!pendente()) { terminar(); return; }

    if (S && S.tentarDeNovo) S.tentarDeNovo();
    const ate = Date.now() + ESPERA_PARA_GRAVAR;
    const olhar = function () {
      if (!pendente() || Date.now() >= ate) { terminar(); return; }
      setTimeout(olhar, 300);
    };
    setTimeout(olhar, 300);
  }

  function ligarOcio() {
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (ev) {
      document.addEventListener(ev, houveAcao, { passive: true, capture: true });
    });
    /* Rolar dentro de uma lista não dispara `wheel` no celular, e `scroll` não
       sobe para o document — daí o true. */
    document.addEventListener('scroll', houveAcao, { passive: true, capture: true });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') houveAcao();
    });
    if (relogioOcioso) clearInterval(relogioOcioso);
    relogioOcioso = setInterval(vigiarOcio, 5000);
  }

  function faixaDeAviso() {
    /* O envio que não foi. É o aviso mais grave que existe na tela: quer
       dizer que o que a pessoa acabou de fazer NÃO está no servidor, e como
       o navegador não guarda nada, recarregar perde. Fica por cima de
       qualquer outro e não sai sozinho. */
    const sinc = global.IADSincronia && global.IADSincronia.estado();
    if (sinc && sinc.situacao === 'erro') {
      /* A faixa diagnosticava certo e oferecia dois botões que não resolvem
         nada: “tentar de novo” falha igual enquanto a causa estiver de pé, e
         “descartar” joga fora exatamente o trabalho que a faixa existe para
         proteger. Faltava o terceiro, que é o único que nunca perde: **tirar
         uma cópia do que está na tela**. Ele vem primeiro de propósito. */
      const semEmpresa = /empresa na nuvem/i.test(sinc.recado || '');
      /* A frase mudou porque o fato mudou. Enquanto a fila só existia na
         memória, "recarregar perde" era a verdade e tinha de estar em
         negrito. Agora o que foi feito é gravado neste aparelho antes de
         cada tentativa e o envio insiste sozinho — dizer que perde seria
         assustar à toa, e assustar à toa gasta o crédito da faixa para
         quando ela precisar ser levada a sério.

         O que continua verdade, e continua dito: ainda NÃO está no servidor.
         Nenhum outro aparelho vê. */
      return '<div class="aviso faixa-aviso erro-grave">' +
        '<strong>A sua última alteração ainda não chegou ao servidor.</strong> ' +
        U.esc(sinc.recado) +
        (sinc.naFila
          ? ' Ela está guardada neste aparelho e sobe sozinha assim que der — ' +
            'pode fechar o app sem perder. Só não aparece nos outros aparelhos enquanto isso.'
          : ' Enquanto isto não for resolvido, o que está na tela existe só aqui — e recarregar perde.') +
        (sinc.tentandoDeNovo ? ' <span class="tiny">Tentando de novo…</span>' : '') +
        '<button class="btn mini" onclick="App.exportar()"' +
        ' data-ajuda-titulo="Baixar cópia" data-ajuda="Grava num arquivo tudo o que está neste navegador agora, inclusive o que ainda não subiu. É a única ação desta faixa que não pode dar errado — faça antes de qualquer outra.">' +
        '⬇ Baixar cópia</button>' +
        (semEmpresa
          ? '<button class="btn alt mini" onclick="App.resolverEmpresaDaNuvem()"' +
            ' data-ajuda-titulo="Resolver agora" data-ajuda="Liga o seu usuário a uma empresa do servidor. Enquanto ele não pertencer a nenhuma, nada sobe — de propósito: registro sem carimbo de empresa nasceria invisível para todo mundo, inclusive para você.">' +
            'Resolver agora</button>'
          : '<button class="btn mini" onclick="App.tentarSalvarDeNovo()">Tentar salvar de novo</button>') +
        '<button class="btn ghost mini" onclick="App.descartarAlteracao()"' +
        ' data-ajuda-titulo="Descartar e recarregar" data-ajuda="Joga fora o que ainda não subiu, inclusive o que está guardado neste aparelho, e recomeça do que o servidor tem. Não tem volta — baixe a cópia antes.">' +
        'Descartar e recarregar</button></div>';
    }
    /* O banco atrás do aplicativo. Desde a v228 isto NÃO trava mais nada: o
       envio tira a coluna que o servidor não conhece e sobe o resto. Então
       aqui não é faixa de erro — é recado. Mas tem de aparecer, porque o
       campo existe só neste aparelho até alguém rodar o SQL, e app que
       sincroniza feliz escondendo um campo é a classe de silêncio que custou
       as dezessete oportunidades. */
    if (sinc && sinc.atrasadas && sinc.atrasadas.length) {
      const quantas = sinc.atrasadas.length;
      return '<div class="aviso faixa-aviso">' +
        '<strong>O banco está atrás do aplicativo.</strong> ' +
        'Tudo o que você faz está subindo normalmente — só ' +
        (quantas === 1 ? 'a coluna ' : 'as colunas ') +
        '<code>' + U.esc(sinc.atrasadas.join(', ')) + '</code> ' +
        (quantas === 1 ? 'ainda não existe' : 'ainda não existem') +
        ' no servidor, e esse campo fica só neste aparelho até lá. ' +
        'Rode <code>nuvem/conferir.sql</code> no SQL Editor do Supabase: ele não muda nada, ' +
        'só lista o que falta e diz qual arquivo rodar para cada coisa.' +
        '</div>';
    }

    if (avisoSincronizacao) {
      const a = avisoSincronizacao;
      const classe = a.tom === 'ok' ? 'faixa-delta faixa-aviso' : 'aviso faixa-aviso';
      return '<div class="' + classe + '" style="margin:0 0 14px">' + U.esc(a.texto) +
        (a.botao
          ? '<button class="btn ghost mini" onclick="App.tentarBaixarDeNovo()">Tentar de novo</button>'
          : '') + '</div>';
    }
    if (!global.IADNuvem.conectado()) return '';

    const local = Store.obter();
    const movimento = (local.contas || []).length + (local.oportunidades || []).length;
    const configuracao = (local.segmentos || []).length + (local.tiposTarefa || []).length;
    if (movimento || !configuracao) return '';

    /* "Baixar de novo" saiu daqui. Era o botão errado no lugar errado: a faixa
       existe porque o servidor devolveu vazio, e baixar de novo só grava o
       mesmo vazio outra vez. O caminho útil é o contrário — mandar para cima o
       que está aqui — e, quando há uma cópia de antes, voltar para ela. */
    const copia = Store.copiaDeSeguranca();

    /* Empresa nova não é defeito, e esta faixa tratava as duas iguais: dizia
       "isso é permissão ou carimbo de empresa" para quem tinha acabado de
       criar a empresa e ainda não cadastrou nada. Manda caçar problema no
       banco no primeiro dia de uso, e faz a pessoa desconfiar do sistema
       justamente quando ele está certo. A cópia de segurança é o que separa os
       dois casos: se existe cópia, havia carteira aqui e ela sumiu; se não
       existe, nunca houve. */
    /* Empresa nova não ganha faixa nenhuma.

       A cor laranja é a de problema, e a faixa fica fixa no alto de todas as
       telas. Dizer "ainda não tem negociação" ali é anunciar como falha o
       estado normal de quem acabou de começar — e quem lê isso todo dia até
       cadastrar a primeira conta conclui que tem algo quebrado. O caminho já
       está dito onde importa: o cartão de boas-vindas na tela Hoje tem os
       botões, e o pipeline vazio se explica sozinho. */
    if (!copia) return '';

    /* E a cópia tem de ser DESTA empresa. Uma cópia cheia da carteira de
       outra companhia não é resgate nenhum: restaurá-la devolve registros que
       quem está olhando não enxerga, e desfaz um "Apagar tudo" que foi
       deliberado. Foi o que a faixa fez com a gestora da AcP, oferecendo 72
       empresas e 73 negociações da Bio Water Care como se fossem dela. */
    if (!copia.minhasContas && !copia.minhasOportunidades) return '';

    return '<div class="aviso faixa-aviso">O servidor respondeu e não devolveu nenhuma empresa nem oportunidade ' +
      'para esta conta — só as listas de configuração. ' +
      'Existe uma cópia deste aparelho de ' + U.esc(U.data(copia.em)) + ', com ' +
      copia.minhasContas + ' empresa(s) e ' + copia.minhasOportunidades + ' negociação(ões) desta empresa. ' +
      '<button class="btn mini" onclick="App.restaurarCopiaLocal()">Restaurar essa cópia</button>' +
      '<button class="btn ghost mini" onclick="App.verDiagnostico()">Ver o diagnóstico</button></div>';
  }

  /* Quem está logado e de onde: some quando ninguém está. */
  function pintarTopo() {
    const alvo = document.getElementById('quem');
    const menu = document.getElementById('menu-quem');
    if (!alvo) return;
    const u = A.atual();
    if (!u) {
      alvo.innerHTML = '';
      if (menu) { menu.hidden = true; menu.innerHTML = ''; }
      return;
    }
    if (menu && !menu.hidden) menu.innerHTML = V.menuDoUsuario();
    /* Para o administrador, repetir "Administrador" nas duas linhas não diz nada;
       o que ele precisa ver é qual recorte está enxergando no momento. */
    let onde;
    if (u.papel === 'admin') {
      const f = A.filtros();
      const alvoTenant = f.tenant === 'todas' ? null : A.tenant(f.tenant);
      onde = alvoTenant ? alvoTenant.nome : 'Todas as empresas';
    } else {
      const t = A.tenant(u.tenantId);
      onde = (t && t.nome) || '';
    }
    alvo.innerHTML = '<span class="nome">' + U.esc(u.nome || u.login) + '</span>' +
      '<span class="onde">' + U.esc(onde) + '</span><span class="seta">▾</span>';
  }

  /* O menu abre no clique e fecha em qualquer outro: clique fora, Esc, ou
     uma escolha dentro dele. Fechar sozinho é o que separa um menu de um
     painel que fica no caminho. */
  function fecharMenuUsuario() {
    const menu = document.getElementById('menu-quem');
    const botao = document.getElementById('quem');
    if (menu) menu.hidden = true;
    if (botao) botao.setAttribute('aria-expanded', 'false');
  }

  document.addEventListener('click', function (e) {
    const menu = document.getElementById('menu-quem');
    if (!menu || menu.hidden) return;
    if (e.target.closest('.quem-caixa')) return;
    fecharMenuUsuario();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') fecharMenuUsuario();
  });

  /* PERF-38: o menu principal usa <a href>, não App.ir.
     Acompanhar cliques diretos sem interceptar navegação e sem coletar URLs.
     Modificadores/nova aba não são uma abertura desta sessão. */
  document.addEventListener('click', function (evento) {
    if (!global.IADPerformance?.ativo?.() ||
        evento.defaultPrevented || evento.button !== 0 ||
        evento.altKey || evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
    const alvo = evento.target;
    const link = alvo && typeof alvo.closest === 'function'
      ? alvo.closest('nav.tabs a[href^="#/"]') : null;
    if (!link || link.target && link.target !== '_self') return;
    const rota = link.getAttribute('href');
    if (rota && rota !== location.hash)
      global.IADPerformance.iniciarNavegacao(rota);
  }, true);

  let assinaturaMenuInteligencia = null;
  function montarNav() {
    const nav = document.querySelector('nav.tabs');
    if (!nav) return;
    const autorizado = A.ehGestor();
    const recebe=autorizado||A.atual()?.papel==='usuario';
    const assinatura = (autorizado ? 'gestor-admin' : recebe?'vendedor':'outros')+'|'+(escopoEstrategia()?'estrategia':'sem-estrategia');
    if (assinatura === assinaturaMenuInteligencia) return;
    nav.innerHTML = ROTAS.filter(function (r) {
      return !r.foraDasAbas && (r.hash!=='#/estrategia'||!!escopoEstrategia()) && (recebe || r.hash!=='#/gestao-comercial') && (autorizado || (r.hash !== '#/inteligencia' && r.hash !== '#/mercado' && r.hash !== '#/linkedin-leads'));
    }).map(function (r) {
      return '<a href="' + r.hash + '"' + (r.ajuda ? ' data-ajuda-titulo="' + r.nome + '" data-ajuda="' + U.esc(r.ajuda) + '"' : '') +
        '><span class="ico">' + r.ico + '</span>' + r.nome + '</a>';
    }).join('');
    assinaturaMenuInteligencia = assinatura;
  }

  function pintarArquivos(opId) {
    const alvo = document.getElementById('lista-arquivos');
    if (!alvo) return;
    if (!Arq.disponivel()) {
      alvo.innerHTML = '<div class="tiny muted">Este navegador não guarda anexos.</div>';
      return;
    }
    Arq.listar(opId).then(function (lista) {
      const destino = document.getElementById('lista-arquivos');
      if (!destino || destino !== alvo || location.hash !== '#/op/' + opId) return;
      destino.innerHTML = lista.length
        ? lista.map(V.itemArquivo).join('')
        : '<div class="vazio small">Nenhum anexo.</div>';
    }).catch(function (e) {
      const destino = document.getElementById('lista-arquivos');
      if (destino && destino === alvo && location.hash === '#/op/' + opId) destino.innerHTML = '<div class="tiny muted">Não foi possível ler os anexos: ' + U.esc(e.message) + '</div>';
    });
  }

  function pintarUso() {
    const alvo = document.getElementById('uso-anexos');
    if (!alvo || !Arq.disponivel()) return;
    Arq.uso().then(function (u) {
      const destino = document.getElementById('uso-anexos');
      if (!destino) return;
      const mb = (u.bytes / 1048576).toFixed(1);
      destino.textContent = 'Anexos: ' + u.quantidade + ' arquivo(s), ' + mb + ' MB (guardados fora do JSON).';
    }).catch(function () {});
  }

  /* A versão vem do nome do cache do service worker, e não de uma constante no
     código: constante mente quando o navegador está servindo a cópia velha —
     que é exatamente o caso em que a pergunta é feita. O nome do cache é o que
     realmente está no aparelho. */
  function pintarVersao() {
    const alvo = document.getElementById('versao-instalada');
    if (!alvo) return;

    if (!global.caches || !navigator.serviceWorker) {
      alvo.textContent = 'Rodando direto da rede, sem cópia guardada neste aparelho.';
      return;
    }
    global.caches.keys().then(function (nomes) {
      const destino = document.getElementById('versao-instalada');
      if (!destino) return;
      const meus = (nomes || []).filter(function (n) { return n.indexOf('iad-crm-') === 0; });
      if (!meus.length) {
        destino.textContent = 'Rodando direto da rede, sem cópia guardada neste aparelho.';
        return;
      }
      const guardadas = meus.map(function (n) { return n.replace('iad-crm-', ''); });
      const rodando = (global.IADVersao || {}).numero || '';

      /* Mais de um cache significa troca em andamento: o novo já baixou e o
         velho ainda não foi limpo. Mostrar os dois evita a conclusão errada. */
      if (guardadas.length > 1) {
        destino.textContent = 'Versões guardadas: ' + guardadas.join(', ') +
          ' — a troca ainda não terminou. Feche todas as abas do app e abra de novo.';
        return;
      }

      /* A comparação que o comentário do `sw.js` promete há muito tempo e que
         ninguém tinha escrito. O carimbo do Manual sai de `IADVersao`; o cache
         sai do `sw.js`. Os dois precisam ser trocados no mesmo commit, e por
         sete versões seguidas só um foi — o Manual anunciou v204 enquanto o
         app rodava v211, e quem viu isso foi o Alexandre, não o app.

         Não é detalhe de vaidade: o número do Manual é o que se usa para saber
         se o aparelho pegou a versão nova. Um número velho ali manda a pessoa
         limpar cache atrás de um problema que não existe. */
      if (rodando && guardadas[0] !== rodando) {
        destino.innerHTML = '<span class="aviso" style="display:block">Versão guardada neste aparelho: <strong>' +
          U.esc(guardadas[0]) + '</strong>, mas o código que está rodando diz <strong>' +
          U.esc(rodando) + '</strong>.<br>Se os dois não mudam juntos, o carimbo do Manual mente. ' +
          'Recarregue com Ctrl+Shift+R; se continuar diferente, é defeito nosso — avise.</span>';
        return;
      }

      destino.textContent = 'Versão instalada: ' + guardadas[0];
    }).catch(function () {});
  }

  function recadoNuvem(texto, erro) {
    const alvo = document.getElementById('recado-nuvem');
    if (!alvo) return;
    alvo.innerHTML = '<div class="' + (erro ? 'aviso' : 'faixa-delta') + '" style="margin-top:12px">' + U.esc(texto) + '</div>';
  }

  function pintarLeads() {
    const alvo = document.getElementById('caixa-linkedhelper');
    if (alvo) alvo.innerHTML = V.listaLeads(leads);
  }

  /* Os usuários do servidor só chegam por rede, então a tela desenha primeiro e
     se completa depois. Guardamos o resultado para não repetir a consulta a
     cada redesenho — que aqui acontece a cada clique. */
  let perfisNuvem = null, empresasNuvem = null, convitesNuvem = null, contextoUsuariosNuvem='', pedidoUsuariosNuvem=0;

  function contextoConexoesPessoais(){const s=global.IADNuvem.sessao(),u=A.atual();return s?.user?.id&&u?.tenantId&&u.papel==='usuario'?s.user.id+'|'+u.tenantId:'';}
  function contextoFinder(){
    const N=global.IADNuvem,s=N.sessao(),u=A.atual();
    return s&&s.user&&u&&A.ehGestor()?s.user.id+'|'+(u.tenantId||'')+'|'+u.papel:'';
  }
  function pintarFinders(offset,busca){
    const alvo=document.getElementById('finders-nuvem'),ctx=contextoFinder(),N=global.IADNuvem;
    if(!alvo||!ctx)return;
    const pedido={};alvo.__pedidoFinder=pedido;
    offset=offset||0;busca=busca||'';
    const valido=()=>document.getElementById('finders-nuvem')===alvo&&alvo.__pedidoFinder===pedido&&contextoFinder()===ctx;
    alvo.innerHTML='<p class="tiny muted">Carregando parceiros…</p>';
    N.listarFinders(offset,busca).then(function(rows){
      if(!valido())return;
      if(!Array.isArray(rows))throw Error('Resposta inválida do cadastro.');
      const e=U.esc,pagina=rows.slice(0,100);
      alvo.innerHTML='<p class="tiny muted">Parceiros externos PF/PJ. Cadastro não concede acesso ao IaD.</p>'+
        '<form data-busca-finder class="row"><input type="search" name="busca" placeholder="Buscar nome" value="'+e(busca)+'"><button class="btn mini" type="submit">Buscar</button></form>'+
        '<div class="card" style="padding:0"><div class="tabela-rolagem"><table><thead><tr><th>Finder</th><th>Empresa</th><th>Tipo</th><th>E-mail</th><th>Telefone</th><th>Situação</th><th></th></tr></thead><tbody>'+
        pagina.map((f,i)=>'<tr><td>'+e(f.nome)+'</td><td>'+e(f.tenants?.nome||'')+'</td><td>'+e(f.tipo)+'</td><td>'+e(f.email||'')+'</td><td>'+e(f.telefone||'')+'</td><td>'+(f.ativo?'Ativo':'Inativo')+'</td><td><button class="btn ghost mini" data-finder-editar="'+i+'">Editar</button></td></tr>').join('')+
        '</tbody></table></div></div>'+(pagina.length?'':'<p>Nenhum Finder encontrado.</p>')+
        '<div class="row"><button class="btn ghost mini" data-finder-prev'+(offset===0?' disabled':'')+'>Anterior</button><span class="tiny muted">Página '+(Math.floor(offset/100)+1)+'</span><button class="btn ghost mini" data-finder-next'+(rows.length<=100?' disabled':'')+'>Próxima</button></div>';
      alvo.querySelector('[data-busca-finder]').onsubmit=function(ev){ev.preventDefault();pintarFinders(0,this.elements.busca.value.trim());};
      alvo.querySelector('[data-finder-prev]').onclick=()=>pintarFinders(Math.max(0,offset-100),busca);
      alvo.querySelector('[data-finder-next]').onclick=()=>pintarFinders(offset+100,busca);
      alvo.querySelectorAll('[data-finder-editar]').forEach(b=>{b.onclick=()=>{if(valido())editarFinder(pagina[Number(b.dataset.finderEditar)]);};});
    }).catch(err=>{if(valido())alvo.textContent='Não foi possível carregar Finders: '+err.message;});
  }
  function camposEmpresaSistema(){return [{"tipo":"secao","rotulo":"Identificação"},{"id":"nome","rotulo":"Nome fantasia / nome da empresa"},{"id":"razao_social","rotulo":"Razão social","largura":"metade"},{"id":"cnpj","rotulo":"CNPJ","largura":"metade"},{"id":"segmento","rotulo":"Segmento de atuação","largura":"metade"},{"id":"responsavel","rotulo":"Responsável comercial","largura":"metade"},{"tipo":"secao","rotulo":"Contato e presença digital"},{"id":"email","rotulo":"E-mail","tipo":"email","largura":"metade"},{"id":"telefone","rotulo":"Telefone","largura":"metade"},{"id":"whatsapp","rotulo":"WhatsApp","largura":"metade"},{"id":"site","rotulo":"Site","largura":"metade"},{"id":"linkedin","rotulo":"LinkedIn","largura":"metade"},{"tipo":"secao","rotulo":"Endereço"},{"id":"cep","rotulo":"CEP","largura":"metade"},{"id":"logradouro","rotulo":"Rua / Avenida / Logradouro","largura":""},{"id":"numero","rotulo":"Número","largura":"metade"},{"id":"complemento","rotulo":"Complemento","largura":"metade"},{"id":"bairro","rotulo":"Bairro","largura":"metade"},{"id":"cidade","rotulo":"Cidade","largura":"metade"},{"id":"uf","rotulo":"UF","largura":"metade"},{"id":"pais","rotulo":"País","largura":"metade"},{"id":"observacao","rotulo":"Observações","tipo":"textarea","largura":""}];}
  function ajustarCamposFinder(dlg){
    const tipo=dlg.querySelector('[name="tipo"]');
    const ajustar=()=>{const pf=tipo.value==='PF';for(const id of ['cpf','cnpj','nome_fantasia','responsavel']){const el=dlg.querySelector('[name="'+id+'"]');const ocultar=id==='cpf'?!pf:pf;el.closest('label').style.display=ocultar?'none':'';}const nome=dlg.querySelector('[name="nome"]');nome.closest('label').querySelector('span').textContent=pf?'Nome completo':'Razão social';};tipo.addEventListener('change',ajustar);ajustar();
  }
  function editarFinder(f){
    const ctx=contextoFinder(),N=global.IADNuvem;if(!ctx)return;
    const mostrar=function(empresas,valores){
      if(contextoFinder()!==ctx)return;
      if(!f&&!empresas.length){alert('Nenhuma empresa ativa disponível.');return;}
      const campos=f?[]:[{id:'tenant_id',rotulo:'Empresa contratante',tipo:'select',opcoes:empresas.map(t=>({valor:t.id,rotulo:t.nome}))}];
      campos.push({id:'tipo',rotulo:'Tipo',tipo:'select',opcoes:[{valor:'PF',rotulo:'Pessoa física'},{valor:'PJ',rotulo:'Pessoa jurídica'}]},
        {id:'nome',rotulo:'Nome / razão social'},...[{"id":"cpf","rotulo":"CPF","largura":"metade"},{"id":"cnpj","rotulo":"CNPJ","largura":"metade"},{"id":"nome_fantasia","rotulo":"Nome fantasia","largura":"metade"},{"id":"responsavel","rotulo":"Responsável comercial","largura":"metade"},{"tipo":"secao","rotulo":"Contato e presença digital"},{"id":"email","rotulo":"E-mail","tipo":"email","largura":"metade"},{"id":"telefone","rotulo":"Telefone","largura":"metade"},{"id":"whatsapp","rotulo":"WhatsApp","largura":"metade"},{"id":"site","rotulo":"Site","largura":"metade"},{"id":"linkedin","rotulo":"LinkedIn","largura":"metade"},{"tipo":"secao","rotulo":"Endereço"},{"id":"cep","rotulo":"CEP","largura":"metade"},{"id":"logradouro","rotulo":"Rua / Avenida / Logradouro","largura":""},{"id":"numero","rotulo":"Número","largura":"metade"},{"id":"complemento","rotulo":"Complemento","largura":"metade"},{"id":"bairro","rotulo":"Bairro","largura":"metade"},{"id":"cidade","rotulo":"Cidade","largura":"metade"},{"id":"uf","rotulo":"UF","largura":"metade"},{"id":"pais","rotulo":"País","largura":"metade"},{"id":"observacao","rotulo":"Observações","tipo":"textarea","largura":""}],{id:'ativo',rotulo:'Situação do cadastro',tipo:'select',opcoes:[{valor:'true',rotulo:'Ativo'},{valor:'false',rotulo:'Inativo'}]});
      U.formulario(f?'Editar Finder':'Novo Finder',campos,valores,function(d){
        if(contextoFinder()!==ctx)return;
        N.salvarFinder(f&&f.id,Object.assign({},d,{ativo:d.ativo==='true'})).then(()=>{if(contextoFinder()===ctx)pintarFinders();}).catch(err=>{
          if(contextoFinder()===ctx){alert('Não foi possível salvar: '+err.message);mostrar(empresas,d);}
        });
      },dlg=>{dlg.querySelector('[name="nome"]').required=true;dlg.querySelector('[name="nome"]').maxLength=200;ajustarCamposFinder(dlg);});
    };
    if(f)mostrar([],Object.assign({},f,{ativo:String(f.ativo)}));
    else N.empresasParaFinders().then(empresas=>mostrar(empresas||[],{tipo:'PF',ativo:'true',tenant_id:empresas?.[0]?.id})).catch(e=>{if(contextoFinder()===ctx)alert(e.message);});
  }

  function pintarGestaoCarteiras(){
    const el=document.getElementById('gestao-carteiras'),ctx=contextoFinder(),N=global.IADNuvem;
    if(!el||!ctx)return;
    const e=U.esc,token={};el.__gestao=token;
    const valido=()=>document.getElementById('gestao-carteiras')===el&&el.__gestao===token&&contextoFinder()===ctx;
    const falha=err=>{if(valido())el.textContent='Não foi possível carregar gestão: '+err.message;};
    N.empresasParaFinders().then(empresas=>{
      if(!valido())return;if(!empresas.length){el.textContent='Nenhuma empresa ativa.';return;}
      el.innerHTML='<div class="gc-intro"><h2>Carteiras comerciais</h2><p>Localize oportunidades e distribua responsáveis. A origem do negócio permanece independente.</p></div><div class="row gc-filter"><label>Empresa <select data-empresa>'+empresas.map(t=>'<option value="'+e(t.id)+'">'+e(t.nome)+'</option>').join('')+'</select></label></div><div data-gestao-corpo></div>';
      const emp=el.querySelector('[data-empresa]'),corpo=el.querySelector('[data-gestao-corpo]');
      const local=A.atual(),preferida=A.ehAdmin()&&A.filtros?.().tenant!=='todas'?A.filtros?.().tenant:local?.tenantId;if(empresas.some(t=>t.id===preferida))emp.value=preferida;
      let seq=0;
      async function abrir(){
        const tenant=emp.value,versao=++seq,atual=()=>valido()&&seq===versao&&emp.value===tenant;
        corpo.textContent='Carregando…';
        try{
          const [equipe,primeiros]=await Promise.all([N.equipeComercial(tenant),N.findersParaGestao(tenant,0)]);
          let finders=primeiros;for(let off=500;finders.length===off;off+=500){if(!atual())return;const lote=await N.findersParaGestao(tenant,off);finders=finders.concat(lote);if(lote.length<500)break;}
          if(!atual())return;
          const nomes=(arr)=>arr.map(t=>'<option value="'+e(t.id)+'">'+e(t.nome)+'</option>').join('');
          corpo.innerHTML='<form class="row gc-filter" data-filtro><label>Carteira <select name="filtro"><option value="todos">Todas</option><option value="finders">Todos os Finders (origem)</option><option value="sem_finder">Sem origem Finder</option><option value="finder">Um Finder</option><option value="responsavel">Um responsável</option></select></label><label>Finder <select name="finder"><option value="">Selecione</option>'+nomes(finders)+'</select></label><label>Responsável <select name="dono"><option value="">Selecione</option>'+nomes(equipe)+'</select></label><input name="busca" placeholder="Buscar oportunidade"><button class="btn mini" type="submit">Filtrar</button></form><div data-resultado></div>';
          const form=corpo.querySelector('form'),out=corpo.querySelector('[data-resultado]');let consulta=0;
          async function listar(off=0){
            const v=++consulta,ok=()=>atual()&&v===consulta;out.textContent='Carregando carteira…';
            try{
              const rows=await N.carteiraGestao(tenant,form.elements.filtro.value,form.elements.finder.value,form.elements.dono.value,off,form.elements.busca.value);
              if(!ok())return;if(!Array.isArray(rows))throw Error('Resposta inválida');
              const page=rows.slice(0,100);
              out.innerHTML='<div class="card" style="padding:0"><div class="tabela-rolagem"><table><thead><tr><th>Oportunidade</th><th>Etapa</th><th>Valor</th><th>Responsável</th><th>Finder de origem</th><th>Ações</th></tr></thead><tbody>'+page.map((o,i)=>'<tr><td>'+e(o.titulo)+'</td><td>'+e(o.nutricao?'Nutrição':o.etapa||'')+'</td><td>'+e(Number(o.valor||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}))+'</td><td>'+e(o.dono||equipe.find(p=>p.id===o.dono_id)?.nome||'Sem responsável')+'</td><td>'+e(o.finder_nome||'—')+'</td><td><button class="btn ghost mini" data-origem="'+i+'">Origem</button> <button class="btn ghost mini" data-distribuir="'+i+'">Distribuir</button></td></tr>').join('')+'</tbody></table></div></div>'+(page.length?'':'<p>Nenhuma oportunidade encontrada.</p>')+'<div class="row"><button class="btn ghost mini" data-prev'+(off===0?' disabled':'')+'>Anterior</button><span>Página '+(Math.floor(off/100)+1)+'</span><button class="btn ghost mini" data-next'+(rows.length<=100?' disabled':'')+'>Próxima</button></div>';
              out.querySelector('[data-prev]').onclick=()=>listar(Math.max(0,off-100));out.querySelector('[data-next]').onclick=()=>listar(off+100);
              function editar(o,origem){
                if(!ok())return;const opcoes=(origem?finders.filter(f=>f.ativo):equipe.filter(p=>p.ativo&&['usuario','gestor'].includes(p.papel)));
                if(!opcoes.length){alert(origem?'Cadastre um Finder ativo primeiro.':'Nenhum responsável ativo.');return;}
                U.formulario(origem?'Atribuir origem Finder':'Distribuir oportunidade',[{tipo:'aviso',rotulo:o.titulo+(origem?' — o responsável não será alterado.':' — a conta e os contatos precisam estar acessíveis ao destino. Tarefas concluídas e de outros responsáveis serão preservadas.')},{id:'destino',rotulo:origem?'Finder':'Responsável',tipo:'select',opcoes:opcoes.map(p=>({valor:p.id,rotulo:p.nome}))}].concat(origem?[]:[{id:'mover',rotulo:'Tarefas abertas do responsável anterior',tipo:'select',opcoes:[{valor:'nao',rotulo:'Manter responsáveis atuais'},{valor:'sim',rotulo:'Transferir junto com a oportunidade'}]}]),{destino:origem?o.finder_id:o.dono_id,mover:'nao'},d=>{
                  if(!ok())return;
                  const prom=origem?N.atribuirFinder(tenant,o.id,d.destino,o.finder_id):N.distribuirComTarefas(tenant,o.id,o.revisao,d.destino,d.mover==='sim');
                  prom.then(r=>{if(!ok())return;if(r?.estado!=='ok')alert(r?.estado==='conta_sem_acesso'?'O destino ainda não possui acesso à conta. Nenhuma transferência foi realizada.':['contato_sem_acesso','tarefa_contato_sem_acesso'].includes(r?.estado)?'Há contatos privados ou inacessíveis vinculados ao negócio ou às tarefas selecionadas. Nenhuma transferência foi realizada.':'Registro alterado por outra operação. Atualize e tente novamente.');listar(off);}).catch(err=>{if(ok())alert(err.message);});
                });
              }
              out.querySelectorAll('[data-origem]').forEach(b=>b.onclick=()=>editar(page[Number(b.dataset.origem)],true));
              out.querySelectorAll('[data-distribuir]').forEach(b=>b.onclick=()=>editar(page[Number(b.dataset.distribuir)],false));
            }catch(err){if(ok())out.textContent=err.message;}
          }
          form.onsubmit=ev=>{ev.preventDefault();listar();};listar();
        }catch(err){if(atual())corpo.textContent=err.message;}
      }
      emp.onchange=abrir;abrir();
    }).catch(falha);
  }

  function pintarUsuariosNuvem(recarregar) {
    const alvo = document.getElementById('usuarios-nuvem');
    if (!alvo || !A.ehAdmin()) return;
    const N = global.IADNuvem, ctx=contextoFinder();if(!ctx)return;
    if(contextoUsuariosNuvem!==ctx){perfisNuvem=empresasNuvem=convitesNuvem=null;contextoUsuariosNuvem=ctx;}
    if (perfisNuvem && !recarregar) {
      alvo.innerHTML = V.listaUsuariosNuvem(perfisNuvem, empresasNuvem, (N.sessao().user || {}).id, convitesNuvem);
      return;
    }
    const pedido=++pedidoUsuariosNuvem;const valido=()=>contextoFinder()===ctx&&pedido===pedidoUsuariosNuvem&&A.ehAdmin();
    Promise.all([N.perfisDaNuvem(), N.empresasDaNuvem(), N.convitesDaNuvem().catch(function () { return []; })])
      .then(function (r) {
        if(!valido())return;
        perfisNuvem = r[0] || [];
        empresasNuvem = r[1] || [];
        convitesNuvem = r[2] || [];
        pintarUsuariosNuvem();
      })
      .catch(function (e) {
        const destino = document.getElementById('usuarios-nuvem');
        if (destino && valido()) destino.innerHTML = V.listaUsuariosNuvem({ erro: e.message }, [], null, null);
      });
  }

  /* ---------- entrada pelo servidor ----------
     Duas idas: uma para a senha, outra para o perfil. Quem ainda não tem
     empresa para na tela de empresa em vez de entrar numa carteira sem dono. */
  function entrarPelaNuvem(email, senha) {
    V.definirTelaAcesso('login', null, 'Entrando…');
    render();
    global.IADNuvem.entrar(email, senha)
      .then(concluirEntradaNaNuvem)
      .catch(function (e) {
        const msg = /Invalid login/i.test(e.message) ? 'E-mail ou senha não conferem.'
          : /not confirmed/i.test(e.message) ? 'Confirme seu e-mail pelo link que enviamos.'
          : e.message;
        V.definirTelaAcesso('login', null, msg);
        render();
      });
  }

  /* Bloqueio tem de barrar na porta, não só nos dados. As políticas do banco
     já negam tudo a quem está bloqueado, mas então a pessoa entraria e veria
     um app vazio — que é a pior explicação possível. Aqui ela é recusada com o
     motivo, e a sessão é encerrada para não ficar meio dentro.

     Quem pergunta o motivo é o banco: bloqueado não consegue ler a linha da
     empresa, então a tela não teria como distinguir "você foi bloqueado" de
     "sua empresa foi bloqueada".

     O papel entra aqui porque o banco e a tela precisam concordar, e não
     concordavam: nas políticas, administrador com a empresa bloqueada continua
     entrando — é ele quem desbloqueia, e tirar o acesso dele junto tranca o
     sistema por fora. Esta função não abria essa exceção, e o primeiro
     administrador que bloqueou a própria empresa ficou de fora do próprio
     sistema. Bloqueio da PESSOA continua valendo para todos, administrador
     inclusive: aí quem destrava é outro administrador, ou o SQL Editor. */
  function recusarSeBloqueado(perfil) {
    return global.IADNuvem.minhaSituacao().then(function (s) {
      if (!s) return null;
      if (s.perfil_ativo === false) {
        return 'Seu acesso está bloqueado. Procure quem administra o sistema.';
      }
      if (s.empresa_ativa === false) {
        if (perfil && perfil.papel === 'admin') return null;
        return 'O acesso da ' + (s.empresa_nome || 'sua empresa') +
          ' está bloqueado. Procure quem administra o sistema.';
      }
      return null;
    }).catch(function () { return null; });   /* servidor sem a correção 09 não barra ninguém */
  }

  /* O perfil vem antes da checagem porque é ele que diz o papel — e sem o
     papel a checagem não sabe quem pode entrar apesar do bloqueio. */
  function concluirEntradaNaNuvem() {
    const N = global.IADNuvem;
    return N.meuPerfil().then(function (perfil) {
      return recusarSeBloqueado(perfil).then(function (motivo) {
        if (!motivo) return seguirEntradaNaNuvem(perfil);
        return N.sair().catch(function () {}).then(function () {
          V.definirTelaAcesso('login', null, motivo);
          render();
        });
      });
    });
  }

  function seguirEntradaNaNuvem(jaLido) {
    const N = global.IADNuvem;
    return Promise.resolve(jaLido !== undefined ? jaLido : N.meuPerfil()).then(function (perfil) {
      N.guardarPerfilNaSessao(perfil);
      const u = N.sessao().user;

      if (!perfil) {
        /* Autenticado e sem linha de perfil é falha de instalação, não falta de
           empresa: mandar criar empresa aqui esconderia a causa. */
        V.definirTelaAcesso('login', null,
          'Entrou, mas o seu perfil não existe no banco. Rode nuvem/schema.sql no Supabase — é ele que cria o perfil no cadastro.');
        return render();
      }
      if (!perfil.tenant_id) {
        /* Sem empresa no servidor, quem entra é o primeiro e monta a casa.
           Havendo empresas, criar mais uma é decisão de quem administra — e o
           formulário simplesmente não aparece. */
        return N.existeEmpresa().then(function (existe) {
          V.definirPrimeiraEmpresa(!existe);
          V.definirTelaAcesso('empresa', { email: u.email }, '');
          render();
        });
      }

      A.abrirSessao(A.espelharDaNuvem(u, perfil));
      V.definirTelaAcesso('login', null, '');
      location.hash = '#/hoje';
      render();

      /* O que ficou da sessão anterior — ou do logout por ociosidade — sobe
         agora, que é o primeiro instante em que ele PODE subir. */
      global.IADSincronia.retomar();

      /* Perguntar ao servidor se o assistente existe só acontecia no boot, e
         no boot ainda não havia sessão para perguntar. Quem entrava agora
         ficava sem IA até recarregar a página — e nada dizia isso, porque o
         desenho é justamente não mostrar botão morto. Ausência silenciosa por
         defeito é indistinguível de ausência silenciosa por escolha. */
      IA.verificar().then(function (mudou) { if (mudou) render(); });

      /* Só o administrador enxerga mais de uma empresa, e é a lista do
         servidor que faz o "trocar de empresa" ter o que trocar. Falhar aqui
         não impede nada: ele fica com a empresa do próprio perfil, que é o
         que tinha antes. */
      return baixarDoServidor();
    });
  }

  /* Entrar é baixar, e recarregar também.

     Não há mais nada para subir aqui: o que a pessoa faz sobe na hora
     (src/sincronia.js), e o navegador não guarda carteira entre uma sessão e
     outra. Baixar, por isso, deixou de ser opcional — sem o servidor não
     existe cópia local para cair de volta, e falhar aqui é tela de "sem
     conexão", não uma faixa em cima de dados velhos.

     Vale para os dois caminhos: quem acaba de entrar e quem recarrega a
     página com a sessão ainda válida. O segundo é o caso comum, e era
     justamente o que dependia do depósito local. */
  /* A linha da empresa desce para todo mundo, não só para quem administra.

     Era chamada dentro de um `if (A.ehAdmin())`, porque a lista de empresas
     servia para o administrador trocar de empresa. Só que é nessa mesma linha
     que mora a ponte do Linked Helper — e a gestora, que nunca a baixava,
     ficava sem ponte e sem o botão de importar. Na máquina de quem tinha
     configurado, tudo funcionava, porque a configuração antiga ainda estava no
     navegador dele: o mesmo login, duas telas diferentes, e o defeito
     invisível justamente para quem podia percebê-lo.

     O RLS já resolve o recorte: `tenants_leitura` devolve a própria empresa
     para todos e todas as empresas para quem administra. Perguntar para todo
     mundo não amplia o acesso de ninguém. */
  function espelharEmpresaDoServidor() {
    const N = global.IADNuvem;
    return N.empresasDaNuvem().then(function (lista) {
      A.espelharEmpresas(lista);
      render();
    }, function (e) {
      /* Para quem administra isto também alimenta a troca de empresa, e falhar
         calado ali já custou caro antes. Para os demais é só a ponte, que se
         explica sozinha na tela de Configuração. */
      if (A.ehAdmin()) {
        definirAviso('Não consegui listar as empresas do servidor: ' +
          (e && e.message ? e.message : 'erro desconhecido') +
          ' — a troca de empresa fica só com a sua.');
        render();
      }
    });
  }

  /* O trabalho que ficou de uma sessão que não chegou ao fim.

     A ORDEM AQUI É A COISA TODA. `puxar` sobrescreve a memória com o que o
     servidor tem. Se ele rodar primeiro, o que estava na fila é apagado pela
     versão antiga do servidor e a perda vira definitiva — foi assim que
     dezessete oportunidades importadas do Linked Helper sumiram. Então a fila
     sobe ANTES, e só depois o app baixa.

     Aqui a memória está vazia: a aba acabou de abrir. Repor a fila não
     atropela nada — é retomar de onde parou.

     Se o envio falhar de novo, a fila continua gravada e a entrada segue: ver
     a carteira que existe é melhor do que ficar preso, e a faixa continua
     dizendo o que falta. */
  function resgatarFilaPendente() {
    const S = global.IADSincronia, N = global.IADNuvem, P = global.IADPendencias;
    if (!S || !S.filaPendente || !P) return Promise.resolve();
    return S.filaPendente().then(function (fila) {
      if (!fila || !fila.estado) return;

      /* Cópia velha de quando o app guardava uma a cada tentativa, houvesse ou
         não o que guardar. Se o servidor já tem tudo, ela não representa
         trabalho perdido nenhum — e anunciá-la seria o aviso errado mais uma
         vez. Some em silêncio, que é o que ela merece. */
      if (N.haMudancas && !N.haMudancas()) return S.limparFila();
      /* Os números saíram da faixa, e a razão é que eles mentiam.

         `resumir` conta a cópia guardada — e a cópia é da CARTEIRA INTEIRA,
         porque é assim que a fila é gravada: um retrato de tudo, antes de
         cada tentativa. A faixa então anunciava "recuperei o que tinha ficado
         para trás (277 empresas, 393 contatos, 282 oportunidades, 326
         tarefas)", e quem lia entendia que 1.278 registros estavam perdidos e
         voltaram. Não estavam: estava guardado o retrato, e o que faltava
         subir podia ser uma tarefa só.

         Número que descreve outra coisa é pior do que número nenhum, porque
         parece preciso. */
      const quando = fila.quando ? new Date(fila.quando) : null;
      const dia = quando ? U.data(fila.quando.slice(0, 10)) : '';

      /* ---------- A CÓPIA NUNCA PODE ENCOLHER A CARTEIRA ----------

         `substituir` troca o estado INTEIRO pelo da cópia. Era a linha mais
         perigosa do arranque e não tinha trava nenhuma: bastava a cópia ter
         sido gravada num instante em que a memória estava vazia — aparelho
         novo, armazenamento limpo, ou o intervalo entre abrir o app e a
         carteira descer do servidor — para que o arranque seguinte apagasse
         a carteira inteira com um retrato do nada.

         O `puxar` já tinha essa trava desde a v206, com estas palavras:
         "gravar o vazio por cima apagaria esse trabalho". A fila de
         emergência não tinha, e ela é justamente a que existe para NÃO
         perder.

         A regra é absoluta: cópia de segurança que contém menos do que o
         aparelho tem não é cópia de segurança. Quando isso acontece, o que
         manda é o aparelho — e o que estava por enviar sobe do mesmo jeito,
         porque é o estado do aparelho que vai no envio. */
      const DE_MOVIMENTO = ['contas', 'contatos', 'oportunidades', 'tarefas'];
      const quantos = function (e) {
        return DE_MOVIMENTO.reduce(function (soma, nome) {
          return soma + (((e && e[nome]) || []).length);
        }, 0);
      };
      const naCopia = quantos(fila.estado);
      const noAparelho = quantos(Store.obter());

      if (naCopia < noAparelho) {
        /* Nada de `substituir`: o aparelho vence. A cópia some, porque uma
           cópia menor do que o original só pode atrapalhar o próximo
           arranque. E o envio acontece assim mesmo — o que não subiu está no
           estado que ficou. */
        return S.limparFila().then(function () {
          return N.empurrar().then(function () { render(); }, function () { render(); });
        });
      }

      S.marcarNaFila(true);
      Store.semSincronizar(function () { Store.substituir(fila.estado); });
      /* A revisão-base recebida da nuvem deve sobreviver junto da edição
         offline. Sem ela, um registro existente vira falsa tentativa de
         criação após reiniciar o navegador e o CAS bloqueia a operação. */
      if (Store.restaurarBasesRemotasPendentes)
        Store.restaurarBasesRemotasPendentes(fila.basesCAS || []);
      return N.empurrar().then(function(r){
        /* O próprio envio da recuperação pode gerar novos ACKs duráveis.
           Reconciliar antes de limpar o backup, não apenas antes do envio. */
        return Promise.resolve(N.retomarFilaCAS?N.retomarFilaCAS():null).then(function(){
          const d=N.diagnosticoPendenciasCAS&&N.diagnosticoPendenciasCAS();
          if(d&&(!d.disponivel||d.quantidade>0))throw Error('Há recibos CAS pendentes; backup preservado.');
          return r;
        });
      }).then(function (r) {
        return S.limparFila().then(function () {
          /* ---------- SÓ FALA SE ALGUMA COISA SUBIU ----------

             A faixa aparecia em TODA entrada, dizendo "subi o que tinha
             ficado da sua última sessão — nada se perdeu", numa carteira que
             estava inteira no servidor. O motivo é que a cópia de emergência
             é gravada no momento do logout, e o arranque seguinte a encontra
             e a empurra. O empurrão não manda linha nenhuma — não há o que
             mandar — e a faixa saía do mesmo jeito.

             Anunciar como evento o que acontece todo dia é a receita de como
             se aprende a não ler um aviso. Era o mesmo defeito da v251, em
             outro lugar: lá a cópia era gravada à toa, aqui ela é anunciada à
             toa.

             `enviados` é o número de linhas que o servidor aceitou. Zero quer
             dizer que não havia nada para trás — então não há o que contar. */
          const subiram = (r && Number(r.enviados)) || 0;

          /* ---------- E O SUCESSO NÃO FALA ----------

             Mesmo com algo tendo subido de verdade, não há faixa.

             A lição que criou esta fila foi sobre FALHA silenciosa — as
             dezessete oportunidades que sumiram sem ninguém ser avisado.
             Sucesso silencioso é outra coisa: a cópia existe justamente para
             o app resolver isto sozinho, e anunciar que resolveu é o app
             aplaudindo a si mesmo numa faixa laranja no alto da tela.

             O que a pessoa perde se nós calarmos aqui: nada. O trabalho está
             no servidor, que é onde ela o queria. O que ela perde se
             falarmos todo dia: a capacidade de levar a sério a próxima faixa
             — e a próxima pode ser a que importa.

             A falha, logo abaixo, continua gritando. É a assimetria certa. */
          if (subiram > 0) console.info('IAD: subi ' + subiram + ' registro(s) da sessão anterior.');
          /* O alarme da tentativa anterior sai daqui. Faixa que sobrevive à
             causa é pior do que faixa nenhuma: ela acusa um problema que já
             foi resolvido, e quem a lê ou corre atrás do que não existe ou
             aprende a não ler. É a mesma doença que esta versão veio tratar,
             um passo adiante. */
          definirAviso('');
          render();
        });
      }, function (e) {
        /* A falha continua sendo faixa de alerta, e com botão: aqui repetir
           resolve alguma coisa. */
        definirAviso('Há trabalho seu que ainda não chegou ao servidor' +
          (dia ? ', da sessão de ' + dia : '') + ': ' +
          ((e && e.message) || 'erro desconhecido') +
          ' — está guardado neste aparelho e o app continua tentando sozinho.',
          { botao: true });
        render();
      });
    }, function () {});
  }

  /* A carteira desce do servidor em segundo plano, e durante alguns segundos
     a memória tem o que estava no aparelho — às vezes nada. Tudo o que só LÊ
     aguenta isso: a tela repinta quando os dados chegam.

     O que não aguenta é o que GRAVA uma conclusão. A análise das pendências
     conta a carteira e guarda o resultado no aparelho, com a data de hoje; se
     ela rodar nesse intervalo, o que fica guardado é um retrato do vazio — e
     ele volta a aparecer a cada entrada até o fim do dia, com a frase "os
     números acima são cálculo e valem do mesmo jeito" embaixo. */
  let baixando = false;

  /* Falha de autenticação definitiva não é falha de internet. Voltar à tela
     de login, sem apagar fila de sincronização ou dados comerciais. */
  function tratarSessaoExpirada(erro) {
    const N = global.IADNuvem;
    const texto = String((erro && erro.message) || '');
    const invalida = (erro && erro.sessaoExpirada) ||
      /Invalid.Refresh.Token|Refresh.Token.Not.Found/i.test(texto);
    if (!invalida || (N && N.sessao && N.sessao())) return false;
    semServidor = '';
    A.encerrarSessao();
    V.definirTelaAcesso('login', null,
      'Sua sessão expirou. Entre novamente com seu e-mail e senha. Sua carteira continua no servidor.');
    render();
    return true;
  }

  function baixarDoServidor() {
    const N = global.IADNuvem;
    if (!N.conectado() || !A.atual()) return Promise.resolve();
    baixando = true;
    definirAviso('');
    /* Render de espera somente quando não há snapshot anterior. */
    if (!Store.obter().oportunidades.length && !Store.obter().contas.length) render();
    const deixarDeObservar = N.observarCarga ? N.observarCarga(function (p) {
      const lbl = document.getElementById('progresso-carteira');
      const barra = document.getElementById('barra-progresso-carteira');
      if (lbl) lbl.textContent = p.concluidas + ' de ' + p.total +
        ' conjuntos de dados carregados. Os indicadores aparecerão quando a carteira estiver completa.';
      if (barra) { barra.max=p.total; barra.value=p.concluidas; }
    }) : function () {};
    espelharEmpresaDoServidor();
    return Promise.resolve().then(function () {
      /* Não baixar enquanto o CAS local não recebeu ACK ou foi conciliado.
         Se houver conflito, preservar toda a fila e mostrar o bloqueio. */
      return N.retomarFilaCAS ? N.retomarFilaCAS() : null;
    }).then(function () { return resgatarFilaPendente(); })
      .then(function(){
        /* Inclusive caminhos alternativos de recuperação podem ter gerado
           recibos. Não baixar antes da confirmação final. */
        const d=N.diagnosticoPendenciasCAS&&N.diagnosticoPendenciasCAS();
        if(d&&(!d.disponivel||d.quantidade>0)&&N.retomarFilaCAS)return N.retomarFilaCAS();
      })
      .then(function () { return N.puxar(); }).then(function () {
      deixarDeObservar();
      semServidor = '';
      render();
      /* Depois de baixar, e não antes: a colheita grava sinal, e sinal gravado
         antes do puxar seria apagado pela coleção que desce do servidor. */
      colherAberturas();
      /* E-mail depende do cadastro para casar: sem contas e contatos na
         memória, toda conversa cairia como "sem dono". */
      pintarEmails();
      baixando = false;
    }, function (e) {
      deixarDeObservar();
      baixando = false;
      if (tratarSessaoExpirada(e)) return;
      semServidor = (e && e.message) || 'não consegui falar com o servidor';
      render();
    });
  }

  /* O perfil fica guardado na sessão para não pedir ao servidor a cada envio —
     mas isso fazia mudança de papel ou de empresa só valer depois de sair e
     entrar. Quem administra move alguém e a pessoa continua vendo a carteira
     antiga até fechar o app: pior do que lento, é enganoso. Relemos ao abrir. */
  function atualizarPerfilDaNuvem() {
    const N = global.IADNuvem;
    if (!N.conectado()) return Promise.resolve();

    /* Bloqueio aplicado com a pessoa já dentro só valeria no próximo login, e
       sessão do Supabase dura muito. Relemos ao abrir, junto com o perfil —
       e depois dele, porque a checagem precisa do papel para saber quem entra
       apesar da empresa bloqueada. */
    const lendo = N.meuPerfil().then(function (perfil) {
      return recusarSeBloqueado(perfil).then(function (motivo) {
        if (!motivo) return perfil;
        return N.sair().catch(function () {}).then(function () {
          A.encerrarSessao();
          V.definirTelaAcesso('login', null, motivo);
          render();
          return null;
        });
      });
    }).then(function (perfil) {
      if (!perfil) return;
      const antes = N.estado().perfil || {};
      N.guardarPerfilNaSessao(perfil);
      const u = N.sessao().user;
      A.espelharDaNuvem(u, perfil);
      if (antes.papel !== perfil.papel || antes.tenant_id !== perfil.tenant_id) render();
    }).catch(function (e) {
      if (tratarSessaoExpirada(e)) return;
      /* Falha de rede é diferente de refresh definitivamente inválido. */
      semServidor = (e && e.message) || 'não consegui falar com o servidor';
      render();
    });

    /* A função do assistente é publicada à mão, num passo separado do login.
       Perguntamos ao servidor se ela existe antes de oferecer a caixa ✨.
       Esta não entra na promessa devolvida: ninguém deve esperar por ela para
       ver a tela — se o assistente estiver no ar, a caixa aparece sozinha. */
    IA.verificar().then(function (mudou) { if (mudou) render(); });

    return lendo;
  }

  /* ---------- chegada pelo link do e-mail ---------- */

  /* O convite e o "esqueci a senha" trazem a pessoa de volta com tudo depois
     do #, no formato de um formulário: access_token, refresh_token, type. O
     roteador do app também usa o #, e não reconhecia nada disso — a pessoa
     clicava no link, chegava com a credencial na mão e via a tela de login,
     que é exatamente o que ela não consegue passar: ela não tem senha ainda. */
  function credencialNoEndereco() {
    const bruto = (location.hash || '').replace(/^#/, '');
    if (bruto.indexOf('access_token=') === -1 && bruto.indexOf('error=') === -1) return null;
    const p = new URLSearchParams(bruto);
    return {
      access_token: p.get('access_token') || '',
      refresh_token: p.get('refresh_token') || '',
      expires_in: p.get('expires_in') || '',
      tipo: p.get('type') || '',
      erro: p.get('error_code') || p.get('error') || '',
      detalhe: (p.get('error_description') || '').replace(/\+/g, ' ')
    };
  }

  /* Fora do endereço assim que lido. Um access_token no histórico do navegador
     vaza pelo botão de voltar, pelos favoritos e por qualquer captura de tela —
     e ele vale como senha até expirar. */
  function limparEndereco() {
    const limpo = location.pathname + location.search;
    if (history.replaceState) history.replaceState(null, '', limpo);
    else location.hash = '';
  }

  function recusaDoLink(c) {
    if (/expired/i.test(c.erro) || /expired/i.test(c.detalhe)) {
      return 'O link deste e-mail já expirou.\n\n' +
        'Peça ao administrador para enviar o convite de novo — o link novo funciona.';
    }
    if (/access_denied|otp/i.test(c.erro)) {
      return 'Este link não vale mais. Ele serve uma vez só, e já foi usado ou substituído.\n\n' +
        'Se você ainda não definiu sua senha, peça um convite novo ao administrador.';
    }
    return 'O servidor recusou este link: ' + (c.detalhe || c.erro || 'motivo não informado') + '.';
  }

  /* Depois de entrar pelo link, escolher a senha é o único passo que falta —
     e é o que transforma um acesso de uma vez só em conta de verdade. Quem
     desiste continua dentro, com a sessão válida, mas fica sem como voltar
     amanhã: por isso a desistência avisa onde terminar depois, em vez de
     empurrar a caixa de novo. */
  function pedirSenhaNova(nome) {
    /* Quem foi convidado pode chegar sem nome: o convite do GoTrue cria a conta
       só com o e-mail. Perguntamos aqui, que é a única tela por onde essa
       pessoa passa antes de virar um usuário como os outros — e ela é a fonte
       certa para o próprio nome. Quem já tem nome não é perguntado de novo. */
    const faltaNome = !nome;
    const campos = [];
    if (faltaNome) campos.push({ id: 'nome', rotulo: 'Seu nome', tipo: 'text' });
    campos.push({ id: 'nova', rotulo: 'Nova senha (não precisa informar a antiga)',
      tipo: 'password', placeholder: 'mínimo 8 caracteres', autocomplete: 'new-password' });
    campos.push({ id: 'confere', rotulo: 'Repita exatamente a nova senha',
      tipo: 'password', autocomplete: 'new-password' });

    U.formulario('Bem-vindo' + (nome ? ', ' + nome : '') + ' — escolha sua senha', campos, {}, function (d) {
      if (d.nova.length < 8) { alert('A senha precisa ter pelo menos 8 caracteres.'); pedirSenhaNova(nome); return; }
      if (d.nova !== d.confere) { alert('As duas senhas não são iguais. Tente de novo.'); pedirSenhaNova(nome); return; }

      /* O nome vai primeiro, e sozinho não impede nada: se ele falhar, a senha
         ainda precisa ser gravada — sem senha a pessoa não volta amanhã, e é
         esse o passo que não pode se perder. */
      const gravarNome = (faltaNome && d.nome)
        ? global.IADNuvem.salvarMeuNome({ nome: d.nome, whatsapp: '' }).catch(function () {})
        : Promise.resolve();

      gravarNome.then(function () {
        return global.IADNuvem.trocarMinhaSenha(d.nova);
      }).then(function () {
        alert('Senha definida. A partir de agora você entra com o seu e-mail e esta senha, ' +
          'em qualquer aparelho.');
        atualizarPerfilDaNuvem();
        render();
      }).catch(function (e) {
        alert('Não consegui gravar a senha: ' + e.message + '\n\nTente de novo.');
        pedirSenhaNova(nome);
      });
    }, null, function () {
      alert('Você está dentro, mas ainda sem senha — e sem ela não dá para voltar amanhã.\n\n' +
        'Defina a sua em ⚙︎ → Minha conta, antes de fechar o app.');
    });
  }

  /* Roda antes de qualquer desenho de tela. Devolve promessa porque o boot
     precisa esperar: desenhar a tela de login e só depois descobrir que a
     pessoa já estava autenticada faria a tela piscar do errado para o certo. */
  function adotarCredencialDoEndereco() {
    const c = credencialNoEndereco();
    if (!c) return Promise.resolve('');
    limparEndereco();

    if (c.erro || !c.access_token) {
      alert(recusaDoLink(c));
      return Promise.resolve('');
    }

    return global.IADNuvem.adotarTokens(c).then(function (u) {
      /* Convite e recuperação chegam pelo mesmo caminho e terminam igual: nos
         dois casos a pessoa está sem senha utilizável. Quem pede a senha é o
         boot, depois de desenhar a tela — pedir agora poria a caixa sobre a
         tela de login, que é justamente a que vai sumir. */
      return (u && u.user_metadata && u.user_metadata.nome) || ' ';
    }).catch(function (e) {
      alert('Entrei no servidor com o seu link, mas não consegui carregar a sua conta: ' +
        e.message + '\n\nTente abrir o link de novo.');
      return '';
    });
  }

  function textoDoConvite(email) {
    const c = (convitesNuvem || []).find(function (x) { return x.email === email; }) || {};
    const t = (empresasNuvem || []).find(function (x) { return x.id === c.tenant_id; });
    const endereco = location.origin + location.pathname;
    return 'Olá,\n\n' +
      'Criei o seu acesso ao IAD CRM' + (t ? ', na ' + t.nome : '') + '.\n\n' +
      'Para entrar, uma vez só:\n\n' +
      '1. Abra ' + endereco + '\n' +
      '2. Clique em "Criar meu acesso"\n' +
      '3. Use este e-mail: ' + email + '\n' +
      '4. Escolha a senha que quiser\n\n' +
      'A empresa já está definida — você não precisa escolher nada. ' +
      'Depois disso é só entrar com o e-mail e a senha.\n\n' +
      'Qualquer dúvida, me chame.';
  }

  const OPCOES_SIM_NAO = [{ valor: 'nao', rotulo: 'Não' }, { valor: 'sim', rotulo: 'Sim' }];

  /* A janela de espera da importação, num lugar só: dois caminhos chegam à
     mesma tela e a diferença entre eles é só de onde a lista veio. */
  function janelaDeEspera(cancelavel = true) {
    const espera = document.createElement('dialog');
    espera.innerHTML = '<div class="corpo"><h2>Buscando na ponte…</h2>' +
      '<p class="small muted" role="status" aria-live="polite">Procurando quem respondeu no LinkedIn.</p></div>' +
      (cancelavel?'<div class="rodape"><button type="button" class="btn ghost" data-cancelar-espera>Cancelar</button></div>':'');
    const cancelar=function(){if(!cancelavel)return;espera._cancelada=true;espera.close();espera.remove();};
    espera.addEventListener('cancel',function(e){e.preventDefault();cancelar();});
    const botao=espera.querySelector('[data-cancelar-espera]');if(botao)botao.addEventListener('click',cancelar);
    document.body.appendChild(espera);
    espera.showModal();
    return espera;
  }

  // Consultar recibos ANTES de pagar IA. Somente IDs comprovados recebem baixa.
  async function prepararEntregasLH(lista,origem,ativo) {
    const I=global.IADIntegracoes,N=global.IADNuvem;
    const lh=lista.filter(l=>l.origem!=='linkleads');
    const ids=Array.from(new Set(idsDosLeads(lh).map(String)));
    const confirmados=new Set();
    let baixaPendente=0;
    if(!ids.length)return {lista,confirmados:0,baixaPendente:0};
    if(!N||!N.reconciliarEntregasLH)throw Error('Controle de recibos indisponível; nenhuma nova análise iniciada.');
    const conferir=()=>{if(!ativo())throw Error('Importação cancelada ou sessão alterada.');};
    conferir();
    for(let i=0;i<ids.length;i+=500){
      const lote=ids.slice(i,i+500);
      const resposta=await N.reconciliarEntregasLH(origem.tenant,lote);
      conferir();
      if(!Array.isArray(resposta)||resposta.some(x=>typeof x!=='string'||!lote.includes(x)))throw Error('Consulta de recibos não confirmada.');
      resposta.forEach(x=>confirmados.add(x));
    }
    if(confirmados.size){
      const prontos=Array.from(confirmados);
      conferir();
      try{
        if(origem.conexao){const baixa=await N.chamarFuncao('lh-conexao',{conexao:origem.conexao,acao:'baixar',ids:prontos});if(baixa?.estado!=='ok'||baixa.confirmados!==prontos.length)throw Error('Baixa não confirmada.');}
        else await (origem.antigo?I.marcarNoBalde(prontos,origem.balde,true):I.marcarProcessados(prontos,true));
      }catch(e){baixaPendente=prontos.length;}
      conferir();
    }
    // Uma entrega nova da mesma pessoa é válida. Não descartá-la por nome/empresa.
    const novos=lista.flatMap(l=>{
      if(l.origem==='linkleads')return [l];
      const antigos=idsDosLeads([l]).map(String);
      const restantes=antigos.filter(id=>!confirmados.has(id));
      if(!antigos.length||restantes.length===antigos.length)return [l];
      if(!restantes.length)return [];
      return [Object.assign({},l,{id:restantes[0],idsIrmaos:restantes.slice(1)})];
    });
    return {lista:novos,confirmados:confirmados.size,baixaPendente};
  }

  /* Da lista em mãos até a tela de revisão. Era o corpo de importarLeads;
     virou função porque o resgate do balde antigo chega no mesmo ponto com
     uma lista vinda de outro lugar, e duplicar isto seria duplicar a
     classificação de segmento, o casamento de contas e a leitura das
     recusas — três coisas que precisam ser iguais nos dois caminhos. */
  async function classificarEEntregar(listaCruaComRepetidos, espera) {
    if(espera._cancelada)return;
    const I=global.IADIntegracoes,tenant=I.empresaAtual(),usuario=(Store.contexto().usuario||{}).id;
    const ativo=()=>!espera._cancelada&&I.empresaAtual()===tenant&&(Store.contexto().usuario||{}).id===usuario;
    const conexoes=new Set(listaCruaComRepetidos.map(l=>l._conexaoLH||null));
    let avisoRecibos='';
    try{
      if(!tenant||!usuario||conexoes.size>1||listaCruaComRepetidos.some(l=>l._tenantLH&&l._tenantLH!==tenant))throw Error('Empresa ou conexão LH divergente.');
      espera.querySelector('h2').textContent='Conferindo importações anteriores…';
      const r=await prepararEntregasLH(listaCruaComRepetidos,{tenant,usuario,antigo:vindosDoBaldeAntigo,balde:baldeDeOrigem,conexao:conexoes.values().next().value||null},ativo);
      if(!ativo())throw Error('Importação cancelada ou sessão alterada.');
      listaCruaComRepetidos=r.lista;
      if(r.confirmados)avisoRecibos=r.confirmados+' entrega(s) já gravada(s) — sem nova análise de IA. '+(r.baixaPendente?'Baixa na ponte ainda não confirmada.':'Baixa confirmada na ponte.');
      if(!listaCruaComRepetidos.length){espera.close();espera.remove();alert(avisoRecibos||'Nenhuma entrega nova para importar.');return;}
    }catch(e){espera.close();espera.remove();if(!espera._cancelada)alert('Importação preservada: '+e.message);return;}
    /* Repetidos saem primeiro. A mesma pessoa chega mais de uma vez quando
       responde de novo ou quando a campanha é lida duas vezes, e cada entrega
       tem id próprio — a tela mostrava a mesma pessoa duas e três vezes, cada
       cópia com segmento e reenquadramento diferentes, porque a IA lia cada
       uma por conta própria. */
    const listaCrua = juntarLeadsRepetidos(listaCruaComRepetidos);
    const escopoImportacao=global.IADIntegracoes.empresaAtual(),usuarioImportacao=(Store.contexto().usuario||{}).id;
    const escopoValido=function(){return !espera._cancelada&&global.IADIntegracoes.empresaAtual()===escopoImportacao&&(Store.contexto().usuario||{}).id===usuarioImportacao;};
    if(!escopoImportacao||!usuarioImportacao||listaCrua.some(function(l){return l._tenantLH&&l._tenantLH!==escopoImportacao;})){espera.close();espera.remove();alert('Sessão ou empresa alterada. Busque novamente.');return;}

    /* LinkLeads: o papel no grupo comprador já vem do app desktop, na
       taxonomia deste playbook. Entra como sugestão; se o vendedor o
       confirmou lá, a classificação da IA abaixo não o substitui. */
    listaCrua.forEach(function (l) { if (l.papelLinkLeads) l.papelSugerido = l.papelLinkLeads; });

    /* Os descartados saem antes de tudo — antes até de a IA ler, que com
       centenas de leads é dinheiro e minutos jogados fora numa lista que a
       pessoa já disse para não mostrar mais. */
    const descartados = listaCrua.filter(function (l) { return Store.foiDescartado(l); });
    const lista = listaCrua.filter(function (l) { return !Store.foiDescartado(l); });

    /* A baixa dos descartados vai junto: se a ponte reentregou alguém que já
       tinha sido descartado, apagar agora evita que ele volte na próxima. */
    if (descartados.length) {
      const lh=descartados.filter(function(l){return l.origem!=='linkleads';});const ll=descartados.filter(function(l){return l.origem==='linkleads';});
      if(ll.length)darBaixa(idsDosLeads(ll),ll);
      if(lh.length)processarLoteLH(lh.map(function(l){return {lead:l,destino:'excluido',motivo:'Descarte anterior'};}),{tenant:escopoImportacao,usuario:usuarioImportacao,antigo:vindosDoBaldeAntigo,balde:baldeDeOrigem,conexao:lh[0]._conexaoLH||null}).catch(function(e){console.warn('Descarte LH preservado:',e.message);});
    }

    if (!lista.length) {
      espera.close(); espera.remove();
      alert(descartados.length
        ? 'As ' + descartados.length + ' resposta(s) que chegaram já tinham sido descartadas antes. ' +
          'Nada novo para importar.'
        : 'Nenhuma resposta nova na ponte.');
      return;
    }
    if (descartados.length) avisoDeDescartados = descartados.length;

    /* RI-08: o interesse explícito precisa aparecer mesmo quando a IA,
       o catálogo de segmentos ou a consulta ao site indisponibilizarem
       a classificação profunda. Uma importação dinâmica local por lote;
       nada de chamadas adicionais a provedores ou escrita automática. */
    const sinaisLocaisProntos = import(
      new URL('src/ri/conversation-intent.mjs',document.baseURI).href
    ).then(function (motor) {
      lista.forEach(function (lead) {
        const falas = (Array.isArray(lead.conversa) && lead.conversa.length)
          ? lead.conversa.filter(function (m) {
              return m && m.nosso === false && typeof m.texto === 'string';
            }).map(function (m) { return m.texto; })
          : (lead.resposta ? [lead.resposta] : []);
        const encontrados = [], chaves = {};
        falas.slice(-8).forEach(function (fala) {
          motor.detectCommercialIntents(fala,{max:6}).forEach(function (sinal) {
            if(chaves[sinal.type])return;
            chaves[sinal.type]=true;
            encontrados.push({type:sinal.type,evidence:sinal.evidence});
          });
        });
        lead.sinaisLocais=encontrados.slice(0,4);
      });
    }).catch(function () {
      /* Resiliência: sem módulo local, continua o importador já homologado. */
      lista.forEach(function (lead) { lead.sinaisLocais=[]; });
    });

    /* Várias SDRs mandam prospects de segmentos diferentes. Classificar
       empresa por empresa à mão é o que faz ninguém classificar — e sem
       segmento o painel por segmento não diz nada. Uma chamada só para o
       lote inteiro, e o vendedor corrige o que quiser na tela seguinte. */
    const comEmpresa = lista.filter(function (l) { return l.empresa; });
    if (!comEmpresa.length) {
      return sinaisLocaisProntos.then(function () {
        espera.close(); espera.remove();
        if(!escopoValido()){alert('Sessão ou empresa alterada. Busque novamente.');return;}
        marcarContasCandidatas(lista);
        return App.revisarImportacao(lista, [avisoRecibos,'Nenhum lead veio com empresa identificada — não há o que classificar.'].filter(Boolean).join(' '));
      });
    }
    espera.querySelector('h2').textContent = 'Classificando os segmentos…';
      espera.querySelector('p').textContent =
        comEmpresa.length === 1 ? '1 empresa' : comEmpresa.length + ' empresas';

      espera.querySelector('h2').textContent = 'Lendo as empresas e as conversas…';
      IA.classificarSegmentos(comEmpresa.map(function (l) {
        const candidato=contaCandidata(l);const conta=candidato&&candidato.conta;
        const cadastro=conhecimentoContaLH(l,candidato,escopoImportacao);
        const contato=conta&&contatoJaExistente(conta.id,l);
        const ops=conta?Store.dados().oportunidades.filter(function(o){return o.contaId===conta.id&&!o.desfecho;}):[];
        const unico=ops.length===1?ops[0]:null;
        const anteriores=unico&&contato?(unico.eventos||[]).filter(function(e){return e.contatoId===contato.id&&Array.isArray(e.lhMensagens);}).flatMap(function(e){return e.lhMensagens;}):[];
        return {
          contextoCRM:[unico?('Etapa existente: '+unico.etapa+'; negociação: '+unico.titulo):'',cadastro&&cadastro.segmento?'Segmento cadastrado no CRM: '+cadastro.segmento:'',cadastro&&cadastro.descricao?'Descrição cadastral interna reutilizada; confirmar se houver divergência com dados recebidos.':''].filter(Boolean).join(' | '),
          nome: l.empresa, dominio: l.empresaDominio, site: l.empresaSite,
          setor: l.empresaSetor, cidade: l.empresaCidade,
          descricao: cadastro&&cadastro.descricao||l.empresaDescricao, oQueFazLa: l.oQueFazLa,
          contato: l.nome, cargo: l.cargo, headline: l.headline,origem:l.origem||'lh',historicoBruto:l.historicoBruto||[],
          conversa: Array.isArray(l.conversa)&&l.conversa.length ? (global.IADLHBriefing?global.IADLHBriefing.mergeMessages(anteriores,l.conversa):l.conversa) :
            (l.resposta ? [{de:l.nome||'Prospect',texto:l.resposta,
              quando:l.respostaEm||'',nosso:false}] : [])
        };
      }), function (aviso) {
        const linha = espera.querySelector('p');
        if (linha) linha.textContent = aviso;
      },escopoValido).then(function (r) {
        if(espera._cancelada)return;
        comEmpresa.forEach(function (l, i) {
          const achado = r.mapa[i];
          if (!achado) return;
          if (achado.segmento) l.segmentoSugerido = achado.segmento;
          l.confiancaSegmento = achado.confianca || '';
          l.porqueSegmento = achado.porque || '';
          l.maisProximoSegmento = achado.maisProximo || '';
          if (achado.papel && !l.papelConfirmado) l.papelSugerido = achado.papel;
          /* A conta que a IA reconheceu como sendo a mesma empresa. Vem
             como id, já conferido contra a carteira do lado do servidor. */
          l.contaSugerida = achado.contaExistente || '';
          l.porqueConta = achado.porqueConta || '';
          /* A leitura da IA sobre a resposta. A regra do app continua
             valendo sozinha e é ela que roda quando o assistente falha —
             esta aqui pega o que a regra não pega: a recusa educada, a que
             vem enrolada em elogio, a que não usa nenhuma palavra-chave. */
          l.respostaDaIA = achado.resposta || '';
          l.sinaisDaIA = Array.isArray(achado.sinais) ? achado.sinais.slice(0,3) : [];
          l.porqueRecusa = achado.porqueRecusa || '';
          /* O insight da campanha é o mesmo texto para o lote inteiro; o da
             IA é sobre esta conversa. Quando existem os dois, vale o desta
             conversa — foi para isso que a conversa foi lida. */
          if (achado.insight) l.insight = achado.insight;
          /* A próxima mensagem, pronta. Fica no lead e vai para a tela: é lá
             que o vendedor decide a quem responder, e é lá que a página em
             branco cobra os vinte dias. */
          l.pergunta = achado.pergunta || '';
          l.briefingIA=achado.briefing || null;
          l.limiteAnaliseLH=achado.limiteAnaliseLH||'';
          l.analiseTrechosLH=achado.analiseTrechosLH||[];
        });
        return sinaisLocaisProntos.then(function () {
          espera.close(); espera.remove();
          if(!escopoValido()){alert('Sessão ou empresa alterada. Busque novamente.');return;}
          marcarContasCandidatas(lista);
          App.revisarImportacao(lista, [avisoRecibos,r.motivo].filter(Boolean).join(' '));
        });
    }).catch(function (e) {
      espera.close(); espera.remove();
      if(!espera._cancelada)alert(e.message);
    });
  }

  /* Expostos só para os testes que dirigem o app de verdade. Reimplementar
     estas regras no teste seria testar a cópia, não o app. */
  const paraTestes = {
    __juntarLeadsRepetidos: function (lista) { return juntarLeadsRepetidos(lista); },
    __idsDosLeads: function (lista) { return idsDosLeads(lista); },
    __processarLoteLH: function(escolhas,origem){return processarLoteLH(escolhas,origem);},
    __prepararEntregasLH: prepararEntregasLH,
    __janelaDeEsperaLH: janelaDeEspera,
    __contaCandidata: function (lead) { return contaCandidata(lead); },
    __contaJaExistente: function (lead) { return contaJaExistente(lead); },
    __oportunidadeJaExistente: function (contaId, lead) { return oportunidadeJaExistente(contaId, lead); },
    __mesmoNomeDeEmpresa: function (a, b) { return mesmoNomeDeEmpresa(a, b); },
    /* O caminho que transforma um lead em conta, contato e negociação. Exposto
       porque é onde o nome da empresa é decidido, e foi lá que o nome da
       pessoa acabou virando razão social. */
    __importarUmLead: function (lead, segmento, marcado) { return importarUmLead(lead, segmento, marcado); },
    /* O que a nota rápida consegue ler do próprio texto. Exposto porque é
       a única parte da tela com regra de verdade, e regra que decide em qual
       negócio uma tarefa vai cair precisa de teste. */
    __palpiteDaNota: function (texto) { return palpiteDaNota(texto); },
    /* Exposto porque o caminho da FALHA ao anexar e' o que vinha sendo
       engolido, e caminho de erro sem teste volta a ser engolido. */
    __anexarAoRegistro: function (docs, alvo, aoTerminar) { return anexarAoRegistro(docs, alvo, aoTerminar); },
    /* A varredura do texto e' pura: entra texto, sai e-mail e telefone. E'
       justamente o tipo de coisa que falha calada — um DDD a menos na lista e
       o celular do cliente some sem ninguem notar. */
    __dadosNoTexto: function (texto) { return dadosNoTexto(texto); },
    /* A ociosidade é de relógio, e relógio de verdade levaria vinte minutos
       por teste. Estes três deixam o teste adiantar o relógio sem mexer no
       limite de produção. */
    __minutosAteSair: function () { return MINUTOS_ATE_SAIR; },
    __envelhecerOcio: function (ms) { ultimaAcao = Date.now() - ms; },
    __vigiarOcio: function () { return vigiarOcio(); },
    /* O repinte de fundo. Exposto porque o caso que importa é o que ele
       DEIXA de fazer — escrever a tela de boas-vindas por cima da tela de
       entrada depois de sair por ociosidade —, e comportamento ausente só se
       prova chamando o que o produzia. */
    __repintarConteudo: function (hash, desenhar) { return repintarConteudo(hash, desenhar); },
    __tempoParado: function () { return tempoParado(); },
    __porQueNaoEntra: function (contaId, p) { return porQueNaoEntra(contaId, p); },
    __criarContatosPropostos: function (contaId, ps, rec) { return criarContatosPropostos(contaId, ps, rec); },
    /* O vigia do aviso de gravação. Exposto porque o caso que importa é o que
       NÃO acontece — a caixa que deixou de abrir na tela de login —, e um
       comportamento ausente só se prova chamando o que o produziria. */
    __vigiarGravacao: function (sinc) { return vigiarGravacao(sinc); },
    /* O resgate da fila de emergência. Exposto porque o que ele faz é apagar
       e substituir a carteira inteira: é a linha mais perigosa do arranque, e
       o caso que importa — a cópia menor que NÃO pode vencer — só se prova
       chamando o resgate com uma cópia menor na mão. */
    __resgatarFila: function () { return resgatarFilaPendente(); },
    __ligarAcharPessoas: function (dlg, op) { return ligarAcharPessoas(dlg, op); },
    __telefoneValido: function (bruto) { return telefoneValido(bruto); },
    __donoDoEmail: function (email, contatos) { return donoDoEmail(email, contatos); },
    __campoLivre: function (contato, valor, ehEmail) { return campoLivre(contato, valor, ehEmail); },
    __propostasDoTexto: function (texto, contaId, contatoId) { return propostasDoTexto(texto, contaId, contatoId); },
    __aplicarPropostas: function (escolhidas) { return aplicarPropostas(escolhidas); },
    /* Repintar sob comando. O teste que semeia a carteira direto no Store
       precisa de uma forma de pedir a tela de novo sem passar por um clique —
       e passar por um clique significaria testar o clique, não a tela. */
    __render: function () { return render(); },
    /* A varredura diária. Exposta porque ela é um relógio e uma chamada de
       rede: o teste precisa poder dizer "faz de conta que hoje já foi
       varrido" sem esperar o dia virar nem gastar chamada. */
    __varrerOrientacoesDoDia: function () { return varrerOrientacoesDoDia(); },
    __esquecerVarredura: function () { diaVarrido = ''; }
  };

  /* PERF-34A: proteger a analise contra reentrancia e troca de identidade. */
  let analisePendenciasEmCurso = false;
  let analisePendenciasToken = 0;
  function escopoDaAnalise() {
    const usuario = A.atual();
    if (!usuario) return null;
    const ctx = Store.contexto ? Store.contexto() : {};
    const filtros = ctx.filtros || {};
    return JSON.stringify([usuario.id, usuario.papel, ctx.tenantId || '',
      filtros.tenant || '', filtros.usuario || '']);
  }

  const App = {
    ir: function (hash) {
      if (typeof hash === 'string' && hash.indexOf('#/op/') === 0 &&
          location.hash !== hash && global.IADPerformance) {
        global.IADPerformance.iniciarAbertura();
      }
      /* Apenas rotas literais permitidas serão medidas, nunca URLs nem IDs. */
      if (hash !== location.hash && global.IADPerformance?.iniciarNavegacao)
        global.IADPerformance.iniciarNavegacao(hash);
      location.hash = hash;
    },
    abrir: function (id) {
      const destino = '#/op/' + id;
      if (location.hash !== destino && global.IADPerformance) {
        global.IADPerformance.iniciarAbertura();
      }
      location.hash = destino;
    },
    filtrar: function (grupo) { V.definirFiltro(grupo); render(); },
    filtrarHistorico: function (tipo) { V.definirFiltroHistorico(tipo); render(); },
    filtrarHoje: function (chave) { V.definirFiltroHoje(chave); render(); },
    porPaginaHoje: function (n) { V.definirPorPaginaHoje(n); render(); },

    /* RI-46: concluir a triagem não significa excluir nem avançar a etapa.
       O evento de sistema usa o JSONB existente da oportunidade, que segue
       o CAS normal; não há coluna ou fila paralela para se perder entre PCs. */
    marcarPistaComercial: function (tenantId, contaId, oportunidadeId, tratar) {
      if(location.hash!=='#/inteligencia'||!A.ehGestor()||
        typeof tenantId!=='string'||typeof contaId!=='string'||
        typeof oportunidadeId!=='string'||typeof tratar!=='boolean')
        return false;
      const usuario=A.atual();
      if(!usuario)return false;
      const visiveis=Store.dados(),op=(visiveis.oportunidades||[]).find(function(o){
        return o&&o.id===oportunidadeId&&o.tenantId===tenantId&&o.contaId===contaId;
      });
      const conta=(visiveis.contas||[]).find(function(c){
        return c&&c.id===contaId&&c.tenantId===tenantId;
      });
      if(!op||!conta) {
        alert('Oportunidade não encontrada ou fora do seu escopo. Nada foi alterado.');
        return false;
      }
      let aplicado=false;
      for(const evento of Array.isArray(op.eventos)?op.eventos:[]){
        if(!evento||evento.tipo!=='sistema')continue;
        if(evento.codigo==='iad_ri_pista_trabalhada'){aplicado=true;break;}
        if(evento.codigo==='iad_ri_pista_reaberta'){aplicado=false;break;}
      }
      if(aplicado===tratar)return false;
      const texto=tratar
        ? 'Marcar esta pista como trabalhada?\\n\\nEla sairá da lista ativa da Inteligência Comercial, mas a oportunidade continuará no Pipeline (etapa: '+(op.etapa||'não informada')+'). O histórico será preservado.'
        : 'Reabrir esta pista na lista ativa da Inteligência Comercial? A oportunidade e sua etapa atual não serão alteradas.';
      if(!window.confirm(texto))return false;
      const evento={
        id:Store.uid('evt'),tipo:'sistema',data:Store.hoje(),
        codigo:tratar?'iad_ri_pista_trabalhada':'iad_ri_pista_reaberta',
        titulo:tratar?'Pista da Inteligência Comercial trabalhada; permanece no Pipeline':
          'Pista da Inteligência Comercial reaberta para análise',
        registradoEm:new Date().toISOString(),
        registradoPor:usuario.id,etapaDestino:op.etapa||''
      };
      Store.atualizarOportunidade(op.id,{eventos:[evento,...(Array.isArray(op.eventos)?op.eventos:[])]});
      render();
      return true;
    },

    /* ---------------- Análise das pendências e ações ----------------
       Duas etapas, nesta ordem, e a ordem é o desenho: primeiro relê os
       urgentes um a um (é onde o texto do cliente está), e só então conta o
       panorama e pede a leitura da carteira. Ao contrário, a leitura da
       carteira seria escrita antes das leituras que ela deveria resumir. */
    /* Panorama de TODA a carteira primeiro; apenas UMA leitura de IA opcional.
       A leitura individual de todos os urgentes fica no botão de modo completo. */
    analisarPendencias: function () {
      if (analisePendenciasEmCurso || baixando) {
        if (baixando) alert('Conclua a carga da carteira antes de analisar os números definitivos.');
        return;
      }
      const O = global.IADOrientacao;
      if (!O) return;
      const est = Store.dados();
      const fila = global.IADPerf02 ? global.IADPerf02.filaDados(est)
        : E.fila(est.oportunidades, est.tarefas);
      if (!fila.itens.length) {
        V.definirAnalise({ erro: 'Não há negócios na fila para analisar.', em: new Date().toISOString() });
        render();
        return;
      }
      const escopo = escopoDaAnalise();
      if (!escopo) return;
      const pan = O.panorama(fila.itens, fila.triagem);
      const IA = global.IADIA;
      const comIA = !!(IA && IA.disponivel && IA.disponivel() && IA.leituraDaCarteira);
      const em = new Date().toISOString();
      const token = ++analisePendenciasToken;
      analisePendenciasEmCurso = comIA;
      /* Os números e a priorizacao aparecem ANTES da requisicao de IA. */
      V.definirAnalise({ panorama: pan, ia: null, lidos: 0, em: em,
        modo: 'executiva', pendenteIA: comIA });
      render();
      if (!comIA) return;
      Promise.resolve().then(function () {
        return IA.leituraDaCarteira(pan, fila.itens);
      }).then(function (resposta) {
        if (token !== analisePendenciasToken || escopoDaAnalise() !== escopo) return;
        V.definirAnalise({ panorama: pan, ia: resposta, lidos: 0,
          em: em, modo: 'executiva', pendenteIA: false });
        render();
      }, function () {
        if (token !== analisePendenciasToken || escopoDaAnalise() !== escopo) return;
        V.definirAnalise({ panorama: pan, ia: null, lidos: 0,
          em: em, modo: 'executiva', pendenteIA: false });
        render();
      }).then(function () {
        if (token === analisePendenciasToken) analisePendenciasEmCurso = false;
      });
    },

    /* O modo completo preserva a leitura individual de cada urgente.
       É explícito e jamais deve ser confundido com o panorama executivo. */
    analisarPendenciasCompleta: function () {
      if (analisePendenciasEmCurso) return;
      const IA = global.IADIA;
      const O = global.IADOrientacao;
      if (!O) return;

      /* Enquanto a carteira está descendo, analisar é contar o que ainda não
         chegou — e o resultado fica guardado o dia inteiro. Esperar cinco
         segundos é mais barato do que conviver com um retrato do vazio. */
      if (baixando) {
        alert('A carteira ainda está descendo do servidor.\n\n' +
          'Espere ela terminar de aparecer e clique de novo — analisar agora ' +
          'contaria só o que já chegou.');
        return;
      }

      const est = Store.dados();
      const foco = global.IADPerf02 ? global.IADPerf02.filaDados(est) : E.fila(est.oportunidades, est.tarefas);
      const urgentes = foco.itens.filter(function (i) { return i.urgencia >= 3; });

      if (!foco.itens.length) {
        V.definirAnalise({ erro: 'Não há negócios na fila para analisar.', em: new Date().toISOString() });
        render();
        return;
      }

      /* O assistente desligado não impede a análise: o panorama é cálculo. O
         que falta é o parágrafo, e a tela já diz isso. */
      const temIA = !!(IA && IA.disponivel && IA.disponivel());
      if (temIA && IA.varrendoAgora && IA.varrendoAgora()) {
        alert('Há outra varredura de IA em andamento. Conclua-a antes de iniciar a análise profunda.');
        return;
      }

      /* Cada negócio relido é uma chamada paga. Acima de vinte e cinco a
         pessoa confirma — não para atrapalhar, mas porque um clique sem
         querer numa carteira grande custa dinheiro de verdade. */
      if (temIA && urgentes.length > 25) {
        const vai = confirm('Vou reler ' + urgentes.length + ' negócios urgentes com o assistente, ' +
          'um por vez, e depois analisar a carteira inteira.\n\n' +
          'A duração depende das respostas da IA, além de 1,2 segundo de pausa por leitura; pode levar vários minutos e consumir muitas chamadas.\n\n' +
          'Pode continuar trabalhando enquanto roda. Continuar?');
        if (!vai) return;
      }

      analisePendenciasEmCurso = true;
      const escopo = escopoDaAnalise();
      const token = ++analisePendenciasToken;
      let processadas = 0;
      V.definirProgressoDaAnalise({ feitos: 0, total: urgentes.length,
        fase: temIA ? 'Relendo os negócios urgentes…' : 'Contando o panorama…' });
      render();

      const panoramaEleitura = function (lidos) {
        if (token !== analisePendenciasToken || escopoDaAnalise() !== escopo) return;
        V.definirProgressoDaAnalise({ feitos: processadas, total: urgentes.length,
          fase: 'Lendo a carteira inteira…' });
        if (global.IADPerfHoje) {
          global.IADPerfHoje.atualizarProgresso(processadas, urgentes.length,
            'Lendo a carteira inteira…');
        }

        /* Recalcula a fila: as leituras acabaram de mudar os registros. */
        const agora = Store.dados();
        const fila = global.IADPerf02 ? global.IADPerf02.filaDados(agora) : E.fila(agora.oportunidades, agora.tarefas);
        const pan = O.panorama(fila.itens, fila.triagem);

        const terminar = function (ia) {
          if (token !== analisePendenciasToken || escopoDaAnalise() !== escopo) return;
          analisePendenciasEmCurso = false;
          V.definirAnalise({ panorama: pan, ia: ia, lidos: lidos,
            solicitadas: urgentes.length, processadas: processadas, modo: 'completa',
            em: new Date().toISOString() });
          render();
          window.scrollTo(0, 0);
        };
        if (!temIA || !IA.leituraDaCarteira) return terminar(null);
        /* A varredura termina e começa a leitura da carteira — que leva outros
           tantos segundos. A faixa de progresso ficava parada em "X de X"
           durante essa última espera, e parado é indistinguível de travado.
           Esta linha é o único lugar que sabe que o passo mudou. */
        V.definirProgressoDaAnalise({ feitos: processadas, total: urgentes.length,
          fase: 'Lendo a carteira inteira…' });
        if (global.IADPerfHoje) {
          global.IADPerfHoje.atualizarProgresso(processadas, urgentes.length,
            'Lendo a carteira inteira…');
        }
        IA.leituraDaCarteira(pan, fila.itens).then(terminar, function () { terminar(null); });
      };

      if (!temIA) { panoramaEleitura(0); return; }

      IA.varrerOrientacoes(urgentes, function (feitos, total, item) {
        if (token !== analisePendenciasToken || escopoDaAnalise() !== escopo) return;
        processadas = feitos;
        V.definirProgressoDaAnalise({ feitos: feitos, total: total,
          fase: 'Relendo os negócios urgentes…' });
        if (global.IADPerfHoje) {
          global.IADPerfHoje.atualizarOrientacao(item);
          global.IADPerfHoje.atualizarProgresso(feitos, total,
            'Relendo os negócios urgentes…');
        }
      }, { forcar: true, teto: urgentes.length }).then(panoramaEleitura, function (e) {
        if (token !== analisePendenciasToken || escopoDaAnalise() !== escopo) return;
        analisePendenciasEmCurso = false;
        V.definirAnalise({ erro: (e && e.message) || 'erro desconhecido', em: new Date().toISOString() });
        render();
      });
    },

    fecharAnalise: function () {
      /* Fechar revoga a resposta atrasada da interface (nao o transporte HTTP). */
      analisePendenciasToken++;
      analisePendenciasEmCurso = false;
      V.esquecerAnalise();
      render();
    },
    /* Conferir o banco. Só pergunta — não cria, não apaga, não lê registro. */
    conferirOBanco: function () {
      const C = global.IADConferencia;
      if (!C) return;
      V.marcarConferindo();
      render();
      C.conferir().then(function (r) {
        V.definirConferencia(r);
        render();
      }, function (e) {
        V.definirConferencia({ erro: (e && e.message) || 'erro desconhecido' });
        render();
      });
    },
    paginaHoje: function (n) { V.definirPaginaHoje(n); window.scrollTo(0, 0); render(); },
    modoPipeline: function (modo) { V.definirModoPipeline(modo); render(); },
    pipelineMais: function () { V.maisPipeline(); render(); },
    pipelineMaisKanban: function (etapa) { V.maisKanban(etapa); render(); },
    revisaoMais: function () { V.maisRevisao(); render(); },
    abaCadastro: function (aba) { const destino={usuarios:'pessoas',finders:'finders',gestaoConexoes:'integracoes'}[aba]; if(destino){V.definirAbaConfig(destino);if(location.hash==='#/dados')render();else location.hash='#/dados';return;}if(aba==='gestaoCarteiras'){V.definirAbaGestao('carteiras');if(location.hash==='#/gestao-comercial')render();else location.hash='#/gestao-comercial';return;} V.definirAbaCadastro(aba); render(); window.scrollTo(0, 0); },
    novoFinder: function(){editarFinder(null);},
    /* Trocar de aba é trocar de lista: aí sim começa do topo. */
    abaNutricao: function (aba) { V.definirAbaNutricao(aba); render(); window.scrollTo(0, 0); },
    abaConfig: function (aba) { V.definirAbaConfig(aba); render(); window.scrollTo(0, 0); },
    abaGestao: function (aba) { V.definirAbaGestao(aba); render(); window.scrollTo(0, 0); },
    abrirRecebimentosLH: function(){V.definirAbaGestao('lh');if(location.hash==='#/gestao-comercial')render();else location.hash='#/gestao-comercial';},

    /* PERF-24: controles explícitos da aba Configuração > Desempenho.
       Não coletar métricas por padrão; não enviar nada para a nuvem.
       Apenas download local de métricas técnicas da allowlist. */
    perf24Iniciar: function () {
      const p = global.IADPerformance;
      if (!p) return;
      p.iniciar();
      render();
    },
    perf24Parar: function () {
      const p = global.IADPerformance;
      if (!p) return;
      p.parar();
      render();
    },
    perf24Atualizar: function () { render(); },
    perf24Limpar: function () {
      const p = global.IADPerformance;
      if (!p) return;
      p.limpar();
      render();
    },
    perf24Baixar: function () {
      const p = global.IADPerformance;
      if (!p || !p.exportarDiagnosticoJSON) return;
      baixar(p.exportarDiagnosticoJSON(), 'iad-crm-diagnostico-performance.json',
        'application/json;charset=utf-8');
    },

    /* ---------------- a lista que sai para uma campanha ----------------

       Gerar é uma ação deliberada, com botão próprio, e não um efeito de mexer
       no filtro. Numa carteira de centenas de contatos, recalcular a cada
       mudança de select faria o número dançar na frente de quem está
       decidindo o recorte — e o número é justamente o que ele está olhando
       para decidir. */
    lhFiltro: function (campo, valor) { V.definirFiltroLH(campo, valor); render(); },

    lhGerar: function () {
      V.gerarListaLH();
      render();
      const r = V.listaDeCampanha();
      if (r && !r.servem.length && !r.faltam.length) {
        alert('Nenhuma pessoa com esses filtros.\n\nAfrouxe um deles — em geral é a cidade, ' +
          'que só bate quando está escrita igualzinha no cadastro da empresa.');
      }
    },

    /* O nome do arquivo carrega o recorte. Baixar três listas numa manhã e
       ficar com "lista.csv", "lista (1).csv" e "lista (2).csv" na pasta de
       downloads é perder as três: na hora de subir, ninguém sabe qual é qual. */
    lhBaixarCsv: function () {
      const r = V.listaDeCampanha();
      if (!r || !r.servem.length) { alert('Gere a lista primeiro.'); return; }
      baixar(global.IADIntegracoes.csvDaCampanha(r.servem), nomeDaListaLH('csv'), 'text/csv;charset=utf-8');
    },

    lhBaixarTxt: function () {
      const r = V.listaDeCampanha();
      if (!r || !r.servem.length) { alert('Gere a lista primeiro.'); return; }
      baixar(global.IADIntegracoes.txtDaCampanha(r.servem), nomeDaListaLH('txt'), 'text/plain;charset=utf-8');
    },

    /* Abrir a aba de Sinais busca as aberturas.

       Antes a colheita só rodava no boot, e isso produziu o sintoma que o
       Alexandre relatou: ele emitiu o link, a pessoa clicou, ele foi olhar a
       aba — e nada. A abertura estava na ponte o tempo todo; ninguém tinha ido
       buscar. Recarregar a página resolvia, o que é a pior instrução que um
       app pode dar.

       Aqui a busca acontece onde a pergunta é feita. É de graça quando não há
       nada, e a tela se repinta sozinha quando há. */
    /* PERF-10 P8: carrega o corpo apenas quando o usuário expande
       a seção. Preserva a geração integral das evidências e os botões. */
    carregarDetalheCockpit: function (elemento) {
      if (!elemento || !elemento.isConnected || !elemento.open) return;
      const alvo = elemento.querySelector('[data-cockpit-pendente="1"]');
      if (!alvo) return;
      const opId = elemento.getAttribute('data-cockpit-op') || '';
      const secao = elemento.getAttribute('data-cockpit-secao') || '';
      if (!opId || location.hash !== '#/op/' + opId) return;
      const p = global.IADPerformance;
      const construir = function () { return V.conteudoDetalheCockpit(opId, secao); };
      const html = p ? p.medir('perf10.cockpit.detalhe.' + secao, construir) : construir();
      if (html === null) {
        alvo.textContent = 'Não foi possível carregar este detalhe.';
        return;
      }
      const aplicar = function () {
        alvo.innerHTML = html;
        alvo.removeAttribute('data-cockpit-pendente');
      };
      if (p) p.medir('perf10.cockpit.detalhe.dom.' + secao, aplicar);
      else aplicar();
    },

    abaCockpit: function (aba) {
      const medidorAbas = global.IADPerformance;
      const inicioAba = medidorAbas && medidorAbas.ativo() && global.performance
        ? global.performance.now() : null;
      V.definirAbaCockpit(aba);
      const hash = location.hash || '';
      const id = hash.indexOf('#/op/') === 0 ? hash.slice(5) : '';
      const atual = document.querySelector('.abas-cockpit');
      const corpo = document.querySelector('.corpo-aba');
      if (id && atual && corpo && A.atual()) {
        const perf = global.IADPerformance;
        const atualizar = function () {
          const partes = perf
            ? perf.medir('perf10.aba.gerar-html', function () { return V.painelDaAbaCockpit(id); })
            : V.painelDaAbaCockpit(id);
          if (!partes) { render(); return; }
          const pintar = function () {
            atual.outerHTML = partes.abas;
            corpo.innerHTML = partes.corpo;
          };
          if (perf) perf.medir('perf10.aba.atualizar-dom', pintar);
          else pintar();
        };
        if (perf) perf.medir('perf03b.trocar-aba', atualizar);
        else atualizar();
        if (aba === 'arquivos') {
          /* PERF-12D: renderizar a aba antes de iniciar leitura do IndexedDB.
             Descartar a tarefa se usuario navegar a outro card/aba. */
          const listaAtiva = document.getElementById('lista-arquivos');
          const iniciar = function () {
            if (!listaAtiva || document.getElementById('lista-arquivos') !== listaAtiva ||
                location.hash !== '#/op/' + id) return;
            pintarArquivos(id);
          };
          if (typeof requestAnimationFrame === 'function') requestAnimationFrame(iniciar);
          else setTimeout(iniciar, 0);
        }
        if (aba === 'propostas') pintarSoltaQuadro();
      } else render();
      if (aba === 'sinais') colherAberturas();
      if (aba === 'email') buscarNoServidorDeEmail(false);
      if (inicioAba !== null) {
        medidorAbas.medirDoisFrames('perf10.aba.dois-frames.' + aba, inicioAba);
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(function () {
            medidorAbas.registrar('perf10.aba.proximo-frame', global.performance.now() - inicioAba);
          });
        }
      }
    },

    /* A Configuração virou abas, e o diagnóstico foi para a última delas.
       Mandar para `#/dados` e deixar na aba de sincronizar seria mandar a
       pessoa procurar — justo quem já está perdido, porque é dali que este
       botão é clicado. */
    verDiagnostico: function () {
      V.definirAbaConfig('app');
      App.ir('#/dados');
      render();
      window.scrollTo(0, 0);
    },

    /* Buscar re-renderiza a tela; devolvemos o foco e o cursor ao campo. */
    buscarCadastro: function (texto) {
      V.definirBuscaCadastro(texto);
      render();
      const campo = document.getElementById('busca-cadastro');
      if (campo) { campo.focus(); campo.setSelectionRange(campo.value.length, campo.value.length); }
    },

    /* O segmento carrega o mapa do mercado; o tipo de tarefa é só um nome.
       Os três campos existem para responder o que o vendedor se pergunta ao
       abrir um prospect novo: isto é desse segmento? o que vendo? com quem
       falo? Cada empresa tem os seus — a tabela é por empresa desde sempre. */
    camposDoCatalogo: function (nome) {
      const campos = [{ id: 'nome', rotulo: 'Nome' }];
      if (nome === 'fontes') {
        return campos.concat([
          { id: 'categoria', rotulo: 'Categoria', tipo: 'select',
            opcoes: P.CATEGORIAS_FONTE.map(function (c) {
              return { valor: c.id, rotulo: c.rotulo + (c.nota ? ' — ' + c.nota : '') };
            }),
            dica: 'Separa o que veio até nós do que fomos buscar. É essa divisão que diz se a carteira depende de sorte ou de trabalho.' }
        ]);
      }
      if (nome !== 'segmentos') return campos;
      return campos.concat([
        { id: 'subsegmentos', rotulo: 'Subsegmentos', tipo: 'textarea',
          placeholder: 'Frigoríficos; abatedouros; laticínios; massas' },
        { id: 'oportunidades', rotulo: 'Oportunidades', tipo: 'textarea',
          placeholder: 'Água de processo; CIP; ETA; ETE; reúso' },
        { id: 'personas', rotulo: 'Principais personas', tipo: 'textarea',
          placeholder: 'Gerente de Utilidades; Gerente de Qualidade' }
      ]);
    },

    novoItemCatalogo: function (nome) {
      const titulo = { segmentos: 'Novo segmento', fontes: 'Nova fonte' }[nome] || 'Novo tipo de tarefa';
      U.formulario(titulo, App.camposDoCatalogo(nome), {}, function (d) {
        if (!d.nome) return;
        Store.criarNoCatalogo(nome, {
          nome: d.nome,
          categoria: d.categoria || 'outra',
          subsegmentos: d.subsegmentos || '',
          oportunidades: d.oportunidades || '',
          personas: d.personas || ''
        });
        render();
      });
    },

    editarItemCatalogo: function (nome, id) {
      const item = Store.catalogo(nome).find(function (i) { return i.id === id; });
      if (!item) return;
      const campos = App.camposDoCatalogo(nome).concat([
        { id: 'ativo', rotulo: 'Situação', tipo: 'select', opcoes: [{ valor: 'sim', rotulo: 'Ativo' }, { valor: 'nao', rotulo: 'Inativo' }] }
      ]);
      U.formulario('Editar', campos, {
        nome: item.nome,
        categoria: item.categoria || 'outra',
        subsegmentos: item.subsegmentos || '',
        oportunidades: item.oportunidades || '',
        personas: item.personas || '',
        ativo: item.ativo === false ? 'nao' : 'sim'
      }, function (d) {
        const mudancas = { nome: d.nome, ativo: d.ativo === 'sim' };
        if (nome === 'fontes') mudancas.categoria = d.categoria || 'outra';
        if (nome === 'segmentos') {
          mudancas.subsegmentos = d.subsegmentos || '';
          mudancas.oportunidades = d.oportunidades || '';
          mudancas.personas = d.personas || '';
        }
        Store.atualizarNoCatalogo(nome, id, mudancas);
        render();
      });
    },

    excluirItemCatalogo: function (nome, id) {
      if (nome === 'produtos' && !podeMexerEmProduto()) return;
      if (!U.confirmar('Excluir este item do cadastro? Os registros que já o usam continuam como estão.')) return;
      Store.removerDoCatalogo(nome, id);
      render();
    },

    /* A tela esconde os botões; isto recusa a ação. Esconder não impede: a
       função continua no window. Mesma dupla dos usuários. */
    novoProduto: function () {
      if (!podeMexerEmProduto()) return;
      U.formulario('Novo produto', camposProduto(), {}, function (d) {
        if (!d.nome) return;
        Store.criarNoCatalogo('produtos', Object.assign({}, d, { precoReferencia: U.numeroDigitado(d.precoReferencia) }));
        render();
      });
    },

    editarProduto: function (id) {
      if (!podeMexerEmProduto()) return;
      const p = Store.produto(id);
      if (!p) return;
      U.formulario('Editar produto', camposProduto(p).concat([
        { id: 'ativo', rotulo: 'Situação', tipo: 'select', opcoes: [{ valor: 'sim', rotulo: 'Ativo' }, { valor: 'nao', rotulo: 'Inativo' }] }
      ]), Object.assign({}, p, { ativo: p.ativo === false ? 'nao' : 'sim' }), function (d) {
        Store.atualizarNoCatalogo('produtos', id, Object.assign({}, d, {
          precoReferencia: U.numeroDigitado(d.precoReferencia), ativo: d.ativo === 'sim'
        }));
        render();
      });
    },

    /* Cadastro rápido: empresa, contato e oportunidade em um formulário só.
       É o que evita abrir três telas para registrar uma conversa de cinco minutos. */
    cadastroRapido: function (etapa) {
      const est = Store.dados();
      const contas = est.contas.slice().sort(function (a, b) { return a.nome.localeCompare(b.nome); });
      const produtos = Store.catalogoAtivos('produtos');

      const campos = [
        { id: 'atalhoNegocio', tipo: 'ia', extrair: 'oportunidade',
          rotulo: 'Conte de onde veio este negócio',
          placeholder: 'Ex.: Indicação na feira. Agro Verde, agroindústria em Sorocaba. Falei com o Marcelo Prates, o CFO, que está tocando o assunto internamente.',
          nunca: ['valor', 'fechamentoPrevisto'],
          contexto: function () { return IA.contextoDaConta(null); } },
        { id: 'contaId', rotulo: 'Empresa', tipo: 'select',
          opcoes: [{ valor: '', rotulo: '— cadastrar nova abaixo —' }]
            .concat(contas.map(function (c) { return { valor: c.id, rotulo: c.nome }; })) },
        { id: 'empresaNova', rotulo: 'Nome da nova empresa', placeholder: 'preencha só se for empresa nova' },
        { id: 'segmento', rotulo: 'Segmento da nova empresa', tipo: 'select',
          opcoes: [{ valor: '', rotulo: '— sem segmento —' }]
            .concat(Store.nomesDoCatalogo('segmentos').map(function (n) { return { valor: n, rotulo: n }; })) },
        { id: 'titulo', rotulo: 'Oportunidade' },
        { id: 'valor', rotulo: 'Valor (R$)', tipo: 'moeda' },
        { id: 'fechamentoPrevisto', rotulo: 'Previsão de fechamento', tipo: 'date',
          padrao: Store.daquiADias(Store.PRAZO_PADRAO_DE_FECHAMENTO) },
        { id: 'contatoNome', rotulo: 'Contato (opcional)' },
        { id: 'contatoCargo', rotulo: 'Cargo do contato' },
        { id: 'contatoPapel', rotulo: 'Papel na compra', tipo: 'select', opcoes: P.PAPEIS },
        { id: 'contatoPerfil', rotulo: 'Perfil (Challenger)', tipo: 'select',
          opcoes: P.PERFIS.map(function (x) { return { valor: x.id, rotulo: x.rotulo }; }) }
      ];
      if (produtos.length) {
        campos.push({ id: 'produtoId', rotulo: 'Produto', tipo: 'select',
          opcoes: [{ valor: '', rotulo: '— nenhum —' }]
            .concat(produtos.map(function (p) { return { valor: p.id, rotulo: p.nome }; })) });
      }

      U.formulario('Cadastro rápido — ' + etapa, campos, {}, function (d) {
        if (!d.titulo) { alert('Dê um título à oportunidade.'); return; }

        let contaId = d.contaId;
        if (!contaId) {
          if (!d.empresaNova) { alert('Escolha uma empresa ou informe o nome da nova.'); return; }
          if (d.segmento) Store.criarNoCatalogo('segmentos', { nome: d.segmento });
          contaId = Store.criarConta({ nome: d.empresaNova, segmento: d.segmento || '' }).id;
        }

        const op = Store.criarOportunidade({
          contaId: contaId, titulo: d.titulo, valor: U.numeroDigitado(d.valor),
          etapa: etapa, fechamentoPrevisto: d.fechamentoPrevisto || '',
          ...(()=>{const M=global.IADMultiPipeline,p=M?.ready()?M.listar().find(p=>p.padrao&&p.ativo):null,e=p?.etapas?.find(e=>e.ativo&&e.funcao_comercial===etapa);return p&&e?{pipelineId:p.id,etapaId:e.id}:{};})()
        });

        if (d.contatoNome) {
          const contato = Store.criarContato({
            contaId: contaId, nome: d.contatoNome, cargo: d.contatoCargo,
            papel: d.contatoPapel, perfil: d.contatoPerfil
          });
          Store.vincularStakeholder(op, contato.id);
        }

        if (d.produtoId) {
          const prod = Store.produto(d.produtoId);
          op.itens.push({ produtoId: d.produtoId, quantidade: 1, precoUnitario: prod ? prod.precoReferencia : 0 });
          if (!op.valor && prod) op.valor = prod.precoReferencia || 0;
        }

        Store.salvar();
        render();
      });
    },

    /* Kanban: arrastar move a etapa — e o histórico registra que foi só a etapa. */
    arrastar: function (evento, opId) {
      evento.dataTransfer.setData('text/plain', opId);
      evento.dataTransfer.effectAllowed = 'move';
    },

    soltar: function (evento, etapa) {
      evento.preventDefault();
      const opId = evento.dataTransfer.getData('text/plain');
      if (opId) App.moverEtapa(opId, etapa);
    },

    /* Mudar de etapa é uma declaração: "este negócio avançou". O IAD existe
       para perguntar se a decisão do cliente avançou junto. Por isso a
       análise acontece aqui, no gesto, e não numa tela que ninguém abre. */
    /* A etapa é gravada e o cartão anda na hora. A leitura da IA vai atrás,
       ao fundo. Antes o cartão só se mexia depois de a IA responder: quem
       arrastava ficava parado numa janela "Lendo este negócio…" por vários
       segundos, sem poder fazer mais nada — e o que ele queria, que era mudar
       a etapa, já estava decidido antes de a IA abrir a boca. */
    soltarPersonalizado: function(ev,p,e){ev.preventDefault();const id=ev.dataTransfer.getData('text/plain'),op=Store.oportunidade(id);if(op&&op.pipelineId===p&&!op.desfecho)App.moverEtapaPersonalizada(id,p,e);},
    transferirPipeline: function(opId,validarAntes){global.IADMultiPipeline?.transferir(opId,validarAntes);},
    moverEtapaPersonalizada: function(opId,pipelineId,etapaId,transferencia){
      const op=Store.oportunidade(opId),M=global.IADMultiPipeline;
      if(!op||!Store.visivel(op,true)||!M)return;
      if(!transferencia&&(op.desfecho||op.pipelineId!==pipelineId))return;
      const dest=M.preparar(pipelineId,etapaId,op.tenantId,op.desfecho?.tipo==='ganho');
      if(!dest||op.desfecho?.tipo==='ganho'&&dest.etapa!=='Venda'){alert('Destino indisponível para esta oportunidade.');return;}
      if(op.pipelineId===dest.pipelineId&&op.etapaId===dest.etapaId)return;
      Store.atualizarOportunidade(opId,dest);
      if(!op.desfecho&&IA.disponivel())lerEtapaAoFundo(opId,dest.etapa);
      render();
    },
    moverEtapa: function (opId, etapa) {
      const op = Store.oportunidade(opId);
      if (!op || op.etapa === etapa) return;
      const M=global.IADMultiPipeline;
      if(M?.isCustom(op)){const d=M.destino(op,etapa);if(!d){alert('Escolha a coluna específica no pipeline da oportunidade.');return;}return App.moverEtapaPersonalizada(opId,d.pipelineId,d.etapaId);}
      Store.atualizarOportunidade(opId, { etapa: etapa });
      if (IA.disponivel()) lerEtapaAoFundo(opId, etapa);
      render();
    },

    /* Análise sob demanda. Não roda ao abrir o cockpit: cada chamada custa, e
       abrir a tela não é pedir análise. */
    /* O botão do cockpit. Aqui a espera é esperada — a pessoa pediu a leitura
       e não tem outra coisa para fazer enquanto ela não vem —, então a janela
       de espera fica. A mudança de etapa é que não podia esperar. */
    planejar: function (opId) {
      const op = Store.oportunidade(opId);
      if (!op) return;
      if (!IA.disponivel()) { alert('Não consegui falar com o assistente. A função "assistente" ' +
        SEM_FUNCAO + '\n\nVeja nuvem/IA.md.');  return; }

      const r = E.resumo(op);
      const dlg = document.createElement('dialog');
      dlg.className = 'revisao-ia';
      dlg.innerHTML = '<div class="corpo"><h2>Lendo este negócio…</h2>' +
        '<p class="small muted">' + U.esc(op.titulo) + ' · IAD ' + r.iad + '/' + P.IAD_MAXIMO + '</p></div>';
      document.body.appendChild(dlg);
      dlg.showModal();

      IA.planoDaOportunidade(op, r, '').then(function (plano) {
        dlg.close(); dlg.remove();
        if (!plano) { alert('Não consegui falar com o assistente agora.'); return; }
        V.definirPlano(opId, plano, assinaturaDaEtapa(op, op.etapa));
        render();   /* o bloco se redesenha com o plano guardado */
      });
    },

    /* Ler o que está registrado e propor as oito notas de uma vez.

       Isto não quebra a regra de que a IA não pontua. Ela propõe, o vendedor
       confere as oito numa tela e confirma — e a trava do motor continua de
       pé: degrau 3 ou 4 sem evidência com a força correspondente cai, venha de onde vier.
       O que muda é o custo. Oito formulários é o motivo de ninguém pontuar. */
    lerDecisoes: function (opId) {
      const op = Store.oportunidade(opId);
      if (!op) return;
      if (!IA.disponivel()) { alert('Não consegui falar com o assistente. A função "assistente" ' +
        SEM_FUNCAO + '\n\nVeja nuvem/IA.md.');  return; }

      U.formulario('Ler as oito decisões', [
        { id: 'texto', rotulo: 'Cole uma reunião, se tiver (opcional)', tipo: 'textarea', voz: true,
          placeholder: 'Deixe vazio para o assistente ler só o que já está registrado nesta oportunidade.' }
      ], {}, function (d) {
        const r = E.resumo(op);
        const espera = document.createElement('dialog');
        espera.innerHTML = '<div class="corpo"><h2>Lendo as evidências…</h2>' +
          '<p class="small muted">Comparando o que o cliente disse com as oito decisões.</p></div>';
        document.body.appendChild(espera);
        espera.showModal();

        IA.sugerirNotas(op, r, d.texto).then(function (resp) {
          espera.close(); espera.remove();
          if (!resp || resp.erro) { alert((resp && resp.erro) || 'O servidor respondeu vazio.'); return; }
          App.revisarNotas(opId, resp.decisoes || []);
        });
      });
    },

    revisarNotas: function (opId, decisoes) {
      const op = Store.oportunidade(opId);
      if (!op) return;
      const dlg = document.createElement('dialog');
      dlg.className = 'revisao-ia';
      dlg.innerHTML = V.revisaoDasNotas(op, decisoes);
      document.body.appendChild(dlg);

      dlg.addEventListener('close', function () {
        if (dlg.returnValue === 'ok') {
          let mudadas = 0, rebaixadas = 0;
          P.DIMENSOES.forEach(function (d) {
            const campo = dlg.querySelector('[data-nota="' + d.id + '"]');
            if (!campo || campo.value === 'manter') return;
            const alvo = Store.oportunidade(opId);
            const pedida = Number(campo.value);
            /* A mesma regra de sempre, aplicada aqui também: o degrau que a
               prova sustenta, não o que a IA pediu. Vale para ela como vale
               para todo mundo. */
            const permitida = Math.max(E.degrauPermitido(alvo, d.id, pedida), 0);
            if (permitida !== (alvo.dims[d.id] || 0)) {
              Store.pontuar(opId, d.id, permitida, 'Lido pelo assistente e confirmado');
              mudadas++;
              if (permitida !== pedida) rebaixadas++;
            }
          });
          const depois = E.iad(Store.oportunidade(opId));
          alert(mudadas
            ? mudadas + (mudadas === 1 ? ' decisão gravada' : ' decisões gravadas') +
              '. IAD agora: ' + depois + '/' + P.IAD_MAXIMO + '.' +
              (rebaixadas ? '\n\n' + (rebaixadas === 1 ? '1 ficou abaixo do pedido' : rebaixadas + ' ficaram abaixo do pedido') +
                ': o degrau 3 exige evidência confirmada e o 4, documentada.' : '')
            : 'Nada mudou.');
          render();
        }
        dlg.remove();
      });
      dlg.showModal();
    },

    /* Um passo vira tarefa com a decisão-alvo já preenchida: é isso que liga
       a sugestão ao mapa, em vez de deixá-la como texto na tela. */
    tarefaDoPasso: function (opId, indice) {
      const plano = V.planoGuardado ? V.planoGuardado(opId) : null;
      const passo = plano && plano.passos[indice];
      if (!passo) return;
      /* Abre a mesma tela de sempre, já preenchida. Criar a tarefa por baixo
         dava uma tarefa sem canal, sem responsável, sem anexo e sem prazo
         escolhido — e sem que ninguém tivesse visto a tela onde tudo isso
         existe. Uma porta só, também aqui. */
      App.novaTarefa(opId, passo.dimensao, {
        titulo: passo.acao.slice(0, 160), tipo: 'Preparar'
      });
    },

    definirInsight: function (opId) {
      const op = Store.oportunidade(opId);
      if (!op) return;
      U.formulario('Insight comercial', [
        /* Aqui a IA não extrai: ela escreve um rascunho. A caixa já vem com o
           que o cliente disse sobre o problema, para o rascunho nascer do caso
           real e não de um lugar-comum de setor. */
        { id: 'baseInsight', tipo: 'ia', extrair: 'insight',
          rotulo: 'Rascunhar o reenquadramento a partir do caso',
          placeholder: 'Descreva o problema do cliente e o setor dele.',
          padrao: baseDoInsight(op),
          contexto: function () { return IA.contextoDaOportunidade(op); } },
        { id: 'texto', rotulo: 'O que o cliente não enxerga sozinho', tipo: 'textarea', voz: true,
          placeholder: 'Ex.: a perda não está na colheita, está no intervalo entre lotes — e ela cresce com o volume.' },
        { id: 'estado', rotulo: 'Em que ponto está', tipo: 'select',
          opcoes: P.ESTADOS_INSIGHT.map(function (e) { return { valor: e.id, rotulo: e.rotulo }; }) }
      ], op.insight || {}, function (d) {
        Store.definirInsight(opId, d);
        render();
      });
    },
    filtrarPipelinePainel: function (pipeline) { V.definirPipelinePainel(pipeline); render(); },
    filtrarPeriodo: function (periodo) { V.definirPeriodo(periodo); render(); },
    filtrarSegmento: function (segmento) { V.definirSegmento(segmento); render(); },

    /* ---------- Contas e contatos ---------- */
    /* `depois` existe para quem chegou aqui no meio de outra coisa — cadastrar
       a empresa dentro da oportunidade. Sem ele, salvar a conta jogava a pessoa
       na lista de contas e o negócio que ela estava criando se perdia. */
    novaConta: function (depois) {
      let dialogoEmpresa = null;
      U.formulario('Nova conta', camposConta(), {}, function (d, docs, pessoas) {
        if (!d.nome) { if (depois) depois(null); return; }
        if(dialogoEmpresa?.empresaFontes)
          d.fontesCadastro=Object.assign({},dialogoEmpresa.empresaFontes);
        const nova = Store.criarConta(d);
        anexarAoRegistro(docs, { contaId: nova.id });
        const n = criarContatosPropostos(nova.id, pessoas);
        if (!depois) location.hash = '#/contas';
        render();
        if (n) {
          alert(nova.nome + ' cadastrada com ' +
            (n === 1 ? '1 contato' : n + ' contatos') + '.\n\n' +
            'Confira o papel de cada um na compra — é ele que alimenta a cobertura do grupo comprador.');
        }
        if (depois) depois(nova);
      }, function(dlg) {
        dialogoEmpresa=dlg;
        dlg.classList.add('iad-empresa-dialog');
        global.IADEmpresaCadastro?.ligarAoFormulario(dlg,Store.dados().contas);
      }, function () { if (depois) depois(null); },
      global.IADEmpresaCadastro?.extras()||[]);
    },

    editarConta: function (id) {
      const c = Store.conta(id);
      if (!c) return;
      let dialogoEmpresa = null;
      U.formulario('Editar conta', camposConta(), c, function (d, docs, pessoas) {
        if(dialogoEmpresa?.empresaFontes)
          d.fontesCadastro=Object.assign({},c.fontesCadastro||{},dialogoEmpresa.empresaFontes);
        Object.assign(c, d);
        Store.salvar();
        anexarAoRegistro(docs, { contaId: id });
        criarContatosPropostos(id, pessoas);
        render();
      },function(dlg) {
        dialogoEmpresa=dlg;
        dlg.classList.add('iad-empresa-dialog');
        global.IADEmpresaCadastro?.ligarAoFormulario(dlg,Store.dados().contas,id);
      },null,global.IADEmpresaCadastro?.extras()||[]);
    },

    /* Documentos da empresa, como no RD Station: o que se carregou uma vez
       continua ali para quem abrir depois. Não confundir com o que a IA leu —
       ler é momento, anexar é memória, e são gestos diferentes ainda que o
       arquivo seja o mesmo. */
    arquivosDaConta: function (contaId) {
      const c = Store.conta(contaId);
      if (!c) return;
      if (!Arq.disponivel()) { alert('Este navegador não guarda anexos.'); return; }

      const dlg = document.createElement('dialog');
      dlg.innerHTML = '<div class="corpo"><h2>Documentos · ' + U.esc(c.nome) + '</h2>' +
        '<p class="nota-form">Ficam neste aparelho, ligados a esta empresa. ' +
        'Word, Excel, PowerPoint, PDF, imagem — o que for.</p>' +
        '<input type="file" multiple hidden id="anexos-conta-arquivo">' +
        '<div class="row"><button class="btn alt mini" type="button" id="anexos-conta-add">📎 Carregar documentos</button></div>' +
        '<div id="anexos-conta-lista"><p class="tiny muted">Carregando…</p></div></div>' +
        '<div class="rodape"><button class="btn" value="ok" type="submit">Fechar</button></div>';
      dlg.innerHTML = '<form method="dialog">' + dlg.innerHTML + '</form>';
      document.body.appendChild(dlg);
      dlg.addEventListener('close', function () { dlg.remove(); render(); });

      const lista = dlg.querySelector('#anexos-conta-lista');
      const entrada = dlg.querySelector('#anexos-conta-arquivo');

      function pintar() {
        Arq.listar({ contaId: contaId }).then(function (itens) {
          if (!itens.length) {
            lista.innerHTML = '<div class="vazio small">Nenhum documento ainda.</div>';
            return;
          }
          lista.innerHTML = '<table><tbody>' + itens.map(function (a) {
            return '<tr><td><strong>' + U.esc(a.nome) + '</strong>' +
              '<span class="tiny muted">' + U.esc(a.data) + '</span></td>' +
              '<td class="right tiny muted">' + Math.max(1, Math.round(a.tamanho / 1024)) + ' kB</td>' +
              '<td class="right" style="white-space:nowrap">' +
              '<button type="button" class="btn ghost mini" data-abre="' + a.id + '">Abrir</button> ' +
              '<button type="button" class="btn ghost mini" data-tira="' + a.id + '">Excluir</button></td></tr>';
          }).join('') + '</tbody></table>';

          lista.querySelectorAll('[data-abre]').forEach(function (b) {
            b.addEventListener('click', function () { Arq.abrir(b.getAttribute('data-abre')); });
          });
          lista.querySelectorAll('[data-tira]').forEach(function (b) {
            b.addEventListener('click', function () {
              if (!U.confirmar('Excluir este documento? Não tem volta.')) return;
              Arq.excluir(b.getAttribute('data-tira')).then(pintar);
            });
          });
        });
      }

      dlg.querySelector('#anexos-conta-add').addEventListener('click', function () { entrada.click(); });
      entrada.addEventListener('change', function () {
        const escolhidos = Array.prototype.slice.call(entrada.files || []);
        entrada.value = '';
        if (!escolhidos.length) return;
        Promise.all(escolhidos.map(function (a) {
          return Arq.salvar(a, { contaId: contaId }).catch(function (e) {
            alert('Não consegui guardar ' + a.name + ': ' + e.message);
          });
        })).then(pintar);
      });

      pintar();
      dlg.showModal();
    },

    /* Mesma regra da oportunidade: o formulário que a pessoa pediu abre
       sempre, e a empresa que falta se cadastra de dentro dele. */
    novoContato: function (contaId, valores) {
      const contas = Store.dados().contas;
      const campos = contaId ? camposContato(contaId) : [{
        id: 'contaId', rotulo: 'Empresa', tipo: 'select',
        padrao: (contas[0] && contas[0].id) || '',
        opcoes: (contas.length ? [] : [{ valor: '', rotulo: '— nenhuma empresa cadastrada ainda —' }])
          .concat(contas.map(function (c) { return { valor: c.id, rotulo: c.nome }; }))
          .concat([{ valor: NOVA_CONTA, rotulo: '+ Cadastrar nova empresa…' }])
      }].concat(camposContato(null));

      U.formulario('Novo contato', campos, valores || {}, function (d) {
        if (!d.nome) return;
        const alvo = contaId || d.contaId;
        if (!alvo || alvo === NOVA_CONTA) {
          alert('Escolha a empresa desta pessoa.\n\n' +
            'Se ela ainda não existe, use "+ Cadastrar nova empresa" no próprio campo.');
          return App.novoContato(contaId, d);
        }
        Store.criarContato(Object.assign({}, d, {
          contaId: alvo, reportaA: d.reportaA || null
        }));
        render();
      }, function (dlg) {
        const sel = dlg.querySelector('[name="contaId"]');
        if (!sel) return;
        sel.addEventListener('change', function () {
          if (sel.value !== NOVA_CONTA) return;
          const guardado = valoresDoFormulario(dlg, campos);
          dlg.close('cancelar');
          App.novaConta(function (nova) {
            App.novoContato(contaId, Object.assign(guardado, nova ? { contaId: nova.id } : {}));
          });
        });
      });
    },

    editarContato: function (id) {
      const c = Store.contato(id);
      if (!c) return;
      U.formulario('Editar contato', camposContato(c.contaId, c.id), c, function (d) {
        Object.assign(c, d, { reportaA: d.reportaA || null, influencia: Number(d.influencia) || 2 });
        Store.salvar();
        render();
      });
    },

    /* ---------- Oportunidades ---------- */
    /* Sem conta cadastrada, isto dizia "cadastre uma conta primeiro" e abria o
       formulário de conta — e ali acabava. Quem clicou em "+ Oportunidade"
       tinha de clicar de novo depois, se lembrasse. Beco sem saída com aviso
       educado continua sendo beco sem saída.

       Agora o caminho não se interrompe: cadastra a empresa e volta para a
       oportunidade, com ela já escolhida. O que a pessoa tinha digitado antes
       volta junto — perder o título porque faltava a empresa seria trocar um
       aborrecimento por outro. */
    novaOportunidade: function (contaId, valores, pipelineId) {
      const M=global.IADMultiPipeline;
      // Quadro escolhido manualmente é destino explícito; importações usam roteamento do servidor.
      if(!pipelineId&&global.location.hash==='#/pipeline'&&M?.ready())pipelineId=M.listar().find(p=>p.padrao&&p.ativo)?.id;
      const pipeline=pipelineId?M?.pipeline(pipelineId):null;
      if(pipelineId&&!pipeline){alert('Pipeline indisponível nesta empresa.');return;}
      const contas = pipeline?Store.dados().contas.filter(c=>c.tenantId===pipeline.tenant_id):Store.dados().contas;

      /* Sem empresa nenhuma, isto abria o cadastro de empresa antes da
         oportunidade. Funcionava, mas inverte o que a pessoa pediu: ela
         clicou em oportunidade, quer ver a oportunidade. Agora o formulário do
         negócio abre sempre, e a empresa se cadastra de dentro dele — pelo
         próprio campo Empresa, que é onde ela olha ao perceber que falta. */
      const campos = camposOportunidade(contas, contaId,{pipeline,etapaPadrao:valores?.etapaId});
      U.formulario('Nova oportunidade', campos, valores || {}, function (d, docs, pessoas, empresaNova, material) {
        if (!d.titulo) return;
        if(pipeline){
          const dest=M.preparar(pipeline.id,d.etapaId,pipeline.tenant_id);
          if(!dest){alert('Etapa indisponível. Atualize o pipeline.');return;}
          Object.assign(d,dest);
        }

        /* A empresa que a IA achou e não existia entra aqui, se ficou marcada.
           Antes do negócio, porque o negócio precisa do id dela. */
        let alvo = d.contaId;
        let criada = null;
        if ((!alvo || alvo === NOVA_CONTA) && empresaNova) {
          criada = Store.criarConta(empresaNova);
          alvo = criada.id;
        }
        if (!alvo || alvo === NOVA_CONTA) {
          alert('Escolha a empresa deste negócio.\n\n' +
            'Se ela ainda não existe, use "+ Cadastrar nova empresa" no próprio campo.');
          return App.novaOportunidade(contaId, d, pipelineId);
        }

        /* Contato e produtos não são campos da oportunidade: são registros
           próprios e itens. Fora do Object.assign, senão entrariam no negócio
           como propriedades soltas que ninguém lê. */
        const doForm = { produtoIds: d.produtoIds, contatoId: d.contatoId,
          contatoNome: d.contatoNome, contatoCargo: d.contatoCargo, contatoPapel: d.contatoPapel,
          contatoEmail: d.contatoEmail, contatoTelefone: d.contatoTelefone };
        ['produtoIds', 'contatoId', 'contatoNome', 'contatoCargo', 'contatoPapel',
          'contatoEmail', 'contatoTelefone'].forEach(function (k) { delete d[k]; });

        if(pipeline&&Store.conta(alvo)?.tenantId!==pipeline.tenant_id){alert('A conta não pertence à empresa do pipeline.');return;}
        const op = Store.criarOportunidade(Object.assign({}, d, { contaId: alvo }));
        anexarAoRegistro(docs, { oportunidadeId: op.id, contaId: alvo });
        const novoContato = criarContatoDoFormulario(alvo, op, doForm);
        const itens = aplicarItens(op, doForm.produtoIds);
        /* Quem o app recusa, ele diz. Um e-mail de domínio nosso ou de outra
           conta da carteira não vira contato daqui — e recusar em silêncio é
           trocar um erro invisível por outro: o vendedor marcou a pessoa,
           ninguém apareceu, e ele descobre na semana seguinte. */
        const recusados = [];
        const quantos = criarContatosPropostos(alvo, pessoas, recusados);
        location.hash = '#/op/' + op.id;
        render();
        /* "criada" e não "empresaNova": a pessoa pode ter escolhido outra
           empresa no select depois de a IA propor uma nova, e aí a ficha
           proposta não vira cadastro nenhum. Anunciar que virou seria mentir
           sobre o que ficou no banco. */
        if (criada || quantos || novoContato || itens) {
          alert('Pronto:' +
            (criada ? '\n· empresa ' + criada.nome + ' cadastrada' : '') +
            (novoContato ? '\n· contato ' + novoContato.nome + ' cadastrado e vinculado ao grupo comprador' : '') +
            (quantos ? '\n· ' + (quantos === 1 ? '1 contato' : quantos + ' contatos') + ' adicionados' : '') +
            (itens ? '\n· ' + (itens === 1 ? '1 item' : itens + ' itens') + ' do catálogo' : '') +
            '\n· negócio criado.\n\nConfira o papel de cada pessoa na compra — é ele que alimenta a cobertura do grupo comprador.');
        }
        if (recusados.length) {
          alert('Não cadastrei ' + (recusados.length === 1 ? 'esta pessoa' : 'estas pessoas') + ':\n\n' +
            recusados.map(function (x) {
              return '\u00b7 ' + x.nome + (x.email ? ' (' + x.email + ')' : '') + ' \u2014 ' + x.porque;
            }).join('\n') +
            '\n\nSe for engano, cadastre em Contatos \u2192 + Novo contato, escolhendo a empresa certa.');
        }

        /* E agora o material inteiro, de novo, com a leitura de reunião.

           A extração do cadastro tira campos: título, segmento, a ficha da
           empresa, as pessoas. É pouco quando o que foi colado é uma ata de
           uma hora — todo o resto, que é justamente a decisão do cliente, ia
           embora com o texto, e o negócio nascia zerado ao lado de duas
           reuniões de conteúdo. Colar a mesma ata depois, numa tarefa, para
           só então o índice andar, é trabalho que o app já tinha em mãos.

           Só quando o material é grande: um "indicação na feira, falei com o
           Marcelo" não tem oito decisões dentro, e abrir uma leitura por
           causa disso seria gastar uma chamada para dizer que não achou nada. */
        if (material && material.length >= 400 && IA.disponivel()) {
          App.processarReuniao(op.id, material, true, [], null);
        }
      }, function (dlg) {
        /* O contato acompanha a empresa: trocar de empresa tem de trocar a
           lista de pessoas, senão a oportunidade nasce com o contato de outra
           conta — que é o erro mais difícil de perceber depois. */
        ligarContatoDaEmpresa(dlg);

        /* A opção "+ Nova empresa" no próprio select: é onde a pessoa está
           olhando quando descobre que a empresa não existe. */
        const sel = dlg.querySelector('[name="contaId"]');
        if (!sel) return;
        sel.addEventListener('change', function () {
          if (sel.value !== NOVA_CONTA) {
            /* Escolheu uma empresa de verdade: a ficha que a IA propôs deixa
               de valer, e o convite some da tela junto. */
            dlg.empresaNovaIA = null;
            const caixa = dlg.querySelector('[data-empresa-ia]');
            if (caixa && caixa.querySelector('[data-cria-empresa]')) caixa.innerHTML = '';
            const op = sel.querySelector('option[value="' + NOVA_CONTA + '"]');
            if (op) op.textContent = '+ Cadastrar nova empresa…';
            return;
          }
          const guardado = valoresDoFormulario(dlg, campos);
          dlg.close('cancelar');
          App.novaConta(function (nova) {
            App.novaOportunidade(nova ? nova.id : contaId, guardado,pipelineId);
          });
        });
      });
    },

    editarOportunidade: function (id) {
      const op = Store.oportunidade(id);
      if (!op) return;
      const contas = Store.dados().contas;
      const M=global.IADMultiPipeline,pipeline=M?.isCustom(op)?M.info(op)?.pipeline:null;
      U.formulario('Editar oportunidade', camposOportunidade(pipeline?contas.filter(c=>c.tenantId===op.tenantId):contas, op.contaId, {
        pipeline,etapaPadrao:op.etapaId,fechada:!!op.desfecho,
        edicao: true, fonteId: op.fonteId || '', temItens: (op.itens || []).length > 0
      }).concat([
        { id: 'notas', rotulo: 'Notas', tipo: 'textarea' }
      ]), op, function (d) {
        /* Nada de itens por aqui. Este formulário não conhece a lista, e é
           por isso que ele não pode apagá-la — era o que acontecia quando o
           multi-select saía vazio. */
        if(pipeline){
          const dest=M.preparar(pipeline.id,d.etapaId,op.tenantId,!!op.desfecho);
          if(!dest||op.desfecho&&dest.etapaId!==op.etapaId){alert('Etapa indisponível para esta oportunidade.');return;}
          Object.assign(d,dest);
        }
        Store.atualizarOportunidade(id, d);
        render();
      });
    },

    /* ---------- Os campos que se mexem na própria ficha ----------

       Uma caixa por campo, com o campo dentro. É o contrário do formulário
       completo: ali a pessoa procura o que quer mudar entre dez campos, e
       encontrar exige saber o nome que o formulário deu àquilo. Aqui ela já
       apontou para o que quer mudar. */
    /* ---------------- Sinais do comprador ----------------

       Três ações e uma regra: nenhuma delas mexe em nota. Registrar e excluir
       são só a linha do tempo; a única que toca na régua é promover, e ela
       existe justamente para que essa passagem seja um gesto consciente de
       alguém que conhece a conta. */
    registrarSinal: function (opId, contatoId) {
      const op = opId ? Store.oportunidade(opId) : null;
      if (opId && (!op || op.desfecho)) return;

      /* Os tipos vêm agrupados por canal porque a pessoa pensa no canal
         primeiro — "foi no WhatsApp" — e só depois no que aconteceu. Uma
         lista corrida de vinte e três itens obriga a ler todos. */
      const porCanal = {};
      (P.TIPOS_SINAL || []).forEach(function (t) {
        (porCanal[t.canal] = porCanal[t.canal] || []).push({ valor: t.id, rotulo: t.rotulo });
      });
      const opcoes = (P.CANAIS_SINAL || []).filter(function (c) {
        return porCanal[c.id] && porCanal[c.id].length;
      }).map(function (c) {
        return { grupo: c.rotulo, opcoes: porCanal[c.id] };
      });

      /* Só as pessoas da conta: sinal de quem não é dela seria sinal na
         carteira errada, e é mais fácil errar num select de trezentos nomes
         do que acertar. */
      const pessoas = [{ valor: '', rotulo: '— sem pessoa identificada —' }].concat(
        (op && op.contaId ? Store.contatosDaConta(op.contaId) : []).map(function (c) {
          return { valor: c.id, rotulo: c.nome + (c.papel ? ' · ' + c.papel : '') };
        }));

      U.formulario('Registrar sinal do comprador', [
        { id: 'tipo', rotulo: 'O que ele fez', tipo: 'select', opcoes: opcoes,
          dica: 'Comportamento dele, não atividade nossa. Enviar proposta não é sinal; ele abrir a proposta é.' },
        { id: 'contatoId', rotulo: 'Quem', tipo: 'select', opcoes: pessoas, largura: 'metade' },
        { id: 'quando', rotulo: 'Quando aconteceu', tipo: 'date', largura: 'metade',
          dica: 'O dia em que ELE fez, não o dia em que você anotou.' },
        { id: 'detalhe', rotulo: 'O que você viu', tipo: 'textarea',
          dica: 'Opcional. Uma linha basta — daqui a três semanas é isto que diz se valeu alguma coisa.' }
      ], { tipo: 'whatsapp_respondeu', contatoId: contatoId || '', quando: Store.hoje() },
      function (d) {
        if (!d.tipo) return;
        Store.criarSinal({
          tipo: d.tipo,
          contatoId: d.contatoId || null,
          contaId: op ? op.contaId : null,
          oportunidadeId: op ? op.id : null,
          quando: d.quando || Store.hoje(),
          detalhe: (d.detalhe || '').trim(),
          fonte: 'manual'
        });
        render();
      });
    },

    /* ---------------- escrever e-mail ----------------

       O app não fala com servidor de e-mail: ele grava a mensagem com estado
       "fila" e a função do servidor — a única que tem a senha de aplicativo —
       manda. O navegador nunca vê credencial nenhuma, que é a mesma regra da
       chave da IA.

       O identificador da mensagem nasce aqui, e é de propósito: é ele que vai
       no cabeçalho, é ele que a resposta do cliente devolve, e é por isso que a
       resposta cai na negociação certa sem ninguém adivinhar. */
    escreverEmail: function (opId, thread) {
      const op = Store.oportunidade(opId);
      if (!op || op.desfecho) return;
      if (!Mail || !Mail.disponivel()) { alert('Entre com a sua conta da nuvem antes.'); return; }

      /* DE QUAL ENDEREÇO a resposta sai.

         Antes o IAD obrigava a marcar UMA caixa como a que envia, e desmarcava
         a outra sozinho. O motivo era real: com duas marcadas, a escolha do
         remetente dependia da ordem em que o servidor devolvia as linhas, que é
         o mesmo que sortear — e responder do endereço errado é o erro que só se
         descobre quando o cliente estranha.

         Só que a regra resolvia o sorteio proibindo o caso legítimo. Quem
         atende por dois endereços precisa responder pelos dois: o cliente que
         escreveu para o biosolvit tem de receber a resposta DO biosolvit. Pelo
         outro, a conversa se parte em duas na caixa dele e quem respondeu
         parece outra pessoa.

         A regra nova mata o sorteio sem proibir nada: numa RESPOSTA, quem
         manda é a caixa que RECEBEU. Não é preferência, é a única resposta
         certa — está gravada em cada mensagem, não é adivinhada. Em mensagem
         nova, a escolha aparece no formulário, e só quando há mais de uma
         caixa que envia. */
      const ativas = (Mail.minhasCaixas() || []).filter(function (c) { return c.ativo !== false; });
      const enviadoras = ativas.filter(function (c) { return c.envia !== false; });
      if (!enviadoras.length) {
        alert(ativas.length
          ? 'Nenhuma das suas caixas está marcada para enviar.\n\n' +
            'Abra "Minha caixa" e marque "Sim" em pelo menos uma.'
          : 'Ligue a sua caixa de e-mail antes, em "Minha caixa".\n\n' +
            'Sem ela o IAD não tem de onde mandar.');
        return;
      }

      const comEmail = (op.contaId ? Store.contatosDaConta(op.contaId) : [])
        .filter(function (c) { return String(c.email || c.emailPessoal || '').trim(); });
      if (!comEmail.length) {
        alert('Nenhum contato desta empresa tem e-mail cadastrado. ' +
          'Cadastre o endereço em Contatos e volte aqui.');
        return;
      }

      /* Responder herda o assunto e a conversa: sem isso a resposta abre uma
         thread nova no cliente de e-mail e a conversa se parte em duas. */
      const conversa = thread
        ? Mail.conversas().filter(function (c) { return c.chave === thread; })[0]
        : null;
      const ultima = conversa ? conversa.mensagens[conversa.mensagens.length - 1] : null;
      const assunto = conversa
        ? (/^re:/i.test(conversa.assunto) ? conversa.assunto : 'Re: ' + conversa.assunto)
        : op.titulo;
      const paraPadrao = (conversa && conversa.contato) ? conversa.contato.id : comEmail[0].id;

      /* Numa resposta, o padrão é a caixa que recebeu — e só vale se ela
         estiver marcada para enviar. Marcada como "só recebe", o IAD não
         inventa: cai na primeira que envia e diz na tela de onde vai sair,
         porque trocar o remetente sem avisar é como a conversa se parte na
         caixa do cliente sem ninguém entender. */
      const recebeu = ultima && ultima.caixa ? String(ultima.caixa).toLowerCase() : '';
      const daThread = recebeu
        ? enviadoras.filter(function (c) { return String(c.endereco).toLowerCase() === recebeu; })[0]
        : null;
      const dePadrao = (daThread || enviadoras[0]).endereco;
      const trocou = !!(recebeu && !daThread);

      const campoDe = enviadoras.length > 1
        ? [{ id: 'de', rotulo: 'De', tipo: 'select',
             opcoes: enviadoras.map(function (c) {
               return { valor: c.endereco,
                        rotulo: c.endereco + (c.nome_exibicao ? ' · ' + c.nome_exibicao : '') };
             }),
             dica: conversa
               ? (trocou
                   ? 'O cliente escreveu para ' + recebeu + ', mas essa caixa está como "só recebe". ' +
                     'Confira o remetente antes de mandar.'
                   : 'Já vem a caixa em que o cliente escreveu — responder por outra parte a conversa na caixa dele.')
               : 'Por qual dos seus endereços esta mensagem sai.' }]
        : [];

      U.formulario(conversa ? 'Responder' : 'Escrever para o cliente', campoDe.concat([
        { id: 'contatoId', rotulo: 'Para', tipo: 'select',
          opcoes: comEmail.map(function (c) {
            return { valor: c.id, rotulo: c.nome + ' · ' + (c.email || c.emailPessoal) };
          }) },
        { id: 'assunto', rotulo: 'Assunto', tipo: 'text' },
        { id: 'corpo', rotulo: 'Mensagem', tipo: 'textarea', voz: true,
          dica: 'Sai do seu endereço, com a sua assinatura de sempre no cliente de e-mail dele.' }
      ]), { de: dePadrao, contatoId: paraPadrao, assunto: assunto, corpo: '' }, function (d) {
        const quem = Store.contato(d.contatoId);
        if (!quem) return;
        const para = String(quem.email || quem.emailPessoal || '').trim();
        if (!para) { alert('Este contato não tem e-mail.'); return; }
        if (!String(d.corpo || '').trim()) { alert('A mensagem está vazia.'); return; }

        /* O endereço escolhido tem de ser uma caixa que existe e que envia.
           Sem esta linha, um valor inesperado no campo viraria um remetente
           que não existe e a mensagem morreria na fila sem motivo legível. */
        const escolhida = enviadoras.filter(function (c) {
          return c.endereco === (d.de || dePadrao);
        })[0] || enviadoras.filter(function (c) { return c.endereco === dePadrao; })[0];
        if (!escolhida) { alert('Não achei a caixa que manda esta mensagem.'); return; }
        const caixa = escolhida;

        const dominio = String(caixa.endereco || '').split('@')[1] || 'iad';
        const id = '<iad-' + Store.uid('msg').replace(/[^a-z0-9]/gi, '') + '@' + dominio + '>';

        global.IADNuvem.enfileirarEmail({
          id: id,
          tenant_id: Store.tenantDeTrabalho(),
          caixa: caixa.endereco,
          direcao: 'saida',
          de: caixa.endereco,
          de_nome: caixa.nome_exibicao || '',
          para: para,
          assunto: (d.assunto || '').trim() || op.titulo,
          corpo: d.corpo,
          /* Conversa nova começa a thread nela mesma: assim a resposta, que
             volta citando este id, encontra a conversa já formada. */
          thread: (conversa && conversa.thread) || id,
          responde_a: ultima ? (ultima.message_id || ultima.id) : '',
          enviada_em: new Date().toISOString(),
          contato_id: quem.id,
          conta_id: op.contaId,
          oportunidade_id: op.id,
          estado: 'fila'
        }).then(function () {
          Mail.esquecer();
          /* Mandar AGORA, e não no próximo ciclo. A mensagem já está gravada:
             se esta chamada falhar, ela continua na fila e sai sozinha depois
             — o clique adianta, não é do que o envio depende. */
          buscarNoServidorDeEmail(false);
          alert('Na fila.\n\nO servidor manda em instantes e a mensagem aparece aqui como enviada. ' +
            'Se der erro, ela fica marcada com o motivo em vez de sumir.');
        }, function (e) {
          alert('Não consegui pôr na fila: ' + e.message);
        });
      });
    },

    /* A caixa da pessoa. A senha vai daqui direto para a Edge Function, que a
       testa e a guarda cifrada — o navegador não a guarda em lugar nenhum. */
    configurarEmail: function (enderecoAlvo) {
      if (!Mail || !Mail.disponivel()) { alert('Entre com a sua conta da nuvem antes.'); return; }
      const todas = Mail.minhasCaixas() || [];
      const minha = enderecoAlvo
        ? todas.filter(function (c) { return c.endereco === enderecoAlvo; })[0] || null
        : null;
      const eu = A.atual() || {};

      const temSenha = !!(minha && minha.senha_em);

      U.formulario(minha ? 'Minha caixa · ' + minha.endereco : 'Ligar uma caixa de e-mail', [
        { id: 'aviso', tipo: 'aviso',
          rotulo: temSenha
            ? 'Esta caixa já tem senha guardada. Só preencha o campo da senha se quiser TROCÁ-LA — ' +
              'em branco, a que está lá continua valendo.'
            : 'A senha de aplicativo NÃO é a senha da sua conta: é uma senha separada, de 16 letras, ' +
              'que você gera na sua conta e revoga quando quiser. Ela vai daqui direto para o ' +
              'servidor, cifrada, e não fica guardada neste navegador.' },
        { id: 'endereco', rotulo: 'Seu endereço de e-mail', tipo: 'text' },
        { id: 'nome_exibicao', rotulo: 'Nome que aparece para quem recebe', tipo: 'text' },
        { id: 'provedor', rotulo: 'Provedor', tipo: 'select',
          opcoes: [{ valor: 'gmail', rotulo: 'Gmail / Google Workspace' },
                   { valor: 'outlook', rotulo: 'Outlook / Microsoft 365' },
                   { valor: 'outro', rotulo: 'Outro (servidor próprio)' }] },
        { id: 'imap_servidor', rotulo: 'Servidor de entrada (IMAP)', tipo: 'text', largura: 'metade',
          dica: 'Só para "Outro". Gmail e Outlook o app já sabe.' },
        { id: 'smtp_servidor', rotulo: 'Servidor de saída (SMTP)', tipo: 'text', largura: 'metade' },
        /* A saída de emergência da descoberta automática. O IAD pergunta ao
           servidor onde ficam os enviados e grava o nome aqui sozinho; este
           campo existe para o servidor que não responde essa pergunta — e para
           quem quiser incluir uma subpasta de regra. */
        { id: 'pastas', rotulo: 'Pastas que o IAD lê', tipo: 'text',
          dica: 'Separadas por vírgula. Deixe como está: o IAD acha a pasta de enviados sozinho e ' +
            'escreve o nome dela aqui. Sem os enviados, a sua própria resposta não entra na conversa.' },
        /* Receber é de todas as caixas; mandar é de uma. Quem recebe cliente
           em dois endereços quase sempre responde por um só. */
        { id: 'envia', rotulo: 'Esta caixa também ENVIA?', tipo: 'select',
          opcoes: [{ valor: 'sim', rotulo: 'Sim — a saída sai por ela' },
                   { valor: 'nao', rotulo: 'Não — só recebe' }],
          dica: 'Pode marcar "Sim" em quantas quiser. Ao responder, o IAD usa a caixa em que o ' +
            'cliente escreveu; em mensagem nova ele pergunta de qual sai.' },
        /* O campo da senha fica por ÚLTIMO de propósito: é o passo que exige
           sair do app, ir à conta de e-mail e voltar. Vindo antes, ele pararia
           o preenchimento do resto no meio. */
        { id: 'senha', rotulo: temSenha ? 'Trocar a senha de aplicativo' : 'Senha de aplicativo (16 letras)',
          tipo: 'password',
          dica: temSenha
            ? 'Deixe em branco para manter a que já está guardada.'
            : 'No Gmail: myaccount.google.com/apppasswords (exige verificação em 2 etapas). ' +
              'Cole as 16 letras — com ou sem espaços, tanto faz.' }
      ], {
        endereco: (minha && minha.endereco) || eu.email || '',
        nome_exibicao: (minha && minha.nome_exibicao) || eu.nome || '',
        provedor: (minha && minha.provedor) || 'gmail',
        imap_servidor: (minha && minha.imap_servidor) || '',
        smtp_servidor: (minha && minha.smtp_servidor) || '',
        pastas: (minha && minha.pastas) || 'INBOX',
        envia: (minha && minha.envia === false) ? 'nao' : 'sim',
        senha: ''
      }, function (d) {
        const endereco = String(d.endereco || '').trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(endereco)) {
          alert('Esse não parece um endereço de e-mail.');
          return;
        }
        global.IADNuvem.salvarCaixaDeEmail({
          tenant_id: Store.tenantDeTrabalho(),
          dono_id: ((global.IADNuvem.sessao() || {}).user || {}).id,
          endereco: endereco,
          nome_exibicao: (d.nome_exibicao || '').trim(),
          provedor: d.provedor || 'gmail',
          imap_servidor: (d.imap_servidor || '').trim(),
          smtp_servidor: (d.smtp_servidor || '').trim(),
          pastas: String(d.pastas || '').trim() || 'INBOX',
          envia: d.envia !== 'nao'
        }).then(function () {
          /* Marcar esta NÃO desmarca mais a outra.

             Desmarcava, e o motivo era bom: com duas caixas marcadas, a
             escolha do remetente dependia da ordem em que o servidor devolvia
             as linhas — sorteio. Só que a regra matava o sorteio proibindo o
             caso legítimo: quem atende por dois endereços precisa responder
             pelos dois, e o cliente que escreveu para um tem de receber a
             resposta DAQUELE. Pelo outro, a conversa se parte em duas na caixa
             dele e quem respondeu parece outra pessoa.

             O sorteio foi morto onde ele nascia, não aqui: numa resposta, quem
             manda é a caixa que RECEBEU — está gravada em cada mensagem, não é
             adivinhada. Em mensagem nova, com mais de uma caixa que envia, o
             formulário pergunta. */
          /* Espaços colados junto: o Google mostra as 16 letras em quatro
             grupos, e quem copia leva os espaços. Recusar por causa disso
             seria culpar a pessoa pelo formato da tela do Google. */
          const senha = String(d.senha || '').replace(/\s+/g, '');
          if (!senha) {
            Mail.esquecer();
            pintarEmails(true);
            alert(temSenha
              ? 'Caixa atualizada. A senha guardada continua valendo.'
              : 'Caixa registrada — mas ela ainda NÃO funciona.\n\n' +
                'Falta a senha de aplicativo. Gere uma na sua conta de e-mail e volte aqui ' +
                'para colá-la: sem ela o IAD não tem como entrar na caixa.');
            return;
          }

          return global.IADNuvem.guardarSenhaDaCaixa(endereco, senha).then(function () {
            Mail.esquecer();
            return pintarEmails(true);
          }).then(function () {
            alert('Pronto. A senha foi aceita pela sua caixa e guardada cifrada no servidor.\n\n' +
              'Os e-mails começam a chegar na próxima busca.');
            buscarNoServidorDeEmail(false);
          }, function (e) {
            /* A caixa ficou gravada; só a senha não entrou. Dizer isso evita
               que a pessoa refaça o cadastro inteiro achando que perdeu tudo.

               E o motivo importa mais do que parece. Erro SEM status é a
               resposta que nunca chegou — função não publicada, e o navegador
               nem consegue ler o que voltou por causa do CORS. Erro COM status
               é o servidor respondendo. Antes isto era uma mensagem só, que
               dizia "o mais comum é ser a senha da conta" mesmo quando a
               função não existia: mandava a pessoa trocar de senha a tarde
               inteira por um problema que não era dela. */
            Mail.esquecer();
            pintarEmails(true);
            alert('A caixa foi salva, mas a senha não foi guardada.\n\n' +
              porQueASenhaFalhou(e));
          });
        }, function (e) {
          alert('Não consegui salvar: ' + e.message +
            (/relation|schema cache/i.test(e.message)
              ? '\n\nRode nuvem/correcao-18-emails.sql no Supabase antes.' : ''));
        });
      });
    },

    buscarAberturas: function () { colherAberturas(true); },

    estadoDaColheita: function () { return estadoDaColheita(); },

    /* O diagnóstico cru da ponte. "Cliquei e não apareceu nada" tem três
       causas com consertos diferentes, e esta tela separa as três: se a ponte
       não viu nada, o problema é o link ou o clique; se viu e marcou robô, é a
       lista de robôs; se viu e está lá como gente, é a colheita. */
    verAberturasNaPonte: function () {
      const Integ = global.IADIntegracoes;
      const motivo = Integ && Integ.porQueSemPonte();
      if (motivo) {
        alert(motivo === 'sem-empresa'
          ? 'Escolha uma empresa no alto da tela antes: cada uma tem o próprio balde na ponte.'
          : 'A ponte ainda não está configurada para esta empresa.');
        return;
      }
      Integ.diagnosticoDasAberturas().then(function (d) {
        if (!d.total) {
          alert('A ponte não tem nenhuma abertura guardada.\n\n' +
            'Quer dizer que nenhum clique chegou nela desde a última colheita. ' +
            'Confira se o link que você mandou é mesmo o endereço ".../r/..." que o app gerou — ' +
            'e lembre que as que já viraram sinal saem da ponte depois de colhidas.');
          return;
        }
        const linhas = d.itens.slice(0, 20).map(function (a) {
          const quem = a.contatoId ? (Store.contato(a.contatoId) || {}).nome : '';
          return (a.robo ? '[descartada: parece robô] ' : '[conta como gente] ') +
            String(a.quando || '').replace('T', ' ').slice(0, 16) +
            (quem ? ' — ' + quem : '') + (a.titulo ? ' — ' + a.titulo : '');
        });
        alert('A ponte tem ' + d.total + ' abertura(s) guardada(s): ' +
          d.gente + ' de gente, ' + d.robos + ' descartada(s) por parecerem robô.\n\n' +
          linhas.join('\n') +
          '\n\nAs de gente viram sinal na próxima colheita. As de robô ficam aqui até expirarem ' +
          'em 30 dias — se alguma delas for uma pessoa de verdade, me avise: é a lista de robôs que ' +
          'precisa de ajuste.');
      }, function (e) {
        alert('Não consegui falar com a ponte: ' + e.message);
      });
    },

    /* ---------------- link rastreado ----------------

       O IAD não hospeda documento nenhum, e não é para hospedar: a proposta
       está no Drive do vendedor, no anexo, onde ele já a guarda. O que
       faltava não era hospedagem — era saber quando o cliente abriu.

       Então o app pede à ponte um desvio: um endereço que passa por ela e
       segue para o documento de verdade. Quem recebe clica e vê o arquivo de
       sempre; nós ficamos sabendo que ele viu, e a volta ao documento — o
       sinal mais forte da lista — aparece sozinha.

       Um link por PESSOA, e é o ponto todo: com um link só para a conta
       inteira, "alguém abriu" não diz quem, e Consenso e Stakeholders
       continuam sendo palpite. Com um por pessoa, a proposta aberta por
       alguém que nunca esteve numa reunião é a descoberta do comitê de compra
       que ninguém apresentou. */
    linkRastreado: function (opId, contatoId) {
      const op = Store.oportunidade(opId);
      const Integ = global.IADIntegracoes;
      if (!op || !Integ) return;

      const motivo = Integ.porQueSemPonte();
      if (motivo) {
        global.alert(App.porQueSemPonteLH() ||
          'Configure a ponte em Configuração → Linked Helper antes de criar links rastreados.');
        return;
      }

      const pessoas = (op.contaId ? Store.contatosDaConta(op.contaId) : []).map(function (c) {
        return { valor: c.id, rotulo: c.nome + (c.papel ? ' · ' + c.papel : '') };
      });
      if (!pessoas.length) {
        global.alert('Cadastre ao menos um contato nesta empresa antes: o link é por pessoa, ' +
          'e é isso que faz a abertura dizer QUEM abriu.');
        return;
      }

      U.formulario('Link rastreado do documento', [
        { id: 'aviso', tipo: 'aviso',
          rotulo: 'O documento continua onde está. O que este link faz é passar pela ponte antes ' +
            'de levar até ele — e avisar você quando alguém abrir.' },
        { id: 'destino', rotulo: 'Endereço do documento', tipo: 'text',
          dica: 'Cole o link do Drive, do SharePoint, do site — o que você mandaria mesmo.' },
        { id: 'titulo', rotulo: 'Como chamar isto', tipo: 'text',
          dica: 'Aparece no sinal quando alguém abrir. "Proposta v2" basta.' },
        { id: 'contatoId', rotulo: 'Para quem é este link', tipo: 'select', opcoes: pessoas,
          dica: 'Um link por pessoa. É o que transforma "alguém abriu" em "o diretor financeiro abriu".' }
      ], { destino: '', titulo: 'Proposta — ' + op.titulo, contatoId: contatoId || pessoas[0].valor },
      function (d) {
        Integ.emitirLink({
          destino: d.destino, titulo: d.titulo,
          contatoId: d.contatoId, oportunidadeId: op.id
        }).then(function (r) {
          const quem = Store.contato(d.contatoId);
          U.ficha('Link pronto',
            '<p class="small">Mande este endereço para <strong>' +
            U.esc((quem && quem.nome) || 'o contato') + '</strong> no lugar do link original:</p>' +
            '<p style="margin:12px 0"><input class="campo-link" readonly value="' + U.esc(r.url) + '" ' +
            'style="width:100%;padding:10px;font-family:monospace;font-size:.85rem"></p>' +
            '<p class="tiny muted">Vale por 90 dias. Cada abertura vira um sinal aqui — e a segunda ' +
            'vez que a pessoa abrir aparece como "voltou ao documento", que é o sinal mais forte ' +
            'que este app reconhece.</p>',
            '<button class="btn alt" type="button" onclick="App.copiarLink(this)">Copiar</button>');
        }, function (e) {
          global.alert(e.message);
        });
      });
    },

    copiarLink: function (botao) {
      const caixa = botao.closest('dialog').querySelector('.campo-link');
      if (!caixa) return;
      caixa.select();
      const pronto = function () { botao.textContent = 'Copiado'; };
      /* A área de transferência moderna falha em contexto não seguro e em
         alguns navegadores embutidos. O execCommand é feio e funciona nesses
         casos — e aqui a alternativa a ele é o vendedor não conseguir mandar
         o link. */
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(caixa.value).then(pronto, function () {
          try { document.execCommand('copy'); pronto(); } catch (e) { /* o texto está selecionado */ }
        });
        return;
      }
      try { document.execCommand('copy'); pronto(); } catch (e) { /* o texto está selecionado */ }
    },

    /* A única porta entre observação e régua, e ela pede a dimensão de
       propósito: "este comportamento comprova QUAL das oito decisões?" é a
       pergunta que separa promover de simplesmente registrar mais uma coisa.

       A força fica em 'relato' porque é o que ela é: comportamento observado
       não é o cliente dizendo com palavras dele, e deixar o app carimbar
       força maior seria inflar a régua por dentro — exatamente o que este
       app existe para não fazer. */
    promoverSinal: function (sinalId, opId) {
      const s = Store.sinal(sinalId);
      const op = Store.oportunidade(opId);
      if (!s || !op || op.desfecho) return;
      if (s.eventoId) return;

      U.formulario('Promover a evidência', [
        { id: 'aviso', tipo: 'aviso',
          rotulo: 'Isto entra no histórico como evidência do cliente e zera a Idade da Evidência. ' +
            'Faça quando o comportamento realmente comprovar algo — não por ele ter acontecido.' },
        { id: 'dimensao', rotulo: 'Qual decisão isto comprova', tipo: 'select',
          opcoes: [{ valor: '', rotulo: '— nenhuma, é só movimento —' }].concat(
            (P.DIMENSOES || []).map(function (dim) {
              return { valor: dim.id, rotulo: dim.nome + ' — ' + dim.pergunta };
            })) },
        { id: 'titulo', rotulo: 'Como isto entra no histórico', tipo: 'text' }
      ], { dimensao: '', titulo: s.titulo || 'Sinal do comprador' }, function (d) {
        Store.promoverSinal(sinalId, opId, {
          titulo: (d.titulo || '').trim() || s.titulo || 'Sinal do comprador',
          dimensao: d.dimensao || '',
          forca: 'relato'
        });
        render();
      });
    },

    excluirSinal: function (sinalId) {
      const s = Store.sinal(sinalId);
      if (!s) return;
      if (s.eventoId) {
        global.alert('Este sinal já virou evidência. Apague a evidência no Histórico — ' +
          'sumir com o sinal deixaria a evidência sem a origem que a explica.');
        return;
      }
      if (!U.confirmar('Excluir este sinal?')) return;
      Store.excluirSinal(sinalId);
      render();
    },

    /* ---------------- juntar duas negociações ----------------

       Isto apaga um registro da carteira, então ele é o tipo de botão que
       precisa dizer exatamente o que vai acontecer ANTES — e não depois, numa
       mensagem de sucesso que já não dá para desfazer. O diálogo lista o que
       se move, quais notas sobem e se o valor vai ser recalculado. */
    juntarComOutra: function (opId) {
      const fica = Store.oportunidade(opId);
      if (!fica || fica.desfecho) return;
      const outras = V.outrasAbertasDaConta(fica);
      if (!outras.length) {
        alert('Esta empresa não tem outra negociação aberta para juntar.');
        return;
      }

      const opcoes = outras.map(function (o) {
        const iad = E.iad(o);
        const evid = (o.eventos || []).filter(function (e) { return e.tipo === 'decision'; }).length;
        return { valor: o.id,
          rotulo: o.titulo + ' — ' + o.etapa + ' · IAD ' + iad + ' · ' + evid + ' evidência(s)' +
            (o.campanha ? ' · ' + o.campanha : '') };
      });

      U.formulario('Juntar outra negociação nesta', [
        { id: 'aviso', tipo: 'aviso',
          rotulo: 'Esta negociação — "' + fica.titulo + '" — é a que fica. ' +
            'A outra deixa de existir, e tudo o que está nela passa para cá.' },
        { id: 'vai', rotulo: 'Qual negociação trazer para dentro desta', tipo: 'select', opcoes: opcoes }
      ], { vai: opcoes[0].valor }, function (d) {
        if (d.vai) App.juntarOportunidades(opId, d.vai);
      });
    },

    juntarOportunidades: function (ficaId, vaiId) {
      const fica = Store.oportunidade(ficaId);
      const vai = Store.oportunidade(vaiId);
      if (!fica || !vai) return;

      const impedimento = Store.podeJuntarOportunidades(ficaId, vaiId);
      if (impedimento) { alert(impedimento); return; }

      /* O que vai mudar, calculado ANTES de mexer em nada. É este texto que
         torna a confirmação uma decisão e não um reflexo. */
      const evid = (vai.eventos || []).filter(function (e) { return e.tipo === 'decision'; }).length;
      const tarefas = Store.dados().tarefas.filter(function (t) { return t.oportunidadeId === vai.id; }).length;
      const sobem = (P.DIMENSOES || []).filter(function (dim) {
        return ((vai.dims || {})[dim.id] || 0) > (fica.dims[dim.id] || 0);
      }).map(function (dim) {
        return dim.nome + ' ' + (fica.dims[dim.id] || 0) + '→' + (vai.dims || {})[dim.id];
      });

      const linhas = [
        'Juntar "' + vai.titulo + '" dentro de "' + fica.titulo + '"?',
        '',
        'Passam para esta negociação:',
        '• ' + (vai.eventos || []).length + ' registro(s) de histórico, sendo ' + evid + ' evidência(s) do cliente',
        '• ' + (vai.stakeholders || []).length + ' pessoa(s) do grupo comprador',
        '• ' + tarefas + ' tarefa(s)',
        '• os anexos'
      ];
      if ((vai.itens || []).length) {
        linhas.push('• ' + vai.itens.length + ' item(ns) de produto — e o valor total será recalculado');
      }
      linhas.push('');
      linhas.push(sobem.length
        ? 'Notas que sobem (a evidência que as sustenta vem junto): ' + sobem.join(', ')
        : 'Nenhuma nota muda.');
      linhas.push('');
      linhas.push('Valor, previsão e etapa desta negociação NÃO mudam.');
      linhas.push('"' + vai.titulo + '" deixa de existir. Isto não tem como desfazer.');

      if (!U.confirmar(linhas.join('\n'))) return;

      const r = Store.juntarOportunidades(ficaId, vaiId);
      if (!r.ok) { alert(r.erro); return; }

      /* Os anexos moram no IndexedDB e não no estado, então vão por fora — e
         depois, porque o store já terminou. Falhar aqui não desfaz o resto: o
         pior caso é um anexo que continua apontando para o id antigo, e isso
         a mensagem diz. */
      const Arq = global.IADArquivos;
      const depois = function (quantosArquivos) {
        render();
        alert('Pronto.\n\n' +
          r.eventos + ' registro(s) de histórico, ' + r.stakeholders + ' pessoa(s), ' +
          r.tarefas + ' tarefa(s), ' + r.sinais + ' sinal(is) e ' +
          quantosArquivos + ' anexo(s) agora estão em "' + fica.titulo + '".' +
          (r.dims.length
            ? '\n\nNotas que subiram: ' + r.dims.map(function (d) {
                return d.nome + ' ' + d.de + '→' + d.para;
              }).join(', ') + '.'
            : '') +
          '\n\nO histórico registra a junção, para a pergunta "onde foi parar aquele negócio" ter resposta.');
      };

      if (Arq && Arq.repontar) {
        Arq.repontar(vaiId, ficaId).then(depois, function (e) {
          console.warn('Não consegui mover os anexos:', e);
          render();
          alert('As negociações foram juntadas, mas não consegui mover os anexos: ' + e.message +
            '\n\nEles não foram apagados — só continuam presos ao id antigo.');
        });
      } else {
        depois(0);
      }
    },

    mudarPrevisao: function (opId) {
      const op = Store.oportunidade(opId);
      if (!op || op.desfecho) return;
      U.formulario('Previsão de fechamento', [
        { id: 'fechamentoPrevisto', rotulo: 'Nova previsão', tipo: 'date',
          dica: 'Adiar entra no histórico e conta no contador de adiamentos — dois ou mais são um sinal, não um detalhe.' }
      ], { fechamentoPrevisto: op.fechamentoPrevisto || '' }, function (d) {
        if (!d.fechamentoPrevisto) return;
        /* Passa pelo atualizarOportunidade de sempre, e não por uma atribuição
           direta, porque é ele que registra o adiamento no histórico. Escrever
           no campo por fora seria mudar a data e apagar o rastro. */
        Store.atualizarOportunidade(opId, { fechamentoPrevisto: d.fechamentoPrevisto });
        render();
      });
    },

    mudarValor: function (opId) {
      const op = Store.oportunidade(opId);
      if (!op || op.desfecho) return;
      if ((op.itens || []).length) {
        alert('O valor deste negócio é somado dos produtos.\n\nPara mudá-lo, mexa na lista da aba Produtos.');
        return;
      }
      U.formulario('Valor do negócio', [
        { id: 'valor', rotulo: 'Valor (R$)', tipo: 'moeda',
          dica: 'Digitado à mão enquanto não houver produtos. Assim que a aba Produtos tiver o primeiro item, o valor passa a ser somado deles.' }
      ], { valor: op.valor }, function (d) {
        Store.atualizarOportunidade(opId, { valor: d.valor });
        render();
      });
    },

    /* ---------- Itens da oportunidade ----------
       O que ESTE negócio leva, que não é o catálogo da empresa. Escolher o
       produto traz o preço de tabela como sugestão e o tipo de cobrança como
       padrão — e os dois ficam editáveis, porque negociação é exatamente
       mexer neles. */
    adicionarItem: function (opId) {
      const op = Store.oportunidade(opId);
      if (!op) return;
      const produtos = Store.catalogoAtivos('produtos');
      /* Catálogo vazio é beco sem saída para quem não pode cadastrar. Para o
         gestor não é: ele entra pelo item avulso e resolve agora. */
      if (!produtos.length && !A.ehGestor()) {
        alert('Nenhum produto cadastrado.\n\n' +
          'A lista do que a empresa vende fica em Cadastros → Produtos, e só o gestor mexe nela. ' +
          'Peça a ele para cadastrar o que você precisa vender.');
        return;
      }
      const primeiro = produtos[0];
      U.formulario('Adicionar produto ou serviço', camposDoItem(produtos), {
        produtoId: primeiro ? primeiro.id : AVULSO,
        nome: '',
        quantidade: 1,
        precoUnitario: primeiro ? (primeiro.precoReferencia || 0) : 0,
        recorrencia: (primeiro && primeiro.tipoCobranca) || 'unico',
        desconto: 0
      }, function (d) {
        const avulso = d.produtoId === AVULSO;
        if (avulso && !String(d.nome || '').trim()) {
          alert('Dê um nome ao item avulso.');
          return;
        }
        Store.adicionarItem(opId, {
          produtoId: avulso ? '' : d.produtoId,
          nome: avulso ? d.nome : '',
          quantidade: d.quantidade, precoUnitario: d.precoUnitario,
          recorrencia: d.recorrencia, desconto: d.desconto
        });
        render();
      }, ligarPrecoDoProduto(produtos));
    },

    editarItem: function (opId, itemId) {
      const op = Store.oportunidade(opId);
      const item = op && (op.itens || []).find(function (i) { return i.id === itemId; });
      if (!item) return;
      const produtos = Store.catalogoAtivos('produtos');
      U.formulario('Editar o item', camposDoItem(produtos, item), item, function (d) {
        const mudancas = {
          quantidade: d.quantidade, precoUnitario: d.precoUnitario,
          recorrencia: d.recorrencia, desconto: d.desconto
        };
        /* O nome só viaja quando o formulário perguntou por ele — o do
           catálogo nem aparece ali, e mandar undefined apagaria a linha. */
        if (d.nome != null && String(d.nome).trim()) mudancas.nome = String(d.nome).trim();
        Store.atualizarItem(opId, itemId, mudancas);
        render();
      });
    },

    excluirItem: function (opId, itemId) {
      if (!U.confirmar('Tirar este item do negócio? O valor é recalculado.')) return;
      Store.removerItem(opId, itemId);
      render();
    },

    prazoContrato: function (opId) {
      const op = Store.oportunidade(opId);
      if (!op) return;
      U.formulario('Prazo do contrato', [
        { id: 'meses', rotulo: 'Meses', tipo: 'number',
          dica: 'Por quantos meses o valor mensal entra no valor do negócio. ' +
            'É o que transforma "5 mil por mês" num número que a previsão consegue somar.' }
      ], { meses: Store.totaisDaOportunidade(op).meses }, function (d) {
        Store.definirPrazoContrato(opId, d.meses);
        render();
      });
    },

    /* Os degraus altos são sobre a ORIGEM da informação, não sobre quanto se
       sabe: 3 é o que resistiu a uma conferência com o cliente, 4 é o que está
       por escrito em documento dele. Quem clica sem ter isso registrado recebe
       a explicação e a porta para registrar. Até 2 — o cliente disse — é livre:
       exigir prova para "ele falou" era o que a régua velha fazia de errado. */
    pontuar: function (opId, dim, valor) {
      const op = Store.oportunidade(opId);
      if (!op) return;
      if (valor >= 3 && !E.podeComprovar(op, dim, valor)) {
        const nome = P.DIMENSOES.find(function (d) { return d.id === dim; }).nome;
        const exigida = valor === 4 ? 'documentada' : 'confirmada ou documentada';
        if (U.confirmar(nome + ' só chega a ' + valor + ' com uma evidência ' + exigida +
            ' do cliente.\n\nRegistrar essa evidência agora?')) {
          App.novaEvidencia(opId, null, dim);
        }
        return;
      }
      Store.pontuar(opId, dim, valor);
      render();
    },

    /* ---------- Evidências ---------- */
    /* O botão do alto da tela: "acabei de falar com um cliente". Também entra
       por tarefa — a tarefa é a evidência, e uma evidência sem a interação
       que a produziu é um efeito sem causa. A única pergunta a mais é em qual
       negócio, e ela só aparece quando há mais de um. */
    capturaRapida: function () {
      const abertas = Store.dados().oportunidades.filter(function (o) { return !o.desfecho; });
      if (!abertas.length) { alert('Nenhum negócio aberto para registrar uma tarefa.'); return; }
      if (abertas.length === 1) { App.novaTarefa(abertas[0].id, '', { situacao: 'feita' }); return; }
      U.formulario('Em qual negócio?', [{
        id: 'oportunidadeId', rotulo: 'Negócio', tipo: 'select',
        opcoes: abertas.map(function (o) {
          const c = Store.conta(o.contaId);
          return { valor: o.id, rotulo: ((c && c.nome) ? c.nome + ' — ' : '') + o.titulo };
        })
      }], {}, function (d) {
        if (d.oportunidadeId) App.novaTarefa(d.oportunidadeId, '', { situacao: 'feita' });
      });
    },

    /* Evidência = o cliente se moveu. É o único registro que altera Evidence Age. */
    novaEvidencia: function (opId, listaAbertas, dimensaoSugerida, padroes, aoTerminar) {
      const op = opId ? Store.oportunidade(opId) : null;
      if (opId && !op) return;
      /* Quando a evidência vem de uma tarefa recém-concluída, o canal e a data
         já são conhecidos: repetir a pergunta é pedir que a pessoa erre. */
      const vindos = padroes || {};

      const sugestoes = [];
      P.DIMENSOES.forEach(function (d) {
        d.evidencias.forEach(function (ev) { sugestoes.push({ valor: d.id + '|' + ev, rotulo: d.nome + ' — ' + ev }); });
      });

      /* Compartilhados entre a montagem dos campos e o comportamento da janela. */
      let tocado = false;
      let notaTocada = false;
      let opSelecionada = op;

      const campos = [];
      if (listaAbertas) {
        campos.push({
          id: 'oportunidadeId', rotulo: 'Oportunidade', tipo: 'select',
          opcoes: listaAbertas.map(function (o) {
            const c = Store.conta(o.contaId);
            return { valor: o.id, rotulo: ((c && c.nome) ? c.nome + ' — ' : '') + o.titulo };
          })
        });
      }

      /* A caixa que preenche o resto. Um parágrafo colado vira título,
         dimensão, força, contato, canal, data e compromisso — sete campos.
         A nota fica de fora na marra: é ela que vira IAD. */
      campos.push({
        id: 'ata', tipo: 'ia', extrair: 'evidencia',
        rotulo: 'Cole a ata ou conte o que aconteceu',
        placeholder: 'Ex.: Call de ontem com a Agro Verde. Entrou o Marcelo Prates, que é CFO. Disse que a perda por contaminação está em 4% do lote e ficou de mandar os números até dia 30.',
        nunca: ['nota'],
        contexto: function () { return IA.contextoDaOportunidade(opSelecionada); },
        aoAplicar: function (dlg, r) {
          /* A IA devolve o nome de quem falou; aqui ele vira o contato certo. */
          const nome = (r.campos && r.campos.contato) || '';
          const select = dlg.querySelector('[name="contatoId"]');
          if (nome && select) {
            const achado = Array.prototype.filter.call(select.options, function (o) {
              return o.value && o.textContent.toLowerCase().indexOf(nome.toLowerCase().split(' ')[0]) !== -1;
            })[0];
            if (achado) { select.value = achado.value; U.marcarSugerido(select, nome); }
          }
          /* Força sugerida move a nota automática. Congelamos: a nota volta
             para "manter" e espera a escolha de quem esteve na reunião. */
          const nota = dlg.querySelector('[name="nota"]');
          if (nota) {
            notaTocada = true;
            nota.value = 'manter';
            U.marcarSugerido(nota, 'A nota é sua: o assistente não decide se a decisão amadureceu.');
          }
          tocado = true;
        }
      });

      const pessoas = op ? E.stakeholdersDaOp(op) : [];
      campos.push(
        { id: 'titulo', rotulo: 'O que o cliente fez', tipo: 'textarea', voz: true, placeholder: 'Ex.: CFO pediu o payback antes de aprovar' },
        { id: 'dimensao', rotulo: 'Dimensão afetada', tipo: 'select', padrao: dimensaoSugerida || 'problema', opcoes: P.DIMENSOES.map(function (d) { return { valor: d.id, rotulo: d.nome }; }) },
        { id: 'forca', rotulo: 'Força da evidência', tipo: 'select', padrao: 'confirmado', opcoes: P.FORCAS.map(function (f) { return { valor: f.id, rotulo: f.rotulo + ' — ' + f.desc }; }) },
        /* Registrar a evidência e pontuar eram dois gestos, e o segundo não era
           pedido em lugar nenhum: a pessoa lançava a evidência e o mapa continuava
           zerado, como se nada tivesse acontecido. Agora é a mesma janela. */
        { id: 'nota', rotulo: 'Como fica esta decisão', tipo: 'select', padrao: '2',
          opcoes: [{ valor: 'manter', rotulo: 'Manter como está' }].concat(
            P.NIVEIS_DA_ESCADA.map(function (n) {
              return { valor: String(n.n), rotulo: n.n + ' — ' + n.rotulo + ': ' + n.desc };
            })) },
        { id: 'sugestao', rotulo: 'Ou escolha uma evidência típica', tipo: 'select', opcoes: [{ valor: '', rotulo: '— descrever acima —' }].concat(sugestoes) }
      );
      if (pessoas.length) {
        campos.push({
          id: 'contatoId', rotulo: 'Quem produziu', tipo: 'select',
          opcoes: [{ valor: '', rotulo: '— não informado —' }].concat(pessoas.map(function (p) { return { valor: p.id, rotulo: p.nome }; }))
        });
      }
      campos.push(
        { id: 'canal', rotulo: 'Canal', tipo: 'select', padrao: vindos.canal || '',
          opcoes: ['Reunião', 'Visita', 'Telefonema', 'WhatsApp', 'E-mail', 'LinkedIn', 'Documento'] },
        { id: 'data', rotulo: 'Data', tipo: 'date', padrao: vindos.data || Store.hoje() },
        { id: 'compromissoTexto', rotulo: 'O que ficou combinado (opcional)' },
        { id: 'compromissoData', rotulo: 'Para quando', tipo: 'date' },
        { id: 'compromissoDono', rotulo: 'A vez é de quem', tipo: 'select', opcoes: [{ valor: 'cliente', rotulo: 'Do cliente' }, { valor: 'nos', rotulo: 'Nossa' }] }
      );

      U.formulario('Evidência do cliente', campos, {}, function (d) {
        let titulo = d.titulo, dimensao = d.dimensao;
        if (d.sugestao) {
          const partes = d.sugestao.split('|');
          dimensao = partes[0];
          if (!titulo) titulo = partes[1];
        }
        if (!titulo) return;
        const alvo = opId || d.oportunidadeId;
        Store.registrarEvento(alvo, {
          tipo: 'decision', titulo: titulo, dimensao: dimensao, forca: d.forca,
          contatoId: d.contatoId || null, canal: d.canal, data: d.data || Store.hoje(),
          /* A tarefa que produziu esta evidência, quando ela veio de uma. */
          tarefaId: tarefaEmCurso ? tarefaEmCurso.tarefaId : null,
          origemTitulo: tarefaEmCurso ? (tarefaEmCurso.titulo || tarefaEmCurso.tipoTarefa || '') : '',
          compromisso: d.compromissoData
            ? { texto: d.compromissoTexto || 'Próximo passo combinado', data: d.compromissoData, dono: d.compromissoDono }
            : null
        });

        /* A evidência entra primeiro: é ela que autoriza os degraus altos. */
        if (d.nota !== 'manter') {
          const nota = Number(d.nota);
          const atual = Store.oportunidade(alvo);
          if (nota >= 3 && !E.podeComprovar(atual, dimensao, nota)) {
            alert('Evidência registrada. O degrau ' + nota + ' exige evidência ' +
              (nota === 4 ? 'documentada' : 'confirmada ou documentada') +
              ' — a nota ficou em 2, declarado pelo cliente.');
            Store.pontuar(alvo, dimensao, Math.max(2, atual.dims[dimensao] || 0));
          } else {
            Store.pontuar(alvo, dimensao, nota);
          }
        }
        render();
        if (aoTerminar) aoTerminar();
      }, function (dlg) {
        /* A dimensão se ajusta ao que está sendo escrito ou ditado; o vendedor pode trocar. */
        const texto = dlg.querySelector('[name="titulo"]');
        const select = dlg.querySelector('[name="dimensao"]');
        const forca = dlg.querySelector('[name="forca"]');
        const nota = dlg.querySelector('[name="nota"]');
        const escolhaOp = dlg.querySelector('[name="oportunidadeId"]');

        const opDoFormulario = function () {
          return op || (escolhaOp ? Store.oportunidade(escolhaOp.value) : null);
        };
        opSelecionada = opDoFormulario();

        /* Cada degrau alto exige uma força de evidência. Em vez de aceitar e
           recusar depois, o que não pode valer fica indisponível na hora — e o
           degrau que a força escolhida permite já vem sugerido.

           O de-para é direto: relato é o cliente dizendo, e dizer é o degrau
           2; confirmado é ter sido verificado, degrau 3; documentado é o
           papel, degrau 4. */
        const DEGRAU_DA_FORCA = { relato: 2, confirmado: 3, documentado: 4 };

        const ajustarNota = function () {
          const alvo = opDoFormulario();
          const atual = (alvo && alvo.dims[select.value]) || 0;
          const teto = DEGRAU_DA_FORCA[forca.value] || 2;

          P.NIVEIS_DA_ESCADA.forEach(function (nivel) {
            const opcao = nota.querySelector('option[value="' + nivel.n + '"]');
            if (!opcao) return;
            const bloqueado = nivel.n > teto;
            opcao.disabled = bloqueado;
            opcao.textContent = nivel.n + ' — ' + nivel.rotulo + ': ' + nivel.desc +
              (bloqueado ? ' (exige evidência mais forte)' : '');
          });

          if (notaTocada) {
            if (Number(nota.value) > teto) nota.value = String(teto);
            return;
          }
          nota.value = String(Math.min(P.NOTA_MAXIMA, Math.max(atual, teto)));
        };

        nota.addEventListener('change', function () { notaTocada = true; });
        select.addEventListener('change', function () { tocado = true; ajustarNota(); });
        forca.addEventListener('change', ajustarNota);
        if (escolhaOp) escolhaOp.addEventListener('change', function () {
          opSelecionada = opDoFormulario();
          ajustarNota();
        });
        texto.addEventListener('input', function () {
          if (tocado) return;
          const palpite = E.sugerirDimensao(texto.value);
          if (palpite) { select.value = palpite; ajustarNota(); }
        });

        /* Enquanto se escreve: o palpite local acerta pelas palavras óbvias;
           o assistente acerta a diferença entre "vai levar ao CFO" e "o CFO
           participou", que é justamente o que separa relato de confirmado.
           Se a chamada falhar, fica valendo o palpite local — sem aviso. */
        if (IA.disponivel()) {
          const emFila = IA.fila();
          IA.aoParar(texto, 1000, function () {
            if (tocado || texto.value.trim().length < 20) return;
            emFila.pedir('classificar', texto.value, IA.contextoDaOportunidade(opDoFormulario()))
              .then(function (r) {
                if (!r || tocado) return;
                const c = r.campos || {};
                if (c.dimensao && select.querySelector('option[value="' + c.dimensao + '"]')) {
                  select.value = c.dimensao;
                  U.marcarSugerido(select, r.frases.dimensao);
                }
                if (c.forca && !notaTocada) {
                  forca.value = c.forca;
                  U.marcarSugerido(forca, r.frases.forca);
                }
                ajustarNota();
              });
          });
        }
        ajustarNota();
      });
    },

    processarReuniao: function (opId, texto, relerNotas, docs, depois) {
      const op = Store.oportunidade(opId);
      if (!op) return;
      /* A ata que a IA acabou de ler fica anexada ao negócio, como no RD
         Station: ler é momento, anexar é memória. Sem isto, quem carregou o
         .docx da reunião ficava só com as evidências e perdia o documento. */
      anexarAoRegistro(docs, { oportunidadeId: opId, contaId: op.contaId,
        tarefaId: tarefaEmCurso ? tarefaEmCurso.tarefaId : null,
        categoria: 'Ata de reunião' });
      const aviso = document.createElement('dialog');
      aviso.innerHTML = '<div class="corpo"><h2>Lendo a reunião…</h2>' +
        '<p class="small muted">Separando o que o cliente fez, por decisão. Leva alguns segundos.</p></div>';
      document.body.appendChild(aviso);
      aviso.showModal();

      const ctx = IA.contextoDaOportunidade(op);
      if (tarefaEmCurso) ctx.tarefa = tarefaEmCurso;
      IA.analisarReuniao(texto, ctx, op, E.resumo(op)).then(function (r) {
        aviso.close();
        aviso.remove();
        /* O motivo vem do servidor e aparece como veio. A frase única de antes
           — "não consegui falar com o assistente" — servia para tempo
           esgotado, chave da IA vencida, modelo fora do ar e material grande
           demais, e mandava procurar rede quando o problema era outro. A
           tarefa e os anexos já estão gravados: só a leitura falhou. */
        if (!r || r.erro) {
          alert('A análise não produziu evidências. Os dados já registrados não foram alterados.\n\n' +
            ((r && r.erro) || 'O servidor respondeu vazio.'));
          render();
          if (depois) depois(false);
          return;
        }
        if (!r.evidencias.length) {
          alert('Li o texto e não encontrei nada que o CLIENTE tenha feito. Atividade nossa não conta como evidência.');
          render();
          if (depois) depois(false);
          return;
        }
        App.aplicarLeituraDaIA(opId, r, relerNotas ? texto : null, function () {
          if (depois) depois(true);
        });
      }).catch(function (e) {
        if (aviso.open) aviso.close();
        aviso.remove();
        alert('A análise da ata encontrou um erro. Confira o histórico antes de repetir para evitar duplicidade.\n\n' +
          ((e && e.message) || 'Erro inesperado do assistente.'));
        if (depois) depois(false);
      });
    },

    /* A lista de conferência. Nada entra na base sem alguém marcar — cada
       evidência mexe no Evidence Age, e cada nota mexe no IAD que o dono da
       empresa vê. O assistente propõe; quem esteve na reunião assina. */
    /* ---------- O assistente aplica; o vendedor só fez a tarefa ----------
       Antes havia duas telas de conferência: uma para as evidências e outra
       para as oito notas. Duas telas depois de já ter feito a reunião e já
       ter escrito a ata é onde o gesto morria — e o índice ficava zerado no
       painel do gestor não porque nada aconteceu, mas porque ninguém teve
       paciência de confirmar duas vezes.

       Agora entra sozinho, e o que segura a qualidade não é o clique da
       pessoa: é a mesma trava de sempre, do motor. Nota 2 exige evidência
       confirmada ou documentada; relato não comprova, venha de quem vier.
       Dimensão que a IA inventa é descartada dos dois lados. E nota só sobe
       sozinha — rebaixar sem ninguém olhar apagaria trabalho de quem pontuou
       à mão, e isso não se desfaz.

       O que a pessoa recebe é o relatório do que mudou, com uma porta para
       ajustar. Ler não é trabalho; preencher é. */
    /* `silencioso` existe por causa do e-mail: a análise roda em lote, no
       fundo, sem ninguém olhando, e uma janela de resumo por mensagem seria
       trinta janelas na cara de quem só abriu o app. Nesse modo o resumo volta
       para quem chamou, em vez de virar tela. */
    aplicarLeituraDaIA: function (opId, resultado, textoParaNotas, depois, silencioso) {
      const op = Store.oportunidade(opId);
      if (!op) return;

      /* De onde esta leitura veio. Sem isso, o cockpit mostra a frase do
         cliente e não mostra onde ela foi dita — e "o cliente disse que tem
         prazo" sem a reunião de origem é uma afirmação que ninguém consegue
         conferir três semanas depois. */
      const daTarefa = tarefaEmCurso || null;

      let evidencias = 0, pessoas = 0;
      (resultado.evidencias || []).forEach(function (ev) {
        Store.registrarEvento(opId, {
          tipo: 'decision', titulo: ev.titulo, dimensao: ev.dimensao,
          forca: ev.forca || 'relato', contatoId: contatoPeloNome(op.contaId, ev.contato),
          canal: ev.canal || 'Reunião', data: ev.data || Store.hoje(),
          tarefaId: daTarefa ? daTarefa.tarefaId : null,
          origemTitulo: daTarefa ? (daTarefa.titulo || daTarefa.tipoTarefa || '') : '',
          compromisso: ev.compromissoData
            ? { texto: ev.compromissoTexto || 'Próximo passo combinado',
                data: ev.compromissoData, dono: ev.compromissoDono || 'cliente' }
            : null
        });
        evidencias++;
      });

      let completados = 0;
      (resultado.contatos || []).forEach(function (c) {
        if (!c || !c.nome) return;
        /* contatoPeloNome devolve o ID, não a ficha — é assim que a evidência
           usa. Aqui precisa da ficha para completá-la. */
        const jaExiste = Store.contato(contatoPeloNome(op.contaId, c.nome));
        if (jaExiste) {
          /* A pessoa já estava cadastrada e o material disse algo novo sobre
             ela. Isso costumava ser jogado fora: o contato entrava uma vez,
             sem cargo e sem papel, e continuava assim para sempre por mais
             reuniões que tivesse. Agora completa — e SÓ completa: o que já
             estava preenchido é escolha de alguém e não se mexe. */
          if (completarEmBranco(jaExiste, {
            cargo: c.cargo, email: c.email, telefone: c.telefone
          })) completados++;
          /* Papel, sentimento e influência têm padrão de fábrica, então
             "vazio" não existe neles: só entram quando ainda estão no padrão.
             O papel importa mais do que parece — todo contato nasce "Usuário",
             e uma conta inteira parada em Usuário mostra 0% dos papéis
             críticos cobertos, que é alarme que não distingue nada. */
          if (c.papel && jaExiste.papel === 'Usuário' && c.papel !== 'Usuário') {
            jaExiste.papel = c.papel;
            completados++;
          }
          if (c.sentimento && jaExiste.sentimento === 'nao_acessado') jaExiste.sentimento = c.sentimento;
          if (c.influencia && !jaExiste.influencia) jaExiste.influencia = Number(c.influencia);
          Store.vincularStakeholder(op, jaExiste.id);
          Store.salvar();
          return;
        }
        const novo = Store.criarContato({
          contaId: op.contaId, nome: c.nome, cargo: c.cargo || '',
          papel: c.papel || 'Usuário', email: c.email || '', telefone: c.telefone || '',
          sentimento: c.sentimento || 'neutro',
          perfil: 'nao_classificado', influencia: Number(c.influencia) || 2
        });
        Store.vincularStakeholder(op, novo.id);
        Store.salvar();
        pessoas++;
      });

      const empresa = aplicarFichaDaEmpresa(op.contaId, resultado.empresa);
      const negocio = aplicarNegocioDaIA(opId, resultado.negocio);
      const base = { evidencias: evidencias, pessoas: pessoas,
        completados: completados, empresa: empresa, negocio: negocio };
      render();

      /* As oito vieram na mesma resposta: não há segunda chamada a fazer.
         A trava do 2 é aplicada aqui, depois de as evidências novas já terem
         entrado — é ela que enxerga se a prova existe. */
      if (resultado.decisoes && resultado.decisoes.length) {
        const mudancas = aplicarNotasDaIA(opId, resultado.decisoes);
        if (silencioso) {
          if (depois) depois(base, mudancas);
          return;
        }
        render();
        mostrarResumo(opId, base, mudancas, resultado.decisoes, depois, '');
        return;
      }
      if (silencioso) {
        if (depois) depois(base, []);
        return;
      }
      /* Só quando não vieram — função antiga publicada, ou resposta sem elas —
         é que gastamos a segunda chamada. */
      relerAsOito(opId, textoParaNotas, base, depois);
    },

    removerEvento: function (opId, evId) {
      if (!U.confirmar('Excluir este evento?')) return;
      Store.removerEvento(opId, evId);
      render();
    },

    definirCompromisso: function (opId) {
      const op = Store.oportunidade(opId);
      if (!op) return;
      U.formulario('Próximo compromisso', [
        { id: 'texto', rotulo: 'O que ficou combinado' },
        { id: 'data', rotulo: 'Para quando', tipo: 'date', padrao: Store.hoje() },
        { id: 'dono', rotulo: 'A vez é de quem', tipo: 'select', opcoes: [{ valor: 'cliente', rotulo: 'Do cliente' }, { valor: 'nos', rotulo: 'Nossa' }] }
      ], op.proximoCompromisso || {}, function (d) {
        Store.definirCompromisso(opId, d);
        render();
      });
    },

    /* ---------- Tarefas ---------- */
    filtrarTarefas: function (v) { V.definirFiltroTarefas(v); render(); },
    periodoTarefas: function (v) { V.definirPeriodoTarefas(v); render(); },

    /* ---------- Uma tarefa só, e reunião é um tipo dela ----------
       Antes havia dois botões: "+ Tarefa" para o que eu vou fazer e
       "Registrar reunião" para o que eu já fiz. São o mesmo objeto em dois
       momentos, e separá-los deixava metade do trabalho fora da conta: a
       reunião registrada não virava tarefa, então o painel dizia "0 tarefas"
       para quem tinha passado o dia inteiro em visita.

       Aqui a pergunta é uma: esta tarefa é para fazer, ou já foi feita? A
       resposta muda o formulário e muda o que o sistema aprende. Tarefa
       planejada que se conclui mostra disciplina de método; tarefa registrada
       depois mostra o vendedor correndo atrás do próprio histórico. As duas
       contam no funil, e não contam igual na metodologia — é por isso que a
       origem fica gravada, e não apenas o "concluída". */
    novaTarefa: function (opId, decisaoAlvo, opcoes) {
      const op = Store.oportunidade(opId);
      const o = opcoes || {};
      /* Sem negócio conhecido a tarefa nasce pela empresa: uma empresa tem
         várias negociações, e escolher "a negociação" numa lista com todas as
         da carteira é procurar agulha. Empresa primeiro, negociação depois —
         e só as daquela empresa. */
      const r = op ? E.resumo(op) : null;
      const PERGUNTAS = P.FECHAMENTO_REUNIAO.map(function (q) { return 'q_' + q.id; });
      /* Tudo o que só faz sentido depois de a tarefa ter acontecido. Os
         documentos NÃO estão nesta lista: ficam visíveis sempre. */
      const DO_RELATO = ['secaoRelato', 'feitaEm', 'relato', 'evidenciaDireta',
        'compromissoTexto', 'compromissoData', 'compromissoDono'].concat(PERGUNTAS);
      const DO_PLANEJAMENTO = ['vencimento', 'hora'];

      const campos = camposDeDestino(op, o)
        .concat(camposDaTarefa(null, {
          titulo: o.titulo, tipo: o.tipo, situacao: o.situacao || 'afazer',
          decisaoAlvo: decisaoAlvo || ((r && r.nbd.dimensao) ? r.nbd.dimensao.id : 'problema')
        }))
        .concat([
        { id: 'secaoRelato', tipo: 'secao', rotulo: 'O que aconteceu',
          ajuda: 'O assistente lê tudo junto — o que você escreveu e o conteúdo dos documentos anexados acima — separa o que o CLIENTE fez e relê as oito decisões. Preencha o que tiver; nada aqui é obrigatório.' },
        { id: 'feitaEm', rotulo: 'Quando foi feita', tipo: 'date', padrao: Store.hoje(), largura: 'metade' },
        { id: 'relato', rotulo: 'Cole a ata, a transcrição ou conte o que aconteceu', tipo: 'textarea', voz: true,
          placeholder: 'Cole aqui o resumo automático da call, a transcrição ou suas anotações. Some ao conteúdo dos documentos anexados acima.' }
      ]);

      /* As quatro perguntas fechadas do fim de reunião. Cada "sim" vira
         evidência sem digitação — é o caminho de quem está no carro depois da
         visita. Somam ao que veio da ata, não substituem. */
      P.FECHAMENTO_REUNIAO.forEach(function (q) {
        campos.push({ id: 'q_' + q.id, rotulo: q.pergunta, tipo: 'select', opcoes: OPCOES_SIM_NAO });
      });

      campos.push(
        { id: 'compromissoTexto', rotulo: 'Próximo passo combinado' },
        { id: 'compromissoData', rotulo: 'Para quando', tipo: 'date', largura: 'metade' },
        { id: 'compromissoDono', rotulo: 'A vez é de quem', tipo: 'select', largura: 'metade',
          opcoes: [{ valor: 'cliente', rotulo: 'Do cliente' }, { valor: 'nos', rotulo: 'Nossa' }] },
        { id: 'evidenciaDireta', rotulo: 'Quer registrar também uma evidência específica?',
          tipo: 'select', padrao: o.evidenciaDireta || 'nao', opcoes: OPCOES_SIM_NAO }
      );

      U.formulario(op ? 'Nova tarefa' : 'Criar tarefa', campos, {}, function (d, docs) {
        if (!d.titulo) { alert('A tarefa precisa de um assunto.'); return; }
        if(typeof o.validarEscopo==='function'){const problema=o.validarEscopo(d.titulo);if(problema){alert(problema);return;}}

        const alvo = op || resolverNegocioDaTarefa(d);
        if (!alvo) return;

        const feita = d.situacao === 'feita';
        const quando = feita ? (d.feitaEm || Store.hoje()) : (d.vencimento || Store.hoje());

        /* Com quem foi. Se a pessoa é nova, nasce aqui e já entra no grupo
           comprador do negócio — é a mesma pessoa, não faz sentido cadastrar
           duas vezes. */
        const comQuem = contatoDaTarefa(alvo, d);

        const tarefa = Store.criarTarefa({
          oportunidadeId: alvo.id, titulo: d.titulo, descricao: d.descricao || '', tipo: d.tipo,
          decisaoAlvo: d.decisaoAlvo, vencimento: quando, hora: d.hora || '',
          contatoId: comQuem ? comQuem.id : null,
          origem: feita ? 'registrada' : 'planejada'
        });
        if (d.donoId) Store.atualizarTarefa(tarefa.id, { donoId: d.donoId });
        /* Quem abriu esta tela a partir de outra coisa — hoje, uma nota rápida
           — precisa saber que a tarefa existiu de verdade. Cancelar não chega
           aqui, e é por isso que a nota só sai da lista depois. */
        if (typeof o.aoCriar === 'function') o.aoCriar(tarefa, alvo);
        /* Tarefa a fazer também guarda o material: a proposta que vou enviar
           fica anexada ao negócio desde já. */
        if (!feita) {
          anexarAoRegistro(docs, { oportunidadeId: alvo.id, contaId: alvo.contaId,
            tarefaId: tarefa.id, categoria: 'Outro' }, function () { render(); });
          render();
          return;
        }
        concluirComOQueAconteceu(alvo, tarefa.id, d, docs, d.decisaoAlvo);
      }, function (dlg) {
        U.ligarDocumentos(dlg, 'arquivo', 'relato');
        ligarPainelDeMetodo(dlg);
        if (!op) ligarEmpresaENegocio(dlg);
        ligarContatoDaTarefa(dlg, op);
        const situacao = dlg.querySelector('[name="situacao"]');
        const ajustar = function () {
          const feita = situacao.value === 'feita';
          U.mostrarCampos(dlg, DO_RELATO, feita);
          U.mostrarCampos(dlg, DO_PLANEJAMENTO, !feita);
        };
        situacao.addEventListener('change', ajustar);
        ajustar();
      });
    },

    /* Concluir uma tarefa que já estava aberta. Mesmos campos do "já foi
       feita", sem repetir o que a tarefa já sabe (título, canal, decisão). */
    concluirComRelato: function (opId, tarefaId, aoTerminar, valores) {
      const op = Store.oportunidade(opId);
      const tarefa = Store.dados().tarefas.filter(function (t) { return t.id === tarefaId; })[0];
      if (!op || !tarefa) { if (aoTerminar) aoTerminar(); return; }

      const campos = [
        { id: 'feitaEm', rotulo: 'Quando foi feita', tipo: 'date', padrao: Store.hoje(), largura: 'metade' },
        { id: 'arquivo', tipo: 'file',
          rotulo: 'Anexar documentos (Word, PDF, Excel, PowerPoint, texto ou um ZIP com vários) — pode escolher vários' },
        { id: 'relato', rotulo: 'Cole a ata, a transcrição ou conte o que aconteceu', tipo: 'textarea', voz: true,
          placeholder: 'Cole aqui o resumo automático da call, a transcrição ou suas anotações. Some ao conteúdo dos documentos anexados acima.' }
      ];
      P.FECHAMENTO_REUNIAO.forEach(function (q) {
        campos.push({ id: 'q_' + q.id, rotulo: q.pergunta, tipo: 'select', opcoes: OPCOES_SIM_NAO });
      });
      campos.push(
        { id: 'compromissoTexto', rotulo: 'Próximo passo combinado' },
        { id: 'compromissoData', rotulo: 'Para quando', tipo: 'date', largura: 'metade' },
        { id: 'compromissoDono', rotulo: 'A vez é de quem', tipo: 'select', largura: 'metade',
          opcoes: [{ valor: 'cliente', rotulo: 'Do cliente' }, { valor: 'nos', rotulo: 'Nossa' }] },
        { id: 'evidenciaDireta', rotulo: 'Quer registrar também uma evidência específica?',
          tipo: 'select', opcoes: OPCOES_SIM_NAO }
      );

      /* `valores` chega preenchido quando a conclusão nasce de uma conversa de
         WhatsApp: o relato já vem escrito, e o vendedor edita o que quiser
         antes de mandar ler. */
      U.formulario('Concluir: ' + tarefa.titulo, campos, valores || {}, function (d, docs) {
        d.tipo = tarefa.tipo;
        concluirComOQueAconteceu(op, tarefaId, d, docs, tarefa.decisaoAlvo, aoTerminar);
      }, function (dlg) {
        U.ligarDocumentos(dlg, 'arquivo', 'relato');
      /* Cancelar não pode parar a fila: quem desistiu de contar esta segue
         para a próxima, e a tarefa fica aberta como estava. */
      }, aoTerminar || null);
    },

    /* O quadradinho do painel e do cockpit. Antes fechava a tarefa em
       silêncio, e uma tarefa fechada em silêncio não alimenta nada: as oito
       decisões continuavam como estavam e o funil andava sozinho. Agora ele
       abre a mesma tela de contar o que aconteceu — a leitura da IA é o que
       transforma a tarefa feita em avanço da oportunidade.

       Tarefa sem negociação não tem o que a IA leia; essa fecha direto, e
       fica marcada como sem relato para não se confundir com as outras. */
    concluirTarefa: function (id) {
      const t = Store.tarefa(id);
      if (!t) return;
      if (!t.oportunidadeId) { Store.concluirTarefa(id, null, false, true); render(); return; }
      App.concluirComRelato(t.oportunidadeId, id);
    },

    /* ---------- Notas rápidas ---------- */

    /* Enter anota, Shift+Enter pula linha. É a convenção de todo campo de
       mensagem que existe, e aqui vale mais do que em qualquer lugar: o valor
       da tela é anotar sem tirar a mão do teclado. */
    teclaDaNota: function (ev) {
      if (ev.key !== 'Enter' || ev.shiftKey) return;
      ev.preventDefault();
      App.novaNota();
    },

    novaNota: function () {
      const campo = document.getElementById('nota-texto');
      if (!campo) return;
      const texto = campo.value.trim();
      if (!texto) { campo.focus(); return; }
      Store.criarNota(texto);
      render();
      /* De volta à caixa: quem anotou uma coisa quase sempre tem a segunda na
         ponta da língua, e ter que clicar de novo perde a segunda. */
      const novo = document.getElementById('nota-texto');
      if (novo) novo.focus();
    },

    concluirNota: function (id, feita) {
      Store.concluirNota(id, feita);
      render();
    },

    excluirNota: function (id) {
      Store.excluirNota(id);
      render();
    },

    limparNotasFeitas: function () {
      const feitas = Store.minhasNotas().filter(function (n) { return n.feita; });
      if (!feitas.length) return;
      if (!U.confirmar('Apagar ' + feitas.length + ' anotação(ões) já feita(s)?')) return;
      feitas.forEach(function (n) { Store.excluirNota(n.id); });
      render();
    },

    /* A ponte entre o caderninho e o método. A nota sozinha não move decisão
       nenhuma — só tarefa concluída move. Aqui ela atravessa, levando junto o
       que o app conseguiu reconhecer no próprio texto. */
    notaVirarTarefa: function (id) {
      const n = Store.nota(id);
      if (!n) return;
      const palpite = palpiteDaNota(n.texto);
      App.novaTarefa(palpite.oportunidadeId || '', '', {
        titulo: n.texto,
        tipo: palpite.tipo,
        contaId: palpite.contaId,
        contatoId: palpite.contatoId,
        situacao: 'afazer',
        /* Só depois de a tarefa existir. Cancelar o formulário não pode
           apagar a anotação — seria perder o único lugar onde ela estava. */
        aoCriar: function () { Store.concluirNota(id, true); }
      });
    },

    excluirTarefa: function (id) {
      if (!U.confirmar('Excluir esta tarefa?')) return;
      Store.excluirTarefa(id);
      render();
    },

    /* ---------- Menu da conta ---------- */

    menuUsuario: function (e) {
      if (e) e.stopPropagation();
      const menu = document.getElementById('menu-quem');
      const botao = document.getElementById('quem');
      if (!menu) return;
      const abrindo = menu.hidden;
      if (abrindo) menu.innerHTML = V.menuDoUsuario();
      menu.hidden = !abrindo;
      if (botao) botao.setAttribute('aria-expanded', abrindo ? 'true' : 'false');
    },

    /* Trocar a empresa ativa é o filtro global do administrador — o mesmo que
       a barra dele e a barra do Pipeline usam. Um estado, três portas. */
    trocarEmpresa: function (id) {
      A.definirFiltros({ tenant: id, usuario: 'todos' });
      fecharMenuUsuario();
      render();
    },

    irDoMenu: function (hash) {
      fecharMenuUsuario();
      location.hash = hash;
    },

    /* Trocar de pessoa é trocar de conta, e conta se troca entrando com ela.
       Alternar sem senha seria dizer que a senha não importa — e o dono de
       cada registro criado é quem está logado, não quem a tela diz que é. */
    trocarDeConta: function () {
      if (!U.confirmar('Sair desta conta e entrar com outra?\n\n' +
        'O que já foi sincronizado continua no servidor. O que estiver só neste aparelho continua aqui.')) return;
      App.sair(true, 'Entre com a outra conta.');
    },

    /* ---------- Filtros do Pipeline ---------- */

    desfazerDescarte: function (id) {
      Store.desfazerDescarte(id);
      render();
    },

    pipelineCampo: function (campo, valor) {
      const m = {};
      m[campo] = valor;
      V.pipelineFiltrar(m);
      render();
    },

    /* Digitar não pode redesenhar a tela a cada tecla: o campo perderia o foco
       no meio da palavra. Mesma solução da tela de Tarefas. */
    pipelineBusca: function (v) {
      V.pipelineFiltrar({ busca: v });
      clearTimeout(App._buscaPipeline);
      App._buscaPipeline = setTimeout(function () { repintarPipeline(); }, 220);
    },

    /* Sugestões IBGE: não redesenhar a gaveta enquanto a pessoa digita.
       A filtragem só muda ao escolher uma sugestão completa, evitando recortes
       involuntários por um nome parcialmente digitado. */
    pipelineLocalidadeDigitar: function (tipo, input) {
      const L = global.IADLocalidades;
      const f = V.pipelineEstado();
      const area = document.getElementById('iad-geo-' + tipo + '-opcoes');
      if (!area || !L) return;
      const uf = f.uf;
      const todas = tipo === 'uf' ? L.buscarEstados(input.value) :
        L.buscar(Array.from(new Set(
          L.lista(uf).concat(L.fallback(uf,Store.dados().contas))
        )),input.value,14).map(function (nome) { return { nome:nome, sigla:nome }; });
      /* Só município selecionado pode ser usado para filtrar, não texto livre
         fora da lista — evita zero resultados por grafia incorreta. */
      area.textContent = '';
      const inicial = document.createElement('button');
      inicial.type = 'button';
      inicial.className = 'iad-geo-item';
      inicial.textContent = tipo === 'uf' ? 'Todos os estados' : 'Todos os municípios';
      inicial.addEventListener('click', function () { App.pipelineLocalidadeEscolher(tipo,''); });
      area.appendChild(inicial);
      todas.forEach(function (item) {
        const botao = document.createElement('button');
        botao.type = 'button';
        botao.className = 'iad-geo-item';
        botao.textContent = tipo === 'uf' ? item.nome + ' (' + item.sigla + ')' : item.nome;
        botao.addEventListener('click', function () {
          App.pipelineLocalidadeEscolher(tipo, tipo === 'uf' ? item.sigla : item.nome);
        });
        area.appendChild(botao);
      });
      if (tipo === 'municipio' && !uf) return;
      if (!todas.length && input.value.trim()) {
        const vazio = document.createElement('span');
        vazio.className = 'iad-geo-vazio';
        vazio.textContent = 'Nenhuma sugestão encontrada.';
        area.appendChild(vazio);
      }
      area.hidden = false;
      input.setAttribute('aria-expanded','true');
    },

    pipelineLocalidadeTecla: function (evento, tipo, input) {
      const caixa = document.getElementById('iad-geo-' + tipo + '-opcoes');
      if (!caixa || caixa.hidden) return;
      const itens = Array.from(caixa.querySelectorAll('button'));
      if (evento.key === 'Escape') {
        caixa.hidden = true;
        input.setAttribute('aria-expanded','false');
        input.value = tipo === 'uf'
          ? global.IADLocalidades.nomeUF(V.pipelineEstado().uf)
          : V.pipelineEstado().municipio;
      } else if (evento.key === 'ArrowDown') {
        evento.preventDefault();
        (itens[0] || input).focus();
      } else if (evento.key === 'Enter') {
        evento.preventDefault();
        if (itens.length) itens[input.value.trim() ? 1 : 0]?.click();
      }
    },

    pipelineLocalidadeEscolher: function (tipo, valor) {
      const L = global.IADLocalidades;
      if (!L) return;
      const field = document.getElementById('iad-geo-' + tipo);
      const opcoes = document.getElementById('iad-geo-' + tipo + '-opcoes');
      if (opcoes) opcoes.hidden = true;
      if (field) field.setAttribute('aria-expanded','false');

      if (tipo === 'uf') {
        const uf = valor ? L.sigla(valor) : '';
        V.pipelineFiltrar({uf:uf,municipio:''});
        const cidade = document.getElementById('iad-geo-municipio');
        if (field) field.value = L.nomeUF(uf);
        if (cidade) {
          cidade.disabled = !uf;
          cidade.value = '';
          cidade.placeholder = uf ? 'Carregando municípios…' : 'Selecione primeiro o estado';
          cidade.setAttribute('aria-expanded','false');
        }
        const lista = document.getElementById('iad-geo-municipio-opcoes');
        if (lista) { lista.hidden = true; lista.textContent = ''; }
        if (uf) App.pipelineLocalidadeCarregar();
        else {
          const info = document.getElementById('iad-geo-info');
          if (info) info.textContent = 'Selecione uma UF para pesquisar os municípios.';
        }
      } else {
        V.pipelineFiltrar({municipio:valor});
        if (field) field.value = valor;
      }
      repintarPipeline();
    },

    pipelineLocalidadeCarregar: function () {
      const L = global.IADLocalidades;
      const uf = V.pipelineEstado().uf;
      const info = document.getElementById('iad-geo-info');
      const campo = document.getElementById('iad-geo-municipio');
      if (!L || !uf || !campo) return;
      if (info) info.textContent = 'Consultando municípios de ' + L.nomeUF(uf) + ' no IBGE…';
      L.municipios(uf).then(function (nomes) {
        if (V.pipelineEstado().uf !== uf || !campo.isConnected) return;
        campo.disabled = false;
        campo.placeholder = 'Digite as primeiras letras';
        if (info) info.textContent = nomes.length + ' municípios disponíveis (IBGE). Busque por nome, com ou sem acento.';
        if (document.activeElement === campo) App.pipelineLocalidadeDigitar('municipio',campo);
      }).catch(function () {
        if (V.pipelineEstado().uf !== uf || !campo.isConnected) return;
        const conhecidas = L.fallback(uf,Store.dados().contas);
        campo.disabled = conhecidas.length === 0;
        campo.placeholder = conhecidas.length ? 'Buscar cidade da carteira' : 'IBGE indisponível';
        if (info) info.textContent = conhecidas.length
          ? 'IBGE indisponível. Mostrando ' + conhecidas.length + ' cidades já cadastradas na carteira.'
          : 'Não foi possível carregar os municípios do IBGE. Verifique a conexão e selecione novamente o estado.';
      });
    },

    pipelineLimpar: function (alvo) {
      if (alvo === 'tudo') {
        V.pipelineLimparTudo();
        if (A.ehAdmin()) A.definirFiltros({ tenant: 'todas', usuario: 'todos' });
      }
      else if (alvo === 'tenant') A.definirFiltros({ tenant: 'todas' });
      else if (alvo === 'usuarioAdmin') A.definirFiltros({ usuario: 'todos' });
      else if (alvo === 'responsavel') V.pipelineFiltrar({ responsavel: 'todos' });
      else if (alvo === 'status') V.pipelineFiltrar({ status: 'abertas' });
      else if (alvo === 'uf') V.pipelineFiltrar({uf:'',municipio:''});
      else if (alvo === 'iad') V.pipelineFiltrar({ iadMin: '', iadMax: '' });
      else if (alvo === 'valor') V.pipelineFiltrar({ valorMin: '', valorMax: '' });
      else if (alvo === 'previsao') V.pipelineFiltrar({ previsaoDe: '', previsaoAte: '' });
      else {
        const m = {};
        m[alvo] = (typeof V.pipelineEstado()[alvo] === 'boolean') ? false : '';
        V.pipelineFiltrar(m);
      }
      U.fecharDialogos();
      render();
    },

    /* A gaveta é uma janela modal encostada na direita: abre, responde a
       pergunta e fecha. Cada mudança já vale na hora — "Ver o resultado" só
       fecha, e existe porque um painel sem botão de sair não parece fechável. */
    pipelineFiltros: function () {
      const dlg = document.createElement('dialog');
      dlg.className = 'gaveta';
      dlg.innerHTML = V.gavetaDeFiltros();
      document.body.appendChild(dlg);
      dlg.addEventListener('close', function () { dlg.remove(); render(); });
      dlg.showModal();
      if (V.pipelineEstado().uf) App.pipelineLocalidadeCarregar();
    },

    /* ---------- Tela de Tarefas ---------- */

    tarefasResponsavel: function (v) { V.tarefasFiltrar({ responsavel: v, pagina: 1 }); render(); },
    tarefasStatus: function (v) { V.tarefasFiltrar({ status: v, pagina: 1 }); render(); },
    tarefasCarteira: function (v) { V.tarefasFiltrar({ carteira: v, pagina: 1 }); render(); },

    /* Os funis do Painel. Recorte próprio, que não mexe no resto da tela. */
    funilFiltrar: function (campo, valor) {
      const m = {}; m[campo] = valor;
      V.definirFiltroFunil(m);
      render();
    },
    funilLimpar: function () { V.limparFiltroFunil(); render(); },
    funilAbrir: function (aberto) { V.definirFunilAberto(aberto); },
    formaDoGrafico: function (id, forma) { V.definirForma(id, forma); render(); },
    verTarefa: function (id) { verTarefa(id); },
    /* Trocar de empresa zera a negociação: a negociação escolhida era de
       outra empresa, e mantê-la deixaria a lista vazia sem explicar por quê. */
    tarefasEmpresa: function (v) { V.tarefasFiltrar({ empresa: v, negocio: '', pagina: 1 }); render(); },
    tarefasNegocio: function (v) { V.tarefasFiltrar({ negocio: v, pagina: 1 }); render(); },
    tarefasBusca: function (v) {
      /* Digitar não pode redesenhar a tela a cada tecla: o campo perderia o
         foco no meio da palavra. O filtro entra, a tabela é repintada, e a
         caixa de busca fica onde está. */
      V.tarefasFiltrar({ busca: v, pagina: 1 });
      clearTimeout(App._buscaTarefa);
      App._buscaTarefa = setTimeout(function () { repintarTarefas(); }, 220);
    },
    tarefasPeriodo: function (de, ate) {
      const m = { pagina: 1 };
      if (de !== null) m.de = de;
      if (ate !== null) m.ate = ate;
      V.tarefasFiltrar(m);
      render();
    },
    tarefasTipo: function (tipo, ligado) {
      const atuais = V.tarefasEstado().tipos.slice();
      const i = atuais.indexOf(tipo);
      if (ligado && i === -1) atuais.push(tipo);
      if (!ligado && i !== -1) atuais.splice(i, 1);
      V.tarefasFiltrar({ tipos: atuais, pagina: 1 });
      render();
    },
    tarefasOrdenar: function (chave) {
      const f = V.tarefasEstado();
      V.tarefasFiltrar(f.ordem === chave ? { crescente: !f.crescente } : { ordem: chave, crescente: true });
      render();
    },
    tarefasPagina: function (n) { V.tarefasFiltrar({ pagina: Math.max(1, n) }); render(); },
    tarefasPorPagina: function (n) { V.tarefasFiltrar({ porPagina: Number(n) || 25, pagina: 1 }); render(); },
    tarefasResumo: function (aberto) { V.tarefasFiltrar({ resumoAberto: !!aberto }); },

    /* O botão do aviso na tela de Configuração. Cria só o que falta, e conta
       quantas criou — repetir o clique não duplica nada, porque a próxima
       leitura já não acha negócio sem tarefa. */
    criarTarefasDoLH: function () {
      const faltando = V.oportunidadesDoLHSemTarefa();
      if (!faltando.length) { alert('Nenhuma negociação do Linked Helper está sem tarefa.'); return; }
      faltando.forEach(criarTarefaAtrasadaDoLH);
      Store.salvar();
      render();
      alert(faltando.length + (faltando.length === 1
        ? ' tarefa criada, vencendo hoje.'
        : ' tarefas criadas, vencendo hoje.') +
        '\n\nElas estão em Tarefas, com a conversa do LinkedIn dentro.');
    },

    /* O índice do manual. Rola até a seção em vez de trocar de rota: o manual
       é uma tela só, e mandar para outra rota faria o botão Voltar do navegador
       sair do manual em vez de subir nele. */
    /* O manual, na seção do e-mail. Existe como botão porque a pergunta
       "como eu ligo a minha caixa?" nasce na aba E-mail, e mandar a pessoa
       procurar no manual é mandar a pessoa desistir. */
    comoLigarMinhaCaixa: function () { App.irNoManual('m-email'); },

    /* A caixa mora na Configuração. Este atalho existe porque a falta dela é
       percebida de dentro da negociação — e mandar a pessoa procurar no menu
       é mandá-la desistir. */
    irParaMinhaCaixa: function () {
      V.definirAbaConfig('email');
      App.ir('#/dados');
      render();
    },

    irNoManual: function (id) {
      if (location.hash !== '#/playbook') { location.hash = '#/playbook'; }
      const navegar = function () {
        if (location.hash !== '#/playbook' || !A.atual()) return;
        const alvo = document.getElementById(id);
        if (alvo) { if (alvo.tagName === 'DETAILS') { alvo.hidden=false; alvo.open=true; } alvo.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      };
      if (global.IADViewsManual) { setTimeout(navegar, 60); return; }
      carregarOpcional('IADViewsManual','views-manual.js').then(function () {
        if (location.hash !== '#/playbook' || !A.atual() || (global.IADNuvem.mandaNoAcesso() && !global.IADNuvem.sessao())) return;
        render(); navegar();
      }).catch(function () { /* o carregador da rota exibe a falha */ });
    },

    semanasDoAprendizado: function (n) { V.definirSemanasDoAprendizado(Number(n) || 8); render(); },

    /* O plano da semana. Escreve na própria tela em vez de abrir diálogo: é
       texto para reler ao lado da tabela que o gerou, não um aviso para
       dispensar. */
    planoDeDesenvolvimento: function () {
      const alvo = document.getElementById('plano-desenvolvimento');
      if (!alvo) return;
      alvo.innerHTML = '<p class="small muted">Lendo as últimas ' + V.semanasDoAprendizado() + ' semanas…</p>';
      const est = Store.dados();
      const ev = E.evolucao(est.oportunidades, est.tarefas || [], V.semanasDoAprendizado());
      IA.planoDeDesenvolvimento(ev).then(function (r) {
        if (!r || r.erro) {
          alvo.innerHTML = '<div class="aviso">Não consegui gerar o plano: ' +
            U.esc((r && r.erro) || 'sem resposta') + '</div>';
          return;
        }
        const lista = function (titulo, itens, classe) {
          if (!itens.length) return '';
          return '<div class="coluna-plano"><h4 class="' + classe + '">' + titulo + '</h4><ul class="small">' +
            itens.map(function (t) { return '<li>' + U.esc(t) + '</li>'; }).join('') + '</ul></div>';
        };
        const mudancas = r.mudancas.map(function (m) {
          return '<li><strong>' + U.esc(m.acao) + '</strong>' +
            (m.porque ? '<span class="tiny muted">Porque: ' + U.esc(m.porque) + '</span>' : '') +
            (m.medir ? '<span class="tiny muted">Como saber se deu certo: ' + U.esc(m.medir) + '</span>' : '') +
            '</li>';
        }).join('');

        alvo.innerHTML =
          (r.leitura ? '<p class="leitura-plano">' + U.esc(r.leitura) + '</p>' : '') +
          '<div class="duas-colunas-plano">' +
            lista('Melhorou', r.indoBem, 'subiu') +
            lista('Piorou', r.indoMal, 'caiu') +
          '</div>' +
          (mudancas
            ? '<h4 style="margin:14px 0 6px">O que mudar na semana que vem</h4>' +
              '<ol class="passos-plano">' + mudancas + '</ol>'
            : '<p class="small muted">A IA não propôs mudança: com esta amostra, ela não tem o que sustentar.</p>') +
          '<p class="tiny muted" style="margin-top:10px">Gerado em ' + U.data(Store.hoje()) +
          ' a partir dos números da tabela acima — e de nada além deles.</p>';
      });
    },

    tarefasLimpar: function (alvo) {
      if (alvo === 'responsavel') V.tarefasFiltrar({ responsavel: 'todos' });
      else if (alvo === 'empresa') V.tarefasFiltrar({ empresa: '', negocio: '' });
      else if (alvo === 'negocio') V.tarefasFiltrar({ negocio: '' });
      else if (alvo === 'periodo') V.tarefasFiltrar({ de: '', ate: '' });
      else if (alvo === 'status') V.tarefasFiltrar({ status: 'todos' });
      else if (alvo === 'carteira') V.tarefasFiltrar({ carteira: 'todas' });
      else if (alvo === 'busca') V.tarefasFiltrar({ busca: '' });
      else if (alvo.indexOf('tipo:') === 0) {
        const nome = alvo.slice(5);
        V.tarefasFiltrar({ tipos: V.tarefasEstado().tipos.filter(function (t) { return t !== nome; }) });
      }
      V.tarefasFiltrar({ pagina: 1 });
      render();
    },

    tarefasMarcar: function (id, ligado) { V.tarefasMarcar([id], ligado); repintarTarefas(); },
    tarefasMarcarPagina: function (ligado) { V.tarefasMarcar(V.tarefasDaPagina(), ligado); repintarTarefas(); },
    tarefasMarcarTudo: function (ligado) { V.tarefasMarcar(V.tarefasVisiveis(), ligado); repintarTarefas(); },
    tarefasLimparSelecao: function () { V.tarefasMarcar(null, false); repintarTarefas(); },

    tarefasAdiar: function () {
      const ids = V.tarefasSelecionadas();
      if (!ids.length) return;
      U.formulario('Adiar ' + ids.length + (ids.length === 1 ? ' tarefa' : ' tarefas'), [
        { id: 'data', rotulo: 'Nova data', tipo: 'date', padrao: Store.hoje() },
        { id: 'motivo', rotulo: 'Por que adiou (opcional)',
          placeholder: 'O cliente pediu, faltou material, agenda cheia…' }
      ], {}, function (d) {
        if (!d.data) return;
        ids.forEach(function (id) { Store.adiarTarefa(id, d.data, d.motivo); });
        V.tarefasMarcar(null, false);
        render();
      });
    },

    /* ---------- ações de uma tarefa só, no cockpit ----------

       A lista tinha duas ações: concluir e excluir. Faltava tudo o que se faz
       com tarefa de verdade — adiar quando o cliente pediu, corrigir o que
       ficou errado, e reabrir a que foi fechada por engano. Sem isso, a única
       forma de consertar era excluir e criar de novo, o que apaga o histórico
       e mente sobre o que aconteceu. */
    adiarUmaTarefa: function (id) {
      const t = Store.tarefa(id);
      if (!t) return;
      U.formulario('Adiar: ' + t.titulo, [
        { id: 'data', rotulo: 'Nova data', tipo: 'date', padrao: t.vencimento },
        { id: 'motivo', rotulo: 'Por que adiou (opcional)',
          placeholder: 'O cliente pediu, faltou material, agenda cheia…' }
      ], {}, function (d) {
        if (!d.data) return;
        Store.adiarTarefa(id, d.data, d.motivo);
        render();
      });
    },

    /* Reabrir existe porque "concluída" é um fato sobre o mundo, e às vezes o
       fato está errado — clicou no quadro errado, a reunião foi desmarcada
       depois de marcada como feita. Sem reabrir, a saída é excluir, que apaga
       a tarefa em vez de corrigi-la. */
    reabrirTarefa: function (id) {
      const t = Store.tarefa(id);
      if (!t || t.status === 'aberta') return;
      if (!U.confirmar('Reabrir "' + t.titulo + '"?\n\n' +
        'Ela volta para a lista de abertas. As evidências que ela já registrou continuam onde estão — ' +
        'reabrir a tarefa não desfaz o que o cliente disse.')) return;
      Store.atualizarTarefa(id, { status: 'aberta', concluidaEm: null, semRegistro: false });
      render();
    },

    tarefasAtribuir: function () {
      const ids = V.tarefasSelecionadas();
      if (!ids.length) return;
      const usuarios = A.usuarios();
      if (!usuarios.length) { alert('Nenhum usuário cadastrado.'); return; }
      U.formulario('Atribuir ' + ids.length + (ids.length === 1 ? ' tarefa' : ' tarefas'), [
        { id: 'donoId', rotulo: 'Responsável', tipo: 'select',
          opcoes: usuarios.map(function (u) { return { valor: u.id, rotulo: u.nome }; }) }
      ], {}, function (d) {
        if (!d.donoId) return;
        ids.forEach(function (id) { Store.atualizarTarefa(id, { donoId: d.donoId }); });
        V.tarefasMarcar(null, false);
        render();
      });
    },

    /* Concluir em lote agora é a mesma coisa que concluir uma: a fila abre a
       tela de contar o que aconteceu para cada tarefa, uma depois da outra.

       O método inteiro depende de uma distinção: riscar a linha é atividade
       nossa; o que move as oito decisões é o que o CLIENTE fez, e isso só
       existe se alguém contar. Fechar cinco tarefas em silêncio deixava o
       funil andando e o índice parado. Quem não quiser contar agora fecha a
       janela: a tarefa fica aberta, esperando, que é mais honesto do que
       fechada e vazia. */
    tarefasConcluir: function () {
      const ids = V.tarefasSelecionadas();
      if (!ids.length) return;
      const abertas = ids.filter(function (id) {
        const t = Store.tarefa(id);
        return t && t.status === 'aberta';
      });
      const comNegocio = abertas.filter(function (id) { return Store.tarefa(id).oportunidadeId; });
      const soltas = abertas.filter(function (id) { return !Store.tarefa(id).oportunidadeId; });
      if (!abertas.length) return;

      /* Tarefa sem negociação não tem o que a IA leia: fecha direto, marcada
         como sem relato, e o aviso diz quantas foram. */
      const fecharSoltas = function () {
        soltas.forEach(function (id) { Store.concluirTarefa(id, Store.hoje(), false, true); });
      };

      if (!comNegocio.length) {
        fecharSoltas();
        V.tarefasMarcar(null, false);
        render();
        alert(soltas.length + (soltas.length === 1 ? ' tarefa fechada' : ' tarefas fechadas') +
          '.\n\nNenhuma estava ligada a uma negociação, então não havia decisão para mover.');
        return;
      }

      U.formulario('Concluir ' + comNegocio.length + (comNegocio.length === 1 ? ' tarefa' : ' tarefas'), [
        { tipo: 'aviso', rotulo: 'Vou abrir uma tela por tarefa para você contar o que aconteceu. ' +
          'É essa leitura que move as oito decisões — sem ela o funil anda e o índice fica parado. ' +
          'Quem não quiser contar uma delas agora é só fechar a janela: aquela tarefa continua aberta.' +
          (soltas.length ? ' ' + soltas.length + (soltas.length === 1
            ? ' tarefa sem negociação será fechada direto.'
            : ' tarefas sem negociação serão fechadas direto.') : '') }
      ], {}, function () {
        fecharSoltas();
        V.tarefasMarcar(null, false);
        contarUmaAUma(comNegocio.slice());
      });
    },

    editarTarefa: function (id) {
      const t = Store.tarefa(id);
      if (!t) return;
      const atual = t.oportunidadeId ? Store.oportunidade(t.oportunidadeId) : null;
      const contas = Store.dados().contas.slice().sort(function (a, b) {
        return String(a.nome).localeCompare(String(b.nome));
      });
      const contaAtual = atual ? atual.contaId : '';
      const aberta = t.status === 'aberta';

      U.formulario('Editar tarefa', [
        /* Mudar a tarefa de negociação é mudar de conta: as duas perguntas
           aparecem juntas, e a de negociação segue a de empresa. Sem isso, a
           lista traria as negociações de toda a carteira e a tarefa acabaria
           num negócio parecido de outra empresa. */
        { tipo: 'secao', rotulo: 'A que negócio esta tarefa pertence' },
        { id: 'contaId', rotulo: 'Empresa', tipo: 'select', padrao: contaAtual,
          lupa: 'Ver os dados desta empresa', opcoes: opcoesDeEmpresa(contas) },
        { id: 'oportunidadeId', rotulo: 'Negociação', tipo: 'select', padrao: t.oportunidadeId || '',
          opcoes: opcoesDeNegocio(contaAtual) },
        { id: 'negocioNovo', rotulo: 'Nome da nova negociação',
          placeholder: 'Reúso da ETE, Água de processo, Torre de resfriamento…' }
      ].concat(camposDoContatoDaTarefa(contaAtual, t))
        .concat([{ tipo: 'secao', rotulo: 'A tarefa' }])
        .concat(camposDaTarefa(t))
        .concat([
        /* Só nesta tela: aqui a tarefa já existe, então marcar "Já foi feita"
           é encerrá-la, e encerrar passa pela leitura da IA como em todo
           lugar. O recado aparece só quando a escolha muda de fato. */
        { id: 'avisoConclusao', tipo: 'aviso', rotulo: aberta
          ? 'Ao salvar, a tarefa é concluída e a IA lê os documentos anexados para reler as oito decisões. ' +
            'Para colar uma ata, responder as quatro perguntas do fim de reunião ou marcar o próximo passo, ' +
            'use Concluir na lista de tarefas.'
          : 'Ao salvar, a tarefa volta a ficar aberta, com a conclusão de ' +
            U.data(t.concluidaEm || t.vencimento) + ' desfeita.' }
      ]), {}, function (d, docs) {
        if (!d.titulo) { alert('A tarefa precisa de um assunto.'); return; }
        const alvo = resolverNegocioDaTarefa(d);
        if (!alvo) return;
        /* Mudar a data por aqui é correção, não adiamento: quem adia usa o
           botão de adiar, e é ele que conta. Misturar os dois apagaria o
           sinal de "esta tarefa já foi empurrada quatro vezes". */
        const comQuem = contatoDaTarefa(alvo, d);
        Store.atualizarTarefa(id, {
          titulo: d.titulo, descricao: d.descricao || '', tipo: d.tipo,
          vencimento: d.vencimento || t.vencimento,
          hora: d.hora || '', donoId: d.donoId || null,
          oportunidadeId: alvo.id, decisaoAlvo: d.decisaoAlvo || '',
          contatoId: comQuem ? comQuem.id : (d.contatoId === NOVO_CONTATO ? t.contatoId : (d.contatoId || null))
        });
        /* A situação decide o que acontece depois de salvar. Concluir daqui é
           o mesmo Concluir do rodapé e da listinha: uma porta só. Os documentos
           viajam junto em vez de serem anexados aqui — quem vai lê-los é a tela
           seguinte, e anexar nas duas gravaria o mesmo arquivo duas vezes. */
        const quer = d.situacao === 'feita';
        if (aberta && quer) { concluirDaEdicao(alvo, id, d, docs); return; }
        /* Antes: anexar uma ATA a uma tarefa já concluída só guardava o blob.
           Não havia leitura porque a situação continuava "feita"; a tela
           mostrava "com relato" mas nenhuma evidência nova aparecia. */
        const materialNovo = textoDosDocumentos(docs);
        const errosDeLeitura = (docs || []).filter(function (x) { return x.erro; });
        anexarAoRegistro(docs, { oportunidadeId: alvo.id, contaId: alvo.contaId,
          tarefaId: id, categoria: 'Ata de reunião' }, function (gravacao) {
          if (!aberta && !quer) { App.reabrirTarefa(id); return; }
          render();
          if (errosDeLeitura.length) {
            alert('Documento anexado, mas a extração de conteúdo falhou em:\n\n' +
              errosDeLeitura.map(function (x) { return x.nome + ': ' + x.erro; }).join('\n') +
              '\n\nA tarefa não foi usada como evidência. Corrija o arquivo e tente novamente.');
          }
          if (!quer || !docs || !docs.length || !(materialNovo.trim().length >= 60)) return;
          if (!gravacao || !gravacao.ok || errosDeLeitura.length) return;
          if (tarefaEmCurso) {
            alert('Outra leitura de tarefa ainda está em andamento. Use "Analisar ata" nesta tarefa para repetir depois.');
            return;
          }
          const tAtual=Store.tarefa(id);
          const contato=tAtual && tAtual.contatoId ? Store.contato(tAtual.contatoId) : null;
          tarefaEmCurso={
            tarefaId:id,tipoTarefa:tAtual ? tAtual.tipo : '',
            titulo:tAtual ? tAtual.titulo : '',
            descricao:tAtual ? (tAtual.descricao || '') : '',
            decisaoAlvo:tAtual ? (tAtual.decisaoAlvo || '') : '',
            contato:contato ? contato.nome : '',
            quando:tAtual ? (tAtual.concluidaEm || Store.hoje()) : Store.hoje()
          };
          App.processarReuniao(alvo.id,materialNovo,true,[],function () {
            tarefaEmCurso=null;
          });
        });
      }, function (dlg) {
        U.ligarDocumentos(dlg, 'arquivo');
        pintarAnexosDaTarefa(dlg, id);
        ligarPainelDeMetodo(dlg);
        ligarEmpresaENegocio(dlg);
        ligarContatoDaTarefa(dlg, atual);
        /* O recado da conclusão só faz sentido quando a escolha muda. */
        const situacao = dlg.querySelector('[name="situacao"]');
        const avisar = function () {
          U.mostrarCampos(dlg, ['avisoConclusao'], (situacao.value === 'feita') !== !aberta);
        };
        situacao.addEventListener('change', avisar);
        avisar();
        /* As duas ligações acima repintam os selects a partir da empresa, e
           repintar apaga o que estava escolhido. Devolver aqui é o que faz
           "Editar" abrir mostrando a tarefa como ela é, e não como ela
           começaria se fosse nova. */
        const negocio = dlg.querySelector('[name="oportunidadeId"]');
        if (negocio && t.oportunidadeId) negocio.value = t.oportunidadeId;
        const comQuem = dlg.querySelector('[name="contatoId"]');
        if (comQuem && t.contatoId) comQuem.value = t.contatoId;
      /* Nada de Concluir nem Excluir no rodapé. Um formulário só faz duas
         coisas: salvar ou desistir. Concluir ali disputava com o campo
         Situação, que é onde a conclusão mora, e Excluir ao lado de Salvar
         convidava ao clique errado. As duas ações são da lista de tarefas,
         onde já estavam. */
      });
    },

    /* Leitura voluntária de ATA já anexada. O formulário antigo de Editar
       tarefa gravava com categoria "Outro", sem tarefaId. Assim, o caso que
       motivou a correção ficaria invisível se só buscássemos "Ata de reunião".
       A recuperação legada é limitada a mesma oportunidade e data e exige
       confirmação; documentos "Outro" ambíguos devem ser reenviados para
       gerar vínculo seguro, nunca atribuídos à tarefa por suposição. */
    reanalisarAtaTarefa: function (id) {
      const tarefa=Store.tarefa(id);
      const op=tarefa && tarefa.oportunidadeId ? Store.oportunidade(tarefa.oportunidadeId) : null;
      if (!tarefa || !op) {
        alert('Não encontrei a tarefa e sua negociação na carteira autorizada.');
        return;
      }
      if (tarefaEmCurso) {
        alert('Já existe uma análise de tarefa em andamento.');
        return;
      }
      if (!Arq.disponivel() || !Arq.obter) {
        alert('Os anexos locais não podem ser acessados neste navegador.');
        return;
      }
      const origem= function (vinculado) {
        if (!vinculado) {
          /* Sem vínculo técnico, não atribuir a fala ao contato ou tarefa. */
          return { tarefaId:null, tipoTarefa:'Documento antigo',
            titulo:'Anexo antigo sem tarefa de origem confirmada',
            descricao:'Origem da tarefa não comprovada', decisaoAlvo:'',
            contato:'', quando:tarefa.concluidaEm || Store.hoje() };
        }
        const p=tarefa.contatoId ? Store.contato(tarefa.contatoId) : null;
        return { tarefaId:id,tipoTarefa:tarefa.tipo || '',
          titulo:tarefa.titulo || '',descricao:tarefa.descricao || '',
          decisaoAlvo:tarefa.decisaoAlvo || '',
          contato:p ? p.nome : '',
          quando:tarefa.concluidaEm || Store.hoje() };
      };
      Arq.listar({ oportunidadeId:op.id }).then(function (metas) {
        const ligados=metas.filter(function (x) { return x.tarefaId===id; });
        const dia=tarefa.concluidaEm || Store.hoje();
        const legados=metas.filter(function (x) {
          return !x.tarefaId && x.categoria==='Ata de reunião' && x.data===dia;
        });
        /* Fluxo antigo de Editar tarefa gravava a ata com categoria "Outro".
           Só oferece esse candidato se for o ÚNICO documento "Outro" do dia
           na mesma oportunidade; mais de um significa vínculo ambíguo. */
        const semVinculo=metas.filter(function (x) {
          return !x.tarefaId && (x.categoria==='Outro' || !x.categoria) &&
            x.data===dia && /\.(pdf|docx|txt|md|rtf)$/i.test(x.nome || '');
        });
        if (!ligados.length && !legados.length && semVinculo.length>1) {
          alert('Foram encontrados vários anexos antigos sem vínculo com esta tarefa:\n\n• '+
            semVinculo.map(function (x) { return x.nome; }).join('\n• ')+
            '\n\nNão posso escolher a ata correta automaticamente. Abra Editar tarefa '+
            'e anexe novamente somente o documento desta reunião.');
          return;
        }
        const selecionados=ligados.length ? ligados :
          (legados.length ? legados : semVinculo.slice(0,1));
        if (!selecionados.length) {
          alert('Não há ata desta tarefa disponível neste navegador.\n\n' +
            'Os anexos antigos ficam no IndexedDB local, não são sincronizados com o servidor. ' +
            'Se o documento estiver em outro aparelho, abra Editar tarefa e anexe a ata novamente.');
          return;
        }
        const nomes=selecionados.map(function (x) { return x.nome; }).join('\n• ');
        const historico=Array.isArray(op.eventos) && op.eventos.some(function (x) {
          return x.tipo==='decision' && x.tarefaId===id;
        });
        const avisoLegado=ligados.length ? '' :
          '\n\nATENÇÃO: esses anexos antigos não possuem vínculo técnico com a tarefa. '+
          'Foram encontrados pela oportunidade, categoria e data. '+
          'Confira se pertencem a esta reunião; não serão atribuídos como prova da tarefa.';
        const avisoDuplicado=historico ?
          '\n\nEsta tarefa JÁ possui evidências no histórico. Reanalisar pode duplicá-las.' : '';
        if (!U.confirmar('Ler estes anexos e analisar as evidências?\n\n• '+
          nomes+avisoLegado+avisoDuplicado+
          '\n\nA análise nunca apaga as evidências anteriores. Confirma?')) return;
        return Promise.all(selecionados.map(function (m) {
          return Arq.obter(m.id).then(function (r) {
            if (r.meta.oportunidadeId!==op.id ||
                (r.meta.tarefaId && r.meta.tarefaId!==id))
              throw new Error('O arquivo não pertence à negociação/tarefa selecionada.');
            return r.arquivo;
          });
        })).then(function (arquivos) {
          return carregarOpcional('IADDocumentos','documentos.js').then(function (D) {
            return D.lerVarios(arquivos);
          });
        }).then(function (lidos) {
          const falhas=lidos.filter(function (d) { return d.erro; });
          const texto=textoDosDocumentos(lidos);
          if (falhas.length) {
            alert('Não foi possível extrair todos os anexos:\n\n'+
              falhas.map(function (d) {return d.nome+': '+d.erro;}).join('\n')+
              '\n\nNenhum conteúdo parcial foi enviado à IA.');
            return;
          }
          if (texto.trim().length < 60) {
            alert('Não foi possível extrair texto suficiente da ata. ' +
              'Para PDFs digitalizados é necessário OCR; uma ata em Word ou texto selecionável pode ser usada.');
            return;
          }
          if (!IA.disponivel()) {
            alert('A ata foi lida localmente, mas o assistente de IA não está disponível. '+
              'Confira Configuração → Assistente de IA. Nenhuma evidência foi alterada.');
            return;
          }
          tarefaEmCurso=origem(ligados.length>0);
          App.processarReuniao(op.id,texto,true,[],function () {
            tarefaEmCurso=null;
          });
        });
      }).catch(function (e) {
        tarefaEmCurso=null;
        alert('Falha ao recuperar ou ler a ata desta tarefa:\n\n'+
          ((e && e.message) || 'Erro desconhecido.'));
      });
    },

    /* Criar tarefa a partir da tela de Tarefas: um caminho só. O formulário é
       o mesmo do cockpit, com dois campos a mais no topo — empresa e
       negociação — porque aqui nenhum dos dois é conhecido ainda. */
    novaTarefaLivre: function () {
      if (!Store.dados().contas.length) {
        if (U.confirmar('Nenhuma empresa cadastrada. Cadastrar uma agora?')) App.novaConta();
        return;
      }
      App.novaTarefa(null);
    },

    /* ---------- Arquivos ---------- */
    /* Um arquivo por vez era o que a tela permitia, e a pasta de um negócio
       real tem dez: o dossiê, a proposta, a planilha de precificação, o
       questionário de diagnóstico, a ata, o levantamento de dados. Anexar dez
       documentos exigia abrir o seletor dez vezes e responder três perguntas
       dez vezes — trinta e três gestos para uma coisa só. É assim que anexo
       deixa de ser feito, e o negócio fica sem a prova que já existe no disco
       de quem vende.

       Agora o seletor aceita vários e o formulário vem uma vez, com uma linha
       por arquivo. A categoria vem sugerida pelo nome: "REUNIÃO HEINEKEN ITU -
       18 09 2026" é ata, "Propostas Heineken (2)" é proposta. Sugerida, não
       decidida — o nome do arquivo é pista, não fato, e quem confirma é quem
       sabe o que tem dentro. */
    anexar: function (opId) {
      if (!Arq.disponivel()) { alert('Este navegador não guarda anexos.'); return; }
      const entrada = document.createElement('input');
      entrada.type = 'file';
      entrada.multiple = true;
      entrada.onchange = function () {
        const escolhidos = Array.prototype.slice.call(entrada.files || []);
        if (escolhidos.length) perguntarSobreOsAnexos(opId, escolhidos);
      };
      entrada.click();
    },

    /* ================= O QUADRO FINANCEIRO DA PROPOSTA =================

       Tudo aqui mexe em `op.quadro` e repinta. O que NÃO repinta é a prévia:
       repintar a tela a cada tecla digitada mataria o cursor no meio do
       número, e um campo que perde o foco enquanto se digita é um campo que
       não se usa duas vezes. */

    lerArquivosDaProposta: function (opId) {
      const entrada = document.createElement('input');
      entrada.type = 'file';
      entrada.multiple = true;
      entrada.onchange = function () {
        const escolhidos = Array.prototype.slice.call(entrada.files || []);
        if (escolhidos.length) lerParaOQuadro(opId, escolhidos);
      };
      entrada.click();
    },

    /* A prévia: recalcula o placar sem repintar a tela.

       Lê os valores direto dos campos — é a única fonte certa enquanto a
       pessoa digita, porque o modelo só recebe o valor quando o campo perde o
       foco. Monta uma cópia do quadro com o que está escrito AGORA e troca só
       o bloco dos três números. */
    quadroPrevia: function (opId) {
      const Q = global.IADQuadro;
      const op = Store.oportunidade(opId);
      if (!op || !op.quadro || !Q) return;

      const copia = JSON.parse(JSON.stringify(Q.versaoAtiva(op.quadro)));
      const porId = function (lista, id) {
        return (lista || []).filter(function (x) { return x.id === id; })[0];
      };
      Array.prototype.forEach.call(document.querySelectorAll('[data-previa]'), function (el) {
        const partes = String(el.getAttribute('data-previa')).split(':');
        const onde = partes[0], id = partes[1], campo = partes[2];
        const valor = el.type === 'checkbox' ? el.checked : el.value;
        if (onde === 'quadro') { copia[campo] = valor; return; }
        const alvo = porId(onde === 'linha' ? copia.linhas : copia.premissas, id);
        if (!alvo) return;
        alvo[campo] = (campo === 'ligada') ? !!valor : Q.numero(valor);
      });

      const caixa = document.getElementById('placar-quadro');
      if (!caixa) return;
      /* `placarDoQuadro` devolve o bloco MAIS o parágrafo de aviso; aqui só o
         bloco é trocado, então o que vem depois do </div> é descartado. */
      const inteiro = V.__placarDoQuadro(Q.totais(copia), Q);
      const fim = inteiro.indexOf('</div><p');
      caixa.outerHTML = fim === -1 ? inteiro : inteiro.slice(0, fim + 6);
    },

    quadroLinha: function (opId, linhaId, campo, valor) {
      mexerNoQuadro(opId, function (q) {
        const l = (q.linhas || []).filter(function (x) { return x.id === linhaId; })[0];
        if (!l) return;
        if (campo === 'quantidade' || campo === 'valor') l[campo] = global.IADQuadro.numero(valor);
        else l[campo] = String(valor || '');
        /* Mexeu, é seu. A marca da IA sai para o balão parar de prometer uma
           origem que o número já não tem. */
        if (campo !== 'tipo') { l.daIa = false; l.origem = l.origem ? l.origem + ' (editado)' : ''; }
      });
    },

    quadroLinhaNova: function (opId, tipo) {
      mexerNoQuadro(opId, function (q) {
        q.linhas = (q.linhas || []).concat([{
          id: global.IADQuadro.novoId('l'), rotulo: '', quantidade: 1, valor: 0,
          tipo: tipo === 'mensal' ? 'mensal' : 'unico', cenarios: {}, origem: '', daIa: false
        }]);
      });
    },

    quadroLinhaFora: function (opId, linhaId) {
      mexerNoQuadro(opId, function (q) {
        q.linhas = (q.linhas || []).filter(function (x) { return x.id !== linhaId; });
      });
    },

    /* A caixa que diz se a linha entra naquela forma de negócio. É a peça que
       faz os cenários existirem: o que separa WaaS de Venda não é desconto, é
       QUAIS linhas entram em cada uma. */
    quadroLinhaCenario: function (opId, linhaId, cenarioId, marcado) {
      mexerNoQuadro(opId, function (q) {
        const l = (q.linhas || []).filter(function (x) { return x.id === linhaId; })[0];
        if (!l) return;
        /* Linha sem marca nenhuma vale para todos — então desmarcar a
           primeira caixa precisa primeiro escrever o estado "está em todos",
           senão desmarcar uma apagaria a regra inteira e a linha continuaria
           aparecendo em tudo. */
        const vazio = !l.cenarios || !Object.keys(l.cenarios).filter(function (k) { return l.cenarios[k]; }).length;
        if (vazio) {
          l.cenarios = {};
          (q.cenarios || []).forEach(function (c) { l.cenarios[c.id] = true; });
        }
        l.cenarios[cenarioId] = !!marcado;
      });
    },

    quadroPremissa: function (opId, pId, campo, valor) {
      mexerNoQuadro(opId, function (q) {
        const p = (q.premissas || []).filter(function (x) { return x.id === pId; })[0];
        if (!p) return;
        if (campo === 'ligada') p.ligada = !!valor;
        else if (campo === 'percentual') {
          p.percentual = global.IADQuadro.numero(valor);
          /* Premissa que ganhou número passa a contar; a que perdeu volta a
             ser condição comercial. O tipo segue o conteúdo em vez de ficar
             preso ao que a IA decidiu na leitura. */
          p.tipo = p.percentual ? 'percentual' : 'texto';
        } else p[campo] = String(valor || '');
      });
    },

    quadroPremissaNova: function (opId) {
      mexerNoQuadro(opId, function (q) {
        q.premissas = (q.premissas || []).concat([{
          id: global.IADQuadro.novoId('p'), rotulo: '', tipo: 'percentual', percentual: 0,
          observacao: '', incideEm: 'mensal', ligada: true, origem: '', daIa: false
        }]);
      });
    },

    quadroPremissaFora: function (opId, pId) {
      mexerNoQuadro(opId, function (q) {
        q.premissas = (q.premissas || []).filter(function (x) { return x.id !== pId; });
      });
    },

    quadroCampo: function (opId, campo, valor) {
      mexerNoQuadro(opId, function (q) {
        if (campo === 'prazoMeses' || campo === 'validadeDias') {
          q[campo] = Math.max(0, Math.round(global.IADQuadro.numero(valor)));
        } else q[campo] = String(valor || '').slice(0, 160);
      });
    },

    quadroCenarioNovo: function (opId) {
      mexerNoQuadro(opId, function (q) {
        const usados = (q.cenarios || []).map(function (c) { return c.id; });
        let n = 1;
        while (usados.indexOf('c' + n) !== -1) n++;
        q.cenarios = (q.cenarios || []).concat([{ id: 'c' + n, nome: 'Cenário ' + n, nota: '' }]);
      });
    },

    quadroCenarioNome: function (opId, cId, nome) {
      mexerNoQuadro(opId, function (q) {
        const c = (q.cenarios || []).filter(function (x) { return x.id === cId; })[0];
        if (c) c.nome = String(nome || '').slice(0, 40);
      });
    },

    quadroUsarCenario: function (opId, cId) {
      mexerNoQuadro(opId, function (q) { q.cenarioAtivo = cId; });
    },

    /* ---------- as versões ---------- */

    quadroVerVersao: function (opId, vId) {
      mexerNoQuadro(opId, null, function (pasta) { pasta.ativa = vId; });
    },

    quadroNomeDaVersao: function (opId, vId, nome) {
      mexerNoQuadro(opId, null, function (pasta) {
        const v = pasta.versoes.filter(function (x) { return x.id === vId; })[0];
        if (v) v.nome = String(nome || '').slice(0, 48) || v.nome;
      });
    },

    /* Precificação nova é proposta nova. Cria a aba e já abre o seletor de
       arquivos: criar uma aba vazia e deixar a pessoa procurar o botão seria
       pedir dois cliques para uma intenção só. */
    quadroNovaProposta: function (opId) {
      const Q = global.IADQuadro;
      const op = Store.oportunidade(opId);
      if (!op || !Q) return;
      const pasta = JSON.parse(JSON.stringify(Q.daPasta(op.quadro)));
      /* O número é o da PRÓXIMA, contando as que existem — e não o tamanho da
         lista mais um, que repetiria "Proposta 2" depois de apagar a segunda. */
      let n = 1;
      const usados = {};
      pasta.versoes.forEach(function (v) {
        const m = /Proposta\s+(\d+)/.exec(String(v.nome || ''));
        if (m) usados[Number(m[1])] = true;
      });
      while (usados[n]) n++;
      const nova = Q.novaVersao(n);
      pasta.versoes.push(nova);
      pasta.ativa = nova.id;
      Store.atualizarOportunidade(opId, { quadro: pasta });
      render();
      global.App.lerArquivosDaProposta(opId);
    },

    quadroApagarVersao: function (opId, vId) {
      const Q = global.IADQuadro;
      const op = Store.oportunidade(opId);
      if (!op || !Q) return;
      const pasta = JSON.parse(JSON.stringify(Q.daPasta(op.quadro)));
      const v = pasta.versoes.filter(function (x) { return x.id === vId; })[0];
      if (!v) return;
      if (!U.confirmar('Apagar "' + (v.nome || 'esta proposta') + '"?\n\nOs arquivos continuam onde ' +
        'estão; o que se perde é o que foi lido e o que você editou nesta aba. As outras propostas ' +
        'deste negócio não são tocadas.')) return;
      pasta.versoes = pasta.versoes.filter(function (x) { return x.id !== vId; });
      /* Sem versão nenhuma, a pasta inteira some: a aba volta a ser a tela de
         quem ainda não leu nada, que é a verdade. */
      if (!pasta.versoes.length) {
        Store.atualizarOportunidade(opId, { quadro: null });
        render();
        return;
      }
      if (pasta.ativa === vId) pasta.ativa = pasta.versoes[0].id;
      Store.atualizarOportunidade(opId, { quadro: pasta });
      render();
    },

    /* O quadro mora na aba; o pipeline, a previsão e os gráficos leem `valor`
       e `valorMensal`. Sem esta ponte o vendedor montaria o quadro e o resto
       do app continuaria mostrando o número velho — duas verdades sobre o
       mesmo negócio, que é a doença que este app existe para não ter.

       É um botão e não automático de propósito: enquanto ele estuda cenários,
       mexer na previsão da empresa a cada tecla seria mentir para todo mundo
       que lê o pipeline. Ele decide quando o estudo virou proposta. */
    quadroLevarParaONegocio: function (opId) {
      const Q = global.IADQuadro;
      const op = Store.oportunidade(opId);
      if (!op || !op.quadro) return;
      const v = Q.versaoAtiva(op.quadro);
      const t = Q.totais(v);
      const cena = (v.cenarios || []).filter(function (c) {
        return c.id === t.cenario;
      })[0] || {};
      if (!U.confirmar('Levar o cenário "' + (cena.nome || 'atual') + '" de "' + (v.nome || 'esta proposta') +
        '" para o negócio?\n\n' +
        'Valor do negócio: ' + U.moeda(t.entrada) + '\n' +
        'Valor mensal: ' + U.moeda(t.mensal) + '\n' +
        'Prazo: ' + t.meses + ' meses\n\n' +
        'É isso que o pipeline, a previsão e os gráficos passam a mostrar.')) return;
      Store.atualizarOportunidade(opId, {
        valor: t.entrada, valorMensal: t.mensal, prazoContratoMeses: t.meses
      });
      render();
      alert('Levado. O negócio agora vale ' + U.moeda(t.entrada) + ' de entrada e ' +
        U.moeda(t.mensal) + ' por mês.');
    },

    abrirArquivo: function (id) {
      Arq.abrir(id).catch(function (e) { alert(e.message); });
    },

    excluirArquivo: function (id, opId) {
      if (!U.confirmar('Excluir este anexo definitivamente?')) return;
      Arq.excluir(id).then(function () { pintarArquivos(opId); });
    },

    /* ---------- Importação por planilha ---------- */
    importarCsv: function (tipo) {
      const entrada = document.createElement('input');
      entrada.type = 'file';
      entrada.accept = '.csv,text/csv';
      entrada.onchange = function () {
        const arquivo = entrada.files[0];
        if (!arquivo) return;
        const leitor = new FileReader();
        leitor.onload = function () {
          try {
            const analisado = Csv.parse(String(leitor.result));
            if (!analisado.registros.length) { alert('A planilha está vazia ou sem cabeçalho.'); return; }
            const prévia = Csv.analisar(tipo, analisado.registros);
            const resumo = 'Importar ' + tipo + ':\n\n' +
              '• ' + prévia.novos.length + ' registro(s) novos\n' +
              '• ' + prévia.duplicados.length + ' já existentes (serão ignorados)\n' +
              '• ' + prévia.invalidos.length + ' com problema\n' +
              (prévia.invalidos.length
                ? '\nProblemas:\n' + prévia.invalidos.slice(0, 5).map(function (i) { return 'linha ' + i.linha + ': ' + i.motivo; }).join('\n') + '\n'
                : '') +
              '\nConfirmar a importação?';
            if (!prévia.novos.length) { alert(resumo.replace('\nConfirmar a importação?', '')); return; }
            if (!U.confirmar(resumo)) return;
            const total = Csv.importar(tipo, prévia.novos);
            alert(total + ' registro(s) importados.');
            render();
          } catch (e) {
            alert('Não foi possível ler a planilha: ' + e.message);
          }
        };
        leitor.readAsText(arquivo, 'utf-8');
      };
      entrada.click();
    },

    baixarModelo: function (tipo) {
      baixar(Csv.modelo(tipo), 'modelo-' + tipo + '.csv', 'text/csv;charset=utf-8');
    },

    /* ---------- Grupo comprador, gate e desfecho ---------- */
    ligarStakeholder: function (opId) {
      const op = Store.oportunidade(opId);
      const disponiveis = Store.contatosDaConta(op.contaId).filter(function (c) { return op.stakeholders.indexOf(c.id) === -1; });
      if (!disponiveis.length) {
        if (U.confirmar('Nenhum contato disponível nesta conta. Cadastrar um agora?')) App.novoContato(op.contaId);
        return;
      }
      U.formulario('Vincular ao buying group', [
        { id: 'contatoId', rotulo: 'Pessoa', tipo: 'select', opcoes: disponiveis.map(function (c) { return { valor: c.id, rotulo: c.nome + ' — ' + c.papel }; }) }
      ], {}, function (d) {
        Store.vincularStakeholder(op, d.contatoId);
        Store.salvar();
        render();
      });
    },

    ligarTodosStakeholders: function (opId) {
      const op = Store.oportunidade(opId);
      if (!op) return;
      const soltos = Store.contatosDaConta(op.contaId).filter(function (c) {
        return op.stakeholders.indexOf(c.id) === -1;
      });
      if (!soltos.length) return;
      soltos.forEach(function (c) { Store.vincularStakeholder(op, c.id); });
      Store.salvar();
      render();
    },

    removerStakeholder: function (opId, contatoId) {
      const op = Store.oportunidade(opId);
      op.stakeholders = op.stakeholders.filter(function (id) { return id !== contatoId; });
      Store.salvar();
      render();
    },

    liberarGate: function (opId) {
      const quem = prompt('Quem autoriza emitir a proposta sem qualificação mínima? (fica registrado)');
      if (!quem) return;
      Store.atualizarOportunidade(opId, { gateLiberadoPor: quem });
      Store.registrarEvento(opId, { tipo: 'activity', titulo: 'Proposal Gate liberado manualmente por ' + quem, canal: 'CRM' });
      render();
    },

    /* Encerrar tem três saídas, e a distinção entre duas delas é o que faz o
       Aprendizado servir para alguma coisa.

       Perda: o cliente DECIDIU e a escolha não foi a nossa. Houve disputa e
       existe um vencedor — a pergunta útil é por que perdemos a comparação.
       Desistência: ninguém decidiu nada, o projeto parou de existir dentro do
       cliente. Aqui não houve comparação nenhuma, e insistir em analisar
       "por que perdemos" é analisar uma disputa que não aconteceu.

       Parada não está aqui: conta que ainda não amadureceu vai para nutrição,
       que é outro botão e outro estado. */
    encerrar: function (opId) {
      const op = Store.oportunidade(opId);
      if (!op) return;
      const r = E.resumo(op);

      const listaDe = function (tipo) {
        if (tipo === 'perda') return P.MOTIVOS_PERDA;
        if (tipo === 'desistencia') return P.MOTIVOS_DESISTENCIA;
        return [];
      };

      U.formulario('Encerrar negócio', [
        { id: 'tipo', rotulo: 'Desfecho', tipo: 'select',
          opcoes: P.DESFECHOS.map(function (d) { return { valor: d.id, rotulo: d.rotulo + ' — ' + d.pergunta }; }) },
        { tipo: 'slot', slot: 'motivos' },
        { id: 'data', rotulo: 'Data do fechamento', tipo: 'date', padrao: Store.hoje(), largura: 'metade' },
        { id: 'valorFinal', rotulo: 'Valor final (R$)', tipo: 'number', padrao: op.valor, largura: 'metade' },
        { id: 'concorrente', rotulo: 'Quem ganhou (se houve concorrente)' },
        { id: 'motivo', rotulo: 'O que aconteceu, em uma ou duas linhas', tipo: 'textarea', voz: true }
      ], {}, function (d) {
        const escolhido = listaDe(d.tipo).filter(function (m) { return m.id === d.motivoId; })[0];
        if (d.tipo !== 'ganho' && !escolhido) {
          alert('Escolha o motivo. É ele que faz o Aprendizado do painel valer alguma coisa — ' +
            'texto livre vira dez versões da mesma frase e nenhuma conclusão.');
          return;
        }
        Store.fecharOportunidade(opId, Object.assign({}, d, {
          motivoId: escolhido ? escolhido.id : '',
          motivoRotulo: escolhido ? escolhido.rotulo : '',
          iadFinal: r.iad,
          coverageFinal: r.coverage.percentual,
          evidenceAgeFinal: r.evidenceAge,
          diasEmAberto: E.diasEntre(op.criadoEm)
        }));
        render();
      }, function (dlg) {
        /* A lista de motivos muda com o desfecho: perder uma disputa e o
           cliente parar de decidir não têm um motivo em comum. */
        const tipo = dlg.querySelector('[name="tipo"]');
        const alvo = dlg.querySelector('[data-motivos]');
        const pintar = function () {
          const lista = listaDe(tipo.value);
          if (!lista.length) { alvo.innerHTML = ''; return; }
          alvo.innerHTML = '<label class="campo"><span>Motivo</span><select name="motivoId">' +
            '<option value="">— escolha —</option>' +
            lista.map(function (m) {
              return '<option value="' + m.id + '">' + U.esc(m.rotulo) + '</option>';
            }).join('') + '</select></label>';
        };
        tipo.addEventListener('change', pintar);
        pintar();
      });
    },

    /* ---------- nutrição ---------- */
    /* A quarta saída, e a única que não fecha nada. "O processo parou" quase
       nunca quer dizer que o negócio morreu: quer dizer que a conta ainda não
       chegou no momento dela. Encerrar por desistência aqui seria mentir no
       relatório e, pior, apagar a conta da agenda de todo mundo. */
    /* ---------- o trânsito em lote entre carteira e nutrição ---------- */

    /* Filtrar e marcar repintam SÓ o conteúdo, guardando rolagem, foco e
       cursor. Era daqui que vinha a queixa do Alexandre: cada clique numa
       caixinha da lista de 98 devolvia o topo da tela, e ele passava o dia
       rolando de volta. */
    filtroNutricao: function (campo, valor) {
      V.filtroNutricao(campo, valor);
      if (!repintarNutricao()) render();
    },

    marcarNutricao: function (lado, id, sim) {
      V.marcarNutricao(lado, id, sim);
      if (!repintarNutricao()) render();
    },

    marcarTodosNutricao: function (lado) {
      const visiveis = V.visiveisDaNutricao(lado);
      const marcados = V.marcadosDaNutricao(lado);
      const desmarcar = marcados.length === visiveis.length;
      visiveis.forEach(function (op) { V.marcarNutricao(lado, op.id, !desmarcar); });
      if (!repintarNutricao()) render();
    },

    /* Vários de uma vez, com UM motivo e UMA data para o lote.

       Perguntar negócio a negócio derrotaria o propósito da tela — e quem
       triagem noventa leads de uma campanha está respondendo a mesma coisa
       noventa vezes. O detalhe continua por negócio, para quem quiser. */
    moverParaNutricao: function () {
      pedirNutricaoEmLote(V.marcadosDaNutricao('pipeline'), V.limparMarcasDaNutricao);
    },

    /* ---------- Seleção em lote no Pipeline ----------
       O mesmo trabalho que a tela de Nutrição faz, feito de onde a pessoa já
       está. Sair da tela para reencontrar os mesmos cinco negócios numa lista
       diferente é o atrito que faz a triagem nunca acontecer. */
    selecionarNoPipeline: function (ligar) {
      V.ligarSelecaoDoPipeline(ligar === undefined ? true : !!ligar);
      if (!repintarPipeline()) render();
    },

    marcarNoPipeline: function (id) {
      V.marcarNoPipeline(id);
      if (!repintarPipeline()) render();
    },

    marcarTodosNoPipeline: function () {
      V.marcarTodosNoPipeline();
      if (!repintarPipeline()) render();
    },

    /* Juntar em lote, da seleção do Pipeline.

       Não é um laço em cima de `juntarOportunidades`: aquele confirma e avisa
       uma vez por juntação, e três marcadas virariam três confirmações e três
       alertas — e quem clica em três confirmações seguidas para de ler na
       segunda. Aqui a conta é feita antes, a pergunta é uma só, e o trabalho
       de verdade continua sendo o `Store.juntarOportunidades`. */
    juntarSelecionadas: function () {
      const marcadas = V.marcadasNoPipeline();
      if (marcadas.length < 2) {
        alert('Marque pelo menos duas negociações da mesma empresa.');
        return;
      }
      const contas = {};
      marcadas.forEach(function (o) { contas[o.contaId || '(sem)'] = true; });
      if (Object.keys(contas).length !== 1) {
        alert('As marcadas são de empresas diferentes, e juntar apagaria um negócio de verdade.\n\n' +
          'Se a EMPRESA é que está duplicada, junte as empresas primeiro em ' +
          'Configuração → Juntar empresas.');
        return;
      }

      const evidenciasDe = function (o) {
        return (o.eventos || []).filter(function (e) { return e.tipo === 'decision'; }).length;
      };

      /* O padrão é a de mais evidência do cliente, e não a de maior IAD: nota
         alta sem evidência é exatamente o que este app existe para desconfiar.
         Mas quem escolhe é o vendedor — o título de quem fica sobrevive, e o
         título bom raramente é o que a importação gerou. */
      const ordenadas = marcadas.slice().sort(function (a, b) {
        return (evidenciasDe(b) - evidenciasDe(a)) || (E.iad(b) - E.iad(a));
      });

      const opcoes = ordenadas.map(function (o) {
        return { valor: o.id,
          rotulo: o.titulo + ' — ' + o.etapa + ' · IAD ' + E.iad(o) +
            ' · ' + evidenciasDe(o) + ' evidência(s)' +
            (o.valor ? ' · ' + U.moeda(o.valor) : '') };
      });

      const conta = Store.conta(marcadas[0].contaId);
      U.formulario('Juntar ' + marcadas.length + ' negociações numa só', [
        { tipo: 'aviso', rotulo: 'Todas as ' + marcadas.length + ' são da ' +
          ((conta && conta.nome) || 'mesma empresa') + '. Histórico, pessoas, tarefas, sinais e ' +
          'anexos passam para a que você escolher; as outras deixam de existir. ' +
          'O título, o valor, a previsão e a etapa de quem fica são os que sobrevivem.' },
        { id: 'fica', rotulo: 'Qual delas fica', tipo: 'select', opcoes: opcoes }
      ], { fica: opcoes[0].valor }, function (d) {
        if (!d.fica) return;
        App.confirmarJuntarLote(d.fica, marcadas.filter(function (o) { return o.id !== d.fica; }));
      });
    },

    confirmarJuntarLote: function (ficaId, outras) {
      const fica = Store.oportunidade(ficaId);
      if (!fica || !outras.length) return;

      /* Tudo calculado ANTES de mexer em nada. É este texto que torna a
         confirmação uma decisão, e não um reflexo. */
      const tarefas = Store.dados().tarefas;
      let eventos = 0, evid = 0, pessoas = 0, tar = 0;
      outras.forEach(function (o) {
        eventos += (o.eventos || []).length;
        evid += (o.eventos || []).filter(function (e) { return e.tipo === 'decision'; }).length;
        pessoas += (o.stakeholders || []).length;
        tar += tarefas.filter(function (t) { return t.oportunidadeId === o.id; }).length;
      });

      const sobem = (P.DIMENSOES || []).map(function (dim) {
        const maior = outras.reduce(function (m, o) {
          return Math.max(m, (o.dims || {})[dim.id] || 0);
        }, 0);
        const atual = fica.dims[dim.id] || 0;
        return maior > atual ? dim.nome + ' ' + atual + '→' + maior : null;
      }).filter(Boolean);

      const linhas = [
        'Juntar ' + outras.length + ' negociação(ões) dentro de "' + fica.titulo + '"?',
        '',
        'Deixam de existir:',
      ].concat(outras.map(function (o) { return '• ' + o.titulo; })).concat([
        '',
        'Passam para "' + fica.titulo + '":',
        '• ' + eventos + ' registro(s) de histórico, sendo ' + evid + ' evidência(s) do cliente',
        '• ' + pessoas + ' pessoa(s) do grupo comprador',
        '• ' + tar + ' tarefa(s), os sinais e os anexos',
        '',
        sobem.length
          ? 'Notas que sobem (a evidência que as sustenta vem junto): ' + sobem.join(', ')
          : 'Nenhuma nota muda.',
        '',
        'Valor, previsão e etapa de "' + fica.titulo + '" NÃO mudam.',
        'Isto não tem como desfazer.'
      ]);

      if (!U.confirmar(linhas.join('\n'))) return;

      const Arq = global.IADArquivos;
      const total = { eventos: 0, stakeholders: 0, tarefas: 0, sinais: 0, arquivos: 0 };
      const erros = [];
      /* Sequencial de propósito: cada juntação lê e reescreve a mesma
         negociação que fica. Em paralelo, a segunda sobrescreveria a primeira. */
      const passo = function (i) {
        if (i >= outras.length) {
          V.ligarSelecaoDoPipeline(false);
          render();
          alert('Pronto.\n\n' + total.eventos + ' registro(s) de histórico, ' +
            total.stakeholders + ' pessoa(s), ' + total.tarefas + ' tarefa(s), ' +
            total.sinais + ' sinal(is) e ' + total.arquivos + ' anexo(s) agora estão em "' +
            fica.titulo + '".' +
            (erros.length ? '\n\nCom ressalva: ' + erros.join(' ') : '') +
            '\n\nO histórico registra cada junção, para a pergunta "onde foi parar aquele ' +
            'negócio" ter resposta.');
          return;
        }
        const vaiId = outras[i].id;
        const r = Store.juntarOportunidades(ficaId, vaiId);
        if (!r.ok) { erros.push(r.erro); passo(i + 1); return; }
        total.eventos += r.eventos; total.stakeholders += r.stakeholders;
        total.tarefas += r.tarefas; total.sinais += r.sinais;

        /* Os anexos moram no IndexedDB, fora do estado — vão por fora e depois.
           Falhar aqui não desfaz o resto: o pior caso é um anexo ainda preso ao
           id antigo, e a mensagem final diz isso em vez de ficar calada. */
        if (Arq && Arq.repontar) {
          Arq.repontar(vaiId, ficaId).then(function (n) {
            total.arquivos += (n || 0);
            passo(i + 1);
          }, function (e) {
            erros.push('não consegui mover os anexos de "' + outras[i].titulo + '" (' +
              ((e && e.message) || 'erro') + ') — eles não foram apagados, só continuam presos ao id antigo.');
            passo(i + 1);
          });
        } else {
          passo(i + 1);
        }
      };
      passo(0);
    },

    nutrirSelecionadas: function () {
      pedirNutricaoEmLote(V.marcadasNoPipeline(), function () {
        V.ligarSelecaoDoPipeline(false);
      });
    },

    devolverAoPipeline: function () {
      const escolhidas = V.marcadosDaNutricao('nutricao');
      if (!escolhidas.length) return;
      if (!U.confirmar('Devolver ' + escolhidas.length + ' negócio(s) à carteira ativa?\n\n' +
        'Cada um volta para o grupo que a decisão do cliente indicar, e passa a contar na previsão.')) return;
      escolhidas.forEach(function (op) { Store.retomarNutricao(op.id, 'Devolvida em lote'); });
      V.limparMarcasDaNutricao();
      render();
      alert(escolhidas.length + ' negócio(s) de volta à carteira.');
    },

    colocarEmNutricao: function (opId) {
      const op = Store.oportunidade(opId);
      if (!op) return;
      U.formulario('Colocar em nutrição', [
        { tipo: 'aviso', rotulo: 'O negócio continua aberto e sai da previsão. Volta sozinho ' +
          'quando o cliente produzir qualquer evidência nova — é esse o sinal que a nutrição espera.' },
        { id: 'motivo', rotulo: 'O que precisa acontecer para esta conta ficar pronta', tipo: 'select',
          opcoes: P.MOTIVOS_NUTRICAO.map(function (m) { return { valor: m.id, rotulo: m.rotulo }; }) },
        { id: 'prazo', rotulo: 'Quando voltar a olhar', tipo: 'select',
          opcoes: P.PRAZOS_NUTRICAO.map(function (p) { return { valor: String(p.dias), rotulo: p.rotulo }; }) },
        { id: 'motivoTexto', rotulo: 'Detalhe (opcional)', tipo: 'textarea', voz: true,
          placeholder: 'Ex.: contrato com o concorrente vence em março; o Fábio pediu para voltar depois da safra.' }
      ], { prazo: '90' }, function (d) {
        const m = P.MOTIVOS_NUTRICAO.filter(function (x) { return x.id === d.motivo; })[0];
        Store.colocarEmNutricao(opId, {
          motivo: m ? m.rotulo : '',
          motivoTexto: d.motivoTexto || '',
          revisarEm: Store.daquiADias(Number(d.prazo) || 90)
        });
        render();
      });
    },

    retomarNutricao: function (opId) {
      const op = Store.oportunidade(opId);
      if (!op || !op.nutricao) return;
      if (!U.confirmar('Tirar da nutrição e devolver à carteira ativa?\n\n' +
        'Ela volta para o grupo que a decisão do cliente indicar.')) return;
      Store.retomarNutricao(opId, 'Retomada à mão');
      render();
    },

    reabrir: function (opId) {
      if (!U.confirmar('Reabrir este negócio? A foto do fechamento será descartada.')) return;
      Store.reabrirOportunidade(opId);
      render();
    },

    /* ---------- Dados ---------- */
    exportar: function () {
      baixar(Store.exportar(), 'iad-crm-' + Store.hoje() + '.json', 'application/json');
    },

    importar: function () {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/json';
      input.onchange = function () {
        const arquivo = input.files[0];
        if (!arquivo) return;
        const leitor = new FileReader();
        leitor.onload = function () {
          try { Store.importar(leitor.result); render(); alert('Dados importados.'); }
          catch (e) { alert('Não foi possível importar: ' + e.message); }
        };
        leitor.readAsText(arquivo);
      };
      input.click();
    },

    limpar: function () {
      if (!U.confirmar('Apagar todos os dados deste dispositivo? Os anexos permanecem.')) return;
      /* O botão mais destrutivo do app era o único sem passo atrás: baixar do
         servidor guardava cópia antes de escrever, e "Apagar tudo" não
         guardava nada. Ficava ao contrário de como deveria ser. */
      Store.guardarCopiaDeSeguranca('antes de apagar tudo deste aparelho');
      Store.limpar();
      location.hash = '#/hoje';
      render();
    },

    carregarDemo: function () {
      if (carregandoDemo) return;
      carregandoDemo = true;
      /* Confirmar DEPOIS de carregar o script, com a carteira mais recente:
         jamais tomar a decisão destrutiva antes de uma Promise pendente. */
      return carregarOpcional('IADSeed','seed.js').then(function (Seed) {
        if (Store.dados().oportunidades.length &&
          !U.confirmar('Isso substitui os dados atuais. Continuar?')) return;
        Seed.carregar();
        location.hash = '#/hoje';
        render();
      }).catch(function (e) {
        alert('Não foi possível carregar a demonstração. Seus dados foram preservados. ' +
          ((e && e.message) || 'Verifique a conexão e tente novamente.'));
      }).finally(function () { carregandoDemo = false; });
    },

    /* ---------- Nuvem ---------- */
    diagnosticarConexao: async function () {
      const alvo=document.getElementById('diagnostico-conexao');
      if(!alvo)return;
      const padrao=(global.IADConfig||{}).supabase||{};
      const N=global.IADNuvem;
      const atual=N&&N.config?N.config():{};
      const hospedar=function(url) {
        try{return new URL(url).hostname;}catch(e){return 'endereço inválido';}
      };
      const oficial=hospedar(padrao.url),emUso=hospedar(atual.url);
      const divergente=String(padrao.url||'').replace(/\/+$/,'')!==
        String(atual.url||'').replace(/\/+$/,'')||
        String(padrao.chave||'')!==String(atual.chave||'');
      const aviso=divergente
        ? 'Este navegador não usa integralmente a configuração oficial. '
        : 'O navegador usa a configuração oficial. ';
      alvo.textContent='Verificando a conexão diretamente com o Supabase oficial...';
      try {
        if(!padrao.url||!padrao.chave)throw Error('Configuração oficial ausente');
        const response=await fetch(padrao.url.replace(/\/+$/,'')+'/auth/v1/health',{
          method:'GET',headers:{apikey:padrao.chave},cache:'no-store',mode:'cors'
        });
        if(!alvo.isConnected)return;
        alvo.textContent=aviso+'Projeto oficial: '+oficial+
          '. Servidor configurado neste navegador: '+emUso+
          '. O navegador recebeu HTTP '+response.status+
          ' do servidor oficial. Isso comprova comunicação com essa origem, não valida a sua sessão nem a carteira. '+
          (divergente?'Use a recuperação guiada do servidor oficial somente após conferir edições pendentes.':
            'Se o erro persistir, pode envolver sessão, permissões ou outra consulta do CRM.');
      } catch(e) {
        if(!alvo.isConnected)return;
        alvo.textContent=aviso+'Projeto oficial: '+oficial+
          '. Servidor configurado: '+emUso+
          '. O navegador não conseguiu concluir a consulta oficial. Confira rede, DNS, VPN, extensões e antivírus; '+
          'a carteira e as edições locais não foram alteradas.';
      }
    },
    restaurarConexaoOficial: function () {
      const N=global.IADNuvem,oficial=(global.IADConfig||{}).supabase||{};
      if(global.location.hostname!=='www.iadcrm.com.br'||!N||!oficial.url||!oficial.chave)return;
      const atual=N.config();
      if(atual.url===oficial.url&&atual.chave===oficial.chave){
        alert('A configuração do servidor já é a oficial. Use Diagnosticar conexão.');return;
      }
      const cas=N.diagnosticoPendenciasCAS?N.diagnosticoPendenciasCAS():null;
      const sinc=global.IADSincronia&&global.IADSincronia.estado?global.IADSincronia.estado():null;
      if(!cas||!cas.disponivel||cas.quantidade>0||(sinc&&sinc.naFila)){
        alert('A conexão NÃO foi alterada: existem edições ainda não confirmadas ou a fila local não pôde ser verificada. '+
          'Antes de mudar o servidor, salve uma cópia das edições e procure a recuperação CAS. '+
          'Não limpe os dados do navegador.');return;
      }
      if(!U.confirmar('Este navegador está configurado para outro servidor Supabase.\n\n'+
        'Restaurar a conexão oficial do IaD CRM? Isso modifica somente o endereço e a chave pública deste navegador. '+
        'Não apaga sua carteira, cookies ou filas locais. Poderá ser necessário entrar novamente.'))return;
      N.salvarConfig({url:oficial.url,chave:oficial.chave});
      location.reload();
    },
    configurarNuvem: function () {
      const N = global.IADNuvem;
      U.formulario('Conectar ao Supabase', [
        { id: 'url', rotulo: 'URL do projeto', placeholder: 'https://xxxxxxxx.supabase.co' },
        { id: 'chave', rotulo: 'Chave pública (anon / publishable)' }
      ], N.config(), function (d) {
        if (!d.url || !d.chave) { alert('Preencha os dois campos.'); return; }
        N.salvarConfig(d);
        render();
      });
    },

    entrarNuvem: function () {
      const N = global.IADNuvem;
      U.formulario('Entrar na nuvem', [
        { id: 'email', rotulo: 'E-mail' },
        { id: 'senha', rotulo: 'Senha', tipo: 'password' }
      ], {}, function (d) {
        recadoNuvem('Entrando…');
        N.entrar(d.email, d.senha)
          .then(function () { return N.meuPerfil(); })
          .then(function (perfil) {
            N.guardarPerfilNaSessao(perfil);
            render();
            recadoNuvem(perfil && perfil.tenant_id
              ? 'Conectado. Use "Sincronizar agora" para enviar e receber.'
              : 'Conectado. Defina sua empresa antes de sincronizar.');
          })
          .catch(function (e) { render(); recadoNuvem('Não entrou: ' + e.message, true); });
      });
    },

    cadastrarNuvem: function () {
      const N = global.IADNuvem;
      U.formulario('Criar acesso na nuvem', [
        { id: 'nome', rotulo: 'Seu nome' },
        { id: 'email', rotulo: 'E-mail' },
        { id: 'whatsapp', rotulo: 'WhatsApp' },
        { id: 'senha', rotulo: 'Senha (mínimo 6 caracteres)', tipo: 'password' }
      ], {}, function (d) {
        if (!d.email || (d.senha || '').length < 6) { alert('Informe e-mail e uma senha de ao menos 6 caracteres.'); return; }
        recadoNuvem('Criando…');
        N.cadastrar(d.email, d.senha, { nome: d.nome, whatsapp: d.whatsapp })
          .then(function (r) {
            render();
            recadoNuvem(r && r.access_token
              ? 'Acesso criado e conectado. Defina sua empresa.'
              : 'Acesso criado. Confirme o e-mail que o Supabase acabou de enviar e depois clique em "Entrar na nuvem".');
          })
          .catch(function (e) { render(); recadoNuvem('Não foi possível criar: ' + e.message, true); });
      });
    },

    /* Este botão só sabia CRIAR empresa — e quem chega aqui quase sempre JÁ
       TEM uma, com a carteira inteira dentro dela: o que se perdeu foi o
       vínculo, não a empresa. Criar uma segunda nesse estado é o pior desfecho
       possível: some tudo da tela, o servidor continua com os dados, e nada
       no app diz o que aconteceu. Agora ele pergunta primeiro. */
    definirEmpresaNuvem: function () { App.resolverEmpresaDaNuvem(); },

    resolverEmpresaDaNuvem: function () {
      const N = global.IADNuvem;
      /* Sem empresa no perfil, o RLS só deixa listar `tenants` quem é
         administrador — para os outros a lista volta vazia, e aí criar é mesmo
         a única saída pelo app. Dizer isso é melhor do que oferecer uma lista
         vazia sem explicação. */
      N.empresasDaNuvem().then(function (l) { return l || []; }, function () { return []; })
        .then(function (lista) {
          if (!lista.length) return App.criarEmpresaDaNuvem(true);

          U.formulario('Minha empresa na nuvem', [
            { tipo: 'aviso', rotulo: 'O seu usuário não está ligado a nenhuma empresa, e por isso ' +
              'nada sobe. Se a sua carteira já está no servidor, o que se perdeu foi o vínculo — ' +
              'escolha a empresa dela aqui. Criar uma nova começa do zero e não traz nada de volta.' },
            { id: 'tenantId', rotulo: 'Entrar numa empresa que já existe', tipo: 'select',
              opcoes: lista.map(function (t) { return { valor: t.id, rotulo: t.nome || t.id }; })
                .concat([{ valor: '@nova', rotulo: '— criar uma empresa nova —' }]) }
          ], {}, function (d) {
            if (d.tenantId === '@nova') return App.criarEmpresaDaNuvem(false);
            if (!d.tenantId) return;
            recadoNuvem('Ligando o seu usuário à empresa…');
            /* O próprio dono pode gravar o próprio perfil: a política
               `perfis_atualizacao` do schema permite `id = auth.uid()`. */
            N.salvarPerfil({ tenant_id: d.tenantId })
              .then(function () { return N.meuPerfil(); })
              .then(function (perfil) {
                N.guardarPerfilNaSessao(perfil);
                render();
                recadoNuvem('Pronto. Agora clique em "Tentar salvar de novo" na faixa, ' +
                  'ou em "Sincronizar agora" aqui embaixo.');
              })
              .catch(function (e) { render(); recadoNuvem('Falhou: ' + e.message, true); });
          });
        });
    },

    criarEmpresaDaNuvem: function (unicaSaida) {
      const N = global.IADNuvem;
      const campos = [];
      if (unicaSaida) {
        campos.push({ tipo: 'aviso', rotulo: 'Não consegui listar empresas no servidor. Ou não existe ' +
          'nenhuma, ou o seu usuário ainda não tem permissão para vê-las — só quem administra ' +
          'enxerga a lista de fora de uma empresa. Se a sua carteira já está no servidor, ' +
          'criar aqui NÃO a traz de volta: peça a quem administra, ou rode ' +
          'nuvem/socorro-perfil-sem-empresa.sql no SQL Editor do Supabase.' });
      }
      campos.push({ id: 'nome', rotulo: 'Nome da empresa' }, { id: 'cnpj', rotulo: 'CNPJ' });

      U.formulario('Criar empresa na nuvem', campos, {}, function (d) {
        if (!d.nome) return;
        recadoNuvem('Criando empresa…');
        N.criarMinhaEmpresa(d.nome, d.cnpj)
          .then(function () { return N.meuPerfil(); })
          .then(function (perfil) {
            N.guardarPerfilNaSessao(perfil);
            render();
            recadoNuvem('Empresa definida. Agora pode sincronizar.');
          })
          .catch(function (e) { render(); recadoNuvem('Falhou: ' + e.message, true); });
      });
    },

    /* A consulta que responde "onde foram parar", para colar no SQL Editor.
       Curta de propósito: um arquivo de noventa linhas é um convite a deixar
       para depois. */
    /* ---------- a ponte de cada empresa ----------

       Cada empresa que usa o sistema precisa do endereço DELA para colar no
       Linked Helper. É o mesmo worker para todas — mas o endereço carrega o
       identificador da empresa, e é ele que separa os baldes. Sem isso, a
       primeira que mandasse buscar levava a prospecção de todas.

       A chave de escrita não fica guardada em lugar nenhum do app, e é por
       isso que ela é digitada aqui a cada vez: são duas chaves de propósito, a
       de escrita vive no Cloudflare e a de leitura no navegador. Guardar as
       duas no mesmo lugar seria desfazer a separação que as criou. */
    webhookDaEmpresa: async function (tenantId) {
      const N=global.IADNuvem,ctx=contextoFinder(),hash=location.hash;if(!ctx||!A.ehAdmin())return;
      const valido=()=>contextoFinder()===ctx&&location.hash===hash&&A.ehAdmin();
      try{const rows=await N.gestaoRPC('iad_conexoes',{p_tenant:tenantId});if(!valido())return;if(!Array.isArray(rows))throw Error('Consulta de conexões inválida.');
        const corp=rows.find(r=>r.canal==='lh'&&r.escopo==='empresa');if(corp){if(!corp.ativo||!corp.tem_segredo)throw Error('Ponte corporativa inativa ou sem credencial. Confira Acessos e conexões.');const r=await N.gestaoRPC('iad_lh_webhook',{p_tenant:tenantId,p_conexao:corp.id});if(!valido())return;if(r?.estado!=='ok'||!r.url)throw Error('Webhook automático indisponível.');try{await navigator.clipboard.writeText(r.url);if(valido())alert('Webhook corporativo copiado. Use o mesmo endereço nos Linked Helpers das SDRs desta empresa.');}catch{if(valido())prompt('Copie o webhook corporativo para o Linked Helper:',r.url);}return;}
      }catch(e){if(valido())alert('Não foi possível copiar o webhook: '+e.message);return;}
      // Sem conexão corporativa: preserva o fluxo legado já existente.
      if(!valido())return;
      const I = global.IADIntegracoes;
      const c = I.config();
      /* A lista da tela de administração vem do servidor e vive em
         empresasNuvem — não em estado.tenants, que é a cópia local de quem
         está logado. Procurar no lugar errado fazia o título dizer "esta
         empresa" justamente na tela onde há várias. */
      const empresa = (empresasNuvem || []).filter(function (t) { return t.id === tenantId; })[0] ||
        (Store.dados().tenants || []).filter(function (t) { return t.id === tenantId; })[0];
      const nome = empresa ? empresa.nome : 'esta empresa';

      if (!c.url) {
        alert('Configure primeiro o endereço da ponte em Configuração → Linked Helper.\n\n' +
          'É o mesmo endereço para todas as empresas: o que muda é o identificador no fim.');
        return;
      }

      /* A primeira versão desta janela pedia só "a chave de escrita" e mostrava
         a URL de exemplo logo acima. Quem abriu colou a URL inteira no campo da
         chave — e o endereço saiu com a URL dentro de si, codificada. O erro
         foi meu: pedi uma coisa mostrando outra ao lado.

         Agora o campo diz o que É uma chave (uma palavra, não um endereço), o
         endereço da ponte aparece separado e só de leitura, e colar algo que
         parece URL avisa em vez de montar lixo. */
      U.formulario('Webhook do Linked Helper — ' + nome, [
        { tipo: 'aviso', rotulo: 'Este é o endereço que a SDR cola no Linked Helper, nas campanhas desta empresa. ' +
          'A chave de escrita não fica guardada: serve só para montar o endereço agora.' },
        { id: 'chave', rotulo: 'Chave de escrita (CHAVE_ESCRITA do Cloudflare)',
          placeholder: 'uma palavra, não um endereço. Ex.: escrita-rio-claro-2648' }
      ], {}, function () { /* nada a salvar: a janela existe para copiar */ }, function (dlg) {
        /* O endereço se remonta a cada tecla: quem cola a chave vê o resultado
           na hora, em vez de confirmar no escuro e descobrir depois. */
        const campo = dlg.querySelector('[name="chave"]');
        const caixa = document.createElement('div');
        caixa.style.marginTop = '10px';
        campo.closest('.campo').parentNode.appendChild(caixa);

        const pintar = function () {
          const chave = campo.value.trim();
          /* Chave com "://" ou "?" é URL colada no campo errado. Montar o
             endereço assim mesmo produziria algo que parece certo e nunca
             funciona — o pior tipo de erro para descobrir depois. */
          const pareceUrl = /:\/\/|\?|workers\.dev/i.test(chave);
          const url = I.enderecoDeEntrada(pareceUrl ? '' : chave, tenantId);

          caixa.innerHTML =
            (pareceUrl
              ? '<div class="aviso">Isso é um endereço, não uma chave. A chave de escrita é a palavra que você ' +
                'definiu no Cloudflare em <code>CHAVE_ESCRITA</code> — algo como ' +
                '<code>escrita-rio-claro-2648</code>. O endereço da ponte o app já sabe.</div>'
              : '') +
            '<p class="tiny muted" style="margin:0 0 6px"><strong>Endereço desta empresa</strong> — cole no campo ' +
            '<strong>Webhook URL</strong> do Linked Helper:</p>' +
            '<pre class="endereco-ponte">' + U.esc(url) + '</pre>' +
            '<div class="row" style="margin-top:8px">' +
            '<button type="button" class="btn mini" data-copiar>Copiar endereço</button>' +
            (chave && !pareceUrl
              ? '<button type="button" class="btn ghost mini" data-testar>Testar este endereço</button>'
              : '') +
            '<span class="tiny muted" data-aviso></span></div>' +
            '<div data-veredito></div>' +
            '<p class="tiny muted" style="margin:10px 0 0">Três partes: o <strong>endereço da ponte</strong> (o app ' +
            'já sabe, veio de Configuração → Linked Helper), a <strong>chave de escrita</strong> em <code>k=</code>, ' +
            'e o <strong>identificador desta empresa</strong> em <code>e=</code> — é ele que separa a prospecção ' +
            'dela da das outras.</p>';

          /* Provar antes de colar. O endereço só é conferível fazendo o
             caminho inteiro — gravar com uma chave, ler com a outra —, e sem
             isso a descoberta de que ele está errado leva semanas e chega
             como "não entrou lead nenhum". */
          const botaoTeste = caixa.querySelector('[data-testar]');
          if (botaoTeste) botaoTeste.addEventListener('click', function () {
            const alvo = caixa.querySelector('[data-veredito]');
            botaoTeste.disabled = true;
            alvo.innerHTML = '<p class="tiny muted" style="margin:8px 0 0">Gravando um lead de teste, lendo de volta e apagando…</p>';
            I.testarPonte(campo.value.trim(), tenantId).then(function () {
              botaoTeste.disabled = false;
              alvo.innerHTML = '<div class="aviso" style="margin-top:8px">' +
                '<strong>A ponte aceitou, guardou e devolveu.</strong> As duas chaves estão certas e o ' +
                'identificador da empresa também. Pode colar este endereço no Linked Helper. ' +
                'O lead de teste já foi apagado.</div>';
            }, function (e) {
              botaoTeste.disabled = false;
              alvo.innerHTML = '<div class="aviso faixa-aviso" style="margin-top:8px">' +
                '<strong>Não fechou:</strong> ' + U.esc(e.message) + '</div>';
            });
          });

          caixa.querySelector('[data-copiar]').addEventListener('click', function () {
            const aviso = caixa.querySelector('[data-aviso]');
            const feito = function () { aviso.textContent = 'copiado'; };
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(url).then(feito, function () { prompt('Copie:', url); });
            } else {
              prompt('Copie:', url);
            }
          });
        };
        campo.addEventListener('input', pintar);
        pintar();
      });
    },

    copiarConsultaDeOnde: function () {
      const texto = [
        '-- Onde estão as contas e as oportunidades, por empresa.',
        '-- Rode no Supabase → SQL Editor (ele passa por cima do RLS).',
        'select t.nome as empresa, c.tenant_id, count(*) as contas',
        '  from public.contas c left join public.tenants t on t.id = c.tenant_id',
        ' group by 1,2 order by contas desc;',
        '',
        'select t.nome as empresa, o.tenant_id, count(*) as oportunidades',
        '  from public.oportunidades o left join public.tenants t on t.id = o.tenant_id',
        ' group by 1,2 order by oportunidades desc;'
      ].join('\n');
      const pronto = function () { alert('Consulta copiada. Cole no SQL Editor do Supabase e rode.'); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(texto).then(pronto, function () { prompt('Copie:', texto); });
      } else {
        prompt('Copie:', texto);
      }
    },

    /* Pergunta ao servidor o que ele acha de quem está chamando e escreve o
       veredito na própria tela. É o que fecha o caso sem ninguém abrir o SQL
       Editor: as três causas de pipeline vazio se distinguem pelas respostas
       de sou_gestor(), meu_tenant() e a contagem que o RLS deixa passar. */
    perguntarAoServidor: function () {
      const alvo = document.getElementById('resposta-servidor');
      if (!alvo) return;
      alvo.innerHTML = '<p class="small muted">Perguntando ao servidor…</p>';
      const N = global.IADNuvem;

      Promise.all([N.comoOServidorMeVe(), N.primeirasLinhas('contas'), N.primeirasLinhas('oportunidades')])
        .then(function (r) {
          const v = r[0], contas = r[1], ops = r[2];
          const eu = A.atual() || {};
          const linhas = [];
          const diz = function (rot, texto) {
            linhas.push('<li><strong>' + U.esc(rot) + ':</strong> ' + texto + '</li>');
          };

          diz('sou_gestor() existe no banco', v.souGestor.existe
            ? 'sim, e devolveu <strong>' + String(v.souGestor.valor) + '</strong>'
            : '<strong class="atrasado">NÃO</strong> — a correção 5 nunca rodou neste servidor');
          diz('meu_tenant()', v.meuTenant.existe ? U.esc(String(v.meuTenant.valor)) : 'função ausente');
          diz('sou_admin()', v.souAdmin.existe ? String(v.souAdmin.valor) : 'função ausente');
          diz('Empresa do seu perfil', U.esc(eu.tenantId || '(nenhuma)'));
          const quanto = function (r) {
            if (r.erro) return '<span class="atrasado">' + U.esc(r.erro) + '</span>';
            if (!r.tem) return '<strong class="atrasado">nenhuma</strong>';
            return r.quantas >= r.limite ? 'pelo menos ' + r.limite : String(r.quantas);
          };
          diz('Contas que o servidor deixa você ler', quanto(contas));
          diz('Oportunidades que o servidor deixa você ler', quanto(ops));

          /* O veredito, que é o ponto de tudo isto: uma frase e o que fazer. */
          let veredito;
          if (!v.souGestor.existe) {
            veredito = 'A correção 5 não foi aplicada neste servidor. Sem ela o gestor é tratado como ' +
              'vendedor comum e só vê o que tem o dono_id dele — e estas contas foram criadas por outro ' +
              'login seu. <strong>Rode nuvem/correcao-05-gestor.sql no SQL Editor.</strong>';
          } else if (v.souGestor.valor !== true) {
            veredito = 'A correção está aplicada, mas o servidor não considera você gestor: o papel na ' +
              'tabela perfis não é gestor nem admin. <strong>Um administrador precisa mudar o seu papel</strong> ' +
              'em Cadastros → Usuários.';
          } else if (v.meuTenant.existe && String(v.meuTenant.valor) !== String(eu.tenantId || '')) {
            veredito = 'O servidor diz que a sua empresa é outra: <strong>' + U.esc(String(v.meuTenant.valor)) +
              '</strong>, e o app está trabalhando com ' + U.esc(eu.tenantId || '(nenhuma)') +
              '. Saia e entre de novo para o app pegar a empresa certa.';
          } else if (contas.erro || ops.erro) {
            veredito = 'O servidor recusou a leitura em vez de devolver uma lista vazia — ' +
              'isso é erro de permissão ou de instalação, não carteira vazia. ' +
              '<strong>Me mande este quadro.</strong>';
          } else if (contas.tem || ops.tem) {
            /* O servidor tem registros. Só é problema do app se a tela estiver
               vazia — e quem abre este diagnóstico nem sempre está vendo zero.
               Dizer "o app mostrou zero" para quem está olhando a carteira
               cheia faz a pessoa duvidar do que está na frente dela. */
            const aqui = Store.diagnostico().colecoes;
            const visiveis = function (nome) {
              const l = aqui.filter(function (c) { return c.colecao === nome; })[0];
              return l ? l.visiveis : 0;
            };
            const naTela = visiveis('contas') + visiveis('oportunidades');
            veredito = naTela > 0
              ? 'Está tudo no lugar: o servidor tem registros para você e o app está ' +
                'mostrando ' + naTela + '. <strong>Nada a corrigir aqui.</strong>'
              : 'O servidor tem registros para você e o app está mostrando zero. ' +
                '<strong>Aí o problema é do app</strong> — me mande este quadro.';
          } else {
            veredito = 'Você é gestor, na empresa certa, e o servidor não tem nenhuma conta nesta empresa. ' +
              'Os seus registros estão em <strong>outra empresa</strong> — ou nunca chegaram ao servidor. ' +
              (v.souAdmin.valor === true
                ? 'Como você é administrador, o próprio servidor me deixa olhar as outras empresas: a lista ' +
                  'abaixo diz qual dos dois é o caso.'
                : 'Quem sabe qual dos dois é o administrador, ou esta consulta no SQL Editor do Supabase.' +
                  '<button class="btn ghost mini" onclick="App.copiarConsultaDeOnde()">Copiar a consulta</button>');
          }

          alvo.innerHTML = '<ul class="small" style="margin:10px 0">' + linhas.join('') + '</ul>' +
            '<div class="aviso faixa-aviso">' + veredito + '</div>' +
            '<div id="onde-estao"></div>';

          /* O administrador consegue a resposta sem sair do app: o RLS devolve
             as linhas das outras empresas só para ele. */
          if (v.souAdmin.valor === true) mostrarOndeEstao();
        }, function (e) {
          alvo.innerHTML = '<div class="aviso">Não consegui perguntar: ' + U.esc(e.message) + '</div>';
        });
    },

    /* O diagnóstico vira texto para colar numa mensagem. É a diferença entre
       "sumiu tudo" e um relato que dá para responder. */
    copiarDiagnostico: function () {
      const d = Store.diagnostico();
      const linhas = [
        'DIAGNÓSTICO IAD CRM — ' + new Date().toISOString(),
        'Usuário: ' + (d.usuario || '?') + ' (' + (d.login || '?') + ') · papel ' + (d.papel || '?'),
        'Empresa: ' + (d.minhaEmpresa || '(nenhuma)') + ' [' + (d.meuTenantId || 'sem id') + ']',
        d.filtrosDoAdmin ? 'Recorte de admin: ' + JSON.stringify(d.filtrosDoAdmin) : '',
        '',
        'Coleções (guardados / visíveis):',
        d.colecoes.map(function (c) { return '  ' + c.colecao + ': ' + c.guardados + ' / ' + c.visiveis; }).join('\n'),
        '',
        'Registros por empresa: ' + JSON.stringify(d.registrosPorEmpresa),
        'Empresas espelhadas: ' + JSON.stringify(d.empresasEspelhadas),
        'Oportunidades sem dono: ' + d.oportunidadesSemDono
      ].filter(Boolean).join('\n');

      const pronto = function () { alert('Diagnóstico copiado. Cole na mensagem.'); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(linhas).then(pronto, function () { prompt('Copie o texto abaixo:', linhas); });
      } else {
        prompt('Copie o texto abaixo:', linhas);
      }
    },

    /* O botão do aviso de sincronização. Repete só a descida — quem acabou de
       entrar quer ver a carteira, não empurrar a cópia local por cima dela. */
    tentarSalvarDeNovo: function () {
      global.IADSincronia.tentarDeNovo();
      render();
    },

    descartarAlteracao: function () {
      if (!U.confirmar('Descartar o que você mudou desde a última gravação e recarregar do servidor?\n\n' +
        'Isso não tem volta: o que não subiu se perde.')) return;
      global.IADSincronia.descartarERecarregar();
    },

    /* Recuperação CAS explícita sem limpar cache ou filas. */
    recuperarPendenciasCAS: function () {
      if (baixando) return;
      baixarDoServidor();
    },

    /* Ação explícita após backup: só reconhece edições comprovadas por GET.
       Nenhum conflito é descartado e nenhuma atualização é enviada ao backend. */
    conciliarCASComprovadas: function () {
      const N=global.IADNuvem;
      if(!N||!N.conciliarCASJaAplicadasSomenteLeitura)return;
      if(!confirm('Antes de continuar, você salvou a cópia das edições pendentes?\\n\\n'+
        'Esta operação reconhecerá SOMENTE as edições comprovadamente aplicadas no servidor. '+
        'Também pode arquivar importações antigas quando todos os eventos, snapshots e dimensões já existem no servidor, preservando os campos comerciais posteriores. '+
        'Não envia alterações, e guarda a operação original no histórico.'))return;
      const botao=document.getElementById('conciliar-cas-comprovadas');
      if(botao)botao.disabled=true;
      N.conciliarCASJaAplicadasSomenteLeitura(true).then(function(r){
        alert('Conciliação comprovada: '+r.reconhecidas+
          ' edições já aplicadas reconhecidas; '+r.recibosConciliados+
          ' recibos confirmados. Restam '+r.restantes+
          ' pendências. '+(r.motivo||'Nenhum conflito foi descartado.'));
        if(r.restantes===0)baixarDoServidor();
        else render();
      }).catch(function(e){
        alert('A recuperação parou com segurança: '+(e&&e.message||'falha não identificada')+
          '. As demais edições continuam protegidas.');
        render();
      });
    },

    diagnosticarPendenciasCAS: function () {
      const n=global.IADNuvem;
      if(!n || !n.inspecionarPendenciasCAS) return;
      const resumo=n.diagnosticoPendenciasCAS?n.diagnosticoPendenciasCAS():null;
      if(!resumo||!resumo.disponivel) {
        alert('Diagnóstico indisponível. Preserve a cópia local.');return;
      }
      const paginas=Math.max(1,Math.ceil(resumo.quantidade/30));
      let pagina=1;
      if(paginas>1) {
        const escolha=prompt('Há '+resumo.quantidade+' edições protegidas em '+paginas+
          ' páginas de até 30. Qual página deseja INSPECIONAR (1 a '+paginas+
          ')? Esta consulta não altera as edições.', '1');
        if(escolha===null)return;
        pagina=Number(escolha);
        if(!Number.isSafeInteger(pagina)||pagina<1||pagina>paginas) {
          alert('Página inválida. Nenhuma edição foi modificada.');return;
        }
      }
      n.inspecionarPendenciasCAS(pagina).then(function(d) {
        if(!d.disponivel){ alert('Diagnóstico indisponível. Preserve a cópia local.');return; }
        const mensagens={
          conflito_de_revisao:'Conflito de revisão: requer resolução',
          revisao_compativel:'Revisão compatível',
          ack_aguardando_conciliacao:'Confirmação aguardando conciliação',
          registro_indisponivel:'Registro indisponível',
          revisao_indefinida:'Revisão não identificada',
          dados_locais_incompletos:'Dados locais incompletos',
          consulta_indisponivel:'Falha de consulta',
          ja_aplicada:'Edição já refletida no servidor; pode reconhecer sem sobrescrever'
        };
        const contagem={};
        d.itens.forEach(function(x){contagem[x.estado]=(contagem[x.estado]||0)+1;});
        const resumoEstados=Object.keys(contagem).map(function(estado){
          return contagem[estado]+' × '+(mensagens[estado]||'Não identificado');
        });
        const linhas=d.itens.map(function(x){
          return x.numero+'. '+(mensagens[x.estado]||'Não identificado');
        });
        alert('Diagnóstico CAS — página '+d.pagina+' de '+d.paginas+
          ' ('+d.verificados+' de '+d.total+' operações nesta consulta).\n\n'+
          resumoEstados.join('\n')+'\n\n'+linhas.join('\n')+
          '\n\nNenhuma edição foi alterada. Para resolver ou reconhecer, '+
          'comece pela primeira edição pendente da fila; os botões de resolução '+
          'atuam apenas nas primeiras 30 operações.');
      }).catch(function() {
        alert('Diagnóstico indisponível. As edições foram preservadas.');
      });
    },

    reconhecerEdicaoCASJaAplicada: function () {
      const N=global.IADNuvem;
      if(!N||!N.reconhecerEdicaoCASJaAplicada)return;
      const bruto=prompt('Digite o número da edição classificada como já aplicada no diagnóstico CAS:');
      if(bruto===null)return;
      const numero=Number(bruto);
      if(!Number.isSafeInteger(numero)||numero<1||numero>30){
        alert('Informe um número de edição válido (1 a 30).');return;
      }
      if(!confirm('Confirme que salvou a cópia das edições. A operação só será reconhecida se todos os campos já coincidirem no servidor. Nenhum registro remoto será alterado. Prosseguir?'))return;
      N.reconhecerEdicaoCASJaAplicada(numero).then(function(res) {
        alert(res.outrasPendencias?
          'Edição comprovadamente aplicada e recibo preservado. Existem outras pendências, que não foram descartadas.':
          'Edição comprovadamente aplicada e conciliada. Atualize a carteira.');
        if(!res.outrasPendencias)baixarDoServidor();
        else render();
      }).catch(function(e) {
        alert('Edição preservada. Não foi possível comprovar a aplicação: '+(e&&e.message||'erro desconhecido'));
      });
    },

    /* P0: comparar diferencas no proprio navegador, exigindo duas
       confirmacoes explicitas antes de manter a revisao do servidor. */
    resolverConflitoCASManterServidor: function () {
      const N=global.IADNuvem;
      if(!N||!N.lerConflitoCAS||!N.resolverConflitoCASManterServidor)return;
      const bruto=prompt('Qual o número da edição em conflito (1 a 30)?');
      if(bruto===null)return;
      const numero=Number(bruto);
      if(!Number.isSafeInteger(numero)||numero<1||numero>30){
        alert('Informe um número válido de 1 a 30.');return;
      }
      N.lerConflitoCAS(numero).then(function(d) {
        const linhas=d.campos.map(function(x){
          return x.campo+'\\n  Sua edição: '+x.local+'\\n  Servidor: '+x.servidor;
        });
        const texto='EDIÇÃO '+d.numero+' — COMPARAÇÃO DE CONFLITO\\n'+
          'Revisão anterior: '+d.revisaoOriginal+
          ' | Revisão servidor: '+d.revisaoServidor+'\\n\\n'+
          linhas.join('\\n\\n')+
          (d.camposOmitidos?'\\n\\nHá campos adicionais não exibidos.':'')+
          '\\n\\nATENÇÃO: escolher o servidor retira esta edição da fila ativa,'+
          ' MAS arquiva integralmente os valores locais para recuperação futura.'+
          ' O servidor não será alterado. Exporte antes a cópia das edições.'+
          '\\n\\nDeseja manter os valores do servidor?';
        if(!confirm(texto))return;
        const decisao=prompt('Para confirmar a escolha do servidor e arquivar sua edição, digite SERVIDOR:');
        if(decisao!=='SERVIDOR')return;
        N.resolverConflitoCASManterServidor(numero,d.revisaoServidor).then(function(r) {
          if(r.outrasPendencias) {
            alert('Edição arquivada com segurança. Ainda existem outras pendências.');
            render();
          } else {
            baixarDoServidor().then(function(){
              const d=N.diagnosticoPendenciasCAS&&N.diagnosticoPendenciasCAS();
              alert(semServidor||!d||!d.disponivel||d.quantidade!==0?
                'A edição foi arquivada, mas a carteira ainda tem pendências preservadas. Não limpe os dados do navegador.':
                'Conciliação confirmada, fila CAS vazia e carteira carregada do servidor.');
            });
          }
        }).catch(function(e) {
          alert('Edição preservada. Resolução não concluída: '+(e&&e.message||'erro desconhecido'));
        });
      }).catch(function(e) {
        alert('Não foi possível comparar esta edição. Nenhum dado foi alterado: '+(e&&e.message||'erro desconhecido'));
      });
    },

    /* P0 v286.106: recuperar dados locais preservados sem regravar um
       registro inteiro, sem "forçar" uma revisão obsoleta e sem
       assumir que a escolha do servidor é a única alternativa. */
    resolverConflitoCASReaplicarLocal: function () {
      const N=global.IADNuvem;
      if(!N||!N.lerConflitoCAS||!N.resolverConflitoCASReaplicarLocal)return;
      const bruto=prompt('Qual o número da edição em conflito (1 a 30)?','1');
      if(bruto===null)return;
      const numero=Number(bruto);
      if(!Number.isSafeInteger(numero)||numero<1||numero>30){
        alert('Informe um número válido de 1 a 30. Nenhum dado foi alterado.');return;
      }
      N.lerConflitoCAS(numero).then(function(d) {
        if(d.camposOmitidos){
          alert('Esta edição tem muitos campos para conferência segura. Cópia e fila preservadas.');
          return;
        }
        const escolhidos=[];
        for(const c of d.campos){
          if(c.truncado) {
            alert('O campo '+c.campo+' ultrapassa o limite de comparação. A edição permanece protegida.');
            return;
          }
          const pergunta='OPERAÇÃO '+numero+' — CAMPO '+c.campo+'\n\n'+
            'SUA EDIÇÃO:\n'+c.local+'\n\nSERVIDOR:\n'+c.servidor+
            '\n\nOK = reaplicar somente este campo local.\n'+
            'Cancelar = manter este campo como está no servidor.';
          if(confirm(pergunta))escolhidos.push(c.campo);
        }
        if(!escolhidos.length){
          alert('Nenhum campo local selecionado. Nada foi alterado. Para manter o servidor, use Comparar e resolver conflito.');
          return;
        }
        if(!confirm('Você selecionou '+escolhidos.length+' campo(s): '+
          escolhidos.join(', ')+'.\n\n'+
          'Salvou uma cópia das edições? Confirmar cria uma NOVA operação CAS com esses campos, '+
          'preserva a edição original em histórico e não modifica os demais campos do servidor.')){
          return;
        }
        const palavra=prompt('Digite APLICAR para confirmar o reenvio dos campos selecionados:');
        if(palavra!=='APLICAR')return;
        const botao=document.getElementById('reaplicar-local-cas');
        if(botao)botao.disabled=true;
        N.resolverConflitoCASReaplicarLocal(numero,d.revisaoServidor,escolhidos).then(function(r){
          if(!r.confirmada) {
            alert('Seus campos foram protegidos numa nova edição CAS, mas ainda não houve confirmação remota. '+
              'Use Conciliar e tentar novamente. Motivo: '+(r.motivo||'pendente'));
            render();return;
          }
          if(r.restantes>0){
            alert('Campos enviados com confirmação, mas ainda restam '+r.restantes+
              ' operações protegidas. Nenhuma foi descartada.');
            render();return;
          }
          /* Um ACK de uma operação não é prova de que a carteira abriu:
             a cópia offline anterior pode ainda conter outras alterações.
             Só anunciar desbloqueio depois da reidratação E da fila zero. */
          baixarDoServidor().then(function() {
            const d=N.diagnosticoPendenciasCAS&&N.diagnosticoPendenciasCAS();
            if(semServidor||!d||!d.disponivel||d.quantidade!==0) {
              alert('A edição escolhida foi confirmada, mas ainda há uma pendência na recuperação da carteira. '+
                'Os dados permanecem protegidos. Não limpe o navegador; consulte o diagnóstico CAS.');
              return;
            }
            alert('Conferência concluída: nenhuma edição CAS pendente e carteira carregada do servidor.');
          });
        }).catch(function(e){
          alert('Não foi possível iniciar a reaplicação: '+(e&&e.message||'erro desconhecido')+
            '. A edição permanece protegida; não limpe os dados do navegador.');
          render();
        });
      }).catch(function(e){
        alert('Comparação indisponível: '+(e&&e.message||'erro desconhecido')+
          '. Nenhum dado foi modificado.');
      });
    },

    /* Download local, por clique, das operações ainda sem ACK.
       NUNCA compartilhar este arquivo em chats: pode conter dados comerciais. */
    baixarCopiaPendenciasCAS: function () {
      try {
        const pacote = global.IADNuvem.exportarPendenciasCAS();
        if (!pacote.quantidade) { alert('Não há edições CAS pendentes neste perfil.'); return; }
        const blob = new Blob([JSON.stringify(pacote, null, 2)], {type:'application/json'});
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'iad-cas-pendencias-' + new Date().toISOString().slice(0,10) + '.json';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      } catch (e) {
        alert('Não foi possível exportar as edições pendentes: ' + e.message);
      }
    },

    tentarBaixarDeNovo: function () {
      definirAviso('Baixando de novo…', { tom: 'ok' });
      render();
      global.IADNuvem.retomarFilaCAS().then(function () {
        return global.IADNuvem.puxar();
      }).then(function () {
        definirAviso('');
        render();
      }, function (e) {
        definirAviso((e && e.vazioSobreCheio)
          ? e.message + ' ' + conselhoDoVazio(e)
          : 'Ainda não consegui trazer os dados: ' +
            (e && e.message ? e.message : 'erro desconhecido') +
            ' — o que está na tela é a última cópia baixada neste aparelho.',
          { botao: true });
        render();
      });
    },

    /* Juntar duas empresas duplicadas deste aparelho.

       A tela do diagnóstico já mostrava as empresas espelhadas e os registros
       por empresa. Mostrar o problema sem dar o conserto obriga a pessoa a
       cadastrar tudo de novo, que foi exatamente o que aconteceu. */
    /* O caso que aparece depois de juntar empresas do lado do servidor: os
       registros aqui continuam carimbados com o identificador que deixou de
       existir. Sincronizar devolve erro de chave estrangeira — a mensagem
       menos útil possível para quem só quer a carteira de volta.

       Um clique, sem copiar identificador de uma tela para outra, que é
       exatamente onde o erro acontece. */
    adotarFantasmas: function () {
      const fantasmas = Store.empresasFantasma();
      if (!fantasmas.length) { alert('Nada aqui aponta para empresa inexistente.'); return; }

      const u = A.atual();
      const f = A.filtros();
      /* Para o administrador em "Todas as empresas" não existe empresa atual,
         e adivinhar aqui seria escolher o cofre por ele. */
      const alvo = (u && u.papel === 'admin' && f.tenant !== 'todas') ? f.tenant
        : (u && u.papel !== 'admin' ? u.tenantId : '');
      if (!alvo) {
        alert('Escolha antes uma empresa no menu do seu nome, em "Empresa que estou vendo".\n\n' +
          'Com "Todas as empresas" eu não sei para qual delas trazer estes registros.');
        return;
      }
      const nome = (A.tenant(alvo) || {}).nome || alvo;
      const quantos = fantasmas.reduce(function (n, x) { return n + x.registros; }, 0);

      if (!U.confirmar('Trazer ' + quantos + ' registro(s) para "' + nome + '"?\n\n' +
        'Eles estão carimbados com ' + fantasmas.length + ' empresa(s) que não existem mais no ' +
        'servidor — o caso de empresas que foram juntadas lá.\n\n' +
        'Só muda o carimbo neste aparelho. Sincronize depois para mandar ao servidor.')) return;

      const n = Store.adotarFantasmas(alvo);
      render();
      alert(n + ' registro(s) agora pertencem a "' + nome + '".\n\nSincronize para mandá-los ao servidor.');
    },

    juntarEmpresas: function () {
      const d = Store.diagnostico();
      const lista = (d.empresasEspelhadas || []).map(function (t) {
        const quantos = d.registrosPorEmpresa[t.id] || 0;
        return { valor: t.id, rotulo: t.nome + ' — ' + quantos + ' registro(s)' };
      });
      if (lista.length < 2) { alert('Só há uma empresa neste aparelho. Não há o que juntar.'); return; }

      U.formulario('Juntar empresas duplicadas', [
        { tipo: 'aviso', rotulo: 'Muda o carimbo dos registros DESTE APARELHO. O servidor não é tocado: ' +
          'depois de juntar, sincronize para mandar tudo com a empresa certa.' },
        { id: 'de', rotulo: 'Mover os registros de', tipo: 'select', opcoes: lista },
        { id: 'para', rotulo: 'Para', tipo: 'select', opcoes: lista }
      ], {}, function (v) {
        if (!v.de || !v.para || v.de === v.para) { alert('Escolha duas empresas diferentes.'); return; }
        const nomeDe = (lista.filter(function (x) { return x.valor === v.de; })[0] || {}).rotulo;
        const nomePara = (lista.filter(function (x) { return x.valor === v.para; })[0] || {}).rotulo;
        if (!U.confirmar('Mover tudo de "' + nomeDe + '" para "' + nomePara + '"?')) return;
        const n = Store.moverRegistros(v.de, v.para);
        const sumiu = Store.esquecerEmpresa(v.de);
        render();
        alert(n + ' registro(s) movidos.' +
          (sumiu ? ' A empresa vazia saiu da lista deste aparelho.' : '') +
          '\n\nSincronize para mandar ao servidor.');
      });
    },

    /* O passo atrás. Existe porque baixar já apagou carteira de gente uma vez:
       o servidor devolveu vazio, o app gravou o vazio por cima, e não havia
       para onde voltar. */
    restaurarCopiaLocal: function () {
      const c = Store.copiaDeSeguranca();
      if (!c) { alert('Não há cópia guardada neste aparelho.'); return; }
      /* Quantos vêm de fora da sua empresa. Restaurar sem saber disso enche o
         aparelho de registros invisíveis, que é como a carteira de uma empresa
         acaba dentro do navegador de outra. */
      const deFora = (c.contas - c.minhasContas) + (c.oportunidades - c.minhasOportunidades);
      if (!U.confirmar('Restaurar a cópia de ' + U.data(c.em) + '?\n\n' +
        c.contas + ' empresa(s), ' + c.oportunidades + ' negociação(ões) e ' + c.tarefas + ' tarefa(s).\n\n' +
        (deFora
          ? deFora + ' desses registros são de OUTRA empresa e vão voltar invisíveis para você.\n\n'
          : '') +
        'Ela volta para este aparelho. Para ficar no servidor também, sincronize depois.')) return;
      if (Store.restaurarCopiaDeSeguranca()) {
        definirAviso('');
        render();
        alert('Cópia restaurada. Confira a carteira e, se estiver certa, sincronize para mandá-la ao servidor.');
      } else {
        alert('Não consegui ler a cópia guardada.');
      }
    },

    sincronizarNuvem: function () {
      recadoNuvem('Sincronizando…');
      global.IADNuvem.sincronizar()
        .then(function (r) {
          render();
          recadoNuvem('Enviados ' + r.enviados + ' registro(s), recebidos ' + r.recebidos + '.' +
            (r.retidos ? ' ' + r.retidos + ' de outra empresa ficaram só neste aparelho.' : ''));
        })
        .catch(function (e) { render(); recadoNuvem('Não sincronizou: ' + e.message, true); });
    },

    puxarNuvem: function () {
      if (!U.confirmar('Baixar a carteira da nuvem? O que estiver só neste aparelho e ainda não foi enviado será substituído.')) return;
      recadoNuvem('Baixando…');
      const terminar = function (n) { render(); recadoNuvem(n + ' registro(s) baixados.'); };
      global.IADNuvem.puxar()
        .then(terminar)
        .catch(function (e) {
          /* Substituir carteira por vazio é destruição, e destruição não passa
             na mesma confirmação que uma sincronização comum. A segunda
             pergunta diz o número — é o número que faz a pessoa parar. */
          if (e && e.vazioSobreCheio) {
            render();
            recadoNuvem('Não baixei: o servidor está vazio para esta conta.', true);
            if (U.confirmar(e.message + '\n\nQuer mesmo apagar os ' + e.locais +
                ' registros deste aparelho e ficar com a carteira vazia do servidor?')) {
              Store.guardarCopiaDeSeguranca('antes de baixar o vazio do servidor');
              global.IADNuvem.puxar(true)
                .then(terminar)
                .catch(function (e2) { render(); recadoNuvem('Não baixou: ' + e2.message, true); });
            }
            return;
          }
          render();
          recadoNuvem('Não baixou: ' + e.message, true);
        });
    },

    sairNuvem: function () {
      global.IADNuvem.sair().then(function () { render(); });
    },

    /* ---------- Linked Helper ---------- */
    configurarPonte: function () {
      const I = global.IADIntegracoes;
      U.formulario('Ponte do Linked Helper', [
        { id: 'url', rotulo: 'Endereço da ponte', placeholder: 'https://ponte-iad.seu-subdominio.workers.dev/' },
        { id: 'token', rotulo: 'Chave de leitura' }
      ], I.config(), function (d) {
        /* Gravar virou promessa porque agora a ponte vai para o servidor, e o
           servidor pode recusar — banco atrás do app, sem internet, papel sem
           permissão. Guardar no aparelho e dizer "pronto" nesse caso seria
           repetir o defeito de origem: a configuração parece feita e não
           chega ao computador seguinte. */
        Promise.resolve(I.salvarConfig(d)).then(function () {
          leads = null;
          render();
        }, function (e) {
          /* Recusar é melhor que guardar pela metade. A ponte que existe num
             computador só é o defeito, não a solução de emergência. */
          alert('A ponte NÃO foi configurada.\n\n' + e.message);
          render();
        });
      });
    },

    /* O que responder a quem clica em "Importar LH" sem ponte. Duas causas,
       duas frases, dois caminhos — em vez de um botão que não existia. */
    porQueSemPonteLH: function () {
      const motivo = global.IADIntegracoes.porQueSemPonte();
      if (motivo === 'sem-empresa') {
        alert('Escolha uma empresa no alto da tela antes.\n\n' +
          'A ponte do Linked Helper é de cada empresa: em "Todas as empresas" eu não sei qual balde ' +
          'ler, e ler o errado traria a prospecção de outra.');
        return;
      }
      alert('Esta empresa ainda não tem ponte configurada.\n\n' +
        'Vá em Configuração → Linked Helper → Configurar ponte e informe o endereço e a chave de ' +
        'leitura. A configuração fica na empresa, então vale para todo mundo dela, em qualquer computador.');
      App.ir('#/dados');
      V.definirAbaConfig('lh');
      render();
    },

    buscarLeads: function () {
      const alvo = document.getElementById('caixa-linkedhelper');
      if (alvo) alvo.innerHTML = '<div class="tiny muted" style="margin-top:10px">Buscando…</div>';
      global.IADIntegracoes.buscar().then(function (lista) {
        leads = lista;
        pintarLeads();
      }).catch(function (e) {
        leads = null;
        if (alvo) alvo.innerHTML = '<div class="aviso" style="margin-top:10px">' + U.esc(e.message) + '</div>';
      });
    },

    /* Resgate do balde antigo.

       Quem montou o endereço do Linked Helper sem o `e=` — o que era o único
       jeito antes dos baldes por empresa — continua entregando num lugar que
       o app não olha mais. As respostas ficam ali, visíveis para ninguém, até
       expirarem em trinta dias. Foi o que aconteceu com a Bio Water Care.

       Para qual empresa elas vão é decisão de quem clica: o app não tem como
       saber de qual campanha veio cada uma. Por isso a pergunta é explícita e
       diz o nome da empresa que vai receber. */
    resgatarBaldeAntigo: function () {
      const I = global.IADIntegracoes;
      const quem = I.nomeDaEmpresaAtual();
      const meu = I.empresaAtual();
      if (!quem) {
        alert('Escolha uma empresa antes. As respostas resgatadas vão para a empresa escolhida, ' +
          'e com o recorte em "Todas as empresas" eu não sei para qual.');
        return;
      }

      /* De qual balde. Dois erros levam prospecção para o balde errado, e os
         dois acontecem no Linked Helper, não aqui: endereço SEM o `e=`, que
         cai no balde antigo; e endereço com o `e=` de OUTRA empresa, que é o
         mais difícil de perceber, porque tudo parece funcionar — só que os
         leads aparecem na carteira do vizinho, ou em carteira nenhuma. */
      const outras = (Store.obter().tenants || [])
        .filter(function (t) { return t.id !== meu; })
        .map(function (t) { return { valor: t.id, rotulo: 'Balde de ' + t.nome }; });

      U.formulario('Resgatar respostas de outro balde', [
        { tipo: 'aviso', rotulo: 'Isto lê um balde da ponte e traz o que estiver lá para ' + quem +
          '. Serve para quando o endereço no Linked Helper foi montado com o identificador errado, ' +
          'ou sem identificador nenhum.' },
        { id: 'balde', rotulo: 'De onde trazer', tipo: 'select',
          opcoes: [{ valor: '', rotulo: 'Balde antigo — endereço sem identificador de empresa' }].concat(outras) }
      ], {}, function (d) {
        I.buscarNoBalde(d.balde).then(function (lista) {
          const nome = d.balde
            ? (outras.filter(function (o) { return o.valor === d.balde; })[0] || {}).rotulo
            : 'O balde antigo';
          if (!lista.length) {
            alert(nome + ' está vazio. Nada foi entregue ali, ou o que havia já foi resgatado.');
            return;
          }
          if (!U.confirmar(lista.length + ' resposta(s) estão em "' + nome + '".\n\n' +
            'Trazer todas para ' + quem + '?\n\n' +
            'Confira se são mesmo desta empresa antes de confirmar.')) return;
          leads = lista;
          baldeDeOrigem = d.balde;
          vindosDoBaldeAntigo = true;
          classificarEEntregar(lista, janelaDeEspera());
        }, function (e) {
          alert('Não consegui ler esse balde: ' + e.message);
        });
      });
    },

    /* Importação em lote: busca, confere e traz de uma vez. É o mesmo caminho
       do converterLead, sem a janela por lead — o que muda é a escala. */
    /* origem: 'lh' (botão "Importar LH") ou 'linkleads' (botão "LinkLeads").
       O caminho é o mesmo — conferir, classificar, importar e dar baixa —;
       muda só de quem são as respostas que entram. */
    abrirLinkLeads: function () { abrirAppLinkLeads(true); },

    importarFilaLH: function(conexaoSelecionada){
      const N=global.IADNuvem,I=global.IADIntegracoes,tenant=I.empresaAtual(),usuario=(Store.contexto().usuario||{}).id;
      const atual=()=>I.empresaAtual()===tenant&&(Store.contexto().usuario||{}).id===usuario;
      if(!tenant||!usuario||!N.conectado())return alert('Sessão e empresa ativas necessárias.');
      N.gestaoRPC('iad_lh_conexoes_importaveis',{p_tenant:tenant}).then(conns=>{
       if(!atual())return;if(!conns.length)return alert('Nenhuma entrega disponível para importar na sua carteira. Receba novas respostas ou solicite a distribuição ao gestor.');
       const revisar=d=>{if(!conns.some(c=>c.id===d.conexao))return alert('Nenhuma entrega disponível para você nesta conexão.');
        if(!atual())return;const espera=janelaDeEspera();
        Promise.all([N.gestaoRPC('iad_lh_importaveis',{p_tenant:tenant,p_conexao:d.conexao}),carregarOpcional('IADLHBriefing','lh-briefing.js')]).then(([rows])=>{
         if(!atual())throw Error('Sessão ou empresa mudou.');
         const lista=rows.map(r=>{const l=I.normalizar(r.dados);if(l.origem==='linkleads'||l.id!==r.entrega_id)throw Error('Entrega incompatível; preservada na fila.');l._tenantLH=tenant;l._conexaoLH=d.conexao;return l;});
         vindosDoBaldeAntigo=false;baldeDeOrigem='';leads=lista;classificarEEntregar(lista,espera);
        }).catch(e=>{espera.close();espera.remove();alert(e.message);});
       };if(conexaoSelecionada)revisar({conexao:conexaoSelecionada});else if(conns.length===1)revisar({conexao:conns[0].id});else U.formulario('Recebimentos LH da carteira',[{id:'conexao',rotulo:'Conexão',tipo:'select',opcoes:conns.map(c=>({valor:c.id,rotulo:c.nome+' ('+c.pendentes+')'}))}],{conexao:conns[0].id},revisar);
      }).catch(e=>alert(e.message));
    },
    importarLeads: function (origem) {
      const doLinkLeads = origem === 'linkleads';
      vindosDoBaldeAntigo=false;baldeDeOrigem='';
      const empresaLeitura=global.IADIntegracoes.empresaAtual(),usuarioLeitura=(Store.contexto().usuario||{}).id;
      const espera = janelaDeEspera();
      global.IADIntegracoes.buscar(doLinkLeads ? 'linkleads' : 'lh').then(function (lista) {
        if(espera._cancelada)return;
        if(global.IADIntegracoes.empresaAtual()!==empresaLeitura||(Store.contexto().usuario||{}).id!==usuarioLeitura){espera.close();espera.remove();alert('Empresa alterada durante a leitura. Busque novamente.');return;}
        lista.forEach(function(l){l._tenantLH=empresaLeitura;});
        leads = lista;
        if (!lista.length) {
          espera.close(); espera.remove();
          /* Dizer de QUEM é o balde que voltou vazio. Sem isso, "nenhuma
             resposta nova" some com a única pergunta útil: será que o Linked
             Helper está postando no endereço desta empresa? */
          const quem = global.IADIntegracoes.nomeDaEmpresaAtual();
          alert(doLinkLeads
            ? 'Nenhuma resposta nova do LinkLeads na ponte' + (quem ? ' de ' + quem : '') + '.\n\n' +
              'No LinkLeads: Configurações → Integrações → Webhook, formato "Linked Helper", com o MESMO ' +
              'endereço de entrada da ponte (chave de escrita e o e= desta empresa) e o evento "Resposta recebida" ligado.'
            : 'Nenhuma resposta nova na ponte' + (quem ? ' de ' + quem : '') + '.\n\n' +
              'Se você esperava leads aqui, confira o endereço que está no Linked Helper: ' +
              'o identificador no fim dele (e=) tem de ser o desta empresa. ' +
              'Cada empresa tem o próprio balde, e o que chega pelo endereço de uma não aparece na outra.');
          return;
        }

        /* Várias SDRs mandam prospects de segmentos diferentes. Classificar
           empresa por empresa à mão é o que faz ninguém classificar — e sem
           segmento o painel por segmento não diz nada. Uma chamada só para o
           lote inteiro, e o vendedor corrige o que quiser na tela seguinte. */
        classificarEEntregar(lista, espera);
      }, function (e) {
        espera.close(); espera.remove();
        alert('Não consegui buscar na ponte: ' + e.message);
      });
    },


    /* O botão vive dentro do <dialog> da importação, que não passa pelo render
       do app: mexer no select ali é mexer no DOM que já está na tela. */
    usarSegmentoProximo: function (i, botao) {
      const dlg = botao.closest('dialog');
      const sel = dlg && dlg.querySelector('[data-segmento="' + i + '"]');
      if (!sel) return;
      const alvo = Array.prototype.filter.call(sel.options, function (o) {
        return o.value === botao.textContent;
      })[0];
      if (!alvo) return;
      sel.value = alvo.value;
      botao.disabled = true;
    },

    revisarImportacao: function (lista, avisoSegmento) {
      if(!global.IADLHBriefing){
        const tenant=global.IADIntegracoes.empresaAtual(),usuario=(Store.contexto().usuario||{}).id;
        return carregarOpcional('IADLHBriefing','lh-briefing.js').then(function(){
          if(global.IADIntegracoes.empresaAtual()!==tenant||(Store.contexto().usuario||{}).id!==usuario){alert('Sessão ou empresa alterada. Busque novamente.');return;}
          return App.revisarImportacao(lista,avisoSegmento);
        }).catch(function(e){alert('Não foi possível carregar a análise LH: '+e.message);});
      }
      /* Antes de desenhar: descobrir quais leads abririam uma SEGUNDA
         negociação numa empresa que já tem uma. A regra da importação é uma
         negociação por empresa POR CAMPANHA, e duas campanhas tocando a mesma
         conta abriam dois cartões do mesmo negócio — com a evidência de um
         lado e a nota do outro. A tela passa a perguntar em vez de decidir. */
      lista.forEach(marcarNegociacaoParalela);

      const empresaRevisao=global.IADIntegracoes.empresaAtual(),usuarioRevisao=(Store.contexto().usuario||{}).id;
      const conexoes=new Set(lista.map(l=>l._conexaoLH||null));
      if(conexoes.size>1){alert('Selecione uma conexão por importação.');return;}
      const origemRevisao={antigo:vindosDoBaldeAntigo,balde:baldeDeOrigem,tenant:empresaRevisao,usuario:usuarioRevisao,conexao:conexoes.values().next().value||null};
      if(lista.some(function(l){return l._tenantLH&&l._tenantLH!==empresaRevisao;})){alert('Empresa alterada durante a análise. Busque novamente.');return;}
      const dlg = document.createElement('dialog');
      dlg.className = 'revisao-ia';
      dlg.innerHTML = V.revisaoDaImportacao(lista, avisoSegmento, avisoDeDescartados);
      avisoDeDescartados = 0;
      document.body.appendChild(dlg);
      ligarMarcacaoEmLote(dlg, lista, origemRevisao);
      const cancelar=function(){dlg.close('cancelar');dlg.remove();};
      const botaoCancelar=dlg.querySelector('[data-cancelar-lh]');
      if(botaoCancelar)botaoCancelar.addEventListener('click',cancelar);
      dlg.addEventListener('cancel',function(e){e.preventDefault();cancelar();});

      dlg.addEventListener('close', function () {
        if (dlg.returnValue === 'ok') {
          if(global.IADIntegracoes.empresaAtual()!==empresaRevisao||(Store.contexto().usuario||{}).id!==usuarioRevisao){dlg.remove();alert('Sessão ou empresa alterada. Nenhum registro foi importado.');return;}
          const selecionados = lista.filter(function (l, i) {
            const marca = dlg.querySelector('[data-lead="' + i + '"]');
            /* O que foi excluído já saiu da ponte e está escondido: marcado
               ou não, não entra. */
            return marca && !marca.closest('.achado').hidden && (l.origem !== 'linkleads' || marca.checked);
          });
          guardarRecusas(selecionados);
          const feitos = [], processados = [], escolhasLH=[];
          const ordem=new Map(lista.map(function(l,i){const m=dlg.querySelector('[data-lead="'+i+'"]');return [l,m&&m.checked&&!global.IADLHBriefing.classify(l,true).blocked?1:0];}));
          selecionados.sort(function(a,b){return ordem.get(b)-ordem.get(a);});
          selecionados.forEach(function (l) {
            const i = lista.indexOf(l);
            /* A empresa digitada entra como se tivesse vindo do LinkedIn: daí
               para a frente tudo já funciona — o nome da conta, o título da
               negociação e, principalmente, o encontro com a conta que já
               existe, que é feito por nome. */
            const digitada = dlg.querySelector('[data-empresa="' + i + '"]');
            if (digitada && digitada.value.trim()) l.empresa = digitada.value.trim();
            const escolha = dlg.querySelector('[data-segmento="' + i + '"]');
            const papel = dlg.querySelector('[data-papel="' + i + '"]');
            if (papel) l.papelSugerido = papel.value;
            const juntar = dlg.querySelector('[data-conta="' + i + '"]');
            if (juntar) l.usarContaSugerida = juntar.checked;
            const mesma = dlg.querySelector('[data-negocio="' + i + '"]');
            if (mesma) l.usarNegociacaoAberta = mesma.checked ? l.negociacaoParalela : '';
            const marca = dlg.querySelector('[data-lead="' + i + '"]');
            if(l.origem!=='linkleads'){escolhasLH.push({lead:l,segmento:escolha?escolha.value:'',marcado:marca.checked,destino:'importado'});return;}
            try {
              const resultado = importarUmLead(l, escolha ? escolha.value : '', marca.checked);
              if(resultado){feitos.push(resultado);processados.push(l);}
            } catch(e){console.error('Importação LH preservada na ponte:',e);}
          });
          if(escolhasLH.length){
            dlg.remove();
            const gravando=janelaDeEspera(false);
            gravando.querySelector('h2').textContent='Confirmando importação no banco…';
            const progresso=t=>{const p=gravando.querySelector('p');if(p)p.textContent=t;};
            processarLoteLH(escolhasLH,origemRevisao,progresso).then(function(r){
              gravando.close();gravando.remove();
              if(global.IADIntegracoes.empresaAtual()!==origemRevisao.tenant||(Store.contexto().usuario||{}).id!==origemRevisao.usuario)return;
              if(location.hash==='#/gestao-comercial'){V.definirAbaGestao('lh');render();}else{location.hash='#/pipeline';render();}mostrarResultadoLH(r,origemRevisao);
            }).catch(function(e){gravando.close();gravando.remove();alert('Conclusão da importação ainda não confirmada; entregas preservadas: '+e.message);render();});
            if(!feitos.length)return;
          }
          if (feitos.length) {
            /* Baixa no balde de onde vieram, com os ids das entregas
               repetidas que foram juntadas neste lead. Dar baixa no balde
               errado, ou esquecer uma entrega, deixaria as respostas voltando
               a cada busca, para sempre. */
            const ids=idsDosLeads(processados);
            const baixa=processados.every(function(l){return l.origem==='linkleads';})?darBaixa(ids,processados):confirmarBaixaLH(ids);
            Promise.resolve(baixa).then(function(){
              leads=(leads||[]).filter(function(l){return processados.indexOf(l)===-1;});
            }).catch(function(e){alert('Importação ainda não confirmada na ponte. Entregas preservadas para nova tentativa: '+e.message);});
            /* Dizer "5 oportunidades criadas" quando três eram interação nova
               de negócio que já existia é dizer o número errado — e o vendedor
               vai procurar no pipeline cinco cartões que não estão lá. */
            const criados = feitos.filter(function (f) { return f.novo; }).length;
            const atualizados = feitos.length - criados;
            const contatosNovos = feitos.filter(function (f) { return f.contatoNovo && !f.novo; }).length;
            const nutridos=feitos.filter(function(f){return f.nutricao;}).length;
            alert([
              criados ? (criados === 1 ? '1 oportunidade criada' : criados + ' oportunidades criadas') : '',
              atualizados ? (atualizados === 1 ? '1 oportunidade atualizada' : atualizados + ' oportunidades atualizadas') : '',
              contatosNovos ? (contatosNovos === 1 ? '1 contato novo no buying group' : contatosNovos + ' contatos novos no buying group') : ''
              ,nutridos ? nutridos + ' contato(s) direcionado(s) à Nutrição' : '',
              (selecionados.length-feitos.length) ? (selecionados.length-feitos.length)+' não concluído(s), preservado(s) na ponte' : ''
            ].filter(Boolean).join('\n') + '\n\nGravação em confirmação.');
            if(location.hash!=='#/gestao-comercial')location.hash = '#/pipeline';
          } else if(selecionados.length){alert('Nenhum contato concluído. Entregas preservadas na ponte.');}
          render();
        }
        dlg.remove();
      });
      dlg.showModal();
    },

    excluirRecusa: function (id) {
      Store.excluirRecusa(id);
      render();
    },

    limparRecusas: function (campanha) {
      if (!U.confirmar('Apagar as recusas registradas da campanha "' + campanha + '"?\n\n' +
        'É só a auditoria: nada no pipeline muda. O que for lido de novo volta a aparecer aqui.')) return;
      Store.limparRecusas(campanha);
      render();
    },

    descartarLead: function (id) {
      const lead=(leads||[]).find(l=>l.id===id);if(lead&&lead._conexaoLH){App.revisarImportacao([lead],'Use a exclusão confirmada da conexão.');return;}
      leads = (leads || []).filter(function (l) { return l.id !== id; });
      global.IADIntegracoes.marcarProcessados([id]);
      pintarLeads();
    },

    /* A resposta no LinkedIn é evidência do cliente: entra como tal, com força
       de relato — ele disse que tem o problema, ainda não provou. */
    converterLead: function (id) {
      const lead = (leads || []).find(function (l) { return l.id === id; });
      if (!lead) return;
      if(lead.origem!=='linkleads'){App.revisarImportacao([lead],'Importação individual com dossiê e confirmação segura.');return;}

      /* Saiu da empresa: a conta seria criada com um único contato que não
         trabalha mais nela. Perguntamos antes de deixar o dado entrar. */
      if (lead.saiuEm && !U.confirmar(
        lead.nome + ' saiu da ' + (lead.empresa || 'empresa') + ' em ' + lead.saiuEm + '.\n\n' +
        'Criar a oportunidade assim mesmo? Cancele para descartar ou para descobrir onde a pessoa está hoje.')) {
        return;
      }

      const contas = Store.dados().contas;
      const parecida = contas.find(function (c) {
        return lead.empresa && c.nome.toLowerCase().indexOf(lead.empresa.toLowerCase().slice(0, 12)) !== -1;
      });

      U.formulario('Nova oportunidade a partir do LinkedIn', [
        { id: 'contaId', rotulo: 'Empresa', tipo: 'select', padrao: parecida ? parecida.id : '',
          opcoes: [{ valor: '', rotulo: '— cadastrar a empresa abaixo —' }]
            .concat(contas.map(function (c) { return { valor: c.id, rotulo: c.nome }; })) },
        { id: 'empresaNova', rotulo: 'Nome da nova empresa', padrao: parecida ? '' : lead.empresa },
        { id: 'segmento', rotulo: 'Segmento', tipo: 'select',
          opcoes: [{ valor: '', rotulo: '— sem segmento —' }]
            .concat(Store.nomesDoCatalogo('segmentos').map(function (n) { return { valor: n, rotulo: n }; })) },
        { id: 'titulo', rotulo: 'Oportunidade', padrao: lead.empresa ? 'Oportunidade — ' + lead.empresa : 'Oportunidade do LinkedIn' },
        { id: 'etapa', rotulo: 'Etapa', tipo: 'select', padrao: 'Conexão', opcoes: P.ETAPAS },
        { id: 'papel', rotulo: 'Papel na compra', tipo: 'select', opcoes: P.PAPEIS },
        { id: 'perfil', rotulo: 'Perfil (Challenger)', tipo: 'select',
          opcoes: P.PERFIS.map(function (x) { return { valor: x.id, rotulo: x.rotulo }; }) },
        { id: 'evidencia', rotulo: 'Evidência (o que o cliente disse)', tipo: 'textarea', padrao: lead.resposta },
        { id: 'dimensao', rotulo: 'Dimensão afetada', tipo: 'select', padrao: 'problema',
          opcoes: P.DIMENSOES.map(function (d) { return { valor: d.id, rotulo: d.nome }; }) }
      ], {}, function (d) {
        let contaId = d.contaId;
        if (!contaId) {
          const nome = d.empresaNova || lead.empresa;
          if (!nome) { alert('Informe a empresa.'); return; }
          if (d.segmento) Store.criarNoCatalogo('segmentos', { nome: d.segmento });
          contaId = Store.criarConta({
            nome: nome, segmento: d.segmento || '',
            site: lead.empresaSite || '', cidade: lead.empresaCidade || '',
            descricao: lead.empresaDescricao || ''
          }).id;
        }

        const contato = Store.criarContato({
          contaId: contaId, nome: lead.nome || 'Contato do LinkedIn', cargo: lead.cargo,
          papel: d.papel, perfil: d.perfil, linkedin: lead.linkedin,
          email: lead.email, telefone: lead.telefone,
          sentimento: lead.resposta ? 'neutro' : 'nao_acessado', canalPreferido: 'LinkedIn'
        });

        const op = Store.criarOportunidade({
          contaId: contaId, titulo: d.titulo, etapa: d.etapa,
          origem: rotuloDaOrigem(lead), fonteId: fonteDaOrigem(lead), campanha: lead.campanha || '',
          sdr: lead.operador || '', sdrEmail: lead.operadorEmail || '',
          notas: notasDoLead(lead)
        });
        Store.vincularStakeholder(op, contato.id);
        Store.salvar();

        /* A troca inteira com a SDR vai para o histórico mesmo quando o
           vendedor reescreve a evidência: o texto dele é o que conta como
           avanço, a conversa é o que explica de onde ele saiu. */
        registrarTranscricaoDoLead(op, lead);

        if (d.evidencia) {
          Store.registrarEvento(op.id, {
            tipo: 'decision', titulo: d.evidencia, dimensao: d.dimensao,
            forca: 'relato', contatoId: contato.id, canal: 'LinkedIn',
            /* A data é a da resposta, não a de hoje. Um lead que ficou dois
               dias na ponte nasceria com o Evidence Age zerado errado. */
            data: lead.respostaEm || Store.hoje()
          });
        }

        /* A sequência escrita para este prospect já é o reenquadramento.
           Entra como rascunho: formulado por nós, ainda não apresentado. */
        if (lead.insight) {
          Store.definirInsight(op.id, { texto: lead.insight, estado: 'formulado' });
        }

        /* Empresa que veio do LH é empresa com quem ninguém falou ainda, venha
           ela pelo lote ou uma por uma. A tarefa de fazer o contato nasce nos
           dois caminhos: sem ela o cartão fica na Conexão sem data marcada,
           que é como nasce negócio zumbi. */
        const tarefa = tarefaDoLead(op, contato, lead, true, true);

        /* O lead é de quem prospectou, não de quem clicou em importar. */
        atribuirAoOperador(lead, [Store.conta(contaId), contato, op, tarefa]);

        leads = (leads || []).filter(function (l) { return l.id !== id; });
        global.IADIntegracoes.marcarProcessados([id]);
        location.hash = '#/op/' + op.id;
        render();
      });
    },

    /* ---------- acesso ---------- */
    telaAcesso: function (tela) {
      if (global.IADNuvem.mandaNoAcesso() && tela === 'cadastro') {
        V.definirTelaAcesso('login', null, 'Novos usuários são cadastrados somente pelo administrador. Peça seu convite de acesso.');
      } else {
        V.definirTelaAcesso(tela, null, '');
      }
      render();
    },

    /* Trocar a própria senha. Existe porque a senha inicial de um usuário é
       entregue por outra pessoa — e senha que passou pela mão de alguém não é
       mais senha até ser trocada. */
    trocarMinhaSenha: function () {
      const N = global.IADNuvem;
      if (!N.conectado()) {
        alert('Entre com sua conta do servidor para trocar a senha.');
        return;
      }
      U.formulario('Trocar minha senha', [
        { id: 'nova', rotulo: 'Nova senha', tipo: 'password', placeholder: 'mínimo 8 caracteres', autocomplete: 'new-password' },
        { id: 'confere', rotulo: 'Repita exatamente a nova senha', tipo: 'password', autocomplete: 'new-password' }
      ], {}, function (d) {
        if (d.nova.length < 8) { alert('A senha precisa ter pelo menos 8 caracteres.'); return; }
        if (d.nova !== d.confere) { alert('As duas senhas não são iguais. Tente de novo.'); return; }
        N.trocarMinhaSenha(d.nova).then(function () {
          alert('Senha trocada. Ela vale a partir do próximo acesso, em qualquer aparelho.');
        }).catch(function (e) {
          alert('Não consegui trocar a senha: ' + e.message);
        });
      });
    },

    verSenha: function (id, botao) {
      const campo = document.getElementById(id);
      if (!campo) return;
      const escondida = campo.type === 'password';
      campo.type = escondida ? 'text' : 'password';
      botao.textContent = escondida ? '🙈' : '👁';
      botao.setAttribute('aria-label', escondida ? 'Esconder a senha' : 'Mostrar a senha');
    },

    /* Quem esperava ser ligado a uma empresa tenta de novo sem sair e voltar. */
    tentarDeNovo: function () {
      V.definirTelaAcesso('empresa', null, 'Consultando o servidor…');
      render();
      concluirEntradaNaNuvem().catch(function (e) {
        V.definirTelaAcesso('empresa', null, e.message);
        render();
      });
    },

    entrar: function () {
      const login = (document.getElementById('ac-login') || {}).value || '';
      const senha = (document.getElementById('ac-senha') || {}).value || '';
      if (!login || !senha) { V.definirTelaAcesso('login', null, 'Informe login e senha.'); return render(); }

      /* Com a nuvem configurada, quem confere a senha é o servidor — sem exceção.
         O antigo atalho local abria o app público para quem soubesse a senha de
         fábrica, que está no repositório. Offline continua funcionando: a sessão
         já aberta persiste no aparelho. */
      if (global.IADNuvem.mandaNoAcesso()) return entrarPelaNuvem(login, senha);

      A.entrar(login, senha).then(function () {
        V.definirTelaAcesso('login', null, '');
        location.hash = '#/hoje';
        render();
      }).catch(function (e) {
        /* Quem parou no meio do primeiro acesso volta para onde parou. */
        if (e.pendente === 'codigo') {
          A.gerarCodigo(e.usuario);
          V.definirTelaAcesso('codigo', e.usuario, 'Confirme seu e-mail para continuar.');
        } else if (e.pendente === 'perfil') {
          V.definirTelaAcesso('perfil', e.usuario, 'Falta completar seu cadastro.');
        } else {
          V.definirTelaAcesso('login', null, e.message);
        }
        render();
      });
    },

    criarAcesso: function () {
      /* Supabase com cadastro por convite: impedir a antiga chamada pública a /signup
         mesmo se alguém acionar a função pela console do navegador. */
      if (global.IADNuvem.mandaNoAcesso()) {
        V.definirTelaAcesso('login', null, 'Cadastro exclusivo do administrador. Solicite um convite.');
        render();
        return;
      }
      const v = function (id) { return (document.getElementById(id) || {}).value || ''; };
      const nome = v('ac-nome').trim(), email = v('ac-email').trim();
      const senha1 = v('ac-senha1'), senha2 = v('ac-senha2');

      if (!nome || !email) return recado('cadastro', 'Preencha nome e e-mail.');
      if (email.indexOf('@') === -1) return recado('cadastro', 'E-mail inválido.');
      if (senha1.length < 6) return recado('cadastro', 'A senha precisa de ao menos 6 caracteres.');
      if (senha1 !== senha2) return recado('cadastro', 'As senhas não conferem.');

      const dados = { nome: nome, email: email, whatsapp: v('ac-whatsapp').trim() };

      if (global.IADNuvem.mandaNoAcesso()) {
        recado('cadastro', 'Criando acesso…');
        global.IADNuvem.cadastrar(email, senha1, dados)
          .then(function () {
            V.definirTelaAcesso('confirme', { email: email }, '');
            render();
          })
          .catch(function (e) { recado('cadastro', e.message); });
        return;
      }

      A.criarUsuario(dados, senha1)
        .then(function (u) {
          A.gerarCodigo(u);
          V.definirTelaAcesso('codigo', u, '');
          render();
        })
        .catch(function (e) { recado('cadastro', e.message); });
    },

    reenviarCodigo: function () {
      const u = pendenteAtual();
      if (!u) return;
      A.gerarCodigo(u);
      V.definirTelaAcesso('codigo', u, 'Código novo gerado.');
      render();
    },

    confirmarCodigo: function () {
      const u = pendenteAtual();
      if (!u) return;
      const digitado = (document.getElementById('ac-codigo') || {}).value || '';
      const r = A.confirmarCodigo(u, digitado);
      if (!r.ok) return recado('codigo', r.motivo, u);
      V.definirTelaAcesso('perfil', u, '');
      render();
    },

    completarPerfil: function () {
      const u = pendenteAtual();
      if (!u) return;
      const v = function (id) { return (document.getElementById(id) || {}).value || ''; };
      try {
        A.completarPerfil(u, {
          tenantId: v('ac-empresa'), empresaNova: v('ac-empresa-nova').trim(),
          cnpj: v('ac-cnpj').trim(), nome: v('ac-nome2').trim(), whatsapp: v('ac-whats2').trim()
        });
      } catch (e) {
        return recado('perfil', e.message, u);
      }
      A.abrirSessao(u);
      V.definirTelaAcesso('login', null, '');
      location.hash = '#/hoje';
      render();
      global.IADSincronia.retomar();
    },

    sair: function (semPerguntar, recado) {
      if (!semPerguntar && !U.confirmar('Sair do sistema?')) return;
      fecharMenuUsuario();
      if (global.IADPerf02) global.IADPerf02.limpar();
      if (global.IADPipelinePerf) global.IADPipelinePerf.limpar();
      A.encerrarSessao();
      /* Encerrada a sessão, o envio para de tentar na hora. Sem esta linha a
         escada de reenvio seguia correndo contra um servidor que agora recusa
         tudo, e o aviso acabava aberto por cima da tela de login. */
      global.IADSincronia.enviar();
      const N = global.IADNuvem;
      /* O recado sobrevive ao logout de propósito: quem clicou em "trocar de
         conta" precisa ver na tela de entrada por que está ali. */
      const depois = function () { V.definirTelaAcesso('login', null, recado || ''); render(); };
      if (N.conectado()) N.sair().then(depois, depois); else depois();
    },

    /* A empresa nasce no banco, não aqui: ver criar_minha_empresa no schema. */
    criarEmpresaAcesso: function () {
      const v = function (id) { return (document.getElementById(id) || {}).value || ''; };
      const nome = v('ac-empresa-nova').trim();
      if (!nome) return recado('empresa', 'Escreva o nome da empresa.');
      recado('empresa', 'Criando empresa…');
      global.IADNuvem.criarMinhaEmpresa(nome, v('ac-cnpj').trim())
        .then(function () { return concluirEntradaNaNuvem(); })
        .catch(function (e) {
          /* "já está ligado a uma empresa" chegando nesta tela é contradição: a
             tela só aparece quando o perfil veio sem empresa. Em vez de virar
             beco sem saída, relemos o perfil — na maioria das vezes a empresa
             está lá e a pessoa simplesmente entra. */
          if (/já está ligado/i.test(e.message)) {
            return concluirEntradaNaNuvem().catch(function () {
              recado('empresa', 'O servidor diz que você já tem empresa, mas ela não veio na leitura do seu perfil. ' +
                'Saia e entre de novo; se repetir, é um problema de permissão no banco.');
            });
          }
          recado('empresa', e.message);
        });
    },

    /* ---------- administração da nuvem ---------- */
    empresaDoPerfil: function (id, tenantId) {
      global.IADNuvem.definirEmpresaDoPerfil(id, tenantId)
        .then(function () { perfisNuvem = null; pintarUsuariosNuvem(true); })
        .catch(function (e) { alert('Não foi possível ligar à empresa: ' + e.message); pintarUsuariosNuvem(true); });
    },

    papelDoPerfil: function (id, papel) {
      if (papel === 'admin' && !U.confirmar('Administrador enxerga todas as empresas e pode mover pessoas entre elas. Confirma?')) {
        return pintarUsuariosNuvem(true);
      }
      global.IADNuvem.definirPapelDoPerfil(id, papel)
        .then(function () { perfisNuvem = null; pintarUsuariosNuvem(true); })
        .catch(function (e) { alert('Não foi possível mudar o papel: ' + e.message); pintarUsuariosNuvem(true); });
    },

    /* Manda o e-mail de senha nova. O link volta para o app com os tokens
       depois do #, e o boot faz o resto — é o mesmo caminho do convite.

       A resposta é a mesma para e-mail cadastrado e não cadastrado, de
       propósito: distinguir os dois faria desta tela uma forma de descobrir
       quem usa o sistema. */
    recuperarSenha: function () {
      const N = global.IADNuvem;
      if (!N.mandaNoAcesso()) { alert('Sem servidor configurado, a senha é deste aparelho.'); return; }
      U.formulario('Esqueci minha senha', [
        { id: 'email', rotulo: 'Seu e-mail', tipo: 'email' }
      ], {}, function (d) {
        const email = (d.email || '').trim();
        if (!email || email.indexOf('@') === -1) { alert('Informe um e-mail válido.'); return; }
        N.recuperarSenha(email, location.origin + location.pathname).then(function () {
          alert('Se este e-mail tiver conta, o link para definir a senha já está a caminho.\n\n' +
            'Abra o link no mesmo navegador, e o app pede a senha nova.');
        }).catch(function (e) {
          alert('Não consegui pedir o e-mail: ' + e.message);
        });
      });
    },

    /* Editar os dados de outra pessoa, e bloquear ou desbloquear. As três
       são atribuições do administrador, e quem confere isso é o banco: a tela
       pode esconder o botão, mas esconder não é impedir. Ver a correção 09.

       Não há excluir, e é decisão, não esquecimento: desligar um vendedor não
       pode apagar a carteira que ele atendia — cliente continua cliente depois
       que o vendedor sai. Bloqueio faz o mesmo trabalho e volta atrás. */
    editarPessoaNuvem: function (id) {
      const p = (perfisNuvem || []).find(function (x) { return x.id === id; }) || {};
      U.formulario('Editar pessoa', [
        { id: 'nome', rotulo: 'Nome', tipo: 'text', padrao: p.nome || '' },
        { id: 'whatsapp', rotulo: 'WhatsApp', tipo: 'text', padrao: p.whatsapp || '',
          placeholder: '(00) 00000-0000' }
      ], {}, function (d) {
        const nome = (d.nome || '').trim();
        if (!nome) { alert('Escreva um nome.'); return; }
        global.IADNuvem.definirDadosDoPerfil(id, nome, d.whatsapp)
          .then(function () { perfisNuvem = null; pintarUsuariosNuvem(true); })
          .catch(function (e) { alert('Não foi possível gravar: ' + e.message); });
      });
    },

    bloquearPessoa: function (id, estaBloqueada) {
      const p = (perfisNuvem || []).find(function (x) { return x.id === id; }) || {};
      const quem = p.nome || 'esta pessoa';
      if (!estaBloqueada && !U.confirmar('Bloquear ' + quem + '?\n\n' +
          'Ela não entra mais no sistema. Nada é apagado: os registros dela ' +
          'continuam na empresa, e você pode desbloquear quando quiser.')) return;
      global.IADNuvem.definirBloqueioDoPerfil(id, estaBloqueada)
        .then(function () { perfisNuvem = null; pintarUsuariosNuvem(true); })
        .catch(function (e) { alert('Não foi possível: ' + e.message); });
    },

    editarEmpresaNuvem: function (id) {
      const t = (empresasNuvem || []).find(function (x) { return x.id === id; }) || {};
      U.formulario('Editar empresa', camposEmpresaSistema(), t, function (d) {
        const nome = (d.nome || '').trim();
        if (!nome) { alert('A empresa precisa de um nome.'); return; }
        global.IADNuvem.definirDadosDaEmpresa(id, nome, d.cnpj, d)
          .then(function () { empresasNuvem = null; perfisNuvem = null; pintarUsuariosNuvem(true); })
          .catch(function (e) { alert('Não foi possível gravar: ' + e.message); });
      });
    },

    bloquearEmpresa: function (id, estaBloqueada) {
      const t = (empresasNuvem || []).find(function (x) { return x.id === id; }) || {};
      const quantos = (perfisNuvem || []).filter(function (p) { return p.tenant_id === id; }).length;
      /* Bloquear a própria empresa assusta: some a carteira e parece que o
         sistema quebrou. Não é impedido — administrador continua entrando, e
         é ele quem desbloqueia —, mas tem de estar dito antes, não depois. */
      const meu = global.IADNuvem.estado().perfil || {};
      const minhaEmpresa = meu.tenant_id === id;
      if (!estaBloqueada && !U.confirmar('Bloquear a ' + (t.nome || 'empresa') + '?\n\n' +
          'Ninguém dela entra mais' + (quantos ? ' — são ' + quantos + ' pessoa' + (quantos > 1 ? 's' : '') : '') + '. ' +
          'Só quem administra continua enxergando, e é quem desbloqueia.\n\n' +
          (minhaEmpresa ? 'Atenção: esta é a SUA empresa. Você continua entrando, porque administra o sistema, mas todo o resto da equipe dela fica de fora.\n\n' : '') +
          'Nenhum registro é apagado.')) return;
      global.IADNuvem.definirBloqueioDaEmpresa(id, estaBloqueada)
        .then(function () { empresasNuvem = null; perfisNuvem = null; pintarUsuariosNuvem(true); })
        .catch(function (e) { alert('Não foi possível: ' + e.message); });
    },

    /* Repergunta ao servidor sem recarregar a página: quem acabou de mexer nos
       segredos da função quer saber agora se resolveu. */
    reverAssistente: function () {
      IA.verificar().then(function () { render(); });
    },

    recarregarUsuariosNuvem: function () { perfisNuvem = null; pintarUsuariosNuvem(true); },

    novaEmpresaNuvem: function () {
      U.formulario('Nova empresa', camposEmpresaSistema(), {}, function (d) {
        if (!d.nome) return;
        global.IADNuvem.criarEmpresa(d.nome, d.cnpj, d)
          .then(function (empresa) { if(!empresa?.id) throw new Error('Cadastro não confirmado. Consulte a lista antes de tentar novamente.'); perfisNuvem = null; pintarUsuariosNuvem(true); alert('Empresa cadastrada. A ponte corporativa LH foi provisionada no servidor. Registre o primeiro gestor; ao ativar o acesso, ele encontrará sua ponte em Configuração → Acessos e conexões e o roteiro de instalação no LinkedHelper.'); })
          .catch(function (e) { alert('Não foi possível criar a empresa: ' + e.message); });
      });
    },

    /* Registrar antes de a pessoa existir é o que faz o vínculo ser decidido
       aqui, e não por ela na tela de cadastro. */
    convidarPessoa: function () {
      const empresas = empresasNuvem || [];
      if (!empresas.length) { alert('Crie uma empresa antes de registrar pessoas nela.'); return; }
      U.formulario('Registrar pessoa', [
        { id: 'nome', rotulo: 'Nome da pessoa', tipo: 'text', placeholder: 'como ela aparece na lista' },
        { id: 'email', rotulo: 'E-mail que ela vai usar', tipo: 'email' },
        { id: 'whatsapp', rotulo: 'WhatsApp (opcional)', tipo: 'text', placeholder: '(00) 00000-0000' },
        { id: 'tenantId', rotulo: 'Empresa', tipo: 'select',
          opcoes: empresas.map(function (t) { return { valor: t.id, rotulo: t.nome }; }) },
        { id: 'papel', rotulo: 'Papel', tipo: 'select', opcoes: [
          { valor: 'usuario', rotulo: 'Usuário — vê o que é dele' },
          { valor: 'gestor', rotulo: 'Gestor — vê a empresa inteira' },
          { valor: 'admin', rotulo: 'Administrador — vê todas as empresas' }] }
      ], {}, function (d) {
        const email = (d.email || '').trim();
        if (!email || email.indexOf('@') === -1) { alert('Informe um e-mail válido.'); return; }
        if (!d.nome || d.nome.trim().length < 2) { alert('Informe o nome completo.'); return; }
        /* O servidor valida novamente papel, empresa e administrador; a interface
           apenas coleta. Uma chamada registra o convite e dispara o e-mail. */
        global.IADNuvem.chamarFuncao('convite', {
          email: email.toLowerCase(),
          nome: d.nome.trim(),
          whatsapp: (d.whatsapp || '').trim(),
          tenant_id: d.tenantId,
          papel: d.papel
        }).then(function () {
          perfisNuvem = null;
          pintarUsuariosNuvem(true);
          alert('Usuário cadastrado e convite solicitado para ' + email +
            '.\n\nO link recebido permite criar uma senha nova, digitando-a duas vezes. Não há senha padrão.');
        }).catch(function (e) {
          alert('Cadastro não concluído: ' + e.message +
            '\n\nO convite pode ter ficado pendente. Confira a lista antes de repetir.');
          pintarUsuariosNuvem(true);
        });
      });
    },

    /* Envia de verdade, pelo servidor, quando a função de convite estiver
       publicada. Se ela não estiver, cai no caminho antigo — abrir o programa
       de e-mail com a mensagem pronta — em vez de deixar o botão sem efeito.

       Quem manda é o Supabase, e o remetente é o endereço configurado no SMTP
       dele. Ver nuvem/EMAIL.md. */
    enviarConvite: function (email) {
      const N = global.IADNuvem;
      if (!N.conectado()) {
        alert('Entre como administrador para reenviar convites.');
        return;
      }

      N.chamarFuncao('convite', {
        email: email,
        destino: location.origin + location.pathname
      }).then(function () {
        alert('Convite enviado para ' + email + '.\n\nA pessoa recebe um link para definir a senha dela.');
        render();
      }).catch(function (e) {
        /* Erro sem status quer dizer que a resposta nem chegou ao navegador:
           o gateway do Supabase recusou a chamada antes, e sem cabeçalho de
           CORS não há o que ler. Isso acontece tanto com função que não
           existe quanto com função publicada de Verify JWT ligado — daqui os
           dois são iguais, então a mensagem cita os dois (ver SEM_FUNCAO).

           Nos dois casos o caminho manual continua servindo, que é o que
           importa para quem está com o convite na mão. */
        if (!e.status || e.status === 404) {
          alert('O envio automático não está disponível. A função "convite" ' +
            SEM_FUNCAO + '\n\n' +
            'O cadastro permanece pendente; configure a função e clique em Enviar novamente. ' +
            'Não substitua o link seguro por um e-mail manual.');
          return;
        }
        alert('Não consegui enviar: ' + e.message);
      });
    },

    enviarPeloProgramaDeEmail: function (email) {
      const t = textoDoConvite(email);
      const url = 'mailto:' + encodeURIComponent(email) +
        '?subject=' + encodeURIComponent('Seu acesso ao IAD CRM') +
        '&body=' + encodeURIComponent(t);
      location.href = url;
    },

    copiarConvite: function (email) {
      const t = textoDoConvite(email);
      const pronto = function () { alert('Convite copiado. Cole no WhatsApp, no e-mail, onde preferir.'); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t).then(pronto, function () { U.formulario('Convite', [
          { id: 'texto', rotulo: 'Copie e envie', tipo: 'textarea', padrao: t }], {}, function () {}); });
      } else {
        U.formulario('Convite', [{ id: 'texto', rotulo: 'Copie e envie', tipo: 'textarea', padrao: t }], {}, function () {});
      }
    },

    cancelarConvite: function (email) {
      if (!U.confirmar('Cancelar o registro de ' + email + '?')) return;
      global.IADNuvem.removerConvite(email)
        .then(function () { perfisNuvem = null; pintarUsuariosNuvem(true); })
        .catch(function (e) { alert('Não foi possível cancelar: ' + e.message); });
    },

    filtrarTenant: function (valor) { A.definirFiltros({ tenant: valor, usuario: 'todos' }); render(); IA.verificar().then(function(mudou){if(mudou)render();}); },
    filtrarUsuarioAdmin: function (valor) { A.definirFiltros({ usuario: valor }); render(); IA.verificar().then(function(mudou){if(mudou)render();}); },

    /* ---------- usuários ---------- */
    /* As três guardas abaixo repetem o que a tela já decide ao desenhar os
       botões. Não é redundância: esconder um botão não impede nada — a função
       continua no window, e o console do navegador chega nela. A tela evita o
       engano; estas linhas evitam a burla. A regra que vale de verdade é a do
       servidor, nas políticas do banco; aqui é o cadastro deste aparelho. */
    novoUsuario: function () {
      if (!A.ehAdmin()) {
        alert('Só quem administra cria acessos. Peça a quem administra o sistema.');
        return;
      }
      U.formulario('Novo usuário', camposUsuario(), {}, function (d) {
        if (!d.nome || !d.email) { alert('Nome e e-mail são obrigatórios.'); return; }
        if (!d.senha || d.senha.length < 6) { alert('Defina uma senha de ao menos 6 caracteres.'); return; }
        A.criarUsuario({
          nome: d.nome, email: d.email, login: d.login || d.email, whatsapp: d.whatsapp,
          tenantId: d.tenantId || Store.tenantDeTrabalho(), papel: d.papel,
          emailConfirmado: true
        }, d.senha).then(render).catch(function (e) { alert(e.message); });
      });
    },

    editarUsuario: function (id) {
      const u = A.usuario(id);
      if (!u) return;
      const eu = A.atual();
      if (!A.ehAdmin() && !(eu && eu.id === id)) {
        alert('Você só edita os seus próprios dados.');
        return;
      }
      U.formulario('Editar usuário', camposUsuario(u).concat([
        { id: 'ativo', rotulo: 'Situação', tipo: 'select', opcoes: [{ valor: 'sim', rotulo: 'Ativo' }, { valor: 'nao', rotulo: 'Inativo' }] }
      ]), Object.assign({}, u, { senha: '', ativo: u.ativo === false ? 'nao' : 'sim' }), function (d) {
        A.salvarUsuario(id, {
          nome: d.nome, email: d.email, login: d.login, whatsapp: d.whatsapp,
          tenantId: d.tenantId || u.tenantId, papel: d.papel, ativo: d.ativo === 'sim'
        }, d.senha || null).then(render).catch(function (e) { alert(e.message); });
      });
    },

    excluirUsuario: function (id) {
      const eu = A.atual();
      if (!A.ehAdmin()) {
        alert('Só quem administra remove acessos. Peça a quem administra o sistema.');
        return;
      }
      if (eu && eu.id === id) {
        alert('Você não pode remover o seu próprio acesso.');
        return;
      }
      if (!U.confirmar('Excluir este acesso deste aparelho?\n\n' +
          'A conta no servidor continua existindo — lá o caminho é bloquear. ' +
          'Os registros criados por ela continuam no sistema.')) return;
      try { A.excluirUsuario(id); render(); }
      catch (e) { alert(e.message); }
    },

    instalar: function () {
      if (!promptInstalacao) {
        alert('Use o menu do navegador: “Instalar aplicativo” (Chrome/Edge) ou Compartilhar → “Adicionar à Tela de Início” (Safari/iPhone).');
        return;
      }
      promptInstalacao.prompt();
      promptInstalacao = null;
    }
  };

  function pendenteAtual() {
    return V.pendenteAcesso ? V.pendenteAcesso() : null;
  }

  function recado(tela, texto, usuario) {
    V.definirTelaAcesso(tela, usuario === undefined ? undefined : usuario, texto);
    render();
  }

  function camposUsuario(u) {
    const admin = A.ehAdmin();
    const empresas = A.tenants();
    const campos = [
      { id: 'nome', rotulo: 'Nome' },
      { id: 'email', rotulo: 'E-mail' },
      { id: 'login', rotulo: 'Login (opcional, o padrão é o e-mail)' },
      { id: 'whatsapp', rotulo: 'WhatsApp' },
      { id: 'senha', rotulo: u ? 'Nova senha (deixe vazio para manter)' : 'Senha', tipo: 'password' }
    ];
    if (admin) {
      campos.push({
        id: 'tenantId', rotulo: 'Empresa', tipo: 'select',
        opcoes: empresas.map(function (t) { return { valor: t.id, rotulo: t.nome }; })
      });
      campos.push({
        id: 'papel', rotulo: 'Papel', tipo: 'select',
        opcoes: [{ valor: 'usuario', rotulo: 'Usuário' }, { valor: 'gestor', rotulo: 'Gestor' },
                 { valor: 'admin', rotulo: 'Administrador' }]
      });
    }
    return campos;
  }

  /* Marcar e desmarcar todos, com o contador acompanhando.

     O contador não é enfeite: a lista rola, e o botão mexe em caixas que estão
     fora da tela. Sem um número mudando, "Marcar todos" numa lista de vinte é
     um clique que não parece ter feito nada. Ele também acompanha os cliques
     avulsos, senão passaria a mentir no instante seguinte. */
  /* Baixa na ponte, sempre no balde de onde a lista veio. Estava espalhada em
     três lugares e dois deles usavam o balde da empresa logada — então
     excluir um lead resgatado de outro balde não apagava nada, e ele voltava
     na busca seguinte. */
  /* Todo id de entrega que aquele lead carrega, inclusive os das cópias que
     foram juntadas nele. Faltar um é a cópia voltar na próxima leitura. */
  function idsDosLeads(lista) {
    const ids = [];
    (lista || []).forEach(function (l) {
      if (l.id) ids.push(l.id);
      (l.idsIrmaos || []).forEach(function (x) { if (x) ids.push(x); });
    });
    return ids;
  }

  /* Junta as entregas repetidas da mesma pessoa na mesma campanha — o mesmo
     critério do descarte, porque é a mesma pergunta: "isto é a mesma pessoa
     para este fim?".

     Fica a entrega mais recente, completada com o que só as outras tinham. Os
     ids das outras viajam junto em idsIrmaos para receberem baixa na ponte:
     sem isso a cópia some da tela e volta na leitura seguinte, para sempre. */
  function juntarLeadsRepetidos(lista) {
    const porChave = {};
    const saida = [];

    const quando = function (l) {
      const daConversa = (l.conversa || []).map(function (m) { return m.quando || ''; }).sort().pop();
      return String(l.respostaEm || daConversa || '');
    };

    const completar = function (fica, vai) {
      Object.keys(vai).forEach(function (k) {
        if (k === 'id' || k === 'idsIrmaos') return;
        const atual = fica[k];
        const vazio = atual == null || atual === '' ||
          (Array.isArray(atual) && !atual.length);
        if (vazio) { fica[k] = vai[k]; return; }
        /* A conversa mais longa vence: uma entrega pode ter chegado antes de
           a pessoa responder de novo. */
        if (k === 'conversa' && Array.isArray(vai.conversa)) {
          fica.conversa = global.IADLHBriefing ? global.IADLHBriefing.mergeMessages(fica.conversa,vai.conversa) : (vai.conversa.length > (fica.conversa||[]).length ? vai.conversa : fica.conversa);
        }
        if(k==='historicoBruto'&&Array.isArray(vai[k]))fica[k]=(fica[k]||[]).concat(vai[k].filter(function(h){return !(fica[k]||[]).some(function(a){return a.campo===h.campo&&a.valor===h.valor;});}));
      });
      fica.idsIrmaos = (fica.idsIrmaos || [])
        .concat(vai.id || [], vai.idsIrmaos || [])
        .filter(Boolean);
    };

    (lista || []).forEach(function (l) {
      const identidade=Store.chaveDoLead(l);
      const chave = identidade ? (l.origem||'lh')+'|'+identidade : '';
      /* Sem nome, sem perfil e sem empresa não dá para dizer que é a mesma
         pessoa. Passa direto: juntar no escuro é pior do que repetir. */
      if (!chave) { saida.push(l); return; }

      const antes = porChave[chave];
      if (!antes) { porChave[chave] = l; saida.push(l); return; }

      if (quando(l) > quando(antes)) {
        completar(l, antes);
        saida[saida.indexOf(antes)] = l;
        porChave[chave] = l;
      } else {
        completar(antes, l);
      }
    });
    saida.forEach(function(l){if(l.origem==='linkleads'||!global.IADLHBriefing)return;const falas=(l.conversa||[]).filter(function(m){return m.cliente===true;});if(falas.length){const ultima=falas[falas.length-1];l.resposta=ultima.texto;l.respostaEm=String(ultima.quando||'').slice(0,10);l.mensagensDele=falas.length;}});
    return saida;
  }

  function aguardarGravacaoLH(origem){
    const N=global.IADNuvem,S=global.IADSincronia;
    return new Promise(function(resolve,reject){
      if(!N||!S||!N.conectado()||!S.temSessao())return reject(Error('Sem sessão de gravação.'));
      const limite=Date.now()+45000;
      const estadoInicial=S.estado(),casInicial=N.diagnosticoPendenciasCAS&&N.diagnosticoPendenciasCAS();
      if(estadoInicial.situacao!=='ocioso'||estadoInicial.naFila||(estadoInicial.atrasadas||[]).length||(casInicial&&(!casInicial.disponivel||casInicial.quantidade>0))||N.haMudancas())S.tentarDeNovo();
      const verificar=function(){
        if(global.IADIntegracoes.empresaAtual()!==origem.tenant||(Store.contexto().usuario||{}).id!==origem.usuario||!S.temSessao())return reject(Error('Sessão ou empresa mudou.'));
        const estado=S.estado(),cas=N.diagnosticoPendenciasCAS&&N.diagnosticoPendenciasCAS();
        if(estado.situacao==='ocioso'&&!estado.naFila&&!(estado.atrasadas||[]).length&&(!cas||(cas.disponivel&&cas.quantidade===0))&&!N.haMudancas())return resolve();
        if(Date.now()>=limite||estado.situacao==='erro')return reject(Error(estado.recado||'Gravação não confirmada.'));
        setTimeout(verificar,250);
      };verificar();
    });
  }

  // O recibo específico no banco, não a fila global do navegador, determina
  // quando uma importação está concluída. O sincronizador continua normalmente.
  async function confirmarRecibosLoteLH(N,origem,token,conclusoes,escopo,avisar){
    const S=global.IADSincronia;
    const conferir=()=>{if(!escopo()||!S||!S.temSessao())throw Error('Sessão ou empresa mudou.');};
    conferir();
    const temImportados=conclusoes.some(x=>x.destino==='importado');
    if(temImportados)S.tentarDeNovo();
    let restantes=conclusoes.slice();
    const respostas=new Map();
    // Consultar imediatamente e repetir apenas IDs sem prova. Nunca reenviar registros.
    const intervalos=[0,500,1000,2000,3000,4000];
    for(const intervalo of intervalos){
      if(!restantes.length)break;
      if(intervalo)await new Promise(resolve=>setTimeout(resolve,intervalo));
      conferir();
      avisar('Verificando '+restantes.length+' recibo(s) no banco — '+(conclusoes.length-restantes.length)+' verificado(s)…');
      const fim=await N.concluirImportacaoLH(origem.tenant,token,restantes);
      conferir();
      if(!Array.isArray(fim)||fim.length!==restantes.length||new Set(fim.map(x=>x.i)).size!==restantes.length||fim.some(x=>!restantes.some(g=>g.i===x.i)||!['concluido','sem_prova','sem_reserva'].includes(x.estado)))throw Error('Recibo de gravação não confirmado.');
      fim.forEach(x=>respostas.set(x.i,x));
      restantes=restantes.filter(g=>g.destino==='importado'&&respostas.get(g.i).estado==='sem_prova');
      if(!restantes.length)break;
      const estado=S.estado();
      if(estado.situacao==='erro'||estado.situacao==='pausado')break;
      if(estado.situacao==='ocioso'&&!estado.naFila&&!N.haMudancas())break;
    }
    return Array.from(respostas.values());
  }

  async function processarLoteLH(escolhas,origem,avisar=()=>{}){
    const N=global.IADNuvem,I=global.IADIntegracoes;
    const escopo=function(){return I.empresaAtual()===origem.tenant&&(Store.contexto().usuario||{}).id===origem.usuario;};
    if(escolhas.some(x=>(x.lead._conexaoLH||null)!==(origem.conexao||null)))throw Error('Conexão LH divergente; nenhuma baixa executada.');
    if(!escopo()||!N||!N.reservarImportacaoLH||!N.concluirImportacaoLH||!global.crypto||!global.crypto.subtle||!global.localStorage||!global.navigator||!global.navigator.locks)throw Error('Importação segura requer sessão ativa e navegador com Web Locks.');
    return global.navigator.locks.request('iad-lh:'+origem.tenant,async function(){
      if(!escopo())throw Error('Sessão ou empresa mudou.');
      const chaveToken='iad-lh-token:'+origem.tenant+':'+origem.usuario;
      let token=global.localStorage.getItem(chaveToken)||(global.sessionStorage&&global.sessionStorage.getItem(chaveToken));if(!token)token=global.crypto.randomUUID();global.localStorage.setItem(chaveToken,token);
      const hash=async function(v){const b=await global.crypto.subtle.digest('SHA-256',new TextEncoder().encode(v));return Array.from(new Uint8Array(b)).map(function(n){return n.toString(16).padStart(2,'0');}).join('');};
      const tokenHash=await hash(token);
      const importar=escolhas.some(function(x){return x.destino==='importado';});
      // A releitura protegida após a reserva basta; evita duas consultas de delta.
      if(importar){await aguardarGravacaoLH(origem);if(!escopo())throw Error('Sessão ou empresa mudou.');}
      const grupos=await Promise.all(escolhas.map(async function(x,i){
        const ids=Array.from(new Set(idsDosLeads([x.lead]).map(String)));
        if(!ids.length)throw Error('Entrega LH sem identificador.');
        const identidade=Store.chaveDoLead(x.lead)||('entrega:'+ids[0]);
        const l=x.lead,dom=dominioDe(l.empresaDominio||l.empresaSite),nome=achatarNome(l.empresa),cnpj=global.IADEmpresaCadastro?.validarCnpj(l.empresaCnpj)||'';
        const chaves=[cnpj?'cnpj:'+cnpj:'',dom?'dominio:'+dom:'',nome?'empresa:'+nome:''].filter(Boolean);
        const perfil=perfilLinkedin(l.linkedin);const pessoa=perfil?'perfil:'+perfil:(l.email?'email:'+String(l.email).trim().toLowerCase():'');
        return {i:i,key:await hash(identidade),ids:ids,contaKeys:await Promise.all(chaves.map(hash)),pessoa:pessoa?await hash(pessoa):''};
      }));
      if(!escopo())throw Error('Sessão ou empresa mudou.');
      avisar('Reservando '+grupos.length+' contato(s) no servidor…');
      const reservados=await N.reservarImportacaoLH(origem.tenant,token,grupos);
      if(!escopo()||!Array.isArray(reservados)||reservados.length!==grupos.length)throw Error('Reserva não confirmada.');
      const r={importados:0,nutridos:0,jaConcluidos:0,pendentes:0,baixaPendente:0,erros:[],ids:[],detalhes:[]},conclusoes=[],ja=[],resultadosLocais=new Map();
      const temReserva=reservados.some(function(a){return a.estado==='reservado';});
      if(importar&&temReserva){if(N.haMudancas())await aguardarGravacaoLH(origem);await N.puxar();if(!escopo())throw Error('Sessão ou empresa mudou.');}
      let numero=0;
      for(const a of reservados){
        avisar('Preparando registro '+(++numero)+' de '+reservados.length+'…');
        const g=grupos[a.i],x=escolhas[a.i];if(!g||!x)throw Error('Reserva inconsistente.');
        if(a.estado==='concluido'){ja.push(...g.ids);r.jaConcluidos++;r.detalhes.push({nome:x.lead.nome||'',empresa:x.lead.empresa||'',entregas:g.ids.length,estado:'anterior'});continue;}
        if(a.estado!=='reservado'){r.pendentes++;r.erros.push('Entrega ocupada ou identidade exige revisão.');r.detalhes.push({nome:x.lead.nome||'',empresa:x.lead.empresa||'',entregas:g.ids.length,estado:'pendente',motivo:'Entrega ocupada ou identidade exige revisão.'});continue;}
        if(!escopo())throw Error('Sessão ou empresa mudou.');
        try{
          if(x.destino==='excluido'){Store.descartarLead(x.lead,x.motivo||'Excluído na importação');conclusoes.push(Object.assign({},g,{destino:'excluido'}));resultadosLocais.set(g.i,{nome:x.lead.nome||'',empresa:x.lead.empresa||'',entregas:g.ids.length,estado:'excluido'});continue;}
          if(a.refs){
            const conta=Store.conta(a.refs.conta),contato=Store.contato(a.refs.contato),op=Store.oportunidade(a.refs.op);
            if(!conta||!contato||!op||conta.tenantId!==origem.tenant||contato.contaId!==conta.id||op.contaId!==conta.id||!Store.visivel(conta,true)||!Store.visivel(contato,true)||!Store.visivel(op,true))throw Error('Registro anterior não visível; revisão necessária.');
            x.lead._lhRefs=a.refs;x.lead.usarContaSugerida=true;if(!op.desfecho)x.lead.usarNegociacaoAberta=op.id;
          }
          const v=importarUmLead(x.lead,x.segmento,x.marcado);
          const recibo={key:g.key,ids:g.ids,conta:v.contaId,contato:v.contatoId,op:v.op.id,tarefa:v.tarefaId||'',tokenHash:tokenHash,nutricao:v.nutricao};
          const eventos=v.op.eventos||[];
          const comprovado=eventos.some(function(e){const q=e.lhRecibo;return q&&q.key===recibo.key&&q.tokenHash===recibo.tokenHash&&q.contato===recibo.contato&&Array.isArray(q.ids)&&recibo.ids.every(function(id){return q.ids.includes(id);})&&q.tarefa===recibo.tarefa;});
          if(!comprovado)Store.atualizarOportunidade(v.op.id,{eventos:[{id:Store.uid('evt'),tipo:'sistema',titulo:'Importação Linked Helper — recibo de persistência',data:Store.hoje(),contatoId:v.contatoId,lhRecibo:recibo},...eventos]});
          conclusoes.push(Object.assign({},g,{destino:'importado',conta:v.contaId,contato:v.contatoId,op:v.op.id,tarefa:v.tarefaId||'',nutricao:v.nutricao}));
          resultadosLocais.set(g.i,{nome:x.lead.nome||'',empresa:Store.conta(v.contaId)?.nome||x.lead.empresa||'',entregas:g.ids.length,estado:'importado',op:v.op.id,conta:v.contaId,contato:v.contatoId,titulo:v.op.titulo||'',novo:!!v.novo,contatoNovo:!!v.contatoNovo,nutricao:!!v.nutricao,tarefa:v.tarefaId||''});
        }catch(e){r.pendentes++;r.erros.push('Uma entrega ficou preservada para revisão: '+e.message);r.detalhes.push({nome:x.lead.nome||'',empresa:x.lead.empresa||'',entregas:g.ids.length,estado:'pendente',motivo:e.message});}
      }
      if(conclusoes.length){
        if(!escopo())throw Error('Sessão ou empresa mudou.');
        avisar('Gravando e verificando os recibos deste lote…');
        const fim=await confirmarRecibosLoteLH(N,origem,token,conclusoes,escopo,avisar);
        if(!escopo()||!Array.isArray(fim))throw Error('Recibo de gravação não confirmado.');
        const ok=new Set(fim.filter(function(x){return x.estado==='concluido';}).map(function(x){return x.i;}));
        for(const x of conclusoes){const detalhe=resultadosLocais.get(x.i);if(ok.has(x.i)){ja.push(...x.ids);if(detalhe)r.detalhes.push(detalhe);if(x.destino==='importado'){r.importados++;if(x.nutricao)r.nutridos++;}}else{r.pendentes++;r.erros.push('Recibo sem prova de gravação.');if(detalhe)r.detalhes.push({nome:detalhe.nome,empresa:detalhe.empresa,entregas:detalhe.entregas,estado:'pendente',motivo:'Recibo sem prova de gravação.'});}}
      }
      const ids=Array.from(new Set(ja));r.gravadas=ids.length;if(ids.length){
        if(!escopo())throw Error('Sessão ou empresa mudou.');
        avisar('Gravação comprovada. Confirmando baixa de '+ids.length+' entrega(s) na ponte…');
        try{
          if(origem.conexao){const baixa=await N.chamarFuncao('lh-conexao',{conexao:origem.conexao,acao:'baixar',ids});if(baixa?.estado!=='ok'||baixa.confirmados!==ids.length)throw Error('Baixa da conexão não confirmada.');}
          else await(origem.antigo?I.marcarNoBalde(ids,origem.balde,true):I.marcarProcessados(ids,true));
          r.ids=ids;
          if(escopo())leads=(leads||[]).filter(l=>!ids.includes(l.id));
        }catch(e){r.baixaPendente=ids.length;r.erros.push('Registros gravados; baixa na ponte não confirmada: '+e.message);}
      }
      return r;
    });
  }

  // A apresentação distingue pessoa, negociação e entrega, sem alterar os recibos.
  function resumoResultadoLH(r){
    const importados=r.detalhes.filter(d=>d.estado==='importado');
    const novas=new Set(importados.filter(d=>d.novo).map(d=>d.op));
    const atualizadas=new Set(importados.filter(d=>!novas.has(d.op)).map(d=>d.op));
    const contatosNovos=new Set(importados.filter(d=>d.contatoNovo).map(d=>d.contato));
    const contatosExistentes=new Set(importados.filter(d=>!contatosNovos.has(d.contato)).map(d=>d.contato));
    return {novas:novas.size,atualizadas:atualizadas.size,contatosNovos:contatosNovos.size,contatosExistentes:contatosExistentes.size,entregasGravadas:r.gravadas??r.detalhes.filter(d=>d.estado!=='pendente').reduce((n,d)=>n+d.entregas,0),entregasPendentes:r.detalhes.filter(d=>d.estado==='pendente').reduce((n,d)=>n+d.entregas,0),tarefas:new Set(importados.map(d=>d.tarefa).filter(Boolean)).size};
  }
  function mostrarResultadoLH(r,origem){
    const escopo=()=>global.IADIntegracoes.empresaAtual()===origem.tenant&&(Store.contexto().usuario||{}).id===origem.usuario;
    if(!escopo())return;
    const resumo=resumoResultadoLH(r),dlg=document.createElement('dialog');dlg.className='revisao-ia';
    const corpo=document.createElement('div');corpo.className='corpo';dlg.append(corpo);
    const el=(tag,txt,classe)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=String(txt);if(classe)n.className=classe;return n;};
    corpo.append(el('h2',resumo.entregasPendentes||r.baixaPendente?'Importação com pendências':'Importação concluída'));
    corpo.append(el('p',resumo.entregasGravadas+' entrega(s) com gravação comprovada · '+r.ids.length+' com baixa confirmada na ponte.'));
    const grade=el('div');grade.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:12px 0;';
    for(const [titulo,valor] of [['Novas oportunidades',resumo.novas],['Oportunidades atualizadas',resumo.atualizadas],['Contatos novos',resumo.contatosNovos],['Contatos existentes',resumo.contatosExistentes],['Registros destinados ao Pipeline',r.importados-r.nutridos],['Registros destinados à Nutrição',r.nutridos],['Tarefas vinculadas',resumo.tarefas],['Entregas pendentes',resumo.entregasPendentes]]){
      const item=el('div');item.style.cssText='border:1px solid var(--line);border-radius:8px;padding:10px;';item.append(el('div',titulo,'small muted'),el('strong',valor));grade.append(item);
    }
    corpo.append(grade);
    if(r.baixaPendente)corpo.append(el('p',r.baixaPendente+' entrega(s) gravadas, mas com baixa pendente. Na próxima consulta, o IaD tentará somente confirmar a baixa, sem nova análise.'));
    if(r.jaConcluidos)corpo.append(el('p',r.jaConcluidos+' contato(s) já gravados anteriormente, sem nova importação.'));
    corpo.append(el('h3','Contatos e destinos'));
    const lista=el('div');lista.style.cssText='display:grid;gap:10px;max-height:45vh;overflow:auto;padding:2px;';
    const fechar=()=>{dlg.close();dlg.remove();};
    for(const d of r.detalhes){
      const item=el('div');item.style.cssText='border-bottom:1px solid var(--line);padding:8px 0;';
      item.append(el('strong',(d.nome||'Contato sem nome')+' · '+(d.empresa||'Empresa não informada')));
      const status=d.estado==='importado'?((d.novo?'Nova oportunidade':'Oportunidade atualizada')+' · Tratamento do contato: '+(d.nutricao?'Nutrição':'Pipeline')+' · '+(d.contatoNovo?'Contato novo':'Contato existente')):d.estado==='anterior'?'Já gravado anteriormente':d.estado==='excluido'?'Exclusão confirmada':'Aguardando confirmação: '+(d.motivo||'');
      item.append(el('p',status+' · '+d.entregas+' entrega(s)','small muted'));
      if(d.estado==='importado'){
        if(d.titulo)item.append(el('p',d.titulo,'small'));
        const botao=el('button','Abrir oportunidade','btn ghost');botao.type='button';
        botao.addEventListener('click',()=>{if(!escopo())return fechar();const op=Store.oportunidade(d.op);if(!op||!Store.visivel(op,true)){item.append(el('p','Oportunidade indisponível na carteira atual.','small muted'));return;}fechar();location.hash='#/op/'+d.op;render();});
        const contato=el('button','Abrir contato','btn ghost');contato.type='button';contato.addEventListener('click',()=>{if(!escopo())return fechar();const c=Store.contato(d.contato);if(!c||c.contaId!==d.conta||!Store.visivel(c,true)){item.append(el('p','Contato indisponível na carteira atual.','small muted'));return;}fechar();App.editarContato(c.id);});
        const acoes=el('div',undefined,'es-row');acoes.append(botao,contato);item.append(acoes);
      }
      lista.append(item);
    }
    corpo.append(lista);
    if(r.erros.length){const detalhe=el('details');detalhe.append(el('summary','Detalhes das pendências'));r.erros.forEach(erro=>detalhe.append(el('p',erro,'small muted')));corpo.append(detalhe);}
    const rodape=el('div',undefined,'rodape'),ok=el('button','Concluir','btn');ok.type='button';ok.addEventListener('click',fechar);rodape.append(ok);dlg.append(rodape);
    dlg.addEventListener('cancel',e=>{e.preventDefault();fechar();});document.body.append(dlg);dlg.showModal();
  }

  function confirmarBaixaLH(ids){
    if(!ids||!ids.length)return Promise.resolve();
    const N=global.IADNuvem,S=global.IADSincronia,I=global.IADIntegracoes;
    const contexto=function(){const c=Store.contexto();return JSON.stringify([c.usuario&&c.usuario.id,c.tenantId,c.filtros&&c.filtros.tenant]);};
    const escopo=contexto(),antigo=vindosDoBaldeAntigo,balde=baldeDeOrigem;
    return new Promise(function(resolve,reject){
      if(!N||!S||!N.conectado()||!S.temSessao())return reject(Error('Sem sessão de gravação.'));
      const limite=Date.now()+45000;S.tentarDeNovo();
      const verificar=function(){
        if(contexto()!==escopo||!S.temSessao())return reject(Error('Sessão ou empresa mudou.'));
        const estado=S.estado();const cas=N.diagnosticoPendenciasCAS&&N.diagnosticoPendenciasCAS();
        if(estado.situacao==='ocioso'&&!estado.naFila&&!(estado.atrasadas||[]).length&&(!cas||(cas.disponivel&&cas.quantidade===0))&&!N.haMudancas()){
          return (antigo?I.marcarNoBalde(ids,balde,true):I.marcarProcessados(ids,true)).then(resolve,reject);
        }
        if(Date.now()>=limite||estado.situacao==='erro')return reject(Error(estado.recado||'Gravação não confirmada.'));
        setTimeout(verificar,250);
      };verificar();
    });
  }

  function darBaixa(ids,registros) {
    if (!ids || !ids.length) return Promise.resolve();
    if(registros&&registros.length&&registros.every(function(l){return l.origem==='linkleads';}))return vindosDoBaldeAntigo?global.IADIntegracoes.marcarNoBalde(ids,baldeDeOrigem):global.IADIntegracoes.marcarProcessados(ids);
    return confirmarBaixaLH(ids).catch(function(e){console.warn('Baixa preservada:',e.message);});
  }

  function ligarMarcacaoEmLote(dlg, lista, origem) {
    const caixas = Array.prototype.slice.call(dlg.querySelectorAll('[data-lead]'));
    const conta = dlg.querySelector('[data-conta-marcados]');
    if (!caixas.length) return;

    const vivas = function () {
      return caixas.filter(function (c) { return !c.closest('.achado').hidden; });
    };
    const pintar = function () {
      if (!conta) return;
      const restantes = vivas();
      const n = restantes.filter(function (c) { return c.checked; }).length;
      conta.textContent = lista.every(function(l){return l.origem==='linkleads';}) ? n + ' de ' + restantes.length + ' marcados' : n + ' marcados · ' + (restantes.length-n) + ' desmarcados (Nutrição)';
    };
    dlg.querySelectorAll('[data-marcar]').forEach(function (b) {
      b.addEventListener('click', function () {
        const ligar = b.getAttribute('data-marcar') === 'todos';
        vivas().forEach(function (c) { c.checked = !c.disabled && ligar; });
        pintar();
      });
    });

    /* Excluir tira da ponte, não do CRM: o lead nunca virou registro nenhum.
       Some da lista e não volta na próxima busca — que é o ponto. Some da
       tela na hora e a ponte é avisada em seguida, porque esperar a rede para
       apagar uma linha faria a tela parecer travada. */
    const sumir = function (i) {
      const lead = lista[i];
      const linha = caixas.filter(function (c) { return Number(c.getAttribute('data-lead')) === i; })[0];
      if (!lead || !linha) return null;
      linha.checked = false;
      linha.closest('.achado').hidden = true;
      return lead.id;
    };

    /* Copiar a próxima mensagem. O botão confirma na própria legenda e volta
       sozinho: sem isso, num diálogo com nove leads, ninguém sabe se o clique
       pegou — e clicar duas vezes em "copiar" não dá erro nenhum, só dúvida.

       `clipboard` falha em http sem cadeado e em navegador antigo. Quando
       falha, o texto é selecionado na tela: copiar à mão é um Ctrl+C, e é
       melhor do que um botão que não faz nada e não diz. */
    dlg.querySelectorAll('[data-copiar]').forEach(function (b) {
      b.addEventListener('click', function () {
        const lead = lista[Number(b.getAttribute('data-copiar'))];
        if (!lead || !lead.pergunta) return;
        const antes = b.textContent;
        const confirmar = function (texto) {
          b.textContent = texto;
          setTimeout(function () { b.textContent = antes; }, 2000);
        };
        const aMao = function () {
          const alvo = b.closest('.pergunta-pronta');
          const p = alvo && alvo.querySelector('p');
          if (p && global.getSelection) {
            const faixa = document.createRange();
            faixa.selectNodeContents(p);
            const sel = global.getSelection();
            sel.removeAllRanges();
            sel.addRange(faixa);
          }
          confirmar('selecionei — Ctrl+C');
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(lead.pergunta).then(function () { confirmar('copiado'); }, aMao);
        } else {
          aMao();
        }
      });
    });

    dlg.querySelectorAll('[data-excluir]').forEach(function (b) {
      b.addEventListener('click', function () {
        const i = Number(b.getAttribute('data-excluir'));
        const lead = lista[i];
        if(lead&&lead.origem!=='linkleads'){b.disabled=true;processarLoteLH([{lead:lead,destino:'excluido'}],origem).then(function(r){if(r.ids.includes(lead.id)){sumir(i);pintar();}else alert('Entrega preservada para revisão.');}).catch(function(e){alert(e.message);}).finally(function(){b.disabled=false;});return;}
        const id = sumir(i);
        if (!id) return;
        /* Duas coisas, e a segunda é a que faltava: apagar a ENTREGA da ponte
           e registrar a PESSOA como descartada. Sem a segunda, a próxima
           mensagem dela chega com id novo e reaparece na lista. */
        Store.descartarLead(lead, 'Excluído na tela de importação');
        darBaixa(idsDosLeads([lead]),[lead]);
        leads = (leads || []).filter(function (l) { return l.id !== id; });
        pintar();
      });
    });

    const emLote = dlg.querySelector('[data-excluir-desmarcados]');
    if (emLote) {
      emLote.addEventListener('click', function () {
        const alvos = vivas().filter(function (c) { return !c.checked; })
          .map(function (c) { return Number(c.getAttribute('data-lead')); });
        if (!alvos.length) { alert('Não há lead desmarcado para excluir.'); return; }
        /* Aqui a confirmação vale a interrupção: excluir um lead é um clique
           reversível pela cabeça de quem clicou, excluir doze não é. */
        if (!U.confirmar('Excluir ' + alvos.length +
          (alvos.length === 1 ? ' lead desmarcado' : ' leads desmarcados') +
          ' da ponte?\n\nEles não voltam na próxima busca desta campanha, nem quando o Linked Helper ' +
          'reentregar as mesmas pessoas. Em outra campanha voltam a aparecer. ' +
          'Nada é apagado do CRM — estes leads nunca viraram registro.')) return;
        const excluidos = alvos.map(function (i) { return lista[i]; });
        if(excluidos.every(function(l){return l.origem!=='linkleads';})){emLote.disabled=true;processarLoteLH(excluidos.map(function(l){return {lead:l,destino:'excluido',motivo:'Excluído em lote na importação'};}),origem).then(function(r){alvos.forEach(function(i){if(r.ids.includes(lista[i].id))sumir(i);});pintar();if(r.pendentes)alert(r.pendentes+' entrega(s) preservada(s) para revisão.');}).catch(function(e){alert(e.message);}).finally(function(){emLote.disabled=false;});return;}
        excluidos.forEach(function (l) { Store.descartarLead(l, 'Excluído em lote na importação'); });
        const ids = alvos.map(sumir).filter(Boolean);
        darBaixa(idsDosLeads(excluidos),excluidos);
        leads = (leads || []).filter(function (l) { return ids.indexOf(l.id) === -1; });
        pintar();
      });
    }

    caixas.forEach(function (c) { c.addEventListener('change', pintar); });
    pintar();
  }

  /* A recusa é gravada quando é LIDA, não quando é importada nem quando é
     excluída — justamente porque na maioria das vezes ela não vai ser nem uma
     coisa nem outra: o vendedor exclui e ela some para sempre. É esse o
     momento em que o dado existe.

     Fica fora do pipeline. Não vira conta, contato nem negócio: vira linha na
     auditoria da campanha, que é o único lugar onde ela ainda serve para
     alguma coisa.

     O Store descarta repetição pelo id do lead, então gravar a cada busca não
     infla a tabela. */
  function guardarRecusas(lista) {
    lista.forEach(function (l) {
      const motivo = V.recusaDoCliente(l);
      if (!motivo) return;
      const dele = (l.conversa || []).filter(function (m) { return m.nosso===false; });
      const ultima = dele[dele.length - 1];
      Store.registrarRecusa({
        leadId: l.id, campanha: l.campanha || '', sdr: l.operador || '',
        nome: l.nome || '', cargo: l.cargo || '', empresa: l.empresa || '',
        linkedin: l.linkedin || '',
        texto: ultima ? ultima.texto : (l.resposta || ''),
        motivo: motivo,
        origem: l.respostaDaIA === 'negativa' ? 'ia' : 'regra',
        data: (ultima && ultima.quando) || l.respostaEm || Store.hoje()
      });
    });
  }

  /* ---------- reconciliação: o mesmo mundo chegando duas vezes ----------

     A ponte não manda "o lead"; ela manda uma INTERAÇÃO. A mesma pessoa
     responde de novo na semana seguinte, um colega dela responde a mesma
     campanha, a mesma pessoa cai numa campanha nova — e cada uma dessas
     coisas chega como um registro novo, com id novo, que a ponte nunca viu
     marcado como processado.

     Enquanto isto aqui criava tudo sempre, quatro leituras da mesma empresa
     deixavam quatro contatos, quatro oportunidades e quatro tarefas. E a
     conta piorava sozinha: a oportunidade nasce com todos os contatos da
     conta vinculados, então a quarta cópia entrava com o buying group cheio
     de cópias da mesma pessoa, e a cobertura de papéis passava a mentir.

     Então antes de criar qualquer coisa, procura-se o que já existe. */

  function achatarNome(x) {
    return String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  /* O perfil do LinkedIn é o identificador mais confiável que a ponte manda:
     é único, é estável e vem em quase todo registro. O e-mail vem menos e o
     nome é o último recurso — homônimo dentro da mesma empresa é raro, mas
     "Marcos" e "Marcos Silva" na mesma conta são a mesma pessoa. */
  function perfilLinkedin(url) {
    const m = /linkedin\.com\/in\/([^/?#]+)/i.exec(String(url || ''));
    return m ? m[1].toLowerCase() : '';
  }

  function contatoJaExistente(contaId, lead) {
    const lista = Store.contatosDaConta(contaId);
    if (!lista.length) return null;

    const perfil = perfilLinkedin(lead.linkedin);
    if (perfil) {
      const porPerfil = lista.filter(function (c) { return perfilLinkedin(c.linkedin) === perfil; })[0];
      if (porPerfil) return porPerfil;
    }
    const email = String(lead.email || '').trim().toLowerCase();
    if (email) {
      const porEmail = lista.filter(function (c) {
        return String(c.email || '').trim().toLowerCase() === email;
      })[0];
      if (porEmail) return porEmail;
    }
    const nome = achatarNome(lead.nome);
    if (!nome) return null;
    return lista.filter(function (c) {
      const dele = achatarNome(c.nome);
      if (!dele) return false;
      return dele === nome || dele.indexOf(nome + ' ') === 0 || nome.indexOf(dele + ' ') === 0;
    })[0] || null;
  }

  /* O domínio identifica a empresa melhor que o nome: "Envu" e "Envu Brasil"
     são a mesma, "Alpha Engenharia" e "Alpha Alimentos" não são. O nome fica
     como reserva, porque muito registro vem sem site.

     E a reserva casa por PALAVRA INTEIRA. Enquanto era prefixo solto, "Vale"
     casava com "Valentina Alimentos": duas empresas viravam uma conta só, com
     o contato de uma entrando no buying group da outra. Erro caro e silencioso
     — ninguém confere um buying group que já está preenchido.

     Palavra única e curta não casa por nome nenhum. "Bio" dentro de "Bio
     Solvit" é a mesma empresa; "Bio" dentro de "Bio Ritmo" não é, e não há
     no nome o que decida. Sem domínio para desempatar, conta nova é o erro
     barato: duas contas se fundem depois, um buying group errado não se
     desfaz. */
  function dominioDe(x) {
    return String(x || '').replace(/^https?:\/\//, '').replace(/^www\./, '')
      .replace(/\/.*$/, '').trim().toLowerCase();
  }

  /* Palavras que não distinguem empresa nenhuma. "Envu" e "Envu Brasil Ltda"
     são a mesma; "Alfa" e "Alfa Seguros" podem não ser, porque "Seguros" diz
     o que a empresa faz. A lista é curta de propósito: só entra o que é
     invólucro jurídico ou geográfico, nunca o que descreve o negócio. */
  const SUFIXOS_DE_EMPRESA = {
    ltda: 1, sa: 1, s: 1, a: 1, me: 1, epp: 1, eireli: 1, mei: 1, cia: 1,
    brasil: 1, brazil: 1, br: 1, do: 1, da: 1, de: 1, e: 1,
    holding: 1, participacoes: 1, group: 1, grupo: 1, inc: 1, llc: 1, ltd: 1, corp: 1
  };

  function soSufixos(palavras) {
    return palavras.length > 0 && palavras.every(function (p) { return SUFIXOS_DE_EMPRESA[p]; });
  }

  function mesmoNomeDeEmpresa(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    const curto = a.length <= b.length ? a : b;
    const longo = curto === a ? b : a;
    /* O espaço no fim do prefixo é o que impede "Vale" de casar com
       "Valentina Alimentos": sem ele, todo nome que começa igual casaria. */
    if (longo.indexOf(curto + ' ') !== 0) return false;
    if (curto.indexOf(' ') !== -1) return true;

    /* Nome curto de uma palavra só. Antes isto era recusado sempre, e "Envu"
       nunca encontrava "Envu Brasil Ltda" — duplicata garantida em toda
       empresa cujo LinkedIn traz a razão social e o site traz a marca. Agora
       vale, desde que o que sobra do nome longo não diga nada sobre o
       negócio: só invólucro. */
    return soSufixos(longo.slice(curto.length + 1).split(' ').filter(Boolean));
  }

  /* Qual conta este lead reconhece, e POR QUÊ.

     O motivo importa tanto quanto a conta: é ele que aparece na tela de
     revisão, ao lado da caixa que o vendedor pode desmarcar. Fundir empresa
     em silêncio é o tipo de acerto que ninguém agradece e o tipo de erro que
     ninguém descobre — uma holding com várias marcas no mesmo site viraria
     uma conta só, e o vendedor só perceberia meses depois. */
  function contaCandidata(lead) {
    const contas = Store.dados().contas;
    const cnpj=global.IADEmpresaCadastro?.validarCnpj(lead.empresaCnpj)||'';
    if(cnpj){
      const exatas=contas.filter(function(c){
        return global.IADEmpresaCadastro?.validarCnpj(c.cnpj)===cnpj;
      });
      if(exatas.length===1)return {conta:exatas[0],porque:'CNPJ exato'};
      if(exatas.length>1)return null; // duplicidade jurídica requer revisão humana
    }

    const dominio = dominioDe(lead.empresaDominio || lead.empresaSite);
    if (dominio) {
      const porSite = contas.filter(function (c) { return dominioDe(c.site) === dominio; })[0];
      if (porSite) {
        const outro=global.IADEmpresaCadastro?.validarCnpj(porSite.cnpj)||'';
        if(!cnpj||!outro||cnpj===outro)
          return { conta: porSite, porque: 'mesmo site: ' + dominio };
      }
    }

    /* Lead sem empresa: a conta nasce com o nome da pessoa. Sem isto, a
       segunda interação da mesma pessoa criava uma segunda conta com o mesmo
       nome, e nada no sistema dizia que eram a mesma. */
    if (!lead.empresa) {
      const perfil = perfilLinkedin(lead.linkedin);
      if (!perfil) return null;
      const dono = Store.dados().contatos.filter(function (c) {
        return perfilLinkedin(c.linkedin) === perfil;
      })[0];
      const conta = dono ? Store.conta(dono.contaId) : null;
      return conta ? { conta: conta, porque: 'esta mesma pessoa já está nesta conta' } : null;
    }

    const alvo = achatarNome(lead.empresa);
    if (!alvo) return null;
    const porNome = contas.filter(function (c) {
      const outro=global.IADEmpresaCadastro?.validarCnpj(c.cnpj)||'';
      return (!cnpj||!outro||cnpj===outro)&&mesmoNomeDeEmpresa(alvo, achatarNome(c.nome));
    });
    /* Duas contas com nome compatível é ambiguidade, não achado. Escolher a
       primeira seria escolher pela ordem de cadastro, que não quer dizer
       nada. Melhor nascer uma conta a mais do que fundir com a errada:
       juntar depois é um clique, separar é reescrever histórico. */
    if (porNome.length === 1) return { conta: porNome[0], porque: 'mesmo nome' };
    if (porNome.length > 1) return null;

    /* Por último a IA, e só por último. Domínio e nome são verificáveis: ou
       batem ou não batem, e amanhã dão a mesma resposta. O modelo é o que
       resolve o que sobra — nomes que nem o site nem a grafia aproximam. */
    if (lead.contaSugeridaIA) {
      const daIA = Store.conta(lead.contaSugeridaIA);
      const cnpjIA=global.IADEmpresaCadastro?.validarCnpj(daIA?.cnpj)||'';
      /* Sugestão por nome nunca pode fundir CNPJs explicitamente distintos. */
      if (daIA&&(!cnpj||!cnpjIA||cnpj===cnpjIA))
        return { conta: daIA, porque: lead.porqueContaIA || 'reconhecida pelo assistente' };
    }
    return null;
  }

  /* A caixa da tela de revisão manda em TODOS os casamentos, não só no da IA.

     Antes ela só governava a sugestão do modelo: quem desmarcasse "entra na
     empresa que já existe" via o lead ser fundido assim mesmo, se o site ou o
     nome batessem. A tela prometia uma escolha que o import não cumpria. */
  // Reaproveitar descrição só de conta inequívoca, visível e da empresa ativa.
  // Não muda o cadastro, o casamento de contas nem a leitura das conversas.
  function conhecimentoContaLH(lead,candidato,tenant){
    const c=candidato?.conta;
    if(!c||c.tenantId!==tenant||!Store.visivel(c,true))return null;
    const cnpj=global.IADEmpresaCadastro?.validarCnpj(lead.empresaCnpj)||'';
    const cadastrado=global.IADEmpresaCadastro?.validarCnpj(c.cnpj)||'';
    if(cnpj&&cadastrado&&cnpj!==cadastrado)return null;
    const contas=Store.dados().contas.filter(a=>a.tenantId===tenant&&Store.visivel(a,true));
    const dominio=dominioDe(lead.empresaDominio||lead.empresaSite),dominioCadastrado=dominioDe(c.site);
    if(dominio&&dominioCadastrado&&dominio!==dominioCadastrado&&!(cnpj&&cnpj===cadastrado))return null;
    const nome=achatarNome(lead.empresa);
    const identidade=candidato.porque==='CNPJ exato'&&cnpj&&cnpj===cadastrado||
      dominio&&dominioDe(c.site)===dominio&&contas.filter(a=>dominioDe(a.site)===dominio).length===1||
      candidato.porque==='mesmo nome'&&nome&&achatarNome(c.nome)===nome&&contas.filter(a=>achatarNome(a.nome)===nome).length===1;
    if(!identidade)return null;
    const atual=String(lead.empresaDescricao||'').trim(),existente=String(c.descricao||'').trim();
    return {segmento:c.segmento||'',descricao:!atual&&existente.length>=120?existente:''};
  }

  function contaJaExistente(lead) {
    if (lead.usarContaSugerida === false) return null;
    const achado = contaCandidata(lead);
    return achado ? achado.conta : null;
  }

  /* Roda antes da tela de revisão e escreve no lead qual conta ele vai
     encontrar. Assim a tela mostra a decisão real — a mesma que o import vai
     tomar — em vez de mostrar só o palpite da IA. */
  function marcarContasCandidatas(lista) {
    lista.forEach(function (l) {
      /* A sugestão do modelo fica guardada à parte: contaCandidata a consulta
         por último, e sobrescrever o campo antes disso apagaria a entrada
         dela na própria conta. */
      if (l.contaSugerida && !l.contaSugeridaIA) {
        l.contaSugeridaIA = l.contaSugerida;
        l.porqueContaIA = l.porqueConta || '';
      }
      const achado = contaCandidata(l);
      l.contaSugerida = achado ? achado.conta.id : '';
      l.porqueConta = achado ? achado.porque : '';
    });
  }

  /* Uma oportunidade por empresa e campanha, enquanto ela estiver aberta.
     Campanha diferente é abordagem diferente, com outra promessa e outro
     ciclo: vira negócio novo. Negócio já fechado também não recebe interação
     nova — o desfecho congelou a foto da decisão, e mexer nele reescreveria
     um resultado já apurado. */
  /* A negociação aberta que este lead ENCOSTARIA, se a regra da campanha não
     estivesse no caminho.

     Roda antes da tela de revisão e marca o lead. Só interessa quando a
     empresa JÁ existe — se ela vai nascer agora, não há com o que colidir — e
     só quando a regra da campanha devolveria "nenhuma", que é exatamente o
     caso em que o cartão paralelo nasceria. */
  function marcarNegociacaoParalela(lead) {
    lead.negociacaoParalela = '';
    const conta = contaJaExistente(lead);
    if (!conta) return;
    if (oportunidadeJaExistente(conta.id, lead)) return;   /* já encosta sozinho */

    const abertas = Store.dados().oportunidades.filter(function (o) {
      return o.contaId === conta.id && !o.desfecho;
    });
    if (!abertas.length) return;

    /* A mais madura primeiro: entre duas, a que tem evidência é a de verdade,
       e é nela que o lead novo deve encostar. */
    abertas.sort(function (a, b) { return E.iad(b) - E.iad(a); });
    lead.negociacaoParalela = abertas[0].id;
  }

  function oportunidadeJaExistente(contaId, lead) {
    /* A escolha da tela de revisão manda em qualquer regra automática: quem
       marcou "é a mesma negociação" olhou para as duas e decidiu. */
    if (lead && lead.usarNegociacaoAberta) {
      const escolhida = Store.oportunidade(lead.usarNegociacaoAberta);
      if (escolhida && !escolhida.desfecho && escolhida.contaId === contaId) return escolhida;
    }

    const abertas = Store.dados().oportunidades.filter(function (o) {
      return o.contaId === contaId && !o.desfecho && o.origem === 'Linked Helper';
    });

    /* Nenhuma negociação de LH nesta conta não quer dizer nenhuma negociação.

       O vendedor cadastrou a empresa à mão, trabalhou nela, e semanas depois
       o prospect responde a uma campanha. O app abria uma SEGUNDA negociação
       da mesma conta, e as duas seguiam vivas em paralelo: a evidência do
       LinkedIn de um lado, o trabalho de verdade do outro, e o índice
       partido ao meio.

       Uma só aberta é a mesma negociação, sem dúvida possível. Duas ou mais é
       ambiguidade: qual delas essa resposta continua? Aí nasce uma nova, que
       o vendedor funde à mão se quiser — errar para o lado de criar é
       reversível, errar para o lado de anexar reescreve o histórico da
       negociação errada. */
    if (!abertas.length) {
      const daConta = Store.dados().oportunidades.filter(function (o) {
        return o.contaId === contaId && !o.desfecho;
      });
      return daConta.length === 1 ? daConta[0] : null;
    }

    /* Boa parte dos registros do Linked Helper chega sem campanha: depende da
       ação e das opções de exportação. Tratar "sem campanha" como uma campanha
       diferente abria um negócio paralelo na mesma empresa toda vez que isso
       acontecia — dois cartões da mesma conta, um deles rotulado com nada.
       Registro sem campanha pertence ao negócio de LH que já está aberto. */
    const campanha = achatarNome(lead.campanha);
    if (!campanha) return abertas[0];

    return abertas.filter(function (o) {
      return achatarNome(o.campanha) === campanha;
    })[0] ||
      /* Campanha nova numa empresa cujo negócio de LH ainda não tinha campanha
         nenhuma: é o mesmo negócio, que agora ganhou nome. */
      abertas.filter(function (o) { return !achatarNome(o.campanha); })[0] || null;
  }

  /* O Linked Helper reenvia a conversa inteira a cada interação, não só a
     mensagem nova. Regravar tudo encheria o histórico de repetição e faria a
     mesma frase do cliente virar evidência três vezes — IAD subindo porque a
     ponte falou duas vezes, que é o oposto do método. */
  function mensagensNovas(op, conversa, contatoId) {
    const estruturadas=(op.eventos||[]).filter(function(e){return e.contatoId===contatoId&&Array.isArray(e.lhMensagens);}).flatMap(function(e){return e.lhMensagens;});
    const chave=function(m){return JSON.stringify([String(m.de||'').toLowerCase(),m.quando||'',m.texto||'']);};
    const anteriores=new Set(estruturadas.map(chave));
    if(estruturadas.length)return conversa.filter(function(m){return !anteriores.has(chave(m));});
    const jaEscrito = (op.eventos || []).filter(function (e) {
      return e.tipo === 'sistema' && /Conversa no LinkedIn/.test(e.titulo || '');
    }).map(function (e) { return e.detalhe || ''; }).join('\n');
    if (!jaEscrito) return conversa;
    return conversa.filter(function(m){const linha=(m.quando?U.data(m.quando)+' · ':'')+(m.de||'')+': '+m.texto;return !jaEscrito.split('\n').includes(linha);});
  }

  /* Um lead vira três registros quando é gente nova, e vira uma atualização
     quando não é. Sem janela e sem digitação: o que não veio do LinkedIn fica
     em branco para o vendedor completar depois — melhor um campo vazio do que
     um palpite virando fato no painel. */
  /* RI-47: somente chaves explicitamente corporativas do LH/LinkLeads.
     Telefone e localização da PESSOA não viram dados da EMPRESA. */
  function corporativosDoLead(lead) {
    const E=global.IADEmpresaCadastro;
    const uf=String(lead.empresaUF||'').trim().toUpperCase();
    return {
      cnpj:E?.validarCnpj(lead.empresaCnpj)||'',
      cep:E?.validarCep(lead.empresaCep)||'',
      logradouro:String(lead.empresaLogradouro||'').trim().slice(0,200),
      numero:String(lead.empresaNumero||'').trim().slice(0,40),
      complemento:String(lead.empresaComplemento||'').trim().slice(0,140),
      bairro:String(lead.empresaBairro||'').trim().slice(0,140),
      uf:/^[A-Z]{2}$/.test(uf)?uf:'',
      codigoIbge:String(lead.empresaCodigoIbge||'').replace(/\D/g,'').slice(0,7),
      telefone:E?.telefoneBrasil(lead.empresaTelefone)||''
    };
  }
  function fontesCorporativas(fonte,campos,anteriores) {
    const out=Object.assign({},anteriores||{});
    for(const key of Object.keys(campos)){
      if(!campos[key]||out[key])continue;
      out[key]={provedor:fonte,consultadoEm:new Date().toISOString(),
        status:'declarado_nao_verificado'};
    }
    return out;
  }

  function importarUmLead(lead, segmento, marcado) {
    const H=global.IADLHBriefing;
    const novoFluxo=!!H&&lead.origem!=='linkleads';
    let policy=novoFluxo?H.classify(lead,marcado!==false):null;
    if(segmento)lead.segmentoSugerido=segmento;
    /* Extrair apenas candidatos presentes nas falas do cliente; não atribuir números de terceiros automaticamente. */
    if(novoFluxo){const dados=dadosNoTexto((lead.conversa||[]).filter(function(m){return m.cliente===true;}).map(function(m){return m.texto;}).join('\n'));lead.canaisCitados=dados;}
    /* Sem empresa, a conta ainda precisa de um nome — e o que ela NÃO pode é
       ter cara de empresa. "Contato Fabio Alves" parecia razão social num
       relatório por empresa; isto aqui diz o que é: uma pessoa cuja empresa
       ninguém informou ainda. */
    const nome = lead.empresa || ((lead.nome || 'Pessoa do LinkedIn') + ' (empresa não informada)');
    if (segmento) Store.criarNoCatalogo('segmentos', { nome: segmento });

    /* ---------- a empresa ---------- */
    const corporativos=corporativosDoLead(lead);
    const fonteCorp=lead.origem==='linkleads'?'LinkLeads':'Linked Helper';
    let conta = lead._lhRefs?Store.conta(lead._lhRefs.conta):contaJaExistente(lead);
    const ehContaNova = !conta;
    if (!conta) {
      conta = Store.criarConta(Object.assign({
        nome: nome, segmento: segmento || '',
        site: lead.empresaSite || '', cidade: lead.empresaCidade || '',
        /* O texto do LinkedIn serve para contexto, não para atribuir CNPJ. */
        descricao: lead.empresaDescricao || ''
      },corporativos,{
        fontesCadastro:fontesCorporativas(fonteCorp,corporativos)
      }));
    } else {
      /* Só o que está vazio. O vendedor que corrigiu o nome da empresa ou
         escolheu outro segmento não pode ver a próxima leitura desfazer
         isso — a ponte não sabe mais que ele. */
      if (segmento && !conta.segmento) conta.segmento = segmento;
      if (!conta.site && lead.empresaSite) conta.site = lead.empresaSite;
      if (!conta.cidade && lead.empresaCidade) conta.cidade = lead.empresaCidade;
      if (!conta.descricao && lead.empresaDescricao) conta.descricao = lead.empresaDescricao;
      const antesCorp={};
      Object.keys(corporativos).forEach(function(k){antesCorp[k]=conta[k];});
      if(completarEmBranco(conta,corporativos)){
        const novos={};
        Object.keys(corporativos).forEach(function(k){
          if(!antesCorp[k]&&conta[k])novos[k]=conta[k];
        });
        conta.fontesCadastro=fontesCorporativas(fonteCorp,novos,conta.fontesCadastro);
      }
    }

    /* ---------- o contato ---------- */
    let contato = lead._lhRefs?Store.contato(lead._lhRefs.contato):contatoJaExistente(conta.id, lead);
    const ehContatoNovo = !contato;
    if (!contato) {
      contato = Store.criarContato({
        contaId: conta.id, nome: lead.nome || 'Contato do LinkedIn', cargo: lead.cargo || '',
        /* O papel sai do cargo, e é ele que a cobertura do grupo comprador conta.
           Deixar todo mundo em "Usuário" fazia toda conta importada nascer com
           0% dos papéis críticos — alarme que não distingue nada. */
        papel: lead.papelSugerido || 'Usuário',
        linkedin: lead.linkedin || '', email: lead.email || '', telefone: lead.telefone || '',
        sentimento: lead.resposta ? 'neutro' : 'nao_acessado', canalPreferido: 'LinkedIn'
      });
    } else {
      completarEmBranco(contato, {
        cargo: lead.cargo, linkedin: lead.linkedin, email: lead.email, telefone: lead.telefone
      });
      /* "Usuário" e "não acessado" são o padrão de fábrica, não uma escolha:
         podem ser substituídos. Papel que o vendedor mudou à mão, não. */
      if (lead.papelSugerido && contato.papel === 'Usuário') contato.papel = lead.papelSugerido;
      if (lead.resposta && contato.sentimento === 'nao_acessado') contato.sentimento = 'neutro';
      Store.salvar();
    }

    /* ---------- a oportunidade ---------- */
    let op = oportunidadeJaExistente(conta.id, lead);
    if(novoFluxo){
      const prev=Store.dados().oportunidades.filter(function(o){return o.contaId===conta.id;}).flatMap(function(o){return (o.eventos||[]).filter(function(e){return e.contatoId===contato.id&&Array.isArray(e.lhMensagens);}).flatMap(function(e){return e.lhMensagens;});});
      if(H.classify(Object.assign({},lead,{conversa:H.mergeMessages(prev,lead.conversa||[])}),true).blocked)lead.bloqueioLH=true;
      policy=H.classify(lead,marcado!==false);
      lead._policyLH=policy;
    }
    const ehNegocioNovo = !op;
    if (!op) {
      /* Quem já respondeu passou da prospecção: dizer que está em Prospecção
         seria etapa mais atrasada que a realidade, e o IAD compara as duas. */
      op = Store.criarOportunidade({
        contaId: conta.id,
        titulo: (lead.empresa ? lead.empresa : (lead.nome || 'LinkedIn')) + ' — origem ' + rotuloDaOrigem(lead, true),
        etapa: lead.resposta && (!policy||!policy.nurture) ? 'Conexão' : 'Prospecção',
        /* Com várias SDRs mandando prospect, saber de quem veio e de qual
           campanha é o que permite ler o resultado depois, por pessoa e por
           campanha. Fica em campo próprio, não perdido dentro das notas. */
        origem: rotuloDaOrigem(lead),
        fonteId: fonteDaOrigem(lead),
        campanha: lead.campanha || '',
        sdr: lead.operador || '',
        sdrEmail: lead.operadorEmail || '',
        notas: notasDoLead(lead)
      });
    } else {
      /* O negócio que nasceu de um registro sem campanha passa a ter a
         campanha do primeiro registro que trouxer uma: sem isso o painel por
         campanha nunca enxergaria esse pipeline. */
      completarEmBranco(op, { campanha: lead.campanha, sdr: lead.operador, sdrEmail: lead.operadorEmail });
    }

    if (op && lead.resposta && op.etapa === 'Prospecção' && !ehNegocioNovo && (!policy||!policy.nurture)) {
      /* Da primeira vez ninguém tinha respondido. Agora respondeu: a etapa
         estava atrás da realidade, e é exatamente essa diferença que o
         método chama de negócio escondido. */
      Store.atualizarOportunidade(op.id, { etapa: 'Conexão' });
    }

    /* A oportunidade nasce com os contatos da conta já vinculados. Empurrar o
       recém-criado de novo punha a mesma pessoa duas vezes no buying group.
       No caso do colega que respondeu depois, é aqui que ele entra. */
    if(!policy||!policy.nurture||ehNegocioNovo) Store.vincularStakeholder(op, contato.id);
    Store.salvar();

    const falasNovas = policy&&(policy.nurture||['P4','P5','P6','P7'].includes(policy.priority)) ? registrarTranscricaoDoLead(op,lead,contato.id) : registrarConversaDoLead(op, contato, lead);
    let dossieNovo=false;
    if(policy){
      /* Nunca retirar uma negociação ativa do pipeline por um contato desmarcado. */
      if(policy.nurture && (ehNegocioNovo||op.nutricao)){
        if(!op.nutricao)Store.colocarEmNutricao(op.id,{motivo:policy.reason,motivoTexto:'LH — '+policy.priority+' — '+contato.nome,revisarEm:policy.blocked?'':Store.daquiADias(policy.days)});
      } else if(!policy.nurture&&op.nutricao){Store.retomarNutricao(op.id,'Importação LH confirmada para Pipeline');}
      const anteriores=(op.eventos||[]).filter(function(e){return e.contatoId===contato.id&&Array.isArray(e.lhMensagens);}).flatMap(function(e){return e.lhMensagens;});
      const leadCompleto=Object.assign({},lead,{conversa:H.mergeMessages(anteriores,lead.conversa||[])});
      const dossie=H.briefing(leadCompleto,contato,op,policy)+(lead.canaisCitados&&((lead.canaisCitados.emails||[]).length||(lead.canaisCitados.telefones||[]).length)?'\n\nCanais citados na conversa (titularidade a confirmar): '+[...(lead.canaisCitados.emails||[]),...(lead.canaisCitados.telefones||[])].join(', '):'');
      const notas=H.appendNotes(op.notas,dossie);
      if(notas!==op.notas){dossieNovo=true;Store.atualizarOportunidade(op.id,{notas:notas});}
      lead._dossie=dossie;
    }
    if (lead.insight && (!policy||!policy.nurture) && (!op.insight || !op.insight.texto)) {
      Store.definirInsight(op.id, { texto: lead.insight, estado: 'formulado' });
    }
    const tarefa = policy&&policy.nurture ? tarefaNutricaoLH(op,contato,lead,policy,ehNegocioNovo||ehContatoNovo||falasNovas.length||dossieNovo) : tarefaDoLead(op, contato, lead,
      ehNegocioNovo || ehContatoNovo || falasNovas.length || dossieNovo, ehNegocioNovo);

    /* Só o que nasceu nesta leitura. A tarefa reaproveitada também fica de
       fora: ela já está na lista de alguém, e mudá-la de dono a tiraria de lá
       sem avisar. */
    atribuirAoOperador(lead, [
      ehContaNova ? conta : null,
      ehContatoNovo ? contato : null,
      ehNegocioNovo ? op : null,
      (tarefa && tarefa._criadaAgora) ? tarefa : null
    ]);
    return { op: op, contaId:conta.id,contatoId:contato.id,tarefaId:tarefa&&tarefa.id,novo: ehNegocioNovo, contatoNovo: ehContatoNovo, falas: falasNovas.length, nutricao: !!(policy&&policy.nurture) };
  }

  /* Empresa que veio do LH é empresa com quem ninguém falou ainda. A importação
     criava conta, contato e negócio e parava aí: o cartão nascia na Conexão sem
     nada marcado para acontecer, e o que não tem data não acontece — vira a
     coluna cheia de negócio parado que o método chama de zumbi.

     Então toda importação também abre a tarefa de fazer o contato, vencendo no
     próprio dia da importação, com a conversa do LinkedIn escrita dentro dela.
     Escrita dentro: quem for ligar não devia ter que abrir o negócio e caçar o
     histórico para descobrir o que a SDR prometeu antes de discar.

     Quando a leitura é a segunda de um negócio que já existe, a regra muda de
     forma e não de intenção. Abrir uma tarefa idêntica a cada interação daria
     a mesma pilha de tarefa repetida que a lista de hoje tem — e a lista de
     tarefas repetida é lista que ninguém abre. Então: se a tarefa de contato
     ainda está aberta, ela é reescrita com a conversa nova, porque quem for
     ligar precisa da última fala e não da primeira. Se ela já foi feita e o
     cliente voltou a falar, aí sim nasce uma nova — resposta do cliente sem
     data marcada para responder é o começo do negócio zumbi. */
  function tarefaNutricaoLH(op,contato,lead,policy,novidade){
    const abertas=Store.dados().tarefas.filter(function(t){return t.oportunidadeId===op.id&&t.contatoId===contato.id&&t.status==='aberta'&&/LH/.test(t.titulo||'');});
    if(policy.blocked){abertas.forEach(function(t){Store.atualizarTarefa(t.id,{titulo:'LH — NÃO CONTATAR (revisão interna)',descricao:lead._dossie});});return null;}
    const existente=abertas.find(function(t){return /Nutrição LH/.test(t.titulo||'');})||abertas.find(function(t){return /Empresa Importada do LH|Nova interação no LH/.test(t.titulo||'');});
    if(existente){if(novidade||!/Nutrição LH/.test(existente.titulo||''))Store.atualizarTarefa(existente.id,{titulo:'Nutrição LH — '+policy.priority+' — '+contato.nome,descricao:lead._dossie,vencimento:Store.daquiADias(policy.days)});return existente;}
    if(!novidade)return null;
    Store.criarNoCatalogo('tiposTarefa',{nome:'Apresentação'});
    const nova=Store.criarTarefa({titulo:'Nutrição LH — '+policy.priority+' — '+contato.nome,tipo:'Apresentação',oportunidadeId:op.id,contatoId:contato.id,vencimento:Store.daquiADias(policy.days),origem:'planejada',descricao:lead._dossie,donoId:op.donoId||((Store.contexto().usuario||{}).id||null)});
    nova._criadaAgora=true;return nova;
  }

  function tarefaDoLead(op, contato, lead, temNovidade, ehNegocioNovo) {
    Store.criarNoCatalogo('tiposTarefa', { nome: 'Apresentação' });

    const abertas = Store.dados().tarefas.filter(function (t) {
      return t.oportunidadeId === op.id && t.status === 'aberta' &&
        /LH/.test(t.titulo || '') && !/NÃO CONTATAR/.test(t.titulo||'') && (lead.origem==='linkleads'||!contato||t.contatoId===contato.id);
    });
    const aberta=abertas.find(function(t){return !/Nutrição LH/.test(t.titulo||'');})||abertas[0];

    if (aberta) {
      aberta._criadaAgora = false;
      if(lead._policyLH&&/Nutrição LH/.test(aberta.titulo||'')){aberta.titulo='['+lead._policyLH.priority+'] Nova interação no LH - Responder';aberta.vencimento=Store.daquiADias(lead._policyLH.days);temNovidade=true;}
      if(lead._policyLH&&temNovidade){aberta.titulo='['+lead._policyLH.priority+'] '+String(aberta.titulo||'Nova interação no LH - Responder').replace(/^\[P[1-7]\]\s*/,'');const alvo=Store.daquiADias(lead._policyLH.days);if(!aberta.vencimento||aberta.vencimento>alvo)aberta.vencimento=alvo;}
      if (!temNovidade) return aberta;
      aberta.descricao = descricaoDaTarefaDoLead(op, contato, lead);
      /* O contato da tarefa passa a ser quem falou por último: é com ele que
         a conversa está de pé. */
      aberta.contatoId = contato ? contato.id : aberta.contatoId;
      Store.salvar();
      return aberta;
    }

    if (!temNovidade) return null;

    const nova = Store.criarTarefa({
      titulo: (lead.origem!=='linkleads'&&global.IADLHBriefing ? '['+global.IADLHBriefing.classify(lead,true).priority+'] ' : '')+(ehNegocioNovo
        ? 'Empresa Importada do LH - Fazer Contato'
        : 'Nova interação no LH - Responder'),
      tipo: 'Apresentação',
      oportunidadeId: op.id,
      contatoId: contato ? contato.id : null,
      vencimento: lead._policyLH ? Store.daquiADias(lead._policyLH.days) : Store.hoje(),
      origem: 'planejada',
      descricao: descricaoDaTarefaDoLead(op, contato, lead)
    });
    /* Marca de trabalho, não campo do registro: diz a quem chamou que esta
       tarefa nasceu agora e por isso pode receber o dono da SDR.

       O underscore não é estilo, é contrato: `paraBanco` descarta tudo que
       começa com ele. Sem isso este campo subia junto e o banco recusava a
       tabela inteira — "Could not find the 'criada_agora' column" —, parando a
       sincronização da carteira por causa de uma marca temporária. */
    nova._criadaAgora = true;
    return nova;
  }

  /* As importações que aconteceram antes de a tarefa existir. Aqui o lead já
     não está mais na mão — mas nada do que a tarefa precisa se perdeu: campanha
     e SDR estão em campo próprio do negócio, e a conversa ficou escrita no
     evento de sistema que a importação gravou no histórico. Então a descrição
     se remonta do que está guardado, em vez de nascer vazia. */
  function criarTarefaAtrasadaDoLH(op) {
    const contato = (op.stakeholders || []).map(function (s) {
      return Store.contato(typeof s === 'string' ? s : s.contatoId);
    }).filter(Boolean)[0] || null;

    const evento = (op.eventos || []).filter(function (e) {
      return e.tipo === 'sistema' && /Conversa no LinkedIn/.test(e.titulo || '');
    })[0];

    Store.criarNoCatalogo('tiposTarefa', { nome: 'Apresentação' });
    return Store.criarTarefa({
      titulo: 'Empresa Importada do LH - Fazer Contato',
      tipo: 'Apresentação',
      oportunidadeId: op.id,
      contatoId: contato ? contato.id : null,
      vencimento: Store.hoje(),
      origem: 'planejada',
      donoId: op.donoId || null,
      descricao: [
        'Empresa importada do Linked Helper.',
        [op.campanha ? 'Campanha: ' + op.campanha : 'Campanha: (não informada)',
         op.sdr ? 'SDR: ' + op.sdr + (op.sdrEmail ? ' (' + op.sdrEmail + ')' : '') : 'SDR: (não informada)',
         'Contato: ' + (contato ? contato.nome + (contato.cargo ? ' — ' + contato.cargo : '') : '(sem contato vinculado)')
        ].join('\n'),
        evento && evento.detalhe
          ? 'Conversa no LinkedIn:\n' + evento.detalhe
          : 'Conversa no LinkedIn:\n(não ficou registrada nesta importação.)'
      ].join('\n\n')
    });
  }

  /* A conversa inteira, em ordem e com quem falou o quê. Fica a conversa toda e
     não só o último par porque "Sim, pode mandar" não se explica sozinho — o
     que foi prometido está na pergunta, e é isso que a pessoa precisa honrar na
     ligação. */
  function descricaoDaTarefaDoLead(op, contato, lead) {
    const quem = [
      op.campanha ? 'Campanha: ' + op.campanha : 'Campanha: (não informada)',
      op.sdr ? 'SDR: ' + op.sdr + (op.sdrEmail ? ' (' + op.sdrEmail + ')' : '') : 'SDR: (não informada)',
      'Contato: ' + ((contato && contato.nome) || lead.nome || '(sem nome)') +
        (contato && contato.cargo ? ' — ' + contato.cargo : ''),
      lead.linkedin ? 'LinkedIn: ' + lead.linkedin : ''
    ].filter(Boolean).join('\n');

    const conversa = falasDoLead(lead);
    let troca;
    if (!conversa.length) {
      troca = 'Conversa no LinkedIn:\n(nenhuma mensagem veio do Linked Helper — a empresa entrou pela ' +
        'campanha, sem troca registrada.)';
    } else {
      troca = 'Conversa no LinkedIn:\n' + conversa.map(function (m) {
        const autor = m.nosso ? (op.sdr || lead.operador || 'SDR')
                              : (m.de || (contato && contato.nome) || lead.nome || 'Prospect');
        return autor + (m.quando ? ' (' + U.data(m.quando) + ')' : '') + ':\n' + m.texto;
      }).join('\n\n');
    }

    return lead._dossie || ['Empresa importada do Linked Helper em ' + U.data(Store.hoje()) + '.', quem, troca].join('\n\n');
  }

  /* O que não cabe em campo próprio, mas quem abre a conta amanhã precisa ler. */
  function notasDoLead(lead) {
    const rede = [
      (lead.grau === 'DISTANCE_1' || lead.grau === '1') ? '1º grau' : '',
      lead.mutuos ? lead.mutuos + (Number(lead.mutuos) === 1 ? ' conexão em comum' : ' conexões em comum') : '',
      lead.conectadoEm ? 'conectados desde ' + lead.conectadoEm : ''
    ].filter(Boolean).join(' · ');

    return ['ORIGEM ' + rotuloDaOrigem(lead, true).toUpperCase() + (lead.campanha ? ' · campanha: ' + lead.campanha : '') +
      (lead.operador ? ' · prospecção de ' + lead.operador : ''),
      lead.linkedin, lead.headline, rede,
      lead.oQueFazLa ? 'Faz lá: ' + lead.oQueFazLa : '',
      /* O que o LinkLeads já sabia: papel no grupo comprador (e se o vendedor
         confirmou), a leitura da resposta pela IA e o comitê mapeado lá. É
         contexto para quem abre o negócio — não é evidência. */
      lead.papelLinkLeads ? 'Papel no LinkLeads: ' + lead.papelLinkLeads + (lead.papelConfirmado ? ' (confirmado pelo vendedor)' : ' (sugestão)') : '',
      lead.rotuloLinkLeads ? 'Leitura da resposta (IA do LinkLeads): ' + lead.rotuloLinkLeads + (lead.resumoLinkLeads ? ' — ' + lead.resumoLinkLeads : '') : '',
      lead.comiteLinkLeads ? 'Comitê no LinkLeads: ' + lead.comiteLinkLeads : ''
    ].filter(Boolean).join('\n');
  }

  /* A conversa inteira entra no histórico — a pergunta da SDR e a resposta
     dele —, porque a resposta sozinha não se explica: "Sim, pode enviar o
     material" só quer dizer alguma coisa ao lado do que foi perguntado.

     Só as falas DELE viram evidência, e a dimensão sai das palavras que ele
     usou. Carimbar toda resposta de LinkedIn como evidência de "Problema" era
     dizer que o cliente admitiu um problema quando ele apenas respondeu: nota
     inventada é pior que campo vazio. Sem pista, a evidência entra sem
     dimensão — conta como sinal de vida do comprador, não como avanço. */
  function falasDoLead(lead) {
    if (lead.conversa && lead.conversa.length) return lead.conversa;
    if (lead.resposta) return [{ de: lead.nome, texto: lead.resposta, quando: lead.respostaEm, nosso: false }];
    return [];
  }

  function registrarTranscricaoDoLead(op, lead, contatoId) {
    const conversa = mensagensNovas(op, falasDoLead(lead), contatoId);
    if (!conversa.length) return conversa;

    const jaTinhaConversa = (op.eventos || []).some(function (e) {
      return e.tipo === 'sistema' && /Conversa no LinkedIn/.test(e.titulo || '');
    });

    const transcricao = conversa.map(function (m) {
      return (m.quando ? U.data(m.quando) + ' · ' : '') +
        (m.nosso===true ? (lead.operador || 'SDR') : (m.de || 'Autor não identificado')) + ': ' + m.texto;
    }).join('\n');

    /* RI-08: a IA so pode registrar hipoteses citando literalmente o que
       um prospect escreveu. A fala da SDR nunca e sinal de compra. */
    const sinaisDaIA = (Array.isArray(lead.sinaisDaIA) ? lead.sinaisDaIA : [])
      .filter(function (s) {
        return s && typeof s.type === 'string' && typeof s.evidence === 'string' &&
          conversa.some(function (m) {
            return m && m.nosso === false &&
              String(m.texto || '').toLowerCase().includes(s.evidence.toLowerCase());
          });
      }).slice(0,3).map(function (s) {
        return {type: s.type.slice(0,48), evidence: s.evidence.slice(0,220)};
      });
    op.eventos.unshift({
      id: Store.uid('evt'), tipo: 'sistema', contatoId: contatoId||null,
      lhMensagens: conversa,
      sinaisDeIntencao: sinaisDaIA,
      data: String(conversa[conversa.length - 1].quando || Store.hoje()).slice(0,10),
      titulo: (jaTinhaConversa ? 'Continuação da conversa no LinkedIn com ' : 'Conversa no LinkedIn com ') +
        (lead.operador || 'a SDR') +
        ' (' + conversa.length + (conversa.length === 1 ? ' mensagem' : ' mensagens') + ')',
      detalhe: transcricao
    });
    Store.salvar();
    return conversa;
  }

  function registrarConversaDoLead(op, contato, lead) {
    const conversa = registrarTranscricaoDoLead(op, lead, contato.id);
    if (!conversa.length) return conversa;

    const dele = conversa.filter(function (m) { return m.cliente===true || (m.cliente===undefined&&m.nosso===false); });
    const ultima = dele[dele.length - 1];
    if (!ultima) return conversa;
    if(lead.origem!=='linkleads'&&!/^\d{4}-\d{2}-\d{2}/.test(String(ultima.quando||lead.respostaEm||'')))return conversa;

    Store.registrarEvento(op.id, {
      tipo: 'decision', titulo: ultima.texto.slice(0, 160),
      dimensao: (lead.origem==='linkleads'||!global.IADLHBriefing||global.IADLHBriefing.classify(lead,true).signals.length) ? (E.sugerirDimensao(ultima.texto) || '') : '',
      forca: 'relato', contatoId: contato.id, canal: 'LinkedIn',
      data: String(ultima.quando || lead.respostaEm || Store.hoje()).slice(0,10)
    });
    return conversa;
  }

  /* O lead pertence a quem prospectou, não a quem clicou em importar. Só
     funciona quando o operador do Linked Helper também é usuário do IAD —
     senão o registro fica com quem importou, que é o comportamento normal.

     E vale só para registro que acabou de nascer — quem chama passa só esses.
     Reescrever o dono a cada interação devolvia à SDR um negócio que o vendedor
     já tinha assumido: o cliente responde de novo no LinkedIn e o cartão sai da
     carteira de quem está trabalhando nele.

     O teste de "já tem dono" não serve aqui: a criação carimba o dono como
     sendo quem está logado. Todo registro nasce com dono, então a pergunta
     certa não é se ele tem um, é se ele é desta leitura. */
  function atribuirAoOperador(lead, registros) {
    if (!lead.operadorEmail) return;
    const dono = A.porLogin(lead.operadorEmail);
    if (!dono) return;
    registros.forEach(function (r) { if (r) r.donoId = dono.id; });
    Store.salvar();
  }

  /* A IA devolve o nome de quem falou; a base trabalha com id. Casa pelo
     primeiro nome, que é como as pessoas aparecem numa transcrição. */
  function contatoPeloNome(contaId, nome) {
    if (!nome || !contaId) return null;
    const primeiro = String(nome).trim().toLowerCase().split(/\s+/)[0];
    if (primeiro.length < 3) return null;
    const achado = Store.contatosDaConta(contaId).filter(function (c) {
      return String(c.nome || '').toLowerCase().indexOf(primeiro) !== -1;
    })[0];
    return achado ? achado.id : null;
  }

  /* O material do rascunho de insight: o que o cliente já disse sobre o
     problema e o impacto. Sem isso o assistente escreveria genérico. */
  function baseDoInsight(op) {
    const conta = Store.conta(op.contaId);
    const partes = [];
    if (conta) {
      partes.push('Empresa: ' + conta.nome + (conta.segmento ? ' (' + conta.segmento + ')' : '') +
        (conta.porte ? ', porte: ' + conta.porte : '') + '.');
    }
    ['problema', 'impacto', 'prioridade'].forEach(function (dim) {
      E.evidenciasDaDimensao(op, dim).slice(-3).forEach(function (ev) {
        partes.push('O cliente: ' + ev.titulo);
      });
    });
    return partes.join('\n');
  }

  /* O método na hora de fazer a tarefa, e não numa tela que ninguém abre.

     A pergunta da decisão, o que conta como evidência dela e o que fazer no
     canal escolhido — os três mudam junto com os dois selects logo acima.
     Escrever a teoria só no Playbook é escrever para quem já sabe: quem
     precisa dela está aqui, criando a tarefa, decidindo o que vai falar. */
  function ligarPainelDeMetodo(dlg) {
    const caixa = dlg.querySelector('[data-metodo]');
    const alvo = dlg.querySelector('[name="decisaoAlvo"]');
    const canal = dlg.querySelector('[name="tipo"]');
    if (!caixa || !alvo) return;

    /* Os canais do playbook são quatro; os tipos de tarefa são nove e o
       usuário cria os dele. O de-para leva cada tipo ao conselho mais
       próximo, e o que não tem correspondência cai no de e-mail, que é o
       mais genérico dos quatro. */
    const PARA_CANAL = {
      'WhatsApp': 'whatsapp', 'Telefonema': 'whatsapp', 'Reunião': 'whatsapp', 'Visita': 'whatsapp',
      'E-mail': 'email', 'Proposta': 'email', 'Apresentação': 'email',
      'LinkedIn': 'linkedin', 'Preparação': 'linkedin', 'Cobrar retorno': 'whatsapp'
    };

    const pintar = function () {
      const d = P.DIMENSOES.filter(function (x) { return x.id === alvo.value; })[0];
      if (!d) { caixa.innerHTML = ''; return; }
      const tipo = canal ? canal.value : '';
      const chave = PARA_CANAL[tipo] || 'email';
      const nomeCanal = (P.CANAIS.filter(function (c) { return c.id === chave; })[0] || {}).nome || '';
      caixa.innerHTML = '<div class="metodo-tarefa">' +
        '<span class="rotulo">Como esta tarefa faz ' + U.esc(d.nome) + ' andar</span>' +
        '<p class="pergunta">' + U.esc(d.pergunta) + '</p>' +
        (tipo ? '<p class="conselho"><strong>' + U.esc(tipo) + '</strong> — ' +
          U.esc(d.canais[chave]) + ' <em>(cadência de ' + U.esc(nomeCanal) + ')</em></p>' : '') +
        '<p class="conta"><strong>Conta como evidência:</strong> ' +
        U.esc(d.evidencias.slice(0, 3).join(' · ')) + '</p>' +
        '<p class="tiny muted">Para o degrau 3 a evidência precisa ser confirmada; para o 4, documentada. ' +
        'O que nós fizemos — apresentar, propor, cobrar — não conta.</p>' +
        '</div>';
    };

    alvo.addEventListener('change', pintar);
    if (canal) canal.addEventListener('change', pintar);
    pintar();
  }

  /* O fecho de uma tarefa, venha ele do formulário de criar ou do de concluir.

     Tudo aqui é aditivo, e é essa a diferença: antes o vendedor tinha de
     escolher UM modo de contar — ata, ou perguntas, ou evidência — e quem
     tinha a ata E queria responder as perguntas não podia. Agora ele preenche
     o que tem, e o que estiver preenchido conta.

     O texto que vai para a IA é o que ele digitou MAIS o conteúdo dos
     documentos que anexou: a caixa de documentos escreve o texto de cada
     arquivo dentro do campo de relato, anunciado pelo nome do arquivo, e é
     esse conjunto que o assistente lê. São os documentos que trazem a
     informação — proposta, dossiê, planilha de consumo —, e ler só o que foi
     digitado seria jogar fora justamente a parte mais rica. */
  /* ---------- de quem é a tarefa: empresa e negociação ----------

     Toda tarefa pertence a uma negociação, e toda negociação pertence a uma
     empresa. A mesma empresa tem várias negociações abertas ao mesmo tempo —
     é o caso normal, não a exceção —, então uma lista única com todas as
     negociações da carteira faz o vendedor procurar agulha e escolher a
     errada. Empresa primeiro; a negociação sai da empresa escolhida.

     Quando a tarefa nasce de dentro de um negócio (cockpit, lacuna, plano),
     nada disso aparece: os dois já estão decididos e repetir a pergunta é
     ruído. Nesse caso o destino vira uma linha de contexto, para quem abriu o
     formulário conferir onde vai gravar. */
  const NOVO_NEGOCIO = '__novo__';

  function camposDeDestino(op, o) {
    if (op) {
      const conta = Store.conta(op.contaId);
      return [{ tipo: 'secao', rotulo: 'Onde vai gravar',
        ajuda: (conta ? conta.nome : 'sem empresa') + ' · ' + op.titulo }]
        .concat(camposDoContatoDaTarefa(op.contaId, o));
    }

    const contas = Store.dados().contas.slice().sort(function (a, b) {
      return String(a.nome).localeCompare(String(b.nome));
    });
    const padraoConta = o.contaId || '';

    return [
      { tipo: 'secao', rotulo: 'A que negócio esta tarefa pertence',
        ajuda: 'Uma empresa pode ter várias negociações abertas. A tarefa entra em uma delas — é por ela que o avanço da decisão é contado.' },
      { id: 'contaId', rotulo: 'Empresa', tipo: 'select', padrao: padraoConta,
        lupa: 'Ver os dados desta empresa', opcoes: opcoesDeEmpresa(contas) },
      { id: 'oportunidadeId', rotulo: 'Negociação', tipo: 'select', padrao: o.oportunidadeId || '',
        opcoes: opcoesDeNegocio(padraoConta) },
      /* Só aparece quando a escolha é "nova". Sem este campo a negociação
         nascia com o nome da empresa, e o pipeline de quem tem três negócios
         na Marilan ficava com "Marilan" no meio de "Reúso da ETE" e "Água de
         processo" — o nome que menos ajuda a distinguir. */
      { id: 'negocioNovo', rotulo: 'Nome da nova negociação',
        placeholder: 'Reúso da ETE, Água de processo, Torre de resfriamento…' }
    ].concat(camposDoContatoDaTarefa(padraoConta, o));
  }

  /* ---------- O corpo da tarefa, um só para todas as telas ----------
     Uma tarefa é a mesma coisa por qualquer porta. Manter duas listas de
     campos escritas à mão foi o que fez "Editar tarefa" perder os anexos e a
     situação enquanto "Nova tarefa" os tinha — a pessoa via duas telas de um
     objeto só e não sabia qual valia. Agora quem muda um campo muda em todas
     as portas, porque só existe uma lista.

     A ordem também é regra: o anexo vem logo abaixo da descrição, porque o
     documento é o que descreve a tarefa melhor do que qualquer texto. */
  function camposDaTarefa(t, o) {
    const dados = t || {};
    const extra = o || {};
    return [
      { id: 'titulo', rotulo: 'Assunto da tarefa', padrao: dados.titulo || extra.titulo || '' },
      { id: 'descricao', rotulo: 'Descrição (opcional)', tipo: 'textarea',
        padrao: dados.descricao || '',
        placeholder: 'O que precisa ser dito, levado ou perguntado. Fica com a tarefa.' },
      /* O anexo nunca some, nem quando a tarefa ainda não aconteceu: é o
         material que carrega a informação — proposta, ata, planilha, dossiê —
         e escondê-lo atrás de uma escolha era escondê-lo de quem precisa
         dele. Se a tarefa for concluída, a IA lê o conteúdo junto com o que
         foi digitado; em qualquer caso os arquivos ficam anexados ao negócio. */
      { id: 'arquivo', tipo: 'file',
        rotulo: 'Anexar documentos (Word, PDF, Excel, PowerPoint, texto ou um ZIP com vários) — pode escolher vários' },
      /* O que JÁ está anexado. Um `<input type="file">` sempre abre vazio — é
         assim que ele funciona — e sem nada ao lado dizendo o contrário, quem
         volta à tarefa lê “Nenhum arquivo escolhido” como “meu arquivo sumiu”.
         Foi exatamente o que aconteceu. */
      { tipo: 'slot', slot: 'anexos-da-tarefa' },
      /* Quem prospecta escreve os nomes das pessoas na descrição — é onde eles
         nascem, antes de existir contato nenhum. O botão lê o que está escrito
         e cadastra quem faltar na empresa da tarefa. */
      { tipo: 'slot', slot: 'achar-pessoas' },
      { id: 'tipo', rotulo: 'Como (canal)', tipo: 'select', largura: 'metade',
        padrao: dados.tipo || extra.tipo || '', opcoes: Store.nomesDoCatalogo('tiposTarefa') },
      /* Situação é campo, não recado. Estava como aviso na tela de editar, e
         quem abria as duas telas via a mesma tarefa com duas caras. Marcar
         "Já foi feita" leva sempre à mesma tela de contar o que aconteceu —
         não existe segunda forma de concluir. */
      { id: 'situacao', rotulo: 'Situação', tipo: 'select', largura: 'metade',
        padrao: extra.situacao || (dados.status && dados.status !== 'aberta' ? 'feita' : 'afazer'),
        opcoes: [{ valor: 'afazer', rotulo: 'A fazer' }, { valor: 'feita', rotulo: 'Já foi feita' }] },
      { id: 'decisaoAlvo', rotulo: 'Decisão que pretende provocar', tipo: 'select',
        padrao: t ? (dados.decisaoAlvo || '') : (extra.decisaoAlvo || ''),
        opcoes: [{ valor: '', rotulo: '— nenhuma —' }]
          .concat(P.DIMENSOES.map(function (d) { return { valor: d.id, rotulo: d.nome }; })) },
      { tipo: 'slot', slot: 'metodo' },
      { id: 'vencimento', rotulo: 'Para quando', tipo: 'date', largura: 'metade',
        padrao: dados.vencimento || Store.hoje() },
      { id: 'hora', rotulo: 'Hora (opcional)', tipo: 'time', largura: 'metade',
        padrao: dados.hora || '' },
      /* Tarefa nova nasce com quem está criando; tarefa que já existe mantém
         quem está lá, inclusive ninguém. Herdar o usuário atual numa edição
         daria dono a uma tarefa que ninguém assumiu, só por alguém ter
         aberto a tela. */
      { id: 'donoId', rotulo: 'Responsável', tipo: 'select',
        padrao: t ? (dados.donoId || '') : ((A.atual() || {}).id || ''),
        opcoes: [{ valor: '', rotulo: '— sem responsável —' }]
          .concat(A.usuarios().map(function (u) { return { valor: u.id, rotulo: u.nome }; })) }
    ];
  }

  /* Com quem é a tarefa. Faltava, e a falta era grave: sem a pessoa, a
     evidência que sai da conclusão nasce órfã, e é o contato que carrega o
     papel na compra — que é o que alimenta a cobertura do grupo comprador. A
     tarefa dizia em que negócio mexeu e não dizia com quem se falou.

     Fica logo abaixo do destino porque a pergunta é a mesma: onde isto
     acontece, e com quem. E traz a porta de cadastrar, porque a pessoa nova
     costuma aparecer justamente na tarefa em que ela apareceu. */
  /* ---------- o que a nota rápida sabe sobre a carteira ----------

     "Ligar para o Carlos da Heineken" tem três coisas dentro: um canal, uma
     pessoa e uma empresa. O app já conhece as três — estão no cadastro — e
     encontrá-las é comparação de texto, não inteligência. Nenhuma chamada,
     nenhum token, nada para dar errado quando o servidor da IA cai.

     A regra que vale mais do que o acerto: na dúvida, não escolher. Preencher
     o negocio errado é pior do que deixar em branco, porque o errado passa
     despercebido e o branco não. Por isso tudo aqui exige UM único candidato;
     dois viram nada. */
  function semAcentoNota(t) {
    return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  /* Palavras que aparecem no nome de metade das empresas do Brasil. Deixar
     "industria" valer como pista faria "visitar a indústria" casar com a
     primeira razão social da lista. */
  const RUIDO_DE_RAZAO_SOCIAL = {
    ltda: 1, 'sa': 1, 'eireli': 1, 'me': 1, 'epp': 1, 'industria': 1, 'industrias': 1,
    comercio: 1, 'com': 1, 'ind': 1, 'servicos': 1, 'servico': 1, 'grupo': 1, 'group': 1,
    'brasil': 1, 'brazil': 1, 'do': 1, 'da': 1, 'de': 1, 'dos': 1, 'das': 1, 'e': 1,
    'agro': 1, 'agropecuaria': 1, 'alimentos': 1, 'holding': 1, 'participacoes': 1,
    'distribuidora': 1, 'tecnologia': 1, 'sistemas': 1, 'solucoes': 1
  };

  function pistasDoNome(nome) {
    return semAcentoNota(nome).replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/)
      .filter(function (t) { return t.length >= 4 && !RUIDO_DE_RAZAO_SOCIAL[t]; });
  }

  function citaNoTexto(limpo, nome) {
    const inteiro = semAcentoNota(nome).replace(/[^a-z0-9 ]+/g, ' ').trim();
    if (inteiro.length >= 4 && limpo.indexOf(inteiro) !== -1) return true;
    return pistasDoNome(nome).some(function (t) {
      return new RegExp('(^|[^a-z0-9])' + t + '([^a-z0-9]|$)').test(limpo);
    });
  }

  /* Verbo → canal. A ordem é a regra: "mandar e-mail marcando a reunião" é
     um e-mail, e quem testa "reuniao" primeiro erra isso. */
  const CANAIS_DA_NOTA = [
    /* "e mail" com espaco, e nao "e-mail": o texto chega aqui com toda
       pontuacao virada em espaco, e foi assim que "mandar e-mail" deixou o
       canal em branco no primeiro teste. */
    [/(^|[^a-z])(e ?-? ?mails?|emails?)([^a-z]|$)/, 'E-mail'],
    [/(^|[^a-z])(whats|whatsapp|zap)([^a-z]|$)/, 'WhatsApp'],
    [/(^|[^a-z])(linkedin|inmail)([^a-z]|$)/, 'LinkedIn'],
    [/(^|[^a-z])(ligar|ligue|ligacao|telefonar|telefone|liga)([^a-z]|$)/, 'Telefonema'],
    [/(^|[^a-z])(visitar|visita)([^a-z]|$)/, 'Visita'],
    [/(^|[^a-z])(reuniao|call|agendar|marcar)([^a-z]|$)/, 'Reunião'],
    [/(^|[^a-z])(proposta|orcamento)([^a-z]|$)/, 'Proposta'],
    [/(^|[^a-z])(cobrar|retorno)([^a-z]|$)/, 'Cobrar retorno']
  ];

  function canalDaNota(limpo) {
    const existentes = Store.nomesDoCatalogo('tiposTarefa');
    for (let i = 0; i < CANAIS_DA_NOTA.length; i++) {
      if (!CANAIS_DA_NOTA[i][0].test(limpo)) continue;
      const alvo = CANAIS_DA_NOTA[i][1];
      /* Só vale o que existe no catálogo desta empresa: devolver "Telefonema"
         onde o select não tem essa opção deixa o campo em branco e a pessoa
         achando que o app esqueceu. */
      const achado = existentes.filter(function (n) {
        return semAcentoNota(n) === semAcentoNota(alvo);
      })[0];
      if (achado) return achado;
    }
    return '';
  }

  function palpiteDaNota(texto) {
    const limpo = ' ' + semAcentoNota(texto).replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
    const est = Store.dados();
    const abertas = (est.oportunidades || []).filter(function (o) { return !o.desfecho; });

    const contas = (est.contas || []).filter(function (c) { return citaNoTexto(limpo, c.nome); });
    const contatos = (est.contatos || []).filter(function (c) { return citaNoTexto(limpo, c.nome); });

    /* A pessoa manda mais do que a empresa: quem escreve "Carlos da Heineken"
       quer falar com o Carlos. Quando os dois batem e discordam, o contato
       ganha — e só se a empresa dele for uma das citadas, ou nenhuma for. */
    let contato = contatos.length === 1 ? contatos[0] : null;
    if (contato && contas.length && !contas.some(function (c) { return c.id === contato.contaId; })) {
      contato = null;
    }

    let contaId = contato ? contato.contaId : (contas.length === 1 ? contas[0].id : '');
    const daConta = contaId ? abertas.filter(function (o) { return o.contaId === contaId; }) : [];

    return {
      oportunidadeId: daConta.length === 1 ? daConta[0].id : '',
      contaId: contaId || '',
      contatoId: contato ? contato.id : '',
      tipo: canalDaNota(limpo),
      /* Para a tela dizer por que não preencheu, em vez de só não preencher. */
      ambiguo: (daConta.length > 1) || (contas.length > 1 && !contato)
    };
  }

  /* Mover para nutrição em lote, com um formulário só para as duas portas: a
     tela de Nutrição e a seleção do Pipeline. Duas cópias dos mesmos campos
     divergiriam no dia em que alguém mexesse numa delas, e aí o mesmo botão
     pediria coisas diferentes em lugares diferentes. */
  function pedirNutricaoEmLote(escolhidas, aoTerminar) {
    if (!escolhidas || !escolhidas.length) return;

    U.formulario('Mover ' + escolhidas.length + ' para nutrição', [
      { tipo: 'aviso', rotulo: 'Os negócios continuam ABERTOS e saem da previsão. Voltam sozinhos ' +
        'quando o cliente produzir qualquer evidência nova — é esse o sinal que a nutrição espera. ' +
        'Nada aqui encerra ninguém.' },
      { id: 'motivo', rotulo: 'O que precisa acontecer para estas contas ficarem prontas', tipo: 'select',
        opcoes: P.MOTIVOS_NUTRICAO.map(function (m) { return { valor: m.id, rotulo: m.rotulo }; }) },
      { id: 'prazo', rotulo: 'Quando voltar a olhar', tipo: 'select',
        opcoes: P.PRAZOS_NUTRICAO.map(function (x) { return { valor: String(x.dias), rotulo: x.rotulo }; }) },
      { id: 'motivoTexto', rotulo: 'Detalhe (opcional, vale para todos)', tipo: 'textarea', voz: true,
        placeholder: 'Ex.: leads da campanha do Vale do Paraíba que ainda não responderam nada.' }
    ], { prazo: '90' }, function (d) {
      const m = P.MOTIVOS_NUTRICAO.filter(function (x) { return x.id === d.motivo; })[0];
      const revisarEm = Store.daquiADias(Number(d.prazo) || 90);
      escolhidas.forEach(function (op) {
        Store.colocarEmNutricao(op.id, {
          motivo: m ? m.rotulo : '',
          motivoTexto: d.motivoTexto || '',
          revisarEm: revisarEm
        });
      });
      if (aoTerminar) aoTerminar();
      render();
      alert(escolhidas.length + ' negócio(s) em nutrição.\n\nVoltam a aparecer para revisão em ' +
        U.data(revisarEm) + ' — ou antes, se o cliente se mexer.');
    });
  }

  function camposDoContatoDaTarefa(contaId, o) {
    return [
      { id: 'contatoId', rotulo: 'Com quem (contato)', tipo: 'select',
        lupa: 'Ver os dados desta pessoa',
        padrao: (o && o.contatoId) || '', opcoes: opcoesDeContato(contaId) },
      { id: 'contatoNome', rotulo: 'Nome do novo contato' },
      { id: 'contatoCargo', rotulo: 'Cargo', largura: 'metade' },
      { id: 'contatoPapel', rotulo: 'Papel na compra', tipo: 'select', largura: 'metade', opcoes: P.PAPEIS },
      { id: 'contatoEmail', rotulo: 'E-mail', largura: 'metade' },
      { id: 'contatoTelefone', rotulo: 'Telefone / WhatsApp', largura: 'metade' }
    ];
  }

  /* ---------- A lupa: ver quem é a pessoa e o que é a empresa ----------
     A dúvida "é esta Maria mesmo?" nasce no formulário e só se respondia
     saindo dele. Agora responde ali, numa caixa de leitura por cima. Os três
     canais viram link porque o objetivo é sair daqui para a conversa em um
     toque, e no celular é onde isso mais pesa. */
  function paraWhatsapp(tel) {
    const so = String(tel || '').replace(/\D/g, '');
    if (!so) return '';
    /* Número do Brasil vem sem o país; wa.me exige o país. */
    return (so.length === 10 || so.length === 11) ? '55' + so : so;
  }

  function enderecoDoPerfil(url) {
    const texto = String(url || '').trim();
    if (!texto) return '';
    if (/^https?:\/\//i.test(texto)) return texto;
    if (/^(www\.)?linkedin\.com\//i.test(texto)) return 'https://' + texto.replace(/^www\./i, '');
    const perfil = perfilLinkedin(texto);
    return perfil ? 'https://www.linkedin.com/in/' + perfil : '';
  }

  function linhaDaFicha(rotulo, texto, endereco) {
    if (!texto) return '';
    const visivel = U.esc(texto);
    const corpo = endereco
      ? '<a href="' + U.esc(endereco) + '" target="_blank" rel="noopener">' + visivel + '</a>'
      : visivel;
    return '<div class="linha-ficha"><span class="rotulo">' + rotulo + '</span><span>' + corpo + '</span></div>';
  }

  function corpoDaFicha(linhas, vazio) {
    const cheias = linhas.filter(Boolean);
    return cheias.length ? cheias.join('')
      : '<p class="nota-form">' + U.esc(vazio) + '</p>';
  }

  function fichaDoContato(c) {
    const conta = c.contaId ? Store.conta(c.contaId) : null;
    const chefe = c.reportaA ? Store.contato(c.reportaA) : null;
    const perfil = (P.PERFIS || []).filter(function (x) { return x.id === c.perfil; })[0];
    const posicoes = { nao_acessado: 'Não acessado', neutro: 'Neutro',
      favoravel: 'Favorável', resistente: 'Resistente' };
    const forcas = { 1: '1 — opina', 2: '2 — influencia', 3: '3 — decide' };
    const zap = paraWhatsapp(c.telefone);

    return corpoDaFicha([
      linhaDaFicha('Empresa', conta ? conta.nome : ''),
      linhaDaFicha('Cargo', c.cargo),
      linhaDaFicha('Papel na compra', c.papel),
      linhaDaFicha('LinkedIn', perfilLinkedin(c.linkedin) ? '/in/' + perfilLinkedin(c.linkedin) : c.linkedin,
        enderecoDoPerfil(c.linkedin)),
      linhaDaFicha('WhatsApp', c.telefone, zap ? 'https://wa.me/' + zap : ''),
      linhaDaFicha('Telefone comercial', c.telefoneComercial,
        c.telefoneComercial ? 'tel:' + String(c.telefoneComercial).replace(/[^\d+]/g, '') : ''),
      linhaDaFicha('E-mail profissional', c.email, c.email ? 'mailto:' + c.email : ''),
      linhaDaFicha('E-mail pessoal', c.emailPessoal,
        c.emailPessoal ? 'mailto:' + c.emailPessoal : ''),
      linhaDaFicha('Posição', posicoes[c.sentimento] || ''),
      linhaDaFicha('Influência', forcas[String(c.influencia)] || ''),
      linhaDaFicha('Perfil (Challenger)', perfil && perfil.id !== 'nao_classificado' ? perfil.rotulo : ''),
      linhaDaFicha('Reporta a', chefe ? chefe.nome : '')
    ], 'Esta pessoa está cadastrada só com o nome. Use Editar para completar a ficha.');
  }

  function fichaDaConta(a) {
    const local = [a.cidade, a.uf].filter(Boolean).join(' / ');
    const site = a.site ? (/^https?:\/\//i.test(a.site) ? a.site : 'https://' + a.site) : '';
    const zap = paraWhatsapp(a.telefone);
    const pessoas = Store.contatosDaConta(a.id);
    const negocios = Store.dados().oportunidades.filter(function (o) {
      return o.contaId === a.id && !o.desfecho;
    });

    return corpoDaFicha([
      linhaDaFicha('Razão social', a.razaoSocial),
      linhaDaFicha('CNPJ', a.cnpj),
      linhaDaFicha('Segmento', a.segmento),
      linhaDaFicha('Porte', a.porte),
      linhaDaFicha('Relação', a.relacaoAtual),
      linhaDaFicha('Onde fica', [local, a.pais].filter(Boolean).join(' · ')),
      linhaDaFicha('Site', a.site, site),
      linhaDaFicha('LinkedIn', a.linkedin, enderecoDoPerfil(a.linkedin)),
      linhaDaFicha('Telefone', a.telefone, zap ? 'https://wa.me/' + zap : ''),
      linhaDaFicha('Contatos', pessoas.length
        ? pessoas.map(function (c) { return c.nome + (c.cargo ? ' (' + c.cargo + ')' : ''); }).join(', ') : ''),
      linhaDaFicha('Negociações abertas', negocios.length
        ? negocios.map(function (o) { return o.titulo; }).join(', ') : ''),
      linhaDaFicha('Descrição', a.descricao),
      linhaDaFicha('Necessidades', a.necessidades)
    ], 'Esta empresa está cadastrada só com o nome. Use Editar para completar a ficha.');
  }

  /* Liga toda lupa do formulário. Lê o select na hora do clique — e não na
     hora de montar — porque a escolha muda enquanto a caixa está aberta. */
  function ligarLupas(dlg) {
    dlg.querySelectorAll('[data-lupa]').forEach(function (botao) {
      botao.addEventListener('click', function () {
        const campo = dlg.querySelector('[name="' + botao.dataset.lupa + '"]');
        const valor = campo ? campo.value : '';
        if (!valor || valor === NOVO_CONTATO || valor === NOVA_CONTA) {
          U.ficha('Nada para mostrar',
            '<p class="nota-form">Escolha primeiro quem é, na lista ao lado. ' +
            'Quem ainda vai ser cadastrado não tem ficha.</p>');
          return;
        }
        const contato = Store.contato(valor);
        if (contato) { U.ficha(contato.nome, fichaDoContato(contato)); return; }
        const conta = Store.conta(valor);
        if (conta) { U.ficha(conta.nome, fichaDaConta(conta)); return; }
        U.ficha('Nada para mostrar', '<p class="nota-form">Este cadastro não foi encontrado.</p>');
      });
    });
  }

  /* O contato escolhido, ou o que acabou de ser digitado. Vincular ao grupo
     comprador é de propósito: quem participa de uma tarefa participa da
     compra, e deixar isso solto era o jeito de o grupo comprador ficar com
     0% de cobertura enquanto o vendedor conversava com meia empresa. */
  function contatoDaTarefa(op, d) {
    if (d.contatoId && d.contatoId !== NOVO_CONTATO) {
      const existente = Store.contato(d.contatoId);
      if (existente) { Store.vincularStakeholder(op, existente.id); Store.salvar(); }
      return existente || null;
    }
    if (d.contatoId !== NOVO_CONTATO || !d.contatoNome) return null;
    const novo = Store.criarContato({
      contaId: op.contaId, nome: d.contatoNome, cargo: d.contatoCargo || '',
      papel: d.contatoPapel || 'Usuário', email: d.contatoEmail || '',
      telefone: d.contatoTelefone || '', sentimento: 'neutro',
      perfil: 'nao_classificado', influencia: 2
    });
    Store.vincularStakeholder(op, novo.id);
    Store.salvar();
    return novo;
  }

  /* Duas ligações: quando não há negócio fixo, a lista de pessoas segue a
     empresa escolhida (senão a tarefa nasce com o contato de outra conta);
     e em qualquer caso os campos do contato novo só aparecem quando alguém
     escolhe cadastrar. */
  function ligarContatoDaTarefa(dlg, op) {
    ligarLupas(dlg);
    ligarAcharPessoas(dlg, op);
    const contato = dlg.querySelector('[name="contatoId"]');
    if (!contato) return;
    if (dlg.querySelector('[name="contaId"]')) { ligarContatoDaEmpresa(dlg); return; }
    const ajustar = function () {
      U.mostrarCampos(dlg, CAMPOS_CONTATO_NOVO, contato.value === NOVO_CONTATO);
    };
    contato.addEventListener('change', ajustar);
    ajustar();
  }

  /* Só as negociações abertas da empresa escolhida, mais a saída de abrir uma
     nova: a tarefa que inaugura um negócio é comum — o cliente ligou pedindo
     outra coisa — e obrigar a sair da tela para cadastrar antes é o tipo de
     desvio em que a tarefa não é registrada. */
  function opcoesDeNegocio(contaId) {
    /* Sem empresa escolhida não há negociação para listar — e oferecer
       "nova negociação nesta empresa" quando empresa nenhuma foi escolhida
       é convidar para o mesmo erro pela outra porta. */
    if (!contaId) return [{ valor: '', rotulo: '— escolha a empresa primeiro —' }];
    const abertas = Store.dados().oportunidades.filter(function (x) {
      return x.contaId === contaId && !x.desfecho;
    });
    return abertas.map(function (x) {
      return { valor: x.id, rotulo: x.titulo + ' · ' + U.moeda(x.valor) + ' · ' + x.etapa };
    }).concat([{ valor: NOVO_NEGOCIO, rotulo: '+ Nova negociação nesta empresa…' }]);
  }

  function ligarEmpresaENegocio(dlg) {
    const conta = dlg.querySelector('[name="contaId"]');
    const negocio = dlg.querySelector('[name="oportunidadeId"]');
    if (!conta || !negocio) return;

    const ajustarNome = function () {
      U.mostrarCampos(dlg, ['negocioNovo'], negocio.value === NOVO_NEGOCIO);
    };
    const pintar = function () {
      negocio.innerHTML = opcoesDeNegocio(conta.value).map(function (x) {
        return '<option value="' + U.esc(x.valor) + '">' + U.esc(x.rotulo) + '</option>';
      }).join('');
      ajustarNome();
    };
    conta.addEventListener('change', pintar);
    negocio.addEventListener('change', ajustarNome);
    pintar();
  }

  /* Devolve o negócio onde a tarefa vai entrar — criando-o quando o vendedor
     escolheu "nova negociação". Devolve null quando não dá para decidir, e aí
     quem chamou não grava nada: tarefa órfã não aparece em lugar nenhum. */
  function resolverNegocioDaTarefa(d) {
    if (d.oportunidadeId && d.oportunidadeId !== NOVO_NEGOCIO) {
      return Store.oportunidade(d.oportunidadeId);
    }
    const conta = Store.conta(d.contaId);
    if (!conta) {
      alert('Escolha a empresa da negociação. Se ela ainda não existe, cadastre em Cadastros → Empresas.');
      return null;
    }
    /* Nasce em Prospecção com o nome que o vendedor deu; sem nome, o da
       empresa, que ao menos não fica em branco. Valor e etapa se corrigem no
       cockpit em dois cliques e não valem uma pergunta aqui — quem está
       criando uma tarefa está com pressa. */
    return Store.criarOportunidade({
      contaId: conta.id, titulo: (d.negocioNovo || '').trim() || conta.nome, etapa: 'Prospecção'
    });
  }

  /* ---------- As conversas do WhatsApp ----------
     A regra, escrita aqui porque é aqui que ela pode ser quebrada por
     descuido: mensagem não é evidência. Nada nesta seção mexe em nota, chama a
     IA ou mexe no `evidenceAge`. A única coisa que transforma conversa em
     avanço é o vendedor clicar em "Registrar o que aconteceu" — e aí a
     conversa entra pela porta que já existe, a da tarefa concluída com relato.

     Ver nuvem/WHATSAPP.md, Fase 4. */

  function nomeDaConversa(c) {
    if (c.contato) return c.contato.nome;
    return c.nome || c.telefone || 'Desconhecido';
  }

  /* Buscar não pode segurar a tela. A lista desenha vazia, a resposta chega e
     a tela se repinta — o mesmo que Dados faz com os leads da ponte. */
  function pintarConversas(forcar) {
    if (!W || !W.disponivel()) return;
    const assinaturaAntes = assinaturaDaAtualizacaoDoCanal();
    return W.carregar(forcar).then(colher).then(function () {
      atualizarCanalSemReabrirCockpit('whatsapp', assinaturaAntes);
    });
  }

  /* A colheita anda junto da busca das conversas, e não num botão.

     Sinal que depende de alguém lembrar de clicar não é captura automática —
     é mais um campo para preencher, e a carteira que este app atende já tem
     campos demais. Aqui ela roda sempre que as mensagens chegam, é idempotente
     pelo par (fonte, externoId) e, quando cria algo, a sincronização de sempre
     leva para o servidor sem ninguém pedir. */
  function colher() {
    if (!W || !W.colherSinais) return;
    try { W.colherSinais(); }
    catch (e) { console.warn('Não consegui colher sinais do WhatsApp:', e); }
  }

  /* As aberturas de documento, do mesmo jeito: junto do que já acontece, sem
     botão. Falha em silêncio de propósito — ponte fora do ar não pode
     atrapalhar quem só quer ver a carteira, e o que não foi colhido hoje
     continua lá amanhã: a baixa só acontece depois de gravar. */
  /* O estado da última colheita fica à vista na aba de Sinais. Colheita que
     falha em silêncio é indistinguível de colheita que não achou nada, e as
     duas mandam a pessoa fazer coisas opostas. */
  let colheitaEmCurso = false;
  let colheita = { quando: '', erro: '', novos: 0 };

  function estadoDaColheita() { return colheita; }

  function colherAberturas(comAviso) {
    const Integ = global.IADIntegracoes;
    if (!Integ || !Integ.colherAberturas) return Promise.resolve(0);

    const motivo = Integ.porQueSemPonte();
    if (motivo) {
      colheita = { quando: '', novos: 0,
        erro: motivo === 'sem-empresa'
          ? 'Escolha uma empresa no alto da tela: cada uma tem o próprio balde na ponte.'
          : 'A ponte ainda não está configurada para esta empresa.' };
      if (comAviso) { render(); alert(colheita.erro); }
      return Promise.resolve(0);
    }

    if (colheitaEmCurso) return Promise.resolve(0);
    colheitaEmCurso = true;

    return Integ.colherAberturas().then(function (n) {
      colheitaEmCurso = false;
      colheita = { quando: new Date().toISOString(), erro: '', novos: n };
      if (n || comAviso) render();
      if (comAviso && !n) {
        alert('A ponte não tem nenhuma abertura nova.\n\n' +
          'Se alguém clicou no link agora há pouco, use "O que a ponte viu" para ver o que chegou lá — ' +
          'inclusive o que foi descartado por parecer robô.');
      }
      return n;
    }, function (e) {
      colheitaEmCurso = false;
      colheita = { quando: new Date().toISOString(), erro: (e && e.message) || 'falhou', novos: 0 };
      console.warn('Não consegui buscar as aberturas na ponte:', e);
      if (comAviso) { render(); alert('Não consegui falar com a ponte: ' + colheita.erro); }
      return 0;
    });
  }

  /* PERF-34B: o refresh manual nao deve reconstruir o cockpit inteiro. */
  App.recarregarConversas = function () {
    if (!W || !W.disponivel()) return;
    const assinaturaAntes = assinaturaDaAtualizacaoDoCanal();
    return W.carregar(true).then(colher).then(function () {
      atualizarCanalSemReabrirCockpit('whatsapp', assinaturaAntes);
    });
  };

  /* PERF-33: canais carregam de maneira assincrona. Uma nova mensagem
     nunca deve interromper desnecessariamente a interacao com um card.
     O fingerprint protege revisoes, escopos, papel e identidade. */
  function assinaturaDaAtualizacaoDoCanal() {
    const usuario = A.atual();
    if (!usuario || typeof Store.revisao !== 'function') return '';
    const filtros = typeof A.filtros === 'function' ? (A.filtros() || {}) : {};
    return JSON.stringify([usuario.id, usuario.papel, usuario.tenantId || '',
      filtros.tenant || '', filtros.usuario || '', Store.revisao()]);
  }

  function atualizarCanalSemReabrirCockpit(canal, assinaturaAntes) {
    const hash = location.hash || '';
    const abas = hash.indexOf('#/op/') === 0 ? document.querySelector('.abas-cockpit') : null;
    const corpo = abas ? document.querySelector('.corpo-aba') : null;
    const nuvem = global.IADNuvem;
    if (!assinaturaAntes || assinaturaAntes !== assinaturaDaAtualizacaoDoCanal() ||
        !abas || !corpo || !A.atual() ||
        (nuvem && nuvem.mandaNoAcesso() && !nuvem.sessao())) {
      render();
      return;
    }

    const id = hash.slice(5);
    /* A View confirma permissao/visibilidade de cada usuario antes do HTML. */
    const ativa = V.abaAtualDoCockpit();
    const painel = ativa === canal ? V.painelDaAbaCockpit(id) : null;
    const cabecalho = painel ? painel.abas : V.cabecalhoDoCockpit(id);
    if (cabecalho === null) { render(); return; }

    const atualizar = function () {
      abas.outerHTML = cabecalho;
      if (painel) corpo.innerHTML = painel.corpo;
    };
    const perf = global.IADPerformance;
    if (perf) perf.medir('perf33.cockpit.canal.atualizar', atualizar);
    else atualizar();
  }

  /* Os e-mails, do mesmo jeito: a tela desenha antes, a resposta chega e
     repinta. Falhar aqui não pode segurar o resto do app — e-mail é bom de
     ter, não é pré-requisito para ver a carteira. */
  function pintarEmails(forcar) {
    if (!Mail || !Mail.disponivel()) return;
    const assinaturaAntes = assinaturaDaAtualizacaoDoCanal();
    return Mail.carregar(forcar).then(function () {
      return Mail.carregarCaixas(forcar);
    }).then(function () {
      atualizarCanalSemReabrirCockpit('email', assinaturaAntes);
      /* A análise vem depois do render: a tela aparece na hora e o assistente
         trabalha no fundo. `analisandoAgora` evita o laço — pintarEmails é
         chamado de novo no fim da análise. */
      /* Hotfix P0: carregar emails nao autoriza analisar com IA.
         Analise permanece acionavel explicitamente pelo usuario. */
    }, function (e) {
      console.warn('Não consegui buscar os e-mails:', e);
    });
  }

  App.recarregarEmails = function () { pintarEmails(true); };

  /* ---------------- o transporte ----------------

     `pintarEmails` lê a TABELA. Quem fala com o servidor de e-mail de verdade
     é a Edge Function: ela entra por IMAP, baixa o que chegou e manda o que
     está na fila. Só ela tem a senha, e é por isso que o navegador não faz
     isso sozinho.

     Ela roda sozinha de tempo em tempo. Este botão existe porque esperar o
     próximo ciclo depois de clicar em "Enviar" é a diferença entre o app
     parecer que funciona e o app parecer que engoliu a mensagem — foi
     exatamente o que aconteceu com a colheita das aberturas, que só rodava no
     boot e fazia o clique do cliente parecer perdido. */
  let buscando = false;
  let transporte = { quando: '', recebidos: 0, enviados: 0, erro: '' };

  App.estadoDoTransporte = function () { return transporte; };

  function buscarNoServidorDeEmail(comAviso) {
    if (!Mail || !Mail.disponivel()) {
      if (comAviso) alert('Entre com a sua conta da nuvem antes.');
      return Promise.resolve(null);
    }
    if (buscando) return Promise.resolve(null);
    buscando = true;
    if (comAviso) render();

    return global.IADNuvem.chamarFuncao('email', {}).then(function (r) {
      buscando = false;
      const linhas = (r && r.caixas) || [];
      transporte = {
        quando: new Date().toISOString(),
        recebidos: linhas.reduce(function (t, l) { return t + (l.recebidos || 0); }, 0),
        enviados: linhas.reduce(function (t, l) { return t + (l.enviados || 0); }, 0),
        /* Caixa antiga não vem de uma vez: o servidor traz um lote por rodada
           e continua na seguinte. Sem este número, a pessoa veria "25
           recebidos" três vezes seguidas e concluiria que travou. */
        faltam: linhas.reduce(function (t, l) { return t + (l.faltam || 0); }, 0),
        /* Qual código está publicado no servidor. A Edge Function é colada à
           mão no painel e não sobe com o app: sem este carimbo, "você
           republicou?" só tem palpite por resposta. */
        versao: (r && r.versao) || '',
        /* De que pastas cada caixa leu, e qual pasta de enviados o servidor
           acabou de revelar. A descoberta é automática, e descoberta que
           ninguém vê é descoberta em que ninguém confia — ainda mais esta, que
           é a diferença entre a conversa ter os dois lados ou só um. */
        pastas: linhas.map(function (l) { return l.pastas || ''; }).filter(Boolean).join(' · '),
        achouEnviados: linhas.filter(function (l) { return l.achouEnviados; })
          .map(function (l) { return l.caixa + ': ' + l.achouEnviados; }).join(' · '),
        /* O erro da caixa é o da caixa, e aparece com o endereço junto: com
           duas caixas ligadas, "falhou" sem dizer qual manda a pessoa mexer na
           configuração certa por sorte. */
        erro: linhas.filter(function (l) { return l.erro || l.erroAoReceber; })
          .map(function (l) { return l.caixa + ': ' + (l.erroAoReceber || l.erro); }).join(' · ')
      };
      Mail.esquecer();
      return pintarEmails(true).then(function () {
        if (comAviso) {
          /* "enviadas" aqui é a fila de SAÍDA — respostas escritas dentro do IAD
             que acabaram de partir. Não tem nada a ver com a pasta de enviados
             que a leitura varre, e escrever "0 enviados" logo acima de "achei a
             sua pasta de ENVIADOS" fazia parecer que a pasta veio vazia. */
          alert(transporte.recebidos + ' e-mail(s) novo(s) guardado(s).' +
            '\n' + transporte.enviados + ' resposta(s) sua(s) saíram da fila de envio.' +
            (transporte.pastas ? '\n\nLi de: ' + transporte.pastas : '') +
            (transporte.achouEnviados
              ? '\n\nAchei a sua pasta de ENVIADOS — ' + transporte.achouEnviados +
                '.\nAgora as suas próprias respostas entram na conversa.'
              : '') +
            (transporte.erro ? '\n\n' + transporte.erro : ''));
          /* E repinta DEPOIS do aviso. O `alert` é síncrono e trava o navegador
             no mesmo ciclo em que a tela foi remontada: o usuário lia o aviso
             dizendo "achei a sua pasta de enviados" por cima de uma tela que
             ainda mostrava "sem os enviados" e o botão em "Buscando…". Dado
             certo, tela velha — que é indistinguível de defeito. */
          render();
        }
        return transporte;
      });
    }, function (e) {
      buscando = false;
      /* A explicação vai para a TELA, e não só para o alerta: a busca também
         roda sozinha ao abrir a aba, e aí não há alerta nenhum — antes disso,
         a linha dizia "não foi possível falar com o servidor" e parava por
         aí, sem dizer o que fazer. */
      transporte = { quando: new Date().toISOString(), recebidos: 0, enviados: 0,
        erro: (e && e.message) || 'falhou',
        explicacao: porQueASenhaFalhou(e) };
      console.warn('Não consegui falar com o servidor de e-mail:', e);
      if (comAviso) alert(porQueASenhaFalhou(e));
      render();
      return null;
    });
  }

  App.buscarEmails = function () { buscarNoServidorDeEmail(true); };
  App.buscandoEmails = function () { return buscando; };

  /* Por que a senha não entrou — e a diferença que mais importa aqui é se a
     resposta CHEGOU.

     Um erro sem `status` quer dizer que o navegador não conseguiu falar com a
     função: ela não foi publicada, tem outro nome, ou a publicação falhou. Um
     erro com `status` é o servidor respondendo, e aí o motivo é dele.

     A mensagem antiga não separava os dois: dizia "o mais comum é ser a senha
     da CONTA em vez da de APLICATIVO" mesmo quando a função não existia. Quem
     leu aquilo foi trocar de senha, com e sem espaços, atrás de um problema
     que não era dele — e o problema real, que era um passo de instalação que
     faltou, ficou invisível. */
  function porQueASenhaFalhou(e) {
    const msg = (e && e.message) || 'falhou';

    if (!e || !e.status) {
      return 'O IAD não conseguiu falar com a função "email" no servidor — ' +
        'a resposta não chegou.\n\n' +
        'ISSO NÃO É A SUA SENHA. Quase sempre é a Edge Function que não foi ' +
        'publicada, ou foi publicada com outro nome.\n\n' +
        'Confira no Supabase, em Edge Functions: tem de existir uma função ' +
        'chamada exatamente "email", com DOIS arquivos dentro — index.ts e ' +
        'mime.ts. Se o Deploy falhou dizendo que não achou o módulo, foi o ' +
        'mime.ts que faltou.';
    }
    if (e.status === 503) {
      return 'O servidor respondeu, mas está sem configuração: ' + msg + '\n\n' +
        'Falta criar o segredo EMAIL_CHAVE_MESTRA nas Edge Functions.';
    }
    if (e.status === 401 || e.status === 403) {
      return 'O servidor não reconheceu a sua sessão: ' + msg + '\n\n' +
        'Saia e entre de novo na sua conta da nuvem.';
    }
    if (/credential|authenticat|invalid|senha|password|login/i.test(msg)) {
      return 'A sua caixa de e-mail recusou a senha:\n\n' + msg + '\n\n' +
        'O mais comum é ser a senha da CONTA em vez da senha de APLICATIVO — ' +
        'a de aplicativo tem 16 letras e você gera em ' +
        'myaccount.google.com/apppasswords. O segundo mais comum é a ' +
        'verificação em duas etapas estar desligada.';
    }
    return 'O servidor respondeu: ' + msg;
  }

  function analisandoAgora() { return analisando; }

  /* ---------------- a análise dos e-mails recebidos ----------------

     Todo e-mail que chega do cliente passa pelo assistente: ele separa o que o
     CLIENTE disse, propõe uma evidência por decisão afetada, relê as oito, e
     quando ficou combinado que NÓS faríamos alguma coisa, a tarefa nasce.

     Isso acontece uma vez por mensagem e a marca fica no servidor, não na
     memória — o app abre em vários aparelhos, e marcar só aqui faria o segundo
     computador reanalisar a caixa inteira, com evidência repetida no histórico
     e a mesma tarefa nascendo todo dia.

     Quatro travas, e cada uma existe por um motivo:

       1. só entrada, e só com negociação casada — analisar e-mail sem saber a
          que negócio pertence é gastar chamada para jogar fora o resultado;
       2. resposta automática e remetente de máquina ficam de fora, marcados
          como analisados sem gastar chamada nenhuma: "estou de férias" não
          move decisão;
       3. um punhado por rodada, em fila, nunca em paralelo — o provedor tem
          limite e o gesto do vendedor não pode competir com um lote de fundo;
       4. três tentativas e para. Assistente fora do ar não pode virar um laço
          que consome cota a cada abertura do app. */
  const POR_RODADA = 5;
  const TENTATIVAS_DE_ANALISE = 3;
  let analisando = false;
  let analise = { quando: '', lidos: 0, evidencias: 0, tarefas: 0, erro: '', fila: 0 };

  App.estadoDaAnalise = function () { return analise; };

  /* Remetente de máquina e resposta automática. A lista é curta de propósito:
     ela não precisa pegar todos, precisa pegar os que chegam às dezenas. */
  const DE_MAQUINA = /(^|[.@])(no-?reply|nao-?responda|naoresponda|mailer-daemon|postmaster|notifica|notification|bounce|newsletter)/i;
  const AUTOMATICA = /(^|\s)(out of (the )?office|automatic reply|resposta autom[áa]tica|ausência do escrit[óo]rio|auto[- ]?reply|undeliverable|delivery status notification)/i;

  function ehRuido(m) {
    if (DE_MAQUINA.test(String(m.de || ''))) return true;
    if (AUTOMATICA.test(String(m.assunto || ''))) return true;
    /* Medido DEPOIS de tirar o rodapé, e essa ordem é o ponto: o "Aceita:
       Conversa Inicial" do Carlos tinha mil caracteres de aviso jurídico e
       zero de conversa. Pelo tamanho cru, passaria por mensagem de verdade e
       gastaria uma chamada para o assistente dizer que não há nada ali.

       Abaixo de 60 caracteres o próprio assistente recusa por texto curto.
       Gastar a chamada para ouvir isso é desperdício com passo extra. */
    return Mail.limpo(m.corpo).length < 60;
  }

  function paraAnalisar() {
    if (!Mail || !Mail.carregadas()) return [];
    const porThread = {};
    Mail.conversas().forEach(function (c) {
      if (c.op) porThread[c.chave] = c.op;
    });
    return Mail.todas().filter(function (m) {
      if (m.direcao !== 'entrada') return false;
      if (m.analisada_em) return false;
      if ((m.analise_tentativas || 0) >= TENTATIVAS_DE_ANALISE) return false;
      return !!porThread[Mail.chaveDaConversa(m)];
    }).map(function (m) {
      return { m: m, op: porThread[Mail.chaveDaConversa(m)] };
    }).sort(function (a, b) {
      return String(a.m.enviada_em || '').localeCompare(String(b.m.enviada_em || ''));
    });
  }

  /* O cliente pediu alguma coisa: isso vira tarefa, com data.

     Só quando o dono do combinado somos NÓS. O que ficou para o cliente fazer
     já é o próximo compromisso da negociação, e transformá-lo em tarefa nossa
     encheria a agenda de coisas que não dependem de nós — que é como uma lista
     de tarefas perde credibilidade. */
  /* "Re: Re: Enc: Proposta" e "Proposta" são a MESMA conversa. Sem isto, uma
     troca de cinco respostas sobre o mesmo pedido viraria cinco tarefas
     iguais — e uma lista de tarefas com repetição perde a credibilidade que
     ela existe para ter. */
  function assuntoBase(texto) {
    return String(texto || '')
      .replace(/^\s*(re|res|res\.|fw|fwd|enc|encaminhada)\s*:\s*/i, '')
      .replace(/^\s*(re|res|res\.|fw|fwd|enc|encaminhada)\s*:\s*/i, '')
      .replace(/^\s*(re|res|res\.|fw|fwd|enc|encaminhada)\s*:\s*/i, '')
      .trim().toLowerCase();
  }

  /* Já existe tarefa ABERTA vinda de e-mail para esta mesma conversa?

     A chave é o assunto sem os "Re:", porque é o que atravessa a thread
     inteira. Fechada não conta: se a pessoa concluiu e o cliente pediu de
     novo, é pedido novo de verdade. */
  function jaPediramIsso(op, assunto) {
    const base = assuntoBase(assunto);
    if (!base) return null;
    return (Store.tarefasDaOportunidade(op.id) || []).filter(function (t) {
      return t.status === 'aberta' && t.origem === 'email' &&
        String(t.descricao || '').toLowerCase().indexOf('"' + base + '"') !== -1;
    })[0] || null;
  }

  function tarefaDoCompromisso(op, m, resultado) {
    const evidencias = (resultado && resultado.evidencias) || [];
    const dela = evidencias.filter(function (e) {
      return e.compromissoTexto && String(e.compromissoDono || '') === 'nos';
    })[0];
    if (!dela) return null;

    /* O mesmo pedido, cobrado de novo, não é uma tarefa nova. */
    const aberta = jaPediramIsso(op, m.assunto);
    if (aberta) return null;

    const contato = m.contato_id ? Store.contato(m.contato_id)
      : (Mail.contatoDoEndereco(Mail.endereco(m.de)) || null);
    const quem = contato ? contato.nome : (m.de_nome || m.de || 'o cliente');
    const primeiro = String(quem).split(' ')[0];
    const conta = Store.conta(op.contaId);

    return Store.criarTarefa({
      oportunidadeId: op.id,
      contatoId: contato ? contato.id : null,
      titulo: primeiro + (conta ? ' da ' + conta.nome : '') + ': ' + dela.compromissoTexto,
      /* O assunto entra SEM os "Re:" e entre aspas: é a chave que o
         `jaPediramIsso` procura na próxima mensagem da mesma conversa. */
      descricao: 'Pedido no e-mail "' + (assuntoBase(m.assunto) || 'sem assunto') + '", de ' +
        String(m.enviada_em || '').slice(0, 10) + '.',
      tipo: 'E-mail',
      decisaoAlvo: dela.dimensao || '',
      vencimento: dela.compromissoData || Store.daquiADias(3),
      origem: 'email'
    });
  }

  /* A CONVERSA ATÉ AQUI, e por que ela custa uma linha a mais no pedido.

     O assistente lia o e-mail do cliente SOZINHO, sem nada antes dele. Numa
     troca de verdade isso é ler o meio de um diálogo: "preciso da ajuda dos
     demais desse grupo de e-mail" não quer dizer a mesma coisa quando a
     mensagem anterior, nossa, propôs uma visita presencial para levantar
     justamente aqueles itens.

     Faltando a nossa resposta, o assistente tirava duas conclusões erradas, e
     as duas custam caro: abria tarefa para marcar uma reunião que já tinha
     sido proposta, e lia como pedido em aberto o que já estava respondido.

     A nossa fala entra como CONTEXTO, nunca como evidência — quem pontua é só
     o cliente, e o servidor já recebe essa regra com os nomes dos dois lados.
     Aqui ela é repetida em cima do bloco porque o texto que chega junto é a
     última coisa que o modelo lê antes de decidir.

     Quatro mensagens, e um pedaço de cada: a conversa inteira de uma thread
     de vinte respostas seria o rodapé de vinte assinaturas empurrando a frase
     que importa para fora do que o modelo olha — e paga por isso. */
  const MENSAGENS_DE_CONTEXTO = 4;
  const LETRAS_POR_CONTEXTO = 1200;

  function conversaAntes(m) {
    if (!Mail || !Mail.carregadas()) return '';
    const chave = Mail.chaveDaConversa(m);
    if (!chave) return '';

    const antes = Mail.todas().filter(function (x) {
      if (Mail.chaveDaConversa(x) !== chave) return false;
      if (x.id === m.id) return false;
      return String(x.enviada_em || '') <= String(m.enviada_em || '');
    }).sort(function (a, b) {
      return String(a.enviada_em || '').localeCompare(String(b.enviada_em || ''));
    }).slice(-MENSAGENS_DE_CONTEXTO);

    if (!antes.length) return '';

    const linhas = antes.map(function (x) {
      const meu = x.direcao === 'saida';
      const quem = meu ? 'NÓS' : ((x.de_nome || x.de || 'o cliente') + ' (cliente)');
      const corpo = Mail.limpo(x.corpo || '');
      return '[' + String(x.enviada_em || '').slice(0, 10) + '] ' + quem + ':\n' +
        (corpo.length > LETRAS_POR_CONTEXTO
          ? corpo.slice(0, LETRAS_POR_CONTEXTO) + ' […]'
          : corpo);
    });

    return 'A CONVERSA ATÉ AQUI — contexto, não é o material a analisar.\n' +
      'O que está marcado como NÓS é fala nossa: serve para você entender o que já foi ' +
      'perguntado, proposto e combinado, e NUNCA sobe nota nem vira evidência.\n\n' +
      linhas.join('\n\n') + '\n\n----------\n\n';
  }

  function analisarUm(item) {
    const m = item.m, op = item.op;
    const N = global.IADNuvem;

    if (ehRuido(m)) {
      /* Marcado como analisado sem gastar chamada: não é evidência e não pode
         voltar à fila amanhã. */
      return N.marcarEmailAnalisado(m.id, { ignorado: 'ruido' }).catch(function () {});
    }

    const resumo = E.resumo(op);
    const contexto = IA.contextoDaOportunidade(op);
    contexto.tarefa = {
      titulo: 'E-mail recebido: ' + (m.assunto || 'sem assunto'),
      tipoTarefa: 'E-mail',
      contato: m.de_nome || m.de || '',
      quando: String(m.enviada_em || '').slice(0, 10)
    };

    /* Sem o aviso jurídico, a assinatura e as marcas de imagem: é texto pago
       para ler o mesmo rodapé cem vezes, e ele empurra a frase que importa
       para o fim do que o assistente olha. */
    const texto = conversaAntes(m) +
      'E-MAIL RECEBIDO — É ESTE QUE VOCÊ ESTÁ ANALISANDO\n' +
      'De: ' + (m.de_nome || '') + ' <' + (m.de || '') + '>\n' +
      'Assunto: ' + (m.assunto || '') + '\n\n' + Mail.limpo(m.corpo);

    return N.contarTentativaDeAnalise(m.id, (m.analise_tentativas || 0) + 1)
      .catch(function () {})
      .then(function () { return IA.analisarReuniao(texto, contexto, op, resumo); })
      .then(function (r) {
        if (!r || r.erro) {
          return N.marcarEmailAnalisado(m.id, null, (r && r.erro) || 'sem resposta').catch(function () {});
        }
        return new Promise(function (resolve) {
          App.aplicarLeituraDaIA(op.id, r, texto, function (base, mudancas) {
            const tarefa = tarefaDoCompromisso(op, m, r);
            analise.evidencias += (base && base.evidencias) || 0;
            if (tarefa) analise.tarefas++;
            N.marcarEmailAnalisado(m.id, {
              evidencias: (base && base.evidencias) || 0,
              pessoas: (base && base.pessoas) || 0,
              notas: (mudancas || []).map(function (x) { return x.nome + ' ' + x.de + '→' + x.para; }),
              tarefa: tarefa ? tarefa.titulo : ''
            }).catch(function () {});
            resolve();
          }, true);
        });
      }, function (e) {
        return N.marcarEmailAnalisado(m.id, null, (e && e.message) || 'falhou').catch(function () {});
      });
  }

  /* Em fila, um de cada vez. Em paralelo, cinco chamadas simultâneas batem no
     limite do provedor e voltam todas com erro — e aí as cinco contam
     tentativa sem terem sido lidas. */
  function analisarEmailsNovos(comAviso) {
    if (analisando) return Promise.resolve(0);
    if (!Mail || !IA || !IA.disponivel || !IA.disponivel()) {
      if (comAviso) alert('O assistente não está no ar. Veja Configuração → Assistente de IA.');
      return Promise.resolve(0);
    }
    const fila = paraAnalisar();
    analise.fila = fila.length;
    if (!fila.length) {
      if (comAviso) alert('Nenhum e-mail novo para analisar.');
      return Promise.resolve(0);
    }

    return analisarLote(fila).then(function (r) {
      const feito = r.lidos;
      if (comAviso) {
        alert(feito + ' e-mail(s) analisado(s).\n\n' +
          analise.evidencias + ' evidência(s) registrada(s) e ' + analise.tarefas + ' tarefa(s) criada(s).' +
          (analise.fila > POR_RODADA
            ? '\n\nAinda faltam ' + (analise.fila - feito) + '. Clique de novo para continuar — vou de ' +
              POR_RODADA + ' em ' + POR_RODADA + ' para não estourar o limite do assistente.'
            : ''));
      }
      return feito;
    }, function (e) {
      analise.erro = (e && e.message) || 'falhou';
      console.warn('Análise dos e-mails falhou:', e);
      if (comAviso) alert('A análise falhou: ' + analise.erro);
      return 0;
    });
  }

  /* O laço, um de cada vez, usado tanto pelo botão global quanto pelo da
     negociação. Antes ele vivia dentro do global, e o da negociação teria de
     copiá-lo — duas cópias do mesmo laço é como um dos dois para de contar
     tentativa e vira consumo infinito sem ninguém notar. */
  function analisarLote(fila) {
    if (analisando) return Promise.resolve({ lidos: 0, evidencias: 0, restam: fila.length });
    analisando = true;
    /* Zerado a cada rodada, e não acumulado: com as tentativas de reenvio o
       número acumulado dizia "6 lidos" para três e-mails, que é pior do que
       não mostrar número nenhum. */
    analise = { quando: analise.quando, lidos: 0, evidencias: 0, tarefas: 0, erro: '', fila: fila.length };
    const lote = fila.slice(0, POR_RODADA);
    let feito = 0;

    return lote.reduce(function (corrente, item) {
      return corrente.then(function () {
        return analisarUm(item).then(function () { feito++; });
      });
    }, Promise.resolve()).then(function () {
      analisando = false;
      analise.quando = new Date().toISOString();
      analise.lidos = feito;
      Mail.esquecer();
      return pintarEmails(true);
    }).then(function () {
      return { lidos: feito, evidencias: analise.evidencias, restam: Math.max(0, fila.length - feito) };
    }, function (e) {
      analisando = false;
      throw e;
    });
  }

  App.analisarEmails = function () { analisarEmailsNovos(true); };

  /* ---------------- as duas ações DENTRO da negociação ----------------

     A caixa é da pessoa e se configura uma vez, em Configuração. Mas buscar e
     analisar são trabalho DESTE negócio: a pergunta nasce olhando a Suzano
     ("chegou alguma coisa deles?"), e a resposta tem de vir ali, sem passar
     por outra tela. */

  App.buscarEmailsDaOportunidade = function (opId) {
    const op = Store.oportunidade(opId);
    if (!op) return;
    buscarNoServidorDeEmail(false).then(function (t) {
      render();
      if (!t) return;                       /* já avisou o erro na tela */
      const quantas = Mail ? (Mail.conversasDaOportunidade(opId) || []).length : 0;
      const conta = Store.conta(op.contaId);
      alert(t.recebidos + ' e-mail(s) novo(s) na sua caixa.\n\n' +
        (quantas
          ? quantas + ' conversa(s) apontada(s) para ' + ((conta && conta.nome) || 'esta empresa') + '.'
          : 'Nenhuma conversa desta empresa ainda — a tela explica por quê.') +
        (t.faltam ? '\n\nAinda faltam ' + t.faltam + ' na caixa; clique de novo para trazer mais.' : ''));
    });
  };

  /* Analisar SÓ o que é deste negócio.

     A versão global existe e continua valendo para o app inteiro; esta aqui é
     a que a pessoa clica olhando para um cliente, e o relatório fala daquele
     cliente. Misturar as duas faria o botão da Suzano dizer "12 analisados" e
     mostrar zero na tela. */
  App.analisarEmailsDaOportunidade = function (opId) {
    const op = Store.oportunidade(opId);
    if (!op) return;
    if (!IA || !IA.disponivel || !IA.disponivel()) {
      alert('O assistente não está no ar. Veja Configuração → Assistente de IA.');
      return;
    }
    const conta = Store.conta(op.contaId);
    const nome = (conta && conta.nome) || 'esta empresa';

    const fila = paraAnalisar().filter(function (x) { return x.op && x.op.id === opId; });
    if (!fila.length) {
      const quantas = Mail ? (Mail.conversasDaOportunidade(opId) || []).length : 0;
      alert(quantas
        ? 'Nada novo para analisar em ' + nome + '.\n\nAs mensagens desta negociação já passaram ' +
          'pelo assistente — cada uma é lida uma vez só.'
        : 'Não há e-mail de ' + nome + ' para analisar.\n\nClique em "Buscar e-mails" primeiro.');
      return;
    }

    const antes = (Store.tarefasDaOportunidade(opId) || []).length;
    analisarLote(fila).then(function (r) {
      const novas = (Store.tarefasDaOportunidade(opId) || []).length - antes;
      render();
      alert(r.lidos + ' e-mail(s) de ' + nome + ' analisado(s).\n\n' +
        r.evidencias + ' evidência(s) registrada(s) e ' + novas + ' tarefa(s) criada(s).' +
        (r.restam ? '\n\nAinda faltam ' + r.restam + '. Clique de novo para continuar.' : ''));
    }, function (e) {
      alert('A análise falhou: ' + ((e && e.message) || 'erro'));
    });
  };

  App.abrirConversa = function (chave) {
    V.definirConversa(chave);
    render();
    /* Marcar lida depois de desenhar: a pessoa vê a conversa na hora, e o
       servidor confirma quando puder. */
    W.marcarLidas(chave).then(function () { render(); });
  };

  App.fecharConversa = function () {
    V.definirConversa('');
    render();
  };

  /* O casamento à mão, quando o telefone não bate com ninguém. Três saídas, e
     nenhuma delas é o app adivinhar. */
  App.escolherContatoDaConversa = function (chave) {
    const c = W.conversa(chave);
    if (!c) return;
    const gente = (Store.dados().contatos || []).slice().sort(function (a, b) {
      return String(a.nome).localeCompare(String(b.nome));
    });
    if (!gente.length) {
      alert('Nenhum contato cadastrado ainda. Use "Cadastrar como novo".');
      return;
    }

    U.formulario('De quem é esta conversa?', [{
      id: 'contatoId', rotulo: 'Contato', tipo: 'select',
      opcoes: gente.map(function (p) {
        const conta = Store.conta(p.contaId);
        return { valor: p.id, rotulo: p.nome + (conta ? ' — ' + conta.nome : '') };
      })
    }], {}, function (d) {
      const p = Store.contato(d.contatoId);
      if (!p) return;
      /* Se a pessoa não tinha telefone, este vira o telefone dela: da próxima
         vez o casamento acontece sozinho. Se tinha outro, não sobrescreve —
         gente tem dois números, e apagar o que estava lá seria pior do que
         casar à mão de novo. */
      if (!String(p.telefone || '').trim()) {
        p.telefone = c.telefone || '';
        Store.salvar();
      }
      const ops = W.casar(p.telefone).opcoes;
      const aberta = (Store.dados().oportunidades || []).filter(function (o) {
        return !o.desfecho && (o.stakeholders || []).indexOf(p.id) !== -1;
      });
      const escolhida = (aberta.length === 1 ? aberta[0] : null) || (ops.length === 1 ? ops[0] : null);
      W.vincular(chave, p.id, escolhida ? escolhida.id : null).then(function () { render(); });
      render();
    });
  };

  App.novoContatoDaConversa = function (chave) {
    const c = W.conversa(chave);
    if (!c) return;
    /* Sem vínculo explícito depois: o casamento é por telefone, então o
       contato recém-criado com este número é achado sozinho na próxima
       leitura da tela. Menos estado guardado, menos coisa para dessincronizar. */
    App.novoContato(null, { telefone: c.telefone || '', nome: c.nome || '' });
  };

  /* O desempate da camada fraca: a pessoa diz qual dos parecidos é o dono, e
     o vínculo fica gravado na conversa inteira — não se pergunta de novo. */
  App.apontarContatoDaConversa = function (chave, contatoId) {
    const p = Store.contato(contatoId);
    if (!p) return;
    const abertas = (Store.dados().oportunidades || []).filter(function (o) {
      return !o.desfecho && (o.stakeholders || []).indexOf(p.id) !== -1;
    });
    W.vincular(chave, p.id, abertas.length === 1 ? abertas[0].id : null)
      .then(function () { render(); });
    render();
  };

  App.apontarConversa = function (chave, opId) {
    const c = W.conversa(chave);
    if (!c || !c.contato) return;
    W.vincular(chave, c.contato.id, opId).then(function () { render(); });
    render();
  };

  /* O botão que faz a conversa virar trabalho. Cria a tarefa já apontando o
     negócio e o contato, e manda para a MESMA tela de conclusão de sempre —
     com o relato preenchido, para o vendedor cortar o que não interessa antes
     de mandar ler. Nada de novo no motor: a conversa entra pela porta aberta.

     A tarefa nasce e morre junto com a decisão de registrar: se a pessoa
     desistir no meio, some, para não deixar tarefa órfã de um clique. */
  App.registrarConversa = function (chave) {
    const c = W.conversa(chave);
    if (!c || !c.op) return;

    const ultima = c.ultima || {};
    const dia = String(ultima.enviada_em || '').slice(0, 10) || Store.hoje();
    const quem = nomeDaConversa(c);

    const t = Store.criarTarefa({
      oportunidadeId: c.op.id,
      contatoId: c.contato ? c.contato.id : null,
      titulo: 'WhatsApp com ' + quem,
      tipo: 'WhatsApp',
      vencimento: dia,
      origem: 'whatsapp',
      status: 'aberta'
    });

    const limpar = function () {
      const ainda = Store.tarefa(t.id);
      if (ainda && ainda.status === 'aberta') Store.excluirTarefa(t.id);
      W.marcarLidas(chave);
      render();
    };

    App.concluirComRelato(c.op.id, t.id, limpar, {
      feitaEm: dia,
      relato: W.comoTexto(chave)
    });
  };

  /* ---------- A conversa com a IaD ----------
     Quem abre um CRM pela manhã não quer um painel: quer saber por onde
     começar. O menu resolve isso mal, porque exige saber o nome da tela antes
     de saber a pergunta. Aqui a ordem se inverte — a pergunta vem primeiro.

     A regra que sustenta a tela inteira está em conversa.js e vale repetir:
     a IA não responde, ela só entende. Quem calcula é o motor. Com o
     assistente fora do ar a caixa continua funcionando, só sem texto livre.

     Aparece uma vez por dia, na primeira tela depois do login. Duas vezes já
     seria um obstáculo entre a pessoa e o trabalho dela. */

  const VISTO_HOJE = 'iad-crm:conversa:visto';

  function jaFalouHoje(usuarioId) {
    try {
      return localStorage.getItem(VISTO_HOJE) === usuarioId + '|' + Store.hoje();
    } catch (e) { return true; }
  }

  function marcarQueFalou(usuarioId) {
    try { localStorage.setItem(VISTO_HOJE, usuarioId + '|' + Store.hoje()); } catch (e) {}
  }

  /* Avatar único, otimizado e disponível no cache da PWA. */
  function personagem(tamanho) {
    const t = tamanho || 64;
    return '<img class="rosto-iad" src="assets/iad-avatar.webp" width="' + t + '" height="' + t + '" alt="IaD">';
  }

  function primeiroNome(u) {
    const n = String((u && (u.nome || u.login)) || '').trim();
    return n.split(/[\s@]+/)[0] || 'Olá';
  }

  App.conversar = function () {
    const u = A.atual();
    if (!u || !C) return;
    const existente = document.querySelector('dialog.conversa[open]');
    if (existente) { existente.querySelector('[data-pergunta]')?.focus(); return; }
    marcarQueFalou(u.id);

    // Todas as consultas existentes, organizadas sem alterar suas intenções.
    const itensIad=C.INTENCOES.filter(i=>i.chip).map(i=>({id:i.id,chip:i.chip,radar:false}))
      .concat((C.opcoesRadar?.()||[]).map(i=>({...i,radar:true})));
    const gruposIad=[
      ['Produtividade',['compromissos_atrasados','ligacoes_hoje','tarefas_hoje','foco','semana']],
      ['Gestão e resultados',['aprendizado_historico','desempenho','previsao_mes','carteira']],
      ['Oportunidades',['fechamentos','melhor','pior','sem_evidencia','nutricao']],
      ['Relacionamentos',['relacionamentos','decisor','pistas','forgotten','upsell']]
    ];
    const agrupados=new Set(gruposIad.flatMap(g=>g[1]));
    const extras=itensIad.filter(i=>!agrupados.has(i.id));if(extras.length)gruposIad.push(['Outras consultas',extras.map(i=>i.id)]);
    const sugestoes=gruposIad.map(([titulo,ids])=>{
      const itens=itensIad.filter(i=>ids.includes(i.id));if(!itens.length)return '';
      return '<details class="iad-grupo"><summary>'+U.esc(titulo)+' ('+itens.length+')</summary><div class="sugestoes">'+itens.map(i=>
        '<button type="button" class="btn ghost mini" '+(i.radar?'data-radar-iad':'data-intencao')+'="'+U.esc(i.id)+'">'+U.esc(i.chip)+'</button>').join('')+'</div></details>';
    }).join('');

    const exemplo = C.exemploComNome();
    const dica = exemplo
      ? '<p class="dica-iad">Ou pergunte por uma empresa: <em>como está a ' +
        U.esc(exemplo) + '</em>, <em>o que falta na ' + U.esc(exemplo) +
        '</em>, <em>quem eu conheço na ' + U.esc(exemplo) + '</em>.</p>'
      : '';

    const dlg = document.createElement('dialog');
    dlg.className = 'conversa iad-lateral';
    dlg.setAttribute('aria-label','IaD — apoio à decisão comercial');
    dlg.innerHTML =
      '<header class="iad-cabecalho">' +
        '<div class="fala-iad">' + personagem(48) +
          '<div><strong>IaD</strong><span class="small muted">Inteligência comercial</span><span class="small muted">Olá, ' + U.esc(primeiroNome(u)) + '.</span></div>' +
          '<button class="btn ghost mini iad-expandir" type="button" data-expandir aria-pressed="false">Expandir</button><button class="btn ghost mini" type="button" data-fechar aria-label="Fechar">×</button>' +
        '</div>' +
        '<p class="small muted iad-contexto" data-contexto-iad></p>' +
      '</header><div class="corpo iad-fluxo">' +
        '<details class="iad-recursos" data-atalhos-iad><summary>Consultas rápidas e ajuda</summary><div class="iad-comandos"><button type="button" class="btn ghost mini" data-catalogo-iad>O que posso fazer?</button><button type="button" class="btn ghost mini" data-manual-iad>Como usar a IaD</button></div><div class="iad-grupos">'+sugestoes+'</div>'+dica+'</details>' +
        '<div class="iad-historico" data-historico aria-label="Histórico desta conversa"></div>' +
        '<div data-resposta role="status" aria-live="polite"></div>' +
        (global.IADNuvem?.memoriaEscopo?.() ? '<details data-memoria-iad><summary>Consultas salvas</summary><p class="small muted">Somente perguntas salvas por você nesta empresa. As respostas são recalculadas.</p><button type="button" class="btn ghost mini" data-salvar-consulta disabled>Salvar última pergunta</button><p class="small muted" data-memoria-status role="status"></p><div data-memoria-lista></div></details>' : '') +
      '</div>' +
      '<div class="rodape iad-composer">' +
        '<label class="campo"><span>O que você deseja realizar?</span><input type="text" data-pergunta autocomplete="off" placeholder="Pergunte ou solicite uma ação"></label>' +
        '<div class="iad-acoes-composer">' +
        (C.podeConsultarEstrategia?.() ? '<button class="btn ghost mini" type="button" data-consultar-estrategia title="Pode consumir créditos da API da empresa">Consultar estratégia com IA</button>' : '') +
        '<button class="btn primario" type="button" data-perguntar>Perguntar <span aria-hidden="true">↑</span></button></div>' +
        '<p class="small muted iad-orientacao">Enter para perguntar · IA somente se necessária. Estratégia com IA pode consumir créditos.</p>' +
      '</div>';

    document.body.appendChild(dlg);

    const area = dlg.querySelector('[data-resposta]');
    const campo = dlg.querySelector('[data-pergunta]');
    const fluxo = dlg.querySelector('.iad-fluxo');

    /* A memória da conversa, e ela é uma linha só: a negociação da última
       resposta. É o que faz "e o que falta nela?" ter sentido — sem isso cada
       pergunta nasce órfã, e uma sequência de perguntas órfãs é uma busca, não
       uma conversa. Uma negociação, não um histórico: guardar mais seria
       adivinhar mais. */
    let ultimo = '';
    let sequencia = 0;
    let ultimaPergunta = '';
    const historico = dlg.querySelector('[data-historico]');
    const contexto = dlg.querySelector('[data-contexto-iad]');
    function assinatura() {
      const c = Store.contexto(), f = c.filtros || {};
      return JSON.stringify([c.usuario?.id, c.usuario?.papel, c.tenantId, f.tenant, f.usuario,
        global.IADNuvem?.contextoIA?.().assinatura || null]);
    }
    const escopo = assinatura();
    // Não acrescentar script ao shell de login: carregar a fundação somente ao abrir a IaD.
    let operador=global.IADOperacoes?.criar({Store,N:global.IADNuvem,Conversa:C});
    const operadorPronto=operador?Promise.resolve():import(new URL('src/iad-operacoes.js',document.baseURI).href)
      .then(()=>{if(valido())operador=global.IADOperacoes?.criar({Store,N:global.IADNuvem,Conversa:C});}).catch(()=>{});
    function valido() {
      if (!dlg.isConnected || !dlg.open) return false;
      if (assinatura() === escopo) return true;
      area.replaceChildren(); historico.replaceChildren(); campo.value = '';
      dlg.close(); return false;
    }
    function contextoDaTela() {
      if (!valido()) return;
      ++sequencia;operador?.cancelar();
      const hash = String(global.location.hash || '');
      const op = Store.dados().oportunidades.find(function(o){return !o.desfecho && hash === '#/op/' + o.id;});
      if (op) ultimo = op.id;
      else ultimo = '';
      const tela=ROTAS.find(r=>r.hash===hash)?.nome || (hash.startsWith('#/pipeline/')?'Pipeline comercial':'');
      const M=global.IADMultiPipeline,p=hash==='#/pipeline'?M?.listar?.().find(x=>x.padrao&&x.ativo):M?.pipelineDaTela?.();
      contexto.textContent = op ? 'Contexto: ' + op.titulo : 'Contexto: carteira autorizada' + (tela?' · Tela: '+tela:'')+(p?' · '+p.nome+' · Resumo, riscos, prioridades, perdas e campanhas deste pipeline; outras consultas mantêm o escopo original.':'');
      // Identificação visual da tela, não autorização nem filtragem semântica adicional.
    }
    function registrarPergunta(texto) {
      if (!valido()) return false;
      operador?.cancelar();
      ultimaPergunta=String(texto).trim();
      const atalhos=dlg.querySelector('[data-atalhos-iad]');if(atalhos)atalhos.open=false;
      const salvar=dlg.querySelector('[data-salvar-consulta]');
      if(salvar)salvar.disabled=!ultimaPergunta||ultimaPergunta.length>1000;
      if (area.textContent.trim()) {
        const anterior = document.createElement('div');
        anterior.className = 'iad-turno-anterior';
        anterior.textContent = area.innerText || area.textContent;
        historico.appendChild(anterior);
      }
      const pergunta = document.createElement('p');
      pergunta.className = 'iad-pergunta-anterior';
      pergunta.textContent = texto;
      historico.appendChild(pergunta);
      while (historico.children.length > 20) historico.firstElementChild.remove();
      area.replaceChildren();
      return true;
    }
    /* A última intenção, para a escolha entre duas negociações da mesma
       empresa voltar à pergunta que estava sendo feita. */
    let pendente = '';

    function pintar(r) {
      if (!r || !valido()) return;
      if (r.alvo) ultimo = r.alvo;
      if (r.escolher || r.precisa || r.limparContexto) ultimo = '';
      pendente = r.id || pendente;
      area.innerHTML = V.respostaDaConversa(r);
      fluxo.scrollTop=Math.max(0,area.offsetTop-8);
      if(r.abrirConfigPipeline){const b=document.createElement('button');b.type='button';b.className='btn alt';b.textContent='Abrir configuração de pipelines';b.setAttribute('data-config-pipeline-iad','');area.appendChild(b);}
      if(r.proposta){const b=document.createElement('button');b.type='button';b.className='btn primario';b.textContent=r.proposta.rotulo;b.setAttribute('data-operacao-iad',r.proposta.id);area.appendChild(b);}
      if (r.id === 'acelerar' && r.alvo && !r.escolher && !r.precisa) {
        const btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'btn ghost';
        btn.textContent = 'Aprofundar com a IA da empresa';
        btn.setAttribute('data-aprofundar',r.alvo);
        area.appendChild(btn);
      }
    }

    function mostrar(id, alvoId) {
      pintar(C.responder(id, alvoId || ultimo));
    }

    function pensando() {
      area.innerHTML = '<p class="pensando">Entendendo…</p>';
    }

    function naoEntendi() {
      if (!valido()) return;
      area.innerHTML = '<p class="small muted">Não entendi essa. Escolha uma das ' +
        'perguntas acima, ou diga o nome de uma empresa da sua carteira — são as ' +
        'perguntas que eu sei responder com número de verdade.</p>';
    }

    function responderA(r) {
      if (!valido()) return;
      if (!r || !r.id) { naoEntendi(); return; }
      /* Empresa que não está na carteira não vira chute: o nome sai escrito
         para a pessoa ver que ele foi lido e não encontrado. */
      if (r.semAlvo) {
        ultimo = '';
        area.innerHTML = '<p class="small muted">' +
          (r.citado ? 'Não achei <strong>' + U.esc(r.citado) + '</strong> na sua carteira. '
                    : 'Essa pergunta é de uma negociação. ') +
          'Diga o nome da empresa junto com a pergunta.</p>';
        return;
      }
      if (r.alvo && r.alvo.ops) { pintar(C.responderAoAlvo(r.id, r.alvo)); return; }
      mostrar(r.id);
    }

    function lerRadar(id,pedido){
      area.textContent='Consultando os registros da inteligência comercial…';
      const endereco=new URL('src/ri/opportunity-radar.mjs',document.baseURI).href;
      C.consultarRadar(id,()=>import(endereco)).then(function(r){
        if(!valido()||pedido!==sequencia)return;
        if(r?.erro){area.textContent=r.erro;return;}
        pintar(r);
      }).catch(function(){if(valido()&&pedido===sequencia)area.textContent='Não foi possível consultar o radar.';});
    }
    const memoria=dlg.querySelector('[data-memoria-iad]');
    const memoriaStatus=dlg.querySelector('[data-memoria-status]');
    const memoriaLista=dlg.querySelector('[data-memoria-lista]');
    let memoriaSeq=0,memoriaOcupada=false;
    function pintarMemoria(registros){
      memoriaLista.replaceChildren();
      registros.forEach(r=>{
        const linha=document.createElement('div');linha.className='iad-turno-anterior';
        const usar=document.createElement('button');usar.type='button';usar.className='btn ghost mini';
        usar.textContent=r.pergunta;usar.addEventListener('click',()=>{if(valido()){campo.value=r.pergunta;campo.focus();}});
        const remover=document.createElement('button');remover.type='button';remover.className='btn ghost mini';
        remover.textContent='Remover';remover.setAttribute('aria-label','Remover consulta salva');
        remover.addEventListener('click',()=>operarMemoria('remover',{id:r.id}));
        linha.append(usar,remover);memoriaLista.appendChild(linha);
      });
      if(!registros.length)memoriaLista.textContent='Nenhuma consulta salva.';
    }
    async function operarMemoria(acao,dados){
      if(!memoria||!valido()||memoriaOcupada)return;
      memoriaOcupada=true;
      const pedido=++memoriaSeq;
      memoriaStatus.textContent=acao==='listar'?'Carregando consultas…':'Confirmando com o servidor…';
      try{
        const N=global.IADNuvem;
        let r=await N.memoriaConsulta(acao,dados);
        if(!valido()||pedido!==memoriaSeq)return;
        if(acao!=='listar'){
          memoriaStatus.textContent=acao==='salvar'?'Consulta salva.':'Consulta removida.';
          // Não afirmar que a gravação falhou se apenas a releitura falhar.
          try{r=await N.memoriaConsulta('listar');}
          catch(e){if(valido()&&pedido===memoriaSeq)memoriaStatus.textContent+=' Não foi possível atualizar a lista; reabra o painel.';return;}
        }else memoriaStatus.textContent='';
        if(valido()&&pedido===memoriaSeq)pintarMemoria(r);
      }catch(e){if(valido()&&pedido===memoriaSeq)memoriaStatus.textContent='Memória indisponível: '+String(e?.message||'não foi possível confirmar a operação.').slice(0,250);}
      finally{memoriaOcupada=false;}
    }
    memoria?.addEventListener('toggle',()=>{if(memoria.open)operarMemoria('listar');});
    function perguntar() {
      const texto = String(campo.value || '').trim();
      if (!texto) { campo.focus(); return; }
      if (!registrarPergunta(texto)) return;
      campo.value = '';
      const pedido = ++sequencia;
      const resolverPergunta=()=>{
      if(!valido()||pedido!==sequencia)return;
      const pedidoLH=!C.partesCombinadas?.(texto).length&&C.pedidoRecebimentosLH?.(texto);
      if(pedidoLH){area.textContent='Consultando recebimentos registrados no servidor…';C.consultarRecebimentosLH(pedidoLH).then(r=>{if(valido()&&pedido===sequencia)pintar(r)}).catch(()=>{if(valido()&&pedido===sequencia)area.textContent='Recebimentos indisponíveis. Nenhum número foi estimado.';});return;}
      const operacao=operador?.resolver(texto,String(global.location.hash||''));
      if(operacao){pintar(operacao);return;}
      /* O casamento local responde na hora quando dá. Só o que sobra vai para
         a rede, e aí sim a tela avisa que está esperando. */
      if(C.partesCombinadas?.(texto).length){
        pensando();
        const endereco=new URL('src/ri/opportunity-radar.mjs',document.baseURI).href;
        C.consultarCombinado(texto,ultimo,()=>import(endereco)).then(r=>{
          if(!valido()||pedido!==sequencia)return;
          if(r?.erro)area.textContent=r.erro;else pintar(r);
        }).catch(()=>{if(valido()&&pedido===sequencia)area.textContent='Não foi possível concluir a consulta composta.';});return;
      }
      const entradas = C.consultaEntradas?.(texto);
      if(entradas){pintar(entradas);return;}
      const definicao = C.conhecimento?.(texto);
      if (definicao) { pintar(definicao); return; }
      const radar=C.intencaoRadar?.(texto);
      if(radar){lerRadar(radar,pedido);return;}
      const aqui = C.entenderAqui(texto, ultimo);
      if (aqui) { responderA(aqui); return; }
      pensando();
      C.entender(texto, ultimo).then(function (r) {
        if (!valido() || pedido !== sequencia) return;
        responderA(r);
      }).catch(function(){ if (pedido === sequencia) naoEntendi(); });
      };
      if(operador)resolverPergunta();else{pensando();operadorPronto.then(resolverPergunta);}
    }

    dlg.addEventListener('click', function (ev) {
      if (!valido()) return;
      if (ev.target.closest('[data-expandir]')) {
        const expandido = dlg.classList.toggle('iad-expandido');
        const botao = dlg.querySelector('[data-expandir]');
        botao.textContent = expandido ? 'Recolher' : 'Expandir';
        botao.setAttribute('aria-pressed', String(expandido));
        return;
      }

      if(ev.target.closest('[data-catalogo-iad]')){campo.value='O que você pode fazer?';perguntar();return;}
      if(ev.target.closest('[data-manual-iad]')){dlg.close();App.irNoManual('m-iad-cognitiva');return;}
      if(ev.target.closest('[data-config-pipeline-iad]')){if(!A.ehGestor())return;dlg.close();App.ir('#/dados');App.abaConfig('pipelines');return;}
      const acaoIad=ev.target.closest('[data-operacao-iad]');
      if(acaoIad){
        if(acaoIad.disabled)return;acaoIad.disabled=true;
        const p=operador?.consumir(acaoIad.getAttribute('data-operacao-iad'));
        if(!p||p.erro){area.textContent=p?.erro||'Proposta indisponível.';return;}
        ++sequencia;dlg.close();
        if(p.acao==='preparar_tarefa')App.novaTarefa(p.alvo,'',{titulo:p.titulo,tipo:'Preparar',validarEscopo:p.validar});
        else if(p.acao==='transferir_pipeline')App.transferirPipeline(p.alvo,p.validar);
        return;
      }
      if(ev.target.closest('[data-salvar-consulta]')){if(ultimaPergunta)operarMemoria('salvar',{pergunta:ultimaPergunta});return;}
      const radar = ev.target.closest('[data-radar-iad]');
      if(radar){if(registrarPergunta(radar.textContent.trim())){campo.value='';lerRadar(radar.getAttribute('data-radar-iad'),++sequencia);}return;}
      const consultar = ev.target.closest('[data-consultar-estrategia]');
      if (consultar) {
        if (consultar.disabled) return;
        const pergunta = String(campo.value || '').trim();
        if (!pergunta) { campo.focus(); return; }
        if (!registrarPergunta(pergunta)) return;
        campo.value = '';
        const pedido = ++sequencia;
        // Só anexa oportunidade selecionada na tela atual, não uma lembrança
        // silenciosa de outra pergunta. O serviço valida o tenant novamente.
        const hash = String(global.location.hash || '');
        const alvo = Store.dados().oportunidades.find(o=>!o.desfecho&&hash==='#/op/'+o.id);
        consultar.disabled = true;
        area.textContent = 'Consultando a estratégia aprovada com a IA desta empresa…';
        Promise.resolve(C.consultarEstrategia(pergunta,alvo?.id)).then(function(r){
          if(!valido()||pedido!==sequencia)return;
          if(r?.erro){area.textContent=r.erro;return;}
          pintar(r);
        }).catch(function(){if(valido()&&pedido===sequencia)area.textContent='Não foi possível concluir a consulta estratégica.';})
          .finally(function(){if(consultar.isConnected)consultar.disabled=false;});
        return;
      }
      const aprofundar = ev.target.closest('[data-aprofundar]');
      if (aprofundar) {
        if (aprofundar.disabled) return;
        const alvoId = aprofundar.getAttribute('data-aprofundar'), pedido = ++sequencia;
        aprofundar.disabled = true;
        const resultado = document.createElement('div');
        resultado.className = 'resposta-iad';
        resultado.setAttribute('aria-live','polite');
        resultado.textContent = 'Consultando a análise desta oportunidade…';
        area.appendChild(resultado);
        Promise.resolve(C.aprofundar(alvoId)).then(function(r){
          if (!valido() || pedido !== sequencia || !resultado.isConnected) return;
          resultado.replaceChildren();
          if (r.erro) { resultado.textContent = r.erro; return; }
          const rotulo = document.createElement('p');
          rotulo.className = 'small muted';
          rotulo.textContent = r.origem + ' · ' + r.data + ' · Recomendações a validar';
          resultado.appendChild(rotulo);
          const adicionar = function(t) {
            if (!t) return;
            const p = document.createElement('p'); p.textContent = String(t); resultado.appendChild(p);
          };
          adicionar(r.leitura.leitura);
          (Array.isArray(r.leitura.acelerar) ? r.leitura.acelerar : []).slice(0,3).forEach(function(t){adicionar('Próximo passo sugerido: '+t);});
          (Array.isArray(r.leitura.risco) ? r.leitura.risco : []).slice(0,3).forEach(function(t){adicionar('Risco a verificar: '+t);});
        }).catch(function(){
          if (valido() && pedido === sequencia && resultado.isConnected) resultado.textContent = 'Não foi possível concluir a análise da IA da empresa.';
        }).finally(function(){if (aprofundar.isConnected) aprofundar.disabled = false;});
        return;
      }
      const chip = ev.target.closest('[data-intencao]');
      if (chip) { const pedido=++sequencia; campo.value = '';const texto=chip.textContent.trim();if(registrarPergunta(texto)){const responderChip=()=>{if(!valido()||pedido!==sequencia)return;const r=operador?.resolver(texto,String(global.location.hash||''));if(r)pintar(r);else mostrar(chip.getAttribute('data-intencao'));};if(operador)responderChip();else operadorPronto.then(responderChip);}return; }

      /* A empresa tinha duas negociações abertas e a pessoa escolheu uma. A
         pergunta era a mesma; só faltava saber de qual. */
      const escolha = ev.target.closest('[data-alvo]');
      if (escolha) { ++sequencia; mostrar(pendente, escolha.getAttribute('data-alvo')); return; }

      if (ev.target.closest('[data-perguntar]')) { perguntar(); return; }
      if (ev.target.closest('[data-fechar]')) { dlg.close(); return; }

      /* Resposta que não deixa agir é relatório. Cada linha leva ao lugar
         onde o trabalho acontece, e a caixa sai da frente. */
      const ir = ev.target.closest('[data-ir]');
      if (ir) {
        const destino = ir.getAttribute('data-ir');
        ++sequencia;
        App.ir(destino);
      }
    });

    campo.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); perguntar(); }
    });

    const vigia = global.setInterval(function(){
      if (!dlg.isConnected) {
        global.clearInterval(vigia);
        global.removeEventListener('hashchange', contextoDaTela);
        return;
      }
      valido();
    }, 350);
    global.addEventListener('hashchange', contextoDaTela);
    dlg.addEventListener('keydown', function(ev){if(ev.key==='Escape') dlg.close();});
    dlg.addEventListener('close', function () {
      ++sequencia; operador?.cancelar(); global.clearInterval(vigia);
      global.removeEventListener('hashchange', contextoDaTela);
      dlg.remove();
    });
    dlg.show();
    contextoDaTela();
    campo.focus();
  };

  /* ---------- Os contatos da empresa, de dentro do negócio ----------
     Para falar com alguém era preciso sair do cockpit, ir a Cadastros, achar
     a empresa no meio da carteira e voltar. O telefone da pessoa estava a
     três telas de distância de onde a conversa acontece.

     Mostra quem está no grupo comprador deste negócio e quem é da empresa mas
     está de fora: a diferença entre os dois é o que a cobertura mede, e ver
     essa diferença é metade do trabalho de mapear o grupo. */
  App.contatosDaEmpresa = function (opId) {
    const op = Store.oportunidade(opId);
    if (!op) return;
    const conta = Store.conta(op.contaId);
    U.ficha('Contatos de ' + ((conta && conta.nome) || 'a empresa'),
      listaDeContatos(op),
      '<button class="btn ghost" type="button" onclick="App.novoContatoDoNegocio(\'' + op.id + '\')">+ Novo contato</button>' +
      '<span class="espaco"></span>');
  };

  /* Sai da ficha antes de abrir o cadastro: dois modais empilhados deixam o
     de baixo capturando teclado, e o Esc fecha o errado. */
  /* Tirar da empresa quem nunca foi dela. Pergunta antes, e diz o que
     acontece — excluir contato não desfaz evidência, e quem está limpando
     cadastro errado precisa saber que não está apagando histórico. */
  App.tirarContatoDaEmpresa = function (contatoId, opId) {
    const c = Store.contato(contatoId);
    if (!c) return;
    if (!U.confirmar('Excluir ' + c.nome + ' do cadastro?\n\n' +
      'Ele sai da empresa e do grupo comprador. O que ele disse, se virou evidência, ' +
      'continua no histórico do negócio.\n\nNão tem volta.')) return;
    Store.excluirContato(contatoId);
    render();
    U.fecharDialogos();
    setTimeout(function () { App.contatosDaEmpresa(opId); }, 0);
  };

  App.novoContatoDoNegocio = function (opId) {
    const op = Store.oportunidade(opId);
    if (!op) return;
    U.fecharDialogos();
    setTimeout(function () { App.novoContato(op.contaId); }, 0);
  };

  App.verContato = function (id) {
    const c = Store.contato(id);
    if (!c) return;
    U.fecharDialogos();
    setTimeout(function () { U.ficha(c.nome, fichaDoContato(c)); }, 0);
  };

  App.editarContatoDoNegocio = function (id) {
    U.fecharDialogos();
    setTimeout(function () { App.editarContato(id); }, 0);
  };

  App.ligarAoGrupo = function (opId, contatoId) {
    const op = Store.oportunidade(opId);
    if (!op) return;
    Store.vincularStakeholder(op, contatoId);
    Store.salvar();
    render();
    U.fecharDialogos();
    setTimeout(function () { App.contatosDaEmpresa(opId); }, 0);
  };

  function linhaDeContato(c, noGrupo, opId) {
    const canais = [
      c.linkedin ? '<a href="' + U.esc(enderecoDoPerfil(c.linkedin)) + '" target="_blank" rel="noopener">LinkedIn</a>' : '',
      V.linkWhatsapp(c.telefone),
      c.telefoneComercial ? '<a href="tel:' + U.esc(String(c.telefoneComercial).replace(/[^\d+]/g, '')) +
        '">' + U.esc(c.telefoneComercial) + '</a>' : '',
      c.email ? '<a href="mailto:' + U.esc(c.email) + '">' + U.esc(c.email) + '</a>' : '',
      c.emailPessoal ? '<a href="mailto:' + U.esc(c.emailPessoal) + '">' + U.esc(c.emailPessoal) + '</a>' : ''
    ].filter(Boolean).join(' · ');

    return '<div class="contato-linha">' +
      '<div class="topo"><strong>' + U.esc(c.nome) + '</strong>' +
      (noGrupo ? '<span class="pill tiny navy">no grupo</span>' : '') + '</div>' +
      '<div class="tiny muted">' + U.esc([c.cargo, c.papel].filter(Boolean).join(' · ')) + '</div>' +
      (canais ? '<div class="tiny canais">' + canais + '</div>'
              : '<div class="tiny muted">Sem LinkedIn, telefone ou e-mail cadastrados.</div>') +
      '<div class="row" style="margin-top:6px;gap:6px">' +
      '<button class="btn ghost mini" type="button" onclick="App.verContato(\'' + c.id + '\')">Ver ficha</button>' +
      '<button class="btn ghost mini" type="button" onclick="App.editarContatoDoNegocio(\'' + c.id + '\')">Editar</button>' +
      (noGrupo ? ''
        : '<button class="btn ghost mini" type="button" onclick="App.ligarAoGrupo(\'' + opId + '\',\'' + c.id + '\')">Pôr no grupo</button>') +
      '</div></div>';
  }

  function listaDeContatos(op) {
    const todos = Store.contatosDaConta(op.contaId);
    if (!todos.length) {
      return '<p class="nota-form">Esta empresa ainda não tem contato cadastrado. ' +
        'Use "+ Novo contato", aqui embaixo, ou o botão de achar contatos dentro de uma tarefa.</p>';
    }
    const noGrupo = op.stakeholders || [];
    const dentro = todos.filter(function (c) { return noGrupo.indexOf(c.id) !== -1; });
    const fora = todos.filter(function (c) { return noGrupo.indexOf(c.id) === -1; });
    const bloco = function (titulo, lista, dentroDoGrupo) {
      if (!lista.length) return '';
      return '<div class="secao-form"><span>' + titulo + '</span></div>' +
        lista.map(function (c) { return linhaDeContato(c, dentroDoGrupo, op.id); }).join('');
    };
    /* O terceiro bloco, e o que este app precisou aprender do jeito difícil:
       gente que está cadastrada aqui mas cujo E-MAIL diz outra coisa.

       Conversar com o vendedor SOBRE a Suzano não faz ninguém ser da Suzano —
       e foi assim que colegas de casa e fornecedores citados numa ata viraram
       "contatos da Suzano", levando junto para a aba de E-mail do cliente
       todo o convite de agenda e comunicado interno que eles mandaram.

       Separado, e não apagado automaticamente: o app não tem certeza, e
       apagar cadastro por conta própria é pior do que mostrar a dúvida. Quem
       decide é quem conhece as pessoas. */
    const M = global.IADEmail;
    const foraDeLugar = !M || !M.dominio ? [] : todos.filter(function (c) {
      return !!porQueNaoEntra(op.contaId, c);
    });
    const fdl = {};
    foraDeLugar.forEach(function (c) { fdl[c.id] = true; });

    const limpos = function (lista) { return lista.filter(function (c) { return !fdl[c.id]; }); };

    return bloco('No grupo comprador deste negócio', limpos(dentro), true) +
      bloco('Da empresa, fora do grupo', limpos(fora), false) +
      (foraDeLugar.length
        ? '<div class="secao-form"><span>⚠ O e-mail destes diz que eles não são desta empresa</span>' +
          '<em>Provavelmente entraram porque foram citados numa conversa sobre ela. ' +
          'Enquanto estiverem aqui, o e-mail deles aparece como se fosse do cliente.</em></div>' +
          foraDeLugar.map(function (c) {
            return '<div class="linha-ficha suspeito"><span class="rotulo">' + U.esc(c.nome) + '</span>' +
              '<span><em class="atrasado">' + U.esc(porQueNaoEntra(op.contaId, c)) + '</em> ' +
              '<button class="btn ghost mini" onclick="App.verContato(\'' + c.id + '\')">Ver ficha</button>' +
              '<button class="btn ghost mini" onclick="App.editarContato(\'' + c.id + '\')">Editar</button>' +
              '<button class="btn ghost mini" onclick="App.tirarContatoDaEmpresa(\'' + c.id + '\',\'' + op.id + '\')">Excluir</button>' +
              '</span></div>';
          }).join('') +
          '<p class="tiny muted">Excluir apaga o contato. O que ele disse, se foi registrado como ' +
          'evidência, continua no histórico do negócio — evidência é do negócio, não da ficha.</p>'
        : '');
  }

  /* ---------- As pessoas que estão no texto e não estão no CRM ----------
     O caso é o da prospecção: manda-se mensagem no LinkedIn para cinco pessoas
     de uma empresa que ainda não tem contato nenhum cadastrado, e os nomes
     ficam na descrição da tarefa. Cadastrar as cinco à mão é o que separa a
     conversa do CRM — e quando uma responde, não há ficha para pendurar nada.

     O botão é explícito, e não automático no salvar, por duas razões: uma
     leitura de IA a cada gravação de tarefa cobraria segundos de todo mundo
     por causa de um caso; e cadastrar gente sem ninguém pedir é o tipo de
     coisa que enche a base de nome torto. */
  function contaDoFormulario(dlg, op) {
    if (op) return op.contaId;
    const sel = dlg.querySelector('[name="contaId"]');
    if (sel && sel.value && sel.value !== NOVA_CONTA) return sel.value;
    const negocio = dlg.querySelector('[name="oportunidadeId"]');
    const alvo = negocio && negocio.value !== NOVO_NEGOCIO ? Store.oportunidade(negocio.value) : null;
    return alvo ? alvo.contaId : '';
  }

  /* Tudo o que a tarefa carrega: o que foi digitado e o que foi anexado. Os
     nomes tanto vêm na descrição quanto na lista que se exporta do LinkedIn e
     se anexa — procurar só no que foi digitado deixava metade dos casos de
     fora. */
  function textoDaTarefa(dlg) {
    const digitado = ['titulo', 'descricao', 'relato'].map(function (nome) {
      const el = dlg.querySelector('[name="' + nome + '"]');
      return el ? String(el.value || '').trim() : '';
    }).filter(Boolean).join('\n\n');
    const docs = textoDosDocumentos(dlg.documentosIA);
    /* Se o relato já trouxe o conteúdo dos anexos, não manda duas vezes. */
    if (docs && digitado.indexOf(docs.slice(0, 40)) !== -1) return digitado;
    return [digitado, docs].filter(Boolean).join('\n\n');
  }

  function ligarAcharPessoas(dlg, op) {
    const alvo = dlg.querySelector('[data-achar-pessoas]');
    if (!alvo) return;
    /* O botão aparece com ou sem assistente, porque metade do trabalho dele
       não precisa de IA nenhuma: e-mail e telefone têm forma e se acham por
       regra. Antes, com o assistente desligado, o botão sumia e o celular
       que o cliente mandou ficava preso na descrição para sempre. */
    const comIA = U.assistenteAtivo();
    alvo.innerHTML = '<div class="row" style="margin-bottom:10px">' +
      '<button type="button" class="btn ghost mini" data-buscar-pessoas>' +
      (comIA ? '✨ Varrer contatos do texto' : '🔎 Achar e-mail e telefone no texto') + '</button>' +
      '<span class="tiny muted" data-aviso-pessoas></span></div>';
    const botao = alvo.querySelector('[data-buscar-pessoas]');
    const aviso = alvo.querySelector('[data-aviso-pessoas]');

    const contatoDoForm = function () {
      const sel = dlg.querySelector('[name="contatoId"]');
      const v = sel ? sel.value : '';
      return v && v !== NOVO_CONTATO ? v : '';
    };

    const repintarContatos = function (contaId) {
      const sel = dlg.querySelector('[name="contatoId"]');
      if (!sel) return;
      const escolhido = sel.value;
      sel.innerHTML = opcoesDeContato(contaId).map(function (x) {
        return '<option value="' + U.esc(x.valor) + '">' + U.esc(x.rotulo) + '</option>';
      }).join('');
      sel.value = escolhido;
    };

    const mostrar = function (contaId, pessoas, recadoDaIA) {
      const r = propostasDoTexto(textoDaTarefa(dlg), contaId, contatoDoForm());
      if (!pessoas.length && !r.propostas.length) {
        aviso.textContent = recadoDaIA || 'Não achei pessoa, e-mail nem telefone neste texto.';
        return;
      }
      aviso.textContent = '';
      escolherPessoas(contaId, pessoas, r.propostas, r.contatos, function (quantos, gravados, semDono) {
        const partes = [];
        if (quantos) partes.push(quantos + (quantos === 1 ? ' contato cadastrado' : ' contatos cadastrados'));
        if (gravados) partes.push(gravados + (gravados === 1 ? ' dado gravado na ficha' : ' dados gravados nas fichas'));
        if (semDono) {
          partes.push(semDono + (semDono === 1 ? ' não entrou' : ' não entraram') +
            ' — sem dono escolhido, ou o campo já estava preenchido');
        }
        aviso.textContent = partes.length ? partes.join(' · ') + '.' : 'Nada foi gravado.';
        repintarContatos(contaId);
      });
    };

    botao.addEventListener('click', function () {
      const contaId = contaDoFormulario(dlg, op);
      if (!contaId) { aviso.textContent = 'Escolha a empresa primeiro.'; return; }
      const texto = textoDaTarefa(dlg);
      if (texto.length < 12) {
        aviso.textContent = 'Escreva na descrição, ou anexe o arquivo com os dados.';
        return;
      }

      if (!comIA) { mostrar(contaId, [], ''); return; }

      const rotulo = botao.textContent;
      botao.disabled = true;
      botao.textContent = 'Lendo…';
      aviso.textContent = '';

      IA.extrair('pessoas', texto, {
        contatos: Store.contatosDaConta(contaId).map(function (c) { return c.nome; }),
        empresa: (Store.conta(contaId) || {}).nome || ''
      }).then(function (r) {
        botao.disabled = false;
        botao.textContent = rotulo;
        /* Se a IA falhar, a varredura por regra continua valendo: o e-mail
           está no texto de qualquer jeito, e perder o achado porque a função
           publicada é velha seria jogar fora o que não dependia dela. */
        if (r.erro) {
          const recado = /tipo desconhecido/i.test(r.erro)
            ? 'A função assistente ainda não sabe ler pessoas; achei só e-mail e telefone.'
            : 'O assistente falhou (' + r.erro + '); achei só e-mail e telefone.';
          mostrar(contaId, [], recado);
          return;
        }
        mostrar(contaId, (r.contatos || []).filter(function (c) { return c && c.nome; }), '');
      });
    });
  }

  /* ---------- o que o texto carrega, além dos nomes ----------

     A mensagem importada do Linked Helper traz o e-mail e o celular no meio
     da conversa: "Ana Bom dia Sim helcio.moraes@peri.com.br Abraço". Era
     dado que chegava e morria ali — a ficha do contato seguia vazia e o
     vendedor copiava à mão, quando lembrava de abrir a tarefa.

     A varredura é de REGRA, não de IA: e-mail e telefone têm forma, e forma
     se reconhece sem gastar uma chamada nem esperar dois segundos. Vale
     também com o assistente desligado. A IA continua fazendo o que só ela
     faz, que é achar NOME de gente no meio de um texto. */

  const RE_EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
  /* +55 24 99931-6448, (19) 99604-7481, 11 3240-4888, 24999316448. */
  const RE_TELEFONE = /(?:\+?\s*55[\s.-]*)?\(?\d{2}\)?[\s.-]?9?\d{4}[\s.-]?\d{4}/g;

  /* Os DDDs que existem. Sem esta lista um pedaço de CNPJ vira telefone — e
     telefone inventado na ficha é pior do que campo vazio, porque ninguém
     desconfia de um campo preenchido. */
  const DDDS = ('11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 ' +
    '41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 ' +
    '71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99').split(' ');

  function soDigitos(v) { return String(v || '').replace(/\D/g, ''); }

  /* Devolve o telefone escrito como gente escreve, ou '' quando o que foi
     achado não é telefone nenhum. */
  function telefoneValido(bruto) {
    let d = soDigitos(bruto);
    if ((d.length === 12 || d.length === 13) && d.slice(0, 2) === '55') d = d.slice(2);
    if (d.length !== 10 && d.length !== 11) return '';
    if (DDDS.indexOf(d.slice(0, 2)) === -1) return '';
    const resto = d.slice(2);
    /* Celular tem nove dígitos e começa com 9; fixo tem oito e começa de 2 a 5. */
    if (resto.length === 9 && resto[0] !== '9') return '';
    if (resto.length === 8 && '2345'.indexOf(resto[0]) === -1) return '';
    return '(' + d.slice(0, 2) + ') ' + resto.slice(0, resto.length - 4) + '-' + resto.slice(-4);
  }

  /* Acha sem lookbehind, de propósito: a regra "não pode ter dígito colado
     antes nem depois" é o que impede um CNPJ de virar telefone, e nem todo
     navegador que o Alexandre usa tem lookbehind. */
  function acharSoltos(texto, re) {
    const achados = [];
    let m;
    re.lastIndex = 0;
    while ((m = re.exec(texto)) !== null) {
      const antes = texto[m.index - 1] || '';
      const depois = texto[m.index + m[0].length] || '';
      if (!/\d/.test(antes) && !/\d/.test(depois)) achados.push(m[0]);
      if (m.index === re.lastIndex) re.lastIndex++;
    }
    return achados;
  }

  function dadosNoTexto(texto) {
    const t = String(texto || '');
    const emails = [], telefones = [], vistos = {};
    (t.match(RE_EMAIL) || []).forEach(function (e) {
      const limpo = e.toLowerCase().replace(/[.,;:)\]]+$/, '');
      if (!vistos['e' + limpo]) { vistos['e' + limpo] = 1; emails.push(limpo); }
    });
    /* O e-mail sai do texto antes da busca por telefone: "joao2024@x.com.br"
       não pode render um telefone de mentira. */
    const semEmail = t.replace(RE_EMAIL, ' ');
    acharSoltos(semEmail, RE_TELEFONE).forEach(function (n) {
      const bom = telefoneValido(n);
      if (!bom) return;
      const chave = 't' + soDigitos(bom).slice(-8);
      if (!vistos[chave]) { vistos[chave] = 1; telefones.push(bom); }
    });
    return { emails: emails, telefones: telefones };
  }

  function semAcento(v) {
    return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  /* De quem é este e-mail. O endereço costuma dizer: "helcio.moraes@" é o
     Helcio Moraes que já está cadastrado. Dois pedaços do nome batendo é
     certeza; um pedaço só ("ana@") só vale quando existe uma Ana na empresa,
     porque colar o e-mail na Ana errada é um erro que ninguém descobre. */
  function donoDoEmail(email, contatos) {
    const local = semAcento(String(email).split('@')[0]).replace(/\d+/g, '');
    const pedacos = local.split(/[._\-+]+/).filter(function (x) { return x.length >= 3; });
    if (!pedacos.length) return null;
    let melhor = null, pontosDoMelhor = 0, empatados = 0;
    contatos.forEach(function (c) {
      const nome = semAcento(c.nome).split(/\s+/).filter(function (x) { return x.length >= 3; });
      const pontos = pedacos.filter(function (x) { return nome.indexOf(x) !== -1; }).length;
      if (pontos > pontosDoMelhor) { pontosDoMelhor = pontos; melhor = c; empatados = 1; }
      else if (pontos && pontos === pontosDoMelhor) empatados++;
    });
    if (!pontosDoMelhor || empatados > 1) return null;
    return pontosDoMelhor >= 2 || pedacos.length === 1 ? melhor : null;
  }

  const ROTULO_CAMPO = {
    email: 'E-mail profissional', emailPessoal: 'E-mail pessoal',
    telefone: 'WhatsApp', telefoneComercial: 'Telefone comercial'
  };

  /* Onde o achado cabe nesta ficha — e '' quando não cabe: ou o dado já está
     lá, ou os dois campos já estão ocupados por outros. NUNCA sobrescreve. O
     que o vendedor digitou vence o que o robô leu, sempre. */
  function campoLivre(contato, valor, ehEmail) {
    const campos = ehEmail ? ['email', 'emailPessoal'] : ['telefone', 'telefoneComercial'];
    const igual = ehEmail
      ? function (a, b) { return String(a).toLowerCase() === String(b).toLowerCase(); }
      : function (a, b) { return soDigitos(a).slice(-8) === soDigitos(b).slice(-8); };
    let jaTem = false, vago = '';
    campos.forEach(function (nome) {
      const atual = String(contato[nome] || '').trim();
      if (atual && igual(atual, valor)) jaTem = true;
      else if (!atual && !vago) vago = nome;
    });
    return jaTem ? '' : vago;
  }

  /* Cada e-mail e cada telefone do texto, já com o dono e o campo onde
     entra. `motivo` é o que se diz quando não entra em lugar nenhum: o
     vendedor merece saber que o dado foi visto e descartado, em vez de ele
     simplesmente não aparecer. */
  function propostasDoTexto(texto, contaId, contatoId) {
    const achados = dadosNoTexto(texto);
    const contatos = Store.contatosDaConta(contaId);
    const daTarefa = contatoId ? Store.contato(contatoId) : null;
    const lista = [];
    const juntar = function (valor, ehEmail) {
      const dono = ehEmail ? donoDoEmail(valor, contatos) : null;
      const alvo = dono || daTarefa || (contatos.length === 1 ? contatos[0] : null);
      if (!alvo) { lista.push({ valor: valor, ehEmail: ehEmail, contatoId: '', campo: '', motivo: '' }); return; }
      const campo = campoLivre(alvo, valor, ehEmail);
      lista.push({ valor: valor, ehEmail: ehEmail, contatoId: alvo.id, campo: campo,
        motivo: campo ? '' : 'já está na ficha de ' + alvo.nome });
    };
    achados.emails.forEach(function (e) { juntar(e, true); });
    achados.telefones.forEach(function (n) { juntar(n, false); });
    return { propostas: lista, contatos: contatos };
  }

  /* Grava o que foi marcado. O campo é recalculado AGORA e não na montagem:
     entre abrir a caixa e salvar, as pessoas novas foram cadastradas e podem
     já ter trazido o e-mail junto. */
  function aplicarPropostas(escolhidas) {
    let n = 0;
    escolhidas.forEach(function (x) {
      const c = Store.contato(x.contatoId);
      if (!c) return;
      const campo = campoLivre(c, x.valor, x.ehEmail);
      if (!campo) return;
      c[campo] = x.valor;
      n++;
    });
    if (n) Store.salvar();
    return n;
  }

  /* A pessoa confere antes de entrar. O assistente lê bem e erra às vezes, e
     contato errado no CRM não avisa que está errado: fica lá, contando como
     cobertura do grupo comprador que ninguém tem.

     Uma caixa só para as duas coisas — gente nova e ficha para completar.
     Duas confirmações seguidas fazem qualquer pessoa parar de ler na
     segunda, e é justamente a segunda que escreve na ficha. */
  function escolherPessoas(contaId, achados, propostas, contatos, aoTerminar) {
    const gente = achados || [];
    const cabem = (propostas || []).filter(function (x) { return x.campo || !x.contatoId; });
    const sobraram = (propostas || []).filter(function (x) { return !x.campo && x.contatoId; });
    const nomeDaConta = (Store.conta(contaId) || {}).nome || 'a empresa';

    U.formulario('O que achei neste texto', [
      { tipo: 'aviso', rotulo: gente.length
        ? 'Pessoas novas entram como contatos de ' + nomeDaConta + ', sem papel na compra e ' +
          'fora do grupo comprador — quem entra no grupo é quem participa de uma tarefa. ' +
          'E-mail e telefone só preenchem campo VAZIO: nada que você já digitou é sobrescrito.'
        : 'E-mail e telefone só preenchem campo VAZIO: nada que você já digitou é sobrescrito.' },
      { tipo: 'slot', slot: 'pessoas' },
      { tipo: 'slot', slot: 'dados' }
    ], {}, function (d) {
      const escolhidos = gente.filter(function (_, i) { return d['p' + i]; });
      const recusados = [];
      const quantos = criarContatosPropostos(contaId, escolhidos, recusados);
      if (recusados.length) {
        alert('Não cadastrei ' + (recusados.length === 1 ? 'esta pessoa' : 'estas pessoas') + ':\n\n' +
          recusados.map(function (r) {
            return '\u00b7 ' + r.nome + (r.email ? ' (' + r.email + ')' : '') + ' \u2014 ' + r.porque;
          }).join('\n') +
          '\n\nConversar sobre uma empresa não faz ninguém ser dela. Se for engano, ' +
          'cadastre em Contatos \u2192 + Novo contato, escolhendo a empresa certa.');
      }
      /* Depois de criar: o dono escolhido à mão vence o que foi adivinhado,
         e quem ficou sem dono e sem escolha não entra em lugar nenhum. */
      const marcadas = cabem.filter(function (x, i) { return d['d' + i]; });
      const comDono = cabem.map(function (x, i) {
        return d['d' + i] ? Object.assign({}, x, { contatoId: d['q' + i] || x.contatoId }) : null;
      }).filter(function (x) { return x && x.contatoId; });
      const gravados = aplicarPropostas(comDono);
      render();
      if (aoTerminar) aoTerminar(quantos, gravados, marcadas.length - gravados.length);
    }, function (dlg) {
      const alvoP = dlg.querySelector('[data-pessoas]');
      alvoP.innerHTML = gente.length
        ? '<div class="campo"><span>Pessoas para cadastrar</span><div class="lista-multi">' +
          gente.map(function (c, i) {
            const detalhe = [c.cargo, c.area, c.email, c.telefone].filter(Boolean).join(' · ');
            /* O aviso vem ANTES de gravar, e desmarcado. Conversar sobre a
               Suzano não faz ninguém ser da Suzano — e quem descobre isso
               depois já tem a carteira do cliente cheia de colega de casa. */
            const barra = porQueNaoEntra(contaId, c);
            return '<label class="item-multi' + (barra ? ' suspeito' : '') + '">' +
              '<input type="checkbox" name="p' + i + '"' + (barra ? '' : ' checked') + '>' +
              ' <span>' + U.esc(c.nome) +
              (detalhe ? '<em>' + U.esc(detalhe) + '</em>' : '<em>só o nome — complete depois</em>') +
              (barra ? '<em class="atrasado">⚠ ' + U.esc(barra) + '</em>' : '') +
              '</span></label>';
          }).join('') + '</div>' +
          (gente.some(function (c) { return !!porQueNaoEntra(contaId, c); })
            ? '<small class="origem">Os marcados com ⚠ vêm desmarcados e não entram nem se você marcar: ' +
              'o endereço deles diz que são de outro lugar. Para cadastrar mesmo assim, use ' +
              '<strong>Contatos → + Novo contato</strong>, onde você escolhe a empresa.</small>'
            : '') +
          '</div>'
        : '';

      const opcoesDeDono = function (escolhido) {
        return [{ valor: '', rotulo: '— não usar —' }].concat(contatos.map(function (c) {
          return { valor: c.id, rotulo: c.nome };
        })).map(function (o) {
          return '<option value="' + U.esc(o.valor) + '"' +
            (o.valor === escolhido ? ' selected' : '') + '>' + U.esc(o.rotulo) + '</option>';
        }).join('');
      };

      const alvoD = dlg.querySelector('[data-dados]');
      alvoD.innerHTML = (cabem.length
        ? '<div class="campo"><span>E-mail e telefone para a ficha</span><div class="lista-multi">' +
          cabem.map(function (x, i) {
            const dono = x.contatoId ? Store.contato(x.contatoId) : null;
            const campo = ROTULO_CAMPO[x.campo] || (x.ehEmail ? 'E-mail' : 'Telefone');
            return '<label class="item-multi"><input type="checkbox" name="d' + i + '"' +
              (dono ? ' checked' : '') + '> <span><strong>' + U.esc(x.valor) + '</strong>' +
              '<em>' + U.esc(campo) + ' de ' +
              (dono ? U.esc(dono.nome) : 'quem?') + '</em></span></label>' +
              (dono
                ? '<input type="hidden" name="q' + i + '" value="' + U.esc(x.contatoId) + '">'
                : '<select name="q' + i + '" class="dono-do-achado">' + opcoesDeDono('') + '</select>');
          }).join('') + '</div></div>'
        : '') +
        (sobraram.length
          ? '<p class="tiny muted">' + sobraram.length +
            (sobraram.length === 1 ? ' dado do texto já estava na ficha: ' : ' dados do texto já estavam na ficha: ') +
            U.esc(sobraram.map(function (x) { return x.valor; }).join(', ')) + '.</p>'
          : '') +
        (!gente.length && !cabem.length && !sobraram.length
          ? '<p class="nota-form">Não achei pessoa, e-mail nem telefone neste texto.</p>'
          : '');
    });
  }

  /* Uma leitura por negócio de cada vez, e vale a última: arrastar três
     colunas seguidas pede três leituras, e as duas primeiras já não
     interessam quando a terceira chega. */
  const leituraDaEtapa = {};
  let numeroDaLeitura = 0;

  /* O que faz o plano mudar: a etapa, as oito notas e o grupo comprador. A
     contagem de eventos não entra de propósito — mudar de etapa já escreve um
     evento, então ela nunca bateria com ela mesma e o plano guardado nunca
     serviria para nada. Arrastar para a coluna errada e voltar deixou de
     custar duas leituras. */
  function assinaturaDaEtapa(op, etapa) {
    const dims = op.dims || {};
    const notas = P.DIMENSOES.map(function (d) { return dims[d.id] || 0; }).join('');
    return etapa + '|' + notas + '|' + ((op.stakeholders || []).length) + (global.IADMultiPipeline?.isCustom(op)?'|'+op.pipelineId+'|'+op.etapaId:'');
  }

  function lerEtapaAoFundo(opId, etapa) {
    const op = Store.oportunidade(opId);
    if (!op) return;
    const assinatura = assinaturaDaEtapa(op, etapa);
    const guardado = V.planoGuardado(opId, assinatura);
    if (guardado) { mostrarPlanoDaEtapa(op, etapa, guardado); return; }

    const meu = ++numeroDaLeitura;
    leituraDaEtapa[opId] = meu;
    V.marcarLendo(opId, true);

    IA.planoDaOportunidade(op, E.resumo(op), etapa).then(function (plano) {
      if (leituraDaEtapa[opId] !== meu) return;      /* chegou uma mais nova */
      delete leituraDaEtapa[opId];
      V.marcarLendo(opId, false);
      const atual = Store.oportunidade(opId);
      if (!plano || !atual) { render(); return; }
      V.definirPlano(opId, plano, assinatura);
      mostrarPlanoDaEtapa(atual, etapa, plano);
    }).catch(function () {
      delete leituraDaEtapa[opId];
      V.marcarLendo(opId, false);
      render();
    });
  }

  /* Se a pessoa abriu outra janela enquanto a IA lia, o plano não sobe por
     cima do que ela está fazendo: fica guardado no negócio, no bloco
     "Próximos passos" do cockpit. */
  function mostrarPlanoDaEtapa(op, etapa, plano) {
    if (document.querySelector('dialog[open]')) { render(); return; }
    const janela = document.createElement('dialog');
    janela.className = 'revisao-ia';
    janela.innerHTML = '<form method="dialog"><div class="corpo">' +
      '<h2>O que a etapa ' + U.esc(etapa) + ' exige</h2>' +
      '<p class="small muted">Etapa mudou. Estas decisões ainda não acompanham.</p>' +
      V.planoDaIA(op, plano) +
      '</div><div class="rodape">' +
      '<button class="btn" value="ok" type="submit">Entendi</button>' +
      '</div></form>';
    document.body.appendChild(janela);
    janela.addEventListener('close', function () { janela.remove(); render(); });
    janela.showModal();
  }

  /* O texto dos documentos, cada um com a sua cota. Sem repartir, cinco
     dossiês viram um só cortado no fim e os últimos somem inteiros. */
  function textoDosDocumentos(docs) {
    const comTexto = (docs || []).filter(function (d) { return d.texto; });
    if (!comTexto.length) return '';
    const cota = Math.floor(40000 / comTexto.length);
    return comTexto.map(function (d) {
      const t = d.texto.length > cota ? d.texto.slice(0, cota) + '\n[…]' : d.texto;
      return '=== ' + d.nome + ' ===\n' + t;
    }).join('\n\n');
  }

  /* Marcar "Já foi feita" e salvar conclui a tarefa ali mesmo: grava, manda a
     IA ler o que foi anexado e volta para o negócio. Abrir outra tela para
     perguntar a data, o canal e os documentos era pedir de novo o que já
     estava preenchido na tela anterior.

     Quem quiser colar uma ata, responder as quatro perguntas do fim de
     reunião ou registrar o próximo passo combinado usa Concluir, na lista de
     tarefas — essa tela existe para isso e continua igual. */
  function concluirDaEdicao(op, tarefaId, d, docs) {
    concluirComOQueAconteceu(op, tarefaId, {
      feitaEm: Store.hoje(),
      tipo: d.tipo,
      relato: textoDosDocumentos(docs),
      evidenciaDireta: 'nao'
    }, docs, d.decisaoAlvo || '');
  }

  function concluirComOQueAconteceu(op, tarefaId, d, docs, dimensaoAlvo, aoTerminar) {
    const quando = d.feitaEm || Store.hoje();
    const temRelato = !!(d.relato && d.relato.length >= 60);

    Store.concluirTarefa(tarefaId, quando, temRelato);
    /* O contexto da tarefa viaja junto até a leitura. A IA lia a ata sem saber
       que aquilo era "Visita com a Aline Prado mirando Impacto" — e essa é
       exatamente a informação que separa uma leitura genérica de uma leitura
       que sabe o que procurar. */
    const oQueEra = Store.tarefa(tarefaId);
    const comQuem = oQueEra && oQueEra.contatoId ? Store.contato(oQueEra.contatoId) : null;
    tarefaEmCurso = {
      tarefaId: tarefaId,
      tipoTarefa: d.tipo || '',
      titulo: oQueEra ? oQueEra.titulo : '',
      descricao: oQueEra ? (oQueEra.descricao || '') : '',
      decisaoAlvo: dimensaoAlvo || '',
      contato: comQuem ? comQuem.nome + (comQuem.cargo ? ' — ' + comQuem.cargo : '') : '',
      quando: quando
    };
    const encerrar = function () {
      tarefaEmCurso = null;
      if (aoTerminar) aoTerminar();
    };

    /* As perguntas entram antes da leitura da ata: assim a releitura das oito
       — que acontece no fim — já enxerga as evidências que elas produziram. */
    const respondidas = gravarPerguntasDoFim(op, d, quando);
    registrarFechamento(op, d, temRelato ? null : docs);

    const depois = function () {
      if (d.evidenciaDireta === 'sim') {
        App.novaEvidencia(op.id, null, dimensaoAlvo, { canal: d.tipo, data: quando }, encerrar);
        return;
      }
      encerrar();
    };

    if (temRelato) {
      /* processarReuniao anexa os documentos, aplica as evidências e relê as
         oito. A evidência direta espera o fim disso para não abrir por cima. */
      App.processarReuniao(op.id, d.relato, true, docs, depois);
      return;
    }
    if (d.relato) {
      alert('Texto curto demais para eu separar evidências. A tarefa, os documentos e o resto foram gravados.');
    }
    render();
    if (respondidas) { relerAsOito(op.id, '', { evidencias: respondidas }, depois); return; }
    depois();
  }

  /* As quatro perguntas fechadas do fim de reunião. Cada "sim" vira evidência
     do cliente na dimensão da pergunta — sem digitação, que é o ponto: quem
     acabou a visita responde quatro selects, não escreve uma ata.

     A nota não sobe aqui de propósito. Evidência é o que aconteceu; nota é
     quanto a decisão amadureceu, e continua sendo escolha de quem esteve lá. */
  function gravarPerguntasDoFim(op, d, quando) {
    let n = 0;
    P.FECHAMENTO_REUNIAO.forEach(function (q) {
      if (d['q_' + q.id] !== 'sim') return;
      Store.registrarEvento(op.id, {
        tipo: 'decision', titulo: q.evidencia, dimensao: q.id,
        forca: q.forca, canal: d.tipo || 'Reunião', data: quando || Store.hoje()
      });
      n++;
    });
    return n;
  }

  /* Com evidência nova gravada, as oito são relidas sobre o retrato
     atualizado. Vale para a ata e vale para as quatro perguntas: sem isto, o
     caminho sem digitação gravava a evidência e deixava o índice parado —
     e quem respondeu "sim, entrou alguém novo" vai olhar o mapa esperando
     ver Stakeholders andar. */
  function relerAsOito(opId, textoExtra, jaFeito, depois) {
    const base = jaFeito || {};
    const atual = Store.oportunidade(opId);
    if (!IA.disponivel() || !atual) {
      if (base.evidencias || base.pessoas) mostrarResumo(opId, base, [], [], depois);
      else if (depois) depois();
      return;
    }
    IA.sugerirNotas(atual, E.resumo(atual), textoExtra || '').then(function (resp) {
      const decisoes = (resp && resp.decisoes) || [];
      const mudancas = aplicarNotasDaIA(opId, decisoes);
      render();
      /* Falhar na releitura não apaga o que já entrou: as evidências e o que
         mudou no negócio estão gravados, e é isso que o resumo mostra — com o
         motivo da releitura não ter acontecido. */
      mostrarResumo(opId, base, mudancas, decisoes, depois,
        (resp && resp.erro) ? resp.erro : '');
    });
  }

  /* O que o material disse sobre o NEGÓCIO: valor, etapa, previsão,
     concorrentes. Uma proposta anexada tem o preço lá dentro — deixar o
     vendedor redigitar isso é pedir que o pipeline do dono da empresa fique
     desatualizado, que era exatamente o caso.

     Duas travas, o mesmo espírito das notas:

     · a etapa só AVANÇA. Uma ata que menciona a proposta enviada não pode
       jogar de volta para Prospecção um negócio que já está em Validação;
     · nada entra sem o trecho literal que sustenta — o servidor já descarta
       valor e etapa sem citação.

     E avançar para Proposta NÃO é passar por cima do Proposal Gate: o gate
     continua gritando "0% de prontidão" no cockpit, que é o sinal útil. Ele
     existe para dizer que a proposta foi precoce, não para impedir o app de
     registrar que ela existe. */
  /* Completar o que está em branco, e só isso. A regra vale para a empresa e
     para as pessoas, e é o que torna seguro deixar a IA escrever na ficha:
     ela preenche buraco, nunca corrige quem digitou. Devolve se mexeu. */
  function completarEmBranco(registro, novos) {
    let mexeu = false;
    Object.keys(novos || {}).forEach(function (k) {
      const valor = novos[k];
      if (!valor) return;
      if (registro[k] && String(registro[k]).trim()) return;
      registro[k] = valor;
      mexeu = true;
    });
    return mexeu;
  }

  /* A ficha da empresa, alimentada pelo que a reunião revelou. Uma ata de
     uma hora costuma dizer quantas plantas o cliente tem, onde ficam, o que
     ele produz e o que ele precisa resolver — e tudo isso ia embora com o
     texto. Agora fica na conta, que é onde a próxima pessoa vai procurar. */
  function aplicarFichaDaEmpresa(contaId, ficha) {
    const conta = Store.conta(contaId);
    if (!conta || !ficha) return [];
    const antes = {};
    Object.keys(ficha).forEach(function (k) { antes[k] = conta[k]; });
    if (!completarEmBranco(conta, ficha)) return [];
    Store.salvar();
    const ROTULO = { descricao: 'O que a empresa faz', necessidades: 'Necessidades',
      porte: 'Porte', cidade: 'Cidade', uf: 'UF', site: 'Site',
      telefone: 'Telefone', cnpj: 'CNPJ' };
    return Object.keys(ficha).filter(function (k) {
      return !antes[k] && conta[k];
    }).map(function (k) {
      return { campo: ROTULO[k] || k, de: 'em branco',
        para: String(conta[k]).slice(0, 120), trecho: '' };
    });
  }

  function aplicarNegocioDaIA(opId, negocio) {
    const n = negocio || {};
    const op = Store.oportunidade(opId);
    if (!op) return [];
    const mudancas = [];
    const alteracoes = {};

    if (n.valor > 0 && n.valor !== op.valor) {
      alteracoes.valor = n.valor;
      mudancas.push({ campo: 'Valor', de: U.moeda(op.valor || 0), para: U.moeda(n.valor),
        trecho: n.valorFrase || '' });
    }

    if (n.etapa && n.etapa !== op.etapa) {
      const ordem = P.ETAPAS.indexOf(n.etapa);
      const atual = P.ETAPAS.indexOf(op.etapa);
      if (ordem > atual && (!global.IADMultiPipeline?.isCustom(op)||global.IADMultiPipeline.destino(op,n.etapa))) {
        alteracoes.etapa = n.etapa;
        mudancas.push({ campo: 'Etapa no CRM', de: op.etapa, para: n.etapa,
          trecho: n.etapaFrase || '' });
      }
    }

    if (n.previsao && n.previsao !== op.fechamentoPrevisto) {
      alteracoes.fechamentoPrevisto = n.previsao;
      mudancas.push({ campo: 'Fechamento previsto',
        de: op.fechamentoPrevisto ? U.data(op.fechamentoPrevisto) : 'sem data',
        para: U.data(n.previsao), trecho: '' });
    }

    /* Concorrente novo soma ao que já estava: quem apareceu antes não some. */
    if (n.concorrentes) {
      const tem = String(op.concorrentes || '').toLowerCase();
      const novos = String(n.concorrentes).split(/[,;]/).map(function (x) { return x.trim(); })
        .filter(function (x) { return x && tem.indexOf(x.toLowerCase()) === -1; });
      if (novos.length) {
        alteracoes.concorrentes = [op.concorrentes, novos.join(', ')].filter(Boolean).join(', ');
        mudancas.push({ campo: 'Concorrentes', de: op.concorrentes || 'nenhum',
          para: alteracoes.concorrentes, trecho: '' });
      }
    }

    if (Object.keys(alteracoes).length) Store.atualizarOportunidade(opId, alteracoes);
    return mudancas;
  }

  /* Aplica as notas propostas. Duas travas, e as duas são do motor, não da
     tela: o degrau cai até onde a evidência sustenta — 3 pede confirmada, 4
     pede documentada —; e nota nunca desce sozinha — a IA relê o mesmo retrato a cada tarefa e propor 0
     para uma decisão que alguém pontuou à mão apagaria esse trabalho sem
     ninguém ver. Devolve o que mudou, para o relatório. */
  /* Qual tarefa está sendo concluída agora. A releitura das oito acontece duas
     ou três chamadas adiante — depois de anexar documentos e de a IA responder
     —, e o caminho entre aqui e lá é uma cadeia de callbacks com assinaturas
     que outras telas também usam. Em vez de alargar todas elas, o fluxo (que é
     modal, um de cada vez) deixa a origem anotada aqui e limpa no fim. */
  let tarefaEmCurso = null;

  function aplicarNotasDaIA(opId, decisoes) {
    const mudancas = [];
    (decisoes || []).forEach(function (proposta) {
      const d = P.DIMENSOES.filter(function (x) { return x.id === proposta.dimensao; })[0];
      if (!d) return;
      const alvo = Store.oportunidade(opId);
      const atual = alvo.dims[d.id] || 0;
      const pedida = Number(proposta.nota);
      if (!(pedida >= 0 && pedida <= P.NOTA_MAXIMA)) return;

      /* O teto era 2 — a nota máxima da régua velha —, então toda proposta de
         3 ou 4 vinha do servidor e era jogada fora aqui, em silêncio. A tela
         mostrava "8 em branco" depois de uma leitura que tinha funcionado. */
      const permitida = E.degrauPermitido(alvo, d.id, pedida);
      const travada = permitida < pedida;
      if (permitida <= atual) return;                        /* só sobe */

      Store.pontuar(opId, d.id, permitida, 'Lido pelo assistente na conclusão da tarefa', tarefaEmCurso);
      mudancas.push({ nome: d.nome, de: atual, para: permitida,
        travada: travada, porque: proposta.porque || '', trecho: proposta.trecho || '' });
    });
    return mudancas;
  }

  /* O relatório do que entrou. Não é uma tela de conferência: não há nada
     para marcar. Fica a porta de ajuste, para quem discordar. */
  function mostrarResumo(opId, base, mudancas, decisoes, depois, erroDaReleitura) {
    const op = Store.oportunidade(opId);
    const mexeuNoNegocio = (base.negocio || []).length + (base.empresa || []).length + (base.completados || 0);
    if (!op || (!base.evidencias && !base.pessoas && !mudancas.length && !mexeuNoNegocio && !erroDaReleitura)) {
      if (depois) depois();
      return;
    }
    const dlg = document.createElement('dialog');
    dlg.className = 'revisao-ia';
    dlg.innerHTML = V.resumoDaLeitura(op, base, mudancas, erroDaReleitura);
    document.body.appendChild(dlg);
    dlg.addEventListener('close', function () {
      const escolha = dlg.returnValue;
      dlg.remove();
      /* Quando a releitura falhou não há proposta nenhuma para ajustar: abrir
         a tela das oito ali mostrava "0 → 0" nas oito e "Gravar as notas" não
         gravava nada — um beco sem saída que parecia defeito. O botão passa a
         ser "Tentar de novo", que é o que a pessoa quer. */
      if (escolha === 'tentar') { relerAsOito(opId, '', {}, depois); return; }
      /* Discordar é a única coisa que ainda pede um clique — e é a tela que
         já existia, com as oito e o motivo de cada uma. */
      if (escolha === 'ajustar') { App.revisarNotas(opId, decisoes || []); return; }
      if (depois) depois();
    });
    dlg.showModal();
  }

  /* O que a pessoa acabou de informar ao fechar uma tarefa — o compromisso e
     os documentos — não depende da IA e grava primeiro. Se o assistente
     estiver fora do ar, ou o texto for curto demais, isto já está salvo. */
  function registrarFechamento(op, d, docs) {
    if (d.compromissoData) {
      Store.registrarEvento(op.id, {
        tipo: 'activity', titulo: 'Próximo passo combinado', canal: 'Reunião',
        data: d.feitaEm || Store.hoje(),
        compromisso: {
          texto: d.compromissoTexto || 'Próximo passo combinado',
          data: d.compromissoData, dono: d.compromissoDono || 'cliente'
        }
      });
    }
    anexarAoRegistro(docs, { oportunidadeId: op.id, contaId: op.contaId,
      tarefaId: tarefaEmCurso ? tarefaEmCurso.tarefaId : null,
      categoria: 'Ata de reunião' });
  }

  /* O que foi carregado para a IA ler fica anexado ao registro. É o que o
     vendedor espera: ele carregou a proposta uma vez, ela tem de continuar
     ali. Falhar aqui não desfaz o cadastro — o registro já está salvo, e
     perder o anexo é menos grave do que perder a empresa. */
  /* Os anexos que esta tarefa já tem, dentro do próprio formulário. Abre
     cada um e permite tirar o errado sem sair da tela.

     Os antigos — anexados antes de o arquivo conhecer a tarefa — não aparecem
     aqui, e não some com eles: estão na aba Arquivos do negócio, que é onde
     documento mora. A linha embaixo diz isso, porque “não aparece” sem
     explicação é a mesma sensação de perda que criou este conserto. */
  function pintarAnexosDaTarefa(dlg, tarefaId, soLeitura) {
    const alvo = dlg.querySelector('[data-anexos-da-tarefa]');
    if (!alvo || !Arq.disponivel()) return;

    const pintar = function () {
      Arq.listar({ tarefaId: tarefaId }).then(function (lista) {
        if (!dlg.isConnected) return;
        /* Em Visualizar não há ✕: a ficha existe para ler sem risco de
           estragar. Quem quer tirar um anexo passa por Editar, de propósito. */
        alvo.innerHTML = '<div class="campo"><span>Anexos desta tarefa</span>' +
          (lista.length
            ? '<div class="anexos-ia">' + lista.map(function (a) {
                return '<span class="anexo"><button type="button" class="link" data-abrir="' +
                  U.esc(a.id) + '">' + U.esc(a.nome) + '</button>' +
                  (soLeitura ? '' : '<button type="button" class="sai" data-tirar="' + U.esc(a.id) +
                  '" aria-label="Tirar este anexo">\u2715</button>') + '</span>';
              }).join('') + '</div>'
            : '<small class="origem">' + (soLeitura
                ? 'Nenhum arquivo nesta tarefa.'
                : 'Nenhum ainda. Os que voc\u00ea escolher acima entram ao salvar \u2014 ' +
                  'e tamb\u00e9m ficam na aba <strong>Arquivos</strong> do neg\u00f3cio.') + '</small>') +
          '</div>';

        alvo.querySelectorAll('[data-abrir]').forEach(function (b) {
          b.addEventListener('click', function () { Arq.abrir(b.dataset.abrir); });
        });
        alvo.querySelectorAll('[data-tirar]').forEach(function (b) {
          b.addEventListener('click', function () {
            if (!U.confirmar('Tirar este anexo? Ele sai tamb\u00e9m da aba Arquivos do neg\u00f3cio.')) return;
            Arq.excluir(b.dataset.tirar).then(pintar);
          });
        });
      });
    };
    pintar();
  }

  /* A tarefa inteira, sem poder estragá-la.

     Antes só havia "Editar", e ler o que veio do Linked Helper obrigava a
     abrir o formulário de edição: sete campos editáveis para ver duas linhas
     de conversa, com o risco de salvar sem querer alguma coisa que se mexeu
     por engano. A descrição aparecia recortada em duas linhas, com barra de
     rolagem — que é onde estão o e-mail e o celular que o cliente mandou.

     Aqui a descrição vem inteira, e a ficha de quem é vem junto: o telefone
     e o e-mail do contato ficam a um clique de distância em vez de dois. */
  function verTarefa(id) {
    const t = Store.tarefa(id);
    if (!t) return;
    const op = t.oportunidadeId ? Store.oportunidade(t.oportunidadeId) : null;
    const conta = op ? Store.conta(op.contaId) : null;
    const contato = t.contatoId ? Store.contato(t.contatoId) : null;
    const dono = t.donoId ? (A.usuarios().filter(function (u) { return u.id === t.donoId; })[0] || null) : null;
    const dim = P.DIMENSOES.filter(function (x) { return x.id === t.decisaoAlvo; })[0];
    const aberta = t.status === 'aberta';
    const atrasada = aberta && t.vencimento < Store.hoje();
    const situacao = aberta
      ? (atrasada ? 'Atrasada' : 'A fazer')
      : (t.semRegistro ? 'Concluída sem relato' : 'Concluída');

    const zap = contato ? paraWhatsapp(contato.telefone) : '';
    const corpo = corpoDaFicha([
      linhaDaFicha('Situação', situacao),
      linhaDaFicha('Canal', t.tipo),
      linhaDaFicha(aberta ? 'Vence em' : 'Concluída em',
        U.data(aberta ? t.vencimento : (t.concluidaEm || t.vencimento)) + (t.hora ? ' às ' + t.hora : '')),
      linhaDaFicha('Adiamentos', t.adiamentos ? String(t.adiamentos) : ''),
      linhaDaFicha('Responsável', dono ? dono.nome : ''),
      linhaDaFicha('Empresa', conta ? conta.nome : ''),
      linhaDaFicha('Negociação', op ? op.titulo : ''),
      linhaDaFicha('Com quem', contato ? contato.nome + (contato.cargo ? ' — ' + contato.cargo : '') : ''),
      contato ? linhaDaFicha('WhatsApp', contato.telefone, zap ? 'https://wa.me/' + zap : '') : '',
      contato ? linhaDaFicha('Telefone comercial', contato.telefoneComercial,
        contato.telefoneComercial ? 'tel:' + String(contato.telefoneComercial).replace(/[^\d+]/g, '') : '') : '',
      contato ? linhaDaFicha('E-mail', contato.email, contato.email ? 'mailto:' + contato.email : '') : '',
      contato ? linhaDaFicha('E-mail pessoal', contato.emailPessoal,
        contato.emailPessoal ? 'mailto:' + contato.emailPessoal : '') : '',
      linhaDaFicha('Decisão que pretende provocar', dim ? dim.nome : '')
    ], 'Esta tarefa não tem nada além do assunto.') +
      (t.descricao
        ? '<div class="campo" style="margin-top:12px"><span>O que estava combinado</span>' +
          '<pre class="texto-tarefa">' + U.esc(t.descricao) + '</pre></div>'
        : '') +
      '<div data-anexos-da-tarefa></div>';

    const acoes = (aberta && op
      ? '<button class="btn ghost" type="button" data-concluir>Concluir</button>'
      : '') +
      '<button class="btn ghost" type="button" data-editar>Editar</button>';

    const dlg = U.ficha(t.titulo || 'Tarefa', corpo, acoes);
    pintarAnexosDaTarefa(dlg, id, true);
    const ligar = function (marca, acao) {
      const b = dlg.querySelector('[data-' + marca + ']');
      if (b) b.addEventListener('click', function () { dlg.close(); acao(); });
    };
    ligar('concluir', function () { App.concluirComRelato(op.id, id); });
    ligar('editar', function () { App.editarTarefa(id); });
  }

  /* A categoria sugerida pelo NOME do arquivo.

     É pista, não fato: ninguém sabe o que tem dentro de um .docx pelo nome
     dele. Por isso o que sai daqui aparece escolhido num campo editável, e
     não gravado. O que não bate com nada vira "Outro" — chutar "Proposta"
     porque o arquivo tem a palavra "projeto" seria piorar a organização que
     esta tela existe para dar.

     A ordem importa: "Checklist_Precificacao" tem as duas palavras, e
     precificação diz mais sobre o documento do que checklist. */
  const PISTAS_DE_CATEGORIA = [
    [/\b(ata|reuni[aã]o|meeting|memoria\s*de\s*reuni)/i, 'Ata de reunião'],
    [/(proposta|proposal|or[çc]amento|precifica|pricing|cota[çc][aã]o)/i, 'Proposta'],
    [/(contrato|contract|aditivo|minuta|acordo)/i, 'Contrato'],
    [/(crit[ée]rio|checklist|escopo|requisito|edital|especifica|question[áa]rio|diagn[óo]stico|rfp|rfq)/i, 'Critérios de avaliação'],
    [/(business\s*case|payback|\broi\b|viabilidade|retorno)/i, 'Business case'],
    [/(refer[êe]ncia|depoimento|success\s*case|\bcase\b)/i, 'Referência / case'],
    [/(levantamento|consumo|medi[çc][aã]o|laudo|an[áa]lise\s*laborat|invent[áa]rio)/i, 'Dados do cliente']
  ];

  function categoriaPeloNome(nome) {
    const n = String(nome || '');
    for (let i = 0; i < PISTAS_DE_CATEGORIA.length; i++) {
      if (PISTAS_DE_CATEGORIA[i][0].test(n)) return PISTAS_DE_CATEGORIA[i][1];
    }
    return 'Outro';
  }

  /* Uma pergunta por arquivo, num formulário só. A dimensão fica no fim e
     vale para todos os que vieram do cliente: perguntar a dimensão de cada um
     seria um terceiro campo por linha, e com dez arquivos ninguém responde
     trinta campos — responde o primeiro e aceita o resto como veio, que é
     pior do que uma resposta só, consciente. */
  /* ---------- O QUADRO FINANCEIRO: ler os arquivos e montar ----------

     A ordem importa e é esta: ler TUDO primeiro, no aparelho, e só então
     mandar o texto junto numa chamada só.

     Uma chamada por arquivo seria mais simples de escrever e daria um quadro
     pior: o escopo está no .docx e o preço está no .xlsx, e é justamente o
     cruzamento dos dois que diz quanto custa o que foi prometido. Dois
     pedidos separados devolveriam dois meios-quadros que ninguém junta. */
  /* Toda edição acontece DENTRO da versão aberta. Quem chama continua
     recebendo um quadro e mexendo nele como antes — a pasta de versões é
     invisível daqui para dentro, e foi assim de propósito: a alternativa era
     reescrever os quinze comandos da tela para falarem de pasta. */
  function mexerNoQuadro(opId, mudar, mexerNaPasta) {
    const Q = global.IADQuadro;
    const op = Store.oportunidade(opId);
    if (!op || !Q) return;
    const pasta = JSON.parse(JSON.stringify(Q.daPasta(op.quadro)));
    if (mexerNaPasta) mexerNaPasta(pasta);
    else {
      const v = pasta.versoes.filter(function (x) { return x.id === pasta.ativa; })[0];
      if (!v) return;
      mudar(v);
    }
    Store.atualizarOportunidade(opId, { quadro: pasta });
    render();
  }

  /* O recado da leitura. `recadoNuvem` escreve num elemento que só existe na
     tela de Configuração: chamado daqui ele não falha, não avisa e não
     aparece — que é a pior das três. Este escreve onde a aba está. */
  function estadoDoQuadro(texto) {
    const alvo = document.getElementById('quadro-estado');
    if (!alvo) return;
    alvo.innerHTML = texto
      ? '<div class="faixa-delta" style="margin-top:10px">' + U.esc(texto) + '</div>' : '';
  }

  function lerParaOQuadro(opId, arquivos) {
    const Q = global.IADQuadro;
    const op = Store.oportunidade(opId);
    if (!op || !Q) return;
    if (!global.IADDocumentos) {
      estadoDoQuadro('Preparando o leitor de documentos do aplicativo…');
      return carregarOpcional('IADDocumentos','documentos.js').then(function () {
        return lerParaOQuadro(opId, arquivos);
      }, function (e) {
        estadoDoQuadro('');
        alert('Não foi possível iniciar a leitura. Os anexos não foram alterados. ' +
          ((e && e.message) || 'Tente novamente.'));
      });
    }
    const D = global.IADDocumentos;
    const conta = op.contaId ? Store.conta(op.contaId) : null;
    definirAviso('');
    /* O balão de progresso só nasce quando a IA é chamada. A leitura dos
       arquivos acontece antes dele e pode demorar num .xlsx grande, então
       esta linha é o que impede a tela de parecer travada no intervalo. */
    estadoDoQuadro('Lendo ' + arquivos.length + ' arquivo(s) neste aparelho…');

    D.lerVarios(arquivos).then(function (lidos) {
      const bons = lidos.filter(function (d) { return d.texto && !d.erro; });
      const ruins = lidos.filter(function (d) { return !d.texto || d.erro; });

      if (!bons.length) {
        estadoDoQuadro('');
        alert('Não consegui tirar texto de nenhum arquivo.\n\n' +
          ruins.map(function (d) { return '· ' + d.nome + ': ' + (d.erro || 'veio vazio'); }).join('\n'));
        return;
      }

      /* Cada arquivo entra com o nome na frente. É o que permite à IA dizer
         "planilha Precificação, aba Premissas" na origem de cada número — e a
         origem é o que faz o vendedor conferir em vez de refazer.

         Quem monta é o `juntarDocumentos`, e não um `join`: quando o material
         passa do que cabe num pedido, ele reparte proporcionalmente entre os
         arquivos e entre as abas de cada planilha, em vez de cortar o fim —
         que é onde, numa planilha de precificação, moram as premissas. */
      const junto = Q.juntarDocumentos(bons, 88000);
      const texto = junto.texto;

      const contexto = {
        empresa: conta ? conta.nome : '',
        segmento: conta ? (conta.segmento || '') : '',
        negocio: op.titulo || '',
        arquivos: bons.map(function (d) { return d.nome; })
      };

      return global.IADIA.quadroDaProposta(texto, contexto,
        bons.length + ' arquivo(s), ' + Math.round(texto.length / 1000) + ' mil letras'
      ).then(function (r) {
        estadoDoQuadro('');
        if (!r || r.erro) {
          alert('Não consegui montar o quadro: ' + ((r && r.erro) || 'erro desconhecido'));
          return;
        }
        const pasta = JSON.parse(JSON.stringify(Q.daPasta(op.quadro)));
        const alvo = pasta.versoes.filter(function (x) { return x.id === pasta.ativa; })[0];
        if (!alvo) { alert('Não achei a proposta aberta.'); return; }
        const base = JSON.parse(JSON.stringify(alvo));
        const q = Q.normalizar(r, base);
        /* A versão conserva a identidade: `normalizar` parte de um quadro
           vazio e copia o que veio da base, e id, nome e data não são campos
           do quadro — são da versão. Sem estas três linhas a aba perderia o
           nome que o vendedor deu e a data em que nasceu. */
        q.id = alvo.id;
        q.nome = alvo.nome;
        q.criadaEm = alvo.criadaEm;
        /* Arquivo que entrou pela metade é dito na tela, junto com o que a IA
           não conseguiu ler. Documento cortado em silêncio é a pior saída
           possível: o quadro parece completo, e quem lê não tem como saber. */
        if (junto.cortados.length) {
          q.duvidas = (q.duvidas || []).concat([
            'Não coube tudo num pedido só, então li uma parte de: ' +
            junto.cortados.join(', ') + '. Se faltar alguma coisa no quadro, ' +
            'leia esse arquivo sozinho, pelo botão + Arquivos.'
          ]);
        }
        /* Os arquivos que já estavam na lista continuam lá: o botão "+
           Arquivos" soma ao quadro, e um quadro que esquece de onde veio
           perde a única coisa que o torna conferível. */
        q.arquivos = (base.arquivos || []).concat(bons.map(function (d) {
          return { nome: d.nome, letras: d.texto.length };
        }));
        pasta.versoes = pasta.versoes.map(function (x) { return x.id === q.id ? q : x; });
        Store.atualizarOportunidade(opId, { quadro: pasta });
        render();

        if (ruins.length) {
          alert('Montei o quadro com ' + bons.length + ' arquivo(s).\n\n' +
            'Não consegui ler:\n' +
            ruins.map(function (d) { return '· ' + d.nome + ': ' + (d.erro || 'veio vazio'); }).join('\n'));
        }
      });
    }).catch(function (e) {
      estadoDoQuadro('');
      alert('Falhou na leitura: ' + ((e && e.message) || 'erro desconhecido'));
    });
  }

  /* A área de soltar. Existe porque o caminho natural de quem tem a proposta
     aberta no Explorer é arrastar, e um app que só aceita clique manda a
     pessoa procurar o arquivo de novo numa janela que ela acabou de fechar. */
  function pintarSoltaQuadro() {
    const caixa = document.getElementById('solta-quadro');
    if (!caixa || caixa.__ligada) return;
    caixa.__ligada = true;
    const opId = caixa.getAttribute('data-op');
    const parar = function (e) { e.preventDefault(); e.stopPropagation(); };
    ['dragenter', 'dragover'].forEach(function (nome) {
      caixa.addEventListener(nome, function (e) { parar(e); caixa.classList.add('em-cima'); });
    });
    ['dragleave', 'drop'].forEach(function (nome) {
      caixa.addEventListener(nome, function (e) { parar(e); caixa.classList.remove('em-cima'); });
    });
    caixa.addEventListener('drop', function (e) {
      const arquivos = Array.prototype.slice.call((e.dataTransfer && e.dataTransfer.files) || []);
      if (arquivos.length) lerParaOQuadro(opId, arquivos);
    });
    caixa.addEventListener('click', function () {
      global.App.lerArquivosDaProposta(opId);
    });
  }

  function perguntarSobreOsAnexos(opId, arquivos) {
    const op = Store.oportunidade(opId);
    const campos = [];
    const valores = {};

    arquivos.forEach(function (a, i) {
      const kb = Math.max(1, Math.round(a.size / 1024));
      campos.push({ tipo: 'secao', rotulo: a.name + '  ·  ' + kb + ' kB' });
      campos.push({ id: 'cat' + i, rotulo: 'Qual decisão destrava', tipo: 'select',
        largura: 'metade', opcoes: P.CATEGORIAS_ARQUIVO });
      campos.push({ id: 'de' + i, rotulo: 'Quem enviou', tipo: 'select', largura: 'metade',
        opcoes: [{ valor: 'nos', rotulo: 'Nós' }, { valor: 'cliente', rotulo: 'O cliente' }] });
      valores['cat' + i] = categoriaPeloNome(a.name);
      valores['de' + i] = 'nos';
    });

    campos.push({ tipo: 'secao', rotulo: 'Para os que vieram do cliente',
      ajuda: 'Documento enviado pelo cliente vira evidência documentada — a mais forte que existe. ' +
        'A dimensão abaixo vale para todos eles, e cada evidência pode ser corrigida depois no histórico.' });
    campos.push({ id: 'dimensao', rotulo: 'Dimensão', tipo: 'select',
      opcoes: P.DIMENSOES.map(function (d) { return { valor: d.id, rotulo: d.nome }; }) });

    const titulo = arquivos.length === 1
      ? 'Anexar “' + arquivos[0].name + '”'
      : 'Anexar ' + arquivos.length + ' documentos';

    U.formulario(titulo, campos, valores, function (d) {
      const falhas = [];
      Promise.all(arquivos.map(function (a, i) {
        return Arq.salvar(a, {
          oportunidadeId: opId, contaId: op ? op.contaId : null,
          categoria: d['cat' + i] || 'Outro', enviadoPor: d['de' + i] || 'nos'
        }).then(function () {
          if (d['de' + i] === 'cliente') {
            Store.registrarEvento(opId, {
              tipo: 'decision', titulo: 'Cliente enviou o documento: ' + a.name,
              dimensao: d.dimensao, forca: 'documentado', canal: 'Documento',
              origemTitulo: a.name
            });
          }
        }, function (e) {
          /* Um arquivo grande demais não pode derrubar os outros nove. O que
             falhou é dito pelo nome, no fim, uma vez só. */
          falhas.push(a.name + ' — ' + ((e && e.message) || 'não consegui guardar'));
        });
      })).then(function () {
        render();
        if (falhas.length) {
          alert('Guardei o que deu. Estes ficaram de fora:\n\n· ' + falhas.join('\n· '));
        }
        convidarALer(opId, arquivos);
      });
    });
  }

  /* O convite para ler vem UMA vez, com todos os legíveis juntos. Perguntar
     arquivo por arquivo seria dez perguntas — e, pior, dez leituras separadas:
     a ata e o levantamento que ela cita só fazem sentido lidos lado a lado,
     que é como o assistente separa as evidências. */
  function convidarALer(opId, arquivos) {
    if (!IA.disponivel()) return;
    if (!global.IADDocumentos) {
      return carregarOpcional('IADDocumentos','documentos.js').then(function () {
        return convidarALer(opId, arquivos);
      }, function (e) {
        alert('Os anexos foram salvos, mas a leitura opcional não iniciou: ' +
          ((e && e.message) || 'Tente novamente.'));
      });
    }
    const D = global.IADDocumentos;
    const legiveis = arquivos.filter(function (a) { return D.aceito(a); });
    if (!legiveis.length) return;

    const quantos = legiveis.length === 1
      ? '“' + legiveis[0].name + '”'
      : 'os ' + legiveis.length + ' documentos legíveis';
    if (!U.confirmar('Quer que eu leia ' + quantos + ' e separe as evidências?')) return;

    Promise.all(legiveis.map(function (a) {
      return D.ler(a).then(function (t) { return { nome: a.name, texto: String(t || '') }; },
        function () { return { nome: a.name, texto: '' }; });
    })).then(function (lidos) {
      const comTexto = lidos.filter(function (x) { return x.texto.length >= 60; });
      if (!comTexto.length) {
        alert('Não consegui tirar texto legível de nenhum deles.');
        return;
      }
      const mudos = lidos.length - comTexto.length;
      if (mudos) {
        alert('Li ' + comTexto.length + ' de ' + lidos.length + '. ' +
          (mudos === 1 ? 'Um arquivo não tinha' : mudos + ' arquivos não tinham') +
          ' texto que eu conseguisse ler — veja o aviso de cada um na aba Arquivos.');
      }
      const junto = comTexto.map(function (x) {
        return '=== ' + x.nome + ' ===\n' + x.texto;
      }).join('\n\n');
      App.processarReuniao(opId, junto, true, [], null);
    });
  }

  function anexarAoRegistro(docs, alvo, aoTerminar) {
    if (!docs || !docs.length || !Arq.disponivel()) {
      if (aoTerminar) aoTerminar({ok:!docs || !docs.length, falhas:[]});
      return;
    }
    /* O `.catch(function () {})` que estava aqui engolia a falha inteira: sem
       espaço no aparelho, ou em aba anônima, o arquivo simplesmente não era
       gravado e o app não dizia nada. Documento que some calado é pior do que
       documento que não entra — no segundo caso a pessoa tenta de novo. */
    const falhas = [];
    Promise.all(docs.filter(function (d) { return d.arquivo; }).map(function (d) {
      return Arq.salvar(d.arquivo, alvo).catch(function (e) {
        falhas.push(d.arquivo.name + ': ' + ((e && e.message) || 'não consegui gravar'));
      });
    })).then(function () {
      if (falhas.length) {
        alert('Não consegui guardar ' + falhas.length + ' anexo(s) neste aparelho:\n\n' +
          falhas.join('\n') + '\n\nO resto foi salvo. Tente de novo, ou guarde o arquivo fora do app.');
      }
      if (aoTerminar) aoTerminar({ok:falhas.length===0, falhas:falhas});
    });
  }

  /* As pessoas que o vendedor marcou na caixa do assistente viram contatos da
     conta. Nascem com papel e influência neutros de propósito: quem decide se
     alguém é o econômico ou o técnico é quem conversou com a pessoa, e chutar
     isso encheria a cobertura do grupo comprador de certeza falsa — que é
     justamente o que este CRM existe para não fazer.

     Repetido não entra: o mesmo dossiê analisado duas vezes não pode duplicar
     a Aline. */
  /* Por que esta pessoa NÃO pode virar contato desta empresa — ou '' quando
     pode.

     O erro que isto conserta, dito pelo próprio Alexandre: "conversar comigo
     sobre a Suzano não significa que a pessoa é da Suzano". A IA lê uma ata ou
     uma conversa que fala da Suzano, encontra seis nomes no texto, e cadastra
     os seis como gente da Suzano — inclusive os colegas de casa que estavam
     discutindo o assunto, e o fornecedor que foi citado.

     O e-mail é a prova, e é a única que não depende de interpretação. Quando
     ele existe, o domínio decide:

       · domínio da CASA      → é colega, não é cliente. Nunca entra.
       · domínio de OUTRA conta da carteira → é de lá, não daqui.
       · domínio gratuito     → não prova nada, então passa: metade dos
                                compradores de verdade usa Gmail, e recusar
                                por isso jogaria fora contato bom.
       · sem e-mail           → passa. É o caso comum, e exigir e-mail para
                                cadastrar alguém emperraria o cadastro. */
  function porQueNaoEntra(contaId, pessoa) {
    const M = global.IADEmail;
    const email = String((pessoa && pessoa.email) || '').trim();
    if (!email || !M || !M.dominio) return '';

    const d = M.dominio(email);
    if (!d) return '';
    if (M.ehDaCasa && M.ehDaCasa(email)) {
      return 'é da sua própria empresa (' + d + ') — colega não é contato de cliente';
    }
    if (M.ehGratuito && M.ehGratuito(d)) return '';

    /* De outra conta da carteira? Só quando o domínio já está amarrado a ela
       por um contato ou pelo site — o mesmo critério do casamento de e-mail. */
    const dona = M.contaDoDominio ? M.contaDoDominio(d) : null;
    if (dona && dona.id !== contaId) {
      return 'o endereço é de ' + dona.nome + ' (' + d + '), não desta empresa';
    }
    return '';
  }

  /* Devolve quantos entraram. Os recusados saem em `recusados`, para a tela
     poder dizer quem ficou de fora e por quê — recusar em silêncio seria
     trocar um erro invisível por outro. */
  function criarContatosPropostos(contaId, pessoas, recusados) {
    if (!contaId || !pessoas || !pessoas.length) return 0;
    const chave = function (t) {
      return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    };
    const existentes = Store.contatosDaConta(contaId).map(function (c) { return chave(c.nome); });
    let n = 0;
    pessoas.forEach(function (p) {
      if (!p || !p.nome || existentes.indexOf(chave(p.nome)) !== -1) return;
      const porque = porQueNaoEntra(contaId, p);
      if (porque) {
        if (recusados) recusados.push({ nome: p.nome, email: p.email || '', porque: porque });
        return;
      }
      Store.criarContato({
        contaId: contaId,
        nome: p.nome,
        cargo: p.cargo || p.area || '',
        email: p.email || '',
        telefone: p.telefone || ''
      });
      existentes.push(chave(p.nome));
      n++;
    });
    return n;
  }

  const NOVA_CONTA = '__nova_empresa__';

  /* A primeira empresa da lista não é um palpite do app: é só quem venceu a
     ordem alfabética. Vinha escolhida de saída, e bastava não mexer no campo
     para o negócio (ou a tarefa) nascer na empresa errada — erro silencioso,
     que só aparece dias depois no pipeline de quem não tem nada com aquilo.
     Campo vazio: escolher custa um clique, desfazer custa meia hora. */
  function opcoesDeEmpresa(contas, comCadastro) {
    const lista = [{ valor: '', rotulo: contas.length
      ? '— escolher a empresa —' : '— nenhuma empresa cadastrada ainda —' }]
      .concat(contas.map(function (c) { return { valor: c.id, rotulo: c.nome }; }));
    return comCadastro
      ? lista.concat([{ valor: NOVA_CONTA, rotulo: '+ Cadastrar nova empresa…' }])
      : lista;
  }
  const AVULSO = '__item_avulso__';

  /* Depois de a IA ler o material, a empresa que ela achou já existe ou não.
     Existindo, escolhemos — o vendedor não precisa procurar num select o nome
     que ele acabou de ver na tela. Não existindo, oferecemos cadastrar junto,
     com a ficha que ela montou. É o gesto único que o vendedor pediu: um
     documento vira negócio, empresa e pessoas de uma vez.

     Oferecemos, não fazemos: a empresa só nasce se a caixa ficar marcada. */
  /* Mostrava cidade, UF, CNPJ e segmento — quatro dos doze campos que a ficha
     pode trazer. Um dossiê que rendeu descrição, necessidades, porte e site
     aparecia na tela como uma linha vazia, e quem lê uma linha vazia conclui
     que a IA não achou nada e que o material foi desperdiçado. Era o
     contrário: estava tudo lá, indo para o banco, sem ninguém saber.

     Agora a tela lista o que vai ser gravado. E quando de fato só veio o nome,
     ela diz isso com todas as letras — "o material não trazia mais nada" é uma
     informação sobre o documento, não um silêncio sobre o aplicativo. */
  const ROTULOS_DA_FICHA = [
    ['razaoSocial', 'razão social'], ['cnpj', 'CNPJ'], ['segmento', 'segmento'],
    ['porte', 'porte'], ['cidade', 'cidade'], ['uf', 'UF'], ['pais', 'país'],
    ['telefone', 'telefone'], ['site', 'site'], ['linkedin', 'LinkedIn'],
    ['descricao', 'descrição'], ['necessidades', 'necessidades']
  ];

  function resumoDaFicha(ficha) {
    const curto = [ficha.cidade, ficha.uf, ficha.segmento, ficha.porte, ficha.cnpj, ficha.site]
      .filter(Boolean).join(' · ');
    const todos = ROTULOS_DA_FICHA
      .filter(function (x) { return String(ficha[x[0]] || '').trim(); })
      .map(function (x) { return x[1]; });
    if (!todos.length) {
      return '<em>Só o nome — o material não trazia mais nada sobre a empresa. ' +
        'Você completa a ficha depois em Contas.</em>';
    }
    const conta = todos.length === 1 ? '1 campo da ficha' : todos.length + ' campos da ficha';
    return '<em>' + U.esc(curto ? curto + ' — ' : '') +
      conta + ': ' + U.esc(todos.join(', ')) + '.</em>';
  }

  /* As pessoas do material entram no campo Contato. A caixa de cima decide
     quem vira contato da EMPRESA; este campo decide quem é o contato DESTE
     negócio — o que entra no grupo comprador. São perguntas diferentes, e
     antes a segunda não tinha como ser respondida numa empresa nova.

     Quem o assistente nomeou como contato principal (`contatoNome`) vem
     escolhido: a escolha é dele, com o material na frente, não nossa. Com
     várias pessoas e nenhuma nomeada, o campo fica vazio de propósito —
     sortear o contato principal é o mesmo erro de nascer na primeira empresa
     da ordem alfabética. */
  function resolverContatoDaIA(dlg, r) {
    const contato = dlg.querySelector('[name="contatoId"]');
    if (!contato) return;

    const chave = function (t) {
      return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().replace(/[^a-z0-9]/g, '');
    };
    const achadas = ((r && r.contatos) || []).slice();
    const campos = (r && r.campos) || {};
    const nomeado = String(campos.contatoNome || '').trim();

    let alvo = -1;
    if (nomeado) {
      achadas.forEach(function (p, i) { if (chave(p.nome) === chave(nomeado)) alvo = i; });
      /* O assistente preenche `contatoNome` e `contatoCargo` desde sempre, e
         esses campos ficam escondidos enquanto ninguém escolhe "cadastrar novo
         contato" — ou seja, a pessoa que ele nomeou era extraída e jogada fora
         sem nada aparecer na tela. Se ela não estiver na lista, entra. */
      if (alvo === -1) {
        achadas.unshift({ nome: nomeado, cargo: campos.contatoCargo || '', email: '', telefone: '' });
        alvo = 0;
      }
    }
    if (alvo === -1 && achadas.length === 1) alvo = 0;

    dlg.pessoasIA = achadas;
    if (dlg.repintarContatos) dlg.repintarContatos();
    if (alvo >= 0) {
      contato.value = PESSOA_IA + alvo;
      /* O `change` à mão: mexer no `value` por código não dispara evento, e é
         o evento que copia nome, cargo e e-mail para os campos e os mostra. */
      contato.dispatchEvent(new Event('change'));
    }
  }

  function resolverEmpresaDaIA(dlg, r, contas) {
    const caixa = dlg.querySelector('[data-empresa-ia]');
    if (!caixa) return;
    const ficha = r.empresa || {};
    const nome = String(ficha.nome || (r.campos && r.campos.empresaNova) || '').trim();
    dlg.empresaNovaIA = null;
    if (!nome) { caixa.innerHTML = ''; return; }

    const chave = function (t) {
      return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().replace(/[^a-z0-9]/g, '');
    };
    const alvo = chave(nome);
    const achada = contas.find(function (c) {
      const k = chave(c.nome);
      return k === alvo || (k.length >= 4 && alvo.length >= 4 && (k.indexOf(alvo) === 0 || alvo.indexOf(k) === 0));
    });

    const sel = dlg.querySelector('[name="contaId"]');
    if (achada) {
      if (sel) sel.value = achada.id;
      caixa.innerHTML = '<p class="achou-empresa">Empresa reconhecida: <strong>' +
        U.esc(achada.nome) + '</strong> — já cadastrada, e já escolhida acima.</p>';
      /* Trocar a empresa por código não dispara `change`, e sem repintar o
         campo Contato continuava listando as pessoas da empresa anterior —
         o negócio nasceria com o contato de outra conta. */
      if (dlg.repintarContatos) dlg.repintarContatos();
      return;
    }

    dlg.empresaNovaIA = Object.assign({}, ficha, { nome: nome });

    /* O select TEM de sair de cima da empresa que estava escolhida. Ele nasce
       na primeira da lista, e sem esta linha a tela dizia "Supermercados Mambo
       ainda não está cadastrada" logo acima de um campo Empresa mostrando
       "Marilan – Marília" — e o negócio nascia na Marilan. Duas afirmações
       contraditórias na mesma tela, e a errada era a que valia. */
    if (sel) sel.value = NOVA_CONTA;

    /* O select TEM de dizer de qual empresa se trata. "+ Cadastrar nova
       empresa…" é o rótulo genérico do menu, e lido num campo já escolhido
       parece tarefa pendente — o vendedor olha e pensa que precisa fazer algo
       ali. Com o nome dentro, o campo afirma o que vai acontecer. */
    const opcaoNova = sel && sel.querySelector('option[value="' + NOVA_CONTA + '"]');
    if (opcaoNova) opcaoNova.textContent = 'Cadastrar ' + nome + ' (empresa nova)';

    caixa.innerHTML = '<label class="empresa-nova-ia">' +
      '<input type="checkbox" checked data-cria-empresa>' +
      '<span><strong>' + U.esc(nome) + '</strong> ainda não está cadastrada — cadastrar junto com o negócio.' +
      resumoDaFicha(ficha) + '</span></label>';
    const marca = caixa.querySelector('[data-cria-empresa]');
    marca.addEventListener('change', function () {
      dlg.empresaNovaIA = marca.checked ? Object.assign({}, ficha, { nome: nome }) : null;
    });
  }

  /* O que já está digitado, para reabrir o formulário sem perder nada. Lê o
     que está na tela, não o que foi passado ao abrir: a pessoa pode ter
     mudado tudo antes de perceber que faltava a empresa. */
  function valoresDoFormulario(dlg, campos) {
    const v = {};
    campos.forEach(function (c) {
      if (!c.id || c.tipo === 'ia') return;
      /* Escolha múltipla não tem [name]: sem esta linha, ir cadastrar a
         empresa no meio do formulário apagava os produtos já marcados. */
      if (c.tipo === 'multi') {
        const caixa = dlg.querySelector('[data-multi="' + c.id + '"]');
        if (!caixa) return;
        const marcados = Array.prototype.filter.call(caixa.querySelectorAll('input[type="checkbox"]'),
          function (x) { return x.checked; }).map(function (x) { return x.value; });
        if (marcados.length) v[c.id] = marcados;
        return;
      }
      const el = dlg.querySelector('[name="' + c.id + '"]');
      /* A escolha "pessoa do material" é um índice numa lista que o formulário
         reaberto não tem mais — guardá-la apontaria para ninguém. O que ela
         produziu (nome, cargo, e-mail) está nos campos ao lado e volta
         inteiro, que é o que importa. */
      if (el && el.value && el.value !== NOVA_CONTA &&
          String(el.value).indexOf(PESSOA_IA) !== 0) v[c.id] = el.value;
    });
    return v;
  }

  function podeMexerEmProduto() {
    if (A.ehGestor()) return true;
    alert('Produtos são do catálogo da empresa — só o gestor cadastra e edita.\n\n' +
      'Contas, contatos e oportunidades você cria normalmente.');
    return false;
  }

  /* ---------- campos reutilizados ---------- */
  /* A unidade vira lista, e a lista guarda o que já estava escrito. Trocar um
     campo livre por um fechado sem cuidar do que existe é o jeito de alguém
     abrir o cadastro e descobrir que a unidade do produto dele sumiu — e não
     tem como saber qual era. Se o valor gravado não estiver na tabela, ele
     entra na lista como está, marcado. */
  function campoDeUnidade(atual) {
    const guardada = String(atual || '').trim();
    const conhecidas = {};
    P.UNIDADES.forEach(function (g) {
      g.opcoes.forEach(function (o) { conhecidas[o.valor] = true; });
    });
    const extra = guardada && !conhecidas[guardada]
      ? [{ grupo: 'O que já estava aqui', opcoes: [{ valor: guardada, rotulo: guardada }] }]
      : [];

    return {
      id: 'unidade', rotulo: 'Unidade', tipo: 'select',
      opcoes: [{ valor: '', rotulo: '— sem unidade —' }].concat(P.UNIDADES).concat(extra),
      dica: 'É o que explica o preço. R$ 35.000 por unidade e R$ 35.000 por hora são propostas muito diferentes. ' +
        'Para valor fechado sem quantidade, use "verba".'
    };
  }

  function camposProduto(produto) {
    return [
      { id: 'nome', rotulo: 'Produto' },
      { id: 'sku', rotulo: 'Código / SKU' },
      { id: 'categoria', rotulo: 'Categoria' },
      campoDeUnidade(produto && produto.unidade),
      { id: 'precoReferencia', rotulo: 'Preço de referência (R$)', tipo: 'moeda',
        dica: 'O preço de tabela. Cada oportunidade congela o valor do dia em que o item entrou, então mexer aqui não reescreve o que já foi negociado.' },
      { id: 'tipoCobranca', rotulo: 'Como se cobra', tipo: 'select',
        opcoes: P.RECORRENCIAS.map(function (r) { return { valor: r.id, rotulo: r.rotulo + ' — ' + r.nota }; }),
        dica: 'É só o padrão que o item traz ao entrar num negócio; lá dentro ele continua editável.' },
      { id: 'descricao', rotulo: 'Descrição', tipo: 'textarea' }
    ];
  }

  /* A conta nasce carimbada com a empresa de quem está trabalhando e com o
     dono — isso o Store já fazia. O que faltava era estar escrito na tela:
     num sistema multiempresa, cadastrar sem saber em qual empresa a coisa vai
     cair é como assinar sem ler. */
  function ondeVaiCair() {
    const N = global.IADNuvem;
    const perfil = N.estado().perfil || {};
    const eu = A.atual() || {};
    const empresa = (perfil.tenants && perfil.tenants.nome) ||
      (Store.tenant && Store.tenant(eu.tenantId) && Store.tenant(eu.tenantId).nome) || '';
    const quem = perfil.nome || eu.nome || '';
    if (!empresa && !quem) return null;
    return { tipo: 'aviso',
      rotulo: 'Vai para ' + (empresa || 'a sua empresa') +
        (quem ? ', no nome de ' + quem : '') + '.' };
  }

  function camposConta() {
    const segmentos = Store.nomesDoCatalogo('segmentos');
    const campos = [
      { id: 'atalhoConta', tipo: 'ia', extrair: 'conta',
        rotulo: 'Cole, dite ou carregue o que você já sabe da empresa',
        placeholder: 'Cole aqui um e-mail, um trecho do site, o perfil do LinkedIn — ou carregue a proposta, a planilha de consumo, o edital. A IA lê tudo junto.',
        /* Prospect, cliente ou ex-cliente é fato comercial nosso — não sai de texto. */
        nunca: ['relacaoAtual'],
        somenteVazios: true, /* IA não reescreve informação cadastral conferida */
        contexto: function () { return IA.contextoDaConta(null); } }
    ];

    const onde = ondeVaiCair();
    if (onde) campos.push(onde);

    return campos.concat([
      { tipo: 'secao', rotulo: 'Identificação' },
      { id: 'nome', rotulo: 'Empresa (nome fantasia)' },
      { id: 'razaoSocial', rotulo: 'Razão social', largura: 'metade' },
      { id: 'cnpj', rotulo: 'CNPJ', largura: 'metade' },

      /* A IA escolhe o segmento de uma lista fechada — a desta empresa. Ela não
         inventa "Alimentos" se "Alimentos" não estiver cadastrado, e é por isso
         que o campo fica vazio em sistema recém-instalado: não há de onde
         escolher. Dizer isso vale mais que explicar a arquitetura. */
      { tipo: 'secao', rotulo: 'Classificação',
        ajuda: segmentos.length
          ? 'A IA escolhe entre os ' + segmentos.length + ' segmentos da sua empresa.'
          : 'Sua empresa ainda não tem segmentos cadastrados — por isso a IA não preenche este campo. Cadastre em Cadastros → Segmentos.' },
      { id: 'segmento', rotulo: 'Segmento', tipo: 'select', largura: 'metade',
        opcoes: [{ valor: '', rotulo: '— sem segmento —' }]
          .concat(segmentos.map(function (n) { return { valor: n, rotulo: n }; })) },
      { id: 'relacaoAtual', rotulo: 'Relação atual', tipo: 'select', largura: 'metade',
        opcoes: P.RELACOES_CONTA },
      /* Setor saiu da ficha: repetia o segmento aos olhos de quem preenche, e
         campo que parece repetido é campo que fica vazio. O setor que o Linked
         Helper traz continua sendo usado — como sinal para a IA escolher o
         segmento, que é onde ele de fato serve, e não como mais uma caixa. */
      { id: 'porte', rotulo: 'Porte (faturamento ou funcionários)', largura: 'metade' },

      { tipo: 'secao', rotulo: 'Endereço do estabelecimento',
        ajuda: 'O CEP pode preencher somente os campos vazios. Rua, número e endereço da unidade devem ser conferidos.' },
      { id: 'cep', rotulo: 'CEP', largura: 'metade', placeholder: '00000-000' },
      { id: 'logradouro', rotulo: 'Rua / Avenida / Logradouro' },
      { id: 'numero', rotulo: 'Número', largura: 'metade' },
      { id: 'complemento', rotulo: 'Complemento', largura: 'metade' },
      { id: 'bairro', rotulo: 'Bairro', largura: 'metade' },
      { id: 'cidade', rotulo: 'Cidade', largura: 'metade' },
      { id: 'uf', rotulo: 'UF', largura: 'metade', placeholder: 'SP' },
      { id: 'codigoIbge', rotulo: 'Código IBGE (opcional)', largura: 'metade' },
      { id: 'pais', rotulo: 'País', largura: 'metade', placeholder: 'Brasil' },
      { tipo: 'secao', rotulo: 'Canais corporativos',
        ajuda: 'Telefone da empresa, não o celular pessoal do contato. Consulta CNPJ e CEP disponível nos botões inferiores.' },
      { id: 'telefone', rotulo: 'Telefone corporativo', largura: 'metade' },
      { id: 'email', rotulo: 'E-mail corporativo', tipo: 'email', largura: 'metade' },
      { id: 'whatsapp', rotulo: 'WhatsApp corporativo', largura: 'metade' },
      { id: 'site', rotulo: 'Site oficial', largura: 'metade' },
      { id: 'linkedin', rotulo: 'LinkedIn da empresa', largura: 'metade',
        placeholder: 'linkedin.com/company/...' },

      { tipo: 'secao', rotulo: 'O que ela faz e do que precisa',
        ajuda: 'A descrição é de onde a IA tira o segmento. As necessidades são o que você lê antes de ligar.' },
      { id: 'descricao', rotulo: 'Descrição', tipo: 'textarea',
        placeholder: 'O que a empresa produz, para quem vende, onde opera.' },
      { id: 'necessidades', rotulo: 'Necessidades e dores', tipo: 'textarea',
        placeholder: 'O gargalo, a exigência, o prazo — com os números que aparecerem.' }
    ]);
  }

  function camposContato(contaId, exceto) {
    const colegas = (contaId ? Store.contatosDaConta(contaId) : [])
      .filter(function (c) { return c.id !== exceto; });
    return [
      { id: 'atalhoContato', tipo: 'ia', extrair: 'contato',
        rotulo: 'Cole a assinatura do e-mail, o perfil do LinkedIn ou descreva a pessoa',
        placeholder: 'Ex.: Marcelo Prates — Diretor Financeiro, Agro Verde. marcelo.prates@agroverde.com.br, (15) 99812-3344. Foi quem pediu o payback.',
        contexto: function () { return IA.contextoDaConta(contaId); } },
      { id: 'nome', rotulo: 'Nome' },
      { id: 'cargo', rotulo: 'Cargo' },
      { id: 'papel', rotulo: 'Papel na compra', tipo: 'select', opcoes: P.PAPEIS },
      { id: 'sentimento', rotulo: 'Posição', tipo: 'select', opcoes: [
        { valor: 'nao_acessado', rotulo: 'Não acessado' }, { valor: 'neutro', rotulo: 'Neutro' },
        { valor: 'favoravel', rotulo: 'Favorável' }, { valor: 'resistente', rotulo: 'Resistente' }] },
      { id: 'perfil', rotulo: 'Perfil (Challenger)', tipo: 'select',
        opcoes: P.PERFIS.map(function (x) {
          const grupo = x.grupo === 'indefinido' ? '' : ' — ' + x.grupo;
          return { valor: x.id, rotulo: x.rotulo + grupo };
        }) },
      { id: 'influencia', rotulo: 'Influência na decisão', tipo: 'select', padrao: '2', opcoes: [
        { valor: '1', rotulo: '1 — opina' }, { valor: '2', rotulo: '2 — influencia' }, { valor: '3', rotulo: '3 — decide' }] },
      { id: 'reportaA', rotulo: 'Reporta a', tipo: 'select', opcoes: [{ valor: '', rotulo: '— não informado —' }]
        .concat(colegas.map(function (c) { return { valor: c.id, rotulo: c.nome + ' (' + c.papel + ')' }; })) },
      { id: 'email', rotulo: 'E-mail profissional', largura: 'metade' },
      /* O profissional morre quando a pessoa troca de emprego; o pessoal é o
         que sobrevive. Numa venda consultiva o comprador de hoje é o comprador
         da próxima empresa dele. */
      { id: 'emailPessoal', rotulo: 'E-mail pessoal', largura: 'metade' },
      { id: 'telefone', rotulo: 'WhatsApp', largura: 'metade',
        placeholder: '(19) 99123-4567',
        dica: 'Escreva como quiser: com ou sem DDI, com ou sem o nono dígito, com pontuação ou sem. ' +
          'O app compara os últimos oito dígitos, e é assim que a conversa que chega casa com esta pessoa.' },
      { id: 'telefoneComercial', rotulo: 'Telefone comercial', largura: 'metade' },
      { id: 'linkedin', rotulo: 'LinkedIn' }
    ];
  }

  const NOVO_CONTATO = '__novo_contato__';
  const PESSOA_IA = '__pessoa_ia__';

  /* Os contatos de UMA empresa, mais a saída de cadastrar um na hora. Quem
     está abrindo a oportunidade acabou de falar com alguém; mandar cadastrar
     a pessoa em outra tela antes é o desvio em que o contato não é
     cadastrado — e negócio sem contato nasce com o grupo comprador vazio,
     que é o alarme mais barulhento e mais inútil do app. */
  /* `achadas` são as pessoas que o assistente acabou de ler no material e que
     ainda não existem no banco. Sem elas, a tela dizia "nenhum contato nesta
     empresa" logo abaixo de uma caixa listando duas pessoas com nome, cargo e
     e-mail — duas afirmações contraditórias na mesma tela, e a errada era a
     que valia: o negócio nascia sem contato principal e com o grupo comprador
     vazio, que é o alarme mais barulhento e mais inútil do app.

     Elas entram como opção de verdade, não como enfeite: escolher uma cadastra
     a pessoa e a amarra ao grupo comprador no salvamento. */
  function opcoesDeContato(contaId, achadas) {
    const pessoas = contaId ? Store.contatosDaConta(contaId) : [];
    const doMaterial = achadas || [];
    const vazio = doMaterial.length
      ? '— escolher quem é o contato principal —'
      : (pessoas.length ? '— escolher depois —' : '— nenhum contato nesta empresa —');
    return [{ valor: '', rotulo: vazio }]
      .concat(pessoas.map(function (c) {
        return { valor: c.id, rotulo: c.nome + (c.cargo ? ' — ' + c.cargo : '') };
      }))
      .concat(doMaterial.map(function (p, i) {
        const cargo = p.cargo || p.area || '';
        return { valor: PESSOA_IA + i,
          rotulo: p.nome + (cargo ? ' — ' + cargo : '') + ' · do material, cadastrar junto' };
      }))
      .concat([{ valor: NOVO_CONTATO, rotulo: '+ Cadastrar novo contato…' }]);
  }

  /* Escolher uma pessoa do material é cadastrar um contato novo — só que com
     os campos já preenchidos. Por isso os dois valores andam juntos daqui
     para a frente: o que decide é "vai nascer gente?", não qual opção foi
     clicada. */
  function ehContatoNovo(valor) {
    const v = String(valor || '');
    return v === NOVO_CONTATO || v.indexOf(PESSOA_IA) === 0;
  }

  function pessoaEscolhida(dlg, valor) {
    const v = String(valor || '');
    if (v.indexOf(PESSOA_IA) !== 0) return null;
    return (dlg.pessoasIA || [])[Number(v.slice(PESSOA_IA.length))] || null;
  }

  const CAMPOS_CONTATO_NOVO = ['contatoNome', 'contatoCargo', 'contatoEmail', 'contatoTelefone', 'contatoPapel'];

  function ligarContatoDaEmpresa(dlg) {
    const conta = dlg.querySelector('[name="contaId"]');
    const contato = dlg.querySelector('[name="contatoId"]');
    if (!conta || !contato) return;

    const ajustarNovo = function () {
      U.mostrarCampos(dlg, CAMPOS_CONTATO_NOVO, ehContatoNovo(contato.value));
    };

    /* Escolheu alguém que o assistente achou: os campos do contato novo
       nascem preenchidos com o que estava no material. Preenchidos e
       visíveis — cargo e papel na compra são justamente o que o vendedor
       sabe e o documento não diz, e ele corrige ali mesmo, antes de salvar. */
    const copiarDoMaterial = function () {
      const p = pessoaEscolhida(dlg, contato.value);
      if (!p) return;
      const por = { contatoNome: p.nome, contatoCargo: p.cargo || p.area || '',
        contatoEmail: p.email || '', contatoTelefone: p.telefone || '' };
      Object.keys(por).forEach(function (k) {
        const el = dlg.querySelector('[name="' + k + '"]');
        if (el) el.value = por[k];
      });
    };

    const pintar = function () {
      /* Empresa nova ainda não tem id, e portanto não tem contatos
         cadastrados — mas pode muito bem ter as pessoas que vieram no mesmo
         documento que a criou. */
      const alvo = (conta.value && conta.value !== NOVA_CONTA) ? conta.value : '';
      const antes = contato.value;
      contato.innerHTML = opcoesDeContato(alvo, dlg.pessoasIA).map(function (x) {
        return '<option value="' + U.esc(x.valor) + '">' + U.esc(x.rotulo) + '</option>';
      }).join('');
      /* Repintar não pode desfazer a escolha de quem já escolheu: o select
         volta para o mesmo valor quando ele ainda existe na lista nova. */
      if (antes) contato.value = antes;
      if (contato.selectedIndex < 0) contato.selectedIndex = 0;
      ajustarNovo();
    };
    conta.addEventListener('change', pintar);
    contato.addEventListener('change', function () { copiarDoMaterial(); ajustarNovo(); });
    dlg.repintarContatos = pintar;
    pintar();
  }

  /* O que o vendedor escolheu vira item da oportunidade. Quantidade 1 e preço
     de referência: a negociação do preço acontece depois, e chutar quantidade
     aqui seria inventar. O valor do negócio só é preenchido quando estava
     zerado — se a pessoa digitou um valor, ele vence a soma do catálogo. */
  /* O caminho rápido da criação: marcar produtos vira uma linha cada, com
     quantidade 1 e o preço de tabela. É o começo, não o fim — quantidade,
     preço negociado e desconto se ajustam depois na aba Produtos, que é onde
     cada linha tem os campos que a negociação usa. */
  function aplicarItens(op, ids) {
    const escolhidos = (ids || []).filter(Boolean);
    if (!escolhidos.length) return 0;
    escolhidos.forEach(function (id) { Store.adicionarItem(op.id, { produtoId: id, quantidade: 1 }); });
    return (Store.oportunidade(op.id).itens || []).length;
  }

  /* Cria o contato que o vendedor digitou no próprio formulário e o vincula
     ao grupo comprador. Devolve o contato, ou null quando não havia nada
     para criar. */
  function criarContatoDoFormulario(contaId, op, d) {
    if (d.contatoId && !ehContatoNovo(d.contatoId)) {
      if (op) Store.vincularStakeholder(op, d.contatoId);
      return null;
    }
    if (!ehContatoNovo(d.contatoId) || !String(d.contatoNome || '').trim()) return null;
    const novo = Store.criarContato({
      contaId: contaId, nome: d.contatoNome.trim(), cargo: d.contatoCargo || '',
      email: d.contatoEmail || '', telefone: d.contatoTelefone || '',
      papel: d.contatoPapel || 'Usuário'
    });
    if (op) Store.vincularStakeholder(op, novo.id);
    return novo;
  }

  /* Produtos e serviços são catálogo da empresa, não do dia: mexer no preço
     de referência muda o valor de toda oportunidade que usar o item. Por isso
     o vendedor ESCOLHE aqui e só o gestor cadastra, em Cadastros → Produtos.
     A regra já vale na tela de cadastro e nas ações; aqui a mensagem apenas
     diz onde ela está, para quem não achar o que precisa. */
  function campoDeProdutos(padrao) {
    const produtos = Store.catalogoAtivos('produtos');
    const gestor = A.ehGestor();
    return {
      id: 'produtoIds', tipo: 'multi', rotulo: 'Produtos e serviços desta oportunidade',
      padrao: padrao || [],
      ajuda: produtos.length
        ? 'Escolha quantos quiser. O valor do negócio é somado dos preços de referência quando você deixa o campo Valor em branco.'
        : '',
      vazio: gestor
        ? 'Nenhum produto cadastrado. Cadastre em Cadastros → Produtos.'
        : 'Nenhum produto cadastrado. Só o gestor da sua empresa cadastra produtos e serviços — peça a ele.',
      opcoes: produtos.map(function (p) {
        return {
          valor: p.id,
          rotulo: p.nome,
          nota: [p.categoria, p.unidade, p.precoReferencia ? U.moeda(p.precoReferencia) : '',
            p.tipoCobranca === 'mensal' ? 'mensal' : '']
            .filter(Boolean).join(' · ')
        };
      })
    };
  }

  /* De onde o lead veio, escolhido de uma lista em vez de digitado. Digitar
     produzia "Linked Helper", "linkedin helper" e "LH" na mesma carteira, e
     três grafias do mesmo canal não somam — que é justamente o que se quer
     fazer com esse campo depois. */
  /* A ponte escreve sempre a mesma fonte, e escrevê-la pelo nome garante que
     o lead caia na linha certa da tabela mesmo que alguém a tenha renomeado
     ou apagado — `criarNoCatalogo` devolve a que já existe, ou cria. */
  function fonteDoLinkedHelper() {
    const f = Store.criarNoCatalogo('fontes', { nome: 'Linked Helper', categoria: 'saida' });
    return f ? f.id : '';
  }

  /* Origem do lead: o painel por fonte e por campanha precisa separar o que
     veio do Linked Helper do que veio do LinkLeads — são ferramentas, custos e
     ritmos diferentes, e misturar os dois apaga a comparação. */
  function rotuloDaOrigem(lead, curto) {
    if (lead && lead.origem === 'linkleads') return 'LinkLeads';
    return curto ? 'LH' : 'Linked Helper';
  }

  function fonteDaOrigem(lead) {
    if (lead && lead.origem === 'linkleads') {
      const f = Store.criarNoCatalogo('fontes', { nome: 'LinkLeads', categoria: 'saida' });
      return f ? f.id : '';
    }
    return fonteDoLinkedHelper();
  }

  /* O produto só se escolhe ao criar o item. Trocar o produto de uma linha que
     já existe é apagar uma e criar outra — e assim fica claro que o preço de
     tabela congelado é o do produto certo. */
  function camposDoItem(produtos, item) {
    /* A saída de emergência, e só para o gestor. Um frete, uma hora extra, uma
       taxa que ninguém cadastrou: sem isto o negócio trava numa lista que o
       vendedor não pode mexer. Com isto, quem responde pelo catálogo resolve
       na hora — e a linha nasce marcada como fora do catálogo, para que a
       exceção continue parecendo exceção. */
    const podeAvulso = A.ehGestor();
    /* Um avulso com nome errado continua editável, porque o nome dele é só um
       texto deste negócio. O item que veio do catálogo, não: trocar o nome ali
       seria dizer que a linha é outro produto sem trocar o preço congelado. */
    const avulsoEmEdicao = item && !item.produtoId && podeAvulso;
    const escolha = avulsoEmEdicao
      ? { id: 'nome', rotulo: 'Nome do item avulso',
          dica: 'Fica só neste negócio, fora do catálogo da empresa.' }
      : item
      ? { tipo: 'aviso', rotulo: 'Produto ou serviço: ' + item.nome +
          (item.precoTabela ? ' · tabela ' + U.moeda(item.precoTabela) + ' quando entrou' : '') }
      : { id: 'produtoId', rotulo: 'Produto ou serviço', tipo: 'select',
          opcoes: produtos.map(function (p) {
            return { valor: p.id, rotulo: p.nome +
              (p.precoReferencia ? ' — ' + U.moeda(p.precoReferencia) : '') };
          }).concat(podeAvulso ? [{ valor: AVULSO, rotulo: '— item avulso (digitar o nome) —' }] : []),
          dica: podeAvulso
            ? 'A lista da empresa, de Cadastros → Produtos. O item avulso vale para o que não está nela e não vai virar catálogo — frete, taxa, hora extra.'
            : 'A lista da empresa, de Cadastros → Produtos. Falta alguma coisa aqui? Peça ao gestor, que é quem cadastra.' };

    const avulso = item || !podeAvulso ? [] : [
      { id: 'nome', rotulo: 'Nome do item avulso',
        dica: 'Fica só neste negócio. Se for vender de novo, vale mais cadastrar em Cadastros → Produtos.' }
    ];

    return [
      escolha
    ].concat(avulso).concat([
      { id: 'quantidade', rotulo: 'Quantidade', tipo: 'number', largura: 'metade' },
      { id: 'precoUnitario', rotulo: 'Valor unitário', tipo: 'moeda', largura: 'metade',
        dica: 'O preço negociado. Sai do catálogo e vira desta oportunidade.' },
      { id: 'recorrencia', rotulo: 'Recorrência', tipo: 'select', largura: 'metade',
        opcoes: P.RECORRENCIAS.map(function (r) {
          return { valor: r.id, rotulo: r.rotulo + ' — ' + r.nota };
        }),
        dica: 'Único e mensal nunca somam entre si na tela.' },
      { id: 'desconto', rotulo: 'Desconto (%)', tipo: 'number', largura: 'metade' }
    ]);
  }

  /* Trocar o produto troca a sugestão de preço e de cobrança. Sem isto a
     pessoa escolhe o item e fica com o preço do anterior — que é o jeito mais
     silencioso de mandar uma proposta errada. */
  function ligarPrecoDoProduto(produtos) {
    return function (dlg) {
      const sel = dlg.querySelector('[name="produtoId"]');
      const preco = dlg.querySelector('[name="precoUnitario"]');
      const rec = dlg.querySelector('[name="recorrencia"]');
      if (!sel || !preco) return;
      const ajustar = function () {
        /* O nome só aparece quando é avulso: um campo de nome ao lado de um
           produto escolhido da lista é uma pergunta sem resposta certa. */
        U.mostrarCampos(dlg, ['nome'], sel.value === AVULSO);
        const p = produtos.find(function (x) { return x.id === sel.value; });
        if (!p) {
          /* Avulso nasce zerado e único: herdar o preço do item anterior é o
             jeito silencioso de mandar uma proposta errada. */
          if (sel.value === AVULSO) { preco.value = ''; if (rec) rec.value = 'unico'; }
          return;
        }
        preco.value = U.paraCampoMoeda(p.precoReferencia || 0);
        if (rec) rec.value = p.tipoCobranca || 'unico';
      };
      sel.addEventListener('change', ajustar);
      ajustar();
    };
  }

  /* Fonte é identidade do negócio; esconder rótulos repetidos no select
     não altera os IDs persistidos nem vínculos antigos. Dedupe por nome
     normalizado E empresa: nunca apontar negócio para fonte de outro tenant.
     Quando editamos uma oportunidade, seu ID atual vence dentro do grupo. */
  function fontesParaSelecao(fontes, atual, tenant) {
    const normalizar = function (v) {
      return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
        .toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
    };
    const porNome = new Map();
    (fontes || []).forEach(function (f) {
      if (!f || !f.id || !normalizar(f.nome)) return;
      if (tenant && f.tenantId && String(f.tenantId) !== String(tenant) &&
          String(f.id) !== String(atual)) return;
      const key=String(f.tenantId || tenant || '')+'|'+normalizar(f.nome);
      const anterior=porNome.get(key);
      if (!anterior || String(f.id) === String(atual))
        porNome.set(key, f);
    });
    return Array.from(porNome.values()).map(function (f) {
      return { valor:f.id, rotulo:String(f.nome).trim() };
    }).sort(function (a,b) { return a.rotulo.localeCompare(b.rotulo,'pt-BR'); });
  }

  function campoDeFonte(padrao) {
    const fontes=Store.catalogoAtivos('fontes');
    const selecionada=padrao||'';
    const tenant=Store.tenantDeTrabalho && Store.tenantDeTrabalho();
    const opcoes=fontesParaSelecao(fontes,selecionada,tenant);
    if(selecionada&&!opcoes.some(function(o){return String(o.valor)===String(selecionada);})){
      const atual=Store.fonte(selecionada);
      if(atual) opcoes.push({valor:atual.id,rotulo:String(atual.nome).trim()});
    }
    return {
      id:'fonteId',rotulo:'Fonte',tipo:'select',padrao:selecionada,
      dica:'Uma opção por origem e empresa. Registros antigos mantêm seus vínculos; duplicidades do banco não foram excluídas.',
      opcoes:[{valor:'',rotulo:'— não informada —'}].concat(opcoes)
    };
  }

  function camposOportunidade(contas, contaPadrao, opcoes) {
    const o = opcoes || {};
    const contaInicial = contaPadrao || '';
    const base = [
      { id: 'atalhoOp', tipo: 'ia', extrair: 'oportunidade',
        rotulo: 'Cole, dite ou carregue o que você tem sobre este negócio',
        placeholder: 'Ata da reunião, proposta, e-mail, planilha de consumo — a IA lê tudo e monta o negócio, a empresa e as pessoas de uma vez.',
        /* Valor, etapa e fechamento previsto são o pipeline e o diagnóstico.
           Se a IA mexer na etapa, ela apaga o alerta de "falso avançado". */
        nunca: ['valor', 'etapa', 'etapaId', 'pipelineId', 'fechamentoPrevisto'],
        contexto: function () { return IA.contextoDaConta(contaPadrao); },
        aoAplicar: function (dlg, r) {
          /* Nesta ordem: a empresa primeiro, porque é ela que decide de quem
             são os contatos que o campo de baixo vai listar. */
          resolverEmpresaDaIA(dlg, r, contas);
          resolverContatoDaIA(dlg, r);
        } },
      { id: 'titulo', rotulo: 'Título' },
      { tipo: 'slot', slot: 'empresa-ia' },
      /* A opção de cadastrar vem sempre, e primeiro quando não há nenhuma:
         é a única coisa útil a fazer ali naquele momento. */
      { id: 'contaId', rotulo: 'Empresa', tipo: 'select',
        padrao: contaInicial, opcoes: opcoesDeEmpresa(contas, true) }
    ];

    /* Na edição o contato não aparece: quem já tem negócio tem grupo
       comprador, e ele se mexe no cockpit, onde cada pessoa tem papel,
       influência e perfil. Repetir aqui daria duas verdades sobre a mesma
       coisa. */
    const doContato = o.edicao ? [] : [
      { id: 'contatoId', rotulo: 'Contato', tipo: 'select', opcoes: opcoesDeContato(contaInicial),
        dica: 'As pessoas que o assistente achou no material aparecem aqui. A que você escolher ' +
          'é cadastrada e entra no grupo comprador DESTE negócio; as marcadas lá em cima entram ' +
          'como contatos da empresa, sem papel na compra.' },
      { id: 'contatoNome', rotulo: 'Nome do novo contato' },
      { id: 'contatoCargo', rotulo: 'Cargo', largura: 'metade' },
      { id: 'contatoPapel', rotulo: 'Papel na compra', tipo: 'select', largura: 'metade', opcoes: P.PAPEIS },
      { id: 'contatoEmail', rotulo: 'E-mail', largura: 'metade' },
      { id: 'contatoTelefone', rotulo: 'Telefone / WhatsApp', largura: 'metade' }
    ];

    /* Na edição o multi-select de produtos não aparece, e não é esquecimento:
       ele reconstrói a lista do zero a cada salvamento, com quantidade 1 e
       preço de tabela. Quem já ajustou quantidade, preço negociado e desconto
       perderia tudo ao mexer no título. A lista se edita na aba Produtos, que
       é onde cada linha tem os campos que importam.

       O valor também sai quando já existe item: ali ele é conta, não
       digitação, e um campo editável que o sistema sobrescreve em seguida é
       pior do que campo nenhum. */
    const daVenda = o.edicao
      ? (o.temItens ? [] : [{ id: 'valor', rotulo: 'Valor (R$)', tipo: 'moeda',
          dica: 'Digitado à mão enquanto não houver produtos na aba Produtos. Assim que houver, o valor passa a ser somado deles.' }])
      : [campoDeProdutos(o.produtoIds), { id: 'valor', rotulo: 'Valor (R$)', tipo: 'moeda' }];

    return base.concat(doContato).concat(daVenda).concat([
      o.pipeline?{id:'etapaId',rotulo:'Etapa CRM · '+o.pipeline.nome,tipo:'select',padrao:o.etapaPadrao||global.IADMultiPipeline.options(o.pipeline)[0]?.valor,opcoes:global.IADMultiPipeline.options(o.pipeline,o.fechada)}:
        { id: 'etapa', rotulo: 'Etapa CRM', tipo: 'select', opcoes: P.ETAPAS },
      { id: 'tipo', rotulo: 'Tipo', tipo: 'select', opcoes: P.TIPOS_OPORTUNIDADE },
      { id: 'fechamentoPrevisto', rotulo: 'Previsão de fechamento', tipo: 'date',
        padrao: Store.daquiADias(Store.PRAZO_PADRAO_DE_FECHAMENTO) },
      campoDeFonte(o.fonteId),
      { id: 'campanha', rotulo: 'Campanha', largura: 'metade',
        dica: 'A ação específica dentro da fonte. A fonte diz o canal; a campanha diz qual disparo.' },
      { id: 'sdr', rotulo: 'SDR / quem prospectou', largura: 'metade' },
      { id: 'concorrentes', rotulo: 'Concorrentes (inclusive “não fazer nada”)' }
    ]);
  }

  /* "lista.csv", "lista (1).csv", "lista (2).csv" numa manhã é perder as três:
     na hora de subir no Linked Helper ninguém sabe qual é qual. O nome leva o
     recorte e a data. */
  function nomeDaListaLH(ext) {
    const f = V.filtroDeCampanha();
    const limpo = function (v) {
      return String(v || '').toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    };
    const partes = ['lh', f.origem || 'todos'];
    if (f.segmento) partes.push(limpo(f.segmento));
    if (f.cidade) partes.push(limpo(f.cidade));
    partes.push(Store.hoje());
    return partes.join('-') + '.' + ext;
  }

  function baixar(conteudo, nome, mime) {
    const blob = new Blob([conteudo], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nome;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  Object.assign(App, paraTestes);
  global.App = App;

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    promptInstalacao = e;
  });

  /* ---------------- quem entra cai no Hoje ----------------
     Entrar pelo login já levava ao Hoje. Quem NÃO passa pelo login não: a
     sessão fica guardada no aparelho, e o endereço guarda o hash da última
     visita. Fechar o app no Pipeline e abrir no dia seguinte reabria o
     Pipeline — e o Hoje, que é a tela que diz o que precisa ser feito, só
     aparecia se a pessoa lembrasse de ir até ele.

     Uma exceção, e é importante: link para um registro específico. Clicar em
     `#/op/<id>` num e-mail, num convite ou no histórico do navegador tem de
     abrir aquele negócio. Jogar essa pessoa no Hoje seria quebrar o link para
     cumprir a regra — então endereço que aponta para um registro passa, e
     endereço de tela qualquer vira Hoje. */
  function abrirNoHoje() {
    const h = location.hash || '';
    /* P0: credenciais de convite e recuperação usam #access_token=...
       A normalização da rota acontecia ANTES de adotarCredencialDoEndereco().
       location.replace() apagava o token, e a pessoa voltava ao login
       sem nunca conseguir definir a senha. Não navegar até consumir o link. */
    if (credencialNoEndereco()) return;
    if (/^#\/[a-z]+\/.+/.test(h)) return;       /* #/op/123, #/conta/456 */
    if (h === '#/hoje') return;
    /* `replace` e não `=`: trocar o hash normalmente empilharia a tela antiga
       no histórico, e o botão voltar do celular devolveria a pessoa para ela. */
    if (location.replace) {
      location.replace(location.pathname + location.search + '#/hoje');
    } else {
      location.hash = '#/hoje';
    }
  }

  window.addEventListener('hashchange', render);

  document.addEventListener('DOMContentLoaded', function () {
    Store.carregar();
    /* Cada alteração passa a subir sozinha, e o estado do envio aparece na
       tela sem ninguém precisar perguntar. */
    global.IADSincronia.ligar();
    /* PERF-12A: a fila pode emitir varias transicoes no mesmo frame.
       O aviso de erro continua imediato; a tela e repintada uma vez por frame. */
    let renderSyncPendente = false;
    global.IADSincronia.aoMudar(function (sinc) {
      vigiarGravacao(sinc);
      if (renderSyncPendente) return;
      renderSyncPendente = true;
      const agendar = typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame : function (fn) { return setTimeout(fn, 0); };
      agendar(function () {
        renderSyncPendente = false;
        /* Estado 'salvando/ocioso' sem dados alterados nao precisa reconstruir
           Pipeline/HEINEKEN; erros e avisos continuam pintados integralmente. */
        const assinatura = assinaturaDaTelaParaSync();
        if (assinatura && assinatura === ultimaAssinaturaSync) return;
        render();
      });
    });
    global.IADAjuda.ligar();
    /* O balão que conta o que a IA está fazendo. Ligado uma vez, aqui, porque
       ele escuta o barramento do IADIA — não a tela. Todo pedido nasce
       coberto, inclusive os que ainda não existem. */
    U.ligarBalaoDaIA();
    ligarOcio();
    montarNav();
    /* Renovação em segundo plano também pode detectar sessão expirada.
       Não esperar outra consulta à carteira para voltar ao login. */
    window.addEventListener('iad-sessao-expirada', function () {
      tratarSessaoExpirada({sessaoExpirada:true});
    });
    abrirNoHoje();

    /* Antes de tudo: quem chega pelo link do e-mail já vem autenticado, e
       precisa ser reconhecido antes que a tela de login apareça. Só depois
       disso é que vale ler o perfil no servidor — a leitura depende da sessão
       que a linha de cima acabou de criar. */
    let chegouPeloLink = '';
    adotarCredencialDoEndereco().then(function (nome) {
      chegouPeloLink = nome;
      /* Esperar o perfil evita o pisca-pisca: sem isso a tela de login apareceria
         por um instante para alguém que acabou de entrar. */
      return atualizarPerfilDaNuvem();
    }).then(function () {
      return A.garantirAdministrador();
    }).then(function (adm) {
      render();
      baixarDoServidor();
      if (chegouPeloLink) pedirSenhaNova(chegouPeloLink.trim());
      /* A senha sorteada aparece uma vez, aqui, porque não existe em lugar
         nenhum além deste aparelho: se ninguém anotar, ninguém entra. */
      if (adm && adm.senhaInicial) {
        alert('Este aparelho ainda não tinha administrador, então criei um.\n\n' +
          'Login: Adm\nSenha: ' + adm.senhaInicial + '\n\n' +
          'Anote agora — esta senha não aparece de novo. Troque-a no primeiro acesso.');
      }
    }).catch(function (e) {
      console.warn('Falha ao preparar o administrador:', e);
      render();
    });
    /* O app guarda o próprio código para funcionar offline, e é isso que faz uma
       versão nova demorar a aparecer: o primeiro recarregamento só instala a
       versão nova; quem usa o código novo é o carregamento seguinte. Duas vezes
       Ctrl+F5 não é instrução que se dê a um vendedor — então, quando a versão
       nova assume, a página se recarrega sozinha, uma vez. */
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
      const jaControlado = !!navigator.serviceWorker.controller;
      let recarregando = false;
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (!jaControlado || recarregando) return;   /* na primeira visita não há o que trocar */
        recarregando = true;
        location.reload();
      });
      navigator.serviceWorker.register('sw.js')
        .then(function (registro) { registro.update(); })
        .catch(function (e) { console.warn('SW não registrado:', e); });
    }
  });
})(window);
