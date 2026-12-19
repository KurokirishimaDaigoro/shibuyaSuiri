// 歩行者：インスタンス描画、歩道を歩く群衆＋スクランブル交差点を渡る人々
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pedMaterial } from './shaders.js';
import { rng, MAJOR } from './world.js';

const left = (dx, dz) => [dz, -dx];
function part(g, p, joint = 0, jy = 0) {
  g.deleteAttribute('uv');
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < a.length; i += 3) {
    a[i] = p; a[i+1] = joint; a[i+2] = jy;
  }
  g.setAttribute('aJ', new THREE.BufferAttribute(a, 3));
  return g;
}
export function pedGeometry() {
  const B = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const ps = [
    part(B(.15, .78, .17, .1, .47, 0), 2, 1, .86), part(B(.15, .78, .17, -.1, .47, 0), 2, 2, .86),
    part(B(.16, .09, .28, .1, .05, .04), 3, 1, .86), part(B(.16, .09, .28, -.1, .05, .04), 3, 2, .86),
    part(new THREE.CylinderGeometry(.2, .19, .62, 8).scale(1.1, 1, .7).translate(0, 1.16, 0), 1),
    part(B(.1, .6, .12, .27, 1.12, 0), 1, 3, 1.4), part(B(.1, .6, .12, -.27, 1.12, 0), 1, 4, 1.4),
    part(new THREE.SphereGeometry(.115, 10, 8).scale(1, 1.12, 1).translate(0, 1.6, 0), 0),
    part(new THREE.SphereGeometry(.125, 10, 6, 0, 6.3, 0, 1.6).translate(0, 1.63, -.01), 4),
    // 傘（右手で持つ）
    part(new THREE.ConeGeometry(.58, .28, 10, 1).translate(-.12, 2.12, .05), 5),
    part(new THREE.CylinderGeometry(.012, .012, .9, 4).translate(-.12, 1.6, .05), 6),
    part(B(.08, .3, .26, .25, 1.0, -.05), 7),
  ];
  return mergeGeometries(ps);
}

const COATS = [[.05, .05, .06], [.08, .08, .1], [.25, .22, .2], [.4, .36, .3], [.12, .14, .22], [.5, .5, .5], [.6, .58, .55], [.3, .08, .1], [.1, .2, .15], [.7, .65, .55], [.02, .02, .02], [.35, .3, .45]];
const UMB = [[.92, .94, .96], [.92, .94, .96], [.92, .94, .96], [.03, .03, .04], [.05, .07, .15], [.5, .05, .08], [.6, .5, .35], [.12, .3, .3], [.7, .3, .5]];

// 描画前の複数更新で未転送の色を落とさず、転送範囲を一つに保つ。
function uploadColors(attribute, first, last) {
  const start = first * attribute.itemSize;
  const end = (last + 1) * attribute.itemSize;
  const pending = attribute.updateRanges[0];
  if (pending) {
    const limit = Math.max(end, pending.start + pending.count);
    pending.start = Math.min(start, pending.start);
    pending.count = limit - pending.start;
  } else {
    attribute.addUpdateRange(start, end - start);
  }
  attribute.needsUpdate = true;
}

