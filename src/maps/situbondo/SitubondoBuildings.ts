import * as THREE from 'three';
import type { GlowHaloEntry } from '../../scene/engine/GlowHaloSystem';
import { addInstanced, type InstSpec, type MaterialLibrary } from '../../scene/materials';
import type { SitubondoBuildingId, SitubondoPick, SitubondoProjectId } from './types';

export interface HeroBuildingsResult {
  group: THREE.Group;
  upgradeGroups: Partial<Record<SitubondoProjectId, THREE.Group[]>>;
  festivalGroup: THREE.Group;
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
 * a cleanly scaled parent group.
 */
function makeHipRoof(
  mats: MaterialLibrary,
  width: number,
  depth: number,
  height: number,
  material: THREE.Material,
): THREE.Group {
  const wrap = new THREE.Group();
  const unitR = Math.SQRT1_2; // Inscribed radius so rotated square equals 1 x 1
  const cone = new THREE.Mesh(mats.cone(unitR, 1, 4), material);
  cone.rotation.y = Math.PI / 4;
  cone.castShadow = true;
  cone.receiveShadow = true;
  wrap.add(cone);
  wrap.scale.set(width, height, depth);
  return wrap;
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
 * Builds the Hero Landmarks & Interior Zones of Alun-Alun Situbondo:
 * - B01: Plaza Promenade Utara (diagonal cream-terracotta pattern) & Monumen Garuda Pancasila
 * - B02: Taman BMX & Lapangan Terbuka Utara
 * - B03: Taman Rindang & Gazebo Timur Laut
 * - B04: Lapangan Rumput Utama + Dynamic Festival Pasar Malam & Lanterns
 * - B05: Gazebo Situbondo / Panggung Kehormatan Upacara
 * - B07: Masjid Agung Al-Abror Situbondo (LatheGeometry emerald dome + star roof pattern + twin minarets)
 * - B14: Pendopo Kabupaten Situbondo (curved ShapeGeometry driveway + circular garden + 2-tier Joglo Tajug)
 * - B17: Rutan Klas IIB Situbondo (4-wing colonial courtyard + blue/orange sports court + corner watchtowers)
 * - B18: Ex-Stasiun Situbondo Kota (Indische heritage station + historic rails + Seblak Rakyat)
 */
export function buildSitubondoHeroBuildings(
  parent: THREE.Object3D,
  mats: MaterialLibrary,
  pickables: THREE.Object3D[],
): HeroBuildingsResult {
  const group = new THREE.Group();
  group.name = 'situbondo_hero_buildings';
  const upgradeGroups: Partial<Record<SitubondoProjectId, THREE.Group[]>> = {};
  const lampGlowHalos: GlowHaloEntry[] = [];
  const disposables: { dispose: () => void }[] = [];

  const addUpgradeTier = (projId: SitubondoProjectId, tierGroup: THREE.Group) => {
    tierGroup.userData.dynamic = true;
    tierGroup.visible = false;
    if (!upgradeGroups[projId]) upgradeGroups[projId] = [];
    upgradeGroups[projId]!.push(tierGroup);
  };

  // ==================== B01: PLAZA PROMENADE UTARA & MONUMEN GARUDA PANCASILA ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B01';
    const pick = makePick('B01', '🦅 Monumen Garuda & Promenade Utara', 'Gerbang Pantura Alun-Alun Situbondo (Klik kelola)');

    // Authentic diagonal geometric cream-terracotta promenade tile observed in REA satellite!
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
      [12, 2],
    );
    const promMat = new THREE.MeshStandardMaterial({ map: promTex, roughness: 0.82, metalness: 0.02 });
    disposables.push(promTex, promMat);

    const promSlab = new THREE.Mesh(mats.box(78, 0.22, 12.5), promMat);
    promSlab.position.set(0, 0.11, -37.5);
    promSlab.receiveShadow = true;
    registerPick(promSlab, pick, pickables);
    g.add(promSlab);

    // Central circular plaza pad around Monumen Garuda
    const monPlaza = new THREE.Mesh(mats.cyl(7.6, 8.0, 0.28, 24), mats.matCobble);
    monPlaza.position.set(0, 0.16, -34.0);
    monPlaza.receiveShadow = true;
    registerPick(monPlaza, pick, pickables);
    g.add(monPlaza);

    // Stepped stone pedestal + relief wings + sculpted Golden Garuda crest!
    const step1 = new THREE.Mesh(mats.box(6.4, 0.55, 5.2), mats.matStoneWall);
    step1.position.set(0, 0.56, -34.0);
    step1.castShadow = true;
    step1.receiveShadow = true;
    const step2 = new THREE.Mesh(mats.box(4.2, 0.9, 3.6), mats.matWhite);
    step2.position.set(0, 1.25, -34.0);
    step2.castShadow = true;
    const pillar = new THREE.Mesh(mats.box(2.1, 4.4, 1.8), mats.matWhite);
    pillar.position.set(0, 3.85, -34.0);
    pillar.castShadow = true;
    registerPick(pillar, pick, pickables);

    // Sculpted Golden Garuda Wings & Shield Crest
    const shield = new THREE.Mesh(mats.box(1.4, 1.8, 0.55), mats.matGold);
    shield.position.set(0, 6.85, -34.0);
    shield.castShadow = true;
    const wingL = new THREE.Mesh(mats.box(2.8, 1.4, 0.35), mats.matGold);
    wingL.position.set(-1.75, 7.15, -34.0);
    wingL.rotation.z = 0.28;
    wingL.castShadow = true;
    const wingR = new THREE.Mesh(mats.box(2.8, 1.4, 0.35), mats.matGold);
    wingR.position.set(1.75, 7.15, -34.0);
    wingR.rotation.z = -0.28;
    wingR.castShadow = true;
    const head = new THREE.Mesh(mats.sphere(0.42, 10, 8), mats.matGold);
    head.position.set(0, 8.05, -34.0);

    // Iconic Situbondo Signboard facing Jl. Achmad Yani / Pantura
    const signBoard = new THREE.Mesh(
      mats.box(11.6, 1.55, 0.34),
      mats.sign('situbondo_alun_sign', 'ALUN-ALUN SITUBONDO', 'KOTA SANTRI PANCASILA', '#14532D', '#FFFFFF', '#FACC15'),
    );
    signBoard.position.set(0, 1.65, -42.4);
    signBoard.rotation.y = Math.PI; // Faces North toward Jl. Achmad Yani!
    signBoard.castShadow = true;
    registerPick(signBoard, pick, pickables);
    const signBack = new THREE.Mesh(
      mats.plane(11.2, 1.45),
      mats.sign('situbondo_alun_sign_s', 'ALUN-ALUN SITUBONDO', 'KOTA SANTRI PANCASILA', '#14532D', '#FFFFFF', '#FACC15'),
    );
    signBack.position.set(0, 1.65, -42.22);

    g.add(step1, step2, pillar, shield, wingL, wingR, head, signBoard, signBack);
    lampGlowHalos.push({ x: 0, y: 7.4, z: -34.0, color: '#FDE047', size: 3.6, nightOnly: true });

    // Revitalization Tiers for proj_promenade (Lv 1, 2, 3)
    const tier1 = new THREE.Group();
    addInstanced(
      tier1,
      mats.cyl(0.18, 0.24, 0.45, 10),
      mats.matLampBulb,
      [
        { pos: [-4.5, 0.55, -34.0] },
        { pos: [4.5, 0.55, -34.0] },
        { pos: [-16, 0.45, -41.5] },
        { pos: [16, 0.45, -41.5] },
      ],
    );
    g.add(tier1);
    addUpgradeTier('proj_promenade', tier1);

    const tier2 = new THREE.Group();
    // Grand Pantura Welcome Arch flanking the North Crosswalk
    const archL = new THREE.Mesh(mats.box(0.85, 5.4, 0.85), mats.matGold);
    archL.position.set(-7.2, 2.8, -42.0);
    const archR = new THREE.Mesh(mats.box(0.85, 5.4, 0.85), mats.matGold);
    archR.position.set(7.2, 2.8, -42.0);
    const archTop = new THREE.Mesh(mats.box(15.6, 1.0, 0.9), mats.solid('#14532D', 0.5));
    archTop.position.set(0, 5.65, -42.0);
    tier2.add(archL, archR, archTop);
    g.add(tier2);
    addUpgradeTier('proj_promenade', tier2);

    const tier3 = new THREE.Group();
    // Twin ornamental fountain basins flanking Monumen Garuda
    for (const fx of [-11.5, 11.5]) {
      const basin = new THREE.Mesh(mats.cyl(2.6, 2.8, 0.55, 20), mats.matStoneWall);
      basin.position.set(fx, 0.48, -35.0);
      const water = new THREE.Mesh(mats.cyl(2.35, 2.35, 0.1, 20), mats.matFountainWater);
      water.position.set(fx, 0.76, -35.0);
      const jet = new THREE.Mesh(mats.cyl(0.12, 0.3, 1.6, 10), mats.matLampBulb);
      jet.position.set(fx, 1.55, -35.0);
      tier3.add(basin, water, jet);
    }
    g.add(tier3);
    addUpgradeTier('proj_promenade', tier3);

    group.add(g);
  }

