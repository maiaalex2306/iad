# v286.168 — Central de Criação orientada ao resultado

## Causa reproduzida
IRRAH C01: 2498 perfis, 164 aprovados, cinco sequências completas e 159 por gerar. A auditoria usava o vetor integral de importação. Avisos de parágrafo maior que 180 caracteres eram exibidos em lista técnica. O gestor podia acessar auditoria antes da aprovação da amostra sem orientação suficiente.

## Correções
- Indicadores e escopo por etapa, mantendo todos os registros na classificação; na auditoria, somente perfis aprovados com sequência completa; produção somente aprovados aptos.
- Próxima ação determinística em função dos estados reais; amostra primeiro, geração restante, auditoria, exceções, aprovação e exportação. Nenhum envio, aprovação humana ou nova geração automática ao abrir tela. Navegação livre para consulta.
- Diagnóstico por nome e empresa em detalhes recolhidos; sugestões de parágrafo não bloqueiam. Filtros de situação e classe A/B/C na auditoria; paginação apenas quando necessária.
- Campos integrais agrupados e responsivos, briefing e instruções técnicas sob demanda. Salvamento sem mudança preserva auditoria e aprovação. LIKE legado sem interação é normalizado na auditoria sem IA; assinatura de amostra preservada quando previamente válida.
- Auditoria foca semântica; verificações determinísticas continuam aplicadas pelo código. Até duas chamadas por onda, cache de contexto aprovado e conexão aprovada incluída como referência editorial anonimizada. M5 separa convite e encerramento.
- Nenhuma alteração em banco, credenciais, dados originais ou decisões vigentes. Auditorias válidas não são reexecutadas. Mantidas as exigências de revisão global, aprovação humana e assinatura dos arquivos.

## Critérios
Teste de 2498/164/5 exige 5 registros na auditoria e 159 restantes; teste Chromium percorre geração, auditoria antecipada, revisão, geração completa, auditoria, exportação e restauração. Ganhos de tempo e custo do cache precisam de medição autenticada.
