import * as THREE from 'three';
import { buildTropicalTreesInstanced, type TreeSpec } from '../../scene/world/BuildingBlueprints';
import { addInstanced, type InstSpec, type MaterialLibrary } from '../../scene/materials';
import type { SitubondoBuildingId, SitubondoPick, SitubondoProjectId } from './types';

export interface OuterBuildingsResult {
  group: THREE.Group;
  upgradeGroups: Partial<Record<SitubondoProjectId, THREE.Group[]>>;
}

function makePick(id: SitubondoBuildingId, label: string, sublabel: string): SitubondoPick {
  return { kind: 'building', id, label, sublabel };
}

function registerPick(obj: THREE.Object3D, pick: SitubondoPick, pickables: THREE.Object3D[]) {
  obj.userData.pick = pick;
  pickables.push(obj);
}

function makeHipRoof(
  mats: MaterialLibrary,
  width: number,
  depth: number,
  height: number,
  material: THREE.Material,
): THREE.Group {
  const wrap = new THREE.Group();
  const cone = new THREE.Mesh(mats.cone(Math.SQRT1_2, 1, 4), material);
  cone.rotation.y = Math.PI / 4;
  cone.castShadow = true;
  cone.receiveShadow = true;
  wrap.add(cone);
  wrap.scale.set(width, height, depth);
  return wrap;
}

/**
 * Helper to build a detailed Indonesian shophouse / ruko / eatery block with signboard,
 * framed glowing windows, awning, and hip/gable roof.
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
  },
) {
  const b = new THREE.Group();
  b.position.set(opts.x, 0, opts.z);
  b.rotation.y = opts.rotY;

  const pad = new THREE.Mesh(mats.box(opts.w + 1.4, 0.14, opts.d + 1.8), mats.matCobble);
  pad.position.set(0, 0.07, 0.3);
  pad.receiveShadow = true;

  const body = new THREE.Mesh(mats.box(opts.w, opts.h, opts.d), mats.solid(opts.wallColor, 0.82));
  body.position.set(0, 0.14 + opts.h / 2, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  registerPick(body, opts.pick, opts.pickables);

  // Cornice trim
  const trim = new THREE.Mesh(mats.box(opts.w + 0.4, 0.28, opts.d + 0.4), mats.solid(opts.signBg, 0.58));
  trim.position.set(0, 0.14 + opts.h, 0);

  // Awning over storefront (+Z front)
  const awning = new THREE.Mesh(mats.box(opts.w * 0.92, 0.14, 1.65), mats.awning(opts.signBg, '#FFF8EC'));
  awning.position.set(0, Math.min(opts.h - 0.8, 3.15), opts.d / 2 + 0.72);
  awning.rotation.x = 0.2;
  awning.castShadow = true;

  // Front shop windows + door
  const glass = new THREE.Mesh(mats.box(opts.w * 0.65, 1.85, 0.14), mats.matWindowGlow);
  glass.position.set(0, 1.45, opts.d / 2 + 0.05);

  if (opts.h > 5.2) {
    // 2nd floor windows
    const glass2 = new THREE.Mesh(mats.box(opts.w * 0.68, 1.5, 0.14), mats.matWindowGlow);
    glass2.position.set(0, opts.h - 1.45, opts.d / 2 + 0.05);
    b.add(glass2);
  }

  // Crisp readable front signboard
  const sign = new THREE.Mesh(
    mats.box(Math.min(opts.w - 0.5, 6.8), 1.05, 0.18),
    mats.sign(opts.signKey, opts.signTitle, opts.signSub, opts.signBg, '#FFFFFF', opts.signAccent),
  );
  sign.position.set(0, Math.min(opts.h - 0.1, 4.15), opts.d / 2 + 0.16);
  registerPick(sign, opts.pick, opts.pickables);

  if (opts.flatRoof) {
    const parapet = new THREE.Mesh(mats.box(opts.w + 0.2, 0.55, opts.d + 0.2), mats.solid(opts.roofColor, 0.72));
    parapet.position.set(0, 0.14 + opts.h + 0.35, 0);
    b.add(parapet);
  } else {
    const roofR = Math.hypot(opts.w, opts.d) * 0.58;
    const roof = new THREE.Mesh(mats.cone(roofR, 2.2, 4), mats.solid(opts.roofColor, 0.68));
    roof.rotation.y = Math.PI / 4;
    roof.position.set(0, 0.14 + opts.h + 1.15, 0);
    roof.castShadow = true;
    b.add(roof);
  }

  b.add(pad, body, trim, awning, glass, sign);
  parent.add(b);
  return b;
}

/**
 * Builds the remaining 13 REA-audited real buildings (B08, B09, B10, B12, B13, B15, B16, B19, B20, B21, B22)
 * plus the lush tropical tree ring of Alun-Alun Situbondo and distant Gunung Ringgit / Baluran horizon!
 */
