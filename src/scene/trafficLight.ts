import * as THREE from 'three';
import { batchStaticGroup } from './engine/StaticBatcher';
import { addInstanced, disposeGroupChildren, type MaterialLibrary } from './materials';
import { SPATIAL } from './world/SpatialLayout';

export type TrafficPhase =
  | 'VEHICLES_GREEN'
  | 'VEHICLES_YELLOW'
  | 'ALL_RED_CLEAR'
  | 'PED_GREEN'
  | 'PED_FLASH'
  | 'POST_PED_RED';

/**
 * Re-exported ROAD_GEOMETRY derived directly from SpatialLayout (Authentic Indonesian Left-Hand Traffic!).
 * - Eastbound (-> +X): North half (driver's LEFT side)
 * - Westbound (<- -X): South half (driver's LEFT side)
 */
export const ROAD_GEOMETRY = {
  roadCenterZ: SPATIAL.roadCenterZ,
  roadMinZ: SPATIAL.roadMinZ,
  roadMaxZ: SPATIAL.roadMaxZ,
  eastboundCarZ: SPATIAL.eastboundCarZ,
  eastboundMotorZ: SPATIAL.eastboundMotorZ,
  westboundCarZ: SPATIAL.westboundCarZ,
  westboundMotorZ: SPATIAL.westboundMotorZ,
  northSidewalkZ: SPATIAL.northSidewalkZ,
  northCurbWaitZ: SPATIAL.northCurbWaitZ,
  southSidewalkZ: SPATIAL.southSidewalkZ,
  southCurbWaitZ: SPATIAL.southCurbWaitZ,
  crosswalkHalfX: SPATIAL.crosswalkHalfX,
  eastboundStopX: SPATIAL.eastboundStopX,
  westboundStopX: SPATIAL.westboundStopX,
} as const;

/**
 * Authentic Indonesian APILL (Alat Pemberi Isyarat Lalu Lintas) Pelican Crosswalk System.
 * Upgraded for Stage 2:
 * - Positioned cleanly outside pedestrian waiting zones (`x = ±3.55, z = 7.06 / 12.94`)
 * - Taller clearance (`5.15m`) so cantilever arms NEVER obstruct the Gerobak/Ruko view or clip vehicles
 * - Faces incoming Indonesian Left-Hand Traffic correctly (North-East pole faces -X Eastbound; South-West pole faces +X Westbound!)
 * - Full GPU dispose() cleanup
 */
export class TrafficLightSystem {
  public readonly group = new THREE.Group();
  public phase: TrafficPhase = 'VEHICLES_GREEN';
  public phaseTimer = 0;

  private matVehRed: THREE.MeshStandardMaterial;
  private matVehYellow: THREE.MeshStandardMaterial;
  private matVehGreen: THREE.MeshStandardMaterial;
  private matPedRed: THREE.MeshStandardMaterial;
  private matPedGreen: THREE.MeshStandardMaterial;
  private lastPedWaitingCount = 0;
  private lastCrosswalkHasPed = false;
  private lastCrosswalkHasVehicle = false;
  private lastLensMask = -1;

  private static readonly PHASE_BY_CODE: TrafficPhase[] = [
    'VEHICLES_GREEN',
    'VEHICLES_YELLOW',
    'ALL_RED_CLEAR',
    'PED_GREEN',
    'PED_FLASH',
    'POST_PED_RED',
  ];

  constructor(parent: THREE.Object3D, mats: MaterialLibrary) {
    this.group.name = 'apill_traffic_light_system';

    this.matVehRed = new THREE.MeshStandardMaterial({
      color: '#451212',
      emissive: new THREE.Color('#FF2A2A'),
      emissiveIntensity: 0.05,
      roughness: 0.18,
      metalness: 0.08,
    });
    this.matVehYellow = new THREE.MeshStandardMaterial({
      color: '#4A3A0E',
      emissive: new THREE.Color('#FFB800'),
      emissiveIntensity: 0.05,
      roughness: 0.18,
      metalness: 0.08,
    });
    this.matVehGreen = new THREE.MeshStandardMaterial({
      color: '#0D3B26',
      emissive: new THREE.Color('#16E06B'),
      emissiveIntensity: 1.55,
      roughness: 0.18,
      metalness: 0.08,
    });
    this.matPedRed = new THREE.MeshStandardMaterial({
      color: '#451212',
      emissive: new THREE.Color('#FF2E2E'),
      emissiveIntensity: 1.35,
      roughness: 0.22,
      metalness: 0.06,
    });
    this.matPedGreen = new THREE.MeshStandardMaterial({
      color: '#0D3B26',
      emissive: new THREE.Color('#10E872'),
      emissiveIntensity: 0.05,
      roughness: 0.22,
      metalness: 0.06,
    });

    this.buildTwinApillPoles(mats);
    this.applyLensVisuals(0);
    parent.add(this.group);
  }

