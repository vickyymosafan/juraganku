import type { DailyTrafficController } from './dailyTrafficController';
import type { KalibaruEventBus } from './eventBus';
import { KALIBARU_CONFIG } from './workStateMachine';
import type {
  CustomerEventRef,
  KalibaruMapConfig,
  KalibaruZoneId,
  NPCLifeState,
  ResidentNpcAgent,
  ResidentRole,
  SmartObjectType,
  Vec3Like,
} from './types';

export interface ResidentialHomeDescriptor {
  homeId: string;
  zoneId: KalibaruZoneId;
  residentName: string;
  residentRole: ResidentRole;
  houseCenter: Vec3Like;
  doorPosition: Vec3Like;
  homeYaw: number;
  isRegularCandidate?: boolean;
}

export interface BellResponseOutcome {
  triggeredAgents: ResidentNpcAgent[];
  ignoredSleepingCount: number;
  ignoredEatingCount: number;
}

/**
 * Default 8 Living Neighborhood residential homes across Kompleks Perumahan A & B
 * (plus 2 flank homes near Zona 3/4) aligned with `environment.ts` coordinates.
 */
export const DEFAULT_KALIBARU_HOMES: readonly ResidentialHomeDescriptor[] = [
  {
    homeId: 'house_kompleks_a1',
    zoneId: 'zona_2_kompleks_a',
    residentName: 'Ibu Ningsih',
    residentRole: 'ibu_rumah_tangga',
    houseCenter: { x: -34.0, y: 0, z: -34.2 },
    doorPosition: { x: -34.55, y: 0.12, z: -28.0 },
    homeYaw: 0,
    isRegularCandidate: true,
  },
  {
    homeId: 'house_kompleks_a2',
    zoneId: 'zona_2_kompleks_a',
    residentName: 'Mas Dimas',
    residentRole: 'pekerja',
    houseCenter: { x: -16.5, y: 0, z: -34.0 },
    doorPosition: { x: -17.05, y: 0.12, z: -27.8 },
    homeYaw: 0,
    isRegularCandidate: true,
  },
  {
    homeId: 'house_kompleks_a3',
    zoneId: 'zona_2_kompleks_a',
    residentName: 'Mbak Fitri',
    residentRole: 'ibu_rumah_tangga',
    houseCenter: { x: -5.5, y: 0, z: -34.5 },
    doorPosition: { x: -6.05, y: 0.12, z: -28.3 },
    homeYaw: 0,
    isRegularCandidate: true,
  },
  {
    homeId: 'house_kompleks_b1',
    zoneId: 'zona_2_kompleks_b',
    residentName: 'Pak Bambang',
    residentRole: 'bapak_ronda',
    houseCenter: { x: 5.5, y: 0, z: -34.0 },
    doorPosition: { x: 4.95, y: 0.12, z: -27.8 },
    homeYaw: 0,
    isRegularCandidate: true,
  },
  {
    homeId: 'house_kompleks_b2',
    zoneId: 'zona_2_kompleks_b',
    residentName: 'Ibu Dewi',
    residentRole: 'ibu_rumah_tangga',
    houseCenter: { x: 16.5, y: 0, z: -34.4 },
    doorPosition: { x: 15.95, y: 0.12, z: -28.2 },
    homeYaw: 0,
    isRegularCandidate: true,
  },
  {
    homeId: 'house_kompleks_b3',
    zoneId: 'zona_2_kompleks_b',
    residentName: 'Dek Ardi',
    residentRole: 'pelajar',
    houseCenter: { x: 35.0, y: 0, z: -34.0 },
    doorPosition: { x: 34.45, y: 0.12, z: -27.8 },
    homeYaw: 0,
    isRegularCandidate: false,
  },
];

function smartObjectForState(state: NPCLifeState): SmartObjectType | null {
  switch (state) {
    case 'SLEEPING':
    case 'NAP':
    case 'WAKE_UP':
      return 'BEDROOM_BED';
    case 'WATCHING_TV':
      return 'LIVING_ROOM_SOFA_TV';
    case 'LOUNGING_PORCH':
      return 'PORCH_CHAIR';
    case 'EATING':
      return 'DINING_TABLE';
    case 'RESTING_HOME':
    case 'HOME_IDLE':
      return 'REST_SPOT';
    case 'EXITING_HOUSE':
    case 'RETURNING_HOME':
      return 'FRONT_DOOR';
    default:
      return null;
  }
}

