// App de atendimento: módulo Conversas (acompanhar tudo, mídias, responder) e módulo Pendências (análise).
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TIPO = {
  manual: { label: 'Marcada pela equipe', cls: 'e-manual' },
  pediu_atendente: { label: 'Pediu atendente', cls: 'e-atendente' },
  retorno_prometido: { label: 'Retorno prometido', cls: 'e-promessa' },
  sem_resposta: { label: 'Sem resposta', cls: 'e-sem' },
};
const rotuloPend = (f) => (f.viaIa && (f.type || f.tipo) === 'pediu_atendente' ? 'IA chamou a equipe' : TIPO[f.type || f.tipo].label);
const nomeIa = (a) => (a?.iaNome ? `IA ${a.iaNome}` : 'IA');
const URG = { alta: { label: 'Urgente', cls: 'u-alta' }, media: { label: 'Normal', cls: 'u-media' }, baixa: { label: 'Sem pressa', cls: 'u-baixa' } };
const MIDIA_NOME = { audio: 'Áudio', imagem: 'Foto', video: 'Vídeo', arquivo: 'Arquivo', local: 'Localização', contato: 'Contato' };
const CHECKS = '<svg aria-hidden="true" width="17" height="11" viewBox="0 0 17 11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1 6l3 3 6-7.5"></path><path d="M7 9l1 1 6-8.5"></path></svg>';
const IC_PINO = '<svg class="pino" role="img" aria-label="Fixada" width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M15.5 2.5l6 6-2 .8-3 3 .6 5.2-1.6 1.6-4.4-4.4-5.3 5.3-1.4-.1-.1-1.4 5.3-5.3L5.2 8.8l1.6-1.6 5.2.6 3-3z"></path></svg>';
const IC_MIDIA = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.5l-8.5 8.5a5.5 5.5 0 0 1-7.8-7.8l9-9a3.7 3.7 0 0 1 5.2 5.2l-9 9a1.8 1.8 0 0 1-2.6-2.6l8.3-8.3"></path></svg>';

// Aberto como aba "Pendências" dentro do Chatwoot (Dashboard App)
const EMBUTIDO = new URLSearchParams(location.search).get('embed') === '1' || window.self !== window.top;
if (EMBUTIDO) document.documentElement.classList.add('embutido');
const LARGO = window.matchMedia('(min-width: 900px)');

const state = {
  me: null,
  tela: null,
  sub: 'agora',
  conversas: [],
  inboxes: [],
  fConv: 'abertas',
  fConvNumero: 'todos',
  buscaConv: '',
  pend: null,
  fTipo: 'todos',
  fNumero: 'todos',
  verif: null,
  dia: null,
  hora: null,
  sel: new Set(), // conversas marcadas para o relatório (Verificações)
  chat: null, // { id, conv, mensagens, pendencia, marca, url, max }
  convAtualChatwoot: null,
};

async function api(path, opts = {}) {
  const res = await fetch(path, {
    method: opts.method || 'GET',
    headers: opts.body ? { 'Content-Type': 'application/json' } : {},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: 'same-origin',
  });
  if (res.status === 401 && !path.endsWith('/login')) {
    mostrarLogin();
    throw new Error('Sessão expirada');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.erro || `Erro ${res.status}`);
  return data;
}

/** Só mexe na tela se o conteúdo mudou (atualizações automáticas não redesenham à toa). Devolve true se mudou. */
function setHTML(el, html) {
  if (el._html === html) return false;
  el.innerHTML = html;
  el._html = html;
  return true;
}

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

