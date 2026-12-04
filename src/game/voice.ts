import {
  getSharedAudioContext,
  getVoiceEnabledPref,
  setVoiceEnabledPref,
  sfx,
} from './audio';

export type VoicePersona = 'player' | 'customer' | 'npc' | 'pengamen' | 'narrator';

export interface SpeakOptions {
  interrupt?: boolean;
  rate?: number;
  pitch?: number;
  volume?: number;
  cooldownMs?: number;
  bypassCooldown?: boolean;
  forceFallback?: boolean;
}

export type VoiceSpeakMode = 'tts' | 'fallback' | 'skipped';

interface PersonaProfile {
  pitch: number;
  rate: number;
  baseFreq: number;
  vibrato: number;
}

interface QueuedSpeech {
  text: string;
  persona: VoicePersona;
  opts: SpeakOptions;
}

const PERSONA_PROFILES: Record<VoicePersona, PersonaProfile> = {
  player: { pitch: 1.12, rate: 1.03, baseFreq: 235, vibrato: 4 },
  customer: { pitch: 1.02, rate: 1.04, baseFreq: 205, vibrato: 3 },
  npc: { pitch: 0.96, rate: 0.98, baseFreq: 175, vibrato: 3 },
  pengamen: { pitch: 1.06, rate: 0.95, baseFreq: 195, vibrato: 6 },
  narrator: { pitch: 0.98, rate: 0.96, baseFreq: 168, vibrato: 2 },
};

const DEFAULT_COOLDOWN_MS = 1200;
const MAX_QUEUE_LEN = 3;
const INDONESIAN_NAME_RE = /indonesia|gadang|ardi|gadis|damayanti/i;

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function getHost(): (typeof globalThis & {
  speechSynthesis?: SpeechSynthesis;
  SpeechSynthesisUtterance?: typeof SpeechSynthesisUtterance;
}) | null {
  if (typeof window !== 'undefined') {
    return window as unknown as typeof globalThis & {
      speechSynthesis?: SpeechSynthesis;
      SpeechSynthesisUtterance?: typeof SpeechSynthesisUtterance;
    };
  }
  if (typeof globalThis !== 'undefined') {
    return globalThis as typeof globalThis & {
      speechSynthesis?: SpeechSynthesis;
      SpeechSynthesisUtterance?: typeof SpeechSynthesisUtterance;
    };
  }
  return null;
}

function normalizeForCooldown(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

function extractSyllables(text: string): string[] {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9\s?!.,]/g, ' ')
    .trim();
  if (!cleaned) return ['ah'];
  const matches = cleaned.match(/[bcdfghjklmnpqrstvwxyz]*[aiueo]+[bcdfghjklmnpqrstvwxyz]?/g);
  if (matches && matches.length > 0) {
    return matches.slice(0, 12);
  }
  return cleaned.split(/\s+/).filter(Boolean).slice(0, 10);
}

/**
 * Natural Indonesian Voice & WebAudio Formant Cadence Engine.
 * Uses Web Speech API (`id-ID`) when an Indonesian voice is present, and falls back
 * gracefully to warm WebAudio syllable formant pulses in headless/CI environments.
 */
export class VoiceEngine {
  private _enabled: boolean;
  private cachedVoice: SpeechSynthesisVoice | null = null;
  private observedSynth: SpeechSynthesis | null = null;
  private queue: QueuedSpeech[] = [];
  private isSpeaking = false;
  private speechGeneration = 0;
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private safetyTimer: ReturnType<typeof setTimeout> | null = null;
  private cooldownMap = new Map<string, number>();

  constructor() {
    this._enabled = getVoiceEnabledPref();
  }

  public get enabled(): boolean {
    return this._enabled;
  }

  public isAudible(): boolean {
    return this._enabled && sfx.enabled;
  }

  public setEnabled(on: boolean): void {
    this._enabled = Boolean(on);
    setVoiceEnabledPref(this._enabled);
    if (!this._enabled) {
      this.stop();
    }
  }

  public toggle(): boolean {
    this.setEnabled(!this._enabled);
    return this._enabled;
  }

  public reloadPreference(): void {
    this._enabled = getVoiceEnabledPref();
    if (!this._enabled) {
      this.stop();
    }
  }

  public getSelectedVoiceName(): string | null {
    const synth = this.getSynth();
    if (!synth) return this.cachedVoice?.name ?? null;
    const voice = this.selectIndonesianVoice(synth);
    return voice?.name ?? null;
  }

  public getQueueLength(): number {
    return this.queue.length;
  }

  public clearCooldowns(): void {
    this.cooldownMap.clear();
  }

  public stop(): void {
    this.speechGeneration += 1;
    this.queue = [];
    this.isSpeaking = false;
    this.clearSafetyTimer();
    this.clearActiveUtterance();
    const synth = this.getSynth();
    if (synth && typeof synth.cancel === 'function') {
      try {
        synth.cancel();
      } catch {
        // Ignore speech synthesis cancellation errors
      }
    }
  }

