/* Supabase Edge Function — email
   ------------------------------------------------------------------
   O transporte. É a única parte do sistema que toca a senha da caixa de
   e-mail, e por isso ela é a mais conservadora de todas:

   1. A senha nunca sai daqui. Não volta na resposta, não vai para log, não
      entra em mensagem de erro. Erro de autenticação diz "a caixa recusou a
      senha", e ponto.
   2. Sem biblioteca. Toda dependência que entrasse aqui passaria a poder ler
      a correspondência de todos os clientes no dia em que fosse comprometida,
      e biblioteca de e-mail é alvo clássico exatamente por isso. IMAP e SMTP
      são protocolos de linha, antigos e chatos — não difíceis.
   3. Cada caixa é uma conexão isolada. Uma que falha não derruba as outras, e
      o motivo fica escrito na linha dela.

   O que ela faz, nesta ordem:

     receber  → conecta por IMAP, baixa o que chegou depois do último UID
                conhecido, grava em `emails` e avança a marca da caixa.
     enviar   → pega o que está em `emails` com estado 'fila', manda por SMTP
                e marca 'enviada' — ou 'erro' com o motivo, nunca sumindo.

   A senha de cada caixa vem de um de dois lugares, nesta ordem:

     1. `segredos_email` — guardada pela própria pessoa, pela tela do app,
        cifrada aqui dentro com a EMAIL_CHAVE_MESTRA. É o caminho normal, e é
        o único que funciona para uma equipe: ninguém precisa mandar a própria
        senha para o administrador do painel.
     2. `EMAIL_SENHAS` — o mapa de endereço para senha, editado à mão no painel
        do Supabase. Nasceu antes do caminho 1 e continua valendo para quem já
        o usava:

          {"alexandre.maia@biopartners.com.br":"as16letrasjuntas"}

   Caixa sem senha em nenhum dos dois é ignorada e marcada 'sem-credencial' —
   em vez de tentar, falhar e parecer defeito. */

import { lerMensagem, dataISO } from './mime.ts';
import { autorizarEmail, escopoFila, mensagemDaCaixa, type EscopoEmail } from './escopo.ts';

const URL_SUPABASE = Deno.env.get('SUPABASE_URL') || '';
/* Formatos de chave novo e antigo, na mesma ordem das outras funções: o
   painel do Supabase recusa segredos com nome começando em SUPABASE_, então
   IAD_CHAVE_SECRETA é a saída manual. */
const SERVICE = Deno.env.get('IAD_CHAVE_SECRETA') ||
  Deno.env.get('SUPABASE_SECRET_KEY') ||
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const ANON = Deno.env.get('IAD_CHAVE_PUBLICA') ||
  Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ||
  Deno.env.get('SUPABASE_ANON_KEY') || '';
/* Quem agenda a rodada automática prova que é ela com este segredo. Sem ele
   definido, só chamada de gente logada roda — que é o padrão seguro: um
   endereço público que lê caixa de e-mail sem prova nenhuma seria o convite
   para alguém de fora mandar a função trabalhar de graça. */
const SEGREDO_CRON = Deno.env.get('EMAIL_SEGREDO_CRON') || '';
/* Com o que as senhas das caixas são cifradas antes de irem para o banco.
   Uma só, para o sistema inteiro, definida uma vez. Trocá-la torna ilegível
   tudo o que já foi guardado — cada pessoa teria de digitar a senha de novo. */
const CHAVE_MESTRA = Deno.env.get('EMAIL_CHAVE_MESTRA') || '';

/* Qual código está publicado.

   Esta função é colada à mão no painel do Supabase, e não sobe junto com o
   app. Resultado: quando alguma coisa falha, ninguém sabe se o servidor tem a
   correção ou a versão de antes — e eu passei a tarde inteira sem saber, o
   que é pior do que o defeito. O carimbo volta em toda resposta e aparece na
   tela, e aí a pergunta "você republicou?" tem resposta em vez de palpite. */
const VERSAO_DA_FUNCAO = '2026-12-17-recibo-caixa';

/* A lista tem de conter TODO cabeçalho que o app manda. O navegador pede
   permissão para eles antes de enviar o pedido de verdade (o "preflight"), e
   basta um faltando para a permissão ser negada e a requisição nunca sair.

   Do lado de cá isso não aparece como erro nenhum: a função não é chamada, e
   não há o que registrar. Do lado do app aparece "a resposta não chegou" — o
   mesmo sintoma de função não publicada, que foi exatamente onde eu fui
   procurar. `apikey` faltava aqui, e o app o manda em toda chamada. */
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron',
  'Access-Control-Allow-Methods': 'POST,OPTIONS'
};
const json = (dados: unknown, status = 200) =>
  new Response(JSON.stringify(dados), {
    status, headers: { 'content-type': 'application/json; charset=utf-8', ...CORS }
  });

function senhas(): Record<string, string> {
  try { return JSON.parse(Deno.env.get('EMAIL_SENHAS') || '{}'); } catch (_e) { return {}; }
}

/* ---------------- a cifra ----------------

   AES-256-GCM, com a chave derivada da EMAIL_CHAVE_MESTRA por SHA-256. GCM e
   não CBC porque ele ACUSA adulteração: bytes trocados no banco viram erro de
   decifragem, e não uma senha diferente sendo mandada para um servidor.

   O vetor de inicialização é sorteado a cada gravação e viaja junto, no
   começo. Reaproveitar um vetor em GCM é a falha clássica do modo — e ela não
   é sutil: dois textos cifrados com o mesmo vetor se revelam um ao outro. */
async function chaveDaCifra(): Promise<CryptoKey> {
  /* O `as BufferSource` existe só para o verificador de tipos: TextEncoder
     devolve bytes que qualquer motor aceita aqui, mas as definições mais
     novas do TypeScript não provam isso sozinhas. Nada muda em execução. */
  const material = await crypto.subtle.digest(
    'SHA-256', new TextEncoder().encode(CHAVE_MESTRA) as BufferSource);
  return await crypto.subtle.importKey('raw', material, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

function paraBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}

function deBase64(texto: string): Uint8Array {
  const cru = atob(texto);
  const bytes = new Uint8Array(cru.length);
  for (let i = 0; i < cru.length; i++) bytes[i] = cru.charCodeAt(i);
  return bytes;
}

async function cifrar(texto: string): Promise<string> {
  const vetor = crypto.getRandomValues(new Uint8Array(12));
  const fechado = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: vetor }, await chaveDaCifra(),
    new TextEncoder().encode(texto) as BufferSource));
  const junto = new Uint8Array(vetor.length + fechado.length);
  junto.set(vetor, 0);
  junto.set(fechado, vetor.length);
  return paraBase64(junto);
}

