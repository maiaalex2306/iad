/* E-mail dentro da negociação: buscar, casar e agrupar por conversa.
   ------------------------------------------------------------------
   O irmão do src/whatsapp.js, e de propósito: o problema é o mesmo — a
   conversa acontece fora do CRM e morre na caixa de uma pessoa — e a resposta
   é a mesma. As mensagens moram no servidor, o app lê o que precisa, e o
   casamento com contato, empresa e negociação acontece aqui, na hora.

   A diferença boa: telefone chega escrito de quatro jeitos e obrigou o
   WhatsApp a três camadas de casamento com margem de erro. Endereço de e-mail
   é exato. `anamiranda@suzano.com.br` bate ou não bate, e isso simplifica tudo
   o que vem depois.

   A diferença ruim: e-mail tem domínio, e domínio é uma tentação. Casar
   `@suzano.com.br` com a conta Suzano funciona; casar `@gmail.com` com a
   primeira conta que tiver um contato do Gmail junta pessoas que não têm nada
   a ver umas com as outras. Por isso os provedores gratuitos estão fora dessa
   camada, escritos numa lista, embaixo. */
(function (global) {
  'use strict';

  const N = global.IADNuvem;
  const Store = global.IADStore;

  let mensagens = null;
  let buscando = null;
  let falha = '';
  let caixas = null;

  /* Domínio de provedor gratuito nunca identifica empresa. É a lista que
     impede o app de decidir que todo mundo com Gmail trabalha no mesmo lugar —
     e é o erro que, uma vez cometido, põe o contato de uma conta no grupo
     comprador de outra e não se desfaz sozinho. */
  const GRATUITOS = ['gmail.com', 'googlemail.com', 'hotmail.com', 'hotmail.com.br',
    'outlook.com', 'outlook.com.br', 'live.com', 'msn.com', 'yahoo.com', 'yahoo.com.br',
    'icloud.com', 'me.com', 'uol.com.br', 'bol.com.br', 'terra.com.br', 'ig.com.br',
    'globo.com', 'r7.com', 'zipmail.com.br', 'proton.me', 'protonmail.com'];

  function limpo(v) { return String(v == null ? '' : v).trim().toLowerCase(); }

  /* "ANA LUIZA <ANAMIRANDA@suzano.com.br>" → "anamiranda@suzano.com.br".
     O cabeçalho vem dos dois jeitos conforme o cliente de e-mail, e comparar
     sem normalizar é o mesmo que não comparar. */
  function endereco(v) {
    const t = String(v == null ? '' : v);
    const m = /<([^>]+)>/.exec(t);
    return limpo(m ? m[1] : t);
  }

  function dominio(v) {
    const e = endereco(v);
    const i = e.lastIndexOf('@');
    return i === -1 ? '' : e.slice(i + 1);
  }

  function ehGratuito(d) { return GRATUITOS.indexOf(String(d || '').toLowerCase()) !== -1; }

  /* ---------------- o domínio da CASA ----------------

     O defeito que isto conserta: a aba de E-mail da Suzano mostrava convites
     de agenda, comunicado de treinamento e conversa sobre domínio de internet
     — tudo de colegas @biosolvit.com. Nada daquilo é a Suzano, e nada daquilo
     é evidência de cliente nenhum.

     Como chegou ali: alguém da casa tinha sido cadastrado como contato DA
     SUZANO — porque conversou com o vendedor SOBRE a Suzano. A camada de
     casamento por endereço então fazia o seu trabalho direito, e o resultado
     era a carteira do cliente cheia de e-mail interno.

     A regra nova é simples e não tem exceção: e-mail cujo outro lado é da
     própria casa NÃO É CONVERSA DE CLIENTE. Vale mesmo que exista um contato
     cadastrado com aquele endereço — o cadastro pode estar errado, o domínio
     não mente.

     Quem é "da casa": os domínios dos e-mails dos usuários do próprio app.
     Sai da lista de usuários, não de uma configuração que alguém teria de
     lembrar de preencher. Domínio gratuito nunca entra: se o vendedor entra
     com um Gmail, a casa não é o Gmail inteiro. */
  function dominiosDaCasa() {
    const A = global.IADAuth;
    const vistos = {};
    const junta = function (email) {
      const d = dominio(email);
      if (d && !ehGratuito(d)) vistos[d] = true;
    };
    if (A && A.usuarios) (A.usuarios() || []).forEach(function (u) { junta(u.email); });
    if (N && N.estado) { const e = N.estado(); if (e) junta(e.email); }
    (minhasCaixas() || []).forEach(function (c) { junta(c.endereco || c.email); });
    return Object.keys(vistos);
  }

  function ehDaCasa(email) {
    const d = dominio(email);
    if (!d) return false;
    return dominiosDaCasa().indexOf(d) !== -1;
  }

  /* ---------------- buscar ----------------
     Uma vez por sessão, e de novo quando alguém pedir. A tela desenha antes de
     a resposta chegar: e-mail é bom de ter, não é pré-requisito para o app
     funcionar. */
  function disponivel() { return !!(N && N.conectado && N.conectado()); }

  function carregar(forcar) {
    if (!disponivel()) return Promise.resolve([]);
    if (mensagens && !forcar) return Promise.resolve(mensagens);
    if (buscando && !forcar) return buscando;

    buscando = N.emailsDaNuvem().then(function (r) {
      mensagens = Array.isArray(r) ? r : [];
      falha = '';
      buscando = null;
      return mensagens;
    }).catch(function (e) {
      falha = (e && e.message) || 'Não consegui buscar os e-mails.';
      /* Tabela que ainda não existe no banco é o caso mais provável, e o erro
         cru manda procurar no lugar errado: parece defeito do app e é banco
         atrasado. */
      if (/relation|does not exist|schema cache/i.test(falha)) {
        falha = 'O banco ainda não tem a tabela de e-mails. Rode nuvem/correcao-18-emails.sql ' +
          'no SQL Editor do Supabase.';
      }
      mensagens = mensagens || [];
      buscando = null;
      return mensagens;
    });
    return buscando;
  }

  function carregadas() { return mensagens !== null; }
  function erro() { return falha; }
  function todas() { return mensagens || []; }
  function esquecer() { mensagens = null; buscando = null; falha = ''; caixas = null; }

  function carregarCaixas(forcar) {
    if (!disponivel()) return Promise.resolve([]);
    if (caixas && !forcar) return Promise.resolve(caixas);
    return N.caixasDeEmail().then(function (r) {
      caixas = Array.isArray(r) ? r : [];
      return caixas;
    }).catch(function () { caixas = caixas || []; return caixas; });
  }

  function minhasCaixas() { return caixas || []; }

  /* PERF-28: índices EFÊMEROS para uma única leitura de conversas.
     Nunca são guardados entre chamadas; autenticação, tenant, alterações de
     contato/conta, logout e sincronização são avaliados novamente na próxima.
     Conservam a PRIMEIRA correspondência da busca linear original. */
  function indiceCasamento() {
    const dados = Store.dados();
    const contatosPorEndereco = new Map();
    const contatosPorDominio = new Map();
    const contasPorSite = new Map();
    const abertasPorConta = new Map();
    (dados.contatos || []).forEach(function (c) {
      [limpo(c.email), limpo(c.emailPessoal)].forEach(function (e) {
        if (e && !contatosPorEndereco.has(e)) contatosPorEndereco.set(e, c);
      });
      [dominio(c.email), dominio(c.emailPessoal)].forEach(function (d) {
        if (d && !contatosPorDominio.has(d)) contatosPorDominio.set(d, c);
      });
    });
    (dados.contas || []).forEach(function (c) {
      const d = String(c.site || c.dominio || '').toLowerCase()
        .replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
      if (d && !contasPorSite.has(d)) contasPorSite.set(d, c);
    });
    (dados.oportunidades || []).forEach(function (op) {
      if (op.desfecho) return;
      if (!abertasPorConta.has(op.contaId)) abertasPorConta.set(op.contaId, []);
      abertasPorConta.get(op.contaId).push(op);
    });
    return {
      contatosPorEndereco: contatosPorEndereco, contatosPorDominio: contatosPorDominio,
      contasPorSite: contasPorSite, abertasPorConta: abertasPorConta,
      casa: new Set(dominiosDaCasa()), oportunidadesEscolhidas: new Map()
    };
  }

  /* ---------------- o casamento ----------------

     Em camadas, da mais forte para a mais fraca, e cada uma diz o que sabe:

       1. gravado    alguém já casou esta conversa. Vale para a thread inteira.
       2. endereço   bate com o e-mail de um contato. É exato, e é o caso comum.
       3. domínio    não é gratuito e bate com o domínio de algum contato de uma
                     conta. A EMPRESA está identificada; a PESSOA não. Vira fila
                     de casar, com botão de criar o contato — que é como o
                     comitê de compra que ninguém apresentou aparece.

     Nunca há camada 4. Mensagem que não casou fica sem dono e visível, o que é
     honesto; adivinhar seria pôr conversa na carteira errada. */
  function contatoDoEndereco(e, indice) {
    const alvo = endereco(e);
    if (!alvo) return null;
    if (indice) return indice.contatosPorEndereco.get(alvo) || null;
    return (Store.dados().contatos || []).filter(function (c) {
      return limpo(c.email) === alvo || limpo(c.emailPessoal) === alvo;
    })[0] || null;
  }

  function contaDoDominio(d, indice) {
    if (!d || ehGratuito(d)) return null;
    if (indice) {
      const contato = indice.contatosPorDominio.get(d);
      if (contato) return Store.conta(contato.contaId) || null;
      return indice.contasPorSite.get(d) || null;
    }
    const contatos = Store.dados().contatos || [];
    const achado = contatos.filter(function (c) {
      return dominio(c.email) === d || dominio(c.emailPessoal) === d;
    })[0];
    if (achado) return Store.conta(achado.contaId) || null;

    /* O site da empresa também identifica o domínio, e é o que faz a PRIMEIRA
       mensagem de uma conta nova casar — antes de existir qualquer contato com
       e-mail cadastrado. */
    return (Store.dados().contas || []).filter(function (c) {
      const dc = String(c.site || c.dominio || '').toLowerCase()
        .replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
      return dc && dc === d;
    })[0] || null;
  }

  /* A negociação que recebe a conversa. Uma aberta é sem dúvida. Mais de uma é
     ambiguidade, e aí a mais madura ganha — é onde a evidência está e onde
     quem lê vai procurar. Zero aberta devolve nada, e a mensagem espera. */
  function negociacaoDaConta(contaId, indice) {
    if (!contaId) return null;
    if (indice && indice.oportunidadesEscolhidas.has(contaId))
      return indice.oportunidadesEscolhidas.get(contaId);
    const E = global.IADEngine;
    const abertas = indice ? (indice.abertasPorConta.get(contaId) || []) : (Store.dados().oportunidades || []).filter(function (o) {
      return o.contaId === contaId && !o.desfecho;
    });
    const escolhido = !abertas.length ? null : abertas.length === 1 ? abertas[0]
      : abertas.slice().sort(function (a, b) { return E.iad(b) - E.iad(a); })[0];
    if (indice) indice.oportunidadesEscolhidas.set(contaId, escolhido);
    return escolhido;
  }

  /* O outro lado da conversa: numa mensagem recebida é quem mandou; numa
     enviada é para quem foi. Sem isso, toda mensagem que o vendedor manda
     casaria com ele mesmo. */
  function doOutroLado(m) {
    return m.direcao === 'saida' ? endereco(m.para) : endereco(m.de);
  }

  function casar(m, indice) {
    /* Antes de qualquer camada: se o outro lado é da casa, isto é e-mail
       interno. Não tem dono de cliente, e não vai para negociação nenhuma.
       Vem primeiro de propósito — inclusive antes do casamento GRAVADO à mão,
       porque foi exatamente o casamento errado que criou o problema. */
    if (indice ? indice.casa.has(dominio(doOutroLado(m))) : ehDaCasa(doOutroLado(m))) {
      return { contato: null, conta: null, op: null, como: 'interno' };
    }

    const gravadoContato = m.contato_id ? Store.contato(m.contato_id) : null;
    const gravadaOp = m.oportunidade_id ? Store.oportunidade(m.oportunidade_id) : null;
    if (gravadoContato || gravadaOp) {
      const conta = gravadoContato ? Store.conta(gravadoContato.contaId)
        : (gravadaOp ? Store.conta(gravadaOp.contaId) : null);
      return { contato: gravadoContato, conta: conta,
               op: (gravadaOp && !gravadaOp.desfecho) ? gravadaOp : negociacaoDaConta(conta && conta.id, indice),
               como: 'gravado' };
    }

    const alvo = doOutroLado(m);
    const contato = contatoDoEndereco(alvo, indice);
    if (contato) {
      const conta = Store.conta(contato.contaId);
      return { contato: contato, conta: conta, op: negociacaoDaConta(contato.contaId, indice),
               como: 'endereco' };
    }

    const conta = contaDoDominio(dominio(alvo), indice);
    if (conta) {
      return { contato: null, conta: conta, op: negociacaoDaConta(conta.id, indice), como: 'dominio' };
    }

    return { contato: null, conta: null, op: null, como: '' };
  }

  /* ---------------- conversas ----------------

     Agrupadas por thread, que é o que o cliente de e-mail chama de "conversa".
     Quando a mensagem não traz thread — acontece com quem escreve do zero —, o
     próprio id serve: uma conversa de uma mensagem só é melhor do que todas as
     órfãs empilhadas numa conversa falsa. */
  function chaveDaConversa(m) {
    const thread=String(m.thread||m.message_id||m.id||'');if(!thread)return '';
    if(!m.tenant_id&&!m.dono_id&&!m.caixa)return thread;
    return encodeURIComponent(JSON.stringify([m.tenant_id||'',m.dono_id||'',m.caixa||'',thread])).replace(/'/g,'%27');
  }

  function conversas() {
    const por = {};
    todas().forEach(function (m) {
      const k = chaveDaConversa(m);
      if (!k) return;
      if (!por[k]) por[k] = { chave: k, thread:String(m.thread||m.message_id||m.id||''), mensagens: [], naoLidas: 0, ultima: null, assunto: '' };
      const c = por[k];
      c.mensagens.push(m);
      if (m.direcao === 'entrada' && !m.lida) c.naoLidas++;
      if (!c.ultima || String(m.enviada_em) > String(c.ultima.enviada_em)) c.ultima = m;
    });

    const indice = indiceCasamento();
    return Object.keys(por).map(function (k) {
      const c = por[k];
      c.mensagens.sort(function (a, b) {
        return String(a.enviada_em).localeCompare(String(b.enviada_em));
      });
      c.assunto = (c.mensagens[0] && c.mensagens[0].assunto) || '(sem assunto)';
      /* O casamento é da conversa, e quem manda é a mensagem recebida: é dela
         que sai o endereço do cliente. Numa conversa só de saída, a primeira
         serve. */
      const base = c.mensagens.filter(function (m) { return m.direcao === 'entrada'; })[0] || c.mensagens[0];
      const dono = casar(base, indice);
      c.contato = dono.contato;
      c.conta = dono.conta;
      c.op = dono.op;
      c.como = dono.como;
      c.semDono = !dono.conta;
      c.deQuem = doOutroLado(base);
      c.deNome = base.de_nome || '';
      return c;
    }).sort(function (a, b) {
      return String((b.ultima || {}).enviada_em || '')
        .localeCompare(String((a.ultima || {}).enviada_em || ''));
    });
  }

  function conversasDaOportunidade(opId) {
    return conversas().filter(function (c) { return c.op && c.op.id === opId; });
  }

  /* As que o app reconheceu a empresa mas não a pessoa, e as que não casaram
     com nada. É a fila que faz o cadastro crescer sozinho. */
  function paraCasar() {
    /* Conversa interna não entra na fila de casar: ela não está esperando um
       contato, ela simplesmente não é do cliente. Oferecer "criar contato"
       ali era o convite para refazer a bagunça. */
    return conversas().filter(function (c) { return !c.contato && c.como !== 'interno'; });
  }

  /* PERF-27: o badge do cockpit precisa apenas do número de e-mails não
     lidos. A implementação antiga ordenava TODAS as mensagens, montava TODAS
     as conversas e fazia o casamento com o CRM até para threads lidas.
     Percurso linear sem cache: em cada chamada reavalia a conta, os contatos,
     o contexto atual e as mensagens carregadas. A mensagem-base é a primeira
     entrada em ordem cronológica, como em conversas(), inclusive empates. */
  function naoLidasDaOp(opId) {
    /* PERF-29: nenhum e-mail recebido não lido => zero SEM agrupar milhares de
       threads nem reconstruir os índices de conta/contato/oportunidade.
       O filtro usa os mesmos critérios da contagem completa, inclusive chave. */
    if (!todas().some(function (m) {
      return m.direcao === 'entrada' && !m.lida && !!chaveDaConversa(m);
    })) return 0;
    const grupos = new Map();
    todas().forEach(function (m) {
      const chave = chaveDaConversa(m);
      if (!chave) return;
      let grupo = grupos.get(chave);
      if (!grupo) {
        grupo = { naoLidas: 0, primeiraEntrada: null };
        grupos.set(chave, grupo);
      }
      if (m.direcao !== 'entrada') return;
      if (!grupo.primeiraEntrada ||
          String(m.enviada_em).localeCompare(String(grupo.primeiraEntrada.enviada_em)) < 0)
        grupo.primeiraEntrada = m;
      if (!m.lida) grupo.naoLidas++;
    });
    let total = 0;
    /* Poucas threads não lidas: usar casamento linear evita indexar a carteira
       inteira para exibir um badge. Em volume maior, PERF-28 continua usando
       os índices efêmeros, com contexto recalculado em cada chamada. */
    let pendentes = 0;
    grupos.forEach(function (grupo) {
      if (grupo.naoLidas && grupo.primeiraEntrada) pendentes++;
    });
    const indice = pendentes > 3 ? indiceCasamento() : null;
    grupos.forEach(function (grupo) {
      if (!grupo.naoLidas || !grupo.primeiraEntrada) return;
      const dono = casar(grupo.primeiraEntrada, indice);
      if (dono.op && dono.op.id === opId) total += grupo.naoLidas;
    });
    return total;
  }

  function totalNaoLidas() {
    return conversas().reduce(function (s, c) { return s + c.naoLidas; }, 0);
  }

  /* ---------------- tirar o que não é conversa ----------------

     O corpo de um e-mail corporativo vem com três camadas de entulho que não
     são o que a pessoa escreveu:

       o aviso jurídico   "The information transmitted is intended only for…",
                          que é maior do que a mensagem e igual em todas.
       a assinatura       nome, cargo, três telefones, o endereço da fábrica e
                          "please consider the environment before printing".
       as marcas de imagem [cid:image001.jpg@01DD…] e <mailto:…> repetindo o
                          endereço que já está escrito ao lado.

     Isso atrapalha duas vezes. Na tela, esconde a única frase que interessa —
     no e-mail do Carlos, "Agendado com o Alexandre para hoje às 14hs" ficou
     no meio de cinco linhas de rodapé. E no assistente, é texto pago para ler
     o mesmo aviso jurídico cem vezes.

     A limpeza é aqui, no app, e não na função do servidor de propósito: assim
     ela vale também para o que JÁ está guardado, e a regra existe num lugar
     só em vez de em duas linguagens. */
  const AVISOS = [
    /_{3,}\s*disclaimer\s*_{3,}/i,
    /the information transmitted is intended only/i,
    /this (e-?mail|message) (and any files? )?(transmitted )?(is|are) confidential/i,
    /esta mensagem (e seus anexos )?(pode|podem) conter informa[çc][õo]es? confidenciais/i,
    /aviso de confidencialidade/i,
    /please consider the environment before printing/i,
    /antes de imprimir pense/i
  ];

  function limpo(texto) {
    let t = String(texto || '');

    /* As marcas de imagem e o mailto duplicado saem antes: eles aparecem no
       meio da frase, e cortar por eles perderia o que vem depois. */
    t = t.replace(/\[cid:[^\]]*\]/gi, '')
         .replace(/\[Description:[^\]]*\]/gi, '')
         .replace(/<mailto:[^>]*>/gi, '')
         .replace(/<https?:\/\/[^>]*>/gi, '');

    /* O aviso jurídico e o rodapé vão até o fim da mensagem: corta-se do
       primeiro que aparecer em diante. */
    let corte = t.length;
    AVISOS.forEach(function (re) {
      const m = re.exec(t);
      if (m && m.index < corte) corte = m.index;
    });
    t = t.slice(0, corte);

    /* A assinatura separada por "--" sozinho numa linha é convenção antiga e
       ainda muito usada. */
    t = t.replace(/\n-{2,}\s*\n[\s\S]*$/, '\n');

    /* A DESPEDIDA é o corte mais confiável que existe, porque quem escreve a
       põe exatamente onde a mensagem acaba e a assinatura começa. No e-mail
       do Carlos, "At.te." separa "estou à disposição" de cinco linhas de
       cargo, telefone e endereço da fábrica.

       Só vale se sobrar mensagem antes: "Atenciosamente" na primeira linha é
       de quem cumprimenta, não de quem se despede. */
    const DESPEDIDAS = /\b(at\.?te\.?|atenciosamente|atenciosa?mente|cordialmente|abra[çc]os?|abra[çc]o|grato|grata|obrigad[oa]\s*[,.]|best regards|kind regards|regards|sincerely)\b[\s,.:;-]*/i;
    const dsp = DESPEDIDAS.exec(t);
    if (dsp && dsp.index > 40) t = t.slice(0, dsp.index);

    /* E, quando não há despedida, o bloco de contato se denuncia pelo
       telefone: "T +55 11 4022-9596". Texto de negociação não costuma trazer
       o número no meio da frase — e, se trouxer, o que vem antes fica. */
    const tel = /\b[TMF]?\s*\+55[\s\d().-]{8,}/.exec(t);
    if (tel && tel.index > 40) t = t.slice(0, tel.index);

    return t.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  }

  function naFila() {
    return todas().filter(function (m) { return m.estado === 'fila' || m.estado === 'erro'; });
  }

  global.IADEmail = {
    carregar: carregar, carregadas: carregadas, erro: erro, esquecer: esquecer,
    disponivel: disponivel, todas: todas,
    carregarCaixas: carregarCaixas, minhasCaixas: minhasCaixas,
    conversas: conversas, chaveDaConversa, conversasDaOportunidade: conversasDaOportunidade,
    paraCasar: paraCasar, casar: casar, naFila: naFila, limpo: limpo,
    naoLidasDaOp: naoLidasDaOp, totalNaoLidas: totalNaoLidas,
    endereco: endereco, dominio: dominio, ehGratuito: ehGratuito,
    dominiosDaCasa: dominiosDaCasa, ehDaCasa: ehDaCasa,
    contatoDoEndereco: contatoDoEndereco, contaDoDominio: contaDoDominio,
    negociacaoDaConta: negociacaoDaConta, GRATUITOS: GRATUITOS
  };
})(window);
