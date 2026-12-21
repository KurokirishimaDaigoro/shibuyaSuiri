export function formatFPS(fps) {
  return (fps < 1 ? fps.toFixed(2) : fps < 10 ? fps.toFixed(1) : Math.round(fps)) + ' fps';
}

export const presets = {
  low: {resolution:55, distance:250, bloom:false, reflection:false},
  medium: {resolution:80, distance:500, bloom:true, reflection:false},
  high: {resolution:100, distance:2200, bloom:true, reflection:true}
};
const key = 'shibuya.quality.v1';
export function readSettings(storage, touch) {
  let s;
  try { s = JSON.parse(storage().getItem(key)); } catch {}
  const mode = ['low','medium','high','custom'].includes(s?.mode) ? s.mode : touch ? 'low' : 'medium';
  const custom = {...presets.medium};
  for (const k of ['bloom','reflection']) if (typeof s?.custom?.[k] === 'boolean') custom[k]=s.custom[k];
  for (const k of ['resolution','distance']) {
    const v=s?.custom?.[k];
    if (Number.isInteger(v) && v>= (k==='resolution'?40:150) && v<=presets.high[k]) custom[k]=v;
  }
  return {mode, custom, volume:Number.isInteger(s?.volume)?Math.max(0,Math.min(100,s.volume)):100};
}
export function mountSettings(s, apply, sound, reset) {
  const button=document.createElement('button');
  button.id='qualityOpen';
  button.textContent='⚙ 設定';
  const d=document.createElement('dialog');
  d.id='quality';
  d.setAttribute('aria-labelledby','qualityTitle');
  d.innerHTML=`<h2 id="qualityTitle">画質と音量 <small id="qualityFPS"></small></h2>
    <div id="qualityModes"><button data-mode="low">低</button><button data-mode="medium">中</button><button data-mode="high">高</button><button data-mode="custom">カスタム</button></div>
    <p id="qualityHint"></p>
    <label>描画解像度 <output></output><input type="range" min="40" max="100" step="5" name="resolution"></label>
    <label>描画距離 <output></output><input type="range" min="150" max="2200" step="50" name="distance"></label>
    <label>光のにじみ<input type="checkbox" name="bloom"></label>
    <label>路面の映り込み<input type="checkbox" name="reflection"></label>
    <label>全体音量 <output></output><input type="range" name="volume"></label>
    <footer><span aria-live="polite"></span><button>閉じる</button></footer>`;
  document.body.append(button,d);
  const status=d.querySelector('footer span');
  function sync() {
    const p=presets[s.mode] || s.custom;
    for (const b of d.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed',String(b.dataset.mode===s.mode));
    d.querySelector('p').textContent={low:'動作優先。PCでも重いときにおすすめ。',medium:'標準。光のにじみを残して負荷を軽減。',high:'画質優先。遠景と路面の反射を描画。',custom:'項目ごとに調整できます。'}[s.mode];
    for (const el of d.querySelectorAll('input')) {
      const v=el.name==='volume'?s.volume:p[el.name];
      if(el.type==='checkbox') el.checked=v;
      else {
        el.value=v;
        el.previousElementSibling.textContent=v+(el.name==='distance'?' m':'%');
      }
    }
  }
  function save(graphics) {
    sync();
    if(graphics) apply(presets[s.mode] || s.custom);
    sound.setVolume(s.volume);
    try { localStorage.setItem(key,JSON.stringify(s)); status.textContent='自動保存済み'; }
    catch {status.textContent='今回のみ適用';}
  }
  d.oninput=({target:t})=>{
    if(t.name==='volume') s.volume=t.valueAsNumber;
    else {
      if(s.mode!=='custom') s.custom={...presets[s.mode]};
      s.mode='custom';
      s.custom[t.name]=t.type==='checkbox'?t.checked:t.valueAsNumber;
    }
    save(t.name!=='volume');
  };
  for(const b of d.querySelectorAll('[data-mode]')) b.onclick=()=>{s.mode=b.dataset.mode;save(true);};
  button.onclick=()=>{
    reset(); sync();
    d.querySelector('small').textContent=document.querySelector('#fps').textContent;
    d.showModal();
  };
  if(document.body.classList.contains('touch')){
    const guide=button.cloneNode(true);
    guide.id='guideQuality';
    guide.onclick=button.onclick;
    document.querySelector('#tgo').after(guide);
  }
  d.querySelector('footer button').onclick=()=>d.close();
  d.onclose=()=>{reset();button.blur();};
  d.onkeydown=e=>e.stopPropagation();
  d.onwheel=e=>e.stopPropagation();
  sound.setVolume(s.volume);
  apply(presets[s.mode] || s.custom);
}