// ---------- Formatação ----------
function tempo(min) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h${String(min % 60).padStart(2, '0')}`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}
const hhmm = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
function mesmoDia(a, b) { return new Date(a).toDateString() === new Date(b).toDateString(); }
function diaTexto(ms) {
  const hoje = new Date();
  if (mesmoDia(ms, hoje)) return 'Hoje';
  const ontem = new Date(hoje);
  ontem.setDate(hoje.getDate() - 1);
  if (mesmoDia(ms, ontem)) return 'Ontem';
  return new Date(ms).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
}
function quando(ms) {
  const t = diaTexto(ms);
  return t === 'Hoje' ? hhmm(ms) : t === 'Ontem' ? 'Ontem' : new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}
function fone(p) {
  const d = String(p || '').replace(/\D/g, '');
  const m = d.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : p || '';
}
function iniciais(nome) {
  const partes = String(nome || '?').trim().split(/\s+/).filter((p) => /\p{L}|\d/u.test(p));
  return ((partes[0]?.[0] || '?') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}
// Monograma neutro, como nos Contatos do iPhone
function corAvatar() {
  return 'var(--avatar)';
}
const etqNumero = (inbox) => (inbox ? `<span class="etq e-numero" style="--c:${esc(inbox.color.fg)};--c-d:${esc(inbox.color.bg)}">${esc(inbox.name)}</span>` : '');
/** Texto de mensagem: seguro, com links clicáveis e *negrito* do WhatsApp. */
function textoMsg(t) {
  return esc(t)
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s.,!?:;)])/g, '$1<b>$2</b>');
}
function vazio(titulo, texto) {
  return `<div class="vazio">
    <svg aria-hidden="true" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M8 12.5l2.5 2.5 5.5-6"></path></svg>
    <p class="grande">${esc(titulo)}</p><p class="sec pequeno">${esc(texto)}</p></div>`;
}

// ---------- Login ----------
function mostrarLogin() {
  $('#app').hidden = true;
  $('#login').hidden = false;
}
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  $('#login-erro').textContent = '';
  const btn = e.target.querySelector('button');
  btn.disabled = true;
  try {
    await api('/api/login', { method: 'POST', body: { email: f.get('email'), senha: f.get('senha') } });
    await iniciar();
  } catch (err) {
    $('#login-erro').textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

// ---------- Navegação ----------
function irPara(tela) {
  state.tela = tela;
  for (const t of ['conversas', 'pendencias', 'ajustes']) $(`#tela-${t}`).hidden = t !== tela;
  $$('.nav-btn').forEach((b) => (b.dataset.tela === tela ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  $('#app').dataset.tela = tela;
  if (tela === 'conversas') {
    if (state.conversas.length) desenharConversas(); // mostra na hora o que já tem; a atualização vem em seguida
    carregarConversas();
  }
  if (tela === 'pendencias') abrirSub(state.sub);
  if (tela === 'ajustes') abrirAjustes();
}
$$('.nav-btn').forEach((b) => b.addEventListener('click', () => {
  if (!LARGO.matches) fecharChat();
  irPara(b.dataset.tela);
}));

// =====================================================================
// MÓDULO CONVERSAS
// =====================================================================
let buscaConversas = null; // evita pedidos repetidos ao mesmo tempo
let seqConversas = 0;
/** `forcar`: depois de uma ação da equipe, pede de novo mesmo que já haja um pedido em curso. */
function carregarConversas(forcar = false) {
  const status = state.fConv === 'resolvidas' ? 'resolved' : 'open';
  if (!forcar && buscaConversas?.status === status) return buscaConversas.p;
  const seq = ++seqConversas;
  const p = (async () => {
    try {
      const r = await api(`/api/conversas?status=${status}`);
      if (seq !== seqConversas) return; // já há um pedido mais novo (outro filtro ou depois de uma ação)
      state.conversas = r.conversas;
      if (r.inboxes.length) state.inboxes = r.inboxes;
      desenharConversas();
    } catch (err) {
      if (!state.conversas.length) setHTML($('#lista-conversas'), `<li>${vazio('Não foi possível carregar', err.message)}</li>`);
    } finally {
      if (buscaConversas?.p === p) buscaConversas = null;
    }
  })();
  buscaConversas = { status, p };
  return p;
}

function previaHTML(c) {
  const p = c.preview;
  if (!p) return '<span class="conv-prev"><span>Sem mensagens</span></span>';
  const midia = p.midia ? `${IC_MIDIA}<span>${esc(p.texto || MIDIA_NOME[p.midia] || 'Arquivo')}</span>` : `<span>${esc(p.texto || '…')}</span>`;
  return `<span class="conv-prev">${p.dir === 'out' ? CHECKS : ''}${midia}</span>`;
}

function desenharConversas() {
  if (state.tela !== 'conversas') return;
  const lista = state.conversas;
  const meu = state.me.usuario.id;
  const filtros = [
    { id: 'abertas', nome: 'Abertas' },
    { id: 'naolidas', nome: 'Não lidas' },
    { id: 'pendentes', nome: 'Pendentes' },
    { id: 'ia', nome: '✦ Com a IA' },
    { id: 'minhas', nome: 'Minhas' },
    { id: 'resolvidas', nome: 'Resolvidas' },
  ];
  const conta = { naolidas: lista.filter((c) => c.unread).length, pendentes: lista.filter((c) => c.pendente).length, ia: lista.filter((c) => c.atendimento?.por === 'ia').length };
  setHTML($('#filtros-conversas'), filtros.map((f) =>
    `<button class="pilula" data-f="${f.id}" aria-pressed="${state.fConv === f.id}">${f.nome}${conta[f.id] && state.fConv !== 'resolvidas' ? ` <span class="n">${conta[f.id]}</span>` : ''}</button>`).join(''));

  const nums = state.inboxes;
  $('#numeros-conversas').hidden = nums.length < 2;
  setHTML($('#numeros-conversas'), [{ id: 'todos', name: 'Todos os números' }, ...nums].map((n) =>
    `<button class="pilula" data-n="${n.id}" aria-pressed="${String(state.fConvNumero) === String(n.id)}">${n.color ? `<span class="pt" style="--c:${esc(n.color.fg)};--c-d:${esc(n.color.bg)}"></span>` : ''}${esc(n.name)}</button>`).join(''));

  const q = state.buscaConv;
  const itens = lista.filter((c) =>
    (state.fConv !== 'naolidas' || c.unread)
    && (state.fConv !== 'pendentes' || c.pendente)
    && (state.fConv !== 'ia' || c.atendimento?.por === 'ia')
    && (state.fConv !== 'minhas' || c.assigneeId === meu)
    && (state.fConvNumero === 'todos' || String(c.inbox.id) === String(state.fConvNumero))
    && (!q || [c.contactName, c.contactPhone, fone(c.contactPhone), c.preview?.texto, c.assigneeName].join(' ').toLowerCase().includes(q)));

  const naoLidas = lista.reduce((s, c) => s + (c.unread ? 1 : 0), 0);
  const b = $('#badge-conversas');
  b.hidden = !naoLidas || state.fConv === 'resolvidas';
  b.textContent = naoLidas;
  $('#conversas-info').textContent = `${lista.length} ${state.fConv === 'resolvidas' ? 'resolvidas recentes' : 'abertas'}`;

  setHTML($('#lista-conversas'), itens.length ? itens.map((c) => `
    <li class="conv">
      <button class="conv-linha ${c.fixada ? 'fixada' : ''}" data-abrir="${c.id}">
        <span class="avatar" style="background:${corAvatar(c.contactName)}" aria-hidden="true">${esc(iniciais(c.contactName))}</span>
        <span class="conv-corpo">
          <span class="conv-l1"><span class="conv-nome">${esc(c.contactName)}</span><span class="conv-hora ${c.unread ? 'nova' : ''}">${c.fixada ? IC_PINO : ''}${quando(c.lastActivityAt)}</span></span>
          <span class="conv-l2">${previaHTML(c)}${c.unread ? `<span class="bolinha" aria-label="${c.unread} não lidas">${c.unread}</span>` : ''}</span>
          <span class="etqs">${etqNumero(c.inbox)}${c.pendente ? `<span class="etq ${TIPO[c.pendente.tipo].cls}">${rotuloPend(c.pendente)} · ${tempo(c.pendente.minutos)}</span>` : ''}${c.atendimento?.por === 'ia' && !c.pendente?.viaIa ? `<span class="etq e-ia">✦ ${esc(nomeIa(c.atendimento))} atendendo</span>` : ''}${c.adiada ? '<span class="etq e-resp">Adiada</span>' : ''}${c.continuouEm && !c.pendente ? `<span class="etq e-resp">Continuou no ${esc(c.continuouEm.nome || 'outro número')}</span>` : ''}${c.assigneeName ? `<span class="etq e-resp">${esc(c.assigneeName)}</span>` : ''}</span>
        </span>
      </button>
    </li>`).join('') : `<li>${vazio('Nenhuma conversa', q ? 'Nada encontrado com essa pesquisa.' : 'Nada com esse filtro.')}</li>`);
  marcarAtiva();
}

/** Destaca na lista a conversa aberta, sem redesenhar a lista. */
function marcarAtiva() {
  const id = state.chat ? String(state.chat.id) : '';
  for (const el of $$('#lista-conversas .conv-linha')) el.classList.toggle('ativa', el.dataset.abrir === id);
}

// Um ouvinte só para a lista e os filtros (não precisa religar a cada atualização)
$('#lista-conversas').addEventListener('click', (e) => {
  const el = e.target.closest('[data-abrir]');
  if (el) abrirChat(Number(el.dataset.abrir));
});
// Ao encostar o dedo (ou o mouse) já começa a buscar as mensagens: quando o toque termina, a conversa abre pronta
$('#lista-conversas').addEventListener('pointerdown', (e) => {
  const el = e.target.closest('[data-abrir]');
  if (el && !EMBUTIDO) buscarChat(Number(el.dataset.abrir), chatGuardado.get(Number(el.dataset.abrir))?.max || 80);
}, { passive: true });
$('#filtros-conversas').addEventListener('click', (e) => {
  const b = e.target.closest('.pilula');
  if (!b) return;
  const mudouStatus = (b.dataset.f === 'resolvidas') !== (state.fConv === 'resolvidas');
  state.fConv = b.dataset.f;
  if (mudouStatus) {
    state.conversas = [];
    desenharConversas();
    setHTML($('#lista-conversas'), '<li><p class="sec pequeno centro carregando">Carregando…</p></li>');
    carregarConversas();
  } else desenharConversas();
});
$('#numeros-conversas').addEventListener('click', (e) => {
  const b = e.target.closest('.pilula');
  if (!b) return;
  state.fConvNumero = b.dataset.n;
  desenharConversas();
});
$('#busca-conversas').addEventListener('input', (e) => {
  state.buscaConv = e.target.value.trim().toLowerCase();
  desenharConversas();
});

// =====================================================================
// CONVERSA ABERTA (mensagens, mídias, responder)
// =====================================================================
function acharConversa(id) {
  return state.conversas.find((c) => c.id === id)
    || [...(state.pend?.items || []), ...(state.pend?.adiadas || []), ...(state.verif?.items || [])].find((i) => i.id === id)
    || null;
}

// Conversas já abertas ficam guardadas: reabrir mostra as mensagens na hora e confere novidades em seguida
const chatGuardado = new Map(); // id -> { mensagens, pendencia, marca, url, temMais, continuouEm, max }
function guardarChat(ch) {
  chatGuardado.delete(ch.id);
  chatGuardado.set(ch.id, { mensagens: ch.mensagens, pendencia: ch.pendencia, marca: ch.marca, url: ch.url, temMais: ch.temMais, continuouEm: ch.continuouEm, atendimento: ch.atendimento, max: ch.max });
  if (chatGuardado.size > 40) chatGuardado.delete(chatGuardado.keys().next().value);
}
const buscasChat = new Map(); // "id:max" -> { p, at }: pedido em curso ou recém-chegado (pré-busca ao tocar)
function buscarChat(id, max) {
  const chave = `${id}:${max}`;
  const b = buscasChat.get(chave);
  if (b && Date.now() - b.at < 3000) return b.p;
  const p = api(`/api/conversas/${id}?max=${max}`);
  p.catch(() => buscasChat.delete(chave));
  buscasChat.set(chave, { p, at: Date.now() });
  if (buscasChat.size > 20) buscasChat.delete(buscasChat.keys().next().value);
  return p;
}

async function abrirChat(id, dica = null) {
  if (EMBUTIDO) {
    const item = acharConversa(id);
    if (item?.url) window.open(item.url, '_top');
    return;
  }
  if (state.chat?.id === id) return;
  $$('#chat-mensagens audio, #chat-mensagens video').forEach((m) => m.pause());
  limparCompositor();
  const conv = acharConversa(id) || dica || { id, contactName: `Conversa ${id}`, contactPhone: '' };
  const g = chatGuardado.get(id);
  state.chat = { id, conv, mensagens: [], pendencia: g?.pendencia || null, marca: g?.marca || {}, url: g?.url || '', temMais: g?.temMais || false, continuouEm: g?.continuouEm || null, atendimento: g?.atendimento || conv?.atendimento || null, max: g?.max || 80 };
  $('#chat').hidden = false;
  $('#app').classList.add('tem-chat');
  $('#chat-nome').textContent = conv.contactName;
  $('#chat-avatar').textContent = iniciais(conv.contactName);
  $('#chat-avatar').style.background = corAvatar(conv.contactName);
  $('#chat-sub').textContent = [fone(conv.contactPhone), conv.inbox?.name].filter(Boolean).join(' · ');
  $('#chat-texto').value = '';
  campo.style.height = 'auto';
  definirNota(false);
  fecharRapidas();
  const pode = state.me.usuario.podeResponder;
  $('#chat-como').textContent = pode ? `Respondendo como ${state.me.usuario.name}` : 'Para responder por aqui, saia e entre de novo no painel.';
  $('#chat-texto').disabled = !pode;
  $('#chat-enviar').disabled = !pode;
  $('#chat-anexar').disabled = !pode;
  $('#chat-rapidas-btn').disabled = !pode;
  $('#chat-nota').hidden = !pode;
  $('#chat-mic').disabled = !pode;
  atualizarBotoesEnvio();
  if (g) {
    desenharMensagens(g.mensagens);
    desenharFaixaPendencia();
  } else {
    $('#chat-mensagens').innerHTML = '<p class="sec pequeno centro carregando">Carregando mensagens…</p>';
    $('#chat-pendencia').hidden = true;
  }
  marcarAtiva();
  await atualizarChat(!g);
}

function fecharChat() {
  // Para qualquer áudio ou vídeo tocando
  $$('#chat-mensagens audio, #chat-mensagens video').forEach((m) => m.pause());
  limparCompositor();
  state.chat = null;
  $('#chat').hidden = true;
  $('#app').classList.remove('tem-chat');
  marcarAtiva();
}
$('#chat-voltar').addEventListener('click', fecharChat);

function anexoHTML(a) {
  if (a.tipo === 'imagem') return `<button class="m-foto" data-foto="${esc(a.url)}" aria-label="Ampliar foto"><img src="${esc(a.url)}" alt="Foto enviada na conversa" loading="lazy"></button>`;
  if (a.tipo === 'audio') return `<audio class="m-audio" controls preload="none" src="${esc(a.url)}"></audio>`;
  if (a.tipo === 'video') return `<video class="m-video" controls preload="metadata" playsinline src="${esc(a.url)}"></video>`;
  if (a.tipo === 'local' && a.lat != null) return `<a class="m-arquivo" href="https://www.google.com/maps?q=${encodeURIComponent(`${a.lat},${a.lng}`)}" target="_blank" rel="noopener noreferrer">Localização${a.titulo ? `: ${esc(a.titulo)}` : ''}</a>`;
  if (!a.url) return `<span class="m-arquivo">${esc(MIDIA_NOME[a.tipo] || 'Arquivo')}</span>`;
  const kb = a.tamanho ? ` · ${a.tamanho > 1048576 ? `${(a.tamanho / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(a.tamanho / 1024))} KB`}` : '';
  return `<a class="m-arquivo" href="${esc(a.url)}" target="_blank" rel="noopener">${IC_MIDIA}<span>${esc(a.nome)}<small>${kb}</small></span></a>`;
}

// Mensagem antiga que só entrou no sistema depois (o número ficou desconectado e sincronizou mais tarde)
const atraso = (m) => (m.chegouEm ? `<span class="meta-atraso">chegou ao sistema ${esc(diaHora(m.chegouEm))}</span>` : '');

function mensagemHTML(m) {
  if (m.tipo === 'sistema') return `<div class="aviso-sis" data-mid="${m.id}">${esc(m.texto)}</div>`;
  const anexos = (m.anexos || []).map(anexoHTML).join('');
  const texto = m.texto ? `<span class="m-texto">${textoMsg(m.texto)}</span>` : '';
  if (m.tipo === 'nota') {
    return `<div class="balao nota" data-mid="${m.id}"><span class="autor">Nota interna · ${esc(m.autor)}</span>${anexos}${texto}<span class="meta">${hhmm(m.at)}</span></div>`;
  }
  if (m.tipo === 'recebida') return `<div class="balao in" data-mid="${m.id}">${anexos}${texto}<span class="meta">${hhmm(m.at)}</span>${atraso(m)}</div>`;
  const ia = m.autorTipo === 'ia' && !m.auto;
  const falhou = m.status === 'failed';
  return `<div class="balao out ${falhou ? 'falhou' : ''} ${m.auto ? 'auto' : ''}" data-mid="${m.id}"><span class="autor ${m.auto ? 'autor-auto' : ia ? 'autor-ia' : ''}">${m.auto ? 'Resposta automática' : `${ia ? '✦ ' : ''}${esc(m.autor || 'Equipe')}`}</span>${anexos}${texto}<span class="meta">${falhou ? 'Não enviada · ' : ''}${hhmm(m.at)} ${CHECKS}</span>${atraso(m)}</div>`;
}

function desenharMensagens(novas) {
  const caixa = $('#chat-mensagens');
  const antigas = state.chat.mensagens;
  // A última mensagem que já está na tela aparece na leva nova, e tudo antes dela já era conhecido: só emenda
  const idsAntigas = new Set(antigas.map((m) => m.id));
  const k = antigas.length ? novas.findIndex((m) => m.id === antigas[antigas.length - 1].id) : -1;
  const mesmoInicio = k >= 0 && novas.slice(0, k).every((m) => idsAntigas.has(m.id));
  const noFim = caixa.scrollHeight - caixa.scrollTop - caixa.clientHeight < 120;
  const frescas = novas;
  if (!state.chat.enviando) caixa.querySelectorAll('[data-temp]').forEach((el) => el.remove());
  if (mesmoInicio) {
    // Só acrescenta o que chegou (não mexe no que já está na tela, para não parar um áudio tocando)
    const extra = novas.slice(k + 1);
    novas = extra.length ? [...antigas, ...extra] : antigas;
    if (extra.length) {
      let anterior = antigas[antigas.length - 1];
      caixa.insertAdjacentHTML('beforeend', extra.map((m) => {
        const sep = !mesmoDia(anterior.at, m.at) ? `<div class="aviso-sis dia-sep">${diaTexto(m.at)}</div>` : '';
        anterior = m;
        return sep + mensagemHTML(m);
      }).join(''));
      // A bolha "enviando" fica sempre por último
      caixa.querySelectorAll('[data-temp]').forEach((el) => caixa.appendChild(el));
    }
    // Atualiza marca de "não enviada"
    for (const m of frescas) if (m.status === 'failed') caixa.querySelector(`[data-mid="${m.id}"]`)?.classList.add('falhou');
  } else {
    let anterior = null;
    const mais = state.chat.temMais ? '<button id="chat-mais" class="btn-contorno btn-p mais">Ver mensagens anteriores</button>' : '';
    caixa.innerHTML = mais + (novas.length ? novas.map((m) => {
      const sep = !anterior || !mesmoDia(anterior.at, m.at) ? `<div class="aviso-sis dia-sep">${diaTexto(m.at)}</div>` : '';
      anterior = m;
      return sep + mensagemHTML(m);
    }).join('') : '<p class="sec pequeno centro">Nenhuma mensagem nesta conversa.</p>');
    $('#chat-mais')?.addEventListener('click', async () => {
      state.chat.max = Math.min(400, state.chat.max + 120);
      state.chat.mensagens = [];
      $('#chat-mais').textContent = 'Carregando…';
      await atualizarChat(false, true);
    });
  }
  state.chat.mensagens = novas;
  if (!mesmoInicio || noFim) {
    caixa.scrollTop = caixa.scrollHeight;
    grudarNoFim = Date.now() + 4000; // fotos que terminam de carregar não tiram a conversa do fim
  }
}
let grudarNoFim = 0;
$('#chat-mensagens').addEventListener('load', (e) => {
  const caixa = e.currentTarget;
  if (e.target.tagName === 'IMG' && Date.now() < grudarNoFim) caixa.scrollTop = caixa.scrollHeight;
}, true);
for (const ev of ['wheel', 'touchmove']) $('#chat-mensagens').addEventListener(ev, () => { grudarNoFim = 0; }, { passive: true });

function desenharFaixaPendencia() {
  const el = $('#chat-pendencia');
  const p = state.chat.pendencia;
  if (!p) {
    const outro = state.chat.continuouEm;
    const at = state.chat.atendimento;
    el.hidden = !outro && at?.por !== 'ia';
    if (!outro && at?.por === 'ia') {
      el.className = 'chat-pendencia';
      el.innerHTML = `<div class="cp-topo"><span class="sec pequeno"><b style="color:var(--e-ia)">✦ ${esc(nomeIa(at))}</b> está respondendo esta conversa. Ninguém da equipe escreveu depois dela.</span></div>`;
    }
    if (outro) {
      el.className = 'chat-pendencia';
      el.innerHTML = `<div class="cp-topo"><span class="sec pequeno">O cliente continuou esta conversa pelo número <b>${esc(outro.nome || 'de outro setor')}</b>. Aqui não conta como pendência.</span>
        <button class="link-btn" data-ir-conversa="${outro.id}">Abrir a conversa de lá</button></div>`;
    }
    return;
  }
  const adiada = p.adiadaAte && p.adiadaAte > Date.now();
  el.hidden = false;
  el.className = `chat-pendencia ${URG[p.urgencia]?.cls || ''}`;
  el.innerHTML = `
    <div class="cp-topo"><span class="etq ${TIPO[p.primary].cls}">${rotuloPend(p.flags.find((f) => f.type === p.primary) || { type: p.primary })}</span><span class="sec pequeno">${adiada ? `Adiada até ${mesmoDia(p.adiadaAte, Date.now()) ? '' : `${diaTexto(p.adiadaAte).toLowerCase()} `}${hhmm(p.adiadaAte)}` : `aguardando há ${tempo(p.waitingMinutes)}`}</span></div>
    ${p.resumo ? `<p class="cp-resumo">${esc(p.resumo)}</p>` : ''}
    ${p.proximoPasso ? `<p class="sec pequeno"><b>Próximo passo:</b> ${esc(p.proximoPasso)}</p>` : ''}`;
}

async function atualizarChat(primeira = false, manterTopo = false) {
  const ch = state.chat;
  if (!ch) return;
  try {
    // Na abertura aproveita a busca que começou no toque; nas atualizações sempre pede de novo
    const r = await (primeira ? buscarChat(ch.id, ch.max) : api(`/api/conversas/${ch.id}?max=${ch.max}`));
    if (state.chat !== ch) return; // trocou de conversa enquanto carregava
    ch.temMais = r.temMais;
    ch.pendencia = r.pendencia;
    ch.marca = r.marca;
    ch.url = r.url;
    ch.continuouEm = r.continuouEm || null;
    ch.atendimento = r.atendimento || null;
    if (primeira) ch.mensagens = [];
    desenharMensagens(r.mensagens);
    if (manterTopo) $('#chat-mensagens').scrollTop = 0;
    desenharFaixaPendencia();
    guardarChat(ch);
  } catch (err) {
    if (primeira) $('#chat-mensagens').innerHTML = vazio('Não foi possível abrir', err.message);
  }
}

// Fotos ampliadas
$('#chat-mensagens').addEventListener('click', (e) => {
  const b = e.target.closest('[data-foto]');
  if (!b) return;
  $('#foto-img').src = b.dataset.foto;
  $('#foto').showModal();
});
$('#foto').addEventListener('click', (e) => { if (e.target.id !== 'foto-img') $('#foto').close(); });

// Responder
const campo = $('#chat-texto');
campo.addEventListener('input', () => {
  campo.style.height = 'auto';
  campo.style.height = `${Math.min(campo.scrollHeight, 140)}px`;
  atualizarBotoesEnvio();
});
campo.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && LARGO.matches) {
    e.preventDefault();
    $('#chat-form').requestSubmit();
  }
});
$('#chat-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const texto = campo.value.trim();
  const ch = state.chat;
  if (!ch) return;
  if (anexos.length) {
    const itens = anexos.splice(0);
    campo.value = '';
    campo.style.height = 'auto';
    desenharAnexos();
    enviarArquivos(ch, itens, texto);
    return;
  }
  if (!texto) return;
  const nota = modoNota;
  definirNota(false);
  fecharRapidas();
  $('#chat-enviar').disabled = true;
  // A mensagem aparece na hora, como "Enviando…", e é confirmada quando o servidor responde
  const caixa = $('#chat-mensagens');
  const temp = document.createElement('div');
  temp.className = `balao ${nota ? 'nota' : 'out'} enviando`;
  temp.dataset.temp = '1';
  temp.innerHTML = `<span class="autor">${esc(state.me.usuario.name)}</span><span class="m-texto">${textoMsg(texto)}</span><span class="meta">Enviando…</span>`;
  caixa.querySelector('.carregando')?.remove();
  caixa.appendChild(temp);
  caixa.scrollTop = caixa.scrollHeight;
  campo.value = '';
  campo.style.height = 'auto';
  ch.enviando = (ch.enviando || 0) + 1;
  try {
    await api(`/api/conversas/${ch.id}/mensagens`, { method: 'POST', body: { texto, nota } });
    ch.enviando--;
    if (state.chat === ch) {
      await atualizarChat();
      caixa.scrollTop = caixa.scrollHeight;
    }
    recarregarListas();
  } catch (err) {
    ch.enviando--;
    temp.remove();
    if (state.chat === ch && !campo.value) campo.value = texto; // devolve o texto para tentar de novo
    toast(err.message);
  } finally {
    $('#chat-enviar').disabled = !state.me.usuario.podeResponder;
    atualizarBotoesEnvio();
  }
});

