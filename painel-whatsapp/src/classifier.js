// Regras que decidem se uma conversa está pendente.
//
// Três situações geram pendência:
//  - pediu_atendente:   o cliente pediu para falar com uma pessoa e nenhum humano respondeu depois.
//  - retorno_prometido: alguém da equipe disse "vou verificar", "já te retorno"... e não voltou a escrever.
//  - sem_resposta:      o cliente mandou a última mensagem e ninguém (nem a IA) respondeu.

export function normalize(text) {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const PROMISE_PATTERNS = [
  /\b(vou|vamos|irei|iremos) (te |lhe )?(verificar|ver|checar|conferir|confirmar|consultar|analisar|levantar|providenciar|averiguar|olhar|perguntar|pesquisar|buscar|solicitar|encaminhar|falar com)\b/,
  /\b(estou|estamos|to|tamo|ja estou|ja estamos) (verificando|vendo|checando|conferindo|confirmando|consultando|analisando|providenciando|levantando|olhando|averiguando|pesquisando|aguardando)\b/,
  /\b(vou|vamos|irei|iremos) (te |lhe )?(retornar|responder|avisar|passar|enviar|mandar|informar|atualizar|chamar|ligar)\b/,
  /\b(ja|logo) (te |lhe )?(retorno|retornamos|respondo|respondemos|aviso|avisamos|falo|falamos|chamo|chamamos|envio|enviamos|mando|mandamos)\b/,
  /\b(retorno|retornamos|respondo|respondemos|aviso|avisamos|te falo|te chamo|envio|enviamos)\b.{0,25}\b(em breve|assim que|logo|mais tarde|amanha|ainda hoje|no maximo|ate o fim|daqui a pouco|ja ja)\b/,
  /\bassim que (eu |a gente |nos )?(tiver|tivermos|souber|soubermos|confirmar|confirmarmos|verificar|verificarmos|receber|recebermos|conseguir)\b/,
  /\b(so |apenas )?(um|uma) (momento|minuto|minutinho|instante|segundo|segundinho)\b/,
  /\b(aguarde|aguarda|aguardem)\b/,
  /\b(ficamos|fico|fiquei|ficou) de\b/,
  /\bdeixa eu (ver|verificar|checar|confirmar|conferir|olhar)\b/,
  /\b(em breve|ja ja) (te |lhe )?(retorno|retornamos|respondo|respondemos|aviso|avisamos)\b/,
  // "amanhã te aviso", "mais tarde te mando o orçamento"
  /\b(amanha|mais tarde|depois|hoje ainda|ainda hoje|daqui a pouco|logo mais|segunda|terca|quarta|quinta|sexta|sabado) (eu |a gente )?(te |lhe )?(aviso|avisamos|retorno|retornamos|falo|chamo|mando|mandamos|envio|enviamos|confirmo|confirmamos|respondo|passo)\b/,
];

// A IA (assistente virtual) passando a conversa para uma pessoa: "vou te conectar com nosso técnico"
const HANDOFF_PATTERNS = [
  /\b(vou|vamos|irei|iremos) (te |lhe |voce )?(conectar|transferir|encaminhar|direcionar|passar|chamar|acionar|repassar)\b.{0,50}\b(tecnico|tecnica|atendente|equipe|especialista|humano|responsavel|time|colega|consultor|consultora|vendedor|vendedora|setor|gerente|laboratorio)\b/,
  /\b(transferindo|encaminhando|conectando|direcionando|repassando)\b.{0,40}\b(tecnico|tecnica|atendente|equipe|especialista|humano|responsavel|time|colega|consultor|consultora|vendedor|vendedora|setor|gerente|laboratorio)\b/,
  /\b(um|uma|nosso|nossa|o|a|algum|alguem) (da |do )?(tecnico|tecnica|atendente|especialista|equipe|consultor|consultora|time|nosso time|nossa equipe)\b.{0,40}\b(vai|ira|vao|irao|ja vai|ja vao) (te |lhe )?(atender|responder|retornar|chamar|confirmar|entrar em contato|falar|dar continuidade|continuar|assumir)\b/,
  /\b(atendimento|conversa) (sera|foi|esta sendo) (transferid[oa]|encaminhad[oa]|direcionad[oa]|repassad[oa])\b/,
];

/** Nome com que a IA se apresenta ("Eu sou o Steve, assistente da ..."), se houver. */
export function nomeDaIa(messages) {
  const re = /\b(?:eu sou|sou|aqui é|aqui e|me chamo)\s+(?:o|a)\s+(\p{L}{2,20}),?\s+(?:o\s+|a\s+|seu\s+|sua\s+)?(?:assistente|atendente virtual)/iu;
  for (const x of messages) {
    if (x.dir !== 'out' || x.author !== 'ia') continue;
    const m = re.exec(x.text || '');
    if (m) return m[1][0].toUpperCase() + m[1].slice(1);
  }
  return '';
}

const ATTENDANT_PATTERNS = [
  /\b(atendente|atendentes|humano|humana)\b/,
  /\bpessoa (real|de verdade)\b/,
  /\b(falar|conversar) com (alguem|uma pessoa|um atendente|uma atendente|o atendente|a atendente|o vendedor|a vendedora|vendedor|responsavel|o responsavel|gerente|o gerente|suporte|o suporte|o dono|a dona|uma pessoa real)\b/,
  /\batendimento (humano|pessoal)\b/,
  /\b(nao quero|nao e|para de|chega de) .{0,15}\b(robo|bot|ia|maquina|automatico)\b/,
  /\b(e|eh|voce e|vc e|isso e) (um )?(robo|bot)\b/,
  /\btem alguem (ai|ae)\b/,
  /\bme (transfere|transfira|passa para|passe para)\b/,
];

// Respostas automáticas do WhatsApp Business (ausência / saudação / "recebemos sua mensagem").
// Não contam como resposta: a conversa continua pendente até alguém responder de verdade.
const AUTO_REPLY_PATTERNS = [
  /\b(no momento|neste momento|agora) (nao|nao) (estamos|podemos|conseguimos|e possivel)\b/,
  /\bfora do (nosso )?horario\b/,
  /\bhorario de (atendimento|funcionamento)\b/,
  /\b(estamos|estou) (ausentes?|fechados?|indisponiveis?|offline)\b/,
  /\bmensagem (automatica|de ausencia)\b/,
  /\bobrigad[oa] (por|pelo|pela) (entrar em |seu |sua |o |a )?(contato|mensagem)\b/,
  /\b(recebemos|recebi) (a |sua |tua )?mensagem\b/,
  /\b(retornaremos|responderemos|entraremos em contato)\b.{0,30}\b(em breve|assim que|o mais (breve|rapido)|logo|possivel)\b/,
  /^(ola|oi|bom dia|boa tarde|boa noite)\W+aqui e (a|o)\b.{60,}/, // saudação longa da empresa (não "oi, aqui é a Dayane")
  /\bpara facilitar (o |seu )?atendimento\b/,
];

const CLOSING = /^(ok|okay|okk+|ok obrigad[oa]|ok muito obrigad[oa]|obrigad[oa]|muito obrigad[oa]|obg|brigad[oa]|valeu|vlw|blz|beleza|show|perfeito|certo|combinado|tudo bem|tudo certo|ta bom|ta|ta certo|joia|top|otimo|entendi|entendido|beleza obrigad[oa]|de nada|bom dia|boa tarde|boa noite|ate mais|ate logo|tchau|amem|sim obrigad[oa]|perfeito obrigad[oa])$/;
// Palavras de confirmação/agradecimento: mensagem feita só delas não pede resposta ("ok, aguardo obrigado")
const ACK_WORDS = new Set(('ok okay okk okkk blz beleza show perfeito certo combinado tudo bem certinho ta bom joia top otimo otima ' +
  'maravilha entendi entendido obrigado obrigada obg obgd brigado brigada valeu vlw muito mt agradeco grato grata de nada ' +
  'aguardo aguardando fico no aguardando aguardamos sim isso ai fechado feito pode ser sem problemas tranquilo tranquila ' +
  'bom dia boa tarde noite ate mais logo amanha tchau abraco abracos amem deus abencoe kkk kkkk kkkkk rs rsrs haha hahaha ' +
  'e a o de pra para entao ja ' +
  // despedida, elogio e confirmação de recebimento ("obrigada pelo atendimento", "chegou certinho, valeu")
  'pela pelo atencao atendimento ajuda carinho paciencia tenha um uma otimo excelente dia final fim semana ' +
  'segunda terca quarta quinta sexta sabado domingo feliz sucesso deus abencoe abencoado abencoada forte beijo beijos bjs bj ' +
  'ficou ficaram gostei amei adorei lindo linda maravilhoso maravilhosa perfeita recebi recebido recebida chegou chegaram ' +
  'certinho aqui peguei retirei deu tudo funcionando funcionou resolvido resolvida resolveu salvou ' +
  'qualquer coisa te chamo falo aviso volto retorno muitissimo demais vcs voces voce vc tmj nos ' +
  'boa bom ate mais logo breve vez novamente sempre').split(' '));

// Mensagem da equipe que, apesar de soar como promessa, está esperando o CLIENTE ("fico no aguardo do seu retorno",
// "deixa eu ver, qual o modelo do aparelho?")
const ESPERA_CLIENTE = [
  /\b(aguardo|aguardamos|aguardando|no aguardo|esperando|espero)\b.{0,25}\b(seu|sua|teu|tua|o seu|a sua|voce|vc|retorno|resposta|confirmacao|pagamento|pix|comprovante|foto|fotos|decisao|ok)\b/,
  /\b(qual|quais|pode (me )?(mandar|enviar|passar|confirmar|informar)|consegue (me )?(mandar|enviar|passar)|me (manda|envia|passa|confirma|informa)|tem como (me )?(mandar|enviar)|voce (tem|prefere|quer|pode)|vc (tem|prefere|quer|pode)|prefere|quer que)\b[^?]{0,80}\?\s*$/,
];

// Informes que não pedem resposta (cliente avisando, sem pergunta)
const NO_REPLY_PATTERNS = [
  /^(ja )?(to|tou|estou|estamos|ja estou) (chegando|indo|saindo|a caminho|no caminho)\b/,
  /^(chego|chegamos|passo ai|passo la|vou passar) (em|daqui|logo|mais tarde|amanha|hoje|depois)\b/,
  /\b(fiz|fizemos|feito|mandei|enviei|ja fiz|ja mandei|ja enviei) (o )?(pix|pagamento|transferencia|deposito)\b(?!.*\?)/,
  /^(vou|vamos) (ver|pensar|verificar|conversar|falar|olhar|decidir|confirmar|analisar)\b.{0,40}\b(e )?(te |lhe |depois )?(aviso|falo|retorno|digo|chamo|confirmo|volto)\b/,
  /^qualquer (coisa|duvida) (eu )?(te |lhe )?(chamo|falo|aviso|procuro|mando mensagem)\b/,
  /^(depois|amanha|mais tarde) (te |lhe )?(aviso|falo|retorno|chamo)\b/,
  // Cliente avisando que vai até a loja ("ok, vou levar amanhã", "passo aí mais tarde")
  /^((ok|blz|beleza|certo|ta bom|combinado|entao|dai|ai|amanha|hoje|mais tarde|depois|eu|ja) )*(vou (ai|la|levar|passar|buscar|retirar|pegar|deixar)|passo (ai|la)|levo|busco|retiro|apareco|dou uma passada)\b/,
];

// Pergunta ou pedido explícito
const QUESTION_START = /^(qual|quais|quanto|quantos|quantas|quando|como|onde|aonde|porque|por que|pq|quem|o que|oque|que horas|tem|teria|voces tem|vcs tem|pode|podem|poderia|consegue|conseguem|da pra|daria|sera|e possivel|ainda|ja esta|ja ta|esta pronto|ta pronto|fica pronto)\b/;
const REQUEST_WORDS = /\b(preciso|precisava|gostaria|queria|quero|quer(ia)? saber|me (manda|envia|passa|fala|diz|avisa|liga|retorna)|orcamento|orcar|valor|preco|quanto (custa|fica|sai)|agendar|marcar|horario|disponivel|disponibilidade|retirar|buscar|garantia|problema|defeito|nao (liga|carrega|funciona|deu|esta|ta)|parou|quebrou|travou|urgente|ajuda|duvida|ainda nao)\b/;

// Cotação/lista de preços enviada por fornecedor (sem pergunta)
const PRICE = /(r\$\s*\d|\b\d{1,3}(\.\d{3})*,\d{2}\b)/g;
const QUOTE_WORDS = /\b(cotacao|orcamento segue|segue (o )?(orcamento|valor|valores|cotacao|tabela|lista)|tabela|lista de precos|valor unitario|unitario|un\b|und\b|pc\b|pcs\b|peca|pecas|estoque|a vista|avista|no pix|frete|prazo de entrega|pronta entrega|original|paralela|incell|oled|tela|bateria|modelo)\b/;

const ONLY_EMOJI = /^[\p{Extended_Pictographic}\p{Emoji_Component}\s!.]+$/u;

export function buildMatchers(rules = {}) {
  const extraPromise = (rules.extraPromiseTerms || []).map((t) => new RegExp(`\\b${escape(normalize(t))}\\b`));
  const extraAttendant = (rules.extraAttendantTerms || []).map((t) => new RegExp(`\\b${escape(normalize(t))}\\b`));
  const promise = [...PROMISE_PATTERNS, ...extraPromise];
  const attendant = [...ATTENDANT_PATTERNS, ...extraAttendant];
  const extraAuto = (rules.autoReplyTerms || []).map((t) => new RegExp(`\\b${escape(normalize(t))}\\b`));
  const auto = [...AUTO_REPLY_PATTERNS, ...extraAuto];
  return {
    isAutoReply: (text) => {
      const n = normalize(text).replace(/[*_~]/g, '').replace(/\s+/g, ' ').trim();
      return !!n && auto.some((re) => re.test(n));
    },
    isPromise: (text) => {
      const n = normalize(text);
      if (!n || !promise.some((re) => re.test(n))) return false;
      return !ESPERA_CLIENTE.some((re) => re.test(n)); // na verdade está esperando o cliente
    },
    isAttendantRequest: (text) => {
      const n = normalize(text);
      return !!n && attendant.some((re) => re.test(n));
    },
    /** A IA disse que vai passar a conversa para uma pessoa da equipe? */
    isHandoff: (text) => {
      const n = normalize(text).replace(/[*_~]/g, '');
      return !!n && HANDOFF_PATTERNS.some((re) => re.test(n));
    },
    /** Mensagem do cliente pede resposta? Retorna 'pergunta' | 'mensagem' | null */
    needsReply: (x) => {
      if (x.hasMedia) return 'midia';
      const raw = (x.text || '').trim();
      if (!raw || ONLY_EMOJI.test(raw)) return null;
      const n = normalize(raw).replace(/[*_~]/g, ' ');
      const words = n.replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
      if (!words) return null;
      const temPergunta = raw.includes('?') || QUESTION_START.test(words);
      if (temPergunta) return 'pergunta';
      if (CLOSING.test(words) || words.split(' ').every((w) => ACK_WORDS.has(w))) return null;
      if (supplierQuote(n)) return null;
      // Avisos ("vou ver e te falo", "amanhã levo aí"), também depois de "ok", "perfeito, obrigado"...
      const semAck = words.replace(/^((ok|okay|blz|beleza|show|perfeito|perfeita|certo|combinado|otimo|otima|obrigad[oa]|muito obrigad[oa]|valeu|vlw|ta bom|tudo bem|entendi|sim|joia|top|maravilha|fechado) )+/, '');
      if (NO_REPLY_PATTERNS.some((re) => re.test(words) || re.test(semAck))) return null;
      if (REQUEST_WORDS.test(words)) return 'pedido';
      return 'mensagem';
    },
    isSupplierQuote: (text) => supplierQuote(normalize(text || '')),
    isClosing: (text) => {
      const raw = (text || '').trim();
      if (!raw) return true; // texto vazio; mídia (foto, áudio) é tratada à parte via hasMedia
      if (ONLY_EMOJI.test(raw)) return true;
      const words = normalize(raw).replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
      return !words || CLOSING.test(words);
    },
  };
}

/** Lista/cotação de preços (fornecedor): tem preço, não tem pergunta, e parece tabela ou cotação. */
function supplierQuote(n) {
  if (!n || n.includes('?')) return false;
  const precos = n.match(PRICE) || [];
  if (!precos.length) return false;
  return precos.length >= 2 || QUOTE_WORDS.test(n);
}

/**
 * Classifica uma conversa.
 * @param {Array<{id:any, at:number, dir:'in'|'out', author:'cliente'|'humano'|'ia'|'celular', name?:string, text?:string, hasMedia?:boolean}>} messages em ordem cronológica
 * @param {object} opts { now, rules, matchers }
 */
export function classify(messages, opts = {}) {
  const now = opts.now ?? Date.now();
  const rules = opts.rules ?? {};
  const m = opts.matchers ?? buildMatchers(rules);
  const waitMin = (rules.waitMinMinutes ?? 15) * 60000;
  const promiseMin = (rules.promiseMinMinutes ?? 30) * 60000;

  // Respostas automáticas (ausência/saudação) enviadas fora do Chatwoot são ignoradas
  const msgs = [...messages]
    .filter((x) => !(x.dir === 'out' && x.author !== 'humano' && m.isAutoReply && m.isAutoReply(x.text)))
    .sort((a, b) => a.at - b.at);
  const isHuman = (x) => x.dir === 'out' && x.author !== 'ia';
  const lastIdx = (pred) => {
    for (let i = msgs.length - 1; i >= 0; i--) if (pred(msgs[i])) return i;
    return -1;
  };

  const lastOut = lastIdx((x) => x.dir === 'out');
  const lastHumanOut = lastIdx(isHuman);
  const flags = [];

  // 1) Pediu atendente e nenhum humano respondeu depois
  let attendant = null;
  for (let i = lastHumanOut + 1; i < msgs.length; i++) {
    const x = msgs[i];
    if (x.dir === 'in' && m.isAttendantRequest(x.text)) {
      attendant = x;
      break;
    }
  }
  // 1b) A IA disse que ia passar para uma pessoa ("vou te conectar com nosso técnico") e ninguém da equipe assumiu
  let repasse = null;
  for (let i = msgs.length - 1; i > lastHumanOut; i--) {
    const x = msgs[i];
    if (x.dir === 'out' && x.author === 'ia' && m.isHandoff && m.isHandoff(x.text)) {
      repasse = x;
      break;
    }
  }
  if (attendant) {
    flags.push({ type: 'pediu_atendente', since: attendant.at, text: attendant.text || '', ...(repasse ? { viaIa: true } : {}) });
  } else if (repasse) {
    flags.push({ type: 'pediu_atendente', since: repasse.at, text: repasse.text || '', viaIa: true, by: 'IA', byAuthor: 'ia' });
  }

  // 2) Prometemos retorno e não voltamos a escrever
  const promiseIdx = lastIdx((x) => x.dir === 'out' && m.isPromise(x.text));
  if (promiseIdx !== -1) {
    const p = msgs[promiseIdx];
    const humanAfter = msgs.slice(promiseIdx + 1).some((x) => isHuman(x) && !m.isPromise(x.text));
    const aiAfter = p.author !== 'ia'
      ? false
      : msgs.slice(promiseIdx + 1).some((x) => x.dir === 'out' && !m.isPromise(x.text));
    // "Vou chamar alguém da equipe" dito pela IA já está coberto por "pediu atendente"
    const coveredByAttendant = p.author === 'ia' && (!!attendant || !!repasse);
    if (!humanAfter && !aiAfter && !coveredByAttendant && now - p.at >= promiseMin) {
      flags.push({ type: 'retorno_prometido', since: p.at, text: p.text || '', by: p.name || '', byAuthor: p.author });
    }
  }

  // 3) Cliente falou por último e ninguém respondeu
  const tailIn = msgs.slice(lastOut + 1).filter((x) => x.dir === 'in');
  if (tailIn.length) {
    // Só conta o que pede resposta: pergunta, pedido, mídia (áudio/foto) ou relato; não conta "ok/aguardo",
    // avisos ("estou chegando", "fiz o pix") nem cotação de fornecedor
    const motivos = tailIn.map((x) => (m.needsReply ? m.needsReply(x) : (x.hasMedia || !m.isClosing(x.text) ? 'mensagem' : null)));
    // Cumprimento sozinho ("boa tarde") abrindo conversa nova (sem nossa mensagem nas últimas 2h) pede resposta
    const GREETING = /^(oi|ola|opa|bom dia|boa tarde|boa noite|oi bom dia|oi boa tarde|oi boa noite|ola bom dia|ola boa tarde|ola boa noite|tudo bem|oi tudo bem)$/;
    const prevOut = lastOut !== -1 ? msgs[lastOut] : null;
    if (!motivos.some(Boolean) && (!prevOut || tailIn[0].at - prevOut.at > 2 * 3600000)) {
      const i = tailIn.findIndex((x) => GREETING.test(normalize(x.text || '').replace(/[^\p{L}\s]/gu, ' ').replace(/\s+/g, ' ').trim()));
      if (i !== -1) motivos[i] = 'mensagem';
    }
    const meaningful = tailIn.filter((x, i) => motivos[i]);
    const motivo = ['pergunta', 'pedido', 'midia', 'mensagem'].find((k) => motivos.includes(k)) || null;
    const promised = flags.some((f) => f.type === 'retorno_prometido');
    const asked = flags.some((f) => f.type === 'pediu_atendente');
    if (meaningful.length && !asked && now - meaningful[0].at >= waitMin) {
      // Se já existe promessa pendente, a nova mensagem do cliente reforça a pendência
      flags.push({
        type: 'sem_resposta',
        since: meaningful[0].at,
        text: meaningful[meaningful.length - 1].text || (meaningful[meaningful.length - 1].hasMedia ? '[mídia]' : ''),
        alsoPromised: promised,
        motivo,
      });
    }
  }

  const aiInvolved = msgs.some((x) => x.author === 'ia');
  // Quem está cuidando da conversa: a IA (última resposta de verdade foi dela) ou alguém da equipe
  const ultimaResposta = lastOut !== -1 ? msgs[lastOut] : null;
  const atendimento = {
    por: !ultimaResposta ? null : ultimaResposta.author === 'ia' ? 'ia' : 'equipe',
    ia: aiInvolved,
    iaNome: aiInvolved ? nomeDaIa(messages) : '',
    repasse: !!repasse,
    repasseEm: repasse ? repasse.at : null,
    // A IA respondeu e o cliente não escreveu depois: a vez é do cliente
    respondeuPorUltimo: msgs.length > 0 && msgs[msgs.length - 1].dir === 'out' && msgs[msgs.length - 1].author === 'ia',
  };
  const lastHuman = lastHumanOut !== -1 ? msgs[lastHumanOut] : null;
  const since = flags.length ? Math.min(...flags.map((f) => f.since)) : null;

  return {
    pending: flags.length > 0,
    flags,
    since,
    waitingMinutes: since ? Math.max(0, Math.round((now - since) / 60000)) : 0,
    aiInvolved,
    atendimento,
    lastHumanName: lastHuman?.name || '',
    lastMessage: msgs.length ? msgs[msgs.length - 1] : null,
  };
}
