// 地図データ：道路グラフ・路面マスク・建物の当たり判定
import { T } from './tuning.js';
export const DRIVE = new Set(['trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'service']);
export const MAJOR = new Set(['trunk', 'primary', 'secondary']);
export const WALK = new Set(['footway', 'pedestrian', 'steps', 'path', 'cycleway']);

export function hash(n) { n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n = n ^ (n >>> 4); n = Math.imul(n, 0x27d4eb2d); n = n ^ (n >>> 15); return (n >>> 0) / 4294967296; }
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }

// 最大のバスの判定半径（2.4 × .55）まで隣のセルにも建物を登録する。
const GRID_PAD = 2.4 * .55;

export class World {
  constructor(d) {
    this.R = d.R;
    this.MS = 4096; // マスク解像度
    const nn = d.nodes.length / 2;
    this.nodes = new Float32Array(d.nodes);
    this.nodeEdges = Array.from({ length: nn }, () => []);
    this.edges = d.edges.map((e, i) => {
      const pts = new Float32Array(e.p); const n = pts.length / 2;
      const cum = new Float32Array(n); for (let k = 1; k < n; k++) cum[k] = cum[k - 1] + Math.hypot(pts[2 * k] - pts[2 * k - 2], pts[2 * k + 1] - pts[2 * k - 1]);
      const E = { i, a: e.a, b: e.b, cls: e.c, w: e.w, name: e.n, elev: e.e, pts, cum, len: cum[n - 1], drive: DRIVE.has(e.c) && !e.e, walk: !e.e };
      if (!E.elev) { this.nodeEdges[e.a].push(i); this.nodeEdges[e.b].push(i); }
      return E;
    });
    this.buildings = d.buildings.map((b, i) => {
      const p = new Float32Array(b.p); let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, cx = 0, cz = 0;
      for (let k = 0; k < p.length; k += 2) { x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); z0 = Math.min(z0, p[k + 1]); z1 = Math.max(z1, p[k + 1]); cx += p[k]; cz += p[k + 1]; }
      const n = p.length / 2;
      return { i, h: b.h, m: b.m, p, x0, z0, x1, z1, cx: cx / n, cz: cz / n, cls: b.c };
    });
    this.buildGrid();
    this.markUnderpasses();
    this.buildMask();
    this.placePillars();
    this.buildSignals();
  }
  edgePoint(E, s, out) { // 距離sの位置と向き
    const { pts, cum } = E; const n = cum.length; s = Math.max(0, Math.min(E.len, s));
    let k = 1; while (k < n - 1 && cum[k] < s) k++;
    const t = (s - cum[k - 1]) / Math.max(1e-6, cum[k] - cum[k - 1]);
    const ax = pts[2 * k - 2], az = pts[2 * k - 1], bx = pts[2 * k], bz = pts[2 * k + 1];
    const l = Math.hypot(bx - ax, bz - az) || 1;
    out.x = ax + (bx - ax) * t; out.z = az + (bz - az) * t; out.dx = (bx - ax) / l; out.dz = (bz - az) / l; return out;
  }
  // ---- 路面マスク（R=車道, G=舗装歩行者空間）----
  buildMask() {
    const S = this.MS, R = this.R, cv = document.createElement('canvas'); cv.width = cv.height = S;
    const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
    const k = S / (2 * R); g.lineCap = 'round'; g.lineJoin = 'round';
    const draw = (E, w, col) => { g.strokeStyle = col; g.lineWidth = w * k; g.beginPath(); const p = E.pts; g.moveTo((p[0] + R) * k, (p[1] + R) * k); for (let i = 2; i < p.length; i += 2) g.lineTo((p[i] + R) * k, (p[i + 1] + R) * k); g.stroke(); };
    g.globalCompositeOperation = 'lighter';
    for (const E of this.edges) if (!E.elev && WALK.has(E.cls)) draw(E, E.w + 0.6, '#003000');
    for (const E of this.edges) if (E.drive) draw(E, E.w + 6, '#001800'); // 歩道
    g.globalCompositeOperation = 'source-over';
    // 歩道分を潰さないよう車道はR成分のみ上書き
    const img = g.getImageData(0, 0, S, S).data;
    const c2 = document.createElement('canvas'); c2.width = c2.height = S; const g2 = c2.getContext('2d');
    g2.fillStyle = '#000'; g2.fillRect(0, 0, S, S); g2.lineCap = 'round'; g2.lineJoin = 'round';
    for (const E of this.edges) if (E.drive) { g2.strokeStyle = '#fff'; g2.lineWidth = E.w * k; g2.beginPath(); const p = E.pts; g2.moveTo((p[0] + R) * k, (p[1] + R) * k); for (let i = 2; i < p.length; i += 2) g2.lineTo((p[i] + R) * k, (p[i + 1] + R) * k); g2.stroke(); }
    // スクランブル交差点の広い舗装
    g2.beginPath(); g2.arc(R * k, R * k, 26 * k, 0, 7); g2.fillStyle = '#fff'; g2.fill();
    const im2 = g2.getImageData(0, 0, S, S).data;
    const mask = new Uint8Array(S * S * 2);
    for (let i = 0, j = 0; i < S * S; i++, j += 4) { mask[i * 2] = im2[j]; mask[i * 2 + 1] = Math.min(255, img[j + 1] * 3); }
    this.mask = mask; this.maskK = k;
    this.mapCanvas = null;
  }
  road(x, z) { const S = this.MS, k = this.maskK; const i = Math.floor((x + this.R) * k), j = Math.floor((z + this.R) * k); if (i < 0 || j < 0 || i >= S || j >= S) return 0; return this.mask[(j * S + i) * 2] / 255; }
  paved(x, z) { const S = this.MS, k = this.maskK; const i = Math.floor((x + this.R) * k), j = Math.floor((z + this.R) * k); if (i < 0 || j < 0 || i >= S || j >= S) return 0; return this.mask[(j * S + i) * 2 + 1] / 255; }
  // ---- 建物グリッド ----
  buildGrid() {
    this.GC = 16; this.GN = Math.ceil(2 * this.R / this.GC) + 2; this.grid = Array.from({ length: this.GN * this.GN }, () => []);
    for (const b of this.buildings) {
      const i0 = this.gi(b.x0 - GRID_PAD), i1 = this.gi(b.x1 + GRID_PAD), j0 = this.gi(b.z0 - GRID_PAD), j1 = this.gi(b.z1 + GRID_PAD);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.grid[j * this.GN + i].push(b.i);
    }
  }
  // ---- アンダーパス：地図上で車道・歩道が建物の下を通っている所（駅ビルの通路、建物の下をくぐる道など）----
  // 建物の1階部分を抜いて柱で支える（高さ・柱の値は tuning.js の under）。柱は道の上に立てない
  markUnderpasses() {
    const hit = new Map();
    const probe = (x, z, drive) => {
      for (const id of this.near(x, z)) {
        const b = this.buildings[id];
        if (b.m > 2 || !this.inside(b, x, z)) continue;
        if (drive) hit.set(id, 'car');
        else if (!hit.has(id)) hit.set(id, 'walk');
      }
    };
    for (const E of this.edges) {
      if (E.elev || !(E.drive || WALK.has(E.cls))) continue;
      const p = E.pts;
      const half = E.drive ? Math.min(E.w / 2, 1.6) * .85 : 0;
      for (let s = 0; s + 3 < p.length; s += 2) {
        const ax = p[s], az = p[s + 1], dx = p[s + 2] - ax, dz = p[s + 3] - az;
        const length = Math.hypot(dx, dz);
        const n = Math.max(1, Math.ceil(length / 2));
        const ox = -dz / (length || 1) * half, oz = dx / (length || 1) * half;
        for (let t = 0; t <= n; t++) {
          const x = ax + dx * t / n, z = az + dz * t / n;
          probe(x, z, E.drive);
          if (half) {
            probe(x - ox, z - oz, true);
            probe(x + ox, z + oz, true);
          }
          // 短い通路を両端だけで判定しない。中心線は最大1m間隔で調べる。
          if (t < n) probe(ax + dx * (t + .5) / n, az + dz * (t + .5) / n, E.drive);
        }
      }
    }
    this.underpasses = [];
    for (const [id, kind] of hit) {
      const b = this.buildings[id]; const U = T.under, clr = kind === 'car' ? U.car : U.walk;
      b.under = kind; b.m = clr; if (b.h < clr + U.minThick) b.h = clr + U.minThick;
      b.pil = []; this.underpasses.push(b);
    }
  }
  /* 柱を立てる（道・歩道の上を避け、角から少し内側）。路面マスクを作ったあとに呼ぶ */
  placePillars() {
    for (const b of this.underpasses || []) {
      const p = b.p, n = p.length / 2;
      for (let i = 0; i < n; i++) { const x = p[2 * i] + (b.cx - p[2 * i]) * .06, z = p[2 * i + 1] + (b.cz - p[2 * i + 1]) * .06; const d = Math.hypot(x - p[2 * i], z - p[2 * i + 1]); const k = d > 1 ? 1 / d : 1; const qx = p[2 * i] + (x - p[2 * i]) * k, qz = p[2 * i + 1] + (z - p[2 * i + 1]) * k;
        if (!this.inside(b, qx, qz) || !this.clearOfRoad(qx, qz)) continue; if (b.pil.some(q => Math.hypot(q[0] - qx, q[1] - qz) < T.under.pillarGap)) continue; b.pil.push([qx, qz]); }
    }
  }
  /* 柱を立ててよいか：車道・歩道から十分に離れている（車や人の通り道に柱を出さない） */
  clearOfRoad(x, z) {
    if (this.road(x, z) > .05 || this.paved(x, z) > .2) return false;
    for (let a = 0; a < 8; a++) { const c = Math.cos(a * Math.PI / 4), s = Math.sin(a * Math.PI / 4); if (this.road(x + c * T.under.roadClear, z + s * T.under.roadClear) > .05 || this.paved(x + c * T.under.walkClear, z + s * T.under.walkClear) > .2) return false; }
    return true;
  }
  gi(v) { return Math.max(0, Math.min(this.GN - 1, Math.floor((v + this.R) / this.GC) + 1)); }
  near(x, z) { return this.grid[this.gi(z) * this.GN + this.gi(x)]; }
  inside(b, x, z) {
    if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) return false;
    const p = b.p, n = p.length / 2; let c = false;
    for (let i = 0, j = n - 1; i < n; j = i++) { const xi = p[2 * i], zi = p[2 * i + 1], xj = p[2 * j], zj = p[2 * j + 1]; if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) c = !c; }
    return c;
  }
  buildingAt(x, z, y = 0) { for (const id of this.near(x, z)) { const b = this.buildings[id]; if (y < b.h && y >= b.m - 0.01 && this.inside(b, x, z)) return b; } return null; }
  // 円の押し出し（地上の建物のみ）。返り値: 押し出しベクトルと法線
  collide(x, z, r, out) {
    out.x = x; out.z = z; out.hit = false; out.nx = 0; out.nz = 0;
    for (let it = 0; it < 2; it++) {
      if (it > 0 && !out.hit) break;
      const ids = r <= GRID_PAD ? this.near(out.x, out.z) : this.buildings.keys();
      for (const id of ids) {
        const b = this.buildings[id];
        if (b.m > 2) {
          if (!b.pil) continue;
          const rr = r + T.under.pillarW / 2; /* 柱の太さは tuning.js */
          for (const q of b.pil) {
            const dx = out.x - q[0], dz = out.z - q[1];
            const d2 = dx * dx + dz * dz;
            if (d2 >= rr * rr) continue;
            const d = Math.sqrt(d2);
            // 中心が完全に一致した場合も外に戻す。
            out.nx = d ? dx / d : 1;
            out.nz = d ? dz / d : 0;
            out.x = q[0] + out.nx * rr;
            out.z = q[1] + out.nz * rr;
            out.hit = true;
          }
          continue;
        }
        if (out.x < b.x0 - r || out.x > b.x1 + r || out.z < b.z0 - r || out.z > b.z1 + r) continue;
        const p = b.p, n = p.length / 2; const ins = this.inside(b, out.x, out.z);
        let bestSq = Infinity, bx = 0, bz = 0, edge = -1;
        for (let i = 0, j = n - 1; i < n; j = i++) {
          const ax = p[2 * j], az = p[2 * j + 1], ex = p[2 * i] - ax, ez = p[2 * i + 1] - az;
          if (!ex && !ez) continue;
          const t = Math.max(0, Math.min(1, ((out.x - ax) * ex + (out.z - az) * ez) / (ex * ex + ez * ez || 1)));
          const qx = ax + ex * t, qz = az + ez * t;
          const dx = out.x - qx, dz = out.z - qz;
          const d2 = dx * dx + dz * dz;
          if (d2 < bestSq) { bestSq = d2; edge = j; bx = qx; bz = qz; }
        }
        // Only the closest edge needs an actual distance and a unit normal.
        if (!ins && bestSq > r * r) continue;
        const best = Math.hypot(out.x - bx, out.z - bz);
        if (edge >= 0 && (ins || best < r)) {
          let nx = out.x - bx, nz = out.z - bz; const l = best || 1; nx /= l; nz /= l;
          if (best === 0) {
            // 中心が辺上にあると差分がゼロ。頂点の回り順から外向き法線を求める。
            let area = 0;
            for (let i = 0, j = n - 1; i < n; j = i++) {
              area += p[2*j] * p[2*i+1] - p[2*i] * p[2*j+1];
            }
            const a = edge * 2, bNext = ((edge + 1) % n) * 2;
            const dx = p[bNext] - p[a], dz = p[bNext+1] - p[a+1];
            const scale = (area < 0 ? -1 : 1) / Math.hypot(dx, dz);
            nx = dz * scale; nz = -dx * scale;
          } else if (ins) { nx = -nx; nz = -nz; }
          const push = ins ? best + r : r - best;
          out.x += nx * push; out.z += nz * push; out.hit = true; out.nx = nx; out.nz = nz;
        }
      }
    }
    return out;
  }
  // ---- 信号（3本以上の車道が集まる、幹線を含む交差点）----
  buildSignals() {
    this.signals = []; this.nodeSignal = new Int32Array(this.nodeEdges.length).fill(-1);
    const rank = { trunk: 4, primary: 4, secondary: 3, tertiary: 2, residential: 1, unclassified: 1, service: 0, living_street: 0 };
    for (let n = 0; n < this.nodeEdges.length; n++) {
      const es = this.nodeEdges[n].filter(i => this.edges[i].drive && this.edges[i].len > 6);
      if (es.length < 3) continue;
      const r = es.map(i => rank[this.edges[i].cls] || 0).sort((a, b) => b - a);
      if (r[0] + r[1] < 4) continue;
      const x = this.nodes[2 * n], z = this.nodes[2 * n + 1];
      if (Math.hypot(x, z) > this.R - 40) continue;
      // 近すぎる信号はまとめる
      let dup = false; for (const s of this.signals) if (Math.hypot(s.x - x, s.z - z) < 22) { dup = true; this.nodeSignal[n] = s.id; s.nodes.push(n); break; }
      if (dup) continue;
      const id = this.signals.length;
      this.signals.push({ id, n, nodes: [n], x, z, phase: hash(n) * 60, scramble: Math.hypot(x, z) < 30 });
      this.nodeSignal[n] = id;
    }
    // 腕の向き：各信号に入る道路の方位を2グループ（主軸と直交軸）に分ける
    for (const s of this.signals) {
      const arms = [];
      for (const n of s.nodes) for (const ei of this.nodeEdges[n]) {
        const E = this.edges[ei]; if (!E.drive) continue;
        const o = {}; const atA = E.a === n; this.edgePoint(E, atA ? Math.min(8, E.len) : Math.max(0, E.len - 8), o);
        let ang = Math.atan2(o.z - s.z, o.x - s.x);
        arms.push({ ei, atA, ang, w: E.w });
      }
      const base = arms.reduce((a, b) => (b.w > a.w ? b : a), arms[0]).ang;
      for (const a of arms) { let d = Math.abs(((a.ang - base) % Math.PI + Math.PI) % Math.PI); d = Math.min(d, Math.PI - d); a.grp = d < Math.PI / 4 ? 0 : 1; }
      s.arms = arms; s.base = base;
    }
  }
  // 信号状態：group 0/1 それぞれの車の灯火 0=青 1=黄 2=赤、歩行者 ped=true で青
  signalState(s, t) {
    const cycle = s.scramble ? scrambleCycle : normalCycle;
    const period = cycle.length;
    const u = ((t + s.phase) % period + period) % period;
    return cycle[Math.floor(u)];
  }
}

// Phases change only at whole seconds. Cars, pedestrians and lamps share
// immutable snapshots, including the two nested direction arrays.
function signalCycle(scramble, phases) {
  const cycle = [];
  for (const [end, main, cross, ped = false, pedBlink = false, all = false] of phases) {
    const g = Object.freeze([main, cross]);
    const state = Object.freeze(scramble
      ? {g, ped, pedBlink, all}
      : {g, ped:false, pedG:Object.freeze([Number(cross === 0), Number(main === 0)])});
    while (cycle.length < end) cycle.push(state);
  }
  return cycle;
}

// [終了秒, 主軸, 従軸, 歩行者青, 点滅, スクランブル時間帯]
const normalCycle = signalCycle(false, [
  [23,0,2], [26,1,2], [28,2,2], [51,2,0], [54,2,1], [56,2,2],
]);
const scrambleCycle = signalCycle(true, [
  [22,0,2], [25,1,2], [27,2,2], [47,2,0], [50,2,1], [52,2,2],
  [64,2,2,true,false,true], [67,2,2,true,true,true], [70,2,2,false,false,true],
]);
