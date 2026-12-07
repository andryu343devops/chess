export type SoundKind = 'move' | 'capture' | 'castle' | 'check' | 'gameOver' | 'click';

const MUTE_STORAGE_KEY = 'chess.muted.v1';

class SoundManager {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_STORAGE_KEY) === 'true';
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(value: boolean): void {
    this.muted = value;
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, String(value));
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    startOffset = 0,
    freqEnd?: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  public play(kind: SoundKind): void {
    if (this.muted) return;

    switch (kind) {
      case 'move':
        this.tone(240, 0.065, 'triangle', 0.14, 0, 140);
        break;
      case 'capture':
        this.tone(320, 0.055, 'sawtooth', 0.11, 0, 110);
        this.tone(180, 0.08, 'triangle', 0.13, 0.02, 85);
        break;
      case 'castle':
        this.tone(240, 0.06, 'triangle', 0.12, 0, 150);
        this.tone(290, 0.065, 'triangle', 0.13, 0.075, 175);
        break;
      case 'check':
        this.tone(540, 0.09, 'sine', 0.14, 0, 420);
        this.tone(680, 0.12, 'triangle', 0.12, 0.05, 520);
        break;
      case 'gameOver':
        this.tone(392, 0.14, 'triangle', 0.12, 0);
        this.tone(523.25, 0.18, 'triangle', 0.12, 0.11);
        this.tone(659.25, 0.26, 'sine', 0.13, 0.23);
        break;
      case 'click':
        this.tone(420, 0.035, 'sine', 0.06, 0, 300);
        break;
    }
  }
}

export const soundManager = new SoundManager();
