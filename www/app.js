'use strict';

const Logic = window.LembraLogic;
const STORAGE_KEY = 'lembra-meme-v1';
const $ = id => document.getElementById(id);
const plugins = () => (window.Capacitor && window.Capacitor.Plugins) || {};
const LocalNotifications = () => plugins().LocalNotifications || null;
const Filesystem = () => plugins().Filesystem || null;
const Share = () => plugins().Share || null;
const Haptics = () => plugins().Haptics || null;

const MEMES = [
  { src: 'assets/meme-01.jpg', caption: 'A creatina chegou voando. Não tem mais desculpa.' },
  { src: 'assets/meme-02.jpg', caption: 'O despertador cansou de esperar e saiu correndo atrás de você.' },
  { src: 'assets/meme-03.jpg', caption: 'A garrafinha tá estilosa, mas continua esperando você beber água.' },
  { src: 'assets/meme-04.jpg', caption: 'O halter tá julgando seu calendário em silêncio.' },
  { src: 'assets/meme-05.jpg', caption: 'Até o gato já separou a dose. E você?' },
  { src: 'assets/meme-06.jpg', caption: 'O cachorro apontou pro relógio. Obedece o fiscal.' },
  { src: 'assets/meme-07.jpg', caption: 'Seu cérebro colocou post-it em tudo pra ver se agora vai.' },
  { src: 'assets/meme-08.jpg', caption: 'A bolsa da academia já tá pronta e fazendo sinal pra você.' },
  { src: 'assets/meme-09.jpg', caption: 'O galo conferiu a lista e marcou tudo. Sua vez.' },
  { src: 'assets/meme-10.jpg', caption: 'A notificação virou monstrinho porque você ignorou ela.' },
  { src: 'assets/meme-11.jpg', caption: 'Banana e shake comemorando porque você lembrou.' },
  { src: 'assets/meme-12.jpg', caption: 'Essa cara é de quem lembrou no último segundo.' }
];

let state = loadState();
let permissionState = 'unknown';
let exactState = 'unknown';
let currentNext = null;
let editorDays = new Set([0, 1, 2, 3, 4, 5, 6]);
let memeIndex = Math.abs(state.lastMemeIndex || 0) % MEMES.length;
let toastTimer = null;
let actionListenerReady = false;
let scheduleInfo = { count: null, nextAt: null, pending: null };

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return Logic.defaultState();
    const parsed = JSON.parse(raw);
    const normalized = Logic.normalizeState(parsed);
    return normalized.reminders.length || parsed.health || Number(parsed.version) >= 2 ? normalized : Logic.defaultState();
  } catch (error) {
    return Logic.defaultState();
  }
}

function saveState() {
  state = Logic.ensureHealthSchedule(state, new Date(), 30);
  state = Logic.normalizeState(state);
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (error) { /* aparelho sem espaço */ }
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function showToast(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add('hidden'), 3600);
}

async function vibrate(style) {
  try {
    const haptics = Haptics();
    if (haptics && haptics.impact) await haptics.impact({ style: style || 'MEDIUM' });
    else if (navigator.vibrate) navigator.vibrate(35);
  } catch (error) { /* vibração é opcional */ }
}

