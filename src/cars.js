import { uploadSlots, clearUploadedSlots } from './instanceUpload.js';
import { occupied, pillarContact } from './trafficSafety.js';
import { T } from './tuning.js';
// 車：立体モデル（押し出しボディ＋ガラスの客室＋タイヤ＋灯火）、交通AI、プレイヤーの運転
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { carMaterial } from './shaders.js';
import { rng, hash, MAJOR } from './world.js';

const left = (dx, dz) => [dz, -dx];

function tag(g, part) {
  let n = g.attributes.position.count;
  // 結合する全パーツをインデックス形式に統一。押し出し面は元の順序を維持。
  if (!g.index) {
    const indices = new Uint16Array(n);
    for (let i = 0; i < n; i++) indices[i] = i;
    g.setIndex(new THREE.BufferAttribute(indices, 1));
  }
  // Wheel cap centres and adjacent extruded triangles repeat vertices.
  // Compare the exact float bits within each part to preserve hard edges.
  if (g.type === 'CylinderGeometry' || g.type === 'ExtrudeGeometry') {
    const {position, normal} = g.attributes;
    const bits = a => new Uint32Array(a.buffer, a.byteOffset, a.length);
    const p = bits(position.array), v = bits(normal.array);
    const remap = new Uint16Array(n);
    let used = 0;
    for (let i = 0; i < n; i++) {
      const a = i * 3;
      let j = used - 1;
      const start = Math.max(0, used - 8);
      for (; j >= start; j--) {
        const b = j * 3;
        if (p[a] === p[b] && p[a+1] === p[b+1] && p[a+2] === p[b+2] &&
            v[a] === v[b] && v[a+1] === v[b+1] && v[a+2] === v[b+2]) break;
      }
      if (j < start) {
        j = used++;
        if (i !== j) {
          p.copyWithin(j * 3, a, a + 3);
          v.copyWithin(j * 3, a, a + 3);
        }
      }
      remap[i] = j;
    }
    const index = g.index.array;
    for (let i = 0; i < index.length; i++) index[i] = remap[index[i]];
    n = used;
    // mergeGeometries copies only these compact views into the final buffers.
    g.setAttribute('position', new THREE.BufferAttribute(position.array.subarray(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(normal.array.subarray(0, n * 3), 3));
  }
  g.setAttribute('part', new THREE.BufferAttribute(new Uint8Array(n).fill(part), 1));
  g.deleteAttribute('uv');
  return g;
}
// 側面形状(z=前後, y=高さ)を幅Wで押し出す。前が+z、右が-x
function sideExtrude(pts, W, bevel = .05) {
  const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  const d = Math.max(.01, W - bevel * 2);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * .8, bevelSegments: 2, curveSegments: 4 });
  g.applyMatrix4(new THREE.Matrix4().set(0, 0, -1, d / 2, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1));
  return g;
}
const box = (w, h, d, x, y, z, part) => tag(new THREE.BoxGeometry(w, h, d).translate(x, y, z), part);
function wheels(W, zs, r, wd) {
  const out = [];
  for (const z of zs) for (const sx of [1, -1]) {
    out.push(tag(new THREE.CylinderGeometry(r, r, wd, 14).rotateZ(Math.PI / 2).translate(sx * (W / 2 - wd / 2 + .02), r, z), 2));
    out.push(tag(new THREE.CylinderGeometry(r * .62, r * .62, wd + .02, 10).rotateZ(Math.PI / 2).translate(sx * (W / 2 - wd / 2 + .03), r, z), 3));
  }
  return out;
}
function lightsFR(W, zf, zr, yh, yt, wide, front = zf + .03, rear = zr - .03) {
  // 曲面の張り出しに合わせて外面を揃え、内側は元の取付位置まで延ばす。
  const lamp = (w, h, x, y, face, base, part) =>
    box(w, h, Math.abs(face - base), x, y, (face + base) / 2, part);
  const o = [];
  for (const sx of [1, -1]) {
    o.push(lamp(.34, .12, sx * (W / 2 - .3), yh, front, zf - .03, 4));
    o.push(lamp(wide ? .5 : .3, .14, sx * (W / 2 - .28), yt, rear, zr + .03, 5));
    o.push(lamp(.12, .07, sx * (W / 2 - .08), yh - .1, front, zf - .035, 8));
    o.push(lamp(.1, .07, sx * (W / 2 - .07), yt - .14, rear, zr + .035, 8));
    o.push(box(.08, .1, .2, sx * (W / 2 + .03), yh + .35, zf - 1.15, 0)); // ミラー
  }
  o.push(lamp(.42, .12, 0, yh - .2, front, zf - .005, 6), lamp(.42, .12, 0, yt - .12, rear, zr + .005, 6));
  return o;
}

