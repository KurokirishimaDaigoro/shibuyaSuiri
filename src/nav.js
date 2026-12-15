// 道路グラフ上の経路探索（名前付きキャラが歩道を通って目的地へ行く）
import { WALK } from './world.js';

export class Nav {
  constructor(world, drive = false) { // drive=true：車道だけの経路（クロAIの運転用）。点は左車線に寄せる
    this.W = world; this.drive = drive; const N = world.nodes.length / 2; this.N = N;
    this.adj = Array.from({ length: N }, () => []);
    for (const E of world.edges) { if (E.elev || !(drive ? E.drive && E.w >= 5.5 : (E.drive || WALK.has(E.cls)))) continue; this.adj[E.a].push(E); this.adj[E.b].push(E); }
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
  // 一番近い道（辺）と、その上の最寄り位置
  nearestEdge(x, z) {
    let best = null, bd = 1e18;
    const near = new Set(); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = this.grid.get(this.key(x + i * this.cell, z + j * this.cell)); if (a) for (const n of a) for (const E of this.adj[n]) near.add(E); }
    const cand = near.size ? near : new Set(this.W.edges.filter(E => !E.elev && this.adj[E.a].length));
    for (const E of cand) { const p = E.pts; for (let i = 0; i + 3 < p.length; i += 2) { const ax = p[i], az = p[i + 1], ex = p[i + 2] - ax, ez = p[i + 3] - az; const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))); const d = (ax + ex * t - x) ** 2 + (az + ez * t - z) ** 2; if (d < bd) { bd = d; best = { E, seg: i / 2, t }; } } }
    if (best && bd > 90 * 90) { // 近くの格子に無ければ全体から
      for (const E of this.W.edges) { if (E.elev || !this.adj[E.a].length) continue; const p = E.pts; for (let i = 0; i + 3 < p.length; i += 2) { const ax = p[i], az = p[i + 1], ex = p[i + 2] - ax, ez = p[i + 3] - az; const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))); const d = (ax + ex * t - x) ** 2 + (az + ez * t - z) ** 2; if (d < bd) { bd = d; best = { E, seg: i / 2, t }; } } }
    }
    return best;
  }
  // 辺の点列を、端点 fromN から seg 番目の区間まで（歩道側にずらして）pts に足す
  walkEdge(E, fromN, uptoSeg, pts, full) {
    const W = this.W, p = E.pts, n = p.length / 2, fwd = E.a === fromN; const off = this.drive ? E.w * .25 : E.drive ? E.w / 2 + 1.6 : 0;
    const last = full ? n - 1 : (fwd ? uptoSeg : uptoSeg + 1);
    for (let k = 0; k < n; k++) {
      const i = fwd ? k : n - 1 - k; if (!full && (fwd ? i > last : i < last)) break;
      const j = fwd ? Math.min(n - 1, i + 1) : Math.max(0, i - 1), i0 = fwd ? Math.max(0, i - 1) : Math.min(n - 1, i + 1);
      let dx = p[2 * j] - p[2 * i0], dz = p[2 * j + 1] - p[2 * i0 + 1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      let x = p[2 * i] + dz * off, z = p[2 * i + 1] - dx * off; // 進行方向の左側
      if (W.buildingAt(x, z)) { x = p[2 * i] + dz * off * .4; z = p[2 * i + 1] - dx * off * .4; }
      const q = pts[pts.length - 1]; if (!q || Math.hypot(q[0] - x, q[1] - z) > 1.5) pts.push([x, z]);
    }
  }
  // 経路（点列）を返す。車道は進行方向の左側の歩道を歩き、最後は目的地のある道に沿って近づく
  // penalty(x, z)：その点を通る費用の倍率（封鎖区域を避けるのに使う。game.js が設定）
  path(ax, az, bx, bz, maxIt = 8000) {
    const W = this.W, se = this.nearestEdge(ax, az), te = this.nearestEdge(bx, bz); if (!se || !te) return [[bx, bz]];
    const segLen = (E, seg, t, toB) => { const c = E.cum; const at = c[seg] + (c[seg + 1] - c[seg]) * t; return toB ? E.len - at : at; };
    if (se.E === te.E) return [[bx, bz]];
    const st = ++this.stamp; const open = [];
    for (const n of [se.E.a, se.E.b]) { const g = segLen(se.E, se.seg, se.t, n === se.E.b); this.g[n] = g; this.seen[n] = st; this.from[n] = -1; this.fromE[n] = null; open.push([g, n]); }
    const goal = new Map([[te.E.a, segLen(te.E, te.seg, te.t, false)], [te.E.b, segLen(te.E, te.seg, te.t, true)]]);
    let it = 0, bestEnd = -1, bestCost = 1e18; const done = new Set();
    while (open.length && it++ < maxIt) {
      let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i; const [f, n] = open[bi]; open[bi] = open[open.length - 1]; open.pop();
      if (f >= bestCost) break;
      if (goal.has(n) && !done.has(n)) { done.add(n); const c = this.g[n] + goal.get(n); if (c < bestCost) { bestCost = c; bestEnd = n; } if (done.size === 2) break; }
      for (const E of this.adj[n]) {
        const m = E.a === n ? E.b : E.a; const g = this.g[n] + E.len * (E.drive && E.w > 14 ? 1.15 : 1) * (this.penalty ? this.penalty(W.nodes[2 * m], W.nodes[2 * m + 1]) : 1);
        if (this.seen[m] === st && g >= this.g[m]) continue;
        this.seen[m] = st; this.g[m] = g; this.from[m] = n; this.fromE[m] = E;
        open.push([g + Math.hypot(W.nodes[2 * m] - bx, W.nodes[2 * m + 1] - bz) * .9, m]);
      }
    }
    if (bestEnd < 0) return [[bx, bz]];
    const chain = []; for (let n = bestEnd; this.from[n] >= 0; n = this.from[n]) chain.push([this.fromE[n], this.from[n]]); chain.reverse();
    const pts = []; for (const [E, fromN] of chain) this.walkEdge(E, fromN, 0, pts, true);
    this.walkEdge(te.E, bestEnd, te.seg, pts, false);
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
