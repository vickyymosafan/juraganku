import { sfx } from '../game/audio';
import type { GameState } from '../game/types';

const ONBOARDING_KEY = 'juragan_kawasan_onboarding_v1';

interface OnboardingPrefs {
  introSeen: boolean;
  step: number; // 0 = layani antrean warung, 1 = kulakan/tempo/kasbon, 2 = pengamen/misi & 7 kavling, 3 = selesai
  dismissed: boolean;
}

function loadPrefs(): OnboardingPrefs {
  try {
    const raw = localStorage.getItem(ONBOARDING_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<OnboardingPrefs>;
      const validStep =
        typeof p.step === 'number' && Number.isFinite(p.step)
          ? Math.max(0, Math.min(3, Math.floor(p.step)))
          : 0;
      return {
        introSeen: Boolean(p.introSeen),
        step: validStep,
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

export const ONBOARDING_STEPS: readonly { badge: string; text: string; actionLabel: string }[] = [
  {
    badge: 'Langkah 1/3',
    text: 'Dekati antrean di warung samping rumah lalu tekan [E] atau klik pembeli untuk jualan pertama!',
    actionLabel: 'Lihat Antrean',
  },
  {
    badge: 'Langkah 2/3',
    text: 'Putar modal! Kulakan stok di Grosir, atur tempo pemasok atau buku kasbon, atau ambil Titipan agen.',
    actionLabel: 'Buka Grosir',
  },
  {
    badge: 'Langkah 3/3',
    text: 'Sambut pengamen & drama warga, lalu buka Misi untuk target perluasan warung dan 7 kavling Kalibaru!',
    actionLabel: 'Buka Misi',
  },
];

/**
 * Friendly 3-Step Auto-Dismiss Beginner Guide Pill.
 * Shows only for brand-new players after the opening intro, advancing automatically
 * from Rumah & Warung Samping Rumah first service to kulakan/kasbon and kavling missions.
 */
export class OnboardingGuideController {
  private prefs: OnboardingPrefs = loadPrefs();
  private rootEl: HTMLDivElement | null = null;
  private badgeEl: HTMLElement | null = null;
  private textEl: HTMLElement | null = null;
  private actionBtn: HTMLButtonElement | null = null;
  private closeBtn: HTMLButtonElement | null = null;
  private onStepAction: (step: number) => void;
  private lastRenderedKey = '';

  constructor(onStepAction: (step: number) => void) {
    this.onStepAction = onStepAction;

    if (typeof document !== 'undefined') {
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
  }

  public getCurrentStep(): number {
    return this.prefs.step;
  }

  public shouldPlayIntro(state: GameState, restoredFromSave: boolean): boolean {
    // Blueprint Map 1 v1.1 starts grounded inside House_Interior (06:00 Wake Up), never aerial flyover!
    if (state.mobileCartMode && state.propertyStage === 0) {
      if (!this.prefs.introSeen) {
        this.prefs.introSeen = true;
        savePrefs(this.prefs);
      }
      return false;
    }
    const hasProgress =
      state.totalSalesCount > 0 ||
      state.cash > 0 ||
      state.day > 1 ||
      state.lifeTier > 0 ||
      state.propertyStage > 0 ||
      state.unlockedPlots.length > 0;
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
    let nextStep = this.prefs.step;
    if (nextStep === 0 && state.totalSalesCount >= 1) nextStep = 1;
    if (
      nextStep === 1 &&
      (state.restockCount >= 1 ||
        state.kasbonLedger.length >= 1 ||
        state.supplierTempo.owedAmount > 0 ||
        state.lifeTier >= 1)
    ) {
      nextStep = 2;
    }
    if (
      nextStep === 2 &&
      (state.claimedMissions.length >= 1 ||
        state.resolvedEventsCount >= 1 ||
        state.unlockedPlots.length >= 1 ||
        state.lifeTier >= 1)
    ) {
      nextStep = 3;
    }

    if (nextStep !== this.prefs.step) {
      this.prefs.step = nextStep;
      savePrefs(this.prefs);
    }

    if (!this.rootEl) return;
    // In Stage 0 Mobile Cart mode, the Blueprint v1.1 Objective Tracker guides the player cleanly
    if (
      (state.mobileCartMode && state.propertyStage === 0) ||
      cinematicActive ||
      !this.prefs.introSeen ||
      this.prefs.dismissed ||
      this.prefs.step >= 3
    ) {
      this.hide();
      return;
    }

    const copy = ONBOARDING_STEPS[this.prefs.step];
    if (!copy) return;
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