export function carGeometries() {
  const G = {};
  { // セダン
    const W = 1.76;
    const body = sideExtrude([[-2.3, .32], [2.3, .32], [2.36, .55], [2.25, .78], [1.0, .9], [-1.85, .95], [-2.3, .9], [-2.38, .6]], W);
    const glass = sideExtrude([[1.0, .88], [.15, 1.4], [-1.05, 1.42], [-1.85, .96]], W - .14, .03);
    const roof = box(W - .18, .05, 1.25, 0, 1.43, -.45, 0);
    const parts = [tag(body, 0), tag(glass, 1), roof, box(.07, .5, .12, (W - .16) / 2, 1.15, -.35, 0), box(.07, .5, .12, -(W - .16) / 2, 1.15, -.35, 0), ...wheels(W, [1.42, -1.42], .33, .23), ...lightsFR(W, 2.32, -2.36, .66, .78, true, 2.41, -2.43), box(W - .1, .12, 4.4, 0, .26, 0, 2)];
    G.sedan = mergeGeometries(parts.map(p => { p.deleteAttribute('uv'); return p; }));
    G.taxi = mergeGeometries([...parts, box(.4, .16, .14, 0, 1.53, -.1, 7)].map(p => { if (p.attributes.uv) p.deleteAttribute('uv'); return p; }));
  }
  { // 軽ワゴン
    const W = 1.48;
    const body = sideExtrude([[-1.7, .3], [1.7, .3], [1.72, .62], [1.55, .85], [1.2, .95], [-1.7, .98]], W);
    const glass = sideExtrude([[1.22, .93], [.85, 1.6], [-1.6, 1.62], [-1.7, .98]], W - .12, .03);
    const roof = box(W - .14, .06, 2.45, 0, 1.64, -.42, 0);
    G.kei = mergeGeometries([tag(body, 0), tag(glass, 1), roof, box(.07, .66, .1, (W - .1) / 2, 1.28, -.25, 0), box(.07, .66, .1, -(W - .1) / 2, 1.28, -.25, 0), ...wheels(W, [1.1, -1.1], .29, .2), ...lightsFR(W, 1.72, -1.72, .7, .9, false, 1.77, -1.76), box(W - .1, .12, 3.2, 0, .24, 0, 2)]);
  }
  { // トラック
    const W = 2.0;
    const cab = sideExtrude([[1.1, .45], [3.1, .45], [3.15, 1.0], [3.05, 2.4], [2.0, 2.5], [1.1, 2.5]], W);
    const glass = sideExtrude([[3.08, 1.5], [3.0, 2.3], [2.1, 2.36], [2.1, 1.5]], W + .02, 0);
    const cargo = box(2.1, 2.3, 4.0, 0, 1.75, -1.05, 3);
    G.truck = mergeGeometries([tag(cab, 0), tag(glass, 1), cargo, ...wheels(W, [2.3, -.4, -2.2], .45, .3), ...lightsFR(W, 3.16, -3.06, .8, .7, true, 3.20, -3.11), box(W - .1, .3, 6.2, 0, .45, 0, 2)]);
  }
  { // 路線バス
    const W = 2.4;
    const body = sideExtrude([[-5.2, .35], [5.2, .35], [5.25, 2.9], [5.0, 3.05], [-5.15, 3.05], [-5.25, 2.8]], W, .08);
    const win = box(W + .02, .95, 9.2, 0, 2.15, -.3, 9);
    const front = box(2.2, 1.4, .05, 0, 2.1, 5.27, 1);
    G.bus = mergeGeometries([tag(body, 0), win, front, ...wheels(W, [3.6, -3.2], .5, .3), ...lightsFR(W, 5.27, -5.27, .75, .9, true), box(2.0, .25, .06, 0, 2.85, 5.28, 7)]);
  }
  return G;
}
export const DIMS = { sedan: [1.76, 4.7], taxi: [1.76, 4.7], kei: [1.48, 3.4], truck: [2.0, 6.3], bus: [2.4, 10.5] };
const COLORS = [[.85, .85, .83], [.85, .85, .83], [.86, .86, .84], [.02, .02, .025], [.02, .02, .025], [.45, .46, .48], [.25, .26, .28], [.5, .05, .05], [.05, .12, .35], [.3, .32, .25], [.6, .55, .45]];
const TAXI = [[.02, .03, .08], [.9, .7, .05], [.1, .35, .15], [.75, .1, .08], [.02, .02, .02]];

