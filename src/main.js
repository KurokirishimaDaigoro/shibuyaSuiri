import { createHeadlightSelector, findExit, nearestBoardable } from './vehicleProximity.js';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SceneBloom } from './bloom.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { World } from './world.js';
import { U } from './shaders.js';
import { buildCity, FONT } from './city.js';
import { buildStreets } from './streets.js';
import { Env, Mirror, bakeLightMap, LightPicker } from './env.js';
import { Traffic, Driver } from './cars.js';
import { Crowd } from './peds.js';
import { Player } from './player.js';
import { HUD } from './hud.js';
import { Mission, FX } from './mission.js';
import { Sound } from './sound.js';
import { Combat } from './combat.js';
import { Stealth } from './stealth.js';
import { Police } from './police.js';
import { T } from './tuning.js';
import { Game } from './game.js';
import { Input } from './input.js';
import { CHARS, cssHex } from './chars.js';
import titleLogo from './lloyd.svg';
import { Settings } from './settings.js';

const $ = (s) => document.querySelector(s);
const setLoad = (p, t) => { $('#lbar').style.width = (p * 100).toFixed(0) + '%'; if (t) $('#lmsg').textContent = t; };
const tick = () => new Promise(r => setTimeout(r, 0));

async function load() {
  setLoad(.02, '地図データを読み込み中…');
  const res = await fetch('shibuya.json'); const total = +res.headers.get('Content-Length') || 1200000;
  const rd = res.body.getReader(); const chunks = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; setLoad(.02 + .28 * Math.min(1, got / total), `地図データを読み込み中… ${(got / 1e6).toFixed(1)} MB`); }
  const buf = new Uint8Array(got); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; }
  const data = JSON.parse(new TextDecoder().decode(buf));
  try { await Promise.race([Promise.all([document.fonts.load(`900 40px "Dela Gothic One"`, 'カラオケ'), document.fonts.load(`700 20px "M PLUS 1p"`, '渋谷')]), new Promise(r => setTimeout(r, 2500))]); } catch (e) { }
  return data;
}