function isStateIndoors(state: NPCLifeState): boolean {
  return (
    state === 'SLEEPING' ||
    state === 'WAKE_UP' ||
    state === 'HOME_IDLE' ||
    state === 'EATING' ||
    state === 'WATCHING_TV' ||
    state === 'RESTING_HOME' ||
    state === 'NAP'
  );
}

/**
 * Pure Living Neighborhood & NPC Home Routine Controller (Blueprint v1.1 Section 5 & 7B):
 * - Manages permanent Kalibaru resident NPCs bound to fixed HomeIDs
 * - Drives 5-segment daily schedule (06:00-21:00+) with Energy/Hunger/Leisure needs
 * - Evaluates OnBellRung stimuli with exact activity modifiers (LOUNGING_PORCH 1.3x, WATCHING_TV 1.15x,
 *   RESTING_HOME 1.0x, EATING 0.1x, SLEEPING/NAP 0.0x)
 * - Handles post-purchase return-home behavior (85% -> EATING or WATCHING_TV)
 * - Supports distance-based interior culling (data-only timer updates when far from camera)
 */
export class NpcHomeLifeController {
  private readonly config: KalibaruMapConfig;
  private readonly bus: KalibaruEventBus;
  private readonly traffic: DailyTrafficController;
  private readonly rng: () => number;
  private readonly agents: ResidentNpcAgent[] = [];

  constructor(opts: {
    bus: KalibaruEventBus;
    traffic: DailyTrafficController;
    homes?: readonly ResidentialHomeDescriptor[];
    rng?: () => number;
    config?: KalibaruMapConfig;
  }) {
    this.config = opts.config ?? KALIBARU_CONFIG;
    this.bus = opts.bus;
    this.traffic = opts.traffic;
    this.rng = opts.rng ?? Math.random;

    const homes = opts.homes ?? DEFAULT_KALIBARU_HOMES;
    homes.forEach((h, idx) => {
      this.agents.push({
        id: `res_${h.homeId}`,
        name: h.residentName,
        homeId: h.homeId,
        zoneId: h.zoneId,
        role: h.residentRole,
        state: 'SLEEPING',
        previousActivity: 'HOME_IDLE',
        activeSmartObject: 'BEDROOM_BED',
        needs: { energy: 85, hunger: 40 + (idx % 3) * 12, leisure: 55 },
        position: { ...h.houseCenter },
        doorPosition: { ...h.doorPosition },
        homeYaw: h.homeYaw,
        isInsideHouse: true,
        isRendered: false,
        isRegular: false,
        timesServed: 0,
        stateTimerSec: 6 + (idx % 4) * 3,
        bellCooldownSec: 0,
        activeOrderId: null,
        statusBubble: null,
        statusBubbleTimer: 0,
      });
    });
  }

  public getAgents(): readonly ResidentNpcAgent[] {
    return this.agents;
  }

  public getAgentById(id: string): ResidentNpcAgent | undefined {
    return this.agents.find((a) => a.id === id);
  }

  public getAgentByHomeId(homeId: string): ResidentNpcAgent | undefined {
    return this.agents.find((a) => a.homeId === homeId);
  }

  public getAgentByOrderId(orderId: string): ResidentNpcAgent | undefined {
    return this.agents.find((a) => a.activeOrderId === orderId);
  }

  public getBellModifier(state: NPCLifeState): number {
    const map = this.config.npc_home_routine_config.bell_response_modifiers;
    return map[state] ?? 0;
  }

  public setAgentState(agent: ResidentNpcAgent, next: NPCLifeState, bubbleText?: string | null): void {
    if (agent.state === next) return;
    const prev = agent.state;
    const wasInside = agent.isInsideHouse;

    if (
      prev === 'WATCHING_TV' ||
      prev === 'RESTING_HOME' ||
      prev === 'LOUNGING_PORCH' ||
      prev === 'HOME_IDLE' ||
      prev === 'EATING'
    ) {
      agent.previousActivity = prev;
    }

    agent.state = next;
    agent.activeSmartObject = smartObjectForState(next);
    agent.isInsideHouse = isStateIndoors(next);

    if (wasInside && !agent.isInsideHouse && (next === 'EXITING_HOUSE' || next === 'OUTSIDE_ROAM' || next === 'LOUNGING_PORCH')) {
      this.bus.emit('OnNPCExitHouse', { npc: agent, houseId: agent.homeId });
    } else if (!wasInside && agent.isInsideHouse) {
      this.bus.emit('OnNPCEnterHouse', { npc: agent, houseId: agent.homeId });
    }

    if (bubbleText !== undefined) {
      agent.statusBubble = bubbleText;
      agent.statusBubbleTimer = bubbleText ? 3.2 : 0;
    }

    this.bus.emit('OnNPCStateChanged', { npc: agent, newState: next, prevState: prev });
  }

