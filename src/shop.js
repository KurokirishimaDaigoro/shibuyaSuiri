// お金・ショップ・バイト・識別ゴーグル（2026-12-21、kawa さんの依頼）
// お金の入り方：通行人を倒す（財布）、バイト、部品の取り付け（シロ）、障害を壊す（クロ）、獲物を仕留める（懸賞）
// 使い道：ショップで武器・弾・救急キット・変装セット・識別ゴーグルを買う
// 推理とのつながり：武器や弾を買うと店の記録に「服の色」が残り、会議で手がかりとして出る。ゴーグルの結果は会議で強い証言になる
import * as THREE from 'three';
import { T } from './tuning.js';
import { pick } from './chars.js';
/* バイトの雇い主の一言（T.money.jobs の順。シフトを終えたとき、プレイヤーだけ）。自動運転タクシーは尾形交通（docs/design/lloid-world.md） */
const BOSS = [
  ['店長「助かったよ。夜勤の子がまた来なくてね」', '店長「ありがとう。廃棄のおにぎり、持っていくかい？」'],
  ['主任「お疲れ。……受け取ってくれるの、人間だけなんだよな」', '主任「お疲れさん。雨の日はみんな素通りだね」'],
  ['尾形交通の係員「ピカピカだ。センサーの汚れは事故のもとでね」', '尾形交通の係員「助かる。こいつら、自分じゃ洗えないんだ」'],
];
import { cityStd } from './stdmat.js';

const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const yen = (n) => '¥' + Math.round(n).toLocaleString('ja-JP');

