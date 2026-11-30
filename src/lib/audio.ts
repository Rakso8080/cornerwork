type Settings = { sound: boolean; voice: boolean; volume: number; haptics?: boolean };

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
    this.strike(0.5, 0);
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

  /** Professional-sounding ring: two struck partials with a short attack. */
  private strike(level = 0.5, delay = 0) {
    this.tone(1046, 0.45, 'sine', level, delay);
    this.tone(1568, 0.3, 'sine', level * 0.45, delay);
    this.tone(784, 0.6, 'sine', level * 0.35, delay);
  }

  bell() {
    if (!this.settings.sound) return;
    this.strike(0.5, 0);
    this.strike(0.42, 0.22);
  }

  roundStart() {
    if (!this.settings.sound) return;
    this.bell();
  }

  rest() {
    if (!this.settings.sound) return;
    this.strike(0.36, 0);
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
    this.strike(0.62, 0);
    this.tone(2093, 0.18, 'sine', 0.12, 0.02);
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
    this.strike(0.4, 0.44);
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
