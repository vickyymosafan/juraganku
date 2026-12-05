import * as THREE from 'three';
import {
  DECOR_THEMES,
  PRODUCTS,
  PROPERTY_STAGES,
  STALLS,
} from '../game/catalog';
import type { GameState, Interactive3DPick, PropertyStage } from '../game/types';
import { formatRp } from '../ui/format';
import type { AvatarObstacleBox } from './avatar/types';
import { batchStaticGroup } from './engine/StaticBatcher';
import { addInstanced, disposeGroupChildren, type InstSpec, type MaterialLibrary } from './materials';
import { makeSeatAnchor, SPATIAL } from './world/SpatialLayout';

const FLOOR_HEIGHT = 3.55;
const RUKO_Z = -2.2;
const RUKO_WIDTH = 14.4;
const RUKO_DEPTH = 6.8;

const sharedHitboxMat = new THREE.MeshBasicMaterial({ visible: false });
sharedHitboxMat.userData.shared = true;

export function getPlayerPropertyObstacleBox(
  stage: PropertyStage,
  mobileCartMode = false,
): AvatarObstacleBox {
  if (stage === 0) {
    if (mobileCartMode) {
      // Leave east yard parking bay (`house_yard_slot_01`) and porch door completely walkable!
      return {
        minX: -5.25,
        maxX: -0.15,
        minZ: -4.55,
        maxZ: -0.25,
        maxY: 3.4,
        label: 'rumah_tinggal',
      };
    }
    return {
      minX: -5.3,
      maxX: 4.75,
      minZ: -4.6,
      maxZ: 1.35,
      maxY: 3.4,
      label: 'rumah_warung',
    };
  }
  if (stage === 1) {
    return {
      minX: -4.1,
      maxX: 4.1,
      minZ: -3.2,
      maxZ: 1.55,
      maxY: 4.2,
      label: 'warung',
    };
  }
  return {
    minX: -7.25,
    maxX: 7.25,
    minZ: -5.65,
    maxZ: 2.25,
    maxY: stage >= 4 ? 14 : 8.5,
    label: 'ruko',
  };
}

export interface PropertyBuildResult {
  stallPositions: Map<string, THREE.Vector3>;
  stallUpgradeGroups: Map<string, THREE.Object3D>;
  bayDoorAnchors: Map<string, THREE.Vector3>;
  facilityAnchors: Map<string, THREE.Vector3>;
  facilityGroups: Map<string, THREE.Object3D>;
  queueAnchors: THREE.Vector3[];
  steamOrigins: THREE.Vector3[];
  crewSlots: Map<string, THREE.Vector3>;
  juraganSlot: THREE.Vector3;
  dinerSeats: { pos: THREE.Vector3; rotY: number }[];
  barberPole: THREE.Object3D | null;
  stageGroup: THREE.Group;
}

