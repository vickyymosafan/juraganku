import type { DailyTrafficController } from './dailyTrafficController';
import type { KalibaruEventBus } from './eventBus';
import { KALIBARU_CONFIG, type PlayerWorkStateMachine } from './workStateMachine';
import type {
  DailyTrafficState,
  KalibaruZoneId,
  ObjectiveSnapshot,
  StoryMonologueEvent,
  StoryPhaseId,
} from './types';

/**
 * Story Beat Sheet & Narrative Director for Map 1: Distrik Kalibaru (Blueprint v1.1 Section 2):
 * - Drives all 6 Day 1 phases (Wake Up -> Morning Prep -> Cart Dispatch -> First Route -> Slow Burn Shift -> Closing & Rest)
 * - Emits authentic Indonesian monologues for Day 1, Day 2, and Day 3 (including TV-watching regular customer line!)
 * - Manages Objective Tracker visibility (auto-visible Day 1-2, user-toggleable/hideable Day 3+)
 */
export class KalibaruStoryDirector {
  private readonly bus: KalibaruEventBus;
  private readonly fsm: PlayerWorkStateMachine;
  private readonly traffic: DailyTrafficController;
  private readonly onMonologue?: (m: StoryMonologueEvent) => void;
  private readonly onObjectiveChanged?: (obj: ObjectiveSnapshot) => void;

  private day = 1;
  private phase: StoryPhaseId = 'wake_up';
  private passByWithoutBuyCount = 0;
  private firedMonologues = new Set<string>();
  private trackerHiddenByUser = false;
  private unsubscribers: (() => void)[] = [];

  constructor(opts: {
    bus: KalibaruEventBus;
    fsm: PlayerWorkStateMachine;
    traffic: DailyTrafficController;
    onMonologue?: (m: StoryMonologueEvent) => void;
    onObjectiveChanged?: (obj: ObjectiveSnapshot) => void;
  }) {
    this.bus = opts.bus;
    this.fsm = opts.fsm;
    this.traffic = opts.traffic;
    this.onMonologue = opts.onMonologue;
    this.onObjectiveChanged = opts.onObjectiveChanged;

    this.bindBusEvents();
  }

  private bindBusEvents(): void {
    this.unsubscribers.push(
      this.bus.on('OnDayStarted', ({ dayNumber, state, morningHint }) => {
        this.day = dayNumber;
        this.phase = 'wake_up';
        this.passByWithoutBuyCount = 0;
        this.triggerWakeUpMonologue(dayNumber, state, morningHint);
        this.emitObjective();
      }),
      this.bus.on('OnMorningPrepCompleted', () => {
        if (this.phase === 'morning_prep' || this.phase === 'wake_up') {
          this.phase = 'cart_dispatch';
          this.emitObjective();
        }
      }),
      this.bus.on('OnCartGrabbed', () => {
        if (this.phase === 'cart_dispatch') {
          this.phase = 'first_route';
          this.emitObjective();
        }
      }),
      this.bus.on('OnCustomerServed', ({ customer }) => {
        if (this.phase === 'first_route' || this.phase === 'cart_dispatch') {
          this.phase = 'slow_burn_shift';
          this.emitObjective();
        }
        if (this.day >= 3 && customer.isRegular) {
          this.emitMonologueOnce(`day3_regular_${customer.id}`, {
            id: `day3_regular_${customer.id}`,
            speaker: customer.name,
            role: 'Pelanggan Langganan Kompleks',
            emoji: '🏡',
            badge: `Hari ${this.day} · Langganan`,
            text: 'Eh, yang jualan kemarin ya? Pas banget lagi nonton TV sambil laper, sini bang beli satu!',
            persona: 'customer',
          });
        }
      }),
      this.bus.on('OnDayEnded', () => {
        this.phase = 'closing_rest';
        this.emitObjective();
      }),
    );
  }

  public dispose(): void {
    for (const unsub of this.unsubscribers) unsub();
    this.unsubscribers = [];
  }

  public hydrate(day: number, phase?: StoryPhaseId): void {
    this.day = Math.max(1, day);
    if (phase) {
      this.phase = phase;
    } else {
      const st = this.fsm.getState();
      if (st === 'BEDROOM_WAKEUP') this.phase = 'wake_up';
      else if (st === 'HOUSE_ROAM') this.phase = this.fsm.getSnapshot().morningPrepDone ? 'cart_dispatch' : 'morning_prep';
      else if (st === 'OUTSIDE_FREE') this.phase = 'cart_dispatch';
      else this.phase = this.fsm.getSnapshot().hasVisitedKompleks ? 'slow_burn_shift' : 'first_route';
    }
    this.emitObjective();
  }

