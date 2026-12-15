// 戦闘：近接（素手・ナイフ）、射撃（ヒットスキャン）、ダメージ、エフェクト
import * as THREE from 'three';
import { T } from './tuning.js';

const wrapH = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const V = new THREE.Vector3();

// 使い回すパーティクル（火花・血しぶき・薬莢）
class Particles {
  constructor(scene, n, geo, mat, grav, bounce) {
    this.mesh = new THREE.InstancedMesh(geo, mat, n); this.mesh.count = 0; this.mesh.frustumCulled = false; scene.add(this.mesh);
    this.n = n; this.p = []; this.grav = grav; this.bounce = bounce; this.ob = new THREE.Object3D(); this.c = new THREE.Color(); this.k = 0;
    this.mesh.setColorAt(0, this.c.setRGB(1, 1, 1));
  }
  add(x, y, z, vx, vy, vz, life, r, g, b, s = 1) {
    const q = { x, y, z, vx, vy, vz, t: life, life, r, g, b, s }; if (this.p.length < this.n) this.p.push(q); else { this.p[this.k] = q; this.k = (this.k + 1) % this.n; }
  }
  update(dt) {
    const ob = this.ob; let i = 0;
    for (const q of this.p) {
      q.t -= dt; if (q.t <= 0) continue;
      q.vy -= this.grav * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.y < .02) { q.y = .02; q.vy *= -this.bounce; q.vx *= .5; q.vz *= .5; }
      const s = q.s * Math.min(1, q.t / q.life * 2);
      ob.position.set(q.x, q.y, q.z); ob.lookAt(q.x + q.vx + 1e-4, q.y + q.vy, q.z + q.vz); ob.scale.set(s, s, s * (1 + Math.hypot(q.vx, q.vy, q.vz) * .04)); ob.updateMatrix();
      this.mesh.setMatrixAt(i, ob.matrix); this.mesh.setColorAt(i, this.c.setRGB(q.r, q.g, q.b)); i++;
    }
    this.p = this.p.filter(q => q.t > 0); this.k = 0;
    this.mesh.count = i; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

export class Combat {
  constructor(scene, world, traffic, crowd, sound) {
    this.scene = scene; this.W = world; this.traffic = traffic; this.crowd = crowd; this.sound = sound;
    this.actors = []; // 人・ロボ・ドローン（{x,z,y,h,r,top,dead,hit()}）
    this.listeners = []; // (event) => {}
    this.sparks = new Particles(scene, 220, new THREE.BoxGeometry(.03, .03, .22), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), 12, .3);
    this.blood = new Particles(scene, 160, new THREE.SphereGeometry(.035, 5, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }), 14, 0);
    this.shells = new Particles(scene, 60, new THREE.CylinderGeometry(.008, .008, .03, 6).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc8a040, metalness: 1, roughness: .3 }), 14, .45);
    // 曳光弾
    this.tr = new THREE.InstancedMesh(new THREE.BoxGeometry(.04, .04, 1).translate(0, 0, .5), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 24);
    this.tr.count = 0; this.tr.frustumCulled = false; scene.add(this.tr); this.trs = []; this.trc = new THREE.Color();
    // マズルフラッシュ（立体の星形）
    const fg = new THREE.OctahedronGeometry(.11, 0).scale(1, 1, 2.6);
    this.flashM = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 5, 1.6), toneMapped: false })); this.flashM.visible = false; scene.add(this.flashM);
    this.flashL = new THREE.PointLight(0xffb060, 0, 14, 1.6); scene.add(this.flashL); this.flashT = 0; this.flashPos = new THREE.Vector3();
    // 血だまり（濡れた路面に広がる薄い円盤）
    this.pools = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, .012, 18), new THREE.MeshStandardMaterial({ color: 0x6a0410, emissive: 0x2a0004, roughness: .08, metalness: .3 }), 60);
    this.pools.count = 0; this.pools.frustumCulled = false; scene.add(this.pools); this.poolList = []; this.ob = new THREE.Object3D();
    this.hitstop = 0; this.flashes = []; // ground lights
  }
  on(f) { this.listeners.push(f); }
  emit(e) { for (const f of this.listeners) f(e); }
  add(a) { this.actors.push(a); }
  remove(a) { const i = this.actors.indexOf(a); if (i >= 0) this.actors.splice(i, 1); }
  clearEffects() { this.poolList = []; this.pools.count = 0; }

  // ---- ダメージ ----
  damage(victim, dmg, src, info) {
    if (victim.dead) return false;
    victim.hp -= dmg; victim.hurtT = .25; victim.lastHit = { src, t: performance.now() };
    if (victim.onHurt) victim.onHurt(src, dmg);
    const killed = victim.hp <= 0;
    if (killed) { if (victim.die) victim.die(Math.atan2(victim.x - (src?.x ?? victim.x), victim.z - (src?.z ?? victim.z)) + Math.PI); this.emit({ type: 'kill', victim, killer: src, weapon: info.weapon, car: info.car, x: victim.x, z: victim.z, mob: false }); if (victim.kind === 'human') this.pool(victim.x, victim.z); }
    else this.emit({ type: 'hurt', victim, killer: src, weapon: info.weapon, car: info.car, x: victim.x, z: victim.z });
    return killed;
  }
  bleed(x, y, z, dx, dz, n = 10) { for (let i = 0; i < n; i++) this.blood.add(x, y, z, dx * 2 + (Math.random() - .5) * 2.5, Math.random() * 2.5, dz * 2 + (Math.random() - .5) * 2.5, .5 + Math.random() * .5, .25, .01, .02, .8 + Math.random()); }
  spark(x, y, z, nx, ny, nz, n = 10, col = [6, 4, 1.5]) { for (let i = 0; i < n; i++) this.sparks.add(x, y, z, nx * 3 + (Math.random() - .5) * 6, ny * 3 + Math.random() * 4, nz * 3 + (Math.random() - .5) * 6, .2 + Math.random() * .3, col[0], col[1], col[2], .7 + Math.random() * .6); }
  pool(x, z) { const q = { x, z, t: 0, r: .7 + Math.random() * .5 }; this.poolList.push(q); if (this.poolList.length > 60) this.poolList.shift(); }

  // ---- 近接 ----
  // 正面の扇形にいる一番近い相手を殴る／刺す
  melee(att, weapon) {
    const W = T.weapons[weapon]; if (!W) return null;
    att.attack(weapon); this.sound?.swing(weapon, att.x, att.z);
    const fx = Math.sin(att.h), fz = Math.cos(att.h);
    let best = null, bd = 1e9, mob = null;
    for (const a of this.actors) {
      if (a === att || a.dead || a.kind === 'drone') continue; const dx = a.x - att.x, dz = a.z - att.z, d = Math.hypot(dx, dz);
      if (d > W.range + .4 || (dx * fx + dz * fz) / (d || 1) < .45) continue; if (d < bd) { bd = d; best = a; }
    }
    for (const p of this.crowd.around(att.x, att.z, W.range + .4)) { const dx = p.rx - att.x, dz = p.rz - att.z, d = Math.hypot(dx, dz); if ((dx * fx + dz * fz) / (d || 1) < .45) continue; if (d < bd) { bd = d; best = null; mob = p; } }
    const ev = { type: 'melee', actor: att, weapon, x: att.x, z: att.z, hit: !!(best || mob) };
    if (best) {
      // 背後からか：相手の向きと、相手→自分の方向が逆
      const back = Math.cos(wrapH(best.h - Math.atan2(best.x - att.x, best.z - att.z))) > .55 && best.kind === 'human';
      let dmg = W.dmg * (att.skill === 'fighter' ? 1.4 : 1);
      if (weapon === 'knife' && back) { if (best.skill === 'guard' && !best.guardUsed) { best.guardUsed = true; dmg = 60; } else dmg = W.back; }
      this.hitstop = Math.max(this.hitstop, weapon === 'knife' ? .09 : .06);
      if (weapon === 'knife') this.bleed(best.x, 1.1, best.z, fx, fz, back ? 16 : 8); else this.spark(best.x, 1.4, best.z, fx, .3, fz, 4, [1.5, 1.5, 1.5]);
      this.sound?.hit(weapon, best.x, best.z);
      ev.victim = best; ev.back = back;
      this.emit(ev); this.damage(best, dmg, att, { weapon, back });
      if (!best.dead && best.kind === 'human') { best.x += fx * .25; best.z += fz * .25; }
      return best;
    }
    if (mob) { this.hitstop = Math.max(this.hitstop, .06); if (weapon === 'knife') this.bleed(mob.rx, 1.1, mob.rz, fx, fz, 10); this.sound?.hit(weapon, mob.rx, mob.rz); mob.hp -= weapon === 'knife' ? 99 : W.dmg; ev.mob = mob; this.emit(ev); if (mob.hp <= 0) this.killMob(mob, att, weapon); else this.crowd.scare(mob.rx, mob.rz, 3, 5); return mob; }
    this.emit(ev); return null;
  }
  killMob(p, att, weapon) { this.crowd.kill(p, Math.atan2(p.rx - att.x, p.rz - att.z) + Math.PI); this.pool(p.rx, p.rz); this.emit({ type: 'kill', victim: null, mob: p, killer: att, weapon, x: p.rx, z: p.rz }); this.crowd.scare(p.rx, p.rz, 18, 7); }

  // ---- 射撃（ヒットスキャン）----
  // o：銃口、d：方向（正規化）、opt.skipNear：カメラ基準の照準で手前を無視する距離
  // 弾の通り道を調べる（演出なし）。照準の先を求めるのにも使う
  cast(att, o, d, range, skipNear = .2) {
    let tHit = range, hit = null, hitKind = 'none', mob = null;
    for (let t = .3; t < range; t += .5) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (y < 0) { tHit = Math.max(.3, t + y / (d.y || -1)); hitKind = 'ground'; break; }
      if (this.W.buildingAt(x, z, y)) { tHit = t - .25; hitKind = 'wall'; break; }
    }
    const tryCyl = (cx, cz, r, y0, y1) => {
      const ox = cx - o.x, oz = cz - o.z; const dd = d.x * d.x + d.z * d.z; if (dd < 1e-6) return -1;
      const t = (ox * d.x + oz * d.z) / dd; if (t < skipNear || t > tHit) return -1;
      const px = o.x + d.x * t - cx, pz = o.z + d.z * t - cz; if (px * px + pz * pz > r * r) return -1;
      const y = o.y + d.y * t; if (y < y0 || y > y1) return -1; return t;
    };
    for (const a of this.actors) {
      if (a === att || a.dead || a.gone) continue;
      const t = a.kind === 'drone' ? tryCyl(a.x, a.z, .8, a.y - .4, a.y + .4) : tryCyl(a.x, a.z, a.r ?? .38, 0, (a.top ?? 1.8) - (a.crouch || 0) * .45);
      if (t > 0 && t < tHit) { tHit = t; hit = a; hitKind = 'actor'; }
    }
    // 警察の弾は通行人に当てない（流れ弾で群衆が倒れ続けないように）
    if (!att.police) for (const p of this.crowd.peds) { if (p.dead) continue; const t = tryCyl(p.rx, p.rz, .32, 0, 1.75); if (t > 0 && t < tHit) { tHit = t; mob = p; hit = null; hitKind = 'mob'; } }
    for (const c of this.traffic.cars) {
      if (c.hidden || c === att.car) continue; const ox = c.rx - o.x, oz = c.rz - o.z; const tc = ox * d.x + oz * d.z; if (tc < 0 || tc - 4 > tHit) continue; const px = ox - d.x * tc, pz = oz - d.z * tc; if (px * px + pz * pz > 16) continue;
      const hx = Math.sin(c.rh), hz = Math.cos(c.rh);
      for (let t = Math.max(skipNear, tc - 4); t < Math.min(tHit, tc + 4); t += .3) {
        const x = o.x + d.x * t - c.rx, z = o.z + d.z * t - c.rz, y = o.y + d.y * t; if (y > (c.type === 'bus' || c.type === 'truck' ? 3 : 1.5)) continue;
        if (Math.abs(x * hx + z * hz) < c.len / 2 && Math.abs(x * hz - z * hx) < c.wid / 2) { tHit = t; hit = null; mob = null; hitKind = 'car'; break; }
      }
    }
    return { t: tHit, hit, mob, kind: hitKind };
  }
  shoot(att, o, d, opt = {}) {
    const W = T.weapons.gun, range = opt.range ?? W.range, dmgBase = opt.dmg ?? W.dmg;
    const sp = opt.spread ?? W.spread; d = V.set(d.x + (Math.random() - .5) * sp * 2, d.y + (Math.random() - .5) * sp * 2, d.z + (Math.random() - .5) * sp * 2).normalize().clone();
    const c = this.cast(att, o, d, range, opt.skipNear || .2); const tHit = c.t, hit = c.hit, mob = c.mob, hitKind = c.kind;
    const hx = o.x + d.x * tHit, hy = o.y + d.y * tHit, hz = o.z + d.z * tHit;
    // 演出
    this.tracer(o, hx, hy, hz, opt.col || [9, 6.5, 2.8]);
    this.flash(o, d, opt.col);
    if (!opt.noShell) this.shells.add(o.x, o.y, o.z, -d.z * 1.5 + (Math.random() - .5), 1.5 + Math.random(), d.x * 1.5 + (Math.random() - .5), 3, 1, 1, 1, 1);
    this.sound?.shot(o.x, o.z, opt.robot);
    if (hitKind === 'wall' || hitKind === 'ground' || hitKind === 'car') this.spark(hx, hy, hz, -d.x, hitKind === 'ground' ? 1 : -d.y, -d.z, 9);
    const ev = { type: 'shot', actor: att, x: o.x, z: o.z, hx, hz, robot: !!opt.robot };
    if (hit) {
      const head = hit.kind === 'human' && hy > (hit.top ?? 1.8) - .3 - (hit.crouch || 0) * .45;
      if (hit.kind === 'human') this.bleed(hx, hy, hz, d.x, d.z, head ? 14 : 8); else this.spark(hx, hy, hz, -d.x, .3, -d.z, 14, [1.5, 3, 6]);
      ev.victim = hit; this.emit(ev);
      this.damage(hit, dmgBase * (head ? 2.2 : 1), att, { weapon: 'gun', head });
      this.hitstop = Math.max(this.hitstop, att.isPlayer ? .05 : 0);
    } else if (mob) { this.bleed(hx, hy, hz, d.x, d.z, 8); ev.mob = mob; this.emit(ev); this.killMob(mob, att, 'gun'); }
    else this.emit(ev);
    return { hit, mob, x: hx, y: hy, z: hz, kind: hitKind };
  }
  tracer(o, x, y, z, col) {
    const len = Math.hypot(x - o.x, y - o.y, z - o.z); this.trs.push({ ox: o.x, oy: o.y, oz: o.z, x, y, z, len, t: .07, col }); if (this.trs.length > 24) this.trs.shift();
  }
  flash(o, d, col) {
    this.flashT = .06; this.flashPos.set(o.x, o.y, o.z); this.flashM.position.copy(this.flashPos); this.flashM.lookAt(o.x + d.x, o.y + d.y, o.z + d.z); this.flashM.rotateZ(Math.random() * 3);
    this.flashM.material.color.setRGB(...(col ? col.map(v => v * 1.6) : [8, 5, 1.6])); this.flashL.color.setRGB(...(col ? [col[0] / 5, col[1] / 5, col[2] / 5] : [1, .7, .35]));
    this.flashes.push({ x: o.x, y: o.y, z: o.z, t: .07, red: !!col });
  }
  // 毎フレーム：エフェクト更新、地面を照らす光を dyn に足す
  update(dt, dyn) {
    this.sparks.update(dt); this.blood.update(dt); this.shells.update(dt);
    if (this.flashT > 0) { this.flashT -= dt; this.flashM.visible = true; const k = Math.max(0, this.flashT / .06); this.flashM.scale.setScalar(.6 + Math.random() * .8); this.flashL.position.copy(this.flashPos); this.flashL.intensity = 40 * k; }
    else { this.flashM.visible = false; this.flashL.intensity = 0; }
    this.flashes = this.flashes.filter(f => (f.t -= dt) > 0);
    for (const f of this.flashes) dyn.push({ x: f.x, y: f.y, z: f.z, r: f.red ? 9 : 14, g: f.red ? 1 : 8, b: f.red ? 1 : 3, rad: 11, cut: -2 });
    const ob = this.ob; let n = 0;
    this.trs = this.trs.filter(q => (q.t -= dt) > 0);
    for (const q of this.trs) { ob.position.set(q.ox, q.oy, q.oz); ob.lookAt(q.x, q.y, q.z); ob.scale.set(1, 1, q.len); ob.updateMatrix(); this.tr.setMatrixAt(n, ob.matrix); const k = q.t / .07; this.tr.setColorAt(n, this.trc.setRGB(q.col[0] * k, q.col[1] * k, q.col[2] * k)); n++; }
    this.tr.count = n; this.tr.instanceMatrix.needsUpdate = true; if (this.tr.instanceColor) this.tr.instanceColor.needsUpdate = true;
    n = 0; for (const q of this.poolList) { q.t += dt; const r = q.r * Math.min(1, .25 + q.t * .5); ob.position.set(q.x, .012, q.z); ob.rotation.set(0, 0, 0); ob.scale.set(r, 1, r * .85); ob.updateMatrix(); this.pools.setMatrixAt(n++, ob.matrix); }
    this.pools.count = n; this.pools.instanceMatrix.needsUpdate = true;
    const hs = this.hitstop; this.hitstop = Math.max(0, this.hitstop - dt); return hs > 0;
  }
}
