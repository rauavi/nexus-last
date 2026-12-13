// AudioSystem — all sound is synthesised live with the Web Audio API.
//
// Why synthesise instead of loading MP3s?
//   • No licensing questions: every sound is original.
//   • Zero download size, so the menu appears instantly.
//   • Easy to tweak in code (pitch, length, tone).
// Recorded assets can be added later (e.g. with Howler.js) behind this same API.
//
// Signal chain:   sources ─► music bus ─┐
//                 sources ─► sfx bus  ──┴─► master ─► speakers
//
// Browsers block audio until the user interacts with the page, so nothing plays
// until `unlock()` is called from a click or key press (the boot screen does this).

class AudioSystem {
  ctx = null;
  buses = null;
  ambient = null;
  volumes = { master: 0.8, music: 0.6, sfx: 0.8, muted: false };
  lastHover = 0;
  scale = 1; // per-sound volume multiplier (distance falloff)

  /** Creates the AudioContext. Must be called from a user gesture. */
  unlock() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    if (!this.ctx) {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      const music = ctx.createGain();
      const sfx = ctx.createGain();
      // A gentle compressor keeps sudden sounds from clipping.
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -12;
      limiter.ratio.value = 6;
      music.connect(master);
      sfx.connect(master);
      master.connect(limiter).connect(ctx.destination);
      this.ctx = ctx;
      this.buses = { master, music, sfx };
      this.applyVolumes();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  }

  get ready() {
    return Boolean(this.ctx);
  }

  setVolumes(volumes) {
    this.volumes = { ...this.volumes, ...volumes };
    this.applyVolumes();
  }

  applyVolumes() {
    if (!this.ctx) return;
    const { master, music, sfx, muted } = this.volumes;
    const t = this.ctx.currentTime;
    this.buses.master.gain.setTargetAtTime(muted ? 0 : master, t, 0.05);
    this.buses.music.gain.setTargetAtTime(music * 0.6, t, 0.05);
    this.buses.sfx.gain.setTargetAtTime(sfx * 0.7, t, 0.05);
  }

  // ─── Ambient soundtrack ──────────────────────────────────────────────────
  /** Slow, dark drone with distant "signal" pings. Fades in over 4 seconds. */
  startAmbient() {
    if (!this.ctx || this.ambient) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const out = ctx.createGain();
    out.gain.setValueAtTime(0, now);
    out.gain.linearRampToValueAtTime(0.32, now + 4);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 4;

    // An LFO slowly sweeps the filter so the drone "breathes".
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.045;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 240;
    lfo.connect(lfoDepth).connect(filter.frequency);
    lfo.start();

    // A minor chord voiced low: A1, E2, A2, C3.
    const voices = [
      { f: 55, type: 'sawtooth', g: 0.16, detune: -6 },
      { f: 82.41, type: 'triangle', g: 0.2, detune: 4 },
      { f: 110, type: 'sawtooth', g: 0.08, detune: 7 },
      { f: 130.81, type: 'sine', g: 0.07, detune: 0 },
    ];
    const oscillators = voices.map((v) => {
      const osc = ctx.createOscillator();
      osc.type = v.type;
      osc.frequency.value = v.f;
      osc.detune.value = v.detune;
      const gain = ctx.createGain();
      gain.gain.value = v.g;
      osc.connect(gain).connect(filter);
      osc.start();
      return osc;
    });
    filter.connect(out).connect(this.buses.music);

    // Echo bus for the pings.
    const delay = ctx.createDelay(2);
    delay.delayTime.value = 0.62;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.42;
    delay.connect(feedback).connect(delay);
    delay.connect(this.buses.music);

    const ping = () => {
      if (!this.ctx) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = [880, 1174.66, 1318.5][Math.floor(Math.random() * 3)];
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.05, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      osc.connect(g);
      g.connect(delay);
      g.connect(this.buses.music);
      osc.start(t);
      osc.stop(t + 1);
    };
    const timer = window.setInterval(ping, 7000);

    this.ambient = { out, oscillators, lfo, timer, delay };
  }

  stopAmbient(fade = 1.5) {
    if (!this.ambient || !this.ctx) return;
    const { out, oscillators, lfo, timer } = this.ambient;
    const t = this.ctx.currentTime;
    window.clearInterval(timer);
    out.gain.cancelScheduledValues(t);
    out.gain.setTargetAtTime(0, t, fade / 4);
    [...oscillators, lfo].forEach((o) => o.stop(t + fade + 0.2));
    this.ambient = null;
  }

