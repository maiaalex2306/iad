import test from 'node:test';
import assert from 'node:assert/strict';
import {ETAPAS,criarCatalogoPadrao,normalizar,resolverEtapa} from '../src/multipipeline-core.mjs';
function casos(test,eq,throws){
 const a={nome:"Visita técnica",funcao_comercial:"Diagnóstico",cor:"#00aa00"},b={nome:"Contrato",funcao_comercial:"Venda"};
 test("o padrão conserva as oito etapas e ordem",()=>{eq(criarCatalogoPadrao().map(e=>e.nome),ETAPAS);eq(criarCatalogoPadrao().at(-1).tipo,"ganha")});
 test("nomes próprios e ordens independentes",()=>{eq(normalizar(" Projetos ",[a,{nome:"Engenharia",funcao_comercial:"Diagnóstico"},b]),{nome:"Projetos",etapas:[{nome:"Visita técnica",ordem:1,funcao_comercial:"Diagnóstico",tipo:"aberta",cor:"#00AA00"},{nome:"Engenharia",ordem:2,funcao_comercial:"Diagnóstico",tipo:"aberta",cor:"#64748B"},{nome:"Contrato",ordem:3,funcao_comercial:"Venda",tipo:"ganha",cor:"#64748B"}]})});
 test("rejeita duplicação de nomes e venda intermediária",()=>{throws(()=>normalizar("A",[a,{...a,nome:" visita TÉCNICA "},b]));throws(()=>normalizar("A",[b,a]));throws(()=>normalizar("A",[a,{...a,nome:"B"}]))});
 test("rejeita entrada inválida",()=>{throws(()=>normalizar("",[a,b]));throws(()=>normalizar("A",[b]));throws(()=>normalizar("A",[{...a,cor:"url(evil)"},b]));throws(()=>normalizar("A",[{...a,funcao_comercial:"inventada"},b]))});
 const e={id:"e",ativo:true,tenant_id:"t",pipeline_id:"p",nome:"Visita",funcao_comercial:"Diagnóstico"};
 const catalogo=[{id:"p",tenant_id:"t",ativo:true,etapas:[e]}];
 test("resolução por identificador, não por nome",()=>{eq(resolverEtapa(catalogo,"t","p","e"),e);eq(resolverEtapa([{...catalogo[0],etapas:[{...e,nome:"Inspeção"}]}],"t","p","e").nome,"Inspeção")});
 test("rejeita cruzamento de empresa ou pipeline",()=>{throws(()=>resolverEtapa(catalogo,"outra","p","e"));throws(()=>resolverEtapa(catalogo,"t","outra","e"));throws(()=>resolverEtapa([{...catalogo[0],etapas:[{...e,tenant_id:"outra"}]}],"t","p","e"));throws(()=>resolverEtapa([{...catalogo[0],etapas:[{...e,pipeline_id:"outra"}]}],"t","p","e"))});
 test("rejeita catálogo ou etapa inativa",()=>{throws(()=>resolverEtapa([{...catalogo[0],ativo:false}],"t","p","e"));throws(()=>resolverEtapa([{...catalogo[0],etapas:[{...e,ativo:false}]}],"t","p","e"))});
}
casos(test,assert.deepEqual,assert.throws);
