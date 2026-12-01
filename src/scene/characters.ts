import * as THREE from 'three';
import { PARTNERS } from '../game/catalog';
import type { ActiveCustomerOrder, GameState, Interactive3DPick } from '../game/types';
import {
  attachCarriedProp,
  computeWalkPose,
  HumanRigLibrary,
  type ArticulatedHumanRig,
  type CarriedPropKind,
  type HeadwearKind,
  type HumanAnimator,
  type HumanAppearance,
  type WalkPose,
} from './humanRig';
import { addInstanced, disposeGroupChildren, type MaterialLibrary } from './materials';
import { ROAD_GEOMETRY, type TrafficLightSystem } from './trafficLight';
import { computeObstacleAvoidance, getSurfaceHeight, SPATIAL } from './world/SpatialLayout';

type PedestrianState = 'sidewalk' | 'approaching_curb' | 'waiting_curb' | 'crossing';

interface Pedestrian {
  x: number;
  z: number;
  rotY: number;
  side: 'north' | 'south';
  state: PedestrianState;
  targetX: number;
  targetZ: number;
  crossSlotX: number;
  walkSpeed: number;
  currentSpeed: number;
  walkPhase: number;
  walkBlend: number;
  pauseTimer: number;
  seed: number;
}

interface Vehicle {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  brakeMesh: THREE.Mesh | null;
  wheelRadius: number;
  halfLength: number;
  isMotor: boolean;
  laneZ: number;
  dir: 1 | -1;
  maxSpeed: number;
  currentSpeed: number;
  bobPhase: number;
}

interface CoinParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  rotY: number;
}

export interface ActiveRushOrder {
  kind: 'ojol' | 'vip';
  group: THREE.Group;
  ring: THREE.Mesh;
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
  ring: THREE.Mesh;
  hitbox: THREE.Mesh;
  curPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  rotY: number;
  isWalking: boolean;
  seed: number;
}

interface StoryNpcRig {
  id: 'pak_harjo' | 'bu_rt' | 'bang_tigor' | 'mbak_rara';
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
  seed: number;
}

interface AmbientCitizen {
  rig: ArticulatedHumanRig;
  animator: HumanAnimator;
}