async function decifrar(guardado: string): Promise<string> {
  const bytes = deBase64(guardado);
  const aberto = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.subarray(0, 12) as BufferSource },
    await chaveDaCifra(), bytes.subarray(12) as BufferSource);
  return new TextDecoder().decode(aberto);
}

/* Gmail e Outlook têm endereço conhecido, e obrigar cada vendedor a saber o
   nome do servidor de IMAP da própria empresa é obrigar a não usar. */
const SERVIDORES: Record<string, { imap: string; smtp: string }> = {
  gmail: { imap: 'imap.gmail.com', smtp: 'smtp.gmail.com' },
  outlook: { imap: 'outlook.office365.com', smtp: 'smtp.office365.com' }
};

/* ---------------- as pastas da caixa ----------------

   Ler só a INBOX é ler metade da conversa, e a metade errada.

   O vendedor responde o cliente pelo Gmail — do celular, no meio da rua,
   antes de abrir o IAD. Essa resposta nunca passa pela caixa de entrada: ela
   nasce direto na pasta de enviados. Enquanto só a INBOX era lida, o IAD
   guardava a pergunta do cliente e não guardava a resposta.

   O estrago não era visual. A conversa aparecia com o cliente falando
   sozinho, e quem lê depois — a pessoa, o histórico da conta e o assistente
   que avalia a negociação — via um pedido sem resposta. Era mentira, e era
   mentira que piorava a nota de um negócio bem tocado.

   A pasta de enviados NÃO tem nome fixo: é "[Gmail]/E-mails enviados" numa
   conta em português, "[Gmail]/Sent Mail" em inglês, "Sent Items" no Outlook,
   "INBOX.Sent" em servidor próprio. Adivinhar pelo nome erra em metade das
   caixas do mundo. Por isso se PERGUNTA ao servidor: o RFC 6154 manda marcar
   essa pasta com o atributo \Sent, e a lista de nomes aqui embaixo só entra
   quando o servidor não marca nada.

   Isto já morou num arquivo separado, para poder ser testado. Voltou para cá
   porque a função é COLADA À MÃO no painel do Supabase, e um arquivo a mais é
   um passo a mais que dá para errar na hora de publicar — publicar errado é um
   defeito pior do que o que o arquivo separado evitava. O teste continua
   existindo e continua testando este código: ele importa este arquivo com um
   `Deno` de mentira no lugar. */

export interface Marca { uid: number; validade: number }

export interface CaixaComPastas {
  pastas?: string | null;
  ultimo_uid?: number | null;
  marcas?: Record<string, { uid?: number; validade?: number }> | null;
}

export const NOMES_DE_ENVIADOS = [
  '[gmail]/e-mails enviados', '[gmail]/sent mail', '[gmail]/enviados',
  'sent', 'sent mail', 'sent items', 'sent messages',
  'enviados', 'e-mails enviados', 'itens enviados', 'elementos enviados',
  'inbox.sent', 'inbox.enviados', 'inbox.sent items'
];

/* As pastas que a caixa manda ler: sem vazio, sem repetição, nunca vazia. */
export function pastasDaCaixa(caixa: CaixaComPastas): string[] {
  const vistas: Record<string, boolean> = {};
  const lista = String(caixa.pastas || 'INBOX').split(',')
    .map((p) => p.trim())
    .filter((p) => {
      if (!p) return false;
      const k = p.toLowerCase();
      if (vistas[k]) return false;
      vistas[k] = true;
      return true;
    });
  return lista.length ? lista : ['INBOX'];
}

/* `\bsent\b` e não `sent`: uma pasta chamada "Representante" tem "sent" no
   meio e viraria pasta de enviados sem a borda de palavra. */
export function ehDeEnviados(nome: string): boolean {
  const n = String(nome || '').toLowerCase();
  return NOMES_DE_ENVIADOS.indexOf(n) !== -1 || /\bsent\b|enviad/.test(n);
}

/* Uma linha de LIST é
     * LIST (\HasNoChildren \Sent) "/" "[Gmail]/E-mails enviados"
   O nome vem entre aspas quando tem espaço — e em português sempre tem. Ele
   sai daqui VERBATIM, do jeito que o servidor escreveu, porque é assim que
   volta no SELECT: decodificar o UTF-7 modificado do IMAP só para recodificar
   depois seriam duas chances de errar sem nenhum ganho. */
export function pastasDaResposta(texto: string): { nome: string; atributos: string }[] {
  const re = /^\* (?:LIST|XLIST) \(([^)]*)\) (?:"(?:[^"\\]|\\.)*"|NIL) (?:"((?:[^"\\]|\\.)*)"|(\S+))\s*$/gm;
  const achadas: { nome: string; atributos: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto)) !== null) {
    const nome = (m[2] !== undefined ? m[2].replace(/\\(.)/g, '$1') : (m[3] || '')).trim();
    if (nome) achadas.push({ nome, atributos: (m[1] || '').toLowerCase() });
  }
  return achadas;
}

/* Qual delas é a de enviados: primeiro o atributo, que é a resposta do
   servidor; só depois o nome, que é chute educado. */
export function enviadosEntre(pastas: { nome: string; atributos: string }[]): string {
  const marcada = pastas.filter((p) => /(^|\s)\\sent(\s|$)/.test(p.atributos))[0];
  if (marcada) return marcada.nome;
  for (const nome of NOMES_DE_ENVIADOS) {
    const igual = pastas.filter((p) => p.nome.toLowerCase() === nome)[0];
    if (igual) return igual.nome;
  }
  return '';
}

/* O marcador é POR PASTA, e tem de ser.

   UID vale dentro de uma pasta só: o UID 900 da INBOX e o UID 900 dos
   enviados são mensagens diferentes, sem nenhuma relação. Com o marcador
   único que existia aqui, a segunda pasta começaria no número da primeira — e
   tudo o que estivesse abaixo dele jamais seria lido, sem erro nenhum na
   tela, que é a pior forma de uma leitura falhar. */
export function marcasDaCaixa(caixa: CaixaComPastas): Record<string, Marca> {
  const cru = (caixa.marcas && typeof caixa.marcas === 'object') ? caixa.marcas : {};
  const saida: Record<string, Marca> = {};
  for (const nome of Object.keys(cru)) {
    const v = cru[nome] || {};
    saida[nome] = { uid: Number(v.uid) || 0, validade: Number(v.validade) || 0 };
  }

  /* A caixa que já vinha lendo não recomeça do zero: o `ultimo_uid` antigo
     vira a marca da primeira pasta. Sem isto, a primeira rodada depois desta
     mudança traria de novo as 25 últimas da INBOX e a pessoa veria tudo
     repetido — o sintoma clássico de migração mal feita. */
  const primeira = pastasDaCaixa(caixa)[0];
  if (!saida[primeira] && (Number(caixa.ultimo_uid) || 0)) {
    saida[primeira] = { uid: Number(caixa.ultimo_uid) || 0, validade: 0 };
  }
  return saida;
}

