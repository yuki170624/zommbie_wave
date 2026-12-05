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

    playShoot(weaponId, suppressed) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;

      if (suppressed) {
        // Quiet pneumatic "pfft" suppressor sound!
        const noise = this.ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1800, now);
        filter.frequency.exponentialRampToValueAtTime(420, now + 0.055);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.09, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        noise.connect(filter);
        filter.connect(g);
        g.connect(this.ctx.destination);
        noise.start(now);
        noise.stop(now + 0.065);
        return;
      }

      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';

      const gain = this.ctx.createGain();
      let dur = 0.11;
      let freq = 1100;
      let vol = 0.22;

      if (weaponId === 'flamethrower') {
        // Whooshing flame jet noise
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(900, now);
        filter.frequency.exponentialRampToValueAtTime(260, now + 0.14);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        noise.start(now);
        noise.stop(now + 0.15);
        return;
      }

      if (weaponId === 'railgun') {
        // High-energy electromagnetic plasma discharge!
        const osc1 = this.ctx.createOscillator();
        const g1 = this.ctx.createGain();
        osc1.type = 'sawtooth';
        osc1.frequency.setValueAtTime(1450, now);
        osc1.frequency.exponentialRampToValueAtTime(110, now + 0.36);
        g1.gain.setValueAtTime(0.28, now);
        g1.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
        osc1.connect(g1);
        g1.connect(this.ctx.destination);
        osc1.start(now);
        osc1.stop(now + 0.38);
        dur = 0.28;
        freq = 2200;
        vol = 0.25;
      } else if (weaponId === 'rpg' || weaponId === 'grenade_launcher') {
        dur = 0.32;
        freq = 420;
        vol = 0.34;
      } else if (weaponId === 'crossbow') {
        dur = 0.08;
        freq = 2100;
        vol = 0.14;
      } else if (weaponId === 'lmg') {
        dur = 0.12;
        freq = 780;
        vol = 0.24;
      } else if (weaponId === 'shotgun') {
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

    playHit(isKill) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      // 1) Low impact thump
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(isKill ? 210 : 175, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + (isKill ? 0.095 : 0.06));
      g.gain.setValueAtTime(isKill ? 0.14 : 0.1, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + (isKill ? 0.1 : 0.065));
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + (isKill ? 0.105 : 0.07));

      // 2) Crisp FPS hitmarker tick (and crisp double-chime on kill!)
      const tick = this.ctx.createOscillator();
      const tg = this.ctx.createGain();
      tick.type = 'triangle';
      tick.frequency.setValueAtTime(isKill ? 1480 : 1180, now);
      tick.frequency.exponentialRampToValueAtTime(isKill ? 880 : 720, now + 0.035);
      tg.gain.setValueAtTime(isKill ? 0.09 : 0.055, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      tick.connect(tg);
      tg.connect(this.ctx.destination);
      tick.start(now);
      tick.stop(now + 0.042);

      if (isKill) {
        const fin = this.ctx.createOscillator();
        const fg = this.ctx.createGain();
        fin.type = 'sine';
        fin.frequency.setValueAtTime(620, now + 0.035);
        fin.frequency.exponentialRampToValueAtTime(980, now + 0.11);
        fg.gain.setValueAtTime(0.085, now + 0.035);
        fg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        fin.connect(fg);
        fg.connect(this.ctx.destination);
        fin.start(now + 0.035);
        fin.stop(now + 0.135);
      }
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

    playInfect() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      // Eerie zombie groan + biohazard pulse
      [0, 0.16].forEach((off, idx) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(idx === 0 ? 155 : 118, now + off);
        osc.frequency.exponentialRampToValueAtTime(idx === 0 ? 72 : 54, now + off + 0.28);
        g.gain.setValueAtTime(0.18, now + off);
        g.gain.exponentialRampToValueAtTime(0.001, now + off + 0.3);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now + off);
        osc.stop(now + off + 0.32);
      });
    }

    playCure() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      [440, 554.37, 659.25, 880].forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now + i * 0.075);
        g.gain.setValueAtTime(0.12, now + i * 0.075);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.075 + 0.22);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now + i * 0.075);
        osc.stop(now + i * 0.075 + 0.24);
      });
    }

    playRespawn() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      [330, 440, 554.37, 659.25, 880].forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + i * 0.08);
        g.gain.setValueAtTime(0.13, now + i * 0.08);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.26);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now + i * 0.08);
        osc.stop(now + i * 0.08 + 0.28);
      });
    }

    playBath() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      // Gentle water splash + refreshing chime
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(620, now);
      filter.frequency.linearRampToValueAtTime(1250, now + 0.25);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.09, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      noise.connect(filter);
      filter.connect(ng);
      ng.connect(this.ctx.destination);
      noise.start(now);
      noise.stop(now + 0.36);

      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + 0.08 + i * 0.065);
        g.gain.setValueAtTime(0.08, now + 0.08 + i * 0.065);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.08 + i * 0.065 + 0.2);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now + 0.08 + i * 0.065);
        osc.stop(now + 0.08 + i * 0.065 + 0.22);
      });
    }

    playPing() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      [980, 1420].forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now + i * 0.06);
        g.gain.setValueAtTime(0.1, now + i * 0.06);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.14);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now + i * 0.06);
        osc.stop(now + i * 0.06 + 0.15);
      });
    }

    playShock() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.setValueAtTime(860, now + 0.04);
      osc.frequency.setValueAtTime(320, now + 0.08);
      osc.frequency.setValueAtTime(940, now + 0.12);
      g.gain.setValueAtTime(0.12, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    }

    playAlert() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      [587.33, 440, 587.33].forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, now + i * 0.16);
        g.gain.setValueAtTime(0.08, now + i * 0.16);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.16 + 0.14);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now + i * 0.16);
        osc.stop(now + i * 0.16 + 0.15);
      });
    }
  }

  G.sound = new SoundManager();
})(window.Game);
