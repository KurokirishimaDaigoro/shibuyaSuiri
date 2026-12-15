// AI同士の試合をN回回して勝敗の内訳を出す（バランス調整用）
// node tools/simbatch.js [回数] [shiro|kuro] [short|long]
// プレイヤーは観戦（game.spectate()）にして、NPC 11人（シロ7・クロ4）で回す
const { chromium } = require('playwright');
const N = +(process.argv[2] || 6), side = process.argv[3] || 'shiro', len = process.argv[4] || 'short';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const pg = await b.newPage({ viewport: { width: 480, height: 270 } }); const errs = [];
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  // 観戦中は simulate だけで時間を進め、描画フレームの割り込みを防ぐ。
  await pg.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = cb => window.__G ? 0 : raf(cb);
  });
  await pg.goto(process.env.SIM_URL || 'http://localhost:8123/index.html'); await pg.waitForFunction(() => window.__G, null, { polling: 200, timeout: 240000 });
  await pg.evaluate(({side,len}) => {
    document.querySelector(`#tSide button[data-v=${side}]`).click();
    document.querySelector(`#tLen button[data-v=${len}]`).click();
    document.querySelector('#tStart').click();
  }, {side,len});
  const rows = [];
  for (let i = 0; i < N; i++) {
    if (i) await pg.evaluate(() => { $r = document.querySelector('#result'); $r.hidden = true; __G.game.start(__G.game.lastSel); });
    const r = await pg.evaluate(() => { const g = __G.game; g.pauseUntil = 0; g.player.hp = 1e9; g.spectate(); g.player.maxHp = 1e9; const meets = [];
      for (let k = 0; k < 400 && !g.ended; k++) { __G.simulate(2); if (g.meeting) { const m = g.meeting; m.t = 0; __G.simulate(.1); meets.push(m.out || '?'); } }
      return { win: g.ended ? document.querySelector('#result .rs-why')?.textContent : 'unfinished', t: Math.round(g.elapsed), cars: g.stats?.carTake, closed: g.closed?.size, kills: g.kills.map(k => (k.killer ? k.killer.s + (k.killer.role === 'kuro' ? '(ク)' : '') : k.weapon === 'closure' ? '封鎖' : '警察') + (k.weapon === 'car' ? '[車]' : '') + '→' + k.v.s + (k.v.role === 'kuro' ? '(ク)' : '')).join(','),
        esc: g.escaped.length, fixed: g.sites.filter(s => !s.broken).length, parts: g.sites.reduce((n, s) => n + (s.broken ? s.parts : s.need), 0) + '/' + g.sites.length * 2, lv: g.all.filter(h => h.lv > 1).map(h => h.s + h.lv).join(','), aids: g.all.filter(h => h.hasTool || h.hasCase).map(h => h.s + (h.role === 'kuro' ? '(ク)' : '') + (h.hasTool ? '工' : '') + (h.hasCase ? 'ケ' : '')).join(','), closeDead: g.kills.filter(k => k.weapon === 'closure').length, arrested: g.all.filter(h => h.gone === 'arrested').map(h => h.s + (h.role === 'kuro' ? '(ク)' : '')).join(','), meets: meets.length, who: g.all.filter(h => !h.isPlayer).map(h => h.s + (h.role === 'kuro' ? '(ク)' : '') + ':' + (h.dead ? '死' : h.gone || '生')).join(' ') }; });
    console.log(JSON.stringify(r)); rows.push(r);
  }
  const k = rows.filter(r => /クロの勝ち/.test(r.win)).length;
  console.log(`クロ勝ち ${k}/${rows.length}`, 'errors', JSON.stringify(errs.slice(0, 5)));
  await b.close();
})();
