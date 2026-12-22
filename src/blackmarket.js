// 闇市（クロ専用ショップ）・グレネード（車の誘爆）・リッチな通行人・レーダー（2026-12-22 kawa さんの依頼。数値は仮決め）
// 狙い：クロの勝ち方の1つとして「通行人を倒して稼ぐ → 強い武器を買う → 通行人もシロも倒す」という、高難易度だが可能なビルドを作る
// - 闇市：路地裏の屋台。人間（クロ）にしか売らない。店の記録は残らないが、買うところを見られると会議で証言される
// - グレネード：E ではなく武器の4番。投げて約2秒で爆発。近くの車は少し遅れて誘爆し、車どうしで連鎖する
// - リッチな通行人：金色のコートの通行人。倒すと札束を落とす（拾った人のもの）
// - レーダー：買うとしばらく、リッチな通行人が地図に映る
// - ギャングの金庫からも、グレネードかレーダーが出ることがある
import * as THREE from 'three';
import { T } from './tuning.js';
import { standMesh, yen } from './shop.js';
import { pick } from './chars.js';
/* 売人の台詞（T.bm.at の順）：開いたとき・買ったとき・シロ（アンドロイド）を断るとき。路地裏＝無口な老人、高架下＝調子のいい若者、ガード下＝事務的な女 */
const SELLER = [
  { hi: ['……金はあるのか', '……狩りの道具か。見ていけ'], buy: ['……火の扱いには気をつけな', '……俺から買ったことは忘れろ'], no: ['……アンドロイドに売るものはない。人間を連れてきな', '……鉄の匂いがする客には売らねえ'] },
  { hi: ['お、人間の客だ。今夜は何を狩る？', 'いらっしゃい。安くはないけど、確かな品だよ'], buy: ['毎度！ 派手にやりすぎると警察が来るからね', 'まいど。ドローンには気をつけて'], no: ['ごめんね、アンドロイドはお断りなんだ', 'あんた、人間じゃないでしょ。目で分かるよ'] },
  { hi: ['現金のみ。記録は残さない', '用件だけ言って'], buy: ['取引成立。ここで会ったことは誰にも言わないで', '確かに。……見られていないといいわね'], no: ['機械に売る品はないわ', '回路の匂いがする。帰って'] },
];

const GOLD = [1.0, .78, .22];

