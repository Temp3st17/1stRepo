// Engine, tyres, rain and music are synthesised; there are no sound files.
export class Audio {
  muted = false;
  start() {
    if (this.ctx) { this.ctx.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = this.ctx = new C(), out = this.out = c.createGain(), comp = c.createDynamicsCompressor(); out.gain.value = this.muted ? 0 : .8; out.connect(comp).connect(c.destination);
    const nb = this.nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = (type, f, q) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = nb; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b).connect(g).connect(out); s.start(); return { b, g }; };
    this.rain = noise('highpass', 3800, .3); this.rain.g.gain.value = .035; this.wind = noise('bandpass', 600, .6); this.skid = noise('bandpass', 1500, 3);
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.eg = c.createGain(); this.eg.gain.value = 0; this.lp.connect(this.eg).connect(out);
    this.osc = [[1, 'sawtooth', .5], [.5, 'square', .4], [1.503, 'sawtooth', .22], [2.01, 'sawtooth', .16]].map(([m, t, v]) => { const o = c.createOscillator(), g = c.createGain(); o.type = t; g.gain.value = v; o.connect(g).connect(this.lp); o.start(); return [o, m]; });
    this.mus = c.createGain(); this.mus.gain.value = .32; this.mus.connect(out); this.step = 0; this.next = c.currentTime + .1;
  }
  toggle() { this.muted = !this.muted; if (this.ctx) this.out.gain.setTargetAtTime(this.muted ? 0 : .8, this.ctx.currentTime, .05); return this.muted; }
  note(f, t, len, type, v, cut) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(), l = c.createBiquadFilter(); o.type = type; o.frequency.value = f; l.type = 'lowpass'; l.frequency.setValueAtTime(cut, t); l.frequency.exponentialRampToValueAtTime(cut * .25, t + len); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(l).connect(g).connect(this.mus); o.start(t); o.stop(t + len); }
  hit(t, f, len, v) { const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), b = c.createBiquadFilter(); s.buffer = this.nb; b.type = 'highpass'; b.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + len); s.connect(b).connect(g).connect(this.mus); s.start(t, Math.random()); s.stop(t + len); }
  kick(t) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + .13); g.gain.setValueAtTime(.8, t); g.gain.exponentialRampToValueAtTime(.001, t + .22); o.connect(g).connect(this.mus); o.start(t); o.stop(t + .23); }
  update(v, vmax, throttle, slide, boost, on) {
    const c = this.ctx; if (!c) return; const t = c.currentTime, set = (p, x, k = .05) => p.setTargetAtTime(x, t, k);
    const k = Math.min(1.15, v / vmax), gear = Math.min(5, Math.floor(k * 6)), rpm = .35 + .65 * (k * 6 - gear) * (gear ? .62 : 1) + (gear ? .25 : 0), f = 48 + rpm * 118;
    for (const [o, m] of this.osc) set(o.frequency, f * m, .035); set(this.lp.frequency, 300 + rpm * 1500 * (.5 + throttle * .7) + boost * 1200); set(this.eg.gain, on ? .1 + .09 * throttle + .05 * boost : 0, .1);
    set(this.wind.g.gain, on ? .11 * k * k : 0); set(this.wind.b.frequency, 400 + 900 * k); set(this.skid.g.gain, on ? .16 * slide : 0);
    const B = 60 / 112 / 4; if (this.next < t - .5) this.next = t + .05;
    while (this.next < t + .15) { // 16-step loop over four chords
      const i = this.step % 16, bar = (this.step >> 4) % 4, root = [55, 43.65, 65.41, 49][bar], T0 = this.next;
      if (i % 4 === 0) this.kick(T0); if (i % 8 === 4) this.hit(T0, 1400, .17, .32); if (i % 2) this.hit(T0, 7500, .04, .13);
      if (i % 4) this.note(root * (i % 8 === 7 ? 2 : 1), T0, .16, 'sawtooth', .34, 700); this.note(root * [4, 6, 8, 9.51, 8, 6, 12, 8][(i * 3 + bar) % 8], T0, .2, 'square', .06, 2400); this.step++; this.next += B;
    }
  }
  beep(f, len = .15) { if (this.ctx) this.note(f, this.ctx.currentTime, len, 'square', .5, 4000); }
  crash(v) { if (this.ctx) this.hit(this.ctx.currentTime, 500, .3, Math.min(1.4, v)); }
}
