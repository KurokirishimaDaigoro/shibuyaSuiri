// Render the actual bus side-on. Compare a window centre with the paint directly below it.
const {chromium}=require('playwright');
const {buildSync}=require('esbuild');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--enable-unsafe-swiftshader']});
  try {
    const page=await browser.newPage({viewport:{width:720,height:360}});
    const errors=[];
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    await page.setContent('<style>body{margin:0}</style>');
    const source=buildSync({stdin:{resolveDir:process.cwd(),contents:`
      import * as T from 'three';
      import {carGeometries} from './src/cars.js';
      import {carMaterial,U} from './src/shaders.js';
      const s=new T.Scene(),r=new T.WebGLRenderer({preserveDrawingBuffer:true});
      const cam=new T.OrthographicCamera(-6,6,3,-3,.1,100);
      document.body.append(r.domElement);
      r.setSize(720,360);
      r.setClearColor(0x171728);
      const g=carGeometries().bus;
      g.setAttribute('aCol',new T.InstancedBufferAttribute(new Float32Array([.85,.85,.8]),3));
      g.setAttribute('aSt',new T.InstancedBufferAttribute(new Float32Array([0,1,0,1]),4));
      s.add(new T.InstancedMesh(g,carMaterial(),1));
      U.uAmb.value.setRGB(.65,.68,.85);
      U.uSkyCol.value.setRGB(.12,.18,.28);
      const gl=r.getContext(),pixel=new Uint8Array(4);
      window.run=side=>{
        cam.position.set(12*side,1.5,0);
        cam.lookAt(0,1.5,0);
        const samples=[];
        for(let i=0;i<14;i++){
          const start=performance.now();
          r.render(s,cam);
          gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
          if(i>=3)samples.push(performance.now()-start);
        }
        const read=(y,z)=>{
          gl.readPixels(360-Math.round(side*z*60),180+Math.round((y-1.5)*60),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
          return Array.from(pixel.slice(0,3));
        };
        return {side,paint:read(1.35,.275),glass:read(2.15,.275),frame:read(2.15,-.3),
          triangles:r.info.render.triangles,ms:samples.sort((a,b)=>a-b)[5]};
      };
    `},bundle:true,write:false});
    await page.addScriptTag({content:source.outputFiles[0].text});
    const results=[];
    for(const side of [-1,1]) results.push(await page.evaluate(s=>window.run(s),side));
    console.log(results);
    if(process.env.SHOTS) await page.screenshot({path:process.env.SHOTS});
    assert.deepEqual(errors,[]);
    for(const {paint,glass,frame} of results){
      assert.ok(glass[0]<paint[0]*.75);
      assert.ok(glass[2]>frame[2]+8);
    }
  } finally { await browser.close(); }
})();
