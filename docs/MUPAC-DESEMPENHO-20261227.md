# MUPAC: otimização de processamento e custo — v286.166

## Evidência de produção

IRRAH C01 em 27/12/2026, 17:41–17:42 BRT: quatro solicitações de dez leads, durações 17,249 s, 33,975 s, 14,495 s e 16,256 s. Média 20,494 s, 22.711 tokens de entrada e 10.968 de saída; cache nativo lido/gravado = 0. São respostas do servidor, não prova de gravação no navegador ou de acurácia comercial. Não extrapolar quatro chamadas como previsão de SLA.

## Mudanças

- Fila contínua com dois trabalhadores: a vaga livre recebe o próximo lote independentemente da outra chamada. Limite máximo de concorrência permanece dois. Falha sistêmica impede novas chamadas assim que detectada; resultados das chamadas já em voo são gravados. Pausa não cancela respostas em andamento. Recuperação de 10 para 3 e 1 mantém todos os IDs ainda não processados; seis lotes consecutivos sem resultado disparam a redução ou interrupção de proteção.
- Cache nativo Anthropic: opt-in enviado pelo navegador apenas em operações de pelo menos 20 registros. O backend separa o prefixo estável da política e do contexto aprovado do sufixo dinâmico de leads. A concatenação textual é idêntica ao JSON anterior. A chave de política contém a identidade do briefing e revisão; BYOK e isolamento permanecem. Não cachear dados individuais dos leads no breakpoint. As métricas cache_leitura/cache_gravacao já existentes permitem medir efeito real; o cache depende de suporte, mínimo de tokens e TTL do provedor. Se a API recusar explicitamente o parâmetro com HTTP 400, repetir uma vez sem o parâmetro; não repetir 429 ou falta de crédito. Provedores não Anthropic e clientes anteriores preservam o comportamento.
- Progresso informa lotes ativos, iniciados, capacidade e etapa de recuperação; não estima tempo restante nem simula registros gravados.

## Testes

Motor isolado: 2498/2498 e 3802/3802 IDs com 24 e 37 falhas simuladas recuperadas, concorrência máxima 2, sem repetir resultados válidos; 30 resultados gravados antes de liberar o segundo lote deliberadamente lento; pausa mantém 20 de 40; redução adaptativa recupera 2498. Reexecução teórica das quatro durações observadas: 50,231 s em ondas e 48 s em fila contínua, redução 4,44%, sem cache e sem overhead. Não é medição com IA real.

## Limites

Modelo, prompt comercial, matriz MUPAC, critérios A–F, schema, limites de lote, API por empresa e banco não mudam. A economia do cache é de processamento de entrada; não elimina o tempo/custo de geração de saída. Não afirmar ganho real de latência ou qualidade sem amostra comparativa autenticada. A classificação existente continua válida; não reclassificar resultados MUPAC apenas por atualizar a interface. Não reiniciar operação em andamento para atualizar. Para ganhos maiores, medir qualidade antes de usar modelo rápido e cotas reais antes de elevar concorrência. Não agrupar organizações por nome isolado.


## Central de Criação: correções decorrentes da execução IRRAH

A classificação em produção concluiu 2.498/2.498 registros (A18, B60, C116, D237, E2067, F0). A geração de exemplos falhou após atingir 9.000 tokens de saída e não gravou mensagens. O CSV original recebido possui 260 colunas sem classificação; o arquivo C01-ABC contém 194 perfis únicos correspondentes à base original. A triagem dos aprovados identificou 14 de confiança baixa, 17 Q4 sem dados empresariais específicos e cinco P1 com cargo genérico: 36 sinalizações distintas para revisão, não exclusões.

- Exportação integral A–F fica destacada após conclusão; o sistema tenta salvar C01-AF.csv na etapa 02 da pasta autorizada. Se indisponível, a exportação manual permanece; não exige nova classificação. O original e o ABC são arquivos distintos.
- Protocolo editorial 2: uma sequência por requisição, dois trabalhadores, cache opt-in em volume. Schema contém somente os sete textos; estados e condições básicas são reconstruídos pelo código, sem interação fictícia. O prompt mantém a política específica aprovada. Validação de redação, recuperação individual, limite de tentativas, manutenção de checkpoints e proteção de credenciais permanecem. Regeneração conserva o texto anterior até nova resposta válida. Cliente antigo preserva contrato anterior.
- Sequência selecionada/incompleta não conta como gerada; ações indisponíveis ficam ocultas na tela de mensagens. Histórico legado continua preservado, acessível na revisão da classificação, sem ocupar a revisão editorial. Score ausente e identificador técnico não aparecem no fluxo principal.
- Novas classificações MUPAC aplicam proteção de confiança baixa, cargo principal genérico sem responsabilidade específica e Q4 baseado apenas em identificação empresarial. As decisões já gravadas não mudam automaticamente. Revisão seletiva explícita reavalia apenas sinalizados e invalida aprovações/materiais dependentes somente dos registros reavaliados. Cache não reutiliza avaliação sinalizada.
- Testes isolados: reconstrução dos sete campos, LIKE sem interação, rejeição de referência divergente, recuperação simulada de cinco e 194 sequências, preservação de matriz e histórico. Sem execução autenticada do provedor, não se afirma velocidade, custo ou acurácia comercial real. Pesquisa externa seletiva e inteligência empresarial persistente entre chamadas ainda não integram esta entrega. A comparação individual D/E/F exige a exportação integral do IaD.
