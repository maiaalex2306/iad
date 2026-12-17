import {createHandler} from './core.mjs';
Deno.serve(createHandler({base:Deno.env.get('SUPABASE_URL')||'',pub:Deno.env.get('IAD_CHAVE_PUBLICA')||Deno.env.get('SUPABASE_ANON_KEY')||'',service:Deno.env.get('IAD_CHAVE_SECRETA')||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',origin:Deno.env.get('IAD_LH_BRIDGE_ORIGIN')||''}));
