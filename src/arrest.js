// 連行ロボ：会議で連行が決まった人のところへ、大きく頑丈なロボを送る。つかまるまでは退場しない（kawa さんの方針）。
// つかまる＝ロボのすぐそばに一定時間いる（車の中ではつかまらない）。逃げ切る＝ロボに見られない時間が続く。壊すこともできるが、しばらくすると次のロボが来る。
// AIは、シロは多くが従い（その場で待つ）、クロは多くが逃げる（銃があれば撃ち合う）。どちらも確率なので、逃げたからクロとは限らない。
import * as THREE from 'three';
import { T } from './tuning.js';
import { robotMesh } from './police.js';
import { pick } from './chars.js';

const wrapH = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/* 連行ロボの音声（追われている本人か、近くにいるプレイヤーに聞こえる）。{n}＝追う相手の名前 */
const VOICE = {
  go: ['連行命令を受信。{n}は、その場で待機してください', '会議の決定により、{n}を連行します'],
  see: ['{n}を視認。両手を見せてください', '{n}を確認。抵抗しないでください'],
  grab: ['確保します。動かないでください', '確保。移送を開始します'],
  lost: ['{n}を見失った。捜索を継続します', '対象の信号が途切れた。周辺を捜索中'],
};

export class Arrest {
  constructor(game) {
    this.g = game; this.chases = []; this.bots = [];
    for (let i = 0; i < 2; i++) {
      const m = robotMesh(true); m.scale.setScalar(T.arrest.scale); m.visible = false; game.scene.add(m);
      const b = { kind: 'robot', police: true, arrestBot: true, mesh: m, x: 0, z: 0, h: 0, hp: T.arrest.hp, dead: true, active: false, r: .45 * T.arrest.scale, top: 2.05 * T.arrest.scale, ph: 0, speed: 0, path: null, pathT: 0, pi: 0, deadT: 0, id: 'arrest' + i };
      b.die = () => { b.dead = true; b.deadT = 0; game.combat.spark(b.x, 1.8, b.z, 0, 1, 0, 40, [6, 4, 1.5]); const c = this.chases.find(c => c.bot === b); if (c) { c.bot = null; c.wait = T.arrest.respawn; if (c.h.isPlayer || c.h.ai) game.feed(`連行ロボが壊された。${T.arrest.respawn}秒後に次のロボが来る`, 'warn'); } };
      this.bots.push(b);
    }
  }
  reset() { for (const c of this.chases) this.release(c, true); this.chases = []; for (const b of this.bots) this.park(b); }
  park(b) { b.active = false; b.dead = true; b.leaving = false; b.mesh.visible = false; this.g.combat.remove(b); }
  say(c, kind) {
    const g = this.g, P = g.player, b = c.bot, h = c.h;
    if (!h.isPlayer && !(b && !P.dead && Math.hypot(b.x - P.x, b.z - P.z) < T.arrest.voiceR)) /* これより離れたプレイヤーには聞こえない（追われているのがプレイヤーなら常に聞こえる） */ return;
    g.feed(`🤖 連行ロボ「${pick(VOICE[kind], g.R).replace('{n}', h.isPlayer ? 'あなた' : h.s)}」`, kind === 'lost' ? 'warn' : 'bad');
  }
  wanted(h) { return this.chases.find(c => c.h === h); }
  /* 会議で連行が決まった（game.endMeeting から） */
  start(h, log) {
    const g = this.g, A = T.arrest; if (this.wanted(h)) return;
    const c = { h, bot: null, wait: 0, lost: 0, grab: 0, log, t: g.elapsed }; this.chases.push(c); h.wanted = true;
    if (!h.isPlayer && h.ai) { h.ai.arrestPlan = g.R() < (h.role === 'kuro' ? A.kuroFlee : A.shiroFlee) ? 'flee' : 'surrender'; }
    this.dispatch(c);
    if (h.isPlayer) { g.fx.banner('連行ロボが来る', 'つかまると退場。逃げ切るか、壊せ', 'lose'); g.sound.ui('alarm'); }
    else g.feed(`🚨 ${h.s}のところへ連行ロボが向かった`, 'warn');
  }
  dispatch(c) {
    const b = this.bots.find(b => !b.active); if (!b) { c.wait = 2; return; }
    const g = this.g, A = T.arrest, [x, z] = g.police.spawnPoint(c.h.x, c.h.z, A.spawn[0], A.spawn[1]);
    Object.assign(b, { x, z, h: Math.atan2(c.h.x - x, c.h.z - z), hp: A.hp, dead: false, active: true, leaving: false, speed: 0, path: null, deadT: 0 }); b.mesh.visible = true; b.mesh.rotation.set(0, 0, 0); b.mesh.position.y = 0; b.mesh.userData.visorM.color.setRGB(.5, 3, 8); g.combat.add(b);
    c.bot = b; c.lost = 0; c.grab = 0; c.lostSaid = false; if (!c.h.isPlayer) c.h.hostile?.add(b); this.say(c, 'go');
  }
  /* 連行の追跡を終える。caught：つかまった／それ以外は逃げ切り・死亡・逃亡 */
  release(c, quiet) { const h = c.h; h.wanted = false; h.hostile?.delete(c.bot); if (h.ai) h.ai.arrestPlan = null; if (c.bot && c.bot.active && !c.bot.dead) { c.bot.leaving = true; } this.chases = this.chases.filter(o => o !== c); if (!quiet && c.log) c.log.done = true; }
  update(dt) {
    const g = this.g, A = T.arrest, P = g.player;
    for (const c of [...this.chases]) {
      const h = c.h;
      if (h.dead || h.gone) { if (c.log && h.gone === 'escaped') c.log.out += '→ バスで逃げた'; else if (c.log && h.dead) c.log.out += '→ 倒れた'; this.release(c); continue; }
      if (!c.bot) { c.wait -= dt; if (c.wait <= 0) this.dispatch(c); continue; }
      const b = c.bot; const d = Math.hypot(h.x - b.x, h.z - b.z);
      const sees = d < A.sight && g.stealth.los(b.x, b.z, 2.2, h.x, h.z, 1.2);
      if (sees && c.sawBot !== b) { c.sawBot = b; this.say(c, 'see'); } /* ロボごとに最初に見つけたとき（追跡の時間の数え方は変えない） */ if (sees) c.lostSaid = false;
      if (c.seen && !sees && !c.lostSaid && c.lost + dt > A.giveUp / 3) { c.lostSaid = true; this.say(c, 'lost'); }
      if (sees) c.seen = true; c.lost = sees || !c.seen ? 0 : c.lost + dt; /* 一度見つけてから見失った時間で数える（まだ見つけていない間は探し続ける） */
      if (c.lost > A.giveUp) { g.feed(h.isPlayer ? '連行ロボを振り切った（まだ疑われている）' : `連行ロボは${h.s}を見失った`, h.isPlayer ? 'ok' : 'warn'); if (c.log) c.log.out += '→ 逃げ切った'; this.release(c); continue; }
      /* つかまる：すぐそばに grabTime 秒。車の中では無理 */
      if (d < A.grabR && !h.inCar && sees) { c.grab += dt; /* 建物の角越しにはつかめない（見通せるときだけ） */ if (c.grab - dt <= 0) { this.say(c, 'grab'); if (h.isPlayer) g.feed('連行ロボにつかまれている！ 振りほどけ', 'bad'); } } else c.grab = Math.max(0, c.grab - dt * 2);
      if (c.grab >= A.grabTime) { this.release(c, true); if (c.log) c.log.out += `→ 連行（${h.role === 'kuro' ? 'クロ' : 'シロ'}だった）`; g.arrestNow(h); continue; }
      this.move(b, h, sees, d, dt);
    }
    for (const b of this.bots) {
      if (!b.active) continue; const m = b.mesh, u = m.userData;
      if (b.dead) { b.deadT += dt; m.rotation.x = Math.min(1.5, b.deadT * 3); u.visorM.color.setRGB(.1, 0, 0); if (b.deadT > 6) this.park(b); continue; }
      if (b.leaving || !this.chases.some(c => c.bot === b)) { b.leaving = false; this.park(b); continue; }
    }
  }
  move(b, h, sees, d, dt) {
    const g = this.g, A = T.arrest, u = b.mesh.userData;
    let tx = h.x, tz = h.z;
    if (!sees) { if (!b.path || g.elapsed - b.pathT > 2.5) { b.path = g.nav.path(b.x, b.z, h.x, h.z); b.pi = 0; b.pathT = g.elapsed; } /* 試合の時間で数える（一時停止や早送りでずれないように） */ const p = b.path[b.pi]; if (p) { if (Math.hypot(p[0] - b.x, p[1] - b.z) < 1.5 && b.pi < b.path.length - 1) b.pi++; tx = p[0]; tz = p[1]; } } else b.path = null;
    const dx = tx - b.x, dz = tz - b.z; const want = d < A.grabR * .7 ? 0 : sees || h.ai?.arrestPlan === 'surrender' ? A.speed : A.search; /* 見失っている間は探しながら歩く。従って待っている人のところへは、まっすぐ急ぐ（待たせない） */
    b.speed += (want - b.speed) * Math.min(1, dt * 4); b.h += wrapH(Math.atan2(dx, dz) - b.h) * Math.min(1, dt * 6);
    let nx = b.x + Math.sin(b.h) * b.speed * dt, nz = b.z + Math.cos(b.h) * b.speed * dt;
    if (g.world.buildingAt(nx, nz)) { for (const o of [.8, -.8, 1.6, -1.6]) { const hh = b.h + o, ax = b.x + Math.sin(hh) * b.speed * dt, az = b.z + Math.cos(hh) * b.speed * dt; if (!g.world.buildingAt(ax, az)) { nx = ax; nz = az; break; } } }
    if (!g.world.buildingAt(nx, nz)) { b.x = nx; b.z = nz; }
    b.ph += dt * b.speed * 1.8; const s = Math.sin(b.ph), a = Math.min(1, b.speed / 3);
    u.lu.rotation.x = -s * a * .8; u.ru.rotation.x = s * a * .8; u.ll.rotation.x = Math.max(0, Math.sin(b.ph - 1.2)) * a; u.rl.rotation.x = Math.max(0, Math.sin(b.ph + 2)) * a;
    u.la.rotation.x = d < A.grabR * 1.5 ? -1.4 : s * a * .6; u.ra.rotation.x = d < A.grabR * 1.5 ? -1.4 : -s * a * .6; /* 近づくと両腕を前に出してつかみにいく */
    { const bl = Math.sin(performance.now() / 90) > 0; u.shR.visible = bl; u.shB.visible = !bl; }
    b.mesh.position.set(b.x, 0, b.z); b.mesh.rotation.set(0, b.h, 0);
  }
  /* AIの判断（game.decide から。true なら他の行動をしない）：従う人はその場で待つ。逃げる人は hostile にロボが入っているので、既存の「戦う／逃げる」が働く */
  decide(h) {
    const c = this.wanted(h); if (!c || !h.ai || h.ai.arrestPlan !== 'surrender') return false;
    if (this.g.avoid(h.x, h.z)) return false; /* 封鎖（予告中・封鎖済み）の地区の中なら、待たずに退避する（いつもの判断に任せる） */
    if (h.inCar) { this.g.aiExitCar(h); return true; } /* 車の中なら降りて待つ */
    h.ai.st = 'surrender'; h.ai.path = null; /* クロも、つかまるまでは無実だと言う（正体が分かるのは連行されたとき） */ if (!h.saidT || this.g.elapsed - h.saidT > 30) { h.saidT = this.g.elapsed; if (Math.hypot(h.x - this.g.player.x, h.z - this.g.player.z) < 40) this.g.feed(`${h.s}「${h.innoSaid ??= pick(h.def.inno) || 'おれじゃない……'}」`, ''); }
    return true;
  }
  /* 目的パネルの1行（プレイヤーが追われているとき） */
  hudRow(P) {
    const c = this.wanted(P); if (!c) return ''; const A = T.arrest;
    if (!c.bot) return `<div class="row small warning"><span class="red">🚨 連行が決まった</span><span>次の連行ロボまで <b>${Math.ceil(c.wait)}秒</b></span></div>`;
    const d = Math.hypot(c.bot.x - P.x, c.bot.z - P.z);
    return `<div class="row small warning${c.grab > 0 ? ' urgent' : ''}"><span class="red">🚨 連行ロボ ${Math.round(d)}m${c.grab > 0 ? ` <strong>つかまれている ${Math.round(c.grab / A.grabTime * 100)}%</strong>` : ''}</span><span>${c.lost > 0 ? `見失わせて <b>${Math.ceil(A.giveUp - c.lost)}秒</b>` : '見られている'}</span></div>`;
  }
  marks(out) {
    for (const c of this.chases) { out.push({ x: c.h.x, z: c.h.z, c: '#ffffff', s: 'tri', edge: true, blink: true, big: c.h.isPlayer, label: c.h.isPlayer ? '' : '連行対象', lg: '連行の対象' }); if (c.bot && !c.bot.dead) out.push({ x: c.bot.x, z: c.bot.z, c: '#4aa8ff', s: 'sq', edge: c.h.isPlayer, big: true, label: '連行ロボ', lg: '連行ロボ' }); }
  }
  tags(camera) {
    const g = this.g;
    this.bots.forEach((b, i) => { const t = g.tag('arb' + i, 'site'); if (!b.active || b.dead) { g.place(t, 0, 0, 0, camera, 1, '', 0); return; } const c = this.chases.find(c => c.bot === b); g.place(t, b.x, 3.2, b.z, camera, 80, `<span class="bx">連行ロボ</span>${c ? c.h.s : ''}${c && c.grab > 0 ? ` つかみ ${Math.round(c.grab / T.arrest.grabTime * 100)}%` : ''}`); });
  }
}
