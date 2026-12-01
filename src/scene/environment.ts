import * as THREE from 'three';
import { addInstanced, type InstSpec, type MaterialLibrary } from './materials';
import { createRiverWaterMaterial, type RiverWaterHandles } from './shaders';
import { ROAD_GEOMETRY, TrafficLightSystem } from './trafficLight';

export interface CloudSeed {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  speed: number;
}

export interface EnvironmentHandles {
  group: THREE.Group;
  riverWater: RiverWaterHandles;
  cloudsMesh: THREE.InstancedMesh;
  cloudSeeds: CloudSeed[];
  fountainJet: THREE.Mesh;
  trafficLight: TrafficLightSystem;
}

/**
 * Full 3D overhaul of Distrik Kalibaru:
 * tiered grounds, batu-kali river embankments + bollards, custom GLSL river water,
 * detailed Jl. Kalibaru Raya + sidewalks + curbs + gooseneck Indonesian lamps,
 * Kampus Merdeka (joglo-modern hall + grand gate), Taman Warga (tiered fountain + pergola),
 * pitched-roof neighborhood houses, and multi-canopy tropical trees & bougainvillea planters.
 */
export function buildDistrictEnvironment(scene: THREE.Scene, mats: MaterialLibrary): EnvironmentHandles {
  const group = new THREE.Group();
  group.name = 'distrik_kalibaru_env';
  scene.add(group);

  // ==================== 1. TERRAIN & SUNGAI KALIBARU ====================
  const northGround = new THREE.Mesh(mats.box(122, 1.2, 58), mats.matGrass);
  northGround.position.set(0, -0.6, -13);
  northGround.receiveShadow = true;
  group.add(northGround);

  const southGround = new THREE.Mesh(mats.box(122, 1.2, 36), mats.matGrass);
  southGround.position.set(0, -0.6, 44);
  southGround.receiveShadow = true;
  group.add(southGround);

  // Riverbed & Custom GLSL Animated Water Surface
  const riverBedGeo = new THREE.PlaneGeometry(122, 12);
  riverBedGeo.userData.shared = true;
  const riverBed = new THREE.Mesh(riverBedGeo, mats.solid('#164E63', 0.92, 0.0));
  riverBed.rotation.x = -Math.PI / 2;
  riverBed.position.set(0, -0.82, 21.0);
  group.add(riverBed);

  const riverWater = createRiverWaterMaterial();
  const riverGeo = new THREE.PlaneGeometry(122, 10.6, 64, 14);
  const riverMesh = new THREE.Mesh(riverGeo, riverWater.material);
  riverMesh.name = 'sungai_kalibaru_water';
  riverMesh.rotation.x = -Math.PI / 2;
  riverMesh.position.set(0, -0.22, 21.0);
  group.add(riverMesh);

  // Sculpted Batu Kali Stone Embankments + Top Coping + Riverside Bollards
  addInstanced(
    group,
    mats.box(122, 0.9, 0.85),
    mats.matStoneWall,
    [
      { pos: [0, -0.18, 15.85] },
      { pos: [0, -0.18, 26.15] },
    ],
    { castShadow: true, receiveShadow: true },
  );
  addInstanced(
    group,
    mats.box(122, 0.16, 1.02),
    mats.matConcrete,
    [
      { pos: [0, 0.28, 15.85] },
      { pos: [0, 0.28, 26.15] },
    ],
    { castShadow: true, receiveShadow: true },
  );

  // Riverside Safety Bollards along Promenade
  const bollardSpecs: InstSpec[] = [];
  for (let x = -42; x <= 42; x += 4.5) {
    // Leave clean opening around Dermaga (-11.5) and Bridge (+11.5)
    if (Math.abs(x - -11.5) < 5.5 || Math.abs(x - 11.5) < 4.5) continue;
    bollardSpecs.push({ pos: [x, 0.56, 15.65] });
  }
  addInstanced(group, mats.cyl(0.11, 0.13, 0.56, 8), mats.matDarkMetal, bollardSpecs, {
    castShadow: true,
  });

  // ==================== 2. ROADS, SIDEWALKS, CURBS & ZEBRA CROSSINGS ====================
  const mainRoad = new THREE.Mesh(mats.box(122, 0.08, 5.6), mats.matAsphalt);
  mainRoad.position.set(0, 0.04, 10.0);
  mainRoad.receiveShadow = true;
  group.add(mainRoad);

  // Cross Streets (West Campus Lane & East Park Lane)
  addInstanced(
    group,
    mats.box(4.6, 0.075, 44),
    mats.solid('#434B57', 0.9, 0.02),
    [
      { pos: [-24.5, 0.038, -13] },
      { pos: [24.5, 0.038, -13] },
    ],
    { receiveShadow: true },
  );

  // Sidewalks with raised concrete curbs (kanstin)
  const northWalk = new THREE.Mesh(mats.box(46, 0.16, 2.2), mats.matSidewalk);
  northWalk.position.set(0, 0.08, 6.2);
  northWalk.receiveShadow = true;
  group.add(northWalk);

  const southWalk = new THREE.Mesh(mats.box(122, 0.16, 2.6), mats.matSidewalk);
  southWalk.position.set(0, 0.08, 14.1);
  southWalk.receiveShadow = true;
  group.add(southWalk);

  // Black-and-white Indonesian curb stripes (kanstin) along BOTH north & south sidewalks (with crosswalk ramp gaps!)
  const curbSpecs: InstSpec[] = [];
  for (let i = -18; i <= 18; i++) {
    const cx = i * 1.2;
    if (Math.abs(cx) < 2.2) continue; // Clean dropped curb opening at zebra crossing!
    curbSpecs.push({
      pos: [cx, 0.1, 7.26],
      color: i % 2 === 0 ? '#F4F1EA' : '#2C343F',
    });
    curbSpecs.push({
      pos: [cx, 0.1, 12.74],
      color: i % 2 === 0 ? '#2C343F' : '#F4F1EA',
    });
  }
  addInstanced(group, mats.box(1.18, 0.18, 0.18), mats.solid('#FFFFFF', 0.8), curbSpecs);

  // Yellow Tactile Crosswalk Curb Ramps (Ubin Pemandu) at North & South Pedestrian Waiting Zones
  addInstanced(group, mats.box(3.8, 0.04, 0.42), mats.solid('#FACC15', 0.65), [
    { pos: [0, 0.17, 7.05] },
    { pos: [0, 0.17, 12.95] },
  ]);

  // Crisp Zebra Crossing Stripes spanning Jl. Kalibaru Raya (x in [-2.1, +2.1])
  addInstanced(
    group,
    mats.box(4.0, 0.025, 0.44),
    mats.matWhite,
    [-2.15, -1.43, -0.72, 0, 0.72, 1.43, 2.15].map((dz) => ({
      pos: [0, 0.092, ROAD_GEOMETRY.roadCenterZ + dz] as [number, number, number],
    })),
  );

  // Crisp White Stop Lines (Garis Henti) BEFORE the zebra crossing on both approaches!
  addInstanced(group, mats.box(0.38, 0.025, 2.55), mats.matWhite, [
    { pos: [ROAD_GEOMETRY.eastboundStopX, 0.092, 11.4] },
    { pos: [ROAD_GEOMETRY.westboundStopX, 0.092, 8.6] },
  ]);

  // Painted Directional Lane Arrows (Eastbound -> at z = 11.05, Westbound <- at z = 8.95)
  const arrowShaftSpecs: InstSpec[] = [
    { pos: [-7.4, 0.092, ROAD_GEOMETRY.eastboundCarZ] },
    { pos: [7.4, 0.092, ROAD_GEOMETRY.westboundCarZ] },
    { pos: [-16.5, 0.092, ROAD_GEOMETRY.eastboundCarZ] },
    { pos: [16.5, 0.092, ROAD_GEOMETRY.westboundCarZ] },
  ];
  const arrowHeadSpecs: InstSpec[] = [
    { pos: [-6.35, 0.094, ROAD_GEOMETRY.eastboundCarZ], rotZ: -Math.PI / 2, scale: [0.05, 1, 1] },
    { pos: [6.35, 0.094, ROAD_GEOMETRY.westboundCarZ], rotZ: Math.PI / 2, scale: [0.05, 1, 1] },
    { pos: [-15.45, 0.094, ROAD_GEOMETRY.eastboundCarZ], rotZ: -Math.PI / 2, scale: [0.05, 1, 1] },
    { pos: [15.45, 0.094, ROAD_GEOMETRY.westboundCarZ], rotZ: Math.PI / 2, scale: [0.05, 1, 1] },
  ];
  addInstanced(group, mats.box(1.55, 0.02, 0.24), mats.matWhite, arrowShaftSpecs);
  addInstanced(group, mats.cone(0.36, 0.65, 3), mats.matWhite, arrowHeadSpecs);

  // Roadside Steel Stormwater Drainage Grates along gutter edges
  addInstanced(
    group,
    mats.box(0.7, 0.025, 0.34),
    mats.matDarkMetal,
    [-12, -5.2, 5.2, 12].flatMap((gx) => [
      { pos: [gx, 0.092, 7.45] as [number, number, number] },
      { pos: [gx, 0.092, 12.55] as [number, number, number] },
    ]),
  );

  // Authentic Indonesian APILL Pelican Traffic Light System (Twin Cantilevered Poles + Pedestrian Signals)
  const trafficLight = new TrafficLightSystem(group, mats);

  // ==================== 3. KAMPUS MERDEKA (WEST LANDMARK — JOGLO MODERN) ====================
  const kampus = new THREE.Group();
  kampus.name = 'landmark_kampus_merdeka';
  kampus.position.set(-34.5, 0, -9.5);

  const kPlinth = new THREE.Mesh(mats.box(15.2, 0.45, 11.6), mats.matConcrete);
  kPlinth.position.y = 0.22;
  kPlinth.receiveShadow = true;
  kampus.add(kPlinth);

  const kBody = new THREE.Mesh(mats.box(13.6, 5.8, 9.8), mats.solid('#F4EBD7', 0.82));
  kBody.position.y = 3.35;
  kBody.castShadow = true;
  kBody.receiveShadow = true;
  kampus.add(kBody);

  // Upper cornice trim
  const kTrim = new THREE.Mesh(mats.box(14.3, 0.36, 10.5), mats.solid('#1D4E89', 0.6));
  kTrim.position.y = 6.35;
  kTrim.castShadow = true;
  kampus.add(kTrim);

  // Tiered Nusantara Joglo-style terracotta roof (lower skirt + steeper upper pyramid)
  const kRoofLower = new THREE.Mesh(mats.cone(10.6, 2.2, 4), mats.matTerracotta);
  kRoofLower.rotation.y = Math.PI / 4;
  kRoofLower.position.y = 7.6;
  kRoofLower.castShadow = true;
  kampus.add(kRoofLower);

  const kRoofUpper = new THREE.Mesh(mats.cone(5.6, 2.6, 4), mats.matTerracotta);
  kRoofUpper.rotation.y = Math.PI / 4;
  kRoofUpper.position.y = 9.45;
  kRoofUpper.castShadow = true;
  kampus.add(kRoofUpper);

  // Front White Colonnade Pillars
  addInstanced(
    kampus,
    mats.cyl(0.28, 0.32, 5.8, 10),
    mats.matWhite,
    [-5.4, -2.7, 0, 2.7, 5.4].map((x) => ({ pos: [x, 3.35, 5.35] as [number, number, number] })),
    { castShadow: true },
  );

  // Recessed Glowing Windows (2 rows)
  const kWinSpecs: InstSpec[] = [];
  for (let row = 0; row < 2; row++) {
    for (let col = -2; col <= 2; col++) {
      kWinSpecs.push({ pos: [col * 2.4, 2.1 + row * 2.2, 4.94] });
    }
  }
  addInstanced(kampus, mats.box(1.45, 1.35, 0.14), mats.matWindowGlow, kWinSpecs);

  // Grand Signboard
  const kSign = new THREE.Mesh(
    mats.box(9.2, 1.65, 0.28),
    mats.sign('kampus_v2', 'KAMPUS MERDEKA', 'SUMBER PELANGGAN MAHASISWA', '#1D4E89', '#FFFFFF', '#FFD166'),
  );
  kSign.position.set(0, 5.55, 5.45);
  kSign.castShadow = true;
  kampus.add(kSign);

  // Flagpole with Merah-Putih Pennant
  const pole = new THREE.Mesh(mats.cyl(0.06, 0.09, 7.5, 8), mats.matWhite);
  pole.position.set(6.8, 3.75, 6.2);
  const flagRed = new THREE.Mesh(mats.box(1.5, 0.45, 0.06), mats.solid('#DC2626', 0.7));
  flagRed.position.set(7.55, 7.15, 6.2);
  const flagWhite = new THREE.Mesh(mats.box(1.5, 0.45, 0.06), mats.matWhite);
  flagWhite.position.set(7.55, 6.7, 6.2);
  kampus.add(pole, flagRed, flagWhite);
  group.add(kampus);

  // ==================== 4. TAMAN WARGA KALIBARU (EAST LANDMARK) ====================
  const taman = new THREE.Group();
  taman.name = 'landmark_taman_warga';
  taman.position.set(34.5, 0, -8.5);

  const parkPad = new THREE.Mesh(mats.cyl(8.0, 8.3, 0.22, 12), mats.matCobble);
  parkPad.position.y = 0.11;
  parkPad.receiveShadow = true;
  taman.add(parkPad);

  // Two-tier Sculpted Stone Fountain
  const fRim = new THREE.Mesh(mats.cyl(2.6, 2.8, 0.68, 16), mats.matWhite);
  fRim.position.y = 0.48;
  fRim.castShadow = true;
  const fPool = new THREE.Mesh(mats.cyl(2.25, 2.25, 0.56, 16), mats.solid('#38BDF8', 0.15, 0.1));
  fPool.position.y = 0.52;
  const fTier1 = new THREE.Mesh(mats.cyl(0.32, 0.52, 1.5, 10), mats.matWhite);
  fTier1.position.y = 1.25;
  const fBowl = new THREE.Mesh(mats.cyl(1.1, 0.45, 0.38, 14), mats.matWhite);
  fBowl.position.y = 1.9;
  const fountainJet = new THREE.Mesh(
    mats.cyl(0.18, 0.34, 1.15, 10),
    new THREE.MeshStandardMaterial({
      color: '#BAE6FD',
      emissive: new THREE.Color('#38BDF8'),
      emissiveIntensity: 0.25,
      transparent: true,
      opacity: 0.78,
      roughness: 0.1,
    }),
  );
  fountainJet.position.y = 2.55;
  taman.add(fRim, fPool, fTier1, fBowl, fountainJet);

  // Park Benches around Fountain
  addInstanced(
    taman,
    mats.box(2.1, 0.42, 0.68),
    mats.matWood,
    [
      { pos: [-4.6, 0.42, 0], rotY: Math.PI / 2 },
      { pos: [4.6, 0.42, 0], rotY: -Math.PI / 2 },
      { pos: [0, 0.42, -4.6], rotY: 0 },
    ],
    { castShadow: true },
  );

  // Wooden Pergola Arch & Sign
  const pSign = new THREE.Mesh(
    mats.box(5.8, 1.35, 0.24),
    mats.sign('taman_v2', 'TAMAN KALIBARU', 'RUANG HIJAU WARGA', '#1E6F50', '#FFFFFF', '#FDE047'),
  );
  pSign.position.set(0, 2.15, 7.6);
  pSign.castShadow = true;
  addInstanced(taman, mats.cyl(0.12, 0.14, 2.4, 8), mats.matWoodDark, [
    { pos: [-2.4, 1.2, 7.6] },
    { pos: [2.4, 1.2, 7.6] },
  ]);
  taman.add(pSign);
  group.add(taman);

  // ==================== 5. SCULPTED NEIGHBORHOOD HOUSES (INSTANCED) ====================
  const wallPalette = ['#F6DEC2', '#DFEBDB', '#F8E4DB', '#DAE7F3', '#F6EED1', '#EFE3D0'];
  const roofPalette = ['#C85630', '#A23E29', '#3D6A8A', '#B55B2A', '#7F3F2B'];
  const houseCoords: [number, number, number, number][] = [
    [-35, -27.5, 7.4, 5.2], [-22, -29.5, 8.2, 5.8], [-9, -30.5, 7.8, 5.0],
    [10, -30.5, 8.0, 5.5], [22.5, -29.5, 7.4, 5.4], [35.5, -27.5, 8.0, 5.8],
    [-34, 31.5, 7.6, 5.4], [-20.5, 31.5, 8.0, 5.5], [-7, 32.5, 7.5, 5.2],
    [7, 32.5, 8.2, 5.6], [21.5, 31.5, 7.6, 5.5], [34.5, 31.5, 8.0, 5.8],
  ];

  const hWalls: InstSpec[] = [];
  const hRoofs: InstSpec[] = [];
  const hTrim: InstSpec[] = [];
  const hWins: InstSpec[] = [];

  houseCoords.forEach(([x, z, w, h], idx) => {
    hWalls.push({ pos: [x, h / 2, z], scale: [w, h, 5.8], color: wallPalette[idx % wallPalette.length] });
    hTrim.push({ pos: [x, h + 0.12, z], scale: [w + 0.45, 0.25, 6.2] });
    hRoofs.push({
      pos: [x, h + 1.35, z],
      scale: [w * 1.05, 2.4, w * 1.05],
      rotY: Math.PI / 4,
      color: roofPalette[idx % roofPalette.length],
    });
    const faceZ = z < 0 ? z + 2.96 : z - 2.96;
    hWins.push({ pos: [x - w * 0.22, h * 0.58, faceZ] });
    hWins.push({ pos: [x + w * 0.22, h * 0.58, faceZ] });
  });

  addInstanced(group, mats.box(1, 1, 1), mats.solid('#FFFFFF', 0.82), hWalls, {
    castShadow: true,
    receiveShadow: true,
  });
  addInstanced(group, mats.box(1, 1, 1), mats.matWhite, hTrim);
  addInstanced(group, mats.cone(0.72, 1, 4), mats.solid('#FFFFFF', 0.72), hRoofs, {
    castShadow: true,
  });
  addInstanced(group, mats.box(1.3, 1.25, 0.16), mats.matWindowGlow, hWins);

  // ==================== 6. MULTI-CANOPY TROPICAL TREES, PALMS & BOUGAINVILLEA ====================
  // Placed cleanly outside pedestrian sidewalk corridors and crosswalk/APILL sightlines!
  const treeCoords: [number, number, number][] = [
    [-20.8, 0, 5.15], [-10.8, 0, 5.15], [10.8, 0, 5.15], [20.8, 0, 5.15],
    [-29.0, 0, 5.15], [29.0, 0, 5.15], [-39.0, 0, 5.15], [39.0, 0, 5.15],
    [-29.5, 0, 14.95], [-22.5, 0, 14.95], [-14.2, 0, 14.95], [14.2, 0, 14.95], [22.5, 0, 14.95], [30.5, 0, 14.95],
    [-21.8, 0, -21.5], [-10.8, 0, -23.0], [10.8, 0, -23.0], [21.8, 0, -21.5],
    [29.5, 0, -15.5], [40.0, 0, -15.5], [29.5, 0, -1.0], [40.5, 0, -1.0],
    [-40.0, 0, -18.5], [-29.5, 0, -19.5], [-41.0, 0, -2.0],
    [-38.5, 0, 28.2], [-26.5, 0, 28.2], [-14.5, 0, 28.2], [-1.0, 0, 28.2], [26.5, 0, 28.2], [38.5, 0, 28.2],
  ];

  const foliageGeo = new THREE.DodecahedronGeometry(1.32, 1);
  foliageGeo.userData.shared = true;
  const leafPalette = ['#428C46', '#52A14E', '#387A40', '#62B056'];
  const trunkSpecs: InstSpec[] = [];
  const crownSpecs: InstSpec[] = [];

  treeCoords.forEach(([x, y, z], i) => {
    const s = 0.85 + ((i * 37) % 10) * 0.04;
    trunkSpecs.push({ pos: [x, y + 1.0 * s, z], scale: [s, s, s], rotY: i * 0.9 });
    // Sculpted 3-cluster tropical Ketapang canopy per tree!
    crownSpecs.push({
      pos: [x, y + 2.55 * s, z],
      scale: [s * 1.15, s * 0.95, s * 1.15],
      rotY: i * 0.7,
      color: leafPalette[i % leafPalette.length],
    });
    crownSpecs.push({
      pos: [x + 0.58 * s, y + 2.25 * s, z + 0.35 * s],
      scale: [s * 0.78, s * 0.72, s * 0.78],
      rotY: i * 1.3,
      color: leafPalette[(i + 1) % leafPalette.length],
    });
    crownSpecs.push({
      pos: [x - 0.52 * s, y + 2.35 * s, z - 0.32 * s],
      scale: [s * 0.75, s * 0.7, s * 0.75],
      rotY: i * 2.1,
      color: leafPalette[(i + 2) % leafPalette.length],
    });
  });

  addInstanced(group, mats.cyl(0.2, 0.32, 2.0, 8), mats.matWoodDark, trunkSpecs, { castShadow: true });
  addInstanced(group, foliageGeo, mats.solid('#FFFFFF', 0.85), crownSpecs, { castShadow: true });

  // Bougainvillea Planter Boxes along Main Plaza Front
  const planterXs = [-8.6, -5.8, 5.8, 8.6];
  addInstanced(
    group,
    mats.box(1.15, 0.48, 0.62),
    mats.matTerracotta,
    planterXs.map((x) => ({ pos: [x, 0.38, 5.25] as [number, number, number] })),
    { castShadow: true },
  );
  addInstanced(
    group,
    mats.sphere(0.38, 8, 6),
    mats.solid('#FFFFFF', 0.82),
    planterXs.flatMap((x, i) => [
      { pos: [x - 0.25, 0.78, 5.25] as [number, number, number], color: i % 2 === 0 ? '#E11D48' : '#F43F5E' },
      { pos: [x + 0.25, 0.82, 5.25] as [number, number, number], color: '#3F8E47' },
    ]),
  );

  // ==================== 7. GOOSENECK INDONESIAN STREET LAMPS ====================
  const lampXs = [-32, -20, -12.2, 12.2, 20, 32];
  const poleSpecs: InstSpec[] = [];
  const armSpecs: InstSpec[] = [];
  const bulbSpecs: InstSpec[] = [];
  for (const x of lampXs) {
    for (const z of [6.8, 13.3]) {
      const dir = z < 10 ? 1 : -1;
      poleSpecs.push({ pos: [x, 2.25, z] });
      armSpecs.push({ pos: [x, 4.45, z + dir * 0.45] });
      bulbSpecs.push({ pos: [x, 4.28, z + dir * 0.82] });
    }
  }
  addInstanced(group, mats.cyl(0.09, 0.14, 4.5, 8), mats.matDarkMetal, poleSpecs, { castShadow: true });
  addInstanced(group, mats.box(0.12, 0.12, 0.95), mats.matDarkMetal, armSpecs);
  addInstanced(group, mats.sphere(0.26, 8, 8), mats.matLampBulb, bulbSpecs);

  // ==================== 8. VOLUMETRIC DRIFTING CLOUDS ====================
  const cloudSeeds: CloudSeed[] = [];
  for (let i = 0; i < 14; i++) {
    cloudSeeds.push({
      x: -52 + i * 8.2 + (i % 3) * 2,
      y: 23 + (i % 4) * 2.6,
      z: -34 + (i % 5) * 14,
      sx: 3.6 + (i % 3) * 1.5,
      sy: 1.15 + (i % 2) * 0.48,
      sz: 2.3 + (i % 3) * 0.75,
      speed: 0.42 + (i % 4) * 0.16,
    });
  }
  const cloudsMesh = addInstanced(
    group,
    mats.sphere(1, 10, 8),
    new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.95,
      metalness: 0,
      transparent: true,
      opacity: 0.84,
    }),
    cloudSeeds.map((c) => ({ pos: [c.x, c.y, c.z] as [number, number, number], scale: [c.sx, c.sy, c.sz] })),
  )!;
  cloudsMesh.frustumCulled = false;

  return {
    group,
    riverWater,
    cloudsMesh,
    cloudSeeds,
    fountainJet,
    trafficLight,
  };
}
