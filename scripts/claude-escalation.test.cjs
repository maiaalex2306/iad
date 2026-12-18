'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname,'../nuvem/funcoes/assistente/index.ts'),'utf8');
test('escalonamento é reversível via secret e nunca altera a regra de validação', () => {
  assert.match(source, /segredo\('IA_ESCALONAMENTO'\)\.toLowerCase\(\) !== 'false'/);
  assert.match(source, /primeiroRapido && !json/);
  assert.match(source, /tetoDeSaida\(tipo, quantosLeads\), false, quem/);
  assert.match(source, /if \(tipo === 'segmentos'\) return responderIA\(validarSegmentos\(json, ctx\)\)/);
});
test('lote de segmentos não sobe por tamanho e resposta válida não repete', () => {
  assert.match(source, /tipo !== 'segmentos' &&/);
  assert.match(source, /escalonamentoAtivo && primeiroRapido && !json/);
  assert.match(source, /entrada\.length > 10000/);
});
