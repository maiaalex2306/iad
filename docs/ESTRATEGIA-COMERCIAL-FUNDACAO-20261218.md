# Fundação Estratégia Comercial — 18/12/2026

Base oficial: v286.122, commit 4878365a1a5b5e94b24f185f873b53c88b91daf0.
Migração aditiva aplicada no Supabase de produção: iad_estrategia_fundacao_20261218.
Não houve alteração no frontend, campanhas, integrações, políticas existentes ou versão publicada.

## Contrato
- Somente perfil ativo com papel gestor e tenant ativo correspondente; administrador não tem exceção.
- Documentos textuais: título, texto (máximo 2 MB), SHA-256 calculado no servidor, autor e data.
- Histórico append-only para os usuários autenticados; versões inteiras crescentes por tenant, estado rascunho/aprovado, vínculo opcional à ata do mesmo tenant, conteúdo JSON.
- A revisão oficial futura será a última aprovada, não a última proposta. O cliente deverá usar a revisão mais recente como base e tratar conflito de chave como nova leitura/revisão humana.
- Exclusão de tenant com histórico estratégico exige procedimento administrativo explícito de retenção/eliminação; FKs RESTRICT preservam histórico. Não há alteração do comportamento de tenants sem registros estratégicos.
- Não gravar dados estratégicos no armazenamento local ou na sincronização geral. Binários PDF/DOCX requerem armazenamento privado e extração posterior.
- A IA deverá criar rascunhos com evidências, jamais aprovar automaticamente. A validação dos 13 blocos MLV e 7 blocos Challenger e aprovação na aplicação pertencem à próxima etapa.

## Evidências
Testes transacionais executados antes e depois da migração, com identidades de gestores ativos de dois tenants, administrador ativo e perfil inativo, sem exposição de identificadores. Teste de papel anon. INSERT/SELECT gestor, leitura e escrita cruzadas bloqueadas, FK cruzada bloqueada, duplicidade, conflito de versão, salto, UPDATE/DELETE negados. ROLLBACK executado; 0 documentos e 0 revisões após teste; 4 políticas RLS, 2 tabelas com RLS ativo; fontes ativas permanecem 166. Advisor de segurança não retornou menção às tabelas novas.
A tentativa inicial falhou por expressão gerada não imutável e a segunda por delimitador da função; corrigidas com trigger SECURITY INVOKER e delimitador nomeado.
Não foi teste de browser real, JWT real ou concorrência simultânea de duas conexões. Ainda não foi testado um perfil vendedor/SDR/Finder ativo, pois a consulta de perfis não identificou esses papéis ativos. A regra SQL exige gestor estritamente. A interface não está publicada.

## Próximo passo
Implementar rota e menu exclusivos de gestores, acesso online por sessão autenticada, central de atas (texto/PDF/DOCX), processamento pela IA existente com autorização server-side, pré-preenchimento MLV/Challenger e revisão/aceite; testar navegação, sessões e API real, concorrência simultânea, armazenamento privado, desempenho e regressões. Atualizar manual universal na mesma entrega.
