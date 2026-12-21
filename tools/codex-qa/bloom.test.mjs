import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector2 } from 'three';
import { SceneBloom } from '../../src/bloom.js';

function pixels(pass) {
  return [pass.renderTargetBright, ...pass.renderTargetsHorizontal, ...pass.renderTargetsVertical]
    .reduce((sum, target) => {
      assert.equal(target.depthBuffer, false);
      assert.ok(target.width >= 1 && target.height >= 1);
      return sum + target.width * target.height;
    }, 0);
}

test('発光処理は回転と解像度変更でも同じ縮小率を保つ', () => {
  const size = new Vector2(844, 390);
  const mobile = new SceneBloom(size, true);
  const desktop = new SceneBloom(size, false);
  for (const [w, h] of [[844, 390], [390, 844], [506, 234], [844, 390]]) {
    mobile.setSize(w, h);
    desktop.setSize(w, h);
    assert.equal(desktop.renderTargetBright.width, Math.round(w / 2));
    assert.equal(mobile.renderTargetBright.width, Math.round(w * .375));
    assert.equal(mobile.renderTargetBright.height, Math.round(h * .375));
    assert.ok(pixels(mobile) < .58 * pixels(desktop));
  }
  mobile.setSize(1, 1);
  pixels(mobile);
  mobile.dispose();
  desktop.dispose();
});

test('発光処理の終了時に明部抽出マテリアルも解放する', () => {
  const pass = new SceneBloom(new Vector2(844, 390), true);
  let released = 0;
  pass.materialHighPassFilter.addEventListener('dispose', () => released++);
  pass.dispose();
  assert.equal(released, 1);
});

test('明部抽出の出力を最初の縦ぼかしで再利用し、読み書きを分離する', () => {
  for (const touch of [true, false]) {
    const pass = new SceneBloom(new Vector2(844, 390), touch);
    const original = pass.renderTargetBright;
    const targets = new Set();
    let output;
    const renderer = {
      getClearColor() {}, getClearAlpha() {}, setClearColor() {}, clear() {},
      setRenderTarget(target) { output = target; targets.add(target); },
      render(mesh) {
        for (const uniform of Object.values(mesh.material.uniforms)) {
          assert.notEqual(uniform.value, output.texture);
        }
      },
    };
    const input = { texture: {} };
    for (const [w,h] of [[844,390], [390,844], [1920,1080]]) {
      pass.setSize(w,h);
      targets.clear();
      pass.render(renderer, null, input, 0, false);
      targets.delete(input);
      assert.equal(targets.size, 10);
      assert.ok(!targets.has(original));
      assert.equal(pass.renderTargetBright, original);
    }
    pass.dispose();
  }
});

test('発光の縦ぼかしは全段で隣接サンプルを共有し、縮小側の横ぼかしを維持する', () => {
  const pass = new SceneBloom(new Vector2(844, 390), true);
  pass.separableBlurMaterials.forEach((material, mip) => {
    const shader = material.fragmentShader;
    const paired = shader.split('return;')[0];
    const count = paired.match(/texture2D\(/g)?.length;
    assert.equal(count, material.uniforms.gaussianCoefficients.value.length);
    if (mip) assert.match(shader, /direction\.y == 1\.0[\s\S]*return;[\s\S]*gaussianCoefficients\[i\]/);
  });
  pass.dispose();
});