function formatDateHeader(date) {
  const text = date.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function relativeDay(date, now) {
  const startToday = new Date(now); startToday.setHours(0, 0, 0, 0);
  const startDate = new Date(date); startDate.setHours(0, 0, 0, 0);
  const diff = Math.round((startDate - startToday) / 86400000);
  if (diff === 0) return 'hoje';
  if (diff === 1) return 'amanhã';
  return Logic.DAY_NAMES_LONG[date.getDay()];
}

function reminderById(id) {
  return state.reminders.find(reminder => reminder.id === id) || null;
}

function setMeme(index, updateHero) {
  memeIndex = ((index % MEMES.length) + MEMES.length) % MEMES.length;
  state.lastMemeIndex = memeIndex;
  const meme = MEMES[memeIndex];
  $('daily-meme').src = meme.src;
  $('daily-caption').textContent = meme.caption;
  $('meme-modal-image').src = meme.src;
  $('meme-modal-caption').textContent = meme.caption;
  if (updateHero) $('hero-meme').src = meme.src;
}

function randomMeme(updateHero) {
  let next = memeIndex;
  while (MEMES.length > 1 && next === memeIndex) next = Math.floor(Math.random() * MEMES.length);
  setMeme(next, updateHero);
  saveState();
}


function formatMl(value) {
  return Number(value || 0).toLocaleString('pt-BR') + ' ml';
}

function renderHealth(now) {
  const key = Logic.dateKey(now);
  const day = Logic.healthDay(state, key);
  const goal = Logic.WATER_GOAL_ML;
  const remaining = Math.max(0, goal - day.waterMl);
  $('water-total').textContent = formatMl(day.waterMl) + ' de ' + formatMl(goal);
  $('water-remaining').textContent = remaining ? 'faltam ' + formatMl(remaining) : 'meta batida hoje 🎉';
  $('water-bar').style.width = Math.min(100, Math.round(day.waterMl / goal * 100)) + '%';
  $('btn-water-undo').disabled = !day.waterEntries.length;
  $('creatine-status').textContent = day.creatine === 'done'
    ? 'Confirmada hoje ✅'
    : day.creatine === 'not' ? 'Marcada como não tomada hoje.' : 'Ainda não confirmada.';
  $('btn-creatine-done').classList.toggle('secondary', day.creatine === 'done');
  $('btn-creatine-done').classList.toggle('primary', day.creatine !== 'done');
  $('health-streak').textContent = 'Sequência: creatina ' + Logic.healthStreak(state, now, 'creatine') +
    ' dia(s) · meta de água ' + Logic.healthStreak(state, now, 'water') + ' dia(s).';

  const occurrences = Logic.healthOccurrences(state, now);
  const complete = Logic.healthComplete(day);
  const next = occurrences.find(item => item.at > now);
  $('health-next').textContent = complete
    ? 'Creatina confirmada e meta de água batida. Os próximos avisos de hoje foram pausados.'
    : next
      ? 'Próximo aviso sorteado: hoje às ' + next.time + ' (' + next.window.label.toLowerCase() + ').'
      : 'Os avisos de hoje já passaram; amanhã sorteia horários novos.';
  $('health-schedule').innerHTML = occurrences.map(item =>
    '<span class="pill">' + escapeHtml(item.window.label) + ' · ' + escapeHtml(item.time) + '</span>'
  ).join('');

  const rows = [];
  for (let offset = 0; offset < 7; offset++) {
    const date = Logic.addDays(now, -offset);
    const itemKey = Logic.dateKey(date);
    const item = Logic.healthDay(state, itemKey);
    rows.push('<div class="health-history-row"><span>' +
      escapeHtml(offset === 0 ? 'Hoje' : date.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })) +
      '</span><span>' + formatMl(item.waterMl) + ' · creatina ' +
      (item.creatine === 'done' ? 'sim' : item.creatine === 'not' ? 'não' : 'sem confirmar') + '</span></div>');
  }
  $('health-history-list').innerHTML = rows.join('');
}

function openHealthPanel(message) {
  document.querySelectorAll('.bottom-nav button').forEach(item => item.classList.toggle('active', item.dataset.tab === 'tab-hoje'));
  document.querySelectorAll('.tab').forEach(tab => tab.classList.toggle('active', tab.id === 'tab-hoje'));
  render();
  $('health-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (message) showToast(message);
}

function renderNext(now) {
  currentNext = Logic.nextReminder(state, now);
  const doneButton = $('btn-next-done');
  const snoozeButton = $('btn-next-snooze');
  if (!currentNext) {
    $('next-title').textContent = 'Nenhuma cobrança por enquanto';
    $('next-detail').textContent = 'Ative um lembrete ou crie outro para o meme voltar ao trabalho.';
    doneButton.disabled = true;
    snoozeButton.disabled = true;
    doneButton.textContent = 'Já fiz';
    return;
  }
  const { reminder, at } = currentNext;
  $('next-title').textContent = reminder.icon + ' ' + reminder.title;
  $('next-detail').textContent = relativeDay(at, now) + ' às ' + at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) +
    (reminder.note ? ' — ' + reminder.note : '');
  doneButton.disabled = false;
  snoozeButton.disabled = false;
  doneButton.textContent = currentNext.health ? 'Confirmar agora' : 'Já fiz';
}

function renderStats(now) {
  const items = Logic.todayItems(state, now);
  const done = items.filter(item => item.completion && item.completion.status === 'done').length;
  $('stat-progress').textContent = done + '/' + items.length;
  $('stat-streak').textContent = Logic.streak(state, now);
  $('stat-active').textContent = state.reminders.filter(reminder => reminder.enabled).length;
  $('progress-bar').style.width = items.length ? Math.round(done / items.length * 100) + '%' : '0%';
}

function statusPill(item) {
  if (!item.completion) return '<span class="pill">Pendente</span>';
  if (item.completion.status === 'done') return '<span class="pill done">Feito</span>';
  return '<span class="pill skipped">Pulado hoje</span>';
}

