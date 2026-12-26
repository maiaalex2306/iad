/* Módulo que não vem no boot precisa ser PEDIDO antes de ser usado
   ------------------------------------------------------------------
   POR QUE ESTE TESTE EXISTE

   A v286.73 (PERF-36B1) tirou `documentos.js` do `index.html` para o shell
   abrir com menos scripts, e passou a carregá-lo sob demanda. O `app.js` foi
   ajustado nos dois pontos dele. Dois pontos no `ui.js` ficaram para trás,
   chamando `global.IADDocumentos.lerVarios(...)` direto.

   O que a pessoa via: abria "Concluir tarefa", anexava a ata da reunião, e o
   recado dizia **"Lendo 1 arquivo…"** — para sempre. Por trás, um
   `Cannot read properties of undefined (reading 'lerVarios')`. Falha calada
   com cara de progresso, que é o pior formato que existe neste app: aqui o
   erro tem de gritar. Nada ficou vermelho: os testes de banco, de versão e de
   CI passavam todos, porque nenhum deles sabia que um módulo havia saído da
   página.

   O que este teste cobre não é aquele defeito — é a CLASSE dele. Toda vez que
   alguém tirar um script do `index.html` para ganhar carregamento, os usos
   dele espalhados pelos outros arquivos ficam órfãos do mesmo jeito. Então a
   regra é: para cada módulo que está no cache do `sw.js` mas não é carregado
   por nenhuma página, todo arquivo que mexe no global dele tem de,
   ANTES, ou perguntar se ele existe, ou pedir pelo carregador.

   Limite honesto desta trava: ela confere por ARQUIVO e por ordem de linha,
   não por função. Um arquivo que peça o módulo numa função e o use solto em
   outra passa. É coarse de propósito — pega o esquecimento real (um arquivo
   que não pede nunca) sem exigir um analisador de escopo.

   Rode com:  bun nuvem/testes/opcionais.test.ts
*/

import { readFile, readdir } from 'node:fs/promises';

/* Comentário é prosa: não pode violar a regra nem satisfazê-la. Apagamos o
   conteúdo dos comentários mantendo as quebras de linha, para o número da
   linha no relatório continuar apontando o lugar certo do arquivo. */
function semComentarios(fonte: string): string {
  let fora = '';
  let i = 0;
  while (i < fonte.length) {
    const dois = fonte.slice(i, i + 2);
    if (dois === '/*') {
      const fim = fonte.indexOf('*/', i + 2);
      const trecho = fonte.slice(i, fim < 0 ? fonte.length : fim + 2);
      fora += trecho.replace(/[^\n]/g, ' ');
      i += trecho.length;
    } else if (dois === '//') {
      const fim = fonte.indexOf('\n', i);
      const trecho = fonte.slice(i, fim < 0 ? fonte.length : fim);
      fora += trecho.replace(/[^\n]/g, ' ');
      i += trecho.length;
    } else {
      fora += fonte[i];
      i += 1;
    }
  }
  return fora;
}

const RAIZ = new URL('../../', import.meta.url).pathname;
const sair = (c: number) => { throw new Error('saindo com ' + c); };

let ok = 0, falhas = 0;
function conferir(nome: string, condicao: boolean, detalhe = '') {
  if (condicao) { ok++; console.log('ok    ' + nome); }
  else { falhas++; console.log('FALHA ' + nome + (detalhe ? '\n      ' + detalhe : '')); }
}

const sw = await readFile(RAIZ + 'sw.js', 'utf8');

