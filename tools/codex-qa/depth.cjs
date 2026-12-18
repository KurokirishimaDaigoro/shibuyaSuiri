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
      const upload=proto.bufferSubData;
      window.uploads=new Map();
      proto.bufferSubData=function(target,dst,data,start,count){
        const bytes=(count || (data.length-(start||0)))*data.BYTES_PER_ELEMENT;
        window.uploads.set(data,(window.uploads.get(data)||0)+bytes);
        return upload.apply(this,arguments);
      };
      const draw=proto.drawArraysInstanced;
      window.batches=[];
      proto.drawArraysInstanced=function(mode,first,size,count){
        window.batches.push([size,count]);
        return draw.call(this,mode,first,size,count);
      };
      const indexed=proto.drawElementsInstanced;
      proto.drawElementsInstanced=function(mode,size,type,offset,count){
        window.batches.push([size,count]);
        return indexed.call(this,mode,size,type,offset,count);
      };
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
      window.batches.length=0;
      window.uploads.clear();
      stepFrame();
      const t=window.__G.traffic;
      const sizes=new Set(Object.values(t.meshes).map(m=>m.geometry.index?.count ?? m.geometry.attributes.position.count));
      const batches=window.batches.filter(([size])=>sizes.has(size));
      const bytes=a=>window.uploads.get(a.array)||0;
      const meshes=Object.values(t.meshes);
      const matrices=meshes.reduce((n,m)=>n+bytes(m.instanceMatrix),0);
      const states=meshes.reduce((n,m)=>n+bytes(m.geometry.attributes.aSt),0);
      return {depth:window.depth,batches,total:t.cars.length,matrices,states,
        submitted:Object.values(t.meshes).reduce((n,m)=>n+m.count,0),
        triangles:batches.reduce((n,[size,count])=>n+size*count/3,0)};
    });
    console.log(JSON.stringify(result));
    if(process.env.SHOTS) await page.screenshot({path:process.env.SHOTS+'/drive-scene.png',timeout:120000});
    assert.deepEqual(errors,[]);
    assert.ok(result.triangles>0);
    assert.equal(result.matrices,result.submitted*16*4);
    assert.ok(result.states<=result.submitted*4*4);
    assert.equal(result.depth.filter(([w,h])=>w===640 && h===360).length,1);
  } finally {await browser.close();}
})();
