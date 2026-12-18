// Rotate during the asynchronous map load, before the game starts its render loop.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--enable-unsafe-swiftshader']});
  try {
    const page=await browser.newPage({viewport:{width:640,height:360},hasTouch:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      const timer=window.setTimeout.bind(window);
      window.setTimeout=(fn,delay,...args)=>{
        if(delay===0 && document.querySelector('#app canvas') && !window.resumeLoad){
          window.resumeLoad=()=>timer(fn,0,...args);
          window.setTimeout=timer;
          return 0;
        }
        return timer(fn,delay,...args);
      };
      const raf=requestAnimationFrame.bind(window);
      window.requestAnimationFrame=cb=>window.__G?(window.stepFrame=cb,0):raf(cb);
    });
    await page.goto(process.env.BASE_URL||'http://127.0.0.1:8130/');
    await page.waitForFunction(()=>!!window.resumeLoad,null,{polling:100,timeout:120000});
    await page.setViewportSize({width:360,height:640});
    await page.evaluate(async()=>{
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      // Isolate resize writes from the automatic resolution reduction on slow GPUs.
      performance.now=()=>1000;
      window.resumeLoad();
    });
    await page.waitForFunction(()=>!!window.__G,null,{polling:200,timeout:180000});
    const result=await page.evaluate(()=>{
      const c=document.querySelector('#app canvas');
      const initial=[c.width,c.height,window.__G.camera.aspect];
      const observer=new MutationObserver(()=>{});
      observer.observe(c,{attributes:true,attributeFilter:['width','height']});
      for(let i=0;i<10;i++) dispatchEvent(new Event('resize'));
      window.stepFrame();
      const writes=observer.takeRecords().length;
      observer.disconnect();
      return {initial,writes};
    });
    // Reproduce browsers where rotation delivers no pointercancel.
    const held=await page.evaluate(()=>{
      const zone=document.querySelector('#szone');
      for(const [type,y] of [['pointerdown',510],['pointermove',454]]){
        zone.dispatchEvent(new PointerEvent(type,{pointerType:'touch',pointerId:42,clientX:90,clientY:y}));
      }
      return window.__G.stick.y;
    });
    assert.equal(held,1);
    await page.setViewportSize({width:740,height:360});
    const rotated=await page.evaluate(()=>{
      const c=document.querySelector('#app canvas');
      const observer=new MutationObserver(()=>{});
      observer.observe(c,{attributes:true,attributeFilter:['width','height']});
      for(let i=0;i<10;i++) dispatchEvent(new Event('resize'));
      window.stepFrame();
      const writes=observer.takeRecords().length;
      observer.disconnect();
      return {size:[c.width,c.height,window.__G.camera.aspect],writes};
    });
    const stick=await page.evaluate(()=>{
      const {x,y,id}=window.__G.stick;
      return {x,y,id};
    });
    console.log({result,rotated,stick});
    assert.deepEqual(stick,{x:0,y:0,id:null});
    assert.deepEqual(rotated,{size:[740,360,740/360],writes:2});
    // Hold both driving controls across a same-orientation resize, then rotate.
    await page.evaluate(()=>{
      for(const [id,pointerId] of [['gas',43],['driveLeft',44]]){
        document.getElementById(id).dispatchEvent(new PointerEvent('pointerdown',{pointerType:'touch',pointerId}));
      }
    });
    const driveState=()=>page.evaluate(()=>{
      dispatchEvent(new Event('resize'));
      const {input}=window.__G;
      return [input.held('f'),input.held('l'),document.querySelectorAll('#gas.down,#driveLeft.down').length];
    });
    await page.setViewportSize({width:700,height:360});
    assert.deepEqual(await driveState(),[true,true,2]);
    await page.setViewportSize({width:360,height:700});
    assert.deepEqual(await driveState(),[false,false,0]);
    assert.deepEqual(errors,[]);
    assert.deepEqual(result.initial,[360,640,360/640]);
    assert.equal(result.writes,0);
  } finally { await browser.close(); }
})();
