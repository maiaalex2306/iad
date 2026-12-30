# WhatsApp — o plano, passo a passo

O que este documento resolve: a conversa do vendedor com o cliente acontece no
WhatsApp e morre lá. O CRM não sabe que ela existiu, e o que o cliente disse —
que é a única coisa que move as oito decisões — fica num aparelho.

---

## Onde estamos — histórico de 19/09/2026

**Atualização técnica de 17/12/2026:** backend WhatsApp v17 e migração `20261217150231` publicados. Ingresso assinado por WABA e número verificados, retenção privada e gravação em lote. Não há números cadastrados em produção na verificação desta data; o estado externo da Meta não foi revalidado. Consultar `docs/ETAPA01-WHATSAPP-INGRESSO.md`.

Esta seção existe porque o documento dizia "nada aqui foi executado ainda"
muito depois de metade ter sido executada. Plano que não sabe o que já
aconteceu faz refazer passo pronto, e refazer passo pronto é o jeito mais
rápido de perder a confiança no plano. **Atualize isto junto com o que fizer.**

| Passo | Situação |
|---|---|
| App criado no portfólio da ACP ("IaD CrM") | ✅ feito |
| Banco: `nuvem/whatsapp.sql` rodado, tabelas e RLS de pé | ✅ feito |
| Os quatro segredos da função | ✅ feito (07 e 11/09) |
| Função `whatsapp` publicada | ✅ feito |
| **Verify JWT desligado** | ✅ feito |
| Webhook: URL de callback e token preenchidos | ✅ feito |
| Campos `messages`, `smb_message_echoes`, `history` assinados | ✅ feito |
| Teste do painel disparado contra a função | ✅ feito |
| Verificação do portfólio empresarial | ❌ **reprovada em 19/09** — três pendências de documento, abaixo |
| **Registro como Provedor de Tecnologia** | ⬜ o próximo passo |
| Publicar o app (sair de "Em desenvolvimento") | ⬜ falta |
| Conectar o número (Embedded Signup + Coexistence) | ⬜ falta — é o último |
| Cadastrar o `phone_number_id` em `whatsapp_numeros` | ⬜ falta — só depois de conectar |

Em resumo: **o lado de cá está pronto e provado.** O que falta é tudo na Meta,
e nesta ordem — Provedor de Tecnologia, verificação aprovada, app publicado, e
só então o número.

### A reprovação de 19/09, e o que ela pede

A Meta recusou **três coisas**, e nenhuma é técnica. Razão social da empresa:
**A C MAIA TECNOLOGIA**.

| O que foi recusado | O que a Meta quer ver |
| --- | --- |
| documento do **endereço** | razão social **+** `AVENIDA CIDADE JARDIM, 2700 53A, SÃO JOSÉ DOS CAMPOS, SÃO PAULO 12233002` no mesmo papel |
| documento do **telefone** | razão social **+** `+55 11 93240-4888` no mesmo papel |
| o **site** | a razão social escrita no próprio site |

**Os tipos que a Meta aceita** (a lista é curta e fechada): contrato ou estatuto
social, licença ou alvará de funcionamento, extrato bancário, resumo de
transações, carta do banco, ou conta de serviço público — água, gás, energia,
telefone.

**Cartão CNPJ não está nessa lista.** É o documento que todo mundo manda
primeiro no Brasil, e é provavelmente o que foi recusado das duas vezes.

**Um documento pode resolver os dois primeiros**: uma conta de telefone da
linha, em nome da empresa, no endereço certo, traz razão social, endereço e
número no mesmo papel. Extrato bancário PJ resolve o endereço, mas raramente
traz telefone.

**A armadilha que reprova de novo:** *"as informações devem ser inseridas
exatamente como aparecem no documento"*. Se o documento diz
`AV. CIDADE JARDIM, 2700, SALA 53A` e o formulário diz
`AVENIDA CIDADE JARDIM, 2700 53A`, é outro endereço para quem confere. Copiar
do documento, caractere a caractere, inclusive as abreviações.

