// 渋谷クロのプレイ確認（Claude用の手動シナリオ。正式な自動テストはCodex担当）
// 使い方: node tools/crime.js [scenario...]
const { chromium } = require('playwright');
const sc = process.argv.slice(2);
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const pg = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = [];
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.goto('http://localhost:8123/index.html'); await pg.waitForFunction(() => window.__G, null, { timeout: 240000 }); await pg.waitForTimeout(1500);
  const shot = async (n) => { await pg.screenshot({ path: `shots/k_${n}.png` }); };
  const ev = (f, a) => pg.evaluate(f, a);
  const step = async (ms) => pg.waitForTimeout(ms);
  if (sc.includes('title')) await shot('title');
  // クロとして開始
  const side = sc.includes('shiro') ? 'shiro' : 'kuro';
  await pg.click(`#tSide button[data-v=${side}]`); await pg.click('#tChars button[data-i="10"]'); await pg.click('#tStart');
  await step(900); if (sc.includes('reveal')) await shot('reveal_' + side);
  await step(3500); await shot('start_' + side);
  const info = await ev(() => { const g = __G.game, P = g.player; return { role: P.role, name: P.name, grudge: P.grudge && P.grudge.name, npcs: g.all.length, sites: g.sites.map(s => [s.name, Math.round(s.x), Math.round(s.z)]), bus: [Math.round(g.bus.x), Math.round(g.bus.z)] }; });
  console.log(JSON.stringify(info));
  if (sc.includes('kill') && side === 'kuro') {
    // 恨みの相手の背後へ移動して刺す
    await ev(() => { const g = __G.game, P = g.player, t = P.grudge; P.x = t.x - Math.sin(t.h) * 1.1; P.z = t.z - Math.cos(t.h) * 1.1; P.h = t.h; P.weapon = 'knife'; __G.setYaw(t.h + Math.PI, .3, 3.6); t.ai.st = 'idle'; t.ai.path = null; t.ai.t = 99; });
    await step(400); await shot('behind');
    await ev(() => { __G.input.press('attack'); }); await step(120); await shot('stab');
    await step(1500); await shot('after_stab');
    console.log(JSON.stringify(await ev(() => { const g = __G.game, P = g.player; return { grudgeDone: P.grudgeDone, tdead: P.grudge.dead, stars: g.police.stars(P), bodies: g.bodies.length, watch: g.watch }; })));
  }
  if (sc.includes('gun')) {
    await ev(() => { const g = __G.game, P = g.player; P.hasGun = true; P.mag = 12; P.ammo = 36; P.weapon = 'gun'; __G.input.aim = true; });
    await step(600); await shot('aim');
    for (let i = 0; i < 4; i++) { await ev(() => __G.input.press('attack')); await step(i === 1 ? 30 : 220); if (i === 1) await shot('fire'); }
    await ev(() => { __G.input.aim = false; }); await step(2500); await shot('after_fire');
    console.log(JSON.stringify(await ev(() => { const g = __G.game, P = g.player; return { stars: g.police.stars(P), drones: g.police.drones.filter(d => d.active).length, robots: g.police.robots.filter(r => r.active).length, mag: P.mag }; })));
    await ev(() => __G.simulate(8)); await step(1500); await shot('police');
    await ev(() => { const g = __G.game, P = g.player, d = g.police.drones.find(d => d.active); if (d) __G.setYaw(Math.atan2(P.x - d.x, P.z - d.z) + Math.PI, .05, 6); }); await step(1500); await shot('drone');
    await ev(() => { const g = __G.game, P = g.player, r = g.police.robots.find(r => r.active && !r.dead); if (r) { r.x = P.x + 6; r.z = P.z + 2; __G.setYaw(Math.atan2(P.x - r.x, P.z - r.z) + Math.PI, .15, 5); } }); await step(2500); await shot('robot');
    console.log(JSON.stringify(await ev(() => { const g = __G.game, P = g.player; return { stars: g.police.stars(P), drones: g.police.drones.filter(d => d.active).map(d => [Math.round(d.x - P.x), Math.round(d.z - P.z), d.sees]), robots: g.police.robots.filter(r => r.active).map(r => [Math.round(r.x - P.x), Math.round(r.z - P.z), r.sees]), hp: Math.round(P.hp) }; })));
  }
  if (sc.includes('chars')) {
    await ev(() => { const g = __G.game, P = g.player; const hs = g.all.filter(h => !h.isPlayer && !h.dead).slice(0, 6); hs.forEach((h, i) => { h.x = P.x + (i - 2.5) * 1.3; h.z = P.z - 4; h.h = 0; h.ai.t = 99; h.ai.st = 'idle'; h.ai.path = null; }); __G.setYaw(Math.PI, .12, 7); });
    await step(2500); await shot('chars');
  }
  if (sc.includes('meet')) {
    await ev(() => { const g = __G.game; const v = g.all.find(h => !h.isPlayer && h.role === 'shiro'); g.combat.damage(v, 999, g.all.find(h => h.role === 'kuro' && !h.isPlayer), { weapon: 'knife' }); g.meetCd = 0; const r = g.all.find(h => !h.isPlayer && !h.dead && h.role === 'shiro'); g.startMeeting(r, g.bodies[g.bodies.length - 1]); });
    await step(5000); await shot('meeting');
    await step(20000); await shot('meeting_result');
    await step(5000);
    console.log(JSON.stringify(await ev(() => { const g = __G.game; return { meeting: !!g.meeting, gone: g.all.filter(h => h.gone).map(h => [h.s, h.role, h.gone]) }; })));
  }
  if (sc.includes('sim')) {
    // しばらく放置して、AIが何をするか見る
    for (let i = 0; i < 6; i++) {
      await step(10000);
      console.log(JSON.stringify(await ev(() => { const g = __G.game; return { t: Math.round(g.elapsed), sites: g.sites.map(s => s.broken ? Math.round(s.prog * 100) : 'OK').join(','), st: g.all.filter(h => !h.isPlayer).map(h => h.s + ':' + (h.dead ? 'dead' : h.gone || h.ai.st)).join(' '), ended: g.ended, meeting: !!g.meeting }; })));
    }
    await shot('sim');
  }
  console.log('errors', JSON.stringify(errs.slice(0, 8)));
  await b.close();
})();
