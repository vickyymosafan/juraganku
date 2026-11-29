class SoundEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainVal = 0.08,
    delay = 0,
    slideTo?: number
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public click() {
    this.playTone(540, 0.05, 'sine', 0.05, 0, 680);
  }

  public coin() {
    this.playTone(988, 0.08, 'triangle', 0.06, 0);
    this.playTone(1318, 0.14, 'triangle', 0.065, 0.055);
  }

  public cashRegister() {
    this.playTone(880, 0.06, 'sine', 0.07, 0);
    this.playTone(1174, 0.08, 'triangle', 0.07, 0.05);
    this.playTone(1760, 0.18, 'sine', 0.075, 0.11);
  }

  public build() {
    this.playTone(220, 0.09, 'square', 0.05, 0, 320);
    this.playTone(330, 0.1, 'triangle', 0.07, 0.08, 490);
    this.playTone(523, 0.22, 'triangle', 0.08, 0.16, 659);
  }

  public levelUp() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.18, 'triangle', 0.08, idx * 0.085);
    });
  }

  public alert() {
    this.playTone(440, 0.1, 'sine', 0.06, 0);
    this.playTone(587, 0.14, 'sine', 0.06, 0.1);
  }

  public error() {
    this.playTone(230, 0.14, 'sawtooth', 0.045, 0, 170);
  }
}

export const sfx = new SoundEngine();
