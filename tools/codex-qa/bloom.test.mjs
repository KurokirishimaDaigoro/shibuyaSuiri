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
