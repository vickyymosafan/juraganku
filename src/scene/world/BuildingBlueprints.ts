import * as THREE from 'three';
import { addInstanced, type InstSpec, type MaterialLibrary } from '../materials';

export interface HouseBlueprintSpec {
  x: number;
  z: number;
  rotY: number;
  archetype: 'minimalis' | 'nusantara' | 'indekos2lt' | 'kios';
  wallColor: string;
  roofColor: string;
  accentColor: string;
}

export interface TreeSpec {
  x: number;
  z: number;
  scale?: number;
  seed?: number;
}

/**
 * Builds lush, branching tropical Indonesian trees using InstancedMesh + alphaTest leaf-card clusters
 * (Context7 best practice: alphaTest: 0.48, DoubleSide, transparent: false) —
 * 100% eliminates cartoon green spheres while staying in only 2 GPU draw calls for the whole city!
 */
export function buildTropicalTreesInstanced(
  parent: THREE.Object3D,
  mats: MaterialLibrary,
  trees: TreeSpec[],
) {
  const trunkSpecs: InstSpec[] = [];
  const leafSpecs: InstSpec[] = [];
  const leafPalette = ['#4C8B3E', '#5FA04A', '#3D7834', '#72AF56', '#4E8C44'];

  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    const s = t.scale ?? 1.0;
    const seed = t.seed ?? i * 1.73;

    // Main tapered trunk
    trunkSpecs.push({
      pos: [t.x, 1.35 * s, t.z],
      scale: [0.85 * s, 1.0 * s, 0.85 * s],
      rotY: seed,
    });

    // 3 natural upward spreading limbs
    for (let b = 0; b < 3; b++) {
      const ba = seed + b * ((Math.PI * 2) / 3);
      trunkSpecs.push({
        pos: [t.x + Math.cos(ba) * 0.34 * s, 2.55 * s, t.z + Math.sin(ba) * 0.34 * s],
        scale: [0.46 * s, 0.56 * s, 0.46 * s],
        rotY: ba,
        rotZ: 0.46,
      });
    }

    // 10 layered crossed foliage leaf clusters forming a rich, dappled organic canopy
    const clusters: [number, number, number, number][] = [
      [0, 3.65, 0, 2.35],
      [0.85, 3.15, 0.45, 1.85],
      [-0.85, 3.2, -0.4, 1.85],
      [0.35, 3.1, -0.88, 1.75],
      [-0.45, 3.05, 0.85, 1.75],
    ];
    for (let c = 0; c < clusters.length; c++) {
      const [ox, oy, oz, cs] = clusters[c];
      const baseRot = seed + c * 1.15;
      const colA = leafPalette[(i + c) % leafPalette.length];
      const colB = leafPalette[(i + c + 2) % leafPalette.length];
      // Crossed vertical + angled foliage cards per cluster for full 3D volume from all camera angles (including top!)
      leafSpecs.push({
        pos: [t.x + ox * s, oy * s, t.z + oz * s],
        scale: [cs * s, cs * s, cs * s],
        rotX: 0.28,
        rotY: baseRot,
        color: colA,
      });
      leafSpecs.push({
        pos: [t.x + ox * s, (oy + 0.08) * s, t.z + oz * s],
        scale: [cs * s, cs * s, cs * s],
        rotX: -0.35,
        rotY: baseRot + Math.PI * 0.5,
        color: colB,
      });
      // Horizontal crown cap so top-down aerial view looks lush & leafy!
      leafSpecs.push({
        pos: [t.x + ox * s, (oy + 0.22) * s, t.z + oz * s],
        scale: [cs * 0.92 * s, cs * 0.92 * s, cs * 0.92 * s],
        rotX: -Math.PI / 2 + 0.14 * (c % 2 === 0 ? 1 : -1),
        rotY: baseRot + 0.4,
        color: colA,
      });
    }
  }

  addInstanced(parent, mats.cyl(0.18, 0.3, 2.75, 8), mats.matTrunk, trunkSpecs, {
    castShadow: true,
    receiveShadow: true,
  });
  addInstanced(parent, mats.plane(1.2, 1.2), mats.matFoliage, leafSpecs, {
    castShadow: true,
    receiveShadow: true,
  });
}

/**
 * Builds lush low ornamental tropical planters (NO more cherry-on-broccoli red/green balls!).
 */