  public speakIndonesian(
    text: string,
    persona: VoicePersona = 'narrator',
    opts: SpeakOptions = {},
  ): VoiceSpeakMode {
    const cleanText = typeof text === 'string' ? text.trim() : '';
    if (!cleanText || !this.isAudible()) {
      return 'skipped';
    }

    const now = Date.now();
    const cooldownMs = opts.cooldownMs ?? DEFAULT_COOLDOWN_MS;
    const key = `${persona}:${normalizeForCooldown(cleanText)}`;
    if (!opts.bypassCooldown && !opts.interrupt && cooldownMs > 0) {
      const prev = this.cooldownMap.get(key) ?? 0;
      if (now - prev < cooldownMs) {
        return 'skipped';
      }
    }
    this.cooldownMap.set(key, now);
    if (this.cooldownMap.size > 64) {
      const oldestKey = this.cooldownMap.keys().next().value;
      if (typeof oldestKey === 'string') {
        this.cooldownMap.delete(oldestKey);
      }
    }

    if (opts.interrupt) {
      this.stop();
    } else if (this.isSpeaking) {
      if (this.queue.length >= MAX_QUEUE_LEN) {
        this.queue.shift();
      }
      this.queue.push({ text: cleanText, persona, opts });
      return this.canUseIndonesianTts(opts) ? 'tts' : this.canUseWebAudio() ? 'fallback' : 'skipped';
    }

    return this.executeSpeak(cleanText, persona, opts);
  }

  private clearSafetyTimer(): void {
    if (this.safetyTimer !== null) {
      clearTimeout(this.safetyTimer);
      this.safetyTimer = null;
    }
  }

  private clearActiveUtterance(): void {
    if (this.activeUtterance) {
      this.activeUtterance.onend = null;
      this.activeUtterance.onerror = null;
      this.activeUtterance = null;
    }
  }

  private getSynth(): SpeechSynthesis | null {
    try {
      const host = getHost();
      const synth = host?.speechSynthesis;
      if (!synth || typeof synth.getVoices !== 'function') {
        return null;
      }
      if (this.observedSynth !== synth) {
        this.observedSynth = synth;
        this.cachedVoice = null;
        if (typeof synth.addEventListener === 'function') {
          try {
            synth.addEventListener('voiceschanged', () => {
              this.cachedVoice = null;
              this.selectIndonesianVoice(synth);
            });
          } catch {
            // Ignore listener issues on mocked/restricted SpeechSynthesis
          }
        }
      }
      return synth;
    } catch {
      return null;
    }
  }

  private selectIndonesianVoice(synth: SpeechSynthesis): SpeechSynthesisVoice | null {
    try {
      const voices = synth.getVoices();
      if (!Array.isArray(voices) || voices.length === 0) {
        this.cachedVoice = null;
        return null;
      }

      if (this.cachedVoice && voices.includes(this.cachedVoice)) {
        return this.cachedVoice;
      }

      const exactMatches = voices.filter((v) => (v.lang || '').toLowerCase() === 'id-id');
      if (exactMatches.length > 0) {
        const preferred =
          exactMatches.find((v) => /google|microsoft|natural|gadis|ardi|damayanti/i.test(v.name || '')) ??
          exactMatches[0];
        this.cachedVoice = preferred;
        return preferred;
      }

      const prefixMatch = voices.find((v) => (v.lang || '').toLowerCase().startsWith('id'));
      if (prefixMatch) {
        this.cachedVoice = prefixMatch;
        return prefixMatch;
      }

      const namedMatch = voices.find((v) => INDONESIAN_NAME_RE.test(v.name || ''));
      if (namedMatch) {
        this.cachedVoice = namedMatch;
        return namedMatch;
      }

      this.cachedVoice = null;
      return null;
    } catch {
      this.cachedVoice = null;
      return null;
    }
  }

  private canUseIndonesianTts(opts: SpeakOptions): boolean {
    if (opts.forceFallback) return false;
    const host = getHost();
    const synth = this.getSynth();
    if (!host?.SpeechSynthesisUtterance || !synth) return false;
    return this.selectIndonesianVoice(synth) !== null;
  }

  private canUseWebAudio(): boolean {
    return getSharedAudioContext() !== null;
  }

