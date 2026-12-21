// Run against dist on port 8130. Synchronous readback includes GPU completion.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
 const p=await b.newPage({viewport:{width:1280,height:720}});
 p.on('pageerror',console.error);
 p.on('console',m=>{if(m.type()==='error') console.error(m.text().slice(0,500));});
 await p.addInitScript(()=>{
   const raf=window.requestAnimationFrame.bind(window);
   window.requestAnimationFrame=f=>{if(window.__G&&!window.step){window.step=f;return 0;}return raf(f)};
 });
 await p.goto(process.env.BASE_URL||'http://127.0.0.1:8130/');
 await p.waitForFunction(()=>window.step&&document.querySelector('#qualityOpen'),null,{polling:200,timeout:120000});
 await p.evaluate(()=>document.querySelector('#qualityOpen').click());
 if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/settings.png'});
 const results=[];
 const cdp=await p.context().newCDPSession(p);
 for(const mode of ['low','medium','high','custom']){
 const r=await p.evaluate(mode=>{
   const q=s=>document.querySelector(s);
   q('[data-mode='+mode+']').click();
   if(mode==='custom'){
     const el=q('[name=resolution]');el.value=45;el.dispatchEvent(new Event('input',{bubbles:true}));
   }
   const gl=q('#app canvas').getContext('webgl2'), pixel=new Uint8Array(4);
   const samples=[];
   for(let i=0;i<5;i++){
     const start=performance.now(), f=window.step;
     window.step=null;f(start);
     gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
     if(i) samples.push(performance.now()-start);
   }
   const ms=samples.reduce((a,b)=>a+b)/samples.length;
   return {mode,width:gl.drawingBufferWidth,far:__G.camera.far,ms,fps:1000/ms,samples};
 },mode);
 await cdp.send('HeapProfiler.collectGarbage');
 r.heap=(await cdp.send('Runtime.getHeapUsage')).usedSize;
 results.push(r); console.log(JSON.stringify(r));
 }
 assert.ok(results[0].width<results[1].width&&results[1].width<results[2].width);
 assert.equal(results[3].width,576);
 }finally{await b.close()}
})();
