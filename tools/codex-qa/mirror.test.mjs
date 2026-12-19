import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { Mirror } from '../../src/env.js';

function fixture(autoClear = true) {
  const camera = new PerspectiveCamera(65, 844/390, .1, 2200);
  camera.position.set(0, 2, 5);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const renderer = {
    autoClear, autoClearColor:true, autoClearDepth:true,
    target: {}, clears:0,
    getRenderTarget() { return this.target; },
    setRenderTarget(value) { this.target = value; },
    clear() { this.clears++; },
    render() { if (this.autoClear) this.clear(); },
  };
  return {camera, renderer, mirror:new Mirror(380,175)};
}

test('反射描画に失敗しても元の描画先へ戻す', () => {
  const {camera, renderer, mirror} = fixture();
  const original = renderer.target;
  renderer.render = () => { throw new Error('render failed'); };
  assert.throws(() => mirror.render(renderer, {}, camera), /render failed/);
  assert.equal(renderer.target, original);
});
