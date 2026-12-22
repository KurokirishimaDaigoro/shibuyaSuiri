// 入力の窓口：キーボード・マウス（・タッチ）を「アクション」にまとめる
// ゲーム側は frame() が返すアクションだけを読む。割り当ての変更やタッチ対応はここで行う。
//
// アクション一覧
//   押している間：f b l r（移動） run crouch(トグル) aim jump interactHeld
//   押した瞬間：attack weaponNext weapon(1-3) reload interactDown view map time weather help
export const KEYS = {
  f: ['w', 'arrowup'], b: ['s', 'arrowdown'], l: ['a', 'arrowleft'], r: ['d', 'arrowright'],
  run: ['shift'], jump: [' '], interact: ['e'], attack: ['f'], weaponNext: ['q'], reload: ['r'], crouch: ['c'],
  w1: ['1'], w2: ['2'], w3: ['3'], w4: ['4'], view: ['v'], map: ['m'], time: ['t'], weather: ['y'], help: ['h'],
};

// 単発入力がないフレームでは空のバッファを共有する。
const EMPTY_EDGE = Object.freeze({});

export class Input {
  constructor() {
    this.keys = {}; this.edge = EMPTY_EDGE; this.crouch = false; this.aim = false; this.touchHeld = {};
    this.map = {}; for (const a in KEYS) for (const k of KEYS[a]) this.map[k] = a;
    addEventListener('keydown', (e) => {
      if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      const k = e.code === 'Space' ? ' ' : e.key.toLowerCase(); if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'tab'].includes(k)) e.preventDefault();
      // Held keys already live in this.keys. A repeat must not restart input after blur.
      if (e.repeat) return;
      const a = this.map[k]; if (!a) return; if (!this.keys[k]) this.press(a); this.keys[k] = true;
    });
    addEventListener('keyup', (e) => { const k = e.code === 'Space' ? ' ' : e.key.toLowerCase(); this.keys[k] = false; });
  }
  reset() {
    for (const k in this.keys) this.keys[k] = false;
    this.edge = EMPTY_EDGE;
    this.touchHeld = {};
    this.aim = false;
  }
  held(a) { if (this.touchHeld[a]) return true; for (const k of KEYS[a] || []) if (this.keys[k]) return true; return false; }
  press(a) {
    if (this.edge === EMPTY_EDGE) this.edge = {};
    this.edge[a] = true;
    if (a === 'crouch') this.crouch = !this.crouch;
  }
  hold(a, v) { this.touchHeld[a] = v; }
  frame(stick) {
    const e = this.edge; this.edge = EMPTY_EDGE;
    const w = e.w1 ? 1 : e.w2 ? 2 : e.w3 ? 3 : e.w4 ? 4 : 0;
    const run = this.held('run'), jump = this.held('jump');
    if (run) this.crouch = false;
    return {
      f: this.held('f'), b: this.held('b'), l: this.held('l'), r: this.held('r'), run, jump, hb: jump,
      ax: stick ? stick.x : 0, ay: stick ? stick.y : 0,
      crouch: this.crouch, aim: this.aim || !!this.touchHeld.aim,
      attack: !!e.attack || this.held('attack') && this.autoFire, weaponNext: !!e.weaponNext, weapon: w, reload: !!e.reload,
      interactDown: !!e.interact, interactHeld: this.held('interact'),
      view: !!e.view, map: !!e.map, time: !!e.time, weather: !!e.weather, help: !!e.help,
    };
  }
}
