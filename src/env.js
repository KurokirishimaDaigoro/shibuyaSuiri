// 昼夜・天気・空・雨・ライトマップ・近傍ライトの選択・路面反射
import * as THREE from 'three';
import { U, NL, skyMaterial, rainMaterial } from './shaders.js';

// ---- 平面反射（y=0） ----
export class Mirror {
  constructor(w, h) {
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 0 });
    this.cam = new THREE.PerspectiveCamera(); this.texMat = new THREE.Matrix4();
    this.v = { n: new THREE.Vector3(0, 1, 0), cp: new THREE.Vector3(), view: new THREE.Vector3(), target: new THREE.Vector3(), look: new THREE.Vector3(), rot: new THREE.Matrix4(), plane: new THREE.Plane(), clip: new THREE.Vector4(), q: new THREE.Vector4() };
  }
  setSize(w, h) { this.rt.setSize(w, h); this.cleared = false; }
  renderFrame(renderer, scene, camera, composer, dt) {
    // Neither pass moves scene objects. Update once even if the mirror is skipped.
    const auto = scene.matrixWorldAutoUpdate;
    if (auto) scene.updateMatrixWorld();
    scene.matrixWorldAutoUpdate = false;
    try {
      this.render(renderer, scene, camera);
      composer.render(dt);
    } finally {
      scene.matrixWorldAutoUpdate = auto;
    }
  }
  render(renderer, scene, camera) {
    /* 設定で「路面の映り込み：切」のとき：映り込みを描かない（一度だけ黒で塗っておく） */
    if (this.enabled === false) { if (!this.cleared) { const prev = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); renderer.setRenderTarget(this.rt); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.setClearColor(cc, ca); renderer.setRenderTarget(prev); this.cleared = true; } return; }
    this.cleared = false;
    const v = this.v, cam = this.cam;
    // lookAt changes the quaternion after updating matrixWorld. Include late camera shake too.
    if (camera.matrixWorldAutoUpdate) camera.updateWorldMatrix(true, false);
    v.cp.setFromMatrixPosition(camera.matrixWorld);
    if (v.cp.y <= 0.05) return;
    v.view.set(v.cp.x, -v.cp.y, v.cp.z);
    v.rot.extractRotation(camera.matrixWorld); v.look.set(0, 0, -1).applyMatrix4(v.rot).add(v.cp);
    v.target.set(v.look.x, -v.look.y, v.look.z);
    cam.position.copy(v.view); cam.up.set(0, 1, 0).applyMatrix4(v.rot); cam.up.y *= -1; cam.lookAt(v.target);
    cam.far = camera.far; cam.near = camera.near; cam.updateMatrixWorld(); cam.projectionMatrix.copy(camera.projectionMatrix);
    this.texMat.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1); this.texMat.multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    // 斜めクリップ面
    v.plane.set(v.n, 0); v.plane.applyMatrix4(cam.matrixWorldInverse);
    v.clip.set(v.plane.normal.x, v.plane.normal.y, v.plane.normal.z, v.plane.constant);
    const pm = cam.projectionMatrix; const q = v.q;
    q.x = (Math.sign(v.clip.x) + pm.elements[8]) / pm.elements[0]; q.y = (Math.sign(v.clip.y) + pm.elements[9]) / pm.elements[5]; q.z = -1; q.w = (1 + pm.elements[10]) / pm.elements[14];
    v.clip.multiplyScalar(2 / v.clip.dot(q));
    pm.elements[2] = v.clip.x; pm.elements[6] = v.clip.y; pm.elements[10] = v.clip.z + 1 - .003; pm.elements[14] = v.clip.w;
    cam.layers.set(0);
    const prev = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(this.rt);
      if (!renderer.autoClear || !renderer.autoClearColor || !renderer.autoClearDepth) renderer.clear();
      renderer.render(scene, cam);
    } finally {
      renderer.setRenderTarget(prev);
    }
  }
}

