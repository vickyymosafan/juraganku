import { MISSIONS, PRODUCTS } from './catalog';
import { sfx } from './audio';
import { formatRp } from '../ui/format';
import { WasmGameStore } from '../wasm_pkg/juragan_web_wasm';
import type {
  ActiveCustomerOrder,
  ActiveDramaEvent,
  GameState,
  ProductDef,
  StoryChapter,
  WorldSaleBurst,
} from './types';

export const SAVE_KEY = 'juragan_kawasan_3d_save_v2';
export const SAVE_BACKUP_KEY = 'juragan_kawasan_3d_save_v2_backup';

export interface StoreCallbacks {
  onStateChange?: () => void;
  onToast?: (msg: string, tone?: 'info' | 'good' | 'warn' | 'bad') => void;
  onSaleBurst?: (burst: WorldSaleBurst) => void;
  onWorldMutated?: (reason: 'stage' | 'floor' | 'plot' | 'decor' | 'stall' | 'crew' | 'reset') => void;
  onDramaSpawned?: (ev: ActiveDramaEvent) => void;
  onChapterUnlocked?: (chapter: StoryChapter) => void;
  onTicker?: (msg: string) => void;
  onAutoSaved?: (savedAt: number) => void;
}

type OutboxEvent =
  | { type: 'toast'; data: { message: string; tone: 'info' | 'good' | 'warn' | 'bad' } }
  | { type: 'ticker'; data: string }
  | { type: 'sfx'; data: 'click' | 'coin' | 'cashRegister' | 'build' | 'levelUp' | 'alert' | 'error' }
  | { type: 'saleBurst'; data: WorldSaleBurst }
  | { type: 'worldMutated'; data: 'stage' | 'floor' | 'plot' | 'decor' | 'stall' | 'crew' | 'reset' }
  | { type: 'dramaSpawned'; data: ActiveDramaEvent }
  | { type: 'chapterUnlocked'; data: StoryChapter }
  | { type: 'requestSave' };

interface SyncFrame {
  hasState: boolean;
  state?: GameState;
  events: OutboxEvent[];
  hour: number;
  comboCount: number;
  comboTimer: number;
  flashSaleTimer: number;
  flashSaleCooldown: number;
  viralBoostTimer: number;
  sessionPaused: boolean;
  soundEnabled: boolean;
  activeOrders: ActiveCustomerOrder[];
}

function readValidSaveString(): string | null {
  for (const key of [SAVE_KEY, SAVE_BACKUP_KEY]) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw || raw.length < 20) continue;
      const parsed = JSON.parse(raw) as Partial<GameState>;
      if (parsed && typeof parsed.cash === 'number' && typeof parsed.day === 'number') {
        return raw;
      }
    } catch {
      // Try backup key if primary save is corrupted
    }
  }
  return null;
}

export class GameStore {
  public state: GameState;
  public restoredFromSave = false;
  public lastSavedAt = 0;

  private wasm: WasmGameStore;
  private cb: StoreCallbacks = {};
  private saveDebounceId = 0;
  private autoSaveIntervalId = 0;

  constructor() {
    const raw = readValidSaveString();
    this.restoredFromSave = raw !== null;
    this.wasm = new WasmGameStore(raw ?? undefined);
    const initial = JSON.parse(this.wasm.take_sync_json(true)) as SyncFrame;
    if (!initial.state) {
      throw new Error('WASM store gagal menginisialisasi state awal.');
    }
    this.state = initial.state;
    sfx.enabled = this.state.soundEnabled;

    // Guard: if player already has saved progress, never replay Bab 0 intro on next-day resume
    if (
      this.restoredFromSave &&
      !this.state.seenChapters.includes(0) &&
      (this.state.totalSalesCount > 0 || this.state.cash > 0 || this.state.day > 1 || this.state.storyChapter > 0)
    ) {
      this.wasm.mark_chapter_seen(0);
      const patched = JSON.parse(this.wasm.take_sync_json(true)) as SyncFrame;
      if (patched.state) Object.assign(this.state, patched.state);
    }

    // Periodic bulletproof auto-save every 8s while playing so progress is always safe for tomorrow
    if (typeof window !== 'undefined') {
      this.autoSaveIntervalId = window.setInterval(() => {
        if (!this.state.sessionPaused) {
          this.save();
        }
      }, 8000);
      window.addEventListener('pagehide', this.handleUrgentSave);
      document.addEventListener('freeze', this.handleUrgentSave);
    }
  }

  private handleUrgentSave = () => {
    this.save();
  };

  public setCallbacks(cb: StoreCallbacks) {
    this.cb = cb;
  }

