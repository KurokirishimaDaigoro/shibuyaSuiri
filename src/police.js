// 警察：手配度（★）、サーチライト付きドローン、警備ロボ
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { T } from './tuning.js';
import { cityStd } from './stdmat.js';

const wrapH = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function droneMesh() {
  const g = new THREE.Group();
  const shell = cityStd({ color: 0xd8dde4, roughness: .35, metalness: .5 }, 1.2), dark = cityStd({ color: 0x15171b, roughness: .6, metalness: .4 }, 1.2);
  const body = new THREE.Mesh(new THREE.SphereGeometry(.42, 14, 10).scale(1, .38, 1.25), shell); g.add(body);
  const belly = new THREE.Mesh(new THREE.CylinderGeometry(.16, .2, .16, 12).translate(0, -.18, .1), dark); g.add(belly);
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(.12, .1, .04, 12).translate(0, -.27, .1), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 6, 5.5), toneMapped: false })); g.add(lamp);
  const rotors = [];
  for (const [x, z] of [[.62, .62], [-.62, .62], [.62, -.62], [-.62, -.62]]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(.05, .05, .82).rotateY(Math.atan2(x, z)).translate(x / 2, 0, z / 2), dark); g.add(arm);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, .08, 8).translate(x, .04, z), dark); g.add(hub);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.3, .025, 6, 20).rotateX(Math.PI / 2).translate(x, .07, z), shell); g.add(ring);
    const r = new THREE.Mesh(new THREE.BoxGeometry(.52, .01, .06), new THREE.MeshStandardMaterial({ color: 0x222222, transparent: true, opacity: .6 })); r.position.set(x, .09, z); g.add(r); rotors.push(r);
  }
  const red = new THREE.Mesh(new THREE.SphereGeometry(.06, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(8, .3, .3), toneMapped: false })); red.position.set(.32, .05, -.35); g.add(red);
  const blue = new THREE.Mesh(new THREE.SphereGeometry(.06, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(.3, .8, 8), toneMapped: false })); blue.position.set(-.32, .05, -.35); g.add(blue);
  // 光の柱（立体の円錐、下へ行くほど薄くなる）
  const beamMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uA: { value: .5 } },
    vertexShader: 'varying float vY; void main(){ vY=uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying float vY; uniform float uA; void main(){ float a=pow(vY,1.6)*uA*.22; gl_FragColor=vec4(vec3(.85,.9,1.)*a,1.); }' });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.12, 3.4, 1, 24, 1, true).translate(0, -.5, 0), beamMat); g.add(beam);
  g.userData = { rotors, red, blue, beam };
  return g;
}

/* 相手を追う道。now＝秒の時計。
   ・相手が大きく動くまでは同じ道を歩き切る（同じくらいの長さの道が2本あると、引き直すたびに行き先が入れ替わって、行ったり来たりする）
   ・引き直したら、もう通り過ぎた点は飛ばす（毎回後ろの交差点へ戻ると、同じ場所を回り続ける）。次の点まで建物にさえぎられないときだけ（まだ通っていない曲がり角は飛ばさない） */
