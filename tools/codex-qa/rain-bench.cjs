// Isolated touch rain pass, including GPU completion via synchronous readback.
const { chromium } = require('playwright');
const { buildSync } = require('esbuild');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const source = buildSync({ stdin: {
      resolveDir: process.cwd(),
      contents: `import * as T from 'three';
        import { Env } from './src/env.js';
        let seed = 123;
        Math.random = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
        const renderer = new T.WebGLRenderer();
        renderer.setSize(640,360);
        const scene = new T.Scene(), cam = new T.PerspectiveCamera(65,640/360,.1,100);
        cam.layers.set(2);
        const env = new Env(scene,11000), v = new T.Vector3();
        const gl = renderer.getContext(), pixel = new Uint8Array(4);
        window.measure = rain => {
          env.rain = rain;
          env.update(0,v,v);
          const samples = [];
          for (let i=0; i<14; i++) {
            const start = performance.now();
            renderer.render(scene,cam);
            gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
            if (i>=3) samples.push(performance.now()-start);
          }
          const pixels = new Uint8Array(640*360*4);
          gl.readPixels(0,0,640,360,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
          const hash=pixels.reduce((h,x)=>Math.imul(h^x,16777619),2166136261)>>>0;
          return {rain,hash, triangles:renderer.info.render.triangles, medianMs:samples.sort((a,b)=>a-b)[5],
            rgb:pixels.reduce((s,x,i)=>s+(i%4===3?0:x),0)};
        };`
    }, bundle:true, write:false });
    await page.addScriptTag({content:source.outputFiles[0].text});
    const results = await page.evaluate(() => [0,.35,.75,1].map(window.measure));
    console.table(results);
    assert.deepEqual(errors, []);
    assert.ok(results[3].rgb > 0);
  } finally { await browser.close(); }
})();
