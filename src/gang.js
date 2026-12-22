// ギャング：アジト（ボスと見張り。場所は円山町・宇田川町・宮益坂・南平台・神南から試合ごとにランダム）、街角にたむろする組、二重ロックの金庫。
// 元の『山手線推理』のギャングを3Dの渋谷に移したもの。ぶつかる・殴る・アジトに入ると絡まれる。
// 金庫は2人いないと開かない（近くの名前付きキャラに「ついて来て」と頼む）。開けると警報が鳴り、アジト中のギャングが来る。
import * as THREE from 'three';
import { T } from './tuning.js';
import { Human } from './human.js';
import { cityStd } from './stdmat.js';
import { yen } from './shop.js';
import { pick } from './chars.js';
/* ギャング＝原作「ロイドキラーロイド」の港北ファイナンス（駅裏の金融業者。昔の組の帳簿を引き継いだ取り立て屋。2026-12-22 kawa さん確定） */
export const ORG = '港北ファイナンス';
/* ギャングの台詞：アジトに近づいたときの見張りの警告、絡んできたときの一言（子分／ボス） */
const WARN = ['おい、そこで止まれ。この先は港北ファイナンスの事務所だ', '迷子か？ 回れ右して帰んな', 'うちに借りでもあるのか？ ねえなら消えな', 'アンドロイドか人間か知らねえが、ここは通さねえ'];
const SHOUT = { base: ['入っていいって誰が言った！', 'おい、侵入者だ！ 囲め！', '組の帳簿に近づく奴は許さねえ！'],
  street: ['どこ見て歩いてんだ、てめえ！', '肩がぶつかったぞ。詫び料は利子つきだ', 'いい度胸じゃねえか。取り立ての時間だ'],
  boss: ['……俺のシマで騒ぐな。片付けろ', '金庫の金が欲しいか。なら、俺を倒してからにしな', '借りは必ず取り立てる。それが港北のやり方だ'] };

const wrapH = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function vaultMesh() {
  const g = new THREE.Group();
  const steel = cityStd({ color: 0x3a3f48, roughness: .35, metalness: .8 }, 1.4), dark = cityStd({ color: 0x15171b, roughness: .6, metalness: .5 }, 1.2);
  g.add(new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.5, .9).translate(0, .75, 0), steel));
  g.add(new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.3, .05).translate(0, .75, .47), dark));
  const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, .6, .3), toneMapped: false });
  const dials = [];
  for (const x of [-.28, .28]) { const d = new THREE.Mesh(new THREE.CylinderGeometry(.13, .13, .06, 16).rotateX(Math.PI / 2).translate(x, .85, .52), steel); g.add(d); dials.push(d); const l = new THREE.Mesh(new THREE.SphereGeometry(.04, 8, 6), lamp.clone()); l.position.set(x, 1.12, .5); g.add(l); dials.push(l); }
  g.userData = { dials };
  return g;
}
function shutterMesh() {
  const g = new THREE.Group();
  const wall = cityStd({ color: 0x24202a, roughness: .8 }, 1.2), sh = cityStd({ color: 0x5a5e66, roughness: .5, metalness: .6 }, 1.2);
  g.add(new THREE.Mesh(new THREE.BoxGeometry(6, 3.4, .4).translate(0, 1.7, 0), wall));
  for (let i = 0; i < 9; i++) g.add(new THREE.Mesh(new THREE.BoxGeometry(3.6, .26, .06).translate(0, .2 + i * .3, .24), sh));
  const neon = new THREE.Mesh(new THREE.BoxGeometry(2.4, .3, .08).translate(0, 3.1, .26), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, .5, 1.2), toneMapped: false }));
  g.add(neon); g.userData = { neon };
  return g;
}