/* De onde a leitura de uma pasta recomeça.

   UIDVALIDITY é o servidor dizendo "renumerei esta pasta". Continuar do
   número guardado leria mensagem errada ou pularia tudo em silêncio — que é o
   pior dos dois. Quando muda, a pasta recomeça como primeira leitura: as mais
   recentes, e o arquivo antigo fica no servidor, onde sempre esteve.

   Validade zero é "ainda não sei" — caixa migrada do marcador único — e não
   pode ser lida como mudança, senão a migração reapresentaria tudo. */
export function recomecarDe(marca: Marca, validade: number): number {
  if (marca.validade && validade && marca.validade !== validade) return 0;
  return marca.uid || 0;
}

interface Caixa {
  id: string; tenant_id: string; dono_id: string; endereco: string; nome_exibicao: string;
  provedor: string; imap_servidor: string; imap_porta: number;
  smtp_servidor: string; smtp_porta: number; ultimo_uid: number; pastas: string;
  marcas: Record<string, { uid: number; validade: number }> | null;
  ativo: boolean; envia: boolean; finder_id?:string|null;
}

/* ---------------- banco ---------------- */
async function consultar(caminho: string): Promise<any[]> {
  const r = await fetch(URL_SUPABASE + '/rest/v1/' + caminho, {
    headers: { apikey: SERVICE, authorization: 'Bearer ' + SERVICE }
  });
  if (!r.ok) {
    console.error('consulta falhou', caminho, r.status);
    return [];
  }
  return await r.json().catch(() => []);
}

async function alterar(caminho: string, corpo: unknown, confirmar=false): Promise<boolean> {
  const r = await fetch(URL_SUPABASE + '/rest/v1/' + caminho, {
    method: 'PATCH',
    headers: {
      apikey: SERVICE, authorization: 'Bearer ' + SERVICE,
      'content-type': 'application/json', prefer: confirmar?'return=representation':'return=minimal'
    },
    body: JSON.stringify(corpo)
  });
  if (!r.ok) {console.error('patch falhou', caminho, r.status);return false;}
  if(confirmar){const rows=await r.json().catch(()=>null);return Array.isArray(rows)&&rows.length===1;}
  return true;
}

/* resolution=ignore-duplicates porque o Message-ID é a chave primária: a mesma
   mensagem reentregue pelo servidor vira no-op, não erro. */
async function gravarEmails(caixaId: string, linhas: Record<string, unknown>[]): Promise<number> {
  if (!linhas.length) return 0;
  const r = await fetch(URL_SUPABASE + '/rest/v1/rpc/iad_email_receber', {
    method: 'POST',
    headers: {
      apikey: SERVICE, authorization: 'Bearer ' + SERVICE,
      'content-type': 'application/json'
    },
    body: JSON.stringify({p_caixa:caixaId,p_linhas:linhas}), signal:AbortSignal.timeout(15000)
  });
  if (!r.ok) {
    console.error('gravar e-mails falhou', r.status);
    throw Error('Gravação de mensagens não confirmada; leitura será repetida.');
  }
  const prova=await r.json().catch(()=>null);
  if(prova?.estado!=='ok'||prova.confirmados!==linhas.length)throw Error('Recibo de gravação inválido; leitura será repetida.');
  return linhas.length;
}

/* O segredo de uma caixa, de onde estiver. A tabela primeiro: é onde a
   própria pessoa guardou. O mapa do painel depois, para não quebrar quem já
   estava funcionando por ele. */
