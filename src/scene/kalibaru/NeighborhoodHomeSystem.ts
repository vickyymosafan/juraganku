import * as THREE from 'three';
import { DEFAULT_KALIBARU_HOMES, type ResidentialHomeDescriptor } from '../../game/kalibaru/npcHomeLifeController';
import type { ResidentNpcAgent, SmartObjectType, Vec3Like } from '../../game/kalibaru/types';
import { KALIBARU_CONFIG } from '../../game/kalibaru/workStateMachine';
import type { AvatarObstacleBox } from '../avatar/types';
import { disposeGroupChildren, type MaterialLibrary } from '../materials';

export interface SmartObjectAnchor {
  pos: THREE.Vector3;
  yaw: number;
}

export interface NeighborhoodHomeQaEntry {
  homeId: string;
  roofHidden: boolean;
  interiorVisible: boolean;
  doorOpenProgress: number;
  tvActive: boolean;
}

interface HomeVisualUnit {
  descriptor: ResidentialHomeDescriptor;
  root: THREE.Group;
  roofGroup: THREE.Group;
  interiorGroup: THREE.Group;
  doorPivot: THREE.Group;
  tvScreenMat: THREE.MeshStandardMaterial;
  lampMat: THREE.MeshStandardMaterial;
  porchLightMat: THREE.MeshStandardMaterial;
  anchors: Record<SmartObjectType, SmartObjectAnchor>;
  doorExitPoint: THREE.Vector3;
  roofHidden: boolean;
  interiorVisible: boolean;
  doorOpenProgress: number;
  doorHoldTimer: number;
  tvActive: boolean;
}

const HOUSE_PALETTES = [
  { wall: '#F2E7D3', accent: '#C66A46', roof: '#9E4731', trim: '#D6B98C' },
  { wall: '#E8EFEA', accent: '#2D6A5B', roof: '#8B452F', trim: '#B7CEC4' },
  { wall: '#F4EAE0', accent: '#B47634', roof: '#7D3F2A', trim: '#DFC5A2' },
  { wall: '#ECECE4', accent: '#3B6378', roof: '#954B34', trim: '#C2CED4' },
  { wall: '#F3E5D8', accent: '#A85741', roof: '#87412D', trim: '#D8B89A' },
  { wall: '#EAECE5', accent: '#4C7259', roof: '#9C4D35', trim: '#C3D0C1' },
];

/**
 * Living Neighborhood 3D System for Map 1 Distrik Kalibaru (Blueprint v1.1 Section 5 & 7B):
 * - Builds 6 Kompleks A & B residential homes with modular Smart Objects:
 *   FRONT_DOOR, LIVING_ROOM_SOFA_TV, BEDROOM_BED, PORCH_CHAIR, DINING_TABLE, REST_SPOT
 * - Distance-based cutaway roofs (< 14.0m hide, > 16.5m show — hysteresis!) so players can peek inside
 * - Distance-based interior mesh culling (< 18.0m enter, > 20.5m exit) for steady 60 FPS
 * - Animated hinged FrontDoor pivots + dynamic TV emissive flicker + warm evening home lights
 */
export class NeighborhoodHomeSystem {
  public readonly group = new THREE.Group();

  private readonly mats: MaterialLibrary;
  private readonly units = new Map<string, HomeVisualUnit>();
  private readonly obstacleBoxes: AvatarObstacleBox[] = [];
  private readonly ownDisposables: { dispose: () => void }[] = [];

  constructor(
    scene: THREE.Scene,
    mats: MaterialLibrary,
    homes: readonly ResidentialHomeDescriptor[] = DEFAULT_KALIBARU_HOMES,
  ) {
    this.mats = mats;
    this.group.name = 'kalibaru_living_neighborhood_homes';

    homes.forEach((desc, idx) => {
      const unit = this.buildHomeUnit(desc, idx);
      this.units.set(desc.homeId, unit);
      this.group.add(unit.root);
    });

    scene.add(this.group);
  }

