// 改造キット（試作。2026-12-22 kawa さんの判断で、元のゲームの「洗脳装置」を世界観に合わせて置き換え）
// アンドロイド（シロ）の制御を書き換えて、クロ（狩りをする人間）の手先にする。クロ専用・1試合1個・1回きり。
// 書き換えられたアンドロイド（h.mod）は、勝ち負けではクロの側に数え、修理をやめて妨害し、会議ではクロに票を入れない。
// 推理の手がかり：書き換えの間は相手が動けない（見られれば「襲っていた」として記録）、会議の発言にノイズが混じることがある、識別ゴーグルでは「改造されている」と分かる。
// 操っているクロが全員いなくなると、制御は元に戻る。
import { T } from './tuning.js';

export class ModKit {
  constructor(game) { this.g = game; this.stock = 0; }
  reset() { this.stock = T.mod.stock; for (const h of this.g.all) { h.modkit = 0; h.modUsed = false; h.mod = false; h.modBy = null; h.modP = 0; } }
  /* ショップの商品（クロにだけ見せる） */
  item(h) { if (h.role !== 'kuro' || !T.mod.stock) return null; return ['modkit', `改造キット（アンドロイドの制御を書き換えて、クロの手先にする。1回きり。残り${this.stock}個）`, T.mod.price, this.stock <= 0 ? '売り切れ' : h.modkit ? '持っている' : h.modUsed ? '1人1回まで' : '']; }
  bought(h) { h.modkit = 1; this.stock--; }
  /* 書き換えられる相手：近くの、まだ書き換えられていないアンドロイド（プレイヤーは試作では対象外） */
  target(h, r) { let b = null, bd = r; for (const o of this.g.all) { if (o.isPlayer || o.role !== 'shiro' || o.mod || o.dead || o.gone || o.ghost) continue; const d = Math.hypot(o.x - h.x, o.z - h.z); if (d < bd) { bd = d; b = o; } } return b; }
  /* プレイヤー（クロ）の E 長押し */
  action(P) {
    if (!P.modkit || P.role !== 'kuro' || P.dead || P.ghost) return null; const t = this.target(P, T.mod.range); if (!t) return null;
    return { label: `🔧 改造キット：${t.s}の制御を書き換える（${T.mod.time}秒。相手は動けない）`, key: 'E長押し', hold: true, freeze: true, pv: () => P.modP || 0,
      run: (dt) => this.progress(P, t, dt) };
  }
  /* 書き換えの進み。手を離す・相手が替わると最初から。書き換えの間に見た人は、その場で目撃として残る（途中でやめても残る） */
  progress(by, t, dt) {
    const g = this.g; if (by.modT !== t) { by.modT = t; by.modP = 0; by.modWit = new Set(); }
    this.hold(t);
    const w = g.stealth.witnesses(t.x, t.z, by, g.all.filter(o => !o.dead && !o.gone && o !== t && o !== by));
    const named = w.named.filter(n => !by.modWit.has(n)), mobs = by.modWit.has('mobs') ? [] : w.mobs;
    if (named.length || mobs.length) { for (const n of named) by.modWit.add(n); if (mobs.length) by.modWit.add('mobs'); g.witness({ mobs, named }, by, 'melee', t.x, t.z, t); } /* 「襲っていた」として記録 */
    by.modP += dt / T.mod.time; if (by.modP >= 1) { by.modP = 0; by.modT = null; this.convert(by, t); }
  }
  /* 書き換えの間、相手は動けない（最大 freeze 秒。続けて呼んでも延びない） */
  hold(t) { const A = t.ai; if (!A) return; if (A.st !== 'modheld') A.heldUntil = this.g.elapsed + T.mod.freeze; A.st = 'modheld'; A.path = null; }
  convert(by, t) {
    const g = this.g; by.modkit = 0; by.modUsed = true; t.mod = true; t.modBy = by; this.hold(t); t.hostile?.clear?.(); t.part = 0;
    if (by.isPlayer) { g.fx.banner('制御を書き換えた', `${t.s}はクロの手先になった`, 'win'); g.sound.ui('done'); }
    g.feed(by.isPlayer ? `🔧 ${t.s}の制御を書き換えた。修理をやめて、妨害に回る` : 'どこかで、アンドロイドが一瞬止まった気がする', by.isPlayer ? 'ok' : '');
  }
  /* 操っているクロが全員いなくなったら、制御は元に戻る */
  revertCheck() {
    const g = this.g; if (g.all.some(h => h.role === 'kuro' && !h.dead && !h.gone)) return;
    for (const h of g.all) if (h.mod && !h.dead && !h.gone) { h.mod = false; g.feed(`${h.s}の制御が元に戻った`, 'ok'); }
  }
  /* AI（game.decide の先頭から呼ぶ。true ならほかの行動をしない） */
  decide(h) {
    const g = this.g, A = h.ai; if (!A) return false;
    if (A.st === 'modheld' && g.elapsed < A.heldUntil) return true;
    if (A.st === 'modheld') A.st = 'idle';
    if (h.mod) return this.modDecide(h);
    if (h.role === 'kuro' && h.modkit && !g.sudden && !h.inCar) {
      const t = this.target(h, T.mod.aiSeek); if (!t) return false;
      const named = g.all.filter(o => o.def && !o.dead && !o.gone && o !== t && o !== h);
      const w = g.stealth.witnesses(t.x, t.z, h, named); if (w.named.length) { h.modT = null; return false; } /* 見られていたらやめる（やり直しは最初から） */
      const d = Math.hypot(t.x - h.x, t.z - h.z);
      if (d < T.mod.range) { const now = g.elapsed, dt = A.st === 'modding' && A.modLast != null ? Math.min(1, now - A.modLast) : T.ai.decide; A.modLast = now; /* 遠くの AI は判断の間隔が長いので、実際に経った時間で進める */ this.progress(h, t, dt); A.st = 'modding'; A.path = null; return true; }
      h.modT = null; if (A.st !== 'modgo' || !A.path || g.elapsed - A.pathT > 2) g.goTo(h, t.x, t.z, 'modgo', d > 20); return true;
    }
    return false;
  }
  /* 書き換えられたアンドロイド：修理をやめ、人目のない障害を壊しに行く。最終バスでは見張りをしない */
  modDecide(h) {
    const g = this.g, A = h.ai, R = g.R;
    if (A.st === 'sab' && A.goal) { if (Math.hypot(A.goal.x - h.x, A.goal.z - h.z) < 2.5) { g.aiSab(h, A.goal); A.st = 'idle'; A.path = null; } else if (A.path) return true; }
    if (R() < T.mod.sabP) { const named = g.all.filter(o => o.def && !o.dead && !o.gone && o !== h); const s = g.sites.find(s => (!s.broken || s.parts > 0) && g.elapsed - (s.sabT ?? -1e9) > T.repair.sabCd && Math.hypot(s.x - h.x, s.z - h.z) < 200); if (s && !g.stealth.witnesses(s.x, s.z, h, named).named.length) { g.goTo(h, s.x, s.z, 'sab'); A.goal = s; return true; } }
    if (!A.path) g.wander(h); return true;
  }
  /* 会議：書き換えられたアンドロイドの発言には、ときどきノイズが混じる */
  glitch(lines) { for (const l of lines) if (l[0]?.mod && this.g.R() < T.mod.glitchP) l[1] = `ザ……ザザ……${l[1]}`; }
}
