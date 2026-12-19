// Run after npm run build. Exercise projected labels independently of camera motion.
const {chromium} = require('playwright');
const {buildSync} = require('esbuild');
const assert = require('node:assert/strict');
const fs = require('node:fs');

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM});
  try {
    const page = await browser.newPage({viewport:{width:568,height:320},hasTouch:true});
    await page.setContent(fs.readFileSync('dist/index.html','utf8').replace(/<script[^>]*>[\s\S]*?<\/script>/gi,''));
    const script = buildSync({entryPoints:['src/hud.js'],globalName:'mapHUD',bundle:true,write:false});
    await page.addScriptTag({content:script.outputFiles[0].text});
    await page.evaluate(()=>{
      document.body.className='touch crime';
      document.querySelector('#ghud').hidden=false;
      document.querySelector('#gobj').style.height='190px';
      class Labels extends mapHUD.HUD {
        buildMapImage() {}
        drawMini() {}
      }
      window.hud=new Labels({edges:[],buildingAt:()=>false});
      hud.areaT=100;
    });
    for (const [width,height] of [[568,320],[640,360],[390,844]]) {
      await page.setViewportSize({width,height});
      const result=await page.evaluate(async()=>{
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const panel=document.querySelector('#gobj').getBoundingClientRect();
        const label=hud.labels.find(l=>l.n==='スクランブル交差点');
        const project=x=>{
          hud.v.project=()=>hud.v.set(2*x/innerWidth-1,1-440/innerHeight,0);
          hud.update(0,{camera:{position:{x:0,z:90}},clock:'23:17',weather:'雨',kmh:0});
          return Number(label.el.style.opacity);
        };
        const results=[project(panel.left-60),project(panel.left/2)];
        document.querySelector('#gobj').style.height='80px';
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        results.push(project(panel.left-60));
        document.querySelector('#gobj').style.height='190px';
        return results;
      });
      console.log(width,result);
      assert.deepEqual(result,[0,1,1]);
    }
    const bench=await page.evaluate(()=>{
      const label=hud.labels.find(l=>l.n==='スクランブル交差点');
      const state={camera:{position:{x:0,z:90}},clock:'23:17',weather:'雨',kmh:0};
      let x=-.6;
      hud.v.project=()=>hud.v.set(x,-.1,0);
      const run=moving=>{
        const samples=[];
        for(let i=0;i<9;i++){
          const start=performance.now();
          for(let j=0;j<2000;j++){
            if(moving) x=j%2?-.6:-.5;
            hud.update(0,state);
          }
          samples.push(performance.now()-start);
        }
        return samples.sort((a,b)=>a-b)[4];
      };
      const still=run(false), moving=run(true);
      const start=label.el.style.transform;
      x=-.4;
      hud.update(0,state);
      const moved=start!==label.el.style.transform;
      x=2;
      hud.update(0,state);
      const hidden=label.el.style.opacity;
      x=-.6;
      hud.update(0,state);
      return {still,moving,moved,hidden,restored:label.el.style.transform===start && label.el.style.opacity==='1'};
    });
    console.log(bench);
    assert.ok(bench.moved && bench.hidden==='0' && bench.restored);
  } finally { await browser.close(); }
})();