function renderToday(now) {
  const items = Logic.todayItems(state, now);
  const list = $('today-list');
  if (!items.length) {
    list.innerHTML = '<div class="empty-card"><strong>Nada marcado pra hoje</strong>O meme tá de folga, mas você pode criar um lembrete novo.</div>';
    return;
  }
  list.innerHTML = items.map(item => {
    const reminder = item.reminder;
    const completed = Boolean(item.completion);
    return `
      <article class="reminder-card">
        <div class="reminder-main">
          <div class="reminder-icon">${escapeHtml(reminder.icon)}</div>
          <div class="reminder-copy">
            <h3>${escapeHtml(reminder.title)}</h3>
            ${reminder.note ? '<p>' + escapeHtml(reminder.note) + '</p>' : ''}
            <div class="meta">
              <span class="pill">${escapeHtml(reminder.time)}</span>
              ${statusPill(item)}
              ${reminder.nag ? '<span class="pill">Cobra de novo em 10 min</span>' : ''}
            </div>
          </div>
        </div>
        <div class="card-actions">
          ${completed
            ? '<button type="button" data-action="undo" data-id="' + escapeHtml(reminder.id) + '">Desfazer</button>'
            : '<button type="button" class="done-button" data-action="done" data-id="' + escapeHtml(reminder.id) + '">Já fiz</button>' +
              '<button type="button" data-action="snooze" data-id="' + escapeHtml(reminder.id) + '">Adiar 10 min</button>' +
              '<button type="button" class="ghost" data-action="skip" data-id="' + escapeHtml(reminder.id) + '">Pular hoje</button>'}
          <button type="button" class="ghost" data-action="edit" data-id="' + escapeHtml(reminder.id) + '">Editar</button>
        </div>
      </article>`;
  }).join('');
}

function renderReminders() {
  const list = $('reminder-list');
  if (!state.reminders.length) {
    list.innerHTML = '<div class="empty-card"><strong>Nenhum lembrete cadastrado</strong>Toque em “+ Novo” e coloca o meme pra trabalhar.</div>';
  } else {
    list.innerHTML = state.reminders.map(reminder => `
      <article class="reminder-card">
        <div class="reminder-main">
          <div class="reminder-icon">${escapeHtml(reminder.icon)}</div>
          <div class="reminder-copy">
            <h3>${escapeHtml(reminder.title)}</h3>
            ${reminder.note ? '<p>' + escapeHtml(reminder.note) + '</p>' : ''}
            <div class="meta">
              <span class="pill">${escapeHtml(reminder.time)}</span>
              <span class="pill">${escapeHtml(Logic.formatDays(reminder.days))}</span>
              <span class="pill ${reminder.enabled ? 'done' : 'off'}">${reminder.enabled ? 'Ativo' : 'Pausado'}</span>
              ${reminder.nag ? '<span class="pill">Cobrança extra</span>' : ''}
            </div>
          </div>
        </div>
        <div class="card-actions">
          <button type="button" data-action="toggle" data-id="${escapeHtml(reminder.id)}">${reminder.enabled ? 'Pausar' : 'Ativar'}</button>
          <button type="button" class="ghost" data-action="edit" data-id="${escapeHtml(reminder.id)}">Editar</button>
        </div>
      </article>`).join('');
  }

  $('suggestion-list').innerHTML = Logic.SUGGESTIONS.map(suggestion => {
    const exists = state.reminders.some(reminder => reminder.id === suggestion.id);
    return `
      <article class="suggestion-card">
        <div class="reminder-main">
          <div class="reminder-icon">${escapeHtml(suggestion.icon)}</div>
          <div class="reminder-copy">
            <h3>${escapeHtml(suggestion.title)}</h3>
            <p>${escapeHtml(suggestion.reason)}</p>
            <div class="meta">
              <span class="pill">${escapeHtml(suggestion.time)}</span>
              <span class="pill">${escapeHtml(Logic.formatDays(suggestion.days))}</span>
            </div>
          </div>
        </div>
        <div class="card-actions">
          <button type="button" class="${exists ? 'ghost' : 'done-button'}" data-action="suggestion" data-id="${escapeHtml(suggestion.id)}" ${exists ? 'disabled' : ''}>${exists ? 'Já está no app' : 'Adicionar lembrete'}</button>
        </div>
      </article>`;
  }).join('');
}

function renderMemes() {
  $('meme-grid').innerHTML = MEMES.map((meme, index) => `
    <button type="button" class="meme-tile" data-meme-index="${index}">
      <img src="${meme.src}" alt="Meme ilustrado ${index + 1}" loading="lazy">
      <span>${escapeHtml(meme.caption)}</span>
    </button>`).join('');
}