Enquanto o app estiver "Em desenvolvimento", a própria Meta avisa na tela de
Webhooks que só chegam webhooks de teste: conversa real não entra, nem de
administrador, nem de testador.

---

## 1. O caminho escolhido

**Coexistence**, da própria Meta. O mesmo número funciona no aplicativo
WhatsApp Business e na Cloud API ao mesmo tempo.

Isso importa por três razões:

- **O vendedor não muda de hábito.** Continua conversando pelo celular dele.
- **As mensagens que ELE manda também entram**, num evento chamado
  `smb_message_echoes`. Sem isso o CRM veria metade do diálogo.
- **O histórico entra junto**: até 6 meses de conversas individuais e 2 semanas
  de mídia, num evento `history` enviado uma vez só, logo depois da conexão.

O caminho descartado são as bibliotecas que automatizam o WhatsApp Web.
Funcionam até o dia em que o número é banido, sem aviso e sem recurso. Para um
produto que se vende, com o número do cliente dentro, não serve.

## 2. A ordem importa, e por um motivo só

O evento `history` chega **uma vez**, nos minutos seguintes à conexão do
número. Se a função não estiver publicada e correta naquele instante, os 6
meses de histórico se perdem e não voltam.

Por isso conectar o número é o **último** passo, nunca o primeiro.

---

## Fase 0 — Meta

Feita por você, no painel da Meta. Não envolve código.

### As duas decisões, tomadas em 15/09/2026

Estão escritas aqui porque são caras de refazer e fáceis de esquecer.

**Quem é o dono do app: a ACP.** A ACP opera o IAD para a Bio Water Care.
Então é **um app só**, no portfólio empresarial da ACP, atendendo as duas
empresas — e não um app por empresa.

Isso funciona porque o isolamento não depende da Meta: cada número conectado
vira uma linha em `whatsapp_numeros` apontando para a empresa dona, e o RLS
faz o resto. Uma linha para o número da Bio Water Care, outra para o da ACP;
a conversa de uma nunca aparece na carteira da outra. O que se ganha é tempo:
verifica-se **um** portfólio, uma vez, em vez de dois.

O que se aceita em troca: perante a Meta, quem responde pelo app é a ACP. Se
um dia a Bio Water Care precisar de portfólio próprio, a separação exige
refazer a conexão do número — e refazer a conexão significa perder o histórico
de 6 meses, que só é enviado uma vez.

**Qual trilha: Tech Provider com Coexistence.** O assistente da Meta oferece
duas, e a que ele abre por padrão não é a nossa:

| | Integrar com API | Tech Provider + Coexistence |
|---|---|---|
| O número | migra para a API | continua no celular, funcionando |
| Histórico | não vem | 6 meses, uma vez só |
| Quem atende | só o sistema | celular e sistema, juntos |
| Exige | nada além do app | registro como Provedor de Tecnologia |

Escolhemos a segunda. O vendedor continua atendendo pelo WhatsApp do celular
dele, como sempre fez, e o CRM enxerga a conversa — inclusive o que ele mesmo
escreveu, pelo evento `smb_message_echoes`. A primeira trilha tiraria o número
do celular, que é o oposto do que este projeto quer.

**Cuidado com o atalho:** a tela "Visão geral" do caso de uso WhatsApp abre com
a trilha "Integrar com API" selecionada e três etapas de 30 minutos. Seguir
por ali conecta o número pela via errada. A nossa porta é
**"Torne-se um parceiro" → "Torne-se um Provedor de Tecnologia"**, no menu da
esquerda.

### Onde clicar

| O quê | Onde |
|---|---|
| Portfólio empresarial, e a verificação dele | <https://business.facebook.com/settings> — a verificação fica no Centro de Segurança |
| Lista de apps, criar app | <https://developers.facebook.com/apps> |
| App ID e App Secret | dentro do app → Configurações → Básico |
| Tech Provider | dentro do app → caso de uso WhatsApp → Torne-se um parceiro |
| Webhook e token de verificação | dentro do app → WhatsApp → Configuração |
| Pedir as permissões | dentro do app → Revisão do app → Permissões |
| O que a Meta está cobrando de você | menu de cima → **Ações necessárias** |