// ---------- Nota interna (só a equipe vê; não vai para o WhatsApp) ----------
let modoNota = false;
function definirNota(v) {
  modoNota = !!v;
  $('#chat-nota').setAttribute('aria-pressed', String(modoNota));
  $('#chat-nota').textContent = modoNota ? 'Cancelar nota' : 'Nota interna';
  $('#chat-form').classList.toggle('modo-nota', modoNota);
  if (state.me) $('#chat-como').textContent = modoNota ? 'Nota interna: só a equipe vê, o cliente não recebe' : (state.me.usuario.podeResponder ? `Respondendo como ${state.me.usuario.name}` : 'Para responder por aqui, saia e entre de novo no painel.');
  atualizarBotoesEnvio();
}
$('#chat-nota').addEventListener('click', () => {
  definirNota(!modoNota);
  if (modoNota) campo.focus();
});

// ---------- Respostas rápidas: toque no raio ou digite "/" e o atalho ----------
let rapidas = null; // lista carregada do servidor
let rapidasAbertas = false;
async function lerRapidas(forcar = false) {
  if (!rapidas || forcar) rapidas = (await api('/api/respostas-rapidas')).respostas;
  return rapidas;
}
function fecharRapidas() {
  rapidasAbertas = false;
  $('#chat-rapidas').hidden = true;
  $('#chat-rapidas-btn').setAttribute('aria-expanded', 'false');
}
function desenharRapidas(filtro = '') {
  const f = filtro.toLowerCase();
  const lista = (rapidas || []).filter((r) => !f || r.atalho.toLowerCase().includes(f) || r.texto.toLowerCase().includes(f));
  const el = $('#chat-rapidas');
  el.hidden = false;
  rapidasAbertas = true;
  $('#chat-rapidas-btn').setAttribute('aria-expanded', 'true');
  setHTML(el, `${lista.length
    ? lista.slice(0, 30).map((r) => `<button type="button" class="rapida" role="option" data-rapida-id="${r.id}"><span class="rapida-atalho">/${esc(r.atalho)}</span><span class="rapida-texto">${esc(r.texto.replace(/\s+/g, ' ').slice(0, 120))}</span></button>`).join('')
    : `<p class="sec pequeno rapida-vazio">${rapidas?.length ? 'Nenhuma resposta com esse atalho.' : 'Nenhuma resposta rápida ainda.'}</p>`}
    <button type="button" class="link-btn rapida-gerenciar" data-rapidas-gerenciar>Criar ou apagar respostas…</button>`);
}
async function abrirRapidas(filtro = '') {
  try {
    await lerRapidas();
    desenharRapidas(filtro);
  } catch (err) {
    toast(err.message);
  }
}
function usarRapida(r) {
  const nome = (state.chat?.conv?.contactName || '').trim().split(/\s+/)[0] || '';
  campo.value = r.texto.replace(/\{\{\s*contact\.name\s*\}\}|\{nome\}/gi, /^[+\d\s()-]*$/.test(nome) ? '' : nome).replace(/ +([,!.])/g, '$1');
  campo.dispatchEvent(new Event('input'));
  fecharRapidas();
  campo.focus();
}
$('#chat-rapidas-btn').addEventListener('click', () => (rapidasAbertas ? fecharRapidas() : abrirRapidas()));
$('#chat-rapidas').addEventListener('click', (e) => {
  if (e.target.closest('[data-rapidas-gerenciar]')) return abrirGerenciarRapidas();
  const b = e.target.closest('[data-rapida-id]');
  const r = b && (rapidas || []).find((x) => String(x.id) === b.dataset.rapidaId);
  if (r) usarRapida(r);
});
campo.addEventListener('input', () => {
  const m = /^\/([\p{L}\p{N}_-]*)$/u.exec(campo.value);
  if (m) abrirRapidas(m[1]);
  else if (rapidasAbertas && campo.value) fecharRapidas();
});
campo.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && rapidasAbertas) fecharRapidas();
});

