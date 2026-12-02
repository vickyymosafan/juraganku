import * as THREE from 'three';
import {
  applyWalkPoseToRig,
  attachCarriedProp,
  computeWalkPose,
  HumanRigLibrary,
  type ArticulatedHumanRig,
  type CarriedPropKind,
  type HeadwearKind,
  type HumanAnimator,
  type HumanAppearance,
  type WalkPose,
} from '../../scene/humanRig';
import { addInstanced, disposeGroupChildren, type MaterialLibrary } from '../../scene/materials';
import { SITUBONDO_SPATIAL } from './SitubondoSpatial';
import type { PanturaConvoyOffer, SitubondoBuildingId, SitubondoPick } from './types';

type VehicleKind = 'mpv' | 'angkot' | 'pickup' | 'motor' | 'ojol' | 'becak' | 'bus';

interface RoadVehicle {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  wheelRadius: number;
  route: 'pantura_east' | 'pantura_west' | 'ring_clockwise' | 'bundaran_loop';
  progress: number;
  speed: number;
  prevPos: THREE.Vector3;
}

interface WalkingCitizen {
  rig: ArticulatedHumanRig;
  path: 'jogging_rect' | 'promenade_line' | 'masjid_plaza' | 'sidewalk_west';
  progress: number;
  speed: number;
  walkPhase: number;
  seed: number;
}

interface AnimatedCitizen {
  rig: ArticulatedHumanRig;
  animator: HumanAnimator;
  beacon?: THREE.Mesh;
  seed: number;
}

const SKIN_PALETTE = ['#ECC09E', '#DFAC86', '#F1C7A5', '#CE966F'];
const HAIR_PALETTE = ['#1F1B1C', '#2E2320', '#18181B', '#3A2A22'];
const HIJAB_PALETTE = ['#0F766E', '#15803D', '#B45309', '#9D174D', '#1D4ED8', '#047857'];
const SHIRT_PALETTE = [
  '#F8FAFC',
  '#15803D',
  '#2563EB',
  '#E76F51',
  '#2A9D8F',
  '#D97706',
  '#7C3AED',
  '#DB2777',
  '#0284C7',
  '#0F766E',
];
const PANTS_PALETTE = ['#1E293B', '#334155', '#27272A', '#374151', '#1F2937'];

/**
 * Photorealistic Map 1 Distrik Kalibaru-Grade Traffic & Articulated Crowd System for Alun-Alun Situbondo:
 * - Authentic Indonesian vehicles facing +Z forward with clearcoat metallic paint, spinning wheels+chrome rims,
 *   glowing headlights/taillights, mirrors, plates:
 *   1. Sculpted Motor Matic & Ojol with anatomically proportioned helmeted human riders
 *   2. Clearcoat Indonesian MPV / City Cars
 *   3. Sky-blue & yellow Situbondo Angkot
 *   4. Pickup L300/Carry loaded with Situbondo produce crates, rice sacks & water gallons
 *   5. Classic East Java Situbondo Becak with striped canopy & pedicab driver
 *   6. Hero Clickable Bus Pariwisata Pantura with custom Situbondo livery, horn mirrors & spinning wheels
 * - 34 Articulated Realistic Humans via Map 1's HumanRigLibrary:
 *   - 24 biomechanically walking citizens (peci, hijab, batik, sporty joggers, carried cups/bags)
 *   - 6 relaxed seated visitors on park benches & cafe terraces
 *   - 4 interactive Situbondo Story NPCs (Cak Fajar, Ust. Hasyim, Mbak Dinda, Pak Sekda)
 */
export class SitubondoTrafficSystem {
  public readonly group = new THREE.Group();
  private mats: MaterialLibrary;
  private humanLib: HumanRigLibrary;
  private vehicles: RoadVehicle[] = [];
  private walkers: WalkingCitizen[] = [];
  private animatedCitizens: AnimatedCitizen[] = [];

  private touristBus!: THREE.Group;
  private busWheels: THREE.Object3D[] = [];
  private busBeacon!: THREE.Mesh;
  private busAngle = 0;
  private busPos = new THREE.Vector3(48, 0.1, -45);
  private busPrevPos = new THREE.Vector3(48, 0.1, -45);
  private currentConvoyId: string | null = null;

