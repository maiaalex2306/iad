# IaD MultiPipeline — candidato v286.179

Base oficial v286.178. A função comercial canônica de oito etapas permanece; o gestor pode criar processos adicionais com 2–100 colunas, nomes, cores e ordem. A etapa terminal é venda; perdas permanecem no desfecho existente. O modelo padrão é protegido.

## Operação
Configuração → Administração → Pipelines comerciais. Crie o pipeline e defina as funções comerciais de cada coluna. O menu aparece após a confirmação do catálogo. Em Direcionamento de campanhas, informe o nome exato recebido e a função comercial de entrada (Prospecção/Conexão, por exemplo), selecione pipeline e coluna compatíveis. Sem rota, a criação legada usa o padrão. Uma rota por empresa, nome normalizado e função; campanhas homônimas compartilham a rota. Não movimenta registros existentes. Arquive somente pipelines vazios e sem rotas. Retire colunas somente após transferir seus negócios e remover referências de rotas.

## Migração e publicação
Quatro migrações em ordem: catálogo, oportunidades, gestão, rotas. Aplicar somente após homologação; em produção, preferir uma transação com verificação de cardinalidade e preservação de revisões. Nenhuma migração foi aplicada em produção nesta revisão de código. Não alterar as 48 oportunidades legadas de homologação na etapa Negociação sem correspondência demonstrada. Não introduzir uso de API de IA de outra empresa. Testes em PostgreSQL, Supabase GoTrue/PostgREST descartável e Chromium; navegador de produção exige verificação posterior. PR 304 permanece candidato até os gates de publicação.