export class Crowd {
  constructor(world, scene, n = 420, nScr = 130) {
    this.W = world; this.R = rng(99); this.o = {};
    this.walkEdges = world.edges.filter(e => !e.elev && (e.drive || e.cls === 'footway' || e.cls === 'pedestrian') && e.len > 4);
    this.weights = this.walkEdges.map(e => { const p = e.pts; const d = Math.hypot(p[0], p[1]); return e.len * (e.cls === 'pedestrian' || e.cls === 'footway' ? 2 : MAJOR.has(e.cls) ? 1.5 : 1) * (1 + 6 * Math.exp(-d / 200)); });
    this.wsum = this.weights.reduce((a, b) => a + b, 0);
    const N = n + nScr; this.N = N;
    const g = pedGeometry(); this.aP = new Float32Array(N * 4); const c1 = new Float32Array(N * 3), c2 = new Float32Array(N * 3);
    g.setAttribute('aP', new THREE.InstancedBufferAttribute(this.aP, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aC1', new THREE.InstancedBufferAttribute(c1, 3)); g.setAttribute('aC2', new THREE.InstancedBufferAttribute(c2, 3));
    this.mesh = new THREE.InstancedMesh(g, pedMaterial(), N); this.mesh.frustumCulled = false; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
    this.peds = [];
    this.owners = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      const p = { i, x: 0, z: 0, h: 0, ph: this.R() * 6, hp: 40, dead: false, deadT: 0, panic: 0, free: false, sp: 1.1 + this.R() * .6, um: this.R(), scr: i >= n, wait: 0, dodge: 0, dx: 0, dz: 0 };
      p.coat = COATS[Math.floor(this.R() * COATS.length)];
      p.umbrella = UMB[Math.floor(this.R() * UMB.length)];
      c1.set(p.coat, i * 3); c2.set(p.umbrella, i * 3);
      this.owners[i] = i;
      this.peds.push(p);
      if (p.scr) this.initScr(p); else this.spawn(p, 0, 0, 0, 600);
    }
    this.ob = new THREE.Object3D();
  }
  pick() { let r = this.R() * this.wsum; for (let i = 0; i < this.weights.length; i++) { r -= this.weights[i]; if (r <= 0) return this.walkEdges[i]; } return this.walkEdges[0]; }
  offsetFor(E, side) { return E.drive ? side * (E.w / 2 + 1.2 + this.R() * 1.3) : side * (this.R() - .5) * Math.min(E.w * .8, 3); }
  spawn(p, px, pz, rmin, rmax) {
    for (let t = 0; t < 50; t++) {
      const E = this.pick(); const s = this.R() * E.len; this.W.edgePoint(E, s, this.o);
      const d = Math.hypot(this.o.x - px, this.o.z - pz); if (d < rmin || d > rmax) continue;
      p.e = E; p.dir = this.R() < .5 ? 1 : -1; p.s = p.dir > 0 ? s : E.len - s; p.side = this.R() < .5 ? 1 : -1; p.off = this.offsetFor(E, p.side);
      if (!this.ok(p)) continue;
      this.pos(p); p.rx = p.x; p.rz = p.z; return;
    }
    // 条件に合う場所が見つからなくても、道の上には置く（歩く道が未設定のまま残らないように）
    const E = this.pick();
    p.e = E; p.dir = 1; p.s = this.R() * E.len; p.side = 1;
    p.off = this.offsetFor(E, 1);
    this.pos(p);
    if (this.W.buildingAt(p.x, p.z)) {
      p.side = -1; p.off = -p.off; this.pos(p);
    }
    p.rx = p.x; p.rz = p.z;
  }
  ok(p) { this.pos(p); return !this.W.buildingAt(p.x, p.z) && (p.e.drive ? this.W.road(p.x, p.z) < .5 : true); }
  pos(p) {
    const E = p.e; const ss = p.dir > 0 ? p.s : E.len - p.s; this.W.edgePoint(E, ss, this.o);
    let dx = this.o.dx, dz = this.o.dz; if (p.dir < 0) { dx = -dx; dz = -dz; } const [lx, lz] = left(dx, dz);
    p.x = this.o.x + lx * p.off; p.z = this.o.z + lz * p.off; p.h = Math.atan2(dx, dz);
  }
  initScr(p) {
    const sg = this.W.signals.find(s => s.scramble); this.sg = sg; if (!sg || !sg.corners) { p.scr = false; this.spawn(p, 0, 0, 0, 300); return; }
    const k = Math.floor(this.R() * sg.corners.length); p.corner = k; const c = sg.corners[k];
    const a = this.R() * 6.28, r = Math.sqrt(this.R()) * 5.5; p.x = c[0] + Math.cos(a) * r; p.z = c[1] + Math.sin(a) * r; p.rx = p.x; p.rz = p.z;
    p.h = Math.atan2(sg.x - p.x, sg.z - p.z); p.tx = null; p.state = 'wait';
  }
  // 描画枠のみ詰める。歩行者の番号とシミュレーション順は維持する。
  drawSlot(p, motion, umbrella) {
    const slot = this.mesh.count++;
    const {aC1, aC2, aP} = this.mesh.geometry.attributes;
    if (this.owners[slot] !== p.i) {
      this.owners[slot] = p.i;
      aC1.array.set(p.coat, slot * 3);
      aC2.array.set(p.umbrella, slot * 3);
      // 描画枠は昇順に埋めるので、変更した両端だけを記録する。
      if (this.firstColor < 0) this.firstColor = slot;
      this.lastColor = slot;
    }
    aP.setXYZW(slot, p.ph, motion, umbrella, 1);
    return slot;
  }
  update(dt, t, focus, rain, threats) {
    const sg = this.sg; const st = sg ? this.W.signalState(sg, t) : null;
    const ob = this.ob;
    this.mesh.count = 0;
    this.firstColor = -1;
    for (const p of this.peds) {
      let moving = true;
      if (p.dead) {
        // 倒れた人：しばらく残り、見えない所で起き上がって別の場所へ
        p.deadT += dt; const far = Math.hypot(p.x - focus.x, p.z - focus.z) > 140;
        if (p.deadT > 120 || (p.deadT > 40 && far)) { p.dead = false; p.hp = 40; p.free = false; p.panic = 0; if (p.scr) { p.scr = false; } this.spawn(p, focus.x, focus.z, 120, 220); p.rx = p.x; p.rz = p.z; }
        else {
          if (Math.hypot(p.x - focus.x, p.z - focus.z) >= 170) continue;
          const k = Math.min(1, p.deadT / .45);
          const slot = this.drawSlot(p, 0, 0);
          ob.position.set(p.x, .1 * k, p.z); ob.rotation.set(-p.fall * 1.45 * k * k, p.rh, 0, 'YXZ'); ob.scale.setScalar(1); ob.updateMatrix(); this.mesh.setMatrixAt(slot, ob.matrix); continue;
        }
      }
      if (p.panic > 0 || p.free) {
        // パニック：音のした方から走って逃げる（道から外れて自由に動く）
        p.panic -= dt; const sp = p.panic > 0 ? 4.6 : 1.3; p.free = true;
        if (p.panic > 0) { let dh = p.fleeH - p.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); p.h += dh * Math.min(1, dt * 5); }
        const nx = p.x + Math.sin(p.h) * sp * dt, nz = p.z + Math.cos(p.h) * sp * dt;
        if (this.W.buildingAt(nx, nz)) { p.h += 1.6 + this.R(); p.fleeH = p.h; } else { p.x = nx; p.z = nz; }
        if (p.panic <= 0 && Math.hypot(p.x - focus.x, p.z - focus.z) > 70) { p.free = false; p.scr = false; this.spawn(p, focus.x, focus.z, 90, 200); p.rx = p.x; p.rz = p.z; }
        p.rx = p.x; p.rz = p.z; let dh = p.h - (p.rh ?? p.h); dh = Math.atan2(Math.sin(dh), Math.cos(dh)); p.rh = (p.rh ?? p.h) + dh * Math.min(1, dt * 10);
        p.ph += dt * sp * (p.panic > 0 ? 2.4 : 4.2);
        if (Math.hypot(p.rx - focus.x, p.rz - focus.z) >= 170) continue;
        const slot = this.drawSlot(p, p.panic > 0 ? 1 : .55, p.panic <= 0 && p.um < rain * 1.1 - .1 ? 1 : 0);
        ob.position.set(p.rx, 0, p.rz); ob.rotation.set(p.panic > 0 ? .2 : 0, p.rh, 0, 'YXZ'); const sc = .93 + (p.i % 7) * .025; ob.scale.set(sc, sc, sc); ob.updateMatrix(); this.mesh.setMatrixAt(slot, ob.matrix); continue;
      }
      if (p.scr && sg && sg.corners) {
        if (p.state === 'wait') {
          moving = false; p.h += (Math.atan2(sg.x - p.x, sg.z - p.z) - p.h) * 0; // 待機
          if (st.ped && !st.pedBlink && this.R() < dt * 1.5) {
            let k = Math.floor(this.R() * sg.corners.length); if (k === p.corner) k = (k + 1 + Math.floor(this.R() * (sg.corners.length - 1))) % sg.corners.length;
            const c = sg.corners[k]; const a = this.R() * 6.28, r = Math.sqrt(this.R()) * 5; p.tx = c[0] + Math.cos(a) * r; p.tz = c[1] + Math.sin(a) * r; p.corner = k; p.state = 'go'; p.sp = 1.3 + this.R() * .5;
          }
        } else {
          const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz);
          const sp = p.sp * (st.pedBlink || !st.ped ? 1.7 : 1);
          if (d < .4) { p.state = 'wait'; moving = false; }
          else { p.x += dx / d * sp * dt; p.z += dz / d * sp * dt; p.h = Math.atan2(dx, dz); }
        }
      } else {
        const dF = Math.hypot(p.x - focus.x, p.z - focus.z);
        if (dF > 230) { this.spawn(p, focus.x, focus.z, 90, 200); }
        p.s += p.sp * dt;
        if (p.s >= p.e.len) {
          const n = p.dir > 0 ? p.e.b : p.e.a; const opts = this.W.nodeEdges[n].filter(i => this.W.edges[i] !== p.e && !this.W.edges[i].elev && (this.W.edges[i].drive || this.W.edges[i].cls === 'footway' || this.W.edges[i].cls === 'pedestrian'));
          if (opts.length) { const E = this.W.edges[opts[Math.floor(this.R() * opts.length)]]; p.e = E; p.dir = E.a === n ? 1 : -1; p.s = 0; p.off = this.offsetFor(E, p.side); }
          else { p.dir = -p.dir; p.s = 0; p.side = -p.side; p.off = -p.off; }
        }
        this.pos(p);
        if (this.W.buildingAt(p.x, p.z)) { p.off *= .3; this.pos(p); }
      }
      // 車やプレイヤーから逃げる
      for (const th of threats) {
        const dx = p.x - th.x, dz = p.z - th.z, d2 = dx * dx + dz * dz;
        if (d2 < th.r * th.r && th.v > 3) { const d = Math.sqrt(d2) || 1; p.dodge = .6; p.ddx = dx / d * 6; p.ddz = dz / d * 6; }
      }
      if (p.dodge > 0) { p.dodge -= dt; p.x += p.ddx * dt; p.z += p.ddz * dt; if (!p.scr) p.off += (p.ddx * Math.cos(p.h) - p.ddz * Math.sin(p.h)) * dt * 0; }
      const k = p.scr ? 1 : Math.min(1, dt * 10);
      p.rx = (p.rx ?? p.x) + (p.x - (p.rx ?? p.x)) * k; p.rz = (p.rz ?? p.z) + (p.z - (p.rz ?? p.z)) * k;
      if (p.dodge > 0 && !p.scr) { p.rx = p.x; p.rz = p.z; }
      let dh = p.h - (p.rh ?? p.h); dh = Math.atan2(Math.sin(dh), Math.cos(dh)); p.rh = (p.rh ?? p.h) + dh * Math.min(1, dt * 8);
      if (moving) p.ph += dt * p.sp * 4.2 * (p.dodge > 0 ? 2 : 1);
      if (Math.hypot(p.rx - focus.x, p.rz - focus.z) >= 170) continue;
      const slot = this.drawSlot(p, moving ? .55 : 0, p.um < rain * 1.1 - .1 ? 1 : 0);
      ob.position.set(p.rx, 0, p.rz); ob.rotation.set(0, p.rh, 0, 'YXZ'); const sc = .93 + (p.i % 7) * .025; ob.scale.set(sc, sc, sc); ob.updateMatrix(); this.mesh.setMatrixAt(slot, ob.matrix);
    }
    if (!this.mesh.count) return;
    const {aP, aC1, aC2} = this.mesh.geometry.attributes;
    const matrix = this.mesh.instanceMatrix;
    matrix.clearUpdateRanges();
    matrix.addUpdateRange(0, this.mesh.count * matrix.itemSize);
    matrix.needsUpdate = true;
    aP.clearUpdateRanges();
    aP.addUpdateRange(0, this.mesh.count * aP.itemSize);
    aP.needsUpdate = true;
    if (this.firstColor >= 0) {
      uploadColors(aC1, this.firstColor, this.lastColor);
      uploadColors(aC2, this.firstColor, this.lastColor);
    }
  }
  // ---- 戦闘・ステルス用 ----
  kill(p, fromH) { if (p.dead) return; p.dead = true; p.deadT = 0; p.panic = 0; p.free = false; let d = fromH - p.rh; d = Math.atan2(Math.sin(d), Math.cos(d)); p.fall = Math.cos(d) > 0 ? -1 : 1; p.x = p.rx; p.z = p.rz; }
  // 音や暴力：半径r以内の人を逃がす（近いほど確実に）
  scare(x, z, r, dur = 6) {
    for (const p of this.peds) { if (p.dead) continue; const dx = p.rx - x, dz = p.rz - z, d = Math.hypot(dx, dz); if (d > r || this.R() > 1.15 - d / r) continue; p.panic = dur * (.6 + this.R() * .6); p.fleeH = Math.atan2(dx, dz) + (this.R() - .5) * .8; if (!p.free) { p.x = p.rx; p.z = p.rz; p.h = p.rh; } p.free = true; }
  }
  // 半径r以内の生きている人
  around(x, z, r, out = []) { out.length = 0; const r2 = r * r; for (const p of this.peds) { if (p.dead) continue; const dx = p.rx - x, dz = p.rz - z; if (dx * dx + dz * dz < r2) out.push(p); } return out; }
}
