// お金・ショップ・バイト・識別ゴーグル（2026-12-21、kawa さんの依頼）
// お金の入り方：通行人を倒す（財布）、バイト、部品の取り付け（シロ）、障害を壊す（クロ）、獲物を仕留める（懸賞）
// 使い道：ショップで武器・弾・救急キット・変装セット・識別ゴーグルを買う
// 推理とのつながり：武器や弾を買うと店の記録に「服の色」が残り、会議で手がかりとして出る。ゴーグルの結果は会議で強い証言になる
import * as THREE from 'three';
import { T } from './tuning.js';
import { cityStd } from './stdmat.js';

const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const yen = (n) => '¥' + Math.round(n).toLocaleString('ja-JP');

/* 屋台の形（台＋柱＋光る看板）。見た目は Codex に磨いてもらう前提の最小の立体 */
function standMesh(col) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.05, .9).translate(0, .525, 0), cityStd({ color: 0x30343c, roughness: .55, metalness: .3 }, 1)));
  g.add(new THREE.Mesh(new THREE.BoxGeometry(1.9, .06, 1).translate(0, 1.08, 0), cityStd({ color: 0x8a919c, roughness: .4, metalness: .5 }, 1)));
  for (const s of [-1, 1]) g.add(new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, 1.2, 6).translate(s * .85, 1.65, -.35), cityStd({ color: 0x555b66, roughness: .5 }, 1)));
  g.add(new THREE.Mesh(new THREE.BoxGeometry(1.9, .38, .08).translate(0, 2.35, -.35), new THREE.MeshBasicMaterial({ color: col, toneMapped: false })));
  g.traverse(o => { if (o.isMesh) o.layers.enableAll(); });
  return g;
}

