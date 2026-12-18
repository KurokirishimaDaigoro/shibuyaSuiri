// ステルス：視界・遮蔽・群衆に紛れる・目撃判定
import { T } from './tuning.js';
import { U } from './shaders.js';

const wrapH = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Stealth {
  constructor(world, crowd, env) { this.W = world; this.crowd = crowd; this.env = env; this.tmp = []; }
  // 夜と雨で見える距離が縮む
  range() { const S = T.stealth; const night = 1 - U.uDay.value; return S.sight * (1 - (1 - S.sightNightRain) * Math.max(night * .6, this.env.rain)); }
  // 見つかりやすさ（1＝普通）
  visibility(t) {
    if (!t || t.dead) return 0; let v = 1;
    if (t.crouch > .5) v *= T.stealth.crouchSight;
    if (t.blending) v *= T.stealth.blendSight;
    if (t.skill === 'stealth') v *= .7;
    if (this.darkAt && this.darkAt(t.x, t.z)) v *= T.events.darkSight; /* 停電中の地区は見つかりにくい */
    if (t.speed > 4) v *= 1.3; if (t.aiming || t.firing > 0) v *= 1.6;
    return v;
  }
  // 建物で視線が切れていないか（目の高さで2.5m刻み）
  los(ax, az, ay, bx, bz, by) {
    const d = Math.hypot(bx - ax, bz - az); const n = Math.ceil(d / 2.5);
    for (let i = 1; i < n; i++) { const k = i / n; if (this.W.buildingAt(ax + (bx - ax) * k, az + (bz - az) * k, ay + (by - ay) * k)) return false; }
    return true;
  }
  // 観察者（位置・向き）から対象が見えるか。fov を省くと全方位
  sees(ox, oz, oh, t, rangeMul = 1, fov = T.stealth.fov, oy = 1.6) {
    const v = this.visibility(t); if (!v) return false;
    const dx = t.x - ox, dz = t.z - oz, d = Math.hypot(dx, dz); const r = this.range() * rangeMul * v;
    if (d > r) return false;
    if ((d > 1.3 || t.crouch > .5) && fov < 3.1 && Math.abs(wrapH(Math.atan2(dx, dz) - oh)) > fov) return false;
    return this.los(ox, oz, oy, t.x, t.z, 1.3 - (t.crouch || 0) * .4);
  }
  // 出来事（暴力）を見た群衆の数と、名前付きキャラの目撃者
  witnesses(x, z, actor, named) {
    const out = { mobs: [], named: [] }; const R = T.stealth.witnessR; const vis = Math.max(.5, this.visibility(actor) * 1.6);
    for (const p of this.crowd.around(x, z, R, this.tmp)) { if (p.panic > 0 && p.panicFrom !== actor) continue; if (this.sees(p.rx, p.rz, p.rh, { x, z, crouch: 0, speed: 0 }, Math.min(1.4, vis), 1.3)) out.mobs.push(p); if (out.mobs.length > 12) break; }
    for (const n of named) { if (n === actor || n.dead) continue; if (Math.hypot(n.x - x, n.z - z) > R * 1.2) continue; if (this.sees(n.x, n.z, n.h, { x, z, crouch: 0, speed: 0 }, Math.min(1.5, vis), 1.4)) out.named.push(n); }
    return out;
  }
  // 群衆に紛れているか：歩き＋武器を出していない＋近くに人が数人
  blending(t) {
    if (t.speed > 3.2 || t.aiming || (t.firing || 0) > 0) return false;
    return this.crowd.around(t.x, t.z, T.stealth.blendR, this.tmp).length >= T.stealth.blendCrowd;
  }
  // 今プレイヤーを見ている人数（群衆＋名前付き）
  watchers(t, named) {
    let n = 0; const R = this.range() * 1.2;
    for (const p of this.crowd.around(t.x, t.z, R, this.tmp)) if (this.sees(p.rx, p.rz, p.rh, t, 1, 1.1)) { n++; if (n > 9) break; }
    let nn = 0; for (const c of named) if (c !== t && !c.dead && this.sees(c.x, c.z, c.h, t, 1.1, 1.2)) nn++;
    return { mobs: n, named: nn };
  }
}
