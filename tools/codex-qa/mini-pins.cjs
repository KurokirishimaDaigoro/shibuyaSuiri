// Inspect the real clipped canvas at walking and driving zoom levels.
const {chromium} = require('playwright');
const {buildSync} = require('esbuild');
const fs = require('node:fs');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM});
  try {
    const page = await browser.newPage();
    const source = buildSync({bundle:true,write:false,stdin:{resolveDir:process.cwd(),contents:`
      import { HUD } from './src/hud.js';
      import { World } from './src/world.js';
      import data from './data/shibuya.json';
      const hud = new HUD(new World(data));
      const cv=hud.mini, g=hud.mg;
      const st={x:0,z:0,heading:Math.PI,camYaw:0,marks:[]};
      window.showPins = () => {
        hud.pins=[{x:0,z:-510,n:1},{x:450,z:-190,n:2},{x:-110,z:74,n:3}];
        hud.drawMini({...st,inCar:true,kmh:100});
        return cv.toDataURL();
      };
      window.measurePins = () => {
        const stats=[];
        for(const kmh of [null,0,100]){
          const counts=[];
          for(let i=0;i<16;i++){
            hud.pins=[{x:0,z:-510,n:1}];
            hud.drawMini({...st,inCar:kmh!==null,kmh,camYaw:i*Math.PI/8});
            const data=g.getImageData(0,0,cv.width,cv.height).data;
            let count=0;
            for(let p=0;p<data.length;p+=4){
              if(data[p]===199 && data[p+1]===125 && data[p+2]===255) count++;
            }
            counts.push(count);
          }
          stats.push({kmh,min:Math.min(...counts),max:Math.max(...counts)});
        }
        return stats;
      };
    `}});
    const html=fs.readFileSync('index.html','utf8').replace(/<script[^>]*>[\s\S]*?<\/script>|<link[^>]+>/gi,'');
    await page.setContent(html);
    await page.addScriptTag({content:source.outputFiles[0].text});
    if(process.env.SHOT) fs.writeFileSync(process.env.SHOT,Buffer.from((await page.evaluate(()=>showPins())).split(',')[1],'base64'));
    const stats=await page.evaluate(()=>measurePins());
    console.table(stats);
    for(const s of stats) assert.ok(s.min >= s.max*.85 && s.min>0, '方角でピンが欠ける '+s.kmh);
  } finally {await browser.close();}
})();