  private buildTwinApillPoles(mats: MaterialLibrary) {
    // Indonesian Left-Hand Traffic facing:
    // - North-East pole (x=+3.55, z=7.06) faces -X (Eastbound cars approaching from left on north lane)
    // - South-West pole (x=-3.55, z=12.94) faces +X (Westbound cars approaching from right on south lane)
    const poles: { poleX: number; poleZ: number; armDirZ: 1 | -1; faceDirX: 1 | -1 }[] = [
      { poleX: SPATIAL.apillNorthPoleX, poleZ: SPATIAL.apillNorthPoleZ, armDirZ: 1, faceDirX: -1 },
      { poleX: SPATIAL.apillSouthPoleX, poleZ: SPATIAL.apillSouthPoleZ, armDirZ: -1, faceDirX: 1 },
    ];
    const armLen = 2.2;
    const baseY = 0.14;

    const baseSpecs: { pos: [number, number, number] }[] = [];
    const stripeSpecs: { pos: [number, number, number] }[] = [];
    const mastSpecs: { pos: [number, number, number] }[] = [];
    const armSpecs: { pos: [number, number, number]; rotX: number }[] = [];
    const braceSpecs: { pos: [number, number, number]; rotX: number }[] = [];
    const collarSpecs: { pos: [number, number, number] }[] = [];
    const housingSpecs: { pos: [number, number, number]; rotY: number }[] = [];
    const backPlateSpecs: { pos: [number, number, number]; rotY: number }[] = [];
    const redLensSpecs: { pos: [number, number, number]; rotZ: number }[] = [];
    const yellowLensSpecs: { pos: [number, number, number]; rotZ: number }[] = [];
    const greenLensSpecs: { pos: [number, number, number]; rotZ: number }[] = [];
    const hoodSpecs: { pos: [number, number, number]; rotY: number }[] = [];
    const pedHousingSpecs: { pos: [number, number, number]; rotY: number }[] = [];
    const pedRedSpecs: { pos: [number, number, number]; rotY: number }[] = [];
    const pedGreenSpecs: { pos: [number, number, number]; rotY: number }[] = [];
    const btnSpecs: { pos: [number, number, number] }[] = [];

    for (const p of poles) {
      baseSpecs.push({ pos: [p.poleX, baseY + 0.18, p.poleZ] });
      stripeSpecs.push({ pos: [p.poleX, baseY + 0.88, p.poleZ] });
      mastSpecs.push({ pos: [p.poleX, baseY + 2.85, p.poleZ] });
      armSpecs.push({ pos: [p.poleX, baseY + 5.05, p.poleZ + p.armDirZ * (armLen * 0.5)], rotX: Math.PI / 2 });
      braceSpecs.push({ pos: [p.poleX, baseY + 4.62, p.poleZ + p.armDirZ * 0.44], rotX: p.armDirZ * 0.72 });
      collarSpecs.push({ pos: [p.poleX, baseY + 5.12, p.poleZ] });

      const vehRotY = p.faceDirX === 1 ? Math.PI / 2 : -Math.PI / 2;
      const headPositions: [number, number, number][] = [
        [p.poleX, baseY + 4.86, p.poleZ + p.armDirZ * (armLen - 0.34)],
        [p.poleX + p.faceDirX * 0.16, baseY + 3.25, p.poleZ],
      ];

      for (const [hx, hy, hz] of headPositions) {
        housingSpecs.push({ pos: [hx, hy, hz], rotY: vehRotY });
        backPlateSpecs.push({ pos: [hx - p.faceDirX * 0.15, hy, hz], rotY: vehRotY });
        const lensX = hx + p.faceDirX * 0.17;
        const hoodX = hx + p.faceDirX * 0.23;
        redLensSpecs.push({ pos: [lensX, hy + 0.3, hz], rotZ: Math.PI / 2 });
        yellowLensSpecs.push({ pos: [lensX, hy, hz], rotZ: Math.PI / 2 });
        greenLensSpecs.push({ pos: [lensX, hy - 0.3, hz], rotZ: Math.PI / 2 });
        hoodSpecs.push({ pos: [hoodX, hy + 0.42, hz], rotY: vehRotY });
        hoodSpecs.push({ pos: [hoodX, hy + 0.12, hz], rotY: vehRotY });
        hoodSpecs.push({ pos: [hoodX, hy - 0.18, hz], rotY: vehRotY });
      }

      const pedRotY = p.armDirZ > 0 ? 0 : Math.PI;
      const pedX = p.poleX + p.faceDirX * 0.14;
      const pedZ = p.poleZ;
      pedHousingSpecs.push({ pos: [pedX, baseY + 2.48, pedZ], rotY: pedRotY });
      pedRedSpecs.push({ pos: [pedX, baseY + 2.63, pedZ + p.armDirZ * 0.12], rotY: pedRotY });
      pedGreenSpecs.push({ pos: [pedX, baseY + 2.33, pedZ + p.armDirZ * 0.12], rotY: pedRotY });
      btnSpecs.push({ pos: [pedX, baseY + 1.15, pedZ] });
    }

    const addStatic = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      specs: { pos: [number, number, number]; rotX?: number; rotY?: number; rotZ?: number }[],
      castShadow = false,
    ) => {
      for (const s of specs) {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(s.pos[0], s.pos[1], s.pos[2]);
        if (s.rotX) mesh.rotation.x = s.rotX;
        if (s.rotY) mesh.rotation.y = s.rotY;
        if (s.rotZ) mesh.rotation.z = s.rotZ;
        mesh.castShadow = castShadow;
        this.group.add(mesh);
      }
    };

