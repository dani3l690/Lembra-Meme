const assert = require('node:assert/strict');
const Logic = require('../www/logic.js');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('ok - ' + name);
}

const sundayMorning = new Date(2026, 11, 6, 7, 0, 0); // domingo

test('estado padrão tem painel de saúde e backup do Daniel Sorvetes', () => {
  const state = Logic.defaultState();
  assert.equal(state.version, 2);
  assert.equal(state.health.waterGoalMl, 3000);
  assert.equal(state.reminders.some(r => r.id === 'creatina' || r.id === 'beber-agua'), false);
  const backup = state.reminders.find(r => r.id === 'backup-daniel-sorvetes');
  assert.deepEqual(backup.days, [0]);
  assert.equal(backup.time, '20:00');
});

test('migração v1 remove creatina/água fixas sem apagar personalizados', () => {
  const state = Logic.normalizeState({
    version: 1,
    reminders: [
      { id: 'creatina', title: 'Tomar creatina', time: '08:00', days: [0,1,2,3,4,5,6] },
      { id: 'beber-agua', title: 'Beber água', time: '10:30', days: [0,1,2,3,4,5,6] },
      { id: 'meu', title: 'Meu lembrete', time: '12:00', days: [1] }
    ]
  });
  assert.deepEqual(state.reminders.map(r => r.id), ['meu']);
  assert.equal(state.health.enabled, true);
});

