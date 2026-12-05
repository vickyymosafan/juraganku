import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PARTNERS } from '../game/catalog';
import type {
  ActiveCustomerOrder,
  ActivePengamenState,
  GameState,
  Interactive3DPick,
} from '../game/types';
import type { ResidentNpcAgent } from '../game/kalibaru/types';
import type { NeighborhoodHomeSystem } from './kalibaru/NeighborhoodHomeSystem';
import type { VehicleBoxSlice } from '../game/wasmMemory';
import { WasmWorldSim } from '../wasm_pkg/juragan_web_wasm';
import type { AvatarDynamicObstacleBox } from './avatar/types';
import type { WasmMemoryViews } from '../game/wasmMemory';
import type { PedestrianMatrixSlices, PedestrianPalettes } from './engine/InstancedHumanPool';
import { batchStaticGroup } from './engine/StaticBatcher';
import {
  attachCarriedProp,
  HumanRigLibrary,
  type ArticulatedHumanRig,
  type CarriedPropKind,
  type HeadwearKind,
  type HumanAnimator,
  type HumanAppearance,
} from './humanRig';
import { addInstanced, disposeGroupChildren, type MaterialLibrary } from './materials';
import { ROAD_GEOMETRY, type TrafficLightSystem } from './trafficLight';
import { getSurfaceHeight, SPATIAL } from './world/SpatialLayout';

interface VehicleVisual {
  group: THREE.Group;
  brakeMesh: THREE.Mesh | null;
  isMotor: boolean;
  laneZ: number;
  dir: 1 | -1;
  wheelOffsets: [number, number, number][];
}

export interface ActiveRushOrder {
  kind: 'ojol' | 'vip';
  group: THREE.Group;
  beacon: THREE.Mesh;
  active: boolean;
  timer: number;
  cooldown: number;
  position: THREE.Vector3;
}

interface QueuedActorSlot {
  orderId: string;
  stallId: string;
  rig: ArticulatedHumanRig;
  animator: HumanAnimator;
  ringColorHex: string;
  hitbox: THREE.Mesh;
  curPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  rotY: number;
  isWalking: boolean;
  ordStatus: ActiveCustomerOrder['status'];
  patienceRatio: number;
  happyReactTimer: number;
  seed: number;
}

interface StoryNpcRig {
  id: 'pak_harjo' | 'bu_rt' | 'bang_tigor' | 'mbak_rara';
  label: string;
  sublabel: string;
  rig: ArticulatedHumanRig;
  animator: HumanAnimator;
  beacon: THREE.Mesh;
  seed: number;
}

interface CrewActor {
  stallId: string;
  rig: ArticulatedHumanRig;
  animator: HumanAnimator;
  handoverTimer: number;
  walkInTimer: number;
  homePos: THREE.Vector3;
  seed: number;
}

interface AmbientCitizen {
  rig: ArticulatedHumanRig;
  animator: HumanAnimator;
}

interface ResidentActorSlot {
  agentId: string;
  homeId: string;
  rig: ArticulatedHumanRig;
  animator: HumanAnimator;
  hitbox: THREE.Mesh;
  curPos: THREE.Vector3;
  bubblePos: THREE.Vector3;
  rotY: number;
  roamPhase: number;
  boughtFood: boolean;
}

export interface ResidentSyncCallbacks {
  onResidentExitedDoor: (agent: ResidentNpcAgent) => void;
  onResidentArrivedAtCart: (agent: ResidentNpcAgent) => void;
  onResidentReachedDoor: (agent: ResidentNpcAgent, boughtFood: boolean) => void;
}

export interface ResidentBubbleProjection {
  agentId: string;
  text: string;
  worldPos: THREE.Vector3;
}

const SKIN_PALETTE = ['#ECC09E', '#DFAC86', '#F1C7A5', '#CE966F'];
const HAIR_PALETTE = ['#1F1B1C', '#2E2320', '#18181B', '#3A2A22'];
const HIJAB_PALETTE = ['#0F766E', '#B45309', '#9D174D', '#4338CA', '#047857', '#BE185D'];
const SHIRT_PALETTE = [
  '#E76F51',
  '#2A9D8F',
  '#2563EB',
  '#D97706',
  '#7C3AED',
  '#DB2777',
  '#15803D',
  '#0284C7',
  '#B45309',
  '#4F46E5',
  '#0F766E',
  '#DC2626',
];
const PANTS_PALETTE = ['#1E293B', '#334155', '#27272A', '#374151', '#1F2937', '#44403C'];

