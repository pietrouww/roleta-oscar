// Zerar pendências: as de antes de hoje (pela última mensagem) ou todas. Volta a valer se o cliente escrever de novo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { inicioDoDia } from '../src/time.js';
import { PendenciasEngine } from '../src/pendencias.js';

test('início do dia no fuso de São Paulo', () => {
  // 03/12/2026 17:10 em São Paulo = 20:10 UTC; meia-noite local = 03:00 UTC
  assert.equal(new Date(inicioDoDia('America/Sao_Paulo', new Date('2026-12-03T20:10:00Z'))).toISOString(), '2026-12-03T03:00:00.000Z');
  // 00:30 em São Paulo (03:30 UTC) ainda é o mesmo dia
  assert.equal(new Date(inicioDoDia('America/Sao_Paulo', new Date('2026-12-04T03:30:00Z'))).toISOString(), '2026-12-04T03:00:00.000Z');
  assert.equal(new Date(inicioDoDia('UTC', new Date('2026-12-03T20:10:00Z'))).toISOString(), '2026-12-03T00:00:00.000Z');
});

function motor() {
  const marcas = {};
  const store = {
    getMarks: () => marcas,
    setMark: (id, tipo, v) => { marcas[id] ||= {}; if (v == null) delete marcas[id][tipo]; else marcas[id][tipo] = v; },
  };
  const e = new PendenciasEngine({ client: {}, config: { chatwoot: {}, rules: {}, labels: {}, ia: {} }, marcas: store, logger: { error() {}, info() {} } });
  return { e, marcas };
}
const hoje = inicioDoDia('America/Sao_Paulo');
const item = (id, ultimaAt) => ({ id, ultimaMsg: id * 10, ultimaAt, since: ultimaAt });

test('zera só as de antes de hoje; as de hoje ficam', () => {
  const { e, marcas } = motor();
  e.last = { updatedAt: Date.now(), items: [item(1, hoje - 86400000), item(2, hoje + 3600000), item(3, hoje - 60000)], adiadas: [item(4, hoje - 5 * 86400000)] };
  const r = e.zerar({ ate: hoje, por: 'Rogério' });
  assert.equal(r.zeradas, 3);
  assert.deepEqual(Object.keys(marcas).map(Number).sort(), [1, 3, 4]);
  assert.deepEqual({ ultimaMsg: marcas[1].dispensa.ultimaMsg, por: marcas[1].dispensa.por, zerado: marcas[1].dispensa.zerado }, { ultimaMsg: 10, por: 'Rogério', zerado: true });
  assert.equal(e.last.updatedAt, 0, 'a próxima consulta refaz a lista');
});

test('zerar todas inclui as de hoje', () => {
  const { e } = motor();
  e.last = { updatedAt: Date.now(), items: [item(1, hoje - 86400000), item(2, hoje + 3600000)], adiadas: [] };
  assert.equal(e.zerar({ por: 'Ana' }).zeradas, 2);
});

test('zera também conversas antigas que ainda não estavam na lista (esperando a IA)', () => {
  const { e, marcas } = motor();
  e.last = { updatedAt: Date.now(), items: [item(1, hoje - 86400000)], adiadas: [] };
  e.vistas = new Map([[1, item(1, hoje - 86400000)], [5, item(5, hoje - 6 * 86400000)], [6, item(6, hoje + 60000)]]);
  const r = e.zerar({ ate: hoje, por: 'Rogério' });
  assert.equal(r.zeradas, 1);
  assert.equal(r.conversas, 2);
  assert.deepEqual(Object.keys(marcas).map(Number).sort(), [1, 5]);
  assert.equal(marcas[5].dispensa.ultimaMsg, 50);
});