/* 屋台の形（台＋柱＋光る看板）。見た目は Codex に磨いてもらう前提の最小の立体 */
export function standMesh(col) {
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
    for (const h of this.g.all) { h.money = T.money.start; h.marked = 0; h.goggle = 0; h.goggleBought = false; h.fakeClaimed = false; h.known = new Map(); h.goggleSaw = null; h.jobT = 0; h.shopT = 0; }
    /* 貯金係：シロの AI のうち aiSavers 人は、ゴーグルの代金が貯まるまで部品運びよりバイトを優先する（全員が部品運びで手が空かないため） */
    { const ws = this.g.all.filter(h => h.role === 'shiro' && !h.isPlayer); for (const h of this.g.all) h.saver = false; const jd = (h) => Math.min(...this.jobs.map(j => Math.hypot(j.x - h.x, j.z - h.z))); ws.sort((a, b) => jd(a) - jd(b)); for (let i = 0; i < T.shop.aiSavers && i < ws.length; i++) ws[i].saver = true; } /* バイトの屋台にいちばん近いシロ */
    this.goggleStock = T.goggle.stock; this.log = []; this.hinted = false; for (const j of this.jobs) j.prog = 0; this.close();
  }
  earn(h, n, why, marked) {
    if (!h || !h.def || h.dead || h.gone || !n) return; h.money = (h.money || 0) + n; if (marked) h.marked = (h.marked || 0) + n; /* アジトの金庫の札には印がある */
    if (h.isPlayer) this.g.feed(`💴 +${yen(n)}（${why}）　所持金 ${yen(h.money)}`, 'ok');
  }
  /* 商品：[キー, 名前, 値段, 買えない理由（空なら買える）] */
  items(h, s = this.at) {
    if (s?.bm) return this.g.bm.items(h); /* 闇市（クロ専用）の商品 */
    const P = T.shop.price;
    return [
      ['gun', '拳銃（弾つき）', P.gun, h.hasGun ? '持っている' : ''],
      ['ammo', `拳銃の弾 ${T.weapons.gun.mag}発`, P.ammo, h.hasGun ? '' : '拳銃がない'],
      ['knife', 'ナイフ', P.knife, h.hasKnife ? '持っている' : ''],
      ['med', '救急キット（体力が全快する）', P.med, h.hp >= h.maxHp ? '体力は満タン' : ''],
      ['disguise', '変装セット（その場で服の色を変える）', P.disguise, ''],
      ...(this.g.modkit?.item(h) ? [this.g.modkit.item(h)] : []),
      ...(this.g.items?.shopItems(h) || []),
      ['goggle', `識別ゴーグル（1回きり。近くの1人が人間かアンドロイドか分かる。残り${this.goggleStock}個）`, P.goggle, this.goggleStock <= 0 ? '売り切れ' : h.goggle ? '持っている' : h.goggleBought ? '1人1回まで' : ''],
    ];
  }
  buy(h, k, s = h.isPlayer ? this.at : null) {
    const it = this.items(h, s).find(i => i[0] === k); if (!it || it[3] || (h.money || 0) < it[2]) return false;
    h.money -= it[2]; const g = this.g, W = T.weapons.gun, cw = h.cw;
    if (h.marked > 0) { h.marked = Math.max(0, h.marked - it[2]); this.log.push({ t: g.elapsed, k: 'marked', cw, who: h }); } /* 印のついた札で払うと、店に残る */ /* 買ったときに着ている服の色（変装は着替える前の色） */
    if (k === 'gun') { h.hasGun = true; h.mag = W.mag; h.ammo = W.mag + T.shop.gunAmmo; }
    else if (k === 'ammo') h.ammo += W.mag;
    else if (k === 'knife') h.hasKnife = true;
    else if (k === 'med') h.hp = h.maxHp;
    else if (k === 'disguise') this.disguise(h);
    else if (k === 'modkit') this.g.modkit.bought(h);
    else if (k === 'detector' || k === 'buzzer') this.g.items.bought(h, k);
    else if (k === 'grenade' || k === 'radar') this.g.bm.bought(h, k);
    else if (k === 'goggle') { h.goggle = 1; h.goggleBought = true; this.goggleStock--; }
    /* 武器・弾・変装は店の記録に服の色が残る（変装は着替える前の色）。会議の手がかりになる */
    if (['gun', 'ammo', 'knife', 'disguise', 'goggle'].includes(k)) this.log.push({ t: g.elapsed, k, cw, who: h });
    if (s?.bm) g.bm.witnessBuy(h, s); /* 闇市は店の記録を残さない。ただし、買うところを見られると証言される */
    if (h.isPlayer) { g.sound.ui('pick'); g.feed(`🛒 ${it[1].split('（')[0]}を買った（${yen(it[2])}）　残り ${yen(h.money)}`, 'ok'); }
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
      return { label: `バイト：${j.name}（${T.money.jobTime}秒で ${yen(T.money.job)}）`, key: 'E長押し', hold: true, pv: () => j.prog, run: (dt) => { P.wantCrouch = false; j.prog += dt / T.money.jobTime; if (j.prog >= 1) { j.prog = 0; P.jobT = this.g.elapsed + T.money.jobCd; this.earn(P, T.money.job, `バイト：${j.name}`); const say = BOSS[this.jobs.indexOf(j)]; if (say) this.g.feed(pick(say, this.g.R), ''); } } };
    }
    if (P.goggle > 0) { const t = this.scanTarget(P); if (t) return { label: `🥽 識別ゴーグルで調べる：${t.s}（使うと動けない）`, key: 'E長押し', hold: true, freeze: true, pv: () => P.scanP || 0, run: (dt) => { P.scanP = (P.scanP || 0) + dt / T.goggle.time; if (P.scanP >= 1) { P.scanP = 0; this.scan(P, t); } } }; }
    return null;
  }
  /* ゴーグルを向ける相手：前方の近い人（見通せる人だけ） */
  /* 前の会議で疑いが強かった人（AI のゴーグルの使いどころ） */
  strongSus() { const s = this.g.lastScore; return s ? [...s].filter(([o, n]) => n >= T.vote.sumStrong).map(([o]) => o) : []; }
  scanTarget(h, only) {
    const g = this.g, fx = Math.sin(h.h), fz = Math.cos(h.h); let best = null, bd = T.goggle.range;
    for (const o of g.all) { if (o === h || o.dead || o.gone || o.ghost || h.known?.has(o) || (only && !only.includes(o))) continue; const dx = o.x - h.x, dz = o.z - h.z, d = Math.hypot(dx, dz); if (d >= bd || (h.isPlayer && (dx * fx + dz * fz) / (d || 1) < .5)) continue; if (!g.stealth.los(h.x, h.z, 1.6, o.x, o.z, 1.4)) continue; bd = d; best = o; }
    return best;
  }
  /* 識別：人間（クロ・狩人）かアンドロイド（シロ）か。クロに使うと気づかれ、狙われる */
  scan(h, t) {
    const g = this.g; h.goggle = 0; const human = t.role === 'kuro' || !!t.mod; /* 書き換えられたアンドロイドは「改造されている」＝クロの側と分かる */ h.known.set(t, human ? 'kuro' : 'shiro'); h.goggleSaw = { who: t, role: human ? 'kuro' : 'shiro', mod: !!t.mod, at: g.elapsed };
    if (human && t.hostile && !t.isPlayer) t.hostile.add(h); /* 正体を見られた狩人は、見た相手を狙う */
    if (h.isPlayer) { g.sound.ui('reveal'); g.fx.banner(t.mod ? `${t.s}は改造されている` : human ? `${t.s}は人間` : `${t.s}はアンドロイド`, t.mod ? 'ゴーグルが赤く光った。制御が書き換えられている。クロの手先だ' : human ? 'ゴーグルが赤く光った。狩人だ。……向こうも気づいた' : 'ゴーグルが緑に光った。仲間だ', human ? 'lose' : 'win'); g.feed(`🥽 識別ゴーグル：${t.s}は${t.mod ? '改造されたアンドロイド（クロの手先）' : human ? '人間（クロ）' : 'アンドロイド（シロ）'}だった`, human ? 'bad' : 'ok'); }
    else if (t.isPlayer && human) g.feed(`🥽 ${h.s}に識別ゴーグルを向けられた。正体を知られた`, 'bad');
  }
  /* 選択の画面（金庫の分け前など）。opts: [{ l: 文言, run }]。選ぶまで閉じても、もう一度開ける */
  open(s, ch = null) {
    const g = this.g, P = g.player; this.at = s; this.ch = ch;
    if (!this.el) { this.el = document.createElement('div'); this.el.id = 'shopUI'; this.el.hidden = true; document.body.appendChild(this.el);
      this.el.addEventListener('click', (e) => { const c = e.target.closest('button[data-c]'); if (c && this.ch) { const o = this.ch.opts[+c.dataset.c]; this.close(); o.run(); return; } const b = e.target.closest('button[data-k]'); if (b) { this.buy(P, b.dataset.k); this.render(); } else if (e.target.closest('.shx') || e.target === this.el) this.close(); });
      this.el.addEventListener('keydown', (e) => { if (e.key === 'Escape' || e.key === 'e' || e.key === 'E') this.close(); e.stopPropagation(); }); }
    this.render(); this.el.hidden = false; this.el.querySelector('.shx')?.focus({ preventScroll: true });
  }
  render() {
    const P = this.g.player; if (!this.el || !this.at) return;
    if (this.ch) { this.el.innerHTML = `<div class="shp" role="dialog" aria-label="${esc(this.ch.title)}"><div class="shh"><b>${esc(this.ch.title)}</b><span class="shm">所持金 ${yen(P.money || 0)}</span><button type="button" class="shx" aria-label="閉じる">✕</button></div>${this.ch.opts.map((o, i) => `<button type="button" data-c="${i}"><span>${esc(o.l)}</span>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</button>`).join('')}<p class="shn">${esc(this.ch.desc)}</p></div>`; return; }
    this.el.innerHTML = `<div class="shp" role="dialog" aria-label="ショップ"><div class="shh"><b>${esc(this.at.name)}</b><span class="shm">所持金 ${yen(P.money || 0)}</span><button type="button" class="shx" aria-label="閉じる">✕</button></div>
      ${this.items(P).map(([k, n, p, no]) => `<button type="button" data-k="${k}" ${no || (P.money || 0) < p ? 'disabled' : ''}><span>${esc(n)}</span><b>${yen(p)}</b>${no ? `<small>${esc(no)}</small>` : (P.money || 0) < p ? '<small>お金が足りない</small>' : ''}</button>`).join('')}
      <p class="shn">${this.at.bm ? '闇市は記録を残さない。ただし、買うところを見られると会議で話される。' : '買い物の間も、時間は進んでいます。武器・弾・変装を買うと、店の記録に服の色が残ります。'}</p></div>`;
  }
  get isOpen() { return !!this.el && !this.el.hidden; }
  close() { if (this.el) this.el.hidden = true; this.at = null; this.ch = null; }
  update(dt) {
    const g = this.g, P = g.player;
    if (this.isOpen && (P.dead || P.ghost || g.meeting || g.ended || !this.at || Math.hypot(this.at.x - P.x, this.at.z - P.z) > 4)) this.close();
    if (!this.hinted && g.elapsed > T.shop.hintAt && !P.ghost) { this.hinted = true; for (const t of P.role === 'kuro' ? ['💴 金色の看板＝ショップ。買うと服の色が記録に残る', '💴 紫の屋台＝闇市。記録は残らないが、人に見られるな'] : ['💴 金色の看板＝ショップ。身を守る道具と調べる道具', '💴 水色の看板＝バイト。部品を付けてもお金が入る']) g.feed(t); /* 1行ずつ短く（長いとミニマップにかぶる） */ }
    if (!g.holding?.freeze) { P.scanP = 0; P.modT = null; } /* 手を離すと、ゴーグルも改造キットも最初から */ /* 手を離すと調べ直し */
    for (const j of this.jobs) if (!g.holding || g.ctxAct?.label?.indexOf(j.name) < 0) j.prog = Math.max(0, j.prog - dt * .5); /* 手を離すと作業が少しずつ戻る */
    this.aiT = (this.aiT || 0) - dt; if (this.aiT > 0) return; this.aiT = 1;
    for (const h of g.all) {
      if (h.isPlayer || h.dead || h.gone) continue;
      /* AI は店の近くを通ったときだけ買う（寄り道はしない）。クロは武器と弾、シロは救急キットとゴーグル */
      if (this.shops.some(s => Math.hypot(s.x - h.x, s.z - h.z) < T.shop.aiR)) {
        if (h.role === 'kuro') { if (!h.modUsed && !h.modkit && h.money >= T.mod.price) this.buy(h, 'modkit'); /* 改造キットが買えるなら先に */ if (!h.hasKnife) this.buy(h, 'knife'); if (h.hasGun && h.ammo < T.weapons.gun.mag) this.buy(h, 'ammo'); if (!h.hasGun && h.money >= T.shop.price.gun + T.shop.aiKeep) this.buy(h, 'gun'); }
        else { if (h.hp < h.maxHp * .6) this.buy(h, 'med'); if (!h.goggle && !h.goggleBought) this.buy(h, 'goggle'); if (!h.buzzer && !h.buzzBought && h.money >= T.items.buzzPrice + (h.saver && !h.goggleBought ? T.shop.price.goggle : 0)) this.buy(h, 'buzzer'); /* ブザーは安いので、ゴーグルの貯金を崩さない範囲で */ }
      }
      /* ゴーグルを持ったシロの AI：近くの、まだ分からない人に使う（会議で証言する） */
      /* ゴーグルを持ったシロの AI：使うのは終盤か、前の会議で疑いが強かった相手が近くにいるときだけ（kawa さんの判断） */
      if (h.goggle && h.role === 'shiro') { const late = g.sudden || g.time < T.goggle.aiLate; const t = this.scanTarget(h, late ? null : this.strongSus()); if (t && g.R() < .25) this.scan(h, t); }
    }
  }
  /* 手が空いたシロの AI：ゴーグルの代金が貯まっていれば店へ、まだならバイトをする。処理したら true */
  aiIdle(h) {
    const g = this.g, A = h.ai, M = T.money; if (h.role !== 'shiro' || h.isPlayer || h.inCar || g.sudden) return false;
    if (A.st === 'job') { if (Math.hypot(A.goal.x - h.x, A.goal.z - h.z) > 3) { A.st = 'idle'; return false; } if (g.elapsed < A.jobUntil) return true; h.jobT = g.elapsed + M.jobCd; this.earn(h, M.job, 'バイト'); if (h.saver && (h.money || 0) < T.shop.price.goggle) { A.st = 'jobwait'; return true; } A.st = 'idle'; return false; }
    const near = (list) => { let b = null, bd = T.shop.aiJobR; for (const s of list) { if (g.avoid(s.x, s.z)) continue; const d = Math.hypot(s.x - h.x, s.z - h.z); if (d < bd) { bd = d; b = s; } } return b; };
    /* 防犯ブザー：1試合に1回、ゴーグルの貯金を崩さない額があれば、近くの店に寄る */
    if (!h.buzzer && !h.buzzBought && (h.money || 0) >= T.items.buzzPrice + (h.saver && !h.goggleBought ? T.shop.price.goggle : 0)) { const s = near(this.shops); if (s) { if (A.st !== 'toshop' || !A.path) g.goTo(h, s.x, s.z, 'toshop', Math.hypot(s.x - h.x, s.z - h.z) > 40); return true; } }
    if (h.goggle || h.goggleBought || this.goggleStock <= 0) return false;
    if ((h.money || 0) >= T.shop.price.goggle) { const s = near(this.shops); if (!s) return false; if (A.st !== 'toshop' || !A.path) g.goTo(h, s.x, s.z, 'toshop', Math.hypot(s.x - h.x, s.z - h.z) > 40); return true; }
    if ((h.jobT || 0) > g.elapsed) { if (h.saver && A.goal && this.jobs.includes(A.goal) && Math.hypot(A.goal.x - h.x, A.goal.z - h.z) < 4) { A.st = 'jobwait'; A.path = null; return true; } return false; } /* 貯金係は次のバイトまでその場で待つ */
    const j = near(this.jobs); if (!j) return false;
    if (Math.hypot(j.x - h.x, j.z - h.z) < 2.2) { A.st = 'job'; A.goal = j; A.path = null; A.jobUntil = g.elapsed + M.jobTime; return true; }
    if (A.st !== 'tojob' || !A.path) { g.goTo(h, j.x, j.z, 'tojob', Math.hypot(j.x - h.x, j.z - h.z) > 40); A.goal = j; }
    return true;
  }
  /* 会議の手がかり：店の記録とゴーグルの証言。add(相手, 点数) は疑いの点数 */
  meetingLines(alive, add, ago, score) {
    const g = this.g, out = [], G = T.goggle;
    const recent = this.log.filter(L => g.elapsed - L.t < T.shop.logWindow && ['gun', 'ammo', 'knife', 'disguise'].includes(L.k));
    if (recent.length) { const L = recent[recent.length - 1]; out.push([null, `店の記録（${ago(g.elapsed - L.t)}）：「${L.cw}の服」の客が${L.k === 'gun' ? '拳銃' : L.k === 'ammo' ? '拳銃の弾' : L.k === 'disguise' ? '変装セット' : 'ナイフ'}を買っていった`]); }
    { const m = this.log.filter(L => L.k === 'marked' && g.elapsed - L.t < T.shop.logWindow).pop(); if (m) { out.push([null, `店の記録（${ago(g.elapsed - m.t)}）：印のついた札（アジトの金庫の金）で払った「${m.cw}の服」の客がいた`]); for (const h of alive) if (h.cw === m.cw) add(h, T.gang.markedSus); } }
    /* ゴーグルの結果は「本人の主張」。クロの AI が、ゴーグルを使ったふりをして嘘をつくこともある（kawa さん：他の人が疑えるように） */
    const claims = [];
    for (const h of alive) { const s = h.goggleSaw; if (!s || s.told || h.isPlayer || h.role !== 'shiro' || h.mod) continue; s.told = true; claims.push([h, s.who, s.role === 'kuro']); }
    if (this.goggleStock < G.stock) for (const h of alive) { if (h.role !== 'kuro' || h.isPlayer || h.fakeClaimed || g.R() >= G.fakeP) continue; const vs = alive.filter(o => o.role === 'shiro' && !o.mod); if (!vs.length) break; h.fakeClaimed = true; claims.push([h, vs[Math.floor(g.R() * vs.length)], true]); break; }
    if (!claims.length) return out;
    const bought = this.log.filter(L => L.k === 'goggle');
    out.push(this.goggleRecord(bought));
    for (const [h, t, human] of claims) this.claimLines(h, t, human, alive, add, score, out, bought);
    return out;
  }
  /* 1件の主張。信用は、話す人自身への疑いと、店の記録（ゴーグルを買った客の服の色）で決まる。言われた側は言い返す（シロでもクロでも同じ重み） */
  claimLines(h, t, human, alive, add, score, out, bought) {
    const G = T.goggle; let cred = 1 / (1 + Math.max(0, score?.get(h) || 0) / G.credDiv);
    out.push([h, human ? (t.mod && !h.mod && h.role === 'shiro' ? `識別ゴーグルで見た。${t.s}は改造されている。クロの手先だ` : `識別ゴーグルで見た。${t.s}は人間だ。狩人がいる`) : `識別ゴーグルで見た。${t.s}はアンドロイドだった`]);
    if (!bought.some(L => L.cw === h.cw || L.cw === h.def.cw)) { const d = alive.find(o => o.role === 'shiro' && o !== h && o !== t && !o.isPlayer); if (d) out.push([d, `店の記録に「${h.cw}の服」の客はいない。${h.s}の話はおかしい`]); add(h, G.liePenalty); cred *= .2; }
    add(t, human ? G.voteWeight * cred : -G.voteWeight * .5 * cred);
    if (human && !t.isPlayer && !t.dead && !t.gone && alive.includes(t)) { out.push([t, this.g.R() < .5 ? `でたらめだ。ゴーグルなんて、ただの言い訳だろ` : `${h.s}こそ怪しい。なぜ私を名指しする？`]); add(h, G.rebut); }
  }
  goggleRecord(bought) { return [null, `店の記録：識別ゴーグルは${bought.length}個売れた（買った客の服：${bought.map(L => L.cw).join('、') || 'なし'}）`]; }
  /* プレイヤーが会議でゴーグルの結果を話す */
  playerClaim(M) {
    const P = this.g.player, s = P.goggleSaw; if (!s || s.told || !M) return; s.told = true;
    const add = (h, n) => { if (M.score.has(h)) M.score.set(h, M.score.get(h) + n); };
    const bought = this.log.filter(L => L.k === 'goggle'), out = [];
    if (!M.lines.some(l => !l[0] && l[1].startsWith('店の記録：識別ゴーグル'))) out.push(this.goggleRecord(bought)); /* AI の主張がなかった会議でも、販売の記録を出す */
    this.claimLines(P, s.who, s.role === 'kuro', M.alive, add, M.score, out, bought);
    for (const l of out) M.lines.push(l);
  }
  marks(P) {
    const out = [];
    for (const s of this.shops) out.push({ x: s.x, z: s.z, c: '#ffc23a', s: 'sq', label: '店', lg: 'ショップ' });
    for (const j of this.jobs) out.push({ x: j.x, z: j.z, c: '#3ad6ff', s: 'sq', label: 'バイト', lg: 'バイト' });
    return out;
  }
}
