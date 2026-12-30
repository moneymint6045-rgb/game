class CarromAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastClackAt = 0;
  private lastRailAt = 0;
  private noiseBuffer: AudioBuffer | null = null;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * 0.08);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleRate * 0.015));
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  /** Crisp hardwood coin-to-coin or striker-to-coin clack */
  public playClack(intensity: number, isHeavy = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastClackAt < 0.018) return;
    this.lastClackAt = now;

    const gainVal = Math.min(0.45, Math.max(0.03, intensity * 0.42));

    // Short wood transient noise burst
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(isHeavy ? 1550 : 2150 + Math.random() * 350, now);
      filter.Q.setValueAtTime(3.2, now);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(gainVal, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.042);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);
    }

    // Woody pitched knock body
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const baseFreq = isHeavy ? 420 + Math.random() * 60 : 690 + Math.random() * 140;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.48, now + 0.038);

    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(gainVal * 0.55, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    osc.connect(oGain);
    oGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  /** Lower hollow thud on hardwood frame rail rebound */
  public playRail(intensity: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastRailAt < 0.03) return;
    this.lastRailAt = now;

    const gainVal = Math.min(0.32, Math.max(0.025, intensity * 0.3));

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(175 + Math.random() * 25, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.085);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  /** Striker flick launch impulse */
  public playFlick(power: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const gainVal = 0.08 + power * 0.16;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280 + power * 180, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.075);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  /** Satisfying wooden drop into net pocket */
  public playPocket(isQueen = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const notes = isQueen ? [330, 440, 554.37, 659.25] : [260, 195];
    notes.forEach((freq, i) => {
      const start = now + i * (isQueen ? 0.055 : 0.05);
      const osc = ctx.createOscillator();
      osc.type = isQueen ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);
      if (!isQueen) {
        osc.frequency.exponentialRampToValueAtTime(freq * 0.65, start + 0.11);
      }

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(isQueen ? 0.16 : 0.22, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, start + (isQueen ? 0.28 : 0.14));

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + (isQueen ? 0.3 : 0.16));
    });
  }

  /** Subtle warm chime when Queen is successfully covered */
  public playQueenCover(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const start = now + idx * 0.065;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.38);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.4);
    });
  }

  /** Low muted wooden thump for foul */
  public playFoul(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [165, 130].forEach((freq, i) => {
      const start = now + i * 0.11;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, start);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, start);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.09, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.16);
    });
  }

  /** Celebratory match victory chord */
  public playVictory(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [392.0, 493.88, 587.33, 783.99].forEach((freq, idx) => {
      const start = now + idx * 0.09;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.15, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.58);
    });
  }
}

export const carromAudio = new CarromAudio();