  /**
   * Resets daily schedule at 06:00 while preserving Regular Customer loyalty across days.
   */
  public resetForNewDay(dayNumber: number): void {
    this.agents.forEach((a, idx) => {
      a.activeOrderId = null;
      a.bellCooldownSec = 0;
      a.needs = { energy: 92, hunger: 65, leisure: 50 };
      a.stateTimerSec = 5 + (idx % 3) * 4;
      a.statusBubble = null;
      a.statusBubbleTimer = 0;
      if (dayNumber >= 3 && a.timesServed >= 1) {
        a.isRegular = true;
      }
      // At 06:00 some residents are still sleeping, some just waking up
      const startState: NPCLifeState = idx % 2 === 0 ? 'SLEEPING' : 'WAKE_UP';
      a.state = startState;
      a.previousActivity = 'HOME_IDLE';
      a.activeSmartObject = 'BEDROOM_BED';
      a.isInsideHouse = true;
    });
  }

  /**
   * Updates distance-based rendering flags (with hysteresis) so faraway homes run
   * strictly as lightweight data-only timers (Section 5D Developer Note).
   */
  public updateCullingDistances(cameraOrPlayerPos: Vec3Like): void {
    const cull = this.config.npc_home_routine_config.interior_culling;
    for (const a of this.agents) {
      const d = Math.hypot(cameraOrPlayerPos.x - a.doorPosition.x, cameraOrPlayerPos.z - a.doorPosition.z);
      if (a.isRendered) {
        if (d > cull.render_exit_distance) a.isRendered = false;
      } else if (d < cull.render_enter_distance) {
        a.isRendered = true;
      }
    }
  }

  /**
   * Determines desired scheduled home/outdoor activity based on Section 5B 5-Segment Daily Schedule.
   */
  public pickScheduledState(agent: ResidentNpcAgent, hour: number, index: number): NPCLifeState {
    // Segment 1: 06:00 - 08:30 (Wake up, breakfast, workers/students leave or porch)
    if (hour < 8.5) {
      if (hour < 6.45) return index % 2 === 0 ? 'SLEEPING' : 'WAKE_UP';
      if (hour < 7.3) return 'EATING';
      if (agent.role === 'pekerja' || agent.role === 'pelajar') return 'OUTSIDE_ROAM';
      return index % 2 === 0 ? 'LOUNGING_PORCH' : 'HOME_IDLE';
    }

    // Segment 2: 08:30 - 11:30 (Morning home leisure: watching TV, resting, porch — ideal for cart!)
    if (hour < 11.5) {
      if (agent.role === 'pekerja' && hour < 10.5) return 'OUTSIDE_ROAM';
      const roll = this.rng();
      if (roll < 0.45) return 'WATCHING_TV';
      if (roll < 0.78) return 'LOUNGING_PORCH';
      return 'RESTING_HOME';
    }

    // Segment 3: 11:30 - 14:00 (Lunch & afternoon NAP in bed)
    if (hour < 14.0) {
      if (hour < 12.35) return 'EATING';
      // Roughly half the residents take an afternoon nap (Zzz, 0% bell response!)
      if (agent.needs.energy < 65 || index % 2 === 0) return 'NAP';
      return agent.role === 'bapak_ronda' ? 'OUTSIDE_ROAM' : 'RESTING_HOME';
    }

    // Segment 4: 14:00 - 17:00 (Golden Peak Hour: wake from nap -> TV & Porch!)
    if (hour < 17.0) {
      const roll = this.rng();
      if (roll < 0.5) return 'WATCHING_TV';
      if (roll < 0.85) return 'LOUNGING_PORCH';
      return 'RESTING_HOME';
    }

    // Segment 5: 17:00 - 21:00+ (Return home, lights & TV on, dinner, sleep)
    if (hour < 19.2) {
      return index % 2 === 0 ? 'WATCHING_TV' : 'RESTING_HOME';
    }
    if (hour < 20.5) {
      return 'EATING';
    }
    return 'SLEEPING';
  }