A Meta renomeia esses menus com frequência. Os domínios são estáveis; os nomes
internos mudam de tradução e de lugar. Procure pela função, não pelo nome.

### A lista

1. Conta **Meta Business** — portfólio da **ACP**.
2. Criar um aplicativo com o produto **WhatsApp**. *(feito: "IaD CrM")*
3. Registrar-se como **Tech Provider**. O Coexistence roda dentro do Embedded
   Signup, e o Embedded Signup exige Tech Provider ou Solution Partner. Não dá
   para começar sem e virar depois sem refazer a conexão.
4. Guardar três coisas: o **App ID**, o **App Secret** e o **token de
   verificação** que você mesmo inventa para o webhook.
5. **Verificar o portfólio empresarial.** A Meta exige isso antes de mandar o
   app para análise ou acessar dados de gente de fora da sua empresa — que é
   exatamente o que uma conversa de cliente é. Leva dias, não minutos, e por
   isso é a primeira coisa a começar, não a última.
6. **Tirar o app do modo "Em desenvolvimento".** Nesse modo ele só enxerga
   dados de quem tem papel nele. Conversa de cliente real não entra enquanto
   ele não estiver ativo, e ativar depende dos passos 3 e 5.

O App Secret nunca entra no repositório nem no navegador. Ele vive como
segredo da Edge Function, pela mesma razão que a `service_role` e a chave da
IA vivem lá.

## Fase 1 — O banco

Duas tabelas. O isolamento por empresa fica aqui, não no aplicativo, como nas
outras nove.

```sql
-- Qual número pertence a qual empresa. É por aqui que o webhook descobre
-- para quem a mensagem vai, e é o que permite um número por cliente.
create table if not exists public.whatsapp_numeros (
  phone_number_id text primary key,      -- o id do número na Meta
  tenant_id       uuid not null references public.tenants(id) on delete cascade,
  waba_id         text default '',
  numero          text default '',
  nome            text default '',
  ativo           boolean default true,
  criado_em       timestamptz default now()
);

create table if not exists public.mensagens_whatsapp (
  id              text primary key,      -- o wamid da Meta, que já é único
  tenant_id       uuid not null references public.tenants(id) on delete cascade,
  phone_number_id text not null,
  telefone        text not null,         -- o outro lado, só dígitos
  telefone_curto  text not null,         -- últimos 8 dígitos, para casar
  direcao         text not null check (direcao in ('entrada', 'saida')),
  origem          text not null default 'api'
                  check (origem in ('api', 'celular', 'historico')),
  autor           text default '',
  texto           text default '',
  tipo            text default 'text',
  midia_url       text default '',
  enviada_em      timestamptz not null,
  contato_id      text,
  oportunidade_id text,
  lida            boolean default false,
  criado_em       timestamptz default now()
);

create index if not exists idx_msg_wa_casar
  on public.mensagens_whatsapp (tenant_id, telefone_curto, enviada_em desc);
```

`telefone_curto` existe porque o mesmo telefone chega escrito de quatro
jeitos: com 55, sem 55, com o 9 na frente, com zero de operadora. Os últimos 8
dígitos casam os quatro — o nono dígito entra ANTES deles.

Mas no aplicativo essa comparação é só a camada mais FRACA das três, e por um
motivo que cresce com a carteira: dois números de DDDs diferentes podem
terminar nos mesmos 8 dígitos. Em trinta contatos não acontece; em três mil,
acontece — e o estrago é a conversa de um cliente aparecendo embaixo do nome de
outro.

| camada | quando vale |
|---|---|
| o número inteiro | bate tudo, país incluído |
| mesmo DDD + mesmos 8 finais | o caso do nono dígito |
| só os 8 finais | palpite, e só vale se for o único |

Empate na camada fraca não vira escolha: vira pergunta, com os candidatos na
tela. A coluna no banco continua guardando os 8 finais porque ela é o índice —
serve para achar rápido, não para decidir.