  // ==================== B02: TAMAN BMX & LAPANGAN TERBUKA UTARA ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B02';
    const pick = makePick('B02', '🚲 Taman BMX Alun-Alun', 'Arena komunitas BMX & skate kuadran barat laut');

    const pad = new THREE.Mesh(mats.box(24, 0.18, 19.5), mats.solid('#CFC2A8', 0.9));
    pad.position.set(-20, 0.09, -18);
    pad.receiveShadow = true;
    registerPick(pad, pick, pickables);
    g.add(pad);

    // Base low curb & concrete central funbox ramp
    const funbox = new THREE.Mesh(mats.box(5.6, 0.85, 3.4), mats.matConcrete);
    funbox.position.set(-20, 0.6, -18);
    funbox.castShadow = true;
    registerPick(funbox, pick, pickables);
    const sign = new THREE.Mesh(
      mats.box(3.8, 0.9, 0.16),
      mats.sign('taman_bmx_sign', 'TAMAN BMX', 'SITUBONDO', '#0F172A', '#FFFFFF', '#F97316'),
    );
    sign.position.set(-20, 1.45, -27.4);
    g.add(funbox, sign);

    // Revitalization Tiers for proj_bmx
    const tier1 = new THREE.Group();
    const rampL = new THREE.Mesh(mats.box(3.4, 1.4, 5.2), mats.solid('#EA580C', 0.6));
    rampL.position.set(-28.5, 0.85, -18);
    rampL.rotation.z = -0.35;
    const rampR = new THREE.Mesh(mats.box(3.4, 1.4, 5.2), mats.solid('#EA580C', 0.6));
    rampR.position.set(-11.5, 0.85, -18);
    rampR.rotation.z = 0.35;
    tier1.add(rampL, rampR);
    g.add(tier1);
    addUpgradeTier('proj_bmx', tier1);

    const tier2 = new THREE.Group();
    // Wooden spectator bleachers along north edge
    for (let step = 0; step < 3; step++) {
      const bench = new THREE.Mesh(mats.box(12.0, 0.32, 0.68), mats.matWood);
      bench.position.set(-20, 0.4 + step * 0.42, -25.2 - step * 0.7);
      bench.castShadow = true;
      tier2.add(bench);
    }
    g.add(tier2);
    addUpgradeTier('proj_bmx', tier2);

    const tier3 = new THREE.Group();
    // 4 Corner Stadium Floodlight Masts
    for (const [lx, lz] of [
      [-31, -27],
      [-9, -27],
      [-31, -9],
      [-9, -9],
    ]) {
      const mast = new THREE.Mesh(mats.cyl(0.09, 0.12, 6.2, 8), mats.matDarkMetal);
      mast.position.set(lx, 3.2, lz);
      const lamp = new THREE.Mesh(mats.box(0.85, 0.32, 0.32), mats.matLampBulb);
      lamp.position.set(lx, 6.25, lz);
      tier3.add(mast, lamp);
    }
    g.add(tier3);
    addUpgradeTier('proj_bmx', tier3);