  /**
   * Advances all resident schedules & needs (runs cleanly even when `isRendered === false`).
   */
  public tick(dt: number, hour: number): void {
    const safeDt = Math.max(0, Math.min(0.2, Number.isFinite(dt) ? dt : 0));

    this.agents.forEach((a, idx) => {
      if (a.bellCooldownSec > 0) a.bellCooldownSec = Math.max(0, a.bellCooldownSec - safeDt);
      if (a.statusBubbleTimer > 0) {
        a.statusBubbleTimer = Math.max(0, a.statusBubbleTimer - safeDt);
        if (a.statusBubbleTimer === 0) a.statusBubble = null;
      }

      // Simple energy / hunger / leisure drift
      if (a.state === 'SLEEPING' || a.state === 'NAP') {
        a.needs.energy = Math.min(100, a.needs.energy + 3.2 * safeDt);
        a.needs.hunger = Math.min(100, a.needs.hunger + 0.4 * safeDt);
      } else if (a.state === 'EATING') {
        a.needs.hunger = Math.max(0, a.needs.hunger - 4.0 * safeDt);
      } else {
        a.needs.energy = Math.max(10, a.needs.energy - 0.35 * safeDt);
        a.needs.hunger = Math.min(100, a.needs.hunger + 0.55 * safeDt);
        a.needs.leisure = Math.min(100, a.needs.leisure + (a.state === 'WATCHING_TV' ? 1.5 : -0.4) * safeDt);
      }

      // Do not interrupt active buying / exiting / approaching / returning animations
      if (
        a.state === 'EXITING_HOUSE' ||
        a.state === 'APPROACHING_CART' ||
        a.state === 'BUYING' ||
        a.state === 'RETURNING_HOME'
      ) {
        return;
      }

      a.stateTimerSec -= safeDt;
      if (a.stateTimerSec <= 0) {
        a.stateTimerSec = 14 + (idx % 3) * 6;
        const desired = this.pickScheduledState(a, hour, idx);
        if (desired !== a.state) {
          this.setAgentState(a, desired);
        }
      }
    });
  }

  /**
   * Evaluates `OnBellRung` against every resident whose house/porch lies within `radius`.
   * Applies exact Blueprint v1.1 `bell_response_modifiers` and daily queue/customer caps.
   */
  public handleBellRung(params: {
    bellPos: Vec3Like;
    radius: number;
    hour: number;
    day: number;
    reputation: number;
    currentQueueCount: number;
    todayCustomersTotal: number;
    maxConcurrentQueue: number;
    maxDailyCustomers: number;
  }): BellResponseOutcome {
    const triggeredAgents: ResidentNpcAgent[] = [];
    let ignoredSleepingCount = 0;
    let ignoredEatingCount = 0;

    let openQueueSlots = Math.max(0, params.maxConcurrentQueue - params.currentQueueCount);
    let remainingDailyBudget = Math.max(0, params.maxDailyCustomers - params.todayCustomersTotal);

    for (const a of this.agents) {
      if (a.bellCooldownSec > 0) continue;
      if (
        a.state === 'EXITING_HOUSE' ||
        a.state === 'APPROACHING_CART' ||
        a.state === 'BUYING' ||
        a.state === 'RETURNING_HOME'
      ) {
        continue;
      }

      const refPos = a.isInsideHouse || a.state === 'LOUNGING_PORCH' ? a.doorPosition : a.position;
      const dist = Math.hypot(params.bellPos.x - refPos.x, params.bellPos.z - refPos.z);
      if (dist > params.radius) continue;

      if (a.state === 'SLEEPING' || a.state === 'NAP') {
        ignoredSleepingCount += 1;
        a.statusBubble = '💤 Zzz...';
        a.statusBubbleTimer = 2.4;
        continue;
      }

      if (openQueueSlots <= 0 || remainingDailyBudget <= 0) continue;

      const activityMod = this.getBellModifier(a.state);
      if (activityMod <= 0) continue;

      const source: 'street' | 'house' | 'porch' =
        a.state === 'LOUNGING_PORCH' ? 'porch' : a.isInsideHouse ? 'house' : 'street';

      const chance = this.traffic.computeEffectiveBuyChance({
        source,
        zoneId: a.zoneId,
        hour: params.hour,
        activityModifier: activityMod,
        isRegular: a.isRegular,
        reputation: params.reputation,
      });

      a.bellCooldownSec = 8.0;
      const roll = this.rng();
      if (roll <= chance) {
        const bubble =
          a.state === 'WATCHING_TV'
            ? a.isRegular && params.day >= 3
              ? '📺 Pas lagi nonton TV sambil laper, sini bang!'
              : '📺 Wah ada jualan!'
            : a.state === 'LOUNGING_PORCH'
              ? '👋 Bang! Sini dong!'
              : '🚪 Sebentar bang, mau beli!';

        if (a.isInsideHouse) {
          this.setAgentState(a, 'EXITING_HOUSE', bubble);
        } else {
          this.setAgentState(a, 'APPROACHING_CART', bubble);
        }
        triggeredAgents.push(a);
        openQueueSlots -= 1;
        remainingDailyBudget -= 1;
      } else if (a.state === 'EATING') {
        ignoredEatingCount += 1;
      }
    }

    return { triggeredAgents, ignoredSleepingCount, ignoredEatingCount };
  }

