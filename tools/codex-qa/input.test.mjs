import test from 'node:test';
import assert from 'node:assert/strict';
import { Input } from '../../src/input.js';

test('中断で移動・乗降予約・長押しを解除し、復帰後は新しい入力だけ受け付ける', t => {
  const events = new EventTarget();
  globalThis.addEventListener = events.addEventListener.bind(events);
  t.after(() => { delete globalThis.addEventListener; });
  const input = new Input();
  const keys = input.keys;
  const press = () => events.dispatchEvent(Object.assign(new Event('keydown'), { key: 'w' }));
  press();
  input.press('interact');
  input.hold('interact', true);
  input.hold('jump', true);
  input.reset();
  const frame = input.frame();
  assert.deepEqual([frame.f, frame.interactDown, frame.interactHeld, frame.hb], [false, false, false, false]);
  press();
  assert.equal(keys.w, true);
  assert.equal(input.frame().f, true);
});

test('長押し中は単発入力のバッファを作り直さず、同時押しを1回だけ消費する', t => {
  globalThis.addEventListener = () => {};
  t.after(() => { delete globalThis.addEventListener; });
  const input = new Input();
  input.hold('jump', true);
  input.press('interact');
  input.press('view');
  const first = input.frame();
  assert.ok(first.interactDown && first.view);
  const idle = input.edge;
  for (let i = 0; i < 60; i++) {
    const frame = input.frame();
    assert.ok(frame.jump && frame.hb && !frame.interactDown && !frame.view);
    assert.equal(input.edge, idle);
  }
  input.press('view');
  assert.equal(input.frame().view, true);
  assert.equal(input.frame().view, false);
});

test('中断前からのキーリピートでアクセルや乗降が復活しない', t => {
  const events = new EventTarget();
  globalThis.addEventListener = events.addEventListener.bind(events);
  t.after(() => { delete globalThis.addEventListener; });
  const input = new Input();
  function send(type, key, repeat = false) {
    events.dispatchEvent(Object.assign(new Event(type), { key, repeat }));
  }
  for (const key of ['w','e']) send('keydown', key);
  input.reset();
  for (const key of ['w','e']) send('keydown', key, true);
  const frame = input.frame();
  assert.deepEqual([frame.f, frame.interactDown, frame.interactHeld], [false,false,false]);
  for (const key of ['w','e']) {
    send('keyup', key);
    send('keydown', key);
  }
  const fresh = input.frame();
  assert.ok(fresh.f && fresh.interactDown && fresh.interactHeld);
});