function renderSettings() {
  document.querySelectorAll('#meme-level button').forEach(button => {
    button.classList.toggle('active', button.dataset.level === state.settings.memeLevel);
  });
  const permissionText = {
    granted: 'Notificações permitidas. O meme pode te cobrar fora do app.',
    denied: 'Notificações bloqueadas. Libere nas configurações do Android para receber os lembretes.',
    prompt: 'Permissão ainda não concedida.',
    'prompt-with-rationale': 'Permissão ainda não concedida.',
    unknown: 'Verificando permissão...',
    web: 'Você está na versão de teste no navegador. No APK, as notificações funcionam com o app fechado.'
  };
  $('notification-status').textContent = permissionText[permissionState] || permissionText.unknown;
  $('permission-card').classList.toggle('hidden', permissionState === 'granted' || permissionState === 'web');
  if (exactState === 'granted') {
    $('exact-status').textContent = 'Alarmes exatos liberados: o aviso chega no horário marcado.';
    $('btn-exact-settings').classList.add('hidden');
  } else if (exactState === 'denied') {
    $('exact-status').textContent = 'Alarmes exatos bloqueados: o Android pode atrasar alguns avisos.';
    $('btn-exact-settings').classList.remove('hidden');
  } else {
    $('exact-status').textContent = '';
    $('btn-exact-settings').classList.add('hidden');
  }
  if (permissionState === 'web') {
    $('schedule-status').textContent = 'Agenda de notificações: prévia no navegador; no APK ela é conferida no aparelho.';
  } else if (scheduleInfo.pending == null) {
    $('schedule-status').textContent = 'Agenda de notificações: ainda não conferida nesta abertura.';
  } else if (scheduleInfo.pending > 0) {
    $('schedule-status').textContent = 'Agenda de notificações: ' + scheduleInfo.pending + ' aviso(s) aguardando no Android' +
      (scheduleInfo.nextAt ? '; próximo em ' + scheduleInfo.nextAt.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '') + '.';
  } else {
    $('schedule-status').textContent = 'Agenda de notificações: nenhum aviso aguardando. Toque em “Reagendar lembretes agora” e confira a permissão.';
  }
}

function render() {
  const now = new Date();
  $('header-date').textContent = formatDateHeader(now);
  renderHealth(now);
  renderNext(now);
  renderStats(now);
  renderToday(now);
  renderReminders();
  renderSettings();
}

async function setupNotificationChannelAndActions() {
  const notifications = LocalNotifications();
  if (!notifications) return;
  try {
    if (notifications.createChannel) {
      await notifications.createChannel({
        id: 'lembra-meme',
        name: 'Lembretes com meme',
        description: 'Cobranças engraçadas para não esquecer suas tarefas',
        importance: 5,
        visibility: 1,
        vibration: true,
        lights: true,
        lightColor: '#ff7a1a'
      });
    }
  } catch (error) { /* canal já pode existir */ }
  try {
    if (notifications.registerActionTypes) {
      await notifications.registerActionTypes({
        types: [{
          id: 'LEMBRA_MEME_ACTIONS',
          actions: [
            { id: 'done', title: 'Já fiz', foreground: true },
            { id: 'snooze', title: 'Adiar 10 min', foreground: true }
          ]
        }]
      });
    }
  } catch (error) { /* botões são um bônus; tocar na notificação continua funcionando */ }

  if (!actionListenerReady && notifications.addListener) {
    actionListenerReady = true;
    try {
      await notifications.addListener('localNotificationActionPerformed', async event => {
        const notification = event && event.notification ? event.notification : {};
        const extra = notification.extra || notification.data || {};
        if (!extra.reminderId) return;
        if (extra.reminderId === Logic.HEALTH_REMINDER_ID) {
          if (event.actionId === 'snooze') await snoozeReminder(extra.reminderId, extra.dateKey || Logic.dateKey(new Date()));
          else openHealthPanel('Confirma a creatina e registra a água aí, Ed.');
          return;
        }
        if (event.actionId === 'done') await markDone(extra.reminderId, extra.dateKey || Logic.dateKey(new Date()));
        else if (event.actionId === 'snooze') await snoozeReminder(extra.reminderId, extra.dateKey || Logic.dateKey(new Date()));
        else {
          randomMeme(true);
          showToast('O meme fiscal chegou. Confere o lembrete aí.');
        }
      });
    } catch (error) { /* listener opcional */ }
  }
}

async function checkPermissions() {
  const notifications = LocalNotifications();
  if (!notifications) {
    permissionState = 'web';
    exactState = 'web';
    renderSettings();
    return permissionState;
  }
  try {
    const result = await notifications.checkPermissions();
    permissionState = result && result.display ? result.display : 'unknown';
  } catch (error) {
    permissionState = 'unknown';
  }
  try {
    if (notifications.checkExactNotificationSetting) {
      const exact = await notifications.checkExactNotificationSetting();
      exactState = exact && exact.exact_alarm ? exact.exact_alarm : 'unknown';
    }
  } catch (error) {
    exactState = 'unknown';
  }
  renderSettings();
  return permissionState;
}

