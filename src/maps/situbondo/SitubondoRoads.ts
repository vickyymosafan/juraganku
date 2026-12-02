import * as THREE from 'three';
import type { GlowHaloEntry } from '../../scene/engine/GlowHaloSystem';
import { addInstanced, type InstSpec, type MaterialLibrary } from '../../scene/materials';
import { createRiverWaterMaterial, type RiverWaterHandles } from '../../scene/shaders';
import { SITUBONDO_SPATIAL } from './SitubondoSpatial';
import type { SitubondoPick } from './types';

export interface SitubondoRoadsResult {
  group: THREE.Group;
  canalWater: RiverWaterHandles;
  bundaranFountainJet: THREE.Mesh;
  lampGlowHalos: GlowHaloEntry[];
  disposables: { dispose: () => void }[];
}

function tagPick(obj: THREE.Object3D, pick: SitubondoPick, pickables: THREE.Object3D[]) {
  obj.userData.pick = pick;
  pickables.push(obj);
}

/**
 * Builds an Indonesian cantilevered APILL Traffic Light Pole matching Map 1 Distrik Kalibaru's
 * TrafficLightSystem visual fidelity (concrete footing, yellow-black hazard band, mast, cantilever arm,
 * 3-aspect vehicle housing + visors + pedestrian signal box).
 */
function buildApillPole(
  parent: THREE.Object3D,
  mats: MaterialLibrary,
  x: number,
  z: number,
  rotY: number,
  greenActive: boolean,
  apillGreenMat: THREE.MeshStandardMaterial,
) {
  const g = new THREE.Group();
  g.position.set(x, 0.14, z);
  g.rotation.y = rotY;

  const base = new THREE.Mesh(mats.cyl(0.22, 0.26, 0.38, 10), mats.matConcrete);
  base.position.y = 0.19;
  const stripe = new THREE.Mesh(mats.cyl(0.11, 0.12, 1.0, 10), mats.awning('#FACC15', '#1F2937'));
  stripe.position.y = 0.9;
  const mast = new THREE.Mesh(mats.cyl(0.085, 0.1, 5.2, 10), mats.matDarkMetal);
  mast.position.y = 2.95;
  mast.castShadow = true;

  // Cantilever horizontal boom (+Z local extends over roadway)
  const arm = new THREE.Mesh(mats.cyl(0.06, 0.075, 2.8, 8), mats.matDarkMetal);
  arm.rotation.x = Math.PI / 2;
  arm.position.set(0, 5.32, 1.4);
  arm.castShadow = true;

  const brace = new THREE.Mesh(mats.cyl(0.032, 0.032, 1.2, 6), mats.matDarkMetal);
  brace.rotation.x = 0.72;
  brace.position.set(0, 4.86, 0.48);

  // Main overhead signal head + secondary lower mast signal head (faces -X oncoming traffic)
  const redMat = greenActive ? mats.solid('#451212', 0.25) : mats.matBrakelight;
  const yelMat = mats.solid('#4A3A0E', 0.25);
  const grnMat = greenActive ? apillGreenMat : mats.solid('#0D3B26', 0.25);

  for (const [hx, hy, hz] of [
    [0, 5.1, 2.35],
    [-0.18, 3.35, 0],
  ]) {
    const housing = new THREE.Mesh(mats.box(0.32, 1.04, 0.32), mats.matRubber);
    housing.position.set(hx, hy, hz);
    housing.castShadow = true;
    const backPlate = new THREE.Mesh(mats.box(0.04, 1.14, 0.44), mats.solid('#1E293B', 0.65));
    backPlate.position.set(hx + 0.16, hy, hz);
    const lRed = new THREE.Mesh(mats.cyl(0.11, 0.11, 0.06, 10), redMat);
    lRed.rotation.z = Math.PI / 2;
    lRed.position.set(hx - 0.17, hy + 0.31, hz);
    const lYel = new THREE.Mesh(mats.cyl(0.11, 0.11, 0.06, 10), yelMat);
    lYel.rotation.z = Math.PI / 2;
    lYel.position.set(hx - 0.17, hy, hz);
    const lGrn = new THREE.Mesh(mats.cyl(0.11, 0.11, 0.06, 10), grnMat);
    lGrn.rotation.z = Math.PI / 2;
    lGrn.position.set(hx - 0.17, hy - 0.31, hz);
    g.add(housing, backPlate, lRed, lYel, lGrn);
  }

  // Pedestrian call button box
  const btn = new THREE.Mesh(mats.box(0.14, 0.24, 0.14), mats.solid('#FACC15', 0.42));
  btn.position.set(-0.15, 1.25, 0);

  g.add(base, stripe, mast, arm, brace, btn);
  parent.add(g);
}

/**
 * Builds the photorealistic, Map 1 Distrik Kalibaru-grade road network (R01-R08),
 * Bundaran Alun-Alun Situbondo with maritime Perahu Layar fountain monument (R02/B06),
 * APILL traffic lights, black-white Indonesian kanstin curbs, tactile crosswalk ramps,
 * stormwater grates, and Saluran Irigasi Bantongan canal + inspection road + PU bridges (W01/B11).
 */
