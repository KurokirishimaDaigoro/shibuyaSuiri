// Compare end circles alone with end circles plus side checks on the same map.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--enable-unsafe-swiftshader']});
  try {
    const page=await browser.newPage({viewport:{width:640,height:360},hasTouch:true});
    await page.goto(process.env.BASE_URL||'http://127.0.0.1:8130/');
    await page.waitForFunction(()=>window.__G,null,{polling:200,timeout:180000});
    const result=await page.evaluate(()=>{
      const {world:w,driver,traffic}=window.__G;
      const bus=traffic.cars.find(c=>c.type==='bus');
      const under=w.underpasses;
      const samples=under.flatMap(b=>b.pil.map(([x,z])=>[x-bus.wid/2,z,0,1]));
      const roads=[];
      for(const e of w.edges) if(e.drive){
        for(let s=0;s<e.len;s+=5){
          const {x,z,dx,dz}=w.edgePoint(e,s,{});
          roads.push([x,z,dx,dz]);
        }
      }
      function count(points){
        let hits=0;
        for(const [x,z,fx,fz] of points) if(driver.resolveWalls(x,z,bus,fx,fz).hit) hits++;
        return hits;
      }
      const rows=[false,true].map(active=>({active,times:[]}));
      const off=[], extra=[];
      try {
        for(let i=0;i<16;i++){
          for(const row of i%2 ? [rows[1],rows[0]] : rows){
            w.underpasses=row.active?under:off;
            row.pillars=count(samples);
            const start=performance.now();
            row.roadHits=count(roads);
            if(i>=5) row.times.push(performance.now()-start);
          }
        }
        for(const row of rows){
          row.medianMs=row.times.sort((a,b)=>a-b)[5];
          delete row.times;
        }
        w.underpasses=off;
        const clear=roads.filter(p=>!count([p]));
        w.underpasses=under;
        for(const p of clear) if(count([p])) extra.push(p);
      } finally {w.underpasses=under;}
      return {pillars:samples.length,roadSamples:roads.length,rows,extra};
    });
    console.log(JSON.stringify(result));
    assert.ok(result.pillars>0);
    assert.equal(result.rows[1].pillars,result.pillars);
  } finally {await browser.close();}
})();