const TOUCH = matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
async function main() {
  document.title = 'ロイドキラーロイド';
  for (const heading of document.querySelectorAll('#loading h1, #title h1')) {
    const logo = new Image();
    logo.src = titleLogo;
    logo.alt = document.title;
    logo.style.cssText = 'display:block;width:100%;max-width:560px;height:auto;aspect-ratio:1000/220';
    heading.replaceChildren(logo);
  }
  const data = await load();
  if (TOUCH) document.body.classList.add('touch');
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  let viewWidth = Math.max(1, innerWidth), viewHeight = Math.max(1, innerHeight);
  const PRMAX = TOUCH ? 1 : 1.5; let pr = Math.min(devicePixelRatio, PRMAX); renderer.setPixelRatio(pr); renderer.setSize(viewWidth, viewHeight);
  $('#app').appendChild(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x05050a);
  const camera = new THREE.PerspectiveCamera(62, viewWidth / viewHeight, .1, 2200); camera.layers.enable(1); camera.layers.enable(2);

  setLoad(.34, '街を生成中…'); await tick();
  const world = new World(data); U.uR.value = world.R;
  const lights = [];
  const MR = TOUCH ? .45 : .62; let reflK = 1; /* reflK：設定の「路面の映り込み」（高 1・低 .5） */
  const reflectionSize = size => Math.max(1, Math.floor(size * pr * MR * reflK));
  const mirror = new Mirror(reflectionSize(viewWidth), reflectionSize(viewHeight));
  setLoad(.45, '道路と信号を配置中…'); await tick();
  const streets = buildStreets(world, scene, lights, mirror);
  setLoad(.6, `建物 ${world.buildings.length.toLocaleString()} 棟を建設中…`); await tick();
  const city = buildCity(world, scene, lights);
  setLoad(.75, 'ネオンを灯しています…'); await tick();
  U.uLightMap.value = bakeLightMap(lights, world.R);
  const picker = new LightPicker(lights, { staticLights: true });
  const env = new Env(scene, TOUCH ? 11000 : 22000);
  setLoad(.85, '車と人を配置中…'); await tick();
  const traffic = new Traffic(world, scene, TOUCH ? 220 : 340);
  const crowd = new Crowd(world, scene, TOUCH ? 280 : 460, TOUCH ? 100 : 140);
  const player = new Player(scene);
  // 開始地点：ハチ公前からスクランブル交差点を望む
  player.x = 12; player.z = 40; player.h = Math.PI;
  for (let t = 0; t < 40 && world.buildingAt(player.x, player.z); t++) player.z += 2;
  const driver = new Driver(world); const hud = new HUD(world); const fx = new FX(scene); const mission = new Mission(scene, traffic, fx);
  const sound = new Sound();
  const combat = new Combat(scene, world, traffic, crowd, sound);
  const stealth = new Stealth(world, crowd, env);
  const police = new Police(scene, world, combat, stealth, sound, null);
  const game = new Game({ scene, world, crowd, traffic, combat, stealth, police, sound, hud, fx, player }); police.nav = game.nav; police.say = (t, k) => game.feed(t, k);
  let mode = 'title'; // title / crime / free

  // 標準マテリアル用の近傍ライト（看板・街灯の色を人物や車に落とす）
  const pool = []; for (let i = 0; i < 6; i++) { const l = new THREE.PointLight(0xffffff, 0, 14, 1.6); scene.add(l); pool.push(l); }
  // 自車のヘッドライト
  const heads = [0, 1].map(() => { const s = new THREE.SpotLight(0xfff1dd, 0, 70, .5, .55, 1.2); scene.add(s); scene.add(s.target); return s; });
  const tail = new THREE.PointLight(0xff1a0a, 0, 8, 1.5); scene.add(tail);
  const rim = new THREE.PointLight(0x8fb8ff, 3, 7, 1.5); scene.add(rim); // 主人公の輪郭光

  // 車内（一人称）
  const cockpit = new THREE.Group(); scene.add(cockpit); cockpit.visible = false;
  {
    const dark = new THREE.MeshBasicMaterial({ color: 0x050506 }), trim = new THREE.MeshBasicMaterial({ color: 0x101013 }), seat = new THREE.MeshBasicMaterial({ color: 0x0a090a });
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.62, .22, .55), dark); dash.position.set(0, .86, .74); cockpit.add(dash);
    const dtop = new THREE.Mesh(new THREE.BoxGeometry(1.6, .04, .3), trim); dtop.position.set(0, .985, .66); dtop.rotation.x = .12; cockpit.add(dtop);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(.18, .022, 8, 28), trim); wheel.position.set(-.37, .86, .44); wheel.rotation.x = -.42; cockpit.add(wheel); cockpit.userData.wheel = wheel;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(.34, .035, .02), trim); wheel.add(spoke); const hub = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, .03, 12).rotateX(Math.PI / 2), trim); wheel.add(hub);
    const meter = new THREE.Mesh(new THREE.PlaneGeometry(.3, .08), new THREE.MeshBasicMaterial({ color: new THREE.Color(.15, .9, 1.2) })); meter.position.set(-.37, .99, .6); meter.rotation.x = -1.2; cockpit.add(meter);
    const nav = new THREE.Mesh(new THREE.PlaneGeometry(.2, .12), new THREE.MeshBasicMaterial({ color: new THREE.Color(.6, .25, .9) })); nav.position.set(0, .93, .5); nav.rotation.x = -.35; cockpit.add(nav);
    for (const sx of [1, -1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(.05, .62, .07), dark); p.position.set(sx * .74, 1.22, .62); p.rotation.x = -.7; cockpit.add(p); }
    const roofL = new THREE.Mesh(new THREE.BoxGeometry(1.5, .04, .9), seat); roofL.position.set(0, 1.4, .1); cockpit.add(roofL);
    const mirrorM = new THREE.Mesh(new THREE.BoxGeometry(.22, .06, .03), trim); mirrorM.position.set(0, 1.33, .5); cockpit.add(mirrorM);
    const wipers = []; for (const x of [-.6, .05]) { const w = new THREE.Group(); w.position.set(x, 1.0, .98); const b = new THREE.Mesh(new THREE.BoxGeometry(.6, .012, .012), dark); b.position.x = .3; w.add(b); cockpit.add(w); wipers.push(w); }
    cockpit.userData.wipers = wipers;
    cockpit.traverse(o => { if (o.isMesh) { o.layers.set(3); } });
  }
  camera.layers.enable(3);

  // ポストエフェクト
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new SceneBloom(new THREE.Vector2(viewWidth, viewHeight), TOUCH); composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uFlash: { value: 0 }, uRain: { value: 0 }, uFx: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uT, uFlash, uRain, uFx; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      void main(){ vec2 d=vUv-.5; float r=dot(d,d); vec3 c;
        if (uFx > .5) { c.r=texture2D(tDiffuse,vUv+d*r*.012).r; c.g=texture2D(tDiffuse,vUv).g; c.b=texture2D(tDiffuse,vUv-d*r*.012).b;
          c*=1.-r*.9; c+=(h(vUv*vec2(1920.,1080.)+fract(uT)*100.)-.5)*.035; } else c=texture2D(tDiffuse,vUv).rgb;
        c=mix(c,vec3(1.,.95,.7),uFlash);
        gl_FragColor=vec4(c,1.); }`,
  });
  composer.addPass(grade);
  // Scene と Bloom は readBuffer を使用。Output と grade で2回交換するため、
  // 初期 writeBuffer は常に全画面の色変換専用で、深度を参照しない。
  composer.writeBuffer.depthBuffer = false;

  /* 設定（画質・音量）：保存された値をここで反映し、設定画面で変えるたびに反映し直す */
  const settings = new Settings(); let resMode = 'auto';
  const prBase = () => Math.min(devicePixelRatio, PRMAX);
  const setPR = (p) => { pr = p; renderer.setPixelRatio(pr); composer.setPixelRatio(pr); mirror.setSize(reflectionSize(viewWidth), reflectionSize(viewHeight)); };
  const FAR = { far: 2200, mid: 900, near: 500 };
  /* 設定を変えたら FPS を測り直す（変更前のフレームが混ざると、効いたかどうか分からない）。Codex の codex/quality-check から取り込み */
  let fpsRestart = false; const fmtFPS = (f) => (f < 10 ? f.toFixed(1) : Math.round(f)) + ' fps';
  const showFPS = (t) => { $('#fps').textContent = t; const e = $('#settingFPS'); if (e && settings.v.fps) e.textContent = t; };
  settings.onApply = (v) => {
    fpsRestart = true; showFPS('計測中…');
    resMode = v.res; setPR(v.res === 'auto' ? Math.min(pr, prBase()) : prBase() * (+v.res / 100));
    reflK = v.refl === 'low' ? .5 : 1; mirror.enabled = v.refl !== 'off'; mirror.setSize(reflectionSize(viewWidth), reflectionSize(viewHeight));
    camera.far = FAR[v.far] || 2200; camera.updateProjectionMatrix();
    bloom.enabled = !!v.bloom; grade.uniforms.uFx.value = v.post ? 1 : 0; env.rainScale = v.rain; /* 画面効果は pass を止めずにシェーダーの中で切る（pass の数が変わると深度のないバッファに描いてしまうため） */
    $('#fps').style.display = v.fps ? '' : 'none';
    sound.setVolume(v.vol);
  };

  // 入力
  let drag = null; let aimK = 0; let yaw = Math.PI * 0 + 0.0, pitch = .28, dist = 4.6, lastDrag = -9, fp = false, showMap = false, help = true;
  yaw = player.h + Math.PI;
  const input = new Input(); const keys = input.keys;
  addEventListener('keydown', () => sound.start());
  settings.mount($('#settings')); settings.onApply(settings.v);
  /* 設定画面：タイトルの「設定」、画面左上の ⚙、O キーで開く。Esc で閉じる */
  for (const id of ['#tSettings', '#bSettings']) $(id)?.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); sound.start(); settings.toggle(); });
  addEventListener('keydown', (e) => { if (e.repeat || e.target?.closest?.('input,textarea')) return; if (e.key === 'o' || e.key === 'O') settings.toggle(); else if (e.key === 'Escape' && settings.isOpen) settings.close(); else if (e.key === 'Escape' && game.shop?.isOpen) game.shop.close(); });
  const cv = renderer.domElement;
  cv.addEventListener('pointerdown', (e) => {
    sound.start();
    if (e.pointerType === 'mouse' && (e.button === 2 || input.aim)) return;
    if (drag) return; drag = { x: e.clientX, y: e.clientY, id: e.pointerId, sx: e.clientX, sy: e.clientY, t: performance.now(), mouse: e.pointerType === 'mouse' && e.button === 0 }; try { cv.setPointerCapture(e.pointerId); } catch (_) { }
  });
  // Pointer events only emit down/up for the first/last mouse button.
  let aimLocked = false;
  const stopAim = () => {
    aimLocked = false;
    input.aim = false;
    input.hold('attack', false);
    if (document.pointerLockElement === cv) document.exitPointerLock();
  };
  // A quick release can precede completion of the lock request.
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === cv) {
      if (input.aim) aimLocked = true;
      else document.exitPointerLock();
    } else if (aimLocked) {
      // Escape may release the lock without a mouseup or window blur.
      stopAim();
    }
  });
  cv.addEventListener('mousedown', e => {
    if (e.button === 2) {
      if (drag?.mouse) drag = null;
      input.aim = true;
      try { cv.requestPointerLock()?.catch(() => {}); } catch (_) {}
    } else if (e.button === 0 && input.aim) {
      input.press('attack');
      input.hold('attack', true);
    }
  });
  addEventListener('mouseup', e => {
    if (e.button === 2 && input.aim) stopAim();
    if (e.button === 0) input.hold('attack', false);
  });
  const look = (dx, dy, k) => { yaw -= dx * .0055 * k; pitch = Math.max(input.aim ? -.55 : -.15, Math.min(1.25, pitch + dy * .004 * k)); lastDrag = clock.elapsedTime; };
  cv.addEventListener('pointermove', (e) => {
    if (document.pointerLockElement === cv) { look(e.movementX * .55, e.movementY * .55, 1); return; }
    if (!drag || e.pointerId !== drag.id) return; look(e.clientX - drag.x, e.clientY - drag.y, e.pointerType === 'touch' ? 1.5 : 1); drag.x = e.clientX; drag.y = e.clientY;
  });
  const endDrag = (e) => {
    if (e.pointerType === 'mouse' && e.type === 'pointercancel') stopAim();
    if (drag && e.pointerId === drag.id) { if (e.type === 'pointerup' && drag.mouse && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6 && performance.now() - drag.t < 350) input.press('attack'); drag = null; }
  };
  cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);
  cv.addEventListener('lostpointercapture', e => { if (drag?.id === e.pointerId) drag = null; });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('wheel', (e) => { dist = Math.max(2.5, Math.min(14, dist * (1 + Math.sign(e.deltaY) * .1))); }, { passive: true });
  let toastT; const toast = (s) => { const t = $('#toast'); t.textContent = s; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 1800); };

  // ---- タッチ操作 ----
  const stick = { x: 0, y: 0, id: null, cx: 0, cy: 0 };
  const releases = [];
  function releaseControls() {
    drag = null;
    for (const release of releases) release();
  }
  function resetInput() {
    stopAim();
    input.reset();
    releaseControls();
  }
  addEventListener('blur', resetInput);
  document.addEventListener('visibilitychange', () => { if (document.hidden) resetInput(); });
  if (TOUCH) {
    const zone = $('#szone'), base = $('#stick'), knob = $('#knob'); const RAD = 56;
    const home = () => { base.style.left = (Math.max(innerWidth <= 355 ? 74 : 90, innerWidth * .13)) + 'px'; base.style.top = (innerHeight - Math.max(100, innerHeight * .24)) + 'px'; };
    home();
    const move = (e) => { let dx = e.clientX - stick.cx, dy = e.clientY - stick.cy; const l = Math.hypot(dx, dy); if (l > RAD) { dx *= RAD / l; dy *= RAD / l; } knob.style.transform = `translate(${dx}px,${dy}px)`; stick.x = dx / RAD; stick.y = -dy / RAD; knob.classList.toggle('run', Math.hypot(stick.x, stick.y) > .92 && !driver.car); };
    zone.addEventListener('pointerdown', (e) => { if (stick.id !== null) return; e.preventDefault(); stick.id = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch (_) { } stick.cx = e.clientX; stick.cy = e.clientY; base.style.left = e.clientX + 'px'; base.style.top = e.clientY + 'px'; base.classList.add('on'); move(e); sound.start(); });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === stick.id) move(e); });
    const up = (e) => { if (e.pointerId !== stick.id) return; stick.id = null; stick.x = stick.y = 0; knob.style.transform = ''; knob.classList.remove('run'); base.classList.remove('on'); home(); };
    zone.addEventListener('pointerup', up); zone.addEventListener('pointercancel', up);
    zone.addEventListener('lostpointercapture', up);
    releases.push(() => { if (stick.id !== null) up({ pointerId: stick.id }); });
    let landscape = innerWidth > innerHeight;
    addEventListener('resize', () => {
      const next = innerWidth > innerHeight;
      // 回転時に pointercancel が届かなくても、旧座標での移動を残さない。
      if (landscape !== next) releaseControls();
      if (stick.id === null) home();
      landscape = next;
    });
    const btn = (id, down, upF) => {
      const button = $(id);
      let owner = null;
      button.addEventListener('pointerdown', e => {
        e.preventDefault();
        if (owner !== null) return;
        owner = e.pointerId;
        try { button.setPointerCapture(owner); } catch (_) { }
        button.classList.add('down');
        sound.start();
        down();
      });
      const release = e => {
        if (owner === null || (e && e.pointerId !== owner)) return;
        owner = null;
        button.classList.remove('down');
        upF?.();
      };
      for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(event, release);
      releases.push(release);
    };
    btn('#bAct', () => { input.press('interact'); input.hold('interact', true); }, () => input.hold('interact', false));
    $('#gobj').addEventListener('click', () => $('#gobj').classList.toggle('expanded'));
    btn('#bAttack', () => input.press('attack'));
    btn('#bAim', () => input.hold('aim', true), () => input.hold('aim', false));
    btn('#bCrouch', () => input.press('crouch'));
    btn('#bNext', () => input.press('weaponNext'));
    // 指を離さず同じ組の隣のボタンへ。別の指が押しているキーは維持する。
    const driveKeys = new Map([[$('#driveLeft'),'l'], [$('#driveRight'),'r'], [$('#gas'),'f'], [$('#brake'),'b']]);
    const fingers = new Map();
    const updateDrive = (id, next) => {
      const prev = fingers.get(id);
      if (prev === next) return;
      // null は領域外で待機中の指。離した場合だけ追跡を終了する。
      if (next !== undefined) fingers.set(id, next);
      else fingers.delete(id);
      const pressed = new Set(fingers.values());
      for (const [button, key] of driveKeys) {
        const held = pressed.has(button);
        button.classList.toggle('down', held);
        input.hold(key, held);
      }
    };
    for (const button of driveKeys.keys()) {
      button.addEventListener('pointerdown', e => {
        e.preventDefault();
        try { button.setPointerCapture(e.pointerId); } catch (_) { }
        updateDrive(e.pointerId, button);
        sound.start();
      });
      button.addEventListener('pointermove', e => {
        if (!fingers.has(e.pointerId)) return;
        const next = document.elementFromPoint(e.clientX, e.clientY);
        const pair = button.parentElement;
        if (driveKeys.has(next) && next.parentElement === pair) {
          updateDrive(e.pointerId, next);
          return;
        }
        // ボタン間の隙間では維持し、組の外へ滑ったらその指だけ解除。
        const rect = pair.getBoundingClientRect();
        if (e.clientX < rect.left || e.clientX >= rect.right ||
            e.clientY < rect.top || e.clientY >= rect.bottom) updateDrive(e.pointerId, null);
      });
      for (const event of ['pointerup','pointercancel','lostpointercapture']) {
        button.addEventListener(event, e => updateDrive(e.pointerId, undefined));
      }
    }
    releases.push(() => {
      fingers.clear();
      for (const [button, key] of driveKeys) {
        button.classList.remove('down');
        input.hold(key, false);
      }
    });
    btn('#bJump', () => input.hold('jump', true), () => input.hold('jump', false));
    btn('#bView', () => { if (driver.car) fp = !fp; else dist = dist > 6 ? 3.2 : dist > 4 ? 8 : 4.6; });
    const tap = (id, f) => $(id).addEventListener('click', (e) => { e.preventDefault(); sound.start(); f(); });
    tap('#bMap', () => { showMap = !showMap; $('#mapov').hidden = !showMap; if (showMap) hud.drawBigMap({ x: driver.car ? driver.car.x : player.x, z: driver.car ? driver.car.z : player.z, heading: driver.car ? driver.car.h : player.h, target: mission.car && mission.state === 'active' ? { x: mission.car.rx, z: mission.car.rz } : null }); });
    $('#mapov').addEventListener('click', () => { showMap = false; $('#mapov').hidden = true; });
    tap('#bTime', () => { env.timeScale = env.timeScale > 10 ? 10 : 600; toast(env.timeScale > 10 ? '時間を早送り（×60）' : '時間の流れを通常に'); });
    tap('#bWx', () => { env.setWeather((env.weatherMode + 1) % 4); toast('天気：' + ['自動', '雨上がり', '小雨', '本降り'][env.weatherMode]); });
    tap('#bFs', () => { const d = document.documentElement; try { if (document.fullscreenElement) document.exitFullscreen(); else { const r = (d.requestFullscreen || d.webkitRequestFullscreen)?.call(d); if (r && r.catch) r.catch(() => toast('この画面では全画面にできません')); else if (!r && !d.webkitRequestFullscreen) toast('この画面では全画面にできません'); } } catch (e) { toast('この画面では全画面にできません'); } });
    tap('#bHelp', () => { $('#tguide').hidden = false; });
    $('#tgo').addEventListener('click', () => { $('#tguide').hidden = true; sound.start(); });
    $('#tguide').hidden = false;
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  function toggleCar(forceExit = false) {
    if (driver.car) {
      const exit = findExit(driver.car, traffic.cars, world);
      if (!exit && !forceExit) { toast('降りる場所がありません。少し移動してください'); return; }
      const c = driver.exit();
      player.x = exit?.x ?? c.x; player.z = exit?.z ?? c.z;
      player.speed = player.y = player.vy = 0;
      player.h = c.h; player.root.visible = true; player.inCar = false; player.car = null; fp = false; dist = 4.6; sound.engine(0, 0); return;
    }
    const c = nearCar(); if (!c) return;
    if (mission.car === c && mission.state === 'active') return;
    if (mode === 'crime') { if (game.player.dead || game.meeting) return; game.carjack(c); }
    driver.enter(c); player.root.visible = false; player.inCar = true; player.car = c; dist = 7.5; yaw = c.h + Math.PI; toast(c.type === 'bus' ? 'バスに乗った' : c.type === 'taxi' ? 'タクシーに乗った' : c.type === 'truck' ? 'トラックに乗った' : '車に乗った');
  }
  // 車ではねる（人・名前付きキャラ・ロボ）
  function runOver(car) {
    const hx = Math.sin(car.h), hz = Math.cos(car.h), v = Math.abs(driver.v);
    const inside = (x, z) => { const dx = x - car.x, dz = z - car.z; return Math.abs(dx * hx + dz * hz) < car.len / 2 + .4 && Math.abs(dx * hz - dz * hx) < car.wid / 2 + .3; };
    for (const p of crowd.around(car.x, car.z, car.len)) if (inside(p.rx, p.rz)) { combat.killMob(p, player, 'car'); combat.bleed(p.rx, .8, p.rz, hx, hz, 10); shake = .4; sound.crash(8); }
    for (const a of combat.actors) if (a !== player && !a.dead && a.kind !== 'drone' && inside(a.x, a.z)) { combat.damage(a, v * T.car.dmgPerMps, player, { weapon: 'car', car }); a.x += hx * 1.5; a.z += hz * 1.5; shake = .5; sound.crash(10); }
  }
  const nearCar = () => nearestBoardable(traffic.cars, player.x, player.z);

  // 読み込み中の回転も初回描画前に拾い、同一フレームの通知はまとめる。
  let resizePending = true;
  addEventListener('resize', () => { resizePending = true; });
  function syncViewport() {
    resizePending = false;
    const width = Math.max(1, innerWidth), height = Math.max(1, innerHeight);
    if (width === viewWidth && height === viewHeight) return;
    viewWidth = width;
    viewHeight = height;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    composer.setSize(width, height);
    mirror.setSize(reflectionSize(width), reflectionSize(height));
  }

  const clock = new THREE.Clock(); let shake = 0; let fpsAcc = 0, fpsN = 0, sigT = 0; const aimDir = new THREE.Vector3(), camT = new THREE.Vector3(), vel = new THREE.Vector3(), prevCam = new THREE.Vector3();
  document.addEventListener('visibilitychange', () => {
    clock.getDelta();
    fpsAcc = fpsN = 0;
  });
  // 描画せずにゲームの論理だけを進める（AIや勝敗の確認・自動テスト用）
  const simulate = (sec, step = .05) => { for (let k = 0; k < sec / step; k++) { if (game.meeting) { game.update(0, { dyn: [] }, step); continue; } traffic.update(step, sigT, { x: player.x, z: player.z }, [], true); crowd.update(step, sigT, { x: player.x, z: player.z }, env.rain, []); sigT += step; game.update(step, { dyn: [] }, step); police.update(step, [], { x: player.x, z: player.z }); combat.update(step, []); if (game.ended) break; } };
  window.__G = { simulate, hud, sound, settings, game, combat, police, stealth, input, setMode: (m) => mode = m, mode: () => mode, stick, TOUCH, player, driver, traffic, crowd, env, mission, world, camera, keys, toggleCar, setYaw: (y, p, d) => { yaw = y; if (p != null) pitch = p; if (d != null) dist = d; }, setFP: (v) => fp = v, map: (v) => { showMap = v; $('#mapov').hidden = !v; }, stats: () => renderer.info.render };

  // ---- タイトル画面 ----
  const sel = { side: 'random', char: 0, len: 'short' };
  $('#tChars').innerHTML = CHARS.map((c, i) => `<button data-i="${i}"><i style="background:${cssHex(c.jacket)};box-shadow:0 0 0 2px ${cssHex(c.accent)}"></i>${c.s}<small>${c.sn}</small></button>`).join('');
  const pickChar = (i) => { sel.char = i; document.querySelectorAll('#tChars button').forEach(b => b.classList.toggle('on', +b.dataset.i === i)); const c = CHARS[i]; $('#cdesc').innerHTML = `<b>${c.name}</b>（${c.cw}の服）　${c.sn}：${c.d}`; };
  pickChar(Math.floor(Math.random() * 12));
  $('#tChars').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) pickChar(+b.dataset.i); });
  $('#tLen').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; sel.len = b.dataset.v; document.querySelectorAll('#tLen button').forEach(x => x.classList.toggle('on', x === b)); });
  $('#tSide').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; sel.side = b.dataset.v; document.querySelectorAll('#tSide button').forEach(x => x.classList.toggle('on', x === b)); });
  const leaveCar = () => { if (driver.car) toggleCar(true); };
  function showTitle() { game.clearGhost(); resetInput(); input.crouch = false; mode = 'title'; document.body.classList.add('title'); leaveCar(); document.body.classList.remove('crime'); $('#title').hidden = false; $('#ghud').hidden = true; player.root.visible = false; $('#mission').hidden = true; $('#help').style.display = 'none'; }
  game.onTitle = showTitle;
  $('#tStart').addEventListener('click', () => { sound.start(); document.body.classList.remove('title'); setTimeout(() => { if (help) { help = false; $('#help').classList.add('min'); } }, 30000); leaveCar(); mode = 'crime'; document.body.classList.add('crime'); $('#title').hidden = true; $('#help').style.display = ''; player.root.visible = true; game.lastSel = { ...sel }; game.start(game.lastSel); yaw = player.h + Math.PI; pitch = .28; dist = 4.6; });
  $('#tFree').addEventListener('click', () => { sound.start(); document.body.classList.remove('title'); mode = 'free'; document.body.classList.remove('crime'); $('#title').hidden = true; $('#help').style.display = ''; player.root.visible = true; player.dead = false; player.hp = 100; player.weapon = 'fist'; const sp = game.nearWalk(12, 40); player.x = sp[0]; player.z = sp[1]; player.h = Math.PI; yaw = player.h + Math.PI; mission.timer = 3; });
  showTitle();
  $('#loading').classList.add('done'); setTimeout(() => $('#loading').remove(), 900);

  let lastPrompt = null;
  const selectLights = createHeadlightSelector();
  function frame() {
    requestAnimationFrame(frame);
    if (resizePending) syncViewport();
    const elapsed = clock.getDelta(); const rawDt = Math.min(.05, elapsed); const slow = fx.update(rawDt);
    // ヒットストップ・会議中・役職発表中は世界を止める
    const frozen = mode === 'crime' && (game.meeting || game.paused > 0);
    const dt = frozen ? 0 : rawDt * slow * (combat.hitstop > 0 ? .06 : 1);
    U.uTime.value += dt;
    const t = U.uTime.value;
    let inp = input.frame(driver.car ? null : stick); if (settings.isOpen || game.shop?.isOpen) inp = {}; /* 設定画面・ショップを開いている間は、キャラを動かさない */
    if (game.holding?.freeze) { inp.f = inp.b = inp.l = inp.r = false; inp.ax = inp.ay = 0; } /* 識別ゴーグルを使っている間は動けない */
    if (driver.car && input.touchHeld.b) inp.f = false;
    if (inp.view && driver.car) fp = !fp;
    if (inp.map) { showMap = !showMap; $('#mapov').hidden = !showMap; }
    if (inp.time) { env.timeScale = env.timeScale > 10 ? 10 : 600; toast(env.timeScale > 10 ? '時間を早送り（×60）' : '時間の流れを通常に'); }
    if (inp.weather) { env.setWeather((env.weatherMode + 1) % 4); toast('天気：' + ['自動', '雨上がり', '小雨', '本降り'][env.weatherMode]); }
    if (inp.help) { help = !help; $('#help').classList.toggle('min', !help); }
    if (mode === 'title') { for (const k in inp) if (typeof inp[k] === 'boolean') inp[k] = false; inp.ax = inp.ay = 0; }
    let car = driver.car;
    /* 死後の幽霊観戦：車から降ろし、建物をすり抜けて動く（移動は game.ghostMove） */
    const ghost = mode === 'crime' ? game.player.ghost : null;
    if (ghost && car) { toggleCar(true); car = driver.car; }
    if (ghost) game.ghostMove(dt, frozen ? {} : inp, yaw);
    if (mode === 'crime' && (game.player.dead || ghost)) { inp.f = inp.b = inp.l = inp.r = false; inp.ax = inp.ay = 0; }
    if (car) { driver.update(dt, inp, traffic, (v) => { shake = Math.min(1, v / 15); sound.crash(v); }); player.x = car.x; player.z = car.z; player.h = car.h; }
    else if (!(ghost && !game.player.dead)) player.update(dt, frozen ? {} : inp, yaw, world, traffic.cars); /* 連行された幽霊は倒れる動きもなく、建物や車に押されないよう更新しない */
    // 犯罪モードの操作：攻撃・武器・E（車より状況に応じた行動を優先）
    let usedE = false;
    if (mode === 'crime' && !frozen) {
      camera.getWorldDirection(aimDir);
      game.playerActions(rawDt, inp, { o: camera.position, d: aimDir, skip: camera.position.distanceTo(camT) + .4, aiming: inp.aim });
      usedE = !!game.ctxAct && !car;
      if (car && Math.abs(driver.v) > T.car.minSpeed) runOver(car);
    }
    if (inp.interactDown && !usedE && !frozen && !(mode === 'crime' && (game.player.dead || ghost))) toggleCar();
    car = driver.car;
    const fxp = car ? car.x : player.x, fzp = car ? car.z : player.z, heading = car ? car.h : player.h;
    const night = U.uDay.value < .55;
    traffic.update(dt, sigT, { x: fxp, z: fzp }, car || ghost ? [] : [{ x: player.x, z: player.z, r: 1.2, len: 1 }], night);
    crowd.update(dt, sigT, { x: fxp, z: fzp }, env.rain, car ? [{ x: car.x + Math.sin(car.h) * 3, z: car.z + Math.cos(car.h) * 3, r: 5.5, v: car.v }] : []);
    sigT += dt; if ((sigT * 4 | 0) !== ((sigT - dt) * 4 | 0)) streets.updateSignals(sigT);
    const target = mode === 'free' ? mission.update(dt, fxp, fzp, !!car) : null;
    // カメラ
    if (car && !fp) {
      if (clock.elapsedTime - lastDrag > 1.4) { let d = car.h + Math.PI - yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); yaw += d * Math.min(1, dt * 2.5); pitch += (.2 - pitch) * Math.min(1, dt * 1.5); }
      camT.set(car.x, 1.6, car.z);
    } else if (ghost?.free) camT.set(player.x, T.ghost.height, player.z);
    else if (!car) camT.set(player.x, 1.55 + player.y - player.crouch * .45, player.z);
    aimK += ((inp.aim && !car && mode === 'crime' ? 1 : 0) - aimK) * Math.min(1, rawDt * 10);
    let cd = car ? dist + Math.min(4, car.v * .08) : dist + (2.5 - dist) * aimK;
    if (mode === 'title') { yaw += rawDt * .04; pitch = .32; camT.set(0, 6, 0); cd = 38; }
    if (mode === 'crime' && game.player.dead && !ghost?.free) { yaw += rawDt * .15; pitch += (.7 - pitch) * rawDt; cd = 7; }
    else if (ghost?.free) cd = Math.max(cd, 6); /* 幽霊は少し引いた目線で見渡す */
    else if (ghost?.free) cd = Math.max(cd, 6); /* 幽霊は少し引いた目線で見渡す */
    { const f = 62 - 14 * aimK; if (Math.abs(camera.fov - f) > .05) { camera.fov = f; camera.updateProjectionMatrix(); } }
    // 構え：肩越し（カメラを右へずらす）
    const shx = Math.cos(yaw) * .8 * aimK, shz = -Math.sin(yaw) * .8 * aimK; camT.x += shx; camT.z += shz; camT.y += .15 * aimK;
    if (car && fp) {
      const hx = Math.sin(car.h), hz = Math.cos(car.h), rx = -hz, rz = hx; // 右ハンドル
      camera.position.set(car.x + hx * (-.05) + rx * .37, car.type === 'bus' ? 2.3 : car.type === 'truck' ? 2.2 : car.type === 'kei' ? 1.3 : 1.17, car.z + hz * (-.05) + rz * .37);
      const ly = car.h + (clock.elapsedTime - lastDrag < 1.4 ? (yaw - (car.h + Math.PI)) : 0);
      camera.lookAt(camera.position.x + Math.sin(car.h) * 10, camera.position.y - .6, camera.position.z + Math.cos(car.h) * 10);
      cockpit.visible = car.type !== 'bus' && car.type !== 'truck'; cockpit.position.set(car.x, car.type === 'kei' ? .1 : 0, car.z); cockpit.rotation.set(0, car.h, 0);
      cockpit.userData.wheel.rotation.z = -driver.steer * 4;
      cockpit.userData.wipers.forEach((w) => { w.rotation.set(-.62, 0, (Math.sin(t * 2.6) * .5 + .5) * 1.45 * (env.rain > .1 ? 1 : 0), 'YXZ'); });
    } else {
      cockpit.visible = false;
      // 建物にめり込まないよう距離を詰める
      const dx = Math.sin(yaw) * Math.cos(pitch), dy = Math.sin(pitch), dz = Math.cos(yaw) * Math.cos(pitch);
      let lim = cd; if (!ghost?.free || !world.buildingAt(camT.x, camT.z, camT.y)) for (let s = .5; s < cd; s += .4) { /* 幽霊でも、建物の外にいるときはカメラを建物の手前に寄せる */ const b = world.buildingAt(camT.x + dx * s, camT.z + dz * s, camT.y + dy * s); if (b) { lim = Math.max(1.2, s - .5); break; } }
      const cy = Math.max(.35, camT.y + dy * lim);
      camera.position.set(camT.x + dx * lim, cy, camT.z + dz * lim);
      camera.lookAt(camT.x, camT.y + (car ? .2 : .15), camT.z);
    }
    if (game.kick > 0) { pitch -= game.kick * .012; yaw += (Math.random() - .5) * game.kick * .01; game.kick = 0; }
    if (shake > 0) { camera.position.x += (Math.random() - .5) * shake * .4; camera.position.y += (Math.random() - .5) * shake * .3; shake = Math.max(0, shake - dt * 3); }
    vel.subVectors(camera.position, prevCam).divideScalar(Math.max(1e-3, dt)); prevCam.copy(camera.position);
    env.update(dt, camera.position, car ? vel : new THREE.Vector3());

    // ライト：近くの車の灯火
    const dyn = [];
    if (car && night) for (const sx of [1, -1]) { const hx = Math.sin(car.h), hz = Math.cos(car.h); dyn.push({ x: car.x + hx * car.len / 2 - hz * sx * .6, y: .75, z: car.z + hz * car.len / 2 + hx * sx * .6, r: 9, g: 8.2, b: 7, rad: 55, dx: hx, dy: -.06, dz: hz, cut: .86 }); }
    if (night) {
      const near = selectLights(traffic.cars, car, camera.position.x, camera.position.z);
      for (const c of near) { const hx = Math.sin(c.rh), hz = Math.cos(c.rh); dyn.push({ x: c.rx + hx * c.len / 2, y: .7, z: c.rz + hz * c.len / 2, r: 6, g: 5.5, b: 4.8, rad: 32, dx: hx, dy: -.08, dz: hz, cut: .8 }); dyn.push({ x: c.rx - hx * (c.len / 2 + .5), y: .7, z: c.rz - hz * (c.len / 2 + .5), r: 2.5 + c.brake * 4, g: .1, b: .05, rad: 6, cut: -2 }); }
    }
    if (mode === 'crime') { game.update(dt, { dyn }, rawDt); }
    police.update(dt, dyn, { x: fxp, z: fzp }); combat.update(rawDt, dyn);
    sound.lis = { x: camera.position.x, z: camera.position.z };
    const nearL = picker.update(camera.position.x * .5 + fxp * .5, camera.position.z * .5 + fzp * .5, dyn);
    for (let i = 0; i < pool.length; i++) { const l = pool[i]; const a = nearL[i]; if (!a) { l.intensity = 0; continue; } const L = a[1]; l.position.set(L.x, Math.max(1.5, L.y), L.z); l.color.setRGB(L.r, L.g, L.b); l.intensity = L.i * 14 * U.uNeon.value; l.distance = L.rad; }
    for (let i = 0; i < 2; i++) {
      const s = heads[i]; if (!car) { s.intensity = 0; continue; } const hx = Math.sin(car.h), hz = Math.cos(car.h), sx = i ? 1 : -1;
      s.position.set(car.x + hx * car.len / 2 - hz * sx * .6, .8, car.z + hz * car.len / 2 + hx * sx * .6); s.target.position.set(s.position.x + hx * 20, 0, s.position.z + hz * 20); s.intensity = night ? 160 : 0;
    }
    rim.position.set(player.x - Math.sin(yaw) * -1.2, 2.6, player.z - Math.cos(yaw) * -1.2); rim.intensity = car ? 0 : 12 * U.uNeon.value; /* 夜の暗い服でも主人公の形が読めるように */
    if (car) { tail.position.set(car.x - Math.sin(car.h) * (car.len / 2 + .4), .8, car.z - Math.cos(car.h) * (car.len / 2 + .4)); tail.intensity = night ? (car.brake ? 9 : 3) : 0; } else tail.intensity = 0;
    world.lampGlow.color.setScalar(.08 + Math.max(0, (U.uNeon.value - .25) / .75) * .92);
    city.beacon.color.setRGB(Math.sin(t * 2.5) > .3 ? 6 : .3, .15, .08);

    // キャンバスのサイズ変更は描画内容を消すので、必ず描画前に行う。
    if (fpsRestart) { fpsRestart = false; fpsAcc = fpsN = 0; }
    if (elapsed > 0) { fpsAcc += elapsed; fpsN++; }
    if (fpsAcc > 2.5) {
      const fps = fpsN / fpsAcc;
      fpsAcc = fpsN = 0;
      const ceiling = prBase();
      const want = resMode !== 'auto' ? pr : fps < 38 ? Math.max(Math.min(.6, ceiling), pr - .2)
        : fps > 57 ? Math.min(ceiling, pr + .1) : pr;
      if (Math.abs(want - pr) > .01) {
        pr = want;
        renderer.setPixelRatio(pr);
        composer.setPixelRatio(pr);
        mirror.setSize(reflectionSize(viewWidth), reflectionSize(viewHeight));
      }
      showFPS(fmtFPS(fps));
    }

    // 反射 → 本描画
    grade.uniforms.uT.value = t; grade.uniforms.uFlash.value = Math.max(0, (fx.slow - 1.15)) * 2.4;
    mirror.renderFrame(renderer, scene, camera, composer, rawDt);

    // HUD
    const kmh = car ? Math.abs(driver.v) * 3.6 : player.speed * 3.6;
    hud.update(rawDt, { marks: mode === 'crime' ? game.marks() : null, x: fxp, z: fzp, heading, camYaw: car && fp ? car.h + Math.PI : yaw, clock: env.clock, weather: env.weatherName, kmh, inCar: !!car, camera, target: target ? { x: target.rx, z: target.rz } : null });
    if (showMap && ((t * 4) | 0) !== (((t - dt) * 4) | 0)) hud.drawBigMap({ x: fxp, z: fzp, heading, marks: mode === 'crime' ? game.marks() : null, target: target ? { x: target.rx, z: target.rz } : null });
    if (mode === 'crime') game.hudUpdate(rawDt, camera);
    const action = mode === 'crime' && !car && game.ctxAct;
    const nc = !car && !action && nearCar();
    const ready = !!car || !!(nc && !(mission.car === nc && mission.state === 'active'));
    if (!TOUCH) {
      const pe = $('#prompt');
      const prompt = car ? '<b>E</b> 降りる　<b>V</b> ' + (fp ? '三人称' : '車内視点')
        : ready ? '<b>E</b> 乗る' + (nc.type === 'taxi' ? '（タクシー）' : nc.type === 'bus' ? '（バス）' : '') : '';
      if (prompt !== lastPrompt) {
        pe.innerHTML = prompt;
        lastPrompt = prompt;
        pe.classList.toggle('show', ready);
      }
    } else {
      const actions = $('#touch');
      if (actions.classList.contains('driving') !== !!car) {
        // 乗降で消えるボタンだけ解除。物理キーは keyup またはフォーカス喪失まで維持。
        releaseControls();
        actions.classList.toggle('driving', !!car);
      }
      const crouch = $('#bCrouch');
      if (crouch.getAttribute('aria-pressed') !== String(input.crouch))
        crouch.setAttribute('aria-pressed', String(input.crouch));
      const ba = $('#bAct');
      const lab = car ? '降りる' : action ? (action.hold ? '長押し' : '調べる') : '乗る'; if (ba.textContent !== lab) ba.textContent = lab; ba.classList.toggle('ready', !!action || ready && !car); ba.style.opacity = action || ready ? '' : '.4';
      const bj = $('#bJump'), lj = car ? 'サイド' : 'ジャンプ'; if (bj.textContent !== lj) bj.textContent = lj;
      const bv = $('#bView'), lv = car ? (fp ? '三人称' : '車内') : '距離'; if (bv.textContent !== lv) bv.textContent = lv;
    }
    sound.update(env.rain, car ? Math.abs(driver.v) : 0, !!car, inp.f && !!car);

  }
  frame();
}

main().catch(e => { console.error(e); $('#lmsg').textContent = '読み込みに失敗しました：' + e.message; });