// Sweep the front bumper along the lane. Clip the forward distance on the
// parked vehicle's two axes so an angled corner only blocks its own lane.
function parkedGap(car, other, forward, side) {
  const angle = other.h - car.h;
  const s = Math.sin(angle), c = Math.cos(angle);
  const w = other.wid / 2, l = other.len / 2, half = car.wid / 2;
  if (Math.abs(side) >= half + l*Math.abs(s) + w*Math.abs(c)) return Infinity;
  let reach = l*Math.abs(c) + w*Math.abs(s);
  if (Math.abs(c) > 1e-8) {
    reach = Math.min(reach, (l + half*Math.abs(s) - Math.sign(c)*side*s) / Math.abs(c));
  }
  if (Math.abs(s) > 1e-8) {
    reach = Math.min(reach, (w + half*Math.abs(c) + Math.sign(s)*side*c) / Math.abs(s));
  }
  return forward - car.len / 2 - reach;
}

// 前方30m・横1.7mの判定領域を、斜め向きでも周囲3×3セルに収める。
const LOOK_AHEAD = 30;
const LANE_MARGIN = 1.7;
const CELL = Math.ceil(Math.hypot(LOOK_AHEAD, LANE_MARGIN));

// 再塗装と描画枠の移動が同じ描画前に起きても、未送信の色を一つの範囲にまとめる。
function writeColor(attribute, slot, color) {
  attribute.setXYZ(slot, color[0], color[1], color[2]);
  uploadSlots(attribute, slot, slot);
}

