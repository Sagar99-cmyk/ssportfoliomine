/**
 * Synthesized natural Web Audio API sound effects for physical office interactions.
 * Zero external MP3/WAV fetches required; respects user mute toggle strictly.
 */
class OfficeSoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = false;
  private ambienceGain: GainNode | null = null;
  private ambienceSource: AudioBufferSourceNode | null = null;

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    if (next) {
      this.startAmbience();
    } else {
      this.stopAmbience();
    }
  }

  public startAmbience(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.ambienceSource) return;

    try {
      // Soft filtered airflow / quiet daylight studio room tone (very subtle: gain 0.018)
      const bufferSize = ctx.sampleRate * 3;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let lastOut = 0.0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 0.8;
      }

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 340;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.018, ctx.currentTime + 1.2);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start();

      this.ambienceSource = src;
      this.ambienceGain = gain;
    } catch {
      // AudioContext blocked until gesture
    }
  }

  public stopAmbience(): void {
    if (this.ambienceGain && this.ctx) {
      try {
        this.ambienceGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.12);
      } catch {}
    }
    if (this.ambienceSource) {
      const s = this.ambienceSource;
      this.ambienceSource = null;
      this.ambienceGain = null;
      setTimeout(() => {
        try {
          s.stop();
          s.disconnect();
        } catch {}
      }, 250);
    }
  }

  public playLaptopOpen(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Aluminum latch click + calm OS wake chord
    this.triggerTone(ctx, 210, 'triangle', 0.06, 0.05, now);
    this.triggerTone(ctx, 523.25, 'sine', 0.045, 0.25, now + 0.08);
    this.triggerTone(ctx, 659.25, 'sine', 0.035, 0.32, now + 0.14);
  }

  public playPhoneWake(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.triggerTone(ctx, 784, 'sine', 0.05, 0.14, now);
    this.triggerTone(ctx, 1046.5, 'sine', 0.04, 0.22, now + 0.07);
  }

  public playPageTurn(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    try {
      const len = Math.floor(ctx.sampleRate * 0.28);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1500, now);
      filter.Q.setValueAtTime(1.4, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.09, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now);
    } catch {}
  }

  public playKeyboardTap(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const pitch = 280 + Math.random() * 80;
    this.triggerTone(ctx, pitch, 'triangle', 0.03, 0.045, ctx.currentTime);
  }

  public playSwitchClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.triggerTone(ctx, 420, 'square', 0.025, 0.035, ctx.currentTime);
  }

  public playWoodDrop(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.triggerTone(ctx, 135, 'triangle', 0.065, 0.065, now);
    this.triggerTone(ctx, 95, 'sine', 0.045, 0.09, now + 0.02);
  }

  private triggerTone(
    ctx: AudioContext,
    freq: number,
    type: OscillatorType,
    peakGain: number,
    duration: number,
    startTime: number
  ) {
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, startTime);
      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.02);
    } catch {}
  }
}

export const officeAudio = new OfficeSoundEngine();
