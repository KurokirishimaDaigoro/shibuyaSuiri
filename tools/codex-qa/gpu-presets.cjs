// npm run serve を起動し、別の端末で node tools/codex-qa/gpu-presets.cjs
// 前面表示のまま操作せずに待つ。既定の E2E と異なりソフトウェア描画を強制しない。
const { chromium } = require('playwright');
const { BASE_URL, CHROMIUM, HEADLESS, SOFTWARE_CHECK } = process.env;
const check = SOFTWARE_CHECK === '1';

async function rendererName(page, game) {
  const name = await page.evaluate(game => {
    const canvas = game ? document.querySelector('#app canvas') : document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { powerPreference: 'high-performance' });
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
  }, game);
  if (!name || (!check && /swiftshader|llvmpipe|softpipe|software|basic render|lavapipe|warp/i.test(name)))
    throw new Error('実GPUを確認できないため計測中止 (' + name + ')');
  return name;
}

(async () => {
  const browser = await chromium.launch({ executablePath: CHROMIUM, headless: HEADLESS === '1', args: ['--enable-gpu'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await rendererName(page, false);
    await page.goto(BASE_URL || 'http://127.0.0.1:8123/');
    await page.waitForFunction(() => window.__G?.settings, null, { timeout: 240000 });
    const renderer = await rendererName(page, true);
    await page.evaluate(() => document.querySelector('#tFree').click());
    const results = [];
    for (const [name, preset, overrides] of [
      ['low', 'low', {}], ['mid', 'mid', {}], ['high', 'high', {}],
      ['fixed', 'high', {res:'100'}], ['near', 'high', {res:'100',far:'near'}],
      ['noBloom', 'high', {res:'100',bloom:false}],
    ]) {
      const sample = await page.evaluate(async ({preset, overrides, check}) => {
        const { settings, setYaw, mode } = window.__G;
        settings.set('res','100'); // 自動解像度の開始値を揃える
        settings.set('preset', preset);
        for (const [key,value] of Object.entries(overrides)) settings.set(key,value);
        setYaw(0,.28,4.6);
        const canvas = document.querySelector('#app canvas');
        const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
        const warm = await frame();
        while (await frame() - warm < (check ? 0 : 10000)) {}
        const sizes = new Set(), times = [];
        const start = await frame();
        let last = start;
        do {
          const now = await frame();
          if (document.hidden || mode() !== 'free' || canvas.getContext('webgl2').isContextLost())
            throw new Error('計測中に画面または描画状態が変わりました');
          sizes.add(canvas.width + 'x' + canvas.height);
          times.push(now - last);
          last = now;
        } while (!check && last - start < 10000);
        const rounded = n => Math.round(n * 100) / 100;
        times.sort((a,b) => a-b);
        return { sizes:[...sizes], ...(check ? {} : {
          frames:times.length, fps:rounded(1000 * times.length / (last-start)),
          p95ms:rounded(times[Math.ceil(times.length * .95)-1])
        }) };
      }, {preset, overrides, check});
      if (errors.length) throw new Error(errors.join('\n'));
      results.push({name,...sample});
    }
    console.log(JSON.stringify({renderer, check, results}, null, 2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