export function buildSitubondoRoadsAndCanal(
  parent: THREE.Object3D,
  mats: MaterialLibrary,
  pickables: THREE.Object3D[],
): SitubondoRoadsResult {
  const group = new THREE.Group();
  group.name = 'situbondo_roads_and_canal';
  const lampGlowHalos: GlowHaloEntry[] = [];
  const disposables: { dispose: () => void }[] = [];

  const S = SITUBONDO_SPATIAL;

  // ==================== 0. GROUND BASE TERRAIN (SPLIT CLEANLY AROUND CANAL AT x = -76) ====================
  const eastGround = new THREE.Mesh(mats.box(212, 1.4, 244), mats.matGrass);
  eastGround.position.set(34, -0.7, 0);
  eastGround.receiveShadow = true;
  group.add(eastGround);

  const westGround = new THREE.Mesh(mats.box(106, 1.4, 244), mats.matGrass);
  westGround.position.set(-133, -0.7, 0);
  westGround.receiveShadow = true;
  group.add(westGround);

  // Extended distant tropical terrain apron (eliminates floating void edges!)
  const horizonApron = new THREE.Mesh(mats.box(560, 0.8, 560), mats.solid('#5A8247', 0.96, 0.0));
  horizonApron.position.set(0, -1.55, 0);
  group.add(horizonApron);

  // ==================== W01 & B11: SALURAN IRIGASI BANTONGAN, JALAN INSPEKSI & JEMBATAN PU ====================
  const canalGroup = new THREE.Group();
  canalGroup.name = 'building_B11';
  const canalPick: SitubondoPick = {
    kind: 'building',
    id: 'B11',
    label: '🌉 Saluran Irigasi Bantongan & Jembatan',
    sublabel: 'Kanal beton & batu kali Utara–Selatan di barat Masjid Agung Al-Abror',
  };

  const canalBedGeo = new THREE.PlaneGeometry(S.canalWaterWidth + 1.4, 240);
  disposables.push(canalBedGeo);
  const canalBed = new THREE.Mesh(canalBedGeo, mats.solid('#0C394A', 0.95));
  canalBed.rotation.x = -Math.PI / 2;
  canalBed.position.set(S.canalX, S.canalBedY, 0);
  canalGroup.add(canalBed);

  const canalWater = createRiverWaterMaterial();
  const canalWaterGeo = new THREE.PlaneGeometry(S.canalWaterWidth, 240, 14, 72);
  disposables.push(canalWaterGeo, canalWater.material);
  const canalWaterMesh = new THREE.Mesh(canalWaterGeo, canalWater.material);
  canalWaterMesh.name = 'saluran_bantongan_water';
  canalWaterMesh.userData.dynamic = true;
  canalWaterMesh.rotation.x = -Math.PI / 2;
  canalWaterMesh.position.set(S.canalX, S.canalWaterY, 0);
  canalGroup.add(canalWaterMesh);

  // Sculpted Batu Kali Stone Embankments + Concrete Coping + Canal Inspection Road (matching REA satellite!)
  addInstanced(
    canalGroup,
    mats.box(1.05, 1.42, 240),
    mats.matStoneWall,
    [
      { pos: [S.canalX - S.canalWaterWidth / 2 - 0.5, -0.5, 0] },
      { pos: [S.canalX + S.canalWaterWidth / 2 + 0.5, -0.5, 0] },
    ],
    { castShadow: true, receiveShadow: true },
  );
  addInstanced(
    canalGroup,
    mats.box(1.25, 0.22, 240),
    mats.matConcrete,
    [
      { pos: [S.canalX - S.canalWaterWidth / 2 - 0.5, 0.22, 0] },
      { pos: [S.canalX + S.canalWaterWidth / 2 + 0.5, 0.22, 0] },
    ],
    { castShadow: true, receiveShadow: true },
  );

  // Narrow Asphalt Inspection Path running along the East & West banks of Saluran Bantongan!
  addInstanced(
    canalGroup,
    mats.box(2.5, 0.075, 224),
    mats.matAsphaltSide,
    [
      { pos: [S.canalX + S.canalWaterWidth / 2 + 2.35, 0.038, 0] },
      { pos: [S.canalX - S.canalWaterWidth / 2 - 2.35, 0.038, 0] },
    ],
    { receiveShadow: true },
  );

  // Riverside Safety Bollards & Steel Guardrails along canal coping (Map 1 Sungai Kalibaru standard!)
  const bollardSpecs: InstSpec[] = [];
  for (let z = -96; z <= 96; z += 5.0) {
    if (Math.abs(z - S.panturaZ) < 8.5 || Math.abs(z - S.kartiniZ) < 7.0) continue;
    bollardSpecs.push({ pos: [S.canalX - S.canalWaterWidth / 2 - 0.5, 0.58, z] });
    bollardSpecs.push({ pos: [S.canalX + S.canalWaterWidth / 2 + 0.5, 0.58, z] });
  }
  addInstanced(canalGroup, mats.cyl(0.09, 0.11, 0.56, 8), mats.matDarkMetal, bollardSpecs, { castShadow: true });

  // Twin Bridges crossing Saluran Irigasi Bantongan: Pantura Bridge (z=-52) & South Bridge (z=+50)
  for (const bz of [S.panturaZ, S.kartiniZ]) {
    const bw = bz === S.panturaZ ? S.panturaWidth + 3.4 : S.kartiniWidth + 2.8;
    const deck = new THREE.Mesh(mats.box(S.canalTotalWidth + 3.2, 0.36, bw), mats.matConcrete);
    deck.position.set(S.canalX, -0.11, bz);
    deck.castShadow = true;
    deck.receiveShadow = true;
    tagPick(deck, canalPick, pickables);
    canalGroup.add(deck);

    // Classic Indonesian PU Concrete Parapets + Blue Steel Railings + Hazard End Pillars
    for (const side of [-1, 1]) {
      const rz = bz + side * (bw / 2 - 0.28);
      const parapet = new THREE.Mesh(mats.box(S.canalTotalWidth + 2.2, 0.85, 0.36), mats.matWhite);
      parapet.position.set(S.canalX, 0.48, rz);
      parapet.castShadow = true;
      tagPick(parapet, canalPick, pickables);

      const cap = new THREE.Mesh(mats.box(S.canalTotalWidth + 2.5, 0.16, 0.44), mats.solid('#1D4ED8', 0.48));
      cap.position.set(S.canalX, 0.96, rz);
      const topRail = new THREE.Mesh(mats.box(S.canalTotalWidth + 2.2, 0.08, 0.08), mats.matChrome);
      topRail.position.set(S.canalX, 1.24, rz);
      canalGroup.add(parapet, cap, topRail);

      for (const px of [S.canalX - S.canalTotalWidth / 2 - 1.1, S.canalX + S.canalTotalWidth / 2 + 1.1]) {
        const endPost = new THREE.Mesh(mats.box(0.56, 1.32, 0.56), mats.awning('#FACC15', '#1F2937'));
        endPost.position.set(px, 0.68, rz);
        endPost.castShadow = true;
        canalGroup.add(endPost);
      }
    }
  }
  group.add(canalGroup);

  // ==================== R01: JL. ACHMAD YANI / JL. PANTURA (4-LANE DIVIDED WET-CAPABLE PBR ARTERIAL) ====================
  const panturaW = new THREE.Mesh(mats.box(165, 0.08, S.panturaWidth), mats.matAsphalt);
  panturaW.position.set(-42.5, 0.04, S.panturaZ);
  panturaW.receiveShadow = true;
  group.add(panturaW);

  const panturaE = new THREE.Mesh(mats.box(74, 0.08, S.panturaWidth), mats.matAsphalt);
  panturaE.position.set(92, 0.04, S.panturaZ);
  panturaE.receiveShadow = true;
  group.add(panturaE);

  // Landscaped Pantura Green Median with Black-White Indonesian Kanstin Curbs (matches REA satellite!)
  const medianLawnW = new THREE.Mesh(mats.box(68, 0.18, 0.92), mats.matGrass);
  medianLawnW.position.set(-1, 0.11, S.panturaZ);
  medianLawnW.receiveShadow = true;
  const medianLawnFarW = new THREE.Mesh(mats.box(46, 0.18, 0.92), mats.matGrass);
  medianLawnFarW.position.set(-86, 0.11, S.panturaZ);
  medianLawnFarW.receiveShadow = true;
  const medianLawnE = new THREE.Mesh(mats.box(52, 0.18, 0.92), mats.matGrass);
  medianLawnE.position.set(88, 0.11, S.panturaZ);
  medianLawnE.receiveShadow = true;
  group.add(medianLawnW, medianLawnFarW, medianLawnE);

  const medianCurbSpecs: InstSpec[] = [];
  for (let x = -112; x <= 34; x += 1.6) {
    if (Math.abs(x - S.wahidHasyimX) < 6.0 || Math.abs(x) < 2.8) continue;
    const col = Math.round(x / 1.6) % 2 === 0 ? '#F4F1EA' : '#262D37';
    medianCurbSpecs.push({ pos: [x, 0.15, S.panturaZ - 0.5], color: col });
    medianCurbSpecs.push({ pos: [x, 0.15, S.panturaZ + 0.5], color: col });
  }
  for (let x = 60; x <= 116; x += 1.6) {
    const col = Math.round(x / 1.6) % 2 === 0 ? '#F4F1EA' : '#262D37';
    medianCurbSpecs.push({ pos: [x, 0.15, S.panturaZ - 0.5], color: col });
    medianCurbSpecs.push({ pos: [x, 0.15, S.panturaZ + 0.5], color: col });
  }
  addInstanced(group, mats.box(1.56, 0.18, 0.16), mats.solid('#FFFFFF', 0.78), medianCurbSpecs, {
    receiveShadow: true,
  });

  // Crisp Dashed Lane Lines along Pantura & All Perimeter Roads (R01, R03, R04, R05, R06, R07, R08!)
  const dashSpecs: InstSpec[] = [];
  for (let x = -110; x <= 34; x += 5.2) {
    if (Math.abs(x - S.wahidHasyimX) < 5.5 || Math.abs(x) < 3.4) continue;
    dashSpecs.push({ pos: [x, 0.088, S.panturaZ - 2.65], scale: [2.4, 0.014, 0.15] });
    dashSpecs.push({ pos: [x, 0.088, S.panturaZ + 2.65], scale: [2.4, 0.014, 0.15] });
  }
  for (let x = 62; x <= 116; x += 5.2) {
    dashSpecs.push({ pos: [x, 0.088, S.panturaZ - 2.65], scale: [2.4, 0.014, 0.15] });
    dashSpecs.push({ pos: [x, 0.088, S.panturaZ + 2.65], scale: [2.4, 0.014, 0.15] });
  }
  // Jl. KH. Wahid Hasyim (R03) & Jl. A. Jakfar (R04) vertical center dashes
  for (let z = -42; z <= 42; z += 5.2) {
    if (Math.abs(z - 8) < 3.4) continue;
    dashSpecs.push({ pos: [S.wahidHasyimX, 0.086, z], scale: [0.15, 0.014, 2.4] });
  }
  for (let z = -38; z <= 42; z += 5.2) {
    if (Math.abs(z + 4) < 3.4) continue;
    dashSpecs.push({ pos: [S.jakfarX, 0.086, z], scale: [0.15, 0.014, 2.4] });
  }
  // Jl. Kartini (R05) horizontal center dashes
  for (let x = -96; x <= 40; x += 5.2) {
    if (Math.abs(x) < 3.6 || Math.abs(x - S.wahidHasyimX) < 5.0) continue;
    dashSpecs.push({ pos: [x, 0.086, S.kartiniZ], scale: [2.4, 0.014, 0.15] });
  }
  // Jl. Sucipto (R06) & Jl. Cendrawasih (R08)
  for (let z = -66; z >= -116; z -= 5.2) {
    dashSpecs.push({ pos: [S.suciptoX, 0.086, z], scale: [0.15, 0.014, 2.3] });
  }
  for (let z = 58; z <= 98; z += 5.2) {
    dashSpecs.push({ pos: [S.cendrawasihX, 0.086, z], scale: [0.15, 0.014, 2.3] });
  }
  addInstanced(group, mats.box(1, 1, 1), mats.matWhite, dashSpecs);

  // Authentic Indonesian Left-Hand Traffic Directional Lane Arrows & Stop Lines (Map 1 standard!)
  const arrowShafts: InstSpec[] = [
    // Pantura Eastbound (North half -> +X) & Westbound (South half -> -X)
    { pos: [-24, 0.089, S.panturaEastboundZ], scale: [1.9, 0.016, 0.24] },
    { pos: [20, 0.089, S.panturaEastboundZ], scale: [1.9, 0.016, 0.24] },
    { pos: [-24, 0.089, S.panturaWestboundZ], scale: [1.9, 0.016, 0.24] },
    { pos: [20, 0.089, S.panturaWestboundZ], scale: [1.9, 0.016, 0.24] },
    // Jl. Kartini Eastbound (North half -> +X) & Westbound (South half -> -X)
    { pos: [-18, 0.087, S.kartiniEastboundZ], scale: [1.7, 0.016, 0.22] },
    { pos: [18, 0.087, S.kartiniWestboundZ], scale: [1.7, 0.016, 0.22] },
  ];
  const arrowHeads: InstSpec[] = [
    { pos: [-22.8, 0.091, S.panturaEastboundZ], rotZ: -Math.PI / 2, scale: [0.05, 1, 1] },
    { pos: [21.2, 0.091, S.panturaEastboundZ], rotZ: -Math.PI / 2, scale: [0.05, 1, 1] },
    { pos: [-25.2, 0.091, S.panturaWestboundZ], rotZ: Math.PI / 2, scale: [0.05, 1, 1] },
    { pos: [18.8, 0.091, S.panturaWestboundZ], rotZ: Math.PI / 2, scale: [0.05, 1, 1] },
    { pos: [-16.9, 0.089, S.kartiniEastboundZ], rotZ: -Math.PI / 2, scale: [0.05, 0.9, 0.9] },
    { pos: [16.9, 0.089, S.kartiniWestboundZ], rotZ: Math.PI / 2, scale: [0.05, 0.9, 0.9] },
  ];
  addInstanced(group, mats.box(1, 1, 1), mats.matWhite, arrowShafts);
  addInstanced(group, mats.cone(0.38, 0.72, 3), mats.matWhite, arrowHeads);

  // Stop Lines before crosswalks & major junctions
  addInstanced(group, mats.box(1, 1, 1), mats.matWhite, [
    { pos: [-4.2, 0.089, S.panturaEastboundZ], scale: [0.42, 0.016, 4.4] },
    { pos: [4.2, 0.089, S.panturaWestboundZ], scale: [0.42, 0.016, 4.4] },
    { pos: [-4.4, 0.088, S.kartiniEastboundZ], scale: [0.38, 0.016, 3.0] },
    { pos: [4.4, 0.088, S.kartiniWestboundZ], scale: [0.38, 0.016, 3.0] },
  ]);

  // ==================== R02 & B06: BUNDARAN ALUN-ALUN SITUBONDO (FOUNTAIN + PERAHU LAYAR EMAS MONUMENT) ====================
  const bundaranGroup = new THREE.Group();
  bundaranGroup.name = 'building_B06';
  const bundaranPick: SitubondoPick = {
    kind: 'building',
    id: 'B06',
    label: '⭕ Tugu Bundaran Alun-Alun Situbondo',
    sublabel: 'Simpang 4 Jalur Pantura × Jl. Sucipto × Jl. A. Jakfar — Air Mancur & Perahu Layar',
  };

  // Circular wet-capable dark PBR asphalt roundabout apron (NO straight yellow centerline!)
  const roundAsphalt = new THREE.Mesh(
    mats.cyl(S.bundaranOuterR + 2.4, S.bundaranOuterR + 2.4, 0.088, 40),
    mats.matAsphaltSide,
  );
  roundAsphalt.position.set(S.bundaranX, 0.044, S.bundaranZ);
  roundAsphalt.receiveShadow = true;
  bundaranGroup.add(roundAsphalt);

  const ringMarkSpecs: InstSpec[] = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ringMarkSpecs.push({
      pos: [S.bundaranX + Math.cos(a) * 7.2, 0.09, S.bundaranZ + Math.sin(a) * 7.2],
      rotY: -a,
    });
  }
  addInstanced(bundaranGroup, mats.box(0.16, 0.014, 1.45), mats.matWhite, ringMarkSpecs);

  // Sculpted Roundabout Center Island: Stone Curb, Flower Ring, Clearcoat PBR Water Basin!
  const islandBase = new THREE.Mesh(
    mats.cyl(S.bundaranIslandR, S.bundaranIslandR + 0.28, 0.42, 32),
    mats.matStoneWall,
  );
  islandBase.position.set(S.bundaranX, 0.21, S.bundaranZ);
  islandBase.castShadow = true;
  islandBase.receiveShadow = true;
  tagPick(islandBase, bundaranPick, pickables);

  const islandRim = new THREE.Mesh(mats.torus(S.bundaranIslandR - 0.1, 0.14, 10, 32), mats.matConcrete);
  islandRim.rotation.x = Math.PI / 2;
  islandRim.position.set(S.bundaranX, 0.45, S.bundaranZ);

  const islandLawn = new THREE.Mesh(
    mats.cyl(S.bundaranIslandR - 0.3, S.bundaranIslandR - 0.3, 0.1, 28),
    mats.matGrass,
  );
  islandLawn.position.set(S.bundaranX, 0.41, S.bundaranZ);
  islandLawn.receiveShadow = true;

  // Inner Carved Stone Fountain Basin with Gleaming Turquoise Water
  const poolOuter = new THREE.Mesh(mats.cyl(3.05, 3.22, 0.56, 28), mats.matStoneWall);
  poolOuter.position.set(S.bundaranX, 0.65, S.bundaranZ);
  poolOuter.castShadow = true;
  const poolRim = new THREE.Mesh(mats.torus(3.02, 0.14, 10, 28), mats.matWhite);
  poolRim.rotation.x = Math.PI / 2;
  poolRim.position.set(S.bundaranX, 0.94, S.bundaranZ);
  const poolWater = new THREE.Mesh(mats.cyl(2.9, 2.9, 0.08, 28), mats.matFountainWater);
  poolWater.position.set(S.bundaranX, 0.92, S.bundaranZ);

  bundaranGroup.add(islandBase, islandRim, islandLawn, poolOuter, poolRim, poolWater);

  // Black-and-white Indonesian roundabout kanstin curb blocks
  const ringCurbSpecs: InstSpec[] = [];
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    ringCurbSpecs.push({
      pos: [
        S.bundaranX + Math.cos(a) * (S.bundaranIslandR + 0.12),
        0.22,
        S.bundaranZ + Math.sin(a) * (S.bundaranIslandR + 0.12),
      ],
      rotY: -a,
      color: i % 2 === 0 ? '#F4F1EA' : '#1E293B',
    });
  }
  addInstanced(bundaranGroup, mats.box(0.24, 0.28, 0.96), mats.solid('#FFFFFF', 0.78), ringCurbSpecs);

  // Sculpted Heritage Pedestal (Context7 LatheGeometry) + Golden Maritime Sailboat (Perahu Layar Situbondo!)
  const tuguPoints = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(1.55, 0),
    new THREE.Vector2(1.42, 0.55),
    new THREE.Vector2(1.05, 1.0),
    new THREE.Vector2(0.88, 2.0),
    new THREE.Vector2(0.62, 2.6),
    new THREE.Vector2(0.55, 4.35),
    new THREE.Vector2(0.92, 4.75),
    new THREE.Vector2(0.82, 5.15),
    new THREE.Vector2(0.01, 5.25),
  ];
  const tuguGeo = new THREE.LatheGeometry(tuguPoints, 24);
  disposables.push(tuguGeo);
  const tuguMesh = new THREE.Mesh(tuguGeo, mats.matWhite);
  tuguMesh.position.set(S.bundaranX, 0.88, S.bundaranZ);
  tuguMesh.castShadow = true;
  tuguMesh.receiveShadow = true;
  tagPick(tuguMesh, bundaranPick, pickables);

  // Sculpted Golden Perahu Layar (Situbondo Bahari Icon!) crowning the Bundaran pedestal
  const boatGroup = new THREE.Group();
  boatGroup.position.set(S.bundaranX, 6.2, S.bundaranZ);
  boatGroup.rotation.y = Math.PI * 0.25;
  const hull = new THREE.Mesh(mats.box(2.5, 0.42, 0.78), mats.matGold);
  hull.castShadow = true;
  const prowL = new THREE.Mesh(mats.cone(0.45, 0.95, 4), mats.matGold);
  prowL.rotation.z = -Math.PI / 2;
  prowL.position.set(1.55, 0.14, 0);
  const prowR = new THREE.Mesh(mats.cone(0.45, 0.95, 4), mats.matGold);
  prowR.rotation.z = Math.PI / 2;
  prowR.position.set(-1.55, 0.14, 0);
  const mast = new THREE.Mesh(mats.cyl(0.055, 0.075, 2.55, 8), mats.matBrass);
  mast.position.set(0, 1.38, 0);
  const sailMain = new THREE.Mesh(mats.cone(1.05, 2.2, 3), mats.matGold);
  sailMain.scale.set(0.18, 1, 1.25);
  sailMain.rotation.y = Math.PI / 2;
  sailMain.position.set(0.28, 1.48, 0);
  sailMain.castShadow = true;
  const sailJib = new THREE.Mesh(mats.cone(0.75, 1.7, 3), mats.matBrass);
  sailJib.scale.set(0.16, 1, 0.95);
  sailJib.rotation.y = -Math.PI / 2;
  sailJib.position.set(-0.55, 1.2, 0);
  boatGroup.add(hull, prowL, prowR, mast, sailMain, sailJib);
  tagPick(hull, bundaranPick, pickables);

  const tuguRing = new THREE.Mesh(mats.torus(0.94, 0.11, 10, 24), mats.matGold);
  tuguRing.rotation.x = Math.PI / 2;
  tuguRing.position.set(S.bundaranX, 5.75, S.bundaranZ);

  // Animated shimmering fountain water ring around the tugu pedestal
  const jetGeo = new THREE.CylinderGeometry(1.45, 1.95, 1.35, 16, 1, true);
  disposables.push(jetGeo);
  const bundaranFountainJet = new THREE.Mesh(
    jetGeo,
    new THREE.MeshPhysicalMaterial({
      color: '#BAE6FD',
      roughness: 0.08,
      metalness: 0.04,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
    }),
  );
  bundaranFountainJet.userData.dynamic = true;
  bundaranFountainJet.position.set(S.bundaranX, 1.55, S.bundaranZ);
  disposables.push(bundaranFountainJet.material as THREE.Material);

  // 4 underwater/garden floodlight globes on Bundaran rim
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const lx = S.bundaranX + Math.cos(a) * 3.45;
    const lz = S.bundaranZ + Math.sin(a) * 3.45;
    const post = new THREE.Mesh(mats.cyl(0.05, 0.07, 1.15, 6), mats.matDarkMetal);
    post.position.set(lx, 0.95, lz);
    const bulb = new THREE.Mesh(mats.sphere(0.18, 8, 6), mats.matLampBulb);
    bulb.position.set(lx, 1.58, lz);
    bundaranGroup.add(post, bulb);
    lampGlowHalos.push({ x: lx, y: 1.62, z: lz, color: '#FDE68A', size: 2.2, nightOnly: true });
  }

  bundaranGroup.add(tuguMesh, boatGroup, tuguRing, bundaranFountainJet);
  lampGlowHalos.push({ x: S.bundaranX, y: 8.6, z: S.bundaranZ, color: '#FDE047', size: 4.0, nightOnly: true });
  group.add(bundaranGroup);

  // ==================== R03 - R08: PERIMETER & BRANCH ROADS ====================
  const wahidRoad = new THREE.Mesh(mats.box(S.wahidHasyimWidth, 0.078, 112), mats.matAsphaltSide);
  wahidRoad.position.set(S.wahidHasyimX, 0.039, 1);
  wahidRoad.receiveShadow = true;

  const jakfarStraight = new THREE.Mesh(mats.box(S.jakfarWidth, 0.078, 106), mats.matAsphaltSide);
  jakfarStraight.position.set(S.jakfarX, 0.039, 1);
  jakfarStraight.receiveShadow = true;

  const jakfarDiag = new THREE.Mesh(mats.box(7.0, 0.077, 74), mats.matAsphaltSide);
  jakfarDiag.position.set(74, 0.0385, 70);
  jakfarDiag.rotation.y = Math.PI * 0.3;
  jakfarDiag.receiveShadow = true;

  const kartiniRoad = new THREE.Mesh(mats.box(166, 0.078, S.kartiniWidth), mats.matAsphaltSide);
  kartiniRoad.position.set(-32, 0.039, S.kartiniZ);
  kartiniRoad.receiveShadow = true;

  const suciptoRoad = new THREE.Mesh(mats.box(S.suciptoWidth, 0.078, 68), mats.matAsphaltSide);
  suciptoRoad.position.set(S.suciptoX, 0.039, -92);
  suciptoRoad.receiveShadow = true;

  const hasanudinRoad = new THREE.Mesh(mats.box(74, 0.076, S.hasanudinWidth), mats.matAsphaltSide);
  hasanudinRoad.position.set(90, 0.038, S.hasanudinZ);
  hasanudinRoad.receiveShadow = true;

  const hasanudinJoin = new THREE.Mesh(mats.box(14, 0.076, 6.4), mats.matAsphaltSide);
  hasanudinJoin.position.set(55, 0.038, -46);
  hasanudinJoin.rotation.y = -0.32;
  hasanudinJoin.receiveShadow = true;

  const cendrawasihRoad = new THREE.Mesh(mats.box(S.cendrawasihWidth, 0.077, 56), mats.matAsphaltSide);
  cendrawasihRoad.position.set(S.cendrawasihX, 0.0385, 79);
  cendrawasihRoad.receiveShadow = true;

  group.add(
    wahidRoad,
    jakfarStraight,
    jakfarDiag,
    kartiniRoad,
    suciptoRoad,
    hasanudinRoad,
    hasanudinJoin,
    cendrawasihRoad,
  );

  // ==================== SIDEWALKS, BLACK-WHITE KANSTIN CURBS, TACTILE RAMPS & DRAINAGE GRATES ====================
  const swMat = mats.matSidewalk;
  const walkSpecs: { pos: [number, number, number]; size: [number, number, number] }[] = [
    { pos: [-1, 0.08, -45.5], size: [86, 0.16, 2.4] },
    { pos: [-14, 0.08, -58.5], size: [112, 0.16, 2.4] },
    { pos: [-41.4, 0.08, 0.5], size: [2.4, 0.16, 92] },
    { pos: [-50.6, 0.08, 0.5], size: [2.4, 0.16, 92] },
    { pos: [41.2, 0.08, 1.5], size: [2.4, 0.16, 88] },
    { pos: [50.8, 0.08, 11], size: [2.4, 0.16, 68] },
    { pos: [0, 0.08, 45.3], size: [86, 0.16, 2.4] },
    { pos: [-6, 0.08, 54.7], size: [96, 0.16, 2.4] },
  ];
  for (const w of walkSpecs) {
    const m = new THREE.Mesh(mats.box(w.size[0], w.size[1], w.size[2]), swMat);
    m.position.set(w.pos[0], w.pos[1], w.pos[2]);
    m.receiveShadow = true;
    group.add(m);
  }

  // Authentic Black-and-White Indonesian Kanstin Curbs along ALL 4 sides of Alun-Alun!
  const curbHSpecs: InstSpec[] = [];
  for (let i = -32; i <= 30; i++) {
    const cx = i * 1.3;
    const isCross = Math.abs(cx) < 2.6;
    if (!isCross) {
      curbHSpecs.push({ pos: [cx, 0.105, -46.66], color: i % 2 === 0 ? '#F4F1EA' : '#262D37' });
      curbHSpecs.push({ pos: [cx, 0.105, 46.46], color: i % 2 === 0 ? '#262D37' : '#F4F1EA' });
      if (Math.abs(cx) > 14.5) {
        // South outer curb along Jl. Kartini (open at Pendopo driveway!)
        curbHSpecs.push({ pos: [cx, 0.105, 53.54], color: i % 2 === 0 ? '#F4F1EA' : '#262D37' });
      }
    }
    if (cx > -66 && cx < 34) {
      curbHSpecs.push({ pos: [cx, 0.105, -57.34], color: i % 2 === 0 ? '#262D37' : '#F4F1EA' });
    }
  }
  addInstanced(group, mats.box(1.26, 0.18, 0.18), mats.solid('#FFFFFF', 0.78), curbHSpecs);

  const curbVSpecs: InstSpec[] = [];
  for (let i = -32; i <= 32; i++) {
    const cz = i * 1.3;
    if (Math.abs(cz - 8) >= 2.6) {
      curbVSpecs.push({ pos: [-42.56, 0.105, cz], color: i % 2 === 0 ? '#F4F1EA' : '#262D37' });
      curbVSpecs.push({ pos: [-49.44, 0.105, cz], color: i % 2 === 0 ? '#262D37' : '#F4F1EA' });
    }
    if (Math.abs(cz + 4) >= 2.6) {
      curbVSpecs.push({ pos: [42.36, 0.105, cz], color: i % 2 === 0 ? '#262D37' : '#F4F1EA' });
      if (cz > -24 && cz < 42) {
        curbVSpecs.push({ pos: [49.64, 0.105, cz], color: i % 2 === 0 ? '#F4F1EA' : '#262D37' });
      }
    }
  }
  addInstanced(group, mats.box(0.18, 0.18, 1.26), mats.solid('#FFFFFF', 0.78), curbVSpecs);

  // Yellow Tactile Crosswalk Ramps (Ubin Pemandu — Map 1 standard!)
  addInstanced(group, mats.box(1, 1, 1), mats.solid('#FACC15', 0.65), [
    { pos: [0, 0.174, -46.2], scale: [4.0, 0.03, 0.42] },
    { pos: [0, 0.174, -57.8], scale: [4.0, 0.03, 0.42] },
    { pos: [0, 0.174, 46.1], scale: [4.2, 0.03, 0.42] },
    { pos: [0, 0.174, 53.9], scale: [4.2, 0.03, 0.42] },
    { pos: [-42.1, 0.174, 8], scale: [0.42, 0.03, 3.8] },
    { pos: [-49.9, 0.174, 8], scale: [0.42, 0.03, 3.8] },
    { pos: [41.9, 0.174, -4], scale: [0.42, 0.03, 3.8] },
    { pos: [50.1, 0.174, -4], scale: [0.42, 0.03, 3.8] },
  ]);

  // Stormwater Drainage Grates along gutters
  const grateSpecs: InstSpec[] = [];
  for (const gx of [-32, -16, 16, 30]) {
    grateSpecs.push({ pos: [gx, 0.088, -46.9], scale: [0.75, 0.02, 0.34] });
    grateSpecs.push({ pos: [gx, 0.088, 46.8], scale: [0.75, 0.02, 0.34] });
  }
  for (const gz of [-26, -8, 22, 34]) {
    grateSpecs.push({ pos: [-42.85, 0.088, gz], scale: [0.34, 0.02, 0.75] });
    grateSpecs.push({ pos: [42.65, 0.088, gz], scale: [0.34, 0.02, 0.75] });
  }
  addInstanced(group, mats.box(1, 1, 1), mats.matDarkMetal, grateSpecs);

  // Crisp Zebra Crossings at all 4 main Alun-Alun pedestrian crossings
  const zebraSpecs: InstSpec[] = [];
  for (const dz of [-3.9, -2.7, -1.5, 1.5, 2.7, 3.9]) {
    zebraSpecs.push({ pos: [0, 0.09, S.panturaZ + dz], scale: [3.8, 0.015, 0.52] });
  }
  for (const dz of [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5]) {
    zebraSpecs.push({ pos: [0, 0.089, S.kartiniZ + dz], scale: [4.2, 0.015, 0.5] });
  }
  for (const dx of [-2.2, -1.1, 0, 1.1, 2.2]) {
    zebraSpecs.push({ pos: [S.wahidHasyimX + dx, 0.089, 8], scale: [0.5, 0.015, 3.6] });
    zebraSpecs.push({ pos: [S.jakfarX + dx, 0.089, -4], scale: [0.5, 0.015, 3.6] });
  }
  addInstanced(group, mats.box(1, 1, 1), mats.matWhite, zebraSpecs);

  // ==================== INDONESIAN APILL CANTILEVER TRAFFIC LIGHTS ====================
  const apillGreenMat = new THREE.MeshStandardMaterial({
    color: '#10B981',
    emissive: new THREE.Color('#16E06B'),
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });
  disposables.push(apillGreenMat);
  // 1. NW Junction: Jl. Achmad Yani × Jl. KH. Wahid Hasyim
  buildApillPole(group, mats, -41.6, -46.2, Math.PI, true, apillGreenMat);
  buildApillPole(group, mats, -50.4, -57.8, 0, true, apillGreenMat);
  // 2. SE Junction: Jl. R.A. Kartini × Jl. A. Jakfar
  buildApillPole(group, mats, 41.6, 45.8, 0, false, apillGreenMat);
  buildApillPole(group, mats, 50.8, 54.4, Math.PI, true, apillGreenMat);

  // ==================== DOUBLE-ARM PANTURA PJU & CLASSIC ALUN-ALUN STREET LAMPS ====================
  const poleSpecs: InstSpec[] = [];
  const armSpecs: InstSpec[] = [];
  const bulbSpecs: InstSpec[] = [];

  // Double-arm PJU lamps mounted along Jl. Achmad Yani / Pantura center median!
  for (const lx of [-56, -24, -6, 6, 24, 76, 98]) {
    poleSpecs.push({ pos: [lx, 3.15, S.panturaZ] });
    armSpecs.push({ pos: [lx, 6.0, S.panturaZ - 0.85], rotX: Math.PI / 2 });
    armSpecs.push({ pos: [lx, 6.0, S.panturaZ + 0.85], rotX: Math.PI / 2 });
    bulbSpecs.push({ pos: [lx, 5.9, S.panturaZ - 1.4] });
    bulbSpecs.push({ pos: [lx, 5.9, S.panturaZ + 1.4] });
    lampGlowHalos.push({ x: lx, y: 5.85, z: S.panturaZ - 1.4, color: '#FFE08A', size: 2.6, nightOnly: true });
    lampGlowHalos.push({ x: lx, y: 5.85, z: S.panturaZ + 1.4, color: '#FFE08A', size: 2.6, nightOnly: true });
  }
  // Jl. Kartini street lamps
  for (const lx of [-34, -14, 14, 34]) {
    poleSpecs.push({ pos: [lx, 2.85, 45.8] });
    armSpecs.push({ pos: [lx, 5.4, 46.5], rotX: Math.PI / 2 });
    bulbSpecs.push({ pos: [lx, 5.3, 47.0] });
    lampGlowHalos.push({ x: lx, y: 5.25, z: 47.0, color: '#FFE08A', size: 2.4, nightOnly: true });
  }
  // Jl. KH. Wahid Hasyim & Jl. A. Jakfar perimeter lamps
  for (const lz of [-32, -14, 2, 20, 36]) {
    poleSpecs.push({ pos: [-41.8, 2.85, lz] });
    armSpecs.push({ pos: [-42.5, 5.4, lz], rotZ: Math.PI / 2 });
    bulbSpecs.push({ pos: [-43.0, 5.3, lz] });
    lampGlowHalos.push({ x: -43.0, y: 5.25, z: lz, color: '#FFE08A', size: 2.3, nightOnly: true });

    poleSpecs.push({ pos: [41.8, 2.85, lz] });
    armSpecs.push({ pos: [42.5, 5.4, lz], rotZ: Math.PI / 2 });
    bulbSpecs.push({ pos: [43.0, 5.3, lz] });
    lampGlowHalos.push({ x: 43.0, y: 5.25, z: lz, color: '#FFE08A', size: 2.3, nightOnly: true });
  }
  addInstanced(group, mats.cyl(0.075, 0.11, 5.8, 8), mats.matDarkMetal, poleSpecs, { castShadow: true });
  addInstanced(group, mats.cyl(0.05, 0.05, 1.35, 6), mats.matDarkMetal, armSpecs);
  addInstanced(group, mats.box(0.4, 0.14, 0.28), mats.matLampBulb, bulbSpecs);

  // Road Name Signs (Green Indonesian Street Plates with crisp border!)
  const roadSigns: { key: string; title: string; sub: string; pos: [number, number, number]; rotY: number }[] = [
    { key: 'rd_ayani', title: 'JL. ACHMAD YANI', sub: 'JALUR PANTURA 1', pos: [-26, 3.25, -45.4], rotY: 0 },
    { key: 'rd_wahid', title: 'JL. KH. WAHID HASYIM', sub: 'ALUN-ALUN BARAT', pos: [-41.4, 3.25, -22], rotY: Math.PI / 2 },
    { key: 'rd_jakfar', title: 'JL. A. JAKFAR', sub: 'ALUN-ALUN TIMUR', pos: [41.4, 3.25, -22], rotY: -Math.PI / 2 },
    { key: 'rd_kartini', title: 'JL. R.A. KARTINI', sub: 'POROS PENDOPO', pos: [-20, 3.25, 45.4], rotY: 0 },
    { key: 'rd_sucipto', title: 'JL. SUCIPTO', sub: 'KORIDOR KULINER', pos: [43.5, 3.25, -66], rotY: 0 },
    { key: 'rd_hasanudin', title: 'JL. HASANUDIN', sub: 'EX-STASIUN KOTA', pos: [56.5, 3.1, -40.2], rotY: 0 },
  ];
  for (const rs of roadSigns) {
    const post = new THREE.Mesh(mats.cyl(0.06, 0.075, 3.2, 6), mats.matDarkMetal);
    post.position.set(rs.pos[0], 1.6, rs.pos[2]);
    post.castShadow = true;
    const plate = new THREE.Mesh(
      mats.box(3.3, 0.94, 0.12),
      mats.sign(rs.key, rs.title, rs.sub, '#14532D', '#FFFFFF', '#FDE047'),
    );
    plate.position.set(rs.pos[0], rs.pos[1], rs.pos[2]);
    plate.rotation.y = rs.rotY;
    group.add(post, plate);
  }

  parent.add(group);
  return { group, canalWater, bundaranFountainJet, lampGlowHalos, disposables };
}
