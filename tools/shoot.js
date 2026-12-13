// 自動プレイ＆撮影: node tools/shoot.js <出力接頭辞> <シナリオ...>
const { chromium } = require('playwright');
const pre = process.argv[2] || 'shots/s'; const scen = process.argv.slice(3);
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; pg.on('pageerror', e => errs.push('PAGE ' + e.message)); pg.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ' ' + m.text().slice(0, 300)); });
  await pg.goto('http://localhost:8123/index.html');
  await pg.waitForFunction(() => window.__G, null, { timeout: 240000 });
  await pg.waitForTimeout(3000);
  const run = async (name, js, wait = 2500, keys) => {
    if (js) await pg.evaluate(js);
    if (keys) { for (const k of keys.split(',')) await pg.keyboard.down(k); }
    await pg.waitForTimeout(wait);
    if (keys) { for (const k of keys.split(',')) await pg.keyboard.up(k); }
    await pg.screenshot({ path: `${pre}_${name}.png` });
    console.log('shot', name);
  };
  const S = {
    start: () => run('start', null, 1500),
    scramble: () => run('scramble', `__G.player.x=-30;__G.player.z=-28;__G.player.h=2.3;__G.setYaw(2.3+Math.PI-0.0,0.35,9)`, 3000),
    street: () => run('street', `__G.player.x=-150;__G.player.z=-90;__G.player.h=0;__G.setYaw(Math.PI*0.75,0.12,4)`, 3000),
    aerial: () => run('aerial', `__G.player.x=-5;__G.player.z=8;__G.setYaw(Math.PI*0.8,0.75,14)`, 3000),
    drive: async () => { await pg.evaluate(`(()=>{const G=__G;const c=G.traffic.cars.filter(c=>c.type==='sedan').sort((a,b)=>Math.hypot(a.rx,a.rz)-Math.hypot(b.rx,b.rz))[0];G.player.x=c.rx+2;G.player.z=c.rz;G.toggleCar();G.setYaw(c.h+Math.PI,0.2,7.5);})()`); await run('drive', null, 3500, 'w'); },
    fp: () => run('fp', `__G.setFP(true)`, 2500, 'w'),
    day: () => run('day', `__G.setFP(false);__G.env.hour=13`, 3000),
    top: () => run('top', `__G.player.x=0;__G.player.z=0;__G.env.hour=13;__G.setYaw(0.3,1.45,45)`, 3000),
    topn: () => run('topn', `__G.player.x=0;__G.player.z=0;__G.env.hour=23;__G.setYaw(0.3,1.45,45)`, 3000),
    crowd: () => run('crowd', `__G.map(false);__G.env.hour=23.3;(()=>{const G=__G;if(G.driver.car)G.toggleCar();G.player.x=-60;G.player.z=-40;G.player.h=1.2;G.setYaw(1.2+Math.PI+0.5,0.08,3.2);})()`, 2500),
    corner: () => run('corner', `__G.map(false);__G.env.hour=23.3;(()=>{const G=__G;if(G.driver.car)G.toggleCar();const sg=G.world.signals.find(s=>s.scramble);const c=sg.corners[1];const dx=sg.x-c[0],dz=sg.z-c[1],l=Math.hypot(dx,dz);G.player.x=c[0]-dx/l*7;G.player.z=c[1]-dz/l*7;G.player.h=Math.atan2(dx,dz);G.setYaw(G.player.h+Math.PI+0.35,0.12,4.2);})()`, 2500),
    run: () => run('run', `__G.player.x=-120;__G.player.z=-75;__G.player.h=-2.1;__G.setYaw(-2.1+Math.PI,0.2,4.6)`, 1500, 'w,Shift'),
    map: () => run('map', `__G.map(true)`, 1200),
    win: async () => { await pg.evaluate(`__G.map(false);__G.setFP(false);__G.env.hour=23`); await pg.waitForFunction(() => __G.mission.state === 'active', null, { timeout: 60000 }); await pg.waitForTimeout(1500); await pg.screenshot({ path: `${pre}_chase.png` }); await pg.evaluate(`(()=>{const G=__G,c=G.mission.car,d=G.driver.car;if(d){d.x=c.rx-Math.sin(c.rh)*6;d.z=c.rz-Math.cos(c.rh)*6;d.h=c.rh;}else{G.player.x=c.rx+2;G.player.z=c.rz;}G.setYaw(c.rh+Math.PI,0.25,8);})()`); await run('win', null, 900); },
    mission: async () => { await pg.evaluate(`__G.map(false)`); await pg.waitForTimeout(6000); await run('mission', `(()=>{const G=__G;const m=G.mission;if(m.car){const c=G.driver.car||null;}})()`, 500); },
  };
  for (const s of scen) { try { await S[s](); } catch (e) { console.log('ERR', s, e.message); } }
  const st = await pg.evaluate(() => ({ calls: __G.stats().calls, tris: __G.stats().triangles, fps: document.querySelector('#fps').textContent }));
  console.log(JSON.stringify(st)); console.log('errors', errs.slice(0, 15).join('\n'));
  await b.close();
})();
