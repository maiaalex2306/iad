/* Nuvem: Supabase como banco compartilhado, sem biblioteca.

   Estratégia deliberada: o app continua trabalhando com a cópia local, que é
   síncrona e funciona offline; a nuvem entra como sincronização — puxa ao entrar
   e empurra ao salvar. Isso mantém todo o resto do código como está, e o app
   continua abrindo sem internet, com o que foi sincronizado por último.

   O isolamento por empresa não depende deste arquivo: está nas políticas RLS do
   banco (nuvem/schema.sql). Aqui só mandamos o pedido; quem recusa é o Postgres. */
(function (global) {
  'use strict';

  const Store = global.IADStore;
  const CHAVE_CONFIG = 'iad-crm:nuvem:v1';
  const CHAVE_SESSAO = 'iad-crm:nuvem-sessao:v1';

  /* ---------- configuração ---------- */
  /* O que foi configurado neste navegador vence; o resto vem de src/config.js,
     para que quem abre o app pela primeira vez já ache o servidor. */
  function padrao() {
    const c = (global.IADConfig && global.IADConfig.supabase) || {};
    return { url: String(c.url || '').replace(/\/+$/, ''), chave: String(c.chave || '') };
  }

  /* O que está salvo no navegador vence o que veio no código — é o que permite
     apontar este app a outro projeto Supabase sem publicar nada.

     Com uma exceção: chave antiga (JWT) salva para o MESMO projeto que o código
     aponta perde para a do código. O Supabase trocou o formato, e quem tinha
     colado a antiga à mão ficaria preso a ela para sempre, com o app inteiro
     funcionando menos as Edge Functions — sem nada na tela ligando uma coisa à
     outra. A exceção é estreita de propósito: url diferente é outro projeto, e
     aí a escolha de quem configurou continua valendo. */
  function config() {
    const base = padrao();
    let salvo = null;
    try { salvo = JSON.parse(localStorage.getItem(CHAVE_CONFIG)); } catch (e) { salvo = null; }
    if (!salvo) return base;

    const url = salvo.url || base.url;
    let chave = salvo.chave || base.chave;
    const antiga = /^ey[A-Za-z0-9_-]*\./.test(chave);
    const codigoTemNova = /^sb_publishable_/.test(base.chave);
    if (antiga && codigoTemNova && url === base.url) chave = base.chave;

    return { url: url, chave: chave };
  }

  function salvarConfig(nova) {
    const url = String(nova.url || '').trim().replace(/\/+$/, '');
    localStorage.setItem(CHAVE_CONFIG, JSON.stringify({ url: url, chave: String(nova.chave || '').trim() }));
  }

  function configurada() { return !!(config().url && config().chave); }

  function sessao() {
    try { return JSON.parse(localStorage.getItem(CHAVE_SESSAO)) || null; }
    catch (e) { return null; }
  }

  /* Guardamos QUANDO o token morre, e não quanto falta.

     O GoTrue manda `expires_in` — segundos a partir de agora — e `expires_in`
     só vale no instante em que a resposta chegou. É exatamente a aba que
     ficou três horas parada que precisa desta conta, e ali "3600" não diz
     nada. A data absoluta diz. */
  function guardarSessao(s) {
    if (s) {
      if (!s.expires_at && s.expires_in) {
        s.expires_at = Math.floor(Date.now() / 1000) + Number(s.expires_in);
      }
      localStorage.setItem(CHAVE_SESSAO, JSON.stringify(s));
    } else localStorage.removeItem(CHAVE_SESSAO);
  }

  /* Um minuto de folga. Renovar o token que morre em trinta segundos evita a
     falha aparecer na tela; renovar a cada chamada seria pedir credencial
     nova o dia inteiro. Sem `expires_at` — sessão guardada por uma versão
     antiga — devolve false e o caminho do 401 continua valendo. */
  const FOLGA_DO_TOKEN = 60;

  function precisaRenovar() {
    const s = sessao();
    if (!s || !s.refresh_token || !s.expires_at) return false;
    return Number(s.expires_at) - FOLGA_DO_TOKEN <= Math.floor(Date.now() / 1000);
  }

  function conectado() { return !!(configurada() && sessao() && sessao().access_token); }

  /* Com a nuvem configurada, é ela quem manda no login: contas de verdade,
     e-mail de verdade. Sem ela, o app segue no modo local. */
  function mandaNoAcesso() { return configurada(); }

  /* ---------- chamadas ---------- */
  function cabecalhos(comAutenticacao) {
    const c = config();
    const h = { 'apikey': c.chave, 'content-type': 'application/json' };
    const s = sessao();
    h.Authorization = 'Bearer ' + ((comAutenticacao !== false && s && s.access_token) ? s.access_token : c.chave);
    return h;
  }

  /* O token do Supabase vive cerca de uma hora. Sem isto, o app funcionaria
     bem e começaria a falhar sozinho no meio do expediente, com uma mensagem
     que não diz nada ao vendedor. Numa recusa por token vencido, renovamos e
     repetimos a chamada uma vez — só uma, para um refresh inválido não virar
     laço infinito. */
  /* A costura do teste. Uma linha, e ela existe porque o que precisa ser
     provado aqui é COM QUANTAS LINHAS o envio sai — e isso não dá para medir
     sem pôr um servidor no lugar do servidor. O alvo é a regra de "só sobe o
     que mudou", que é a diferença entre mil e trezentas linhas por clique e
     uma. Fora do teste, `substitutoDeTeste` é nulo e esta linha não faz nada. */
  let substitutoDeTeste = null;
  let renovacaoEmCurso = null; /* Evita disputar o mesmo refresh token em chamadas simultâneas. */

  function chamar(caminho, opcoes) {
    if (substitutoDeTeste) return substitutoDeTeste(caminho, opcoes);
    /* PERF-23: grupos fixos e sem dados da URL. Um único intervalo por
       chamada lógica inclui parse/401+renovação, sem duplicar cada retry.
       Não incluir nome da tabela, parâmetros, usuário nem status no relatório. */
    const grupo = caminho.indexOf('/rest/v1/') === 0 ? 'rest'
      : caminho.indexOf('/auth/v1/') === 0 ? 'auth'
      : caminho.indexOf('/functions/v1/') === 0 ? 'functions'
      : caminho.indexOf('/storage/v1/') === 0 ? 'storage' : 'outros';
    const perf = global.IADPerformance;
    const executar = function () { return tentar(caminho, opcoes, true); };
    return perf && perf.medirPromessa
      ? perf.medirPromessa('perf23.rede.' + grupo, executar) : executar();
  }

  function tentar(caminho, opcoes, podeRenovar) {
    const c = config();
    if (!c.url) return Promise.reject(new Error('Configure o endereço do Supabase em Configuração → Nuvem.'));
    const o = opcoes || {};
    if(o.conferirEscopo){try{o.conferirEscopo();}catch(e){return Promise.reject(e);}}
    return fetch(c.url + caminho, {
      method: o.metodo || 'GET',
      headers: Object.assign(cabecalhos(o.autenticado), o.cabecalhos || {}),
      body: o.corpo ? JSON.stringify(o.corpo) : undefined
    }).catch(function () {
      /* "Failed to fetch" não ajuda ninguém: quase sempre é endereço errado ou sem internet.

         O erro sai SEM status de propósito, e quem chama usa isso: um erro
         com status veio do servidor e é resposta dele; um erro sem status
         significa que a resposta nem chegou ao navegador. Função não
         publicada cai aqui, e não num 404 — o gateway recusa antes, e o
         CORS impede o navegador de ler o que voltou. */
      throw new Error('Não foi possível falar com o servidor. Confira o endereço do projeto e sua conexão.');
    }).then(function (resposta) {
      if (resposta.status === 204) return null;
      return resposta.text().then(function (texto) {
        let corpo = null;
        try { corpo = texto ? JSON.parse(texto) : null; } catch (e) { corpo = { mensagem: texto }; }
        if (!resposta.ok) {
          /* `erro` vem primeiro porque é o campo das nossas Edge Functions —
             e era o único que faltava nesta lista. Sem ele, toda recusa
             explicada em português virava "O servidor respondeu 401", e a
             explicação que a função tinha escrito morria no caminho. Os
             outros quatro são do GoTrue e do PostgREST. */
          const msg = (corpo && (corpo.erro || corpo.error_description || corpo.msg || corpo.message || corpo.hint)) ||
            ('O servidor respondeu ' + resposta.status + '.');
          /* Renovar dependia da recusa citar "jwt" ou "token". Quem escreve a
             recusa é o servidor, e as nossas Edge Functions explicam o 401 em
             português — "não consegui confirmar quem está chamando" não casa
             com nenhuma das duas palavras. Resultado: sessão vencida na tela
             da IA nunca renovava, e o app culpava a chave pública, que estava
             certa. Um 401 numa chamada autenticada é motivo suficiente: se a
             renovação não resolver, o segundo 401 volta como estava. */
          const vencido = resposta.status === 401 && o.autenticado !== false &&
            sessao() && sessao().refresh_token;
          if (vencido && podeRenovar) {
            return renovar().then(function () { return tentar(caminho, opcoes, false); });
          }
          const erro = new Error(msg);
          erro.status = resposta.status;
          throw erro;
        }
        return corpo;
      });
    });
  }

  /* Troca da própria senha. É o GoTrue que valida a sessão: sem token válido
     ele recusa, então ninguém troca a senha de outra pessoa por aqui. */
  function trocarMinhaSenha(nova) {
    return chamar('/auth/v1/user', { metodo: 'PUT', corpo: { password: nova } });
  }

  /* Convite e "esqueci a senha" não voltam por uma resposta de chamada: o
     GoTrue manda a pessoa de volta ao app com os tokens no pedaço do endereço
     depois do #. Quem clica no link do e-mail chega aqui já autenticado, sem
     nunca ter digitado senha — e é justamente por isso que o passo seguinte,
     no app, é escolher uma.

     O fragmento traz só os tokens, não a pessoa. Então guardamos a sessão
     primeiro (senão a chamada abaixo não teria com que se autenticar) e
     perguntamos ao servidor quem é. Se essa pergunta falhar, desfazemos: uma
     sessão sem dono espalharia o problema por todo o resto do app. */
  function adotarTokens(t) {
    if (!t || !t.access_token) return Promise.reject(new Error('O link não trouxe credencial.'));
    guardarSessao({
      access_token: t.access_token,
      refresh_token: t.refresh_token || '',
      token_type: t.token_type || 'bearer',
      expires_in: Number(t.expires_in || 3600)
    });
    return chamar('/auth/v1/user').then(function (u) {
      const s = sessao();
      s.user = u;
      guardarSessao(s);
      return u;
    }).catch(function (e) {
      guardarSessao(null);
      throw e;
    });
  }

  /* Edge Functions: o pedaço de servidor que o app tem. Existe para guardar
     o que não pode viver no navegador — hoje, a chave da IA. */
  /* v273: transporte CAS opt-in para uma edição controlada.
     Não substitui o envio tradicional até existir revisão-base para cada
     oportunidade no Store. Falha fechada: conflito nunca vira upsert. */
  function atualizarOportunidadeCAS(id, tenantId, revisao, patch) {
    if (!id || !tenantId || !Number.isSafeInteger(revisao) || revisao < 0 ||
        !patch || typeof patch !== 'object' || Array.isArray(patch) ||
        !Object.keys(patch).length ||
        Object.keys(patch).some(function(k) { return !/^[a-z][a-z0-9_]*$/.test(k) || 
          ['id','tenant_id','dono_id','revisao','criado_em','atualizado_em'].indexOf(k)>=0; })) {
      return Promise.reject(new Error('Argumentos inválidos para atualização CAS.'));
    }
    return chamar('/rest/v1/rpc/iad_oportunidade_cas', {
      metodo: 'POST',
      corpo: {p_id:id,p_tenant_id:tenantId,p_revisao:revisao,p_patch:patch}
    }).then(function(resposta) {
      const resultado = Array.isArray(resposta) ? resposta[0] : null;
      if (!resultado || resultado.estado !== 'ok' || !Number.isSafeInteger(Number(resultado.revisao_atual))) {
        const e = new Error('Conflito de versão ou acesso negado: edição local preservada.');
        e.codigo = 'IAD_CAS_CONFLITO';
        throw e;
      }
      return Number(resultado.revisao_atual);
    });
  }

  /* v273 — entrada controlada para a fila CAS. A fila não é removida em
     conflito, timeout ou falha de autenticação. É uma API opt-in; o envio
     legado de todas as tabelas só poderá ser substituído após a migração
     completa de todas as escritas de oportunidades para operações CAS. */
  function filaCASDaSessao(tenantId) {
    const atual = sessao();
    const p = atual && atual.perfil;
    const u = atual && atual.user;
    if (!u || !u.id || !p || !p.tenant_id)
      throw new Error('Sessão e empresa obrigatórias para fila CAS.');
    const destino=tenantId || p.tenant_id;
    if(destino!==p.tenant_id && p.papel!=='admin')
      throw new Error('Fila CAS fora da empresa do usuário.');
    if (!global.IADCASQueue || !global.IADCAS)
      throw new Error('Módulos CAS v273 indisponíveis.');
    const fila=global.IADCASQueue.create(global.localStorage,
      { userId:u.id, tenantId:destino },
      function(op) {
        const contextoInicial=sessao();
        if(!contextoInicial||!contextoInicial.user||contextoInicial.user.id!==op.userId||!contextoInicial.perfil||contextoInicial.perfil.tenant_id!==p.tenant_id||contextoInicial.perfil.papel!==p.papel)
          throw Error('Sessão alterada antes do CAS.');
        /* Patch legado de inicialização não pode limpar campos atuais. A
           conciliação por GET preserva os dados e a operação original. */
        if(fila.importacaoLegada&&fila.importacaoLegada(op))
          return Promise.resolve({estado:'importacao_legada_pendente'});
        return chamar('/rest/v1/rpc/iad_oportunidade_cas_idempotente', {
          metodo:'POST',
          corpo:{ p_id:op.recordId, p_tenant_id:op.tenantId,
            p_revisao:op.expectedRevision, p_patch:op.patch,
            p_operation_id:op.operationId }
        }).then(function(r) {
          const contextoAtual=sessao();
          if(!contextoAtual||!contextoAtual.user||contextoAtual.user.id!==op.userId||!contextoAtual.perfil||contextoAtual.perfil.tenant_id!==p.tenant_id||contextoAtual.perfil.papel!==p.papel)throw Error('Sessão alterada durante o CAS.');
          const resultado=Array.isArray(r)?r[0]:null;
          if(resultado&&resultado.estado==='ok'&&resultado.revisao_atual!=null&&Number(resultado.revisao_atual)===Number(op.expectedRevision)) {
            /* RPC autorizada e recibo idempotente sem alteração de dados:
               confirmar exclusivamente por leitura integral, no mesmo contexto. */
            const assinatura=sessao();
            return chamar('/rest/v1/oportunidades?select=*&id=eq.'+encodeURIComponent(op.recordId)+'&tenant_id=eq.'+encodeURIComponent(op.tenantId)+'&limit=1').then(function(rows){
              const s=sessao();
              if(!assinatura||!s||!s.user||!assinatura.user||s.user.id!==assinatura.user.id||!s.perfil||!assinatura.perfil||s.perfil.tenant_id!==assinatura.perfil.tenant_id||s.perfil.papel!==assinatura.perfil.papel)
                throw Error('Sessão alterada durante confirmação CAS.');
              if(!Array.isArray(rows)||rows.length!==1)return resultado;
              return Object.assign({},resultado,{provaRemota:rows[0]});
            });
          }
          if(!resultado||resultado.estado!=='conflito_ou_inacessivel')
            return resultado;
          /* SECURITY: a RPC retorna o mesmo estado para revisão antiga OU
             falta de acesso. Sem leitura remota AUTORIZADA e prova de que a
             revisão avançou, não liberar outras gravações da sessão como se
             fosse apenas concorrência legítima. A leitura respeita RLS e
             nunca tenta escrita, rebase ou mudança de tenant. */
          const busca='/rest/v1/oportunidades?select=id,tenant_id,revisao'+
            '&id=eq.'+encodeURIComponent(op.recordId)+
            '&tenant_id=eq.'+encodeURIComponent(op.tenantId)+'&limit=1';
          return chamar(busca).then(function(linhas) {
            const remoto=Array.isArray(linhas)&&linhas.length===1?linhas[0]:null;
            const revisao=remoto&&Number(remoto.revisao);
            if(remoto&&String(remoto.id)===String(op.recordId)&&
              String(remoto.tenant_id)===String(op.tenantId)&&
              Number.isSafeInteger(revisao)&&revisao>op.expectedRevision)
              return {estado:'conflito'};
            return {estado:'permissao_ou_registro_indisponivel'};
          });
        });
      });
    return fila;
  }
  function enfileirarEdicaoCAS(op) {
    const s = sessao();
    const p = s && s.perfil, u = s && s.user;
    if (!p || !u) return Promise.reject(new Error('Sessão CAS ausente.'));
    try {
      const validada=global.IADCAS.operation({
        tenantId:op.tenantId||p.tenant_id,userId:u.id,table:'oportunidades',
        recordId:op.recordId,expectedRevision:op.expectedRevision,
        operationId:op.operationId,patch:op.patch
      });
      if (Object.keys(validada.patch).some(function(k) {
        return ['id','tenant_id','dono_id','revisao','criado_em','atualizado_em'].indexOf(k)>=0;
      })) throw new Error('Campo protegido no CAS SQL.');
      const fila=filaCASDaSessao(validada.tenantId);
      fila.enqueue(validada);
      /* Uma oportunidade bloqueada não impede o ACK de outra. */
      return fila.flushIndependentes?fila.flushIndependentes():fila.flush();
    } catch(e) { return Promise.reject(e); }
  }
  function tenantsComFilaCAS() {
    const atual=sessao(),p=atual && atual.perfil,u=atual && atual.user;
    if(!u||!u.id||!p||!p.tenant_id) throw Error('Sessão CAS ausente.');
    const tenants=new Set([p.tenant_id]);
    if(p.papel==='admin' && global.localStorage && typeof global.localStorage.key==='function') {
      const prefix='iad-crm:cas:v273:',sufixo=':'+encodeURIComponent(String(u.id));
      for(let i=0;i<global.localStorage.length;i++) {
        const k=global.localStorage.key(i);
        /* Os ACKs duraveis ficam em chave :ack-v1 apos a ultima operacao.
           Um admin pode ter so recibos de outra empresa, sem fila original. */
        const sufixoAck=sufixo+':ack-v1';
        if(k&&k.startsWith(prefix)&&(k.endsWith(sufixo)||k.endsWith(sufixoAck))) {
          const fim=k.endsWith(sufixoAck)?sufixoAck:sufixo;
          const t=decodeURIComponent(k.slice(prefix.length,k.length-fim.length));
          if(t)tenants.add(t);
        }
      }
    }
    return Array.from(tenants);
  }
  function retomarFilaCAS() {
    try {
      return tenantsComFilaCAS().reduce(function(anterior,tenant) {
        return anterior.then(function(resumo) {
          const fila=filaCASDaSessao(tenant),pendentes=fila.pending();
          /* Um conflito de registro não deve bloquear oportunidades
             independentes da mesma empresa nem filas de outras empresas
             administradas pela mesma sessão. O CAS SQL continua autoridade. */
          const drenar=fila.flushIndependentes||fila.flush;
          return drenar().then(function(r) {
            /* Reconciliar ACKs anteriores mesmo quando a operacao seguinte
               bloqueou. Um lote parcialmente confirmado nao e perda nem
               sucesso completo: a operacao conflitante continua na fila. */
            const ack=fila.pendingAcks ? fila.pendingAcks() :
              ((r && r.acks)||[]).map(function(x) {
                return {operation:pendentes.find(function(y) {
                  return y.operationId===x.operationId;
                }),revisaoAtual:x.revisaoAtual};
              });
            return ack.reduce(function(p,x) {
              return p.then(function() {
                const op=x.operation;
                if(!op) throw Error('Recibo CAS sem operação original.');
                /* Reconstruir a base remota do ACK antes do envio normal.
                   Após reload o Store não tem necessariamente revisão-base. */
                return chamar('/rest/v1/oportunidades?select=*&id=eq.' +
                  encodeURIComponent(op.recordId) + '&tenant_id=eq.' +
                  encodeURIComponent(op.tenantId) + '&limit=1').then(function(rows) {
                    if(!Array.isArray(rows)||rows.length!==1)
                      throw Error('CAS confirmado, mas oportunidade não pode ser reconciliada.');
                    const raw=rows[0];
                    if(String(raw.id)!==String(op.recordId)||String(raw.tenant_id)!==String(op.tenantId)||raw.revisao==null||!Number.isSafeInteger(Number(raw.revisao))||x.revisaoAtual==null||!Number.isSafeInteger(Number(x.revisaoAtual))||Number(raw.revisao)<Number(x.revisaoAtual))throw Error('ACK não conciliado; recibo preservado.');
                    if(Number(x.revisaoAtual)===Number(op.expectedRevision)&&!fila.satisfazRemoto(op,raw,true))throw Error('ACK sem alteração não comprovado; recibo preservado.');
                    const remote=paraApp(raw);
                    if(Store.memorizarRevisoesRemotas)Store.memorizarRevisoesRemotas([remote]);
                    const local=(Store.obter().oportunidades||[]).find(function(z) {
                      return z.id===op.recordId&&z.tenantId===op.tenantId;
                    });
                    if(local && Number.isSafeInteger(remote.revisao))local.revisao=remote.revisao;
                    /* A confirmacao duravel so e removida apos leitura,
                       verificacao e reconciliacao do registro remoto. */
                    if(fila.confirmAck)fila.confirmAck(op.operationId);
                  });
              });
            },Promise.resolve()).then(function() {
              resumo.sent+=Number(r&&r.sent||0);
              if(r && (r.blocked||r.busy)) {
                const motivo=String(r.reason||'').toLowerCase();
                if(!r.busy&&motivo==='conflito') {
                  /* A edição conflitante fica na fila. Continuar as demais
                     empresas; o erro somente sobe após a conciliação dos ACKs. */
                  resumo.conflitos+=(Number(r.gruposBloqueados)||1);
                  return resumo;
                }
                const detalhe='Operação CAS ainda sem confirmação do servidor.';
                throw new Error(detalhe+' Edições pendentes preservadas; '+
                  'não limpe os dados do navegador.');
              }
              return resumo;
            });
          });
        });
      },Promise.resolve({sent:0,blocked:false,conflitos:0})).then(function(resumo) {
        if(resumo.conflitos) {
          throw new Error('Conflito de revisão no servidor. '+
            resumo.conflitos+' registro(s) aguardam resolução; '+
            'operações independentes confirmadas e preservadas com ACK durável. '+
            'Não limpe os dados do navegador.');
        }
        return resumo;
      });
    } catch(e) { return Promise.reject(e); }
  }

  /* CAS P0: reenvios simultâneos da entrada e do agendador não podem
     concorrer contra a mesma fila local. Uma promessa por aba/identidade
     conserva a ordem e evita respostas ACK duplicadas. */
  let retomadaCASEmCurso = null;
  function retomarFilaCASSeguro() {
    if (retomadaCASEmCurso) return retomadaCASEmCurso;
    let tentativa;
    try { tentativa = retomarFilaCAS(); }
    catch(e) { return Promise.reject(e); }
    /* Somente após falha CAS, verificar se o servidor JÁ contém o patch
       inteiro. A prova é read-only; reconhecimento local tem recibo durável.
       Conflito verdadeiro permanece protegido, sem rebase ou sobrescrita.
       Uma única tentativa de recuperação por execução evita loops. */
    retomadaCASEmCurso = Promise.resolve(tentativa).catch(function(erro) {
      const mensagem=String(erro&&erro.message||'');
      /* Um ACK perdido também pode aparecer como sem_confirmação, apesar de
         o patch já estar integralmente aplicado. A conciliação continua
         exclusivamente por GET + prova de todos os campos; nunca faz rebase. */
      if(!/Conflito de revisão no servidor|Operação CAS ainda sem confirmação do servidor|CAS ACK sem revisão válida/i.test(mensagem))throw erro;
      return conciliarCASJaAplicadasSomenteLeitura().then(function(resultado) {
        if(!resultado.reconhecidas&&!resultado.recibosConciliados)throw erro;
        /* Se restarem operações, elas serão tratadas normalmente pelo CAS,
           com a revisão original intacta e sem contornar o servidor. */
        return retomarFilaCAS();
      });
    }).finally(function() { retomadaCASEmCurso = null; });
    return retomadaCASEmCurso;
  }
  /* Diagnóstico P0 somente quantitativo: nenhuma operação, patch, ID,
     empresa ou credencial sai da fila persistente para a interface. */
  function diagnosticoPendenciasCAS() {
    let quantidade=0,filas=0;
    try {
      tenantsComFilaCAS().forEach(function(tenant) {
        const fila=filaCASDaSessao(tenant);
        const n=fila.pending().length+
          (fila.pendingAcks?fila.pendingAcks().length:0);
        if(n){filas++;quantidade+=n;}
      });
      return {quantidade:quantidade,filas:filas,disponivel:true};
    } catch(e) {
      return {quantidade:null,filas:null,disponivel:false};
    }
  }
  /* P0: inspeção exclusivamente de leitura das operações CAS.
     Não publica IDs/patches em UI, não altera fila, não reenvia RPC.
     Limite protege a rede de grandes históricos não sincronizados. */
  /* Incidente P0: diagnosticar filas maiores que trinta em páginas de 30.
     A consulta é GET, não cria ACK, não reenvia nem retira operações.
     Quatro leituras em paralelo evitam trinta RTTs sequenciais sem criar
     rajada desnecessária no PostgREST. Os estados não revelam payload. */
  function inspecionarPendenciasCAS() {
    const pagina=arguments[0]; /* compatível com testes e chamadas legadas sem argumento */
    let filas;
    try {
      filas=tenantsComFilaCAS().map(function(tenant) {
        const fila=filaCASDaSessao(tenant);
        const pendentes=fila.pending().map(function(op) {return {tipo:'op',op:op};});
        const acks=fila.pendingAcks?fila.pendingAcks().map(function(r) {
          return {tipo:'ack',op:r.operation};
        }):[];
        return pendentes.concat(acks);
      }).reduce(function(a,b){return a.concat(b);},[]);
    } catch(e) {
      return Promise.resolve({disponivel:false,total:null,verificados:0,itens:[]});
    }
    const total=filas.length,limite=30;
    const paginas=Math.max(1,Math.ceil(total/limite));
    const numeroPagina=pagina===undefined?1:Number(pagina);
    if(!Number.isSafeInteger(numeroPagina)||numeroPagina<1||numeroPagina>paginas)
      return Promise.reject(Error('Página do diagnóstico CAS inválida.'));
    const inicio=(numeroPagina-1)*limite;
    const selecionadas=filas.slice(inicio,inicio+limite);
    const itens=new Array(selecionadas.length);
    /* No app real, validar troca de sessão. O inspector também é executado
       isoladamente nos testes legados, cuja dependência 'sessao' não existe. */
    const checarSessao=typeof sessao==='function';
    const assinatura=checarSessao?sessao():null;
    const usuario=String(assinatura&&assinatura.user&&assinatura.user.id||'');
    const validaSessao=function(){
      if(!checarSessao) return; /* apenas harness isolado sem autenticação */
      const atual=sessao();
      if(!usuario||!atual||!atual.user||String(atual.user.id)!==usuario)
        throw Error('Sessão alterada durante a inspeção; fila preservada.');
    };
    /* Até 4 GETs por lote, sem POST nem mutação de storage. */
    const grupos=[];
    for(let i=0;i<selecionadas.length;i+=4) {
      const posicao=i;
      grupos.push(function(){
        validaSessao();
        return Promise.all(selecionadas.slice(posicao,posicao+4).map(function(registro,k){
          const indice=posicao+k,op=registro.op;
          if(!op||!op.recordId||!op.tenantId) {
            itens[indice]={numero:inicio+indice+1,estado:'dados_locais_incompletos'};
            return Promise.resolve();
          }
          return chamar('/rest/v1/oportunidades?select=*&'+
            'id=eq.'+encodeURIComponent(op.recordId)+
            '&tenant_id=eq.'+encodeURIComponent(op.tenantId)+'&limit=1')
            .then(function(rows) {
              validaSessao();
              let estado='registro_indisponivel';
              if(Array.isArray(rows)&&rows.length===1) {
                const revisao=Number(rows[0].revisao);
                const base=Number(op.expectedRevision);
                const validos=rows[0].revisao!==null&&rows[0].revisao!==undefined&&
                  op.expectedRevision!==null&&op.expectedRevision!==undefined&&
                  Number.isSafeInteger(revisao)&&Number.isSafeInteger(base);
                const fila=filaCASDaSessao(op.tenantId);
                estado=registro.tipo==='ack'?'ack_aguardando_conciliacao':
                  !validos?'revisao_indefinida':
                  fila.satisfazRemoto&&fila.satisfazRemoto(op,rows[0])?
                    'ja_aplicada':
                  revisao===base?'revisao_compativel':
                    'conflito_de_revisao';
              }
              itens[indice]={numero:inicio+indice+1,estado:estado};
            }).catch(function(e) {
              /* Mudança de sessão não pode ser mascarada por "falha de consulta". */
              validaSessao();
              itens[indice]={numero:inicio+indice+1,estado:'consulta_indisponivel'};
            });
        }));
      });
    }
    return grupos.reduce(function(anterior,grupo){
      return anterior.then(grupo);
    },Promise.resolve()).then(function(){
      validaSessao();
      return {disponivel:true,total:total,verificados:itens.length,
        pagina:numeroPagina,paginas:paginas,itens:itens};
    });
  }
  /* Recuperação solicitada explicitamente: sem POST/PUT/PATCH.
     Só reconhece uma operação quando a leitura RLS comprova que TODOS os
     campos da edição já estão aplicados. Recibo é persistido ANTES de
     retirar a operação; conflitos permanecem intocados. */
  function reconhecerEdicaoCASJaAplicada(numero) {
    if(!Number.isSafeInteger(numero)||numero<1||numero>30)
      return Promise.reject(Error('Número de edição inválido.'));
    let registros;
    try {
      registros=tenantsComFilaCAS().map(function(tenant) {
        const fila=filaCASDaSessao(tenant);
        return fila.pending().map(function(op){return {tipo:'op',op:op};}).concat(
          fila.pendingAcks?fila.pendingAcks().map(function(r) {
            return {tipo:'ack',op:r.operation};
          }):[]);
      }).reduce(function(a,b){return a.concat(b);},[]);
    } catch(e){return Promise.reject(e);}
    const candidato=registros[numero-1];
    if(!candidato||candidato.tipo!=='op')
      return Promise.reject(Error('Esta edição não está pendente de envio.'));
    const op=candidato.op,fila=filaCASDaSessao(op.tenantId);
    if(fila.pending()[0]?.operationId!==op.operationId)
      return Promise.reject(Error('Concilie primeiro a edição anterior da mesma fila.'));
    return chamar('/rest/v1/oportunidades?select=*&id=eq.'+
      encodeURIComponent(op.recordId)+'&tenant_id=eq.'+
      encodeURIComponent(op.tenantId)+'&limit=1').then(function(rows) {
      if(!Array.isArray(rows)||rows.length!==1)
        throw Error('Registro não disponível: edição local preservada.');
      const resultado=fila.reconhecerAplicada(op.operationId,rows[0]);
      return retomarFilaCASSeguro().then(function(){
        return {reconhecida:resultado.reconhecida,outrasPendencias:false};
      },function(){
        return {reconhecida:resultado.reconhecida,outrasPendencias:true};
      });
    });
  }
  /* P0 37 operações: recuperação SOMENTE do que está provadamente aplicado.
     Não executa flush/RPC de escrita, não decide conflitos e não atravessa
     operações com revisão divergente. Os ACKs são duráveis antes da retirada.
     O modo é voluntário; preservar backup exportado antes de acioná-lo. */
  function conciliarCASJaAplicadasSomenteLeitura(aceitarImportacoesLegadas) {
    let tenants,identidade;
    try {
      identidade=sessao();
      if(!identidade||!identidade.user||!identidade.user.id)
        throw Error('Sessão autenticada necessária.');
      tenants=tenantsComFilaCAS();
    } catch(e){return Promise.reject(e);}
    const usuario=String(identidade.user.id);
    const tenantInicial=String(identidade.perfil&&identidade.perfil.tenant_id||'');
    const papelInicial=String(identidade.perfil&&identidade.perfil.papel||'');
    const maximo=500;
    const resultado={verificadas:0,reconhecidas:0,recibosConciliados:0,
      restantes:0,motivo:''};
    const checarSessao=function(){
      const atual=sessao();
      if(!atual||!atual.user||String(atual.user.id)!==usuario||
        String(atual.perfil&&atual.perfil.tenant_id||'')!==tenantInicial||
        String(atual.perfil&&atual.perfil.papel||'')!==papelInicial)
        throw Error('Sessão ou empresa mudou: operação interrompida e fila preservada.');
    };
    const ler=function(op){
      checarSessao();
      return chamar('/rest/v1/oportunidades?select=*&id=eq.'+
        encodeURIComponent(op.recordId)+'&tenant_id=eq.'+
        encodeURIComponent(op.tenantId)+'&limit=1').then(function(rows){
        checarSessao();
        if(!Array.isArray(rows)||rows.length!==1)
          throw Error('Oportunidade indisponível para prova. Nada descartado.');
        return rows[0];
      });
    };
    function conciliarTenant(tenant) {
      const fila=filaCASDaSessao(tenant);
      function conciliarRecibos() {
        const receipts=fila.pendingAcks?fila.pendingAcks():[];
        return receipts.reduce(function(prior,recibo) {
          return prior.then(function() {
            if(resultado.verificadas>=maximo)return;
            const op=recibo&&recibo.operation;
            if(!op)throw Error('Recibo incompleto: não confirmar.');
            resultado.verificadas++;
            return ler(op).then(function(remote){
              if(!fila.satisfazRemoto(op,remote,Number(recibo.revisaoAtual)===Number(op.expectedRevision)))
                throw Error('ACK sem prova integral dos campos: preservado.');
              if(!Number.isSafeInteger(Number(recibo.revisaoAtual))||
                 Number(remote.revisao)<Number(recibo.revisaoAtual))
                throw Error('Revisão remota anterior ao ACK: preservado.');
              fila.confirmAck(op.operationId);
              resultado.recibosConciliados++;
            });
          });
        },Promise.resolve());
      }
      function reconhecerCabeca(){
        if(resultado.verificadas>=maximo)return Promise.resolve();
        const pendentes=fila.pending();
        if(!pendentes.length)return Promise.resolve();
        const op=pendentes[0];resultado.verificadas++;
        return ler(op).then(function(remote){
          if(fila.provaImportacaoLegada&&fila.provaImportacaoLegada(op,remote,aceitarImportacoesLegadas===true)){
            fila.arquivarImportacaoComprovada(op.operationId,remote,aceitarImportacoesLegadas===true);
            resultado.reconhecidas++;
            return reconhecerCabeca();
          }
          if(fila.provaExata&&Number(remote.revisao)===Number(op.expectedRevision)&&fila.provaExata(op,remote)){
            fila.arquivarComprovadaIndependente(op.operationId,remote,false);
            resultado.reconhecidas++;
            return reconhecerCabeca();
          }
          if(!fila.satisfazRemoto(op,remote)) {
            resultado.motivo='Primeira edição não comprovada no servidor; conflito ou revisão pendente.';
            return;
          }
          fila.reconhecerAplicada(op.operationId,remote);
          resultado.reconhecidas++;
          /* O recibo permanece durável e só é confirmado após prova remota. */
          return conciliarRecibos().then(reconhecerCabeca);
        });
      }
      /* Recuperação explícita pode tratar registros independentes sem
         atravessar uma edição anterior do MESMO registro. */
      function reconhecerIndependentes(){
        const bloqueados=new Set();
        return fila.pending().reduce(function(p,op){
          return p.then(function(){
            if(resultado.verificadas>=maximo)return;
            const grupo=JSON.stringify([op.table,op.recordId]);
            if(bloqueados.has(grupo))return;
            resultado.verificadas++;
            return ler(op).then(function(remote){
              if(!fila.provaExata(op,remote)&&!fila.provaImportacaoLegada(op,remote,true)){
                bloqueados.add(grupo);
                resultado.motivo='Divergências reais preservadas; registros independentes verificados.';
                return;
              }
              checarSessao();
              fila.arquivarComprovadaIndependente(op.operationId,remote,true);
              resultado.reconhecidas++;
            });
          });
        },Promise.resolve());
      }
      return conciliarRecibos().then(aceitarImportacoesLegadas===true?reconhecerIndependentes:reconhecerCabeca);
    }
    return tenants.reduce(function(p,tenant){
      return p.then(function(){
        if(resultado.motivo&&aceitarImportacoesLegadas!==true)return;
        return conciliarTenant(tenant);
      });
    },Promise.resolve()).then(function(){
      checarSessao();
      const d=diagnosticoPendenciasCAS();
      resultado.restantes=d.disponivel?d.quantidade:null;
      if(resultado.verificadas>=maximo)
        resultado.motivo='Limite de verificações atingido; demais edições preservadas.';
      return resultado;
    });
  }

  /* P0 CAS: comparar em memoria do navegador; nenhum patch/valor
     comercial e transmitido para analiticos ou retornado no diagnostico
     agregado. So a primeira operacao pendente pode ser resolvida. */
  function conflitoCASPrimeiraOperacao(numero) {
    if(!Number.isSafeInteger(numero)||numero<1||numero>30)
      throw Error('Numero de operacao CAS invalido.');
    const records=tenantsComFilaCAS().map(function(tenant){
      const fila=filaCASDaSessao(tenant);
      return fila.pending().map(function(op){return {tipo:'op',op:op};}).concat(
        fila.pendingAcks?fila.pendingAcks().map(function(x){
          return {tipo:'ack',op:x.operation};
        }):[]);
    }).reduce(function(a,b){return a.concat(b);},[]);
    const item=records[numero-1];
    if(!item||item.tipo!=='op')throw Error('Edicao nao pendente.');
    const op=item.op,fila=filaCASDaSessao(op.tenantId);
    if(fila.pending()[0]?.operationId!==op.operationId)
      throw Error('Resolva primeiro a edicao anterior da mesma fila.');
    return {op:op,fila:fila};
  }
  function lerConflitoCAS(numero) {
    let entry;
    try {entry=conflitoCASPrimeiraOperacao(numero);}
    catch(e){return Promise.reject(e);}
    const op=entry.op;
    return chamar('/rest/v1/oportunidades?select=*&id=eq.'+
      encodeURIComponent(op.recordId)+'&tenant_id=eq.'+
      encodeURIComponent(op.tenantId)+'&limit=1').then(function(rows) {
      if(!Array.isArray(rows)||rows.length!==1)
        throw Error('Registro remoto indisponivel. Nada foi alterado.');
      const remote=rows[0],revision=remote.revisao;
      if(!Number.isSafeInteger(revision)||!Number.isSafeInteger(op.expectedRevision)||
        revision<=op.expectedRevision)
        throw Error('Conflito de revisao nao comprovado.');
      if(entry.fila.satisfazRemoto(op,remote))
        throw Error('Edicao ja aplicada. Utilize Reconhecer edicao ja aplicada.');
      const itens=Object.keys(op.patch||{}).slice(0,30).map(function(field) {
        const formatar=function(value){
          const raw=value===undefined?'(ausente)':JSON.stringify(value);
          return String(raw===undefined?'(indefinido)':raw).slice(0,10000);
        };
        const localRaw=JSON.stringify(op.patch[field]),remotoRaw=JSON.stringify(remote[field]);
        return {campo:field,local:formatar(op.patch[field]),
          servidor:formatar(remote[field]),
          truncado:String(localRaw||'').length>10000||String(remotoRaw||'').length>10000};
      });
      if(!itens.length||Object.keys(op.patch).length>itens.length)
        throw Error('A edicao possui campos demais para comparacao segura; fila preservada.');
      return {numero:numero,revisaoServidor:revision,
        revisaoOriginal:op.expectedRevision,campos:itens,
        camposOmitidos:Math.max(0,Object.keys(op.patch).length-itens.length)};
    });
  }
  function resolverConflitoCASManterServidor(numero,revisaoVista) {
    if(!Number.isSafeInteger(revisaoVista))
      return Promise.reject(Error('Revisao de confirmacao invalida.'));
    let entry;
    try{entry=conflitoCASPrimeiraOperacao(numero);}
    catch(e){return Promise.reject(e);}
    const op=entry.op;
    return chamar('/rest/v1/oportunidades?select=*&id=eq.'+
      encodeURIComponent(op.recordId)+'&tenant_id=eq.'+
      encodeURIComponent(op.tenantId)+'&limit=1').then(function(rows){
      if(!Array.isArray(rows)||rows.length!==1)
        throw Error('Registro remoto nao encontrado. Fila preservada.');
      entry.fila.manterServidor(op.operationId,rows[0],revisaoVista);
      /* Não disparar flush das próximas operações após a escolha manual.
         Elas podem pertencer a outro conflito e exigem revisão independente. */
      const restante=diagnosticoPendenciasCAS();
      if(!restante.disponivel)
        return {arquivada:true,outrasPendencias:true};
      return {arquivada:true,outrasPendencias:restante.quantidade>0};
    });
  }
  /* P0: a opção SIMÉTRICA à escolha do servidor: usuário confirma os
     campos locais, o registro remoto é lido novamente com RLS, e a revisão
     assinada pela comparação é validada ANTES da troca da fila.
     A fila original é arquivada em storage durável; somente depois
     criamos outra operação CAS, com novo ID idempotente. */
  function resolverConflitoCASReaplicarLocal(numero,revisaoVista,campos){
    if(!Number.isSafeInteger(revisaoVista))
      return Promise.reject(Error('Revisão de comparação inválida.'));
    if(!Array.isArray(campos)||!campos.length||campos.length>30||
       campos.some(x=>typeof x!=='string'))
      return Promise.reject(Error('Selecione ao menos um campo local válido.'));
    let entry;
    try {entry=conflitoCASPrimeiraOperacao(numero);}
    catch(e){return Promise.reject(e);}
    const op=entry.op;
    const identidade=sessao&&sessao();
    const usuario=String(identidade&&identidade.user&&identidade.user.id||'');
    const empresa=String(identidade&&identidade.perfil&&identidade.perfil.tenant_id||'');
    return chamar('/rest/v1/oportunidades?select=*&id=eq.'+
      encodeURIComponent(op.recordId)+'&tenant_id=eq.'+
      encodeURIComponent(op.tenantId)+'&limit=1').then(function(rows){
      const atual=sessao&&sessao();
      if(!usuario||!atual||String(atual.user&&atual.user.id||'')!==usuario||
        String(atual.perfil&&atual.perfil.tenant_id||'')!==empresa)
        throw Error('Sessão mudou; edição local preservada.');
      if(!Array.isArray(rows)||rows.length!==1)
        throw Error('Registro remoto indisponível; edição preservada.');
      if(!global.crypto||typeof global.crypto.randomUUID!=='function')
        throw Error('Identificador criptográfico indisponível; edição preservada.');
      const resultado=entry.fila.reaplicarLocal(op.operationId,rows[0],
        revisaoVista,campos,global.crypto.randomUUID());
      /* Pode haver outra operação na fila; se a transmissão falhar, a nova
         edição permanecerá protegida com recibo idempotente e será retomada. */
      if(!resultado.enfileirada)
        return {arquivada:true,confirmada:true,restantes:diagnosticoPendenciasCAS().quantidade};
      return retomarFilaCASSeguro().then(function(){
        return {arquivada:true,confirmada:true,restantes:diagnosticoPendenciasCAS().quantidade};
      },function(e){
        return {arquivada:true,confirmada:false,restantes:diagnosticoPendenciasCAS().quantidade,
          motivo:String(e&&e.message||'Sem confirmação do servidor')};
      });
    });
  }
  /* Cópia local explícita. Nunca limpa fila e nunca envia operações.
     Conteúdo sensível: é exclusivamente para arquivo baixado pelo usuário. */
  function exportarPendenciasCAS() {
    const operacoes = [],recibos=[],historicoResolvido=[];
    tenantsComFilaCAS().forEach(function(tenant) {
      const fila=filaCASDaSessao(tenant);
      fila.pending().forEach(function(op) { operacoes.push(op); });
      if(fila.pendingAcks)fila.pendingAcks().forEach(function(x) {
        recibos.push(x);
      });
      if(fila.archived)fila.archived().forEach(function(x){
        historicoResolvido.push(x);
      });
    });
    return { formato:'iad-cas-pendencias-v1', geradoEm:new Date().toISOString(),
      quantidade:operacoes.length+recibos.length+historicoResolvido.length,
      operacoes:operacoes,
      recibosConfirmadosPendentesDeConciliacao:recibos,
      historicoResolvidoPreservado:historicoResolvido };
  }

  // Em "Todas", não escolher empresa por ordem nem pelo cadastro do admin.
  function contextoIA() {
    const ctx=Store.contexto(),u=ctx.usuario,f=ctx.filtros||{},s=sessao();
    const t=u&&s?.user?.id===u.id?(ctx.admin?(f.tenant&&f.tenant!=='todas'?f.tenant:null):ctx.tenantId):null;
    const tenant=typeof t==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t)?t:null;
    return {tenant,assinatura:JSON.stringify([u?.id||null,s?.user?.id||null,ctx.admin,ctx.tenantId,f.tenant,f.usuario,config().url])};
  }
  function memoriaEscopo(){
    const ctx=Store.contexto(),u=ctx.usuario,c=contextoIA();
    if(!u||!c.tenant||!conectado())return null;
    return {tenant:c.tenant,usuario:u.id,assinatura:JSON.stringify([c.assinatura,u.papel])};
  }
  function memoriaConsulta(acao,dados){
    const e=memoriaEscopo(),d=dados||{};
    if(!e)return Promise.reject(Error('Selecione uma empresa específica com sessão autenticada.'));
    const conferir=()=>{if(memoriaEscopo()?.assinatura!==e.assinatura)throw Error('Sessão ou empresa alterada.');};
    const base='/rest/v1/iad_consultas_salvas',filtro='tenant_id=eq.'+encodeURIComponent(e.tenant)+'&dono_id=eq.'+encodeURIComponent(e.usuario);
    const cols='id,tenant_id,dono_id,pergunta,criado_em';
    const op={autenticado:true,conferirEscopo:conferir};
    let caminho;
    if(acao==='listar'){
      caminho=base+'?'+filtro+'&select='+cols+'&order=criado_em.desc,id.desc&limit=30';
    }else if(acao==='salvar'){
      const pergunta=String(d.pergunta||'').trim();
      if(!pergunta||pergunta.length>1000)return Promise.reject(Error('A consulta deve ter de 1 a 1.000 caracteres.'));
      caminho=base+'?select='+cols;
      Object.assign(op,{metodo:'POST',corpo:{tenant_id:e.tenant,pergunta},cabecalhos:{Prefer:'return=representation'}});
    }else if(acao==='remover'){
      if(typeof d.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(d.id))return Promise.reject(Error('Consulta inválida.'));
      caminho=base+'?'+filtro+'&id=eq.'+encodeURIComponent(d.id)+'&select='+cols;
      Object.assign(op,{metodo:'DELETE',cabecalhos:{Prefer:'return=representation'}});
    }else return Promise.reject(Error('Operação de memória não reconhecida.'));
    conferir();
    return Promise.resolve(chamar(caminho,op)).then(r=>{
      conferir();
      if(!Array.isArray(r)||r.some(x=>x?.tenant_id!==e.tenant||x?.dono_id!==e.usuario||typeof x.pergunta!=='string'||typeof x.id!=='string'))throw Error('Resposta de memória fora do escopo esperado.');
      if(acao!=='listar'&&r.length!==1)throw Error('O servidor não confirmou a operação.');
      return r;
    });
  }
  function chamarFuncao(nome, corpo) {
    const pedido=corpo||{};
    if(nome!=='assistente'||pedido.tipo==='teste_empresa')return chamar('/functions/v1/'+nome,{metodo:'POST',corpo:pedido});
    const escopo=contextoIA();
    if(!escopo.tenant){const e=Error('Selecione uma empresa específica para utilizar a IA.');e.status=403;return Promise.reject(e);}
    const conferir=()=>{if(contextoIA().assinatura!==escopo.assinatura)throw Error('Sessão, empresa ou carteira alterada durante a análise.');};
    return Promise.resolve(chamar('/functions/v1/'+nome,{metodo:'POST',corpo:{...pedido,tenant_id:escopo.tenant},conferirEscopo:conferir})).then(r=>{conferir();return r;});
  }

  /* A sonda da tela "O banco está em dia?".

     A PRIMEIRA tentativa foi pedir a raiz do PostgREST, que descreve a si
     mesma — tabelas, colunas e funções num documento só. O Supabase recusou:
     `Secret API key required`. Aquele documento é privilégio da chave
     SECRETA, e a chave secreta não pode existir dentro deste aplicativo, nem
     aqui nem em lugar nenhum — ela ignora as políticas de linha e quem a tem
     lê a base inteira de todo mundo.

     Então a pergunta mudou de forma. Em vez de pedir o mapa, pergunta-se tabela
     por tabela: "me devolva estas colunas, zero linhas". O servidor responde
     uma lista vazia quando tudo existe, e recusa nomeando o que não existe
     quando falta. É a mesma porta que o aplicativo já usa o dia inteiro, com a
     mesma chave publicável e a mesma sessão.

     `limit=0` não é detalhe: NENHUM registro é lido. A pergunta é sobre o
     formato da tabela, nunca sobre o conteúdo dela.

     Mora aqui e não no conferencia.js porque é assunto de HTTP, e porque
     `chamar` não é exportado de propósito — abrir a porta para qualquer
     caminho seria dar a toda tela do app a chave do servidor. Esta função abre
     uma fresta do tamanho exato: GET, uma tabela, sem corpo, zero linhas. */
  function sondarTabela(tabela, colunas) {
    /* `*` e não `id` quando não há coluna a conferir: três tabelas não têm
       coluna chamada `id` — `convites` se identifica pelo e-mail,
       `segredos_email` pela caixa, `whatsapp_numeros` pelo número da Meta. Com
       `id` a sonda acusaria coluna faltando em tabela perfeitamente sã. Com
       `*`, a pergunta é só "você existe?", que é o que se queria. */
    const sel = (colunas && colunas.length) ? colunas.join(',') : '*';
    return chamar('/rest/v1/' + encodeURIComponent(tabela) +
      '?select=' + encodeURIComponent(sel) + '&limit=0');
  }

  /* ---------- autenticação (GoTrue) ---------- */
  function cadastrar(email, senha, dados) {
    return chamar('/auth/v1/signup', {
      metodo: 'POST', autenticado: false,
      corpo: { email: email, password: senha, data: dados || {} }
    }).then(function (r) {
      /* Com confirmação de e-mail ligada, o Supabase não devolve sessão aqui:
         ele manda o e-mail e espera o clique. */
      if (r && r.access_token) guardarSessao(r);
      return r;
    });
  }

  function entrar(email, senha) {
    return chamar('/auth/v1/token?grant_type=password', {
      metodo: 'POST', autenticado: false,
      corpo: { email: email, password: senha }
    }).then(function (r) {
      guardarSessao(r);
      return r;
    });
  }

  /* Os quatro `401` em /auth/v1/logout no console eram nossos.

     A ordem era: apagar a sessão daqui e DEPOIS avisar o servidor. Só que o
     aviso é uma chamada autenticada, e o token que ela precisava acabava de
     ser jogado fora — então saía com a chave pública e voltava 401, toda vez.
     Barulho vermelho no console que não era defeito nenhum do servidor, e que
     atrapalha quem está lendo o console à procura do defeito de verdade.

     Agora o pedido parte com o token na mão — os cabeçalhos são montados na
     hora da chamada — e a sessão é apagada no instante seguinte, sem esperar
     a resposta. Sair do app nunca pode depender da internet. E, quando a
     resposta chegar, já não há sessão aqui para a renovação tentar ressuscitar. */
  function sair() {
    const s = sessao();
    if (!s) { guardarSessao(null); return Promise.resolve(); }
    const aviso = chamar('/auth/v1/logout', { metodo: 'POST' }).catch(function () {});
    guardarSessao(null);
    return aviso;
  }

  /* ESTE ERA O DEFEITO, e ele explica a história inteira.

     O GoTrue devolve CREDENCIAL, e só: token novo, refresh novo, usuário.
     Gravar essa resposta crua por cima da sessão apagava o `perfil` — que é
     coisa do app, guardada ali para não perguntar ao servidor a cada envio.

     O estrago em cadeia: o app fica parado, o token de uma hora vence,
     `renovar` roda, o perfil some. A partir daí TODO envio morre em
     "Seu perfil não existe no banco" — para sempre, porque nada o repunha.
     O vendedor continua trabalhando, o app continua aceitando, e nada mais
     chega ao servidor. Foi assim que dezessete oportunidades se perderam.

     Guardar o perfil só quando é a MESMA pessoa: refresh que volta com outro
     usuário é outra sessão, e carregar o perfil de alguém para dentro dela
     seria o vazamento entre empresas pela porta dos fundos. */
  /* O refresh token do GoTrue é rotativo: duas chamadas paralelas com o
     mesmo token podem fazer uma delas voltar "Refresh Token Not Found".
     Uma promessa compartilhada por aba e uma conferência do token atual
     impedem que uma falha antiga derrube uma sessão mais nova. */
  function renovar() {
    if (renovacaoEmCurso) return renovacaoEmCurso;
    const anterior = sessao();
    if (!anterior || !anterior.refresh_token) {
      return Promise.reject(new Error('Sem sessão para renovar.'));
    }
    const tokenUsado = anterior.refresh_token;
    const pedido = chamar('/auth/v1/token?grant_type=refresh_token', {
      metodo: 'POST', autenticado: false, corpo: { refresh_token: tokenUsado }
    }).then(function (resposta) {
      const atual = sessao();
      /* Outra aba pode ter encerrado a sessão enquanto a renovação
         estava em trânsito. Não ressuscitar uma sessão sem dono. */
      if (!atual) {
        const expirada = new Error('Sua sessão foi encerrada. Entre novamente.');
        expirada.sessaoExpirada = true;
        if (typeof global.dispatchEvent === 'function' && typeof global.CustomEvent === 'function') {
          global.dispatchEvent(new global.CustomEvent('iad-sessao-expirada'));
        }
        throw expirada;
      }
      /* Outro login/aba já renovou. Não sobrescrever credencial mais nova. */
      if (atual.refresh_token !== tokenUsado) return atual;
      const nova = Object.assign({}, resposta);
      const antes = (anterior.user && anterior.user.id) || '';
      const agora = (nova.user && nova.user.id) || '';
      if (!nova.user && anterior.user) nova.user = anterior.user;
      if (anterior.perfil && (!agora || !antes || agora === antes)) {
        nova.perfil = anterior.perfil;
      }
      guardarSessao(nova);
      return nova;
    }).catch(function (e) {
      if (e && e.sessaoExpirada) throw e;
      const atual = sessao();
      /* Outra aba substituiu o token: use a sessão mais nova, não encerre. */
      if (atual && atual.refresh_token && atual.refresh_token !== tokenUsado) {
        return atual;
      }
      const mensagem = String((e && e.message) || '');
      const invalido = /invalid.refresh.token|refresh.token.not.found|refresh.token.already.used|invalid_grant|session_not_found|refresh.token.expired|refresh.token.revoked/i.test(mensagem) ||
        ((e && (e.status === 400 || e.status === 401)) &&
          /refresh|invalid.token|token.*not.found/i.test(mensagem));
      if (!invalido) throw e; /* Instabilidade de rede não é senha vencida. */
      /* Somente a credencial do Auth é apagada. Configuração, fila,
         carteira e dados pendentes de sincronização permanecem intactos. */
      guardarSessao(null);
      const erro = new Error('Sua sessão expirou. Entre novamente com seu e-mail e senha.');
      erro.sessaoExpirada = true;
      if (typeof global.dispatchEvent === 'function' && typeof global.CustomEvent === 'function') {
        global.dispatchEvent(new global.CustomEvent('iad-sessao-expirada'));
      }
      throw erro;
    });
    renovacaoEmCurso = pedido;
    return pedido.finally(function () {
      if (renovacaoEmCurso === pedido) renovacaoEmCurso = null;
    });
  }

  function eu() {
    return chamar('/auth/v1/user', {}).then(function (u) { return u; });
  }

  /* Duas leituras separadas de propósito. A pergunta "este usuário tem empresa?"
     decide se a pessoa entra ou fica presa na tela de empresa — e não pode
     depender de conseguir LER a empresa, que é outra permissão. Juntar as duas
     numa consulta só fazia uma falha na segunda derrubar a primeira. */
  function meuPerfil() {
    const s = sessao();
    if (!s || !s.user) return Promise.resolve(null);
    return chamar('/rest/v1/perfis?id=eq.' + s.user.id + '&select=*').then(function (linhas) {
      const perfil = (linhas && linhas[0]) || null;
      if (!perfil || !perfil.tenant_id) return perfil;
      /* O nome da empresa é enfeite: se não vier, o perfil continua valendo. */
      return chamar('/rest/v1/tenants?id=eq.' + perfil.tenant_id + '&select=id,nome,cnpj').then(
        function (ts) { perfil.tenants = (ts && ts[0]) || null; return perfil; },
        function () { return perfil; }
      );
    });
  }

  function salvarPerfil(dados) {
    const s = sessao();
    if (!s || !s.user) return Promise.reject(new Error('Entre na nuvem primeiro.'));
    return chamar('/rest/v1/perfis?id=eq.' + s.user.id, {
      metodo: 'PATCH', cabecalhos: { Prefer: 'return=representation' }, corpo: dados
    });
  }

  /* Criar a empresa e ligar o perfil a ela é uma coisa só, e é o banco que faz.
     Inserir em tenants daqui não funciona: o Postgres aplica as políticas de
     leitura à linha devolvida, e quem ainda não tem empresa não pode ler a que
     acabou de criar. Ver nuvem/correcao-01-criar-empresa.sql. */
  function criarMinhaEmpresa(nome, cnpj) {
    return chamar('/rest/v1/rpc/criar_minha_empresa', {
      metodo: 'POST', corpo: { p_nome: nome, p_cnpj: cnpj || '' }
    });
  }

  /* ---------- administração ----------
     As políticas do banco já deixam o administrador ler todos os perfis e
     empresas e atualizar perfis alheios. Faltava a tela — e enquanto ela não
     existia, incluir alguém no time exigia escrever SQL, que é onde o erro
     nasce. Quem não é administrador recebe lista vazia do próprio Postgres,
     não de uma checagem daqui. */
  function perfisDaNuvem() {
    return chamar('/rest/v1/perfis?select=*&order=criado_em.asc');
  }

  function listarFinders(offset, busca) {
    const p=new URLSearchParams({select:'id,tenant_id,tipo,nome,email,telefone,observacao,ativo,nome_fantasia,cpf,cnpj,responsavel,whatsapp,site,linkedin,cep,logradouro,numero,complemento,bairro,cidade,uf,pais,tenants!finders_tenant_id_fkey(nome)',order:'nome.asc,id.asc',limit:'101',offset:String(Math.max(0,Math.trunc(Number(offset)||0)))});
    if(busca)p.set('nome','ilike.*'+String(busca).trim().slice(0,200)+'*');
    return chamar('/rest/v1/finders?'+p.toString());
  }
  function empresasParaFinders(){return chamar('/rest/v1/tenants?select=id,nome&ativo=is.true&order=nome.asc');}
  function dadosCadastroComplementares(dados,campos){const out={};for(const k of campos)if(Object.prototype.hasOwnProperty.call(dados||{},k))out[k]=String(dados[k]??'').trim();return out;}
  function salvarFinder(id,dados){
    const corpo={tipo:dados.tipo,nome:String(dados.nome||'').trim(),email:String(dados.email||'').trim(),telefone:String(dados.telefone||'').trim(),observacao:String(dados.observacao||'').trim(),ativo:dados.ativo===true};
    if(!['PF','PJ'].includes(corpo.tipo)||!corpo.nome||corpo.nome.length>200)return Promise.reject(new Error('Informe tipo e nome válidos.'));
    Object.assign(corpo,dadosCadastroComplementares(dados,["nome_fantasia","cpf","cnpj","responsavel","whatsapp","site","linkedin","cep","logradouro","numero","complemento","bairro","cidade","uf","pais"]));
    if(corpo.tipo==='PF')Object.assign(corpo,{cnpj:'',nome_fantasia:'',responsavel:''});else corpo.cpf='';
    if(!id)corpo.tenant_id=dados.tenant_id;
    return chamar('/rest/v1/finders'+(id?'?id=eq.'+encodeURIComponent(id):''),{metodo:id?'PATCH':'POST',corpo,cabecalhos:{Prefer:'return=representation'}}).then(function(rows){
      if(!Array.isArray(rows)||rows.length!==1)throw Error('Cadastro não confirmado pelo servidor.');
      return rows[0];
    });
  }

  function listarPipelines(tenant) {
    if(!/^[0-9a-f-]{36}$/i.test(String(tenant||'')))return Promise.reject(Error('Empresa inválida'));
    const base='/rest/v1/pipelines?select=id,tenant_id,nome,padrao,recebimento_padrao,ativo,revisao,pipeline_etapas(id,tenant_id,pipeline_id,nome,ordem,funcao_comercial,tipo,cor,ativo)&tenant_id=eq.'+encodeURIComponent(tenant)+'&order=id.asc';
    const all=[];
    function page(offset){return chamar(base+'&limit=100&offset='+offset).then(rows=>{
      if(!Array.isArray(rows))throw Error('Catálogo não confirmado');all.push(...rows);
      return rows.length===100?page(offset+100):all;
    });}
    return page(0);
  }
  function gestaoRPC(nome,corpo){return chamar('/rest/v1/rpc/'+nome,{metodo:'POST',corpo});}
  function equipeComercial(tenant){return gestaoRPC('iad_equipe_comercial',{p_tenant:tenant});}
  function carteiraGestao(tenant,filtro,finder,dono,offset,busca){return gestaoRPC('iad_carteira_gestao',{p_tenant:tenant,p_filtro:filtro||'todos',p_finder:finder||null,p_dono:dono||null,p_offset:offset||0,p_busca:busca||''});}
  function atribuirFinder(tenant,op,finder,anterior){return gestaoRPC('iad_atribuir_finder',{p_tenant:tenant,p_oportunidade:op,p_finder:finder,p_anterior:anterior||null});}
  function distribuirOportunidade(tenant,op,revisao,destino){return gestaoRPC('iad_distribuir_oportunidade',{p_tenant:tenant,p_oportunidade:op,p_revisao:revisao,p_destino:destino});}
  function distribuirComTarefas(tenant,op,revisao,destino,mover){return gestaoRPC('iad_distribuir_oportunidade_com_tarefas',{p_tenant:tenant,p_oportunidade:op,p_revisao:revisao,p_destino:destino,p_mover_tarefas:mover===true});}
  function findersParaGestao(tenant,offset){
    const p=new URLSearchParams({select:'id,nome,tipo,ativo',tenant_id:'eq.'+tenant,order:'nome.asc,id.asc',limit:'500',offset:String(offset||0)});
    return chamar('/rest/v1/finders?'+p.toString());
  }
  function contasParaGestao(tenant,busca,offset){
    const p=new URLSearchParams({select:'id,nome,dono_id',tenant_id:'eq.'+tenant,order:'nome.asc,id.asc',limit:'101',offset:String(offset||0)});
    if(busca)p.set('nome','ilike.*'+String(busca).trim().slice(0,200)+'*');
    return chamar('/rest/v1/contas?'+p.toString());
  }
  function empresasDaNuvem() {
    return chamar('/rest/v1/tenants?select=*&order=nome.asc');
  }

  /* ---------- as conversas do WhatsApp ----------
     Diferente de tudo que passa por `sincronizar`: estas linhas não moram no
     navegador e não sobem daqui. Quem escreve é a Edge Function `whatsapp`,
     com a chave de serviço; o app só lê, e o RLS decide o que cada empresa
     enxerga. Ver nuvem/WHATSAPP.md.

     O teto de 2000 existe porque a carga de histórico traz 6 meses de uma vez:
     sem limite, o primeiro acesso depois de conectar o número puxaria tudo de
     uma vez para dentro do navegador. As mais recentes são as que importam. */
  /* ---------------- e-mail ----------------

     Mesmo desenho do WhatsApp, e pelo mesmo motivo: conversa não cabe no
     estado que o navegador carrega inteiro. Ela vive no servidor, o app lê o
     que precisa, e o casamento com contato e negociação acontece na hora. */
  function emailsDaNuvem(quantos) {
    return chamar('/rest/v1/emails?select=*&order=enviada_em.desc&limit=' + (quantos || 1000));
  }

  /* O vínculo vale para a CONVERSA inteira, não para a linha: quem casou uma
     vez casou a thread, e as respostas seguintes já nascem no lugar certo. */
  function vincularEmail(thread, contatoId, contaId, oportunidadeId) {
    return chamar('/rest/v1/emails?thread=eq.' + encodeURIComponent(thread), {
      metodo: 'PATCH',
      cabecalhos: { prefer: 'return=minimal' },
      corpo: { contato_id: contatoId || null, conta_id: contaId || null,
               oportunidade_id: oportunidadeId || null }
    });
  }

  /* Enfileirar é gravar a mensagem com estado 'fila'. Quem manda de verdade é
     a função do servidor, que tem a senha de aplicativo; o navegador nunca vê
     credencial nenhuma e nunca fala com servidor de e-mail.

     O id é gerado aqui e é o Message-ID de verdade que vai no cabeçalho. É ele
     que faz a resposta do cliente voltar amarrada à negociação sem adivinhação
     — e é por isso que ele nasce do nosso lado, e não do servidor de e-mail. */
  function enfileirarEmail(dados) {
    return chamar('/rest/v1/emails', {
      metodo: 'POST',
      cabecalhos: { prefer: 'return=representation' },
      corpo: [dados]
    }).then(function (linhas) { return (linhas && linhas[0]) || null; });
  }

  /* A marca de "já passou pelo assistente". Vai para o servidor, e não para a
     memória, porque a análise é cara e o app abre em vários aparelhos: marcar
     só aqui faria o segundo computador reanalisar a caixa inteira. */
  function marcarEmailAnalisado(id, analise, erro) {
    const corpo = erro
      ? { analise_erro: String(erro).slice(0, 500) }
      : { analisada_em: new Date().toISOString(), analise: analise || {}, analise_erro: '' };
    return chamar('/rest/v1/emails?id=eq.' + encodeURIComponent(id), {
      metodo: 'PATCH',
      cabecalhos: { prefer: 'return=minimal' },
      corpo: corpo
    });
  }

  /* Contar as tentativas é o que impede o laço. Assistente fora do ar deixaria
     o mesmo e-mail sendo tentado a cada abertura do app, para sempre. */
  function contarTentativaDeAnalise(id, quantas) {
    return chamar('/rest/v1/emails?id=eq.' + encodeURIComponent(id), {
      metodo: 'PATCH',
      cabecalhos: { prefer: 'return=minimal' },
      corpo: { analise_tentativas: quantas }
    });
  }

  function marcarLidosEmail(ids) {
    const lista = (ids || []).filter(Boolean);
    if (!lista.length) return Promise.resolve(null);
    const alvo = lista.map(function (i) { return '"' + String(i).replace(/"/g, '') + '"'; }).join(',');
    return chamar('/rest/v1/emails?id=in.(' + encodeURIComponent(alvo) + ')', {
      metodo: 'PATCH',
      cabecalhos: { prefer: 'return=minimal' },
      corpo: { lida: true }
    });
  }

  function caixasDeEmail() {
    return chamar('/rest/v1/caixas_email?select=*&order=criado_em.asc');
  }

  /* A senha de aplicativo faz UMA viagem: daqui para a Edge Function, por TLS.
     Ela não é guardada em lugar nenhum do navegador — nem em variável que
     sobreviva a esta chamada, nem em localStorage, nem no estado do app. O
     servidor a cifra e guarda; o que volta é só "deu certo" ou o motivo.

     Antes disto, a senha de cada pessoa tinha de ser digitada no painel do
     Supabase por quem o administra — ou seja, a Rosa teria de MANDAR a senha
     dela para alguém. Senha que viaja por mensagem já está queimada, por
     melhor que seja o cofre do outro lado. */
  function guardarSenhaDaCaixa(endereco, senha) {
    return chamarFuncao('email', { acao: 'guardar-senha', endereco: endereco, senha: senha });
  }

  function esquecerSenhaDaCaixa(endereco) {
    return chamarFuncao('email', { acao: 'esquecer-senha', endereco: endereco });
  }

  function salvarCaixaDeEmail(caixa) {
    return chamar('/rest/v1/caixas_email?on_conflict=dono_id,endereco', {
      metodo: 'POST',
      cabecalhos: { prefer: 'resolution=merge-duplicates,return=representation' },
      corpo: [caixa]
    }).then(function (linhas) { return (linhas && linhas[0]) || null; });
  }

  function mensagensWhatsapp(quantas) {
    return chamar('/rest/v1/mensagens_whatsapp?select=*&order=enviada_em.desc&limit=' +
      (quantas || 2000));
  }

  /* Marcar lida é do app, não da função: só quem abriu a conversa sabe que ela
     foi lida. `in.(...)` porque são várias de uma vez, e uma chamada por
     mensagem seria trinta chamadas ao abrir uma conversa. */
  function marcarLidasWhatsapp(ids) {
    const lista = (ids || []).filter(Boolean);
    if (!lista.length) return Promise.resolve(null);
    const alvo = lista.map(function (i) { return '"' + String(i).replace(/"/g, '') + '"'; }).join(',');
    return chamar('/rest/v1/mensagens_whatsapp?id=in.(' + encodeURIComponent(alvo) + ')', {
      metodo: 'PATCH',
      cabecalhos: { prefer: 'return=minimal' },
      corpo: { lida: true }
    });
  }

  /* O casamento da conversa com quem já está no CRM. Vale para o telefone
     inteiro, não para uma mensagem: quem descobriu de quem é a conversa
     descobriu de quem são todas as mensagens dela, inclusive as que ainda vão
     chegar — por isso a próxima leitura reaproveita o vínculo. */
  function vincularWhatsapp(telefoneCurto, contatoId, oportunidadeId, ids) {
    if(!Array.isArray(ids)||!ids.length)return Promise.resolve(null);
    const alvo=ids.map(i=>'"'+String(i).replace(/["\\]/g,'')+'"').join(',');
    return chamar('/rest/v1/mensagens_whatsapp?id=in.(' + encodeURIComponent(alvo)+')', {
      metodo: 'PATCH',
      cabecalhos: { prefer: 'return=minimal' },
      corpo: { contato_id: contatoId || null, oportunidade_id: oportunidadeId || null }
    });
  }

  /* Empresa e papel passam por funções que conferem quem está pedindo, e não
     por PATCH direto: escrever nessas duas colunas foi revogado no banco. Um
     PATCH em perfis deixava qualquer um se promover a administrador com a chave
     pública que vem no app. Ver nuvem/correcao-04-permissoes.sql. */
  function definirEmpresaDoPerfil(id, tenantId) {
    return chamar('/rest/v1/rpc/definir_empresa_do_perfil', {
      metodo: 'POST', corpo: { p_id: id, p_tenant: tenantId || null }
    });
  }

  /* Bloquear e desbloquear: atribuição do administrador, conferida no banco.
     Não existe excluir de propósito — desligar um vendedor não pode apagar a
     carteira que ele atendia. Ver nuvem/correcao-09-bloqueio.sql. */
  function definirBloqueioDoPerfil(id, ativo) {
    return chamar('/rest/v1/rpc/definir_bloqueio_do_perfil', {
      metodo: 'POST', corpo: { p_id: id, p_ativo: !!ativo }
    });
  }

  function definirBloqueioDaEmpresa(id, ativo) {
    return chamar('/rest/v1/rpc/definir_bloqueio_da_empresa', {
      metodo: 'POST', corpo: { p_id: id, p_ativo: !!ativo }
    });
  }

  function definirDadosDaEmpresa(id, nome, cnpj, dados) {
    return chamar('/rest/v1/rpc/definir_dados_da_empresa', {
      metodo: 'POST', corpo: Object.assign({ p_id: id, p_nome: nome, p_cnpj: cnpj || '' },dados?{p_dados:dadosCadastroComplementares(dados,["razao_social","segmento","responsavel","observacao","email","telefone","whatsapp","site","linkedin","cep","logradouro","numero","complemento","bairro","cidade","uf","pais"])}:{})
    });
  }

  /* A ponte do Linked Helper é da empresa, não do aparelho: é o que faz a
     configuração existir em qualquer computador em que alguém entre. Passa por
     função no banco porque quem pode mudar é quem administra ou quem gerencia
     aquela empresa — o vendedor enxerga, não configura. */
  function definirPonteDaEmpresa(id, url, chave) {
    return chamar('/rest/v1/rpc/definir_ponte_da_empresa', {
      metodo: 'POST', corpo: { p_id: id, p_url: url || '', p_chave: chave || '' }
    });
  }

  function definirDadosDoPerfil(id, nome, whatsapp) {
    return chamar('/rest/v1/rpc/definir_dados_do_perfil', {
      metodo: 'POST', corpo: { p_id: id, p_nome: nome, p_whatsapp: whatsapp || '' }
    });
  }

  /* Por que não entrei. Quem está bloqueado não lê a linha da empresa — as
     políticas já negaram —, então sem esta pergunta o app saberia que a pessoa
     não tem acesso e não saberia dizer o motivo. */
  function minhaSituacao() {
    return chamar('/rest/v1/rpc/minha_situacao', { metodo: 'POST', corpo: {} })
      .then(function (r) { return (Array.isArray(r) ? r[0] : r) || null; });
  }

  /* Pergunta ao servidor o que ELE acha de quem está chamando. É a única forma
     de separar, de dentro do app, as três causas de "o pipeline está vazio":
     a correção que dá ao gestor a visão da empresa nunca foi aplicada (a função
     não existe), o servidor não considera a pessoa gestora, ou os registros
     estão em outra empresa. Sem isto a resposta só sai abrindo o SQL Editor. */
  function comoOServidorMeVe() {
    const perguntar = function (nome) {
      return chamar('/rest/v1/rpc/' + nome, { metodo: 'POST', corpo: {} })
        .then(function (r) { return { existe: true, valor: Array.isArray(r) ? r[0] : r }; },
              function (e) {
                /* 404 é a função não existir — o sinal de que a correção não
                   rodou. Qualquer outro erro é outra coisa, e vai como está. */
                return { existe: e.status !== 404, erro: e.message, status: e.status || 0 };
              });
    };
    return Promise.all([perguntar('sou_gestor'), perguntar('meu_tenant'), perguntar('sou_admin')])
      .then(function (r) {
        return { souGestor: r[0], meuTenant: r[1], souAdmin: r[2] };
      });
  }

  /* O servidor devolve alguma linha desta tabela para quem está chamando?

     A primeira versão lia o total do cabeçalho content-range, que é o jeito
     certo de contar — e o navegador não enxerga esse cabeçalho a menos que o
     servidor o exponha por CORS. Dava "NaN" na tela, ou seja, a ferramenta de
     diagnóstico com um defeito de diagnóstico. Buscar as primeiras linhas
     responde a mesma pergunta sem depender de nada. */
  function primeirasLinhas(tabela, quantas) {
    return chamar('/rest/v1/' + tabela + '?select=id&limit=' + (quantas || 5))
      .then(function (linhas) {
        const n = Array.isArray(linhas) ? linhas.length : 0;
        return { tem: n > 0, quantas: n, limite: quantas || 5 };
      }, function (e) { return { erro: e.message, status: e.status || 0 }; });
  }

  /* Onde estão os registros, por empresa. Só o administrador consegue — o RLS
     devolve as linhas das outras empresas apenas para ele. Para quem é gestor,
     esta pergunta não tem resposta de dentro do app: é o SQL Editor. */
  function ondeEstaoOsRegistros() {
    const buscar = function (tabela) {
      return chamar('/rest/v1/' + tabela + '?select=tenant_id&limit=2000')
        .then(function (linhas) {
          const por = {};
          (linhas || []).forEach(function (l) {
            const k = l.tenant_id || '(sem empresa)';
            por[k] = (por[k] || 0) + 1;
          });
          return { tabela: tabela, por: por, total: (linhas || []).length };
        }, function (e) { return { tabela: tabela, erro: e.message }; });
    };
    return Promise.all([buscar('contas'), buscar('oportunidades')]);
  }

  function definirPapelDoPerfil(id, papel) {
    return chamar('/rest/v1/rpc/definir_papel_do_perfil', {
      metodo: 'POST', corpo: { p_id: id, p_papel: papel }
    });
  }

  /* Nome e WhatsApp continuam sendo do próprio dono. */
  function salvarMeuNome(dados) {
    const s = sessao();
    if (!s || !s.user) return Promise.reject(new Error('Entre na nuvem primeiro.'));
    return chamar('/rest/v1/perfis?id=eq.' + s.user.id, {
      metodo: 'PATCH', cabecalhos: { Prefer: 'return=representation' },
      corpo: { nome: dados.nome, whatsapp: dados.whatsapp }
    });
  }

  /* Existe alguma empresa no servidor? Decide se quem entra sem vínculo monta a
     casa ou espera ser ligado. A leitura é limitada pelas políticas, então um
     usuário comum de uma empresa existente vê a dele — o que já basta para a
     resposta ser "não é a primeira". */
  function existeEmpresa() {
    return chamar('/rest/v1/tenants?select=id&limit=1').then(
      function (linhas) { return !!(linhas && linhas.length); },
      function () { return true; }   /* na dúvida, não ofereça criar */
    );
  }

  function convitesDaNuvem() {
    return chamar('/rest/v1/convites?select=*&order=criado_em.desc');
  }

  /* O nome viaja junto porque o convite do GoTrue não passa pela tela de
     cadastro: ele cria a conta a partir do e-mail e nada mais. Sem isto a
     pessoa nasce sem nome, e só ela mesma poderia consertar — entrando, que é
     justamente o que ela ainda não conseguiu fazer. */
  function convidar(email, tenantId, papel, nome) {
    const s = sessao();
    return chamar('/rest/v1/convites', {
      metodo: 'POST',
      cabecalhos: { Prefer: 'resolution=merge-duplicates,return=representation' },
      corpo: {
        email: String(email || '').trim().toLowerCase(),
        nome: String(nome || '').trim(),
        tenant_id: tenantId,
        papel: papel || 'usuario',
        criado_por: (s && s.user) ? s.user.id : null
      }
    });
  }

  /* "Esqueci minha senha". Chega de volta pelo mesmo caminho do convite — o
     GoTrue devolve os tokens depois do # e o app pede a senha nova —, então
     quem já tem conta e nunca definiu senha se resolve por aqui, sem depender
     de outro convite.

     Não é autenticado, e responde igual para e-mail que existe e e-mail que
     não existe: dizer "esta conta não existe" transformaria a tela numa lista
     de quem usa o sistema. */
  function recuperarSenha(email, destino) {
    return chamar('/auth/v1/recover' + (destino ? '?redirect_to=' + encodeURIComponent(destino) : ''), {
      metodo: 'POST', autenticado: false,
      corpo: { email: String(email || '').trim().toLowerCase() }
    });
  }

  function removerConvite(email) {
    return chamar('/rest/v1/convites?email=eq.' + encodeURIComponent(String(email).toLowerCase()), { metodo: 'DELETE' });
  }

  /* Duas empresas com o mesmo nome escrito diferente são dois cofres, e
     ninguém percebe até a carteira sumir dentro de um deles. Foi o que
     aconteceu: "acP", "AcP", "Advanced Channel Partners" e "AcP - Advanced
     Channel Partners" viraram quatro empresas, e a carteira ficou numa.

     Comparar é do jeito que o olho compara: sem acento, sem maiúscula, sem
     pontuação e sem espaço repetido. "AcP" e "acP" são a mesma coisa para
     qualquer pessoa, e passam a ser para o app também. */
  function achatarNome(v) {
    return String(v || '').trim().toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function soDigitosCnpj(v) { return String(v || '').replace(/\D/g, ''); }

  /* A regra, separada da rede de propósito: assim ela é testável sem servidor,
     e a tela pode avisar enquanto a pessoa digita, antes de ela clicar. */
  function empresaParecida(lista, nome, cnpj) {
    const nomeNovo = achatarNome(nome);
    const cnpjNovo = soDigitosCnpj(cnpj);
    if (!nomeNovo && !cnpjNovo) return null;

    return (lista || []).filter(function (t) {
      if (nomeNovo && achatarNome(t.nome) === nomeNovo) return true;
      return !!cnpjNovo && soDigitosCnpj(t.cnpj) === cnpjNovo;
    })[0] || null;
  }

  function recusaDeDuplicada(igual, cnpj) {
    const mesmoCnpj = !!soDigitosCnpj(cnpj) &&
      soDigitosCnpj(igual.cnpj) === soDigitosCnpj(cnpj);
    return 'Já existe a empresa "' + igual.nome + '"' +
      (mesmoCnpj ? ' com este mesmo CNPJ' : '') + '.\n\n' +
      'Criar outra parecida separa a carteira em dois cofres, e descobrir isso ' +
      'depois é caro. Use a que já existe, ou mude o nome para algo que ' +
      'distinga as duas de verdade.';
  }

  function criarEmpresa(nome, cnpj, dados) {
    return empresasDaNuvem().then(function (jaExistem) {
      const igual = empresaParecida(jaExistem, nome, cnpj);
      if (igual) throw new Error(recusaDeDuplicada(igual, cnpj));

      return chamar('/rest/v1/tenants', {
        metodo: 'POST', cabecalhos: { Prefer: 'return=representation' },
        corpo: Object.assign({ nome: String(nome).trim(), cnpj: cnpj || '' },dadosCadastroComplementares(dados,["razao_social","segmento","responsavel","observacao","email","telefone","whatsapp","site","linkedin","cep","logradouro","numero","complemento","bairro","cidade","uf","pais"]))
      }).then(function (linhas) { return (linhas && linhas[0]) || null; });
    });
  }

  function souAdminNaNuvem() {
    const perfil = sessaoPerfil();
    return !!(perfil && perfil.papel === 'admin');
  }

  /* ---------- tradução entre o formato local e o do banco ---------- */
  const TABELAS = [
    { local: 'contas', remota: 'contas' },
    { local: 'contatos', remota: 'contatos' },
    { local: 'oportunidades', remota: 'oportunidades' },
    { local: 'tarefas', remota: 'tarefas' },
    { local: 'produtos', remota: 'produtos' },
    { local: 'segmentos', remota: 'segmentos' },
    { local: 'tiposTarefa', remota: 'tipos_tarefa' },
    { local: 'fontes', remota: 'fontes' },
    { local: 'sinais', remota: 'sinais' },
    /* Notas rápidas viajam como tudo o mais. A diferença está na política do
       banco, que só devolve as do próprio dono — o app não precisa saber. */
    { local: 'notas', remota: 'notas' }
  ];

  /* camelCase no app, snake_case no Postgres: a conversão é mecânica. */
  function paraColuna(nome) { return nome.replace(/[A-Z]/g, function (l) { return '_' + l.toLowerCase(); }); }
  function paraCampo(nome) { return nome.replace(/_([a-z])/g, function (_, l) { return l.toUpperCase(); }); }

  /* `criadaAgora` é o nome antigo da marca de trabalho que hoje se chama
     `_criadaAgora`. Renomear protegeu os registros novos e não os que já
     estavam guardados no navegador — e são justamente esses que travavam a
     sincronização. Fica aqui para sempre: o aparelho de alguém pode ficar
     meses sem abrir o app. */
  const IGNORAR_AO_ENVIAR = ['donoId', 'criadaAgora'];

  function paraBanco(registro, tenantId, donoId) {
    const saida = {};
    Object.keys(registro).forEach(function (campo) {
      if (IGNORAR_AO_ENVIAR.indexOf(campo) !== -1) return;
      /* Campo que começa com underscore é marca de trabalho do app, não dado:
         serve a um passo do código e morre ali. Se subir, o banco não tem a
         coluna e recusa a TABELA inteira — a carteira para de sincronizar por
         causa de uma variável temporária. É convenção, e está escrita aqui
         porque é aqui que ela é cobrada. */
      if (campo.charAt(0) === '_') return;
      const valor = registro[campo];
      if (valor === undefined) return;
      /* Histórico é append-only: um cliente antigo pode armazenar null, mas
         jamais envia NULL para a coluna NOT NULL. Em criação, [] representa
         histórico ainda vazio; na edição CAS, a proteção abaixo impede
         apagar eventos já confirmados no servidor. */
      /* Backups legados podem conter a grafia snake_case. Ambos os nomes
         devem obedecer à mesma regra; nunca transmitir NULL explícito para
         o histórico obrigatório. Atualizações existentes usam CAS append-only. */
      if (paraColuna(campo) === 'historico_nutricao' && valor === null) {
        /* Se o mesmo registro inclui os dois aliases, NULL legado jamais
           substitui um array valido ja encontrado durante a serializacao. */
        if (!Array.isArray(saida.historico_nutricao)) saida.historico_nutricao = [];
        return;
      }
      if (paraColuna(campo)==='orientacao'&&valor===null) return;
      saida[paraColuna(campo)] = valor === '' && /Em$|previsto$|vencimento$|^quando$/i.test(campo) ? null : valor;
    });
    saida.tenant_id = tenantId;
    if (donoId && ('donoId' in registro || 'dono_id' in saida)) saida.dono_id = donoId;
    saida.atualizado_em = new Date().toISOString();
    return saida;
  }

  /* O PostgREST recusa um lote em que os objetos não têm exatamente as mesmas
     colunas: "All object keys must match". E os registros de um app que mudou
     ao longo do tempo NÃO têm: a conta cadastrada em julho não conhece o campo
     que nasceu em setembro. Uma carteira antiga, restaurada de uma cópia,
     esbarra nisso e a sincronização inteira falha.

     Preencher o que falta com null resolveria o erro e criaria outro, pior: no
     merge o PostgREST só toca nas colunas que vieram, então mandar `cnpj: null`
     para um registro que não tinha o campo apagaria o CNPJ que está no
     servidor. Silenciosamente.

     Então não se preenche nada: separam-se os lotes por formato. Cada grupo vai
     com as colunas que ele realmente tem, e o que não veio fica como está lá. */
  function porFormato(linhas) {
    const grupos = {};
    linhas.forEach(function (l) {
      const assinatura = Object.keys(l).sort().join('|');
      (grupos[assinatura] = grupos[assinatura] || []).push(l);
    });
    return Object.keys(grupos).map(function (k) { return grupos[k]; });
  }

  function paraApp(linha) {
    const saida = {};
    Object.keys(linha).forEach(function (coluna) {
      if (coluna === 'atualizado_em') return;
      saida[paraCampo(coluna)] = linha[coluna] === null ? '' : linha[coluna];
    });
    return saida;
  }

  /* ---------- quando o banco está atrás do aplicativo ----------

     O app se atualiza sozinho, pelo navegador; o banco não. Quando um campo
     novo nasce no código, ele só existe do lado de lá depois que alguém roda o
     SQL — e o PostgREST recusa a tabela INTEIRA, não a coluna.

     Isso já aconteceu DUAS VEZES, com duas colunas minhas, e as duas vezes o
     efeito foi o mesmo: a carteira inteira parou de subir por causa de um
     campo que ninguém tinha pedido. Explicar bem o erro — que é o que esta
     função fazia — não é o conserto. O conserto é NÃO PARAR.

     `semAColuna` abaixo é isso: o lote recusado volta sem a coluna que o
     servidor não conhece, e sobe. Como o envio é `upsert` com merge, coluna
     que não vai no corpo é coluna que o servidor simplesmente não toca —
     então tirar a desconhecida não apaga nada e não arrisca nada. O que fica
     para trás é só o campo novo, naquele aparelho, até o SQL rodar.

     A frase abaixo continua existindo para o caso que sobra: coluna que falta
     numa tabela e o lote ainda assim não passa, ou outro erro qualquer.

     O erro cru é `Could not find the 'nutricao' column of 'oportunidades' in
     the schema cache`, e ele manda a pessoa procurar no lugar errado: parece
     defeito do app, e é banco desatualizado. Aqui ele vira a frase que diz o
     que fazer. */
  const SEM_A_TABELA = /Could not find the table '([^']+)' in the schema cache/;

  function explicarFalhas(falhas) {
    const colunas = [];
    const tabelas = [];
    falhas.forEach(function (f) {
      const c = /Could not find the '([^']+)' column of '([^']+)'/.exec(f.erro || '');
      if (c) { colunas.push(c[2] + '.' + c[1]); return; }
      const t = SEM_A_TABELA.exec(f.erro || '');
      if (t) tabelas.push(String(t[1]).replace(/^public\./, ''));
    });

    /* A instrução mudou, e a antiga estava ERRADA — mandava sempre rodar
       `correcao-16-tudo-em-dia.sql`, que apesar do nome não põe tudo em dia:
       ele cobre as correções 10 a 16, e tabelas que nasceram depois (`sinais`,
       `notas`) moram em arquivos próprios. Quem seguia a instrução via a
       carteira voltar a subir, achava que tinha acabado, e continuava sem a
       tabela que faltava — sem nada na tela dizendo isso.

       Agora a instrução aponta para `conferir.sql`, que não conserta nada: ele
       PERGUNTA. Lista toda tabela, coluna e função que o app usa, diz quais
       existem e, para cada uma que falta, qual arquivo rodar. Uma resposta
       certa em vez de um palpite que costumava acertar. */
    const comoResolver = 'Rode nuvem/conferir.sql no SQL Editor do Supabase: ' +
      'ele não muda nada, só lista o que falta e diz qual arquivo rodar para cada coisa. ' +
      'Depois sincronize de novo.';

    if (tabelas.length) {
      return 'O banco está atrás do aplicativo: ' +
        (tabelas.length === 1 ? 'falta a tabela ' : 'faltam as tabelas ') +
        tabelas.join(', ') + '.\n\n' +
        'Nada foi perdido — os registros continuam neste aparelho. ' + comoResolver;
    }
    if (colunas.length) {
      return 'O banco está atrás do aplicativo: ' +
        (colunas.length === 1 ? 'falta a coluna ' : 'faltam as colunas ') +
        colunas.join(', ') + '.\n\n' +
        'Nada foi perdido — os registros continuam neste aparelho. ' + comoResolver;
    }
    return falhas.map(function (f) { return f.tabela + ': ' + f.erro; }).join(' — ');
  }

  const SEM_A_COLUNA = /Could not find the '([^']+)' column of '([^']+)'/;

  /* Manda um lote. Se o servidor recusar por causa de uma coluna que ele não
     conhece, tira ESSA coluna e manda de novo — quantas vezes forem precisas,
     porque uma versão nova pode ter trazido duas.

     A lista `fora` sobe junto com o resultado para a tela poder dizer o que
     ficou de fora. Dizer importa: sem isso o app ficaria sincronizando feliz e
     escondendo que um campo não existe do lado de lá, que é a classe de
     silêncio que este arquivo inteiro existe para não cometer. */
  function enviarLote(remota, lote, fora) {
    const corpo = fora.length
      ? lote.map(function (l) {
          const c = {};
          Object.keys(l).forEach(function (k) { if (fora.indexOf(k) === -1) c[k] = l[k]; });
          return c;
        })
      : lote;

    return chamar('/rest/v1/' + remota, {
      metodo: 'POST',
      cabecalhos: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      corpo: corpo
    }).then(function () { return fora; }, function (e) {
      const m = SEM_A_COLUNA.exec((e && e.message) || '');
      /* Só repete quando aprendeu algo novo. Sem esta guarda, um servidor que
         devolvesse sempre o mesmo nome faria o envio girar para sempre. */
      if (m && fora.indexOf(m[1]) === -1) return enviarLote(remota, lote, fora.concat([m[1]]));
      throw e;
    });
  }

  /* ---------- sincronização ---------- */

  /* O perfil fica na sessão para não pedir ao servidor a cada envio. Quando
     ele não está lá, a saída não é desistir: é PERGUNTAR.

     Antes, a falta do perfil era um beco sem saída — a mensagem "Seu perfil
     não existe no banco" acusava o banco de um problema que estava aqui
     dentro, e só sair e entrar de novo consertava. Quem não soubesse disso
     trabalhava o dia inteiro sem nada subir.

     Isto conserta sozinho também quem já está preso nesse estado: a próxima
     tentativa relê o perfil e segue. */
  function perfilParaEnviar() {
    const p = sessaoPerfil();
    if (p) return Promise.resolve(p);
    if (!conectado()) return Promise.reject(new Error('Você não está conectado ao servidor.'));
    return meuPerfil().then(function (perfil) {
      if (!perfil) {
        throw new Error('O seu usuário não tem perfil no banco. ' +
          'Peça a quem administra para criá-lo — sem ele o servidor não sabe de quem é o que sobe.');
      }
      guardarPerfilNaSessao(perfil);
      return perfil;
    });
  }

  /* ---------- quando este aparelho concordou com o servidor ----------

     Duas datas, porque são dois fatos diferentes e misturá-los mente.

     `nuvem-ultima` é a SINCRONIZAÇÃO COMPLETA — subiu e desceu. Ela só
     acontece no botão "Sincronizar agora" e na entrada.

     `nuvem-ultimo-envio` é a SUBIDA, e é ela que acontece o tempo todo: desde
     a v217 cada alteração sobe sozinha, e nenhuma delas tocava na data. O
     efeito era uma tela dizendo "última sincronização: 17/09" para quem tinha
     acabado de subir a carteira inteira naquela manhã. Data velha numa tela
     que existe para dizer se está tudo certo é pior do que data nenhuma: ela
     não erra por acaso, erra para o lado de assustar. */
  /* ---------- só sobe o que mudou ----------

     Cada `salvar` do app dispara um envio, e o envio mandava a CARTEIRA
     INTEIRA: 277 empresas, 393 contatos, 282 oportunidades, 326 tarefas, mais
     eventos e evidências. A cada clique. Marcar uma tarefa como feita
     reescrevia mil e trezentas linhas no Postgres para mudar uma — e era isso
     que deixava o app lento no aparelho de quem tem carteira de verdade.
     Quanto mais o vendedor trabalha, mais lento fica: exatamente ao contrário
     do que deveria.

     A conta nova é simples: guarda-se uma marca por registro — o que foi
     mandado da última vez, resumido num número — e só sobe quem não bate.

     Por que marca e não data de alteração: data de alteração exigiria que
     TODA mutação do Store lembrasse de carimbar, e a que esquecesse nunca
     mais subiria. Erro silencioso, do pior tipo. A marca é calculada do
     registro inteiro na hora de enviar: se qualquer campo mudou, ela muda —
     não há como esquecer. */
  const CHAVE_DAS_MARCAS = 'iad-crm:nuvem-marcas';
  const DIA = 24 * 60 * 60 * 1000;

  /* FNV-1a de 32 bits. Não é segurança, é comparação: precisa ser rápido em
     mil linhas e caber em poucos bytes no localStorage. */
  function marcaDoTexto(t) {
    let h = 0x811c9dc5;
    for (let i = 0; i < t.length; i++) {
      h ^= t.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h.toString(36);
  }

  /* O dono entra na marca de propósito: o mesmo registro carimbado para outra
     empresa é outra linha no banco, e tem de subir de novo. */
  function marcaDoRegistro(r, dono, donoId) {
    try { return marcaDoTexto(JSON.stringify(r) + '|' + dono + '|' + donoId); }
    catch (e) { return ''; }                 /* sem marca, sobe sempre */
  }

  /* `semValidade` existe porque as marcas respondem a DUAS perguntas e só uma
     delas envelhece. "O que preciso mandar agora?" aceita a regra do dia — um
     envio completo por dia é barato e cobre o caso que eu não previ. "Existe
     trabalho não enviado?" não aceita: marca de ontem continua dizendo a
     verdade sobre o que o servidor tem, e fingir que não diria faria o app
     guardar uma fila de emergência todo dia, sem nada para guardar. */
  function lerMarcas(chaveDaConta, semValidade) {
    try {
      const bruto = JSON.parse(localStorage.getItem(CHAVE_DAS_MARCAS) || 'null');
      if (!bruto || bruto.conta !== chaveDaConta) return { conta: chaveDaConta, em: 0, tabelas: {} };
      /* Uma vez por dia sobe tudo de novo, dê no que der. É a rede contra o
         caso que eu não previ: marca certa para um registro que o servidor,
         por qualquer motivo, não tem. Custa um envio completo por dia e
         compra a garantia de que nada fica para trás para sempre. */
      if (!bruto.em) return { conta: chaveDaConta, em: 0, tabelas: {} };
      if (!semValidade && Date.now() - bruto.em > DIA) return { conta: chaveDaConta, em: 0, tabelas: {} };
      return { conta: chaveDaConta, em: bruto.em, tabelas: bruto.tabelas || {} };
    } catch (e) {
      return { conta: chaveDaConta, em: 0, tabelas: {} };
    }
  }

  /* Este aparelho já trocou alguma coisa com o servidor nesta conta?

     A pergunta existe por causa da tela de primeira vez. "Bem-vindo ao IAD
     CRM — crie sua primeira conta" é a resposta certa para quem não tem nada,
     e a resposta mais perigosa que existe para quem tem 277 empresas no
     servidor e ainda não as recebeu: os dois casos são, no aparelho, a mesma
     carteira vazia.

     A marca distingue os dois. Ela é gravada quando um `puxar` ou um
     `empurrar` termina bem, e por isso significa exatamente "esta conta já
     conversou com o servidor daqui". Sem marca, carteira vazia não quer
     dizer carteira vazia: quer dizer que nada chegou ainda.

     Sem validade de propósito — a marca de ontem continua respondendo a esta
     pergunta, que é sobre o passado e não sobre estar em dia. */
  function jaSincronizou() {
    try {
      const p = sessaoPerfil();
      if (!p) return false;
      const s = sessao();
      const donoId = (s && s.user && s.user.id) || '';
      return !!lerMarcas(String(p.tenant_id || '') + '|' + donoId, true).em;
    } catch (e) { return false; }
  }

  /* Existe alguma coisa que o servidor ainda não tem?

     Pergunta nova, e ela existe por causa de um defeito que eu mesmo criei: a
     fila de emergência — a cópia que o app grava no aparelho antes de cada
     tentativa — era gravada SEMPRE, inclusive quando não havia nada para
     enviar. No arranque seguinte o app encontrava essa cópia, concluía que
     tinha havido trabalho perdido e anunciava "recuperei o que tinha ficado
     para trás" com os números da carteira inteira. Toda entrada. Sem nunca
     ter ficado nada para trás.

     Agora dá para responder com precisão, porque as marcas dizem exatamente
     o que o servidor confirmou ter recebido. Na dúvida — sem perfil, sem
     marcas, erro de leitura — a resposta é SIM: guardar uma cópia à toa custa
     um aviso a mais; não guardar quando era preciso custa o trabalho. */
  function haMudancas() {
    try {
      const p = sessaoPerfil();
      if (!p) return true;
      const s = sessao();
      const donoId = (s && s.user && s.user.id) || '';
      const marcas = lerMarcas(String(p.tenant_id || '') + '|' + donoId, true);
      if (!marcas.em) return true;
      if (Store.exclusoesPendentes && Store.exclusoesPendentes().length) return true;

      const daEmpresa = filtroDaEmpresa(p, String(p.papel || '') === 'admin');
      const dono = carimboDoRegistro(p);
      const estado = Store.obter();

      for (let i = 0; i < TABELAS.length; i++) {
        const t = TABELAS[i];
        const antes = marcas.tabelas[t.local] || {};
        const minhas = (estado[t.local] || []).filter(daEmpresa);
        /* Registro que sumiu da marca sem passar pela exclusão também conta:
           o número de linhas tem de bater. */
        if (minhas.length !== Object.keys(antes).length) return true;
        for (let k = 0; k < minhas.length; k++) {
          const r = minhas[k];
          if (antes[r.id] !== marcaDoRegistro(r, dono(r), donoId)) return true;
        }
      }
      return false;
    } catch (e) {
      return true;
    }
  }

  function gravarMarcas(m) {
    try { localStorage.setItem(CHAVE_DAS_MARCAS, JSON.stringify(m)); }
    catch (e) { /* armazenamento cheio não pode derrubar o envio */ }
  }

  function esquecerMarcas() {
    try { localStorage.removeItem(CHAVE_DAS_MARCAS); } catch (e) { /* idem */ }
  }

  function marcarEnvio() {
    try { localStorage.setItem('iad-crm:nuvem-ultimo-envio', new Date().toISOString()); }
    catch (e) { /* aparelho com armazenamento cheio não pode derrubar o envio */ }
  }

  function ultimoEnvio() { return localStorage.getItem('iad-crm:nuvem-ultimo-envio') || ''; }

  /* `tudo` manda a carteira inteira, ignorando as marcas. É o que o botão
     "Sincronizar agora" faz: quando alguém clica nele, é porque desconfia —
     e a resposta a uma desconfiança não pode ser "mandei só o que eu ACHO que
     mudou". */
  function empurrar(opcoes) {
    const tudo = !!(opcoes && opcoes.tudo);
    return perfilParaEnviar().then(function (perfil) {
      return empurrarComPerfil(perfil, tudo);
    }).then(function (r) {
      marcarEnvio();
      return r;
    });
  }

  /* Quem é "outra empresa" e quem é só registro sem carimbo de servidor.

     A empresa do servidor tem id UUID, criado pelo Postgres. O carimbo que o
     próprio app inventa quando encontra registro órfão tem a forma `ten_xxx`,
     e nunca existiu em servidor nenhum — é do vendedor que cadastrou antes de
     haver empresa. Segurar esse é perdê-lo para sempre, porque nenhum login
     vai casar com ele. Então só fica retido o que está carimbado com um UUID
     diferente do meu: aquilo é carteira de outra empresa de verdade.

     Saíram de dentro do envio e viraram funções do módulo porque quem calcula
     as marcas depois de BAIXAR precisa usar exatamente as mesmas regras.
     Duplicá-las seria escrever dois comportamentos com um nome só — e o dia em
     que divergissem, o envio passaria a pular registros que nunca subiram. */
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function filtroDaEmpresa(perfil, souAdmin) {
    return function (r) {
      const dele = String(r.tenantId || '');
      /* Administrador sem empresa no perfil: só sobe o que tem carimbo de
         servidor. O resto não tem para onde ir — e mandar com `tenant_id`
         nulo esbarraria no NOT NULL e derrubaria a TABELA inteira, levando
         junto as linhas que estavam certas. */
      if (!perfil.tenant_id) return UUID.test(dele);
      if (!dele) return true;
      if (dele === String(perfil.tenant_id)) return true;
      if (souAdmin && UUID.test(dele)) return true;
      return !UUID.test(dele);
    };
  }

  /* Carimbo de servidor manda. Sem carimbo, ou com carimbo local `ten_xxx`, o
     dono é a empresa de quem está sincronizando — é o registro criado offline
     antes de haver empresa. */
  function carimboDoRegistro(perfil) {
    return function (r) {
      const dele = String(r.tenantId || '');
      return UUID.test(dele) ? dele : perfil.tenant_id;
    };
  }

  /* O que acabou de descer É o que o servidor tem. Calcular as marcas agora
     evita que o primeiro envio depois de cada login remande a carteira inteira
     de volta para quem acabou de mandá-la — que seria trocar a lentidão de
     todo clique pela lentidão de toda entrada. */
  function marcarOQueDesceu() {
    return perfilParaEnviar().then(function (perfil) {
      const donoId = (sessao().user || {}).id || '';
      const souAdmin = String(perfil.papel || '') === 'admin';
      const daEmpresa = filtroDaEmpresa(perfil, souAdmin);
      const dono = carimboDoRegistro(perfil);
      const estado = Store.obter();
      const tabelas = {};
      TABELAS.forEach(function (t) {
        const mapa = {};
        (estado[t.local] || []).filter(daEmpresa).forEach(function (r) {
          mapa[r.id] = marcaDoRegistro(r, dono(r), donoId);
        });
        tabelas[t.local] = mapa;
      });
      gravarMarcas({ conta: String(perfil.tenant_id || '') + '|' + donoId,
        em: Date.now(), tabelas: tabelas });
    }).catch(function () {
      /* Não deu para calcular: apagar é a saída segura — o próximo envio sobe
         tudo uma vez, que é lento e correto, em vez de rápido e errado. */
      esquecerMarcas();
    });
  }

  /* PERF-36I: atualizar apenas o prazo da marca já confirmada.
     O antigo marcarOQueDesceu recalculava o hash de TODA a carteira mesmo
     sem mudança no journal e nas coleções privadas. Sem renovar a data,
     a política de 24 horas dispararia upsert completo indevido.
     Nunca inventar marcas ausentes: nesse caso o caminho seguro é recalcular. */
  function renovarMarcasSemRehash() {
    const perfil = sessaoPerfil(), identidade = sessao();
    if (!perfil || !identidade || !identidade.user) {
      return Promise.reject(new Error('Sessão ausente durante atualização de marcas.'));
    }
    const chave = String(perfil.tenant_id || '') + '|' + identidade.user.id;
    const marcas = lerMarcas(chave, true);
    if (!marcas.em) return marcarOQueDesceu();
    gravarMarcas({ conta: chave, em: Date.now(), tabelas: marcas.tabelas });
    return Promise.resolve();
  }

  function empurrarComPerfil(perfil, tudo) {

    /* Sem empresa no perfil, o envio parava aqui — para todo mundo. Certo para
       o vendedor: o RLS do banco confere `tenant_id = meu_tenant()`, e com
       `meu_tenant()` nulo nenhuma linha dele passaria; recusar aqui, com o
       motivo na tela, é melhor do que deixar o servidor recusar em silêncio.

       Errado para o ADMINISTRADOR, e custou caro: `sou_admin()` deixa ele
       gravar em qualquer empresa, e `donoDoRegistro` abaixo carimba cada linha
       com a empresa DELA — não com a do perfil. Ou seja, o envio funcionaria
       perfeitamente. O que acontecia era o administrador ver a carteira
       inteira na tela (porque `sou_admin()` deixa LER tudo) e não conseguir
       gravar nada, com uma faixa laranja que dizia “falta empresa” enquanto o
       que faltava era só esta linha.

       Ele passa. O que não passa é o registro sem carimbo de servidor: sem
       UUID próprio e sem empresa no perfil, não há de quem ele seja, e inventar
       aqui é exatamente o erro que `donoDoRegistro` existe para não cometer.
       Esse fica retido, e a tela diz quantos. */
    const souAdmin = String(perfil.papel || '') === 'admin';
    if (!perfil.tenant_id && !souAdmin) {
      return Promise.reject(new Error('Seu usuário ainda não tem empresa na nuvem.'));
    }

    const estado = Store.obter();
    const donoId = (sessao().user || {}).id;

    /* Só sobe o que é desta empresa.

       paraBanco carimba tenant_id em tudo o que passa por ele. Enquanto a
       cópia local for de uma empresa só, isso é inofensivo. Mas este app é
       multiempresa e o mesmo navegador atende várias: quem trabalhou na AcP,
       entrou como Bio Water Care e clicou em Sincronizar mandava a carteira da
       AcP para dentro da Bio Water Care, recarimbada. A demonstração vai pelo
       mesmo caminho.

       Registro sem empresa sobe: é o do vendedor que cadastrou offline antes
       de o carimbo existir, e o dono dele é quem está logado agora. */
    /* Quem é "outra empresa" e quem é só registro sem carimbo de servidor:

       a empresa do servidor tem id UUID, criado pelo Postgres. O carimbo que o
       próprio app inventa quando encontra registro órfão tem a forma
       `ten_xxx`, e nunca existiu em servidor nenhum — é do vendedor que
       cadastrou antes de haver empresa. Segurar esse é perdê-lo para sempre,
       porque nenhum login vai casar com ele.

       Então só fica retido o que está carimbado com um UUID diferente do meu:
       aquilo é carteira de outra empresa de verdade. */

    /* O administrador é a exceção, e a falta dela custou caro uma vez.

       Ele enxerga todas as empresas e é quem socorre quando alguma carteira
       fica no lugar errado — mas o envio olhava só a empresa do PERFIL dele.
       Resultado: o administrador via os registros na tela, o app dizia "186
       são de outra empresa e não foram enviados", e a única saída que sobrava
       era escrever SQL à mão. Quem administra tem de conseguir resgatar pelo
       aplicativo; é para isso que ele é administrador.

       Aqui não se perde isolamento: o carimbo de cada registro vai junto e o
       RLS do banco decide de novo do lado de lá. O que muda é só quem tem
       permissão de empurrar carimbo de outra empresa — e é o administrador,
       que já pode ler e escrever em todas. */
    const daEmpresa = filtroDaEmpresa(perfil, souAdmin);
    const donoDoRegistro = carimboDoRegistro(perfil);

    /* Uma tabela que falha não pode esconder as outras. Com Promise.all, o
       primeiro erro aborta tudo e o problema seguinte só aparece depois de
       consertar este — descobrir de um em um custa uma rodada por defeito.
       Aqui todas as tabelas são tentadas e os erros voltam juntos. */
    /* De quem é cada registro na hora de subir.

       Antes ia tudo carimbado com a empresa do perfil, e enquanto só subia a
       carteira da própria empresa isso dava no mesmo. Com o administrador
       podendo empurrar as outras, deixar assim seria o desastre silencioso:
       ele sincroniza para socorrer a AcP e derruba a carteira dela dentro da
       empresa DELE, recarimbada, sem erro nenhum na tela.

       Carimbo de servidor manda. Sem carimbo, ou com carimbo local `ten_xxx`,
       o dono é a empresa de quem está sincronizando — é o registro criado
       offline antes de haver empresa. */

    /* Apagar vai na frente. O envio é `upsert`, então uma linha excluída aqui
       e ainda presente lá voltaria na descida seguinte como se nada tivesse
       acontecido — e com o servidor mandando isso é a diferença entre excluir
       e não excluir. */
    const paraApagar = Store.exclusoesPendentes();
    const exclusoes = paraApagar.length
      ? Promise.all(paraApagar.map(function (x) {
          const eliminar = x.tabela !== 'oportunidades'
            ? chamar('/rest/v1/' + x.tabela + '?id=eq.' + encodeURIComponent(x.id), {
                metodo: 'DELETE', cabecalhos: { Prefer: 'return=minimal' }
              })
            : (function() {
                const base = Store.snapshotBaseRemoto && Store.snapshotBaseRemoto(x.tenantId || perfil.tenant_id, x.id);
                const tenant = x.tenantId || (base && base.tenantId);
                const rev = Number.isSafeInteger(x.revisao) ? x.revisao : (base && base.revisao);
                if (!tenant || !Number.isSafeInteger(rev))
                  return Promise.reject(new Error('Exclusão protegida: revisão-base ausente; operação local preservada.'));
                const assinatura=['delete',tenant,x.id,rev].join('|');
                let h=2166136261;
                for(let k=0;k<assinatura.length;k++){h^=assinatura.charCodeAt(k);h=Math.imul(h,16777619)>>>0;}
                const operationId='del-'+h.toString(16)+'-'+String(x.id).slice(0,70);
                return chamar('/rest/v1/rpc/iad_oportunidade_excluir_cas_idempotente', {
                  metodo: 'POST',
                  corpo:{p_id:x.id,p_tenant_id:tenant,p_revisao:rev,p_operation_id:operationId}
                }).then(function(linhas) {
                  if (!Array.isArray(linhas) || !linhas[0] || linhas[0].estado !== 'ok')
                    throw new Error('Exclusão em conflito; operação local preservada.');
                });
              })();
          return eliminar.then(function () { return { ok: x }; },
            function(e) { return {erro:e.message,tabela:x.tabela}; });
        }))
      : Promise.resolve([]);

    const chaveDaConta = String(perfil.tenant_id || '') + '|' + donoId;
    const marcas = tudo ? { conta: chaveDaConta, em: 0, tabelas: {} } : lerMarcas(chaveDaConta);
    const marcasNovas = {};

    let retidos = 0;
    const envios = TABELAS.map(function (t) {
      const todas = estado[t.local] || [];
      const minhas = todas.filter(daEmpresa);
      retidos += (todas.length - minhas.length);

      /* A marca de agora para CADA registro meu, e a lista do que mudou. O
         mapa novo é montado inteiro aqui — inclusive para quem não mudou —,
         e é ele que vale depois do envio: assim o registro excluído sai do
         mapa sozinho, sem ninguém precisar varrer. */
      const antes = marcas.tabelas[t.local] || {};
      const agora = {};
      const mudaram = [];
      minhas.forEach(function (r) {
        const dono = donoDoRegistro(r);
        const marca = marcaDoRegistro(r, dono, donoId);
        agora[r.id] = marca;
        if (!marca || antes[r.id] !== marca) mudaram.push(paraBanco(r, dono, donoId));
      });
      marcasNovas[t.local] = agora;

      if (!mudaram.length) return Promise.resolve({ tabela: t.remota, enviados: 0, local: t.local, guardar: true });

      /* PERF-03D: jamais executar upsert em oportunidade existente.
         CAS inicial cobre título, valor e etapa; demais alterações existentes
         falham fechadas, sem sobrescrever o servidor, até ampliação do SQL. */
      /* PERF-13F: CAS precisa do mesmo registro original, mas buscar com
         filter() para CADA oportunidade modificada era O(n*m).
         Primeiro ID prevalece, exatamente como no filtro anterior. */
      const registrosPorId = t.remota === 'oportunidades' ? new Map() : null;
      if (registrosPorId) minhas.forEach(function (r) {
        const id = String(r.id);
        if (!registrosPorId.has(id)) registrosPorId.set(id, r);
      });
      const trabalho = t.remota !== 'oportunidades'
        ? Promise.all(porFormato(mudaram).map(function(lote) {
            return enviarLote(t.remota,lote,[]);
          }))
        : Promise.all(mudaram.map(function(linha) {
            const registro = registrosPorId.get(String(linha.id));
            const base=Store.snapshotBaseRemoto && Store.snapshotBaseRemoto(linha.tenant_id,linha.id);
            if (!base) {
              /* P0 PERF/CAS: falta de snapshot nao prova que o registro seja
                 novo. Uma oportunidade carimbada com revisao positiva nao
                 pode ser recriada (nem ter a revisao omitida num POST).
                 Preservar a alteracao local ate restaurar a base ou resolver
                 a divergencia; nunca inventar revisao-base. */
              const revisaoLocal=registro&&registro.revisao;
              const revisaoConhecida=Number.isSafeInteger(revisaoLocal)&&revisaoLocal>0;
              const nova=Object.assign({},linha);
              delete nova.revisao;
              const confirmarCriacao=function(remota) {
                if (!remota || !global.IADCAS.sameRecord(nova,remota))
                  throw Error('Oportunidade existente com dados divergentes; edição local preservada, sem sobrescrita.');
                const servidor=paraApp(remota);
                if (Store.memorizarRevisoesRemotas)
                  Store.memorizarRevisoesRemotas([servidor]);
                if(registro) {
                  Object.keys(servidor).forEach(function(k) {
                    if(!Object.prototype.hasOwnProperty.call(registro,k)) registro[k]=servidor[k];
                  });
                  if(Number.isSafeInteger(remota.revisao))registro.revisao=remota.revisao;
                }
                return [];
              };
              /* Uma criação pode ter sido confirmada pelo Postgres mas sua
                 resposta de rede se perdeu. Na retentativa, ler a linha
                 integral e aceitar ACK só se todos os campos forem iguais. */
              return chamar('/rest/v1/oportunidades?select=*&id=eq.' +
                encodeURIComponent(linha.id) + '&limit=1').then(function(encontradas) {
                if (!Array.isArray(encontradas)) throw Error('Verificação de ID sem resposta válida.');
                if (encontradas.length) {
                  if(!global.IADCAS.sameRecord(nova,encontradas[0]))
                    throw Error('Base CAS da oportunidade existente indisponível. '+
                      'O servidor possui dados divergentes; edição local preservada, '+
                      'sem criação duplicada nem sobrescrita. Utilize a resolução assistida.');
                  return confirmarCriacao(encontradas[0]);
                }
                if(revisaoConhecida)
                  throw Error('Oportunidade local possui revisão anterior sem base CAS e '+
                    'não foi encontrada no servidor. Criação bloqueada para impedir perda '+
                    'ou duplicação; preserve a cópia e verifique a carteira.');
                return chamar('/rest/v1/oportunidades',{
                  metodo:'POST',cabecalhos:{Prefer:'return=representation'},corpo:nova
                }).then(function(resultados) {
                  if(!Array.isArray(resultados)||resultados.length!==1)
                    throw Error('Criação sem ACK completo; estado local preservado.');
                  return confirmarCriacao(resultados[0]);
                });
              });
            }
            /* No-op não deve confirmar mudanças em campos desconhecidos. */
            if (base.tenantId !== linha.tenant_id)
              return Promise.reject(new Error('Base CAS pertence a outra empresa.'));
            if (!Number.isSafeInteger(base.revisao))
              return Promise.reject(new Error('Revisão-base desconhecida: envio protegido bloqueado.'));
            const ignorados=new Set(['revisao','atualizadoEm','donoId','_criadaAgora']);
            const keys=new Set(Object.keys(base).concat(Object.keys(registro||{})));
            const mudancas={};
            for(const k of keys){
              if(ignorados.has(k)||k.charAt(0)==='_') continue;
              /* Cliente legado: null/ausência não é um pedido de apagar o
                 histórico de nutrição. Mantém o histórico remoto e só envia
                 arrays explícitos. Não altera as demais diferenças CAS. */
              if(k==='historicoNutricao' || k==='historico_nutricao') {
                const anterior=Array.isArray(base.historicoNutricao) ? base.historicoNutricao :
                  Array.isArray(base.historico_nutricao) ? base.historico_nutricao : [];
                const recebido=registro && registro[k];
                /* Em dados mistos, o campo canonico vence a copia legada.
                   O alias legado isolado deve ter o mesmo guard append-only. */
                if(k==='historico_nutricao' && Array.isArray(registro && registro.historicoNutricao)) continue;
                /* Histórico confirmado nunca encolhe nem tem eventos antigos
                   substituídos por cache desatualizado. Só aceita acréscimos
                   com o prefixo remoto intacto. */
                if(!Array.isArray(recebido) ||
                   recebido.length<anterior.length ||
                   anterior.some(function(evento,i) {
                     return JSON.stringify(evento)!==JSON.stringify(recebido[i]);
                   }) ||
                   JSON.stringify(anterior)===JSON.stringify(recebido)) continue;
              }
              if(paraColuna(k)==='orientacao'&&(!registro||registro[k]==null))continue;
              /* Ausência de campo de uma versão anterior não significa apagar.
                 NULL explícito nos demais campos continua sendo uma edição. */
              if(!registro||registro[k]===undefined)continue;
              if(JSON.stringify(base[k])!==JSON.stringify(registro && registro[k])){
                const coluna=paraColuna(k);
                if(['id','tenant_id','dono_id','revisao','criado_em','atualizado_em'].indexOf(coluna)>=0)
                  return Promise.reject(new Error('Campo protegido na atualização CAS: '+k));
                mudancas[coluna]=registro[k]===undefined?null:registro[k];
              }
            }
            if(Object.prototype.hasOwnProperty.call(mudancas,'pipeline_id')||Object.prototype.hasOwnProperty.call(mudancas,'etapa_id')){
              if(!registro?.pipelineId||!registro?.etapaId)return Promise.reject(Error('Movimentação de pipeline incompleta.'));
              mudancas.pipeline_id=registro.pipelineId;mudancas.etapa_id=registro.etapaId;
            }
            if(!Object.keys(mudancas).length) return Promise.resolve([]);
            /* O pedido entra no journal persistente ANTES do transporte. Em
               falha de rede, a fila permanece; conflito não vira upsert. */
            const assinatura=[linha.tenant_id,linha.id,base.revisao,JSON.stringify(mudancas)].join('|');
            let hash=2166136261;
            for(let i=0;i<assinatura.length;i++) {
              hash^=assinatura.charCodeAt(i);
              hash=Math.imul(hash,16777619)>>>0;
            }
            return enfileirarEdicaoCAS({
              tenantId:linha.tenant_id,recordId:linha.id,expectedRevision:base.revisao,
              operationId:'cas-'+hash.toString(16)+'-'+String(linha.id),
              patch:mudancas
            }).then(function(resultado){
              if(!resultado || resultado.busy || !Array.isArray(resultado.acks))
                throw new Error('CAS não confirmado; operação protegida na fila local.');
              /* Se outro registro está em conflito, só interessa o ACK
                 verificável DESTA operação. Não rejeitar um sucesso real
                 porque o lote contém conflito independente. */
              const ack=resultado.acks.filter(function(x){
                return x.operationId==='cas-'+hash.toString(16)+'-'+String(linha.id);
              })[0];
              if(!ack)
                throw new Error('CAS desta oportunidade não confirmado; edição local preservada.');
              const novaRevisao=ack && Number(ack.revisaoAtual);
              if(!Number.isSafeInteger(novaRevisao))
                throw new Error('Confirmação CAS incompleta; sincronização requer revisão.');
              if(registro) {
                registro.revisao=novaRevisao;
                if(Store.memorizarRevisoesRemotas) Store.memorizarRevisoesRemotas([registro]);
              }
              return [];
            });
          }));
      return trabalho.then(
        function (foras) {
          const atrasadas = [];
          foras.forEach(function (lista) {
            lista.forEach(function (coluna) {
              const nome = t.remota + '.' + coluna;
              if (atrasadas.indexOf(nome) === -1) atrasadas.push(nome);
            });
          });
          return { tabela: t.remota, enviados: mudaram.length, atrasadas: atrasadas,
            local: t.local, guardar: true };
        },
        /* Tabela que falhou NÃO guarda marca nova: o que não subiu continua
           sujo e tenta de novo no próximo envio. É a diferença entre
           "mandamos" e "o servidor aceitou". */
        function (e) { return { tabela: t.remota, enviados: 0, erro: e.message, local: t.local }; }
      );
    });

    return exclusoes.then(function (saidas) {
      /* Só esquece o que o servidor confirmou ter apagado: o que falhou fica
         na fila e tenta de novo no próximo envio. */
      Store.esquecerExclusoes(saidas.filter(function (r) { return r.ok; }).map(function (r) { return r.ok; }));
      const erroAoApagar = saidas.filter(function (r) { return r.erro; });

      return Promise.all(envios).then(function (resultados) {
        /* Guarda o que o servidor confirmou, tabela por tabela. Mesmo quando
           outra tabela falhou: o que passou, passou, e remandar amanhã o que
           já está lá é justamente o desperdício que isto veio tirar. */
        const guardadas = {};
        resultados.forEach(function (r) {
          if (r.guardar && r.local) guardadas[r.local] = marcasNovas[r.local];
        });
        if (Object.keys(guardadas).length) {
          const juntas = Object.assign({}, marcas.tabelas, guardadas);
          gravarMarcas({ conta: chaveDaConta, em: tudo ? Date.now() : (marcas.em || Date.now()),
            tabelas: juntas });
        }

        const falhas = resultados.filter(function (r) { return r.erro; })
          .concat(erroAoApagar.map(function (r) { return { tabela: r.tabela + ' (apagar)', erro: r.erro }; }));
        if (falhas.length) {
          throw new Error(explicarFalhas(falhas));
        }
        /* As colunas que o banco ainda não tem. O envio passou sem elas — e
           é por isso que elas precisam voltar daqui: um envio que dá certo
           escondendo um campo é pior do que um que falha dizendo por quê. */
        const atrasadas = [];
        resultados.forEach(function (r) {
          (r.atrasadas || []).forEach(function (nome) {
            if (atrasadas.indexOf(nome) === -1) atrasadas.push(nome);
          });
        });
        return {
          enviados: resultados.reduce(function (s, r) { return s + r.enviados; }, 0),
          retidos: retidos,
          atrasadas: atrasadas
        };
      });
    });
  }

  /* Tabelas de movimento — o trabalho do vendedor. As de configuração
     (segmentos, tipos de tarefa, produtos) são listas que o servidor pode
     legitimamente devolver sozinhas. */
  const MOVIMENTO = ['contas', 'contatos', 'oportunidades', 'tarefas'];

  function quantoDeMovimento(fonte) {
    return MOVIMENTO.reduce(function (soma, nome) {
      return soma + ((fonte[nome] || []).length);
    }, 0);
  }

  /* Baixar substitui a cópia local pela do servidor. Enquanto o servidor
     devolve a carteira, é o que se espera de uma sincronização.

     Só que ele também devolve vazio — usuário sem carimbo de empresa, papel
     que o RLS não reconhece, empresa recém-criada. Aí "substituir pelo que
     veio" apaga o trabalho de quem estava trabalhando offline. Foi o que
     aconteceu: a faixa avisava que o servidor não tinha devolvido nada e
     oferecia um botão "Baixar de novo" que, a cada clique, gravava esse nada
     por cima da carteira.

     Agora vazio não passa por cima de cheio. A cópia local fica, o erro sobe
     com nome, e quem quiser mesmo substituir precisa dizer isso — é o que o
     `forcar` significa. */
  /* PERF-03A P0: o Supabase pode limitar respostas a 1.000 registros ou
     menos. Nunca interpretar uma página curta como "fim": o limite da API
     pode ser menor que nosso lote. Paginação por PK evita saltos de offset
     se novas linhas surgirem durante o download. A página VAZIA encerra. */
  const TAMANHO_PAGINA = 500;
  const MAX_PAGINAS = 2000;
  function baixarTabelaCompleta(t) {
    const linhas = [];
    const ids = new Set();
    function proxima(cursor, pagina) {
      if (pagina >= MAX_PAGINAS) {
        return Promise.reject(new Error('Limite de paginação atingido em ' + t.remota));
      }
      const filtro = cursor === null ? '' : '&id=gt.' + encodeURIComponent(cursor);
      return chamar('/rest/v1/' + t.remota + '?select=*&order=id.asc&limit=' +
        TAMANHO_PAGINA + filtro).then(function (lote) {
        if (!Array.isArray(lote)) throw new Error('Resposta inválida em ' + t.remota);
        if (!lote.length) return linhas;
        if (lote.length > TAMANHO_PAGINA) throw new Error('Página excedeu o limite em ' + t.remota);
        lote.forEach(function (r) {
          if (!r || r.id == null || ids.has(String(r.id))) {
            throw new Error('Paginação repetida/inválida em ' + t.remota);
          }
          ids.add(String(r.id));
          linhas.push(paraApp(r));
        });
        const ultimo = String(lote[lote.length - 1].id);
        if (cursor === ultimo) throw new Error('Cursor não avançou em ' + t.remota);
        return proxima(ultimo, pagina + 1);
      });
    }
    /* PERF-40: ler cada tabela completa é um custo central da abertura.
       Instrumentação opt-in usa SOMENTE nomes internos fixos de tabelas.
       Nunca registra SQL, URLs, IDs, tenants, tokens ou conteúdo comercial.
       A paginação e o resultado permanecem exatamente como antes. */
    const perf = global.IADPerformance;
    return perf && typeof perf.medirPromessa === 'function'
      ? perf.medirPromessa('perf40.sync.table.' + t.remota, function () {
          return proxima(null, 0);
        })
      : proxima(null, 0);
  }

  /* PERF-03B: após a primeira leitura completa desta sessão, o journal
     transacional permite baixar APENAS as entidades que mudaram. Sem a
     migração SQL, admin multiempresa, erro ou pendência local: usa a rotina
     v270. Nenhum cursor persistido sem uma carteira carregada na memória. */
  let cursorDelta = null;
  const TABELAS_DELTA = {
    contas:'contas', contatos:'contatos', oportunidades:'oportunidades',
    tarefas:'tarefas', produtos:'produtos', segmentos:'segmentos',
    tipos_tarefa:'tiposTarefa', fontes:'fontes'
  };
  const DELTA_PAGINA = 300;
  const DELTA_MAX = 30000;
  function contextoDelta() {
    const p = sessaoPerfil(), s = sessao();
    if (!p || !s || !s.user || !s.user.id ||
        (!p.tenant_id && p.papel !== 'admin') ||
        ['gestor','usuario','admin'].indexOf(p.papel) < 0) return null;
    const usuario = String(s.user.id);
    /* Admin: o recorte ativo pertence ao cursor; nunca reaproveitar o
       checkpoint de "todas" numa empresa selecionada. */
    const filtros = Store.contexto ? ((Store.contexto() || {}).filtros || {}) : {};
    const selecionada = p.papel === 'admin' && filtros.tenant &&
      filtros.tenant !== 'todas' ? String(filtros.tenant) : '';
    const tipo = p.papel === 'admin' ? 'admin' : p.papel;
    return { tipo:tipo, multitenant:tipo === 'admin',
      tenant:String(p.tenant_id), usuario:usuario, selecionada:selecionada,
      chave:String(p.tenant_id) + '|' + usuario + '|' + tipo + '|' + selecionada };
  }
  function faltaJournal(e) {
    return !!(e && (e.status === 404 || /PGRST205|42P01/i.test(e.message || '')));
  }
  function versaoDelta(ctx) {
    const privado = ctx.tipo === 'usuario';
    const tabela = privado ? 'iad_sync_usuario_versoes' : 'iad_sync_versoes';
    const filtroUsuario = privado ? '&usuario_id=eq.' + encodeURIComponent(ctx.usuario) : '';
    return chamar('/rest/v1/' + tabela + '?select=versao&tenant_id=eq.' +
      encodeURIComponent(ctx.tenant) + filtroUsuario + '&limit=1').then(function (rows) {
        if (!Array.isArray(rows)) throw new Error('Versão de sincronização inválida');
        if (rows.length && !Number.isSafeInteger(Number(rows[0].versao)))
          throw new Error('Revisão incremental inválida');
        return rows.length ? Number(rows[0].versao) : 0;
      }, function (e) {
        if (faltaJournal(e)) return null; /* Migração opcional: fallback completo. */
        throw e; /* Nunca esconder erro 401/403 sob fallback. */
      });
  }

  /* Admin: watermark individual por empresa. Ordenação por tenant_id com
     paginação: uma conta com 500 empresas não pode perder a 301ª silenciosamente.
     Recorte explícito controla somente a LEITURA incremental daquela empresa. */
  function versoesAdmin(ctx) {
    const mapa = Object.create(null);
    function pagina(cursor,n) {
      if (n > MAX_PAGINAS) return Promise.reject(new Error('Limite de empresas no journal'));
      const restricao = ctx.selecionada
        ? '&tenant_id=eq.' + encodeURIComponent(ctx.selecionada)
        : (cursor ? '&tenant_id=gt.' + encodeURIComponent(cursor) : '');
      return chamar('/rest/v1/iad_sync_versoes?select=tenant_id,versao' +
        '&order=tenant_id.asc&limit=300' + restricao).then(function (linhas) {
          if (!Array.isArray(linhas)) throw new Error('Resposta inválida de empresas');
          if (linhas.length > 300) throw new Error('Página de versões excessiva');
          linhas.forEach(function (r) {
            if (!r.tenant_id || !Number.isSafeInteger(Number(r.versao))) throw new Error('Versão/tenant inválidos');
            if (ctx.selecionada && r.tenant_id !== ctx.selecionada)
              throw new Error('Evento fora do recorte de empresa');
            mapa[String(r.tenant_id)] = Number(r.versao);
          });
          if (ctx.selecionada || linhas.length < 300) return mapa;
          const ultimo = String(linhas[linhas.length-1].tenant_id);
          if (ultimo === cursor) throw new Error('Paginação de tenant não avançou');
          return pagina(ultimo,n+1);
        });
    }
    return pagina(null,0).catch(function (e) {
      if (faltaJournal(e)) return null;
      throw e;
    });
  }
  function eventosDelta(ctx, depois) {
    const eventos = [];
    function pagina(cursor) {
      if (eventos.length >= DELTA_MAX) throw new Error('Janela delta excessiva; reconciliar carteira');
      const privado = ctx.tipo === 'usuario';
      const remota = privado ? 'iad_sync_usuario_eventos' : 'iad_sync_eventos';
      const cols = privado ? 'tenant_id,usuario_id,versao,tabela,registro_id,operacao'
        : 'tenant_id,versao,tabela,registro_id,operacao';
      const dono = privado ? '&usuario_id=eq.' + encodeURIComponent(ctx.usuario) : '';
      return chamar('/rest/v1/' + remota + '?select=' + cols +
        '&tenant_id=eq.' + encodeURIComponent(ctx.tenant) + dono +
        '&versao=gt.' + cursor + '&order=versao.asc&limit=' + DELTA_PAGINA).then(function (lote) {
        if (!Array.isArray(lote)) throw new Error('Resposta delta inválida');
        if (!lote.length) return eventos;
        lote.forEach(function (e) {
          if (!Object.prototype.hasOwnProperty.call(TABELAS_DELTA,e.tabela) ||
            String(e.tenant_id) !== ctx.tenant ||
            (ctx.tipo === 'usuario' && String(e.usuario_id) !== ctx.usuario) ||
            !Number.isSafeInteger(Number(e.versao)) ||
            Number(e.versao) <= cursor || !e.registro_id ||
            ['I','U','D'].indexOf(e.operacao) < 0) {
            throw new Error('Evento delta inválido ou fora do escopo');
          }
          cursor = Number(e.versao);
          eventos.push(e);
        });
        return pagina(cursor); /* até a página VAZIA, mesmo com limite customizado no servidor */
      });
    }
    return pagina(depois);
  }
  function registrosAlterados(tabela, ids) {
    if (!ids.length) return Promise.resolve([]);
    /* IDs não compatíveis com filtros id=in.(...) caem em reconciliação,
       nunca são silenciosamente ignorados. */
    if (ids.some(function (id) { return !/^[a-zA-Z0-9_.:-]{1,200}$/.test(id); }))
      return Promise.reject(new Error('ID de evento incompatível com consulta delta'));
    const grupos = [];
    for (let i = 0; i < ids.length; i += 60) {
      const partes = ids.slice(i,i+60).map(function (id) { return '%22' + encodeURIComponent(id) + '%22'; });
      const rota = '/rest/v1/' + tabela + '?select=*&id=in.(' + partes.join(',') + ')';
      grupos.push(chamar(rota).then(function (linhas) {
        if (!Array.isArray(linhas)) throw new Error('Resposta de entidade inválida: ' + tabela);
        return linhas.map(paraApp);
      }));
    }
    return Promise.all(grupos).then(function (listas) { return [].concat.apply([],listas); });
  }
  function aplicarDelta(ctx, eventos, versaoInicial) {
    const revAntes = Store.revisao ? Store.revisao() : null;
    const tocados = Object.create(null);
    const origemPorId = Object.create(null);
    eventos.forEach(function (e) {
      const idChave = e.tabela + '|' + e.registro_id;
      if (origemPorId[idChave] && origemPorId[idChave] !== String(e.tenant_id))
        throw new Error('ID de evento repetido em empresas distintas');
      origemPorId[idChave] = String(e.tenant_id);
      const t = e.tabela;
      if (!tocados[t]) tocados[t] = new Set();
      tocados[t].add(String(e.registro_id));
    });
    const tabelas = Object.keys(tocados);
    const trabalhos = tabelas.map(function (t) {
      return registrosAlterados(t,Array.from(tocados[t])).then(function (linhas) {
        return { local:TABELAS_DELTA[t],tabela:t,ids:tocados[t],linhas:linhas };
      });
    });
    /* Sinais e notas têm RLS por responsável; o journal contém apenas
       entidades visíveis a todo o tenant. Não expor a existência de notas
       privadas; essas duas continuam com leitura completa protegida por RLS. */
    ['sinais','notas'].forEach(function (nome) {
      const tab=TABELAS.filter(function (t) { return t.local === nome; })[0];
      trabalhos.push(baixarTabelaCompleta(tab).then(function (linhas) {
        return { local:nome,linhas:linhas,completa:true };
      }));
    });
    return Promise.all(trabalhos).then(function (partes) {
      if (contextoDelta()?.chave !== ctx.chave ||
        (revAntes !== null && Store.revisao() !== revAntes)) {
        throw new Error('Dados ou usuário mudaram durante a sincronização; repetir sem sobrescrever');
      }
      const est = Store.obter();
      /* PERF-36I: sem evento no journal, as tabelas privadas (sinais/notas)
         ainda precisam ser lidas integralmente por RLS. Se também vieram
         idênticas, não invalidar revisão, índices, cálculos ou DOM à toa.
         Comparação conservadora do objeto TODO, ordenado como veio da fonte.
         Qualquer divergência, falha de serialização ou evento mantém o
         caminho original (Store.salvar + marcas + checkpoint).
         O gate de CAS/edições pendentes e a revisão do Store foram
         validados antes deste ponto; não cachear dados de outro tenant. */
      if (eventos.length === 0 && partes.every(function (p) {
        if (!p.completa || !Array.isArray(p.linhas)) return false;
        const atual = est[p.local] || [];
        if (atual.length !== p.linhas.length) return false;
        try {
          for (let i = 0; i < atual.length; i++) {
            if (JSON.stringify(atual[i]) !== JSON.stringify(p.linhas[i])) return false;
          }
          return true;
        } catch (e) { return false; }
      })) return renovarMarcasSemRehash().then(function () { return 0; });
      const novas = {};
      partes.forEach(function (p) {
        if (p.completa) { novas[p.local] = p.linhas; return; }
        const idParaLinha = new Map(p.linhas.map(function (r) { return [String(r.id),r]; }));
        const existentes = new Set();
        const saída = [];
        (est[p.local] || []).forEach(function (r) {
          if ((!ctx.multitenant && r.tenantId !== ctx.tenant) || !p.ids.has(String(r.id))) {
            saída.push(r); return;
          }
          existentes.add(String(r.id));
          if (idParaLinha.has(String(r.id))) saída.push(idParaLinha.get(String(r.id)));
        });
        p.linhas.forEach(function (r) {
          if (String(r.tenantId) !== origemPorId[p.tabela + '|' + r.id])
            throw new Error('Entidade delta de outra empresa');
          if (!existentes.has(String(r.id))) saída.push(r);
        });
        novas[p.local] = saída;
      });
      Store.semSincronizar(function () {
        Object.keys(novas).forEach(function (t) { est[t] = novas[t]; });
        Store.salvar();
      });
      if (Store.memorizarRevisoesRemotas) {
        partes.forEach(function(p) { if (p.local === 'oportunidades') Store.memorizarRevisoesRemotas(p.linhas); });
      }
      const ultima = eventos.length ? Number(eventos[eventos.length-1].versao) : versaoInicial;
      /* Só confirmar checkpoint DEPOIS da gravação local e das marcas. */
      return marcarOQueDesceu().then(function () {
        if (ctx.multitenant) {
          const versoes = Object.assign({},versaoInicial || {});
          eventos.forEach(function (e) {
            versoes[String(e.tenant_id)] = Number(e.versao);
          });
          cursorDelta = {chave:ctx.chave,tipo:'admin',versoes:versoes};
        } else cursorDelta = {chave:ctx.chave,tipo:ctx.tipo,versao:ultima};
        return eventos.length;
      });
    });
  }
  function puxarMudancas(ctx) {
    const antes = cursorDelta.versao;
    if (haMudancas()) return Promise.reject(new Error(
      'Existem alterações locais não confirmadas; aguarde a gravação antes de baixar mudanças.'));
    return eventosDelta(ctx,antes).then(function (eventos) {
      return aplicarDelta(ctx,eventos,antes);
    });
  }
  function puxarAdmin(ctx,forcar) {
    return versoesAdmin(ctx).then(function (atuais) {
      if (atuais === null) { cursorDelta = null; return puxarCompleto(forcar); }
      if (!cursorDelta || cursorDelta.chave !== ctx.chave ||
          cursorDelta.tipo !== 'admin') {
        /* Watermarks são obtidos ANTES do snapshot: mudanças ocorridas durante
           a paginação integral serão reproduzidas no próximo puxar(). */
        return puxarCompleto(forcar).then(function (q) {
          cursorDelta = {chave:ctx.chave,tipo:'admin',versoes:Object.assign({},atuais)};
          return q;
        });
      }
      if (haMudancas()) return Promise.reject(new Error(
        'Existem alterações locais pendentes; não aplicar delta de outra empresa.'));
      const antes = Object.assign({},cursorDelta.versoes || {});
      const tarefas = Object.keys(atuais).filter(function (tenant) {
        return atuais[tenant] > Number(antes[tenant] || 0);
      }).map(function (tenant) {
        return eventosDelta({tipo:'admin',tenant:tenant,usuario:ctx.usuario},Number(antes[tenant] || 0));
      });
      return Promise.all(tarefas).then(function (grupos) {
        const eventos = [].concat.apply([],grupos);
        return aplicarDelta(ctx,eventos,antes);
      }).catch(function (e) { cursorDelta=null; throw e; });
    });
  }

  function puxar(forcar) {
    const perf = global.IADPerformance;
    return perf && perf.medirPromessa
      ? perf.medirPromessa('perf23.sync.puxar', function () { return puxarSemMetrica(forcar); })
      : puxarSemMetrica(forcar);
  }

  function puxarSemMetrica(forcar) {
    const ctx = contextoDelta();
    if (!ctx || forcar) { cursorDelta = null; return puxarCompleto(forcar); }
    if (ctx.tipo === 'admin') return puxarAdmin(ctx,forcar);
    return versaoDelta(ctx).then(function (versao) {
      if (versao === null) { cursorDelta = null; return puxarCompleto(forcar); }
      if (cursorDelta && cursorDelta.chave === ctx.chave &&
          cursorDelta.tipo === ctx.tipo && cursorDelta.versao <= versao) {
        return puxarMudancas(ctx).catch(function (e) {
          /* Não transformar falhas de delta em uma substituição silenciosa:
             o cliente vê o erro e a memória fica preservada. */
          cursorDelta = null;
          throw e;
        });
      }
      /* Snapshot de segurança: registrar watermark ANTES da leitura integral.
         Qualquer alteração confirmada durante o download será reprocessada
         em uma chamada futura, de modo idempotente. */
      return puxarCompleto(forcar).then(function (q) {
        cursorDelta = { chave:ctx.chave,tipo:ctx.tipo,versao:versao };
        return q;
      });
    });
  }

  /* Progresso da primeira carga sem publicar entidades parciais no Store.
     As dependências do Decision Engine exigem snapshot íntegro. */
  let carga = { ativa:false,concluidas:0,total:TABELAS.length,erro:'' };
  const ouvintesCarga = new Set();
  function notificarCarga(dados) {
    carga = Object.assign({},carga,dados);
    ouvintesCarga.forEach(function (fn) { try { fn(Object.assign({},carga)); } catch(e) {} });
  }
  function observarCarga(fn) {
    if (typeof fn !== 'function') return function () {};
    ouvintesCarga.add(fn);
    return function () { ouvintesCarga.delete(fn); };
  }
  function estadoCarga() { return Object.assign({},carga); }

  /* P0 v286.45: acesso operacional somente de LEITURA com CAS pendente.
     Não usar Store, não marcar sincronização, não alterar revisão-base ou
     journal e não chamar empurrar/flush. Paginação no servidor, sob RLS. */
  function consultarCarteiraCASProtegida(cursor) {
    if(!conectado()||!sessao()||!sessao().user)
      return Promise.reject(Error('Sessão autenticada necessária.'));
    const identidade=sessao(),usuario=String(identidade.user.id),
      empresa=String(identidade.perfil&&identidade.perfil.tenant_id||'');
    const diag=diagnosticoPendenciasCAS();
    if(!diag.disponivel || diag.quantidade<1)
      return Promise.reject(Error('Visualização protegida disponível apenas com CAS pendente.'));
    if(cursor!==null&&cursor!==undefined&&
      (typeof cursor!=='string'||cursor.length>180))
      return Promise.reject(Error('Cursor de paginação inválido.'));
    const filtro=cursor?'&id=gt.'+encodeURIComponent(cursor):'';
    return chamar('/rest/v1/oportunidades?select=*&order=id.asc&limit=101'+filtro)
      .then(function(rows) {
        const atual=sessao();
        if(!atual||!atual.user||String(atual.user.id)!==usuario||
          String(atual.perfil&&atual.perfil.tenant_id||'')!==empresa)
          throw Error('Sessão ou empresa mudou durante a consulta.');
        if(!Array.isArray(rows)||rows.length>101)
          throw Error('Resposta de carteira inválida.');
        const seen=new Set();
        rows.forEach(function(x){
          if(!x||!x.id||seen.has(String(x.id)))
            throw Error('Paginação repetida da carteira.');
          seen.add(String(x.id));
        });
        const itens=rows.slice(0,100).map(paraApp);
        return {itens:itens,proximo:rows.length>100&&itens.length?
          String(itens[itens.length-1].id):null,
          somenteLeitura:true};
      });
  }

  function puxarCompleto(forcar) {
    /* Nunca substituir a carteira local enquanto há CAS sem ACK. A fila
       persistente é a verdade sobre o trabalho ainda não confirmado. */
    try {
      const pending=tenantsComFilaCAS().some(function(t){
        const fila=filaCASDaSessao(t);
        return fila.pending().length>0||
          !!(fila.pendingAcks&&fila.pendingAcks().length);
      });
      if (pending)
        return Promise.reject(new Error('Há edições CAS pendentes neste dispositivo. Conclua ou resolva os conflitos antes de baixar a carteira.'));
    } catch(e) {
      /* P0 fail-closed: falha de leitura, JSON corrompido, storage indisponivel
         ou identidade ausente NAO demonstram que a fila esta vazia.
         Nunca sobrescrever a carteira ate verificar a fila com sucesso. */
      return Promise.reject(e);
    }
    notificarCarga({ativa:true,concluidas:0,total:TABELAS.length,erro:''});
    const buscas = TABELAS.map(function (t) {
      return baixarTabelaCompleta(t).then(
        function (linhas) {
          notificarCarga({concluidas:carga.concluidas+1});
          return { local: t.local, linhas: linhas };
        },
        function (e) {
          notificarCarga({concluidas:carga.concluidas+1,erro:e.message});
          return { local: t.local, tabela: t.remota, erro: e.message };
        }
      );
    });

    const perf40 = global.IADPerformance;
    const downloads = Promise.all(buscas);
    const medidos = perf40 && typeof perf40.medirPromessa === 'function'
      ? perf40.medirPromessa('perf40.sync.full.download', function () { return downloads; })
      : downloads;
    return medidos.then(function (resultados) {
      const falhas = resultados.filter(function (r) { return r.erro; });
      if (falhas.length) {
        throw new Error(falhas.map(function (f) { return f.tabela + ': ' + f.erro; }).join(' — '));
      }
      /* Só troca a cópia local depois que todas as tabelas vieram: substituir
         parte delas deixaria a carteira pela metade, com contas sem contatos. */
      const estado = Store.obter();

      const veio = {};
      resultados.forEach(function (r) { veio[r.local] = r.linhas; });
      const aqui = quantoDeMovimento(estado);
      if (!forcar && aqui && !quantoDeMovimento(veio)) {
        const e = new Error('O servidor não devolveu nenhuma conta, contato, ' +
          'oportunidade ou tarefa, e existem ' + aqui + ' aqui neste aparelho. ' +
          'Não baixei: gravar o vazio por cima apagaria esse trabalho.');
        e.vazioSobreCheio = true;
        e.locais = aqui;
        throw e;
      }

      /* Escrever o que acabou de chegar não pode disparar um envio de volta:
         seria um laço, e um laço que reescreve o servidor com a cópia que ele
         mesmo mandou. */
      const persistir = function () {
        Store.semSincronizar(function () {
          resultados.forEach(function (r) { estado[r.local] = r.linhas; });
          Store.salvar();
        });
      };
      if (perf40 && typeof perf40.medir === 'function')
        perf40.medir('perf40.sync.full.persist', persistir);
      else persistir();

      if (Store.memorizarRevisoesRemotas) Store.memorizarRevisoesRemotas(veio.oportunidades || []);
      const quantos = resultados.reduce(function (s, r) { return s + r.linhas.length; }, 0);
      const atualizarMarcas = function () { return marcarOQueDesceu(); };
      return (perf40 && typeof perf40.medirPromessa === 'function'
        ? perf40.medirPromessa('perf40.sync.full.marks', atualizarMarcas)
        : atualizarMarcas()).then(function () { return quantos; });
    }).finally(function () { notificarCarga({ativa:false}); });
  }

  function sincronizar() {
    const executar = function () { return empurrar({ tudo: true }).then(function (subida) {
      return puxar().then(function (recebidos) {
        localStorage.setItem('iad-crm:nuvem-ultima', new Date().toISOString());
        return { enviados: subida.enviados, retidos: subida.retidos, recebidos: recebidos };
      });
    }); };
    const perf = global.IADPerformance;
    return perf && perf.medirPromessa
      ? perf.medirPromessa('perf23.sync.manual', executar) : executar();
  }

  /* A entrada no app.

     Antes ela só baixava. Subir dependia de alguém lembrar de clicar em
     Sincronizar, e a descida era automática — então bastava não clicar uma vez
     para a carteira existir só neste aparelho, e o login seguinte a apagava.
     Assimetria entre o que sobe e o que desce é o defeito; a perda foi o
     sintoma.

     Subir primeiro, e sem deixar a falha da subida impedir a descida: quem
     acabou de entrar precisa ver a carteira mesmo que o envio tenha falhado. */
  function sincronizarNaEntrada() {
    const executar = function () { return empurrar().then(
      function (subida) { return subida; },
      function (e) { return { enviados: 0, retidos: 0, erroAoEnviar: e.message }; }
    ).then(function (subida) {
      return puxar().then(function (recebidos) {
        localStorage.setItem('iad-crm:nuvem-ultima', new Date().toISOString());
        return { enviados: subida.enviados, retidos: subida.retidos,
          erroAoEnviar: subida.erroAoEnviar, recebidos: recebidos };
      }, function (e) {
        /* A descida falhando NÃO apaga o que a subida descobriu.

           Era o mesmo defeito de origem, um andar acima: a subida engole o
           erro de propósito, guarda em `erroAoEnviar`, e quem lê isso é o
           ramo de sucesso. Quando a descida recusava por vazio-sobre-cheio, o
           ramo de sucesso nunca rodava e a notícia mais grave da tela morria
           calada — exatamente a combinação mais provável, porque as duas têm
           a mesma causa: servidor sem a carteira desta empresa.

           A pessoa ficava com "sincronize para mandar esta carteira" como
           único conselho, sem saber que sincronizar já tinha sido tentado e
           tinha falhado, ou que aqueles registros são de outra empresa e
           nunca vão subir por este login. */
        e.subida = subida;
        throw e;
      });
    }); };
    const perf = global.IADPerformance;
    return perf && perf.medirPromessa
      ? perf.medirPromessa('perf23.sync.entrada', executar) : executar();
  }

  function ultimaSincronizacao() { return localStorage.getItem('iad-crm:nuvem-ultima') || ''; }

  /* O perfil fica junto da sessão para não pedir ao servidor a cada envio. */
  function sessaoPerfil() {
    const s = sessao();
    return s ? s.perfil : null;
  }

  function guardarPerfilNaSessao(perfil) {
    const s = sessao();
    if (!s) return;
    s.perfil = perfil;
    guardarSessao(s);
  }

  function estado() {
    return {
      configurada: configurada(),
      conectado: conectado(),
      email: (sessao() && sessao().user && sessao().user.email) || '',
      perfil: sessaoPerfil(),
      ultima: ultimaSincronizacao(),
      ultimoEnvio: ultimoEnvio()
    };
  }

  /* LH: reservas privadas por entrega, sem transportar PII ao journal. */
  function reconciliarEntregasLH(tenant,ids){return chamar('/rest/v1/rpc/iad_lh_reconciliar',{metodo:'POST',autenticado:true,corpo:{p_tenant:tenant,p_ids:ids}});}
  function reservarImportacaoLH(tenant,token,grupos){return chamar('/rest/v1/rpc/iad_lh_reservar',{metodo:'POST',autenticado:true,corpo:{p_tenant:tenant,p_token:token,p_grupos:grupos}});}
  function concluirImportacaoLH(tenant,token,grupos){return chamar('/rest/v1/rpc/iad_lh_concluir',{metodo:'POST',autenticado:true,corpo:{p_tenant:tenant,p_token:token,p_grupos:grupos}});}

  // Estratégia: nunca usa a sincronização geral nem localStorage para atas/conteúdo.
  function estrategiaIdentidade() {
    const u=global.IADAuth.atual(),s=sessao(),c=config();
    if(!u||u.papel!=='gestor'||!u.tenantId||!s||!s.user||s.user.id!==u.id||!s.access_token)throw Error('Sessão de gestor autorizada necessária.');
    return {tenant:u.tenantId,user:u.id,url:c.url,key:c.chave,token:s.access_token};
  }
  async function estrategiaHttp(path,options) {
    let ident=estrategiaIdentidade();
    const assinatura=x=>[x.tenant,x.user,x.url,x.key].join('|'),esperado=assinatura(ident);
    if(precisaRenovar()){await renovar();ident=estrategiaIdentidade();if(assinatura(ident)!==esperado)throw Error('Sessão alterada.');}
    const o=options||{},headers={apikey:ident.key,authorization:'Bearer '+ident.token,...(o.headers||{})};
    const resposta=await fetch(ident.url+path,{method:o.method||'GET',headers,body:o.body,cache:'no-store',signal:AbortSignal.timeout(o.timeout||30000)});
    if(assinatura(estrategiaIdentidade())!==esperado)throw Error('Sessão alterada.');
    if(!resposta.ok){let data;try{data=await resposta.json();}catch{}const e=Error(data?.erro||data?.message||data?.error||('Falha de acesso estratégico ('+resposta.status+').'));e.status=resposta.status;e.code=data?.code;throw e;}
    return o.blob?resposta.blob():resposta.status===204?null:resposta.json();
  }
  function estrategiaDados(op,params) {
    const ident=estrategiaIdentidade(),p=params||{},tenant=ident.tenant;
    const tabelas={documentos:'iad_estrategia_documentos',revisoes:'iad_estrategia_revisoes',acoes:'iad_estrategia_acoes',anexos:'iad_estrategia_anexos',monitor:'iad_estrategia_monitor_execucoes',copias_lote:'iad_estrategia_lotes_copias'};
    const tabela=tabelas[p.tabela];if(!tabela)throw Error('Tabela estratégica inválida.');
    if(op==='listar'){
      const q=new URLSearchParams({tenant_id:'eq.'+tenant,select:p.select||'*',limit:String(Math.min(100,Math.max(1,Number(p.limit)||50)))});
      if(p.order)q.set('order',p.order);
      if(p.offset)q.set('offset',String(Math.max(0,Number(p.offset)||0)));
      for(const k of ['id','hash_texto','estado','tipo','revisao','documento_id','briefing_id'])if(p[k]!=null)q.set(k,'eq.'+String(p[k]));
      if(p.tabela==='acoes'&&p.editorial_briefing){q.set('conteudo->>briefing_id','eq.'+String(p.editorial_briefing));q.set('conteudo->>editorial_v','eq.1');}if(p.tabela==='acoes'&&p.sem_editorial)q.set('conteudo->>editorial_v','is.null');if(p.tabela==='acoes'&&p.com_consumo_ia===true)q.set('conteudo->>consumo_ia','not.is.null');if(p.tabela==='acoes'&&p.prospeccao_segmento){q.set('conteudo->>prospeccao_v','eq.1');q.set('conteudo->>segmento','eq.'+String(p.prospeccao_segmento));}
      return estrategiaHttp('/rest/v1/'+tabela+'?'+q);
    }
    if(op==='inserir'){
      const dados={...p.dados,tenant_id:tenant};
      const projecao=p.tabela==='revisoes'&&p.recibo===true?'?select=revisao,revisao_base,estado,documento_id,criado_em,criado_por':'';
      return estrategiaHttp('/rest/v1/'+tabela+projecao,{method:'POST',headers:{'content-type':'application/json','Prefer':'return=representation'},body:JSON.stringify(dados)});
    }
    throw Error('Operação estratégica inválida.');
  }
  function estrategiaStatusIA(){
    return estrategiaHttp('/rest/v1/rpc/iad_ia_config',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({p_tenant:estrategiaIdentidade().tenant})});
  }
  async function estrategiaIndicadores(){
    const o={method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({p_tenant:estrategiaIdentidade().tenant,p_dias:90})};
    // Ambos os RPCs são STABLE, independentes e autorizam o mesmo tenant.
    // Não serializar duas leituras; conservar a falha obrigatória e o
    // diagnóstico de indisponibilidade da atividade, sem inventar zeros.
    const [p,a]=await Promise.allSettled([
      estrategiaHttp('/rest/v1/rpc/iad_estrategia_indicadores',o),
      estrategiaHttp('/rest/v1/rpc/iad_estrategia_atividade',o)
    ]);
    if(p.status==='rejected')throw p.reason;
    if(a.status==='fulfilled')return {...p.value,atividade:a.value};
    const e=a.reason;if(e.status===401||e.status===403||e.message==='Sessão alterada.')throw e;
    return {...p.value,atividade_indisponivel:true};
  }
  function estrategiaIA(pedido){
    return estrategiaHttp('/functions/v1/estrategia-ia',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...pedido,tipo:'estrategia'}),timeout:145000});
  }
  async function estrategiaArquivo(path,file,mime){
    const x=estrategiaIdentidade();
    if(!new RegExp('^'+x.tenant+'/[0-9a-f]{64}\\.(pdf|docx|txt|md|xlsx|pptx|csv|vtt|srt)$').test(path))throw Error('Caminho de arquivo inválido.');
    const url='/storage/v1/object/iad-estrategia-privada/'+path;
    if(!file)return estrategiaHttp('/storage/v1/object/authenticated/iad-estrategia-privada/'+path,{blob:true,timeout:120000});
    try{return await estrategiaHttp(url,{method:'POST',headers:{'content-type':mime||'application/octet-stream','x-upsert':'false'},body:file,timeout:120000});}
    catch(e){
      // Upload imutável por hash: só aceitar duplicata após provar acesso ao objeto exato.
      if(![400,409].includes(e.status))throw e;
      await estrategiaHttp('/storage/v1/object/info/iad-estrategia-privada/'+path);
      return {existente:true};
    }
  }
  global.IADNuvem = {
    contextoIA, memoriaEscopo, memoriaConsulta, estrategiaDados, estrategiaIA, estrategiaArquivo, estrategiaStatusIA, estrategiaIndicadores,
    reconciliarEntregasLH, reservarImportacaoLH, concluirImportacaoLH,
    config, salvarConfig, configurada, conectado, mandaNoAcesso, estado, sessao,
    cadastrar, entrar, sair, renovar, precisaRenovar, eu, meuPerfil, salvarPerfil, criarMinhaEmpresa,
    guardarPerfilNaSessao, empurrar, puxar, sincronizar, ultimaSincronizacao, ultimoEnvio,
    observarCarga, estadoCarga,
    esquecerMarcas, haMudancas, jaSincronizou,
    __trocarChamar: function (fn) { substitutoDeTeste = fn || null; },
    perfisDaNuvem, empresasDaNuvem, souAdminNaNuvem, existeEmpresa,
    listarFinders, empresasParaFinders, salvarFinder,
    listarPipelines, equipeComercial, carteiraGestao, atribuirFinder, distribuirOportunidade, distribuirComTarefas, findersParaGestao, gestaoRPC, contasParaGestao,
    definirEmpresaDoPerfil, definirPapelDoPerfil, salvarMeuNome,
    definirBloqueioDoPerfil, definirBloqueioDaEmpresa, definirPonteDaEmpresa,
    sincronizarNaEntrada, definirDadosDaEmpresa, definirDadosDoPerfil, minhaSituacao, comoOServidorMeVe, primeirasLinhas, ondeEstaoOsRegistros,
    convitesDaNuvem, convidar, removerConvite, recuperarSenha, criarEmpresa, chamarFuncao, sondarTabela,
    mensagensWhatsapp, marcarLidasWhatsapp, vincularWhatsapp,
    emailsDaNuvem, vincularEmail, enfileirarEmail, marcarLidosEmail,
    marcarEmailAnalisado, contarTentativaDeAnalise,
    caixasDeEmail, salvarCaixaDeEmail, guardarSenhaDaCaixa, esquecerSenhaDaCaixa,
    atualizarOportunidadeCAS, consultarCarteiraCASProtegida,
    enfileirarEdicaoCAS, retomarFilaCAS: retomarFilaCASSeguro,
    exportarPendenciasCAS, diagnosticoPendenciasCAS, inspecionarPendenciasCAS,
conciliarCASJaAplicadasSomenteLeitura,
    reconhecerEdicaoCASJaAplicada, lerConflitoCAS, resolverConflitoCASManterServidor,
    resolverConflitoCASReaplicarLocal,
    empresaParecida, achatarNome, porFormato, explicarFalhas,
    adotarTokens,
    trocarMinhaSenha,
    paraBanco, paraApp
  };
})(window);
