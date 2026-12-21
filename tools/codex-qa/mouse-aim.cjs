// Serve dist on port 8130. Real button chords only emit one pointerdown.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM, args: ['--enable-unsafe-swiftshader']
  });
  try {
    const page = await browser.newPage({viewport:{width:800,height:450}});
    await page.addInitScript(() => {
      const raf = requestAnimationFrame.bind(window);
      window.requestAnimationFrame = cb => window.__G ? 0 : raf(cb);
    });
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8130/');
    await page.waitForFunction(() => window.__G, null, {polling:200,timeout:180000});
    await page.evaluate(() => {
      document.querySelector('#tgo').click();
      document.querySelector('#tFree').click();
      if (!document.elementFromPoint(400,225).matches('#app canvas')) throw Error('canvas covered');
    });
    const state = () => page.evaluate(() => {
      const input = window.__G.input;
      return [input.aim, input.held('attack'), !!input.frame().attack];
    });
    await page.mouse.move(400,225);
    // Escape can unlock the canvas without a blur or a mouseup.
    await page.mouse.down({button:'right'});
    await page.waitForFunction(() => document.pointerLockElement === document.querySelector('#app canvas'),
      null, {polling:100,timeout:3000});
    await page.mouse.down();
    assert.deepEqual(await state(), [true,true,true]);
    await page.evaluate(() => new Promise(resolve => {
      document.addEventListener('pointerlockchange', () => resolve(), {once:true});
      document.exitPointerLock();
    }));
    assert.deepEqual(await state(), [false,false,false], 'ロック解除で構えと攻撃の長押しを終了');
    await page.mouse.up();
    await page.mouse.up({button:'right'});
    for (const first of ['left','right']) {
      await page.mouse.down({button:'right'});
      assert.deepEqual(await state(), [true,false,false]);
      await page.mouse.down();
      assert.deepEqual(await state(), [true,true,true], '構えながら左クリック');
      assert.deepEqual(await state(), [true,true,false], '単発入力を重複させない');
      await page.mouse.up({button:first});
      assert.deepEqual(await state(), [first === 'left',false,false]);
      await page.mouse.up({button:first === 'left' ? 'right' : 'left'});
      assert.deepEqual(await state(), [false,false,false]);
    }
    await page.mouse.click(400,225);
    assert.deepEqual(await state(), [false,false,true]);
    await page.mouse.down();
    await page.mouse.down({button:'right'});
    assert.deepEqual(await state(), [true,false,false], '視点ドラッグから構えても撃たない');
    await page.mouse.up({button:'right'});
    await page.mouse.up();
    assert.deepEqual(await state(), [false,false,false]);
    await page.mouse.down({button:'right'});
    await page.mouse.down();
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    assert.deepEqual(await state(), [false,false,false], '中断で構えと予約入力を破棄');
    await page.mouse.up();
    await page.mouse.up({button:'right'});
    await page.waitForFunction(() => !document.pointerLockElement, null, {polling:100,timeout:3000});
    console.log('左右同時押し・両方の解除順・通常クリック OK');
  } finally { await browser.close(); }
})();