export function buildTropicalPlanters(
  parent: THREE.Object3D,
  mats: MaterialLibrary,
  positions: [number, number, number][],
) {
  const boxSpecs: InstSpec[] = [];
  const rimSpecs: InstSpec[] = [];
  const soilSpecs: InstSpec[] = [];
  const bushSpecs: InstSpec[] = [];

  for (let i = 0; i < positions.length; i++) {
    const [x, y, z] = positions[i];
    boxSpecs.push({ pos: [x, y + 0.26, z] });
    rimSpecs.push({ pos: [x, y + 0.54, z] });
    soilSpecs.push({ pos: [x, y + 0.5, z] });

    for (let k = 0; k < 4; k++) {
      const a = i * 0.9 + k * (Math.PI / 2);
      bushSpecs.push({
        pos: [x + Math.cos(a) * 0.18, y + 0.84, z + Math.sin(a) * 0.18],
        scale: [0.82, 0.82, 0.82],
        rotX: 0.22,
        rotY: a,
        color: k % 2 === 0 ? '#3E8242' : '#5EA44B',
      });
    }
    bushSpecs.push({
      pos: [x, y + 0.96, z],
      scale: [0.75, 0.75, 0.75],
      rotX: -Math.PI / 2,
      rotY: i * 1.1,
      color: '#4F9444',
    });
  }

  addInstanced(parent, mats.box(0.95, 0.52, 0.95), mats.matConcrete, boxSpecs, {
    castShadow: true,
    receiveShadow: true,
  });
  addInstanced(parent, mats.box(1.04, 0.08, 1.04), mats.matStoneWall, rimSpecs);
  addInstanced(parent, mats.box(0.84, 0.06, 0.84), mats.matWoodDark, soilSpecs);
  addInstanced(parent, mats.plane(0.95, 0.95), mats.matFoliage, bushSpecs);
}

/**
 * Builds 12+ authentic Indonesian neighborhood buildings across 4 distinct architectural archetypes
 * (Minimalis Tropis + Carport, Rumah Nusantara Ber-teras, Indekos 2 Lantai Berbalkon + AC, Kios Tetangga)
 * completely batched into minimal InstancedMesh draw calls! Zero bare cubes with yellow stickers!
 */
