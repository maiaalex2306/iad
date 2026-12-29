/* Decision Engine: IAD, Evidence Age, Decision Velocity, Coverage,
   Proposal Gates, Forecast e Next Best Decision. Regras primeiro; IA depois. */
(function (global) {
  'use strict';

  const P = global.IADPlaybook;
  const Store = global.IADStore;

  function iad(op) {
    return P.DIMENSOES.reduce(function (soma, d) { return soma + (op.dims[d.id] || 0); }, 0);
  }

  function diasEntre(dataISO, referencia) {
    const a = new Date(dataISO + 'T00:00:00');
    const b = referencia ? new Date(referencia + 'T00:00:00') : new Date();
    return Math.max(0, Math.floor((b - a) / 86400000));
  }

  function eventosDeDecisao(op) {
    return (op.eventos || []).filter(function (e) { return e.tipo === 'decision'; });
  }

  /* Evidence Age: dias desde a última evidência do CLIENTE.
     Atividade do vendedor não zera o contador — por definição. */
  function evidenceAge(op, decisoesProntas) {
    const decisoes = decisoesProntas || eventosDeDecisao(op);
    if (!decisoes.length) return diasEntre(op.criadoEm);
    const maisRecente = decisoes.reduce(function (max, e) { return e.data > max ? e.data : max; }, decisoes[0].data);
    return diasEntre(maisRecente);
  }

  /* A DATA da última evidência, não a idade dela.

     `evidenceAge` devolve dias, e dias não dão para comparar com a data em que
     NÓS fizemos alguma coisa. Essa comparação é o que distingue "o cliente
     sumiu" de "o cliente falou e nós não voltamos" — duas situações que a fila
     vinha tratando como a mesma, com a legenda da primeira. */
  function ultimaEvidenciaEm(op) {
    const decisoes = eventosDeDecisao(op);
    if (!decisoes.length) return '';
    return decisoes.reduce(function (max, e) { return e.data > max ? e.data : max; }, decisoes[0].data);
  }

  /* Os canais em que o cliente ESCREVE e fica esperando.

     A distinção importa e quase me escapou. Numa reunião, numa visita ou numa
     ligação os dois lados estiveram presentes: o cliente "se manifestou", mas
     ninguém ficou devendo resposta ao sair da sala. Num e-mail, num WhatsApp
     ou numa mensagem de LinkedIn, ele escreveu e foi embora esperando.

     Sem esta lista, a regra transformaria metade da carteira em "o cliente
     está esperando" — e um balde que contém tudo não prioriza nada, que é
     exatamente o defeito que ele veio consertar. */
  const CANAIS_DE_ESPERA = ['e-mail', 'email', 'whatsapp', 'linkedin', 'linkedhelper', 'linked helper'];

  /* Quantos dias uma resposta continua sendo uma RESPOSTA. Passou disso, a
     conversa não continua: ela recomeça — e aí o enquadramento certo é o do
     resgate, que já existe e diz outra coisa ("requalifique ou encerre"). */
  const DIAS_DA_RESPOSTA = 30;

  /* A ÚLTIMA COISA QUE O CLIENTE DISSE, com as palavras dele.

     Estava guardada e não aparecia em lugar nenhum da tela do dia. O cartão
     dizia "175 dias sem evidência do cliente" sobre um negócio em que o
     cliente tinha escrito "Bom dia muito obrigado !!!" — e quem lê o cartão
     não tem como saber se aquilo foi um "manda a proposta" ou um "não me
     procure mais". São decisões opostas sobre o que fazer hoje.

     `frase` é o trecho literal quando a IA separou a evidência; `titulo` é o
     texto da mensagem quando ela veio de uma importação do LinkedIn. Nos dois
     casos é o cliente falando. */
  function ultimaFalaDoCliente(op) {
    const decisoes = eventosDeDecisao(op);
    if (!decisoes.length) return null;
    const ultima = decisoes.reduce(function (m, e) { return e.data > m.data ? e : m; }, decisoes[0]);
    const texto = String(ultima.frase || ultima.titulo || '').trim();
    if (!texto) return null;
    return { texto: texto, data: ultima.data, canal: ultima.canal || '',
      dias: diasEntre(ultima.data), forca: ultima.forca || '' };
  }

  function esperaDoCliente(op, nossoEm) {
    const decisoes = eventosDeDecisao(op);
    if (!decisoes.length) return null;
    const ultima = decisoes.reduce(function (m, e) { return e.data > m.data ? e : m; }, decisoes[0]);
    const canal = String(ultima.canal || '').trim().toLowerCase();
    if (CANAIS_DE_ESPERA.indexOf(canal) === -1) return null;
    if (nossoEm && ultima.data <= nossoEm) return null;
    const dias = diasEntre(ultima.data);
    if (dias < 1 || dias > DIAS_DA_RESPOSTA) return null;
    return { desde: ultima.data, dias: dias, canal: ultima.canal, titulo: ultima.titulo || '' };
  }

  function faixaEvidencia(dias) {
    return P.FAIXAS_EVIDENCIA.find(function (f) { return dias <= f.max; });
  }

  /* Decision Velocity: microdecisões comprovadas nos últimos 30 dias. */
  function decisionVelocity(op, decisoesProntas) {
    const decisoes = decisoesProntas || eventosDeDecisao(op);
    return decisoes.filter(function (e) { return diasEntre(e.data) <= 30; }).length;
  }

  function stakeholdersDaOp(op) {
    return (op.stakeholders || []).map(function (id) { return Store.contato(id); }).filter(Boolean);
  }

  /* Coverage: papéis críticos do buying group com relacionamento real. */
  function mobilizadores(op) {
    return stakeholdersDaOp(op).filter(function (p) {
      return P.PERFIS_MOBILIZADORES.indexOf(p.perfil) !== -1;
    });
  }

  function bloqueadores(op) {
    return stakeholdersDaOp(op).filter(function (p) { return p.perfil === 'bloqueador'; });
  }

  function coverage(op) {
    const pessoas = stakeholdersDaOp(op);
    const papeisPresentes = new Set(pessoas.map(function (p) { return p.papel; }));
    const criticosCobertos = P.PAPEIS_CRITICOS.filter(function (papel) { return papeisPresentes.has(papel); });
    const engajados = pessoas.filter(function (p) { return p.sentimento === 'favoravel' || p.sentimento === 'neutro'; });
    const resistentes = pessoas.filter(function (p) { return p.sentimento === 'resistente'; });
    const favoraveis = pessoas.filter(function (p) { return p.sentimento === 'favoravel'; });
    /* Resistência de quem assina não é a mesma coisa que resistência de quem
       opera: uma trava o negócio, a outra atrasa. */
    const resistentesCriticos = resistentes.filter(function (p) {
      return P.PAPEIS_CRITICOS.indexOf(p.papel) !== -1;
    });
    return {
      resistentes: resistentes.length,
      favoraveis: favoraveis.length,
      resistentesCriticos: resistentesCriticos,
      naoAcessados: pessoas.filter(function (p) { return p.sentimento === 'nao_acessado'; }).length,
      mapeados: pessoas.length,
      papeis: papeisPresentes.size,
      criticosCobertos: criticosCobertos.length,
      criticosTotal: P.PAPEIS_CRITICOS.length,
      percentual: Math.round((criticosCobertos.length / P.PAPEIS_CRITICOS.length) * 100),
      engajados: engajados.length,
      temEconomicBuyer: papeisPresentes.has('Decisor econômico'),
      temChampion: papeisPresentes.has('Champion / Mobilizer'),
      mobilizadores: pessoas.filter(function (p) {
        return P.PERFIS_MOBILIZADORES.indexOf(p.perfil) !== -1;
      }).length,
      bloqueadores: pessoas.filter(function (p) { return p.perfil === 'bloqueador'; }).length,
      naoClassificados: pessoas.filter(function (p) { return !p.perfil || p.perfil === 'nao_classificado'; }).length,
      faltando: P.PAPEIS_CRITICOS.filter(function (papel) { return !papeisPresentes.has(papel); })
    };
  }

  /* Proposal Gate: a proposta é consequência da qualificação. */
  function gates(op) {
    const itens = P.GATES_PROPOSTA.map(function (g) {
      const dim = P.DIMENSOES.find(function (d) { return d.id === g.dim; });
      const atual = op.dims[g.dim] || 0;
      return { dim: g.dim, nome: dim.nome, min: g.min, atual: atual, ok: atual >= g.min };
    });
    const aprovados = itens.filter(function (i) { return i.ok; }).length;
    return {
      itens: itens,
      aprovados: aprovados,
      total: itens.length,
      prontidao: Math.round((aprovados / itens.length) * 100),
      liberado: aprovados === itens.length,
      pendentes: itens.filter(function (i) { return !i.ok; })
    };
  }

  const ORDEM_ETAPAS = P.ETAPAS;
  function indiceEtapa(op) { return ORDEM_ETAPAS.indexOf(op.etapa); }
  function depoisDaProposta(op) { return indiceEtapa(op) >= ORDEM_ETAPAS.indexOf('Proposta'); }

  /* Saúde: etapa não entra na conta. Só decisão, movimento e consenso. */
  function saude(op, base) {
    const pontos = base ? base.iad : iad(op);
    const idade = base ? base.evidenceAge : evidenceAge(op);
    const cob = base ? base.coverage : coverage(op);
    const g = base ? base.gates : gates(op);

    let score = (pontos / P.IAD_MAXIMO) * 45;
    score += Math.max(0, 25 - idade) / 25 * 20;
    score += (cob.percentual / 100) * 20;
    score += (g.prontidao / 100) * 15;
    if (!cob.temEconomicBuyer && depoisDaProposta(op)) score -= 12;
    if (cob.mapeados <= 1) score -= 8;
    return Math.max(0, Math.min(100, Math.round(score)));
  }

  /* Os quatro grupos que aparecem quando se separa etapa de decisão. */
  function classificar(op, base) {
    const pontos = base ? base.iad : iad(op);
    const idade = base ? base.evidenceAge : evidenceAge(op);
    const cob = base ? base.coverage : coverage(op);
    /* Nutrição antes de tudo, inclusive de Zumbi.

       Um negócio em nutrição fica meses sem evidência por definição — é o
       combinado. Deixá-lo virar Zumbi seria o app cobrando silêncio que ele
       mesmo autorizou, e a fila de requalificação encheria de conta que não
       tem nada de errado. */
    if (op.nutricao) {
      return { id: 'nutricao', rotulo: 'Em nutrição',
        desc: 'A conta ainda não está pronta. Fora da previsão, na agenda.' };
    }
    if (idade > 30) return { id: 'zumbi', rotulo: 'Zumbi', desc: 'Sem evidência nova do comprador há mais de 30 dias.' };
    /* Etapa adiantada não é avanço: sem maturidade, sem gate ou sem decisor econômico, é falso avanço. */
    if (depoisDaProposta(op) && (pontos < P.IAD_MADURO || !(base ? base.gates : gates(op)).liberado || !cob.temEconomicBuyer)) {
      return { id: 'falso', rotulo: 'Falso avançado', desc: 'Etapa adiantada, decisão imatura.' };
    }
    if (!depoisDaProposta(op) && pontos >= P.IAD_MADURO) return { id: 'oculto', rotulo: 'Oculto promissor', desc: 'Decisão madura antes da etapa indicar.' };
    if (pontos >= P.IAD_MADURO && idade <= 14 && cob.percentual >= 50) {
      return { id: 'real', rotulo: 'Negócio real', desc: 'Decisão madura, movimento recente e consenso em construção.' };
    }
    return { id: 'construcao', rotulo: 'Em construção', desc: 'Decisão ainda sendo formada.' };
  }

  /* Nutrição vencida: passou a data de voltar a olhar. É o que a fila de
     Revisão precisa mostrar — nutrição sem cobrança é esquecimento com nome
     bonito. */
  function nutricaoVencida(op) {
    if (!op.nutricao || !op.nutricao.revisarEm) return false;
    return op.nutricao.revisarEm <= global.IADStore.hoje();
  }

  /* Next Best Decision: qual decisão precisa ocorrer DENTRO do cliente agora.
     A ordem importa — problema antes de impacto, stakeholders antes de consenso. */
  const ORDEM_DECISAO = ['problema', 'prioridade', 'impacto', 'stakeholders', 'criterios', 'processo', 'consenso', 'risco'];

  function nextBestDecision(op, base) {
    const cob = base ? base.coverage : coverage(op);

    if (depoisDaProposta(op) && !cob.temEconomicBuyer) {
      const dim = P.DIMENSOES.find(function (d) { return d.id === 'stakeholders'; });
      return {
        dimensao: dim,
        critico: true,
        decisao: 'O decisor econômico precisa entrar na conversa antes de qualquer nova revisão de proposta.',
        acao: dim.canais.whatsapp,
        canais: dim.canais,
        conteudo: dim.conteudo
      };
    }

    const idade = base ? base.evidenceAge : evidenceAge(op);
    const alvo = ORDEM_DECISAO.find(function (id) { return (op.dims[id] || 0) < 2; });
    if (!alvo) {
      return {
        dimensao: null,
        critico: idade > 14,
        decisao: 'As oito decisões estão comprovadas. A próxima decisão é a formalização: data de assinatura e liberação orçamentária.',
        acao: 'Feche o Mutual Action Plan com data de assinatura e responsáveis dos dois lados.',
        canais: null,
        conteudo: 'Mutual Action Plan'
      };
    }

    const dim = P.DIMENSOES.find(function (d) { return d.id === alvo; });
    const nivel = op.dims[alvo] || 0;
    return {
      dimensao: dim,
      critico: idade > 21,
      decisao: dim.pergunta,
      acao: nivel === 0 ? dim.canais.whatsapp : dim.canais.email,
      canais: dim.canais,
      conteudo: dim.conteudo,
      evidenciasAceitas: dim.evidencias
    };
  }

  /* ---------------- Sinais: o relógio do comprador ----------------

     A Idade da Evidência mede o nosso registro. Isto mede o comportamento
     dele. São dois relógios de propósito, e é a diferença entre os dois que
     interessa: evidência velha com sinal novo é o comprador andando enquanto
     o CRM ficou parado — e é exatamente aí que a conversa tem hora marcada.

     Nada disto entra em `iad()`, `saude()` nem `classificar()`. Sinal que
     mexesse na nota transformaria o IAD num contador de cliques, que é o que
     todo CRM já é e o motivo de nenhum deles saber dizer se o negócio existe. */
  function sinaisDaOp(op) {
    return Store.sinaisDaOportunidade ? Store.sinaisDaOportunidade(op) : [];
  }

  function sinaisRecentes(op, dias) {
    const janela = dias || P.JANELA_SINAL;
    return sinaisDaOp(op).filter(function (s) { return diasEntre(s.quando) <= janela; });
  }

  /* PERF-25: equivalente a sinaisRecentes(op, dias).length, sem
     criar/ordenar arrays para desenhar somente o contador da aba. */
  function contarSinaisRecentes(op, dias) {
    const janela = dias || P.JANELA_SINAL;
    if (!Store.contarSinaisDaOportunidade)
      return sinaisRecentes(op, dias).length;
    return Store.contarSinaisDaOportunidade(op, function (s) {
      return diasEntre(s.quando) <= janela;
    });
  }

  function sinaisFortes(op, dias) {
    return sinaisRecentes(op, dias).filter(function (s) {
      return (s.peso || 0) >= P.PESO_SINAL_FORTE;
    });
  }

  /* Dias desde o último sinal. Sem sinal nenhum devolve null, e não um número
     grande: "nunca houve sinal" e "o último sinal foi há muito tempo" são
     coisas diferentes, e enfiar as duas no mesmo inteiro faria a tela mentir
     para quem acabou de cadastrar a conta. */
  function idadeDoSinal(op) {
    const lista = sinaisDaOp(op);
    if (!lista.length) return null;
    const maisRecente = lista.reduce(function (max, s) {
      return String(s.quando) > max ? String(s.quando) : max;
    }, String(lista[0].quando));
    return diasEntre(maisRecente);
  }

  /* A hora certa, com nome e critério.

     Não é "ele clicou, ligue agora". É: o comportamento dele está à frente do
     que registramos. Duas condições, as duas necessárias — sinal forte dentro
     da janela E evidência parada há mais tempo do que o sinal. Sem a segunda,
     isto viraria alerta em toda conta ativa e seria desligado na primeira
     semana, como todo alerta que toca sempre. */
  function momento(op, idadeBase) {
    /* PERF-21: o resumo ja calculou evidenceAge. Buscar sinais apenas
       quando ha possibilidade de alerta, em UMA consulta por oportunidade.
       Nenhum cache cruza usuario, tenant, filtros ou revisoes. */
    const idadeEvidencia = idadeBase === undefined ? evidenceAge(op) : idadeBase;
    if (idadeEvidencia <= 14) return null;
    const lista = sinaisDaOp(op);
    if (!lista.length) return null;
    const fortes = lista.filter(function (s) {
      return diasEntre(s.quando) <= P.JANELA_SINAL &&
        (s.peso || 0) >= P.PESO_SINAL_FORTE;
    });
    if (!fortes.length) return null;
    /* A idade considera todos os sinais, nao somente os fortes/recentes.
       Preserva tie-break e a ordenacao da implementacao anterior. */
    const maisRecente = lista.reduce(function (max, s) {
      return String(s.quando) > max ? String(s.quando) : max;
    }, String(lista[0].quando));
    const idadeSinal = diasEntre(maisRecente);
    if (idadeSinal >= idadeEvidencia) return null;

    const maior = fortes.reduce(function (m, s) { return (s.peso || 0) > (m.peso || 0) ? s : m; }, fortes[0]);
    return {
      sinais: fortes,
      principal: maior,
      idadeSinal: idadeSinal,
      idadeEvidencia: idadeEvidencia,
      /* Quantos dias o comprador andou sem que o registro andasse junto. */
      atraso: idadeEvidencia - idadeSinal
    };
  }

  function alertas(op, base, diagnosticoFila) {
    const lista = [];
    const idade = base ? base.evidenceAge : evidenceAge(op);
    const cob = base ? base.coverage : coverage(op);
    const g = base ? base.gates : gates(op);
    const f = faixaEvidencia(idade);

    if (idade > 14) lista.push({ tipo: 'evidencia', nivel: idade > 30 ? 'alto' : 'medio', texto: idade + ' dias sem evidência do comprador (' + f.rotulo + ').' });
    if (cob.mapeados <= 1) lista.push({ tipo: 'single', nivel: 'alto', texto: 'Venda single-threaded: depende de uma única pessoa.' });
    if (depoisDaProposta(op) && !cob.temEconomicBuyer) lista.push({ tipo: 'papel', nivel: 'alto', texto: 'Em proposta ou adiante sem acesso ao decisor econômico.' });
    if (depoisDaProposta(op) && !g.liberado) lista.push({ tipo: 'gate', nivel: 'alto', texto: 'Proposta emitida com prontidão de apenas ' + g.prontidao + '%.' });
    if (!cob.temChampion) lista.push({ tipo: 'papel', nivel: 'medio', texto: 'Nenhum champion identificado no grupo comprador.' });
    if (cob.mapeados && !cob.mobilizadores) {
      lista.push({ tipo: 'mobilizador', nivel: 'alto', texto: 'Nenhum mobilizador no grupo: ninguém ali move a decisão por dentro.' });
    }
    if (cob.bloqueadores) {
      lista.push({ tipo: 'mobilizador', nivel: 'medio', texto: cob.bloqueadores + ' bloqueador(es) identificado(s) no grupo comprador.' });
    }
    /* A posição de cada pessoa era preenchida e não gerava nada. Quem decide
       estar contra é o sinal mais caro de ignorar. */
    if (cob.resistentesCriticos && cob.resistentesCriticos.length) {
      const nomes = cob.resistentesCriticos.map(function (p) { return p.nome + ' (' + p.papel + ')'; }).join(', ');
      lista.push({ tipo: 'posicao', nivel: 'alto', texto: 'Resistência em papel crítico: ' + nomes + '.' });
    } else if (cob.mapeados >= 2 && !cob.favoraveis) {
      lista.push({ tipo: 'posicao', nivel: 'medio', texto: 'Ninguém favorável no grupo comprador: nenhum aliado declarado.' });
    }
    if (cob.mapeados >= 3 && cob.naoAcessados >= Math.ceil(cob.mapeados / 2)) {
      lista.push({ tipo: 'posicao', nivel: 'medio', texto: cob.naoAcessados + ' de ' + cob.mapeados + ' pessoas ainda não acessadas.' });
    }
    const ins = op.insight || {};
    if ((op.dims.problema || 0) === 2 && ins.estado !== 'aceito') {
      lista.push({ tipo: 'insight', nivel: 'medio', texto: 'Problema comprovado, mas o cliente ainda não adotou nosso reenquadramento.' });
    }
    if ((base && base.velocity !== undefined ? base.velocity : decisionVelocity(op)) === 0) {
      lista.push({ tipo: 'velocity', nivel: 'medio', texto: 'Decision Velocity zerada nos últimos 30 dias.' });
    }

    /* O único alerta deste app que aponta para uma oportunidade em vez de
       um risco: aqui o comprador se mexeu e nós não soubemos usar. */
    const mom = momento(op, idade);
    /* PERF-22: compartilhar somente nesta execucao de fila() o momento
       ja calculado para os alertas. Nao persiste referencias nem visibilidade
       entre usuario, tenant, revisao, sincronizacao ou navegacao. */
    if (diagnosticoFila) diagnosticoFila.momento = mom;
    if (mom) {
      lista.push({ tipo: 'momento', nivel: 'alto',
        texto: 'Comportamento à frente do registro: ' + mom.principal.titulo +
          ' há ' + mom.idadeSinal + ' dia(s), com a evidência parada há ' + mom.idadeEvidencia + '. É a hora de falar.' });
    }

    const comp = base && Object.prototype.hasOwnProperty.call(base, 'compromisso')
      ? base.compromisso : compromisso(op);
    if (comp && comp.vencido) {
      lista.push({ tipo: 'compromisso', nivel: 'alto', texto: 'Compromisso vencido há ' + comp.diasAtraso + ' dia(s): ' + comp.texto + '.' });
    } else if (!comp) {
      lista.push({ tipo: 'compromisso', nivel: 'medio', texto: 'Nenhum próximo passo combinado com data.' });
    }
    if ((op.adiamentos || 0) >= 2) {
      lista.push({ tipo: 'adiamento', nivel: 'alto', texto: 'Data de fechamento adiada ' + op.adiamentos + ' vezes.' });
    }
    const aut = autoria(op, base && base.decisoes);
    if (aut.total >= 3 && aut.concentracao === 1 && aut.principal) {
      lista.push({ tipo: 'autoria', nivel: 'medio', texto: 'Todas as evidências vieram de ' + aut.principal.nome + '.' });
    }
    P.DIMENSOES.forEach(function (d) {
      const nota = op.dims[d.id] || 0;
      if (nota >= 3 && !podeComprovar(op, d.id, nota, base && base.evidenciasPorDimensao)) {
        lista.push({ tipo: 'comprovacao', nivel: 'medio',
          texto: d.nome + ' está em ' + nota + ' (' + (nota === 4 ? 'documentado' : 'testado') +
            ') sem evidência do cliente com essa força.' });
      }
    });
    return lista;
  }

  /* PERF-02: índice de atrasos opcional por execução da fila. Os consumidores
     isolados de E.resumo continuam usando a rotina original, sem mudança. */
  function resumo(op, atrasadasIndex) {
    /* PERF-22: terceiro argumento opcional e restrito a fila().
       Preservar a assinatura publica original para consumidores legados. */
    const diagnosticoFila = arguments[2];
    /* PERF-04 P5: idade da evidência calculada uma única vez por resumo.
       Não cachear entre renders, revisões, usuários ou empresas. */
    /* Histórico vazio: evitar inclusive a chamada do extrator. Este caminho
       mantém compatibilidade com o teste isolado PERF-04 P5 e reduz custo em
       leads novos sem evento. */
    const decisoes = op.eventos && op.eventos.length ? eventosDeDecisao(op) : [];
    const evidenciasPorDimensao = decisoes.length
      ? agruparEvidenciasDaDecisao(decisoes) : Object.create(null);
    const idade = evidenceAge(op, decisoes);
    const pontos = iad(op);
    const cobertura = coverage(op);
    const proposta = gates(op);
    const velocidade = decisionVelocity(op, decisoes);
    const proximoCompromisso = compromisso(op);
    /* PERF-13D: cada resumo compartilha dependencias SOMENTE nesta chamada.
       Nenhum cache sobrevive a edicoes, revisoes, troca de usuario ou tenant.
       Os metodos publicos continuam independentes quando chamados sem base. */
    const base = { iad: pontos, evidenceAge: idade, coverage: cobertura,
      gates: proposta, velocity: velocidade, compromisso: proximoCompromisso,
      decisoes: decisoes, evidenciasPorDimensao: evidenciasPorDimensao };
    return {
      op: op,
      conta: Store.conta(op.contaId),
      iad: pontos,
      evidenceAge: idade,
      faixa: faixaEvidencia(idade),
      velocity: velocidade,
      coverage: cobertura,
      gates: proposta,
      saude: saude(op, base),
      classe: classificar(op, base),
      nbd: nextBestDecision(op, base),
      alertas: alertas(op, base, diagnosticoFila),
      compromisso: proximoCompromisso,
      lacunas: lacunas(op, base),
      tempoNaEtapa: tempoNaEtapa(op),
      delta: deltaSemana(op, decisoes),
      autoria: autoria(op, decisoes),
      tarefasAtrasadas: atrasadasIndex ? (atrasadasIndex[op.id] || 0) : tarefasAtrasadas(op)
    };
  }

  /* Tarefa aberta com vencimento no passado.

     O cartão do pipeline mostrava tempo sem evidência, adiamentos e
     compromisso vencido, mas não mostrava a coisa mais simples de todas: que
     alguém tinha uma tarefa para fazer e não fez. O vendedor via o cartão,
     não via atraso nenhum, e ia procurar o atraso na tela de Tarefas. Duas
     telas para uma pergunta que cabe no cartão. */
  function tarefasAtrasadas(op) {
    const hoje = Store.hoje();
    return (Store.dados().tarefas || []).filter(function (t) {
      return t.oportunidadeId === op.id && t.status === 'aberta' &&
        t.vencimento && t.vencimento < hoje;
    }).length;
  }

  /* ---------- Agregações para o painel ---------- */

  function mesDe(op) {
    const d = op.fechamentoPrevisto || op.criadoEm;
    return d ? d.slice(0, 7) : '';
  }

  function rotuloMes(mes) {
    const nomes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    const partes = mes.split('-');
    return nomes[Number(partes[1]) - 1] + '/' + partes[0].slice(2);
  }

  function segmentoDe(op) {
    const c = Store.conta(op.contaId);
    return (c && c.segmento) || 'Sem segmento';
  }

  function filtrar(oportunidades, filtros) {
    const f = filtros || {};
    return oportunidades.filter(function (o) {
      if (f.periodo && f.periodo !== 'todos' && mesDe(o) !== f.periodo) return false;
      if (f.segmento && f.segmento !== 'todos' && segmentoDe(o) !== f.segmento) return false;
      return true;
    });
  }

  function mesesDisponiveis(oportunidades) {
    const meses = {};
    oportunidades.filter(function (o) { return !o.desfecho; }).forEach(function (o) {
      const m = mesDe(o);
      if (m) meses[m] = true;
    });
    return Object.keys(meses).sort();
  }

  function segmentosDisponiveis(oportunidades) {
    const segs = {};
    oportunidades.forEach(function (o) { segs[segmentoDe(o)] = true; });
    return Object.keys(segs).sort();
  }

  /* Saúde em três faixas — é o que colore quase todos os gráficos. */
  function faixaSaude(r) {
    if (r.classe.id === 'zumbi') return 'zumbi';
    if (r.classe.id === 'real' || r.classe.id === 'oculto') return 'saudavel';
    return 'risco';
  }

  function porMes(resumos) {
    const mapa = {};
    resumos.forEach(function (r) {
      const m = mesDe(r.op);
      if (!m) return;
      mapa[m] = mapa[m] || { mes: m, rotulo: rotuloMes(m), qtd: 0, valor: 0, saudavel: 0, risco: 0, zumbi: 0 };
      mapa[m].qtd += 1;
      mapa[m].valor += r.op.valor || 0;
      mapa[m][faixaSaude(r)] += r.op.valor || 0;
    });
    return Object.keys(mapa).sort().map(function (k) { return mapa[k]; });
  }

  function porSegmento(resumos) {
    const mapa = {};
    resumos.forEach(function (r) {
      const seg = segmentoDe(r.op);
      mapa[seg] = mapa[seg] || { segmento: seg, qtd: 0, valor: 0, somaIad: 0, saudavel: 0, risco: 0, zumbi: 0 };
      mapa[seg].qtd += 1;
      mapa[seg].valor += r.op.valor || 0;
      mapa[seg].somaIad += r.iad;
      mapa[seg][faixaSaude(r)] += r.op.valor || 0;
    });
    return Object.keys(mapa).map(function (k) {
      const m = mapa[k];
      m.iadMedio = m.qtd ? m.somaIad / m.qtd : 0;
      return m;
    }).sort(function (a, b) { return b.valor - a.valor; });
  }

  function porEtapa(resumos) {
    return P.ETAPAS.filter(function (e) { return e !== 'Venda'; }).map(function (etapa) {
      const doGrupo = resumos.filter(function (r) { return r.op.etapa === etapa; });
      return {
        etapa: etapa,
        qtd: doGrupo.length,
        valor: doGrupo.reduce(function (s, r) { return s + (r.op.valor || 0); }, 0),
        saudavel: doGrupo.filter(function (r) { return faixaSaude(r) === 'saudavel'; })
          .reduce(function (s, r) { return s + (r.op.valor || 0); }, 0),
        iadMedio: doGrupo.length ? doGrupo.reduce(function (s, r) { return s + r.iad; }, 0) / doGrupo.length : 0
      };
    }).filter(function (e) { return e.qtd; });
  }

  /* Matriz oportunidade × decisão: a carteira inteira em um quadro. */
  function matrizDecisoes(resumos, limite) {
    return resumos.slice()
      .sort(function (a, b) { return (b.op.valor || 0) - (a.op.valor || 0); })
      .slice(0, limite || 14)
      .map(function (r) {
        return {
          resumo: r,
          titulo: r.op.titulo,
          conta: (r.conta && r.conta.nome) || '',
          valor: r.op.valor || 0,
          iad: r.iad,
          celulas: P.DIMENSOES.map(function (d) {
            const nota = r.op.dims[d.id] || 0;
            return {
              dimensao: d.nome,
              nota: nota,
              semProva: nota >= 3 && !podeComprovar(r.op, d.id, nota)
            };
          })
        };
      });
  }

  function distribuicaoEvidencia(resumos) {
    return P.FAIXAS_EVIDENCIA.map(function (f) {
      const doGrupo = resumos.filter(function (r) { return r.faixa.rotulo === f.rotulo; });
      return {
        rotulo: f.rotulo, classe: f.classe, qtd: doGrupo.length,
        valor: doGrupo.reduce(function (s, r) { return s + (r.op.valor || 0); }, 0)
      };
    });
  }

  /* Carteira: onde está o dinheiro e qual decisão o está segurando. */
  function carteira(oportunidades, atrasadasIndex, resumosProntos) {
    const abertas = oportunidades.filter(function (o) { return !o.desfecho; });
    /* PERF-04 P1: consumidores podem fornecer o índice já calculado.
       Sem ele (p.ex. Conversas), gerar UM índice das tarefas visíveis
       evita varredura completa por oportunidade. Array.map(resumo) passava
       indevidamente o índice numérico como segundo argumento de resumo. */
    let indice=atrasadasIndex;
    if (!indice) {
      indice=Object.create(null);
      const hoje=Store.hoje();
      (Store.dados().tarefas||[]).forEach(function(t) {
        if(t.oportunidadeId==null||t.status!=='aberta'||
           !t.vencimento||!(t.vencimento<hoje))return;
        indice[t.oportunidadeId]=(indice[t.oportunidadeId]||0)+1;
      });
    }
    const resumos = resumosProntos || abertas.map(function (op) { return resumo(op, indice); });
    /* PERF-04 P4: uma única agregação por resumo, sem filtros e reduções
       repetidos. Não reutilizar resultados entre tenants ou sessões. */
    let total = 0, somaIad = 0, somaAge = 0, somaCoverage = 0, somaProntidao = 0;
    let saudavel = 0, emRisco = 0, zumbi = 0;
    const porGrupo = {}, travas = {};
    resumos.forEach(function (r) {
      const valor = r.op.valor || 0;
      total += valor;
      somaIad += r.iad;
      somaAge += r.evidenceAge;
      somaCoverage += r.coverage.percentual;
      somaProntidao += r.gates.prontidao;
      const k = r.classe.id;
      porGrupo[k] = porGrupo[k] || { rotulo: r.classe.rotulo, valor: 0, qtd: 0 };
      porGrupo[k].valor += valor;
      porGrupo[k].qtd += 1;
      if (r.nbd.dimensao) {
        const d = r.nbd.dimensao.id;
        travas[d] = travas[d] || { nome: r.nbd.dimensao.nome, valor: 0, qtd: 0 };
        travas[d].valor += valor;
        travas[d].qtd += 1;
      }
      if (k === 'real' || k === 'oculto') saudavel += valor;
      if (k === 'falso' || k === 'construcao') emRisco += valor;
      if (k === 'zumbi') zumbi += valor;
    });
    const qtd = resumos.length;
    return {
      resumos: resumos,
      total: total,
      qtd: qtd,
      porGrupo: porGrupo,
      travas: Object.keys(travas).map(function (k) { return Object.assign({ id: k }, travas[k]); })
        .sort(function (a, b) { return b.valor - a.valor; }),
      iadMedio: qtd ? somaIad / qtd : 0,
      evidenceAgeMedio: qtd ? somaAge / qtd : 0,
      coverageMedio: qtd ? somaCoverage / qtd : 0,
      prontidaoMedia: qtd ? somaProntidao / qtd : 0,
      saudavel: saudavel,
      emRisco: emRisco,
      zumbi: zumbi
    };
  }

  function pesoForca(forca) {
    const f = P.FORCAS.find(function (x) { return x.id === forca; });
    return f ? f.peso : 1;
  }

  /* PERF-36K2: indice efemero da execucao de resumo, sem memo entre usuarios,
     tenants, revisoes ou data. Preserva ordem e igualdade estrita dos eventos.
     Provas de outras dimensoes continuam invisiveis para cada decisao. */
  function agruparEvidenciasDaDecisao(decisoes) {
    const grupos = Object.create(null);
    for (const e of decisoes) {
      if (typeof e.dimensao !== 'string') continue;
      if (!grupos[e.dimensao]) grupos[e.dimensao] = [];
      grupos[e.dimensao].push(e);
    }
    return grupos;
  }

  function evidenciasDaDimensao(op, dimensao, gruposProntos) {
    if (gruposProntos) return gruposProntos[dimensao] || [];
    return eventosDeDecisao(op).filter(function (e) { return e.dimensao === dimensao; });
  }

  /* Os degraus 3 e 4 são "testado" e "documentado". Nenhum dos dois é opinião
     do vendedor: os dois exigem que exista uma evidência do cliente com força
     à altura. Sem isso, a nota é o que o vendedor acha, e o que o vendedor
     acha mora no degrau 1.

     Na régua de três degraus isto era uma regra à parte, presa ao número 2.
     Agora é a própria escada: o mínimo de força sobe com o degrau. */

  function podeComprovar(op, dimensao, degrau, gruposProntos) {
    const exigido = P.FORCA_MINIMA_DO_DEGRAU[degrau || 3] || 0;
    if (!exigido) return true;
    return evidenciasDaDimensao(op, dimensao, gruposProntos).some(function (e) {
      return pesoForca(e.forca) >= exigido;
    });
  }

  /* Até onde esta decisão pode subir hoje, com a prova que existe.

     Antes cada tela fazia essa conta sozinha, e todas faziam a conta da
     régua velha: "se pediu 2 e não comprova, cai para 1". Com cinco degraus
     isso passou a errar dos dois lados — barrava o 2, que é só o cliente ter
     dito, e deixava passar 3 e 4 sem prova nenhuma. A conta é uma só e mora
     aqui: desce degrau a degrau até achar um que a evidência sustente. */
  function degrauPermitido(op, dimensao, pedida) {
    let n = Math.max(0, Math.min(P.NOTA_MAXIMA, Number(pedida) || 0));
    while (n > 0 && !podeComprovar(op, dimensao, n)) n--;
    return n;
  }

  /* Quem produziu as evidências. Se vier tudo da mesma pessoa, a conta
     inteira está apoiada nela — e agora isso é fato, não suposição. */
  function autoria(op, decisoesProntas) {
    const contagem = {};
    (decisoesProntas || eventosDeDecisao(op)).forEach(function (e) {
      if (!e.contatoId) return;
      contagem[e.contatoId] = (contagem[e.contatoId] || 0) + 1;
    });
    const ids = Object.keys(contagem);
    const total = ids.reduce(function (s, id) { return s + contagem[id]; }, 0);
    const principal = ids.sort(function (a, b) { return contagem[b] - contagem[a]; })[0];
    return {
      pessoas: ids.length,
      total: total,
      principal: principal ? Store.contato(principal) : null,
      concentracao: total ? (contagem[principal] || 0) / total : 0
    };
  }

  /* O compromisso combinado é o relógio mais honesto do funil:
     não mede o nosso esforço, mede a palavra do cliente. */
  function compromisso(op) {
    const c = op.proximoCompromisso;
    if (!c || !c.data) return null;
    const atraso = diasEntre(c.data);
    const vencido = new Date(c.data + 'T00:00:00') < new Date(Store.hoje() + 'T00:00:00');
    return {
      texto: c.texto || 'Próximo passo combinado',
      data: c.data,
      dono: c.dono || 'cliente',
      vencido: vencido,
      diasAtraso: vencido ? atraso : 0,
      diasAte: vencido ? 0 : diasEntre(Store.hoje(), c.data)
    };
  }

  function tempoNaEtapa(op) {
    return diasEntre(op.etapaDesde || op.criadoEm);
  }

  /* Mediana da própria carteira, não benchmark de mercado. */
  function medianaEtapaGanhos(oportunidades, etapa) {
    const tempos = oportunidades
      .filter(function (o) { return o.desfecho && o.desfecho.tipo === 'ganho'; })
      .map(function (o) { return o.desfecho.diasEmAberto || 0; })
      .filter(function (d) { return d > 0; })
      .sort(function (a, b) { return a - b; });
    if (!tempos.length) return null;
    const meio = Math.floor(tempos.length / 2);
    const total = tempos.length % 2 ? tempos[meio] : (tempos[meio - 1] + tempos[meio]) / 2;
    /* Aproximação: o tempo total dividido pelas etapas do processo. */
    return Math.round(total / P.ETAPAS.length);
  }

  /* Delta da semana: o que mudou na decisão nos últimos 7 dias. */
  function deltaSemana(op, decisoesProntas) {
    const recentes = (op.snapshots || []).filter(function (s) { return diasEntre(s.data) <= 7; });
    const evidencias = (decisoesProntas || eventosDeDecisao(op)).filter(function (e) { return diasEntre(e.data) <= 7; });
    const mudancas = recentes.filter(function (s) { return s.dimensaoAlterada; }).map(function (s) {
      const d = P.DIMENSOES.find(function (x) { return x.id === s.dimensaoAlterada; });
      return { nome: d ? d.nome : s.dimensaoAlterada, de: s.de, para: s.para };
    });
    const ganho = mudancas.reduce(function (soma, m) { return soma + ((m.para || 0) - (m.de || 0)); }, 0);
    return { iadDelta: ganho, evidencias: evidencias.length, mudancas: mudancas };
  }

  /* Série para a curva do IAD: um ponto por snapshot, do mais antigo ao mais novo. */
  function curva(op) {
    const pontos = (op.snapshots || []).map(function (s) {
      const d = s.dimensaoAlterada ? P.DIMENSOES.find(function (x) { return x.id === s.dimensaoAlterada; }) : null;
      return { data: s.data, iad: s.iad, dimensao: d ? d.nome : null, de: s.de, para: s.para };
    });
    if (op.desfecho) pontos.push({ data: op.desfecho.data, iad: op.desfecho.iadFinal, dimensao: null, fecho: true });
    return pontos;
  }

  /* Histórico unificado: evidência, atividade, pontuação e mudanças de sistema
     na mesma linha do tempo, em ordem. */
  function historico(op) {
    return (op.eventos || []).slice().sort(function (a, b) {
      return b.data.localeCompare(a.data);
    });
  }

  /* Sugestão de dimensão a partir do texto da evidência: pura palavra-chave,
     visível e sempre editável pelo vendedor. Não é IA, e não finge ser. */
  const PISTAS = {
    problema: ['problema', 'perda', 'retrabalho', 'parada', 'gargalo', 'desperdicio', 'reclamacao', 'dificuldade', 'falha'],
    prioridade: ['prazo', 'urgente', 'trimestre', 'meta', 'safra', 'cronograma', 'adiar', 'este ano', 'orcamento anual'],
    impacto: ['payback', 'roi', 'retorno', 'economia', 'business case', 'calculo', 'numeros', 'r$', 'reducao de custo', 'estimativa'],
    criterios: ['criterio', 'requisito', 'checklist', 'rfp', 'comparativo', 'avaliacao', 'especificacao', 'edital'],
    stakeholders: ['cfo', 'ceo', 'diretor', 'gerente', 'apresentou', 'incluiu', 'entrou', 'participou', 'convidou', 'novo decisor'],
    consenso: ['reuniao interna', 'alinhou', 'alinhamento', 'apoio', 'encaminhou', 'comite', 'internamente', 'defendeu'],
    risco: ['piloto', 'prova de conceito', 'poc', 'referencia', 'visita', 'sla', 'garantia', 'teste', 'seguranca'],
    processo: ['contrato', 'juridico', 'assinatura', 'homologacao', 'cadastro', 'compras', 'alcada', 'aprovacao', 'faturamento']
  };
  const ORDEM_DESEMPATE = ['processo', 'consenso', 'stakeholders', 'risco', 'criterios', 'impacto', 'prioridade', 'problema'];

  function sugerirDimensao(texto) {
    if (!texto) return null;
    const limpo = texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    let melhor = null, melhorPontos = 0;
    ORDEM_DESEMPATE.forEach(function (id) {
      const pontos = PISTAS[id].filter(function (pista) { return limpo.indexOf(pista) !== -1; }).length;
      if (pontos > melhorPontos) { melhorPontos = pontos; melhor = id; }
    });
    return melhor;
  }

  /* O que falta, em ordem, com o caminho para resolver cada item.
     Responde à pergunta que o vendedor faz olhando a tela: e agora? */
  function lacunas(op, base) {
    const lista = [];
    const cob = base ? base.coverage : coverage(op);
    const gruposProntos = base && base.evidenciasPorDimensao;

    ORDEM_DECISAO.forEach(function (id) {
      const d = P.DIMENSOES.find(function (x) { return x.id === id; });
      const nota = op.dims[id] || 0;
      const provas = evidenciasDaDimensao(op, id, gruposProntos);

      /* Degrau alto sem evidência à altura é lacuna de PROVA, não de nota: a
         decisão está marcada como testada ou documentada e nada no histórico
         do cliente sustenta isso. */
      if (nota >= 3 && !podeComprovar(op, id, nota, gruposProntos)) {
        lista.push({
          tipo: 'comprovacao',
          dimensao: d,
          nota: nota,
          titulo: d.nome,
          falta: 'Está em ' + nota + ', ' + (nota === 4 ? 'documentado' : 'testado') +
            ', e nenhuma evidência do cliente com essa força sustenta isso.',
          comoProvar: d.evidencias[0],
          evidencias: d.evidencias,
          registradas: provas.length,
          canal: d.canais.email,
          pontos: 0
        });
        return;
      }
      if (nota >= P.NOTA_MAXIMA) return;

      /* O que falta é sempre o PRÓXIMO degrau, escrito por extenso. Dizer
         "falta comprovar" era vago em três degraus e seria inútil em cinco:
         de 1 para 2 falta o cliente dizer, de 2 para 3 falta conferir, de 3
         para 4 falta o papel. São três trabalhos diferentes. */
      const proximo = nota + 1;
      const falta = nota === 0
        ? d.niveis[0]
        : 'Hoje é ' + d.niveis[nota].toLowerCase().replace(/\.$/, '') +
          '. Para chegar a ' + proximo + ': ' + d.niveis[proximo].toLowerCase();

      lista.push({
        tipo: 'dimensao',
        dimensao: d,
        nota: nota,
        titulo: d.nome,
        falta: falta,
        pergunta: d.pergunta,
        comoProvar: d.evidencias[0],
        evidencias: d.evidencias,
        registradas: provas.length,
        canal: nota === 0 ? d.canais.whatsapp : d.canais.email,
        pontos: P.NOTA_MAXIMA - nota
      });
    });

    if (cob.faltando.length) {
      lista.push({
        tipo: 'papel',
        papeis: cob.faltando,
        titulo: cob.faltando.length === 1 ? cob.faltando[0] : 'Papéis ausentes no grupo comprador',
        falta: 'Ninguém ocupa ' + (cob.faltando.length === 1 ? 'este papel' : 'estes papéis') + ': ' + cob.faltando.join(', ') + '.',
        comoProvar: 'Peça ao champion a apresentação a essas áreas e registre a evidência quando elas participarem.',
        pontos: 0
      });
    }

    if (cob.mapeados && !cob.mobilizadores) {
      lista.push({
        tipo: 'mobilizador',
        titulo: 'Nenhum mobilizador identificado',
        falta: 'O grupo tem ' + cob.mapeados + ' pessoa(s), mas nenhuma classificada como Go-Getter, Professor ou Cético.',
        comoProvar: 'Classifique os contatos pelo perfil e procure quem já mobilizou uma mudança antes.',
        pontos: 0
      });
    }

    const insight = op.insight || {};
    if (insight.estado !== 'aceito') {
      lista.push({
        tipo: 'insight',
        titulo: 'Insight comercial',
        falta: insight.estado === 'nenhum'
          ? 'Não há um reenquadramento formulado: estamos vendendo solução para um problema que o cliente já definiu sozinho.'
          : 'O insight foi ' + (insight.estado === 'formulado' ? 'formulado, mas não apresentado' : 'apresentado, mas o cliente ainda não o adotou') + '.',
        comoProvar: 'Evidência que resolve: o cliente repetir o reenquadramento como se fosse dele.',
        pontos: 0
      });
    }

    if (!compromisso(op)) {
      lista.push({
        tipo: 'compromisso',
        titulo: 'Próximo passo combinado',
        falta: 'Não há data combinada — sem isso não dá para saber se o negócio atrasou.',
        comoProvar: 'Feche uma data com o cliente e registre de quem é a vez.',
        pontos: 0
      });
    }

    return lista;
  }

  /* ---------------- A Fila ----------------

     O que fazer primeiro, com quem, por qual canal — e por quê.

     Isto substitui o `focoDoDia`, que acertava a ideia (o app procura o
     vendedor, em vez de esperar ser procurado) e errava três coisas que só
     apareceram quando a carteira do Alexandre chegou a 101 negócios:

     1. TUDO VIRAVA URGENTE. A régua era `evidenceAge > 30 → urgência 3`, e
        `evidenceAge` de quem nunca teve evidência conta a partir da criação.
        Noventa e oito leads importados de campanha nasceram com zero
        evidência, envelheceram, e a tela abriu com noventa e oito linhas
        vermelhas. Lista em que tudo é urgente não diz nada — e a primeira
        coisa que a pessoa faz é parar de olhar.

        A distinção que conserta: NUNCA COMEÇOU não é o mesmo que PAROU. Lead
        que nunca produziu evidência do cliente não é resgate atrasado; é
        triagem pendente. Vai para um balde próprio, fora da fila do dia.

     2. NINGUÉM TINHA NOME. A ação saía como "pergunte se isso acontece aí" —
        correta e inútil, porque não dizia a quem. Agora `quemProva()` cruza a
        decisão que falta com o papel que a prova e devolve a pessoa.

     3. O SINAL NÃO CHEGAVA AQUI. `momento()` — o comprador andou enquanto o
        registro ficou parado — é o melhor instante que este motor sabe
        calcular, e a tela do dia não o consultava. Agora ele é a segunda
        posição da escada, atrás só de compromisso vencido.

     A pontuação é aritmética pura: não chama IA, não custa nada, e cada
     posição sai com o motivo escrito. Número sem motivo é ranking de CRM, que
     é justamente o que ninguém obedece. */

  /* O sinal gravado tem `titulo` (copiado do catálogo quando nasce) e `tipo`.
     `rotulo` é campo do CATÁLOGO, não do registro — ler direto dele devolvia
     undefined e derrubava a fila inteira. */
  function rotuloDoSinal(s) {
    if (!s) return 'sinal';
    if (s.titulo) return s.titulo;
    const t = (P.TIPOS_SINAL || []).find(function (x) { return x.id === s.tipo; });
    return (t && t.rotulo) || 'sinal';
  }

  /* ================= POTENCIAL: vale a primeira hora? =================

     Ver o comentário de FAIXAS_POTENCIAL no playbook para o porquê. Aqui está
     o como, e ele é aritmética pura: nenhuma chamada de IA, nenhum token,
     nada que deixe de funcionar quando o assistente cai.

     Duas contas separadas, somadas so' no fim:

       PERFIL    0 a 50 — parece com quem compra da gente?
       INTERESSE 0 a 50 — ele já se mexeu?

     Separadas de propósito, porque pedem ações opostas. Perfil 45 com
     interesse 0 é um lead para TRABALHAR: a empresa certa, a pessoa certa, e
     ninguém falou com ela ainda. Interesse 40 com perfil 8 é curiosidade que
     consome tempo. A soma sozinha confundiria os dois em “45”, e o vendedor
     trataria os dois igual.

     Cada ponto vem com a frase que o explica (`porquês`), e isso não é
     enfeite: número de qualificação sem motivo é número que ninguém
     contesta — e qualificação que ninguém contesta nunca melhora. */

  /* Onde a decisão já andou alguma vez. É o ICP aprendido da própria
     carteira, e não uma lista que alguém digitou: lista digitada envelhece
     calada, e ninguém nunca volta para corrigi-la.

     Calculado uma vez por tela e passado adiante, porque a alternativa é
     varrer a carteira inteira cento e uma vezes para desenhar cento e uma
     linhas. */
  function baseDoPotencial(oportunidades) {
    const todas = oportunidades || (Store.dados().oportunidades || []);
    const segmentos = {};
    let ganhos = 0;
    let andaram = 0;

    todas.forEach(function (op) {
      const seg = segmentoDe(op);
      if (!seg || seg === 'Sem segmento') return;
      if (op.desfecho && op.desfecho.tipo === 'ganho') {
        segmentos[seg] = 'ganho';
        ganhos++;
        return;
      }
      /* PERF-20: depois da primeira evidencia de maturidade no segmento,
         outros negocios sem ganho nao podem mudar sua classificacao.
         Continua procurando um GANHO posterior, que tem precedencia. */
      if (segmentos[seg] === 'ganho' || segmentos[seg] === 'andou') return;
      if (iad(op) >= P.IAD_QUE_ANDOU) { segmentos[seg] = 'andou'; andaram++; }
    });

    /* Os perfis do LinkedIn que já disseram não. É o sinal mais forte que
       existe e o mais barato de checar — e o único do conjunto que não soma
       pontos: ele TRAVA a faixa, porque “não” não se compensa com cargo bom. */
    const recusados = {};
    (Store.recusas ? Store.recusas() : []).forEach(function (r) {
      const chave = perfilLimpo(r.linkedin);
      if (chave) recusados[chave] = r;
    });

    return {
      segmentos: segmentos,
      /* Sem nenhum ganho e sem nenhum negócio que andou, a carteira ainda não
         tem o que ensinar. Dizer isso é melhor do que zerar todo mundo por
         uma falta que é nossa, não dos leads. */
      temHistorico: (ganhos + andaram) > 0,
      recusados: recusados
    };
  }

  function perfilLimpo(url) {
    return String(url || '').trim().toLowerCase()
      .replace(/^https?:\/\//, '').replace(/^www\./, '')
      .replace(/\?.*$/, '').replace(/\/+$/, '');
  }

  function senioridade(cargo) {
    const limpo = String(cargo || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (!limpo.trim()) return null;
    return P.SENIORIDADE.filter(function (n) { return n.teste.test(limpo); })[0] || null;
  }

  function perfilDoLead(op, base, pessoas) {
    const conta = Store.conta(op.contaId);
    const porques = [];
    let pontos = 0;

    /* 1. O papel de quem está do outro lado. O mais alto do grupo comprador,
          e não a média: falar com o decisor econômico vale o que vale mesmo
          que haja três usuários no cadastro. */
    let melhor = null;
    pessoas.forEach(function (c) {
      const peso = P.PESO_DO_PAPEL[c.papel] || 0;
      if (!melhor || peso > melhor.peso) melhor = { peso: peso, contato: c };
    });
    if (melhor && melhor.peso) {
      pontos += melhor.peso;
      porques.push({ sinal: '+', pontos: melhor.peso,
        texto: melhor.contato.papel + ' no grupo comprador (' + (melhor.contato.nome || 'sem nome') + ')' });
    } else {
      porques.push({ sinal: '—', pontos: 0, texto: 'ninguém vinculado ao grupo comprador' });
    }

    /* 2. Senioridade escrita no cargo. Correlacionada com o papel, e não
          igual: “Gerente de Compras” é sênior e é Compras; “Analista
          Ambiental” é júnior e é Operações. */
    const senior = melhor ? senioridade(melhor.contato.cargo) : null;
    if (senior) {
      pontos += senior.pontos;
      porques.push({ sinal: '+', pontos: senior.pontos,
        texto: 'o cargo ' + (melhor.contato.cargo || '') + ' ' + senior.rotulo });
    } else if (melhor && !String(melhor.contato.cargo || '').trim()) {
      porques.push({ sinal: '—', pontos: 0, texto: 'o contato está sem cargo no cadastro' });
    }

    /* 3. A empresa existe de verdade? Importação do LinkedIn sem empresa cria
          conta chamada “Fulano (empresa não informada)”, e isso não é uma
          empresa — é uma pessoa que ninguém terminou de cadastrar. */
    let dados = 0;
    const semEmpresa = !conta || /empresa n[a\u00e3]o informada/i.test(conta.nome || '');
    if (!semEmpresa) dados += 4;
    if (conta && conta.site) dados += 3;
    if (conta && (conta.cidade || conta.uf)) dados += 2;
    if (conta && conta.cnpj) dados += 1;
    pontos += dados;
    if (semEmpresa) {
      porques.push({ sinal: '—', pontos: 0, texto: 'a empresa não foi informada na importação' });
    } else if (dados >= 7) {
      porques.push({ sinal: '+', pontos: dados, texto: 'empresa identificada, com site e endereço' });
    } else {
      porques.push({ sinal: '+', pontos: dados, texto: 'empresa identificada, cadastro incompleto' });
    }

    /* 4. O segmento, aprendido da própria carteira. */
    const seg = segmentoDe(op);
    if (!seg || seg === 'Sem segmento') {
      porques.push({ sinal: '—', pontos: 0, texto: 'a empresa está sem segmento — preencha e o Potencial melhora' });
    } else if (base.segmentos[seg] === 'ganho') {
      pontos += 14;
      porques.push({ sinal: '+', pontos: 14, texto: 'já ganhamos negócio em ' + seg });
    } else if (base.segmentos[seg] === 'andou') {
      pontos += 9;
      porques.push({ sinal: '+', pontos: 9, texto: 'a decisão já andou em ' + seg + ', mas ainda sem venda' });
    } else if (base.temHistorico) {
      pontos += 2;
      porques.push({ sinal: '+', pontos: 2, texto: seg + ' ainda não produziu nenhum negócio que andou' });
    } else {
      pontos += 7;
      porques.push({ sinal: '=', pontos: 7,
        texto: 'nenhum desfecho registrado ainda — o segmento entra neutro até a carteira ter o que ensinar' });
    }

    return { pontos: Math.min(50, pontos), porques: porques };
  }

  function interesseDoLead(op, pessoas) {
    const porques = [];
    let pontos = 0;

    const decisoes = eventosDeDecisao(op);
    if (!decisoes.length) {
      porques.push({ sinal: '—', pontos: 0, texto: 'nenhuma evidência do cliente ainda — ele não se mexeu' });
    } else {
      pontos += 18;
      porques.push({ sinal: '+', pontos: 18, texto: 'o cliente já produziu evidência' });
      if (decisoes.length >= 2) {
        pontos += 8;
        porques.push({ sinal: '+', pontos: 8, texto: decisoes.length + ' evidências, não uma só' });
      }
      /* A idade da evidência só vale quando existe evidência: sem nenhuma,
         `evidenceAge` conta a partir da criação do registro, e aí um lead
         importado ontem pareceria quentíssimo. Foi esse mesmo engano que fez
         a tela Hoje mostrar noventa e oito urgências. */
      const idade = evidenceAge(op);
      if (idade <= 14) { pontos += 10; porques.push({ sinal: '+', pontos: 10, texto: 'ele se mexeu há ' + idade + ' dias' }); }
      else if (idade <= 30) { pontos += 5; porques.push({ sinal: '+', pontos: 5, texto: 'a última evidência tem ' + idade + ' dias' }); }
      else if (idade <= 60) { pontos += 2; porques.push({ sinal: '+', pontos: 2, texto: 'a última evidência tem ' + idade + ' dias' }); }
      else { porques.push({ sinal: '—', pontos: 0, texto: 'a última evidência tem ' + idade + ' dias — esfriou' }); }
    }

    const fortes = sinaisFortes(op, 30);
    const recentes = sinaisRecentes(op, 30);
    if (fortes.length) {
      pontos += 10;
      porques.push({ sinal: '+', pontos: 10, texto: 'sinal forte do comprador nos últimos 30 dias' });
    } else if (recentes.length) {
      pontos += 5;
      porques.push({ sinal: '+', pontos: 5, texto: recentes.length + ' sinal(is) do comprador nos últimos 30 dias' });
    }

    const c = compromisso(op);
    if (c && !c.vencido) {
      pontos += 8;
      porques.push({ sinal: '+', pontos: 8, texto: 'existe próximo passo combinado com data' });
    }

    /* Alcançável fora do LinkedIn. Não é interesse dele, é viabilidade nossa
       — mas entra aqui porque a pergunta da tela é “vale a primeira hora?”,
       e hora gasta com quem só tem InMail rende menos. */
    const alcancavel = pessoas.some(function (x) { return x.telefone || x.email || x.emailPessoal; });
    if (alcancavel) {
      pontos += 6;
      porques.push({ sinal: '+', pontos: 6, texto: 'dá para falar fora do LinkedIn (telefone ou e-mail)' });
    } else if (pessoas.length) {
      porques.push({ sinal: '—', pontos: 0, texto: 'só temos o LinkedIn para alcançar essa pessoa' });
    }

    return { pontos: Math.min(50, pontos), porques: porques };
  }

  function faixaDoPotencial(pontos) {
    return P.FAIXAS_POTENCIAL.filter(function (f) { return pontos >= f.minimo; })[0];
  }

  /* O que tudo acima existe para produzir. `base` é opcional: quem desenha uma
     lista calcula uma vez e passa; quem abre um negócio só chama. */
  function potencial(op, base) {
    /* PERF-20: negocio encerrado nao participa da qualificacao ativa;
       evitar construir a base de toda a carteira e buscar stakeholders
       antes de devolver null, que ja era o resultado anterior. */
    if (!op || op.desfecho) return null;
    const b = base || baseDoPotencial();
    const pessoas = stakeholdersDaOp(op);

    const recusa = pessoas.map(function (c) { return b.recusados[perfilLimpo(c.linkedin)]; })
      .filter(Boolean)[0];
    const perfil = perfilDoLead(op, b, pessoas);
    const interesse = interesseDoLead(op, pessoas);
    const pontos = perfil.pontos + interesse.pontos;

    if (recusa) {
      return {
        pontos: pontos,
        perfil: perfil.pontos,
        interesse: interesse.pontos,
        faixa: P.FAIXAS_POTENCIAL.filter(function (f) { return f.id === 'fora'; })[0],
        travado: true,
        porques: [{ sinal: '\u2717', pontos: 0,
          texto: 'respondeu NÃO' + (recusa.campanha ? ' na campanha ' + recusa.campanha : '') +
                 (recusa.motivo ? ' (' + recusa.motivo + ')' : '') }].concat(perfil.porques, interesse.porques)
      };
    }

    return {
      pontos: pontos,
      perfil: perfil.pontos,
      interesse: interesse.pontos,
      faixa: faixaDoPotencial(pontos),
      travado: false,
      porques: perfil.porques.concat(interesse.porques)
    };
  }

  function nuncaComecou(op) {
    return eventosDeDecisao(op).length === 0;
  }

  /* Quem, nesta conta, prova a decisão que falta. */
  function quemProva(op, dimId) {
    const papeis = P.PAPEL_QUE_PROVA[dimId] || [];
    const pessoas = stakeholdersDaOp(op);
    const serve = function (p) { return p && p.sentimento !== 'resistente'; };
    const maisInfluente = function (lista) {
      return lista.reduce(function (m, p) {
        return (p.influencia || 0) > (m.influencia || 0) ? p : m;
      }, lista[0]);
    };

    for (let i = 0; i < papeis.length; i++) {
      const candidatos = pessoas.filter(function (p) { return p.papel === papeis[i] && serve(p); });
      if (candidatos.length) {
        return { pessoa: maisInfluente(candidatos), papel: papeis[i], presente: true, porta: null };
      }
    }

    /* Ninguém com o papel. Isso não encerra a recomendação — vira ela: chegar
       nesse papel é a próxima ação, e quem abre a porta é o champion, ou a
       pessoa de maior influência que já temos. */
    const disponiveis = pessoas.filter(serve);
    const porta = disponiveis.filter(function (p) { return p.papel === 'Champion / Mobilizer'; })[0] ||
      (disponiveis.length ? maisInfluente(disponiveis) : null);
    return { pessoa: null, papel: papeis[0] || '', presente: false, porta: porta };
  }

  /* Por onde falar. A preferência declarada da pessoa ganha da do método:
     canal que ela não responde é canal onde a decisão não anda. Depois vem a
     regra do playbook (decisão ainda não admitida se abre por conversa, o
     resto por material), e por último o que temos como alcançá-la. */
  function canalDaFila(dim, pessoa, nivel) {
    if (!dim) return null;
    const alcanca = function (id) {
      if (!pessoa) return id === 'linkedin' || id === 'linkedhelper';
      if (id === 'whatsapp') return !!pessoa.telefone;
      if (id === 'email') return !!(pessoa.email || pessoa.emailPessoal);
      if (id === 'linkedin' || id === 'linkedhelper') return !!pessoa.linkedin;
      return false;
    };
    const ordem = [];
    if (pessoa && pessoa.canalPreferido) ordem.push(pessoa.canalPreferido);
    ordem.push(nivel === 0 ? 'whatsapp' : 'email', 'email', 'whatsapp', 'linkedin', 'linkedhelper');

    const existe = function (id) { return !!(dim.canais && dim.canais[id]); };
    const escolhido = ordem.find(function (id) { return existe(id) && alcanca(id); }) ||
      ordem.find(existe);
    if (!escolhido) return null;
    const canal = P.CANAIS.find(function (c) { return c.id === escolhido; });
    return {
      id: escolhido,
      rotulo: canal ? canal.nome : escolhido,
      texto: dim.canais[escolhido],
      alcancavel: alcanca(escolhido)
    };
  }

  function fila(oportunidades, tarefas) {
    const hoje = Store.hoje();
    /* O resumo antigo filtrava Store.dados().tarefas uma vez PARA CADA
       oportunidade. Uma única passagem preserva o mesmo conjunto visível,
       independente do subconjunto de tarefas fornecido a fila(). */
    const atrasadasIndex = Object.create(null);
    (Store.dados().tarefas || []).forEach(function (t) {
      if (t.status !== 'aberta' || !t.vencimento || !(t.vencimento < hoje)) return;
      atrasadasIndex[t.oportunidadeId] = (atrasadasIndex[t.oportunidadeId] || 0) + 1;
    });
    const porOp = {};
    (tarefas || []).filter(function (t) { return t.status === 'aberta'; }).forEach(function (t) {
      if (t.oportunidadeId) (porOp[t.oportunidadeId] = porOp[t.oportunidadeId] || []).push(t);
    });

    /* A última vez que NÓS nos mexemos em cada negócio. Tarefa concluída é o
       registro de que alguém do nosso lado fez alguma coisa — ligou, mandou,
       visitou —, e é o único que o motor enxerga sem depender de e-mail nem
       de WhatsApp, que moram noutros módulos. */
    const nossoUltimo = {};
    (tarefas || []).forEach(function (t) {
      if (!t.oportunidadeId || t.status !== 'concluida' || !t.concluidaEm) return;
      const atual = nossoUltimo[t.oportunidadeId] || '';
      if (t.concluidaEm > atual) nossoUltimo[t.oportunidadeId] = t.concluidaEm;
    });

    const todos = (oportunidades || []).filter(function (o) {
      if (o.desfecho) return false;
      /* Nutrição saiu da previsão E do dia — é para isso que ela serve. Só
         volta quando a data de revisão que o vendedor marcou chegar. */
      if (o.nutricao && !nutricaoVencida(o)) return false;
      return true;
    }).map(function (op) {
      /* O alerta do resumo ja avaliou momento(): evitar segunda busca de
         sinais para cada card da fila, sem alterar o contrato de resumo(). */
      const diagnosticoFila = {};
      const r = resumo(op, atrasadasIndex, diagnosticoFila);
      const mom = diagnosticoFila.momento;
      const vencidas = (porOp[op.id] || []).filter(function (t) { return t.vencimento && t.vencimento < hoje; });

      /* ---------- O PRÓXIMO PASSO JÁ MARCADO ----------

         A tarefa aberta mais próxima que AINDA NÃO VENCEU.

         Ela existe porque a fila estava cobrando ação que já tinha sido
         tomada. O caso real: um combinado de 10/09 venceu, o vendedor
         conversou com o cliente hoje e marcou o retorno para 15/10. A conta
         continuava gritando "urgente, combinado vencido há 28 dias" — e não
         estava: o combinado velho foi endereçado, e agora a bola está com o
         cliente até o dia 15.

         Fila que cobra o que já foi feito é fila que ensina a ignorar a fila. */
      const marcadas = (porOp[op.id] || []).filter(function (t) {
        return t.vencimento && t.vencimento >= hoje;
      }).sort(function (a, b) { return a.vencimento < b.vencimento ? -1 : 1; });
      const marcado = marcadas[0] || null;
      /* ---------- A BOLA ESTÁ COM VOCÊ ----------

         O caso que me fez escrever isto: um Coordenador de produção respondeu
         "estamos atrás de ideias inovadoras de sustentabilidade" no dia 25/09.
         Vinte dias depois, ninguém tinha voltado. A fila classificava esse
         negócio como "20 dias sem evidência do cliente" — e cobrava do
         vendedor que o cliente estava calado.

         Estava ao contrário. O cliente falou; quem calou fomos nós.

         A legenda errada não é só deselegante: ela manda o vendedor para o
         lugar errado. "O cliente sumiu" convida a cobrar; "ele perguntou e
         está esperando" convida a responder — e é a única das duas em que o
         cliente já está com a expectativa aberta.

         A conta é simples: a última manifestação DELE é mais nova do que a
         última coisa que NÓS fizemos. */
      const esperando = esperaDoCliente(op, nossoUltimo[op.id] || '');

      const dim = r.nbd.dimensao;
      const quem = dim ? quemProva(op, dim.id) : { pessoa: null, papel: '', presente: false, porta: null };
      const canal = dim ? canalDaFila(dim, quem.pessoa || quem.porta, op.dims[dim.id] || 0) : null;

      const item = {
        resumo: r, tarefas: porOp[op.id] || [],
        decisao: dim, comQuem: quem, canal: canal, porQueAgora: mom,
        esperando: esperando
      };
      const marcar = function (pontos, tipo, motivo, acao) {
        item.pontos = pontos;
        item.tipo = tipo;
        item.motivo = motivo;
        item.acao = acao;
        /* Mantido para quem já lia a fila antiga: três baldes, não onze. */
        item.urgencia = pontos >= 70 ? 3 : (pontos >= 34 ? 2 : (pontos >= 14 ? 1 : 0));
      };

      const comp = r.compromisso;
      const passo = r.nbd.acao;

      /* A ORDEM DESTA CADEIA É A REGRA, e o lugar de 'aguardando' nela foi
         escolhido com cuidado.

         Fura a espera, e vem ANTES dela:
           · revisão de nutrição vencida — é outra conversa, sobre a conta
             continuar ou não na previsão;
           · tarefa SUA vencida — marcar o próximo passo e não cumprir não pode
             comprar silêncio. É o que impede alguém de esconder a carteira
             inteira marcando tarefas para o mês que vem;
           · o cliente se mexeu agora — sinal novo dele vale mais que qualquer
             coisa que você tenha agendado antes.

         Tudo o mais espera, e vem DEPOIS: combinado vencido, silêncio,
         decisões paradas, grupo incompleto. São verdadeiros, continuam
         escritos no cartão, e voltam a gritar no dia em que a tarefa vencer. */
      if (op.nutricao && nutricaoVencida(op)) {
        marcar(72, 'revisao', 'A revisão da nutrição venceu' +
          (op.nutricao.revisarEm ? ' em ' + op.nutricao.revisarEm.split('-').reverse().join('/') : '') + '.',
          'Olhe se o motivo que segurava a conta ainda vale. Se não vale mais, devolva à carteira.');
      } else if (vencidas.length) {
        marcar(80, 'combinado', vencidas.length + ' tarefa(s) sua(s) vencida(s)', vencidas[0].titulo);
      } else if (mom) {
        marcar(92 + Math.min(mom.atraso, 8), 'agora',
          'O cliente se mexeu há ' + mom.idadeSinal + ' dia(s) — ' + rotuloDoSinal(mom.principal).toLowerCase() +
          ' — e o registro está parado há ' + mom.idadeEvidencia + '.',
          passo);
      } else if (marcado) {
        /* Pontos baixos de propósito: o negócio continua na fila, continua
           contado, continua com todas as causas escritas no cartão — só deixa
           de disputar a primeira hora da manhã com quem não tem ninguém
           cuidando. */
        item.aguardando = {
          ate: marcado.vencimento,
          titulo: marcado.titulo,
          tipo: marcado.tipo || '',
          tarefaId: marcado.id,
          dias: diasEntre(hoje, marcado.vencimento)
        };
        marcar(8, 'aguardando',
          'Próximo passo já marcado para ' + marcado.vencimento.split('-').reverse().join('/') +
          (marcado.titulo ? ': ' + marcado.titulo : '') + '.',
          'Nada a fazer aqui hoje — a bola está do outro lado. Se o cliente não voltar até lá, ' +
          'a tarefa vence e o negócio sobe de novo.');
      } else if (comp && comp.vencido) {
        marcar(100 + Math.min(comp.diasAtraso, 20), 'combinado',
          'Compromisso vencido há ' + comp.diasAtraso + ' dia(s): ' + comp.texto,
          comp.dono === 'cliente'
            ? 'Cobre o retorno combinado e reagende com data nova.'
            : 'A bola está com você: entregue o que foi combinado hoje.');
      } else if (esperando) {
        /* Acima da tarefa vencida (80) de propósito, e isso é uma escolha.
           A tarefa que você esqueceu é uma promessa sua a você mesmo; o
           cliente esperando é uma promessa sua A ELE — e é ele quem fecha a
           venda, e quem percebe a demora. Teto nos dez dias: a partir daí o
           que muda não é a prioridade, é o tipo de conversa. */
        marcar(88 + Math.min(esperando.dias, 10), 'esperando',
          'O cliente escreveu por ' + esperando.canal + ' em ' +
            esperando.desde.split('-').reverse().join('/') +
            ' e nós não voltamos — faz ' + esperando.dias + ' dia(s).',
          'A bola está com você. Responder hoje custa uma mensagem; daqui a uma semana custa ' +
          'recomeçar a conversa.');
      } else if (depoisDaProposta(op) && !r.coverage.temEconomicBuyer) {
        marcar(76, 'trava', 'Em ' + String(op.etapa).toLowerCase() + ' sem acesso ao decisor econômico',
          r.nbd.acao);
      } else if (depoisDaProposta(op) && !r.gates.liberado) {
        marcar(70, 'trava', 'Proposta emitida com prontidão de ' + r.gates.prontidao + '%',
          'Feche as lacunas: ' + r.gates.pendentes.map(function (p) { return p.nome; }).join(', ') + '.');
      } else if (nuncaComecou(op)) {
        /* O balde que faltava. Não é resgate: é lead que nunca virou negócio. */
        marcar(4, 'triagem',
          'Nunca houve evidência do cliente — em ' + r.evidenceAge + ' dias.',
          'Isto é um lead, não um negócio. Decida: vale uma primeira conversa, ou vai para a nutrição?');
      } else if (r.evidenceAge > 30) {
        marcar(60, 'resgate', r.evidenceAge + ' dias sem evidência do cliente, e já houve',
          'Requalifique ou encerre: registre o desfecho real.');
      } else if (r.evidenceAge > 14) {
        marcar(46, 'resgate', r.evidenceAge + ' dias sem evidência do cliente', passo);
      } else if (r.velocity === 0) {
        marcar(34, 'avanco', 'Nenhuma microdecisão nos últimos 30 dias', passo);
      } else if (r.coverage.mapeados <= 1) {
        marcar(24, 'avanco', 'Depende de uma única pessoa', passo);
      } else {
        marcar(14, 'avanco', 'Próxima decisão: ' + (dim ? dim.nome : 'formalização'), passo);
      }
      return item;
    });

    /* Empate se resolve por decisão madura e depois por valor: entre dois
       negócios igualmente atrasados, o que já tem decisão construída é o que
       se perde mais caro. */
    const ordenar = function (a, b) {
      return b.pontos - a.pontos || b.resumo.iad - a.resumo.iad ||
        (b.resumo.op.valor || 0) - (a.resumo.op.valor || 0);
    };
    const triagem = todos.filter(function (i) { return i.tipo === 'triagem'; }).sort(ordenar);
    const itens = todos.filter(function (i) { return i.tipo !== 'triagem'; }).sort(ordenar);

    return {
      itens: itens,
      triagem: triagem,
      urgentes: itens.filter(function (i) { return i.urgencia >= 2; }),
      valorUrgente: itens.filter(function (i) { return i.urgencia >= 2; })
        .reduce(function (s, i) { return s + (i.resumo.op.valor || 0); }, 0)
    };
  }

  /* ---------- Evolução semanal: a carteira aprendendo, ou não ----------

     Um número sozinho não ensina nada. "Ticket médio R$ 42 mil" só vira
     informação ao lado do R$ 51 mil da semana passada. Por isso tudo aqui sai
     em série, semana a semana, com a comparação com a semana anterior.

     A régua do que entra na série é uma só: SÓ INDICADOR DE FLUXO — coisa que
     aconteceu dentro da semana e ficou datada no registro. Pontos de decisão,
     evidências, tarefas, ganhos, ciclo dos negócios fechados ali: tudo isso o
     app sabe reconstruir para qualquer semana passada, exatamente.

     O que NÃO entra: indicador que depende do estado de um campo que não guarda
     histórico. O valor de uma oportunidade é sobrescrito quando muda — perguntar
     "qual era o ticket médio da carteira em julho" devolveria os valores de
     hoje com data de julho, que é pior do que não responder. As duas exceções
     são tempo parado e negócios parados: esses eu reconstruo do log de
     evidências, que é datado, e por isso eles são exatos também no passado. */

  function segundaDe(data) {
    const d = new Date(data + 'T00:00:00');
    const diaDaSemana = (d.getDay() + 6) % 7;               /* segunda = 0 */
    d.setDate(d.getDate() - diaDaSemana);
    return d.toISOString().slice(0, 10);
  }

  function somarDias(data, n) {
    const d = new Date(data + 'T00:00:00');
    d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  }

  function rotuloSemana(inicio) {
    const p = inicio.split('-');
    const f = somarDias(inicio, 6).split('-');
    return p[2] + '/' + p[1] + '–' + f[2] + '/' + f[1];
  }

  /* As últimas N semanas, da mais antiga para a mais nova, terminando na semana
     corrente. A semana corrente é parcial de propósito: comparar quarta-feira
     com uma semana inteira é o erro clássico deste tipo de tela, então ela vai
     marcada e a comparação principal usa as duas últimas semanas fechadas. */
  function semanasAte(quantas, hoje) {
    const fim = segundaDe(hoje || new Date().toISOString().slice(0, 10));
    const lista = [];
    for (let i = quantas - 1; i >= 0; i--) {
      const inicio = somarDias(fim, -7 * i);
      lista.push({ inicio: inicio, fim: somarDias(inicio, 6), rotulo: rotuloSemana(inicio) });
    }
    return lista;
  }

  /* Última evidência do cliente ATÉ uma data. É isto que permite dizer quanto
     tempo a conta estava parada no fim de uma semana de dois meses atrás. */
  function paradaEm(op, data) {
    const ate = eventosDeDecisao(op).filter(function (e) { return e.data && e.data <= data; });
    if (!ate.length) return op.criadoEm && op.criadoEm <= data ? diasEntre(op.criadoEm, data) : null;
    const ultima = ate.reduce(function (max, e) { return e.data > max ? e.data : max; }, ate[0].data);
    return diasEntre(ultima, data);
  }

  function existiaEm(op, data) {
    if (op.criadoEm && op.criadoEm > data) return false;
    if (op.desfecho && op.desfecho.data && op.desfecho.data <= data) return false;
    return true;
  }

  function medianaOuMedia(lista) {
    if (!lista.length) return null;
    return lista.reduce(function (s, n) { return s + n; }, 0) / lista.length;
  }

  /* Os indicadores de UMA semana. */
  function semanaDaCarteira(oportunidades, tarefas, semana) {
    const dentro = function (data) { return data && data >= semana.inicio && data <= semana.fim; };

    let pontos = 0, evidencias = 0;
    oportunidades.forEach(function (op) {
      (op.snapshots || []).forEach(function (s) {
        if (dentro(s.data) && s.dimensaoAlterada) pontos += Math.max(0, (s.para || 0) - (s.de || 0));
      });
      eventosDeDecisao(op).forEach(function (e) { if (dentro(e.data)) evidencias++; });
    });

    const feitas = (tarefas || []).filter(function (t) {
      return t.status !== 'aberta' && dentro(t.concluidaEm);
    });
    const comRelato = feitas.filter(function (t) { return t.comRelato && !t.semRegistro; });

    const fechadas = oportunidades.filter(function (op) { return op.desfecho && dentro(op.desfecho.data); });
    const ganhos = fechadas.filter(function (op) { return op.desfecho.tipo === 'ganho'; });
    const valorGanho = ganhos.reduce(function (s, op) { return s + (op.desfecho.valorFinal || 0); }, 0);

    const abertasNoFim = oportunidades.filter(function (op) { return existiaEm(op, semana.fim); });
    const paradas = abertasNoFim.map(function (op) { return paradaEm(op, semana.fim); })
      .filter(function (d) { return d != null; });

    return {
      inicio: semana.inicio, fim: semana.fim, rotulo: semana.rotulo,
      pontos: pontos,
      evidencias: evidencias,
      tarefas: feitas.length,
      relato: feitas.length ? comRelato.length / feitas.length : null,
      ganhos: ganhos.length,
      valorGanho: valorGanho,
      ticket: ganhos.length ? valorGanho / ganhos.length : null,
      ciclo: medianaOuMedia(ganhos.map(function (op) { return op.desfecho.diasEmAberto || 0; })),
      parado: medianaOuMedia(paradas),
      travadas: paradas.filter(function (d) { return d > 30; }).length,
      abertas: abertasNoFim.length
    };
  }

  /* O catálogo dos indicadores: o rótulo, a unidade, e — o que importa — de que
     lado fica o "melhor". Ciclo de vendas caindo é bom; tarefa caindo não é. Sem
     esta coluna, a seta verde mentiria em metade da tabela. */
  const INDICADORES = [
    { id: 'pontos', nome: 'Pontos de decisão que andaram', unidade: 'n', maiorEMelhor: true,
      oQue: 'Soma do que as oito decisões subiram na semana. É o resultado; o resto é esforço.' },
    { id: 'evidencias', nome: 'Evidências do cliente', unidade: 'n', maiorEMelhor: true,
      oQue: 'Quantas vezes o cliente fez ou disse algo que ficou registrado.' },
    { id: 'tarefas', nome: 'Tarefas concluídas', unidade: 'n', maiorEMelhor: true,
      oQue: 'Volume de execução da semana.' },
    { id: 'relato', nome: 'Concluídas com relato', unidade: '%', maiorEMelhor: true,
      oQue: 'Das tarefas fechadas, quantas contaram o que aconteceu. Só essas podem mover decisão.' },
    { id: 'ticket', nome: 'Ticket médio ganho', unidade: 'R$', maiorEMelhor: true,
      oQue: 'Valor médio dos negócios ganhos na semana.' },
    { id: 'ciclo', nome: 'Ciclo de vendas', unidade: 'd', maiorEMelhor: false,
      oQue: 'Dias entre abrir e ganhar, nos negócios fechados na semana.' },
    { id: 'parado', nome: 'Tempo médio parado', unidade: 'd', maiorEMelhor: false,
      oQue: 'Dias sem evidência do cliente, na média da carteira aberta no fim da semana.' },
    { id: 'travadas', nome: 'Negócios parados +30d', unidade: 'n', maiorEMelhor: false,
      oQue: 'Quantos passaram de um mês sem sinal do comprador.' }
  ];

  function variacao(atual, anterior, maiorEMelhor) {
    if (atual == null || anterior == null) return { direcao: 'sem-base', delta: null, pct: null };
    const delta = atual - anterior;
    if (Math.abs(delta) < 1e-9) return { direcao: 'igual', delta: 0, pct: 0 };
    const melhorou = maiorEMelhor ? delta > 0 : delta < 0;
    return {
      direcao: melhorou ? 'melhorou' : 'piorou',
      delta: delta,
      pct: anterior ? delta / Math.abs(anterior) : null
    };
  }

  /* Quais tarefas de fato movem decisão. É a pergunta que fecha o ciclo do
     sistema: executar é meio, decisão é fim, e sem isto ninguém sabe se as
     trinta ligações da semana valeram mais que as duas visitas.

     A atribuição é exata quando o snapshot traz o carimbo da tarefa. Para o que
     foi pontuado antes de o carimbo existir, sobra casar pelo mesmo dia e mesmo
     negócio — o que é estimativa, e vai marcado como estimativa. */
  function rendimentoPorTipoDeTarefa(oportunidades, tarefas, de, ate) {
    const dentro = function (d) { return d && (!de || d >= de) && (!ate || d <= ate); };
    const feitas = (tarefas || []).filter(function (t) {
      return t.status !== 'aberta' && dentro(t.concluidaEm);
    });
    if (!feitas.length) return { linhas: [], estimado: false, total: 0 };

    const porId = {};
    feitas.forEach(function (t) { porId[t.id] = t; });

    const ganhoPorTarefa = {};
    let houveEstimativa = false;
    oportunidades.forEach(function (op) {
      (op.snapshots || []).forEach(function (s) {
        if (!s.dimensaoAlterada || !dentro(s.data)) return;
        const ganho = Math.max(0, (s.para || 0) - (s.de || 0));
        if (!ganho) return;
        if (s.tarefaId && porId[s.tarefaId]) {
          ganhoPorTarefa[s.tarefaId] = (ganhoPorTarefa[s.tarefaId] || 0) + ganho;
          return;
        }
        /* sem carimbo: a tarefa daquele negócio fechada no mesmo dia */
        const candidata = feitas.filter(function (t) {
          return t.oportunidadeId === op.id && t.concluidaEm === s.data;
        })[0];
        if (candidata) {
          ganhoPorTarefa[candidata.id] = (ganhoPorTarefa[candidata.id] || 0) + ganho;
          houveEstimativa = true;
        }
      });
    });

    const porTipo = {};
    feitas.forEach(function (t) {
      const chave = t.tipo || 'Sem tipo';
      porTipo[chave] = porTipo[chave] || { tipo: chave, feitas: 0, comRelato: 0, pontos: 0, semRegistro: 0 };
      porTipo[chave].feitas++;
      if (t.comRelato && !t.semRegistro) porTipo[chave].comRelato++;
      if (t.semRegistro) porTipo[chave].semRegistro++;
      porTipo[chave].pontos += ganhoPorTarefa[t.id] || 0;
    });

    const linhas = Object.keys(porTipo).map(function (k) {
      const l = porTipo[k];
      l.porTarefa = l.feitas ? l.pontos / l.feitas : 0;
      return l;
    }).sort(function (a, b) { return b.pontos - a.pontos || b.feitas - a.feitas; });

    return {
      linhas: linhas,
      estimado: houveEstimativa,
      total: linhas.reduce(function (s, l) { return s + l.pontos; }, 0)
    };
  }

  /* A série inteira, pronta para a tela e para a IA. */
  function evolucao(oportunidades, tarefas, quantasSemanas, hoje) {
    const semanas = semanasAte(quantasSemanas || 8, hoje)
      .map(function (s) { return semanaDaCarteira(oportunidades, tarefas, s); });

    const corrente = semanas[semanas.length - 1];
    /* A comparação principal é entre as duas últimas semanas FECHADAS: a
       corrente ainda está acontecendo, e meia semana sempre parece queda. */
    const fechadas = semanas.slice(0, -1);
    const ultima = fechadas[fechadas.length - 1] || null;
    const penultima = fechadas[fechadas.length - 2] || null;

    const indicadores = INDICADORES.map(function (ind) {
      const serie = semanas.map(function (s) { return s[ind.id]; });
      return Object.assign({}, ind, {
        serie: serie,
        agora: ultima ? ultima[ind.id] : null,
        antes: penultima ? penultima[ind.id] : null,
        corrente: corrente ? corrente[ind.id] : null,
        variacao: variacao(ultima ? ultima[ind.id] : null,
                           penultima ? penultima[ind.id] : null, ind.maiorEMelhor)
      });
    });

    const rendimento = rendimentoPorTipoDeTarefa(
      oportunidades, tarefas, semanas[0].inicio, corrente.fim);

    return {
      semanas: semanas, indicadores: indicadores, rendimento: rendimento,
      ultima: ultima, penultima: penultima, corrente: corrente,
      melhorou: indicadores.filter(function (i) { return i.variacao.direcao === 'melhorou'; }),
      piorou: indicadores.filter(function (i) { return i.variacao.direcao === 'piorou'; }),
      temBase: !!penultima
    };
  }

  /* Aprendizado: compara a foto da decisão no fechamento entre ganhos e perdas.
     É a única forma de o IAD deixar de ser hipótese. */
  function aprendizado(oportunidades) {
    const tipo=function(o){const d=o?.desfecho?.tipo;return Object.hasOwn(P.DESFECHOS_RENOMEADOS||{},d)?P.DESFECHOS_RENOMEADOS[d]:d;};
    const fechadas=(oportunidades||[]).filter(o=>['ganho','perda','desistencia'].includes(tipo(o)));
    const ganhos=fechadas.filter(o=>tipo(o)==='ganho'),perdidos=fechadas.filter(o=>tipo(o)==='perda'),desistencias=fechadas.filter(o=>tipo(o)==='desistencia');
    const legado=(o,t)=>o.desfecho.tipo===t||o.desfecho.tipoAntigo===t;
    const elegiveis=ganhos.length+perdidos.length;
    const valido=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
    const amostra=(lista,fn,min,max)=>lista.map(fn).filter(v=>valido(v,min,max));
    const media=lista=>lista.length?lista.reduce((s,v)=>s+v,0)/lista.length:null;
    const porDimensao=P.DIMENSOES.map(d=>{
      const g=amostra(ganhos,o=>o.desfecho.dimsFinal?.[d.id],0,P.NOTA_MAXIMA),p=amostra(perdidos,o=>o.desfecho.dimsFinal?.[d.id],0,P.NOTA_MAXIMA);
      const mg=media(g),mp=media(p);
      return {id:d.id,nome:d.nome,ganho:mg,perdido:mp,nGanhos:g.length,nPerdas:p.length,diferenca:mg==null||mp==null?null:mg-mp};
    }).sort((a,b)=>(b.diferenca??-Infinity)-(a.diferenca??-Infinity));
    const ig=amostra(ganhos,o=>o.desfecho.iadFinal,0,P.IAD_MAXIMO),ip=amostra(perdidos,o=>o.desfecho.iadFinal,0,P.IAD_MAXIMO);
    const cg=amostra(ganhos,o=>o.desfecho.coverageFinal,0,100),cp=amostra(perdidos,o=>o.desfecho.coverageFinal,0,100);
    const ciclos=amostra(ganhos,o=>o.desfecho.diasEmAberto,0,Infinity),valores=amostra(ganhos,o=>o.desfecho.valorFinal,0,Infinity);
    const motivos=new Map();
    for(const o of perdidos.concat(desistencias)){
      const d=o.desfecho,k=tipo(o),m=String(d.motivoRotulo||d.motivoId||d.motivo||'Não registrado').trim()||'Não registrado';
      const key=JSON.stringify([k,m]),ant=motivos.get(key);
      motivos.set(key,{tipo:k,motivo:m,quantidade:(ant?.quantidade||0)+1});
    }
    return {
      total:fechadas.length,ganhos:ganhos.length,perdas:perdidos.length,desistencias:desistencias.length,
      perdidosConcorrente:perdidos.filter(o=>legado(o,'perdido_concorrente')).length,
      perdidosInacao:desistencias.filter(o=>legado(o,'perdido_inacao')).length,
      adiados:desistencias.filter(o=>legado(o,'adiado')).length,
      valorGanho:valores.reduce((s,v)=>s+v,0),valoresConhecidos:valores.length,
      taxaGanho:elegiveis?ganhos.length/elegiveis:null,
      taxaInacao:fechadas.length?desistencias.filter(o=>legado(o,'perdido_inacao')).length/fechadas.length:null,
      taxaDesistencia:fechadas.length?desistencias.length/fechadas.length:null,
      iadGanhos:media(ig),iadPerdidos:media(ip),coverageGanhos:media(cg),coveragePerdidos:media(cp),cicloGanhos:media(ciclos),
      porDimensao,amostras:{iadGanhos:ig.length,iadPerdas:ip.length,coverageGanhos:cg.length,coveragePerdas:cp.length,cicloGanhos:ciclos.length},
      motivos:[...motivos.values()].sort((a,b)=>b.quantidade-a.quantidade||a.motivo.localeCompare(b.motivo,'pt-BR')),
      confiavel:ganhos.length>=5&&perdidos.length>=5,fechadas
    };
  }

  global.IADEngine = {
    iad, evidenceAge, faixaEvidencia, decisionVelocity, coverage, gates,
    saude, classificar, nextBestDecision, alertas, resumo, carteira,
    fila, nuncaComecou, quemProva, canalDaFila, rotuloDoSinal,
    ultimaEvidenciaEm, esperaDoCliente, ultimaFalaDoCliente,
    potencial, baseDoPotencial, faixaDoPotencial, senioridade, aprendizado, sugerirDimensao, podeComprovar, degrauPermitido, evidenciasDaDimensao,
    tarefasAtrasadas,
    filtrar, mesesDisponiveis, segmentosDisponiveis, rotuloMes, segmentoDe, faixaSaude,
    porMes, porSegmento, porEtapa, matrizDecisoes, distribuicaoEvidencia,
    autoria, compromisso, mobilizadores, bloqueadores, tempoNaEtapa, medianaEtapaGanhos, deltaSemana, curva, historico, lacunas,
    evolucao, rendimentoPorTipoDeTarefa, semanasAte, INDICADORES,
    stakeholdersDaOp, diasEntre, indiceEtapa, depoisDaProposta, ORDEM_DECISAO, nutricaoVencida,
    sinaisRecentes, contarSinaisRecentes, sinaisFortes, idadeDoSinal, momento
  };
})(window);
