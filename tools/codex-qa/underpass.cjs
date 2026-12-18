// Run against dist on 8130 or a candidate build via BASE_URL.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--enable-unsafe-swiftshader']});
  try {
    const page=await browser.newPage({viewport:{width:640,height:360},hasTouch:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      const raf=requestAnimationFrame.bind(window);
      window.requestAnimationFrame=cb=>window.__G?(window.stepFrame=cb,0):raf(cb);
      window.calls=0;
      for(const key of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
        const p=WebGL2RenderingContext.prototype, draw=p[key];
        p[key]=function(...args){window.calls++;return draw.apply(this,args);};
      }
    });
    await page.goto(process.env.BASE_URL||'http://127.0.0.1:8130/');
    await page.waitForFunction(()=>window.__G,null,{polling:200,timeout:180000});
    const result=await page.evaluate(()=>{
      document.querySelector('#tgo').click();
      document.querySelector('#tFree').click();
      const {world:w}=window.__G;
      const points=[], point={}, out={};
      for(const e of w.edges){
        if(e.elev || !(e.drive || ['footway','pedestrian','steps','path','cycleway'].includes(e.cls))) continue;
        for(let s=0;s<e.len;s+=1){
          const {x,z}=w.edgePoint(e,s,point);
          points.push([x,z,e.drive?1:.35]);
        }
      }
      function scan(){
        let car=0,walk=0;
        for(const [x,z,r] of points){
          w.collide(x,z,r,out);
          if(out.hit) r===1?car++:walk++;
        }
        return {car,walk};
      }
      const blocked=scan(), times=[];
      for(let i=0;i<7;i++){
        const start=performance.now();
        scan();
        times.push(performance.now()-start);
      }
      const under=w.underpasses||[];
      let pillars=0, missed=0, centers=0;
      for(const b of under) for(const [x,z] of b.pil){
        pillars++;
        if(!w.collide(x+.1,z,.35,out).hit) missed++;
        if(!w.collide(x,z,.35,out).hit) centers++;
      }
      window.stepFrame();
      window.calls=0;
      window.stepFrame();
      return {points:points.length,blocked,medianMs:times.sort((a,b)=>a-b)[3],under:under.length,
        pillars,missed,centers,calls:window.calls};
    });
    console.log(JSON.stringify(result));
    assert.deepEqual(errors,[]);
    assert.ok(result.points>0 && result.calls>0);
    if(result.under) { assert.equal(result.missed,0); assert.equal(result.centers,0); }
  } finally {await browser.close();}
})();
