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
    console.log({result,rotated});
    assert.deepEqual(rotated,{size:[740,360,740/360],writes:2});
    assert.deepEqual(errors,[]);
    assert.deepEqual(result.initial,[360,640,360/640]);
    assert.equal(result.writes,0);
  } finally { await browser.close(); }
})();