function desenharGerenciarRapidas() {
  setHTML($('#rapidas-lista'), (rapidas || []).length
    ? rapidas.map((r) => `<div class="rapida-linha"><div><p class="rapida-atalho">/${esc(r.atalho)}</p><p class="sec pequeno">${esc(r.texto)}</p></div><button type="button" class="link-btn vermelho" data-rapida-apagar="${r.id}" aria-label="Apagar /${esc(r.atalho)}">Apagar</button></div>`).join('')
    : '<p class="sec pequeno">Nenhuma resposta salva ainda.</p>');
}
async function abrirGerenciarRapidas() {
  fecharRapidas();
  try {
    await lerRapidas(true);
  } catch (err) {
    return toast(err.message);
  }
  desenharGerenciarRapidas();
  $('#rapidas-dialog').showModal();
}
$('#rapidas-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/api/respostas-rapidas', { method: 'POST', body: { atalho: $('#rapida-atalho').value, texto: $('#rapida-texto').value } });
    $('#rapidas-form').reset();
    await lerRapidas(true);
    desenharGerenciarRapidas();
    toast('Resposta salva');
  } catch (err) {
    toast(err.message);
  }
});
$('#rapidas-lista').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-rapida-apagar]');
  if (!b) return;
  if (b.dataset.certeza !== '1') { // segundo toque confirma
    b.dataset.certeza = '1';
    b.textContent = 'Apagar mesmo?';
    return;
  }
  try {
    await api(`/api/respostas-rapidas/${b.dataset.rapidaApagar}`, { method: 'DELETE' });
    await lerRapidas(true);
    desenharGerenciarRapidas();
  } catch (err) {
    toast(err.message);
  }
});

// ---------- Anexos (foto, vídeo, arquivo) e áudio gravado ----------
const MAX_ARQUIVO = 40 * 1024 * 1024;
const PARTE = 512 * 1024;
const anexos = []; // escolhidos e ainda não enviados: { blob, nome, tipo, previa }
let grav = null; // gravação em curso: { rec, stream, partes, inicio, timer, ch }
const podeGravar = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
const IC_X = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"></path></svg>';
const rotuloTipo = (tipo) => (tipo.startsWith('image/') ? 'foto' : tipo.startsWith('video/') ? 'vídeo' : tipo.startsWith('audio/') ? 'áudio' : 'arquivo');
const mmss = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

/** Como no WhatsApp: microfone com o campo vazio; seta de enviar quando há texto ou anexo. */
function atualizarBotoesEnvio() {
  const temConteudo = campo.value.trim() !== '' || anexos.length > 0;
  $('#chat-mic').hidden = !podeGravar || temConteudo || modoNota;
  $('#chat-enviar').hidden = podeGravar && !temConteudo && !modoNota;
  $('#chat-anexar').hidden = modoNota;
  campo.placeholder = modoNota ? 'Nota para a equipe' : anexos.length ? 'Legenda (opcional)' : 'Mensagem';
}

function desenharAnexos() {
  const el = $('#chat-anexos');
  el.hidden = !anexos.length;
  el.innerHTML = anexos.map((a, i) => `
    <span class="anexo-item">
      ${a.previa ? `<img src="${esc(a.previa)}" alt="">` : `<span class="anexo-ic">${IC_MIDIA}</span>`}
      <span class="anexo-nome">${esc(a.tipo.startsWith('image/') ? 'Foto' : a.nome)}<small class="sec">${a.blob.size > 1048576 ? `${(a.blob.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(a.blob.size / 1024))} KB`}</small></span>
      <button type="button" class="anexo-tirar" data-tirar="${i}" aria-label="Tirar ${esc(a.nome)}">${IC_X}</button>
    </span>`).join('');
  atualizarBotoesEnvio();
}

function adicionarArquivos(lista) {
  for (const f of lista) {
    if (anexos.length >= 10) { toast('No máximo 10 arquivos por vez.'); break; }
    if (f.size > MAX_ARQUIVO && !/^image\//.test(f.type)) { toast(`${f.name}: grande demais (máximo 40 MB).`); continue; }
    if (!f.size) continue;
    const tipo = f.type || 'application/octet-stream';
    anexos.push({ blob: f, nome: f.name || `arquivo-${Date.now()}`, tipo, previa: tipo.startsWith('image/') ? URL.createObjectURL(f) : '' });
  }
  desenharAnexos();
  if (anexos.length && LARGO.matches) campo.focus();
}

function limparCompositor() {
  pararGravacao(false);
  for (const a of anexos.splice(0)) if (a.previa) URL.revokeObjectURL(a.previa);
  if ($('#chat-anexos')) desenharAnexos();
}

$('#chat-anexar').addEventListener('click', () => $('#chat-arquivo').click());
$('#chat-arquivo').addEventListener('change', (e) => {
  adicionarArquivos([...e.target.files]);
  e.target.value = '';
});
$('#chat-anexos').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tirar]');
  if (!b) return;
  const [a] = anexos.splice(Number(b.dataset.tirar), 1);
  if (a?.previa) URL.revokeObjectURL(a.previa);
  desenharAnexos();
});
// Colar um print ou arrastar um arquivo para dentro da conversa (computador)
campo.addEventListener('paste', (e) => {
  const arquivos = [...(e.clipboardData?.files || [])];
  if (!arquivos.length || campo.disabled) return;
  e.preventDefault();
  adicionarArquivos(arquivos);
});
$('#chat').addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
$('#chat').addEventListener('drop', (e) => {
  if (!e.dataTransfer?.files?.length || campo.disabled) return;
  e.preventDefault();
  adicionarArquivos([...e.dataTransfer.files]);
});

/** Fotos grandes de câmera são reduzidas antes de subir (envio bem mais rápido, sem perder qualidade visível). */
async function reduzirImagem(blob, tipo) {
  if (!/^image\/(jpeg|png|webp)$/.test(tipo) || blob.size < (tipo === 'image/png' ? 2000000 : 700000)) return null;
  try {
    const img = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    const escala = Math.min(1, 1920 / Math.max(img.width, img.height));
    const tela = document.createElement('canvas');
    tela.width = Math.round(img.width * escala);
    tela.height = Math.round(img.height * escala);
    const ctx = tela.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, tela.width, tela.height);
    ctx.drawImage(img, 0, 0, tela.width, tela.height);
    img.close?.();
    const menor = await new Promise((ok) => tela.toBlob(ok, 'image/jpeg', 0.85));
    return menor && menor.size < blob.size ? menor : null;
  } catch {
    return null; // navegador não conseguiu ler: manda o original
  }
}

async function subirArquivo(ch, item, legenda, aoProgresso) {
  let { blob, nome, tipo } = item;
  const menor = item.voz ? null : await reduzirImagem(blob, tipo);
  if (menor) {
    blob = menor;
    tipo = 'image/jpeg';
    nome = `${nome.replace(/\.[^.]+$/, '') || 'foto'}.jpg`;
  }
  if (blob.size > MAX_ARQUIVO) throw new Error('Arquivo grande demais (máximo 40 MB).');
  const envio = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const total = Math.max(1, Math.ceil(blob.size / PARTE));
  for (let n = 0; n < total; n++) {
    const res = await fetch(`/api/conversas/${ch.id}/anexo/parte?envio=${envio}&n=${n}`, {
      method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: blob.slice(n * PARTE, (n + 1) * PARTE), credentials: 'same-origin',
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).erro || `Erro ${res.status}`);
    aoProgresso((n + 1) / (total + 1));
  }
  await api(`/api/conversas/${ch.id}/anexo/enviar`, { method: 'POST', body: { envio, nome, tipo, legenda, voz: !!item.voz } });
}

/** Envia um ou mais arquivos em sequência; a legenda vai no primeiro. Cada um aparece na conversa enquanto sobe. */
async function enviarArquivos(ch, itens, legenda) {
  const caixa = $('#chat-mensagens');
  ch.enviando = (ch.enviando || 0) + 1;
  let falhou = false;
  for (const [i, item] of itens.entries()) {
    const oque = item.voz ? 'áudio' : rotuloTipo(item.tipo);
    const temp = document.createElement('div');
    temp.className = 'balao out enviando';
    temp.dataset.temp = '1';
    temp.innerHTML = `<span class="autor">${esc(state.me.usuario.name)}</span>${item.previa ? `<img class="m-previa" src="${esc(item.previa)}" alt="">` : ''}<span class="m-texto">${item.voz ? `Áudio (${mmss(item.duracao || 0)})` : item.previa ? '' : esc(item.nome)}${i === 0 && legenda ? `${item.previa ? '' : '<br>'}${textoMsg(legenda)}` : ''}</span><span class="meta">Enviando ${oque}…</span>`;
    if (state.chat === ch) {
      caixa.querySelector('.carregando')?.remove();
      caixa.appendChild(temp);
      caixa.scrollTop = caixa.scrollHeight;
    }
    const meta = temp.querySelector('.meta');
    try {
      await subirArquivo(ch, item, i === 0 ? legenda : '', (p) => { meta.textContent = `Enviando ${oque}… ${Math.round(p * 100)}%`; });
      meta.textContent = 'Enviado';
    } catch (err) {
      falhou = true;
      temp.remove();
      toast(`Não foi possível enviar ${item.voz ? 'o áudio' : item.nome}: ${err.message}`);
    } finally {
      if (item.previa) setTimeout(() => URL.revokeObjectURL(item.previa), 30000);
    }
  }
  ch.enviando--;
  if (state.chat === ch) {
    await atualizarChat();
    caixa.scrollTop = caixa.scrollHeight;
  }
  if (!falhou || itens.length > 1) recarregarListas();
}

// Gravar áudio: toque no microfone para começar; enviar ou lixeira para terminar
async function iniciarGravacao() {
  if (grav || !state.chat) return;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch (err) {
    toast(err.name === 'NotAllowedError' ? 'Libere o microfone para este site nos ajustes do aparelho para gravar áudio.' : 'Não foi possível usar o microfone.');
    return;
  }
  if (!state.chat) { stream.getTracks().forEach((t) => t.stop()); return; }
  const formato = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported?.(t));
  let rec;
  try {
    rec = new MediaRecorder(stream, { ...(formato ? { mimeType: formato } : {}), audioBitsPerSecond: 64000 });
  } catch {
    rec = new MediaRecorder(stream);
  }
  const partes = []; // o último pedaço chega depois do "parar"
  rec.addEventListener('dataavailable', (e) => { if (e.data?.size) partes.push(e.data); });
  grav = { rec, stream, partes, inicio: Date.now(), ch: state.chat };
  rec.start();
  $('#chat-compor').hidden = true;
  $('#chat-anexos').hidden = true;
  $('#chat-gravando').hidden = false;
  $('#grav-tempo').textContent = '0:00';
  grav.timer = setInterval(() => {
    if (!grav) return;
    const ms = Date.now() - grav.inicio;
    $('#grav-tempo').textContent = mmss(ms);
    if (ms >= 5 * 60000) pararGravacao(true); // limite de 5 minutos por áudio
  }, 250);
  $('#grav-enviar').focus();
}

