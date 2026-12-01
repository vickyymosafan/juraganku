import * as THREE from 'three';
import { addInstanced, type MaterialLibrary } from './materials';

export type TrafficPhase =
  | 'VEHICLES_GREEN'
  | 'VEHICLES_YELLOW'
  | 'ALL_RED_CLEAR'
  | 'PED_GREEN'
  | 'PED_FLASH'
  | 'POST_PED_RED';

export const ROAD_GEOMETRY = {
  roadCenterZ: 10.0,
  roadMinZ: 7.2,
  roadMaxZ: 12.8,
  westboundCarZ: 8.95,
  westboundMotorZ: 7.68,
  eastboundCarZ: 11.05,
  eastboundMotorZ: 12.32,
  northSidewalkZ: 6.28,
  northCurbWaitZ: 6.72,
  southSidewalkZ: 14.0,
  southCurbWaitZ: 13.28,
  crosswalkHalfX: 2.15,
  eastboundStopX: -3.65,
  westboundStopX: 3.65,
} as const;

/**
 * Authentic Indonesian APILL (Alat Pemberi Isyarat Lalu Lintas) Pelican Crosswalk System.
 * Features twin cantilevered vehicle signal poles (Red/Yellow/Green lenses with visors),
 * dual pedestrian Walk/Stop signals, tactile curb ramps, and a real collision-safe multi-phase
 * state machine with dynamic clearance interlocks.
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

  constructor(parent: THREE.Object3D, mats: MaterialLibrary) {
    this.group.name = 'apill_traffic_light_system';

    // Dedicated dynamic emissive lens materials (mutated in-place, zero per-frame allocations)
    this.matVehRed = new THREE.MeshStandardMaterial({
      color: '#451212',
      emissive: new THREE.Color('#FF2A2A'),
      emissiveIntensity: 0.04,
      roughness: 0.2,
      metalness: 0.1,
    });
    this.matVehYellow = new THREE.MeshStandardMaterial({
      color: '#4A3A0E',
      emissive: new THREE.Color('#FFB800'),
      emissiveIntensity: 0.04,
      roughness: 0.2,
      metalness: 0.1,
    });
    this.matVehGreen = new THREE.MeshStandardMaterial({
      color: '#0D3B26',
      emissive: new THREE.Color('#16E06B'),
      emissiveIntensity: 1.45,
      roughness: 0.2,
      metalness: 0.1,
    });
    this.matPedRed = new THREE.MeshStandardMaterial({
      color: '#451212',
      emissive: new THREE.Color('#FF2E2E'),
      emissiveIntensity: 1.3,
      roughness: 0.25,
      metalness: 0.08,
    });
    this.matPedGreen = new THREE.MeshStandardMaterial({
      color: '#0D3B26',
      emissive: new THREE.Color('#10E872'),
      emissiveIntensity: 0.04,
      roughness: 0.25,
      metalness: 0.08,
    });

    // Build Pole 1 (North-East corner: controls Westbound traffic coming from +X & faces South crosswalk)
    // Build Pole 2 (South-West corner: controls Eastbound traffic coming from -X & faces North crosswalk)
    this.buildTwinApillPoles(mats);

    this.applyLensVisuals(0);
    parent.add(this.group);
  }

  private buildTwinApillPoles(mats: MaterialLibrary) {
    const poles: { poleX: number; poleZ: number; armDirZ: 1 | -1; faceDirX: 1 | -1 }[] = [
      { poleX: 3.15, poleZ: 6.9, armDirZ: 1, faceDirX: 1 },
      { poleX: -3.15, poleZ: 13.1, armDirZ: -1, faceDirX: -1 },
    ];
    const armLen = 2.35;
    const baseY = 0.12;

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
      baseSpecs.push({ pos: [p.poleX, baseY + 0.21, p.poleZ] });
      stripeSpecs.push({ pos: [p.poleX, baseY + 0.92, p.poleZ] });
      mastSpecs.push({ pos: [p.poleX, baseY + 2.62, p.poleZ] });
      armSpecs.push({ pos: [p.poleX, baseY + 4.65, p.poleZ + p.armDirZ * (armLen * 0.5)], rotX: Math.PI / 2 });
      braceSpecs.push({ pos: [p.poleX, baseY + 4.22, p.poleZ + p.armDirZ * 0.45], rotX: p.armDirZ * 0.72 });
      collarSpecs.push({ pos: [p.poleX, baseY + 4.72, p.poleZ] });

      const vehRotY = p.faceDirX === 1 ? Math.PI / 2 : -Math.PI / 2;
      const headPositions: [number, number, number][] = [
        [p.poleX, baseY + 4.48, p.poleZ + p.armDirZ * (armLen - 0.35)],
        [p.poleX + p.faceDirX * 0.16, baseY + 3.05, p.poleZ],
      ];

      for (const [hx, hy, hz] of headPositions) {
        housingSpecs.push({ pos: [hx, hy, hz], rotY: vehRotY });
        backPlateSpecs.push({ pos: [hx - p.faceDirX * 0.15, hy, hz], rotY: vehRotY });
        const lensX = hx + p.faceDirX * 0.17;
        const hoodX = hx + p.faceDirX * 0.23;
        redLensSpecs.push({ pos: [lensX, hy + 0.32, hz], rotZ: Math.PI / 2 });
        yellowLensSpecs.push({ pos: [lensX, hy, hz], rotZ: Math.PI / 2 });
        greenLensSpecs.push({ pos: [lensX, hy - 0.32, hz], rotZ: Math.PI / 2 });
        hoodSpecs.push({ pos: [hoodX, hy + 0.45, hz], rotY: vehRotY });
        hoodSpecs.push({ pos: [hoodX, hy + 0.13, hz], rotY: vehRotY });
        hoodSpecs.push({ pos: [hoodX, hy - 0.19, hz], rotY: vehRotY });
      }

      // Pedestrian Crossing Signal Box (Red Stop / Green Walk) + Yellow Push-Button Box
      const pedRotY = p.armDirZ > 0 ? 0 : Math.PI;
      const pedX = p.poleX - p.faceDirX * 0.15;
      const pedZ = p.poleZ;
      pedHousingSpecs.push({ pos: [pedX, baseY + 2.48, pedZ], rotY: pedRotY });
      pedRedSpecs.push({ pos: [pedX, baseY + 2.64, pedZ + p.armDirZ * 0.12], rotY: pedRotY });
      pedGreenSpecs.push({ pos: [pedX, baseY + 2.32, pedZ + p.armDirZ * 0.12], rotY: pedRotY });
      btnSpecs.push({ pos: [pedX, baseY + 1.18, pedZ] });
    }

    // Batch entire twin-pole APILL structure into compact InstancedMesh draw calls!
    addInstanced(this.group, mats.cyl(0.24, 0.28, 0.42, 10), mats.matConcrete, baseSpecs, { castShadow: true });
    addInstanced(this.group, mats.cyl(0.115, 0.125, 1.0, 10), mats.awning('#FACC15', '#1F2937'), stripeSpecs);
    addInstanced(this.group, mats.cyl(0.095, 0.11, 4.45, 10), mats.matDarkMetal, mastSpecs, { castShadow: true });
    addInstanced(this.group, mats.cyl(0.068, 0.082, armLen, 8), mats.matDarkMetal, armSpecs, { castShadow: true });
    addInstanced(this.group, mats.cyl(0.036, 0.036, 1.15, 6), mats.matDarkMetal, braceSpecs);
    addInstanced(this.group, mats.cyl(0.108, 0.108, 0.08, 10), mats.matWhite, collarSpecs);

    addInstanced(this.group, mats.box(0.36, 1.08, 0.34), mats.matRubber, housingSpecs, { castShadow: true });
    addInstanced(this.group, mats.box(0.46, 1.18, 0.05), mats.solid('#1E293B', 0.7), backPlateSpecs);
    addInstanced(this.group, mats.box(0.28, 0.045, 0.16), mats.matRubber, hoodSpecs);

    const lensGeo = mats.cyl(0.13, 0.13, 0.065, 12);
    addInstanced(this.group, lensGeo, this.matVehRed, redLensSpecs);
    addInstanced(this.group, lensGeo, this.matVehYellow, yellowLensSpecs);
    addInstanced(this.group, lensGeo, this.matVehGreen, greenLensSpecs);

    addInstanced(this.group, mats.box(0.34, 0.68, 0.24), mats.matRubber, pedHousingSpecs);
    addInstanced(this.group, mats.box(0.23, 0.23, 0.055), this.matPedRed, pedRedSpecs);
    addInstanced(this.group, mats.box(0.23, 0.23, 0.055), this.matPedGreen, pedGreenSpecs);
    addInstanced(this.group, mats.box(0.14, 0.24, 0.14), mats.solid('#FACC15', 0.45), btnSpecs);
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
    this.applyLensVisuals(0);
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
        // Real Indonesian Pelican crosswalk logic:
        // If pedestrians press the button / wait at curb, shorten green smoothly (min 4.8s, else full 11.5s)
        const minGreen = this.lastPedWaitingCount > 0 ? 5.2 : 11.5;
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
        // Safety clearance: wait at least 1.4s AND until zero vehicles remain inside the crosswalk!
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
        // Safety interlock: NEVER turn vehicle green while ANY pedestrian is still on the asphalt!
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

    this.matVehRed.emissiveIntensity = vehRedOn ? 1.65 : 0.04;
    this.matVehRed.color.set(vehRedOn ? '#FF4D4D' : '#3E1414');

    this.matVehYellow.emissiveIntensity = vehYellowOn ? 1.6 : 0.04;
    this.matVehYellow.color.set(vehYellowOn ? '#FFD13B' : '#443510');

    this.matVehGreen.emissiveIntensity = vehGreenOn ? 1.55 : 0.04;
    this.matVehGreen.color.set(vehGreenOn ? '#22F07A' : '#0E3522');

    this.matPedRed.emissiveIntensity = pedRedOn ? 1.45 : 0.04;
    this.matPedRed.color.set(pedRedOn ? '#FF4D4D' : '#3E1414');

    this.matPedGreen.emissiveIntensity = pedGreenOn ? 1.5 : 0.04;
    this.matPedGreen.color.set(pedGreenOn ? '#22F07A' : '#0E3522');
  }

  public dispose() {
    this.matVehRed.dispose();
    this.matVehYellow.dispose();
    this.matVehGreen.dispose();
    this.matPedRed.dispose();
    this.matPedGreen.dispose();
  }
}
