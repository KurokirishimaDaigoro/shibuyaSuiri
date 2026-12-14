// 関節のある立体の人体モデル（主人公と名前付きキャラで共通）
// 歩く・走る・しゃがむ・構える・攻撃する・倒れる
import * as THREE from 'three';
import { cityStd } from './stdmat.js';

function limb(len, r, mat) { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len - 2 * r, 4, 8).translate(0, -len / 2, 0), mat); g.add(m); return g; }
const wrapH = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// 武器モデル（手に持つ／地面に落ちる用）
export function weaponMesh(kind) {
  const g = new THREE.Group();
  const metal = cityStd({ color: 0x1a1b1f, roughness: .35, metalness: .8 }, 1.2);
  if (kind === 'gun') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(.035, .2, .05), metal); slide.position.set(0, -.07, .03); g.add(slide);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(.03, .045, .11), cityStd({ color: 0x0c0c0d, roughness: .8 }, 1.2)); grip.position.set(0, .01, -.01); grip.rotation.x = -.25; g.add(grip);
    const sight = new THREE.Mesh(new THREE.BoxGeometry(.012, .02, .012), new THREE.MeshBasicMaterial({ color: new THREE.Color(.2, 2, 1.2) })); sight.position.set(0, -.15, .06); g.add(sight);
    g.userData.muzzle = new THREE.Vector3(0, -.18, .03);
  } else if (kind === 'knife') {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(.012, .2, .035).translate(0, -.12, 0), cityStd({ color: 0xc8cdd4, roughness: .15, metalness: 1 }, 1.4)); g.add(blade);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(.018, .05, 4).rotateX(Math.PI).translate(0, -.245, 0), blade.material); g.add(tip);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(.024, .09, .03), cityStd({ color: 0x111111, roughness: .8 }, 1.2)); handle.position.y = .02; g.add(handle);
  }
  return g;
}

