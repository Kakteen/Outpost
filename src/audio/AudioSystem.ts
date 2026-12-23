// AudioSystem: WebAudio-only, all sounds generated procedurally (no assets).
// Provides SFX with per-category throttling plus an ambient music bed whose
// gain follows the user's settings.

import type { DamageType, Settings } from '../engine/types';

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private settings: Settings = { masterVolume: 0.8, musicVolume: 0.5, sfxVolume: 0.7, muted: false };
  private lastShot = 0;
  private lastHit = 0;
  private lastKill = 0;
  private musicTimer: number | null = null;
  private nextBarTime = 0;
  private barIndex = 0;
  /**
   * Re-entry guard for the music scheduler (A-m4). startMusic() runs on every
   * "Play" click; without this flag each call would stack another setInterval
   * and double (or more) the scheduled bars. It is intentionally never cleared:
   * the music bed runs for the whole session, and there is no stop path.
   */
  private musicRunning = false;

  /** Must be called from a user gesture (click). Safe to call repeatedly. */
  init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.musicBus = this.ctx.createGain();
    this.sfxBus = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.musicBus.connect(this.master);
    this.sfxBus.connect(this.master);
    // Noise buffer for percussive sounds.
    const len = this.ctx.sampleRate * 0.5;
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.applySettings(this.settings);
  }

  applySettings(s: Settings): void {
    this.settings = s;
    if (!this.ctx || !this.master || !this.musicBus || !this.sfxBus) return;
    const m = s.muted ? 0 : s.masterVolume;
    this.master.gain.value = m;
    this.musicBus.gain.value = s.musicVolume;
    this.sfxBus.gain.value = s.sfxVolume;
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, sweepTo?: number, when = 0): void {
    if (!this.ctx || !this.sfxBus) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (sweepTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, sweepTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private noise(dur: number, gain: number, filterFreq: number, when = 0): void {
    if (!this.ctx || !this.sfxBus || !this.noiseBuffer) return;
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxBus);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  private throttled(key: 'shot' | 'hit' | 'kill', minGapMs: number, now: number): boolean {
    const last = key === 'shot' ? this.lastShot : key === 'hit' ? this.lastHit : this.lastKill;
    if (now - last < minGapMs) return true;
    if (key === 'shot') this.lastShot = now;
    else if (key === 'hit') this.lastHit = now;
    else this.lastKill = now;
    return false;
  }

  // -------------------------------------------------------------------------
  // SFX
  // -------------------------------------------------------------------------

  click(): void {
    this.init();
    this.tone(720, 0.06, 'square', 0.12);
  }

  shot(damageType: DamageType): void {
    this.init();
    const now = performance.now();
    if (this.throttled('shot', 45, now)) return;
    switch (damageType) {
      case 'physical':
        this.tone(480, 0.08, 'triangle', 0.16, 240);
        break;
      case 'magic':
        this.tone(320, 0.16, 'sine', 0.16, 640);
        break;
      case 'fire':
        this.noise(0.14, 0.14, 1200);
        this.tone(180, 0.12, 'sawtooth', 0.1, 90);
        break;
      case 'frost':
        this.tone(980, 0.12, 'sine', 0.12, 1240);
        break;
      case 'poison':
        this.tone(220, 0.1, 'square', 0.1, 160);
        break;
    }
  }

  hit(): void {
    const now = performance.now();
    if (this.throttled('hit', 70, now)) return;
    this.tone(190, 0.05, 'sine', 0.07, 140);
  }

  kill(): void {
    const now = performance.now();
    if (this.throttled('kill', 55, now)) return;
    this.tone(520, 0.07, 'triangle', 0.12, 780);
  }

  leak(): void {
    this.init();
    this.noise(0.3, 0.2, 500);
    this.tone(140, 0.3, 'sawtooth', 0.16, 70);
  }

  waveStart(boss: boolean): void {
    this.init();
    if (boss) {
      this.tone(90, 0.7, 'sawtooth', 0.22, 65);
      this.tone(90, 0.7, 'sawtooth', 0.22, 65, 0.35);
      this.noise(0.5, 0.12, 300, 0.1);
    } else {
      this.tone(330, 0.12, 'triangle', 0.14);
      this.tone(440, 0.12, 'triangle', 0.14, undefined, 0.12);
      this.tone(550, 0.16, 'triangle', 0.16, undefined, 0.24);
    }
  }

  ability(): void {
    this.init();
    this.tone(400, 0.2, 'sine', 0.16, 800);
    this.noise(0.2, 0.1, 2000);
  }

  victory(): void {
    this.init();
    const notes = [392, 494, 587, 784];
    notes.forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.16, undefined, i * 0.18));
  }

  defeat(): void {
    this.init();
    const notes = [392, 311, 262, 196];
    notes.forEach((f, i) => this.tone(f, 0.35, 'sine', 0.15, f * 0.9, i * 0.22));
  }

  // -------------------------------------------------------------------------
  // Ambient music bed (procedural pad + sparse melody)
  // -------------------------------------------------------------------------

  startMusic(): void {
    this.init();
    // A-m4: musicRunning is a load-bearing re-entry guard (see field docs) —
    // repeated menu entries must not schedule duplicate music loops.
    if (!this.ctx || this.musicRunning) return;
    this.musicRunning = true;
    this.nextBarTime = this.ctx.currentTime + 0.1;
    this.barIndex = 0;
    this.musicTimer = window.setInterval(() => this.scheduleBars(), 200);
  }

  private scheduleBars(): void {
    if (!this.ctx || !this.musicBus || !this.musicRunning) return;
    const lookahead = this.ctx.currentTime + 0.6;
    const chords = [
      [220, 261.6, 329.6], // Am
      [174.6, 220, 261.6], // F
      [261.6, 329.6, 392], // C
      [196, 246.9, 293.7], // G
    ];
    while (this.nextBarTime < lookahead) {
      const chord = chords[this.barIndex % chords.length];
      const barDur = 2.2;
      for (const freq of chord) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const t = this.nextBarTime;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.05, t + 0.5);
        g.gain.linearRampToValueAtTime(0.0001, t + barDur);
        osc.connect(g);
        g.connect(this.musicBus);
        osc.start(t);
        osc.stop(t + barDur + 0.1);
      }
      // Sparse melody note.
      if (this.barIndex % 2 === 0) {
        const melody = [523.25, 587.33, 659.25, 783.99, 880];
        const freq = melody[(this.barIndex / 2) % melody.length | 0];
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        const t = this.nextBarTime + 0.4;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.04, t + 0.08);
        g.gain.linearRampToValueAtTime(0.0001, t + 0.6);
        osc.connect(g);
        g.connect(this.musicBus);
        osc.start(t);
        osc.stop(t + 0.7);
      }
      this.nextBarTime += barDur;
      this.barIndex++;
    }
  }
}