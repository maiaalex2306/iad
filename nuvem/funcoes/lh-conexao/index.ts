import {createHandler,resolverConfigLH} from './core.mjs';
const config=resolverConfigLH((name:string)=>Deno.env.get(name));
console.info('IAD_LH_CONFIG_STATUS',JSON.stringify({base:!!config.base,publica:!!config.pub,servico:!!config.service,origem:!!config.origin,origemExplicita:!!Deno.env.get('IAD_LH_BRIDGE_ORIGIN')}));
Deno.serve(createHandler(config));
