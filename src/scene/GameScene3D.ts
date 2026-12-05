import * as THREE from 'three';
import { sfx } from '../game/audio';
import { FACILITIES, LAND_PLOTS, PARTNERS, PRODUCTS, PROPERTY_STAGES, STALLS } from '../game/catalog';
import { DailyTrafficController } from '../game/kalibaru/dailyTrafficController';
import { KalibaruEventBus } from '../game/kalibaru/eventBus';
import { MobileCartController, type CartTelemetrySnapshot } from '../game/kalibaru/MobileCartController';
import { NpcHomeLifeController } from '../game/kalibaru/npcHomeLifeController';
import { KalibaruStoryDirector } from '../game/kalibaru/storyDirector';
import type {
  DailySummaryData,
  ObjectiveSnapshot,
  PlayerWorkState,
  ResidentNpcAgent,
  StoryMonologueEvent,
} from '../game/kalibaru/types';
import { KALIBARU_CONFIG, PlayerWorkStateMachine } from '../game/kalibaru/workStateMachine';
import type { GameStore } from '../game/store';
import type {
  ActiveCustomerOrder,
  GraphicsQuality,
  Interactive3DPick,
  LifeStage,
  LifeTier,
  PropertyStage,
  WeatherType,
  WorldMutationInfo,
  WorldSaleBurst,
} from '../game/types';
import { formatRp } from '../ui/format';
import { UniversalAvatarSystem } from './avatar/UniversalAvatarSystem';
import type {
  AvatarCartHudState,
  AvatarDynamicCollisionHit,
  AvatarDynamicObstacleBox,
  AvatarInteractionTarget,
  AvatarObstacleBox,
  AvatarObstacleCircle,
  AvatarWorldBounds,
  WorldAvatarAdapter,
} from './avatar/types';
import { CameraDirector, type ChapterCameraFocus } from './cameraDirector';
import { DramaStagingSystem } from './character/DramaStagingSystem';
import { DistrictCharacters } from './characters';
import { CinematicDirector, type CinematicUiSnapshot } from './cinematic/CinematicDirector';
import { ConstructionVfx } from './cinematic/ConstructionVfx';
import { GlowHaloSystem } from './engine/GlowHaloSystem';
import { InstancedHumanPool } from './engine/InstancedHumanPool';
import { ProceduralHDRI } from './engine/ProceduralHDRI';
import { disposeStaticBatchCache } from './engine/StaticBatcher';
import type { ArticulatedHumanRig } from './humanRig';
import { buildDistrictEnvironment, type EnvironmentHandles } from './environment';
import { HouseInterior3D } from './kalibaru/HouseInterior3D';
import { MobileCart3D } from './kalibaru/MobileCart3D';
import { NeighborhoodHomeSystem } from './kalibaru/NeighborhoodHomeSystem';
import { disposeGroupChildren, MaterialLibrary } from './materials';
import { buildDecorExtras, getPlayerPropertyObstacleBox, rebuildPlayerProperty } from './playerProperty';
import { rebuildPlots3D } from './plots3d';
import { PostProcessingPipeline } from './postfx/PostProcessingPipeline';
import {
  createRainSystem,
  createSkyDome,
  createSteamEmitter,
  type RainSystemHandles,
  type SkyDomeHandles,
  type SteamParticleHandles,
} from './shaders';
import { getSurfaceHeight, SPATIAL, STATIC_OBSTACLES } from './world/SpatialLayout';

export interface SceneVehicleCollisionHit {
  kind: 'vehicle' | 'rider' | 'parked_vehicle';
  id: string;
  speed: number;
  worldPos: { x: number; y: number; z: number };
}

export interface SceneDialogueCue {
  speakerId: string;
  speakerName: string;
  persona: 'player' | 'customer' | 'npc' | 'pengamen';
  text: string;
  worldPos: { x: number; y: number; z: number };
}

export interface SceneCallbacks {
  onPick?: (pick: Interactive3DPick) => void;
  onHover?: (pick: Interactive3DPick | null, clientX: number, clientY: number) => void;
  onFps?: (fps: number) => void;
  onCinematicUi?: (snap: CinematicUiSnapshot) => void;
  onVehicleCollision?: (hit: SceneVehicleCollisionHit) => void;
  onDialogueCue?: (cue: SceneDialogueCue) => void;
  onMonologue?: (m: StoryMonologueEvent) => void;
  onDaySummaryReady?: (summary: DailySummaryData) => void;
  onKalibaruObjective?: (obj: ObjectiveSnapshot) => void;
  onToast?: (msg: string, tone?: 'info' | 'good' | 'warn' | 'bad') => void;
}

/**
 * Kalibaru ground surface height including Stage 0 Rumah+Warung courtyard apron
 * and owned `plot_jembatan` deck & approach ramps at `x = 11.5`.
 */
export function getKalibaruGroundHeight(
  x: number,
  z: number,
  propertyStage: number,
  bridgeUnlocked: boolean,
): number {
  if (bridgeUnlocked && x >= 7.8 && x <= 15.2 && z >= 14.3 && z <= 27.7) {
    if (z < 15.6) {
      return THREE.MathUtils.lerp(0.16, 0.83, (z - 14.3) / 1.3);
    }
    if (z > 26.4) {
      return THREE.MathUtils.lerp(0.83, 0.08, (z - 26.4) / 1.3);
    }
    return 0.83;
  }
  if (propertyStage === 0 && Math.abs(x) <= 5.6 && z >= -4.6 && z <= 4.8) {
    return 0.14;
  }
  return getSurfaceHeight(x, z, propertyStage);
}

export interface NearestInteractionQuery {
  pos: THREE.Vector3;
  maxRadius: number;
  propertyStage: PropertyStage;
  orders: readonly ActiveCustomerOrder[];
  getOrderPos: (orderId: string, out: THREE.Vector3) => THREE.Vector3 | null;
  rushOrder: { active: boolean; kind: 'ojol' | 'vip'; position: THREE.Vector3 } | null;
  pengamen: { id: string; name: string; songTitle: string; position: THREE.Vector3 } | null;
  drama: { uid: string; defId: string; label: string; position: THREE.Vector3 } | null;
  storyNpc: { id: string; label: string; sublabel: string; position: THREE.Vector3 } | null;
  unlockedPlots: readonly string[];
  plotCounters: ReadonlyMap<string, THREE.Vector3>;
  scratchPos: THREE.Vector3;
  targetPosOut: THREE.Vector3;
}

export type NearestInteractionMatch =
  | {
      kind: 'order';
      id: string;
      label: string;
      order: ActiveCustomerOrder;
      avatarKind: AvatarInteractionTarget['kind'];
    }
  | {
      kind: 'ojol' | 'vip';
      id: string;
      label: string;
      avatarKind: AvatarInteractionTarget['kind'];
    }
  | {
      kind: 'pengamen';
      id: string;
      label: string;
      songTitle: string;
      avatarKind: AvatarInteractionTarget['kind'];
    }
  | {
      kind: 'drama';
      id: string;
      label: string;
      dramaLabel: string;
      avatarKind: AvatarInteractionTarget['kind'];
    }
  | {
      kind: 'npc';
      id: string;
      label: string;
      npcLabel: string;
      sublabel: string;
      avatarKind: AvatarInteractionTarget['kind'];
    }
  | {
      kind: 'plot';
      id: string;
      label: string;
      buildingName: string;
      avatarKind: AvatarInteractionTarget['kind'];
    }
  | {
      kind: 'stall';
      id: 'warkop';
      label: string;
      avatarKind: AvatarInteractionTarget['kind'];
    };

/**
 * Pure proximity target resolver for `[E]` interactions:
 * Matches waiting/bargaining customer orders by live 3D actor position (skipping `serving`),
 * then Rush Order (`ojol`/`vip`), Pengamen, Drama, Story NPC, Kavling Counters, and Main Warung.
 */
export function selectNearestInteraction(q: NearestInteractionQuery): NearestInteractionMatch | null {
  const { pos, maxRadius, scratchPos, targetPosOut } = q;

  // Pick the closest active street/plaza actor (customers get a small tie-break bias).
  let bestActorScore = Infinity;
  let bestActorMatch: NearestInteractionMatch | null = null;
  let bestActorX = 0;
  let bestActorY = 0;
  let bestActorZ = 0;

  // 1. Live waiting / bargaining customer order positions (skip `serving`!)
  let bestOrderDist = Math.min(maxRadius, 4.3);
  let bestOrder: ActiveCustomerOrder | null = null;
  let bestOrderX = 0;
  let bestOrderY = 0;
  let bestOrderZ = 0;
  for (let i = 0; i < q.orders.length; i++) {
    const ord = q.orders[i];
    if (ord.status !== 'waiting' && ord.status !== 'bargaining') continue;
    const livePos = q.getOrderPos(ord.id, scratchPos);
    if (!livePos) continue;
    const d = Math.hypot(pos.x - livePos.x, pos.z - livePos.z);
    if (d < bestOrderDist) {
      bestOrderDist = d;
      bestOrder = ord;
      bestOrderX = livePos.x;
      bestOrderY = livePos.y;
      bestOrderZ = livePos.z;
    }
  }
  if (bestOrder && bestOrderDist - 0.15 < bestActorScore) {
    bestActorScore = bestOrderDist - 0.15;
    bestActorX = bestOrderX;
    bestActorY = bestOrderY;
    bestActorZ = bestOrderZ;
    bestActorMatch = {
      kind: 'order',
      id: bestOrder.id,
      label:
        bestOrder.status === 'bargaining'
          ? `Tawar ${bestOrder.customerName}`
          : `Layani ${bestOrder.customerName}`,
      order: bestOrder,
      avatarKind: 'customer',
    };
  }

  // 2. Active Rush Order (Ojol / VIP)
  if (q.rushOrder && q.rushOrder.active) {
    const rp = q.rushOrder.position;
    const d = Math.hypot(pos.x - rp.x, pos.z - rp.z);
    if (d <= Math.min(maxRadius, 3.2) && d < bestActorScore) {
      bestActorScore = d;
      bestActorX = rp.x;
      bestActorY = rp.y;
      bestActorZ = rp.z;
      bestActorMatch = {
        kind: q.rushOrder.kind,
        id: 'rush_order',
        label: q.rushOrder.kind === 'vip' ? 'Layani VIP Vlogger' : 'Layani Order Kilat Ojol',
        avatarKind: 'customer',
      };
    }
  }

  // 3. Active Pengamen
  if (q.pengamen) {
    const pp = q.pengamen.position;
    const d = Math.hypot(pos.x - pp.x, pos.z - pp.z);
    if (d <= Math.min(maxRadius, 4.0) && d < bestActorScore) {
      bestActorScore = d;
      bestActorX = pp.x;
      bestActorY = pp.y;
      bestActorZ = pp.z;
      bestActorMatch = {
        kind: 'pengamen',
        id: q.pengamen.id,
        label: `Sapa Pengamen ${q.pengamen.name}`,
        songTitle: q.pengamen.songTitle,
        avatarKind: 'generic',
      };
    }
  }

  // 4. Active Drama Scene
  if (q.drama) {
    const d = Math.hypot(pos.x - q.drama.position.x, pos.z - q.drama.position.z);
    if (d <= Math.min(maxRadius, 3.2) && d < bestActorScore) {
      bestActorScore = d;
      bestActorX = q.drama.position.x;
      bestActorY = q.drama.position.y;
      bestActorZ = q.drama.position.z;
      bestActorMatch = {
        kind: 'drama',
        id: q.drama.uid,
        label: `Tangani ${q.drama.label}`,
        dramaLabel: q.drama.label,
        avatarKind: 'generic',
      };
    }
  }

  // 5. Visible Story NPC
  if (q.storyNpc) {
    const d = Math.hypot(pos.x - q.storyNpc.position.x, pos.z - q.storyNpc.position.z);
    if (d <= Math.min(maxRadius, 2.8) && d < bestActorScore) {
      bestActorScore = d;
      bestActorX = q.storyNpc.position.x;
      bestActorY = q.storyNpc.position.y;
      bestActorZ = q.storyNpc.position.z;
      bestActorMatch = {
        kind: 'npc',
        id: q.storyNpc.id,
        label: `Bicara ke ${q.storyNpc.label}`,
        npcLabel: q.storyNpc.label,
        sublabel: q.storyNpc.sublabel,
        avatarKind: 'generic',
      };
    }
  }

  if (bestActorMatch) {
    targetPosOut.set(bestActorX, bestActorY, bestActorZ);
    return bestActorMatch;
  }

  // 6. Kavling Plot Counters (unowned plots require walking close to the signboard)
  let bestPlotDist = Math.min(maxRadius, 3.8);
  let bestPlot: (typeof LAND_PLOTS)[number] | null = null;
  for (let i = 0; i < LAND_PLOTS.length; i++) {
    const plot = LAND_PLOTS[i];
    const cPos = q.plotCounters.get(plot.id);
    if (!cPos) continue;
    const owned = q.unlockedPlots.includes(plot.id);
    const plotMaxDist = Math.min(maxRadius, owned ? 3.8 : 1.9);
    const d = Math.hypot(pos.x - cPos.x, pos.z - cPos.z);
    if (d <= plotMaxDist && d < bestPlotDist) {
      bestPlotDist = d;
      bestPlot = plot;
      targetPosOut.copy(cPos);
    }
  }
  if (bestPlot) {
    const owned = q.unlockedPlots.includes(bestPlot.id);
    return {
      kind: 'plot',
      id: bestPlot.id,
      label: owned ? `Kelola ${bestPlot.buildingName}` : `Lihat ${bestPlot.name}`,
      buildingName: bestPlot.buildingName,
      avatarKind: 'building',
    };
  }

  // 7. Main Warung / Shop Counter
  const shopX = q.propertyStage === 0 ? 2.0 : 0;
  const shopZ = 2.3;
  if (Math.hypot(pos.x - shopX, pos.z - shopZ) <= Math.min(maxRadius, 4.6)) {
    targetPosOut.set(shopX, 1.2, 1.35);
    return {
      kind: 'stall',
      id: 'warkop',
      label: q.propertyStage === 0 ? 'Kelola Warung Samping Rumah' : 'Kelola Warung & Menu',
      avatarKind: 'stall',
    };
  }

  return null;
}

interface FloatingDomFx {
  el: HTMLDivElement;
  worldPos: THREE.Vector3;
  age: number;
  life: number;
  lastOpacity: string;
}

interface OrderBubbleNode {
  btn: HTMLButtonElement;
  emojiText: Text;
  priceEl: HTMLSpanElement;
  fillEl: HTMLSpanElement;
  estTotalStr: string;
  estKey: string;
  lastX: number;
  lastY: number;
  lastVisible: boolean;
  lastClass: string;
  lastTopPrefix: string;
  lastPriceText: string;
  lastFillPct: number;
}

export class GameScene3D {
  private canvas: HTMLCanvasElement;
  private labelsLayer: HTMLDivElement;
  private fxLayer: HTMLDivElement;
  private store: GameStore;
  private cb: SceneCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camDir: CameraDirector;
  private mats: MaterialLibrary;
  private hdri: ProceduralHDRI;
  private glowHalos: GlowHaloSystem;
  private postfx: PostProcessingPipeline;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;

  private skyDome: SkyDomeHandles;
  private env: EnvironmentHandles;
  private steam: SteamParticleHandles;
  private rain: RainSystemHandles;
  private characters: DistrictCharacters;
  private dramaStaging: DramaStagingSystem;
  private humanPool: InstancedHumanPool;
  private buildVfx: ConstructionVfx;
  private cinematic: CinematicDirector;
  private avatar: UniversalAvatarSystem;
  private readonly exteriorBounds: AvatarWorldBounds = { minX: -42, maxX: 42, minZ: -30.5, maxZ: 29.5 };
  private readonly exteriorFog: THREE.FogExp2;

  // Blueprint Map 1 v1.1 Living Neighborhood & Mobile Cart Subsystems
  private readonly kalibaruBus = new KalibaruEventBus();
  private readonly workFsm: PlayerWorkStateMachine;
  private readonly trafficCtrl: DailyTrafficController;
  private readonly cartCtrl: MobileCartController;
  private readonly npcHomeLife: NpcHomeLifeController;
  private readonly storyDirector: KalibaruStoryDirector;
  private readonly houseInterior: HouseInterior3D;
  private readonly mobileCart3D: MobileCart3D;
  private readonly neighborhoodHomes: NeighborhoodHomeSystem;
  private isIndoorMode = false;
  private readonly cartPosVec3 = new THREE.Vector3(2.1, 0.14, 1.8);
  private readonly residentOrderIdsScratch = new Set<string>();
  private readonly residentBubbleEls = new Map<string, HTMLDivElement>();
  private readonly activeResidentBubblesScratch = new Set<string>();
  private ambientTvTimer = 0;
  private streetCustomerSeq = 1;
  private fadeCurtainEl: HTMLDivElement | null = null;
  private fadeTimerId = 0;
  private lastSyncedStamina = 100;

  private avatarObstacleBoxes: AvatarObstacleBox[] = [];
  private avatarObstacleCircles: AvatarObstacleCircle[] = [];
  private plotObstacleBoxes: AvatarObstacleBox[] = [];
  private plotCounterPositions = new Map<string, THREE.Vector3>();
  private readonly dynamicObstaclePool: AvatarDynamicObstacleBox[] = Array.from({ length: 48 }, () => ({
    id: '',
    kind: 'npc',
    minX: 0,
    maxX: 0,
    minZ: 0,
    maxZ: 0,
    maxY: 1.8,
    speed: 0,
    velX: 0,
    velZ: 0,
  }));
  private readonly activeDynamicObstacles: AvatarDynamicObstacleBox[] = [];
  private activeRigsScratch: ArticulatedHumanRig[] = [];

  private propertyGroup = new THREE.Group();
  private plotsGroup = new THREE.Group();
  private fairyLightsGroup: THREE.Group;
  private mascotCat: THREE.Group;
  private currentStageGroup: THREE.Group | null = null;

  private worldPickables: THREE.Object3D[] = [];
  private stallPositions = new Map<string, THREE.Vector3>();
  private stallUpgradeGroups = new Map<string, THREE.Object3D>();
  private bayDoorAnchors = new Map<string, THREE.Vector3>();
  private facilityAnchors = new Map<string, THREE.Vector3>();
  private facilityGroups = new Map<string, THREE.Object3D>();
  private crewSlots = new Map<string, THREE.Vector3>();
  private juraganSlot = new THREE.Vector3(0.15, 0.12, -0.78);
  private dinerSeats: { pos: THREE.Vector3; rotY: number }[] = [];
  private plotAnchors = new Map<string, THREE.Vector3>();
  private queueAnchors: THREE.Vector3[] = [];
  private barberPole: THREE.Object3D | null = null;
  private popAnimations: { obj: THREE.Object3D; progress: number }[] = [];
  private prevOwnedPlots = new Set<string>();
  private prevPropertyStage = 0;
  private prevActiveDramaKey = '';
  private qaHourOverride: number | null = null;
  private qaWeatherOverride: WeatherType | null = null;

