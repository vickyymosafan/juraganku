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
import { addInstanced, disposeGroupChildren, type InstSpec, type MaterialLibrary } from './materials';

const FLOOR_HEIGHT = 3.45;
const RUKO_Z = -2.2;
const RUKO_WIDTH = 14.0;
const RUKO_DEPTH = 6.8;

export interface PropertyBuildResult {
  stallPositions: Map<string, THREE.Vector3>;
  queueAnchors: THREE.Vector3[];
  steamOrigins: THREE.Vector3[];
  crewSlots: Map<string, THREE.Vector3>;
  barberPole: THREE.Object3D | null;
}

/**
 * Builds the 5-Stage Visually Evolving Player Property on the Main Kalibaru Lot:
 * - Stage 0 (Bab 0): Gerobak Kayu Dorong Titipan Pak Harjo on natural corner pad
 * - Stage 1 (Bab 1): Warung Tenda Anak Kampus + dining benches + live physical 3D stock rack
 * - Stage 2 (Bab 2): Sculpted Ruko Nusantara Lantai 1 (recessed glazed interiors + 3 stalls)
 * - Stage 3 (Bab 3): Ruko 2 Lantai + wrought-iron balcony + side stairs + AC units + barber pole
 * - Stage 4 (Bab 3 Akhir): Menara 3 Lantai + Rooftop Matcha Lounge + Toren + Neon Billboard + Facility props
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

  // Compute physical stock ratio for visual shelf fullness
  const totalWarkopStock = PRODUCTS.filter((p) => p.stallId === 'warkop').reduce((acc, p) => {
    const ps = state.products[p.id];
    return acc + (ps ? ps.stock + ps.consignedStock : 0);
  }, 0);
  const stockFillRatio = Math.min(1, totalWarkopStock / 30);

  const stageGroup = new THREE.Group();
  stageGroup.name = `player_property_stage_${state.propertyStage}`;
  root.add(stageGroup);

  // Queue slots in front of the active property so 3D customers line up organically!
  const queueAnchors: THREE.Vector3[] = [];

  if (state.propertyStage === 0) {
    // ==================== STAGE 0: GEROBAK KAYU TITIPAN PAK HARJO ====================
    const dirtPad = new THREE.Mesh(mats.box(9.4, 0.1, 7.6), mats.solid('#C6B392', 0.94));
    dirtPad.position.set(0, 0.05, 0.8);
    dirtPad.receiveShadow = true;
    stageGroup.add(dirtPad);

    // Corner wooden plot markers showing future land waiting to grow
    addInstanced(
      stageGroup,
      mats.box(0.16, 0.65, 0.16),
      mats.matWoodDark,
      [
        { pos: [-4.4, 0.34, -2.7] },
        { pos: [4.4, 0.34, -2.7] },
        { pos: [-4.4, 0.34, 4.2] },
        { pos: [4.4, 0.34, 4.2] },
      ],
      { castShadow: true },
    );

    const cart = new THREE.Group();
    cart.name = 'gerobak_pak_harjo';
    cart.position.set(0, 0.1, 0.4);

    const cartPick: Interactive3DPick = {
      kind: 'stall',
      id: 'warkop',
      label: state.cartOwned ? '🛒 Gerobak Milikmu' : '🛒 Gerobak Titipan Pak Harjo',
      sublabel: state.cartOwned
        ? 'Klik atur harga, kulakan & lihat Evolusi ke Warung Tenda'
        : `Klik kelola jualan • Tebus Gerobak ${formatRp(CART_BUYOUT_COST, true)}`,
    };

    // Lower cart wooden cabinet
    const body = new THREE.Mesh(mats.box(2.7, 1.08, 1.32), mats.matWood);
    body.position.set(0, 0.88, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    registerPick(body, cartPick);
    cart.add(body);

    // Side dark wood framing trim & push handles
    const trimTop = new THREE.Mesh(mats.box(2.86, 0.12, 1.46), mats.matWoodDark);
    trimTop.position.set(0, 1.46, 0);
    trimTop.castShadow = true;
    cart.add(trimTop);

    addInstanced(cart, mats.cyl(0.05, 0.05, 0.72, 6), mats.matWoodDark, [
      { pos: [-1.62, 1.25, -0.45], rotZ: Math.PI / 2 },
      { pos: [-1.62, 1.25, 0.45], rotZ: Math.PI / 2 },
    ]);

    // 2 Spoked Wooden Wheels + Front Support Leg
    const wheelGeo = new THREE.TorusGeometry(0.42, 0.07, 8, 16);
    wheelGeo.userData.shared = true;
    for (const wz of [-0.72, 0.72]) {
      const wheel = new THREE.Mesh(wheelGeo, mats.matDarkMetal);
      wheel.position.set(0.55, 0.46, wz);
      wheel.castShadow = true;
      const hub = new THREE.Mesh(mats.cyl(0.12, 0.12, 0.12, 8), mats.matWoodDark);
      hub.rotation.x = Math.PI / 2;
      hub.position.set(0.55, 0.46, wz);
      cart.add(wheel, hub);
    }
    const leg = new THREE.Mesh(mats.box(0.12, 0.48, 0.95), mats.matDarkMetal);
    leg.position.set(-0.95, 0.24, 0);
    cart.add(leg);

    // 4 Canopy Timber Posts + Striped Blue/Cream Tarpaulin Roof
    addInstanced(
      cart,
      mats.box(0.1, 1.45, 0.1),
      mats.matWoodDark,
      [
        { pos: [-1.28, 2.15, -0.58] },
        { pos: [1.28, 2.15, -0.58] },
        { pos: [-1.28, 2.15, 0.58] },
        { pos: [1.28, 2.15, 0.58] },
      ],
      { castShadow: true },
    );
    const tarp = new THREE.Mesh(
      mats.box(3.35, 0.16, 2.05),
      mats.awning(state.cartOwned ? '#E07A3F' : '#2563EB', '#FFF8EC'),
    );
    tarp.position.set(0, 2.92, 0.06);
    tarp.rotation.x = 0.14;
    tarp.castShadow = true;
    registerPick(tarp, cartPick);
    cart.add(tarp);

    // Glass Gorengan Display Case + Golden Gorengan pieces inside (scales with stock!)
    const glassBox = new THREE.Mesh(mats.box(1.15, 0.68, 0.78), mats.matGlassClear);
    glassBox.position.set(-0.55, 1.86, 0.12);
    cart.add(glassBox);
    const visibleGorengan = Math.max(0, Math.round(stockFillRatio * 6));
    if (visibleGorengan > 0) {
      addInstanced(
        cart,
        mats.sphere(0.11, 7, 6),
        mats.solid('#E6951D', 0.65),
        Array.from({ length: visibleGorengan }, (_, i) => ({
          pos: [-0.88 + (i % 3) * 0.3, 1.64 + Math.floor(i / 3) * 0.16, 0.12] as [number, number, number],
          scale: [1.25, 0.7, 0.9] as [number, number, number],
        })),
      );
    }

    // Insulated Es Teh Dispenser (Termos Es) + Cup Stack
    const termos = new THREE.Mesh(mats.cyl(0.28, 0.26, 0.62, 12), mats.solid('#0284C7', 0.35, 0.1));
    termos.position.set(0.68, 1.82, 0.05);
    termos.castShadow = true;
    const termosLid = new THREE.Mesh(mats.cyl(0.3, 0.3, 0.09, 12), mats.matWhite);
    termosLid.position.set(0.68, 2.15, 0.05);
    const cupStack = new THREE.Mesh(mats.cyl(0.1, 0.08, 0.38, 10), mats.matWhite);
    cupStack.position.set(1.12, 1.71, 0.25);
    cart.add(termos, termosLid, cupStack);

    // Hanging Warm Bohlam Bulb
    const bulb = new THREE.Mesh(mats.sphere(0.13, 8, 8), mats.matLampBulb);
    bulb.position.set(0, 2.58, 0.45);
    cart.add(bulb);

    // Signboard on Front of Cart
    const cartSign = new THREE.Mesh(
      mats.box(2.5, 0.56, 0.12),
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
    cartSign.position.set(0, 2.98, 1.05);
    registerPick(cartSign, cartPick);
    cart.add(cartSign);

    // 2 Plastic Street Stools (Bangku Bakso) beside Cart
    addInstanced(
      cart,
      mats.cyl(0.24, 0.28, 0.44, 8),
      mats.solid('#DC2626', 0.45),
      [
        { pos: [-2.15, 0.22, 0.65] },
        { pos: [2.15, 0.22, 0.65] },
      ],
      { castShadow: true },
    );

    stageGroup.add(cart);
    stallPositions.set('warkop', new THREE.Vector3(0, 1.9, 1.6));
    steamOrigins.push(new THREE.Vector3(-0.55, 2.05, 0.52));

    queueAnchors.push(
      new THREE.Vector3(-1.35, 0.12, 2.55),
      new THREE.Vector3(0.0, 0.12, 2.65),
      new THREE.Vector3(1.35, 0.12, 2.55),
    );
  } else if (state.propertyStage === 1) {
    // ==================== STAGE 1: WARUNG TENDA ANAK KAMPUS ====================
    const pad = new THREE.Mesh(mats.box(11.6, 0.18, 9.2), mats.matCobble);
    pad.position.set(0, 0.09, -0.4);
    pad.receiveShadow = true;
    stageGroup.add(pad);

    const wPick: Interactive3DPick = {
      kind: 'stall',
      id: 'warkop',
      label: `⛺ ${state.businessName} (Warung Tenda)`,
      sublabel: 'Es Teh, Gorengan, Kopi Susu & Indomie • Klik kelola',
    };

    // Steel Tent Frame Poles (6)
    addInstanced(
      stageGroup,
      mats.cyl(0.08, 0.09, 3.3, 8),
      mats.matDarkMetal,
      [
        { pos: [-4.4, 1.75, -3.5] },
        { pos: [0, 1.75, -3.5] },
        { pos: [4.4, 1.75, -3.5] },
        { pos: [-4.4, 1.75, 2.1] },
        { pos: [0, 1.75, 2.1] },
        { pos: [4.4, 1.75, 2.1] },
      ],
      { castShadow: true },
    );

    // Sloped Striped Tent Canopy Roof
    const tentRoof = new THREE.Mesh(
      mats.box(9.6, 0.24, 6.4),
      mats.awning('#E07A3F', '#FFF8EC'),
    );
    tentRoof.position.set(0, 3.45, -0.7);
    tentRoof.rotation.x = 0.08;
    tentRoof.castShadow = true;
    registerPick(tentRoof, wPick);
    stageGroup.add(tentRoof);

    // Back & Side Tarpaulin Wind Wall
    const backWall = new THREE.Mesh(mats.box(8.8, 2.6, 0.14), mats.solid('#F7EBCE', 0.85));
    backWall.position.set(0, 1.48, -3.45);
    backWall.receiveShadow = true;
    stageGroup.add(backWall);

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
    banner.position.set(0, 3.25, 2.25);
    banner.castShadow = true;
    registerPick(banner, wPick);
    stageGroup.add(banner);

    // Long L-shaped Wooden Serving Counter + Coffee Machine + Glass Display
    const counter = new THREE.Mesh(mats.box(5.2, 1.05, 1.0), mats.matWood);
    counter.position.set(-1.3, 0.7, -1.0);
    counter.castShadow = true;
    registerPick(counter, wPick);
    stageGroup.add(counter);

    const glassCase = new THREE.Mesh(mats.box(1.5, 0.65, 0.72), mats.matGlassClear);
    glassCase.position.set(-2.5, 1.54, -0.92);
    const espresso = new THREE.Mesh(mats.box(0.68, 0.58, 0.55), mats.matDarkMetal);
    espresso.position.set(-0.9, 1.5, -0.95);
    const noodlePot = new THREE.Mesh(mats.cyl(0.32, 0.3, 0.38, 12), mats.solid('#CBD5E1', 0.25, 0.75));
    noodlePot.position.set(0.35, 1.42, -0.95);
    stageGroup.add(glassCase, espresso, noodlePot);

    // Dynamic 3D Physical Stock Rack Behind Counter!
    const rack = new THREE.Mesh(mats.box(4.6, 2.1, 0.55), mats.matWoodDark);
    rack.position.set(-1.3, 1.25, -3.05);
    rack.castShadow = true;
    stageGroup.add(rack);
    const visibleStockBoxes = Math.max(0, Math.round(stockFillRatio * 10));
    if (visibleStockBoxes > 0) {
      const boxPalette = ['#38BDF8', '#F59E0B', '#D97706', '#EF4444'];
      addInstanced(
        stageGroup,
        mats.box(0.36, 0.32, 0.34),
        mats.solid('#FFFFFF', 0.5),
        Array.from({ length: visibleStockBoxes }, (_, i) => ({
          pos: [-3.1 + (i % 5) * 0.85, 0.95 + Math.floor(i / 5) * 0.65, -2.92] as [number, number, number],
          color: boxPalette[i % boxPalette.length],
        })),
      );
    }

    // 2 Wooden Dining Tables + Benches
    for (const tz of [-1.2, 0.8]) {
      const tbl = new THREE.Mesh(mats.box(1.8, 0.12, 0.95), mats.matWood);
      tbl.position.set(2.8, 0.82, tz);
      tbl.castShadow = true;
      const legA = new THREE.Mesh(mats.box(0.14, 0.72, 0.75), mats.matWoodDark);
      legA.position.set(2.15, 0.46, tz);
      const legB = new THREE.Mesh(mats.box(0.14, 0.72, 0.75), mats.matWoodDark);
      legB.position.set(3.45, 0.46, tz);
      const bench = new THREE.Mesh(mats.box(1.65, 0.44, 0.36), mats.matWoodDark);
      bench.position.set(2.8, 0.38, tz + 0.72);
      stageGroup.add(tbl, legA, legB, bench);
    }

    // Upgrade Signboard previewing Ruko Nusantara Lt 1
    if (state.storyChapter >= 2) {
      const nextCfg = PROPERTY_STAGES[2];
      const upBoard = new THREE.Mesh(
        mats.box(3.8, 1.25, 0.2),
        mats.sign('upgrade_to_ruko', '+ BANGUN RUKO LT 1', formatRp(nextCfg.cost, true), '#F59E0B', '#1F2421', '#1F5C4A'),
      );
      upBoard.position.set(4.8, 1.85, -3.2);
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
    steamOrigins.push(new THREE.Vector3(0.35, 1.75, -0.95), new THREE.Vector3(-0.9, 1.85, -0.95));
    queueAnchors.push(
      new THREE.Vector3(-3.2, 0.18, 2.75),
      new THREE.Vector3(-1.4, 0.18, 2.85),
      new THREE.Vector3(0.4, 0.18, 2.85),
      new THREE.Vector3(2.2, 0.18, 2.75),
    );
  } else {
    // ==================== STAGE 2 / 3 / 4: SCULPTED RUKO NUSANTARA 1–3 LANTAI ====================
    const plaza = new THREE.Mesh(mats.box(17.8, 0.16, 13.0), mats.matCobble);
    plaza.position.set(0, 0.08, -0.5);
    plaza.receiveShadow = true;
    stageGroup.add(plaza);

    const floors = state.propertyStage === 2 ? 1 : state.propertyStage === 3 ? 2 : 3;
    const totalH = floors * FLOOR_HEIGHT;

    // Elevated Stone Plinth + Front Entrance Steps
    const plinth = new THREE.Mesh(mats.box(RUKO_WIDTH + 0.7, 0.4, RUKO_DEPTH + 0.7), mats.matThemeTrim);
    plinth.position.set(0, 0.34, RUKO_Z);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    stageGroup.add(plinth);

    const pillarSpecs: InstSpec[] = [];
    const balconyRailSpecs: InstSpec[] = [];
    const balconyFloorSpecs: InstSpec[] = [];

    for (let f = 1; f <= floors; f++) {
      const baseY = 0.54 + (f - 1) * FLOOR_HEIGHT;
      const bayFrontZ = RUKO_Z + RUKO_DEPTH / 2;

      // Main Architectural Floor Shell
      const shell = new THREE.Mesh(mats.box(RUKO_WIDTH, FLOOR_HEIGHT - 0.16, RUKO_DEPTH), mats.matThemeWall);
      shell.position.set(0, baseY + (FLOOR_HEIGHT - 0.16) / 2, RUKO_Z);
      shell.castShadow = true;
      shell.receiveShadow = true;
      stageGroup.add(shell);

      // Profiled Cornice Ledge
      const cornice = new THREE.Mesh(mats.box(RUKO_WIDTH + 0.56, 0.28, RUKO_DEPTH + 0.62), mats.matThemeTrim);
      cornice.position.set(0, baseY + FLOOR_HEIGHT - 0.04, RUKO_Z + 0.1);
      cornice.castShadow = true;
      stageGroup.add(cornice);

      for (const px of [-6.9, -2.32, 2.32, 6.9]) {
        pillarSpecs.push({ pos: [px, baseY + FLOOR_HEIGHT / 2, bayFrontZ + 0.12] });
      }

      const floorStalls = STALLS.filter((s) => s.floor === f);
      for (const sDef of floorStalls) {
        const st = state.stalls[sDef.id];
        const unlocked = Boolean(st?.unlocked);
        const bayX = (sDef.slotIndex - 1) * 4.58;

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

        // Recessed Shop Interior Alcove + Transparent Glass Window!
        if (unlocked) {
          const interiorBack = new THREE.Mesh(mats.box(3.65, 1.95, 0.12), mats.matWindowGlow);
          interiorBack.position.set(0, 1.05, -0.35);
          const counter = new THREE.Mesh(mats.box(3.3, 0.78, 0.55), mats.matWood);
          counter.position.set(0, 0.45, -0.05);
          const glassPane = new THREE.Mesh(mats.box(3.75, 1.95, 0.1), mats.matGlassClear);
          glassPane.position.set(0, 1.05, 0.12);
          registerPick(glassPane, pick);
          bayGroup.add(interiorBack, counter, glassPane);
          crewSlots.set(sDef.id, new THREE.Vector3(bayX, baseY + 0.1, bayFrontZ - 0.05));
        } else {
          const shutter = new THREE.Mesh(mats.box(3.75, 1.95, 0.18), mats.solid('#6B7280', 0.78, 0.18));
          shutter.position.set(0, 1.05, 0.08);
          registerPick(shutter, pick);
          bayGroup.add(shutter);
        }

        // Scalloped Striped Awning
        const awning = new THREE.Mesh(
          mats.box(4.05, 0.18, 1.42),
          mats.awning(unlocked ? sDef.awningColor : '#8A8F99'),
        );
        awning.position.set(0, 2.2, 0.66);
        awning.rotation.x = 0.24;
        awning.castShadow = true;
        registerPick(awning, pick);
        bayGroup.add(awning);

        // Framed 3D Stall Signboard
        const signFrame = new THREE.Mesh(mats.box(3.72, 0.84, 0.14), mats.matDarkMetal);
        signFrame.position.set(0, 2.86, 0.12);
        const signFace = new THREE.Mesh(
          mats.box(3.56, 0.7, 0.16),
          mats.sign(
            `stall_v2_${sDef.id}_${unlocked ? st.level : 'locked'}`,
            sDef.shortName,
            unlocked ? `LV ${st.level} • BUKA` : `BUKA ${formatRp(sDef.unlockCost, true)}`,
            unlocked ? sDef.accentColor : '#4A515E',
            '#FFFFFF',
            unlocked ? '#FFE082' : '#CBD5E1',
          ),
        );
        signFace.position.set(0, 2.86, 0.18);
        registerPick(signFace, pick);
        bayGroup.add(signFrame, signFace);

        // Signature 3D Props per Stall!
        if (f === 1 && unlocked) {
          if (sDef.id === 'warkop') {
            const tbl = new THREE.Mesh(mats.cyl(0.66, 0.66, 0.1, 12), mats.matWood);
            tbl.position.set(-0.75, 0.72, 2.05);
            tbl.castShadow = true;
            const leg = new THREE.Mesh(mats.cyl(0.08, 0.12, 0.72, 8), mats.matDarkMetal);
            leg.position.set(-0.75, 0.36, 2.05);
            const cup = new THREE.Mesh(mats.cyl(0.08, 0.06, 0.18, 8), mats.matWhite);
            cup.position.set(-0.6, 0.86, 2.05);
            bayGroup.add(tbl, leg, cup);
            addInstanced(
              bayGroup,
              mats.cyl(0.24, 0.28, 0.44, 8),
              mats.solid('#E07A3F', 0.65),
              [{ pos: [-1.52, 0.22, 2.05] }, { pos: [0.02, 0.22, 2.05] }],
              { castShadow: true },
            );
            steamOrigins.push(new THREE.Vector3(bayX - 0.6, baseY + 1.1, bayFrontZ + 2.05));
          } else if (sDef.id === 'sembako') {
            addInstanced(
              bayGroup,
              mats.cyl(0.24, 0.24, 0.56, 10),
              mats.solid('#38BDF8', 0.22, 0.08),
              [0, 1, 2].map((g) => ({ pos: [-1.15 + g * 0.56, 0.28, 1.45] as [number, number, number] })),
              { castShadow: true },
            );
            addInstanced(
              bayGroup,
              mats.cyl(0.22, 0.22, 0.42, 10),
              mats.solid('#22C55E', 0.45, 0.12),
              [0, 1].map((g) => ({ pos: [0.85 + g * 0.52, 0.21, 1.45] as [number, number, number] })),
              { castShadow: true },
            );
          } else if (sDef.id === 'bakso') {
            const cart = new THREE.Mesh(mats.box(1.65, 1.15, 0.78), mats.matWood);
            cart.position.set(0.55, 0.62, 1.72);
            cart.castShadow = true;
            const glass = new THREE.Mesh(mats.box(1.48, 0.56, 0.66), mats.matGlassClear);
            glass.position.set(0.55, 1.44, 1.72);
            const pot = new THREE.Mesh(mats.cyl(0.26, 0.24, 0.34, 10), mats.solid('#CBD5E1', 0.25, 0.72));
            pot.position.set(0.95, 1.38, 1.72);
            bayGroup.add(cart, glass, pot);
            steamOrigins.push(new THREE.Vector3(bayX + 0.95, baseY + 1.65, bayFrontZ + 1.72));
          }
        } else if (f >= 2) {
          balconyFloorSpecs.push({ pos: [bayX, baseY + 0.06, bayFrontZ + 0.48] });
          balconyRailSpecs.push({ pos: [bayX, baseY + 0.42, bayFrontZ + 0.88] });
          if (sDef.id === 'barber' && unlocked) {
            const pole = new THREE.Mesh(mats.cyl(0.14, 0.14, 0.88, 12), mats.awning('#2563EB', '#EF4444'));
            pole.position.set(-1.95, 1.45, 0.42);
            bayGroup.add(pole);
            barberPole = pole;
          }
        }

        stallPositions.set(sDef.id, new THREE.Vector3(bayX, baseY + 1.85, bayFrontZ + 1.35));
        stageGroup.add(bayGroup);
      }
    }

    addInstanced(stageGroup, mats.box(0.36, FLOOR_HEIGHT, 0.4), mats.matThemeTrim, pillarSpecs, {
      castShadow: true,
    });
    addInstanced(stageGroup, mats.box(4.1, 0.14, 0.95), mats.matConcrete, balconyFloorSpecs, {
      castShadow: true,
    });
    addInstanced(stageGroup, mats.box(4.0, 0.52, 0.08), mats.matDarkMetal, balconyRailSpecs);

    // Side Exterior Staircase for 2+ Floors
    if (floors >= 2) {
      for (let step = 0; step < floors * 6; step++) {
        const stMesh = new THREE.Mesh(mats.box(1.0, 0.18, 0.45), mats.matConcrete);
        stMesh.position.set(RUKO_WIDTH / 2 + 0.55, 0.7 + step * 0.55, RUKO_Z - 2.2 + (step % 6) * 0.62);
        stMesh.castShadow = true;
        stageGroup.add(stMesh);
      }
    }

    // Rooftop Deck, Orange Water Tank (Toren Air), Rooftop Pergola (Stage 4), & Custom Neon Billboard
    const roofY = 0.54 + totalH;
    const roofSlab = new THREE.Mesh(mats.box(RUKO_WIDTH + 0.65, 0.4, RUKO_DEPTH + 0.65), mats.matThemeRoof);
    roofSlab.position.set(0, roofY + 0.18, RUKO_Z);
    roofSlab.castShadow = true;
    roofSlab.receiveShadow = true;
    stageGroup.add(roofSlab);

    // Rooftop Parapet Balustrade
    addInstanced(stageGroup, mats.box(RUKO_WIDTH + 0.3, 0.52, 0.18), mats.matThemeTrim, [
      { pos: [0, roofY + 0.62, RUKO_Z - RUKO_DEPTH / 2] },
      { pos: [0, roofY + 0.62, RUKO_Z + RUKO_DEPTH / 2] },
    ]);

    // Iconic Orange Indonesian Water Tank (Toren)
    const torenStand = new THREE.Mesh(mats.box(1.25, 0.72, 1.25), mats.matDarkMetal);
    torenStand.position.set(-5.4, roofY + 0.72, RUKO_Z - 1.7);
    const torenTank = new THREE.Mesh(mats.cyl(0.76, 0.8, 1.52, 14), mats.solid('#EA7A26', 0.38, 0.08));
    torenTank.position.set(-5.4, roofY + 1.78, RUKO_Z - 1.7);
    torenTank.castShadow = true;
    stageGroup.add(torenStand, torenTank);

    // Rooftop Matcha Lounge Umbrellas when Stage 4 (3 Floors)
    if (state.propertyStage >= 4) {
      for (const ux of [-2.4, 2.4]) {
        const uPole = new THREE.Mesh(mats.cyl(0.06, 0.06, 2.2, 6), mats.matWhite);
        uPole.position.set(ux, roofY + 1.4, RUKO_Z - 1.6);
        const uTop = new THREE.Mesh(mats.cone(1.45, 0.62, 8), mats.solid('#4E8F43', 0.7));
        uTop.position.set(ux, roofY + 2.55, RUKO_Z - 1.6);
        uTop.castShadow = true;
        stageGroup.add(uPole, uTop);
      }
    }

    // Physical 3D Facilities visible on the building!
    if (state.ownedFacilities.includes('genset_auto')) {
      const genset = new THREE.Mesh(mats.box(1.55, 1.15, 1.1), mats.solid('#EAB308', 0.45, 0.3));
      genset.position.set(-RUKO_WIDTH / 2 - 1.1, 0.72, RUKO_Z - 1.5);
      genset.castShadow = true;
      stageGroup.add(genset);
    }
    if (state.ownedFacilities.includes('wifi_fiber')) {
      const mast = new THREE.Mesh(mats.cyl(0.05, 0.07, 2.2, 6), mats.matDarkMetal);
      mast.position.set(5.4, roofY + 1.4, RUKO_Z - 1.8);
      const dish = new THREE.Mesh(mats.sphere(0.32, 10, 8), mats.matWhite);
      dish.position.set(5.4, roofY + 2.45, RUKO_Z - 1.8);
      stageGroup.add(mast, dish);
    }
    if (state.ownedFacilities.includes('ac_central')) {
      addInstanced(
        stageGroup,
        mats.box(0.85, 0.58, 0.45),
        mats.matWhite,
        [-4.5, 0, 4.5].map((x) => ({ pos: [x, roofY + 0.65, RUKO_Z - 2.6] as [number, number, number] })),
        { castShadow: true },
      );
    }

    // Live Custom Business Billboard on Rooftop
    const billboard = new THREE.Mesh(
      mats.box(9.6, 2.3, 0.34),
      mats.sign(
        'ruko_billboard_v2',
        state.businessName,
        `BAB ${state.storyChapter} • ${state.ownerTitle.toUpperCase()}`,
        state.hasRoofNeon ? '#14263B' : theme.trimColor,
        '#FFFFFF',
        state.hasRoofNeon ? '#FFCC33' : theme.accentColor,
        {
          emissive: state.hasRoofNeon ? '#FFAA33' : undefined,
          emissiveIntensity: state.hasRoofNeon ? 0.5 : 0,
          forceRefresh: true,
        },
      ),
    );
    billboard.position.set(0, roofY + 2.05, RUKO_Z + 1.5);
    billboard.castShadow = true;
    stageGroup.add(billboard);

    addInstanced(stageGroup, mats.cyl(0.12, 0.14, 1.5, 8), mats.matDarkMetal, [
      { pos: [-3.6, roofY + 0.9, RUKO_Z + 1.5] },
      { pos: [3.6, roofY + 0.9, RUKO_Z + 1.5] },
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
      expandBoard.position.set(5.4, roofY + 1.65, RUKO_Z - 1.6);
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

    // 6 Physical Customer Queue Slots across Ruko Front Courtyard
    queueAnchors.push(
      new THREE.Vector3(-4.6, 0.16, 3.0),
      new THREE.Vector3(-2.6, 0.16, 3.2),
      new THREE.Vector3(-0.6, 0.16, 3.0),
      new THREE.Vector3(1.4, 0.16, 3.2),
      new THREE.Vector3(3.4, 0.16, 3.0),
      new THREE.Vector3(5.2, 0.16, 3.2),
    );
  }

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
    barberPole,
  };
}

export function buildDecorExtras(scene: THREE.Scene, mats: MaterialLibrary): {
  fairyLightsGroup: THREE.Group;
  mascotCat: THREE.Group;
} {
  const fairyLightsGroup = new THREE.Group();
  fairyLightsGroup.name = 'decor_fairy_lights';
  addInstanced(fairyLightsGroup, mats.cyl(0.08, 0.1, 3.6, 6), mats.matDarkMetal, [
    { pos: [-8.2, 1.8, 4.8] },
    { pos: [0, 1.8, 4.8] },
    { pos: [8.2, 1.8, 4.8] },
  ]);
  const bulbSpecs: InstSpec[] = [];
  for (let i = 0; i < 15; i++) {
    const t = i / 14;
    const x = -8.2 + t * 16.4;
    const sag = Math.sin(t * Math.PI * 2) * 0.35;
    bulbSpecs.push({ pos: [x, 3.45 - Math.abs(sag), 4.8] });
  }
  addInstanced(fairyLightsGroup, mats.sphere(0.18, 7, 7), mats.matLampBulb, bulbSpecs);
  scene.add(fairyLightsGroup);

  // Sculpted Kucing Oren Mascot
  const cat = new THREE.Group();
  cat.name = 'mascot_kucing_oren';
  const matOren = mats.solid('#EB882D', 0.72);
  const matCream = mats.solid('#FFF3DC', 0.78);
  const body = new THREE.Mesh(mats.box(0.62, 0.4, 0.88), matOren);
  body.position.y = 0.32;
  body.castShadow = true;
  const head = new THREE.Mesh(mats.box(0.48, 0.44, 0.46), matOren);
  head.position.set(0, 0.56, 0.5);
  head.castShadow = true;
  const muzzle = new THREE.Mesh(mats.box(0.26, 0.16, 0.12), matCream);
  muzzle.position.set(0, 0.46, 0.75);
  const earGeo = mats.cone(0.1, 0.22, 4);
  for (const ex of [-0.14, 0.14]) {
    const ear = new THREE.Mesh(earGeo, matOren);
    ear.position.set(ex, 0.85, 0.5);
    cat.add(ear);
  }
  const tail = new THREE.Mesh(mats.cyl(0.055, 0.075, 0.62, 6), matOren);
  tail.position.set(0, 0.54, -0.56);
  tail.rotation.x = -0.6;
  tail.name = 'cat_tail';
  cat.add(body, head, muzzle, tail);
  cat.position.set(-4.2, 0.14, 3.4);
  scene.add(cat);

  return { fairyLightsGroup, mascotCat: cat };
}
