// WebAudioで合成する環境音：雨音・街のざわめき・エンジン・衝突音
export class Sound {
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    const c = this.ctx;
    /* 音量のつまみ：全体（master）の下に効果音（sfx）と環境音（amb）。設定画面から setVolume で変える */
    this.master = c.createGain(); this.master.connect(c.destination); this.sfx = c.createGain(); this.sfx.connect(this.master); this.amb = c.createGain(); this.amb.connect(this.master); this.setVolume(this.vol);
    const len = c.sampleRate * 3; const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = .99765 * b0 + w * .099; b1 = .963 * b1 + w * .2965; b2 = .57 * b2 + w * 1.0526; d[i] = (b0 + b1 + b2 + w * .1848) * .2 + (Math.random() < .0008 ? (Math.random() - .5) * 1.2 : 0); } }
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 400;
    this.rainG = c.createGain(); this.rainG.gain.value = 0; src.connect(hp).connect(this.rainG).connect(this.amb); src.start();
    const src2 = c.createBufferSource(); src2.buffer = buf; src2.loop = true; src2.playbackRate.value = .5;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300; this.humG = c.createGain(); this.humG.gain.value = .12; src2.connect(lp).connect(this.humG).connect(this.amb); src2.start();
    this.osc = c.createOscillator(); this.osc.type = 'sawtooth'; this.osc2 = c.createOscillator(); this.osc2.type = 'square';
    const ef = c.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 500; this.ef = ef;
    this.engG = c.createGain(); this.engG.gain.value = 0; this.osc.connect(ef); this.osc2.connect(ef); ef.connect(this.engG).connect(this.amb); this.osc.start(); this.osc2.start();
    this.noise = buf;
  }
  /* 音量（0〜1）。音を出す前に呼ばれても覚えておき、start() で反映する */
  setVolume(v) { if (v) this.vol = v; const V = this.vol; if (!this.ctx || !V) return; const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(V.master, t, .03); this.sfx.gain.setTargetAtTime(V.sfx, t, .03); this.amb.gain.setTargetAtTime(V.amb, t, .03); }
  update(rain, v, inCar, thr) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.rainG.gain.setTargetAtTime(.05 + rain * .32, t, .5);
    const f = 38 + v * 3.2 + (thr ? 12 : 0); this.osc.frequency.setTargetAtTime(f, t, .08); this.osc2.frequency.setTargetAtTime(f * .5, t, .08);
    this.ef.frequency.setTargetAtTime(300 + v * 30 + (thr ? 400 : 0), t, .1);
    this.engG.gain.setTargetAtTime(inCar ? .07 + (thr ? .04 : 0) : 0, t, .15);
  }
  engine() { }
  crash(v) {
    if (!this.ctx) return; const c = this.ctx; const s = c.createBufferSource(); s.buffer = this.noise; const g = c.createGain(); const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    g.gain.setValueAtTime(Math.min(.8, v / 15), c.currentTime); g.gain.exponentialRampToValueAtTime(.001, c.currentTime + .5); s.connect(lp).connect(g).connect(this.sfx); s.start(); s.stop(c.currentTime + .6);
  }
  // ---- 戦闘・警察の音（聞き手からの距離で音量とこもり具合を変える）----
  att(x, z, ref = 25) { const l = this.lis || { x: 0, z: 0 }; const d = Math.hypot(x - l.x, z - l.z); return { g: 1 / (1 + d / ref), lp: 18000 / (1 + d / 12) }; }
  burst(gain, f, dur, x, z, type = 'lowpass', q = .7) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime; const a = x == null ? { g: 1, lp: 20000 } : this.att(x, z);
    const s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = .8 + Math.random() * .4; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = Math.min(f, a.lp); fl.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(gain * a.g, t); g.gain.exponentialRampToValueAtTime(.0005, t + dur); s.connect(fl).connect(g).connect(this.sfx); s.start(t, Math.random() * 2); s.stop(t + dur + .05);
  }
  tone(f0, f1, gain, dur, type = 'sine', x, z) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime; const a = x == null ? { g: 1 } : this.att(x, z); const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(gain * a.g, t); g.gain.exponentialRampToValueAtTime(.0005, t + dur); o.connect(g).connect(this.sfx); o.start(t); o.stop(t + dur + .02);
  }
  shot(x, z, robot) {
    if (robot) { this.tone(1800, 300, .25, .12, 'square', x, z); this.burst(.5, 5000, .12, x, z, 'bandpass', 2); return; }
    this.burst(1.1, 7000, .18, x, z); this.tone(140, 40, .9, .22, 'sine', x, z); this.burst(.35, 900, .9, x, z); // 発砲＋ビルの谷間の残響
  }
  swing(kind, x, z) { this.burst(kind === 'knife' ? .25 : .18, kind === 'knife' ? 4000 : 1800, .12, x, z, 'bandpass', 1.5); }
  hit(kind, x, z) { if (kind === 'knife') { this.burst(.5, 1200, .2, x, z); this.tone(90, 50, .5, .15, 'sine', x, z); } else { this.tone(120, 60, .7, .12, 'sine', x, z); this.burst(.45, 1500, .08, x, z); } }
  ui(kind) {
    if (kind === 'alarm') { for (let i = 0; i < 3; i++) setTimeout(() => this.tone(880, 660, .18, .35, 'square'), i * 420); }
    else if (kind === 'reveal') { this.tone(55, 40, .8, 2.2, 'sawtooth'); this.tone(110, 82, .3, 2.2, 'triangle'); }
    else if (kind === 'repair') this.tone(660, 990, .12, .25, 'triangle');
    else if (kind === 'done') { this.tone(523, 1046, .18, .4, 'triangle'); setTimeout(() => this.tone(784, 1568, .15, .5, 'triangle'), 120); }
    else if (kind === 'bus') { this.tone(311, 300, .25, .7, 'sawtooth'); this.tone(392, 380, .2, .7, 'sawtooth'); }
    else if (kind === 'reload') { this.burst(.25, 3000, .05); setTimeout(() => this.burst(.3, 2500, .06), 260); }
    else if (kind === 'empty') this.burst(.2, 4000, .03);
    else if (kind === 'pick') this.tone(880, 1320, .12, .15, 'triangle');
    else if (kind === 'star') this.tone(440, 220, .2, .3, 'square');
  }
  // サイレン（手配度に応じて）とドローンの羽音
  police(stars, droneD) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime;
    if (!this.sir) { this.sir = c.createOscillator(); this.sir.type = 'triangle'; this.sirG = c.createGain(); this.sirG.gain.value = 0; this.sir.connect(this.sirG).connect(this.sfx); this.sir.start();
      this.dr = c.createOscillator(); this.dr.type = 'sawtooth'; this.dr.frequency.value = 180; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 3; this.drG = c.createGain(); this.drG.gain.value = 0; this.dr.connect(f).connect(this.drG).connect(this.sfx); this.dr.start(); }
    this.sir.frequency.setTargetAtTime((Math.floor(t * 1.6) % 2) ? 760 : 590, t, .03);
    this.sirG.gain.setTargetAtTime(stars >= 2 ? .015 + stars * .006 : 0, t, .3);
    this.dr.frequency.setTargetAtTime(170 + Math.sin(t * 7) * 8, t, .05); this.drG.gain.setTargetAtTime(droneD < 60 ? .05 / (1 + droneD / 10) : 0, t, .2);
  }
}
