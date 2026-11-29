import type { GameStore } from './store';
import type { AwayReason, AwayReportPayload } from './types';

const PRESENCE_KEY = 'juragan_kawasan_3d_presence_v2';
export const AWAY_MODAL_THRESHOLD_MS = 60_000; // >= 1 menit (termasuk 30 menit, 1 jam, dst.) memunculkan modal wajib

interface PersistedPresence {
  lastActiveAt: number;
  awayStartedAt: number | null;
  awayReason: AwayReason | null;
  cashAtAway: number;
}

export interface PresenceCallbacks {
  onStatusChange: (status: 'live' | 'paused' | 'offline') => void;
  onShowAwayModal: (payload: AwayReportPayload) => void;
  onShortPauseToast: (durationText: string) => void;
  onRenderPauseChange: (paused: boolean) => void;
}

export function formatAwayDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours} jam ${pad(mins)} menit ${pad(secs)} detik`;
  }
  if (mins > 0) {
    return `${mins} menit ${pad(secs)} detik`;
  }
  return `${secs} detik`;
}

/**
 * Strict Anti-AFK & Foreground Presence Guard:
 * - Simulation ONLY runs when tab is visible AND device is online AND away modal is confirmed.
 * - While tab is hidden (e.g. 30 minutes in background), offline, or closed:
 *   WASM simulation is paused (Rp 0 added) and elapsed duration is tracked precisely.
 * - On return online & reopening tab, locks simulation and triggers the mandatory Away Report modal.
 */
export class PresenceGuard {
  private store: GameStore;
  private cb: PresenceCallbacks;
  private awayStartedAt: number | null = null;
  private awayReason: AwayReason | null = null;
  private cashAtAway = 0;
  private modalLocked = false;
  private heartbeatId = 0;

  constructor(store: GameStore, cb: PresenceCallbacks) {
    this.store = store;
    this.cb = cb;
  }

  public start() {
    window.addEventListener('online', this.handleOnline);
    window.addEventListener('offline', this.handleOffline);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('pagehide', this.handlePageHide);
    window.addEventListener('beforeunload', this.handlePageHide);

    this.heartbeatId = window.setInterval(() => {
      if (this.isActivelyPlaying()) {
        this.persistPresence({
          lastActiveAt: Date.now(),
          awayStartedAt: null,
          awayReason: null,
          cashAtAway: this.store.state.cash,
        });
      }
    }, 5000);

    // Check previous session timestamp (e.g. closed or left tab for 30+ minutes)
    const prev = this.readPresence();
    if (!navigator.onLine) {
      this.enterAway('offline');
    } else if (prev && prev.lastActiveAt > 0) {
      const refTime = prev.awayStartedAt ?? prev.lastActiveAt;
      const elapsed = Math.max(0, Date.now() - refTime);
      if (elapsed >= AWAY_MODAL_THRESHOLD_MS) {
        this.triggerAwayModal({
          durationMs: elapsed,
          reason: prev.awayReason ?? 'closed',
          cashBefore: this.store.state.cash,
          cashAfter: this.store.state.cash,
          returnedAt: Date.now(),
        });
      } else {
        this.resumeActive();
      }
    } else {
      this.resumeActive();
    }

    // Expose deterministic QA simulation hook to verify 30-minute tab-hidden modal without waiting 30 real mins
    const win = window as unknown as Record<string, unknown>;
    win.__SIMULATE_AWAY_RETURN__ = (minutes = 30, reason: AwayReason = 'tab_hidden') => {
      const durationMs = Math.max(1000, Math.round(minutes * 60_000));
      const cashSnap = this.store.state.cash;
      this.store.setSessionPaused(true);
      this.triggerAwayModal({
        durationMs,
        reason,
        cashBefore: cashSnap,
        cashAfter: this.store.state.cash,
        returnedAt: Date.now(),
      });
    };
  }

  public isActivelyPlaying(): boolean {
    return document.visibilityState === 'visible' && navigator.onLine && !this.modalLocked;
  }

  public confirmReturnOnline(): boolean {
    if (!navigator.onLine) {
      this.cb.onStatusChange('offline');
      return false;
    }
    if (document.visibilityState !== 'visible') {
      return false;
    }
    this.modalLocked = false;
    this.awayStartedAt = null;
    this.awayReason = null;
    this.resumeActive();
    return true;
  }

  private enterAway(reason: AwayReason) {
    if (this.awayStartedAt === null) {
      this.awayStartedAt = Date.now();
      this.awayReason = reason;
      this.cashAtAway = this.store.state.cash;
    } else if (reason === 'offline') {
      this.awayReason = 'offline';
    }
    this.store.setSessionPaused(true);
    this.store.save();
    this.persistPresence({
      lastActiveAt: Date.now(),
      awayStartedAt: this.awayStartedAt,
      awayReason: this.awayReason,
      cashAtAway: this.cashAtAway,
    });
    this.cb.onStatusChange(reason === 'offline' ? 'offline' : 'paused');
  }

  private handleVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      this.cb.onRenderPauseChange(true);
      this.enterAway('tab_hidden');
    } else {
      this.cb.onRenderPauseChange(false);
      this.evaluateReturn();
    }
  };

  private handleOffline = () => {
    this.enterAway('offline');
  };

  private handleOnline = () => {
    this.evaluateReturn();
  };

  private handlePageHide = () => {
    this.enterAway('closed');
  };

  private evaluateReturn() {
    if (!navigator.onLine) {
      this.store.setSessionPaused(true);
      this.cb.onStatusChange('offline');
      return;
    }
    if (document.visibilityState !== 'visible') {
      this.store.setSessionPaused(true);
      this.cb.onStatusChange('paused');
      return;
    }
    if (this.modalLocked) {
      this.store.setSessionPaused(true);
      this.cb.onStatusChange('paused');
      return;
    }

    if (this.awayStartedAt !== null) {
      const durationMs = Math.max(0, Date.now() - this.awayStartedAt);
      const reason = this.awayReason ?? 'tab_hidden';
      const cashBefore = this.cashAtAway;
      this.awayStartedAt = null;
      this.awayReason = null;

      if (durationMs >= AWAY_MODAL_THRESHOLD_MS || reason === 'offline') {
        this.triggerAwayModal({
          durationMs,
          reason,
          cashBefore,
          cashAfter: this.store.state.cash,
          returnedAt: Date.now(),
        });
        return;
      }

      this.resumeActive();
      if (durationMs >= 2000) {
        this.cb.onShortPauseToast(formatAwayDuration(durationMs));
      }
      return;
    }

    this.resumeActive();
  }

  private triggerAwayModal(payload: AwayReportPayload) {
    this.modalLocked = true;
    this.store.setSessionPaused(true);
    this.cb.onStatusChange('paused');
    this.cb.onShowAwayModal(payload);
  }

  private resumeActive() {
    this.store.setSessionPaused(false);
    this.cb.onStatusChange('live');
    this.persistPresence({
      lastActiveAt: Date.now(),
      awayStartedAt: null,
      awayReason: null,
      cashAtAway: this.store.state.cash,
    });
  }

  private persistPresence(data: PersistedPresence) {
    try {
      localStorage.setItem(PRESENCE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota errors
    }
  }

  private readPresence(): PersistedPresence | null {
    try {
      const raw = localStorage.getItem(PRESENCE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as PersistedPresence;
    } catch {
      return null;
    }
  }

  public dispose() {
    window.clearInterval(this.heartbeatId);
    window.removeEventListener('online', this.handleOnline);
    window.removeEventListener('offline', this.handleOffline);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('pagehide', this.handlePageHide);
    window.removeEventListener('beforeunload', this.handlePageHide);
  }
}
