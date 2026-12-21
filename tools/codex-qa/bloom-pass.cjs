// CHROMIUM=/usr/bin/chromium node tools/codex-qa/bloom-pass.cjs
// Compare the complete mobile bloom pass against the mip-zero-only optimization.
const { chromium } = require('playwright');
const { buildSync } = require('esbuild');
const assert = require('node:assert/strict');

async function check() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM, args: ['--enable-unsafe-swiftshader']
  });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    const bundle = buildSync({ bundle: true, write: false, stdin: {
      resolveDir: process.cwd(),
      contents: `
        import * as T from 'three';
        import { SceneBloom } from './src/bloom.js';
        import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
        import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
        const renderer = new T.WebGLRenderer();
        const size = new T.Vector2(844, 390);
        const passes = [new SceneBloom(size, true), new SceneBloom(size, true)];
        const stock = new UnrealBloomPass(size);
        for (let i = 1; i < stock.nMips; i++) {
          passes[0].separableBlurMaterials[i].fragmentShader = stock.separableBlurMaterials[i].fragmentShader;
        }
        stock.dispose();
        const input = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false });
        const pattern = new FullScreenQuad(new T.ShaderMaterial({
          vertexShader: 'void main(){ gl_Position = vec4(position.xy,0.,1.); }',
          fragmentShader: 'void main(){ vec2 p=mod(gl_FragCoord.xy,vec2(67.,49.)); gl_FragColor=vec4(p.x<6.?vec3(5.,.3,2.):p.y<4.?vec3(.1,2.,4.):vec3(.02),1.); }'
        }));
        const probe = new Uint16Array(4);
        window.measure = (w,h) => {
          input.setSize(w,h);
          for (const pass of passes) pass.setSize(w,h);
          const times = [[],[]], outputs = [];
          for (let i=0; i<46; i++) {
            for (const k of i%2 ? [1,0] : [0,1]) {
              renderer.setRenderTarget(input);
              pattern.render(renderer);
              renderer.readRenderTargetPixels(input,0,0,1,1,probe);
              const start = performance.now();
              passes[k].render(renderer,null,input,0,false);
              renderer.readRenderTargetPixels(input,0,0,1,1,probe);
              if (i>=5) times[k].push(performance.now()-start);
              if (i===45) {
                outputs[k] = new Uint16Array(w*h*4);
                renderer.readRenderTargetPixels(input,0,0,w,h,outputs[k]);
              }
            }
          }
          const [beforeMs,afterMs] = times.map(t=>t.sort((a,b)=>a-b)[20]);
          let maxDelta=0, lit=0;
          const decode = T.DataUtils.fromHalfFloat;
          for (let i=0; i<outputs[0].length; i+=4) {
            if (decode(outputs[1][i])>.04 && decode(outputs[1][i])<1) lit++;
            for (let c=i; c<i+3; c++) {
              maxDelta=Math.max(maxDelta,Math.abs(decode(outputs[0][c])-decode(outputs[1][c])));
            }
          }
          const targets = [...passes[1].renderTargetsHorizontal,...passes[1].renderTargetsVertical];
          const rgba16fBytes = targets.reduce((sum,t)=>sum+t.width*t.height*8,0);
          return {w,h,beforeMs,afterMs,maxDelta,lit,rgba16fBytes};
        };
      `
    }});
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    const rows = await page.evaluate(() => [[844,390],[390,844],[506,234]].map(s=>window.measure(...s)));
    console.table(rows);
    assert.deepEqual(errors, []);
    for (const row of rows) {
      assert.ok(row.lit > 0, 'bloom must reach the dark background');
      assert.ok(row.maxDelta <= 1/128, 'HDR difference exceeds one half-float step at 8');
    }
    assert.equal(rows[0].rgba16fBytes, rows[1].rgba16fBytes);
    assert.ok(rows[2].rgba16fBytes < rows[0].rgba16fBytes);
  } finally { await browser.close(); }
}
check();
