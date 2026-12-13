// ミッション：「黄色い車を追え」
import * as THREE from 'three';
import { MAJOR } from './world.js';

const $ = (s) => document.querySelector(s);
const YELLOW = [1.0, .72, .02];
const LIMIT = 100;

export class Mission {
  constructor(scene, traffic, fx) {
    this.T = traffic; this.fx = fx; this.state = 'wait'; this.timer = 4; this.reward = 0; this.round = 0; this.car = null;
    // 目標の上に浮かぶマーカー（下向きの矢印＋輪）
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.4, .2) });
    const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.ConeGeometry(.55, 1.1, 4).rotateX(Math.PI), m)); const ring = new THREE.Mesh(new THREE.TorusGeometry(.9, .07, 6, 24).rotateX(Math.PI / 2), m); ring.position.y = -1; g.add(ring);
    g.visible = false; scene.add(g); this.marker = g;
    this.panel = $('#mission');
  }
  start(px, pz) {
    const cands = this.T.cars.filter(c => c.ai && !c.parked && (c.type === 'sedan' || c.type === 'kei') && (MAJOR.has(c.e.cls) || c.e.w >= 8));
    let best = null, bd = 1e9;
    for (const c of cands) { const d = Math.hypot(c.rx - px, c.rz - pz); const score = Math.abs(d - 150); if (d > 90 && score < bd) { bd = score; best = c; } }
    if (!best) { this.timer = 2; return; }
    this.round++;
    this.car = best; best.mission = true; best.ignoreRed = true; best.origCol = best.col; this.T.setColor(best, YELLOW);
    this.state = 'active'; this.time = LIMIT - Math.min(30, this.round * 5);
    this.panel.hidden = false; $('#mTitle').textContent = '黄色い車を追え'; $('#mSub').textContent = '黄色い車に追いついて止めろ';
    this.fx.banner('MISSION ' + this.round, '黄色い車を追え', 'start');
  }
  end(ok) {
    const c = this.car; this.state = ok ? 'success' : 'fail'; this.timer = ok ? 7 : 5; this.marker.visible = false;
    if (ok) {
      const gain = 8000 + Math.round(this.time) * 100; this.reward += gain;
      this.fx.banner('追跡成功', `報酬 ¥${gain.toLocaleString()}　残り ${Math.ceil(this.time)}秒`, 'win'); this.fx.burst(c.rx, 1, c.rz); this.fx.slowmo(1.4);
      c.boost = 0; c.stopT = 3;
    } else this.fx.banner('追跡失敗', 'ターゲットを見失った', 'lose');
    $('#mReward').textContent = '¥' + this.reward.toLocaleString();
    setTimeout(() => { if (c) { c.mission = false; c.ignoreRed = false; c.boost = 1; this.T.setColor(c, c.origCol); } }, ok ? 3500 : 0);
    this.panel.hidden = true;
  }
  update(dt, px, pz, inCar) {
    if (this.state !== 'active') { this.timer -= dt; if (this.timer <= 0) this.start(px, pz); return null; }
    const c = this.car; this.time -= dt;
    const d = Math.hypot(c.rx - px, c.rz - pz);
    c.boost = d < 50 ? 1.45 : d < 120 ? 1.15 : .9; // 近づくと逃げる
    $('#mDist').textContent = Math.round(d) + ' m';
    const s = Math.max(0, this.time); $('#mTime').textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(Math.floor(s % 60)).padStart(2, '0');
    $('#mBar').style.width = (s / LIMIT * 100) + '%'; $('#mBar').classList.toggle('low', s < 20);
    this.marker.visible = true; this.marker.position.set(c.rx, 4.2 + Math.sin(performance.now() / 250) * .3, c.rz); this.marker.rotation.y += dt * 2.5;
    if (d < (inCar ? 7 : 3.5)) this.end(true);
    else if (this.time <= 0) this.end(false);
    return c;
  }
}

// 演出：バナー、火花、スロー
export class FX {
  constructor(scene) {
    this.scene = scene; this.slow = 0;
    const N = 160; this.N = N;
    this.sparks = new THREE.InstancedMesh(new THREE.BoxGeometry(.06, .06, .5), new THREE.MeshBasicMaterial({ color: 0xffffff }), N); this.sparks.count = 0; this.sparks.frustumCulled = false; scene.add(this.sparks);
    this.p = []; this.ob = new THREE.Object3D();
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1, .08, 6, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.5, .3), transparent: true })); this.ring.visible = false; scene.add(this.ring);
  }
  banner(a, b, kind) {
    const el = $('#banner'); el.className = ''; el.innerHTML = ''; const h = document.createElement('div'); h.className = 'bh'; h.textContent = a; const s = document.createElement('div'); s.className = 'bs'; s.textContent = b; el.append(h, s);
    void el.offsetWidth; el.className = 'show ' + kind;
    if (kind === 'win') { const f = $('#flash'); f.className = ''; void f.offsetWidth; f.className = 'go'; }
    clearTimeout(this.bt); this.bt = setTimeout(() => { el.className = ''; }, kind === 'start' ? 2600 : 4200);
  }
  burst(x, y, z) {
    this.p = []; for (let i = 0; i < this.N; i++) { const a = Math.random() * 6.28, e = Math.random() * 1.2 + .2, s = 6 + Math.random() * 14; this.p.push({ x, y, z, vx: Math.cos(a) * Math.cos(e) * s, vy: Math.sin(e) * s, vz: Math.sin(a) * Math.cos(e) * s, t: 1 + Math.random() * .8, c: Math.random() }); }
    this.sparks.count = this.N; this.ring.visible = true; this.ring.position.set(x, .3, z); this.ringT = 0;
  }
  slowmo(t) { this.slow = t; }
  update(dt) {
    if (this.slow > 0) this.slow -= dt;
    if (this.sparks.count) {
      let alive = 0; const ob = this.ob; const col = new THREE.Color();
      this.p.forEach((p, i) => { p.t -= dt; p.vy -= 18 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < .05) { p.y = .05; p.vy *= -.35; p.vx *= .7; p.vz *= .7; }
        const s = Math.max(0, p.t); if (s > 0) alive++; ob.position.set(p.x, p.y, p.z); ob.lookAt(p.x + p.vx, p.y + p.vy, p.z + p.vz); ob.scale.setScalar(s); ob.updateMatrix(); this.sparks.setMatrixAt(i, ob.matrix);
        col.setRGB(6, 3 + p.c * 3, .5 + p.c * 2); this.sparks.setColorAt(i, col); });
      this.sparks.instanceMatrix.needsUpdate = true; if (this.sparks.instanceColor) this.sparks.instanceColor.needsUpdate = true;
      if (!alive) this.sparks.count = 0;
    }
    if (this.ring.visible) { this.ringT += dt; const s = 1 + this.ringT * 22; this.ring.scale.set(s, 1, s); this.ring.material.opacity = Math.max(0, 1 - this.ringT * 1.4); if (this.ringT > .8) this.ring.visible = false; }
    return this.slow > 0 ? .3 : 1;
  }
}