  private buildHomeUnit(desc: ResidentialHomeDescriptor, idx: number): HomeVisualUnit {
    const pal = HOUSE_PALETTES[idx % HOUSE_PALETTES.length];
    const root = new THREE.Group();
    root.name = desc.homeId;
    root.position.set(desc.houseCenter.x, 0, desc.houseCenter.z);
    root.rotation.y = desc.homeYaw;

    const matWall = this.mats.solid(pal.wall, 0.86);
    const matInnerWall = this.mats.solid('#F7F1E4', 0.9);
    const matAccent = this.mats.solid(pal.accent, 0.78);
    const matRoof = this.mats.solid(pal.roof, 0.84);
    const matTrim = this.mats.solid(pal.trim, 0.82);
    const matFloor = this.mats.solid('#DDD5C7', 0.78);
    const matPorch = this.mats.solid('#C9BEAE', 0.86);
    const matSofa = this.mats.solid(idx % 2 === 0 ? '#3E6B5C' : '#9E5438', 0.85);
    const matBedSheet = this.mats.solid(idx % 2 === 0 ? '#D9E4EC' : '#F3DFC8', 0.88);
    const matBlanket = this.mats.solid(pal.accent, 0.84);
    const matPillow = this.mats.solid('#FFFDF7', 0.9);

    // 1. Yard & Foundation Slab (7.6m wide x 9.6m deep; house occupies z in [-3.1..2.7], porch z in [2.7..4.6])
    const yard = new THREE.Mesh(this.mats.box(7.8, 0.14, 10.6), matPorch);
    yard.position.set(0, 0.07, 0.8);
    yard.receiveShadow = true;
    root.add(yard);

    // Low front wall + open gate opening aligned with FrontDoor (local x = -0.55)
    const fenceLeft = new THREE.Mesh(this.mats.box(2.3, 0.78, 0.18), matAccent);
    fenceLeft.position.set(-2.7, 0.53, 5.7);
    fenceLeft.castShadow = true;
    const fenceRight = new THREE.Mesh(this.mats.box(3.55, 0.78, 0.18), matAccent);
    fenceRight.position.set(2.05, 0.53, 5.7);
    fenceRight.castShadow = true;
    for (const px of [-3.82, -1.55, 0.25, 3.82]) {
      const pillar = new THREE.Mesh(this.mats.box(0.26, 0.98, 0.26), matTrim);
      pillar.position.set(px, 0.63, 5.7);
      pillar.castShadow = true;
      root.add(pillar);
    }
    root.add(fenceLeft, fenceRight);

    // Front Porch Veranda + PORCH_CHAIR Smart Object (local x = 1.75, z = 3.65, facing South +Z)
    const porchFloor = new THREE.Mesh(this.mats.box(6.9, 0.16, 1.9), matTrim);
    porchFloor.position.set(0, 0.12, 3.65);
    porchFloor.receiveShadow = true;
    root.add(porchFloor);

    const porchChair = new THREE.Group();
    porchChair.position.set(1.75, 0.2, 3.55);
    const pcSeat = new THREE.Mesh(this.mats.box(0.68, 0.08, 0.6), this.mats.matWood);
    pcSeat.position.y = 0.42;
    const pcBack = new THREE.Mesh(this.mats.box(0.68, 0.52, 0.08), this.mats.matWoodDark);
    pcBack.position.set(0, 0.68, -0.26);
    for (const [lx, lz] of [[-0.28, -0.24], [0.28, -0.24], [-0.28, 0.24], [0.28, 0.24]]) {
      const leg = new THREE.Mesh(this.mats.box(0.06, 0.42, 0.06), this.mats.matWoodDark);
      leg.position.set(lx, 0.21, lz);
      porchChair.add(leg);
    }
    const porchTable = new THREE.Mesh(this.mats.cyl(0.28, 0.26, 0.46, 10), this.mats.matWood);
    porchTable.position.set(-0.72, 0.23, 0.12);
    const porchMug = new THREE.Mesh(this.mats.cyl(0.045, 0.04, 0.09, 8), this.mats.matWhite);
    porchMug.position.set(-0.72, 0.5, 0.12);
    porchChair.add(pcSeat, pcBack, porchTable, porchMug);
    root.add(porchChair);

    // Porch decorative planter & evening lantern
    const planter = new THREE.Mesh(this.mats.box(0.75, 0.34, 0.45), this.mats.solid('#9A4A2E', 0.85));
    planter.position.set(-2.6, 0.37, 4.15);
    const bush = new THREE.Mesh(this.mats.sphere(0.34, 8, 6), this.mats.solid('#3D8A56', 0.84));
    bush.position.set(-2.6, 0.68, 4.15);
    root.add(planter, bush);

    const porchLightMat = new THREE.MeshStandardMaterial({
      color: '#FEF3C7',
      emissive: new THREE.Color('#F59E0B'),
      emissiveIntensity: 0.15,
      roughness: 0.3,
    });
    this.ownDisposables.push(porchLightMat);
    const porchLamp = new THREE.Mesh(this.mats.box(0.18, 0.24, 0.18), porchLightMat);
    porchLamp.position.set(0.32, 2.38, 2.84);
    root.add(porchLamp);

    // 2. Main House Shell (open top so cutaway roof reveals modular interior cleanly!)
    const houseFloor = new THREE.Mesh(this.mats.box(6.7, 0.14, 5.7), matFloor);
    houseFloor.position.set(0, 0.14, -0.1);
    houseFloor.receiveShadow = true;
    root.add(houseFloor);

    // Back wall, Left wall, Right wall
    const wallBack = new THREE.Mesh(this.mats.box(6.8, 3.05, 0.2), matWall);
    wallBack.position.set(0, 1.66, -2.92);
    wallBack.castShadow = true;
    wallBack.receiveShadow = true;
    const wallLeft = new THREE.Mesh(this.mats.box(0.2, 3.05, 5.8), matWall);
    wallLeft.position.set(-3.3, 1.66, -0.1);
    wallLeft.castShadow = true;
    wallLeft.receiveShadow = true;
    const wallRight = new THREE.Mesh(this.mats.box(0.2, 3.05, 5.8), matWall);
    wallRight.position.set(3.3, 1.66, -0.1);
    wallRight.castShadow = true;
    wallRight.receiveShadow = true;
    root.add(wallBack, wallLeft, wallRight);

    // Front wall split around FrontDoor (x in [-1.05..-0.05]) + wide Living Room Window (x in [-2.8..-1.35])
    const frontLeftLow = new THREE.Mesh(this.mats.box(2.15, 0.92, 0.2), matWall);
    frontLeftLow.position.set(-2.18, 0.6, 2.72);
    const frontLeftTop = new THREE.Mesh(this.mats.box(2.15, 0.72, 0.2), matWall);
    frontLeftTop.position.set(-2.18, 2.82, 2.72);
    const frontWindowGlass = new THREE.Mesh(this.mats.box(1.68, 1.42, 0.06), this.mats.matGlassClear);
    frontWindowGlass.position.set(-2.15, 1.76, 2.72);
    const frontDoorHeader = new THREE.Mesh(this.mats.box(1.16, 0.82, 0.2), matWall);
    frontDoorHeader.position.set(-0.55, 2.78, 2.72);
    const frontRight = new THREE.Mesh(this.mats.box(3.35, 3.05, 0.2), matWall);
    frontRight.position.set(1.68, 1.66, 2.72);
    frontRight.castShadow = true;
    const frontRightWin = new THREE.Mesh(this.mats.box(1.35, 1.15, 0.08), this.mats.matGlassClear);
    frontRightWin.position.set(1.72, 1.72, 2.78);
    root.add(frontLeftLow, frontLeftTop, frontWindowGlass, frontDoorHeader, frontRight, frontRightWin);

    // Hinged FRONT_DOOR Pivot (opens inward/outward when resident exits or enters!)
    const doorPivot = new THREE.Group();
    doorPivot.position.set(-1.05, 0.2, 2.72);
    const doorLeaf = new THREE.Mesh(this.mats.box(0.96, 2.12, 0.08), this.mats.matWoodDark);
    doorLeaf.position.set(0.48, 1.06, 0);
    doorLeaf.castShadow = true;
    const doorHandle = new THREE.Mesh(this.mats.sphere(0.045, 6, 6), this.mats.matGold);
    doorHandle.position.set(0.84, 1.02, 0.06);
    doorPivot.add(doorLeaf, doorHandle);
    root.add(doorPivot);

    // 3. Cutaway Roof Group (hides seamlessly when player approaches < 14.0m!)
    const roofGroup = new THREE.Group();
    roofGroup.name = `${desc.homeId}_roof`;
    const roofBase = new THREE.Mesh(this.mats.box(7.5, 0.22, 7.6), matTrim);
    roofBase.position.set(0, 3.24, 0.6);
    roofBase.castShadow = true;
    const roofSlopeL = new THREE.Mesh(this.mats.box(4.2, 0.22, 7.8), matRoof);
    roofSlopeL.position.set(-1.75, 4.08, 0.6);
    roofSlopeL.rotation.z = 0.44;
    roofSlopeL.castShadow = true;
    const roofSlopeR = new THREE.Mesh(this.mats.box(4.2, 0.22, 7.8), matRoof);
    roofSlopeR.position.set(1.75, 4.08, 0.6);
    roofSlopeR.rotation.z = -0.44;
    roofSlopeR.castShadow = true;
    const ridgeCap = new THREE.Mesh(this.mats.box(0.32, 0.24, 7.9), matAccent);
    ridgeCap.position.set(0, 4.92, 0.6);
    roofGroup.add(roofBase, roofSlopeL, roofSlopeR, ridgeCap);
    root.add(roofGroup);

    // 4. Modular Active Interior Group (culled cleanly beyond 20.5m for steady 60 FPS!)
    const interiorGroup = new THREE.Group();
    interiorGroup.name = `${desc.homeId}_interior`;

    // Interior partial divider between Living/Dining (West) and Bedroom/Rest (East)
    const divider = new THREE.Mesh(this.mats.box(0.14, 2.35, 3.2), matInnerWall);
    divider.position.set(0.28, 1.38, -1.2);
    interiorGroup.add(divider);

    // Smart Object A: LIVING_ROOM_SOFA_TV (West front)
    const sofaBase = new THREE.Mesh(this.mats.box(1.85, 0.42, 0.82), matSofa);
    sofaBase.position.set(-1.85, 0.42, 1.38);
    const sofaBack = new THREE.Mesh(this.mats.box(1.85, 0.56, 0.18), matSofa);
    sofaBack.position.set(-1.85, 0.72, 1.72);
    const tvStand = new THREE.Mesh(this.mats.box(1.42, 0.48, 0.42), this.mats.matWoodDark);
    tvStand.position.set(-1.85, 0.44, -0.18);
    const tvFrame = new THREE.Mesh(this.mats.box(1.06, 0.64, 0.08), this.mats.matDarkMetal);
    tvFrame.position.set(-1.85, 1.02, -0.18);
    const tvScreenMat = new THREE.MeshStandardMaterial({
      color: '#1E293B',
      emissive: new THREE.Color('#38BDF8'),
      emissiveIntensity: 0.06,
      roughness: 0.22,
    });
    this.ownDisposables.push(tvScreenMat);
    const tvScreen = new THREE.Mesh(this.mats.box(0.94, 0.54, 0.04), tvScreenMat);
    tvScreen.position.set(-1.85, 1.02, -0.12);
    const rug = new THREE.Mesh(this.mats.box(1.9, 0.03, 1.15), this.mats.solid('#D8C3A5', 0.92));
    rug.position.set(-1.85, 0.225, 0.62);
    interiorGroup.add(sofaBase, sofaBack, tvStand, tvFrame, tvScreen, rug);

    // Smart Object B: DINING_TABLE (West back)
    const diningTop = new THREE.Mesh(this.mats.box(1.38, 0.08, 0.88), this.mats.matWood);
    diningTop.position.set(-1.82, 0.86, -1.85);
    for (const [lx, lz] of [[-2.42, -2.2], [-1.22, -2.2], [-2.42, -1.5], [-1.22, -1.5]]) {
      const leg = new THREE.Mesh(this.mats.box(0.07, 0.66, 0.07), this.mats.matWoodDark);
      leg.position.set(lx, 0.52, lz);
      interiorGroup.add(leg);
    }
    const plate = new THREE.Mesh(this.mats.cyl(0.14, 0.11, 0.03, 10), this.mats.matWhite);
    plate.position.set(-1.82, 0.92, -1.78);
    const diningChair = new THREE.Mesh(this.mats.box(0.46, 0.44, 0.46), this.mats.matWoodDark);
    diningChair.position.set(-1.82, 0.42, -1.16);
    interiorGroup.add(diningTop, plate, diningChair);

    // Smart Object C: BEDROOM_BED (East back)
    const bedFrame = new THREE.Mesh(this.mats.box(1.52, 0.36, 2.08), this.mats.matWoodDark);
    bedFrame.position.set(1.88, 0.38, -1.62);
    const mattress = new THREE.Mesh(this.mats.box(1.4, 0.22, 1.94), matBedSheet);
    mattress.position.set(1.88, 0.62, -1.62);
    const blanket = new THREE.Mesh(this.mats.box(1.42, 0.14, 1.24), matBlanket);
    blanket.position.set(1.88, 0.72, -1.32);
    const pillow = new THREE.Mesh(this.mats.box(0.86, 0.14, 0.42), matPillow);
    pillow.position.set(1.88, 0.78, -2.32);
    interiorGroup.add(bedFrame, mattress, blanket, pillow);

    // Smart Object D: REST_SPOT (East front lounge corner)
    const restMat = new THREE.Mesh(this.mats.box(1.45, 0.05, 1.15), this.mats.solid('#C9A87C', 0.9));
    restMat.position.set(1.85, 0.23, 1.12);
    const restChair = new THREE.Mesh(this.mats.box(0.68, 0.44, 0.68), matSofa);
    restChair.position.set(1.85, 0.42, 1.12);
    interiorGroup.add(restMat, restChair);

    // Warm interior ceiling lamp indicator
    const lampMat = new THREE.MeshStandardMaterial({
      color: '#FFFBEB',
      emissive: new THREE.Color('#FBBF24'),
      emissiveIntensity: 0.25,
      roughness: 0.3,
    });
    this.ownDisposables.push(lampMat);
    const lampBulb = new THREE.Mesh(this.mats.sphere(0.14, 8, 6), lampMat);
    lampBulb.position.set(0, 2.7, 0);
    interiorGroup.add(lampBulb);

    interiorGroup.visible = false;
    root.add(interiorGroup);

    // Register solid exterior obstacle box so player/cart glides around house walls cleanly
    this.obstacleBoxes.push({
      minX: desc.houseCenter.x - 3.6,
      maxX: desc.houseCenter.x + 3.6,
      minZ: desc.houseCenter.z - 3.2,
      maxZ: desc.houseCenter.z + 4.45,
      maxY: 4.8,
      label: desc.homeId,
    });

    // Compute world-space anchors for all 6 SmartObjectTypes
    const toWorld = (lx: number, ly: number, lz: number, localYaw: number): SmartObjectAnchor => {
      const cos = Math.cos(desc.homeYaw);
      const sin = Math.sin(desc.homeYaw);
      return {
        pos: new THREE.Vector3(
          desc.houseCenter.x + lx * cos + lz * sin,
          ly,
          desc.houseCenter.z - lx * sin + lz * cos,
        ),
        yaw: desc.homeYaw + localYaw,
      };
    };

    const anchors: Record<SmartObjectType, SmartObjectAnchor> = {
      FRONT_DOOR: toWorld(-0.55, 0.2, 2.95, 0),
      LIVING_ROOM_SOFA_TV: toWorld(-1.85, 0.24, 1.24, Math.PI), // Seated on sofa facing TV (-Z)
      BEDROOM_BED: toWorld(1.88, 0.72, -1.62, 0),
      PORCH_CHAIR: toWorld(1.75, 0.22, 3.62, 0), // Seated on porch chair facing street (+Z)
      DINING_TABLE: toWorld(-1.82, 0.24, -1.16, Math.PI), // Seated facing dining table
      REST_SPOT: toWorld(1.85, 0.24, 1.18, Math.PI * 0.85),
    };

    const doorExitPoint = toWorld(-0.55, 0.14, 6.25, 0).pos;

    return {
      descriptor: desc,
      root,
      roofGroup,
      interiorGroup,
      doorPivot,
      tvScreenMat,
      lampMat,
      porchLightMat,
      anchors,
      doorExitPoint,
      roofHidden: false,
      interiorVisible: false,
      doorOpenProgress: 0,
      doorHoldTimer: 0,
      tvActive: false,
    };
  }

