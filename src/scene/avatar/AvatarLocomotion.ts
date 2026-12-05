import * as THREE from 'three';
import { sfx } from '../../game/audio';
import type { CuteAvatarRig } from './CuteAvatarRig';
import type {
  AvatarAnimState,
  AvatarDynamicCollisionHit,
  AvatarInputState,
  WorldAvatarAdapter,
} from './types';

const WALK_SPEED = 4.1;
const SPRINT_SPEED = 7.6;
const CROUCH_SPEED = 2.25;
const ROLL_SPEED = 9.4;
const JUMP_VELOCITY = 7.6;
const GRAVITY = 21.5;
const AVATAR_RADIUS = 0.36;
const COYOTE_MAX = 0.12;
const JUMP_BUFFER_MAX = 0.12;
const ROLL_DURATION = 0.42;
const ROLL_COOLDOWN = 1.05;
const EMOTE_DURATION = 1.2;

/**
 * Frame-rate independent, zero-allocation GTA-style character locomotion:
 * - Camera-relative WASD + analog thumbstick movement
 * - Shift sprint, Space jump (coyote time + jump buffer), C crouch toggle, Q roll/dash, E emote
 * - Smooth AABB + Circle obstacle sliding so character glides past buildings, canals, and poles
 */
export class AvatarLocomotion {
  public readonly position = new THREE.Vector3();
  public yaw = 0;
  public animState: AvatarAnimState = 'idle';
  public grounded = true;
  public crouching = false;
  public speedRatio = 0;
  public currentSpeed = 0;
  public groundY = 0;

  private verticalVelocity = 0;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private rollTimer = 0;
  private rollCooldownTimer = 0;
  private rollDirX = 0;
  private rollDirZ = 1;
  private emoteTimer = 0;
  private knockbackVelX = 0;
  private knockbackVelZ = 0;
  private startleTimer = 0;
  private serveTimer = 0;
  private chatTimer = 0;
  private bellAnimTimer = 0;
  private wakeUpAnimTimer = 0;
  private collisionCooldown = 0;

  // Bed sleeping -> sit up -> step off choreography (zero-alloc)
  private bedMode: 'none' | 'lying' | 'getting_up' = 'none';
  private bedGetUpProgress = 0;
  private bedLandingDustSpawned = false;
  private readonly bedLiePos = new THREE.Vector3();
  private bedLieYaw = Math.PI * 0.5;
  private readonly bedStepOffPos = new THREE.Vector3();
  private bedStepOffYaw = 0.65;
  private onBedGetUpComplete: (() => void) | null = null;

  // Pre-allocated scratch vectors & hit payload (zero per-frame GC allocations)
  private readonly moveDir = new THREE.Vector3();
  private readonly camForward = new THREE.Vector3();
  private readonly camRight = new THREE.Vector3();
  private readonly dynCollisionHitScratch: AvatarDynamicCollisionHit = {
    kind: 'vehicle',
    id: '',
    normalX: 0,
    normalZ: 0,
    speed: 0,
  };

  constructor(adapter: WorldAvatarAdapter) {
    this.position.copy(adapter.spawnPosition);
    this.groundY = adapter.getGroundY(this.position.x, this.position.z);
    this.position.y = this.groundY;
    this.yaw = adapter.spawnYaw;
  }

  public isRolling(): boolean {
    return this.rollTimer > 0;
  }

  public getRollProgress(): number {
    return this.rollTimer > 0 ? 1 - this.rollTimer / ROLL_DURATION : 0;
  }

  public isInBed(): boolean {
    return this.bedMode !== 'none';
  }

  public isLyingInBed(): boolean {
    return this.bedMode === 'lying';
  }

  public getBedGetUpProgress(): number {
    return this.bedGetUpProgress;
  }

  public enterBedSleep(
    liePos: THREE.Vector3,
    lieYaw: number,
    stepOffPos: THREE.Vector3,
    stepOffYaw: number,
  ) {
    this.bedMode = 'lying';
    this.bedGetUpProgress = 0;
    this.bedLandingDustSpawned = false;
    this.onBedGetUpComplete = null;
    this.bedLiePos.copy(liePos);
    this.bedLieYaw = lieYaw;
    this.bedStepOffPos.copy(stepOffPos);
    this.bedStepOffYaw = stepOffYaw;
    this.position.copy(liePos);
    this.groundY = liePos.y;
    this.yaw = lieYaw;
    this.verticalVelocity = 0;
    this.grounded = true;
    this.crouching = false;
    this.rollTimer = 0;
    this.speedRatio = 0;
    this.currentSpeed = 0;
    this.animState = 'sleeping_in_bed';
  }

