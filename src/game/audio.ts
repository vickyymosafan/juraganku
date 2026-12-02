const AUDIO_PREFS_KEY = 'juragan_kawasan_3d_audio_prefs_v1';

interface AudioPrefs {
  musicEnabled: boolean;
  musicVolume: number;
}

function loadAudioPrefs(): AudioPrefs {
  try {
    const raw = localStorage.getItem(AUDIO_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AudioPrefs>;
      return {
        musicEnabled: typeof parsed.musicEnabled === 'boolean' ? parsed.musicEnabled : true,
        musicVolume:
          typeof parsed.musicVolume === 'number' && Number.isFinite(parsed.musicVolume)
            ? Math.max(0, Math.min(1, parsed.musicVolume))
            : 0.45,
      };
    }
  } catch {
    // Ignore storage errors
  }
  return { musicEnabled: true, musicVolume: 0.45 };
}

function saveAudioPrefs(prefs: AudioPrefs) {
  try {
    localStorage.setItem(AUDIO_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota errors
  }
}

let sharedCtx: AudioContext | null = null;

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedCtx) {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AC) {
      sharedCtx = new AC();
    }
  }
  if (sharedCtx && sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

class SoundEngine {
  public enabled = true;

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainVal = 0.08,
    delay = 0,
    slideTo?: number,
  ) {
    if (!this.enabled) return;
    const ctx = getSharedAudioContext();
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
    this.playTone(540, 0.05, 'sine', 0.045, 0, 680);
  }

  public coin() {
    this.playTone(988, 0.08, 'triangle', 0.055, 0);
    this.playTone(1318, 0.14, 'triangle', 0.06, 0.055);
  }

  public cashRegister() {
    this.playTone(880, 0.06, 'sine', 0.06, 0);
    this.playTone(1174, 0.08, 'triangle', 0.065, 0.05);
    this.playTone(1760, 0.18, 'sine', 0.07, 0.11);
  }

  public build() {
    this.playTone(220, 0.09, 'triangle', 0.055, 0, 320);
    this.playTone(330, 0.1, 'triangle', 0.065, 0.08, 490);
    this.playTone(523, 0.22, 'triangle', 0.075, 0.16, 659);
  }

  public levelUp() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.18, 'triangle', 0.07, idx * 0.085);
    });
  }

  public alert() {
    this.playTone(440, 0.1, 'sine', 0.055, 0);
    this.playTone(587, 0.14, 'sine', 0.055, 0.1);
  }

  public error() {
    this.playTone(230, 0.14, 'triangle', 0.05, 0, 170);
  }

  public buildTick() {
    this.playTone(170, 0.045, 'triangle', 0.045, 0, 115);
    this.playTone(340, 0.035, 'sine', 0.028, 0.018, 260);
  }

  public shutterOpen() {
    const freqs = [240, 310, 390, 480, 590];
    freqs.forEach((f, idx) => {
      this.playTone(f, 0.09, 'triangle', 0.04, idx * 0.09, f + 55);
    });
  }

  public grandReveal() {
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.24, 'triangle', 0.068, idx * 0.075);
    });
  }
}

/**
 * Cozy Procedural Nusantara Acoustic / Lo-Fi Background Music Engine.
 * Synthesizes warm Rhodes-style major-7th chords, gentle bass pulse, and sparse
 * Nusantara pentatonic kalimba plucks via Web Audio API (zero external MP3 assets,
 * zero network failures, autoplay-policy compliant, pauses cleanly when hidden).
 */
class CozyMusicEngine {
  private prefs: AudioPrefs = loadAudioPrefs();
  private masterGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private timerId = 0;
  private stepIndex = 0;
  private paused = false;
  private userUnlocked = false;
  private autoStartArmed = false;

  // 4-bar cozy progression (Cmaj7 -> Am9 -> Fmaj7 -> G6), 8 eighth-note steps per bar = 32 steps
  private readonly chords: number[][] = [
    [261.63, 329.63, 392.0, 493.88], // Cmaj7
    [220.0, 261.63, 329.63, 493.88], // Am9
    [174.61, 261.63, 329.63, 440.0], // Fmaj7
    [196.0, 293.66, 329.63, 493.88], // G6
  ];

  private readonly bassNotes: number[] = [130.81, 110.0, 87.31, 98.0]; // C3, A2, F2, G2

  // Sparse, breathing Nusantara pentatonic melody (0 = rest) across 32 eighth-note steps
  private readonly melodyA: number[] = [
    523.25, 0, 659.25, 783.99, 0, 659.25, 587.33, 0,
    523.25, 0, 440.0, 523.25, 0, 659.25, 0, 0,
    587.33, 0, 659.25, 880.0, 0, 783.99, 659.25, 0,
    587.33, 0, 659.25, 523.25, 0, 392.0, 0, 0,
  ];

