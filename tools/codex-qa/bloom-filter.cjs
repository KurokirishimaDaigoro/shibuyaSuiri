// CHROMIUM=/usr/bin/chromium node tools/codex-qa/bloom-filter.cjs
const { chromium } = require('playwright');
const { buildSync } = require('esbuild');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ executablePath:process.env.CHROMIUM, args:['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const bundle = buildSync({bundle:true, write:false, stdin:{resolveDir:process.cwd(), contents:`
      import * as T from 'three';
      import { SceneBloom } from './src/bloom.js';
      import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
      import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
      const renderer = new T.WebGLRenderer();
      const gl = renderer.getContext();
      const size = new T.Vector2(844,390);
      const passes = [new UnrealBloomPass(size), new SceneBloom(size,true)];
      const quad = new FullScreenQuad();
      window.check = (w,h) => {
        renderer.setSize(w,h);
        const data = new Uint16Array(w*h*4).map((_,i)=>T.DataUtils.toHalfFloat(((i*37+(i>>5)*59+23)%256)/255 * (i%31===1 ? 5 : 1)));
        const tex = new T.DataTexture(data,w,h,T.RGBAFormat,T.HalfFloatType);
        tex.minFilter = tex.magFilter = T.LinearFilter;
        tex.needsUpdate = true;
        const pixels = new Uint8Array(data.length);
        const times = [[],[]];
        let maxDelta = 0, peak = 0;
        for(let i=0;i<15;i++){
          let ref;
          for(const k of i%2?[1,0]:[0,1]){
            const mat = passes[k].separableBlurMaterials[0];
            mat.uniforms.colorTexture.value = tex;
            mat.uniforms.direction.value.set(i%2,1-i%2);
            mat.uniforms.invSize.value.set(1/w,1/h);
            quad.material = mat;
            const start = performance.now();
            quad.render(renderer);
            gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
            if(i>=4) times[k].push(performance.now()-start);
            if(!ref) ref=pixels.slice();
            else for(let j=0;j<pixels.length;j+=4){
              peak=Math.max(peak,pixels[j]);
              for(let c=j;c<j+3;c++) maxDelta=Math.max(maxDelta,Math.abs(ref[c]-pixels[c]));
            }
          }
        }
        tex.dispose();
        const [before,after]=times.map(t=>t.sort((a,b)=>a-b)[5]);
        return {w,h,before,after,maxDelta,peak};
      };
    `}});
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    const rows = await page.evaluate(()=>[[317,146],[146,317],[1,1]].map(s=>window.check(...s)));
    console.table(rows);
    assert.deepEqual(errors,[]);
    for(const row of rows) {
      assert.ok(row.maxDelta<=2);
      assert.ok(row.peak>0);
    }
  } finally { await browser.close(); }
})();
