# Capítulo 01 — Implantação e configuração operacional

O roteiro universal fica em Treinamento de Vendas, primeiro capítulo. A jornada 24h e demais seções foram preservadas. A central é exclusiva de administradores e gestores, usa autorização gestor_tenant, uma linha por etapa e empresa, revisão CAS e autor/data no servidor. Evidência ou justificativa obrigatória para aprovado, bloqueado e não aplicável. Não grava carteira e não executa integrações. Use referências sem segredos. Autor/data/progresso atualizados após confirmação do servidor; atualizar relê o estado persistido. Configuração e Gestão comercial apontam para o capítulo; os links internos reaproveitam o manual.

## Etapas
### 1. Cadastro da empresa
**Perfil:** Administrador. **Caminho:** Configuração → Empresas e pessoas → Usuários no servidor.

Confira Empresas que usam o sistema. Se a empresa já existe, Editar; senão + Empresa. Informe nome, razão social, CNPJ, segmento, responsável, e-mail, telefone, WhatsApp, site, LinkedIn e endereço. Não confunda empresa do sistema com Conta prospectada.

Ex.: empresa ativa e CNPJ conferido. A ponte corporativa LH deve existir após provisionamento. Não duplique cadastro.

**Aceite:** Empresa ativa, dados verificados, ponte corporativa exclusiva; não alterar campanhas de terceiros.

### 2. Gestor principal
**Perfil:** Administrador; Gestor. **Caminho:** Configuração → Empresas e pessoas → + Pessoa.

Informe nome, e-mail individual, WhatsApp opcional, empresa correta e papel Gestor — vê a empresa inteira. Salve, confirme convite recebido, criação de senha e login em sessão independente. Se falhar, confira pendências antes de repetir.

Não conceda papel Administrador ao gestor. Convite solicitado não é confirmação de entrega.

**Aceite:** Login real, carteira da empresa visível, dados de outras empresas inacessíveis.

### 3. Seleção e contexto da empresa
**Perfil:** Administrador; Gestor; Vendedor/SDR. **Caminho:** Menu da conta → Empresa que estou vendo.

Administrador: clique no nome no topo e selecione a empresa específica. Gestor e vendedor: confirme a empresa da própria sessão. Antes de criar conta, contato, oportunidade ou tarefa, confira o contexto.

Todas as empresas é consulta global: cadastros nesse contexto podem nascer na primeira empresa. Não confunda filtro de usuário com troca de conta.

**Aceite:** Contexto correto antes de gravar; nenhum registro em empresa indevida.

### 4. Vendedores e SDRs
**Perfil:** Administrador; Gestor; Vendedor/SDR. **Caminho:** Configuração → Empresas e pessoas.

Admin: + Pessoa, papel Usuário — vê o que é dele, empresa correta. Gestor: + Reservar vendedor, nome, e-mail, WhatsApp; oriente criação de conta com e-mail reservado (não envia e-mail automaticamente). Vendedor: aceite e entre com sua própria conta.

SDR usa o perfil Usuário quando necessita acesso; não é novo papel administrativo. Para concorrência, use duas sessões autorizadas.

**Aceite:** Login de cada profissional, carteira própria, gestor vê equipe, ausência de privilégios administrativos.

### 5. Finders PF e PJ e portal
**Perfil:** Administrador; Gestor; Finder. **Caminho:** Configuração → Finders → + Novo Finder; Acessos ao portal.

Selecione empresa contratante, PF (nome/CPF) ou PJ (razão social/CNPJ/fantasia/responsável), contato, endereço e Ativo. + Reservar acesso: Finder, representante e e-mail. Envie endereço finder.html ao titular; reserva dura sete dias e não dispara e-mail. Criar conta, confirmar e-mail e entrar. Registre indicação autorizada. Gestor: Gestão comercial → Indicações Finder → Analisar / aceitar, vincule conta existente e responsável.

Cadastro não concede acesso. Se conta não existir, cadastre em Cadastros → Contas. Não duplicar indicação nem expor dados alheios.

**Aceite:** PF/PJ quando aplicáveis, acesso próprio, indicação recebida e aceita, origem preservada e ausência de acesso à carteira geral.

### 6. Pontes por titular
**Perfil:** Administrador; Gestor; Vendedor/SDR; Finder. **Caminho:** Configuração → Acessos e conexões → Conexões.

Confira a ponte corporativa e a do gestor após ativação. SDRs de um gestor usam uma ponte do gestor; vendedor e Finder usam as próprias. Se faltar: + Conexão, escopo/titular, canal lh, nome, situação true; credencial LH automática. Vendedor usa + Minha conexão; Finder usa Gerenciar conexões no portal.

Não cole chaves em observações, não recrie ponte existente, não use credenciais de outro titular. Copiar webhook revela URL sensível.

