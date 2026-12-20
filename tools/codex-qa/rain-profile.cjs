// CHROMIUM=/usr/bin/chromium node tools/codex-qa/rain-profile.cjs
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { buildSync } = require('esbuild');

(async () => {
  const bundle = buildSync({
    stdin: { resolveDir: process.cwd(), contents: `
      import * as THREE from 'three';
      import { Env } from './src/env.js';
      const scene = new THREE.Scene();
      const env = new Env(scene, 1);
      const camera = new THREE.OrthographicCamera(-.2, .2, .1, -.7, .1, 10);
      camera.layers.set(2);
      // One streak five metres from the lens, sampled from top to bottom.
      env.rainMesh.geometry.attributes.aR.setXYZW(0, 0, 0, 31/36, 0);
      const renderer = new THREE.WebGLRenderer();
      renderer.setSize(128, 256);
      renderer.render(scene, camera);
      const gl = renderer.getContext();
      const row = new Uint8Array(128 * 4);
      window.samples = [.05, .5, .95].map(t => {
        gl.readPixels(0, Math.round((.7 - .55*t)*320), 128, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
        let peak = 0;
        for (let i = 2; i < row.length; i += 4) peak = Math.max(peak, row[i]);
        return peak;
      });
    ` }, bundle: true, write: false,
  });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    const [start, middle, end] = await page.evaluate(() => window.samples);
    console.log({ start, middle, end });
    assert.ok(start > 0 && end > 0 && middle > 2 * Math.max(start, end));
    assert.ok(end > start, "落下方向の先端が尾より明るい");
  } finally {
    await browser.close();
  }
})();
