import * as THREE from 'three';
import type { AvatarObstacleBox, AvatarWorldBounds } from '../avatar/types';
import { disposeGroupChildren, type MaterialLibrary } from '../materials';

export interface HouseInteriorAnchors {
  bedroomWakeSpawn: THREE.Vector3;
  bedInteractPos: THREE.Vector3;
  prepTablePos: THREE.Vector3;
  frontDoorPos: THREE.Vector3;
  frontDoorEntrySpawn: THREE.Vector3;
}

/**
 * Dedicated 3D `House_Interior` scene group for Map 1: Distrik Kalibaru (Blueprint v1.1):
 * - Bedroom (west half: x in [-4.4, -0.3]) with wooden bed, blanket, nightstand + alarm clock,
 *   and East/South window casting a warm Morning Light Shaft (SpotLight + volumetric sunbeam cone).
 * - Living / Prep Room (east half: x in [-0.3, 4.4]) with wooden prep table, cart stock box,
 *   daily target chalkboard, thermos, and FrontDoor leading directly to the yard parking slot.
 * - Cleanly toggles visibility against exterior world with zero renderer rebuilds.
 */
export class HouseInterior3D {
  public readonly group = new THREE.Group();
  public readonly anchors: HouseInteriorAnchors;

  private readonly morningSpot: THREE.SpotLight;
  private readonly roomFillLight: THREE.PointLight;
  private readonly sunbeamMesh: THREE.Mesh;
  private readonly prepBeacon: THREE.Mesh;
  private readonly bedBeacon: THREE.Mesh;
  private readonly doorBeacon: THREE.Mesh;
  private readonly stockCrateVisuals: THREE.Group;
  private readonly ownDisposables: { dispose: () => void }[] = [];

  private readonly bounds: AvatarWorldBounds = {
    minX: -4.2,
    maxX: 4.2,
    minZ: -2.6,
    maxZ: 2.55,
  };

  private readonly obstacles: AvatarObstacleBox[] = [
    // Bedroom wooden bed (northwest corner)
    { minX: -4.25, maxX: -2.05, minZ: -2.55, maxZ: -0.9, maxY: 0.9, label: 'bedroom_bed' },
    // Nightstand next to bed
    { minX: -2.0, maxX: -1.35, minZ: -2.55, maxZ: -1.9, maxY: 0.8, label: 'nightstand' },
    // Wardrobe along west wall
    { minX: -4.3, maxX: -3.55, minZ: 0.55, maxZ: 2.15, maxY: 2.1, label: 'wardrobe' },
    // Room divider partition with wide walkway opening (z in [-0.5, 1.5] is open!)
    { minX: -0.42, maxX: -0.18, minZ: -2.75, maxZ: -0.7, maxY: 2.8, label: 'partition_north' },
    // Prep table in Living / Kitchen area (northeast)
    { minX: 1.15, maxX: 3.35, minZ: -2.35, maxZ: -1.15, maxY: 1.0, label: 'prep_table' },
    // Small kitchen shelf (east wall)
    { minX: 3.65, maxX: 4.3, minZ: -0.4, maxZ: 1.25, maxY: 1.6, label: 'kitchen_shelf' },
  ];