  // ─── Continuous loops (Phase 6) ──────────────────────────────────────────
  // Two always-running sources whose volume the game turns up and down:
  //   • hum    — the hover whine of the nearest scout drone (SFX bus)
  //   • combat — a pulsing low layer that joins the soundtrack in a fight (music bus)
  loops = null;

  ensureLoops() {
    if (!this.ctx) return null;
    if (this.loops) return this.loops;
    const ctx = this.ctx;
    const osc = (type, freq, detune = 0) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.detune.value = detune;
      o.start();
      return o;
    };

    // Drone hum: two detuned saws → bandpass → tremolo → volume.
    const humOut = ctx.createGain();
    humOut.gain.value = 0;
    const humFilter = ctx.createBiquadFilter();
    humFilter.type = 'bandpass';
    humFilter.frequency.value = 950;
    humFilter.Q.value = 2.5;
    const trem = ctx.createGain();
    trem.gain.value = 0.7;
    const tremLfo = osc('sine', 9);
    const tremDepth = ctx.createGain();
    tremDepth.gain.value = 0.3;
    tremLfo.connect(tremDepth).connect(trem.gain);
    const humA = osc('sawtooth', 190);
    const humB = osc('sawtooth', 190, 14);
    humA.connect(humFilter);
    humB.connect(humFilter);
    humFilter.connect(trem).connect(humOut).connect(this.buses.sfx);

    // Combat layer: a gated bass pulse plus a tense high drone.
    const combatOut = ctx.createGain();
    combatOut.gain.value = 0;
    const bassLp = ctx.createBiquadFilter();
    bassLp.type = 'lowpass';
    bassLp.frequency.value = 240;
    const gate = ctx.createGain();
    gate.gain.value = 0.5;
    const gateLfo = osc('square', 2.4); // 144 bpm pulse
    const gateDepth = ctx.createGain();
    gateDepth.gain.value = 0.5;
    gateLfo.connect(gateDepth).connect(gate.gain);
    const bass = osc('sawtooth', 55);
    bass.connect(bassLp).connect(gate).connect(combatOut);
    const tenseLp = ctx.createBiquadFilter();
    tenseLp.type = 'lowpass';
    tenseLp.frequency.value = 900;
    const tenseGain = ctx.createGain();
    tenseGain.gain.value = 0.12;
    const tense = osc('sawtooth', 233.08, -8); // B♭ against the A-minor drone: uneasy
    tense.connect(tenseLp).connect(tenseGain).connect(combatOut);
    combatOut.connect(this.buses.music);

