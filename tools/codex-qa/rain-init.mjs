// Count explicit JS typed arrays allocated for rain data, excluding engine internals.
import { Scene } from 'three';
import { Env } from '../../src/env.js';
import { createHash } from 'node:crypto';

for (const n of [11000, 22000, 65537]) {
  const scene = new Scene();
  let seed = 42;
  const random = Math.random;
  const sizes = [];
  const types = { Float32Array, Uint32Array, Uint16Array };
  let env;
  try {
    Math.random = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    for (const [name, Type] of Object.entries(types)) {
      globalThis[name] = new Proxy(Type, {
        construct(target, args) {
          const array = new target(...args);
          if (args[0] === n || args[0] === 4*n || (name === "Uint16Array" && args[0] === 512)) sizes.push(array.byteLength);
          return array;
        }
      });
    }
    env = new Env(scene, n);
  } finally {
    Math.random = random;
    Object.assign(globalThis, types);
  }
  const data = env.rainMesh.geometry.attributes.aR.array;
  console.log(n, sizes, 'temporary bytes', sizes.reduce((sum,b)=>sum+b,0)-data.byteLength,
    createHash('sha256').update(data).digest('hex'));
}
