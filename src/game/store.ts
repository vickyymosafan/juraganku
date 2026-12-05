import { DECOR_THEMES, MISSIONS, PARTNERS, PRODUCTS } from './catalog';
import { sfx } from './audio';
import { formatRp } from '../ui/format';
import { WasmGameStore } from '../wasm_pkg/juragan_web_wasm';
import type { WasmMemoryViews } from './wasmMemory';
import type {
  ActiveCustomerOrder,
  ActiveDramaEvent,
  GameState,
  LifeStage,
  LifeTier,
  OperationalCosts,
  ProductDef,
  StoryChapter,
  WorldMutationInfo,
  WorldSaleBurst,
} from './types';

export const SAVE_KEY = 'juragan_kawasan_3d_save_v3';
export const SAVE_BACKUP_KEY = 'juragan_kawasan_3d_save_v3_backup';
const LEGACY_V2_SAVE_KEY = 'juragan_kawasan_3d_save_v2';

const LIFE_STAGES_BY_TIER: readonly LifeStage[] = [
  'rumah_warung_awal',
  'warung_berkembang',
  'usaha_kawasan',
  'juragan_kalibaru',
];

export interface StoreCallbacks {
  onStateChange?: () => void;
  onFastHudTick?: () => void;
  onOrdersChanged?: () => void;
  onToast?: (msg: string, tone?: 'info' | 'good' | 'warn' | 'bad') => void;
  onSaleBurst?: (burst: WorldSaleBurst) => void;
  onWorldMutated?: (reason: 'stage' | 'floor' | 'plot' | 'decor' | 'stall' | 'crew' | 'reset') => void;
  onCinematicAction?: (info: WorldMutationInfo) => void;
  onDramaSpawned?: (ev: ActiveDramaEvent) => void;
  onLifeStageAdvanced?: (stage: LifeStage, tier: LifeTier) => void;
  /** @deprecated Transitional callback; prefer `onLifeStageAdvanced`. */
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
  | { type: 'lifeStageAdvanced'; data: { stage: LifeStage; tier: LifeTier } }
  | { type: 'beatTriggered'; data: string }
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
  // Safe v2 migration ONLY for progressed players (propertyStage >= 1);
  // fresh or Stage 0 saves start cleanly on Blueprint v1.1 Day 1 06:00 Bedroom!
  try {
    const legacy = localStorage.getItem(LEGACY_V2_SAVE_KEY);
    if (legacy && legacy.length >= 20) {
      const parsed = JSON.parse(legacy) as Partial<GameState>;
      if (parsed && typeof parsed.propertyStage === 'number' && parsed.propertyStage >= 1) {
        return legacy;
      }
    }
  } catch {
    // Ignore malformed legacy saves
  }
  return null;
}

export class GameStore {
  public state: GameState;
  public restoredFromSave = false;
  public lastSavedAt = 0;
  public readonly wasmMem: WasmMemoryViews;

  private wasm: WasmGameStore;
  private cb: StoreCallbacks = {};
  private saveDebounceId = 0;
  private lastSavedJson = '';
  private suppressWorldMutated = false;

