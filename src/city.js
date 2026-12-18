// 建物・屋上設備・ネオン看板・大型ビジョン・航空障害灯
import * as THREE from 'three';
import { buildingMaterial, signMaterial, screenMaterial } from './shaders.js';
import { rng, hash } from './world.js';
import { cityStd } from './stdmat.js';
import { T } from './tuning.js';

const WALLS = [[.34, .33, .32], [.42, .4, .37], [.28, .27, .27], [.45, .43, .4], [.22, .22, .24], [.36, .3, .26], [.3, .32, .34], [.5, .48, .46], [.26, .24, .23], [.38, .36, .32]];
export const FONT = '"Dela Gothic One","M PLUS 1p","Hiragino Kaku Gothic ProN","Noto Sans JP","Yu Gothic",Meiryo,"IPAGothic",sans-serif';
const WORDS_H = ['カラオケ', '居酒屋', 'ラーメン', '焼肉', 'BAR', 'HOTEL', 'GAME', '24H', 'くすり', 'COFFEE', '寿司', '牛丼', 'CLUB', 'スナック', 'まんが喫茶', '古着', 'マッサージ', 'LIVE', '餃子', '酒場', 'CINEMA', 'ダーツ', 'ビリヤード', '占い', 'ネイル', 'SHOES', 'もつ鍋', '天ぷら', 'うどん', 'そば', 'ホルモン', '中華', 'カフェ', 'BOOKS', 'MUSIC', 'ゲームセンター', 'NOODLE', '焼鳥', 'タピオカ', 'クレープ', 'DJ BAR', 'ダイニング', '炉端', '串カツ', 'カレー', 'PIZZA', '回転寿司', 'ボウリング', 'ATM', '質', '金券', 'メガネ', '歯科', '薬局', 'SALE', 'OPEN', '喫煙所', 'TATTOO', 'RECORDS', 'VINTAGE', 'ホステル', 'サウナ', '銭湯', '整骨院'];
const WORDS_V = ['カラオケ', '居酒屋', 'ラーメン', '焼肉', 'ホテル', 'まんが', '寿司', 'スナック', '酒場', '占い', 'ダーツ', '中華料理', 'もつ鍋', '焼鳥', 'カフェ', 'サウナ', '餃子', 'バー', 'クラブ', 'ゲーム', '天ぷら', 'うどん', '洋服', 'くすり', '質', '整体', '歯科', '英会話', '麻雀', '囲碁', '串揚', '定食'];
const NEON = ['#ff2d8a', '#29e6ff', '#ff8a1f', '#b04dff', '#4dff7a', '#ffe14d', '#ff3b3b', '#ffffff', '#5b7bff', '#ff5fd2'];

function hexRGB(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }

// 看板の文字アトラス（横:4×16、縦:16×4）
export function makeAtlases() {
  const R = rng(42); const designs = { h: [], v: [] };
  const mk = (vert) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 2048; const g = cv.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 2048, 2048);
    const cols = vert ? 16 : 4, rows = vert ? 4 : 16, cw = 2048 / cols, ch = 2048 / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = c * cw, y = r * ch; const col = NEON[Math.floor(R() * NEON.length)];
      const style = R(); // 0-.45: ネオン管, .45-.8: 内照式パネル, .8-: 反転パネル
      const words = vert ? WORDS_V : WORDS_H; const w = words[Math.floor(R() * words.length)];
      g.save(); g.beginPath(); g.rect(x, y, cw, ch); g.clip();
      let tcol = col, glow = col;
      if (style < .45) { g.fillStyle = '#06040a'; g.fillRect(x, y, cw, ch); g.strokeStyle = col; g.lineWidth = 5; g.shadowColor = col; g.shadowBlur = 18; g.strokeRect(x + 10, y + 10, cw - 20, ch - 20); }
      else if (style < .8) { const bg = ['#f4f1e6', '#ffe14d', '#ff3b3b', '#1a6bff', '#18b35c', '#ffffff', '#ff8a1f'][Math.floor(R() * 7)]; g.fillStyle = bg; g.fillRect(x + 4, y + 4, cw - 8, ch - 8); tcol = bg === '#ffffff' || bg === '#f4f1e6' || bg === '#ffe14d' ? ['#d81e1e', '#111', '#1546c0'][Math.floor(R() * 3)] : '#fff'; glow = 'rgba(0,0,0,0)'; }
      else { g.fillStyle = col; g.fillRect(x + 4, y + 4, cw - 8, ch - 8); tcol = '#111'; glow = 'rgba(0,0,0,0)'; }
      g.fillStyle = tcol; g.shadowColor = glow; g.shadowBlur = style < .45 ? 24 : 0; g.textAlign = 'center'; g.textBaseline = 'middle';
      if (vert) {
        const chars = [...w]; const fs = Math.min(cw * .78, (ch - 30) / chars.length * .9);
        g.font = `900 ${fs}px ${FONT}`;
        chars.forEach((ch2, i) => g.fillText(ch2, x + cw / 2, y + 15 + (i + .5) * ((ch - 30) / chars.length)));
      } else {
        let fs = ch * .62; g.font = `900 ${fs}px ${FONT}`; const tw = g.measureText(w).width; if (tw > cw * .86) fs *= cw * .86 / tw;
        g.font = `900 ${fs}px ${FONT}`; g.fillText(w, x + cw / 2, y + ch / 2 + fs * .04);
        if (style < .45) { g.shadowBlur = 8; g.fillText(w, x + cw / 2, y + ch / 2 + fs * .04); }
      }
      g.restore();
      designs[vert ? 'v' : 'h'].push(hexRGB(style < .45 ? col : style < .8 ? '#ffe9c8' : col));
    }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    return t;
  };
  return { H: mk(false), V: mk(true), designs };
}

