const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const pg = await b.newPage({ viewport: { width: 960, height: 540 } }); const errs = [];
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.goto('http://localhost:8123/index.html'); await pg.waitForFunction(() => window.__G, null, { timeout: 240000 }); await pg.waitForTimeout(2000);
  const p0 = await pg.evaluate(() => [__G.player.x, __G.player.z]);
  await pg.keyboard.down('w'); await pg.keyboard.down('Shift'); await pg.waitForTimeout(2000);
  const sp = await pg.evaluate(() => __G.player.speed); await pg.keyboard.up('Shift'); await pg.keyboard.up('w');
  const p1 = await pg.evaluate(() => [__G.player.x, __G.player.z]);
  // 乗車→運転→降車
  await pg.evaluate(() => { const G = __G; const c = G.traffic.cars.find(c => c.type === 'taxi'); G.player.x = c.rx + 1.5; G.player.z = c.rz; });
  await pg.waitForTimeout(300); await pg.keyboard.press('e'); await pg.waitForTimeout(300);
  const inCar = await pg.evaluate(() => !!__G.driver.car);
  await pg.keyboard.down('w'); await pg.waitForTimeout(2500); const v = await pg.evaluate(() => __G.driver.v * 3.6); await pg.keyboard.up('w');
  await pg.keyboard.press('e'); await pg.waitForTimeout(300); const out = await pg.evaluate(() => !__G.driver.car && __G.player.root.visible);
  const counts = await pg.evaluate(() => ({ cars: __G.traffic.cars.length, peds: __G.crowd.peds.length, bld: __G.world.buildings.length, signals: __G.world.signals.length, lamps: __G.world.lamps.length }));
  console.log(JSON.stringify({ walkedMeters: Math.hypot(p1[0] - p0[0], p1[1] - p0[1]).toFixed(1), runSpeed: sp.toFixed(1), inCar, kmh: v.toFixed(0), exited: out, counts, errs }));
  await b.close();
})();
