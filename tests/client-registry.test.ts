// The registries the game's parts plug into (src/client/core/registry.ts): the order each one runs
// things in, and how it hands a key press or a click down the line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Hooks, Interactions, Keys, TICK_PHASES, Ticks, type KeyPress } from '../src/client/core/registry.js';

test('ticks run phase by phase, and in the order they were added within a phase', () => {
  const log: string[] = [];
  const ticks = new Ticks();
  ticks.add('render', () => log.push('render'));
  ticks.add('world', () => log.push('world 1'));
  ticks.add('camera', (f) => log.push(`camera ${f.dt}`));
  const off = ticks.add('world', () => log.push('world 2'));
  ticks.add('world', () => log.push('world 3'));
  ticks.run({ dt: 0.1, t: 1 });
  assert.deepEqual(log, ['camera 0.1', 'world 1', 'world 2', 'world 3', 'render']);
  log.length = 0;
  off();
  ticks.run({ dt: 0.1, t: 1.1 });
  assert.deepEqual(log, ['camera 0.1', 'world 1', 'world 3', 'render']);
  assert.throws(() => ticks.add('nope' as (typeof TICK_PHASES)[number], () => {}));
});

const press = (key: string, repeat = false) => {
  const e = { key, repeat, prevented: false, preventDefault: () => { e.prevented = true; } };
  return e;
};
type Press = ReturnType<typeof press> & KeyPress;

test('keys go to look, then windows, then guards, then the bindings', () => {
  const log: string[] = [];
  let typing = false;
  const keys = new Keys<Press>();
  keys.bind({ key: ['n', 'N'], run: () => void log.push('paper') });
  keys.add('guard', () => (log.push('guard'), typing));
  keys.add('window', (e) => (log.push('window'), e.key === 'Escape' && false));
  keys.add('look', () => (log.push('look'), false));
  assert.equal(keys.handle(press('N')), 'bound');
  assert.deepEqual(log, ['look', 'window', 'guard', 'paper']);
  log.length = 0;
  typing = true;
  assert.equal(keys.handle(press('n')), 'guard');
  assert.deepEqual(log, ['look', 'window', 'guard']);
  typing = false;
  assert.equal(keys.handle(press('z')), null);
});

test('a binding can prevent the default, and skip its repeats', () => {
  let runs = 0;
  const keys = new Keys<Press>();
  keys.bind({ key: 'Enter', preventDefault: true, run: () => { runs++; } });
  keys.bind({ key: 'v', repeat: false, run: () => { runs += 10; } });
  const enter = press('Enter');
  keys.handle(enter);
  assert.equal(enter.prevented, true);
  keys.handle(press('v'));
  assert.equal(keys.handle(press('v', true)), 'bound');
  assert.equal(runs, 11);
});

test('every key released goes to everyone listening', () => {
  const log: string[] = [];
  const keys = new Keys<Press>();
  keys.onUp((e) => log.push(`a ${e.key}`));
  keys.onUp((e) => log.push(`b ${e.key}`));
  keys.release(press('v'));
  assert.deepEqual(log, ['a v', 'b v']);
});

interface Obj { name: string; parent?: Obj }

test('each kind of thing you can click is defined once, and matched in the order defined', () => {
  const ui = new Interactions<Obj, string>();
  const used: string[] = [];
  ui.define<Obj>('cooler', { match: (o) => (o.name === 'cooler' ? o : null), use: (o, e) => used.push(`${o.name} ${e}`) });
  ui.define<string>('any', { match: (o) => o.name, key: (n) => n, use: (n) => used.push(`any ${n}`) });
  assert.throws(() => ui.define('cooler', { match: () => null, use: () => {} }));
  const hit = ui.match({ name: 'cooler' })!;
  assert.equal(hit.kind, 'cooler');
  ui.use(hit, 'click');
  ui.use(ui.match({ name: 'paper' })!, 'click');
  assert.deepEqual(used, ['cooler click', 'any paper']);
  assert.equal(ui.keyOf(hit), 'cooler');
  assert.equal(ui.keyOf(ui.match({ name: 'mug' })), 'mug');
  assert.equal(ui.keyOf(null), null);
});

test('every kind hears when the pointer moves onto something else', () => {
  const ui = new Interactions<Obj>();
  const log: string[] = [];
  ui.define<Obj>('a', { match: (o) => (o.name === 'a' ? o : null), hover: (o) => log.push(`a ${o?.name ?? '-'}`), use: () => {} });
  ui.define<Obj>('b', { match: (o) => (o.name === 'b' ? o : null), hover: (o) => log.push(`b ${o?.name ?? '-'}`), use: () => {} });
  ui.hover(ui.match({ name: 'a' }));
  ui.hover(null);
  assert.deepEqual(log, ['a a', 'b -', 'a -', 'b -']);
});

test('targets come back in the order their roots were added', () => {
  const ui = new Interactions<string>();
  ui.targets(() => ['cooler']);
  const off = ui.targets(() => ['agents']);
  ui.targets(() => ['bonsai']);
  assert.deepEqual(ui.allTargets(), ['cooler', 'agents', 'bonsai']);
  off();
  assert.deepEqual(ui.allTargets(), ['cooler', 'bonsai']);
});

test('hooks run in the order they were added, and only for their name', () => {
  const hooks = new Hooks<{ skin: string | undefined; start: undefined }>();
  const log: string[] = [];
  hooks.on('skin', (s) => log.push(`1 ${s}`));
  const off = hooks.on('skin', (s) => log.push(`2 ${s}`));
  hooks.on('start', () => log.push('start'));
  hooks.emit('skin', 'sf');
  off();
  hooks.emit('skin');
  hooks.emit('start');
  assert.deepEqual(log, ['1 sf', '2 sf', '1 undefined', 'start']);
});