async function requestPermissions() {
  const notifications = LocalNotifications();
  if (!notifications) {
    if ('Notification' in window) {
      const result = await Notification.requestPermission();
      permissionState = result === 'granted' ? 'granted' : 'denied';
    } else permissionState = 'web';
    renderSettings();
    return permissionState;
  }
  await setupNotificationChannelAndActions();
  try {
    const result = await notifications.requestPermissions();
    permissionState = result && result.display ? result.display : 'unknown';
  } catch (error) {
    permissionState = 'denied';
  }
  await checkPermissions();
  if (permissionState === 'granted') {
    await rebuildNotifications();
    showToast('Notificações ativadas. Agora o meme consegue te cobrar.');
  } else {
    showToast('Sem permissão, o lembrete não consegue aparecer fora do app.');
  }
  return permissionState;
}

async function rebuildNotifications() {
  const notifications = LocalNotifications();
  if (!notifications) return { ok: false, reason: 'web', count: 0 };
  await setupNotificationChannelAndActions();
  if (permissionState === 'unknown') await checkPermissions();
  if (permissionState !== 'granted') return { ok: false, reason: 'permission', count: 0 };

  try {
    const pending = await notifications.getPending();
    const toCancel = (pending && pending.notifications ? pending.notifications : [])
      .filter(item => !(item.extra && item.extra.kind === 'test'))
      .map(item => ({ id: item.id }));
    if (toCancel.length) await notifications.cancel({ notifications: toCancel });

    state = Logic.ensureHealthSchedule(state, new Date(), 30);
    saveState();
    const plan = Logic.buildNotificationPlan(state, new Date(), 30);
    for (let i = 0; i < plan.length; i += 100) {
      await notifications.schedule({ notifications: plan.slice(i, i + 100) });
    }
    let pendingAfter = [];
    try {
      const pendingResult = await notifications.getPending();
      pendingAfter = pendingResult && pendingResult.notifications ? pendingResult.notifications : [];
    } catch (error) { pendingAfter = []; }
    scheduleInfo = {
      count: plan.length,
      pending: pendingAfter.length,
      nextAt: plan.length ? plan[0].schedule.at : null
    };
    renderSettings();
    return { ok: pendingAfter.length > 0 || plan.length === 0, count: plan.length, pending: pendingAfter.length };
  } catch (error) {
    console.warn('Falha ao reagendar notificações', error);
    scheduleInfo = { count: 0, pending: 0, nextAt: null };
    renderSettings();
    return { ok: false, reason: 'error', count: 0, pending: 0 };
  }
}

async function afterStateChange(message) {
  saveState();
  render();
  const result = await rebuildNotifications();
  if (message) showToast(message);
  return result;
}

async function markDone(id, dayKey) {
  const key = dayKey || Logic.dateKey(new Date());
  if (!state.completions[key]) state.completions[key] = {};
  state.completions[key][id] = { status: 'done', at: new Date().toISOString() };
  state.snoozes = state.snoozes.filter(item => !(item.reminderId === id && item.dateKey === key));
  randomMeme(true);
  await vibrate('MEDIUM');
  const phrases = Logic.PHRASES.done;
  await afterStateChange(phrases[Math.floor(Math.random() * phrases.length)]);
}

async function skipToday(id) {
  const key = Logic.dateKey(new Date());
  if (!state.completions[key]) state.completions[key] = {};
  state.completions[key][id] = { status: 'skipped', at: new Date().toISOString() };
  state.snoozes = state.snoozes.filter(item => !(item.reminderId === id && item.dateKey === key));
  await afterStateChange('Pulou hoje. O meme anotou, mas não guardou mágoa.');
}

async function undoCompletion(id) {
  const key = Logic.dateKey(new Date());
  if (state.completions[key]) delete state.completions[key][id];
  await afterStateChange('Pronto, voltou para pendente.');
}

async function snoozeReminder(id, dayKey) {
  const reminder = id === Logic.HEALTH_REMINDER_ID
    ? { id, title: 'Creatina + água', icon: '💪', time: '08:00' }
    : reminderById(id);
  if (!reminder) return;
  const now = new Date();
  const key = dayKey || Logic.dateKey(now);
  let base = now;
  if (key === Logic.dateKey(now)) {
    const occurrence = Logic.occurrenceOn(reminder, now);
    if (occurrence > now) base = occurrence;
  } else {
    const parts = key.split('-').map(Number);
    const date = new Date(parts[0], parts[1] - 1, parts[2]);
    const occurrence = Logic.occurrenceOn(reminder, date);
    if (occurrence > now) base = occurrence;
  }
  const at = new Date(base.getTime() + 10 * 60 * 1000);
  state.snoozes = state.snoozes.filter(item => !(item.reminderId === id && item.dateKey === key));
  state.snoozes.push({
    id: 'soneca-' + id + '-' + at.getTime(),
    reminderId: id,
    dateKey: key,
    at: at.toISOString()
  });
  await vibrate('LIGHT');
  await afterStateChange('Adiado por 10 minutos. O meme volta já já.');
}


