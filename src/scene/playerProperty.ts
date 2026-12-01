import * as THREE from 'three';
import {
  CART_BUYOUT_COST,
  DECOR_THEMES,
  PRODUCTS,
  PROPERTY_STAGES,
  STALLS,
} from '../game/catalog';
import type { GameState, Interactive3DPick } from '../game/types';
import { formatRp } from '../ui/format';
import { batchStaticGroup } from './engine/StaticBatcher';
import { addInstanced, disposeGroupChildren, type InstSpec, type MaterialLibrary } from './materials';

const FLOOR_HEIGHT = 3.55;
const RUKO_Z = -2.2;
const RUKO_WIDTH = 14.4;
const RUKO_DEPTH = 6.8;

export interface PropertyBuildResult {
  stallPositions: Map<string, THREE.Vector3>;
  queueAnchors: THREE.Vector3[];
  steamOrigins: THREE.Vector3[];
  crewSlots: Map<string, THREE.Vector3>;
  juraganSlot: THREE.Vector3;
  dinerSeats: { pos: THREE.Vector3; rotY: number }[];
  barberPole: THREE.Object3D | null;
}

/**
 * Builds the 5-Stage Visually Evolving Nusantara Player Property on the Main Kalibaru Lot:
 * - Stage 0 (Bab 0): Gerobak Kayu Dorong Titipan Pak Harjo (spoked wheels, glass etalase, termos es, kaleng krupuk, dingklik)
 * - Stage 1 (Bab 1): Warung Tenda Anak Kampus (steel truss, pitched striped tenda, string lights, ceramic bar, live stock rack, dining tables)
 * - Stage 2 (Bab 2): Ruko Nusantara Lantai 1 (terrace steps, fluted pilasters, genteng eaves, recessed glazed interiors, AC units, signature props)
 * - Stage 3 (Bab 3): Ruko Nusantara 2 Lantai (wrought-iron balcony balusters, teak louver sunscreens, steel side stairs, barber/laundry/konter interiors)
 * - Stage 4 (Bab 4-5): Menara Komersial 3 Lantai + Kafe Matcha Atap (curtain-wall glass, timber pergola, parasols, solar panels, toren, neon billboard, facilities)
 */
