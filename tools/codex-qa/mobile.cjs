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
      window.refreshShot = () => new Promise(resolve => raf(() => raf(() => {
        window.stepFrame();
        resolve();
      })));
      window.requestAnimationFrame = cb => window.__G ? (window.stepFrame = cb, 0) : raf(cb);
    });
    await page.goto('http://127.0.0.1:8130');
    await page.waitForFunction(()=>window.__G,null,{polling:200,timeout:120000});
    const title = await page.locator('#title h1 img').evaluate(async logo => {
      await logo.decode();
      const {left, right, width} = logo.getBoundingClientRect();
      return {name:logo.alt, tab:document.title, fits:left >= 0 && right <= innerWidth && width > 0};
    });
    assert.deepEqual(title, {name:'ロイドキラーロイド', tab:'ロイドキラーロイド', fits:true});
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
      const hud = ['#eye','#stars','#wpn'].map(sel=>q(sel).firstElementChild);
      g.hudUpdate(0,camera);
      if(!hud.every(el=>el.isConnected)) throw Error('unchanged HUD rebuilt');
      const oldHP=g.player.hp;
      g.player.hp=0.5*g.player.maxHp;
      g.hudUpdate(0,camera);
      if(q('#wpn .hp div').style.width!=='50%') throw Error('stale HP');
      g.player.hp=oldHP;
      g.hudUpdate(0,camera);
      g.pending.t=10; g.fr=0; g.hudUpdate(0,camera);
      if(!q("#gobj .warning.urgent")) throw Error("missing urgent warning");
      g.pending.t=70; g.fr=0; g.hudUpdate(0,camera);
      if(q("#gobj .warning.urgent")) throw Error("stale urgent warning");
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
    assert.match(result.text,/渋谷ストリーム\s*封鎖まで/);
    for(const [width,height] of [[320,460],[320,480],[360,640],[390,844],[430,932],[568,320],[640,360],[740,360],[812,375],[844,390],[1024,768]]) {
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
      if(process.env.SHOTS && [320,568].includes(width)) {
        await page.evaluate(()=>window.refreshShot());
        await page.screenshot({path:process.env.SHOTS+'/'+width+'.png'});
      }
      errors.push(...issues);
    }
    await page.setViewportSize({width:568,height:320});
    await page.evaluate(()=>{
      const {driver,traffic,player} = window.__G;
      driver.enter(traffic.cars[0]);
      player.inCar=true;
      player.car=driver.car;
      window.stepFrame();
    });
    for(const [width,height] of [[320,480],[390,844],[568,320],[640,360],[844,390]]){
      await page.setViewportSize({width,height});
      const issues=await page.evaluate(()=>{
        const issues=[];
        const buttons=['driveLeft','driveRight','gas','brake','bAct','bJump','bView'];
        const panel=document.getElementById("gobj").getBoundingClientRect();
        for(const id of buttons){
          const el=document.getElementById(id);
          const r=el.getBoundingClientRect();
          if(r.left<panel.right && r.right>panel.left && r.top<panel.bottom && r.bottom>panel.top) issues.push(id+" overlap");
          if(el.scrollWidth>el.clientWidth) issues.push(id+" overflow");
          if(r.width<44 || r.height<44 || document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)!==el) issues.push(id);
        }
        if(document.querySelector('#stick').offsetWidth || document.querySelector('#szone').offsetWidth) issues.push('stick');
        return issues;
      });
      errors.push(...issues);
      console.log('driving',width,issues);
      if(process.env.SHOTS && [320,568].includes(width)) {
        await page.evaluate(()=>window.refreshShot());
        await page.screenshot({path:process.env.SHOTS+'/drive'+width+'.png'});
      }
    }
    const held=await page.evaluate(()=>{
      const {input,toggleCar}=window.__G;
      const press=(id,pointerId,type='pointerdown')=>document.getElementById(id).dispatchEvent(new PointerEvent(type,{pointerId}));
      press('driveLeft',1);
      press('gas',2);
      const slide=(from,to,id)=>{
        const r=document.getElementById(to).getBoundingClientRect();
        document.getElementById(from).dispatchEvent(new PointerEvent('pointermove',{pointerId:id,clientX:r.x+r.width/2,clientY:r.y+r.height/2}));
      };
      slide('gas','brake',2);
      const slid=input.held('b') && !input.held('f') && input.held('l');
      slide('gas','gas',2);
      const both=slid && input.held('l') && input.held('f');
      press('driveLeft',1,'pointercancel');
      const gasOnly=!input.held('l') && input.held('f');
      press('driveRight',3);
      press('brake',4);
      const rightBrake=input.held('r') && input.held('b');
      toggleCar(true);
      window.stepFrame();
      return [both,gasOnly,rightBrake,!input.held('r') && !input.held('f') && !input.held('b'),!!document.querySelector('#stick').offsetWidth];
    });
    assert.deepEqual(held,[true,true,true,true,true]);
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
})()
