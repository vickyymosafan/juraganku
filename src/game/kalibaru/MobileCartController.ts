import type { KalibaruEventBus } from './eventBus';
import { KALIBARU_CONFIG, type PlayerWorkStateMachine } from './workStateMachine';
import type {
  CustomerEventRef,
  GroundSurfaceType,
  KalibaruMapConfig,
  KalibaruZoneDef,
  KalibaruZoneId,
  Vec3Like,
} from './types';

export interface ActiveCallerRecord {
  customer: CustomerEventRef;
  position: Vec3Like;
  calledAtMs: number;
}

export interface CartTelemetrySnapshot {
  position: Vec3Like;
  yaw: number;
  isGrabbed: boolean;
  isParkedAtHome: boolean;
  stamina: number;
  isExhausted: boolean;
  speedMultiplier: number;
  bellCooldownLeft: number;
  bellCooldownTotal: number;
  canRingBell: boolean;
  currentZoneId: KalibaruZoneId;
  currentZoneName: string;
  currentSurface: GroundSurfaceType;
  wheelRotationRad: number;
  activeCallersCount: number;
}

export function resolveKalibaruZone(
  x: number,
  z: number,
  config: KalibaruMapConfig = KALIBARU_CONFIG,
): KalibaruZoneDef {
  for (const zone of config.zones) {
    const b = zone.bounds;
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) {
      return zone;
    }
  }
  return config.zones[config.zones.length - 1];
}

export function resolveSurfaceType(
  x: number,
  z: number,
  isInterior: boolean,
  config: KalibaruMapConfig = KALIBARU_CONFIG,
): GroundSurfaceType {
  if (isInterior) return 'interior';
  return resolveKalibaruZone(x, z, config).surface;
}

/**
 * Pure Mobile Cart Controller implementing Section 4 of Blueprint v1.1:
 * - Push weight (0.7x walk speed, 0.45x when exhausted)
 * - Stamina drain while pushing (1.2/sec) & recovery while stopped/serving (3.5/sec)
 * - Attention Bell (radius 10.5m, cooldown 4.0s) emitting OnBellRung
 * - Stop-to-Serve Loop & Lost Customer cancellation (> 10.0m away from calling NPC)
 * - Surface-aware wheel rotation & home parking detection (`house_yard_slot_01`)
 */
export class MobileCartController {
  private readonly config: KalibaruMapConfig;
  private readonly bus: KalibaruEventBus;
  private readonly fsm: PlayerWorkStateMachine;

  private readonly cartPos: Vec3Like;
  private cartYaw = 0;
  private stamina = 100;
  private bellCooldownLeft = 0;
  private wheelRotationRad = 0;
  private wheelStepAccum = 0;
  private currentZone: KalibaruZoneDef;
  private lastKnownMovedSpeed = 0;

  private readonly activeCallers = new Map<string, ActiveCallerRecord>();
  private readonly onLostCustomer?: (customer: CustomerEventRef) => void;
  private readonly onWheelStep?: (surface: GroundSurfaceType) => void;

  constructor(opts: {
    bus: KalibaruEventBus;
    fsm: PlayerWorkStateMachine;
    config?: KalibaruMapConfig;
    onLostCustomer?: (customer: CustomerEventRef) => void;
    onWheelStep?: (surface: GroundSurfaceType) => void;
  }) {
    this.config = opts.config ?? KALIBARU_CONFIG;
    this.bus = opts.bus;
    this.fsm = opts.fsm;
    this.onLostCustomer = opts.onLostCustomer;
    this.onWheelStep = opts.onWheelStep;

    const home = this.config.cart_config.home_parking_coords;
    this.cartPos = { x: home.x, y: home.y, z: home.z };
    this.currentZone = resolveKalibaruZone(home.x, home.z, this.config);
  }

  public getPosition(): Vec3Like {
    return { ...this.cartPos };
  }

  public getYaw(): number {
    return this.cartYaw;
  }

  public getStamina(): number {
    return this.stamina;
  }

