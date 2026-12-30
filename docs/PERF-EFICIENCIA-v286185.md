# IaD CRM — eficiência v286.185 (candidata)
    
## Base medida
Versão em produção: v286.184 (commit a4c5d17448204c7bc9456206dd8d074ec0192e77).
Janela móvel de logs de 24 h, consultada na auditoria de 29/12/2026, horário de Brasília. Não representa uma fatura ou todos os serviços.
    
| Empresa / rotina com telemetria identificada | Operações | P50 servidor | P95 servidor | Entrada sem cache informada | Saída | Cache lido | Cache gravado |
|---|---:|---:|---:|---:|---:|---:|---:|
| GASS / classificação | 172 | 25,79 s | 39,67 s | 2.162.404 | 505.655 | 695.722 | 8.332 |
| GASS / mensagens | 528 | 19,81 s | 30,35 s | 2.482.567 | 1.661.936 | 7.652.000 | 222.737 |
    
700 registros de uso Sonnet, 44 encerramentos por max_tokens (502.894 tokens de entrada sem cache e saída somados nesses registros), 44 eventos de recuperação de classificação e 57 eventos de recuperação de mensagens. Eventos não são contagem de leads nem prova de reprovação editorial. Estratégia: 696 POSTs, 694 HTTP 200, 2 HTTP 520; P50/P95 dos HTTP 200: 20,24/34,63 s. Os logs por operação incluem 8.347.722 tokens de leitura do cache e 231.069 de gravação, separados da entrada sem cache. Não somar logs de consumo por geração aos logs por operação (contabilização dupla). Provedores podem representar cache de modo distinto; não converter diretamente tokens em dinheiro. Não houve uso de APIs empresariais durante a preparação.
    
Não há amostra equivalente de todas as empresas, latência de todas as telas autenticadas nem avaliação humana pareada. Ausência de registro não significa consumo zero. Estatísticas SQL de 05/09 a 29/12 são acumuladas: 77.663 leituras individuais de oportunidade, média 2,05 ms; sem atribuição causal a uma rotina atual. 571 vínculos de oportunidades íntegros na auditoria.
    
## Alterações
- Agrupamento da fila MUPAC pelo mesmo contrato de identidade explícita e evidências idênticas já usado pelo servidor; não altera classificação, identidade, evidências, ordem exibida, critérios ou autorização.
- Redução antecipada após dois truncamentos totais consecutivos de lote com mais de um item. Resultados confirmados e recuperação individual permanecem. Não altera teto, modelo ou política comercial.
- Índice local de IDs e exemplos sanitizados reutilizados por classe durante a produção sem alvos da amostra; quando a amostra é alvo, sua assinatura continua sendo verificada dinamicamente.
- Sonda positiva de disponibilidade por até 30 s somente na instância do painel, coalescência de concorrência e invalidação em erro. O servidor revalida perfil, empresa e BYOK em cada operação. Não guarda credenciais.
- Indicadores e atividade: RPCs STABLE independentes, leitura em paralelo sob mesma identidade. Falha principal continua bloqueante; atividade indisponível não vira zero; 401/403 não são ignorados.
- Versão e cache juntos. Nenhum schema SQL, modelo, prompt, credencial ou configuração das empresas modificado.
    
## Medição e aceitação antes da publicação
Executar em checkout da candidata: `node --test tests/estrategia-core.test.mjs tests/estrategia-roteiros.test.mjs tests/estrategia-lote.test.mjs`; `node scripts/build-estrategia-edge.mjs`; `node tests/estrategia-browser.mjs` (Chromium e Playwright conforme workflow do repositório). Conferir também regressões gerais no PR.
    
Comparação real de economia: gestor autorizado de cada empresa usa a mesma campanha, mesma revisão e mesmos dados de entrada, comparando v286.184 e candidata em amostra controlada de rascunhos. Registrar quantidade de profissionais, contas distintas, chamadas, entrada, saída, cache leitura/gravação, truncamentos, tempo P50/P95, cobertura, aprovação editorial e eventuais falhas. Não enviar mensagens nem alterar carteira. Avaliação cega dos textos preservando MLV, Challenger, fatos, personalização, regras de contato e qualidade. Só aplicar troca de modelo ou teto após evidência de paridade e custo menor. Não usar chave de outra empresa. Não afirmar economia percentual real a partir de casos sintéticos. Testes autenticados reais dependem de sessão do gestor e não foram executados na preparação.
    
A consulta de logs pode agregar `estrategia_consumo_operacao` por tenant e ação (campos uso: entrada, saida, cache_leitura, cache_gravacao, modelo); unir apenas ao cadastro autorizado de empresas. Não persistir prompts, segredos, tokens de autenticação, nomes de leads ou conteúdo de conversa para medir custos. A contagem por operação não equivale a fatura financeira. Verificar fatura do provedor para preço real e descontos.
    
PR mantido draft até validações aplicáveis; não publicar automaticamente. Rollback: manter v286.184 oficial e nenhuma alteração de banco ou função implantada. Se aprovada depois, integrar a branch oficial e conferir config.js/sw.js publicados em conjunto.
