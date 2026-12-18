import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('GLSL smoothstep の定数境界は昇順にする',()=>{
  const source=readFileSync(new URL('../../src/shaders.js',import.meta.url),'utf8');
  const edges=[...source.matchAll(/\bsmoothstep\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,/g)];
  assert.ok(edges.length>0);
  assert.deepEqual(edges.filter(([,lo,hi])=>!(Number(lo)<Number(hi))).map(m=>m[0]),[]);
});