  public setStamina(value: number): void {
    this.stamina = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 100));
  }

  public getBellCooldownLeft(): number {
    return this.bellCooldownLeft;
  }

  public isParkedAtHome(): boolean {
    const home = this.config.cart_config.home_parking_coords;
    const dist = Math.hypot(this.cartPos.x - home.x, this.cartPos.z - home.z);
    return dist <= this.config.cart_config.home_park_radius;
  }

  public canGrabFrom(avatarPos: Vec3Like): boolean {
    if (this.fsm.getState() !== 'OUTSIDE_FREE') return false;
    const dist = Math.hypot(avatarPos.x - this.cartPos.x, avatarPos.z - this.cartPos.z);
    return dist <= this.config.cart_config.grab_max_distance;
  }

  public getWalkSpeedMultiplier(): number {
    if (!this.fsm.isPushingCart()) return 1.0;
    return this.stamina < 5
      ? this.config.cart_config.exhausted_speed_multiplier
      : this.config.cart_config.push_speed_multiplier;
  }

  public resetToHomeParking(): void {
    const home = this.config.cart_config.home_parking_coords;
    this.cartPos.x = home.x;
    this.cartPos.y = home.y;
    this.cartPos.z = home.z;
    this.cartYaw = 0;
    this.stamina = 100;
    this.bellCooldownLeft = 0;
    this.wheelRotationRad = 0;
    this.wheelStepAccum = 0;
    this.activeCallers.clear();
    this.currentZone = resolveKalibaruZone(home.x, home.z, this.config);
  }

  public grabCart(avatarPos: Vec3Like): boolean {
    if (!this.canGrabFrom(avatarPos)) return false;
    return this.fsm.grabCart(this.cartPos);
  }

  public releaseCart(): boolean {
    const state = this.fsm.getState();
    if (state !== 'PUSHING_CART' && state !== 'SERVING_CUSTOMER') return false;
    const atHome = this.isParkedAtHome();
    if (atHome) {
      const home = this.config.cart_config.home_parking_coords;
      this.cartPos.x = home.x;
      this.cartPos.y = home.y;
      this.cartPos.z = home.z;
      this.cartYaw = 0;
    }
    return this.fsm.releaseCart(this.cartPos, atHome);
  }

  public ringBell(nowMs: number = Date.now()): boolean {
    const st = this.fsm.getState();
    if (st !== 'PUSHING_CART' && st !== 'SERVING_CUSTOMER' && st !== 'OUTSIDE_FREE') {
      return false;
    }
    if (this.bellCooldownLeft > 0) return false;

    this.bellCooldownLeft = this.config.cart_config.bell_cooldown_sec;
    this.bus.emit('OnBellRung', {
      position: { ...this.cartPos },
      radius: this.config.cart_config.bell_sound_radius,
      timestampMs: nowMs,
    });
    return true;
  }

  public registerCaller(customer: CustomerEventRef, callerPos: Vec3Like, nowMs: number = Date.now()): void {
    this.activeCallers.set(customer.id, {
      customer,
      position: { ...callerPos },
      calledAtMs: nowMs,
    });
    this.bus.emit('OnCustomerCalled', {
      customer,
      cartPosition: { ...this.cartPos },
    });
  }

  public updateCallerPosition(customerId: string, pos: Vec3Like): void {
    const rec = this.activeCallers.get(customerId);
    if (rec) {
      rec.position.x = pos.x;
      rec.position.y = pos.y;
      rec.position.z = pos.z;
    }
  }

  public clearCaller(customerId: string): void {
    this.activeCallers.delete(customerId);
    if (this.activeCallers.size === 0 && this.fsm.isServingCustomer()) {
      this.fsm.finishServingCustomer(true);
    }
  }

  public getActiveCallers(): ActiveCallerRecord[] {
    return Array.from(this.activeCallers.values());
  }

  /**
   * Advances cart attachment, wheel rotation, stamina drain/recovery, bell cooldown,
   * stop-to-serve transitions, and >10m lost-customer checks.
   */
  public update(params: {
    dt: number;
    avatarPos: Vec3Like;
    avatarYaw: number;
    avatarSpeed: number;
    groundYAtCart: (x: number, z: number) => number;
  }): { zoneChanged: KalibaruZoneDef | null; lostCustomers: CustomerEventRef[] } {
    const dt = Math.max(0, Math.min(0.15, Number.isFinite(params.dt) ? params.dt : 0));
    const lostCustomers: CustomerEventRef[] = [];

    if (this.bellCooldownLeft > 0) {
      this.bellCooldownLeft = Math.max(0, this.bellCooldownLeft - dt);
    }

    const state = this.fsm.getState();
    const isPushing = state === 'PUSHING_CART';
    const isMoving = isPushing && params.avatarSpeed > 0.12;
    this.lastKnownMovedSpeed = isMoving ? params.avatarSpeed : 0;

    if (isPushing) {
      // Cart sits 1.28m directly in front of the avatar along its facing yaw
      const prevX = this.cartPos.x;
      const prevZ = this.cartPos.z;
      const targetX = params.avatarPos.x + Math.sin(params.avatarYaw) * 1.28;
      const targetZ = params.avatarPos.z + Math.cos(params.avatarYaw) * 1.28;
      this.cartPos.x = targetX;
      this.cartPos.z = targetZ;
      this.cartPos.y = params.groundYAtCart(targetX, targetZ);
      this.cartYaw = params.avatarYaw;

      const distMoved = Math.hypot(this.cartPos.x - prevX, this.cartPos.z - prevZ);
      if (distMoved > 0.001) {
        this.wheelRotationRad += distMoved / 0.34;
        this.wheelStepAccum += distMoved;
        if (this.wheelStepAccum >= 0.95) {
          this.wheelStepAccum = 0;
          const surface = resolveSurfaceType(this.cartPos.x, this.cartPos.z, false, this.config);
          this.onWheelStep?.(surface);
        }
      }

      if (isMoving) {
        this.stamina = Math.max(0, this.stamina - this.config.cart_config.stamina_drain_per_sec * dt);
      } else {
        this.stamina = Math.min(100, this.stamina + this.config.cart_config.stamina_recover_per_sec * dt);
      }
    } else {
      // Recover stamina cleanly whenever stopped, serving, roaming freely, or resting
      this.stamina = Math.min(100, this.stamina + this.config.cart_config.stamina_recover_per_sec * dt);
    }

    // Track zone changes for Story Beat triggers (e.g. OnZoneEnter("Kompleks_A"))
    const refPos = this.fsm.isIndoor() ? this.config.cart_config.home_parking_coords : params.avatarPos;
    const nextZone = resolveKalibaruZone(refPos.x, refPos.z, this.config);
    let zoneChanged: KalibaruZoneDef | null = null;
    if (nextZone.id !== this.currentZone.id) {
      this.currentZone = nextZone;
      zoneChanged = nextZone;
      if (nextZone.id === 'zona_2_kompleks_a' || nextZone.id === 'zona_2_kompleks_b') {
        this.fsm.markVisitedKompleks();
      }
    }

    // Stop-to-Serve & Lost Customer check (> 10.0m tolerance while called)
    const cancelDist = this.config.cart_config.customer_cancel_distance;
    for (const [cid, rec] of Array.from(this.activeCallers.entries())) {
      const dist = Math.hypot(this.cartPos.x - rec.position.x, this.cartPos.z - rec.position.z);
      if (dist > cancelDist) {
        this.activeCallers.delete(cid);
        lostCustomers.push(rec.customer);
        this.onLostCustomer?.(rec.customer);
      } else if (isPushing && this.lastKnownMovedSpeed < 0.08 && dist <= 4.2) {
        this.fsm.startServingCustomer();
      }
    }

    // Resume pushing automatically if player starts moving while serving or all callers finished
    if (this.fsm.isServingCustomer() && this.activeCallers.size === 0) {
      this.fsm.finishServingCustomer(true);
    }

    return { zoneChanged, lostCustomers };
  }

  public getTelemetry(): CartTelemetrySnapshot {
    const isIndoor = this.fsm.isIndoor();
    return {
      position: { ...this.cartPos },
      yaw: this.cartYaw,
      isGrabbed: this.fsm.isPushingCart() || this.fsm.isServingCustomer(),
      isParkedAtHome: this.isParkedAtHome(),
      stamina: this.stamina,
      isExhausted: this.stamina < 5,
      speedMultiplier: this.getWalkSpeedMultiplier(),
      bellCooldownLeft: this.bellCooldownLeft,
      bellCooldownTotal: this.config.cart_config.bell_cooldown_sec,
      canRingBell:
        this.bellCooldownLeft <= 0 &&
        (this.fsm.isPushingCart() || this.fsm.isServingCustomer() || this.fsm.getState() === 'OUTSIDE_FREE'),
      currentZoneId: isIndoor ? 'zona_0_rumah' : this.currentZone.id,
      currentZoneName: isIndoor ? 'Rumah Pemain' : this.currentZone.shortLabel,
      currentSurface: isIndoor ? 'interior' : this.currentZone.surface,
      wheelRotationRad: this.wheelRotationRad,
      activeCallersCount: this.activeCallers.size,
    };
  }
}
