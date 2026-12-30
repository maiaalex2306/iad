# Estratégia comercial — importação e análise de documentos (21/12/2026)
- Seleção múltipla de arquivos na aba Atas e conhecimento, com revisão de cada título/texto antes do registro. Limites existentes de 20 MB por original e 2 MB por texto.
- Documentos e originais privados continuam individuais. O lote registra os válidos e mantém os pendentes para correção. A deduplicação existente por hash é preservada.
- Selecione os documentos registrados e clique em **Analisar selecionados com IA**. A opção individual permanece. Cada análise usa exclusivamente a configuração de IA própria da empresa.
- O diálogo apresenta documentos finalizados, trecho atual, etapa de gravação, caracteres com checkpoint confirmado e tempo decorrido. Não utiliza progresso simulado. Os indicadores do resultado referem-se ao rascunho, não a validações ou aprovações.
- Respostas JSON inválidas ou sem estrutura estratégica recebem uma única nova tentativa mais concisa, no mesmo fluxo de IA. Recusas do provedor não são tratadas como JSON inválido. Nenhum JSON inválido é aplicado.
- Trechos de até 16 mil caracteres são analisados e gravados individualmente; a retomada utiliza checkpoints por documento no JSON da revisão, preservando o cursor legado. Não há migração SQL. Uma falha de IA não impede documentos independentes; conflito de gravação ou rascunho local não confirmado interrompe o lote para preservar as alterações.
- Após falha, confira o diálogo e retome os documentos pendentes. Não é necessário reenviar originais. Nenhum material é aprovado ou disparado automaticamente.
- Homologação real requer teste autenticado em ambiente autorizado, com os arquivos existentes e BYOK. Os testes automatizados utilizam serviço simulado, não consomem a chave da empresa.