  public startGetUpFromBed(rig: CuteAvatarRig, onComplete?: () => void): boolean {
    if (this.bedMode !== 'lying') return false;
    this.bedMode = 'getting_up';
    this.bedGetUpProgress = 0;
    this.bedLandingDustSpawned = false;
    this.onBedGetUpComplete = onComplete ?? null;
    this.animState = 'getting_up_from_bed';
    rig.triggerSquash(0.95, 1.07);
    return true;
  }

  public requestJump() {
    this.jumpBufferTimer = JUMP_BUFFER_MAX;
    this.crouching = false;
    this.emoteTimer = 0;
  }

  public toggleCrouch() {
    if (this.rollTimer > 0) return;
    this.crouching = !this.crouching;
    this.emoteTimer = 0;
  }

  public requestRoll(rig: CuteAvatarRig) {
    if (this.rollTimer > 0 || this.rollCooldownTimer > 0) return;
    this.rollTimer = ROLL_DURATION;
    this.rollCooldownTimer = ROLL_COOLDOWN;
    this.crouching = false;
    this.emoteTimer = 0;
    this.rollDirX = Math.sin(this.yaw);
    this.rollDirZ = Math.cos(this.yaw);
    rig.triggerSquash(1.16, 0.84);
    rig.spawnDustBurst(this.position, 4, 1.8);
    sfx.click();
  }

  public triggerEmote(rig: CuteAvatarRig, customSpeech?: string) {
    if (this.rollTimer > 0 || !this.grounded) return;
    this.emoteTimer = EMOTE_DURATION;
    this.crouching = false;
    rig.triggerSquash(0.9, 1.14);
    rig.triggerEmoteSpeech(customSpeech);
    sfx.click();
  }

  public triggerAction(kind: 'serve' | 'chat' | 'startle' | 'ring_bell' | 'wake_up', rig: CuteAvatarRig, customSpeech?: string) {
    this.crouching = false;
    this.emoteTimer = 0;
    if (kind === 'serve') {
      this.serveTimer = 0.72;
      rig.triggerSquash(0.92, 1.12);
    } else if (kind === 'chat') {
      this.chatTimer = 0.95;
      rig.triggerSquash(0.95, 1.06);
    } else if (kind === 'ring_bell') {
      this.bellAnimTimer = 0.52;
      rig.triggerSquash(0.94, 1.1);
    } else if (kind === 'wake_up') {
      this.wakeUpAnimTimer = 0.95;
      rig.triggerSquash(0.94, 1.08);
    } else {
      this.startleTimer = Math.max(this.startleTimer, 0.55);
      this.rollTimer = 0;
      rig.triggerSquash(1.22, 0.78);
    }
    if (customSpeech) {
      rig.triggerEmoteSpeech(customSpeech);
    }
  }

  public teleport(x: number, z: number, yaw: number, adapter: WorldAvatarAdapter) {
    this.bedMode = 'none';
    this.bedGetUpProgress = 0;
    this.onBedGetUpComplete = null;
    const b = adapter.getActiveBounds?.() ?? adapter.bounds;
    this.position.x = THREE.MathUtils.clamp(x, b.minX + AVATAR_RADIUS, b.maxX - AVATAR_RADIUS);
    this.position.z = THREE.MathUtils.clamp(z, b.minZ + AVATAR_RADIUS, b.maxZ - AVATAR_RADIUS);
    this.groundY = adapter.getGroundY(this.position.x, this.position.z);
    this.position.y = this.groundY;
    this.verticalVelocity = 0;
    this.grounded = true;
    this.yaw = yaw;
    this.rollTimer = 0;
    this.emoteTimer = 0;
    this.knockbackVelX = 0;
    this.knockbackVelZ = 0;
    this.startleTimer = 0;
    this.serveTimer = 0;
    this.chatTimer = 0;
    this.bellAnimTimer = 0;
    this.currentSpeed = 0;
    this.speedRatio = 0;
  }

