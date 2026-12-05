import * as THREE from 'three';
import type { GlowHaloEntry } from './engine/GlowHaloSystem';
import { batchStaticGroup } from './engine/StaticBatcher';
import { addInstanced, disposeGroupChildren, type InstSpec, type MaterialLibrary } from './materials';
import { createRiverWaterMaterial, type RiverWaterHandles } from './shaders';
import { TrafficLightSystem } from './trafficLight';
import {
  buildIndonesianNeighborhood,
  buildKampusMerdeka,
  buildTamanWarga,
  buildTropicalPlanters,
  buildTropicalTreesInstanced,
  buildUrbanHorizon,
  type HouseBlueprintSpec,
  type TreeSpec,
} from './world/BuildingBlueprints';
import { SPATIAL } from './world/SpatialLayout';

export interface EnvironmentHandles {
  group: THREE.Group;
  riverWater: RiverWaterHandles;
  fountainJet: THREE.Mesh;
  trafficLight: TrafficLightSystem;
  lampGlowHalos: GlowHaloEntry[];
  dispose: () => void;
}

/**
 * Full Photorealistic Distrik Kalibaru Environment (Stage 2 Overhaul):
 * - Authentic Indonesian Left-Hand Traffic (Jl. Kalibaru Raya + Ojol Drop-Off & Grosir Loading bays)
 * - Continuous through-roads (Jl. Kampus Barat, Jl. Taman Timur, Jl. Tepi Sungai Selatan — zero dead ends!)
 * - 14+ varied Indonesian neighborhood houses (4 archetypes, reflective framed windows, fences, carports)
 * - Kampus Merdeka 2.0 (gate, courtyard, unobstructed flagpole plaza, bike parking)
 * - Taman Warga 2.0 (3-tier PBR stone fountain, jogging track, wooden gazebo, backed benches)
 * - Branching tropical foliage trees (InstancedMesh alphaTest leaves — zero cartoon spheres!)
 * - Urban Horizon Skyline + extended terrain (zero floating Monopoly-board edges!)
 * - Zero opaque clay clouds blocking top-down views (volumetric clouds live in SkyDome shader!)
 */
