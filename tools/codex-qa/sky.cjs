// Compare sky direction interpolation against the previous sphere across cube seams.
const {chromium} = require('playwright');
const {buildSync} = require('esbuild');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM,args:['--enable-unsafe-swiftshader']});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('console', m => { if (m.type()==='error') errors.push(m.text()); });
    const source = buildSync({stdin:{resolveDir:process.cwd(),contents:`
      import * as T from 'three';
      import {Env} from './src/env.js';
      const renderer = new T.WebGLRenderer();
      renderer.setSize(480,270);
      const env = new Env(new T.Scene(),0);
      const scene = new T.Scene();
      scene.add(env.sky);
      const current = env.sky.geometry, old = new T.SphereGeometry(2000,32,16);
      const cam = new T.PerspectiveCamera(75,480/270,.1,900);
      const gl = renderer.getContext();
      function draw(g) {
        env.sky.geometry = g;
        renderer.render(scene,cam);
        const pixels = new Uint8Array(480*270*4);
        gl.readPixels(0,0,480,270,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        return pixels;
      }
      function stats(g) {
        return {triangles:g.index.count/3, bytes:g.index.array.byteLength+
          Object.values(g.attributes).reduce((n,a)=>n+a.array.byteLength,0)};
      }
      window.results=[];
      for (const hour of [12,23]) for (const pitch of [-.3,.65]) {
        cam.position.set(319,pitch<0?-5:5,-480);
        cam.rotation.set(pitch,Math.PI/4,0,'YXZ');
        env.hour=hour;
        env.update(0,cam.position,new T.Vector3());
        const a=draw(old), b=draw(current);
        let max=0, sum=0, black=0;
        for(let i=0;i<a.length;i+=4) {
          if(!(b[i]||b[i+1]||b[i+2])) black++;
          for(let j=i;j<i+3;j++) {
            const diff=Math.abs(a[j]-b[j]);
            max=Math.max(max,diff);
            sum+=diff;
          }
        }
        results.push({hour,pitch,max,mean:sum/(480*270*3),black});
      }
      window.stats=[stats(old),stats(current)];
    `},bundle:true,write:false});
    await page.addScriptTag({content:source.outputFiles[0].text});
    const {results,stats}=await page.evaluate(()=>({results,stats}));
    console.table(results);
    console.log(stats);
    assert.deepEqual(errors,[]);
    for(const r of results) assert.ok(r.black===0 && r.mean<.01 && r.max<=2);
    assert.ok(stats[1].triangles<=12);
  } finally { await browser.close(); }
})();