function pararGravacao(enviar) {
  const g = grav;
  if (!g) return;
  grav = null;
  clearInterval(g.timer);
  const duracao = Date.now() - g.inicio;
  $('#chat-gravando').hidden = true;
  $('#chat-compor').hidden = false;
  $('#chat-anexos').hidden = !anexos.length;
  g.rec.addEventListener('stop', () => {
    g.stream.getTracks().forEach((t) => t.stop());
    if (!enviar) return;
    const blob = new Blob(g.partes, { type: g.rec.mimeType || g.partes[0]?.type || 'audio/webm' });
    if (duracao < 800 || blob.size < 500) { toast('Áudio muito curto. Toque no microfone, fale e depois toque em enviar.'); return; }
    enviarArquivos(g.ch, [{ blob, nome: 'audio', tipo: blob.type, voz: true, duracao }], '');
  }, { once: true });
  try {
    g.rec.stop();
  } catch {
    g.stream.getTracks().forEach((t) => t.stop());
  }
}
$('#chat-mic').addEventListener('click', iniciarGravacao);
$('#grav-enviar').addEventListener('click', () => pararGravacao(true));
$('#grav-cancelar').addEventListener('click', () => pararGravacao(false));

$('#chat-pendencia').addEventListener('click', (e) => {
  const b = e.target.closest('[data-ir-conversa]');
  if (!b || !state.chat) return;
  const { conv, continuouEm } = state.chat;
  abrirChat(Number(b.dataset.irConversa), { id: Number(b.dataset.irConversa), contactName: conv.contactName, contactPhone: conv.contactPhone, contactId: conv.contactId, inbox: { name: continuouEm?.nome || '' } });
});

// ---------- Ações (conversa e pendência) ----------
function minutosAteAmanha(hora = 8, minuto = 30) {
  const a = new Date();
  const alvo = new Date(a);
  alvo.setDate(a.getDate() + 1);
  alvo.setHours(hora, minuto, 0, 0);
  return Math.round((alvo - a) / 60000);
}

async function acao(id, tipo, extra = {}) {
  const rota = {
    fixar: ['fixar'], desafixar: ['desafixar'], assumir: ['assumir'], resolver: ['resolver'], reabrir: ['reabrir'], concluir: ['concluir'], dispensar: ['dispensar'],
    adiar: ['adiar', { minutos: extra.minutos }], desadiar: ['adiar', { minutos: 0 }], marcar: ['marcar', { nota: extra.nota }],
  }[tipo];
  await api(`/api/conversas/${id}/${rota[0]}`, { method: 'POST', body: rota[1] || {} });
}

async function executar(id, tipo, extra, mensagem) {
  try {
    await acao(id, tipo, extra);
    if (mensagem) toast(mensagem);
    if (tipo === 'resolver' && state.chat?.id === id && !LARGO.matches) fecharChat();
    await recarregarListas(true);
    if (state.chat?.id === id) await atualizarChat();
  } catch (err) {
    toast(err.message);
  }
}

function recarregarListas(forcar = false) {
  const tarefas = [carregarPendencias(forcar).then(() => (state.tela === 'pendencias' && state.sub === 'verificacoes' ? carregarVerificadas() : null))];
  if (state.tela === 'conversas') tarefas.push(carregarConversas(true));
  return Promise.all(tarefas);
}

function abrirAcoes(id) {
  const item = acharConversa(id) || {};
  const pend = [...(state.pend?.items || []), ...(state.pend?.adiadas || [])].find((i) => i.id === id) || (state.chat?.id === id ? state.chat.pendencia : null);
  const marca = state.chat?.id === id ? state.chat.marca : {};
  const adiada = pend?.adiadaAte && pend.adiadaAte > Date.now();
  const resolvida = item.status === 'resolved';
  const url = item.url || (state.chat?.id === id ? state.chat.url : '');
  const botoes = [];
  const b = (acaoId, rotulo, detalhe = '', cls = '') => botoes.push(`<button class="acao ${cls}" data-acao="${acaoId}"><span>${rotulo}</span>${detalhe ? `<small class="sec">${detalhe}</small>` : ''}</button>`);
  if (!resolvida) b('assumir', 'Assumir conversa', 'Você vira o responsável');
  b('renomear', 'Renomear contato', 'Muda o nome que aparece para a equipe');
  if (pend && !adiada) {
    b('adiar60', 'Adiar 1 hora', 'Some da lista e volta depois');
    b('adiar180', 'Adiar 3 horas');
    b('adiarAmanha', 'Adiar até amanhã 8:30');
  }
  if (adiada) b('desadiar', 'Voltar para a lista agora', 'Cancelar o adiamento');
  if (pend?.primary === 'manual' || marca?.manual) b('concluir', 'Concluir marcação', 'Tira a pendência marcada pela equipe');
  else if (!resolvida) b('marcar', 'Marcar como pendência', 'Com uma anotação do que falta fazer');
  if (pend && pend.primary !== 'manual') b('dispensar', 'Não é pendência', 'Tira da lista até chegar mensagem nova');
  if (!resolvida) {
    if (item.fixada) b('desafixar', 'Desafixar conversa', 'Tira do topo da lista');
    else b('fixar', 'Fixar conversa', 'Fica no topo da lista para toda a equipe (até 6)');
  }
  if (resolvida) b('reabrir', 'Reabrir conversa');
  else b('resolver', 'Marcar conversa como resolvida');
  if (item.contactId != null && !resolvida) b('ignorar', 'Ignorar este contato', 'Fornecedor, mensagens diárias de valores…');
  if (url) botoes.push(`<a class="acao" href="${esc(url)}" target="_blank" rel="noopener"><span>Abrir no Chatwoot</span></a>`);

  $('#acoes-titulo').textContent = item.contactName || 'Ações';
  $('#acoes-lista').innerHTML = botoes.join('');
  const folha = $('#folha-acoes');
  $$('#acoes-lista [data-acao]').forEach((el) => el.addEventListener('click', async () => {
    const a = el.dataset.acao;
    folha.close();
    if (a === 'assumir') return executar(id, 'assumir', {}, 'Conversa assumida');
    if (a === 'renomear') {
      const atual = item.contactName || (state.chat?.id === id ? state.chat.conv?.contactName : '') || '';
      const nome = prompt('Nome do contato', /\p{L}{2}/u.test(atual) ? atual : '');
      if (nome === null || !nome.trim()) return;
      try {
        const r = await api(`/api/conversas/${id}/contato`, { method: 'POST', body: { nome } });
        if (state.chat?.id === id) {
          if (state.chat.conv) state.chat.conv.contactName = r.nome;
          $('#chat-nome').textContent = r.nome;
        }
        toast('Contato renomeado');
        await recarregarListas(true);
      } catch (err) {
        toast(err.message);
      }
      return;
    }
    if (a === 'adiar60') return executar(id, 'adiar', { minutos: 60 }, 'Adiada por 1 hora');
    if (a === 'adiar180') return executar(id, 'adiar', { minutos: 180 }, 'Adiada por 3 horas');
    if (a === 'adiarAmanha') return executar(id, 'adiar', { minutos: minutosAteAmanha() }, 'Adiada até amanhã 8:30');
    if (a === 'desadiar') return executar(id, 'desadiar', {}, 'De volta na lista');
    if (a === 'concluir') return executar(id, 'concluir', {}, 'Marcação concluída');
    if (a === 'dispensar') return executar(id, 'dispensar', {}, 'Tirada das pendências');
    if (a === 'reabrir') return executar(id, 'reabrir', {}, 'Conversa reaberta');
    if (a === 'fixar') return executar(id, 'fixar', {}, 'Conversa fixada');
    if (a === 'desafixar') return executar(id, 'desafixar', {}, 'Conversa desafixada');
    if (a === 'resolver') {
      if (!confirm('Marcar esta conversa como resolvida?')) return;
      return executar(id, 'resolver', {}, 'Conversa resolvida');
    }
    if (a === 'marcar') {
      const nota = prompt('O que falta fazer? (ex.: enviar orçamento até sexta)');
      if (nota === null) return;
      return executar(id, 'marcar', { nota }, 'Marcada como pendência');
    }
    if (a === 'ignorar') {
      if (!confirm(`${item.contactName} não vai mais entrar na análise de pendências.\n\nDá para desfazer em Ajustes → Contatos ignorados.`)) return;
      try {
        await api('/api/ignorados', { method: 'POST', body: { contactId: item.contactId, nome: item.contactName, telefone: item.contactPhone } });
        toast('Contato ignorado nas pendências');
        await recarregarListas(true);
        if (state.chat?.id === id) await atualizarChat();
      } catch (err) {
        toast(err.message);
      }
    }
  }));
  folha.showModal();
}
$('#chat-acoes').addEventListener('click', () => state.chat && abrirAcoes(state.chat.id));
$$('dialog [data-fechar]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));

// =====================================================================
// MÓDULO PENDÊNCIAS
// =====================================================================
function abrirSub(sub) {
  state.sub = sub;
  for (const s of ['agora', 'verificacoes', 'indicadores']) $(`#sub-${s}`).hidden = s !== sub;
  $$('#sub-pendencias button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.sub === sub)));
  if (sub === 'agora') {
    desenharPendencias(); // mostra na hora o que já tem
    carregarPendencias();
  }
  if (sub === 'verificacoes') carregarVerificadas();
  if (sub === 'indicadores') carregarIndicadores();
}
$$('#sub-pendencias button').forEach((b) => b.addEventListener('click', () => abrirSub(b.dataset.sub)));

$('#btn-atualizar').addEventListener('click', async () => {
  const b = $('#btn-atualizar');
  b.classList.add('girando');
  try {
    if (state.sub === 'verificacoes') await carregarPendencias(true).then(carregarVerificadas);
    else if (state.sub === 'indicadores') await carregarPendencias(true).then(carregarIndicadores);
    else await carregarPendencias(true);
  } finally {
    b.classList.remove('girando');
  }
});

// ---------- Zerar pendências ----------
function inicioDeHoje() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
function contarParaZerar() {
  const todas = [...(state.pend?.items || []), ...(state.pend?.adiadas || [])];
  const hoje = inicioDeHoje();
  return { todas: todas.length, antigas: todas.filter((i) => (i.ultimaAt ?? i.since ?? 0) < hoje).length };
}
$('#btn-zerar').addEventListener('click', () => {
  const n = contarParaZerar();
  const [antigas, todas] = $$('#zerar-dialog [data-zerar]');
  antigas.textContent = n.antigas ? `Zerar as de antes de hoje (${n.antigas})` : 'Nenhuma pendência de antes de hoje';
  antigas.disabled = !n.antigas;
  todas.textContent = n.todas ? `Zerar todas, inclusive as de hoje (${n.todas})` : 'Nenhuma pendência agora';
  todas.disabled = !n.todas;
  delete todas.dataset.certeza;
  $('#zerar-dialog').showModal();
});
$('#zerar-dialog').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-zerar]');
  if (!b || b.disabled) return;
  if (b.dataset.zerar === 'todas' && b.dataset.certeza !== '1') { // segundo toque confirma
    b.dataset.certeza = '1';
    b.textContent = 'Toque de novo para zerar todas';
    return;
  }
  b.disabled = true;
  try {
    const r = await api('/api/pendencias/zerar', { method: 'POST', body: { quais: b.dataset.zerar } });
    $('#zerar-dialog').close();
    toast(r.zeradas ? `${r.zeradas} pendência${r.zeradas > 1 ? 's zeradas' : ' zerada'}` : 'Nada para zerar');
    await recarregarListas(true);
  } catch (err) {
    toast(err.message);
    b.disabled = false;
  }
});

