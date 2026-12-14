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