  public getPhase(): StoryPhaseId {
    return this.phase;
  }

  public getDay(): number {
    return this.day;
  }

  public setTrackerHidden(hidden: boolean): void {
    if (this.day <= 2) {
      this.trackerHiddenByUser = false;
      return;
    }
    this.trackerHiddenByUser = hidden;
    this.emitObjective();
  }

  public isTrackerVisible(): boolean {
    if (this.day <= 2) return true;
    return !this.trackerHiddenByUser;
  }

  private emitMonologueOnce(key: string, event: StoryMonologueEvent): void {
    if (this.firedMonologues.has(key)) return;
    this.firedMonologues.add(key);
    this.onMonologue?.(event);
  }

  private triggerWakeUpMonologue(dayNumber: number, state: DailyTrafficState, morningHint: string): void {
    if (dayNumber === 1) {
      this.emitMonologueOnce('day1_wakeup', {
        id: 'day1_wakeup',
        speaker: 'Juragan Muda',
        role: 'Kamar Tidur · 06:00',
        emoji: '🌅',
        badge: 'Hari 1 · Bangun Pagi',
        text: 'Hoam... udah pagi ya, jam 6. Badan masih pengen rebahan di kasur, tapi kalau nggak cepat bangun dan dorong gerobak, hari ini mau makan apa?',
        persona: 'player',
      });
      return;
    }

    if (dayNumber === 2) {
      this.emitMonologueOnce('day2_wakeup', {
        id: 'day2_wakeup',
        speaker: 'Juragan Muda',
        role: `Kamar Tidur · 06:00 (${this.traffic.getStatusLabel(state)})`,
        emoji: '🌤️',
        badge: 'Hari 2 · Pagi Baru',
        text: `Pagi baru di Kalibaru. Masih rebahan sebentar... kemarin masih sepi, semoga hari ini lebih lumayan deh. (${morningHint})`,
        persona: 'player',
      });
      return;
    }

    this.emitMonologueOnce(`day_${dayNumber}_wakeup`, {
      id: `day_${dayNumber}_wakeup`,
      speaker: 'Juragan Muda',
      role: `Kamar Tidur · 06:00 (${this.traffic.getStatusLabel(state)})`,
      emoji: state === 'BUSY' ? '🔥' : state === 'MODERATE' ? '☀️' : '🌥️',
      badge: `Hari ${dayNumber} · ${this.traffic.getStatusLabel(state)}`,
      text: morningHint,
      persona: 'player',
    });
  }

  public notifyExitedBedroom(): void {
    if (this.phase === 'wake_up') {
      this.phase = 'morning_prep';
      this.emitObjective();
    }
  }

  public notifyExitedFrontDoor(): void {
    if (this.phase === 'morning_prep' || this.phase === 'wake_up') {
      this.phase = 'cart_dispatch';
    }
    if (this.day === 1) {
      this.emitMonologueOnce('day1_front_door', {
        id: 'day1_front_door',
        speaker: 'Juragan Muda',
        role: 'Halaman Rumah',
        emoji: '🛒',
        badge: 'Hari 1 · Berangkat Keliling',
        text: 'Gerobak udah siap. Nggak mungkin nunggu pembeli datang ke rumah, harus didorong keliling ke jalan sama masuk kompleks.',
        persona: 'player',
      });
    }
    this.emitObjective();
  }

  public notifyZoneEntered(zoneId: KalibaruZoneId): void {
    if ((zoneId === 'zona_2_kompleks_a' || zoneId === 'zona_2_kompleks_b') && this.phase === 'first_route') {
      this.emitMonologueOnce('day1_kompleks_a', {
        id: 'day1_kompleks_a',
        speaker: 'Juragan Muda',
        role: 'Kompleks Perumahan A',
        emoji: '🔔',
        badge: 'Hari 1 · Rute Pertama',
        text: 'Nah, ini Kompleks A! Tekan [Space] atau tombol 🔔 buat bunyiin penanda jualan. Kalau ada warga memanggil, langsung berhenti buat layani!',
        persona: 'player',
      });
    }
  }

  public notifyPedestrianPassedWithoutBuying(): void {
    if (this.day !== 1) return;
    this.passByWithoutBuyCount += 1;
    if (this.passByWithoutBuyCount >= 2) {
      this.emitMonologueOnce('day1_passby_hint', {
        id: 'day1_passby_hint',
        speaker: 'Juragan Muda',
        role: 'Distrik Kalibaru',
        emoji: '💭',
        badge: 'Hari 1 · Sabar Merintis',
        text: 'Belum ada yang mampir... wajar sih, hari pertama. Coba masuk lebih dalam ke kompleks dan bunyiin terus penandanya, siapa tahu yang lagi santai di dalam rumah mau keluar.',
        persona: 'player',
      });
    }
  }

