// Exercise the settings UI and Web Audio without waiting for WebGL.
const {chromium}=require('playwright');
const {buildSync}=require('esbuild');
const fs=require('node:fs');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
  const page=await browser.newPage();
  const html=fs.readFileSync('index.html','utf8').replace(/<script[^>]*>[\s\S]*?<\/script>|<link[^>]+>/gi,'');
  const js=buildSync({bundle:true,write:false,stdin:{resolveDir:process.cwd(),contents:`
    import {readSettings,mountSettings} from './src/quality.js';
    import {Sound} from './src/sound.js';
    document.querySelector('#loading')?.remove();
    const sound=window.sound=new Sound();
    document.body.classList.add('title');
    mountSettings(readSettings(()=>localStorage,false),p=>window.current=p,sound,()=>{});
    document.querySelector('#qualityOpen').addEventListener('click',()=>sound.start());
  `}}).outputFiles[0].text;
  await page.route('http://localhost/**',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.goto('http://localhost/');
  await page.addScriptTag({content:js});
  await page.click('#qualityOpen');
  for(const [width,height] of [[1280,720],[390,844],[568,320],[320,568]]){
    await page.setViewportSize({width,height});
    assert.ok(await page.evaluate(()=>{
      const d=document.querySelector('#quality'), r=d.getBoundingClientRect();
      return r.top>=0 && r.bottom<=innerHeight && d.scrollWidth<=d.clientWidth;
    }));
    assert.ok(await page.evaluate(()=>document.querySelector("#quality footer button").getBoundingClientRect().bottom<=document.querySelector("#quality").getBoundingClientRect().bottom),"閉じるボタンの見切れ");
    if(process.env.SHOTS) await page.screenshot({path:process.env.SHOTS+'/ui-'+width+'.png'});
  }
  await page.click('[data-mode=low]');
  await page.locator('[name=resolution]').press('ArrowRight');
  await page.locator('[name=volume]').press('Home');
  await page.waitForFunction(()=>sound.master.gain.value<.0001);
  assert.equal(await page.evaluate(()=>current.resolution),60);
  await page.click('[data-mode=high]');
  await page.click('[data-mode=custom]');
  await page.keyboard.press('Escape');
  await page.waitForSelector('dialog:not([open])',{state:'attached'});
  await page.reload();
  await page.addScriptTag({content:js});
  assert.deepEqual(await page.evaluate(()=>[current.resolution,sound.volume,current.reflection]),[60,0,false]);
  console.log('4 layouts, custom switch, mute, Escape, reload OK');
 }finally{await browser.close();}
})();
