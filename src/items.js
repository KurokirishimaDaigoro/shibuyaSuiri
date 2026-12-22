// 凶器探知機と防犯ブザー（2026-12-22 kawa さんの依頼）
// 凶器探知機：買うとすぐに T.items.detTime 秒、拳銃かナイフを持っている人が地図に映る（シロもクロも買える。武器はシロも拾えるので、映っただけでは決め手にならない）
// 防犯ブザー：持ち主が襲われると鳴り、その場所が全員の地図に T.items.buzzTime 秒、強く出る（1回きり）。
//   持ち主が倒れると、ブザーはその場に落ちて鳴り続ける。近くで E を長押しすると壊せる（クロの対抗手段）。壊すところを見られると、会議で証言される
import * as THREE from 'three';
import { T } from './tuning.js';

function buzzerMesh() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(.1, .16, .05).translate(0, .08, 0), new THREE.MeshStandardMaterial({ color: 0xffc400, roughness: .5 })));
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(.035, 8, 6).translate(0, .17, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, .4, .3), toneMapped: false }));
  g.add(lamp); g.userData.lamp = lamp; g.traverse(o => { if (o.isMesh) o.layers.enableAll(); });
  return g;
}

export class Items {
  constructor(g) { this.g = g; this.rings = []; }
  reset() { for (const r of this.rings) if (r.mesh) this.g.scene.remove(r.mesh); this.rings = []; for (const h of this.g.all) { h.buzzer = 0; h.buzzBought = false; h.detT = 0; } this.soundT = 0; }
  /* ショップの商品 */
  shopItems(h) {
    const I = T.items;
    return [
      ['detector', `凶器探知機（買うとすぐに${I.detTime}秒、拳銃かナイフを持っている人が地図に映る）`, I.detPrice, h.detT > 0 ? '使っている' : ''],
      ['buzzer', `防犯ブザー（襲われると鳴り、場所が全員の地図に出る。1回きり）`, I.buzzPrice, h.buzzer ? '持っている' : ''],
    ];
  }
  bought(h, k) {
    if (k === 'detector') { h.detT = T.items.detTime; if (h.isPlayer) this.g.feed(`📡 凶器探知機：${T.items.detTime}秒、凶器を持っている人が地図に映る`, 'ok'); }
    else if (k === 'buzzer') { h.buzzer = 1; h.buzzBought = true; }
  }
  /* 襲われたとき（game.onCombat の先頭から呼ぶ） */
  onCombat(e) {
    if (e.type !== 'hurt' && e.type !== 'kill') return; const v = e.victim, a = e.killer;
    /* 鳴っている間に持ち主が倒れた：その場に落ちて、壊されるまで鳴り続ける */
    if (e.type === 'kill' && v?.def) { const r = this.rings.find(r => r.owner === v && !r.dropped && !r.broke && r.t > 0); if (r) { r.dropped = true; r.t = Infinity; r.x = v.x; r.z = v.z; r.zone = this.g.zone(v.x, v.z); r.mesh = buzzerMesh(); r.mesh.position.set(v.x + .5, 0, v.z + .3); this.g.scene.add(r.mesh); return; } }
    if (!v?.def || !v.buzzer || !a || a === v) return;
    v.buzzer = 0; const g = this.g, killed = e.type === 'kill';
    const r = { x: v.x, z: v.z, t: killed ? Infinity : T.items.buzzTime, owner: v, zone: g.zone(v.x, v.z), at: g.elapsed, dropped: killed, broke: null, prog: 0 };
    if (killed) { r.mesh = buzzerMesh(); r.mesh.position.set(v.x + .5, 0, v.z + .3); g.scene.add(r.mesh); }
    this.rings.push(r); this.soundT = 0;
    g.feed(`📢 防犯ブザーが鳴った：${r.zone}（${v.isPlayer ? 'あなたのブザー' : v.s + 'のブザー'}）`, 'warn');
    /* 近くのシロの AI が様子を見に行く（いちばん近い buzzGo 人） */
    const near = g.all.filter(h => h.role === 'shiro' && !h.mod && !h.isPlayer && !h.dead && !h.gone && h !== v && h.ai && Math.hypot(h.x - r.x, h.z - r.z) < T.items.buzzReact).sort((p, q) => Math.hypot(p.x - r.x, p.z - r.z) - Math.hypot(q.x - r.x, q.z - r.z));
    for (const h of near.slice(0, T.items.buzzGo)) h.ai.buzzTo = r;
  }
  ringing() { return this.rings.filter(r => r.t > 0 && !r.broke); }
  update(dt) {
    const g = this.g, P = g.player;
    for (const h of g.all) if (h.detT > 0) h.detT = Math.max(0, h.detT - dt);
    for (const r of this.rings) { if (r.t > 0 && !r.broke) r.t -= dt; if (r.mesh) r.mesh.userData.lamp.visible = !r.broke && Math.sin(g.elapsed * 14) > 0; }
    const on = this.ringing(); if (!on.length) return;
    this.soundT -= dt; if (this.soundT <= 0) { this.soundT = T.items.buzzBeep; const d = Math.min(...on.map(r => Math.hypot(r.x - P.x, r.z - P.z))); if (d < T.items.buzzHear) g.sound.tone(2900, 2500, .22 * (1 - d / T.items.buzzHear), .22, 'square'); }
  }
  /* 会議のあと：落ちたブザーは片付ける（遺体と一緒に回収される） */
  clearDropped() { for (const r of this.rings) if (r.dropped) { r.t = 0; if (r.mesh) { this.g.scene.remove(r.mesh); r.mesh = null; } } }
  /* 落ちたブザーを壊す。見ている人がいれば「防犯ブザーを壊すのを見た」と残る */
  breakRing(h, r) {
    const g = this.g; r.broke = h; r.brokeAt = g.elapsed; if (r.mesh) { g.scene.remove(r.mesh); r.mesh = null; }
    const w = g.stealth.witnesses(r.x, r.z, h, g.all.filter(o => !o.dead && !o.gone && o !== h)); if (w.named.length) g.witness({ mobs: [], named: w.named }, h, 'buzz', r.x, r.z);
    g.feed(h.isPlayer ? '🔇 防犯ブザーを壊した' : `🔇 ${r.zone}の防犯ブザーが止まった`, h.isPlayer ? 'ok' : 'warn');
  }
  nearDropped(h, d0 = T.items.breakR) { return this.rings.find(r => r.dropped && !r.broke && r.t > 0 && Math.hypot(r.x - h.x, r.z - h.z) < d0); }
  /* プレイヤーの E 長押し：落ちたブザーを壊す */
  action(P) {
    if (P.dead || P.ghost) return null; const r = this.nearDropped(P); if (!r) return null;
    return { label: `🔇 防犯ブザーを壊す（${T.items.breakTime}秒）`, key: 'E長押し', hold: true, pv: () => r.prog, run: (dt) => { r.prog += dt / T.items.breakTime; if (r.prog >= 1) this.breakRing(P, r); } };
  }
  /* AI（game.decide から）。true ならほかの行動をしない */
  decide(h) {
    const g = this.g, A = h.ai; if (!A) return false;
    /* クロ：人目がなければ、近くで鳴っている落ちたブザーを壊しに行く */
    if ((h.role === 'kuro' || h.mod) && !g.sudden) {
      const r = this.rings.find(r => r.dropped && !r.broke && r.t > 0 && Math.hypot(r.x - h.x, r.z - h.z) < T.items.aiBreakR);
      if (r && (A.st === 'buzzbreak' || g.R() < T.items.aiBreakP)) {
        if (g.stealth.witnesses(r.x, r.z, h, g.all.filter(o => o.def && !o.dead && !o.gone && o !== h)).named.length) { if (A.st === 'buzzbreak') A.st = 'idle'; return false; }
        if (Math.hypot(r.x - h.x, r.z - h.z) < T.items.breakR) { r.prog += T.ai.decide / T.items.breakTime; A.path = null; A.st = 'buzzbreak'; if (r.prog >= 1) { this.breakRing(h, r); A.st = 'idle'; } return true; }
        if (A.st !== 'buzzbreak' || !A.path) { g.goTo(h, r.x, r.z, 'buzzbreak', true); } A.st = 'buzzbreak'; return true;
      }
      if (A.st === 'buzzbreak') A.st = 'idle';
    }
    /* シロ：ブザーが鳴った場所を見に行く */
    const b = A.buzzTo; if (!b) return false;
    if (b.t <= 0 || b.broke || g.elapsed - b.at > T.items.buzzCheck || Math.hypot(b.x - h.x, b.z - h.z) < 4) { A.buzzTo = null; if (A.st === 'buzzgo') A.st = 'idle'; return false; }
    if (A.st !== 'buzzgo' || !A.path) g.goTo(h, b.x, b.z, 'buzzgo', true); return true;
  }
  /* 会議：ブザーの記録（時刻と場所。壊されたかどうか） */
  meetingLines(ago) {
    const g = this.g, out = [];
    for (const r of this.rings.filter(r => g.elapsed - r.at < T.items.buzzKeep && !r.told)) { r.told = true;
      out.push([null, `防犯ブザー（${ago(g.elapsed - r.at)}${g.elapsed - r.at < 50 ? '' : '前'}）：${r.zone}で${r.owner.s}のブザーが鳴った${r.dropped ? (r.broke ? `。倒れた後も鳴っていたが、${Math.max(1, Math.round(r.brokeAt - r.at))}秒ほどで誰かに壊された` : '。倒れた後も鳴り続けていた') : '。本人は無事だった'}`]); }
    return out;
  }
  marks(out) {
    const g = this.g, P = g.player;
    for (const r of this.ringing()) out.push({ x: r.x, z: r.z, c: '#ff2a2a', big: true, blink: true, edge: true, label: 'ブザー', lg: '防犯ブザーが鳴っている場所' });
    if (P.detT > 0) for (const h of g.all) { if (h === P || h.dead || h.gone || !h.def || h.ghost) continue; if (h.hasGun || h.hasKnife) out.push({ x: h.x, z: h.z, c: '#ff9a1a', edge: true, label: h.hasGun ? '銃' : '刃物', lg: '凶器を持っている人（探知機）' }); }
  }
}