Um número de fora nunca ganha o 55: onze dígitos só são um celular brasileiro
se o DDD existir E o terceiro dígito for 9. Sem essa conferência,
`1 415 555 0000` virava `55 1 415 555 0000`.

`origem` separa três coisas que se parecem e não são: o que passou pela API,
o que o vendedor mandou do celular, e o que veio na carga de histórico.

As políticas de acesso seguem o padrão das outras tabelas: cada empresa lê o
que é dela, administrador lê tudo. Quem **escreve** é a função, com a chave de
serviço, que não passa por RLS — e é por isso que ela precisa validar a
assinatura da Meta antes de gravar qualquer coisa.

## Fase 2 — A função `whatsapp`

Uma Edge Function, ao lado de `assistente` e `convite`. Ela faz quatro coisas.

**Responder a verificação.** A Meta manda um GET com `hub.challenge` e
`hub.verify_token`. Se o token bater com o segredo, devolve o challenge.

**Conferir a assinatura.** Todo POST vem com `X-Hub-Signature-256`, um HMAC do
corpo com o App Secret. Sem essa conferência, qualquer um que descubra o
endereço grava mensagem falsa no CRM de qualquer cliente. É a parte mais
importante da função.

**Descobrir de quem é.** O `phone_number_id` e o WABA (`entry.id`) do payload assinado precisam corresponder a um número ativo e empresa ativa em `whatsapp_numeros`. A RPC privada por permissão grava os lotes e retém mensagens sem vínculo confirmado em `iad_whatsapp_interno.pendencias`, sem atribuir empresa por suposição.

**Gravar, tratando três eventos:**

| evento | o que é | como grava |
|---|---|---|
| `messages` | o cliente escreveu | direção entrada, origem api |
| `smb_message_echoes` | o vendedor escreveu do celular | direção saída, origem celular |
| `history` | a carga dos 6 meses, uma vez | as duas direções, origem histórico |

Gravação idempotente pelo `wamid`. A Meta reentrega o webhook quando não
recebe 200 rápido, e sem isso a mesma mensagem entraria duas vezes — o mesmo
problema que o Linked Helper já nos deu.

### Publicar o servidor

A partir da v17, publicar os dois arquivos `nuvem/funcoes/whatsapp/index.ts` e `handler.ts`, após instalar `nuvem/sql/etapa01-whatsapp-ingresso.sql` no banco de destino e aprovar o workflow `Etapa 01 WhatsApp ingress`. O entrypoint é `index.ts`; manter Verify JWT desligado, pois a assinatura Meta é verificada no handler. Não publicar apenas o arquivo antigo nem alterar as credenciais Meta. O backend de produção já foi atualizado em 17/12/2026.

### Três segredos, e o Verify JWT desligado

Na função, em **Secrets**:

| segredo | o que é |
|---|---|
| `IAD_CHAVE_SECRETA` | a `service_role` do projeto, que ignora o RLS para gravar |
| `WA_TOKEN_VERIFICACAO` | o texto que você inventa e repete no painel da Meta |
| `WA_SEGREDO_APP` | o App Secret do aplicativo, com que a Meta assina cada POST |

`WA_TENANT_PADRAO` não é mais utilizado. Números sem vínculo confirmado são retidos privadamente para preservar inclusive o histórico inicial. Não atribuir mensagens a uma empresa até comprovar a propriedade do número e do WABA no processo oficial da Meta.

`SUPABASE_URL` já existe no ambiente. Segredo trocado só vale no deploy
seguinte: publique de novo depois de mexer.

E então, no painel da função → **Settings** → desligue **Verify JWT**.

Isto não é detalhe: **sem desligar, nada funciona, e o sintoma engana**. O
porteiro do Supabase exige um token de sessão antes de deixar o pedido chegar à
função. A Meta não tem sessão nenhuma no nosso projeto e nem deveria ter — ela
manda um POST assinado, que é outra forma de provar quem é. O porteiro recusa
com 401, a função nunca roda, e no painel da Meta a verificação do webhook
falha sem dizer por quê.