    addStatic(mats.cyl(0.2, 0.24, 0.36, 10), mats.matConcrete, baseSpecs, true);
    addStatic(mats.cyl(0.1, 0.11, 0.96, 10), mats.awning('#FACC15', '#1F2937'), stripeSpecs);
    addStatic(mats.cyl(0.085, 0.1, 4.95, 10), mats.matDarkMetal, mastSpecs, true);
    addStatic(mats.cyl(0.062, 0.075, armLen, 8), mats.matDarkMetal, armSpecs, true);
    addStatic(mats.cyl(0.032, 0.032, 1.1, 6), mats.matDarkMetal, braceSpecs);
    addStatic(mats.cyl(0.095, 0.095, 0.08, 10), mats.matWhite, collarSpecs);

    addStatic(mats.box(0.32, 1.0, 0.3), mats.matRubber, housingSpecs, true);
    addStatic(mats.box(0.42, 1.1, 0.045), mats.solid('#1E293B', 0.65), backPlateSpecs);
    addStatic(mats.box(0.26, 0.04, 0.15), mats.matRubber, hoodSpecs);
    addStatic(mats.box(0.3, 0.64, 0.22), mats.matRubber, pedHousingSpecs);
    addStatic(mats.box(0.13, 0.22, 0.13), mats.solid('#FACC15', 0.42), btnSpecs);

    batchStaticGroup(this.group, 'batch_apill');