  // Raycasting (no oversized ground hover ring!)
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };
  private lastPointerDragged = false;
  private hoveredPick: Interactive3DPick | null = null;

  // Scratch vectors & reusable collections (zero per-frame heap alloc)
  private scratchVec = new THREE.Vector3();
  private scratchHeadPos = new THREE.Vector3();
  private nearestPosScratch = new THREE.Vector3();
  private nearestTargetPosScratch = new THREE.Vector3();
  private readonly raycastTargetsScratch: THREE.Object3D[] = [];
  private readonly activeOrderIdsScratch = new Set<string>();
  private readonly placedBubblesScratch: { sx: number; sy: number }[] = [];
  private readonly placedBubblesPool: { sx: number; sy: number }[] = Array.from({ length: 16 }, () => ({
    sx: 0,
    sy: 0,
  }));
  private ambientChatterCooldown = 6.0;
  private ambientChatterIdx = 0;

  // Projected 3D DOM overlays (Rush Order Pill + Sleep Zzz + Clickable Order Speech Bubbles + Sale Popups)
  private rushLabelEl: HTMLDivElement;
  private sleepZzzEl: HTMLDivElement;
  private lastRushVisible = false;
  private lastRushKind: 'ojol' | 'vip' | null = null;
  private orderBubbleEls = new Map<string, OrderBubbleNode>();
  private floatingFx: FloatingDomFx[] = [];

  // Loop & Performance tracking + Adaptive DPR Governor
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private renderPaused = false;
  private lastHoverRayAt = 0;
  private viewportW = 1280;
  private viewportH = 720;
  private fpsFrames = 0;
  private fpsTimer = 0;
  private currentFps = 60;
  private targetDpr = 1.15;
  private adaptiveDpr = 1.15;
  private lowFpsStreak = 0;
  private highFpsStreak = 0;
  private shadowTimer = 0;
  private shadowUpdateInterval = 0.25;
  private lastSunPos = new THREE.Vector3(0, -999, 0);

  constructor(
    canvas: HTMLCanvasElement,
    labelsLayer: HTMLDivElement,
    fxLayer: HTMLDivElement,
    store: GameStore,
    cb: SceneCallbacks,
  ) {
    this.canvas = canvas;
    this.labelsLayer = labelsLayer;
    this.fxLayer = fxLayer;
    this.store = store;
    this.cb = cb;

    // 1. Stage 1 Core Renderer (Native Hardware 4x MSAA + ACESFilmicToneMapping + PCFShadowMap)
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    // 2. Scene, Volumetric Sky Dome & Atmospheric Horizon Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#C9EAFA');
    this.exteriorFog = new THREE.FogExp2('#C9EAFA', 0.0056);
    this.scene.fog = this.exteriorFog;
    this.fadeCurtainEl = document.getElementById('scene-fade-curtain') as HTMLDivElement | null;

    this.skyDome = createSkyDome();
    this.scene.add(this.skyDome.mesh);

    // 3. Camera Director & Tropical Golden Realism Lighting Rig + Procedural HDRI
    this.camDir = new CameraDirector(canvas, this.scene);
    this.hdri = new ProceduralHDRI(this.renderer);

    this.hemiLight = new THREE.HemisphereLight('#FFFDF4', '#6F8C60', 0.85);
    this.hemiLight.position.set(0, 44, 0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#FFF5DC', 2.25);
    this.sunLight.position.set(24, 36, 22);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.bias = -0.00022;
    this.sunLight.shadow.normalBias = 0.018;
    this.sunLight.shadow.radius = 1.8;
    const sc = this.sunLight.shadow.camera;
    sc.left = -38;
    sc.right = 38;
    sc.top = 34;
    sc.bottom = -34;
    sc.near = 4;
    sc.far = 115;
    sc.updateProjectionMatrix();
    this.scene.add(this.sunLight);

    // 4. Procedural PBR Materials, Distrik Environment, Dynamic Property, Plots, Characters & Live 3D Dramas
    this.mats = new MaterialLibrary();
    this.env = buildDistrictEnvironment(this.scene, this.mats);

    this.propertyGroup.name = 'player_property_root';
    this.plotsGroup.name = 'land_plots_root';
    this.scene.add(this.propertyGroup, this.plotsGroup);

    const extras = buildDecorExtras(this.scene, this.mats);
    this.fairyLightsGroup = extras.fairyLightsGroup;
    this.mascotCat = extras.mascotCat;

    this.steam = createSteamEmitter(48);
    this.scene.add(this.steam.points);
    this.rain = createRainSystem(460);
    this.scene.add(this.rain.points);

    this.characters = new DistrictCharacters(this.scene, this.mats, this.store.wasmMem);
    this.dramaStaging = new DramaStagingSystem(this.scene, this.mats, this.characters.getHumanLib());
    this.humanPool = new InstancedHumanPool(this.scene, this.characters.getHumanLib(), 56);
    this.humanPool.setPedestrianPalettes(this.characters.getPedestrianPalettes());

    // 4b. Blueprint Map 1 v1.1 Subsystems (House_Interior, MobileCart3D, Living Neighborhood Homes)
    this.houseInterior = new HouseInterior3D(this.scene, this.mats);
    this.mobileCart3D = new MobileCart3D(this.scene, this.mats);
    this.neighborhoodHomes = new NeighborhoodHomeSystem(this.scene, this.mats);

    const initialWorkState = (store.state.workState || 'BEDROOM_WAKEUP') as PlayerWorkState;
    this.workFsm = new PlayerWorkStateMachine(this.kalibaruBus, initialWorkState, (next) => {
      this.store.setWorkState(next);
    });
    this.trafficCtrl = new DailyTrafficController();
    this.trafficCtrl.hydrate(store.state.day, store.state.dailyTrafficState, store.state.consecutiveSlowDays);
    this.cartCtrl = new MobileCartController({
      bus: this.kalibaruBus,
      fsm: this.workFsm,
      onWheelStep: (surface) => {
        if (this.store.state.soundEnabled && (surface === 'asphalt' || surface === 'paving')) {
          sfx.playCartWheelStep(surface);
        }
      },
      onLostCustomer: (customer) => {
        if (customer.orderId) {
          this.store.cancelOrderLost(customer.orderId);
        }
        const agent = this.npcHomeLife.getAgentById(customer.id);
        if (agent) {
          this.npcHomeLife.handleLostCustomer(agent.id);
        }
        this.cb.onToast?.(`😕 ${customer.name} batal beli karena gerobak terlalu jauh (>10m)!`, 'warn');
      },
    });
    this.cartCtrl.setStamina(store.state.stamina);

    this.npcHomeLife = new NpcHomeLifeController({
      bus: this.kalibaruBus,
      traffic: this.trafficCtrl,
    });
    this.npcHomeLife.resetForNewDay(store.state.day);

    this.storyDirector = new KalibaruStoryDirector({
      bus: this.kalibaruBus,
      fsm: this.workFsm,
      traffic: this.trafficCtrl,
      onMonologue: (m) => this.cb.onMonologue?.(m),
      onObjectiveChanged: (obj) => this.cb.onKalibaruObjective?.(obj),
    });

    const isQaStageBoot = new URLSearchParams(window.location.search).has('qaStage');
    if (this.isMobileCartActive() && !isQaStageBoot) {
      this.workFsm.hydrate({
        state: initialWorkState,
        morningPrepDone: store.state.morningPrepDone,
        cartParkedAtHome: initialWorkState !== 'PUSHING_CART',
      });
      this.storyDirector.hydrate(store.state.day);
      this.characters.setRushOrdersEnabled(store.state.day >= 3);
    } else {
      this.workFsm.hydrate({ state: 'OUTSIDE_FREE', morningPrepDone: true, cartParkedAtHome: true });
      this.characters.setRushOrdersEnabled(true);
    }

    this.glowHalos = new GlowHaloSystem();
    this.glowHalos.addMany(this.env.lampGlowHalos);
    this.scene.add(this.glowHalos.points);

    this.buildVfx = new ConstructionVfx(this.scene, this.mats);
    this.cinematic = new CinematicDirector(this.camDir, this.buildVfx, (snap) => {
      this.cb.onCinematicUi?.(snap);
    });

    // 5. Adaptive Post-Processing Pipeline (Single-pass MSAA default; 4x MSAA HDR + GTAO + Bloom on Ultra)
    this.postfx = new PostProcessingPipeline(this.renderer, this.scene, this.camDir.camera);

    // Floating Beacon Pill for Ojol / VIP Rush Order & Morning Sleep Zzz Indicator
    this.rushLabelEl = document.createElement('div');
    this.rushLabelEl.className = 'world-rush-tag';
    this.rushLabelEl.textContent = '🛵 ORDER KILAT! KLIK';
    this.labelsLayer.appendChild(this.rushLabelEl);

    this.sleepZzzEl = document.createElement('div');
    this.sleepZzzEl.className =
      'pointer-events-none absolute top-0 left-0 rounded-full border border-[var(--border-strong)] bg-[var(--paper-strong)] px-2.5 py-1 font-sans text-[0.78rem] font-extrabold whitespace-nowrap text-[var(--ink)] shadow-[var(--shadow-card)] will-change-transform';
    this.sleepZzzEl.textContent = '💤 Zzz...';
    this.sleepZzzEl.style.display = 'none';
    this.labelsLayer.appendChild(this.sleepZzzEl);

    this.prevPropertyStage = store.state.propertyStage;
    for (const pid of store.state.unlockedPlots) this.prevOwnedPlots.add(pid);

    this.syncWorld(false);
    this.camDir.resetForStage(store.state.propertyStage);
    this.avatar = new UniversalAvatarSystem({
      scene: this.scene,
      camera: this.camDir.camera,
      controls: this.camDir.controls,
      canvas: this.canvas,
      mats: this.mats,
      labelsLayer: this.labelsLayer,
      overlayHost: this.canvas.parentElement ?? document.body,
      adapter: this.createAvatarAdapter(),
      initialMode: new URLSearchParams(window.location.search).has('qaCam') ? 'free-orbit' : 'tpp-follow',
    });
    this.applyGraphicsQuality(store.state.graphicsQuality);
    this.updateAtmosphere(store.state.hour);
    if (this.isMobileCartActive() && !isQaStageBoot) {
      if (this.workFsm.isIndoor()) {
        this.setIndoorMode(true, this.workFsm.getState() === 'BEDROOM_WAKEUP' ? 'bed_sleep' : 'door', true);
      } else {
        this.setIndoorMode(false, 'exterior_door', true);
      }
    } else {
      this.mobileCart3D.setVisible(false);
    }
    this.handleResize();
    this.bindEvents();
    this.exposeDiagnostics();

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public isMobileCartActive(): boolean {
    return Boolean(this.store.state.mobileCartMode && this.store.state.propertyStage === 0);
  }

  public isIndoor(): boolean {
    return this.isIndoorMode;
  }

  public getKalibaruObjective(): ObjectiveSnapshot {
    return this.storyDirector.getCurrentObjective();
  }

  public getCartTelemetry(): CartTelemetrySnapshot {
    return this.cartCtrl.getTelemetry();
  }

  public getTrafficStatusLabel(): string {
    return this.trafficCtrl.getStatusLabel();
  }

  public setObjectiveTrackerHidden(hidden: boolean): void {
    this.storyDirector.setTrackerHidden(hidden);
  }

  public isObjectiveTrackerVisible(): boolean {
    return this.storyDirector.isTrackerVisible();
  }

  /**
   * Starts a grounded 06:00 Bedroom Wake-Up inside `House_Interior` with fade-in from black,
   * morning light shaft, alarm/rooster/motorbike ambience, and authentic Day monologue.
   */
  public beginFreshMorningWakeUp(isNewDay = false): void {
    if (!this.isMobileCartActive()) return;
    const s = this.store.state;
    const roll = this.trafficCtrl.rollForDay(s.day, s.consecutiveSlowDays);
    this.cartCtrl.resetToHomeParking();
    this.npcHomeLife.resetForNewDay(s.day);
    this.characters.setRushOrdersEnabled(s.day >= 3);

    if (this.fadeCurtainEl) {
      this.fadeCurtainEl.style.transition = 'none';
      this.fadeCurtainEl.style.opacity = '1';
      void this.fadeCurtainEl.offsetHeight;
      this.fadeCurtainEl.style.transition = '';
    }

    this.setIndoorMode(true, 'bed_sleep', true);
    this.avatar?.setCameraMode('tpp-follow', true);
    this.workFsm.startNewDay(s.day, roll.state, roll.morningHint);
    this.store.setWorkState('BEDROOM_WAKEUP');
    this.storyDirector.hydrate(s.day, 'wake_up');

    if (this.store.state.soundEnabled) {
      sfx.playMorningWakeupAmbience();
    }

    window.clearTimeout(this.fadeTimerId);
    this.fadeTimerId = window.setTimeout(() => {
      if (this.fadeCurtainEl) this.fadeCurtainEl.style.opacity = '0';
    }, isNewDay ? 120 : 16);
  }

  /**
   * Called when user confirms "Tidur & Mulai Hari Berikutnya" in the Daily Summary modal.
   */
  public advanceToNextDay(): void {
    const s = this.store.state;
    const nextDay = s.day + 1;
    const nextSlowStreak = s.dailyTrafficState === 'SLOW' ? s.consecutiveSlowDays + 1 : 0;
    const roll = this.trafficCtrl.rollForDay(nextDay, nextSlowStreak);
    this.store.finishDayWithTraffic(roll.state, roll.consecutiveSlowDays);
    this.syncWorld(false);
    this.beginFreshMorningWakeUp(true);
  }

  public executeObjectiveAction(): void {
    if (!this.isMobileCartActive()) return;
    const phase = this.storyDirector.getPhase();
    if (phase === 'wake_up') {
      this.handleWakeUpFromBed();
    } else if (phase === 'morning_prep') {
      if (this.isIndoorMode) {
        const p = this.houseInterior.anchors.prepTablePos;
        const av = this.avatar.getPosition();
        if (Math.hypot(av.x - p.x, av.z - p.z) <= 2.9) {
          this.handleMorningPrepInteract();
        } else {
          this.cb.onToast?.('Jalan ke Meja Persiapan (penanda emas) di ruang tengah lalu tekan [E]!', 'info');
        }
      }
    } else if (phase === 'cart_dispatch') {
      if (this.isIndoorMode) {
        this.handleExitHouseDoor();
      } else {
        const av = this.avatar.getPosition();
        if (this.cartCtrl.canGrabFrom({ x: av.x, y: av.y, z: av.z })) {
          this.toggleCartGrab();
        } else {
          this.cb.onToast?.('Dekati gerobak di halaman lalu tekan [F] atau [E] untuk mendorong!', 'info');
        }
      }
    } else if (phase === 'first_route' || phase === 'slow_burn_shift') {
      if (this.workFsm.isPushingCart()) {
        this.ringVendorBell();
      } else {
        this.cb.onToast?.('Dorong gerobak ke Kompleks A (utara) lalu tekan [Space] untuk bunyikan penanda!', 'info');
      }
    } else if (phase === 'closing_rest') {
      if (this.isIndoorMode) {
        this.handleSleepInBed();
      } else {
        this.cb.onToast?.('Dorong gerobak pulang ke halaman, parkir [F], lalu masuk rumah untuk tidur!', 'info');
      }
    }
  }

  private runFadeTransition(midAction: () => void): void {
    if (!this.fadeCurtainEl) {
      midAction();
      return;
    }
    window.clearTimeout(this.fadeTimerId);
    this.fadeCurtainEl.style.opacity = '1';
    this.fadeTimerId = window.setTimeout(() => {
      midAction();
      this.fadeTimerId = window.setTimeout(() => {
        if (this.fadeCurtainEl) this.fadeCurtainEl.style.opacity = '0';
      }, 90);
    }, 240);
  }

  public triggerWakeUpFromUi(): void {
    this.handleWakeUpFromBed();
  }

  private setIndoorMode(
    indoor: boolean,
    targetSpawn?: 'bed_sleep' | 'bed' | 'door' | 'exterior_door',
    snapCamera = true,
  ): void {
    this.isIndoorMode = indoor;
    this.houseInterior.setActive(indoor);

    const extVis = !indoor;
    this.env.group.visible = extVis;
    this.propertyGroup.visible = extVis;
    this.plotsGroup.visible = extVis;
    this.characters.group.visible = extVis;
    this.dramaStaging.group.visible = extVis;
    this.humanPool.group.visible = extVis;
    this.skyDome.mesh.visible = extVis;
    this.rain.points.visible = extVis;
    this.steam.points.visible = extVis;
    this.glowHalos.points.visible = extVis;
    this.neighborhoodHomes.group.visible = extVis;
    this.fairyLightsGroup.visible = extVis && this.store.state.hasFairyLights;
    this.mascotCat.visible = extVis && this.store.state.hasMascotCat;
    this.mobileCart3D.setVisible(extVis && this.isMobileCartActive());

    if (indoor) {
      this.scene.fog = null;
      this.scene.background = new THREE.Color('#141821');
    } else {
      this.scene.fog = this.exteriorFog;
      this.updateAtmosphere(this.store.state.hour);
    }

    if (this.avatar && targetSpawn) {
      const a = this.houseInterior.anchors;
      const shouldLieInBed =
        targetSpawn === 'bed_sleep' ||
        (targetSpawn === 'bed' &&
          (this.workFsm.getState() === 'BEDROOM_WAKEUP' || this.workFsm.getState() === 'DAY_END_SUMMARY'));
      if (shouldLieInBed) {
        this.avatar.enterBedSleep(a.bedLiePos, Math.PI * 0.5, a.bedStepOffPos, 0.72, snapCamera);
      } else if (targetSpawn === 'bed') {
        this.avatar.teleport(a.bedroomWakeSpawn.x, a.bedroomWakeSpawn.z, 0.72, snapCamera);
      } else if (targetSpawn === 'door') {
        const sp = a.frontDoorEntrySpawn;
        this.avatar.teleport(sp.x, sp.z, Math.PI, snapCamera);
      } else {
        this.avatar.teleport(-2.7, 1.55, 0.35, snapCamera);
      }
    }

    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  private handleWakeUpFromBed(): void {
    if (this.workFsm.getState() !== 'BEDROOM_WAKEUP') return;
    if (this.workFsm.wakeUpFromBed()) {
      this.storyDirector.notifyExitedBedroom();
      if (this.avatar?.isLyingInBed()) {
        this.avatar.startGetUpFromBed(() => {
          this.avatar?.triggerAction('wake_up', '🌅 Hup! Ayo cek Meja Persiapan!');
        });
      } else {
        this.avatar?.triggerAction('wake_up', '🌅 Ayo siap-siap jualan!');
      }
      this.cb.onToast?.('☀️ Bangun dari kasur! Hampiri Meja Persiapan di ruang tengah untuk muat bahan.', 'good');
    }
  }

  private handleMorningPrepInteract(): void {
    if (!this.isIndoorMode || this.workFsm.getState() !== 'HOUSE_ROAM') return;
    const loaded = this.store.completeMorningPrep();
    this.workFsm.completeMorningPrep(loaded, this.store.state.cash);
    this.mobileCart3D.syncStockVisual(loaded);
    if (this.store.state.soundEnabled) sfx.build();
    this.avatar?.triggerAction('serve', `📦 ${loaded} stok siap dimuat!`);
    this.spawnFloatingText(this.houseInterior.anchors.prepTablePos, `📦 ${loaded} STOK SIAP!`, 'is-sale');
    this.cb.onToast?.(`📦 Persiapan pagi beres (${loaded} stok di gerobak). Keluar lewat Pintu Depan!`, 'good');
  }

  private handleExitHouseDoor(): void {
    if (!this.isIndoorMode) return;
    if (!this.workFsm.getSnapshot().morningPrepDone) {
      this.cb.onToast?.('📦 Siapkan bahan di Meja Persiapan dulu sebelum keluar ke halaman!', 'warn');
      if (this.store.state.soundEnabled) sfx.error();
      return;
    }
    if (this.store.state.soundEnabled) sfx.playDoorTransition(true);
    this.runFadeTransition(() => {
      this.workFsm.exitHouseToYard();
      this.setIndoorMode(false, 'exterior_door', true);
      this.storyDirector.notifyExitedFrontDoor();
    });
  }

  private handleEnterHouseDoor(): void {
    if (this.isIndoorMode) return;
    if (this.workFsm.isPushingCart() || this.workFsm.isServingCustomer()) {
      this.cb.onToast?.('🛒 Parkir dan lepaskan pegangan gerobak [F] dulu sebelum masuk rumah!', 'warn');
      return;
    }
    if (this.store.state.soundEnabled) sfx.playDoorTransition(false);
    this.runFadeTransition(() => {
      this.workFsm.enterHouseFromYard();
      this.setIndoorMode(true, 'door', true);
    });
  }

  private handleSleepInBed(): void {
    const s = this.store.state;
    const totalStock = this.store.getTotalSellableStock();
    const check = this.workFsm.canSleep(s.hour, totalStock);
    if (!check.allowed) {
      this.cb.onToast?.(check.reason ?? 'Belum waktunya tidur.', 'warn');
      if (this.store.state.soundEnabled) sfx.error();
      return;
    }
    const grossRevenue = Math.round(s.todaySalesRevenue + s.todayDividendRevenue);
    const materialCost = Math.round(s.todayWholesaleSpend);
    const upkeepCost = Math.round(this.store.getDailyUpkeep());
    const summary: DailySummaryData = {
      day: s.day,
      month: s.month,
      trafficState: s.dailyTrafficState,
      customersServed: s.todayCustomersServed,
      customersMissed: s.todayCustomersMissed,
      grossRevenue,
      materialCost,
      upkeepCost,
      netProfit: grossRevenue - materialCost,
      endingCash: Math.round(s.cash),
    };
    const res = this.workFsm.sleepAndShowSummary(summary, s.hour, totalStock);
    if (res.allowed) {
      const a = this.houseInterior.anchors;
      this.avatar?.enterBedSleep(a.bedLiePos, Math.PI * 0.5, a.bedStepOffPos, 0.72, true);
      this.cb.onDaySummaryReady?.(summary);
    }
  }

  public toggleCartGrab(): void {
    if (!this.isMobileCartActive() || this.isIndoorMode) return;
    const st = this.workFsm.getState();
    if (st === 'PUSHING_CART' || st === 'SERVING_CUSTOMER') {
      const wasAtHome = this.cartCtrl.isParkedAtHome();
      if (this.cartCtrl.releaseCart()) {
        if (this.store.state.soundEnabled) sfx.click();
        this.cb.onToast?.(
          wasAtHome
            ? '🏡 Gerobak diparkir rapi di halaman rumah!'
            : '🛒 Gerobak dilepas sementara. Tekan [F] lagi untuk mendorong.',
          wasAtHome ? 'good' : 'info',
        );
      }
      return;
    }
    const av = this.avatar.getPosition();
    if (this.cartCtrl.grabCart({ x: av.x, y: av.y, z: av.z })) {
      if (this.store.state.soundEnabled) sfx.click();
      this.cb.onToast?.('🛒 Gerobak dipegang! Dorong ke Kompleks A & tekan [Space] bunyikan penanda.', 'good');
    } else {
      this.cb.onToast?.('Dekati gerobak dulu untuk memegang gagangnya!', 'info');
    }
  }

  public ringVendorBell(): boolean {
    if (!this.isMobileCartActive() || this.isIndoorMode) return false;
    const ok = this.cartCtrl.ringBell(Date.now());
    if (!ok) return false;

    const cPos = this.cartCtrl.getPosition();
    const radius = KALIBARU_CONFIG.cart_config.bell_sound_radius;
    this.mobileCart3D.triggerSoundWave(cPos, radius);
    if (this.store.state.soundEnabled) {
      sfx.playVendorBell();
    }

    const s = this.store.state;
    const totalStock = this.store.getTotalSellableStock();
    if (totalStock <= 0) {
      this.cb.onToast?.('📦 Stok gerobak habis! Pulang ke rumah untuk rekap harian atau kulakan.', 'warn');
      return true;
    }

    const dayRule = this.trafficCtrl.getRuleForDay(s.day);
    const maxQueue = dayRule.max_concurrent_queue;
    const maxDaily = dayRule.max_daily_customers;
    const bellOutcome = this.npcHomeLife.handleBellRung({
      bellPos: cPos,
      radius,
      hour: s.hour,
      day: s.day,
      reputation: s.reputation,
      currentQueueCount: s.activeOrders.length,
      todayCustomersTotal: s.todayCustomersServed + s.activeOrders.length,
      maxConcurrentQueue: maxQueue,
      maxDailyCustomers: maxDaily,
    });

    let totalResponders = 0;
    for (const agent of bellOutcome.triggeredAgents) {
      totalResponders += 1;
      if (agent.state === 'EXITING_HOUSE') {
        this.neighborhoodHomes.triggerDoorOpen(agent.homeId, 2.2);
      } else {
        // Porch or outdoor resident immediately spawns order & approaches cart
        const ord = this.store.spawnCartCustomer(agent.name, 'warga', maxQueue, agent.isRegular);
        if (ord) {
          agent.activeOrderId = ord.id;
          this.cartCtrl.registerCaller(
            {
              id: agent.id,
              name: agent.name,
              source: 'porch',
              homeId: agent.homeId,
              orderId: ord.id,
              isRegular: agent.isRegular,
            },
            agent.position,
          );
        }
      }
    }

    // Street pedestrian check when near Jalan Utama, Pos Ronda, Kampus, or Taman
    const currentCount = s.activeOrders.length + bellOutcome.triggeredAgents.length;
    if (
      totalResponders === 0 &&
      currentCount < maxQueue &&
      s.todayCustomersServed + currentCount < maxDaily
    ) {
      const tel = this.cartCtrl.getTelemetry();
      const streetChance = this.trafficCtrl.computeEffectiveBuyChance({
        source: 'street',
        zoneId: tel.currentZoneId,
        hour: s.hour,
        activityModifier: 1.0,
        isRegular: false,
        reputation: s.reputation,
      });
      if (Math.random() <= streetChance) {
        const names = ['Mas Hendra', 'Mbak Sari', 'Pak Yanto', 'Dek Riko', 'Ibu Tuti', 'Mas Bima'];
        const custName = names[this.streetCustomerSeq++ % names.length];
        const custType = tel.currentZoneId === 'zona_4_ruko_sekolah' ? 'mahasiswa' : 'warga';
        const ord = this.store.spawnCartCustomer(custName, custType, maxQueue, false);
        if (ord) {
          totalResponders += 1;
          this.cartCtrl.registerCaller(
            { id: ord.id, name: ord.customerName, source: 'street', orderId: ord.id, isRegular: false },
            cPos,
          );
          this.spawnFloatingText(this.cartPosVec3, `👋 ${ord.customerName} memanggil!`, 'is-sale');
        }
      }
    }

    if (totalResponders > 0) {
      if (this.store.state.soundEnabled) sfx.playCustomerCall();
    } else {
      if (bellOutcome.ignoredSleepingCount > 0) {
        this.cb.onToast?.('💤 Warga di rumah sekitar lagi tidur/istirahat siang, tidak merespons.', 'info');
      }
      this.storyDirector.notifyPedestrianPassedWithoutBuying();
    }
    return true;
  }

  public notifyOrderServedFromUi(order: ActiveCustomerOrder, totalPaid: number): void {
    this.characters.notifyOrderServed(order.stallId, order.id);
    const agent = this.npcHomeLife.getAgentByOrderId(order.id);
    if (agent) {
      this.npcHomeLife.handlePurchaseCompleted(agent.id, totalPaid, this.store.state.day);
      this.cartCtrl.clearCaller(agent.id);
    } else {
      this.cartCtrl.clearCaller(order.id);
      this.kalibaruBus.emit('OnCustomerServed', {
        customer: { id: order.id, name: order.customerName, source: 'street', orderId: order.id, isRegular: false },
        payment: totalPaid,
      });
    }
  }

  public getResidentMetaForOrder(orderId: string): { isRegular: boolean; wasWatchingTv: boolean } | null {
    const agent = this.npcHomeLife.getAgentByOrderId(orderId);
    if (!agent) return null;
    return {
      isRegular: agent.isRegular,
      wasWatchingTv: agent.previousActivity === 'WATCHING_TV',
    };
  }

  public setRenderPaused(paused: boolean) {
    this.renderPaused = paused;
    if (!paused) {
      this.lastTime = performance.now();
    }
  }

  public applyGraphicsQuality(q: GraphicsQuality) {
    const dpr = window.devicePixelRatio || 1;
    if (q === 'low') {
      this.targetDpr = 0.78;
      this.adaptiveDpr = this.targetDpr;
      this.renderer.setPixelRatio(this.adaptiveDpr);
      this.renderer.shadowMap.enabled = false;
      this.renderer.shadowMap.autoUpdate = false;
      this.sunLight.castShadow = false;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    } else if (q === 'balanced') {
      this.targetDpr = Math.min(dpr, 1.0);
      this.adaptiveDpr = this.targetDpr;
      this.renderer.setPixelRatio(this.adaptiveDpr);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.autoUpdate = false;
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.shadowUpdateInterval = 0.9;
      this.lastSunPos.set(0, -999, 0);
      this.shadowTimer = this.shadowUpdateInterval;
      this.renderer.shadowMap.needsUpdate = true;
    } else {
      this.targetDpr = Math.min(dpr, 1.45);
      this.adaptiveDpr = this.targetDpr;
      this.renderer.setPixelRatio(this.adaptiveDpr);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.autoUpdate = false;
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.shadowUpdateInterval = 1 / 30;
      this.shadowTimer = this.shadowUpdateInterval;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.lowFpsStreak = 0;
    this.highFpsStreak = 0;
    this.postfx.setQuality(q);
    this.characters.setShadowsEnabled(q === 'ultra');
    this.humanPool.setShadowsEnabled(q === 'ultra');
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
    this.handleResize();
  }

  public syncWorld(animateNew = true, opts?: { skipStagePop?: boolean; skipPopPlotId?: string }) {
    const s = this.store.state;
    this.worldPickables.length = 0;

    const stageChanged = animateNew && s.propertyStage > this.prevPropertyStage;
    const propRes = rebuildPlayerProperty(
      this.propertyGroup,
      s,
      this.mats,
      this.worldPickables,
      stageChanged && !opts?.skipStagePop,
      this.popAnimations,
    );
    this.stallPositions = propRes.stallPositions;
    this.stallUpgradeGroups = propRes.stallUpgradeGroups;
    this.bayDoorAnchors = propRes.bayDoorAnchors;
    this.facilityAnchors = propRes.facilityAnchors;
    this.facilityGroups = propRes.facilityGroups;
    this.crewSlots = propRes.crewSlots;
    this.juraganSlot.copy(propRes.juraganSlot);
    this.dinerSeats = propRes.dinerSeats;
    this.queueAnchors = propRes.queueAnchors;
    this.barberPole = propRes.barberPole;
    this.currentStageGroup = propRes.stageGroup;
    this.steam.setOrigins(propRes.steamOrigins);

    const plotRes = rebuildPlots3D(
      this.plotsGroup,
      s,
      this.mats,
      this.worldPickables,
      this.prevOwnedPlots,
      animateNew,
      this.popAnimations,
      opts?.skipPopPlotId,
    );
    this.plotAnchors = plotRes.anchors;
    this.plotCounterPositions = plotRes.counterPositions;
    this.plotObstacleBoxes = plotRes.obstacleBoxes;

    const activeDramaIds = this.dramaStaging.getActiveDramaDefIds();
    this.prevActiveDramaKey = activeDramaIds.join(',');
    this.characters.syncCrewAndNpcs(s, this.crewSlots, this.juraganSlot, this.dinerSeats, activeDramaIds);
    this.characters.syncActiveOrders(s.activeOrders, this.queueAnchors, {
      mobileCartPos: this.isMobileCartActive() ? this.cartPosVec3 : null,
      residentOrderIds: this.residentOrderIdsScratch,
    });
    this.characters.syncPengamen(s.activePengamen, s.propertyStage);
    this.mobileCart3D.setVisible(!this.isIndoorMode && this.isMobileCartActive());
    this.mobileCart3D.syncStockVisual(this.store.getTotalSellableStock());

    this.fairyLightsGroup.visible = s.hasFairyLights;
    this.mascotCat.visible = s.hasMascotCat;

    // Refresh additive glow halos cleanly for streetlamps + active business facade neons
    this.glowHalos.clear();
    this.glowHalos.addMany(this.env.lampGlowHalos);
    if (s.propertyStage >= 2) {
      this.glowHalos.addMany([
        { x: -3.8, y: 3.1, z: 1.5, color: '#FDE68A', size: 1.65, nightOnly: true },
        { x: 0.0, y: 3.1, z: 1.5, color: '#FDE68A', size: 1.65, nightOnly: true },
        { x: 3.8, y: 3.1, z: 1.5, color: '#FDE68A', size: 1.65, nightOnly: true },
        { x: 0.0, y: 4.85, z: 1.1, color: '#FBBF24', size: 2.1, nightOnly: true },
      ]);
    } else if (s.propertyStage === 1) {
      this.glowHalos.add({ x: 0.0, y: 2.45, z: 0.8, color: '#FDE68A', size: 1.85, nightOnly: true });
    }
    if (s.hasFairyLights) {
      for (const fx of [-6.3, -2.1, 2.1, 6.3]) {
        this.glowHalos.add({ x: fx, y: 3.45, z: 4.8, color: '#FEF08A', size: 1.35, nightOnly: true });
      }
    }
    this.glowHalos.rebuildIfNeeded();

    if (stageChanged && !opts?.skipStagePop) {
      this.camDir.resetForStage(s.propertyStage);
      this.spawnFloatingText(new THREE.Vector3(0, 3.2, 1.0), '🏗️ NAIK KELAS BERHASIL!', 'is-vip');
      this.characters.spawnCoinBurst(new THREE.Vector3(0, 2.0, 1.5), 28);
    }

    this.prevPropertyStage = s.propertyStage;
    this.prevOwnedPlots.clear();
    for (const pid of s.unlockedPlots) this.prevOwnedPlots.add(pid);

    this.updateMissionWaypoint();

    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  public playIntroTrailer(onComplete?: () => void) {
    this.cinematic.playIntroTrailer(onComplete);
  }

  public skipCinematic() {
    this.cinematic.skip();
  }

  public isCinematicActive(): boolean {
    return this.cinematic.isActive();
  }

  public playMutationCinematic(info: WorldMutationInfo) {
    const s = this.store.state;
    if (info.kind === 'cart_buyout') {
      this.syncWorld(false);
      this.cinematic.playUpgradeShowcase({
        kicker: 'RESMI MILIKMU!',
        title: '🛒 Gerobak Resmi Ditebus',
        caption: 'Gerobak kayu kini 100% milikmu lengkap dengan plat kuningan & bendera pemilik!',
        details: [
          '🏡 Usaha Samping Rumah Resmi Berkembang',
          '📜 Izin Usaha Mikro Kalibaru Aktif',
          '✨ Tampilan Baru: Perlengkapan Warung Lengkap',
        ],
        focusPos: new THREE.Vector3(0, 1.85, 0.5),
        camStartOffset: new THREE.Vector3(-4.8, 3.2, 6.2),
        camEndOffset: new THREE.Vector3(4.8, 3.6, 6.4),
        highlightObj: this.stallUpgradeGroups.get('warkop') ?? null,
        duration: 3.3,
        returnAfter: true,
        onRevealPeak: () => {
          this.characters.spawnCoinBurst(new THREE.Vector3(0, 2.0, 1.2), 24);
          this.spawnFloatingText(new THREE.Vector3(0, 2.8, 1.0), '🛒 GEROBAK MILIKMU!', 'is-vip');
          if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
        },
      });
      return;
    }

    if (info.kind === 'stage_upgrade') {
      this.syncWorld(true, { skipStagePop: true });
      const prevStage = Math.max(0, s.propertyStage - 1);
      const prevDef = PROPERTY_STAGES[prevStage] ?? PROPERTY_STAGES[0];
      const stageDef = PROPERTY_STAGES[s.propertyStage] ?? PROPERTY_STAGES[1];
      const footprint: [number, number, number] =
        s.propertyStage === 1
          ? [10.4, 7.6, 4.4]
          : s.propertyStage === 2
            ? [15.4, 8.2, 5.2]
            : s.propertyStage === 3
              ? [15.6, 8.4, 8.8]
              : [15.8, 8.6, 12.6];
      const centerZ = s.propertyStage >= 2 ? -1.8 : -0.4;

      const stageDetailsMap: Record<
        number,
        {
          details: string[];
          shotTitle: string;
          shotCaption: string;
          focusPos: THREE.Vector3;
          camStartOffset: THREE.Vector3;
          camEndOffset: THREE.Vector3;
        }
      > = {
        1: {
          details: [
            `⛺ ${prevDef.shortName} → ${stageDef.shortName}`,
            `👥 Antrean: ${prevDef.maxQueueSlots} → ${stageDef.maxQueueSlots} Slot`,
            '☕ Menu Baru: Kopi Susu & Indomie',
            '🪑 2 Meja Makan + Rak Stok Fisik',
          ],
          shotTitle: '☕ Konter Kopi, Rak Stok & 2 Meja Makan',
          shotCaption: 'Warung Tenda permanen dengan tenda spanduk, mesin espresso, dan area duduk mahasiswa!',
          focusPos: new THREE.Vector3(0.4, 1.85, -0.4),
          camStartOffset: new THREE.Vector3(-6.2, 3.6, 8.6),
          camEndOffset: new THREE.Vector3(6.4, 3.9, 8.2),
        },
        2: {
          details: [
            `🏪 ${prevDef.shortName} → ${stageDef.shortName}`,
            `👥 Antrean: ${prevDef.maxQueueSlots} → ${stageDef.maxQueueSlots} Slot`,
            '🚪 3 Bay: Warkop, Sembako & Bakso',
            '👨‍🍳 Buka Rekrut Kru & Fasilitas Modern',
          ],
          shotTitle: '🏪 3 Bay Gerai Permanen & Teras Ruko',
          shotCaption: 'Ruko Tropis Nusantara resmi berdiri dengan Warkop aktif, bay Sembako, dan bay Bakso!',
          focusPos: new THREE.Vector3(0, 2.2, 1.2),
          camStartOffset: new THREE.Vector3(-8.5, 4.2, 10.2),
          camEndOffset: new THREE.Vector3(8.5, 4.5, 10.2),
        },
        3: {
          details: [
            `🏬 Tambah Lantai 2 (${prevDef.floors} → ${stageDef.floors} Lantai)`,
            `👥 Antrean: ${prevDef.maxQueueSlots} → ${stageDef.maxQueueSlots} Slot`,
            '💈 Buka Barber, Laundry & Konter HP',
            '🪜 Balkon Besi Tempa & Tangga Samping',
          ],
          shotTitle: '🏬 Ekspansi Lantai 2 & Balkon Besi Tempa',
          shotCaption: 'Lantai 2 kini siap menampung Barbershop Fade, Laundry Kilat, dan Konter HP!',
          focusPos: new THREE.Vector3(0, 5.4, 1.3),
          camStartOffset: new THREE.Vector3(-9.2, 3.4, 11.4),
          camEndOffset: new THREE.Vector3(9.2, 3.8, 11.4),
        },
        4: {
          details: [
            `🏙️ Tambah Lantai 3 (${prevDef.floors} → ${stageDef.floors} Lantai)`,
            '🍵 Buka Kafe Matcha, Studio & NusaMart',
            '✨ Pergola Atap, Panel Surya & Toren',
            '🗺️ Siap Ekspansi 7 Kavling Kawasan',
          ],
          shotTitle: '🏙️ Puncak Menara 3 Lantai & Kafe Atap',
          shotCaption: 'Landmark ekonomi Distrik Kalibaru dengan Kafe Matcha Atap, panel surya, dan papan neon!',
          focusPos: new THREE.Vector3(0, 9.2, 0.4),
          camStartOffset: new THREE.Vector3(-10.5, 4.4, 12.8),
          camEndOffset: new THREE.Vector3(10.5, 4.8, 12.8),
        },
      };

      const stInfo = stageDetailsMap[s.propertyStage] ?? stageDetailsMap[2];

      this.cinematic.playConstructionCutscene({
        kicker: `NAIK KELAS · TAHAP ${s.propertyStage} · 1/2`,
        title: `${stageDef.emoji} Membangun ${stageDef.title}`,
        caption: stageDef.visualSummary,
        details: stInfo.details,
        center: new THREE.Vector3(0, 0.2, centerZ),
        footprint,
        targetObj: this.currentStageGroup,
        duration: 2.6,
        useScaffolding: true,
        showcaseShot: {
          kicker: `DETAIL NAIK KELAS · 2/2`,
          title: stInfo.shotTitle,
          caption: stInfo.shotCaption,
          details: stInfo.details,
          focusPos: stInfo.focusPos,
          camStartOffset: stInfo.camStartOffset,
          camEndOffset: stInfo.camEndOffset,
          duration: 2.6,
        },
        onRevealPeak: () => {
          this.characters.spawnCoinBurst(new THREE.Vector3(0, 2.5, 1.5), 32);
          this.spawnFloatingText(new THREE.Vector3(0, 3.6, 1.0), `🏗️ ${stageDef.shortName} BERDIRI!`, 'is-vip');
          if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
        },
        onComplete: () => {
          this.camDir.resetForStage(s.propertyStage);
        },
      });
      return;
    }

    if (info.kind === 'plot_bought' && info.targetId) {
      const plotDef = LAND_PLOTS.find((p) => p.id === info.targetId);
      this.syncWorld(true, { skipPopPlotId: info.targetId });
      const plotObj = this.plotsGroup.getObjectByName(`plot_${info.targetId}`) ?? null;
      if (plotDef) {
        const [px, py, pz] = plotDef.position;
        const [pw, pd] = plotDef.size;
        const height = plotDef.visualType === 'plasa' ? 9.0 : plotDef.visualType === 'minimarket' ? 7.2 : 4.5;
        const plotDetails = [
          `🏗️ ${plotDef.buildingName} Berdiri`,
          `💰 Bagi Hasil +${formatRp(plotDef.activeDividendPerDay, true)}/hari`,
          `👥 Arus Pembeli +${Math.round(plotDef.trafficBonus * 100)}%`,
          `⭐ Reputasi +${plotDef.reputationBonus}`,
        ];
        this.cinematic.playConstructionCutscene({
          kicker: 'KAVLING BARU · 1/2',
          title: `${plotDef.emoji} Membangun ${plotDef.buildingName}`,
          caption: plotDef.description,
          details: plotDetails,
          center: new THREE.Vector3(px, py, pz),
          footprint: [pw, pd, height],
          targetObj: plotObj,
          duration: 2.4,
          useScaffolding: true,
          returnAfter: true,
          showcaseShot: {
            kicker: 'DETAIL KAVLING · 2/2',
            title: `${plotDef.emoji} ${plotDef.buildingName} Resmi Beroperasi!`,
            caption: `Aset kawasan bertambah ${formatRp(plotDef.assetValue, true)} dan menarik warga baru setiap hari.`,
            details: plotDetails,
            focusPos: new THREE.Vector3(px, py + height * 0.42, pz),
            camStartOffset: new THREE.Vector3(-pw * 0.85, height * 0.65 + 3.2, pd * 1.05),
            camEndOffset: new THREE.Vector3(pw * 0.85, height * 0.72 + 3.6, pd * 1.05),
            duration: 2.2,
          },
          onRevealPeak: () => {
            this.characters.spawnCoinBurst(new THREE.Vector3(px, py + 2.4, pz), 28);
            this.spawnFloatingText(new THREE.Vector3(px, py + 3.4, pz), `🏗️ ${plotDef.buildingName}!`, 'is-vip');
            if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
          },
        });
        return;
      }
    }

    if (info.kind === 'stall_unlocked' && info.targetId) {
      this.syncWorld(false);
      const stallDef = STALLS.find((st) => st.id === info.targetId);
      const doorPos = this.bayDoorAnchors.get(info.targetId) ?? this.stallPositions.get(info.targetId);
      if (stallDef && doorPos) {
        const menuList = PRODUCTS.filter((p) => p.stallId === stallDef.id)
          .slice(0, 3)
          .map((p) => p.name)
          .join(', ');
        this.cinematic.playRollingDoorOpening({
          kicker: 'GERAI BARU DIBUKA',
          title: `${stallDef.emoji} ${stallDef.name}`,
          caption: 'Rolling door terbuka — konter, rak stok, dan menu baru resmi siap melayani pembeli!',
          details: [
            '🚪 Rolling Door Terbuka',
            menuList ? `🍽️ Menu: ${menuList}` : `🏪 Gerai ${stallDef.shortName} Aktif`,
            '📦 Bonus Stok Awal +8/menu',
            '⭐ Reputasi +4',
          ],
          doorWorldPos: doorPos,
          onRevealPeak: () => {
            this.characters.spawnCoinBurst(doorPos, 24);
            this.spawnFloatingText(doorPos, `${stallDef.emoji} RESMI DIBUKA!`, 'is-vip');
            if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
          },
        });
        return;
      }
    }

    if (info.kind === 'stall_upgraded' && info.targetId) {
      this.syncWorld(false);
      const stallDef = STALLS.find((st) => st.id === info.targetId);
      const pos = this.stallPositions.get(info.targetId) ?? new THREE.Vector3(0, 1.8, 1.4);
      const lv = s.stalls[info.targetId]?.level ?? 2;
      const prevLv = Math.max(1, lv - 1);
      const totalDemandPct = (lv - 1) * 25;
      const visualByLv: Record<number, string> = {
        2: s.propertyStage <= 1 ? 'Lampu LED Kanopi & Rak Sirup/Toples' : 'Lampu LED Kanopi & Rak Display Konter',
        3: s.propertyStage <= 1 ? 'Lentera Gantung & Peralatan Pro' : 'Lampu Pilar Ganda & Lencana Bintang Emas',
        4: s.propertyStage <= 1 ? 'Papan Mahkota Emas & Detail Premium' : 'Bingkai Emas Konter & Fascia Premium',
        5: 'Mahkota Lampu Sultan Lv 5',
      };
      const visualLabel = visualByLv[lv] ?? 'Upgrade Visual & Peralatan Pro';
      this.cinematic.playUpgradeShowcase({
        kicker: `UPGRADE LAPAK · LV ${prevLv} → LV ${lv}`,
        title: `${stallDef?.emoji ?? '⭐'} ${stallDef?.name ?? 'Gerai'} Naik Level ${lv}!`,
        caption: `Peralatan & tampilan ${stallDef?.shortName ?? 'gerai'} diperbarui — ${visualLabel} terpasang!`,
        details: [
          `⬆️ Level ${prevLv} → Level ${lv}`,
          `📈 Minat Pembeli +25% (Total +${totalDemandPct}%)`,
          '💎 Aset +Rp 1,50 jt · Rep +2',
          `✨ Tampilan Baru: ${visualLabel}`,
        ],
        focusPos: pos,
        camStartOffset: new THREE.Vector3(-4.2, 2.2, 6.8),
        camEndOffset: new THREE.Vector3(4.2, 2.5, 6.8),
        highlightObj: this.stallUpgradeGroups.get(info.targetId) ?? null,
        duration: 3.4,
        returnAfter: true,
        onRevealPeak: () => {
          this.characters.spawnCoinBurst(pos, 22);
          this.spawnFloatingText(pos, `⬆️ ${stallDef?.shortName ?? 'LAPAK'} LV ${lv}!`, 'is-vip');
          if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
        },
      });
      return;
    }

    if (info.kind === 'facility_bought' && info.targetId) {
      this.syncWorld(false);
      const fac = FACILITIES.find((f) => f.id === info.targetId);
      const pos = this.facilityAnchors.get(info.targetId) ?? new THREE.Vector3(0, 3.2, 0.5);
      const facDetails: string[] = ['🛠️ Fasilitas Terpasang di Kawasan'];
      if (fac?.trafficBoost) facDetails.push(`👥 Arus Pembeli +${Math.round(fac.trafficBoost * 100)}%`);
      if (fac?.repBoost) facDetails.push(`⭐ Reputasi +${fac.repBoost}`);
      if (fac?.priceToleranceBoost) facDetails.push(`💰 Toleransi Harga +${Math.round(fac.priceToleranceBoost * 100)}%`);
      if (fac?.stockCapBonus) facDetails.push(`📦 Kapasitas Stok +${Math.round(fac.stockCapBonus * 100)}%`);
      if (fac?.preventsOutage) facDetails.push('⚡ Anti Padam Listrik PLN');
      if (fac?.preventsTheft) facDetails.push('🛡️ Anti Drama Pungli');
      this.cinematic.playUpgradeShowcase({
        kicker: 'FASILITAS MODERN TERPASANG',
        title: `${fac?.emoji ?? '🛠️'} ${fac?.name ?? 'Fasilitas Baru'}`,
        caption: fac?.description ?? 'Fasilitas modern aktif memperkuat kawasan usahamu!',
        details: facDetails,
        focusPos: pos,
        camStartOffset: new THREE.Vector3(-5.2, 2.8, 7.6),
        camEndOffset: new THREE.Vector3(5.2, 3.2, 7.6),
        highlightObj: this.facilityGroups.get(info.targetId) ?? null,
        duration: 3.3,
        returnAfter: true,
        onRevealPeak: () => {
          this.characters.spawnCoinBurst(pos, 22);
          this.spawnFloatingText(pos, `${fac?.emoji ?? '🛠️'} TERPASANG!`, 'is-vip');
          if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
        },
      });
      return;
    }

    if (info.kind === 'partner_hired') {
      this.syncWorld(false);
      const targetStallId = info.targetId ?? Object.values(s.stalls).find((st) => st.partnerId)?.id;
      const stallDef = targetStallId ? STALLS.find((st) => st.id === targetStallId) : undefined;
      const partnerId = targetStallId ? s.stalls[targetStallId]?.partnerId : s.hiredPartners[s.hiredPartners.length - 1];
      const partnerDef = partnerId ? PARTNERS.find((p) => p.id === partnerId) : undefined;
      const pos = (targetStallId ? this.crewSlots.get(targetStallId) : null) ?? new THREE.Vector3(0, 1.6, 1.2);
      this.characters.triggerCrewWalkIn(targetStallId);
      const crewDetails = [
        `👨‍🍳 ${partnerDef?.name ?? 'Kru'} → ${stallDef?.shortName ?? 'Konter'}`,
        partnerDef ? `⚡ Kecepatan Layani +${Math.round(partnerDef.serveSpeedBonus * 100)}%` : '⚡ Layanan Lebih Cepat',
        '🤖 Auto-Layani Saat Kamu Online',
      ];
      if (partnerDef?.repBonus) crewDetails.push(`⭐ Reputasi +${partnerDef.repBonus}`);
      this.cinematic.playUpgradeShowcase({
        kicker: 'KRU BARU BERTUGAS',
        title: `${partnerDef?.emoji ?? '👨‍🍳'} ${info.label ?? 'Kru Baru Bergabung!'}`,
        caption: partnerDef
          ? `${partnerDef.role} (${partnerDef.trait}) resmi menempati konter & langsung siap meracik pesanan!`
          : 'Kru masuk ke pos konter dan siap membantu melayani antrean.',
        details: crewDetails,
        focusPos: pos.clone().add(new THREE.Vector3(0, 0.9, 0)),
        camStartOffset: new THREE.Vector3(-3.8, 2.2, 6.6),
        camEndOffset: new THREE.Vector3(3.8, 2.4, 6.6),
        duration: 3.1,
        returnAfter: true,
        onRevealPeak: () => {
          this.characters.spawnCoinBurst(pos, 18);
          this.spawnFloatingText(pos, `👨‍🍳 ${partnerDef?.name ?? 'KRU'} SIAP!`, 'is-vip');
        },
      });
      return;
    }

    if (info.kind === 'decor_changed') {
      this.syncWorld(false);
      const isCat = info.targetId === 'cat';
      const isLights = info.targetId === 'lights';
      const isNeon = info.targetId === 'neon';
      const focusPos = isCat
        ? new THREE.Vector3(-4.35, 0.85, 3.6)
        : isLights
          ? new THREE.Vector3(0, 3.5, 4.6)
          : isNeon
            ? new THREE.Vector3(0, s.propertyStage >= 4 ? 12.6 : s.propertyStage === 3 ? 9.0 : 5.4, -0.5)
            : new THREE.Vector3(0, 2.8, 0.6);
      const highlightObj = isCat ? this.mascotCat : isLights ? this.fairyLightsGroup : null;
      const decorDetails = isCat
        ? ['🐱 Maskot Kucing Oren Hadir di Teras', '⭐ Reputasi +5 · Daya Tarik Naik', '✨ Animasi Ekor & Napas Aktif']
        : isLights
          ? ['✨ Lampu Hias Hangat Terpasang', '🌙 Mempercantik Suasana Sore & Malam', '⭐ Daya Tarik Kawasan Naik']
          : isNeon
            ? ['💡 Papan Neon Atap Menyala Terang', '🏙️ Tampak Mencolok dari Jalan Utama', '⭐ Reputasi & Prestise Naik']
            : [`🎨 ${info.label ?? 'Tema Fasad Baru'}`, '✨ Cat Dinding, Atap & Trim Diperbarui', '🏪 Tampilan Gedung Langsung Berubah'];
      this.cinematic.playUpgradeShowcase({
        kicker: 'DEKORASI & GAYA BARU',
        title: `✨ ${info.label ?? 'Tampilan Kawasan Diperbarui'}`,
        caption: 'Tampilan baru langsung aktif menghiasi Distrik Kalibaru!',
        details: decorDetails,
        focusPos,
        camStartOffset: isCat ? new THREE.Vector3(-3.2, 2.0, 4.4) : new THREE.Vector3(-7.5, 3.8, 10.6),
        camEndOffset: isCat ? new THREE.Vector3(3.2, 2.2, 4.4) : new THREE.Vector3(7.5, 4.2, 10.6),
        highlightObj,
        duration: 3.1,
        returnAfter: true,
        onRevealPeak: () => {
          this.characters.spawnCoinBurst(focusPos, 18);
        },
      });
      return;
    }

    this.syncWorld(info.kind !== 'reset');
  }

  private updateMissionWaypoint() {
    this.rebuildAvatarObstacles();
    const s = this.store.state;
    if (s.propertyStage === 0) {
      this.camDir.setWaypoint(new THREE.Vector3(2.0, 4.15, 0.8));
    } else if (s.propertyStage === 1) {
      this.camDir.setWaypoint(new THREE.Vector3(0, 4.9, 0.2));
    } else if ((s.lifeTier >= 2 || s.propertyStage >= 2) && s.unlockedPlots.length < 7) {
      const nextPlot = Array.from(this.plotAnchors.entries()).find(([id]) => !s.unlockedPlots.includes(id));
      if (nextPlot) {
        this.camDir.setWaypoint(new THREE.Vector3(nextPlot[1].x, 5.1, nextPlot[1].z));
        return;
      }
      this.camDir.setWaypoint(null);
    } else {
      this.camDir.setWaypoint(null);
    }
  }

  private rebuildAvatarObstacles() {
    const stage = this.store.state.propertyStage;
    const bridgeUnlocked = this.store.state.unlockedPlots.includes('plot_jembatan');
    const boxes: AvatarObstacleBox[] = [
      getPlayerPropertyObstacleBox(stage, this.isMobileCartActive()),
    ];

    // Sungai Kalibaru water barriers (open corridor strictly at plot_jembatan x in [8.65, 14.35] when owned!)
    if (bridgeUnlocked) {
      boxes.push({ minX: -40, maxX: 8.65, minZ: 15.8, maxZ: 26.3, maxY: 1.0, label: 'river_west' });
      boxes.push({ minX: 14.35, maxX: 40, minZ: 15.8, maxZ: 26.3, maxY: 1.0, label: 'river_east' });
    } else {
      boxes.push({ minX: -40, maxX: 40, minZ: 15.8, maxZ: 26.3, maxY: 1.0, label: 'river_full' });
    }

    for (let i = 0; i < this.plotObstacleBoxes.length; i++) {
      boxes.push(this.plotObstacleBoxes[i]);
    }
    if (this.neighborhoodHomes) {
      const homeBoxes = this.neighborhoodHomes.getObstacleBoxes();
      for (let i = 0; i < homeBoxes.length; i++) {
        boxes.push(homeBoxes[i]);
      }
    }

    this.avatarObstacleBoxes = boxes;
    this.avatarObstacleCircles = STATIC_OBSTACLES.map((o) => ({
      x: o.x,
      z: o.z,
      radius: o.radius,
      maxY: 3.2,
      label: o.label,
    }));
  }

  private syncDynamicObstacles() {
    const out = this.activeDynamicObstacles;
    const pool = this.dynamicObstaclePool;
    out.length = 0;
    let poolIdx = 0;

    // 1. 6 Moving Traffic Vehicles & Riders from Rust WASM
    const vehBoxes = this.characters.getVehicleBoxes();
    for (let i = 0; i < vehBoxes.length && poolIdx < pool.length; i++) {
      const vb = vehBoxes[i];
      const isMotor = this.characters.isVehicleMotor(i);
      const slot = pool[poolIdx++];
      slot.id = isMotor ? `traffic_motor_${i}` : `traffic_veh_${i}`;
      slot.kind = isMotor ? 'rider' : 'vehicle';
      slot.minX = vb.x - vb.halfLength;
      slot.maxX = vb.x + vb.halfLength;
      slot.minZ = vb.z - vb.halfWidth;
      slot.maxZ = vb.z + vb.halfWidth;
      slot.maxY = isMotor ? 1.85 : 2.15;
      slot.speed = vb.speed;
      slot.velX = vb.dir * vb.speed;
      slot.velZ = 0;
      out.push(slot);
    }

    // 2. Parked Rush Order Ojol / VIP Scooter
    const ro = this.characters.rushOrder;
    if (ro.active && poolIdx < pool.length) {
      const slot = pool[poolIdx++];
      slot.id = `rush_${ro.kind}`;
      slot.kind = 'parked_vehicle';
      slot.minX = ro.position.x - 1.05;
      slot.maxX = ro.position.x + 1.05;
      slot.minZ = SPATIAL.ojolBayZ - 0.45;
      slot.maxZ = SPATIAL.ojolBayZ + 0.45;
      slot.maxY = 1.85;
      slot.speed = 0;
      slot.velX = 0;
      slot.velZ = 0;
      out.push(slot);
    }

    // 2b. Permanent Parked Courier Scooter beside North Curb Bay
    if (poolIdx < pool.length) {
      const slot = pool[poolIdx++];
      slot.id = 'parked_warung_scooter';
      slot.kind = 'parked_vehicle';
      slot.minX = -6.5;
      slot.maxX = -4.7;
      slot.minZ = SPATIAL.ojolBayZ - 0.42;
      slot.maxZ = SPATIAL.ojolBayZ + 0.42;
      slot.maxY = 1.85;
      slot.speed = 0;
      slot.velX = 0;
      slot.velZ = 0;
      out.push(slot);
    }

    // 3. Parked Grosir Delivery Truck
    if (this.dramaStaging.isGrosirTruckParked() && poolIdx < pool.length) {
      const slot = pool[poolIdx++];
      slot.id = 'grosir_truck';
      slot.kind = 'parked_vehicle';
      slot.minX = SPATIAL.grosirBayX - 1.92;
      slot.maxX = SPATIAL.grosirBayX + 1.92;
      slot.minZ = SPATIAL.grosirBayZ - 0.82;
      slot.maxZ = SPATIAL.grosirBayZ + 0.82;
      slot.maxY = 2.6;
      slot.speed = 0;
      slot.velX = 0;
      slot.velZ = 0;
      out.push(slot);
    }

    // 4. Active NPCs (queued customers, story NPCs, pengamen, ambient citizens, drama actors)
    const afterChar = this.characters.collectNpcObstacleBoxes(pool, poolIdx);
    for (let i = poolIdx; i < afterChar; i++) out.push(pool[i]);
    poolIdx = afterChar;

    const afterDrama = this.dramaStaging.collectActorObstacleBoxes(pool, poolIdx);
    for (let i = poolIdx; i < afterDrama; i++) out.push(pool[i]);
  }

  private handleDynamicCollision = (hit: AvatarDynamicCollisionHit) => {
    const isMotor = hit.kind === 'rider' || hit.id.startsWith('rush_');
    sfx.playKlakson(isMotor ? 'motor' : 'car');
    const warnBubble = isMotor ? '📣 TIN! Awas motor!' : '📣 TIN! Awas kendaraan!';
    this.avatar?.triggerAction('startle', warnBubble);
    const pos = this.avatar?.getSnapshot().position;
    const wx = pos ? pos[0] : 0;
    const wy = pos ? pos[1] : 0.16;
    const wz = pos ? pos[2] : SPATIAL.roadCenterZ;
    this.scratchVec.set(wx, wy + 1.1, wz);
    this.spawnFloatingText(this.scratchVec, isMotor ? '📣 TIN! Awas motor!' : '📣 TIN! Awas mobil!', 'is-vip');
    this.cb.onVehicleCollision?.({
      kind: hit.kind,
      id: hit.id,
      speed: hit.speed,
      worldPos: { x: wx, y: wy, z: wz },
    });
    this.cb.onDialogueCue?.({
      speakerId: hit.id,
      speakerName: isMotor ? 'Pengendara Motor' : 'Sopir Jalanan',
      persona: 'npc',
      text: isMotor ? 'Waduh hati-hati di jalan, Mas/Mba!' : 'Pelan-pelan nyebrangnya ya Juragan!',
      worldPos: { x: wx, y: wy, z: wz },
    });
  };

  private createAvatarAdapter(): WorldAvatarAdapter {
    this.rebuildAvatarObstacles();
    return {
      mapId: 'kalibaru',
      spawnPosition: new THREE.Vector3(-0.8, 0.16, 5.2),
      // Face North (-Z) toward the home warung so camera-relative WASD aligns directly with N/W/S/E.
      spawnYaw: Math.PI,
      bounds: this.exteriorBounds,
      getActiveBounds: () => (this.isIndoorMode ? this.houseInterior.getBounds() : this.exteriorBounds),
      getGroundY: (x, z) =>
        this.isIndoorMode
          ? 0.04
          : getKalibaruGroundHeight(
              x,
              z,
              this.store.state.propertyStage,
              this.store.state.unlockedPlots.includes('plot_jembatan'),
            ),
      getObstacleBoxes: () => (this.isIndoorMode ? this.houseInterior.getObstacleBoxes() : this.avatarObstacleBoxes),
      getObstacleCircles: () => (this.isIndoorMode ? [] : this.avatarObstacleCircles),
      getDynamicObstacleBoxes: () => (this.isIndoorMode ? [] : this.activeDynamicObstacles),
      onDynamicCollision: this.handleDynamicCollision,
      getSpeedMultiplier: () => this.cartCtrl.getWalkSpeedMultiplier(),
      isPushingCart: () => this.workFsm.isPushingCart(),
      isWakeUpLocked: () =>
        this.isMobileCartActive() && (this.workFsm.getState() === 'BEDROOM_WAKEUP' || Boolean(this.avatar?.isInBed())),
      isIndoor: () => this.isIndoorMode,
      getSleepingBedCamera: () => {
        if (!this.isIndoorMode || !this.avatar) return null;
        if (this.avatar.isLyingInBed() || (this.avatar.isInBed() && this.avatar.getBedGetUpProgress() < 0.58)) {
          return {
            position: this.houseInterior.anchors.bedCameraPos,
            target: this.houseInterior.anchors.bedCameraTarget,
          };
        }
        return null;
      },
      onMovementAttemptWhileLocked: () => this.handleWakeUpFromBed(),
      onRingBell: () => this.ringVendorBell(),
      onToggleCart: () => this.toggleCartGrab(),
      getCartHudState: (): AvatarCartHudState | null => {
        if (!this.isMobileCartActive() || this.isIndoorMode) return null;
        const tel = this.cartCtrl.getTelemetry();
        const avPos = this.avatar?.getPosition();
        const canGrab = avPos ? this.cartCtrl.canGrabFrom({ x: avPos.x, y: avPos.y, z: avPos.z }) : false;
        const isPushing = this.workFsm.isPushingCart() || this.workFsm.isServingCustomer();
        return {
          visible: isPushing || canGrab,
          isPushing,
          canGrab,
          bellCooldownRatio: tel.bellCooldownTotal > 0 ? tel.bellCooldownLeft / tel.bellCooldownTotal : 0,
          bellReady: tel.canRingBell,
          isParkedAtHome: tel.isParkedAtHome,
        };
      },
      findNearestInteraction: (pos, maxRadius): AvatarInteractionTarget | null => {
        // A. House_Interior interactions (Bedroom Wake-Up, Morning Prep Table, FrontDoor, Bed Sleep)
        if (this.isIndoorMode) {
          if (this.workFsm.getState() === 'BEDROOM_WAKEUP') {
            return {
              id: 'indoor_wakeup',
              label: 'Bangun dari Kasur',
              position: this.houseInterior.anchors.bedInteractPos,
              kind: 'generic',
              onInteract: () => this.handleWakeUpFromBed(),
            };
          }
          if (this.avatar?.isInBed()) {
            return null;
          }
          const prepPos = this.houseInterior.anchors.prepTablePos;
          const doorPos = this.houseInterior.anchors.frontDoorPos;
          const bedPos = this.houseInterior.anchors.bedInteractPos;
          const dPrep = Math.hypot(pos.x - prepPos.x, pos.z - prepPos.z);
          const dDoor = Math.hypot(pos.x - doorPos.x, pos.z - doorPos.z);
          const dBed = Math.hypot(pos.x - bedPos.x, pos.z - bedPos.z);
          if (dPrep <= 2.45 && dPrep <= dDoor && dPrep <= dBed) {
            return {
              id: 'indoor_prep_table',
              label: this.workFsm.getSnapshot().morningPrepDone
                ? 'Cek & Muat Ulang Bahan Gerobak'
                : 'Siapkan Bahan ke Gerobak',
              position: prepPos,
              kind: 'stall',
              onInteract: () => this.handleMorningPrepInteract(),
            };
          }
          if (dDoor <= 2.35 && dDoor <= dBed) {
            return {
              id: 'indoor_front_door',
              label: 'Keluar ke Halaman Rumah',
              position: doorPos,
              kind: 'building',
              onInteract: () => this.handleExitHouseDoor(),
            };
          }
          if (dBed <= 2.45 && this.workFsm.canSleep(this.store.state.hour, this.store.getTotalSellableStock()).allowed) {
            return {
              id: 'indoor_bed_sleep',
              label: 'Tidur & Lihat Rekap Harian',
              position: bedPos,
              kind: 'generic',
              onInteract: () => this.handleSleepInBed(),
            };
          }
          return null;
        }

        const s = this.store.state;
        const ro = this.characters.rushOrder;
        const match = selectNearestInteraction({
          pos,
          maxRadius,
          propertyStage: s.propertyStage,
          orders: s.activeOrders,
          getOrderPos: (id, out) =>
            this.characters.getOrderPosition(id, out) ??
            this.characters.getResidentPositionByOrderId(id, this.npcHomeLife.getAgents(), out),
          rushOrder: ro.active ? { active: true, kind: ro.kind, position: ro.position } : null,
          pengamen: this.characters.getPengamenTarget(),
          drama: this.dramaStaging.getNearestActiveDrama(pos, maxRadius),
          storyNpc: this.characters.getNearestVisibleStoryNpc(pos, maxRadius),
          unlockedPlots: s.unlockedPlots,
          plotCounters: this.plotCounterPositions,
          scratchPos: this.nearestPosScratch,
          targetPosOut: this.nearestTargetPosScratch,
        });

        // B. In Stage 0 Mobile Cart Mode, prioritize Cart Grab & Exterior FrontDoor over legacy warung counter
        if (this.isMobileCartActive()) {
          if (match && (match.kind === 'order' || match.kind === 'npc' || match.kind === 'pengamen' || match.kind === 'drama')) {
            // Fall through to standard actor interaction below
          } else {
            const cPos = this.cartCtrl.getPosition();
            const dCart = Math.hypot(pos.x - cPos.x, pos.z - cPos.z);
            if (!this.workFsm.isPushingCart() && !this.workFsm.isServingCustomer() && dCart <= 2.75) {
              this.nearestTargetPosScratch.set(cPos.x, cPos.y + 1.1, cPos.z);
              return {
                id: 'mobile_cart_grab',
                label: 'Dorong Gerobak Keliling',
                position: this.nearestTargetPosScratch,
                kind: 'stall',
                onInteract: () => this.toggleCartGrab(),
              };
            }
            const dExtDoor = Math.hypot(pos.x - -2.7, pos.z - 0.85);
            if (dExtDoor <= 2.65) {
              this.nearestTargetPosScratch.set(-2.7, 1.2, 0.7);
              return {
                id: 'exterior_front_door',
                label: 'Masuk ke Dalam Rumah',
                position: this.nearestTargetPosScratch,
                kind: 'building',
                onInteract: () => this.handleEnterHouseDoor(),
              };
            }
            if (match?.kind === 'stall') {
              return null;
            }
          }
        }
        if (!match) return null;

        return {
          id: match.id,
          label: match.label,
          position: this.nearestTargetPosScratch,
          kind: match.avatarKind,
          onInteract: () => {
            if (match.kind === 'order') {
              const ord = match.order;
              const ok = this.store.serveOrder(ord.id);
              if (ok) {
                this.spawnFloatingText(
                  this.nearestTargetPosScratch,
                  `🧾 ${ord.qty}x ${ord.productName} · ${formatRp(ord.unitPrice * ord.qty, true)}`,
                  'is-sale',
                );
                this.avatar?.triggerAction('serve', `✨ Pesanan ${ord.customerName} siap!`);
                this.notifyOrderServedFromUi(ord, ord.unitPrice * ord.qty);
                this.cb.onDialogueCue?.({
                  speakerId: ord.id,
                  speakerName: ord.customerName,
                  persona: 'customer',
                  text:
                    ord.status === 'bargaining' && ord.bargainLine
                      ? ord.bargainLine
                      : `${ord.qty}x ${ord.productName}`,
                  worldPos: {
                    x: this.nearestTargetPosScratch.x,
                    y: this.nearestTargetPosScratch.y,
                    z: this.nearestTargetPosScratch.z,
                  },
                });
              }
              this.cb.onPick?.({
                kind: 'order',
                id: ord.id,
                label: ord.customerName,
                sublabel: ord.status,
              });
              return;
            }
            if (match.kind === 'ojol' || match.kind === 'vip') {
              const claimed = this.characters.claimRushOrder();
              if (claimed) {
                const served = this.store.serveQuickOrder(claimed);
                if (served.revenue > 0) {
                  this.spawnFloatingText(
                    this.characters.rushOrder.position,
                    `${claimed === 'vip' ? '🌟 VIP' : '🛵 KILAT'} +${formatRp(served.revenue, true)} (x${served.combo})`,
                    'is-vip',
                  );
                }
                this.avatar?.triggerAction('serve', `🛵 Pesanan ${claimed === 'vip' ? 'VIP' : 'Ojol'} beres!`);
                this.cb.onDialogueCue?.({
                  speakerId: 'rush_order',
                  speakerName: claimed === 'vip' ? 'Food Vlogger VIP' : 'Driver Ojol',
                  persona: 'customer',
                  text:
                    claimed === 'vip'
                      ? 'Mantap banget pelayanannya, siap saya ulas nih!'
                      : 'Siap Juragan, order kilat langsung meluncur!',
                  worldPos: {
                    x: this.characters.rushOrder.position.x,
                    y: this.characters.rushOrder.position.y,
                    z: this.characters.rushOrder.position.z,
                  },
                });
                this.cb.onPick?.({
                  kind: claimed,
                  id: 'rush_order',
                  label: match.label,
                });
              }
              return;
            }
            if (match.kind === 'pengamen') {
              this.avatar?.triggerAction('chat', '🎶 Mantap lagunya!');
              this.cb.onDialogueCue?.({
                speakerId: match.id,
                speakerName: match.label,
                persona: 'pengamen',
                text: `Permisi Juragan, numpang nyanyi "${match.songTitle}"...`,
                worldPos: {
                  x: this.nearestTargetPosScratch.x,
                  y: this.nearestTargetPosScratch.y,
                  z: this.nearestTargetPosScratch.z,
                },
              });
              this.cb.onPick?.({
                kind: 'pengamen',
                id: match.id,
                label: match.label,
                sublabel: match.songTitle,
              });
              return;
            }
            if (match.kind === 'drama') {
              this.avatar?.triggerAction('chat', 'Biar saya tangani!');
              this.cb.onPick?.({ kind: 'drama', id: match.id, label: match.dramaLabel });
              return;
            }
            if (match.kind === 'npc') {
              this.avatar?.triggerAction('chat', `Halo ${match.npcLabel}!`);
              this.cb.onDialogueCue?.({
                speakerId: match.id,
                speakerName: match.npcLabel,
                persona: 'npc',
                text: `Halo Juragan! Gimana kabar dagangan hari ini?`,
                worldPos: {
                  x: this.nearestTargetPosScratch.x,
                  y: this.nearestTargetPosScratch.y,
                  z: this.nearestTargetPosScratch.z,
                },
              });
              this.cb.onPick?.({
                kind: 'npc',
                id: match.id,
                label: match.npcLabel,
                sublabel: match.sublabel,
              });
              return;
            }
            if (match.kind === 'plot') {
              this.cb.onPick?.({ kind: 'plot', id: match.id, label: match.buildingName });
              return;
            }
            this.cb.onPick?.({ kind: 'stall', id: 'warkop', label: match.label });
          },
        };
      },
      getDefaultFreeCamera: () => ({
        position: new THREE.Vector3(10.5, 9.8, 15.2),
        target: new THREE.Vector3(0, 1.5, 1.2),
      }),
      isInteractionBlocked: () => {
        if (this.cinematic.isActive()) return true;
        if (document.querySelector('dialog[open]')) return true;
        const cut = document.getElementById('cutscene-overlay');
        if (cut && !cut.hidden) return true;
        const dlg = document.getElementById('dialogue-overlay');
        return Boolean(dlg && !dlg.hidden);
      },
    };
  }

  /** @deprecated Transitional compatibility wrapper for `storyUI.ts`; use `resetCamera` / `focusOnStall`. */
  public focusChapter(focus: ChapterCameraFocus) {
    this.avatar?.setCameraMode('free-orbit', false);
    this.camDir.focusChapter(focus);
  }

  public resetCamera() {
    this.avatar?.setCameraMode('free-orbit', false);
    this.camDir.resetForStage(this.store.state.propertyStage);
  }

  public setCameraPreset(preset: 'isometric' | 'front' | 'top' | 'side') {
    this.avatar?.setCameraMode('free-orbit', false);
    this.camDir.setPreset(preset);
  }

  public focusOnStall(stallId: string) {
    this.avatar?.setCameraMode('free-orbit', false);
    const pos = this.stallPositions.get(stallId) ?? new THREE.Vector3(0, 1.8, 1.2);
    this.camDir.glideTo(pos, new THREE.Vector3(pos.x + 8.5, pos.y + 8.0, pos.z + 12.5));
  }

  public focusOnPlot(plotId: string) {
    this.avatar?.setCameraMode('free-orbit', false);
    const pos = this.plotAnchors.get(plotId);
    if (!pos) return;
    this.camDir.glideTo(pos, new THREE.Vector3(pos.x + 12, pos.y + 12, pos.z + 15));
  }

  public focusOnQueue() {
    this.avatar?.setCameraMode('free-orbit', false);
    const first = this.queueAnchors[0] ?? new THREE.Vector3(0, 1.0, 2.5);
    this.camDir.glideTo(
      new THREE.Vector3(0, 1.4, first.z - 0.6),
      new THREE.Vector3(7.5, 7.2, first.z + 10.5),
    );
  }

  public spawnSaleBurst(burst: WorldSaleBurst) {
    this.characters.notifyOrderServed(burst.stallId, burst.orderId);
    const anchor =
      (burst.orderId ? this.characters.getOrderHeadPosition(burst.orderId, this.scratchHeadPos) : null) ??
      this.stallPositions.get(burst.stallId) ??
      new THREE.Vector3(0, 2.0, 1.5);
    this.characters.spawnCoinBurst(anchor, burst.isVip ? 18 : 8);
    this.spawnFloatingText(anchor, `${burst.emoji} ${burst.label}`, burst.isVip ? 'is-vip' : 'is-sale');
  }

  public spawnPlotCelebration(plotId: string, label: string) {
    const anchor = this.plotAnchors.get(plotId);
    if (!anchor) return;
    this.characters.spawnCoinBurst(anchor, 26);
    this.spawnFloatingText(anchor, label, 'is-vip');
  }

  public spawnFloatingText(worldPos: THREE.Vector3, text: string, extraClass = 'is-sale') {
    if (this.floatingFx.length > 14) {
      const oldest = this.floatingFx.shift();
      oldest?.el.remove();
    }
    const el = document.createElement('div');
    el.className = `float-tag ${extraClass}`;
    el.textContent = text;
    this.fxLayer.appendChild(el);
    this.floatingFx.push({
      el,
      worldPos: worldPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.1, 0.7, 0)),
      age: 0,
      life: 1.55,
      lastOpacity: '1',
    });
  }

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('click', this.onCanvasClick);
  }

  private handleResize = () => {
    const parent = this.canvas.parentElement;
    const w = parent?.clientWidth || window.innerWidth;
    const h = parent?.clientHeight || window.innerHeight;
    this.viewportW = w;
    this.viewportH = h;
    this.camDir.handleResize(w, h);
    this.avatar?.syncBaseFov(this.camDir.camera.fov);
    this.renderer.setSize(w, h, false);
    this.postfx.setSize(w, h, this.renderer.getPixelRatio());
  };

  private raycastAt(clientX: number, clientY: number): { pick: Interactive3DPick; point: THREE.Vector3 } | null {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camDir.camera);

    const targets = this.raycastTargetsScratch;
    targets.length = 0;
    const dramaPicks = this.dramaStaging.getPickables();
    for (let i = 0; i < dramaPicks.length; i++) targets.push(dramaPicks[i]);
    const charPicks = this.characters.getAllPickables();
    for (let i = 0; i < charPicks.length; i++) targets.push(charPicks[i]);
    for (let i = 0; i < this.worldPickables.length; i++) targets.push(this.worldPickables[i]);

    const hits = this.raycaster.intersectObjects(targets, false);
    for (const hit of hits) {
      let cur: THREE.Object3D | null = hit.object;
      while (cur) {
        if (cur.userData?.pick && cur.visible) {
          let vis = true;
          let p = cur.parent;
          while (p) {
            if (!p.visible) {
              vis = false;
              break;
            }
            p = p.parent;
          }
          if (vis) return { pick: cur.userData.pick as Interactive3DPick, point: hit.point };
        }
        cur = cur.parent;
      }
    }
    return null;
  }

  private onPointerDown = (e: PointerEvent) => {
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
    this.lastPointerDragged = false;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (e.buttons !== 0) {
      if (Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) > 7) {
        this.lastPointerDragged = true;
      }
      if (this.hoveredPick) {
        this.hoveredPick = null;
        this.cb.onHover?.(null, e.clientX, e.clientY);
      }
      return;
    }
    if (this.avatar?.shouldBlockWorldPick()) {
      if (this.hoveredPick) {
        this.hoveredPick = null;
        this.cb.onHover?.(null, e.clientX, e.clientY);
      }
      return;
    }
    if (this.cinematic.isFullCutsceneActive()) {
      if (this.hoveredPick) {
        this.hoveredPick = null;
        this.cb.onHover?.(null, e.clientX, e.clientY);
      }
      return;
    }
    const now = performance.now();
    if (now - this.lastHoverRayAt < 45) return;
    this.lastHoverRayAt = now;
    const res = this.raycastAt(e.clientX, e.clientY);
    if (res) {
      this.canvas.style.cursor = 'pointer';
      this.hoveredPick = res.pick;
      this.cb.onHover?.(res.pick, e.clientX, e.clientY);
    } else {
      this.canvas.style.cursor = 'grab';
      if (this.hoveredPick) {
        this.hoveredPick = null;
        this.cb.onHover?.(null, e.clientX, e.clientY);
      }
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) > 7) {
      this.lastPointerDragged = true;
    }
  };

  private onCanvasClick = (e: MouseEvent) => {
    if (this.avatar?.shouldBlockWorldPick()) return;
    if (this.lastPointerDragged) return;
    const res = this.raycastAt(e.clientX, e.clientY);
    if (!res) return;

    if (res.pick.kind === 'order') {
      const ord = this.store.state.activeOrders.find((o) => o.id === res.pick.id);
      if (this.store.serveOrder(res.pick.id) && ord) {
        this.notifyOrderServedFromUi(ord, ord.unitPrice * ord.qty);
        this.cb.onDialogueCue?.({
          speakerId: ord.id,
          speakerName: ord.customerName,
          persona: 'customer',
          text: `Pesanan ${ord.qty}x ${ord.productName} diproses ya!`,
          worldPos: { x: res.point.x, y: res.point.y, z: res.point.z },
        });
      }
      return;
    }

    if (res.pick.kind === 'ojol' || res.pick.kind === 'vip') {
      const kind = this.characters.claimRushOrder();
      if (kind) {
        const served = this.store.serveQuickOrder(kind);
        if (served.revenue > 0) {
          this.spawnFloatingText(
            this.characters.rushOrder.position,
            `${kind === 'vip' ? '🌟 VIP' : '🛵 KILAT'} +${formatRp(served.revenue, true)} (x${served.combo})`,
            'is-vip',
          );
        }
        this.cb.onDialogueCue?.({
          speakerId: 'rush_order',
          speakerName: kind === 'vip' ? 'Food Vlogger VIP' : 'Driver Ojol',
          persona: 'customer',
          text: kind === 'vip' ? 'Mantap banget pelayanannya, siap saya ulas!' : 'Order kilat meluncur!',
          worldPos: {
            x: this.characters.rushOrder.position.x,
            y: this.characters.rushOrder.position.y,
            z: this.characters.rushOrder.position.z,
          },
        });
      }
      return;
    }

    if (res.pick.kind === 'pengamen') {
      this.cb.onDialogueCue?.({
        speakerId: res.pick.id,
        speakerName: res.pick.label,
        persona: 'pengamen',
        text: res.pick.sublabel ?? 'Permisi Juragan, numpang ngamen sebentar!',
        worldPos: { x: res.point.x, y: res.point.y, z: res.point.z },
      });
    }

    e.stopPropagation();
    const picked = res.pick;
    requestAnimationFrame(() => {
      this.cb.onPick?.(picked);
    });
  };

  private updateAtmosphere(hour: number) {
    const effHour = this.qaHourOverride ?? hour;
    const weather = this.qaWeatherOverride ?? this.store.state.weather;
    const hasGenset = this.store.state.ownedFacilities.includes('genset_auto');
    const isOutage = this.dramaStaging.isPowerOutageActive();

    const atmo = this.hdri.update(
      this.scene,
      this.sunLight,
      this.hemiLight,
      effHour,
      weather,
      isOutage && !hasGenset,
    );

    // Dynamic Wet PBR Asphalt (rain puddles, sunset specular & night neon reflections!)
    this.mats.setWetness(atmo.wetness);

    // Shop interior lights stay bright if player owns Genset during PLN outage!
    const shopEmissive = isOutage && !hasGenset ? Math.min(0.28, atmo.emissiveBoost) : atmo.emissiveBoost;
    for (const m of this.mats.nightEmissiveMaterials) {
      m.emissiveIntensity = shopEmissive;
    }

    // Surrounding neighborhood windows & streetlights physically go dark during `pln_padam` Drama!
    const neighborhoodEmissive = isOutage ? 0.04 : atmo.emissiveBoost;
    for (const m of this.mats.neighborhoodLampMaterials) {
      m.emissiveIntensity = neighborhoodEmissive;
    }

    const cloudCover = weather === 'rain' ? 0.78 : weather === 'cloudy' ? 0.62 : 0.42;
    this.skyDome.update(
      this.elapsed,
      atmo.sunDir,
      atmo.zenithColor,
      atmo.horizonColor,
      atmo.sunColor,
      atmo.nightFactor * 0.95,
      cloudCover,
    );
    this.env.riverWater.update(this.elapsed, atmo.sunDir, atmo.horizonColor, atmo.sunColor, atmo.nightFactor);
    this.glowHalos.setLighting(atmo.nightFactor, this.renderer.getPixelRatio(), isOutage && !hasGenset);
    this.postfx.setBloomAtmosphere(atmo.nightFactor, atmo.sunsetFactor);
  }

  private updateProjectedOverlays(dt: number) {
    const w = this.viewportW;
    const h = this.viewportH;
    const cam = this.camDir.camera;

    // Hide floating world bubbles during Full Cutscenes or rear-view behind Ruko!
    const hideBubbles =
      this.cinematic.isFullCutsceneActive() ||
      (Math.max(this.store.state.propertyStage, this.prevPropertyStage) >= 2 && cam.position.z < -2.2);

    // 1. Ojol / VIP Rush Beacon Pill
    const ro = this.characters.rushOrder;
    if (ro.active && !hideBubbles) {
      this.scratchVec.copy(ro.position);
      this.scratchVec.y += 3.35;
      this.scratchVec.project(cam);
      if (this.scratchVec.z < 1) {
        const sx = (this.scratchVec.x * 0.5 + 0.5) * w;
        const sy = (-this.scratchVec.y * 0.5 + 0.5) * h;
        const rushBot = Math.abs(sx - w * 0.5) < 195 ? (h < 520 ? 184 : 168) : (h < 520 ? 120 : 98);
        const inBounds = sx >= 74 && sx <= w - 74 && sy >= 110 && sy <= h - rushBot;
        if (!inBounds) {
          if (this.lastRushVisible) {
            this.rushLabelEl.style.display = 'none';
            this.lastRushVisible = false;
          }
        } else {
          if (!this.lastRushVisible) {
            this.rushLabelEl.style.display = 'flex';
            this.lastRushVisible = true;
          }
          if (this.lastRushKind !== ro.kind) {
            this.rushLabelEl.className = ro.kind === 'vip' ? 'world-rush-tag is-vip' : 'world-rush-tag';
            this.rushLabelEl.textContent = ro.kind === 'vip' ? '🌟 VIP VLOGGER! KLIK' : '🛵 ORDER KILAT! KLIK';
            this.lastRushKind = ro.kind;
          }
          this.rushLabelEl.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -100%)`;
        }
      } else if (this.lastRushVisible) {
        this.rushLabelEl.style.display = 'none';
        this.lastRushVisible = false;
      }
    } else if (this.lastRushVisible) {
      this.rushLabelEl.style.display = 'none';
      this.lastRushVisible = false;
    }

    // 2. Zero-Thrash Clickable Customer Order Speech Bubbles (No per-frame innerHTML or heap alloc!)
    const orders = this.store.state.activeOrders;
    const activeIds = this.activeOrderIdsScratch;
    activeIds.clear();
    for (let i = 0; i < orders.length; i++) activeIds.add(orders[i].id);

    for (const [id, node] of this.orderBubbleEls.entries()) {
      if (!activeIds.has(id)) {
        node.btn.remove();
        this.orderBubbleEls.delete(id);
      }
    }

    const placedBubbles = this.placedBubblesScratch;
    placedBubbles.length = 0;
    const padX = w < 520 ? 58 : 78;
    const padTop = w < 520 ? 124 : 114;
    const padBot = w < 520 ? 96 : h < 520 ? 120 : 108;
    const avatarSafeBot = h < 520 ? 184 : 168;
    const minDx = w < 520 ? 116 : 122;
    const minDy = 48;

    for (const ord of orders) {
      let node = this.orderBubbleEls.get(ord.id);
      if (!node) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'world-order-bubble';
        btn.dataset.orderId = ord.id;
        btn.style.display = 'none';
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.store.serveOrder(ord.id);
        });

        const topSpan = document.createElement('span');
        topSpan.className = 'bubble-top';
        const emojiText = document.createTextNode('');
        const priceEl = document.createElement('span');
        priceEl.className = 'bubble-price';
        topSpan.append(emojiText, priceEl);

        const barSpan = document.createElement('span');
        barSpan.className = 'bubble-bar';
        const fillEl = document.createElement('span');
        fillEl.className = 'bubble-bar-fill';
        barSpan.appendChild(fillEl);

        btn.append(topSpan, barSpan);
        this.labelsLayer.appendChild(btn);

        const estKey = `${ord.qty}_${ord.unitPrice}`;
        node = {
          btn,
          emojiText,
          priceEl,
          fillEl,
          estKey,
          estTotalStr: formatRp(ord.qty * ord.unitPrice, true),
          lastX: -9999,
          lastY: -9999,
          lastVisible: false,
          lastClass: 'world-order-bubble',
          lastTopPrefix: '',
          lastPriceText: '',
          lastFillPct: -1,
        };
        this.orderBubbleEls.set(ord.id, node);
      }

      if (hideBubbles) {
        if (node.lastVisible) {
          node.btn.style.display = 'none';
          node.lastVisible = false;
        }
        continue;
      }

      const headPos =
        this.characters.getOrderHeadPosition(ord.id, this.scratchHeadPos) ??
        (() => {
          const rp = this.characters.getResidentPositionByOrderId(ord.id, this.npcHomeLife.getAgents(), this.scratchHeadPos);
          if (rp) {
            rp.y += 1.98;
            return rp;
          }
          return null;
        })();
      if (!headPos) {
        if (node.lastVisible) {
          node.btn.style.display = 'none';
          node.lastVisible = false;
        }
        continue;
      }
      this.scratchVec.copy(headPos).project(cam);
      if (this.scratchVec.z >= 1) {
        if (node.lastVisible) {
          node.btn.style.display = 'none';
          node.lastVisible = false;
        }
        continue;
      }
      const sx = (this.scratchVec.x * 0.5 + 0.5) * w;
      let sy = (-this.scratchVec.y * 0.5 + 0.5) * h;
      const effPadBot = Math.abs(sx - w * 0.5) < 195 ? avatarSafeBot : padBot;
      if (sx < padX || sx > w - padX || sy < padTop || sy > h - effPadBot) {
        if (node.lastVisible) {
          node.btn.style.display = 'none';
          node.lastVisible = false;
        }
        continue;
      }

      for (let pass = 0; pass < 3; pass++) {
        let moved = false;
        for (let bi = 0; bi < placedBubbles.length; bi++) {
          const prev = placedBubbles[bi];
          if (Math.abs(sx - prev.sx) < minDx && Math.abs(sy - prev.sy) < minDy) {
            sy = prev.sy - minDy;
            moved = true;
          }
        }
        if (!moved) break;
      }
      if (sy < padTop) {
        if (node.lastVisible) {
          node.btn.style.display = 'none';
          node.lastVisible = false;
        }
        continue;
      }
      if (placedBubbles.length < this.placedBubblesPool.length) {
        const slot = this.placedBubblesPool[placedBubbles.length];
        slot.sx = sx;
        slot.sy = sy;
        placedBubbles.push(slot);
      }

      const isServing = ord.status === 'serving';
      const patPct = Math.max(0, Math.min(100, Math.round((ord.patienceLeft / Math.max(1, ord.maxPatience)) * 100)));
      const fillPct = isServing ? Math.round(ord.serveProgress * 100) : patPct;
      const isUrgent = !isServing && patPct < 30;
      const cls = isServing
        ? 'world-order-bubble is-serving'
        : isUrgent
          ? 'world-order-bubble is-urgent'
          : 'world-order-bubble';

      if (!node.lastVisible) {
        node.btn.style.display = 'flex';
        node.lastVisible = true;
      }
      if (node.lastClass !== cls) {
        node.btn.className = cls;
        node.lastClass = cls;
      }
      if (Math.abs(sx - node.lastX) >= 0.5 || Math.abs(sy - node.lastY) >= 0.5) {
        node.lastX = sx;
        node.lastY = sy;
        node.btn.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }

      const curEstKey = `${ord.qty}_${ord.unitPrice}`;
      if (curEstKey !== node.estKey) {
        node.estKey = curEstKey;
        node.estTotalStr = formatRp(ord.qty * ord.unitPrice, true);
      }

      const topPrefix = `${ord.emoji} x${ord.qty} `;
      if (node.lastTopPrefix !== topPrefix) {
        node.lastTopPrefix = topPrefix;
        node.emojiText.nodeValue = topPrefix;
      }

      const priceText = isServing ? 'Racik...' : node.estTotalStr;
      if (node.lastPriceText !== priceText) {
        node.lastPriceText = priceText;
        node.priceEl.textContent = priceText;
      }

      if (node.lastFillPct !== fillPct) {
        node.lastFillPct = fillPct;
        node.fillEl.style.width = `${fillPct}%`;
      }
    }

    // 3b. Projected Bedroom Sleep Zzz Badge (when player is physically lying asleep on bed)
    if (this.isIndoorMode && this.avatar?.isLyingInBed() && !this.cinematic.isActive()) {
      this.scratchVec.set(-3.76, 1.32 + Math.sin(this.elapsed * 2.1) * 0.06, -1.72).project(cam);
      if (this.scratchVec.z < 1) {
        const sx = (this.scratchVec.x * 0.5 + 0.5) * w;
        const sy = (-this.scratchVec.y * 0.5 + 0.5) * h;
        this.sleepZzzEl.style.display = 'block';
        this.sleepZzzEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      } else {
        this.sleepZzzEl.style.display = 'none';
      }
    } else if (this.sleepZzzEl.style.display !== 'none') {
      this.sleepZzzEl.style.display = 'none';
    }

    // 3c. Projected Living Neighborhood Resident Status Bubbles (💤 Zzz, 📺 Nonton TV, 👋 Bang!)
    const resBubbles = this.characters.getResidentBubbles();
    this.activeResidentBubblesScratch.clear();
    if (!this.isIndoorMode && !hideBubbles) {
      for (let i = 0; i < resBubbles.length; i++) {
        const rb = resBubbles[i];
        this.scratchVec.copy(rb.worldPos).project(cam);
        if (this.scratchVec.z >= 1) continue;
        const sx = (this.scratchVec.x * 0.5 + 0.5) * w;
        const sy = (-this.scratchVec.y * 0.5 + 0.5) * h;
        if (sx < 48 || sx > w - 48 || sy < 90 || sy > h - 108) continue;

        this.activeResidentBubblesScratch.add(rb.agentId);
        let el = this.residentBubbleEls.get(rb.agentId);
        if (!el) {
          el = document.createElement('div');
          el.className =
            'pointer-events-none absolute top-0 left-0 rounded-full border border-[var(--border-strong)] bg-[var(--paper-solid)]/92 px-2 py-0.5 font-sans text-[0.7rem] font-extrabold whitespace-nowrap text-[var(--ink)] shadow-[var(--shadow-card)] will-change-transform';
          this.labelsLayer.appendChild(el);
          this.residentBubbleEls.set(rb.agentId, el);
        }
        if (el.textContent !== rb.text) el.textContent = rb.text;
        el.style.display = 'block';
        el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
    }
    for (const [aid, el] of this.residentBubbleEls.entries()) {
      if (!this.activeResidentBubblesScratch.has(aid)) {
        el.style.display = 'none';
      }
    }

    // 3. Floating Sale Popups
    for (let i = this.floatingFx.length - 1; i >= 0; i--) {
      const fx = this.floatingFx[i];
      fx.age += dt;
      if (fx.age >= fx.life) {
        fx.el.remove();
        this.floatingFx.splice(i, 1);
        continue;
      }
      const p = fx.age / fx.life;
      this.scratchVec.copy(fx.worldPos);
      this.scratchVec.y += p * 2.5;
      this.scratchVec.project(cam);
      const sx = (this.scratchVec.x * 0.5 + 0.5) * w;
      const sy = (-this.scratchVec.y * 0.5 + 0.5) * h;
      fx.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%) scale(${(0.92 + (1 - p) * 0.16).toFixed(3)})`;
      const op = (p > 0.72 ? Math.max(0, 1 - (p - 0.72) / 0.28) : 1).toFixed(2);
      if (fx.lastOpacity !== op) {
        fx.lastOpacity = op;
        fx.el.style.opacity = op;
      }
    }
  }

  private loop = (now: number) => {
    this.rafId = requestAnimationFrame(this.loop);
    if (this.renderPaused) return;

    const dt = Math.min((now - this.lastTime) / 1000, 0.1);
    this.lastTime = now;
    this.elapsed += dt;

    // 1. Advance Fair 1x Game Simulation (automatically frozen in Rust when sessionPaused === true!)
    this.store.update(dt);

    // 1b. Update Blueprint Map 1 v1.1 Living Neighborhood, Mobile Cart & House_Interior
    const sNow = this.store.state;
    const totalSellableStock = this.store.getTotalSellableStock();
    if (this.isIndoorMode) {
      const avPos = this.avatar.getPosition();
      if (this.workFsm.getState() === 'HOUSE_ROAM' && !this.houseInterior.isInBedroomZone(avPos.x, avPos.z)) {
        this.workFsm.markExitedBedroom();
        this.storyDirector.notifyExitedBedroom();
      }
      this.houseInterior.update(this.elapsed, sNow.hour, {
        morningPrepDone: this.workFsm.getSnapshot().morningPrepDone,
        canSleep: this.workFsm.canSleep(sNow.hour, totalSellableStock).allowed,
        isWakeup: this.workFsm.getState() === 'BEDROOM_WAKEUP',
        isSleepingOnBed:
          this.avatar.isLyingInBed() || (this.avatar.isInBed() && this.avatar.getBedGetUpProgress() < 0.35),
      });
    }

    if (!sNow.sessionPaused) {
      const avPos = this.avatar.getPosition();
      const cartStep = this.cartCtrl.update({
        dt,
        avatarPos: avPos,
        avatarYaw: this.avatar.getYaw(),
        avatarSpeed: this.avatar.getCurrentSpeed(),
        groundYAtCart: (cx, cz) =>
          getKalibaruGroundHeight(cx, cz, sNow.propertyStage, sNow.unlockedPlots.includes('plot_jembatan')),
      });
      if (cartStep.zoneChanged && this.isMobileCartActive()) {
        this.storyDirector.notifyZoneEntered(cartStep.zoneChanged.id);
      }

      const stVal = Math.round(this.cartCtrl.getStamina());
      if (Math.abs(stVal - this.lastSyncedStamina) >= 2) {
        this.lastSyncedStamina = stVal;
        this.store.setStamina(stVal);
      }

      if (this.isMobileCartActive()) {
        const cPos = this.cartCtrl.getPosition();
        this.cartPosVec3.set(cPos.x, cPos.y, cPos.z);
        const tel = this.cartCtrl.getTelemetry();
        this.mobileCart3D.syncTransform(
          cPos,
          tel.yaw,
          tel.wheelRotationRad,
          !this.isIndoorMode && !tel.isGrabbed && this.workFsm.getSnapshot().morningPrepDone,
          this.elapsed,
        );
        this.mobileCart3D.syncStockVisual(totalSellableStock);
        this.mobileCart3D.updateEffects(dt);
        this.storyDirector.checkClosingCondition(sNow.hour, totalSellableStock);
      }

      // Tick Living Neighborhood resident schedules & distance-based culling (always runs even indoors!)
      const cullFocus = this.isIndoorMode ? this.cartPosVec3 : avPos;
      this.npcHomeLife.updateCullingDistances(cullFocus);
      this.npcHomeLife.tick(dt, sNow.hour);

      const agents = this.npcHomeLife.getAgents();
      this.residentOrderIdsScratch.clear();
      for (let i = 0; i < agents.length; i++) {
        const oid = agents[i].activeOrderId;
        if (oid) {
          this.residentOrderIdsScratch.add(oid);
          this.cartCtrl.updateCallerPosition(agents[i].id, agents[i].position);
        }
      }

      if (!this.isIndoorMode) {
        const homeRes = this.neighborhoodHomes.update(dt, this.elapsed, sNow.hour, cullFocus, agents);
        if (homeRes.activeTvProximity01 > 0.1 && sNow.soundEnabled) {
          this.ambientTvTimer -= dt;
          if (this.ambientTvTimer <= 0) {
            this.ambientTvTimer = 1.65;
            sfx.playAmbientTvHum(homeRes.activeTvProximity01);
          }
        }

        const maxQ = this.trafficCtrl.getRuleForDay(sNow.day).max_concurrent_queue;
        this.characters.syncNeighborhoodResidents(agents, this.neighborhoodHomes, this.cartPosVec3, dt, this.elapsed, {
          onResidentExitedDoor: (agent: ResidentNpcAgent) => {
            const ord = this.store.spawnCartCustomer(agent.name, 'warga', maxQ, agent.isRegular);
            if (ord) {
              this.npcHomeLife.markExitedDoorToCart(agent.id, ord.id);
              this.cartCtrl.registerCaller(
                {
                  id: agent.id,
                  name: agent.name,
                  source: 'house',
                  homeId: agent.homeId,
                  orderId: ord.id,
                  isRegular: agent.isRegular,
                },
                agent.position,
              );
              this.spawnFloatingText(this.cartPosVec3, `🚪 ${agent.name} keluar rumah!`, 'is-sale');
            } else {
              this.npcHomeLife.handleLostCustomer(agent.id);
            }
          },
          onResidentArrivedAtCart: (agent: ResidentNpcAgent) => {
            this.npcHomeLife.markArrivedAtCart(agent.id);
          },
          onResidentReachedDoor: (agent: ResidentNpcAgent, boughtFood: boolean) => {
            this.neighborhoodHomes.triggerDoorOpen(agent.homeId, 1.5);
            this.npcHomeLife.handleReachedHomeDoor(agent.id, boughtFood);
          },
        });
      }
    }

    // 2. Sync Live Customer Queue, Pengamen & Drama Warga Staging
    this.characters.syncActiveOrders(this.store.state.activeOrders, this.queueAnchors, {
      mobileCartPos: this.isMobileCartActive() ? this.cartPosVec3 : null,
      residentOrderIds: this.residentOrderIdsScratch,
    });
    const pengamenEvent = this.characters.syncPengamen(
      this.store.state.activePengamen,
      this.store.state.propertyStage,
    );
    if (pengamenEvent === 'arrived' && this.store.state.activePengamen) {
      const pg = this.store.state.activePengamen;
      this.cb.onDialogueCue?.({
        speakerId: pg.id,
        speakerName: pg.name,
        persona: 'pengamen',
        text: `Permisi Juragan, numpang nyanyi "${pg.songTitle}"...`,
        worldPos: { x: pg.x, y: 0.2, z: pg.z },
      });
    }
    this.dramaStaging.sync(this.store.state.events, dt, this.elapsed, this.store.state.propertyStage);

    const activeDramaIds = this.dramaStaging.getActiveDramaDefIds();
    const dramaKey = activeDramaIds.join(',');
    if (dramaKey !== this.prevActiveDramaKey) {
      this.prevActiveDramaKey = dramaKey;
      this.characters.syncCrewAndNpcs(
        this.store.state,
        this.crewSlots,
        this.juraganSlot,
        this.dinerSeats,
        activeDramaIds,
      );
    }

    // 3. Atmosphere, Characters, Dynamic Vehicle/NPC Obstacles & Universal Chibi Avatar
    if (!this.isIndoorMode) {
      this.updateAtmosphere(this.store.state.hour);
    }
    let hasStock = false;
    const products = this.store.state.products;
    for (const k in products) {
      const p = products[k];
      if (p && p.stock + p.consignedStock > 0) {
        hasStock = true;
        break;
      }
    }
    if (!this.store.state.sessionPaused) {
      this.characters.update(
        dt,
        this.elapsed,
        this.store.getTrafficMultiplier(),
        this.store.state.lifeTier,
        hasStock,
        this.env.trafficLight,
        this.mascotCat,
        this.dramaStaging.isGrosirTruckParked(),
      );
      this.ambientChatterCooldown -= dt;
      if (this.ambientChatterCooldown <= 0) {
        this.ambientChatterCooldown = 14.0;
        const idx = this.ambientChatterIdx++ % 3;
        if (idx === 0) {
          this.cb.onDialogueCue?.({
            speakerId: 'warga_kampus_1',
            speakerName: 'Mahasiswa Kalibaru',
            persona: 'npc',
            text: 'Kopi sama gorengan warung sini paling cocok buat nugas!',
            worldPos: { x: -32.0, y: 0.16, z: -2.0 },
          });
        } else if (idx === 1) {
          this.cb.onDialogueCue?.({
            speakerId: 'warga_taman_1',
            speakerName: 'Warga Taman',
            persona: 'npc',
            text: 'Suasana Kalibaru makin ramai ya sejak banyak usaha baru.',
            worldPos: { x: 34.5, y: 0.2, z: -6.2 },
          });
        } else if (this.store.state.activePengamen?.active) {
          const pg = this.store.state.activePengamen;
          this.cb.onDialogueCue?.({
            speakerId: pg.id,
            speakerName: pg.name,
            persona: 'pengamen',
            text: `🎶 ${pg.songTitle}...`,
            worldPos: { x: pg.x, y: 0.2, z: pg.z },
          });
        }
      }
    }
    this.syncDynamicObstacles();

    // 4. Cinematic Director, Camera Director & Universal Chibi Avatar
    this.cinematic.setPaused(this.store.state.sessionPaused);
    this.cinematic.update(dt);
    const cinActive = this.cinematic.isActive();
    if (!cinActive) {
      if (!this.avatar.isTppActive()) {
        this.camDir.update(dt, this.elapsed);
      }
    } else if (this.camDir.waypointGroup.visible) {
      this.camDir.waypointGroup.visible = false;
    }
    this.avatar.update(dt, this.elapsed, this.viewportW, this.viewportH, cinActive);

    // 5. Animate Fountain Jet, Barber Pole, Steam, Rain & Build Pop-Ins
    this.env.fountainJet.scale.y = 0.85 + Math.sin(this.elapsed * 7.5) * 0.18;
    if (this.barberPole) this.barberPole.rotation.y += dt * 3.2;

    this.steam.update(this.elapsed);
    this.rain.update(dt, (this.qaWeatherOverride ?? this.store.state.weather) === 'rain');

    for (let i = this.popAnimations.length - 1; i >= 0; i--) {
      const anim = this.popAnimations[i];
      anim.progress = Math.min(1, anim.progress + dt * 2.2);
      const t = anim.progress;
      const bounce = t >= 1 ? 1 : 1 - Math.pow(2, -8 * t) * Math.cos(t * Math.PI * 2.5);
      const s = Math.max(0.05, bounce);
      anim.obj.scale.set(s, s, s);
      if (anim.progress >= 1) {
        anim.obj.scale.set(1, 1, 1);
        this.popAnimations.splice(i, 1);
        if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
      }
    }

    // 6. Throttled Shadow Update & Adaptive Post-Processing Render
    if (this.renderer.shadowMap.enabled) {
      this.shadowTimer += dt;
      if (this.shadowTimer >= this.shadowUpdateInterval) {
        this.shadowTimer = 0;
        if (this.store.state.graphicsQuality === 'ultra') {
          this.renderer.shadowMap.needsUpdate = true;
        } else if (this.lastSunPos.distanceToSquared(this.sunLight.position) > 0.65) {
          this.lastSunPos.copy(this.sunLight.position);
          this.renderer.shadowMap.needsUpdate = true;
        }
      }
    }
    this.activeRigsScratch.length = 0;
    this.characters.collectActiveRigs(this.activeRigsScratch);
    this.dramaStaging.collectActiveRigs(this.activeRigsScratch);
    this.humanPool.syncCombined(this.characters.getPedestrianBuffers(), this.activeRigsScratch);

    this.postfx.render();
    this.updateProjectedOverlays(dt);

    // 7. FPS Counter & Adaptive DPR Governor
    this.fpsFrames++;
    this.fpsTimer += dt;
    if (this.fpsTimer >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsTimer);
      this.cb.onFps?.(this.currentFps);
      this.fpsFrames = 0;
      this.fpsTimer = 0;

      if (this.store.state.graphicsQuality === 'balanced' && this.elapsed > 3.0) {
        if (this.currentFps < 46) {
          this.lowFpsStreak++;
          this.highFpsStreak = 0;
          if (this.lowFpsStreak >= 3 && this.adaptiveDpr > 0.78) {
            this.adaptiveDpr = Math.max(0.75, Number((this.adaptiveDpr - 0.15).toFixed(2)));
            this.renderer.setPixelRatio(this.adaptiveDpr);
            this.handleResize();
            this.lowFpsStreak = 0;
          }
        } else if (this.currentFps >= 57) {
          this.highFpsStreak++;
          this.lowFpsStreak = 0;
          if (this.highFpsStreak >= 6 && this.adaptiveDpr < this.targetDpr) {
            this.adaptiveDpr = Math.min(this.targetDpr, Number((this.adaptiveDpr + 0.1).toFixed(2)));
            this.renderer.setPixelRatio(this.adaptiveDpr);
            this.handleResize();
            this.highFpsStreak = 0;
          }
        } else {
          this.lowFpsStreak = 0;
        }
      }
    }
  };

  private exposeDiagnostics() {
    const win = window as unknown as Record<string, unknown>;
    win.__SCENE_READY__ = true;
    win.__THREE_INSPECTOR__ = {
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camDir.camera,
      controls: this.camDir.controls,
    };
    win.__THREE_RENDERER__ = this.renderer;
    win.__APP_STATE__ = this.store.state;
    win.__SCENE_DIAGNOSTICS__ = () => {
      const info = this.renderer.info;
      const byRoot: Record<string, number> = {};
      for (const child of this.scene.children) {
        let count = 0;
        child.traverse((o) => {
          if (!o.visible) return;
          if (o instanceof THREE.InstancedMesh && o.count > 0) count++;
          else if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh)) count++;
        });
        if (count > 0) byRoot[child.name || child.type] = count;
      }
      return {
        ready: true,
        fps: this.currentFps,
        drawCalls: info.render.calls,
        meshesByRoot: byRoot,
        triangles: info.render.triangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        hasEnvironmentHDRI: Boolean(this.scene.environment),
        activeDramas3D: this.dramaStaging.getActiveDramaDefIds(),
        lifeTier: this.store.state.lifeTier,
        lifeStage: this.store.state.lifeStage,
        propertyStage: this.store.state.propertyStage,
        activeOrdersCount: this.store.state.activeOrders.length,
        sessionPaused: this.store.state.sessionPaused,
        cash: this.store.state.cash,
        trafficPhase: this.env.trafficLight.phase,
        roadMetrics: this.characters.getRoadMetrics(),
      };
    };
    win.__SET_CAMERA_PRESET__ = (preset: 'isometric' | 'front' | 'top' | 'side') => {
      this.setCameraPreset(preset);
    };
    win.__SPAWN_OJOL_PREVIEW__ = (kind: 'ojol' | 'vip' = 'ojol', x = SPATIAL.ojolBayX) => {
      this.characters.previewRushOrder(kind, x);
      if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
    };
    win.__PREVIEW_DRAMA__ = (defId: string | null) => {
      this.dramaStaging.previewDrama(defId, this.store.state.propertyStage);
      if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
    };
    win.__PLAY_INTRO__ = () => {
      this.playIntroTrailer();
    };
    win.__KALIBARU_STORY_QA__ = {
      snapshot: () => ({
        mobileCartActive: this.isMobileCartActive(),
        isIndoor: this.isIndoorMode,
        workState: this.workFsm.getState(),
        workSnapshot: this.workFsm.getSnapshot(),
        avatarAnimState: this.avatar.getSnapshot().animState,
        isInBed: this.avatar.isInBed(),
        isLyingInBed: this.avatar.isLyingInBed(),
        bedGetUpProgress: Number(this.avatar.getBedGetUpProgress().toFixed(2)),
        day: this.store.state.day,
        hour: Number(this.store.state.hour.toFixed(2)),
        trafficState: this.store.state.dailyTrafficState,
        stamina: Math.round(this.cartCtrl.getStamina()),
        totalStock: this.store.getTotalSellableStock(),
        cash: Math.round(this.store.state.cash),
        todayServed: this.store.state.todayCustomersServed,
        cart: this.cartCtrl.getTelemetry(),
        objective: this.storyDirector.getCurrentObjective(),
        homes: this.neighborhoodHomes.getQaSummary(),
        residents: this.npcHomeLife.getAgents().map((a) => ({
          id: a.id,
          name: a.name,
          homeId: a.homeId,
          state: a.state,
          isInsideHouse: a.isInsideHouse,
          isRendered: a.isRendered,
          activeOrderId: a.activeOrderId,
        })),
      }),
      wakeUp: () => {
        this.handleWakeUpFromBed();
        return this.workFsm.getState();
      },
      completePrep: () => {
        this.handleMorningPrepInteract();
        return this.workFsm.getSnapshot();
      },
      exitHouse: () => {
        this.workFsm.exitHouseToYard();
        this.setIndoorMode(false, 'exterior_door', true);
        this.storyDirector.notifyExitedFrontDoor();
        return this.workFsm.getState();
      },
      grabCart: () => {
        const cPos = this.cartCtrl.getPosition();
        this.avatar.teleport(cPos.x, cPos.z + 1.2, Math.PI, true);
        this.toggleCartGrab();
        return this.workFsm.getState();
      },
      moveToKompleksA: () => {
        this.avatar.teleport(-17.0, -24.8, Math.PI, true);
        return this.cartCtrl.getTelemetry();
      },
      ringBell: () => this.ringVendorBell(),
      forceClosingAndSleep: () => {
        this.store.state.hour = 17.2;
        if (this.workFsm.isPushingCart() || this.workFsm.isServingCustomer()) {
          this.cartCtrl.resetToHomeParking();
          this.workFsm.releaseCart(this.cartCtrl.getPosition(), true);
        }
        if (!this.isIndoorMode) {
          this.workFsm.enterHouseFromYard();
          this.setIndoorMode(true, 'bed', true);
        }
        this.handleSleepInBed();
        return this.workFsm.getState();
      },
      nextDay: () => {
        this.advanceToNextDay();
        return { day: this.store.state.day, workState: this.workFsm.getState() };
      },
    };
    win.__SKIP_CINEMATIC__ = () => {
      this.skipCinematic();
    };
    win.__PREVIEW_CINEMATIC__ = (kind: WorldMutationInfo['kind'], targetId?: string) => {
      this.playMutationCinematic({ kind, targetId });
    };
    win.__PREVIEW_STAGE__ = (
      stage: number,
      opts?: {
        lifeTier?: number;
        unlockAllStalls?: boolean;
        unlockAllPlots?: boolean;
        hireCrew?: boolean;
        spawnOjol?: 'ojol' | 'vip';
        drama?: string;
        hour?: number;
        weather?: WeatherType;
        quality?: GraphicsQuality;
        cameraPos?: [number, number, number];
        cameraTarget?: [number, number, number];
      },
    ) => {
      const s = this.store.state;
      s.propertyStage = Math.max(0, Math.min(4, stage)) as PropertyStage;
      const tier = Math.max(0, Math.min(3, opts?.lifeTier ?? stage)) as LifeTier;
      const lifeStages: LifeStage[] = [
        'rumah_warung_awal',
        'warung_berkembang',
        'usaha_kawasan',
        'juragan_kalibaru',
      ];
      s.lifeTier = tier;
      s.lifeStage = lifeStages[tier];
      if (opts?.unlockAllStalls) {
        const partnerIds = PARTNERS.map((p) => p.id);
        let pi = 0;
        for (const st of Object.values(s.stalls)) {
          st.unlocked = true;
          st.level = Math.max(st.level, stage >= 4 ? 3 : 2);
          if (opts.hireCrew) {
            st.partnerId = partnerIds[pi % partnerIds.length];
            pi++;
          }
        }
        for (const p of Object.values(s.products)) {
          p.stock = Math.max(p.stock, 20);
        }
      }
      if (stage >= 4) {
        s.hasRoofNeon = true;
        s.hasFairyLights = true;
        s.hasMascotCat = true;
        for (const f of ['genset_auto', 'wifi_fiber', 'ac_central', 'cctv_guard', 'pos_qris', 'cold_storage', 'ojol_partner']) {
          if (!s.ownedFacilities.includes(f)) s.ownedFacilities.push(f);
        }
      }
      if (opts?.unlockAllPlots) {
        s.unlockedPlots = LAND_PLOTS.map((lp) => lp.id);
      }
      if (typeof opts?.hour === 'number') {
        s.hour = opts.hour;
        this.qaHourOverride = opts.hour;
      }
      if (opts?.weather) {
        s.weather = opts.weather;
        this.qaWeatherOverride = opts.weather;
      }
      if (opts?.quality) {
        s.graphicsQuality = opts.quality;
        this.applyGraphicsQuality(opts.quality);
      }
      if (opts?.drama) {
        this.dramaStaging.previewDrama(opts.drama, s.propertyStage);
      }
      this.syncWorld(false);
      this.updateAtmosphere(s.hour);
      this.camDir.resetForStage(s.propertyStage);
      if (opts?.spawnOjol) {
        this.characters.previewRushOrder(opts.spawnOjol, SPATIAL.ojolBayX);
      }
      if (opts?.cameraPos && opts?.cameraTarget) {
        this.camDir.snapTo(
          new THREE.Vector3(opts.cameraTarget[0], opts.cameraTarget[1], opts.cameraTarget[2]),
          new THREE.Vector3(opts.cameraPos[0], opts.cameraPos[1], opts.cameraPos[2]),
        );
      }
      if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
    };

    // Dev-only URL QA stage preview hook (stripped completely from production builds)
    const isDev = Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV);
    if (isDev) {
      const params = new URLSearchParams(window.location.search);
      const qaStory = params.get('qaStory');
      if (qaStory) {
        window.setTimeout(() => {
          const skipBtn = document.getElementById('btn-cutscene-skip');
          if (skipBtn) skipBtn.click();
          const cut = document.getElementById('cutscene-overlay');
          if (cut) cut.hidden = true;
          if (this.fadeCurtainEl) this.fadeCurtainEl.style.opacity = '0';

          if (qaStory === 'bed_sleeping') {
            this.setIndoorMode(true, 'bed_sleep', true);
          } else if (qaStory === 'bedroom_awake') {
            this.handleWakeUpFromBed();
          } else if (qaStory === 'yard') {
            this.handleWakeUpFromBed();
            this.handleMorningPrepInteract();
            this.workFsm.exitHouseToYard();
            this.setIndoorMode(false, 'exterior_door', true);
            this.avatar.teleport(-1.2, 4.4, Math.PI * 0.85, true);
          } else if (qaStory === 'kompleks_bell') {
            this.handleWakeUpFromBed();
            this.handleMorningPrepInteract();
            this.workFsm.exitHouseToYard();
            this.setIndoorMode(false, 'exterior_door', true);
            const cPos = this.cartCtrl.getPosition();
            this.avatar.teleport(cPos.x, cPos.z + 1.2, Math.PI, true);
            this.toggleCartGrab();
            this.store.state.hour = 10.2;
            const agents = this.npcHomeLife.getAgents();
            if (agents[1]) this.npcHomeLife.setAgentState(agents[1], 'WATCHING_TV', '📺 Nonton TV');
            if (agents[2]) this.npcHomeLife.setAgentState(agents[2], 'LOUNGING_PORCH', '👋 Bang! Sini!');
            this.avatar.teleport(-16.5, -24.2, Math.PI, true);
            this.cartCtrl.update({
              dt: 0.05,
              avatarPos: this.avatar.getPosition(),
              avatarYaw: this.avatar.getYaw(),
              avatarSpeed: 2.0,
              groundYAtCart: () => 0.14,
            });
            this.ringVendorBell();
            this.avatar.setCameraMode('free-orbit', true);
            this.camDir.snapTo(new THREE.Vector3(-16.5, 1.4, -30.5), new THREE.Vector3(-8.0, 12.0, -17.0));
            this.cb.onKalibaruObjective?.(this.storyDirector.getCurrentObjective());
          } else if (qaStory === 'daily_summary') {
            this.handleWakeUpFromBed();
            this.handleMorningPrepInteract();
            this.store.state.hour = 17.5;
            this.handleSleepInBed();
          }
        }, 450);
      }
      const qaStageRaw = params.get('qaStage');
      if (qaStageRaw !== null) {
        const stNum = Number(qaStageRaw);
        const qaOjol = params.get('qaOjol') as 'ojol' | 'vip' | null;
        const qaPlots = params.get('qaPlots') === '1';
        const qaTraffic = params.get('qaTraffic') as 'red' | 'green' | null;
        const qaDrama = params.get('qaDrama');
        const qaHourRaw = params.get('qaHour');
        const qaWeather = params.get('qaWeather') as WeatherType | null;
        const qaQuality = params.get('qaQuality') as GraphicsQuality | null;
        const qaCam = params.get('qaCam');

        let cameraPos: [number, number, number] | undefined;
        let cameraTarget: [number, number, number] | undefined;
        if (qaCam === 'ojol' || qaCam === 'ojol_bay') {
          cameraPos = [-2.6, 5.2, 13.5];
          cameraTarget = [-7.6, 0.9, 8.1];
        } else if (qaCam === 'road') {
          cameraPos = [12.5, 8.2, 23.8];
          cameraTarget = [0.0, 1.2, 10.0];
        } else if (qaCam === 'human') {
          cameraPos = [-0.6, 2.2, 5.4];
          cameraTarget = [-2.2, 1.15, 2.4];
        } else if (qaCam === 'crosswalk_close') {
          cameraPos = [5.8, 3.0, 16.5];
          cameraTarget = [0.0, 1.05, 9.8];
        } else if (qaCam === 'gerobak') {
          cameraPos = [-5.4, 4.1, 8.8];
          cameraTarget = [0.35, 1.35, 0.1];
        } else if (qaCam === 'stage1') {
          cameraPos = [11.0, 8.0, 14.2];
          cameraTarget = [0, 1.8, 0.2];
        } else if (qaCam === 'stage2') {
          cameraPos = [10.8, 6.4, 14.8];
          cameraTarget = [0, 2.0, 0.6];
        } else if (qaCam === 'back_ruko') {
          cameraPos = [-12.0, 6.8, -14.2];
          cameraTarget = [0, 2.0, -2.5];
        } else if (qaCam === 'kampus') {
          cameraPos = [-23.0, 11.5, 11.5];
          cameraTarget = [-34.0, 2.0, -10.0];
        } else if (qaCam === 'taman') {
          cameraPos = [22.0, 11.5, 12.0];
          cameraTarget = [35.0, 2.0, -7.5];
        } else if (qaCam === 'river') {
          cameraPos = [18.0, 10.5, 36.5];
          cameraTarget = [0.0, 1.6, 22.0];
        } else if (qaCam === 'stage3') {
          cameraPos = [15.5, 11.2, 19.5];
          cameraTarget = [0, 3.6, 0.0];
        } else if (qaCam === 'stage4') {
          cameraPos = [18.5, 13.8, 23.5];
          cameraTarget = [0, 5.2, -0.8];
        } else if (qaCam === 'district' || qaCam === 'aerial') {
          cameraPos = [28.0, 26.0, 38.0];
          cameraTarget = [0.0, 2.0, 4.0];
        } else if (qaCam === 'diners_warkop') {
          cameraPos = [-8.6, 2.5, 6.2];
          cameraTarget = [-5.8, 0.85, 3.55];
        } else if (qaCam === 'diners_bakso') {
          cameraPos = [6.8, 2.5, 6.6];
          cameraTarget = [3.8, 0.85, 3.65];
        } else if (qaCam === 'ruko_sellers') {
          cameraPos = [0.0, 2.7, 7.6];
          cameraTarget = [0.0, 1.5, 0.8];
        }

        const qaTierNum = Math.max(0, Math.min(3, stNum + (qaPlots ? 1 : 0)));

        (win.__PREVIEW_STAGE__ as (s: number, o?: Record<string, unknown>) => void)(stNum, {
          lifeTier: qaTierNum,
          unlockAllStalls: stNum >= 2,
          unlockAllPlots: qaPlots,
          hireCrew: stNum >= 2,
          spawnOjol: qaOjol ?? undefined,
          drama: qaDrama ?? undefined,
          hour: qaHourRaw !== null ? Number(qaHourRaw) : 10.5,
          weather: qaWeather ?? undefined,
          quality: qaQuality ?? undefined,
          cameraPos,
          cameraTarget,
        });
        if (qaTraffic === 'red') {
          this.characters.setupRoadQaScenario('ped_crossing', this.env.trafficLight);
        } else if (qaTraffic === 'green') {
          this.characters.setupRoadQaScenario('veh_green', this.env.trafficLight);
        }
        const qaIntro = params.get('qaIntro') === '1';
        const qaCinematic = params.get('qaCinematic') as WorldMutationInfo['kind'] | null;
        const qaTarget = params.get('qaTarget') ?? undefined;
        const qaChapterRaw = params.get('qaChapter');

        const applyQaOverlayHide = () => {
          if (qaChapterRaw === null) {
            const skipBtn = document.getElementById('btn-cutscene-skip');
            if (skipBtn) skipBtn.click();
            const cut = document.getElementById('cutscene-overlay');
            if (cut) cut.hidden = true;
          }
          if (qaTraffic === 'red') {
            this.characters.setupRoadQaScenario('ped_crossing', this.env.trafficLight);
          } else if (qaTraffic === 'green') {
            this.characters.setupRoadQaScenario('veh_green', this.env.trafficLight);
          }
          if (cameraPos && cameraTarget && !qaIntro && !qaCinematic) {
            this.camDir.snapTo(
              new THREE.Vector3(cameraTarget[0], cameraTarget[1], cameraTarget[2]),
              new THREE.Vector3(cameraPos[0], cameraPos[1], cameraPos[2]),
            );
          }
        };
        setTimeout(applyQaOverlayHide, 350);
        setTimeout(() => {
          applyQaOverlayHide();
          if (qaIntro) {
            this.playIntroTrailer();
          } else if (qaCinematic) {
            const s = this.store.state;
            s.propertyStage = Math.max(0, Math.min(4, stNum)) as PropertyStage;
            s.lifeTier = Math.max(0, Math.min(3, qaTierNum)) as LifeTier;
            if (qaTarget && s.stalls[qaTarget]) {
              s.stalls[qaTarget].unlocked = true;
              s.stalls[qaTarget].level = Math.max(s.stalls[qaTarget].level, 3);
            }
            if (qaCinematic === 'facility_bought' && qaTarget && !s.ownedFacilities.includes(qaTarget)) {
              s.ownedFacilities.push(qaTarget);
            }
            this.playMutationCinematic({ kind: qaCinematic, targetId: qaTarget });
          } else if (qaChapterRaw !== null && typeof win.__PLAY_CHAPTER__ === 'function') {
            (win.__PLAY_CHAPTER__ as (ch: number) => void)(Number(qaChapterRaw));
          }
        }, 900);
      }
    }
  }

  public dispose() {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('click', this.onCanvasClick);

    // Clean up DOM overlay nodes
    window.clearTimeout(this.fadeTimerId);
    this.rushLabelEl.remove();
    this.sleepZzzEl.remove();
    for (const node of this.orderBubbleEls.values()) node.btn.remove();
    this.orderBubbleEls.clear();
    for (const el of this.residentBubbleEls.values()) el.remove();
    this.residentBubbleEls.clear();
    for (const fx of this.floatingFx) fx.el.remove();
    this.floatingFx.length = 0;

    // Complete GPU memory disposal across every subsystem!
    this.storyDirector.dispose();
    this.kalibaruBus.clear();
    this.houseInterior.dispose(this.scene);
    this.mobileCart3D.dispose(this.scene);
    this.neighborhoodHomes.dispose(this.scene);
    const win = window as unknown as Record<string, unknown>;
    delete win.__KALIBARU_STORY_QA__;
    this.avatar.dispose();
    this.postfx.dispose();
    this.buildVfx.dispose();
    this.glowHalos.dispose();
    this.humanPool.dispose();
    this.hdri.dispose();
    this.dramaStaging.dispose();
    this.characters.dispose();
    this.env.dispose();
    disposeGroupChildren(this.propertyGroup);
    disposeGroupChildren(this.plotsGroup);
    disposeGroupChildren(this.fairyLightsGroup);
    disposeGroupChildren(this.mascotCat);
    this.skyDome.mesh.geometry.dispose();
    this.skyDome.material.dispose();
    this.camDir.dispose();
    this.steam.dispose();
    this.rain.dispose();
    this.mats.dispose();
    disposeStaticBatchCache();
    this.renderer.dispose();
  }
}