A segurança não afrouxa, muda de lugar: quem confere passa a ser a função, e
ela confere o que importa aqui — o HMAC do corpo com o App Secret, que o
porteiro do Supabase não sabe olhar.

## Fase 3 — Conectar o número

Só agora, e com a função já publicada e testada.

1. Apontar o webhook do aplicativo para a função:
   `https://drhonmdffhnwamwzynrs.supabase.co/functions/v1/whatsapp`, com o
   mesmo texto de `WA_TOKEN_VERIFICACAO` no campo de verificação, e assinar os
   campos `messages`, `smb_message_echoes` e `history`.
2. Rodar o Embedded Signup com o sub-fluxo de Coexistence.
3. O número precisa estar no WhatsApp Business versão 2.24.17 ou mais nova.
4. Confirmar o código no aparelho.
5. Nos minutos seguintes, conferir se o `history` chegou e quantas mensagens
   gravou. É a única chance.
6. Comprovar no painel Meta o `phone_number_id`, WABA e a empresa proprietária. O administrador cadastra o número, incluindo o WABA verificado. Não cadastrar a partir de suposição ou somente do número exibido.

```sql
insert into public.whatsapp_numeros (phone_number_id, waba_id, tenant_id, numero, nome)
values ('<id Meta confirmado>', '<WABA confirmado>', '<empresa confirmada>', '+55 ...', 'Comercial');
```

7. Conciliar mensagens retidas após verificar o vínculo, em sessão administrativa autorizada. Consultar apenas os metadados agregados:

```sql
select phone_number_id, waba_id, count(*) as pendencias
from iad_whatsapp_interno.pendencias
group by phone_number_id, waba_id;
```

Reprocessar os dados do par comprovado em lotes de até 500 pela RPC `iad_whatsapp_receber` em contexto de serviço autorizado. Conferir os registros gravados; a operação é idempotente. Não apagar pendências automaticamente. O processo de recuperação e a política de retenção serão incorporados à administração de conexões antes da ativação ampla de parceiros.

---

## Fase 4 — Dentro do CRM  ✅ feita

Construída em `src/whatsapp.js` (o casamento e o cache), com a tela em
`views.js` (`conversas`) e as ações em `app.js`. A regra que organiza tudo:

> Mensagem não é evidência. Evidência é o que o cliente decidiu, e quem diz
> que uma mensagem virou decisão é o vendedor, não o sistema.

### O casamento, em três degraus

Quando uma mensagem entra, o app tenta descobrir de quem ela é:

1. **O telefone bate com um contato.** A conversa é daquele contato e, por
   ele, daquela empresa.
2. **O contato está no grupo comprador de uma única negociação aberta.** A
   conversa também é daquela negociação.
3. **Nada bate.** A conversa fica em "Sem dono", com duas saídas: escolher um
   contato existente ou cadastrar um novo. O cadastro é o mesmo formulário de
   sempre, já com o telefone preenchido.

Se o contato estiver em duas negociações abertas, o app não escolhe. Pergunta.
Chutar aqui seria pendurar evidência no negócio errado.

### Onde aparece

- **Conversas**, seção no menu entre Tarefas e Revisão — a conversa é
  matéria-prima de tarefa, não relatório de semana. Lista por pessoa, com a
  última mensagem e quantas não lidas.
- **No cartão do pipeline**, uma tarja como a de tarefa atrasada, mas azul:
  "3 mensagens novas". Mesmo mecanismo, cor diferente — e as duas podem
  aparecer juntas, a dívida em cima, a notícia boa embaixo.
- **Em Hoje, no topo**, antes das tarefas: "Responderam no WhatsApp". Cliente
  que escreveu é a coisa mais quente do dia, e tem de ser a primeira da tela.

### O que a conversa vira

O vendedor abre a conversa, lê, e clica em **Registrar o que aconteceu**.

