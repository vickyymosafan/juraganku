import type {
  CustomerEventRef,
  DailySummaryData,
  DailyTrafficState,
  NPCLifeState,
  ResidentNpcAgent,
  Vec3Like,
} from './types';

export interface KalibaruEventMap {
  OnDayStarted: { dayNumber: number; state: DailyTrafficState; morningHint: string };
  OnMorningPrepCompleted: { loadedStock: number; cash: number };
  OnCartGrabbed: { position: Vec3Like };
  OnCartReleased: { position: Vec3Like; atHome: boolean };
  OnCartParkedAtHome: { position: Vec3Like; parkingSlot: string };
  OnBellRung: { position: Vec3Like; radius: number; timestampMs: number };
  OnNPCEnterHouse: { npc: ResidentNpcAgent; houseId: string };
  OnNPCExitHouse: { npc: ResidentNpcAgent; houseId: string };
  OnNPCStateChanged: { npc: ResidentNpcAgent; newState: NPCLifeState; prevState: NPCLifeState };
  OnCustomerCalled: { customer: CustomerEventRef; cartPosition: Vec3Like };
  OnCustomerServed: { customer: CustomerEventRef; payment: number };
  OnDayEnded: { summary: DailySummaryData };
}

export type KalibaruEventName = keyof KalibaruEventMap;
export type KalibaruEventHandler<K extends KalibaruEventName> = (payload: KalibaruEventMap[K]) => void;

/**
 * Typed Event Bus implementing all 12 Map 1 Distrik Kalibaru v1.1 Blueprint triggers.
 * Decouples PlayerWorkStateMachine, MobileCartController, NpcHomeLifeController,
 * StoryDirector, Three.js Scene, Audio, and HUD.
 */
export class KalibaruEventBus {
  private readonly listeners = new Map<KalibaruEventName, Set<(payload: unknown) => void>>();

  public on<K extends KalibaruEventName>(event: K, handler: KalibaruEventHandler<K>): () => void {
    let bucket = this.listeners.get(event);
    if (!bucket) {
      bucket = new Set();
      this.listeners.set(event, bucket);
    }
    const wrapped = handler as (payload: unknown) => void;
    bucket.add(wrapped);
    return () => {
      bucket?.delete(wrapped);
    };
  }

  public emit<K extends KalibaruEventName>(event: K, payload: KalibaruEventMap[K]): void {
    const bucket = this.listeners.get(event);
    if (!bucket || bucket.size === 0) return;
    for (const fn of Array.from(bucket)) {
      fn(payload);
    }
  }

  public clear(): void {
    this.listeners.clear();
  }
}