const PED_COUNT = 12;
const ROAD_HALF_LEN = 48;
const ROAD_TOTAL_LEN = ROAD_HALF_LEN * 2;
const CROSSWALK_SLOTS_X = [-1.45, -0.5, 0.5, 1.45];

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

  // 11 InstancedMesh layers for ALL 12 realistic 2-segment pedestrians (elbows, knees, glossy eyes, sneakers, hair & hijabs!)
  private pedestrians: Pedestrian[] = [];
  private pedTorsoInst!: THREE.InstancedMesh;
  private pedPelvisInst!: THREE.InstancedMesh;
  private pedHeadInst!: THREE.InstancedMesh;
  private pedFaceInst!: THREE.InstancedMesh;
  private pedHairShortInst!: THREE.InstancedMesh;
  private pedHairHijabInst!: THREE.InstancedMesh;
  private pedUpperArmInst!: THREE.InstancedMesh;
  private pedForearmInst!: THREE.InstancedMesh;
  private pedThighInst!: THREE.InstancedMesh;
  private pedShinInst!: THREE.InstancedMesh;
  private pedShoeInst!: THREE.InstancedMesh;

  private queueGroup = new THREE.Group();
  private queueActors = new Map<string, QueuedActorSlot>();
  private queueHitboxes: THREE.Object3D[] = [];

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

  private npcGroup = new THREE.Group();
  private storyNpcs: StoryNpcRig[] = [];

  private rushHitbox!: THREE.Mesh;
  private ojolActorModel!: THREE.Group;
  private vipActorModel!: THREE.Group;

  private vehicles: Vehicle[] = [];
  private vehiclePaintMats: THREE.MeshPhysicalMaterial[] = [];
  private shadowCasters: THREE.Object3D[] = [];
  private coinsMesh: THREE.InstancedMesh;
  private coins: CoinParticle[] = [];
  private dummy = new THREE.Object3D();
  private catAngle = 0;
  private currentPropertyStage = 0;

  // Reusable zero-allocation scratch math for instanced hierarchical limbs & avoidance
  private mRoot = new THREE.Matrix4();
  private mPelvis = new THREE.Matrix4();
  private mTorso = new THREE.Matrix4();
  private mHead = new THREE.Matrix4();
  private mJoint = new THREE.Matrix4();
  private mChild = new THREE.Matrix4();
  private mFoot = new THREE.Matrix4();
  private mTemp = new THREE.Matrix4();
  private vPos = new THREE.Vector3();
  private vOne = new THREE.Vector3(1, 1, 1);
  private qRot = new THREE.Quaternion();
  private euler = new THREE.Euler();
  private avoidVec = new THREE.Vector2();
  private scratchPose: WalkPose = {
    pelvisY: 0,
    torsoTwistY: 0,
    torsoTiltZ: 0,
    torsoPitchX: 0,
    lHipX: 0,
    lKneeX: 0,
    rHipX: 0,
    rKneeX: 0,
    lShoulderX: 0,
    lElbowX: 0,
    rShoulderX: 0,
    rElbowX: 0,
  };

  // Shared cached geometries & materials owned by DistrictCharacters
  private sharedBeaconGeo: THREE.OctahedronGeometry;
  private sharedHitboxMat: THREE.MeshBasicMaterial;
  private sharedBeaconMat: THREE.MeshStandardMaterial;

  // Live traffic/crosswalk telemetry for QA inspection
  private lastWaitingCount = 0;
  private lastCrossingCount = 0;
  private lastStoppedVehicles = 0;
  private lastMinVehicleGap = 99;

  constructor(scene: THREE.Scene, mats: MaterialLibrary) {
    this.mats = mats;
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

    this.queueGroup.name = 'active_customer_queue';
    this.crewGroup.name = 'hired_crew_actors';
    this.dinerGroup.name = 'seated_diners';
    this.ambientGroup.name = 'ambient_district_citizens';
    this.npcGroup.name = 'story_npcs';
    this.group.add(this.queueGroup, this.crewGroup, this.dinerGroup, this.ambientGroup, this.npcGroup);

    this.initJuraganSeller();
    this.initPedestrianCrowd();
    this.initVehicles();
    this.rushOrder = this.initRushOrderActor();
    this.initStoryNpcs();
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
    for (let i = 0; i < coinCount; i++) {
      this.coins.push({
        active: false,
        pos: new THREE.Vector3(0, -100, 0),
        vel: new THREE.Vector3(),
        age: 0,
        life: 1,
        rotY: 0,
      });
      this.dummy.position.set(0, -100, 0);
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.coinsMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.coinsMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.coinsMesh);
  }

  public getHumanLib(): HumanRigLibrary {
    return this.humanLib;
  }

  public getAllPickables(): THREE.Object3D[] {
    return [...this.interactivePicks, ...this.queueHitboxes];
  }

  public getRoadMetrics() {
    return {
      waitingCount: this.lastWaitingCount,
      crossingCount: this.lastCrossingCount,
      stoppedVehicles: this.lastStoppedVehicles,
      minVehicleGap: Number(this.lastMinVehicleGap.toFixed(2)),
    };
  }

  private createClearcoatPaint(color: string): THREE.MeshPhysicalMaterial {
    const m = new THREE.MeshPhysicalMaterial({
      color,
      roughness: 0.24,
      metalness: 0.28,
      clearcoat: 0.92,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.45,
    });
    m.userData.shared = true;
    this.vehiclePaintMats.push(m);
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
  public notifyOrderServed(stallId?: string) {
    this.juraganHandoverTimer = 1.45;
    this.juraganAnimator.setState('handover', 0.18);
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
      // Taman Warga Citizens (seated squarely on SW backed wooden park bench + standing by fountain!)
      {
        pos: [32.72, 0.22, -6.72],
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
      const animator = this.humanLib.createAnimator(rig, sp.anim, i * 0.75);
      this.ambientGroup.add(rig.group);
      this.ambientActors.push({ rig, animator });
    }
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
  ): { group: THREE.Group; wheels: THREE.Object3D[]; brakeMesh: THREE.Mesh } {
    const g = new THREE.Group();
    const paintMat = this.createClearcoatPaint(bodyColor);
    const jacketMat = this.mats.solid(jacketColor, 0.68);
    const helmetMat = this.createClearcoatPaint(helmetColor);
    const visorMat = this.mats.matTintedGlass;
    const seatMat = this.mats.solid('#1E242B', 0.72);
    const skinMat = this.mats.solid('#E5B590', 0.62);
    const jeansMat = this.mats.solid('#1E293B', 0.84);

    // 1. Front & Rear Rubber-Tire Wheel Assemblies
    const wheels: THREE.Object3D[] = [];
    const tireGeo = this.mats.torus(0.23, 0.068, 8, 16);
    for (const wx of [0.64, -0.58]) {
      const wGroup = new THREE.Group();
      wGroup.position.set(wx, 0.29, 0);
      const tire = new THREE.Mesh(tireGeo, this.mats.matRubber);
      tire.castShadow = true;
      const rimHub = new THREE.Mesh(this.mats.cyl(0.16, 0.16, 0.1, 10), this.mats.matChrome);
      rimHub.rotation.x = Math.PI / 2;
      wGroup.add(tire, rimHub);
      g.add(wGroup);
      wheels.push(wGroup);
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
        sub: 'Klik untuk baca cerita & misi Bab aktif',
        pos: [-3.35, 0.14, 1.65],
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
        pos: [5.4, 0.16, 4.35],
        rotY: -0.7,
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
        pos: [-7.2, 0.16, 4.55],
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
        pos: [7.1, 0.16, 4.35],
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
      this.storyNpcs.push({ id: d.id, rig, animator, beacon, seed: idx * 1.9 });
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

    // 1. Place Si Juragan behind the active Gerobak / Warung / Ruko Warkop counter!
    if (juraganSlot) {
      this.juraganRig.group.position.copy(juraganSlot);
      this.juraganRig.group.rotation.y = 0;
    }

    // 2. Story NPC visibility (avoid duplicating Bang Tigor or Bu RT when Live Drama Staging shows them!)
    const hasDrama = state.events.some((e) => !e.resolved);
    const tigorStaged = activeDramaDefIds.includes('preman_pungli');
    const buRtStaged = activeDramaDefIds.includes('emak_arisan');
    for (const npc of this.storyNpcs) {
      if (npc.id === 'pak_harjo') {
        npc.rig.group.visible = state.storyChapter <= 1 || state.storyChapter >= 4;
        npc.beacon.visible = state.storyChapter === 0 || state.storyChapter === 4;
      } else if (npc.id === 'bu_rt') {
        npc.rig.group.visible = state.storyChapter >= 1 && !buRtStaged;
        npc.beacon.visible = state.storyChapter === 1 || state.storyChapter === 5;
      } else if (npc.id === 'bang_tigor') {
        npc.rig.group.visible = hasDrama && !tigorStaged;
        npc.beacon.visible = hasDrama && !tigorStaged;
      } else if (npc.id === 'mbak_rara') {
        npc.rig.group.visible = state.storyChapter >= 3;
        npc.beacon.visible = state.storyChapter === 3;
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
          behindCounter: true,
        },
        this.mats,
      );
      crewRig.group.position.copy(pos);
      crewRig.group.rotation.y = 0;
      attachCarriedProp(crewRig, stallId === 'bakso' ? 'ladle' : stallId === 'warkop' ? 'cup' : null, this.mats);
      const animator = this.humanLib.createAnimator(crewRig, 'serve_cook', idx * 0.65);
      this.crewGroup.add(crewRig.group);
      this.crewActors.push({ stallId, rig: crewRig, animator, handoverTimer: 0, seed: idx * 2.3 });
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
        const animator = this.humanLib.createAnimator(rig, 'sit_chill', i * 0.9);
        this.dinerGroup.add(rig.group);
        this.dinerActors.push({ rig, animator });
      }
    }
  }

  /**
   * Synchronizes realistic 2-segment queued customer rigs with `state.activeOrders`!
   * Customers walk calmly with AnimationMixer crossFadeTo(), carry food/cups while being served,
   * and wear diverse Nusantara casual looks (ZERO cloned backpacks!).
   */
  public syncActiveOrders(orders: ActiveCustomerOrder[], queueAnchors: THREE.Vector3[]) {
    const activeIds = new Set(orders.map((o) => o.id));
    const shirtColors = ['#E76F51', '#2A9D8F', '#2563EB', '#7C3AED', '#DB2777', '#D97706'];
    const headwearOptions: HeadwearKind[] = ['short', 'hijab', 'cap', 'ponytail', 'bun', 'short'];

    // Remove finished / departed customers cleanly (zero GPU leak!)
    for (const [id, slot] of this.queueActors.entries()) {
      if (!activeIds.has(id)) {
        slot.animator.dispose();
        disposeGroupChildren(slot.rig.group);
        this.queueGroup.remove(slot.rig.group);
        this.queueActors.delete(id);
      }
    }

    for (const ord of orders) {
      const anchor =
        queueAnchors[ord.slotIndex % Math.max(1, queueAnchors.length)] ??
        new THREE.Vector3(0, SPATIAL.plazaSurfaceY, 4.65);
      let slot = this.queueActors.get(ord.id);
      if (!slot) {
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

        const ring = new THREE.Mesh(
          this.mats.ring(0.42, 0.6, 20),
          new THREE.MeshBasicMaterial({
            color: '#16A34A',
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.88,
          }),
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.04;
        rig.group.add(ring);

        const hitbox = new THREE.Mesh(this.mats.cyl(0.64, 0.64, 2.15, 8), this.sharedHitboxMat);
        hitbox.position.y = 1.08;
        rig.group.add(hitbox);

        // Spawn cleanly on north sidewalk so customer walks calmly up to the counter!
        const startX = anchor.x + (ord.slotIndex % 2 === 0 ? -2.4 : 2.4);
        const startZ = SPATIAL.northSidewalkZ;
        const startY = getSurfaceHeight(startX, startZ, this.currentPropertyStage);
        const startPos = new THREE.Vector3(startX, startY, startZ);
        rig.group.position.copy(startPos);
        const initRotY = Math.atan2(anchor.x - startPos.x, anchor.z - startPos.z);
        rig.group.rotation.y = initRotY;
        const animator = this.humanLib.createAnimator(rig, 'walk', ord.slotIndex * 0.35);
        this.queueGroup.add(rig.group);

        slot = {
          orderId: ord.id,
          stallId: ord.stallId,
          rig,
          animator,
          ring,
          hitbox,
          curPos: startPos,
          targetPos: anchor.clone(),
          rotY: initRotY,
          isWalking: true,
          seed: seed * 1.37,
        };
        this.queueActors.set(ord.id, slot);
      } else {
        slot.targetPos.copy(anchor);
      }

      // Attach carried cup/bowl/bag when order is being served!
      if (ord.status === 'serving') {
        attachCarriedProp(slot.rig, propForStall(ord.stallId), this.mats);
        if (!slot.isWalking) slot.animator.setState('handover', 0.22);
      }

      const ringMat = slot.ring.material as THREE.MeshBasicMaterial;
      const pct = ord.patienceLeft / Math.max(1, ord.maxPatience);
      if (ord.status === 'serving') {
        ringMat.color.set('#F59E0B');
      } else if (pct < 0.3) {
        ringMat.color.set('#EF4444');
      } else {
        ringMat.color.set('#16A34A');
      }

      slot.hitbox.userData.pick = {
        kind: 'order',
        id: ord.id,
        label: `${ord.emoji} ${ord.customerName} pesan ${ord.qty}x ${ord.productName}`,
        sublabel: ord.status === 'serving' ? 'Sedang diracik...' : 'KLIK UNTUK MELAYANI & DAPAT UANG!',
      } satisfies Interactive3DPick;
    }

    this.queueHitboxes = Array.from(this.queueActors.values()).map((s) => s.hitbox);
  }

  public getOrderHeadPosition(orderId: string): THREE.Vector3 | null {
    const slot = this.queueActors.get(orderId);
    if (!slot) return null;
    return new THREE.Vector3(slot.curPos.x, slot.curPos.y + 1.98, slot.curPos.z);
  }

  /**
   * Initializes 12 realistic 2-segment pedestrians rendered in just 11 InstancedMesh draw calls!
   * Strictly follows real pedestrian rules: sidewalks only, waits at zebra crosswalk curb on red,
   * crosses calmly ONLY when APILL pedestrian signal is GREEN and roadway is clear.
   */
  private initPedestrianCrowd() {
    const halfCount = PED_COUNT / 2;

    this.pedTorsoInst = new THREE.InstancedMesh(this.humanLib.torsoGeo, this.humanLib.matInstShirt, PED_COUNT);
    this.pedPelvisInst = new THREE.InstancedMesh(this.humanLib.pelvisGeo, this.humanLib.matInstPants, PED_COUNT);
    this.pedHeadInst = new THREE.InstancedMesh(this.humanLib.headGeo, this.humanLib.matInstSkin, PED_COUNT);
    this.pedFaceInst = new THREE.InstancedMesh(this.humanLib.faceDetailsGeo, this.humanLib.matFaceDetails, PED_COUNT);
    this.pedHairShortInst = new THREE.InstancedMesh(this.humanLib.hairGeos.short, this.humanLib.matInstHair, halfCount);
    this.pedHairHijabInst = new THREE.InstancedMesh(this.humanLib.hairGeos.hijab, this.humanLib.matInstHair, halfCount);

    this.pedUpperArmInst = new THREE.InstancedMesh(this.humanLib.upperArmGeo, this.humanLib.matInstShirt, PED_COUNT * 2);
    this.pedForearmInst = new THREE.InstancedMesh(this.humanLib.forearmHandGeo, this.humanLib.matInstSkin, PED_COUNT * 2);
    this.pedThighInst = new THREE.InstancedMesh(this.humanLib.thighGeo, this.humanLib.matInstPants, PED_COUNT * 2);
    this.pedShinInst = new THREE.InstancedMesh(this.humanLib.shinGeo, this.humanLib.matInstPants, PED_COUNT * 2);
    this.pedShoeInst = new THREE.InstancedMesh(this.humanLib.shoeGeo, this.humanLib.matShoe, PED_COUNT * 2);

    const allInst = [
      this.pedTorsoInst,
      this.pedPelvisInst,
      this.pedHeadInst,
      this.pedFaceInst,
      this.pedHairShortInst,
      this.pedHairHijabInst,
      this.pedUpperArmInst,
      this.pedForearmInst,
      this.pedThighInst,
      this.pedShinInst,
      this.pedShoeInst,
    ];
    for (const m of allInst) {
      m.frustumCulled = false;
    }
    this.pedTorsoInst.castShadow = true;
    this.pedHeadInst.castShadow = true;
    this.shadowCasters.push(this.pedTorsoInst, this.pedHeadInst);

    const cShirt = new THREE.Color();
    const cPants = new THREE.Color();
    const cSkin = new THREE.Color();
    const cHair = new THREE.Color();

    for (let i = 0; i < PED_COUNT; i++) {
      const side: 'north' | 'south' = i % 2 === 0 ? 'north' : 'south';
      const slotX = CROSSWALK_SLOTS_X[i % CROSSWALK_SLOTS_X.length];
      const wantsCrossNow = i === 2 || i === 5 || i === 8;
      const startX = wantsCrossNow
        ? slotX + (i % 2 === 0 ? -3.4 : 3.4)
        : -18 + i * 3.3;
      const baseZ = side === 'north' ? ROAD_GEOMETRY.northSidewalkZ : ROAD_GEOMETRY.southSidewalkZ;
      const startZ = baseZ + ((i % 3) - 1) * 0.16;

      const targetX = wantsCrossNow ? slotX : this.pickSidewalkX(startX);
      const targetZ = wantsCrossNow
        ? side === 'north'
          ? ROAD_GEOMETRY.northCurbWaitZ
          : ROAD_GEOMETRY.southCurbWaitZ
        : baseZ + (Math.random() - 0.5) * 0.3;

      this.pedestrians.push({
        x: startX,
        z: startZ,
        rotY: Math.atan2(targetX - startX, targetZ - startZ),
        side,
        state: wantsCrossNow ? 'approaching_curb' : 'sidewalk',
        targetX,
        targetZ,
        crossSlotX: slotX,
        walkSpeed: 1.14 + (i % 4) * 0.065,
        currentSpeed: 1.14,
        walkPhase: i * 1.27,
        walkBlend: 1,
        pauseTimer: 0,
        seed: i * 2.13,
      });

      cShirt.set(SHIRT_PALETTE[i % SHIRT_PALETTE.length]);
      cPants.set(PANTS_PALETTE[i % PANTS_PALETTE.length]);
      cSkin.set(SKIN_PALETTE[i % SKIN_PALETTE.length]);

      this.pedTorsoInst.setColorAt(i, cShirt);
      this.pedPelvisInst.setColorAt(i, cPants);
      this.pedHeadInst.setColorAt(i, cSkin);

      this.pedUpperArmInst.setColorAt(i * 2, cShirt);
      this.pedUpperArmInst.setColorAt(i * 2 + 1, cShirt);
      this.pedForearmInst.setColorAt(i * 2, cSkin);
      this.pedForearmInst.setColorAt(i * 2 + 1, cSkin);
      this.pedThighInst.setColorAt(i * 2, cPants);
      this.pedThighInst.setColorAt(i * 2 + 1, cPants);
      this.pedShinInst.setColorAt(i * 2, cPants);
      this.pedShinInst.setColorAt(i * 2 + 1, cPants);

      if (i % 2 === 0) {
        cHair.set(HAIR_PALETTE[(i >> 1) % HAIR_PALETTE.length]);
        this.pedHairShortInst.setColorAt(i >> 1, cHair);
      } else {
        cHair.set(HIJAB_PALETTE[(i >> 1) % HIJAB_PALETTE.length]);
        this.pedHairHijabInst.setColorAt(i >> 1, cHair);
      }
    }

    for (const m of [
      this.pedTorsoInst,
      this.pedPelvisInst,
      this.pedHeadInst,
      this.pedHairShortInst,
      this.pedHairHijabInst,
      this.pedUpperArmInst,
      this.pedForearmInst,
      this.pedThighInst,
      this.pedShinInst,
    ]) {
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }

    this.group.add(...allInst);
    this.syncPedestrianMatrices(0);
  }

  private pickSidewalkX(currentX: number): number {
    const candidates = [-19.5, -13.5, -8.0, -3.5, 4.2, 9.5, 15.0, 19.5];
    for (let tries = 0; tries < 5; tries++) {
      const pick = candidates[Math.floor(Math.random() * candidates.length)] + (Math.random() - 0.5) * 2.2;
      if (Math.abs(pick - currentX) > 4.0) return Math.max(-20.5, Math.min(20.5, pick));
    }
    return currentX > 0 ? -12.0 : 12.0;
  }

  private hasVehicleNearCrosswalk(marginX = 3.2): boolean {
    for (const v of this.vehicles) {
      const vx = v.group.position.x;
      if (vx + v.halfLength > -marginX && vx - v.halfLength < marginX) {
        return true;
      }
    }
    return false;
  }

  private syncPedestrianMatrices(elapsed: number) {
    const pose = this.scratchPose;
    const mRoot = this.mRoot;
    const mPelvis = this.mPelvis;
    const mTorso = this.mTorso;
    const mHead = this.mHead;
    const mJoint = this.mJoint;
    const mChild = this.mChild;
    const mFoot = this.mFoot;
    const mTemp = this.mTemp;
    const vPos = this.vPos;
    const vOne = this.vOne;
    const qRot = this.qRot;
    const euler = this.euler;

    for (let i = 0; i < this.pedestrians.length; i++) {
      const p = this.pedestrians[i];
      computeWalkPose(p.walkPhase, p.walkBlend, pose);
      const groundY = getSurfaceHeight(p.x, p.z, 0);
      const breath = Math.sin(elapsed * 2.1 + p.seed) * 0.007;

      vPos.set(p.x, groundY + pose.pelvisY, p.z);
      euler.set(0, p.rotY, 0, 'YXZ');
      qRot.setFromEuler(euler);
      mRoot.compose(vPos, qRot, vOne);

      mTemp.makeTranslation(0, 0.85, 0);
      mPelvis.multiplyMatrices(mRoot, mTemp);
      this.pedPelvisInst.setMatrixAt(i, mPelvis);

      vPos.set(0, 0.87 + breath, 0);
      euler.set(pose.torsoPitchX, pose.torsoTwistY, pose.torsoTiltZ, 'XYZ');
      qRot.setFromEuler(euler);
      mTemp.compose(vPos, qRot, vOne);
      mTorso.multiplyMatrices(mRoot, mTemp);
      this.pedTorsoInst.setMatrixAt(i, mTorso);

      vPos.set(0, 0.55, 0);
      euler.set(0, -pose.torsoTwistY * 0.65, 0, 'XYZ');
      qRot.setFromEuler(euler);
      mTemp.compose(vPos, qRot, vOne);
      mHead.multiplyMatrices(mTorso, mTemp);

      this.pedHeadInst.setMatrixAt(i, mHead);
      this.pedFaceInst.setMatrixAt(i, mHead);
      if (i % 2 === 0) {
        this.pedHairShortInst.setMatrixAt(i >> 1, mHead);
      } else {
        this.pedHairHijabInst.setMatrixAt(i >> 1, mHead);
      }

      for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
        const side = sideIdx === 0 ? -1 : 1;
        const limbSlot = i * 2 + sideIdx;
        const hipX = sideIdx === 0 ? pose.lHipX : pose.rHipX;
        const kneeX = sideIdx === 0 ? pose.lKneeX : pose.rKneeX;
        const shoulderX = sideIdx === 0 ? pose.lShoulderX : pose.rShoulderX;
        const elbowX = sideIdx === 0 ? pose.lElbowX : pose.rElbowX;

        vPos.set(side * 0.095, 0.85, 0);
        euler.set(hipX, 0, 0, 'XYZ');
        qRot.setFromEuler(euler);
        mTemp.compose(vPos, qRot, vOne);
        mJoint.multiplyMatrices(mRoot, mTemp);
        this.pedThighInst.setMatrixAt(limbSlot, mJoint);

        vPos.set(0, -0.4, 0);
        euler.set(kneeX, 0, 0, 'XYZ');
        qRot.setFromEuler(euler);
        mTemp.compose(vPos, qRot, vOne);
        mChild.multiplyMatrices(mJoint, mTemp);
        this.pedShinInst.setMatrixAt(limbSlot, mChild);

        mTemp.makeTranslation(0, -0.37, 0);
        mFoot.multiplyMatrices(mChild, mTemp);
        this.pedShoeInst.setMatrixAt(limbSlot, mFoot);

        vPos.set(side * 0.204, 0.495, 0);
        euler.set(shoulderX, 0, 0, 'XYZ');
        qRot.setFromEuler(euler);
        mTemp.compose(vPos, qRot, vOne);
        mJoint.multiplyMatrices(mTorso, mTemp);
        this.pedUpperArmInst.setMatrixAt(limbSlot, mJoint);

        vPos.set(0, -0.27, 0);
        euler.set(elbowX, 0, 0, 'XYZ');
        qRot.setFromEuler(euler);
        mTemp.compose(vPos, qRot, vOne);
        mChild.multiplyMatrices(mJoint, mTemp);
        this.pedForearmInst.setMatrixAt(limbSlot, mChild);
      }
    }

    this.pedTorsoInst.instanceMatrix.needsUpdate = true;
    this.pedPelvisInst.instanceMatrix.needsUpdate = true;
    this.pedHeadInst.instanceMatrix.needsUpdate = true;
    this.pedFaceInst.instanceMatrix.needsUpdate = true;
    this.pedHairShortInst.instanceMatrix.needsUpdate = true;
    this.pedHairHijabInst.instanceMatrix.needsUpdate = true;
    this.pedUpperArmInst.instanceMatrix.needsUpdate = true;
    this.pedForearmInst.instanceMatrix.needsUpdate = true;
    this.pedThighInst.instanceMatrix.needsUpdate = true;
    this.pedShinInst.instanceMatrix.needsUpdate = true;
    this.pedShoeInst.instanceMatrix.needsUpdate = true;
  }

  private buildCarWheel(radius: number): THREE.Group {
    const wg = new THREE.Group();
    const tire = new THREE.Mesh(this.mats.cyl(radius, radius, 0.22, 14), this.mats.matRubber);
    tire.rotation.x = Math.PI / 2;
    const rim = new THREE.Mesh(this.mats.cyl(radius * 0.62, radius * 0.62, 0.24, 10), this.mats.matChrome);
    rim.rotation.x = Math.PI / 2;
    wg.add(tire, rim);
    return wg;
  }

  private initVehicles() {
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
        startX: 22,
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
        startX: 16,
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
        startX: -16,
        maxSpeed: 7.1,
        halfLength: 0.96,
      },
    ];

    for (let idx = 0; idx < configs.length; idx++) {
      const cfg = configs[idx];
      let g: THREE.Group;
      let wheels: THREE.Object3D[] = [];
      let brakeMesh: THREE.Mesh | null = null;
      let wheelRadius = 0.3;
      const isMotor = cfg.kind === 'motor' || cfg.kind === 'ojol_motor';

      if (isMotor) {
        const res = this.buildScooterRig(
          cfg.kind === 'ojol_motor' ? 'ojol' : 'civilian',
          cfg.color,
          cfg.jacket ?? '#1E293B',
          cfg.helmet ?? '#1E293B',
          false,
        );
        g = res.group;
        wheels = res.wheels;
        brakeMesh = res.brakeMesh;
        wheelRadius = 0.29;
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
          this.shadowCasters.push(lower, upper);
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
          this.shadowCasters.push(cab, bed);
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
          this.shadowCasters.push(body, cabin);
          g.add(body, cabin, sideGlass, frontWin, grille, bumperF, hl, tl);
        }

        for (const [wx, wz] of [
          [-1.12, -0.8],
          [1.12, -0.8],
          [-1.12, 0.8],
          [1.12, 0.8],
        ]) {
          const w = this.buildCarWheel(wheelRadius);
          w.position.set(wx, wheelRadius, wz);
          g.add(w);
          wheels.push(w);
        }
      }

      g.position.set(cfg.startX, SPATIAL.roadSurfaceY, cfg.laneZ);
      g.rotation.y = cfg.dir === 1 ? 0 : Math.PI;
      this.group.add(g);
      this.vehicles.push({
        group: g,
        wheels,
        brakeMesh,
        wheelRadius,
        halfLength: cfg.halfLength,
        isMotor,
        laneZ: cfg.laneZ,
        dir: cfg.dir,
        maxSpeed: cfg.maxSpeed,
        currentSpeed: cfg.maxSpeed * 0.75,
        bobPhase: idx * 1.7,
      });
    }
  }

  /**
   * Interactive Rush Order (Ojol / VIP) — ALWAYS parks cleanly in the painted
   * `OJOL DROP-OFF` asphalt bay (`x = -6.8, z = 7.62, y = 0.08`) with lowered foot & kickstand!
   * ZERO clipping with north sidewalk pedestrians (`z = 6.12`), planters (`z = 4.65`), or APILL poles!
   */
  private initRushOrderActor(): ActiveRushOrder {
    const g = new THREE.Group();
    g.name = 'interactive_rush_order';

    const ring = new THREE.Mesh(
      this.mats.ring(0.75, 1.02, 24),
      new THREE.MeshBasicMaterial({ color: '#10B981', side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.025;
    g.add(ring);

    const ojolBuilt = this.buildScooterRig('ojol', '#16A34A', '#16A34A', '#16A34A', true);
    this.ojolActorModel = ojolBuilt.group;
    this.ojolActorModel.rotation.y = 0.08; // Parked parallel along north curb facing +X (Eastbound Lajur Kiri!)
    g.add(this.ojolActorModel);

    const vipBuilt = this.buildScooterRig('vip', '#F59E0B', '#D97706', '#EAB308', true);
    this.vipActorModel = vipBuilt.group;
    this.vipActorModel.rotation.y = 0.08;
    this.vipActorModel.visible = false;
    g.add(this.vipActorModel);

    const beacon = new THREE.Mesh(this.sharedBeaconGeo, this.sharedBeaconMat);
    beacon.scale.set(1.45, 1.45, 1.45);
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
      ring,
      beacon,
      active: false,
      timer: 0,
      cooldown: 14,
      position: pos,
    };
  }

  public previewRushOrder(kind: 'ojol' | 'vip' = 'ojol', x: number = SPATIAL.ojolBayX) {
    const ro = this.rushOrder;
    ro.kind = kind;
    // Clamp strictly inside the painted Ojol Drop-Off bay so Ojol NEVER clips sidewalks or planters!
    const safeX = THREE.MathUtils.clamp(x, SPATIAL.ojolBayX - 0.55, SPATIAL.ojolBayX + 0.55);
    ro.position.set(safeX, SPATIAL.roadSurfaceY, SPATIAL.ojolBayZ);
    ro.group.position.copy(ro.position);
    this.ojolActorModel.visible = kind === 'ojol';
    this.vipActorModel.visible = kind === 'vip';
    (ro.ring.material as THREE.MeshBasicMaterial).color.set(kind === 'vip' ? '#F59E0B' : '#10B981');
    this.rushHitbox.userData.pick = {
      kind,
      id: 'rush_order',
      label: kind === 'vip' ? '🌟 VIP Food Vlogger Datang!' : '🛵 Order Kilat Ojol!',
      sublabel: kind === 'vip' ? 'KLIK SEKARANG — Bonus VIP + Reputasi!' : 'KLIK SEKARANG untuk bonus tunai + Kombo!',
    } satisfies Interactive3DPick;
    ro.active = true;
    ro.timer = 60;
    ro.group.visible = true;
  }

  /**
   * Deterministically stages realistic Indonesian Left-Hand Traffic scenarios for visual QA:
   * - 'ped_crossing': APILL RED for vehicles / GREEN for pedestrians, cars stopped cleanly behind x = ±4.25
   * - 'veh_green': APILL GREEN for vehicles / RED for pedestrians, pedestrians patiently waiting behind yellow curbs
   */
  public setupRoadQaScenario(mode: 'ped_crossing' | 'veh_green', trafficLight: TrafficLightSystem) {
    if (mode === 'ped_crossing') {
      trafficLight.forcePhase('PED_GREEN');
      const eastX = [-7.1, -13.0, -5.6];
      const westX = [7.1, 5.7, 10.6];
      let ei = 0;
      let wi = 0;
      for (const v of this.vehicles) {
        if (v.dir === 1) {
          v.group.position.x = v.isMotor ? -5.5 : eastX[ei++ % eastX.length];
        } else {
          v.group.position.x = v.isMotor ? (wi === 0 ? 5.6 : 10.4) : westX[0];
          wi++;
        }
        v.currentSpeed = 0;
        if (v.brakeMesh) v.brakeMesh.material = this.mats.matBrakelight;
      }
      const crossingConfigs: { idx: number; x: number; z: number; toSouth: boolean; phase: number }[] = [
        { idx: 0, x: -1.35, z: 9.1, toSouth: true, phase: 0.6 },
        { idx: 1, x: -0.4, z: 10.6, toSouth: true, phase: 2.1 },
        { idx: 2, x: 0.55, z: 10.9, toSouth: false, phase: 1.2 },
        { idx: 3, x: 1.45, z: 8.6, toSouth: false, phase: 3.0 },
      ];
      for (const cfg of crossingConfigs) {
        const p = this.pedestrians[cfg.idx];
        if (!p) continue;
        p.x = cfg.x;
        p.z = cfg.z;
        p.side = cfg.toSouth ? 'north' : 'south';
        p.state = 'crossing';
        p.crossSlotX = cfg.x;
        p.targetX = cfg.x;
        p.targetZ = cfg.toSouth ? ROAD_GEOMETRY.southCurbWaitZ + 0.45 : ROAD_GEOMETRY.northCurbWaitZ - 0.45;
        p.rotY = cfg.toSouth ? 0 : Math.PI;
        p.currentSpeed = p.walkSpeed;
        p.walkPhase = cfg.phase;
        p.walkBlend = 1;
        p.pauseTimer = 0;
      }
    } else {
      trafficLight.forcePhase('VEHICLES_GREEN');
      const presetX = [8.5, -7.2, 2.0, -15.5, 4.5, -11.0];
      for (let i = 0; i < this.vehicles.length; i++) {
        const veh = this.vehicles[i];
        veh.group.position.x = presetX[i % presetX.length];
        veh.currentSpeed = veh.maxSpeed * 0.9;
        if (veh.brakeMesh) veh.brakeMesh.material = this.mats.matTaillight;
      }
      const waitConfigs: { idx: number; x: number; side: 'north' | 'south' }[] = [
        { idx: 0, x: -1.25, side: 'north' },
        { idx: 1, x: 0.6, side: 'north' },
        { idx: 2, x: -0.6, side: 'south' },
        { idx: 3, x: 1.25, side: 'south' },
      ];
      for (const cfg of waitConfigs) {
        const p = this.pedestrians[cfg.idx];
        if (!p) continue;
        p.side = cfg.side;
        p.state = 'waiting_curb';
        p.x = cfg.x;
        p.z = cfg.side === 'north' ? ROAD_GEOMETRY.northCurbWaitZ : ROAD_GEOMETRY.southCurbWaitZ;
        p.crossSlotX = cfg.x;
        p.targetX = cfg.x;
        p.targetZ = p.z;
        p.rotY = cfg.side === 'north' ? 0 : Math.PI;
        p.currentSpeed = 0;
        p.walkBlend = 0;
        p.pauseTimer = 0;
      }
    }
    this.syncPedestrianMatrices(0);
  }

  public setShadowsEnabled(enabled: boolean) {
    for (const obj of this.shadowCasters) obj.castShadow = enabled;
  }

  public spawnCoinBurst(worldPos: THREE.Vector3, count = 14) {
    let spawned = 0;
    for (const c of this.coins) {
      if (c.active) continue;
      c.active = true;
      c.age = 0;
      c.life = 0.75 + Math.random() * 0.45;
      c.pos.set(worldPos.x, worldPos.y + 0.65, worldPos.z);
      const angle = Math.random() * Math.PI * 2;
      const spd = 1.8 + Math.random() * 2.8;
      c.vel.set(Math.cos(angle) * spd, 4.9 + Math.random() * 3.0, Math.sin(angle) * spd);
      c.rotY = Math.random() * Math.PI;
      spawned++;
      if (spawned >= count) break;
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
    return kind;
  }

  public update(
    dt: number,
    elapsed: number,
    _trafficSpeedMult: number,
    storyChapter: number,
    hasStock: boolean,
    trafficLight: TrafficLightSystem,
    mascotCat?: THREE.Group,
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
      if (crew.handoverTimer > 0) {
        crew.handoverTimer -= clampedDt;
        if (crew.handoverTimer <= 0) {
          crew.animator.setState('serve_cook', 0.25);
        }
      }
      crew.animator.update(clampedDt);
    }

    // 2. Animate Seated Diners & Ambient Campus/Park Citizens
    for (const d of this.dinerActors) d.animator.update(clampedDt);
    for (const a of this.ambientActors) a.animator.update(clampedDt);

    // 3. Animate Queued Customers via AnimationMixer crossFadeTo()!
    for (const slot of this.queueActors.values()) {
      const dx = slot.targetPos.x - slot.curPos.x;
      const dz = slot.targetPos.z - slot.curPos.z;
      const dist = Math.hypot(dx, dz);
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
          slot.animator.setState(slot.rig.currentProp ? 'handover' : 'idle', 0.25);
        }
        slot.curPos.y = slot.targetPos.y;
        slot.rotY = lerpAngle(slot.rotY, Math.PI, Math.min(1, clampedDt * 6.5));
        const pulse = 1 + Math.sin(elapsed * 4.8 + slot.seed) * 0.09;
        slot.ring.scale.set(pulse, pulse, 1);
      }

      slot.rig.group.position.copy(slot.curPos);
      slot.rig.group.rotation.y = slot.rotY;
      slot.animator.update(clampedDt);
    }

    // 4. Story NPCs natural breathing idle + beacon float
    for (const npc of this.storyNpcs) {
      if (!npc.rig.group.visible) continue;
      npc.animator.update(clampedDt);
      if (npc.beacon.visible) {
        npc.beacon.position.y = 2.18 + Math.sin(elapsed * 4.2 + npc.seed) * 0.14;
        npc.beacon.rotation.y = elapsed * 2.2;
      }
    }

    // 5. Sense crosswalk occupancy for real APILL Traffic Light state machine!
    let pedWaitingCount = 0;
    let crosswalkHasPed = false;
    let crossingCount = 0;
    for (const p of this.pedestrians) {
      if (p.state === 'waiting_curb') pedWaitingCount++;
      if (p.state === 'crossing') crossingCount++;
      if (p.z > 7.05 && p.z < 12.95) crosswalkHasPed = true;
    }
    const crosswalkHasVehicle = this.hasVehicleNearCrosswalk(2.9);
    this.lastWaitingCount = pedWaitingCount;
    this.lastCrossingCount = crossingCount;

    trafficLight.update(clampedDt, elapsed, pedWaitingCount, crosswalkHasPed, crosswalkHasVehicle);

    // 6. Update Pedestrians (strict crosswalk rules, calm walking pace, obstacle-free sidewalks!)
    const canStartCross = trafficLight.canPedestrianStartCrossing() && !this.hasVehicleNearCrosswalk(3.3);

    for (let i = 0; i < this.pedestrians.length; i++) {
      const p = this.pedestrians[i];

      if (p.state === 'waiting_curb') {
        const waitFacing = p.side === 'north' ? 0 : Math.PI;
        p.rotY = lerpAngle(p.rotY, waitFacing, Math.min(1, clampedDt * 7.5));
        p.currentSpeed = 0;
        p.walkBlend = Math.max(0, p.walkBlend - clampedDt * 4.5);

        if (canStartCross) {
          p.state = 'crossing';
          p.targetX = p.crossSlotX;
          p.targetZ =
            p.side === 'north' ? ROAD_GEOMETRY.southCurbWaitZ + 0.48 : ROAD_GEOMETRY.northCurbWaitZ - 0.48;
        }
        continue;
      }

      if (p.pauseTimer > 0) {
        p.pauseTimer -= clampedDt;
        p.currentSpeed = 0;
        p.walkBlend = Math.max(0, p.walkBlend - clampedDt * 4.5);
        continue;
      }

      const dx = p.targetX - p.x;
      const dz = p.targetZ - p.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 0.22) {
        if (p.state === 'approaching_curb') {
          p.state = 'waiting_curb';
          p.x = p.targetX;
          p.z = p.targetZ;
          p.currentSpeed = 0;
        } else if (p.state === 'crossing') {
          p.side = p.side === 'north' ? 'south' : 'north';
          p.state = 'sidewalk';
          p.targetX = this.pickSidewalkX(p.x);
          const swZ = p.side === 'north' ? ROAD_GEOMETRY.northSidewalkZ : ROAD_GEOMETRY.southSidewalkZ;
          p.targetZ = swZ + (Math.random() - 0.5) * 0.3;
        } else {
          p.pauseTimer = 0.6 + Math.random() * 1.4;
          const wantsToCross = Math.random() < 0.45;
          if (wantsToCross) {
            p.state = 'approaching_curb';
            p.crossSlotX = CROSSWALK_SLOTS_X[Math.floor(Math.random() * CROSSWALK_SLOTS_X.length)];
            p.targetX = p.crossSlotX;
            p.targetZ = p.side === 'north' ? ROAD_GEOMETRY.northCurbWaitZ : ROAD_GEOMETRY.southCurbWaitZ;
          } else {
            p.targetX = this.pickSidewalkX(p.x);
            const swZ = p.side === 'north' ? ROAD_GEOMETRY.northSidewalkZ : ROAD_GEOMETRY.southSidewalkZ;
            p.targetZ = swZ + (Math.random() - 0.5) * 0.3;
          }
        }
        continue;
      }

      const desiredSpeed = p.state === 'crossing' ? Math.max(1.32, p.walkSpeed + 0.14) : p.walkSpeed;
      p.currentSpeed += (desiredSpeed - p.currentSpeed) * Math.min(1, clampedDt * 6.0);
      const step = Math.min(dist, p.currentSpeed * clampedDt);

      let nextX = p.x + (dx / dist) * step;
      let nextZ = p.z + (dz / dist) * step;

      // Hard safety clamp: non-crossing pedestrians NEVER step off the curb onto asphalt!
      if (p.state !== 'crossing') {
        if (p.side === 'north') {
          nextZ = Math.max(5.65, Math.min(ROAD_GEOMETRY.northCurbWaitZ, nextZ));
        } else {
          nextZ = Math.min(14.65, Math.max(ROAD_GEOMETRY.southCurbWaitZ, nextZ));
        }
      }

      p.x = nextX;
      p.z = nextZ;
      p.walkBlend = Math.min(1, p.walkBlend + clampedDt * 4.2);
      p.walkPhase += step * 5.3;
      const desiredRot = Math.atan2(dx, dz);
      p.rotY = lerpAngle(p.rotY, desiredRot, Math.min(1, clampedDt * 8.0));
    }

    // Soft Pedestrian-to-Pedestrian & Static Obstacle Avoidance (APILL poles & plaza planters!)
    for (let i = 0; i < this.pedestrians.length; i++) {
      const a = this.pedestrians[i];
      for (let j = i + 1; j < this.pedestrians.length; j++) {
        const b = this.pedestrians[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dSq = dx * dx + dz * dz;
        const minSep = 0.64;
        if (dSq > 0.0001 && dSq < minSep * minSep) {
          const d = Math.sqrt(dSq);
          const push = (minSep - d) * 0.42;
          const nx = dx / d;
          const nz = dz / d;
          a.x -= nx * push;
          b.x += nx * push;
          if (
            a.state === 'crossing' ||
            (a.side === 'north' ? a.z - nz * push <= ROAD_GEOMETRY.northCurbWaitZ : a.z - nz * push >= ROAD_GEOMETRY.southCurbWaitZ)
          ) {
            a.z -= nz * push;
          }
          if (
            b.state === 'crossing' ||
            (b.side === 'north' ? b.z + nz * push <= ROAD_GEOMETRY.northCurbWaitZ : b.z + nz * push >= ROAD_GEOMETRY.southCurbWaitZ)
          ) {
            b.z += nz * push;
          }
        }
      }

      computeObstacleAvoidance(a.x, a.z, 0.36, this.avoidVec);
      if (this.avoidVec.lengthSq() > 0.0001) {
        a.x += this.avoidVec.x * 0.25;
        if (a.state !== 'crossing') {
          a.z =
            a.side === 'north'
              ? Math.max(5.65, Math.min(ROAD_GEOMETRY.northCurbWaitZ, a.z + this.avoidVec.y * 0.25))
              : Math.min(14.65, Math.max(ROAD_GEOMETRY.southCurbWaitZ, a.z + this.avoidVec.y * 0.25));
        }
      }
    }

    this.syncPedestrianMatrices(elapsed);

    // 7. Collision-Proof Indonesian Left-Hand Traffic Vehicles (APILL Stop-Line + Brake Lights + Queueing + Pedestrian Shield!)
    const mustStopForLight = trafficLight.shouldVehiclesStop();
    let stoppedCount = 0;
    let minVehGap = 99;

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      let targetSpeed = v.maxSpeed;
      let emergencyBrake = false;

      if (mustStopForLight) {
        const stopX = v.dir === 1 ? ROAD_GEOMETRY.eastboundStopX : ROAD_GEOMETRY.westboundStopX;
        const distToStop = (stopX - v.group.position.x) * v.dir - v.halfLength;
        if (distToStop > -0.3 && distToStop < 16.5) {
          if (distToStop <= 0.42) {
            targetSpeed = 0;
            emergencyBrake = true;
          } else {
            const safeStopSpeed = Math.sqrt(2 * 4.8 * Math.max(0, distToStop - 0.32));
            targetSpeed = Math.min(targetSpeed, safeStopSpeed);
          }
        }
      }

      for (let j = 0; j < this.vehicles.length; j++) {
        if (i === j) continue;
        const other = this.vehicles[j];
        if (other.dir !== v.dir) continue;
        if (Math.abs(other.laneZ - v.laneZ) > 0.72) continue;

        let centerDist = (other.group.position.x - v.group.position.x) * v.dir;
        if (centerDist < 0) centerDist += ROAD_TOTAL_LEN;
        const gap = centerDist - v.halfLength - other.halfLength;
        if (gap < minVehGap) minVehGap = gap;

        if (gap < 11.5) {
          if (gap <= 1.75) {
            targetSpeed = 0;
            emergencyBrake = true;
          } else {
            const followSpeed = Math.min(
              other.currentSpeed + (gap - 1.75) * 0.75,
              Math.sqrt(2 * 5.2 * Math.max(0, gap - 1.6)),
            );
            targetSpeed = Math.min(targetSpeed, Math.max(0, followSpeed));
          }
        }
      }

      for (const p of this.pedestrians) {
        if (p.z <= 6.95 || p.z >= 13.05) continue;
        if (Math.abs(p.z - v.laneZ) > 1.45) continue;
        const along = (p.x - v.group.position.x) * v.dir - v.halfLength;
        if (along > -0.6 && along < 5.2) {
          targetSpeed = 0;
          emergencyBrake = true;
          if (along < 1.35) v.currentSpeed = 0;
          break;
        }
      }

      const isBraking = targetSpeed < v.currentSpeed - 0.35 || (targetSpeed === 0 && v.currentSpeed < 0.25);
      if (v.currentSpeed < targetSpeed) {
        v.currentSpeed = Math.min(targetSpeed, v.currentSpeed + 3.6 * clampedDt);
      } else {
        const decel = emergencyBrake ? 16.0 : 7.2;
        v.currentSpeed = Math.max(targetSpeed, v.currentSpeed - decel * clampedDt);
      }
      if (v.currentSpeed < 0.04) {
        v.currentSpeed = 0;
        stoppedCount++;
      }

      // Dynamic Glowing Brake Lights when slowing down or stopped at red APILL!
      if (v.brakeMesh) {
        const wantedMat = isBraking || v.currentSpeed === 0 ? this.mats.matBrakelight : this.mats.matTaillight;
        if (v.brakeMesh.material !== wantedMat) {
          v.brakeMesh.material = wantedMat;
        }
      }

      const dx = v.currentSpeed * clampedDt;
      v.group.position.x += v.dir * dx;
      if (v.dir === 1 && v.group.position.x > ROAD_HALF_LEN) v.group.position.x -= ROAD_TOTAL_LEN;
      if (v.dir === -1 && v.group.position.x < -ROAD_HALF_LEN) v.group.position.x += ROAD_TOTAL_LEN;

      if (dx > 0) {
        const wheelRot = -(dx / v.wheelRadius);
        for (let wi = 0; wi < v.wheels.length; wi++) {
          v.wheels[wi].rotation.z += wheelRot;
        }
      }
      if (v.isMotor) {
        const vibAmp = v.currentSpeed > 0.2 ? 0.011 : 0.004;
        v.group.position.y = SPATIAL.roadSurfaceY + Math.sin(elapsed * 18 + v.bobPhase) * vibAmp;
      }
    }
    this.lastStoppedVehicles = stoppedCount;
    this.lastMinVehicleGap = minVehGap;

    // 8. Rush Order (Ojol/VIP parked cleanly inside painted Ojol Drop-Off Bay!)
    const ro = this.rushOrder;
    if (ro.active) {
      ro.timer -= clampedDt;
      const pulse = 1 + Math.sin(elapsed * 6.2) * 0.14;
      ro.ring.scale.set(pulse, pulse, 1);
      ro.beacon.position.y = 2.68 + Math.sin(elapsed * 5.0) * 0.18;
      ro.beacon.rotation.y = elapsed * 2.8;
      const idleY = Math.sin(elapsed * 22) * 0.008;
      this.ojolActorModel.position.y = idleY;
      this.vipActorModel.position.y = idleY;
      if (ro.timer <= 0) {
        ro.active = false;
        ro.group.visible = false;
        ro.cooldown = storyChapter >= 1 ? 12 : 22;
      }
    } else if (hasStock) {
      ro.cooldown -= clampedDt;
      if (ro.cooldown <= 0) {
        const isVip = storyChapter >= 1 && Math.random() < 0.28;
        this.previewRushOrder(isVip ? 'vip' : 'ojol', SPATIAL.ojolBayX + (Math.random() - 0.5) * 0.4);
        ro.timer = 26;
      }
    }

    // 9. Pooled Golden Coin Particles
    let coinsDirty = false;
    for (let i = 0; i < this.coins.length; i++) {
      const c = this.coins[i];
      if (!c.active) continue;
      coinsDirty = true;
      c.age += clampedDt;
      if (c.age >= c.life) {
        c.active = false;
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.coinsMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      c.vel.y -= 13.5 * clampedDt;
      c.pos.addScaledVector(c.vel, clampedDt);
      if (c.pos.y < 0.2) {
        c.pos.y = 0.2;
        c.vel.y *= -0.42;
      }
      c.rotY += clampedDt * 9;
      const sc = 1 - Math.max(0, (c.age / c.life - 0.65) / 0.35);
      this.dummy.position.copy(c.pos);
      this.dummy.rotation.set(0, c.rotY, 0);
      this.dummy.scale.set(sc, sc, sc);
      this.dummy.updateMatrix();
      this.coinsMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (coinsDirty) this.coinsMesh.instanceMatrix.needsUpdate = true;

    // 10. Mascot Kucing Oren subtle playful tail wag & idle breath
    if (mascotCat && mascotCat.visible) {
      this.catAngle += clampedDt * 3.8;
      const tail = mascotCat.getObjectByName('cat_tail');
      if (tail) tail.rotation.z = Math.sin(this.catAngle) * 0.42;
      mascotCat.position.y = 0.14 + Math.abs(Math.sin(this.catAngle * 0.5)) * 0.03;
    }
  }

  public dispose() {
    this.juraganAnimator.dispose();
    for (const s of this.queueActors.values()) s.animator.dispose();
    for (const c of this.crewActors) c.animator.dispose();
    for (const d of this.dinerActors) d.animator.dispose();
    for (const a of this.ambientActors) a.animator.dispose();
    for (const n of this.storyNpcs) n.animator.dispose();

    disposeGroupChildren(this.group);
    this.humanLib.dispose();
    for (const m of this.vehiclePaintMats) m.dispose();
    this.vehiclePaintMats.length = 0;
    this.sharedBeaconGeo.dispose();
    this.sharedHitboxMat.dispose();
    this.sharedBeaconMat.dispose();
    this.coinsMesh.geometry.dispose();
    (this.coinsMesh.material as THREE.Material).dispose();
    this.group.parent?.remove(this.group);
  }
}