  public markExitedDoorToCart(agentId: string, orderId: string): void {
    const a = this.getAgentById(agentId);
    if (!a) return;
    a.activeOrderId = orderId;
    if (a.state === 'EXITING_HOUSE') {
      this.setAgentState(a, 'APPROACHING_CART', '👋 Bang! Beli dong!');
    }
  }

  public markArrivedAtCart(agentId: string): void {
    const a = this.getAgentById(agentId);
    if (!a) return;
    if (a.state === 'APPROACHING_CART') {
      this.setAgentState(a, 'BUYING');
    }
  }

  /**
   * Blueprint v1.1 Post-Purchase Behavior:
   * 85% return home carrying food/drink and transition into EATING or WATCHING_TV.
   */
  public handlePurchaseCompleted(agentId: string, payment: number, dayNumber: number): CustomerEventRef | null {
    const a = this.getAgentById(agentId);
    if (!a) return null;

    a.timesServed += 1;
    if (dayNumber >= 3 && a.timesServed >= 1) {
      a.isRegular = true;
    }

    const ref: CustomerEventRef = {
      id: a.id,
      name: a.name,
      source: a.previousActivity === 'LOUNGING_PORCH' ? 'porch' : 'house',
      homeId: a.homeId,
      orderId: a.activeOrderId ?? undefined,
      isRegular: a.isRegular,
      activityBeforeCall: a.previousActivity,
    };

    a.activeOrderId = null;
    this.bus.emit('OnCustomerServed', { customer: ref, payment });

    const returnChance = this.config.npc_home_routine_config.post_purchase_behavior.return_home_chance;
    if (this.rng() <= returnChance) {
      this.setAgentState(a, 'RETURNING_HOME', '😋 Makasih bang, bawa pulang dulu!');
    } else {
      this.setAgentState(a, 'LOUNGING_PORCH', '😋 Enak nih, makan di teras!');
    }
    return ref;
  }

  /**
   * Called once the returning NPC reaches their FrontDoor: enters home and resumes
   * EATING / WATCHING_TV (after purchase) or previousActivity (after Lost Customer).
   */
  public handleReachedHomeDoor(agentId: string, boughtFood: boolean): void {
    const a = this.getAgentById(agentId);
    if (!a) return;

    if (boughtFood) {
      const nextStates = this.config.npc_home_routine_config.post_purchase_behavior.preferred_next_states;
      const chosen = nextStates[Math.floor(this.rng() * nextStates.length)] ?? 'EATING';
      this.setAgentState(a, chosen, chosen === 'EATING' ? '🍽️ Enak banget!' : '📺 Lanjut nonton sambil ngemil');
    } else {
      const restore = a.previousActivity || 'HOME_IDLE';
      this.setAgentState(a, restore, null);
    }
  }

  /**
   * Blueprint v1.1 Lost Customer (> 10m away): cancels purchase intent and returns to previous activity.
   */
  public handleLostCustomer(agentId: string): void {
    const a = this.getAgentById(agentId);
    if (!a) return;
    a.activeOrderId = null;
    a.bellCooldownSec = 10.0;
    this.setAgentState(a, 'RETURNING_HOME', '😕 Yah gerobaknya udah jauh...');
  }
}