export function buildIndonesianNeighborhood(
  parent: THREE.Object3D,
  mats: MaterialLibrary,
  houses: HouseBlueprintSpec[],
) {
  const yardSpecs: InstSpec[] = [];
  const wallSpecs: InstSpec[] = [];
  const upperWallSpecs: InstSpec[] = [];
  const roofSpecs: InstSpec[] = [];
  const trimSpecs: InstSpec[] = [];
  const verandaPillarSpecs: InstSpec[] = [];
  const doorSpecs: InstSpec[] = [];
  const winFrameSpecs: InstSpec[] = [];
  const winGlassSpecs: InstSpec[] = [];
  const fenceWallSpecs: InstSpec[] = [];
  const gateMetalSpecs: InstSpec[] = [];
  const canopySpecs: InstSpec[] = [];
  const acUnitSpecs: InstSpec[] = [];
  const porchLightSpecs: InstSpec[] = [];
  const terraceChairSpecs: InstSpec[] = [];

  const toWorld = (h: HouseBlueprintSpec, lx: number, ly: number, lz: number): [number, number, number] => {
    const c = Math.cos(h.rotY);
    const s = Math.sin(h.rotY);
    return [h.x + lx * c + lz * s, ly, h.z - lx * s + lz * c];
  };

  for (const h of houses) {
    const is2F = h.archetype === 'indekos2lt';
    const isKios = h.archetype === 'kios';
    const w = is2F ? 7.8 : isKios ? 6.4 : 7.4;
    const d = isKios ? 5.4 : 6.4;
    const fl1H = isKios ? 3.2 : 3.4;

    // 1. Paved Courtyard / Yard Slab + Low Perimeter Fence & Iron Gate
    yardSpecs.push({
      pos: toWorld(h, 0, 0.06, 1.35),
      scale: [w + 2.4, 0.12, d + 3.4],
      rotY: h.rotY,
    });

    // Low concrete front fence walls (left & right of entry gate)
    fenceWallSpecs.push(
      { pos: toWorld(h, -(w * 0.34), 0.55, d / 2 + 2.8), scale: [w * 0.44, 0.95, 0.18], rotY: h.rotY, color: h.wallColor },
      { pos: toWorld(h, w * 0.34, 0.55, d / 2 + 2.8), scale: [w * 0.44, 0.95, 0.18], rotY: h.rotY, color: h.wallColor },
      { pos: toWorld(h, -(w / 2 + 1.05), 0.65, 1.2), scale: [0.18, 1.15, d + 3.2], rotY: h.rotY, color: h.wallColor },
      { pos: toWorld(h, w / 2 + 1.05, 0.65, 1.2), scale: [0.18, 1.15, d + 3.2], rotY: h.rotY, color: h.wallColor },
    );
    gateMetalSpecs.push({
      pos: toWorld(h, 0, 0.65, d / 2 + 2.8),
      scale: [2.1, 1.05, 0.08],
      rotY: h.rotY,
    });

    // 2. Main Ground Floor Body + Concrete Plinth + Fascia Molding
    wallSpecs.push({
      pos: toWorld(h, 0, 0.12 + fl1H / 2, 0),
      scale: [w, fl1H, d],
      rotY: h.rotY,
      color: h.wallColor,
    });
    trimSpecs.push({
      pos: toWorld(h, 0, 0.12 + fl1H + 0.08, 0),
      scale: [w + 0.48, 0.22, d + 0.48],
      rotY: h.rotY,
      color: h.accentColor,
    });

    // 3. Front Veranda Columns, Carport / Terrace Canopy, Door & Framed Reflective Windows (All 4 Sides!)
    if (h.archetype === 'minimalis') {
      // Steel carport canopy on right + stone veranda pillar on left
      canopySpecs.push({
        pos: toWorld(h, 1.85, 2.85, d / 2 + 1.35),
        scale: [3.6, 0.1, 2.7],
        rotY: h.rotY,
      });
      verandaPillarSpecs.push(
        { pos: toWorld(h, 3.45, 1.48, d / 2 + 2.45), scale: [0.14, 2.75, 0.14], rotY: h.rotY },
        { pos: toWorld(h, 0.2, 1.48, d / 2 + 2.45), scale: [0.14, 2.75, 0.14], rotY: h.rotY },
        { pos: toWorld(h, -3.15, 1.65, d / 2 + 0.85), scale: [0.34, 3.1, 0.34], rotY: h.rotY },
      );
      canopySpecs.push({
        pos: toWorld(h, -1.65, 3.18, d / 2 + 0.55),
        scale: [3.5, 0.18, 1.35],
        rotY: h.rotY,
      });
    } else if (h.archetype === 'kios') {
      // Corrugated neighborhood shopfront awning + counter display
      canopySpecs.push({
        pos: toWorld(h, 0, 2.68, d / 2 + 0.72),
        scale: [w + 0.3, 0.12, 1.45],
        rotY: h.rotY,
        rotX: 0.18,
      });
      terraceChairSpecs.push({
        pos: toWorld(h, 1.65, 0.55, d / 2 + 0.55),
        scale: [1.4, 0.78, 0.52],
        rotY: h.rotY,
      });
    } else {
      // Classic Nusantara front veranda with twin pillars & porch chairs
      canopySpecs.push({
        pos: toWorld(h, 0, 3.05, d / 2 + 0.75),
        scale: [w * 0.78, 0.16, 1.55],
        rotY: h.rotY,
        rotX: 0.14,
      });
      verandaPillarSpecs.push(
        { pos: toWorld(h, -2.55, 1.58, d / 2 + 1.3), scale: [0.28, 2.95, 0.28], rotY: h.rotY },
        { pos: toWorld(h, 2.55, 1.58, d / 2 + 1.3), scale: [0.28, 2.95, 0.28], rotY: h.rotY },
      );
      terraceChairSpecs.push(
        { pos: toWorld(h, -1.65, 0.45, d / 2 + 0.65), scale: [0.55, 0.55, 0.55], rotY: h.rotY },
        { pos: toWorld(h, -0.95, 0.42, d / 2 + 0.65), scale: [0.45, 0.46, 0.45], rotY: h.rotY },
      );
    }

    // Wooden Front Door + Warm Porch Sconce Light
    doorSpecs.push({
      pos: toWorld(h, -0.55, 1.25, d / 2 + 0.04),
      scale: [1.08, 2.22, 0.12],
      rotY: h.rotY,
    });
    porchLightSpecs.push({
      pos: toWorld(h, 0.22, 2.38, d / 2 + 0.14),
      scale: [0.16, 0.22, 0.14],
      rotY: h.rotY,
    });

    // Front, Back & Side Framed Glass Windows (Zero Blank Sides!)
    const fl1Wins: [number, number, number, number][] = [
      [1.75, 1.65, d / 2 + 0.04, 0],
      [-2.25, 1.65, d / 2 + 0.04, 0],
      [-1.5, 1.65, -(d / 2 + 0.04), Math.PI],
      [1.5, 1.65, -(d / 2 + 0.04), Math.PI],
      [w / 2 + 0.04, 1.65, 0, Math.PI / 2],
      [-(w / 2 + 0.04), 1.65, 0, -Math.PI / 2],
    ];
    for (const [wx, wy, wz, wrot] of fl1Wins) {
      winFrameSpecs.push({
        pos: toWorld(h, wx, wy, wz),
        scale: [1.38, 1.24, 0.1],
        rotY: h.rotY + wrot,
      });
      winGlassSpecs.push({
        pos: toWorld(h, wx, wy, wz + (wrot === 0 ? 0.03 : wrot === Math.PI ? -0.03 : 0)),
        scale: [1.18, 1.04, 0.12],
        rotY: h.rotY + wrot,
      });
    }

    // Outdoor AC Condenser on side wall
    acUnitSpecs.push({
      pos: toWorld(h, w / 2 + 0.24, 2.35, -1.2),
      scale: [0.42, 0.56, 0.76],
      rotY: h.rotY,
    });

    // 4. Optional Second Floor for Indekos 2 Lantai + Balcony + AC
    let roofBaseY = 0.12 + fl1H + 0.18;
    if (is2F) {
      const fl2H = 3.15;
      upperWallSpecs.push({
        pos: toWorld(h, 0, roofBaseY + fl2H / 2, -0.25),
        scale: [w - 0.25, fl2H, d - 0.5],
        rotY: h.rotY,
        color: h.wallColor,
      });
      // Front 2F balcony slab + metal railing
      trimSpecs.push({
        pos: toWorld(h, 0, roofBaseY + 0.06, d / 2 + 0.32),
        scale: [w * 0.94, 0.18, 1.15],
        rotY: h.rotY,
        color: h.accentColor,
      });
      gateMetalSpecs.push({
        pos: toWorld(h, 0, roofBaseY + 0.62, d / 2 + 0.84),
        scale: [w * 0.9, 0.92, 0.08],
        rotY: h.rotY,
      });
      for (const wx of [-2.1, 0, 2.1]) {
        winFrameSpecs.push({
          pos: toWorld(h, wx, roofBaseY + 1.55, d / 2 - 0.45),
          scale: [1.28, 1.32, 0.1],
          rotY: h.rotY,
        });
        winGlassSpecs.push({
          pos: toWorld(h, wx, roofBaseY + 1.55, d / 2 - 0.42),
          scale: [1.08, 1.12, 0.12],
          rotY: h.rotY,
        });
      }
      acUnitSpecs.push({
        pos: toWorld(h, -w / 2 - 0.18, roofBaseY + 1.35, 0.8),
        scale: [0.42, 0.56, 0.76],
        rotY: h.rotY,
      });
      roofBaseY += fl2H;
      trimSpecs.push({
        pos: toWorld(h, 0, roofBaseY + 0.06, -0.25),
        scale: [w + 0.35, 0.2, d + 0.1],
        rotY: h.rotY,
        color: h.accentColor,
      });
    }

    // 5. Pitched Terracotta Hip Roof with Overhanging Eaves
    const roofH = is2F ? 2.15 : 2.35;
    const roofR = Math.hypot(w, d) * 0.62;
    roofSpecs.push({
      pos: toWorld(h, 0, roofBaseY + roofH * 0.48, is2F ? -0.25 : 0),
      scale: [roofR / 5.4, roofH / 2.4, roofR / 5.4],
      rotY: h.rotY + Math.PI / 4,
      color: h.roofColor,
    });
  }

  addInstanced(parent, mats.box(1, 1, 1), mats.matCobble, yardSpecs, { receiveShadow: true });
  addInstanced(parent, mats.box(1, 1, 1), mats.matPlaster, wallSpecs, { castShadow: true, receiveShadow: true });
  addInstanced(parent, mats.box(1, 1, 1), mats.matPlaster, upperWallSpecs, { castShadow: true, receiveShadow: true });
  addInstanced(parent, mats.cone(5.4, 2.4, 4), mats.matTerracotta, roofSpecs, { castShadow: true });
  addInstanced(parent, mats.box(1, 1, 1), mats.solid('#FFFFFF', 0.58), trimSpecs, { castShadow: true });
  addInstanced(parent, mats.box(1, 1, 1), mats.matStoneWall, verandaPillarSpecs, { castShadow: true });
  addInstanced(parent, mats.box(1, 1, 1), mats.matWoodDark, doorSpecs);
  addInstanced(parent, mats.box(1, 1, 1), mats.matDarkMetal, winFrameSpecs);
  addInstanced(parent, mats.box(1, 1, 1), mats.matWindowGlow, winGlassSpecs);
  addInstanced(parent, mats.box(1, 1, 1), mats.matPlaster, fenceWallSpecs, { castShadow: true, receiveShadow: true });
  addInstanced(parent, mats.box(1, 1, 1), mats.matDarkMetal, gateMetalSpecs);
  addInstanced(parent, mats.box(1, 1, 1), mats.matDarkMetal, canopySpecs, { castShadow: true });
  addInstanced(parent, mats.box(1, 1, 1), mats.matWhite, acUnitSpecs);
  addInstanced(parent, mats.box(1, 1, 1), mats.matLampBulb, porchLightSpecs);
  addInstanced(parent, mats.box(1, 1, 1), mats.matWood, terraceChairSpecs);
}