async function carregarPendencias(forcar = false) {
  try {
    state.pend = await api(`/api/pendencias${forcar ? '?atualizar=1' : ''}`);
    if (state.pend.inboxes.length) state.inboxes = state.pend.inboxes;
    const b = $('#badge-pendencias');
    b.hidden = !state.pend.totals.total;
    b.textContent = state.pend.totals.total;
    if ('setAppBadge' in navigator) navigator.setAppBadge(state.pend.totals.total).catch(() => {});
    desenharPendencias();
    // A IA ainda está lendo algumas conversas: busca de novo em instantes para mostrar a análise
    clearTimeout(carregarPendencias.timer);
    if (state.pend.analisando) carregarPendencias.timer = setTimeout(() => { if (!document.hidden) carregarPendencias(); }, 6000);
  } catch (err) {
    if (state.tela === 'pendencias' && state.sub === 'agora' && !state.pend) setHTML($('#lista-pendencias'), vazio('Não foi possível carregar', err.message));
  }
}

function origemHTML(item) {
  const f = item.flags.find((x) => x.type !== 'manual') || item.flags[0];
  if (!f?.text) return '';
  if (f.type === 'manual') return `<p class="origem"><span class="sec">Anotação de ${esc(f.by || 'equipe')}:</span> ${esc(f.text)}</p>`;
  const quem = f.type === 'retorno_prometido' || (f.viaIa && f.byAuthor === 'ia') ? (f.byAuthor === 'ia' ? '✦ IA' : f.by || 'Equipe') : 'Cliente';
  return `<p class="origem"><span class="sec">${esc(quem)} · ${quando(f.since)}${mesmoDia(f.since, Date.now()) ? '' : ` ${hhmm(f.since)}`}:</span> “${esc(f.text.slice(0, 220))}”</p>`;
}

const MOTIVO = { pergunta: 'Pergunta', pedido: 'Pedido', midia: 'Áudio ou foto' };

function cartao(item, { acoes = true, selecionavel = false } = {}) {
  const motivo = item.motivo || item.flags.find((f) => f.motivo)?.motivo;
  const adiada = item.adiadaAte && item.adiadaAte > Date.now();
  const fonte = item.fonte === 'ia' ? '<span class="etq e-ia">✦ Análise da IA</span>' : item.fonte === 'equipe' ? '' : '<span class="etq e-resp">Regra automática</span>';
  return `
  <article class="cartao ${URG[item.urgencia]?.cls || ''}" data-id="${item.id}">
    <div class="cartao-topo">
      ${selecionavel ? `<label class="cartao-sel"><input type="checkbox" data-sel="${item.id}" ${state.sel.has(item.id) ? 'checked' : ''}><span class="sr">Selecionar ${esc(item.contactName)}</span></label>` : ''}
      <span class="avatar avatar-p" style="background:${corAvatar(item.contactName)}" aria-hidden="true">${esc(iniciais(item.contactName))}</span>
      <div class="cartao-quem"><p class="cartao-nome">${esc(item.contactName)}</p><p class="sec pequeno">${[esc(fone(item.contactPhone)), item.assigneeName ? `Resp.: ${esc(item.assigneeName)}` : 'Sem responsável'].filter(Boolean).join(' · ')}</p></div>
      <span class="espera ${item.waitingMinutes >= 120 ? 'atraso' : ''}">${adiada ? `até ${hhmm(item.adiadaAte)}` : tempo(item.waitingMinutes)}</span>
    </div>
    <div class="etqs">${etqNumero(item.inbox)}${item.flags.map((f) => `<span class="etq ${TIPO[f.type].cls}">${rotuloPend(f)}</span>`).join('')}${MOTIVO[motivo] ? `<span class="etq e-resp">${MOTIVO[motivo]}</span>` : ''}${item.urgencia === 'alta' ? '<span class="etq u-chip">Urgente</span>' : ''}${fonte}</div>
    ${item.verificacao ? `<p class="sec pequeno verif-linha">${item.since ? `Aguardando desde ${esc(diaHora(item.since))} · ` : ''}${item.verificacao.vezes > 1 ? `já passou por ${item.verificacao.vezes} verificações` : `vista na verificação de ${esc(diaHora(item.verificacao.primeira))}`}</p>` : ''}
    ${item.resumo ? `<p class="resumo">${esc(item.resumo)}</p>` : ''}
    ${item.proximoPasso ? `<p class="passo"><b>Próximo passo:</b> ${esc(item.proximoPasso)}</p>` : ''}
    ${origemHTML(item)}
    ${acoes ? `<div class="cartao-acoes">
      <button class="btn-verde btn-p" data-abrir="${item.id}">${EMBUTIDO ? 'Abrir conversa' : 'Abrir e responder'}</button>
      ${adiada ? `<button class="btn-contorno btn-p" data-rapida="desadiar" data-id="${item.id}">Voltar para a lista</button>` : `<button class="btn-contorno btn-p" data-rapida="adiar" data-id="${item.id}">Adiar 1h</button>`}
      <button class="btn-contorno btn-p" data-mais="${item.id}" aria-label="Mais ações para ${esc(item.contactName)}">Mais…</button>
    </div>` : `<div class="cartao-acoes"><button class="btn-contorno btn-p" data-abrir="${item.id}">Abrir conversa</button></div>`}
  </article>`;
}

function ligarCartoes(el) {
  el.querySelectorAll('[data-abrir]').forEach((b) => b.addEventListener('click', () => abrirChat(Number(b.dataset.abrir))));
  el.querySelectorAll('[data-mais]').forEach((b) => b.addEventListener('click', () => abrirAcoes(Number(b.dataset.mais))));
  el.querySelectorAll('[data-rapida]').forEach((b) => b.addEventListener('click', () => {
    const id = Number(b.dataset.id);
    if (b.dataset.rapida === 'adiar') executar(id, 'adiar', { minutos: 60 }, 'Adiada por 1 hora');
    else executar(id, 'desadiar', {}, 'De volta na lista');
  }));
}

function desenharPendencias() {
  const d = state.pend;
  if (!d || state.tela !== 'pendencias' || state.sub !== 'agora') return;
  const t = d.totals;
  $('#resumo-agora').innerHTML = `
    <div class="tile"><span class="tile-n">${t.total}</span><span class="tile-l">aguardando</span></div>
    <div class="tile ${t.urgentes ? 'tile-alerta' : ''}"><span class="tile-n">${t.urgentes}</span><span class="tile-l">urgentes</span></div>
    <div class="tile"><span class="tile-n">${t.total ? tempo(t.maisAntigoMin) : '–'}</span><span class="tile-l">mais antiga</span></div>`;

  const tipos = [
    { id: 'todos', nome: 'Todas', n: t.total },
    { id: 'urgentes', nome: 'Urgentes', n: t.urgentes },
    { id: 'minhas', nome: 'Minhas', n: d.items.filter((i) => i.assigneeId === state.me.usuario.id).length },
    { id: 'pediu_atendente', nome: 'Pediu atendente', n: t.pediuAtendente },
    { id: 'retorno_prometido', nome: 'Retorno prometido', n: t.retornoPrometido },
    { id: 'sem_resposta', nome: 'Sem resposta', n: t.semResposta },
    { id: 'manual', nome: 'Marcadas', n: t.manual },
  ].filter((x) => x.id === 'todos' || x.n || state.fTipo === x.id);
  $('#filtros-tipo').innerHTML = tipos.map((x) => `<button class="pilula" data-tipo="${x.id}" aria-pressed="${state.fTipo === x.id}">${x.nome}${x.n ? ` <span class="n">${x.n}</span>` : ''}</button>`).join('');
  $$('#filtros-tipo .pilula').forEach((b) => b.addEventListener('click', () => { state.fTipo = b.dataset.tipo; desenharPendencias(); }));

  $('#filtros-numero').hidden = d.inboxes.length < 2;
  $('#filtros-numero').innerHTML = [{ id: 'todos', name: 'Todos os números', total: t.total }, ...t.porNumero].map((c) => {
    const cor = d.inboxes.find((i) => String(i.id) === String(c.id))?.color;
    return `<button class="pilula" data-id="${c.id}" aria-pressed="${String(state.fNumero) === String(c.id)}">${cor ? `<span class="pt" style="--c:${esc(cor.fg)};--c-d:${esc(cor.bg)}"></span>` : ''}${esc(c.name)} <span class="n">${c.total}</span></button>`;
  }).join('');
  $$('#filtros-numero .pilula').forEach((b) => b.addEventListener('click', () => { state.fNumero = b.dataset.id; desenharPendencias(); }));

  const itens = d.items.filter((i) =>
    (state.fNumero === 'todos' || String(i.inbox?.id) === String(state.fNumero))
    && (state.fTipo === 'todos'
      || (state.fTipo === 'urgentes' && i.urgencia === 'alta')
      || (state.fTipo === 'minhas' && i.assigneeId === state.me.usuario.id)
      || i.flags.some((f) => f.type === state.fTipo)));
  const lista = $('#lista-pendencias');
  if (setHTML(lista, itens.length ? itens.map((i) => cartao(i)).join('')
    : vazio(t.total ? 'Nada com esse filtro' : 'Tudo em dia', t.total ? 'Escolha outro filtro.' : 'Nenhum cliente aguardando retorno.'))) ligarCartoes(lista);

  const ad = d.adiadas || [];
  $('#bloco-adiadas').hidden = !ad.length;
  $('#adiadas-titulo').textContent = `Adiadas (${ad.length})`;
  if (setHTML($('#lista-adiadas'), ad.map((i) => cartao(i)).join(''))) ligarCartoes($('#lista-adiadas'));

  const ia = d.ia?.ativa ? (d.ia.pausada ? 'análise da IA em pausa (usando regras)' : d.analisando ? `IA analisando ${d.analisando} conversa${d.analisando > 1 ? 's' : ''}…` : 'analisado pela IA') : 'analisado por regras';
  const ign = d.ignoredConversations ? ` · ${d.ignoredConversations} fora da análise` : '';
  $('#agora-rodape').textContent = `Atualizado ${hhmm(d.updatedAt)} · ${d.openConversations} conversas abertas${ign} · ${ia}`;
  desenharConversaChatwoot();
}

// ---------- Verificações ----------
// Uma lista só: tudo o que já passou por alguma verificação e continua pendente agora.
const diaHora = (iso) => {
  const t = new Date(iso).getTime();
  return `${diaTexto(t) === 'Hoje' ? 'hoje' : quando(t).toLowerCase()} às ${hhmm(t)}`;
};

/** "de hora em hora, das 08:00 às 18:00" quando os horários são regulares; senão, a lista. */
function horariosTexto(h) {
  if (!h?.length) return '';
  if (h.length < 4) return h.join(', ');
  const min = h.map((x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3)));
  const passo = min[1] - min[0];
  if (!min.every((m, i) => i === 0 || m - min[i - 1] === passo)) return h.join(', ');
  const cada = passo === 60 ? 'de hora em hora' : passo % 60 === 0 ? `a cada ${passo / 60} horas` : `a cada ${passo} minutos`;
  return `${cada}, das ${h[0]} às ${h[h.length - 1]}`;
}

