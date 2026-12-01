import * as THREE from 'three';
import { PARTNERS } from '../game/catalog';
import type { ActiveCustomerOrder, GameState, Interactive3DPick } from '../game/types';
import { addInstanced, disposeGroupChildren, type MaterialLibrary } from './materials';

interface AmbientWalker {
  x: number;
  z: number;
  rotY: number;
  targetX: number;
  targetZ: number;
  speed: number;
  phase: number;
  pauseTimer: number;
}

interface Vehicle {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  wheelRadius: number;
  isMotor: boolean;
  laneZ: number;
  dir: 1 | -1;
  speed: number;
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

interface HumanRig {
  group: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
}

interface HumanStyleOptions {
  shirtColor: string;
  pantsColor: string;
  skinColor?: string;
  shoeColor?: string;
  headwear?: 'short' | 'hijab' | 'ponytail' | 'peci' | 'cap' | 'bun';
  headwearColor?: string;
  hasApron?: boolean;
  hasBackpack?: boolean;
  hasGlasses?: boolean;
  hasShades?: boolean;
  hasMustache?: boolean;
  hasClipboard?: boolean;
  hasBatikVest?: boolean;
  behindCounter?: boolean;
}

interface QueuedActorSlot {
  orderId: string;
  group: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  ring: THREE.Mesh;
  hitbox: THREE.Mesh;
  curPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  walkPhase: number;
}

interface StoryNpcRig {
  id: 'pak_harjo' | 'bu_rt' | 'bang_tigor' | 'mbak_rara';
  group: THREE.Group;
  beacon: THREE.Mesh;
}

const AMBIENT_COUNT = 14;
const SKIN_PALETTE = ['#ECC09E', '#DFAC86', '#F2C9A8', '#CE966F'];
const HAIR_PALETTE = ['#1F1B1C', '#2E2320', '#18181B', '#3A2A22'];
const HIJAB_PALETTE = ['#0F766E', '#B45309', '#9D174D', '#4338CA', '#D97706'];

export class DistrictCharacters {
  public readonly group = new THREE.Group();
  public readonly interactivePicks: THREE.Object3D[] = [];
  public readonly rushOrder: ActiveRushOrder;

  private mats: MaterialLibrary;
  private walkers: AmbientWalker[] = [];
  private walkerLeftLegInst!: THREE.InstancedMesh;
  private walkerRightLegInst!: THREE.InstancedMesh;
  private walkerBodyInst!: THREE.InstancedMesh;
  private walkerHeadInst!: THREE.InstancedMesh;
  private walkerHairInst!: THREE.InstancedMesh;

  private queueGroup = new THREE.Group();
  private queueActors = new Map<string, QueuedActorSlot>();
  private queueHitboxes: THREE.Object3D[] = [];

  private crewGroup = new THREE.Group();
  private npcGroup = new THREE.Group();
  private storyNpcs: StoryNpcRig[] = [];

  private rushHitbox!: THREE.Mesh;
  private ojolActorModel!: THREE.Group;
  private vipActorModel!: THREE.Group;

  private vehicles: Vehicle[] = [];
  private shadowCasters: THREE.Object3D[] = [];
  private coinsMesh: THREE.InstancedMesh;
  private coins: CoinParticle[] = [];
  private dummy = new THREE.Object3D();
  private catAngle = 0;

