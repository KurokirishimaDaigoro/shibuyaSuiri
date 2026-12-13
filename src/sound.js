// WebAudioで合成する環境音：雨音・街のざわめき・エンジン・衝突音
export class Sound {
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    const c = this.ctx; const len = c.sampleRate * 3; const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = .99765 * b0 + w * .099; b1 = .963 * b1 + w * .2965; b2 = .57 * b2 + w * 1.0526; d[i] = (b0 + b1 + b2 + w * .1848) * .2 + (Math.random() < .0008 ? (Math.random() - .5) * 1.2 : 0); } }
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 400;
    this.rainG = c.createGain(); this.rainG.gain.value = 0; src.connect(hp).connect(this.rainG).connect(c.destination); src.start();
    const src2 = c.createBufferSource(); src2.buffer = buf; src2.loop = true; src2.playbackRate.value = .5;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300; this.humG = c.createGain(); this.humG.gain.value = .12; src2.connect(lp).connect(this.humG).connect(c.destination); src2.start();
    this.osc = c.createOscillator(); this.osc.type = 'sawtooth'; this.osc2 = c.createOscillator(); this.osc2.type = 'square';
    const ef = c.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 500; this.ef = ef;
    this.engG = c.createGain(); this.engG.gain.value = 0; this.osc.connect(ef); this.osc2.connect(ef); ef.connect(this.engG).connect(c.destination); this.osc.start(); this.osc2.start();
    this.noise = buf;
  }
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
    g.gain.setValueAtTime(Math.min(.8, v / 15), c.currentTime); g.gain.exponentialRampToValueAtTime(.001, c.currentTime + .5); s.connect(lp).connect(g).connect(c.destination); s.start(); s.stop(c.currentTime + .6);
  }
}
