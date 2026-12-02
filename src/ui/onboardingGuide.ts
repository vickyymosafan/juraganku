import { sfx } from '../game/audio';
import type { GameState } from '../game/types';

const ONBOARDING_KEY = 'juragan_kawasan_onboarding_v1';

interface OnboardingPrefs {
  introSeen: boolean;
  step: number; // 0 = serve first buyer, 1 = restock/grosir, 2 = check mission, 3 = done
  dismissed: boolean;
}

function loadPrefs(): OnboardingPrefs {
  try {
    const raw = localStorage.getItem(ONBOARDING_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<OnboardingPrefs>;
      return {
        introSeen: Boolean(p.introSeen),
        step: typeof p.step === 'number' ? Math.max(0, Math.min(3, p.step)) : 0,
        dismissed: Boolean(p.dismissed),
      };
    }
  } catch {
    // Ignore storage errors
  }
  return { introSeen: false, step: 0, dismissed: false };
}

function savePrefs(p: OnboardingPrefs) {
  try {
    localStorage.setItem(ONBOARDING_KEY, JSON.stringify(p));
  } catch {
    // Ignore quota errors
  }
}

const STEP_COPY: { badge: string; text: string; actionLabel: string }[] = [
  {
    badge: 'Panduan 1/3',
    text: 'Klik balon pembeli di depan gerobak untuk jualan pertama!',
    actionLabel: 'Lihat Pembeli',
  },
  {
    badge: 'Panduan 2/3',
    text: 'Isi stok di Grosir atau ambil Titipan supaya jualan terus jalan.',
    actionLabel: 'Buka Grosir',
  },
  {
    badge: 'Panduan 3/3',
    text: 'Buka Misi untuk klaim hadiah uang & target naik kelas!',
    actionLabel: 'Buka Misi',
  },
];

/**
 * Friendly 3-Step Auto-Dismiss Beginner Guide Pill.
 * Shows only for brand-new players after the 3D intro trailer, advancing automatically
 * as they complete their first sale, first restock, and first mission check.
 */
export class OnboardingGuideController {
  private prefs: OnboardingPrefs = loadPrefs();
  private rootEl: HTMLDivElement | null;
  private badgeEl: HTMLElement | null;
  private textEl: HTMLElement | null;
  private actionBtn: HTMLButtonElement | null;
  private closeBtn: HTMLButtonElement | null;
  private onStepAction: (step: number) => void;
  private lastRenderedKey = '';

  constructor(onStepAction: (step: number) => void) {
    this.onStepAction = onStepAction;
    this.rootEl = document.getElementById('onboarding-pill') as HTMLDivElement | null;
    this.badgeEl = document.getElementById('onboarding-badge');
    this.textEl = document.getElementById('onboarding-text');
    this.actionBtn = document.getElementById('btn-onboarding-go') as HTMLButtonElement | null;
    this.closeBtn = document.getElementById('btn-onboarding-close') as HTMLButtonElement | null;

    this.actionBtn?.addEventListener('click', () => {
      sfx.click();
      this.onStepAction(this.prefs.step);
    });
    this.closeBtn?.addEventListener('click', () => {
      sfx.click();
      this.prefs.dismissed = true;
      this.prefs.step = 3;
      savePrefs(this.prefs);
      this.hide();
    });
  }

  public shouldPlayIntro(state: GameState, restoredFromSave: boolean): boolean {
    const hasProgress = state.totalSalesCount > 0 || state.cash > 0 || state.day > 1 || state.storyChapter > 0;
    if (restoredFromSave && hasProgress) {
      if (!this.prefs.introSeen) {
        this.prefs.introSeen = true;
        this.prefs.step = 3;
        savePrefs(this.prefs);
      }
      return false;
    }
    return !this.prefs.introSeen;
  }

  public markIntroSeen() {
    this.prefs.introSeen = true;
    savePrefs(this.prefs);
  }

  public markMissionsOpened() {
    if (this.prefs.step === 2) {
      this.prefs.step = 3;
      savePrefs(this.prefs);
      this.hide();
    }
  }

  public resetForNewGame() {
    this.prefs = { introSeen: false, step: 0, dismissed: false };
    savePrefs(this.prefs);
    this.lastRenderedKey = '';
  }

  public sync(state: GameState, cinematicActive: boolean) {
    if (!this.rootEl) return;
    if (cinematicActive || !this.prefs.introSeen || this.prefs.dismissed || this.prefs.step >= 3) {
      this.hide();
      return;
    }

    let nextStep = this.prefs.step;
    if (nextStep === 0 && state.totalSalesCount >= 1) nextStep = 1;
    if (nextStep === 1 && (state.restockCount >= 1 || state.storyChapter >= 1)) nextStep = 2;
    if (nextStep === 2 && (state.claimedMissions.length >= 1 || state.storyChapter >= 1)) nextStep = 3;

    if (nextStep !== this.prefs.step) {
      this.prefs.step = nextStep;
      savePrefs(this.prefs);
    }

    if (this.prefs.step >= 3) {
      this.hide();
      return;
    }

    const copy = STEP_COPY[this.prefs.step];
    const key = `${this.prefs.step}:show`;
    if (key === this.lastRenderedKey) return;
    this.lastRenderedKey = key;

    if (this.badgeEl) this.badgeEl.textContent = copy.badge;
    if (this.textEl) this.textEl.textContent = copy.text;
    if (this.actionBtn) this.actionBtn.textContent = copy.actionLabel;
    this.rootEl.hidden = false;
  }

  public hide() {
    if (!this.rootEl) return;
    if (!this.rootEl.hidden) {
      this.rootEl.hidden = true;
      this.lastRenderedKey = '';
    }
  }
}