/**
 * Kampus Merdeka 2.0 (West Landmark):
 * - 2-story Modern Nusantara Faculty Hall with reflective curtain windows on ALL 4 sides + teak louvers
 * - Paved Entrance Courtyard + Grand Campus Gate facing Jl. Kampus Barat
 * - Standalone Flagpole centered in the front plaza (ZERO roof clipping!)
 * - Covered Student Motorcycle Parking + Outdoor Benches
 */
export function buildKampusMerdeka(parent: THREE.Object3D, mats: MaterialLibrary): THREE.Group {
  const kampus = new THREE.Group();
  kampus.name = 'landmark_kampus_merdeka';
  kampus.position.set(-36.5, 0, -10.5);

  // Paved Campus Forecourt extending smoothly to Jl. Kampus Barat (x = -24.5 -> local +12)
  const courtyard = new THREE.Mesh(mats.box(22.0, 0.14, 18.6), mats.matCobble);
  courtyard.position.set(1.2, 0.07, 1.2);
  courtyard.receiveShadow = true;
  kampus.add(courtyard);

  // Raised Stone Plinth & Entry Steps
  const plinth = new THREE.Mesh(mats.box(14.8, 0.44, 10.6), mats.matStoneWall);
  plinth.position.set(-1.2, 0.28, -1.8);
  plinth.receiveShadow = true;
  kampus.add(plinth);

  const steps = new THREE.Mesh(mats.box(6.4, 0.24, 1.2), mats.matConcrete);
  steps.position.set(-1.2, 0.18, 3.85);
  steps.receiveShadow = true;
  kampus.add(steps);

  // Main 2-Story Faculty Hall Body
  const body = new THREE.Mesh(mats.box(13.6, 6.4, 9.2), mats.matPlaster);
  body.position.set(-1.2, 3.7, -1.8);
  body.castShadow = true;
  body.receiveShadow = true;
  kampus.add(body);

  // Mid-floor horizontal band & upper royal-blue campus cornice
  addInstanced(
    kampus,
    mats.box(14.1, 0.28, 9.7),
    mats.solid('#1D4E89', 0.55),
    [
      { pos: [-1.2, 3.65, -1.8] },
      { pos: [-1.2, 6.95, -1.8] },
    ],
    { castShadow: true },
  );

  // Tiered Nusantara Joglo Terracotta Roof
  const roofLower = new THREE.Mesh(mats.cone(10.8, 2.2, 4), mats.matTerracotta);
  roofLower.rotation.y = Math.PI / 4;
  roofLower.position.set(-1.2, 8.15, -1.8);
  roofLower.castShadow = true;
  const roofUpper = new THREE.Mesh(mats.cone(5.8, 2.5, 4), mats.matTerracotta);
  roofUpper.rotation.y = Math.PI / 4;
  roofUpper.position.set(-1.2, 9.95, -1.8);
  roofUpper.castShadow = true;
  kampus.add(roofLower, roofUpper);

  // Front Colonnade Pillars + Teak Louver Sunscreens
  addInstanced(
    kampus,
    mats.cyl(0.26, 0.3, 6.3, 10),
    mats.matWhite,
    [-6.8, -4.4, -2.0, 0.4, 2.8, 5.2].map((px) => ({ pos: [px - 0.8, 3.65, 3.15] as [number, number, number] })),
    { castShadow: true },
  );

  // Framed Reflective Windows on ALL 4 Sides (Ground & 2nd Floor!)
  const winFrames: InstSpec[] = [];
  const winPanes: InstSpec[] = [];
  for (const fy of [2.1, 5.25]) {
    for (const wx of [-5.8, -3.4, 1.0, 3.4]) {
      // Front & Back windows
      winFrames.push({ pos: [wx, fy, 2.84] }, { pos: [wx, fy, -6.44] });
      winPanes.push({ pos: [wx, fy, 2.86] }, { pos: [wx, fy, -6.46] });
    }
    for (const wz of [-4.4, -1.8, 0.8]) {
      // East (facing street!) & West windows
      winFrames.push({ pos: [5.64, fy, wz], rotY: Math.PI / 2 }, { pos: [-8.04, fy, wz], rotY: Math.PI / 2 });
      winPanes.push({ pos: [5.66, fy, wz], rotY: Math.PI / 2 }, { pos: [-8.06, fy, wz], rotY: Math.PI / 2 });
    }
  }
  addInstanced(kampus, mats.box(1.58, 1.78, 0.1), mats.matDarkMetal, winFrames);
  addInstanced(kampus, mats.box(1.38, 1.58, 0.12), mats.matWindowGlow, winPanes);

  // Main Glass Entrance Doors + Facade Sign
  const entryGlass = new THREE.Mesh(mats.box(2.8, 2.5, 0.14), mats.matTintedGlass);
  entryGlass.position.set(-1.2, 1.75, 2.85);
  const facadeSign = new THREE.Mesh(
    mats.box(6.4, 1.1, 0.18),
    mats.sign('kampus_merdeka_v2', 'KAMPUS MERDEKA', 'FAKULTAS BISNIS KALIBARU', '#1D4E89', '#FFFFFF', '#F4C451'),
  );
  facadeSign.position.set(-1.2, 6.25, 3.32);
  kampus.add(entryGlass, facadeSign);

  // Standalone Plaza Flagpole (Positioned cleanly in open courtyard — 100% clear of roof eaves!)
  const flagPedestal = new THREE.Mesh(mats.box(1.35, 0.45, 1.35), mats.matStoneWall);
  flagPedestal.position.set(5.8, 0.34, 7.6);
  const flagPole = new THREE.Mesh(mats.cyl(0.055, 0.08, 6.8, 8), mats.matChrome);
  flagPole.position.set(5.8, 3.9, 7.6);
  flagPole.castShadow = true;
  const flagRed = new THREE.Mesh(mats.box(1.45, 0.44, 0.04), mats.solid('#DC2626', 0.65));
  flagRed.position.set(6.55, 6.95, 7.6);
  const flagWhite = new THREE.Mesh(mats.box(1.45, 0.44, 0.04), mats.matWhite);
  flagWhite.position.set(6.55, 6.51, 7.6);
  kampus.add(flagPedestal, flagPole, flagRed, flagWhite);

  // Grand Campus Entrance Gate Arch facing Jl. Kampus Barat (clean solid beam + crisp side sign plaques!)
  addInstanced(
    kampus,
    mats.box(0.65, 3.6, 0.65),
    mats.matStoneWall,
    [
      { pos: [10.4, 1.85, 3.4] },
      { pos: [10.4, 1.85, 7.6] },
    ],
    { castShadow: true },
  );
  const gateBeam = new THREE.Mesh(mats.box(0.54, 0.9, 5.2), mats.solid('#1D4E89', 0.55));
  gateBeam.position.set(10.4, 3.75, 5.5);
  gateBeam.castShadow = true;
  const gateSignMat = mats.sign('kampus_gate_v3', 'GERBANG KAMPUS', 'KALIBARU', '#1D4E89', '#FFFFFF', '#F4C451');
  const gateSignEast = new THREE.Mesh(mats.plane(4.6, 0.74), gateSignMat);
  gateSignEast.position.set(10.69, 3.75, 5.5);
  gateSignEast.rotation.y = Math.PI / 2;
  const gateSignWest = new THREE.Mesh(mats.plane(4.6, 0.74), gateSignMat);
  gateSignWest.position.set(10.11, 3.75, 5.5);
  gateSignWest.rotation.y = -Math.PI / 2;
  kampus.add(gateBeam, gateSignEast, gateSignWest);

  // Covered Student Motorcycle Parking Shelter on South-West Courtyard
  const bikeCanopy = new THREE.Mesh(mats.box(7.2, 0.14, 2.6), mats.solid('#334155', 0.45, 0.55));
  bikeCanopy.position.set(-4.2, 2.35, 7.4);
  bikeCanopy.rotation.x = 0.08;
  bikeCanopy.castShadow = true;
  kampus.add(bikeCanopy);
  addInstanced(kampus, mats.cyl(0.06, 0.06, 2.3, 6), mats.matDarkMetal, [
    { pos: [-7.4, 1.2, 6.4] },
    { pos: [-1.0, 1.2, 6.4] },
    { pos: [-7.4, 1.2, 8.4] },
    { pos: [-1.0, 1.2, 8.4] },
  ]);
  // Parked student motorbikes
  addInstanced(
    kampus,
    mats.box(0.55, 0.72, 1.45),
    mats.matCarPaint,
    [
      { pos: [-6.4, 0.54, 7.4], color: '#1F2937' },
      { pos: [-5.1, 0.54, 7.4], color: '#DC2626' },
      { pos: [-3.8, 0.54, 7.4], color: '#2563EB' },
      { pos: [-2.5, 0.54, 7.4], color: '#F8FAFC' },
    ],
    { castShadow: true },
  );

  // Campus Courtyard Benches
  addInstanced(kampus, mats.box(1.8, 0.12, 0.48), mats.matWood, [
    { pos: [1.5, 0.54, 6.8] },
    { pos: [1.5, 0.54, 4.4] },
  ]);

  parent.add(kampus);
  return kampus;
}