async function carregarVerificadas() {
  let r;
  try {
    r = await api('/api/verificacoes/pendentes');
  } catch (err) {
    if (!state.verif) $('#lista-verif').innerHTML = vazio('Erro', err.message);
    return;
  }
  if (state.sub !== 'verificacoes') return;
  state.verif = { ...r, items: r.itens };
  const ids = new Set(r.itens.map((i) => i.id));
  for (const id of [...state.sel]) if (!ids.has(id)) state.sel.delete(id); // quem saiu da lista sai da seleção
  const n = r.itens.length;
  const partes = [];
  if (r.ultima) partes.push(`Última verificação ${diaHora(r.ultima.at)}`);
  if (r.proxima) partes.push(`próxima ${r.proxima.date === new Date().toLocaleDateString('en-CA') ? '' : `${diaTexto(new Date(`${r.proxima.date}T12:00:00`).getTime()).toLowerCase()} `}às ${r.proxima.time}`);
  $('#verif-resumo').hidden = false;
  $('#verif-resumo').className = `faixa ${n ? 'faixa-alerta' : 'faixa-ok'}`;
  $('#verif-resumo').innerHTML = `${n
    ? `<b>${n} cliente${n > 1 ? 's' : ''}</b> já verificado${n > 1 ? 's' : ''} e ainda aguardando`
    : r.ultima ? 'Nada pendente das verificações: tudo respondido' : 'Ainda não houve verificação'}${partes.length ? `<br><span class="pequeno">${esc(partes.join(' · '))}</span>` : ''}`;
  const lista = $('#lista-verif');
  const extra = [
    r.aindaNaoVerificadas && `${r.aindaNaoVerificadas} pendência${r.aindaNaoVerificadas > 1 ? 's novas entram' : ' nova entra'} na próxima verificação (já ${r.aindaNaoVerificadas > 1 ? 'aparecem' : 'aparece'} em Agora)`,
    r.adiadas && `${r.adiadas} adiada${r.adiadas > 1 ? 's' : ''}`,
  ].filter(Boolean).join(' · ');
  if (setHTML(lista, (n ? r.itens.map((i) => cartao(i, { selecionavel: true })).join('') : vazio(r.ultima ? 'Tudo em dia' : 'Sem verificações ainda', r.ultima ? 'Nenhum cliente das verificações anteriores continua esperando.' : `As verificações acontecem ${horariosTexto(r.horarios)}.`))
    + (extra ? `<p class="rodape sec pequeno">${esc(extra)}</p>` : ''))) ligarCartoes(lista);
  $('#verif-barra').hidden = !n;
  atualizarBarraVerif();
}

function atualizarBarraVerif() {
  const itens = state.verif?.items || [];
  const n = state.sel.size;
  $('#btn-relatorio').disabled = !n;
  $('#btn-relatorio').textContent = n ? `Gerar relatório (${n})` : 'Gerar relatório';
  $('#sel-todos').checked = itens.length > 0 && itens.every((i) => state.sel.has(i.id));
}
$('#lista-verif').addEventListener('change', (e) => {
  const c = e.target.closest('[data-sel]');
  if (!c) return;
  const id = Number(c.dataset.sel);
  if (c.checked) state.sel.add(id);
  else state.sel.delete(id);
  atualizarBarraVerif();
});
$('#sel-todos').addEventListener('change', (e) => {
  for (const i of state.verif?.items || []) (e.target.checked ? state.sel.add(i.id) : state.sel.delete(i.id));
  $$('#lista-verif [data-sel]').forEach((c) => { c.checked = e.target.checked; });
  atualizarBarraVerif();
});

// ---------- Relatório para a recepção ----------
function textoRelatorio(itens, v) {
  const agora = new Date();
  const linhas = ['*Clientes aguardando resposta*', `${agora.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${hhmm(agora.getTime())} · ${itens.length} cliente${itens.length > 1 ? 's' : ''}${v?.ultima ? ` · última verificação ${diaHora(v.ultima.at)}` : ''}`, ''];
  itens.forEach((i, n) => {
    const f = i.flags.find((x) => x.type !== 'manual') || i.flags[0] || {};
    const motivo = { pergunta: 'pergunta', pedido: 'pedido', midia: 'áudio/foto' }[i.motivo || i.flags.find((x) => x.motivo)?.motivo] || '';
    const sit = i.flags.map((x) => rotuloPend(x).toLowerCase().replace(/^ia /, 'IA ')).join(' e ');
    const digitos = String(i.contactPhone || '').replace(/\D/g, '');
    linhas.push(`${n + 1}. *${i.contactName}*${i.contactPhone ? ` — ${fone(i.contactPhone)}` : ''}`);
    linhas.push(`   ${i.inbox ? `Número: ${i.inbox.name} · ` : ''}${sit}${motivo ? ` (${motivo})` : ''} há ${tempo(i.waitingMinutes)}`);
    if (i.resumo) linhas.push(`   O que espera: ${i.resumo}`);
    if (i.proximoPasso) linhas.push(`   Próximo passo: ${i.proximoPasso}`);
    const txt = String(f.text || '').replace(/\s+/g, ' ').trim();
    if (txt && !i.resumo) linhas.push(`   Última mensagem: "${txt.length > 140 ? `${txt.slice(0, 140)}…` : txt}"`);
    if (i.verificacao) linhas.push(`   ${i.since ? `Aguardando desde ${diaHora(i.since)}` : `Pendente desde a verificação de ${diaHora(i.verificacao.primeira)}`}${i.verificacao.vezes > 1 ? ` (${i.verificacao.vezes} verificações)` : ''}`);
    if (i.assigneeName || i.lastHumanName) linhas.push(`   Atendente: ${i.assigneeName || i.lastHumanName}`);
    if (digitos) linhas.push(`   Chamar: https://wa.me/${digitos}`);
    linhas.push('');
  });
  linhas.push('_Gerado pelo painel de pendências_');
  return linhas.join('\n');
}
$('#btn-relatorio').addEventListener('click', () => {
  const snap = state.verif;
  if (!snap) return;
  const itens = snap.items.filter((i) => state.sel.has(i.id));
  if (!itens.length) return;
  $('#rel-texto').value = textoRelatorio(itens, snap);
  $('#rel-compartilhar').hidden = !navigator.share;
  $('#rel-dialog').showModal();
});
$('#rel-copiar').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('#rel-texto').value);
  } catch {
    $('#rel-texto').select();
    document.execCommand('copy');
  }
  toast('Relatório copiado');
});
$('#rel-whats').addEventListener('click', () => {
  window.open(`https://wa.me/?text=${encodeURIComponent($('#rel-texto').value)}`, '_blank', 'noopener');
});
$('#rel-compartilhar').addEventListener('click', () => {
  navigator.share({ title: 'Clientes aguardando resposta', text: $('#rel-texto').value }).catch(() => {});
});

// ---------- Indicadores ----------
function barras(titulo, linhas, total) {
  if (!linhas.length) return '';
  const max = Math.max(1, ...linhas.map((l) => l.total));
  return `<section class="ind"><h2>${esc(titulo)}</h2>${linhas.map((l) => `
    <div class="barra-linha"><span class="barra-nome">${esc(l.name)}</span><span class="barra-trilho"><span class="barra" style="width:${Math.round((l.total / max) * 100)}%"></span></span><span class="barra-n">${l.total}</span></div>`).join('')}
    ${total != null ? `<p class="sec pequeno">Total: ${total}</p>` : ''}</section>`;
}