// ---- 静的ライト（街灯・看板）のライトマップ焼き込み ----
export function bakeLightMap(lights, R, N = 1024) {
  const k = N / (2 * R);
  // Reuse one strip of float RGB sums. Keep the original light order in each pixel.
  const rows = Math.min(32, N);
  const acc = new Float32Array(N * rows * 3);
  const data = new Uint16Array(N * N * 4);
  const opaque = THREE.DataUtils.toHalfFloat(1);
  for (let top = 0; top < N; top += rows) {
    const end = Math.min(top + rows, N);
    acc.fill(0);
    for (const l of lights) {
      if (!l.i) continue;
      const rp = l.rad * (l.lamp ? 1 : .8) * k;
      const cz = (l.z + R) * k;
      if (cz + rp <= top || cz - rp >= end) continue;
      const cx = (l.x + R) * k;
      const intensity = l.i * Math.exp(-Math.max(0, l.y - 2) / 9) * .2;
      const i0 = Math.max(0, Math.floor(cx - rp)), i1 = Math.min(N - 1, Math.ceil(cx + rp));
      const j0 = Math.max(top, Math.floor(cz - rp)), j1 = Math.min(end - 1, Math.ceil(cz + rp));
      // Pixel centres outside the light disc need no square root.
      const radius2 = rp * rp;
      for (let j = j0; j <= j1; j++) {
        const dz = j + .5 - cz, dz2 = dz * dz;
        if (dz2 >= radius2) continue;
        let o = ((j - top) * N + i0) * 3;
        for (let i = i0; i <= i1; i++, o += 3) {
          const dx = i + .5 - cx;
          const distance2 = dx * dx + dz2;
          if (distance2 >= radius2) continue;
          const falloff = 1 - Math.sqrt(distance2) / rp;
          const f = falloff * falloff * intensity;
          acc[o] += l.r * f; acc[o + 1] += l.g * f; acc[o + 2] += l.b * f;
        }
      }
    }
    for (let p = 0, out = top * N * 4; p < (end - top) * N * 3; p += 3, out += 4) {
      data[out + 3] = opaque;
      if (!acc[p] && !acc[p + 1] && !acc[p + 2]) continue;
      for (let c = 0; c < 3; c++) {
        const v = acc[p + c];
        data[out + c] = THREE.DataUtils.toHalfFloat(v / (1 + v * .6));
      }
    }
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

// ---- 近傍ライトの選択（静的は空間ハッシュ、動的は毎フレーム） ----
export class LightPicker {
  constructor(lights, { staticLights = false } = {}) {
    this.staticLights = staticLights;
    this.L = lights; this.cell = 30; this.map = new Map();
    lights.forEach((l, i) => { const k = this.key(Math.floor(l.x / this.cell), Math.floor(l.z / this.cell)); let a = this.map.get(k); if (!a) this.map.set(k, a = []); a.push(i); });
    this.tmp = [];
    this.rows = [];
  }
  key(i, j) { return (i + 1000) * 4096 + (j + 1000); }
  rankLights(cx, cz) {
    const out = this.tmp; out.length = 0; const ci = Math.floor(cx / this.cell), cj = Math.floor(cz / this.cell);
    // Keep storage separate from the sorted list so ties retain cell traversal order.
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const cell = this.map.get(this.key(ci + i, cj + j));
      if (!cell) continue;
      for (const k of cell) {
        const l = this.L[k];
        if (!l.i || l.nl) continue;
        const slot = out.length;
        const row = this.rows[slot] ??= [0, null, 0];
        row[0] = Math.hypot(l.x - cx, l.z - cz) - l.i * 3;
        row[1] = l;
        out.push(row);
      }
    }
    out.sort((a, b) => a[0] - b[0]);
  }
  update(cx, cz, dyn) {
    // Only reuse rankings for immutable city lights. Dynamic slots still change every frame.
    if (!this.staticLights || cx !== this.lastX || cz !== this.lastZ) {
      this.rankLights(cx, cz);
      this.lastX = cx;
      this.lastZ = cz;
    }
    const out = this.tmp;
    const nStatic = Math.min(out.length, NL - Math.min(dyn.length, 18));
    const P = U.uLP.value, C = U.uLC.value, D = U.uLD.value; let n = 0;
    for (let i = 0; i < nStatic; i++) { const l = out[i][1]; P[n].set(l.x, l.y, l.z, l.rad * 1.1); C[n].set(l.r * l.i * 2.2, l.g * l.i * 2.2, l.b * l.i * 2.2, 0); D[n].set(0, -1, 0, -2); n++; }
    for (let i = 0; i < dyn.length && n < NL; i++) { const l = dyn[i]; P[n].set(l.x, l.y, l.z, l.rad); C[n].set(l.r, l.g, l.b, 1); D[n].set(l.dx || 0, l.dy ?? -1, l.dz || 0, l.cut ?? -2); n++; }
    for (; n < NL; n++) { P[n].set(0, -999, 0, .01); C[n].set(0, 0, 0, 0); }
    return out;
  }
}

// ---- 時刻と天気 ----
const lerp = (a, b, t) => a + (b - a) * t;
// Partition normalized uint16 thresholds by their upper nine bits. Insert
// in source order within each small bucket so equal thresholds stay stable.
function bucketRain(data, order) {
  const ends = new Uint16Array(512);
  for (let i = 3; i < data.length; i += 4) {
    if (++ends[data[i] >>> 7] > 128) return false; // clustered data: use native sort
  }
  let start = 0;
  for (let b = 0; b < ends.length; b++) {
    const size = ends[b];
    ends[b] = start;
    start += size;
  }
  for (let i = 0; i < order.length; i++) {
    order[ends[data[i * 4 + 3] >>> 7]++] = i;
  }
  // After stable distribution, each end is the next bucket's start.
  let first = 0;
  for (let b = 0; b < ends.length; b++) {
    const end = ends[b];
    for (let i = first + 1; i < end; i++) {
      const id = order[i], key = data[id * 4 + 3];
      let j = i;
      while (j > first && data[order[j - 1] * 4 + 3] > key) {
        order[j] = order[j - 1];
        j--;
      }
      order[j] = id;
    }
    first = end;
  }
  return true;
}

// Additive rain has no depth writes. Sort once by the shader's step threshold.
export function sortRain(data) {
  const count = data.length / 4;
  const order = count <= 65536 ? new Uint16Array(count) : new Uint32Array(count);
  if (!(data instanceof Uint16Array && count < 65536 && bucketRain(data, order))) {
    for (let i = 0; i < count; i++) order[i] = i;
    order.sort((i, j) => data[i * 4 + 3] - data[j * 4 + 3]);
  }

  // Follow each permutation cycle in place. An identity entry marks a completed slot.
  for (let start = 0; start < count; start++) {
    if (order[start] === start) continue;
    const offset = start * 4;
    const x = data[offset], y = data[offset + 1], z = data[offset + 2], w = data[offset + 3];
    let dst = start;
    while (order[dst] !== start) {
      const src = order[dst];
      for (let j = 0; j < 4; j++) data[dst * 4 + j] = data[src * 4 + j];
      order[dst] = dst;
      dst = src;
    }
    order[dst] = dst;
    data[dst * 4] = x;
    data[dst * 4 + 1] = y;
    data[dst * 4 + 2] = z;
    data[dst * 4 + 3] = w;
  }
}

export class Env {
  constructor(scene, rainN = 22000) {
    this.mixColor = new THREE.Color(); this.targetColor = new THREE.Color();
    this.scene = scene; this.hour = 23 + 17 / 60; this.timeScale = 10; // 実1秒=10秒
    this.rain = .75; this.rainTarget = .75; this.weatherMode = 0; this.nextChange = 60;
    // 空は視線方向だけで着色し、深度は常に遠端。反射カメラでも同じ箱を使う。
    this.sky = new THREE.Mesh(new THREE.BoxGeometry(4000, 4000, 4000), skyMaterial()); this.sky.frustumCulled = false; this.sky.renderOrder = -1; scene.add(this.sky);
    // 雨
    const N = rainN; const q = new THREE.InstancedBufferGeometry(); q.setIndex([0, 1, 2, 0, 2, 3]);
    q.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    // Normalized uint16 limits the initial error to 0.275 mm across the 36 m volume.
    const a = new Uint16Array(N * 4);
    for (let i = 0; i < a.length; i += 4) {
      a[i] = Math.round(Math.random() * 65535);
      a[i+1] = Math.round(Math.random() * 65535);
      a[i+2] = Math.round(Math.random() * 65535);
      // Avoid creating visible drops at zero rain by rounding down to zero.
      a[i+3] = Math.max(1, Math.round(Math.random() * 65535));
    }
    sortRain(a);
    q.setAttribute('aR', new THREE.InstancedBufferAttribute(a, 4, true)); q.instanceCount = N;
    this.rainMat = rainMaterial(); this.rainMesh = new THREE.Mesh(q, this.rainMat); this.rainMesh.frustumCulled = false; this.rainMesh.layers.set(2); scene.add(this.rainMesh);
    this.hemi = new THREE.HemisphereLight(0x5060a0, 0x201810, .3); scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 0); this.sun.position.set(100, 200, 50); scene.add(this.sun);
    scene.fog = new THREE.FogExp2(0x101018, .006);
  }
  setWeather(m) { this.weatherMode = m; this.rainTarget = [null, 0, .35, 1][m] ?? this.rainTarget; }
  get weatherName() { const r = this.rain; return r < .08 ? '曇り' : r < .45 ? '小雨' : r < .8 ? '雨' : '本降り'; }
  get clock() { const h = Math.floor(this.hour) % 24, m = Math.floor((this.hour % 1) * 60); return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'); }
  update(dt, cam, vel) {
    this.hour = (this.hour + dt * this.timeScale / 3600) % 24;
    if (this.weatherMode === 0) { this.nextChange -= dt; if (this.nextChange < 0) { this.nextChange = 50 + Math.random() * 70; this.rainTarget = [0, .3, .6, .85, 1][Math.floor(Math.random() * 5)]; } }
    this.rain += (this.rainTarget - this.rain) * Math.min(1, dt * .08);
    const h = this.hour; const sunE = Math.sin((h - 6) / 12 * Math.PI);
    const day = THREE.MathUtils.smoothstep(sunE, -.12, .25); const dusk = Math.max(0, 1 - Math.abs(sunE) * 4) * (h > 12 ? 1 : .7);
    const rain = this.rain;
    // Match the float uniform, including drops exactly at the threshold.
    const limit = Math.fround(rain);
    const geometry = this.rainMesh.geometry;
    const drops = geometry.attributes.aR;
    let lo = 0, hi = drops.count;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (Math.fround(drops.getW(mid)) <= limit) lo = mid + 1;
      else hi = mid;
    }
    geometry.instanceCount = Math.floor(lo * (this.rainScale ?? 1)); /* 設定の「雨粒の量」：描く粒の数だけ減らす */
    U.uDay.value = day; U.uRain.value = rain;
    U.uWet.value += (Math.min(1, rain * 1.6 + .25) - U.uWet.value) * Math.min(1, dt * .05);
    U.uNeon.value = lerp(1, .25, day);
    // 深夜は窓明かりが減る
    const late = h < 5 ? 1 - THREE.MathUtils.smoothstep(h, 0, 4) * .5 : 1;
    U.uWinLit.value = lerp(.45 * late, .08, day);
    const mix = this.mixColor, target = this.targetColor;
    const fc = U.uFogColor.value.setRGB(.018, .018, .03).lerp(target.setRGB(.04, .03, .05), rain * .6);
    mix.setRGB(.55, .58, .62).lerp(target.setRGB(.42, .44, .47), rain);
    fc.lerp(mix, day).lerp(target.setRGB(.7, .42, .35), dusk * (1 - rain * .7) * .7);
    this.scene.fog.color.copy(fc);
    const dens = lerp(.0028, .0055, rain) * lerp(1, .6, day);
    U.uFogDensity.value = dens; this.scene.fog.density = dens;
    mix.setRGB(.35, .5, .75).lerp(target.setRGB(.5, .52, .55), rain);
    U.uSkyCol.value.setRGB(.03, .03, .06).lerp(mix, day);
    U.uAmb.value.setRGB(.045, .045, .065).lerp(target.setRGB(.4, .42, .45), day);
    const sd = U.uSunDir.value.set(Math.cos((h - 6) / 12 * Math.PI) * .8, Math.max(.05, sunE), .35).normalize();
    U.uSunCol.value.setRGB(1, .9, .75).multiplyScalar(day * (1 - rain * .75) * 1.6).lerp(target.setRGB(1, .5, .3), dusk * .5);
    this.sun.position.copy(sd).multiplyScalar(300); this.sun.intensity = day * (1 - rain * .7) * 2.2; this.sun.color.copy(U.uSunCol.value).multiplyScalar(1 / Math.max(.01, day * 1.6));
    this.hemi.intensity = lerp(.35, 1.4, day); this.hemi.color.setRGB(lerp(.3, .7, day), lerp(.32, .75, day), lerp(.55, .85, day));
    this.rainMat.uniforms.uCam.value.copy(cam); this.rainMat.uniforms.uVel.value.copy(vel);
  }
}
