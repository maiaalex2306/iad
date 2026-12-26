# Central de criação — continuidade operacional (v286.162 candidata)

- O CSV pode ser registrado antes da aprovação do briefing, com escopo local de gestor, empresa, segmento e campanha.
- A aprovação do briefing recupera essa base automaticamente quando ainda não existe um lote operacional. Não repete a leitura do arquivo ou chama IA.
- O lote operacional mantém a identidade do briefing aprovado. Se houver outro briefing, bases anteriores do mesmo contexto podem ser recuperadas por escolha explícita; somente dados originais e conferência do CSV são reaproveitados. Classificações, textos, auditorias e aprovações anteriores permanecem intactos na origem. Legados sem segmento são oferecidos somente na mesma revisão e quando o código da campanha pertence inequivocamente a um segmento.
- Linhas e metadados do CSV são gravados atomicamente no IndexedDB. Não se altera o banco de produção. O compartilhamento em nuvem continua explícito para não ampliar silenciosamente o acesso aos dados pessoais.
- O Log principal recebe início da importação, totais conciliados, recuperação, erros e checkpoints das ações de lote. Não são incluídas linhas do CSV ou chaves.
- Após conferir o CSV, use Ir para classificação A/B/C. Aprove os elegíveis e baixe o CSV A/B/C. Na fase Geração de Conteúdo, gere cinco exemplos, confirme os LIKE não aplicáveis quando necessário, aprove a amostra, produza o restante, audite e aprove os materiais e a planilha final. Baixe o CSV completo e o arquivo de variáveis LH.
- A investigação do incidente não identificou o arquivo CSV original nem teve acesso ao IndexedDB do navegador afetado. Os testes automatizados utilizam dados fictícios e IA simulada; a homologação operacional real requer o CSV e a chave da empresa.
- Sem mudança no motor MLV, Challenger, campanhas, backend, isolamento ou prompts.
