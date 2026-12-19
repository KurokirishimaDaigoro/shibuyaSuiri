// Isolate the production car shader before bloom, including on branches with recessed plates.
const { chromium } = require('playwright');
const { buildSync } = require('esbuild');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM,args:['--enable-unsafe-swiftshader']});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('console', m => { if (m.type()==='error') errors.push(m.text()); });
    const source = buildSync({stdin:{resolveDir:process.cwd(),contents:`
      import * as T from 'three';
      import {carMaterial,U} from './src/shaders.js';
      const scene=new T.Scene(), camera=new T.PerspectiveCamera(35,2,.1,20);
      camera.position.z=3;
      const renderer=new T.WebGLRenderer();
      const target=new T.WebGLRenderTarget(128,64,{type:T.FloatType});
      renderer.setRenderTarget(target);
      const g=new T.PlaneGeometry(.42,.12);
      const part=new T.BufferAttribute(new Uint8Array(4).fill(6),1);
      g.setAttribute('part',part);
      g.setAttribute('aCol',new T.InstancedBufferAttribute(new Float32Array([1,1,1]),3));
      g.setAttribute('aSt',new T.InstancedBufferAttribute(new Float32Array([1,1,0,1]),4));
      scene.add(new T.InstancedMesh(g,carMaterial(),1));
      U.uAmb.value.setRGB(.045,.045,.065);
      U.uLP.value[0].set(0,0,3,32);
      U.uLD.value[0].set(0,0,-1,.8);
      const pixel=new Float32Array(4);
      function measure(id,intensity) {
        part.array.fill(id);
        part.needsUpdate=true;
        U.uLC.value[0].set(6*intensity,5.5*intensity,4.8*intensity,1);
        renderer.render(scene,camera);
        renderer.readRenderTargetPixels(target,64,32,1,1,pixel);
        return Math.max(...pixel.slice(0,3));
      }
      window.results=[measure(6,0),measure(6,.1),measure(6,1),measure(5,0),measure(7,0),measure(7,1)];
      g.translate(0,2.85,0);
      scene.children[0].computeBoundingSphere();
      camera.position.y=2.85;
      window.results.push(measure(7,0));
    `},bundle:true,write:false});
    await page.addScriptTag({content:source.outputFiles[0].text});
    const levels=await page.evaluate(()=>window.results);
    console.log(levels);
    assert.deepEqual(errors,[]);
    const [dark,dim,bright,brake,roof,litRoof,bus]=levels;
    assert.ok(dark>0 && dark<dim && dim<bright);
    assert.ok(bus>1.7, "Bus sign still uses the original emission");
    assert.ok(roof>0.5 && roof<1.5 && litRoof<1.5,'Roof sign must retain its tint without excessive bloom');
    assert.ok(bright<1 && brake>1,'Only the brake light should exceed the bloom threshold');
  } finally { await browser.close(); }
})();
