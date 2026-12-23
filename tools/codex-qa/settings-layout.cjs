const {chromium}=require('playwright');
const {buildSync}=require('esbuild');
const fs=require('node:fs');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
  const p=await b.newPage({hasTouch:true});
  const html=fs.readFileSync('index.html','utf8').replace(/<script[^>]*>[\s\S]*?<\/script>|<link[^>]+>/gi,'');
  await p.setContent(html);
  await p.addScriptTag({content:buildSync({bundle:true,write:false,stdin:{resolveDir:process.cwd(),contents:`
    import {Settings} from './src/settings.js';
    document.body.className='touch crime';
    document.querySelector('#loading')?.remove();
    document.querySelector('#touch').hidden=false;
    const s=window.settings=new Settings();
    s.mount(document.querySelector('#settings'));
    document.querySelector('#bSettings').onclick=()=>s.open();
  `}}).outputFiles[0].text});
  const failures=[];
  for(const [width,height] of [[390,844],[320,568],[568,320],[844,390],[1280,720]]){
    await p.setViewportSize({width,height});
    const ok=await p.evaluate(()=>{
      const gear=document.querySelector('#bSettings').getBoundingClientRect();
      const clear=[...document.querySelectorAll('#mini,#tbar button:not(#bSettings)')].every(el=>{
        const r=el.getBoundingClientRect();
        return r.right<=gear.left || r.left>=gear.right || r.top>=gear.bottom || r.bottom<=gear.top;
      });
      settings.open();
      const sp=document.querySelector('#settings .sp');
      return [clear,gear.width>=40 && gear.left>=0,sp.scrollTop===0,sp.scrollWidth<=sp.clientWidth];
    });
    console.log(width,ok);
    if(!ok.every(Boolean))failures.push(width);
    if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/'+width+'.png'});
    await p.evaluate(()=>settings.close());
  }
  assert.deepEqual(failures,[]);
 }finally{await b.close()}
})();