async function addWater(amount) {
  state = Logic.addWater(state, amount, new Date());
  await vibrate('LIGHT');
  const day = Logic.healthDay(state, Logic.dateKey(new Date()));
  await afterStateChange(day.waterMl >= Logic.WATER_GOAL_ML
    ? 'Meta de 3 litros batida hoje! 🎉'
    : 'Água registrada: ' + formatMl(day.waterMl) + ' de ' + formatMl(Logic.WATER_GOAL_ML) + '.');
}

async function undoWater() {
  state = Logic.undoWater(state, new Date());
  await afterStateChange('Último registro de água desfeito.');
}

async function setWaterFromInput() {
  const input = $('water-adjust-input');
  const value = Number(input.value);
  if (!Number.isFinite(value) || value < 0 || value > 10000) {
    showToast('Digite um total entre 0 e 10.000 ml.');
    return;
  }
  state = Logic.setWater(state, value, new Date());
  input.value = '';
  await afterStateChange('Total de água ajustado para ' + formatMl(value) + '.');
}

async function setCreatine(status) {
  state = Logic.setCreatine(state, status, new Date());
  await vibrate(status === 'done' ? 'MEDIUM' : 'LIGHT');
  await afterStateChange(status === 'done' ? 'Creatina confirmada hoje ✅' : 'Anotado: creatina não tomada hoje.');
}

function openEditor(reminder) {
  const isEdit = Boolean(reminder);
  $('editor-title').textContent = isEdit ? 'Editar lembrete' : 'Novo lembrete';
  $('field-id').value = isEdit ? reminder.id : '';
  $('field-title').value = isEdit ? reminder.title : '';
  $('field-note').value = isEdit ? reminder.note : '';
  $('field-time').value = isEdit ? reminder.time : '08:00';
  $('field-icon').value = isEdit ? reminder.icon : '💪';
  $('field-nag').checked = isEdit ? reminder.nag : true;
  $('field-enabled').checked = isEdit ? reminder.enabled : true;
  $('editor-error').textContent = '';
  $('btn-delete-reminder').classList.toggle('hidden', !isEdit);
  editorDays = new Set(isEdit ? reminder.days : [0, 1, 2, 3, 4, 5, 6]);
  renderDayPicker();
  $('editor-backdrop').classList.remove('hidden');
  setTimeout(() => $('field-title').focus(), 60);
}

function closeEditor() {
  $('editor-backdrop').classList.add('hidden');
}

function renderDayPicker() {
  $('day-picker').innerHTML = Logic.DAY_NAMES.map((name, day) =>
    '<button type="button" data-day="' + day + '" class="' + (editorDays.has(day) ? 'active' : '') + '" aria-pressed="' + editorDays.has(day) + '">' + name + '</button>'
  ).join('');
}

async function saveEditor(event) {
  event.preventDefault();
  const id = $('field-id').value;
  const title = $('field-title').value.trim();
  const time = $('field-time').value;
  if (!title) { $('editor-error').textContent = 'Escreve o que precisa lembrar.'; return; }
  if (!Logic.parseTime(time)) { $('editor-error').textContent = 'Escolhe um horário válido.'; return; }
  if (!editorDays.size) { $('editor-error').textContent = 'Escolhe pelo menos um dia da semana.'; return; }

  const existing = id ? reminderById(id) : null;
  const reminder = Logic.normalizeReminder({
    id: id || 'lembrete-' + Date.now(),
    title,
    note: $('field-note').value,
    time,
    days: [...editorDays],
    enabled: $('field-enabled').checked,
    icon: $('field-icon').value,
    nag: $('field-nag').checked,
    createdAt: existing ? existing.createdAt : new Date().toISOString()
  });
  if (existing) state.reminders = state.reminders.map(item => item.id === id ? reminder : item);
  else state.reminders.push(reminder);
  closeEditor();
  await afterStateChange(existing ? 'Lembrete atualizado.' : 'Lembrete criado. O meme já assumiu o posto.');
  if (permissionState !== 'granted' && LocalNotifications()) {
    showToast('Lembrete salvo. Ativa as notificações pra receber o aviso.');
  }
}

async function deleteReminder() {
  const id = $('field-id').value;
  const reminder = reminderById(id);
  if (!reminder) return;
  if (!confirm('Excluir o lembrete “' + reminder.title + '”?')) return;
  state.reminders = state.reminders.filter(item => item.id !== id);
  state.snoozes = state.snoozes.filter(item => item.reminderId !== id);
  closeEditor();
  await afterStateChange('Lembrete excluído.');
}

async function addSuggestion(id) {
  const suggestion = Logic.SUGGESTIONS.find(item => item.id === id);
  if (!suggestion || reminderById(id)) return;
  state.reminders.push(Logic.normalizeReminder({ ...suggestion, enabled: true }));
  await afterStateChange('Sugestão adicionada. O Rogério lembrou e o meme vai cobrar.');
}