export class Traffic {
  constructor(world, scene, count = 320) {
    this.W = world; this.R = rng(55); this.o = {};
    this.geo = carGeometries(); this.mat = carMaterial();
    const mix = { sedan: .42, taxi: .26, kei: .2, truck: .08, bus: .04 };
    this.types = Object.keys(mix); this.meshes = {}; this.cars = [];
    this.driveEdges = world.edges.filter(e => e.drive && e.len > 8);
    // 交通量の重み：幹線ほど多い
    const wcls = { trunk: 6, primary: 6, secondary: 4, tertiary: 2.5, residential: .6, unclassified: .6, service: .2, living_street: .3 };
    this.wsum = 0;
    this.cumulativeWeights = this.driveEdges.map(e => (this.wsum += e.len * (wcls[e.cls] || .5)));
    for (const t of this.types) {
      const n = Math.ceil(count * mix[t]) + (t === 'sedan' ? 2 : 0);
      const g = this.geo[t];
      const im = new THREE.InstancedMesh(g, this.mat, n); im.frustumCulled = false;
      const aCol = new Float32Array(n * 3), aSt = new Float32Array(n * 2);
      g.setAttribute('aCol', new THREE.InstancedBufferAttribute(aCol, 3)); g.setAttribute('aSt', new THREE.InstancedBufferAttribute(aSt, 2));
      im.instanceMatrix.onUpload(clearUploadedSlots);
      g.attributes.aCol.onUpload(clearUploadedSlots);
      g.attributes.aSt.onUpload(clearUploadedSlots);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); g.attributes.aCol.setUsage(THREE.DynamicDrawUsage); g.attributes.aSt.setUsage(THREE.DynamicDrawUsage);
      scene.add(im); this.meshes[t] = im;
      for (let i = 0; i < n; i++) {
        const c = t === 'taxi' ? TAXI[Math.floor(this.R() * TAXI.length)] : t === 'bus' ? [.85, .85, .8] : t === 'truck' ? [.8, .8, .8] : COLORS[Math.floor(this.R() * COLORS.length)];
        aCol.set(c, i * 3);
        const car = { type: t, mesh: im, idx: i, len: DIMS[t][1], wid: DIMS[t][0], x: 0, z: 0, h: 0, rx: 0, rz: 0, rh: 0, v: 0, vmax: 0, brake: 0, blink: 0, ai: true, col: c, drawColor: c, drawIndex: i, lane: 0 };
        this.cars.push(car); this.spawn(car, 0, 0, 0, 700);
        car.rx = car.x; car.rz = car.z; car.rh = car.h;
      }
    }
    // 初期配置を全車分決めてから、重なる車だけを空き車線へ移す。
    // 後ろから処理して先に配置した車を優先し、空きがない場合は元の位置を保つ。
    const earlier = this.cars.slice();
    const trafficRandom = this.R;
    this.R = rng(56);
    while (earlier.length > 1) {
      const car = earlier.pop();
      if (!occupied(car, car.x, car.z, earlier)) continue;
      const original = { ...car };
      for (let attempt = 0; attempt < 8; attempt++) {
        if (!this.spawn(car, 0, 0, 0, 700)) break;
        if (!occupied(car, car.x, car.z, this.cars)) break;
        Object.assign(car, original);
      }
    }
    this.R = trafficRandom;
    this.grid = new Map(); this.o = {};
    this.farPhase = 0;
  }
  pickEdge() {
    // 従来と同じく、抽選値以上の累積重みを持つ最初の道路を選ぶ。
    const r = this.R() * this.wsum;
    let lo = 0, hi = this.cumulativeWeights.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.cumulativeWeights[mid] < r) lo = mid + 1;
      else hi = mid;
    }
    return this.driveEdges[lo];
  }
  spawn(car, px, pz, rmin, rmax, avoidCars = false) {
    // 再配置が失敗しても走行中の座標や経路を上書きしない。
    const target = avoidCars ? (this.spawnCandidate ??= {}) : car;
    for (let t = 0; t < 60; t++) {
      const E = this.pickEdge(); const s = this.R() * E.len; this.W.edgePoint(E, s, this.o);
      const d = Math.hypot(this.o.x - px, this.o.z - pz); if (d < rmin || d > rmax) continue;
      if (car.type === 'bus' && !MAJOR.has(E.cls)) continue;
      if ((car.type === 'truck') && E.w < 5.5) continue;
      target.e = E; target.dir = this.R() < .5 ? 1 : -1; target.s = target.dir > 0 ? s : E.len - s;
      target.vmax = (MAJOR.has(E.cls) ? 13 : E.w >= 8 ? 10 : 6.5) * (.85 + this.R() * .3); target.v = target.vmax * .6; target.lane = E.w >= 11 && this.R() < .5 ? 1 : 0;
      this.place(target);
      if (avoidCars) {
        target.len = car.len;
        target.wid = car.wid;
        if (occupied(target, target.x, target.z, this.cars)) continue;
        Object.assign(car, target);
        car.skip = 0; // 前の経路で保留した時間は再配置先に適用しない。
      }
      car.rx = car.x; car.rz = car.z; car.rh = car.h; return true;
    }
    return false;
  }
  lanePos(car, s, out) {
    const E = car.e; const ss = car.dir > 0 ? s : E.len - s; this.W.edgePoint(E, ss, out);
    if (car.dir < 0) { out.dx = -out.dx; out.dz = -out.dz; }
    const [lx, lz] = left(out.dx, out.dz); const off = E.w >= 11 ? (car.lane ? E.w * .375 : E.w * .14) : E.w >= 5 ? E.w / 4 : .2;
    out.x += lx * off; out.z += lz * off; return out;
  }
  place(car) { this.lanePos(car, car.s, this.o); car.x = this.o.x; car.z = this.o.z; car.h = Math.atan2(this.o.dx, this.o.dz); }
  endNode(car) { return car.dir > 0 ? car.e.b : car.e.a; }
  nextEdge(car) {
    const n = this.endNode(car); const opts = this.W.nodeEdges[n].filter(i => this.W.edges[i].drive && this.W.edges[i] !== car.e);
    if (!opts.length) return { e: car.e, dir: -car.dir }; // 行き止まり：Uターン
    // 現在の向きに近い道を好む（直進多め）
    this.lanePos(car, car.e.len - .1, this.o); const hx = this.o.dx, hz = this.o.dz;
    let best = null, bw = -1;
    for (const i of opts) {
      const E = this.W.edges[i]; const dir = E.a === n ? 1 : -1; const o2 = {}; this.W.edgePoint(E, dir > 0 ? Math.min(6, E.len) : Math.max(0, E.len - 6), o2);
      const nx = this.W.nodes[2 * n], nz = this.W.nodes[2 * n + 1]; let vx = o2.x - nx, vz = o2.z - nz; const l = Math.hypot(vx, vz) || 1; vx /= l; vz /= l;
      const dot = vx * hx + vz * hz; if (dot < -.6) continue;
      const w = (dot > .7 ? 3 : 1) * (MAJOR.has(E.cls) ? 2 : 1) * (car.type === 'bus' && !MAJOR.has(E.cls) ? .05 : 1) * (.3 + this.R());
      if (w > bw) { bw = w; best = { e: E, dir }; }
    }
    return best || { e: this.W.edges[opts[0]], dir: this.W.edges[opts[0]].a === n ? 1 : -1 };
  }
  // 信号：このエッジ末端の信号が止まれならtrue
  mustStop(car, t) {
    const n = this.endNode(car); const sid = this.W.nodeSignal[n]; if (sid < 0) return false;
    const sg = this.W.signals[sid]; const arm = sg.arms.find(a => a.ei === car.e.i); if (!arm) return false;
    const st = this.W.signalState(sg, t); const g = st.g[arm.grp];
    if (car.ignoreRed) return false;
    return g === 2 || (g === 1 && car.e.len - car.s > 10);
  }
  stopDist(car) {
    const sid = this.W.nodeSignal[this.endNode(car)];
    if (sid < 0) return 0;
    const arm = this.W.signals[sid].arms.find(a => a.ei === car.e.i);
    // streets.js draws the stop line 3.2 m beyond the crossing centre.
    // Leave 0.4 m to the front bumper, not the vehicle centre.
    return arm?.cw ? arm.cw.sc + 3.6 + car.len / 2 : 10;
  }
  buildGrid() {
    // Buckets contain live vehicle references. Only membership changes need a rebuild.
    const members = this.gridMembers ??= [];
    const keys = this.gridKeys ??= [];
    const pool = this.cellPool ??= [];
    for (let i = this.cars.length; i < members.length; i++) {
      this.removeFromGrid(members[i], keys[i]);
    }
    if (members.length > this.cars.length) members.length = keys.length = this.cars.length;
    let maxRadiusSq = 0;
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      if (c.parked && !c.hidden && c.wid) {
        maxRadiusSq = Math.max(maxRadiusSq, c.len*c.len + c.wid*c.wid);
      }
      const key = Math.floor(c.x / CELL) * 4096 + Math.floor(c.z / CELL);
      if (members[i] !== c || keys[i] !== key) {
        if (members[i]) this.removeFromGrid(members[i], keys[i]);
        let bucket = this.grid.get(key);
        if (!bucket) this.grid.set(key, bucket = pool.pop() || []);
        bucket.push(c);
        members[i] = c;
        keys[i] = key;
      }
    }
    this.parkedRadius = Math.sqrt(maxRadiusSq) / 2;
  }
  removeFromGrid(car, key) {
    const bucket = this.grid.get(key);
    // ahead() only takes the minimum distance; bucket order is irrelevant.
    const index = bucket.indexOf(car);
    bucket[index] = bucket[bucket.length - 1];
    bucket.pop();
    if (!bucket.length) {
      this.grid.delete(key);
      this.cellPool.push(bucket);
    }
  }
  ahead(car, extra) { // 前方の障害物までの距離
    let best = 40;
    const hx = Math.sin(car.h), hz = Math.cos(car.h);
    // 前方の判定矩形を囲むセルのみを走査する。
    const endX = car.x + hx * LOOK_AHEAD, endZ = car.z + hz * LOOK_AHEAD;
    const margin = Math.max(LANE_MARGIN, this.parkedRadius + (car.wid || 0) / 2);
    const padX = Math.abs(hz) * margin, padZ = Math.abs(hx) * margin;
    const minX = Math.floor((Math.min(car.x,endX) - padX) / CELL);
    const maxX = Math.floor((Math.max(car.x,endX) + padX) / CELL);
    const minZ = Math.floor((Math.min(car.z,endZ) - padZ) / CELL);
    const maxZ = Math.floor((Math.max(car.z,endZ) + padZ) / CELL);
    for (let i = minX; i <= maxX; i++) for (let j = minZ; j <= maxZ; j++) {
      const a = this.grid.get(i * 4096 + j); if (!a) continue;
      for (const o of a) {
        if (o === car || o.hidden) continue; const dx = o.x - car.x, dz = o.z - car.z; const f = dx * hx + dz * hz; if (f <= 0 || f > LOOK_AHEAD) continue;
        const side = dx * hz - dz * hx;
        if (Math.abs(side) > margin) continue;
        if (o.parked && o.wid && car.wid) {
          best = Math.min(best, parkedGap(car, o, f, side));
          continue;
        }
        if (Math.abs(side) > LANE_MARGIN) continue;
        const d = f - (car.len + o.len) / 2; if (d < best) best = d;
      }
    }
    for (const p of extra) { const dx = p.x - car.x, dz = p.z - car.z; const f = dx * hx + dz * hz; if (f <= 0 || f > LOOK_AHEAD) continue; const lat = Math.abs(-dx * hz + dz * hx); if (lat > (p.r || 1.6)) continue; best = Math.min(best, f - car.len / 2 - (p.len || 1) / 2); }
    return best;
  }
  update(dt, t, focus, extra, night) {
    this.buildGrid();
    // At 20 fps, a time-based 60 Hz counter advances by three and skips two groups.
    const phase = this.farPhase;
    this.farPhase = (phase + 1) % 3;
    for (const car of this.cars) {
      if (!car.ai) continue;
      const dF = Math.hypot(car.x - focus.x, car.z - focus.z);
      if (dF > 380 && !car.mission) { this.spawn(car, focus.x, focus.z, 140, 330, true); continue; }
      if (dF > 220 && (phase + car.idx) % 3 !== 0 && !car.mission) { car.skip = (car.skip || 0) + dt; continue; }
      const ddt = dt + (car.skip || 0); car.skip = 0;
      // 目標速度
      // 成功演出の実時間タイマーとは独立して、ゲーム内の停止指示を消化する。
      const stopping = car.stopT > 0;
      if (stopping) car.stopT = Math.max(0, car.stopT - ddt);
      let target = stopping ? 0 : car.vmax * (car.boost || 1);
      const gap = this.ahead(car, extra);
      if (gap < 18) target = Math.min(target, Math.max(0, (gap - 2.5) * .9));
      const remain = car.e.len - car.s, sd = this.stopDist(car);
      const toStop = remain - sd;
      const stop = sd > 0 && toStop < 30 && toStop > -1 && this.mustStop(car, t);
      if (stop) target = Math.min(target, Math.max(0, toStop * .55));
      // カーブ・交差点では減速
      if (remain < 12 && !car.mission) target = Math.min(target, 7);
      car.v = Math.max(0, car.v + Math.max(-9 * ddt, Math.min(3.2 * ddt, target - car.v)));
      car.brake = target < car.v - .3 || car.v < .2 ? 1 : 0;
      // Keep the usual 2.5 m following target. When braking cannot stop in
      // time, cap this step at the nearer obstacle without reversing.
      const limit = Math.min(stop ? toStop : Infinity, gap - .25);
      if (car.v * ddt + 1e-8 >= limit) {
        car.s += Math.max(0, limit);
        car.v = 0;
        car.brake = 1;
      } else car.s += car.v * ddt;
      if (car.s >= car.e.len) {
        const over = car.s - car.e.len; const nx = this.nextEdge(car);
        const prevMajor = MAJOR.has(car.e.cls);
        car.e = nx.e; car.dir = nx.dir; car.s = Math.min(over, car.e.len - .01);
        if (car.lane && car.e.w < 11) car.lane = 0;
        const base = (MAJOR.has(car.e.cls) ? 13 : car.e.w >= 8 ? 10 : 6.5); car.vmax = base * (.85 + hash(car.idx * 3 + 1) * .3);
        if (car.mission) car.vmax = base * 1.25;
      }
      this.place(car);
    }
    // 表示用の平滑化と行列
    if (!this.ob) { this.ob = new THREE.Object3D(); this.ob.rotation.order = 'YXZ'; } const ob = this.ob;
    // idx は交通AIの固定番号。描画側だけを車種ごとに前詰めする。
    this.mat.uniforms.uCarLight.value = night ? 1 : .15;
    for (const type of this.types) this.meshes[type].count = 0;
    for (const car of this.cars) {
      const k = car.ai ? Math.min(1, dt * 7) : 1;
      car.rx += (car.x - car.rx) * k; car.rz += (car.z - car.rz) * k;
      let dh = car.h - car.rh; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); car.rh += dh * (car.ai ? Math.min(1, dt * 5) : 1);
      const dx = car.rx - focus.x, dz = car.rz - focus.z;
      if (car.hidden || dx*dx + dz*dz >= 300*300) {
        car.drawIndex = -1;
        continue;
      }
      const mesh = car.mesh, slot = mesh.count++;
      const {aCol, aSt} = mesh.geometry.attributes;
      const moved = car.drawIndex !== slot;
      if (moved) {
        car.drawIndex = slot;
        const color = car.drawColor ?? car.col;
        writeColor(aCol, slot, color);
      }
      // 位置は送信済み行列と同じ精度で比較。枠の移動時は必ず書き直す。
      const matrix = mesh.instanceMatrix.array, offset = slot * 16;
      const y = car.bump || 0, pitch = car.pitch || 0, roll = car.roll || 0;
      if (moved || matrix[offset+12] !== Math.fround(car.rx) ||
          matrix[offset+13] !== Math.fround(y) || matrix[offset+14] !== Math.fround(car.rz) ||
          car.drawYaw !== car.rh || car.drawPitch !== pitch || car.drawRoll !== roll) {
        ob.position.set(car.rx, y, car.rz);
        ob.rotation.set(pitch, car.rh, roll);
        ob.updateMatrix();
        mesh.setMatrixAt(slot, ob.matrix);
        car.drawYaw = car.rh;
        car.drawPitch = pitch;
        car.drawRoll = roll;
        if (mesh.firstMatrix == null) mesh.firstMatrix = slot;
        mesh.lastMatrix = slot;
      }
      // 再表示・詰め直し時は、未送信だったスロットも必ず更新する。
      const blink = Math.fround(car.blinkOn || 0);
      if (moved || aSt.getX(slot) !== car.brake || aSt.getY(slot) !== blink) {
        aSt.setXY(slot, car.brake, blink);
        if (mesh.firstLight == null) mesh.firstLight = slot;
        mesh.lastLight = slot;
      }
    }
    for (const type of this.types) {
      const m = this.meshes[type];
      if (!m.count) continue;
      if (m.firstMatrix != null) {
        uploadSlots(m.instanceMatrix, m.firstMatrix, m.lastMatrix);
        m.firstMatrix = null;
      }
      if (m.firstLight != null) {
        uploadSlots(m.geometry.attributes.aSt, m.firstLight, m.lastLight);
        m.firstLight = null;
      }
    }
  }
  setColor(car, c) {
    car.drawColor = c;
    if (car.drawIndex < 0) return;
    const a = car.mesh.geometry.attributes.aCol;
    writeColor(a, car.drawIndex, c);
  }
  nearest(x, z, maxD) { let best = null, bd = maxD; for (const c of this.cars) { if (c.hidden) continue; const d = Math.hypot(c.rx - x, c.rz - z); if (d < bd) { bd = d; best = c; } } return best; }
}

