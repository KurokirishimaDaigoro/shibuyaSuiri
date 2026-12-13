const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
  pg.on('pageerror', e => console.log('PAGE', e.message)); pg.on('console', m => console.log('C', m.type(), m.text().slice(0, 400)));
  pg.on('requestfailed', r => console.log('FAIL', r.url()));
  await pg.goto('http://localhost:8123/index.html');
  for (let i = 0; i < 12; i++) { await pg.waitForTimeout(10000); const s = await pg.evaluate(() => [document.querySelector('#lmsg')?.textContent, !!window.__G]); console.log(i, s); if (s[1]) break; }
  await pg.screenshot({ path: 'shots/probe.png' }); await b.close();
})();
