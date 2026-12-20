// CHROMIUM=/usr/bin/chromium node tools/codex-qa/light-singularity.cjs
const { chromium } = require('playwright');
const { buildSync } = require('esbuild');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ executablePath:process.env.CHROMIUM, args:['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage();
    const bundle = buildSync({bundle:true,write:false,stdin:{resolveDir:process.cwd(),contents:`
      import * as T from 'three';
      import { COMMON, U } from './src/shaders.js';
      const renderer = new T.WebGLRenderer();
      renderer.setSize(1,1);
      const scene = new T.Scene(), camera = new T.Camera();
      const mat = new T.ShaderMaterial({ uniforms:U,
        vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader:COMMON + [
          'void main(){',
          '  vec3 d=vec3(0.),s=vec3(0.);',
          '  cityLights(vec3(0.),vec3(0.,1.,0.),vec3(0.,1.,0.),.5,d,s);',
          '  vec3 c=d+s;',
          '  bool finiteColor=!(any(isnan(c))||any(isinf(c)));',
          '  gl_FragColor=vec4(c.r>0.?1.:0.,finiteColor?1.:0.,0.,1.);',
          '}'
        ].join(' ')
      });
      scene.add(new T.Mesh(new T.PlaneGeometry(2,2),mat));
      U.uLC.value[0].set(1,1,1,1);
      U.uLD.value[0].set(0,-1,0,.8);
      const gl = renderer.getContext(), pixel = new Uint8Array(4);
      window.results = [1,0,-1].map(y=>{
        U.uLP.value[0].set(0,y,0,4);
        renderer.render(scene,camera);
        gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        return [pixel[0],pixel[1]];
      });
    `}});
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    assert.deepEqual(await page.evaluate(()=>window.results),[[255,255],[0,255],[0,255]]);
  } finally { await browser.close(); }
})();
