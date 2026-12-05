import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { MaterialLibrary } from '../materials';
import { AvatarCameraRig } from './AvatarCameraRig';
import { AvatarLocomotion } from './AvatarLocomotion';
import { AvatarOverlay } from './AvatarOverlay';
import { CuteAvatarRig } from './CuteAvatarRig';
import type {
  AvatarCameraMode,
  AvatarInputState,
  AvatarInteractionTarget,
  AvatarQaSnapshot,
  WorldAvatarAdapter,
} from './types';

function isTypingInFormField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/**
 * Universal Playable Chibi Avatar System shared across all maps (Map 1 Distrik Kalibaru,
 * Map 2 Alun-Alun Situbondo, and every future map in MapRegistry).
 *
 * - Default mode on map entry: `tpp-follow` (Third-Person Perspective, full character visible)
 * - Toggle mode via `+` (`+` / `=` / `NumpadAdd` or compact HUD pill) <-> `free-orbit` (OrbitControls)
 * - Full GTA-style movement: WASD, Shift sprint, Space jump, C crouch, Q roll/dash, E interact/emote
 */
export class UniversalAvatarSystem {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly adapter: WorldAvatarAdapter;

  private readonly rig: CuteAvatarRig;
  private readonly locomotion: AvatarLocomotion;
  private readonly cameraRig: AvatarCameraRig;
  private readonly overlay: AvatarOverlay;

