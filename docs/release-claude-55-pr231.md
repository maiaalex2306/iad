# Gate de publicação — Claude Haiku 5.5 + Sonnet 5.5 (PR #231)

## Estado
Este documento **não autoriza** deploy de produção. O PR permanece draft até CI, ensaio real e aceite.

## Configuração (somente Supabase Secrets, nunca Git)
Homologação: projeto `bvlfzeblpewlqhssprpv`; produção: `drhonmdffhnwamwzynrs`.
- `IA_CHAVE_ANTHROPIC`: chave privada criada no console Anthropic, só no backend.
- `IA_ORDEM=anthropic,openai,groq`
- `IA_MODELO_ANTHROPIC=claude-sonnet-5-5`
- `IA_MODELO_RAPIDO_ANTHROPIC=claude-haiku-5-5`
- `IA_ESCALONAMENTO=true` (ou `false` para desligar a segunda tentativa sem redeploy).
- Preservar segredos existentes para OpenAI e Groq.

## Critérios de aceite obrigatórios
1. Todos os workflows do commit final aprovados, inclusive RI-08.
2. Verificar cadastro/autorização no Supabase homolog: token inválido = 401; usuário autenticado do tenant A não acessa B; usuário do mesmo tenant não vê outros dados sem permissão; operações de leitura de IA não gravam alterações.
3. Lote LH sintético: 20, 100 e 500 leads em lotes reais do sistema; registrar tempo P50/P95, custo/tokens reais por provedor e por tipo; comparar com baseline anterior com mesmo corpus, concorrência 1, 5 e 20 sessões.
4. Avaliar 100 casos sintéticos (classificação, pessoas, análise profunda, notas e formatos inválidos), exigir JSON válido >=99%, precisão de classificação >=95%, 0 dados cross-tenant e 0 gravações sem consentimento.
5. Testar erro Anthropic 401/429/500/529 e timeout; fallback apenas em falhas e ordem definida; escalonamento não duplica requisição com resposta JSON válida.
6. Aprovar explicitamente orçamento máximo por empresa/dia e alertas para consumo elevado. Não assumir custos pelo nome do modelo: preços e cache variam por faixa de uso.
7. Comparar código do assistente atualmente implantado com o commit do PR antes do deploy, evitando sobrescrever correções recentes independentes.

## Estratégia de rollout
- Homologação com chave separada e dados sintéticos. Nunca usar chave de produção em homologação.
- Canary em ambiente isolado com acompanhamento do custo, falhas e p95.
- Após aprovação documentada, publicar a função oficial em produção e conferir hash/versão em ambiente real.
- Rollback imediato de roteamento: `IA_ORDEM=openai,groq,anthropic`; rollback de escalonamento: `IA_ESCALONAMENTO=false`; rollback de código: redeploy do bundle anterior validado.

## Indicadores de monitoramento
Taxa de JSON inválido, taxa de falha por provedor, fallback, taxa de escalonamento, tokens entrada/saída, custo por solicitação, P50/P95 e qualidade por tipo. Registrar apenas métricas e IDs de correlação sem dados pessoais ou chaves.

## Observações
O escalonamento do PR é conservador: entrada longa em tipos selecionados ou resposta rápida sem JSON parseável. Não mede ainda confiança semântica/calibração probabilística; incluir avaliação offline específica antes de ativar escalonamento por score de confiança.
