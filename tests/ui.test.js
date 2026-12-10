const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'www/index.html'), 'utf8');
const logicCode = fs.readFileSync(path.join(root, 'www/logic.js'), 'utf8');
const appCode = fs.readFileSync(path.join(root, 'www/app.js'), 'utf8');

class ClassList {
  constructor() { this.values = new Set(); }
  add(...names) { names.forEach(name => this.values.add(name)); }
  remove(...names) { names.forEach(name => this.values.delete(name)); }
  toggle(name, force) {
    if (force === undefined) this.values.has(name) ? this.values.delete(name) : this.values.add(name);
    else if (force) this.values.add(name); else this.values.delete(name);
  }
  contains(name) { return this.values.has(name); }
}

class Element {
  constructor(id = '') {
    this.id = id;
    this.classList = new ClassList();
    this.style = {};
    this.dataset = {};
    this.listeners = {};
    this.textContent = '';
    this.innerHTML = '';
    this.value = '';
    this.checked = false;
    this.disabled = false;
    this.files = [];
    this.src = '';
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  async dispatch(type, event = {}) {
    for (const fn of this.listeners[type] || []) await fn({ target: this, preventDefault() {}, ...event });
  }
  async click() { await this.dispatch('click'); }
  closest() { return null; }
  scrollIntoView() { this.scrolled = true; }
  focus() { this.focused = true; }
  remove() {}
}

function makeRuntime(storage, notificationState) {
  const elements = new Map();
  const ids = [...html.matchAll(/id="([^"]+)"/g)].map(match => match[1]);
  for (const id of ids) elements.set(id, new Element(id));
  const navButtons = ['tab-hoje', 'tab-lembretes', 'tab-memes', 'tab-ajustes'].map(tab => {
    const el = new Element(); el.dataset.tab = tab; return el;
  });
  const tabs = ['tab-hoje', 'tab-lembretes', 'tab-memes', 'tab-ajustes'].map(id => elements.get(id));
  const levelButtons = ['leve', 'normal', 'zoeira'].map(level => {
    const el = new Element(); el.dataset.level = level; return el;
  });
  const documentListeners = {};
  const document = {
    hidden: false,
    body: new Element('body'),
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, new Element(id));
      return elements.get(id);
    },
    querySelectorAll(selector) {
      if (selector === '.bottom-nav button') return navButtons;
      if (selector === '.tab') return tabs;
      if (selector === '#meme-level button') return levelButtons;
      return [];
    },
    createElement() { return new Element(); },
    addEventListener(type, fn) { (documentListeners[type] ||= []).push(fn); }
  };
  const notifications = {
    async createChannel(channel) { notificationState.channel = channel; },
    async registerActionTypes(types) { notificationState.actionTypes = types; },
    async addListener(name, fn) { notificationState.listenerName = name; notificationState.listener = fn; },
    async checkPermissions() { return { display: notificationState.permission }; },
    async requestPermissions() { notificationState.permission = 'granted'; notificationState.requested = true; return { display: 'granted' }; },
    async checkExactNotificationSetting() { return { exact_alarm: 'granted' }; },
    async getPending() { return { notifications: [...notificationState.pending.values()] }; },
    async cancel({ notifications: toCancel }) { toCancel.forEach(item => notificationState.pending.delete(item.id)); },
    async schedule({ notifications: toSchedule }) {
      toSchedule.forEach(item => notificationState.pending.set(item.id, item));
      notificationState.scheduled.push(...toSchedule);
      return { notifications: toSchedule };
    }
  };
  const context = {
    console,
    document,
    localStorage: {
      getItem: key => storage.has(key) ? storage.get(key) : null,
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: key => storage.delete(key)
    },
    navigator: { vibrate() {} },
    confirm: () => true,
    setTimeout,
    clearTimeout,
    Blob,
    URL,
    Capacitor: { Plugins: { LocalNotifications: notifications } }
  };
  context.window = context;
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(logicCode, context);
  vm.runInContext(appCode, context);
  return { context, elements, documentListeners, navButtons, tabs };
}

async function flush() {
  for (let i = 0; i < 8; i++) await new Promise(resolve => setTimeout(resolve, 0));
}

(async () => {
  const storage = new Map();
  const notificationState = { permission: 'prompt', pending: new Map(), scheduled: [] };
  let runtime = makeRuntime(storage, notificationState);
  await runtime.documentListeners.DOMContentLoaded[0]();
  await flush();

  assert.equal(notificationState.requested, true, 'pede permissão na primeira abertura');
  assert.equal(notificationState.channel.id, 'lembra-meme');
  assert.ok(notificationState.pending.size >= 4, 'agenda avisos no Android mockado');
  assert.match(runtime.elements.get('schedule-status').textContent, /aguardando no Android/);
  assert.match(runtime.elements.get('health-schedule').innerHTML, /Manhã/);
  console.log('ok - abertura pede permissão, cria canal e confirma agenda pendente');

  await runtime.elements.get('btn-water-250').click();
  await runtime.elements.get('btn-water-500').click();
  assert.match(runtime.elements.get('water-total').textContent, /750 ml/);
  await runtime.elements.get('btn-water-undo').click();
  assert.match(runtime.elements.get('water-total').textContent, /250 ml/);
  runtime.elements.get('water-adjust-input').value = '3000';
  await runtime.elements.get('btn-water-set').click();
  assert.match(runtime.elements.get('water-remaining').textContent, /meta batida/);
  await runtime.elements.get('btn-creatine-done').click();
  assert.match(runtime.elements.get('creatine-status').textContent, /Confirmada/);
  console.log('ok - água soma/desfaz/ajusta até a meta e creatina confirma');

  const saved = JSON.parse(storage.get('lembra-meme-v1'));
  const today = Object.keys(saved.health.days)[0];
  assert.equal(saved.health.days[today].waterMl, 3000);
  assert.equal(saved.health.days[today].creatine, 'done');
  assert.equal(Object.keys(saved.health.schedule[today]).length, 4);

  runtime = makeRuntime(storage, notificationState);
  await runtime.documentListeners.DOMContentLoaded[0]();
  await flush();
  assert.match(runtime.elements.get('water-total').textContent, /3\.000 ml/);
  assert.match(runtime.elements.get('creatine-status').textContent, /Confirmada/);
  console.log('ok - persistência após reabrir mantém água, creatina e horários');

  await notificationState.listener({
    actionId: 'tap',
    notification: { extra: { reminderId: 'saude-creatina-agua', dateKey: today, kind: 'health' } }
  });
  assert.equal(runtime.elements.get('health-card').scrolled, true);
  console.log('ok - abrir pelo lembrete leva ao painel de confirmação');

  await runtime.elements.get('btn-test-notification').click();
  await flush();
  assert.ok([...notificationState.pending.values()].some(item => item.extra && item.extra.kind === 'test'));
  assert.match(runtime.elements.get('toast').textContent, /Teste confirmado/);
  console.log('ok - botão de teste agenda e confirma notificação pendente');

  console.log('\n5 testes de interface/notificações passaram.');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