export function rebuildPlayerProperty(
  root: THREE.Group,
  state: GameState,
  mats: MaterialLibrary,
  pickables: THREE.Object3D[],
  animateStagePop: boolean,
  popAnimations: { obj: THREE.Object3D; progress: number }[],
): PropertyBuildResult {
  disposeGroupChildren(root);

  const stallPositions = new Map<string, THREE.Vector3>();
  const crewSlots = new Map<string, THREE.Vector3>();
  const steamOrigins: THREE.Vector3[] = [];
  const dinerSeats: { pos: THREE.Vector3; rotY: number }[] = [];
  let juraganSlot = new THREE.Vector3(0, 0.12, -0.78);
  let barberPole: THREE.Object3D | null = null;

  const theme = DECOR_THEMES.find((t) => t.id === state.decorThemeId) ?? DECOR_THEMES[0];
  mats.matThemeWall.color.set(theme.wallColor);
  mats.matThemeTrim.color.set(theme.trimColor);
  mats.matThemeRoof.color.set(theme.roofColor);
  mats.matThemeAccent.color.set(theme.accentColor);

  const registerPick = (obj: THREE.Object3D, pick: Interactive3DPick) => {
    obj.userData.pick = pick;
    pickables.push(obj);
  };

  // Compute physical stock ratio for visual shelf / gorengan fullness
  const totalWarkopStock = PRODUCTS.filter((p) => p.stallId === 'warkop').reduce((acc, p) => {
    const ps = state.products[p.id];
    return acc + (ps ? ps.stock + ps.consignedStock : 0);
  }, 0);
  const stockFillRatio = Math.min(1, totalWarkopStock / 30);

  const stageGroup = new THREE.Group();
  stageGroup.name = `player_property_stage_${state.propertyStage}`;
  root.add(stageGroup);

  const queueAnchors: THREE.Vector3[] = [];

  if (state.propertyStage === 0) {
    // ==================== STAGE 0: GEROBAK KAYU TITIPAN PAK HARJO ====================
    // Compacted warm earth apron framed by simple weathered stone curbing & corner stakes
    const dirtPad = new THREE.Mesh(mats.box(9.8, 0.1, 7.8), mats.solid('#C6B28F', 0.94));
    dirtPad.position.set(0, 0.05, 0.7);
    dirtPad.receiveShadow = true;
    stageGroup.add(dirtPad);

    // Subtle cobblestone welcome strip under cart & queue
    const welcomeStrip = new THREE.Mesh(mats.box(5.6, 0.04, 3.8), mats.matCobble);
    welcomeStrip.position.set(0, 0.11, 1.35);
    welcomeStrip.receiveShadow = true;
    stageGroup.add(welcomeStrip);

    // Corner wooden plot markers + rope rails framing the leased corner lot
    addInstanced(
      stageGroup,
      mats.box(0.16, 0.72, 0.16),
      mats.matWoodDark,
      [
        { pos: [-4.6, 0.36, -2.8] },
        { pos: [4.6, 0.36, -2.8] },
        { pos: [-4.6, 0.36, 4.1] },
        { pos: [4.6, 0.36, 4.1] },
      ],
      { castShadow: true },
    );
    addInstanced(stageGroup, mats.cyl(0.025, 0.025, 9.2, 6), mats.solid('#D6C098', 0.9), [
      { pos: [0, 0.56, -2.8], rotZ: Math.PI / 2 },
    ]);

    const cart = new THREE.Group();
    cart.name = 'gerobak_pak_harjo';
    cart.position.set(0, 0.12, 0.35);

    const cartPick: Interactive3DPick = {
      kind: 'stall',
      id: 'warkop',
      label: state.cartOwned ? '🛒 Gerobak Milikmu' : '🛒 Gerobak Titipan Pak Harjo',
      sublabel: state.cartOwned
        ? 'Klik atur harga, kulakan & lihat Evolusi ke Warung Tenda'
        : `Klik kelola jualan • Tebus Gerobak ${formatRp(CART_BUYOUT_COST, true)}`,
    };

    // Sculpted lower wooden cart cabinet with recessed front panels & overhanging counter
    const body = new THREE.Mesh(mats.box(2.85, 1.06, 1.38), mats.matWood);
    body.position.set(0, 0.92, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    registerPick(body, cartPick);
    cart.add(body);

    // Front recessed decorative timber slats + bottom chassis rail
    addInstanced(cart, mats.box(0.78, 0.72, 0.06), mats.matTeakLouver, [
      { pos: [-0.88, 0.92, 0.7] },
      { pos: [0, 0.92, 0.7] },
      { pos: [0.88, 0.92, 0.7] },
    ]);
    const chassis = new THREE.Mesh(mats.box(3.0, 0.12, 1.48), mats.matWoodDark);
    chassis.position.set(0, 0.39, 0);
    const counterTop = new THREE.Mesh(mats.box(3.04, 0.12, 1.56), mats.matWoodDark);
    counterTop.position.set(0, 1.48, 0.02);
    counterTop.castShadow = true;
    cart.add(chassis, counterTop);

    // Ergonomic push handles with rubber handgrips (left side)
    addInstanced(cart, mats.cyl(0.045, 0.045, 0.78, 8), mats.matWoodDark, [
      { pos: [-1.74, 1.28, -0.48], rotZ: Math.PI / 2 },
      { pos: [-1.74, 1.28, 0.48], rotZ: Math.PI / 2 },
    ]);
    addInstanced(cart, mats.cyl(0.055, 0.055, 0.24, 8), mats.matRubber, [
      { pos: [-2.06, 1.28, -0.48], rotZ: Math.PI / 2 },
      { pos: [-2.06, 1.28, 0.48], rotZ: Math.PI / 2 },
    ]);

    // Dual Spoked Wooden/Rubber Cart Wheels + Iron Axle + Kickstand Legs
    const tireGeo = mats.torus(0.42, 0.06, 8, 18);
    const rimGeo = mats.torus(0.35, 0.03, 6, 16);
    const spokeSpecs: InstSpec[] = [];
    for (const wz of [-0.77, 0.77]) {
      const tire = new THREE.Mesh(tireGeo, mats.matRubber);
      tire.position.set(0.62, 0.48, wz);
      tire.castShadow = true;
      const rim = new THREE.Mesh(rimGeo, mats.matWoodDark);
      rim.position.set(0.62, 0.48, wz);
      const hub = new THREE.Mesh(mats.cyl(0.09, 0.09, 0.14, 10), mats.matBrass);
      hub.rotation.x = Math.PI / 2;
      hub.position.set(0.62, 0.48, wz);
      cart.add(tire, rim, hub);
      for (let sp = 0; sp < 6; sp++) {
        spokeSpecs.push({
          pos: [0.62, 0.48, wz],
          rotZ: (sp * Math.PI) / 6,
        });
      }
    }
    addInstanced(cart, mats.cyl(0.022, 0.022, 0.68, 6), mats.matWoodDark, spokeSpecs);
    const axle = new THREE.Mesh(mats.cyl(0.04, 0.04, 1.66, 8), mats.matDarkMetal);
    axle.rotation.x = Math.PI / 2;
    axle.position.set(0.62, 0.48, 0);
    // Twin front kickstand legs + cross brace
    addInstanced(cart, mats.box(0.09, 0.46, 0.09), mats.matDarkMetal, [
      { pos: [-1.05, 0.23, -0.48] },
      { pos: [-1.05, 0.23, 0.48] },
    ]);
    const legBrace = new THREE.Mesh(mats.box(0.08, 0.08, 1.0), mats.matDarkMetal);
    legBrace.position.set(-1.05, 0.16, 0);
    cart.add(axle, legBrace);

    // 4 Canopy Timber Posts + Diagonal Knee Braces
    addInstanced(
      cart,
      mats.box(0.1, 1.5, 0.1),
      mats.matWoodDark,
      [
        { pos: [-1.36, 2.22, -0.62] },
        { pos: [1.36, 2.22, -0.62] },
        { pos: [-1.36, 2.22, 0.62] },
        { pos: [1.36, 2.22, 0.62] },
      ],
      { castShadow: true },
    );
    addInstanced(cart, mats.box(0.07, 0.45, 0.07), mats.matWoodDark, [
      { pos: [-1.18, 2.75, 0.62], rotZ: -0.65 },
      { pos: [1.18, 2.75, 0.62], rotZ: 0.65 },
    ]);

    // Pitched Tarpaulin Canopy + Scalloped Front Valance
    const awningMat = mats.awning(state.cartOwned ? '#D97706' : '#2563EB', '#FFF8EC');
    const tarp = new THREE.Mesh(mats.box(3.55, 0.14, 2.2), awningMat);
    tarp.position.set(0, 2.98, 0.08);
    tarp.rotation.x = 0.14;
    tarp.castShadow = true;
    registerPick(tarp, cartPick);
    const valance = new THREE.Mesh(mats.box(3.55, 0.24, 0.06), awningMat);
    valance.position.set(0, 2.74, 1.14);
    cart.add(tarp, valance);

    // Aluminum-Framed Glass Gorengan Etalase + Golden Snacks Inside
    const etalaseFrameSpecs: InstSpec[] = [
      { pos: [-1.18, 1.92, -0.22] },
      { pos: [-0.04, 1.92, -0.22] },
      { pos: [-1.18, 1.92, 0.48] },
      { pos: [-0.04, 1.92, 0.48] },
    ];
    addInstanced(cart, mats.box(0.04, 0.74, 0.04), mats.matChrome, etalaseFrameSpecs);
    const glassBox = new THREE.Mesh(mats.box(1.16, 0.72, 0.72), mats.matGlassClear);
    glassBox.position.set(-0.61, 1.9, 0.13);
    const tray = new THREE.Mesh(mats.box(1.06, 0.05, 0.62), mats.matChrome);
    tray.position.set(-0.61, 1.58, 0.13);
    cart.add(glassBox, tray);

    const visibleGorengan = Math.max(2, Math.round(stockFillRatio * 9));
    addInstanced(
      cart,
      mats.sphere(0.1, 7, 6),
      mats.solid('#E58E1A', 0.62),
      Array.from({ length: visibleGorengan }, (_, i) => ({
        pos: [
          -0.96 + (i % 3) * 0.34,
          1.66 + Math.floor(i / 3) * 0.13,
          0.02 + ((i % 2) * 0.18),
        ] as [number, number, number],
        scale: [1.3, 0.62, 0.95] as [number, number, number],
      })),
    );

    // Insulated Es Teh Dispenser (Termos Es) with Spigot + Cup Stack + Iconic Kaleng Krupuk!
    const termos = new THREE.Mesh(mats.cyl(0.28, 0.26, 0.62, 14), mats.solid('#0284C7', 0.32, 0.12));
    termos.position.set(0.45, 1.85, 0.04);
    termos.castShadow = true;
    const termosLid = new THREE.Mesh(mats.cyl(0.3, 0.3, 0.09, 14), mats.matWhite);
    termosLid.position.set(0.45, 2.18, 0.04);
    const spigot = new THREE.Mesh(mats.cyl(0.03, 0.03, 0.14, 6), mats.matChrome);
    spigot.rotation.x = Math.PI / 2;
    spigot.position.set(0.45, 1.66, 0.32);
    const cupStack = new THREE.Mesh(mats.cyl(0.09, 0.075, 0.36, 10), mats.matWhite);
    cupStack.position.set(0.86, 1.72, 0.25);

    // Iconic Indonesian Blue Tin Kaleng Krupuk!
    const krupukTin = new THREE.Mesh(mats.box(0.36, 0.42, 0.36), mats.solid('#0EA5E9', 0.36, 0.38));
    krupukTin.position.set(1.18, 1.75, -0.14);
    krupukTin.castShadow = true;
    const krupukWindow = new THREE.Mesh(mats.cyl(0.11, 0.11, 0.04, 12), mats.solid('#FEF3C7', 0.7));
    krupukWindow.rotation.x = Math.PI / 2;
    krupukWindow.position.set(1.18, 1.75, 0.05);
    const krupukCap = new THREE.Mesh(mats.cyl(0.12, 0.12, 0.07, 10), mats.matChrome);
    krupukCap.position.set(1.18, 1.99, -0.14);
    cart.add(termos, termosLid, spigot, cupStack, krupukTin, krupukWindow, krupukCap);

    // Hanging Warm Edison Bulb with Metal Shade & Cord
    const cord = new THREE.Mesh(mats.cyl(0.014, 0.014, 0.34, 6), mats.matRubber);
    cord.position.set(0, 2.74, 0.42);
    const lampShade = new THREE.Mesh(mats.cone(0.22, 0.14, 12), mats.matDarkMetal);
    lampShade.position.set(0, 2.58, 0.42);
    const bulb = new THREE.Mesh(mats.sphere(0.1, 8, 8), mats.matLampBulb);
    bulb.position.set(0, 2.48, 0.42);
    cart.add(cord, lampShade, bulb);

    // Framed Front Cart Signboard
    const cartSign = new THREE.Mesh(
      mats.box(2.75, 0.58, 0.12),
      mats.sign(
        `gerobak_sign_${state.cartOwned ? 'owned' : 'borrowed'}`,
        state.cartOwned ? state.businessName : 'GEROBAK TITIPAN',
        state.cartOwned ? 'ES TEH • GORENGAN' : 'ES TEH 5RB • GORENGAN 6RB',
        state.cartOwned ? '#1F5C4A' : '#1E40AF',
        '#FFFFFF',
        '#FDE047',
        { forceRefresh: true },
      ),
    );
    cartSign.position.set(0, 3.06, 1.15);
    registerPick(cartSign, cartPick);
    cart.add(cartSign);

    // Hanging colorful Indonesian kopi & teh sachet curtain under front canopy!
    const sachetLine = new THREE.Mesh(mats.plane(1.35, 0.56), mats.matSachetRack);
    sachetLine.position.set(0.58, 2.48, 0.56);
    cart.add(sachetLine);

    // Authentic Wooden Street Bench (Bangku Panjang Kayu) + Small Teak Side Table (replaces toy cylinders!)
    const benchTop = new THREE.Mesh(mats.box(1.9, 0.08, 0.42), mats.matWood);
    benchTop.position.set(2.85, 0.46, 0.55);
    benchTop.castShadow = true;
    const benchLegs: InstSpec[] = [
      { pos: [2.1, 0.23, 0.55] },
      { pos: [3.6, 0.23, 0.55] },
    ];
    addInstanced(cart, mats.box(0.08, 0.46, 0.36), mats.matWoodDark, benchLegs, { castShadow: true });
    const sideTbl = new THREE.Mesh(mats.box(0.82, 0.07, 0.62), mats.matWood);
    sideTbl.position.set(2.85, 0.72, -0.25);
    sideTbl.castShadow = true;
    const tblLeg = new THREE.Mesh(mats.cyl(0.05, 0.08, 0.72, 8), mats.matDarkMetal);
    tblLeg.position.set(2.85, 0.36, -0.25);
    const teaGlass = new THREE.Mesh(mats.cyl(0.055, 0.045, 0.14, 8), mats.matGlassClear);
    teaGlass.position.set(2.72, 0.82, -0.22);
    const snackPlate = new THREE.Mesh(mats.cyl(0.14, 0.11, 0.04, 10), mats.matWhite);
    snackPlate.position.set(3.02, 0.78, -0.26);
    cart.add(benchTop, sideTbl, tblLeg, teaGlass, snackPlate);

    // Small Chalkboard A-Frame Menu beside Cart
    const aFrame = new THREE.Mesh(mats.box(0.68, 0.92, 0.08), mats.solid('#1E293B', 0.8));
    aFrame.position.set(-2.35, 0.48, -0.2);
    aFrame.rotation.set(-0.18, 0.38, 0);
    aFrame.castShadow = true;
    const aBorder = new THREE.Mesh(mats.box(0.76, 0.98, 0.05), mats.matWood);
    aBorder.position.set(-2.36, 0.48, -0.22);
    aBorder.rotation.set(-0.18, 0.38, 0);
    cart.add(aFrame, aBorder);

    stageGroup.add(cart);
    stallPositions.set('warkop', new THREE.Vector3(0, 1.9, 1.6));
    steamOrigins.push(new THREE.Vector3(-0.61, 2.08, 0.48));
    // Si Juragan stands right beside the Gerobak termos es & kaleng krupuk (100% visible facing queue!)
    juraganSlot = new THREE.Vector3(1.68, 0.12, -0.35);
    dinerSeats.push({ pos: new THREE.Vector3(2.85, 0.12, 0.9), rotY: Math.PI });

    queueAnchors.push(
      new THREE.Vector3(-1.45, 0.12, 2.48),
      new THREE.Vector3(0.05, 0.12, 2.62),
      new THREE.Vector3(1.5, 0.12, 2.46),
    );
  } else if (state.propertyStage === 1) {
    // ==================== STAGE 1: WARUNG TENDA ANAK KAMPUS ====================
    const pad = new THREE.Mesh(mats.box(12.0, 0.2, 9.6), mats.matCobble);
    pad.position.set(0, 0.1, -0.4);
    pad.receiveShadow = true;
    stageGroup.add(pad);

    // Raised stone curb trim framing the warung patio
    addInstanced(stageGroup, mats.box(12.2, 0.24, 0.24), mats.matConcrete, [
      { pos: [0, 0.12, -5.2] },
      { pos: [0, 0.12, 4.4] },
    ]);

    const wPick: Interactive3DPick = {
      kind: 'stall',
      id: 'warkop',
      label: `⛺ ${state.businessName} (Warung Tenda)`,
      sublabel: 'Es Teh, Gorengan, Kopi Susu & Indomie • Klik kelola',
    };

    // Steel Tent Frame (6 Vertical Poles + Overhead Perimeter Eave Truss Beams)
    addInstanced(
      stageGroup,
      mats.cyl(0.075, 0.085, 3.4, 8),
      mats.matDarkMetal,
      [
        { pos: [-4.6, 1.8, -3.6] },
        { pos: [0, 1.8, -3.6] },
        { pos: [4.6, 1.8, -3.6] },
        { pos: [-4.6, 1.8, 2.2] },
        { pos: [0, 1.8, 2.2] },
        { pos: [4.6, 1.8, 2.2] },
      ],
      { castShadow: true },
    );
    // Horizontal truss eaves
    addInstanced(stageGroup, mats.box(9.3, 0.1, 0.1), mats.matDarkMetal, [
      { pos: [0, 3.38, -3.6] },
      { pos: [0, 3.38, 2.2] },
    ]);
    addInstanced(stageGroup, mats.box(0.1, 0.1, 5.9), mats.matDarkMetal, [
      { pos: [-4.6, 3.38, -0.7] },
      { pos: [4.6, 3.38, -0.7] },
    ]);

    // Pitched Two-Slope Striped Tenda Canopy + Scalloped Valance
    const tentAwningMat = mats.awning('#E07A3F', '#FFF8EC');
    const roofFront = new THREE.Mesh(mats.box(9.8, 0.14, 3.45), tentAwningMat);
    roofFront.position.set(0, 3.74, 0.85);
    roofFront.rotation.x = 0.22;
    roofFront.castShadow = true;
    registerPick(roofFront, wPick);
    const roofBack = new THREE.Mesh(mats.box(9.8, 0.14, 3.45), tentAwningMat);
    roofBack.position.set(0, 3.74, -2.25);
    roofBack.rotation.x = -0.22;
    roofBack.castShadow = true;
    const ridgeCap = new THREE.Mesh(mats.box(9.86, 0.16, 0.26), mats.solid('#C95B2B', 0.72));
    ridgeCap.position.set(0, 4.14, -0.7);
    const frontValance = new THREE.Mesh(mats.box(9.8, 0.26, 0.07), tentAwningMat);
    frontValance.position.set(0, 3.24, 2.52);
    stageGroup.add(roofFront, roofBack, ridgeCap, frontValance);

    // Warm Edison String Bulbs along Front Eave
    const bulbSpecs: InstSpec[] = [];
    for (let i = 0; i < 9; i++) {
      bulbSpecs.push({ pos: [-4.0 + i * 1.0, 3.06, 2.38] });
    }
    addInstanced(stageGroup, mats.sphere(0.1, 7, 6), mats.matLampBulb, bulbSpecs);

    // Back & Partial Side Canvas Wind Wall + Menu Chalkboard
    const backWall = new THREE.Mesh(mats.box(9.2, 2.85, 0.14), mats.solid('#F7EBCE', 0.86));
    backWall.position.set(0, 1.62, -3.55);
    backWall.receiveShadow = true;
    const leftScreen = new THREE.Mesh(mats.box(0.14, 2.4, 3.6), mats.solid('#F4E4BE', 0.86));
    leftScreen.position.set(-4.58, 1.4, -1.75);
    const menuBoard = new THREE.Mesh(mats.box(2.2, 1.15, 0.1), mats.solid('#1E293B', 0.8));
    menuBoard.position.set(2.4, 2.25, -3.44);
    const menuFrame = new THREE.Mesh(mats.box(2.34, 1.28, 0.08), mats.matWoodDark);
    menuFrame.position.set(2.4, 2.25, -3.46);
    stageGroup.add(backWall, leftScreen, menuBoard, menuFrame);

    // Front Printed Spanduk Banner
    const banner = new THREE.Mesh(
      mats.box(7.8, 1.05, 0.16),
      mats.sign(
        'warung_tenda_banner',
        state.businessName,
        'KOPI SUSU • ES TEH • INDOMIE • GORENGAN',
        '#C95B2B',
        '#FFFFFF',
        '#FDE047',
        { forceRefresh: true },
      ),
    );
    banner.position.set(0, 3.56, 2.58);
    banner.castShadow = true;
    registerPick(banner, wPick);
    stageGroup.add(banner);

    // L-Shaped Ceramic-Clad Wooden Bar Counter + Rich Equipment
    const counterBase = new THREE.Mesh(mats.box(5.3, 1.02, 1.04), mats.matCeramicTile);
    counterBase.position.set(-1.4, 0.71, -1.0);
    counterBase.castShadow = true;
    counterBase.receiveShadow = true;
    registerPick(counterBase, wPick);
    const counterTop = new THREE.Mesh(mats.box(5.48, 0.12, 1.18), mats.matWoodDark);
    counterTop.position.set(-1.4, 1.26, -1.0);
    counterTop.castShadow = true;
    const counterReturn = new THREE.Mesh(mats.box(1.0, 1.02, 2.1), mats.matCeramicTile);
    counterReturn.position.set(-3.55, 0.71, -2.2);
    counterReturn.castShadow = true;
    stageGroup.add(counterBase, counterTop, counterReturn);

    // Glass Gorengan Case + Dual-Group Espresso Machine + Simmering Indomie Cauldron + Termos
    const glassCase = new THREE.Mesh(mats.box(1.55, 0.68, 0.74), mats.matGlassClear);
    glassCase.position.set(-2.65, 1.66, -0.94);
    const espressoBody = new THREE.Mesh(mats.box(0.76, 0.56, 0.56), mats.matDarkMetal);
    espressoBody.position.set(-0.95, 1.6, -0.98);
    const espressoChrome = new THREE.Mesh(mats.box(0.66, 0.24, 0.12), mats.matChrome);
    espressoChrome.position.set(-0.95, 1.62, -0.68);
    const coffeeHopper = new THREE.Mesh(mats.cone(0.14, 0.24, 10), mats.matTintedGlass);
    coffeeHopper.rotation.x = Math.PI;
    coffeeHopper.position.set(-0.95, 2.0, -0.98);
    const noodlePot = new THREE.Mesh(mats.cyl(0.32, 0.3, 0.4, 14), mats.matChrome);
    noodlePot.position.set(0.28, 1.52, -0.95);
    const potRim = new THREE.Mesh(mats.torus(0.32, 0.025, 6, 16), mats.matDarkMetal);
    potRim.rotation.x = Math.PI / 2;
    potRim.position.set(0.28, 1.72, -0.95);
    stageGroup.add(glassCase, espressoBody, espressoChrome, coffeeHopper, noodlePot, potRim);

    // Open-Frame 3-Tier Physical Stock Shelving Behind Counter
    addInstanced(stageGroup, mats.box(0.1, 2.25, 0.1), mats.matWoodDark, [
      { pos: [-3.55, 1.32, -3.22] },
      { pos: [-1.45, 1.32, -3.22] },
      { pos: [0.65, 1.32, -3.22] },
    ]);
    addInstanced(stageGroup, mats.box(4.35, 0.08, 0.52), mats.matWood, [
      { pos: [-1.45, 0.85, -3.1] },
      { pos: [-1.45, 1.5, -3.1] },
      { pos: [-1.45, 2.15, -3.1] },
    ]);
    const visibleStockBoxes = Math.max(3, Math.round(stockFillRatio * 12));
    const boxPalette = ['#38BDF8', '#F59E0B', '#D97706', '#EF4444', '#16A34A'];
    addInstanced(
      stageGroup,
      mats.box(0.38, 0.32, 0.34),
      mats.solid('#FFFFFF', 0.48),
      Array.from({ length: visibleStockBoxes }, (_, i) => ({
        pos: [
          -3.15 + (i % 6) * 0.68,
          1.06 + Math.floor(i / 6) * 0.65,
          -3.06,
        ] as [number, number, number],
        color: boxPalette[i % boxPalette.length],
      })),
    );

    // 2 Cozy Campus Dining Tables + Steel Legs + Benches + Cups
    const cupSpecs: InstSpec[] = [];
    for (const tz of [-1.25, 0.85]) {
      const tbl = new THREE.Mesh(mats.box(1.9, 0.1, 0.96), mats.matWood);
      tbl.position.set(2.85, 0.84, tz);
      tbl.castShadow = true;
      addInstanced(stageGroup, mats.box(0.08, 0.72, 0.8), mats.matDarkMetal, [
        { pos: [2.1, 0.48, tz] },
        { pos: [3.6, 0.48, tz] },
      ]);
      const benchA = new THREE.Mesh(mats.box(1.75, 0.1, 0.36), mats.matWoodDark);
      benchA.position.set(2.85, 0.48, tz + 0.74);
      const benchB = new THREE.Mesh(mats.box(1.75, 0.1, 0.36), mats.matWoodDark);
      benchB.position.set(2.85, 0.48, tz - 0.74);
      stageGroup.add(tbl, benchA, benchB);
      cupSpecs.push({ pos: [2.45, 0.96, tz - 0.12] }, { pos: [3.15, 0.96, tz + 0.14] });
    }
    addInstanced(stageGroup, mats.cyl(0.07, 0.055, 0.16, 8), mats.matWhite, cupSpecs);

    // Hanging Kopi Sachet Rack inside Warung Tenda + Juragan Seller Slot + Diner Seats
    const tendaSachets = new THREE.Mesh(mats.plane(2.4, 0.75), mats.matSachetRack);
    tendaSachets.position.set(-1.35, 2.62, -0.95);
    stageGroup.add(tendaSachets);

    // Upgrade Signboard previewing Ruko Nusantara Lt 1
    if (state.storyChapter >= 2) {
      const nextCfg = PROPERTY_STAGES[2];
      const upBoard = new THREE.Mesh(
        mats.box(3.8, 1.25, 0.2),
        mats.sign('upgrade_to_ruko', '+ BANGUN RUKO LT 1', formatRp(nextCfg.cost, true), '#F59E0B', '#1F2421', '#1F5C4A'),
      );
      upBoard.position.set(4.95, 1.9, -3.25);
      upBoard.rotation.y = -0.3;
      registerPick(upBoard, {
        kind: 'stage-upgrade',
        id: 'stage_2',
        label: '🏪 Bangun Ruko Nusantara Lantai 1',
        sublabel: `${formatRp(nextCfg.cost, true)} • Buka 3 Gerai & Kru!`,
      });
      stageGroup.add(upBoard);
    }

    stallPositions.set('warkop', new THREE.Vector3(-1.2, 1.9, 1.6));
    steamOrigins.push(new THREE.Vector3(0.28, 1.82, -0.95), new THREE.Vector3(-0.95, 1.95, -0.98));
    juraganSlot = new THREE.Vector3(-1.35, 0.2, -2.02);
    dinerSeats.push(
      { pos: new THREE.Vector3(2.85, 0.2, -0.5), rotY: Math.PI },
      { pos: new THREE.Vector3(2.85, 0.2, 1.6), rotY: Math.PI },
    );
    queueAnchors.push(
      new THREE.Vector3(-3.3, 0.2, 2.85),
      new THREE.Vector3(-1.55, 0.2, 3.0),
      new THREE.Vector3(0.25, 0.2, 2.95),
      new THREE.Vector3(2.05, 0.2, 2.85),
    );
  } else {
    // ==================== STAGE 2 / 3 / 4: SCULPTED RUKO NUSANTARA 1–3 LANTAI ====================
    // Courtyard Plaza + Ceramic Shopfront Veranda + Welcoming Front Steps
    const plaza = new THREE.Mesh(mats.box(18.4, 0.16, 13.4), mats.matCobble);
    plaza.position.set(0, 0.08, -0.4);
    plaza.receiveShadow = true;
    stageGroup.add(plaza);

    const floors = state.propertyStage === 2 ? 1 : state.propertyStage === 3 ? 2 : 3;
    const totalH = floors * FLOOR_HEIGHT;
    const bayFrontZ = RUKO_Z + RUKO_DEPTH / 2;

    // Elevated Stone Plinth + Tiled Veranda Apron + 2-Step Entry Stairway
    const plinth = new THREE.Mesh(mats.box(RUKO_WIDTH + 0.9, 0.44, RUKO_DEPTH + 1.6), mats.matThemeTrim);
    plinth.position.set(0, 0.34, RUKO_Z + 0.45);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    const verandaTile = new THREE.Mesh(mats.box(RUKO_WIDTH + 0.72, 0.06, 1.85), mats.matCeramicTile);
    verandaTile.position.set(0, 0.58, bayFrontZ + 0.85);
    verandaTile.receiveShadow = true;
    const frontStep = new THREE.Mesh(mats.box(RUKO_WIDTH + 0.5, 0.22, 0.65), mats.matConcrete);
    frontStep.position.set(0, 0.25, bayFrontZ + 1.95);
    frontStep.receiveShadow = true;
    stageGroup.add(plinth, verandaTile, frontStep);

    const pillarSpecs: InstSpec[] = [];
    const pillarCapSpecs: InstSpec[] = [];
    const mullionSpecs: InstSpec[] = [];
    const louverSpecs: InstSpec[] = [];
    const balconyFloorSpecs: InstSpec[] = [];
    const balconyHandrailSpecs: InstSpec[] = [];
    const balusterSpecs: InstSpec[] = [];
    const porchLightSpecs: InstSpec[] = [];
    const acBoxSpecs: InstSpec[] = [];
    const acFanSpecs: InstSpec[] = [];
    const interiorBackSpecs: InstSpec[] = [];
    const backShelfSpecs: InstSpec[] = [];
    const shopCounterSpecs: InstSpec[] = [];
    const doorHandleSpecs: InstSpec[] = [];
    const signFrameSpecs: InstSpec[] = [];

    for (let f = 1; f <= floors; f++) {
      const baseY = 0.58 + (f - 1) * FLOOR_HEIGHT;

      // Main Architectural Floor Core Shell
      const shell = new THREE.Mesh(mats.box(RUKO_WIDTH, FLOOR_HEIGHT - 0.16, RUKO_DEPTH), mats.matThemeWall);
      shell.position.set(0, baseY + (FLOOR_HEIGHT - 0.16) / 2, RUKO_Z);
      shell.castShadow = true;
      shell.receiveShadow = true;
      stageGroup.add(shell);

      // Profiled Cornice Band + Decorative Secondary Molding
      const cornice = new THREE.Mesh(mats.box(RUKO_WIDTH + 0.66, 0.28, RUKO_DEPTH + 0.72), mats.matThemeTrim);
      cornice.position.set(0, baseY + FLOOR_HEIGHT - 0.04, RUKO_Z + 0.12);
      cornice.castShadow = true;
      const accentBand = new THREE.Mesh(mats.box(RUKO_WIDTH + 0.44, 0.1, RUKO_DEPTH + 0.48), mats.matThemeAccent);
      accentBand.position.set(0, baseY + FLOOR_HEIGHT - 0.22, RUKO_Z + 0.08);
      stageGroup.add(cornice, accentBand);

      // Fluted Architectural Pilasters with Base Plinths & Capitals
      for (const px of [-7.12, -2.38, 2.38, 7.12]) {
        pillarSpecs.push({ pos: [px, baseY + FLOOR_HEIGHT / 2, bayFrontZ + 0.14] });
        pillarCapSpecs.push(
          { pos: [px, baseY + 0.16, bayFrontZ + 0.16] },
          { pos: [px, baseY + FLOOR_HEIGHT - 0.22, bayFrontZ + 0.16] },
        );
      }

      // Ground-floor Nusantara pitched genteng rain overhang over front veranda!
      if (f === 1) {
        const eaveRoof = new THREE.Mesh(mats.box(RUKO_WIDTH + 1.0, 0.16, 1.75), mats.matThemeRoof);
        eaveRoof.position.set(0, baseY + FLOOR_HEIGHT - 0.18, bayFrontZ + 0.92);
        eaveRoof.rotation.x = 0.24;
        eaveRoof.castShadow = true;
        stageGroup.add(eaveRoof);
      }

      // Vertical Teak Timber Louver Sunscreens (Kisi-kisi Kayu) on Upper Floors (Stage 3 & 4)
      if (f >= 2) {
        for (const side of [-1, 1]) {
          for (let s = 0; s < 4; s++) {
            louverSpecs.push({
              pos: [side * (RUKO_WIDTH / 2 - 0.12 - s * 0.2), baseY + FLOOR_HEIGHT * 0.5, bayFrontZ + 0.34],
            });
          }
        }
      }

      // Exterior AC Outdoor Units on Left Facade Wall (realistic urban Nusantara detail)
      acBoxSpecs.push({ pos: [-RUKO_WIDTH / 2 - 0.28, baseY + 2.1, RUKO_Z + 0.6] });
      acFanSpecs.push({ pos: [-RUKO_WIDTH / 2 - 0.52, baseY + 2.1, RUKO_Z + 0.6], rotZ: Math.PI / 2 });

      const floorStalls = STALLS.filter((s) => s.floor === f);
      for (const sDef of floorStalls) {
        const st = state.stalls[sDef.id];
        const unlocked = Boolean(st?.unlocked);
        const bayX = (sDef.slotIndex - 1) * 4.72;

        const bayGroup = new THREE.Group();
        bayGroup.name = `stall_${sDef.id}`;
        bayGroup.position.set(bayX, baseY, bayFrontZ);

        const pick: Interactive3DPick = {
          kind: 'stall',
          id: sDef.id,
          label: `${sDef.emoji} ${sDef.name}`,
          sublabel: unlocked
            ? `Lv ${st.level} • Klik atur penjualan, harga & stok`
            : `Tutup • Buka ${formatRp(sDef.unlockCost, true)}`,
        };

        // Warm recessed porch downlight per bay
        porchLightSpecs.push({ pos: [bayX, baseY + 2.45, bayFrontZ + 0.42] });

        // Recessed Shop Interior Alcove + Framed Glass Storefront with Mullions!
        if (unlocked) {
          interiorBackSpecs.push({ pos: [bayX, baseY + 1.08, bayFrontZ - 0.45] });
          backShelfSpecs.push({ pos: [bayX, baseY + 1.45, bayFrontZ - 0.32] });
          shopCounterSpecs.push({ pos: [bayX, baseY + 0.44, bayFrontZ - 0.08] });

          // Floor-3 modern curtain-wall tinted glass vs warm clear glass on Floors 1-2
          const glassMat = f === 3 ? mats.matTintedGlass : mats.matGlassClear;
          const glassPane = new THREE.Mesh(mats.box(3.92, 2.06, 0.08), glassMat);
          glassPane.position.set(0, 1.08, 0.1);
          registerPick(glassPane, pick);

          // Crisp Aluminum Window Mullions + Door Frame + Chrome Handle
          mullionSpecs.push(
            { pos: [bayX - 1.94, baseY + 1.08, bayFrontZ + 0.14] },
            { pos: [bayX - 0.62, baseY + 1.08, bayFrontZ + 0.14] },
            { pos: [bayX + 0.62, baseY + 1.08, bayFrontZ + 0.14] },
            { pos: [bayX + 1.94, baseY + 1.08, bayFrontZ + 0.14] },
          );
          doorHandleSpecs.push({ pos: [bayX + 0.45, baseY + 1.02, bayFrontZ + 0.18] });

          // Bespoke Visible Interior Props for All Unlocked Stalls (Floors 1, 2 & 3!)
          if (sDef.id === 'warkop') {
            // Iconic Indonesian Warkop: hanging colorful coffee sachets, glass snack showcase, espresso/kettle bar
            const sachets = new THREE.Mesh(mats.plane(2.4, 0.72), mats.matSachetRack);
            sachets.position.set(0, 1.88, -0.18);
            const espresso = new THREE.Mesh(mats.box(0.68, 0.48, 0.42), mats.matDarkMetal);
            espresso.position.set(-0.95, 1.06, -0.1);
            const kettle = new THREE.Mesh(mats.cyl(0.18, 0.2, 0.32, 12), mats.matChrome);
            kettle.position.set(0.1, 0.98, -0.08);
            const krupukJar = new THREE.Mesh(mats.box(0.32, 0.38, 0.32), mats.matGlassClear);
            krupukJar.position.set(0.95, 1.02, -0.06);
            bayGroup.add(sachets, espresso, kettle, krupukJar);
          } else if (sDef.id === 'sembako') {
            // Indoor 3-tier steel grocery shelves packed with instant noodle cartons & golden cooking oil bottles!
            const shelfBoxSpecs: InstSpec[] = [];
            const boxCols = ['#DC2626', '#F59E0B', '#2563EB', '#16A34A', '#EA580C', '#EAB308'];
            for (let r = 0; r < 2; r++) {
              for (let c = 0; c < 6; c++) {
                shelfBoxSpecs.push({
                  pos: [-1.35 + c * 0.54, 0.98 + r * 0.55, -0.32],
                  color: boxCols[(r * 3 + c) % boxCols.length],
                });
              }
            }
            addInstanced(bayGroup, mats.box(0.42, 0.34, 0.26), mats.solid('#FFFFFF', 0.55), shelfBoxSpecs);
          } else if (sDef.id === 'bakso') {
            // Red-yellow Indonesian Bakso interior menu strip + bowl stacks inside counter
            const menuStrip = new THREE.Mesh(
              mats.box(2.8, 0.52, 0.06),
              mats.sign('bakso_menu_in', 'BAKSO URAT • MIE AYAM', 'KUAH KALDU SAPI ASLI', '#B91C1C', '#FEF08A', '#FACC15'),
            );
            menuStrip.position.set(0, 1.82, -0.36);
            addInstanced(bayGroup, mats.cyl(0.14, 0.1, 0.32, 10), mats.matWhite, [
              { pos: [-1.1, 0.98, -0.1] },
              { pos: [-0.75, 0.98, -0.1] },
              { pos: [0.95, 0.98, -0.1] },
            ]);
            bayGroup.add(menuStrip);
          } else if (sDef.id === 'laundry') {
            addInstanced(bayGroup, mats.box(0.72, 0.88, 0.54), mats.matWhite, [
              { pos: [-1.15, 0.48, -0.2] },
              { pos: [-0.25, 0.48, -0.2] },
              { pos: [0.65, 0.48, -0.2] },
            ]);
            addInstanced(bayGroup, mats.cyl(0.24, 0.24, 0.08, 12), mats.matTintedGlass, [
              { pos: [-1.15, 0.54, 0.08], rotX: Math.PI / 2 },
              { pos: [-0.25, 0.54, 0.08], rotX: Math.PI / 2 },
              { pos: [0.65, 0.54, 0.08], rotX: Math.PI / 2 },
            ]);
            // Colorful folded laundry baskets on top
            addInstanced(bayGroup, mats.box(0.44, 0.24, 0.34), mats.solid('#FFFFFF', 0.65), [
              { pos: [-1.15, 1.06, -0.2], color: '#38BDF8' },
              { pos: [0.65, 1.06, -0.2], color: '#F472B6' },
            ]);
          } else if (sDef.id === 'konter') {
            const showcase = new THREE.Mesh(mats.box(2.4, 0.96, 0.5), mats.solid('#1E3A8A', 0.3, 0.25));
            showcase.position.set(0, 0.5, -0.08);
            const ledStrip = new THREE.Mesh(mats.box(2.3, 0.08, 0.52), mats.matLampBulb);
            ledStrip.position.set(0, 1.0, -0.08);
            bayGroup.add(showcase, ledStrip);
            // Smartphone boxes displayed in glass counter
            addInstanced(bayGroup, mats.box(0.18, 0.06, 0.28), mats.matWhite, [
              { pos: [-0.85, 1.07, -0.08] },
              { pos: [-0.35, 1.07, -0.08] },
              { pos: [0.15, 1.07, -0.08] },
              { pos: [0.65, 1.07, -0.08] },
            ]);
          } else if (sDef.id === 'barber') {
            const mirror = new THREE.Mesh(mats.box(1.35, 1.15, 0.06), mats.matTintedGlass);
            mirror.position.set(0, 1.42, -0.34);
            const mirrorLed = new THREE.Mesh(mats.box(1.42, 1.22, 0.03), mats.matLampBulb);
            mirrorLed.position.set(0, 1.42, -0.36);
            const chair = new THREE.Mesh(mats.cyl(0.34, 0.26, 0.76, 12), mats.solid('#881337', 0.38, 0.12));
            chair.position.set(0, 0.44, -0.04);
            bayGroup.add(mirror, mirrorLed, chair);
          } else if (sDef.id === 'studio') {
            // Self-Photo Studio backdrop + twin softbox studio lights
            const backdrop = new THREE.Mesh(mats.box(2.6, 1.9, 0.08), mats.solid('#FEF3C7', 0.85));
            backdrop.position.set(0, 1.0, -0.35);
            addInstanced(bayGroup, mats.box(0.42, 0.52, 0.16), mats.matLampBulb, [
              { pos: [-1.25, 1.45, -0.05], rotY: 0.4 },
              { pos: [1.25, 1.45, -0.05], rotY: -0.4 },
            ]);
            bayGroup.add(backdrop);
          } else if (sDef.id === 'minimart') {
            // Bright NusaMart 24H illuminated store shelves
            const aisleSpecs: InstSpec[] = [];
            for (const ax of [-1.2, 0, 1.2]) {
              aisleSpecs.push({ pos: [ax, 0.85, -0.22] });
            }
            addInstanced(bayGroup, mats.box(0.75, 1.4, 0.34), mats.matWhite, aisleSpecs);
          }

          bayGroup.add(glassPane);
          crewSlots.set(sDef.id, new THREE.Vector3(bayX, baseY + 0.06, bayFrontZ + 0.45));
        } else {
          // Authentic Corrugated Metallic Rolling-Shutter Door (matRollingDoor with normal map!) for Locked Bays
          const shutter = new THREE.Mesh(mats.box(3.92, 2.06, 0.16), mats.matRollingDoor);
          shutter.position.set(0, 1.08, 0.08);
          registerPick(shutter, pick);
          const shutterBox = new THREE.Mesh(mats.box(4.02, 0.28, 0.3), mats.matDarkMetal);
          shutterBox.position.set(0, 2.16, 0.14);
          const lockBar = new THREE.Mesh(mats.box(3.92, 0.12, 0.2), mats.matDarkMetal);
          lockBar.position.set(0, 0.14, 0.1);
          const padlock = new THREE.Mesh(mats.box(0.14, 0.18, 0.08), mats.matBrass);
          padlock.position.set(0, 0.24, 0.2);
          bayGroup.add(shutter, shutterBox, lockBar, padlock);
        }

        // Scalloped Striped Awning with Side Steel Brackets
        const awningMat = mats.awning(unlocked ? sDef.awningColor : '#8A8F99');
        const awning = new THREE.Mesh(mats.box(4.15, 0.14, 1.48), awningMat);
        awning.position.set(0, 2.28, 0.7);
        awning.rotation.x = 0.24;
        awning.castShadow = true;
        registerPick(awning, pick);
        const valance = new THREE.Mesh(mats.box(4.15, 0.2, 0.05), awningMat);
        valance.position.set(0, 2.02, 1.4);
        bayGroup.add(awning, valance);

        // Framed 3D Backlit Stall Signboard (outer metal frame batched via InstancedMesh!)
        signFrameSpecs.push({ pos: [bayX, baseY + 2.94, bayFrontZ + 0.12] });
        const signFace = new THREE.Mesh(
          mats.box(3.68, 0.72, 0.16),
          mats.sign(
            `stall_v3_${sDef.id}_${unlocked ? st.level : 'locked'}`,
            sDef.shortName,
            unlocked ? `LV ${st.level} • BUKA` : `BUKA ${formatRp(sDef.unlockCost, true)}`,
            unlocked ? sDef.accentColor : '#4A515E',
            '#FFFFFF',
            unlocked ? '#FFE082' : '#CBD5E1',
          ),
        );
        signFace.position.set(0, 2.94, 0.18);
        registerPick(signFace, pick);
        bayGroup.add(signFace);

        // Signature Hyper-Detailed Indonesian Outdoor Props per Unlocked Ground-Floor Stall
        if (f === 1 && unlocked) {
          if (sDef.id === 'warkop') {
            // Outdoor Warkop Terrace Table + Umbrella + Teak Stools + Steaming Coffee Cups (strictly inside plaza!)
            const tbl = new THREE.Mesh(mats.cyl(0.7, 0.7, 0.08, 16), mats.matWood);
            tbl.position.set(-0.78, 0.74, 2.38);
            tbl.castShadow = true;
            const leg = new THREE.Mesh(mats.cyl(0.06, 0.1, 0.74, 8), mats.matDarkMetal);
            leg.position.set(-0.78, 0.37, 2.38);
            const uPole = new THREE.Mesh(mats.cyl(0.04, 0.04, 1.65, 6), mats.matChrome);
            uPole.position.set(-0.78, 1.52, 2.38);
            const parasol = new THREE.Mesh(mats.cone(1.22, 0.44, 10), mats.awning('#D97706', '#FFF8EC'));
            parasol.position.set(-0.78, 2.38, 2.38);
            parasol.castShadow = true;
            const cup1 = new THREE.Mesh(mats.cyl(0.065, 0.055, 0.15, 8), mats.matWhite);
            cup1.position.set(-0.52, 0.86, 2.42);
            const cup2 = new THREE.Mesh(mats.cyl(0.065, 0.055, 0.15, 8), mats.matGlassClear);
            cup2.position.set(-0.98, 0.86, 2.3);
            const ashtray = new THREE.Mesh(mats.cyl(0.09, 0.08, 0.04, 10), mats.matDarkMetal);
            ashtray.position.set(-0.75, 0.8, 2.52);
            bayGroup.add(tbl, leg, uPole, parasol, cup1, cup2, ashtray);
            addInstanced(
              bayGroup,
              mats.cyl(0.22, 0.24, 0.46, 10),
              mats.matWoodDark,
              [{ pos: [-1.54, 0.23, 2.38] }, { pos: [-0.02, 0.23, 2.38] }],
              { castShadow: true },
            );
            steamOrigins.push(new THREE.Vector3(bayX - 0.52, baseY + 1.08, bayFrontZ + 2.42));
            dinerSeats.push({ pos: new THREE.Vector3(bayX - 1.54, 0.16, bayFrontZ + 2.38), rotY: Math.PI / 2 });
          } else if (sDef.id === 'sembako') {
            // Iconic Indonesian Sembako Veranda: Translucent Blue Mineral Water Galons + Green 3kg LPG Melon + 25kg Rice Sacks!
            const galonPos: [number, number, number][] = [
              [-1.42, 0.28, 1.38],
              [-0.92, 0.28, 1.38],
              [-1.17, 0.82, 1.38],
              [-1.42, 0.28, 1.88],
            ];
            addInstanced(
              bayGroup,
              mats.cyl(0.21, 0.22, 0.52, 14),
              mats.matGalonBlue,
              galonPos.map((p) => ({ pos: p })),
              { castShadow: true },
            );
            addInstanced(
              bayGroup,
              mats.cyl(0.07, 0.08, 0.1, 10),
              mats.matWhite,
              galonPos.map(([gx, gy, gz]) => ({ pos: [gx, gy + 0.3, gz] as [number, number, number] })),
            );
            // Green 3kg LPG Melon Cylinders with top guard ring
            const lpgPos: [number, number, number][] = [
              [0.82, 0.22, 1.38],
              [1.32, 0.22, 1.38],
              [1.07, 0.22, 1.85],
            ];
            addInstanced(
              bayGroup,
              mats.cyl(0.2, 0.2, 0.42, 14),
              mats.matLpgGreen,
              lpgPos.map((p) => ({ pos: p })),
              { castShadow: true },
            );
            addInstanced(
              bayGroup,
              mats.torus(0.11, 0.022, 6, 12),
              mats.matLpgGreen,
              lpgPos.map(([lx, ly, lz]) => ({ pos: [lx, ly + 0.26, lz] as [number, number, number], rotX: Math.PI / 2 })),
            );
            // Stacked 25kg Beras Pandan Wangi Sacks
            addInstanced(
              bayGroup,
              mats.capsule(0.24, 0.3, 5, 10),
              mats.matRiceSack,
              [
                { pos: [-0.22, 0.28, 1.48], rotZ: 0.08 },
                { pos: [0.24, 0.28, 1.48], rotZ: -0.1 },
                { pos: [0.0, 0.68, 1.45], rotZ: Math.PI / 2 - 0.08 },
              ],
              { castShadow: true },
            );
          } else if (sDef.id === 'bakso') {
            // Iconic Indonesian Kedai Bakso: Wooden-Glass Cart + Gleaming Steaming Cauldron + Eating Table with Kecap/Sambal/Tissue!
            const bCart = new THREE.Mesh(mats.box(1.85, 1.04, 0.84), mats.matWood);
            bCart.position.set(0.55, 0.54, 1.45);
            bCart.castShadow = true;
            const bGlass = new THREE.Mesh(mats.box(1.16, 0.62, 0.7), mats.matGlassClear);
            bGlass.position.set(0.22, 1.38, 1.45);
            // Visible bowls, noodles & meatballs inside the bakso showcase!
            const noodlePile = new THREE.Mesh(mats.sphere(0.16, 8, 6), mats.solid('#FACC15', 0.75));
            noodlePile.scale.set(1.2, 0.65, 1.0);
            noodlePile.position.set(-0.08, 1.18, 1.45);
            const greenSawi = new THREE.Mesh(mats.sphere(0.14, 8, 6), mats.solid('#22C55E', 0.82));
            greenSawi.scale.set(1.1, 0.6, 0.95);
            greenSawi.position.set(0.32, 1.16, 1.42);
            const bowlStack = new THREE.Mesh(mats.cyl(0.14, 0.1, 0.34, 10), mats.matWhite);
            bowlStack.position.set(0.6, 1.24, 1.46);
            // Gleaming stainless dandang cauldron with rising steam!
            const bPot = new THREE.Mesh(mats.cyl(0.28, 0.26, 0.42, 14), mats.matChrome);
            bPot.position.set(1.14, 1.32, 1.45);
            const bLid = new THREE.Mesh(mats.cyl(0.29, 0.29, 0.04, 14), mats.matChrome);
            bLid.position.set(1.14, 1.54, 1.32);
            bLid.rotation.x = 0.45;
            // Wooden Dining Table + Bench + Kecap, Sambal Merah & Tissue Box (inside plaza!)
            const eatTbl = new THREE.Mesh(mats.box(1.45, 0.08, 0.76), mats.matWood);
            eatTbl.position.set(-0.92, 0.74, 2.42);
            eatTbl.castShadow = true;
            const eatLegs = new THREE.Mesh(mats.box(1.25, 0.72, 0.56), mats.matDarkMetal);
            eatLegs.position.set(-0.92, 0.36, 2.42);
            const bottleSambal = new THREE.Mesh(mats.cyl(0.04, 0.045, 0.22, 8), mats.solid('#DC2626', 0.35));
            bottleSambal.position.set(-1.12, 0.89, 2.42);
            const bottleKecap = new THREE.Mesh(mats.cyl(0.04, 0.045, 0.22, 8), mats.solid('#292524', 0.32));
            bottleKecap.position.set(-0.96, 0.89, 2.42);
            const tissueBox = new THREE.Mesh(mats.box(0.22, 0.11, 0.13), mats.matWhite);
            tissueBox.position.set(-0.68, 0.84, 2.44);
            const eatBench = new THREE.Mesh(mats.box(1.38, 0.08, 0.34), mats.matWoodDark);
            eatBench.position.set(-0.92, 0.44, 2.94);
            bayGroup.add(
              bCart,
              bGlass,
              noodlePile,
              greenSawi,
              bowlStack,
              bPot,
              bLid,
              eatTbl,
              eatLegs,
              bottleSambal,
              bottleKecap,
              tissueBox,
              eatBench,
            );
            steamOrigins.push(new THREE.Vector3(bayX + 1.14, baseY + 1.68, bayFrontZ + 1.45));
            dinerSeats.push({ pos: new THREE.Vector3(bayX - 0.92, 0.16, bayFrontZ + 2.94), rotY: Math.PI });
          }
        } else if (f >= 2) {
          // Cantilevered Balcony Slab + Wrought-Iron Balustrade (Handrail + Slender Balusters)
          balconyFloorSpecs.push({ pos: [bayX, baseY + 0.06, bayFrontZ + 0.52] });
          balconyHandrailSpecs.push(
            { pos: [bayX, baseY + 0.88, bayFrontZ + 0.96] },
            { pos: [bayX, baseY + 0.18, bayFrontZ + 0.96] },
          );
          for (let b = -4; b <= 4; b++) {
            balusterSpecs.push({ pos: [bayX + b * 0.46, baseY + 0.53, bayFrontZ + 0.96] });
          }

          if (sDef.id === 'barber' && unlocked) {
            const poleGroup = new THREE.Group();
            poleGroup.position.set(-2.02, 1.48, 0.44);
            const poleCyl = new THREE.Mesh(mats.cyl(0.13, 0.13, 0.84, 14), mats.awning('#2563EB', '#EF4444'));
            const capTop = new THREE.Mesh(mats.sphere(0.145, 10, 8), mats.matChrome);
            capTop.position.y = 0.44;
            const capBot = new THREE.Mesh(mats.sphere(0.145, 10, 8), mats.matChrome);
            capBot.position.y = -0.44;
            poleGroup.add(poleCyl, capTop, capBot);
            poleGroup.userData.dynamic = true;
            bayGroup.add(poleGroup);
            barberPole = poleGroup;
          }
        }

        stallPositions.set(sDef.id, new THREE.Vector3(bayX, baseY + 1.85, bayFrontZ + 1.35));
        stageGroup.add(bayGroup);
      }
    }

    // Batch-instanced Architectural Facade Craft (Super Low Draw Calls!)
    addInstanced(stageGroup, mats.box(0.38, FLOOR_HEIGHT, 0.42), mats.matThemeTrim, pillarSpecs, {
      castShadow: true,
    });
    addInstanced(stageGroup, mats.box(0.5, 0.24, 0.52), mats.matWhite, pillarCapSpecs);
    addInstanced(stageGroup, mats.box(0.06, 2.08, 0.1), mats.matDarkMetal, mullionSpecs);
    addInstanced(stageGroup, mats.box(0.08, FLOOR_HEIGHT - 0.5, 0.22), mats.matTeakLouver, louverSpecs, {
      castShadow: true,
    });
    addInstanced(stageGroup, mats.box(4.42, 0.15, 1.04), mats.matConcrete, balconyFloorSpecs, {
      castShadow: true,
    });
    addInstanced(stageGroup, mats.box(4.36, 0.06, 0.06), mats.matDarkMetal, balconyHandrailSpecs);
    addInstanced(stageGroup, mats.cyl(0.022, 0.022, 0.72, 6), mats.matDarkMetal, balusterSpecs);
    addInstanced(stageGroup, mats.sphere(0.09, 6, 6), mats.matLampBulb, porchLightSpecs);
    addInstanced(stageGroup, mats.box(0.46, 0.58, 0.86), mats.matWhite, acBoxSpecs, { castShadow: true });
    addInstanced(stageGroup, mats.cyl(0.22, 0.22, 0.05, 10), mats.matDarkMetal, acFanSpecs);
    addInstanced(stageGroup, mats.box(3.85, 2.05, 0.12), mats.matShopInteriorGlow, interiorBackSpecs);
    addInstanced(stageGroup, mats.box(3.4, 0.1, 0.28), mats.matWoodDark, backShelfSpecs);
    addInstanced(stageGroup, mats.box(3.4, 0.82, 0.56), mats.matWood, shopCounterSpecs);
    addInstanced(stageGroup, mats.cyl(0.024, 0.024, 0.44, 6), mats.matChrome, doorHandleSpecs);
    addInstanced(stageGroup, mats.box(3.86, 0.86, 0.14), mats.matDarkMetal, signFrameSpecs);

    // ==================== BACK-OF-RUKO REALISTIC SERVICE ARCHITECTURE (360° REALISM!) ====================
    const backZ = RUKO_Z - RUKO_DEPTH / 2;
    // Steel service back door + rain awning + back sconce light
    const backDoor = new THREE.Mesh(mats.box(1.25, 2.25, 0.14), mats.matDarkMetal);
    backDoor.position.set(-2.4, 1.7, backZ - 0.06);
    const backAwning = new THREE.Mesh(mats.box(1.85, 0.1, 0.72), mats.matDarkMetal);
    backAwning.position.set(-2.4, 2.95, backZ - 0.36);
    backAwning.rotation.x = -0.18;
    const backLamp = new THREE.Mesh(mats.sphere(0.11, 8, 6), mats.matLampBulb);
    backLamp.position.set(-1.55, 2.65, backZ - 0.16);
    // Stainless kitchen exhaust hood & vertical duct pipe up the back wall
    const exhaustDuct = new THREE.Mesh(mats.box(0.48, totalH - 0.4, 0.42), mats.matChrome);
    exhaustDuct.position.set(3.2, 0.6 + totalH / 2, backZ - 0.24);
    exhaustDuct.castShadow = true;
    // Rear service windows on every floor + outdoor AC condensers + sorted trash bins & delivery crates
    const backWinFrames: InstSpec[] = [];
    const backWinPanes: InstSpec[] = [];
    const backAcSpecs: InstSpec[] = [];
    for (let f = 1; f <= floors; f++) {
      const fy = 0.58 + (f - 1) * FLOOR_HEIGHT + 1.8;
      backWinFrames.push({ pos: [0.4, fy, backZ - 0.04] }, { pos: [5.0, fy, backZ - 0.04] });
      backWinPanes.push({ pos: [0.4, fy, backZ - 0.06] }, { pos: [5.0, fy, backZ - 0.06] });
      backAcSpecs.push({ pos: [-5.1, fy + 0.35, backZ - 0.28] });
    }
    addInstanced(stageGroup, mats.box(1.65, 1.15, 0.1), mats.matDarkMetal, backWinFrames);
    addInstanced(stageGroup, mats.box(1.45, 0.95, 0.12), mats.matWindowGlow, backWinPanes);
    addInstanced(stageGroup, mats.box(0.84, 0.56, 0.42), mats.matWhite, backAcSpecs, { castShadow: true });
    // Sorted green & yellow commercial trash bins + stacked plastic delivery crates
    addInstanced(
      stageGroup,
      mats.box(0.55, 0.78, 0.52),
      mats.solid('#FFFFFF', 0.55),
      [
        { pos: [-4.6, 0.52, backZ - 0.68], color: '#16A34A' },
        { pos: [-3.9, 0.52, backZ - 0.68], color: '#EAB308' },
      ],
      { castShadow: true },
    );
    addInstanced(
      stageGroup,
      mats.box(0.62, 0.44, 0.52),
      mats.solid('#FFFFFF', 0.65),
      [
        { pos: [1.4, 0.36, backZ - 0.65], color: '#2563EB' },
        { pos: [1.4, 0.8, backZ - 0.65], color: '#2563EB' },
        { pos: [2.1, 0.36, backZ - 0.65], color: '#D97706' },
      ],
      { castShadow: true },
    );
    stageGroup.add(backDoor, backAwning, backLamp, exhaustDuct);

    // Exterior Steel Staircase with Side Stringer & Safety Railing for 2+ Floors
    if (floors >= 2) {
      const stairX = RUKO_WIDTH / 2 + 0.62;
      const stepSpecs: InstSpec[] = [];
      const railPostSpecs: InstSpec[] = [];
      for (let fIdx = 0; fIdx < floors - 1; fIdx++) {
        const fStart = 0.65 + fIdx * FLOOR_HEIGHT;
        for (let s = 0; s < 6; s++) {
          const sy = fStart + s * (FLOOR_HEIGHT / 6);
          const sz = RUKO_Z - 2.1 + s * 0.68;
          stepSpecs.push({ pos: [stairX, sy, sz] });
          if (s % 2 === 0) railPostSpecs.push({ pos: [stairX + 0.48, sy + 0.5, sz] });
        }
        // Angled handrail bar per flight
        const flightRail = new THREE.Mesh(mats.box(0.06, 0.06, 4.9), mats.matDarkMetal);
        flightRail.position.set(stairX + 0.48, fStart + FLOOR_HEIGHT * 0.5 + 0.46, RUKO_Z - 0.35);
        flightRail.rotation.x = -0.68;
        stageGroup.add(flightRail);
      }
      addInstanced(stageGroup, mats.box(1.06, 0.14, 0.48), mats.matConcrete, stepSpecs, { castShadow: true });
      addInstanced(stageGroup, mats.cyl(0.03, 0.03, 0.96, 6), mats.matDarkMetal, railPostSpecs);
    }

    // ==================== ROOFTOP DECK, KAFE MATCHA ATAP, TOREN & NEON BILLBOARD ====================
    const roofY = 0.58 + totalH;
    const roofSlab = new THREE.Mesh(mats.box(RUKO_WIDTH + 0.72, 0.38, RUKO_DEPTH + 0.72), mats.matThemeRoof);
    roofSlab.position.set(0, roofY + 0.19, RUKO_Z);
    roofSlab.castShadow = true;
    roofSlab.receiveShadow = true;
    stageGroup.add(roofSlab);

    // Rooftop Parapet Wall + Corner Coping Posts
    addInstanced(stageGroup, mats.box(RUKO_WIDTH + 0.35, 0.62, 0.2), mats.matThemeTrim, [
      { pos: [0, roofY + 0.66, RUKO_Z - RUKO_DEPTH / 2] },
      { pos: [0, roofY + 0.66, RUKO_Z + RUKO_DEPTH / 2] },
    ]);
    addInstanced(stageGroup, mats.box(0.2, 0.62, RUKO_DEPTH + 0.15), mats.matThemeTrim, [
      { pos: [-RUKO_WIDTH / 2 - 0.08, roofY + 0.66, RUKO_Z] },
      { pos: [RUKO_WIDTH / 2 + 0.08, roofY + 0.66, RUKO_Z] },
    ]);

    // Iconic Orange Indonesian Water Tank (Toren Air) on Steel Truss Stand + Downpipe
    const torenX = -5.65;
    const torenZ = RUKO_Z - 1.65;
    addInstanced(stageGroup, mats.cyl(0.05, 0.05, 0.88, 6), mats.matDarkMetal, [
      { pos: [torenX - 0.5, roofY + 0.8, torenZ - 0.5] },
      { pos: [torenX + 0.5, roofY + 0.8, torenZ - 0.5] },
      { pos: [torenX - 0.5, roofY + 0.8, torenZ + 0.5] },
      { pos: [torenX + 0.5, roofY + 0.8, torenZ + 0.5] },
    ]);
    const torenDeck = new THREE.Mesh(mats.box(1.3, 0.1, 1.3), mats.matDarkMetal);
    torenDeck.position.set(torenX, roofY + 1.24, torenZ);
    const torenTank = new THREE.Mesh(mats.cyl(0.74, 0.78, 1.48, 16), mats.solid('#EA7A26', 0.34, 0.08));
    torenTank.position.set(torenX, roofY + 2.02, torenZ);
    torenTank.castShadow = true;
    const torenDome = new THREE.Mesh(mats.sphere(0.74, 12, 8), mats.solid('#EA7A26', 0.34, 0.08));
    torenDome.scale.set(1, 0.38, 1);
    torenDome.position.set(torenX, roofY + 2.74, torenZ);
    const torenCap = new THREE.Mesh(mats.cyl(0.24, 0.24, 0.14, 10), mats.matDarkMetal);
    torenCap.position.set(torenX, roofY + 3.04, torenZ);
    stageGroup.add(torenDeck, torenTank, torenDome, torenCap);

    // Stage 4 Grand Rooftop Kafe Matcha Atap: Teak Pergola, Bistro Tables, Parasols & Solar Panels!
    if (state.propertyStage >= 4) {
      // Teak Timber Pergola over Central Rooftop Terrace
      addInstanced(
        stageGroup,
        mats.box(0.18, 2.55, 0.18),
        mats.matTeakLouver,
        [
          { pos: [-3.4, roofY + 1.62, RUKO_Z - 2.35] },
          { pos: [3.4, roofY + 1.62, RUKO_Z - 2.35] },
          { pos: [-3.4, roofY + 1.62, RUKO_Z + 0.15] },
          { pos: [3.4, roofY + 1.62, RUKO_Z + 0.15] },
        ],
        { castShadow: true },
      );
      // Cross beams + Slatted Pergola Canopy
      addInstanced(stageGroup, mats.box(7.2, 0.16, 0.18), mats.matWoodDark, [
        { pos: [0, roofY + 2.92, RUKO_Z - 2.35] },
        { pos: [0, roofY + 2.92, RUKO_Z + 0.15] },
      ]);
      const slatSpecs: InstSpec[] = [];
      for (let i = -6; i <= 6; i++) {
        slatSpecs.push({ pos: [i * 0.54, roofY + 3.05, RUKO_Z - 1.1] });
      }
      addInstanced(stageGroup, mats.box(0.12, 0.1, 2.9), mats.matTeakLouver, slatSpecs, { castShadow: true });

      // Warm Pergola Bistro String Lights
      addInstanced(
        stageGroup,
        mats.sphere(0.1, 6, 6),
        mats.matLampBulb,
        [-2.4, -1.2, 0, 1.2, 2.4].map((lx) => ({ pos: [lx, roofY + 2.76, RUKO_Z - 1.1] as [number, number, number] })),
      );

      // 3 Rooftop Bistro Tables + Matcha Parasols + Planter Hedges
      const rTblXs = [-2.2, 0, 2.2];
      addInstanced(
        stageGroup,
        mats.cyl(0.56, 0.56, 0.08, 12),
        mats.matWood,
        rTblXs.map((tx) => ({ pos: [tx, roofY + 1.08, RUKO_Z - 1.15] as [number, number, number] })),
      );
      addInstanced(
        stageGroup,
        mats.cyl(0.06, 0.09, 0.72, 8),
        mats.matDarkMetal,
        rTblXs.map((tx) => ({ pos: [tx, roofY + 0.72, RUKO_Z - 1.15] as [number, number, number] })),
      );
      for (const ux of [-2.2, 2.2]) {
        const uPole = new THREE.Mesh(mats.cyl(0.045, 0.045, 2.0, 6), mats.matChrome);
        uPole.position.set(ux, roofY + 1.5, RUKO_Z - 1.15);
        const uTop = new THREE.Mesh(mats.cone(1.3, 0.5, 10), mats.solid('#4E8F43', 0.68));
        uTop.position.set(ux, roofY + 2.55, RUKO_Z - 1.15);
        uTop.castShadow = true;
        stageGroup.add(uPole, uTop);
      }

      // Angled Rooftop Solar Panels on East Utility Deck
      addInstanced(
        stageGroup,
        mats.box(1.55, 0.08, 1.05),
        mats.solid('#1E3A8A', 0.16, 0.58),
        [
          { pos: [4.85, roofY + 0.92, RUKO_Z - 1.7], rotX: 0.36 },
          { pos: [4.85, roofY + 0.92, RUKO_Z - 0.3], rotX: 0.36 },
        ],
        { castShadow: true },
      );
    }

    // Physical 3D Owned Facilities Rendered on Building!
    if (state.ownedFacilities.includes('genset_auto')) {
      const genset = new THREE.Mesh(mats.box(1.65, 1.18, 1.12), mats.solid('#EAB308', 0.42, 0.34));
      genset.position.set(-RUKO_WIDTH / 2 - 1.18, 0.74, RUKO_Z - 1.5);
      genset.castShadow = true;
      const exhaust = new THREE.Mesh(mats.cyl(0.07, 0.07, 0.65, 8), mats.matDarkMetal);
      exhaust.position.set(-RUKO_WIDTH / 2 - 1.58, 1.62, RUKO_Z - 1.75);
      const vent = new THREE.Mesh(mats.box(0.65, 0.52, 0.08), mats.matDarkMetal);
      vent.position.set(-RUKO_WIDTH / 2 - 1.18, 0.78, RUKO_Z - 0.92);
      stageGroup.add(genset, exhaust, vent);
    }
    if (state.ownedFacilities.includes('wifi_fiber')) {
      const mast = new THREE.Mesh(mats.cyl(0.045, 0.075, 2.45, 8), mats.matChrome);
      mast.position.set(5.85, roofY + 1.55, RUKO_Z - 2.25);
      const dish = new THREE.Mesh(mats.sphere(0.36, 10, 8), mats.matWhite);
      dish.scale.set(1, 1, 0.45);
      dish.position.set(5.85, roofY + 2.55, RUKO_Z - 2.1);
      const beacon = new THREE.Mesh(mats.sphere(0.09, 6, 6), mats.matTaillight);
      beacon.position.set(5.85, roofY + 2.86, RUKO_Z - 2.25);
      stageGroup.add(mast, dish, beacon);
    }
    if (state.ownedFacilities.includes('ac_central')) {
      addInstanced(
        stageGroup,
        mats.box(0.95, 0.65, 0.65),
        mats.matWhite,
        [-3.5, 0, 3.5].map((x) => ({ pos: [x, roofY + 0.7, RUKO_Z - 2.75] as [number, number, number] })),
        { castShadow: true },
      );
      addInstanced(
        stageGroup,
        mats.cyl(0.24, 0.24, 0.06, 10),
        mats.matDarkMetal,
        [-3.5, 0, 3.5].map((x) => ({ pos: [x, roofY + 1.04, RUKO_Z - 2.75] as [number, number, number] })),
      );
    }
    if (state.ownedFacilities.includes('cctv_smart')) {
      addInstanced(stageGroup, mats.sphere(0.16, 8, 8), mats.matWhite, [
        { pos: [-RUKO_WIDTH / 2 + 0.2, 3.35, bayFrontZ + 0.35] },
        { pos: [RUKO_WIDTH / 2 - 0.2, 3.35, bayFrontZ + 0.35] },
      ]);
    }
    if (state.ownedFacilities.includes('qris_pos')) {
      // Sleek QRIS Digital Totem on Front Courtyard
      const totem = new THREE.Mesh(mats.box(0.56, 1.38, 0.16), mats.matDarkMetal);
      totem.position.set(-6.4, 0.85, bayFrontZ + 2.25);
      totem.castShadow = true;
      const screen = new THREE.Mesh(mats.box(0.44, 0.72, 0.04), mats.matLampBulb);
      screen.position.set(-6.4, 1.08, bayFrontZ + 2.34);
      stageGroup.add(totem, screen);
    }

    // Live Custom Business Billboard on Steel Truss Supports + Twin Spotlights
    const billboard = new THREE.Mesh(
      mats.box(9.8, 2.35, 0.32),
      mats.sign(
        'ruko_billboard_v3',
        state.businessName,
        `BAB ${state.storyChapter} • ${state.ownerTitle.toUpperCase()}`,
        state.hasRoofNeon ? '#102238' : theme.trimColor,
        '#FFFFFF',
        state.hasRoofNeon ? '#FFCC33' : theme.accentColor,
        {
          emissive: state.hasRoofNeon ? '#FFAA33' : undefined,
          emissiveIntensity: state.hasRoofNeon ? 0.52 : 0,
          forceRefresh: true,
        },
      ),
    );
    billboard.position.set(0, roofY + 2.15, RUKO_Z + 1.65);
    billboard.castShadow = true;
    const bbFrame = new THREE.Mesh(mats.box(10.05, 2.55, 0.22), mats.matDarkMetal);
    bbFrame.position.set(0, roofY + 2.15, RUKO_Z + 1.58);
    stageGroup.add(billboard, bbFrame);

    addInstanced(stageGroup, mats.cyl(0.11, 0.13, 1.75, 8), mats.matDarkMetal, [
      { pos: [-3.8, roofY + 1.0, RUKO_Z + 1.58] },
      { pos: [0, roofY + 1.0, RUKO_Z + 1.58] },
      { pos: [3.8, roofY + 1.0, RUKO_Z + 1.58] },
    ]);
    addInstanced(stageGroup, mats.sphere(0.12, 6, 6), mats.matLampBulb, [
      { pos: [-2.8, roofY + 3.46, RUKO_Z + 2.02] },
      { pos: [0, roofY + 3.46, RUKO_Z + 2.02] },
      { pos: [2.8, roofY + 3.46, RUKO_Z + 2.02] },
    ]);

    // Next Floor Upgrade Board on Roof if Stage < 4
    if (state.propertyStage < 4) {
      const nextStage = state.propertyStage + 1;
      const cfg = PROPERTY_STAGES[nextStage];
      const expandBoard = new THREE.Mesh(
        mats.box(4.4, 1.35, 0.24),
        mats.sign(
          `expand_stage_${nextStage}`,
          `+ ${cfg.shortName}`,
          `${formatRp(cfg.cost, true)} (Bab ${cfg.minChapter})`,
          '#F59E0B',
          '#1F2421',
          '#1F5C4A',
        ),
      );
      expandBoard.position.set(5.45, roofY + 1.7, RUKO_Z - 1.55);
      expandBoard.rotation.y = 0.22;
      expandBoard.castShadow = true;
      registerPick(expandBoard, {
        kind: 'stage-upgrade',
        id: `stage_${nextStage}`,
        label: `🏗️ Bangun ${cfg.title}`,
        sublabel: `${formatRp(cfg.cost, true)} • Minimal Bab ${cfg.minChapter}`,
      });
      stageGroup.add(expandBoard);
    }

    // Si Juragan greets & serves actively right beside the Warkop counter on the tiled veranda!
    juraganSlot = new THREE.Vector3(-3.25, 0.58, bayFrontZ + 0.42);

    // 6 Clean Customer Queue Slots inside Plaza (z = 4.55..4.88 — 100% clear of z >= 5.25 sidewalk & terrace tables!)
    queueAnchors.push(
      new THREE.Vector3(-4.8, 0.16, 4.68),
      new THREE.Vector3(-2.9, 0.16, 4.82),
      new THREE.Vector3(-0.95, 0.16, 4.62),
      new THREE.Vector3(0.95, 0.16, 4.78),
      new THREE.Vector3(2.9, 0.16, 4.64),
      new THREE.Vector3(4.85, 0.16, 4.78),
    );
  }

  // Batch static shop props before any stage-pop scale animation!
  batchStaticGroup(stageGroup, 'batch_player_stage');

  // Elastic construction pop-in when upgrading visual stage!
  if (animateStagePop) {
    stageGroup.scale.set(0.05, 0.05, 0.05);
    popAnimations.push({ obj: stageGroup, progress: 0 });
  }

  return {
    stallPositions,
    queueAnchors,
    steamOrigins,
    crewSlots,
    juraganSlot,
    dinerSeats,
    barberPole,
  };
}

export function buildDecorExtras(scene: THREE.Scene, mats: MaterialLibrary): {
  fairyLightsGroup: THREE.Group;
  mascotCat: THREE.Group;
} {
  const fairyLightsGroup = new THREE.Group();
  fairyLightsGroup.name = 'decor_fairy_lights';
  addInstanced(fairyLightsGroup, mats.cyl(0.075, 0.1, 3.7, 8), mats.matDarkMetal, [
    { pos: [-8.4, 1.85, 4.8] },
    { pos: [0, 1.85, 4.8] },
    { pos: [8.4, 1.85, 4.8] },
  ]);
  const bulbSpecs: InstSpec[] = [];
  for (let i = 0; i < 17; i++) {
    const t = i / 16;
    const x = -8.4 + t * 16.8;
    const sag = Math.sin(t * Math.PI * 2) * 0.34;
    bulbSpecs.push({ pos: [x, 3.55 - Math.abs(sag), 4.8] });
  }
  addInstanced(fairyLightsGroup, mats.sphere(0.14, 7, 7), mats.matLampBulb, bulbSpecs);
  scene.add(fairyLightsGroup);

  // Sculpted Realistic-Stylized Kucing Oren Mascot (Rounded Body, Red Collar + Golden Bell!)
  const cat = new THREE.Group();
  cat.name = 'mascot_kucing_oren';
  const matOren = mats.solid('#EB882D', 0.72);
  const matCream = mats.solid('#FFF3DC', 0.78);
  const matEye = mats.solid('#18181B', 0.2);

  const body = new THREE.Mesh(mats.capsule(0.24, 0.42, 5, 10), matOren);
  body.rotation.x = Math.PI / 2;
  body.position.set(0, 0.32, 0);
  body.castShadow = true;

  const chest = new THREE.Mesh(mats.sphere(0.2, 8, 8), matCream);
  chest.position.set(0, 0.3, 0.24);

  const collar = new THREE.Mesh(mats.torus(0.18, 0.03, 6, 12), mats.solid('#DC2626', 0.45));
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.46, 0.3);
  const bell = new THREE.Mesh(mats.sphere(0.055, 8, 6), mats.matGold);
  bell.position.set(0, 0.42, 0.47);

  const head = new THREE.Mesh(mats.sphere(0.25, 10, 10), matOren);
  head.position.set(0, 0.62, 0.38);
  head.castShadow = true;
  const muzzle = new THREE.Mesh(mats.sphere(0.12, 8, 6), matCream);
  muzzle.scale.set(1.2, 0.75, 0.8);
  muzzle.position.set(0, 0.56, 0.59);
  const nose = new THREE.Mesh(mats.sphere(0.035, 6, 6), mats.solid('#F472B6', 0.5));
  nose.position.set(0, 0.59, 0.68);

  const earGeo = mats.cone(0.095, 0.22, 6);
  for (const ex of [-0.14, 0.14]) {
    const ear = new THREE.Mesh(earGeo, matOren);
    ear.position.set(ex, 0.86, 0.36);
    ear.rotation.z = ex < 0 ? 0.22 : -0.22;
    const eye = new THREE.Mesh(mats.sphere(0.038, 6, 6), matEye);
    eye.position.set(ex * 0.68, 0.65, 0.59);
    cat.add(ear, eye);
  }
  // 4 Paws
  addInstanced(cat, mats.capsule(0.065, 0.14, 4, 6), matCream, [
    { pos: [-0.14, 0.12, 0.22] },
    { pos: [0.14, 0.12, 0.22] },
    { pos: [-0.14, 0.12, -0.22] },
    { pos: [0.14, 0.12, -0.22] },
  ]);

  const tail = new THREE.Mesh(mats.capsule(0.045, 0.45, 4, 8), matOren);
  tail.position.set(0, 0.54, -0.44);
  tail.rotation.x = -0.65;
  tail.name = 'cat_tail';

  cat.add(body, chest, collar, bell, head, muzzle, nose, tail);
  cat.position.set(-4.35, 0.14, 3.6);
  scene.add(cat);

  return { fairyLightsGroup, mascotCat: cat };
}
