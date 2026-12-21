// HUD：ミニマップ、速度・時刻・天気、地名、操作案内、全体地図、浮かぶ地名ラベル
import * as THREE from 'three';
import { drawMapPins } from './mapPins.js';
import { MAJOR } from './world.js';
import { T } from './tuning.js';
const PIN = '#c77dff'; /* ピンの色（ほかの印と重ならない色） */

// Use the same silhouette in both canvases and the legend. Opus owns the mark data.
function markShape(m) {
  if (m.lg === '補給物資') return 'diamond';
  if (m.lg === 'ギャングのアジト') return 'house';
  return m.s || 'dot';
}

function placeIcon(g, shape, x, y, r) {
  g.moveTo(x, y-r);
  if (shape === 'house') {
    g.lineTo(x+r, y-r*.15); g.lineTo(x+r, y+r);
    g.lineTo(x-r, y+r); g.lineTo(x-r, y-r*.15);
  } else {
    g.lineTo(x+r, y); g.lineTo(x, y+r); g.lineTo(x-r, y);
  }
  g.closePath();
}

const $ = (s) => document.querySelector(s);
const ALIAS = { '渋谷センター街': 'センター街', '松涛文化村ストリート': '文化村通り', '青山通り(金王坂)': '青山通り（金王坂）', 'Tamagawa-dori': '玉川通り' };
// 道路名がない場所の地名（位置は地図から推定）
const GOOD_NAME = (n) => /[ぁ-んァ-ヶ一-龠]/.test(n) && /(通り|坂|小路|横丁|ストリート|ロード|アベニュー|街|並木|遊歩道|ステージ)$/.test(n.replace(/\(.*\)$/, '')) && !/号線|路線|区道|都道|国道|;|出口|入口|東急|首都高/.test(n);
const ZONES = [
  { n: 'スクランブル交差点', x: 0, z: 0, r: 34, big: 1 },
  { n: 'ハチ公前広場', x: 22, z: 52, r: 26 },
  { n: '渋谷駅', x: 95, z: 120, r: 45 },
  { n: '宮下通り', x: 150, z: -250, r: 90 },
];
const LABELS = ['スクランブル交差点', 'センター街', '宮下通り', '公園通り', '道玄坂', '文化村通り', '明治通り', '井ノ頭通り', 'スペイン坂', '宮益坂', '玉川通り', 'ハチ公前広場', '渋谷駅', 'キャットストリート', '青山通り', '渋谷中央通り'];

function updateText(selector, text) {
  const el = $(selector);
  if (el.textContent !== text) el.textContent = text;
}

function setLabelOpacity(label, opacity) {
  if (label.opacity === opacity) return;
  label.el.style.opacity = opacity;
  label.opacity = opacity;
}