  constructor(wasmMem: WasmMemoryViews) {
    this.wasmMem = wasmMem;
    const raw = readValidSaveString();
    this.restoredFromSave = raw !== null;
    if (raw) this.lastSavedJson = raw;
    this.wasm = new WasmGameStore(raw ?? undefined);
    const initial = JSON.parse(this.wasm.take_sync_json(true)) as SyncFrame;
    if (!initial.state) {
      throw new Error('WASM store gagal menginisialisasi state awal.');
    }
    this.state = initial.state;
    sfx.enabled = this.state.soundEnabled;

    if (
      this.restoredFromSave &&
      !this.state.seenBeats.includes('stage_0') &&
      (this.state.totalSalesCount > 0 ||
        this.state.cash > 0 ||
        this.state.day > 1 ||
        this.state.lifeTier > 0)
    ) {
      this.wasm.mark_chapter_seen(0);
      const patched = JSON.parse(this.wasm.take_sync_json(true)) as SyncFrame;
      if (patched.state) Object.assign(this.state, patched.state);
    }

    if (typeof window !== 'undefined') {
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
      const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void })
        .requestIdleCallback;
      if (idle) {
        idle(() => this.save(), { timeout: 1500 });
      } else {
        this.save();
      }
    }, 1200);
  }

  private dispatchEvents(events: OutboxEvent[]): boolean {
    let savedInFrame = false;
    for (const ev of events) {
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
          if (!this.suppressWorldMutated) {
            this.cb.onWorldMutated?.(ev.data);
          }
          break;
        case 'dramaSpawned':
          this.cb.onDramaSpawned?.(ev.data);
          break;
        case 'lifeStageAdvanced':
          this.cb.onLifeStageAdvanced?.(ev.data.stage, ev.data.tier);
          this.cb.onCinematicAction?.({ kind: 'life_stage', label: ev.data.stage });
          break;
        case 'beatTriggered':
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
    return savedInFrame;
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

    const savedInFrame = this.dispatchEvents(frame.events);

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
      if (!json || json.length < 20 || json === this.lastSavedJson) return;
      this.lastSavedJson = json;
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
      localStorage.removeItem(LEGACY_V2_SAVE_KEY);
    } catch {
      // Ignore storage errors
    }
    this.restoredFromSave = false;
    this.lastSavedJson = '';
    this.wasm.reset_game();
    this.flushSync(true);
    this.save();
  }

  public setWorkState(nextState: string) {
    this.wasm.set_work_state(nextState);
    this.flushSync(true);
  }

  public setStamina(val: number) {
    this.wasm.set_stamina(val);
    this.state.stamina = Math.max(0, Math.min(100, val));
  }

  public completeMorningPrep(): number {
    const total = this.wasm.complete_morning_prep();
    this.flushSync(true);
    this.save();
    return total;
  }

  public spawnCartCustomer(
    customerName: string,
    customerType: 'warga' | 'mahasiswa' | 'ojol' | 'vip',
    maxConcurrent: number,
    isRegular: boolean,
  ): ActiveCustomerOrder | null {
    const raw = this.wasm.spawn_cart_customer_json(customerName, customerType, maxConcurrent, isRegular);
    const parsed = JSON.parse(raw) as ActiveCustomerOrder | null;
    if (parsed) {
      this.flushSync(true);
    }
    return parsed;
  }

  public cancelOrderLost(orderId: string): boolean {
    const ok = this.wasm.cancel_order_lost(orderId);
    if (ok) this.flushSync(true);
    return ok;
  }

  public finishDayWithTraffic(
    nextTrafficState: 'SLOW' | 'MODERATE' | 'BUSY',
    nextConsecutiveSlow: number,
  ): {
    day: number;
    month: number;
    trafficState: 'SLOW' | 'MODERATE' | 'BUSY';
    customersServed: number;
    customersMissed: number;
    grossRevenue: number;
    materialCost: number;
    upkeepCost: number;
    netProfit: number;
    endingCash: number;
  } {
    const raw = this.wasm.finish_day_with_traffic_json(nextTrafficState, nextConsecutiveSlow);
    const summary = JSON.parse(raw) as {
      day: number;
      month: number;
      trafficState: 'SLOW' | 'MODERATE' | 'BUSY';
      customersServed: number;
      customersMissed: number;
      grossRevenue: number;
      materialCost: number;
      upkeepCost: number;
      netProfit: number;
      endingCash: number;
    };
    this.flushSync(true);
    this.save();
    return summary;
  }

  public getTotalSellableStock(): number {
    let total = 0;
    for (const p of PRODUCTS) {
      const st = this.state.stalls[p.stallId];
      if (!st?.unlocked || p.minStage > this.state.propertyStage) continue;
      const ps = this.state.products[p.id];
      if (ps) total += ps.stock + ps.consignedStock;
    }
    return total;
  }

  public setSessionPaused(paused: boolean) {
    this.wasm.set_session_paused(paused);
    this.flushSync(true);
  }

  public markBeatSeen(beatId: string) {
    this.wasm.mark_beat_seen(beatId);
    this.flushSync(true);
    this.save();
  }

  /** @deprecated Use `markBeatSeen` instead. */
  public markChapterSeen(chapter: StoryChapter) {
    this.wasm.mark_chapter_seen(chapter);
    this.flushSync(true);
    this.save();
  }

  public devSetCash(amount: number) {
    this.wasm.dev_set_cash(amount);
    this.flushSync(true);
    this.save();
  }

  public devSetUnlimitedCash(enabled = true) {
    this.wasm.dev_set_unlimited_cash(enabled);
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

  public respondToBargain(orderId: string, action: 'accept' | 'counter' | 'decline'): boolean {
    const ok = this.wasm.respond_to_bargain(orderId, action);
    this.flushSync(true);
    return ok;
  }

  public approveKasbon(orderId: string): boolean {
    const ok = this.wasm.approve_kasbon(orderId);
    this.flushSync(true);
    return ok;
  }

  public collectKasbon(entryId: string): boolean {
    const ok = this.wasm.collect_kasbon(entryId);
    this.flushSync(true);
    return ok;
  }

  public restockOnTempo(productId: string, qty: number): boolean {
    if (!Number.isFinite(qty) || qty <= 0 || qty > 0xffff_ffff) return false;
    const cleanQty = Math.floor(qty);
    if (cleanQty <= 0) return false;
    const ok = this.wasm.restock_on_tempo(productId, cleanQty);
    this.flushSync(ok);
    return ok;
  }

  public paySupplierTempo(amount?: number): boolean {
    const ok = this.wasm.pay_supplier_tempo(amount);
    this.flushSync(ok);
    return ok;
  }

  public spawnPengamen() {
    this.wasm.spawn_pengamen();
    this.flushSync(true);
  }

  public respondToPengamen(decision: 'tip_small' | 'tip_generous' | 'decline'): boolean {
    const ok = this.wasm.respond_to_pengamen(decision);
    this.flushSync(true);
    return ok;
  }

  /** @deprecated Player now owns Rumah & Warung Samping Rumah from the start. */
  public buyoutCart(): boolean {
    this.suppressWorldMutated = true;
    const ok = this.wasm.buyout_cart();
    this.flushSync(true);
    this.suppressWorldMutated = false;
    if (ok) {
      this.cb.onCinematicAction?.({ kind: 'cart_buyout' });
      this.save();
    }
    return ok;
  }

  public upgradePropertyStage(): boolean {
    this.suppressWorldMutated = true;
    const ok = this.wasm.upgrade_property_stage();
    this.flushSync(true);
    this.suppressWorldMutated = false;
    if (ok) {
      this.cb.onCinematicAction?.({ kind: 'stage_upgrade' });
      this.save();
    }
    return ok;
  }

  public getMaxStock(pDef: ProductDef): number {
    return this.wasm.get_max_stock(pDef.id);
  }

  public getEffectiveWholesaleCost(productId: string): number {
    return this.wasm.get_effective_wholesale_cost(productId);
  }

  public getDailyBillsBreakdown(): OperationalCosts {
    return JSON.parse(this.wasm.get_daily_bills_breakdown_json()) as OperationalCosts;
  }

  public finishDay() {
    this.wasm.finish_day();
    this.flushSync(true);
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
    const flags = this.wasm.step_fast(dt);

    if ((flags & 4) !== 0) {
      const nextState = JSON.parse(this.wasm.take_state_json()) as GameState;
      Object.assign(this.state, nextState);
      sfx.enabled = this.state.soundEnabled;
    } else if ((flags & 1) !== 0) {
      const tel = this.wasmMem.f64(this.wasm.telemetry_ptr(), this.wasm.telemetry_len());
      this.state.hour = tel[0];
      this.state.cash = tel[1];
      this.state.reputation = tel[2];
      this.state.day = tel[3];
      this.state.month = tel[4];
      this.state.level = tel[5];
      this.state.xp = tel[6];
      this.state.xpToNext = tel[7];
      this.state.comboCount = tel[8];
      this.state.comboTimer = tel[9];
      this.state.flashSaleTimer = tel[10];
      this.state.flashSaleCooldown = tel[11];
      this.state.viralBoostTimer = tel[12];
      this.state.sessionPaused = tel[13] >= 0.5;
      this.state.soundEnabled = tel[14] >= 0.5;
      const tier = Math.max(0, Math.min(3, Math.round(tel[16]))) as LifeTier;
      this.state.lifeTier = tier;
      this.state.lifeStage = LIFE_STAGES_BY_TIER[tier];
      this.state.storyChapter = tier as StoryChapter;
      this.state.propertyStage = tel[17] as GameState['propertyStage'];
      const wCode = Math.round(tel[18]);
      this.state.weather = wCode === 0 ? 'sunny' : wCode === 1 ? 'cloudy' : wCode === 2 ? 'rain' : 'hot';
      if (tel.length >= 22) {
        this.state.stamina = tel[20];
        this.state.todayCustomersServed = Math.round(tel[21]);
      }

      if ((flags & 2) !== 0) {
        this.state.activeOrders = JSON.parse(this.wasm.take_orders_json()) as ActiveCustomerOrder[];
        this.cb.onOrdersChanged?.();
      } else {
        const len = this.wasm.order_progress_len();
        const prog = this.wasmMem.f32(this.wasm.order_progress_ptr(), len);
        const orders = this.state.activeOrders;
        const count = Math.min(orders.length, Math.floor(len / 2));
        for (let i = 0; i < count; i++) {
          orders[i].patienceLeft = prog[i * 2];
          orders[i].serveProgress = prog[i * 2 + 1];
        }
      }
    }

    let savedInFrame = false;
    if ((flags & 8) !== 0) {
      const events = JSON.parse(this.wasm.take_events_json()) as OutboxEvent[];
      savedInFrame = this.dispatchEvents(events);
    }

    if ((flags & 4) !== 0) {
      if (!savedInFrame) this.scheduleAutoSave();
      this.cb.onStateChange?.();
    } else if ((flags & 1) !== 0) {
      this.cb.onFastHudTick?.();
    }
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
    if (!Number.isFinite(amount) || amount <= 0 || amount > 0xffff_ffff) return false;
    const cleanQty = Math.floor(amount);
    if (cleanQty <= 0) return false;
    const ok = this.wasm.restock_product(productId, cleanQty, silent);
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
    this.suppressWorldMutated = true;
    const ok = this.wasm.unlock_stall(stallId);
    this.flushSync(ok);
    this.suppressWorldMutated = false;
    if (ok) this.cb.onCinematicAction?.({ kind: 'stall_unlocked', targetId: stallId });
    return ok;
  }

  public upgradeStall(stallId: string): boolean {
    this.suppressWorldMutated = true;
    const ok = this.wasm.upgrade_stall(stallId);
    this.flushSync(ok);
    this.suppressWorldMutated = false;
    if (ok) this.cb.onCinematicAction?.({ kind: 'stall_upgraded', targetId: stallId });
    return ok;
  }

  public getStallUpgradeCost(stallId: string): number {
    return this.wasm.get_stall_upgrade_cost(stallId);
  }

  public buyLandPlot(plotId: string): boolean {
    this.suppressWorldMutated = true;
    const ok = this.wasm.buy_land_plot(plotId);
    this.flushSync(ok);
    this.suppressWorldMutated = false;
    if (ok) {
      this.cb.onCinematicAction?.({ kind: 'plot_bought', targetId: plotId });
      this.save();
    }
    return ok;
  }

  // ==================== ACTIVE 7 KAVLING ACTIONS ====================

  public restockPlot(plotId: string, qty: number): boolean {
    if (!Number.isFinite(qty) || qty <= 0 || qty > 0xffff_ffff) return false;
    const cleanQty = Math.floor(qty);
    if (cleanQty <= 0) return false;
    const ok = this.wasm.restock_plot(plotId, cleanQty);
    this.flushSync(ok);
    return ok;
  }

  public setPlotPrice(plotId: string, mult: number): boolean {
    const ok = this.wasm.set_plot_price(plotId, mult);
    this.flushSync(ok);
    return ok;
  }

  public assignPlotStaff(plotId: string): boolean {
    const ok = this.wasm.assign_plot_staff(plotId);
    this.flushSync(ok);
    if (ok) {
      this.cb.onCinematicAction?.({ kind: 'plot_action', targetId: plotId });
    }
    return ok;
  }

  public servePlotCustomer(plotId: string): boolean {
    const ok = this.wasm.serve_plot_customer(plotId);
    this.flushSync(ok);
    return ok;
  }

  public resolvePlotStory(plotId: string, choiceId: string): boolean {
    const ok = this.wasm.resolve_plot_story(plotId, choiceId);
    this.flushSync(ok);
    if (ok) {
      this.cb.onCinematicAction?.({ kind: 'plot_action', targetId: plotId });
    }
    return ok;
  }

  public hirePartner(partnerId: string): boolean {
    this.suppressWorldMutated = true;
    const ok = this.wasm.hire_partner(partnerId);
    this.flushSync(ok);
    this.suppressWorldMutated = false;
    if (ok) {
      const pDef = PARTNERS.find((p) => p.id === partnerId);
      const assignedStall = Object.values(this.state.stalls).find((st) => st.partnerId === partnerId)?.id;
      this.cb.onCinematicAction?.({
        kind: 'partner_hired',
        targetId: assignedStall,
        label: pDef ? `${pDef.name} Bergabung!` : 'Kru Baru Bergabung!',
      });
    }
    return ok;
  }

  public assignPartner(partnerId: string, stallId: string | null) {
    this.suppressWorldMutated = true;
    this.wasm.assign_partner(partnerId, stallId ?? undefined);
    this.flushSync(true);
    this.suppressWorldMutated = false;
    if (stallId) {
      const pDef = PARTNERS.find((p) => p.id === partnerId);
      this.cb.onCinematicAction?.({
        kind: 'partner_hired',
        targetId: stallId,
        label: pDef ? `${pDef.name} Bertugas!` : 'Kru Ditugaskan!',
      });
    } else {
      this.cb.onWorldMutated?.('crew');
    }
  }

  public buyFacility(facilityId: string): boolean {
    this.suppressWorldMutated = true;
    const ok = this.wasm.buy_facility(facilityId);
    this.flushSync(ok);
    this.suppressWorldMutated = false;
    if (ok) this.cb.onCinematicAction?.({ kind: 'facility_bought', targetId: facilityId });
    return ok;
  }

  public buyOrApplyTheme(themeId: string): boolean {
    this.suppressWorldMutated = true;
    const ok = this.wasm.buy_or_apply_theme(themeId);
    this.flushSync(ok);
    this.suppressWorldMutated = false;
    if (ok) {
      const th = DECOR_THEMES.find((t) => t.id === themeId);
      this.cb.onCinematicAction?.({
        kind: 'decor_changed',
        targetId: themeId,
        label: th ? `Tema ${th.name}` : 'Tema Ruko Baru',
      });
    }
    return ok;
  }

  public buyDecorFeature(feature: 'cat' | 'lights' | 'neon'): boolean {
    this.suppressWorldMutated = true;
    const ok = this.wasm.buy_decor_feature(feature);
    this.flushSync(ok);
    this.suppressWorldMutated = false;
    if (ok) {
      const label =
        feature === 'cat' ? 'Kucing Oren Hadir!' : feature === 'lights' ? 'Lampu Hias Menyala!' : 'Papan Neon Aktif!';
      this.cb.onCinematicAction?.({ kind: 'decor_changed', targetId: feature, label });
    }
    return ok;
  }

  public tradeMarket(assetId: string, qty: number): boolean {
    if (!Number.isFinite(qty) || Math.abs(qty) > 0x7fff_ffff) return false;
    const cleanDelta = Math.trunc(qty);
    if (cleanDelta === 0) return false;
    const ok = this.wasm.trade_market(assetId, cleanDelta);
    this.flushSync(ok);
    return ok;
  }

  public buyMarketAsset(assetId: string, qty: number): boolean {
    if (!Number.isFinite(qty) || qty <= 0 || qty > 0x7fff_ffff) return false;
    const cleanQty = Math.floor(qty);
    if (cleanQty <= 0) return false;
    return this.tradeMarket(assetId, cleanQty);
  }

  public sellMarketAsset(assetId: string, qty: number): boolean {
    if (!Number.isFinite(qty) || qty <= 0 || qty > 0x7fff_ffff) return false;
    const cleanQty = Math.floor(qty);
    if (cleanQty <= 0) return false;
    return this.tradeMarket(assetId, -cleanQty);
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
          if (!this.suppressWorldMutated) {
            this.cb.onWorldMutated?.(ev.data);
          }
          break;
        case 'dramaSpawned':
          this.cb.onDramaSpawned?.(ev.data);
          break;
        case 'lifeStageAdvanced':
          this.cb.onLifeStageAdvanced?.(ev.data.stage, ev.data.tier);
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
    const ok = this.wasm.resolve_drama_event(uid, choiceIndex);
    this.flushSync(true);
    if (!ok) {
      return null;
    }
    const resolvedObj = this.state.events.find((e) => e.uid === uid);
    const summary = resolvedObj?.resolutionText ?? before?.choices[choiceIndex]?.hint ?? 'Drama selesai ditangani.';
    this.save();
    return summary;
  }
}
