import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { Game } from '../../src/game.js';
import { makePillar } from '../../src/districtEffects.js';

test('repair pillars share resources and retain their height and colors', () => {
  const tool = makePillar('tool'), other = makePillar('tool'), bag = makePillar('case');
  assert.notEqual(tool, other);
  assert.equal(tool.geometry, bag.geometry);
  assert.equal(tool.material, other.material);
  assert.deepEqual(tool.material.uniforms.c.value.toArray(), [1.7,.7,.1]);
  assert.deepEqual(bag.material.uniforms.c.value.toArray(), [.56,1.04,.11]);
  tool.geometry.computeBoundingBox();
  assert.equal(tool.geometry.boundingBox.min.y, 0);
  assert.equal(tool.geometry.boundingBox.max.y, 9);
});

test('labels skip distant projections and reappear when back in view', () => {
  const t = {el:{style:{}}};
  const camera = new PerspectiveCamera(60, 1, .1, 200);
  const place = (v,z) => Game.prototype.place.call({v},t,0,0,z,camera,35,'tool');
  place(null,-36);
  assert.equal(t.el.style.opacity,'0');
  globalThis.innerWidth = globalThis.innerHeight = 320;
  try {
    place(new Vector3(),-30);
    assert.equal(t.el.style.opacity,.5);
    place(new Vector3(),-.01);
    assert.equal(t.el.style.opacity,'0');
    place(new Vector3(),-10);
    assert.equal(t.el.style.opacity,1);
  } finally {
    delete globalThis.innerWidth;
    delete globalThis.innerHeight;
  }
});