export class Gang {
  constructor(game) {
    this.g = game; this.members = []; this.helper = null; this.vaultT = 0; this.alarmT = 0;
    const G = T.gang;
    this.vault = { x: 0, z: 0, mesh: vaultMesh(), open: false }; game.scene.add(this.vault.mesh);
    this.door = shutterMesh(); game.scene.add(this.door);
    this.placeBase(0);
    const mk = (boss) => { const h = new Human(game.scene, boss ? { jacket: 0x1c0a0e, accent: 0xffc23a, hairStyle: 2, hair: 0xd4af37, pants: 0x101014 } : { jacket: 0x7a1f2b, accent: 0xff2a3a, hairStyle: 0, hair: 0x2a0d0d, cap: 0x111114, pants: 0x1a1a22 }); h.gang = true; h.boss = boss; h.kind = 'human'; h.s = boss ? '取り立て屋の頭' : '取り立て屋'; h.col = {}; h.ai = {}; return h; };
    for (let i = 0; i < G.baseN; i++) this.members.push(Object.assign(mk(false), { home: 'base' }));
    this.members.push(Object.assign(mk(true), { home: 'base' }));
    for (let i = 0; i < G.streetGroups * G.groupN; i++) this.members.push(Object.assign(mk(false), { home: 'street', grp: Math.floor(i / G.groupN) }));
    this.hide();
  }
  /* アジトの場所：T.gang.bases の候補のどれか（試合ごとにランダム） */
  placeBase(i) {
    const g = this.g, G = T.gang, B = G.bases[i], H = g.nearWalk(B[0], B[1]);
    this.base = { x: H[0], z: H[1], name: B[2] };
    const v = g.nearWalk(H[0] + G.vaultOff[0], H[1] + G.vaultOff[1]); this.vault.x = v[0]; this.vault.z = v[1];
    this.vault.mesh.position.set(v[0], 0, v[1]); this.vault.mesh.rotation.y = Math.atan2(H[0] - v[0], H[1] - v[1]);
    for (const d of this.vault.mesh.userData.dials) if (d.geometry.type === 'SphereGeometry') d.material.color.setRGB(6, .6, .3); /* 前の試合で開けたランプを赤に戻す */
    this.door.position.set(H[0] + (H[0] - v[0]) * .4, 0, H[1] + (H[1] - v[1]) * .4); this.door.rotation.y = this.vault.mesh.rotation.y + Math.PI;
  }
  hide() { for (const h of this.members) { h.root.visible = false; this.g.combat.remove(h); } }
  /* 試合ごとに配置し直す：アジト組はアジトの中、街角の組は駅前以外の地区にばらける */
  reset() {
    const g = this.g, G = T.gang, R = g.R; this.helper = null; this.vaultT = 0; this.alarmT = 0; this.vault.open = false; this.vault.cash = 0; this.deal = null;
    this.placeBase(Math.floor(R() * G.bases.length) % G.bases.length);
    const spots = []; for (let k = 0; k < G.streetGroups; k++) { const p = g.openPoint(0, 0, 330); spots.push(p); }
    for (const h of this.members) {
      g.combat.remove(h); h.dead = false; h.deadT = 0; h.gone = null; h.body.rotation.set(0, 0, 0); h.maxHp = h.hp = h.boss ? G.bossHp : G.hp; h.lastHit = null;
      let x, z; if (h.home === 'base') { const a = R() * 6.28, r = h.boss ? 1.5 : 3 + R() * 4; [x, z] = g.nearWalk(this.base.x + Math.cos(a) * r, this.base.z + Math.sin(a) * r); if (h.boss) [x, z] = g.nearWalk((this.base.x + this.vault.x) / 2, (this.base.z + this.vault.z) / 2); }
      else { const s = spots[h.grp]; [x, z] = g.nearWalk(s[0] + (R() - .5) * 4, s[1] + (R() - .5) * 4); }
      h.x = h.hx = x; h.z = h.hz = z; h.h = R() * 6.28; h.speed = 0; h.foe = null; h.cd = 0; h.idleT = R() * 4; h.wx = x; h.wz = z; h.root.visible = true; h.weapon = h.boss ? 'gun' : 'fist'; h.hasGun = h.boss;
      g.combat.add(h);
    }
  }
  shout(h) { /* 絡んできたギャングの一言（プレイヤーの近くのときだけ） */
    const g = this.g, P = g.player; if (!h || Math.hypot(h.x - P.x, h.z - P.z) > T.gang.voiceR) return;
    g.feed(`${h.s}「${pick(h.boss ? SHOUT.boss : SHOUT[h.home === 'base' ? 'base' : 'street'], g.R)}」`, 'bad');
  }
  inBase(x, z) { return Math.hypot(x - this.base.x, z - this.base.z) < T.gang.baseR; }
  alert(foe, why) { /* アジト中が一斉に動く */ for (const h of this.members) if (h.home === 'base' && !h.dead) h.foe = foe; if (foe.isPlayer && why) { this.g.feed(why, 'bad'); this.shout(this.members.filter(h => h.home === 'base' && !h.dead).sort((a, b) => Math.hypot(a.x - foe.x, a.z - foe.z) - Math.hypot(b.x - foe.x, b.z - foe.z))[0]); } }
  groupAggro(v, foe) { for (const o of this.members) if (!o.dead && (o === v || (v.home === 'base' ? o.home === 'base' : o.home === 'street' && o.grp === v.grp))) { const first = !o.foe; o.foe = foe; if (first && o === v && foe.isPlayer) this.g.feed(v.home === 'base' ? `${ORG}の取り立て屋が襲ってきた！` : `${ORG}の取り立て屋に絡まれた！`, 'bad'); } }
  aggro(h, foe) {
    if (h.dead || !foe || foe.gang) return; const first = !h.foe; h.foe = foe;
    for (const o of this.members) if (!o.dead && o !== h && (h.home === 'base' ? o.home === 'base' : o.grp === h.grp && o.home === 'street')) o.foe = o.foe || foe;
    if (first && foe.isPlayer) { this.g.feed(h.home === 'base' ? `${ORG}の取り立て屋が襲ってきた！` : `${ORG}の取り立て屋に絡まれた！`, 'bad'); this.shout(h); }
  }
  /* 戦闘イベント（game.onCombat の先頭から呼ぶ）。ギャングが絡む事件は推理の証拠にしない：会議で「ギャングを倒すのを見た」と疑われないように */
  onCombat(e) {
    const a = e.actor || e.killer, v = e.victim;
    if (a?.gang) { if (v && !v.gang) { v.hostile?.add(a); if (e.type === 'kill' && v.def) this.g.died(v, null, 'gang'); } return true; }
    if (v?.gang && a && !a.police) { this.groupAggro(v, a); if (e.type === 'kill') { if (a.isPlayer) this.g.feed(v.boss ? '取り立て屋の頭を倒した' : '取り立て屋を倒した', 'ok'); if (a.def) this.g.shop.earn(a, v.boss ? T.gang.bossCash : T.gang.memberCash, v.boss ? '頭の財布' : '取り立て屋の財布'); } return true; }
    return false;
  }
  update(dt) {
    const g = this.g, G = T.gang, P = g.player, cars = g.traffic.cars;
    const live = !P.dead && !P.ghost && !P.inCar && !g.ended ? [P] : []; /* 絡まれるきっかけはプレイヤーだけ（AI同士の偶然の喧嘩で試合が崩れないように） */
    this.warnT = Math.max(0, (this.warnT || 0) - dt);
    if (live.length && this.warnT <= 0 && !this.inBase(P.x, P.z) && Math.hypot(P.x - this.base.x, P.z - this.base.z) < T.gang.baseR + T.gang.warnR && this.members.some(h => h.home === 'base' && !h.dead && !h.foe)) {
      this.warnT = T.gang.warnCd; g.feed(`${ORG}の見張り「${pick(WARN, g.R)}」`, 'warn'); } /* 入る前に一度だけ警告する（入ると一斉に襲ってくる） */
    for (const h of this.members) {
      if (h.dead) { if (h.root.visible) h.animate(dt); continue; }
      const near = Math.hypot(h.x - P.x, h.z - P.z) < T.ai.visibleRadius; h.root.visible = near; h.cd -= dt;
      if (h.foe && (h.foe.dead || h.foe.gone || h.foe.inCar || h.foe.ghost)) h.foe = null;
      if (!h.foe) { /* 絡まれるきっかけ：ぶつかる（走って体が触れる）、アジトの中に入る */
        for (const o of live) { const d = Math.hypot(o.x - h.x, o.z - h.z); if (d < G.bump && (o.speed || 0) > 3) { this.aggro(h, o); break; } if (h.home === 'base' && this.inBase(o.x, o.z) && d < G.baseR) { this.alert(o, o.isPlayer ? 'アジトに入った！ 取り立て屋が来る' : ''); break; } }
      }
      let wantH = null, sp = 0;
      if (h.foe) {
        const f = h.foe, d = Math.hypot(f.x - h.x, f.z - h.z), hd = Math.hypot(h.x - h.hx, h.z - h.hz);
        if (d > G.giveUp || (h.home === 'base' && hd > G.baseR + G.leash)) { h.foe = null; }
        else {
          wantH = Math.atan2(f.x - h.x, f.z - h.z);
          if (h.boss) { sp = d > G.bossStop ? G.bossRun : 0; if (d < G.bossRange && h.cd <= 0 && Math.abs(wrapH(wantH - h.h)) < G.aimTol && g.stealth.los(h.x, h.z, 1.5, f.x, f.z, 1.2)) { h.cd = G.bossCd; h.attack('gun'); h.rec = 1; h.firing = 1; h.animate(0); const m = h.muzzle(new THREE.Vector3()); const dv = new THREE.Vector3(f.x - m.x, 1.15 - (f.crouch || 0) * .4 - m.y, f.z - m.z).normalize(); g.combat.shoot(h, m, dv, { dmg: G.bossDmg, spread: G.bossSpread }); g.heard(h.x, h.z, '銃声'); } }
          else { sp = d > G.meleeStop ? G.run : 0; if (d < G.meleeR && h.cd <= 0) { h.cd = G.hitCd; g.combat.melee(h, 'fist'); } }
        }
      }
      if (!h.foe) { /* ふだん：持ち場のまわりをぶらつく */
        const dHome = Math.hypot(h.hx - h.x, h.hz - h.z);
        if (dHome > G.homeR) { wantH = Math.atan2(h.hx - h.x, h.hz - h.z); sp = G.homeWalk; }
        else { h.idleT -= dt; if (h.idleT <= 0) { h.idleT = G.idleT[0] + g.R() * G.idleT[1]; const a = g.R() * 6.28; [h.wx, h.wz] = [h.hx + Math.cos(a) * G.idleR, h.hz + Math.sin(a) * G.idleR]; } const dw = Math.hypot(h.wx - h.x, h.wz - h.z); if (dw > .6) { wantH = Math.atan2(h.wx - h.x, h.wz - h.z); sp = G.idleWalk; } }
      }
      h.move(dt, wantH, sp, g.world, near ? cars : null, 8);
      if (near) h.animate(dt); else h.root.position.set(h.x, 0, h.z);
    }
    this.vaultUpdate(dt);
    this.door.userData.neon.material.color.setRGB(6, .5 + (this.alarmT > 0 ? Math.sin(g.elapsed * 14) * .5 + .5 : 0) * 3, 1.2);
  }
  /* 同行：近くの名前付きキャラに「ついて来て」と頼むと、しばらく後ろを歩く（クロかもしれない） */
  follow(h) { const g = this.g; this.helper = h; h.ai.followT = T.gang.followT; h.ai.st = 'follow'; h.ai.path = null; h.ai.site = null; h.speed = 0; /* 前の行動（修理・移動）をやめて、すぐそばで待つ */ g.feed(`${h.s}「${h.role === 'kuro' ? 'いいよ。……二人きりなら、ね' : 'わかった、ついていく'}」`, ''); g.sound.ui('pick'); }
  vaultUpdate(dt) {
    const g = this.g, V = this.vault, P = g.player;
    if (this.alarmT > 0) this.alarmT -= dt;
    if (this.vaultT > 0) {
      const hp = this.helper, ok = hp && !hp.dead && !hp.gone && Math.hypot(hp.x - V.x, hp.z - V.z) < T.gang.helpR && Math.hypot(P.x - V.x, P.z - V.z) < T.gang.helpR && !P.dead;
      if (!ok) { this.vaultT = 0; g.feed('金庫のそばを離れた。解錠は途中で止まった', 'warn'); return; }
      this.vaultT -= dt; for (const d of V.mesh.userData.dials) if (d.geometry.type === 'CylinderGeometry') d.rotation.z += dt * 6;
      if (this.vaultT <= 0) this.openVault();
    }
  }
  startVault() { const g = this.g; this.vaultT = T.gang.unlock; this.alarmT = T.gang.unlock + 6; this.alert(g.player, '警報が鳴った！ アジト中の取り立て屋が来る'); g.heard(this.vault.x, this.vault.z, '警報'); g.sound.ui('alarm'); }
  /* 金庫の中身：拳銃と弾、それにアジトの防犯カメラの記録（直近の殺害の犯人の服の色） */
  openVault() {
    const g = this.g, P = g.player, V = this.vault; V.open = true; for (const d of V.mesh.userData.dials) if (d.geometry.type === 'SphereGeometry') d.material.color.setRGB(.3, 5, 1); /* ランプだけ緑に（金庫の鋼材は共有の材質なので触らない） */
    P.hasGun = true; P.ammo = Math.max(P.ammo || 0, T.weapons.gun.mag + T.weapons.gun.reserve); P.mag = T.weapons.gun.mag; P.hp = P.maxHp;
    const k = [...g.kills].reverse().find(k => k.killer?.def && k.killer.role === 'kuro' && k.kcw); /* タレコミと同じく「獲物を狙う者」の服だけを残す（正当防衛のシロを映さない） */
    const clue = k ? `アジトの防犯カメラ：${k.zone}で${k.v.s}が倒れたころ、「${k.kcw}の服」の人物が映っていた` : 'アジトの防犯カメラには、まだ何も映っていない';
    if (k) g.tips.push({ cw: k.kcw, t: g.elapsed });
    const [c0, c1] = T.gang.vaultCash; V.cash = Math.round((c0 + g.R() * (c1 - c0)) / 100) * 100;
    const loot = P.role === 'kuro' ? g.bm.vaultLoot(P) : ''; /* 闇市の品（グレネードかレーダー）が入っていることがある。シロには使えないので出ない */
    g.fx.banner('金庫が開いた', `拳銃と弾、現金 ${yen(V.cash)}${loot ? '、' + loot : ''}`, 'win'); g.feed(clue, 'warn'); g.sound.ui('done');
    const hp = this.helper; if (hp && hp.ai) hp.ai.followT = 0;
    if (hp && !hp.dead && !hp.gone) { this.dealWith = hp; this.splitMenu(); } else { g.shop.earn(P, V.cash, '金庫の現金', true); V.cash = 0; }
  }
  /* 分け前：山分けか独り占めか。どちらも次の会議で、手伝った人が話す（独り占めは疑われ、山分けはかばってもらえる） */
  splitMenu() {
    const g = this.g, P = g.player, V = this.vault, hp = this.dealWith, half = Math.floor(V.cash / 2 / 100) * 100;
    g.shop.open({ x: V.x, z: V.z, name: '金庫' }, { title: `金庫の現金 ${yen(V.cash)}`, desc: `${hp.s}と一緒に開けた。分け前はどうする？ 札には印がついていて、店で使うと記録に残る。`, opts: [
      { l: `山分けする（${yen(V.cash - half)}ずつ）`, sub: `${hp.s}は次の会議で、あなたをかばう`, run: () => { if (hp.dead || hp.gone) { g.shop.earn(P, V.cash, '金庫の現金', true); V.cash = 0; g.feed(`${hp.s}はもういない。現金はすべて受け取った`, 'warn'); return; } /* 画面を開いている間に手伝った人がいなくなった */ g.shop.earn(P, V.cash - half, '金庫の分け前', true); g.shop.earn(hp, half, '金庫の分け前', true); this.deal = { kind: 'share', who: hp, t: g.elapsed }; V.cash = 0; g.feed(`${hp.s}「助かる。……このことは覚えておく」`, ''); } },
      { l: `独り占めする（${yen(V.cash)}）`, sub: `${hp.s}は次の会議で、あなたを疑う`, run: () => { g.shop.earn(P, V.cash, '金庫の現金（独り占め）', true); this.deal = { kind: 'greed', who: hp, t: g.elapsed }; V.cash = 0; g.feed(`${hp.s}「……そういう人なんだ」`, 'bad'); } },
    ] });
  }
  /* 会議：金庫の分け前を、手伝った人が話す（1回だけ） */
  meetingLines(alive, add) {
    const d = this.deal, P = this.g.player; if (!d || d.told || !alive.includes(d.who) || !alive.includes(P)) return [];
    d.told = true;
    if (d.kind === 'greed') { add(P, T.gang.greedSus); return [[d.who, `${P.s}とアジトの金庫を開けた。なのに金を独り占めした。信用できない`]]; }
    add(P, -T.gang.shareTrust); return [[d.who, `${P.s}とアジトの金庫を開けた。分け前はきちんと分けてくれた。${P.s}は信用していい`]];
  }
  /* プレイヤーのE操作（game.contextAction から呼ぶ） */
  action(P) {
    const g = this.g, V = this.vault, d = Math.hypot(V.x - P.x, V.z - P.z);
    if (d < 2.4) {
      if (V.open) { if (!(V.cash > 0)) return { label: '金庫：空っぽだ', key: '—', run: () => { } }; const hp = this.dealWith; return hp && !hp.dead && !hp.gone ? { label: `金庫の現金 ${yen(V.cash)}：分け前を決める`, key: 'E', run: () => this.splitMenu() } : { label: `金庫の現金 ${yen(V.cash)}を取る`, key: 'E', run: () => { this.g.shop.earn(P, V.cash, '金庫の現金', true); V.cash = 0; } }; }
      if (this.vaultT > 0) return { label: `解錠中… あと${Math.ceil(this.vaultT)}秒（仲間と金庫のそばを離れるな）`, key: '—', run: () => { } };
      const hp = this.helper; const ok = hp && !hp.dead && !hp.gone && Math.hypot(hp.x - V.x, hp.z - V.z) < T.gang.helpR;
      return ok ? { label: `${hp.s}と一緒にダイヤルを回す（${T.gang.unlock}秒・警報が鳴る）`, key: 'E', run: () => this.startVault() } : { label: '二重ロックの金庫：2人で同時に回さないと開かない（近くの人に「ついて来て」と頼む）', key: '—', run: () => { } };
    }
    if (P.dead || P.ghost || V.open) return null;
    const o = g.all.find(o => !o.isPlayer && !o.dead && !o.gone && !o.inCar && Math.hypot(o.x - P.x, o.z - P.z) < 2 && !o.hostile?.has(P) && o !== this.helper);
    if (o && Math.hypot(P.x - this.base.x, P.z - this.base.z) < T.gang.askR) return { label: `${o.s}に「金庫を開けるのを手伝って」と頼む`, key: 'E', run: () => this.follow(o) };
    return null;
  }
  /* AIの同行：頼まれた人はプレイヤーの後ろを歩く（game.decide の先頭から呼ぶ。true なら他の行動をしない） */
  decide(h) {
    if (h !== this.helper || !(h.ai.followT > 0)) return false;
    const g = this.g, P = g.player; h.ai.followT -= T.ai.decide;
    if (P.dead || P.ghost || this.vault.open) { this.helper = null; return false; }
    const G = T.gang, d = Math.hypot(P.x - h.x, P.z - h.z);
    if (d > G.followNear) g.goTo(h, P.x - Math.sin(P.h) * G.followBack, P.z - Math.cos(P.h) * G.followBack, 'follow', d > G.followRun); else { h.ai.st = 'follow'; h.ai.path = null; }
    return true;
  }
  marks(out) {
    const P = this.g.player; out.push({ x: this.base.x, z: this.base.z, c: '#ff3a5a', s: 'tri', label: 'アジト', lg: `${ORG}のアジト（ギャング）` });
    for (const h of this.members) if (!h.dead && Math.hypot(h.x - P.x, h.z - P.z) < 35) out.push({ x: h.x, z: h.z, c: h.foe ? '#ff2040' : '#8a2030', local: true });
  }
  tags(camera) {
    const g = this.g, V = this.vault; const t = g.tag('gangV', 'site');
    g.place(t, V.x, 1.9, V.z, camera, 40, V.open ? '<span class="bx">金庫</span>空' : this.vaultT > 0 ? `<span class="bx">金庫</span>解錠中 ${Math.ceil(this.vaultT)}` : '<span class="bx">金庫</span>二重ロック');
    const b = g.tag('gangB', 'site'); g.place(b, this.door.position.x, 4, this.door.position.z, camera, 90, `<span class="bx">${ORG}のアジト</span>`);
  }
}
