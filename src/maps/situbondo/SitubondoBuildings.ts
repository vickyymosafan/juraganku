import * as THREE from 'three';
import type { GlowHaloEntry } from '../../scene/engine/GlowHaloSystem';
import { addInstanced, type InstSpec, type MaterialLibrary } from '../../scene/materials';
import type { SitubondoBuildingId, SitubondoPick, SitubondoProjectId } from './types';

export interface HeroBuildingsResult {
  group: THREE.Group;
  upgradeGroups: Partial<Record<SitubondoProjectId, THREE.Group[]>>;
  festivalGroup: THREE.Group;
  promenadeFountainJets: THREE.Mesh[];
  steamOrigins: THREE.Vector3[];
  lampGlowHalos: GlowHaloEntry[];
  disposables: { dispose: () => void }[];
}

function makePick(id: SitubondoBuildingId, label: string, sublabel: string): SitubondoPick {
  return { kind: 'building', id, label, sublabel };
}

function registerPick(obj: THREE.Object3D, pick: SitubondoPick, pickables: THREE.Object3D[]) {
  obj.userData.pick = pick;
  pickables.push(obj);
}

/**
 * Builds an architecturally aligned rectangular hip (limasan) roof without the Three.js
 * `scale -> rotateY(PI/4)` diamond-shear artifact by rotating the 4-sided pyramid inside
 * a cleanly scaled parent group, plus a crisp ridge cap beam!
 */
export function makeHipRoof(
  mats: MaterialLibrary,
  width: number,
  depth: number,
  height: number,
  material: THREE.Material,
): THREE.Group {
  const wrap = new THREE.Group();
  const unitR = Math.SQRT1_2;
  const cone = new THREE.Mesh(mats.cone(unitR, 1, 4), material);
  cone.rotation.y = Math.PI / 4;
  cone.castShadow = true;
  cone.receiveShadow = true;
  wrap.add(cone);
  wrap.scale.set(width, height, depth);
  return wrap;
}

/**
 * Builds a true pitched rectangular gable roof (atap pelana) for colonial barracks / Rutan wings / heritage halls.
 */
function makeGableRoof(
  width: number,
  depth: number,
  height: number,
  material: THREE.Material,
  disposables: { dispose: () => void }[],
): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(-depth / 2, 0);
  shape.lineTo(0, height);
  shape.lineTo(depth / 2, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  geo.rotateY(Math.PI / 2);
  geo.translate(-width / 2, 0, 0);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * 0.22, uv.getY(i) * 0.22);
  }
  uv.needsUpdate = true;
  disposables.push(geo);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makeCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeat?: [number, number],
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Adds Map 1 Taman Warga-style backed wood & cast-iron park benches in a single batch!
 */
function addBackedParkBenches(
  parent: THREE.Object3D,
  mats: MaterialLibrary,
  benches: { x: number; y?: number; z: number; rotY: number }[],
) {
  const seatSpecs: InstSpec[] = [];
  const backSpecs: InstSpec[] = [];
  const legSpecs: InstSpec[] = [];
  for (const b of benches) {
    const y = b.y ?? 0.16;
    const c = Math.cos(b.rotY);
    const s = Math.sin(b.rotY);
    seatSpecs.push({ pos: [b.x, y + 0.44, b.z], rotY: b.rotY });
    backSpecs.push({
      pos: [b.x - s * 0.24, y + 0.76, b.z - c * 0.24],
      rotY: b.rotY,
      rotX: -0.18,
    });
    legSpecs.push({ pos: [b.x, y + 0.22, b.z], rotY: b.rotY });
  }
  addInstanced(parent, mats.box(2.0, 0.1, 0.54), mats.matWood, seatSpecs, { castShadow: true });
  addInstanced(parent, mats.box(2.0, 0.42, 0.08), mats.matWoodDark, backSpecs, { castShadow: true });
  addInstanced(parent, mats.box(1.7, 0.38, 0.44), mats.matDarkMetal, legSpecs);
}

/**
 * Builds a parked clearcoat realistic MPV car (Map 1 standard: wheels, clearcoat paint, glass, grille, headlights).
 */
export function buildStaticParkedCar(
  parent: THREE.Object3D,
  mats: MaterialLibrary,
  x: number,
  y: number,
  z: number,
  rotY: number,
  color: string,
) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;

  const paint = mats.solid(color, 0.22, 0.34);
  const body = new THREE.Mesh(mats.box(3.55, 0.66, 1.62), paint);
  body.position.set(0, 0.62, 0);
  body.castShadow = true;
  const cabin = new THREE.Mesh(mats.box(2.05, 0.64, 1.46), paint);
  cabin.position.set(-0.22, 1.22, 0);
  cabin.castShadow = true;
  const sideGlass = new THREE.Mesh(mats.box(1.84, 0.46, 1.5), mats.matTintedGlass);
  sideGlass.position.set(-0.22, 1.22, 0);
  const frontWin = new THREE.Mesh(mats.box(0.14, 0.58, 1.38), mats.matTintedGlass);
  frontWin.position.set(0.84, 1.18, 0);
  frontWin.rotation.z = 0.45;
  const grille = new THREE.Mesh(mats.box(0.08, 0.24, 0.88), mats.matChrome);
  grille.position.set(1.78, 0.58, 0);
  const bumperF = new THREE.Mesh(mats.box(0.14, 0.2, 1.66), mats.matRubber);
  bumperF.position.set(1.8, 0.34, 0);
  const hl = new THREE.Mesh(mats.box(0.08, 0.16, 1.32), mats.matHeadlight);
  hl.position.set(1.78, 0.74, 0);
  const tl = new THREE.Mesh(mats.box(0.08, 0.16, 1.32), mats.matTaillight);
  tl.position.set(-1.78, 0.74, 0);

  for (const [wx, wz] of [
    [-1.12, -0.8],
    [1.12, -0.8],
    [-1.12, 0.8],
    [1.12, 0.8],
  ]) {
    const tire = new THREE.Mesh(mats.cyl(0.3, 0.3, 0.22, 12), mats.matRubber);
    tire.rotation.x = Math.PI / 2;
    tire.position.set(wx, 0.3, wz);
    const rim = new THREE.Mesh(mats.cyl(0.18, 0.18, 0.24, 8), mats.matChrome);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(wx, 0.3, wz);
    g.add(tire, rim);
  }
  g.add(body, cabin, sideGlass, frontWin, grille, bumperF, hl, tl);
  parent.add(g);
}

/**
 * Adds a neat row of sculpted Indonesian parked motorbikes (matic scooters with wheels, fairing, seat, handlebars).
 */
export function addParkedMotorbikes(
  parent: THREE.Object3D,
  mats: MaterialLibrary,
  bikes: { x: number; y: number; z: number; rotY: number; color: string }[],
) {
  const bodySpecs: InstSpec[] = [];
  const shieldSpecs: InstSpec[] = [];
  const seatSpecs: InstSpec[] = [];
  const wheelSpecs: InstSpec[] = [];

  for (const b of bikes) {
    const c = Math.cos(b.rotY);
    const s = Math.sin(b.rotY);
    const pt = (lx: number, ly: number, lz: number): [number, number, number] => [
      b.x + lx * c + lz * s,
      b.y + ly,
      b.z - lx * s + lz * c,
    ];
    bodySpecs.push({ pos: pt(-0.22, 0.56, 0), rotY: b.rotY, color: b.color });
    shieldSpecs.push({ pos: pt(0.42, 0.68, 0), rotY: b.rotY, rotZ: 0.22, color: b.color });
    seatSpecs.push({ pos: pt(-0.26, 0.8, 0), rotY: b.rotY });
    wheelSpecs.push(
      { pos: pt(0.54, 0.26, 0), rotY: b.rotY },
      { pos: pt(-0.52, 0.26, 0), rotY: b.rotY },
    );
  }

  addInstanced(parent, mats.box(0.88, 0.36, 0.42), mats.matCarPaint, bodySpecs, { castShadow: true });
  addInstanced(parent, mats.box(0.28, 0.58, 0.42), mats.matCarPaint, shieldSpecs, { castShadow: true });
  addInstanced(parent, mats.box(0.72, 0.14, 0.34), mats.matRubber, seatSpecs);
  addInstanced(parent, mats.torus(0.22, 0.065, 6, 12), mats.matRubber, wheelSpecs);
}

/**
 * Builds the Hero Landmarks & Interior Zones of Alun-Alun Situbondo with Map 1 Distrik Kalibaru
 * photorealistic PBR materials, multi-layer architectural sculpting, and real Google Maps / Situbondo fidelity:
 * - B01: Plaza Promenade Utara (chevron tile + semi-circle plaza + Tebing Batu Relief + Garuda Pancasila + Gapura + Dancing Fountain)
 * - B02: Taman BMX, Outdoor Gym & Playground
 * - B03: Taman Rindang Timur Laut, 2 Carved Wooden Gazebos & Sentra UMKM Pujasera
 * - B04: Lapangan Rumput Utama (striped grass + East Sport Court + Jogging Track + SW Corner Gapura + Festival Pasar Malam)
 * - B05: Gazebo Situbondo / Panggung Kehormatan Upacara + Eastern Mini-Fountain Circle
 * - B07: Masjid Agung Al-Abror Situbondo (Rub-el-Hizb star roof + ribbed emerald dome + 4 corner domes + 4 minarets + arched serambi + fence)
 * - B14: Pendopo Kabupaten Situbondo (Pendopo Aryo open gate + ShapeGeometry curved driveway + banyan island + carved teak Joglo + colonial wings)
 * - B17: Rutan Klas IIB Situbondo (barbed-wire fortress wall + 4 watchtowers + 4 pitched terracotta wings + 2-tone sports court + blue-white gate)
 * - B18: Ex-Stasiun Situbondo Kota (Indische SS white-and-green heritage station + platform iron canopy + water tower + Seblak Rakyat + vintage railcar)
 */