  public update(
    dt: number,
    input: AvatarInputState,
    cameraYaw: number,
    canControl: boolean,
    adapter: WorldAvatarAdapter,
    rig: CuteAvatarRig,
  ) {
    const safeDt = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    if (this.rollCooldownTimer > 0) this.rollCooldownTimer = Math.max(0, this.rollCooldownTimer - safeDt);
    if (this.jumpBufferTimer > 0) this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - safeDt);
    if (this.emoteTimer > 0) this.emoteTimer = Math.max(0, this.emoteTimer - safeDt);
    if (this.startleTimer > 0) this.startleTimer = Math.max(0, this.startleTimer - safeDt);
    if (this.serveTimer > 0) this.serveTimer = Math.max(0, this.serveTimer - safeDt);
    if (this.chatTimer > 0) this.chatTimer = Math.max(0, this.chatTimer - safeDt);
    if (this.bellAnimTimer > 0) this.bellAnimTimer = Math.max(0, this.bellAnimTimer - safeDt);
    if (this.wakeUpAnimTimer > 0) this.wakeUpAnimTimer = Math.max(0, this.wakeUpAnimTimer - safeDt);
    if (this.collisionCooldown > 0) this.collisionCooldown = Math.max(0, this.collisionCooldown - safeDt);

    // 0. Bed Sleeping & Smooth Sit-Up / Step-Off Choreography
    if (this.bedMode === 'lying') {
      this.position.copy(this.bedLiePos);
      this.groundY = this.bedLiePos.y;
      this.yaw = this.bedLieYaw;
      this.speedRatio = 0;
      this.currentSpeed = 0;
      this.animState = 'sleeping_in_bed';
      if (canControl) {
        const fwd = (input.forward ? 1 : 0) - (input.backward ? 1 : 0) - input.joyY;
        const str = (input.right ? 1 : 0) - (input.left ? 1 : 0) + input.joyX;
        if (Math.hypot(fwd, str) > 0.15) {
          adapter.onMovementAttemptWhileLocked?.();
        }
      }
      rig.root.position.copy(this.position);
      rig.root.rotation.y = this.yaw;
      return;
    }

    if (this.bedMode === 'getting_up') {
      this.bedGetUpProgress = Math.min(1, this.bedGetUpProgress + safeDt / 1.35);
      const p = this.bedGetUpProgress;
      this.speedRatio = 0;
      this.currentSpeed = 0;
      this.animState = 'getting_up_from_bed';

      if (p < 0.42) {
        // Phase 1: Sitting up on mattress and turning legs toward bed edge (+Z)
        const t = p / 0.42;
        const smooth = t * t * (3 - 2 * t);
        this.position.copy(this.bedLiePos);
        this.groundY = this.bedLiePos.y;
        const edgeYaw = 0; // Face South (+Z) off the bed
        const diff = Math.atan2(Math.sin(edgeYaw - this.bedLieYaw), Math.cos(edgeYaw - this.bedLieYaw));
        this.yaw = this.bedLieYaw + diff * smooth;
      } else if (p < 0.84) {
        // Phase 2: Hopping gently off mattress down onto the emerald bedroom rug
        const t = (p - 0.42) / 0.42;
        const smooth = t * t * (3 - 2 * t);
        this.position.lerpVectors(this.bedLiePos, this.bedStepOffPos, smooth);
        this.position.y += Math.sin(smooth * Math.PI) * 0.14;
        this.groundY = this.bedStepOffPos.y;
        const diff = Math.atan2(Math.sin(this.bedStepOffYaw), Math.cos(this.bedStepOffYaw));
        this.yaw = diff * smooth;
      } else {
        // Phase 3: Landed on rug, standing tall with joyful morning stretch!
        this.position.copy(this.bedStepOffPos);
        this.groundY = this.bedStepOffPos.y;
        this.yaw = this.bedStepOffYaw;
        if (!this.bedLandingDustSpawned) {
          this.bedLandingDustSpawned = true;
          rig.triggerSquash(1.14, 0.86);
          rig.spawnDustBurst(this.position, 4, 1.1);
        }
      }

      rig.root.position.copy(this.position);
      rig.root.rotation.y = this.yaw;

      if (p >= 1) {
        const doneCb = this.onBedGetUpComplete;
        this.bedMode = 'none';
        this.bedGetUpProgress = 0;
        this.onBedGetUpComplete = null;
        this.wakeUpAnimTimer = 0.45;
        this.grounded = true;
        this.verticalVelocity = 0;
        doneCb?.();
      }
      return;
    }