export class BlackMarket {
  constructor(g) {
    this.g = g;
    this.stalls = T.bm.at.map(([x, z, name], i) => { const q = g.nearWalk(x, z); const m = standMesh(new THREE.Color(1.6, .3, 2.6)); m.position.set(q[0], 0, q[1]); m.rotation.y = Math.atan2(-q[0], -q[1]); g.scene.add(m); return { x: q[0], z: q[1], mesh: m, name, bm: true, i }; });
    this.nades = []; this.booms = []; this.blasts = []; this.pending = []; this.wrecks = []; this.cash = []; this.richSet = false;
    const fm = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 2.6, .6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.fire = []; for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), fm.clone()); m.visible = false; m.layers.enableAll(); g.scene.add(m); this.fire.push({ m, t: 0 }); }
    this.nadeGeo = new THREE.SphereGeometry(.07, 8, 6); this.nadeMat = new THREE.MeshStandardMaterial({ color: 0x2f3a22, roughness: .6, metalness: .3 });
    this.wreckMat = new THREE.MeshStandardMaterial({ color: 0x14110e, roughness: 1 }); this.cashMat = new THREE.MeshStandardMaterial({ color: 0xc8a43a, emissive: 0x3a2a00, roughness: .5 });
  }
  reset() {
    const g = this.g; for (const h of g.all) { h.grenades = 0; h.radarT = 0; }
    for (const n of this.nades) g.scene.remove(n.mesh); for (const c of this.cash) g.scene.remove(c.mesh);
    this.nades = []; this.pending = []; this.cash = []; this.earnQ = new Map(); this.blasts = [];
    if (!this.richSet) this.setupRich();
  }
  /* リッチな通行人：群衆のうち何人かを、金色のコートにする（倒れても同じ人が別の場所で歩き直す） */
  setupRich() {
    const C = this.g.crowd; if (!C?.peds?.length) return; this.richSet = true;
    const pool = C.peds.filter(p => !p.scr), step = Math.max(1, Math.floor(pool.length / T.rich.n));
    /* 描画の枠は毎フレーム詰め直され、そのとき p.coat から色を入れ直す。p.coat を金色にして、今その人が使っている枠を無効にする（次の描画で塗り直される） */
    for (let i = 0; i < T.rich.n && i * step < pool.length; i++) { const p = pool[i * step]; p.rich = true; p.coat = GOLD; for (let s = 0; s < C.owners.length; s++) if (C.owners[s] === p.i) C.owners[s] = -1; }
  }
  richPeds() { return (this.g.crowd?.peds || []).filter(p => p.rich && !p.dead); }
  /* 商品：[キー, 名前, 値段, 買えない理由] */
  items(h) {
    if (h.role !== 'kuro') return []; /* 人間（クロ）にしか売らない */
    const B = T.bm, out = [
      ['grenade', `グレネード（武器の4番。投げて約${T.weapons.grenade.fuse}秒で爆発し、近くの車は誘爆する。最大${B.maxNades}個。持っている数 ${h.grenades || 0}）`, B.price.grenade, (h.grenades || 0) >= B.maxNades ? 'これ以上持てない' : ''],
      ['radar', `レーダー（${B.radarTime}秒、金色のコートの「リッチな通行人」が地図に映る）`, B.price.radar, h.radarT > 0 ? '使っている' : ''],
    ];
    return out;
  }
  say(s, kind) { const L = SELLER[s.i % SELLER.length]; this.g.feed(`${s.name}「${pick(L[kind], this.g.R)}」`, kind === 'no' ? 'warn' : ''); }
  bought(h, k) {
    if (h.isPlayer && this.g.shop.at?.bm) this.say(this.g.shop.at, 'buy');
    if (k === 'grenade') { h.grenades = (h.grenades || 0) + 1; if (h.isPlayer && h.weapon !== 'gun') h.weapon = 'grenade'; }
    else if (k === 'radar') { h.radarT = T.bm.radarTime; if (h.isPlayer) this.g.feed(`📡 レーダー：${T.bm.radarTime}秒、リッチな通行人が地図に映る`, 'ok'); }
  }
  /* 闇市で買うところを見られると、会議で「闇市で買い物をするのを見た」と証言される（店の記録は残らない） */
  witnessBuy(h, s) { const g = this.g, w = g.stealth.witnesses(s.x, s.z, h, g.all.filter(o => !o.dead && !o.gone && o !== h)); if (w.named.length) g.witness({ mobs: [], named: w.named }, h, 'bm', s.x, s.z); }
  /* 金庫から出るもの：グレネードかレーダー（どちらも出ないこともある） */
  vaultLoot(P) {
    const r = this.g.R(), V = T.bm.vault;
    if (r < V.grenade) { P.grenades = Math.min(T.bm.maxNades, (P.grenades || 0) + V.nades); return `グレネード${V.nades}個`; }
    if (r < V.grenade + V.radar) { P.radarT = T.bm.radarTime; return 'レーダー'; }
    return '';
  }
  /* プレイヤーの E：闇市を開く（シロは断られる） */
  action(P) {
    if (P.dead || P.ghost) return null;
    const s = this.stalls.find(s => Math.hypot(s.x - P.x, s.z - P.z) < 2.4); if (!s) return null;
    if (P.role !== 'kuro') return { label: `🚫 ${s.name}（売人は黙っている）`, key: 'E', run: () => this.say(s, 'no') };
    return { label: `🗝 ${s.name}（クロ専用。所持金 ${yen(P.money || 0)}）`, key: 'E', run: () => { this.say(s, 'hi'); this.g.shop.open(s); } };
  }
  /* 札束を落とす（リッチな通行人が倒れたとき） */
  dropCash(p) {
    const g = this.g, n = Math.round((T.rich.cash[0] + g.R() * (T.rich.cash[1] - T.rich.cash[0])) / 100) * 100;
    const m = new THREE.Mesh(new THREE.BoxGeometry(.3, .1, .18).translate(0, .05, 0), this.cashMat); m.position.set(p.rx + .4, 0, p.rz); m.layers.enableAll(); g.scene.add(m);
    this.cash.push({ x: p.rx + .4, z: p.rz, n, mesh: m, t: T.rich.cashKeep });
  }
  /* 爆発で倒した通行人の財布：焼けて少ししか残らない。1回の爆発ぶんをまとめて1行で知らせる */
  blastEarn(a) { const q = this.earnQ.get(a) || { n: 0, k: 0, t: .6 }; q.n += T.money.mobBlast; q.k++; q.t = .6; this.earnQ.set(a, q); }
  /* ---- グレネード ---- */
  throwFrom(att, ox, oy, oz, tx, ty, tz) {
    const W = T.weapons.grenade, dx = tx - ox, dz = tz - oz, d = Math.hypot(dx, dz), dd = Math.min(d, W.range), k = d > 0 ? dd / d : 0;
    const ex = ox + dx * k, ez = oz + dz * k, ft = Math.max(.45, Math.min(1.3, dd / W.speed)), ey = d > W.range ? 0 : ty;
    const mesh = new THREE.Mesh(this.nadeGeo, this.nadeMat); mesh.layers.enableAll(); this.g.scene.add(mesh);
    this.nades.push({ att, x: ox, y: oy, z: oz, vx: (ex - ox) / ft, vz: (ez - oz) / ft, vy: (ey - oy + .5 * W.grav * ft * ft) / ft, t: W.fuse, mesh, from: { x: att.x, z: att.z } });
    att.grenades--; this.g.sound.swing('fist', ox, oz);
  }
  /* 地面に落ちた：音がして、見えた AI は dodge の確率で逃げる（気づけば避けられる） */
  landed(n) {
    const g = this.g, W = T.weapons.grenade; g.sound.tone(1800, 1700, .12, .06, 'square', n.x, n.z);
    for (const h of g.all) { if (h.isPlayer || h.dead || h.gone || !h.ai || h === n.att) continue; if (Math.hypot(h.x - n.x, h.z - n.z) > W.r + 2 || g.R() >= W.dodge) continue; if (!g.stealth.los(h.x, h.z, 1.6, n.x, n.z, .3)) continue;
      const A = h.ai; A.st = 'flee'; A.from = { x: n.x, z: n.z }; A.fleeT = g.elapsed; A.path = null; }
  }
  /* from＝投げた場所。目撃と手配は、爆発した場所ではなく投げた場所で決める（爆発を見た人には、投げた人の服までは見えない） */
  explode(x, z, att, car, from = { x, z }) {
    const g = this.g, C = g.combat, W = T.weapons.grenade, R = car ? W.carR : W.r, D = car ? W.carDmg : W.dmg;
    /* 演出（形と色は Codex に磨いてもらう前提） */
    const f = this.fire.find(f => f.t <= 0) || this.fire[0]; f.t = .55; f.x = x; f.z = z; f.r = R * .55; f.m.visible = true;
    C.spark(x, .8, z, 0, 1, 0, 30, [8, 4, 1.2]); C.flashes.push({ x, y: 1.5, z, t: .35, red: false });
    g.sound.burst?.(1.4, 260, 1.1, x, z, 'lowpass', .7); g.sound.tone(52, 28, .9, 1.1, 'sawtooth', x, z);
    const P = g.player, pd = Math.hypot(P.x - x, P.z - z); if (pd < 40) C.hitstop = Math.max(C.hitstop, .08 * (1 - pd / 40));
    this.from = from; /* この間に起きた死傷の目撃は from で数える（game.onCombat） */
    /* 人・ロボ・ギャング */
    for (const a of [...C.actors]) { if (a.dead || a.gone || a.kind === 'drone') continue; const d = Math.hypot(a.x - x, a.z - z); if (d > R) continue; C.damage(a, D * (1 - .75 * d / R), att, { weapon: 'grenade' }); }
    /* 通行人 */
    for (const p of C.crowd.around(x, z, R)) { if (p.dead) continue; if (Math.hypot(p.rx - x, p.rz - z) < R * .85) C.killMob(p, att, 'grenade'); }
    this.from = null; C.crowd.scare(x, z, 70, 10);
    /* 手配・目撃・爆発音（見た人は「グレネードを投げるのを見た」） */
    if (!car && att?.def) { const w = g.stealth.witnesses(from.x, from.z, att, g.all.filter(o => !o.dead && !o.gone && o !== att)); g.police.add(att, (w.mobs.length || w.named.length) ? T.heat.killSeen : T.heat.shotSeen, from.x, from.z, true); g.witness(w, att, 'bomb', from.x, from.z); }
    g.heard?.(x, z, '爆発音', W.hear);
    /* 街中に聞こえる：爆発の場所が全員の地図にしばらく出て、近くのシロの AI が見に行く（防犯ブザーと同じ動き） */
    const near = this.blasts.find(b => b.t > 0 && Math.hypot(b.x - x, b.z - z) < 25);
    if (near) near.t = W.mapTime; else { const b = { x, z, t: W.mapTime, at: g.elapsed, broke: null }; this.blasts.push(b);
      const goers = g.all.filter(h => h.role === 'shiro' && !h.mod && !h.isPlayer && !h.dead && !h.gone && h.ai && Math.hypot(h.x - x, h.z - z) < W.react && Math.hypot(h.x - x, h.z - z) > W.r + 4).sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z));
      for (const h of goers.slice(0, W.goers)) if (!h.ai.buzzTo) h.ai.buzzTo = b; }
    /* 車の誘爆：近くの車が少し遅れて爆発する（人が乗っている車は、試作では誘爆しない） */
    for (const c of g.traffic.cars) { if (c.hidden || c.boom || c.npc || c === P.car) continue; if (Math.hypot(c.rx - x, c.rz - z) < (car ? W.carChainR : W.chainR)) { c.boom = true; this.pending.push({ c, t: W.chainDelay[0] + g.R() * (W.chainDelay[1] - W.chainDelay[0]), att, from }); } }
  }
  wreck(c) {
    const g = this.g; c.hidden = true; c.ai = false; c.parked = true;
    const m = new THREE.Mesh(new THREE.BoxGeometry(c.wid || 1.8, 1.05, c.len || 4.3).translate(0, .55, 0), this.wreckMat); m.position.set(c.rx, 0, c.rz); m.rotation.y = c.rh; m.layers.enableAll(); g.scene.add(m);
    this.wrecks.push(m); if (this.wrecks.length > T.weapons.grenade.maxWrecks) g.scene.remove(this.wrecks.shift());
  }
  update(dt) {
    const g = this.g, W = T.weapons.grenade, P = g.player;
    for (const h of g.all) if (h.radarT > 0) h.radarT = Math.max(0, h.radarT - dt);
    for (const b of this.blasts) b.t -= dt; this.blasts = this.blasts.filter(b => b.t > 0);
    for (const [a, q] of this.earnQ) { q.t -= dt; if (q.t <= 0) { this.earnQ.delete(a); g.shop.earn(a, q.n, `焼け残った財布 ${q.k}人分`); } }
    /* 投げたグレネード：放物線。地面で跳ね、建物で跳ね返る */
    for (const n of this.nades) {
      n.vy -= W.grav * dt; const nx = n.x + n.vx * dt, nz = n.z + n.vz * dt, ny = n.y + n.vy * dt;
      if (g.world.buildingAt(nx, nz, Math.max(.1, ny))) { n.vx *= -.35; n.vz *= -.35; } else { n.x = nx; n.z = nz; }
      n.y = ny; if (n.y < .07) { n.y = .07; n.vy = Math.abs(n.vy) * .3; n.vx *= .55; n.vz *= .55; if (!n.landed) { n.landed = true; this.landed(n); } }
      n.mesh.position.set(n.x, n.y, n.z); n.t -= dt;
      if (n.t <= 0) { g.scene.remove(n.mesh); this.explode(n.x, n.z, n.att, false, n.from); }
    }
    this.nades = this.nades.filter(n => n.t > 0);
    for (const q of this.pending) { q.t -= dt; if (q.t <= 0) { this.wreck(q.c); this.explode(q.c.rx, q.c.rz, q.att, true, q.from); } }
    this.pending = this.pending.filter(q => q.t > 0);
    for (const f of this.fire) { if (f.t <= 0) continue; f.t -= dt; const k = 1 - f.t / .55; f.m.position.set(f.x, 1 + k, f.z); f.m.scale.setScalar(f.r * (.35 + k)); f.m.material.opacity = Math.max(0, 1 - k * 1.1); if (f.t <= 0) f.m.visible = false; }
    /* 札束：近くを通った名前のある人が拾う */
    for (const c of this.cash) { c.t -= dt; if (c.t <= 0) { g.scene.remove(c.mesh); continue; } for (const h of g.all) { if (h.dead || h.gone || h.ghost || !h.def) continue; if (Math.hypot(h.x - c.x, h.z - c.z) < 1.6) { g.shop.earn(h, c.n, '札束'); c.t = 0; break; } } if (c.t <= 0) g.scene.remove(c.mesh); }
    this.cash = this.cash.filter(c => c.t > 0);
  }
  marks(out) {
    const g = this.g, P = g.player, sees = P.role === 'kuro' || !!P.ghost;
    if (sees) for (const s of this.stalls) out.push({ x: s.x, z: s.z, c: '#b45cff', s: 'sq', label: '闇市', lg: '闇市（クロ専用）' });
    for (const b of this.blasts) out.push({ x: b.x, z: b.z, c: '#ff7a1a', big: true, blink: true, edge: true, label: '爆発', lg: '爆発があった場所' });
    if (P.radarT > 0) for (const p of this.richPeds()) out.push({ x: p.rx, z: p.rz, c: '#ffd23a', s: 'tri', edge: true, label: '¥', lg: 'リッチな通行人（レーダー）' });
    for (const c of this.cash) if (Math.hypot(c.x - P.x, c.z - P.z) < 80) out.push({ x: c.x, z: c.z, c: '#ffd23a', s: 'sq', label: '札束', lg: '札束' });
  }
}
