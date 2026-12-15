// Serve dist on localhost:8130, then run with Playwright installed.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM, args:['--enable-unsafe-swiftshader']});
  try {
    const page = await browser.newPage({viewport:{width:360,height:640},hasTouch:true});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      const raf = requestAnimationFrame.bind(window);
      window.requestAnimationFrame = cb => window.__G ? 0 : raf(cb);
    });
    await page.goto('http://127.0.0.1:8130');
    await page.waitForFunction(()=>window.__G,null,{polling:200,timeout:120000});
    const result = await page.evaluate(()=>{
      const q = s => document.querySelector(s);
      q('#tgo').click();
      q('#tSide [data-v=shiro]').click();
      const {game:g,camera} = window.__G;
      const times = [];
      for(const len of ['short','long']) {
        q('#tLen [data-v='+len+']').click();
        q('#tStart').click();
        times.push([g.time,g.nextClose]);
        if(len==='short') g.onTitle();
      }
      Object.assign(g.player,{x:185,z:165,lv:3,hasTool:true,hasCase:true,part:2});
      g.pending={i:g.districtAt(g.player.x,g.player.z),t:70};
      q('#reveal').style.display='none';
      g.fr=0; g.hudUpdate(0,camera);
      const sample = [];
      for(let i=0;i<8;i++){
        const start=performance.now();
        for(let j=0;j<500;j++){g.fr++;g.tagsUpdate(camera);}
        sample.push(performance.now()-start);
      }
      return {times,labels:g.tags.size,ms500:sample.sort((a,b)=>a-b)[4],text:q('#gobj').innerText};
    });
    console.log(result);
    assert.deepEqual(result.times,[[450,90],[600,120]]);
    assert.match(result.text,/整備Lv3/);
    assert.match(result.text,/渋谷ストリーム.*封鎖まで/);
    for(const [width,height] of [[320,480],[360,640],[390,844],[430,932],[568,320],[640,360],[740,360],[812,375],[844,390],[1024,768]]) {
      await page.setViewportSize({width,height});
      const issues = await page.evaluate(()=>{
        document.querySelector('#area').innerHTML='<span>スクランブル交差点</span>';
        document.querySelector('#toast').textContent='スクランブル交差点';
        const ids=['area','toast','mini','stats','tbar','bAct','bJump','bView','bAttack','bCrouch','bAim','bNext','wpn','stars','eye'];
        const obj=document.querySelector('#gobj');
        const issues=[];
        for(const expanded of [false,true]){
          obj.classList.toggle('expanded',expanded);
          const a=obj.getBoundingClientRect();
          if(a.bottom>innerHeight || a.left<0 || obj.scrollWidth>obj.clientWidth) issues.push('overflow');
          for(const id of ids){
            const b=document.getElementById(id).getBoundingClientRect();
            if(a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top) issues.push(id);
          }
          if(!obj.querySelector('.warning').offsetHeight || !obj.querySelector('.aid').offsetHeight) issues.push('missing');
        }
        return issues;
      });
      console.log(width,issues);
      if(process.env.SHOTS && [320,568].includes(width)) await page.screenshot({path:process.env.SHOTS+'/'+width+'.png'});
      errors.push(...issues);
    }
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
})()
