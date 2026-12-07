const assert = require('node:assert/strict');
const Logic = require('../www/logic.js');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('ok - ' + name);
}

const sundayMorning = new Date(2026, 11, 6, 7, 0, 0); // domingo

test('estado padrão tem creatina, água e backup do Daniel Sorvetes', () => {
  const state = Logic.defaultState();
  assert.equal(state.reminders.length, 3);
  assert.ok(state.reminders.some(r => r.id === 'creatina' && r.time === '08:00'));
  assert.ok(state.reminders.some(r => r.id === 'beber-agua'));
  const backup = state.reminders.find(r => r.id === 'backup-daniel-sorvetes');
  assert.deepEqual(backup.days, [0]);
  assert.equal(backup.time, '20:00');
});

test('plano agenda lembrete principal e cobrança extra', () => {
  const plan = Logic.buildNotificationPlan(Logic.defaultState(), sundayMorning, 2);
  const creatine = plan.filter(n => n.extra.reminderId === 'creatina');
  assert.ok(creatine.some(n => n.extra.kind === 'main'));
  assert.ok(creatine.some(n => n.extra.kind === 'followup'));
  assert.ok(plan.every(n => n.schedule.at > sundayMorning));
  assert.equal(new Set(plan.map(n => n.id)).size, plan.length);
});

test('feito hoje remove principal e cobrança de hoje, mas mantém amanhã', () => {
  const state = Logic.defaultState();
  state.completions['2026-12-06'] = { creatina: { status: 'done', at: sundayMorning.toISOString() } };
  const plan = Logic.buildNotificationPlan(state, sundayMorning, 2);
  assert.equal(plan.some(n => n.extra.reminderId === 'creatina' && n.extra.dateKey === '2026-12-06'), false);
  assert.equal(plan.some(n => n.extra.reminderId === 'creatina' && n.extra.dateKey === '2026-12-07'), true);
});

test('soneca futura entra no plano', () => {
  const state = Logic.defaultState();
  const at = new Date(sundayMorning.getTime() + 10 * 60 * 1000);
  state.snoozes.push({ id: 's1', reminderId: 'creatina', dateKey: '2026-12-06', at: at.toISOString() });
  const plan = Logic.buildNotificationPlan(state, sundayMorning, 1);
  assert.ok(plan.some(n => n.extra.kind === 'snooze' && n.schedule.at.getTime() === at.getTime()));
});

test('próximo lembrete ignora concluído', () => {
  const state = Logic.defaultState();
  state.completions['2026-12-06'] = { creatina: { status: 'done', at: sundayMorning.toISOString() } };
  const next = Logic.nextReminder(state, sundayMorning);
  assert.equal(next.reminder.id, 'beber-agua');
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
  const state = Logic.defaultState();
  state.reminders = state.reminders.filter(r => r.id === 'creatina');
  state.completions = {
    '2026-12-04': { creatina: { status: 'done', at: '' } },
    '2026-12-05': { creatina: { status: 'done', at: '' } }
  };
  assert.equal(Logic.streak(state, sundayMorning), 2);
});

test('frases mudam por categoria e cobrança extra', () => {
  const state = Logic.defaultState();
  const creatine = state.reminders[0];
  assert.match(Logic.phraseFor(creatine, '2026-12-06', 'main', 'normal'), /creatina|pote|músculo|Missão/i);
  assert.ok(Logic.PHRASES.followup.includes(Logic.phraseFor(creatine, '2026-12-06', 'followup', 'normal')));
  assert.equal(Logic.phraseFor(creatine, '2026-12-06', 'main', 'leve'), 'Hora do seu lembrete.');
});

test('sugestões incluem fiados e resumo da manhã pendente', () => {
  assert.ok(Logic.SUGGESTIONS.some(s => s.id === 'conferir-fiados'));
  assert.ok(Logic.SUGGESTIONS.some(s => s.id === 'resumo-da-manha'));
});

console.log('\n' + passed + ' testes de lógica passaram.');