    const isWakeUpLocked = adapter.isWakeUpLocked?.() ?? false;
    const isPushingCart = adapter.isPushingCart?.() ?? false;
    const speedMultiplier = Math.max(0.25, adapter.getSpeedMultiplier?.() ?? 1.0);
    if (isPushingCart) {
      this.crouching = false;
      this.rollTimer = 0;
      this.jumpBufferTimer = 0;
    }

    // 1. Compute horizontal input relative to camera yaw (GTA-style decoupled movement)
    this.moveDir.set(0, 0, 0);
    if (canControl) {
      // Camera forward on XZ plane: camera sits at (+sin(yaw), +cos(yaw)) looking toward (-sin(yaw), -cos(yaw))
      const sinY = Math.sin(cameraYaw);
      const cosY = Math.cos(cameraYaw);
      this.camForward.set(-sinY, 0, -cosY);
      this.camRight.set(cosY, 0, -sinY);

      let fwd = (input.forward ? 1 : 0) - (input.backward ? 1 : 0) - input.joyY;
      let str = (input.right ? 1 : 0) - (input.left ? 1 : 0) + input.joyX;

      const mag = Math.hypot(fwd, str);
      if (mag > 0.04) {
        if (isWakeUpLocked) {
          // Pressing movement wakes the player from bed seamlessly!
          adapter.onMovementAttemptWhileLocked?.();
        } else {
          if (mag > 1) {
            fwd /= mag;
            str /= mag;
          }
          this.moveDir.addScaledVector(this.camForward, fwd);
          this.moveDir.addScaledVector(this.camRight, str);
          this.emoteTimer = 0;
        }
      }
    }

    const inputLen = isWakeUpLocked ? 0 : Math.min(1, this.moveDir.length());
    const wantSprint = canControl && !isPushingCart && !isWakeUpLocked && (input.sprint || input.joySprint) && inputLen > 0.15;
    if (wantSprint && this.crouching) this.crouching = false;

    // 2. Horizontal velocity (Roll overrides standard steering briefly)
    if (this.rollTimer > 0 && !isPushingCart) {
      this.rollTimer = Math.max(0, this.rollTimer - safeDt);
      const rollFalloff = 0.55 + 0.45 * (this.rollTimer / ROLL_DURATION);
      this.position.x += this.rollDirX * ROLL_SPEED * rollFalloff * safeDt;
      this.position.z += this.rollDirZ * ROLL_SPEED * rollFalloff * safeDt;
      this.speedRatio = 1;
      this.currentSpeed = ROLL_SPEED * rollFalloff;
    } else if (inputLen > 0.02) {
      const baseSpeed = wantSprint ? SPRINT_SPEED : this.crouching ? CROUCH_SPEED : WALK_SPEED;
      const targetSpeed = baseSpeed * speedMultiplier;
      const moveStep = targetSpeed * inputLen * safeDt;
      const invLen = 1 / this.moveDir.length();
      const dirX = this.moveDir.x * invLen;
      const dirZ = this.moveDir.z * invLen;

      this.position.x += dirX * moveStep;
      this.position.z += dirZ * moveStep;

      // Smoothly rotate character toward movement direction (slightly heavier steering with cart)
      const targetYaw = Math.atan2(dirX, dirZ);
      const diff = Math.atan2(Math.sin(targetYaw - this.yaw), Math.cos(targetYaw - this.yaw));
      const turnRate = isPushingCart ? 9.5 : 15;
      this.yaw += diff * (1 - Math.exp(-turnRate * safeDt));
      this.speedRatio = inputLen;
      this.currentSpeed = targetSpeed * inputLen;
    } else {
      this.speedRatio = 0;
      this.currentSpeed = 0;
    }

    // Integrate decaying vehicle collision pushback impulse
    if (this.knockbackVelX !== 0 || this.knockbackVelZ !== 0) {
      this.position.x += this.knockbackVelX * safeDt;
      this.position.z += this.knockbackVelZ * safeDt;
      const kbDecay = Math.exp(-9.5 * safeDt);
      this.knockbackVelX *= kbDecay;
      this.knockbackVelZ *= kbDecay;
      if (Math.abs(this.knockbackVelX) < 0.02) this.knockbackVelX = 0;
      if (Math.abs(this.knockbackVelZ) < 0.02) this.knockbackVelZ = 0;
    }

