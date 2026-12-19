// Build the real map without launching the animation loop. Serve dist on 8130.
const { chromium } = require('playwright');
const { buildSync } = require('esbuild');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try {
    const page = await browser.newPage({viewport:{width:640,height:360},hasTouch:true});
    await page.route('**/index.html', route => route.fulfill({contentType:'text/html',body:'<body></body>'}));
    await page.goto(new URL('index.html',process.env.BASE_URL || 'http://127.0.0.1:8130/').href);
    const source = buildSync({stdin:{resolveDir:process.cwd(),contents:`
      import {Scene} from 'three';
      import {World} from './src/world.js';
      import {buildCity} from './src/city.js';
      import {buildStreets} from './src/streets.js';
      window.build = (data,roads) => {
        const w = new World(data), scene = new Scene();
        if (!roads) return buildCity(w,scene,[]).group;
        buildStreets(w,scene,[],{rt:{texture:null}});
        return {children:scene.children.filter(m=>m.material?.defines?.PAINT)};
      };
    `},bundle:true,write:false});
    await page.addScriptTag({content:source.outputFiles[0].text});
    const roads = process.argv.includes('--roads');
    const result = await page.evaluate(async roads => {
      const group = window.build(await (await fetch('shibuya.json')).json(),roads);
      let bytes=0, vertices=0, corners=0;
      const hashes=[];
      for (const {geometry:g, material} of group.children) {
        const attrs=Object.values(g.attributes);
        const palette = roads && material.uniforms.uPaintColors?.value;
        if (roads && (!palette || g.attributes.aPaint?.itemSize !== 1 ||
            !(g.attributes.aPaint.array instanceof Uint8Array) ||
            g.attributes.aPaint.count !== g.attributes.position.count)) {
          throw Error('Expected one byte per road marking vertex');
        }
        if (!roads && (g.attributes.aB?.itemSize !== 2 || g.attributes.aB.count !== g.attributes.position.count)) {
          throw Error('Expected one seed and height pair per building vertex');
        }
        const n=g.index?.count ?? g.attributes.position.count;
        vertices+=g.attributes.position.count;
        corners+=n;
        bytes+=(g.index?.array.byteLength || 0);
        for (const a of attrs) {
          bytes+=a.array.byteLength;
          // Reconstruct the old layout only for comparison with pre-packing hashes.
          const building = a === g.attributes.aB;
          const paint = a === g.attributes.aPaint;
          const flat=new Float32Array(n*(building ? 4 : paint ? 3 : a.itemSize));
          for(let i=0;i<n;i++){
            const v=g.index?g.index.array[i]:i;
            if(v>=a.count) throw Error('invalid index');
            if (paint) {
              const code = a.getX(v);
              if (code > 1) throw Error('Invalid road paint index');
              for (let j=0;j<3;j++) flat[3*i+j] = palette[3*code+j];
            } else if (building) {
              flat[4*i] = a.getX(v);
              flat[4*i+1] = Math.abs(g.attributes.normal.getY(v));
              flat[4*i+2] = a.getY(v);
            } else {
              for(let j=0;j<a.itemSize;j++) flat[i*a.itemSize+j]=a.array[v*a.itemSize+j];
            }
          }
          hashes.push(...new Uint8Array(await crypto.subtle.digest('SHA-256',flat)));
        }
      }
      const digest=await crypto.subtle.digest('SHA-256',new Uint8Array(hashes));
      return {chunks:group.children.length,vertices,corners,bytes,
        hash:Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')};
    },roads);
    console.log(result);
    if (process.env.EXPECT_CITY_HASH) assert.equal(result.hash,process.env.EXPECT_CITY_HASH);
    assert.ok(result.vertices<result.corners);
  } finally {await browser.close();}
})();