function screenTexture() {
  const cv = document.createElement('canvas'); cv.width = 3072; cv.height = 288; const g = cv.getContext('2d'); const R = rng(9);
  const ads = [['SHIBUYA', '#ff2d8a', '#1b0030'], ['夜は、これから。', '#29e6ff', '#001428'], ['RAIN DROP', '#ffe14d', '#2a1500'], ['NEW SINGLE', '#ffffff', '#3d0a5c'], ['東京ナイト', '#ff8a1f', '#00191a'], ['LIVE 24:00', '#4dff7a', '#08001f']];
  ads.forEach(([txt, c, bg], i) => {
    const x = i * 512; const gr = g.createLinearGradient(x, 0, x + 512, 288); gr.addColorStop(0, bg); gr.addColorStop(1, c + '66'); g.fillStyle = gr; g.fillRect(x, 0, 512, 288);
    for (let k = 0; k < 14; k++) { g.fillStyle = `hsla(${Math.floor(R() * 360)},90%,60%,${.15 + R() * .3})`; g.beginPath(); g.arc(x + R() * 512, R() * 288, 20 + R() * 90, 0, 7); g.fill(); }
    g.fillStyle = c; g.shadowColor = c; g.shadowBlur = 20; g.font = `900 ${txt.length > 6 ? 54 : 84}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, x + 256, 140); g.shadowBlur = 0;
    g.fillStyle = '#fff'; g.font = `700 22px ${FONT}`; g.fillText('SHIBUYA RAIN  ' + (2026 + i), x + 256, 240);
  });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// 多角形の向き（外向き法線を求める）
function signedArea(p) { let a = 0; const n = p.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) a += p[2 * j] * p[2 * i + 1] - p[2 * i] * p[2 * j + 1]; return a / 2; }

export function buildCity(world, scene, lights) {
  const R = rng(1234);
  const CH = 150, chunks = new Map();
  const mat = buildingMaterial();
  const roofBoxes = []; const signs = []; const screens = []; const beacons = [];
  const atl = makeAtlases();

  for (const b of world.buildings) {
    const key = Math.floor((b.cx + 900) / CH) + ',' + Math.floor((b.cz + 900) / CH);
    let c = chunks.get(key); if (!c) { c = { indices: [], pos: [], nor: [], uv: [], ab: [], col: [] }; chunks.set(key, c); }
    const p = b.p, n = p.length / 2, seed = hash(b.i * 7 + 3), wc = WALLS[Math.floor(hash(b.i * 13) * WALLS.length)];
    const tint = .8 + .4 * hash(b.i * 29);
    const col = [wc[0] * tint * .8, wc[1] * tint * .8, wc[2] * tint * .8];
    let u = 0; const y0 = b.m, y1 = b.h;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n; const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * j], bz = p[2 * j + 1];
      const L = Math.hypot(bx - ax, bz - az); if (L < .05) continue;
      let nx = (bz - az) / L, nz = -(bx - ax) / L;
      if (world.inside(b, (ax + bx) / 2 + nx * .15, (az + bz) / 2 + nz * .15)) { nx = -nx; nz = -nz; }
      // 外向き法線に対して表になる順序で三角形を作る
      // 壁ごとに4頂点を共有。隣の壁とは法線やUVが異なる。
      const v = c.pos.length / 3;
      c.pos.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az);
      c.uv.push(u, y0, u + L, y0, u + L, y1, u, y1);
      for (let k = 0; k < 4; k++) {
        c.nor.push(nx, 0, nz);
        c.ab.push(seed, 0, y1, 0);
        c.col.push(...col);
      }
      const facing = ((bx - ax) * nz - (bz - az) * nx) * (y1 - y0);
      if (facing < 0) c.indices.push(v, v+2, v+1, v, v+3, v+2);
      else c.indices.push(v, v+1, v+2, v, v+2, v+3);
      // 看板・ビジョン（通りに面した壁）
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      const street = world.road(mx + nx * 7, mz + nz * 7) > .5 || world.paved(mx + nx * 3, mz + nz * 3) > .3;
      const dist = Math.hypot(mx, mz);
      if (street && b.m < 1 && L > 3 && y1 > 6 && dist < 780) {
        placeSigns(world, R, signs, { ax, az, bx, bz, nx, nz, L, h: y1, dist, atl });
      }
      if (b.m < 1 && L > 9 && y1 > 18 && dist < 95 && dist > 20 && (-(mx * nx + mz * nz) / dist) > .55) {
        const W = Math.min(L * .78, 24), H = W * 9 / 16, cy = Math.min(y1 - H / 2 - 2, 9 + H / 2 + R() * 6);
        if (cy - H / 2 > 5) screens.push({ x: mx + nx * .35, z: mz + nz * .35, y: cy, W, H, ang: Math.atan2(nx, nz), d: dist });
      }
      u += L;
    }
    // 屋上
    const flat = []; for (let i = 0; i < n; i++) flat.push(new THREE.Vector2(p[2 * i], p[2 * i + 1]));
    let tris = []; try { tris = THREE.ShapeUtils.triangulateShape(flat, []); } catch (e) { tris = []; }
    // 屋上とアンダーパスの天井は法線が逆なので、面ごとに頂点を共有する。
    const roof = c.pos.length / 3;
    if (tris.length) for (const q of flat) {
      c.pos.push(q.x, y1, q.y);
      c.nor.push(0, 1, 0);
      c.uv.push(q.x, q.y);
      c.ab.push(seed, 1, y1, 0);
      c.col.push(...col);
    }
    const bottom = c.pos.length / 3;
    if (tris.length && b.m > 1) for (const q of flat) {
      c.pos.push(q.x, y0, q.y);
      c.nor.push(0, -1, 0);
      c.uv.push(0, 0);
      c.ab.push(seed, 1, y1, 0);
      c.col.push(col[0] * .5, col[1] * .5, col[2] * .5);
    }
    for (const t of tris) {
      let [i, j, k] = t;
      const a = flat[i], b1 = flat[j], b2 = flat[k];
      if ((b1.y-a.y)*(b2.x-a.x) - (b1.x-a.x)*(b2.y-a.y) < 0) [j,k] = [k,j];
      c.indices.push(roof+i, roof+j, roof+k);
      if (b.m > 1) c.indices.push(bottom+i, bottom+k, bottom+j);
    }
    // 屋上設備
    const area = (b.x1 - b.x0) * (b.z1 - b.z0);
    if (area > 120 && b.h > 8) {
      let k = Math.min(5, 1 + Math.floor(area / 250));
      for (let t = 0; t < 15 && roofBoxes.length < 9000; t++) {
        const x = b.x0 + (b.x1 - b.x0) * R(), z = b.z0 + (b.z1 - b.z0) * R();
        if (!world.inside(b, x, z) || !world.inside(b, x + 1.5, z + 1.5) || !world.inside(b, x - 1.5, z - 1.5)) continue;
        const tk = R(); const sx = tk < .3 ? 1.2 + R() * 2 : 2 + R() * 5, sz = tk < .3 ? sx : 1.5 + R() * 4, sy = tk < .3 ? 1.5 + R() * 2.5 : .8 + R() * 2;
        roofBoxes.push([x, b.h + sy / 2, z, sx, sy, sz, R() * 3.14]);
        if (--k <= 0) break;
      }
    }
    if (b.pil) for (const q of b.pil) roofBoxes.push([q[0], b.m / 2, q[1], T.under.pillarW, b.m, T.under.pillarW, 0]); /* アンダーパスの柱 */
    if (b.h > 45) { // 航空障害灯
      for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 4))) beacons.push([p[2 * i], b.h + .6, p[2 * i + 1]]);
    }
  }

  // チャンクのメッシュ
  const group = new THREE.Group(); group.name = 'buildings';
  for (const c of chunks.values()) {
    const g = new THREE.BufferGeometry();
    g.setIndex(c.indices);
    g.setAttribute('position', new THREE.Float32BufferAttribute(c.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(c.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(c.uv, 2));
    g.setAttribute('aB', new THREE.Float32BufferAttribute(c.ab, 4));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c.col, 3));
    g.computeBoundingSphere();
    group.add(new THREE.Mesh(g, mat));
  }
  scene.add(group);

  // 屋上設備
  {
    const g = new THREE.BoxGeometry(1, 1, 1); const m = cityStd({ color: 0x4a4a4e, roughness: .8, metalness: .2 });
    const im = new THREE.InstancedMesh(g, m, roofBoxes.length); const o = new THREE.Object3D();
    roofBoxes.forEach((r, i) => { o.position.set(r[0], r[1], r[2]); o.scale.set(r[3], r[4], r[5]); o.rotation.set(0, r[6], 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    im.computeBoundingSphere(); scene.add(im);
  }

  // 看板
  {
    const g = new THREE.BoxGeometry(1, 1, 1);
    const im = new THREE.InstancedMesh(g, signMaterial(atl.H, atl.V), signs.length);
    const aS = new Float32Array(signs.length * 4), aC = new Float32Array(signs.length * 3); const o = new THREE.Object3D();
    signs.forEach((s, i) => {
      o.position.set(s.x, s.y, s.z); o.rotation.set(0, s.ang, 0); o.scale.set(s.sx, s.sy, s.sz); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
      aS.set([s.idx, s.vert, s.blink, s.bri], i * 4); aC.set(s.col, i * 3);
      lights.push({ x: s.lx, y: s.ly, z: s.lz, r: s.col[0], g: s.col[1], b: s.col[2], i: s.li, rad: s.lr });
    });
    g.setAttribute('aS', new THREE.InstancedBufferAttribute(aS, 4)); g.setAttribute('aCol', new THREE.InstancedBufferAttribute(aC, 3));
    im.computeBoundingSphere(); scene.add(im);
  }
  // 大型ビジョン（重なりを除いて最大6面）
  {
    screens.sort((a, b) => b.W - a.W); const keep = [];
    for (const s of screens) if (keep.length < 6 && keep.every(k => Math.hypot(k.x - s.x, k.z - s.z) > 18)) keep.push(s);
    const g = new THREE.BoxGeometry(1, 1, 1); const im = new THREE.InstancedMesh(g, screenMaterial(screenTexture()), keep.length);
    const ids = new Float32Array(keep.length); const o = new THREE.Object3D();
    keep.forEach((s, i) => {
      o.position.set(s.x, s.y, s.z); o.rotation.set(0, s.ang, 0); o.scale.set(s.W, s.H, .5); o.updateMatrix(); im.setMatrixAt(i, o.matrix); ids[i] = i;
      lights.push({ x: s.x + Math.sin(s.ang) * 6, y: 3, z: s.z + Math.cos(s.ang) * 6, r: .7, g: .55, b: 1, i: 2.2, rad: 26, nl: 1 });
      // 枠
    });
    g.setAttribute('aId', new THREE.InstancedBufferAttribute(ids, 1)); im.computeBoundingSphere(); scene.add(im);
    const fg = new THREE.BoxGeometry(1, 1, 1); const fm = cityStd({ color: 0x18181c, roughness: .5, metalness: .6 });
    const fr = new THREE.InstancedMesh(fg, fm, keep.length);
    keep.forEach((s, i) => { o.position.set(s.x - Math.sin(s.ang) * .05, s.y, s.z - Math.cos(s.ang) * .05); o.rotation.set(0, s.ang, 0); o.scale.set(s.W + .8, s.H + .8, .5); o.updateMatrix(); fr.setMatrixAt(i, o.matrix); });
    scene.add(fr);
  }
  // 航空障害灯
  const bm = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, .2, .1) });
  const bim = new THREE.InstancedMesh(new THREE.SphereGeometry(.35, 8, 6), bm, Math.max(1, beacons.length)); const o = new THREE.Object3D();
  beacons.forEach((p, i) => { o.position.set(...p); o.updateMatrix(); bim.setMatrixAt(i, o.matrix); }); bim.count = beacons.length; scene.add(bim);

  return { group, mat, beacon: bm, signCount: signs.length, atlas: atl };
}

function placeSigns(world, R, signs, e) {
  const { ax, az, bx, bz, nx, nz, L, h, dist, atl } = e;
  const dx = (bx - ax) / L, dz = (bz - az) / L; const dens = Math.max(.25, 1 - dist / 800);
  const angN = Math.atan2(nx, nz);   // 正面が外向き
  const angD = Math.atan2(dx, dz);   // 正面が壁に沿う向き
  const add = (o) => signs.length < 7000 && signs.push(o);
  const pick = (vert) => { const idx = Math.floor(R() * (vert ? 64 : 64)); const c = (vert ? atl.designs.v : atl.designs.h)[idx]; return { idx, col: c }; };
  // 縦看板（壁から突き出す）
  if (R() < .75 * dens && h > 9) {
    const t = R() < .5 ? .12 : .88; const x = ax + dx * L * t, z = az + dz * L * t;
    const H = Math.min(h - 5, 4 + R() * 8), W = H / 4 * 1.0, y = 4.5 + H / 2 + R() * Math.max(0, h - 6 - H - 4.5);
    const d = pick(true);
    add({ x: x + nx * (W / 2 + .1), y, z: z + nz * (W / 2 + .1), ang: angD, sx: W, sy: H, sz: .32, idx: d.idx, vert: 1, blink: R(), bri: .8 + R() * .6, col: d.col, lx: x + nx * 2.5, ly: Math.min(y, 6), lz: z + nz * 2.5, li: 2.2, lr: 12 });
  }
  // 雑居ビルの袖看板（各階に小さな看板が縦に並ぶ）
  if (R() < .55 * dens && h > 10 && L > 5) {
    const t = R() < .5 ? .25 : .75; const x = ax + dx * L * t, z = az + dz * L * t; const fl = Math.min(9, Math.floor((h - 4) / 3.4));
    for (let f = 0; f < fl; f++) {
      if (R() < .2) continue;
      const d = pick(false); const W = 1.8, H = .45;
      add({ x: x + nx * (W / 2 + .1), y: 4.6 + f * 3.4, z: z + nz * (W / 2 + .1), ang: angD, sx: W, sy: H, sz: .2, idx: d.idx, vert: 0, blink: R() * .6, bri: .7 + R() * .5, col: d.col, lx: x + nx * 2, ly: 4.6 + f * 3.4, lz: z + nz * 2, li: f < 2 ? 1 : .35, lr: 8 });
    }
  }
  // 壁面の横長看板
  const nh = Math.min(4, Math.floor(L / 6) + (R() < dens ? 1 : 0));
  for (let k = 0; k < nh; k++) {
    if (R() > .7 * dens + .15) continue;
    const W = Math.min(L * .7, 3 + R() * 7), H = W / 4; const t = .15 + R() * .7;
    const y = R() < .5 ? 3.9 + H / 2 : Math.min(h - H / 2 - .5, 5 + R() * (h - 6));
    if (y + H / 2 > h) continue;
    const d = pick(false);
    add({ x: ax + dx * L * t + nx * .2, y, z: az + dz * L * t + nz * .2, ang: angN, sx: W, sy: H, sz: .3, idx: d.idx, vert: 0, blink: R() * .7, bri: .7 + R() * .5, col: d.col, lx: ax + dx * L * t + nx * 2.5, ly: Math.min(y, 5), lz: az + dz * L * t + nz * 2.5, li: y < 7 ? 2 : .8, lr: 11 });
  }
  // 屋上看板
  if (R() < .22 * dens && h > 14 && L > 8) {
    const W = Math.min(L * .8, 12), H = W / 4; const d = pick(false); const x = (ax + bx) / 2 - nx * 1.5, z = (az + bz) / 2 - nz * 1.5;
    add({ x, y: h + H / 2 + .8, z, ang: angN, sx: W, sy: H, sz: .4, idx: d.idx, vert: 0, blink: R() * .5, bri: 1.1, col: d.col, lx: x + nx * 4, ly: h, lz: z + nz * 4, li: 0, lr: 1 });
  }
}
