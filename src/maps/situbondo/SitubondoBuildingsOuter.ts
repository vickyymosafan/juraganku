import * as THREE from 'three';
import { addInstanced, type InstSpec, type MaterialLibrary } from '../../scene/materials';
import {
  buildIndonesianNeighborhood,
  type HouseBlueprintSpec,
} from '../../scene/world/BuildingBlueprints';
import {
  addParkedMotorbikes,
  buildStaticParkedCar,
  makeHipRoof,
} from './SitubondoBuildings';
import { buildSitubondoVegetation } from './SitubondoVegetation';
import type { SitubondoBuildingId, SitubondoPick, SitubondoProjectId } from './types';

export interface OuterBuildingsResult {
  group: THREE.Group;
  upgradeGroups: Partial<Record<SitubondoProjectId, THREE.Group[]>>;
  steamOrigins: THREE.Vector3[];
  barberPole: THREE.Object3D | null;
}

function makePick(id: SitubondoBuildingId, label: string, sublabel: string): SitubondoPick {
  return { kind: 'building', id, label, sublabel };
}

function registerPick(obj: THREE.Object3D, pick: SitubondoPick, pickables: THREE.Object3D[]) {
  obj.userData.pick = pick;
  pickables.push(obj);
}

/**
 * Photorealistic Map 1 Distrik Kalibaru-Grade Indonesian Ruko / Eatery / Shopfront Builder:
 * - Stone plinth, textured plaster body, corner pilasters & cornice trim
 * - Recessed glowing ground-floor storefront (`matShopInteriorGlow` + glass + dark-metal mullions + rolling door)
 * - Striped fabric awning with steel brackets & porch sconce light
 * - Optional 2nd-floor balcony with wrought-iron railing, teak louver sunscreens (`matTeakLouver`), 4-sided framed windows & AC units
 * - True rectangular hip `matTerracotta` roof (or flat modern parapet / curved Minangkabau Gonjong roof!)
 */
