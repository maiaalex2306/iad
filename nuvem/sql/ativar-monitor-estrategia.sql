-- Executar após as migrações fundação, operação, monitor e monitor_ticket.
-- O ticket descartável evita credenciais reutilizáveis na fila HTTP.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('iad-estrategia-monitor','*/15 * * * *','select iad_estrategia_interno.disparar_monitor();');
