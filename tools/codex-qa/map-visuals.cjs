// Exercise the real map gesture handlers, legend and city image with fixed game markers.
const {chromium} = require('playwright');
const {buildSync} = require('esbuild');
const assert = require('node:assert/strict');
const fs = require('node:fs');

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM});
  try {
    const page = await browser.newPage({deviceScaleFactor:2,hasTouch:true});
    const html = fs.readFileSync('index.html','utf8').replace(/<script[^>]*>[\s\S]*?<\/script>|<link[^>]+>/gi,'');
    await page.setContent(html);
    const bundle = buildSync({bundle:true,write:false,stdin:{resolveDir:process.cwd(),contents:`
      import { Gang } from './src/gang.js';
      import { HUD } from './src/hud.js';
      import { World } from './src/world.js';
      import data from './data/shibuya.json';
      const hud = new HUD(new World(data));
      const host = document.querySelector('#mapov'), cv = document.querySelector('#bigmap');
      document.body.replaceChildren(host);
      host.hidden = false;
      const bases = []; Gang.prototype.marks.call({g:{},base:{x:-242,z:42},members:[]}, bases);
      const marks = [
        {x:-210,z:-48,s:'sq',c:'#ff4a3a',lg:'壊れた障害'},
        {x:118,z:190,s:'sq',c:'#3aff9a',lg:'直った障害'},
        {x:-70,z:106,s:'sq',c:'#29e6ff',lg:'部品箱'},
        {x:200,z:54,s:'sq',c:'#ffd400',lg:'深夜バス'},
        {x:-90,z:-132,s:'sq',c:'#ff8a1a',lg:'工具セット'},
        {x:63,z:-184,s:'sq',c:'#b6ff3a',lg:'部品ケース'},
        {x:235,z:-218,s:'sq',c:'#29e6ff',big:true,label:'補給',lg:'補給物資'},
        ...bases,
        {x:174,z:237,s:'tri',c:'#ff2d8a',big:true,label:'獲物',lg:'獲物'},
        {route:[[0,0],[-12,30],[-70,106]],c:'#29e6ff',lg:'部品箱までの道'}
      ];
      const ctx = cv.getContext('2d');
      const fillText = ctx.fillText.bind(ctx);
      let captions = [], labelPx;
      ctx.fillText = (text,x,y,...args) => {
        if (text==='アジト') labelPx=parseFloat(ctx.font.match(/[0-9.]+px/)[0])*ctx.getTransform().a*cv.clientWidth/cv.width;
        if (/m$/.test(text)) {
          const t=ctx.getTransform(), m=ctx.measureText(text);
          const left=t.a*(x-m.actualBoundingBoxLeft)+t.e, right=t.a*(x+m.actualBoundingBoxRight)+t.e;
          const top=t.d*(y-m.actualBoundingBoxAscent)+t.f, bottom=t.d*(y+m.actualBoundingBoxDescent)+t.f;
          captions.push(left>=0 && top>=0 && right<=cv.width && bottom<=cv.height);
        }
        fillText(text,x,y,...args);
      };
      window.checkIcons = () => {
        // Sample actual pixels on both canvases. A house widens at its base,
        // while a diamond narrows again. Rotation must leave the icons upright.
        const results=[];
        for (const lg of [bases[0].lg,'補給物資']) {
          const mark={...marks.find(m=>m.lg===lg),x:0,z:0,label:''};
          const st={x:0,z:64,heading:0,camYaw:Math.PI/2,marks:[mark]};
          hud.drawBigMap(st);
          hud.drawMini(st);
          for (const g of [ctx,hud.mg]) {
            const size=g.canvas.width, pixels=g.getImageData(0,0,size,size).data;
            const color=parseInt(mark.c.slice(1),16), rows=new Map();
            // The player arrow at the centre shares the supply colour.
            for(let i=0;i<pixels.length;i+=4){
              if((pixels[i]<<16 | pixels[i+1]<<8 | pixels[i+2])!==color) continue;
              const y=Math.floor(i/4/size);
              if (g===ctx ? y>=size*.46 : (i/4)%size<=size*.6) continue;
              rows.set(y,(rows.get(y)||0)+1);
            }
            const widths=[...rows.values()], mid=widths[Math.floor(widths.length/2)];
            results.push(widths.length>6 && widths[0]<mid &&
              (lg==='補給物資' ? widths.at(-1)<mid/2 : widths.at(-1)>=mid-1));
          }
        }
        return results;
      };
      window.edgeCheck = () => {
        const tests = [];
        for (const z of [1,2.5,5]) {
          hud.bigView().z=z;
          const r=(hud.W.R - 1)/z;
          hud.pins=[{x:-r,z:-r,n:1},{x:r,z:-r,n:2},{x:r,z:r,n:3}];
          captions=[];
          hud.drawBigMap(hud.bigSt);
          tests.push(captions.length===3 && captions.every(Boolean));
        }
        hud.bigView().z=2.2;
        return tests;
      };
      window.denseCheck = () => {
        const side=cv.getBoundingClientRect().width, scale=2*hud.W.R/(hud.bigView().z*side);
        const st=hud.bigSt;
        // Put the cyan box directly under the normal tag, then three pins close to the top.
        hud.pins=[{x:0,z:0,n:1}];
        hud.drawBigMap({...st,marks:[{x:0,z:-36*scale,s:'sq',c:'#29e6ff'}]});
        const pixel=ctx.getImageData(cv.width/2,cv.height*(.5-36/side),1,1).data;
        // Centre of the tag is 36px above the pin. The marker itself is outside it.
        const labelMark={x:0,z:-19*scale,s:'sq',c:'#b6ff3a',label:'ケース'};
        const testScene={...st,marks:[labelMark]};
        const pixels = () => ctx.getImageData(cv.width/2-3,cv.height*(.5-34/side),6,6).data.join();
        hud.pins=[];
        hud.drawBigMap(testScene);
        const bare = pixels();
        hud.pins=[{x:0,z:0,n:1}];
        hud.drawBigMap(testScene);
        const label = bare===pixels();
        hud.pins=[-25,0,25].map((x,i)=>({x:x*scale,z:(12-side/2)*scale,n:i+1}));
        captions=[];
        hud.drawBigMap(st);
        return {label,box:pixel[0]<90 && pixel[1]>200 && pixel[2]>230, cluster:captions.length===3 && captions.every(Boolean)};
      };
      window.resetView = () => { hud.bv=null; };
      window.preview = () => {
        document.body.classList.toggle('touch',innerWidth<1000);
        hud.pins=[]; hud.pinN=0;
        hud.drawBigMap({x:0,z:0,heading:Math.PI,marks});
        const legend = document.querySelector('#mapLegend');
        legend.open = true;
        legend.scrollTop = 0;
      };
      window.metrics = () => {
        const rects = [cv,...host.querySelectorAll('#mapLegend,.mapz,.cap')].map(e=>e.getBoundingClientRect());
        const inBounds=rects.every(r=>r.left>=0 && r.top>=0 && r.right<=innerWidth && r.bottom<=innerHeight);
        const overlap=rects.some((a,i)=>rects.slice(i+1).some(b=>a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top));
        const legend = document.querySelector('#mapLegend');
        const icon = name => [...legend.querySelectorAll('li')].find(li=>li.textContent===name)?.querySelector('i');
        const shape = name => getComputedStyle(icon(name)).clipPath;
        const distinct = shape('補給物資')!==shape('部品箱') && shape(bases[0].lg)!==shape('獲物');
        return {labelPx,distinct,inBounds,overlap,pins:hud.pins.length,overflow:legend.scrollWidth>legend.clientWidth,
          listed:legend.innerText.includes('部品箱') && legend.innerText.includes('ピン')};
      };
    `}});
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    if (process.env.SHOTS) fs.mkdirSync(process.env.SHOTS,{recursive:true});
    const failed=[];
    for(const [width,height] of [[390,844],[844,390],[320,568],[568,320],[640,360],[480,320],[412,412],[360,640],[768,1024],[1024,768],[1280,800]]) {
      await page.setViewportSize({width,height});
      if(width===390) assert.deepEqual(await page.evaluate(()=>window.checkIcons()),[true,true,true,true]);
      await page.evaluate(()=>window.preview());
      const box=await page.locator('#bigmap').boundingBox();
      const shift=await page.evaluate(()=>{
        const legend=document.querySelector('#mapLegend'), cv=document.querySelector('#bigmap');
        const y=cv.getBoundingClientRect().top;
        legend.open=false;
        const delta=cv.getBoundingClientRect().top-y;
        legend.open=true;
        return delta;
      });
      if(Math.abs(shift)>1) failed.push('shift-'+width+'-'+shift);
      if(box.width<190) failed.push('tiny-'+width);
      const pointer=width<1000 ? page.touchscreen.tap.bind(page.touchscreen) : page.mouse.click.bind(page.mouse);
      for(const [x,y] of [[.72,.38],[.25,.64],[.04,.025]]) {
        await pointer(box.x+box.width*x,box.y+box.height*y);
      }
      const r=await page.evaluate(()=>window.metrics());
      console.log(width,height,r);
      if(!(r.labelPx>=10.9)) failed.push('label-'+width);
      if(!r.distinct) failed.push('symbols-'+width);
      if(process.env.SHOTS) await page.screenshot({path:process.env.SHOTS+'/'+width+'.png'});
      if(!r.inBounds||r.overlap||r.overflow||r.pins!==3||!r.listed) failed.push(width);
      const dense=await page.evaluate(()=>window.denseCheck());
      if(!dense.label) failed.push('covered-'+width);
      if(!dense.box) failed.push('box-'+width);
      if(!dense.cluster) failed.push('cluster-'+width);
      const edges=await page.evaluate(()=>window.edgeCheck());
      if(!edges.every(Boolean)) failed.push('edge-'+width);
      await page.locator('#mapPinClr').click();
      assert.equal(await page.evaluate(()=>window.metrics().pins),0);
      // One pointermove between press and release must pan without dropping a pin.
      await page.mouse.move(box.x+50,box.y+50);
      await page.mouse.down();
      await page.mouse.move(box.x+90,box.y+50);
      await page.mouse.up();
      assert.equal(await page.evaluate(()=>window.metrics().pins),0);
      await page.evaluate(()=>window.resetView());
    }
    assert.deepEqual(failed,[]);
  } finally { await browser.close(); }
})();