function buildShopBlock(
  parent: THREE.Object3D,
  mats: MaterialLibrary,
  opts: {
    x: number;
    z: number;
    w: number;
    d: number;
    h: number;
    rotY: number;
    wallColor: string;
    roofColor: string;
    signKey: string;
    signTitle: string;
    signSub: string;
    signBg: string;
    signAccent: string;
    pick: SitubondoPick;
    pickables: THREE.Object3D[];
    flatRoof?: boolean;
    gonjongRoof?: boolean;
    withOutdoorTables?: boolean;
    withBikes?: boolean;
  },
) {
  const b = new THREE.Group();
  b.position.set(opts.x, 0, opts.z);
  b.rotation.y = opts.rotY;

  // Cobblestone Forecourt + Concrete Terrace Step
  const pad = new THREE.Mesh(mats.box(opts.w + 1.8, 0.14, opts.d + 2.4), mats.matCobble);
  pad.position.set(0, 0.07, 0.5);
  pad.receiveShadow = true;

  const plinth = new THREE.Mesh(mats.box(opts.w + 0.24, 0.45, opts.d + 0.24), mats.matStoneWall);
  plinth.position.set(0, 0.34, 0);

  // Main Plastered Building Mass
  const body = new THREE.Mesh(mats.box(opts.w, opts.h, opts.d), mats.solid(opts.wallColor, 0.84));
  body.position.set(0, 0.14 + opts.h / 2, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  registerPick(body, opts.pick, opts.pickables);

  // Corner Structural Pilasters & Horizontal Cornice Molding
  addInstanced(b, mats.box(0.32, opts.h + 0.05, 0.32), mats.matWhite, [
    { pos: [-opts.w / 2 + 0.08, 0.14 + opts.h / 2, opts.d / 2 - 0.08] },
    { pos: [opts.w / 2 - 0.08, 0.14 + opts.h / 2, opts.d / 2 - 0.08] },
    { pos: [-opts.w / 2 + 0.08, 0.14 + opts.h / 2, -opts.d / 2 + 0.08] },
    { pos: [opts.w / 2 - 0.08, 0.14 + opts.h / 2, -opts.d / 2 + 0.08] },
  ]);

  const trim = new THREE.Mesh(mats.box(opts.w + 0.48, 0.3, opts.d + 0.48), mats.solid(opts.signBg, 0.54));
  trim.position.set(0, 0.14 + opts.h, 0);
  trim.castShadow = true;

  // Recessed Warm-Lit Ground-Floor Storefront + Clear Glass + Dark-Metal Mullions + Side Rolling Door
  const shopGlow = new THREE.Mesh(mats.box(opts.w * 0.56, 2.25, 0.12), mats.matShopInteriorGlow);
  shopGlow.position.set(-opts.w * 0.12, 1.38, opts.d / 2 + 0.02);
  const shopGlass = new THREE.Mesh(mats.box(opts.w * 0.58, 2.3, 0.08), mats.matGlassClear);
  shopGlass.position.set(-opts.w * 0.12, 1.38, opts.d / 2 + 0.08);
  const shopFrame = new THREE.Mesh(mats.box(opts.w * 0.62, 2.44, 0.09), mats.matDarkMetal);
  shopFrame.position.set(-opts.w * 0.12, 1.38, opts.d / 2 + 0.01);

  const rollingDoor = new THREE.Mesh(mats.box(opts.w * 0.24, 2.35, 0.12), mats.matRollingDoor);
  rollingDoor.position.set(opts.w * 0.32, 1.36, opts.d / 2 + 0.04);

  // Striped Shopfront Awning + Steel Support Rods + Warm Porch Sconce
  const awningY = Math.min(opts.h - 0.9, 3.18);
  const awning = new THREE.Mesh(mats.box(opts.w * 0.94, 0.14, 1.85), mats.awning(opts.signBg, '#FFF8EC'));
  awning.position.set(0, awningY, opts.d / 2 + 0.85);
  awning.rotation.x = 0.22;
  awning.castShadow = true;
  const sconce = new THREE.Mesh(mats.sphere(0.14, 8, 6), mats.matLampBulb);
  sconce.position.set(opts.w * 0.28, awningY - 0.35, opts.d / 2 + 0.18);

  // Framed Reflective Windows on Side & Rear Walls (Zero Blank Sides!)
  const sideWinFrames: InstSpec[] = [];
  const sideWinPanes: InstSpec[] = [];
  for (const sy of opts.h > 5.2 ? [1.9, opts.h - 1.3] : [1.9]) {
    sideWinFrames.push(
      { pos: [-opts.w / 2 - 0.04, sy, 0], rotY: Math.PI / 2 },
      { pos: [opts.w / 2 + 0.04, sy, 0], rotY: Math.PI / 2 },
      { pos: [0, sy, -opts.d / 2 - 0.04] },
    );
    sideWinPanes.push(
      { pos: [-opts.w / 2 - 0.06, sy, 0], rotY: Math.PI / 2 },
      { pos: [opts.w / 2 + 0.06, sy, 0], rotY: Math.PI / 2 },
      { pos: [0, sy, -opts.d / 2 - 0.06] },
    );
  }
  addInstanced(b, mats.box(1.65, 1.32, 0.1), mats.matDarkMetal, sideWinFrames);
  addInstanced(b, mats.box(1.42, 1.12, 0.12), mats.matWindowGlow, sideWinPanes);

  // Outdoor AC Condenser Box on side wall
  const acUnit = new THREE.Mesh(mats.box(0.45, 0.58, 0.78), mats.matWhite);
  acUnit.position.set(opts.w / 2 + 0.24, 2.75, opts.d * 0.2);
  b.add(acUnit);

  // 2nd-Floor Balcony, Wrought-Iron Railing, Teak Louvers & Upper Framed Windows!
  if (opts.h > 5.2) {
    const balcY = 3.55;
    const balcSlab = new THREE.Mesh(mats.box(opts.w * 0.94, 0.16, 1.05), mats.matConcrete);
    balcSlab.position.set(0, balcY, opts.d / 2 + 0.42);
    const balcRail = new THREE.Mesh(mats.box(opts.w * 0.9, 0.68, 0.08), mats.matDarkMetal);
    balcRail.position.set(0, balcY + 0.42, opts.d / 2 + 0.9);
    const teakLouver = new THREE.Mesh(mats.box(opts.w * 0.24, 1.65, 0.14), mats.matTeakLouver);
    teakLouver.position.set(opts.w * 0.3, opts.h - 1.55, opts.d / 2 + 0.08);
    const glass2Frame = new THREE.Mesh(mats.box(opts.w * 0.5, 1.5, 0.12), mats.matDarkMetal);
    glass2Frame.position.set(-opts.w * 0.14, opts.h - 1.55, opts.d / 2 + 0.03);
    const glass2 = new THREE.Mesh(mats.box(opts.w * 0.46, 1.32, 0.14), mats.matWindowGlow);
    glass2.position.set(-opts.w * 0.14, opts.h - 1.55, opts.d / 2 + 0.06);
    b.add(balcSlab, balcRail, teakLouver, glass2Frame, glass2);
  }

  // Crisp Readable Fascia Signboard (mounted cleanly ABOVE balcony & windows — ZERO obstruction!)
  const signY = opts.h > 5.2 ? opts.h - 0.15 : Math.min(opts.h - 0.1, 3.85);
  const signZ = opts.h > 5.2 ? opts.d / 2 + 0.36 : opts.d / 2 + 0.22;
  const sign = new THREE.Mesh(
    mats.box(Math.min(opts.w - 0.6, 6.4), 1.15, 0.2),
    mats.sign(opts.signKey, opts.signTitle, opts.signSub, opts.signBg, '#FFFFFF', opts.signAccent),
  );
  sign.position.set(0, signY, signZ);
  registerPick(sign, opts.pick, opts.pickables);

  // Authentic Roof Architecture (True Rectangular Hip Terracotta / Flat Parapet / Sculpted Minangkabau Gonjong!)
  if (opts.flatRoof) {
    const parapet = new THREE.Mesh(mats.box(opts.w + 0.26, 0.65, opts.d + 0.26), mats.solid(opts.roofColor, 0.68));
    parapet.position.set(0, 0.14 + opts.h + 0.36, 0);
    parapet.castShadow = true;
    const toren = new THREE.Mesh(mats.cyl(0.58, 0.62, 1.15, 10), mats.solid('#F97316', 0.45));
    toren.position.set(-opts.w * 0.28, 0.14 + opts.h + 0.95, -opts.d * 0.2);
    b.add(parapet, toren);
  } else if (opts.gonjongRoof) {
    // Authentic Sculpted Minangkabau Gonjong Roof for RM Padang Pagi Sore (swept pitched terracotta + twin upturned peaks!)
    const baseRoof = makeHipRoof(mats, opts.w + 1.2, opts.d + 1.2, 2.0, mats.matTerracotta);
    baseRoof.position.set(0, 0.14 + opts.h + 1.05, 0);
    const ridgeBeam = new THREE.Mesh(mats.box(opts.w * 0.72, 0.38, 0.38), mats.matWoodDark);
    ridgeBeam.position.set(0, 0.14 + opts.h + 2.08, 0);
    for (const side of [-1, 1]) {
      const horn = new THREE.Mesh(mats.box(2.4, 0.95, 1.55), mats.matTerracotta);
      horn.position.set(side * (opts.w * 0.32), 0.14 + opts.h + 2.45, 0);
      horn.rotation.z = side * 0.56;
      horn.castShadow = true;
      const tip = new THREE.Mesh(mats.cone(0.32, 1.1, 4), mats.matGold);
      tip.position.set(side * (opts.w * 0.42), 0.14 + opts.h + 3.35, 0);
      tip.rotation.z = -side * 0.22;
      b.add(horn, tip);
    }
    b.add(baseRoof, ridgeBeam);
  } else {
    const roof = makeHipRoof(mats, opts.w + 1.1, opts.d + 1.1, 2.25, mats.matTerracotta);
    roof.position.set(0, 0.14 + opts.h + 1.18, 0);
    b.add(roof);
  }

  // Optional Outdoor Cafe Tables & Chairs on Forecourt
  if (opts.withOutdoorTables) {
    for (const tx of [-opts.w * 0.25, opts.w * 0.25]) {
      const tbl = new THREE.Mesh(mats.cyl(0.55, 0.55, 0.08, 10), mats.matWood);
      tbl.position.set(tx, 0.84, opts.d / 2 + 1.25);
      const leg = new THREE.Mesh(mats.cyl(0.05, 0.06, 0.7, 6), mats.matDarkMetal);
      leg.position.set(tx, 0.46, opts.d / 2 + 1.25);
      b.add(tbl, leg);
    }
  }

  // Optional Parked Customer Motorbikes neatly parked on forecourt edge
  if (opts.withBikes) {
    addParkedMotorbikes(b, mats, [
      { x: -opts.w * 0.32, y: 0.14, z: opts.d / 2 + 1.45, rotY: 0.35, color: '#1F2937' },
      { x: -opts.w * 0.14, y: 0.14, z: opts.d / 2 + 1.45, rotY: 0.25, color: '#DC2626' },
    ]);
  }

  b.add(pad, plinth, body, trim, shopFrame, shopGlow, shopGlass, rollingDoor, awning, sconce, sign);
  parent.add(b);
  return b;
}

/**
 * Builds the remaining 13 REA-audited real buildings (B08, B09, B10, B12, B13, B15, B16, B19, B20, B21, B22)
 * with Map 1 Distrik Kalibaru photorealistic PBR detail, full neighborhood housing via `buildIndonesianNeighborhood`,
 * and realistic Banyan / Palm / Tropical vegetation via `buildSitubondoVegetation`!
 */
export function buildSitubondoOuterBuildings(
  parent: THREE.Object3D,
  mats: MaterialLibrary,
  pickables: THREE.Object3D[],
): OuterBuildingsResult {
  const group = new THREE.Group();
  group.name = 'situbondo_outer_buildings';
  const upgradeGroups: Partial<Record<SitubondoProjectId, THREE.Group[]>> = {};
  const steamOrigins: THREE.Vector3[] = [];
  let barberPole: THREE.Object3D | null = null;

  const addUpgradeTier = (projId: SitubondoProjectId, tierGroup: THREE.Group) => {
    tierGroup.userData.dynamic = true;
    tierGroup.visible = false;
    if (!upgradeGroups[projId]) upgradeGroups[projId] = [];
    upgradeGroups[projId]!.push(tierGroup);
  };

  // ==================== B08: SD ISLAM AL-ABROR (NORTH OF MASJID AGUNG AL-ABROR) ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B08';
    g.position.set(-61, 0, -17);
    const pick = makePick('B08', '🏫 SD Islam Al-Abror', 'Gedung sekolah 2 lantai beratap limasan terakota oranye utara Masjid Al-Abror');

    const yard = new THREE.Mesh(mats.box(21.0, 0.16, 17.0), mats.matCobble);
    yard.position.set(0, 0.08, 0);
    yard.receiveShadow = true;

    const plinth = new THREE.Mesh(mats.box(16.2, 0.45, 12.8), mats.matStoneWall);
    plinth.position.set(-0.8, 0.34, 0);

    const body = new THREE.Mesh(mats.box(15.6, 5.8, 12.2), mats.matPlaster);
    body.position.set(-0.8, 3.15, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    registerPick(body, pick, pickables);

    // 2nd-floor Corridor Balcony + Veranda Columns + Green School Cornice
    const balcSlab = new THREE.Mesh(mats.box(1.35, 0.2, 12.4), mats.matConcrete);
    balcSlab.position.set(7.55, 3.15, 0);
    const balcRail = new THREE.Mesh(mats.box(0.1, 0.92, 12.2), mats.solid('#15803D', 0.55));
    balcRail.position.set(8.15, 3.7, 0);
    for (const cz of [-5.6, -2.8, 0, 2.8, 5.6]) {
      const col = new THREE.Mesh(mats.cyl(0.18, 0.2, 5.8, 8), mats.matWhite);
      col.position.set(8.05, 3.1, cz);
      col.castShadow = true;
      g.add(col);
    }

    const trim = new THREE.Mesh(mats.box(17.4, 0.36, 12.8), mats.solid('#15803D', 0.55));
    trim.position.set(-0.2, 6.1, 0);

    // Distinct Large Orange-Terracotta Limasan School Roof (directly matches REA sat_west!)
    const roof = makeHipRoof(mats, 18.6, 14.2, 2.95, mats.matTerracotta);
    roof.position.set(-0.2, 7.65, 0);
    registerPick(roof.children[0], pick, pickables);

    const sign = new THREE.Mesh(
      mats.box(0.22, 1.08, 7.2),
      mats.sign('sd_al_abror_v1', 'SD ISLAM AL-ABROR', 'SITUBONDO · KOTA SANTRI', '#15803D', '#FFFFFF', '#FDE047'),
    );
    sign.position.set(8.35, 5.15, 0);

    // Classroom Framed Windows (2 Floors on East, North & South!)
    const winFrames: InstSpec[] = [];
    const winPanes: InstSpec[] = [];
    for (const wy of [1.8, 4.65]) {
      for (const wz of [-4.2, -1.4, 1.4, 4.2]) {
        winFrames.push({ pos: [7.06, wy, wz], rotY: Math.PI / 2 });
        winPanes.push({ pos: [7.1, wy, wz], rotY: Math.PI / 2 });
      }
      for (const wx of [-5.2, -0.8, 3.6]) {
        winFrames.push({ pos: [wx, wy, -6.14] }, { pos: [wx, wy, 6.14] });
        winPanes.push({ pos: [wx, wy, -6.18] }, { pos: [wx, wy, 6.18] });
      }
    }
    addInstanced(g, mats.box(1.62, 1.42, 0.1), mats.matDarkMetal, winFrames);
    addInstanced(g, mats.box(1.42, 1.22, 0.12), mats.matWindowGlow, winPanes);

    g.add(yard, plinth, body, balcSlab, balcRail, trim, roof, sign);
    group.add(g);
  }

  // ==================== B09: RASIO KOPI SITUBONDO & GEROBAK PENTOL BAKAR ARIEF ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B09';
    const pick = makePick('B09', '☕ Rasio Kopi & Pentol Bakar Arief', 'Kafe industrial-tropis & gerobak kuliner sore sudut Pantura');

    buildShopBlock(g, mats, {
      x: -59,
      z: -34.5,
      w: 10.4,
      d: 8.6,
      h: 4.5,
      rotY: Math.PI / 2,
      wallColor: '#F3ECE0',
      roofColor: '#2B3440',
      signKey: 'rasio_kopi_v1',
      signTitle: 'RASIO KOPI',
      signSub: 'KOPI & RUANG KREATIF',
      signBg: '#1E293B',
      signAccent: '#F59E0B',
      pick,
      pickables,
      withOutdoorTables: true,
      withBikes: true,
    });

    // Map 1 Stage-0-Grade Sculpted Wooden Gerobak Pentol Bakar Arief (spoked wheels, glass etalase, charcoal grill + live steam!)
    const cart = new THREE.Group();
    cart.position.set(-55.5, 0.16, -43.2);
    const cartPad = new THREE.Mesh(mats.box(5.6, 0.12, 4.4), mats.matCobble);
    cartPad.position.set(0, 0.02, 0);
    const cartBody = new THREE.Mesh(mats.box(2.9, 1.1, 1.4), mats.matWood);
    cartBody.position.set(0, 0.92, 0);
    cartBody.castShadow = true;
    registerPick(cartBody, pick, pickables);
    const counterTop = new THREE.Mesh(mats.box(3.05, 0.12, 1.54), mats.matWoodDark);
    counterTop.position.set(0, 1.5, 0);
    const etalase = new THREE.Mesh(mats.box(1.3, 0.72, 0.85), mats.matGlassClear);
    etalase.position.set(-0.55, 1.92, 0);
    const grill = new THREE.Mesh(mats.box(0.95, 0.22, 0.65), mats.matDarkMetal);
    grill.position.set(0.72, 1.66, 0);
    const embers = new THREE.Mesh(mats.box(0.78, 0.08, 0.48), mats.matBrakelight);
    embers.position.set(0.72, 1.78, 0);
    for (const wz of [-0.76, 0.76]) {
      const wheel = new THREE.Mesh(mats.torus(0.4, 0.06, 8, 16), mats.matRubber);
      wheel.position.set(0.6, 0.44, wz);
      const rim = new THREE.Mesh(mats.torus(0.33, 0.03, 6, 14), mats.matWoodDark);
      rim.position.set(0.6, 0.44, wz);
      cart.add(wheel, rim);
    }
    const cartCanopy = new THREE.Mesh(mats.box(4.8, 0.16, 3.4), mats.awning('#D97706', '#FFF7ED'));
    cartCanopy.position.set(0, 3.05, 0);
    cartCanopy.rotation.x = -0.1;
    cartCanopy.castShadow = true;
    for (const [px, pz] of [
      [-1.8, -1.2],
      [1.8, -1.2],
      [-1.8, 1.2],
      [1.8, 1.2],
    ]) {
      const post = new THREE.Mesh(mats.cyl(0.045, 0.05, 2.9, 6), mats.matDarkMetal);
      post.position.set(px, 1.5, pz);
      cart.add(post);
    }
    const stallSign = new THREE.Mesh(
      mats.box(4.1, 0.76, 0.16),
      mats.sign('pentol_arief_v1', 'PENTOL BAKAR ARIEF', 'KULINER ALUN-ALUN', '#9A3412', '#FFFFFF', '#FDE047'),
    );
    stallSign.position.set(0, 3.45, -1.65);
    stallSign.rotation.y = Math.PI;
    cart.add(cartPad, cartBody, counterTop, etalase, grill, embers, cartCanopy, stallSign);
    g.add(cart);
    steamOrigins.push(new THREE.Vector3(-54.8, 2.15, -43.2));

    // Revitalization Tiers for proj_kuliner_barat
    const tier1 = new THREE.Group();
    const deck = new THREE.Mesh(mats.box(5.5, 0.16, 8.2), mats.matWood);
    deck.position.set(-53.2, 0.22, -34.5);
    tier1.add(deck);
    g.add(tier1);
    addUpgradeTier('proj_kuliner_barat', tier1);

    const tier2 = new THREE.Group();
    for (const tz of [-37.0, -32.0]) {
      const umb = new THREE.Mesh(mats.cone(1.5, 0.56, 8), mats.awning('#15803D', '#FFF8EC'));
      umb.position.set(-53.2, 2.6, tz);
      const pole = new THREE.Mesh(mats.cyl(0.05, 0.05, 2.35, 6), mats.matDarkMetal);
      pole.position.set(-53.2, 1.38, tz);
      tier2.add(umb, pole);
    }
    g.add(tier2);
    addUpgradeTier('proj_kuliner_barat', tier2);

    const tier3 = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const bulb = new THREE.Mesh(mats.sphere(0.22, 8, 6), mats.matLampBulb);
      bulb.position.set(-53.2, 3.45, -42.5 + i * 2.1);
      tier3.add(bulb);
    }
    g.add(tier3);
    addUpgradeTier('proj_kuliner_barat', tier3);

    group.add(g);
  }

  // ==================== B10: DGR CANARY, TRADISEA & POS PAUD MATAHARI ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B10';
    const pick = makePick('B10', '🏡 TradiSea, DGR Canary & PAUD Matahari', 'Klaster warga, penginapan & PAUD barat daya Alun-Alun');

    buildShopBlock(g, mats, {
      x: -59,
      z: 30,
      w: 10.5,
      d: 8.2,
      h: 4.5,
      rotY: Math.PI / 2,
      wallColor: '#F5EFE4',
      roofColor: '#9A3412',
      signKey: 'dgr_canary_v1',
      signTitle: 'DGR CANARY',
      signSub: 'DAWUHAN BARAT',
      signBg: '#475569',
      signAccent: '#FACC15',
      pick,
      pickables,
    });
    buildShopBlock(g, mats, {
      x: -59,
      z: 40.5,
      w: 9.8,
      d: 8.2,
      h: 5.5,
      rotY: Math.PI / 2,
      wallColor: '#FDF2F8',
      roofColor: '#64748B',
      signKey: 'tradisea_v1',
      signTitle: 'TRADISEA & PAUD',
      signSub: 'MATAHARI SITUBONDO',
      signBg: '#BE185D',
      signAccent: '#FDE047',
      pick,
      pickables,
    });
    group.add(g);
  }

  // ==================== B12: BANK BRI KC SITUBONDO (WEST OF CANAL BRIDGE) ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B12';
    g.position.set(-93, 0, -68);
    const pick = makePick('B12', '🏦 Bank BRI KC Situbondo', 'Gedung modern 3 lantai biru-perak ber-skylight paralel di barat jembatan kanal');

    const lot = new THREE.Mesh(mats.box(22, 0.16, 19), mats.matCobble);
    lot.position.set(0, 0.08, 1.2);
    lot.receiveShadow = true;

    const tower = new THREE.Mesh(mats.box(16.8, 9.8, 13.0), mats.matWhite);
    tower.position.set(0, 5.05, -0.5);
    tower.castShadow = true;
    tower.receiveShadow = true;
    registerPick(tower, pick, pickables);

    // Signature BRI Blue Ribbon + Silver Composite Mullions + Reflective Curtain Wall
    const blueBand = new THREE.Mesh(mats.box(17.3, 1.42, 13.5), mats.solid('#00529B', 0.36, 0.28));
    blueBand.position.set(0, 9.45, -0.5);
    const orangeAccent = new THREE.Mesh(mats.box(17.4, 0.24, 13.6), mats.solid('#F97316', 0.36, 0.2));
    orangeAccent.position.set(0, 8.65, -0.5);
    const glassCurtain = new THREE.Mesh(mats.box(12.6, 6.6, 0.22), mats.matTintedGlass);
    glassCurtain.position.set(0, 4.9, 6.08);
    // Drop-off Lobby Canopy + Columns
    const lobbyCanopy = new THREE.Mesh(mats.box(7.8, 0.32, 3.6), mats.solid('#00529B', 0.38, 0.28));
    lobbyCanopy.position.set(0, 3.45, 7.6);
    lobbyCanopy.castShadow = true;
    for (const cx of [-3.4, 3.4]) {
      const col = new THREE.Mesh(mats.cyl(0.2, 0.22, 3.3, 10), mats.matChrome);
      col.position.set(cx, 1.75, 9.0);
      g.add(col);
    }

    // 6 Parallel Rooftop Skylights distinctly observed in REA sat_west!
    const skylightSpecs: InstSpec[] = [];
    for (const sx of [-5.8, -3.5, -1.2, 1.2, 3.5, 5.8]) {
      skylightSpecs.push({ pos: [sx, 10.25, -0.5], scale: [1.15, 0.56, 9.8] });
    }
    addInstanced(g, mats.box(1, 1, 1), mats.solid('#94A3B8', 0.28, 0.55), skylightSpecs, { castShadow: true });

    const sign = new THREE.Mesh(
      mats.box(8.8, 1.24, 0.24),
      mats.sign('bank_bri_v1', 'BANK BRI KC SITUBONDO', 'MELAYANI DENGAN SETULUS HATI', '#00529B', '#FFFFFF', '#F97316'),
    );
    sign.position.set(0, 9.15, 6.35);
    registerPick(sign, pick, pickables);

    // Tall Roadside Illuminated BRI Totem + Parked Customer Car
    const totem = new THREE.Mesh(
      mats.box(1.6, 5.6, 0.55),
      mats.sign('bri_totem_v1', 'BRI', 'ATM 24 JAM', '#00529B', '#FFFFFF', '#F97316'),
    );
    totem.position.set(9.2, 2.9, 8.8);
    totem.castShadow = true;
    buildStaticParkedCar(g, mats, -6.2, 0.16, 8.2, 0, '#F8FAFC');

    g.add(lot, tower, blueBand, orangeAccent, glassCurtain, lobbyCanopy, sign, totem);
    group.add(g);
  }

  // ==================== B13: KANTOR SATPOL-PP KAB. SITUBONDO & SDN 6 DAWUHAN ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B13';
    const pick = makePick('B13', '🛡️ Kantor SATPOL-PP & SDN 6 Dawuhan', 'Kompleks pemerintahan & sekolah di sisi barat Saluran Bantongan');

    buildShopBlock(g, mats, {
      x: -93,
      z: -24,
      w: 15.0,
      d: 11.5,
      h: 5.5,
      rotY: Math.PI / 2,
      wallColor: '#EFECE6',
      roofColor: '#9A3412',
      signKey: 'satpol_pp_v1',
      signTitle: 'KANTOR SATPOL-PP',
      signSub: 'KAB. SITUBONDO',
      signBg: '#1E3A5F',
      signAccent: '#FACC15',
      pick,
      pickables,
    });
    buildStaticParkedCar(g, mats, -85.2, 0.14, -24, Math.PI / 2, '#1E3A5F');

    buildShopBlock(g, mats, {
      x: -93,
      z: -6,
      w: 16.5,
      d: 10.5,
      h: 4.5,
      rotY: Math.PI / 2,
      wallColor: '#FEF9EF',
      roofColor: '#94A3B8',
      signKey: 'sdn6_dawuhan_v1',
      signTitle: 'SDN 6 DAWUHAN',
      signSub: 'SITUBONDO',
      signBg: '#0F766E',
      signAccent: '#FDE047',
      pick,
      pickables,
    });
    group.add(g);
  }

  // ==================== B15: DINAS PERPUSTAKAAN DAN KEARSIPAN KAB. SITUBONDO ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B15';
    g.position.set(-33, 0, 67);
    const pick = makePick('B15', '📚 Dinas Perpustakaan & Kearsipan', 'Gedung 2 lantai beratap limasan gelap di Jl. Kartini (barat Pendopo)');

    const lot = new THREE.Mesh(mats.box(19.6, 0.16, 16.2), mats.matCobble);
    lot.position.set(0, 0.08, 0);
    lot.receiveShadow = true;

    const plinth = new THREE.Mesh(mats.box(16.2, 0.45, 11.4), mats.matStoneWall);
    plinth.position.set(0, 0.34, 0.8);

    const body = new THREE.Mesh(mats.box(15.6, 5.8, 10.8), mats.matPlaster);
    body.position.set(0, 3.05, 0.8);
    body.castShadow = true;
    body.receiveShadow = true;
    registerPick(body, pick, pickables);

    // Front Colonnaded Civic Entry Porch facing North onto Jl. Kartini
    const porchRoof = new THREE.Mesh(mats.box(6.8, 0.4, 2.8), mats.matWhite);
    porchRoof.position.set(0, 3.85, -5.6);
    porchRoof.castShadow = true;
    for (const px of [-2.8, 2.8]) {
      const col = new THREE.Mesh(mats.cyl(0.22, 0.25, 3.6, 10), mats.matWhite);
      col.position.set(px, 1.95, -6.6);
      col.castShadow = true;
      g.add(col);
    }

    const trim = new THREE.Mesh(mats.box(16.2, 0.34, 11.4), mats.solid('#1E3A8A', 0.52));
    trim.position.set(0, 6.0, 0.8);
    const roof = makeHipRoof(mats, 17.6, 12.6, 2.55, mats.matTerracotta);
    roof.position.set(0, 7.35, 0.8);

    const perpusFrames: InstSpec[] = [];
    const perpusPanes: InstSpec[] = [];
    for (const wy of [2.0, 4.55]) {
      for (const wx of [-5.2, 0, 5.2]) {
        perpusFrames.push({ pos: [wx, wy, -4.64] }, { pos: [wx, wy, 6.24] });
        perpusPanes.push({ pos: [wx, wy, -4.68] }, { pos: [wx, wy, 6.28] });
      }
      for (const wz of [-1.8, 3.2]) {
        perpusFrames.push({ pos: [-7.84, wy, wz], rotY: Math.PI / 2 }, { pos: [7.84, wy, wz], rotY: Math.PI / 2 });
        perpusPanes.push({ pos: [-7.88, wy, wz], rotY: Math.PI / 2 }, { pos: [7.88, wy, wz], rotY: Math.PI / 2 });
      }
    }
    addInstanced(g, mats.box(1.85, 1.55, 0.12), mats.matDarkMetal, perpusFrames);
    addInstanced(g, mats.box(1.62, 1.32, 0.14), mats.matWindowGlow, perpusPanes);

    const sign = new THREE.Mesh(
      mats.box(9.0, 1.15, 0.22),
      mats.sign('dinas_perpus_v1', 'DINAS PERPUSTAKAAN', 'DAN KEARSIPAN SITUBONDO', '#1E3A8A', '#FFFFFF', '#FDE047'),
    );
    sign.position.set(0, 4.75, -6.95);
    sign.rotation.y = Math.PI;
    registerPick(sign, pick, pickables);

    g.add(lot, plinth, body, porchRoof, trim, roof, sign);

    // Revitalization Tiers for proj_perpustakaan
    const tier1 = new THREE.Group();
    const bookRack = new THREE.Mesh(mats.box(4.4, 1.8, 0.9), mats.matWood);
    bookRack.position.set(-5.2, 1.05, -6.6);
    tier1.add(bookRack);
    g.add(tier1);
    addUpgradeTier('proj_perpustakaan', tier1);

    const tier2 = new THREE.Group();
    const readRoof = new THREE.Mesh(mats.cone(2.8, 1.35, 6), mats.matTerracotta);
    readRoof.position.set(5.4, 3.15, -6.4);
    const readFloor = new THREE.Mesh(mats.cyl(2.4, 2.5, 0.25, 6), mats.matWood);
    readFloor.position.set(5.4, 0.22, -6.4);
    tier2.add(readRoof, readFloor);
    g.add(tier2);
    addUpgradeTier('proj_perpustakaan', tier2);

    const tier3 = new THREE.Group();
    const kiosk = new THREE.Mesh(
      mats.box(2.4, 2.2, 0.4),
      mats.sign('arsip_digital_v1', 'ARSIP DIGITAL', 'WI-FI LITERASI', '#0F766E', '#FFFFFF', '#FDE047'),
    );
    kiosk.position.set(0, 1.3, -7.8);
    kiosk.rotation.y = Math.PI;
    tier3.add(kiosk);
    g.add(tier3);
    addUpgradeTier('proj_perpustakaan', tier3);

    group.add(g);
  }

  // ==================== B16: BLOK TENGGARA (ES TEH, ROCKET CHICKEN & APOTEK) ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B16';
    const pick = makePick('B16', '🍗 Blok Tenggara Jl. Cendrawasih', 'Es Teh Indonesia, Rocket Chicken, Apotek Cendrawasih & Diponegoro');

    buildShopBlock(g, mats, {
      x: 36,
      z: 63,
      w: 10.4,
      d: 9.2,
      h: 4.8,
      rotY: Math.PI,
      wallColor: '#F0FDF4',
      roofColor: '#15803D',
      signKey: 'esteh_situbondo_v1',
      signTitle: 'ES TEH INDONESIA',
      signSub: 'ALUN-ALUN SITUBONDO',
      signBg: '#15803D',
      signAccent: '#FDE047',
      pick,
      pickables,
      withOutdoorTables: true,
    });
    buildShopBlock(g, mats, {
      x: 61,
      z: 70,
      w: 11.2,
      d: 9.5,
      h: 6.4,
      rotY: -Math.PI / 2,
      wallColor: '#FEF2F2',
      roofColor: '#B91C1C',
      signKey: 'rocket_chicken_v1',
      signTitle: 'ROCKET CHICKEN',
      signSub: 'SITUBONDO',
      signBg: '#DC2626',
      signAccent: '#FDE047',
      pick,
      pickables,
      flatRoof: true,
      withBikes: true,
    });
    buildShopBlock(g, mats, {
      x: 61,
      z: 82,
      w: 10.0,
      d: 8.8,
      h: 5.5,
      rotY: -Math.PI / 2,
      wallColor: '#EFF6FF',
      roofColor: '#1D4ED8',
      signKey: 'apotek_cendra_v1',
      signTitle: 'APOTEK CENDRAWASIH',
      signSub: '24 JAM · SITUBONDO',
      signBg: '#1D4ED8',
      signAccent: '#86EFAC',
      pick,
      pickables,
    });
    buildShopBlock(g, mats, {
      x: 76,
      z: 58,
      w: 10.6,
      d: 8.6,
      h: 5.4,
      rotY: -0.65,
      wallColor: '#F8FAFC',
      roofColor: '#0F766E',
      signKey: 'apotek_dipo_v1',
      signTitle: 'APOTEK DIPONEGORO',
      signSub: 'JL. A. JAKFAR',
      signBg: '#0F766E',
      signAccent: '#FDE047',
      pick,
      pickables,
    });
    group.add(g);
  }

  // ==================== B19: RUSIBON CAR WASH & BELIKOPI SITUBONDO ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B19';
    const pick = makePick('B19', '🥤 Rusibon Car Wash & Belikopi Situbondo', 'Koridor timur selatan Jl. A. Jakfar');

    // Open Steel-Truss Car Wash Bay + Wet Glossy Wash Floor + Water Tank + 2 Realistic Clearcoat Cars!
    const cwPad = new THREE.Mesh(mats.box(12.8, 0.18, 10.8), mats.matCeramicTile);
    cwPad.position.set(61, 0.09, 17.5);
    cwPad.receiveShadow = true;
    registerPick(cwPad, pick, pickables);
    const cwCanopy = new THREE.Mesh(mats.box(12.0, 0.24, 9.8), mats.solid('#1E40AF', 0.42, 0.42));
    cwCanopy.position.set(61, 3.85, 17.5);
    cwCanopy.castShadow = true;
    for (const [px, pz] of [
      [55.6, 13.0],
      [66.4, 13.0],
      [55.6, 22.0],
      [66.4, 22.0],
    ]) {
      const col = new THREE.Mesh(mats.box(0.28, 3.8, 0.28), mats.matDarkMetal);
      col.position.set(px, 1.95, pz);
      col.castShadow = true;
      g.add(col);
    }
    const cwSign = new THREE.Mesh(
      mats.box(0.2, 0.98, 7.6),
      mats.sign('rusibon_cw_v1', 'RUSIBON CAR WASH', 'CUCI HIDROLIK · JL. A. JAKFAR', '#1E3A8A', '#FFFFFF', '#38BDF8'),
    );
    cwSign.position.set(54.9, 3.85, 17.5);
    const toren = new THREE.Mesh(mats.cyl(0.7, 0.72, 1.45, 12), mats.matGalonBlue);
    toren.position.set(66.2, 1.1, 14.2);

    buildStaticParkedCar(g, mats, 60.5, 0.18, 15.6, Math.PI, '#E2E8F0');
    buildStaticParkedCar(g, mats, 60.5, 0.18, 19.4, Math.PI, '#DC2626');
    g.add(cwPad, cwCanopy, cwSign, toren);

    buildShopBlock(g, mats, {
      x: 61,
      z: 31,
      w: 10.4,
      d: 9.2,
      h: 5.4,
      rotY: -Math.PI / 2,
      wallColor: '#FFF7ED',
      roofColor: '#9A3412',
      signKey: 'belikopi_v1',
      signTitle: 'BELIKOPI. SITUBONDO',
      signSub: 'KOPI SUSU & ROTI',
      signBg: '#9A3412',
      signAccent: '#FDE047',
      pick,
      pickables,
      withOutdoorTables: true,
      withBikes: true,
    });
    group.add(g);
  }

  // ==================== B20: PEGADAIAN SITUBONDO & DERET KIOS PANTURA UTARA ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B20';
    const pick = makePick('B20', '🏪 Pegadaian & Koridor Pantura Utara', 'Pegadaian, Ayam Geprek Cendrawasih, Toko Kue LANA & Umayumcha');

    buildShopBlock(g, mats, {
      x: -56,
      z: -68,
      w: 14.5,
      d: 11.5,
      h: 6.8,
      rotY: 0,
      wallColor: '#F0FDF4',
      roofColor: '#15803D',
      signKey: 'pegadaian_v1',
      signTitle: 'PEGADAIAN SITUBONDO',
      signSub: 'MENGATASI MASALAH TANPA MASALAH',
      signBg: '#166534',
      signAccent: '#FACC15',
      pick,
      pickables,
      withBikes: true,
    });
    buildShopBlock(g, mats, {
      x: -26,
      z: -67,
      w: 12.2,
      d: 10.2,
      h: 5.4,
      rotY: 0,
      wallColor: '#FFFBEB',
      roofColor: '#B45309',
      signKey: 'geprek_cendra_v1',
      signTitle: 'AYAM GEPREK CENDRAWASIH',
      signSub: 'KULINER PANTURA',
      signBg: '#B91C1C',
      signAccent: '#FDE047',
      pick,
      pickables,
      withOutdoorTables: true,
    });
    buildShopBlock(g, mats, {
      x: -2,
      z: -67,
      w: 12.8,
      d: 10.5,
      h: 6.4,
      rotY: 0,
      wallColor: '#FEF9EE',
      roofColor: '#9A3412',
      signKey: 'toko_kue_lana_v1',
      signTitle: 'TOKO KUE LANA / FORTUN',
      signSub: 'BAHAN KUE & OLEH-OLEH',
      signBg: '#C2410C',
      signAccent: '#FEF08A',
      pick,
      pickables,
      withBikes: true,
    });
    buildShopBlock(g, mats, {
      x: 24,
      z: -67,
      w: 12.0,
      d: 10.2,
      h: 5.8,
      rotY: 0,
      wallColor: '#FDF2F8',
      roofColor: '#334155',
      signKey: 'umayumcha_v1',
      signTitle: 'UMAYUMCHA SITUBONDO',
      signSub: 'DIMSUM & PANGSIT',
      signBg: '#9F1239',
      signAccent: '#FDE047',
      pick,
      pickables,
      withOutdoorTables: true,
    });
    group.add(g);
  }

  // ==================== B21: BLOK KULINER JL. SUCIPTO (RM PADANG GONJONG, DEPOT SARI ASIH, TEA BREAK, ZIBOND) ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B21';
    const pick = makePick('B21', '🍛 Blok Kuliner Jl. Sucipto', 'Depot Sari Asih, RM Padang Pagi Sore, Tea Break, Zibond & Seblak PapaNdut');

    buildShopBlock(g, mats, {
      x: 61,
      z: -69,
      w: 13.0,
      d: 10.2,
      h: 6.8,
      rotY: 0,
      wallColor: '#FEF3C7',
      roofColor: '#991B1B',
      signKey: 'rm_padang_v1',
      signTitle: 'RM PADANG PAGI SORE',
      signSub: 'MASAKAN PADANG PANTURA',
      signBg: '#991B1B',
      signAccent: '#FACC15',
      pick,
      pickables,
      gonjongRoof: true,
      withBikes: true,
    });
    steamOrigins.push(new THREE.Vector3(61, 2.8, -62.5));

    buildShopBlock(g, mats, {
      x: 61,
      z: -83,
      w: 12.2,
      d: 10.0,
      h: 5.6,
      rotY: -Math.PI / 2,
      wallColor: '#FFFBEB',
      roofColor: '#B45309',
      signKey: 'depot_sariasih_v1',
      signTitle: 'DEPOT SARI ASIH',
      signSub: 'KULINER JAWA TIMUR',
      signBg: '#B45309',
      signAccent: '#FEF08A',
      pick,
      pickables,
      withOutdoorTables: true,
    });
    steamOrigins.push(new THREE.Vector3(54.8, 2.5, -83));

    buildShopBlock(g, mats, {
      x: 78,
      z: -69,
      w: 11.2,
      d: 9.8,
      h: 5.4,
      rotY: 0,
      wallColor: '#ECFDF5',
      roofColor: '#0F766E',
      signKey: 'teabreak_v1',
      signTitle: 'TEA BREAK A. YANI',
      signSub: 'BUBBLE TEA & SNACK',
      signBg: '#0F766E',
      signAccent: '#FDE047',
      pick,
      pickables,
      flatRoof: true,
    });

    buildShopBlock(g, mats, {
      x: 36,
      z: -80,
      w: 11.5,
      d: 9.5,
      h: 5.4,
      rotY: Math.PI / 2,
      wallColor: '#F1F5F9',
      roofColor: '#1E293B',
      signKey: 'zibond_barber_v1',
      signTitle: 'ZIBOND BARBERSHOP',
      signSub: '& SEBLAK PAPANDUT',
      signBg: '#1E293B',
      signAccent: '#38BDF8',
      pick,
      pickables,
    });

    // Classic Rotating Barber Pole outside Zibond Barbershop (Map 1 style!)
    const bPole = new THREE.Mesh(mats.cyl(0.14, 0.14, 1.15, 12), mats.awning('#EF4444', '#FFFFFF'));
    bPole.position.set(41.1, 2.25, -76.2);
    bPole.userData.dynamic = true;
    barberPole = bPole;
    g.add(bPole);

    // Revitalization Tiers for proj_kuliner_utara
    const tier1 = new THREE.Group();
    const totem = new THREE.Mesh(
      mats.box(5.4, 1.35, 0.25),
      mats.sign('kuliner_sucipto_arch', 'SENTRA KULINER', 'JL. SUCIPTO · PANTURA', '#B45309', '#FFFFFF', '#FDE047'),
    );
    totem.position.set(48, 5.4, -64.5);
    const p1 = new THREE.Mesh(mats.cyl(0.14, 0.16, 5.4, 8), mats.matDarkMetal);
    p1.position.set(44.2, 2.7, -64.5);
    const p2 = new THREE.Mesh(mats.cyl(0.14, 0.16, 5.4, 8), mats.matDarkMetal);
    p2.position.set(51.8, 2.7, -64.5);
    tier1.add(totem, p1, p2);
    g.add(tier1);
    addUpgradeTier('proj_kuliner_utara', tier1);

    const tier2 = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const lamp = new THREE.Mesh(mats.sphere(0.28, 8, 6), mats.matLampBulb);
      lamp.position.set(55 + i * 5.2, 4.4, -61.2);
      tier2.add(lamp);
    }
    g.add(tier2);
    addUpgradeTier('proj_kuliner_utara', tier2);

    const tier3 = new THREE.Group();
    const pav = new THREE.Mesh(mats.box(7.4, 3.8, 5.4), mats.matPlaster);
    pav.position.set(92, 2.0, -68);
    const pavRoof = makeHipRoof(mats, 8.2, 6.2, 1.9, mats.matTerracotta);
    pavRoof.position.set(92, 4.8, -68);
    const pavSign = new THREE.Mesh(
      mats.box(5.8, 0.9, 0.18),
      mats.sign('pav_oleholeh_v1', 'PAVILIUN OLEH-OLEH', 'KHAS SITUBONDO', '#7C2D12', '#FFFFFF', '#FDE047'),
    );
    pavSign.position.set(92, 3.2, -65.2);
    tier3.add(pav, pavRoof, pavSign);
    g.add(tier3);
    addUpgradeTier('proj_kuliner_utara', tier3);

    group.add(g);
  }

  // ==================== B22: PERMUKIMAN DAWUHAN (MAP 1 FULL 4-ARCHETYPE HOUSES!) & GUNUNG RINGGIT ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B22';
    const pick = makePick('B22', '⛰️ Permukiman Dawuhan & Gunung Ringgit', 'Rumah warga Dawuhan bergenteng terakota & horizon perbukitan Situbondo');

    const archetypes: HouseBlueprintSpec['archetype'][] = ['nusantara', 'minimalis', 'indekos2lt', 'kios'];
    const wallColors = ['#F2E7D5', '#EFECE6', '#F5E6CC', '#E9EFEA', '#F6EDE0', '#F4E5CE'];
    const roofColors = ['#B54B2E', '#9F4228', '#C15435', '#7C3A26', '#3B4B5E'];
    const accentColors = ['#1F5C4A', '#2E5B88', '#7C4F32', '#B45309', '#374151'];

    const houses: HouseBlueprintSpec[] = [];
    const pushHouse = (hx: number, hz: number, rotY: number) => {
      const i = houses.length;
      houses.push({
        x: hx,
        z: hz,
        rotY,
        archetype: archetypes[i % archetypes.length],
        wallColor: wallColors[i % wallColors.length],
        roofColor: roofColors[i % roofColors.length],
        accentColor: accentColors[i % accentColors.length],
      });
    };

    // North Dawuhan houses (facing South)
    for (let hx = -98; hx <= 96; hx += 15) {
      if (Math.abs(hx - 48) < 12 || Math.abs(hx - -76) < 12) continue;
      pushHouse(hx, -96 - (houses.length % 2) * 4, 0);
    }
    // East Dawuhan houses (Kost Barokah, Klinik Kheiria, Riza Kos — facing West)
    for (let hz = -24; hz <= 84; hz += 14) {
      if (Math.abs(hz - -42) < 10 || Math.abs(hz - -52) < 11) continue;
      pushHouse(98 + (houses.length % 2) * 4, hz, -Math.PI / 2);
    }
    // South Dawuhan houses (facing North)
    for (let hx = -96; hx <= 88; hx += 15) {
      if (Math.abs(hx) < 28 || Math.abs(hx - 50) < 12 || Math.abs(hx - -76) < 12) continue;
      pushHouse(hx, 99 + (houses.length % 2) * 4, Math.PI);
    }
    // West Dawuhan houses beyond Bank BRI & SATPOL-PP (facing East)
    for (let hz = -80; hz <= 78; hz += 15) {
      if (Math.abs(hz - -52) < 11 || Math.abs(hz - 50) < 10) continue;
      pushHouse(-115 - (houses.length % 2) * 4, hz, Math.PI / 2);
    }

    // Reuse Map 1's photorealistic 4-archetype Indonesian neighborhood builder (zero bare cubes!)
    buildIndonesianNeighborhood(g, mats, houses);

    // Clickable invisible landmark proxy for B22 selection
    const ringProxy = new THREE.Mesh(mats.box(10, 4, 10), new THREE.MeshBasicMaterial({ visible: false }));
    ringProxy.position.set(98, 2, 10);
    registerPick(ringProxy, pick, pickables);
    g.add(ringProxy);

    // Layered Gunung Ringgit & Perbukitan Baluran Horizon Ring (Situbondo signature coastal mountain silhouette!)
    const hillSpecs: InstSpec[] = [];
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      const dist = 175 + (i % 3) * 26;
      const radius = 36 + (i % 4) * 14;
      const height = 18 + (i % 5) * 9;
      hillSpecs.push({
        pos: [Math.cos(a) * dist, height * 0.22 - 2.0, Math.sin(a) * dist],
        scale: [radius, height, radius * 0.72],
        rotY: a,
        color: i % 2 === 0 ? '#4A6E56' : '#5B7E68',
      });
    }
    addInstanced(g, mats.sphere(1, 10, 6), mats.solid('#FFFFFF', 0.95, 0.0), hillSpecs);
    group.add(g);
  }

  // ==================== REALISTIC BANYAN, ROYAL PALM, TROPICAL TREES & FLOWERING HEDGES ====================
  buildSitubondoVegetation(group, mats);

  parent.add(group);
  return { group, upgradeGroups, steamOrigins, barberPole };
}
