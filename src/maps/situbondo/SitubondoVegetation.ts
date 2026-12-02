import * as THREE from 'three';
import { addInstanced, type InstSpec, type MaterialLibrary } from '../../scene/materials';
import {
  buildTropicalPlanters,
  buildTropicalTreesInstanced,
  type TreeSpec,
} from '../../scene/world/BuildingBlueprints';

export interface PalmSpec {
  x: number;
  z: number;
  height?: number;
  seed?: number;
}

export interface BanyanSpec {
  x: number;
  z: number;
  scale?: number;
  seed?: number;
}

export interface HedgeSpec {
  x: number;
  z: number;
  length: number;
  rotY?: number;
  hasFlowers?: boolean;
}

/**
 * Builds realistic Royal / Bottle Palm Trees (Palem Raja — iconic along Jl. Achmad Yani median,
 * Masjid Agung Al-Abror courtyard, Pendopo Kabupaten & Alun-Alun Situbondo perimeter).
 * Uses alphaTest foliage cards arranged as arched radial fronds (zero cartoon spheres!).
 */
export function buildPalmTreesInstanced(
  parent: THREE.Object3D,
  mats: MaterialLibrary,
  palms: PalmSpec[],
) {
  const lowerTrunkSpecs: InstSpec[] = [];
  const upperTrunkSpecs: InstSpec[] = [];
  const crownshaftSpecs: InstSpec[] = [];
  const frondSpecs: InstSpec[] = [];
  const frondPalette = ['#3D823A', '#4F9444', '#2F6E32', '#5FA04A'];

  for (let i = 0; i < palms.length; i++) {
    const p = palms[i];
    const h = p.height ?? 6.2;
    const seed = p.seed ?? i * 2.13;
    const leanX = Math.cos(seed) * 0.16;
    const leanZ = Math.sin(seed) * 0.16;

    // Tapered ringed lower trunk
    lowerTrunkSpecs.push({
      pos: [p.x, h * 0.28, p.z],
      scale: [1, h * 0.56, 1],
      rotY: seed,
      rotZ: leanX * 0.25,
      rotX: leanZ * 0.25,
    });
    // Slimmer upper trunk
    upperTrunkSpecs.push({
      pos: [p.x + leanX * 0.55, h * 0.72, p.z + leanZ * 0.55],
      scale: [0.76, h * 0.42, 0.76],
      rotY: seed,
    });
    // Green tropical crownshaft right below fronds
    const topX = p.x + leanX * 0.75;
    const topZ = p.z + leanZ * 0.75;
    crownshaftSpecs.push({
      pos: [topX, h * 0.94, topZ],
      scale: [1, 1, 1],
      rotY: seed,
    });

    // 8 arching radial palm fronds + 3 upper crown shoots
    for (let f = 0; f < 8; f++) {
      const a = seed + (f / 8) * Math.PI * 2;
      const r = 1.25;
      frondSpecs.push({
        pos: [topX + Math.cos(a) * r, h + 0.18, topZ + Math.sin(a) * r],
        scale: [2.45, 0.92, 1.0],
        rotY: -a,
        rotZ: -0.42,
        rotX: 0.32,
        color: frondPalette[(i + f) % frondPalette.length],
      });
    }
    for (let u = 0; u < 4; u++) {
      const a = seed + 0.4 + (u / 4) * Math.PI * 2;
      frondSpecs.push({
        pos: [topX + Math.cos(a) * 0.65, h + 0.78, topZ + Math.sin(a) * 0.65],
        scale: [1.65, 0.85, 1.0],
        rotY: -a,
        rotZ: 0.52,
        rotX: -0.22,
        color: frondPalette[(i + u + 1) % frondPalette.length],
      });
    }
  }

  addInstanced(parent, mats.cyl(0.2, 0.32, 1.0, 8), mats.matTrunk, lowerTrunkSpecs, {
    castShadow: true,
    receiveShadow: true,
  });
  addInstanced(parent, mats.cyl(0.15, 0.21, 1.0, 8), mats.matTrunk, upperTrunkSpecs, {
    castShadow: true,
  });
  addInstanced(parent, mats.cyl(0.17, 0.19, 1.15, 8), mats.solid('#2F6B36', 0.72), crownshaftSpecs, {
    castShadow: true,
  });
  addInstanced(parent, mats.plane(1.15, 1.15), mats.matFoliage, frondSpecs, {
    castShadow: true,
    receiveShadow: true,
  });
}

