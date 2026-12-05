import * as THREE from 'three';

export type AvatarCameraMode = 'tpp-follow' | 'free-orbit';

export type AvatarAnimState =
  | 'idle'
  | 'walk'
  | 'sprint'
  | 'jump_up'
  | 'fall'
  | 'crouch'
  | 'roll'
  | 'emote'
  | 'serve'
  | 'chat'
  | 'startle'
  | 'sleeping_in_bed'
  | 'getting_up_from_bed'
  | 'wake_up'
  | 'push_idle'
  | 'push_walk'
  | 'ring_bell';

export interface AvatarCartHudState {
  visible: boolean;
  isPushing: boolean;
  canGrab: boolean;
  bellCooldownRatio: number;
  bellReady: boolean;
  isParkedAtHome: boolean;
}

export type AvatarDynamicObstacleKind = 'vehicle' | 'rider' | 'parked_vehicle' | 'npc';

export interface AvatarDynamicObstacleBox extends AvatarObstacleBox {
  id: string;
  kind: AvatarDynamicObstacleKind;
  speed?: number;
  velX?: number;
  velZ?: number;
}

export interface AvatarDynamicCollisionHit {
  kind: 'vehicle' | 'rider' | 'parked_vehicle';
  id: string;
  normalX: number;
  normalZ: number;
  speed: number;
}

export interface AvatarObstacleBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Optional roof height used for analytical camera spring-arm occlusion */
  maxY?: number;
  label?: string;
}

export interface AvatarObstacleCircle {
  x: number;
  z: number;
  radius: number;
  maxY?: number;
  label?: string;
}

export interface AvatarInteractionTarget {
  id: string;
  label: string;
  position: THREE.Vector3;
  kind: 'building' | 'convoy' | 'customer' | 'stall' | 'generic';
  onInteract: () => void;
}

export interface AvatarWorldBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface AvatarInputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  crouch: boolean;
  /** Normalized virtual thumbstick vector from touch controls (-1..1) */
  joyX: number;
  joyY: number;
  joySprint: boolean;
}

export interface WorldAvatarAdapter {
  mapId: string;
  spawnPosition: THREE.Vector3;
  spawnYaw: number;
  bounds: AvatarWorldBounds;
  getActiveBounds?(): AvatarWorldBounds;
  getGroundY(x: number, z: number): number;
  getObstacleBoxes(): readonly AvatarObstacleBox[];
  getObstacleCircles(): readonly AvatarObstacleCircle[];
  getDynamicObstacleBoxes?(): readonly AvatarDynamicObstacleBox[];
  onDynamicCollision?(hit: AvatarDynamicCollisionHit): void;
  findNearestInteraction(pos: THREE.Vector3, maxRadius: number): AvatarInteractionTarget | null;
  getDefaultFreeCamera(): { position: THREE.Vector3; target: THREE.Vector3 };
  isInteractionBlocked(): boolean;
  onModeChanged?(mode: AvatarCameraMode): void;
  /** Blueprint Map 1 v1.1 optional hooks (unused maps stay 100% unchanged) */
  getSpeedMultiplier?(): number;
  isPushingCart?(): boolean;
  isWakeUpLocked?(): boolean;
  isIndoor?(): boolean;
  getSleepingBedCamera?(): { position: THREE.Vector3; target: THREE.Vector3 } | null;
  onMovementAttemptWhileLocked?(): void;
  onRingBell?(): boolean;
  onToggleCart?(): void;
  getCartHudState?(): AvatarCartHudState | null;
}

export interface AvatarQaSnapshot {
  mapId: string;
  cameraMode: AvatarCameraMode;
  pointerLocked: boolean;
  animState: AvatarAnimState;
  position: [number, number, number];
  yaw: number;
  grounded: boolean;
  crouching: boolean;
  rolling: boolean;
  cameraDistance: number;
  nearestInteraction: string | null;
}