Isso cria uma tarefa **já concluída**, canal WhatsApp, com o texto da conversa
como relato, na data da última mensagem. Daí em diante é o caminho que já
existe: a IA lê, separa o que o CLIENTE fez, propõe as evidências com a força
de cada uma e relê as oito decisões.

Nada de novo no motor. A conversa entra pela porta que já está aberta.

**Por que não é automático.** "Bom dia, tudo bem?" não move decisão nenhuma.
Ler tudo sozinho encheria o histórico de evidência inventada, gastaria leitura
à toa e — o pior — faria o IAD subir com conversa fiada. A leitura é barata
quando alguém escolhe o que vale a pena ler.

### O que acontece sozinho

- **A contagem de não lidas**, na negociação e no cartão.
- **Acordar da nutrição.** Negociação em nutrição volta para a carteira ativa
  quando o cliente se mexe, e escrever é se mexer. É a mesma regra que já
  existe, com uma porta a mais.
- **O `smb_message_echoes` entra na mesma linha do tempo.** Os dois lados da
  conversa ficam juntos, na ordem em que aconteceram.

### O que NÃO acontece sozinho

- **O `evidenceAge` não zera.** Só evidência zera. Uma conversa não lida não é
  avanço, e fingir que é seria apagar justamente o sinal que este CRM existe
  para dar.
- **A nota das oito não muda.** Muda quando a IA lê, e ela só lê quando o
  vendedor mandar.
- **O histórico dos 6 meses não cria tarefa nenhuma.** Entra marcado como
  histórico, separado por uma linha do que veio depois da conexão, e fora da
  contagem de não lidas. Também fica **fora do relato** ao registrar: evidência
  de abril entrando como avanço de hoje é o erro que o `evidenceAge` existe
  para denunciar. O vendedor escolhe o que importa — é por aqui que a conversa
  antiga com a Hortência entra.

## Fase 5 — Responder

Deixada para depois de propósito: receber já resolve a maior parte, e enviar
tem custo e aprovação.

Dentro da conversa, uma caixa de texto com duas situações:

- **O cliente escreveu nas últimas 24 horas.** Texto livre, grátis.
- **Passou de 24 horas.** A janela fechou. Só modelo aprovado pela Meta, e o
  app mostra o custo ao lado de cada um antes de mandar.

A resposta enviada pelo IAD entra na mesma conversa, e o que for enviado pelo
celular volta pelo echo. Uma linha do tempo só.

---

## Limites que vêm junto

- O aplicativo precisa ser aberto ao menos uma vez a cada 13 dias.
- Vazão fixa de 5 mensagens por segundo. Serve para venda consultiva, não
  serve para disparo em massa.
- Conversa de grupo não sincroniza. Fica só no aplicativo.
- Sem selo azul: contas em Coexistence não suportam Official Business Account.

## Custos, conferidos em setembro de 2026

A cobrança virou por mensagem em julho de 2025. No Brasil:

| categoria | por mensagem |
|---|---|
| Marketing | R$ 0,3125 |
| Utilidade | R$ 0,0340 |
| Autenticação | R$ 0,0340 |

Receber é grátis. Responder dentro da janela de 24 horas é grátis. Só modelo
aprovado é cobrado, desde a primeira mensagem.

Para venda consultiva, com conversas puxadas pelo cliente, o custo tende a
ficar perto de zero. O que custa é disparo de marketing, que não é o que o IAD
faz.

A partir de julho de 2026 empresas brasileiras elegíveis podem ser cobradas em
reais pela entidade local da Meta, com migração obrigatória até junho de 2027.

## LGPD

Guardar conversa de cliente é tratar dado pessoal, e isso não é detalhe de
implementação.

- Base legal definida e escrita no contrato do IAD.
- Aviso claro de que a conversa é registrada no CRM.
- Prazo de retenção, e um jeito de apagar a pedido do titular.
- A tabela já nasce isolada por empresa: o dado de um cliente nunca é visível
  para outro.

Isso mexe no texto comercial, não só no código. Precisa estar resolvido antes
do primeiro cliente, não depois.
