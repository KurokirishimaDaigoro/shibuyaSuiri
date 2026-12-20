// 路面・白線・横断歩道・街灯・信号機・ガードレール・縁石・首都高
import * as THREE from 'three';
import { groundMaterial } from './shaders.js';
import { MAJOR, rng } from './world.js';
import { clearUploadedSlots, uploadSlots } from './instanceUpload.js';
import { cityStd } from './stdmat.js';

const left = (dx, dz) => [dz, -dx];

export function buildStreets(world, scene, lights, mirror) {
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const R = rng(77); const W = world;
  // ---- 地面 ----
  const maskTex = new THREE.DataTexture(W.mask, W.MS, W.MS, THREE.RGFormat, THREE.UnsignedByteType);
  maskTex.magFilter = THREE.LinearFilter; maskTex.minFilter = THREE.LinearMipmapLinearFilter; maskTex.generateMipmaps = true; maskTex.anisotropy = 8; maskTex.flipY = false; maskTex.needsUpdate = true;
  const gmat = groundMaterial(maskTex, mirror.rt.texture, mirror.texMat);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2 * W.R, 2 * W.R).rotateX(-Math.PI / 2), gmat);
  ground.layers.set(1); scene.add(ground);
  // 範囲外
  const outer = new THREE.Mesh(new THREE.RingGeometry(W.R * 1.41, 6000, 32, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x050507 }));
  outer.position.y = -.05; outer.layers.set(1); scene.add(outer);

  // ---- 交差点の切り詰め量 ----
  const deg = W.nodeEdges.map(es => es.filter(i => W.edges[i].drive).length);
  const nodeW = W.nodeEdges.map(es => es.reduce((m, i) => Math.max(m, W.edges[i].drive ? W.edges[i].w : 0), 0));
  const trimAt = (n) => (deg[n] >= 3 || W.nodeSignal[n] >= 0) ? nodeW[n] / 2 + (W.nodeSignal[n] >= 0 ? 7 : 2.5) : 0;

  // ---- 路面標示 ----
  const pos = [], col = [], indices = [];
  const quad = (cx, cz, dx, dz, len, wid, c) => {
    const [lx, lz] = left(dx, dz); const hx = dx * len / 2, hz = dz * len / 2, wx = lx * wid / 2, wz = lz * wid / 2; const y = .012;
    const A = [cx - hx - wx, y, cz - hz - wz], B = [cx + hx - wx, y, cz + hz - wz], C = [cx + hx + wx, y, cz + hz + wz], D = [cx - hx + wx, y, cz - hz + wz];
    // 上向き
    const up = ((B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2])) > 0;
    const v = pos.length / 3;
    pos.push(...A, ...B, ...C, ...D);
    if (up) indices.push(v, v+1, v+2, v, v+2, v+3);
    else indices.push(v, v+2, v+1, v, v+3, v+2);
    col.push(c, c, c, c);
  };
  const WHITE = 0, YEL = 1; // uPaintColors の順序
  const o = {}, o2 = {};
  const line = (E, s0, s1, off, wid, c, dash) => {
    const step = dash ? 8 : 3;
    for (let s = s0; s < s1 - .5; s += step) {
      const e = Math.min(s1, s + (dash ? 3 : step));
      W.edgePoint(E, s, o); W.edgePoint(E, e, o2);
      const [lx, lz] = left(o.dx, o.dz), [lx2, lz2] = left(o2.dx, o2.dz);
      const ax = o.x + lx * off, az = o.z + lz * off, bx = o2.x + lx2 * off, bz = o2.z + lz2 * off;
      const L = Math.hypot(bx - ax, bz - az); if (L < .2) continue;
      quad((ax + bx) / 2, (az + bz) / 2, (bx - ax) / L, (bz - az) / L, L + .02, wid, c);
    }
  };
  for (const E of W.edges) {
    if (!E.drive || E.w < 5.5) continue;
    const s0 = trimAt(E.a), s1 = E.len - trimAt(E.b); if (s1 - s0 < 4) continue;
    const major = MAJOR.has(E.cls);
    if (E.w >= 8) line(E, s0, s1, 0, .15, major ? YEL : WHITE, !major);
    if (E.w >= 11) { line(E, s0, s1, E.w / 4, .12, WHITE, true); line(E, s0, s1, -E.w / 4, .12, WHITE, true); }
    if (E.w >= 7) { line(E, s0, s1, E.w / 2 - .45, .15, WHITE, false); line(E, s0, s1, -E.w / 2 + .45, .15, WHITE, false); }
  }
  const zebra = (cx, cz, wdx, wdz, wlen, cw) => { // 歩く向き(wdx,wdz)・長さ・横断歩道の幅
    const n = Math.floor(wlen / .9);
    for (let i = 0; i < n; i++) { const t = -wlen / 2 + (i + .5) * .9; const [lx, lz] = left(wdx, wdz); quad(cx + wdx * t, cz + wdz * t, lx, lz, cw, .45, WHITE); }
  };
  const crossings = [];
  for (const sg of W.signals) {
    const dmax = Math.max(...sg.arms.map(a => a.w)) / 2 + 2;
    sg.cw = [];
    for (const a of sg.arms) {
      const E = W.edges[a.ei]; const sc = dmax + 2.2; if (E.len < sc + 4) continue;
      W.edgePoint(E, a.atA ? sc : E.len - sc, o);
      let dx = o.dx, dz = o.dz; if (!a.atA) { dx = -dx; dz = -dz; } // 交差点から外向き
      const [lx, lz] = left(dx, dz);
      zebra(o.x, o.z, lx, lz, E.w + 1, 4);
      // 停止線（交差点へ向かう車線＝進行方向の左側）
      W.edgePoint(E, a.atA ? sc + 3.2 : E.len - sc - 3.2, o2);
      const fx = -dx, fz = -dz; const [flx, flz] = left(fx, fz);
      quad(o2.x + flx * E.w / 4, o2.z + flz * E.w / 4, flx, flz, E.w / 2, .45, WHITE);
      a.cw = { x: o.x, z: o.z, dx, dz, lx, lz, w: E.w, sc };
      crossings.push({ x: o.x, z: o.z, ax: lx, az: lz, len: E.w + 1, sg: sg.id, grp: a.grp });
    }
    if (sg.scramble) { // 斜め横断
      const angs = sg.arms.map(a => a.ang).sort((p, q) => p - q);
      const corners = angs.map((a, i) => { const b = i + 1 < angs.length ? angs[i + 1] : angs[0] + Math.PI * 2; const m = (a + b) / 2; return [sg.x + Math.cos(m) * 21, sg.z + Math.sin(m) * 21]; });
      sg.corners = corners;
      const pairs = [];
      for (let i = 0; i < corners.length; i++) for (let j = i + 1; j < corners.length; j++) { const d = Math.hypot(corners[i][0] - corners[j][0], corners[i][1] - corners[j][1]); pairs.push([d, i, j]); }
      pairs.sort((p, q) => q[0] - p[0]);
      for (const [d, i, j] of pairs.slice(0, 2)) {
        const [ax, az] = corners[i], [bx, bz] = corners[j]; const dx = (bx - ax) / d, dz = (bz - az) / d;
        zebra((ax + bx) / 2, (az + bz) / 2, dx, dz, d - 8, 5);
      }
    }
  }
  W.crossings = crossings;
  // スクランブル交差点：ビジョンと店の明かりがこぼれる
  for (const sg of W.signals) if (sg.scramble && sg.corners) {
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; lights.push({ x: sg.x + Math.cos(a) * 24, y: 5, z: sg.z + Math.sin(a) * 24, r: i % 3 ? 1 : .8, g: i % 3 ? .9 : .7, b: 1, i: 2.0, rad: 30, nl: 1 }); }
    for (const c of sg.corners) lights.push({ x: c[0], y: 4, z: c[1], r: 1, g: .85, b: .7, i: 1.4, rad: 18, nl: 1 });
  }
  {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aPaint', new THREE.Uint8BufferAttribute(col, 1));
    g.setIndex(indices);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, groundMaterial(maskTex, mirror.rt.texture, mirror.texMat, true)); m.layers.set(1); scene.add(m);
  }

  // ---- 街灯 ----
  const lampHash = new Set(); const lamps = [];
  const free = (x, z, r) => { const k = Math.floor(x / r) + ',' + Math.floor(z / r); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (lampHash.has((Math.floor(x / r) + i) + ',' + (Math.floor(z / r) + j))) return false; lampHash.add(k); return true; };
  for (const E of W.edges) {
    if (E.elev || E.w < 4 || !(E.drive || E.cls === 'pedestrian')) continue;
    const step = MAJOR.has(E.cls) ? 26 : 30;
    for (let s = 6, k = 0; s < E.len - 4; s += step, k++) {
      W.edgePoint(E, s, o); const side = (k % 2 ? 1 : -1) * (E.w >= 11 || R() < .5 ? 1 : 1);
      for (const sd of (E.w >= 11 ? [1, -1] : [side])) {
        const [lx, lz] = left(o.dx, o.dz); const off = E.w / 2 + 1; const x = o.x + lx * off * sd, z = o.z + lz * off * sd;
        if (Math.hypot(x, z) > W.R - 10 || W.road(x, z) > .4 || W.buildingAt(x, z)) continue;
        if (!free(x, z, 9)) continue;
        const H = MAJOR.has(E.cls) ? 8.5 : 6.5; const ax = -lx * sd, az = -lz * sd;
        const warm = R() < .35;
        lamps.push({ x, z, H, ax, az, warm });
        const c = warm ? [1, .62, .3] : [.95, .92, .85];
        lights.push({ x: x + ax * 1.4, y: H - .3, z: z + az * 1.4, r: c[0], g: c[1], b: c[2], i: 1.6, rad: 15, lamp: 1 });
      }
    }
  }
  {
    const n = lamps.length; const mPole = cityStd({ color: 0x55585e, roughness: .45, metalness: .7 });
    const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(.07, .11, 1, 6).translate(0, .5, 0), mPole, n);
    const fixtures = new THREE.InstancedMesh(unitBox, mPole, 2 * n);
    const glowM = new THREE.MeshBasicMaterial({ color: 0xffffff }); const glow = new THREE.InstancedMesh(unitBox, glowM, n);
    const ob = new THREE.Object3D(); const cW = new THREE.Color(2.6, 2.4, 2.1), cS = new THREE.Color(2.8, 1.6, .7);
    lamps.forEach((l, i) => {
      const ang = Math.atan2(l.ax, l.az);
      ob.position.set(l.x, 0, l.z); ob.rotation.set(0, ang, 0); ob.scale.set(1, l.H, 1); ob.updateMatrix(); pole.setMatrixAt(i, ob.matrix);
      ob.position.set(l.x + l.ax * .8, l.H - .1, l.z + l.az * .8); ob.scale.set(.08, .08, 1.7); ob.updateMatrix(); fixtures.setMatrixAt(i, ob.matrix);
      ob.position.set(l.x + l.ax * 1.5, l.H - .2, l.z + l.az * 1.5); ob.scale.set(.32, .14, .7); ob.updateMatrix(); fixtures.setMatrixAt(n + i, ob.matrix);
      ob.position.set(l.x + l.ax * 1.5, l.H - .28, l.z + l.az * 1.5); ob.scale.set(.26, .02, .6); ob.updateMatrix(); glow.setMatrixAt(i, ob.matrix);
      glow.setColorAt(i, l.warm ? cS : cW);
    });
    for (const m of [pole, fixtures, glow]) { m.computeBoundingSphere(); scene.add(m); }
    W.lamps = lamps; W.lampGlow = glowM;
  }

  // ---- 信号機 ----
  const heads = []; // {sg, grp, type:'car'|'ped', lampIdx}
  const P = [], A = [], H = [], LMP = []; // 柱・腕・灯器箱・灯
  for (const sg of W.signals) for (const a of sg.arms) {
    if (!a.cw) continue; const c = a.cw; const [lx, lz] = [c.lx, c.lz];
    // 柱：外向き方向に走る車の左側の路肩
    const px = c.x + lx * (c.w / 2 + .9) + c.dx * 2.6, pz = c.z + lz * (c.w / 2 + .9) + c.dz * 2.6;
    if (W.buildingAt(px, pz)) continue;
    const armLen = Math.min(c.w * .55, 6);
    P.push([px, pz, 6]);
    A.push([px - lx * armLen / 2, 5.9, pz - lz * armLen / 2, lx, lz, armLen]);
    const hx = px - lx * armLen * .85, hz = pz - lz * armLen * .85; const fa = Math.atan2(-c.dx, -c.dz); // 交差点側を向く
    H.push([hx, 5.6, hz, fa, 1.25, .42, .32]);
    const base = LMP.length;
    for (let k = 0; k < 3; k++) { const t = (k - 1) * .4; LMP.push([hx + lx * t - c.dx * .17, 5.6, hz + lz * t - c.dz * .17, fa]); }
    heads.push({ sg: sg.id, grp: a.grp, type: 'car', base, x: hx, z: hz });
    // 歩行者用
    const pa = Math.atan2(-lx, -lz);
    H.push([px - lx * .25, 2.9, pz - lz * .25, pa, .4, .8, .25]);
    const pb = LMP.length; LMP.push([px - lx * .38, 3.1, pz - lz * .38, pa, 1]); LMP.push([px - lx * .38, 2.7, pz - lz * .38, pa, 1]);
    heads.push({ sg: sg.id, grp: a.grp, type: 'ped', base: pb });
  }
  const mSig = cityStd({ color: 0x3c3f44, roughness: .5, metalness: .6 });
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(.12, .14, 1, 8).translate(0, .5, 0), mSig, P.length);
  const arm = new THREE.InstancedMesh(unitBox, mSig, A.length);
  const box = new THREE.InstancedMesh(unitBox, cityStd({ color: 0x24262a, roughness: .4, metalness: .5 }), H.length);
  const lampG = new THREE.CylinderGeometry(.14, .14, .06, 12).rotateX(Math.PI / 2);
  const lamp = new THREE.InstancedMesh(lampG, new THREE.MeshBasicMaterial({ color: 0xffffff }), LMP.length);
  const ob = new THREE.Object3D();
  P.forEach((p, i) => { ob.position.set(p[0], 0, p[1]); ob.rotation.set(0, 0, 0); ob.scale.set(1, p[2], 1); ob.updateMatrix(); pole.setMatrixAt(i, ob.matrix); });
  A.forEach((p, i) => { ob.position.set(p[0], p[1], p[2]); ob.rotation.set(0, Math.atan2(p[3], p[4]), 0); ob.scale.set(.12, .12, p[5]); ob.updateMatrix(); arm.setMatrixAt(i, ob.matrix); });
  H.forEach((p, i) => { ob.position.set(p[0], p[1], p[2]); ob.rotation.set(0, p[3], 0); ob.scale.set(p[4], p[5], p[6]); ob.updateMatrix(); box.setMatrixAt(i, ob.matrix); });
  LMP.forEach((p, i) => { ob.position.set(p[0], p[1], p[2]); ob.rotation.set(0, p[3], 0); ob.scale.set(p[4] ? 1.1 : 1, p[4] ? 1.1 : 1, 1); ob.updateMatrix(); lamp.setMatrixAt(i, ob.matrix); });
  for (const m of [pole, arm, box, lamp]) { m.computeBoundingSphere(); scene.add(m); }

  // ---- ガードレール・縁石 ----
  const rails = [], posts = [], curbs = [];
  for (const E of W.edges) {
    if (!E.drive || E.w < 5.5) continue;
    const ta = trimAt(E.a) + 1, tb = E.len - trimAt(E.b) - 1;
    const isMajor = MAJOR.has(E.cls);
    for (let s = ta; s < tb - 2; s += 2) {
      W.edgePoint(E, s + 1, o); const [lx, lz] = left(o.dx, o.dz); const ang = Math.atan2(o.dx, o.dz);
      for (const sd of [1, -1]) {
        const cx = o.x + lx * sd * (E.w / 2 + .1), cz = o.z + lz * sd * (E.w / 2 + .1);
        const ox = o.x + lx * sd * (E.w / 2 + 1.2), oz = o.z + lz * sd * (E.w / 2 + 1.2);
        if (W.road(ox, oz) > .4 || W.buildingAt(cx, cz)) continue;
        curbs.push([cx, cz, ang]);
        if (isMajor && ((s / 2 | 0) % 7 !== 0)) { const gx = o.x + lx * sd * (E.w / 2 + .45), gz = o.z + lz * sd * (E.w / 2 + .45); rails.push([gx, gz, ang]); posts.push([gx + o.dx * -1, gz + o.dz * -1]); }
      }
    }
  }
  {
    const mC = cityStd({ color: 0x4a4a48, roughness: .7 }, .5);
    const cm = new THREE.InstancedMesh(new THREE.BoxGeometry(.22, .16, 2.02), mC, curbs.length);
    curbs.forEach((c, i) => { ob.position.set(c[0], .08, c[1]); ob.rotation.set(0, c[2], 0); ob.scale.set(1, 1, 1); ob.updateMatrix(); cm.setMatrixAt(i, ob.matrix); });
    const mR = cityStd({ color: 0xd8d8d4, roughness: .35, metalness: .5 });
    const rm = new THREE.InstancedMesh(new THREE.BoxGeometry(.06, .3, 2.02), mR, rails.length);
    rails.forEach((c, i) => { ob.position.set(c[0], .72, c[1]); ob.rotation.set(0, c[2], 0); ob.updateMatrix(); rm.setMatrixAt(i, ob.matrix); });
    const pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(.05, .05, .85, 6).translate(0, .425, 0), mR, posts.length);
    posts.forEach((c, i) => { ob.position.set(c[0], 0, c[1]); ob.rotation.set(0, 0, 0); ob.updateMatrix(); pm.setMatrixAt(i, ob.matrix); });
    for (const m of [cm, rm, pm]) { m.computeBoundingSphere(); scene.add(m); }
  }

  // ---- 首都高（高架） ----
  {
    const deck = [], wall = [], pil = [], hl = []; const YD = 11;
    for (const E of W.edges) {
      if (!E.elev) continue;
      const p = E.pts;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3]; const L = Math.hypot(bx - ax, bz - az); if (L < .3) continue;
        const dx = (bx - ax) / L, dz = (bz - az) / L, ang = Math.atan2(dx, dz); const [lx, lz] = left(dx, dz);
        deck.push([(ax + bx) / 2, YD - .6, (az + bz) / 2, ang, E.w, 1.2, L + .3]);
        for (const sd of [1, -1]) wall.push([(ax + bx) / 2 + lx * sd * E.w / 2, YD + .5, (az + bz) / 2 + lz * sd * E.w / 2, ang, .3, 1, L + .3]);
      }
      for (let s = 10; s < E.len; s += 28) {
        W.edgePoint(E, s, o); if (W.buildingAt(o.x, o.z)) continue; const ang = Math.atan2(o.dx, o.dz);
        pil.push([o.x, (YD - 1.2) / 2, o.z, ang, 2.2, YD - 1.2, 2.2]);
        pil.push([o.x, YD - 1.6, o.z, ang + Math.PI / 2, E.w + 1, .9, 2.4]);
        if (((s / 28) | 0) % 2 === 0) { const [lx, lz] = left(o.dx, o.dz); hl.push([o.x + lx * (E.w / 2 - .3), YD + 3.6, o.z + lz * (E.w / 2 - .3)]); }
      }
    }
    const mD = cityStd({ color: 0x5c5d60, roughness: .8, metalness: .1 }, .6);
    // Keep the original deck, wall and pillar order in a single draw.
    const structure = new THREE.InstancedMesh(unitBox, mD, deck.length + wall.length + pil.length);
    let slot = 0;
    for (const group of [deck, wall, pil]) for (const d of group) {
      ob.position.set(d[0], d[1], d[2]);
      ob.rotation.set(0, d[3], 0);
      ob.scale.set(d[4], d[5], d[6]);
      ob.updateMatrix();
      structure.setMatrixAt(slot++, ob.matrix);
    }
    structure.computeBoundingSphere();
    scene.add(structure);
    const hm = new THREE.InstancedMesh(new THREE.SphereGeometry(.25, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.6, .9) }), Math.max(1, hl.length));
    hl.forEach((d, i) => { ob.position.set(...d); ob.rotation.set(0, 0, 0); ob.scale.set(1, 1, 1); ob.updateMatrix(); hm.setMatrixAt(i, ob.matrix); }); hm.count = hl.length; scene.add(hm);
    // 高架の柱（ポール）
    const pp = new THREE.InstancedMesh(new THREE.CylinderGeometry(.06, .06, 3.2, 6), mD, Math.max(1, hl.length));
    hl.forEach((d, i) => { ob.position.set(d[0], d[1] - 1.6, d[2]); ob.updateMatrix(); pp.setMatrixAt(i, ob.matrix); }); pp.count = hl.length; scene.add(pp);
  }

  // 信号灯の更新
  const C = { g: new THREE.Color(.1, 3.2, 2.2), y: new THREE.Color(4.5, 2.6, .1), r: new THREE.Color(5, .25, .15), off: new THREE.Color(.04, .045, .05) };
  function updateSignals(t) {
    // heads は交差点順。1回の更新内で車用と歩行者用の判定を共有する。
    let previous, st, first = -1, last;
    for (const h of heads) {
      const sg = W.signals[h.sg];
      if (sg !== previous) {
        st = W.signalState(sg, t);
        previous = sg;
      }
      if (h.type === 'car') {
        const s = st.g[h.grp];
        if (h.displayed === s) continue;
        h.displayed = s;
        lamp.setColorAt(h.base, s === 0 ? C.g : C.off); lamp.setColorAt(h.base + 1, s === 1 ? C.y : C.off); lamp.setColorAt(h.base + 2, s === 2 ? C.r : C.off);
      } else {
        const go = sg.scramble ? (st.ped && !(st.pedBlink && (t * 2 % 1) < .5)) : st.pedG[h.grp] === 1;
        if (h.displayed === go) continue;
        h.displayed = go;
        lamp.setColorAt(h.base, go ? C.off : C.r); lamp.setColorAt(h.base + 1, go ? C.g : C.off);
      }
      // Heads are stored in ascending lamp order.
      if (first < 0) first = h.base;
      last = h.base + (h.type === 'car' ? 2 : 1);
    }
    if (first >= 0) uploadSlots(lamp.instanceColor, first, last);
  }
  updateSignals(0);
  lamp.instanceColor?.setUsage(THREE.DynamicDrawUsage).onUpload(clearUploadedSlots);
  return { ground, updateSignals, heads, maskTex };
}
