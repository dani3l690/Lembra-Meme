/* Lógica pura do Lembra Meme! — também usada pelos testes em Node. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LembraLogic = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const DAY_NAMES = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const DAY_NAMES_LONG = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const WATER_GOAL_ML = 3000;
  const HEALTH_REMINDER_ID = 'saude-creatina-agua';
  const HEALTH_WINDOWS = [
    { id: 'manha', label: 'Manhã', start: '08:00', end: '10:00' },
    { id: 'meio-dia', label: 'Meio do dia', start: '11:30', end: '13:30' },
    { id: 'tarde', label: 'Tarde', start: '15:00', end: '17:00' },
    { id: 'comeco-noite', label: 'Começo da noite', start: '18:30', end: '20:30' }
  ];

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


  function clampWater(value) {
    const number = Math.round(Number(value) || 0);
    return Math.max(0, Math.min(10000, number));
  }

  function normalizeHealthDay(input) {
    const source = input && typeof input === 'object' ? input : {};
    let entries = Array.isArray(source.waterEntries) ? source.waterEntries
      .filter(entry => entry && Number.isFinite(Number(entry.ml)) && Number(entry.ml) !== 0)
      .slice(-100)
      .map(entry => ({ ml: Math.max(-10000, Math.min(10000, Math.round(Number(entry.ml)))), at: cleanText(entry.at, 40) })) : [];
    let waterMl = clampWater(source.waterMl);
    if (!entries.length && waterMl) entries = [{ ml: waterMl, at: '' }];
    if (entries.length) waterMl = clampWater(entries.reduce((sum, entry) => sum + entry.ml, 0));
    return {
      waterMl,
      waterEntries: entries,
      creatine: source.creatine === 'done' || source.creatine === 'not' ? source.creatine : null,
      creatineAt: cleanText(source.creatineAt, 40)
    };
  }

  function normalizeHealth(input) {
    const source = input && typeof input === 'object' ? input : {};
    const days = {};
    if (source.days && typeof source.days === 'object') {
      for (const [day, value] of Object.entries(source.days)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(day)) days[day] = normalizeHealthDay(value);
      }
    }
    const schedule = {};
    if (source.schedule && typeof source.schedule === 'object') {
      for (const [day, value] of Object.entries(source.schedule)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !value || typeof value !== 'object') continue;
        schedule[day] = {};
        for (const windowInfo of HEALTH_WINDOWS) {
          if (parseTime(value[windowInfo.id])) schedule[day][windowInfo.id] = value[windowInfo.id];
        }
      }
    }
    return {
      enabled: source.enabled !== false,
      waterGoalMl: WATER_GOAL_ML,
      days,
      schedule
    };
  }

  function healthDay(inputState, dayKey) {
    const state = normalizeState(inputState);
    return state.health.days[dayKey] || normalizeHealthDay(null);
  }

  function withHealthDay(inputState, dayKey, updater) {
    const state = normalizeState(inputState);
    const current = state.health.days[dayKey] || normalizeHealthDay(null);
    state.health.days[dayKey] = normalizeHealthDay(updater({ ...current, waterEntries: [...current.waterEntries] }));
    return state;
  }

  function addWater(inputState, ml, now) {
    const date = now instanceof Date ? now : new Date(now || Date.now());
    const amount = Math.round(Number(ml) || 0);
    if (!amount) return normalizeState(inputState);
    return withHealthDay(inputState, dateKey(date), day => {
      day.waterEntries.push({ ml: amount, at: date.toISOString() });
      day.waterMl = clampWater(day.waterMl + amount);
      return day;
    });
  }

  function undoWater(inputState, now) {
    const date = now instanceof Date ? now : new Date(now || Date.now());
    return withHealthDay(inputState, dateKey(date), day => {
      day.waterEntries.pop();
      day.waterMl = clampWater(day.waterEntries.reduce((sum, entry) => sum + entry.ml, 0));
      return day;
    });
  }

  function setWater(inputState, ml, now) {
    const date = now instanceof Date ? now : new Date(now || Date.now());
    const target = clampWater(ml);
    return withHealthDay(inputState, dateKey(date), day => {
      const diff = target - day.waterMl;
      if (diff) day.waterEntries.push({ ml: diff, at: date.toISOString() });
      day.waterMl = target;
      return day;
    });
  }

  function setCreatine(inputState, status, now) {
    const date = now instanceof Date ? now : new Date(now || Date.now());
    return withHealthDay(inputState, dateKey(date), day => {
      day.creatine = status === 'done' || status === 'not' ? status : null;
      day.creatineAt = day.creatine ? date.toISOString() : '';
      return day;
    });
  }

  function minutesOf(time) {
    const parsed = parseTime(time);
    return parsed ? parsed.hour * 60 + parsed.minute : 0;
  }

  function timeFromMinutes(total) {
    return pad(Math.floor(total / 60)) + ':' + pad(total % 60);
  }

  function randomTimeInWindow(windowInfo, randomValue) {
    const start = minutesOf(windowInfo.start);
    const end = minutesOf(windowInfo.end);
    const ratio = Math.max(0, Math.min(0.999999, Number(randomValue) || 0));
    return timeFromMinutes(start + Math.floor(ratio * (end - start + 1)));
  }

  function fallbackHealthTime(dayKey, windowInfo) {
    const ratio = (hashCode('saude|' + dayKey + '|' + windowInfo.id) % 10000) / 10000;
    return randomTimeInWindow(windowInfo, ratio);
  }

  function ensureHealthSchedule(inputState, now, horizonDays, randomFn) {
    const state = normalizeState(inputState);
    const start = now instanceof Date ? now : new Date(now || Date.now());
    const days = Math.max(1, Math.min(60, horizonDays || 30));
    const random = typeof randomFn === 'function' ? randomFn : Math.random;
    for (let offset = 0; offset < days; offset++) {
      const key = dateKey(addDays(start, offset));
      if (!state.health.schedule[key]) state.health.schedule[key] = {};
      for (const windowInfo of HEALTH_WINDOWS) {
        if (!parseTime(state.health.schedule[key][windowInfo.id])) {
          state.health.schedule[key][windowInfo.id] = randomTimeInWindow(windowInfo, random());
        }
      }
    }
    // Mantém o backup enxuto: ontem em diante, sem apagar histórico de água/creatina.
    const yesterday = dateKey(addDays(start, -1));
    for (const key of Object.keys(state.health.schedule)) {
      if (key < yesterday) delete state.health.schedule[key];
    }
    return state;
  }

  function healthOccurrences(inputState, date) {
    const state = normalizeState(inputState);
    const day = date instanceof Date ? date : new Date(date || Date.now());
    const key = dateKey(day);
    return HEALTH_WINDOWS.map(windowInfo => {
      const time = (state.health.schedule[key] && state.health.schedule[key][windowInfo.id]) || fallbackHealthTime(key, windowInfo);
      const at = new Date(day);
      const parsed = parseTime(time);
      at.setHours(parsed.hour, parsed.minute, 0, 0);
      return { window: windowInfo, time, at, dateKey: key };
    });
  }

  function healthComplete(day) {
    return Boolean(day && day.creatine === 'done' && day.waterMl >= WATER_GOAL_ML);
  }

  function healthStreak(inputState, now, kind) {
    const state = normalizeState(inputState);
    const start = now instanceof Date ? now : new Date(now || Date.now());
    let count = 0;
    for (let offset = 0; offset < 365; offset++) {
      const key = dateKey(addDays(start, -offset));
      const day = state.health.days[key];
      const ok = kind === 'water' ? Boolean(day && day.waterMl >= WATER_GOAL_ML) : Boolean(day && day.creatine === 'done');
      if (ok) count++;
      else if (offset === 0) continue;
      else break;
    }
    return count;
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
    let reminders = Array.isArray(source.reminders) ? source.reminders.map(normalizeReminder) : [];
    // Migração v1 -> v2: creatina/água fixas viram o painel diário, sem duplicar.
    if (!(Number(source.version) >= 2) && !source.health) {
      reminders = reminders.filter(reminder => reminder.id !== 'creatina' && reminder.id !== 'beber-agua');
    }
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
      version: 2,
      reminders,
      health: normalizeHealth(source.health),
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
    if (text.includes('creatina') && text.includes('agua')) return 'agua';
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


    if (state.health.enabled) {
      for (let offset = 0; offset < days; offset++) {
        const date = addDays(start, offset);
        const key = dateKey(date);
        const day = state.health.days[key] || normalizeHealthDay(null);
        if (healthComplete(day)) continue;
        for (const occurrence of healthOccurrences(state, date)) {
          if (occurrence.at.getTime() <= start.getTime() + 1000) continue;
          const missing = [];
          if (day.creatine !== 'done') missing.push('confirmar a creatina');
          if (day.waterMl < WATER_GOAL_ML) missing.push('beber água (meta de 3 litros)');
          const body = 'Hora de ' + missing.join(' e ') + '. Toca pra confirmar no app.';
          plan.push({
            id: hashCode(HEALTH_REMINDER_ID + '|' + key + '|' + occurrence.window.id + '|' + occurrence.at.toISOString()),
            title: '💪💧 Creatina + água — ' + occurrence.window.label.toLowerCase(),
            body,
            largeBody: body + '\nÁgua registrada hoje: ' + day.waterMl + ' ml de ' + WATER_GOAL_ML + ' ml.',
            schedule: { at: occurrence.at, allowWhileIdle: true },
            channelId: 'lembra-meme',
            actionTypeId: 'LEMBRA_MEME_ACTIONS',
            iconColor: '#ff7a1a',
            autoCancel: true,
            extra: { reminderId: HEALTH_REMINDER_ID, dateKey: key, kind: 'health', windowId: occurrence.window.id }
          });
        }
      }
    }

    for (const snooze of state.snoozes) {
      const reminder = snooze.reminderId === HEALTH_REMINDER_ID
        ? { id: HEALTH_REMINDER_ID, title: 'Creatina + água', note: 'Confirma a creatina e registra a água no app.', icon: '💪', enabled: state.health.enabled }
        : state.reminders.find(item => item.id === snooze.reminderId);
      const at = new Date(snooze.at);
      if (!reminder || !reminder.enabled || at.getTime() <= start.getTime() + 1000) continue;
      if (reminder.id !== HEALTH_REMINDER_ID && completionFor(state, reminder.id, snooze.dateKey)) continue;
      if (reminder.id === HEALTH_REMINDER_ID && healthComplete(state.health.days[snooze.dateKey])) continue;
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

    if (state.health.enabled) {
      for (let offset = 0; offset < 8; offset++) {
        const date = addDays(start, offset);
        const key = dateKey(date);
        if (healthComplete(state.health.days[key])) continue;
        for (const occurrence of healthOccurrences(state, date)) {
          if (occurrence.at > start && (!best || occurrence.at < best.at)) {
            best = {
              reminder: { id: HEALTH_REMINDER_ID, title: 'Creatina + água', note: 'Confirma a creatina e registra a água rumo aos 3 litros.', icon: '💪', enabled: true },
              at: occurrence.at,
              dateKey: key,
              health: true,
              window: occurrence.window
            };
          }
        }
        if (best && best.health) break;
      }
    }

    for (const snooze of state.snoozes) {
      const reminder = snooze.reminderId === HEALTH_REMINDER_ID
        ? { id: HEALTH_REMINDER_ID, title: 'Creatina + água', note: 'Confirma a creatina e registra a água no app.', icon: '💪', enabled: state.health.enabled }
        : state.reminders.find(item => item.id === snooze.reminderId);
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
    HEALTH_REMINDER_ID,
    HEALTH_WINDOWS,
    PHRASES,
    SUGGESTIONS,
    WATER_GOAL_ML,
    addDays,
    addWater,
    buildNotificationPlan,
    completionFor,
    dateKey,
    defaultState,
    ensureHealthSchedule,
    formatDays,
    hashCode,
    healthComplete,
    healthDay,
    healthOccurrences,
    healthStreak,
    nextReminder,
    normalizeReminder,
    normalizeState,
    occurrenceOn,
    parseTime,
    phraseFor,
    randomTimeInWindow,
    setCreatine,
    setWater,
    streak,
    todayItems,
    undoWater
  };
});