  private executeSpeak(text: string, persona: VoicePersona, opts: SpeakOptions): VoiceSpeakMode {
    const gen = ++this.speechGeneration;
    const profile = PERSONA_PROFILES[persona];
    const host = getHost();
    const synth = this.getSynth();
    const UtteranceCtor = host?.SpeechSynthesisUtterance;
    const idVoice = !opts.forceFallback && synth && UtteranceCtor ? this.selectIndonesianVoice(synth) : null;

    if (synth && UtteranceCtor && idVoice && typeof synth.speak === 'function') {
      try {
        this.clearActiveUtterance();
        const utt = new UtteranceCtor(text);
        utt.lang = 'id-ID';
        utt.voice = idVoice;
        utt.pitch = clamp(opts.pitch ?? profile.pitch, 0.5, 2.0);
        utt.rate = clamp(opts.rate ?? profile.rate, 0.6, 1.6);
        utt.volume = clamp(opts.volume ?? 0.9, 0, 1);

        this.activeUtterance = utt;
        this.isSpeaking = true;
        let settled = false;
        const finishItem = () => {
          if (settled || gen !== this.speechGeneration) return;
          settled = true;
          if (this.activeUtterance === utt) {
            this.activeUtterance.onend = null;
            this.activeUtterance.onerror = null;
            this.activeUtterance = null;
          }
          this.clearSafetyTimer();
          this.isSpeaking = false;
          this.flushNextQueue();
        };

        utt.onend = finishItem;
        utt.onerror = finishItem;
        const estimatedMs = Math.max(1200, Math.min(9000, text.length * 85));
        this.clearSafetyTimer();
        this.safetyTimer = setTimeout(finishItem, estimatedMs);

        synth.speak(utt);
        return 'tts';
      } catch {
        this.clearActiveUtterance();
        this.clearSafetyTimer();
        this.isSpeaking = false;
        // Fall through to WebAudio cadence fallback
      }
    }

    return this.playWebAudioCadence(text, persona, opts);
  }

  private flushNextQueue(): void {
    if (this.isSpeaking || this.queue.length === 0 || !this.isAudible()) {
      return;
    }
    const next = this.queue.shift();
    if (next) {
      this.executeSpeak(next.text, next.persona, next.opts);
    }
  }

  private playWebAudioCadence(
    text: string,
    persona: VoicePersona,
    opts: SpeakOptions,
  ): VoiceSpeakMode {
    const gen = ++this.speechGeneration;
    const ctx = getSharedAudioContext();
    if (!ctx || typeof ctx.createOscillator !== 'function' || typeof ctx.createGain !== 'function') {
      return 'skipped';
    }

    try {
      const profile = PERSONA_PROFILES[persona];
      const pitchMult = clamp(opts.pitch ?? profile.pitch, 0.65, 1.65) / profile.pitch;
      const rateMult = clamp(opts.rate ?? profile.rate, 0.7, 1.5);
      const baseFreq = profile.baseFreq * pitchMult;
      const volume = clamp(opts.volume ?? 0.9, 0, 1) * 0.038;
      const syllables = extractSyllables(text);
      const isQuestion = text.includes('?');
      const stepDur = clamp(0.088 / rateMult, 0.055, 0.13);
      const gapDur = stepDur * 0.35;
      const startTime = ctx.currentTime + 0.01;

      syllables.forEach((syllable, idx) => {
        const t0 = startTime + idx * (stepDur + gapDur);
        const progress = syllables.length > 1 ? idx / (syllables.length - 1) : 0;
        const contour = isQuestion
          ? 0.96 + progress * 0.16
          : 1.04 - progress * 0.12 + (idx % 2 === 0 ? 0.03 : -0.02);
        const vowelBias = syllable.includes('i')
          ? 1.08
          : syllable.includes('u') || syllable.includes('o')
            ? 0.93
            : 1.0;
        const freq = baseFreq * contour * vowelBias;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = persona === 'pengamen' ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, t0);
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(80, freq * (isQuestion && idx === syllables.length - 1 ? 1.09 : 0.96)),
          t0 + stepDur,
        );

        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(volume, t0 + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + stepDur);

        if (typeof ctx.createBiquadFilter === 'function') {
          const formant = ctx.createBiquadFilter();
          formant.type = 'bandpass';
          formant.frequency.setValueAtTime(
            syllable.includes('i') ? 1350 : syllable.includes('o') || syllable.includes('u') ? 760 : 1050,
            t0,
          );
          formant.Q.setValueAtTime(1.4, t0);
          osc.connect(formant);
          formant.connect(gain);
        } else {
          osc.connect(gain);
        }

        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + stepDur + 0.02);
      });

      const totalMs = Math.ceil(syllables.length * (stepDur + gapDur) * 1000) + 60;
      this.isSpeaking = true;
      this.clearSafetyTimer();
      this.safetyTimer = setTimeout(() => {
        if (gen !== this.speechGeneration) return;
        this.safetyTimer = null;
        this.isSpeaking = false;
        this.flushNextQueue();
      }, totalMs);

      return 'fallback';
    } catch {
      this.clearSafetyTimer();
      this.isSpeaking = false;
      return 'skipped';
    }
  }
}

export const voiceEngine = new VoiceEngine();
