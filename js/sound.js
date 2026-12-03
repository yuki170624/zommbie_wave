// ============================================================
// VOXEL BARRACK DEFENSE - Procedural Web Audio Sound System
// ============================================================
window.Game = window.Game || {};

(function (G) {
  'use strict';

  class SoundManager {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.noiseBuffer = null;
    }

    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      // Create white noise buffer for gunfire & hits
      const sr = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sr * 0.6, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    playShoot(weaponId) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;

      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';

      const gain = this.ctx.createGain();
      let dur = 0.11;
      let freq = 1100;
      let vol = 0.22;

      if (weaponId === 'shotgun') {
        dur = 0.24;
        freq = 520;
        vol = 0.34;
      } else if (weaponId === 'smg') {
        dur = 0.08;
        freq = 1600;
        vol = 0.16;
      } else if (weaponId === 'marksman') {
        dur = 0.28;
        freq = 700;
        vol = 0.32;
      } else if (weaponId === 'rifle') {
        dur = 0.13;
        freq = 950;
        vol = 0.22;
      }

      filter.frequency.setValueAtTime(freq, now);
      filter.frequency.exponentialRampToValueAtTime(180, now + dur);

      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start(now);
      noise.stop(now + dur);

      // Punchy low-end thump
      const osc = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(weaponId === 'shotgun' ? 140 : 190, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.08);
      og.gain.setValueAtTime(vol * 0.8, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(og);
      og.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.09);
    }

    playReload() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      [0, 0.14].forEach((offset, idx) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(idx === 0 ? 420 : 640, now + offset);
        g.gain.setValueAtTime(0.08, now + offset);
        g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.06);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.06);
      });
    }

    playSwing() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(750, now);
      filter.frequency.exponentialRampToValueAtTime(220, now + 0.12);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      noise.connect(filter);
      filter.connect(g);
      g.connect(this.ctx.destination);
      noise.start(now);
      noise.stop(now + 0.13);
    }

    playHarvest(type) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      if (type === 'wood') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(95, now + 0.09);
      } else {
        osc.type = 'square';
        osc.frequency.setValueAtTime(880, now);
        osc.frequency.exponentialRampToValueAtTime(340, now + 0.07);
      }
      g.gain.setValueAtTime(0.15, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    }

    playHit() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(60, now + 0.06);
      g.gain.setValueAtTime(0.1, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.06);
    }

    playPickup() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      [520, 780].forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(f, now + i * 0.055);
        g.gain.setValueAtTime(0.07, now + i * 0.055);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.055 + 0.07);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now + i * 0.055);
        osc.stop(now + i * 0.055 + 0.07);
      });
    }

    playBuild() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      [180, 260].forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now + i * 0.06);
        g.gain.setValueAtTime(0.16, now + i * 0.06);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.09);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now + i * 0.06);
        osc.stop(now + i * 0.06 + 0.09);
      });
    }

    playExplosion() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(650, now);
      filter.frequency.exponentialRampToValueAtTime(70, now + 0.45);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.45, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      noise.connect(filter);
      filter.connect(g);
      g.connect(this.ctx.destination);
      noise.start(now);
      noise.stop(now + 0.5);
    }

    playLevelUp() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      [392, 523.25, 659.25, 783.99].forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(f, now + i * 0.09);
        g.gain.setValueAtTime(0.09, now + i * 0.09);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.16);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now + i * 0.09);
        osc.stop(now + i * 0.09 + 0.17);
      });
    }

    playHouseHit() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.14);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    }
  }

  G.sound = new SoundManager();
})(window.Game);
