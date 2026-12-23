// 設定（処理の重さ・音量）。localStorage に保存して次回も引き継ぐ。
// 描画の項目は main.js から渡される apply() で反映する（ここでは値と画面だけを扱う）。
const KEY = 'shibuyaKuro.settings.v1';

/* 品質のまとめ設定。選ぶと下の各項目がこの値になる（各項目を変えると「カスタム」） */
export const PRESETS = {
  high: { res: 'auto', refl: 'high', bloom: true, post: true, rain: 1, far: 'far' },
  mid: { res: 'auto', refl: 'low', bloom: true, post: false, rain: .6, far: 'mid' }, /* 解像度は高と同じく自動（遅い環境で高より重くならないように） */
  low: { res: '50', refl: 'off', bloom: false, post: false, rain: .3, far: 'near' },
};
const DEFAULT = { preset: 'high', ...PRESETS.high, vol: { master: .8, sfx: 1, amb: 1 }, fps: true };

/* 画面の項目：[キー, 見出し, 選択肢[値, 表示]] */
const ITEMS = [
  ['res', '解像度', [['auto', '自動'], ['100', '100%'], ['75', '75%'], ['50', '50%']], '下げるほど軽い。自動は重いときだけ下げる'],
  ['refl', '路面の映り込み', [['high', '高'], ['low', '低'], ['off', '切']], 'いちばん重い項目。切ると濡れた路面に街が映らない'],
  ['far', '描画距離', [['far', '遠'], ['mid', '中'], ['near', '近']], '近いほど軽い。遠くの建物は霧に溶ける'],
  ['bloom', '光のにじみ', [[true, '入'], [false, '切']], 'ネオンや街灯のにじみ'],
  ['post', '画面効果', [[true, '入'], [false, '切']], '色ずれ・周辺減光・ノイズ'],
  ['rain', '雨粒の量', [[1, '多'], [.6, '中'], [.3, '少']], '雨の強さは変わらず、描く粒の数だけ減らす'],
  ['fps', 'FPSの表示', [[true, '入'], [false, '切']], ''],
];
const VOLS = [['master', '全体'], ['sfx', '効果音（銃声・打撃・警報・サイレンなど）'], ['amb', '環境音（雨・街・車のエンジン）']];

