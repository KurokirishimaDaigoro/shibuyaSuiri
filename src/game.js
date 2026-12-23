import { makeWalls, makePillar } from './districtEffects.js';
import { advanceNPC } from './trafficSafety.js';
import { findExit } from './vehicleProximity.js';
// 渋谷クロ：役職（シロ8・クロ4）、目的（障害の修理／獲物→深夜バスで逃亡）、
// 名前付きキャラのAI、目撃と証拠、緊急会議、勝敗
import * as THREE from 'three';
import { T } from './tuning.js';
import { CHARS, alibiLine, clashLine, cssHex, pick, speak } from './chars.js';
import { Human, weaponMesh } from './human.js';
import { Nav } from './nav.js';
import { Gang } from './gang.js';
import { Arrest } from './arrest.js';
import { Shop, yen } from './shop.js';
import { ModKit } from './modkit.js';
import { Items } from './items.js';
import { BlackMarket } from './blackmarket.js';
import { cityStd } from './stdmat.js';

const $ = (s) => document.querySelector(s);
const wrapH = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const fmt = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/* 襲われた本人が話すとき */
const PASSIVE = { shot: '撃たれた', stab: '刺された', melee: '襲われた', kill: '襲われた', car: '車ではねられた', bomb: 'グレネードを投げつけられた' };
const VERB = { shot: '撃つ', kill: '殺す', melee: '襲う', stab: '刺す', car: '車ではねる', buzz: '防犯ブザーを壊す', bomb: 'グレネードを投げる', bm: '闇市の売人と取引する' };
// 検視で分かる死因（凶器と一致する。証言の矛盾を見抜く手がかり）
const WOUND = { grenade: '爆発による損傷', gang: '取り立て屋に殴られた跡', knife: '鋭い刃物の刺し傷', gun: '銃創', fist: '殴打の跡', car: '車にはねられた跡', police: '警備ロボの銃弾', closure: '封鎖区域のゲートの電撃', unknown: '原因不明' };
// クロが獲物を狙う理由：[短い言葉, 役の発表で出す文（{t} に相手の名前）]
const MOTIVES = [
  /* [短い名前, 役の発表の文, 連行されたときの告白]。クロは狩人（人間）、獲物は人に紛れたアンドロイド（「ロイドキラーロイド」の世界） */
  ['懸賞', '{t}の首には、回収センターの懸賞がかかっている', '懸賞金があれば、全部やり直せるはずだった'], ['暴走事件', '三年前の暴走事件の夜、{t}に家族を奪われた', 'あの夜のことを、一日も忘れたことはない'], ['借金', '取り立て屋への借金を、{t}の懸賞金で返すつもりだ', '借金を返すには、これしかなかった'],
  ['免許', '狩猟免許の更新に、あと一体の実績がいる', '免許の外で撃てば、ただの人殺しだと分かっていた'], ['ゴーグル', '識別ゴーグルが、{t}を見て緑に光った', 'ゴーグルは、確かに緑に光ったんだ'], ['誤射', '{t}のジャミングのせいで、相棒が人間を撃ってしまった', '相棒は免許を失って、街を出ていった'],
  ['依頼', '{t}を始末してくれと、匿名の依頼が届いた', '依頼主の顔は、最後まで知らなかった'], ['特ダネ', '{t}の正体を暴けば、一生に一度の特ダネになる', 'スクープのためなら、何でもできると思っていた'],
];
const ago = (s) => s < 50 ? '1分以内' : s < 100 ? '約1分半' : '約' + Math.round(s / 60) + '分';
// 車の色の呼び名（cars.js の col: RGB 0〜1）
const carWord = (c) => { if (!c) return '暗い色'; const [r, g, b] = c, mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx < .1) return '黒い'; if (mn > .7) return '白い'; if (mx - mn < .08) return mx > .4 ? '銀色の' : '灰色の'; if (r > .6 && g > .5 && b < .2) return '黄色い'; if (r > g && r > b) return g > .4 ? 'ベージュの' : '赤い'; if (g > r && g > b) return '緑の'; if (r > .6 && g > .5 && b < .2) return '黄色い'; return b > r ? '紺色の' : '暗い色の'; };
const CAR_NAME = { sedan: '車', taxi: 'タクシー', kei: '軽自動車', truck: 'トラック', bus: 'バス' };
// 夜の雨では服の色を見間違える：似た色どうし
const LOOKALIKE = { 青: ['紺', '水色'], 紺: ['青', '黒'], 水色: ['青', '白'], 黒: ['紺', '灰色'], 灰色: ['黒', '白'], 白: ['灰色', '水色'], 赤: ['ピンク', 'オレンジ'], ピンク: ['赤', '紫'], オレンジ: ['黄色', '茶色'], 黄色: ['オレンジ'], 紫: ['ピンク', '紺'], 茶色: ['オレンジ', '黒'] };

// 障害の場所（実在の通り）
const SITES = [
  { road: 'センター街', name: '大型ビジョン制御盤', fx: -70, fz: -40 },
  { road: '道玄坂', name: '通信アンテナ基地局', fx: -150, fz: 60 },
  { road: '公園通り', name: '変電キャビネット', fx: 30, fz: -250 },
  { road: '宮下通り', name: '監視ネットワーク中継器', fx: 150, fz: -250 },
];

// 地区（エリア封鎖の単位）。駅前（バス乗り場）だけは封鎖されない。各地点は一番近い中心の地区に属する
const DISTRICTS = [
  { n: '駅前', x: 25, z: 75, safe: true }, { n: 'センター街', x: -70, z: -30 }, { n: '道玄坂', x: -130, z: 45 },
  { n: '円山町・神泉', x: -270, z: 70 }, { n: '松濤・文化村', x: -235, z: -95 }, { n: '宇田川町', x: -115, z: -165 },
  { n: '公園通り', x: -10, z: -215 }, { n: '神南', x: 40, z: -350 }, { n: '宮下パーク', x: 145, z: -205 },
  { n: '宮益坂', x: 225, z: -40 }, { n: '渋谷ストリーム', x: 185, z: 165 }, { n: '桜丘', x: -20, z: 265 }, { n: '南平台', x: -215, z: 245 },
];
function cabinetMesh(antenna) {
  const g = new THREE.Group();
  const metal = cityStd({ color: 0x3a3f46, roughness: .45, metalness: .6 }, 1.2), dark = cityStd({ color: 0x15171a, roughness: .7, metalness: .3 }, 1.2);
  g.add(new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.7, .7).translate(0, .85, 0), metal));
  g.add(new THREE.Mesh(new THREE.BoxGeometry(1.4, .08, .8).translate(0, 1.74, 0), dark));
  for (const x of [-.32, .32]) { const door = new THREE.Mesh(new THREE.BoxGeometry(.6, 1.5, .03).translate(x, .85, .36), metal); g.add(door); const h = new THREE.Mesh(new THREE.BoxGeometry(.03, .18, .04).translate(x * .2, .95, .39), dark); g.add(h); }
  const screenM = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, .3, .2), toneMapped: false });
  const scr = new THREE.Mesh(new THREE.BoxGeometry(.5, .28, .02).translate(0, 1.35, .38), screenM); g.add(scr);
  const beaconM = new THREE.MeshBasicMaterial({ color: new THREE.Color(8, .5, .2), toneMapped: false });
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, .16, 10).translate(.45, 1.86, 0), beaconM); g.add(beacon);
  for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, 1.2, 6).rotateZ(Math.PI / 2).translate(-.9 - i * .1, .05, -.1 + i * .12), dark); g.add(c); }
  if (antenna) { const m = new THREE.Mesh(new THREE.CylinderGeometry(.04, .06, 3.2, 6).translate(-.4, 3.3, -.1), metal); g.add(m); for (let i = 0; i < 3; i++) { const d = new THREE.Mesh(new THREE.BoxGeometry(.5, .08, .08).translate(-.4, 2.6 + i * .6, -.1), dark); g.add(d); } }
  g.userData = { screenM, beaconM };
  g.traverse(o => { if (o.isMesh) o.layers.enableAll(); });
  return g;
}
// 部品箱：自販機くらいの大きさの工具ロッカー（シアンの看板）
function partsBoxMesh() {
  const g = new THREE.Group(); const body = cityStd({ color: 0x23303a, roughness: .45, metalness: .5 }, 1.2), trim = cityStd({ color: 0xe0b020, roughness: .5, metalness: .3 }, 1.4);
  g.add(new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.9, .8).translate(0, .95, 0), body));
  for (let i = 0; i < 3; i++) g.add(new THREE.Mesh(new THREE.BoxGeometry(.9, .04, .05).translate(0, .45 + i * .45, .41), trim));
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) g.add(new THREE.Mesh(new THREE.BoxGeometry(.32, .22, .3).translate(-.2 + j * .4, .58 + i * .45, .3), j ? trim : cityStd({ color: 0x8a96a3, roughness: .5, metalness: .5 }, 1.2)));
  const signM = new THREE.MeshBasicMaterial({ color: new THREE.Color(.3, 3.2, 4), toneMapped: false });
  g.add(new THREE.Mesh(new THREE.BoxGeometry(1.1, .26, .06).translate(0, 2.05, .3), signM));
  g.add(new THREE.Mesh(new THREE.BoxGeometry(.08, .08, .6).translate(.5, 2.05, 0), signM));
  g.userData = { signM };
  g.traverse(o => { if (o.isMesh) o.layers.enableAll(); });
  return g;
}
// 運んでいる部品（黄色い工具箱）
function partMesh() {
  const g = new THREE.Group(); const y = cityStd({ color: 0xf0c020, roughness: .45, metalness: .3 }, 1.6), k = cityStd({ color: 0x15161a, roughness: .6 }, 1.2);
  g.add(new THREE.Mesh(new THREE.BoxGeometry(.42, .24, .26).translate(0, 0, 0), y));
  g.add(new THREE.Mesh(new THREE.BoxGeometry(.44, .04, .28).translate(0, .03, 0), k));
  g.add(new THREE.Mesh(new THREE.BoxGeometry(.2, .05, .04).translate(0, .16, 0), k));
  const led = new THREE.Mesh(new THREE.BoxGeometry(.08, .04, .01).translate(.12, -.04, .135), new THREE.MeshBasicMaterial({ color: new THREE.Color(.3, 4, 1.5), toneMapped: false })); g.add(led);
  g.position.set(0, 1.0, .34); g.visible = false;
  g.traverse(o => { if (o.isMesh) o.layers.enableAll(); });
  return g;
}
// 修理を助ける道具：工具セット（オレンジの工具箱＋スパナ）、部品ケース（銀のアタッシュケース）
function aidMesh(kind) {
  const g = new THREE.Group(); const k = cityStd({ color: 0x15161a, roughness: .6 }, 1.2);
  if (kind === 'tool') {
    const o = cityStd({ color: 0xff7a1a, roughness: .45, metalness: .3 }, 1.8), m = cityStd({ color: 0xc8ccd4, roughness: .3, metalness: .9 }, 1.4);
    g.add(new THREE.Mesh(new THREE.BoxGeometry(.5, .22, .24), o));
    g.add(new THREE.Mesh(new THREE.BoxGeometry(.52, .05, .26).translate(0, .08, 0), o));
    g.add(new THREE.Mesh(new THREE.TorusGeometry(.08, .02, 6, 14, Math.PI).translate(0, .11, 0), k));
    const sp = new THREE.Group(); sp.add(new THREE.Mesh(new THREE.BoxGeometry(.36, .035, .05), m)); const hd = new THREE.Mesh(new THREE.TorusGeometry(.055, .02, 6, 12), m); hd.position.x = .2; sp.add(hd); sp.position.set(0, .17, 0); sp.rotation.y = .5; g.add(sp);
  } else {
    const s = cityStd({ color: 0xb8bec8, roughness: .25, metalness: .95 }, 1.6);
    g.add(new THREE.Mesh(new THREE.BoxGeometry(.56, .38, .14), s));
    g.add(new THREE.Mesh(new THREE.BoxGeometry(.58, .03, .15), k));
    g.add(new THREE.Mesh(new THREE.BoxGeometry(.16, .04, .04).translate(0, .22, 0), k));
    const led = new THREE.Mesh(new THREE.BoxGeometry(.1, .03, .01).translate(.18, .1, .075), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 3.2, .4), toneMapped: false })); g.add(led);
  }
  return g;
}
const AID_NAME = { tool: '工具セット', case: '部品ケース' };
function lockerMesh() {
  const g = new THREE.Group(); const body = cityStd({ color: 0x9aa3ad, roughness: .4, metalness: .5 }, 1.2), line = cityStd({ color: 0x2a2d33, roughness: .6 }, 1.2);
  g.add(new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.0, .6).translate(0, 1, 0), body));
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const d = new THREE.Mesh(new THREE.BoxGeometry(.54, .44, .03).translate(-.9 + i * .6, .3 + j * .48, .31), j === 2 && i === 1 ? new THREE.MeshBasicMaterial({ color: new THREE.Color(.3, 2.5, 3), toneMapped: false }) : line); g.add(d); }
  const sign = new THREE.Mesh(new THREE.BoxGeometry(2.4, .3, .1).translate(0, 2.15, .2), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.8, .3), toneMapped: false })); g.add(sign);
  g.traverse(o => { if (o.isMesh) o.layers.enableAll(); });
  return g;
}
function busMesh() {
  const g = new THREE.Group(); const L = 11, Wd = 2.5;
  const paint = cityStd({ color: 0x1a2a52, roughness: .35, metalness: .5 }, 1.2), dark = cityStd({ color: 0x0b0c10, roughness: .5 }, 1.2), tire = cityStd({ color: 0x111111, roughness: .9 }, 1.2);
  const winM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.4, 1.0), toneMapped: false });
  g.add(new THREE.Mesh(new THREE.BoxGeometry(Wd, 2.5, L).translate(0, 1.65, 0), paint));
  for (const sx of [1, -1]) { const w = new THREE.Mesh(new THREE.BoxGeometry(.02, .8, L - 2.2).translate(sx * (Wd / 2 + .01), 2.15, -.3), winM); g.add(w); const st = new THREE.Mesh(new THREE.BoxGeometry(.03, .08, L - .4).translate(sx * (Wd / 2 + .01), 1.1, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(.3, 1.8, 3), toneMapped: false })); g.add(st); }
  g.add(new THREE.Mesh(new THREE.BoxGeometry(Wd - .1, 1.2, .02).translate(0, 2.1, L / 2 + .01), winM));
  const dest = new THREE.Mesh(new THREE.BoxGeometry(1.6, .28, .03).translate(0, 2.75, L / 2 + .02), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.4, .2), toneMapped: false })); g.add(dest);
  for (const sx of [1, -1]) { const hl = new THREE.Mesh(new THREE.BoxGeometry(.4, .16, .05).translate(sx * .85, .75, L / 2 + .02), new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 7.5, 6.5), toneMapped: false })); g.add(hl); const tl = new THREE.Mesh(new THREE.BoxGeometry(.3, .25, .05).translate(sx * .95, .9, -L / 2 - .02), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, .2, .1), toneMapped: false })); g.add(tl); }
  for (const z of [3.4, -3.4]) for (const sx of [1, -1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.5, .5, .32, 14).rotateZ(Math.PI / 2).translate(sx * (Wd / 2 - .1), .5, z), tire); g.add(w); }
  const door = new THREE.Mesh(new THREE.BoxGeometry(.04, 2.0, 1.1).translate(-(Wd / 2 + .02), 1.4, 3.6), dark); g.add(door); g.userData.door = door;
  g.add(new THREE.Mesh(new THREE.BoxGeometry(Wd, .4, L).translate(0, .45, 0), dark));
  g.traverse(o => { if (o.isMesh) o.layers.enableAll(); });
  return g;
}
function buttonMesh() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(.22, .26, 1.1, 12).translate(0, .55, 0), cityStd({ color: 0xd8d8d8, roughness: .4 }, 1.2)));
  const b = new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, .08, 16).translate(0, 1.14, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, .3, .2), toneMapped: false })); g.add(b); g.userData.btn = b;
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(.12, 10, 8).translate(0, 2.9, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(8, .4, .2), toneMapped: false })); g.add(lamp); g.userData.lamp = lamp;
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, 1.8, 6).translate(0, 1.9, 0), cityStd({ color: 0x555555 }, 1.2)));
  g.traverse(o => { if (o.isMesh) o.layers.enableAll(); });
  return g;
}

function hideTag(t) {
  if (t.el.style.opacity !== '0') t.el.style.opacity = '0';
}

