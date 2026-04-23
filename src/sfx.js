function now(ctx) {
  return ctx.currentTime;
}

function env(gainNode, t0, attack, decay, peak, sustain) {
  gainNode.gain.cancelScheduledValues(t0);
  gainNode.gain.setValueAtTime(0.0001, t0);
  gainNode.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak), t0 + attack);
  gainNode.gain.exponentialRampToValueAtTime(Math.max(0.0001, sustain), t0 + attack + decay);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay + 0.14);
}

export class Sfx {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.master = null;
  }

  setEnabled(on) {
    this.enabled = !!on;
    if (!this.enabled) return;
    this._ensure();
  }

  _ensure() {
    if (this.ctx) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.25;
    this.master.connect(this.ctx.destination);
  }

  _resume() {
    if (!this.enabled) return false;
    this._ensure();
    if (!this.ctx) return false;
    if (this.ctx.state === "suspended") this.ctx.resume();
    return true;
  }

  move() {
    if (!this._resume()) return;
    const ctx = this.ctx;
    const t0 = now(ctx);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const f1 = 540 + Math.random() * 40;
    osc.type = "triangle";
    osc.frequency.setValueAtTime(f1, t0);
    osc.frequency.exponentialRampToValueAtTime(260, t0 + 0.12);
    env(g, t0, 0.005, 0.06, 0.9, 0.18);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + 0.2);
  }

  capture() {
    if (!this._resume()) return;
    const ctx = this.ctx;
    const t0 = now(ctx);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(180, t0);
    osc.frequency.exponentialRampToValueAtTime(70, t0 + 0.16);
    env(g, t0, 0.002, 0.08, 1.0, 0.18);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(900, t0);
    filter.frequency.exponentialRampToValueAtTime(320, t0 + 0.14);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + 0.22);
  }

  check() {
    if (!this._resume()) return;
    const ctx = this.ctx;
    const t0 = now(ctx);
    const notes = [660, 880, 990];
    for (let i = 0; i < notes.length; i++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(notes[i], t0 + i * 0.02);
      env(g, t0 + i * 0.02, 0.003, 0.05, 0.7, 0.12);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t0 + i * 0.02);
      osc.stop(t0 + 0.18 + i * 0.02);
    }
  }
}