    group.add(g);
  }

  // ==================== B03: TAMAN RINDANG & GAZEBO TIMUR LAUT ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B03';
    const pick = makePick('B03', '🌳 Taman Rindang Timur Laut', 'Hutan kota peneduh & gazebo santai dekat Bundaran');

    const parkBase = new THREE.Mesh(mats.box(26, 0.16, 19.5), mats.matGrass);
    parkBase.position.set(20, 0.08, -18);
    parkBase.receiveShadow = true;
    registerPick(parkBase, pick, pickables);

    // Circular cobblestone path + 2 cozy terracotta park gazebos
    const pathRing = new THREE.Mesh(mats.cyl(7.2, 7.3, 0.19, 24), mats.matCobble);
    pathRing.position.set(20, 0.1, -18);
    pathRing.receiveShadow = true;
    g.add(parkBase, pathRing);

    for (const [gx, gz] of [
      [15, -16],
      [25, -20],
    ]) {
      const floor = new THREE.Mesh(mats.cyl(2.6, 2.75, 0.28, 8), mats.matWood);
      floor.position.set(gx, 0.24, gz);
      const roof = new THREE.Mesh(mats.cone(3.2, 1.65, 8), mats.matTerracotta);
      roof.position.set(gx, 3.35, gz);
      roof.castShadow = true;
      registerPick(roof, pick, pickables);
      g.add(floor, roof);
      const posts: InstSpec[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        posts.push({ pos: [gx + Math.cos(a) * 2.15, 1.5, gz + Math.sin(a) * 2.15] });
      }
      addInstanced(g, mats.cyl(0.08, 0.09, 2.4, 6), mats.matWoodDark, posts);
    }

    group.add(g);
  }

  // ==================== B04: LAPANGAN RUMPUT UTAMA ALUN-ALUN + FESTIVAL PASAR MALAM ====================
  const festivalGroup = new THREE.Group();
  festivalGroup.name = 'situbondo_festival_lights';
  festivalGroup.userData.dynamic = true;
  festivalGroup.visible = false;
  {
    const g = new THREE.Group();
    g.name = 'building_B04';
    const pick = makePick('B04', '🎪 Lapangan Utama Alun-Alun', 'Pusat upacara, silaturahmi warga & Festival Pasar Malam');

    // Outer perimeter jogging track around the main lawn
    const track = new THREE.Mesh(mats.box(72, 0.16, 40), mats.matCobble);
    track.position.set(0, 0.08, 13);
    track.receiveShadow = true;
    const lawn = new THREE.Mesh(mats.box(64, 0.19, 33), mats.solid('#5A9342', 0.94));
    lawn.position.set(0, 0.095, 13);
    lawn.receiveShadow = true;
    registerPick(lawn, pick, pickables);
    g.add(track, lawn);

    // Park benches framing the north/east/west edges of the main lawn
    const benchSpecs: InstSpec[] = [];
    for (const bx of [-24, -12, 12, 24]) {
      benchSpecs.push({ pos: [bx, 0.45, -4.6] });
    }
    for (const bz of [4, 14, 24]) {
      benchSpecs.push({ pos: [-34.2, 0.45, bz], rotY: Math.PI / 2 });
      benchSpecs.push({ pos: [34.2, 0.45, bz], rotY: Math.PI / 2 });
    }
    addInstanced(g, mats.box(2.2, 0.46, 0.62), mats.matWood, benchSpecs, { castShadow: true });

    // Revitalization Tiers for proj_pasar_malam (Lv 1: UMKM Tents, Lv 2: Lantern Strings, Lv 3: Festival Arch!)
    const tier1 = new THREE.Group();
    const tentColors = ['#DC2626', '#2563EB', '#D97706', '#16A34A', '#9333EA', '#E11D48'];
    for (let i = 0; i < 6; i++) {
      const tx = -25 + i * 10;
      const roof = new THREE.Mesh(mats.cone(2.6, 1.35, 4), mats.solid(tentColors[i], 0.62));
      roof.rotation.y = Math.PI / 4;
      roof.position.set(tx, 2.85, -1.5);
      roof.castShadow = true;
      const counter = new THREE.Mesh(mats.box(3.2, 0.95, 1.4), mats.matWood);
      counter.position.set(tx, 0.65, -1.5);
      tier1.add(roof, counter);
    }
    g.add(tier1);
    addUpgradeTier('proj_pasar_malam', tier1);

    const tier2 = new THREE.Group();
    // Hanging colorful glowing lanterns criss-crossing the main square!
    const lanternSpecs: InstSpec[] = [];
    const lanternPalette = ['#FDE047', '#FB923C', '#F43F5E', '#34D399', '#38BDF8'];
    for (let r = 0; r < 3; r++) {
      const lz = 4 + r * 9;
      for (let c = 0; c < 11; c++) {
        const lx = -25 + c * 5;
        const sag = Math.sin((c / 10) * Math.PI) * 0.9;
        lanternSpecs.push({
          pos: [lx, 5.4 - sag, lz],
          color: lanternPalette[(r + c) % lanternPalette.length],
        });
      }
    }
    addInstanced(tier2, mats.sphere(0.36, 10, 8), mats.matLampBulb, lanternSpecs);
    g.add(tier2);
    addUpgradeTier('proj_pasar_malam', tier2);

    const tier3 = new THREE.Group();
    // Grand Illuminated Festival Gate & Central Carousel Light Tower
    const tower = new THREE.Mesh(mats.cyl(0.4, 0.7, 8.2, 10), mats.matGold);
    tower.position.set(0, 4.2, 13);
    const star = new THREE.Mesh(mats.sphere(1.15, 12, 10), mats.matLampBulb);
    star.position.set(0, 8.6, 13);
    tier3.add(tower, star);
    g.add(tier3);
    addUpgradeTier('proj_pasar_malam', tier3);

    // Extra festive burst lights visible during active Festival Kota Santri!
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
    const pick = makePick('B05', '🏛️ Gazebo Situbondo & Panggung Upacara', 'Panggung kehormatan poros selatan Alun-Alun (Jl. Kartini)');

    // White ceremonial concrete forecourt jutting north into the lawn (matches REA rea_sat_south.png!)
    const forecourt = new THREE.Mesh(mats.box(24, 0.24, 10.5), mats.matWhite);
    forecourt.position.set(0, 0.12, 37.5);
    forecourt.receiveShadow = true;
    registerPick(forecourt, pick, pickables);

    const podium = new THREE.Mesh(mats.box(16.5, 0.75, 7.4), mats.matConcrete);
    podium.position.set(0, 0.56, 39.2);
    podium.castShadow = true;
    podium.receiveShadow = true;
    registerPick(podium, pick, pickables);

    // Open ceremonial pavilion with 6 cream/teak columns & classic terracotta limasan roof
    const colSpecs: InstSpec[] = [];
    for (const cx of [-6.8, 0, 6.8]) {
      for (const cz of [36.2, 42.0]) {
        colSpecs.push({ pos: [cx, 2.65, cz] });
      }
    }
    addInstanced(g, mats.cyl(0.24, 0.28, 3.6, 10), mats.matWhite, colSpecs, { castShadow: true });

    const roofLower = makeHipRoof(mats, 18.6, 10.2, 2.1, mats.matTerracotta);
    roofLower.position.set(0, 5.45, 39.1);
    registerPick(roofLower.children[0], pick, pickables);

    const roofUpper = makeHipRoof(mats, 8.6, 5.0, 1.45, mats.matTerracotta);
    roofUpper.position.set(0, 6.85, 39.1);
    g.add(roofUpper);

    const sign = new THREE.Mesh(
      mats.box(7.4, 0.9, 0.16),
      mats.sign('gazebo_situbondo_v1', 'GAZEBO SITUBONDO', 'PANGGUNG KEHORMATAN', '#7C2D12', '#FFFFFF', '#FDE047'),
    );
    sign.position.set(0, 4.35, 35.6);

    // Iconic miniature circular garden east of Gazebo (clearly visible in REA rea_sat_south.png!)
    const miniCircle = new THREE.Mesh(mats.cyl(3.8, 4.0, 0.24, 20), mats.matCobble);
    miniCircle.position.set(16.5, 0.12, 39.0);
    const miniLawn = new THREE.Mesh(mats.cyl(2.6, 2.7, 0.3, 18), mats.matGrass);
    miniLawn.position.set(16.5, 0.15, 39.0);

    // Ceremonial Flagpole jutting cleanly north of forecourt
    const flagBase = new THREE.Mesh(mats.box(1.5, 0.45, 1.5), mats.matWhite);
    flagBase.position.set(0, 0.35, 31.8);
    const flagPole = new THREE.Mesh(mats.cyl(0.06, 0.08, 8.0, 8), mats.matChrome);
    flagPole.position.set(0, 4.4, 31.8);
    const fRed = new THREE.Mesh(mats.box(1.7, 0.5, 0.05), mats.solid('#DC2626', 0.65));
    fRed.position.set(0.88, 7.95, 31.8);
    const fWhite = new THREE.Mesh(mats.box(1.7, 0.5, 0.05), mats.matWhite);
    fWhite.position.set(0.88, 7.45, 31.8);

    g.add(forecourt, podium, roofLower, sign, miniCircle, miniLawn, flagBase, flagPole, fRed, fWhite);

    // Revitalization Tiers for proj_gazebo_stage
    const tier1 = new THREE.Group();
    for (const sx of [-5.2, -1.8, 1.8, 5.2]) {
      const spot = new THREE.Mesh(mats.sphere(0.24, 8, 6), mats.matLampBulb);
      spot.position.set(sx, 4.1, 36.4);
      tier1.add(spot);
    }
    g.add(tier1);
    addUpgradeTier('proj_gazebo_stage', tier1);

    const tier2 = new THREE.Group();
    const backdrop = new THREE.Mesh(
      mats.box(12.2, 3.0, 0.2),
      mats.sign('gazebo_backdrop', 'FESTIVAL KOTA SANTRI', 'KABUPATEN SITUBONDO', '#14532D', '#FDE047', '#F59E0B'),
    );
    backdrop.position.set(0, 2.55, 42.1);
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

  // ==================== B07: MASJID AGUNG AL-ABROR SITUBONDO (HERO SPIRITUAL LANDMARK) ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B07';
    g.position.set(-61, 0, 8);
    const pick = makePick('B07', '🕌 Masjid Agung Al-Abror Situbondo', 'Ikon Kota Santri di Jl. KH. Wahid Hasyim (Kubah Hijau & Pola Bintang)');

    // Wide white marble plaza courtyard extending east to Jl. KH. Wahid Hasyim
    const plaza = new THREE.Mesh(mats.box(22.5, 0.26, 25.0), mats.matWhite);
    plaza.position.set(0, 0.13, 0);
    plaza.receiveShadow = true;
    registerPick(plaza, pick, pickables);
    g.add(plaza);

    // Main 2-story clean cream-white mosque hall
    const hall = new THREE.Mesh(mats.box(17.5, 7.6, 18.0), mats.matWhite);
    hall.position.set(-1.5, 4.05, 0);
    hall.castShadow = true;
    hall.receiveShadow = true;
    registerPick(hall, pick, pickables);
    g.add(hall);

    // Iconic green-and-white geometric star roof terrace observed directly in REA rea_sat_west.png!!
    const starRoofTex = makeCanvasTex(512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#F8FAF8';
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;
      ctx.strokeStyle = '#15803D';
      ctx.lineWidth = 14;
      ctx.strokeRect(20, 20, w - 40, h - 40);
      // 8-pointed Islamic geometric Rub-el-Hizb star matching satellite pattern
      ctx.fillStyle = '#166534';
      for (const rot of [0, Math.PI / 4]) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.fillRect(-145, -145, 290, 290);
        ctx.restore();
      }
      ctx.fillStyle = '#F0FDF4';
      ctx.beginPath();
      ctx.arc(cx, cy, 128, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#15803D';
      ctx.lineWidth = 10;
      ctx.stroke();
    });
    const starRoofMat = new THREE.MeshStandardMaterial({ map: starRoofTex, roughness: 0.68, metalness: 0.05 });
    disposables.push(starRoofTex, starRoofMat);

    const roofTerrace = new THREE.Mesh(mats.box(17.8, 0.35, 18.3), starRoofMat);
    roofTerrace.position.set(-1.5, 7.98, 0);
    roofTerrace.receiveShadow = true;
    g.add(roofTerrace);

    // Context7 LatheGeometry Emerald-Green Main Dome + Golden Crescent Finial!
    const domePts: THREE.Vector2[] = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const angle = t * (Math.PI * 0.62);
      const r = Math.max(0.02, Math.sin(Math.PI * 0.62 - angle + 0.35) * 5.2);
      const y = t * 5.8;
      domePts.push(new THREE.Vector2(r, y));
    }
    domePts.push(new THREE.Vector2(0.01, 6.2));
    const domeGeo = new THREE.LatheGeometry(domePts, 28);
    disposables.push(domeGeo);
    const emeraldDomeMat = mats.solid('#15803D', 0.36, 0.18);
    const mainDome = new THREE.Mesh(domeGeo, emeraldDomeMat);
    mainDome.position.set(-1.5, 8.15, 0);
    mainDome.castShadow = true;
    registerPick(mainDome, pick, pickables);

    const domeDrum = new THREE.Mesh(mats.cyl(5.2, 5.4, 1.25, 24), mats.matWhite);
    domeDrum.position.set(-1.5, 8.5, 0);
    const domeSpire = new THREE.Mesh(mats.cyl(0.08, 0.16, 2.2, 8), mats.matGold);
    domeSpire.position.set(-1.5, 15.2, 0);
    const domeOrb = new THREE.Mesh(mats.sphere(0.38, 10, 8), mats.matGold);
    domeOrb.position.set(-1.5, 16.3, 0);
    g.add(domeDrum, mainDome, domeSpire, domeOrb);

    // 4 Corner Mini-Domes
    for (const [dx, dz] of [
      [-8.5, -7.2],
      [5.5, -7.2],
      [-8.5, 7.2],
      [5.5, 7.2],
    ]) {
      const mini = new THREE.Mesh(mats.sphere(1.55, 14, 10), emeraldDomeMat);
      mini.position.set(dx, 8.55, dz);
      mini.castShadow = true;
      g.add(mini);
    }

    // Twin Soaring Front Minarets (NE & SE corners facing Jl. KH. Wahid Hasyim)
    for (const mz of [-8.8, 8.8]) {
      const shaft = new THREE.Mesh(mats.cyl(0.95, 1.25, 15.6, 12), mats.matWhite);
      shaft.position.set(7.6, 8.0, mz);
      shaft.castShadow = true;
      const balc = new THREE.Mesh(mats.cyl(1.45, 1.2, 0.55, 12), mats.solid('#15803D', 0.45));
      balc.position.set(7.6, 13.8, mz);
      const topDome = new THREE.Mesh(mats.sphere(1.05, 12, 10), emeraldDomeMat);
      topDome.position.set(7.6, 16.2, mz);
      const topFinial = new THREE.Mesh(mats.cyl(0.06, 0.1, 1.4, 6), mats.matGold);
      topFinial.position.set(7.6, 17.6, mz);
      g.add(shaft, balc, topDome, topFinial);
      lampGlowHalos.push({ x: -61 + 7.6, y: 15.2, z: 8 + mz, color: '#86EFAC', size: 2.8, nightOnly: true });
    }

    // Bold East Colonnade Facade + Green Horizontal Cornice + Main Entrance Signboard
    const cornice = new THREE.Mesh(mats.box(18.2, 0.55, 18.8), mats.solid('#14532D', 0.5));
    cornice.position.set(-1.5, 7.65, 0);
    const eastPorch = new THREE.Mesh(mats.box(3.2, 5.2, 9.5), mats.matWhite);
    eastPorch.position.set(8.2, 2.85, 0);
    eastPorch.castShadow = true;
    // Recessed arched portal & emerald entrance doors facing Alun-Alun
    const portalRecess = new THREE.Mesh(mats.box(0.24, 3.2, 4.4), mats.solid('#0F3D25', 0.65));
    portalRecess.position.set(9.78, 1.75, 0);
    const portalFrame = new THREE.Mesh(mats.box(0.32, 3.55, 5.0), mats.solid('#15803D', 0.5));
    portalFrame.position.set(9.7, 1.9, 0);
    g.add(portalFrame, portalRecess);
    const mosqueSign = new THREE.Mesh(
      mats.box(0.24, 1.35, 9.0),
      mats.sign('masjid_al_abror_v1', 'MASJID AGUNG AL-ABROR', 'SITUBONDO · KOTA SANTRI', '#14532D', '#FFFFFF', '#FDE047'),
    );
    mosqueSign.position.set(9.88, 4.75, 0);
    registerPick(mosqueSign, pick, pickables);

    // Tall Arched Windows along East, North & South Facades
    const winSpecs: InstSpec[] = [];
    for (const wz of [-6.2, -3.1, 3.1, 6.2]) {
      winSpecs.push({ pos: [7.35, 2.8, wz], rotY: Math.PI / 2 });
      winSpecs.push({ pos: [7.35, 5.7, wz], rotY: Math.PI / 2 });
    }
    for (const wx of [-6.2, -1.5, 3.2]) {
      winSpecs.push({ pos: [wx, 3.4, -9.08] }, { pos: [wx, 3.4, 9.08] });
    }
    addInstanced(g, mats.box(1.6, 2.4, 0.14), mats.matWindowGlow, winSpecs);

    g.add(cornice, eastPorch, mosqueSign);
    lampGlowHalos.push({ x: -62.5, y: 14.5, z: 8, color: '#86EFAC', size: 4.5, nightOnly: true });
    group.add(g);
  }

  // ==================== B14: PENDOPO KABUPATEN SITUBONDO (HERO GOVERNMENT JOGLO) ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B14';
    g.position.set(0, 0, 76);
    const pick = makePick('B14', '🏯 Pendopo Kabupaten Situbondo', 'Pendopo Aryo — Pusat Pemerintahan & Izin Festival Kota');

    // Expansive manicured compound lawn
    const compound = new THREE.Mesh(mats.box(46, 0.16, 36), mats.matGrass);
    compound.position.set(0, 0.08, 0);
    compound.receiveShadow = true;
    registerPick(compound, pick, pickables);
    g.add(compound);

    // Context7 ShapeGeometry: Semicircular Drop-Off Driveway cleanly connecting Jl. Kartini around the circular garden!
    const driveShape = new THREE.Shape();
    driveShape.absarc(0, 0, 14.2, Math.PI, Math.PI * 2, false);
    driveShape.lineTo(14.2, 7.2);
    driveShape.lineTo(10.6, 7.2);
    driveShape.absarc(0, 0, 10.6, Math.PI * 2, Math.PI, true);
    driveShape.lineTo(-10.6, 7.2);
    driveShape.lineTo(-14.2, 7.2);
    driveShape.closePath();
    const driveGeo = new THREE.ShapeGeometry(driveShape, 28);
    disposables.push(driveGeo);
    const driveMesh = new THREE.Mesh(driveGeo, mats.matAsphaltSide);
    driveMesh.rotation.x = -Math.PI / 2;
    driveMesh.position.set(0, 0.19, -12.8);
    driveMesh.receiveShadow = true;
    g.add(driveMesh);

    // Front semicircular circular garden island (dark green cluster visible in REA rea_sat_south.png!)
    const frontGarden = new THREE.Mesh(mats.cyl(8.6, 8.8, 0.24, 24), mats.solid('#3F7C38', 0.92));
    frontGarden.position.set(0, 0.16, -12.0);
    g.add(frontGarden);

    // Ornate Javanese Perimeter Wall & Official Front Gate on Jl. Kartini
    for (const gx of [-12.5, 12.5]) {
      const pillar = new THREE.Mesh(mats.box(1.2, 3.8, 1.2), mats.matWhite);
      pillar.position.set(gx, 1.9, -19.2);
      pillar.castShadow = true;
      const cap = new THREE.Mesh(mats.cone(1.15, 0.9, 4), mats.matTerracotta);
      cap.rotation.y = Math.PI / 4;
      cap.position.set(gx, 4.25, -19.2);
      g.add(pillar, cap);
    }
    const gateSign = new THREE.Mesh(
      mats.box(8.8, 1.1, 0.22),
      mats.sign('pendopo_kab_v1', 'PENDOPO KABUPATEN', 'PEMKAB SITUBONDO', '#7C2D12', '#FFFFFF', '#FDE047'),
    );
    gateSign.position.set(0, 2.4, -19.4);
    gateSign.rotation.y = Math.PI; // Faces North toward Jl. Kartini & Alun-Alun!
    registerPick(gateSign, pick, pickables);
    g.add(gateSign);

    // Main Raised Marble Pendopo Floor + Open Carved Teak Soko Guru Pillars
    const floor = new THREE.Mesh(mats.box(22, 0.72, 16), mats.matCeramicTile);
    floor.position.set(0, 0.42, 1.5);
    floor.receiveShadow = true;
    registerPick(floor, pick, pickables);
    g.add(floor);

    const sokoSpecs: InstSpec[] = [];
    // Inner 4 monumental Soko Guru teak columns + 12 perimeter columns
    for (const sx of [-3.2, 3.2]) {
      for (const sz of [-1.5, 4.5]) {
        sokoSpecs.push({ pos: [sx, 2.75, sz], scale: [1.35, 1.15, 1.35] });
      }
    }
    for (const ox of [-9.4, -4.7, 0, 4.7, 9.4]) {
      sokoSpecs.push({ pos: [ox, 2.35, -5.6] });
      sokoSpecs.push({ pos: [ox, 2.35, 8.6] });
    }
    addInstanced(g, mats.box(0.42, 3.8, 0.42), mats.matWoodDark, sokoSpecs, { castShadow: true });

    // Majestic 2-Tier Javanese Joglo / Tajug Terracotta Roof (true rectangular hip alignment!)
    const jogloBase = makeHipRoof(mats, 24.4, 18.8, 3.2, mats.matTerracotta);
    jogloBase.position.set(0, 5.75, 1.5);
    registerPick(jogloBase.children[0], pick, pickables);

    const jogloTop = makeHipRoof(mats, 11.4, 9.6, 4.3, mats.matTerracotta);
    jogloTop.position.set(0, 9.15, 1.5);
    registerPick(jogloTop.children[0], pick, pickables);

    const mustaka = new THREE.Mesh(mats.cone(0.55, 1.2, 6), mats.matGold);
    mustaka.position.set(0, 11.85, 1.5);

    // Rear Pringgitan & Dalem Official Wing with framed windows on all sides
    const dalem = new THREE.Mesh(mats.box(26, 4.8, 8.2), mats.matPlaster);
    dalem.position.set(0, 2.55, 12.6);
    dalem.castShadow = true;
    dalem.receiveShadow = true;
    const dalemRoof = makeHipRoof(mats, 27.6, 9.8, 2.5, mats.matTerracotta);
    dalemRoof.position.set(0, 6.2, 12.6);
    const dalemWinSpecs: InstSpec[] = [];
    for (const wx of [-9.5, -5.0, 0, 5.0, 9.5]) {
      dalemWinSpecs.push({ pos: [wx, 2.6, 16.76] });
    }
    addInstanced(g, mats.box(1.8, 1.6, 0.14), mats.matWindowGlow, dalemWinSpecs);

    g.add(jogloBase, jogloTop, mustaka, dalem, dalemRoof);
    lampGlowHalos.push({ x: 0, y: 4.5, z: 76, color: '#FDE68A', size: 4.0, nightOnly: true });
    group.add(g);
  }

  // ==================== B17: RUTAN KLAS IIB SITUBONDO (4-WING COLONIAL COURTYARD FORTRESS) ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B17';
    g.position.set(68, 0, -4);
    const pick = makePick('B17', '🏛️ Rutan Klas IIB Situbondo', 'Kompleks kolonial persegi 4 sayap & lapangan tengah (Jl. A. Jakfar)');

    // High colonial perimeter fortress wall
    const wallSpecs: InstSpec[] = [
      { pos: [0, 2.3, -13.5], scale: [28.4, 4.6, 0.7] },
      { pos: [0, 2.3, 13.5], scale: [28.4, 4.6, 0.7] },
      { pos: [14.0, 2.3, 0], scale: [0.7, 4.6, 27.4] },
      // West front wall with central gate gap
      { pos: [-14.0, 2.3, -8.5], scale: [0.7, 4.6, 10.4] },
      { pos: [-14.0, 2.3, 8.5], scale: [0.7, 4.6, 10.4] },
    ];
    addInstanced(g, mats.box(1, 1, 1), mats.matConcrete, wallSpecs, { castShadow: true, receiveShadow: true });

    // Corner Guard Watchtowers
    for (const [tx, tz] of [
      [-13.8, -13.3],
      [13.8, -13.3],
      [-13.8, 13.3],
      [13.8, 13.3],
    ]) {
      const tower = new THREE.Mesh(mats.box(2.4, 6.4, 2.4), mats.matWhite);
      tower.position.set(tx, 3.2, tz);
      tower.castShadow = true;
      const tRoof = new THREE.Mesh(mats.cone(2.1, 1.3, 4), mats.matTerracotta);
      tRoof.rotation.y = Math.PI / 4;
      tRoof.position.set(tx, 7.05, tz);
      g.add(tower, tRoof);
    }

    // 4 Continuous Colonial Terracotta Wings forming the unmistakable square ring in REA rea_sat_east.png!
    const wingBodySpecs: InstSpec[] = [
      { pos: [0, 2.2, -9.8], scale: [22.0, 4.2, 4.4] }, // North wing
      { pos: [0, 2.2, 9.8], scale: [22.0, 4.2, 4.4] }, // South wing
      { pos: [-9.8, 2.2, 0], scale: [4.4, 4.2, 16.0] }, // West wing
      { pos: [9.8, 2.2, 0], scale: [4.4, 4.2, 16.0] }, // East wing
    ];
    addInstanced(g, mats.box(1, 1, 1), mats.matPlaster, wingBodySpecs, { castShadow: true, receiveShadow: true });

    // Pitched Terracotta Roofs crowning all 4 wings
    const roofN = new THREE.Mesh(mats.box(23.2, 1.5, 5.2), mats.matTerracotta);
    roofN.position.set(0, 5.0, -9.8);
    roofN.castShadow = true;
    const roofS = new THREE.Mesh(mats.box(23.2, 1.5, 5.2), mats.matTerracotta);
    roofS.position.set(0, 5.0, 9.8);
    roofS.castShadow = true;
    const roofW = new THREE.Mesh(mats.box(5.2, 1.5, 22.8), mats.matTerracotta);
    roofW.position.set(-9.8, 5.0, 0);
    roofW.castShadow = true;
    const roofE = new THREE.Mesh(mats.box(5.2, 1.5, 22.8), mats.matTerracotta);
    roofE.position.set(9.8, 5.0, 0);
    roofE.castShadow = true;
    registerPick(roofW, pick, pickables);
    registerPick(roofN, pick, pickables);

    // Interior Courtyard + Distinctive Blue/Orange Sports Court visible in REA satellite!
    const courtOuter = new THREE.Mesh(mats.box(14.6, 0.14, 14.6), mats.solid('#D97706', 0.85));
    courtOuter.position.set(0, 0.08, 0);
    const courtInner = new THREE.Mesh(mats.box(10.8, 0.18, 9.8), mats.solid('#2563EB', 0.82));
    courtInner.position.set(0, 0.1, 0);
    registerPick(courtInner, pick, pickables);

    // Main West Gate Arch facing Jl. A. Jakfar
    const gateHeader = new THREE.Mesh(mats.box(1.1, 1.5, 7.0), mats.matWhite);
    gateHeader.position.set(-14.0, 4.4, 0);
    const gateSign = new THREE.Mesh(
      mats.box(0.24, 1.1, 6.2),
      mats.sign('rutan_situbondo_v1', 'RUTAN KLAS IIB', 'SITUBONDO', '#1E3A8A', '#FFFFFF', '#FACC15'),
    );
    gateSign.position.set(-14.65, 4.4, 0);
    registerPick(gateSign, pick, pickables);

    g.add(roofN, roofS, roofW, roofE, courtOuter, courtInner, gateHeader, gateSign);
    group.add(g);
  }

  // ==================== B18: EX-STASIUN SITUBONDO KOTA (CAGAR BUDAYA STAATSSPOORWEGEN) ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B18';
    g.position.set(70, 0, -32);
    const pick = makePick('B18', '🚂 Ex-Stasiun Situbondo Kota', 'Bangunan Indische era Staatsspoorwegen di Jl. Hasanudin + Seblak Rakyat');

    const apron = new THREE.Mesh(mats.box(24, 0.18, 12.5), mats.matCobble);
    apron.position.set(0, 0.09, 0);
    apron.receiveShadow = true;
    registerPick(apron, pick, pickables);

    // Historic Indische Colonial Station Hall (tall white walls, grey plinth, tall shuttered arches)
    const stationBody = new THREE.Mesh(mats.box(15.2, 4.8, 6.8), mats.matWhite);
    stationBody.position.set(-2.4, 2.55, 0.6);
    stationBody.castShadow = true;
    stationBody.receiveShadow = true;
    registerPick(stationBody, pick, pickables);

    const plinth = new THREE.Mesh(mats.box(15.6, 0.9, 7.2), mats.matStoneWall);
    plinth.position.set(-2.4, 0.55, 0.6);

    // Classic steeply pitched Indische hip terracotta roof (aligned strictly to rectangular walls!)
    const stRoof = makeHipRoof(mats, 16.4, 8.2, 2.7, mats.matTerracotta);
    stRoof.position.set(-2.4, 6.25, 0.6);

    // Iron Platform Canopy facing North (Jl. Hasanudin)
    const canopy = new THREE.Mesh(mats.box(15.8, 0.18, 3.2), mats.solid('#334155', 0.45, 0.55));
    canopy.position.set(-2.4, 3.85, -3.9);
    canopy.rotation.x = -0.14;
    canopy.castShadow = true;

    const sign = new THREE.Mesh(
      mats.box(7.8, 1.05, 0.18),
      mats.sign('ex_stasiun_v1', 'STASIUN SITUBONDO', 'CAGAR BUDAYA · DAOP 9', '#1E293B', '#FFFFFF', '#F59E0B'),
    );
    sign.position.set(-2.4, 4.7, -4.4);
    sign.rotation.y = Math.PI;
    registerPick(sign, pick, pickables);

    // Tall colonial louvered doors & windows on BOTH front (North) and back (South) + West gable!
    const doorSpecs: InstSpec[] = [];
    for (const dx of [-7.0, -4.0, -1.0, 2.0]) {
      doorSpecs.push({ pos: [dx, 1.85, -2.84] });
      doorSpecs.push({ pos: [dx, 2.25, 4.05] });
    }
    doorSpecs.push({ pos: [-10.05, 2.25, 0.6], rotY: Math.PI / 2 });
    addInstanced(g, mats.box(1.35, 2.5, 0.14), mats.matWoodDark, doorSpecs);

    // Neighboring Seblak Rakyat Kiosk on the east end
    const seblakBody = new THREE.Mesh(mats.box(5.6, 3.3, 5.2), mats.solid('#FEF3C7', 0.85));
    seblakBody.position.set(8.6, 1.75, 0.5);
    seblakBody.castShadow = true;
    const seblakRoof = new THREE.Mesh(mats.cone(4.4, 1.5, 4), mats.solid('#B91C1C', 0.68));
    seblakRoof.rotation.y = Math.PI / 4;
    seblakRoof.position.set(8.6, 4.15, 0.5);
    const seblakSign = new THREE.Mesh(
      mats.box(4.6, 0.85, 0.14),
      mats.sign('seblak_rakyat_v1', 'SEBLAK RAKYAT', 'JL. HASANUDIN', '#B91C1C', '#FFFFFF', '#FDE047'),
    );
    seblakSign.position.set(8.6, 3.1, -2.2);
    seblakSign.rotation.y = Math.PI;
    g.add(apron, plinth, stationBody, stRoof, canopy, sign, seblakBody, seblakRoof, seblakSign);

    // Revitalization Tiers for proj_stasiun_heritage (Lv 1: Historic Rails, Lv 2: Vintage Railcar, Lv 3: Heritage Cafe!)
    const tier1 = new THREE.Group();
    const rail1 = new THREE.Mesh(mats.box(18.0, 0.12, 0.16), mats.matDarkMetal);
    rail1.position.set(-2.0, 0.24, -4.9);
    const rail2 = new THREE.Mesh(mats.box(18.0, 0.12, 0.16), mats.matDarkMetal);
    rail2.position.set(-2.0, 0.24, -5.8);
    const tieSpecs: InstSpec[] = [];
    for (let rx = -10.5; rx <= 6.5; rx += 0.9) {
      tieSpecs.push({ pos: [rx, 0.2, -5.35] });
    }
    addInstanced(tier1, mats.box(0.24, 0.1, 1.45), mats.matWoodDark, tieSpecs);
    tier1.add(rail1, rail2);
    g.add(tier1);
    addUpgradeTier('proj_stasiun_heritage', tier1);

    const tier2 = new THREE.Group();
    // Classic Vintage Heritage Passenger Carriage on display!
    const carBody = new THREE.Mesh(mats.box(8.8, 2.35, 2.2), mats.solid('#1E3A5F', 0.48, 0.2));
    carBody.position.set(-2.5, 1.75, -5.35);
    carBody.castShadow = true;
    const carRoof = new THREE.Mesh(mats.box(9.2, 0.35, 2.45), mats.matGold);
    carRoof.position.set(-2.5, 3.05, -5.35);
    const carStripe = new THREE.Mesh(mats.box(8.9, 0.32, 2.26), mats.matGold);
    carStripe.position.set(-2.5, 1.25, -5.35);
    tier2.add(carBody, carRoof, carStripe);
    g.add(tier2);
    addUpgradeTier('proj_stasiun_heritage', tier2);

    const tier3 = new THREE.Group();
    // Outdoor Heritage Cafe Umbrellas & Warm Gallery String Lamps
    for (const ux of [-8.5, 3.5]) {
      const pole = new THREE.Mesh(mats.cyl(0.06, 0.06, 2.4, 6), mats.matWoodDark);
      pole.position.set(ux, 1.35, -3.5);
      const umb = new THREE.Mesh(mats.cone(1.5, 0.55, 8), mats.solid('#D97706', 0.65));
      umb.position.set(ux, 2.65, -3.5);
      tier3.add(pole, umb);
    }
    g.add(tier3);
    addUpgradeTier('proj_stasiun_heritage', tier3);

    group.add(g);
  }

  parent.add(group);
  return { group, upgradeGroups, festivalGroup, lampGlowHalos, disposables };
}
