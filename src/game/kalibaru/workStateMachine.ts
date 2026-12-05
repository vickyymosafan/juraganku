import rawConfig from './map_01_kalibaru_config.json';
import type { KalibaruEventBus } from './eventBus';
import type {
  DailySummaryData,
  DailyTrafficState,
  KalibaruMapConfig,
  PlayerWorkState,
  Vec3Like,
} from './types';

export const KALIBARU_CONFIG = rawConfig as unknown as KalibaruMapConfig;

export interface WorkStateSnapshot {
  state: PlayerWorkState;
  scene: 'house_interior' | 'kalibaru_exterior';
  morningPrepDone: boolean;
  cartParkedAtHome: boolean;
  hasLeftBedroom: boolean;
  hasVisitedKompleks: boolean;
}

export interface SleepCheckResult {
  allowed: boolean;
  reason?: string;
}

const VALID_TRANSITIONS: Record<PlayerWorkState, readonly PlayerWorkState[]> = {
  BEDROOM_WAKEUP: ['HOUSE_ROAM'],
  HOUSE_ROAM: ['OUTSIDE_FREE', 'DAY_END_SUMMARY'],
  OUTSIDE_FREE: ['HOUSE_ROAM', 'PUSHING_CART'],
  PUSHING_CART: ['OUTSIDE_FREE', 'SERVING_CUSTOMER'],
  SERVING_CUSTOMER: ['PUSHING_CART', 'OUTSIDE_FREE'],
  DAY_END_SUMMARY: ['BEDROOM_WAKEUP'],
};

/**
 * Pure PlayerWorkState Finite State Machine matching Section 7A of Blueprint v1.1:
 *   BEDROOM_WAKEUP -> HOUSE_ROAM -> OUTSIDE_FREE -> PUSHING_CART <-> SERVING_CUSTOMER
 *   PUSHING_CART -> (Park at Home) -> OUTSIDE_FREE -> HOUSE_ROAM -> (Bed) -> DAY_END_SUMMARY -> Next Day
 */
export class PlayerWorkStateMachine {
  private state: PlayerWorkState;
  private morningPrepDone = false;
  private cartParkedAtHome = true;
  private hasLeftBedroom = false;
  private hasVisitedKompleks = false;
  private readonly bus: KalibaruEventBus;
  private readonly onStateChanged?: (next: PlayerWorkState, prev: PlayerWorkState) => void;

  constructor(
    bus: KalibaruEventBus,
    initialState: PlayerWorkState = KALIBARU_CONFIG.starting_spawn.initial_state,
    onStateChanged?: (next: PlayerWorkState, prev: PlayerWorkState) => void,
  ) {
    this.bus = bus;
    this.state = initialState;
    this.onStateChanged = onStateChanged;
  }

  public getState(): PlayerWorkState {
    return this.state;
  }

  public isIndoor(): boolean {
    return this.state === 'BEDROOM_WAKEUP' || this.state === 'HOUSE_ROAM' || this.state === 'DAY_END_SUMMARY';
  }

  public isPushingCart(): boolean {
    return this.state === 'PUSHING_CART';
  }

  public isServingCustomer(): boolean {
    return this.state === 'SERVING_CUSTOMER';
  }

  public getSnapshot(): WorkStateSnapshot {
    return {
      state: this.state,
      scene: this.isIndoor() ? 'house_interior' : 'kalibaru_exterior',
      morningPrepDone: this.morningPrepDone,
      cartParkedAtHome: this.cartParkedAtHome,
      hasLeftBedroom: this.hasLeftBedroom,
      hasVisitedKompleks: this.hasVisitedKompleks,
    };
  }

  public hydrate(opts: {
    state: PlayerWorkState;
    morningPrepDone?: boolean;
    cartParkedAtHome?: boolean;
  }): void {
    this.state = opts.state;
    if (typeof opts.morningPrepDone === 'boolean') this.morningPrepDone = opts.morningPrepDone;
    if (typeof opts.cartParkedAtHome === 'boolean') this.cartParkedAtHome = opts.cartParkedAtHome;
    this.hasLeftBedroom = opts.state !== 'BEDROOM_WAKEUP';
  }

  private transitionTo(next: PlayerWorkState): boolean {
    if (this.state === next) return true;
    const allowed = VALID_TRANSITIONS[this.state];
    if (!allowed.includes(next)) {
      return false;
    }
    const prev = this.state;
    this.state = next;
    this.onStateChanged?.(next, prev);
    return true;
  }

  public wakeUpFromBed(): boolean {
    if (this.state !== 'BEDROOM_WAKEUP') return false;
    return this.transitionTo('HOUSE_ROAM');
  }

