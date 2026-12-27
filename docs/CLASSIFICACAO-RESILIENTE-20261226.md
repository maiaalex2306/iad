# v286.165 — MUPAC 1.0: classificação comercial universal e resiliente

## Incidente e objetivo

IRRAH C01: 2.498 perfis válidos; 20 decisões gravadas na execução AF-1 e 2.478 por classificar após rejeição de resposta. O problema de continuidade não pode virar uma classificação comercial fictícia. O motor passa a separar conta, persona, evidências, decisão e operação.

## Política e matriz

A política é derivada deterministicamente do briefing aprovado e identificada por briefing, revisão, campanha e versão do motor. I=ICP; X=exclusões; P1/P2/P3=personas oficiais A/B/C; O=objetivo; V=oferta. O modelo interpreta requisitos e preferências sem criar condições novas; condições de exclusão fora de X precisam de linguagem explícita de obrigatoriedade e trecho literal. A classe F exige evidência específica na dimensão incompatível e confiança diferente de BAIXA. O teste de literalidade não equivale a uma prova automática da pertinência semântica da evidência.

| Conta | P1 | P2 | P3 | P4 | P0 | PX |
|---|---|---|---|---|---|---|
| Q4 forte | A | B | C | D | E | F |
| Q3 compatível | A | B | C | D | E | F |
| Q2 parcial | D | D | D | D | E | F |
| Q1 insuficiente | D* | D* | D* | E | E | F |
| Q0 baixa | E | E | E | E | E | F |
| QX incompatível | F | F | F | F | F | F |

D* somente com sinal empresarial positivo fundamentado; caso contrário E. P1 responsável prioritário; P2 patrocinador/mobilizador/gestor relevante; P3 complementar; P4 relação indireta com potencial; P0 baixa aderência ou insuficiência; PX incompatibilidade funcional por condição expressa. Não confundir aderência com interesse, orçamento, autoridade comprovada, etapa ou canal. Não há quotas nem score inventado. Cada lead analisado recebe A–F. Falha técnica permanece não processada.

## Contrato e continuidade

O protocolo MUPAC-1 (transporte 2) recebe avaliações de contas e pessoas separadas. Não pede letra, score ou ação ao modelo. O programa resolve referências das evidências, calcula classe, justificativa estruturada e ação; mantém interpretação e limites separadamente. O navegador reconstrói e valida a decisão com a própria política oficial antes da gravação. Contratos AF-1 antigos continuam aceitos durante transição. Decisões automáticas AF-1 não aprovadas são reavaliadas e todo histórico de decisões anteriores preservado; aprovados e revisões humanas permanecem. Exportações históricas aprovadas preservam suas colunas. Novas exportações incluem Q/P, política, motor e critério de exclusão. A base A–F mantém a ordem original; as novas seleções de prospecção são ordenadas por classe, aderência da conta e confiança, sem score arbitrário.

Até duas chamadas concorrentes; lotes iniciais de dez, recuperação de IDs inválidos em grupos de três e individualmente. Após três ondas sem sucesso, reduz tamanho antes de interromper no último nível. Resultados válidos são gravados imediatamente. Erro de crédito, autenticação, conexão ou provedor interrompe novas chamadas, não gera classe fictícia. Falhas técnicas e motivos são registrados sem conteúdo pessoal. Pausa e retomada preservam resultados.

## Economia com segurança

Contas com URL empresarial explícita do LinkedIn e evidências de conta idênticas são agrupadas dentro da chamada; nomes isolados não consolidam organizações. Um cache local ao briefing reutiliza avaliações completas somente quando todas as evidências empresariais e profissionais forem equivalentes, com a mesma política e revalidação integral. Nenhum reaproveitamento entre empresas, revisões ou políticas. Quando todos os dados profissionais e empresariais estão ausentes, E é calculado diretamente, sem IA. Classificação final, ação e justificativa estruturada não consomem IA adicional. Modelo principal e BYOK existentes preservados.

Não há nova pesquisa externa por conta, cache persistente de avaliações de conta entre chamadas ou troca automática de modelo. Esses itens dependem de evidências e homologação de qualidade/custo. Resultados de testes sintéticos demonstram contratos e recuperação, não a acurácia semântica do provedor em base real. O CSV original IRRAH e a referência comercial não estão disponíveis ao ambiente de desenvolvimento; são necessários para homologação comercial comparativa. Nenhuma alteração de banco, autenticação, MLV, Challenger, canais ou diretórios.
