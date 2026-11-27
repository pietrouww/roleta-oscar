// Pendência só quando o CLIENTE falou e espera a equipe. Não é pendência quando a vez é do cliente
// (a equipe perguntou, pediu algo ou mandou orçamento) nem quando o cliente só agradeceu ou se despediu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, buildMatchers } from '../src/classifier.js';
import { esperaCliente } from '../src/pendencias.js';

const m = buildMatchers({});
const agora = Date.now();
const min = (n) => agora - n * 60000;
const cli = (id, n, text) => ({ id, at: min(n), dir: 'in', author: 'cliente', text });
const eq = (id, n, text) => ({ id, at: min(n), dir: 'out', author: 'celular', name: 'Equipe', text });
const ver = (msgs) => classify(msgs, { now: agora, matchers: m, rules: { waitMinMinutes: 2, promiseMinMinutes: 0 } });

test('agradecimento, elogio ou despedida do cliente no fim não é pendência', () => {
  for (const fim of ['Perfeito, muito obrigado pela atenção', 'Obrigada pelo atendimento 🙏', 'Chegou certinho aqui, valeu', 'Combinado, até segunda',
    'Ótimo, obrigada! Tenha um bom dia', 'Muito obrigado, ficou ótimo!', 'Ok vou ver aqui e te falo', 'Perfeito obrigado! Amanhã levo aí', 'Bom final de semana']) {
    const r = ver([cli(1, 90, 'Qual o valor da bateria do 13?'), eq(2, 80, 'Fica R$ 350,00 com garantia de 90 dias'), cli(3, 60, fim)]);
    assert.equal(r.pending, false, fim);
  }
});

test('mas se o cliente pergunta ou pede algo novo junto, é pendência', () => {
  for (const fim of ['Obrigado! E a garantia?', 'ok mas quanto fica pra parcelar?', 'Valeu, consegue me mandar a nota?']) {
    const r = ver([cli(1, 90, 'Qual o valor?'), eq(2, 80, 'R$ 350,00'), cli(3, 60, fim)]);
    assert.equal(r.pending, true, fim);
  }
});

test('equipe esperando o cliente não é promessa: "qual o modelo?", "me manda foto", "fico no aguardo"', () => {
  for (const t of ['Deixa eu ver aqui, qual o modelo do seu iPhone?', 'Vou verificar, pode me mandar uma foto da tela?', 'Fico no aguardo do seu retorno', 'Estamos aguardando seu pix para liberar']) {
    assert.equal(m.isPromise(t), false, t);
    assert.equal(ver([cli(1, 90, 'Quanto fica a troca de tela?'), eq(2, 60, t)]).pending, false, t);
  }
});

test('promessa de verdade continua pendente, inclusive "amanhã te aviso"', () => {
  for (const t of ['Vou verificar e já te retorno', '350,00 já com Office, amanhã te aviso, ainda pela manhã', 'Estamos aguardando a peça chegar', 'Um momento, vou ver aqui. Tudo bem?']) {
    const r = ver([cli(1, 90, 'Tem a peça?'), eq(2, 60, t)]);
    assert.equal(r.pending, true, t);
    assert.equal(r.flags[0].type, 'retorno_prometido', t);
  }
});

test('próximo passo "aguardar o cliente" na análise não vira pendência', () => {
  assert.equal(esperaCliente('Aguardar o cliente responder sobre o valor da bateria original.'), true);
  assert.equal(esperaCliente('Aguardar retorno do cliente'), true);
  assert.equal(esperaCliente('Esperar a decisão do cliente sobre o orçamento'), true);
  assert.equal(esperaCliente('Enviar o orçamento para o cliente.'), false);
  assert.equal(esperaCliente('Aguardar a peça chegar e avisar o cliente'), false);
  assert.equal(esperaCliente('Aguardar que o cliente traga o aparelho'), true);
});