export function chasePath(r, nav, st, tx, tz, now) {
  const C = T.chase;
  if (now - (r.markT ?? -9) > C.stuckT || now < r.markT) { if (r.path && r.markT >= 0 && now >= r.markT && now - r.markT < C.stuckT * 2 && Math.hypot(r.x - r.markX, r.z - r.markZ) < C.stuckR) { r.dodgeS = -(r.dodgeS || 1); r.dodgeT = now + C.dodge; } r.markT = now; r.markX = r.x; r.markZ = r.z; } /* 建物の角に押し付けたまま動けないとき */
  const P0 = r.path, age = now - r.pathT, end = P0?.[P0.length - 1];
  const done = P0 && Math.hypot(end[0] - r.x, end[1] - r.z) < 2; /* 終点に着いたのに見つからない：立ち止まらずに引き直す */
  if (P0 && !(age > C.repath && (done || Math.hypot(end[0] - tx, end[1] - tz) > C.moved)) && age < C.stale) return;
  const P = r.path = nav.path(r.x, r.z, tx, tz); let i = 0;
  while (i < P.length - 1 && Math.hypot(P[i + 1][0] - r.x, P[i + 1][1] - r.z) < Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) + .5 && st.los(r.x, r.z, .6, P[i + 1][0], P[i + 1][1], .6)) i++;
  r.pi = i; r.pathT = now;
}
/* 引っかかったときに、進む向きへ足す角度 */
export const dodge = (r, now) => { const left = (r.dodgeT ?? -1) - now; return left > 0 && left <= T.chase.dodge ? r.dodgeS * T.chase.dodgeTurn : 0; }; /* 試合をやり直すと時計が0に戻るので、残りが長すぎるものは前の試合の記録として無視する */
export function robotMesh(escort = false) {
  const root = new THREE.Group(); const body = new THREE.Group(); root.add(body);
  const plate = cityStd({ color: 0xc9d1dc, roughness: .3, metalness: .45 }, 1.6), navy = cityStd({ color: 0x1b2c5a, roughness: .4, metalness: .5 }, 1.4), joint = cityStd({ color: 0x111316, roughness: .5, metalness: .6 }, 1.2), stripe = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: new THREE.Color(.1, .6, 2.6) });
  const visorM = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, .4, .3), toneMapped: false });
  const hips = new THREE.Group(); hips.position.y = 1.0; body.add(hips);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(.62, .62, .38).translate(0, .42, 0), plate); hips.add(torso);
  hips.add(new THREE.Mesh(new THREE.BoxGeometry(.64, .2, .4).translate(0, .2, 0), navy));
  const lampR = new THREE.MeshBasicMaterial({ color: new THREE.Color(8, .3, .3), toneMapped: false }), lampB = new THREE.MeshBasicMaterial({ color: new THREE.Color(.3, .9, 9), toneMapped: false });
  const shR = new THREE.Mesh(new THREE.BoxGeometry(.14, .06, .14).translate(.4, .79, 0), lampR), shB = new THREE.Mesh(new THREE.BoxGeometry(.14, .06, .14).translate(-.4, .79, 0), lampB); hips.add(shR, shB);
  const badge = new THREE.Mesh(new THREE.BoxGeometry(.5, .1, .02).translate(0, .42, -.34), stripe); hips.add(badge);
  const chest = new THREE.Mesh(new THREE.BoxGeometry(.5, .08, .02).translate(0, .55, .2), stripe); hips.add(chest);
  const pack = new THREE.Mesh(new THREE.BoxGeometry(.44, .4, .16).translate(0, .45, -.25), joint); hips.add(pack);
  const head = new THREE.Group(); head.position.y = .8; hips.add(head);
  head.add(new THREE.Mesh(new THREE.BoxGeometry(.32, .26, .3).translate(0, .13, 0), plate));
  const visor = new THREE.Mesh(new THREE.BoxGeometry(.28, .06, .02).translate(0, .15, .155), visorM); head.add(visor);
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(.01, .01, .22, 4).translate(.1, .37, -.05), joint); head.add(ant);
  const mk = (x, y, l1, l2, w) => { const a = new THREE.Group(); a.position.set(x, y, 0); a.add(new THREE.Mesh(new THREE.BoxGeometry(w, l1, w).translate(0, -l1 / 2, 0), plate)); const b = new THREE.Group(); b.position.y = -l1; a.add(b); b.add(new THREE.Mesh(new THREE.BoxGeometry(w * .85, l2, w * .85).translate(0, -l2 / 2, 0), joint)); b.add(new THREE.Mesh(new THREE.SphereGeometry(w * .6, 8, 6), joint)); return [a, b]; };
  const [lu, ll] = mk(.17, 0, .48, .48, .16), [ru, rl] = mk(-.17, 0, .48, .48, .16), [la, lf] = mk(.4, .66, .34, .32, .12), [ra, rf] = mk(-.4, .66, .34, .32, .12);
  for (const f of [ll, rl]) f.add(new THREE.Mesh(new THREE.BoxGeometry(.2, .08, .32).translate(0, -.5, .06), joint));
  const gun = new THREE.Mesh(new THREE.BoxGeometry(.08, .34, .1).translate(0, -.38, .02), joint); rf.add(gun);
  if (escort) {
    // Amber armour and luminous double chevrons read from either side at night.
    plate.color.set(0xed891e);
    navy.color.set(0x213044);
    stripe.emissive.setRGB(.3, 1.7, 3);
    lampR.color.copy(lampB.color);
    const bars = [];
    for (const side of [-1, 1]) {
      for (const y of [.39,.55]) {
        bars.push(new THREE.BoxGeometry(.25,.055,.025)
          .rotateZ(side*.44).translate(side*.105,y,0));
      }
    }
    chest.geometry = badge.geometry = mergeGeometries(bars);
    chest.position.z = .2;
    badge.position.z = -.35;
    // Merge fixed shoulder guards into the torso to keep the draw count unchanged.
    torso.geometry = mergeGeometries([torso.geometry, ...[-1,1].map(side =>
      new THREE.BoxGeometry(.28,.26,.49).rotateZ(-side*.18).translate(side*.4,.65,0))]);
    shR.position.y = shB.position.y = .055;
  }
  hips.add(lu, ru, la, ra);
  root.userData = { hips, lu, ll, ru, rl, la, lf, ra, rf, head, visorM, shR, shB };
  root.scale.setScalar(1.12);
  root.traverse(o => { if (o.isMesh) o.layers.enableAll(); });
  return root;
}