  // Shared cached geometries & materials owned by DistrictCharacters (zero per-spawn allocation!)
  private sharedHairCapGeo: THREE.SphereGeometry;
  private sharedBeaconGeo: THREE.OctahedronGeometry;
  private sharedHitboxMat: THREE.MeshBasicMaterial;
  private sharedBeaconMat: THREE.MeshStandardMaterial;
  private sharedEyeMat: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene, mats: MaterialLibrary) {
    this.mats = mats;
    this.group.name = 'district_characters';
    scene.add(this.group);

    this.sharedHairCapGeo = new THREE.SphereGeometry(0.218, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.58);
    this.sharedHairCapGeo.userData.shared = true;
    this.sharedBeaconGeo = new THREE.OctahedronGeometry(0.25, 0);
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
    this.sharedEyeMat = this.mats.solid('#18181B', 0.2, 0.05);

    this.queueGroup.name = 'active_customer_queue';
    this.crewGroup.name = 'hired_crew_actors';
    this.npcGroup.name = 'story_npcs';
    this.group.add(this.queueGroup, this.crewGroup, this.npcGroup);

    this.initAmbientWalkers();
    this.initVehicles();
    this.rushOrder = this.initRushOrderActor();
    this.initStoryNpcs();

    // Pooled 3D Golden Coin Particles
    const coinCount = 80;
    const coinGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.075, 10);
    coinGeo.rotateX(Math.PI / 2);
    const coinMat = new THREE.MeshStandardMaterial({
      color: '#FFD43B',
      emissive: new THREE.Color('#D97706'),
      emissiveIntensity: 0.48,
      roughness: 0.26,
      metalness: 0.68,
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

  public getAllPickables(): THREE.Object3D[] {
    return [...this.interactivePicks, ...this.queueHitboxes];
  }

  /**
   * Articulated, realistically proportioned stylized Nusantara character:
   * hip-pivoted legs + sneakers, tapered torso + collar/apron/backpack/vest,
   * shoulder-pivoted swinging arms, sculpted head + expressive eyes/glasses + varied Indonesian headwear.
   */
  private buildStylizedHuman(opts: HumanStyleOptions): HumanRig {
    const g = new THREE.Group();
    const skinMat = this.mats.solid(opts.skinColor ?? '#ECC09E', 0.74);
    const hairMat = this.mats.solid(opts.headwearColor ?? '#221E20', 0.84);
    const shirtMat = this.mats.solid(opts.shirtColor, 0.72);
    const pantsMat = this.mats.solid(opts.pantsColor, 0.8);
    const shoeMat = this.mats.solid(opts.shoeColor ?? '#1F2937', 0.68);

    // 1. Articulated Left & Right Legs (pivoted at hip y = 0.72) + Sneakers (skipped behind solid shop counters to save draw calls!)
    const makeLeg = (sideX: number) => {
      const hip = new THREE.Group();
      hip.position.set(sideX, 0.72, 0);
      if (!opts.behindCounter) {
        const legMesh = new THREE.Mesh(this.mats.capsule(0.078, 0.42, 4, 8), pantsMat);
        legMesh.position.y = -0.3;
        legMesh.castShadow = true;
        const shoe = new THREE.Mesh(this.mats.box(0.145, 0.11, 0.25), shoeMat);
        shoe.position.set(0, -0.66, 0.045);
        shoe.castShadow = true;
        hip.add(legMesh, shoe);
      }
      return hip;
    };
    const leftLeg = makeLeg(-0.105);
    const rightLeg = makeLeg(0.105);

    // 2. Sculpted Tapered Torso (realistic shoulder-to-waist taper)
    const torso = new THREE.Mesh(this.mats.cyl(0.205, 0.172, 0.62, 10), shirtMat);
    torso.scale.set(1.06, 1, 0.68);
    torso.position.set(0, 0.98, 0);
    torso.castShadow = true;

    // 3. Articulated Left & Right Arms (pivoted at shoulder y = 1.22, swing opposite to legs!)
    const makeArm = (sideX: number) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(sideX, 1.22, 0);
      const armMesh = new THREE.Mesh(this.mats.capsule(0.058, 0.4, 4, 7), shirtMat);
      armMesh.position.y = -0.24;
      shoulder.add(armMesh);
      return shoulder;
    };
    const leftArm = makeArm(-0.265);
    const rightArm = makeArm(0.265);

    // 4. Sculpted Head & Expressive Eyes
    const head = new THREE.Mesh(this.mats.sphere(0.205, 12, 10), skinMat);
    head.scale.set(0.95, 1.08, 0.98);
    head.position.set(0, 1.52, 0);
    head.castShadow = true;

    // Eyes (instanced pair = 1 draw call!)
    addInstanced(g, this.mats.sphere(0.025, 6, 6), this.sharedEyeMat, [
      { pos: [-0.068, 1.54, 0.184] },
      { pos: [0.068, 1.54, 0.184] },
    ]);

    g.add(leftLeg, rightLeg, torso, leftArm, rightArm, head);

    // 5. Authentic Nusantara Headwear & Hairstyles
    const hw = opts.headwear ?? 'short';
    if (hw === 'hijab') {
      const hijabMat = this.mats.solid(opts.headwearColor ?? '#0F766E', 0.76);
      const hood = new THREE.Mesh(this.mats.sphere(0.225, 12, 10), hijabMat);
      hood.scale.set(1.02, 1.08, 1.04);
      hood.position.set(0, 1.55, -0.025);
      const drape = new THREE.Mesh(this.mats.cone(0.23, 0.32, 10), hijabMat);
      drape.position.set(0, 1.32, 0.01);
      g.add(hood, drape);
    } else if (hw === 'peci') {
      const hair = new THREE.Mesh(this.sharedHairCapGeo, hairMat);
      hair.position.set(0, 1.56, -0.01);
      const peci = new THREE.Mesh(this.mats.cyl(0.185, 0.195, 0.15, 12), this.mats.solid('#18181B', 0.85));
      peci.scale.set(0.92, 1, 1.12);
      peci.position.set(0, 1.74, -0.01);
      g.add(hair, peci);
    } else if (hw === 'cap') {
      const capMat = this.mats.solid(opts.headwearColor ?? '#1E293B', 0.7);
      const crown = new THREE.Mesh(this.sharedHairCapGeo, capMat);
      crown.scale.set(1.04, 1.04, 1.04);
      crown.position.set(0, 1.58, 0);
      const brim = new THREE.Mesh(this.mats.box(0.28, 0.032, 0.22), capMat);
      brim.position.set(0, 1.62, 0.18);
      brim.rotation.x = 0.12;
      g.add(crown, brim);
    } else if (hw === 'bun' || hw === 'ponytail') {
      const hair = new THREE.Mesh(this.sharedHairCapGeo, hairMat);
      hair.position.set(0, 1.57, -0.01);
      const tail = new THREE.Mesh(
        hw === 'bun' ? this.mats.sphere(0.095, 8, 6) : this.mats.capsule(0.06, 0.18, 4, 6),
        hairMat,
      );
      tail.position.set(0, hw === 'bun' ? 1.66 : 1.5, -0.22);
      if (hw === 'ponytail') tail.rotation.x = 0.35;
      g.add(hair, tail);
    } else {
      const hair = new THREE.Mesh(this.sharedHairCapGeo, hairMat);
      hair.position.set(0, 1.57, -0.015);
      g.add(hair);
    }

    // 6. Signature Outfit & Character Details
    if (opts.hasBatikVest) {
      const vest = new THREE.Mesh(this.mats.cyl(0.214, 0.182, 0.44, 10), this.mats.solid('#78350F', 0.78));
      vest.scale.set(1.07, 1, 0.71);
      vest.position.set(0, 0.99, 0);
      g.add(vest);
    }
    if (opts.hasApron) {
      const apron = new THREE.Mesh(this.mats.box(0.36, 0.56, 0.05), this.mats.matWhite);
      apron.position.set(0, 0.86, 0.145);
      g.add(apron);
    }
    if (opts.hasBackpack) {
      const pack = new THREE.Mesh(this.mats.box(0.3, 0.38, 0.16), this.mats.solid('#334155', 0.78));
      pack.position.set(0, 1.0, -0.18);
      g.add(pack);
    }
    if (opts.hasGlasses || opts.hasShades) {
      const frameMat = opts.hasShades ? this.mats.solid('#0F172A', 0.15, 0.4) : this.mats.matBrass;
      const bar = new THREE.Mesh(
        this.mats.box(0.24, opts.hasShades ? 0.068 : 0.05, 0.04),
        frameMat,
      );
      bar.position.set(0, 1.56, 0.195);
      g.add(bar);
    }
    if (opts.hasMustache) {
      const stache = new THREE.Mesh(this.mats.box(0.11, 0.028, 0.03), this.mats.solid('#9CA3AF', 0.8));
      stache.position.set(0, 1.47, 0.2);
      g.add(stache);
    }
    if (opts.hasClipboard) {
      const board = new THREE.Mesh(this.mats.box(0.22, 0.28, 0.03), this.mats.matWood);
      board.position.set(0, -0.44, 0.1);
      board.rotation.x = -0.6;
      rightArm.rotation.x = -0.55;
      rightArm.add(board);
    }

    return { group: g, leftLeg, rightLeg, leftArm, rightArm };
  }

  /**
   * Realistic-Stylized Indonesian Motor Matic / Gojek Ojol / VIP Scooter + Seated Helmeted Rider!
   * Oriented along +X (front wheel at +X, rear wheel at -X) so wheels rotate around local Z.
   */
  private buildScooterRig(
    variant: 'ojol' | 'vip' | 'civilian',
    bodyColor: string,
    jacketColor: string,
    helmetColor: string,
  ): { group: THREE.Group; wheels: THREE.Object3D[] } {
    const g = new THREE.Group();
    const paintMat = this.mats.solid(bodyColor, 0.32, 0.24);
    const jacketMat = this.mats.solid(jacketColor, 0.65);
    const helmetMat = this.mats.solid(helmetColor, 0.25, 0.2);
    const visorMat = this.mats.solid('#0F172A', 0.12, 0.48);
    const seatMat = this.mats.solid('#1E242B', 0.72);
    const skinMat = this.mats.solid('#E5B590', 0.76);
    const jeansMat = this.mats.solid('#1E293B', 0.82);

    // 1. Front & Rear Spoked Rubber-Tire Wheel Assemblies (Rotating, lean 2 draw calls/wheel!)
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

    // 2. Chrome Front Fork, Fender & Sculpted Motor Matic Fairing
    addInstanced(g, this.mats.cyl(0.024, 0.024, 0.68, 6), this.mats.matChrome, [
      { pos: [0.54, 0.6, -0.09], rotZ: 0.28 },
      { pos: [0.54, 0.6, 0.09], rotZ: 0.28 },
    ]);
    const frontFender = new THREE.Mesh(this.mats.box(0.34, 0.08, 0.18), paintMat);
    frontFender.position.set(0.64, 0.56, 0);
    frontFender.rotation.z = -0.2;

    // Angled Front Leg-Shield Fairing (classic Vario/Beat nose!)
    const frontShield = new THREE.Mesh(this.mats.box(0.32, 0.62, 0.44), paintMat);
    frontShield.position.set(0.45, 0.72, 0);
    frontShield.rotation.z = 0.24;
    frontShield.castShadow = true;

    // Glowing LED Headlight + Tinted Windshield Visor + Handlebars + Mirrors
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

    // Step-Through Floorboard + Tapered Rear Body + Stepped Double Seat
    const floorboard = new THREE.Mesh(this.mats.box(0.62, 0.12, 0.46), this.mats.matRubber);
    floorboard.position.set(0.08, 0.34, 0);

    const rearBody = new THREE.Mesh(this.mats.box(0.84, 0.38, 0.44), paintMat);
    rearBody.position.set(-0.42, 0.62, 0);
    rearBody.rotation.z = -0.06;
    rearBody.castShadow = true;

    const seat = new THREE.Mesh(this.mats.box(0.76, 0.14, 0.36), seatMat);
    seat.position.set(-0.34, 0.84, 0);
    seat.rotation.z = -0.05;

    // Exhaust Muffler on Right Side (+Z) + Red Taillight + Rear Plate
    const muffler = new THREE.Mesh(this.mats.cyl(0.055, 0.065, 0.58, 8), this.mats.matChrome);
    muffler.rotation.z = Math.PI / 2 - 0.18;
    muffler.position.set(-0.5, 0.34, 0.24);

    const taillight = new THREE.Mesh(this.mats.box(0.06, 0.12, 0.24), this.mats.matTaillight);
    taillight.position.set(-0.86, 0.72, 0);

    g.add(frontFender, frontShield, headlight, visor, handlebar, floorboard, rearBody, seat, muffler, taillight);

    // 3. Variant-Specific Rear Cargo (Gojek/Ojol Insulated Green Thermal Box vs VIP Camera Rack!)
    if (variant === 'ojol') {
      const rack = new THREE.Mesh(this.mats.box(0.54, 0.06, 0.48), this.mats.matDarkMetal);
      rack.position.set(-0.76, 0.9, 0);
      const box = new THREE.Mesh(this.mats.box(0.56, 0.5, 0.52), this.mats.solid('#16A34A', 0.42, 0.1));
      box.position.set(-0.76, 1.18, 0);
      box.castShadow = true;
      const stripe = new THREE.Mesh(this.mats.box(0.58, 0.1, 0.54), this.mats.matWhite);
      stripe.position.set(-0.76, 1.24, 0);
      g.add(rack, box, stripe);
      this.shadowCasters.push(box);
    } else if (variant === 'vip') {
      // Stylish Gold-Trimmed Top Case + Vlog Action Cam Mount
      const topCase = new THREE.Mesh(this.mats.box(0.42, 0.32, 0.42), this.mats.matGold);
      topCase.position.set(-0.72, 1.05, 0);
      const camPole = new THREE.Mesh(this.mats.cyl(0.02, 0.02, 0.48, 6), this.mats.matChrome);
      camPole.position.set(-0.72, 1.44, 0.14);
      const camHead = new THREE.Mesh(this.mats.box(0.12, 0.1, 0.16), this.mats.matDarkMetal);
      camHead.position.set(-0.72, 1.7, 0.14);
      g.add(topCase, camPole, camHead);
    }

    // 4. Seated Helmeted Rider Leaning Forward with Hands on Handlebars!
    const riderTorso = new THREE.Mesh(this.mats.capsule(0.175, 0.36, 4, 8), jacketMat);
    riderTorso.position.set(-0.18, 1.2, 0);
    riderTorso.rotation.z = -0.22; // Natural forward riding lean
    riderTorso.castShadow = true;

    // Signature Green/Black Ojol Shoulder Accents
    if (variant === 'ojol') {
      const shoulderBand = new THREE.Mesh(this.mats.box(0.24, 0.12, 0.42), this.mats.solid('#14532D', 0.72));
      shoulderBand.position.set(-0.14, 1.36, 0);
      g.add(shoulderBand);
    }

    // Rider Arms reaching forward to grips
    addInstanced(g, this.mats.capsule(0.055, 0.38, 4, 6), jacketMat, [
      { pos: [0.06, 1.18, -0.24], rotZ: 1.05, rotY: -0.2 },
      { pos: [0.06, 1.18, 0.24], rotZ: 1.05, rotY: 0.2 },
    ]);

    // Rider Bent Thighs & Lower Legs resting on scooter floorboard
    addInstanced(g, this.mats.capsule(0.072, 0.34, 4, 6), jeansMat, [
      { pos: [-0.02, 0.8, -0.18], rotZ: -1.15 },
      { pos: [-0.02, 0.8, 0.18], rotZ: -1.15 },
      { pos: [0.14, 0.56, -0.2], rotZ: 0.18 },
      { pos: [0.14, 0.56, 0.2], rotZ: 0.18 },
    ]);

    // Rider Head + Realistic Half-Face Helmet + Glossy Dark Visor
    const riderFace = new THREE.Mesh(this.mats.sphere(0.17, 10, 8), skinMat);
    riderFace.position.set(-0.08, 1.62, 0);
    const helmet = new THREE.Mesh(this.mats.sphere(0.215, 12, 10), helmetMat);
    helmet.scale.set(1.06, 1.02, 0.98);
    helmet.position.set(-0.1, 1.66, 0);
    helmet.castShadow = true;
    const helmetVisor = new THREE.Mesh(this.mats.box(0.14, 0.12, 0.32), visorMat);
    helmetVisor.position.set(0.06, 1.64, 0);

    g.add(riderTorso, riderFace, helmet, helmetVisor);
    this.shadowCasters.push(frontShield, rearBody, riderTorso, helmet);

    return { group: g, wheels };
  }

  private initStoryNpcs() {
    const defs: {
      id: StoryNpcRig['id'];
      name: string;
      sub: string;
      pos: [number, number, number];
      rotY: number;
      style: HumanStyleOptions;
    }[] = [
      {
        id: 'pak_harjo',
        name: '👴 Pak Harjo (Mentor)',
        sub: 'Klik untuk baca cerita & misi Bab aktif',
        pos: [-3.15, 0.14, 1.45],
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
        pos: [4.25, 0.14, 4.4],
        rotY: -0.6,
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
        pos: [-7.2, 0.14, 5.4],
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
        pos: [6.8, 0.14, 4.4],
        rotY: -0.8,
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

    for (const d of defs) {
      const rig = this.buildStylizedHuman(d.style);
      rig.group.position.set(d.pos[0], d.pos[1], d.pos[2]);
      rig.group.rotation.y = d.rotY;

      const beacon = new THREE.Mesh(this.sharedBeaconGeo, this.sharedBeaconMat);
      beacon.position.y = 2.25;
      rig.group.add(beacon);

      const hitbox = new THREE.Mesh(this.mats.cyl(0.65, 0.65, 2.25, 8), this.sharedHitboxMat);
      hitbox.position.y = 1.12;
      hitbox.userData.pick = {
        kind: 'npc',
        id: d.id,
        label: d.name,
        sublabel: d.sub,
      } satisfies Interactive3DPick;
      rig.group.add(hitbox);
      this.interactivePicks.push(hitbox);

      this.npcGroup.add(rig.group);
      this.storyNpcs.push({ id: d.id, group: rig.group, beacon });
    }
  }

  public syncCrewAndNpcs(state: GameState, crewSlots: Map<string, THREE.Vector3>) {
    // 1. Update Story NPC visibility based on active chapter & unresolved drama
    const hasDrama = state.events.some((e) => !e.resolved);
    for (const npc of this.storyNpcs) {
      if (npc.id === 'pak_harjo') {
        npc.group.visible = state.storyChapter <= 1 || state.storyChapter >= 4;
        npc.beacon.visible = state.storyChapter === 0 || state.storyChapter === 4;
      } else if (npc.id === 'bu_rt') {
        npc.group.visible = state.storyChapter >= 1;
        npc.beacon.visible = state.storyChapter === 1 || state.storyChapter === 5;
      } else if (npc.id === 'bang_tigor') {
        npc.group.visible = hasDrama;
        npc.beacon.visible = hasDrama;
      } else if (npc.id === 'mbak_rara') {
        npc.group.visible = state.storyChapter >= 3;
        npc.beacon.visible = state.storyChapter === 3;
      }
    }

    // 2. Rebuild Physical 3D Crew standing behind assigned stalls!
    disposeGroupChildren(this.crewGroup);
    let idx = 0;
    for (const [stallId, pos] of crewSlots.entries()) {
      const st = state.stalls[stallId];
      if (!st?.unlocked || !st.partnerId) continue;
      const pDef = PARTNERS.find((p) => p.id === st.partnerId);
      if (!pDef) continue;
      const headwears: HumanStyleOptions['headwear'][] = ['cap', 'hijab', 'bun', 'short'];
      const hw = headwears[idx % headwears.length];
      const crewRig = this.buildStylizedHuman({
        shirtColor: pDef.shirtColor,
        pantsColor: '#1E293B',
        skinColor: SKIN_PALETTE[idx % SKIN_PALETTE.length],
        headwear: hw,
        headwearColor: hw === 'hijab' ? '#0F766E' : pDef.shirtColor,
        hasApron: true,
        behindCounter: true,
      });
      crewRig.group.position.copy(pos);
      crewRig.group.rotation.y = 0; // Face customers
      this.crewGroup.add(crewRig.group);
      idx++;
    }
  }

  /**
   * Synchronizes 3D queued customer rigs with `state.activeOrders`!
   * Uses shared cached geometries and disposes per-customer materials cleanly when departing.
   */
  public syncActiveOrders(orders: ActiveCustomerOrder[], queueAnchors: THREE.Vector3[]) {
    const activeIds = new Set(orders.map((o) => o.id));
    const shirtColors = ['#E76F51', '#2A9D8F', '#3B82F6', '#8B5CF6', '#EC4899', '#D97706'];
    const headwearOptions: HumanStyleOptions['headwear'][] = ['short', 'hijab', 'cap', 'ponytail', 'bun', 'short'];

    // Remove finished / departed customers cleanly (zero GPU leak!)
    for (const [id, slot] of this.queueActors.entries()) {
      if (!activeIds.has(id)) {
        disposeGroupChildren(slot.group);
        this.queueGroup.remove(slot.group);
        this.queueActors.delete(id);
      }
    }

    // Create or update active queued customers
    for (const ord of orders) {
      const anchor = queueAnchors[ord.slotIndex % Math.max(1, queueAnchors.length)] ?? new THREE.Vector3(0, 0.14, 2.7);
      let slot = this.queueActors.get(ord.id);
      if (!slot) {
        const seed = ord.slotIndex + ord.customerName.length;
        const hw = headwearOptions[seed % headwearOptions.length];
        const human = this.buildStylizedHuman({
          shirtColor: shirtColors[ord.slotIndex % shirtColors.length],
          pantsColor: seed % 2 === 0 ? '#334155' : '#1E293B',
          skinColor: SKIN_PALETTE[seed % SKIN_PALETTE.length],
          headwear: hw,
          headwearColor: hw === 'hijab' ? HIJAB_PALETTE[seed % HIJAB_PALETTE.length] : HAIR_PALETTE[seed % HAIR_PALETTE.length],
          hasBackpack: seed % 3 === 0,
        });

        const ring = new THREE.Mesh(
          this.mats.ring(0.46, 0.66, 20),
          new THREE.MeshBasicMaterial({
            color: '#16A34A',
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.9,
          }),
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.04;
        human.group.add(ring);

        const hitbox = new THREE.Mesh(this.mats.cyl(0.68, 0.68, 2.35, 8), this.sharedHitboxMat);
        hitbox.position.y = 1.18;
        human.group.add(hitbox);

        // Spawn at sidewalk edge so customer visibly walks up to the cart/stall!
        const startPos = new THREE.Vector3(anchor.x + (ord.slotIndex % 2 === 0 ? -3.2 : 3.2), anchor.y, 6.1);
        human.group.position.copy(startPos);
        this.queueGroup.add(human.group);

        slot = {
          orderId: ord.id,
          group: human.group,
          leftLeg: human.leftLeg,
          rightLeg: human.rightLeg,
          leftArm: human.leftArm,
          rightArm: human.rightArm,
          ring,
          hitbox,
          curPos: startPos,
          targetPos: anchor.clone(),
          walkPhase: ord.slotIndex * 1.4,
        };
        this.queueActors.set(ord.id, slot);
      } else {
        slot.targetPos.copy(anchor);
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
    return new THREE.Vector3(slot.curPos.x, slot.curPos.y + 2.02, slot.curPos.z);
  }

  private initAmbientWalkers() {
    const shirtPalette = [
      new THREE.Color('#E76F51'),
      new THREE.Color('#2A9D8F'),
      new THREE.Color('#3B82F6'),
      new THREE.Color('#F4A261'),
      new THREE.Color('#8B5CF6'),
      new THREE.Color('#EC4899'),
      new THREE.Color('#16A34A'),
    ];
    const hairColors = [
      new THREE.Color('#221E20'),
      new THREE.Color('#0F766E'),
      new THREE.Color('#2D2320'),
      new THREE.Color('#B45309'),
    ];
    const skinMat = this.mats.solid('#EBC09D', 0.78);
    const hairMat = this.mats.solid('#FFFFFF', 0.84);
    const pantsMat = this.mats.solid('#2E3A4B', 0.82);
    const shirtMat = this.mats.solid('#FFFFFF', 0.74);

    // 5 InstancedMesh draw calls total for ALL 14 animated sidewalk pedestrians with alternating leg stride!
    const legGeo = this.mats.capsule(0.072, 0.42, 4, 6);
    const torsoGeo = this.mats.capsule(0.21, 0.4, 4, 8);
    this.walkerLeftLegInst = new THREE.InstancedMesh(legGeo, pantsMat, AMBIENT_COUNT);
    this.walkerRightLegInst = new THREE.InstancedMesh(legGeo, pantsMat, AMBIENT_COUNT);
    this.walkerBodyInst = new THREE.InstancedMesh(torsoGeo, shirtMat, AMBIENT_COUNT);
    this.walkerHeadInst = new THREE.InstancedMesh(this.mats.sphere(0.2, 10, 8), skinMat, AMBIENT_COUNT);
    this.walkerHairInst = new THREE.InstancedMesh(this.sharedHairCapGeo, hairMat, AMBIENT_COUNT);

    this.walkerBodyInst.castShadow = true;
    this.walkerHeadInst.castShadow = true;
    this.shadowCasters.push(this.walkerBodyInst, this.walkerHeadInst);
    this.walkerLeftLegInst.frustumCulled = false;
    this.walkerRightLegInst.frustumCulled = false;
    this.walkerBodyInst.frustumCulled = false;
    this.walkerHeadInst.frustumCulled = false;
    this.walkerHairInst.frustumCulled = false;

    for (let i = 0; i < AMBIENT_COUNT; i++) {
      const startX = -26 + i * 4.0;
      const startZ = i % 2 === 0 ? 6.2 : 14.1;
      const target = this.pickAmbientWaypoint();
      this.walkers.push({
        x: startX,
        z: startZ,
        rotY: 0,
        targetX: target[0],
        targetZ: target[1],
        speed: 1.5 + (i % 4) * 0.24,
        phase: i * 1.15,
        pauseTimer: 0,
      });
      this.walkerBodyInst.setColorAt(i, shirtPalette[i % shirtPalette.length]);
      this.walkerHairInst.setColorAt(i, hairColors[i % hairColors.length]);
    }
    if (this.walkerBodyInst.instanceColor) this.walkerBodyInst.instanceColor.needsUpdate = true;
    if (this.walkerHairInst.instanceColor) this.walkerHairInst.instanceColor.needsUpdate = true;

    this.group.add(
      this.walkerLeftLegInst,
      this.walkerRightLegInst,
      this.walkerBodyInst,
      this.walkerHeadInst,
      this.walkerHairInst,
    );
    this.syncAmbientMatrices();
  }

  private pickAmbientWaypoint(): [number, number] {
    const spots: [number, number][] = [
      [-24, 6.2],
      [-10, 6.2],
      [10, 6.2],
      [24, 6.2],
      [-20, 14.1],
      [0, 14.1],
      [20, 14.1],
    ];
    const [bx, bz] = spots[Math.floor(Math.random() * spots.length)];
    return [bx + (Math.random() - 0.5) * 3.0, bz + (Math.random() - 0.5) * 0.65];
  }

  private syncAmbientMatrices() {
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i];
      const walking = w.pauseTimer <= 0;
      const stride = walking ? Math.sin(w.phase) * 0.42 : 0;
      const bob = walking ? Math.abs(Math.sin(w.phase)) * 0.08 : 0;
      const baseY = 0.16 + bob;
      const cosR = Math.cos(w.rotY);
      const sinR = Math.sin(w.rotY);

      // Left & Right Legs swinging alternately along travel heading
      this.dummy.scale.set(1, 1, 1);
      this.dummy.rotation.set(stride, w.rotY, 0, 'YXZ');
      this.dummy.position.set(w.x - cosR * 0.1, baseY + 0.34, w.z + sinR * 0.1);
      this.dummy.updateMatrix();
      this.walkerLeftLegInst.setMatrixAt(i, this.dummy.matrix);

      this.dummy.rotation.set(-stride, w.rotY, 0, 'YXZ');
      this.dummy.position.set(w.x + cosR * 0.1, baseY + 0.34, w.z - sinR * 0.1);
      this.dummy.updateMatrix();
      this.walkerRightLegInst.setMatrixAt(i, this.dummy.matrix);

      // Torso (slightly flattened front-to-back for human proportion)
      this.dummy.rotation.set(0, w.rotY, 0);
      this.dummy.scale.set(1.02, 1, 0.72);
      this.dummy.position.set(w.x, baseY + 0.96, w.z);
      this.dummy.updateMatrix();
      this.walkerBodyInst.setMatrixAt(i, this.dummy.matrix);

      // Head & Hair/Hijab
      this.dummy.scale.set(0.96, 1.05, 0.98);
      this.dummy.position.set(w.x, baseY + 1.48, w.z);
      this.dummy.updateMatrix();
      this.walkerHeadInst.setMatrixAt(i, this.dummy.matrix);

      this.dummy.scale.set(1, 1, 1);
      this.dummy.position.set(w.x, baseY + 1.51, w.z);
      this.dummy.updateMatrix();
      this.walkerHairInst.setMatrixAt(i, this.dummy.matrix);
    }
    this.walkerLeftLegInst.instanceMatrix.needsUpdate = true;
    this.walkerRightLegInst.instanceMatrix.needsUpdate = true;
    this.walkerBodyInst.instanceMatrix.needsUpdate = true;
    this.walkerHeadInst.instanceMatrix.needsUpdate = true;
    this.walkerHairInst.instanceMatrix.needsUpdate = true;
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
    const configs: {
      kind: 'angkot' | 'mpv' | 'pickup' | 'ojol_motor' | 'motor';
      color: string;
      jacket?: string;
      helmet?: string;
      laneZ: number;
      dir: 1 | -1;
      startX: number;
      speed: number;
    }[] = [
      { kind: 'angkot', color: '#29B6F6', laneZ: 8.75, dir: -1, startX: 24, speed: 6.0 },
      { kind: 'mpv', color: '#DC2626', laneZ: 11.25, dir: 1, startX: -30, speed: 7.4 },
      { kind: 'ojol_motor', color: '#16A34A', jacket: '#16A34A', helmet: '#16A34A', laneZ: 8.38, dir: -1, startX: 6, speed: 9.0 },
      { kind: 'pickup', color: '#F59E0B', laneZ: 11.25, dir: 1, startX: -6, speed: 6.3 },
      { kind: 'motor', color: '#E11D48', jacket: '#1E293B', helmet: '#F8FAFC', laneZ: 11.62, dir: 1, startX: 18, speed: 9.4 },
      { kind: 'motor', color: '#F8FAFC', jacket: '#2563EB', helmet: '#1E293B', laneZ: 8.42, dir: -1, startX: -16, speed: 8.6 },
    ];

    for (let idx = 0; idx < configs.length; idx++) {
      const cfg = configs[idx];
      let g: THREE.Group;
      let wheels: THREE.Object3D[] = [];
      let wheelRadius = 0.3;
      const isMotor = cfg.kind === 'motor' || cfg.kind === 'ojol_motor';

      if (isMotor) {
        const res = this.buildScooterRig(
          cfg.kind === 'ojol_motor' ? 'ojol' : 'civilian',
          cfg.color,
          cfg.jacket ?? '#1E293B',
          cfg.helmet ?? '#1E293B',
        );
        g = res.group;
        wheels = res.wheels;
        wheelRadius = 0.29;
      } else {
        g = new THREE.Group();
        const paint = this.mats.solid(cfg.color, 0.34, 0.22);

        if (cfg.kind === 'angkot') {
          // Authentic Indonesian Blue Angkot Minivan (Cab, Roof Route Sign, Striped Skirt, Side Windows, Bumpers, 4 Wheels)
          const lower = new THREE.Mesh(this.mats.box(3.75, 0.78, 1.72), paint);
          lower.position.set(0, 0.68, 0);
          lower.castShadow = true;
          const stripe = new THREE.Mesh(this.mats.box(3.78, 0.16, 1.75), this.mats.solid('#FACC15', 0.45));
          stripe.position.set(0, 0.52, 0);
          const upper = new THREE.Mesh(this.mats.box(3.48, 0.82, 1.62), paint);
          upper.position.set(-0.1, 1.44, 0);
          upper.castShadow = true;
          const glassBand = new THREE.Mesh(this.mats.box(3.3, 0.56, 1.66), this.mats.matTintedGlass);
          glassBand.position.set(-0.08, 1.44, 0);
          const frontGlass = new THREE.Mesh(this.mats.box(0.18, 0.62, 1.46), this.mats.matTintedGlass);
          frontGlass.position.set(1.66, 1.42, 0);
          frontGlass.rotation.z = 0.22;
          const roofSign = new THREE.Mesh(this.mats.box(0.45, 0.22, 0.92), this.mats.solid('#FDE047', 0.35));
          roofSign.position.set(1.0, 1.94, 0);
          const bumperF = new THREE.Mesh(this.mats.box(0.16, 0.22, 1.76), this.mats.matRubber);
          bumperF.position.set(1.9, 0.38, 0);
          const bumperR = new THREE.Mesh(this.mats.box(0.14, 0.22, 1.76), this.mats.matRubber);
          bumperR.position.set(-1.9, 0.38, 0);
          const hl = new THREE.Mesh(this.mats.box(0.08, 0.16, 1.32), this.mats.matHeadlight);
          hl.position.set(1.88, 0.74, 0);
          const tl = new THREE.Mesh(this.mats.box(0.08, 0.16, 1.32), this.mats.matTaillight);
          tl.position.set(-1.88, 0.74, 0);
          this.shadowCasters.push(lower, upper);
          g.add(lower, stripe, upper, glassBand, frontGlass, roofSign, bumperF, bumperR, hl, tl);
        } else if (cfg.kind === 'pickup') {
          // Utility Delivery Pickup Truck (L300 / GranMax Bak) carrying supply crates & gallons!
          const chassis = new THREE.Mesh(this.mats.box(3.65, 0.44, 1.68), this.mats.matDarkMetal);
          chassis.position.set(0, 0.48, 0);
          const cab = new THREE.Mesh(this.mats.box(1.42, 1.32, 1.66), paint);
          cab.position.set(1.06, 1.15, 0);
          cab.castShadow = true;
          const cabGlass = new THREE.Mesh(this.mats.box(0.14, 0.56, 1.48), this.mats.matTintedGlass);
          cabGlass.position.set(1.78, 1.4, 0);
          cabGlass.rotation.z = 0.14;
          const bed = new THREE.Mesh(this.mats.box(2.12, 0.52, 1.66), this.mats.solid('#334155', 0.7));
          bed.position.set(-0.76, 0.9, 0);
          bed.castShadow = true;
          // Cargo crates & blue water gallons inside pickup bed
          const crateA = new THREE.Mesh(this.mats.box(0.75, 0.55, 0.75), this.mats.matWood);
          crateA.position.set(-0.35, 1.24, -0.32);
          const crateB = new THREE.Mesh(this.mats.box(0.7, 0.46, 0.72), this.mats.solid('#D97706', 0.65));
          crateB.position.set(-1.18, 1.18, 0.25);
          const gallon = new THREE.Mesh(this.mats.cyl(0.22, 0.22, 0.5, 10), this.mats.solid('#38BDF8', 0.25));
          gallon.position.set(-0.38, 1.22, 0.42);
          const hl = new THREE.Mesh(this.mats.box(0.08, 0.16, 1.3), this.mats.matHeadlight);
          hl.position.set(1.8, 0.76, 0);
          const tl = new THREE.Mesh(this.mats.box(0.08, 0.14, 1.32), this.mats.matTaillight);
          tl.position.set(-1.84, 0.7, 0);
          this.shadowCasters.push(cab, bed);
          g.add(chassis, cab, cabGlass, bed, crateA, crateB, gallon, hl, tl);
        } else {
          // Modern Compact MPV / Sedan (sloped hood, sculpted cabin, tinted windows, mirrors, bumpers, headlights/taillights)
          const body = new THREE.Mesh(this.mats.box(3.55, 0.66, 1.68), paint);
          body.position.set(0, 0.62, 0);
          body.castShadow = true;
          const cabin = new THREE.Mesh(this.mats.box(2.05, 0.64, 1.52), paint);
          cabin.position.set(-0.22, 1.22, 0);
          cabin.castShadow = true;
          const sideGlass = new THREE.Mesh(this.mats.box(1.82, 0.46, 1.56), this.mats.matTintedGlass);
          sideGlass.position.set(-0.22, 1.22, 0);
          const frontWin = new THREE.Mesh(this.mats.box(0.14, 0.58, 1.44), this.mats.matTintedGlass);
          frontWin.position.set(0.84, 1.18, 0);
          frontWin.rotation.z = 0.45;
          const grille = new THREE.Mesh(this.mats.box(0.08, 0.24, 0.92), this.mats.matChrome);
          grille.position.set(1.78, 0.58, 0);
          const hl = new THREE.Mesh(this.mats.box(0.08, 0.16, 1.38), this.mats.matHeadlight);
          hl.position.set(1.78, 0.74, 0);
          const tl = new THREE.Mesh(this.mats.box(0.08, 0.16, 1.38), this.mats.matTaillight);
          tl.position.set(-1.78, 0.74, 0);
          this.shadowCasters.push(body, cabin);
          g.add(body, cabin, sideGlass, frontWin, grille, hl, tl);
        }

        // 4 Rotating Alloy-Rim Rubber Wheels
        for (const [wx, wz] of [
          [-1.12, -0.84],
          [1.12, -0.84],
          [-1.12, 0.84],
          [1.12, 0.84],
        ]) {
          const w = this.buildCarWheel(wheelRadius);
          w.position.set(wx, wheelRadius, wz);
          g.add(w);
          wheels.push(w);
        }
      }

      g.position.set(cfg.startX, 0.08, cfg.laneZ);
      g.rotation.y = cfg.dir === 1 ? 0 : Math.PI;
      this.group.add(g);
      this.vehicles.push({
        group: g,
        wheels,
        wheelRadius,
        isMotor,
        laneZ: cfg.laneZ,
        dir: cfg.dir,
        speed: cfg.speed,
        bobPhase: idx * 1.7,
      });
    }
  }

  private initRushOrderActor(): ActiveRushOrder {
    const g = new THREE.Group();
    g.name = 'interactive_rush_order';

    const ring = new THREE.Mesh(
      this.mats.ring(0.92, 1.34, 24),
      new THREE.MeshBasicMaterial({ color: '#10B981', side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    g.add(ring);

    // 1. Detailed Realistic Gojek / Ojol Scooter + Helmeted Rider + Insulated Thermal Box
    const ojolBuilt = this.buildScooterRig('ojol', '#16A34A', '#16A34A', '#16A34A');
    this.ojolActorModel = ojolBuilt.group;
    this.ojolActorModel.rotation.y = -0.35; // Angled stylishly toward curb & camera!
    g.add(this.ojolActorModel);

    // 2. Detailed VIP Food Vlogger Retro Scooter + Gold Helmet + Vlog Camera Rig
    const vipBuilt = this.buildScooterRig('vip', '#F59E0B', '#D97706', '#EAB308');
    this.vipActorModel = vipBuilt.group;
    this.vipActorModel.rotation.y = -0.35;
    this.vipActorModel.visible = false;
    g.add(this.vipActorModel);

    const beacon = new THREE.Mesh(this.sharedBeaconGeo, this.sharedBeaconMat);
    beacon.scale.set(1.55, 1.55, 1.55);
    beacon.position.y = 2.75;

    const hitbox = new THREE.Mesh(this.mats.cyl(1.25, 1.25, 3.2, 10), this.sharedHitboxMat);
    hitbox.position.y = 1.6;
    hitbox.userData.pick = {
      kind: 'ojol',
      id: 'rush_order',
      label: '🛵 Order Kilat Ojol!',
      sublabel: 'KLIK SEKARANG untuk bonus tunai + Kombo!',
    } satisfies Interactive3DPick;
    this.rushHitbox = hitbox;
    this.interactivePicks.push(hitbox);

    g.add(beacon, hitbox);
    const pos = new THREE.Vector3(2.4, 0.16, 5.85);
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

  /** Spawns an immediate Ojol or VIP Rush actor in front of the property (useful for showcase/QA). */
  public previewRushOrder(kind: 'ojol' | 'vip' = 'ojol', x = 2.4) {
    const ro = this.rushOrder;
    ro.kind = kind;
    ro.position.set(x, 0.16, 5.85);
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
    this.rushOrder.active = false;
    this.rushOrder.group.visible = false;
    this.rushOrder.cooldown = 16 + Math.random() * 8;
    return kind;
  }

  public update(
    dt: number,
    elapsed: number,
    trafficSpeedMult: number,
    storyChapter: number,
    hasStock: boolean,
    mascotCat?: THREE.Group,
  ) {
    const clampedDt = Math.min(dt, 0.08);
    const moveMult = Math.min(2.0, 0.8 + trafficSpeedMult * 0.3);

    // 1. Animate Active Queued Customers with natural opposite arm & leg stride!
    for (const slot of this.queueActors.values()) {
      const dx = slot.targetPos.x - slot.curPos.x;
      const dz = slot.targetPos.z - slot.curPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.08) {
        const step = Math.min(dist, 2.85 * clampedDt);
        slot.curPos.x += (dx / dist) * step;
        slot.curPos.z += (dz / dist) * step;
        slot.walkPhase += clampedDt * 10.5;
        const swing = Math.sin(slot.walkPhase) * 0.52;
        slot.group.rotation.y = Math.atan2(dx, dz);
        slot.leftLeg.rotation.x = swing;
        slot.rightLeg.rotation.x = -swing;
        slot.leftArm.rotation.x = -swing * 0.72;
        slot.rightArm.rotation.x = swing * 0.72;
        slot.group.position.set(
          slot.curPos.x,
          slot.curPos.y + Math.abs(Math.sin(slot.walkPhase)) * 0.055,
          slot.curPos.z,
        );
      } else {
        // Arrived at counter -> face north (-Z) toward cart/stalls & gentle waiting idle motion
        slot.group.rotation.y = Math.PI;
        slot.leftLeg.rotation.x = 0;
        slot.rightLeg.rotation.x = 0;
        slot.leftArm.rotation.x = Math.sin(elapsed * 2.4 + slot.walkPhase) * 0.06;
        slot.rightArm.rotation.x = -Math.sin(elapsed * 2.4 + slot.walkPhase) * 0.06;
        slot.group.position.set(slot.curPos.x, slot.curPos.y, slot.curPos.z);
        const pulse = 1 + Math.sin(elapsed * 5.0 + slot.walkPhase) * 0.1;
        slot.ring.scale.set(pulse, pulse, 1);
      }
    }

    // 2. Story NPC Beacons bobbing
    for (const npc of this.storyNpcs) {
      if (npc.group.visible && npc.beacon.visible) {
        npc.beacon.position.y = 2.24 + Math.sin(elapsed * 4.5) * 0.16;
        npc.beacon.rotation.y = elapsed * 2.4;
      }
    }

    // 3. Ambient Walkers
    for (const w of this.walkers) {
      if (w.pauseTimer > 0) {
        w.pauseTimer -= clampedDt;
        continue;
      }
      const dx = w.targetX - w.x;
      const dz = w.targetZ - w.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.35) {
        w.pauseTimer = 0.8 + Math.random() * 2.0;
        const [nx, nz] = this.pickAmbientWaypoint();
        w.targetX = nx;
        w.targetZ = nz;
      } else {
        const step = w.speed * moveMult * clampedDt;
        w.x += (dx / dist) * step;
        w.z += (dz / dist) * step;
        w.phase += clampedDt * 9.5 * moveMult;
        w.rotY = Math.atan2(dx, dz);
      }
    }
    this.syncAmbientMatrices();

    // 4. Road Vehicles & Motorcycles with Rotating Wheels & Subtle Engine Suspension Bob
    for (const v of this.vehicles) {
      const dx = v.speed * clampedDt;
      v.group.position.x += v.dir * dx;
      if (v.dir === 1 && v.group.position.x > 48) v.group.position.x = -48;
      if (v.dir === -1 && v.group.position.x < -48) v.group.position.x = 48;

      const wheelRot = -(dx / v.wheelRadius);
      for (let wi = 0; wi < v.wheels.length; wi++) {
        v.wheels[wi].rotation.z += wheelRot;
      }
      if (v.isMotor) {
        v.group.position.y = 0.08 + Math.sin(elapsed * 16 + v.bobPhase) * 0.015;
      }
    }

    // 5. Rush Order (Ojol/VIP) — starts arriving smoothly once player has stock (faster from Bab 1+)
    const ro = this.rushOrder;
    if (ro.active) {
      ro.timer -= clampedDt;
      const pulse = 1 + Math.sin(elapsed * 6.2) * 0.16;
      ro.ring.scale.set(pulse, pulse, 1);
      ro.beacon.position.y = 2.72 + Math.sin(elapsed * 5.0) * 0.22;
      ro.beacon.rotation.y = elapsed * 2.8;
      // Subtle idling engine rumble on parked Ojol/VIP scooter!
      const idleY = Math.sin(elapsed * 22) * 0.012;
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
        const spots = [-3.6, -1.2, 1.8, 3.4];
        this.previewRushOrder(isVip ? 'vip' : 'ojol', spots[Math.floor(Math.random() * spots.length)]);
        ro.timer = 26;
      }
    }

    // 6. Pooled Golden Coin Particles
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

    // 7. Mascot Kucing Oren subtle playful tail wag & idle breath
    if (mascotCat && mascotCat.visible) {
      this.catAngle += clampedDt * 3.8;
      const tail = mascotCat.getObjectByName('cat_tail');
      if (tail) tail.rotation.z = Math.sin(this.catAngle) * 0.42;
      mascotCat.position.y = 0.14 + Math.abs(Math.sin(this.catAngle * 0.5)) * 0.05;
    }
  }

  public dispose() {
    disposeGroupChildren(this.queueGroup);
    disposeGroupChildren(this.crewGroup);
    disposeGroupChildren(this.npcGroup);
    this.sharedHairCapGeo.dispose();
    this.sharedBeaconGeo.dispose();
    this.sharedHitboxMat.dispose();
    this.sharedBeaconMat.dispose();
    this.coinsMesh.geometry.dispose();
    (this.coinsMesh.material as THREE.Material).dispose();
  }
}
