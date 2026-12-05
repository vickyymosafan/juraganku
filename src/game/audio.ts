const AUDIO_PREFS_KEY = 'juragan_kawasan_3d_audio_prefs_v1';

export type DialoguePersona = 'player' | 'customer' | 'npc' | 'pengamen' | 'narrator';

export interface AudioPrefs {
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

export function getAudioPrefs(): AudioPrefs {
  return loadAudioPrefs();
}

let sharedCtx: AudioContext | null = null;
let sharedCtxCtor: unknown = null;

export function getSharedAudioContext(): AudioContext | null {
  try {
    const host =
      typeof window !== 'undefined'
        ? window
        : typeof globalThis !== 'undefined'
          ? globalThis
          : undefined;
    if (!host) return null;

    const hostObj = host as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const AC = hostObj.AudioContext || hostObj.webkitAudioContext;
    if (!AC) {
      sharedCtx = null;
      sharedCtxCtor = null;
      return null;
    }

    if (!sharedCtx || sharedCtxCtor !== AC || (sharedCtx as { state?: string }).state === 'closed') {
      sharedCtx = new AC();
      sharedCtxCtor = AC;
    }
    if (sharedCtx && sharedCtx.state === 'suspended' && typeof sharedCtx.resume === 'function') {
      sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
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
    if (!ctx || typeof ctx.createOscillator !== 'function' || typeof ctx.createGain !== 'function') {
      return;
    }
    try {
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
    } catch {
      // Safe fallback on restricted audio contexts
    }
  }

  private playNoiseBurst(
    duration: number,
    filterFreq: number,
    q: number,
    gainVal: number,
    delay = 0,
    filterType: BiquadFilterType = 'bandpass',
  ) {
    if (!this.enabled) return;
    const ctx = getSharedAudioContext();
    if (
      !ctx ||
      typeof ctx.createBuffer !== 'function' ||
      typeof ctx.createBufferSource !== 'function' ||
      typeof ctx.createGain !== 'function'
    ) {
      return;
    }
    try {
      const sampleRate = ctx.sampleRate || 44100;
      const frameCount = Math.max(1, Math.floor(sampleRate * duration));
      const buffer = ctx.createBuffer(1, frameCount, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < frameCount; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const now = ctx.currentTime + delay;
      const source = ctx.createBufferSource();
      source.buffer = buffer;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainVal, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      if (typeof ctx.createBiquadFilter === 'function') {
        const filter = ctx.createBiquadFilter();
        filter.type = filterType;
        filter.frequency.setValueAtTime(filterFreq, now);
        filter.Q.setValueAtTime(q, now);
        source.connect(filter);
        filter.connect(gain);
      } else {
        source.connect(gain);
      }

      gain.connect(ctx.destination);
      source.start(now);
      source.stop(now + duration + 0.02);
    } catch {
      // Safe fallback when noise synthesis is unsupported
    }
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

  public playCashRegister() {
    this.cashRegister();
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

  public playKlakson(variant: 'car' | 'motor' = 'car') {
    if (variant === 'motor') {
      // Crisp Indonesian scooter beep-beep
      this.playTone(580, 0.065, 'triangle', 0.048, 0, 610);
      this.playTone(620, 0.065, 'sine', 0.032, 0, 640);
      this.playTone(580, 0.08, 'triangle', 0.052, 0.105, 615);
      this.playTone(620, 0.08, 'sine', 0.035, 0.105, 645);
      return;
    }
    // Dual-tone friendly car horn (tin-tin!)
    this.playTone(370, 0.1, 'sawtooth', 0.032, 0, 366);
    this.playTone(466, 0.1, 'triangle', 0.042, 0, 462);
    this.playTone(370, 0.14, 'sawtooth', 0.036, 0.145, 365);
    this.playTone(466, 0.14, 'triangle', 0.046, 0.145, 460);
  }

  public playPengamenStrum() {
    // Nusantara acoustic guitar / ukulele chord arpeggio + gentle cajon tap
    this.playTone(115, 0.07, 'sine', 0.055, 0, 72);
    const downChord = [196.0, 246.94, 293.66, 392.0, 493.88];
    downChord.forEach((freq, idx) => {
      this.playTone(freq, 0.24, 'triangle', 0.042, idx * 0.026);
    });
    this.playTone(130, 0.06, 'sine', 0.045, 0.24, 82);
    const upChord = [493.88, 392.0, 329.63];
    upChord.forEach((freq, idx) => {
      this.playTone(freq, 0.2, 'triangle', 0.036, 0.25 + idx * 0.024);
    });
  }

  public playCooking() {
    // Sizzling oil/pan + kettle bubbles
    this.playNoiseBurst(0.22, 2600, 1.2, 0.042, 0, 'bandpass');
    this.playNoiseBurst(0.18, 3200, 1.4, 0.03, 0.14, 'highpass');
    this.playTone(310, 0.07, 'sine', 0.035, 0.03, 460);
    this.playTone(420, 0.08, 'sine', 0.032, 0.12, 580);
  }

  public playBargain() {
    // Playful conversational inflection for tawar-menawar
    this.playTone(440, 0.075, 'triangle', 0.048, 0, 523.25);
    this.playTone(587.33, 0.095, 'triangle', 0.048, 0.095, 493.88);
  }

  public playDialoguePop(persona: DialoguePersona = 'customer') {
    switch (persona) {
      case 'player':
        this.playTone(540, 0.055, 'sine', 0.038, 0, 780);
        this.playTone(760, 0.06, 'triangle', 0.028, 0.045, 860);
        return;
      case 'npc':
        this.playTone(392, 0.065, 'triangle', 0.04, 0, 494);
        this.playTone(523.25, 0.075, 'sine', 0.03, 0.05);
        return;
      case 'pengamen':
        this.playTone(293.66, 0.12, 'triangle', 0.038, 0);
        this.playTone(392.0, 0.14, 'triangle', 0.035, 0.032);
        this.playTone(493.88, 0.16, 'triangle', 0.032, 0.064);
        return;
      case 'narrator':
        this.playTone(440, 0.07, 'sine', 0.034, 0, 523.25);
        this.playTone(659.25, 0.1, 'sine', 0.028, 0.06);
        return;
      case 'customer':
      default:
        this.playTone(480, 0.048, 'sine', 0.036, 0, 720);
        this.playTone(660, 0.055, 'triangle', 0.026, 0.042);
    }
  }

  public playHappyReaction() {
    this.playTone(659.25, 0.075, 'triangle', 0.048, 0);
    this.playTone(880, 0.09, 'triangle', 0.052, 0.055);
    this.playTone(1108.73, 0.14, 'sine', 0.046, 0.115);
  }

  public playRejectReaction() {
    this.playTone(349.23, 0.085, 'triangle', 0.042, 0, 311.13);
    this.playTone(293.66, 0.12, 'sine', 0.038, 0.08, 246.94);
  }

  public playFarewell() {
    this.playTone(587.33, 0.065, 'sine', 0.036, 0);
    this.playTone(493.88, 0.095, 'sine', 0.032, 0.055, 440);
  }

  public playDramaAlert() {
    this.playTone(523.25, 0.08, 'triangle', 0.048, 0);
    this.playTone(659.25, 0.08, 'triangle', 0.048, 0.075);
    this.playTone(783.99, 0.14, 'sine', 0.052, 0.15);
  }

  public playKasbonNote() {
    // Pen scribble on kasbon ledger + gentle reminder chime
    this.playNoiseBurst(0.055, 2200, 2.0, 0.024, 0, 'bandpass');
    this.playTone(659.25, 0.08, 'triangle', 0.045, 0.03);
    this.playTone(880, 0.13, 'sine', 0.048, 0.095);
  }

  /** Blueprint Map 1 v1.1: Grounded 06:00 morning wake-up ambience (alarm + rooster + passing motorbike) */
  public playMorningWakeupAmbience() {
    // Soft bedside alarm beep-beep
    this.playTone(880, 0.09, 'sine', 0.036, 0.0);
    this.playTone(880, 0.09, 'sine', 0.036, 0.15);
    // Distant village rooster crow contour
    this.playTone(540, 0.14, 'triangle', 0.026, 0.55, 760);
    this.playTone(780, 0.24, 'triangle', 0.028, 0.72, 620);
    // Faint passing morning motorbike outside window
    this.playNoiseBurst(0.45, 260, 1.8, 0.018, 0.95, 'bandpass');
  }

  /** Blueprint Map 1 v1.1: Signature mobile vendor attention bell ("Ting! Ting!") */
  public playVendorBell() {
    this.playTone(1640, 0.24, 'sine', 0.065, 0);
    this.playTone(2460, 0.18, 'triangle', 0.042, 0);
    this.playTone(1640, 0.28, 'sine', 0.06, 0.15);
    this.playTone(2460, 0.2, 'triangle', 0.038, 0.15);
  }

  /** Blueprint Map 1 v1.1: Cart wheel cadence SFX varying subtly by road surface */
  public playCartWheelStep(surface: 'asphalt' | 'paving') {
    if (surface === 'paving') {
      // Crisper rhythmic paving-block click
      this.playNoiseBurst(0.045, 720, 2.2, 0.022, 0, 'bandpass');
      this.playTone(145, 0.04, 'triangle', 0.018, 0, 108);
    } else {
      // Smooth rubber tire hum on asphalt
      this.playNoiseBurst(0.055, 360, 1.4, 0.014, 0, 'lowpass');
    }
  }

  /** Blueprint Map 1 v1.1: Wooden FrontDoor latch + gentle creak */
  public playDoorTransition(opening: boolean) {
    this.playNoiseBurst(0.04, 1300, 2.2, 0.028, 0, 'bandpass');
    this.playTone(opening ? 240 : 320, 0.14, 'triangle', 0.03, 0.03, opening ? 330 : 210);
  }

  /** Blueprint Map 1 v1.1: Friendly resident hail ("Bang! / Mas!") */
  public playCustomerCall() {
    this.playTone(587.33, 0.08, 'sine', 0.045, 0, 740);
    this.playTone(783.99, 0.12, 'triangle', 0.042, 0.085, 880);
  }

  /** Blueprint Map 1 v1.1: Subtle spatial indoor TV murmur when pushing past a WATCHING_TV home */
  public playAmbientTvHum(proximity01: number) {
    const p = Math.max(0, Math.min(1, proximity01));
    if (p <= 0.08) return;
    this.playNoiseBurst(0.16, 620 + p * 260, 2.4, 0.01 * p, 0, 'bandpass');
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
  private graphCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private outputNode: AudioNode | null = null;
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
    if (!Number.isFinite(vol)) return;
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
    if (!ctx || typeof ctx.createGain !== 'function') return null;

    if (this.graphCtx !== ctx) {
      this.masterGain = null;
      this.filter = null;
      this.outputNode = null;
      this.graphCtx = ctx;
    }

    if (!this.masterGain) {
      try {
        const safeVol = Number.isFinite(this.prefs.musicVolume)
          ? Math.max(0, Math.min(1, this.prefs.musicVolume))
          : 0.45;
        const masterGain = ctx.createGain();
        masterGain.gain.value = safeVol * 0.24;
        masterGain.connect(ctx.destination);

        if (typeof ctx.createBiquadFilter === 'function') {
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.value = 1750;
          filter.Q.value = 0.7;
          filter.connect(masterGain);
          this.filter = filter;
          this.outputNode = filter;
        } else {
          this.filter = null;
          this.outputNode = masterGain;
        }
        this.masterGain = masterGain;
      } catch {
        this.masterGain = null;
        this.filter = null;
        this.outputNode = null;
        return null;
      }
    }
    return ctx;
  }

  private syncMasterGain() {
    const ctx = this.graphCtx ?? sharedCtx;
    if (!this.masterGain || !ctx) return;
    const safeVol = Number.isFinite(this.prefs.musicVolume)
      ? Math.max(0, Math.min(1, this.prefs.musicVolume))
      : 0.45;
    if (safeVol !== this.prefs.musicVolume) {
      this.prefs.musicVolume = safeVol;
    }
    const target = this.prefs.musicEnabled && !this.paused ? safeVol * 0.24 : 0.0001;
    try {
      this.masterGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
    } catch {
      // Safe fallback on mocked/restricted AudioContext
    }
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
    const setInt = typeof window !== 'undefined' ? window.setInterval : globalThis.setInterval;
    // 76 BPM -> eighth note = ~395ms
    this.timerId = Number(
      setInt(() => {
        if (!this.prefs.musicEnabled || this.paused) {
          this.stopLoop();
          return;
        }
        this.playStep();
      }, 395),
    );
  }

  private stopLoop() {
    if (this.timerId) {
      const clearInt = typeof window !== 'undefined' ? window.clearInterval : globalThis.clearInterval;
      clearInt(this.timerId);
      this.timerId = 0;
    }
    this.syncMasterGain();
  }

  private playStep() {
    const ctx = this.ensureGraph();
    if (
      !ctx ||
      !this.outputNode ||
      ctx.state !== 'running' ||
      typeof ctx.createOscillator !== 'function' ||
      typeof ctx.createGain !== 'function'
    ) {
      return;
    }
    try {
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
          g.connect(this.outputNode);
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
        g.connect(this.outputNode);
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
        g.connect(this.outputNode);
        osc.start(now);
        osc.stop(now + 0.72);
      }

      this.stepIndex++;
      if (this.stepIndex % 32 === 0) {
        this.cycleCount++;
      }
    } catch {
      // Safe fallback on restricted audio contexts
    }
  }

  public dispose() {
    this.stopLoop();
  }
}

export const sfx = new SoundEngine();
export const bgm = new CozyMusicEngine();
