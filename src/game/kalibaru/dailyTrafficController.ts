import { KALIBARU_CONFIG } from './workStateMachine';
import type {
  DailyTrafficProfile,
  DailyTrafficState,
  KalibaruMapConfig,
  KalibaruZoneDef,
  KalibaruZoneId,
  ProgressionRuleDef,
} from './types';

export interface DailyTrafficRollResult {
  day: number;
  state: DailyTrafficState;
  profile: DailyTrafficProfile;
  rule: ProgressionRuleDef;
  consecutiveSlowDays: number;
  maxDailyCustomers: number;
  maxConcurrentQueue: number;
  regularCustomersEnabled: boolean;
  morningHint: string;
}

/**
 * Deterministic DailyTrafficController implementing Section 6 of Blueprint v1.1:
 * - Day 1 locked to SLOW (max 6 customers, max 2 concurrent)
 * - Day 2-3 weighted SLOW (0.45) / MODERATE (0.55), max 10 customers, max 2 concurrent, anti-streak
 * - Day 4-7 weighted SLOW (0.25) / MODERATE (0.50) / BUSY (0.25), max 18 customers, max 3 concurrent, Regular Customers unlocked
 * - Day 8+ max 4 concurrent, anti-streak active
 */
export class DailyTrafficController {
  private readonly config: KalibaruMapConfig;
  private readonly rng: () => number;
  private currentDay = 1;
  private currentState: DailyTrafficState = 'SLOW';
  private consecutiveSlowDays = 1;

  constructor(rng: () => number = Math.random, config: KalibaruMapConfig = KALIBARU_CONFIG) {
    this.config = config;
    this.rng = rng;
  }

  public getRuleForDay(day: number): ProgressionRuleDef {
    const safeDay = Math.max(1, Math.floor(day));
    for (const rule of this.config.progression_rules) {
      if (safeDay >= rule.day_range[0] && safeDay <= rule.day_range[1]) {
        return rule;
      }
    }
    return this.config.progression_rules[this.config.progression_rules.length - 1];
  }

  public getProfile(state: DailyTrafficState): DailyTrafficProfile {
    return this.config.daily_traffic_profiles[state];
  }

  public getCurrentState(): DailyTrafficState {
    return this.currentState;
  }

  public getConsecutiveSlowDays(): number {
    return this.consecutiveSlowDays;
  }

  public hydrate(day: number, state: DailyTrafficState, consecutiveSlowDays: number): void {
    this.currentDay = Math.max(1, Math.floor(day));
    this.currentState = state;
    this.consecutiveSlowDays = Math.max(0, Math.floor(consecutiveSlowDays));
  }

  public rollForDay(day: number, prevConsecutiveSlowDays?: number): DailyTrafficRollResult {
    const safeDay = Math.max(1, Math.floor(day));
    const prevSlow =
      typeof prevConsecutiveSlowDays === 'number'
        ? Math.max(0, Math.floor(prevConsecutiveSlowDays))
        : safeDay === 1
          ? 0
          : this.consecutiveSlowDays;

    const rule = this.getRuleForDay(safeDay);
    let chosen: DailyTrafficState;

    if (rule.forced_profile) {
      chosen = rule.forced_profile;
    } else {
      const weights = rule.weights ?? { SLOW: 0.25, MODERATE: 0.5, BUSY: 0.25 };
      const maxConsecSlow = rule.max_consecutive_slow_days ?? 1;
      const disallowSlow = prevSlow >= maxConsecSlow;

      const wSlow = disallowSlow ? 0 : Math.max(0, weights.SLOW);
      const wMod = Math.max(0, weights.MODERATE);
      const wBusy = Math.max(0, weights.BUSY);
      const total = wSlow + wMod + wBusy;

      if (total <= 0) {
        chosen = 'MODERATE';
      } else {
        const r = Math.min(0.999999, Math.max(0, this.rng())) * total;
        if (r < wSlow) {
          chosen = 'SLOW';
        } else if (r < wSlow + wMod) {
          chosen = 'MODERATE';
        } else {
          chosen = 'BUSY';
        }
      }
    }

    const nextConsecSlow = chosen === 'SLOW' ? prevSlow + 1 : 0;
    this.currentDay = safeDay;
    this.currentState = chosen;
    this.consecutiveSlowDays = nextConsecSlow;

    const profile = this.getProfile(chosen);
    return {
      day: safeDay,
      state: chosen,
      profile,
      rule,
      consecutiveSlowDays: nextConsecSlow,
      maxDailyCustomers: rule.max_daily_customers,
      maxConcurrentQueue: rule.max_concurrent_queue,
      regularCustomersEnabled: rule.regular_customers_enabled,
      morningHint: profile.morning_hint_text,
    };
  }

  public getZoneDef(zoneId: KalibaruZoneId): KalibaruZoneDef | undefined {
    return this.config.zones.find((z) => z.id === zoneId);
  }

  public isZoneInPeakHour(zoneId: KalibaruZoneId, hour: number): boolean {
    const z = this.getZoneDef(zoneId);
    if (!z) return false;
    return z.peakHours.some(([start, end]) => hour >= start && hour <= end);
  }

  public getZoneMultiplier(zoneId: KalibaruZoneId, hour: number): number {
    const z = this.getZoneDef(zoneId);
    if (!z) return 1.0;
    if (z.trafficMultiplier <= 0) return 0;
    const peakBoost = this.isZoneInPeakHour(zoneId, hour) ? 1.25 : 0.85;
    return z.trafficMultiplier * peakBoost;
  }

  /**
   * Computes final clamped purchase probability combining:
   * - DailyTrafficState base chance (street vs house exit)
   * - Zone traffic multiplier & peak hour window
   * - NPC activity bell response modifier (e.g., LOUNGING_PORCH 1.3x, WATCHING_TV 1.15x, SLEEPING 0.0x)
   * - Regular Customer loyalty boost (Day 4+ or repeat served customer)
   */
  public computeEffectiveBuyChance(params: {
    source: 'street' | 'house' | 'porch';
    zoneId: KalibaruZoneId;
    hour: number;
    activityModifier: number;
    isRegular: boolean;
    reputation?: number;
  }): number {
    if (params.activityModifier <= 0) return 0;
    const zoneMult = this.getZoneMultiplier(params.zoneId, params.hour);
    if (zoneMult <= 0) return 0;

    const profile = this.getProfile(this.currentState);
    const baseChance =
      params.source === 'street' ? profile.street_interest_chance : profile.house_exit_chance;

    const rule = this.getRuleForDay(this.currentDay);
    const regularBoost =
      params.isRegular && (rule.regular_customers_enabled || this.currentDay >= 3) ? 1.35 : 1.0;
    const repBonus =
      typeof params.reputation === 'number' ? 1.0 + Math.max(-0.15, (params.reputation - 50) * 0.005) : 1.0;

    const chance = baseChance * zoneMult * params.activityModifier * regularBoost * repBonus;
    return Math.max(0, Math.min(0.95, chance));
  }

  public getStatusLabel(state: DailyTrafficState = this.currentState): string {
    if (state === 'SLOW') return 'Sepi';
    if (state === 'MODERATE') return 'Lumayan';
    return 'Ramai';
  }
}