/**
 * Builds monumental Javanese Alun-Alun Banyan Trees (Pohon Beringin Rindang) with flared trunks,
 * hanging aerial prop roots, 5 wide-spreading limbs, and layered dappled alphaTest canopies!
 */
export function buildBanyanTreesInstanced(
  parent: THREE.Object3D,
  mats: MaterialLibrary,
  banyans: BanyanSpec[],
) {
  const trunkSpecs: InstSpec[] = [];
  const rootSpecs: InstSpec[] = [];
  const branchSpecs: InstSpec[] = [];
  const leafSpecs: InstSpec[] = [];
  const canopyPalette = ['#2F6B30', '#3E7F3B', '#4A8E42', '#265A2B', '#579C4A'];

  for (let i = 0; i < banyans.length; i++) {
    const b = banyans[i];
    const s = b.scale ?? 1.25;
    const seed = b.seed ?? i * 3.17;

    // Wide fluted main banyan trunk
    trunkSpecs.push({
      pos: [b.x, 1.75 * s, b.z],
      scale: [1.35 * s, 1.15 * s, 1.35 * s],
      rotY: seed,
    });

    // 5 buttress / hanging aerial roots around trunk
    for (let r = 0; r < 5; r++) {
      const a = seed + (r / 5) * Math.PI * 2;
      rootSpecs.push({
        pos: [b.x + Math.cos(a) * 0.78 * s, 1.35 * s, b.z + Math.sin(a) * 0.78 * s],
        scale: [0.24 * s, 0.92 * s, 0.24 * s],
        rotY: a,
        rotZ: 0.16,
      });
    }

    // 5 wide horizontal-upward primary boughs + dense tiered umbrella crown
    for (let k = 0; k < 5; k++) {
      const a = seed + (k / 5) * Math.PI * 2;
      branchSpecs.push({
        pos: [b.x + Math.cos(a) * 1.15 * s, 3.35 * s, b.z + Math.sin(a) * 1.15 * s],
        scale: [0.44 * s, 1.05 * s, 0.44 * s],
        rotY: -a,
        rotZ: 0.68,
      });

      const cx = b.x + Math.cos(a) * 2.15 * s;
      const cz = b.z + Math.sin(a) * 2.15 * s;
      const cy = (4.35 + (k % 2) * 0.45) * s;
      const cs = 2.65 * s;
      const cA = canopyPalette[(i + k) % canopyPalette.length];
      const cB = canopyPalette[(i + k + 2) % canopyPalette.length];

      leafSpecs.push(
        { pos: [cx, cy, cz], scale: [cs, cs, cs], rotX: 0.25, rotY: a, color: cA },
        { pos: [cx, cy + 0.15 * s, cz], scale: [cs, cs, cs], rotX: -0.32, rotY: a + Math.PI / 2, color: cB },
        { pos: [cx, cy + 0.45 * s, cz], scale: [cs * 1.05, cs * 1.05, cs * 1.05], rotX: -Math.PI / 2 + 0.12, rotY: a + 0.5, color: cA },
      );
    }

    // Lush central upper banyan crown cap
    const topCs = 3.25 * s;
    leafSpecs.push(
      { pos: [b.x, 5.25 * s, b.z], scale: [topCs, topCs, topCs], rotX: 0.22, rotY: seed, color: '#3E7F3B' },
      { pos: [b.x, 5.35 * s, b.z], scale: [topCs, topCs, topCs], rotX: -0.24, rotY: seed + 1.57, color: '#4A8E42' },
      { pos: [b.x, 5.65 * s, b.z], scale: [topCs * 1.12, topCs * 1.12, topCs * 1.12], rotX: -Math.PI / 2, rotY: seed + 0.6, color: '#2F6B30' },
    );
  }

  addInstanced(parent, mats.cyl(0.42, 0.72, 3.2, 9), mats.matTrunk, trunkSpecs, {
    castShadow: true,
    receiveShadow: true,
  });
  addInstanced(parent, mats.cyl(0.14, 0.22, 2.8, 6), mats.matTrunk, rootSpecs, { castShadow: true });
  addInstanced(parent, mats.cyl(0.22, 0.34, 2.6, 7), mats.matTrunk, branchSpecs, { castShadow: true });
  addInstanced(parent, mats.plane(1.25, 1.25), mats.matFoliage, leafSpecs, {
    castShadow: true,
    receiveShadow: true,
  });
}