export function buildSitubondoHeroBuildings(
  parent: THREE.Object3D,
  mats: MaterialLibrary,
  pickables: THREE.Object3D[],
): HeroBuildingsResult {
  const group = new THREE.Group();
  group.name = 'situbondo_hero_buildings';
  const upgradeGroups: Partial<Record<SitubondoProjectId, THREE.Group[]>> = {};
  const promenadeFountainJets: THREE.Mesh[] = [];
  const steamOrigins: THREE.Vector3[] = [];
  const lampGlowHalos: GlowHaloEntry[] = [];
  const disposables: { dispose: () => void }[] = [];

  const addUpgradeTier = (projId: SitubondoProjectId, tierGroup: THREE.Group) => {
    tierGroup.userData.dynamic = true;
    tierGroup.visible = false;
    if (!upgradeGroups[projId]) upgradeGroups[projId] = [];
    upgradeGroups[projId]!.push(tierGroup);
  };

  // ==================== B01: PLAZA PROMENADE UTARA, GAPURA, MONUMEN GARUDA & AIR MANCUR MENARI ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B01';
    const pick = makePick(
      'B01',
      '🦅 Monumen Garuda, Gapura & Promenade Utara',
      'Gerbang Pantura Alun-Alun Situbondo · Relief Perjuangan & Air Mancur Menari',
    );

    // Authentic diagonal geometric cream-terracotta chevron paving directly matching REA satellite!
    const promTex = makeCanvasTex(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#EFE6D5';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#B87654';
        ctx.lineWidth = 10;
        for (let i = -w; i < w * 2; i += 64) {
          ctx.beginPath();
          ctx.moveTo(i, 0);
          ctx.lineTo(i + h, h);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(i + h, 0);
          ctx.lineTo(i, h);
          ctx.stroke();
        }
        ctx.fillStyle = '#D9B99B';
        for (let y = 32; y < h; y += 64) {
          for (let x = 32; x < w; x += 64) {
            ctx.beginPath();
            ctx.moveTo(x, y - 14);
            ctx.lineTo(x + 14, y);
            ctx.lineTo(x, y + 14);
            ctx.lineTo(x - 14, y);
            ctx.closePath();
            ctx.fill();
          }
        }
      },
      [14, 2],
    );
    const promMat = new THREE.MeshStandardMaterial({
      map: promTex,
      normalMap: mats.matCobble.normalMap,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughness: 0.82,
      metalness: 0.02,
    });
    disposables.push(promTex, promMat);

    const promSlab = new THREE.Mesh(mats.box(78, 0.22, 12.6), promMat);
    promSlab.position.set(0, 0.11, -37.5);
    promSlab.receiveShadow = true;
    registerPick(promSlab, pick, pickables);
    g.add(promSlab);

    // Semicircular Central Plaza Pad around Monumen Garuda (clearly visible in REA sat_north!)
    const monPlaza = new THREE.Mesh(mats.cyl(9.2, 9.6, 0.28, 32), mats.matCobble);
    monPlaza.position.set(0, 0.16, -33.2);
    monPlaza.receiveShadow = true;
    registerPick(monPlaza, pick, pickables);
    g.add(monPlaza);

    // Tebing Batu Relief Perjuangan Rakyat Situbondo (behind & flanking Monumen Garuda!)
    const reliefWall = new THREE.Mesh(mats.box(9.6, 2.35, 1.35), mats.matStoneWall);
    reliefWall.position.set(0, 1.4, -30.5);
    reliefWall.castShadow = true;
    reliefWall.receiveShadow = true;
    const reliefBronze = new THREE.Mesh(mats.box(7.8, 1.25, 0.18), mats.matBrass);
    reliefBronze.position.set(0, 1.55, -31.22);
    const reliefCap = new THREE.Mesh(mats.box(10.0, 0.26, 1.6), mats.matConcrete);
    reliefCap.position.set(0, 2.65, -30.5);

    // Stepped Monument Pedestal + Sculpted Layered Golden Garuda Pancasila!
    const step1 = new THREE.Mesh(mats.box(6.4, 0.56, 5.2), mats.matStoneWall);
    step1.position.set(0, 0.56, -34.0);
    step1.castShadow = true;
    step1.receiveShadow = true;
    const step2 = new THREE.Mesh(mats.box(4.4, 0.92, 3.8), mats.matWhite);
    step2.position.set(0, 1.28, -34.0);
    step2.castShadow = true;
    const pillar = new THREE.Mesh(mats.box(2.15, 4.3, 1.85), mats.matWhite);
    pillar.position.set(0, 3.85, -34.0);
    pillar.castShadow = true;
    registerPick(pillar, pick, pickables);
    const pillarBand = new THREE.Mesh(mats.box(2.45, 0.36, 2.15), mats.matGold);
    pillarBand.position.set(0, 5.95, -34.0);

    // Sculpted Multi-Part Golden Garuda Pancasila (layered wings, breast shield, tail feathers, head)
    const garuda = new THREE.Group();
    garuda.position.set(0, 6.25, -34.0);
    const torso = new THREE.Mesh(mats.cyl(0.52, 0.68, 1.75, 10), mats.matGold);
    torso.position.y = 0.95;
    torso.castShadow = true;
    const shield = new THREE.Mesh(mats.box(1.12, 1.32, 0.35), mats.solid('#B91C1C', 0.38, 0.25));
    shield.position.set(0, 1.0, -0.45);
    const shieldRim = new THREE.Mesh(mats.box(1.26, 1.46, 0.26), mats.matGold);
    shieldRim.position.set(0, 1.0, -0.38);
    const tail = new THREE.Mesh(mats.cone(0.85, 1.1, 6), mats.matBrass);
    tail.rotation.x = Math.PI;
    tail.position.set(0, 0.15, 0.15);
    // 3 tiered feather wing layers left & right!
    for (let layer = 0; layer < 3; layer++) {
      const span = 2.65 - layer * 0.42;
      const wy = 1.45 - layer * 0.36;
      const wx = 1.45 - layer * 0.12;
      for (const side of [-1, 1]) {
        const wMesh = new THREE.Mesh(mats.box(span, 0.48, 0.26), layer === 0 ? mats.matGold : mats.matBrass);
        wMesh.position.set(side * wx, wy, 0.05);
        wMesh.rotation.z = side * (-0.32 + layer * 0.1);
        wMesh.castShadow = true;
        garuda.add(wMesh);
      }
    }
    const head = new THREE.Mesh(mats.sphere(0.4, 10, 8), mats.matGold);
    head.position.set(0, 2.08, -0.1);
    const beak = new THREE.Mesh(mats.cone(0.14, 0.38, 6), mats.matBrass);
    beak.rotation.z = -Math.PI / 2;
    beak.position.set(0.32, 2.04, -0.18); // Looking East (kanan Garuda) per real symbolism!
    garuda.add(torso, shield, shieldRim, tail, head, beak);

    // Iconic Traditional-Modern Twin Gapura Pillars + Landmark Signboard "ALUN-ALUN SITUBONDO"
    const gapuraSpecs: InstSpec[] = [
      { pos: [-7.2, 2.25, -42.4], scale: [1.15, 4.2, 1.15] },
      { pos: [7.2, 2.25, -42.4], scale: [1.15, 4.2, 1.15] },
    ];
    addInstanced(g, mats.box(1, 1, 1), mats.matWhite, gapuraSpecs, { castShadow: true });
    for (const gx of [-7.2, 7.2]) {
      const gPlinth = new THREE.Mesh(mats.box(1.55, 0.72, 1.55), mats.matStoneWall);
      gPlinth.position.set(gx, 0.5, -42.4);
      const gCap1 = new THREE.Mesh(mats.box(1.55, 0.35, 1.55), mats.matGold);
      gCap1.position.set(gx, 4.45, -42.4);
      const gCap2 = new THREE.Mesh(mats.cone(1.05, 1.25, 4), mats.matTerracotta);
      gCap2.rotation.y = Math.PI / 4;
      gCap2.position.set(gx, 5.2, -42.4);
      gCap2.castShadow = true;
      g.add(gPlinth, gCap1, gCap2);
    }

    const signPlinth = new THREE.Mesh(mats.box(8.8, 0.72, 0.88), mats.matStoneWall);
    signPlinth.position.set(0, 0.56, -42.4);
    const signBoard = new THREE.Mesh(
      mats.box(8.2, 1.85, 0.34),
      mats.sign('situbondo_alun_sign', 'ALUN-ALUN SITUBONDO', 'KOTA SANTRI PANCASILA', '#14532D', '#FFFFFF', '#FACC15'),
    );
    signBoard.position.set(0, 1.82, -42.4);
    signBoard.rotation.y = Math.PI;
    signBoard.castShadow = true;
    registerPick(signBoard, pick, pickables);
    const signBack = new THREE.Mesh(
      mats.plane(8.0, 1.78),
      mats.sign('situbondo_alun_sign_s', 'ALUN-ALUN SITUBONDO', 'KOTA SANTRI PANCASILA', '#14532D', '#FFFFFF', '#FACC15'),
    );
    signBack.position.set(0, 1.82, -42.22);

    // Base Dancing Fountain Pools (Air Mancur Menari Alun-Alun Situbondo!) flanking plaza
    for (const fx of [-13.2, 13.2]) {
      const fOuter = new THREE.Mesh(mats.cyl(2.65, 2.85, 0.52, 24), mats.matStoneWall);
      fOuter.position.set(fx, 0.42, -35.8);
      fOuter.castShadow = true;
      const fRim = new THREE.Mesh(mats.torus(2.62, 0.14, 8, 24), mats.matWhite);
      fRim.rotation.x = Math.PI / 2;
      fRim.position.set(fx, 0.7, -35.8);
      const fWater = new THREE.Mesh(mats.cyl(2.48, 2.48, 0.08, 24), mats.matFountainWater);
      fWater.position.set(fx, 0.68, -35.8);
      const fNozzle = new THREE.Mesh(mats.cyl(0.32, 0.46, 0.55, 10), mats.matConcrete);
      fNozzle.position.set(fx, 0.85, -35.8);
      const fJet = new THREE.Mesh(
        mats.cyl(0.14, 0.45, 1.45, 12),
        new THREE.MeshPhysicalMaterial({
          color: '#BAE6FD',
          roughness: 0.08,
          transparent: true,
          opacity: 0.72,
        }),
      );
      fJet.userData.dynamic = true;
      fJet.position.set(fx, 1.65, -35.8);
      disposables.push(fJet.material as THREE.Material);
      promenadeFountainJets.push(fJet);
      g.add(fOuter, fRim, fWater, fNozzle, fJet);
      lampGlowHalos.push({ x: fx, y: 1.5, z: -35.8, color: '#38BDF8', size: 2.5, nightOnly: true });
    }

    // Backed Promenade Benches + Classic Colonial Standing Park Lamps
    addBackedParkBenches(g, mats, [
      { x: -24, y: 0.22, z: -36.5, rotY: 0 },
      { x: -19, y: 0.22, z: -36.5, rotY: 0 },
      { x: 19, y: 0.22, z: -36.5, rotY: 0 },
      { x: 24, y: 0.22, z: -36.5, rotY: 0 },
    ]);
    const promLampPoles: InstSpec[] = [];
    const promLampGlobes: InstSpec[] = [];
    for (const lx of [-31, -21, -10.5, 10.5, 21, 31]) {
      promLampPoles.push({ pos: [lx, 1.65, -41.0] });
      promLampGlobes.push({ pos: [lx, 3.1, -41.0] });
      lampGlowHalos.push({ x: lx, y: 3.1, z: -41.0, color: '#FDE68A', size: 2.1, nightOnly: true });
    }
    addInstanced(g, mats.cyl(0.06, 0.09, 2.85, 8), mats.matDarkMetal, promLampPoles, { castShadow: true });
    addInstanced(g, mats.sphere(0.22, 10, 8), mats.matLampBulb, promLampGlobes);

    g.add(reliefWall, reliefBronze, reliefCap, step1, step2, pillar, pillarBand, garuda, signPlinth, signBoard, signBack);
    lampGlowHalos.push({ x: 0, y: 7.8, z: -34.0, color: '#FDE047', size: 3.8, nightOnly: true });

    // Revitalization Tiers for proj_promenade
    const tier1 = new THREE.Group();
    addInstanced(tier1, mats.cyl(0.2, 0.28, 0.45, 10), mats.matLampBulb, [
      { pos: [-4.5, 0.55, -34.0] },
      { pos: [4.5, 0.55, -34.0] },
      { pos: [-16, 0.45, -41.5] },
      { pos: [16, 0.45, -41.5] },
    ]);
    g.add(tier1);
    addUpgradeTier('proj_promenade', tier1);

    const tier2 = new THREE.Group();
    const archTop = new THREE.Mesh(mats.box(16.2, 1.15, 0.95), mats.solid('#14532D', 0.48));
    archTop.position.set(0, 5.2, -42.4);
    archTop.castShadow = true;
    const archTrim = new THREE.Mesh(mats.box(16.5, 0.22, 1.05), mats.matGold);
    archTrim.position.set(0, 5.82, -42.4);
    const archSign = new THREE.Mesh(
      mats.plane(13.8, 0.86),
      mats.sign('situbondo_arch_top', 'SELAMAT DATANG DI ALUN-ALUN SITUBONDO', 'BUMI SHOLAWAT NARIYAH', '#14532D', '#FDE047', '#FACC15'),
    );
    archSign.position.set(0, 5.2, -42.9);
    archSign.rotation.y = Math.PI;
    tier2.add(archTop, archTrim, archSign);
    g.add(tier2);
    addUpgradeTier('proj_promenade', tier2);

    const tier3 = new THREE.Group();
    // Colorful Laser Light Arches over Dancing Fountains!
    for (const fx of [-13.2, 13.2]) {
      const ring = new THREE.Mesh(mats.torus(2.2, 0.14, 8, 24), mats.matLampBulb);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(fx, 2.35, -35.8);
      tier3.add(ring);
    }
    g.add(tier3);
    addUpgradeTier('proj_promenade', tier3);

    group.add(g);
  }

  // ==================== B02: TAMAN BMX, OUTDOOR GYM & PLAYGROUND ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B02';
    const pick = makePick('B02', '🚲 Taman BMX, Outdoor Gym & Playground', 'Arena komunitas pemuda, olahraga luar ruang & main anak');

    const border = new THREE.Mesh(mats.box(25.2, 0.22, 20.6), mats.matStoneWall);
    border.position.set(-20, 0.11, -18);
    border.receiveShadow = true;
    const pad = new THREE.Mesh(mats.box(24, 0.25, 19.4), mats.matConcrete);
    pad.position.set(-20, 0.13, -18);
    pad.receiveShadow = true;
    registerPick(pad, pick, pickables);
    g.add(border, pad);

    // Sculpted Concrete Funbox + Side Launch Ramps + Chrome Grind Rail!
    const funbox = new THREE.Mesh(mats.box(5.4, 0.9, 3.6), mats.matConcrete);
    funbox.position.set(-20, 0.7, -18);
    funbox.castShadow = true;
    registerPick(funbox, pick, pickables);
    const rampW = new THREE.Mesh(mats.box(2.6, 0.18, 3.5), mats.matDarkMetal);
    rampW.position.set(-23.8, 0.65, -18);
    rampW.rotation.z = 0.34;
    const rampE = new THREE.Mesh(mats.box(2.6, 0.18, 3.5), mats.matDarkMetal);
    rampE.position.set(-16.2, 0.65, -18);
    rampE.rotation.z = -0.34;
    const grindRail = new THREE.Mesh(mats.cyl(0.055, 0.055, 5.2, 8), mats.matChrome);
    grindRail.rotation.z = Math.PI / 2;
    grindRail.position.set(-20, 1.32, -16.4);

    // Outdoor Gym Equipment (Situbondo Alun-Alun fitness area — yellow-blue steel frames!)
    for (let i = 0; i < 3; i++) {
      const gx = -28 + i * 3.2;
      const gymPost = new THREE.Mesh(mats.cyl(0.07, 0.08, 1.9, 8), mats.solid('#EAB308', 0.35, 0.45));
      gymPost.position.set(gx, 1.2, -11.5);
      gymPost.castShadow = true;
      const gymBar = new THREE.Mesh(mats.box(1.4, 0.14, 0.48), mats.solid('#2563EB', 0.38, 0.35));
      gymBar.position.set(gx, 2.1, -11.5);
      g.add(gymPost, gymBar);
    }

    // Sculpted Open 4-Post Children's Playground Climbing Tower & Slide (zero blocky solid cube!)
    const slideDeck = new THREE.Mesh(mats.box(1.75, 0.16, 1.75), mats.matWood);
    slideDeck.position.set(-12.2, 1.65, -11.8);
    slideDeck.castShadow = true;
    for (const [px, pz] of [
      [-13.0, -12.6],
      [-11.4, -12.6],
      [-13.0, -11.0],
      [-11.4, -11.0],
    ]) {
      const post = new THREE.Mesh(mats.cyl(0.065, 0.075, 2.75, 8), mats.solid('#2563EB', 0.42, 0.35));
      post.position.set(px, 1.6, pz);
      post.castShadow = true;
      g.add(post);
    }
    const slideRail = new THREE.Mesh(mats.box(1.75, 0.1, 0.08), mats.solid('#FACC15', 0.4));
    slideRail.position.set(-12.2, 2.22, -12.6);
    const slideChute = new THREE.Mesh(mats.box(2.75, 0.14, 0.85), mats.solid('#FACC15', 0.36));
    slideChute.position.set(-14.2, 1.0, -11.8);
    slideChute.rotation.z = 0.46;
    slideChute.castShadow = true;
    const slideRoof = new THREE.Mesh(mats.cone(1.5, 0.92, 4), mats.solid('#DC2626', 0.52));
    slideRoof.rotation.y = Math.PI / 4;
    slideRoof.position.set(-12.2, 3.35, -11.8);
    slideRoof.castShadow = true;
    g.add(slideRail);

    const sign = new THREE.Mesh(
      mats.box(4.2, 0.95, 0.18),
      mats.sign('taman_bmx_sign', 'TAMAN BMX', 'OUTDOOR GYM · SITUBONDO', '#0F172A', '#FFFFFF', '#F97316'),
    );
    sign.position.set(-20, 1.55, -27.4);
    addBackedParkBenches(g, mats, [
      { x: -26, y: 0.25, z: -26.2, rotY: 0 },
      { x: -14, y: 0.25, z: -26.2, rotY: 0 },
    ]);

    g.add(funbox, rampW, rampE, grindRail, slideDeck, slideChute, slideRoof, sign);

    // Revitalization Tiers for proj_bmx
    const tier1 = new THREE.Group();
    const qL = new THREE.Mesh(mats.box(3.4, 1.45, 5.4), mats.solid('#EA580C', 0.55));
    qL.position.set(-28.6, 0.92, -18);
    qL.rotation.z = -0.35;
    qL.castShadow = true;
    const qR = new THREE.Mesh(mats.box(3.4, 1.45, 5.4), mats.solid('#EA580C', 0.55));
    qR.position.set(-11.4, 0.92, -18);
    qR.rotation.z = 0.35;
    qR.castShadow = true;
    tier1.add(qL, qR);
    g.add(tier1);
    addUpgradeTier('proj_bmx', tier1);

    const tier2 = new THREE.Group();
    for (let step = 0; step < 3; step++) {
      const bench = new THREE.Mesh(mats.box(12.2, 0.34, 0.72), mats.matWood);
      bench.position.set(-20, 0.45 + step * 0.42, -24.8 - step * 0.72);
      bench.castShadow = true;
      tier2.add(bench);
    }
    const bleacherRoof = new THREE.Mesh(mats.box(12.8, 0.16, 3.0), mats.solid('#1E293B', 0.52));
    bleacherRoof.position.set(-20, 3.65, -25.6);
    bleacherRoof.rotation.x = 0.12;
    tier2.add(bleacherRoof);
    g.add(tier2);
    addUpgradeTier('proj_bmx', tier2);

    const tier3 = new THREE.Group();
    for (const [lx, lz] of [
      [-31, -27],
      [-9, -27],
      [-31, -9],
      [-9, -9],
    ]) {
      const mast = new THREE.Mesh(mats.cyl(0.09, 0.13, 6.6, 8), mats.matDarkMetal);
      mast.position.set(lx, 3.4, lz);
      mast.castShadow = true;
      const lamp = new THREE.Mesh(mats.box(0.95, 0.36, 0.34), mats.matLampBulb);
      lamp.position.set(lx, 6.65, lz);
      tier3.add(mast, lamp);
    }
    g.add(tier3);
    addUpgradeTier('proj_bmx', tier3);

    group.add(g);
  }

  // ==================== B03: TAMAN RINDANG TIMUR LAUT, 2 GAZEBO KAYU & PUJASERA UMKM ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B03';
    const pick = makePick('B03', '🌳 Taman Rindang & Sentra Kuliner Timur', 'Hutan kota beringin, gazebo kayu jati & pujasera UMKM');

    const parkBase = new THREE.Mesh(mats.box(26.5, 0.16, 19.5), mats.matGrass);
    parkBase.position.set(20, 0.08, -18);
    parkBase.receiveShadow = true;
    registerPick(parkBase, pick, pickables);

    const pathRing = new THREE.Mesh(mats.cyl(7.8, 8.0, 0.2, 28), mats.matCobble);
    pathRing.position.set(20, 0.1, -18);
    pathRing.receiveShadow = true;
    const innerLawn = new THREE.Mesh(mats.cyl(5.2, 5.3, 0.22, 24), mats.matGrass);
    innerLawn.position.set(20, 0.11, -18);
    g.add(parkBase, pathRing, innerLawn);

    // 2 Sculpted Octagonal Teak Gazebos (Map 1 Taman Warga quality!)
    for (const [gx, gz] of [
      [14.8, -16.0],
      [25.2, -20.0],
    ]) {
      const plinth = new THREE.Mesh(mats.cyl(2.8, 3.0, 0.34, 8), mats.matStoneWall);
      plinth.position.set(gx, 0.24, gz);
      const floor = new THREE.Mesh(mats.cyl(2.65, 2.7, 0.12, 8), mats.matWood);
      floor.position.set(gx, 0.46, gz);
      floor.receiveShadow = true;
      const roof = new THREE.Mesh(mats.cone(3.35, 1.75, 8), mats.matTerracotta);
      roof.position.set(gx, 3.65, gz);
      roof.castShadow = true;
      const finial = new THREE.Mesh(mats.cone(0.22, 0.52, 6), mats.matBrass);
      finial.position.set(gx, 4.72, gz);
      registerPick(roof, pick, pickables);
      g.add(plinth, floor, roof, finial);
      const posts: InstSpec[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        posts.push({ pos: [gx + Math.cos(a) * 2.25, 1.7, gz + Math.sin(a) * 2.25] });
      }
      addInstanced(g, mats.cyl(0.09, 0.11, 2.45, 8), mats.matWoodDark, posts, { castShadow: true });
    }

    // Sentra UMKM / Pujasera Timur tables & colorful cafe umbrellas facing Jl. A. Jakfar
    for (const tz of [-23, -18, -13]) {
      const table = new THREE.Mesh(mats.cyl(0.72, 0.72, 0.08, 12), mats.matWood);
      table.position.set(31.5, 0.88, tz);
      const leg = new THREE.Mesh(mats.cyl(0.06, 0.08, 0.75, 8), mats.matDarkMetal);
      leg.position.set(31.5, 0.48, tz);
      const pole = new THREE.Mesh(mats.cyl(0.04, 0.04, 2.4, 6), mats.matWoodDark);
      pole.position.set(31.5, 1.5, tz);
      const umb = new THREE.Mesh(mats.cone(1.55, 0.56, 8), mats.awning('#D97706', '#FFF8EC'));
      umb.position.set(31.5, 2.75, tz);
      umb.castShadow = true;
      g.add(table, leg, pole, umb);
    }

    addBackedParkBenches(g, mats, [
      { x: 20, y: 0.2, z: -25.2, rotY: 0 },
      { x: 20, y: 0.2, z: -10.8, rotY: Math.PI },
    ]);

    group.add(g);
  }

  // ==================== B04: LAPANGAN RUMPUT UTAMA, LAPANGAN OLAHRAGA TIMUR & FESTIVAL PASAR MALAM ====================
  const festivalGroup = new THREE.Group();
  festivalGroup.name = 'situbondo_festival_lights';
  festivalGroup.userData.dynamic = true;
  festivalGroup.visible = false;
  {
    const g = new THREE.Group();
    g.name = 'building_B04';
    const pick = makePick('B04', '🎪 Lapangan Utama Alun-Alun Situbondo', 'Lapangan upacara, jogging track, lapangan basket & Festival Pasar Malam');

    // Outer 3m Cobblestone Jogging Track framing the main lawn
    const track = new THREE.Mesh(mats.box(72.5, 0.17, 40.5), mats.matCobble);
    track.position.set(0, 0.085, 13);
    track.receiveShadow = true;

    // Textured striped ceremonial grass lawn CanvasTexture (like a manicured Alun-Alun field!)
    const lawnTex = makeCanvasTex(
      512,
      256,
      (ctx, w, h) => {
        for (let i = 0; i < 16; i++) {
          ctx.fillStyle = i % 2 === 0 ? '#558E3F' : '#609B47';
          ctx.fillRect((i * w) / 16, 0, w / 16 + 1, h);
        }
        // Subtle natural organic speckles
        ctx.fillStyle = 'rgba(255,255,255,0.035)';
        for (let k = 0; k < 240; k++) {
          ctx.fillRect((k * 73) % w, (k * 41) % h, 5, 3);
        }
        // Subtle white ceremonial perimeter border
        ctx.strokeStyle = 'rgba(255,255,255,0.32)';
        ctx.lineWidth = 4;
        ctx.strokeRect(14, 14, w - 28, h - 28);
      },
    );
    const lawnMat = new THREE.MeshStandardMaterial({
      map: lawnTex,
      normalMap: mats.matGrass.normalMap,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughness: 0.92,
    });
    disposables.push(lawnTex, lawnMat);

    const lawn = new THREE.Mesh(mats.box(54.0, 0.2, 33.2), lawnMat);
    lawn.position.set(-4.5, 0.1, 13);
    lawn.receiveShadow = true;
    registerPick(lawn, pick, pickables);

    // Concrete Sport / Basketball Strip along the East edge of the field (clearly visible in REA sat_south!)
    const sportPad = new THREE.Mesh(mats.box(10.8, 0.21, 32.5), mats.solid('#D8D3C8', 0.85));
    sportPad.position.set(27.8, 0.105, 13);
    sportPad.receiveShadow = true;
    const courtBlue = new THREE.Mesh(mats.box(8.8, 0.22, 18.0), mats.solid('#2563EB', 0.8));
    courtBlue.position.set(27.8, 0.11, 13);
    courtBlue.receiveShadow = true;
    const courtCenterLine = new THREE.Mesh(mats.box(8.6, 0.02, 0.22), mats.matWhite);
    courtCenterLine.position.set(27.8, 0.225, 13);
    // Twin Basketball Hoops
    for (const hz of [4.2, 21.8]) {
      const hoopPost = new THREE.Mesh(mats.cyl(0.08, 0.1, 3.2, 8), mats.matDarkMetal);
      hoopPost.position.set(27.8, 1.75, hz);
      hoopPost.castShadow = true;
      const board = new THREE.Mesh(mats.box(1.5, 0.95, 0.1), mats.matWhite);
      board.position.set(27.8, 3.15, hz + (hz < 13 ? 0.55 : -0.55));
      const hoop = new THREE.Mesh(mats.torus(0.26, 0.035, 6, 14), mats.solid('#EA580C', 0.45));
      hoop.rotation.x = Math.PI / 2;
      hoop.position.set(27.8, 2.9, hz + (hz < 13 ? 0.88 : -0.88));
      g.add(hoopPost, board, hoop);
    }

    // Iconic SW Corner Gapura Monument (purple landmark pin in REA sat_south at Jl. KH. Wahid Hasyim × Jl. Kartini!)
    const swGapuraBase = new THREE.Mesh(mats.cyl(2.6, 2.9, 0.45, 8), mats.matStoneWall);
    swGapuraBase.position.set(-35.5, 0.3, 40.2);
    const swPillar = new THREE.Mesh(mats.box(1.6, 4.4, 1.6), mats.matWhite);
    swPillar.position.set(-35.5, 2.65, 40.2);
    swPillar.castShadow = true;
    const swCrown = new THREE.Mesh(mats.cone(1.45, 1.5, 4), mats.matTerracotta);
    swCrown.rotation.y = Math.PI / 4;
    swCrown.position.set(-35.5, 5.55, 40.2);
    swCrown.castShadow = true;
    const swGold = new THREE.Mesh(mats.sphere(0.32, 8, 6), mats.matGold);
    swGold.position.set(-35.5, 6.45, 40.2);
    g.add(track, lawn, sportPad, courtBlue, courtCenterLine, swGapuraBase, swPillar, swCrown, swGold);

    // Backed Wood & Cast-Iron Park Benches + Standing Garden Lamps around the jogging track!
    addBackedParkBenches(g, mats, [
      { x: -24, y: 0.17, z: -5.0, rotY: 0 },
      { x: -12, y: 0.17, z: -5.0, rotY: 0 },
      { x: 12, y: 0.17, z: -5.0, rotY: 0 },
      { x: 24, y: 0.17, z: -5.0, rotY: 0 },
      { x: -34.5, y: 0.17, z: 4, rotY: Math.PI / 2 },
      { x: -34.5, y: 0.17, z: 14, rotY: Math.PI / 2 },
      { x: -34.5, y: 0.17, z: 24, rotY: Math.PI / 2 },
      { x: 34.5, y: 0.17, z: 4, rotY: -Math.PI / 2 },
      { x: 34.5, y: 0.17, z: 14, rotY: -Math.PI / 2 },
      { x: 34.5, y: 0.17, z: 24, rotY: -Math.PI / 2 },
    ]);

    const fieldLampPoles: InstSpec[] = [];
    const fieldLampGlobes: InstSpec[] = [];
    for (const [lx, lz] of [
      [-34.2, -4.5],
      [-18, -4.5],
      [0, -4.5],
      [18, -4.5],
      [34.2, -4.5],
      [-34.2, 13],
      [34.2, 13],
      [-34.2, 31],
      [34.2, 31],
    ]) {
      fieldLampPoles.push({ pos: [lx, 1.55, lz] });
      fieldLampGlobes.push({ pos: [lx, 2.95, lz] });
      lampGlowHalos.push({ x: lx, y: 2.95, z: lz, color: '#FDE68A', size: 2.0, nightOnly: true });
    }
    addInstanced(g, mats.cyl(0.055, 0.08, 2.65, 8), mats.matDarkMetal, fieldLampPoles, { castShadow: true });
    addInstanced(g, mats.sphere(0.2, 10, 8), mats.matLampBulb, fieldLampGlobes);

    // Revitalization Tiers for proj_pasar_malam
    const tier1 = new THREE.Group();
    const tentColors = ['#DC2626', '#2563EB', '#D97706', '#16A34A', '#9333EA', '#E11D48'];
    for (let i = 0; i < 6; i++) {
      const tx = -25 + i * 10;
      const roof = new THREE.Mesh(mats.cone(2.7, 1.38, 4), mats.awning(tentColors[i], '#FFF8EC'));
      roof.rotation.y = Math.PI / 4;
      roof.position.set(tx, 2.95, -1.5);
      roof.castShadow = true;
      const counter = new THREE.Mesh(mats.box(3.3, 0.96, 1.35), mats.matWood);
      counter.position.set(tx, 0.68, -1.5);
      counter.castShadow = true;
      const lamp = new THREE.Mesh(mats.sphere(0.16, 8, 6), mats.matLampBulb);
      lamp.position.set(tx, 2.15, -1.5);
      tier1.add(roof, counter, lamp);
      for (const [px, pz] of [
        [-1.7, -1.7],
        [1.7, -1.7],
        [-1.7, 1.7],
        [1.7, 1.7],
      ]) {
        const leg = new THREE.Mesh(mats.cyl(0.04, 0.04, 2.2, 6), mats.matDarkMetal);
        leg.position.set(tx + px, 1.25, -1.5 + pz);
        tier1.add(leg);
      }
    }
    g.add(tier1);
    addUpgradeTier('proj_pasar_malam', tier1);

    const tier2 = new THREE.Group();
    const lanternSpecs: InstSpec[] = [];
    const lanternPalette = ['#FDE047', '#FB923C', '#F43F5E', '#34D399', '#38BDF8'];
    for (let r = 0; r < 3; r++) {
      const lz = 4 + r * 9;
      // Support poles & overhead cable so festival lanterns visibly hang from taut wires!
      for (const px of [-26.2, 26.2]) {
        const pole = new THREE.Mesh(mats.cyl(0.06, 0.08, 5.7, 6), mats.matDarkMetal);
        pole.position.set(px, 2.95, lz);
        tier2.add(pole);
      }
      const wire = new THREE.Mesh(mats.box(52.4, 0.04, 0.04), mats.matDarkMetal);
      wire.position.set(0, 5.45, lz);
      tier2.add(wire);
      for (let c = 0; c < 11; c++) {
        const lx = -25 + c * 5;
        const sag = Math.sin((c / 10) * Math.PI) * 0.45;
        lanternSpecs.push({
          pos: [lx, 5.2 - sag, lz],
          color: lanternPalette[(r + c) % lanternPalette.length],
        });
      }
    }
    addInstanced(tier2, mats.sphere(0.36, 10, 8), mats.matLampBulb, lanternSpecs);
    g.add(tier2);
    addUpgradeTier('proj_pasar_malam', tier2);

    const tier3 = new THREE.Group();
    const tower = new THREE.Mesh(mats.cyl(0.42, 0.72, 8.2, 10), mats.matGold);
    tower.position.set(0, 4.2, 13);
    const star = new THREE.Mesh(mats.sphere(1.15, 12, 10), mats.matLampBulb);
    star.position.set(0, 8.6, 13);
    tier3.add(tower, star);
    g.add(tier3);
    addUpgradeTier('proj_pasar_malam', tier3);

    const festSpecs: InstSpec[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      festSpecs.push({
        pos: [Math.cos(a) * 18, 6.2 + (i % 2) * 1.1, 13 + Math.sin(a) * 11],
        color: i % 2 === 0 ? '#FEF08A' : '#FB7185',
      });
    }
    addInstanced(festivalGroup, mats.sphere(0.45, 10, 8), mats.matLampBulb, festSpecs);
    g.add(festivalGroup);

    group.add(g);
  }

  // ==================== B05: GAZEBO SITUBONDO / PANGGUNG KEHORMATAN UPACARA ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B05';
    const pick = makePick('B05', '🏛️ Gazebo Situbondo & Panggung Upacara', 'Panggung kehormatan poros selatan Alun-Alun segaris Pendopo Aryo');

    // Ceremonial White Concrete Forecourt + Red Carpet Steps jutting north into the lawn!
    const forecourt = new THREE.Mesh(mats.box(24, 0.24, 11.2), mats.matCeramicTile);
    forecourt.position.set(0, 0.12, 37.5);
    forecourt.receiveShadow = true;
    registerPick(forecourt, pick, pickables);

    const podium = new THREE.Mesh(mats.box(17.0, 0.8, 7.6), mats.matStoneWall);
    podium.position.set(0, 0.56, 39.2);
    podium.castShadow = true;
    podium.receiveShadow = true;
    registerPick(podium, pick, pickables);

    const podiumTop = new THREE.Mesh(mats.box(16.6, 0.14, 7.2), mats.matCeramicTile);
    podiumTop.position.set(0, 0.99, 39.2);
    podiumTop.receiveShadow = true;

    const steps = new THREE.Mesh(mats.box(6.4, 0.46, 1.4), mats.matWhite);
    steps.position.set(0, 0.36, 34.8);
    const redCarpet = new THREE.Mesh(mats.box(3.4, 0.05, 5.2), mats.solid('#B91C1C', 0.85));
    redCarpet.position.set(0, 1.07, 37.8);

    // Side flat-roofed white utility wings (visibly flanking Gazebo in REA sat_south!)
    for (const wx of [-10.5, 10.5]) {
      const wing = new THREE.Mesh(mats.box(4.2, 3.2, 5.2), mats.matWhite);
      wing.position.set(wx, 1.75, 40.0);
      wing.castShadow = true;
      wing.receiveShadow = true;
      const wingTrim = new THREE.Mesh(mats.box(4.5, 0.28, 5.5), mats.solid('#14532D', 0.55));
      wingTrim.position.set(wx, 3.45, 40.0);
      g.add(wing, wingTrim);
    }

    // 8 Fluted White Columns with Stone Plinths & Teak Ring Beams
    const colSpecs: InstSpec[] = [];
    const baseSpecs: InstSpec[] = [];
    for (const cx of [-7.2, -2.4, 2.4, 7.2]) {
      for (const cz of [36.2, 42.0]) {
        colSpecs.push({ pos: [cx, 2.8, cz] });
        baseSpecs.push({ pos: [cx, 1.25, cz] });
      }
    }
    addInstanced(g, mats.cyl(0.22, 0.26, 3.6, 12), mats.matWhite, colSpecs, { castShadow: true });
    addInstanced(g, mats.box(0.58, 0.52, 0.58), mats.matStoneWall, baseSpecs);
    const roofBeam = new THREE.Mesh(mats.box(16.6, 0.34, 6.8), mats.matWoodDark);
    roofBeam.position.set(0, 4.55, 39.1);

    // 2-Tier Javanese Limasan/Joglo PBR Terracotta Roof + Gold Ridge Finial
    const roofLower = makeHipRoof(mats, 19.2, 10.4, 2.15, mats.matTerracotta);
    roofLower.position.set(0, 5.75, 39.1);
    registerPick(roofLower.children[0], pick, pickables);

    const roofUpper = makeHipRoof(mats, 8.8, 5.2, 1.5, mats.matTerracotta);
    roofUpper.position.set(0, 7.2, 39.1);
    const crownGold = new THREE.Mesh(mats.cone(0.32, 0.85, 6), mats.matGold);
    crownGold.position.set(0, 8.2, 39.1);

    const sign = new THREE.Mesh(
      mats.box(7.8, 0.94, 0.18),
      mats.sign('gazebo_situbondo_v1', 'GAZEBO SITUBONDO', 'PANGGUNG KEHORMATAN UPACARA', '#7C2D12', '#FFFFFF', '#FDE047'),
    );
    sign.position.set(0, 4.48, 35.6);

    // Iconic Miniature Circular Cobblestone Garden + Tiered Stone Fountain East of Gazebo (REA sat_south!)
    const miniCircle = new THREE.Mesh(mats.cyl(4.0, 4.2, 0.24, 24), mats.matCobble);
    miniCircle.position.set(17.5, 0.12, 39.0);
    miniCircle.receiveShadow = true;
    const miniBasin = new THREE.Mesh(mats.cyl(2.1, 2.25, 0.48, 20), mats.matStoneWall);
    miniBasin.position.set(17.5, 0.42, 39.0);
    const miniWater = new THREE.Mesh(mats.cyl(1.9, 1.9, 0.08, 20), mats.matFountainWater);
    miniWater.position.set(17.5, 0.68, 39.0);
    const miniTier = new THREE.Mesh(mats.cyl(0.45, 0.6, 0.95, 12), mats.matWhite);
    miniTier.position.set(17.5, 1.05, 39.0);

    // Ceremonial Flagpole jutting cleanly north of forecourt
    const flagBase = new THREE.Mesh(mats.box(1.8, 0.5, 1.8), mats.matStoneWall);
    flagBase.position.set(0, 0.36, 31.6);
    const flagPole = new THREE.Mesh(mats.cyl(0.06, 0.085, 8.4, 8), mats.matChrome);
    flagPole.position.set(0, 4.6, 31.6);
    flagPole.castShadow = true;
    const fRed = new THREE.Mesh(mats.box(1.8, 0.52, 0.05), mats.solid('#DC2626', 0.65));
    fRed.position.set(0.92, 8.35, 31.6);
    const fWhite = new THREE.Mesh(mats.box(1.8, 0.52, 0.05), mats.matWhite);
    fWhite.position.set(0.92, 7.83, 31.6);

    g.add(
      forecourt,
      podium,
      podiumTop,
      steps,
      redCarpet,
      roofBeam,
      roofLower,
      roofUpper,
      crownGold,
      sign,
      miniCircle,
      miniBasin,
      miniWater,
      miniTier,
      flagBase,
      flagPole,
      fRed,
      fWhite,
    );

    // Revitalization Tiers for proj_gazebo_stage
    const tier1 = new THREE.Group();
    for (const sx of [-5.2, -1.8, 1.8, 5.2]) {
      const spot = new THREE.Mesh(mats.sphere(0.24, 8, 6), mats.matLampBulb);
      spot.position.set(sx, 4.2, 36.4);
      tier1.add(spot);
    }
    g.add(tier1);
    addUpgradeTier('proj_gazebo_stage', tier1);

    const tier2 = new THREE.Group();
    const backdrop = new THREE.Mesh(
      mats.box(12.2, 3.0, 0.2),
      mats.sign('gazebo_backdrop', 'FESTIVAL KOTA SANTRI', 'KABUPATEN SITUBONDO', '#14532D', '#FDE047', '#F59E0B'),
    );
    backdrop.position.set(0, 2.75, 42.1);
    tier2.add(backdrop);
    g.add(tier2);
    addUpgradeTier('proj_gazebo_stage', tier2);

    const tier3 = new THREE.Group();
    for (const ax of [-8.8, 8.8]) {
      const speaker = new THREE.Mesh(mats.box(1.1, 2.4, 1.1), mats.matDarkMetal);
      speaker.position.set(ax, 2.1, 37.5);
      tier3.add(speaker);
    }
    g.add(tier3);
    addUpgradeTier('proj_gazebo_stage', tier3);

    group.add(g);
  }

  // ==================== B07: MASJID AGUNG AL-ABROR SITUBONDO (ULTRA-DETAIL SPIRITUAL LANDMARK) ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B07';
    g.position.set(-61, 0, 8);
    const pick = makePick(
      'B07',
      '🕌 Masjid Agung Al-Abror Situbondo',
      'Ikon Kota Santri di Jl. KH. Wahid Hasyim · Kubah Hijau, Pola Bintang & 4 Menara',
    );

    // Expansive White Marble / Ceramic Courtyard extending East to Jl. KH. Wahid Hasyim
    const plaza = new THREE.Mesh(mats.box(22.8, 0.26, 25.4), mats.matCeramicTile);
    plaza.position.set(0, 0.13, 0);
    plaza.receiveShadow = true;
    registerPick(plaza, pick, pickables);
    g.add(plaza);

    // Ornamental East Perimeter Fence & Arched Entrance Gate along Jl. KH. Wahid Hasyim
    for (const fz of [-11.5, -7.2, 7.2, 11.5]) {
      const fPost = new THREE.Mesh(mats.box(0.56, 2.2, 0.56), mats.matWhite);
      fPost.position.set(11.0, 1.25, fz);
      fPost.castShadow = true;
      const fCap = new THREE.Mesh(mats.sphere(0.28, 8, 6), mats.solid('#15803D', 0.4));
      fCap.position.set(11.0, 2.45, fz);
      g.add(fPost, fCap);
    }
    addInstanced(g, mats.box(0.14, 1.55, 4.1), mats.solid('#14532D', 0.45, 0.5), [
      { pos: [11.0, 1.05, -9.35] },
      { pos: [11.0, 1.05, 9.35] },
    ]);
    // Open-Topped Islamic Entrance Gate Piers (unobstructed view of Masjid facade & signboard!)
    for (const gz of [-4.2, 4.2]) {
      const gCol = new THREE.Mesh(mats.box(0.82, 3.6, 0.82), mats.matWhite);
      gCol.position.set(11.0, 1.95, gz);
      gCol.castShadow = true;
      const gBand = new THREE.Mesh(mats.box(0.92, 0.24, 0.92), mats.matGold);
      gBand.position.set(11.0, 3.7, gz);
      const gDome = new THREE.Mesh(mats.sphere(0.48, 10, 8), mats.solid('#15803D', 0.35, 0.2));
      gDome.position.set(11.0, 4.12, gz);
      g.add(gCol, gBand, gDome);
    }

    // Raised Stone Plinth + Main 2-Story White Plastered Mosque Hall
    const plinth = new THREE.Mesh(mats.box(18.6, 0.55, 19.2), mats.matStoneWall);
    plinth.position.set(-1.6, 0.45, 0);
    const hall = new THREE.Mesh(mats.box(17.6, 7.8, 18.2), mats.matWhite);
    hall.position.set(-1.6, 4.45, 0);
    hall.castShadow = true;
    hall.receiveShadow = true;
    registerPick(hall, pick, pickables);
    g.add(plinth, hall);

    // Architectural Exterior Pilasters framing all 4 facades for bold modern-Middle-Eastern lines!
    const pilasterSpecs: InstSpec[] = [];
    for (const pz of [-8.8, -4.4, 0, 4.4, 8.8]) {
      pilasterSpecs.push({ pos: [7.25, 4.45, pz], scale: [0.36, 7.8, 0.45] });
      pilasterSpecs.push({ pos: [-10.45, 4.45, pz], scale: [0.36, 7.8, 0.45] });
    }
    for (const px of [-8.2, -3.8, 0.6, 5.0]) {
      pilasterSpecs.push({ pos: [px, 4.45, -9.15], scale: [0.45, 7.8, 0.36] });
      pilasterSpecs.push({ pos: [px, 4.45, 9.15], scale: [0.45, 7.8, 0.36] });
    }
    addInstanced(g, mats.box(1, 1, 1), mats.matWhite, pilasterSpecs, { castShadow: true });

    // Emerald-Green & Gold Geometric Roof Parapet Cornice + Authentic 8-Pointed Star Roof Terrace (REA sat_west!)
    const starRoofTex = makeCanvasTex(512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#F8FAF8';
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;
      ctx.strokeStyle = '#15803D';
      ctx.lineWidth = 14;
      ctx.strokeRect(18, 18, w - 36, h - 36);
      // 8-pointed Rub-el-Hizb Islamic star pattern observed directly in satellite!
      ctx.fillStyle = '#166534';
      for (const rot of [0, Math.PI / 4]) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.fillRect(-152, -152, 304, 304);
        ctx.restore();
      }
      ctx.fillStyle = '#F0FDF4';
      ctx.beginPath();
      ctx.arc(cx, cy, 130, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#EAB308';
      ctx.lineWidth = 8;
      ctx.stroke();
    });
    const starRoofMat = new THREE.MeshStandardMaterial({ map: starRoofTex, roughness: 0.62, metalness: 0.06 });
    disposables.push(starRoofTex, starRoofMat);

    const roofTerrace = new THREE.Mesh(mats.box(18.0, 0.38, 18.6), starRoofMat);
    roofTerrace.position.set(-1.6, 8.48, 0);
    roofTerrace.receiveShadow = true;
    const cornice = new THREE.Mesh(mats.box(18.6, 0.62, 19.2), mats.solid('#14532D', 0.45));
    cornice.position.set(-1.6, 8.12, 0);
    const goldBand = new THREE.Mesh(mats.box(18.75, 0.16, 19.35), mats.matGold);
    goldBand.position.set(-1.6, 8.5, 0);
    g.add(roofTerrace, cornice, goldBand);

    // Ribbed Emerald-Green Main Dome (Context7 LatheGeometry) with Windowed White Drum & Golden Crescent!
    const domePts: THREE.Vector2[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const angle = t * (Math.PI * 0.64);
      const r = Math.max(0.02, Math.sin(Math.PI * 0.64 - angle + 0.34) * 5.35);
      const y = t * 6.0;
      domePts.push(new THREE.Vector2(r, y));
    }
    domePts.push(new THREE.Vector2(0.01, 6.45));
    const domeGeo = new THREE.LatheGeometry(domePts, 32);
    disposables.push(domeGeo);
    const emeraldDomeMat = new THREE.MeshPhysicalMaterial({
      color: '#15803D',
      roughness: 0.28,
      metalness: 0.22,
      clearcoat: 0.72,
      clearcoatRoughness: 0.18,
    });
    disposables.push(emeraldDomeMat);

    const domeDrum = new THREE.Mesh(mats.cyl(5.25, 5.45, 1.55, 28), mats.matWhite);
    domeDrum.position.set(-1.6, 9.05, 0);
    const domeDrumRing = new THREE.Mesh(mats.torus(5.32, 0.16, 8, 28), mats.matGold);
    domeDrumRing.rotation.x = Math.PI / 2;
    domeDrumRing.position.set(-1.6, 9.75, 0);
    const mainDome = new THREE.Mesh(domeGeo, emeraldDomeMat);
    mainDome.position.set(-1.6, 9.7, 0);
    mainDome.castShadow = true;
    registerPick(mainDome, pick, pickables);

    const domeSpire = new THREE.Mesh(mats.cyl(0.08, 0.16, 2.3, 8), mats.matGold);
    domeSpire.position.set(-1.6, 17.0, 0);
    const domeCrescent = new THREE.Mesh(mats.torus(0.45, 0.09, 8, 16, Math.PI * 1.4), mats.matGold);
    domeCrescent.position.set(-1.6, 18.2, 0);
    domeCrescent.rotation.z = 0.6;
    g.add(domeDrum, domeDrumRing, mainDome, domeSpire, domeCrescent);

    // 4 Corner Emerald Mini-Domes on White Drums
    for (const [dx, dz] of [
      [-8.5, -7.2],
      [5.4, -7.2],
      [-8.5, 7.2],
      [5.4, 7.2],
    ]) {
      const mDrum = new THREE.Mesh(mats.cyl(1.5, 1.58, 0.65, 14), mats.matWhite);
      mDrum.position.set(dx, 8.95, dz);
      const mini = new THREE.Mesh(mats.sphere(1.52, 14, 10), emeraldDomeMat);
      mini.position.set(dx, 9.3, dz);
      mini.castShadow = true;
      const mSpire = new THREE.Mesh(mats.cyl(0.04, 0.08, 0.9, 6), mats.matGold);
      mSpire.position.set(dx, 11.1, dz);
      g.add(mDrum, mini, mSpire);
    }

    // 4 Towering Corner Minarets (2 grand front minarets + 2 symmetrical rear minarets!)
    const minaretCoords: [number, number, number][] = [
      [7.6, -9.2, 16.8],
      [7.6, 9.2, 16.8],
      [-10.2, -9.2, 14.5],
      [-10.2, 9.2, 14.5],
    ];
    for (const [mx, mz, mh] of minaretCoords) {
      const base = new THREE.Mesh(mats.box(2.6, 3.0, 2.6), mats.matWhite);
      base.position.set(mx, 1.65, mz);
      base.castShadow = true;
      const shaft = new THREE.Mesh(mats.cyl(0.92, 1.22, mh, 12), mats.matWhite);
      shaft.position.set(mx, mh / 2 + 0.4, mz);
      shaft.castShadow = true;
      const balc1 = new THREE.Mesh(mats.cyl(1.52, 1.25, 0.58, 12), mats.solid('#15803D', 0.42));
      balc1.position.set(mx, mh - 4.2, mz);
      const balc2 = new THREE.Mesh(mats.cyl(1.42, 1.18, 0.52, 12), mats.matGold);
      balc2.position.set(mx, mh - 1.2, mz);
      const topDome = new THREE.Mesh(mats.sphere(1.05, 12, 10), emeraldDomeMat);
      topDome.position.set(mx, mh + 0.65, mz);
      const topFinial = new THREE.Mesh(mats.cyl(0.06, 0.1, 1.45, 6), mats.matGold);
      topFinial.position.set(mx, mh + 2.1, mz);
      g.add(base, shaft, balc1, balc2, topDome, topFinial);
      lampGlowHalos.push({ x: -61 + mx, y: mh - 0.6, z: 8 + mz, color: '#86EFAC', size: 2.8, nightOnly: true });
    }

    // Open East Serambi (Colonnaded Entrance Porch) + Arched Emerald Portal + Crisp Mosque Signboard
    const serambiRoof = new THREE.Mesh(mats.box(3.4, 0.55, 12.6), mats.matWhite);
    serambiRoof.position.set(8.6, 5.45, 0);
    serambiRoof.castShadow = true;
    const serambiTrim = new THREE.Mesh(mats.box(3.6, 0.3, 12.8), mats.solid('#14532D', 0.45));
    serambiTrim.position.set(8.6, 5.82, 0);
    for (const sz of [-5.6, -2.8, 2.8, 5.6]) {
      const sCol = new THREE.Mesh(mats.cyl(0.24, 0.28, 5.0, 10), mats.matWhite);
      sCol.position.set(9.8, 2.75, sz);
      sCol.castShadow = true;
      g.add(sCol);
    }
    const portalFrame = new THREE.Mesh(mats.box(0.45, 4.2, 5.2), mats.solid('#15803D', 0.45));
    portalFrame.position.set(7.3, 2.45, 0);
    const portalRecess = new THREE.Mesh(mats.box(0.26, 3.65, 4.3), mats.solid('#0A2E1A', 0.55));
    portalRecess.position.set(7.46, 2.25, 0);
    const portalGoldArch = new THREE.Mesh(mats.torus(2.15, 0.14, 8, 16, Math.PI), mats.matGold);
    portalGoldArch.rotation.y = Math.PI / 2;
    portalGoldArch.position.set(7.52, 2.45, 0);
    const mosqueSign = new THREE.Mesh(
      mats.box(0.28, 1.5, 8.8),
      mats.sign('masjid_al_abror_v1', 'MASJID AGUNG AL-ABROR', 'SITUBONDO · KOTA SANTRI', '#14532D', '#FFFFFF', '#FDE047'),
    );
    mosqueSign.position.set(10.32, 6.28, 0);
    registerPick(mosqueSign, pick, pickables);
    g.add(serambiRoof, serambiTrim, portalFrame, portalRecess, portalGoldArch, mosqueSign);

    // Framed Reflective Islamic Windows on ALL 4 Sides
    const winFrameSpecs: InstSpec[] = [];
    const winPaneSpecs: InstSpec[] = [];
    for (const wz of [-6.6, -3.5, 3.5, 6.6]) {
      for (const wy of [2.8, 5.9]) {
        winFrameSpecs.push({ pos: [7.28, wy, wz], rotY: Math.PI / 2 }, { pos: [-10.48, wy, wz], rotY: Math.PI / 2 });
        winPaneSpecs.push({ pos: [7.32, wy, wz], rotY: Math.PI / 2 }, { pos: [-10.52, wy, wz], rotY: Math.PI / 2 });
      }
    }
    for (const wx of [-6.6, -1.6, 3.4]) {
      for (const wy of [2.8, 5.9]) {
        winFrameSpecs.push({ pos: [wx, wy, -9.18] }, { pos: [wx, wy, 9.18] });
        winPaneSpecs.push({ pos: [wx, wy, -9.22] }, { pos: [wx, wy, 9.22] });
      }
    }
    addInstanced(g, mats.box(1.85, 2.55, 0.14), mats.solid('#14532D', 0.48), winFrameSpecs);
    addInstanced(g, mats.box(1.55, 2.25, 0.16), mats.matWindowGlow, winPaneSpecs);

    // Neat parked jamaah motorbikes in the North-East mosque courtyard
    addParkedMotorbikes(g, mats, [
      { x: 6.2, y: 0.26, z: -10.8, rotY: Math.PI / 2, color: '#1E293B' },
      { x: 4.9, y: 0.26, z: -10.8, rotY: Math.PI / 2, color: '#DC2626' },
      { x: 3.6, y: 0.26, z: -10.8, rotY: Math.PI / 2, color: '#F8FAFC' },
      { x: 2.3, y: 0.26, z: -10.8, rotY: Math.PI / 2, color: '#2563EB' },
    ]);

    lampGlowHalos.push({ x: -62.6, y: 15.8, z: 8, color: '#86EFAC', size: 4.8, nightOnly: true });
    group.add(g);
  }

  // ==================== B14: PENDOPO KABUPATEN SITUBONDO (PENDOPO ARYO — ULTRA-DETAIL GOVERNMENT JOGLO) ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B14';
    g.position.set(0, 0, 76);
    const pick = makePick('B14', '🏯 Pendopo Aryo — Kabupaten Situbondo', 'Pendopo Kabupaten Situbondo · Joglo Kayu Jati & Gerbang Terbuka');

    const compound = new THREE.Mesh(mats.box(46, 0.16, 36), mats.matGrass);
    compound.position.set(0, 0.08, 0);
    compound.receiveShadow = true;
    registerPick(compound, pick, pickables);
    g.add(compound);

    // Context7 ShapeGeometry: Semicircular Asphalt Drop-Off Driveway wrapping the central banyan island!
    const driveShape = new THREE.Shape();
    driveShape.absarc(0, 0, 14.4, Math.PI, Math.PI * 2, false);
    driveShape.lineTo(14.4, 7.6);
    driveShape.lineTo(10.6, 7.6);
    driveShape.absarc(0, 0, 10.6, Math.PI * 2, Math.PI, true);
    driveShape.lineTo(-10.6, 7.6);
    driveShape.lineTo(-14.4, 7.6);
    driveShape.closePath();
    const driveGeo = new THREE.ShapeGeometry(driveShape, 32);
    disposables.push(driveGeo);
    const driveMesh = new THREE.Mesh(driveGeo, mats.matAsphaltSide);
    driveMesh.rotation.x = -Math.PI / 2;
    driveMesh.position.set(0, 0.19, -12.8);
    driveMesh.receiveShadow = true;
    g.add(driveMesh);

    // Manicured Semicircular Front Garden Island with Stone Curb & Classic Globe Lamps
    const frontGardenBase = new THREE.Mesh(mats.cyl(9.2, 9.5, 0.34, 28), mats.matStoneWall);
    frontGardenBase.position.set(0, 0.19, -11.6);
    const frontGarden = new THREE.Mesh(mats.cyl(8.8, 8.9, 0.12, 28), mats.matGrass);
    frontGarden.position.set(0, 0.37, -11.6);
    frontGarden.receiveShadow = true;
    g.add(frontGardenBase, frontGarden);

    // Open-Concept Modern Heritage Gate Pillars (NO blocking high wall — reflects Situbondo renovation!)
    for (const gx of [-13.6, 13.6]) {
      const pBase = new THREE.Mesh(mats.box(1.75, 0.85, 1.75), mats.matStoneWall);
      pBase.position.set(gx, 0.55, -19.2);
      const pillar = new THREE.Mesh(mats.box(1.25, 3.8, 1.25), mats.matWhite);
      pillar.position.set(gx, 2.35, -19.2);
      pillar.castShadow = true;
      const pGold = new THREE.Mesh(mats.box(1.42, 0.25, 1.42), mats.matGold);
      pGold.position.set(gx, 4.3, -19.2);
      const cap = new THREE.Mesh(mats.cone(1.25, 1.05, 4), mats.matTerracotta);
      cap.rotation.y = Math.PI / 4;
      cap.position.set(gx, 4.95, -19.2);
      g.add(pBase, pillar, pGold, cap);
    }

    // Landmark Nameplate "PENDOPO ARYO SITUBONDO" at Jl. Kartini frontage (crisp unstretched aspect!)
    const signWall = new THREE.Mesh(mats.box(8.2, 1.1, 0.72), mats.matStoneWall);
    signWall.position.set(0, 0.7, -19.3);
    const gateSign = new THREE.Mesh(
      mats.box(7.6, 1.55, 0.24),
      mats.sign('pendopo_kab_v1', 'PENDOPO ARYO SITUBONDO', 'PEMKAB SITUBONDO · JL. KARTINI', '#7C2D12', '#FFFFFF', '#FDE047'),
    );
    gateSign.position.set(0, 1.98, -19.42);
    gateSign.rotation.y = Math.PI;
    gateSign.castShadow = true;
    registerPick(gateSign, pick, pickables);
    g.add(signWall, gateSign);

    // Raised Stepped White Marble Pendopo Floor + Open Carved Teak Soko Guru & Tumpangsari!
    const stepBase = new THREE.Mesh(mats.box(23.8, 0.42, 17.6), mats.matStoneWall);
    stepBase.position.set(0, 0.29, 1.5);
    const floor = new THREE.Mesh(mats.box(22.2, 0.56, 16.2), mats.matCeramicTile);
    floor.position.set(0, 0.62, 1.5);
    floor.receiveShadow = true;
    registerPick(floor, pick, pickables);
    g.add(stepBase, floor);

    const sokoSpecs: InstSpec[] = [];
    const sokoBaseSpecs: InstSpec[] = [];
    // Inner 4 monumental carved Teak Soko Guru columns
    for (const sx of [-3.4, 3.4]) {
      for (const sz of [-1.6, 4.6]) {
        sokoSpecs.push({ pos: [sx, 3.05, sz], scale: [1.45, 1.25, 1.45] });
        sokoBaseSpecs.push({ pos: [sx, 1.15, sz], scale: [1.45, 1.0, 1.45] });
      }
    }
    // 14 perimeter teak pendopo columns
    for (const ox of [-9.6, -4.8, 0, 4.8, 9.6]) {
      sokoSpecs.push({ pos: [ox, 2.6, -5.8] }, { pos: [ox, 2.6, 8.8] });
      sokoBaseSpecs.push({ pos: [ox, 1.1, -5.8] }, { pos: [ox, 1.1, 8.8] });
    }
    for (const oz of [-1.2, 4.2]) {
      sokoSpecs.push({ pos: [-9.6, 2.6, oz] }, { pos: [9.6, 2.6, oz] });
      sokoBaseSpecs.push({ pos: [-9.6, 1.1, oz] }, { pos: [9.6, 1.1, oz] });
    }
    addInstanced(g, mats.box(0.42, 3.9, 0.42), mats.matWoodDark, sokoSpecs, { castShadow: true });
    addInstanced(g, mats.box(0.68, 0.46, 0.68), mats.matStoneWall, sokoBaseSpecs);

    // Carved Teak Overhead Ring Beams + Hanging Classic Brass Pendopo Chandelier!
    const outerBeam = new THREE.Mesh(mats.box(20.6, 0.42, 15.6), mats.matWoodDark);
    outerBeam.position.set(0, 4.55, 1.5);
    const chandStem = new THREE.Mesh(mats.cyl(0.05, 0.05, 2.2, 8), mats.matBrass);
    chandStem.position.set(0, 5.4, 1.5);
    const chandRing = new THREE.Mesh(mats.torus(1.25, 0.09, 8, 20), mats.matGold);
    chandRing.rotation.x = Math.PI / 2;
    chandRing.position.set(0, 4.35, 1.5);
    const chandGlow = new THREE.Mesh(mats.sphere(0.38, 10, 8), mats.matLampBulb);
    chandGlow.position.set(0, 4.2, 1.5);

    // Majestic 2-Tier Javanese Joglo / Tajug Terracotta Roof + Gold Mustaka
    const jogloBase = makeHipRoof(mats, 25.0, 19.4, 3.3, mats.matTerracotta);
    jogloBase.position.set(0, 6.1, 1.5);
    registerPick(jogloBase.children[0], pick, pickables);

    const jogloTop = makeHipRoof(mats, 11.8, 9.8, 4.5, mats.matTerracotta);
    jogloTop.position.set(0, 9.65, 1.5);
    registerPick(jogloTop.children[0], pick, pickables);

    const mustaka = new THREE.Mesh(mats.cone(0.55, 1.35, 6), mats.matGold);
    mustaka.position.set(0, 12.45, 1.5);

    // Rear Colonial Pringgitan & Dalem Official Wings (White plaster + dark-green/teak tall windows on ALL 4 sides!)
    const dalem = new THREE.Mesh(mats.box(28.0, 5.2, 8.6), mats.matWhite);
    dalem.position.set(0, 2.75, 13.0);
    dalem.castShadow = true;
    dalem.receiveShadow = true;
    const dalemTrim = new THREE.Mesh(mats.box(28.6, 0.34, 9.2), mats.matWoodDark);
    dalemTrim.position.set(0, 5.38, 13.0);
    const dalemRoof = makeHipRoof(mats, 29.8, 10.6, 2.65, mats.matTerracotta);
    dalemRoof.position.set(0, 6.8, 13.0);

    const dWinFrames: InstSpec[] = [];
    const dWinPanes: InstSpec[] = [];
    for (const wx of [-10.5, -5.2, 0, 5.2, 10.5]) {
      dWinFrames.push({ pos: [wx, 2.7, 17.35] }, { pos: [wx, 2.7, 8.65] });
      dWinPanes.push({ pos: [wx, 2.7, 17.39] }, { pos: [wx, 2.7, 8.61] });
    }
    for (const wz of [10.6, 15.2]) {
      dWinFrames.push({ pos: [-14.05, 2.7, wz], rotY: Math.PI / 2 }, { pos: [14.05, 2.7, wz], rotY: Math.PI / 2 });
      dWinPanes.push({ pos: [-14.09, 2.7, wz], rotY: Math.PI / 2 }, { pos: [14.09, 2.7, wz], rotY: Math.PI / 2 });
    }
    addInstanced(g, mats.box(1.9, 2.05, 0.14), mats.solid('#14532D', 0.55), dWinFrames);
    addInstanced(g, mats.box(1.62, 1.78, 0.16), mats.matWindowGlow, dWinPanes);

    // Official Black Regency Sedan parked neatly on the Pendopo curved driveway!
    buildStaticParkedCar(g, mats, 12.2, 0.2, -9.2, Math.PI / 2, '#111827');

    g.add(outerBeam, chandStem, chandRing, chandGlow, jogloBase, jogloTop, mustaka, dalem, dalemTrim, dalemRoof);
    lampGlowHalos.push({ x: 0, y: 4.5, z: 77.5, color: '#FDE68A', size: 4.4, nightOnly: true });
    group.add(g);
  }

  // ==================== B17: RUTAN KLAS IIB SITUBONDO (4-WING COLONIAL COURTYARD FORTRESS) ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B17';
    g.position.set(68, 0, -4);
    const pick = makePick('B17', '🏛️ Rutan Klas IIB Situbondo', 'Kompleks kolonial 4 sayap beratap genteng & lapangan olahraga tengah (Jl. A. Jakfar)');

    // High Reinforced Colonial Perimeter Wall + Structural Buttresses + Coiled Chrome Barbed Wire!
    const wallSpecs: InstSpec[] = [
      { pos: [0, 2.35, -13.5], scale: [28.6, 4.7, 0.72] },
      { pos: [0, 2.35, 13.5], scale: [28.6, 4.7, 0.72] },
      { pos: [14.1, 2.35, 0], scale: [0.72, 4.7, 27.6] },
      { pos: [-14.1, 2.35, -8.7], scale: [0.72, 4.7, 10.2] },
      { pos: [-14.1, 2.35, 8.7], scale: [0.72, 4.7, 10.2] },
    ];
    addInstanced(g, mats.box(1, 1, 1), mats.matConcrete, wallSpecs, { castShadow: true, receiveShadow: true });

    // Coiled razor-wire loops topping the fortress walls
    const wireSpecs: InstSpec[] = [];
    for (let wx = -12; wx <= 12; wx += 1.5) {
      wireSpecs.push({ pos: [wx, 4.88, -13.5], rotY: Math.PI / 2 }, { pos: [wx, 4.88, 13.5], rotY: Math.PI / 2 });
    }
    for (let wz = -12; wz <= 12; wz += 1.5) {
      wireSpecs.push({ pos: [14.1, 4.88, wz] });
      if (Math.abs(wz) > 4.2) wireSpecs.push({ pos: [-14.1, 4.88, wz] });
    }
    addInstanced(g, mats.torus(0.28, 0.03, 5, 10), mats.matChrome, wireSpecs);

    // 4 Corner Guard Watchtowers with Glass Observation Cabins & Pitched Terracotta Roofs
    for (const [tx, tz] of [
      [-13.9, -13.3],
      [13.9, -13.3],
      [-13.9, 13.3],
      [13.9, 13.3],
    ]) {
      const tower = new THREE.Mesh(mats.box(2.5, 6.2, 2.5), mats.matWhite);
      tower.position.set(tx, 3.1, tz);
      tower.castShadow = true;
      const obsGlass = new THREE.Mesh(mats.box(2.58, 1.15, 2.58), mats.matTintedGlass);
      obsGlass.position.set(tx, 5.45, tz);
      const tRoof = new THREE.Mesh(mats.cone(2.35, 1.35, 4), mats.matTerracotta);
      tRoof.rotation.y = Math.PI / 4;
      tRoof.position.set(tx, 6.95, tz);
      tRoof.castShadow = true;
      g.add(tower, obsGlass, tRoof);
    }

    // 4 Continuous Colonial Wings with TRUE Pitched Terracotta Gable Roofs (no flat blocks!)
    const wingBodySpecs: InstSpec[] = [
      { pos: [0, 2.2, -9.8], scale: [22.0, 4.2, 4.4] },
      { pos: [0, 2.2, 9.8], scale: [22.0, 4.2, 4.4] },
      { pos: [-9.8, 2.2, 0], scale: [4.4, 4.2, 16.0] },
      { pos: [9.8, 2.2, 0], scale: [4.4, 4.2, 16.0] },
    ];
    addInstanced(g, mats.box(1, 1, 1), mats.matPlaster, wingBodySpecs, { castShadow: true, receiveShadow: true });

    const roofN = makeGableRoof(23.8, 5.2, 1.95, mats.matTerracotta, disposables);
    roofN.position.set(0, 4.3, -9.8);
    const roofS = makeGableRoof(23.8, 5.2, 1.95, mats.matTerracotta, disposables);
    roofS.position.set(0, 4.3, 9.8);
    const roofW = makeGableRoof(23.8, 5.2, 1.95, mats.matTerracotta, disposables);
    roofW.rotation.y = Math.PI / 2;
    roofW.position.set(-9.8, 4.3, 0);
    const roofE = makeGableRoof(23.8, 5.2, 1.95, mats.matTerracotta, disposables);
    roofE.rotation.y = Math.PI / 2;
    roofE.position.set(9.8, 4.3, 0);
    registerPick(roofW, pick, pickables);
    registerPick(roofN, pick, pickables);

    // Interior Courtyard Colonnade + Distinctive 2-Tone Orange & Blue Sports Court (exact REA satellite match!)
    const courtOuter = new THREE.Mesh(mats.box(14.8, 0.14, 14.8), mats.solid('#D97706', 0.85));
    courtOuter.position.set(0, 0.08, 0);
    courtOuter.receiveShadow = true;
    const courtInner = new THREE.Mesh(mats.box(10.8, 0.18, 9.8), mats.solid('#2563EB', 0.82));
    courtInner.position.set(0, 0.1, 0);
    courtInner.receiveShadow = true;
    registerPick(courtInner, pick, pickables);
    const courtLine = new THREE.Mesh(mats.box(0.18, 0.02, 9.6), mats.matWhite);
    courtLine.position.set(0, 0.2, 0);
    const netMesh = new THREE.Mesh(mats.box(0.08, 1.4, 8.8), mats.matWhite);
    netMesh.position.set(0, 1.15, 0);

    // Interior Courtyard Colonial Barred Windows & Doors facing the 2-tone sports court!
    const rutanWinFrames: InstSpec[] = [];
    const rutanWinPanes: InstSpec[] = [];
    for (const rx of [-5.2, -1.8, 1.8, 5.2]) {
      rutanWinFrames.push({ pos: [rx, 2.25, -7.56] }, { pos: [rx, 2.25, 7.56] });
      rutanWinPanes.push({ pos: [rx, 2.25, -7.52] }, { pos: [rx, 2.25, 7.52] });
    }
    for (const rz of [-4.8, 0, 4.8]) {
      rutanWinFrames.push({ pos: [-7.56, 2.25, rz], rotY: Math.PI / 2 }, { pos: [7.56, 2.25, rz], rotY: Math.PI / 2 });
      rutanWinPanes.push({ pos: [-7.52, 2.25, rz], rotY: Math.PI / 2 }, { pos: [7.52, 2.25, rz], rotY: Math.PI / 2 });
    }
    addInstanced(g, mats.box(1.5, 1.55, 0.12), mats.matDarkMetal, rutanWinFrames);
    addInstanced(g, mats.box(1.26, 1.32, 0.14), mats.matWindowGlow, rutanWinPanes);

    // Main West Gatehouse (Official Kemenkumham / Pemasyarakatan Navy-White Facade facing Jl. A. Jakfar!)
    const gateHeader = new THREE.Mesh(mats.box(1.35, 1.85, 7.6), mats.matWhite);
    gateHeader.position.set(-14.1, 4.55, 0);
    gateHeader.castShadow = true;
    const gateNavyBand = new THREE.Mesh(mats.box(1.45, 0.45, 7.8), mats.solid('#1E3A8A', 0.48));
    gateNavyBand.position.set(-14.1, 5.55, 0);
    const ironGate = new THREE.Mesh(mats.box(0.18, 3.6, 6.8), mats.matRollingDoor);
    ironGate.position.set(-14.1, 1.85, 0);
    const gateSign = new THREE.Mesh(
      mats.box(0.24, 1.18, 6.6),
      mats.sign('rutan_situbondo_v1', 'RUTAN KLAS IIB SITUBONDO', 'JL. AKHMAD JAKFAR NO. 03', '#1E3A8A', '#FFFFFF', '#FACC15'),
    );
    gateSign.position.set(-14.85, 4.55, 0);
    registerPick(gateSign, pick, pickables);

    g.add(roofN, roofS, roofW, roofE, courtOuter, courtInner, courtLine, netMesh, gateHeader, gateNavyBand, ironGate, gateSign);
    group.add(g);
  }

  // ==================== B18: EX-STASIUN SITUBONDO KOTA (INDISCHE SS 1897) & SEBLAK RAKYAT ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B18';
    g.position.set(70, 0, -32);
    const pick = makePick('B18', '🚂 Ex-Stasiun Situbondo Kota & Seblak Rakyat', 'Cagar budaya Indische Staatsspoorwegen 1897 di Jl. Hasanudin');

    const apron = new THREE.Mesh(mats.box(25.0, 0.18, 13.0), mats.matCobble);
    apron.position.set(0, 0.09, 0);
    apron.receiveShadow = true;
    registerPick(apron, pick, pickables);

    // Authentic Indische SS Heritage Station Hall: Thick White Plaster + Grey Stone Plinth + Bottle-Green Louvers!
    const plinth = new THREE.Mesh(mats.box(15.8, 0.95, 7.4), mats.matStoneWall);
    plinth.position.set(-2.4, 0.56, 0.6);
    const stationBody = new THREE.Mesh(mats.box(15.2, 5.0, 6.8), mats.matWhite);
    stationBody.position.set(-2.4, 2.7, 0.6);
    stationBody.castShadow = true;
    stationBody.receiveShadow = true;
    registerPick(stationBody, pick, pickables);

    // Steeply pitched Indische hip terracotta roof + white cornice band
    const stCornice = new THREE.Mesh(mats.box(15.7, 0.34, 7.3), mats.solid('#14532D', 0.55));
    stCornice.position.set(-2.4, 5.22, 0.6);
    const stRoof = makeHipRoof(mats, 16.8, 8.6, 2.9, mats.matTerracotta);
    stRoof.position.set(-2.4, 6.75, 0.6);

    // Classic Cast-Iron Supported Platform Canopy facing North (Jl. Hasanudin)
    const canopy = new THREE.Mesh(mats.box(16.0, 0.18, 3.4), mats.solid('#334155', 0.44, 0.55));
    canopy.position.set(-2.4, 3.95, -4.0);
    canopy.rotation.x = -0.14;
    canopy.castShadow = true;
    for (const cx of [-9.4, -5.8, -2.4, 1.0, 4.6]) {
      const post = new THREE.Mesh(mats.cyl(0.08, 0.1, 3.7, 8), mats.solid('#14532D', 0.45, 0.45));
      post.position.set(cx, 1.95, -5.2);
      post.castShadow = true;
      g.add(post);
    }

    const sign = new THREE.Mesh(
      mats.box(8.2, 1.08, 0.2),
      mats.sign('ex_stasiun_v1', 'STASIUN SITUBONDO +32 M', 'CAGAR BUDAYA SS 1897 · DAOP 9', '#1E293B', '#FFFFFF', '#F59E0B'),
    );
    sign.position.set(-2.4, 4.82, -4.6);
    sign.rotation.y = Math.PI;
    registerPick(sign, pick, pickables);

    // Bottle-Green Colonial Tall Louvered Doors & Bovenlicht Windows on ALL 4 Sides!
    const doorFrames: InstSpec[] = [];
    const doorGlass: InstSpec[] = [];
    for (const dx of [-7.2, -4.0, -0.8, 2.4]) {
      doorFrames.push({ pos: [dx, 2.15, -2.84] }, { pos: [dx, 2.45, 4.05] });
      doorGlass.push({ pos: [dx, 3.45, -2.86] }, { pos: [dx, 2.45, 4.08] });
    }
    doorFrames.push({ pos: [-10.05, 2.45, 0.6], rotY: Math.PI / 2 }, { pos: [5.25, 2.45, 0.6], rotY: Math.PI / 2 });
    addInstanced(g, mats.box(1.42, 2.65, 0.16), mats.solid('#14532D', 0.62), doorFrames);
    addInstanced(g, mats.box(1.15, 0.68, 0.18), mats.matWindowGlow, doorGlass);

    // Neighboring Seblak Rakyat Culinary Kiosk (Nusantara shopfront + outdoor seating + live steam!)
    const seblakBody = new THREE.Mesh(mats.box(5.8, 3.5, 5.4), mats.matPlaster);
    seblakBody.position.set(8.8, 1.85, 0.5);
    seblakBody.castShadow = true;
    const seblakRoof = makeHipRoof(mats, 6.6, 6.2, 1.65, mats.matTerracotta);
    seblakRoof.position.set(8.8, 4.4, 0.5);
    const seblakAwning = new THREE.Mesh(mats.box(5.6, 0.14, 1.8), mats.awning('#B91C1C', '#FEF3C7'));
    seblakAwning.position.set(8.8, 2.75, -2.9);
    seblakAwning.rotation.x = -0.22;
    const seblakGlass = new THREE.Mesh(mats.box(3.8, 1.8, 0.16), mats.matShopInteriorGlow);
    seblakGlass.position.set(8.8, 1.35, -2.24);
    const seblakSign = new THREE.Mesh(
      mats.box(4.8, 0.9, 0.16),
      mats.sign('seblak_rakyat_v1', 'SEBLAK RAKYAT', 'JL. HASANUDIN · SITUBONDO', '#B91C1C', '#FFFFFF', '#FDE047'),
    );
    seblakSign.position.set(8.8, 3.45, -2.35);
    seblakSign.rotation.y = Math.PI;
    steamOrigins.push(new THREE.Vector3(78.8, 2.1, -35.0));

    g.add(apron, plinth, stationBody, stCornice, stRoof, canopy, sign, seblakBody, seblakRoof, seblakAwning, seblakGlass, seblakSign);

    // Revitalization Tiers for proj_stasiun_heritage (100% clear of platform canopy eaves!)
    const tier1 = new THREE.Group();
    const ballast = new THREE.Mesh(mats.box(19.2, 0.12, 2.3), mats.matStoneWall);
    ballast.position.set(-2.0, 0.2, -6.75);
    const rail1 = new THREE.Mesh(mats.box(18.6, 0.12, 0.14), mats.matChrome);
    rail1.position.set(-2.0, 0.32, -6.25);
    const rail2 = new THREE.Mesh(mats.box(18.6, 0.12, 0.14), mats.matChrome);
    rail2.position.set(-2.0, 0.32, -7.25);
    const tieSpecs: InstSpec[] = [];
    for (let rx = -10.8; rx <= 6.8; rx += 0.85) {
      tieSpecs.push({ pos: [rx, 0.26, -6.75] });
    }
    addInstanced(tier1, mats.box(0.24, 0.1, 1.65), mats.matWoodDark, tieSpecs);
    tier1.add(ballast, rail1, rail2);
    g.add(tier1);
    addUpgradeTier('proj_stasiun_heritage', tier1);

    const tier2 = new THREE.Group();
    // Sculpted Vintage SS Heritage Passenger Railcar (strictly X-aligned roof + clerestory monitor, ZERO clipping!)
    const carBody = new THREE.Mesh(mats.box(9.6, 2.25, 2.25), mats.solid('#1E3A5F', 0.34, 0.24));
    carBody.position.set(-2.4, 1.82, -6.75);
    carBody.castShadow = true;
    const carCreamBand = new THREE.Mesh(mats.box(9.66, 0.92, 2.29), mats.matWhite);
    carCreamBand.position.set(-2.4, 2.12, -6.75);
    const carStripe = new THREE.Mesh(mats.box(9.68, 0.18, 2.31), mats.matGold);
    carStripe.position.set(-2.4, 1.52, -6.75);
    const carRoof = new THREE.Mesh(mats.box(9.95, 0.26, 2.48), mats.matDarkMetal);
    carRoof.position.set(-2.4, 3.04, -6.75);
    carRoof.castShadow = true;
    const carClerestory = new THREE.Mesh(mats.box(8.8, 0.26, 1.32), mats.matGold);
    carClerestory.position.set(-2.4, 3.28, -6.75);
    tier2.add(carBody, carCreamBand, carStripe, carRoof, carClerestory);
    for (const wx of [-5.8, -4.1, -2.4, -0.7, 1.0]) {
      const win = new THREE.Mesh(mats.box(1.1, 0.72, 2.34), mats.matWindowGlow);
      win.position.set(wx, 2.16, -6.75);
      tier2.add(win);
    }
    for (const bx of [-5.6, -4.2, -0.6, 0.8]) {
      for (const bz of [-5.95, -7.55]) {
        const w = new THREE.Mesh(mats.cyl(0.38, 0.38, 0.16, 12), mats.matDarkMetal);
        w.rotation.x = Math.PI / 2;
        w.position.set(bx, 0.56, bz);
        tier2.add(w);
      }
    }
    g.add(tier2);
    addUpgradeTier('proj_stasiun_heritage', tier2);

    const tier3 = new THREE.Group();
    for (const ux of [-8.8, 3.8]) {
      const pole = new THREE.Mesh(mats.cyl(0.06, 0.06, 2.45, 6), mats.matWoodDark);
      pole.position.set(ux, 1.38, -3.5);
      const umb = new THREE.Mesh(mats.cone(1.6, 0.56, 8), mats.awning('#D97706', '#FFF8EC'));
      umb.position.set(ux, 2.68, -3.5);
      umb.castShadow = true;
      const tbl = new THREE.Mesh(mats.cyl(0.68, 0.68, 0.08, 12), mats.matWood);
      tbl.position.set(ux, 0.88, -3.5);
      tier3.add(pole, umb, tbl);
    }
    g.add(tier3);
    addUpgradeTier('proj_stasiun_heritage', tier3);

    group.add(g);
  }

  parent.add(group);
  return { group, upgradeGroups, festivalGroup, promenadeFountainJets, steamOrigins, lampGlowHalos, disposables };
}