  private scheduleAutoSave() {
    if (typeof window === 'undefined') {
      this.save();
      return;
    }
    if (this.saveDebounceId) window.clearTimeout(this.saveDebounceId);
    this.saveDebounceId = window.setTimeout(() => {
      this.saveDebounceId = 0;
      this.save();
    }, 350);
  }

  private applySyncFrame(frame: SyncFrame) {
    if (frame.hasState && frame.state) {
      Object.assign(this.state, frame.state);
    } else {
      this.state.hour = frame.hour;
      this.state.comboCount = frame.comboCount;
      this.state.comboTimer = frame.comboTimer;
      this.state.flashSaleTimer = frame.flashSaleTimer;
      this.state.flashSaleCooldown = frame.flashSaleCooldown;
      this.state.viralBoostTimer = frame.viralBoostTimer;
      this.state.sessionPaused = frame.sessionPaused;
      this.state.soundEnabled = frame.soundEnabled;
      this.state.activeOrders = frame.activeOrders;
    }
    sfx.enabled = this.state.soundEnabled;

    let savedInFrame = false;
    for (const ev of frame.events) {
      switch (ev.type) {
        case 'toast':
          this.cb.onToast?.(ev.data.message, ev.data.tone);
          break;
        case 'ticker':
          this.cb.onTicker?.(ev.data);
          break;
        case 'sfx':
          sfx[ev.data]();
          break;
        case 'saleBurst':
          this.cb.onSaleBurst?.(ev.data);
          break;
        case 'worldMutated':
          this.cb.onWorldMutated?.(ev.data);
          break;
        case 'dramaSpawned':
          this.cb.onDramaSpawned?.(ev.data);
          break;
        case 'chapterUnlocked':
          this.cb.onChapterUnlocked?.(ev.data);
          break;
        case 'requestSave':
          this.save();
          savedInFrame = true;
          break;
      }
    }

    if (frame.hasState) {
      if (!savedInFrame) this.scheduleAutoSave();
      this.cb.onStateChange?.();
    }
  }

  private flushSync(forceState = false) {
    const frame = JSON.parse(this.wasm.take_sync_json(forceState)) as SyncFrame;
    this.applySyncFrame(frame);
  }

  /** Atomic dual-key localStorage save with automatic backup mirroring. */
  public save() {
    try {
      const json = this.wasm.export_state_json();
      if (!json || json.length < 20) return;
      localStorage.setItem(SAVE_KEY, json);
      localStorage.setItem(SAVE_BACKUP_KEY, json);
      this.lastSavedAt = Date.now();
      this.cb.onAutoSaved?.(this.lastSavedAt);
    } catch {
      // Ignore storage quota errors
    }
  }