export class HUD {
  constructor(world) {
    this.pins = []; this.pinN = 0;
    this.W = world; this.mini = $('#mini'); this.mg = this.mini.getContext('2d');
    this.buildMapImage();
    this.areaEl = $('#area'); this.area = ''; this.areaT = 0;
    // 地名ラベルの位置
    const byName = new Map();
    for (const E of world.edges) { if (!E.name || E.elev) continue; const n = ALIAS[E.name] || E.name; let a = byName.get(n); if (!a) byName.set(n, a = []); a.push(E); }
    this.byName = byName; this.labels = [];
    const box = $('#labels');
    for (const n of LABELS) {
      let x, z, y = 7;
      const zn = ZONES.find(q => q.n === n);
      if (zn) { x = zn.x; z = zn.z; y = zn.big ? 13 : 8; }
      else { const es = byName.get(n); if (!es) continue; let cx = 0, cz = 0, k = 0; for (const E of es) for (let i = 0; i < E.pts.length; i += 2) { cx += E.pts[i]; cz += E.pts[i + 1]; k++; } cx /= k; cz /= k; let bd = 1e9; for (const E of es) for (let i = 0; i < E.pts.length; i += 2) { const d = Math.hypot(E.pts[i] - cx, E.pts[i + 1] - cz); if (d < bd) { bd = d; x = E.pts[i]; z = E.pts[i + 1]; } } }
      const el = document.createElement('div'); el.className = 'lbl' + (zn && zn.big ? ' big' : ''); el.textContent = n; box.appendChild(el);
      this.labels.push({ n, x, y, z, el });
    }
    // 移動する地名は毎フレーム計測せず、レイアウト変更時だけ寸法を保存。
    const panel = $('#gobj');
    if (panel && document.body.classList.contains('touch')) {
      const measure = () => {
        this.panelRect = panel.getBoundingClientRect();
        for (const L of this.labels) {
          L.width = L.el.offsetWidth;
          L.height = L.el.offsetHeight;
        }
      };
      const sizes = new ResizeObserver(measure);
      sizes.observe(panel);
      for (const L of this.labels) sizes.observe(L.el);
      // 乗降と画面回転では同じ幅のパネルが左右に移動することもある。
      new MutationObserver(measure).observe($('#touch'), { attributes: true, attributeFilter: ['class'] });
      window.addEventListener('resize', measure);
    }
    this.v = new THREE.Vector3(); this.t = 0;
  }
  buildMapImage() {
    const S = 1800, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d'); const R = this.W.R; const k = S / (2 * R);
    g.fillStyle = '#0b0b12'; g.fillRect(0, 0, S, S);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const road = (E, w, c) => { g.strokeStyle = c; g.lineWidth = w * k; g.beginPath(); const p = E.pts; g.moveTo((p[0] + R) * k, (p[1] + R) * k); for (let i = 2; i < p.length; i += 2) g.lineTo((p[i] + R) * k, (p[i + 1] + R) * k); g.stroke(); };
    for (const E of this.W.edges) if (!E.elev && !E.drive) road(E, Math.max(2, E.w), '#262634');
    for (const E of this.W.edges) if (E.drive && !MAJOR.has(E.cls)) road(E, E.w + 2, '#3a3a4c');
    for (const E of this.W.edges) if (E.drive && MAJOR.has(E.cls)) road(E, E.w + 3, '#5b4a6e');
    for (const E of this.W.edges) if (E.elev) road(E, E.w, 'rgba(255,140,60,.35)');
    g.fillStyle = '#1b1b26'; g.strokeStyle = '#2b2b3a'; g.lineWidth = 1;
    for (const b of this.W.buildings) { g.beginPath(); const p = b.p; g.moveTo((p[0] + R) * k, (p[1] + R) * k); for (let i = 2; i < p.length; i += 2) g.lineTo((p[i] + R) * k, (p[i + 1] + R) * k); g.closePath(); g.fill(); g.stroke(); }
    // スクランブル
    g.strokeStyle = '#ff2d8a'; g.lineWidth = 3; g.beginPath(); g.arc(R * k, R * k, 22 * k, 0, 7); g.stroke();
    this.mapImg = cv; this.mapK = k;
  }
  // 現在地の地名
  areaAt(x, z) {
    for (const q of ZONES) if (Math.hypot(x - q.x, z - q.z) < q.r) return q.n;
    let best = '', bd = 22; const o = {};
    for (const [n, es] of this.byName) {
      if (!GOOD_NAME(n)) continue; // 通り・坂・横丁などの地名だけ（番号付きの道路名、店名、英語表記は出さない）
      for (const E of es) { const p = E.pts; for (let i = 0; i + 3 < p.length; i += 2) { const ax = p[i], az = p[i + 1], ex = p[i + 2] - ax, ez = p[i + 3] - az; const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))); const d = Math.hypot(x - ax - ex * t, z - az - ez * t) - E.w / 2; if (d < bd) { bd = d; best = n.replace(/\(.*\)$/, ''); } } }
    }
    return best;
  }
  update(dt, st) {
    this.t += dt;
    // 地名
    this.areaT -= dt;
    if (this.areaT <= 0) {
      this.areaT = .5; const a = this.areaAt(st.x, st.z);
      if (a && a !== this.area) { this.area = a; this.areaEl.innerHTML = ''; const s = document.createElement('span'); s.textContent = a; this.areaEl.appendChild(s); this.areaEl.classList.remove('show'); void this.areaEl.offsetWidth; this.areaEl.classList.add('show'); }
    }
    updateText('#clock', st.clock);
    updateText('#weather', st.weather);
    updateText('#spd', String(Math.round(st.kmh)));
    updateText('#spdu', st.inCar ? 'km/h' : 'km/h　徒歩');
    this.drawMini(st);
    // 浮かぶラベル
    const cam = st.camera; const v = this.v; const chk = (this.fr = (this.fr || 0) + 1) % 8 === 0;
    const top = document.body.classList.contains('touch') ? 150 : 0;
    const panel = document.body.classList.contains('crime') ? this.panelRect : null;
    for (const L of this.labels) {
      const d = Math.hypot(L.x - cam.position.x, L.z - cam.position.z);
      if (d > 260 || d < 8) { setLabelOpacity(L, 0); continue; }
      if (chk) { // 建物に隠れているか（2Dで線をたどる）
        L.hid = false; const n = Math.ceil(d / 4);
        for (let i = 2; i < n - 1; i++) { const t = i / n; const x = cam.position.x + (L.x - cam.position.x) * t, z = cam.position.z + (L.z - cam.position.z) * t, y = cam.position.y + (L.y - cam.position.y) * t; if (this.W.buildingAt(x, z, y)) { L.hid = true; break; } }
      }
      if (L.hid) { setLabelOpacity(L, 0); continue; }
      v.set(L.x, L.y, L.z).project(cam);
      if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) { setLabelOpacity(L, 0); continue; }
      const sx = (v.x * .5 + .5) * innerWidth, sy = (-v.y * .5 + .5) * innerHeight;
      const scale = Math.max(.55, Math.min(1.25, 90 / d));
      if (panel?.width) {
        const cy = sy - L.height / 2;
        const w = L.width * scale / 2, h = L.height * scale / 2;
        if (sx + w > panel.left && sx - w < panel.right && cy + h > panel.top && cy - h < panel.bottom) {
          setLabelOpacity(L, 0);
          continue;
        }
      }
      // 位置が同じでも遮蔽とパネル判定は毎回反映する。
      if (L.sx !== sx || L.sy !== sy || L.scale !== scale) {
        L.el.style.transform = `translate(-50%,-100%) translate(${sx}px,${sy}px) scale(${scale})`;
        L.sx = sx; L.sy = sy; L.scale = scale;
      }
      setLabelOpacity(L, Math.min(1, (260 - d) / 60) * Math.min(1, (d - 8) / 10) * Math.max(0, Math.min(1, (sy - top) / 40)));
    }
  }
  drawMini(st) {
    const g = this.mg, c = this.mini, S = c.width; const R = this.W.R, k = this.mapK; const zoom = st.inCar ? 1.05 + Math.min(1, st.kmh / 100) * .5 : .8; // m→px
    g.save(); g.clearRect(0, 0, S, S); g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 2, 0, 7); g.clip();
    g.fillStyle = '#07070c'; g.fillRect(0, 0, S, S);
    g.translate(S / 2, S / 2); g.rotate(st.camYaw); g.scale(1 / zoom, 1 / zoom);
    g.drawImage(this.mapImg, -(st.x + R) * k, -(st.z + R) * k);
    // 目標
    if (st.target) { const tx = (st.target.x - st.x) * k, tz = (st.target.z - st.z) * k; const r = S / 2 * zoom - 10; const d = Math.hypot(tx, tz); const f = d > r ? r / d : 1; g.fillStyle = '#ffd400'; g.shadowColor = '#ffd400'; g.shadowBlur = 12; g.beginPath(); g.arc(tx * f, tz * f, (7 + Math.sin(this.t * 8) * 2) * zoom, 0, 7); g.fill(); g.shadowBlur = 0; }
    // ゲームの印（障害・バス・恨みの相手・警察など）。edge:true は円の縁に貼り付けて方向を示す
    // 封鎖された地区（格子の塗り）
    /* ルート（シロ：部品箱・障害まで）。点線を流して進む向きを見せる */
    if (st.marks) for (const m of st.marks) { if (!m.route) continue; g.save(); g.strokeStyle = m.c; g.globalAlpha = .9; g.lineWidth = 3.2 * zoom; g.lineJoin = g.lineCap = 'round'; g.setLineDash([7 * zoom, 5 * zoom]); g.lineDashOffset = -this.t * 22 * zoom; g.shadowColor = m.c; g.shadowBlur = 6; g.beginPath(); m.route.forEach(([x, z], i) => { const px = (x - st.x) * k, pz = (z - st.z) * k; if (i) g.lineTo(px, pz); else g.moveTo(px, pz); }); g.stroke(); g.restore(); }
    if (st.marks) for (const m of st.marks) {
      if (!m.cells || (m.blink && Math.sin(this.t * 6) < 0)) continue;
      g.fillStyle = m.c;
      const w = m.size * k;
      // Distance from the circle centre to the nearest cell edge, including seam padding.
      const reach = S * .5 * zoom;
      for (const [cx, cz] of m.cells) {
        const dx = (cx - st.x) * k, dz = (cz - st.z) * k;
        const ax = Math.max(0, Math.abs(dx) - w/2 - .5);
        const az = Math.max(0, Math.abs(dz) - w/2 - .5);
        if (ax * ax + az * az > reach * reach) continue;
        g.fillRect(dx - w / 2, dz - w / 2, w + .5, w + .5);
      }
    }
    if (st.marks) for (const m of st.marks) {
      if (m.cells || m.route) continue;
      if (m.blink && Math.sin(this.t * 10) < 0) continue;
      let tx = (m.x - st.x) * k, tz = (m.z - st.z) * k; const r = S / 2 * zoom - 12; const d = Math.hypot(tx, tz); if (d > r) { if (!m.edge) continue; tx *= r / d; tz *= r / d; }
      g.fillStyle = m.c; g.shadowColor = m.c; g.shadowBlur = 8; const z2 = zoom * (m.big ? 1.5 : 1);
      g.save(); g.translate(tx, tz); g.rotate(-st.camYaw); g.beginPath();
      const shape = markShape(m);
      if (shape === 'house' || shape === 'diamond') placeIcon(g, shape, 0, 0, 8*z2);
      else if (m.s === 'sq') g.rect(-5 * z2, -5 * z2, 10 * z2, 10 * z2); else if (m.s === 'tri') { g.moveTo(0, -7 * z2); g.lineTo(6 * z2, 5 * z2); g.lineTo(-6 * z2, 5 * z2); g.closePath(); } else if (m.s === 'x') { g.lineWidth = 3 * zoom; g.strokeStyle = m.c; g.moveTo(-5 * z2, -5 * z2); g.lineTo(5 * z2, 5 * z2); g.moveTo(5 * z2, -5 * z2); g.lineTo(-5 * z2, 5 * z2); g.stroke(); } else g.arc(0, 0, 4.5 * z2, 0, 7);
      if (m.s !== 'x') g.fill(); g.restore(); g.shadowBlur = 0;
    }
    /* ピン：範囲の外なら円の縁に出して方向を示す */
    for (const p of this.pins) { let tx = (p.x - st.x) * k, tz = (p.z - st.z) * k; const r = S / 2 * zoom - 12, d = Math.hypot(tx, tz); if (d > r) { tx *= r / d; tz *= r / d; }
      g.save(); g.translate(tx, tz); g.rotate(-st.camYaw); g.scale(zoom, zoom); g.fillStyle = PIN; g.shadowColor = PIN; g.shadowBlur = 8; g.beginPath(); g.moveTo(0, 0); g.lineTo(-4, -9); g.arc(0, -10.5, 4.6, Math.PI * .8, Math.PI * .2); g.closePath(); g.fill(); g.restore(); }
    g.restore();
    // 自分
    g.save(); g.translate(S / 2, S / 2); g.rotate(-st.heading + st.camYaw + Math.PI);
    g.fillStyle = '#29e6ff'; g.shadowColor = '#29e6ff'; g.shadowBlur = 10; g.beginPath(); g.moveTo(0, -9); g.lineTo(6.5, 7); g.lineTo(0, 3.5); g.lineTo(-6.5, 7); g.closePath(); g.fill(); g.restore();
    // 方位
    g.save(); g.translate(S / 2, S / 2); g.rotate(st.camYaw); g.fillStyle = '#ff2d8a'; g.font = '700 13px "M PLUS 1p",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', 0, -S / 2 + 13); g.restore();
  }
  /* 全体地図の表示範囲：zoom 1 で全体、ホイール・ピンチ・＋−ボタンで拡大、ドラッグで移動、ダブルクリックで全体に戻す */
  bigView() { if (!this.bv) this.bv = { z: 2.2, cx: 0, cz: 0, follow: true } /* 開いた直後は自分のまわりを拡大して見せる */; return this.bv; }
  bigZoom(f, px, pz) { /* px,pz：拡大の中心にする世界座標（省略時は今の中心） */
    const v = this.bigView(), R = this.W.R, z0 = v.z; v.z = Math.max(1, Math.min(6, v.z * f));
    if (px !== undefined && v.z !== z0) { v.cx = px + (v.cx - px) * z0 / v.z; v.cz = pz + (v.cz - pz) * z0 / v.z; v.follow = false; }
    if (v.z === 1) { v.cx = v.cz = 0; v.follow = true; } this.bigClamp(); if (this.bigSt) this.drawBigMap(this.bigSt);
  }
  bigClamp() { const v = this.bv, m = this.W.R * (1 - 1 / v.z); v.cx = Math.max(-m, Math.min(m, v.cx)); v.cz = Math.max(-m, Math.min(m, v.cz)); }
  bindBigMap() {
    const cv = $('#bigmap'), pts = new Map(); let last = null, pinch = 0, moved = 0;
    const world = (e) => { const r = cv.getBoundingClientRect(), v = this.bigView(), R = this.W.R; return [v.cx + ((e.clientX - r.left) / r.width - .5) * 2 * R / v.z, v.cz + ((e.clientY - r.top) / r.height - .5) * 2 * R / v.z]; };
    cv.addEventListener('wheel', (e) => { e.preventDefault(); const [x, z] = world(e); this.bigZoom(e.deltaY < 0 ? 1.25 : 1 / 1.25, x, z); }, { passive: false });
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, e); moved = 0; last = { x: e.clientX, y: e.clientY }; pinch = 0; }); /* 押した位置から動いた量を数える（すばやいドラッグでピンが置かれないように） */
    cv.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, e); const v = this.bigView(), r = cv.getBoundingClientRect(), R = this.W.R;
      const L = [...pts.values()];
      if (L.length >= 2) { const d = Math.hypot(L[0].clientX - L[1].clientX, L[0].clientY - L[1].clientY); if (pinch) { const mid = { clientX: (L[0].clientX + L[1].clientX) / 2, clientY: (L[0].clientY + L[1].clientY) / 2 }; const [x, z] = world(mid); this.bigZoom(d / pinch, x, z); } pinch = d; moved = 99; return; }
      if (last) { const dx = e.clientX - last.x, dy = e.clientY - last.y; moved += Math.abs(dx) + Math.abs(dy); if (v.z > 1) { v.cx -= dx / r.width * 2 * R / v.z; v.cz -= dy / r.height * 2 * R / v.z; v.follow = false; this.bigClamp(); if (this.bigSt) this.drawBigMap(this.bigSt); } }
      last = { x: e.clientX, y: e.clientY };
    });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = 0; last = null; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    /* クリック（タップ）でピンを置く。近くのピンをもう一度押すと外す。ドラッグ・ピンチのあとは置かない */
    cv.addEventListener('click', (e) => { e.stopPropagation(); if (moved > 6) return; const [x, z] = world(e); const r = cv.getBoundingClientRect(); this.togglePin(x, z, T.map.pinTap / r.width * 2 * this.W.R / this.bigView().z); });
    { const L = $('#mapLegend'); if (L) { L.addEventListener('click', (e) => e.stopPropagation()); L.open = !document.body.classList.contains('touch') && innerWidth > 700; } } /* スマホでは畳んでおき、押すと開く */
    $('#mapPinClr')?.addEventListener('click', (e) => { e.stopPropagation(); this.pins = []; if (this.bigSt) this.drawBigMap(this.bigSt); });
    $('#mapZin')?.addEventListener('click', (e) => { e.stopPropagation(); this.bigZoom(1.5); });
    $('#mapZout')?.addEventListener('click', (e) => { e.stopPropagation(); this.bigZoom(1 / 1.5); });
    $('#mapZme')?.addEventListener('click', (e) => { e.stopPropagation(); const v = this.bigView(); if (v.z < 2.5) v.z = 2.5; v.follow = true; if (this.bigSt) this.drawBigMap(this.bigSt); });
  }
  /* プレイヤーが置くピン（最大 T.map.pins 本。あふれたら古い順に外す） */
  togglePin(x, z, near) {
    const i = this.pins.findIndex(p => Math.hypot(p.x - x, p.z - z) < near);
    if (i >= 0) this.pins.splice(i, 1); else { this.pins.push({ x, z, n: ++this.pinN }); while (this.pins.length > T.map.pins) this.pins.shift(); }
    if (this.bigSt) this.drawBigMap(this.bigSt);
  }
  /* 凡例：今の地図に出ている印から作る（lg を持つ印だけ）。ミニマップだけの印は固定で添える */
  legend(st) {
    const seen = new Map(); const add = (k, c, s) => { if (!seen.has(k)) seen.set(k, { c, s }); };
    add('自分', '#29e6ff', 'me'); if (this.pins.length) add('ピンを押して外す', PIN, 'pin');
    if (st.target) add('追う車', '#ffd400', 'dot');
    if (st.marks) for (const m of st.marks) if (m.lg) add(m.lg, m.c, m.cells ? 'area' : m.route ? 'line' : markShape(m));
    const sh = (o) => o.s === 'area' ? `<i class="lgA" style="background:${o.c}"></i>` : o.s === 'line' ? `<i class="lgL" style="border-color:${o.c}"></i>` : `<i class="lg-${o.s}" style="--c:${o.c}"></i>`;
    let h = [...seen].map(([k, o]) => `<li>${sh(o)}${k}</li>`).join('');
    if (st.marks) h += `<li class="lgH">ミニマップだけ</li><li><i class="lg-dot" style="--c:#ff9a3a"></i>人（服の色）</li><li><i class="lg-x" style="--c:#fff"></i>遺体</li><li><i class="lg-tri" style="--c:#ff3030"></i>警察（赤）</li><li><i class="lg-dot" style="--c:#ff8060"></i>交番</li><li><i class="lg-dot" style="--c:#8a2030"></i>ギャング</li>`;
    if (h !== this.lgHtml) { this.lgHtml = h; const el = $('#mapLegend ul'); if (el) el.innerHTML = h; }
  }
  drawBigMap(st) {
    this.bigSt = st; if (!this.bindDone) { this.bindDone = true; this.bindBigMap(); }
    const cv = $('#bigmap'); const s = Math.min(innerWidth, innerHeight) * .86; const px = Math.floor(s * Math.min(2, devicePixelRatio)); if (cv.width !== px) { cv.width = cv.height = px; cv.style.width = cv.style.height = s + 'px'; }
    const g = cv.getContext('2d'); const S = cv.width; const R = this.W.R; const v = this.bigView();
    if (v.follow && v.z > 1) { v.cx = st.x; v.cz = st.z; this.bigClamp(); }
    const k = S / (2 * R), Z = v.z, u = 1 / Math.sqrt(Z); /* 拡大しても印と文字は大きくなりすぎないよう縮める */
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#07070c'; g.fillRect(0, 0, S, S);
    g.translate(S / 2, S / 2); g.scale(Z, Z); g.translate(-(v.cx + R) * k, -(v.cz + R) * k);
    g.drawImage(this.mapImg, 0, 0, S, S);
    g.font = `700 ${Math.round(S / 70 / Z * Math.min(1.6, Math.sqrt(Z)))}px "M PLUS 1p",sans-serif`; g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,.85)';
    for (const L of this.labels) { g.fillText(L.n, (L.x + R) * k, (L.z + R) * k); }
    if (st.target) { g.fillStyle = '#ffd400'; g.beginPath(); g.arc((st.target.x + R) * k, (st.target.z + R) * k, S / 120 * u, 0, 7); g.fill(); }
    if (st.marks) for (const m of st.marks) { if (!m.cells) continue; g.fillStyle = m.c; const w = m.size * k; for (const [cx, cz] of m.cells) g.fillRect((cx + R) * k - w / 2, (cz + R) * k - w / 2, w + .5 / Z, w + .5 / Z); if (m.label) { g.fillStyle = '#fff'; g.fillText(m.label, (m.cx + R) * k, (m.cz + R) * k); } }
    if (st.marks) for (const m of st.marks) { if (!m.route) continue; g.save(); g.strokeStyle = m.c; g.lineWidth = Math.max(2, S / 260) / Z * Math.sqrt(Z); g.lineJoin = g.lineCap = 'round'; g.setLineDash([S / 120 / Z, S / 200 / Z]); g.beginPath(); m.route.forEach(([x, z], i) => { const px = (x + R) * k, pz = (z + R) * k; if (i) g.lineTo(px, pz); else g.moveTo(px, pz); }); g.stroke(); g.restore(); }
    // Keep mission labels readable as the viewport shrinks, without enlarging street names.
    const displaySize = cv.clientWidth || S;
    const cssPixel = S / displaySize / Z;
    const labelBounds = this.pins.length ? [] : null;
    const fontSize = Math.max(11 * cssPixel, S / 70 / Z * Math.min(1.6, Math.sqrt(Z)));
    g.font = `700 ${fontSize}px "M PLUS 1p",sans-serif`;
    g.lineJoin = 'round'; g.lineWidth = 2.5 * cssPixel; g.strokeStyle = '#080919';
    if (st.marks) for (const m of st.marks) { if (m.local || m.cells || m.route) continue; const px = (m.x + R) * k, pz = (m.z + R) * k, q = S / (m.big ? 90 : 140) * u; g.fillStyle = m.c; g.beginPath(); /* 形はミニマップ・凡例と揃える */
      const shape = markShape(m);
      if (shape === 'house' || shape === 'diamond') placeIcon(g, shape, px, pz, Math.max(q*1.15, 5*cssPixel));
      else if (m.s === 'sq') g.rect(px - q * .85, pz - q * .85, q * 1.7, q * 1.7); else if (m.s === 'tri') { g.moveTo(px, pz - q * 1.2); g.lineTo(px + q, pz + q * .8); g.lineTo(px - q, pz + q * .8); g.closePath(); } else g.arc(px, pz, q, 0, 7);
      g.fill();
      if (m.label) {
        const y = pz - Math.max(q * 1.25, 5 * cssPixel) - 3 * cssPixel;
        if (labelBounds) {
          const half = g.measureText(m.label).width / cssPixel / 2 + 2;
          const x = displaySize / 2 + (m.x - v.cx) * k / cssPixel;
          const base = displaySize / 2 + (y - (v.cz + R) * k) / cssPixel;
          labelBounds.push({left:x-half, right:x+half, top:base-fontSize/cssPixel-2, bottom:base+3});
        }
        g.strokeText(m.label, px, y);
        g.fillStyle = '#fff'; g.fillText(m.label, px, y);
      }
    }
    drawMapPins(g, this.pins, st, R, k, PIN, displaySize, labelBounds);
    g.save(); g.translate((st.x + R) * k, (st.z + R) * k); g.scale(u, u); g.rotate(-st.heading + Math.PI); g.fillStyle = '#29e6ff'; g.beginPath(); g.moveTo(0, -S / 80); g.lineTo(S / 120, S / 100); g.lineTo(-S / 120, S / 100); g.closePath(); g.fill(); g.restore();
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = 'rgba(255,255,255,.75)'; g.font = `700 ${Math.round(S / 45)}px "M PLUS 1p",sans-serif`; g.textAlign = 'right'; g.fillText(`×${Z.toFixed(1)}`, S - S / 40, S - S / 40);
    this.legend(st);
  }

}
