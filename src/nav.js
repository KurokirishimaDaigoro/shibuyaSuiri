// 道路グラフ上の経路探索（名前付きキャラが歩道を通って目的地へ行く）
import { WALK } from './world.js';

export class Nav {
  constructor(world) {
    this.W = world; const N = world.nodes.length / 2; this.N = N;
    this.adj = Array.from({ length: N }, () => []);
    for (const E of world.edges) { if (E.elev || !(E.drive || WALK.has(E.cls))) continue; this.adj[E.a].push(E); this.adj[E.b].push(E); }
    this.cell = 40; this.grid = new Map();
    for (let i = 0; i < N; i++) { if (!this.adj[i].length) continue; const k = this.key(world.nodes[2 * i], world.nodes[2 * i + 1]); let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(i); }
    this.g = new Float32Array(N); this.from = new Int32Array(N); this.fromE = new Array(N); this.seen = new Int32Array(N); this.stamp = 0;
  }
  key(x, z) { return (Math.floor(x / this.cell) + 500) * 4096 + Math.floor(z / this.cell) + 500; }
  nearest(x, z) {
    const W = this.W; let best = -1, bd = 1e18;
    for (let r = 0; r < 4 && best < 0; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { const a = this.grid.get(this.key(x + i * this.cell, z + j * this.cell)); if (!a) continue; for (const n of a) { const d = (W.nodes[2 * n] - x) ** 2 + (W.nodes[2 * n + 1] - z) ** 2; if (d < bd) { bd = d; best = n; } } }
    return best;
  }
  // 経路（点列）を返す。車道は進行方向の左側の歩道を歩く
  path(ax, az, bx, bz, maxIt = 6000) {
    const W = this.W, s = this.nearest(ax, az), t = this.nearest(bx, bz); if (s < 0 || t < 0) return [[bx, bz]];
    const st = ++this.stamp; const open = [[0, s]]; this.g[s] = 0; this.seen[s] = st; this.from[s] = -1; this.fromE[s] = null;
    const tx = W.nodes[2 * t], tz = W.nodes[2 * t + 1]; let it = 0, found = false;
    while (open.length && it++ < maxIt) {
      // 小さな配列なので線形で最小を取る
      let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i; const [, n] = open[bi]; open[bi] = open[open.length - 1]; open.pop();
      if (n === t) { found = true; break; }
      for (const E of this.adj[n]) {
        const m = E.a === n ? E.b : E.a; const cost = E.len * (E.drive && E.w > 14 ? 1.15 : 1); const g = this.g[n] + cost;
        if (this.seen[m] === st && g >= this.g[m]) continue;
        this.seen[m] = st; this.g[m] = g; this.from[m] = n; this.fromE[m] = E;
        open.push([g + Math.hypot(W.nodes[2 * m] - tx, W.nodes[2 * m + 1] - tz), m]);
      }
    }
    if (!found) return [[bx, bz]];
    const chain = []; for (let n = t; this.from[n] >= 0; n = this.from[n]) chain.push([this.fromE[n], this.from[n]]); chain.reverse();
    const pts = [];
    for (const [E, fromN] of chain) {
      const p = E.pts, n = p.length / 2, fwd = E.a === fromN; const off = E.drive ? E.w / 2 + 1.6 : 0;
      for (let k = 0; k < n; k++) {
        const i = fwd ? k : n - 1 - k, j = fwd ? Math.min(n - 1, k + 1) : Math.max(0, n - 2 - k); const i0 = fwd ? Math.max(0, k - 1) : Math.min(n - 1, n - k);
        let dx = p[2 * j] - p[2 * i0], dz = p[2 * j + 1] - p[2 * i0 + 1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        let x = p[2 * i] + dz * off, z = p[2 * i + 1] - dx * off; // 左側
        if (W.buildingAt(x, z)) { x = p[2 * i] + dz * off * .4; z = p[2 * i + 1] - dx * off * .4; }
        const last = pts[pts.length - 1]; if (!last || Math.hypot(last[0] - x, last[1] - z) > 1.5) pts.push([x, z]);
      }
    }
    pts.push([bx, bz]); return pts;
  }
  // 歩ける場所のランダムな点（中心cx,czから半径r以内）
  randomPoint(rnd, cx, cz, r) {
    const W = this.W;
    for (let t = 0; t < 80; t++) {
      const n = Math.floor(rnd() * this.N); if (!this.adj[n].length) continue; const x = W.nodes[2 * n], z = W.nodes[2 * n + 1];
      if (Math.hypot(x - cx, z - cz) > r) continue; const E = this.adj[n][0]; const off = E.drive ? E.w / 2 + 1.8 : 0; const a = rnd() * 6.28;
      const px = x + Math.cos(a) * off, pz = z + Math.sin(a) * off; if (W.buildingAt(px, pz) || (E.drive && W.road(px, pz) > .5)) continue; return [px, pz];
    }
    return [cx, cz];
  }
}
