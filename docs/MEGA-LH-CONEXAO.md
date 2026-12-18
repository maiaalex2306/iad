# LH: gateway de leitura por conexão
Candidata: Edge Function `lh-conexao`, autenticação GoTrue e resolução service_role, credencial Vault sem exposição, origem HTTPS fixa configurada por `IAD_LH_BRIDGE_ORIGIN`, sem redirecionamentos. Cada conexão usa `c=<id do cadastro>` no Worker; a chave cadastrada para LH deve ser a de leitura desse par. A chave de escrita fica apenas na campanha LH/Worker. Gestor/admin vê conexões autorizadas; vendedor apenas própria; Finder apenas do seu vínculo ativo. Consulta administrativa lê e classifica até 500 entregas sem baixar, excluir, transferir ou gravar. Não substitui importação anterior. Não instalar em produção antes de publicar/configurar Worker, instalar mega-portal-finder e mega-conexoes-ia e homologar tráfego real; importação/ACK por conexão e UI individual continuam pendentes.

## Otimização e robustez do transporte
Consulta autorizada vazia evita o RPC de gravação, mantendo o contrato de recebimento com zero itens; consultas com dados continuam exigindo confirmação durável antes da resposta. O Worker mantém envelopes não matriciais inteiros e preserva escalares como conteúdo bruto, evitando confirmação falsa de zero entregas. O gateway candidato também possui baixa por prova durável (ver MEGA-LH-IMPORTACAO.md); publicação real continua pendente.


## Configuração pelo titular
Vendedores: Configuração → Acessos e conexões; cadastram e editam conexões próprias e recebem LH explicitamente. Após recebimento, Pipeline → Recebimentos LH. Finder: Portal → Gerenciar conexões; somente o parceiro autenticado acessa a configuração de seu vínculo. Receber LH persiste entregas na carteira própria; revisão e baixa explícita, encaminhamento voluntário ao gestor sem retirar a entrega. E-mail e WhatsApp são cadastros, não executores homologados. Sem chamadas adicionais no login do portal.


## Provisionamento automático de chaves
Empresa nova recebe conexão corporativa LH e par exclusivo no Vault. Gestor, vendedor e Finder criam conexão LH sem preencher credencial: o servidor gera outro par. Use Copiar webhook e cole no LinkedHelper; leitura fica exclusivamente no servidor. Não é necessário editar o mapa Cloudflare por empresa. A conexão de gestor é compartilhada pelas suas SDRs. O Worker precisa de uma instalação única com IAD_LH_AUTH_URL e IAD_LH_LEGADO_EMPRESA (somente Bio Water Care legado, sem alteração das chaves anteriores). Não publicar antes de validar as campanhas existentes. O par corporativo é uma conexão com c=UUID, não substitui ponte_url/ponte_chave legadas. Uma credencial automática não pode ser substituída manualmente.


## Compatibilidade operacional da ponte
Cloudflare Workers com data de compatibilidade anterior a 2026-12-22 podem rejeitar `redirect: error` sem enviar a requisição. O Worker usa `redirect: manual` e aceita exclusivamente HTTP 200 com confirmação `ok:true`; qualquer redirecionamento continua recusado, sem encaminhamento de credencial. O gateway usa a origem canônica de produção quando IAD_LH_BRIDGE_ORIGIN não está configurada e o SUPABASE_URL corresponde exatamente ao projeto de produção; outros ambientes precisam de configuração própria. Configuração explícita inválida continua falhando fechada. Logs de inicialização registram somente presença de configuração, nunca os valores.