**Aceite:** Conexões exclusivas, credenciais protegidas, titular correto; validar transporte no próximo módulo.

### 7. Configuração do Linked Helper
**Perfil:** Gestor; Vendedor/SDR; Finder. **Caminho:** Acessos e conexões → Copiar webhook; Linked Helper → Workflow.

Em campanha exclusiva, adicione Send person to webhook, cole a URL em Webhook URL e habilite histórico da conversa. Para somente respostas, use Send replied to webhook na ação de mensagens. Send test data e confira Recebimentos LH; não importe perfil fictício como oportunidade comercial real.

Use a conexão correta e uma entrega controlada. Não mude campanhas legadas. Manual LH: https://support.linkedhelper.com/hc/en-us/articles/360016687659-Send-person-to-webhook.

**Aceite:** Entrega externa confirmada, histórico e campanha presentes, separação entre conexões.

### 8. Planejamento de campanhas
**Perfil:** Gestor; Vendedor/SDR. **Caminho:** Configuração → Acessos e conexões → Pesquisas e campanhas LH → + Campanha.

Selecione conexão LH ativa, nome, região, segmento, ICP, personas, palavras-chave, mensagens, cadência, destino desejado e critérios de qualificação. Salve e configure execução no Linked Helper.

Ex.: ICP definido e mensagem pertinente à persona. Planejamento IaD não executa automação externa.

**Aceite:** Campanha vinculada à ponte correta, ICP e cadência revisados, operação externa testada.

### 9. Recebimento, distribuição e importação
**Perfil:** Gestor; Vendedor/SDR; Finder. **Caminho:** Gestão comercial → Recebimentos LH; Pipeline → Recebimentos LH.

Gestor: empresa, conexão, Receber da ponte, Consultar fila, confira contato/empresa/campanha/resposta/prioridade e Distribuir. Vendedor: entre na própria conta, Pipeline → Recebimentos LH, confira e importe. Marcados ao Pipeline; desmarcados não excluídos à Nutrição. Finder: Receber LH no portal e revisar carteira própria; encaminhe ao gestor quando autorizado.

Distribuir não cria oportunidade automaticamente. Confira dossiê, e-mail/telefone, histórico e abordagem. Não aborde P7. Negociação ativa preservada; baixa somente após persistência. Não reimporte cegamente.

**Aceite:** Entrega real, destino certo, histórico, Pipeline/Nutrição, reimportação sem duplicidade, negociação ativa preservada.

### 10. Gestão de carteiras
**Perfil:** Administrador; Gestor; Vendedor/SDR. **Caminho:** Gestão comercial → Carteiras; Indicadores.

Escolha empresa, filtro Todas/Finders/sem Finder/um Finder/um responsável; Filtrar. Distribuir: selecione responsável ativo; escolha manter ou transferir tarefas abertas do responsável anterior. Origem atribui Finder sem mudar responsável.

Se conta/contato não acessível ao destino ou revisão divergente, regularize ou atualize; não force. Indicadores por origem e responsável não se somam.

**Aceite:** Responsável, origem, histórico, valor e tarefas coerentes; indicadores conciliados.

### 11. IA por empresa
**Perfil:** Administrador; Gestor. **Caminho:** Configuração → IA por empresa → Configurar IA.

Selecione empresa, modo byok (chave própria), provedor compatível, identificadores reais dos modelos principal e rápido, chave no campo protegido. Legado utiliza servidor; desativado impede chamadas. Testar modelo rápido e principal com intervalo mínimo de 30 s.

Ex.: Anthropic, modelo Sonnet/Haiku disponível na conta; não use nome genérico como ID. Testes podem consumir créditos. BYOK não usa fallback global; não compartilhe chave.

**Aceite:** Dois modelos respondem, consumo registrado, dados autorizados somente; não presumir painel de orçamento completo.

### 12. E-mail individual
**Perfil:** Gestor; Vendedor/SDR; Finder. **Caminho:** Configuração → Minha caixa de e-mail → + Ligar um endereço.

Cada titular cadastra e-mail, nome de exibição, provedor, senha de aplicativo compatível, IMAP/SMTP se necessários e envio. Como ligar abre manual. Buscar agora; teste recebimento e resposta com destinatário controlado. Finder: Meu e-mail → Consultar caixas → Cadastrar e testar e-mail → Sincronizar e-mail; habilite envio, Escrever e-mail, Confirmar envio, sincronize e vincule à carteira.

A caixa é individual; não peça a senha do titular nem registre segredos no checklist. Mensagem incerta não deve ser reenviada automaticamente.

**Aceite:** Autenticação, envio, recebimento, vínculo e histórico confirmados, isolamento por titular; executor Finder validado externamente.

### 13. WhatsApp individual
**Perfil:** Administrador; Gestor; Vendedor/SDR; Finder. **Caminho:** Configuração → Acessos e conexões → Titulares WhatsApp.