  public markExitedBedroom(): void {
    if (this.state === 'HOUSE_ROAM') {
      this.hasLeftBedroom = true;
    }
  }

  public completeMorningPrep(loadedStock: number, cash: number): boolean {
    if (this.state !== 'HOUSE_ROAM') return false;
    this.morningPrepDone = true;
    this.hasLeftBedroom = true;
    this.bus.emit('OnMorningPrepCompleted', { loadedStock, cash });
    return true;
  }

  public exitHouseToYard(): boolean {
    if (this.state !== 'HOUSE_ROAM') return false;
    this.hasLeftBedroom = true;
    return this.transitionTo('OUTSIDE_FREE');
  }

  public enterHouseFromYard(): boolean {
    if (this.state !== 'OUTSIDE_FREE') return false;
    return this.transitionTo('HOUSE_ROAM');
  }

  public grabCart(cartPosition: Vec3Like): boolean {
    if (this.state !== 'OUTSIDE_FREE') return false;
    const ok = this.transitionTo('PUSHING_CART');
    if (ok) {
      this.cartParkedAtHome = false;
      this.bus.emit('OnCartGrabbed', { position: { ...cartPosition } });
    }
    return ok;
  }

  public releaseCart(cartPosition: Vec3Like, atHomeParkingSlot: boolean): boolean {
    if (this.state !== 'PUSHING_CART' && this.state !== 'SERVING_CUSTOMER') return false;
    const ok = this.transitionTo('OUTSIDE_FREE');
    if (ok) {
      this.cartParkedAtHome = atHomeParkingSlot;
      this.bus.emit('OnCartReleased', { position: { ...cartPosition }, atHome: atHomeParkingSlot });
      if (atHomeParkingSlot) {
        this.bus.emit('OnCartParkedAtHome', {
          position: { ...cartPosition },
          parkingSlot: KALIBARU_CONFIG.cart_config.home_parking_point,
        });
      }
    }
    return ok;
  }

  public startServingCustomer(): boolean {
    if (this.state !== 'PUSHING_CART') return false;
    return this.transitionTo('SERVING_CUSTOMER');
  }

  public finishServingCustomer(resumePushing = true): boolean {
    if (this.state !== 'SERVING_CUSTOMER') return false;
    return this.transitionTo(resumePushing ? 'PUSHING_CART' : 'OUTSIDE_FREE');
  }

  public markVisitedKompleks(): void {
    this.hasVisitedKompleks = true;
  }

  public canSleep(hour: number, totalStock: number): SleepCheckResult {
    if (this.state !== 'HOUSE_ROAM') {
      return { allowed: false, reason: 'Masuk ke kamar tidur terlebih dahulu untuk beristirahat.' };
    }
    if (!this.cartParkedAtHome) {
      return {
        allowed: false,
        reason: 'Parkir gerobak di halaman rumah dulu sebelum tidur ya!',
      };
    }
    const closingHour = KALIBARU_CONFIG.starting_spawn.closing_hour;
    if (hour < closingHour && totalStock > 0) {
      return {
        allowed: false,
        reason: `Belum waktunya tidur (tunggu pukul ${Math.floor(closingHour)}:00 atau sampai stok gerobak habis).`,
      };
    }
    return { allowed: true };
  }

  public sleepAndShowSummary(summary: DailySummaryData, hour: number, totalStock: number): SleepCheckResult {
    const check = this.canSleep(hour, totalStock);
    if (!check.allowed) return check;
    const ok = this.transitionTo('DAY_END_SUMMARY');
    if (!ok) {
      return { allowed: false, reason: 'Tidak bisa masuk ke rekap harian dari state sekarang.' };
    }
    this.bus.emit('OnDayEnded', { summary });
    return { allowed: true };
  }

  public startNewDay(dayNumber: number, trafficState: DailyTrafficState, morningHint: string): boolean {
    if (this.state !== 'DAY_END_SUMMARY' && this.state !== 'BEDROOM_WAKEUP') {
      // Allow forced clean day start on reset/new game
      const prev = this.state;
      this.state = 'BEDROOM_WAKEUP';
      this.onStateChanged?.('BEDROOM_WAKEUP', prev);
    } else if (this.state === 'DAY_END_SUMMARY') {
      this.transitionTo('BEDROOM_WAKEUP');
    }
    this.morningPrepDone = false;
    this.cartParkedAtHome = true;
    this.hasLeftBedroom = false;
    this.bus.emit('OnDayStarted', { dayNumber, state: trafficState, morningHint });
    return true;
  }
}