export class Police {
  constructor(scene, world, combat, stealth, sound, nav) {
    this.nav = nav; this.scene = scene; this.W = world; this.combat = combat; this.st = stealth; this.sound = sound;
    this.heat = new Map(); this.drones = []; this.robots = []; this.target = null; this.tmp = new THREE.Vector3(); this.tmp2 = new THREE.Vector3();
    for (let i = 0; i < 4; i++) { const m = droneMesh(); m.visible = false; scene.add(m); this.drones.push({ kind: 'drone', mesh: m, active: false, x: 0, y: 40, z: 0, h: 0, hp: 60, dead: false, r: .7, ang: i * 1.6, sees: false, id: 'drone' + i }); }
    for (let i = 0; i < 4; i++) { const m = robotMesh(); m.visible = false; scene.add(m); this.robots.push({ kind: 'robot', mesh: m, active: false, x: 0, z: 0, h: 0, hp: T.hp.robot, dead: true, r: .45, top: 2.05, ph: 0, cd: 0, speed: 0, sees: false, id: 'robot' + i, deadT: 0 }); }
    for (const u of [...this.drones, ...this.robots]) { u.die = () => this.destroy(u); u.police = true; }
  }
  /* 手配度が上がったときの警察の放送（プレイヤーだけ。say は main.js が game.feed につなぐ） */
  announce(n) {
    const L = ['', '治安ドローン「通報を受信。付近を捜索します」', '治安ドローン「対象の特徴を照合中。その場を動かないでください」', '警備ロボ「出動。抵抗した場合は記録されます」', '警備ロボ「増援を要請。渋谷区全域に警戒を発令」', '警備ロボ「最高警戒。……逃げ場はありません」'];
    if (L[n]) this.say?.(`🚓 ${L[n]}`, 'bad');
  }
  stars(a) { const h = this.heat.get(a); return h ? Math.ceil(h.stars - 1e-6) : 0; }
  info(a) { return this.heat.get(a); }
  add(a, n, x, z, seen = true) {
    let h = this.heat.get(a); if (!h) this.heat.set(a, h = { stars: 0, x: a.x, z: a.z, evade: 0, flash: false });
    const before = Math.ceil(h.stars); h.stars = Math.min(T.heat.maxStars, h.stars >= n ? h.stars + T.heat.bump : n); // 罪の重さで段階が決まり、重ねるたびに少し上がる
    if (seen) { h.x = x ?? a.x; h.z = z ?? a.z; } h.evade = 0;
    if (Math.ceil(h.stars) > before && a.isPlayer) { this.sound?.ui('star'); this.announce(Math.ceil(h.stars)); }
  }
  clear(a) { this.heat.delete(a); }
  reset() { this.heat.clear(); for (const d of this.drones) { d.active = false; d.mesh.visible = false; } for (const r of this.robots) { if (r.active) this.combat.remove(r); r.active = false; r.mesh.visible = false; r.dead = true; } }
  destroy(u) {
    u.dead = true; this.combat.spark(u.x, u.kind === 'drone' ? u.y : 1.4, u.z, 0, 1, 0, 30, [6, 4, 1.5]);
    if (u.kind === 'drone') { u.fallV = 0; } else u.deadT = 0;
  }
  spawnPoint(tx, tz, rmin, rmax) {
    for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28, r = rmin + Math.random() * (rmax - rmin); const x = tx + Math.cos(a) * r, z = tz + Math.sin(a) * r; if (Math.abs(x) > this.W.R - 30 || Math.abs(z) > this.W.R - 30) continue; if (this.W.road(x, z) > .5 && !this.W.buildingAt(x, z)) return [x, z]; }
    return [tx + 60, tz];
  }
  // 誰を追うか：★が一番高い者（同じならプレイヤー）
  pickTarget() { let best = null, bs = 0; for (const [a, h] of this.heat) { if (a.dead || a.gone) continue; const s = h.stars + (a.isPlayer ? .1 : 0); if (s > bs) { bs = s; best = a; } } return best; }
  update(dt, dyn, focus) {
    const tgt = this.pickTarget(); this.target = tgt; const h = tgt && this.heat.get(tgt); const stars = h ? Math.ceil(h.stars) : 0;
    const wantD = stars >= 1 ? Math.min(4, 1 + Math.floor(stars / 2)) : 0, wantR = stars >= 3 ? Math.min(4, stars - 2) : 0; // ★1〜2はドローンの捜索だけ、★3から警備ロボ
    let seen = false;
    // ---- ドローン ----
    let di = 0;
    for (const d of this.drones) {
      const m = d.mesh;
      if (d.dead) { d.fallV += 12 * dt; d.y -= d.fallV * dt; m.position.y = d.y; m.rotation.z += dt * 4; if (d.y < .3) { d.dead = false; d.active = false; m.visible = false; this.combat.remove(d); } continue; }
      if (!d.active && di < wantD && tgt) { d.active = true; d.hp = 60; const [x, z] = this.spawnPoint(h.x, h.z, 45, 70); d.x = x; d.z = z; d.y = T.police.droneH + 8; m.visible = true; this.combat.add(d); }
      if (d.active) di++;
      if (!d.active) continue;
      const leaving = !tgt || di > wantD;
      let tx, tz;
      if (leaving) { d.sees = false; tx = d.x + Math.sin(d.h) * 50; tz = d.z + Math.cos(d.h) * 50; d.y += dt * 6; if (d.y > 70) { d.active = false; m.visible = false; this.combat.remove(d); continue; } }
      else {
        d.ang += dt * .5; const searching = h.evade > 1.5; const rr = searching ? 10 + (d.id.charCodeAt(5) % 3) * 5 : 1.5 + di * 2; /* 追跡中も少し離れて回り（見つける範囲 7m×見えやすさ の内側）、2台が真上で重ならない */
        tx = (searching ? h.x : tgt.x) + Math.cos(d.ang + di) * rr; tz = (searching ? h.z : tgt.z) + Math.sin(d.ang + di) * rr;
        d.y += (T.police.droneH + di * 1.5 + Math.sin(d.ang * 1.3) * 1.5 - d.y) * Math.min(1, dt);
      }
      const dx = tx - d.x, dz = tz - d.z, dd = Math.hypot(dx, dz); const sp = Math.min(T.police.droneSpeed, dd * 1.4);
      if (dd > .1) { d.x += dx / dd * sp * dt; d.z += dz / dd * sp * dt; d.h += wrapH(Math.atan2(dx, dz) - d.h) * Math.min(1, dt * 2); }
      m.position.set(d.x, d.y, d.z); m.rotation.set(Math.min(.35, sp * .03), d.h, 0, 'YXZ');
      const u = m.userData; for (const r of u.rotors) r.rotation.y += dt * 60; const bl = Math.sin(performance.now() / 120 + di) > 0; u.red.visible = bl; u.blue.visible = !bl;
      // サーチライト：真下より少し前
      const sx = d.x + Math.sin(d.h) * 2, sz = d.z + Math.cos(d.h) * 2; u.beam.scale.set(1, d.y, 1); u.beam.material.uniforms.uA.value = leaving ? .2 : .6;
      u.beam.rotation.set(-m.rotation.x, 0, 0);
      dyn.push({ x: d.x, y: d.y - .3, z: d.z, r: 24, g: 26, b: 30, rad: d.y + 10, dx: (sx - d.x) / d.y, dy: -1, dz: (sz - d.z) / d.y, cut: .975 });
      // 見つけたか：光の輪の近く、または近くで目立つ行動
      if (!leaving && tgt) {
        const hd = Math.hypot(tgt.x - d.x, tgt.z - d.z); const v = this.st.visibility(tgt) * (tgt.skill === 'hacker' ? .7 : 1);
        // 人混みでしゃがむ（見えやすさ T.police.droneLose 未満）と、真上にいても見分けられない
        d.sees = v >= T.police.droneLose && (hd < 7 * v || hd < T.police.droneSight * v * .6) && this.st.los(d.x, d.z, d.y - .5, tgt.x, tgt.z, 1.2);
        if (d.sees) seen = true;
      }
    }
    // ---- 警備ロボ ----
    let ri = 0;
    for (const r of this.robots) {
      const m = r.mesh, u = m.userData;
      if (r.active && r.dead) { r.deadT += dt; m.rotation.x = Math.min(1.5, r.deadT * 3); m.position.y = Math.min(.3, r.deadT); u.visorM.color.setRGB(.2, 0, 0); if (r.deadT > 6) { r.active = false; m.visible = false; this.combat.remove(r); } continue; }
      if (!r.active && ri < wantR && tgt) { const [x, z] = this.spawnPoint(h.x, h.z, 32, 50); r.x = x; r.z = z; r.path = null; r.active = true; r.dead = false; r.hp = T.hp.robot; r.deadT = 0; m.visible = true; m.rotation.set(0, 0, 0); m.position.y = 0; u.visorM.color.setRGB(7, .4, .3); this.combat.add(r); }
      if (!r.active) continue; ri++;
      const leaving = !tgt || ri > wantR;
      if (leaving && Math.hypot(r.x - focus.x, r.z - focus.z) > 60) { r.active = false; r.dead = true; m.visible = false; this.combat.remove(r); continue; }
      let tx = leaving ? r.x + Math.sin(r.h) * 10 : (h.evade > 1 ? h.x : tgt.x), tz = leaving ? r.z + Math.cos(r.h) * 10 : (h.evade > 1 ? h.z : tgt.z);
      // 見えていない間は道路グラフで回り込む
      if (!leaving && !r.sees && this.nav) {
        r.clock = (r.clock || 0) + dt; chasePath(r, this.nav, this.st, tx, tz, r.clock);
        const p = r.path[r.pi]; if (p) { if (Math.hypot(p[0] - r.x, p[1] - r.z) < 1.5 && r.pi < r.path.length - 1) r.pi++; tx = p[0]; tz = p[1]; }
      } else r.path = null;
      const dx = tx - r.x, dz = tz - r.z, dd = Math.hypot(dx, dz);
      r.sees = !leaving && tgt && !tgt.inCar && Math.hypot(tgt.x - r.x, tgt.z - r.z) < T.police.robotRange * 1.6 * Math.max(.5, this.st.visibility(tgt)) && this.st.los(r.x, r.z, 1.7, tgt.x, tgt.z, 1.2);
      if (r.sees) seen = true;
      const shootNow = r.sees && Math.hypot(tgt.x - r.x, tgt.z - r.z) < T.police.robotRange;
      let want = shootNow ? 0 : leaving ? 2 : Math.min(T.police.robotSpeed, dd > 3 ? T.police.robotSpeed : 0);
      r.speed += (want - r.speed) * Math.min(1, dt * 4);
      const wantH = Math.atan2(dx, dz) + (r.path ? dodge(r, r.clock) : 0); r.h += wrapH(wantH - r.h) * Math.min(1, dt * 6);
      // 建物にぶつかったら左右に回り込む
      let nx = r.x + Math.sin(r.h) * r.speed * dt, nz = r.z + Math.cos(r.h) * r.speed * dt;
      if (this.W.buildingAt(nx, nz)) { for (const o of [.8, -.8, 1.6, -1.6]) { const hh = r.h + o; const ax = r.x + Math.sin(hh) * r.speed * dt, az = r.z + Math.cos(hh) * r.speed * dt; if (!this.W.buildingAt(ax, az)) { nx = ax; nz = az; break; } } }
      if (!this.W.buildingAt(nx, nz)) { r.x = nx; r.z = nz; }
      r.cd -= dt;
      if (shootNow && r.cd <= 0) {
        r.cd = T.police.robotCd * (.8 + Math.random() * .5);
        const o = this.tmp.set(r.x + Math.sin(r.h) * .5 - Math.cos(r.h) * .4, 1.35, r.z + Math.cos(r.h) * .5 + Math.sin(r.h) * .4);
        const d = this.tmp2.set(tgt.x - o.x, 1.1 - (tgt.crouch || 0) * .4 - o.y, tgt.z - o.z).normalize();
        this.combat.shoot(r, o, d, { dmg: T.police.robotDmg, spread: T.police.robotSpread, col: [7, .6, .4], robot: true, noShell: true });
      }
      // 歩行アニメ
      r.ph += dt * r.speed * 2.2; const s = Math.sin(r.ph), a = Math.min(1, r.speed / 3);
      u.lu.rotation.x = -s * a * .8; u.ru.rotation.x = s * a * .8; u.ll.rotation.x = Math.max(0, Math.sin(r.ph - 1.2)) * a; u.rl.rotation.x = Math.max(0, Math.sin(r.ph + 2)) * a;
      u.la.rotation.x = s * a * .6; u.ra.rotation.x = shootNow ? -1.5 : -s * a * .6; u.hips.position.y = 1 + Math.abs(Math.cos(r.ph)) * .04 * a;
      u.visorM.color.setRGB(shootNow ? 9 : 6, .4, .3); { const bl = Math.sin(performance.now() / 110 + ri * 1.7) > 0; u.shR.visible = bl; u.shB.visible = !bl; }
      m.position.set(r.x, 0, r.z); m.rotation.set(0, r.h, 0);
    }
    // ---- 手配度の減衰（見られていない時間が続くと解除）----
    for (const [a, hh] of this.heat) {
      if (a.dead || a.gone) { this.heat.delete(a); continue; }
      const lim = T.heat.evadeBase + T.heat.evadePerStar * Math.ceil(hh.stars); hh.sayT = Math.max(0, (hh.sayT || 0) - dt);
      if (a === tgt && seen) { if (a.isPlayer && hh.lost && hh.sayT <= 0) { this.say?.('🚓 治安ドローン「対象を再確認。追跡を再開」', 'bad'); hh.sayT = 8; } hh.lost = false; hh.evade = 0; hh.x = a.x; hh.z = a.z; hh.flash = false; }
      else {
        hh.evade += dt; hh.flash = true;
        /* 見失ったことを放送で伝える（このまま隠れていれば手配が解ける、が分かるように） */
        if (a.isPlayer && !hh.lost && hh.evade > 2 && hh.sayT <= 0) { hh.lost = true; hh.sayT = 8; this.say?.(`🚓 治安ドローン「対象を見失った。最後に見た地点を捜索中」（あと${Math.ceil(lim - hh.evade)}秒見つからなければ手配が解ける）`, 'warn'); }
        if (hh.evade > lim) { this.heat.delete(a); if (a.isPlayer) a.onEvade?.(); }
      }
    }
    let dn = 1e9; for (const d of this.drones) if (d.active) dn = Math.min(dn, Math.hypot(d.x - focus.x, d.z - focus.z));
    const ps = [...this.heat.keys()].find(a => a.isPlayer); this.sound?.police(ps ? this.stars(ps) : 0, dn);
    return seen;
  }
}
