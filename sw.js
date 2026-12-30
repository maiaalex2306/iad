/* Service worker: cache-first do app shell. Offline no celular e no desktop. */
/* Trocar este número obriga a trocar `window.IADVersao` em src/config.js, no
   mesmo commit: um diz o que está guardado no aparelho, o outro o que está
   rodando, e é a discordância entre os dois que denuncia uma troca pela
   metade. */
const CACHE = 'iad-crm-v286.190';
const ARQUIVOS = [
  './', './index.html', './recuperar.html', './manifest.webmanifest',
  './src/recuperacao.js',
  './assets/iad-avatar.webp', './assets/styles.css', './assets/paleta-acp.css', './assets/ri-commercial.css', './assets/linkedin-leads.css',
  './src/config.js', './src/performance.js', './src/localidades.js',
  './src/incremental.js', './src/p5b-shadow.js', './src/p5d-events.js', './src/p5e-cache.js', './src/playbook.js', './src/store.js', './src/auth.js', './src/engine.js', './src/perf-02.js', './src/pipeline-performance.js',
  './src/empresa-cadastro.js', './src/funis.js', './src/orientacao.js', './src/conferencia.js', './src/arquivos.js', './src/pendencias.js', './src/csv.js', './src/graficos.js', './src/lh-briefing.js', './src/integracoes.js', './src/cas.js', './src/cas-queue.js', './src/nuvem.js', './src/sincronia.js', './src/ia.js', './src/documentos.js', './src/quadro.js',
  './src/linkedin-leads.mjs', './src/linkedin-leads-console.mjs', './src/linkedin-csv.mjs', './src/linkedin-csv-stream.mjs', './src/linkedin-queue-db.mjs', './src/linkedin-comment-core.mjs', './src/linkedin-campaign-engine.mjs', './src/linkedin-checkpoint.mjs', './src/linkedin-campaign-portable.mjs', './src/ui.js', './src/ajuda.js', './src/seed.js', './src/whatsapp.js', './src/email.js', './src/conversa.js', './src/iad-operacoes.js', './src/views.js', './src/views-manual.js', './src/perf-hoje.js', './src/mega-admin.js', './src/app.js',
  './src/multipipeline-core.mjs', './src/multipipeline-view.mjs',
  './src/estrategia-core.mjs', './src/estrategia-roteiros.mjs', './src/estrategia-lote-core.mjs', './src/estrategia-lote-copia.mjs', './src/estrategia-lote-view.mjs', './src/estrategia-arquivos-locais.mjs', './src/estrategia-posts-view.mjs', './src/estrategia-view.mjs', './assets/estrategia.css',
  './src/ri/account-view.mjs', './src/ri/triage-state.mjs', './src/ri/radar-contact.mjs', './src/ri/opportunity-radar.mjs', './src/ri/internal-cues.mjs', './src/ri/conversation-intent.mjs', './src/ri/account-briefing.mjs', './src/ri/portfolio-analytics.mjs',
  './src/ri/market-view.mjs', './src/ri/market-contract.mjs', './src/ri/prospect-agents.mjs', './src/ri/market-investigation.mjs', './src/ri/market-signals.mjs', './src/ri/market-enricher.mjs', './src/ri/market-audit.mjs',
  './src/ri/sector-intelligence.mjs', './src/ri/market-tenant-scope.mjs', './src/ri/market-city-cache.mjs', './src/ri/market-progress.mjs',
  './icons/icon-192.png', './icons/icon-512.png'
];

/* cache: 'reload' força buscar da rede: sem isso o cache HTTP do navegador pode
   entregar o arquivo velho para dentro do cache novo, e a versão nova nasce
   com código antigo. */
self.addEventListener('install', function (e) {
  const pedidos = ARQUIVOS.map(function (u) { return new Request(u, { cache: 'reload' }); });
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(pedidos); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (chaves) {
    return Promise.all(chaves.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

/* PERF-03A / P0: cache restrito ao app shell versionado.
   Nunca interceptar nem persistir APIs, URLs de terceiros, tokens ou respostas
   autenticadas. O cache é partilhado entre sessões do mesmo navegador. */
const CAMINHOS_ESTATICOS = new Set(ARQUIVOS.map(function (p) {
  return new URL(p, self.registration.scope).pathname;
}));
const CHAVES_SENSIVEIS = /^(access_token|refresh_token|token|token_hash|code|apikey|authorization|error|error_code|type)$/i;

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  if (!CAMINHOS_ESTATICOS.has(url.pathname)) return;
  if ([...url.searchParams.keys()].some(function (k) { return CHAVES_SENSIVEIS.test(k); })) return;

  /* Um único objeto de cache para a rota, inclusive com parâmetros UTM.
     Não armazenar dados de usuário nem páginas de recuperação com tokens. */
  const chave = new URL(url.pathname, self.location.origin).href;
  /* PERF-13F: o install atomico baixa todo o app shell com cache:reload.
     Revalidar cada um dos 38 scripts a cada abertura anulava o ganho do PWA.
     Consultar SOMENTE o cache da versao ativa: caches.match global poderia
     devolver arquivo de uma versao antiga durante a ativacao de um novo SW.
     URLs de APIs, terceiros e parametros sensiveis nunca entram neste fluxo. */
  e.respondWith(
    caches.open(CACHE).then(function (c) {
      return c.match(chave).then(function (guardado) {
        if (guardado) return guardado;
        return fetch(new Request(e.request, { cache: 'no-cache' })).then(function (resposta) {
          const controle = resposta.headers.get('cache-control') || '';
          if (resposta.ok && resposta.type === 'basic' &&
              !/no-store|private/i.test(controle)) {
            const copia = resposta.clone();
            e.waitUntil(c.put(chave, copia).catch(function () {}));
          }
          return resposta;
        });
      });
    })
  );
});
