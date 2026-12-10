# IaD CRM v286.120 — Linked Helper
Base 24ee1e4a0888792abb6ea419948d256bf6497de7 (v286.119). Candidata, sem aprovação de produção.

## Operação
- Marcado: oportunidade em Pipeline, contexto e tarefa comercial; desmarcado preservado: Nutrição. Excluído: não importar.
- Em oportunidade ativa, nutrição do contato e tarefa futura, não mover a negociação inteira.
- Históricos numerados sem teto fixo; leitura JSON de full/campaign_messaging_history; formatos opacos preservados literalmente, sem inferir autoria.
- Observações e tarefas incluem dados, transcrição, fatos, hipóteses, roteiro e prioridade. Preservar texto manual.
- Apenas falas atribuídas ao comprador podem gerar evidência. P7 não gera nova tarefa de abordagem. Não constitui bloqueio universal dos canais manuais.
- A ponte só recebe baixa LH após estado de sincronização confirmado, sem fila/CAS pendente ou campos atrasados; erros preservam entrega. LinkLeads mantém a integração prévia.
- Assistente retorna briefing opcional; frontend continua funcionando com retorno antigo. Deploy da Edge Function precisa ser homologado separadamente.
- No Linked Helper: Visit & Extract, Collect messaging history antes do webhook, habilitar históricos completo e da campanha, manter quebra de linhas. Validar o payload real.

## Homologação
Testes sintéticos de parser, importador, Store, Engine, reimportação, manutenção de oportunidade ativa, tarefas e isolamento foram executados no código da branch. Workflow inclui Chromium e check Deno. Antes de merge/deploy: confirmar todos os resultados, realizar replay real de formato histórico e testes com usuários independentes, verificar idempotência concorrente no banco, versão pública e contrato autenticado de IA. A proteção CAS e confirmação da baixa não provam exclusão mútua de duas importações simultâneas; não liberar sem validar este cenário.