async function caixasAtivas(donoId?:string,tenantId?:string,endereco?:string):Promise<Caixa[]>{
 const r=await fetch(URL_SUPABASE+'/rest/v1/rpc/iad_email_caixas_ativas',{method:'POST',headers:{apikey:SERVICE,authorization:'Bearer '+SERVICE,'content-type':'application/json'},body:JSON.stringify({p_dono:donoId||null,p_tenant:tenantId||null,p_endereco:endereco||null}),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('Não foi possível confirmar as caixas autorizadas.');
 const rows=await r.json();if(!Array.isArray(rows))throw Error('Resposta de caixas inválida.');
 return rows.filter((c:Caixa)=>c.ativo&&(!donoId||c.dono_id===donoId)&&(!tenantId||c.tenant_id===tenantId)&&(!endereco||c.endereco===endereco));
}
async function senhaDaCaixa(caixa: Caixa, mapa: Record<string, string>): Promise<string> {
  const linhas = await consultar('segredos_email?select=senha_cifrada&caixa_id=eq.' + caixa.id);
  const guardada = (linhas[0] || {}).senha_cifrada || '';
  if (guardada && CHAVE_MESTRA) {
    try {
      return await decifrar(guardada);
    } catch (_e) {
      /* Chave-mestra trocada, ou linha adulterada. Cair no mapa seria pior do
         que falhar: a pessoa continuaria vendo "ok" sem entender que a senha
         que ela guardou parou de valer. */
      throw new Error('a senha guardada não pôde ser lida; guarde-a de novo na tela "Minha caixa"');
    }
  }
  if(caixa.finder_id)return ''; // sem fallback de credencial compartilhada
  return mapa[String(caixa.endereco || '').toLowerCase()] || mapa[caixa.endereco] || '';
}

async function gravarSegredo(caixaId: string, cifrada: string): Promise<boolean> {
  const r = await fetch(URL_SUPABASE + '/rest/v1/segredos_email?on_conflict=caixa_id', {
    method: 'POST',
    headers: {
      apikey: SERVICE, authorization: 'Bearer ' + SERVICE,
      'content-type': 'application/json',
      prefer: 'resolution=merge-duplicates,return=minimal'
    },
    body: JSON.stringify([{ caixa_id: caixaId, senha_cifrada: cifrada, atualizado_em: new Date().toISOString() }])
  });
  if (!r.ok) console.error('gravar segredo falhou', r.status, await r.text().catch(() => ''));
  return r.ok;
}

async function apagarSegredo(caixaId: string): Promise<void> {
  await fetch(URL_SUPABASE + '/rest/v1/segredos_email?caixa_id=eq.' + caixaId, {
    method: 'DELETE',
    headers: { apikey: SERVICE, authorization: 'Bearer ' + SERVICE, prefer: 'return=minimal' }
  });
}

/* ---------------- conversa de linha sobre TLS ----------------

   IMAP e SMTP são os dois um diálogo de linhas terminadas em CRLF. O que muda
   é a gramática. Isto aqui é o encanamento comum: escrever uma linha, ler até
   achar o que se espera, e nunca ficar esperando para sempre. */
class Conversa {
  private conexao: Deno.TlsConn;
  private leitor: ReadableStreamDefaultReader<Uint8Array>;
  /* O acumulado como texto latin-1, e não como bytes: aqui ainda não se sabe o
     charset de nada, e decodificar como UTF-8 cedo demais corromperia o corpo
     antes de o MIME dizer como lê-lo. Um byte é um caractere, sempre; o
     mime.ts decodifica depois, com a informação certa. */
  private buffer = '';
  private fimDoTempo: number;

  constructor(conexao: Deno.TlsConn, segundos = 30) {
    this.conexao = conexao;
    this.leitor = conexao.readable.getReader();
    this.fimDoTempo = Date.now() + segundos * 1000;
  }

  async escrever(texto: string): Promise<void> {
    const w = this.conexao.writable.getWriter();
    try { await w.write(new TextEncoder().encode(texto)); } finally { w.releaseLock(); }
  }

  /* Lê mais bytes do socket. O prazo existe porque servidor de e-mail que para
     de responder no meio deixaria a função presa até o tempo da plataforma
     acabar — e aí a caixa inteira falharia sem motivo escrito. */
  private async mais(): Promise<boolean> {
    if (Date.now() > this.fimDoTempo) throw new Error('o servidor demorou demais');
    const { value, done } = await this.leitor.read();
    if (done || !value) return false;
    /* Em pedaços: fromCharCode com um array de megabytes estoura a pilha. */
    for (let i = 0; i < value.length; i += 8192) {
      this.buffer += String.fromCharCode(...value.subarray(i, i + 8192));
    }
    return true;
  }

  /* Só o fim do que chegou. A linha que encerra a resposta é sempre a última,
     e reexaminar a caixa inteira a cada pedaço de 8 KB transformaria a leitura
     de mil mensagens em trabalho quadrático — a função estouraria o tempo com
     o servidor respondendo normalmente. O corte cai depois de uma quebra de
     linha para o `^` das expressões continuar significando começo de linha de
     verdade. */
  private cauda(): string {
    if (this.buffer.length <= 16384) return this.buffer;
    const corte = this.buffer.indexOf('\n', this.buffer.length - 16384);
    return corte < 0 ? '' : this.buffer.slice(corte + 1);
  }

  async lerAte(pronto: (texto: string) => boolean): Promise<string> {
    while (!pronto(this.cauda())) {
      if (!(await this.mais())) break;
    }
    const t = this.buffer;
    this.buffer = '';
    return t;
  }

  fechar() {
    try { this.leitor.releaseLock(); } catch (_e) { /* já solto */ }
    try { this.conexao.close(); } catch (_e) { /* já fechada */ }
  }
}

/* Cabeçalho não aceita quebra de linha: quem conseguisse pôr um \r\n no
   assunto ou no destinatário escreveria cabeçalhos próprios na mensagem — o
   jeito clássico de transformar um formulário de contato em disparador de
   spam. Aqui os valores vêm do banco do próprio cliente, mas a regra vale
   igual: nada do que veio de fora atravessa uma quebra de linha. */
function umaLinha(valor: unknown): string {
  return String(valor == null ? '' : valor).replace(/[\r\n]+/g, ' ').trim();
}

/* INTERNALDATE vem como "18-Sep-2026 14:22:01 +0000". Os traços no meio da
   data não são padrão em lugar nenhum, e `new Date` de texto que ele não
   entende devolve NaN — que viraria exceção na hora de gravar e derrubaria a
   caixa inteira por causa de um formato de data. */
function dataDoServidor(valor?: string): string {
  if (!valor) return '';
  return dataISO(valor.replace(/^(\d{1,2})-(\w{3})-(\d{4})/, '$1 $2 $3'));
}

/* ---------------- IMAP ----------------

   Só o necessário: entrar, escolher a pasta, baixar o que é novo. Nada de
   marcar como lido (BODY.PEEK), nada de apagar, nada de mover. Esta função lê
   a caixa do vendedor e não mexe nela — se ela mexesse, um defeito aqui
   estragaria a caixa de e-mail de alguém, e isso não se desfaz. */
/* Entrar na caixa e escolher a pasta. Tudo o que se faz por IMAP começa
   assim, então isto é o começo compartilhado — e a duplicata que existia aqui
   foi o que deixou o teste de senha mandar um comando inválido sem ninguém
   notar. `fazer` recebe a função de comando e faz o resto. */
async function naCaixa<T>(
  caixa: Caixa, senha: string, segundos: number,
  fazer: (comando: (passo: string, linha: string) => Promise<string>) => Promise<T>
): Promise<T> {
  const servidor = caixa.imap_servidor || SERVIDORES[caixa.provedor]?.imap || '';
  if (!servidor) throw new Error('não sei o servidor de entrada desta caixa');

  const conexao = await Deno.connectTls({ hostname: servidor, port: caixa.imap_porta || 993 });
  const c = new Conversa(conexao, segundos);

  try {
    await c.lerAte((t) => /^\* OK/m.test(t));

    /* A marca de cada comando é sorteada na conexão. Ela é o que diz "a
       resposta acabou", e corpo de e-mail é texto arbitrário: com marcas fixas
       (a1, a2, a3), bastaria alguém mandar uma mensagem contendo uma linha
       "a3 OK" para a leitura parar no meio e o resto da caixa virar lixo. Com
       seis caracteres sorteados, ninguém tem como escrever a marca de hoje. */
    const sorteio = 'x' + Math.random().toString(36).slice(2, 8);
    const comando = async (passo: string, linha: string) => {
      const marca = sorteio + passo;
      await c.escrever(marca + ' ' + linha + '\r\n');
      const re = new RegExp('^' + marca + ' (OK|NO|BAD)', 'm');
      const resposta = await c.lerAte((t) => re.test(t));
      const m = re.exec(resposta);
      if (!m || m[1] !== 'OK') {
        /* A mensagem do servidor entra, a senha nunca. */
        const motivo = (new RegExp('^' + marca + ' (?:NO|BAD) (.*)$', 'm').exec(resposta) || [])[1] || '';
        throw new Error(motivo.slice(0, 160) || 'o servidor recusou ' + linha.split(' ')[0]);
      }
      return resposta;
    };

    /* A senha vai entre aspas porque senha de aplicativo do Google não tem
       caracteres especiais, mas caixa de servidor próprio tem. */
    await comando('1', 'LOGIN "' + caixa.endereco.replace(/"/g, '') + '" "' + senha.replace(/"/g, '\\"') + '"');

    /* Quem escolhe a pasta é quem chamou, porque agora é mais de uma: entrar
       na caixa e escolher onde ler deixaram de ser a mesma coisa. */
    const saida = await fazer(comando);
    await c.escrever(sorteio + '9 LOGOUT\r\n');
    return saida;
  } finally {
    c.fechar();
  }
}

/* Perguntar ao servidor onde ficam os enviados. Devolve '' quando ele não
   sabe dizer — e aí a caixa segue lendo o que já lia, que é melhor do que
   chutar uma pasta e acabar lendo a Lixeira de alguém. */
async function acharEnviados(
  comando: (passo: string, linha: string) => Promise<string>, passo: () => string
): Promise<string> {
  let resposta = '';
  try {
    resposta = await comando(passo(), 'LIST (SPECIAL-USE) "" "*"');
  } catch { resposta = ''; }

  let pastas = pastasDaResposta(resposta);
  if (!pastas.length) {
    /* Servidor antigo não entende SPECIAL-USE e recusa a linha inteira. O
       LIST sem adorno todo servidor entende, desde sempre. */
    try {
      resposta = await comando(passo(), 'LIST "" "*"');
    } catch { return ''; }
    pastas = pastasDaResposta(resposta);
  }
  return enviadosEntre(pastas);
}

/* Escolher a pasta e trazer o UIDVALIDITY dela.

   UIDVALIDITY é o servidor dizendo "os UIDs desta pasta foram renumerados".
   Quando ele muda, continuar do número guardado lê mensagem errada ou pula
   tudo em silêncio — que é o pior dos dois. */
async function selecionar(
  comando: (passo: string, linha: string) => Promise<string>, passo: string, pasta: string
): Promise<number> {
  const r = await comando(passo, 'SELECT "' + String(pasta).replace(/"/g, '') + '"');
  return parseInt((/\[UIDVALIDITY (\d+)\]/i.exec(r) || ['', '0'])[1] || '0', 10) || 0;
}

/* Quantas mensagens uma rodada traz, e quanto de cada uma.

   Os dois limites existem pelo mesmo motivo, e ele custou caro: a primeira
   leitura de uma caixa tem marca zero, então o comando era "me dê TUDO". Numa
   caixa de verdade isso é a correspondência de anos inteira chegando de uma
   vez, e a função morria com "Function failed due to not having enough
   compute resources" — que não diz nada sobre e-mail e manda procurar no
   lugar errado.

   25 por rodada, com o agendador de 5 em 5 minutos, drena uma caixa antiga
   sozinho: cada rodada avança a marca, e a seguinte continua de onde parou.
   E 64 KB por mensagem é de sobra para o que o IAD guarda — só o texto, sem
   anexo e sem imagem. Anexo de 30 MB não entra na memória por acidente.

   As 25 agora são da RODADA, não da pasta: duas pastas não podem dobrar o
   peso de uma leitura, senão a conta de compute que já estourou uma vez
   estoura de novo. Elas se dividem o orçamento, e o que uma não gasta sobra
   para a seguinte. */
const POR_RODADA = 25;
const BYTES_POR_MENSAGEM = 65536;

/* Uma pasta: escolhe, pergunta o que há de novo, baixa até a cota. */
async function lerPasta(
  comando: (passo: string, linha: string) => Promise<string>, passo: () => string,
  pasta: string, marca: Marca, cota: number
): Promise<{ mensagens: any[]; marca: Marca; restantes: number }> {
  const mensagens: any[] = [];
  const validade = await selecionar(comando, passo(), pasta);

  /* Renumerou: a pasta recomeça como se fosse a primeira vez — as mais
     recentes, e o arquivo antigo fica no servidor, onde sempre esteve. */
  const desdeUid = recomecarDe(marca, validade);
  let maiorUid = desdeUid;
  let restantes = 0;

  /* Primeiro PERGUNTAR quais existem, e só depois buscar as escolhidas.

     SEARCH devolve só números — uma caixa com dez mil mensagens responde uns
     70 KB. É o que torna possível limitar: com `UID FETCH n:*` não há como
     pedir "as 25 primeiras", porque quem decide quantas vêm é o servidor.

     O teto é o que cabe num UID: 32 bits. Acima disso o servidor não recusa a
     busca, recusa a LINHA — e a mensagem que volta não fala de UID nenhum. */
  const desde = Math.min(desdeUid + 1, 4294967295);
  const achados = await comando(passo(), 'UID SEARCH UID ' + desde + ':*');

  const todos = ((/^\* SEARCH([ \d]*)/m.exec(achados) || [])[1] || '')
    .trim().split(/\s+/).map(Number)
    .filter((u) => u > desdeUid)
    .sort((a, b) => a - b);

  /* A PRIMEIRA leitura de uma pasta é diferente das outras, e essa diferença
     é uma decisão de produto, não um detalhe:

       primeira vez  → as mais RECENTES, e o resto do arquivo fica para trás
                       de propósito.
       daí em diante → as mais antigas primeiro, para a marca avançar sempre e
                       um atraso ser drenado em ordem.

     Trazer dez anos de caixa de 25 em 25 levaria meses, e ninguém precisa
     disso: o que move uma negociação é o que foi escrito nas últimas semanas.
     O histórico continua no Gmail, onde sempre esteve. */
  const primeiraVez = !desdeUid;
  const desta = primeiraVez ? todos.slice(-cota) : todos.slice(0, cota);
  restantes = primeiraVez ? 0 : todos.length - desta.length;
  if (!desta.length) return { mensagens, marca: { uid: maiorUid, validade }, restantes };

  /* `<0.65536>` é o pedaço que se quer de cada mensagem: do byte zero em
     diante, no máximo isso. O servidor manda só esse pedaço. */
  const bruto = await comando(passo(), 'UID FETCH ' + desta.join(',') +
    ' (UID INTERNALDATE BODY.PEEK[]<0.' + BYTES_POR_MENSAGEM + '>)');

  /* Cada item vem como `* N FETCH (UID u INTERNALDATE "..." BODY[]<0> {n}`
     seguido de exatamente `n` bytes. É o tamanho que manda: procurar o fim
     por texto quebraria em qualquer mensagem que contivesse `)` — ou seja, em
     quase todas. O `<0>` só aparece quando se pede um pedaço. */
  const re = /\* \d+ FETCH \(([^)]*?)BODY\[\](?:<\d+>)? \{(\d+)\}\r?\n/g;
  let achado: RegExpExecArray | null;
  while ((achado = re.exec(bruto)) !== null) {
    const meta = achado[1] || '';
    const tamanho = parseInt(achado[2] || '0', 10);
    const inicio = achado.index + achado[0].length;
    /* Pular o corpo ANTES de qualquer decisão sobre a mensagem. Se a busca
       continuasse de onde o cabeçalho acabou, o texto do e-mail entraria na
       varredura e um `* 2 FETCH (` escrito dentro dele seria lido como
       mensagem — o que acontece sozinho em qualquer conversa sobre e-mail. */
    re.lastIndex = inicio + tamanho;
    const cru = bruto.slice(inicio, inicio + tamanho);

    const uid = parseInt((/UID (\d+)/.exec(meta) || ['', '0'])[1] || '0', 10) || 0;
    if (uid <= desdeUid) continue;
    if (uid > maiorUid) maiorUid = uid;

    const bytes = new Uint8Array(cru.length);
    for (let i = 0; i < cru.length; i++) bytes[i] = cru.charCodeAt(i) & 0xff;
    const texto = new TextDecoder('latin1').decode(bytes);

    const m = lerMensagem(texto, dataDoServidor((/INTERNALDATE "([^"]+)"/.exec(meta) || [])[1]));
    if (!m.id) continue;   /* sem Message-ID não há chave e não há dedução */
    mensagens.push({ ...m, uid });
  }

  return { mensagens, marca: { uid: maiorUid, validade }, restantes };
}

/* Só provar que a senha abre a caixa. Entra, escolhe a primeira pasta, sai.

   Antes isto chamava a leitura com `ultimo_uid` no máximo que um número
   seguro comporta, para não baixar nada — e aí o comando saía como
   `UID FETCH 9007199254740992:*`. UID de IMAP cabe em 32 bits, e o Gmail
   respondia "Could not parse command": a senha estava certa e o app dizia que
   não. Testar não é ler com um truque; é um comando a menos. */
async function testarCaixa(caixa: Caixa, senha: string): Promise<void> {
  await naCaixa(caixa, senha, 30, async (comando) => {
    await selecionar(comando, '2', pastasDaCaixa(caixa)[0]);
  });
}

async function lerCaixa(caixa: Caixa, senha: string): Promise<{
  mensagens: any[]; marcas: Record<string, Marca>; restantes: number;
  enviados: string; lidas: string[];
}> {
  const mensagens: any[] = [];
  const marcas = marcasDaCaixa(caixa);
  let restantes = 0;
  let enviados = '';
  const lidas: string[] = [];

  await naCaixa(caixa, senha, 50, async (comando) => {
    /* A marca de cada comando precisa ser NOVA a cada comando. Com um número
       fixo por etapa, duas pastas mandariam dois `SELECT` com a mesma marca
       na mesma conexão, e a resposta da primeira serviria de resposta para a
       segunda: a leitura continuaria achando que deu certo. */
    let n = 10;
    const passo = () => String(n++);

    const pedidas = pastasDaCaixa(caixa);

    /* Se a caixa ainda não sabe onde ficam os enviados, pergunta — uma vez.
       Depois o nome fica gravado em `pastas` e esta volta não se repete. */
    if (!pedidas.filter(ehDeEnviados).length) {
      enviados = await acharEnviados(comando, passo);
      if (enviados) pedidas.push(enviados);
    }

    let orcamento = POR_RODADA;
    let faltam = pedidas.length;

    for (const pasta of pedidas) {
      /* A cota se divide pelas pastas que ainda faltam, e o que uma não gasta
         sobra para a seguinte. Dar 25 a cada uma dobraria o peso da rodada; dar
         12 fixos deixaria metade do orçamento no chão quando a INBOX está
         vazia. */
      const cota = Math.max(1, Math.ceil(orcamento / Math.max(1, faltam)));
      faltam--;
      try {
        const r = await lerPasta(comando, passo, pasta, marcas[pasta] || { uid: 0, validade: 0 }, cota);
        marcas[pasta] = r.marca;
        restantes += r.restantes;
        orcamento -= r.mensagens.length;
        for (const m of r.mensagens) mensagens.push(m);
        lidas.push(pasta);
      } catch (e) {
        /* Uma pasta que não abre não derruba as outras. Quem renomeou a pasta
           de enviados no Gmail continua recebendo a INBOX inteira, e o motivo
           fica no log em vez de virar "a caixa falhou". */
        console.error('pasta não lida:', pasta, String((e as Error).message || ''));
      }
      if (orcamento <= 0) break;
    }
  });

  return { mensagens, marcas, restantes, enviados, lidas };
}

/* ---------------- SMTP ----------------

   Porta 465, TLS desde o primeiro byte. A alternativa (587 com STARTTLS)
   começa a conversa em claro e depois negocia — mais código e uma janela a
   mais para errar. Gmail e Outlook aceitam as duas; aqui vale a simples. */
async function mandar(caixa: Caixa, senha: string, msg: any): Promise<void> {
  const servidor = caixa.smtp_servidor || SERVIDORES[caixa.provedor]?.smtp || '';
  if (!servidor) throw new Error('não sei o servidor de saída desta caixa');

  const conexao = await Deno.connectTls({ hostname: servidor, port: caixa.smtp_porta === 587 ? 587 : 465 });
  const c = new Conversa(conexao, 40);

  /* Resposta de SMTP pode ter várias linhas: as do meio vêm com traço
     (`250-SIZE`) e só a última com espaço (`250 HELP`). Parar na primeira
     deixaria o resto das linhas no socket, e elas apareceriam como resposta do
     comando seguinte — o erro que faz o envio falhar só em servidor que
     anuncia muita extensão. Por isso o espaço na expressão. */
  const fala = async (linha: string | null, esperado: string) => {
    if (linha !== null) await c.escrever(linha + '\r\n');
    const re = new RegExp('^' + esperado + ' ', 'm');
    const ruim = /^[45]\d\d /m;
    const r = await c.lerAte((t) => re.test(t) || ruim.test(t));
    if (!re.test(r)) {
      const erro = (/^[45]\d\d (.*)$/m.exec(r) || [])[1] || 'recusado';
      throw new Error(erro.slice(0, 160));
    }
    return r;
  };

  try {
    await fala(null, '220');
    await fala('EHLO iad', '250');
    await fala('AUTH LOGIN', '334');
    await fala(btoa(caixa.endereco), '334');
    await fala(btoa(senha), '235');
    await fala('MAIL FROM:<' + caixa.endereco + '>', '250');
    for (const destino of String(msg.para || '').split(',').map((x: string) => x.trim()).filter(Boolean)) {
      await fala('RCPT TO:<' + destino + '>', '250');
    }
    await fala('DATA', '354');
    await c.escrever(montar(caixa, msg) + '\r\n.\r\n');
    await fala(null, '250');
    // Após 250 o provedor aceitou DATA; falha no QUIT não invalida a entrega.
    try{await c.escrever('QUIT\r\n');}catch{/* conexão já fechada pelo servidor */}
  } finally {
    c.fechar();
  }
}

/* A mensagem, montada à mão.

   O Message-ID é o que o app já gerou e gravou — não se inventa outro aqui. É
   ele que a resposta do cliente devolve em In-Reply-To, e é por isso que ela
   volta amarrada à negociação sem ninguém adivinhar. Trocá-lo no envio
   quebraria justamente isso.

   O corpo vai em base64 porque SMTP tem limite de linha e uma linha com um
   ponto sozinho encerra a mensagem no meio. Base64 não tem linha longa nem
   ponto solto — e resolve o acento de graça. */
function montar(caixa: Caixa, msg: any): string {
  const nome = String(caixa.nome_exibicao || '').replace(/["\\]/g, '');
  const de = nome ? '=?UTF-8?B?' + btoa(unescape(encodeURIComponent(nome))) + '?= <' + caixa.endereco + '>'
    : caixa.endereco;
  const assunto = '=?UTF-8?B?' + btoa(unescape(encodeURIComponent(umaLinha(msg.assunto)))) + '?=';
  const corpo = btoa(unescape(encodeURIComponent(String(msg.corpo || '')))).replace(/(.{76})/g, '$1\r\n');

  const cabecalhos = [
    'From: ' + de,
    'To: ' + umaLinha(msg.para),
    'Subject: ' + assunto,
    'Message-ID: ' + umaLinha(msg.id),
    'Date: ' + new Date().toUTCString(),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64'
  ];
  if (msg.responde_a) {
    const respondeA = umaLinha(msg.responde_a);
    const thread = umaLinha(msg.thread);
    cabecalhos.push('In-Reply-To: ' + respondeA);
    /* References carrega a cadeia; sem ela o cliente de e-mail do outro lado
       abre uma conversa nova e a thread se parte em duas na caixa DELE. */
    cabecalhos.push('References: ' + (thread && thread !== respondeA
      ? thread + ' ' + respondeA : respondeA));
  }
  return cabecalhos.join('\r\n') + '\r\n\r\n' + corpo;
}

/* ---------------- a rodada ---------------- */
async function rodar(donoId?: string, tenantId?: string): Promise<Record<string, unknown>> {
  const mapa = senhas();
  const caixas=await caixasAtivas(donoId,tenantId);

  const relatorio: Record<string, unknown>[] = [];

  for (const caixa of caixas) {
    let senha = '';
    try {
      senha = await senhaDaCaixa(caixa, mapa);
    } catch (e) {
      const motivo = String((e as Error).message || 'falhou').slice(0, 300);
      await alterar('caixas_email?id=eq.' + caixa.id, { estado: 'erro', erro: motivo });
      relatorio.push({ caixa: caixa.endereco, erro: motivo });
      continue;
    }
    if (!senha) {
      await alterar('caixas_email?id=eq.' + caixa.id,
        { estado: 'sem-credencial',
          erro: 'Falta a senha de aplicativo desta caixa. Abra "Minha caixa" e guarde-a.' });
      relatorio.push({ caixa: caixa.endereco, erro: 'sem credencial' });
      continue;
    }

    const linha: Record<string, unknown> = { caixa: caixa.endereco, recebidos: 0, enviados: 0 };

    /* Receber e enviar são independentes de propósito: IMAP fora do ar não
       pode impedir a resposta que o vendedor já escreveu de sair. */
    try {
      const { mensagens, marcas, restantes, enviados, lidas } = await lerCaixa(caixa, senha);
      if (restantes) linha.faltam = restantes;
      if (lidas.length) linha.pastas = lidas.join(', ');
      if (enviados) linha.achouEnviados = enviados;
      if (mensagens.length) {
        linha.recebidos = await gravarEmails(caixa.id,mensagens.map((m) => ({
          id: m.id, tenant_id: caixa.tenant_id, dono_id: caixa.dono_id, caixa: caixa.endereco,
          direcao: enderecoIgual(m.de, caixa.endereco) ? 'saida' : 'entrada',
          de: m.de, de_nome: m.deNome, para: m.para, copia: m.copia,
          assunto: m.assunto, corpo: m.corpo, thread: m.thread, responde_a: m.respondeA,
          enviada_em: m.quando || new Date().toISOString(), estado: 'recebida'
        })));
      }
      const campos: Record<string, unknown> = {
        estado: 'ok', erro: '', ultima_leitura: new Date().toISOString(), marcas
      };
      /* `ultimo_uid` continua sendo o da primeira pasta. Ele não manda mais em
         nada — quem manda são as marcas — mas é dele que uma caixa migrada
         recomeça, e zerá-lo aqui faria qualquer volta atrás rebaixar a leitura
         para "primeira vez" e repetir as 25 últimas. */
      const daPrimeira = marcas[pastasDaCaixa(caixa)[0]];
      if (daPrimeira && daPrimeira.uid > (Number(caixa.ultimo_uid) || 0)) {
        campos.ultimo_uid = daPrimeira.uid;
      }
      /* A pasta descoberta fica GRAVADA, e isso é metade do valor da
         descoberta: na próxima rodada não há LIST nenhum, e a pessoa vê na
         tela de que pastas o IAD lê — e pode corrigir se o servidor dela
         chamar a pasta de outra coisa.

         Só que ela só é gravada se tiver sido LIDA de verdade. Gravar o nome
         de uma pasta que o SELECT recusou trancaria o defeito para sempre: o
         nome passaria a contar como "já tem enviados", a descoberta nunca mais
         rodaria, e o erro ficaria só no log — a pessoa veria a pasta escrita na
         tela e nenhuma mensagem chegando dela. Sem gravar, a descoberta se
         repete na rodada seguinte e a tela continua dizendo
         "sem os enviados", que é a verdade. */
      if (enviados && lidas.indexOf(enviados) !== -1) {
        campos.pastas = pastasDaCaixa(caixa).concat([enviados]).join(',');
      }
      await alterar('caixas_email?id=eq.' + caixa.id, campos);
    } catch (e) {
      const motivo = String((e as Error).message || 'falhou').slice(0, 300);
      linha.erroAoReceber = motivo;
      await alterar('caixas_email?id=eq.' + caixa.id, { estado: 'erro', erro: motivo });
    }

    if (caixa.envia !== false) {
      // Fila exige dono/empresa/caixa; mensagens legadas sem dono devem ser conciliadas antes do deploy.
      const fila = await consultar('emails?select=*&estado=eq.fila' +
        escopoFila(caixa) + (caixa.finder_id?'&envio_reivindicado_em=is.null':'') + '&order=enviada_em.asc&limit=20');
      for (const msg of fila) {
        if (!mensagemDaCaixa(msg, caixa)) continue;
        if(caixa.finder_id){
          try{const r=await fetch(URL_SUPABASE+'/rest/v1/rpc/iad_email_finder_claim',{method:'POST',headers:{apikey:SERVICE,authorization:'Bearer '+SERVICE,'content-type':'application/json'},body:JSON.stringify({p_caixa:caixa.id,p_id:msg.id}),signal:AbortSignal.timeout(10000)});if(!r.ok){linha.erroAoEnviar='Não foi possível confirmar autorização de envio.';continue;}if(await r.json()!==true)continue;}catch{linha.erroAoEnviar='Não foi possível confirmar autorização de envio.';continue;}
        }
        let erroEnvio='';
        try{await mandar(caixa,senha,msg);}catch(e){erroEnvio=String((e as Error).message||'falhou').slice(0,300);}
        // Não confundir falha de confirmação no banco com recusa de SMTP.
        try{
          const confirmado=await alterar('emails?id=eq.'+encodeURIComponent(msg.id)+escopoFila(caixa)+'&estado=eq.fila',
            erroEnvio?{estado:'erro',erro:erroEnvio}:{estado:'enviada',erro:'',enviada_em:new Date().toISOString()},!!caixa.finder_id);
          if(!confirmado)linha.erroAoEnviar='Resultado de envio não confirmado no banco. Não reenviar sem conciliar.';
          else if(erroEnvio)linha.erroAoEnviar=erroEnvio;
          else linha.enviados=(linha.enviados as number)+1;
        }catch{linha.erroAoEnviar='Resultado de envio não confirmado no banco. Não reenviar sem conciliar.';}
      }
    }

    relatorio.push(linha);
  }

  return { ok: true, versao: VERSAO_DA_FUNCAO, caixas: relatorio };
}

/* ---------------- guardar a senha de uma caixa ----------------

   Esta é a razão de a função aceitar mais de uma ação. Sem ela, a senha de
   cada vendedor teria de ser digitada no painel do Supabase por quem o
   administra — ou seja, a Rosa teria de MANDAR a senha dela para alguém. Uma
   senha que viaja por mensagem já está queimada, por melhor que seja o cofre
   do outro lado.

   Aqui ela faz uma viagem só: do computador dela para este servidor, por TLS,
   e sai cifrada para o banco. Ninguém no meio, e nada guardado no navegador.

   A senha é TESTADA antes de ser guardada. Guardar sem testar empurraria a
   descoberta do erro de digitação para a próxima rodada automática, que
   acontece sem ninguém olhando — e aí a pessoa só descobriria pela ausência
   de e-mails, que é o sintoma mais difícil de notar que existe. */
async function guardarSenha(donoId: string, endereco: string, senha: string, tenantId?: string): Promise<Record<string, unknown>> {
  if (!CHAVE_MESTRA) {
    return { erro: 'o servidor está sem a EMAIL_CHAVE_MESTRA; quem administra precisa criá-la uma vez' };
  }
  if (!senha) return { erro: 'a senha veio vazia' };

  const caixas=await caixasAtivas(donoId,tenantId,endereco.toLowerCase());
  const caixa = caixas[0];
  /* Só as caixas de quem chamou: o filtro por dono_id é o que impede alguém
     de gravar uma senha na caixa de outra pessoa — ou de descobrir, pela
     resposta, que aquela caixa existe. */
  if (!caixa) return { erro: 'não achei esta caixa entre as suas' };

  try {
    await testarCaixa(caixa, senha);
  } catch (e) {
    const motivo = String((e as Error).message || 'falhou').slice(0, 300);
    await alterar('caixas_email?id=eq.' + caixa.id, { estado: 'erro', erro: motivo });
    return { erro: motivo };
  }

  if(!(await caixasAtivas(donoId,tenantId,endereco.toLowerCase())).some(c=>c.id===caixa.id))return {erro:'Acesso à caixa revogado.'};
  if (!(await gravarSegredo(caixa.id, await cifrar(senha)))) {
    return { erro: 'a senha foi aceita pela caixa, mas não consegui guardá-la' };
  }
  await alterar('caixas_email?id=eq.' + caixa.id,
    { estado: 'ok', erro: '', senha_em: new Date().toISOString() });
  return { ok: true, caixa: caixa.endereco };
}

async function esquecerSenha(donoId: string, endereco: string, tenantId?: string): Promise<Record<string, unknown>> {
  const caixas=await caixasAtivas(donoId,tenantId,endereco.toLowerCase());
  const caixa = caixas[0];
  if (!caixa) return { erro: 'não achei esta caixa entre as suas' };
  await apagarSegredo(caixa.id);
  await alterar('caixas_email?id=eq.' + caixa.id,
    { estado: 'sem-credencial', erro: '', senha_em: null });
  return { ok: true, caixa: caixa.endereco };
}

function enderecoIgual(a: string, b: string): boolean {
  return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
}

/* ---------------- quem pode chamar ----------------

   Duas portas, e nenhuma aberta:

     gente logada  → roda só as caixas dela.
     o agendador   → com o segredo EMAIL_SEGREDO_CRON, roda todas.

   Sem prova nenhuma não roda. Um endereço público que lê caixa de e-mail a
   pedido de qualquer um seria o convite para alguém de fora mandar a função
   trabalhar — e, no limite, para descobrir quais endereços existem. */
async function quemChamou(req: Request): Promise<EscopoEmail> {
  if (SEGREDO_CRON && req.headers.get('x-cron') === SEGREDO_CRON) return { ok: true };
  return autorizarEmail(URL_SUPABASE, ANON, req.headers.get('authorization') || '');
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ erro: 'método não suportado' }, 405);
  if (!URL_SUPABASE || !SERVICE) return json({ erro: 'a função está sem configuração de banco' }, 503);
  /* Nenhum dos dois caminhos de senha configurado: a função não teria como
     abrir caixa nenhuma, e dizer isso agora é melhor do que marcar todas as
     caixas como 'sem-credencial' e deixar a pessoa procurar. */
  if (!CHAVE_MESTRA && !Deno.env.get('EMAIL_SENHAS')) {
    return json({ erro: 'falta o segredo EMAIL_CHAVE_MESTRA' }, 503);
  }

  const quem = await quemChamou(req);
  if (!quem.ok) return json({ erro: quem.erro }, 401);

  const pedido = await req.json().catch(() => ({})) as Record<string, string>;
  const acao = String(pedido.acao || 'rodar');

  try {
    if (acao === 'guardar-senha' || acao === 'esquecer-senha') {
      /* Só gente logada mexe em senha. O agendador roda a caixa; ele não tem
         dono, e uma ação sem dono aqui seria uma ação sobre a caixa de
         qualquer um. */
      if (!quem.donoId) return json({ erro: 'esta ação é de quem está logado' }, 403);
      const endereco = String(pedido.endereco || '').trim().toLowerCase();
      if (!endereco) return json({ erro: 'falta o endereço da caixa' }, 400);

      const r = acao === 'guardar-senha'
        ? await guardarSenha(quem.donoId, endereco, String(pedido.senha || ''), quem.tenantId)
        : await esquecerSenha(quem.donoId, endereco, quem.tenantId);
      return json(r, r.erro ? 400 : 200);
    }
    return json(await rodar(quem.donoId, quem.tenantId));
  } catch (e) {
    console.error('a ação ' + acao + ' falhou', e);
    return json({ erro: String((e as Error).message || 'falhou') }, 500);
  }
});