  public getObstacleBoxes(): readonly AvatarObstacleBox[] {
    return this.obstacleBoxes;
  }

  public getSmartObjectAnchor(homeId: string, smartObject: SmartObjectType): SmartObjectAnchor | null {
    return this.units.get(homeId)?.anchors[smartObject] ?? null;
  }

  public getDoorExitPoint(homeId: string): THREE.Vector3 | null {
    return this.units.get(homeId)?.doorExitPoint ?? null;
  }

  public triggerDoorOpen(homeId: string, durationSec = 2.0): void {
    const u = this.units.get(homeId);
    if (u) u.doorHoldTimer = Math.max(u.doorHoldTimer, durationSec);
  }

  /**
   * Updates cutaway roof hysteresis, interior visibility culling, hinged FrontDoors,
   * flickering TV screens, and evening lighting. Returns `activeTvProximity01` (0..1)
   * for subtle spatial indoor TV hum SFX.
   */
  public update(
    dt: number,
    elapsed: number,
    hour: number,
    focusPos: Vec3Like,
    agents: readonly ResidentNpcAgent[],
  ): { activeTvProximity01: number } {
    const safeDt = Math.max(0, Math.min(0.1, dt));
    const cull = KALIBARU_CONFIG.npc_home_routine_config.interior_culling;
    const isEvening = hour >= 16.8 || hour < 6.35;
    let maxTvProximity = 0;

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      const u = this.units.get(a.homeId);
      if (!u) continue;

      const dist = Math.hypot(focusPos.x - a.doorPosition.x, focusPos.z - a.doorPosition.z);

      // 1. Cutaway roof hysteresis (< 14.0m hide, > 16.5m show)
      if (u.roofHidden) {
        if (dist > cull.cutaway_exit_distance) {
          u.roofHidden = false;
          u.roofGroup.visible = true;
        }
      } else if (dist < cull.cutaway_enter_distance) {
        u.roofHidden = true;
        u.roofGroup.visible = false;
      }

      // 2. Interior mesh visibility culling (< 18.0m show, > 20.5m hide)
      if (u.interiorVisible) {
        if (dist > cull.render_exit_distance) {
          u.interiorVisible = false;
          u.interiorGroup.visible = false;
        }
      } else if (dist < cull.render_enter_distance) {
        u.interiorVisible = true;
        u.interiorGroup.visible = true;
      }

      // 3. Hinged FrontDoor animation on exit/enter
      if (a.state === 'EXITING_HOUSE' || a.state === 'RETURNING_HOME') {
        const dDoor = Math.hypot(a.position.x - a.doorPosition.x, a.position.z - a.doorPosition.z);
        if (dDoor < 2.2) {
          u.doorHoldTimer = Math.max(u.doorHoldTimer, 1.1);
        }
      }
      if (u.doorHoldTimer > 0) {
        u.doorHoldTimer = Math.max(0, u.doorHoldTimer - safeDt);
      }
      const targetDoor = u.doorHoldTimer > 0 ? 1 : 0;
      u.doorOpenProgress += (targetDoor - u.doorOpenProgress) * (1 - Math.exp(-8.5 * safeDt));
      u.doorPivot.rotation.y = -u.doorOpenProgress * 1.38;

      // 4. Active TV screen glow flicker when resident is WATCHING_TV
      u.tvActive = a.state === 'WATCHING_TV';
      if (u.interiorVisible) {
        if (u.tvActive) {
          const flicker = 0.85 + Math.sin(elapsed * 11.5 + i * 2.1) * 0.22 + Math.cos(elapsed * 5.3 + i) * 0.14;
          u.tvScreenMat.emissiveIntensity = flicker;
          if (dist < 13.5) {
            const prox = Math.max(0, 1 - dist / 13.5);
            if (prox > maxTvProximity) maxTvProximity = prox;
          }
        } else {
          u.tvScreenMat.emissiveIntensity = 0.04;
        }
        const awakeInside = a.isInsideHouse && a.state !== 'SLEEPING' && a.state !== 'NAP';
        u.lampMat.emissiveIntensity = isEvening && awakeInside ? 1.1 : awakeInside ? 0.35 : 0.05;
      }

      u.porchLightMat.emissiveIntensity = isEvening ? 1.05 : 0.12;
    }

    return { activeTvProximity01: maxTvProximity };
  }

  public getQaSummary(): NeighborhoodHomeQaEntry[] {
    const out: NeighborhoodHomeQaEntry[] = [];
    for (const u of this.units.values()) {
      out.push({
        homeId: u.descriptor.homeId,
        roofHidden: u.roofHidden,
        interiorVisible: u.interiorVisible,
        doorOpenProgress: Number(u.doorOpenProgress.toFixed(2)),
        tvActive: u.tvActive,
      });
    }
    return out;
  }

  public dispose(scene: THREE.Scene): void {
    disposeGroupChildren(this.group);
    for (const d of this.ownDisposables) d.dispose();
    this.ownDisposables.length = 0;
    this.units.clear();
    scene.remove(this.group);
  }
}