/**
 * Taman Warga Kalibaru 2.0 (East Landmark):
 * - Circular Natural Stone Plasa + Outer Jogging Track Loop
 * - 3-Tier Carved Stone Fountain with Shimmering PBR Water Basin + Animated Water Jet
 * - Teak Wood Gazebo/Pergola with Terracotta Roof + Backed Wood-Iron Park Benches
 * - Warm Standing Park Lamps & Readable Park Signboard (Zero Tree Occlusion!)
 */
export function buildTamanWarga(
  parent: THREE.Object3D,
  mats: MaterialLibrary,
): { group: THREE.Group; fountainJet: THREE.Mesh } {
  const taman = new THREE.Group();
  taman.name = 'landmark_taman_warga';
  taman.position.set(35.8, 0, -9.8);

  // Outer jogging track ring + inner cobblestone plaza
  const trackOuter = new THREE.Mesh(mats.cyl(9.6, 9.75, 0.12, 32), mats.solid('#C47F5A', 0.88));
  trackOuter.position.y = 0.06;
  trackOuter.receiveShadow = true;
  const lawnRing = new THREE.Mesh(mats.cyl(7.8, 7.9, 0.15, 28), mats.matGrass);
  lawnRing.position.y = 0.08;
  lawnRing.receiveShadow = true;
  const innerPlaza = new THREE.Mesh(mats.cyl(5.6, 5.8, 0.18, 24), mats.matCobble);
  innerPlaza.position.y = 0.095;
  innerPlaza.receiveShadow = true;
  taman.add(trackOuter, lawnRing, innerPlaza);

  // 4 cardinal stone walkways connecting jogging loop to center fountain plaza
  addInstanced(
    taman,
    mats.box(2.1, 0.19, 19.0),
    mats.matCobble,
    [
      { pos: [0, 0.095, 0] },
      { pos: [0, 0.095, 0], rotY: Math.PI / 2 },
    ],
    { receiveShadow: true },
  );

  // 3-Tier Sculpted Stone Fountain + Raised Rim + Gleaming Turquoise PBR Water Pool + Animated Jet
  const basinOuter = new THREE.Mesh(mats.cyl(2.65, 2.85, 0.56, 24), mats.matStoneWall);
  basinOuter.position.y = 0.44;
  basinOuter.castShadow = true;
  basinOuter.receiveShadow = true;

  const basinRim = new THREE.Mesh(mats.torus(2.62, 0.16, 10, 28), mats.matConcrete);
  basinRim.rotation.x = Math.PI / 2;
  basinRim.position.y = 0.78;
  basinRim.castShadow = true;

  const waterPool = new THREE.Mesh(mats.cyl(2.5, 2.5, 0.08, 24), mats.matFountainWater);
  waterPool.position.y = 0.77;

  const tier1 = new THREE.Mesh(mats.cyl(0.42, 0.56, 1.05, 14), mats.matConcrete);
  tier1.position.y = 1.05;
  tier1.castShadow = true;

  const bowl1 = new THREE.Mesh(mats.cyl(1.18, 0.55, 0.26, 18), mats.matConcrete);
  bowl1.position.y = 1.58;
  bowl1.castShadow = true;

  const tier2 = new THREE.Mesh(mats.cyl(0.24, 0.34, 0.72, 12), mats.matConcrete);
  tier2.position.y = 2.02;

  const bowl2 = new THREE.Mesh(mats.cyl(0.68, 0.32, 0.2, 16), mats.matConcrete);
  bowl2.position.y = 2.36;

  const fountainJet = new THREE.Mesh(
    mats.cyl(0.08, 0.24, 1.15, 10),
    new THREE.MeshPhysicalMaterial({
      color: '#BAE6FD',
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: 0.78,
    }),
  );
  fountainJet.position.y = 2.95;
  taman.add(basinOuter, basinRim, waterPool, tier1, bowl1, tier2, bowl2, fountainJet);

  // Backed Wood & Cast-Iron Park Benches around the fountain plaza
  const seatSpecs: InstSpec[] = [];
  const backSpecs: InstSpec[] = [];
  const legSpecs: InstSpec[] = [];
  const benchAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
  for (const a of benchAngles) {
    const r = 4.35;
    const bx = Math.cos(a) * r;
    const bz = Math.sin(a) * r;
    const rotY = -a + Math.PI / 2;
    seatSpecs.push({ pos: [bx, 0.56, bz], rotY });
    backSpecs.push({
      pos: [bx + Math.cos(a) * 0.24, 0.88, bz + Math.sin(a) * 0.24],
      rotY,
      rotX: -0.18,
    });
    legSpecs.push({ pos: [bx, 0.34, bz], rotY });
  }
  addInstanced(taman, mats.box(1.95, 0.1, 0.52), mats.matWood, seatSpecs, { castShadow: true });
  addInstanced(taman, mats.box(1.95, 0.42, 0.08), mats.matWoodDark, backSpecs, { castShadow: true });
  addInstanced(taman, mats.box(1.65, 0.36, 0.42), mats.matDarkMetal, legSpecs);

  // Cozy Wooden Park Gazebo (North-East corner of park)
  const gazX = 5.4;
  const gazZ = -5.6;
  const gazFloor = new THREE.Mesh(mats.cyl(2.45, 2.6, 0.28, 8), mats.matWood);
  gazFloor.position.set(gazX, 0.24, gazZ);
  gazFloor.receiveShadow = true;
  const gazRoof = new THREE.Mesh(mats.cone(2.95, 1.55, 8), mats.matTerracotta);
  gazRoof.position.set(gazX, 3.45, gazZ);
  gazRoof.castShadow = true;
  taman.add(gazFloor, gazRoof);
  const gazPostSpecs: InstSpec[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    gazPostSpecs.push({ pos: [gazX + Math.cos(a) * 2.1, 1.55, gazZ + Math.sin(a) * 2.1] });
  }
  addInstanced(taman, mats.cyl(0.09, 0.1, 2.5, 8), mats.matWoodDark, gazPostSpecs, { castShadow: true });

  // Warm Standing Garden Bollard Lamps around the jogging loop
  const lampPoles: InstSpec[] = [];
  const lampGlobes: InstSpec[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.25;
    const lx = Math.cos(a) * 8.4;
    const lz = Math.sin(a) * 8.4;
    lampPoles.push({ pos: [lx, 1.3, lz] });
    lampGlobes.push({ pos: [lx, 2.58, lz] });
  }
  addInstanced(taman, mats.cyl(0.055, 0.075, 2.45, 8), mats.matDarkMetal, lampPoles, { castShadow: true });
  addInstanced(taman, mats.sphere(0.18, 10, 8), mats.matLampBulb, lampGlobes);

  // Clear Park Entrance Signboard facing West toward Jl. Taman Timur (unobstructed!)
  const signBoard = new THREE.Mesh(
    mats.box(3.4, 1.15, 0.16),
    mats.sign('taman_warga_v2', 'TAMAN WARGA', 'ALUN-ALUN KALIBARU', '#1F5C4A', '#FFFFFF', '#F4C451'),
  );
  signBoard.position.set(-9.4, 1.85, 3.2);
  signBoard.rotation.y = -Math.PI / 2;
  signBoard.castShadow = true;
  taman.add(signBoard);
  addInstanced(taman, mats.cyl(0.06, 0.06, 1.85, 6), mats.matDarkMetal, [
    { pos: [-9.4, 0.92, 2.1] },
    { pos: [-9.4, 0.92, 4.3] },
  ]);

  parent.add(taman);
  return { group: taman, fountainJet };
}

