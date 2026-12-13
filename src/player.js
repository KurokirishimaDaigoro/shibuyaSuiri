// 主人公：関節のある立体の人体モデル、歩く・走る・ジャンプ
import * as THREE from 'three';
import { cityStd } from './stdmat.js';

function limb(len, r, mat) { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len - 2 * r, 4, 8).translate(0, -len / 2, 0), mat); g.add(m); return g; }

export class Player {
  constructor(scene) {
    const jacket = cityStd({ color: 0x262a36, roughness: .5, metalness: .1 }, 1.3);
    const accent = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: new THREE.Color(0, 2.2, 2.6), roughness: .4 });
    const pants = cityStd({ color: 0x2b3140, roughness: .8 }, 1.3), skin = cityStd({ color: 0xc89a7c, roughness: .6 }, 1.3);
    const shoe = cityStd({ color: 0xe8e8e8, roughness: .5 }, 1.3), hair = cityStd({ color: 0x0e0b0a, roughness: .7 }, 1.3);
    const root = new THREE.Group(); this.root = root; const body = new THREE.Group(); root.add(body); this.body = body;
    const hips = new THREE.Group(); hips.position.y = .93; body.add(hips); this.hips = hips;
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(.2, .36, 4, 10).scale(1.15, 1, .72).translate(0, .3, 0), jacket); hips.add(torso);
    const hood = new THREE.Mesh(new THREE.TorusGeometry(.13, .055, 6, 12).rotateX(Math.PI / 2 + .3).translate(0, .6, -.06), jacket); hips.add(hood);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(.03, .34, .02).translate(.1, .32, .155), accent); hips.add(stripe);
    const stripe2 = stripe.clone(); stripe2.position.x = -.2; hips.add(stripe2);
    const neck = new THREE.Group(); neck.position.y = .62; hips.add(neck); this.neck = neck;
    const head = new THREE.Mesh(new THREE.SphereGeometry(.12, 14, 12).scale(1, 1.12, 1.04).translate(0, .14, 0), skin); neck.add(head);
    const hr = new THREE.Mesh(new THREE.SphereGeometry(.13, 14, 10, 0, 6.3, 0, 1.5).translate(0, .17, -.01), hair); neck.add(hr);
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
    root.traverse(o => { if (o.isMesh) o.layers.enableAll(); });
    scene.add(root);
    this.x = 0; this.z = 0; this.y = 0; this.vy = 0; this.h = 0; this.ph = 0; this.speed = 0; this.col = {};
  }
  update(dt, inp, camYaw, world, cars) {
    let run = inp.run; let mx = (inp.r ? 1 : 0) - (inp.l ? 1 : 0), mz = (inp.f ? 1 : 0) - (inp.b ? 1 : 0); let mag = 1;
    if (inp.ax || inp.ay) { mx = inp.ax; mz = inp.ay; mag = Math.min(1, Math.hypot(mx, mz)); if (mag > .92) run = true; } // スティック：大きく倒すと走る
    let target = 0;
    if (mx || mz) {
      // カメラ基準の移動方向
      const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw); const rx = -fz, rz = fx;
      let dx = fx * mz - rx * mx * -1, dz = fz * mz - rz * mx * -1; const l = Math.hypot(dx, dz); dx /= l; dz /= l;
      const want = Math.atan2(dx, dz); let d = want - this.h; d = Math.atan2(Math.sin(d), Math.cos(d)); this.h += d * Math.min(1, dt * 12);
      target = run ? 6.8 : 2.4 * Math.max(.45, Math.min(1, mag / .8));
    }
    this.speed += (target - this.speed) * Math.min(1, dt * (target > this.speed ? 6 : 10));
    let nx = this.x + Math.sin(this.h) * this.speed * dt, nz = this.z + Math.cos(this.h) * this.speed * dt;
    world.collide(nx, nz, .35, this.col); nx = this.col.x; nz = this.col.z;
    for (const c of cars) { const dx = nx - c.rx, dz = nz - c.rz; const hx = Math.sin(c.rh), hz = Math.cos(c.rh); const f = dx * hx + dz * hz, s = dx * hz - dz * hx; const hl = c.len / 2 + .35, hw = c.wid / 2 + .35; if (Math.abs(f) < hl && Math.abs(s) < hw) { const pf = hl - Math.abs(f), ps = hw - Math.abs(s); if (ps < pf) { const k = Math.sign(s) * ps; nx += hz * k; nz -= hx * k; } else { const k = Math.sign(f) * pf; nx += hx * k; nz += hz * k; } } }
    const R = world.R - 25; this.x = Math.max(-R, Math.min(R, nx)); this.z = Math.max(-R, Math.min(R, nz));
    if (inp.jump && this.y <= 0) { this.vy = 5; }
    this.vy -= 14 * dt; this.y = Math.max(0, this.y + this.vy * dt); if (this.y <= 0) this.vy = Math.max(0, this.vy);
    // アニメーション
    const sp = this.speed; this.ph += dt * (sp < 3 ? sp * 3.6 : sp * 1.9);
    const a = Math.min(1, sp / 2.4) * (sp > 3 ? 1.15 : .6); const s = Math.sin(this.ph);
    this.lu.rotation.x = -s * a * .9; this.ru.rotation.x = s * a * .9;
    this.ll.rotation.x = Math.max(0, Math.sin(this.ph - 1.2)) * a * 1.4; this.rl.rotation.x = Math.max(0, Math.sin(this.ph + Math.PI - 1.2)) * a * 1.4;
    this.lau.rotation.x = s * a * .9; this.rau.rotation.x = -s * a * .9; this.lal.rotation.x = -.3 - a * .5; this.ral.rotation.x = -.3 - a * .5;
    this.lau.rotation.z = .08; this.rau.rotation.z = -.08;
    this.hips.position.y = .93 + Math.abs(Math.cos(this.ph)) * .05 * a + (sp < .1 ? Math.sin(performance.now() / 600) * .006 : 0);
    this.hips.rotation.x = sp > 3 ? .18 : .03; this.hips.rotation.y = s * a * .12;
    if (this.y > 0) { this.lu.rotation.x = -.6; this.ru.rotation.x = .3; this.ll.rotation.x = 1; this.rl.rotation.x = .5; }
    this.root.position.set(this.x, this.y, this.z); this.root.rotation.y = this.h;
  }
}