  constructor(scene: THREE.Scene, mats: MaterialLibrary) {
    this.group.name = 'house_interior_root';
    this.group.visible = false;

    this.anchors = {
      bedroomWakeSpawn: new THREE.Vector3(-1.35, 0.04, 0.35),
      bedInteractPos: new THREE.Vector3(-2.6, 0.55, -1.45),
      prepTablePos: new THREE.Vector3(2.25, 0.95, -1.3),
      frontDoorPos: new THREE.Vector3(2.0, 1.1, 2.48),
      frontDoorEntrySpawn: new THREE.Vector3(2.0, 0.04, 1.85),
    };

    // ==================== 1. FLOOR, WALLS & COZY NUSANTARA ROOM SHELL ====================
    const floor = new THREE.Mesh(mats.box(9.0, 0.08, 5.8), mats.matCeramicTile);
    floor.position.set(0, 0, 0);
    floor.receiveShadow = true;

    const bedroomRug = new THREE.Mesh(mats.box(2.5, 0.02, 1.8), mats.solid('#1E6B52', 0.88));
    bedroomRug.position.set(-2.4, 0.05, 0.2);
    bedroomRug.receiveShadow = true;

    const wallMat = mats.solid('#F7EFE0', 0.82);
    const wainscotMat = mats.solid('#D8C3A0', 0.78);

    const northWall = new THREE.Mesh(mats.box(9.0, 3.1, 0.2), wallMat);
    northWall.position.set(0, 1.55, -2.85);
    northWall.receiveShadow = true;

    const westWall = new THREE.Mesh(mats.box(0.2, 3.1, 5.8), wallMat);
    westWall.position.set(-4.45, 1.55, 0);
    westWall.receiveShadow = true;

    const eastWall = new THREE.Mesh(mats.box(0.2, 3.1, 5.8), wallMat);
    eastWall.position.set(4.45, 1.55, 0);
    eastWall.receiveShadow = true;

    // Low south border + FrontDoor wall segment (kept cutaway-friendly so TPP camera never clips!)
    const southLeftWall = new THREE.Mesh(mats.box(5.7, 0.75, 0.18), wainscotMat);
    southLeftWall.position.set(-1.6, 0.375, 2.82);
    const southRightWall = new THREE.Mesh(mats.box(1.9, 0.75, 0.18), wainscotMat);
    southRightWall.position.set(3.5, 0.375, 2.82);

    // Partial Bedroom/Living divider
    const partition = new THREE.Mesh(mats.box(0.18, 2.8, 2.05), wallMat);
    partition.position.set(-0.3, 1.4, -1.72);
    partition.castShadow = true;
    partition.receiveShadow = true;

    this.group.add(
      floor,
      bedroomRug,
      northWall,
      westWall,
      eastWall,
      southLeftWall,
      southRightWall,
      partition,
    );

    // ==================== 2. BEDROOM PROPS (BED, ALARM, WARDROBE, MORNING WINDOW) ====================
    const bedFrame = new THREE.Mesh(mats.box(2.1, 0.34, 1.45), mats.matWoodDark);
    bedFrame.position.set(-3.15, 0.21, -1.72);
    bedFrame.castShadow = true;
    bedFrame.receiveShadow = true;

    const headboard = new THREE.Mesh(mats.box(0.14, 0.95, 1.48), mats.matWoodDark);
    headboard.position.set(-4.16, 0.54, -1.72);
    headboard.castShadow = true;

    const mattress = new THREE.Mesh(mats.box(1.98, 0.2, 1.35), mats.solid('#FAF8F2', 0.85));
    mattress.position.set(-3.12, 0.48, -1.72);
    mattress.receiveShadow = true;

    const blanket = new THREE.Mesh(mats.box(1.32, 0.14, 1.38), mats.solid('#1F6F54', 0.86));
    blanket.position.set(-2.78, 0.55, -1.72);
    blanket.castShadow = true;

    const pillow = new THREE.Mesh(mats.box(0.36, 0.12, 0.66), mats.solid('#FEF3C7', 0.82));
    pillow.position.set(-3.84, 0.62, -1.72);

    // Nightstand + Alarm Clock
    const stand = new THREE.Mesh(mats.box(0.55, 0.56, 0.52), mats.matWood);
    stand.position.set(-1.68, 0.32, -2.22);
    stand.castShadow = true;
    const alarmBody = new THREE.Mesh(mats.cyl(0.08, 0.08, 0.06, 12), mats.solid('#DC2626', 0.4));
    alarmBody.rotation.x = Math.PI / 2;
    alarmBody.position.set(-1.68, 0.68, -2.22);
    const alarmFace = new THREE.Mesh(mats.cyl(0.065, 0.065, 0.064, 12), mats.matWhite);
    alarmFace.rotation.x = Math.PI / 2;
    alarmFace.position.set(-1.68, 0.68, -2.22);

    // Wooden Wardrobe
    const wardrobe = new THREE.Mesh(mats.box(0.66, 1.95, 1.45), mats.matWood);
    wardrobe.position.set(-3.95, 1.02, 1.35);
    wardrobe.castShadow = true;

    // Bedroom Window + Volumetric Morning Light Shaft!
    const winFrame = new THREE.Mesh(mats.box(1.55, 1.25, 0.12), mats.matWoodDark);
    winFrame.position.set(-2.7, 1.75, -2.73);
    const winPane = new THREE.Mesh(
      mats.box(1.35, 1.05, 0.08),
      mats.solid('#FFF7D6', 0.15, 0.0),
    );
    winPane.position.set(-2.7, 1.75, -2.72);

    const sunbeamGeo = new THREE.ConeGeometry(1.45, 3.8, 16, 1, true);
    const sunbeamMat = new THREE.MeshBasicMaterial({
      color: '#FDE68A',
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.ownDisposables.push(sunbeamGeo, sunbeamMat);
    this.sunbeamMesh = new THREE.Mesh(sunbeamGeo, sunbeamMat);
    this.sunbeamMesh.position.set(-2.45, 1.05, -1.2);
    this.sunbeamMesh.rotation.set(0.62, 0, -0.18);

    // Context7 Three.js SpotLight + target + PCFShadowMap
    this.morningSpot = new THREE.SpotLight('#FFE8A3', 28, 12, Math.PI / 4.2, 0.68, 1.5);
    this.morningSpot.position.set(-2.7, 2.7, -2.65);
    this.morningSpot.target.position.set(-2.2, 0.2, -0.2);
    this.morningSpot.castShadow = true;
    this.morningSpot.shadow.mapSize.set(512, 512);
    this.morningSpot.shadow.bias = -0.002;

    this.roomFillLight = new THREE.PointLight('#FFF3D6', 6.5, 14, 1.4);
    this.roomFillLight.position.set(1.2, 2.6, 0.0);

    this.group.add(
      bedFrame,
      headboard,
      mattress,
      blanket,
      pillow,
      stand,
      alarmBody,
      alarmFace,
      wardrobe,
      winFrame,
      winPane,
      this.sunbeamMesh,
      this.morningSpot,
      this.morningSpot.target,
      this.roomFillLight,
    );

    // ==================== 3. LIVING / PREP ROOM (MEJA PERSIAPAN, KOTAK GEROBAK, FRONT DOOR) ====================
    const prepTop = new THREE.Mesh(mats.box(2.1, 0.1, 1.05), mats.matWoodDark);
    prepTop.position.set(2.25, 0.88, -1.75);
    prepTop.castShadow = true;
    prepTop.receiveShadow = true;

    const prepBase = new THREE.Mesh(mats.box(1.9, 0.8, 0.86), mats.matWood);
    prepBase.position.set(2.25, 0.44, -1.75);
    prepBase.castShadow = true;
    prepBase.receiveShadow = true;

    // Cart Prep Stock Box + Thermos + Daily Target Note on Prep Table
    this.stockCrateVisuals = new THREE.Group();
    const crate = new THREE.Mesh(mats.box(0.68, 0.34, 0.48), mats.solid('#B45309', 0.72));
    crate.position.set(1.85, 1.1, -1.72);
    const termos = new THREE.Mesh(mats.cyl(0.16, 0.15, 0.4, 12), mats.solid('#0284C7', 0.35, 0.1));
    termos.position.set(2.62, 1.13, -1.74);
    const notePad = new THREE.Mesh(mats.box(0.38, 0.02, 0.28), mats.matWhite);
    notePad.position.set(2.25, 0.94, -1.55);
    this.stockCrateVisuals.add(crate, termos, notePad);

    const targetBoard = new THREE.Mesh(
      mats.box(1.65, 0.92, 0.08),
      mats.sign('interior_target_board', 'CATATAN HARI INI', 'SIAPKAN STOK & KELILING', '#14533E', '#FFFFFF', '#FDE047'),
    );
    targetBoard.position.set(2.25, 1.86, -2.71);

    // Kitchen Shelf along East Wall
    const shelf = new THREE.Mesh(mats.box(0.55, 1.45, 1.45), mats.matWood);
    shelf.position.set(4.02, 0.76, 0.42);
    shelf.castShadow = true;

    // FrontDoor Frame & Door Leaf (South East exit to Halaman Rumah)
    const doorFrameL = new THREE.Mesh(mats.box(0.14, 2.2, 0.2), mats.matWoodDark);
    doorFrameL.position.set(1.4, 1.14, 2.76);
    const doorFrameR = new THREE.Mesh(mats.box(0.14, 2.2, 0.2), mats.matWoodDark);
    doorFrameR.position.set(2.6, 1.14, 2.76);
    const doorHeader = new THREE.Mesh(mats.box(1.34, 0.16, 0.22), mats.matWoodDark);
    doorHeader.position.set(2.0, 2.26, 2.76);
    const doorMat = new THREE.Mesh(mats.box(1.05, 0.03, 0.56), mats.solid('#92400E', 0.9));
    doorMat.position.set(2.0, 0.055, 2.38);

    const doorSign = new THREE.Mesh(
      mats.box(1.15, 0.32, 0.06),
      mats.sign('interior_door_sign', 'KELUAR KE HALAMAN', 'PINTU DEPAN [E]', '#175C48', '#FFFFFF', '#FDE047'),
    );
    doorSign.position.set(2.0, 2.52, 2.74);

    // Subtle floating interaction beacons for Bed, Prep Table, and FrontDoor
    const beaconGeo = new THREE.OctahedronGeometry(0.18, 0);
    const beaconMat = new THREE.MeshStandardMaterial({
      color: '#FDE047',
      emissive: new THREE.Color('#F59E0B'),
      emissiveIntensity: 0.75,
      roughness: 0.25,
    });
    this.ownDisposables.push(beaconGeo, beaconMat);

    this.bedBeacon = new THREE.Mesh(beaconGeo, beaconMat);
    this.bedBeacon.position.set(-2.6, 1.35, -1.55);

    this.prepBeacon = new THREE.Mesh(beaconGeo, beaconMat);
    this.prepBeacon.position.set(2.25, 1.65, -1.65);

    this.doorBeacon = new THREE.Mesh(beaconGeo, beaconMat);
    this.doorBeacon.position.set(2.0, 1.65, 2.38);

    this.group.add(
      prepTop,
      prepBase,
      this.stockCrateVisuals,
      targetBoard,
      shelf,
      doorFrameL,
      doorFrameR,
      doorHeader,
      doorMat,
      doorSign,
      this.bedBeacon,
      this.prepBeacon,
      this.doorBeacon,
    );

    scene.add(this.group);
  }

  public getObstacleBoxes(): readonly AvatarObstacleBox[] {
    return this.obstacles;
  }

  public getBounds(): AvatarWorldBounds {
    return this.bounds;
  }

  public isInBedroomZone(x: number, _z: number): boolean {
    return x < -0.35;
  }

  public setActive(active: boolean): void {
    this.group.visible = active;
  }

  public update(elapsed: number, hour: number, opts: {
    morningPrepDone: boolean;
    canSleep: boolean;
    isWakeup: boolean;
  }): void {
    if (!this.group.visible) return;

    const bob = Math.sin(elapsed * 3.4) * 0.08;
    this.bedBeacon.visible = opts.isWakeup || opts.canSleep;
    this.bedBeacon.position.y = 1.35 + bob;
    this.bedBeacon.rotation.y = elapsed * 1.8;

    this.prepBeacon.visible = !opts.isWakeup && !opts.morningPrepDone && !opts.canSleep;
    this.prepBeacon.position.y = 1.68 + bob;
    this.prepBeacon.rotation.y = elapsed * 1.8;

    this.doorBeacon.visible = !opts.isWakeup && opts.morningPrepDone && !opts.canSleep;
    this.doorBeacon.position.y = 1.68 + bob;
    this.doorBeacon.rotation.y = elapsed * 1.8;

    // Morning sunbeam strongest at 06:00-09:30, golden & softer at 16:30+
    const isGoldenEvening = hour >= 16.5;
    const mat = this.sunbeamMesh.material as THREE.MeshBasicMaterial;
    if (isGoldenEvening) {
      mat.color.set('#FB923C');
      mat.opacity = 0.14;
      this.morningSpot.color.set('#FFA959');
      this.morningSpot.intensity = 18;
      this.roomFillLight.intensity = 9.0;
    } else {
      mat.color.set('#FDE68A');
      mat.opacity = 0.18 + Math.sin(elapsed * 0.9) * 0.025;
      this.morningSpot.color.set('#FFE8A3');
      this.morningSpot.intensity = 28;
      this.roomFillLight.intensity = 6.5;
    }
  }

  public dispose(scene: THREE.Scene): void {
    for (const d of this.ownDisposables) d.dispose();
    disposeGroupChildren(this.group);
    scene.remove(this.group);
  }
}
