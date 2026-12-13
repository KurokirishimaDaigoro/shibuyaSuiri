// スマホ（横向き）を模して、スティック・ボタンを合成ポインターイベントで操作する
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.goto('http://localhost:8123/index.html'); await pg.waitForFunction(() => window.__G, null, { timeout: 240000 }); await pg.waitForTimeout(2500);
  await pg.screenshot({ path: 'shots/m_guide.png' });
  await pg.tap('#tgo'); await pg.waitForTimeout(800);
  const ev = (sel, type, x, y, id = 7) => pg.evaluate(([sel, type, x, y, id]) => { document.querySelector(sel).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true })); }, [sel, type, x, y, id]);
  const p0 = await pg.evaluate(() => [__G.player.x, __G.player.z, __G.TOUCH]);
  await ev('#szone', 'pointerdown', 120, 280); await ev('#szone', 'pointermove', 120, 200); // 上へ大きく倒す＝走る
  await pg.waitForTimeout(2500);
  const st = await pg.evaluate(() => ({ stick: [__G.stick.x, __G.stick.y], speed: __G.player.speed }));
  await pg.screenshot({ path: 'shots/m_run.png' });
  await ev('#szone', 'pointerup', 120, 200);
  const p1 = await pg.evaluate(() => [__G.player.x, __G.player.z]);
  // カメラ：右側をドラッグ
  const y0 = await pg.evaluate(() => __G.camera.rotation.y);
  await ev('canvas', 'pointerdown', 600, 200, 9); await ev('canvas', 'pointermove', 500, 200, 9); await ev('canvas', 'pointerup', 500, 200, 9); await pg.waitForTimeout(400);
  const y1 = await pg.evaluate(() => __G.camera.rotation.y);
  // 乗車ボタン
  await pg.evaluate(() => { const G = __G; const c = G.traffic.cars.find(c => c.type === 'sedan' && c.ai); G.player.x = c.rx + 1.6; G.player.z = c.rz; });
  await pg.waitForTimeout(600);
  const ready = await pg.evaluate(() => document.querySelector('#bAct').classList.contains('ready'));
  await ev('#bAct', 'pointerdown', 780, 230, 11); await ev('#bAct', 'pointerup', 780, 230, 11); await pg.waitForTimeout(400);
  const inCar = await pg.evaluate(() => !!__G.driver.car);
  await ev('#szone', 'pointerdown', 120, 280, 12); await ev('#szone', 'pointermove', 150, 220, 12); await pg.waitForTimeout(2500);
  const drive = await pg.evaluate(() => ({ v: __G.driver.v * 3.6, steer: __G.driver.steer, act: document.querySelector('#bAct').textContent, jump: document.querySelector('#bJump').textContent }));
  await pg.screenshot({ path: 'shots/m_drive.png' }); await ev('#szone', 'pointerup', 150, 220, 12);
  await pg.tap('#bMap'); await pg.waitForTimeout(600); const mapOpen = await pg.evaluate(() => !document.querySelector('#mapov').hidden); await pg.screenshot({ path: 'shots/m_map.png' });
  console.log(JSON.stringify({ touch: p0[2], walked: Math.hypot(p1[0] - p0[0], p1[1] - p0[1]).toFixed(1), st, camTurned: Math.abs(y1 - y0) > .01, ready, inCar, drive, mapOpen, errs }));
  await b.close();
})();