/**
 * Builds manicured Indonesian park hedges (Pucuk Merah & Bougainvillea accents) bordering
 * Alun-Alun plazas, Masjid Agung Al-Abror, Bundaran, and Pendopo gardens.
 */
export function buildOrnamentalHedges(
  parent: THREE.Object3D,
  mats: MaterialLibrary,
  hedges: HedgeSpec[],
) {
  const curbSpecs: InstSpec[] = [];
  const bushSpecs: InstSpec[] = [];
  const flowerSpecs: InstSpec[] = [];
  const flowerPalette = ['#EC4899', '#F59E0B', '#EF4444', '#FBBF24'];

  for (let i = 0; i < hedges.length; i++) {
    const h = hedges[i];
    const rotY = h.rotY ?? 0;
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);

    curbSpecs.push({
      pos: [h.x, 0.24, h.z],
      scale: [h.length + 0.3, 0.28, 0.85],
      rotY,
    });

    const count = Math.max(2, Math.round(h.length / 1.15));
    for (let k = 0; k < count; k++) {
      const lx = -h.length / 2 + ((k + 0.5) / count) * h.length;
      const wx = h.x + lx * c;
      const wz = h.z - lx * s;
      bushSpecs.push(
        {
          pos: [wx, 0.66, wz],
          scale: [0.95, 0.78, 0.95],
          rotX: 0.22,
          rotY: rotY + k * 0.7,
          color: k % 2 === 0 ? '#3E8242' : '#539947',
        },
        {
          pos: [wx, 0.72, wz],
          scale: [0.92, 0.75, 0.92],
          rotX: -Math.PI / 2,
          rotY: rotY + k * 0.4,
          color: '#4C9044',
        },
      );
      if (h.hasFlowers && k % 2 === 0) {
        flowerSpecs.push({
          pos: [wx, 0.94, wz],
          scale: [0.3, 0.16, 0.3],
          color: flowerPalette[(i + k) % flowerPalette.length],
        });
      }
    }
  }

  addInstanced(parent, mats.box(1, 1, 1), mats.matStoneWall, curbSpecs, { receiveShadow: true });
  addInstanced(parent, mats.plane(1.0, 1.0), mats.matFoliage, bushSpecs, { castShadow: true });
  if (flowerSpecs.length > 0) {
    addInstanced(parent, mats.sphere(0.45, 7, 5), mats.solid('#FFFFFF', 0.75), flowerSpecs);
  }
}

/**
 * Places the complete, satellite-accurate tropical vegetation of Alun-Alun Situbondo:
 * - Monumental Banyan (Beringin) trees at Alun-Alun corners, Taman Rindang, and Pendopo circular island
 * - Royal Palm avenues along Jl. Achmad Yani median, Masjid Al-Abror plaza, Pendopo, and Alun-Alun perimeter
 * - Lush branching tropical shade trees (Map 1 InstancedMesh standard) filling the urban forest
 * - Ornamental tropical planters & pucuk merah flowering hedges (zero road/signboard occlusion!)
 */