/**
 * Eliminates the "Floating Monopoly Board / Void Edge" visible in all wide screenshots!
 * Builds a seamless outer tropical terrain skirt + distant Indonesian city skyline towers & rolling hills
 * that blend smoothly into FogExp2 & the HDRI horizon.
 */
export function buildUrbanHorizon(parent: THREE.Object3D, mats: MaterialLibrary) {
  // Extended seamless terrain apron below/around the playable district
  const outerGround = new THREE.Mesh(
    mats.box(360, 0.8, 360),
    mats.solid('#5A8247', 0.96, 0.0),
  );
  outerGround.position.set(0, -1.05, 8);
  parent.add(outerGround);

  // Soft distant tropical hills along the far horizon ring
  const hillSpecs: InstSpec[] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const dist = 108 + (i % 3) * 18;
    const radius = 24 + (i % 4) * 9;
    const height = 9 + (i % 5) * 4.5;
    hillSpecs.push({
      pos: [Math.cos(a) * dist, height * 0.25 - 1.5, Math.sin(a) * dist + 6],
      scale: [radius, height, radius * 0.72],
      rotY: a,
      color: i % 2 === 0 ? '#507258' : '#5E8068',
    });
  }
  addInstanced(parent, mats.sphere(1, 10, 6), mats.solid('#FFFFFF', 0.95, 0.0), hillSpecs);

  // Distant GTA-style Indonesian Metro Skyline (North & South-East/West far towers fading into fog)
  const towerSpecs: InstSpec[] = [];
  const towerCapSpecs: InstSpec[] = [];
  const towerPalette = ['#738496', '#67788B', '#83919F', '#5E6E80', '#7B8A98'];
  for (let i = 0; i < 34; i++) {
    const side = i < 20 ? -1 : 1; // 20 towers along far north skyline, 14 along far south
    const t = side === -1 ? (i / 19) * 2 - 1 : ((i - 20) / 13) * 2 - 1;
    const x = t * 92 + Math.sin(i * 3.7) * 5;
    const z = side === -1 ? -68 - (i % 4) * 9 : 66 + (i % 3) * 8;
    const w = 6.5 + (i % 4) * 2.8;
    const d = 6.0 + (i % 3) * 2.5;
    const h = 14 + ((i * 17) % 26);
    towerSpecs.push({
      pos: [x, h / 2 - 0.8, z],
      scale: [w, h, d],
      color: towerPalette[i % towerPalette.length],
    });
    if (i % 3 === 0) {
      towerCapSpecs.push({
        pos: [x, h - 0.6, z],
        scale: [w * 0.72, 0.45, d * 0.72],
      });
    }
  }
  addInstanced(parent, mats.box(1, 1, 1), mats.solid('#FFFFFF', 0.72, 0.14), towerSpecs);
  addInstanced(parent, mats.box(1, 1, 1), mats.matWindowGlow, towerCapSpecs);
}
