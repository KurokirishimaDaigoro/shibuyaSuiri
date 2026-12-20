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

for (const height of [2, .04]) {
  test(`反射と本描画でシーン更新は1回、高さ${height}m`, async t => {
    const {Scene, Object3D} = await import('three');
    const {camera, renderer, mirror} = fixture();
    camera.position.y = height;
    camera.updateMatrixWorld();
    const scene = new Scene(), child = new Object3D();
    scene.add(child);
    const update = t.mock.method(scene, 'updateMatrixWorld');
    const positions = [];
    renderer.render = () => {
      if (scene.matrixWorldAutoUpdate) scene.updateMatrixWorld();
      positions.push(child.matrixWorld.elements[12]);
    };
    const composer = {render(dt) { assert.equal(dt,.016); renderer.render(); }};
    for (const x of [3,5]) {
      child.position.x = x;
      mirror.renderFrame(renderer, scene, camera, composer, .016);
      assert.equal(scene.matrixWorldAutoUpdate,true);
    }
    assert.deepEqual(positions, height > .05 ? [3,3,5,5] : [3,5]);
    assert.equal(update.mock.callCount(),2);
    composer.render = () => { throw new Error('main failed'); };
    assert.throws(() => mirror.renderFrame(renderer,scene,camera,composer,.016), /main failed/);
    assert.equal(scene.matrixWorldAutoUpdate,true);
  });
}

test('急旋回直後の反射は同じフレームのカメラの向きと位置を使う', () => {
  const {camera, renderer, mirror} = fixture();
  camera.lookAt(10,2,5);
  camera.position.x += .25;
  mirror.render(renderer, {}, camera);
  const dir = mirror.cam.getWorldDirection(camera.position.clone());
  assert.ok(dir.x > .99999, '旋回直後から東向き');
  assert.equal(mirror.cam.position.x, .25);
});