async function carregarIndicadores() {
  const el = $('#indicadores');
  try {
    const r = await api('/api/indicadores');
    const t = r.totals;
    const porTipo = [
      { name: 'Pediu atendente', total: t.pediuAtendente },
      { name: 'Retorno prometido', total: t.retornoPrometido },
      { name: 'Sem resposta', total: t.semResposta },
      { name: 'Marcadas pela equipe', total: t.manual },
    ].filter((x) => x.total);
    const dias = r.dias.map((d) => ({
      name: new Date(`${d.data}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', timeZone: 'UTC' }),
      total: d.verificacoes.length ? Math.max(...d.verificacoes.map((v) => v.total)) : 0,
      tem: d.verificacoes.length > 0,
    }));
    const temHistorico = dias.some((d) => d.tem);
    el.innerHTML = `
      <div class="tiles tiles-4">
        <div class="tile"><span class="tile-n">${t.total}</span><span class="tile-l">aguardando agora</span></div>
        <div class="tile ${t.urgentes ? 'tile-alerta' : ''}"><span class="tile-n">${t.urgentes}</span><span class="tile-l">urgentes</span></div>
        <div class="tile"><span class="tile-n">${r.adiadas}</span><span class="tile-l">adiadas</span></div>
        <div class="tile"><span class="tile-n">${r.abertas}</span><span class="tile-l">conversas abertas</span></div>
      </div>
      ${t.total ? barras('Por situação', porTipo) + barras('Por responsável', t.porAtendente) + (t.porNumero.length > 1 ? barras('Por número', t.porNumero) : '') : vazio('Tudo em dia', 'Nenhuma pendência para analisar agora.')}
      ${temHistorico ? barras('Pico de pendências nas verificações (7 dias)', dias) : '<section class="ind"><h2>Últimos 7 dias</h2><p class="sec pequeno">O histórico aparece depois das primeiras verificações.</p></section>'}`;
  } catch (err) {
    el.innerHTML = vazio('Não foi possível carregar', err.message);
  }
}

// ---------- Dentro do Chatwoot: mostra se a conversa aberta lá está pendente ----------
function desenharConversaChatwoot() {
  const el = $('#conv-atual');
  if (!EMBUTIDO || !state.convAtualChatwoot || !state.pend) {
    el.hidden = true;
    return;
  }
  const item = state.pend.items.find((i) => i.id === state.convAtualChatwoot);
  el.hidden = false;
  el.className = `faixa ${item ? 'faixa-alerta' : 'faixa-ok'}`;
  el.textContent = item ? `Esta conversa está pendente há ${tempo(item.waitingMinutes)}${item.resumo ? `: ${item.resumo}` : ''}` : 'Esta conversa não tem pendência.';
}
if (EMBUTIDO) {
  window.addEventListener('message', (e) => {
    let msg = e.data;
    if (typeof msg === 'string') {
      try { msg = JSON.parse(msg); } catch { return; }
    }
    if (msg?.event === 'appContext' && msg.data?.conversation?.id) {
      state.convAtualChatwoot = Number(msg.data.conversation.id);
      desenharConversaChatwoot();
    }
  });
  try { window.parent.postMessage('chatwoot-dashboard-app:fetch-info', '*'); } catch { /* fora do Chatwoot */ }
}

// =====================================================================
// AJUSTES
// =====================================================================
function abrirAjustes() {
  atualizarPushStatus();
  carregarIgnorados();
  const ia = state.pend?.ia || state.me.ia || {};
  $('#ia-titulo').textContent = ia.ativa ? (ia.pausada ? 'Em pausa: usando regras por palavra-chave' : 'Ligada: a IA lê o contexto de cada conversa') : 'Desligada: usando regras por palavra-chave';
  $('#ia-detalhe').textContent = ia.ativa
    ? [ia.modelo && `Modelo: ${ia.modelo}`, ia.ultimoErro].filter(Boolean).join(' · ')
    : 'Para ligar, o administrador coloca a chave da IA (GEMINI_API_KEY ou ANTHROPIC_API_KEY) no arquivo .env do servidor.';
  const podeQr = state.me.usuario.admin && state.me.qrcode;
  $('#sec-numeros').hidden = !podeQr;
  if (podeQr) carregarNumeros();
}

// Números de WhatsApp (QR Code)
const ESTADO_TXT = { conectado: 'Conectado', conectando: 'Aguardando leitura do QR Code', desconectado: 'Desconectado' };
const ESTADO_DOT = { conectado: 'ok', conectando: 'meio', desconectado: 'off' };

async function carregarNumeros() {
  const box = $('#lista-numeros');
  try {
    const { conexoes } = await api('/api/conexoes');
    box.innerHTML = conexoes.length ? conexoes.map((c) => {
      const titulo = c.perfil || c.nome.charAt(0).toUpperCase() + c.nome.slice(1);
      const sub = c.estado === 'conectado' && c.numero ? `${fone(c.numero)} · Conectado` : ESTADO_TXT[c.estado] || c.estado;
      const acoes = c.estado === 'conectado'
        ? `<button class="link-btn vermelho" data-desconectar="${esc(c.nome)}">Desconectar</button>`
        : `<button class="btn-verde btn-p" data-conectar="${esc(c.nome)}">Conectar</button><button class="link-btn vermelho" data-remover="${esc(c.nome)}" aria-label="Remover ${esc(titulo)}">Remover</button>`;
      return `<div class="num-linha">
        <span class="avatar avatar-p" style="background:${corAvatar(c.nome)}" aria-hidden="true">${esc(iniciais(titulo))}<span class="num-dot ${ESTADO_DOT[c.estado] || 'off'}"></span></span>
        <div class="num-texto"><p>${esc(titulo)}</p><p class="sec pequeno">${esc(sub)}</p></div>
        <div class="num-acoes">${acoes}</div>
      </div>`;
    }).join('') : '<div class="linha"><p class="sec pequeno">Nenhum número conectado ainda.</p></div>';
  } catch (err) {
    box.innerHTML = `<div class="linha"><p class="sec pequeno">${esc(err.message)}</p></div>`;
    return;
  }
  box.querySelectorAll('[data-conectar]').forEach((b) => b.addEventListener('click', () => abrirQr(b.dataset.conectar)));
  box.querySelectorAll('[data-desconectar]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Desconectar este número? As mensagens dele param de chegar até conectar de novo.')) return;
    await api(`/api/conexoes/${b.dataset.desconectar}/desconectar`, { method: 'POST' }).catch((e) => toast(e.message));
    carregarNumeros();
  }));
  box.querySelectorAll('[data-remover]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Remover este número do painel? A caixa de entrada e as conversas continuam no Chatwoot.')) return;
    await api(`/api/conexoes/${b.dataset.remover}`, { method: 'DELETE' }).catch((e) => toast(e.message));
    carregarNumeros();
  }));
}

const qr = { nome: null, timerQr: null, timerEstado: null };
const dialogo = $('#qr-dialog');
function passoQr(qual) {
  for (const p of ['nome', 'qr', 'ok']) $(`#qr-passo-${p}`).hidden = p !== qual;
}
function pararQr() {
  clearInterval(qr.timerQr);
  clearInterval(qr.timerEstado);
  qr.timerQr = qr.timerEstado = null;
}
async function atualizarQr() {
  try {
    const r = await api(`/api/conexoes/${qr.nome}/qr`);
    if (r.estado === 'conectado') return conectou();
    if (r.qr) {
      $('#qr-img').src = r.qr;
      $('#qr-carregando').hidden = true;
    }
  } catch (err) {
    $('#qr-status').textContent = err.message;
  }
}
function conectou() {
  pararQr();
  passoQr('ok');
  carregarNumeros();
}
function abrirQr(nome) {
  pararQr();
  qr.nome = nome;
  $('#qr-titulo').textContent = 'Conectar número';
  $('#qr-img').removeAttribute('src');
  $('#qr-carregando').hidden = false;
  $('#qr-codigo').textContent = '';
  $('#qr-status').textContent = 'O código se renova sozinho a cada 30 segundos.';
  passoQr('qr');
  if (!dialogo.open) dialogo.showModal();
  atualizarQr();
  qr.timerQr = setInterval(atualizarQr, 30000);
  qr.timerEstado = setInterval(async () => {
    try {
      const { estado } = await api(`/api/conexoes/${qr.nome}/estado`);
      if (estado === 'conectado') conectou();
    } catch { /* tenta de novo */ }
  }, 3000);
}
$('#btn-novo-numero').addEventListener('click', () => {
  pararQr();
  $('#qr-titulo').textContent = 'Novo número';
  $('#qr-nome').value = '';
  $('#qr-erro-nome').textContent = '';
  passoQr('nome');
  dialogo.showModal();
  $('#qr-nome').focus();
});
$('#qr-passo-nome').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button');
  btn.disabled = true;
  $('#qr-erro-nome').textContent = '';
  try {
    const { nome } = await api('/api/conexoes', { method: 'POST', body: { nome: $('#qr-nome').value } });
    carregarNumeros();
    abrirQr(nome);
  } catch (err) {
    $('#qr-erro-nome').textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});
$('#qr-gerar-codigo').addEventListener('click', async () => {
  const numero = $('#qr-numero').value.replace(/\D/g, '');
  if (numero.length < 10) return toast('Digite o número com DDD');
  const completo = numero.startsWith('55') ? numero : `55${numero}`;
  try {
    const r = await api(`/api/conexoes/${qr.nome}/qr?numero=${completo}`);
    $('#qr-codigo').textContent = r.codigo || 'Não foi possível gerar o código. Use o QR Code.';
  } catch (err) {
    toast(err.message);
  }
});
$('#qr-fechar').addEventListener('click', () => dialogo.close());
$('#qr-ok').addEventListener('click', () => dialogo.close());
dialogo.addEventListener('close', () => {
  pararQr();
  if (state.me?.usuario.admin && state.tela === 'ajustes') carregarNumeros();
});

// Contatos ignorados
async function carregarIgnorados() {
  const box = $('#lista-ignorados');
  try {
    const { ignorados } = await api('/api/ignorados');
    box.innerHTML = ignorados.length ? ignorados.map((x) => `<div class="num-linha">
        <span class="avatar avatar-p" style="background:${corAvatar(x.nome)}" aria-hidden="true">${esc(iniciais(x.nome))}</span>
        <div class="num-texto"><p>${esc(x.nome || 'Contato')}</p><p class="sec pequeno">${esc(fone(x.telefone))}${x.por ? ` · por ${esc(x.por)}` : ''}</p></div>
        <div class="num-acoes"><button class="link-btn" data-voltar="${esc(x.contactId)}">Analisar de novo</button></div>
      </div>`).join('')
      : '<div class="linha"><p class="sec pequeno">Nenhum contato ignorado. Use “Ignorar este contato” nas ações de uma conversa.</p></div>';
  } catch (err) {
    box.innerHTML = `<div class="linha"><p class="sec pequeno">${esc(err.message)}</p></div>`;
    return;
  }
  box.querySelectorAll('[data-voltar]').forEach((b) => b.addEventListener('click', async () => {
    await api(`/api/ignorados/${b.dataset.voltar}`, { method: 'DELETE' }).catch((e) => toast(e.message));
    toast('Contato volta a ser analisado');
    carregarIgnorados();
  }));
}

// Aparência
const midiaEscura = window.matchMedia('(prefers-color-scheme: dark)');
function lerTema() {
  try { return localStorage.getItem('tema') || 'claro'; } catch { return 'claro'; }
}
function aplicarTema() {
  const t = lerTema();
  const escuro = t === 'escuro' || (t === 'auto' && midiaEscura.matches);
  document.documentElement.classList.toggle('escuro', escuro);
  $('#cor-tema').setAttribute('content', escuro ? '#000000' : '#FFFFFF');
  $$('#tema-opcoes button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.tema === t)));
}
$$('#tema-opcoes button').forEach((b) => b.addEventListener('click', () => {
  try { localStorage.setItem('tema', b.dataset.tema); } catch { /* vale só nesta visita */ }
  aplicarTema();
}));
midiaEscura.addEventListener('change', aplicarTema);
aplicarTema();

// Notificações
const ehIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const instalado = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function b64ToUint8(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}
async function atualizarPushStatus() {
  const st = $('#push-status');
  const btn = $('#btn-push');
  const teste = $('#btn-push-teste');
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    st.textContent = ehIOS && !instalado ? 'Primeiro adicione o app à Tela de Início e abra por lá.' : 'Este navegador não suporta notificações.';
    btn.hidden = true;
    teste.hidden = true;
    return;
  }
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  const ativo = sub && Notification.permission === 'granted';
  st.textContent = ativo ? 'Ativadas neste aparelho' : Notification.permission === 'denied' ? 'Bloqueadas. Libere nos ajustes do aparelho.' : 'Desativadas neste aparelho';
  btn.hidden = !!ativo;
  teste.hidden = !ativo;
}
$('#btn-push').addEventListener('click', async () => {
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('Permissão não concedida');
    const reg = await navigator.serviceWorker.ready;
    const { chave } = await api('/api/push/chave');
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(chave) });
    await api('/api/push/inscrever', { method: 'POST', body: sub.toJSON() });
    toast('Notificações ativadas');
  } catch (err) {
    toast(err.message);
  }
  atualizarPushStatus();
});
$('#btn-push-teste').addEventListener('click', async () => {
  try {
    await api('/api/push/teste', { method: 'POST' });
    toast('Teste enviado');
  } catch (err) {
    toast(err.message);
  }
});
$('#btn-sair').addEventListener('click', async () => {
  await api('/api/logout', { method: 'POST' }).catch(() => {});
  location.reload();
});

// =====================================================================
// INÍCIO
// =====================================================================
async function iniciar() {
  try {
    state.me = await api('/api/me');
  } catch {
    return;
  }
  $('#login').hidden = true;
  $('#app').hidden = false;
  const u = state.me.usuario;
  $('#usuario-nome').textContent = u.name;
  $('#usuario-email').textContent = u.email;
  $('#perfil-avatar').textContent = iniciais(u.name);
  $('#horarios-txt').textContent = horariosTexto(state.me.horarios);
  const p = new URLSearchParams(location.search);
  const aba = p.get('aba');
  if (aba === 'verificacoes' || p.get('data')) state.sub = 'verificacoes'; // aviso de verificação no celular
  // O app abre em Pendências; "?conversa=" (aviso de um cliente) e "?aba=conversas" abrem em Conversas
  const inicial = aba === 'ajustes' ? 'ajustes' : (aba === 'conversas' || p.get('conversa')) && !EMBUTIDO ? 'conversas' : 'pendencias';
  irPara(inicial);
  if (inicial !== 'pendencias') carregarPendencias();
  const conversa = Number(p.get('conversa'));
  if (conversa && !EMBUTIDO) {
    await carregarConversas().catch(() => {});
    abrirChat(conversa);
  }
  history.replaceState(null, '', EMBUTIDO ? '/?embed=1' : '/');
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

// Atualizações automáticas (só com o app visível)
const visivel = () => !document.hidden && state.me;
setInterval(() => { if (visivel() && state.chat && !state.chat.enviando) atualizarChat(); }, 5000);
setInterval(() => { if (visivel() && state.tela === 'conversas') carregarConversas(); }, 10000);
setInterval(() => {
  if (!visivel()) return;
  carregarPendencias();
  if (state.tela === 'pendencias' && state.sub === 'verificacoes') carregarVerificadas();
}, 60000);
document.addEventListener('visibilitychange', () => {
  if (!visivel()) return;
  if (state.chat) atualizarChat();
  if (state.tela === 'conversas') carregarConversas();
  carregarPendencias();
});

fetch('/health').then((r) => r.json()).then((h) => { $('#demo-hint').hidden = !h.demo; }).catch(() => {});
iniciar().then(() => { if (!state.me) mostrarLogin(); });
