// 描画なしで試合を早回しして、AIの動きと勝敗を確認する
// node tools/sim.js [shiro|kuro] [秒]
const { chromium } = require('playwright');
const side = process.argv[2] || 'shiro', secs = +(process.argv[3] || 600);
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const pg = await b.newPage({ viewport: { width: 640, height: 360 } }); const errs = [];
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.goto('http://localhost:8123/index.html'); await pg.waitForFunction(() => window.__G, null, { timeout: 240000 });
  await pg.click(`#tSide button[data-v=${side}]`); await pg.click('#tStart');
  await pg.evaluate(() => { __G.game.pauseUntil = 0; __G.game.player.hp = 1e9; __G.game.player.maxHp = 1e9; });
  for (let t = 0; t < secs; t += 20) {
    const r = await pg.evaluate(() => { const g = __G.game; if (g.meeting) { g.meeting.t = 0; } __G.simulate(20); if (g.meeting) { g.meeting.t = 0; __G.simulate(.2); if (g.meeting) { g.meeting.t = 0; __G.simulate(.2); } }
      return { t: Math.round(g.elapsed), sites: g.sites.map(s => s.broken ? Math.round(s.prog * 100) : 'OK').join(','), bus: g.bus.state + (g.bus.seat ? '*' : ''),
        st: g.all.filter(h => !h.isPlayer).map(h => h.s + (h.role === 'kuro' ? '(ク)' : '') + ':' + (h.dead ? '死' : h.gone || h.ai.st)).join(' '),
        kills: g.kills.map(k => (k.killer ? k.killer.s : '警察') + '→' + k.v.s).join(','), feed: [...document.querySelectorAll('#feed .fi')].map(e => e.textContent).slice(0, 3).join(' / '), ended: g.ended, res: g.ended ? document.querySelector('#result .rs-why')?.textContent : '' }; });
    console.log(JSON.stringify(r)); if (r.ended) break;
  }
  console.log('errors', JSON.stringify(errs.slice(0, 6)));
  await b.close();
})();
