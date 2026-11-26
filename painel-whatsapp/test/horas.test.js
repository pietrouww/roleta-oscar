// Hora real das mensagens: o Chatwoot guarda a hora de chegada; quando o número sincroniza depois de ficar
// desconectado, mensagens de dias atrás entram como se fossem de agora. O painel usa a hora do WhatsApp.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HorasReais, jidDasMensagens } from '../src/horas.js';
import { CacheMensagens } from '../src/mensagens.js';
import { toClassifierMessages, toDisplayMessages } from '../src/chatwoot.js';

const quieto = { error() {}, info() {} };
const agora = Math.floor(Date.now() / 1000);
const DIA = 86400;
const JID = '554192721758@s.whatsapp.net';
// Chegaram agora (em lote), mas foram enviadas há dois dias
const brutas = () => [
  { id: 587, message_type: 0, created_at: agora - 60, content: 'Bom dia! Vc conseguiu o orçamento?', source_id: 'WAID:ACC2', sender_type: 'Contact', sender: { identifier: JID } },
  { id: 588, message_type: 1, created_at: agora - 59, content: 'Bom dia', source_id: 'WAID:2A0C', sender_type: 'User', sender: { name: 'Celular' } },
  { id: 589, message_type: 1, created_at: agora - 58, content: 'Consigo sim', source_id: 'WAID:2A3B', sender_type: 'User', sender: { name: 'Celular' } },
  { id: 590, message_type: 0, created_at: agora - 30, content: 'Obrigado', source_id: 'WAID:NOVA', sender_type: 'Contact', sender: { identifier: JID } },
  { id: 591, message_type: 2, created_at: agora - 20, content: 'Fulano adicionou pendencia' },
];
function evolucao(registros) {
  const chamadas = [];
  return {
    chamadas,
    configured: true,
    list: async () => [{ nome: 'atendimento' }, { nome: 'laboratorio' }],
    recentMessages: async (inst, jid) => { chamadas.push([inst, jid]); return registros[inst] || []; },
  };
}
const REG = { laboratorio: [
  { key: { id: 'ACC2', fromMe: false }, messageTimestamp: agora - 2 * DIA },
  { key: { id: '2A0C', fromMe: true }, messageTimestamp: String(agora - 2 * DIA + 16) },
  { key: { id: '2A3B', fromMe: true }, messageTimestamp: { low: agora - 2 * DIA + 34, high: 0 } },
  { key: { id: 'NOVA', fromMe: false }, messageTimestamp: agora - 31 }, // chegou na hora: diferença de 1 s
] };

test('troca a hora de chegada pela hora real do WhatsApp só quando há atraso de verdade', async () => {
  const evo = evolucao(REG);
  const h = new HorasReais({ evolution: evo, logger: quieto });
  const raw = await h.corrigir(brutas());
  assert.equal(jidDasMensagens(raw), JID);
  assert.equal(raw[0].created_at, agora - 2 * DIA);
  assert.equal(raw[0].chegou_em, agora - 60);
  assert.equal(raw[1].created_at, agora - 2 * DIA + 16);
  assert.equal(raw[2].created_at, agora - 2 * DIA + 34);
  assert.equal(raw[3].created_at, agora - 30, 'a que chegou na hora fica como está');
  assert.equal(raw[3].chegou_em, undefined);
  assert.equal(raw[4].created_at, agora - 20, 'aviso do sistema não tem hora do WhatsApp');
  // Segunda leitura: tudo conhecido, não consulta de novo
  const n = evo.chamadas.length;
  await h.corrigir(brutas());
  assert.equal(evo.chamadas.length, n);
});

test('mensagem sem registro não é consultada a cada leitura; sem Evolution nada muda', async () => {
  const evo = evolucao({});
  const h = new HorasReais({ evolution: evo, logger: quieto });
  const a = await h.corrigir(brutas());
  assert.equal(a[0].created_at, agora - 60);
  const n = evo.chamadas.length;
  await h.corrigir(brutas());
  assert.equal(evo.chamadas.length, n, 'não insiste logo em seguida');
  const semEvo = new HorasReais({ evolution: { configured: false }, logger: quieto });
  assert.equal((await semEvo.corrigir(brutas()))[0].created_at, agora - 60);
});

test('no painel: a conversa fica na ordem real, com a espera contada desde o envio', async () => {
  const client = { listMessages: async () => brutas() };
  const cache = new CacheMensagens(client, { horas: new HorasReais({ evolution: evolucao(REG), logger: quieto }) });
  const raw = await cache.obter(44, { max: 60 });
  assert.deepEqual(raw.map((m) => m.id), [587, 588, 589, 590, 591], 'ordem cronológica real');
  const msgs = toClassifierMessages(raw, {});
  assert.ok(Date.now() - msgs[0].at > 1.9 * DIA * 1000, 'a pergunta é de dois dias atrás, não de agora');
  const tela = toDisplayMessages(raw, {}, 44);
  assert.equal(tela[0].chegouEm, (agora - 60) * 1000);
  assert.equal(tela[3].chegouEm, undefined);
});

test('mensagem antiga sincronizada depois de uma recente vai para o lugar certo na conversa', async () => {
  const lista = [
    { id: 10, message_type: 0, created_at: agora - 3600, content: 'recente', source_id: 'WAID:R1', sender_type: 'Contact', sender: { identifier: JID } },
    { id: 11, message_type: 0, created_at: agora - 100, content: 'antiga que chegou depois', source_id: 'WAID:V1', sender_type: 'Contact', sender: { identifier: JID } },
  ];
  const evo = evolucao({ atendimento: [{ key: { id: 'R1' }, messageTimestamp: agora - 3600 }, { key: { id: 'V1' }, messageTimestamp: agora - 3 * DIA }] });
  const cache = new CacheMensagens({ listMessages: async () => lista }, { horas: new HorasReais({ evolution: evo, logger: quieto }) });
  const raw = await cache.obter(9);
  assert.deepEqual(raw.map((m) => m.id), [11, 10]);
});
