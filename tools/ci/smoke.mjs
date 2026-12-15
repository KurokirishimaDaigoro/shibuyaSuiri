// CI 用の動作確認（Playwright）。dist/ を配信した状態で実行する。
//   BASE_URL（既定 http://127.0.0.1:8130/）、CHROMIUM（任意：ブラウザの実行ファイル）、SHOTS（任意：スクリーンショットの保存先）
// 確認すること：
//   1. PC幅：タイトル → 渋谷クロ（シロ・短め）を開始 → 30秒早回し → 試合が進む。クロ・長めでも同様。フリーロードも起動する
//   2. スマホ幅（タッチ）：タッチ操作の表示と、試合の開始
//   3. どの場面でもページのエラーが出ない（外部フォントや favicon の読み込み失敗は除く）
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8130/';
const SHOTS = process.env.SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const IGNORE = /net::ERR|Failed to load resource|fonts\.(googleapis|gstatic)|favicon/i;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const results = [];
async function scenario(name, opts, fn) {
  const t0 = Date.now(); const page = await browser.newPage(opts); const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !IGNORE.test(m.text())) errors.push('console: ' + m.text()); });
  try {
    await page.goto(BASE); await page.waitForFunction(() => window.__G && window.__G.game, null, { polling: 250, timeout: 240000 });
    await fn(page);
    assert.deepEqual(errors, [], `${name}: ページのエラー`);
    results.push(`ok   ${name} (${Math.round((Date.now() - t0) / 1000)}s)`);
  } catch (e) {
    await shot(page, `FAIL-${name}`);
    results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`); process.exitCode = 1;
    if (errors.length) console.error(errors.join('\n'));
  } finally { await page.close(); }
}
// スクリーンショットは参考（CPU描画のランナーでは1枚に数十秒かかることがある）。撮れなくても合否には影響させない
const shot = async (page, n) => { if (!SHOTS) return; try { await page.screenshot({ path: `${SHOTS}/${n}.png`, timeout: 90000 }); } catch (e) { console.log(`（スクリーンショット ${n} は撮れなかった：${e.message.split('\n')[0]}）`); } };
// 試合を開始して早回しする（描画は数フレームだけ実際に回す）
const play = (page, side, len, sec) => page.evaluate(({ side, len, sec }) => {
  const q = s => document.querySelector(s); const g = __G.game;
  if (q('#tguide') && !q('#tguide').hidden) q('#tgo').click();
  q(`#tSide [data-v=${side}]`).click(); q(`#tLen [data-v=${len}]`).click(); q('#tStart').click();
  const t0 = g.time; g.pauseUntil = 0; __G.simulate(sec);
  return { active: g.active, ended: !!g.ended, role: g.player.role, t0, t1: g.time, alive: g.all.filter(h => !h.dead).length, n: g.all.length };
}, { side, len, sec });

await scenario('desktop-shiro-short', { viewport: { width: 960, height: 540 } }, async (page) => {
  const r = await play(page, 'shiro', 'short', 30);
  assert.equal(r.role, 'shiro'); assert.equal(r.n, 12, '名前付きキャラ12人'); assert.equal(r.t0, 450, '短めは7分半');
  assert.ok(r.ended || r.t1 < r.t0 - 20, `試合が進む（残り ${r.t0} → ${r.t1}）`);
  await page.waitForTimeout(1500); await shot(page, 'desktop-shiro');
});
await scenario('desktop-kuro-long', { viewport: { width: 960, height: 540 } }, async (page) => {
  const r = await play(page, 'kuro', 'long', 30);
  assert.equal(r.role, 'kuro'); assert.equal(r.t0, 600, '長めは10分');
  assert.ok(r.ended || r.t1 < r.t0 - 20, `試合が進む（残り ${r.t0} → ${r.t1}）`);
  const g = await page.evaluate(() => ({ grudge: !!__G.game.player.grudge, knife: __G.game.player.hasKnife }));
  assert.ok(g.grudge, 'クロには恨みの相手がいる');
  await page.waitForTimeout(1500); await shot(page, 'desktop-kuro');
});
await scenario('desktop-freeroam', { viewport: { width: 960, height: 540 } }, async (page) => {
  const r = await page.evaluate(() => { const q = s => document.querySelector(s); if (q('#tguide') && !q('#tguide').hidden) q('#tgo').click(); q('#tFree').click(); __G.simulate(10); return { title: document.body.classList.contains('title'), crime: document.body.classList.contains('crime') }; });
  assert.equal(r.title, false); assert.equal(r.crime, false);
  await page.waitForTimeout(1500); await shot(page, 'desktop-free');
});
await scenario('mobile-touch', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }, async (page) => {
  const r = await play(page, 'shiro', 'short', 15);
  const ui = await page.evaluate(() => ({ touch: document.body.classList.contains('touch'), pad: !!document.querySelector('#touch') && getComputedStyle(document.querySelector('#touch')).display !== 'none' }));
  assert.ok(ui.touch, 'タッチ操作になる'); assert.ok(ui.pad, 'タッチ操作の表示');
  assert.ok(r.ended || r.t1 < r.t0 - 10, '試合が進む');
  await page.waitForTimeout(1500); await shot(page, 'mobile');
});
await browser.close();
console.log(results.join('\n'));
