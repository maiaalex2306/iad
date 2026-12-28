# v286.167 — Geração editorial resiliente

## Evidência
IRRAH C01, revisão 57, v286.166: 4/5 sequências, 7 chamadas, 108 s no navegador; 73.300 tokens de entrada, 21.373 de saída, sem cache na amostra. O lead 980 foi rejeitado três vezes com motivo genérico REVISAO_REDACAO. Reproduzido o falso negativo por diferença de caixa no primeiro nome. O conteúdo rejeitado não foi registrado, portanto não é possível afirmar qual regra provocou todas as rejeições.

## Contrato
- Protocolo editorial 3, compatível com clientes anteriores: normaliza nomes e saudações de mesma identidade (caixa e acentos), espaços e parágrafos. Não altera campos do CSV original nem substitui um nome diferente. Preserva acentos fornecidos; não presume grafias ausentes.
- Gera apenas os campos aplicáveis. LIKE sem interação é não aplicável por programação. Valida individualmente. Checkpoint contém os sete IDs canônicos, textos válidos e campos faltantes explicitamente pendentes. Nunca contabiliza uma sequência incompleta como concluída.
- Na recuperação, envia somente os campos faltantes ao schema, com textos preservados e motivos reconhecidos; respostas truncadas reduzem a quantidade de campos. As tentativas são limitadas, falhas sistêmicas param novas chamadas, e o usuário pode retomar sem perder textos válidos. Não preencher mensagens com conteúdo inventado para simular conclusão.
- Recriação exclusiva de conexão: preserva M1–M5 byte a byte e o texto anterior se a nova resposta falhar; exige sequência existente válida. Conexão empática, relacional, sem argumento comercial, dor, oferta ou reunião. A estratégia Challenger aprovada permanece para as demais mensagens.
- Cache opt-in desde a amostra, prefixo fixo vinculado ao briefing/revisão, sem dados de leads no breakpoint. Remove prompts gerais redundantes e linhas de contexto exatamente duplicadas; preserva o briefing aprovado e modelo principal. A economia depende do suporte, TTL e schema do provedor e deve ser medida com API real.
- Campos editáveis de altura automática e contagem de caracteres; condições e diretrizes em detalhes. Indicadores distinguem textos incompletos. Exportação informa quantidade efetivamente exportada; gravação não autorizada na pasta usa download manual.
- Nenhuma mudança no banco, na estratégia aprovada, nas chaves de empresas ou nas classificações. Nenhum envio automático.

## Verificação
Testes isolados e automatizados cobrem caixa, acento, identidade divergente, LIKE não aplicável, reparo somente de um campo, identidade de resposta, preservação de textos, deduplicação do contexto, estado incompleto e integração Chromium. Metas de 5/5, até 60 s, redução de 50% dos tokens e desperdício inferior a 5% dependem de nova execução autenticada. Inteligência empresarial persistente e seleção adaptativa de modelos permanecem evoluções separadas, sem troca de modelo nesta correção.