  public checkClosingCondition(hour: number, totalStock: number): boolean {
    const closingHour = KALIBARU_CONFIG.starting_spawn.closing_hour;
    const isClosing = hour >= closingHour || (this.fsm.getSnapshot().morningPrepDone && totalStock <= 0);
    if (isClosing && this.phase !== 'closing_rest') {
      this.phase = 'closing_rest';
      this.emitMonologueOnce(`day_${this.day}_closing`, {
        id: `day_${this.day}_closing`,
        speaker: 'Juragan Muda',
        role: totalStock <= 0 ? 'Stok Gerobak Habis' : 'Sore Hari · Golden Hour',
        emoji: '🌇',
        badge: `Hari ${this.day} · Waktunya Pulang`,
        text:
          totalStock <= 0
            ? 'Alhamdulillah dagangan hari ini habis! Ayo dorong gerobak pulang, parkir di halaman, lalu istirahat di kamar.'
            : 'Matahari mulai turun dan lampu rumah warga udah pada nyala. Saatnya dorong gerobak pulang, parkir, dan tidur buat lihat rekap hari ini.',
        persona: 'player',
      });
      this.emitObjective();
    }
    return isClosing;
  }

  public getCurrentObjective(): ObjectiveSnapshot {
    const canHide = this.day >= 3;
    const visibleByDefault = this.isTrackerVisible();

    switch (this.phase) {
      case 'wake_up':
        return {
          phase: 'wake_up',
          badge: `Hari ${this.day} · 1/6`,
          title: 'Bangun Pagi (06:00)',
          description: 'Tekan [E], klik tombol di bawah, atau gerakkan WASD untuk bangun dari kasur.',
          ctaLabel: 'Bangun dari Kasur',
          visibleByDefault,
          canHide,
        };
      case 'morning_prep':
        return {
          phase: 'morning_prep',
          badge: `Hari ${this.day} · 2/6`,
          title: 'Persiapan Pagi',
          description: 'Hampiri Meja Persiapan di ruang tengah, cek modal & muat bahan ke kotak gerobak ([E]).',
          ctaLabel: 'Siapkan Bahan',
          visibleByDefault,
          canHide,
        };
      case 'cart_dispatch':
        return {
          phase: 'cart_dispatch',
          badge: `Hari ${this.day} · 3/6`,
          title: 'Berangkat Keliling',
          description: this.fsm.isIndoor()
            ? 'Keluar lewat Pintu Depan ([E]) menuju halaman parkir gerobak.'
            : 'Pegang gagang gerobak ([F] / [E]) dan dorong keluar pagar menuju jalan.',
          ctaLabel: this.fsm.isIndoor() ? 'Keluar Pintu' : 'Ambil Gerobak',
          visibleByDefault,
          canHide,
        };
      case 'first_route':
        return {
          phase: 'first_route',
          badge: `Hari ${this.day} · 4/6`,
          title: 'Keliling Kompleks A',
          description: 'Dorong gerobak masuk ke Kompleks Perumahan A (utara) & bunyikan penanda jualan ([Space] / 🔔).',
          ctaLabel: 'Bunyikan Penanda',
          visibleByDefault,
          canHide,
        };
      case 'slow_burn_shift':
        return {
          phase: 'slow_burn_shift',
          badge: `Hari ${this.day} · 5/6`,
          title: 'Layani Warga Kalibaru',
          description: 'Keliling kompleks & pos ronda, bunyikan penanda, berhenti saat dipanggil hingga 17:00 atau stok habis.',
          ctaLabel: 'Bunyikan Penanda',
          visibleByDefault,
          canHide,
        };
      case 'closing_rest':
      default:
        return {
          phase: 'closing_rest',
          badge: `Hari ${this.day} · 6/6`,
          title: 'Pulang & Istirahat',
          description: this.fsm.isIndoor()
            ? 'Hampiri kasur di kamar tidur lalu tekan [E] untuk tidur & lihat Rekap Harian.'
            : 'Dorong gerobak pulang, parkir di halaman rumah, lalu masuk kamar untuk tidur.',
          ctaLabel: this.fsm.isIndoor() ? 'Tidur & Rekap' : 'Pulang ke Rumah',
          visibleByDefault,
          canHide,
        };
    }
  }

  private emitObjective(): void {
    this.onObjectiveChanged?.(this.getCurrentObjective());
  }
}