A administração técnica registra número autorizado, WABA ID e Phone Number ID após validação Meta. Gestor escolhe Atribuir titular e confirma visibilidade do histórico. Teste envio e recebimento com número autorizado, verifique Conversas e oportunidade; Finder consulta Meu WhatsApp e vincula à carteira quando disponível.

A tela não autentica a Meta nem ativa um número novo. Executor individual precisa comprovação de envio/recebimento; não marque aprovado só por cadastrar.

**Aceite:** Número autenticado, titular correto, envio/recebimento, histórico e isolamento demonstrados.

### 14. Inteligência Comercial
**Perfil:** Gestor; Vendedor/SDR. **Caminho:** Menu Inteligência Comercial; Gestão comercial → Indicadores.

Com carteira autorizada, confira contas, oportunidades, responsáveis, prioridades, IAD, riscos, próximas ações e indicadores; compare com registros e evidências do comprador.

Trata somente dados internos, não pesquisa mercado nem inventa evidência; só cliente move índice.

**Aceite:** Resultados conciliados e restritos à carteira, recomendações verificáveis.

### 15. Inteligência de Mercado
**Perfil:** Gestor; Vendedor/SDR. **Caminho:** Menu Inteligência de Mercado → Buscar empresas.

Com usuário autorizado e cota, selecione região, segmento e ICP real; execute pesquisa pequena, confira empresas, fontes externas, aderência e decisores quando comprovados.

Não confundir inteligência interna/externa. Importação automática permanece desabilitada nesta versão; não aprovar esse fluxo sem liberação. Evite chamadas pagas repetidas.

**Aceite:** Pesquisa externa fundamentada, fontes e limites verificados, escopo e consumo corretos.

### 16. Segurança, papéis e isolamento
**Perfil:** Administrador; Gestor; Vendedor/SDR; Finder. **Caminho:** Sessões separadas por perfil; Configuração → Empresas e pessoas.

Admin tem acesso global; gestor apenas empresa; vendedor carteira autorizada; Finder portal restrito. Entre em perfis de navegador distintos com identidades autorizadas. Confirme impossibilidade de ler/gravar outras empresas e de promover papel indevidamente.

Filtro do admin não prova isolamento. Não compartilhe credenciais; não use dados reais de terceiros para teste destrutivo.

**Aceite:** Acesso positivo por papel e negação de acesso indevido entre empresas, usuários e canais.

### 17. Acessos simultâneos e integridade
**Perfil:** Administrador; Gestor; Vendedor/SDR. **Caminho:** Sessões independentes → Pipeline; Gestão comercial → Carteiras.

Com dois usuários autorizados, edite registros diferentes e depois o mesmo registro acessível. Atualize página; confirme persistência. Simule rede interrompida e retorno em registro controlado; reconcilie conflitos CAS. Redistribuição concorrente e reimportação LH sem perda/duplicidade.

Preserve pendências; não limpe armazenamento nem force sobrescrita. Teste somente registros controlados da empresa.

**Aceite:** Edições válidas preservadas, conflito explícito, reconciliação segura, zero perda e duplicidade.

### 18. Desempenho e aceite operacional
**Perfil:** Administrador; Gestor; Vendedor/SDR. **Caminho:** Configuração → Desempenho → Iniciar medição.

Navegue Hoje, Painel, Pipeline, Cadastros, Nutrição, Gestão comercial e Inteligências. Registre volume, dispositivo, versão, P50/P95 e tempo de rede. Metas iniciais propostas: navegação/card até 500 ms; filtro/pesquisa local até 1 s; gravação simples/consulta paginada até 2 s. Meça provedores externos separadamente.

Metas não são SLA comprovado. Se falhar, registre erro e evidência sem dados sensíveis; não marque aprovação sem teste.

**Aceite:** Medições reais com volume representativo, integridade, etapas aplicáveis comprovadas e pendências explícitas.

## Publicação
Aplicar a migração SQL somente após ensaio e antes do frontend. Confirmar versão/cache, CI e acesso autenticado. Não confundir marcação humana com teste automatizado. Regra de documentação: atualizar treinamento, manual e ajuda contextual sempre que funcionalidade ou comportamento mudar.

O limite de tamanho do módulo lazy foi ajustado de 275000 para 290000 caracteres, exclusivamente pelo novo conteúdo; nenhum script foi acrescentado ao boot.

## Regra permanente de conteúdo universal
O manual e o treinamento são destinados a qualquer empresa, segmento ou porte. Não inserir nomes de empresas usuárias, clientes, prospects, pessoas reais ou seus domínios como exemplos didáticos. Usar descrições genéricas e domínios reservados example.com/example.org. Nomes de ferramentas e provedores necessários às instruções de integração são referências técnicas, não exemplos de clientes. O seletor de empresa da central é dado operacional da sessão autorizada, não parte do texto do manual.