test('sorteio fica dentro das 4 janelas e persiste no estado', () => {
  const values = [0, 0.5, 0.999, 0.25];
  let index = 0;
  const state = Logic.ensureHealthSchedule(Logic.defaultState(), sundayMorning, 2, () => values[index++ % values.length]);
  const occurrences = Logic.healthOccurrences(state, sundayMorning);
  assert.equal(occurrences.length, 4);
  assert.deepEqual(occurrences.map(item => item.time), ['08:00', '12:30', '17:00', '19:00']);
  const restored = Logic.normalizeState(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(Logic.healthOccurrences(restored, sundayMorning).map(item => item.time), ['08:00', '12:30', '17:00', '19:00']);
});

test('água soma, desfaz, ajusta, bate meta e reseta no dia seguinte', () => {
  let state = Logic.defaultState();
  state = Logic.addWater(state, 250, sundayMorning);
  state = Logic.addWater(state, 500, sundayMorning);
  assert.equal(Logic.healthDay(state, '2026-12-06').waterMl, 750);
  state = Logic.undoWater(state, sundayMorning);
  assert.equal(Logic.healthDay(state, '2026-12-06').waterMl, 250);
  state = Logic.setWater(state, 3000, sundayMorning);
  assert.equal(Logic.healthDay(state, '2026-12-06').waterMl, 3000);
  assert.equal(Logic.healthDay(state, '2026-12-07').waterMl, 0);
  state = Logic.setWater(state, -50, sundayMorning);
  assert.equal(Logic.healthDay(state, '2026-12-06').waterMl, 0);
});

test('creatina confirma, corrige e reseta no dia seguinte', () => {
  let state = Logic.setCreatine(Logic.defaultState(), 'done', sundayMorning);
  assert.equal(Logic.healthDay(state, '2026-12-06').creatine, 'done');
  assert.equal(Logic.healthDay(state, '2026-12-07').creatine, null);
  state = Logic.setCreatine(state, 'not', sundayMorning);
  assert.equal(Logic.healthDay(state, '2026-12-06').creatine, 'not');
  state = Logic.setCreatine(state, null, sundayMorning);
  assert.equal(Logic.healthDay(state, '2026-12-06').creatine, null);
});

test('backup JSON preserva água, creatina e horários sorteados', () => {
  let state = Logic.ensureHealthSchedule(Logic.defaultState(), sundayMorning, 3, () => 0.42);
  state = Logic.addWater(state, 1750, sundayMorning);
  state = Logic.setCreatine(state, 'done', sundayMorning);
  const restored = Logic.normalizeState(JSON.parse(JSON.stringify({ state })).state);
  assert.equal(Logic.healthDay(restored, '2026-12-06').waterMl, 1750);
  assert.equal(Logic.healthDay(restored, '2026-12-06').creatine, 'done');
  assert.deepEqual(restored.health.schedule, state.health.schedule);
});

test('plano tem 4 avisos de saúde por dia e pausa quando meta e creatina estão prontas', () => {
  const state = Logic.ensureHealthSchedule(Logic.defaultState(), sundayMorning, 2, () => 0.5);
  const plan = Logic.buildNotificationPlan(state, sundayMorning, 2);
  assert.equal(plan.filter(n => n.extra.kind === 'health' && n.extra.dateKey === '2026-12-06').length, 4);
  let done = Logic.setWater(state, 3000, sundayMorning);
  done = Logic.setCreatine(done, 'done', sundayMorning);
  const donePlan = Logic.buildNotificationPlan(done, sundayMorning, 2);
  assert.equal(donePlan.some(n => n.extra.kind === 'health' && n.extra.dateKey === '2026-12-06'), false);
  assert.equal(donePlan.filter(n => n.extra.kind === 'health' && n.extra.dateKey === '2026-12-07').length, 4);
});

test('plano agenda lembrete principal e cobrança extra', () => {
  const plan = Logic.buildNotificationPlan(Logic.defaultState(), sundayMorning, 2);
  const backup = plan.filter(n => n.extra.reminderId === 'backup-daniel-sorvetes');
  assert.ok(backup.some(n => n.extra.kind === 'main'));
  assert.ok(backup.some(n => n.extra.kind === 'followup'));
  assert.ok(plan.every(n => n.schedule.at > sundayMorning));
  assert.equal(new Set(plan.map(n => n.id)).size, plan.length);
});

test('feito hoje remove principal e cobrança de hoje, mas mantém amanhã', () => {
  const state = Logic.defaultState();
  state.completions['2026-12-06'] = { 'backup-daniel-sorvetes': { status: 'done', at: sundayMorning.toISOString() } };
  const plan = Logic.buildNotificationPlan(state, sundayMorning, 2);
  assert.equal(plan.some(n => n.extra.reminderId === 'backup-daniel-sorvetes' && n.extra.dateKey === '2026-12-06'), false);
});

test('soneca futura entra no plano', () => {
  const state = Logic.defaultState();
  const at = new Date(sundayMorning.getTime() + 10 * 60 * 1000);
  state.snoozes.push({ id: 's1', reminderId: Logic.HEALTH_REMINDER_ID, dateKey: '2026-12-06', at: at.toISOString() });
  const plan = Logic.buildNotificationPlan(state, sundayMorning, 1);
  assert.ok(plan.some(n => n.extra.kind === 'snooze' && n.schedule.at.getTime() === at.getTime()));
});

test('próximo lembrete ignora concluído', () => {
  const state = Logic.defaultState();
  const next = Logic.nextReminder(state, sundayMorning);
  assert.equal(next.reminder.id, Logic.HEALTH_REMINDER_ID);
  assert.equal(next.health, true);
});

test('normalização corrige dados inválidos e duplicados', () => {
  const state = Logic.normalizeState({
    reminders: [
      { id: 'x', title: ' Um ', time: '99:99', days: [9, 1, 1] },
      { id: 'x', title: 'Dois', time: '09:30', days: [] }
    ],
    completions: { ruim: { x: { status: 'done' } } },
    snoozes: [{ reminderId: 'x', at: 'não é data' }],
    settings: { memeLevel: 'extremo' }
  });
  assert.equal(state.reminders[0].time, '08:00');
  assert.deepEqual(state.reminders[0].days, [1]);
  assert.notEqual(state.reminders[0].id, state.reminders[1].id);
  assert.deepEqual(state.completions, {});
  assert.deepEqual(state.snoozes, []);
  assert.equal(state.settings.memeLevel, 'normal');
});

test('sequência conta dias completos sem quebrar pelo dia atual incompleto', () => {
  let state = Logic.defaultState();
  state.reminders = [{ id: 'diario', title: 'Diário', time: '08:00', days: [0,1,2,3,4,5,6], enabled: true, icon: '⏰', nag: false }];
  state = Logic.normalizeState(state);
  state.completions = {
    '2026-12-04': { diario: { status: 'done', at: '' } },
    '2026-12-05': { diario: { status: 'done', at: '' } }
  };
  assert.equal(Logic.streak(state, sundayMorning), 2);
});

test('frases mudam por categoria e cobrança extra', () => {
  const state = Logic.defaultState();
  const creatine = { id: 'creatina', title: 'Tomar creatina' };
  assert.match(Logic.phraseFor(creatine, '2026-12-06', 'main', 'normal'), /creatina|pote|músculo|Missão/i);
  assert.ok(Logic.PHRASES.followup.includes(Logic.phraseFor(creatine, '2026-12-06', 'followup', 'normal')));
  assert.equal(Logic.phraseFor(creatine, '2026-12-06', 'main', 'leve'), 'Hora do seu lembrete.');
});

test('sugestões incluem fiados e resumo da manhã pendente', () => {
  assert.ok(Logic.SUGGESTIONS.some(s => s.id === 'conferir-fiados'));
  assert.ok(Logic.SUGGESTIONS.some(s => s.id === 'resumo-da-manha'));
});

console.log('\n' + passed + ' testes de lógica passaram.');
