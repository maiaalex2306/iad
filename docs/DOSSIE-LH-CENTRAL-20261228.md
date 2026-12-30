# Dossiê operacional Linked Helper — 28/12/2026
Base oficial v286.169, commit 695f2cd2a5ea93b212c40e5e5aee8f9fe7c41d84. Diagnóstico por código e consulta somente leitura em produção. Sem exposição de credenciais.

| Empresa | Transporte | Situação comprovada |
|---|---|---|
| Bio Water Care - Vale do Paraíba | Ponte legada por empresa (URL e chave existentes); sem conexões LH novas | 51 recibos importados; manter integralmente endpoints, chaves, campanhas e baixa existentes |
| Gass System | Duas conexões novas ativas: corporativa e individual “Minha ponte LH — Gestor e SDRs” | Individual: 2 entradas persistidas, 0 sem baixa; corporativa: 0 entradas. 1 recibo importado. Também existe configuração legada, cuja leitura foi recusada na sessão do gestor; não usar como fallback automático |
| Irrah Tech | Conexão corporativa ativa; sem configuração legada | 0 entradas persistidas, 0 recibos; recebimento real ainda não homologado |
| Novas empresas | Conexão corporativa automática pelo provisionamento existente; individuais apenas quando necessárias | Ativação exige webhook da conexão correta e entrega de teste; não pressupor funcionamento pela presença de credencial |

## Fluxo técnico preservado
Legado: Linked Helper → Worker/balde da empresa → IADIntegracoes.buscar('lh') → classificarEEntregar → revisão humana → processarLoteLH → reserva/recibo no servidor → confirmação de baixa no Worker. LinkLeads mantém seu fluxo separado. Resgate histórico continua explícito.
Novo: Linked Helper → Worker/conexão → Edge lh-conexao → fila persistida → distribuição opcional conforme papel → iad_lh_conexoes_importaveis / iad_lh_importaveis (máximo 100 por revisão) → mesmo importador, reserva/recibos e baixa da fila. A fila de consulta iad_lh_fila é histórico paginado, não indicador de pendências totais. Gestor pode distribuir; vendedor importa entregas autorizadas, sem acesso ampliado. Finder não vira importação da carteira comercial.

## Padronização visual
Pipeline: somente Lista, Kanban e + Oportunidade no cabeçalho. Gestão Comercial → Recebimentos LH: receber, revisar/importar, distribuir quando aplicável e consultar resultado. Configuração: credenciais e manutenção; operação encaminhada à Gestão Comercial. LinkLeads legado permanece disponível em ação secundária nessa central. Sem troca de chaves ou mudança de regras de classificação, persistência, baixa, IA por empresa ou campanhas. Preferir última conexão selecionada na sessão por empresa; explicitar escopo e não presumir que conexão corporativa recebe dados da individual. Help contextual com data-ajuda e data-ajuda-titulo. Usuários comuns recebem somente área de recebimentos, sem acesso a carteiras administrativas ou distribuição. Não chamar IA ao consultar fila.
