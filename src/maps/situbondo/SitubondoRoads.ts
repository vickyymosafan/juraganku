import * as THREE from 'three';
import type { GlowHaloEntry } from '../../scene/engine/GlowHaloSystem';
import { addInstanced, type InstSpec, type MaterialLibrary } from '../../scene/materials';
import { createRiverWaterMaterial, type RiverWaterHandles } from '../../scene/shaders';
import { SITUBONDO_SPATIAL } from './SitubondoSpatial';
import type { SitubondoPick } from './types';

export interface SitubondoRoadsResult {
  group: THREE.Group;
  canalWater: RiverWaterHandles;
  lampGlowHalos: GlowHaloEntry[];
  disposables: { dispose: () => void }[];
}

function tagPick(obj: THREE.Object3D, pick: SitubondoPick, pickables: THREE.Object3D[]) {
  obj.userData.pick = pick;
  pickables.push(obj);
}

/**
 * Builds the real-world road network (R01-R08), Bundaran Alun-Alun Situbondo (R02/B06),
 * and Saluran Irigasi Bantongan canal + bridges (W01/B11) calibrated directly from REA captures.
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

  // ==================== 0. GROUND BASE TERRAIN (SPLIT AROUND CANAL AT x = -76) ====================
  // East of canal (covers Alun-Alun, Masjid, Pendopo, Rutan, Ex-Stasiun, Sucipto)
  const eastGround = new THREE.Mesh(mats.box(210, 1.4, 240), mats.matGrass);
  eastGround.position.set(33, -0.7, 0);
  eastGround.receiveShadow = true;
  group.add(eastGround);

  // West of canal (covers Bank BRI KC, SATPOL-PP, SDN 6 Dawuhan, West Dawuhan)
  const westGround = new THREE.Mesh(mats.box(100, 1.4, 240), mats.matGrass);
  westGround.position.set(-130, -0.7, 0);
  westGround.receiveShadow = true;
  group.add(westGround);

  // Extended distant horizon apron (eliminates floating void edges!)
  const horizonApron = new THREE.Mesh(mats.box(520, 0.8, 520), mats.solid('#5A7F4B', 0.96, 0.0));
  horizonApron.position.set(0, -1.55, 0);
  group.add(horizonApron);

  // ==================== W01 & B11: SALURAN IRIGASI BANTONGAN & JEMBATAN ====================
  const canalGroup = new THREE.Group();
  canalGroup.name = 'building_B11';
  const canalPick: SitubondoPick = {
    kind: 'building',
    id: 'B11',
    label: '🌉 Saluran Irigasi Bantongan & Jembatan',
    sublabel: 'Kanal beton Utara–Selatan di barat Masjid Agung Al-Abror',
  };

  const canalBedGeo = new THREE.PlaneGeometry(S.canalWaterWidth + 1.2, 236);
  disposables.push(canalBedGeo);
  const canalBed = new THREE.Mesh(canalBedGeo, mats.solid('#123945', 0.95));
  canalBed.rotation.x = -Math.PI / 2;
  canalBed.position.set(S.canalX, S.canalBedY, 0);
  canalGroup.add(canalBed);

  const canalWater = createRiverWaterMaterial();
  const canalWaterGeo = new THREE.PlaneGeometry(S.canalWaterWidth, 236, 12, 64);
  disposables.push(canalWaterGeo, canalWater.material);
  const canalWaterMesh = new THREE.Mesh(canalWaterGeo, canalWater.material);
  canalWaterMesh.name = 'saluran_bantongan_water';
  canalWaterMesh.userData.dynamic = true;
  canalWaterMesh.rotation.x = -Math.PI / 2;
  canalWaterMesh.position.set(S.canalX, S.canalWaterY, 0);
  canalGroup.add(canalWaterMesh);

  // Concrete canal embankments (East & West walls)
  addInstanced(
    canalGroup,
    mats.box(0.95, 1.35, 236),
    mats.matStoneWall,
    [
      { pos: [S.canalX - S.canalWaterWidth / 2 - 0.45, -0.52, 0] },
      { pos: [S.canalX + S.canalWaterWidth / 2 + 0.45, -0.52, 0] },
    ],
    { receiveShadow: true },
  );
  addInstanced(
    canalGroup,
    mats.box(1.15, 0.2, 236),
    mats.matConcrete,
    [
      { pos: [S.canalX - S.canalWaterWidth / 2 - 0.45, 0.16, 0] },
      { pos: [S.canalX + S.canalWaterWidth / 2 + 0.45, 0.16, 0] },
    ],
    { receiveShadow: true },
  );

  // Twin Bridges crossing Saluran Irigasi Bantongan: Pantura Bridge (z=-52) & South Bridge (z=+50)
  for (const bz of [S.panturaZ, S.kartiniZ]) {
    const bw = bz === S.panturaZ ? S.panturaWidth + 2.6 : S.kartiniWidth + 2.2;
    const deck = new THREE.Mesh(mats.box(S.canalTotalWidth + 2.4, 0.32, bw), mats.matConcrete);
    deck.position.set(S.canalX, -0.09, bz);
    deck.castShadow = true;
    deck.receiveShadow = true;
    tagPick(deck, canalPick, pickables);
    canalGroup.add(deck);

    // Classic Indonesian PU blue-white concrete bridge parapets
    for (const side of [-1, 1]) {
      const rz = bz + side * (bw / 2 - 0.25);
      const parapet = new THREE.Mesh(mats.box(S.canalTotalWidth + 1.8, 0.92, 0.34), mats.matWhite);
      parapet.position.set(S.canalX, 0.52, rz);
      parapet.castShadow = true;
      tagPick(parapet, canalPick, pickables);
      const cap = new THREE.Mesh(mats.box(S.canalTotalWidth + 2.0, 0.16, 0.42), mats.solid('#1D4ED8', 0.55));
      cap.position.set(S.canalX, 1.02, rz);
      canalGroup.add(parapet, cap);
    }
  }
  group.add(canalGroup);

  // ==================== R01: JL. ACHMAD YANI / JL. PANTURA (4-LANE DIVIDED ARTERIAL) ====================
  // West segment (x = -125 to Bundaran edge x = +40)
  const panturaW = new THREE.Mesh(mats.box(165, 0.08, S.panturaWidth), mats.matAsphalt);
  panturaW.position.set(-42.5, 0.04, S.panturaZ);
  panturaW.receiveShadow = true;
  group.add(panturaW);

  // East segment (Bundaran edge x = +56 to +128)
  const panturaE = new THREE.Mesh(mats.box(74, 0.08, S.panturaWidth), mats.matAsphalt);
  panturaE.position.set(92, 0.04, S.panturaZ);
  panturaE.receiveShadow = true;
  group.add(panturaE);

  // Pantura center median island (low concrete divider with yellow-black stripes!)
  const medianSpecs: InstSpec[] = [];
  for (let x = -114; x <= 34; x += 2.2) {
    if (Math.abs(x - S.wahidHasyimX) < 5.5) continue;
    medianSpecs.push({
      pos: [x, 0.15, S.panturaZ],
      color: Math.round(x / 2.2) % 2 === 0 ? '#F4F1EA' : '#262D37',
    });
  }
  for (let x = 60; x <= 118; x += 2.2) {
    medianSpecs.push({
      pos: [x, 0.15, S.panturaZ],
      color: Math.round(x / 2.2) % 2 === 0 ? '#F4F1EA' : '#262D37',
    });
  }
  addInstanced(group, mats.box(2.15, 0.16, 0.65), mats.solid('#FFFFFF', 0.78), medianSpecs, { receiveShadow: true });

  // Dashed white lane dividers along Pantura
  const dashSpecs: InstSpec[] = [];
  for (let x = -110; x <= 34; x += 5.5) {
    if (Math.abs(x - S.wahidHasyimX) < 5) continue;
    dashSpecs.push({ pos: [x, 0.086, S.panturaZ - 2.6] });
    dashSpecs.push({ pos: [x, 0.086, S.panturaZ + 2.6] });
  }
  for (let x = 62; x <= 116; x += 5.5) {
    dashSpecs.push({ pos: [x, 0.086, S.panturaZ - 2.6] });
    dashSpecs.push({ pos: [x, 0.086, S.panturaZ + 2.6] });
  }
  addInstanced(group, mats.box(2.4, 0.014, 0.16), mats.matWhite, dashSpecs);

  // ==================== R02 & B06: BUNDARAN ALUN-ALUN SITUBONDO (LATHE TUGU) ====================
  const bundaranGroup = new THREE.Group();
  bundaranGroup.name = 'building_B06';
  const bundaranPick: SitubondoPick = {
    kind: 'building',
    id: 'B06',
    label: '⭕ Tugu Bundaran Alun-Alun Situbondo',
    sublabel: 'Simpang 4 Jalur Pantura × Jl. Sucipto × Jl. A. Jakfar',
  };

  // Circular asphalt apron (Context7 RingGeometry / Cylinder)
  const roundAsphalt = new THREE.Mesh(mats.cyl(S.bundaranOuterR + 1.8, S.bundaranOuterR + 1.8, 0.084, 36), mats.matAsphalt);
  roundAsphalt.position.set(S.bundaranX, 0.042, S.bundaranZ);
  roundAsphalt.receiveShadow = true;
  bundaranGroup.add(roundAsphalt);

  // Circular center garden island + black-white kanstin curb
  const islandBase = new THREE.Mesh(mats.cyl(S.bundaranIslandR, S.bundaranIslandR + 0.25, 0.34, 28), mats.matConcrete);
  islandBase.position.set(S.bundaranX, 0.19, S.bundaranZ);
  islandBase.receiveShadow = true;
  tagPick(islandBase, bundaranPick, pickables);

  const islandGrass = new THREE.Mesh(mats.cyl(S.bundaranIslandR - 0.35, S.bundaranIslandR - 0.35, 0.08, 24), mats.matGrass);
  islandGrass.position.set(S.bundaranX, 0.37, S.bundaranZ);
  islandGrass.receiveShadow = true;
  bundaranGroup.add(islandBase, islandGrass);

  const ringCurbSpecs: InstSpec[] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ringCurbSpecs.push({
      pos: [S.bundaranX + Math.cos(a) * S.bundaranIslandR, 0.22, S.bundaranZ + Math.sin(a) * S.bundaranIslandR],
      rotY: -a,
      color: i % 2 === 0 ? '#F4F1EA' : '#1E293B',
    });
  }
  addInstanced(bundaranGroup, mats.box(0.28, 0.28, 1.08), mats.solid('#FFFFFF', 0.78), ringCurbSpecs);

  // Sculpted Tugu Bundaran using Context7 LatheGeometry!
  const tuguPoints = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(1.9, 0),
    new THREE.Vector2(1.75, 0.55),
    new THREE.Vector2(1.25, 0.9),
    new THREE.Vector2(1.05, 1.85),
    new THREE.Vector2(0.58, 2.3),
    new THREE.Vector2(0.46, 5.2),
    new THREE.Vector2(0.75, 5.65),
    new THREE.Vector2(0.32, 6.45),
    new THREE.Vector2(0.01, 7.1),
  ];
  const tuguGeo = new THREE.LatheGeometry(tuguPoints, 20);
  disposables.push(tuguGeo);
  const tuguMesh = new THREE.Mesh(tuguGeo, mats.matWhite);
  tuguMesh.position.set(S.bundaranX, 0.38, S.bundaranZ);
  tuguMesh.castShadow = true;
  tuguMesh.receiveShadow = true;
  tagPick(tuguMesh, bundaranPick, pickables);

  const tuguRing = new THREE.Mesh(mats.torus(0.74, 0.11, 10, 20), mats.matGold);
  tuguRing.rotation.x = Math.PI / 2;
  tuguRing.position.set(S.bundaranX, 5.95, S.bundaranZ);
  const tuguBeacon = new THREE.Mesh(mats.sphere(0.36, 12, 10), mats.matLampBulb);
  tuguBeacon.position.set(S.bundaranX, 7.45, S.bundaranZ);
  bundaranGroup.add(tuguMesh, tuguRing, tuguBeacon);
  lampGlowHalos.push({ x: S.bundaranX, y: 7.45, z: S.bundaranZ, color: '#FDE047', size: 3.4, nightOnly: true });
  group.add(bundaranGroup);

  // ==================== R03: JL. KH. WAHID HASYIM (WEST BORDER) ====================
  const wahidRoad = new THREE.Mesh(mats.box(S.wahidHasyimWidth, 0.078, 108), mats.matAsphaltSide);
  wahidRoad.position.set(S.wahidHasyimX, 0.039, -1);
  wahidRoad.receiveShadow = true;
  group.add(wahidRoad);

  // ==================== R04: JL. A. JAKFAR (EAST BORDER + SE DIAGONAL BRANCH) ====================
  const jakfarStraight = new THREE.Mesh(mats.box(S.jakfarWidth, 0.078, 104), mats.matAsphaltSide);
  jakfarStraight.position.set(S.jakfarX, 0.039, 0);
  jakfarStraight.receiveShadow = true;
  group.add(jakfarStraight);

  // Diagonal SE continuation of Jl. A. Jakfar past Rocket Chicken & Apotek Diponegoro
  const jakfarDiag = new THREE.Mesh(mats.box(7.0, 0.077, 74), mats.matAsphaltSide);
  jakfarDiag.position.set(74, 0.0385, 70);
  jakfarDiag.rotation.y = Math.PI * 0.3;
  jakfarDiag.receiveShadow = true;
  group.add(jakfarDiag);

  // ==================== R05: JL. KARTINI (SOUTH BORDER + WEST CONTINUATION) ====================
  const kartiniRoad = new THREE.Mesh(mats.box(164, 0.078, S.kartiniWidth), mats.matAsphaltSide);
  kartiniRoad.position.set(-31, 0.039, S.kartiniZ);
  kartiniRoad.receiveShadow = true;
  group.add(kartiniRoad);

  // ==================== R06: JL. SUCIPTO (NORTH OF BUNDARAN) ====================
  const suciptoRoad = new THREE.Mesh(mats.box(S.suciptoWidth, 0.078, 68), mats.matAsphaltSide);
  suciptoRoad.position.set(S.suciptoX, 0.039, -92);
  suciptoRoad.receiveShadow = true;
  group.add(suciptoRoad);

  // ==================== R07: JL. HASANUDIN (EAST FRONTAGE ALONG EX-STASIUN) ====================
  const hasanudinRoad = new THREE.Mesh(mats.box(74, 0.076, S.hasanudinWidth), mats.matAsphaltSide);
  hasanudinRoad.position.set(90, 0.038, S.hasanudinZ);
  hasanudinRoad.receiveShadow = true;
  group.add(hasanudinRoad);

  // Connector from Bundaran south-east to Jl. Hasanudin
  const hasanudinJoin = new THREE.Mesh(mats.box(14, 0.076, 6.4), mats.matAsphaltSide);
  hasanudinJoin.position.set(55, 0.038, -46);
  hasanudinJoin.rotation.y = -0.32;
  hasanudinJoin.receiveShadow = true;
  group.add(hasanudinJoin);

  // ==================== R08: JL. CENDRAWASIH (SOUTH-EAST COMMERCIAL AVENUE) ====================
  const cendrawasihRoad = new THREE.Mesh(mats.box(S.cendrawasihWidth, 0.077, 56), mats.matAsphaltSide);
  cendrawasihRoad.position.set(S.cendrawasihX, 0.0385, 79);
  cendrawasihRoad.receiveShadow = true;
  group.add(cendrawasihRoad);

  // ==================== PERIMETER SIDEWALKS & ZEBRA CROSSINGS AROUND ALUN-ALUN ====================
  const swMat = mats.matSidewalk;
  // 4 clean pedestrian sidewalks hugging the Alun-Alun square
  const walkSpecs: { pos: [number, number, number]; size: [number, number, number] }[] = [
    // North sidewalk (south side of Jl. Achmad Yani)
    { pos: [-1, 0.08, -45.5], size: [86, 0.16, 2.4] },
    // North outer sidewalk (north side of Jl. Achmad Yani fronting Pegadaian & Pantura kiosks)
    { pos: [-14, 0.08, -58.5], size: [112, 0.16, 2.4] },
    // West sidewalk (east side of Jl. KH. Wahid Hasyim)
    { pos: [-41.4, 0.08, 0.5], size: [2.4, 0.16, 92] },
    // West outer sidewalk (fronting Masjid Agung Al-Abror & SD Islam Al-Abror)
    { pos: [-50.6, 0.08, 0.5], size: [2.4, 0.16, 92] },
    // East sidewalk (west side of Jl. A. Jakfar)
    { pos: [41.2, 0.08, 1.5], size: [2.4, 0.16, 88] },
    // East outer sidewalk (fronting Rutan Klas IIB & Belikopi)
    { pos: [50.8, 0.08, 11], size: [2.4, 0.16, 68] },
    // South sidewalk (north side of Jl. Kartini fronting Gazebo)
    { pos: [0, 0.08, 45.3], size: [86, 0.16, 2.4] },
    // South outer sidewalk (south side of Jl. Kartini fronting Pendopo & Perpustakaan)
    { pos: [-6, 0.08, 54.7], size: [96, 0.16, 2.4] },
  ];
  for (const w of walkSpecs) {
    const m = new THREE.Mesh(mats.box(w.size[0], w.size[1], w.size[2]), swMat);
    m.position.set(w.pos[0], w.pos[1], w.pos[2]);
    m.receiveShadow = true;
    group.add(m);
  }

  // Zebra Crossings at all 4 main Alun-Alun pedestrian crossings!
  const zebraSpecs: InstSpec[] = [];
  // Crossing North (Jl. Achmad Yani near Monumen Garuda x = 0)
  for (const dz of [-3.8, -2.6, -1.4, 1.4, 2.6, 3.8]) {
    zebraSpecs.push({ pos: [0, 0.088, S.panturaZ + dz], scale: [3.6, 0.015, 0.52] });
  }
  // Crossing South (Jl. Kartini between Gazebo & Pendopo x = 0)
  for (const dz of [-2.4, -1.4, -0.4, 0.6, 1.6, 2.6]) {
    zebraSpecs.push({ pos: [0, 0.088, S.kartiniZ + dz], scale: [4.2, 0.015, 0.5] });
  }
  // Crossing West (Jl. KH. Wahid Hasyim fronting Masjid Agung Al-Abror z = +8)
  for (const dx of [-2.2, -1.1, 0, 1.1, 2.2]) {
    zebraSpecs.push({ pos: [S.wahidHasyimX + dx, 0.088, 8], scale: [0.5, 0.015, 3.6] });
  }
  // Crossing East (Jl. A. Jakfar fronting Rutan Klas IIB z = -4)
  for (const dx of [-2.2, -1.1, 0, 1.1, 2.2]) {
    zebraSpecs.push({ pos: [S.jakfarX + dx, 0.088, -4], scale: [0.5, 0.015, 3.6] });
  }
  addInstanced(group, mats.box(1, 1, 1), mats.matWhite, zebraSpecs);

  // ==================== PJU STREET LAMPS ALONG ALL 4 MAIN ROADS ====================
  const poleSpecs: InstSpec[] = [];
  const armSpecs: InstSpec[] = [];
  const bulbSpecs: InstSpec[] = [];

  // Jl. Achmad Yani / Pantura street lamps
  for (const lx of [-66, -34, -16, 16, 32, 68, 88]) {
    poleSpecs.push({ pos: [lx, 2.75, -46.2] });
    armSpecs.push({ pos: [lx, 5.2, -46.8], rotX: Math.PI / 2 });
    bulbSpecs.push({ pos: [lx, 5.1, -47.25] });
    lampGlowHalos.push({ x: lx, y: 5.05, z: -47.25, color: '#FFE08A', size: 2.6, nightOnly: true });
  }
  // Jl. Kartini street lamps
  for (const lx of [-32, -14, 14, 32]) {
    poleSpecs.push({ pos: [lx, 2.75, 45.8] });
    armSpecs.push({ pos: [lx, 5.2, 46.4], rotX: Math.PI / 2 });
    bulbSpecs.push({ pos: [lx, 5.1, 46.85] });
    lampGlowHalos.push({ x: lx, y: 5.05, z: 46.85, color: '#FFE08A', size: 2.4, nightOnly: true });
  }
  // Jl. KH. Wahid Hasyim & Jl. A. Jakfar perimeter lamps
  for (const lz of [-30, -10, 10, 30]) {
    poleSpecs.push({ pos: [-41.8, 2.75, lz] });
    armSpecs.push({ pos: [-42.4, 5.2, lz], rotZ: Math.PI / 2 });
    bulbSpecs.push({ pos: [-42.85, 5.1, lz] });
    lampGlowHalos.push({ x: -42.85, y: 5.05, z: lz, color: '#FFE08A', size: 2.3, nightOnly: true });

    poleSpecs.push({ pos: [41.8, 2.75, lz] });
    armSpecs.push({ pos: [42.4, 5.2, lz], rotZ: Math.PI / 2 });
    bulbSpecs.push({ pos: [42.85, 5.1, lz] });
    lampGlowHalos.push({ x: 42.85, y: 5.05, z: lz, color: '#FFE08A', size: 2.3, nightOnly: true });
  }
  addInstanced(group, mats.cyl(0.07, 0.1, 5.3, 8), mats.matDarkMetal, poleSpecs, { castShadow: true });
  addInstanced(group, mats.cyl(0.05, 0.05, 1.1, 6), mats.matDarkMetal, armSpecs);
  addInstanced(group, mats.box(0.36, 0.12, 0.24), mats.matLampBulb, bulbSpecs);

  // Road Name Signs (Green Indonesian Street Plates!)
  const roadSigns: { key: string; title: string; sub: string; pos: [number, number, number]; rotY: number }[] = [
    { key: 'rd_ayani', title: 'JL. ACHMAD YANI', sub: 'JALUR PANTURA 1', pos: [-26, 3.2, -45.5], rotY: 0 },
    { key: 'rd_wahid', title: 'JL. KH. WAHID HASYIM', sub: 'ALUN-ALUN BARAT', pos: [-41.5, 3.2, -22], rotY: Math.PI / 2 },
    { key: 'rd_jakfar', title: 'JL. A. JAKFAR', sub: 'ALUN-ALUN TIMUR', pos: [41.5, 3.2, -22], rotY: -Math.PI / 2 },
    { key: 'rd_kartini', title: 'JL. R.A. KARTINI', sub: 'POROS PENDOPO', pos: [-20, 3.2, 45.5], rotY: 0 },
    { key: 'rd_sucipto', title: 'JL. SUCIPTO', sub: 'KORIDOR KULINER', pos: [43.5, 3.2, -66], rotY: 0 },
    { key: 'rd_hasanudin', title: 'JL. HASANUDIN', sub: 'EX-STASIUN KOTA', pos: [60, 3.0, -39.5], rotY: 0 },
  ];
  for (const rs of roadSigns) {
    const post = new THREE.Mesh(mats.cyl(0.06, 0.07, 3.1, 6), mats.matDarkMetal);
    post.position.set(rs.pos[0], 1.55, rs.pos[2]);
    const plate = new THREE.Mesh(
      mats.box(3.2, 0.92, 0.1),
      mats.sign(rs.key, rs.title, rs.sub, '#14532D', '#FFFFFF', '#FDE047'),
    );
    plate.position.set(rs.pos[0], rs.pos[1], rs.pos[2]);
    plate.rotation.y = rs.rotY;
    group.add(post, plate);
  }

  parent.add(group);
  return { group, canalWater, lampGlowHalos, disposables };
}