    const lensGeo = mats.cyl(0.115, 0.115, 0.06, 12);
    addInstanced(this.group, lensGeo, this.matVehRed, redLensSpecs);
    addInstanced(this.group, lensGeo, this.matVehYellow, yellowLensSpecs);
    addInstanced(this.group, lensGeo, this.matVehGreen, greenLensSpecs);
    addInstanced(this.group, mats.box(0.21, 0.21, 0.05), this.matPedRed, pedRedSpecs);
    addInstanced(this.group, mats.box(0.21, 0.21, 0.05), this.matPedGreen, pedGreenSpecs);
    for (const child of this.group.children) {
      child.matrixAutoUpdate = false;
      child.updateMatrix();
    }
  }

  public shouldVehiclesStop(): boolean {
    return this.phase !== 'VEHICLES_GREEN' || this.lastCrosswalkHasPed;
  }

  public canPedestrianStartCrossing(): boolean {
    return this.phase === 'PED_GREEN' && !this.lastCrosswalkHasVehicle;
  }

  public isCrosswalkPedestrianActive(): boolean {
    return this.phase === 'PED_GREEN' || this.phase === 'PED_FLASH';
  }

  public forcePhase(phase: TrafficPhase) {
    this.phase = phase;
    this.phaseTimer = 0;
    this.lastLensMask = -1;
    this.applyLensVisuals(0);
  }

  public syncFromWasm(t: Float32Array, elapsed: number) {
    const code = Math.max(0, Math.min(5, Math.round(t[0])));
    this.phase = TrafficLightSystem.PHASE_BY_CODE[code] ?? 'VEHICLES_GREEN';
    this.phaseTimer = t[1];
    this.lastPedWaitingCount = Math.round(t[2]);
    this.lastCrosswalkHasPed = t[4] >= 0.5;
    this.lastCrosswalkHasVehicle = t[5] >= 0.5;
    this.applyLensFlags(
      t[6] >= 0.5,
      t[7] >= 0.5,
      t[8] >= 0.5,
      t[9] >= 0.5,
      t[10] >= 0.5,
      elapsed,
    );
  }

  public update(
    dt: number,
    elapsed: number,
    pedWaitingCount: number,
    crosswalkHasPed: boolean,
    crosswalkHasVehicle: boolean,
  ) {
    this.lastPedWaitingCount = pedWaitingCount;
    this.lastCrosswalkHasPed = crosswalkHasPed;
    this.lastCrosswalkHasVehicle = crosswalkHasVehicle;
    this.phaseTimer += dt;

    switch (this.phase) {
      case 'VEHICLES_GREEN': {
        const minGreen = this.lastPedWaitingCount > 0 ? 5.4 : 11.5;
        if (this.phaseTimer >= minGreen) {
          this.phase = 'VEHICLES_YELLOW';
          this.phaseTimer = 0;
        }
        break;
      }
      case 'VEHICLES_YELLOW': {
        if (this.phaseTimer >= 2.4) {
          this.phase = 'ALL_RED_CLEAR';
          this.phaseTimer = 0;
        }
        break;
      }
      case 'ALL_RED_CLEAR': {
        if (this.phaseTimer >= 1.4 && (!crosswalkHasVehicle || this.phaseTimer >= 4.5)) {
          this.phase = 'PED_GREEN';
          this.phaseTimer = 0;
        }
        break;
      }
      case 'PED_GREEN': {
        if (this.phaseTimer >= 7.5) {
          this.phase = 'PED_FLASH';
          this.phaseTimer = 0;
        }
        break;
      }
      case 'PED_FLASH': {
        if (this.phaseTimer >= 3.0) {
          this.phase = 'POST_PED_RED';
          this.phaseTimer = 0;
        }
        break;
      }
      case 'POST_PED_RED': {
        if (this.phaseTimer >= 1.2 && (!crosswalkHasPed || this.phaseTimer >= 8.0)) {
          this.phase = 'VEHICLES_GREEN';
          this.phaseTimer = 0;
        }
        break;
      }
    }

    this.applyLensVisuals(elapsed);
  }

  private applyLensVisuals(elapsed: number) {
    const vehGreenOn = this.phase === 'VEHICLES_GREEN';
    const vehYellowOn = this.phase === 'VEHICLES_YELLOW';
    const vehRedOn = !vehGreenOn && !vehYellowOn;

    const pedBlinkOn = Math.floor(elapsed * 5.0) % 2 === 0;
    const pedGreenOn = this.phase === 'PED_GREEN' || (this.phase === 'PED_FLASH' && pedBlinkOn);
    const pedRedOn = !pedGreenOn && this.phase !== 'PED_FLASH';
    this.applyLensFlags(vehRedOn, vehYellowOn, vehGreenOn, pedGreenOn, pedRedOn, elapsed);
  }

  private applyLensFlags(
    vehRedOn: boolean,
    vehYellowOn: boolean,
    vehGreenOn: boolean,
    pedGreenOn: boolean,
    pedRedOn: boolean,
    _elapsed: number,
  ) {
    const mask =
      (vehRedOn ? 1 : 0) |
      (vehYellowOn ? 2 : 0) |
      (vehGreenOn ? 4 : 0) |
      (pedGreenOn ? 8 : 0) |
      (pedRedOn ? 16 : 0);
    if (mask === this.lastLensMask) return;
    this.lastLensMask = mask;

    this.matVehRed.emissiveIntensity = vehRedOn ? 1.85 : 0.04;
    this.matVehRed.color.set(vehRedOn ? '#FF4D4D' : '#3E1414');

    this.matVehYellow.emissiveIntensity = vehYellowOn ? 1.75 : 0.04;
    this.matVehYellow.color.set(vehYellowOn ? '#FFD13B' : '#443510');

    this.matVehGreen.emissiveIntensity = vehGreenOn ? 1.65 : 0.04;
    this.matVehGreen.color.set(vehGreenOn ? '#22F07A' : '#0E3522');

    this.matPedRed.emissiveIntensity = pedRedOn ? 1.55 : 0.04;
    this.matPedRed.color.set(pedRedOn ? '#FF4D4D' : '#3E1414');

    this.matPedGreen.emissiveIntensity = pedGreenOn ? 1.6 : 0.04;
    this.matPedGreen.color.set(pedGreenOn ? '#22F07A' : '#0E3522');
  }

  public dispose() {
    disposeGroupChildren(this.group);
    this.matVehRed.dispose();
    this.matVehYellow.dispose();
    this.matVehGreen.dispose();
    this.matPedRed.dispose();
    this.matPedGreen.dispose();
  }
}