export class Game {
  constructor(c) {
    Object.assign(this, c); // scene, world, crowd, traffic, combat, stealth, police, sound, hud, fx, player
    this.stealth.darkAt = (x, z) => !!(this.active && this.dark && this.districtAt(x, z) === this.dark.i);
    this.nav = new Nav(this.world); this.dnav = new Nav(this.world, true); this.active = false;
    // 封鎖の境界に立つ光の壁（赤＝封鎖済み、オレンジ＝予告中）。30m格子の境目に厚みのある箱を並べる
    this.walls = makeWalls();
    this.scene.add(...this.walls);
    this.nav.penalty = this.dnav.penalty = (x, z) => { if (!this.closed?.size && !this.pending) return 1; const i = this.districtAt(x, z); return this.closed.has(i) ? 1e4 : this.pending?.i === i ? (this.pending.t < 35 ? 1e4 : 8) : 1; }; // 封鎖区域・予告中の地区はできるだけ通らない
    // 地区ごとの格子（ミニマップの塗り用、30m刻み）
    this.dcells = DISTRICTS.map(() => []); for (let x = -540; x <= 540; x += 30) for (let z = -540; z <= 540; z += 30) if (Math.hypot(x, z) < 560) this.dcells[this.districtAt(x, z)].push([x, z]); this.time = 0; this.R = Math.random;
    this.labelBox = $('#tags'); this.tags = new Map(); this.v = new THREE.Vector3();
    this.combat.on(e => this.onCombat(e));
    this.buildProps();
    this.gang = new Gang(this);
    this.arrest = new Arrest(this);
    this.shop = new Shop(this); this.modkit = new ModKit(this); this.items = new Items(this); this.bm = new BlackMarket(this);
    this.player.kind = 'human'; this.player.isPlayer = true; this.player.r = .38; this.player.top = 1.8;
    this.player.onEvade = () => { this.feed('手配が解除された', 'ok'); };
    this.npcs = [];
  }
  districtAt(x, z) { let b = 0, bd = 1e18; for (let i = 0; i < DISTRICTS.length; i++) { const d = (DISTRICTS[i].x - x) ** 2 + (DISTRICTS[i].z - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; }
  isClosed(x, z) { return this.closed?.has(this.districtAt(x, z)); }
  // もうすぐ封鎖される／封鎖済み（AIは近づかない）
  avoid(x, z) { const i = this.districtAt(x, z); return this.closed?.has(i) || (this.pending && this.pending.i === i); }
  openPoint(cx, cz, r) { for (let t = 0; t < 25; t++) { const p = this.nav.randomPoint(this.R, cx, cz, r); if (!this.avoid(p[0], p[1])) return p; } const S = DISTRICTS[0]; return this.nav.randomPoint(this.R, S.x, S.z, 40); }
  // 封鎖の壁を作り直す：封鎖（予告）地区の格子のうち、外側と接する辺に壁を置く
  updateWalls() {
    const ob = new THREE.Object3D(); const key = (x, z) => this.districtAt(x, z);
    const sets = [[...this.closed], this.pending ? [this.pending.i] : []];
    sets.forEach((list, k) => { const im = this.walls[k]; let n = 0; const inside = new Set(k === 0 ? list : [...list, ...this.closed]);
      for (const i of list) for (const [x, z] of this.dcells[i]) for (const [dx, dz, rot] of [[30, 0, Math.PI / 2], [-30, 0, Math.PI / 2], [0, 30, 0], [0, -30, 0]]) {
        if (inside.has(key(x + dx, z + dz)) || n >= 500) continue; ob.position.set(x + dx / 2, 0, z + dz / 2); ob.rotation.set(0, rot, 0); ob.updateMatrix(); im.setMatrixAt(n++, ob.matrix); }
      im.count = n; im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); });
  }
  // 退避先：封鎖・予告中でない、いちばん近い地点（駅前寄りを少し優先）
  evacPoint(h) {
    const S = DISTRICTS[0]; let best = null, bd = 1e18;
    for (let t = 0; t < 40; t++) { const p = this.nav.randomPoint(this.R, h.x, h.z, 60 + t * 6); if (this.avoid(p[0], p[1])) continue; const d = Math.hypot(p[0] - h.x, p[1] - h.z) + Math.hypot(p[0] - S.x, p[1] - S.z) * .15; if (d < bd) { bd = d; best = p; } }
    return best || this.openPoint((h.x + S.x * 2) / 3, (h.z + S.z * 2) / 3, 50);
  }
  rePathThrough(i) {
    for (const h of this.all) { const A = h.ai; if (h.isPlayer || h.dead || h.gone || !A?.path) continue; if (this.districtAt(h.x, h.z) === i) continue; // 中にいる人は退避の処理に任せる
      if (A.path.slice(A.pi).some(q => this.districtAt(q[0], q[1]) === i) || (A.dest && this.districtAt(A.dest[0], A.dest[1]) === i)) { A.path = null; if (A.st === 'fetch' || A.st === 'go-site' || A.st === 'aid' || A.st === 'evac') A.st = 'idle'; } }
  }
  // ---- エリア封鎖（元の山手線推理と同じ：障害が残っていない地区から、予告ののち封鎖。中にいると事故死） ----
  closeUpdate(dt) {
    const M = T.match;
    if (!this.pending && this.elapsed >= this.nextClose - M.closeWarn) {
      const busD = this.districtAt(this.bus.x, this.bus.z);
      const cand = DISTRICTS.map((d, i) => i).filter(i => !DISTRICTS[i].safe && i !== busD && !this.closed.has(i) && !this.sites.some(s => s.broken && this.districtAt(s.x, s.z) === i));
      if (cand.length) {
        const S = DISTRICTS[0]; cand.sort((a, b) => Math.hypot(DISTRICTS[b].x - S.x, DISTRICTS[b].z - S.z) - Math.hypot(DISTRICTS[a].x - S.x, DISTRICTS[a].z - S.z));
        const i = cand[Math.floor(this.R() * Math.min(2, cand.length))]; this.pending = { i, t: M.closeWarn }; this.updateWalls();
        this.feed(`⚠ ${M.closeWarn}秒後に${DISTRICTS[i].n}を封鎖する。中にいる人は退避せよ`, 'warn'); this.sound.ui('alarm');
        this.rePathThrough(i); // 予告中の地区を通る経路は引き直す
        if (this.districtAt(this.player.x, this.player.z) === i) this.fx.banner('封鎖予告', `${DISTRICTS[i].n}は${M.closeWarn}秒後に封鎖される。今すぐ離れろ`, 'lose');
      } else this.nextClose += M.closeEvery;
    }
    if (this.pending) {
      const P = this.pending; const was = Math.ceil(P.t); P.t -= dt;
      if (was > 35 && P.t <= 35) this.rePathThrough(P.i); // 残り35秒からは通行止め扱い：通り抜ける経路を引き直す
      if (this.districtAt(this.player.x, this.player.z) === P.i && Math.ceil(P.t) !== was && (Math.ceil(P.t) === 30 || Math.ceil(P.t) === 20)) { this.fx.banner('封鎖まで' + Math.ceil(P.t) + '秒', `${DISTRICTS[P.i].n}から離れろ`, 'lose'); this.sound.ui('alarm'); }
      if (this.districtAt(this.player.x, this.player.z) === P.i && Math.ceil(P.t) !== was && Math.ceil(P.t) <= 10 && Math.ceil(P.t) > 0) { const n = Math.ceil(P.t); /* フィードに流すのは10秒と5秒だけ（毎秒流すと他の知らせが消える）。音は毎秒鳴らす。残り秒は目的パネルに出ている */ if (n === 10 || n === 5) this.feed(`ここ（${DISTRICTS[P.i].n}）はあと${n}秒で封鎖！`, 'bad'); this.sound.ui('empty'); }
      if (P.t <= 0) {
        this.closed.add(P.i); this.pending = null; this.nextClose += M.closeEvery; const nm = DISTRICTS[P.i].n; this.updateWalls();
        const caught = this.all.filter(h => !h.dead && !h.gone && this.districtAt(h.x, h.z) === P.i);
        for (const h of caught) { if (h.inCar && !h.isPlayer) this.aiExitCar(h); if (h.isPlayer) this.deathMsg = `封鎖された${nm}に取り残された`; h.hp = 0; h.die(h.h); this.died(h, null, 'closure'); }
        this.feed(`🚧 ${nm}が封鎖された` + (caught.length ? `。${caught.map(h => h.isPlayer ? 'あなた' : h.s).join('、')}が巻き込まれた` : ''), 'bad');
        for (const p of this.pickups) if (!p.taken && this.isClosed(p.x, p.z)) this.placePickup(p);
      }
    }
    for (const w of this.walls) w.material.uniforms.t.value = this.elapsed;
    // 封鎖区域の中にいるとダメージ（ドローンの警告射撃）
    for (const h of this.all) { if (h.dead || h.gone) continue; if (!this.isClosed(h.x, h.z)) { h.inClosedT = 0; continue; } h.inClosedT = (h.inClosedT || 0) + dt; if (h.inClosedT < 3) continue; /* 境界をかすめただけなら3秒は無傷 */ h.hp -= T.match.closedDps * dt; if (h.isPlayer) { this.closedWarnT = (this.closedWarnT || 0) - dt; if (this.closedWarnT <= 0) { this.closedWarnT = 2; this.feed('封鎖区域にいる！ 早く出ろ', 'bad'); } } if (h.hp <= 0) { if (h.isPlayer) this.deathMsg = '封鎖区域から出られなかった'; h.die(h.h); this.died(h, null, 'closure'); } }
  }
  // ---- 地図上の小道具 ----
  roadPoint(name, fx, fz) {
    const W = this.world; let es = W.edges.filter(E => E.name === name && !E.elev); let cx = fx, cz = fz;
    if (!es.length) es = W.edges.filter(E => E.drive && !E.elev && Math.hypot(E.pts[0] - fx, E.pts[1] - fz) < 120);
    // 通りの中心に一番近い点から、歩道へずらす
    let best = null, bd = 1e9; for (const E of es) for (let i = 0; i + 3 < E.pts.length; i += 2) { const x = E.pts[i], z = E.pts[i + 1]; const d = Math.hypot(x - cx, z - cz); if (d < bd) { bd = d; best = [E, i]; } }
    if (!best) return { x: fx, z: fz, h: 0 };
    const [E, i] = best; const p = E.pts; let dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    for (const side of [1, -1]) for (const off of [E.w / 2 + 2.2, E.w / 2 + 1.4, E.w * .3 + 1]) { const x = p[i] + dz * off * side, z = p[i + 1] - dx * off * side; if (!W.buildingAt(x, z) && !W.buildingAt(x + dz * side * .8, z - dx * side * .8)) return { x, z, h: Math.atan2(-dz * side, dx * side) }; }
    return { x: p[i], z: p[i + 1], h: Math.atan2(dx, dz) };
  }
  buildProps() {
    const W = this.world;
    this.sites = SITES.map((s, i) => { const p = this.roadPoint(s.road, s.fx, s.fz); const m = cabinetMesh(i === 1); m.position.set(p.x, 0, p.z); m.rotation.y = p.h; this.scene.add(m); return { ...s, x: p.x, z: p.z, h: p.h, mesh: m, broken: true, prog: 0, parts: 0, need: T.repair.parts, sparkT: 0, worker: null, workT: -9 }; });
    // 部品箱：障害から離れた歩道に6か所（シロはここで部品を受け取り、障害まで運ぶ）
    this.boxes = [[40, -60], [-120, -95], [70, -165], [-70, -160], [105, 30], [-60, 95]].slice(0, T.repair.boxes).map(([x, z]) => { const q = this.nearWalk(x, z); const m = partsBoxMesh(); m.position.set(q[0], 0, q[1]); m.rotation.y = Math.atan2(-q[0], -q[1]); this.scene.add(m); return { x: q[0], z: q[1], mesh: m }; });
    // 深夜バス：渋谷駅前の車道
    let best = null, bd = 1e9; for (const E of W.edges) { if (!E.drive || E.elev || E.w < 7) continue; for (let i = 0; i + 3 < E.pts.length; i += 2) { const d = Math.hypot(E.pts[i] - 62, E.pts[i + 1] - 92); if (d < bd) { bd = d; best = [E, i]; } } }
    { const [E, i] = best; const p = E.pts; let dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const off = E.w / 2 - 1.6;
      this.bus = { x: p[i] - dz * off, z: p[i + 1] + dx * off, dx, dz, mesh: busMesh(), state: 'away', seat: false, door: 0 };
      this.bus.mesh.visible = false; this.scene.add(this.bus.mesh); }
    // コインロッカー（着替え）
    this.lockers = [this.roadPoint('', 40, 120), this.roadPoint('センター街', -40, -20), this.roadPoint('公園通り', 20, -150)].map((p, i) => { if (i === 0) { const q = this.nearWalk(48, 128); p = { x: q[0], z: q[1], h: 0 }; } const m = lockerMesh(); m.position.set(p.x, 0, p.z); m.rotation.y = p.h; this.scene.add(m); return { x: p.x, z: p.z, mesh: m }; });
    // 交番前の緊急通報ボタン（ハチ公前）
    { const q = this.nearWalk(30, 50); this.koban = { x: q[0], z: q[1], mesh: buttonMesh(), used: false }; this.koban.mesh.position.set(q[0], 0, q[1]); this.scene.add(this.koban.mesh); }
    // 落ちている武器
    this.pickups = [];
    const ring = (col) => new THREE.Mesh(new THREE.TorusGeometry(.45, .03, 6, 24).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: col, toneMapped: false }));
    for (let i = 0; i < T.pickups.guns + T.pickups.knives; i++) {
      const kind = i < T.pickups.guns ? 'gun' : 'knife'; const g = new THREE.Group(); const w = weaponMesh(kind); w.scale.setScalar(2.2); w.rotation.set(Math.PI / 2, 0, 0); w.position.y = .45; g.add(w);
      const r = ring(kind === 'gun' ? new THREE.Color(.4, 3, 4) : new THREE.Color(4, .6, 2.2)); r.position.y = .04; g.add(r);
      // 遠くから見える光の柱（下ほど濃い円筒）
      g.add(makePillar(kind));
      g.traverse(o => { if (o.isMesh) o.layers.enableAll(); }); this.scene.add(g); this.pickups.push({ kind, mesh: g, x: 0, z: 0, taken: false, w });
    }
    // 修理を助ける道具（各1個ずつの限定品。持ち主が倒れるとその場に落ちる）
    for (let i = 0; i < T.repair.tools + T.repair.cases; i++) {
      const kind = i < T.repair.tools ? 'tool' : 'case'; const g = new THREE.Group(); const w = aidMesh(kind); w.scale.setScalar(1.5); w.position.y = .5; g.add(w);
      const r = ring(kind === 'tool' ? new THREE.Color(4, 1.6, .3) : new THREE.Color(2, 3.6, .5)); r.position.y = .04; g.add(r);
      g.add(makePillar(kind));
      g.traverse(o => { if (o.isMesh) o.layers.enableAll(); }); this.scene.add(g); this.pickups.push({ kind, mesh: g, x: 0, z: 0, taken: false, w, unique: true, holder: null });
    }
  }
  nearWalk(x, z) { const W = this.world; for (let r = 0; r < 30; r += 1.5) for (let a = 0; a < 6.28; a += .5) { const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (!W.buildingAt(px, pz) && W.road(px, pz) < .3 && W.paved(px, pz) > .2) return [px, pz]; } return [x, z]; }
  zone(x, z) { const a = this.hud.areaAt(x, z); return a || DISTRICTS[this.districtAt(x, z)].n; } /* 通りの名前が無い場所は地区の名前（「渋谷」だけだと推理の手がかりにならない） */

  // ---- 試合の開始 ----
  start(sel) {
    this.cleanup(); const R = this.R; Object.assign(T.match, T.lengths[sel.len] || T.lengths.short);
    let pc = sel.char ?? Math.floor(R() * 12); const side = sel.side === 'random' ? (R() < T.match.kuro / T.match.total ? 'kuro' : 'shiro') : sel.side;
    const others = shuffle([...Array(12).keys()].filter(i => i !== pc), R);
    const kuroIdx = new Set(side === 'kuro' ? [pc, ...others.slice(0, T.match.kuro - 1)] : others.slice(0, T.match.kuro));
    const P = this.player; this.all = [];
    const setup = (h, i) => { const d = CHARS[i]; Object.assign(h, { innoSaid: null, def: d, cid: i, name: d.name, s: d.s, skill: d.skill, role: kuroIdx.has(i) ? 'kuro' : 'shiro', hp: d.skill === 'strong' ? 130 : 100, maxHp: d.skill === 'strong' ? 130 : 100, dead: false, deadMark: false, grudgeLost: null, deadAt: null, killWeapon: null, lastHit: null, firing: 0, reloadT: 0, part: 0, hasTool: false, hasCase: false, exp: 0, lv: 1, blending: false, gone: null, kind: 'human', r: .38, top: 1.8, mem: [], hostile: new Set(), ammo: 0, mag: 0, hasKnife: false, hasGun: false, weapon: 'fist', grudge: null, grudgeDone: false, killer: null, color: d.jacket, cw: d.cw, lastHurt: -99, guardUsed: false, changeCd: 0 }); h.setJacket(d.jacket); h.setAccent(d.accent); if (h.isPlayer) h.style({ hairStyle: d.hairStyle ?? 0, hair: d.hair ?? 0x0e0b0a, skin: d.skin ?? 0xc89a7c, cap: d.cap }); this.all.push(h); };
    setup(P, pc); P.dead = false; P.deadT = 0; P.root.visible = true; P.body.rotation.set(0, 0, 0); P.speedMul = P.skill === 'runner' ? 1.2 : 1;
    // NPC（初回だけモデルを作る）
    const npcIdx = [...Array(12).keys()].filter(i => i !== pc);
    // キャラごとに見た目（髪型・帽子・肌・差し色）の違うモデルを1回だけ作る
    if (!this.npcs.length) for (let k = 0; k < 12; k++) { const d = CHARS[k]; const h = new Human(this.scene, { jacket: d.jacket, accent: d.accent, hairStyle: d.hairStyle, hair: d.hair, skin: d.skin, cap: d.cap, pants: d.pants }); h.ai = {}; h.root.visible = false; this.npcs.push(h); }
    this.npcs[pc].root.visible = false; this.npcs[pc].gone = 'unused'; this.combat.remove(this.npcs[pc]);
    npcIdx.forEach((ci) => {
      const h = this.npcs[ci];
      setup(h, ci); h.root.visible = true; h.dead = false; h.deadT = 0; h.body.rotation.set(0, 0, 0); h.ai = { st: 'idle', path: null, pi: 0, t: R() * T.ai.decide, wait: 0, cd: 0, patience: 0, site: null };
    });
    for (const h of this.all) { this.combat.remove(h); this.combat.add(h); }
    // 役職ごとの装備と獲物
    const shiros = this.all.filter(h => h.role === 'shiro'), kuros = this.all.filter(h => h.role === 'kuro');
    const tg = shuffle([...shiros], R); kuros.forEach((k, i) => { k.grudge = tg[i % tg.length]; k.hasKnife = true; k.weapon = 'knife'; if (!k.isPlayer && R() < .5) { k.hasGun = true; k.mag = 12; k.ammo = 12; } });
    // NPCのクロのうち1人はプレイヤーを狙う（プレイヤーがシロのとき）
    if (P.role === 'shiro') { const k = kuros.find(k => !k.isPlayer); if (k && R() < .55) k.grudge = P; }
    // 配置：プレイヤーはハチ公前、ほかは中心から400m以内に散らばる
    // 開始位置はランダム（全員が互いに30m以上離れる）
    this.stats = { carTake: 0 };
    for (const c of this.traffic.cars) if (c.npc) { c.npc = null; c.parked = true; }
    this.vouched = []; /* 会議で「〇〇と一緒にいた」と言った記録 */ this.closed = new Set(); this.pending = null; this.lastSupplyZone = null; this.nextClose = T.match.closeFirst; this.deathMsg = null; this.updateWalls();
    const placed = [];
    for (const h of shuffle([...this.all], R)) { let best = null, bd = -1; for (let t = 0; t < 24; t++) { const p = this.nav.randomPoint(R, 0, 0, h.isPlayer ? 260 : 340); const d = placed.reduce((m, q) => Math.min(m, Math.hypot(q[0] - p[0], q[1] - p[1])), 1e9); if (d > bd) { bd = d; best = p; } if (d > 30) break; } h.x = best[0]; h.z = best[1]; h.h = R() * 6.28; placed.push(best); if (!h.isPlayer) h.inCar = null; }
    P.y = 0; P.vy = 0; this.clearGhost(); this.gang.reset(); this.modkit.reset(); this.items.reset(); this.bm.reset(); this.shop.reset();
    for (const s of this.sites) { s.broken = true; s.prog = 0; s.parts = 0; s.need = T.repair.parts; s.worker = null; s.sab = 0; s.sabT = undefined; }
    for (const h of this.all) { if (!h.partMesh) { h.partMesh = partMesh(); h.root.add(h.partMesh); } h.part = 0; }
    for (const p of this.pickups) { p.drop = false; p.holder = null; p.freeAt = null; this.placePickup(p); }
    this.koban.used = false; this.bodies = []; this.log = []; this.feedList = []; this.time = T.match.time; this.elapsed = 0; this.sudden = false; this.suddenT = 0; this.meetCd = 25; this.meeting = null; this.meetLog = []; this.ended = false;
    this.bus.state = 'away'; this.bus.mesh.visible = false; this.escaped = []; this.kills = []; this.evT = T.events.first; this.tips = []; this.lastScore = null; this.dark = null; this.check = null; this.evN = 0; this.evBag = null; this.lastEv = null; this.lastHeard = null;
    this.police.reset(); this.arrest.reset(); this.combat.clearEffects(); this.repairT = 0; this.changeT = 0; this.active = true; this.watch = { mobs: 0, named: 0 }; this.wT = 0;
    $('#ghud').hidden = false; $('#feed').innerHTML = '';
    /* 獲物を狙う理由（世界観の味付け。役の発表と結果画面に出る。仲間どうしで重ならない） */
    const mot = shuffle([...MOTIVES], this.R); this.all.filter(h => h.role === 'kuro').forEach((k, i) => { k.motive = mot[i % mot.length]; });
    this.reveal();
  }
  // テスト用：プレイヤーを試合から外して観戦にする（AI同士のバランス確認）
  /* 死んだ・連行されたあと：幽霊になって試合の結末まで見て回る（Among Us と同じ）。遺体は死んだ場所に残す */
  toGhost(reason) {
    const P = this.player; if (P.ghost || this.ended) return;
    P.ghost = { reason, t: 0, corpse: null, free: !P.dead, breaks: T.ghost.breaks }; P.part = 0; document.body.classList.add('ghost'); this.combat.remove(P); this.police.clear(P);
    if (!this.ghostMesh) { const m = new THREE.Mesh(new THREE.SphereGeometry(.14, 14, 10), new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: .6, blending: THREE.AdditiveBlending, depthWrite: false })); m.add(new THREE.Mesh(new THREE.SphereGeometry(.3, 14, 10), new THREE.MeshBasicMaterial({ color: 0x6fb8ff, transparent: true, opacity: .14, blending: THREE.AdditiveBlending, depthWrite: false }))); this.scene.add(m); this.ghostMesh = m; }
    this.ghostMesh.visible = false;
    if (!this.gEndBound) { this.gEndBound = true; document.addEventListener('click', (e) => { if (e.target.closest?.('.gEnd') && this.player.ghost && !this.ended) this.endGame(null, this.player.ghost.reason + '（観戦を終えた）'); }); }
    this.fx.banner(reason, '幽霊になって街を見て回れる。試合の結末を見届けよう', 'lose');
    this.feed(P.role === 'shiro' ? `👻 あなたは幽霊になった。誰にも見えず、建物もすり抜けられる。部品箱と障害には触れられる（取り付けは${T.ghost.repairMul}倍の速さ）` : `👻 あなたは幽霊になった。誰にも見えず、建物もすり抜けられる。修理済みの障害を${T.ghost.breaks}か所だけ、誰にも見られずに壊せる`, 'warn'); this.feed('👻 幽霊には、誰がクロか見える（赤い「クロ」の札）', 'warn');
  }
  ghostUpdate(dt) {
    const P = this.player, G = P.ghost; if (!G) return; G.t += dt;
    if (!G.corpse && P.dead && P.deadT >= .6) { /* 倒れ終わった姿を写して遺体として残し、本人は幽霊になる */ const c = P.root.clone(true); c.visible = true; this.scene.add(c); G.corpse = c; const b = this.bodies.find(b => b.v === P); if (b) { b.corpse = c; if (b.cleared) c.visible = false; } G.free = true; }
    if (G.free) { P.root.visible = false; this.ghostMesh.visible = true; this.ghostMesh.position.set(P.x, T.ghost.height - .25 + Math.sin(G.t * 2.2) * .1, P.z); }
  }
  ghostMove(dt, inp, camYaw) {
    const P = this.player, G = P.ghost; if (!G?.free || this.meeting || this.ended) return;
    let mx = (inp.r ? 1 : 0) - (inp.l ? 1 : 0), mz = (inp.f ? 1 : 0) - (inp.b ? 1 : 0); if (inp.ax || inp.ay) { mx = inp.ax; mz = inp.ay; }
    if (!mx && !mz) return;
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = -fz, rz = fx; let dx = fx * mz + rx * mx, dz = fz * mz + rz * mx; const l = Math.hypot(dx, dz) || 1;
    const sp = (inp.run || Math.hypot(mx, mz) > .92 ? T.ghost.run : T.ghost.walk) * dt; const R = this.world.R - 25;
    P.x = Math.max(-R, Math.min(R, P.x + dx / l * sp)); P.z = Math.max(-R, Math.min(R, P.z + dz / l * sp)); P.h = Math.atan2(dx, dz);
  }
  clearGhost() { const P = this.player; if (P.ghost?.corpse) this.scene.remove(P.ghost.corpse); if (P.ghost) P.root.visible = true; P.ghost = null; document.body.classList.remove('ghost'); if (this.ghostMesh) this.ghostMesh.visible = false; }
  spectate() {
    const P = this.player; P.gone = 'spectate'; P.role = 'spectate'; this.combat.remove(P); this.police.clear(P);
    const free = this.all.filter(h => h.role === 'shiro' && !this.all.some(k => k.grudge === h));
    for (const k of this.all) if (k.grudge === P) k.grudge = free.shift() || this.all.find(h => h.role === 'shiro');
  }
  cleanup() { for (const [, t] of this.tags) t.el.remove(); this.tags.clear(); }
  reveal() {
    const P = this.player, el = $('#reveal'); const k = P.role === 'kuro';
    const mates = this.all.filter(h => h.role === 'kuro' && !h.isPlayer).map(h => `<span style="color:${cssHex(h.def.accent)}">${esc(h.s)}</span>`).join('・');
    el.className = k ? 'kuro' : 'shiro';
    el.innerHTML = `<div class="rv-sub">あなたは</div><div class="rv-role">${k ? 'クロ' : 'シロ'}</div><div class="rv-name">${esc(P.name)}${P.def.r ? `<span class="rv-r">　${esc(P.def.r)}</span>` : ''}<small>${esc(P.def.sn)}：${esc(P.def.d)}</small></div>`
      + (k ? `<div class="rv-obj">${P.motive ? `<span class="rv-why">${esc(P.motive[1].replace('{t}', P.grudge.s))}。</span><br>` : ''}獲物 <b>${esc(P.grudge.name)}</b> を仕留め、渋谷駅前の<b>深夜バス</b>で逃げろ<br>仲間のクロ：${mates}</div>` : `<div class="rv-obj">街のどこかにクロが <b>${T.match.kuro}人</b> 紛れている<br>障害<b>4か所</b>を修理するか、クロを全員排除しろ</div>`);
    el.hidden = false; void el.offsetWidth; el.classList.add('go'); this.sound.ui('reveal'); this.pauseUntil = performance.now() + 3200;
    setTimeout(() => { el.classList.remove('go'); el.classList.add('out'); setTimeout(() => { el.hidden = true; el.classList.remove('out'); }, 700); }, 3000);
  }

  // ---- 戦闘の出来事 → 目撃・手配・証拠 ----
  onCombat(e) {
    if (!this.active) return;
    if (e.type === 'kill' && e.mob?.rich) this.bm.dropCash(e.mob); /* リッチな通行人は札束を落とす */
    this.items.onCombat(e); /* 防犯ブザー：襲われたら鳴る（ギャングに襲われても鳴る） */
    if (e.weapon === 'grenade' && this.bm.from) e = { ...e, x: this.bm.from.x, z: this.bm.from.z }; /* グレネードの死傷：目撃と手配は投げた場所で数える */
    if (this.gang.onCombat(e)) return; /* ギャングが絡む事件は推理の証拠にしない */
    const a = e.actor || e.killer; if (!a) { if (e.type === 'kill' && e.victim?.def) this.died(e.victim, null, e.weapon || 'unknown'); return; } // 加害者不明でも死亡は記録する
    const named = this.all.filter(h => !h.dead && !h.gone);
    /* 検問中の地区での暴力は、目撃者がいなくても警察に知られる */
    if (this.check && !a.police && a.def && this.districtAt(e.x, e.z) === this.check.i && (e.type === 'shot' || e.type === 'kill' || (e.type === 'melee' && e.hit) || (e.type === 'hurt' && e.weapon === 'car')) && !(e.victim && e.victim.police)) {
      this.police.add(a, T.events.checkHeat, e.x, e.z); if (a.isPlayer) this.feed('🚓 検問の警察に見られた！', 'bad'); }
    if (e.type === 'shot') {
      if (a.police) return;
      this.crowd.scare(e.x, e.z, 45, 7); const w = this.stealth.witnesses(e.x, e.z, a, named);
      this.police.add(a, (w.mobs.length || w.named.length) ? T.heat.shotSeen : T.heat.shotHeard, e.x, e.z, true);
      this.witness(w, a, 'shot', e.x, e.z, e.victim?.def || e.victim?.gang ? e.victim : undefined); /* 誰を撃ったかも覚える（会議で「〇〇を撃つのを見た」） */ if (e.victim?.isPlayer || e.victim?.def) e.victim.hostile?.add(a);
      this.heard(e.x, e.z, '銃声');
    } else if (e.type === 'hurt' && e.weapon === 'car') {
      const w = this.stealth.witnesses(e.x, e.z, a, named); if (w.mobs.length || w.named.length) this.police.add(a, T.heat.melee, e.x, e.z);
      this.witness(w, a, 'melee', e.x, e.z, e.victim, e.car); if (e.victim?.hostile) e.victim.hostile.add(a); this.crowd.scare(e.x, e.z, 15, 5);
    } else if (e.type === 'melee' && e.hit) {
      if (a.police) return; const w = this.stealth.witnesses(e.x, e.z, a, named);
      if (w.mobs.length || w.named.length) this.police.add(a, T.heat.melee, e.x, e.z);
      this.witness(w, a, e.weapon === 'knife' ? 'stab' : 'melee', e.x, e.z, e.victim?.def || e.victim?.gang ? e.victim : undefined); if (e.victim?.hostile) e.victim.hostile.add(a);
    } else if (e.type === 'kill') {
      const v = e.victim;
      if (e.mob && a.def) { if (e.weapon === 'grenade') this.bm.blastEarn(a); else this.shop.earn(a, T.money.mob, '通行人の財布'); } /* 通行人を倒すとお金が手に入る（手配と目撃の危険と引き換え） */
      if (v && v.police) { if (!a.police) this.police.add(a, T.heat.robot, e.x, e.z); return; }
      if (a.police) { if (v?.def) this.died(v, null, 'police'); return; }
      const w = this.stealth.witnesses(e.x, e.z, a, named);
      const seen = w.mobs.length + w.named.length;
      // 正当防衛：直前（10秒以内）に自分を襲った相手、またはシロが暴力を目撃した相手を倒したなら★1だけ
      const selfDef = v && ((a.lastHit && a.lastHit.src === v && performance.now() - a.lastHit.t < 10000) || (a.role === 'shiro' && a.hostile?.has(v))); // 暴力を目撃した相手を止めた場合も
      if (seen) { this.police.add(a, selfDef ? T.heat.selfDefense : w.named.length ? T.heat.killSeen : T.heat.killCrowd, e.x, e.z); this.crowd.scare(e.x, e.z, 25, 8); }
      this.witness(w, a, 'kill', e.x, e.z, v, e.car, !!selfDef);
      if (v?.def) this.died(v, a, e.weapon, !!selfDef);
      if (a.isPlayer && seen) this.feed(`見られた！ 目撃者 ${seen}人`, 'bad');
    }
  }
  witness(w, a, what, x, z, victim, car, selfDef) {
    const t = this.elapsed;
    if (victim?.gang && !car) return; /* ギャングとの撃ち合いは、獲物狩りの証拠にしない（会議の目撃情報・告発に出さない。手配は別に付く） */
    if (w.mobs.length && a.def && car) { // 車ではねた：通行人に分かるのは車の色と種類だけ
      const prev = this.log.find(l => l.actor === a && l.car && t - l.t < 8);
      if (prev) { if (what === 'kill') prev.what = 'kill'; prev.n = Math.max(prev.n, w.mobs.length); }
      else this.log.push({ t, what, x, z, zone: this.zone(x, z), car: `${carWord(car.col)}${CAR_NAME[car.type] || '車'}`, actor: a, n: w.mobs.length, victim });
    } else if (w.mobs.length && a.def) {
      const prev = this.log.find(l => l.actor === a && t - l.t < 8 && Math.hypot(l.x - x, l.z - z) < 20);
      if (prev) { if (what === 'kill') prev.what = 'kill'; prev.n = Math.max(prev.n, w.mobs.length); }
      else { const alt = LOOKALIKE[a.cw]; const wrong = alt && this.R() < (w.mobs.length >= 5 ? .2 : .45); this.log.push({ t, what, x, z, zone: this.zone(x, z), cw: wrong ? alt[Math.floor(this.R() * alt.length)] : a.cw, color: a.color, actor: a, n: w.mobs.length, victim }); }
    }
    for (const n of w.named) { if (car && Math.hypot(n.x - x, n.z - z) > 12) continue; n.mem.push({ t, what: car ? 'car' : what, who: a, x, z, zone: this.zone(x, z), victim, selfDef: selfDef && n.hostile.has(victim) /* 襲った側を自分も見ていたときだけ「身を守った」と分かる */ }); if (n.role === 'shiro' || (what === 'kill' && !(n.role === 'kuro' && a.role === 'kuro'))) n.hostile.add(a); if (!n.isPlayer && n.ai) n.ai.alarm = { who: a, t }; }
    /* 名前付きキャラが暴力を見た瞬間のひと言（プレイヤーの近くだけ。同じ人は20秒に1回） */
    if (what === 'kill' || what === 'stab' || what === 'shot') { const P = this.player; const n = w.named.find(n => !n.isPlayer && n.def?.shock && n !== victim && !n.dead && !n.gone /* 襲われた本人や倒れた人は叫ばない */ && !(n.role === 'kuro' && a.role === 'kuro') && Math.hypot(n.x - P.x, n.z - P.z) < 45 && t - (n.shoutT || -99) > 20);
      if (n) { n.shoutT = t; this.feed(`${n.s}「${n.def.shock.replace('{v}', a.def ? a.s : '誰か')}」`, 'bad'); } }
  }
  heard(x, z, what, far = 160) { /* far＝聞こえる距離（銃声160m、爆発はもっと遠くまで） */
    const P = this.player; const d = Math.hypot(P.x - x, P.z - z); if (d < 30) return;
    if (d < (P.skill === 'ears' ? Math.max(600, far) : far)) { const dir = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][Math.round(((Math.atan2(x - P.x, -(z - P.z)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8]; const H = this.lastHeard; if (H && H.what === what && this.elapsed - H.t < T.feed.soundMergeT && Math.hypot(H.x - x, H.z - z) < T.feed.soundMergeR) { H.t = this.elapsed; H.n++; if (P.skill === 'ears') this.ping = { x, z, t: 6 }; return; } /* 続けざまの銃声は1行にまとめる */
      this.lastHeard = { what, x, z, t: this.elapsed, n: 1 }; this.feed(`${what}：${dir}、${this.zone(x, z)}の方（${Math.round(d / 10) * 10}m）`, 'warn'); if (P.skill === 'ears') this.ping = { x, z, t: 6 }; }
  }
  died(v, killer, weapon, selfDef = false) {
    if (v.deadMark) return; v.deadMark = true; v.part = 0; if (!v.isPlayer && v.inCar) this.aiExitCar(v); if (!v.isPlayer) this.dropWeapons(v); this.dropAids(v); v.killer = killer; v.killWeapon = weapon; v.deadAt = this.elapsed;
    this.bodies.push({ v, x: v.x, z: v.z, t: this.elapsed, reported: false });
    /* そのときの全員の居場所を残す（会議のアリバイ・目撃の材料。後から変わらない事実） */
    const snap = this.all.filter(h => h !== v && !h.dead && !h.gone).map(h => ({ h, x: h.x, z: h.z, zone: this.zone(h.x, h.z), car: !!h.inCar }));
    this.kills.push({ v, killer, weapon, selfDef, t: this.elapsed, x: v.x, z: v.z, zone: this.zone(v.x, v.z), snap, dark: !!(this.dark && this.districtAt(v.x, v.z) === this.dark.i), check: !!(this.check && killer?.def && this.districtAt(v.x, v.z) === this.check.i), kcw: killer?.cw });
    for (const k of this.all) if (k.role === 'kuro' && k.grudge === v && !k.grudgeDone) { if (killer === k) { k.grudgeDone = true; this.shop.earn(k, T.money.prey, '獲物の懸賞'); } else k.grudgeLost = 'dead'; /* 獲物を仕留めたことになるのは自分の手で倒したときだけ。警察・封鎖・他人の手では晴れない（最終バスのサドンデスでしか逃げられない） */ }
    if (killer && killer.isPlayer && weapon === 'knife' && !this.ended) { this.fx.slowmo(.55); this.kick = .6; }
    if (killer && killer.isPlayer && v === killer.grudge) { this.fx.banner('獲物を仕留めた', '渋谷駅前の深夜バスで逃げろ', 'win'); this.sound.ui('done'); }
    if (v.isPlayer) { this.toGhost(this.deathMsg || 'あなたは倒れた'); this.deathMsg = null; }
  }
  feed(msg, kind = '') {
    const el = document.createElement('div'); el.className = 'fi ' + kind; el.textContent = msg; const f = $('#feed'); f.prepend(el); while (f.children.length > 5) f.lastChild.remove();
    setTimeout(() => el.classList.add('out'), 5000); setTimeout(() => el.remove(), 5600);
  }

  // ---- プレイヤーの操作 ----
  // a: { attack, aim, weaponNext, weapon(1-3), reload, interactDown, interactHeld }  aimRay: {o, d, skip}
  playerActions(dt, a, aimRay) {
    const P = this.player; if (P.ghost) { if (this.active && P.ghost.free && !this.meeting && !this.ended) this.ghostActions(dt, a); else this.ctxAct = this.holding = null; return; }
    if (!this.active || P.dead || this.meeting || this.ended) return;
    P.cd = Math.max(0, (P.cd || 0) - dt); P.firing = Math.max(0, (P.firing || 0) - dt);
    if (P.reloadT > 0) { P.reloadT -= dt; if (P.reloadT <= 0) { const n = Math.min(T.weapons.gun.mag - P.mag, P.ammo - P.mag); P.mag += Math.max(0, n); } }
    const list = ['fist', ...(P.hasKnife ? ['knife'] : []), ...(P.hasGun ? ['gun'] : []), ...(P.grenades > 0 ? ['grenade'] : [])];
    if (P.weapon === 'grenade' && !(P.grenades > 0)) P.weapon = P.hasGun ? 'gun' : P.hasKnife ? 'knife' : 'fist';
    if (a.weaponNext) { P.weapon = list[(list.indexOf(P.weapon) + 1) % list.length]; this.sound.ui('pick'); }
    if (a.weapon) { const w = ['fist', 'knife', 'gun', 'grenade'][a.weapon - 1]; if (list.includes(w)) P.weapon = w; }
    if (a.reload && P.weapon === 'gun') this.reload(P);
    /* グレネードを持っている間：照準の先までの距離と、届くかどうか（武器の欄に出す） */
    if (P.weapon === 'grenade') { const pr = this.combat.cast(P, aimRay.o, aimRay.d, T.weapons.grenade.range + 40, aimRay.skip); const tx = aimRay.o.x + aimRay.d.x * pr.t, tz = aimRay.o.z + aimRay.d.z * pr.t; const d = Math.hypot(tx - P.x, tz - P.z); this.nadeAim = { d: Math.round(d), ok: d <= T.weapons.grenade.range }; } else this.nadeAim = null;
    if (a.attack && P.cd <= 0) {
      if (P.weapon === 'grenade') {
        /* グレネード：照準の先へ投げる（届かなければ手前に落ちる） */
        const probe = this.combat.cast(P, aimRay.o, aimRay.d, T.weapons.grenade.range + 20, aimRay.skip); const t = probe.t;
        const tx = aimRay.o.x + aimRay.d.x * t, ty = Math.max(0, aimRay.o.y + aimRay.d.y * t), tz = aimRay.o.z + aimRay.d.z * t;
        P.h = Math.atan2(tx - P.x, tz - P.z); P.attack('fist'); P.cd = T.weapons.grenade.cd; this.bm.throwFrom(P, P.x + Math.sin(P.h) * .5, 1.7, P.z + Math.cos(P.h) * .5, tx, ty, tz);
      } else if (P.weapon === 'gun') {
        if (P.reloadT > 0) { } else if (P.mag <= 0) { if (P.ammo > 0) this.reload(P); else { this.sound.ui('empty'); P.cd = .25; } }
        else {
          // 画面中央の照準の先へ、銃口から撃つ
          const probe = this.combat.cast(P, aimRay.o, aimRay.d, 120, aimRay.skip); const tx = aimRay.o.x + aimRay.d.x * probe.t, ty = aimRay.o.y + aimRay.d.y * probe.t, tz = aimRay.o.z + aimRay.d.z * probe.t;
          P.h = Math.atan2(tx - P.x, tz - P.z); P.animate(0); const m = P.muzzle(new THREE.Vector3()); const d = new THREE.Vector3(tx - m.x, ty - m.y, tz - m.z).normalize();
          P.attack('gun'); P.rec = 1; P.firing = 1.2; P.mag--; P.ammo--; P.cd = T.weapons.gun.cd;
          const r = this.combat.shoot(P, m, d, { spread: aimRay.aiming ? T.weapons.gun.spread : T.weapons.gun.spread * 3 });
          this.hitMark = r.hit || r.mob ? (r.hit && r.hit.dead ? 2 : 1) : 0; this.hitMarkT = r.hit || r.mob ? .25 : 0; this.kick = 1;
        }
      } else {
        // 近接：前方の近い相手の方を向く
        const t = this.nearestFront(P, 2.4, .2); if (t) P.h = Math.atan2(t.x - P.x, t.z - P.z);
        P.cd = T.weapons[P.weapon].cd; const hit = this.combat.melee(P, P.weapon); if (hit) { this.hitMark = hit.dead || hit.hp <= 0 ? 2 : 1; this.hitMarkT = .25; }
      }
    }
    // E：状況に応じた行動
    this.ctxAct = this.contextAction(P);
    if (this.ctxAct) {
      const c = this.ctxAct;
      if (c.hold) { if (a.interactHeld) { c.run(dt); this.holding = c; } else this.holding = null; }
      else if (a.interactDown) c.run();
    } else this.holding = null;
  }
  /* 幽霊の行動（Among Us の幽霊がタスクを続けられるのと同じ）。シロ：部品箱で部品を受け取り、障害に半分の速さで取り付ける。クロ：修理済みの障害を1か所だけ壊せる。生きている人が作業中の障害には触れない */
  ghostActions(dt, a) {
    const P = this.player, G = P.ghost, near = (o, r) => Math.hypot(o.x - P.x, o.z - P.z) < r; let c = null;
    for (const s of this.sites) {
      if (!near(s, 2.6)) continue;
      const busy = s.worker && !s.worker.ghost && s.worker !== P && this.elapsed - s.workT < .4;
      if (P.role === 'shiro' && s.broken) c = !P.part ? { label: `👻 部品が必要（${s.parts}/${s.need}）：部品箱で受け取る`, key: '—', run: () => { } } : busy ? { label: `${s.worker.s}が作業中`, key: '—', run: () => { } }
        : { label: `👻 部品を取り付ける：${s.name}（${s.parts}/${s.need}）`, key: 'E長押し', hold: true, pv: () => s.prog, run: (dt) => this.ghostWork(s, P, dt) };
      else if (P.role === 'kuro' && !s.broken) c = G.breaks > 0 ? { label: `👻 誰にも見られずに壊す：${s.name}（あと${G.breaks}回）`, key: 'E長押し', hold: true, pv: () => s.sab || 0, run: (dt) => { s.sab = (s.sab || 0) + dt / T.repair.rebreak; if (s.sab >= 1) { s.sab = 0; G.breaks--; this.breakSite(s, P, true); } } } : { label: '👻 もう壊せない', key: '—', run: () => { } };
      if (c) break;
    }
    if (!c && P.role === 'shiro') for (const b of this.boxes) if (near(b, 2.2)) { c = this.isClosed(b.x, b.z) ? { label: '封鎖区域の部品箱は使えない', key: '—', run: () => { } } : P.part ? { label: '👻 部品を持っている：赤い障害へ運ぶ', key: '—', run: () => { } } : { label: '👻 部品を受け取る', key: 'E', run: () => { P.part = 1; this.sound.ui('pick'); this.feed('👻 部品を受け取った：赤い障害へ運ぶ', 'ok'); } }; break; }
    this.ctxAct = c;
    if (!c) { this.holding = null; return; }
    if (c.hold) { if (a.interactHeld) { c.run(dt); this.holding = c; } else this.holding = null; } else if (a.interactDown) c.run();
  }
  ghostWork(s, P, dt) {
    if (!s.broken || !P.part) return;
    s.prog += dt / T.repair.install * T.ghost.repairMul; this.repairT += dt; if (this.repairT > .5) { this.repairT = 0; this.sound.ui('repair'); }
    if (s.prog < 1) return;
    s.prog = 0; s.parts++; P.part = 0;
    if (s.parts >= s.need) this.fixed(s, P); else { this.feed(`👻 ${s.name}に部品を取り付けた（${s.parts}/${s.need}）`, 'ok'); this.sound.ui('done'); this.fx.banner('部品を取り付けた', `${s.name}　${s.parts} / ${s.need}`, 'win'); }
  }
  reload(h) { if (h.reloadT > 0 || h.mag >= T.weapons.gun.mag || h.ammo <= h.mag) return; h.reloadT = T.weapons.gun.reload; if (h.isPlayer) this.sound.ui('reload'); }
  nearestFront(h, r, cosMin) {
    let best = null, bd = r; const fx = Math.sin(h.h), fz = Math.cos(h.h);
    for (const a of this.combat.actors) { if (a === h || a.dead || a.gone || a.kind === 'drone') continue; const dx = a.x - h.x, dz = a.z - h.z, d = Math.hypot(dx, dz); if (d < bd && (dx * fx + dz * fz) / (d || 1) > cosMin) { bd = d; best = a; } }
    if (!best) for (const p of this.crowd.around(h.x, h.z, r)) { const dx = p.rx - h.x, dz = p.rz - h.z, d = Math.hypot(dx, dz); if (d < bd && (dx * fx + dz * fz) / (d || 1) > cosMin) { bd = d; best = { x: p.rx, z: p.rz }; } }
    return best;
  }
  contextAction(P) {
    const B = this.bus, near = (o, r) => Math.hypot(o.x - P.x, o.z - P.z) < r;
    if (P.role === 'kuro' && B.state === 'wait' && Math.hypot(B.doorX - P.x, B.doorZ - P.z) < 4.5) {
      const g = this.busGuard(); const ok = (P.grudgeDone || this.sudden) && !B.seat && !g; return { label: ok ? '深夜バスに乗る（逃亡）' : B.seat ? '満席：この便は出発する' : g ? `${g.s}が乗車口を見張っている（倒すか引き離せ）` : 'まだ乗れない（獲物を仕留めていない）', key: 'E', run: () => { if (ok) this.board(P); } };
    }
    const body = this.bodies.find(b => !b.reported && !b.v.isPlayer && near(b, 2.6));
    if (body) return { label: `通報する（${body.v.s}の遺体）`, key: 'E', run: () => this.startMeeting(P, body) };
    if (near(this.koban, 2.2) && !this.koban.used && this.meetCd <= 0) return { label: '緊急通報ボタン（会議を開く）', key: 'E', run: () => { this.koban.used = true; this.startMeeting(P, null); } };
    for (const s of this.sites) {
      if (!near(s, 2.6)) continue;
      const busy = s.worker && s.worker !== P && this.elapsed - s.workT < .4;
      const face = () => { P.wantCrouch = true; P.h = Math.atan2(s.x - P.x, s.z - P.z); };
      if (P.role === 'shiro' && s.broken) {
        if (!P.part) return { label: `部品が必要（${s.parts}/${s.need}）：シアンの部品箱で受け取る`, key: '—', run: () => { } };
        if (busy) return { label: `${s.worker.s}が作業中（部品を持って待つ）`, key: '—', run: () => { } };
        return { label: `部品を取り付ける：${s.name}（${s.parts}/${s.need}）`, key: 'E長押し', hold: true, pv: () => s.prog, run: (dt) => { face(); this.work(s, P, dt); this.repairT += dt; if (this.repairT > .5) { this.repairT = 0; this.sound.ui('repair'); } } };
      }
      if (P.role === 'kuro') {
        if (!s.broken) return { label: `細工して再び壊す：${s.name}`, key: 'E長押し', hold: true, pv: () => s.sab || 0, run: (dt) => { face(); s.sab = (s.sab || 0) + dt / T.repair.rebreak; if (s.sab >= 1) { s.sab = 0; this.sabotage(s, P); } } };
        if (s.parts > 0 && !busy) return { label: `取り付けた部品を壊す：${s.name}（${s.parts}/${s.need}）`, key: 'E長押し', hold: true, pv: () => s.sab || 0, run: (dt) => { face(); s.sab = (s.sab || 0) + dt / T.repair.tamper; if (s.sab >= 1) { s.sab = 0; this.sabotage(s, P); } } };
        return { label: '修理するふりをする', key: 'E長押し', hold: true, pv: () => 0, run: () => { face(); } };
      }
    }
    for (const b of this.boxes) if (near(b, 2.2)) return this.isClosed(b.x, b.z) ? { label: '封鎖区域の部品箱は使えない', key: '—', run: () => { } } : P.part >= this.partCap(P) ? { label: '部品を持っている：障害へ運ぶ', key: '—', run: () => { } } : { label: (P.role === 'kuro' ? '部品を受け取る（シロのふり）' : '部品を受け取る') + (P.hasCase ? '：2個' : ''), key: 'E', run: () => { this.takePart(P); } };
    { const ga = this.gang.action(P); if (ga && Math.hypot(this.gang.vault.x - P.x, this.gang.vault.z - P.z) < 2.4) return ga; }
    { const ma = this.modkit.action(P); if (ma) return ma; const ia = this.items.action(P); if (ia) return ia; const ba = this.bm.action(P); if (ba) return ba; const sa = this.shop.action(P); if (sa) return sa; }
    for (const L of this.lockers) if (near(L, 2.4)) { const cd = this.changeT - this.elapsed; return { label: cd > 0 ? `着替え（あと${Math.ceil(cd)}秒）` : '着替える（服の色を変える）', key: 'E', run: () => { if (cd <= 0) this.changeClothes(P); } }; }
    return this.gang.action(P);
  }
  // 取り付けの速さ＝特技 × 整備Lv × 工具セット × 復旧ボーナス（上限あり）
  repairMul(h) { const R = T.repair; const fixed = this.sites.filter(s => !s.broken).length; return Math.min(R.maxMul, (['detect', 'hacker', 'strong'].includes(h.skill) ? R.skillMul : 1) * R.lvMul[(h.lv || 1) - 1] * (h.hasTool ? R.toolMul : 1) * (1 + R.teamBonus * fixed)); }
  partCap(h) { return h.hasCase ? 2 : 1; }
  takePart(h) { h.part = this.partCap(h); if (h.isPlayer) { this.sound.ui('pick'); this.feed(h.part > 1 ? '部品を2個受け取った（部品ケース）：赤い障害へ運ぶ' : '部品を受け取った：赤い障害へ運ぶ', 'ok'); } }
  // 整備Lv：取り付けた部品の数で上がる（試合中だけの成長）
  gainExp(h) {
    h.exp++; const lv = 1 + T.repair.lvAt.filter(n => h.exp >= n).length; if (lv <= h.lv) return; h.lv = lv;
    if (h.isPlayer) { this.sound.ui('done'); this.fx.banner(`整備 Lv${lv}`, `取り付けが速くなった（×${T.repair.lvMul[lv - 1]}）`, 'win'); this.feed(`整備Lv${lv}に上がった：取り付けが速くなる`, 'ok'); }
  }
  // 部品の取り付け作業（1か所につき1人ずつ）
  work(s, h, dt) {
    if (!s.broken || !h.part) return false;
    if (s.worker && s.worker !== h && this.elapsed - s.workT < .4) return false;
    s.worker = h; s.workT = this.elapsed;
    if (h.role === 'kuro') return true; // ふり
    s.prog += dt / T.repair.install * this.repairMul(h);
    if (s.prog >= 1) {
      s.prog = 0; s.parts++; h.part = Math.max(0, h.part - 1); s.worker = null; this.gainExp(h); this.shop.earn(h, T.money.part, '部品の取り付け');
      if (s.parts >= s.need) this.fixed(s, h);
      else if (h.isPlayer || Math.hypot(s.x - this.player.x, s.z - this.player.z) < 60) this.feed(`${s.name}に部品を取り付けた（${s.parts}/${s.need}）`, 'ok');
      if (h.isPlayer && s.broken) { this.sound.ui('done'); this.fx.banner('部品を取り付けた', `${s.name}　${s.parts} / ${s.need}`, 'win'); }
    }
    return true;
  }
  sabotage(s, by) { if (!s.broken) return this.breakSite(s, by); if (s.parts <= 0) return; this.shop.earn(by, T.money.sabotage, '妨害の報酬'); s.parts--; s.prog = 0; this.feed(`${s.name}の部品が壊された（${s.parts}/${s.need}）`, 'bad'); this.combat.spark(s.x, 1.4, s.z, 0, 1, 0, 20); const w = this.stealth.witnesses(s.x, s.z, by, this.all.filter(h => !h.dead && !h.gone)); this.witness(w, by, 'sabotage', s.x, s.z); }
  fixed(s, by) {
    s.broken = false; s.prog = 0; this.sound.ui('done'); const nf = this.sites.filter(q => !q.broken).length; this.feed(`${s.name}が修理された（${nf}/4）`, 'ok'); if (nf < 4) this.feed(`復旧ボーナス：シロ全員の取り付けが速くなった（+${Math.round(T.repair.teamBonus * nf * 100)}%）`, 'ok');
    if (by.isPlayer) this.fx.banner('修理完了', `${s.name}　${this.sites.filter(q => !q.broken).length} / 4`, 'win');
  }
  breakSite(s, by, quiet) {
    if (by?.role === 'kuro') this.shop.earn(by, T.money.sabotage, '妨害の報酬');
    s.broken = true; s.prog = 0; s.parts = Math.max(0, s.need - 1); this.feed(`${s.name}が再び故障した（部品 ${s.parts}/${s.need}）`, 'bad'); this.combat.spark(s.x, 1.5, s.z, 0, 1, 0, 30);
    if (quiet) return; /* 幽霊が壊したときは誰も見ていない */
    const w = this.stealth.witnesses(s.x, s.z, by, this.all.filter(h => !h.dead && !h.gone)); this.witness(w, by, 'sabotage', s.x, s.z);
  }
  changeClothes(P) {
    // 他のキャラの服の色に着替える → 目撃情報がその人を指すようになる
    const opts = CHARS.filter((c, i) => c.jacket !== P.color); const c = opts[Math.floor(this.R() * opts.length)];
    P.color = c.jacket; P.cw = c.cw; P.setJacket(c.jacket); this.changeT = this.elapsed + (P.skill === 'forger' ? 20 : 60);
    const w = this.stealth.watchers(P, this.all.filter(h => !h.dead && !h.gone && !h.isPlayer));
    if (!w.mobs && !w.named) { const h = this.police.info(P); if (h) h.stars = Math.max(0, h.stars - 1.5); this.feed(`${c.cw}の服に着替えた（誰にも見られていない）`, 'ok'); }
    else this.feed(`${c.cw}の服に着替えた（見られていた…）`, 'warn');
    this.sound.ui('pick');
  }
  carjack(c) {
    // 車を奪う：見られていれば手配
    const P = this.player; const w = this.stealth.witnesses(c.rx, c.rz, P, this.all.filter(h => !h.dead && !h.gone));
    if (w.mobs.length || w.named.length) { this.police.add(P, T.heat.carjack, c.rx, c.rz); this.witness(w, P, 'carjack', c.rx, c.rz); this.feed('車を奪うところを見られた', 'bad'); }
  }
  // サドンデス中、乗車口の6m以内にいる生きたシロ（見張り）
  busGuard() { if (!this.sudden) return null; const B = this.bus, dx = B.x + B.dx * 3.6 + B.dz * 1.6, dz = B.z + B.dz * 3.6 - B.dx * 1.6; return this.all.find(h => h.role === 'shiro' && !h.mod && !h.dead && !h.gone && Math.hypot(h.x - dx, h.z - dz) < T.match.guardR) || null; }
  board(h) {
    const B = this.bus; B.seat = true; h.gone = 'escaped'; h.root.visible = false; this.escaped.push(h); this.combat.remove(h); this.police.clear(h);
    this.sound.ui('bus');
    if (h.isPlayer) { this.endGame('kuro-escape', '深夜バスで渋谷から逃げ切った'); return; }
    if (this.sudden) { this.endGame('kuro', '最終バスにクロが乗った'); return; }
    this.feed(`深夜バスが誰かを乗せて出発した…`, 'bad');
  }

  // ---- 毎フレーム ----
  get paused() { return this.active && performance.now() < (this.pauseUntil || 0) ? 1 : 0; }
  update(dt, ctx, rawDt) {
    if (!this.active) return;
    if (this.meeting) { this.meetingUpdate(rawDt); return; }
    if (this.ended) return;
    this.ghostUpdate(dt);
    this.elapsed += dt; this.meetCd -= dt;
    if (!this.sudden) { this.time -= dt; if (this.time <= 0) this.startSudden(); } else { this.suddenT -= dt; if (this.suddenT <= 0 && !this.ended) this.endGame('shiro', '最終バスは誰も乗せずに出発した'); }
    const P = this.player;
    // HP回復
    for (const h of this.all) { if (h.dead || h.gone) continue; if (h.lastHit && performance.now() - h.lastHit.t < T.hp.regenDelay * 1000) continue; h.hp = Math.min(h.maxHp, h.hp + dt * (h.skill === 'healer' ? T.hp.healerRegen : T.hp.regen)); }
    for (const h of this.all) if (h.partMesh) h.partMesh.visible = !!h.part && !h.dead && !h.gone && !h.inCar;
    // 群衆に紛れているか・見られているか
    this.wT -= dt; if (this.wT <= 0) { this.wT = .2; P.blending = this.stealth.blending(P) && !P.inCar; this.watch = P.inCar || P.ghost ? { mobs: 0, named: 0 } : this.stealth.watchers(P, this.all.filter(h => !h.dead && !h.gone && !h.isPlayer)); }
    // 拾う
    for (const p of this.pickups) {
      if (p.taken) {
        if (p.unique) { const o = p.holder; if (!o || o.dead || o.gone) { p.freeAt ??= this.elapsed + T.repair.freeAfter; if (this.elapsed > p.freeAt) { if (o) { if (p.kind === 'tool') o.hasTool = false; else o.hasCase = false; } p.holder = null; p.freeAt = null; this.placePickup(p); } } }
        else if (!p.drop && this.elapsed > p.respawnAt) this.placePickup(p);
        continue;
      } p.w.rotation.z += dt * 1.5; p.w.position.y = .45 + Math.sin(this.elapsed * 3 + p.x) * .06;
      for (const h of this.all) { if (h.dead || h.gone || h.inCar) continue; if (Math.hypot(h.x - p.x, h.z - p.z) < T.pickups.grab && this.canTake(h, p)) { this.take(h, p); break; } }
    }
    // 障害の演出
    for (const s of this.sites) {
      const u = s.mesh.userData; const t = this.elapsed;
      if (s.broken) { u.screenM.color.setRGB(Math.sin(t * 9) > 0 ? 6 : 1, .2, .15); u.beaconM.color.setRGB(Math.sin(t * 6) > 0 ? 9 : .5, .4, .1); s.sparkT -= dt; if (s.sparkT <= 0) { s.sparkT = .4 + this.R() * 1.4; if (Math.hypot(s.x - P.x, s.z - P.z) < 80) this.combat.spark(s.x + Math.sin(s.h) * .4, 1.2 + this.R() * .5, s.z + Math.cos(s.h) * .4, Math.sin(s.h), .5, Math.cos(s.h), 8, [6, 5, 2]); } }
      else { u.screenM.color.setRGB(.2, 3.5, 1.2); u.beaconM.color.setRGB(.2, 3, .8); }
      ctx.dyn.push({ x: s.x, y: 2.2, z: s.z, r: s.broken ? 6 : 1, g: s.broken ? .5 : 4, b: s.broken ? .2 : 1.5, rad: 7, cut: -2 });
    }
    this.routeUpdate(dt);
    for (const b of this.boxes) { const want = P.role === 'shiro' && !P.part && this.sites.some(s => s.broken); const bd = Math.hypot(b.x - P.x, b.z - P.z); const k = (want ? 2.6 + Math.sin(this.elapsed * 4) * 1.4 : 1.2) * Math.min(1, .3 + bd / 14); /* 目の前では白飛びしないよう抑える（遠くからは目立つまま） */ b.mesh.userData.signM.color.setRGB(.25 * k, 1.1 * k, 1.4 * k); if (Math.hypot(b.x - P.x, b.z - P.z) < 120) ctx.dyn.push({ x: b.x, y: 2.3, z: b.z, r: .4, g: 2.4, b: 3, rad: 6, cut: -2 }); }
    // 緊急ボタンのランプ
    this.koban.mesh.userData.lamp.material.color.setRGB(this.koban.used ? .4 : (Math.sin(this.elapsed * 4) > 0 ? 8 : 2), .3, .2);
    this.closeUpdate(dt); if (this.ended) return;
    this.eventUpdate(dt);
    this.busUpdate(dt, ctx);
    // NPC
    for (const h of this.all) if (!h.isPlayer) this.aiUpdate(h, dt, ctx);
    this.gang.update(dt); this.shop.update(dt); this.items.update(dt); this.bm.update(dt);
    this.arrest.update(dt);
    // 勝敗
    this.winCheck();
  }
  // 渋谷ニュース：試合の中盤、しばらく何も起きないときに街の出来事を1つ起こす（タレコミ・停電・補給物資）
  eventUpdate(dt) {
    const E = T.events, P = this.player;
    if (this.dark && (this.dark.t -= dt) <= 0) { this.feed(`💡 ${DISTRICTS[this.dark.i].n}の停電が復旧した`, ''); this.dark = null; }
    if (this.check && (this.check.t -= dt) <= 0) { this.feed(`🚓 ${DISTRICTS[this.check.i].n}の検問が終わった`, ''); this.check = null; }
    for (const h of this.all) { if (h.isPlayer || !h.ai?.dressAt || this.elapsed < h.ai.dressAt || h.dead || h.gone) continue; const w = this.stealth.watchers(h, this.all.filter(o => !o.dead && !o.gone && o !== h && o.role === 'shiro')); if (w.named) { h.ai.dressAt += 5; continue; } h.ai.dressAt = 0; const opts = CHARS.filter(c => c.jacket !== h.color); const c = opts[Math.floor(this.R() * opts.length)]; h.color = c.jacket; h.cw = c.cw; h.setJacket(c.jacket); }
    if (this.sudden) return; this.evT -= dt; if (this.evT > 0) return;
    const lastKill = this.kills.length ? this.kills[this.kills.length - 1].t : -1e9; if (this.elapsed - lastKill < E.lull) { this.evT = 10; return; }
    this.evT = E.every;
    /* 3種類を一巡してから次の巡に入る（停電ばかり3回、のような偏りを防ぐ） */
    if (!this.evBag?.length) { this.evBag = shuffle(['tip', 'dark', 'supply', 'check'], this.R); if (this.evBag[0] === this.lastEv) this.evBag.push(this.evBag.shift()); }
    let bi = this.evBag.findIndex(k => (k !== 'dark' || !this.dark) && (k !== 'check' || !this.check)); if (bi < 0) bi = 0; const k = this.evBag.splice(bi, 1)[0]; this.lastEv = k; this.evN++;
    if (k === 'tip') {
      const ks = this.all.filter(h => h.role === 'kuro' && !h.dead && !h.gone); if (!ks.length) return;
      /* 前に流れた色とは違う色を選ぶ。全員もう流れていたら、色ではなく居場所のタレコミにする（同じ情報を繰り返さない） */
      const fresh = ks.filter(h => !this.tips.some(tp => tp.cw === h.cw)); const t = (fresh.length ? fresh : ks)[Math.floor(this.R() * (fresh.length || ks.length))];
      if (fresh.length) {
        this.tips.push({ cw: t.cw, t: this.elapsed });
        this.feed(`📻 渋谷ニュース：匿名のタレコミ「獲物を狙う者の1人は、${t.cw}の服を着ている」`, 'warn');
        if (P.role === 'kuro' && P.cw === t.cw && !P.dead && !P.gone) this.fx.banner('タレコミ', `「${t.cw}の服」の噂が流れた。着替えるなら今だ（E：着替え）`, 'lose');
        else if (P.role === 'shiro') this.fx.banner('タレコミ', `クロの1人は「${t.cw}の服」らしい`, 'start');
        for (const h of ks) if (!h.isPlayer && h.cw === t.cw && this.R() < .6) h.ai.dressAt = this.elapsed + 8 + this.R() * 20; /* クロAIも噂を聞いて着替えることがある */
      } else {
        const z = this.zone(t.x, t.z); this.tips.push({ zone: z, t: this.elapsed, x: t.x, z: t.z });
        this.feed(`📻 渋谷ニュース：匿名のタレコミ「獲物を狙う者が、いま${z}のあたりにいる」`, 'warn');
        this.fx.banner('タレコミ', P.role === 'kuro' && P === t ? `あなたの居場所（${z}）が流れた。離れろ` : `クロの1人が${z}のあたりにいるらしい`, P === t ? 'lose' : 'start');
      }
      this.sound.ui('alarm');
    } else if (k === 'dark') {
      const cand = DISTRICTS.map((d, i) => i).filter(i => !this.closed.has(i) && (!this.pending || this.pending.i !== i) && !DISTRICTS[i].safe); const i = cand[Math.floor(this.R() * cand.length)]; if (i === undefined) return;
      this.dark = { i, t: E.darkT };
      this.feed(`📻 渋谷ニュース：${DISTRICTS[i].n}一帯で停電。${E.darkT}秒ほど、そこでは人目につきにくい`, 'warn'); this.sound.ui('alarm');
      if (this.districtAt(P.x, P.z) === i) this.fx.banner('停電', `${DISTRICTS[i].n}の明かりが落ちた。${P.role === 'kuro' ? '今なら見られにくい' : '背後に気をつけろ'}`, P.role === 'kuro' ? 'win' : 'lose');
    } else if (k === 'check') {
      /* 検問：停電の逆。1つの地区に警察が立ち、そこでの暴力は目撃者がいなくてもすぐ手配される。クロは場所を変え、シロにとっては安全地帯になる */
      const cand = DISTRICTS.map((d, i) => i).filter(i => !this.closed.has(i) && (!this.pending || this.pending.i !== i) && !DISTRICTS[i].safe && (!this.dark || this.dark.i !== i)); const i = cand[Math.floor(this.R() * cand.length)]; if (i === undefined) return;
      this.check = { i, t: E.checkT };
      this.feed(`🚓 渋谷ニュース：${DISTRICTS[i].n}で警察の検問。${E.checkT}秒ほど、そこでの暴力はすぐ手配される`, 'warn'); this.sound.ui('alarm');
      if (this.districtAt(P.x, P.z) === i) this.fx.banner('検問', `${DISTRICTS[i].n}に警察が立った。${P.role === 'kuro' ? 'ここで手を出せばすぐ追われる。離れてから狙え' : 'ここは警察が見ている'}`, P.role === 'kuro' ? 'lose' : 'win');
    } else {
      const p = this.pickups.find(p => p.kind === 'gun' && p.taken && !p.unique) || this.pickups.find(p => p.kind === 'gun' && !p.drop && !p.supply); if (!p) return;
      p.supply = true; this.placePickup(p); p.drop = true; p.supply = true; p.ammo = E.supplyAmmo; this.lastSupplyZone = this.zone(p.x, p.z);
      const dir = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][Math.round(((Math.atan2(p.x - P.x, -(p.z - P.z)) / (Math.PI * 2)) * 8 + 8)) % 8];
      this.feed(`📦 渋谷ニュース：${this.zone(p.x, p.z)}に不審な荷物（弾の多い拳銃）。ここから${dir}へ${Math.round(Math.hypot(p.x - P.x, p.z - P.z) / 10) * 10}m`, 'warn'); this.sound.ui('alarm');
      this.fx.banner('補給物資', `${this.zone(p.x, p.z)}に拳銃と弾${E.supplyAmmo}発。地図に表示`, 'start');
    }
  }
  canTake(h, p) { return p.kind === 'gun' || (p.kind === 'knife' ? !h.hasKnife : p.kind === 'tool' ? !h.hasTool : !h.hasCase); }
  // 持ち主が倒れたら、工具セット・部品ケースをその場に落とす（封鎖区域なら別の場所へ）
  dropAids(v) {
    for (const p of this.pickups) { if (!p.unique || p.holder !== v || !p.taken) continue; p.holder = null; p.freeAt = null;
      if (this.isClosed(v.x, v.z)) { this.placePickup(p); continue; }
      const a = this.R() * 6.28; p.x = v.x + Math.cos(a) * 1.1; p.z = v.z + Math.sin(a) * 1.1; p.taken = false; p.mesh.visible = true; p.mesh.position.set(p.x, 0, p.z); }
    v.hasTool = false; v.hasCase = false;
  }
  placePickup(p) { let x, z; for (let t = 0; t < T.pickups.placeTries; t++) { [x, z] = this.openPoint ? this.openPoint(0, 0, T.pickups.radius) : this.nav.randomPoint(this.R, 0, 0, T.pickups.radius); if (p.supply && this.lastSupplyZone === this.zone(x, z) && t < T.pickups.placeTries - 1) continue; /* 補給物資は前回と同じ場所の名前を避ける */ if (!this.all.some(h => !h.dead && Math.hypot(h.x - x, h.z - z) < T.pickups.clearR)) break; } /* 人の足もとには置かない（開始直後に光の柱の中に立たないように） */ p.x = x; p.z = z; p.taken = false; p.drop = false; p.ammo = null; p.mesh.visible = true; p.mesh.position.set(x, 0, z); }
  // 倒れたキャラは持っていた武器を落とす（拾われていない出現枠を借りる）
  dropWeapons(v) {
    const put = (kind, ammo) => { const p = this.pickups.find(p => p.kind === kind && p.taken) || this.pickups.find(p => p.kind === kind && !p.drop && Math.hypot(p.x - this.player.x, p.z - this.player.z) > 120); if (!p) return; const a = this.R() * 6.28; p.x = v.x + Math.cos(a) * .9; p.z = v.z + Math.sin(a) * .9; p.taken = false; p.drop = true; p.ammo = ammo; p.mesh.visible = true; p.mesh.position.set(p.x, 0, p.z); };
    if (v.hasGun && v.ammo > 0) put('gun', v.ammo); if (v.hasKnife) put('knife'); v.hasGun = false; v.hasKnife = false; v.ammo = 0; v.mag = 0;
  }
  take(h, p) {
    p.taken = true; p.mesh.visible = false; p.respawnAt = this.elapsed + T.pickups.respawn; const dropped = p.drop; p.drop = false; if (p.supply && h.isPlayer === false && Math.hypot(p.x - this.player.x, p.z - this.player.z) < 200) this.feed(`補給物資の拳銃を誰かが持ち去った（${this.zone(p.x, p.z)}）`, ''); p.supply = false;
    if (p.unique) {
      p.holder = h; p.freeAt = null; if (p.kind === 'tool') h.hasTool = true; else h.hasCase = true;
      if (h.isPlayer) { this.sound.ui('pick'); this.fx.banner(AID_NAME[p.kind], p.kind === 'tool' ? `取り付けが${T.repair.toolMul}倍速くなる` : '部品箱で部品を2個受け取れる', h.role === 'kuro' ? 'lose' : 'win'); this.feed(h.role === 'kuro' ? `${AID_NAME[p.kind]}を奪った：シロに使わせない` : `${AID_NAME[p.kind]}を拾った`, 'ok'); }
      return;
    }
    if (p.kind === 'gun') { const n = dropped && p.ammo ? p.ammo : T.weapons.gun.reserve * (h.skill === 'collector' ? 2 : 1); if (!h.hasGun) { h.hasGun = true; h.mag = T.weapons.gun.mag; h.ammo = n; } else h.ammo += n; }
    else h.hasKnife = true;
    if (h.isPlayer) { this.feed(p.kind === 'gun' ? `拳銃を拾った（弾 ${h.ammo}）` : 'ナイフを拾った', 'ok'); this.sound.ui('pick'); if (h.weapon === 'fist') h.weapon = p.kind; }
    else if (h.weapon === 'fist' || p.kind === 'gun') h.weapon = h.role === 'kuro' && h.hasKnife ? 'knife' : p.kind;
  }
  startSudden() {
    this.sudden = true; this.suddenT = T.match.suddenDeath + T.match.busWait; this.time = 0;
    this.fx.banner('サドンデス', '最終バスが来る。クロが1人でも乗ればクロの勝ち。シロは乗車口を見張れ', 'start'); this.sound.ui('alarm');
    this.bus.state = 'away'; this.bus.cycle = -1; this.bus.seat = false; this.busForce = true;
  }
  busUpdate(dt, ctx) {
    const B = this.bus, E = T.match; const per = E.busEvery;
    // 各便：到着6秒前に走って来て、busWait秒止まり、走り去る
    let phase, cyc;
    if (this.sudden) { phase = per - (this.suddenT); cyc = 999; } else { phase = this.elapsed % per; cyc = Math.floor(this.elapsed / per); }
    const arriveAt = per - E.busWait; let off = null; let st = 'away';
    if (phase > arriveAt - 6 && phase < arriveAt) { st = 'arrive'; const k = (arriveAt - phase) / 6; off = -k * k * 60; }
    else if (phase >= arriveAt && phase < per) { st = 'wait'; off = 0; }
    else if (!this.sudden && phase < 6 && cyc > 0) { st = 'leave'; const k = phase / 6; off = k * k * 70; }
    if (B.cycle !== cyc) { B.cycle = cyc; B.seat = false; }
    B.state = st; B.mesh.visible = off != null;
    if (off != null) {
      B.mesh.position.set(B.x + B.dx * off, 0, B.z + B.dz * off); B.mesh.rotation.y = Math.atan2(B.dx, B.dz);
      B.doorX = B.x + B.dx * 3.6 + B.dz * 1.6; B.doorZ = B.z + B.dz * 3.6 - B.dx * 1.6;
      B.mesh.userData.door.position.z = st === 'wait' ? -1.1 : 0;
      ctx.dyn.push({ x: B.mesh.position.x + B.dx * 6, y: .8, z: B.mesh.position.z + B.dz * 6, r: 8, g: 7.5, b: 6.5, rad: 40, dx: B.dx, dy: -.06, dz: B.dz, cut: .85 });
      ctx.dyn.push({ x: B.mesh.position.x, y: 2.5, z: B.mesh.position.z, r: 2.2, g: 2, b: 1.6, rad: 9, cut: -2 });
    }
    if (st === 'arrive' && !B.announced) { B.announced = true; if (Math.hypot(B.x - this.player.x, B.z - this.player.z) < 250) this.sound.ui('bus'); this.feed('深夜バスが渋谷駅前に到着する', this.player.role === 'kuro' ? 'ok' : 'warn'); }
    if (st !== 'arrive') B.announced = false;
  }
  busCountdown() {
    const per = T.match.busEvery, wait = T.match.busWait;
    if (this.sudden) { const left = this.suddenT; return left > T.match.suddenDeath ? { txt: '最終バス到着まで', t: left - T.match.suddenDeath } : { txt: '最終バス 発車まで', t: left }; }
    const ph = this.elapsed % per; return ph < per - wait ? { txt: '深夜バス到着まで', t: per - wait - ph } : { txt: '深夜バス 発車まで', t: per - ph };
  }

  // ---- NPCの考え ----
  aiUpdate(h, dt, ctx) {
    if (h.gone) return;
    if (h.dead) { h.animate(dt); return; }
    const A = h.ai; A.t -= dt; A.cd -= dt; h.firing = Math.max(0, (h.firing || 0) - dt);
    if (h.reloadT > 0) { h.reloadT -= dt; if (h.reloadT <= 0) h.mag = Math.min(T.weapons.gun.mag, h.ammo); }
    const far = Math.hypot(h.x - this.player.x, h.z - this.player.z) > 200;
    if (A.t <= 0) { A.t = T.ai.decide * (far ? 3 : 1); this.decide(h); }
    if (h.inCar) { if (!h.col) h.col = {}; this.aiDrive(h, dt); h.root.visible = !h.inCar; return; }
    // 行動の実行
    let wantH = null, sp = 0; h.wantCrouch = false; h.aiming = false; h.blending = false;
    const run = 4.4 * (h.skill === 'runner' ? 1.2 : 1), walk = (A.st === 'fetch' || A.st === 'go-site' || A.st === 'aid') ? T.repair.brisk : far ? 1.9 : 1.45; // 部品運びは早足
    let waypoint;
    if (A.st === 'fight' && A.foe && !A.foe.dead && !A.foe.gone) {
      const f = A.foe, d = Math.hypot(f.x - h.x, f.z - h.z); wantH = Math.atan2(f.x - h.x, f.z - h.z);
      if (h.weapon === 'gun' && h.hasGun) {
        h.aiming = true; sp = d > 16 ? run * .7 : 0;
        if (A.cd <= 0 && d < 30 && Math.abs(wrapH(wantH - h.h)) < .3 && this.stealth.los(h.x, h.z, 1.5, f.x, f.z, 1.2)) {
          if (h.mag <= 0) { if (h.ammo > 0) this.reload(h); else { h.weapon = h.hasKnife ? 'knife' : 'fist'; } }
          else { A.cd = .55 + this.R() * .5; h.mag--; h.ammo--; h.attack('gun'); h.rec = 1; h.firing = 1; h.animate(0); const m = h.muzzle(new THREE.Vector3()); const dv = new THREE.Vector3(f.x - m.x, 1.15 - (f.crouch || 0) * .4 - m.y, f.z - m.z).normalize(); this.combat.shoot(h, m, dv, { spread: .045 + d * .0015 }); }
        }
      } else { sp = d > 1.4 ? run : 0; if (d < 1.7 && A.cd <= 0) { A.cd = T.weapons[h.weapon].cd + .25; this.combat.melee(h, h.weapon); } }
    } else if (A.st === 'strike' && h.grudge && !h.grudge.dead) {
      // 背後に回り込んで刺す
      const g = h.grudge, bx = g.x - Math.sin(g.h) * .9, bz = g.z - Math.cos(g.h) * .9; const d = Math.hypot(bx - h.x, bz - h.z);
      wantH = Math.atan2(bx - h.x, bz - h.z); sp = d > .4 ? Math.min(run * .6, d * 3) : 0; h.wantCrouch = d < 4;
      if (Math.hypot(g.x - h.x, g.z - h.z) < 1.5 && A.cd <= 0) { h.h = Math.atan2(g.x - h.x, g.z - h.z); h.weapon = 'knife'; A.cd = 1; this.combat.melee(h, 'knife'); A.st = 'leave'; A.path = null; A.wait = 0; }
    } else if (A.st === 'flee' && A.from && !A.path) {
      const f = A.from; wantH = Math.atan2(h.x - f.x, h.z - f.z) + Math.sin(this.elapsed + h.cid) * .4; sp = run;
    } else if (A.st === 'repair' && A.site) {
      const s = A.site; const d = Math.hypot(s.x - h.x, s.z - h.z);
      if (d > 1.6) { wantH = Math.atan2(s.x - h.x, s.z - h.z); sp = walk; }
      else { h.h = Math.atan2(s.x - h.x, s.z - h.z); h.wantCrouch = true; this.work(s, h, dt); }
    } else if (A.path) {
      const p = A.path[A.pi]; if (p) { const dx = p[0] - h.x, dz = p[1] - h.z, d = Math.hypot(dx, dz); if (d < 1.3) A.pi++; else waypoint = p; wantH = Math.atan2(dx, dz); sp = A.run ? run : walk; if (A.st === 'evade') { h.blending = far || this.crowd.around(h.x, h.z, T.stealth.blendR, this.tmpA || (this.tmpA = [])).length >= T.stealth.blendCrowd; if (h.blending) { sp = walk * .7; h.wantCrouch = true; } } if (A.st === 'stalk') { const g = h.grudge; const dg = Math.hypot(g.x - h.x, g.z - h.z); sp = dg > 70 ? run : dg > 25 ? 3.3 : dg > T.ai.stalkDist ? 2.4 : Math.min(2.2, Math.max(0, dg - 3) * .5 + (g.speed || 0)); } }
      else { A.path = null; }
    }
    const unseen = Math.hypot(h.x - this.player.x, h.z - this.player.z) > T.ai.visibleRadius + sp * dt;
    // 近距離の復帰中は車だけを回避対象から外し、壁沿いに進む。
    // 壁沿いでも詰まった場合だけ、この経由点まで簡易移動。再探索時は同じ番号でも解除。
    if (A.passTarget && (A.passTarget !== waypoint || !sp || unseen)) {
      A.passTarget = null;
      A.stuck = 0;
      A.ncPi = null;
      A.noclipT = 0;
    }
    const recovering = !unseen && sp > 0 && (A.noclipT > this.elapsed || (waypoint && A.ncPi === A.pi));
    if (recovering && waypoint && A.stuck >= T.ai.stuckLimit) A.passTarget = waypoint;
    if (recovering && !A.passTarget) {
      const dir = wantH ?? h.h;
      this.world.collide(h.x + Math.sin(dir)*sp*dt, h.z + Math.cos(dir)*sp*dt, .35, h.col);
      if (h.col.hit) {
        const tangent = Math.atan2(h.col.nx, h.col.nz) + (A.detourSide || 1) * Math.PI / 2;
        wantH = tangent;
      }
      h.move(dt, wantH, sp, this.world, null, 8);
    } else if ((unseen || A.passTarget) && sp > 0) {
      if (wantH != null) h.h = wantH;
      h.speed = sp; h.x += Math.sin(h.h) * sp * dt; h.z += Math.cos(h.h) * sp * dt;
    } else h.move(dt, wantH, sp, this.world, far ? null : this.traffic.cars, 8);
    // 引っかかり対策：2秒でほとんど進んでいなければ、少し横へずれ、次の経由点まで壁に沿う
    A.stT = (A.stT || 0) + dt;
    if (A.dest && sp > 0) {
      const dd = Math.hypot(A.dest[0] - h.x, A.dest[1] - h.z);
      A.dT = (A.dT || 0) + dt;
      if (dd < (A.bestD ?? Infinity) - 1) {
        A.bestD = dd;
        A.dT = 0;
      } else if (A.dT >= T.ai.progressTimeout) {
        if (recovering && waypoint) A.passTarget = waypoint;
        A.noclipT = this.elapsed + 3;
        A.ncPi = A.pi;
        A.dT = 0;
        A.bestD = dd;
      }
    }
    if (A.stT > 2) {
      const moved = Math.hypot(h.x - (A.sx ?? h.x), h.z - (A.sz ?? h.z));
      if (sp > .8 && moved < .6 && !A.passTarget) {
        const a = this.R() * 6.28;
        this.world.collide(h.x + Math.cos(a) * .8, h.z + Math.sin(a) * .8, .35, h.col);
        h.x = h.col.x; h.z = h.col.z;
        A.stuck = (A.stuck || 0) + 1;
        A.detourSide = -(A.detourSide || -1);
        if (!recovering) {
          A.dT = 0;
          A.bestD = A.dest ? Math.hypot(A.dest[0] - h.x, A.dest[1] - h.z) : Infinity;
        }
        A.noclipT = this.elapsed + 2;
        A.ncPi = A.pi;
      } else A.stuck = 0;
      A.stT = 0; A.sx = h.x; A.sz = h.z;
    }
    if (!far || this.fr % 4 === 0) h.animate(dt); else h.root.position.set(h.x, 0, h.z);
    h.root.visible = Math.hypot(h.x - this.player.x, h.z - this.player.z) < T.ai.visibleRadius;
  }
  goTo(h, x, z, st, run = false) { const A = h.ai; A.path = this.nav.path(h.x, h.z, x, z); A.pi = 0;
    // 新しい経路の先頭も pi=0 になるため、前の経路の回避状態を破棄する。
    // 追跡は約1.2秒ごとに再探索する。2秒間の移動量は経路とは独立に測る。
    if (A.st !== st) {
      A.stuck = A.stT = 0;
      A.sx = h.x; A.sz = h.z;
    } else if (st !== 'stalk' || A.passTarget || A.stuck >= T.ai.stuckLimit) {
      A.stuck = 0;
    }
    A.noclipT = 0;
    A.passTarget = A.ncPi = null;
    // もう通り過ぎた経由点は飛ばす（引き返して往復しないように）
    const P = A.path; while (A.pi < P.length - 1) { const a = P[A.pi], b = P[A.pi + 1]; if (Math.hypot(b[0] - h.x, b[1] - h.z) < Math.hypot(b[0] - a[0], b[1] - a[1]) + .5) A.pi++; else break; }
    A.st = st; A.run = run; A.dest = [x, z]; A.pathT = this.elapsed; A.bestD = 1e9; A.dT = 0; }
  decide(h) {
    const A = h.ai, R = this.R; const named = this.all.filter(o => !o.dead && !o.gone);
    if (this.arrest.decide(h)) return; /* 連行に従う人は、その場で待つ */
    // 襲われた／暴力を見た → 戦うか逃げる
    const foes = [...h.hostile].filter(f => !f.dead && !f.gone && !(f.arrestBot && A.arrestPlan === 'surrender') && Math.hypot(f.x - h.x, f.z - h.z) < 28); /* 連行に従う人は、ロボから逃げない（封鎖からの退避はする） */
    { const L = h.lastHit; if (L && L.src && !L.src.police && !L.src.dead && !L.src.gone && performance.now() - L.t < 4000) foes.push(L.src); }
    if (foes.length && !this.isClosed(h.x, h.z)) { // 封鎖区域の中では、逃げるより退避を優先
      const f = foes.sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z))[0];
      const canFight = !f.arrestBot && ((h.hasGun && (h.mag + h.ammo) > 0) || (h.role === 'kuro' && h.hasKnife && Math.hypot(f.x - h.x, f.z - h.z) < 6)); /* 連行ロボは頑丈なので、AIは撃ち合わずに逃げる */
      if (canFight && h.hp > 30) { A.st = 'fight'; A.foe = f; if (h.hasGun && h.ammo > 0) h.weapon = 'gun'; A.path = null; return; }
      // 道路沿いに、相手と反対側へ走って逃げる
      if (A.st !== 'flee' || !A.path) { let ax = h.x - f.x, az = h.z - f.z; const l = Math.hypot(ax, az) || 1; let fx = h.x + ax / l * 60, fz = h.z + az / l * 60; if (this.avoid(fx, fz)) [fx, fz] = this.openPoint((h.x + DISTRICTS[0].x) / 2, (h.z + DISTRICTS[0].z) / 2, 40); this.goTo(h, fx, fz, 'flee', true); }
      A.st = 'flee'; A.from = f; A.fleeT = this.elapsed; return;
    }
    if (A.st === 'flee' && this.elapsed - (A.fleeT || 0) < 6 && !this.avoid(h.x, h.z)) return;
    // 封鎖（予告中・封鎖済み）の地区からは退避する
    { const di = this.districtAt(h.x, h.z); if (this.closed.has(di) || (this.pending && this.pending.i === di && this.pending.t < T.match.closeWarn - 3)) { if (A.st !== 'evac' || !A.path) { const [x, z] = this.evacPoint(h); if (h.inCar) this.driveTo(h, x, z, 'evac'); else this.goTo(h, x, z, 'evac', true); } return; } }
    if (A.st === 'fight') A.st = 'idle';
    if (this.items.decide(h)) return; /* 防犯ブザー：クロは落ちたブザーを壊しに、シロは鳴った場所を見に行く */
    if (this.modkit.decide(h)) return; /* 改造キット：書き換えの間は動けない・書き換えられたアンドロイドは妨害に回る・キットを持つクロは人目のない相手を探す */
    if (this.gang.decide(h)) return; /* 金庫を開けるのを頼まれた人はプレイヤーについて行く（戦う・逃げる・封鎖からの退避は、ついて行くより先） */
    // 遺体を見つけたら通報
    if (h.role === 'shiro' || R() < .15) for (const b of this.bodies) { if (b.reported || b.v === h) continue; if (Math.hypot(b.x - h.x, b.z - h.z) < T.ai.sightBody && this.stealth.los(h.x, h.z, 1.6, b.x, b.z, .3)) { if (this.meetCd <= 0) { this.startMeeting(h, b); return; } } }
    if (h.role === 'shiro' && !this.sudden && this.shiroReact(h)) return; /* タレコミ・停電への反応は、道具や銃を拾いに行くより先 */
    // 銃を拾いに行く（シロ）
    if (!h.hasGun && h.role === 'shiro' && A.st !== 'repair' && !h.part && A.st !== 'fetch') { const p = this.pickups.find(p => !p.taken && p.kind === 'gun' && Math.hypot(p.x - h.x, p.z - h.z) < 35); /* 部品運びの途中は寄り道しない */ if (p) { if (A.st !== 'pickup') this.goTo(h, p.x, p.z, 'pickup'); return; } }
    // 修理を助ける道具：シロは60m以内なら取りに行く。クロは近く（20m）にあれば奪って使わせない
    if (A.st !== 'repair' && !this.sudden) { const r = h.role === 'shiro' ? 60 : (h.grudgeDone ? 0 : 20); const p = r && this.pickups.find(p => p.unique && !p.taken && this.canTake(h, p) && !this.avoid(p.x, p.z) && Math.hypot(p.x - h.x, p.z - h.z) < r); if (p && !h.inCar) { if (A.st !== 'aid' || A.goal !== p || !A.path) { this.goTo(h, p.x, p.z, 'aid'); A.goal = p; } return; } }
    if (h.role === 'shiro' && this.sudden) { // 最終バス：乗車口を見張る
      const B = this.bus, dx = B.x + B.dx * 3.6 + B.dz * 2.4, dz = B.z + B.dz * 3.6 - B.dx * 2.4;
      if (Math.hypot(dx - h.x, dz - h.z) > 4) { if (A.st !== 'guardbus' || !A.path) this.goTo(h, dx + (R() - .5) * 4, dz + (R() - .5) * 4, 'guardbus', true); } else { A.st = 'guardbus'; A.path = null; }
      return;
    }
    if (h.role === 'shiro') {
      const broken = this.sites.filter(s => s.broken); if (!broken.length) { if (this.shop.aiIdle(h)) return; if (!A.path) this.wander(h); return; }
      const shiros = named.filter(o => o.role === 'shiro' && o !== h);
      if (h.part) {
        if (A.st === 'repair' && A.site?.broken) return;
        // 部品がまだ足りない障害（ほかの運び手の分を引く）へ。ばらつきを持たせる
        const left = (s) => s.need - s.parts - shiros.filter(o => o.part && (o.ai?.goal === s || o.ai?.site === s)).reduce((n, o) => n + o.part, 0);
        const cand = broken.filter(s => left(s) > 0); const pool = cand.length ? cand : broken;
        const s = pool.map(s => [Math.hypot(s.x - h.x, s.z - h.z) * (.8 + ((h.cid * 7 + this.sites.indexOf(s) * 3) % 5) * .1), s]).sort((a, b) => a[0] - b[0])[0][1];
        if (Math.hypot(s.x - h.x, s.z - h.z) < 3) { A.st = 'repair'; A.site = s; A.goal = s; A.path = null; return; }
        if (A.st !== 'go-site' || A.goal !== s || !A.path) { this.goTo(h, s.x, s.z, 'go-site'); A.goal = s; }
        return;
      }
      if (h.saver && this.shop.aiIdle(h)) return; /* 貯金係はバイトとゴーグルの買い物を先に */
      // 部品を取りに行く必要があるか（運搬中・取りに行っている人の分を引く）
      const needAll = broken.reduce((n, s) => n + s.need - s.parts, 0) - shiros.reduce((n, o) => n + (o.part || (o.ai?.st === 'fetch' ? this.partCap(o) : 0)), 0);
      if (A.st === 'fetch' && A.goal) { if (Math.hypot(A.goal.x - h.x, A.goal.z - h.z) < 2.2) { this.takePart(h); A.st = 'idle'; A.path = null; return; } if (A.path) return; }
      if (needAll > 0) {
        const open = this.boxes.filter(b => !this.avoid(b.x, b.z)); if (!open.length) { if (!A.path) this.wander(h); return; }
        const b = open.map(b => [Math.hypot(b.x - h.x, b.z - h.z) * (this.dark && this.districtAt(b.x, b.z) === this.dark.i ? 2 : 1) /* 停電中の部品箱は後回し */ * (.85 + ((h.cid * 5 + this.boxes.indexOf(b)) % 4) * .1), b]).sort((a, b) => a[0] - b[0])[0][1];
        if (Math.hypot(b.x - h.x, b.z - h.z) < 2.2) { this.takePart(h); return; }
        this.goTo(h, b.x, b.z, 'fetch'); A.goal = b; return;
      }
      // 手が空いている：バイト・ゴーグルの買い物（shop.aiIdle）、作業中の障害の見張りか、街を歩く
      if (this.shop.aiIdle(h)) return;
      if ((A.st === 'guard' || A.st === 'wander') && this.elapsed - A.pathT < 25) return;
      const w = broken.filter(s => s.worker && this.elapsed - s.workT < 2);
      if (w.length && R() < .6) { const s = w[Math.floor(R() * w.length)]; const a = R() * 6.28; this.goTo(h, s.x + Math.cos(a) * 5, s.z + Math.sin(a) * 5, 'guard'); return; }
      this.wander(h); return;
    }
    // ---- クロ ----
    // 手配中：警察から離れる（走って60〜90m、手配地点の反対側へ）
    { const hs = this.police.info(h); if (hs && hs.stars > 0 && !(h.role === 'kuro' && this.sudden)) { /* サドンデスのクロは最後の機会なので、警察より最終バスを優先 */ if (A.st === 'evade' && A.path && this.elapsed - A.pathT < 8) return; const ux = hs.x ?? h.x, uz = hs.z ?? h.z; let ax = h.x - ux, az = h.z - uz; const l = Math.hypot(ax, az); if (l < 1) { const a = R() * 6.28; ax = Math.cos(a); az = Math.sin(a); } else { ax /= l; az /= l; } const k = 60 + R() * 30; if (h.inCar) this.driveTo(h, h.x + ax * k * 2, h.z + az * k * 2, 'evade'); else this.goTo(h, h.x + ax * k + (R() - .5) * 40, h.z + az * k + (R() - .5) * 40, 'evade', true); return; } }
    if (h.inCar && A.st === 'evade' && A.path) return;
    const g = h.grudge;
    if (!h.grudgeDone && !this.sudden && g && !g.dead && !g.gone) {
      const d = Math.hypot(g.x - h.x, g.z - h.z);
      if (A.st === 'sab' && A.goal) { if (Math.hypot(A.goal.x - h.x, A.goal.z - h.z) < 2.5) { this.aiSab(h, A.goal); A.st = 'idle'; A.path = null; } else if (A.path) return; }
      if (d > 120 && R() < .04) { const s = this.sites.find(s => (!s.broken || s.parts > 0) && this.elapsed - (s.sabT ?? -1e9) > T.repair.sabCd && !(s.worker && this.elapsed - s.workT < 1) && Math.hypot(s.x - h.x, s.z - h.z) < 100); if (s && !this.stealth.witnesses(s.x, s.z, h, named).named.length) { this.goTo(h, s.x, s.z, 'sab'); A.goal = s; return; } }
      // 車：遠ければ近くの車に乗って近づき、道路沿いにいる相手なら体当たり
      if (h.inCar) {
        if (A.st === 'getaway') { if (A.path) return; this.aiExitCar(h); return; }
        if (A.st === 'ram') { if (d > 45 || g.inCar || (this.check && this.districtAt(g.x, g.z) === this.check.i)) { A.st = 'idle'; } else return; } /* 相手が検問の地区に入ったら体当たりをやめる */
        if (d < 30) {
          const w = this.stealth.witnesses(g.x, g.z, h, named.filter(o => o !== g));
          if (!g.inCar && !(this.check && this.districtAt(g.x, g.z) === this.check.i) && this.nearRoad(g.x, g.z) && w.named.length === 0 && (w.mobs.length <= 2 || A.patience > 80) && A.patience > 20) { A.st = 'ram'; A.path = null; return; }
          this.aiExitCar(h); return;
        }
        if (A.st !== 'drive-stalk' || !A.path || this.elapsed - A.pathT > 4) this.driveTo(h, g.x, g.z, 'drive-stalk');
        return;
      }
      if (d > T.car.aiTakeDist && A.st !== 'strike' && this.elapsed > T.car.aiFrom && h.cid % 2 === 0 && this.elapsed > (A.noCarUntil || 0)) { // 車を使うのは半分のクロ（キャラ番号が偶数）
        if (A.st === 'tocar' && A.car && A.car !== this.player.car && !A.car.npc && (A.car.ai || A.car.parked)) { if (Math.hypot(A.car.rx - h.x, A.car.rz - h.z) < 3.5) { this.aiEnterCar(h, A.car); this.driveTo(h, g.x, g.z, 'drive-stalk'); return; } if (A.path && this.elapsed - A.pathT < 8) return; }
        const c = this.freeCarNear(h.x, h.z, 35); if (c) { this.goTo(h, c.rx, c.rz, 'tocar', true); A.car = c; return; }
      }
      if (A.st === 'strike') { if (d > 6 || (this.check && this.districtAt(g.x, g.z) === this.check.i && A.patience < T.events.checkPatience)) A.st = 'stalk'; else return; } /* 刺しに行く途中で検問が始まった・相手が検問の地区に入ったら、いったん様子見に戻る */
      A.patience += T.ai.decide * (Math.hypot(h.x - this.player.x, h.z - this.player.z) > 200 ? 3 : 1); // 遠くでは考える間隔が3倍
      if (d < T.ai.stalkDist + 4) {
        // 見ている人が少ない瞬間を狙う
        const w = this.stealth.witnesses(h.x, h.z, h, named.filter(o => o !== g)); const allow = T.ai.killMaxWitness + (A.patience > 100 ? 99 : A.patience > 55 ? 6 : A.patience > 25 ? 3 : 0);
        const inCheck = this.check && this.districtAt(g.x, g.z) === this.check.i && A.patience < T.events.checkPatience; /* 検問中の地区では、よほど待たされない限り手を出さない */
        if (!inCheck && w.named.length <= (A.patience > 110 ? 1 : 0) && w.mobs.length <= allow && (!g.isPlayer || this.R() < .6)) { A.st = 'strike'; A.path = null; return; }
      }
      if (A.st !== 'stalk' || !A.path || this.elapsed - A.pathT > (d < 60 ? 1.2 : 2.5)) this.goTo(h, g.x, g.z, 'stalk', d > 120);
      return;
    }
    // 獲物を仕留めた：現場を離れ、バスの時間に駅へ
    const bc = this.busCountdown(); const B = this.bus;
    if (h.grudgeDone || this.sudden) {
      const dx = B.x + B.dx * 3.6 + B.dz * 1.6, dz = B.z + B.dz * 3.6 - B.dx * 1.6; const d = Math.hypot(dx - h.x, dz - h.z);
      /* 懸賞で拳銃が買えるなら、バスの前に店で拳銃を買う（見張りのシロと戦うため。店の記録に服の色が残る危険はある） */
      if (!this.sudden && !h.inCar && !h.hasGun && (h.money || 0) >= T.shop.price.gun) { let sp = null, sd = T.shop.aiDetour; for (const s of this.shop.shops) { if (this.avoid(s.x, s.z)) continue; /* 封鎖中・予告中の地区の店には行かない */ const q = Math.hypot(s.x - h.x, s.z - h.z); if (q < sd) { sd = q; sp = s; } } if (sp) { if (A.st !== 'shop' || !A.path) this.goTo(h, sp.x, sp.z, 'shop', sd > 40); return; } }
      if (h.inCar) { if (d < 35) { this.aiExitCar(h); return; } if (A.st !== 'drive-bus' || !A.path) this.driveTo(h, dx - B.dx * 25, dz - B.dz * 25, 'drive-bus'); return; }
      if (d > 160 && A.st !== 'bus' && this.elapsed > (A.noCarUntil || 0)) { const c = this.freeCarNear(h.x, h.z, 35); if (c) { if (Math.hypot(c.rx - h.x, c.rz - h.z) < 3.5) { this.aiEnterCar(h, c); return; } if (A.st !== 'tocar' || !A.path) { this.goTo(h, c.rx, c.rz, 'tocar', true); A.car = c; } return; } }
      const gd = this.busGuard();
      if (B.state === 'wait' && d < 4.5 && !B.seat && !gd) { this.board(h); return; }
      if (gd && this.sudden && d < 25 && (h.hasGun || h.hasKnife)) { A.st = 'fight'; A.foe = gd; if (h.hasGun && h.ammo > 0) h.weapon = 'gun'; else h.weapon = 'knife'; A.path = null; return; }
      if (B.state === 'wait' || B.state === 'arrive' || bc.t < 30) { if (A.st !== 'bus' || !A.path) this.goTo(h, B.x + B.dx * 3.6 + B.dz * 2.6, B.z + B.dz * 3.6 - B.dx * 2.6, 'bus', d > 40); return; }
      // 次の便まで駅前の人混みに紛れて待つ
      if (A.st === 'station' && A.path) return;
      const [x, z] = d > 70 ? [B.x + (R() - .5) * 50, B.z + (R() - .5) * 50] : this.nav.randomPoint(R, B.x, B.z, 45);
      this.goTo(h, x, z, 'station', d > 150); return;
    }
    if (h.inCar) { this.aiExitCar(h); return; }
    // 修理済みの障害をこっそり壊し直す
    if (R() < .12) { const s = this.sites.find(s => (!s.broken || s.parts > 0) && this.elapsed - (s.sabT ?? -1e9) > T.repair.sabCd && !(s.worker && this.elapsed - s.workT < 1) && Math.hypot(s.x - h.x, s.z - h.z) < 150); if (s) { const w = this.stealth.witnesses(s.x, s.z, h, named); if (!w.named.length) { this.goTo(h, s.x, s.z, 'sab'); A.goal = s; return; } } }
    if (A.st === 'sab' && A.goal && Math.hypot(A.goal.x - h.x, A.goal.z - h.z) < 2.5) { this.aiSab(h, A.goal); A.st = 'idle'; A.path = null; return; }
    if (A.st === 'leave' && !A.path) { const a = R() * 6.28; this.goTo(h, h.x + Math.cos(a) * 70, h.z + Math.sin(a) * 70, 'wander'); return; }
    if (!A.path) this.wander(h);
  }
  // ---- クロAIの車 ----
  freeCarNear(x, z, r) { let best = null, bd = r; for (const c of this.traffic.cars) { if (c.hidden || c.mission || c.npc || c.type === 'bus' || c.type === 'truck' || c === this.player.car || !(c.ai || c.parked)) continue; const d = Math.hypot(c.rx - x, c.rz - z); if (d < bd) { bd = d; best = c; } } return best; }
  aiEnterCar(h, c) {
    h.ai.blockedTime = 0; this.stats.carTake++; c.ai = false; c.parked = false; c.npc = h; c.x = c.rx; c.z = c.rz; c.h = c.rh; c.v = 0; h.inCar = c; h.root.visible = false; h.part = false;
    // 名前付きキャラに見られたら車の強奪として手配（通行人だけなら、乗り捨てられた車に乗ったと見なす）
    const w = this.stealth.witnesses(c.rx, c.rz, h, this.all.filter(o => !o.dead && !o.gone)); if (w.named.length) { this.police.add(h, T.heat.carjack, c.rx, c.rz); this.witness({ mobs: [], named: w.named }, h, 'carjack', c.rx, c.rz); }
  }
  aiExitCar(h, safeExit = null) {
    const c = h.inCar; if (!c) return; c.v = 0; c.brake = 0; c.npc = null; c.parked = true; h.inCar = null; h.root.visible = true;
    const exit = safeExit ?? findExit(c, this.traffic.cars, this.world);
    h.x = exit?.x ?? c.x; h.z = exit?.z ?? c.z; h.speed = 0;
    h.h = c.h; h.ai.path = null;
  }
  driveTo(h, x, z, st) { const A = h.ai, c = h.inCar; A.path = this.dnav.path(c.x, c.z, x, z); A.pi = 0; const P = A.path; while (A.pi < P.length - 1 && Math.hypot(P[A.pi + 1][0] - c.x, P[A.pi + 1][1] - c.z) < Math.hypot(P[A.pi + 1][0] - P[A.pi][0], P[A.pi + 1][1] - P[A.pi][1]) + 1) A.pi++; A.st = st; A.dest = [x, z]; A.pathT = this.elapsed; A.bestD = 1e9; A.dT = 0; }
  nearRoad(x, z) { const W = this.world; if (W.road(x, z) > .3) return true; for (let a = 0; a < 6.28; a += 1.57) if (W.road(x + Math.cos(a) * 4, z + Math.sin(a) * 4) > .5) return true; return false; }
  // 運転：経路の点をたどる（体当たり中は相手へまっすぐ）
  aiDrive(h, dt) {
    if (dt <= 0) return;
    const c = h.inCar, A = h.ai, far = Math.hypot(c.x - this.player.x, c.z - this.player.z) > 200; let tx = null, tz = null, vmax = T.car.aiSpeed;
    const g = h.grudge;
    if (A.st === 'ram' && g && !g.dead && !g.gone && !g.inCar) { tx = g.x; tz = g.z; vmax = T.car.aiRam; }
    else if (A.path && A.path[A.pi]) { tx = A.path[A.pi][0]; tz = A.path[A.pi][1]; if (Math.hypot(tx - c.x, tz - c.z) < 5) A.pi++; if (A.pi >= A.path.length - 1 && Math.hypot(A.dest[0] - c.x, A.dest[1] - c.z) < 12) vmax = 4; }
    let want = c.h; if (tx != null) want = Math.atan2(tx - c.x, tz - c.z); const dh = wrapH(want - c.h);
    const previousHeading = c.h;
    // Slow before the turn, while the next segment is still ahead.
    if (A.st !== 'ram' && A.path?.[A.pi + 1] && tx != null) {
      const [nx,nz] = A.path[A.pi + 1];
      const bend = Math.abs(wrapH(Math.atan2(nx-tx,nz-tz) - want));
      if (bend > .45 && Math.hypot(tx-c.x,tz-c.z) < T.driving.cornerLookahead) vmax = Math.min(vmax, 7);
    }
    const rate = 1.6 * Math.min(1, .35 + Math.abs(c.v) / 8); c.h += Math.max(-rate * dt, Math.min(rate * dt, dh));
    const gap = this.traffic.ahead(c, []);
    const target = tx == null ? 0 : Math.min(vmax, Math.abs(dh) > .9 ? 4 : Math.abs(dh) > .45 ? 7 : vmax, Math.max(0, (gap - 2.5) * .9));
    c.v += Math.max(-9 * dt, Math.min(4 * dt, target - c.v)); c.brake = target < c.v - .3 ? 1 : 0;
    const clear = advanceNPC(c, dt, this.traffic, this.world, h.col, previousHeading);
    A.blockedTime = tx != null && (!clear || (gap <= 2.6 && c.v < .2)) ? (A.blockedTime || 0) + dt : 0;
    if (A.blockedTime >= T.driving.blockedSeconds) {
      const exit = findExit(c, this.traffic.cars, this.world);
      if (exit) { this.aiExitCar(h, exit); A.noCarUntil = this.elapsed + T.car.aiRetry; return; } // 渋滞で降りたら、しばらくは歩く（乗り降りの繰り返しを防ぐ）
      A.blockedTime = 0;
    }
    c.rx = c.x; c.rz = c.z; c.rh = c.h; h.x = c.x; h.z = c.z; h.h = c.h; h.speed = c.v;
    if (c.v > 6 && !far) this.crowd.scare(c.x + Math.sin(c.h) * 6, c.z + Math.cos(c.h) * 6, 5, 2);
    // 体当たり：はねたら走り去る
    if (A.st === 'ram' && g && !g.dead && Math.hypot(g.x - c.x, g.z - c.z) < c.len / 2 + .6 && c.v > T.car.minSpeed) {
      this.combat.damage(g, c.v * T.car.dmgPerMps, h, { weapon: 'car', car: c }); this.combat.bleed(g.x, .8, g.z, Math.sin(c.h), Math.cos(c.h), 10); g.x += Math.sin(c.h) * 1.5; g.z += Math.cos(c.h) * 1.5;
      const a = this.R() * 6.28; const [x, z] = this.openPoint(c.x + Math.sin(c.h) * 80, c.z + Math.cos(c.h) * 80, 50); this.driveTo(h, x, z, 'getaway');
    }
  }
  aiSab(h, s) { if (s.worker && s.worker !== h && this.elapsed - s.workT < 1) return; if (this.elapsed - (s.sabT ?? -1e9) <= T.repair.sabCd) return; /* 壊したばかりの障害は続けて壊さない（「再び故障」「部品が壊された」が続けて出て、同じ妨害が2回に見えた） */ if (!s.broken || s.parts > 0) { this.sabotage(s, h); s.sabT = this.elapsed; } }
  /* シロAIの反応：タレコミと停電を聞いて動く。反応して動いたら true */
  shiroReact(h) {
    const A = h.ai, E = T.events, I = T.ai;
    if (A.st === 'repair' || h.inCar) return false;
    /* 1) タレコミの色の服を着た人が近くにいたら距離をとり、誰がどこで着ていたかを覚える（会議で話す） */
    const cws = this.tips.filter(tp => tp.cw && this.elapsed - tp.t < E.tipKeep).map(tp => tp.cw);
    const o = cws.length && this.all.find(o => o !== h && !o.dead && !o.gone && !o.ghost && cws.includes(o.cw) && Math.hypot(o.x - h.x, o.z - h.z) < I.tipWary && this.stealth.los(h.x, h.z, 1.6, o.x, o.z, 1.2));
    if (o) {
      if (!h.mem.some(m => m.what === 'tipcolor' && m.who === o && m.cw === o.cw)) {
        h.mem.push({ t: this.elapsed, what: 'tipcolor', who: o, cw: o.cw, x: o.x, z: o.z, zone: this.zone(o.x, o.z) });
        const P = this.player; if (Math.hypot(h.x - P.x, h.z - P.z) < I.tipShoutR && this.elapsed - (h.shoutT || -99) > I.tipShoutCd) { h.shoutT = this.elapsed; this.feed(`${h.s}「……${o === P ? 'あなた' : o.s}、${o.cw}の服だ」（距離をとった）`, ''); }
      }
      if (!h.part && this.elapsed - (A.waryT ?? -99) > I.waryCd && (A.st !== 'wary' || !A.path)) { let ax = h.x - o.x, az = h.z - o.z; const l = Math.hypot(ax, az) || 1; const fx = h.x + ax / l * I.tipAway, fz = h.z + az / l * I.tipAway; if (!this.avoid(fx, fz)) { this.goTo(h, fx, fz, 'wary'); A.waryT = this.elapsed; } }
      if (A.st === 'wary' && A.path) return true; /* 部品を運んでいる人は急ぐ。離れるのは20秒に1回まで（修理が止まらないように）。離れないときは下の反応も見る */
    }
    else if (A.st === 'wary' && A.path && this.elapsed - A.waryT < I.waryT) return true;
    /* 2) 停電中の地区：武器を持たない人は出ていく（部品を取りに行く・運ぶ途中の人は用を済ませる） */
    if (this.dark && !h.hasGun && !h.part && A.st !== 'fetch' && A.st !== 'go-site' && this.districtAt(h.x, h.z) === this.dark.i) {
      if (A.st !== 'leave-dark' || !A.path) { for (let t = 0; t < 20; t++) { const p = this.nav.randomPoint(this.R, h.x, h.z, I.darkLeaveR + t * I.darkLeaveStep); if (this.avoid(p[0], p[1]) || this.districtAt(p[0], p[1]) === this.dark.i) continue; this.goTo(h, p[0], p[1], 'leave-dark'); break; } }
      return A.st === 'leave-dark';
    }
    /* 3) 居場所のタレコミ：銃を持つシロは、手が空いていれば見回りに行く */
    const lt = this.tips.filter(tp => tp.zone && tp.x != null && this.elapsed - tp.t < I.patrolKeep).pop();
    if (lt && h.hasGun && !h.part && ['wander', 'guard', 'idle', 'patrol'].includes(A.st) && Math.hypot(lt.x - h.x, lt.z - h.z) < I.patrolTip && !this.avoid(lt.x, lt.z)) {
      if (A.patrolTip === lt) return A.st === 'patrol' && !!A.path;
      A.patrolTip = lt; this.goTo(h, lt.x, lt.z, 'patrol', true); return true;
    }
    return false;
  }
  wander(h) { const [x, z] = this.openPoint(h.x * .6, h.z * .6, 160); this.goTo(h, x, z, 'wander'); }

  // ---- 勝敗 ----
  winCheck() {
    if (this.ended) return;
    this.modkit.revertCheck(); /* 操っているクロがいなくなれば、書き換えは元に戻る */
    const kAct = this.all.filter(h => (h.role === 'kuro' || (h.mod && T.mod.parityCount)) && !h.dead && !h.gone).length, esc2 = this.escaped.length; /* 書き換えられたアンドロイドはシロから外す。クロの側に足すかは T.mod.parityCount */
    const sAlive = this.all.filter(h => h.role === 'shiro' && !h.mod && !h.dead && !h.gone).length;
    if (this.sites.every(s => !s.broken)) return this.endGame('shiro', '障害4か所をすべて修理した');
    if (kAct === 0) return this.endGame(esc2 >= 2 ? 'kuro' : 'shiro', esc2 >= 2 ? 'クロが逃げ切った' : esc2 ? `バスで逃げたクロは${esc2}人だけ（勝つには2人）。残りのクロは全員排除した` : 'クロを全員排除した'); /* 1人逃げた直後に「全員排除」と出ると矛盾して見える */
    if (esc2 >= 2) return this.endGame('kuro', 'クロが2人、深夜バスで逃げ切った');
    if (sAlive < kAct * T.match.parity) return this.endGame('kuro', 'シロが減りすぎた'); /* シロがクロより少なくなったら（同数ではまだ続く。2026-12-21 kawa さんの判断で「以下」から変更） */
    if (this.sudden && this.escaped.some(h => h.escT === undefined)) { }
  }
  endGame(win, reason) {
    if (this.ended) return; this.ended = true; const P = this.player; this.shop.close();
    let mine; if (win === 'kuro-escape') { mine = true; win = 'kuro'; } else if (win == null) { mine = false; } else mine = (P.role === win) && !(P.role === 'kuro' && (P.dead || P.gone));
    if (this.sudden && win === 'kuro' && this.escaped.length) reason = '最終バスにクロが乗った';
    const st = (h) => h.gone === 'escaped' ? '逃亡' : h.gone === 'arrested' ? '連行' : h.dead ? '死亡' : '生存';
    /* 真相：誰が・どこで・何で。クロには獲物と、仕留めたか（推理の答え合わせ） */
    const WSHORT = { gang: '取り立て屋', knife: '刃物', gun: '銃', fist: '素手', car: '車', police: '警備ロボ', closure: '封鎖', unknown: '不明' };
    const how = (h) => { const k = this.kills.find(k => k.v === h); const by = h.killer?.s || (h.killWeapon === 'closure' ? '封鎖' : h.killWeapon === 'police' ? '警備ロボ' : '不明'); return k ? `${esc(by)}<small>${esc(k.zone)}・${WSHORT[k.weapon] || '不明'}・${fmt(k.t)}</small>` : esc(by); };
    const rows = this.all.map(h => `<tr class="${h.role}"><td><i style="background:${cssHex(h.def.jacket)}"></i>${esc(h.name)}${h.isPlayer ? '（あなた）' : ''}${h.role === 'kuro' && h.grudge ? `<small>獲物：${esc(h.grudge.s)}${h.motive ? '（' + esc(h.motive[0]) + '）' : ''}${h.grudgeDone ? ' ✓' : h.grudgeLost === 'arrested' ? '　→ 連行された（晴れず）' : h.grudgeLost ? '　→ 他の原因で倒れた（晴れず）' : ''}</small>` : ''}</td><td>${h.role === 'kuro' ? 'クロ' : 'シロ'}</td><td>${st(h)}</td><td>${h.dead ? how(h) : ''}</td></tr>`).join('');
    /* 陣営は勝ったのに自分は負け、の理由を書く（「敗北／クロが逃げ切った」だけだと矛盾して見える） */
    if (!mine && win === P.role && P.role === 'kuro' && (P.dead || P.gone)) reason += P.gone === 'arrested' ? '。ただ、あなたは連行されていた' : '。ただ、あなたは倒れていた';
    const el = $('#result'); el.className = mine ? 'win' : 'lose';
    el.innerHTML = `<div class="card"><div class="rs-big">${mine ? '勝利' : '敗北'}</div><div class="rs-why">${esc(win ? (win === 'kuro' ? 'クロの勝ち　' : 'シロの勝ち　') : '')}${esc(reason)}</div>
      <table><tr><th>名前</th><th>正体</th><th>結果</th><th>倒した者</th></tr>${rows}</table>
      <div class="rs-btns"><button id="rsAgain">もう一度</button><button id="rsTitle">タイトルへ</button></div></div>`;
    setTimeout(() => { el.hidden = false; $('#rsAgain').onclick = () => { el.hidden = true; this.start(this.lastSel); }; $('#rsTitle').onclick = () => { el.hidden = true; this.toTitle(); }; }, P.dead ? 1800 : 900);
    this.fx.banner(mine ? '勝利' : '敗北', reason, mine ? 'win' : 'lose');
  }
  toTitle() { this.shop.close(); this.gang.hide(); this.clearGhost(); this.active = false; this.arrest.reset(); for (const w of this.walls) w.count = 0; $("#ghud").hidden = true; for (const h of this.npcs) h.root.visible = false; this.police.reset(); this.cleanup(); this.onTitle?.(); }

  // ---- 緊急会議 ----
  startMeeting(by, body) {
    if (this.meeting || this.ended) return; this.meetCd = T.match.meetingCooldown; this.meetingFacts = null; this.shop.close(); /* 会議の画面にショップが重ならないように */
    if (body) body.reported = true;
    const alive = this.all.filter(h => !h.dead && !h.gone);
    // 発言を作る
    const lines = []; const score = new Map(alive.map(h => [h, 0]));
    const add = (h, n) => { if (score.has(h)) score.set(h, score.get(h) + n); };
    /* 先に検視・アリバイを作り、そこで話す人には「何も見てない」を言わせない（同じ人の発言が食い違わないように） */
    this.owned = null; const alib = []; if (body) this.alibiLines(body, alive, alib, add);
    const talks = new Set(alib.map(([h]) => h).filter(Boolean)); const acc = [], filler = new Set(); /* 「見た！」と名指しされた人は、そのすぐ後に言い返す。filler＝中身のない一言（言い返すときに消してよいもの） */
    for (const h of alive) {
      if (h.isPlayer) continue;
      const strong = h.mem.filter(m => m.who && m.who.def && !m.who.dead && !m.who.gone && ['kill', 'stab', 'shot', 'melee', 'sabotage', 'car', 'buzz', 'bomb', 'bm'].includes(m.what)).filter((m, i, a) => !a.slice(i + 1).some(o => o.who === m.who && ((o.victim || null) === (m.victim || null) || (!m.victim && o.what === 'kill' && o.t - m.t < 30)) && (o.what === m.what || o.what === 'kill'))).slice(-2); /* 同じ相手の同じ出来事は1回だけ話す（刺す→殺すなら殺すを残す。相手の分からない「撃つ」のすぐ後に「〇〇を殺す」を見たなら、殺すだけ） */
      const w = h.skill === 'social' ? 2 : 1;
      if (h.role === 'kuro') {
        const m = strong.find(m => m.who.role === 'shiro');
        if (m) { const vic = m.victim?.s && m.victim !== h ? m.victim.s + 'を' : (m.what === 'stab' || m.what === 'melee' ? '誰かを' : ''); const again = m.told ? speak(h, 're') : ''; m.told = true; lines.push([h, again + this.sawLine(h, m, vic)]); /* 告発の言い方は、クロもシロも同じ関数で作る（語尾で正体がばれないように） */ acc.push([lines.at(-1), m.who, h]); add(m.who, 3 * w); }
        else if (talks.has(h)) { /* アリバイで話す */ }
        else if (this.R() < .3) { const t = alive.filter(o => o.role === 'shiro' && o !== h); const v = t[Math.floor(this.R() * t.length)]; if (v) { lines.push([h, (pick(h.def.sus, this.R) || '{v}の動きが怪しかった').replace('{v}', v.s)]); add(v, 1 * w); } }
        else if (this.R() < .5) { lines.push([h, pick(h.def.none, this.R) || '何も見てない']); filler.add(lines.at(-1)); }
      } else if (strong.length) { for (const m of strong) { const vic = m.victim?.s && m.victim !== h ? m.victim.s + 'を' : (m.what === 'stab' || m.what === 'melee' ? '誰かを' : ''); const again = m.told ? speak(h, 're') : ''; m.told = true; /* 同じ目撃を次の会議で新しい話のように繰り返さない */ if (m.selfDef) { lines.push([h, `${again}${m.who.s}が${m.zone}で${vic}倒すのを見た。でも先に襲われてた。身を守ったんだと思う`]); add(m.who, T.vote.selfDefSeen * w); if (m.victim && !m.victim.dead) add(m.victim, 3 * w); continue; } /* 正当防衛は、見ていた人が事情も話す（殺人と同じ重さで疑わない） */ lines.push([h, again + this.sawLine(h, m, vic)]); acc.push([lines.at(-1), m.who, h]); add(m.who, 3 * w); } }
      else if (h.mem.some(m => m.what === 'tipcolor' && !m.who.dead && !m.who.gone && m.who !== h)) { /* タレコミの色の服を着ていた人を覚えている。今は着替えていれば強い手がかり */
        const m = h.mem.filter(m => m.what === 'tipcolor' && !m.who.dead && !m.who.gone && m.who !== h).sort((a, b) => (b.who.cw !== b.cw) - (a.who.cw !== a.cw) || b.t - a.t)[0]; const ch = m.who.cw !== m.cw;
        lines.push([h, `${m.told ? speak(h, 're') : ''}タレコミの「${m.cw}の服」、${m.zone}で${m.who.s}が着てた${ch ? `。今は${m.who.cw}の服に着替えてる` : ''}`]); m.told = true; add(m.who, ch ? T.ai.tipChanged : T.ai.tipSeen); }
      else if (talks.has(h)) { /* アリバイで話す */ }
      else if (this.R() < .2) { /* シロも根拠の薄い疑いを口にする（「怪しかった」と言うのがクロだけにならないように） */
        const t = alive.filter(o => o !== h && !o.isPlayer); const v = t[Math.floor(this.R() * t.length)]; if (v) { lines.push([h, (pick(h.def.sus, this.R) || '{v}が一人でうろうろしてた').replace('{v}', v.s)]); add(v, .5 * w); } }
      else if (this.R() < .3) { lines.push([h, pick(h.def.none, this.R) || '何も見てない']); /* 「修理してた」はシロしか言わず正体がばれるので、クロと同じ言い方だけにする */ filler.add(lines.at(-1)); }
    }
    /* 名指しされた人の言い返し：告発のすぐ後に入れ、その人の中身のない一言（「何も見てない」など）は消す。クロもシロも同じ言い方・同じ点数なので、言い返しだけでは見分けられない */
    for (const [line, who, by] of acc) {
      if (who.isPlayer || who.dead || who.gone || who === this.owned /* 自分が倒したと認めた人は、言い返さない */ || acc.some(a => a[1] === who && a[0] !== line && lines.indexOf(a[0]) < lines.indexOf(line))) continue;
      for (let i = lines.length - 1; i >= 0; i--) if (lines[i][0] === who && filler.has(lines[i])) lines.splice(i, 1); /* 消すのは中身のない一言だけ（タレコミの色・正当防衛・怪しい人の話など、点数に効く発言は残す） */
      lines.splice(lines.indexOf(line) + 1, 0, [who, (pick(who.def?.deny, this.R) || '違う、私じゃない。{v}の見間違いだ').replace('{v}', by.s)]); add(who, T.alibi.denySelf); add(by, T.alibi.denyBack); /* 言い返すと、自分への疑いが少し下がり、相手に少し向く（告発の +3 に比べて小さく） */
    }
    lines.push(...alib); this.linkLines(alive, lines, add);
    // 群衆の目撃情報（服の色）
    const det = alive.some(h => h.skill === 'detect' && h.role === 'shiro');
    const recent = []; /* 連行されて正体が分かった人の古い目撃は出さない（似た色の服の人が疑われ続けないように） 同じ場所・同じ色・同じ行為の目撃は1行にまとめる（同じ事件が「12人」「5人」と2行に分かれないように） */
    for (const l of this.log.filter(l => this.elapsed - l.t < 150 && l.actor?.gone !== 'arrested' && (['kill', 'shot', 'stab'].includes(l.what) || l.car))) { const d = recent.find(o => o.zone === l.zone && o.cw === l.cw && o.car === l.car && o.what === l.what && Math.abs(o.t - l.t) < T.vote.witnessMergeT); if (d) { d.n = Math.max(d.n, l.n); d.t = Math.max(d.t, l.t); recent.splice(recent.indexOf(d), 1); recent.push(d); /* 新しい目撃が入った組は後ろへ（新しい順に残す） */ } else recent.push({ ...l }); }
    recent.splice(0, Math.max(0, recent.length - (det ? 3 : 2)));
    // 通行人の証言は色だけ。見間違いもある（似た色にも少し疑いが向く）
    for (const l of recent) { if (l.car) { lines.push([null, `目撃情報（${ago(this.elapsed - l.t)}${this.elapsed - l.t < 50 ? '' : '前'}）：${l.zone}で「${l.car}」が人を${l.what === 'kill' ? 'はねて' : 'ひっかけて'}走り去った（通行人${l.n}人）。運転手の顔は見えなかった`]); continue; } lines.push([null, `目撃情報（${ago(this.elapsed - l.t)}${this.elapsed - l.t < 50 ? '' : '前'}）：${l.zone}で「${l.cw}っぽい服」の人物が${VERB[l.what]}のを、通行人${l.n}人が見ていた`]); for (const h of alive) { if (h.cw === l.cw) add(h, l.n >= 5 ? 1.6 : 1.1); else if ((LOOKALIKE[l.cw] || []).includes(h.cw)) add(h, .5); } }
    for (const tp of this.tips.filter(tp => tp.cw && this.elapsed - tp.t < T.events.tipKeep).slice(-2)) { lines.push([null, `タレコミ（${ago(this.elapsed - tp.t)}${this.elapsed - tp.t < 50 ? '' : '前'}）：獲物を狙う者の1人は「${tp.cw}の服」を着ていた`]); for (const h of alive) if (h.cw === tp.cw) add(h, T.events.tipScore); }
    for (const l of this.shop.meetingLines(alive, add, ago, score)) lines.push(l); for (const l of this.gang.meetingLines(alive, add)) lines.push(l); for (const l of this.items.meetingLines(ago)) lines.push(l); /* 防犯ブザーの記録 */ /* 金庫の分け前 */ /* 店の記録と、識別ゴーグルの証言 */
    if (!lines.length) lines.push([null, '誰も、何も見ていない。']);
    const reason = body ? `${by.s}が${body.v.s}の遺体を発見（${this.zone(body.x, body.z)}）` : `${by.s}が緊急ボタンを押した`;
    this.modkit.glitch(lines); /* 書き換えられたアンドロイドの発言のノイズ */
    const mt = T.match.meetingTime + Math.min(T.vote.longMax, Math.max(0, lines.length - T.vote.longFrom) * T.vote.longPer); /* 発言が多い会議は、読む時間を延ばす（1行1秒を切らないように） */
    this.meeting = { t: mt, tot: mt, lines, shown: 0, lineT: .6, votes: new Map(), score, alive, phase: 'talk', reason, my: undefined };
    this.sound.ui('alarm'); this.renderMeeting(true);
    if (by.isPlayer === false && body) this.feed(`${by.s}が遺体を通報した`, 'warn');
  }
  // 遺体の検視と、事件のころの居場所（アリバイ）・現場近くの目撃。クロは嘘のアリバイを言い、仲間がかばうことがある。
  // 嘘は「現場近くで見かけた」という本当の目撃と食い違う。AIもその食い違いで疑いを強める（プレイヤーも同じ材料で推理できる）
  alibiLines(body, alive, lines, add) {
    const k = this.kills.find(k => k.v === body.v); if (!k) return;
    lines.push([null, `検視：${body.v.s}の死因は${WOUND[k.weapon] || WOUND.unknown}。亡くなってから${ago(this.elapsed - k.t)}`]);
    const killer = k.killer && k.killer.def ? k.killer : null;
    /* 警察・封鎖による死は事件ではない：アリバイを聞いても意味がないので、事情だけ伝える（犯人がいるように見せない） */
    if (!killer && (k.weapon === 'police' || k.weapon === 'closure')) { lines.push([null, k.weapon === 'police' ? `${body.v.s}は手配されていて、警備ロボに撃たれた。誰かに殺されたわけではない` : `${body.v.s}は封鎖された${k.zone}に取り残された。誰かに殺されたわけではない`]); this.meetingFacts = { zone: k.zone, weapon: k.weapon, said: new Map() }; return; }
    const at = new Map(k.snap.map(s => [s.h, s]));
    const kPos = killer && at.get(killer);
    const talkers = alive.filter(h => !h.isPlayer && at.has(h)).map(h => ({ h, s: at.get(h), d: Math.hypot(at.get(h).x - k.x, at.get(h).z - k.z) }));
    /* 現場近くで犯人を見かけた（殺す瞬間は見ていない）。シロは正直に言う。クロは仲間をかばって黙る */
    let sighted = false; const placedBy = new Map(); /* 現場の近くにいたと話された人 → 話した人（プレイヤーの嘘を指摘するため） */
    if (killer && kPos && !killer.dead && !killer.gone) for (const o of talkers) {
      if (o.h === killer || (o.h.role === 'kuro' && killer.role === 'kuro')) continue;
      if (o.h.mem.some(m => m.who === killer && m.what === 'kill' && Math.abs(m.t - k.t) < 3)) continue; /* 殺す瞬間を見た人は別に言う */
      if (Math.hypot(o.s.x - kPos.x, o.s.z - kPos.z) > 22 || !this.stealth.los(o.s.x, o.s.z, 1.6, kPos.x, kPos.z, 1.2)) continue; /* 建物越しには見えない */
      lines.push([o.h, speak(o.h, 'saw', { p: o.s.zone === kPos.zone ? kPos.zone + 'で' : o.s.zone + 'の近くで', v: killer.s }) + (kPos.car ? '（車に乗っていた）' : '')]); add(killer, 1.2); sighted = true; o.done = true; if (!placedBy.has(killer)) placedBy.set(killer, o.h);
    }
    /* 小森（ハッキング）が防犯カメラを調べる：現場から50m以内に映っていた人。クロの小森は仲間を映像から外す（他の証言と食い違う）。停電中はカメラが止まっている */
    /* 検問中の地区での事件：警察は服の色を見間違えない（通行人の目撃より確か） */
    if (k.check && killer) { lines.push([null, `検問の警察：事件のすぐあと、${k.zone}から走り去る「${k.kcw}の服」の人物を見た`]); for (const h of alive) if (h.cw === k.kcw) add(h, T.events.checkScore); }
    let camSaw = []; const hk = alive.find(h => h.skill === 'hacker'); /* プレイヤーが小森なら、本当の映像を自分で見られる */
    if (hk && (hk.isPlayer || this.R() < .7)) {
      if (k.dark) lines.push([hk, `防犯カメラを見ましたけど、${k.zone}は停電で止まってました`]);
      else { let cam = k.snap.filter(s => s.h !== hk && !s.h.dead && !s.h.gone && Math.hypot(s.x - k.x, s.z - k.z) < 50).map(s => s.h); if (hk.role === 'kuro' && !hk.isPlayer) cam = cam.filter(h => h.role !== 'kuro');
        cam = shuffle(cam, this.R).slice(0, 4); camSaw = cam; lines.push([hk, cam.length ? `防犯カメラのログ：事件のころ${k.zone}の現場近く（50m以内）に映っていたのは、${cam.map(h => h.s).join('、')}` : `防犯カメラのログ：事件のころ、現場の近くには誰も映っていなかった`]); for (const h of cam) { add(h, cam.length === 1 ? T.vote.camSolo : T.vote.camEach); if (!placedBy.has(h)) placedBy.set(h, hk); } /* 1人だけ映っていれば強い証拠。ただしそれだけでは連行に届かない重さ */ } }
    /* 居場所の証言：現場に近かった人から（多すぎると間延びするので最大4人） */
    const near = talkers.filter(o => o.d < 160).sort((a, b) => a.d - b.d).slice(0, 4);
    if (killer && !killer.isPlayer && talkers.some(o => o.h === killer) && !near.some(o => o.h === killer)) near.push(talkers.find(o => o.h === killer));
    const said = new Map(), pairs = [], lied = new Set(), with_ = []; /* with_：「〇〇と一緒」と言った人と相手 */
    /* 自分が倒したと認めて「先に襲われた」と言う：正当防衛で倒したシロだけが必ず言う。クロも、見られていたら同じことを言って言い逃れることがある（認めたからシロとは限らない） */
    if (killer && alive.includes(killer) && kPos) {
      const seen = alive.some(h => h !== killer && h.role === 'shiro' && h.mem.some(m => m.who === killer && m.what === 'kill' && Math.abs(m.t - k.t) < 3));
      if ((killer.role === 'shiro' && k.selfDef /* 襲われていないのに倒したシロは「先に襲われた」と言わない */) || (killer.role === 'kuro' && !killer.isPlayer && seen && this.R() < T.alibi.bluff)) { this.owned = killer; said.set(killer, kPos.zone); lines.push([killer, speak(killer, 'own', { v: body.v.s })]); add(killer, seen ? T.alibi.ownSeen : T.alibi.own); }
    } /* pairs：シロが「一緒にいた」と言った相手（後で、その相手の話と食い違えば指摘する） */
    for (const o of near) {
      const h = o.h; if (o.done || said.has(h)) continue; /* 見かけた証言をした人・仲間をかばった人は重ねて言わない */
      if (h === killer && h.role === 'kuro' && !(camSaw.includes(h) && this.R() < T.alibi.camTruth) /* カメラに映っていたと聞いたら、たいていは嘘をあきらめて、近くにいたことは認める */) {
        /* 嘘のアリバイ：現場から遠い、誰かが実際にいた場所を言う */
        const fake = this.fakeZone(k);
        const alone = this.R() < .4; said.set(h, fake); lied.add(h); lines.push([h, alibiLine(h, fake, null, alone)]); /* 正直な人と同じ言い回し（言い方で嘘がばれないように） */
        const mate = alive.find(m => m !== h && m.role === 'kuro' && !m.isPlayer && !said.has(m)); /* もう自分の居場所を話した仲間にはかばわせない（発言が食い違うため） */
        const ms = mate && k.snap.find(s => s.h === mate), seenWith = ms && k.snap.some(s => s.h !== mate && s.h.role === 'shiro' && Math.hypot(s.x - ms.x, s.z - ms.z) < 15); /* 仲間がそのころシロと一緒にいたなら、かばうと食い違いを指摘されやすいので控える */
        if (mate && !alone && this.R() < (seenWith ? T.alibi.coverRisky : T.alibi.cover)) { /* 「一人だった」と言った後に「一緒だった」とかばうと、正直な人どうしでは起きない食い違いになるのでかばわない */ lines.push([mate, alibiLine(mate, fake, h)]); with_.push([mate, h]); /* 正直な人が「〇〇と一緒」と言うときと同じ言い方 */ said.set(mate, fake); lied.add(mate); add(h, -0.6); if (sighted) add(mate, 1.2); }
        if (sighted) add(h, 1.2); /* 見かけた証言と食い違う */
        continue;
      }
      let buddy = k.snap.find(s => s.h !== h && s.h !== body.v && Math.hypot(s.x - o.s.x, s.z - o.s.z) < 15);
      if (buddy && h.role === 'kuro' && buddy.h === killer) buddy = null; /* クロは、そばにいた犯人（仲間）の名前を出さない（仲間の嘘のアリバイを崩さないように） */
      /* 一緒にいた相手がもう居場所を話していたら同じ地名を使う（境目で「神宮通りで一緒」「駅前で一緒」と食い違わないように） */
      let zn = buddy && said.get(buddy.h) === buddy.zone ? buddy.zone : o.s.zone; /* 嘘のアリバイ（別の地名）には合わせない */
      said.set(h, zn);
      /* 現場のすぐ近くでも地名の境目をまたぐと、カメラの「◯◯の現場近く」と食い違って見えるので、近さも言う */
      if (zn !== k.zone && o.d < 50) zn = `${zn}の、${k.zone}に近いあたり`;
      lines.push([h, alibiLine(h, zn, buddy?.h, this.R() < .4)]); if (buddy) with_.push([h, buddy.h, buddy.zone]);
      if (buddy && h.role === 'shiro' && !h.isPlayer && !buddy.h.isPlayer) pairs.push({ h, b: buddy.h, zone: buddy.zone });
      if (buddy && buddy.h.role === 'shiro' && h.role === 'shiro') { add(h, -0.4); add(buddy.h, -0.4); }
      else if (!buddy && o.d < 40) add(h, 0.4); /* 現場のすぐ近くに一人でいた */
    }
    /* アリバイの食い違い：一緒にいたはずの相手が別の場所を言っていたら、シロが指摘する（嘘のアリバイは犯人とかばった仲間しか言わない） */
    /* 居場所を話さなかったシロでも、そのころ嘘をついた人のそばにいたなら気づくことがある */
    for (const L of lied) { const ls = k.snap.find(s => s.h === L); if (!ls || pairs.some(p => p.b === L)) continue; const w = k.snap.find(s => s.h !== L && s.h.role === 'shiro' && !s.h.isPlayer && s.h.def && alive.includes(s.h) && Math.hypot(s.x - ls.x, s.z - ls.z) < T.alibi.noticeR); if (w && this.R() < T.alibi.notice) pairs.push({ h: w.h, b: L, zone: ls.zone, near: Math.hypot(w.x - ls.x, w.z - ls.z) > 15 }); }
    for (const p of pairs) { const z = said.get(p.b); if (!lied.has(p.b) || !z || z === p.zone || p.b.dead || p.b.gone) continue; /* 地名の境目で言い方が揃わないだけの正直な人は指摘しない */ lines.push([p.h, clashLine(p.h, p.b, z, p.zone, p.near ? 'near' : 'with')]); add(p.b, T.alibi.clash); }
    /* カメラに映っていた人が、別の場所にいたと嘘をついていたら、小森が指摘する（プレイヤーのクロの嘘と同じ扱い） */
    if (hk && hk.role === 'shiro' && !hk.isPlayer) for (const L of lied) { if (!camSaw.includes(L) || pairs.some(p => p.h === hk && p.b === L)) continue; lines.push([hk, clashLine(hk, L, said.get(L), `${k.zone}の現場近くのカメラ`).replace(/カメラにいました$/, 'カメラに映ってました')]); add(L, T.vote.lieCaught); }
    /* 「一緒にいた」と言った記録。相手の嘘を崩す証言（相手は別の場所にいたと言っている）は、かばったことにならないので残さない */
    for (const [a, b, z] of with_) if (!(z && lied.has(b) && said.get(b) !== z)) this.vouched.push({ a, b, n: this.meetLog.length });
    this.meetingFacts = { zone: k.zone, weapon: k.weapon, said };
    /* プレイヤーの居場所：シロは本当の居場所を話す。クロは会議の中で「本当の居場所」か「嘘」を選ぶ（嘘は、現場近くで見られていれば指摘される） */
    const P = this.player, ps = at.get(P);
    if (ps && alive.includes(P) && !P.ghost && this.owned !== P) {
      const pd = Math.hypot(ps.x - k.x, ps.z - k.z); let pz = ps.zone; if (pz !== k.zone && pd < 50) pz = `${pz}の、${k.zone}に近いあたり`;
      const fake = this.fakeZone(k, ps.zone);
      const buddy = k.snap.find(s => s.h !== P && s.h !== body.v && Math.hypot(s.x - ps.x, s.z - ps.z) < 15); /* NPCと同じく、一緒にいた人がいれば言う */
      if (buddy && said.get(buddy.h) === buddy.zone) pz = buddy.zone; /* 一緒にいた人と同じ地名で話す */
      this.meetingFacts.alibi = { truth: pz, fake, near: pd < 40 && !buddy, buddy: buddy?.h, by: placedBy.get(P), own: killer === P ? body.v : null, seen: alive.some(h => h.role === 'shiro' && h.mem.some(m => m.who === P && m.what === 'kill' && Math.abs(m.t - k.t) < 3)), cam: !!hk && placedBy.get(P) === hk, zone: k.zone };
      if (P.role === 'shiro') { lines.push([P, alibiLine(P, pz, buddy?.h)]); if (buddy && !(lied.has(buddy.h) && said.get(buddy.h) !== buddy.zone)) this.vouched.push({ a: P, b: buddy.h, n: this.meetLog.length }); if (buddy && buddy.h.role === 'shiro') { add(P, -0.4); add(buddy.h, -0.4); } else if (pd < 40 && !buddy) add(P, .4); }
    }
  }
  /* 会議をまたぐ手がかり：前の会議で「〇〇と一緒にいた」と言った相手が、連行・逃亡でクロだと分かったら、誰かがそれを指摘する。
     本当に近くにいただけのシロのこともあるので、決め手にはしない（重さは T.alibi.linked） */
  linkLines(alive, lines, add) {
    const L = this.vouched.find(o => !o.told && o.n < this.meetLog.length /* 前の会議までの発言だけ */ && o.b.role === 'kuro' && (o.b.gone === 'arrested' || o.b.gone === 'escaped') && alive.includes(o.a)); if (!L) return; /* 1回の会議で1件だけ（話が散らからないように） */
    const c = alive.filter(h => !h.isPlayer && h !== L.a && !(L.a.role === 'kuro' && (h.role === 'kuro' || h.mod))); if (!c.length) return; const by = c[Math.floor(this.R() * c.length)]; /* クロは仲間のことは黙っている。シロに疑いを向けるときは話す */
    for (const o of this.vouched) if (o.a === L.a && o.b === L.b) o.told = true;
    lines.push([by, speak(by, 'link', { v: L.a.s, k: L.b.s })]); add(L.a, T.alibi.linked);
    if (!L.a.isPlayer) { lines.push([L.a, speak(L.a, 'ldef', { k: L.b.s })]); add(L.a, T.alibi.denySelf); }
  }
  /* 暴力や妨害を見た・自分がやられた、の話。クロもシロもこの関数で作る */
  sawLine(h, m, vic) {
    const san = speak(h, 'san'), who = m.who.s + san; if (san && vic && m.victim?.def) vic = m.victim.s + san + 'を';
    if (m.victim === h && PASSIVE[m.what]) return speak(h, 'hit', { e: `${m.zone}で${who}に${PASSIVE[m.what]}` }) + (h.buzzBought && !h.buzzer ? '（防犯ブザーが鳴ったのは、そのとき）' : '');
    return speak(h, 'eye', { e: `${who}が${m.zone}で${m.what === 'sabotage' ? '障害をいじる' : vic + (VERB[m.what] || '暴れる')}` });
  }
  /* 嘘の居場所：現場から遠く、誰かが実際にいた場所。封鎖された地区は選ばない（そこにいたはずがないと、すぐ分かってしまう） */
  fakeZone(k, not) {
    const far = k.snap.filter(s => Math.hypot(s.x - k.x, s.z - k.z) > 200 && s.zone !== k.zone && s.zone !== not && !this.isClosed(s.x, s.z)); if (far.length) return far[Math.floor(this.R() * far.length)].zone;
    const open = DISTRICTS.filter((d, i) => !this.closed.has(i) && d.n !== k.zone && d.n !== not).sort((a, b) => Math.hypot(b.x - k.x, b.z - k.z) - Math.hypot(a.x - k.x, a.z - k.z));
    return open.length ? open[Math.floor(this.R() * Math.min(3, open.length))].n : '駅前';
  }
  /* クロのプレイヤーが会議で居場所を話す（本当／嘘） */
  playerAlibi(lie) {
    const M = this.meeting, F = this.meetingFacts?.alibi, P = this.player; if (!M || !F || F.done || M.phase !== 'talk') return; F.done = true;
    const add = (h, n) => { if (M.score.has(h)) M.score.set(h, M.score.get(h) + n); };
    if (lie === 'own') { M.lines.push([P, speak(P, 'own', { v: F.own.s })]); add(P, F.seen ? T.alibi.ownSeen : T.alibi.own); return; } /* 正当防衛だと言い逃れる */
    if (!lie) { M.lines.push([P, alibiLine(P, F.truth, F.buddy)]); if (F.buddy) this.vouched.push({ a: P, b: F.buddy, n: this.meetLog.length }); if (F.near) add(P, .4); return; }
    M.lines.push([P, alibiLine(P, F.fake)]);
    const w = F.by; if (w && !w.dead && !w.gone && w !== P && w.role === 'shiro') { M.lines.push([w, F.cam ? `……でも、カメラには${F.zone}の近くに${P.s}さんが映ってました` : clashLine(w, P, F.fake, `${F.zone}の近く`)]); add(P, T.vote.lieCaught); }
  }
  renderMeeting(first) {
    const M = this.meeting, el = $('#meet'), P = this.player;
    if (first) {
      el.hidden = false;
      el.innerHTML = `<div class="mc"><div class="mh">緊急会議</div><div class="mr">${esc(M.reason)}<button class="msum">要約を見る</button></div><div class="msumm" hidden></div><div class="mg">${this.all.map(h => {
        const dead = h.dead || h.gone; const mate = P.role === 'kuro' && h.role === 'kuro' && !h.isPlayer;
        return `<button class="mp${dead ? ' dead' : ''}${h.isPlayer ? ' me' : ''}${mate ? ' mate' : ''}" data-i="${h.cid}" ${dead || h.isPlayer || P.dead || P.ghost ? 'disabled' : ''}><i style="background:${cssHex(h.def.jacket)};box-shadow:0 0 0 2px ${cssHex(h.def.accent)}"></i><b>${esc(h.s)}</b><small>${dead ? (h.gone === 'escaped' ? '逃亡' : h.gone === 'arrested' ? '連行' : '死亡') : h.isPlayer ? 'あなた' : mate ? 'クロ仲間' : ''}</small><span class="vt"></span></button>`; }).join('')}</div>
        <div class="mchat"></div><div class="mf"><span class="mtime"></span><button class="mskip">投票をスキップ</button></div></div>`;
      el.querySelectorAll('.mp').forEach(b => b.onclick = () => { if (M.phase !== 'talk' || M.my !== undefined) return; M.my = this.all.find(h => h.cid === +b.dataset.i); b.classList.add('pick'); el.querySelector('.mskip').disabled = true; this.sound.ui('pick'); });
      el.querySelector('.msum').onclick = () => { const on = !el.querySelector('.mc').classList.toggle('sum'); el.querySelector('.msumm').hidden = on; el.querySelector('.msum').textContent = on ? '要約を見る' : '発言に戻る'; if (!on) this.renderSummary(); this.sound.ui('pick'); };
      el.querySelector('.mskip').onclick = () => { if (M.phase !== 'talk' || M.my !== undefined || P.ghost) return; M.my = null; el.querySelector('.mskip').classList.add('pick'); };
      const F = this.meetingFacts?.alibi;
      if (F && P.role === 'kuro' && !P.ghost && !P.dead) { const d = document.createElement('div'); d.className = 'ml sys malib'; d.innerHTML = `あなたの居場所を話す：<button data-l="0">本当：${esc(F.truth)}</button><button data-l="1">嘘：${esc(F.fake)}</button>${F.own ? '<button data-l="own">「先に襲われた」と言う</button>' : ''}`;
        d.querySelectorAll('button').forEach(b => b.onclick = () => { this.playerAlibi(b.dataset.l === 'own' ? 'own' : b.dataset.l === '1'); d.remove(); this.sound.ui('pick'); }); el.querySelector('.mchat').appendChild(d); }
      { const s = P.goggleSaw; if (s && !s.told && !P.ghost && !P.dead) { const d = document.createElement('div'); d.className = 'ml sys malib'; d.innerHTML = `識別ゴーグルの結果を話す：<button>${esc(s.who.s)}は${s.role === 'kuro' ? '人間' : 'アンドロイド'}だった</button>`;
        d.querySelector('button').onclick = () => { this.shop.playerClaim(M); d.remove(); this.sound.ui('pick'); }; el.querySelector('.mchat').appendChild(d); } }
    }
  }
  meetingUpdate(dt) {
    const M = this.meeting, el = $('#meet');
    if (M.phase === 'talk') {
      M.t -= dt; M.lineT -= dt;
      if (M.lineT <= 0 && M.shown < M.lines.length) { M.lineT = Math.max(.55, Math.min(1.3, (M.tot - 8) / M.lines.length)); /* 発言が多い会議でも投票前に全部出す */ const [h, txt] = M.lines[M.shown++]; const d = document.createElement('div'); d.className = 'ml' + (h ? '' : ' sys'); d.innerHTML = h ? `<i style="background:${cssHex(h.def.jacket)}"></i><b>${esc(h.s)}</b>「${esc(txt)}」` : esc(txt); el.querySelector('.mchat').appendChild(d); const ma = el.querySelector('.malib'); if (ma) el.querySelector('.mchat').appendChild(ma); /* まだ選んでいない居場所の選択肢は、いつも発言の一番下に置く（自動で下へ送られても見える） */ el.querySelector('.mchat').scrollTop = 1e5; }
      if (el.querySelector('.mc.sum') && M.sumShown !== M.shown) this.renderSummary();
      el.querySelector('.mtime').textContent = `投票まで ${Math.ceil(M.t)} 秒`;
      if (M.t <= 0 || (M.my !== undefined && M.shown >= M.lines.length && M.t < M.tot - 6)) this.tally();
    } else { M.t -= dt; if (M.t <= 0) this.endMeeting(); }
  }
  tally() {
    const M = this.meeting, P = this.player, el = $('#meet'); M.phase = 'result'; M.t = 4.2;
    const votes = new Map(); const cast = (who, tgt) => { if (tgt === undefined) tgt = null; const k = tgt ? tgt.cid : -1; votes.set(k, (votes.get(k) || 0) + 1); M.votes.set(who, tgt); };
    for (const h of M.alive) {
      if (h.isPlayer) { if (!P.dead && !P.ghost) cast(h, M.my); continue; }
      let best = null, bs = 0; const ks = h.role === 'kuro' || h.mod; /* 書き換えられたアンドロイドはクロと同じように投票する */
      for (const [c, s] of M.score) { if (c === h) continue; if (ks && (c.role === 'kuro' || c.mod)) continue; if (s > bs) { bs = s; best = c; } }
      // 自分の目で見た相手がいれば、その人
      const seen = h.mem.filter(m => m.who?.def && !m.who.dead && !m.who.gone && m.who !== h && ['kill', 'stab', 'shot', 'car'].includes(m.what)).pop();
      if (!ks && seen) best = seen.who;
      if (ks && (!best || bs < T.vote.kuroFollow)) { /* 根拠の薄い疑いには票を合わせない：スキップするか、ばらばらのシロに入れる（クロの票がまとまって無実の人が追い出されるのを防ぐ） */
        const t = M.alive.filter(o => o.role === 'shiro' && !o.mod && o !== h); best = this.R() < T.vote.kuroSkip ? null : t[Math.floor(this.R() * t.length)]; }
      if (!ks && !seen) { if (bs < 1) best = null; else if (bs < 3) best = this.R() < (bs < 2 ? .8 : .45) ? null : best; }
      cast(h, best);
    }
    let top = null, tv = 0, tie = false; for (const [k, v] of votes) { if (v > tv) { tv = v; top = k; tie = false; } else if (v === tv) tie = true; }
    const skip = votes.get(-1) || 0;
    // 票を表示
    for (const [who, tgt] of M.votes) { const b = el.querySelector(`.mp[data-i="${tgt ? tgt.cid : -1}"] .vt`); if (b) b.innerHTML += `<i style="background:${cssHex(who.def.jacket)}"></i>`; }
    const out = document.createElement('div'); out.className = 'mout';
    const short = top !== -1 && top !== null && !tie && tv > skip && tv < Math.ceil(M.votes.size * T.vote.minShare); /* 票が割れて少数の票だけで決まるのを防ぐ */
    if (top === -1 || top === null || tie || tv <= skip || short) { out.textContent = short ? '票が足りず、誰も連行されなかった' : '誰も連行されなかった'; M.out = null; }
    else { const h = this.all.find(o => o.cid === top); M.out = h; out.innerHTML = `<b>${esc(h.name)}</b> の連行が決まった。<br>連行ロボが向かう。つかまるまでは、正体は分からない。`; }
    el.querySelector('.mc').appendChild(out); el.querySelector('.mskip').disabled = true;
  }
  /* 会議の要約：ここまでに出た発言を、名前が挙がった人ごとにまとめる（疑いの強さは発言から付いた点数の目安）。名前の出ない目撃・タレコミは「手がかり」に。前の会議の結果も下に残す */
  summaryData(M, upto) {
    const shown = M.lines.slice(0, upto), P = this.player, V = T.vote;
    /* 名前は前後がカタカナでないときだけ一致（「オレンジの服」の中の「レン」を拾わない） */
    const named = (t, h) => new RegExp(`(?<![ァ-ヶー])${h.s}(?![ァ-ヶー])`).test(t);
    const first = (r) => shown.findIndex(([s, t]) => s !== r.h && named(t, r.h));
    const done = upto >= M.lines.length; /* 全発言が出るまでは、名前が出た順に並べる（点数順だと先の発言がばれる） */
    const people = M.alive.map(h => ({ h, says: shown.filter(([s, t]) => s !== h && named(t, h)).map(([s, t]) => [s, t]), sc: M.score.get(h) || 0 })).filter(r => r.says.length).sort((a, b) => done ? b.sc - a.sc : first(a) - first(b));
    const lvl = (sc) => sc >= V.sumStrong ? ['強い', 'hi'] : sc >= V.sumMid ? ['中くらい', 'mid'] : sc > 0 ? ['弱い', 'lo'] : sc < 0 ? ['かばわれている', 'ok'] : ['ほぼなし', 'lo'];
    return { people: people.map(r => ({ ...r, lvl: done ? lvl(r.sc) : ['発言の途中', 'lo'] })), /* 点数は全発言から付くので、全部出るまでは強さを出さない（先の発言がばれないように） */ clues: shown.filter(([s]) => !s).map(([, t]) => t), me: P };
  }
  renderSummary() {
    const M = this.meeting, el = $('#meet .msumm'); if (!M || !el) return; M.sumShown = M.shown; const D = this.summaryData(M, M.shown);
    const who = (h) => `<i style="background:${cssHex(h.def.jacket)}"></i><b>${esc(h.s)}</b>${h.isPlayer ? '（あなた）' : ''}`;
    let s = `<div class="sm-h">名前が挙がった人${M.shown >= M.lines.length ? '（疑いの強い順）' : '（名前が出た順）'}</div>`;
    s += D.people.length ? D.people.map(r => `<div class="sm-p"><div class="sm-n">${who(r.h)}<span class="sm-l ${r.lvl[1]}">疑い：${r.lvl[0]}</span></div>${r.says.map(([s, t]) => `<div class="sm-q">${s ? esc(s.s) + '：' : ''}${esc(t)}</div>`).join('')}</div>`).join('') : `<div class="sm-q">まだ誰の名前も挙がっていない</div>`;
    if (D.clues.length) s += `<div class="sm-h">手がかり（目撃・タレコミ・記録）</div>` + D.clues.map(t => `<div class="sm-q">${esc(t)}</div>`).join('');
    if (M.shown < M.lines.length) s += `<div class="sm-q sm-w">発言はまだ続いています（${M.shown}/${M.lines.length}）</div>`;
    if (this.meetLog.length) s += `<div class="sm-h">これまでの会議</div>` + this.meetLog.map(L => `<div class="sm-q">${L.n}回目（${esc(L.at)}）：${esc(L.reason)} → ${esc(L.out)}${L.top.length ? `。名前が挙がった：${esc(L.top.join('、'))}` : ''}</div>`).join('');
    el.innerHTML = s;
  }
  endMeeting() {
    const M = this.meeting; this.meeting = null; $('#meet').hidden = true; this.lastScore = M.score; /* AI のゴーグルの使いどころ（疑いの強い相手）に使う */
    { const D = this.summaryData(M, M.lines.length); const left = Math.max(0, this.time); this.meetLog.push({ n: this.meetLog.length + 1, at: `残り${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`, reason: M.reason, out: M.out ? `${M.out.s}の連行が決まった` : '誰も連行されなかった', top: D.people.filter(r => r.sc > 0).slice(0, 3).map(r => r.h.s) }); }
    // 遺体は片付けられる（Among Usと同じ）
    this.items.clearDropped();
    for (const b of this.bodies) { b.reported = true; if (b.v.dead) b.v.root.visible = false; if (b.corpse) b.corpse.visible = false; b.cleared = true; }
    if (M.out) this.arrest.start(M.out, this.meetLog[this.meetLog.length - 1]); /* 連行が決まっても、すぐには退場しない。連行ロボがつかまえたときに退場（kawa さんの方針） */
    for (const h of this.all) { h.mem = h.mem.filter(m => !m.who?.gone); }
    this.winCheck();
  }
  /* 連行ロボにつかまった（arrest.js から）。ここで初めて退場し、正体が分かる */
  arrestNow(h) {
    h.gone = 'arrested'; for (const k of this.all) if (k.role === 'kuro' && k.grudge === h && !k.grudgeDone) k.grudgeLost = 'arrested'; /* 獲物が連行されても、仕留めたことにはならない */ h.root.visible = false; this.combat.remove(h); this.police.clear(h); if (h.isPlayer) this.toGhost('あなたは連行された'); else { const kuro = h.role === 'kuro'; const said = kuro ? (h.motive ? h.motive[2].replace('{t}', h.grudge?.s || 'あいつ') : 'ばれたか') : (h.innoSaid ??= pick(h.def.inno, this.R) || 'おれじゃない……'); /* つかまったときと同じ台詞 */
      this.feed(`${h.s}（${kuro ? 'クロ' : 'シロ'}）が連行された：「${said}」`, kuro ? 'ok' : 'bad');
      this.fx.banner(kuro ? 'クロを連行' : '無実の連行', `${h.s}は${kuro ? 'クロだった' : 'シロだった'}。「${said}」`, (kuro === (this.player.role === 'shiro')) ? 'win' : 'lose'); /* 連行の瞬間に正体と最後のひと言（告白・抗議）を見せる */ }
    for (const o of this.all) { o.mem = o.mem.filter(m => !m.who?.gone); }
    this.winCheck();
  }

  // ---- 画面表示 ----
  hudUpdate(dt, camera) {
    if (!this.active) return; this.fr = (this.fr || 0) + 1; const P = this.player;
    if (this.fr % 6 === 1) {
      // 目的
      const sitesOk = this.sites.filter(s => !s.broken).length;
      const bc = this.busCountdown();
      let obj = '';
      if (P.ghost) obj = `<li>👻 幽霊：${esc(P.ghost.reason)}</li><li class="hot">${P.role === 'shiro' ? (sitesOk === 4 ? '試合の結末を見届ける' : P.part ? '部品を赤い障害へ運ぶ（取り付けは半分の速さ）' : `部品箱で部品を受け取り、障害を直す（${sitesOk} / 4）`) : P.ghost.breaks > 0 ? `修理済みの障害を${P.ghost.breaks}か所だけ壊せる（${sitesOk} / 4 修理済み）` : '試合の結末を見届ける'}</li><li class="small">建物もすり抜けられる。誰にも見えない　<button class="gEnd" type="button">結果を見る</button></li>`;
      else if (P.role === 'kuro') {
        const g = P.grudge; obj = P.grudgeDone ? `<li class="done">獲物を仕留めた</li><li class="hot">渋谷駅前の深夜バスに乗る</li>` : P.grudgeLost ? `<li>獲物（${esc(P.grudge.s)}）は${P.grudgeLost === 'arrested' ? '連行された' : '他の原因で倒れた'}。自分の手で仕留めていない</li><li class="hot">${this.sudden ? '最終バスに乗る（今なら乗れる）' : '最終バスのサドンデスまで生き延びる'}</li>` : `<li class="hot">獲物：<b>${esc(g.name)}</b>　${g.dead ? '' : ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][Math.round(((Math.atan2(g.x - P.x, -(g.z - P.z)) / (Math.PI * 2)) * 8 + 8)) % 8] + ' ' + Math.round(Math.hypot(g.x - P.x, g.z - P.z)) + 'm'}</li><li>見られずに倒し、バスで逃げる</li>`;
      } else obj = `<li class="hot">障害を修理する　<b>${sitesOk} / 4</b></li><li>${sitesOk === 4 ? '修理完了' : P.part ? `<b>部品${P.part > 1 ? '×' + P.part : ''}を赤い障害へ運ぶ</b>` : 'シアンの<b>部品箱</b>で部品を受け取る'}</li><li class="aid">整備Lv${P.lv}　取り付け×${this.repairMul(P).toFixed(1)}${P.hasTool ? ' <span>🔧工具</span>' : ''}${P.hasCase ? ' <span>💼ケース</span>' : ''}</li><li>クロを見つけて排除する</li>`;
      if (!P.ghost) obj += `<li class="aid">💴 ${yen(P.money || 0)}${P.goggle ? "　🥽識別ゴーグル" : ""}</li>`; /* 所持金（ショップ・バイト） */
      const kAct = this.all.filter(h => h.role === 'kuro' && !h.dead && !h.gone).length;
      const html = `<div class="role ${P.role}">${P.role === 'kuro' ? 'クロ' : 'シロ'}</div><div class="who">${esc(P.name)}</div><ul>${obj}</ul>
        <div class="row"><span>${this.sudden ? '<b class="red">サドンデス</b>' : '残り ' + fmt(this.time)}</span><span>${bc.txt} <b>${fmt(bc.t)}</b></span></div>
        ${this.pending ? `<div class="row small warning${this.pending.t <= 10 ? ' urgent' : ''}"><span class="red">⚠ ${DISTRICTS[this.pending.i].n} <strong>封鎖まで ${Math.ceil(this.pending.t)}秒</strong></span><span>${this.districtAt(P.x, P.z) === this.pending.i ? '<b class="red">ここ！</b>' : ''}</span></div>` : ''}
        ${P.ghost ? '' : this.arrest.hudRow(P)}
        ${this.check && !P.ghost && this.districtAt(P.x, P.z) === this.check.i ? `<div class="row small warning"><span class="red">🚓 ここは検問中 <strong>${Math.ceil(this.check.t)}秒</strong></span><span>${P.role === 'kuro' ? '手を出すと即手配' : '警察が見ている'}</span></div>` : ''}
        <div class="row small"><span>生存 ${this.all.filter(h => !h.dead && !h.gone).length}/12</span><span>クロ残り ${kAct}${this.escaped.length ? '（逃亡' + this.escaped.length + '）' : ''}</span></div>
        <div class="sites">${this.sites.map(s => `<i class="${s.broken ? 'br' : 'ok'}" title="${esc(s.name)}"></i>`).join('')}</div>`;
      if (html !== this.objectiveHTML) {
        $('#gobj').innerHTML = html;
        this.objectiveHTML = html;
      }
    }
    // 目撃メーター・手配度
    const w = this.watch.mobs + this.watch.named * 3; const eye = $('#eye');
    /* 警察（ドローン・警備ロボ）に捕捉されているかも出す。群衆の目とは別に、逃げ切るための一番大事な情報 */
    const pol = this.police.target === P ? [...this.police.drones, ...this.police.robots].filter(u => u.active && !u.dead && u.sees).length : 0;
    /* 表示が変わったときだけDOMを書き換える（Codex の軽量化） */
    const eyeState = `${w}/${this.watch.named}/${!!P.blending}/${P.crouch > .5}/${pol > 0}`;
    if (this.eyeState !== eyeState) {
      this.eyeState = eyeState;
      eye.className = pol ? 'police' : P.blending ? 'blend' : w === 0 ? 'clear' : w < 4 ? 'some' : 'many';
      eye.innerHTML = `<span class="ic">👁</span><b>${this.watch.mobs + this.watch.named}</b><small>${P.blending ? '群衆に紛れている' : w === 0 ? (pol ? '通行人は見ていない' : '誰も見ていない') : this.watch.named ? '名前付きキャラが見ている' : '見られている'}</small>${pol ? '<em class="pol">警察に捕捉</em>' : ''}${P.crouch > .5 ? '<em>しゃがみ</em>' : ''}`;
    }
    const hs = this.police.info(P), stars = hs ? Math.ceil(hs.stars) : 0;
    const starState = stars * 2 + (hs?.flash ? 1 : 0);
    if (this.starState !== starState) {
      this.starState = starState;
      $('#stars').innerHTML = [1, 2, 3, 4, 5].map(i => `<i class="${i <= stars ? 'on' + (hs.flash ? ' fl' : '') : ''}">★</i>`).join('');
    }
    // 武器・HP
    const weaponState = `${P.weapon}/${P.grenades}/${this.nadeAim ? this.nadeAim.d + (this.nadeAim.ok ? 'o' : 'x') : ''}/${P.mag}/${P.ammo}/${P.reloadT > 0}/${P.hp}/${P.maxHp}/${P.hasGun}/${P.hasKnife}`;
    if (this.weaponState !== weaponState) {
      this.weaponState = weaponState;
      const W = T.weapons[P.weapon]; $('#wpn').innerHTML = `<div class="wn">${W.name}</div>${P.weapon === 'gun' ? `<div class="am"><b>${P.mag}</b> / ${Math.max(0, P.ammo - P.mag)}${P.reloadT > 0 ? ' <small>リロード中</small>' : ''}</div>` : P.weapon === 'grenade' ? `<div class="am"><b>${P.grenades}</b> 個${this.nadeAim ? `　${this.nadeAim.ok ? `${this.nadeAim.d}m 先へ` : `<small>${T.weapons.grenade.range}m までしか届かない</small>`}` : ''}</div>` : ''}<div class="hp"><div style="width:${Math.max(0, P.hp / P.maxHp * 100)}%"></div></div>
        <div class="wl">${['fist', 'knife', 'gun', ...(P.grenades > 0 ? ['grenade'] : [])].map((k, i) => `<span class="${P.weapon === k ? 'on' : ''} ${k === 'knife' && !P.hasKnife || k === 'gun' && !P.hasGun ? 'no' : ''}">${i + 1}</span>`).join('')}</div>`;
    }
    $('#dmg').style.opacity = P.ghost ? Math.max(0, .7 - P.ghost.t * .35) /* 幽霊になったら赤みを2秒で引かせる */ : Math.max(0, (1 - P.hp / P.maxHp) * .7 + (P.hurtT > 0 ? P.hurtT * 2 : 0));
    // 照準
    const xh = $('#xhair'); xh.hidden = (P.weapon !== 'gun' && P.weapon !== 'grenade') || P.inCar || P.dead; xh.classList.toggle('nade', P.weapon === 'grenade'); xh.classList.toggle('far', P.weapon === 'grenade' && !!this.nadeAim && !this.nadeAim.ok); xh.classList.toggle('aim', !!P.aiming);
    if (this.hitMarkT > 0) { this.hitMarkT -= dt; xh.classList.add('hit'); xh.classList.toggle('kill', this.hitMark === 2); } else xh.classList.remove('hit', 'kill');
    // E の案内（修理の進み具合つき）
    const c = this.ctxAct; const pe = $('#gprompt');
    if (c && !P.inCar && !this.meeting) { pe.innerHTML = `<b>${c.key}</b> ${esc(c.label)}${c.hold ? `<div class="pb"><div style="width:${Math.min(100, (c.pv ? c.pv() : 0) * 100)}%"></div></div>` : ''}`; pe.classList.add('show'); }
    else pe.classList.remove('show');
    this.tagsUpdate(camera);
  }
  // 名札：近くのキャラ・障害・遺体・バス
  tag(key, cls) { let t = this.tags.get(key); if (!t) { const el = document.createElement('div'); el.className = 'tg ' + (cls || ''); this.labelBox.appendChild(el); t = { el, html: '' }; this.tags.set(key, t); } return t; }
  place(t, x, y, z, camera, maxD, html, opa = 1) {
    const d2 = (x - camera.position.x) ** 2 + (z - camera.position.z) ** 2;
    if (!opa || d2 >= maxD * maxD) { hideTag(t); return; }
    const v = this.v.set(x, y, z).project(camera);
    if (Math.abs(v.z) > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) { hideTag(t); return; }
    if (t.html !== html) { t.el.innerHTML = html; t.html = html; }
    const sy = (-v.y * .5 + .5) * innerHeight; /* 画面の上端に近い名札は薄くする（上の「見られている」表示や★と重ならないように） */
    t.el.style.transform = `translate(-50%,-100%) translate(${(v.x * .5 + .5) * innerWidth}px,${sy}px)`; t.el.style.opacity = opa * Math.min(1, (maxD - Math.sqrt(d2)) / 10) * Math.max(0, Math.min(1, (sy - 70) / 50));
  }
  tagsUpdate(camera) {
    const P = this.player; this.arrest.tags(camera); this.gang.tags(camera);
    for (const h of this.all) {
      if (h.isPlayer) continue; const t = this.tag('h' + h.cid, 'name');
      if (h.gone || (h.dead && !this.bodies.find(b => b.v === h && !b.cleared))) { hideTag(t); continue; }
      const mate = ((P.role === 'kuro' || !!P.ghost) && (h.role === 'kuro' || h.mod)) || P.known?.get(h) === 'kuro', /* 識別ゴーグルで人間と分かった相手にも「クロ」の札 */ tgt = P.role === 'kuro' && !P.ghost && P.grudge === h; /* 幽霊には誰がクロか見える（何もできないので試合には影響しない。結末を見届ける楽しみ） */
      if (h.inCar && !mate) { hideTag(t); continue; } // 運転中は顔が見えない（仲間のクロにだけ分かる）
      const maxD = tgt ? 90 : h.dead ? 30 : P.ghost ? 60 : 34;
      if ((h.x - camera.position.x) ** 2 + (h.z - camera.position.z) ** 2 >= maxD * maxD) {
        h.tagVis = undefined;
        hideTag(t);
        continue;
      }
      const vis = P.ghost ? true : h.dead || h.tagVis === undefined || this.fr % 10 === 0 ? (h.tagVis = this.stealth.los(camera.position.x, camera.position.z, camera.position.y, h.x, h.z, 1.6)) : h.tagVis;
      const html = h.dead ? `<span class="body">遺体：${esc(h.s)}</span>` : `${tgt ? '<em class="tgt">獲物</em>' : mate ? '<em class="mate">クロ</em>' : ''}<span style="color:${cssHex(h.def.accent)}">${esc(h.s)}</span>${h.hp < h.maxHp - 1 ? `<u style="width:${h.hp / h.maxHp * 34}px"></u>` : ''}`;
      this.place(t, h.x, h.dead ? .8 : 2.15, h.z, camera, maxD, html, vis || tgt ? 1 : 0);
    }
    for (const s of this.sites) { const t = this.tag('s' + s.name, 'site'); this.place(t, s.x, 2.6, s.z, camera, 160, `<span class="${s.broken ? 'br' : 'ok'}">${s.broken ? '⚠ 障害' : '✓ 修理済'}</span>${esc(s.name)}${s.broken ? `<small class="pt">部品 ${s.parts}/${s.need}</small>` : ''}${s.broken && s.prog > 0 ? `<div class="pb"><div style="width:${s.prog * 100}%"></div></div>` : ''}`); }
    const B = this.bus; { const t = this.tag('bus', 'site'); if (B.mesh.visible) this.place(t, B.mesh.position.x, 3.6, B.mesh.position.z, camera, 220, `<span class="bus">深夜バス</span>${B.state === 'wait' ? (B.seat ? '満席' : '停車中') : B.state === 'arrive' ? '到着' : '発車'}`); else hideTag(t); }
    { const t = this.tag('koban', 'site'); this.place(t, this.koban.x, 3.2, this.koban.z, camera, 50, `<span class="${this.koban.used ? 'ok' : 'br'}">緊急通報</span>${this.koban.used ? '使用済み' : 'ボタン'}`); }
    this.pickups.forEach((p, i) => { if (!p.unique) return; const t = this.tag('aid' + i, 'site'); if (p.taken) { hideTag(t); return; } this.place(t, p.x, 1.9, p.z, camera, 35, `<span class="bx ${p.kind}">${AID_NAME[p.kind]}</span>${p.kind === 'tool' ? '取り付け×' + T.repair.toolMul : '部品を2個運べる'}`); });
    this.boxes.forEach((b, i) => { const t = this.tag('bx' + i, 'site'); this.place(t, b.x, 2.6, b.z, camera, 70, '<span class="bx">部品箱</span>' + (P.part ? '持っている' : 'E 受け取る')); });
    this.lockers.forEach((L, i) => { const t = this.tag('lk' + i, 'site'); this.place(t, L.x, 2.7, L.z, camera, 40, '<span class="lk">ロッカー</span>着替え'); });
  }
  // ミニマップの印
  /* シロのプレイヤー：部品を持っていなければ一番近い部品箱、持っていれば部品が足りない一番近い障害まで、歩道沿いのルートを求める */
  routeGoal() {
    const P = this.player; if (P.role !== 'shiro' || P.dead || P.gone || P.ghost) return null;
    const need = this.sites.filter(s => s.broken && s.parts < s.need && !this.isClosed(s.x, s.z)); if (!need.length) return null;
    const near = (L) => L.reduce((b, o) => !b || Math.hypot(o.x - P.x, o.z - P.z) < Math.hypot(b.x - P.x, b.z - P.z) ? o : b, null);
    if (P.part) return { x: near(need).x, z: near(need).z, site: true };
    /* 部品箱は「自分→箱→その先の障害」の合計が短いものを選ぶ（一番近い箱が障害と逆方向だと遠回りになる） */
    const via = (b) => Math.hypot(b.x - P.x, b.z - P.z) + Math.min(...need.map(s => Math.hypot(s.x - b.x, s.z - b.z))) * T.repair.routeVia;
    const box = this.boxes.filter(b => !this.isClosed(b.x, b.z)).reduce((a, b) => !a || via(b) < via(a) ? b : a, null); return box && { x: box.x, z: box.z, site: false };
  }
  routeUpdate(dt) {
    const g = this.routeGoal(), P = this.player, Rt = T.repair;
    if (!g || Math.hypot(g.x - P.x, g.z - P.z) < Rt.routeHide) { this.route = null; return; }
    this.routeT = (this.routeT ?? 0) - dt; const r = this.route;
    if (r && r.gx === g.x && r.gz === g.z && this.routeT > 0) return;
    this.routeT = Rt.routeEvery;
    const pts = this.nav.path(P.x, P.z, g.x, g.z); this.route = { pts: [[P.x, P.z], ...pts], gx: g.x, gz: g.z, site: g.site };
  }
  marks() {
    if (!this.active) return null; const P = this.player, out = [];
    if (this.route) out.push({ route: this.route.pts, c: this.route.site ? '#ff6a4a' : '#29e6ff', lg: this.route.site ? '障害までの道' : '部品箱までの道' });
    out.push(...this.shop.marks(P));
    for (const i of this.closed) out.push({ cells: this.dcells[i], size: 30, c: 'rgba(255,40,40,.28)', cx: DISTRICTS[i].x, cz: DISTRICTS[i].z, label: '封鎖', lg: '封鎖された地区' });
    if (this.check) out.push({ cells: this.dcells[this.check.i], size: 30, c: 'rgba(255,70,90,.28)', blink: true, cx: DISTRICTS[this.check.i].x, cz: DISTRICTS[this.check.i].z, label: `検問 ${Math.ceil(this.check.t)}秒`, lg: '検問中の地区' });
    if (this.dark) out.push({ cells: this.dcells[this.dark.i], size: 30, c: 'rgba(110,120,255,.32)', blink: true, cx: DISTRICTS[this.dark.i].x, cz: DISTRICTS[this.dark.i].z, label: `停電 ${Math.ceil(this.dark.t)}秒`, lg: '停電中の地区' });
    if (this.pending) out.push({ cells: this.dcells[this.pending.i], size: 30, c: 'rgba(255,170,0,.30)', blink: true, cx: DISTRICTS[this.pending.i].x, cz: DISTRICTS[this.pending.i].z, label: `封鎖まで${Math.ceil(this.pending.t)}秒`, lg: 'もうすぐ封鎖' });
    for (const s of this.sites) out.push({ x: s.x, z: s.z, c: s.broken ? '#ff4a3a' : '#3aff9a', s: 'sq', edge: s.broken && P.role === 'shiro' && P.part, big: s.broken && P.part, label: s.broken ? '障害' : '', lg: s.broken ? '壊れた障害' : '直った障害' });
    for (const b of this.boxes) out.push({ x: b.x, z: b.z, c: '#29e6ff', s: 'sq', edge: P.role === 'shiro' && !P.part && this.sites.some(s => s.broken), label: P.role === 'shiro' && !P.part ? '部品' : '', lg: '部品箱' });
    const B = this.bus; out.push({ x: B.x, z: B.z, c: '#ffd400', s: 'sq', big: B.state === 'wait', edge: P.role === 'kuro' && (P.grudgeDone || this.sudden), blink: B.state === 'wait', label: 'バス', lg: '深夜バス' });
    if (P.role === 'kuro' && P.grudge && !P.grudge.dead && !P.grudge.gone) out.push({ x: P.grudge.x, z: P.grudge.z, c: '#ff2d8a', s: 'tri', edge: true, big: true, label: '獲物', lg: '獲物' });
    for (const h of this.all) { if (h.isPlayer || h.dead || h.gone) continue; if (P.role === 'kuro' && h.role === 'kuro') out.push({ x: h.x, z: h.z, c: '#ff5050', local: true }); else if (Math.hypot(h.x - P.x, h.z - P.z) < 35 && h.tagVis) out.push({ x: h.x, z: h.z, c: cssHex(h.def.accent), local: true }); }
    for (const b of this.bodies) if (!b.cleared && Math.hypot(b.x - P.x, b.z - P.z) < 40) out.push({ x: b.x, z: b.z, c: '#fff', s: 'x', local: true });
    for (const d of this.police.drones) if (d.active && !d.dead) out.push({ x: d.x, z: d.z, c: Math.sin(this.elapsed * 12) > 0 ? '#ff3030' : '#3060ff', local: true });
    for (const r of this.police.robots) if (r.active && !r.dead) out.push({ x: r.x, z: r.z, c: '#ff3030', s: 'tri', local: true });
    const hs = this.police.info(P); if (hs && hs.flash) out.push({ x: hs.x, z: hs.z, c: 'rgba(255,60,60,.5)', big: true, local: true, blink: true });
    if (this.ping && (this.ping.t -= 1 / 60) > 0) out.push({ x: this.ping.x, z: this.ping.z, c: '#ffae00', edge: true, blink: true, local: true });
    for (const p of this.pickups) if (!p.taken && (p.unique || p.supply || Math.hypot(p.x - P.x, p.z - P.z) < T.pickups.mapR)) out.push(p.unique ? { x: p.x, z: p.z, c: p.kind === 'tool' ? '#ff8a1a' : '#b6ff3a', s: 'sq', label: P.role === 'shiro' ? (p.kind === 'tool' ? '工具' : 'ケース') : '', lg: p.kind === 'tool' ? '工具セット' : '部品ケース' } : p.supply ? { x: p.x, z: p.z, c: '#29e6ff', s: 'sq', edge: true, big: true, blink: true, label: '補給', lg: '補給物資' } : { x: p.x, z: p.z, c: p.kind === 'gun' ? '#29e6ff' : '#ff6ad5', local: true }); /* 補給物資は全体地図にも、ミニマップの端にも出す */
    out.push({ x: this.koban.x, z: this.koban.z, c: '#ff8060', local: true });
    this.items.marks(out); this.bm.marks(out);
    this.gang.marks(out);
    this.arrest.marks(out);
    return out;
  }
}
