const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--enable-unsafe-swiftshader']});
  try {
    const page=await browser.newPage({viewport:{width:640,height:360},hasTouch:true});
    await page.addInitScript(()=>{
      const raf=requestAnimationFrame.bind(window);
      window.requestAnimationFrame=cb=>window.__G?(window.stepFrame=cb,0):raf(cb);
    });
    await page.goto(process.env.BASE_URL||'http://127.0.0.1:8130/');
    await page.waitForFunction(()=>window.__G,null,{polling:200,timeout:180000});
    const result=await page.evaluate(()=>{
      document.querySelector('#tgo').click();
      document.querySelector('#tFree').click();
      window.stepFrame();
      const {crowd}=window.__G;
      const {mesh}=crowd, g=mesh.geometry;
      return {total:crowd.N,visible:crowd.peds.filter(p=>Math.hypot(p.rx-window.__G.player.x,p.rz-window.__G.player.z)<170).length,
        submitted:mesh.count,triangles:(g.index?.count??g.attributes.position.count)*mesh.count/3};
    });
    console.log(result);
    if(process.env.SHOTS) await page.screenshot({path:process.env.SHOTS+'/crowd.png',timeout:120000});
    assert.equal(result.visible,result.submitted);
  } finally {await browser.close();}
})();