async function testNotification() {
  const notifications = LocalNotifications();
  if (!notifications) {
    if ('Notification' in window) {
      if (Notification.permission !== 'granted') await requestPermissions();
      if (Notification.permission === 'granted') {
        setTimeout(() => new Notification('😂 Teste do Lembra Meme!', { body: MEMES[memeIndex].caption }), 1000);
        showToast('Teste enviado para daqui a 1 segundo.');
        return;
      }
    }
    showToast('No navegador é só prévia. No APK o teste chega como notificação.');
    return;
  }
  if (permissionState !== 'granted') await requestPermissions();
  if (permissionState !== 'granted') return;
  await setupNotificationChannelAndActions();
  const at = new Date(Date.now() + 5000);
  try {
    await notifications.schedule({
      notifications: [{
        id: Logic.hashCode('teste-' + Date.now()),
        title: '😂 Teste do Lembra Meme!',
        body: MEMES[memeIndex].caption,
        largeBody: MEMES[memeIndex].caption + '\nSe chegou, a cobrança está funcionando.',
        schedule: { at, allowWhileIdle: true },
        channelId: 'lembra-meme',
        actionTypeId: 'LEMBRA_MEME_ACTIONS',
        iconColor: '#ff7a1a',
        autoCancel: true,
        extra: { kind: 'test', reminderId: Logic.HEALTH_REMINDER_ID, dateKey: Logic.dateKey(new Date()) }
      }]
    });
    let confirmed = false;
    try {
      const pending = await notifications.getPending();
      confirmed = Boolean(pending && pending.notifications && pending.notifications.some(item => item.extra && item.extra.kind === 'test'));
    } catch (error) { confirmed = false; }
    showToast(confirmed
      ? 'Teste confirmado na agenda. A notificação chega em 5 segundos.'
      : 'Teste enviado, mas o Android não confirmou na lista de pendentes.');
  } catch (error) {
    showToast('Não consegui agendar o teste neste aparelho.');
  }
}

function b64encode(text) {
  return btoa(unescape(encodeURIComponent(text)));
}

async function exportBackup() {
  const payload = JSON.stringify({ app: 'Lembra Meme!', exportedAt: new Date().toISOString(), state }, null, 2);
  const fileName = 'lembra-meme-backup-' + Logic.dateKey(new Date()) + '.json';
  const filesystem = Filesystem();
  const share = Share();
  if (filesystem && share) {
    try {
      const written = await filesystem.writeFile({ path: fileName, data: b64encode(payload), directory: 'CACHE' });
      await share.share({ title: 'Backup do Lembra Meme!', text: 'Backup dos lembretes do Lembra Meme!', files: [written.uri], dialogTitle: 'Salvar backup' });
      showToast('Backup pronto para salvar ou compartilhar.');
      return;
    } catch (error) {
      showToast('Exportação cancelada ou indisponível.');
      return;
    }
  }
  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Backup baixado.');
}

async function importBackup(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const imported = Logic.normalizeState(parsed.state || parsed);
    if (!imported.reminders.length && !parsed.state && !parsed.health) throw new Error('sem lembretes');
    if (!confirm('Importar o backup e substituir os dados atuais?')) return;
    state = imported;
    memeIndex = Math.abs(state.lastMemeIndex || 0) % MEMES.length;
    setMeme(memeIndex, true);
    await afterStateChange('Backup importado. Lembretes restaurados.');
  } catch (error) {
    showToast('Esse arquivo não parece um backup válido do Lembra Meme!.');
  } finally {
    $('import-file').value = '';
  }
}

