// Compare the production ground shader with the same shader evaluating ripples unconditionally.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { buildSync } = require('esbuild');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
    args: ['--enable-unsafe-swiftshader']
  });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const bundle = buildSync({ bundle:true, write:false, stdin:{ resolveDir:process.cwd(), contents:`
      import * as T from 'three';
      import { groundMaterial } from './src/shaders.js';
      const renderer = new T.WebGLRenderer();
      renderer.setSize(320,180);
      const scene = new T.Scene(), camera = new T.PerspectiveCamera(56,320/180,.1,100);
      camera.position.set(0,2,4);
      camera.lookAt(0,0,0);
      const data = new Uint8Array(256*256*4).map((_,i) => (i*47+(i>>10)*17)%256);
      const tex = new T.DataTexture(data,256,256);
      tex.needsUpdate = true;
      tex.magFilter = tex.minFilter = T.LinearFilter;
      const mat = groundMaterial(tex,tex,new T.Matrix4().makeScale(.1,.1,.1));
      mat.uniforms.uLightMap.value = tex;
      const reference = mat.clone();
      reference.uniforms = mat.uniforms;
      reference.fragmentShader = mat.fragmentShader.replace('if(uRain>=1./65535.)', '');
      if (reference.fragmentShader === mat.fragmentShader) throw Error('Missing rain guard');
      const mesh = new T.Mesh(new T.PlaneGeometry(200,200),mat);
      mesh.rotation.x = -Math.PI/2;
      scene.add(mesh);
      const gl = renderer.getContext(), pixels = new Uint8Array(320*180*4);
      window.measure = rain => {
        mat.uniforms.uRain.value = rain;
        const times = [[],[]];
        let maxDelta = 0, differences = 0;
        for (let i=0; i<13; i++) {
          mat.uniforms.uTime.value = i*.21;
          let first;
          for (const version of i%2 ? [1,0] : [0,1]) {
            mesh.material = version ? mat : reference;
            const start = performance.now();
            renderer.render(scene,camera);
            gl.readPixels(0,0,320,180,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
            if (i>=2) times[version].push(performance.now()-start);
            if (!first) first = pixels.slice();
            else pixels.forEach((v,k) => {
              if (v !== first[k]) {
                differences++;
                maxDelta = Math.max(maxDelta,Math.abs(v-first[k]));
              }
            });
          }
        }
        const [before,after] = times.map(t=>t.sort((a,b)=>a-b)[5]);
        return {rain,before,after,maxDelta,differences};
      };
    ` } });
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    const results = await page.evaluate(() => [.75,0,1e-5,1/65535].map(window.measure));
    console.table(results);
    assert.deepEqual(errors, []);
    for (const row of results) assert.ok(row.maxDelta <= (row.rain === 1e-5 ? 1 : 0));
  } finally {
    await browser.close();
  }
})();
