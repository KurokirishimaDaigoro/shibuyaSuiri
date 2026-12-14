// 主人公：Human に「カメラ基準の入力で動く」を足したもの
import { Human } from './human.js';

export class Player extends Human {
  constructor(scene, c) { super(scene, c); this.speedMul = 1; }
  update(dt, inp, camYaw, world, cars) {
    if (this.dead) { this.animate(dt); return; }
    let run = inp.run; let mx = (inp.r ? 1 : 0) - (inp.l ? 1 : 0), mz = (inp.f ? 1 : 0) - (inp.b ? 1 : 0); let mag = 1;
    if (inp.ax || inp.ay) { mx = inp.ax; mz = inp.ay; mag = Math.min(1, Math.hypot(mx, mz)); if (mag > .92) run = true; } // スティック：大きく倒すと走る
    this.aiming = !!inp.aim; if (this.aiming) run = false;
    this.wantCrouch = !!inp.crouch && !run;
    let target = 0, want = null;
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = -fz, rz = fx; // カメラ基準の前・右
    if (mx || mz) {
      let dx = fx * mz + rx * mx, dz = fz * mz + rz * mx; const l = Math.hypot(dx, dz); dx /= l; dz /= l;
      want = Math.atan2(dx, dz);
      const base = run ? 6.8 : this.aiming ? 2.0 : 2.4 * Math.max(.45, Math.min(1, mag / .8));
      target = base * (this.wantCrouch ? .55 : 1) * this.speedMul;
    }
    if (this.aiming) {
      // 構えている間は照準の方向を向いたまま横歩き
      const aimH = Math.atan2(fx, fz); this.h += Math.atan2(Math.sin(aimH - this.h), Math.cos(aimH - this.h)) * Math.min(1, dt * 18);
      this.speed += (target - this.speed) * Math.min(1, dt * 8);
      if (want != null) {
        world.collide(this.x + Math.sin(want) * this.speed * dt, this.z + Math.cos(want) * this.speed * dt, .35, this.col);
        const R = world.R - 25; this.x = Math.max(-R, Math.min(R, this.col.x)); this.z = Math.max(-R, Math.min(R, this.col.z));
      }
    } else this.move(dt, want, target, world, cars);
    if (inp.jump && this.y <= 0 && !this.wantCrouch) this.vy = 5;
    this.vy -= 14 * dt; this.y = Math.max(0, this.y + this.vy * dt); if (this.y <= 0) this.vy = Math.max(0, this.vy);
    this.animate(dt);
  }
}
