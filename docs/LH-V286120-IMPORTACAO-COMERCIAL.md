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

## Revisão de 10/12/2026 — recibos e segurança
- Migração `nuvem/migrations/20261210_lh_importacao_recibos.sql`: schema privado, RPCs autenticadas, reserva por entrega e identidade de pessoa/campanha, exclusão e recibo somente com prova no banco. Aplicada apenas em homologação.
- Teste SQL `nuvem/testes/lh-importacao-recibos-homolog.sql`: usuários e tenants sintéticos, rollback total. 11 verificações aprovadas em PostgreSQL; teste de duas sessões concorrentes de navegador continua necessário.
- Assistente de homologação v11 ativo com fonte igual à candidata; backup v10 em `backups/assistente-homolog-v10-pre-lh-20261210.ts`. Produção não modificada.
- A importação individual LH usa a mesma revisão do lote. A reserva permanece protegida se a confirmação falhar; reprocessamento na mesma sessão usa o mesmo token. Se sessão original for perdida, não autorizar reprocessamento cego: conciliar recibo e dados antes de liberar. A reserva não prova exclusão mútua entre contatos diferentes da mesma empresa nem sincronização dos descartes entre dispositivos.
- Textos longos ficam integralmente preservados no dossiê. A IA recebe até 6.000 caracteres de histórico por contato, com aviso explícito quando limitada; histórico bruto não vira evidência. A configuração LH precisa exportar o histórico completo.
- Não publicar antes de homologar navegador autenticado, recuperação de reserva perdida, prova de importação positiva e testes integrados. GitHub Actions apresentou falhas sem logs disponíveis.

## Revisão final — histórico integral e recuperação
- O limite fixo de 6.000 caracteres foi substituído por envio de todos os trechos (até 4.800 caracteres por trecho), com resumo contextual dos anteriores e sinalização de cobertura parcial. A transcrição integral continua nas observações. Troca de usuário/tenant/carteira interrompe as próximas chamadas.
- Reserva por entrega, pessoa e chaves de empresa (CNPJ validado, domínio, nome normalizado). Releitura após reservar. Contas independentes não são bloqueadas pela reserva; identidades ambíguas ou registros sem visibilidade permanecem para revisão.
- Token persistido por empresa/usuário no navegador, protegido por Web Locks. Recibo específico gravado na oportunidade e verificado no banco; recuperação automática de entrega já persistida antes da baixa. Se outro dispositivo não tem o token e não há prova gravada, a reserva permanece protegida: não expirar cegamente enquanto uma fila anterior pode conter gravações legítimas.
- Ordem obrigatória dos arquivos SQL para instalação em ambiente novo:
  1. `nuvem/migrations/20261210_lh_importacao_recibos.sql`
  2. `nuvem/migrations/20261210_lh_importacao_recibos_prova_visivel.sql`
  3. `nuvem/migrations/20261210_lh_recibo_prova_especifica_recuperacao.sql`
  4. `nuvem/migrations/20261210_lh_concorrencia_conta_pessoa.sql`
  Aplicados nessa ordem somente na homologação.
- Testes SQL atualizados: 14 verificações de reserva e 9 de prova/recuperação, em PostgreSQL real com perfis e empresas sintéticos, revertidos integralmente.
- Testes diretos de código: 55 verificações, incluindo lote simulado de 500 contatos e histórico longo; não constituem benchmark de latência real da IA nem homologação de navegador autenticado.
- Bloqueador externo: GitHub Actions devolve falha em todos os workflows do PR, sem passos/logs. O navegador de homologação não tem sessão autenticada disponível; o ambiente local de execução não resolve o host GitHub para clonar o projeto. Não declarar produção homologada sem evidência. A versão pública e o banco de produção não foram alterados por esta revisão.

## 22/12/2026 — confirmação e cancelamento
Antes da IA, consultar e reconciliar recibos específicos já comprovados; não reanalisar entregas concluídas. Nova resposta com ID distinto permanece disponível. Baixa apenas com recibo terminal. A falha de sincronização geral não impede a RPC de confirmar registros individuais efetivamente persistidos; sem prova, preservar a entrega. Exibir progresso real na confirmação, resultado do banco separado da baixa na ponte. Cancelar na busca ou revisão fecha o diálogo sem confirmar novos registros; uma chamada de IA já iniciada pode terminar, mas não inicia novos blocos nem reabre a revisão.

## v286.147 — desempenho da confirmação LH
Incidente Bio 22/12/2026: reserva às 22:03:44, último POST de gravação às 22:03:46, conclusão às 22:04:31 (46,65 s). O limite global de 45 s atrasava a prova específica. Após reservar, reler a carteira uma única vez, mantendo segurança do snapshot; após preparar os registros, disparar a sincronização e consultar imediatamente a RPC existente de conclusão. Reconsultar somente entregas sem prova com intervalos crescentes (500, 1000, 2000, 3000 e 4000 ms); não aguardar toda a carteira ficar ociosa, não baixar entrega sem prova, não reenviar dados. Se persistir pendência, manter fila e reserva. Mesma rotina para ponte legada e corporativa em todas as empresas. Não altera IA, histórico, permissões, estrutura de dados nem regras comerciais. Tempos em testes simulados não equivalem a benchmark em produção.
