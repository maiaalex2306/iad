# Etapa 01 — escopo privado
Publicada em produção em 17/12/2026. Migração Supabase 20261217135810 (etapa01_escopo_privado). Fonte: nuvem/sql/etapa01-escopo-privado.sql.
Em PostgreSQL de homologação, fixtures sintéticas mostraram acesso do mesmo proprietário a registros de outro tenant pelas três políticas legadas. A correção exige vínculo ativo com o tenant, preserva acesso legítimo e comportamento admin; teste em transação revertida.
Antes e depois da publicação: notas 0; caixas_email 2; iad_cas_receipts 1189; hashes agregados das linhas idênticos. Contagens de produção preservadas: 2 empresas, 537 contas, 861 contatos, 550 oportunidades (384 em nutrição), 699 tarefas, 467 emails.
Verificação pós-publicação exclusivamente de leitura, com RLS simulada para os quatro perfis ativos (admin e 3 gestores): visibilidade das caixas correta, tempos SQL 0,155 a 13,483 ms. Não é teste de login ou de envio real.
Frontend e service worker permanecem v286.119. Não habilita Finder, não corrige por si só serviços que usam service_role. Os demais scripts da Etapa 01 são candidatos não implantados. A v286.120 permanece dependente da homologação externa.
Rollback excepcional: restaurar as expressões legadas das três políticas apenas se houver regressão comprovada e autorizada, ciente de que reabre o acesso fora do tenant. Não altera dados.
