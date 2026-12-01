import type { Lang } from '../types.ts';
import { speechLang } from './i18n.ts';

type Settings = { sound: boolean; voice: boolean; volume: number; haptics?: boolean; language?: Lang };

type AudioSessionLike = { type?: string };

class CoachAudio {
  private ctx: AudioContext | null = null;
  private settings: Settings = { sound: true, voice: false, volume: 0.8, haptics: true };

  configure(patch: Partial<Settings>) {
    this.settings = { ...this.settings, ...patch };
  }

  /**
   * iOS treats Web Audio as ambient audio by default, so the Ring/Silent
   * switch mutes every tone while timers still run. Opting into the playback
   * session (Safari 16.4+) keeps bells audible in silent mode, like media.
   */
  setSession(type: 'playback' | 'play-and-record') {
    try {
      const session = (navigator as Navigator & { audioSession?: AudioSessionLike }).audioSession;
      if (session && session.type !== type) session.type = type;
    } catch {
      /* older iOS: the silent switch will still mute Web Audio */
    }
  }

  private playbackSession() {
    this.setSession('playback');
  }

  /** Resume an existing context without creating one on every tap. */
  resume() {
    this.playbackSession();
    const ctx = this.ctx;
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') {
      void ctx.resume().catch(() => undefined);
    }
  }

  /** Must be called from a user gesture (start / resume) on iOS. */
  unlock() {
    this.playbackSession();
    const ctx = this.ensure();
    if (ctx) {
      this.playbackSession();
      if (ctx.state !== 'running') void ctx.resume().catch(() => undefined);
    }
    if (this.settings.voice && 'speechSynthesis' in window) {
      // Warm up the speech engine so the first real cue is not swallowed.
      try {
        const u = new SpeechSynthesisUtterance(' ');
        u.volume = 0;
        window.speechSynthesis.speak(u);
      } catch {
        /* ignore */
      }
    }
  }

  /** Plays a bell regardless of the saved sound preference, for the sound check. */
  audition() {
    this.unlock();
    this.bellStrike(0.5, 0);
  }

  private ensure(): AudioContext | null {
    try {
      if (!this.ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return null;
        this.ctx = new Ctor();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private tone(freq: number, duration: number, type: OscillatorType, level: number, delay = 0) {
    this.playbackSession();
    const ctx = this.ensure();
    if (!ctx) return;
    if (ctx.state !== 'running') void ctx.resume().catch(() => undefined);
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level * this.settings.volume), start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  /**
   * A struck gym bell: a hard metal transient followed by inharmonic, slowly
   * decaying partials. A boxing bell is not a chime — it clangs and rings out,
   * so the partials sit at bell ratios (1, 2.04, 2.76, 4.07, 5.43, 8.1) rather
   * than in a musical chord.
   */
  private bellStrike(level = 0.5, delay = 0, ring = 1) {
    this.playbackSession();
    const ctx = this.ensure();
    if (!ctx) return;
    if (ctx.state !== 'running') void ctx.resume().catch(() => undefined);
    const start = ctx.currentTime + delay;
    const volume = this.settings.volume;

    // The strike: a filtered noise click. Without it a bell sounds like a synth.
    const strikeLen = 0.028;
    const buffer = ctx.createBuffer(1, Math.max(1, Math.ceil(ctx.sampleRate * strikeLen)), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) {
      const fade = 1 - i / data.length;
      data[i] = (Math.random() * 2 - 1) * fade * fade * fade;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(2600, start);
    band.Q.setValueAtTime(0.9, start);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(Math.max(0.0002, level * 0.3 * volume), start);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, start + strikeLen);
    noise.connect(band).connect(noiseGain).connect(ctx.destination);
    noise.start(start);

    const base = 1180;
    const partials: Array<[ratio: number, amp: number, decay: number]> = [
      [1, 1, 2.1],
      [2.04, 0.6, 1.7],
      [2.76, 0.46, 1.25],
      [4.07, 0.32, 0.85],
      [5.43, 0.22, 0.55],
      [8.1, 0.13, 0.32],
    ];
    for (const [ratio, amp, decay] of partials) {
      const freq = base * ratio;
      if (freq > ctx.sampleRate / 2 - 400) continue;
      const duration = decay * ring;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level * amp * volume * 0.5), start + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.05);
    }

    // A slightly detuned twin of the fundamental makes the ring beat, the way
    // a real bell does while it settles.
    const twin = ctx.createOscillator();
    const twinGain = ctx.createGain();
    twin.type = 'sine';
    twin.frequency.setValueAtTime(base * 1.004, start);
    twinGain.gain.setValueAtTime(0.0001, start);
    twinGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level * 0.16 * volume), start + 0.006);
    twinGain.gain.exponentialRampToValueAtTime(0.0001, start + 1.9 * ring);
    twin.connect(twinGain).connect(ctx.destination);
    twin.start(start);
    twin.stop(start + 1.9 * ring + 0.05);
  }

  /** Time in the gym: the bell rings three times. */
  bell() {
    if (!this.settings.sound) return;
    this.bellStrike(0.52, 0);
    this.bellStrike(0.48, 0.34);
    this.bellStrike(0.44, 0.68);
  }

  roundStart() {
    if (!this.settings.sound) return;
    this.bell();
  }

  rest() {
    if (!this.settings.sound) return;
    this.bellStrike(0.4, 0, 0.85);
  }

  warning() {
    if (!this.settings.sound) return;
    this.tone(1320, 0.09, 'square', 0.16, 0);
    this.tone(1320, 0.09, 'square', 0.16, 0.14);
  }

  tick() {
    if (!this.settings.sound) return;
    this.tone(880, 0.04, 'triangle', 0.1, 0);
  }

  /** A dull thud for a pad landing or a slip that came too late. */
  impact() {
    if (!this.settings.sound) return;
    this.tone(120, 0.28, 'sine', 0.6, 0);
    this.tone(70, 0.34, 'triangle', 0.45, 0.01);
    this.tone(240, 0.08, 'square', 0.12, 0);
  }

  /** Short clean click when a pad target is struck correctly. */
  padHit() {
    if (!this.settings.sound) return;
    this.tone(880, 0.06, 'triangle', 0.22, 0);
    this.tone(1320, 0.05, 'sine', 0.12, 0.01);
  }

  /** A clean clock tick for the 3–2–1 before a round. */
  countdown(step: number) {
    if (!this.settings.sound) return;
    const freq = step <= 1 ? 1046 : 784;
    this.tone(freq, 0.07, 'sine', 0.34, 0);
    this.tone(freq / 2, 0.05, 'triangle', 0.12, 0.008);
  }

  /** One clear bell the moment the round actually starts. */
  startBell() {
    if (!this.settings.sound) return;
    this.bellStrike(0.62, 0);
  }

  /** End-of-session fanfare with a little confetti shimmer. */
  complete() {
    if (!this.settings.sound) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, index) => {
      const at = index * 0.1;
      this.tone(freq, 0.3, 'triangle', 0.26, at);
      this.tone(freq * 2, 0.2, 'sine', 0.08, at + 0.015);
    });
    this.bellStrike(0.4, 0.44);
    [1568, 2093, 2637].forEach((freq, index) => {
      this.tone(freq, 0.45, 'sine', 0.055, 0.48 + index * 0.06);
    });
  }

  speak(text: string, interrupt = true) {
    if (!this.settings.voice || !('speechSynthesis' in window)) return;
    this.playbackSession();
    try {
      if (interrupt) window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      // The coach should be pronounced in the language the app is set to.
      utterance.lang = speechLang(this.settings.language ?? 'en');
      utterance.rate = 1.02;
      utterance.pitch = 1;
      utterance.volume = Math.min(1, this.settings.volume + 0.15);
      window.speechSynthesis.speak(utterance);
    } catch {
      /* speech is a bonus, never a requirement */
    }
  }

  stopSpeech() {
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        /* ignore */
      }
    }
  }

  haptic(pattern: number | number[]) {
    if (!this.settings.haptics) return;
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(pattern);
      } catch {
        /* ignore */
      }
    }
  }
}

export const coachAudio = new CoachAudio();

if (typeof window !== 'undefined') {
  // Any tap can revive a context that iOS suspended after backgrounding,
  // a phone call or the lock screen.
  window.addEventListener('pointerdown', () => coachAudio.resume(), { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') coachAudio.resume();
  });
}