// プレイヤーの運転（アーケード寄り）
export class Driver {
  constructor(world) { this.W = world; this.steer = 0; this.vx = 0; this.vz = 0; this.col = {}; }
  enter(car) { this.car = car; car.parked = false; car.ai = false; car.mission = false; this.v = car.v * .5; this.vx = this.vz = 0; this.steer = 0; car.x = car.rx; car.z = car.rz; car.h = car.rh; this.slip = 0; }
  exit() { const c = this.car; c.v = 0; c.brake = 0; this.car = null; c.parked = true; return c; }
  resolveWalls(x, z, car, fx, fz) {
    const out = this.col;
    let hit = pillarContact(this.W, car, x, z, fx, fz, out);
    if (hit) {
      // A long vehicle can touch a second pillar at the opposite end.
      // Resolve one more contact, without looping in an impassable gap.
      x = out.x; z = out.z;
      if (pillarContact(this.W, car, x, z, fx, fz, out)) {
        x = out.x; z = out.z;
      }
    }
    for (let i = 1; i >= -1; i -= 2) {
      const off = i * car.len * .3;
      const px = x + fx * off, pz = z + fz * off;
      this.W.collide(px, pz, car.wid * .55, out);
      if (out.hit) {
        x += out.x - px;
        z += out.z - pz;
        hit = true;
      }
    }
    // 走行範囲で動けなかった分も相手側に回す。境界だけでは衝撃を発生させない。
    if (car === this.car) {
      const R = this.W.R - 25;
      x = Math.max(-R, Math.min(R, x));
      z = Math.max(-R, Math.min(R, z));
    }
    out.x = x; out.z = z; out.hit = hit;
    return out;
  }
  update(dt, inp, traffic, onHit) {
    const c = this.car; if (!c || !(dt > 0)) return;
    const big = c.type === 'bus' || c.type === 'truck';
    const maxF = big ? 22 : 36, acc = big ? 5 : 11, brake = 18;
    let thr = (inp.f ? 1 : 0) - (inp.b ? 1 : 0), st = (inp.l ? 1 : 0) - (inp.r ? 1 : 0);
    if (inp.ax || inp.ay) { thr = Math.abs(inp.ay) < .15 ? 0 : inp.ay; st = Math.abs(inp.ax) < .12 ? 0 : -inp.ax; } // スティック：上下でアクセル/ブレーキ、左右でハンドル
    const tk = Math.min(1, Math.abs(thr) * 1.25);
    // 入力への応答は毎フレーム。積分だけ細分化し、全車の衝突走査は増やさない。
    const steps = Math.min(T.driving.maxSteps, Math.ceil(dt * T.driving.integrationHz));
    const step = dt / steps;
    let nx = c.x, nz = c.z;
    for (let i = 0; i < steps; i++) {
      if (thr > 0) this.v += (this.v < 0 ? brake : acc * (1 - Math.max(0, this.v) / maxF * .7)) * step * tk;
      else if (thr < 0) this.v -= (this.v > 0 ? brake : 6) * step * tk;
      else this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), 2.2 * step);
      if (inp.hb) this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), 9 * step);
      this.v = Math.max(-9, Math.min(maxF, this.v));
      const sMax = .55 / (1 + Math.abs(this.v) * .05);
      this.steer += (st * sMax - this.steer) * Math.min(1, step * 6);
      const wb = c.len * .6;
      const yaw = this.v / wb * Math.tan(this.steer) * (inp.hb ? 1.5 : 1);
      c.h += yaw * step;
      // 横滑り
      const target = inp.hb ? .55 : .1; this.slip += (target - this.slip) * Math.min(1, step * 3);
      const fx = Math.sin(c.h), fz = Math.cos(c.h);
      this.vx += (fx * this.v - this.vx) * Math.min(1, step * (inp.hb ? 2.2 : 9));
      this.vz += (fz * this.v - this.vz) * Math.min(1, step * (inp.hb ? 2.2 : 9));
      nx += this.vx * step; nz += this.vz * step;
    }
    const fx = Math.sin(c.h), fz = Math.cos(c.h);
    // 建物との衝突（前後2円）
    const wall = this.resolveWalls(nx, nz, c, fx, fz);
    nx = wall.x; nz = wall.z;
    let hit = wall.hit ? Math.abs(this.v) : 0;
    // 他の車
    for (const o of traffic.cars) {
      if (o === c || o.hidden) continue; const dx = o.rx - nx, dz = o.rz - nz; const d2 = dx * dx + dz * dz; if (d2 > 49) continue;
      const d = Math.sqrt(d2); const minD = (c.len + o.len) * .28 + .6;
      if (d < minD) {
        const px = d ? dx / d : fz, pz = d ? dz / d : -fx;
        const push = minD - d;
        // 壁で押し戻された分だけ、相手側に分離距離を移す。
        const pos = this.resolveWalls(nx - px * push * .6, nz - pz * push * .6, c, fx, fz);
        const moved = (nx - pos.x) * px + (nz - pos.z) * pz;
        nx = pos.x; nz = pos.z;
        const rest = Math.min(push, Math.max(0, push - moved));
        // 走行車の経路位置は描画より先行する。接触判定と同じ位置から分離する。
        const other = this.resolveWalls(o.rx + px * rest, o.rz + pz * rest, o, Math.sin(o.rh), Math.cos(o.rh));
        const blocked = rest - ((other.x - o.rx) * px + (other.z - o.rz) * pz);
        o.rx = o.x = other.x; o.rz = o.z = other.z;
        if (other.hit && blocked > 1e-8) {
          const extra = Math.min(rest, blocked);
          const retry = this.resolveWalls(nx - px * extra, nz - pz * extra, c, fx, fz);
          nx = retry.x; nz = retry.z;
        }
        if (o.ai) { o.v = 0; o.s = Math.max(0, o.s); }
        hit = Math.max(hit, Math.abs(this.v) * .7);
      }
    }
    if (hit > 2) { this.v *= -.25; this.vx *= .2; this.vz *= .2; onHit && onHit(hit); }
    // 走行範囲の端では外向きの速度だけを止め、沿って走れる速度は残す。
    const limit = this.W.R - 25;
    const blockX = Math.abs(nx) >= limit && nx * this.vx > 0;
    const blockZ = Math.abs(nz) >= limit && nz * this.vz > 0;
    if (blockX || blockZ) {
      if (blockX) this.vx = 0;
      if (blockZ) this.vz = 0;
      if ((blockX && nx * fx * this.v > 0) || (blockZ && nz * fz * this.v > 0)) {
        this.v = Math.sign(this.v) * Math.min(Math.abs(this.v), Math.hypot(this.vx, this.vz));
      }
    }
    c.x = nx; c.z = nz; c.rx = nx; c.rz = nz; c.rh = c.h; c.v = Math.abs(this.v);
    c.brake = (thr < 0 && this.v > .5) || inp.hb ? 1 : 0;
    c.roll = -this.steer * Math.min(1, Math.abs(this.v) / 20) * .06; c.pitch = (thr > 0 ? -.012 : thr < 0 ? .02 : 0) * Math.min(1, Math.abs(this.v) / 5);
  }
}
