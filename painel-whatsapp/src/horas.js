// Hora real das mensagens. O Chatwoot guarda a hora em que a mensagem CHEGOU a ele; quando o número fica
// desconectado e sincroniza depois, mensagens de dias atrás entram com a hora de "agora". A Evolution guarda
// a hora original do WhatsApp (messageTimestamp); aqui o painel troca a hora de chegada pela hora real.
// Vale para tudo: ordem e data na conversa, "aguardando há...", pendências e verificações.

const waid = (m) => {
  const s = String(m?.source_id || '');
  return s.startsWith('WAID:') ? s.slice(5) : '';
};

const numero = (v) => {
  if (v == null) return 0;
  if (typeof v === 'object') return Number(v.low ?? v.value ?? 0) || 0; // alguns formatos trazem { low, high }
  return Number(v) || 0;
};

/** JID do contato (5541...@s.whatsapp.net) a partir das mensagens recebidas, se houver. */
export function jidDasMensagens(raw) {
  for (const m of raw) {
    if (m.message_type !== 0) continue;
    const id = String(m.sender?.identifier || '');
    if (id.endsWith('@s.whatsapp.net')) return id;
    const tel = String(m.sender?.phone_number || '').replace(/\D/g, '');
    if (tel.length >= 10) return `${tel}@s.whatsapp.net`;
  }
  return '';
}

export class HorasReais {
  constructor({ evolution, logger = console, toleranciaSeg = 90, revalidarMs = 10 * 60000, maxGuardadas = 30000 }) {
    this.evolution = evolution;
    this.log = logger;
    this.tolerancia = toleranciaSeg;
    this.revalidarMs = revalidarMs;
    this.maxGuardadas = maxGuardadas;
    this.reais = new Map(); // id da mensagem no WhatsApp -> hora real em segundos
    this.semRegistro = new Map(); // id -> quando procurou e não achou (para não insistir a cada leitura)
    this.instancias = null; // { at, nomes }
  }

  async nomesDasInstancias() {
    if (this.instancias && Date.now() - this.instancias.at < 10 * 60000) return this.instancias.nomes;
    const nomes = (await this.evolution.list()).map((i) => i.nome);
    this.instancias = { at: Date.now(), nomes };
    return nomes;
  }

  /**
   * Troca, nas mensagens brutas do Chatwoot, a hora de chegada pela hora real do WhatsApp.
   * Guarda a hora de chegada em `chegou_em` quando a diferença passa da tolerância.
   */
  async corrigir(raw, jid = '') {
    if (!this.evolution?.configured || !raw.length) return raw;
    const agora = Date.now();
    const faltam = raw.filter((m) => {
      const id = waid(m);
      if (!id || this.reais.has(id)) return false;
      const antes = this.semRegistro.get(id);
      return !antes || agora - antes > this.revalidarMs;
    });
    const alvo = jid || jidDasMensagens(raw);
    if (faltam.length && alvo) {
      try {
        for (const inst of await this.nomesDasInstancias()) {
          let registros = [];
          try {
            registros = await this.evolution.recentMessages(inst, alvo, 100);
          } catch {
            continue;
          }
          for (const r of registros) {
            const ts = numero(r?.messageTimestamp);
            if (r?.key?.id && ts > 0) this.reais.set(r.key.id, ts);
          }
          if (faltam.every((m) => this.reais.has(waid(m)))) break;
        }
      } catch (err) {
        this.log.error(`[horas] ${err.message}`);
      }
      for (const m of faltam) if (!this.reais.has(waid(m))) this.semRegistro.set(waid(m), agora);
      while (this.reais.size > this.maxGuardadas) this.reais.delete(this.reais.keys().next().value);
      while (this.semRegistro.size > this.maxGuardadas) this.semRegistro.delete(this.semRegistro.keys().next().value);
    }
    for (const m of raw) {
      const ts = this.reais.get(waid(m));
      if (!ts) continue;
      const chegada = m.chegou_em ?? m.created_at;
      if (Math.abs(chegada - ts) > this.tolerancia) {
        m.chegou_em = chegada;
        m.created_at = ts;
      }
    }
    return raw;
  }
}