export function buildSitubondoOuterBuildings(
  parent: THREE.Object3D,
  mats: MaterialLibrary,
  pickables: THREE.Object3D[],
): OuterBuildingsResult {
  const group = new THREE.Group();
  group.name = 'situbondo_outer_buildings';
  const upgradeGroups: Partial<Record<SitubondoProjectId, THREE.Group[]>> = {};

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
    const pick = makePick('B08', '🏫 SD Islam Al-Abror', 'Sekolah dasar beratap limasan terakota utara Masjid Al-Abror');

    const yard = new THREE.Mesh(mats.box(20, 0.16, 16), mats.matCobble);
    yard.position.set(0, 0.08, 0);
    yard.receiveShadow = true;

    const body = new THREE.Mesh(mats.box(15.6, 5.2, 12.2), mats.solid('#F4EFE4', 0.82));
    body.position.set(-0.6, 2.75, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    registerPick(body, pick, pickables);

    const trim = new THREE.Mesh(mats.box(16.0, 0.35, 12.6), mats.solid('#15803D', 0.6));
    trim.position.set(-0.6, 5.4, 0);

    // Distinct large orange-terracotta limasan school roof (visible in REA rea_sat_west.png!)
    const roof = makeHipRoof(mats, 17.2, 13.8, 2.7, mats.solid('#C96032', 0.68));
    roof.position.set(-0.6, 6.75, 0);
    registerPick(roof.children[0], pick, pickables);

    const sign = new THREE.Mesh(
      mats.box(0.2, 1.05, 6.6),
      mats.sign('sd_al_abror_v1', 'SD ISLAM AL-ABROR', 'SITUBONDO', '#15803D', '#FFFFFF', '#FDE047'),
    );
    sign.position.set(7.35, 4.15, 0);

    // East-facing classroom windows
    const winSpecs: InstSpec[] = [];
    for (const wz of [-4.2, -1.4, 1.4, 4.2]) {
      winSpecs.push({ pos: [7.26, 2.1, wz], rotY: Math.PI / 2 });
    }
    addInstanced(g, mats.box(1.5, 1.4, 0.12), mats.matWindowGlow, winSpecs);

    g.add(yard, body, trim, roof, sign);
    group.add(g);
  }

  // ==================== B09: RASIO KOPI SITUBONDO & PENTOL BAKAR ARIEF ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B09';
    const pick = makePick('B09', '☕ Rasio Kopi & Pentol Bakar Arief', 'Sudut kopi & kuliner sore Jl. KH. Wahid Hasyim × Pantura');

    buildShopBlock(g, mats, {
      x: -59,
      z: -34.5,
      w: 10.2,
      d: 8.6,
      h: 4.3,
      rotY: Math.PI / 2, // Faces East onto Jl. KH. Wahid Hasyim
      wallColor: '#F3ECE0',
      roofColor: '#2B3440',
      signKey: 'rasio_kopi_v1',
      signTitle: 'RASIO KOPI',
      signSub: 'SITUBONDO',
      signBg: '#1E293B',
      signAccent: '#F59E0B',
      pick,
      pickables,
    });

    // Iconic corner street stall: Pentol Bakar Arief at NW intersection
    const stall = new THREE.Mesh(mats.box(3.8, 2.2, 2.4), mats.matWood);
    stall.position.set(-55.5, 1.2, -43.5);
    stall.castShadow = true;
    registerPick(stall, pick, pickables);
    const stallCanopy = new THREE.Mesh(mats.box(4.6, 0.16, 3.2), mats.awning('#D97706', '#FFF7ED'));
    stallCanopy.position.set(-55.5, 2.85, -43.5);
    const stallSign = new THREE.Mesh(
      mats.box(3.9, 0.72, 0.14),
      mats.sign('pentol_arief_v1', 'PENTOL BAKAR ARIEF', 'KULINER ALUN-ALUN', '#9A3412', '#FFFFFF', '#FDE047'),
    );
    stallSign.position.set(-55.5, 3.25, -44.8);
    stallSign.rotation.y = Math.PI;
    g.add(stall, stallCanopy, stallSign);

    // Revitalization Tiers for proj_kuliner_barat
    const tier1 = new THREE.Group();
    const deck = new THREE.Mesh(mats.box(5.5, 0.16, 8.2), mats.matWood);
    deck.position.set(-53.2, 0.22, -34.5);
    tier1.add(deck);
    g.add(tier1);
    addUpgradeTier('proj_kuliner_barat', tier1);

    const tier2 = new THREE.Group();
    for (const tz of [-37.0, -32.0]) {
      const umb = new THREE.Mesh(mats.cone(1.4, 0.55, 8), mats.solid('#15803D', 0.65));
      umb.position.set(-53.2, 2.55, tz);
      const pole = new THREE.Mesh(mats.cyl(0.05, 0.05, 2.3, 6), mats.matDarkMetal);
      pole.position.set(-53.2, 1.35, tz);
      tier2.add(umb, pole);
    }
    g.add(tier2);
    addUpgradeTier('proj_kuliner_barat', tier2);

    const tier3 = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const bulb = new THREE.Mesh(mats.sphere(0.22, 8, 6), mats.matLampBulb);
      bulb.position.set(-53.2, 3.4, -42.5 + i * 2.1);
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
    const pick = makePick('B10', '🏡 TradiSea, DGR Canary & PAUD Matahari', 'Klaster warga & penginapan barat daya Alun-Alun');

    buildShopBlock(g, mats, {
      x: -59,
      z: 30,
      w: 10.5,
      d: 8.2,
      h: 4.5,
      rotY: Math.PI / 2,
      wallColor: '#F5EFE4',
      roofColor: '#A64B2A',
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
      h: 5.4,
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
    const pick = makePick('B12', '🏦 Bank BRI KC Situbondo', 'Gedung 3 lantai biru-putih ber-skylight paralel di barat jembatan kanal');

    const lot = new THREE.Mesh(mats.box(21, 0.16, 18), mats.matCobble);
    lot.position.set(0, 0.08, 1);
    lot.receiveShadow = true;

    const tower = new THREE.Mesh(mats.box(16.5, 9.6, 13.0), mats.matWhite);
    tower.position.set(0, 4.95, -0.5);
    tower.castShadow = true;
    tower.receiveShadow = true;
    registerPick(tower, pick, pickables);

    // Signature BRI Blue Ribbon + Reflective Curtain Wall
    const blueBand = new THREE.Mesh(mats.box(17.0, 1.35, 13.5), mats.solid('#00529B', 0.42, 0.25));
    blueBand.position.set(0, 9.3, -0.5);
    const glassCurtain = new THREE.Mesh(mats.box(12.2, 6.4, 0.2), mats.matTintedGlass);
    glassCurtain.position.set(0, 4.8, 6.08);

    // Parallel rooftop skylights / solar arrays distinctly observed in REA rea_sat_west.png!
    const skylightSpecs: InstSpec[] = [];
    for (const sx of [-5.2, -2.6, 0, 2.6, 5.2]) {
      skylightSpecs.push({ pos: [sx, 10.1, -0.5], scale: [1.3, 0.55, 9.8] });
    }
    addInstanced(g, mats.box(1, 1, 1), mats.solid('#94A3B8', 0.3, 0.55), skylightSpecs, { castShadow: true });

    const sign = new THREE.Mesh(
      mats.box(8.4, 1.2, 0.22),
      mats.sign('bank_bri_v1', 'BANK BRI KC SITUBONDO', 'MELAYANI DENGAN SETULUS HATI', '#00529B', '#FFFFFF', '#F97316'),
    );
    sign.position.set(0, 8.95, 6.25);
    registerPick(sign, pick, pickables);

    g.add(lot, tower, blueBand, glassCurtain, sign);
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
      h: 5.4,
      rotY: Math.PI / 2,
      wallColor: '#EFECE6',
      roofColor: '#7C4F32',
      signKey: 'satpol_pp_v1',
      signTitle: 'KANTOR SATPOL-PP',
      signSub: 'KAB. SITUBONDO',
      signBg: '#1E3A5F',
      signAccent: '#FACC15',
      pick,
      pickables,
    });

    // SDN 6 Dawuhan elongated building south of SATPOL-PP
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
    const pick = makePick('B15', '📚 Dinas Perpustakaan & Kearsipan', 'Gedung literasi beratap limasan gelap di Jl. Kartini (barat Pendopo)');

    const lot = new THREE.Mesh(mats.box(19, 0.16, 15.5), mats.matCobble);
    lot.position.set(0, 0.08, 0);
    lot.receiveShadow = true;

    const body = new THREE.Mesh(mats.box(15.6, 5.4, 10.8), mats.solid('#F4ECE0', 0.82));
    body.position.set(0, 2.85, 0.8);
    body.castShadow = true;
    body.receiveShadow = true;
    registerPick(body, pick, pickables);

    const roof = makeHipRoof(mats, 17.2, 12.2, 2.4, mats.solid('#6B3422', 0.72));
    roof.position.set(0, 6.75, 0.8);

    const perpusWins: InstSpec[] = [];
    for (const wx of [-4.8, 0, 4.8]) {
      perpusWins.push({ pos: [wx, 2.4, -4.64] }, { pos: [wx, 2.4, 6.24] });
    }
    for (const wz of [-1.8, 3.2]) {
      perpusWins.push({ pos: [-7.84, 2.4, wz], rotY: Math.PI / 2 }, { pos: [7.84, 2.4, wz], rotY: Math.PI / 2 });
    }
    addInstanced(g, mats.box(1.7, 1.55, 0.14), mats.matWindowGlow, perpusWins);

    const sign = new THREE.Mesh(
      mats.box(8.8, 1.1, 0.2),
      mats.sign('dinas_perpus_v1', 'DINAS PERPUSTAKAAN', 'DAN KEARSIPAN SITUBONDO', '#1E3A8A', '#FFFFFF', '#FDE047'),
    );
    sign.position.set(0, 4.6, -4.75);
    sign.rotation.y = Math.PI;
    registerPick(sign, pick, pickables);

    g.add(lot, body, roof, sign);

    // Revitalization Tiers for proj_perpustakaan
    const tier1 = new THREE.Group();
    const bookRack = new THREE.Mesh(mats.box(4.4, 1.8, 0.9), mats.matWood);
    bookRack.position.set(-4.5, 1.05, -6.2);
    tier1.add(bookRack);
    g.add(tier1);
    addUpgradeTier('proj_perpustakaan', tier1);

    const tier2 = new THREE.Group();
    const readRoof = new THREE.Mesh(mats.cone(2.8, 1.3, 6), mats.matTerracotta);
    readRoof.position.set(4.8, 3.1, -6.2);
    const readFloor = new THREE.Mesh(mats.cyl(2.4, 2.5, 0.25, 6), mats.matWood);
    readFloor.position.set(4.8, 0.22, -6.2);
    tier2.add(readRoof, readFloor);
    g.add(tier2);
    addUpgradeTier('proj_perpustakaan', tier2);

    const tier3 = new THREE.Group();
    const kiosk = new THREE.Mesh(
      mats.box(2.4, 2.2, 0.4),
      mats.sign('arsip_digital_v1', 'ARSIP DIGITAL', 'WI-FI LITERASI', '#0F766E', '#FFFFFF', '#FDE047'),
    );
    kiosk.position.set(0, 1.3, -6.4);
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
      rotY: Math.PI, // Faces North onto Jl. Kartini
      wallColor: '#F0FDF4',
      roofColor: '#15803D',
      signKey: 'esteh_situbondo_v1',
      signTitle: 'ES TEH INDONESIA',
      signSub: 'ALUN-ALUN SITUBONDO',
      signBg: '#15803D',
      signAccent: '#FDE047',
      pick,
      pickables,
    });
    buildShopBlock(g, mats, {
      x: 61,
      z: 70,
      w: 11.2,
      d: 9.5,
      h: 6.2,
      rotY: -Math.PI / 2, // Faces West onto Jl. Cendrawasih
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
    });
    buildShopBlock(g, mats, {
      x: 61,
      z: 82,
      w: 10.0,
      d: 8.8,
      h: 5.2,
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
      h: 5.0,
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

    // Rusibon Car Wash open steel shelter
    const cwPad = new THREE.Mesh(mats.box(12.5, 0.16, 10.5), mats.matConcrete);
    cwPad.position.set(61, 0.08, 17.5);
    cwPad.receiveShadow = true;
    registerPick(cwPad, pick, pickables);
    const cwCanopy = new THREE.Mesh(mats.box(11.8, 0.2, 9.6), mats.solid('#1E40AF', 0.45, 0.4));
    cwCanopy.position.set(61, 3.65, 17.5);
    cwCanopy.castShadow = true;
    const cwSign = new THREE.Mesh(
      mats.box(0.18, 0.95, 7.2),
      mats.sign('rusibon_cw_v1', 'RUSIBON CAR WASH', 'JL. A. JAKFAR', '#1E3A8A', '#FFFFFF', '#38BDF8'),
    );
    cwSign.position.set(55.0, 3.65, 17.5);
    // Parked car being washed
    const car = new THREE.Mesh(mats.box(3.4, 1.25, 1.65), mats.solid('#E2E8F0', 0.25, 0.4));
    car.position.set(61, 0.82, 17.5);
    g.add(cwPad, cwCanopy, cwSign, car);

    // Belikopi Situbondo cafe south of Car Wash
    buildShopBlock(g, mats, {
      x: 61,
      z: 31,
      w: 10.2,
      d: 9.2,
      h: 4.8,
      rotY: -Math.PI / 2, // Faces West onto Jl. A. Jakfar
      wallColor: '#FFF7ED',
      roofColor: '#9A3412',
      signKey: 'belikopi_v1',
      signTitle: 'BELIKOPI. SITUBONDO',
      signSub: 'KOPI SUSU & ROTI',
      signBg: '#9A3412',
      signAccent: '#FDE047',
      pick,
      pickables,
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
      rotY: 0, // Faces South onto Jl. Achmad Yani / Alun-Alun!
      wallColor: '#F0FDF4',
      roofColor: '#15803D',
      signKey: 'pegadaian_v1',
      signTitle: 'PEGADAIAN SITUBONDO',
      signSub: 'MENGATASI MASALAH TANPA MASALAH',
      signBg: '#166534',
      signAccent: '#FACC15',
      pick,
      pickables,
    });
    buildShopBlock(g, mats, {
      x: -26,
      z: -67,
      w: 12.2,
      d: 10.2,
      h: 5.0,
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
    });
    group.add(g);
  }

  // ==================== B21: BLOK KULINER JL. SUCIPTO (DEPOT SARI ASIH, RM PADANG, TEA BREAK, ZIBOND) ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B21';
    const pick = makePick('B21', '🍛 Blok Kuliner Jl. Sucipto', 'Depot Sari Asih, RM Padang Pagi Sore, Tea Break, Zibond & Seblak PapaNdut');

    // East side of Jl. Sucipto (NE corner of Bundaran)
    buildShopBlock(g, mats, {
      x: 61,
      z: -69,
      w: 13.0,
      d: 10.2,
      h: 6.8,
      rotY: 0, // Faces South onto Jl. Pantura
      wallColor: '#FEF3C7',
      roofColor: '#991B1B',
      signKey: 'rm_padang_v1',
      signTitle: 'RM PADANG PAGI SORE',
      signSub: 'MASAKAN PADANG PANTURA',
      signBg: '#991B1B',
      signAccent: '#FACC15',
      pick,
      pickables,
    });
    buildShopBlock(g, mats, {
      x: 61,
      z: -83,
      w: 12.2,
      d: 10.0,
      h: 5.4,
      rotY: -Math.PI / 2, // Faces West onto Jl. Sucipto
      wallColor: '#FFFBEB',
      roofColor: '#B45309',
      signKey: 'depot_sariasih_v1',
      signTitle: 'DEPOT SARI ASIH',
      signSub: 'KULINER JAWA TIMUR',
      signBg: '#B45309',
      signAccent: '#FEF08A',
      pick,
      pickables,
    });
    buildShopBlock(g, mats, {
      x: 78,
      z: -69,
      w: 11.2,
      d: 9.8,
      h: 5.2,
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
    // West side of Jl. Sucipto
    buildShopBlock(g, mats, {
      x: 36,
      z: -80,
      w: 11.5,
      d: 9.5,
      h: 5.0,
      rotY: Math.PI / 2, // Faces East onto Jl. Sucipto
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

    // Revitalization Tiers for proj_kuliner_utara
    const tier1 = new THREE.Group();
    const totem = new THREE.Mesh(
      mats.box(4.8, 1.3, 0.25),
      mats.sign('kuliner_sucipto_arch', 'SENTRA KULINER', 'JL. SUCIPTO · PANTURA', '#B45309', '#FFFFFF', '#FDE047'),
    );
    totem.position.set(48, 5.2, -64.5);
    const p1 = new THREE.Mesh(mats.cyl(0.14, 0.16, 5.2, 8), mats.matDarkMetal);
    p1.position.set(44.2, 2.6, -64.5);
    const p2 = new THREE.Mesh(mats.cyl(0.14, 0.16, 5.2, 8), mats.matDarkMetal);
    p2.position.set(51.8, 2.6, -64.5);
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
    // Paviliun Oleh-Oleh Situbondo near NE corner
    const pav = new THREE.Mesh(mats.box(7.2, 3.6, 5.2), mats.solid('#FEF3C7', 0.78));
    pav.position.set(92, 1.9, -68);
    const pavRoof = new THREE.Mesh(mats.cone(5.2, 1.8, 4), mats.matTerracotta);
    pavRoof.rotation.y = Math.PI / 4;
    pavRoof.position.set(92, 4.55, -68);
    tier3.add(pav, pavRoof);
    g.add(tier3);
    addUpgradeTier('proj_kuliner_utara', tier3);

    group.add(g);
  }

  // ==================== B22: PERMUKIMAN DAWUHAN LINGKAR LUAR & HORIZON GUNUNG RINGGIT ====================
  {
    const g = new THREE.Group();
    g.name = 'building_B22';
    const pick = makePick('B22', '⛰️ Lingkar Dawuhan & Gunung Ringgit', 'Permukiman genteng terakota Dawuhan & perbukitan pesisir Situbondo');

    const wallSpecs: InstSpec[] = [];
    const roofSpecs: InstSpec[] = [];
    const wallColors = ['#F2E7D5', '#EFECE6', '#F5E6CC', '#EAEFE8', '#F6EDE0'];
    const roofColors = ['#B54B2E', '#9F4228', '#C15435', '#7C3A26', '#475569'];

    const pushRingHouse = (hx: number, hz: number, i: number) => {
      const w = 7.4 + (i % 3) * 1.4;
      const d = 6.2 + ((i + 1) % 3) * 1.1;
      const h = i % 4 === 0 ? 5.8 : 3.6;
      const rot = (i % 4) * (Math.PI / 2);
      wallSpecs.push({ pos: [hx, h / 2, hz], scale: [w, h, d], rotY: rot, color: wallColors[i % wallColors.length] });
      roofSpecs.push({
        pos: [hx, h + 1.1, hz],
        scale: [Math.hypot(w, d) * 0.115, 0.95, Math.hypot(w, d) * 0.115],
        rotY: rot + Math.PI / 4,
        color: roofColors[i % roofColors.length],
      });
    };

    let idx = 0;
    // Far North Dawuhan houses (z = -96)
    for (let hx = -102; hx <= 98; hx += 14) {
      if (Math.abs(hx - 48) < 10 || Math.abs(hx - -76) < 10) continue;
      pushRingHouse(hx, -96 - (idx % 2) * 5, idx++);
    }
    // Far East Dawuhan houses (Kost Barokah, Klinik Kheiria, Riza Kos: x = +96..+106)
    for (let hz = -24; hz <= 86; hz += 13) {
      if (Math.abs(hz - -42) < 9 || Math.abs(hz - -52) < 10) continue;
      pushRingHouse(97 + (idx % 2) * 5, hz, idx++);
    }
    // Far South Dawuhan houses (z = +98)
    for (let hx = -98; hx <= 90; hx += 14) {
      if (Math.abs(hx) < 26 || Math.abs(hx - 50) < 10 || Math.abs(hx - -76) < 10) continue;
      pushRingHouse(hx, 99 + (idx % 2) * 4, idx++);
    }
    // Far West Dawuhan houses beyond Bank BRI & SATPOL-PP (x = -114)
    for (let hz = -82; hz <= 80; hz += 14) {
      if (Math.abs(hz - -52) < 10 || Math.abs(hz - 50) < 9) continue;
      pushRingHouse(-115 - (idx % 2) * 4, hz, idx++);
    }

    const instWalls = addInstanced(g, mats.box(1, 1, 1), mats.matPlaster, wallSpecs, { castShadow: true, receiveShadow: true });
    addInstanced(g, mats.cone(5.4, 2.3, 4), mats.matTerracotta, roofSpecs, { castShadow: true });
    if (instWalls) registerPick(instWalls, pick, pickables);

    // Distant Gunung Ringgit & Perbukitan Baluran Horizon Ring (Situbondo signature mountain backdrop!)
    const hillSpecs: InstSpec[] = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const dist = 175 + (i % 3) * 24;
      const radius = 34 + (i % 4) * 14;
      const height = 16 + (i % 5) * 8;
      hillSpecs.push({
        pos: [Math.cos(a) * dist, height * 0.22 - 2.0, Math.sin(a) * dist],
        scale: [radius, height, radius * 0.72],
        rotY: a,
        color: i % 2 === 0 ? '#4C6E58' : '#5B7C67',
      });
    }
    addInstanced(g, mats.sphere(1, 10, 6), mats.solid('#FFFFFF', 0.95, 0.0), hillSpecs);
    group.add(g);
  }

  // ==================== LUSH TROPICAL SHADE TREES OF ALUN-ALUN SITUBONDO ====================
  // Carefully placed around Alun-Alun perimeter, Taman Rindang (B03), and Pendopo garden — ZERO road/sign occlusion!
  const trees: TreeSpec[] = [
    // Dense west & east tree avenues lining the Alun-Alun square (clearly visible in REA satellite!)
    { x: -37.5, z: -26, scale: 1.25 },
    { x: -37.5, z: -14, scale: 1.3 },
    { x: -37.5, z: -2, scale: 1.22 },
    { x: -37.5, z: 10, scale: 1.28 },
    { x: -37.5, z: 22, scale: 1.24 },
    { x: -37.5, z: 34, scale: 1.18 },

    { x: 37.5, z: -26, scale: 1.24 },
    { x: 37.5, z: -14, scale: 1.28 },
    { x: 37.5, z: -2, scale: 1.22 },
    { x: 37.5, z: 10, scale: 1.26 },
    { x: 37.5, z: 22, scale: 1.24 },
    { x: 37.5, z: 34, scale: 1.16 },

    // Dividing green tree belt between North Zone (BMX/Taman) and South Main Lawn!
    { x: -28, z: -6.5, scale: 1.15 },
    { x: -18, z: -6.5, scale: 1.2 },
    { x: -8, z: -6.5, scale: 1.15 },
    { x: 8, z: -6.5, scale: 1.18 },
    { x: 18, z: -6.5, scale: 1.22 },
    { x: 28, z: -6.5, scale: 1.16 },

    // Taman Rindang (B03) rich urban forest cluster
    { x: 11, z: -25, scale: 1.32 },
    { x: 20, z: -27, scale: 1.28 },
    { x: 29, z: -24, scale: 1.26 },
    { x: 30, z: -13, scale: 1.2 },
    { x: 10, z: -14, scale: 1.18 },

    // Flanking Monumen Garuda North Promenade (kept wide of signboard!)
    { x: -26, z: -32, scale: 1.12 },
    { x: 26, z: -32, scale: 1.14 },

    // Pendopo Kabupaten Front Circular Tree Island (iconic round canopy in REA rea_sat_south.png!)
    { x: -3.2, z: 64.0, scale: 1.35 },
    { x: 3.2, z: 64.0, scale: 1.35 },
    { x: 0, z: 66.8, scale: 1.42 },

    // Flanking Masjid Agung Al-Abror & Canal banks
    { x: -70, z: -28, scale: 1.18 },
    { x: -70, z: 24, scale: 1.22 },
    { x: -82, z: -40, scale: 1.14 },
    { x: -82, z: 18, scale: 1.18 },
  ];
  buildTropicalTreesInstanced(group, mats, trees);

  parent.add(group);
  return { group, upgradeGroups };
}