export function buildDistrictEnvironment(scene: THREE.Scene, mats: MaterialLibrary): EnvironmentHandles {
  const group = new THREE.Group();
  group.name = 'distrik_kalibaru_env';
  scene.add(group);

  // ==================== 1. EXTENDED TERRAIN, HORIZON SKYLINE & SUNGAI KALIBARU ====================
  buildUrbanHorizon(group, mats);

  const northGround = new THREE.Mesh(mats.box(134, 1.2, 74), mats.matGrass);
  northGround.position.set(0, -0.6, -21);
  northGround.receiveShadow = true;
  group.add(northGround);

  const southGround = new THREE.Mesh(mats.box(134, 1.2, 46), mats.matGrass);
  southGround.position.set(0, -0.6, 49);
  southGround.receiveShadow = true;
  group.add(southGround);

  // Riverbed & Photorealistic Capillary-Wave River Water
  const riverBedGeo = new THREE.PlaneGeometry(134, 12);
  riverBedGeo.userData.shared = true;
  const riverBed = new THREE.Mesh(riverBedGeo, mats.solid('#0C394A', 0.94, 0.0));
  riverBed.rotation.x = -Math.PI / 2;
  riverBed.position.set(0, -0.82, 21.0);
  group.add(riverBed);

  const riverWater = createRiverWaterMaterial();
  const riverGeo = new THREE.PlaneGeometry(134, 10.6, 72, 16);
  const riverMesh = new THREE.Mesh(riverGeo, riverWater.material);
  riverMesh.name = 'sungai_kalibaru_water';
  riverMesh.userData.dynamic = true;
  riverMesh.rotation.x = -Math.PI / 2;
  riverMesh.position.set(0, -0.2, 21.0);
  group.add(riverMesh);

  // Sculpted Batu Kali Stone Embankments + Concrete Coping + Riverside Safety Bollards
  addInstanced(
    group,
    mats.box(134, 0.92, 0.88),
    mats.matStoneWall,
    [
      { pos: [0, -0.18, 15.82] },
      { pos: [0, -0.18, 26.18] },
    ],
    { castShadow: true, receiveShadow: true },
  );
  addInstanced(
    group,
    mats.box(134, 0.16, 1.04),
    mats.matConcrete,
    [
      { pos: [0, 0.28, 15.82] },
      { pos: [0, 0.28, 26.18] },
    ],
    { castShadow: true, receiveShadow: true },
  );

  const bollardSpecs: InstSpec[] = [];
  for (let x = -46; x <= 46; x += 4.5) {
    if (Math.abs(x - -11.5) < 5.8 || Math.abs(x - 11.5) < 4.5) continue;
    bollardSpecs.push({ pos: [x, 0.56, 15.65] });
  }
  addInstanced(group, mats.cyl(0.09, 0.11, 0.54, 8), mats.matDarkMetal, bollardSpecs, { castShadow: true });

  // ==================== 2. ROADS (INDONESIAN LEFT-HAND TRAFFIC), T-JUNCTIONS & SIDEWALKS ====================
  // Primary Arterial: Jl. Kalibaru Raya (7.20m Wide 5-Corridor Wet-Capable PBR Asphalt)
  const mainRoad = new THREE.Mesh(mats.box(134, 0.08, 7.2), mats.matAsphalt);
  mainRoad.position.set(0, 0.04, SPATIAL.roadCenterZ);
  mainRoad.receiveShadow = true;
  group.add(mainRoad);

  // Continuous North-South Cross Streets (West Campus Road & East Park Road — zero dead ends!)
  addInstanced(
    group,
    mats.box(4.8, 0.078, 66),
    mats.matAsphaltSide,
    [
      { pos: [SPATIAL.westRoadX, 0.039, -25.6] },
      { pos: [SPATIAL.eastRoadX, 0.039, -25.6] },
    ],
    { receiveShadow: true },
  );

  // Northern Kompleks Perumahan A & B Paved Avenue (z = -24.8 — distinct paving block texture!)
  const northLane = new THREE.Mesh(mats.box(134, 0.082, 4.6), mats.matCobble);
  northLane.position.set(0, 0.041, -24.8);
  northLane.receiveShadow = true;
  group.add(northLane);

  // Zona 3 Landmark: Authentic Wooden Pos Ronda + Long Bench + Hanging Kentongan near Taman Warga
  const posRonda = new THREE.Group();
  posRonda.name = 'zona3_pos_ronda';
  const posDeck = new THREE.Mesh(mats.box(3.4, 0.34, 2.6), mats.matWood);
  posDeck.position.set(27.6, 0.17, 1.8);
  posDeck.castShadow = true;
  posDeck.receiveShadow = true;
  for (const [px, pz] of [
    [26.1, 0.7],
    [29.1, 0.7],
    [26.1, 2.9],
    [29.1, 2.9],
  ]) {
    const post = new THREE.Mesh(mats.box(0.14, 2.35, 0.14), mats.matWoodDark);
    post.position.set(px, 1.35, pz);
    post.castShadow = true;
    posRonda.add(post);
  }
  const posRoof = new THREE.Mesh(mats.box(4.1, 0.2, 3.2), mats.matTerracotta);
  posRoof.position.set(27.6, 2.62, 1.8);
  posRoof.castShadow = true;
  const posSign = new THREE.Mesh(
    mats.box(1.9, 0.38, 0.08),
    mats.sign('pos_ronda_sign', 'POS RONDA RT 04', 'ZONA 3 · TAMAN KALIBARU', '#1E3A5F', '#FFFFFF', '#FDE047'),
  );
  posSign.position.set(27.6, 2.28, 3.08);
  const kentongan = new THREE.Mesh(mats.cyl(0.08, 0.08, 0.62, 10), mats.matWoodDark);
  kentongan.position.set(29.02, 1.68, 2.9);
  posRonda.add(posDeck, posRoof, posSign, kentongan);
  group.add(posRonda);

  // South Riverbank Road (Jl. Tepi Sungai Selatan — fronts all 6 southern neighborhood houses cleanly!)
  const southRiverRoad = new THREE.Mesh(mats.box(134, 0.078, 3.8), mats.matAsphaltSide);
  southRiverRoad.position.set(0, 0.039, SPATIAL.southRiverRoadZ);
  southRiverRoad.receiveShadow = true;
  group.add(southRiverRoad);

  // Obstacle-Free North & South Sidewalks (PBR tiled concrete)
  const northWalk = new THREE.Mesh(mats.box(44.2, 0.16, 1.85), mats.matSidewalk);
  northWalk.position.set(0, 0.08, 6.02);
  northWalk.receiveShadow = true;
  group.add(northWalk);

  // Outer west & east continuation of north sidewalk past T-junctions
  addInstanced(
    group,
    mats.box(38, 0.16, 1.85),
    mats.matSidewalk,
    [
      { pos: [-46, 0.08, 6.02] },
      { pos: [46, 0.08, 6.02] },
    ],
    { receiveShadow: true },
  );

  const southWalk = new THREE.Mesh(mats.box(134, 0.16, 1.45), mats.matSidewalk);
  southWalk.position.set(0, 0.08, 14.95);
  southWalk.receiveShadow = true;
  group.add(southWalk);

  // Black-and-white Indonesian curb stripes (kanstin) with clean openings at crosswalk, T-junctions & bays
  const curbSpecs: InstSpec[] = [];
  for (let i = -24; i <= 24; i++) {
    const cx = i * 1.2;
    const isCrosswalk = Math.abs(cx) < 2.3;
    const isCrossStreet = Math.abs(cx - SPATIAL.westRoadX) < 2.8 || Math.abs(cx - SPATIAL.eastRoadX) < 2.8;
    if (!isCrosswalk && !isCrossStreet) {
      curbSpecs.push({
        pos: [cx, 0.1, 6.98],
        color: i % 2 === 0 ? '#F4F1EA' : '#262D37',
      });
    }
    if (!isCrosswalk) {
      curbSpecs.push({
        pos: [cx, 0.1, 14.22],
        color: i % 2 === 0 ? '#262D37' : '#F4F1EA',
      });
    }
  }
  addInstanced(group, mats.box(1.18, 0.18, 0.16), mats.solid('#FFFFFF', 0.78), curbSpecs);

  // Dedicated Painted Roadside Bays (100% ON ASPHALT, ZERO overlap with moving lanes or sidewalks!):
  // 1. Ojol Drop-Off Bay (West, x = -7.6, z = 7.42) — emerald green box with yellow border
  const ojolBayPlane = new THREE.Mesh(
    mats.plane(3.2, 0.88),
    mats.sign('ojol_bay_marking_v3', 'OJOL', 'DROP-OFF', '#14532D', '#FFFFFF', '#FACC15'),
  );
  ojolBayPlane.rotation.x = -Math.PI / 2;
  ojolBayPlane.position.set(SPATIAL.ojolBayX, 0.089, SPATIAL.ojolBayZ);
  group.add(ojolBayPlane);

  // 2. Grosir Loading Bay (East, x = +7.8, z = 7.72) — amber box for Live 3D Supplier Truck!
  const grosirBayPlane = new THREE.Mesh(
    mats.plane(3.8, 1.38),
    mats.sign('grosir_bay_marking_v3', 'BONGKAR MUAT', 'GROSIR', '#78350F', '#FEF08A', '#F59E0B'),
  );
  grosirBayPlane.rotation.x = -Math.PI / 2;
  grosirBayPlane.position.set(SPATIAL.grosirBayX, 0.089, SPATIAL.grosirBayZ);
  group.add(grosirBayPlane);

  // Yellow Tactile Crosswalk Curb Ramps (Ubin Pemandu)
  addInstanced(group, mats.box(3.9, 0.035, 0.36), mats.solid('#FACC15', 0.65), [
    { pos: [0, 0.172, 6.76] },
    { pos: [0, 0.172, 14.42] },
  ]);

  // Crisp Zebra Crossing Stripes spanning 7.20m Jl. Kalibaru Raya
  addInstanced(
    group,
    mats.box(4.0, 0.02, 0.44),
    mats.matWhite,
    [-2.96, -2.22, -1.48, -0.74, 0, 0.74, 1.48, 2.22, 2.96].map((dz) => ({
      pos: [0, 0.09, SPATIAL.roadCenterZ + dz] as [number, number, number],
    })),
  );

  // T-Junction Pedestrian Crossings at Jl. Kampus Barat & Jl. Taman Timur
  const tjCrossSpecs: InstSpec[] = [];
  for (const rx of [SPATIAL.westRoadX, SPATIAL.eastRoadX]) {
    for (const dx of [-1.6, -0.8, 0, 0.8, 1.6]) {
      tjCrossSpecs.push({ pos: [rx + dx, 0.09, 6.02] });
    }
  }
  addInstanced(group, mats.box(0.42, 0.02, 1.5), mats.matWhite, tjCrossSpecs);

  // Crisp White Stop Lines BEFORE Zebra Crossing (Authentic Indonesian Left-Hand Traffic!)
  // - North half (Eastbound -> +X): spans motor + car corridor at x = -4.25
  // - South half (Westbound <- -X): spans car + motor corridor at x = +4.25
  addInstanced(group, mats.box(0.38, 0.02, 3.45), mats.matWhite, [
    { pos: [SPATIAL.eastboundStopX, 0.09, 9.05] },
    { pos: [SPATIAL.westboundStopX, 0.09, 12.6] },
  ]);

  // Authentic Indonesian Left-Hand Traffic Directional Arrows:
  // - North lane (z = 10.02): Eastbound -> (+X)
  // - South lane (z = 11.90): Westbound <- (-X)
  const arrowShaftSpecs: InstSpec[] = [
    { pos: [-11.5, 0.09, SPATIAL.eastboundCarZ] },
    { pos: [11.5, 0.09, SPATIAL.eastboundCarZ] },
    { pos: [-11.5, 0.09, SPATIAL.westboundCarZ] },
    { pos: [11.5, 0.09, SPATIAL.westboundCarZ] },
  ];
  const arrowHeadSpecs: InstSpec[] = [
    { pos: [-10.45, 0.092, SPATIAL.eastboundCarZ], rotZ: -Math.PI / 2, scale: [0.05, 1, 1] },
    { pos: [12.55, 0.092, SPATIAL.eastboundCarZ], rotZ: -Math.PI / 2, scale: [0.05, 1, 1] },
    { pos: [-12.55, 0.092, SPATIAL.westboundCarZ], rotZ: Math.PI / 2, scale: [0.05, 1, 1] },
    { pos: [10.45, 0.092, SPATIAL.westboundCarZ], rotZ: Math.PI / 2, scale: [0.05, 1, 1] },
  ];
  addInstanced(group, mats.box(1.55, 0.018, 0.24), mats.matWhite, arrowShaftSpecs);
  addInstanced(group, mats.cone(0.36, 0.65, 3), mats.matWhite, arrowHeadSpecs);

  // Stormwater Drainage Grates along gutters
  addInstanced(
    group,
    mats.box(0.68, 0.02, 0.32),
    mats.matDarkMetal,
    [-16, -11, 11.5, 16].flatMap((gx) => [
      { pos: [gx, 0.088, 7.22] as [number, number, number] },
      { pos: [gx, 0.088, 13.98] as [number, number, number] },
    ]),
  );

  // Twin Cantilevered Indonesian APILL Traffic Light System
  const trafficLight = new TrafficLightSystem(group, mats);
  trafficLight.group.userData.dynamic = true;

  // ==================== 3. LANDMARKS: KAMPUS MERDEKA 2.0 & TAMAN WARGA 2.0 ====================
  buildKampusMerdeka(group, mats);
  const { fountainJet } = buildTamanWarga(group, mats);
  fountainJet.userData.dynamic = true;

  // ==================== 4. NEIGHBORHOOD HOUSES (6 NORTH KOMPLEKS A & B HOMES BUILT BY NeighborhoodHomeSystem!) ====================
  const houses: HouseBlueprintSpec[] = [
    // Flanking Outer West & East Kios / Houses facing Main Street
    { x: -46.5, z: -2.0, rotY: 0, archetype: 'kios', wallColor: '#F4E8D4', roofColor: '#B84A2D', accentColor: '#1D6E96' },
    { x: 47.0, z: -2.0, rotY: 0, archetype: 'kios', wallColor: '#EEF2EA', roofColor: '#3C5266', accentColor: '#D97706' },

    // Permukiman Seberang Sungai Selatan (North-facing onto Jl. Tepi Sungai Selatan z = 28.4 — varied staggered heights!)
    { x: -33.5, z: 36.2, rotY: Math.PI, archetype: 'nusantara', wallColor: '#F4E5CE', roofColor: '#BC5132', accentColor: '#7C4F32' },
    { x: -20.5, z: 36.8, rotY: Math.PI, archetype: 'indekos2lt', wallColor: '#ECEFE9', roofColor: '#394D63', accentColor: '#2E6A56' },
    { x: -7.5, z: 36.0, rotY: Math.PI, archetype: 'minimalis', wallColor: '#F5EFE4', roofColor: '#A9442A', accentColor: '#374151' },
    { x: 4.5, z: 36.5, rotY: Math.PI, archetype: 'kios', wallColor: '#F8ECD6', roofColor: '#C55A38', accentColor: '#B45309' },
    { x: 19.5, z: 36.2, rotY: Math.PI, archetype: 'indekos2lt', wallColor: '#F0ECE4', roofColor: '#3A4A5D', accentColor: '#1F5C4A' },
    { x: 33.0, z: 36.6, rotY: Math.PI, archetype: 'minimalis', wallColor: '#F5E7D3', roofColor: '#B4492C', accentColor: '#4B5563' },
  ];
  buildIndonesianNeighborhood(group, mats, houses);

  // ==================== 5. GOOSENECK PJU STREET LAMPS (CLEAN OUTER CURB VERGE!) ====================
  const lampXs = [-32, -18, -11.5, 11.8, 18.5, 32];
  const lampPoleSpecs: InstSpec[] = [];
  const lampArmSpecs: InstSpec[] = [];
  const lampBulbSpecs: InstSpec[] = [];
  for (const lx of lampXs) {
    // North verge lamps (z = 6.90 — completely clear of sidewalk center z = 5.95, Ojol bay, & crosswalk!)
    lampPoleSpecs.push({ pos: [lx, 2.55, 6.9] });
    lampArmSpecs.push({ pos: [lx, 4.92, 7.34], rotX: Math.PI / 2 });
    lampBulbSpecs.push({ pos: [lx, 4.82, 7.74] });

    // South verge lamps (z = 14.32 — completely clear of south sidewalk z = 15.05!)
    lampPoleSpecs.push({ pos: [lx, 2.55, 14.32] });
    lampArmSpecs.push({ pos: [lx, 4.92, 13.88], rotX: Math.PI / 2 });
    lampBulbSpecs.push({ pos: [lx, 4.82, 13.48] });
  }
  addInstanced(group, mats.cyl(0.06, 0.085, 4.9, 8), mats.matDarkMetal, lampPoleSpecs, { castShadow: true });
  addInstanced(group, mats.cyl(0.045, 0.045, 0.95, 6), mats.matDarkMetal, lampArmSpecs);
  addInstanced(group, mats.box(0.32, 0.1, 0.2), mats.matLampBulb, lampBulbSpecs);

  // ==================== 6. REALISTIC TROPICAL FOLIAGE TREES & CLEAN PLAZA PLANTERS ====================
  const trees: TreeSpec[] = [
    // Street-flanking shade trees (strictly OUTSIDE sidewalks, roadways & plot pads!)
    { x: -20.8, z: 4.5, scale: 1.05 },
    { x: -10.0, z: 4.2, scale: 0.92 },
    { x: 10.0, z: 4.2, scale: 0.95 },
    { x: 20.8, z: 4.5, scale: 1.08 },
    // Kampus Merdeka perimeter trees
    { x: -46.5, z: -18.0, scale: 1.2 },
    { x: -46.5, z: -9.5, scale: 1.1 },
    { x: -29.2, z: -20.0, scale: 1.05 },
    { x: -29.0, z: 3.4, scale: 0.98 },
    // Taman Warga shade canopy (clear of signboard & walkways!)
    { x: 29.0, z: -19.5, scale: 1.18 },
    { x: 45.8, z: -17.5, scale: 1.22 },
    { x: 46.2, z: -8.0, scale: 1.12 },
    { x: 44.5, z: 2.2, scale: 1.06 },
    { x: 28.8, z: 2.8, scale: 0.96 },
    // North neighborhood shade trees
    { x: -26.5, z: -31.5, scale: 1.15 },
    { x: -11.0, z: -30.5, scale: 1.0 },
    { x: 11.2, z: -30.5, scale: 1.05 },
    { x: 27.5, z: -31.5, scale: 1.18 },
    // Riverside South promenade & southern neighborhood trees (never clipping house roofs!)
    { x: -39.5, z: 14.8, scale: 1.0 },
    { x: -25.5, z: 14.8, scale: 1.05 },
    { x: 24.5, z: 14.8, scale: 1.02 },
    { x: 39.5, z: 14.8, scale: 1.08 },
    { x: -27.2, z: 33.8, scale: 1.1 },
    { x: -14.2, z: 33.6, scale: 1.0 },
    { x: 11.8, z: 33.6, scale: 1.04 },
    { x: 26.8, z: 33.8, scale: 1.12 },
  ];
  buildTropicalTreesInstanced(group, mats, trees);

  // Ornamental Planters ONLY flanking main plaza outer corners (100% off sidewalk & Ojol bay!)
  buildTropicalPlanters(group, mats, [
    [-8.6, 0.16, 4.65],
    [8.6, 0.16, 4.65],
  ]);

  const lampGlowHalos: GlowHaloEntry[] = [];
  for (const lx of lampXs) {
    lampGlowHalos.push({ x: lx, y: 4.78, z: 7.74, color: '#FFE08A', size: 2.35, nightOnly: true });
    lampGlowHalos.push({ x: lx, y: 4.78, z: 13.48, color: '#FFE08A', size: 2.35, nightOnly: true });
  }
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    lampGlowHalos.push({
      x: 35 + Math.cos(ang) * 8.4,
      y: 2.55,
      z: -7.5 + Math.sin(ang) * 8.4,
      color: '#FDE68A',
      size: 1.75,
      nightOnly: true,
    });
  }

  // Collapse hundreds of neighborhood & landmark meshes into shared-material static draw calls!
  batchStaticGroup(group, 'batch_district_env');

  return {
    group,
    riverWater,
    fountainJet,
    trafficLight,
    lampGlowHalos,
    dispose: () => {
      trafficLight.dispose();
      riverGeo.dispose();
      riverWater.material.dispose();
      disposeGroupChildren(group);
      scene.remove(group);
    },
  };
}