  public dispose() {
    if (this.saveDebounceId) window.clearTimeout(this.saveDebounceId);
    if (this.autoSaveIntervalId) window.clearInterval(this.autoSaveIntervalId);
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', this.handleUrgentSave);
      document.removeEventListener('freeze', this.handleUrgentSave);
    }
    this.save();
  }

  public resetGame() {
    try {
      localStorage.removeItem(SAVE_KEY);
      localStorage.removeItem(SAVE_BACKUP_KEY);
    } catch {
      // Ignore storage errors
    }
    this.restoredFromSave = false;
    this.wasm.reset_game();
    this.flushSync(true);
    this.save();
  }

  public setSessionPaused(paused: boolean) {
    this.wasm.set_session_paused(paused);
    this.flushSync(true);
  }

  public markChapterSeen(chapter: StoryChapter) {
    this.wasm.mark_chapter_seen(chapter);
    this.flushSync(true);
    this.save();
  }

  public canTakeConsignment(): boolean {
    return this.wasm.can_take_consignment();
  }

  public takeConsignmentPack(): boolean {
    const ok = this.wasm.take_consignment_pack();
    this.flushSync(true);
    return ok;
  }

  public serveOrder(orderId: string): boolean {
    const ok = this.wasm.serve_order(orderId);
    this.flushSync(true);
    return ok;
  }

  public buyoutCart(): boolean {
    const ok = this.wasm.buyout_cart();
    this.flushSync(true);
    if (ok) this.save();
    return ok;
  }

  public upgradePropertyStage(): boolean {
    const ok = this.wasm.upgrade_property_stage();
    this.flushSync(true);
    if (ok) this.save();
    return ok;
  }

  public getMaxStock(pDef: ProductDef): number {
    return this.wasm.get_max_stock(pDef.id);
  }

  public getPriceDemandFactor(
    pDef: ProductDef,
    sellPrice: number,
  ): { mult: number; tag: string; tone: 'good' | 'ok' | 'warn' | 'bad' } {
    return JSON.parse(this.wasm.get_price_demand_factor_json(pDef.id, sellPrice)) as {
      mult: number;
      tag: string;
      tone: 'good' | 'ok' | 'warn' | 'bad';
    };
  }

  public getTrafficMultiplier(): number {
    return this.wasm.get_traffic_multiplier();
  }

  public getComboMultiplier(): number {
    return this.wasm.get_combo_multiplier();
  }

  public getDailyUpkeep(): number {
    return this.wasm.get_daily_upkeep();
  }

  public getDailyDividendIncome(): number {
    return this.wasm.get_daily_dividend_income();
  }

  public getDailyLoanDue(): number {
    return this.wasm.get_daily_loan_due();
  }

  public getInvestmentPortfolioValue(): number {
    return this.wasm.get_investment_portfolio_value();
  }

  public getTotalAssets(): number {
    return this.wasm.get_total_assets();
  }

  public getEstimatedDailyNet(): number {
    return this.wasm.get_estimated_daily_net();
  }

  public getLowStockProducts(): ProductDef[] {
    const ids = new Set(JSON.parse(this.wasm.get_low_stock_product_ids_json()) as string[]);
    return PRODUCTS.filter((p) => ids.has(p.id));
  }

  /** Returns ONLY currently active (unresolved) Drama Warga events, newest first! */
  public getActiveDramaEvents(): ActiveDramaEvent[] {
    return this.state.events.filter((e) => !e.resolved).slice().reverse();
  }

  public getUnresolvedEventsCount(): number {
    return this.wasm.get_unresolved_events_count();
  }

  public getClaimableMissionsCount(): number {
    return this.wasm.get_claimable_missions_count();
  }

  public getClaimableMissions(): (typeof MISSIONS)[number][] {
    const s = this.state;
    return MISSIONS.filter(
      (m) =>
        m.chapter <= s.storyChapter &&
        !s.claimedMissions.includes(m.id) &&
        this.getMissionProgress(m.metric) >= m.target,
    );
  }

  public getMissionProgress(metric: (typeof MISSIONS)[number]['metric']): number {
    return this.wasm.get_mission_progress(metric);
  }

  public getLeaderboard(): {
    name: string;
    area: string;
    emoji: string;
    assets: number;
    isPlayer?: boolean;
  }[] {
    return JSON.parse(this.wasm.get_leaderboard_json()) as {
      name: string;
      area: string;
      emoji: string;
      assets: number;
      isPlayer?: boolean;
    }[];
  }

  public update(dt: number) {
    if (this.state.sessionPaused) return;
    const frame = JSON.parse(this.wasm.update_and_sync(dt)) as SyncFrame;
    this.applySyncFrame(frame);
  }

  public serveQuickOrder(kind: 'ojol' | 'vip'): {
    revenue: number;
    productName: string;
    combo: number;
  } {
    const res = JSON.parse(this.wasm.serve_quick_order_json(kind)) as {
      revenue: number;
      productName: string;
      combo: number;
    };
    this.flushSync(true);
    return res;
  }

  public toggleSound() {
    this.wasm.toggle_sound();
    this.flushSync(true);
  }

  public setGraphicsQuality(q: GameState['graphicsQuality']) {
    this.wasm.set_graphics_quality(q);
    this.flushSync(true);
  }

  public renameBusiness(name: string) {
    this.wasm.rename_business(name);
    this.flushSync(true);
  }

  public setProductPrice(productId: string, price: number) {
    this.wasm.set_product_price(productId, price);
    this.flushSync(true);
  }

  public toggleAutoRestock(productId: string) {
    this.wasm.toggle_auto_restock(productId);
    this.flushSync(true);
  }

  public restockProduct(productId: string, amount: number, silent = false): boolean {
    const ok = this.wasm.restock_product(productId, amount, silent);
    this.flushSync(ok);
    return ok;
  }

  public restockAllLow(): number {
    const count = this.wasm.restock_all_low();
    this.flushSync(count > 0);
    return count;
  }

  public triggerFlashSale(): boolean {
    const ok = this.wasm.trigger_flash_sale();
    this.flushSync(ok);
    return ok;
  }

  public unlockStall(stallId: string): boolean {
    const ok = this.wasm.unlock_stall(stallId);
    this.flushSync(ok);
    return ok;
  }

  public upgradeStall(stallId: string): boolean {
    const ok = this.wasm.upgrade_stall(stallId);
    this.flushSync(ok);
    return ok;
  }

  public getStallUpgradeCost(stallId: string): number {
    return this.wasm.get_stall_upgrade_cost(stallId);
  }

  public buyLandPlot(plotId: string): boolean {
    const ok = this.wasm.buy_land_plot(plotId);
    this.flushSync(ok);
    if (ok) this.save();
    return ok;
  }

  public hirePartner(partnerId: string): boolean {
    const ok = this.wasm.hire_partner(partnerId);
    this.flushSync(ok);
    return ok;
  }

  public assignPartner(partnerId: string, stallId: string | null) {
    this.wasm.assign_partner(partnerId, stallId ?? undefined);
    this.flushSync(true);
  }

  public buyFacility(facilityId: string): boolean {
    const ok = this.wasm.buy_facility(facilityId);
    this.flushSync(ok);
    return ok;
  }

  public buyOrApplyTheme(themeId: string): boolean {
    const ok = this.wasm.buy_or_apply_theme(themeId);
    this.flushSync(ok);
    return ok;
  }

  public buyDecorFeature(feature: 'cat' | 'lights' | 'neon'): boolean {
    const ok = this.wasm.buy_decor_feature(feature);
    this.flushSync(ok);
    return ok;
  }

  public tradeMarket(assetId: string, qty: number): boolean {
    const ok = this.wasm.trade_market(assetId, qty);
    this.flushSync(ok);
    return ok;
  }

  public takeLoan(offerId: string): boolean {
    const ok = this.wasm.take_loan(offerId);
    this.flushSync(ok);
    return ok;
  }

  public repayLoan(loanId: string): boolean {
    const ok = this.wasm.repay_loan(loanId);
    this.flushSync(ok);
    return ok;
  }

  public claimMission(missionId: string): boolean {
    const ok = this.wasm.claim_mission(missionId);
    this.flushSync(ok);
    return ok;
  }

  public claimAllMissions(): { count: number; totalCash: number; totalXp: number } {
    const ready = this.getClaimableMissions();
    if (ready.length === 0) return { count: 0, totalCash: 0, totalXp: 0 };
    if (ready.length === 1) {
      const m = ready[0];
      const ok = this.claimMission(m.id);
      return ok ? { count: 1, totalCash: m.rewardCash, totalXp: m.rewardXp } : { count: 0, totalCash: 0, totalXp: 0 };
    }

    let count = 0;
    let totalCash = 0;
    let totalXp = 0;
    for (const m of ready) {
      if (this.wasm.claim_mission(m.id)) {
        count++;
        totalCash += m.rewardCash;
        totalXp += m.rewardXp;
      }
    }
    if (count === 0) return { count: 0, totalCash: 0, totalXp: 0 };

    const frame = JSON.parse(this.wasm.take_sync_json(true)) as SyncFrame;
    if (frame.hasState && frame.state) {
      Object.assign(this.state, frame.state);
    }
    sfx.enabled = this.state.soundEnabled;

    const dedupedEvents: OutboxEvent[] = [];
    for (const ev of frame.events) {
      if (ev.type === 'sfx' || ev.type === 'requestSave') continue;
      if (ev.type === 'toast' && ev.data.message.startsWith('Misi "')) continue;
      dedupedEvents.push(ev);
    }
    sfx.levelUp();
    this.cb.onToast?.(
      `🎉 ${count} misi diklaim! +${formatRp(totalCash, true)} • +${totalXp} XP`,
      'good',
    );
    for (const ev of dedupedEvents) {
      switch (ev.type) {
        case 'toast':
          this.cb.onToast?.(ev.data.message, ev.data.tone);
          break;
        case 'ticker':
          this.cb.onTicker?.(ev.data);
          break;
        case 'saleBurst':
          this.cb.onSaleBurst?.(ev.data);
          break;
        case 'worldMutated':
          this.cb.onWorldMutated?.(ev.data);
          break;
        case 'dramaSpawned':
          this.cb.onDramaSpawned?.(ev.data);
          break;
        case 'chapterUnlocked':
          this.cb.onChapterUnlocked?.(ev.data);
          break;
      }
    }
    this.save();
    this.cb.onStateChange?.();
    return { count, totalCash, totalXp };
  }

  /** Resolves a Drama Warga event and immediately removes it from active view + persists via auto-save. */
  public resolveDramaEvent(uid: string, choiceIndex: number): string | null {
    const before = this.state.events.find((e) => e.uid === uid);
    this.wasm.resolve_drama_event(uid, choiceIndex);
    this.flushSync(true);
    const resolvedObj = this.state.events.find((e) => e.uid === uid);
    const summary = resolvedObj?.resolutionText ?? before?.choices[choiceIndex]?.hint ?? 'Drama selesai ditangani.';
    this.save();
    return summary;
  }
}
