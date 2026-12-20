import test from 'node:test';
import assert from 'node:assert/strict';
import { DataUtils } from 'three';
import { bakeLightMap } from '../../src/env.js';

test('ライトマップの重なり・境界・端数行が全画素の直接計算と一致する', () => {
  const lights = [
    {x:0, z:0, y:6, i:2, rad:19, r:1, g:.4, b:.1, lamp:true},
    {x:3, z:-2, y:1, i:5, rad:12, r:.1, g:.5, b:.9},
    {x:-.25, z:-.75, y:3, i:1.7, rad:5.125, r:.8, g:.2, b:.7},
    {x:66, z:66, y:4, i:1, rad:16, r:.2, g:.4, b:.6},
  ];
  for (const n of [1, 31, 32, 33, 64, 129]) {
    const R = n / 2;
    const map = bakeLightMap(lights, R, n);
    const expected = new Uint16Array(n*n*4);
    for (let j=0; j<n; j++) for (let i=0; i<n; i++) {
      const rgb = new Float32Array(3);
      for (const l of lights) {
        const d = Math.hypot(i+.5-R-l.x, j+.5-R-l.z) / (l.rad * (l.lamp ? 1 : .8));
        const intensity = l.i * Math.exp(-Math.max(0,l.y-2)/9) * .2;
        const f = Math.max(0,1-d) ** 2 * intensity;
        rgb[0] += l.r*f; rgb[1] += l.g*f; rgb[2] += l.b*f;
      }
      const offset = (j*n+i)*4;
      rgb.forEach((v,c) => { expected[offset+c] = DataUtils.toHalfFloat(v/(1+v*.6)); });
      expected[offset+3] = DataUtils.toHalfFloat(1);
    }
    assert.deepEqual(map.image.data, expected);
  }
});