/**
 * Builds the 5-Stage Visually Evolving Nusantara Player Property on the Main Kalibaru Lot:
 * - Stage 0: Rumah Tinggal Sederhana + Warung Kecil di Samping Rumah
 * - Stage 1: Warung Tenda Anak Kampus (steel truss, pitched striped tenda, string lights, ceramic bar, live stock rack, dining tables)
 * - Stage 2: Ruko Nusantara Lantai 1 (terrace steps, fluted pilasters, genteng eaves, recessed glazed interiors, AC units, signature props)
 * - Stage 3: Ruko Nusantara 2 Lantai (wrought-iron balcony balusters, teak louver sunscreens, steel side stairs, barber/laundry/konter interiors)
 * - Stage 4: Menara Komersial 3 Lantai + Kafe Matcha Atap (curtain-wall glass, timber pergola, parasols, solar panels, toren, neon billboard, facilities)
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
  const stallUpgradeGroups = new Map<string, THREE.Object3D>();
  const bayDoorAnchors = new Map<string, THREE.Vector3>();
  const facilityAnchors = new Map<string, THREE.Vector3>();
  const facilityGroups = new Map<string, THREE.Object3D>();
  const crewSlots = new Map<string, THREE.Vector3>();
  const steamOrigins: THREE.Vector3[] = [];
  const dinerSeats: { pos: THREE.Vector3; rotY: number }[] = [];
  let juraganSlot = new THREE.Vector3(0.15, 0.12, -0.78);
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
    // ==================== STAGE 0: RUMAH TINGGAL + WARUNG KECIL DI SAMPING RUMAH ====================
    // Compacted warm courtyard apron & front cobblestone strip
    const courtyardPad = new THREE.Mesh(mats.box(11.0, 0.11, 9.2), mats.solid('#C6B28F', 0.92));
    courtyardPad.position.set(0, 0.055, 0.2);
    courtyardPad.receiveShadow = true;
    stageGroup.add(courtyardPad);

    const welcomeStrip = new THREE.Mesh(mats.box(6.4, 0.04, 3.2), mats.matCobble);
    welcomeStrip.position.set(1.5, 0.12, 1.85);
    welcomeStrip.receiveShadow = true;
    stageGroup.add(welcomeStrip);

    // 1. RUMAH TINGGAL SEDERHANA (Left/Center: x in [-5.2, -0.2], z in [-4.4, 0.2])
    const rumahGroup = new THREE.Group();
    rumahGroup.name = 'rumah_tinggal';

    const housePlinth = new THREE.Mesh(mats.box(5.0, 0.24, 4.6), mats.matConcrete);
    housePlinth.position.set(-2.7, 0.12, -2.1);
    housePlinth.receiveShadow = true;
    housePlinth.castShadow = true;
    const porchStep = new THREE.Mesh(mats.box(2.2, 0.12, 0.55), mats.matConcrete);
    porchStep.position.set(-2.7, 0.06, 0.36);
    porchStep.receiveShadow = true;

    const houseShell = new THREE.Mesh(mats.box(4.6, 2.85, 3.8), mats.matThemeWall);
    houseShell.position.set(-2.7, 1.66, -2.3);
    houseShell.castShadow = true;
    houseShell.receiveShadow = true;

    // Corner trim pilasters & front porch overhang
    addInstanced(rumahGroup, mats.box(0.24, 2.88, 0.24), mats.matThemeTrim, [
      { pos: [-4.95, 1.66, -0.42] },
      { pos: [-0.45, 1.66, -0.42] },
      { pos: [-4.95, 1.66, -4.18] },
      { pos: [-0.45, 1.66, -4.18] },
    ]);

    // Pitched Nusantara genteng gable/limasan roof
    const houseRoofF = new THREE.Mesh(mats.box(5.2, 0.16, 2.65), mats.matThemeRoof);
    houseRoofF.position.set(-2.7, 3.38, -1.15);
    houseRoofF.rotation.x = 0.34;
    houseRoofF.castShadow = true;
    const houseRoofB = new THREE.Mesh(mats.box(5.2, 0.16, 2.65), mats.matThemeRoof);
    houseRoofB.position.set(-2.7, 3.38, -3.45);
    houseRoofB.rotation.x = -0.34;
    houseRoofB.castShadow = true;
    const houseRidge = new THREE.Mesh(mats.box(5.26, 0.18, 0.3), mats.matTerracotta);
    houseRidge.position.set(-2.7, 3.86, -2.3);

    // Front wooden door, brass handle, porch lamp & framed windows with shutters
    const frontDoor = new THREE.Mesh(mats.box(0.96, 2.05, 0.12), mats.matWoodDark);
    frontDoor.position.set(-2.7, 1.25, -0.38);
    const doorKnob = new THREE.Mesh(mats.sphere(0.045, 8, 6), mats.matBrass);
    doorKnob.position.set(-2.34, 1.18, -0.3);
    const porchLamp = new THREE.Mesh(mats.sphere(0.11, 8, 6), mats.matLampBulb);
    porchLamp.position.set(-2.7, 2.52, -0.25);

    const winFrames: InstSpec[] = [
      { pos: [-4.05, 1.56, -0.38] },
      { pos: [-1.35, 1.56, -0.38] },
    ];
    addInstanced(rumahGroup, mats.box(0.92, 1.04, 0.1), mats.matWoodDark, winFrames);
    addInstanced(rumahGroup, mats.box(0.76, 0.86, 0.12), mats.matWindowGlow, winFrames);
    // Side & rear windows + water meter/vent for 360° realism
    const sideWin = new THREE.Mesh(mats.box(0.12, 0.88, 0.96), mats.matWindowGlow);
    sideWin.position.set(-5.02, 1.62, -2.25);
    const houseNo = new THREE.Mesh(mats.box(0.38, 0.2, 0.06), mats.solid('#1F5C4A', 0.45));
    houseNo.position.set(-2.05, 2.05, -0.36);

    // Cozy front terrace (teras) chairs + small table + potted plants
    addInstanced(rumahGroup, mats.box(0.52, 0.38, 0.48), mats.matTeakLouver, [
      { pos: [-4.15, 0.43, 0.02] },
      { pos: [-1.25, 0.43, 0.02] },
    ]);
    const terasTbl = new THREE.Mesh(mats.cyl(0.28, 0.28, 0.42, 10), mats.matWoodDark);
    terasTbl.position.set(-3.45, 0.44, 0.05);
    for (const px of [-4.72, -0.68]) {
      const pot = new THREE.Mesh(mats.cyl(0.18, 0.14, 0.28, 10), mats.matTerracotta);
      pot.position.set(px, 0.38, 0.16);
      const bush = new THREE.Mesh(mats.sphere(0.24, 8, 6), mats.matFoliage);
      bush.position.set(px, 0.62, 0.16);
      rumahGroup.add(pot, bush);
    }

    rumahGroup.add(
      housePlinth,
      porchStep,
      houseShell,
      houseRoofF,
      houseRoofB,
      houseRidge,
      frontDoor,
      doorKnob,
      porchLamp,
      sideWin,
      houseNo,
      terasTbl,
    );
    stageGroup.add(rumahGroup);

    // 2. HALAMAN PARKIR GEROBAK KELILING (Stage 0 Blueprint v1.1) vs WARUNG SAMPING RUMAH
    if (state.mobileCartMode) {
      const yardGroup = new THREE.Group();
      yardGroup.name = 'halaman_parkir_gerobak';

      const yardPad = new THREE.Mesh(mats.box(4.6, 0.14, 5.2), mats.matCobble);
      yardPad.position.set(2.15, 0.07, 0.25);
      yardPad.receiveShadow = true;

      // Painted parking slot marking (`house_yard_slot_01` at x: 2.1, z: 1.8)
      const parkMark = new THREE.Mesh(
        mats.plane(2.4, 2.8),
        mats.sign('yard_cart_slot_mark', 'PARKIR GEROBAK', 'RUMAH PEMAIN', '#14533E', '#FFFFFF', '#FDE047'),
      );
      parkMark.rotation.x = -Math.PI / 2;
      parkMark.position.set(2.1, 0.146, 1.8);

      // Simple open timber shelter roof behind parking slot (walkable courtyard!)
      const backWall = new THREE.Mesh(mats.box(4.4, 2.35, 0.16), mats.matThemeWall);
      backWall.position.set(2.15, 1.25, -2.25);
      backWall.castShadow = true;
      backWall.receiveShadow = true;

      addInstanced(
        yardGroup,
        mats.box(0.11, 2.55, 0.11),
        mats.matWoodDark,
        [
          { pos: [4.25, 1.32, -2.18] },
          { pos: [4.25, 1.32, 0.35] },
          { pos: [0.08, 1.32, 0.35] },
        ],
        { castShadow: true },
      );

      const shelterRoof = new THREE.Mesh(mats.box(4.7, 0.12, 3.1), mats.awning('#175C48', '#FFF8EC'));
      shelterRoof.position.set(2.15, 2.66, -0.85);
      shelterRoof.rotation.x = 0.12;
      shelterRoof.castShadow = true;

      // Prep crate & water bucket near back wall
      const prepCrate = new THREE.Mesh(mats.box(1.1, 0.56, 0.65), mats.matWood);
      prepCrate.position.set(1.6, 0.42, -1.78);
      prepCrate.castShadow = true;

      const houseBoard = new THREE.Mesh(
        mats.box(2.7, 0.55, 0.12),
        mats.sign('home_yard_sign', state.businessName, 'HALAMAN PARKIR GEROBAK', '#175C48', '#FFFFFF', '#FDE047', {
          forceRefresh: true,
        }),
      );
      houseBoard.position.set(2.15, 2.78, 0.58);

      yardGroup.add(yardPad, parkMark, backWall, shelterRoof, prepCrate, houseBoard);
      stageGroup.add(yardGroup);

      stallPositions.set('warkop', new THREE.Vector3(2.1, 1.4, 1.8));
      juraganSlot = new THREE.Vector3(-2.7, 0.16, 0.85);
      queueAnchors.push(
        new THREE.Vector3(0.45, 0.14, 2.6),
        new THREE.Vector3(2.1, 0.14, 3.4),
        new THREE.Vector3(3.4, 0.14, 2.6),
      );
    } else {
      // 2b. Classic attached Warung Samping Rumah (if mobileCartMode is toggled off)
      const warungGroup = new THREE.Group();
      warungGroup.name = 'warung_samping_rumah';
      const warkopLv = state.stalls.warkop?.level ?? 1;
      const upgradedLook = warkopLv >= 2 || state.lifeTier >= 1;

      const warungPick: Interactive3DPick = {
        kind: 'stall',
        id: 'warkop',
        label: `🏡 ${state.businessName}`,
        sublabel: 'Warung Samping Rumah • Klik kelola stok, harga & upgrade',
      };

      const warungFloor = new THREE.Mesh(mats.box(4.8, 0.18, 4.4), mats.matCeramicTile);
      warungFloor.position.set(2.2, 0.09, -1.0);
      warungFloor.receiveShadow = true;
      const warungBackWall = new THREE.Mesh(mats.box(4.65, 2.55, 0.16), mats.matThemeWall);
      warungBackWall.position.set(2.2, 1.44, -3.12);
      warungBackWall.castShadow = true;
      warungBackWall.receiveShadow = true;
      warungGroup.add(warungFloor, warungBackWall);

      addInstanced(
        warungGroup,
        mats.box(0.12, 2.65, 0.12),
        mats.matWoodDark,
        [
          { pos: [4.42, 1.42, -3.05] },
          { pos: [4.42, 1.42, 1.02] },
          { pos: [2.15, 1.42, 1.02] },
          { pos: [-0.08, 1.42, 1.02] },
        ],
        { castShadow: true },
      );

      const awningMat = mats.awning(upgradedLook ? '#D97706' : '#E07A3F', '#FFF8EC');
      const warungRoof = new THREE.Mesh(mats.box(5.05, 0.14, 4.55), awningMat);
      warungRoof.position.set(2.2, 2.86, -0.85);
      warungRoof.rotation.x = 0.14;
      warungRoof.castShadow = true;
      registerPick(warungRoof, warungPick);
      const valance = new THREE.Mesh(mats.box(5.05, 0.24, 0.06), awningMat);
      valance.position.set(2.2, 2.48, 1.38);
      warungGroup.add(warungRoof, valance);

      const counterBody = new THREE.Mesh(mats.box(3.85, 0.96, 0.86), mats.matWood);
      counterBody.position.set(2.0, 0.66, 0.72);
      counterBody.castShadow = true;
      counterBody.receiveShadow = true;
      registerPick(counterBody, warungPick);
      const counterTop = new THREE.Mesh(mats.box(4.0, 0.1, 1.02), mats.matWoodDark);
      counterTop.position.set(2.0, 1.18, 0.72);
      counterTop.castShadow = true;
      const counterHit = new THREE.Mesh(mats.box(4.4, 2.2, 1.4), sharedHitboxMat);
      counterHit.position.set(2.0, 1.25, 0.72);
      registerPick(counterHit, warungPick);
      warungGroup.add(counterBody, counterTop, counterHit);

      const etalaseGlass = new THREE.Mesh(mats.box(1.18, 0.64, 0.68), mats.matGlassClear);
      etalaseGlass.position.set(1.1, 1.54, 0.72);
      const etalaseTray = new THREE.Mesh(mats.box(1.08, 0.04, 0.58), mats.matChrome);
      etalaseTray.position.set(1.1, 1.25, 0.72);
      warungGroup.add(etalaseGlass, etalaseTray);

      const visibleGorengan = Math.max(2, Math.round(stockFillRatio * 9));
      addInstanced(
        warungGroup,
        mats.sphere(0.09, 7, 6),
        mats.solid('#E58E1A', 0.62),
        Array.from({ length: visibleGorengan }, (_, i) => ({
          pos: [
            0.74 + (i % 3) * 0.34,
            1.34 + Math.floor(i / 3) * 0.12,
            0.62 + (i % 2) * 0.18,
          ] as [number, number, number],
          scale: [1.25, 0.6, 0.95] as [number, number, number],
        })),
      );

      const termos = new THREE.Mesh(mats.cyl(0.24, 0.22, 0.56, 12), mats.solid('#0284C7', 0.32, 0.12));
      termos.position.set(2.15, 1.5, 0.68);
      termos.castShadow = true;
      const termosLid = new THREE.Mesh(mats.cyl(0.26, 0.26, 0.08, 12), mats.matWhite);
      termosLid.position.set(2.15, 1.8, 0.68);
      const spigot = new THREE.Mesh(mats.cyl(0.025, 0.025, 0.12, 6), mats.matChrome);
      spigot.rotation.x = Math.PI / 2;
      spigot.position.set(2.15, 1.34, 0.92);
      const cupStack = new THREE.Mesh(mats.cyl(0.08, 0.068, 0.34, 10), mats.matWhite);
      cupStack.position.set(2.55, 1.39, 0.82);

      const krupukTin = new THREE.Mesh(mats.box(0.34, 0.4, 0.34), mats.solid('#0EA5E9', 0.36, 0.38));
      krupukTin.position.set(3.25, 1.43, 0.68);
      krupukTin.castShadow = true;
      const krupukWindow = new THREE.Mesh(mats.cyl(0.1, 0.1, 0.04, 12), mats.solid('#FEF3C7', 0.7));
      krupukWindow.rotation.x = Math.PI / 2;
      krupukWindow.position.set(3.25, 1.43, 0.86);
      const krupukCap = new THREE.Mesh(mats.cyl(0.11, 0.11, 0.06, 10), mats.matChrome);
      krupukCap.position.set(3.25, 1.66, 0.68);
      warungGroup.add(termos, termosLid, spigot, cupStack, krupukTin, krupukWindow, krupukCap);

      addInstanced(warungGroup, mats.box(2.8, 0.06, 0.42), mats.matWoodDark, [
        { pos: [2.0, 0.9, -2.85] },
        { pos: [2.0, 1.5, -2.85] },
        { pos: [2.0, 2.1, -2.85] },
      ]);
      const visibleSembako = Math.max(3, Math.round(stockFillRatio * 9));
      const sembakoCols = ['#DC2626', '#F59E0B', '#16A34A', '#2563EB', '#EA580C'];
      addInstanced(
        warungGroup,
        mats.box(0.36, 0.3, 0.3),
        mats.solid('#FFFFFF', 0.55),
        Array.from({ length: visibleSembako }, (_, i) => ({
          pos: [0.95 + (i % 5) * 0.52, 1.08 + Math.floor(i / 5) * 0.6, -2.84] as [number, number, number],
          color: sembakoCols[i % sembakoCols.length],
        })),
      );

      const sachetLine = new THREE.Mesh(mats.plane(1.45, 0.54), mats.matSachetRack);
      sachetLine.position.set(2.45, 2.24, 0.72);
      const lampCord = new THREE.Mesh(mats.cyl(0.014, 0.014, 0.32, 6), mats.matRubber);
      lampCord.position.set(1.85, 2.52, 0.72);
      const lampBulb = new THREE.Mesh(mats.sphere(0.095, 8, 8), mats.matLampBulb);
      lampBulb.position.set(1.85, 2.32, 0.72);
      const menuChalk = new THREE.Mesh(
        mats.box(1.5, 0.85, 0.08),
        mats.sign('warung_menu_board', 'MENU HARIAN', 'KOPI • GORENGAN • MIE • SEMBAKO', '#1E293B', '#F8FAFC', '#FDE047'),
      );
      menuChalk.position.set(3.65, 1.95, -3.0);
      warungGroup.add(sachetLine, lampCord, lampBulb, menuChalk);

      const warungSign = new THREE.Mesh(
        mats.box(3.35, 0.68, 0.14),
        mats.sign(
          'warung_rumah_sign',
          state.businessName,
          'KOPI • GORENGAN • MIE • SEMBAKO',
          upgradedLook ? '#1F5C4A' : '#B45309',
          '#FFFFFF',
          '#FDE047',
          { forceRefresh: true },
        ),
      );
      warungSign.position.set(2.2, 2.94, 1.38);
      warungSign.castShadow = true;
      registerPick(warungSign, warungPick);
      warungGroup.add(warungSign);

      const benchTop = new THREE.Mesh(mats.box(1.65, 0.06, 0.38), mats.matWood);
      benchTop.position.set(3.65, 0.51, 2.52);
      benchTop.castShadow = true;
      addInstanced(
        warungGroup,
        mats.box(0.08, 0.39, 0.32),
        mats.matWoodDark,
        [
          { pos: [2.98, 0.31, 2.52] },
          { pos: [4.32, 0.31, 2.52] },
        ],
        { castShadow: true },
      );
      const sideTbl = new THREE.Mesh(mats.box(0.84, 0.06, 0.56), mats.matWood);
      sideTbl.position.set(3.65, 0.84, 1.88);
      sideTbl.castShadow = true;
      const tblLeg = new THREE.Mesh(mats.cyl(0.045, 0.075, 0.72, 8), mats.matDarkMetal);
      tblLeg.position.set(3.65, 0.48, 1.88);
      const teaGlass = new THREE.Mesh(mats.cyl(0.052, 0.042, 0.14, 8), mats.matGlassClear);
      teaGlass.position.set(3.52, 0.94, 1.88);
      const snackPlate = new THREE.Mesh(mats.cyl(0.13, 0.1, 0.04, 10), mats.matWhite);
      snackPlate.position.set(3.84, 0.89, 1.86);
      warungGroup.add(benchTop, sideTbl, tblLeg, teaGlass, snackPlate);

      if (upgradedLook) {
        const warungUpg = new THREE.Group();
        warungUpg.name = 'upg_warkop_warung';
        const ledBar = new THREE.Mesh(mats.box(4.2, 0.06, 0.06), mats.matLampBulb);
        ledBar.position.set(2.2, 2.52, 1.28);
        const extraJar = new THREE.Mesh(mats.cyl(0.12, 0.12, 0.3, 10), mats.matBrass);
        extraJar.position.set(2.92, 1.38, 0.72);
        warungUpg.add(ledBar, extraJar);

        if (warkopLv >= 3) {
          const lantern = new THREE.Mesh(mats.sphere(0.14, 8, 6), mats.matLampBulb);
          lantern.position.set(4.15, 2.35, 1.25);
          warungUpg.add(lantern);
        }
        if (warkopLv >= 4) {
          const crest = new THREE.Mesh(mats.box(2.4, 0.15, 0.12), mats.matBrass);
          crest.position.set(2.2, 3.36, 1.38);
          warungUpg.add(crest);
        }
        if (warkopLv >= 5) {
          for (const bx of [1.25, 2.2, 3.15]) {
            const orb = new THREE.Mesh(mats.sphere(0.09, 8, 6), mats.matLampBulb);
            orb.position.set(bx, 3.5, 1.38);
            warungUpg.add(orb);
          }
        }
        warungGroup.add(warungUpg);
        stallUpgradeGroups.set('warkop', warungUpg);
      }

      stageGroup.add(warungGroup);
      stallPositions.set('warkop', new THREE.Vector3(2.0, 1.8, 1.35));
      steamOrigins.push(new THREE.Vector3(1.1, 1.9, 0.72));
      juraganSlot = new THREE.Vector3(2.0, 0.16, -0.35);
      dinerSeats.push(makeSeatAnchor(0.14, 3.65, 2.52, Math.PI));

      queueAnchors.push(
        new THREE.Vector3(0.45, 0.14, 2.38),
        new THREE.Vector3(1.85, 0.14, 2.48),
        new THREE.Vector3(3.15, 0.14, 2.38),
      );
    }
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

    // 2 Cozy Campus Dining Tables + Open Steel Legs + Grounded Wooden Benches (exact floorY=0.20 calibration!)
    const padFloorY = 0.2;
    const cupSpecs: InstSpec[] = [];
    const benchLegSpecs: InstSpec[] = [];
    for (const tz of [-1.25, 0.95]) {
      const tbl = new THREE.Mesh(mats.box(1.9, 0.08, 0.92), mats.matWood);
      tbl.position.set(2.85, padFloorY + SPATIAL.tableTopOffsetY, tz);
      tbl.castShadow = true;
      addInstanced(stageGroup, mats.box(0.08, SPATIAL.tableTopOffsetY, 0.78), mats.matDarkMetal, [
        { pos: [2.05, padFloorY + SPATIAL.tableTopOffsetY / 2, tz] },
        { pos: [3.65, padFloorY + SPATIAL.tableTopOffsetY / 2, tz] },
      ]);
      const seatTopY = padFloorY + SPATIAL.seatTopOffsetY;
      const benchA = new THREE.Mesh(mats.box(1.75, 0.06, 0.34), mats.matWoodDark);
      benchA.position.set(2.85, seatTopY - 0.03, tz + 0.86);
      const benchB = new THREE.Mesh(mats.box(1.75, 0.06, 0.34), mats.matWoodDark);
      benchB.position.set(2.85, seatTopY - 0.03, tz - 0.86);
      for (const bz of [tz + 0.86, tz - 0.86]) {
        benchLegSpecs.push(
          { pos: [2.15, padFloorY + 0.195, bz] },
          { pos: [3.55, padFloorY + 0.195, bz] },
        );
      }
      stageGroup.add(tbl, benchA, benchB);
      cupSpecs.push(
        { pos: [2.45, padFloorY + SPATIAL.tableTopOffsetY + 0.12, tz - 0.12] },
        { pos: [3.15, padFloorY + SPATIAL.tableTopOffsetY + 0.12, tz + 0.14] },
      );
    }
    addInstanced(stageGroup, mats.box(0.07, 0.39, 0.28), mats.matDarkMetal, benchLegSpecs);
    addInstanced(stageGroup, mats.cyl(0.07, 0.055, 0.16, 8), mats.matWhite, cupSpecs);

    // Hanging Kopi Sachet Rack inside Warung Tenda + Juragan Seller Slot + Diner Seats
    const tendaSachets = new THREE.Mesh(mats.plane(2.4, 0.75), mats.matSachetRack);
    tendaSachets.position.set(-1.35, 2.62, -0.95);
    stageGroup.add(tendaSachets);

    // Physical 3D Upgrade Props for Warung Tenda (Warkop Level 2..5)
    const tendaLv = state.stalls.warkop?.level ?? 1;
    if (tendaLv >= 2) {
      const tendaUpg = new THREE.Group();
      tendaUpg.name = 'upg_warkop_tenda';
      // Lv 2+: Warm LED eave fascia strip + stainless syrup rack on counter
      const ledStrip = new THREE.Mesh(mats.box(8.8, 0.08, 0.08), mats.matLampBulb);
      ledStrip.position.set(0, 3.12, 2.48);
      const syrupRack = new THREE.Mesh(mats.box(0.88, 0.08, 0.28), mats.matChrome);
      syrupRack.position.set(0.95, 1.36, -0.92);
      tendaUpg.add(ledStrip, syrupRack);
      const syrupColors = ['#DC2626', '#16A34A', '#F59E0B', '#7C3AED'];
      for (let i = 0; i < 4; i++) {
        const bottle = new THREE.Mesh(mats.cyl(0.045, 0.055, 0.28, 8), mats.solid(syrupColors[i], 0.35));
        bottle.position.set(0.65 + i * 0.2, 1.54, -0.92);
        tendaUpg.add(bottle);
      }
      if (tendaLv >= 3) {
        // Lv 3+: Twin warm hanging lanterns flanking banner + upgraded chrome grinder tier
        for (const lx of [-4.2, 4.2]) {
          const cord = new THREE.Mesh(mats.cyl(0.015, 0.015, 0.45, 6), mats.matDarkMetal);
          cord.position.set(lx, 3.12, 2.38);
          const lantern = new THREE.Mesh(mats.sphere(0.18, 10, 8), mats.matLampBulb);
          lantern.position.set(lx, 2.84, 2.38);
          tendaUpg.add(cord, lantern);
        }
        const grinder = new THREE.Mesh(mats.cyl(0.12, 0.14, 0.42, 10), mats.matChrome);
        grinder.position.set(-0.28, 1.52, -0.96);
        tendaUpg.add(grinder);
      }
      if (tendaLv >= 4) {
        // Lv 4+: Golden star marquee bar above front orange spanduk
        const goldBar = new THREE.Mesh(mats.box(5.6, 0.22, 0.14), mats.matBrass);
        goldBar.position.set(0, 4.22, 2.58);
        tendaUpg.add(goldBar);
      }
      if (tendaLv >= 5) {
        // Lv 5: Deluxe glowing crown lights across the golden marquee
        for (const cx of [-2.2, -1.1, 0, 1.1, 2.2]) {
          const crownBulb = new THREE.Mesh(mats.sphere(0.1, 8, 6), mats.matLampBulb);
          crownBulb.position.set(cx, 4.4, 2.58);
          tendaUpg.add(crownBulb);
        }
      }
      stageGroup.add(tendaUpg);
      stallUpgradeGroups.set('warkop', tendaUpg);
    }

    // Freestanding 2-Post Upgrade Signboard previewing Ruko Nusantara Lt 1 (100% OUTSIDE Warung wall & patio!)
    {
      const nextCfg = PROPERTY_STAGES[2];
      const upSignGroup = new THREE.Group();
      upSignGroup.position.set(7.75, 0, -1.75);
      upSignGroup.rotation.y = -0.22;

      const postL = new THREE.Mesh(mats.box(0.14, 2.15, 0.14), mats.matWoodDark);
      postL.position.set(-1.35, 1.075, 0);
      postL.castShadow = true;
      const postR = new THREE.Mesh(mats.box(0.14, 2.15, 0.14), mats.matWoodDark);
      postR.position.set(1.35, 1.075, 0);
      postR.castShadow = true;

      const upBoard = new THREE.Mesh(
        mats.box(3.3, 1.18, 0.18),
        mats.sign('upgrade_to_ruko', '+ BANGUN RUKO LT 1', formatRp(nextCfg.cost, true), '#F59E0B', '#1F2421', '#1F5C4A'),
      );
      upBoard.position.set(0, 1.82, 0.04);
      upBoard.castShadow = true;
      registerPick(upBoard, {
        kind: 'stage-upgrade',
        id: 'stage_2',
        label: '🏪 Bangun Ruko Nusantara Lantai 1',
        sublabel: `${formatRp(nextCfg.cost, true)} • Buka 3 Gerai & Kru!`,
      });
      upSignGroup.add(postL, postR, upBoard);
      stageGroup.add(upSignGroup);
    }

    stallPositions.set('warkop', new THREE.Vector3(-1.2, 1.9, 1.6));
    steamOrigins.push(new THREE.Vector3(0.28, 1.82, -0.95), new THREE.Vector3(-0.95, 1.95, -0.98));
    juraganSlot = new THREE.Vector3(-1.35, padFloorY, -2.05);
    dinerSeats.push(
      makeSeatAnchor(padFloorY, 2.85, -1.25 + 0.86, Math.PI),
      makeSeatAnchor(padFloorY, 2.85, 0.95 + 0.86, Math.PI),
    );
    // 4 Clean Buyer Queue Slots directly facing the L-shaped counter (100% clear of right dining benches!)
    queueAnchors.push(
      new THREE.Vector3(-3.45, 0.2, 3.38),
      new THREE.Vector3(-1.95, 0.2, 3.52),
      new THREE.Vector3(-0.45, 0.2, 3.46),
      new THREE.Vector3(1.05, 0.2, 3.38),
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

      // Recessed Core Shell (1.10m setback creates real walk-in shopfront interiors for zero-clipping sellers & crew!)
      const shellDepth = RUKO_DEPTH - 1.1;
      const shellZ = RUKO_Z - 0.55;
      const shell = new THREE.Mesh(mats.box(RUKO_WIDTH, FLOOR_HEIGHT - 0.16, shellDepth), mats.matThemeWall);
      shell.position.set(0, baseY + (FLOOR_HEIGHT - 0.16) / 2, shellZ);
      shell.castShadow = true;
      shell.receiveShadow = true;
      // Floor slab & side/interior partition walls spanning the 1.10m shopfront recess
      const alcoveFloor = new THREE.Mesh(mats.box(RUKO_WIDTH, 0.14, 1.24), mats.matCeramicTile);
      alcoveFloor.position.set(0, baseY - 0.05, bayFrontZ - 0.54);
      alcoveFloor.receiveShadow = true;
      stageGroup.add(shell, alcoveFloor);

      // Partition dividers between the 3 shopfront bays so interiors never bleed into neighboring stalls
      addInstanced(stageGroup, mats.box(0.24, FLOOR_HEIGHT - 0.16, 1.16), mats.matThemeWall, [
        { pos: [-RUKO_WIDTH / 2 + 0.12, baseY + (FLOOR_HEIGHT - 0.16) / 2, bayFrontZ - 0.55] },
        { pos: [-2.38, baseY + (FLOOR_HEIGHT - 0.16) / 2, bayFrontZ - 0.55] },
        { pos: [2.38, baseY + (FLOOR_HEIGHT - 0.16) / 2, bayFrontZ - 0.55] },
        { pos: [RUKO_WIDTH / 2 - 0.12, baseY + (FLOOR_HEIGHT - 0.16) / 2, bayFrontZ - 0.55] },
      ]);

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
        bayDoorAnchors.set(sDef.id, new THREE.Vector3(bayX, baseY + 1.08, bayFrontZ + 0.1));

        // Recessed Shop Interior Alcove + Open Service Counter Window (ZERO Seller/Crew Clipping!)
        if (unlocked) {
          interiorBackSpecs.push({ pos: [bayX, baseY + 1.15, bayFrontZ - 1.04] });
          backShelfSpecs.push({ pos: [bayX, baseY + 1.48, bayFrontZ - 0.9] });
          shopCounterSpecs.push({ pos: [bayX, baseY + 0.45, bayFrontZ - 0.02] });

          // Framed side glass panes + top transom leaving open service window above counter!
          const glassMat = f === 3 ? mats.matTintedGlass : mats.matGlassClear;
          const glassLeft = new THREE.Mesh(mats.box(0.96, 2.06, 0.06), glassMat);
          glassLeft.position.set(-1.48, 1.08, 0.1);
          const glassRight = new THREE.Mesh(mats.box(0.96, 2.06, 0.06), glassMat);
          glassRight.position.set(1.48, 1.08, 0.1);
          const glassTransom = new THREE.Mesh(mats.box(2.04, 0.48, 0.06), glassMat);
          glassTransom.position.set(0, 1.87, 0.1);
          const counterPickHit = new THREE.Mesh(mats.box(3.92, 2.06, 0.14), sharedHitboxMat);
          counterPickHit.position.set(0, 1.08, 0.1);
          registerPick(counterPickHit, pick);
          bayGroup.add(glassLeft, glassRight, glassTransom, counterPickHit);

          // Crisp Aluminum Window Mullions + Counter Ledge Frame + Door Handle
          mullionSpecs.push(
            { pos: [bayX - 1.94, baseY + 1.08, bayFrontZ + 0.14] },
            { pos: [bayX - 0.98, baseY + 1.08, bayFrontZ + 0.14] },
            { pos: [bayX + 0.98, baseY + 1.08, bayFrontZ + 0.14] },
            { pos: [bayX + 1.94, baseY + 1.08, bayFrontZ + 0.14] },
          );
          doorHandleSpecs.push({ pos: [bayX + 1.08, baseY + 1.02, bayFrontZ + 0.18] });

          // Bespoke Visible Interior Props set cleanly inside the 1.10m recessed bay!
          if (sDef.id === 'warkop') {
            const sachets = new THREE.Mesh(mats.plane(2.4, 0.72), mats.matSachetRack);
            sachets.position.set(0, 1.92, -0.82);
            const espresso = new THREE.Mesh(mats.box(0.58, 0.44, 0.36), mats.matDarkMetal);
            espresso.position.set(-1.35, 1.12, -0.02);
            const kettle = new THREE.Mesh(mats.cyl(0.14, 0.16, 0.26, 12), mats.matChrome);
            kettle.position.set(0.75, 1.03, -0.02);
            const krupukJar = new THREE.Mesh(mats.box(0.28, 0.34, 0.28), mats.matGlassClear);
            krupukJar.position.set(1.38, 1.07, -0.02);
            bayGroup.add(sachets, espresso, kettle, krupukJar);
          } else if (sDef.id === 'sembako') {
            const shelfBoxSpecs: InstSpec[] = [];
            const boxCols = ['#DC2626', '#F59E0B', '#2563EB', '#16A34A', '#EA580C', '#EAB308'];
            for (let r = 0; r < 2; r++) {
              for (let c = 0; c < 6; c++) {
                shelfBoxSpecs.push({
                  pos: [-1.35 + c * 0.54, 1.02 + r * 0.52, -0.88],
                  color: boxCols[(r * 3 + c) % boxCols.length],
                });
              }
            }
            addInstanced(bayGroup, mats.box(0.42, 0.32, 0.24), mats.solid('#FFFFFF', 0.55), shelfBoxSpecs);
          } else if (sDef.id === 'bakso') {
            const menuStrip = new THREE.Mesh(
              mats.box(2.8, 0.52, 0.06),
              mats.sign('bakso_menu_in', 'BAKSO URAT • MIE AYAM', 'KUAH KALDU SAPI ASLI', '#B91C1C', '#FEF08A', '#FACC15'),
            );
            menuStrip.position.set(0, 1.88, -0.92);
            addInstanced(bayGroup, mats.cyl(0.13, 0.095, 0.28, 10), mats.matWhite, [
              { pos: [-1.32, 1.04, -0.02] },
              { pos: [-1.02, 1.04, -0.02] },
              { pos: [1.32, 1.04, -0.02] },
            ]);
            bayGroup.add(menuStrip);
          } else if (sDef.id === 'laundry') {
            addInstanced(bayGroup, mats.box(0.68, 0.84, 0.44), mats.matWhite, [
              { pos: [-1.35, 0.46, -0.78] },
              { pos: [-0.55, 0.46, -0.78] },
              { pos: [1.25, 0.46, -0.78] },
            ]);
            addInstanced(bayGroup, mats.cyl(0.22, 0.22, 0.08, 12), mats.matTintedGlass, [
              { pos: [-1.35, 0.52, -0.54], rotX: Math.PI / 2 },
              { pos: [-0.55, 0.52, -0.54], rotX: Math.PI / 2 },
              { pos: [1.25, 0.52, -0.54], rotX: Math.PI / 2 },
            ]);
            addInstanced(bayGroup, mats.box(0.4, 0.22, 0.3), mats.solid('#FFFFFF', 0.65), [
              { pos: [-1.35, 1.0, -0.78], color: '#38BDF8' },
              { pos: [1.25, 1.0, -0.78], color: '#F472B6' },
            ]);
          } else if (sDef.id === 'konter') {
            const showcase = new THREE.Mesh(mats.box(2.0, 0.9, 0.42), mats.solid('#1E3A8A', 0.3, 0.25));
            showcase.position.set(0, 0.45, -0.02);
            const ledStrip = new THREE.Mesh(mats.box(1.94, 0.06, 0.44), mats.matLampBulb);
            ledStrip.position.set(0, 0.93, -0.02);
            bayGroup.add(showcase, ledStrip);
            addInstanced(bayGroup, mats.box(0.18, 0.06, 0.26), mats.matWhite, [
              { pos: [-0.75, 0.99, -0.02] },
              { pos: [-0.25, 0.99, -0.02] },
              { pos: [0.25, 0.99, -0.02] },
              { pos: [0.75, 0.99, -0.02] },
            ]);
          } else if (sDef.id === 'barber') {
            const mirror = new THREE.Mesh(mats.box(1.35, 1.15, 0.06), mats.matTintedGlass);
            mirror.position.set(0, 1.48, -0.92);
            const mirrorLed = new THREE.Mesh(mats.box(1.42, 1.22, 0.03), mats.matLampBulb);
            mirrorLed.position.set(0, 1.48, -0.94);
            const chair = new THREE.Mesh(mats.cyl(0.3, 0.24, 0.68, 12), mats.solid('#881337', 0.38, 0.12));
            chair.position.set(1.25, 0.38, -0.42);
            bayGroup.add(mirror, mirrorLed, chair);
          } else if (sDef.id === 'studio') {
            const backdrop = new THREE.Mesh(mats.box(2.6, 1.9, 0.08), mats.solid('#FEF3C7', 0.85));
            backdrop.position.set(0, 1.0, -0.92);
            addInstanced(bayGroup, mats.box(0.38, 0.48, 0.14), mats.matLampBulb, [
              { pos: [-1.35, 1.45, -0.35], rotY: 0.4 },
              { pos: [1.35, 1.45, -0.35], rotY: -0.4 },
            ]);
            bayGroup.add(backdrop);
          } else if (sDef.id === 'minimart') {
            const aisleSpecs: InstSpec[] = [];
            for (const ax of [-1.25, 1.25]) {
              aisleSpecs.push({ pos: [ax, 0.85, -0.78] });
            }
            addInstanced(bayGroup, mats.box(0.75, 1.4, 0.3), mats.matWhite, aisleSpecs);
          }

          // Full-bodied seller/crew stands cleanly INSIDE the recessed alcove behind the front service counter!
          crewSlots.set(sDef.id, new THREE.Vector3(bayX, baseY + 0.02, bayFrontZ - 0.52));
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

        // Physical 3D Per-Level Upgrade Visuals (Lv 2..5) so players SEE what upgraded on each stall!
        if (unlocked && st.level >= 2) {
          const upgGroup = new THREE.Group();
          upgGroup.name = `upg_${sDef.id}_lv${st.level}`;

          // Lv 2+: Warm LED under-awning light bar + upgraded stainless display riser on service counter
          const ledBar = new THREE.Mesh(mats.box(3.82, 0.065, 0.065), mats.matLampBulb);
          ledBar.position.set(0, 2.08, 1.32);
          const riser = new THREE.Mesh(mats.box(1.12, 0.08, 0.24), mats.matChrome);
          riser.position.set(0, 0.96, 0.08);
          const jarA = new THREE.Mesh(mats.cyl(0.085, 0.085, 0.22, 8), mats.matBrass);
          jarA.position.set(-0.34, 1.11, 0.08);
          const jarB = new THREE.Mesh(mats.cyl(0.085, 0.085, 0.22, 8), mats.matGlassClear);
          jarB.position.set(0.34, 1.11, 0.08);
          upgGroup.add(ledBar, riser, jarA, jarB);

          if (st.level >= 3) {
            // Lv 3+: Twin warm architectural sconce lamps flanking the bay + golden star tier plaque
            for (const sx of [-1.86, 1.86]) {
              const mount = new THREE.Mesh(mats.box(0.1, 0.18, 0.12), mats.matDarkMetal);
              mount.position.set(sx, 2.18, 0.22);
              const lamp = new THREE.Mesh(mats.sphere(0.11, 8, 6), mats.matLampBulb);
              lamp.position.set(sx, 2.18, 0.32);
              upgGroup.add(mount, lamp);
            }
            const starBar = new THREE.Mesh(mats.box(2.2, 0.14, 0.12), mats.matBrass);
            starBar.position.set(0, 3.38, 0.22);
            upgGroup.add(starBar);
          }

          if (st.level >= 4) {
            // Lv 4+: Gold counter trim frame + illuminated gold corner finials
            const goldLedge = new THREE.Mesh(mats.box(3.96, 0.08, 0.14), mats.matBrass);
            goldLedge.position.set(0, 0.92, 0.18);
            const goldHeader = new THREE.Mesh(mats.box(3.96, 0.08, 0.14), mats.matBrass);
            goldHeader.position.set(0, 2.52, 0.22);
            upgGroup.add(goldLedge, goldHeader);
          }

          if (st.level >= 5) {
            // Lv 5: Deluxe Sultan glowing crown orbs along the star plaque
            for (const ox of [-0.9, -0.45, 0, 0.45, 0.9]) {
              const orb = new THREE.Mesh(mats.sphere(0.085, 8, 6), mats.matLampBulb);
              orb.position.set(ox, 3.52, 0.24);
              upgGroup.add(orb);
            }
          }

          bayGroup.add(upgGroup);
          stallUpgradeGroups.set(sDef.id, upgGroup);
        }

        // Signature Hyper-Detailed Indonesian Outdoor Props per Unlocked Ground-Floor Stall
        if (f === 1 && unlocked) {
          const plazaY = SPATIAL.plazaSurfaceY;
          if (sDef.id === 'warkop') {
            // Outdoor Warkop Terrace Table + Umbrella + Ergonomic Teak Stools placed directly on PLAZA y=0.16!
            const wx = bayX - 0.78;
            const wz = bayFrontZ + 2.38;
            const tbl = new THREE.Mesh(mats.cyl(0.64, 0.64, 0.07, 16), mats.matWood);
            tbl.position.set(wx, plazaY + SPATIAL.tableTopOffsetY, wz);
            tbl.castShadow = true;
            const leg = new THREE.Mesh(mats.cyl(0.055, 0.095, SPATIAL.tableTopOffsetY, 8), mats.matDarkMetal);
            leg.position.set(wx, plazaY + SPATIAL.tableTopOffsetY / 2, wz);
            const uPole = new THREE.Mesh(mats.cyl(0.038, 0.038, 1.65, 6), mats.matChrome);
            uPole.position.set(wx, plazaY + 1.54, wz);
            const parasol = new THREE.Mesh(mats.cone(1.2, 0.44, 10), mats.awning('#D97706', '#FFF8EC'));
            parasol.position.set(wx, plazaY + 2.38, wz);
            parasol.castShadow = true;
            const cup1 = new THREE.Mesh(mats.cyl(0.06, 0.05, 0.14, 8), mats.matWhite);
            cup1.position.set(wx + 0.24, plazaY + SPATIAL.tableTopOffsetY + 0.1, wz + 0.04);
            const cup2 = new THREE.Mesh(mats.cyl(0.06, 0.05, 0.14, 8), mats.matGlassClear);
            cup2.position.set(wx - 0.22, plazaY + SPATIAL.tableTopOffsetY + 0.1, wz - 0.08);
            const ashtray = new THREE.Mesh(mats.cyl(0.085, 0.075, 0.04, 10), mats.matDarkMetal);
            ashtray.position.set(wx + 0.03, plazaY + SPATIAL.tableTopOffsetY + 0.05, wz + 0.14);
            stageGroup.add(tbl, leg, uPole, parasol, cup1, cup2, ashtray);
            // Stools: height 0.42m -> center at plazaY + 0.21m -> seat top at exact plazaY + 0.42m!
            addInstanced(
              stageGroup,
              mats.cyl(0.21, 0.23, SPATIAL.seatTopOffsetY, 10),
              mats.matWoodDark,
              [
                { pos: [wx - 1.06, plazaY + SPATIAL.seatTopOffsetY / 2, wz] },
                { pos: [wx + 1.06, plazaY + SPATIAL.seatTopOffsetY / 2, wz] },
              ],
              { castShadow: true },
            );
            steamOrigins.push(new THREE.Vector3(wx + 0.24, plazaY + 1.0, wz + 0.04));
            dinerSeats.push(makeSeatAnchor(plazaY, wx - 1.06, wz, Math.PI / 2));
          } else if (sDef.id === 'sembako') {
            // Iconic Indonesian Sembako Veranda: neatly on the ceramic veranda apron (local z = 0.82..1.35)
            const galonPos: [number, number, number][] = [
              [-1.42, 0.28, 0.96],
              [-0.92, 0.28, 0.96],
              [-1.17, 0.82, 0.96],
              [-1.42, 0.28, 1.44],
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
            const lpgPos: [number, number, number][] = [
              [0.82, 0.22, 0.96],
              [1.32, 0.22, 0.96],
              [1.07, 0.22, 1.42],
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
            addInstanced(
              bayGroup,
              mats.capsule(0.24, 0.3, 5, 10),
              mats.matRiceSack,
              [
                { pos: [-0.22, 0.28, 1.15], rotZ: 0.08 },
                { pos: [0.24, 0.28, 1.15], rotZ: -0.1 },
                { pos: [0.0, 0.68, 1.12], rotZ: Math.PI / 2 - 0.08 },
              ],
              { castShadow: true },
            );
          } else if (sDef.id === 'bakso') {
            // Iconic Indonesian Kedai Bakso: Cart squarely on ceramic veranda + Outdoor Dining Table & Grounded Bench on PLAZA y=0.16!
            const bCart = new THREE.Mesh(mats.box(1.85, 1.04, 0.84), mats.matWood);
            bCart.position.set(0.65, 0.54, 1.08);
            bCart.castShadow = true;
            const bGlass = new THREE.Mesh(mats.box(1.16, 0.62, 0.7), mats.matGlassClear);
            bGlass.position.set(0.32, 1.38, 1.08);
            const noodlePile = new THREE.Mesh(mats.sphere(0.16, 8, 6), mats.solid('#FACC15', 0.75));
            noodlePile.scale.set(1.2, 0.65, 1.0);
            noodlePile.position.set(0.02, 1.18, 1.08);
            const greenSawi = new THREE.Mesh(mats.sphere(0.14, 8, 6), mats.solid('#22C55E', 0.82));
            greenSawi.scale.set(1.1, 0.6, 0.95);
            greenSawi.position.set(0.42, 1.16, 1.05);
            const bowlStack = new THREE.Mesh(mats.cyl(0.14, 0.1, 0.34, 10), mats.matWhite);
            bowlStack.position.set(0.7, 1.24, 1.09);
            const bPot = new THREE.Mesh(mats.cyl(0.28, 0.26, 0.42, 14), mats.matChrome);
            bPot.position.set(1.24, 1.32, 1.08);
            const bLid = new THREE.Mesh(mats.cyl(0.29, 0.29, 0.04, 14), mats.matChrome);
            bLid.position.set(1.24, 1.54, 0.95);
            bLid.rotation.x = 0.45;
            bayGroup.add(bCart, bGlass, noodlePile, greenSawi, bowlStack, bPot, bLid);

            // Outdoor Eating Table + Open Side Legs + Grounded Wooden Bench directly on PLAZA y=0.16!
            const bx = bayX - 0.92;
            const tblZ = bayFrontZ + 2.08;
            const benchZ = bayFrontZ + 2.84;
            const eatTbl = new THREE.Mesh(mats.box(1.42, 0.07, 0.72), mats.matWood);
            eatTbl.position.set(bx, plazaY + SPATIAL.tableTopOffsetY, tblZ);
            eatTbl.castShadow = true;
            // Open side legs (zero solid center block so diner knees/legs never clip!)
            addInstanced(stageGroup, mats.box(0.07, SPATIAL.tableTopOffsetY, 0.62), mats.matDarkMetal, [
              { pos: [bx - 0.6, plazaY + SPATIAL.tableTopOffsetY / 2, tblZ] },
              { pos: [bx + 0.6, plazaY + SPATIAL.tableTopOffsetY / 2, tblZ] },
            ]);
            const bottleSambal = new THREE.Mesh(mats.cyl(0.04, 0.045, 0.22, 8), mats.solid('#DC2626', 0.35));
            bottleSambal.position.set(bx - 0.2, plazaY + SPATIAL.tableTopOffsetY + 0.14, tblZ);
            const bottleKecap = new THREE.Mesh(mats.cyl(0.04, 0.045, 0.22, 8), mats.solid('#292524', 0.32));
            bottleKecap.position.set(bx - 0.04, plazaY + SPATIAL.tableTopOffsetY + 0.14, tblZ);
            const tissueBox = new THREE.Mesh(mats.box(0.22, 0.11, 0.13), mats.matWhite);
            tissueBox.position.set(bx + 0.24, plazaY + SPATIAL.tableTopOffsetY + 0.09, tblZ + 0.02);
            // Bench seat top at exact plazaY + 0.42m + grounded steel legs touching plazaY!
            const eatBench = new THREE.Mesh(mats.box(1.38, 0.06, 0.34), mats.matWoodDark);
            eatBench.position.set(bx, plazaY + SPATIAL.seatTopOffsetY - 0.03, benchZ);
            eatBench.castShadow = true;
            addInstanced(stageGroup, mats.box(0.07, SPATIAL.seatTopOffsetY - 0.06, 0.28), mats.matDarkMetal, [
              { pos: [bx - 0.54, plazaY + (SPATIAL.seatTopOffsetY - 0.06) / 2, benchZ] },
              { pos: [bx + 0.54, plazaY + (SPATIAL.seatTopOffsetY - 0.06) / 2, benchZ] },
            ]);
            stageGroup.add(eatTbl, bottleSambal, bottleKecap, tissueBox, eatBench);
            steamOrigins.push(new THREE.Vector3(bayX + 1.24, baseY + 1.68, bayFrontZ + 1.08));
            dinerSeats.push(makeSeatAnchor(plazaY, bx, benchZ, Math.PI));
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

    // Physical 3D Owned Facilities Rendered on Building (all 7 catalog IDs matched & wrapped for cinematic pop!)
    if (state.ownedFacilities.includes('genset_auto')) {
      const fg = new THREE.Group();
      fg.position.set(-RUKO_WIDTH / 2 - 1.18, 0.16, RUKO_Z - 1.5);
      const genset = new THREE.Mesh(mats.box(1.65, 1.18, 1.12), mats.solid('#EAB308', 0.42, 0.34));
      genset.position.set(0, 0.59, 0);
      genset.castShadow = true;
      const exhaust = new THREE.Mesh(mats.cyl(0.07, 0.07, 0.65, 8), mats.matDarkMetal);
      exhaust.position.set(-0.4, 1.46, -0.25);
      const vent = new THREE.Mesh(mats.box(0.65, 0.52, 0.08), mats.matDarkMetal);
      vent.position.set(0, 0.62, 0.58);
      fg.add(genset, exhaust, vent);
      stageGroup.add(fg);
      facilityGroups.set('genset_auto', fg);
    }
    if (state.ownedFacilities.includes('wifi_fiber')) {
      const fg = new THREE.Group();
      fg.position.set(5.85, roofY + 0.32, RUKO_Z - 2.25);
      const mast = new THREE.Mesh(mats.cyl(0.045, 0.075, 2.45, 8), mats.matChrome);
      mast.position.set(0, 1.22, 0);
      const dish = new THREE.Mesh(mats.sphere(0.36, 10, 8), mats.matWhite);
      dish.scale.set(1, 1, 0.45);
      dish.position.set(0, 2.22, 0.15);
      const beacon = new THREE.Mesh(mats.sphere(0.09, 6, 6), mats.matTaillight);
      beacon.position.set(0, 2.54, 0);
      fg.add(mast, dish, beacon);
      stageGroup.add(fg);
      facilityGroups.set('wifi_fiber', fg);
    }
    if (state.ownedFacilities.includes('ac_central')) {
      const fg = new THREE.Group();
      fg.position.set(0, roofY + 0.38, RUKO_Z - 2.75);
      addInstanced(
        fg,
        mats.box(0.95, 0.65, 0.65),
        mats.matWhite,
        [-3.5, 0, 3.5].map((x) => ({ pos: [x, 0.32, 0] as [number, number, number] })),
        { castShadow: true },
      );
      addInstanced(
        fg,
        mats.cyl(0.24, 0.24, 0.06, 10),
        mats.matDarkMetal,
        [-3.5, 0, 3.5].map((x) => ({ pos: [x, 0.66, 0] as [number, number, number] })),
      );
      stageGroup.add(fg);
      facilityGroups.set('ac_central', fg);
    }
    if (state.ownedFacilities.includes('cctv_guard')) {
      const fg = new THREE.Group();
      fg.position.set(0, 3.35, bayFrontZ + 0.35);
      for (const cx of [-RUKO_WIDTH / 2 + 0.25, 0, RUKO_WIDTH / 2 - 0.25]) {
        const bracket = new THREE.Mesh(mats.box(0.14, 0.12, 0.28), mats.matDarkMetal);
        bracket.position.set(cx, 0.08, -0.06);
        const dome = new THREE.Mesh(mats.sphere(0.16, 8, 8), mats.matWhite);
        dome.position.set(cx, -0.02, 0.06);
        const lens = new THREE.Mesh(mats.sphere(0.06, 6, 6), mats.matTaillight);
        lens.position.set(cx, -0.05, 0.18);
        fg.add(bracket, dome, lens);
      }
      stageGroup.add(fg);
      facilityGroups.set('cctv_guard', fg);
    }
    if (state.ownedFacilities.includes('pos_qris')) {
      // Sleek QRIS Digital Payment Totem cleanly on West Veranda corner (zero table overlap!)
      const fg = new THREE.Group();
      fg.position.set(-6.85, SPATIAL.verandaSurfaceY, bayFrontZ + 0.85);
      const base = new THREE.Mesh(mats.box(0.62, 0.08, 0.42), mats.matDarkMetal);
      base.position.set(0, 0.04, 0);
      const totem = new THREE.Mesh(mats.box(0.52, 1.32, 0.14), mats.solid('#0F172A', 0.3, 0.25));
      totem.position.set(0, 0.7, 0);
      totem.castShadow = true;
      const screen = new THREE.Mesh(
        mats.box(0.42, 0.72, 0.04),
        mats.sign('qris_totem_screen', 'QRIS', 'BAYAR INSTAN', '#10B981', '#FFFFFF', '#FEF08A'),
      );
      screen.position.set(0, 0.92, 0.08);
      fg.add(base, totem, screen);
      stageGroup.add(fg);
      facilityGroups.set('pos_qris', fg);
    }
    if (state.ownedFacilities.includes('cold_storage')) {
      // Frosted Stainless Walk-in Cold Storage Unit on East Flank of Ruko (clear of Bu RT & plot_parkir!)
      const fg = new THREE.Group();
      fg.position.set(RUKO_WIDTH / 2 + 1.15, 0.16, RUKO_Z - 1.35);
      const unit = new THREE.Mesh(mats.box(1.85, 2.05, 2.35), mats.matChrome);
      unit.position.set(0, 1.025, 0);
      unit.castShadow = true;
      const trim = new THREE.Mesh(mats.box(1.9, 0.22, 2.4), mats.solid('#0EA5E9', 0.3, 0.2));
      trim.position.set(0, 1.88, 0);
      const doorFrame = new THREE.Mesh(mats.box(0.92, 1.65, 0.08), mats.matWhite);
      doorFrame.position.set(0, 0.86, 1.18);
      const handle = new THREE.Mesh(mats.box(0.08, 0.34, 0.08), mats.matDarkMetal);
      handle.position.set(0.32, 0.96, 1.24);
      fg.add(unit, trim, doorFrame, handle);
      stageGroup.add(fg);
      facilityGroups.set('cold_storage', fg);
    }
    if (state.ownedFacilities.includes('ojol_partner')) {
      // Illuminated Emerald Super-Merchant Ojol Totem right beside Ojol Drop-Off Bay!
      const fg = new THREE.Group();
      fg.position.set(-7.65, SPATIAL.plazaSurfaceY, 5.18);
      const pole = new THREE.Mesh(mats.cyl(0.06, 0.08, 1.9, 8), mats.matDarkMetal);
      pole.position.set(0, 0.95, 0);
      const sign = new THREE.Mesh(
        mats.box(1.55, 0.68, 0.14),
        mats.sign('ojol_super_sign', 'SUPER OJOL', 'PICKUP PRIORITAS', '#16A34A', '#FFFFFF', '#FEF08A', {
          emissive: '#16A34A',
          emissiveIntensity: 0.35,
        }),
      );
      sign.position.set(0, 2.05, 0);
      sign.castShadow = true;
      fg.add(pole, sign);
      stageGroup.add(fg);
      facilityGroups.set('ojol_partner', fg);
    }

    // Live Custom Business Billboard on Steel Truss Supports + Twin Spotlights
    const billboard = new THREE.Mesh(
      mats.box(9.8, 2.35, 0.32),
      mats.sign(
        'ruko_billboard_v3',
        state.businessName,
        `TAHAP ${state.lifeTier + 1} • ${state.ownerTitle.toUpperCase()}`,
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

    // Next Floor Upgrade Board on Roof if Stage < 4 (mounted on twin grounded steel legs — zero float/wifi overlap!)
    if (state.propertyStage < 4) {
      const nextStage = state.propertyStage + 1;
      const cfg = PROPERTY_STAGES[nextStage];
      const expandGroup = new THREE.Group();
      expandGroup.position.set(4.85, roofY + 0.28, RUKO_Z - 0.85);
      expandGroup.rotation.y = 0.2;

      const legL = new THREE.Mesh(mats.cyl(0.06, 0.075, 1.25, 6), mats.matDarkMetal);
      legL.position.set(-1.45, 0.62, 0);
      const legR = new THREE.Mesh(mats.cyl(0.06, 0.075, 1.25, 6), mats.matDarkMetal);
      legR.position.set(1.45, 0.62, 0);

      const expandBoard = new THREE.Mesh(
        mats.box(4.2, 1.28, 0.22),
        mats.sign(
          `expand_stage_${nextStage}`,
          `+ ${cfg.shortName}`,
          `${formatRp(cfg.cost, true)} • Tahap ${nextStage}`,
          '#F59E0B',
          '#1F2421',
          '#1F5C4A',
        ),
      );
      expandBoard.position.set(0, 1.32, 0);
      expandBoard.castShadow = true;
      registerPick(expandBoard, {
        kind: 'stage-upgrade',
        id: `stage_${nextStage}`,
        label: `🏗️ Bangun ${cfg.title}`,
        sublabel: `${formatRp(cfg.cost, true)} • Naik Kelas Usaha!`,
      });
      expandGroup.add(legL, legR, expandBoard);
      stageGroup.add(expandGroup);
    }

    // Record exact physical facility anchor positions for Full Upgrade Cinematic Videos!
    facilityAnchors.set('genset_auto', new THREE.Vector3(-RUKO_WIDTH / 2 - 1.18, 1.1, RUKO_Z - 1.5));
    facilityAnchors.set('wifi_fiber', new THREE.Vector3(5.85, roofY + 2.2, RUKO_Z - 2.25));
    facilityAnchors.set('ac_central', new THREE.Vector3(0, roofY + 1.0, RUKO_Z - 2.75));
    facilityAnchors.set('cctv_guard', new THREE.Vector3(0, 3.35, bayFrontZ + 0.35));
    facilityAnchors.set('pos_qris', new THREE.Vector3(-6.85, 1.35, bayFrontZ + 0.85));
    facilityAnchors.set('cold_storage', new THREE.Vector3(RUKO_WIDTH / 2 + 1.15, 1.25, RUKO_Z - 1.35));
    facilityAnchors.set('ojol_partner', new THREE.Vector3(-7.65, 1.85, 5.18));

    // Si Juragan stands full-bodied inside an unstaffed Floor-1 counter (or welcomes from clear veranda if all staffed!)
    const f1OpenNoCrew = STALLS.find(
      (stDef) => stDef.floor === 1 && state.stalls[stDef.id]?.unlocked && !state.stalls[stDef.id]?.partnerId,
    );
    if (f1OpenNoCrew) {
      const jBayX = (f1OpenNoCrew.slotIndex - 1) * 4.72;
      juraganSlot = new THREE.Vector3(jBayX, 0.6, bayFrontZ - 0.52);
    } else {
      juraganSlot = new THREE.Vector3(-2.38, 0.58, bayFrontZ + 1.05);
    }

    // 6 Clean Customer Queue Slots inside Plaza (z = 4.62..4.82 — 100% clear of sidewalk & Bakso bench z=4.04!)
    queueAnchors.push(
      new THREE.Vector3(-4.8, 0.16, 4.68),
      new THREE.Vector3(-2.9, 0.16, 4.82),
      new THREE.Vector3(-0.95, 0.16, 4.62),
      new THREE.Vector3(0.95, 0.16, 4.78),
      new THREE.Vector3(2.9, 0.16, 4.64),
      new THREE.Vector3(4.85, 0.16, 4.78),
    );
  }

  // Batch static shop props before any stage construction animation!
  batchStaticGroup(stageGroup, 'batch_player_stage');

  // Elastic construction pop-in fallback when no cinematic director overrides it
  if (animateStagePop) {
    stageGroup.scale.set(0.05, 0.05, 0.05);
    popAnimations.push({ obj: stageGroup, progress: 0 });
  }

  return {
    stallPositions,
    stallUpgradeGroups,
    bayDoorAnchors,
    facilityAnchors,
    facilityGroups,
    queueAnchors,
    steamOrigins,
    crewSlots,
    juraganSlot,
    dinerSeats,
    barberPole,
    stageGroup,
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
