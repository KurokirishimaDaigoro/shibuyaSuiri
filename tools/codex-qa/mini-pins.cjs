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
      document.body.classList.add("touch");
      const hud = new HUD(new World(data));
      const cv=hud.mini, g=hud.mg;
      const st={x:0,z:0,heading:Math.PI,camYaw:0,marks:[]};
      window.showPins = () => {
        hud.pins=[{x:0,z:-510,n:1},{x:450,z:-190,n:2},{x:-110,z:74,n:3}];
        hud.drawMini({...st,inCar:true,kmh:100});
        return cv.toDataURL();
      };
      window.checkDrive = () => {
        const labels=[];
        let fontPx;
        const text=g.fillText.bind(g);
        g.fillText=(s,x,y,...args)=>{
          if (/^[0-9]+$/.test(s)) {
            const t=g.getTransform();
            fontPx=parseFloat(g.font.match(/[0-9.]+px/)[0])*Math.hypot(t.a,t.b)*cv.clientWidth/cv.width;
            labels.push(t.transformPoint({x,y}));
          }
          text(s,x,y,...args);
        };
        const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
        hud.pins=[1,2,3].map(n=>({x:0,z:-300-n*50,n}));
        hud.drawMini(st);
        const separation=Math.min(gap(labels[0],labels[1]),gap(labels[1],labels[2]),gap(labels[0],labels[2]));
        labels.length=0;
        hud.pins=[{x:0,z:0,n:1}];
        for(let i=200;i>=10;i--) hud.drawMini({...st,z:i*.8/hud.mapK});
        const jump=Math.max(...labels.slice(1).map((p,i)=>gap(p,labels[i])));
        const playerGap=Math.min(...labels.map(p=>gap(p,{x:200,y:200})));
        return {separation,jump,playerGap,fontPx};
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
    await page.addStyleTag({content:"#mini{display:block!important;width:112px!important} #bl{display:block!important}"});
    await page.addScriptTag({content:source.outputFiles[0].text});
    if(process.env.SHOT) fs.writeFileSync(process.env.SHOT,Buffer.from((await page.evaluate(()=>showPins())).split(',')[1],'base64'));
    const stats=await page.evaluate(()=>measurePins());
    console.table(stats);
    const drive=await page.evaluate(()=>checkDrive());
    console.log(drive);
    assert.ok(drive.fontPx>=8);
    assert.ok(drive.separation>=30 && drive.jump<=3 && drive.playerGap>=24);
    for(const s of stats) assert.ok(s.min >= s.max*.85 && s.min>0, '方角でピンが欠ける '+s.kmh);
  } finally {await browser.close();}
})();