function lerpAngle(current: number, target: number, alpha: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

function propForStall(stallId: string): CarriedPropKind {
  if (stallId === 'warkop' || stallId === 'rooftop') return 'cup';
  if (stallId === 'bakso') return 'bowl';
  return 'bag';
}

export class DistrictCharacters {
  public readonly group = new THREE.Group();
  public readonly interactivePicks: THREE.Object3D[] = [];
  public readonly rushOrder: ActiveRushOrder;

  private mats: MaterialLibrary;
  private humanLib: HumanRigLibrary;
  private wasmMem: WasmMemoryViews;
  private worldSim: WasmWorldSim;

  private queueGroup = new THREE.Group();
  private queueActors = new Map<string, QueuedActorSlot>();
  private queueHitboxes: THREE.Object3D[] = [];
  private queueRingsInst!: THREE.InstancedMesh;
  private queueRingMat!: THREE.MeshBasicMaterial;
  private lastQueueRingSig = '';

  // Active Si Juragan (Player Seller!) + Hired Crew + Seated Diners + Ambient Campus/Park Citizens
  private juraganRig!: ArticulatedHumanRig;
  private juraganAnimator!: HumanAnimator;
  private juraganHandoverTimer = 0;

  private crewGroup = new THREE.Group();
  private crewActors: CrewActor[] = [];

  private dinerGroup = new THREE.Group();
  private dinerActors: AmbientCitizen[] = [];

  private ambientGroup = new THREE.Group();
  private ambientActors: AmbientCitizen[] = [];

  private residentGroup = new THREE.Group();
  private residentActors = new Map<string, ResidentActorSlot>();
  private residentHitboxes: THREE.Object3D[] = [];
  private residentBubblesScratch: ResidentBubbleProjection[] = [];
  private rushOrdersEnabled = true;

  private npcGroup = new THREE.Group();
  private storyNpcs: StoryNpcRig[] = [];

  private pengamenRig!: ArticulatedHumanRig;
  private pengamenAnimator!: HumanAnimator;
  private pengamenBeacon!: THREE.Mesh;
  private pengamenHitbox!: THREE.Mesh;
  private pengamenActive = false;
  private pengamenDeparting = false;
  private pengamenId = '';
  private pengamenName = '';
  private pengamenSong = '';
  private readonly pengamenCurPos = new THREE.Vector3(-10.5, 0.16, SPATIAL.northSidewalkZ);
  private readonly pengamenTargetPos = new THREE.Vector3(-2.2, 0.16, 5.75);
  private pengamenRotY = 0;

  private rushHitbox!: THREE.Mesh;
  private ojolActorModel!: THREE.Group;
  private vipActorModel!: THREE.Group;

  private vehicles: VehicleVisual[] = [];
  private vehicleBoxesScratch: VehicleBoxSlice[] = [];
  private pickablesScratch: THREE.Object3D[] = [];
  private pickablesDirty = true;
  private activeOrderIdsScratch = new Set<string>();
  private vehiclePaintMats = new Map<string, THREE.MeshStandardMaterial>();
  private carWheelsInst!: THREE.InstancedMesh;
  private scooterWheelsInst!: THREE.InstancedMesh;
  private shadowCasters: THREE.Object3D[] = [];
  private coinsMesh: THREE.InstancedMesh;
  private catAngle = 0;
  private ambientAnimAccum = 0;
  private npcChatTimer = 0;
  private npcChatToggle = false;
  private currentPropertyStage = 0;

  // Zero-alloc scratch transforms for instanced wheels & queue rings
  private scratchMat4 = new THREE.Matrix4();
  private scratchVec3 = new THREE.Vector3();
  private scratchScale3 = new THREE.Vector3(1, 1, 1);
  private scratchQuat = new THREE.Quaternion();
  private scratchEuler = new THREE.Euler();
  private scratchColor = new THREE.Color();

  // Shared cached geometries & materials owned by DistrictCharacters
  private sharedBeaconGeo: THREE.OctahedronGeometry;
  private sharedHitboxMat: THREE.MeshBasicMaterial;
  private sharedBeaconMat: THREE.MeshStandardMaterial;
  private wheelMat: THREE.MeshStandardMaterial;
  private wheelGeoCache = new Map<string, THREE.BufferGeometry>();

  // Live traffic/crosswalk telemetry for QA inspection
  private lastWaitingCount = 0;
  private lastCrossingCount = 0;
  private lastStoppedVehicles = 0;
  private lastMinVehicleGap = 99;

  constructor(scene: THREE.Scene, mats: MaterialLibrary, wasmMem: WasmMemoryViews) {
    this.mats = mats;
    this.wasmMem = wasmMem;
    this.worldSim = new WasmWorldSim();
    this.humanLib = new HumanRigLibrary();
    this.group.name = 'district_characters';
    scene.add(this.group);

    this.sharedBeaconGeo = new THREE.OctahedronGeometry(0.24, 0);
    this.sharedBeaconGeo.userData.shared = true;
    this.sharedHitboxMat = new THREE.MeshBasicMaterial({ visible: false });
    this.sharedHitboxMat.userData.shared = true;
    this.sharedBeaconMat = new THREE.MeshStandardMaterial({
      color: '#FDE047',
      emissive: new THREE.Color('#F59E0B'),
      emissiveIntensity: 0.65,
      roughness: 0.28,
    });
    this.sharedBeaconMat.userData.shared = true;
    this.wheelMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.56,
      metalness: 0.32,
    });
    this.wheelMat.userData.shared = true;

    this.queueRingMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
    });
    this.queueRingMat.userData.shared = true;
    this.queueRingsInst = new THREE.InstancedMesh(this.mats.ring(0.36, 0.5, 20), this.queueRingMat, 8);
    this.queueRingsInst.count = 0;
    this.queueRingsInst.frustumCulled = false;
    this.queueRingsInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.queueRingsInst.setColorAt(0, new THREE.Color('#16A34A'));
    if (this.queueRingsInst.instanceColor) this.queueRingsInst.instanceColor.needsUpdate = true;

    this.queueGroup.name = 'active_customer_queue';
    this.crewGroup.name = 'hired_crew_actors';
    this.dinerGroup.name = 'seated_diners';
    this.ambientGroup.name = 'ambient_district_citizens';
    this.residentGroup.name = 'living_neighborhood_residents';
    this.npcGroup.name = 'story_npcs';
    this.group.add(
      this.queueGroup,
      this.queueRingsInst,
      this.crewGroup,
      this.dinerGroup,
      this.ambientGroup,
      this.residentGroup,
      this.npcGroup,
    );

    this.initJuraganSeller();
    this.initVehicles();
    this.rushOrder = this.initRushOrderActor();
    this.initParkedRoadsideScooter();
    this.initStoryNpcs();
    this.initPengamenActor();
    this.initAmbientDistrictCitizens();

    // Pooled 3D Golden Coin Particles
    const coinCount = 80;
    const coinGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.075, 10);
    coinGeo.rotateX(Math.PI / 2);
    const coinMat = new THREE.MeshStandardMaterial({
      color: '#FFD43B',
      emissive: new THREE.Color('#D97706'),
      emissiveIntensity: 0.55,
      roughness: 0.24,
      metalness: 0.72,
    });
    this.coinsMesh = new THREE.InstancedMesh(coinGeo, coinMat, coinCount);
    this.coinsMesh.frustumCulled = false;
    this.coinsMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.coinsMesh);
    this.syncWorldSimFromWasm(undefined, 0);
  }

  public getHumanLib(): HumanRigLibrary {
    return this.humanLib;
  }

  public getAllPickables(): THREE.Object3D[] {
    if (this.pickablesDirty) {
      this.pickablesScratch.length = 0;
      for (let i = 0; i < this.interactivePicks.length; i++) {
        this.pickablesScratch.push(this.interactivePicks[i]);
      }
      for (let i = 0; i < this.queueHitboxes.length; i++) {
        this.pickablesScratch.push(this.queueHitboxes[i]);
      }
      for (let i = 0; i < this.residentHitboxes.length; i++) {
        if (this.residentHitboxes[i].visible) {
          this.pickablesScratch.push(this.residentHitboxes[i]);
        }
      }
      if (this.pengamenActive && !this.pengamenDeparting && this.pengamenHitbox) {
        this.pickablesScratch.push(this.pengamenHitbox);
      }
      this.pickablesDirty = false;
    }
    return this.pickablesScratch;
  }

  public getVehicleBoxes(): readonly VehicleBoxSlice[] {
    return this.vehicleBoxesScratch;
  }

  public isVehicleMotor(index: number): boolean {
    return this.vehicles[index]?.isMotor ?? false;
  }

  public getRoadMetrics() {
    return {
      waitingCount: this.lastWaitingCount,
      crossingCount: this.lastCrossingCount,
      stoppedVehicles: this.lastStoppedVehicles,
      minVehicleGap: Number(this.lastMinVehicleGap.toFixed(2)),
    };
  }

  public getPedestrianPalettes(): PedestrianPalettes {
    return {
      skin: SKIN_PALETTE,
      hair: HAIR_PALETTE,
      hijab: HIJAB_PALETTE,
      shirt: SHIRT_PALETTE,
      pants: PANTS_PALETTE,
    };
  }

  public getPedestrianBuffers(): PedestrianMatrixSlices {
    const sim = this.worldSim;
    return {
      torso: this.wasmMem.f32(sim.ped_torso_ptr(), sim.ped_torso_len()),
      pelvis: this.wasmMem.f32(sim.ped_pelvis_ptr(), sim.ped_pelvis_len()),
      head: this.wasmMem.f32(sim.ped_head_ptr(), sim.ped_head_len()),
      hairShort: this.wasmMem.f32(sim.ped_hair_short_ptr(), sim.ped_hair_short_len()),
      hairHijab: this.wasmMem.f32(sim.ped_hair_hijab_ptr(), sim.ped_hair_hijab_len()),
      upperArm: this.wasmMem.f32(sim.ped_upper_arm_ptr(), sim.ped_upper_arm_len()),
      forearm: this.wasmMem.f32(sim.ped_forearm_ptr(), sim.ped_forearm_len()),
      thigh: this.wasmMem.f32(sim.ped_thigh_ptr(), sim.ped_thigh_len()),
      shin: this.wasmMem.f32(sim.ped_shin_ptr(), sim.ped_shin_len()),
      shoe: this.wasmMem.f32(sim.ped_shoe_ptr(), sim.ped_shoe_len()),
    };
  }

  public collectActiveRigs(out: ArticulatedHumanRig[]) {
    out.push(this.juraganRig);
    for (const slot of this.queueActors.values()) out.push(slot.rig);
    if (this.crewGroup.visible) {
      for (const crew of this.crewActors) out.push(crew.rig);
    }
    for (const d of this.dinerActors) out.push(d.rig);
    for (const a of this.ambientActors) out.push(a.rig);
    for (const r of this.residentActors.values()) {
      if (r.rig.group.visible) out.push(r.rig);
    }
    for (const npc of this.storyNpcs) {
      if (npc.rig.group.visible) out.push(npc.rig);
    }
    if (this.pengamenRig?.group.visible) {
      out.push(this.pengamenRig);
    }
  }

  private createClearcoatPaint(color: string): THREE.MeshStandardMaterial {
    const cached = this.vehiclePaintMats.get(color);
    if (cached) return cached;
    const m = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.16,
      metalness: 0.42,
      envMapIntensity: 1.55,
    });
    m.userData.shared = true;
    this.vehiclePaintMats.set(color, m);
    return m;
  }

  /**
   * Builds Si Juragan (the player's active shopkeeper avatar) standing behind the Gerobak,
   * Warung Tenda, or Ruko Warkop counter so the shop NEVER looks abandoned!
   */
  private initJuraganSeller() {
    this.juraganRig = this.humanLib.buildHumanRig(
      {
        shirtColor: '#F59E0B',
        pantsColor: '#1E293B',
        skinColor: '#E8BA96',
        headwear: 'cap',
        headwearColor: '#1F5C4A',
        hasApron: true,
        apronColor: '#1F5C4A',
      },
      this.mats,
    );
    this.juraganRig.group.name = 'si_juragan_seller';
    this.juraganRig.group.position.set(0, 0.11, -0.58);
    this.juraganRig.group.rotation.y = 0; // Face customers (+Z)
    attachCarriedProp(this.juraganRig, 'cup', this.mats);
    this.juraganAnimator = this.humanLib.createAnimator(this.juraganRig, 'serve_cook', 0.2);
    this.group.add(this.juraganRig.group);
  }

  /**
   * Triggers a lively serving / handover animation on Si Juragan & the relevant hired crew!
   */
  public notifyOrderServed(stallId?: string, orderId?: string) {
    this.juraganHandoverTimer = 1.45;
    this.juraganAnimator.setState('handover', 0.18);
    if (orderId) {
      const slot = this.queueActors.get(orderId);
      if (slot) {
        slot.happyReactTimer = 1.05;
        slot.animator.setState('happy_react', 0.16);
      }
    }
    if (stallId) {
      for (const crew of this.crewActors) {
        if (crew.stallId === stallId) {
          crew.handoverTimer = 1.45;
          crew.animator.setState('handover', 0.18);
        }
      }
    }
  }

  /**
   * Populates Kampus Merdeka 2.0 & Taman Warga 2.0 with relaxed ambient Nusantara citizens
   * (students chatting at Kampus plaza & neighbors relaxing by the Taman fountain & gazebo).
   */
  private initAmbientDistrictCitizens() {
    const specs: {
      pos: [number, number, number];
      rotY: number;
      anim: 'idle' | 'sit_chill';
      appearance: HumanAppearance;
      prop?: CarriedPropKind;
    }[] = [
      // Kampus Merdeka Students (West Courtyard)
      {
        pos: [-32.4, 0.08, -2.2],
        rotY: 0.72,
        anim: 'idle',
        appearance: {
          shirtColor: '#2563EB',
          pantsColor: '#1E293B',
          skinColor: '#ECC09E',
          headwear: 'short',
          headwearColor: '#1F1B1C',
          hasBackpack: true,
        },
      },
      {
        pos: [-31.1, 0.08, -1.6],
        rotY: -1.9,
        anim: 'idle',
        appearance: {
          shirtColor: '#0D9488',
          pantsColor: '#334155',
          skinColor: '#F1C7A5',
          headwear: 'hijab',
          headwearColor: '#0F766E',
          hasShoulderBag: true,
        },
        prop: 'clipboard',
      },
      // Taman Warga Citizens (seated squarely on SW backed wooden park bench, innerPlaza top y=0.185!)
      {
        pos: [32.72, 0.185, -6.72],
        rotY: Math.PI * 0.75,
        anim: 'sit_chill',
        appearance: {
          shirtColor: '#D97706',
          pantsColor: '#374151',
          skinColor: '#DFAC86',
          headwear: 'peci',
        },
        prop: 'cup',
      },
      {
        pos: [36.8, 0.19, -5.6],
        rotY: Math.PI * 0.92,
        anim: 'idle',
        appearance: {
          shirtColor: '#DB2777',
          pantsColor: '#1E293B',
          skinColor: '#ECC09E',
          headwear: 'ponytail',
          headwearColor: '#2E2320',
          hasShoulderBag: true,
        },
      },
    ];

    for (let i = 0; i < specs.length; i++) {
      const sp = specs[i];
      const rig = this.humanLib.buildHumanRig(sp.appearance, this.mats);
      rig.group.position.set(sp.pos[0], sp.pos[1], sp.pos[2]);
      rig.group.rotation.y = sp.rotY;
      if (sp.prop) attachCarriedProp(rig, sp.prop, this.mats);
      const initAnim = sp.anim === 'sit_chill' ? 'eat_drink' : i % 2 === 0 ? 'chat_talk' : 'chat_listen';
      const animator = this.humanLib.createAnimator(rig, initAnim, i * 0.75);
      this.ambientGroup.add(rig.group);
      this.ambientActors.push({ rig, animator });
    }
  }

  private initPengamenActor() {
    this.pengamenRig = this.humanLib.buildHumanRig(
      {
        shirtColor: '#0D9488',
        pantsColor: '#1E293B',
        skinColor: '#DFAC86',
        headwear: 'cap',
        headwearColor: '#B45309',
      },
      this.mats,
    );
    this.pengamenRig.group.name = 'pengamen_actor';
    attachCarriedProp(this.pengamenRig, 'guitar', this.mats);
    this.pengamenAnimator = this.humanLib.createAnimator(this.pengamenRig, 'pengamen_strum', 0);

    this.pengamenBeacon = new THREE.Mesh(this.sharedBeaconGeo, this.sharedBeaconMat);
    this.pengamenBeacon.position.y = 2.18;
    this.pengamenRig.group.add(this.pengamenBeacon);

    this.pengamenHitbox = new THREE.Mesh(this.mats.cyl(0.75, 0.75, 2.2, 8), this.sharedHitboxMat);
    this.pengamenHitbox.position.y = 1.1;
    this.pengamenHitbox.userData.pick = {
      kind: 'pengamen',
      id: 'pengamen',
      label: '🎸 Pengamen Jalanan',
      sublabel: 'Klik atau tekan [E] untuk tanggapi pengamen',
    } satisfies Interactive3DPick;
    this.pengamenRig.group.add(this.pengamenHitbox);

    this.pengamenRig.group.visible = false;
    this.group.add(this.pengamenRig.group);
  }

  public syncPengamen(
    pengamen: ActivePengamenState | null,
    propertyStage: number,
  ): 'arrived' | 'departed' | null {
    if (pengamen && pengamen.active) {
      const ty = getSurfaceHeight(pengamen.x, pengamen.z, propertyStage);
      this.pengamenTargetPos.set(pengamen.x, ty, pengamen.z);
      this.pengamenId = pengamen.id;
      this.pengamenName = pengamen.name;
      this.pengamenSong = pengamen.songTitle;

      const pick = this.pengamenHitbox.userData.pick as Interactive3DPick;
      pick.id = pengamen.id;
      pick.label = `🎸 ${pengamen.name}`;
      pick.sublabel = `Lagu: "${pengamen.songTitle}" • Klik atau [E] tanggapi`;

      if (!this.pengamenActive || this.pengamenDeparting) {
        if (!this.pengamenActive) {
          // Honor seeded/restored neighborhood coordinates immediately; only walk in from offscreen when spawning further west
          const nearPlaza = Math.abs(pengamen.x) <= 6.5;
          const sx = nearPlaza ? pengamen.x : -10.5;
          const sz = nearPlaza ? pengamen.z : SPATIAL.northSidewalkZ;
          this.pengamenCurPos.set(sx, getSurfaceHeight(sx, sz, propertyStage), sz);
          this.pengamenRig.group.position.copy(this.pengamenCurPos);
        }
        this.pengamenActive = true;
        this.pengamenDeparting = false;
        this.pengamenRig.group.visible = true;
        this.pengamenBeacon.visible = true;
        this.pengamenHitbox.visible = true;
        this.pengamenAnimator.setState('walk', 0.2);
        this.pickablesDirty = true;
        return 'arrived';
      }
      return null;
    }

    if (this.pengamenActive && !this.pengamenDeparting) {
      this.pengamenDeparting = true;
      this.pengamenBeacon.visible = false;
      this.pengamenHitbox.visible = false;
      this.pengamenTargetPos.set(-12.5, getSurfaceHeight(-12.5, SPATIAL.northSidewalkZ, propertyStage), SPATIAL.northSidewalkZ);
      this.pengamenAnimator.setState('walk', 0.2);
      this.pickablesDirty = true;
      return 'departed';
    }
    return null;
  }

  public setRushOrdersEnabled(enabled: boolean) {
    this.rushOrdersEnabled = enabled;
    if (!enabled && this.rushOrder.active) {
      this.rushOrder.active = false;
      this.rushOrder.group.visible = false;
      this.worldSim.set_parked_obstacle(0, false, 0, 0, 1, 0.4);
    }
  }

  /**
   * Synchronizes the 6 permanent Living Neighborhood Kompleks A & B residents with their
   * modular house Smart Objects, door exit/entry transitions, and dynamic approach to the mobile cart!
   * When `agent.isRendered === false && agent.isInsideHouse`, the rig is hidden and mixer skipped (60 FPS culling).
   */
  public syncNeighborhoodResidents(
    agents: readonly ResidentNpcAgent[],
    homeSystem: NeighborhoodHomeSystem,
    cartPos: THREE.Vector3,
    dt: number,
    elapsed: number,
    callbacks: ResidentSyncCallbacks,
  ): void {
    const safeDt = Math.min(dt, 0.08);
    this.residentBubblesScratch.length = 0;

    for (let i = 0; i < agents.length; i++) {
      const agent = agents[i];
      let slot = this.residentActors.get(agent.id);
      if (!slot) {
        slot = this.createResidentActor(agent, i, homeSystem);
        this.residentActors.set(agent.id, slot);
        this.residentHitboxes.push(slot.hitbox);
        this.pickablesDirty = true;
      }

      if (!agent.isRendered && agent.isInsideHouse) {
        slot.rig.group.visible = false;
        if (slot.hitbox.visible) {
          slot.hitbox.visible = false;
          this.pickablesDirty = true;
        }
        continue;
      }

      slot.rig.group.visible = true;
      let wantHitbox = false;

      if (agent.state === 'EXITING_HOUSE') {
        slot.boughtFood = false;
        const exitPt = homeSystem.getDoorExitPoint(agent.homeId);
        if (exitPt) {
          const dx = exitPt.x - slot.curPos.x;
          const dz = exitPt.z - slot.curPos.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.28) {
            const step = Math.min(dist, 1.55 * safeDt);
            slot.curPos.x += (dx / dist) * step;
            slot.curPos.z += (dz / dist) * step;
            slot.curPos.y = getSurfaceHeight(slot.curPos.x, slot.curPos.z, this.currentPropertyStage);
            slot.rotY = lerpAngle(slot.rotY, Math.atan2(dx, dz), Math.min(1, safeDt * 10));
            slot.animator.setState(dist > 2.1 ? 'open_door' : 'walk', 0.16);
          } else {
            callbacks.onResidentExitedDoor(agent);
          }
        }
      } else if (agent.state === 'APPROACHING_CART') {
        const angle = (i % 4) * 0.72 - 1.05;
        const tx = cartPos.x + Math.sin(angle) * 1.65;
        const tz = cartPos.z + Math.cos(angle) * 1.65;
        const dx = tx - slot.curPos.x;
        const dz = tz - slot.curPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.35) {
          const step = Math.min(dist, 1.72 * safeDt);
          slot.curPos.x += (dx / dist) * step;
          slot.curPos.z += (dz / dist) * step;
          slot.curPos.y = getSurfaceHeight(slot.curPos.x, slot.curPos.z, this.currentPropertyStage);
          slot.rotY = lerpAngle(slot.rotY, Math.atan2(dx, dz), Math.min(1, safeDt * 9));
          slot.animator.setState('walk', 0.18);
        } else {
          callbacks.onResidentArrivedAtCart(agent);
        }
        wantHitbox = Boolean(agent.activeOrderId);
        if (agent.activeOrderId) {
          slot.hitbox.userData.pick = {
            kind: 'order',
            id: agent.activeOrderId,
            label: `👋 ${agent.name} memanggil gerobak`,
            sublabel: 'Tekan [E] atau klik untuk melayani!',
          } satisfies Interactive3DPick;
        }
      } else if (agent.state === 'BUYING') {
        const dx = cartPos.x - slot.curPos.x;
        const dz = cartPos.z - slot.curPos.z;
        slot.rotY = lerpAngle(slot.rotY, Math.atan2(dx, dz), Math.min(1, safeDt * 9));
        slot.animator.setState(Math.sin(elapsed * 1.6 + i) > 0.35 ? 'wave_call' : 'idle', 0.22);
        wantHitbox = Boolean(agent.activeOrderId);
        if (agent.activeOrderId) {
          slot.hitbox.userData.pick = {
            kind: 'order',
            id: agent.activeOrderId,
            label: `🛒 ${agent.name} siap pesan`,
            sublabel: 'Tekan [E] atau klik untuk melayani!',
          } satisfies Interactive3DPick;
        }
      } else if (agent.state === 'RETURNING_HOME') {
        if (agent.statusBubble && agent.statusBubble.includes('Makasih')) {
          slot.boughtFood = true;
          attachCarriedProp(slot.rig, i % 2 === 0 ? 'cup' : 'bag', this.mats);
        }
        const doorAnchor = homeSystem.getSmartObjectAnchor(agent.homeId, 'FRONT_DOOR');
        if (doorAnchor) {
          const dx = doorAnchor.pos.x - slot.curPos.x;
          const dz = doorAnchor.pos.z - slot.curPos.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.35) {
            const step = Math.min(dist, 1.48 * safeDt);
            slot.curPos.x += (dx / dist) * step;
            slot.curPos.z += (dz / dist) * step;
            slot.curPos.y = getSurfaceHeight(slot.curPos.x, slot.curPos.z, this.currentPropertyStage);
            slot.rotY = lerpAngle(slot.rotY, Math.atan2(dx, dz), Math.min(1, safeDt * 9));
            slot.animator.setState('walk', 0.18);
          } else {
            callbacks.onResidentReachedDoor(agent, slot.boughtFood);
            slot.boughtFood = false;
          }
        }
      } else if (agent.state === 'OUTSIDE_ROAM') {
        slot.roamPhase += safeDt * 0.42;
        const roamX = agent.doorPosition.x + Math.sin(slot.roamPhase + i * 1.3) * 3.1;
        const roamZ = agent.doorPosition.z + 2.1;
        const dx = roamX - slot.curPos.x;
        const dz = roamZ - slot.curPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.15) {
          const step = Math.min(dist, 1.12 * safeDt);
          slot.curPos.x += (dx / dist) * step;
          slot.curPos.z += (dz / dist) * step;
          slot.curPos.y = getSurfaceHeight(slot.curPos.x, slot.curPos.z, this.currentPropertyStage);
          slot.rotY = lerpAngle(slot.rotY, Math.atan2(dx, dz), Math.min(1, safeDt * 7));
          slot.animator.setState('walk', 0.25);
        } else {
          slot.animator.setState('idle', 0.25);
        }
      } else {
        const objType = agent.activeSmartObject ?? 'REST_SPOT';
        const anchor = homeSystem.getSmartObjectAnchor(agent.homeId, objType);
        if (anchor) {
          slot.curPos.copy(anchor.pos);
          slot.rotY = anchor.yaw;
        }
        if (agent.state === 'SLEEPING' || agent.state === 'NAP') {
          attachCarriedProp(slot.rig, null, this.mats);
          slot.animator.setState('lie_sleep', 0.25);
        } else if (agent.state === 'WATCHING_TV') {
          attachCarriedProp(slot.rig, null, this.mats);
          slot.animator.setState('sit_sofa_tv', 0.25);
        } else if (agent.state === 'EATING') {
          attachCarriedProp(slot.rig, 'bowl', this.mats);
          slot.animator.setState('eat_drink', 0.25);
        } else if (agent.state === 'LOUNGING_PORCH') {
          attachCarriedProp(slot.rig, 'cup', this.mats);
          slot.animator.setState('sit_chill', 0.25);
        } else {
          attachCarriedProp(slot.rig, null, this.mats);
          slot.animator.setState('sit_chill', 0.25);
        }
      }

      if (slot.hitbox.visible !== wantHitbox) {
        slot.hitbox.visible = wantHitbox;
        this.pickablesDirty = true;
      }

      agent.position.x = slot.curPos.x;
      agent.position.y = slot.curPos.y;
      agent.position.z = slot.curPos.z;
      slot.rig.group.position.copy(slot.curPos);
      slot.rig.group.rotation.y = slot.rotY;
      slot.animator.update(safeDt);

      const bubbleText =
        agent.statusBubble ??
        (agent.state === 'SLEEPING' || agent.state === 'NAP'
          ? '💤 Zzz...'
          : agent.state === 'WATCHING_TV' && agent.isRendered
            ? '📺 Nonton TV'
            : null);

      if (bubbleText) {
        slot.bubblePos.set(slot.curPos.x, slot.curPos.y + 1.95, slot.curPos.z);
        this.residentBubblesScratch.push({
          agentId: agent.id,
          text: bubbleText,
          worldPos: slot.bubblePos,
        });
      }
    }
  }

  public getResidentBubbles(): readonly ResidentBubbleProjection[] {
    return this.residentBubblesScratch;
  }

  public getResidentPositionByOrderId(orderId: string, agents: readonly ResidentNpcAgent[], out: THREE.Vector3): THREE.Vector3 | null {
    for (let i = 0; i < agents.length; i++) {
      if (agents[i].activeOrderId === orderId) {
        const slot = this.residentActors.get(agents[i].id);
        if (slot) {
          out.copy(slot.curPos);
          return out;
        }
      }
    }
    return null;
  }

  private createResidentActor(
    agent: ResidentNpcAgent,
    idx: number,
    homeSystem: NeighborhoodHomeSystem,
  ): ResidentActorSlot {
    const headwearByRole: Record<ResidentNpcAgent['role'], HeadwearKind> = {
      ibu_rumah_tangga: idx % 2 === 0 ? 'hijab' : 'bun',
      pekerja: 'short',
      pelajar: 'cap',
      bapak_ronda: 'peci',
    };
    const hw = headwearByRole[agent.role];
    const rig = this.humanLib.buildHumanRig(
      {
        shirtColor: SHIRT_PALETTE[(idx * 2 + 1) % SHIRT_PALETTE.length],
        pantsColor: PANTS_PALETTE[idx % PANTS_PALETTE.length],
        skinColor: SKIN_PALETTE[idx % SKIN_PALETTE.length],
        headwear: hw,
        headwearColor: hw === 'hijab' ? HIJAB_PALETTE[idx % HIJAB_PALETTE.length] : HAIR_PALETTE[idx % HAIR_PALETTE.length],
        hasMustache: agent.role === 'bapak_ronda',
      },
      this.mats,
    );
    rig.group.name = `resident_${agent.homeId}`;

    const hitbox = new THREE.Mesh(this.mats.cyl(0.66, 0.66, 2.15, 8), this.sharedHitboxMat);
    hitbox.position.y = 1.08;
    hitbox.visible = false;
    rig.group.add(hitbox);

    const anchor = homeSystem.getSmartObjectAnchor(agent.homeId, 'BEDROOM_BED');
    const initPos = anchor ? anchor.pos.clone() : new THREE.Vector3(agent.position.x, 0.2, agent.position.z);
    rig.group.position.copy(initPos);
    const animator = this.humanLib.createAnimator(rig, 'lie_sleep', idx * 0.45);
    this.residentGroup.add(rig.group);

    return {
      agentId: agent.id,
      homeId: agent.homeId,
      rig,
      animator,
      hitbox,
      curPos: initPos,
      bubblePos: initPos.clone(),
      rotY: anchor?.yaw ?? 0,
      roamPhase: idx * 1.1,
      boughtFood: false,
    };
  }

  public getPengamenTarget(): {
    id: string;
    name: string;
    songTitle: string;
    position: THREE.Vector3;
  } | null {
    if (!this.pengamenActive || this.pengamenDeparting || !this.pengamenRig.group.visible) {
      return null;
    }
    return {
      id: this.pengamenId,
      name: this.pengamenName,
      songTitle: this.pengamenSong,
      position: this.pengamenCurPos,
    };
  }

  public getVisibleStoryNpcCount(): number {
    let n = 0;
    for (let i = 0; i < this.storyNpcs.length; i++) {
      if (this.storyNpcs[i].rig.group.visible) n++;
    }
    return n;
  }

  public getNearestVisibleStoryNpc(
    pos: THREE.Vector3,
    maxRadius: number,
  ): { id: StoryNpcRig['id']; label: string; sublabel: string; position: THREE.Vector3 } | null {
    let bestDist = maxRadius;
    let best: StoryNpcRig | null = null;
    for (let i = 0; i < this.storyNpcs.length; i++) {
      const npc = this.storyNpcs[i];
      if (!npc.rig.group.visible) continue;
      const p = npc.rig.group.position;
      const d = Math.hypot(pos.x - p.x, pos.z - p.z);
      if (d < bestDist) {
        bestDist = d;
        best = npc;
      }
    }
    if (!best) return null;
    return {
      id: best.id,
      label: best.label,
      sublabel: best.sublabel,
      position: best.rig.group.position,
    };
  }

  public collectNpcObstacleBoxes(out: AvatarDynamicObstacleBox[], startIdx: number): number {
    let idx = startIdx;
    const pushBox = (id: string, x: number, z: number) => {
      const slot = out[idx];
      if (!slot) return false;
      slot.id = id;
      slot.kind = 'npc';
      slot.minX = x - 0.3;
      slot.maxX = x + 0.3;
      slot.minZ = z - 0.3;
      slot.maxZ = z + 0.3;
      slot.maxY = 1.75;
      slot.speed = 0;
      idx++;
      return idx < out.length;
    };

    for (const slot of this.queueActors.values()) {
      if (!pushBox(`cust_${slot.orderId}`, slot.curPos.x, slot.curPos.z)) return idx;
    }
    for (let i = 0; i < this.storyNpcs.length; i++) {
      const npc = this.storyNpcs[i];
      if (!npc.rig.group.visible) continue;
      if (!pushBox(`npc_${npc.id}`, npc.rig.group.position.x, npc.rig.group.position.z)) return idx;
    }
    if (this.pengamenRig?.group.visible) {
      if (!pushBox('npc_pengamen', this.pengamenCurPos.x, this.pengamenCurPos.z)) return idx;
    }
    for (let i = 0; i < this.ambientActors.length; i++) {
      const p = this.ambientActors[i].rig.group.position;
      if (!pushBox(`amb_${i}`, p.x, p.z)) return idx;
    }
    return idx;
  }

  /**
   * Photorealistic Indonesian Motor Matic / Gojek Ojol / VIP Scooter + Seated Helmeted Rider.
   * Clearcoat car-paint fairing, chrome mirrors, brake light, optional parked kickstand & lowered left foot.
   * Oriented along +X (front wheel at +X, rear wheel at -X) so wheels rotate around local Z.
   */
  private buildScooterRig(
    variant: 'ojol' | 'vip' | 'civilian',
    bodyColor: string,
    jacketColor: string,
    helmetColor: string,
    isParked = false,
    includeWheels = isParked,
  ): { group: THREE.Group; wheels: THREE.Object3D[]; brakeMesh: THREE.Mesh } {
    const g = new THREE.Group();
    const paintMat = this.createClearcoatPaint(bodyColor);
    const jacketMat = this.mats.solid(jacketColor, 0.68);
    const helmetMat = this.createClearcoatPaint(helmetColor);
    const visorMat = this.mats.matTintedGlass;
    const seatMat = this.mats.solid('#1E242B', 0.72);
    const skinMat = this.mats.solid('#E5B590', 0.62);
    const jeansMat = this.mats.solid('#1E293B', 0.84);

    // 1. Front & Rear Single-Mesh Rubber+Rim Wheel Assemblies (omitted when instanced in traffic)
    const wheels: THREE.Object3D[] = [];
    if (includeWheels) {
      const scooterWheelGeo = this.getScooterWheelGeo();
      for (const wx of [0.64, -0.58]) {
        const wheel = new THREE.Mesh(scooterWheelGeo, this.wheelMat);
        wheel.position.set(wx, 0.29, 0);
        wheel.castShadow = true;
        g.add(wheel);
        wheels.push(wheel);
      }
    }

    // 2. Chrome Front Fork, Fender & Clearcoat Sculpted Motor Matic Fairing
    addInstanced(g, this.mats.cyl(0.024, 0.024, 0.68, 6), this.mats.matChrome, [
      { pos: [0.54, 0.6, -0.09], rotZ: 0.28 },
      { pos: [0.54, 0.6, 0.09], rotZ: 0.28 },
    ]);
    const frontFender = new THREE.Mesh(this.mats.box(0.34, 0.08, 0.18), paintMat);
    frontFender.position.set(0.64, 0.56, 0);
    frontFender.rotation.z = -0.2;

    const frontShield = new THREE.Mesh(this.mats.box(0.32, 0.64, 0.44), paintMat);
    frontShield.position.set(0.45, 0.72, 0);
    frontShield.rotation.z = 0.24;
    frontShield.castShadow = true;

    const headlight = new THREE.Mesh(this.mats.box(0.08, 0.15, 0.26), this.mats.matHeadlight);
    headlight.position.set(0.6, 0.88, 0);
    headlight.rotation.z = 0.24;

    const visor = new THREE.Mesh(this.mats.box(0.06, 0.26, 0.34), visorMat);
    visor.position.set(0.42, 1.12, 0);
    visor.rotation.z = 0.36;

    const handlebar = new THREE.Mesh(this.mats.cyl(0.022, 0.022, 0.74, 8), this.mats.matDarkMetal);
    handlebar.rotation.x = Math.PI / 2;
    handlebar.position.set(0.33, 1.04, 0);

    addInstanced(g, this.mats.box(0.07, 0.09, 0.12), this.mats.matDarkMetal, [
      { pos: [0.36, 1.22, -0.28] },
      { pos: [0.36, 1.22, 0.28] },
    ]);

    const floorboard = new THREE.Mesh(this.mats.box(0.62, 0.12, 0.46), this.mats.matRubber);
    floorboard.position.set(0.08, 0.34, 0);

    const rearBody = new THREE.Mesh(this.mats.box(0.84, 0.38, 0.44), paintMat);
    rearBody.position.set(-0.42, 0.62, 0);
    rearBody.rotation.z = -0.06;
    rearBody.castShadow = true;

    const seat = new THREE.Mesh(this.mats.box(0.76, 0.14, 0.36), seatMat);
    seat.position.set(-0.34, 0.84, 0);
    seat.rotation.z = -0.05;

    const muffler = new THREE.Mesh(this.mats.cyl(0.055, 0.065, 0.58, 8), this.mats.matChrome);
    muffler.rotation.z = Math.PI / 2 - 0.18;
    muffler.position.set(-0.5, 0.34, 0.24);

    // Indonesian black license plate on rear mudguard
    const plate = new THREE.Mesh(this.mats.box(0.02, 0.1, 0.22), this.mats.matDarkMetal);
    plate.position.set(-0.88, 0.55, 0);

    const brakeMesh = new THREE.Mesh(this.mats.box(0.06, 0.12, 0.24), this.mats.matTaillight);
    brakeMesh.position.set(-0.86, 0.72, 0);

    g.add(frontFender, frontShield, headlight, visor, handlebar, floorboard, rearBody, seat, muffler, plate, brakeMesh);

    if (isParked) {
      const kickstand = new THREE.Mesh(this.mats.cyl(0.015, 0.015, 0.36, 6), this.mats.matDarkMetal);
      kickstand.position.set(-0.08, 0.16, -0.22);
      kickstand.rotation.x = 0.45;
      kickstand.rotation.z = 0.25;
      g.add(kickstand);
    }

    // 3. Variant-Specific Rear Cargo
    if (variant === 'ojol') {
      const rack = new THREE.Mesh(this.mats.box(0.54, 0.06, 0.48), this.mats.matDarkMetal);
      rack.position.set(-0.76, 0.9, 0);
      const box = new THREE.Mesh(this.mats.box(0.56, 0.5, 0.52), this.mats.solid('#16A34A', 0.4, 0.12));
      box.position.set(-0.76, 1.18, 0);
      box.castShadow = true;
      const stripe = new THREE.Mesh(this.mats.box(0.58, 0.1, 0.54), this.mats.matWhite);
      stripe.position.set(-0.76, 1.24, 0);
      g.add(rack, box, stripe);
      this.shadowCasters.push(box);
    } else if (variant === 'vip') {
      const topCase = new THREE.Mesh(this.mats.box(0.42, 0.32, 0.42), this.mats.matGold);
      topCase.position.set(-0.72, 1.05, 0);
      const camPole = new THREE.Mesh(this.mats.cyl(0.02, 0.02, 0.48, 6), this.mats.matChrome);
      camPole.position.set(-0.72, 1.44, 0.14);
      const camHead = new THREE.Mesh(this.mats.box(0.12, 0.1, 0.16), this.mats.matDarkMetal);
      camHead.position.set(-0.72, 1.7, 0.14);
      g.add(topCase, camPole, camHead);
    }

    // 4. Anatomically Proportioned Seated Helmeted Human Rider
    const riderTorso = new THREE.Mesh(this.humanLib.torsoGeo, jacketMat);
    riderTorso.position.set(-0.24, 0.9, 0);
    riderTorso.rotation.set(0, Math.PI / 2, -0.2);
    riderTorso.castShadow = true;

    if (variant === 'ojol') {
      const shoulderBand = new THREE.Mesh(this.mats.box(0.22, 0.11, 0.4), this.mats.solid('#14532D', 0.72));
      shoulderBand.position.set(-0.14, 1.35, 0);
      g.add(shoulderBand);
    }

    // Rider Upper Arms + Forearms + Hands gripping handlebar grips
    addInstanced(g, this.mats.capsule(0.048, 0.38, 4, 6), jacketMat, [
      { pos: [0.06, 1.16, -0.24], rotZ: 1.08, rotY: -0.2 },
      { pos: [0.06, 1.16, 0.24], rotZ: 1.08, rotY: 0.2 },
    ]);
    addInstanced(g, this.mats.sphere(0.044, 6, 6), skinMat, [
      { pos: [0.31, 1.04, -0.29] },
      { pos: [0.31, 1.04, 0.29] },
    ]);

    // Rider Thighs, Shins & Sneakers (when parked, left foot lowers cleanly onto asphalt!)
    addInstanced(g, this.mats.capsule(0.065, 0.34, 4, 6), jeansMat, [
      { pos: [-0.04, 0.82, isParked ? -0.25 : -0.17], rotZ: isParked ? -0.68 : -1.16 },
      { pos: [-0.04, 0.82, 0.17], rotZ: -1.16 },
      { pos: [isParked ? -0.02 : 0.14, isParked ? 0.36 : 0.57, isParked ? -0.34 : -0.19], rotZ: isParked ? 0.05 : 0.18 },
      { pos: [0.14, 0.57, 0.19], rotZ: 0.18 },
    ]);
    addInstanced(g, this.humanLib.shoeGeo, this.humanLib.matShoe, [
      { pos: [isParked ? -0.02 : 0.17, isParked ? 0.08 : 0.45, isParked ? -0.34 : -0.19], rotY: Math.PI / 2 },
      { pos: [0.17, 0.45, 0.19], rotY: Math.PI / 2 },
    ]);

    // Rider Neck + Realistic Head + Half-Face Helmet + Visor
    const riderHead = new THREE.Mesh(this.humanLib.headGeo, skinMat);
    riderHead.position.set(-0.12, 1.4, 0);
    riderHead.rotation.y = Math.PI / 2;

    const helmet = new THREE.Mesh(this.mats.sphere(0.155, 12, 10), helmetMat);
    helmet.scale.set(1.08, 1.04, 0.98);
    helmet.position.set(-0.13, 1.61, 0);
    helmet.castShadow = true;

    const helmetVisor = new THREE.Mesh(this.mats.box(0.12, 0.095, 0.25), visorMat);
    helmetVisor.position.set(0.0, 1.59, 0);

    g.add(riderTorso, riderHead, helmet, helmetVisor);
    this.shadowCasters.push(frontShield, rearBody, riderTorso, helmet);

    return { group: g, wheels, brakeMesh };
  }

  private initStoryNpcs() {
    const defs: {
      id: StoryNpcRig['id'];
      name: string;
      sub: string;
      pos: [number, number, number];
      rotY: number;
      style: HumanAppearance;
    }[] = [
      {
        id: 'pak_harjo',
        name: '👴 Pak Harjo (Mentor)',
        sub: 'Klik untuk obrolan & misi usaha Kalibaru',
        pos: [-5.95, 0.11, 2.15],
        rotY: 0.65,
        style: {
          shirtColor: '#B45309',
          pantsColor: '#334155',
          skinColor: '#DFAC86',
          headwear: 'peci',
          hasBatikVest: true,
          hasGlasses: true,
          hasMustache: true,
        },
      },
      {
        id: 'bu_rt',
        name: '👩‍💼 Bu Sari (Bu RT)',
        sub: 'Klik untuk info izin & drama warga Kalibaru',
        pos: [8.25, 0.16, 2.65],
        rotY: -0.78,
        style: {
          shirtColor: '#047857',
          pantsColor: '#1E293B',
          skinColor: '#ECC09E',
          headwear: 'hijab',
          headwearColor: '#065F46',
          hasClipboard: true,
        },
      },
      {
        id: 'bang_tigor',
        name: '🕶️ Bang Tigor',
        sub: 'Ada Drama Warga menunggu keputusanmu!',
        pos: [-12.2, 0.0, 4.35],
        rotY: 0.45,
        style: {
          shirtColor: '#1F2937',
          pantsColor: '#111827',
          skinColor: '#CE966F',
          headwear: 'cap',
          headwearColor: '#111827',
          hasShades: true,
        },
      },
      {
        id: 'mbak_rara',
        name: '👩‍🎨 Mbak Rara',
        sub: 'Barista & Kreator Distrik Kalibaru',
        pos: [12.2, 0.0, 4.35],
        rotY: -0.85,
        style: {
          shirtColor: '#DB2777',
          pantsColor: '#334155',
          skinColor: '#F2C9A8',
          headwear: 'bun',
          headwearColor: '#2E2320',
          hasApron: true,
        },
      },
    ];

    for (let idx = 0; idx < defs.length; idx++) {
      const d = defs[idx];
      const rig = this.humanLib.buildHumanRig(d.style, this.mats);
      rig.group.position.set(d.pos[0], d.pos[1], d.pos[2]);
      rig.group.rotation.y = d.rotY;

      const animator = this.humanLib.createAnimator(rig, 'idle', idx * 0.65);

      const beacon = new THREE.Mesh(this.sharedBeaconGeo, this.sharedBeaconMat);
      beacon.position.y = 2.15;
      rig.group.add(beacon);

      const hitbox = new THREE.Mesh(this.mats.cyl(0.62, 0.62, 2.1, 8), this.sharedHitboxMat);
      hitbox.position.y = 1.05;
      hitbox.userData.pick = {
        kind: 'npc',
        id: d.id,
        label: d.name,
        sublabel: d.sub,
      } satisfies Interactive3DPick;
      rig.group.add(hitbox);
      this.interactivePicks.push(hitbox);

      this.npcGroup.add(rig.group);
      this.storyNpcs.push({
        id: d.id,
        label: d.name,
        sublabel: d.sub,
        rig,
        animator,
        beacon,
        seed: idx * 1.9,
      });
    }
  }

  public syncCrewAndNpcs(
    state: GameState,
    crewSlots: Map<string, THREE.Vector3>,
    juraganSlot?: THREE.Vector3,
    dinerSeats?: { pos: THREE.Vector3; rotY: number }[],
    activeDramaDefIds: string[] = [],
  ) {
    this.currentPropertyStage = state.propertyStage;

    // 1. Place Si Juragan behind counter (hidden during Stage 0 mobileCartMode since Chibi Avatar IS the seller!)
    const hideStaticJuragan = Boolean(state.mobileCartMode && state.propertyStage === 0);
    this.juraganRig.group.visible = !hideStaticJuragan;
    if (juraganSlot && !hideStaticJuragan) {
      this.juraganRig.group.position.copy(juraganSlot);
      this.juraganRig.group.rotation.y = 0;
    }

    // 2. Story NPC visibility & stage-aware surface grounding (organic lifeTier progression, zero Drama slot overlap!)
    const hasDrama = state.events.some((e) => !e.resolved);
    const anyLiveDramaStaged = activeDramaDefIds.length > 0;
    const buRtStaged = activeDramaDefIds.includes('emak_arisan');
    for (const npc of this.storyNpcs) {
      if (npc.id === 'pak_harjo') {
        const px = state.propertyStage >= 2 ? -8.25 : -5.95;
        const pz = state.propertyStage >= 2 ? 2.65 : 2.15;
        npc.rig.group.position.set(px, getSurfaceHeight(px, pz, state.propertyStage), pz);
        npc.rig.group.visible = true;
        npc.beacon.visible = state.lifeTier === 0 || state.totalSalesCount < 3;
      } else if (npc.id === 'bu_rt') {
        const bx = 8.25;
        const bz = 2.65;
        npc.rig.group.position.set(bx, getSurfaceHeight(bx, bz, state.propertyStage), bz);
        npc.rig.group.visible =
          (state.lifeTier >= 1 || state.propertyStage >= 1 || state.totalSalesCount >= 2) && !buRtStaged;
        npc.beacon.visible = state.lifeTier === 1 || state.lifeTier >= 3;
      } else if (npc.id === 'bang_tigor') {
        const tx = -12.2;
        const tz = 4.35;
        npc.rig.group.position.set(tx, getSurfaceHeight(tx, tz, state.propertyStage), tz);
        npc.rig.group.visible = hasDrama && !anyLiveDramaStaged;
        npc.beacon.visible = hasDrama && !anyLiveDramaStaged;
      } else if (npc.id === 'mbak_rara') {
        const rx = 12.2;
        const rz = 4.35;
        npc.rig.group.position.set(rx, getSurfaceHeight(rx, rz, state.propertyStage), rz);
        npc.rig.group.visible = state.lifeTier >= 2 || state.propertyStage >= 2;
        npc.beacon.visible = state.lifeTier === 2;
      }
    }

    // 3. Rebuild Realistic 3D Crew standing behind assigned stalls with active serve_cook animation!
    for (const c of this.crewActors) c.animator.dispose();
    this.crewActors.length = 0;
    disposeGroupChildren(this.crewGroup);

    let idx = 0;
    for (const [stallId, pos] of crewSlots.entries()) {
      const st = state.stalls[stallId];
      if (!st?.unlocked || !st.partnerId) continue;
      const pDef = PARTNERS.find((p) => p.id === st.partnerId);
      if (!pDef) continue;
      const headwears: HeadwearKind[] = ['cap', 'hijab', 'bun', 'short'];
      const hw = headwears[idx % headwears.length];
      const crewRig = this.humanLib.buildHumanRig(
        {
          shirtColor: pDef.shirtColor,
          pantsColor: '#1E293B',
          skinColor: SKIN_PALETTE[idx % SKIN_PALETTE.length],
          headwear: hw,
          headwearColor: hw === 'hijab' ? '#0F766E' : pDef.shirtColor,
          hasApron: true,
        },
        this.mats,
      );
      crewRig.group.position.copy(pos);
      crewRig.group.rotation.y = 0;
      attachCarriedProp(crewRig, stallId === 'bakso' ? 'ladle' : stallId === 'warkop' ? 'cup' : null, this.mats);
      const animator = this.humanLib.createAnimator(crewRig, 'serve_cook', idx * 0.65);
      this.crewGroup.add(crewRig.group);
      this.crewActors.push({
        stallId,
        rig: crewRig,
        animator,
        handoverTimer: 0,
        walkInTimer: 0,
        homePos: pos.clone(),
        seed: idx * 2.3,
      });
      idx++;
    }

    // 4. Rebuild Relaxed Seated Diners at Gerobak bench / Warung Tenda / Warkop & Bakso terrace tables!
    for (const d of this.dinerActors) d.animator.dispose();
    this.dinerActors.length = 0;
    disposeGroupChildren(this.dinerGroup);

    if (dinerSeats && dinerSeats.length > 0) {
      const dinerStyles: { appearance: HumanAppearance; prop: CarriedPropKind }[] = [
        {
          appearance: {
            shirtColor: '#2A9D8F',
            pantsColor: '#1E293B',
            skinColor: '#ECC09E',
            headwear: 'short',
            headwearColor: '#1F1B1C',
          },
          prop: 'cup',
        },
        {
          appearance: {
            shirtColor: '#E76F51',
            pantsColor: '#334155',
            skinColor: '#F1C7A5',
            headwear: 'hijab',
            headwearColor: '#B45309',
          },
          prop: 'cup',
        },
        {
          appearance: {
            shirtColor: '#2563EB',
            pantsColor: '#27272A',
            skinColor: '#DFAC86',
            headwear: 'cap',
            headwearColor: '#1E293B',
          },
          prop: 'bowl',
        },
        {
          appearance: {
            shirtColor: '#7C3AED',
            pantsColor: '#374151',
            skinColor: '#CE966F',
            headwear: 'ponytail',
            headwearColor: '#2E2320',
          },
          prop: 'bowl',
        },
      ];

      // Seat up to 3 diners depending on available terrace seats so tables look naturally lively (not overcrowded)
      const seatLimit = Math.min(dinerSeats.length, state.propertyStage >= 2 ? 3 : 2);
      for (let i = 0; i < seatLimit; i++) {
        const seat = dinerSeats[i];
        const st = dinerStyles[i % dinerStyles.length];
        const rig = this.humanLib.buildHumanRig(st.appearance, this.mats);
        rig.group.position.copy(seat.pos);
        rig.group.rotation.y = seat.rotY;
        attachCarriedProp(rig, st.prop, this.mats);
        const animator = this.humanLib.createAnimator(rig, 'eat_drink', i * 0.9);
        this.dinerGroup.add(rig.group);
        this.dinerActors.push({ rig, animator });
      }
    }
  }

  /**
   * Synchronizes realistic 2-segment queued customer rigs with `state.activeOrders`!
   * Customers walk calmly with AnimationMixer crossFadeTo(), carry food/cups while being served,
   * bargain/react impatiently, and wear diverse Nusantara casual looks.
   */
  public syncActiveOrders(
    orders: ActiveCustomerOrder[],
    queueAnchors: THREE.Vector3[],
    options?: {
      mobileCartPos?: THREE.Vector3 | null;
      residentOrderIds?: ReadonlySet<string>;
    },
  ) {
    const activeIds = this.activeOrderIdsScratch;
    activeIds.clear();
    const residentIds = options?.residentOrderIds;
    for (let i = 0; i < orders.length; i++) {
      if (!residentIds?.has(orders[i].id)) {
        activeIds.add(orders[i].id);
      }
    }

    const shirtColors = ['#E76F51', '#2A9D8F', '#2563EB', '#7C3AED', '#DB2777', '#D97706'];
    const headwearOptions: HeadwearKind[] = ['short', 'hijab', 'cap', 'ponytail', 'bun', 'short'];

    let queueChanged = false;
    // Remove finished / departed customers cleanly (zero GPU leak!)
    for (const [id, slot] of this.queueActors.entries()) {
      if (!activeIds.has(id)) {
        slot.animator.dispose();
        disposeGroupChildren(slot.rig.group);
        this.queueGroup.remove(slot.rig.group);
        this.queueActors.delete(id);
        queueChanged = true;
      }
    }

    const cartPos = options?.mobileCartPos ?? null;
    for (let oi = 0; oi < orders.length; oi++) {
      const ord = orders[oi];
      if (residentIds?.has(ord.id)) continue;

      let anchorX: number;
      let anchorY: number;
      let anchorZ: number;
      if (cartPos) {
        const ang = ((ord.slotIndex % 4) - 1.5) * 0.72;
        anchorX = cartPos.x + Math.sin(ang) * 1.75;
        anchorZ = cartPos.z + Math.cos(ang) * 1.75;
        anchorY = getSurfaceHeight(anchorX, anchorZ, this.currentPropertyStage);
      } else {
        const anchor = queueAnchors[ord.slotIndex % Math.max(1, queueAnchors.length)];
        anchorX = anchor ? anchor.x : 1.5;
        anchorY = anchor ? anchor.y : SPATIAL.plazaSurfaceY;
        anchorZ = anchor ? anchor.z : 2.5;
      }
      let slot = this.queueActors.get(ord.id);
      if (!slot) {
        queueChanged = true;
        const seed = ord.slotIndex + ord.customerName.length;
        const hw = headwearOptions[seed % headwearOptions.length];
        const rig = this.humanLib.buildHumanRig(
          {
            shirtColor: shirtColors[ord.slotIndex % shirtColors.length],
            pantsColor: PANTS_PALETTE[seed % PANTS_PALETTE.length],
            skinColor: SKIN_PALETTE[seed % SKIN_PALETTE.length],
            headwear: hw,
            headwearColor:
              hw === 'hijab' ? HIJAB_PALETTE[seed % HIJAB_PALETTE.length] : HAIR_PALETTE[seed % HAIR_PALETTE.length],
            hasShoulderBag: seed % 4 === 1,
            hasGlasses: seed % 5 === 2,
          },
          this.mats,
        );

        const hitbox = new THREE.Mesh(this.mats.cyl(0.64, 0.64, 2.15, 8), this.sharedHitboxMat);
        hitbox.position.y = 1.08;
        rig.group.add(hitbox);

        // Spawn calmly nearby (around cart in mobile mode, or north sidewalk in stationary mode)
        const startX = anchorX + (ord.slotIndex % 2 === 0 ? -2.8 : 2.8);
        const startZ = cartPos ? anchorZ + (ord.slotIndex % 2 === 0 ? 1.8 : -1.8) : SPATIAL.northSidewalkZ;
        const startY = getSurfaceHeight(startX, startZ, this.currentPropertyStage);
        const startPos = new THREE.Vector3(startX, startY, startZ);
        rig.group.position.copy(startPos);
        const initRotY = Math.atan2(anchorX - startPos.x, anchorZ - startPos.z);
        rig.group.rotation.y = initRotY;
        const animator = this.humanLib.createAnimator(rig, 'walk', ord.slotIndex * 0.35);
        this.queueGroup.add(rig.group);

        slot = {
          orderId: ord.id,
          stallId: ord.stallId,
          rig,
          animator,
          ringColorHex: '#16A34A',
          hitbox,
          curPos: startPos,
          targetPos: new THREE.Vector3(anchorX, anchorY, anchorZ),
          rotY: initRotY,
          isWalking: true,
          ordStatus: ord.status,
          patienceRatio: 1,
          happyReactTimer: 0,
          seed: seed * 1.37,
        };
        this.queueActors.set(ord.id, slot);
      } else {
        slot.targetPos.set(anchorX, anchorY, anchorZ);
      }

      const pct = ord.patienceLeft / Math.max(1, ord.maxPatience);
      slot.ordStatus = ord.status;
      slot.patienceRatio = pct;

      // Attach carried cup/bowl/bag when order is being served!
      if (ord.status === 'serving') {
        attachCarriedProp(slot.rig, propForStall(ord.stallId), this.mats);
      }

      slot.ringColorHex =
        ord.status === 'serving'
          ? '#F59E0B'
          : ord.status === 'bargaining'
            ? '#38BDF8'
            : pct < 0.3
              ? '#EF4444'
              : '#16A34A';

      if (!slot.hitbox.userData.pick) {
        slot.hitbox.userData.pick = {
          kind: 'order',
          id: ord.id,
          label: `${ord.emoji} ${ord.customerName} pesan ${ord.qty}x ${ord.productName}`,
          sublabel:
            ord.status === 'serving'
              ? 'Sedang diracik...'
              : ord.status === 'bargaining'
                ? 'Menawar harga — KLIK atau [E] layani!'
                : 'KLIK UNTUK MELAYANI & DAPAT UANG!',
        } satisfies Interactive3DPick;
      } else {
        const pick = slot.hitbox.userData.pick as Interactive3DPick;
        pick.sublabel =
          ord.status === 'serving'
            ? 'Sedang diracik...'
            : ord.status === 'bargaining'
              ? 'Menawar harga — KLIK atau [E] layani!'
              : 'KLIK UNTUK MELAYANI & DAPAT UANG!';
      }
    }

    if (queueChanged) {
      this.queueHitboxes.length = 0;
      for (const s of this.queueActors.values()) {
        this.queueHitboxes.push(s.hitbox);
      }
      this.pickablesDirty = true;
    }
  }

  public getOrderPosition(orderId: string, out: THREE.Vector3): THREE.Vector3 | null {
    const slot = this.queueActors.get(orderId);
    if (!slot) return null;
    out.copy(slot.curPos);
    return out;
  }

  public getOrderHeadPosition(orderId: string, out = this.scratchVec3): THREE.Vector3 | null {
    const slot = this.queueActors.get(orderId);
    if (!slot) return null;
    out.set(slot.curPos.x, slot.curPos.y + 1.98, slot.curPos.z);
    return out;
  }

  private copyInstancedFromWasm(inst: THREE.InstancedMesh, ptr: number, len: number) {
    const src = this.wasmMem.f32(ptr, len);
    (inst.instanceMatrix.array as Float32Array).set(src);
    inst.instanceMatrix.needsUpdate = true;
  }

  private syncWorldSimFromWasm(trafficLight?: TrafficLightSystem, elapsed = 0) {
    const sim = this.worldSim;
    if (this.coinsMesh && sim.take_coins_dirty()) {
      this.copyInstancedFromWasm(this.coinsMesh, sim.coins_ptr(), sim.coins_len());
    }

    const veh = this.wasmMem.f32(sim.vehicles_ptr(), sim.vehicles_len());
    let carWIdx = 0;
    let scoWIdx = 0;
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const base = i * 9;
      const vx = veh[base];
      const vy = veh[base + 1];
      const wheelRot = veh[base + 3];
      const vz = veh[base + 8] || v.laneZ;
      v.group.position.x = vx;
      v.group.position.y = vy;
      v.group.position.z = vz;

      const rotY = v.dir === 1 ? 0 : Math.PI;
      this.scratchEuler.set(0, rotY, wheelRot, 'YXZ');
      this.scratchQuat.setFromEuler(this.scratchEuler);
      const targetInst = v.isMotor ? this.scooterWheelsInst : this.carWheelsInst;
      for (let wi = 0; wi < v.wheelOffsets.length; wi++) {
        const [ox, oy, oz] = v.wheelOffsets[wi];
        this.scratchVec3.set(vx + v.dir * ox, vy - SPATIAL.roadSurfaceY + oy, vz + v.dir * oz);
        this.scratchMat4.compose(this.scratchVec3, this.scratchQuat, this.scratchScale3);
        const wSlot = v.isMotor ? scoWIdx++ : carWIdx++;
        targetInst.setMatrixAt(wSlot, this.scratchMat4);
      }

      if (v.brakeMesh) {
        const wantedMat = veh[base + 4] >= 0.5 ? this.mats.matBrakelight : this.mats.matTaillight;
        if (v.brakeMesh.material !== wantedMat) {
          v.brakeMesh.material = wantedMat;
        }
      }
    }
    if (carWIdx > 0) this.carWheelsInst.instanceMatrix.needsUpdate = true;
    if (scoWIdx > 0) this.scooterWheelsInst.instanceMatrix.needsUpdate = true;

    const traf = this.wasmMem.f32(sim.traffic_ptr(), sim.traffic_len());
    this.lastWaitingCount = Math.round(traf[2]);
    this.lastCrossingCount = Math.round(traf[3]);
    this.lastStoppedVehicles = Math.round(traf[11]);
    this.lastMinVehicleGap = traf[12];
    trafficLight?.syncFromWasm(traf, elapsed);

    this.wasmMem.readVehicleBoxes(sim.vehicle_boxes_ptr(), sim.vehicle_boxes_len(), this.vehicleBoxesScratch);
  }

  private getScooterWheelGeo(): THREE.BufferGeometry {
    return this.getMergedWheelGeo('scooter', () => {
      const tGeo = new THREE.TorusGeometry(0.23, 0.068, 8, 16);
      const rGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.1, 10);
      rGeo.rotateX(Math.PI / 2);
      return [
        { geo: tGeo, color: '#27272A' },
        { geo: rGeo, color: '#CBD5E1' },
      ];
    });
  }

  private getCarWheelGeo(radius: number): THREE.BufferGeometry {
    return this.getMergedWheelGeo(`car_${radius.toFixed(2)}`, () => {
      const tire = new THREE.CylinderGeometry(radius, radius, 0.22, 14);
      tire.rotateX(Math.PI / 2);
      const rim = new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, 0.24, 10);
      rim.rotateX(Math.PI / 2);
      return [
        { geo: tire, color: '#27272A' },
        { geo: rim, color: '#CBD5E1' },
      ];
    });
  }

  private getMergedWheelGeo(
    key: string,
    builder: () => { geo: THREE.BufferGeometry; color: string }[],
  ): THREE.BufferGeometry {
    let cached = this.wheelGeoCache.get(key);
    if (cached) return cached;
    const parts = builder();
    const prepared: THREE.BufferGeometry[] = [];
    const col = new THREE.Color();
    for (const p of parts) {
      const g = p.geo;
      const pos = g.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      col.set(p.color);
      for (let i = 0; i < pos.count; i++) {
        colors[i * 3] = col.r;
        colors[i * 3 + 1] = col.g;
        colors[i * 3 + 2] = col.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      prepared.push(g);
    }
    const merged = mergeGeometries(prepared, false);
    for (const g of prepared) g.dispose();
    if (!merged) {
      throw new Error(`Failed to merge wheel geometry: ${key}`);
    }
    merged.userData.shared = true;
    this.wheelGeoCache.set(key, merged);
    return merged;
  }

  private initVehicles() {
    this.carWheelsInst = new THREE.InstancedMesh(this.getCarWheelGeo(0.3), this.wheelMat, 12);
    this.carWheelsInst.frustumCulled = false;
    this.carWheelsInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scooterWheelsInst = new THREE.InstancedMesh(this.getScooterWheelGeo(), this.wheelMat, 6);
    this.scooterWheelsInst.frustumCulled = false;
    this.scooterWheelsInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.carWheelsInst, this.scooterWheelsInst);

    // Authentic Indonesian Left-Hand Traffic (Lajur Kiri — strictly synced with SPATIAL / ROAD_GEOMETRY!):
    // Eastbound (+X, left->right) travels on NORTH half: Cars z = 9.05, Motors z = 8.25, Stop Line x = -4.25
    // Westbound (-X, right->left) travels on SOUTH half: Cars z = 10.95, Motors z = 11.82, Stop Line x = +4.25
    const configs: {
      kind: 'angkot' | 'mpv' | 'pickup' | 'ojol_motor' | 'motor';
      color: string;
      jacket?: string;
      helmet?: string;
      laneZ: number;
      dir: 1 | -1;
      startX: number;
      maxSpeed: number;
      halfLength: number;
    }[] = [
      {
        kind: 'angkot',
        color: '#0EA5E9',
        laneZ: ROAD_GEOMETRY.westboundCarZ,
        dir: -1,
        startX: 24.5,
        maxSpeed: 5.8,
        halfLength: 1.98,
      },
      {
        kind: 'mpv',
        color: '#DC2626',
        laneZ: ROAD_GEOMETRY.eastboundCarZ,
        dir: 1,
        startX: -24,
        maxSpeed: 6.4,
        halfLength: 1.86,
      },
      {
        kind: 'ojol_motor',
        color: '#16A34A',
        jacket: '#16A34A',
        helmet: '#16A34A',
        laneZ: ROAD_GEOMETRY.westboundMotorZ,
        dir: -1,
        startX: 11,
        maxSpeed: 7.4,
        halfLength: 1.02,
      },
      {
        kind: 'pickup',
        color: '#F59E0B',
        laneZ: ROAD_GEOMETRY.eastboundCarZ,
        dir: 1,
        startX: -9,
        maxSpeed: 5.9,
        halfLength: 1.92,
      },
      {
        kind: 'motor',
        color: '#E11D48',
        jacket: '#1E293B',
        helmet: '#F8FAFC',
        laneZ: ROAD_GEOMETRY.eastboundMotorZ,
        dir: 1,
        startX: -27.5,
        maxSpeed: 7.6,
        halfLength: 0.96,
      },
      {
        kind: 'motor',
        color: '#F8FAFC',
        jacket: '#2563EB',
        helmet: '#1E293B',
        laneZ: ROAD_GEOMETRY.westboundMotorZ,
        dir: -1,
        startX: 26,
        maxSpeed: 7.1,
        halfLength: 0.96,
      },
    ];

    for (let idx = 0; idx < configs.length; idx++) {
      const cfg = configs[idx];
      let g: THREE.Group;
      let brakeMesh: THREE.Mesh | null = null;
      const isMotor = cfg.kind === 'motor' || cfg.kind === 'ojol_motor';
      let wheelOffsets: [number, number, number][];

      if (isMotor) {
        const res = this.buildScooterRig(
          cfg.kind === 'ojol_motor' ? 'ojol' : 'civilian',
          cfg.color,
          cfg.jacket ?? '#1E293B',
          cfg.helmet ?? '#1E293B',
          false,
          false,
        );
        g = res.group;
        brakeMesh = res.brakeMesh;
        wheelOffsets = [
          [0.64, 0.29, 0],
          [-0.58, 0.29, 0],
        ];
      } else {
        g = new THREE.Group();
        const paint = this.createClearcoatPaint(cfg.color);

        if (cfg.kind === 'angkot') {
          const lower = new THREE.Mesh(this.mats.box(3.75, 0.78, 1.66), paint);
          lower.position.set(0, 0.68, 0);
          lower.castShadow = true;
          const stripe = new THREE.Mesh(this.mats.box(3.78, 0.16, 1.69), this.mats.solid('#FACC15', 0.4));
          stripe.position.set(0, 0.52, 0);
          const upper = new THREE.Mesh(this.mats.box(3.48, 0.82, 1.56), paint);
          upper.position.set(-0.1, 1.44, 0);
          upper.castShadow = true;
          const glassBand = new THREE.Mesh(this.mats.box(3.3, 0.56, 1.6), this.mats.matTintedGlass);
          glassBand.position.set(-0.08, 1.44, 0);
          const frontGlass = new THREE.Mesh(this.mats.box(0.18, 0.62, 1.4), this.mats.matTintedGlass);
          frontGlass.position.set(1.66, 1.42, 0);
          frontGlass.rotation.z = 0.22;
          const roofSign = new THREE.Mesh(this.mats.box(0.45, 0.22, 0.9), this.mats.solid('#FDE047', 0.35));
          roofSign.position.set(1.0, 1.94, 0);
          const bumperF = new THREE.Mesh(this.mats.box(0.16, 0.22, 1.7), this.mats.matRubber);
          bumperF.position.set(1.9, 0.38, 0);
          const bumperR = new THREE.Mesh(this.mats.box(0.14, 0.22, 1.7), this.mats.matRubber);
          bumperR.position.set(-1.9, 0.38, 0);
          const hl = new THREE.Mesh(this.mats.box(0.08, 0.16, 1.28), this.mats.matHeadlight);
          hl.position.set(1.88, 0.74, 0);
          const tl = new THREE.Mesh(this.mats.box(0.08, 0.16, 1.28), this.mats.matTaillight);
          tl.position.set(-1.88, 0.74, 0);
          brakeMesh = tl;
          // Side mirrors + Indonesian black plates
          addInstanced(g, this.mats.box(0.1, 0.14, 0.12), this.mats.matDarkMetal, [
            { pos: [1.58, 1.18, -0.88] },
            { pos: [1.58, 1.18, 0.88] },
          ]);
          const plateF = new THREE.Mesh(this.mats.box(0.04, 0.12, 0.42), this.mats.matDarkMetal);
          plateF.position.set(1.98, 0.4, 0);
          g.add(lower, stripe, upper, glassBand, frontGlass, roofSign, bumperF, bumperR, hl, tl, plateF);
        } else if (cfg.kind === 'pickup') {
          const chassis = new THREE.Mesh(this.mats.box(3.65, 0.44, 1.62), this.mats.matDarkMetal);
          chassis.position.set(0, 0.48, 0);
          const cab = new THREE.Mesh(this.mats.box(1.42, 1.32, 1.6), paint);
          cab.position.set(1.06, 1.15, 0);
          cab.castShadow = true;
          const cabGlass = new THREE.Mesh(this.mats.box(0.14, 0.56, 1.42), this.mats.matTintedGlass);
          cabGlass.position.set(1.78, 1.4, 0);
          cabGlass.rotation.z = 0.14;
          const bed = new THREE.Mesh(this.mats.box(2.12, 0.52, 1.6), this.mats.solid('#334155', 0.72));
          bed.position.set(-0.76, 0.9, 0);
          bed.castShadow = true;
          const crateA = new THREE.Mesh(this.mats.box(0.75, 0.55, 0.72), this.mats.matWood);
          crateA.position.set(-0.35, 1.24, -0.32);
          const crateB = new THREE.Mesh(this.mats.box(0.7, 0.46, 0.7), this.mats.solid('#D97706', 0.65));
          crateB.position.set(-1.18, 1.18, 0.25);
          const gallon = new THREE.Mesh(this.mats.cyl(0.22, 0.22, 0.5, 10), this.mats.matGalonBlue);
          gallon.position.set(-0.38, 1.22, 0.42);
          const hl = new THREE.Mesh(this.mats.box(0.08, 0.16, 1.24), this.mats.matHeadlight);
          hl.position.set(1.8, 0.76, 0);
          const tl = new THREE.Mesh(this.mats.box(0.08, 0.14, 1.26), this.mats.matTaillight);
          tl.position.set(-1.84, 0.7, 0);
          brakeMesh = tl;
          g.add(chassis, cab, cabGlass, bed, crateA, crateB, gallon, hl, tl);
        } else {
          const body = new THREE.Mesh(this.mats.box(3.55, 0.66, 1.62), paint);
          body.position.set(0, 0.62, 0);
          body.castShadow = true;
          const cabin = new THREE.Mesh(this.mats.box(2.05, 0.64, 1.46), paint);
          cabin.position.set(-0.22, 1.22, 0);
          cabin.castShadow = true;
          const sideGlass = new THREE.Mesh(this.mats.box(1.82, 0.46, 1.5), this.mats.matTintedGlass);
          sideGlass.position.set(-0.22, 1.22, 0);
          const frontWin = new THREE.Mesh(this.mats.box(0.14, 0.58, 1.38), this.mats.matTintedGlass);
          frontWin.position.set(0.84, 1.18, 0);
          frontWin.rotation.z = 0.45;
          const grille = new THREE.Mesh(this.mats.box(0.08, 0.24, 0.88), this.mats.matChrome);
          grille.position.set(1.78, 0.58, 0);
          const bumperF = new THREE.Mesh(this.mats.box(0.14, 0.2, 1.66), this.mats.matRubber);
          bumperF.position.set(1.8, 0.34, 0);
          const hl = new THREE.Mesh(this.mats.box(0.08, 0.16, 1.32), this.mats.matHeadlight);
          hl.position.set(1.78, 0.74, 0);
          const tl = new THREE.Mesh(this.mats.box(0.08, 0.16, 1.32), this.mats.matTaillight);
          tl.position.set(-1.78, 0.74, 0);
          brakeMesh = tl;
          addInstanced(g, this.mats.box(0.1, 0.1, 0.16), paint, [
            { pos: [0.68, 1.04, -0.84] },
            { pos: [0.68, 1.04, 0.84] },
          ]);
          g.add(body, cabin, sideGlass, frontWin, grille, bumperF, hl, tl);
        }

        wheelOffsets = [
          [-1.12, 0.3, -0.8],
          [1.12, 0.3, -0.8],
          [-1.12, 0.3, 0.8],
          [1.12, 0.3, 0.8],
        ];
      }

      if (brakeMesh) brakeMesh.userData.dynamic = true;
      batchStaticGroup(g, `batch_veh_${idx}`);
      g.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.castShadow) {
          this.shadowCasters.push(obj);
        }
      });

      g.position.set(cfg.startX, SPATIAL.roadSurfaceY, cfg.laneZ);
      g.rotation.y = cfg.dir === 1 ? 0 : Math.PI;
      this.group.add(g);
      this.vehicles.push({
        group: g,
        brakeMesh,
        isMotor,
        laneZ: cfg.laneZ,
        dir: cfg.dir,
        wheelOffsets,
      });
    }
    this.syncWorldSimFromWasm(undefined, 0);
  }

  /**
   * Interactive Rush Order (Ojol / VIP) — ALWAYS parks cleanly in the painted
   * `OJOL DROP-OFF` asphalt bay (`x = -7.6, z = 7.42, y = 0.08`) with lowered foot & kickstand!
   * Zero oversized ground ring; registered as a 2D AABB parked obstacle in Rust WorldSim!
   */
  private initRushOrderActor(): ActiveRushOrder {
    const g = new THREE.Group();
    g.name = 'interactive_rush_order';

    const ojolBuilt = this.buildScooterRig('ojol', '#16A34A', '#16A34A', '#16A34A', true);
    this.ojolActorModel = ojolBuilt.group;
    this.ojolActorModel.rotation.y = 0.04; // Parked parallel inside north drop-off bay facing +X
    g.add(this.ojolActorModel);

    const vipBuilt = this.buildScooterRig('vip', '#F59E0B', '#D97706', '#EAB308', true);
    this.vipActorModel = vipBuilt.group;
    this.vipActorModel.rotation.y = 0.04;
    this.vipActorModel.visible = false;
    g.add(this.vipActorModel);

    const beacon = new THREE.Mesh(this.sharedBeaconGeo, this.sharedBeaconMat);
    beacon.scale.set(1.35, 1.35, 1.35);
    beacon.position.y = 2.65;

    const hitbox = new THREE.Mesh(this.mats.cyl(1.25, 1.25, 3.1, 10), this.sharedHitboxMat);
    hitbox.position.y = 1.55;
    hitbox.userData.pick = {
      kind: 'ojol',
      id: 'rush_order',
      label: '🛵 Order Kilat Ojol!',
      sublabel: 'KLIK SEKARANG untuk bonus tunai + Kombo!',
    } satisfies Interactive3DPick;
    this.rushHitbox = hitbox;
    this.interactivePicks.push(hitbox);

    g.add(beacon, hitbox);
    const pos = new THREE.Vector3(SPATIAL.ojolBayX, SPATIAL.roadSurfaceY, SPATIAL.ojolBayZ);
    g.position.copy(pos);
    g.visible = false;
    this.group.add(g);

    return {
      kind: 'ojol',
      group: g,
      beacon,
      active: false,
      timer: 0,
      cooldown: 0.25,
      position: pos,
    };
  }

  private initParkedRoadsideScooter() {
    const built = this.buildScooterRig('civilian', '#DC2626', '#1E293B', '#E2E8F0', true, true);
    const g = built.group;
    g.name = 'parked_warung_scooter';
    g.position.set(-5.6, SPATIAL.roadSurfaceY, SPATIAL.ojolBayZ);
    g.rotation.y = 0.03;
    this.group.add(g);
  }

  public previewRushOrder(kind: 'ojol' | 'vip' = 'ojol', x: number = SPATIAL.ojolBayX) {
    const ro = this.rushOrder;
    ro.kind = kind;
    // Clamp strictly inside the painted Ojol Drop-Off bay so Ojol NEVER clips sidewalks or moving traffic!
    const safeX = THREE.MathUtils.clamp(x, SPATIAL.ojolBayX - 0.55, SPATIAL.ojolBayX + 0.55);
    ro.position.set(safeX, SPATIAL.roadSurfaceY, SPATIAL.ojolBayZ);
    ro.group.position.copy(ro.position);
    this.ojolActorModel.visible = kind === 'ojol';
    this.vipActorModel.visible = kind === 'vip';
    this.rushHitbox.userData.pick = {
      kind,
      id: 'rush_order',
      label: kind === 'vip' ? '🌟 VIP Food Vlogger Datang!' : '🛵 Order Kilat Ojol!',
      sublabel: kind === 'vip' ? 'KLIK SEKARANG — Bonus VIP + Reputasi!' : 'KLIK SEKARANG untuk bonus tunai + Kombo!',
    } satisfies Interactive3DPick;
    ro.active = true;
    ro.timer = 60;
    ro.group.visible = true;
    this.worldSim.set_parked_obstacle(0, true, safeX, SPATIAL.ojolBayZ, 1.05, 0.42);
  }

  public triggerCrewWalkIn(stallId?: string) {
    for (const crew of this.crewActors) {
      if (stallId && crew.stallId !== stallId) continue;
      crew.walkInTimer = 1.6;
      crew.rig.group.position.set(crew.homePos.x - 1.15, crew.homePos.y, crew.homePos.z);
      crew.rig.group.rotation.y = Math.PI / 2;
      crew.animator.setState('walk', 0.16);
    }
  }

  /**
   * Deterministically stages realistic Indonesian Left-Hand Traffic scenarios for visual QA:
   * - 'ped_crossing': APILL RED for vehicles / GREEN for pedestrians, cars stopped cleanly behind x = ±4.25
   * - 'veh_green': APILL GREEN for vehicles / RED for pedestrians, pedestrians patiently waiting behind yellow curbs
   */
  public setupRoadQaScenario(mode: 'ped_crossing' | 'veh_green', trafficLight: TrafficLightSystem) {
    this.worldSim.setup_qa_scenario(mode === 'ped_crossing' ? 0 : 1);
    this.syncWorldSimFromWasm(trafficLight, 0);
  }

  public setShadowsEnabled(enabled: boolean) {
    for (const obj of this.shadowCasters) obj.castShadow = enabled;
  }

  public spawnCoinBurst(worldPos: THREE.Vector3, count = 14) {
    this.worldSim.spawn_coin_burst(worldPos.x, worldPos.y, worldPos.z, count);
    if (this.worldSim.take_coins_dirty()) {
      this.copyInstancedFromWasm(this.coinsMesh, this.worldSim.coins_ptr(), this.worldSim.coins_len());
    }
  }

  public claimRushOrder(): 'ojol' | 'vip' | null {
    if (!this.rushOrder.active) return null;
    const kind = this.rushOrder.kind;
    this.spawnCoinBurst(this.rushOrder.position, 22);
    this.notifyOrderServed();
    this.rushOrder.active = false;
    this.rushOrder.group.visible = false;
    this.rushOrder.cooldown = 16 + Math.random() * 8;
    this.worldSim.set_parked_obstacle(0, false, 0, 0, 1, 0.4);
    return kind;
  }

  public update(
    dt: number,
    elapsed: number,
    _trafficSpeedMult: number,
    lifeTier: number,
    hasStock: boolean,
    trafficLight: TrafficLightSystem,
    mascotCat?: THREE.Group,
    grosirTruckParked = false,
  ) {
    const clampedDt = Math.min(dt, 0.08);

    // 1. Animate Si Juragan (active player seller behind counter!) & Hired Crew
    const hasActiveOrders = this.queueActors.size > 0;
    if (this.juraganHandoverTimer > 0) {
      this.juraganHandoverTimer -= clampedDt;
      if (this.juraganHandoverTimer <= 0) {
        this.juraganAnimator.setState(hasActiveOrders || hasStock ? 'serve_cook' : 'idle', 0.25);
      }
    } else {
      this.juraganAnimator.setState(hasActiveOrders || hasStock ? 'serve_cook' : 'idle', 0.35);
    }
    this.juraganAnimator.update(clampedDt);

    for (const crew of this.crewActors) {
      if (crew.walkInTimer > 0) {
        crew.walkInTimer -= clampedDt;
        const t = Math.max(0, Math.min(1, 1 - crew.walkInTimer / 1.6));
        if (t < 0.72) {
          const p = t / 0.72;
          crew.rig.group.position.x = THREE.MathUtils.lerp(crew.homePos.x - 1.15, crew.homePos.x, p);
          crew.rig.group.rotation.y = Math.PI / 2;
        } else {
          crew.rig.group.position.copy(crew.homePos);
          crew.rig.group.rotation.y = lerpAngle(crew.rig.group.rotation.y, 0, Math.min(1, clampedDt * 12));
          crew.animator.setState('drama_celebrate', 0.16);
        }
        if (crew.walkInTimer <= 0) {
          crew.rig.group.position.copy(crew.homePos);
          crew.rig.group.rotation.y = 0;
          crew.animator.setState('serve_cook', 0.24);
        }
      } else if (crew.handoverTimer > 0) {
        crew.handoverTimer -= clampedDt;
        if (crew.handoverTimer <= 0) {
          crew.animator.setState('serve_cook', 0.25);
        }
      }
      crew.animator.update(clampedDt);
    }

    // 2. Throttle Seated Diners & Alternating Conversing Ambient Citizens at 30 Hz
    this.npcChatTimer += clampedDt;
    if (this.npcChatTimer >= 3.5) {
      this.npcChatTimer = 0;
      this.npcChatToggle = !this.npcChatToggle;
      if (this.ambientActors.length >= 2) {
        this.ambientActors[0].animator.setState(this.npcChatToggle ? 'chat_talk' : 'chat_listen', 0.3);
        this.ambientActors[1].animator.setState(this.npcChatToggle ? 'chat_listen' : 'chat_talk', 0.3);
      }
      if (this.ambientActors.length >= 4) {
        this.ambientActors[3].animator.setState(this.npcChatToggle ? 'chat_listen' : 'chat_talk', 0.3);
      }
    }

    this.ambientAnimAccum += clampedDt;
    const stepAmbient = this.ambientAnimAccum >= 1 / 30;
    const ambientDt = this.ambientAnimAccum;
    if (stepAmbient) {
      this.ambientAnimAccum = 0;
      for (const d of this.dinerActors) d.animator.update(ambientDt);
      for (const a of this.ambientActors) a.animator.update(ambientDt);
    }

    // 2b. Animate Pengamen (walk in -> guitar strum -> walk off)
    if (this.pengamenActive && this.pengamenRig.group.visible) {
      const dx = this.pengamenTargetPos.x - this.pengamenCurPos.x;
      const dz = this.pengamenTargetPos.z - this.pengamenCurPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.08) {
        const step = Math.min(dist, 1.4 * clampedDt);
        this.pengamenCurPos.x += (dx / dist) * step;
        this.pengamenCurPos.z += (dz / dist) * step;
        this.pengamenCurPos.y = getSurfaceHeight(this.pengamenCurPos.x, this.pengamenCurPos.z, this.currentPropertyStage);
        this.pengamenRotY = lerpAngle(this.pengamenRotY, Math.atan2(dx, dz), Math.min(1, clampedDt * 8));
        this.pengamenAnimator.setState('walk', 0.2);
      } else if (this.pengamenDeparting) {
        this.pengamenActive = false;
        this.pengamenDeparting = false;
        this.pengamenRig.group.visible = false;
      } else {
        this.pengamenCurPos.y = this.pengamenTargetPos.y;
        this.pengamenRotY = lerpAngle(this.pengamenRotY, Math.PI, Math.min(1, clampedDt * 6));
        this.pengamenAnimator.setState('pengamen_strum', 0.25);
        this.pengamenBeacon.position.y = 2.18 + Math.sin(elapsed * 4.5) * 0.14;
        this.pengamenBeacon.rotation.y = elapsed * 2.4;
      }
      this.pengamenRig.group.position.copy(this.pengamenCurPos);
      this.pengamenRig.group.rotation.y = this.pengamenRotY;
      this.pengamenAnimator.update(clampedDt);
    }

    // 3. Animate Queued Customers via AnimationMixer crossFadeTo() + Single Instanced Ring Batch!
    let ringIdx = 0;
    let ringSig = '';
    for (const slot of this.queueActors.values()) {
      if (slot.happyReactTimer > 0) slot.happyReactTimer -= clampedDt;
      const dx = slot.targetPos.x - slot.curPos.x;
      const dz = slot.targetPos.z - slot.curPos.z;
      const dist = Math.hypot(dx, dz);
      let pulse = 1.0;
      if (dist > 0.06) {
        const calmSpeed = 1.32;
        const step = Math.min(dist, calmSpeed * clampedDt);
        slot.curPos.x += (dx / dist) * step;
        slot.curPos.z += (dz / dist) * step;
        slot.curPos.y = getSurfaceHeight(slot.curPos.x, slot.curPos.z, this.currentPropertyStage);
        if (!slot.isWalking) {
          slot.isWalking = true;
          slot.animator.setState('walk', 0.22);
        }
        const desiredRot = Math.atan2(dx, dz);
        slot.rotY = lerpAngle(slot.rotY, desiredRot, Math.min(1, clampedDt * 8.5));
      } else {
        if (slot.isWalking) {
          slot.isWalking = false;
        }
        if (slot.happyReactTimer <= 0) {
          const wantedState =
            slot.ordStatus === 'serving'
              ? 'handover'
              : slot.ordStatus === 'bargaining'
                ? 'bargain_talk'
                : slot.patienceRatio < 0.35
                  ? 'annoyed_impatient'
                  : 'idle';
          slot.animator.setState(wantedState, 0.24);
        }
        slot.curPos.y = slot.targetPos.y;
        slot.rotY = lerpAngle(slot.rotY, Math.PI, Math.min(1, clampedDt * 6.5));
        pulse = 1 + Math.sin(elapsed * 4.8 + slot.seed) * 0.09;
      }

      slot.rig.group.position.copy(slot.curPos);
      slot.rig.group.rotation.y = slot.rotY;
      slot.animator.update(clampedDt);

      if (ringIdx < 8) {
        this.scratchVec3.set(slot.curPos.x, slot.curPos.y + 0.04, slot.curPos.z);
        this.scratchEuler.set(-Math.PI / 2, 0, 0, 'XYZ');
        this.scratchQuat.setFromEuler(this.scratchEuler);
        this.scratchScale3.set(pulse, pulse, 1);
        this.scratchMat4.compose(this.scratchVec3, this.scratchQuat, this.scratchScale3);
        this.scratchScale3.set(1, 1, 1);
        this.queueRingsInst.setMatrixAt(ringIdx, this.scratchMat4);
        this.scratchColor.set(slot.ringColorHex);
        this.queueRingsInst.setColorAt(ringIdx, this.scratchColor);
        ringSig += slot.ringColorHex;
        ringIdx++;
      }
    }
    this.queueRingsInst.count = ringIdx;
    if (ringIdx > 0) {
      this.queueRingsInst.instanceMatrix.needsUpdate = true;
      if (ringSig !== this.lastQueueRingSig) {
        this.lastQueueRingSig = ringSig;
        if (this.queueRingsInst.instanceColor) this.queueRingsInst.instanceColor.needsUpdate = true;
      }
    }

    // 4. Story NPCs natural breathing idle + beacon float
    for (const npc of this.storyNpcs) {
      if (!npc.rig.group.visible) continue;
      if (stepAmbient) npc.animator.update(ambientDt);
      if (npc.beacon.visible) {
        npc.beacon.position.y = 2.18 + Math.sin(elapsed * 4.2 + npc.seed) * 0.14;
        npc.beacon.rotation.y = elapsed * 2.2;
      }
    }

    // 5-7 & 9: Sync parked Ojol/Grosir obstacles into Rust WASM, then step 2D AABB traffic & pedestrians!
    const ro = this.rushOrder;
    this.worldSim.set_parked_obstacle(0, ro.active, ro.position.x, SPATIAL.ojolBayZ, 1.05, 0.42);
    this.worldSim.set_parked_obstacle(1, grosirTruckParked, SPATIAL.grosirBayX, SPATIAL.grosirBayZ, 1.92, 0.78);
    this.worldSim.step(clampedDt, elapsed);
    this.syncWorldSimFromWasm(trafficLight, elapsed);

    // 8. Rush Order (Ojol/VIP parked cleanly inside painted Ojol Drop-Off Bay!)
    if (ro.active) {
      ro.timer -= clampedDt;
      ro.beacon.position.y = 2.68 + Math.sin(elapsed * 5.0) * 0.18;
      ro.beacon.rotation.y = elapsed * 2.8;
      const idleY = Math.sin(elapsed * 22) * 0.008;
      this.ojolActorModel.position.y = idleY;
      this.vipActorModel.position.y = idleY;
      if (ro.timer <= 0) {
        ro.active = false;
        ro.group.visible = false;
        ro.cooldown = lifeTier >= 1 ? 12 : 22;
        this.worldSim.set_parked_obstacle(0, false, 0, 0, 1, 0.4);
      }
    } else if (hasStock && this.rushOrdersEnabled) {
      ro.cooldown -= clampedDt;
      if (ro.cooldown <= 0) {
        const isVip = lifeTier >= 1 && Math.random() < 0.28;
        this.previewRushOrder(isVip ? 'vip' : 'ojol', SPATIAL.ojolBayX + (Math.random() - 0.5) * 0.4);
        ro.timer = 26;
      }
    }

    // 10. Mascot Kucing Oren subtle playful tail wag & idle breath
    if (mascotCat && mascotCat.visible) {
      this.catAngle += clampedDt * 3.8;
      const tail = mascotCat.getObjectByName('cat_tail');
      if (tail) tail.rotation.z = Math.sin(this.catAngle) * 0.42;
      mascotCat.position.y = 0.14 + Math.abs(Math.sin(this.catAngle * 0.5)) * 0.03;
    }
  }

  public dispose() {
    this.worldSim.free();
    this.juraganAnimator.dispose();
    for (const s of this.queueActors.values()) s.animator.dispose();
    for (const c of this.crewActors) c.animator.dispose();
    for (const d of this.dinerActors) d.animator.dispose();
    for (const a of this.ambientActors) a.animator.dispose();
    for (const r of this.residentActors.values()) r.animator.dispose();
    this.residentActors.clear();
    this.residentHitboxes.length = 0;
    for (const n of this.storyNpcs) n.animator.dispose();
    this.pengamenAnimator?.dispose();

    disposeGroupChildren(this.group);
    this.humanLib.dispose();
    for (const m of this.vehiclePaintMats.values()) m.dispose();
    this.vehiclePaintMats.clear();
    this.sharedBeaconGeo.dispose();
    this.sharedHitboxMat.dispose();
    this.sharedBeaconMat.dispose();
    this.wheelMat.dispose();
    this.queueRingMat.dispose();
    this.queueRingsInst.geometry.dispose();
    for (const g of this.wheelGeoCache.values()) g.dispose();
    this.wheelGeoCache.clear();
    this.coinsMesh.geometry.dispose();
    (this.coinsMesh.material as THREE.Material).dispose();
    this.group.parent?.remove(this.group);
  }
}