export class Shop {
  constructor(g) {
    this.g = g; const M = T.money;
    const put = ([x, z], col) => { const q = g.nearWalk(x, z); const m = standMesh(col); m.position.set(q[0], 0, q[1]); m.rotation.y = Math.atan2(-q[0], -q[1]); g.scene.add(m); return { x: q[0], z: q[1], mesh: m }; };
    this.shops = T.shop.at.map(p => ({ ...put(p, new THREE.Color(3, 2.2, .4)), name: p[2] }));
    this.jobs = M.jobs.map(p => ({ ...put(p, new THREE.Color(.4, 2.4, 3)), name: p[2], prog: 0 }));
    this.log = []; this.goggleStock = 0; this.el = null; this.at = null;
  }
  /* 試合の始め：全員の所持金・ゴーグルを配り直す */
  reset() {
    for (const h of this.g.all) { h.money = T.money.start; h.goggle = 0; h.known = new Map(); h.goggleSaw = null; h.jobT = 0; h.shopT = 0; }
    this.goggleStock = T.goggle.stock; this.log = []; this.hinted = false; for (const j of this.jobs) j.prog = 0; this.close();
  }
  earn(h, n, why) {
    if (!h || !h.def || h.dead || h.gone || !n) return; h.money = (h.money || 0) + n;
    if (h.isPlayer) this.g.feed(`💴 +${yen(n)}（${why}）　所持金 ${yen(h.money)}`, 'ok');
  }
  /* 商品：[キー, 名前, 値段, 買えない理由（空なら買える）] */
  items(h) {
    const P = T.shop.price;
    return [
      ['gun', '拳銃（弾つき）', P.gun, h.hasGun ? '持っている' : ''],
      ['ammo', `拳銃の弾 ${T.weapons.gun.mag}発`, P.ammo, h.hasGun ? '' : '拳銃がない'],
      ['knife', 'ナイフ', P.knife, h.hasKnife ? '持っている' : ''],
      ['med', '救急キット（体力が全快する）', P.med, h.hp >= h.maxHp ? '体力は満タン' : ''],
      ['disguise', '変装セット（その場で服の色を変える）', P.disguise, ''],
      ['goggle', `識別ゴーグル（1回きり。近くの1人が人間かアンドロイドか分かる。残り${this.goggleStock}個）`, P.goggle, this.goggleStock <= 0 ? '売り切れ' : h.goggle ? '持っている' : ''],
    ];
  }
  buy(h, k) {
    const it = this.items(h).find(i => i[0] === k); if (!it || it[3] || (h.money || 0) < it[2]) return false;
    h.money -= it[2]; const g = this.g, W = T.weapons.gun, cw = h.cw; /* 買ったときに着ている服の色（変装は着替える前の色） */
    if (k === 'gun') { h.hasGun = true; h.mag = W.mag; h.ammo = W.mag + T.shop.gunAmmo; }
    else if (k === 'ammo') h.ammo += W.mag;
    else if (k === 'knife') h.hasKnife = true;
    else if (k === 'med') h.hp = h.maxHp;
    else if (k === 'disguise') this.disguise(h);
    else if (k === 'goggle') { h.goggle = 1; this.goggleStock--; }
    /* 武器・弾・変装は店の記録に服の色が残る（変装は着替える前の色）。会議の手がかりになる */
    if (['gun', 'ammo', 'knife', 'disguise'].includes(k)) this.log.push({ t: g.elapsed, k, cw, who: h });
    if (h.isPlayer) { g.sound.ui('pick'); g.feed(`🛒 ${it[1]}を買った（${yen(it[2])}）　残り ${yen(h.money)}`, 'ok'); }
    return true;
  }
  disguise(h) {
    const g = this.g;
    if (h.isPlayer) { g.changeT = 0; g.changeClothes(h); return; }
    const c = g.all.map(o => o.def).filter(d => d.jacket !== h.color); const d = c[Math.floor(g.R() * c.length)]; if (!d) return;
    h.color = d.jacket; h.cw = d.cw; h.setJacket?.(d.jacket);
  }
  /* E の行動：ショップを開く・バイト・識別ゴーグルを使う */
  action(P) {
    const near = (o, r) => Math.hypot(o.x - P.x, o.z - P.z) < r;
    for (const s of this.shops) if (near(s, 2.4)) return { label: `🛒 ${s.name}（所持金 ${yen(P.money || 0)}）`, key: 'E', run: () => this.open(s) };
    for (const j of this.jobs) if (near(j, 2.4)) {
      const cd = (P.jobT || 0) - this.g.elapsed;
      if (cd > 0) return { label: `バイト：${j.name}（あと${Math.ceil(cd)}秒で次のシフト）`, key: '—', run: () => { } };
      return { label: `バイト：${j.name}（${T.money.jobTime}秒で ${yen(T.money.job)}）`, key: 'E長押し', hold: true, pv: () => j.prog, run: (dt) => { P.wantCrouch = false; j.prog += dt / T.money.jobTime; if (j.prog >= 1) { j.prog = 0; P.jobT = this.g.elapsed + T.money.jobCd; this.earn(P, T.money.job, 'バイト'); } } };
    }
    if (P.goggle > 0) { const t = this.scanTarget(P); if (t) return { label: `🥽 識別ゴーグルで調べる：${t.s}（使うと動けない）`, key: 'E長押し', hold: true, freeze: true, pv: () => P.scanP || 0, run: (dt) => { P.scanP = (P.scanP || 0) + dt / T.goggle.time; if (P.scanP >= 1) { P.scanP = 0; this.scan(P, t); } } }; }
    return null;
  }
  /* ゴーグルを向ける相手：前方の近い人（見通せる人だけ） */
  scanTarget(h) {
    const g = this.g, fx = Math.sin(h.h), fz = Math.cos(h.h); let best = null, bd = T.goggle.range;
    for (const o of g.all) { if (o === h || o.dead || o.gone || o.ghost || h.known?.has(o)) continue; const dx = o.x - h.x, dz = o.z - h.z, d = Math.hypot(dx, dz); if (d >= bd || (h.isPlayer && (dx * fx + dz * fz) / (d || 1) < .5)) continue; if (!g.stealth.los(h.x, h.z, 1.6, o.x, o.z, 1.4)) continue; bd = d; best = o; }
    return best;
  }
  /* 識別：人間（クロ・狩人）かアンドロイド（シロ）か。クロに使うと気づかれ、狙われる */
  scan(h, t) {
    const g = this.g; h.goggle = 0; const human = t.role === 'kuro'; h.known.set(t, t.role); h.goggleSaw = { who: t, role: t.role, at: g.elapsed };
    if (human && t.hostile && !t.isPlayer) t.hostile.add(h); /* 正体を見られた狩人は、見た相手を狙う */
    if (h.isPlayer) { g.sound.ui('reveal'); g.fx.banner(human ? `${t.s}は人間` : `${t.s}はアンドロイド`, human ? 'ゴーグルが赤く光った。狩人だ。……向こうも気づいた' : 'ゴーグルが緑に光った。仲間だ', human ? 'lose' : 'win'); g.feed(`🥽 識別ゴーグル：${t.s}は${human ? '人間（クロ）' : 'アンドロイド（シロ）'}だった`, human ? 'bad' : 'ok'); }
    else if (t.isPlayer && human) g.feed(`🥽 ${h.s}に識別ゴーグルを向けられた。正体を知られた`, 'bad');
  }
  open(s) {
    const g = this.g, P = g.player; this.at = s;
    if (!this.el) { this.el = document.createElement('div'); this.el.id = 'shopUI'; this.el.hidden = true; document.body.appendChild(this.el);
      this.el.addEventListener('click', (e) => { const b = e.target.closest('button[data-k]'); if (b) { this.buy(P, b.dataset.k); this.render(); } else if (e.target.closest('.shx') || e.target === this.el) this.close(); });
      this.el.addEventListener('keydown', (e) => { if (e.key === 'Escape' || e.key === 'e' || e.key === 'E') this.close(); e.stopPropagation(); }); }
    this.render(); this.el.hidden = false; this.el.querySelector('.shx')?.focus({ preventScroll: true });
  }
  render() {
    const P = this.g.player; if (!this.el || !this.at) return;
    this.el.innerHTML = `<div class="shp" role="dialog" aria-label="ショップ"><div class="shh"><b>${esc(this.at.name)}</b><span class="shm">所持金 ${yen(P.money || 0)}</span><button type="button" class="shx" aria-label="閉じる">✕</button></div>
      ${this.items(P).map(([k, n, p, no]) => `<button type="button" data-k="${k}" ${no || (P.money || 0) < p ? 'disabled' : ''}><span>${esc(n)}</span><b>${yen(p)}</b>${no ? `<small>${esc(no)}</small>` : (P.money || 0) < p ? '<small>お金が足りない</small>' : ''}</button>`).join('')}
      <p class="shn">買い物の間も、時間は進んでいます。武器・弾・変装を買うと、店の記録に服の色が残ります。</p></div>`;
  }
  get isOpen() { return !!this.el && !this.el.hidden; }
  close() { if (this.el) this.el.hidden = true; this.at = null; }
  update(dt) {
    const g = this.g, P = g.player;
    if (this.isOpen && (P.dead || P.ghost || g.meeting || g.ended || !this.at || Math.hypot(this.at.x - P.x, this.at.z - P.z) > 4)) this.close();
    if (!this.hinted && g.elapsed > T.shop.hintAt && !P.ghost) { this.hinted = true; g.feed(P.role === 'kuro' ? '💴 金色の看板＝ショップ（拳銃・弾・変装）。ただし買うと店の記録に服の色が残る' : '💴 金色の看板＝ショップ（救急キット・識別ゴーグル）、水色の看板＝バイト。部品を付けてもお金が入る'); }
    if (!g.holding?.freeze) P.scanP = 0; /* 手を離すと調べ直し */
    for (const j of this.jobs) if (!g.holding || g.ctxAct?.label?.indexOf(j.name) < 0) j.prog = Math.max(0, j.prog - dt * .5); /* 手を離すと作業が少しずつ戻る */
    this.aiT = (this.aiT || 0) - dt; if (this.aiT > 0) return; this.aiT = 1;
    for (const h of g.all) {
      if (h.isPlayer || h.dead || h.gone) continue;
      /* AI は店の近くを通ったときだけ買う（寄り道はしない）。クロは武器と弾、シロは救急キットとゴーグル */
      if (this.shops.some(s => Math.hypot(s.x - h.x, s.z - h.z) < T.shop.aiR)) {
        if (h.role === 'kuro') { if (!h.hasKnife) this.buy(h, 'knife'); if (h.hasGun && h.ammo < T.weapons.gun.mag) this.buy(h, 'ammo'); if (!h.hasGun && h.money >= T.shop.price.gun + T.shop.aiKeep) this.buy(h, 'gun'); }
        else { if (h.hp < h.maxHp * .6) this.buy(h, 'med'); if (!h.goggle && !h.goggleSaw) this.buy(h, 'goggle'); }
      }
      /* ゴーグルを持ったシロの AI：近くの、まだ分からない人に使う（会議で証言する） */
      if (h.goggle && h.role === 'shiro') { const t = this.scanTarget(h); if (t && g.R() < .25) this.scan(h, t); }
    }
  }
  /* 会議の手がかり：店の記録とゴーグルの証言。add(相手, 点数) は疑いの点数 */
  meetingLines(alive, add, ago) {
    const g = this.g, out = [];
    const recent = this.log.filter(L => g.elapsed - L.t < T.shop.logWindow && ['gun', 'ammo', 'knife', 'disguise'].includes(L.k));
    if (recent.length) { const L = recent[recent.length - 1]; out.push([null, `店の記録（${ago(g.elapsed - L.t)}）：「${L.cw}の服」の客が${L.k === 'gun' ? '拳銃' : L.k === 'ammo' ? '拳銃の弾' : L.k === 'disguise' ? '変装セット' : 'ナイフ'}を買っていった`]); }
    for (const h of alive) {
      const s = h.goggleSaw; if (!s || s.told || h.isPlayer) continue; s.told = true;
      if (h.role === 'shiro') { out.push([h, s.role === 'kuro' ? `識別ゴーグルで見た。${s.who.s}は人間だ。狩人がいる` : `識別ゴーグルで見た。${s.who.s}はアンドロイドだった`]); add(s.who, s.role === 'kuro' ? T.goggle.voteWeight : -T.goggle.voteWeight * .5); }
    }
    return out;
  }
  marks(P) {
    const out = [];
    for (const s of this.shops) out.push({ x: s.x, z: s.z, c: '#ffc23a', s: 'sq', label: '店', lg: 'ショップ' });
    for (const j of this.jobs) out.push({ x: j.x, z: j.z, c: '#3ad6ff', s: 'sq', label: 'バイト', lg: 'バイト' });
    return out;
  }
}
