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

for (const autoClear of [true, false]) {
  test(`縦横の切替後も反射のクリアは1フレーム1回（autoClear=${autoClear}）`, () => {
    const {camera, renderer, mirror} = fixture(autoClear);
    const texture = mirror.rt.texture;
    for (const [w,h] of [[380,175], [175,380], [1,1], [380,175]]) {
      mirror.setSize(w,h);
      camera.aspect = w/h;
      camera.updateProjectionMatrix();
      renderer.clears = 0;
      mirror.render(renderer, {}, camera);
      assert.equal(renderer.clears, 1);
      assert.equal(mirror.rt.texture, texture);
      assert.deepEqual([texture.image.width,texture.image.height], [w,h]);
      assert.ok(mirror.texMat.elements.every(Number.isFinite));
    }
  });
}
