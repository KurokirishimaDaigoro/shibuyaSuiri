// Measure storage requests in the real two-pass scene + post-processing path.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--enable-unsafe-swiftshader']});
  try {
    const page=await browser.newPage({viewport:{width:640,height:360},hasTouch:true,deviceScaleFactor:1});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      const proto=WebGL2RenderingContext.prototype;
      const storage=proto.renderbufferStorage;
      window.depth=[];
      proto.renderbufferStorage=function(target,format,w,h){
        storage.call(this,target,format,w,h);
        const bits=this.getRenderbufferParameter(target,this.RENDERBUFFER_DEPTH_SIZE);
        if(bits) window.depth.push([w,h,bits]);
      };
      const raf=requestAnimationFrame.bind(window);
      window.requestAnimationFrame=cb=>window.__G?(window.stepFrame=cb,0):raf(cb);
    });
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8130/');
    await page.waitForFunction(()=>window.__G,null,{polling:200,timeout:180000});
    const result=await page.evaluate(()=>{
      document.querySelector('#tgo').click();
      document.querySelector('#tFree').click();
      stepFrame();
      stepFrame();
      return window.depth;
    });
    console.log(JSON.stringify(result));
    assert.deepEqual(errors,[]);
    assert.equal(result.filter(([w,h])=>w===640 && h===360).length,1);
  } finally {await browser.close();}
})();