  private readonly melodyB: number[] = [
    659.25, 0, 783.99, 880.0, 0, 783.99, 659.25, 0,
    587.33, 0, 523.25, 659.25, 0, 523.25, 0, 0,
    440.0, 0, 523.25, 659.25, 0, 783.99, 659.25, 0,
    587.33, 0, 523.25, 587.33, 0, 523.25, 0, 0,
  ];

  private cycleCount = 0;

  public get enabled(): boolean {
    return this.prefs.musicEnabled;
  }

  public get volume(): number {
    return this.prefs.musicVolume;
  }

  public armAutoStart() {
    if (this.autoStartArmed || typeof window === 'undefined') return;
    this.autoStartArmed = true;
    const unlock = () => {
      this.userUnlocked = true;
      if (this.prefs.musicEnabled && !this.paused) {
        this.startLoop();
      }
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  public toggle(): boolean {
    this.userUnlocked = true;
    this.prefs.musicEnabled = !this.prefs.musicEnabled;
    saveAudioPrefs(this.prefs);
    if (this.prefs.musicEnabled && !this.paused) {
      this.startLoop();
    } else {
      this.stopLoop();
    }
    return this.prefs.musicEnabled;
  }

  public setVolume(vol: number) {
    this.prefs.musicVolume = Math.max(0, Math.min(1, vol));
    saveAudioPrefs(this.prefs);
    this.syncMasterGain();
  }

  public setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) {
      this.stopLoop();
    } else if (this.prefs.musicEnabled && this.userUnlocked) {
      this.startLoop();
    }
  }

  private ensureGraph(): AudioContext | null {
    const ctx = getSharedAudioContext();
    if (!ctx) return null;
    if (!this.masterGain || !this.filter) {
      this.filter = ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.filter.frequency.value = 1750;
      this.filter.Q.value = 0.7;

      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = this.prefs.musicVolume * 0.24;

      this.filter.connect(this.masterGain);
      this.masterGain.connect(ctx.destination);
    }
    return ctx;
  }

  private syncMasterGain() {
    if (!this.masterGain || !sharedCtx) return;
    const target = this.prefs.musicEnabled && !this.paused ? this.prefs.musicVolume * 0.24 : 0.0001;
    this.masterGain.gain.setTargetAtTime(target, sharedCtx.currentTime, 0.08);
  }

  private startLoop() {
    if (this.timerId) {
      this.syncMasterGain();
      return;
    }
    const ctx = this.ensureGraph();
    if (!ctx) return;
    this.syncMasterGain();
    this.playStep();
    // 76 BPM -> eighth note = ~395ms
    this.timerId = window.setInterval(() => {
      if (!this.prefs.musicEnabled || this.paused) {
        this.stopLoop();
        return;
      }
      this.playStep();
    }, 395);
  }

  private stopLoop() {
    if (this.timerId) {
      window.clearInterval(this.timerId);
      this.timerId = 0;
    }
    this.syncMasterGain();
  }

  private playStep() {
    const ctx = this.ensureGraph();
    if (!ctx || !this.filter || ctx.state !== 'running') return;
    const now = ctx.currentTime + 0.015;
    const step = this.stepIndex % 32;
    const bar = Math.floor(step / 8);
    const beatInBar = step % 8;

    // 1. Warm Rhodes-like chord pad on bar start (beat 0)
    if (beatInBar === 0) {
      const chord = this.chords[bar];
      for (const freq of chord) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.09, now + 0.22);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 3.05);
        osc.connect(g);
        g.connect(this.filter);
        osc.start(now);
        osc.stop(now + 3.15);
      }
    }

    // 2. Soft acoustic bass pulse on beat 0 & beat 4
    if (beatInBar === 0 || beatInBar === 4) {
      const bassFreq = this.bassNotes[bar];
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(bassFreq, now);
      const amp = beatInBar === 0 ? 0.16 : 0.1;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(amp, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
      osc.connect(g);
      g.connect(this.filter);
      osc.start(now);
      osc.stop(now + 1.15);
    }

    // 3. Gentle Nusantara pentatonic kalimba pluck
    const melody = this.cycleCount % 2 === 0 ? this.melodyA : this.melodyB;
    const note = melody[step];
    if (note > 0) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.12, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);
      osc.connect(g);
      g.connect(this.filter);
      osc.start(now);
      osc.stop(now + 0.72);
    }

    this.stepIndex++;
    if (this.stepIndex % 32 === 0) {
      this.cycleCount++;
    }
  }

  public dispose() {
    this.stopLoop();
  }
}

export const sfx = new SoundEngine();
export const bgm = new CozyMusicEngine();
