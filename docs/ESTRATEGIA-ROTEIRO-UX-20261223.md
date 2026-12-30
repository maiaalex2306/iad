# v286.158 — Central de criação LinkedIn e ajuda contextual

Referências: https://designsystem.digital.gov/components/step-indicator/ ; https://www.carbondesignsystem.com/building-blocks/core/components/progress-indicator/guidelines ; https://www.nngroup.com/articles/onboarding-tutorials/ ; https://www.w3.org/WAI/WCAG22/Understanding/content-on-hover-or-focus.html ; https://www.w3.org/WAI/ARIA/apg/patterns/tooltip/ . A jornada pode ser consultada fora de ordem; não usar progresso artificial ou declarar concluído por seleção.

Quatro fases principais: Filtros de Leads e Empresas (pesquisa, perfis), Preparação da Planilha de Leads (download, abc), Geração de Conteúdo (mensagens, auditoria, producao), Resultados e Melhoria (resultados). IDs, handlers, dados, critérios A/B/C, aprovação, arquivos e chamadas permanecem. Outros canais preservados. Layout responsivo com cards leves e subnavegação visível apenas na fase selecionada.

Ajuda compartilhada: posicionamento no viewport, limite de largura e altura, persistência por hover, foco, Escape, descrição ARIA e inicialização idempotente. A correção elimina limitações comprovadas de pointer-events:none, fechamento imediato e posicionamento absoluto; a causa específica da ausência na sessão do usuário não foi reproduzida nesta sessão. Sem alterações de backend ou dados; PWA versionada para atualizar frontend. Testes de quatro fases e oito atividades e ajuda real em Chromium com serviços simulados.

A primeira regressão de navegador detectou interceptação de cliques por tooltip persistente. A correção mantém pointer-events:none e usa geometria do cursor para preservar leitura e rolagem; clique e Escape encerram a ajuda. O teste verifica que o balão não intercepta os controles.