function bindEvents() {
  document.querySelectorAll('.bottom-nav button').forEach(button => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.bottom-nav button').forEach(item => item.classList.remove('active'));
      button.classList.add('active');
      document.querySelectorAll('.tab').forEach(tab => tab.classList.remove('active'));
      $(button.dataset.tab).classList.add('active');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  $('btn-add').addEventListener('click', () => openEditor(null));
  $('btn-add-today').addEventListener('click', () => openEditor(null));
  $('btn-close-editor').addEventListener('click', closeEditor);
  $('editor-form').addEventListener('submit', saveEditor);
  $('btn-delete-reminder').addEventListener('click', deleteReminder);
  $('editor-backdrop').addEventListener('click', event => { if (event.target === $('editor-backdrop')) closeEditor(); });
  $('day-picker').addEventListener('click', event => {
    const button = event.target.closest('button[data-day]');
    if (!button) return;
    const day = Number(button.dataset.day);
    if (editorDays.has(day)) editorDays.delete(day); else editorDays.add(day);
    renderDayPicker();
  });

  document.body.addEventListener('click', async event => {
    const button = event.target.closest('button[data-action]');
    if (!button || button.disabled) return;
    const id = button.dataset.id;
    const action = button.dataset.action;
    if (action === 'done') await markDone(id);
    else if (action === 'skip') await skipToday(id);
    else if (action === 'undo') await undoCompletion(id);
    else if (action === 'snooze') await snoozeReminder(id);
    else if (action === 'edit') openEditor(reminderById(id));
    else if (action === 'toggle') {
      const reminder = reminderById(id);
      if (reminder) {
        reminder.enabled = !reminder.enabled;
        await afterStateChange(reminder.enabled ? 'Lembrete ativado.' : 'Lembrete pausado.');
      }
    } else if (action === 'suggestion') await addSuggestion(id);
  });

  $('btn-next-done').addEventListener('click', async () => {
    if (!currentNext) return;
    if (currentNext.health) openHealthPanel('Confirma a creatina e registra a água aí, Ed.');
    else await markDone(currentNext.reminder.id, currentNext.dateKey);
  });
  $('btn-water-250').addEventListener('click', () => addWater(250));
  $('btn-water-500').addEventListener('click', () => addWater(500));
  $('btn-water-undo').addEventListener('click', undoWater);
  $('btn-water-set').addEventListener('click', setWaterFromInput);
  $('water-adjust-input').addEventListener('keydown', event => { if (event.key === 'Enter') setWaterFromInput(); });
  $('btn-creatine-done').addEventListener('click', () => setCreatine('done'));
  $('btn-creatine-not').addEventListener('click', () => setCreatine('not'));
  $('btn-reschedule').addEventListener('click', async () => {
    if (permissionState !== 'granted') await requestPermissions();
    const result = await rebuildNotifications();
    showToast(result.ok
      ? 'Lembretes reagendados: ' + result.pending + ' aviso(s) aguardando no Android.'
      : 'Não consegui confirmar a agenda. Confira a permissão de notificações.');
    render();
  });
  $('btn-next-snooze').addEventListener('click', async () => {
    if (currentNext) await snoozeReminder(currentNext.reminder.id, currentNext.dateKey);
  });
  $('btn-random-meme').addEventListener('click', () => randomMeme(false));
  $('btn-shuffle-memes').addEventListener('click', () => {
    MEMES.sort(() => Math.random() - 0.5);
    renderMemes();
    setMeme(0, true);
    saveState();
  });
  $('meme-grid').addEventListener('click', event => {
    const tile = event.target.closest('[data-meme-index]');
    if (!tile) return;
    setMeme(Number(tile.dataset.memeIndex), false);
    saveState();
    $('meme-backdrop').classList.remove('hidden');
  });
  $('btn-close-meme').addEventListener('click', () => $('meme-backdrop').classList.add('hidden'));
  $('btn-next-meme').addEventListener('click', () => randomMeme(false));
  $('meme-backdrop').addEventListener('click', event => { if (event.target === $('meme-backdrop')) $('meme-backdrop').classList.add('hidden'); });

  $('btn-permission').addEventListener('click', requestPermissions);
  $('btn-request-notifications').addEventListener('click', requestPermissions);
  $('btn-test-notification').addEventListener('click', testNotification);
  $('btn-test-top').addEventListener('click', testNotification);
  $('btn-exact-settings').addEventListener('click', async () => {
    const notifications = LocalNotifications();
    try {
      if (notifications && notifications.changeExactNotificationSetting) {
        const result = await notifications.changeExactNotificationSetting();
        exactState = result && result.exact_alarm ? result.exact_alarm : exactState;
        renderSettings();
        await rebuildNotifications();
      }
    } catch (error) {
      showToast('Não consegui abrir esse ajuste automaticamente.');
    }
  });

  $('meme-level').addEventListener('click', async event => {
    const button = event.target.closest('button[data-level]');
    if (!button) return;
    state.settings.memeLevel = button.dataset.level;
    await afterStateChange('Intensidade dos memes atualizada.');
  });
  $('btn-export').addEventListener('click', exportBackup);
  $('import-file').addEventListener('change', event => importBackup(event.target.files[0]));

  document.addEventListener('visibilitychange', async () => {
    if (!document.hidden) {
      render();
      await checkPermissions();
      if (permissionState === 'granted') await rebuildNotifications();
    }
  });
}

async function init() {
  saveState();
  setMeme(memeIndex, true);
  renderMemes();
  bindEvents();
  render();
  setTimeout(() => $('splash').classList.add('hidden'), 900);
  await setupNotificationChannelAndActions();
  await checkPermissions();
  if (LocalNotifications() && (permissionState === 'prompt' || permissionState === 'prompt-with-rationale')) {
    await requestPermissions();
  }
  if (permissionState === 'granted') await rebuildNotifications();
}

document.addEventListener('DOMContentLoaded', init);
