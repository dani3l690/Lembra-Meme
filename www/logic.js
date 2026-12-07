/* Lógica pura do Lembra Meme! — também usada pelos testes em Node. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LembraLogic = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const DAY_NAMES = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const DAY_NAMES_LONG = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

  const PHRASES = {
    creatina: [
      'A creatina tá te olhando igual cobrador no portão. Bora tomar!',
      'Seu eu do futuro mandou avisar: não pula a creatina hoje.',
      'O pote fez pose de fisiculturista. Só falta você tomar.',
      'Missão rápida: creatina + água. O esquecimento perdeu essa rodada.',
      'A creatina não vai se tomar sozinha, campeão. Ainda.',
      'Seu músculo mandou um “oi” e pediu a creatina de hoje.'
    ],
    agua: [
      'A garrafinha colocou óculos escuros só pra te cobrar água.',
      'Hidratação chamando no rádio: câmbio, bebe água.',
      'Seu corpo não é cacto. Bora beber água.',
      'A água tá fazendo fila na sua frente. Atende ela.',
      'Pausa estratégica: água agora, lenda depois.'
    ],
    backup: [
      'O backup do Daniel Sorvetes tá pedindo socorro antes da próxima atualização.',
      'Fiado sem backup é igual sorvete no sol: uma hora derrete.',
      'Salva o backup hoje pra não chorar pelo cardápio amanhã.',
      'O Rogério lembrou por você: exporta o backup do Daniel Sorvetes.'
    ],
    generic: [
      'O relógio fez cara de bravo. Hora de fazer isso aí.',
      'Seu cérebro colocou um post-it gigante nessa tarefa.',
      'Não é assombração, é só o lembrete que você pediu.',
      'O esquecimento tentou fugir, mas o meme pegou ele.',
      'Missão do dia desbloqueada. Bora concluir.',
      'O cachorro apontou pro relógio. Não discute com ele.'
    ],
    followup: [
      'Voltei. O meme não aceita “depois eu faço” como resposta.',
      'Segunda cobrança, com juros de vergonha leve.',
      'Ainda dá tempo de vencer o esquecimento. Bora!',
      'O despertador trouxe reforço. Faz agora e fica livre.',
      'Eu avisei com meme. Agora avisei com meme de novo.'
    ],
    done: [
      'Feito! O esquecimento foi derrotado por hoje.',
      'Missão cumprida. Pode fazer pose de campeão.',
      'Check marcado, meme satisfeito.',
      'Boa! Seu eu do futuro aprovou.'
    ]
  };

  function pad(n) { return String(n).padStart(2, '0'); }

  function dateKey(date) {
    const d = date instanceof Date ? date : new Date(date);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function addDays(date, days) {
    const d = new Date(date);
    d.setDate(d.getDate() + days);
    return d;
  }

  function parseTime(time) {
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(time || ''));
    if (!match) return null;
    return { hour: Number(match[1]), minute: Number(match[2]) };
  }

  function occurrenceOn(reminder, date) {
    const parsed = parseTime(reminder && reminder.time);
    if (!parsed) return null;
    const result = new Date(date);
    result.setHours(parsed.hour, parsed.minute, 0, 0);
    return result;
  }

  function hashCode(text) {
    let hash = 2166136261;
    const value = String(text);
    for (let i = 0; i < value.length; i++) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0) % 2000000000 + 1;
  }

  function cleanText(value, max) {
    return String(value == null ? '' : value).trim().slice(0, max || 120);
  }

  function normalizeReminder(input, index) {
    const source = input && typeof input === 'object' ? input : {};
    const title = cleanText(source.title, 80);
    const time = parseTime(source.time) ? source.time : '08:00';
    let days = Array.isArray(source.days) ? source.days.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6) : [0, 1, 2, 3, 4, 5, 6];
    days = [...new Set(days)].sort((a, b) => a - b);
    if (!days.length) days = [new Date().getDay()];
    return {
      id: cleanText(source.id, 80) || 'lembrete-' + Date.now() + '-' + (index || 0),
      title: title || 'Lembrete',
      note: cleanText(source.note, 220),
      time,
      days,
      enabled: source.enabled !== false,
      icon: cleanText(source.icon, 8) || '⏰',
      nag: source.nag !== false,
      createdAt: cleanText(source.createdAt, 40) || new Date().toISOString()
    };
  }

  function normalizeState(input) {
    const source = input && typeof input === 'object' ? input : {};
    const reminders = Array.isArray(source.reminders) ? source.reminders.map(normalizeReminder) : [];
    const seen = new Set();
    for (const reminder of reminders) {
      if (seen.has(reminder.id)) reminder.id = reminder.id + '-' + hashCode(reminder.title + reminder.time);
      seen.add(reminder.id);
    }
    const completions = {};
    if (source.completions && typeof source.completions === 'object') {
      for (const [day, entries] of Object.entries(source.completions)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !entries || typeof entries !== 'object') continue;
        completions[day] = {};
        for (const [id, entry] of Object.entries(entries)) {
          if (entry && (entry.status === 'done' || entry.status === 'skipped')) {
            completions[day][id] = { status: entry.status, at: cleanText(entry.at, 40) };
          }
        }
      }
    }
    const snoozes = Array.isArray(source.snoozes) ? source.snoozes
      .filter(item => item && item.reminderId && !Number.isNaN(Date.parse(item.at)))
      .map(item => ({
        id: cleanText(item.id, 80) || 'soneca-' + hashCode(item.reminderId + item.at),
        reminderId: cleanText(item.reminderId, 80),
        dateKey: /^\d{4}-\d{2}-\d{2}$/.test(item.dateKey || '') ? item.dateKey : dateKey(new Date(item.at)),
        at: new Date(item.at).toISOString()
      })) : [];
    const level = ['leve', 'normal', 'zoeira'].includes(source.settings && source.settings.memeLevel)
      ? source.settings.memeLevel : 'normal';
    return {
      version: 1,
      reminders,
      completions,
      snoozes,
      settings: { memeLevel: level },
      lastMemeIndex: Number.isInteger(source.lastMemeIndex) ? source.lastMemeIndex : 0
    };
  }

  function defaultState() {
    return normalizeState({
      reminders: [
        {
          id: 'creatina',
          title: 'Tomar creatina',
          note: 'Uma dose com água. Sem negociar com o esquecimento.',
          time: '08:00',
          days: [0, 1, 2, 3, 4, 5, 6],
          enabled: true,
          icon: '💪',
          nag: true
        },
        {
          id: 'beber-agua',
          title: 'Beber água',
          note: 'Um copo bem servido pra acompanhar o dia.',
          time: '10:30',
          days: [0, 1, 2, 3, 4, 5, 6],
          enabled: true,
          icon: '💧',
          nag: false
        },
        {
          id: 'backup-daniel-sorvetes',
          title: 'Backup do Daniel Sorvetes',
          note: 'Exporta o backup no app Daniel Sorvetes antes de atualizar ou desinstalar.',
          time: '20:00',
          days: [0],
          enabled: true,
          icon: '🍦',
          nag: true
        }
      ],
      completions: {},
      snoozes: [],
      settings: { memeLevel: 'normal' },
      lastMemeIndex: 0
    });
  }

  const SUGGESTIONS = [
    {
      id: 'conferir-fiados',
      title: 'Conferir os fiados',
      note: 'Dá uma olhada nos fiados do Daniel Sorvetes antes de fechar o dia.',
      time: '19:00', days: [0, 1, 2, 3, 4, 5, 6], icon: '🧾', nag: false,
      reason: 'Pra nenhum fiado ficar esquecido na gaveta.'
    },
    {
      id: 'resumo-da-manha',
      title: 'Escolher o horário do resumo da manhã',
      note: 'Você topou o resumo, mas ainda não escolheu 7h, 8h ou 9h.',
      time: '09:00', days: [1, 2, 3, 4, 5], icon: '🌅', nag: false,
      reason: 'Essa ficou pendente e o Rogério lembrou.'
    },
    {
      id: 'estoque-sabores',
      title: 'Conferir estoque de sabores',
      note: 'Confere os sabores antes do movimento forte do fim de semana.',
      time: '18:00', days: [6], icon: '🍨', nag: false,
      reason: 'Pra não descobrir que acabou bem na hora da venda.'
    }
  ];

  function phraseCategory(reminder) {
    const text = ((reminder && reminder.title) || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (text.includes('creatina')) return 'creatina';
    if (text.includes('agua')) return 'agua';
    if (text.includes('backup') || text.includes('daniel sorvetes')) return 'backup';
    return 'generic';
  }

  function phraseFor(reminder, dayKey, kind, level) {
    if (level === 'leve') {
      if (kind === 'followup') return 'Só passando pra lembrar de novo.';
      return 'Hora do seu lembrete.';
    }
    const list = kind === 'followup' ? PHRASES.followup : PHRASES[phraseCategory(reminder)];
    const seed = hashCode((reminder && reminder.id) + '|' + dayKey + '|' + kind + '|' + (level || 'normal'));
    return list[seed % list.length];
  }

  function completionFor(state, reminderId, dayKey) {
    return state && state.completions && state.completions[dayKey]
      ? state.completions[dayKey][reminderId] : null;
  }

  function makeNotification(reminder, at, dayKey, kind, level) {
    const phrase = phraseFor(reminder, dayKey, kind, level);
    const prefix = kind === 'followup' ? 'Ainda não fez? ' : kind === 'snooze' ? 'Soneca acabou: ' : '';
    return {
      id: hashCode(reminder.id + '|' + dayKey + '|' + kind + '|' + at.toISOString()),
      title: prefix + reminder.icon + ' ' + reminder.title,
      body: phrase,
      largeBody: phrase + (reminder.note ? '\n' + reminder.note : ''),
      schedule: { at: new Date(at), allowWhileIdle: true },
      channelId: 'lembra-meme',
      actionTypeId: 'LEMBRA_MEME_ACTIONS',
      iconColor: '#ff7a1a',
      autoCancel: true,
      extra: { reminderId: reminder.id, dateKey: dayKey, kind }
    };
  }

  function buildNotificationPlan(inputState, now, horizonDays) {
    const state = normalizeState(inputState);
    const start = now instanceof Date ? now : new Date(now || Date.now());
    const days = Math.max(1, Math.min(60, horizonDays || 30));
    const level = state.settings.memeLevel;
    const plan = [];

    for (const reminder of state.reminders) {
      if (!reminder.enabled) continue;
      for (let offset = 0; offset < days; offset++) {
        const date = addDays(start, offset);
        if (!reminder.days.includes(date.getDay())) continue;
        const key = dateKey(date);
        if (completionFor(state, reminder.id, key)) continue;
        const at = occurrenceOn(reminder, date);
        if (at.getTime() > start.getTime() + 1000) {
          plan.push(makeNotification(reminder, at, key, 'main', level));
        }
        if (reminder.nag) {
          const followupAt = new Date(at.getTime() + 10 * 60 * 1000);
          if (followupAt.getTime() > start.getTime() + 1000) {
            plan.push(makeNotification(reminder, followupAt, key, 'followup', level));
          }
        }
      }
    }

    for (const snooze of state.snoozes) {
      const reminder = state.reminders.find(item => item.id === snooze.reminderId);
      const at = new Date(snooze.at);
      if (!reminder || !reminder.enabled || at.getTime() <= start.getTime() + 1000) continue;
      if (completionFor(state, reminder.id, snooze.dateKey)) continue;
      plan.push(makeNotification(reminder, at, snooze.dateKey, 'snooze', level));
    }

    plan.sort((a, b) => a.schedule.at - b.schedule.at);
    return plan.slice(0, 500);
  }

  function todayItems(inputState, now) {
    const state = normalizeState(inputState);
    const date = now instanceof Date ? now : new Date(now || Date.now());
    const key = dateKey(date);
    return state.reminders
      .filter(reminder => reminder.enabled && reminder.days.includes(date.getDay()))
      .map(reminder => ({
        reminder,
        at: occurrenceOn(reminder, date),
        completion: completionFor(state, reminder.id, key)
      }))
      .sort((a, b) => a.at - b.at);
  }

  function nextReminder(inputState, now) {
    const state = normalizeState(inputState);
    const start = now instanceof Date ? now : new Date(now || Date.now());
    let best = null;
    for (const reminder of state.reminders) {
      if (!reminder.enabled) continue;
      for (let offset = 0; offset < 8; offset++) {
        const date = addDays(start, offset);
        if (!reminder.days.includes(date.getDay())) continue;
        const key = dateKey(date);
        if (completionFor(state, reminder.id, key)) continue;
        const at = occurrenceOn(reminder, date);
        if (at.getTime() > start.getTime() && (!best || at < best.at)) best = { reminder, at, dateKey: key };
        break;
      }
    }
    for (const snooze of state.snoozes) {
      const reminder = state.reminders.find(item => item.id === snooze.reminderId);
      const at = new Date(snooze.at);
      if (reminder && reminder.enabled && at > start && (!best || at < best.at)) {
        best = { reminder, at, dateKey: snooze.dateKey, snooze: true };
      }
    }
    return best;
  }

  function streak(inputState, now) {
    const state = normalizeState(inputState);
    const start = now instanceof Date ? now : new Date(now || Date.now());
    let count = 0;
    for (let offset = 0; offset < 365; offset++) {
      const date = addDays(start, -offset);
      const scheduled = state.reminders.filter(r => r.enabled && r.days.includes(date.getDay()));
      if (!scheduled.length) continue;
      const key = dateKey(date);
      const allDone = scheduled.every(r => {
        const entry = completionFor(state, r.id, key);
        return entry && entry.status === 'done';
      });
      if (allDone) count++;
      else if (offset === 0) continue;
      else break;
    }
    return count;
  }

  function formatDays(days) {
    const sorted = [...new Set(days || [])].sort((a, b) => a - b);
    if (sorted.length === 7) return 'Todos os dias';
    if (sorted.join(',') === '1,2,3,4,5') return 'Segunda a sexta';
    if (sorted.join(',') === '0,6') return 'Fins de semana';
    return sorted.map(day => DAY_NAMES[day]).join(', ');
  }

  return {
    DAY_NAMES,
    DAY_NAMES_LONG,
    PHRASES,
    SUGGESTIONS,
    addDays,
    buildNotificationPlan,
    completionFor,
    dateKey,
    defaultState,
    formatDays,
    hashCode,
    nextReminder,
    normalizeReminder,
    normalizeState,
    occurrenceOn,
    parseTime,
    phraseFor,
    streak,
    todayItems
  };
});