export function buildSitubondoVegetation(parent: THREE.Object3D, mats: MaterialLibrary) {
  // 1. Monumental Javanese Banyan Trees (Pohon Beringin Alun-Alun & Pendopo!)
  const banyans: BanyanSpec[] = [
    // Iconic big banyans visible in REA satellite framing Alun-Alun's central belt & Taman Rindang
    { x: -34.5, z: -6.5, scale: 1.32, seed: 1.1 },
    { x: 34.5, z: -6.5, scale: 1.28, seed: 2.3 },
    { x: 20.5, z: -24.0, scale: 1.38, seed: 3.7 },
    { x: 11.5, z: -15.5, scale: 1.24, seed: 4.5 },
    { x: -34.5, z: 27.5, scale: 1.22, seed: 5.2 },
    { x: 34.5, z: 27.5, scale: 1.22, seed: 6.1 },
    // Iconic dense circular banyan cluster in Pendopo Kabupaten's front circular island!
    { x: 0.0, z: 64.8, scale: 1.48, seed: 7.4 },
    // Big shade banyan beside Rasio Kopi / NW corner
    { x: -64.5, z: -39.5, scale: 1.18, seed: 8.2 },
  ];
  buildBanyanTreesInstanced(parent, mats, banyans);

  // 2. Royal Palm Trees (Palem Raja — Pantura median, Alun-Alun avenue, Masjid, Pendopo!)
  const palms: PalmSpec[] = [
    // Jl. Achmad Yani / Pantura center median palms (clearly visible in REA satellite!)
    { x: -64, z: -52, height: 6.4 },
    { x: -34, z: -52, height: 6.8 },
    { x: -16, z: -52, height: 6.5 },
    { x: 16, z: -52, height: 6.7 },
    { x: 32, z: -52, height: 6.4 },
    { x: 68, z: -52, height: 6.6 },
    { x: 86, z: -52, height: 6.5 },
    // Framing Alun-Alun North Promenade & Monumen Garuda (wide of signboard!)
    { x: -18, z: -39.5, height: 6.6 },
    { x: 18, z: -39.5, height: 6.6 },
    { x: -32, z: -39.5, height: 6.2 },
    { x: 32, z: -39.5, height: 6.2 },
    // Framing Gazebo Situbondo & South Alun-Alun edge along Jl. Kartini
    { x: -24, z: 39.2, height: 6.4 },
    { x: -14, z: 39.2, height: 6.2 },
    { x: 24, z: 39.2, height: 6.4 },
    { x: 31, z: 39.2, height: 6.1 },
    // Masjid Agung Al-Abror courtyard ceremonial palms facing Jl. KH. Wahid Hasyim
    { x: -51.8, z: -2.2, height: 6.8 },
    { x: -51.8, z: 18.2, height: 6.8 },
    // Pendopo Kabupaten flanking entrance palms
    { x: -15.5, z: 57.5, height: 6.6 },
    { x: 15.5, z: 57.5, height: 6.6 },
    // Bank BRI KC Situbondo front palms
    { x: -101, z: -61.5, height: 5.8 },
    { x: -85, z: -61.5, height: 5.8 },
  ];
  buildPalmTreesInstanced(parent, mats, palms);

  // 3. Dense Branching Tropical Shade Trees (Map 1 standard — zero spheres!)
  const trees: TreeSpec[] = [
    // West Alun-Alun tree avenue (dense green band in REA satellite!)
    { x: -37.6, z: -29, scale: 1.24 },
    { x: -37.6, z: -20, scale: 1.32 },
    { x: -37.6, z: -12, scale: 1.26 },
    { x: -37.6, z: 2, scale: 1.28 },
    { x: -37.6, z: 11, scale: 1.3 },
    { x: -37.6, z: 20, scale: 1.25 },
    { x: -37.6, z: 34, scale: 1.18 },

    // East Alun-Alun tree avenue
    { x: 37.6, z: -29, scale: 1.24 },
    { x: 37.6, z: -20, scale: 1.3 },
    { x: 37.6, z: -12, scale: 1.26 },
    { x: 37.6, z: 2, scale: 1.26 },
    { x: 37.6, z: 11, scale: 1.32 },
    { x: 37.6, z: 20, scale: 1.25 },
    { x: 37.6, z: 34, scale: 1.16 },

    // Dividing green tree belt between North Zone (BMX/Taman Rindang) & Main Lawn (100% clear of jogging track!)
    { x: -26, z: -8.6, scale: 1.18 },
    { x: -17, z: -8.6, scale: 1.24 },
    { x: -8, z: -8.6, scale: 1.16 },
    { x: 8, z: -8.6, scale: 1.2 },
    { x: 17, z: -8.6, scale: 1.25 },
    { x: 26, z: -8.6, scale: 1.18 },

    // Taman Rindang Timur Laut dense urban forest cluster (B03)
    { x: 12, z: -26.5, scale: 1.32 },
    { x: 28, z: -26.5, scale: 1.28 },
    { x: 31, z: -16.5, scale: 1.22 },
    { x: 20, z: -12.5, scale: 1.16 },

    // Flanking Monumen Garuda North Promenade
    { x: -26, z: -31.8, scale: 1.15 },
    { x: 26, z: -31.8, scale: 1.15 },

    // Pendopo front circular garden ring & rear compound trees
    { x: -5.2, z: 63.4, scale: 1.15 },
    { x: 5.2, z: 63.4, scale: 1.15 },
    { x: -19, z: 74, scale: 1.25 },
    { x: 19, z: 74, scale: 1.25 },
    { x: -18, z: 86, scale: 1.18 },
    { x: 18, z: 86, scale: 1.18 },

    // Saluran Irigasi Bantongan green banks & Masjid/Rutan/Stasiun shade trees
    { x: -70.5, z: -30, scale: 1.22 },
    { x: -70.5, z: -8, scale: 1.15 },
    { x: -70.5, z: 24, scale: 1.24 },
    { x: -70.5, z: 38, scale: 1.18 },
    { x: -82.5, z: -40, scale: 1.18 },
    { x: -82.5, z: -14, scale: 1.2 },
    { x: -82.5, z: 16, scale: 1.22 },
    { x: -82.5, z: 36, scale: 1.15 },
    { x: 56, z: -25, scale: 1.15 },
    { x: 84, z: -25, scale: 1.18 },
    { x: 85, z: 12, scale: 1.22 },
    { x: -42, z: -64, scale: 1.16 },
    { x: -14, z: -64, scale: 1.12 },
    { x: 12, z: -64, scale: 1.14 },
  ];
  buildTropicalTreesInstanced(parent, mats, trees);

  // 4. Ornamental Concrete-Stone Planters (Map 1 standard) at Key Entry Points (zero fountain overlap!)
  buildTropicalPlanters(parent, mats, [
    [-8.5, 0.22, -41.2],
    [8.5, 0.22, -41.2],
    [-9.8, 0.22, -30.2],
    [9.8, 0.22, -30.2],
    [-11.5, 0.22, 34.0],
    [11.5, 0.22, 34.0],
    [-51.8, 0.24, 3.2],
    [-51.8, 0.24, 12.8],
    [-9.5, 0.16, 56.5],
    [9.5, 0.16, 56.5],
  ]);

  // 5. Manicured Flowering Hedges (Pucuk Merah & Bougainvillea)
  buildOrnamentalHedges(parent, mats, [
    { x: -22, z: -43.4, length: 14, hasFlowers: true },
    { x: 22, z: -43.4, length: 14, hasFlowers: true },
    { x: -24, z: 43.4, length: 12, hasFlowers: true },
    { x: 26, z: 43.4, length: 10, hasFlowers: true },
    { x: -41.2, z: -25, length: 12, rotY: Math.PI / 2, hasFlowers: false },
    { x: -41.2, z: 18, length: 14, rotY: Math.PI / 2, hasFlowers: true },
    { x: 41.0, z: -25, length: 12, rotY: Math.PI / 2, hasFlowers: false },
    { x: 41.0, z: 18, length: 14, rotY: Math.PI / 2, hasFlowers: true },
  ]);
}