export class Settings {
  constructor() {
    let s = {}; try { s = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { s = {}; }
    this.v = { ...DEFAULT, ...s, vol: { ...DEFAULT.vol, ...(s.vol || {}) } };
    this.onApply = null;
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.v)); } catch (e) { /* 保存できない環境では、この回だけ有効 */ } }
  set(k, val) {
    this.v[k] = val;
    if (k === 'preset') { if (PRESETS[val]) Object.assign(this.v, PRESETS[val]); } /* カスタムは今の値のまま、個別に変える */
    else if (k in PRESETS.high) this.v.preset = Object.keys(PRESETS).find(p => Object.entries(PRESETS[p]).every(([a, b]) => this.v[a] === b)) || 'custom';
    this.save(); this.onApply?.(this.v); this.render();
  }
  setVol(k, val) { this.v.vol[k] = val; this.save(); this.onApply?.(this.v); }
  /* 設定画面（#settings）を作る。open() で開く */
  mount(root) {
    this.root = root;
    if (document.body.classList.contains('touch')) document.querySelector('#tbar').prepend(document.querySelector('#bSettings'));
    root.addEventListener('click', (e) => { if (e.target === root) this.close(); });
    root.addEventListener('keydown', (e) => { if (e.key === 'Escape' || ((e.key === 'o' || e.key === 'O') && e.target.tagName !== 'INPUT')) this.close(); e.stopPropagation(); }); /* 設定画面の操作でゲームのキーが動かないように（Esc・O で閉じる） */
    this.render();
  }
  render() {
    const r = this.root; if (!r) return; const scroll = r.querySelector('.sp')?.scrollTop || 0; const v = this.v; /* 作り直してもスクロール位置を保つ（スマホの縦画面で下の項目を押すと先頭に戻っていた。Codex の codex/visual-support から取り込み） */ const fk = document.activeElement?.closest?.('#settings') ? [document.activeElement.dataset.k, document.activeElement.dataset.v, document.activeElement.dataset.vol, document.activeElement.className] : null;
    const btn = (k, val, label) => `<button type="button" data-k="${k}" data-v="${String(val)}" class="${v[k] === val ? 'on' : ''}">${label}</button>`;
    r.innerHTML = `<div class="sp" role="dialog" aria-label="設定"><div class="sh"><b>画質と音量</b><span id="settingFPS"></span><button type="button" class="sx" aria-label="閉じる">✕</button></div>
      <div class="sg"><div class="st">描画品質</div>
        <div class="row"><span class="slb">画質<small>低いほど軽い。下の項目を変えるとカスタムになる</small></span><span class="sseg">${btn('preset', 'low', '低')}${btn('preset', 'mid', '中')}${btn('preset', 'high', '高')}${btn('preset', 'custom', 'カスタム')}</span></div>
        ${ITEMS.map(([k, n, opts, note]) => `<div class="row"><span class="slb">${n}${note ? `<small>${note}</small>` : ''}</span><span class="sseg">${opts.map(([val, l]) => btn(k, val, l)).join('')}</span></div>`).join('')}
        <p class="note">重いときは「低」を選び、上の fps の数字が上がるか確かめてください（変えてから数秒で測り直します）。設定はこのブラウザに保存され、次回も使われます。</p></div>
      <div class="sg"><div class="st">音量</div>
        ${VOLS.map(([k, n]) => `<div class="row"><span class="slb">${n}</span><span class="vol"><input type="range" min="0" max="100" step="5" data-vol="${k}" value="${Math.round(v.vol[k] * 100)}" aria-label="${n}"><output>${Math.round(v.vol[k] * 100)}</output></span></div>`).join('')}
        <p class="note">この作品に BGM はありません（雨と街の音が環境音です）。</p></div>
      <div class="sf"><button type="button" class="sreset">初期設定に戻す</button><button type="button" class="sclose">閉じる</button></div></div>`;
    r.querySelectorAll('button[data-k]').forEach(b => b.addEventListener('click', () => { const k = b.dataset.k, s = b.dataset.v; const val = s === 'true' ? true : s === 'false' ? false : (k === 'rain' ? +s : s); this.set(k, val); }));
    r.querySelectorAll('input[data-vol]').forEach(el => el.addEventListener('input', () => { el.nextElementSibling.textContent = el.value; this.setVol(el.dataset.vol, el.value / 100); }));
    r.querySelector('.sx').addEventListener('click', () => this.close()); r.querySelector('.sclose').addEventListener('click', () => this.close());
    r.querySelector('.sreset').addEventListener('click', () => { this.v = { ...DEFAULT, vol: { ...DEFAULT.vol } }; this.save(); this.onApply?.(this.v); this.render(); });
    /* 作り直したあと、押したボタンに焦点を戻す（焦点が外れると、矢印キーやスペースでキャラが動いてしまう） */
    if (fk && !r.hidden) { const el = (fk[0] && r.querySelector(`[data-k="${fk[0]}"][data-v="${fk[1]}"]`)) || (fk[2] && r.querySelector(`[data-vol="${fk[2]}"]`)) || (fk[3] && r.querySelector('.' + fk[3].split(' ')[0])) || r.querySelector('.sclose'); el?.focus({ preventScroll: true }); }
    r.querySelector('.sp').scrollTop = scroll;
    r.querySelector('#settingFPS').textContent = v.fps ? document.querySelector('#fps')?.textContent || '' : ''; /* 設定画面の中でも FPS を見ながら選べる */
  }
  get isOpen() { return this.root && !this.root.hidden; }
  open() { if (!this.root) return; this.render(); this.root.hidden = false; this.root.querySelector('.sp').scrollTop = 0; this.root.querySelector('.sx')?.focus({ preventScroll: true }); }
  close() { if (this.root) this.root.hidden = true; }
  toggle() { if (this.isOpen) this.close(); else this.open(); }
}