export class Human {
  constructor(scene, c = {}) {
    const col = new THREE.Color(c.jacket ?? 0x262a36);
    this.jacketMat = cityStd({ color: col, roughness: .5, metalness: .1 }, 1.3);
    this.accentMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: new THREE.Color(c.accent ?? 0x00dcff).multiplyScalar(2.4), roughness: .4 });
    const jacket = this.jacketMat, accent = this.accentMat;
    const pants = cityStd({ color: c.pants ?? 0x2b3140, roughness: .8 }, 1.3), skin = cityStd({ color: c.skin ?? 0xc89a7c, roughness: .6 }, 1.3);
    const shoe = cityStd({ color: c.shoe ?? 0xe8e8e8, roughness: .5 }, 1.3), hair = cityStd({ color: c.hair ?? 0x0e0b0a, roughness: .7 }, 1.3);
    const root = new THREE.Group(); this.root = root; const body = new THREE.Group(); root.add(body); this.body = body;
    const hips = new THREE.Group(); hips.position.y = .93; body.add(hips); this.hips = hips;
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(.2, .36, 4, 10).scale(1.15, 1, .72).translate(0, .3, 0), jacket); hips.add(torso);
    const hood = new THREE.Mesh(new THREE.TorusGeometry(.13, .055, 6, 12).rotateX(Math.PI / 2 + .3).translate(0, .6, -.06), jacket); hips.add(hood);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(.03, .34, .02).translate(.1, .32, .155), accent); hips.add(stripe);
    const stripe2 = stripe.clone(); stripe2.position.x = -.2; hips.add(stripe2);
    const neck = new THREE.Group(); neck.position.y = .62; hips.add(neck); this.neck = neck;
    const head = new THREE.Mesh(new THREE.SphereGeometry(.12, 14, 12).scale(1, 1.12, 1.04).translate(0, .14, 0), skin); neck.add(head);
    this.skinMat = skin; this.hairMat = hair; this.headGear = new THREE.Group(); neck.add(this.headGear); this.style(c);
    const mk = (x, y, upper, lower, r1, r2, m1, m2, isLeg) => {
      const a = limb(upper + r2 * .5, r1, m1); a.position.set(x, y, 0); const b = limb(lower, r2, m2); b.position.y = -upper; a.add(b);
      const j = new THREE.Mesh(new THREE.SphereGeometry(r1 * .92, 10, 8), m1); j.position.y = -upper; a.add(j);
      if (isLeg) { const f = new THREE.Mesh(new THREE.BoxGeometry(.12, .08, .27).translate(0, -lower - .01, .05), shoe); b.add(f); }
      else { const hd = new THREE.Mesh(new THREE.SphereGeometry(.05, 8, 6).translate(0, -lower - .02, 0), skin); b.add(hd); }
      return [a, b];
    };
    [this.lu, this.ll] = mk(.1, 0, .46, .45, .075, .06, pants, pants, true); hips.add(this.lu);
    [this.ru, this.rl] = mk(-.1, 0, .46, .45, .075, .06, pants, pants, true); hips.add(this.ru);
    [this.lau, this.lal] = mk(.27, .55, .3, .28, .055, .045, jacket, jacket, false); hips.add(this.lau);
    [this.rau, this.ral] = mk(-.27, .55, .3, .28, .055, .045, jacket, jacket, false); hips.add(this.rau);
    // 右手の武器
    this.hand = new THREE.Group(); this.hand.position.y = -.3; this.ral.add(this.hand);
    this.wm = { gun: weaponMesh('gun'), knife: weaponMesh('knife') }; for (const k in this.wm) { this.wm[k].visible = false; this.hand.add(this.wm[k]); }
    root.traverse(o => { if (o.isMesh) o.layers.enableAll(); });
    scene.add(root);
    this.x = 0; this.z = 0; this.y = 0; this.vy = 0; this.h = 0; this.ph = 0; this.speed = 0; this.col = {};
    this.crouch = 0; this.aimA = 0; this.swing = 0; this.swingKind = 'fist'; this.dead = false; this.deadT = 0; this.hp = 100; this.hurtT = 0;
    this.weapon = 'fist'; this.aiming = false; this.wantCrouch = false; this.rec = 0;
  }
  // 髪型・帽子・肌（キャラごとの見た目）
  style(c) {
    const g = this.headGear; for (const o of [...g.children]) { g.remove(o); o.geometry.dispose(); }
    if (c.skin != null) this.skinMat.color.set(c.skin); if (c.hair != null) this.hairMat.color.set(c.hair);
    const hair = this.hairMat, hs = c.hairStyle ?? 0;
    g.add(new THREE.Mesh(hs === 1 ? new THREE.SphereGeometry(.135, 14, 10, 0, 6.3, 0, 1.9).scale(1, 1.15, 1.1).translate(0, .15, -.02) : hs === 2 ? new THREE.CylinderGeometry(.13, .14, .12, 12).translate(0, .25, -.01) : new THREE.SphereGeometry(.13, 14, 10, 0, 6.3, 0, 1.5).translate(0, .17, -.01), hair));
    if (hs === 1) { const tail = new THREE.Mesh(new THREE.CapsuleGeometry(.05, .18, 3, 6).translate(0, .02, -.13), hair); tail.rotation.x = .35; g.add(tail); }
    if (c.cap) { const m = cityStd({ color: c.cap, roughness: .6 }, 1.3); g.add(new THREE.Mesh(new THREE.CylinderGeometry(.135, .135, .07, 14).translate(0, .26, 0), m)); g.add(new THREE.Mesh(new THREE.BoxGeometry(.2, .015, .12).translate(0, .23, .14), m)); }
    g.traverse(o => { if (o.isMesh) o.layers.enableAll(); });
  }
  setJacket(hex) { this.jacketMat.color.set(hex); }
  setAccent(hex) { this.accentMat.emissive.set(hex).multiplyScalar(2.4); }
  // 移動：wantH の方へ向きを変え、target の速さに近づける
  move(dt, wantH, target, world, cars, turn = 12) {
    if (wantH != null) this.h += wrapH(wantH - this.h) * Math.min(1, dt * turn);
    this.speed += (target - this.speed) * Math.min(1, dt * (target > this.speed ? 6 : 10));
    let nx = this.x + Math.sin(this.h) * this.speed * dt, nz = this.z + Math.cos(this.h) * this.speed * dt;
    world.collide(nx, nz, .35, this.col); nx = this.col.x; nz = this.col.z;
    if (cars) for (const c of cars) { const dx = nx - c.rx, dz = nz - c.rz; if (dx * dx + dz * dz > 64) continue; const hx = Math.sin(c.rh), hz = Math.cos(c.rh); const f = dx * hx + dz * hz, s = dx * hz - dz * hx; const hl = c.len / 2 + .35, hw = c.wid / 2 + .35; if (Math.abs(f) < hl && Math.abs(s) < hw) { const pf = hl - Math.abs(f), ps = hw - Math.abs(s); if (ps < pf) { const k = Math.sign(s) * ps; nx += hz * k; nz -= hx * k; } else { const k = Math.sign(f) * pf; nx += hx * k; nz += hz * k; } } }
    const R = world.R - 25; this.x = Math.max(-R, Math.min(R, nx)); this.z = Math.max(-R, Math.min(R, nz));
  }
  attack(kind) { this.swing = kind === 'gun' ? .12 : .32; this.swingKind = kind; }
  die(fromH) { if (this.dead) return; this.dead = true; this.deadT = 0; this.hp = 0; this.fallDir = Math.cos(wrapH(fromH - this.h)) > 0 ? -1 : 1; this.speed = 0; }
  animate(dt) {
    const root = this.root;
    if (this.dead) {
      this.deadT += dt; const k = Math.min(1, this.deadT / .55); const e = k * k * (3 - 2 * k);
      // 撃たれた方向へ倒れる
      this.body.rotation.x = this.fallDir * -1.5 * e; this.body.position.y = .12 * e; this.body.position.z = this.fallDir * -.15 * e;
      this.hips.position.y = .93 - .1 * e; this.lau.rotation.set(0, 0, .3 + 1.2 * e); this.rau.rotation.set(0, 0, -.3 - 1.1 * e); this.lal.rotation.x = -.4; this.ral.rotation.x = -.2;
      this.lu.rotation.set(.1 * e, 0, .15 * e); this.ru.rotation.set(-.2 * e, 0, -.2 * e); this.ll.rotation.x = .3 * e; this.rl.rotation.x = .6 * e; this.neck.rotation.set(0, .5 * e, 0);
      for (const k2 in this.wm) this.wm[k2].visible = false;
      root.position.set(this.x, 0, this.z); root.rotation.y = this.h; return;
    }
    this.crouch += ((this.wantCrouch ? 1 : 0) - this.crouch) * Math.min(1, dt * 10);
    this.aimA += ((this.aiming ? 1 : 0) - this.aimA) * Math.min(1, dt * 14);
    if (this.swing > 0) this.swing = Math.max(0, this.swing - dt);
    this.rec = Math.max(0, this.rec - dt * 6);
    const sp = this.speed, cr = this.crouch; this.ph += dt * (sp < 3 ? sp * 3.6 : sp * 1.9) * (1 + cr * .4);
    const a = Math.min(1, sp / 2.4) * (sp > 3 ? 1.15 : .6) * (1 - cr * .35); const s = Math.sin(this.ph);
    this.lu.rotation.set(-s * a * .9 - cr * 1.1, 0, 0); this.ru.rotation.set(s * a * .9 - cr * 1.1, 0, 0);
    this.ll.rotation.x = Math.max(0, Math.sin(this.ph - 1.2)) * a * 1.4 + cr * 1.9; this.rl.rotation.x = Math.max(0, Math.sin(this.ph + Math.PI - 1.2)) * a * 1.4 + cr * 1.9;
    this.lau.rotation.set(s * a * .9, 0, .08); this.rau.rotation.set(-s * a * .9, 0, -.08); this.lal.rotation.x = -.3 - a * .5; this.ral.rotation.x = -.3 - a * .5;
    this.hips.position.y = .93 + Math.abs(Math.cos(this.ph)) * .05 * a - cr * .36 + (sp < .1 ? Math.sin(performance.now() / 600 + this.x) * .006 : 0);
    this.hips.rotation.x = (sp > 3 ? .18 : .03) + cr * .35; this.hips.rotation.y = s * a * .12; this.neck.rotation.set(-cr * .3, 0, 0);
    // 武器の構え
    const w = this.weapon; for (const k2 in this.wm) this.wm[k2].visible = k2 === w;
    if (w === 'gun') {
      const aa = Math.max(this.aimA, this.swing > 0 ? 1 : 0);
      this.rau.rotation.x += (-Math.PI / 2 - .05 + cr * .3 - this.rau.rotation.x) * aa; this.rau.rotation.z = -.08 + .12 * aa; this.ral.rotation.x += (0 - this.ral.rotation.x) * aa;
      this.lau.rotation.x += (-1.35 + cr * .3 - this.lau.rotation.x) * aa; this.lau.rotation.z = .08 - .55 * aa; this.lal.rotation.x += (-.5 - this.lal.rotation.x) * aa;
      this.rau.rotation.x -= this.rec * .35; this.hips.rotation.y += -.25 * aa;
    } else if (this.swing > 0) {
      const t = 1 - this.swing / .32; // 0→1
      const p = t < .35 ? t / .35 : 1 - (t - .35) / .65;
      if (w === 'knife') { this.rau.rotation.x = -1.2 * p - .3; this.rau.rotation.z = -.08 - .5 * p; this.ral.rotation.x = -.2 - .9 * (1 - p); this.hips.rotation.y = -.35 * p; }
      else { this.rau.rotation.x = -1.5 * p; this.ral.rotation.x = -.15; this.hips.rotation.y = -.4 * p; this.lau.rotation.x = -.8; this.lal.rotation.x = -1.6; }
    } else if (w !== 'fist' && sp < 3) { this.rau.rotation.x = -.15; this.ral.rotation.x = -.9; }
    if (this.hurtT > 0) { this.hurtT -= dt; this.body.rotation.x = -Math.sin(this.hurtT * 20) * this.hurtT * .3; } else this.body.rotation.x = 0;
    this.body.position.set(0, 0, 0);
    if (this.y > 0) { this.lu.rotation.x = -.6; this.ru.rotation.x = .3; this.ll.rotation.x = 1; this.rl.rotation.x = .5; }
    root.position.set(this.x, this.y, this.z); root.rotation.y = this.h;
  }
  // 銃口のワールド座標
  muzzle(out) { const m = this.wm.gun; m.updateWorldMatrix(true, false); return out.copy(m.userData.muzzle).applyMatrix4(m.matrixWorld); }
}