    // 3. Resolve world bounds + solid AABB/Circle/Dynamic collisions (smooth wall sliding!)
    this.resolveCollisions(adapter, rig);

    // 4. Vertical physics (ground lookup + coyote time + jump buffer + gravity)
    const nextGroundY = adapter.getGroundY(this.position.x, this.position.z);
    this.groundY = nextGroundY;

    if (this.grounded) {
      this.coyoteTimer = COYOTE_MAX;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - safeDt);
    }

    if (canControl && !isPushingCart && !isWakeUpLocked && this.jumpBufferTimer > 0 && this.coyoteTimer > 0 && this.rollTimer <= 0) {
      this.verticalVelocity = JUMP_VELOCITY;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      rig.triggerSquash(0.84, 1.22);
      rig.spawnDustBurst(this.position, 4, 1.5);
      sfx.click();
    }

    if (!this.grounded) {
      this.verticalVelocity -= GRAVITY * safeDt;
      this.position.y += this.verticalVelocity * safeDt;
      if (this.position.y <= nextGroundY) {
        this.position.y = nextGroundY;
        const impact = Math.min(1, Math.abs(this.verticalVelocity) / 10);
        this.verticalVelocity = 0;
        this.grounded = true;
        rig.triggerSquash(1 + 0.2 * impact, 1 - 0.18 * impact);
        rig.spawnDustBurst(this.position, 4, 1.4);
      }
    } else {
      // Smooth step-up / ramp follow along sidewalks & curbs
      const diffY = nextGroundY - this.position.y;
      if (diffY < -0.55) {
        // Stepped off a high ledge -> fall naturally
        this.grounded = false;
      } else {
        this.position.y += diffY * (1 - Math.exp(-22 * safeDt));
      }
    }

    // 5. Derive animation state
    if (isWakeUpLocked || this.wakeUpAnimTimer > 0) {
      this.animState = 'wake_up';
    } else if (this.rollTimer > 0) {
      this.animState = 'roll';
    } else if (!this.grounded) {
      this.animState = this.verticalVelocity > 0.25 ? 'jump_up' : 'fall';
    } else if (this.startleTimer > 0) {
      this.animState = 'startle';
    } else if (this.bellAnimTimer > 0) {
      this.animState = 'ring_bell';
    } else if (this.serveTimer > 0) {
      this.animState = 'serve';
    } else if (isPushingCart) {
      this.animState = this.speedRatio > 0.04 ? 'push_walk' : 'push_idle';
    } else if (this.chatTimer > 0 && this.speedRatio < 0.15) {
      this.animState = 'chat';
    } else if (this.crouching) {
      this.animState = 'crouch';
    } else if (this.emoteTimer > 0 && this.speedRatio < 0.05) {
      this.animState = 'emote';
    } else if (this.speedRatio > 0.05) {
      this.animState = wantSprint ? 'sprint' : 'walk';
    } else {
      this.animState = 'idle';
    }

    // Apply transform directly onto rig root
    rig.root.position.copy(this.position);
    rig.root.rotation.y = this.yaw;
  }

  private resolveCollisions(adapter: WorldAvatarAdapter, rig: CuteAvatarRig) {
    const b = adapter.getActiveBounds?.() ?? adapter.bounds;
    this.position.x = THREE.MathUtils.clamp(this.position.x, b.minX + AVATAR_RADIUS, b.maxX - AVATAR_RADIUS);
    this.position.z = THREE.MathUtils.clamp(this.position.z, b.minZ + AVATAR_RADIUS, b.maxZ - AVATAR_RADIUS);

    // 2 solver passes eliminate corner jitter when wedged between 2 obstacles
    const boxes = adapter.getObstacleBoxes();
    const dynBoxes = adapter.getDynamicObstacleBoxes?.();
    const circles = adapter.getObstacleCircles();
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < boxes.length; i++) {
        const box = boxes[i];
        const closestX = THREE.MathUtils.clamp(this.position.x, box.minX, box.maxX);
        const closestZ = THREE.MathUtils.clamp(this.position.z, box.minZ, box.maxZ);
        const dx = this.position.x - closestX;
        const dz = this.position.z - closestZ;
        const distSq = dx * dx + dz * dz;
        if (distSq < AVATAR_RADIUS * AVATAR_RADIUS) {
          if (distSq > 1e-6) {
            const dist = Math.sqrt(distSq);
            const push = AVATAR_RADIUS - dist;
            this.position.x += (dx / dist) * push;
            this.position.z += (dz / dist) * push;
          } else {
            // Inside box center fallback: push out along shallowest axis
            const left = Math.abs(this.position.x - box.minX);
            const right = Math.abs(box.maxX - this.position.x);
            const top = Math.abs(this.position.z - box.minZ);
            const bot = Math.abs(box.maxZ - this.position.z);
            const m = Math.min(left, right, top, bot);
            if (m === left) this.position.x = box.minX - AVATAR_RADIUS;
            else if (m === right) this.position.x = box.maxX + AVATAR_RADIUS;
            else if (m === top) this.position.z = box.minZ - AVATAR_RADIUS;
            else this.position.z = box.maxZ + AVATAR_RADIUS;
          }
        }
      }

      if (dynBoxes && dynBoxes.length > 0) {
        for (let i = 0; i < dynBoxes.length; i++) {
          const box = dynBoxes[i];
          if (this.position.y >= (box.maxY ?? 2.0)) continue;
          const closestX = THREE.MathUtils.clamp(this.position.x, box.minX, box.maxX);
          const closestZ = THREE.MathUtils.clamp(this.position.z, box.minZ, box.maxZ);
          const dx = this.position.x - closestX;
          const dz = this.position.z - closestZ;
          const distSq = dx * dx + dz * dz;
          if (distSq < AVATAR_RADIUS * AVATAR_RADIUS) {
            let nx = 0;
            let nz = 0;
            if (distSq > 1e-6) {
              const dist = Math.sqrt(distSq);
              const push = AVATAR_RADIUS - dist;
              nx = dx / dist;
              nz = dz / dist;
              this.position.x += nx * push;
              this.position.z += nz * push;
            } else {
              const left = Math.abs(this.position.x - box.minX);
              const right = Math.abs(box.maxX - this.position.x);
              const top = Math.abs(this.position.z - box.minZ);
              const bot = Math.abs(box.maxZ - this.position.z);
              const m = Math.min(left, right, top, bot);
              if (m === left) {
                this.position.x = box.minX - AVATAR_RADIUS;
                nx = -1;
              } else if (m === right) {
                this.position.x = box.maxX + AVATAR_RADIUS;
                nx = 1;
              } else if (m === top) {
                this.position.z = box.minZ - AVATAR_RADIUS;
                nz = -1;
              } else {
                this.position.z = box.maxZ + AVATAR_RADIUS;
                nz = 1;
              }
            }

            if (box.kind !== 'npc') {
              this.rollTimer = 0;
              const speed = box.speed ?? 0;
              const pushMag =
                box.kind === 'parked_vehicle'
                  ? 3.4
                  : THREE.MathUtils.clamp(4.0 + speed * 0.38, 4.0, 6.6);
              this.knockbackVelX = nx * pushMag;
              this.knockbackVelZ = nz * pushMag;
              this.startleTimer = Math.max(this.startleTimer, 0.5);
              rig.triggerSquash(1.22, 0.78);
              if (this.collisionCooldown <= 0) {
                this.collisionCooldown = 0.85;
                this.dynCollisionHitScratch.kind = box.kind;
                this.dynCollisionHitScratch.id = box.id;
                this.dynCollisionHitScratch.normalX = nx;
                this.dynCollisionHitScratch.normalZ = nz;
                this.dynCollisionHitScratch.speed = speed;
                adapter.onDynamicCollision?.(this.dynCollisionHitScratch);
              }
            }
          }
        }
      }

      for (let i = 0; i < circles.length; i++) {
        const c = circles[i];
        const dx = this.position.x - c.x;
        const dz = this.position.z - c.z;
        const minR = c.radius + AVATAR_RADIUS;
        const distSq = dx * dx + dz * dz;
        if (distSq < minR * minR) {
          const dist = Math.sqrt(distSq) || 0.001;
          const push = minR - dist;
          this.position.x += (dx / dist) * push;
          this.position.z += (dz / dist) * push;
        }
      }
    }

    this.position.x = THREE.MathUtils.clamp(this.position.x, b.minX + AVATAR_RADIUS, b.maxX - AVATAR_RADIUS);
    this.position.z = THREE.MathUtils.clamp(this.position.z, b.minZ + AVATAR_RADIUS, b.maxZ - AVATAR_RADIUS);
  }
}