  private paintMats = new Map<string, THREE.MeshPhysicalMaterial>();
  private disposables: { dispose: () => void }[] = [];
  private walkPoseScratch: WalkPose = {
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
  private animAccum = 0;

  constructor(scene: THREE.Scene, mats: MaterialLibrary, pickables: THREE.Object3D[]) {
    this.mats = mats;
    this.humanLib = new HumanRigLibrary();
    this.group.name = 'situbondo_traffic_and_crowd';
    scene.add(this.group);

    this.initRoadVehicles();
    this.initHeroPanturaBus(pickables);
    this.initArticulatedWalkers();
    this.initSeatedVisitors();
    this.initStoryNpcs(pickables);
  }

  private getClearcoatPaint(color: string): THREE.MeshPhysicalMaterial {
    let m = this.paintMats.get(color);
    if (!m) {
      m = new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.22,
        metalness: 0.34,
        clearcoat: 0.92,
        clearcoatRoughness: 0.1,
        envMapIntensity: 1.5,
      });
      this.paintMats.set(color, m);
    }
    return m;
  }

  private createWheel(radius: number, width: number, isScooter = false): THREE.Group {
    const wg = new THREE.Group();
    if (isScooter) {
      const tire = new THREE.Mesh(this.mats.torus(radius, width * 0.5, 8, 16), this.mats.matRubber);
      tire.rotation.y = Math.PI / 2;
      const rim = new THREE.Mesh(this.mats.cyl(radius * 0.68, radius * 0.68, width * 0.72, 10), this.mats.matChrome);
      rim.rotation.z = Math.PI / 2;
      wg.add(tire, rim);
    } else {
      const tire = new THREE.Mesh(this.mats.cyl(radius, radius, width, 14), this.mats.matRubber);
      tire.rotation.z = Math.PI / 2;
      const rim = new THREE.Mesh(this.mats.cyl(radius * 0.62, radius * 0.62, width + 0.025, 10), this.mats.matChrome);
      rim.rotation.z = Math.PI / 2;
      const hub = new THREE.Mesh(this.mats.cyl(radius * 0.22, radius * 0.22, width + 0.045, 8), this.mats.matDarkMetal);
      hub.rotation.z = Math.PI / 2;
      wg.add(tire, rim, hub);
    }
    return wg;
  }

  /**
   * Builds a Map 1-grade sculpted Indonesian Motor Matic / Ojol with helmeted human rider (facing +Z forward!).
   */
  private buildScooterWithRider(
    isOjol: boolean,
    color: string,
    jacketColor: string,
    helmetColor: string,
  ): { group: THREE.Group; wheels: THREE.Object3D[]; wheelRadius: number } {
    const g = new THREE.Group();
    const paint = this.getClearcoatPaint(color);
    const jacketMat = this.mats.solid(jacketColor, 0.78);
    const jeansMat = this.mats.solid('#1E293B', 0.86);
    const skinMat = this.mats.solid('#E6B792', 0.68);
    const helmetMat = this.getClearcoatPaint(helmetColor);
    const visorMat = this.mats.solid('#0F172A', 0.12, 0.55);

    const wheels: THREE.Object3D[] = [];
    for (const wz of [0.64, -0.58]) {
      const w = this.createWheel(0.24, 0.14, true);
      w.position.set(0, 0.29, wz);
      g.add(w);
      wheels.push(w);
    }

    // Chrome Front Forks, Fender & Angled Motor Matic Fairing (facing +Z)
    addInstanced(g, this.mats.cyl(0.024, 0.024, 0.68, 6), this.mats.matChrome, [
      { pos: [-0.09, 0.6, 0.54], rotX: -0.28 },
      { pos: [0.09, 0.6, 0.54], rotX: -0.28 },
    ]);
    const frontFender = new THREE.Mesh(this.mats.box(0.18, 0.08, 0.34), paint);
    frontFender.position.set(0, 0.56, 0.64);
    frontFender.rotation.x = 0.2;

    const frontShield = new THREE.Mesh(this.mats.box(0.44, 0.64, 0.32), paint);
    frontShield.position.set(0, 0.72, 0.45);
    frontShield.rotation.x = -0.24;
    frontShield.castShadow = true;

    const headlight = new THREE.Mesh(this.mats.box(0.26, 0.15, 0.08), this.mats.matHeadlight);
    headlight.position.set(0, 0.88, 0.6);
    headlight.rotation.x = -0.24;

    const visor = new THREE.Mesh(this.mats.box(0.34, 0.26, 0.06), visorMat);
    visor.position.set(0, 1.12, 0.42);
    visor.rotation.x = -0.36;

    const handlebar = new THREE.Mesh(this.mats.cyl(0.022, 0.022, 0.74, 8), this.mats.matDarkMetal);
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, 1.04, 0.33);

    addInstanced(g, this.mats.box(0.12, 0.09, 0.07), this.mats.matDarkMetal, [
      { pos: [-0.28, 1.22, 0.36] },
      { pos: [0.28, 1.22, 0.36] },
    ]);

    const floorboard = new THREE.Mesh(this.mats.box(0.46, 0.12, 0.62), this.mats.matRubber);
    floorboard.position.set(0, 0.34, 0.08);

    const rearBody = new THREE.Mesh(this.mats.box(0.44, 0.38, 0.84), paint);
    rearBody.position.set(0, 0.62, -0.42);
    rearBody.rotation.x = 0.06;
    rearBody.castShadow = true;

    const seat = new THREE.Mesh(this.mats.box(0.36, 0.14, 0.76), this.mats.solid('#1E293B', 0.82));
    seat.position.set(0, 0.84, -0.34);

    const muffler = new THREE.Mesh(this.mats.cyl(0.055, 0.065, 0.58, 8), this.mats.matChrome);
    muffler.rotation.x = Math.PI / 2 + 0.18;
    muffler.position.set(-0.24, 0.34, -0.5);

    const plate = new THREE.Mesh(this.mats.box(0.22, 0.1, 0.02), this.mats.matDarkMetal);
    plate.position.set(0, 0.55, -0.88);
    const taillight = new THREE.Mesh(this.mats.box(0.24, 0.12, 0.06), this.mats.matTaillight);
    taillight.position.set(0, 0.72, -0.86);

    g.add(frontFender, frontShield, headlight, visor, handlebar, floorboard, rearBody, seat, muffler, plate, taillight);

    if (isOjol) {
      const box = new THREE.Mesh(this.mats.box(0.52, 0.48, 0.54), this.mats.solid('#16A34A', 0.4, 0.12));
      box.position.set(0, 1.16, -0.76);
      box.castShadow = true;
      const stripe = new THREE.Mesh(this.mats.box(0.54, 0.1, 0.56), this.mats.matWhite);
      stripe.position.set(0, 1.22, -0.76);
      g.add(box, stripe);
    }

    // Anatomically Proportioned Seated Helmeted Human Rider (using Map 1 HumanRigLibrary geometries!)
    const riderTorso = new THREE.Mesh(this.humanLib.torsoGeo, jacketMat);
    riderTorso.position.set(0, 0.9, -0.24);
    riderTorso.rotation.x = 0.2;
    riderTorso.castShadow = true;

    addInstanced(g, this.mats.capsule(0.048, 0.38, 4, 6), jacketMat, [
      { pos: [-0.24, 1.16, 0.06], rotX: -1.08, rotY: 0.2 },
      { pos: [0.24, 1.16, 0.06], rotX: -1.08, rotY: -0.2 },
    ]);
    addInstanced(g, this.mats.sphere(0.044, 6, 6), skinMat, [
      { pos: [-0.29, 1.04, 0.31] },
      { pos: [0.29, 1.04, 0.31] },
    ]);
    addInstanced(g, this.mats.capsule(0.065, 0.34, 4, 6), jeansMat, [
      { pos: [-0.17, 0.82, -0.04], rotX: 1.16 },
      { pos: [0.17, 0.82, -0.04], rotX: 1.16 },
      { pos: [-0.19, 0.57, 0.14], rotX: -0.18 },
      { pos: [0.19, 0.57, 0.14], rotX: -0.18 },
    ]);
    addInstanced(g, this.humanLib.shoeGeo, this.humanLib.matShoe, [
      { pos: [-0.19, 0.45, 0.17] },
      { pos: [0.19, 0.45, 0.17] },
    ]);

    const riderHead = new THREE.Mesh(this.humanLib.headGeo, skinMat);
    riderHead.position.set(0, 1.4, -0.12);
    const helmet = new THREE.Mesh(this.mats.sphere(0.155, 12, 10), helmetMat);
    helmet.scale.set(0.98, 1.04, 1.08);
    helmet.position.set(0, 1.61, -0.13);
    helmet.castShadow = true;
    const helmetVisor = new THREE.Mesh(this.mats.box(0.25, 0.095, 0.12), visorMat);
    helmetVisor.position.set(0, 1.59, 0.0);

    g.add(riderTorso, riderHead, helmet, helmetVisor);
    return { group: g, wheels, wheelRadius: 0.24 };
  }

  /**
   * Builds a classic East Java Situbondo Becak (3 spoked wheels, striped sun canopy, cushioned cab & driver facing +Z).
   */
  private buildSitubondoBecak(color: string): { group: THREE.Group; wheels: THREE.Object3D[]; wheelRadius: number } {
    const g = new THREE.Group();
    const paint = this.getClearcoatPaint(color);
    const wheels: THREE.Object3D[] = [];
    for (const [wx, wz] of [
      [-0.58, 0.48],
      [0.58, 0.48],
      [0, -0.78],
    ]) {
      const w = this.createWheel(0.32, 0.08, true);
      w.position.set(wx, 0.34, wz);
      g.add(w);
      wheels.push(w);
    }

    const cab = new THREE.Mesh(this.mats.box(1.02, 0.62, 0.96), paint);
    cab.position.set(0, 0.68, 0.42);
    cab.castShadow = true;
    const cushion = new THREE.Mesh(this.mats.box(0.88, 0.16, 0.56), this.mats.solid('#991B1B', 0.78));
    cushion.position.set(0, 0.86, 0.32);
    const canopy = new THREE.Mesh(this.mats.box(1.08, 0.12, 1.05), this.mats.awning(color, '#FFF8EC'));
    canopy.position.set(0, 1.72, 0.32);
    canopy.rotation.x = 0.12;
    canopy.castShadow = true;
    for (const px of [-0.48, 0.48]) {
      const strut = new THREE.Mesh(this.mats.cyl(0.022, 0.022, 0.92, 6), this.mats.matDarkMetal);
      strut.position.set(px, 1.26, -0.02);
      g.add(strut);
    }
    const frameRear = new THREE.Mesh(this.mats.box(0.16, 0.44, 0.95), this.mats.matDarkMetal);
    frameRear.position.set(0, 0.58, -0.45);
    const headlamp = new THREE.Mesh(this.mats.sphere(0.07, 8, 6), this.mats.matHeadlight);
    headlamp.position.set(0, 0.72, 0.92);

    // Pedicab Driver wearing Batik Shirt & Black Peci!
    const driverTorso = new THREE.Mesh(this.humanLib.torsoGeo, this.mats.solid('#B45309', 0.8));
    driverTorso.position.set(0, 1.02, -0.62);
    driverTorso.rotation.x = 0.24;
    driverTorso.castShadow = true;
    const driverHead = new THREE.Mesh(this.humanLib.headGeo, this.mats.solid('#CE966F', 0.72));
    driverHead.position.set(0, 1.54, -0.52);
    const peci = new THREE.Mesh(this.mats.cyl(0.12, 0.13, 0.12, 10), this.mats.solid('#111827', 0.88));
    peci.position.set(0, 1.72, -0.52);

    g.add(cab, cushion, canopy, frameRear, headlamp, driverTorso, driverHead, peci);
    return { group: g, wheels, wheelRadius: 0.32 };
  }

  /**
   * Builds Map 1-grade MPV, Angkot, or Loaded Pickup (facing +Z forward, clearcoat paint, 4 spinning wheels).
   */
  private buildFourWheeler(
    kind: 'mpv' | 'angkot' | 'pickup',
    color: string,
  ): { group: THREE.Group; wheels: THREE.Object3D[]; wheelRadius: number } {
    const g = new THREE.Group();
    const paint = this.getClearcoatPaint(color);
    const wheels: THREE.Object3D[] = [];

    for (const [wx, wz] of [
      [-0.82, 1.14],
      [0.82, 1.14],
      [-0.82, -1.14],
      [0.82, -1.14],
    ]) {
      const w = this.createWheel(0.3, 0.22, false);
      w.position.set(wx, 0.3, wz);
      g.add(w);
      wheels.push(w);
    }

    if (kind === 'angkot') {
      const lower = new THREE.Mesh(this.mats.box(1.66, 0.78, 3.78), paint);
      lower.position.set(0, 0.68, 0);
      lower.castShadow = true;
      const stripe = new THREE.Mesh(this.mats.box(1.69, 0.18, 3.81), this.mats.solid('#FACC15', 0.38));
      stripe.position.set(0, 0.52, 0);
      const upper = new THREE.Mesh(this.mats.box(1.56, 0.82, 3.48), paint);
      upper.position.set(0, 1.44, -0.1);
      upper.castShadow = true;
      const glassBand = new THREE.Mesh(this.mats.box(1.6, 0.56, 3.3), this.mats.matTintedGlass);
      glassBand.position.set(0, 1.44, -0.08);
      const frontGlass = new THREE.Mesh(this.mats.box(1.4, 0.62, 0.18), this.mats.matTintedGlass);
      frontGlass.position.set(0, 1.42, 1.66);
      frontGlass.rotation.x = -0.22;
      const roofSign = new THREE.Mesh(this.mats.box(0.92, 0.22, 0.45), this.mats.solid('#FDE047', 0.35));
      roofSign.position.set(0, 1.94, 1.0);
      const bumperF = new THREE.Mesh(this.mats.box(1.7, 0.22, 0.16), this.mats.matRubber);
      bumperF.position.set(0, 0.38, 1.9);
      const bumperR = new THREE.Mesh(this.mats.box(1.7, 0.22, 0.14), this.mats.matRubber);
      bumperR.position.set(0, 0.38, -1.9);
      const hl = new THREE.Mesh(this.mats.box(1.28, 0.16, 0.08), this.mats.matHeadlight);
      hl.position.set(0, 0.74, 1.9);
      const tl = new THREE.Mesh(this.mats.box(1.28, 0.16, 0.08), this.mats.matTaillight);
      tl.position.set(0, 0.74, -1.9);
      addInstanced(g, this.mats.box(0.12, 0.14, 0.1), this.mats.matDarkMetal, [
        { pos: [-0.88, 1.18, 1.58] },
        { pos: [0.88, 1.18, 1.58] },
      ]);
      const plateF = new THREE.Mesh(this.mats.box(0.42, 0.12, 0.04), this.mats.solid('#FACC15', 0.45));
      plateF.position.set(0, 0.4, 1.98);
      g.add(lower, stripe, upper, glassBand, frontGlass, roofSign, bumperF, bumperR, hl, tl, plateF);
    } else if (kind === 'pickup') {
      const chassis = new THREE.Mesh(this.mats.box(1.62, 0.44, 3.68), this.mats.matDarkMetal);
      chassis.position.set(0, 0.48, 0);
      const cab = new THREE.Mesh(this.mats.box(1.6, 1.32, 1.44), paint);
      cab.position.set(0, 1.15, 1.06);
      cab.castShadow = true;
      const cabGlass = new THREE.Mesh(this.mats.box(1.42, 0.56, 0.14), this.mats.matTintedGlass);
      cabGlass.position.set(0, 1.4, 1.78);
      cabGlass.rotation.x = -0.14;
      const bed = new THREE.Mesh(this.mats.box(1.6, 0.52, 2.12), this.mats.solid('#334155', 0.72));
      bed.position.set(0, 0.9, -0.76);
      bed.castShadow = true;
      // Situbondo produce cargo: mango crates, rice sack & blue water gallons!
      const crateA = new THREE.Mesh(this.mats.box(0.72, 0.55, 0.75), this.mats.matWood);
      crateA.position.set(-0.32, 1.24, -0.35);
      const sack = new THREE.Mesh(this.mats.box(0.68, 0.44, 0.76), this.mats.matRiceSack);
      sack.position.set(0.28, 1.18, -1.16);
      const gallon = new THREE.Mesh(this.mats.cyl(0.22, 0.22, 0.5, 10), this.mats.matGalonBlue);
      gallon.position.set(0.4, 1.22, -0.38);
      const hl = new THREE.Mesh(this.mats.box(1.24, 0.16, 0.08), this.mats.matHeadlight);
      hl.position.set(0, 0.76, 1.82);
      const tl = new THREE.Mesh(this.mats.box(1.26, 0.14, 0.08), this.mats.matTaillight);
      tl.position.set(0, 0.7, -1.85);
      g.add(chassis, cab, cabGlass, bed, crateA, sack, gallon, hl, tl);
    } else {
      const body = new THREE.Mesh(this.mats.box(1.64, 0.66, 3.62), paint);
      body.position.set(0, 0.62, 0);
      body.castShadow = true;
      const cabin = new THREE.Mesh(this.mats.box(1.48, 0.64, 2.08), paint);
      cabin.position.set(0, 1.22, -0.22);
      cabin.castShadow = true;
      const sideGlass = new THREE.Mesh(this.mats.box(1.52, 0.46, 1.84), this.mats.matTintedGlass);
      sideGlass.position.set(0, 1.22, -0.22);
      const frontWin = new THREE.Mesh(this.mats.box(1.4, 0.58, 0.14), this.mats.matTintedGlass);
      frontWin.position.set(0, 1.18, 0.86);
      frontWin.rotation.x = -0.45;
      const rearWin = new THREE.Mesh(this.mats.box(1.36, 0.5, 0.12), this.mats.matTintedGlass);
      rearWin.position.set(0, 1.2, -1.26);
      rearWin.rotation.x = 0.34;
      const grille = new THREE.Mesh(this.mats.box(0.88, 0.24, 0.08), this.mats.matChrome);
      grille.position.set(0, 0.58, 1.82);
      const bumperF = new THREE.Mesh(this.mats.box(1.68, 0.2, 0.14), this.mats.matRubber);
      bumperF.position.set(0, 0.34, 1.84);
      const bumperR = new THREE.Mesh(this.mats.box(1.68, 0.2, 0.14), this.mats.matRubber);
      bumperR.position.set(0, 0.34, -1.84);
      const hl = new THREE.Mesh(this.mats.box(1.34, 0.16, 0.08), this.mats.matHeadlight);
      hl.position.set(0, 0.74, 1.82);
      const tl = new THREE.Mesh(this.mats.box(1.34, 0.16, 0.08), this.mats.matTaillight);
      tl.position.set(0, 0.74, -1.82);
      addInstanced(g, this.mats.box(0.16, 0.1, 0.1), paint, [
        { pos: [-0.85, 1.04, 0.68] },
        { pos: [0.85, 1.04, 0.68] },
      ]);
      const plate = new THREE.Mesh(this.mats.box(0.42, 0.12, 0.04), this.mats.matDarkMetal);
      plate.position.set(0, 0.38, 1.92);
      g.add(body, cabin, sideGlass, frontWin, rearWin, grille, bumperF, bumperR, hl, tl, plate);
    }

    return { group: g, wheels, wheelRadius: 0.3 };
  }

  private initRoadVehicles() {
    const defs: {
      kind: VehicleKind;
      color: string;
      jacket?: string;
      helmet?: string;
      route: RoadVehicle['route'];
      progress: number;
      speed: number;
    }[] = [
      // Pantura Eastbound (North half -> +X)
      { kind: 'mpv', color: '#F8FAFC', route: 'pantura_east', progress: 0.08, speed: 0.056 },
      { kind: 'pickup', color: '#F59E0B', route: 'pantura_east', progress: 0.34, speed: 0.048 },
      { kind: 'motor', color: '#DC2626', jacket: '#1E293B', helmet: '#F8FAFC', route: 'pantura_east', progress: 0.58, speed: 0.072 },
      { kind: 'ojol', color: '#16A34A', jacket: '#16A34A', helmet: '#16A34A', route: 'pantura_east', progress: 0.84, speed: 0.068 },
      // Pantura Westbound (South half -> -X)
      { kind: 'angkot', color: '#0EA5E9', route: 'pantura_west', progress: 0.12, speed: 0.046 },
      { kind: 'mpv', color: '#1E293B', route: 'pantura_west', progress: 0.4, speed: 0.058 },
      { kind: 'motor', color: '#2563EB', jacket: '#0F766E', helmet: '#1E293B', route: 'pantura_west', progress: 0.66, speed: 0.07 },
      { kind: 'pickup', color: '#15803D', route: 'pantura_west', progress: 0.9, speed: 0.049 },
      // Alun-Alun Perimeter Ring (Jl. Achmad Yani -> A. Jakfar -> Kartini -> KH. Wahid Hasyim)
      { kind: 'mpv', color: '#DC2626', route: 'ring_clockwise', progress: 0.06, speed: 0.036 },
      { kind: 'angkot', color: '#0284C7', route: 'ring_clockwise', progress: 0.24, speed: 0.032 },
      { kind: 'ojol', color: '#16A34A', jacket: '#16A34A', helmet: '#16A34A', route: 'ring_clockwise', progress: 0.42, speed: 0.046 },
      { kind: 'motor', color: '#F8FAFC', jacket: '#B45309', helmet: '#111827', route: 'ring_clockwise', progress: 0.58, speed: 0.048 },
      { kind: 'becak', color: '#15803D', route: 'ring_clockwise', progress: 0.72, speed: 0.02 },
      { kind: 'becak', color: '#DC2626', route: 'ring_clockwise', progress: 0.88, speed: 0.021 },
      // Bundaran Loop
      { kind: 'mpv', color: '#64748B', route: 'bundaran_loop', progress: 0.15, speed: 0.09 },
      { kind: 'motor', color: '#E11D48', jacket: '#1E293B', helmet: '#F8FAFC', route: 'bundaran_loop', progress: 0.65, speed: 0.11 },
    ];

    for (const d of defs) {
      let built: { group: THREE.Group; wheels: THREE.Object3D[]; wheelRadius: number };
      if (d.kind === 'motor' || d.kind === 'ojol') {
        built = this.buildScooterWithRider(
          d.kind === 'ojol',
          d.color,
          d.jacket ?? '#1E293B',
          d.helmet ?? '#F8FAFC',
        );
      } else if (d.kind === 'becak') {
        built = this.buildSitubondoBecak(d.color);
      } else {
        built = this.buildFourWheeler(d.kind as 'mpv' | 'angkot' | 'pickup', d.color);
      }
      this.group.add(built.group);
      this.vehicles.push({
        group: built.group,
        wheels: built.wheels,
        wheelRadius: built.wheelRadius,
        route: d.route,
        progress: d.progress,
        speed: d.speed,
        prevPos: new THREE.Vector3(),
      });
    }
  }

  /**
   * Builds the Hero Clickable Bus Pariwisata / AKAP Pantura (Situbondo–Banyuwangi livery, horn mirrors,
   * roof AC pod, quad LED headlights, panoramic tinted glass & 4 spinning chrome-rim bus wheels).
   */
  private initHeroPanturaBus(pickables: THREE.Object3D[]) {
    const g = new THREE.Group();
    g.name = 'situbondo_pantura_bus';

    const paintMain = this.getClearcoatPaint('#F59E0B');
    const paintLower = this.getClearcoatPaint('#14532D');

    const body = new THREE.Mesh(this.mats.box(2.48, 2.45, 8.2), paintMain);
    body.position.y = 1.68;
    body.castShadow = true;
    const lowerSkirt = new THREE.Mesh(this.mats.box(2.52, 0.72, 8.24), paintLower);
    lowerSkirt.position.y = 0.85;
    const goldStripe = new THREE.Mesh(this.mats.box(2.55, 0.18, 8.28), this.mats.matGold);
    goldStripe.position.y = 1.24;

    // Panoramic Side & Sloped Front Windshield + Rear Window
    const sideGlass = new THREE.Mesh(this.mats.box(2.53, 0.96, 6.9), this.mats.matTintedGlass);
    sideGlass.position.set(0, 2.22, 0.15);
    const frontGlass = new THREE.Mesh(this.mats.box(2.28, 1.32, 0.18), this.mats.matTintedGlass);
    frontGlass.position.set(0, 2.02, 4.12);
    frontGlass.rotation.x = -0.1;

    // Iconic Indonesian Bus "Spion Tanduk" (Long Curved Chrome Horn Mirrors!)
    for (const sx of [-1.28, 1.28]) {
      const arm = new THREE.Mesh(this.mats.cyl(0.03, 0.03, 0.85, 6), this.mats.matChrome);
      arm.rotation.x = Math.PI / 2;
      arm.position.set(sx, 2.45, 4.42);
      const mirror = new THREE.Mesh(this.mats.box(0.14, 0.36, 0.12), this.mats.matDarkMetal);
      mirror.position.set(sx * 1.05, 2.26, 4.82);
      g.add(arm, mirror);
    }

    // Crisp Wide Side Livery CanvasTexture ("PARIWISATA PANTURA · SITUBONDO") — zero text stretching!
    const busCanvas = document.createElement('canvas');
    busCanvas.width = 1024;
    busCanvas.height = 160;
    const bctx = busCanvas.getContext('2d')!;
    bctx.fillStyle = '#14532D';
    bctx.fillRect(0, 0, 1024, 160);
    bctx.strokeStyle = '#FACC15';
    bctx.lineWidth = 10;
    bctx.strokeRect(8, 8, 1008, 144);
    bctx.fillStyle = '#FDE047';
    bctx.font = 'bold 64px sans-serif';
    bctx.textAlign = 'center';
    bctx.textBaseline = 'middle';
    bctx.fillText('PARIWISATA PANTURA · SITUBONDO', 512, 82);
    const busTex = new THREE.CanvasTexture(busCanvas);
    busTex.colorSpace = THREE.SRGBColorSpace;
    busTex.anisotropy = 8;
    const liveryMat = new THREE.MeshStandardMaterial({ map: busTex, roughness: 0.34, metalness: 0.14 });
    this.disposables.push(busTex, liveryMat);

    const sideL = new THREE.Mesh(this.mats.plane(5.8, 0.85), liveryMat);
    sideL.position.set(-1.28, 1.32, 0);
    sideL.rotation.y = -Math.PI / 2;
    const sideR = new THREE.Mesh(this.mats.plane(5.8, 0.85), liveryMat);
    sideR.position.set(1.28, 1.32, 0);
    sideR.rotation.y = Math.PI / 2;

    // Roof AC Pod + Front Destination Board + Grille + LED Headlights & Taillights
    const acPod = new THREE.Mesh(this.mats.box(1.56, 0.34, 3.2), this.mats.matWhite);
    acPod.position.set(0, 3.06, 0.2);
    const grille = new THREE.Mesh(this.mats.box(1.5, 0.36, 0.08), this.mats.matChrome);
    grille.position.set(0, 0.92, 4.14);
    const hl = new THREE.Mesh(this.mats.box(2.1, 0.24, 0.1), this.mats.matHeadlight);
    hl.position.set(0, 0.92, 4.15);
    const tl = new THREE.Mesh(this.mats.box(2.1, 0.28, 0.1), this.mats.matTaillight);
    tl.position.set(0, 1.05, -4.15);
    const bumper = new THREE.Mesh(this.mats.box(2.54, 0.28, 0.22), this.mats.matRubber);
    bumper.position.set(0, 0.48, 4.14);

    g.add(body, lowerSkirt, goldStripe, sideGlass, frontGlass, sideL, sideR, acPod, grille, hl, tl, bumper);

    // 4 Large Spinning Bus Wheels
    for (const [wx, wz] of [
      [-1.18, 2.55],
      [1.18, 2.55],
      [-1.18, -2.45],
      [1.18, -2.45],
    ]) {
      const w = this.createWheel(0.46, 0.3, false);
      w.position.set(wx, 0.46, wz);
      g.add(w);
      this.busWheels.push(w);
    }

    // Floating Pulsing Gold Octahedron Beacon
    const beaconGeo = new THREE.OctahedronGeometry(0.58, 0);
    this.disposables.push(beaconGeo);
    this.busBeacon = new THREE.Mesh(beaconGeo, this.mats.matLampBulb);
    this.busBeacon.position.set(0, 4.9, 0);
    g.add(this.busBeacon);

    g.visible = false;
    g.traverse((c) => {
      if (c instanceof THREE.Mesh) {
        c.userData.pick = {
          kind: 'convoy',
          id: 'active_convoy',
          label: '🚌 Bus Wisata Pantura — Klik Sambut!',
          sublabel: 'Undang rombongan singgah ke Alun-Alun Situbondo',
        } satisfies SitubondoPick;
        pickables.push(c);
      }
    });

    this.touristBus = g;
    this.group.add(g);
  }

  /**
   * Spawns 24 Map 1-grade Articulated Walking Citizens across Alun-Alun Situbondo!
   */
  private initArticulatedWalkers() {
    const headwears: HeadwearKind[] = ['peci', 'hijab', 'short', 'cap', 'ponytail', 'bun'];
    const props: CarriedPropKind[] = [null, 'bag', 'cup', null, 'bag', null];

    const configs: { path: WalkingCitizen['path']; count: number }[] = [
      { path: 'jogging_rect', count: 10 },
      { path: 'promenade_line', count: 6 },
      { path: 'masjid_plaza', count: 4 },
      { path: 'sidewalk_west', count: 4 },
    ];

    let seed = 0;
    for (const cfg of configs) {
      for (let i = 0; i < cfg.count; i++) {
        const isMasjid = cfg.path === 'masjid_plaza';
        const hw: HeadwearKind = isMasjid
          ? i % 2 === 0
            ? 'peci'
            : 'hijab'
          : headwears[seed % headwears.length];
        const appearance: HumanAppearance = {
          shirtColor: isMasjid && i % 2 === 0 ? '#F8FAFC' : SHIRT_PALETTE[seed % SHIRT_PALETTE.length],
          pantsColor: PANTS_PALETTE[seed % PANTS_PALETTE.length],
          skinColor: SKIN_PALETTE[seed % SKIN_PALETTE.length],
          headwear: hw,
          headwearColor:
            hw === 'hijab'
              ? HIJAB_PALETTE[seed % HIJAB_PALETTE.length]
              : hw === 'peci'
                ? '#111827'
                : HAIR_PALETTE[seed % HAIR_PALETTE.length],
          hasShoulderBag: !isMasjid && seed % 3 === 1,
          hasBackpack: cfg.path === 'promenade_line' && i % 3 === 0,
          hasGlasses: seed % 5 === 2,
          hasBatikVest: isMasjid && i === 0,
        };
        const rig = this.humanLib.buildHumanRig(appearance, this.mats);
        const prop = isMasjid ? null : props[seed % props.length];
        if (prop) attachCarriedProp(rig, prop, this.mats);
        this.group.add(rig.group);
        this.walkers.push({
          rig,
          path: cfg.path,
          progress: i / cfg.count,
          speed: cfg.path === 'jogging_rect' ? 0.015 + (i % 3) * 0.004 : 0.025 + (i % 3) * 0.006,
          walkPhase: seed * 1.4,
          seed: seed * 1.73,
        });
        seed++;
      }
    }
  }

  /**
   * Spawns 6 Relaxed Seated Citizens (`sit_chill`) on Alun-Alun Benches & Cafe Terraces!
   */
  private initSeatedVisitors() {
    const seats: { pos: [number, number, number]; rotY: number; style: HumanAppearance; prop: CarriedPropKind }[] = [
      {
        pos: [-24, 0.22, -36.5],
        rotY: 0,
        style: { shirtColor: '#2563EB', pantsColor: '#1E293B', skinColor: '#ECC09E', headwear: 'short' },
        prop: 'cup',
      },
      {
        pos: [19, 0.22, -36.5],
        rotY: 0,
        style: { shirtColor: '#DB2777', pantsColor: '#334155', skinColor: '#F1C7A5', headwear: 'hijab', headwearColor: '#0F766E' },
        prop: 'cup',
      },
      {
        pos: [-12, 0.17, -5.0],
        rotY: 0,
        style: { shirtColor: '#15803D', pantsColor: '#1F2937', skinColor: '#DFAC86', headwear: 'peci' },
        prop: null,
      },
      {
        pos: [12, 0.17, -5.0],
        rotY: 0,
        style: { shirtColor: '#E76F51', pantsColor: '#27272A', skinColor: '#ECC09E', headwear: 'ponytail' },
        prop: 'cup',
      },
      {
        pos: [-34.5, 0.17, 14],
        rotY: Math.PI / 2,
        style: { shirtColor: '#D97706', pantsColor: '#334155', skinColor: '#CE966F', headwear: 'cap' },
        prop: null,
      },
      {
        pos: [20, 0.2, -10.8],
        rotY: Math.PI,
        style: { shirtColor: '#7C3AED', pantsColor: '#1E293B', skinColor: '#F1C7A5', headwear: 'hijab', headwearColor: '#B45309' },
        prop: 'cup',
      },
    ];

    seats.forEach((s, idx) => {
      const rig = this.humanLib.buildHumanRig(s.style, this.mats);
      rig.group.position.set(s.pos[0], s.pos[1], s.pos[2]);
      rig.group.rotation.y = s.rotY;
      if (s.prop) attachCarriedProp(rig, s.prop, this.mats);
      const animator = this.humanLib.createAnimator(rig, 'sit_chill', idx * 0.7);
      this.group.add(rig.group);
      this.animatedCitizens.push({ rig, animator, seed: idx * 1.9 });
    });
  }

  /**
   * Spawns the 4 Authentic Situbondo Story NPCs at their Real Landmarks (clickable with golden beacons!).
   */
  private initStoryNpcs(pickables: THREE.Object3D[]) {
    const beaconGeo = new THREE.OctahedronGeometry(0.26, 0);
    const hitboxMat = new THREE.MeshBasicMaterial({ visible: false });
    this.disposables.push(beaconGeo, hitboxMat);

    const npcs: {
      buildingId: SitubondoBuildingId;
      label: string;
      sub: string;
      pos: [number, number, number];
      rotY: number;
      style: HumanAppearance;
      prop: CarriedPropKind;
    }[] = [
      {
        buildingId: 'B01',
        label: '🧑‍🌾 Cak Fajar · Pegiat UMKM Alun-Alun',
        sub: 'Klik untuk kelola Promenade Utara & Pasar Malam Situbondo',
        pos: [-5.5, 0.22, -39.2],
        rotY: 0.4,
        style: {
          shirtColor: '#D97706',
          pantsColor: '#1E293B',
          skinColor: '#DFAC86',
          headwear: 'cap',
          headwearColor: '#14532D',
          hasBatikVest: true,
        },
        prop: 'clipboard',
      },
      {
        buildingId: 'B07',
        label: '🕌 Ust. Hasyim · Pengurus Masjid Agung Al-Abror',
        sub: 'Klik untuk melihat info Masjid Agung Al-Abror & Harmoni Kota Santri',
        pos: [-50.4, 0.26, 4.2],
        rotY: Math.PI / 2,
        style: {
          shirtColor: '#F8FAFC',
          pantsColor: '#1E293B',
          skinColor: '#DFAC86',
          headwear: 'peci',
          headwearColor: '#111827',
          hasGlasses: true,
          hasMustache: true,
        },
        prop: null,
      },
      {
        buildingId: 'B18',
        label: '🚂 Mbak Dinda · Kurator Heritage Ex-Stasiun',
        sub: 'Klik untuk proyek revitalisasi Cagar Budaya Ex-Stasiun Situbondo Kota',
        pos: [66.5, 0.18, -36.8],
        rotY: Math.PI,
        style: {
          shirtColor: '#0F766E',
          pantsColor: '#334155',
          skinColor: '#F1C7A5',
          headwear: 'hijab',
          headwearColor: '#065F46',
          hasGlasses: true,
        },
        prop: 'clipboard',
      },
      {
        buildingId: 'B14',
        label: '🏛️ Pak Sekda · Pendopo Aryo Situbondo',
        sub: 'Klik untuk urusan izin festival & revitalisasi di Pendopo Kabupaten',
        pos: [6.8, 0.16, 56.8],
        rotY: Math.PI,
        style: {
          shirtColor: '#92400E',
          pantsColor: '#111827',
          skinColor: '#CE966F',
          headwear: 'peci',
          headwearColor: '#111827',
          hasBatikVest: true,
          hasGlasses: true,
          hasMustache: true,
        },
        prop: null,
      },
    ];

    npcs.forEach((n, idx) => {
      const rig = this.humanLib.buildHumanRig(n.style, this.mats);
      rig.group.position.set(n.pos[0], n.pos[1], n.pos[2]);
      rig.group.rotation.y = n.rotY;
      if (n.prop) attachCarriedProp(rig, n.prop, this.mats);

      const beacon = new THREE.Mesh(beaconGeo, this.mats.matLampBulb);
      beacon.position.y = 2.25;
      rig.group.add(beacon);

      const hitbox = new THREE.Mesh(this.mats.cyl(0.75, 0.75, 2.2, 8), hitboxMat);
      hitbox.position.y = 1.1;
      hitbox.userData.pick = {
        kind: 'building',
        id: n.buildingId,
        label: n.label,
        sublabel: n.sub,
      } satisfies SitubondoPick;
      rig.group.add(hitbox);
      pickables.push(hitbox);

      const animator = this.humanLib.createAnimator(rig, 'idle', idx * 0.8);
      this.group.add(rig.group);
      this.animatedCitizens.push({ rig, animator, beacon, seed: idx * 2.1 });
    });
  }

  public syncConvoyOffer(convoys: PanturaConvoyOffer[]) {
    const first = convoys[0] ?? null;
    this.currentConvoyId = first?.id ?? null;
    this.touristBus.visible = Boolean(first);
    if (first) {
      const pick: SitubondoPick = {
        kind: 'convoy',
        id: first.id,
        label: `${first.emoji} ${first.label}`,
        sublabel: 'Klik sambut rombongan singgah ke Alun-Alun!',
      };
      this.touristBus.traverse((c) => {
        if (c instanceof THREE.Mesh) c.userData.pick = pick;
      });
    }
  }

  public getBusWorldPosition(out = new THREE.Vector3()): THREE.Vector3 | null {
    if (!this.currentConvoyId || !this.touristBus.visible) return null;
    return out.copy(this.busPos);
  }

  private sampleRectLoop(t: number, minX: number, maxX: number, minZ: number, maxZ: number): [number, number, number] {
    const p = ((t % 1) + 1) % 1;
    const w = maxX - minX;
    const d = maxZ - minZ;
    const perim = 2 * (w + d);
    let dist = p * perim;
    if (dist < w) return [minX + dist, minZ, Math.PI / 2];
    dist -= w;
    if (dist < d) return [maxX, minZ + dist, 0];
    dist -= d;
    if (dist < w) return [maxX - dist, maxZ, -Math.PI / 2];
    dist -= w;
    return [minX, maxZ - dist, Math.PI];
  }

  public update(dt: number, elapsed: number) {
    const S = SITUBONDO_SPATIAL;
    const stepDt = Math.min(dt, 0.05);

    // 1. Update All Road Vehicles (LHT Pantura, Bundaran & Perimeter) + Spin Wheels Accurately!
    for (const v of this.vehicles) {
      v.prevPos.copy(v.group.position);
      v.progress = (v.progress + v.speed * stepDt) % 1;
      let nx = 0;
      let nz = 0;
      let rotY = 0;

      if (v.route === 'pantura_east') {
        nx = -112 + v.progress * 224;
        nz = S.panturaEastboundZ;
        if (Math.abs(nx - S.bundaranX) < 10.5) {
          const t = (nx - (S.bundaranX - 10.5)) / 21;
          nz = S.panturaEastboundZ - Math.sin(t * Math.PI) * 4.0;
        }
        rotY = Math.PI / 2;
      } else if (v.route === 'pantura_west') {
        nx = 112 - v.progress * 224;
        nz = S.panturaWestboundZ;
        if (Math.abs(nx - S.bundaranX) < 10.5) {
          const t = (nx - (S.bundaranX - 10.5)) / 21;
          nz = S.panturaWestboundZ + Math.sin(t * Math.PI) * 4.0;
        }
        rotY = -Math.PI / 2;
      } else if (v.route === 'bundaran_loop') {
        const a = v.progress * Math.PI * 2;
        const r = S.bundaranRingRoadR;
        nx = S.bundaranX + Math.cos(a) * r;
        nz = S.bundaranZ + Math.sin(a) * r;
        // Clockwise tangent direction in XZ: (-sin a, cos a) -> atan2(-sin a, cos a) = -a
        rotY = -a;
      } else {
        const p = v.progress * 4;
        if (p < 1) {
          nx = S.wahidHasyimX + p * (S.jakfarX - S.wahidHasyimX);
          nz = S.panturaEastboundZ;
          rotY = Math.PI / 2;
        } else if (p < 2) {
          nx = S.jakfarSouthboundX;
          nz = S.panturaZ + (p - 1) * (S.kartiniZ - S.panturaZ);
          rotY = 0;
        } else if (p < 3) {
          nx = S.jakfarX - (p - 2) * (S.jakfarX - S.wahidHasyimX);
          nz = S.kartiniWestboundZ;
          rotY = -Math.PI / 2;
        } else {
          nx = S.wahidNorthboundX;
          nz = S.kartiniZ - (p - 3) * (S.kartiniZ - S.panturaZ);
          rotY = Math.PI;
        }
      }

      v.group.position.set(nx, S.roadY, nz);
      v.group.rotation.y = rotY;

      const moved = v.prevPos.distanceTo(v.group.position);
      if (moved < 8) {
        const spin = moved / Math.max(0.15, v.wheelRadius);
        for (const w of v.wheels) w.rotation.x += spin;
      }
    }

    // 2. Update Hero Clickable Pantura Tourist Bus
    if (this.touristBus.visible) {
      this.busPrevPos.copy(this.touristBus.position);
      this.busAngle = (this.busAngle + stepDt * 0.22) % (Math.PI * 2);
      const bx = -10 + Math.sin(this.busAngle) * 34;
      const goingEast = Math.cos(this.busAngle) >= 0;
      const bz = goingEast ? S.panturaEastboundZ : S.panturaWestboundZ;
      this.touristBus.position.set(bx, S.roadY, bz);
      this.touristBus.rotation.y = goingEast ? Math.PI / 2 : -Math.PI / 2;
      this.busPos.set(bx, 4.1, bz);
      const busMoved = this.busPrevPos.distanceTo(this.touristBus.position);
      if (busMoved < 6) {
        const spin = busMoved / 0.46;
        for (const w of this.busWheels) w.rotation.x += spin;
      }
      this.busBeacon.position.y = 4.9 + Math.sin(elapsed * 5.0) * 0.42;
      this.busBeacon.rotation.y = elapsed * 2.6;
    }

    // 3. Update Articulated Biomechanical Walking Citizens (Zero Hopping, Real Knees & Arm Swing!)
    for (const w of this.walkers) {
      w.progress = (w.progress + w.speed * stepDt) % 1;
      let wx = 0;
      let wy: number = S.sidewalkY;
      let wz = 0;
      let rotY = 0;

      if (w.path === 'jogging_rect') {
        const [rx, rz, rRot] = this.sampleRectLoop(w.progress, -34.2, 34.2, -4.5, 31.2);
        wx = rx;
        wy = 0.17;
        wz = rz;
        rotY = rRot;
      } else if (w.path === 'promenade_line') {
        const back = w.progress > 0.5;
        const u = back ? (1 - w.progress) * 2 : w.progress * 2;
        wx = -32 + u * 64;
        wy = 0.22;
        wz = back ? -38.8 : -39.8;
        rotY = back ? -Math.PI / 2 : Math.PI / 2;
      } else if (w.path === 'masjid_plaza') {
        const [rx, rz, rRot] = this.sampleRectLoop(w.progress, -52.8, -50.6, -2.5, 18.5);
        wx = rx;
        wy = 0.26;
        wz = rz;
        rotY = rRot;
      } else {
        const back = w.progress > 0.5;
        const u = back ? (1 - w.progress) * 2 : w.progress * 2;
        wx = back ? -41.4 : 41.2;
        wy = S.sidewalkY;
        wz = -36 + u * 74;
        rotY = back ? Math.PI : 0;
      }

      w.rig.group.position.set(wx, wy, wz);
      w.rig.group.rotation.y = rotY;
      w.walkPhase += stepDt * 6.8;
      computeWalkPose(w.walkPhase, 1.0, this.walkPoseScratch);
      applyWalkPoseToRig(w.rig, this.walkPoseScratch, elapsed, w.seed);
    }

    // 4. Update Seated Visitors & Situbondo Story NPCs at 30 Hz
    this.animAccum += stepDt;
    if (this.animAccum >= 1 / 30) {
      const aDt = this.animAccum;
      this.animAccum = 0;
      for (const c of this.animatedCitizens) {
        c.animator.update(aDt);
        if (c.beacon) {
          c.beacon.position.y = 2.25 + Math.sin(elapsed * 4.2 + c.seed) * 0.15;
          c.beacon.rotation.y = elapsed * 2.4;
        }
      }
    }
  }

  public dispose() {
    for (const c of this.animatedCitizens) c.animator.dispose();
    this.animatedCitizens.length = 0;
    disposeGroupChildren(this.group);
    this.humanLib.dispose();
    for (const m of this.paintMats.values()) m.dispose();
    this.paintMats.clear();
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.group.parent?.remove(this.group);
  }
}