  private readonly input: AvatarInputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
    crouch: false,
    joyX: 0,
    joyY: 0,
    joySprint: false,
  };

  private nearestTarget: AvatarInteractionTarget | null = null;
  private nearestScanTimer = 0;

  constructor(opts: {
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    canvas: HTMLCanvasElement;
    mats: MaterialLibrary;
    labelsLayer: HTMLElement;
    overlayHost: HTMLElement;
    adapter: WorldAvatarAdapter;
    initialMode?: AvatarCameraMode;
  }) {
    this.scene = opts.scene;
    this.camera = opts.camera;
    this.adapter = opts.adapter;

    const params = new URLSearchParams(window.location.search);
    const qaAvatarParam = params.get('qaAvatar');
    const resolvedInitialMode: AvatarCameraMode =
      qaAvatarParam === 'free'
        ? 'free-orbit'
        : qaAvatarParam === 'tpp'
          ? 'tpp-follow'
          : (opts.initialMode ?? 'tpp-follow');

    this.rig = new CuteAvatarRig(opts.scene, opts.mats, opts.labelsLayer);
    this.locomotion = new AvatarLocomotion(opts.adapter);
    this.rig.root.position.copy(this.locomotion.position);
    this.rig.root.rotation.y = this.locomotion.yaw;

    this.cameraRig = new AvatarCameraRig(
      opts.camera,
      opts.controls,
      opts.canvas,
      opts.adapter,
      resolvedInitialMode,
    );

    this.overlay = new AvatarOverlay(opts.overlayHost, this.input, {
      onToggleCamera: () => this.toggleCameraMode(),
      onJump: () => this.handleSpaceOrJump(),
      onToggleCrouch: () => this.locomotion.toggleCrouch(),
      onRoll: () => this.locomotion.requestRoll(this.rig),
      onInteractOrEmote: () => this.triggerInteractOrEmote(),
      onRingBell: () => this.triggerVendorBell(),
      onToggleCart: () => this.adapter.onToggleCart?.(),
    });

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clearInputs);

    this.syncOverlayImmediate();
    this.exposeQaHook();
  }

  public getCameraMode(): AvatarCameraMode {
    return this.cameraRig.mode;
  }

  public isTppActive(): boolean {
    return this.cameraRig.mode === 'tpp-follow';
  }

  public shouldBlockWorldPick(): boolean {
    return this.cameraRig.mode === 'tpp-follow';
  }

  public syncBaseFov(fov: number) {
    this.cameraRig.syncBaseFov(fov);
  }

  public setCameraMode(mode: AvatarCameraMode, snap = false) {
    this.cameraRig.setMode(mode, this.locomotion.position, snap);
    if (mode === 'free-orbit') {
      this.clearInputs();
    }
    this.syncOverlayImmediate();
  }

  public toggleCameraMode(): AvatarCameraMode {
    const next = this.cameraRig.toggleMode(this.locomotion.position);
    if (next === 'free-orbit') {
      this.clearInputs();
    }
    this.syncOverlayImmediate();
    return next;
  }

  public getPosition(): THREE.Vector3 {
    return this.locomotion.position;
  }

  public getYaw(): number {
    return this.locomotion.yaw;
  }

  public getCurrentSpeed(): number {
    return this.locomotion.currentSpeed;
  }

  public enterBedSleep(
    liePos: THREE.Vector3,
    lieYaw: number,
    stepOffPos: THREE.Vector3,
    stepOffYaw: number,
    snapCamera = true,
  ) {
    this.locomotion.enterBedSleep(liePos, lieYaw, stepOffPos, stepOffYaw);
    this.rig.root.position.copy(this.locomotion.position);
    this.rig.root.rotation.y = this.locomotion.yaw;
    if (snapCamera) {
      this.rig.snapSleepingPose();
      this.cameraRig.setYawPitch(stepOffYaw + Math.PI, 0.22);
      if (this.cameraRig.mode === 'tpp-follow') {
        this.cameraRig.snapToTpp(this.locomotion.position);
      }
    }
    this.syncOverlayImmediate();
  }

  public startGetUpFromBed(onComplete?: () => void): boolean {
    const started = this.locomotion.startGetUpFromBed(this.rig, () => {
      this.cameraRig.setYawPitch(this.locomotion.yaw + Math.PI, 0.22);
      this.syncOverlayImmediate();
      onComplete?.();
    });
    if (started) {
      this.syncOverlayImmediate();
    }
    return started;
  }

  public isInBed(): boolean {
    return this.locomotion.isInBed();
  }

  public isLyingInBed(): boolean {
    return this.locomotion.isLyingInBed();
  }

  public getBedGetUpProgress(): number {
    return this.locomotion.getBedGetUpProgress();
  }

  public teleport(x: number, z: number, yaw = 0, snapCamera = true) {
    this.locomotion.teleport(x, z, yaw, this.adapter);
    this.rig.root.position.copy(this.locomotion.position);
    this.rig.root.rotation.y = this.locomotion.yaw;
    if (snapCamera) {
      this.cameraRig.setYawPitch(yaw + Math.PI, this.adapter.isIndoor?.() ? 0.2 : 0.34);
      if (this.cameraRig.mode === 'tpp-follow') {
        this.cameraRig.snapToTpp(this.locomotion.position);
      }
    }
  }

  private resolveOverlayContext(): 'sleeping_in_bed' | 'indoor' | 'pushing_cart' | 'outdoor' {
    if (this.locomotion.isLyingInBed()) return 'sleeping_in_bed';
    if (this.adapter.isIndoor?.()) return 'indoor';
    if (this.adapter.isPushingCart?.()) return 'pushing_cart';
    return 'outdoor';
  }

  private syncOverlayImmediate() {
    this.overlay.sync(
      this.cameraRig.mode,
      this.cameraRig.pointerLocked,
      this.cameraRig.mode === 'tpp-follow' ? this.nearestTarget : null,
      this.locomotion.crouching,
      false,
      this.adapter.getCartHudState?.() ?? null,
      this.resolveOverlayContext(),
    );
  }

  public triggerAction(kind: 'serve' | 'chat' | 'startle' | 'ring_bell' | 'wake_up', customSpeech?: string) {
    this.locomotion.triggerAction(kind, this.rig, customSpeech);
  }

  public triggerVendorBell(): boolean {
    if (this.adapter.isInteractionBlocked()) return false;
    const rung = this.adapter.onRingBell?.() ?? false;
    if (rung) {
      this.locomotion.triggerAction('ring_bell', this.rig, '🔔 Ting! Es & gorengan hangat!');
    }
    return rung;
  }

  private handleSpaceOrJump() {
    if (this.adapter.isInteractionBlocked()) return;
    if (this.adapter.isWakeUpLocked?.()) {
      this.adapter.onMovementAttemptWhileLocked?.();
      return;
    }
    if (this.adapter.isPushingCart?.()) {
      this.triggerVendorBell();
      return;
    }
    this.locomotion.requestJump();
  }

  public triggerInteractOrEmote() {
    if (this.adapter.isInteractionBlocked()) return;
    if (this.nearestTarget) {
      if (!this.locomotion.isInBed()) {
        this.locomotion.triggerEmote(this.rig, `✨ ${this.nearestTarget.label}`);
      }
      this.nearestTarget.onInteract();
      // Only release pointer lock (showing the cursor) when the interaction actually opens a modal/dialog/overlay!
      if (this.adapter.isInteractionBlocked()) {
        this.cameraRig.exitPointerLock();
      }
    } else if (!this.locomotion.isInBed()) {
      this.locomotion.triggerEmote(this.rig);
    }
  }

  public update(dt: number, elapsed: number, viewportW: number, viewportH: number, externalCameraActive = false) {
    const blocked = this.adapter.isInteractionBlocked() || externalCameraActive;
    const canControl = this.cameraRig.mode === 'tpp-follow' && !blocked;

    this.locomotion.update(dt, this.input, this.cameraRig.yaw, canControl, this.adapter, this.rig);

    this.cameraRig.update(
      dt,
      this.locomotion.position,
      this.locomotion.animState === 'sprint',
      externalCameraActive,
    );

    this.rig.updateVisuals(
      dt,
      elapsed,
      this.locomotion.animState,
      this.locomotion.speedRatio,
      this.locomotion.groundY,
      this.locomotion.getRollProgress(),
      this.camera,
      viewportW,
      viewportH,
      this.locomotion.getBedGetUpProgress(),
    );

    // Throttle proximity interaction lookup to ~8 Hz (zero frame lag!)
    this.nearestScanTimer -= dt;
    if (this.nearestScanTimer <= 0) {
      this.nearestScanTimer = 0.125;
      this.nearestTarget =
        this.cameraRig.mode === 'tpp-follow' && !blocked
          ? this.adapter.findNearestInteraction(this.locomotion.position, 5.2)
          : null;
    }

    this.overlay.sync(
      this.cameraRig.mode,
      this.cameraRig.pointerLocked,
      this.nearestTarget,
      this.locomotion.crouching,
      externalCameraActive || blocked,
      this.adapter.getCartHudState?.() ?? null,
      this.resolveOverlayContext(),
    );
  }

  public getSnapshot(): AvatarQaSnapshot {
    const p = this.locomotion.position;
    return {
      mapId: this.adapter.mapId,
      cameraMode: this.cameraRig.mode,
      pointerLocked: this.cameraRig.pointerLocked,
      animState: this.locomotion.animState,
      position: [Number(p.x.toFixed(2)), Number(p.y.toFixed(2)), Number(p.z.toFixed(2))],
      yaw: Number(this.locomotion.yaw.toFixed(2)),
      grounded: this.locomotion.grounded,
      crouching: this.locomotion.crouching,
      rolling: this.locomotion.isRolling(),
      cameraDistance: Number(this.cameraRig.getCurrentDistance().toFixed(2)),
      nearestInteraction: this.nearestTarget?.label ?? null,
    };
  }

  private clearInputs = () => {
    this.input.forward = false;
    this.input.backward = false;
    this.input.left = false;
    this.input.right = false;
    this.input.sprint = false;
    this.input.joyX = 0;
    this.input.joyY = 0;
    this.input.joySprint = false;
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (isTypingInFormField(e.target) || this.adapter.isInteractionBlocked()) return;

    // Toggle camera mode with `+` (`+`, `=`, or NumpadAdd)
    if (e.key === '+' || e.code === 'NumpadAdd' || e.code === 'Equal') {
      if (!e.repeat) {
        e.preventDefault();
        this.toggleCameraMode();
      }
      return;
    }

    if (this.cameraRig.mode !== 'tpp-follow') return;

    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.input.forward = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.backward = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.left = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.right = true;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.input.sprint = true;
        break;
      case 'Space':
        e.preventDefault();
        if (!e.repeat) this.handleSpaceOrJump();
        break;
      case 'KeyF':
        if (!e.repeat) this.adapter.onToggleCart?.();
        break;
      case 'KeyC':
        if (!e.repeat && !this.locomotion.isInBed()) this.locomotion.toggleCrouch();
        break;
      case 'KeyQ':
        if (!e.repeat && !this.locomotion.isInBed()) this.locomotion.requestRoll(this.rig);
        break;
      case 'KeyE':
        if (!e.repeat) this.triggerInteractOrEmote();
        break;
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.input.forward = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.backward = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.right = false;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.input.sprint = false;
        break;
    }
  };

  private exposeQaHook() {
    const win = window as unknown as Record<string, unknown>;
    win.__AVATAR_QA__ = {
      snapshot: () => this.getSnapshot(),
      setMode: (mode: AvatarCameraMode) => {
        this.setCameraMode(mode, true);
        return this.getSnapshot();
      },
      toggleMode: () => {
        this.toggleCameraMode();
        return this.getSnapshot();
      },
      teleport: (x: number, z: number, yaw = 0) => {
        this.locomotion.teleport(x, z, yaw, this.adapter);
        if (this.cameraRig.mode === 'tpp-follow') {
          this.cameraRig.snapToTpp(this.locomotion.position);
        }
        return this.getSnapshot();
      },
      jump: () => {
        this.locomotion.requestJump();
        return this.getSnapshot();
      },
      roll: () => {
        this.locomotion.requestRoll(this.rig);
        return this.getSnapshot();
      },
      emote: () => {
        this.triggerInteractOrEmote();
        return this.getSnapshot();
      },
    };
  }

  public dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.clearInputs);
    const win = window as unknown as Record<string, unknown>;
    delete win.__AVATAR_QA__;
    this.cameraRig.dispose();
    this.overlay.dispose();
    this.rig.dispose(this.scene);
  }
}