    this.loops = {
      humOut,
      humA,
      humB,
      combatOut,
      nodes: [tremLfo, humA, humB, gateLfo, bass, tense],
    };
    return this.loops;
  }

  /** Drone hover hum. level 0…1 (distance), pitch multiplier (alert drones whine higher). */
  setHum(level, pitch = 1) {
    const l = level > 0.01 ? this.ensureLoops() : this.loops;
    if (!l) return;
    const t = this.ctx.currentTime;
    l.humOut.gain.setTargetAtTime(Math.min(level, 1) * 0.07, t, 0.12);
    l.humA.frequency.setTargetAtTime(190 * pitch, t, 0.3);
    l.humB.frequency.setTargetAtTime(190 * pitch, t, 0.3);
  }

  /** Combat music intensity 0…1: fades in fast, out slowly. */
  setCombat(level) {
    const l = level > 0.01 ? this.ensureLoops() : this.loops;
    if (!l) return;
    const t = this.ctx.currentTime;
    l.combatOut.gain.setTargetAtTime(Math.min(level, 1) * 0.45, t, level > 0.01 ? 0.5 : 2);
  }

  /** Silences both loops (pause, leaving the game). */
  quietLoops() {
    this.setHum(0);
    this.setCombat(0);
  }

  // ─── Sound effects ────────────────────────────────────────────────────────
  /** Short envelope-shaped tone — the building block of most UI sounds. */
  tone({ freq, to, type = 'sine', duration = 0.12, gain = 0.2, delay = 0 }) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain * this.scale, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g).connect(this.buses.sfx);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  /** Filtered white-noise burst — radio static, impacts, whooshes. */
  noise({ duration = 0.3, gain = 0.15, freq = 2000, q = 1, delay = 0 }) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const length = Math.ceil(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(gain * this.scale, 0.0002), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter).connect(g).connect(this.buses.sfx);
    src.start(t);
  }

  /**
   * Plays a named sound. `volume` (0…1) scales it — the game uses it to make
   * distant enemies quieter.
   */
  ui(name, volume = 1) {
    if (!this.ctx || volume <= 0.01) return;
    this.scale = Math.min(volume, 1);
    this.play(name);
    this.scale = 1;
  }

  play(name) {
    switch (name) {
      case 'hover': {
        // Throttle so sweeping the mouse over a list doesn't machine-gun.
        const now = performance.now();
        if (now - this.lastHover < 45) return;
        this.lastHover = now;
        this.tone({ freq: 2400, type: 'sine', duration: 0.05, gain: 0.05 });
        break;
      }
      case 'select':
        this.tone({ freq: 620, to: 1240, type: 'square', duration: 0.09, gain: 0.06 });
        this.tone({ freq: 1860, type: 'sine', duration: 0.18, gain: 0.07, delay: 0.06 });
        break;
      case 'back':
        this.tone({ freq: 900, to: 420, type: 'triangle', duration: 0.14, gain: 0.1 });
        break;
      case 'toggle':
        this.tone({ freq: 1400, type: 'square', duration: 0.04, gain: 0.04 });
        break;
      case 'confirm':
        [523.25, 783.99, 1046.5].forEach((f, i) =>
          this.tone({ freq: f, type: 'triangle', duration: 0.35, gain: 0.09, delay: i * 0.07 })
        );
        break;
      case 'uplink':
        this.noise({ duration: 0.5, gain: 0.12, freq: 3200, q: 0.8 });
        this.tone({ freq: 140, to: 70, type: 'sine', duration: 0.9, gain: 0.35 });
        this.tone({ freq: 1760, type: 'sine', duration: 0.6, gain: 0.06, delay: 0.25 });
        break;
      case 'transmission':
        this.noise({ duration: 0.25, gain: 0.08, freq: 1800, q: 2 });
        this.tone({ freq: 1420, type: 'sine', duration: 0.12, gain: 0.06, delay: 0.05 });
        this.tone({ freq: 1420, type: 'sine', duration: 0.12, gain: 0.06, delay: 0.22 });
        break;
      case 'type':
        this.tone({ freq: 3000 + Math.random() * 600, type: 'square', duration: 0.015, gain: 0.015 });
        break;
      case 'step':
        // Soft muffled thump with a little grit.
        this.tone({ freq: 95 + Math.random() * 20, to: 55, type: 'sine', duration: 0.09, gain: 0.12 });
        this.noise({ duration: 0.06, gain: 0.025, freq: 900 + Math.random() * 400, q: 1.5 });
        break;
      case 'land':
        this.tone({ freq: 80, to: 40, type: 'sine', duration: 0.2, gain: 0.25 });
        this.noise({ duration: 0.15, gain: 0.05, freq: 600, q: 1 });
        break;
      case 'whoosh':
        this.noise({ duration: 1.6, gain: 0.1, freq: 500, q: 0.6 });
        break;

      // ─── Gameplay (Phase 3) ───
      case 'stepHard':
        this.tone({ freq: 110 + Math.random() * 25, to: 60, type: 'sine', duration: 0.08, gain: 0.15 });
        this.noise({ duration: 0.05, gain: 0.04, freq: 1200 + Math.random() * 500, q: 1.5 });
        break;
      case 'jump':
        this.noise({ duration: 0.12, gain: 0.05, freq: 700, q: 1 });
        this.tone({ freq: 160, to: 220, type: 'sine', duration: 0.1, gain: 0.06 });
        break;
      case 'shot': {
        // Energy rifle: a falling "zap" + a short crack of noise + low thump.
        const p = 0.94 + Math.random() * 0.12;
        this.tone({ freq: 1900 * p, to: 240, type: 'sawtooth', duration: 0.09, gain: 0.07 });
        this.tone({ freq: 900 * p, to: 120, type: 'square', duration: 0.07, gain: 0.05 });
        this.noise({ duration: 0.09, gain: 0.16, freq: 2600, q: 0.7 });
        this.tone({ freq: 110, to: 45, type: 'sine', duration: 0.12, gain: 0.22 });
        break;
      }
      case 'dry':
        this.tone({ freq: 2600, type: 'square', duration: 0.025, gain: 0.05 });
        this.tone({ freq: 1800, type: 'square', duration: 0.025, gain: 0.04, delay: 0.05 });
        break;
      case 'reloadStart':
        this.noise({ duration: 0.08, gain: 0.08, freq: 1500, q: 3 });
        this.tone({ freq: 700, to: 300, type: 'triangle', duration: 0.18, gain: 0.06, delay: 0.25 });
        break;
      case 'reloadEnd':
        this.noise({ duration: 0.05, gain: 0.1, freq: 2200, q: 4 });
        this.tone({ freq: 400, to: 1400, type: 'sine', duration: 0.25, gain: 0.06, delay: 0.04 });
        this.tone({ freq: 1800, type: 'square', duration: 0.03, gain: 0.04, delay: 0.3 });
        break;
      case 'hitTarget':
        this.tone({ freq: 2200, type: 'sine', duration: 0.05, gain: 0.07 });
        this.noise({ duration: 0.04, gain: 0.05, freq: 4000, q: 2 });
        break;
      case 'targetBreak':
        this.tone({ freq: 2400, to: 600, type: 'square', duration: 0.25, gain: 0.06 });
        this.noise({ duration: 0.4, gain: 0.14, freq: 1400, q: 0.7 });
        this.tone({ freq: 90, to: 40, type: 'sine', duration: 0.3, gain: 0.25 });
        break;
      case 'hurt':
        this.noise({ duration: 0.2, gain: 0.12, freq: 500, q: 1 });
        this.tone({ freq: 220, to: 110, type: 'sawtooth', duration: 0.18, gain: 0.06 });
        break;
      case 'down':
        this.tone({ freq: 440, to: 55, type: 'sawtooth', duration: 1.4, gain: 0.08 });
        this.noise({ duration: 1.2, gain: 0.06, freq: 300, q: 0.8 });
        break;
      case 'hitCrit':
        this.tone({ freq: 2900, type: 'sine', duration: 0.06, gain: 0.08 });
        this.tone({ freq: 3900, type: 'sine', duration: 0.08, gain: 0.05, delay: 0.03 });
        this.noise({ duration: 0.04, gain: 0.05, freq: 5000, q: 2 });
        break;
      case 'pickup':
        [880, 1320, 1760].forEach((f, i) => this.tone({ freq: f, type: 'triangle', duration: 0.12, gain: 0.07, delay: i * 0.05 }));
        break;

      // ─── Enemies (Phase 4) ───
      case 'enemyAlert':
        // Two rising electronic chirps: "you've been spotted".
        this.tone({ freq: 700, to: 1400, type: 'square', duration: 0.08, gain: 0.06 });
        this.tone({ freq: 900, to: 1800, type: 'square', duration: 0.1, gain: 0.06, delay: 0.11 });
        break;
      case 'droneCharge':
        this.tone({ freq: 500, to: 2200, type: 'sine', duration: 0.38, gain: 0.05 });
        break;
      case 'droneShot':
        this.tone({ freq: 1400, to: 300, type: 'square', duration: 0.12, gain: 0.06 });
        this.noise({ duration: 0.08, gain: 0.06, freq: 3000, q: 1 });
        break;
      case 'guardianCharge':
        this.tone({ freq: 120, to: 480, type: 'sawtooth', duration: 0.5, gain: 0.08 });
        this.noise({ duration: 0.5, gain: 0.04, freq: 2500, q: 3 });
        break;
      case 'guardianStrike':
        this.noise({ duration: 0.3, gain: 0.2, freq: 1200, q: 0.6 });
        this.tone({ freq: 220, to: 60, type: 'sawtooth', duration: 0.25, gain: 0.12 });
        break;
      case 'sentinelCharge':
        this.tone({ freq: 60, to: 180, type: 'sawtooth', duration: 0.9, gain: 0.12 });
        this.tone({ freq: 90, to: 270, type: 'square', duration: 0.9, gain: 0.04 });
        break;
      case 'sentinelShot':
        this.tone({ freq: 160, to: 50, type: 'sine', duration: 0.35, gain: 0.3 });
        this.noise({ duration: 0.25, gain: 0.12, freq: 700, q: 0.7 });
        break;
      case 'slam':
        this.tone({ freq: 70, to: 28, type: 'sine', duration: 0.7, gain: 0.45 });
        this.noise({ duration: 0.6, gain: 0.22, freq: 400, q: 0.5 });
        break;
      case 'droneDown':
        this.tone({ freq: 1800, to: 200, type: 'sawtooth', duration: 0.8, gain: 0.06 });
        break;
      case 'powerDown':
        this.tone({ freq: 600, to: 40, type: 'sawtooth', duration: 1.1, gain: 0.08 });
        break;
      case 'explode':
        this.noise({ duration: 0.9, gain: 0.3, freq: 300, q: 0.4 });
        this.noise({ duration: 0.3, gain: 0.15, freq: 1500, q: 0.6 });
        this.tone({ freq: 90, to: 30, type: 'sine', duration: 0.8, gain: 0.4 });
        break;

      // ── Phase 5: missions and interaction ──
      case 'collect':
        // Energy core / key: a bright rising arpeggio with a shimmer.
        [659.25, 987.77, 1318.5, 1975.5].forEach((f, i) => this.tone({ freq: f, type: 'triangle', duration: 0.22, gain: 0.08, delay: i * 0.06 }));
        this.noise({ duration: 0.4, gain: 0.04, freq: 6000, q: 2, delay: 0.1 });
        break;
      case 'interact':
        this.tone({ freq: 1200, to: 1600, type: 'square', duration: 0.05, gain: 0.05 });
        this.tone({ freq: 2400, type: 'sine', duration: 0.1, gain: 0.05, delay: 0.06 });
        break;
      case 'denied':
        this.tone({ freq: 220, type: 'square', duration: 0.12, gain: 0.07 });
        this.tone({ freq: 180, type: 'square', duration: 0.16, gain: 0.07, delay: 0.14 });
        break;
      case 'objective':
        [523.25, 659.25, 783.99].forEach((f, i) => this.tone({ freq: f, type: 'sine', duration: 0.3, gain: 0.09, delay: i * 0.09 }));
        this.tone({ freq: 1046.5, type: 'triangle', duration: 0.5, gain: 0.07, delay: 0.27 });
        break;
      case 'doorOpen':
        this.noise({ duration: 1.2, gain: 0.12, freq: 260, q: 0.7 });
        this.tone({ freq: 70, to: 110, type: 'sawtooth', duration: 1.1, gain: 0.08 });
        this.tone({ freq: 1600, type: 'sine', duration: 0.12, gain: 0.05 });
        break;
      case 'missionComplete':
        [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          this.tone({ freq: f, type: 'triangle', duration: 0.6, gain: 0.08, delay: i * 0.12 })
        );
        this.tone({ freq: 130.8, type: 'sine', duration: 1.6, gain: 0.25, delay: 0.1 });
        break;
      case 'missionFailed':
        this.tone({ freq: 392, to: 196, type: 'sawtooth', duration: 1.2, gain: 0.06 });
        this.tone({ freq: 98, type: 'sine', duration: 1.4, gain: 0.2 });
        break;

      // ── Phase 6: enemy movement and player feedback ──
      case 'enemyStep':
        // Guardian: a metallic servo footfall.
        this.tone({ freq: 70 + Math.random() * 15, to: 38, type: 'sine', duration: 0.14, gain: 0.22 });
        this.noise({ duration: 0.07, gain: 0.05, freq: 2400 + Math.random() * 600, q: 6 });
        break;
      case 'heavyStep':
        // Sentinel: a deep thud you feel more than hear.
        this.tone({ freq: 48, to: 24, type: 'sine', duration: 0.4, gain: 0.4 });
        this.noise({ duration: 0.25, gain: 0.08, freq: 260, q: 0.8 });
        this.noise({ duration: 0.08, gain: 0.04, freq: 1800, q: 5, delay: 0.05 });
        break;
      case 'heartbeat':
        this.tone({ freq: 58, to: 40, type: 'sine', duration: 0.12, gain: 0.35 });
        this.tone({ freq: 52, to: 36, type: 'sine', duration: 0.14, gain: 0.25, delay: 0.2 });
        break;
      case 'shieldBreak':
        this.tone({ freq: 1800, to: 180, type: 'sawtooth', duration: 0.45, gain: 0.07 });
        this.noise({ duration: 0.35, gain: 0.12, freq: 3500, q: 1.2 });
        this.tone({ freq: 2600, type: 'square', duration: 0.05, gain: 0.04, delay: 0.02 });
        break;
      default:
        break;
    }
  }
}

// A single shared instance for the whole app.
export const audio = new AudioSystem();
