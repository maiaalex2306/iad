-- Incidente de 22/12/2026: revisão acumulada atingiu 2 MB.
-- Ampliar limite sem descartar fontes, histórico ou alterar permissões.
set local lock_timeout='3s';
alter table public.iad_estrategia_revisoes
 drop constraint iad_estrategia_revisoes_conteudo_check,
 add constraint iad_estrategia_revisoes_conteudo_check check(jsonb_typeof(conteudo)='object' and octet_length(conteudo::text)<=16000000) not valid;
alter table public.iad_estrategia_revisoes validate constraint iad_estrategia_revisoes_conteudo_check;