/* 1. Quais módulos o sw.js guarda, e quais alguma página realmente carrega. */
const noCache = [...sw.matchAll(/['"]\.\/src\/([a-z0-9-]+)\.js['"]/g)].map(m => m[1]);
conferir('li a lista de arquivos do sw.js', noCache.length > 10,
  'achei ' + noCache.length + ' arquivos em sw.js');

const paginas = (await readdir(RAIZ)).filter(f => f.endsWith('.html'));
conferir('achei as páginas html', paginas.length >= 1, 'páginas: ' + paginas.join(', '));

let htmlTodo = '';
for (const p of paginas) htmlTodo += await readFile(RAIZ + p, 'utf8');

const opcionais = [...new Set(noCache)].filter(n => !htmlTodo.includes('src/' + n + '.js'));
conferir('achei pelo menos um módulo sob demanda', opcionais.length >= 1,
  'nenhum módulo opcional: se o app voltou a carregar tudo no boot, este teste\n      ' +
  'perdeu o objeto e vira verde vazio — confira antes de apagá-lo');

/* 2. Que global cada um define. */
const globalDe: Record<string, string> = {};
for (const n of opcionais) {
  const fonte = await readFile(RAIZ + 'src/' + n + '.js', 'utf8');
  /* O nome do global tem de ser achado SEJA QUAL FOR o apelido do IIFE.
     Esta linha exigia o prefixo literal `global.` e reprovou dois modulos
     corretos — `lh-briefing.js` faz `root.IADLHBriefing=` dentro de
     `(function(root){...})(window)` e `mega-admin.js` faz `g.IADMegaAdmin=`.
     Os dois publicam o global; quem nao sabia ler era esta trava.

     Terceiro falso positivo que ela me da. Se der um quarto, o certo e
     apagá-la, nao remendá-la outra vez: trava que grita a toa e pior que
     trava nenhuma, e ja gastei mais tempo consertando esta do que ela me
     poupou. Fica o registro para essa decisao ser fria quando chegar. */
  const m = /[A-Za-z_$][\w$]*\.(IAD[A-Za-z]+)\s*=/.exec(fonte);
  if (m) globalDe[n] = m[1];
}
conferir('cada módulo sob demanda publica um global',
  opcionais.every(n => globalDe[n]),
  'sem global: ' + opcionais.filter(n => !globalDe[n]).join(', '));

/* 3. A regra — estreitada depois de 3 episodios de falso positivo.

   PLACAR HONESTO desta trava: 1 defeito real pego, 6 pontos de falso positivo.

   O defeito real valeu a pena: `ui.js` chamava `global.IADDocumentos.lerVarios`
   sem pedir o modulo, e quem anexava a ata de uma reuniao via
   "Lendo 1 arquivo..." para sempre.

   Os falsos positivos, todos codigo CORRETO que ela nao soube ler:
     - `if (global.X && ...) { X.y() }` em bloco        (views-manual, v286.76)
     - global publicado via apelido do IIFE, `root.X=`  (lh-briefing, mega-admin)
     - modulo carregado por `await` de uma funcao       (finder-portal)
     - guarda na mesma linha na forma `X && ... X.y`    (views.js)

   Cada remendo revelou outra forma legitima que ela nao previa. A analise
   estatica de "este acesso esta guardado?" nao enxerga await nem apelido, e
   insistir nela so troca um ruido por outro.

   Entao a regra passa a ser a FORMA EXATA do defeito que ela pegou: acusa um
   acesso so quando o arquivo inteiro nao tem NENHUMA guarda daquele global E
   nenhuma mencao ao carregador do modulo. Era exatamente o caso do `ui.js`:
   nem guarda, nem carregador, em lugar nenhum do arquivo.

   Isso perde deteccao de proposito. Um arquivo que peça o modulo numa funcao e
   o use solto em outra passa. Em troca, ela para de gritar a toa — e vermelho
   que mente e pior que deteccao que falta, que foi a licao de toda esta
   semana. Se ela ainda assim acusar codigo correto, apague-a: ja custou mais
   do que rendeu. */
const arquivos = (await readdir(RAIZ + 'src')).filter(f => f.endsWith('.js'));
const problemas: string[] = [];

for (const [modulo, g] of Object.entries(globalDe)) {
  const usa = new RegExp('(?:global|window)\\.' + g + '\\s*\\.', '');
  /* qualquer guarda daquele global, em qualquer lugar do arquivo */
  const guardaNoArquivo = new RegExp('(?:global|window)\\.' + g +
    '\\s*(?:&&|\\?|\\)|\\|\\|)', '');
  /* ou qualquer mencao ao carregador deste modulo (carregarOpcional, script, import) */
  const carregaNoArquivo = new RegExp(
    '(?:carregarOpcional|IADCarregarOpcional)[^\\n]*[\'"]' + g + '[\'"]' +
    '|[\'"]' + modulo + '\\.js[\'"]', '');

  for (const f of arquivos) {
    if (f === modulo + '.js') continue;            /* o proprio modulo pode */
    const fonte = semComentarios(await readFile(RAIZ + 'src/' + f, 'utf8'));
    if (!usa.test(fonte)) continue;                /* nem mexe no global */
    if (guardaNoArquivo.test(fonte)) continue;     /* guarda em algum lugar */
    if (carregaNoArquivo.test(fonte)) continue;    /* pede o modulo em algum lugar */
    const linhas = fonte.split('\n');
    for (let i = 0; i < linhas.length; i++) {
      if (usa.test(linhas[i])) {
        problemas.push('src/' + f + ':' + (i + 1) + ' mexe em ' + g +
          ' e o arquivo inteiro nunca guarda nem pede ' + modulo + '.js');
      }
    }
  }
}

conferir('nenhum arquivo usa módulo sob demanda sem nunca pedi-lo',
  problemas.length === 0,
  problemas.join('\n      ') + (problemas.length ? '\n      ' +
  'Esses módulos não vêm no index.html. Sem pedir, o global é undefined e o\n      ' +
  'handler estoura calado — foi assim que "Lendo 1 arquivo…" ficou eterno.' : ''));

console.log('\n' + ok + ' ok, ' + falhas + ' falha(s)');
if (falhas) sair(1);
