import * as THREE from 'three';
import { LAND_PLOTS } from '../game/catalog';
import type { GameState, Interactive3DPick, LandPlotDef, PlotBusinessState } from '../game/types';
import { formatRp } from '../ui/format';
import type { AvatarObstacleBox } from './avatar/types';
import { batchStaticGroup } from './engine/StaticBatcher';
import { addInstanced, disposeGroupChildren, type InstSpec, type MaterialLibrary } from './materials';

export interface PlotBuildResult {
  anchors: Map<string, THREE.Vector3>;
  counterPositions: Map<string, THREE.Vector3>;
  obstacleBoxes: AvatarObstacleBox[];
}

const sharedHitboxMat = new THREE.MeshBasicMaterial({ visible: false });
sharedHitboxMat.userData.shared = true;

function getCounterLocalOffset(plot: LandPlotDef): [number, number, number] {
  switch (plot.visualType) {
    case 'gerobak':
      return [0, 0.9, 2.2];
    case 'parkir':
      return [3.1, 0.9, 3.1];
    case 'pujasera':
      return [0, 0.9, 3.2];
    case 'minimarket':
      return [0, 0.9, 3.5];
    case 'dermaga':
      return [-4.6, 0.9, 1.2];
    case 'plasa':
      return [0, 0.9, 3.9];
    case 'jembatan':
      return [2.2, 0.9, -4.3];
  }
}

function addOwnedObstacleBoxes(plot: LandPlotDef, out: AvatarObstacleBox[]) {
  const [px, , pz] = plot.position;
  const [w, d] = plot.size;
  switch (plot.visualType) {
    case 'gerobak':
      out.push({
        minX: px - 3.6,
        maxX: px + 3.6,
        minZ: pz - 1.2,
        maxZ: pz + 0.3,
        maxY: 3.4,
        label: `plot_${plot.id}`,
      });
      break;
    case 'parkir':
      out.push({
        minX: px + 2.2,
        maxX: px + 4.25,
        minZ: pz + 1.15,
        maxZ: pz + 3.15,
        maxY: 3.2,
        label: `plot_${plot.id}_booth`,
      });
      break;
    case 'pujasera':
      out.push({
        minX: px - 3.6,
        maxX: px + 3.6,
        minZ: pz - d / 2 + 0.3,
        maxZ: pz - 0.9,
        maxY: 4.5,
        label: `plot_${plot.id}_stage`,
      });
      break;
    case 'minimarket':
      out.push({
        minX: px - (w - 1.1) / 2,
        maxX: px + (w - 1.1) / 2,
        minZ: pz - (d - 1.3) / 2,
        maxZ: pz + (d - 1.3) / 2,
        maxY: 7.4,
        label: `plot_${plot.id}`,
      });
      break;
    case 'dermaga':
      out.push({
        minX: px - 4.8,
        maxX: px + 0.2,
        minZ: pz - 1.5,
        maxZ: pz + 1.8,
        maxY: 4.5,
        label: `plot_${plot.id}_cabin`,
      });
      break;
    case 'plasa':
      out.push({
        minX: px - (w - 0.8) / 2,
        maxX: px + (w - 0.8) / 2,
        minZ: pz - (d - 1.0) / 2,
        maxZ: pz + (d - 1.0) / 2,
        maxY: 8.8,
        label: `plot_${plot.id}`,
      });
      break;
    case 'jembatan':
      // Pos Jaga / Kios Oleh-Oleh on east north-bridgehead (leaves bridge deck x in [8.65, 14.35] open!)
      out.push({
        minX: px + 2.45,
        maxX: px + 4.35,
        minZ: pz - 5.1,
        maxZ: pz - 3.1,
        maxY: 3.2,
        label: `plot_${plot.id}_kiosk`,
      });
      break;
  }
}

export function rebuildPlots3D(
  root: THREE.Group,
  state: GameState,
  mats: MaterialLibrary,
  pickables: THREE.Object3D[],
  prevOwnedPlots: Set<string>,
  animateNew: boolean,
  popAnimations: { obj: THREE.Object3D; progress: number }[],
  skipPopPlotId?: string,
): PlotBuildResult {
  disposeGroupChildren(root);
  const anchors = new Map<string, THREE.Vector3>();
  const counterPositions = new Map<string, THREE.Vector3>();
  const obstacleBoxes: AvatarObstacleBox[] = [];
  const stakeSpecs: InstSpec[] = [];
  const legSpecs: InstSpec[] = [];

  for (const plot of LAND_PLOTS) {
    const biz = state.plotBusinesses?.[plot.id];
    const owned = Boolean(biz?.owned) || state.unlockedPlots.includes(plot.id);
    const [px, py, pz] = plot.position;
    const pGroup = new THREE.Group();
    pGroup.name = `plot_${plot.id}`;
    pGroup.position.set(px, py, pz);

    const tierLocked = !owned && state.lifeTier < plot.minLifeTier;
    const level = biz?.level ?? 1;
    const stock = biz?.stock ?? 0;
    const maxStock = Math.max(1, biz?.maxStock ?? 20);
    const queueCount = biz?.queueCount ?? 0;
    const activeIssue = biz?.activeIssue ?? null;

    const pick: Interactive3DPick = {
      kind: 'plot',
      id: plot.id,
      label: owned ? `${plot.emoji} ${plot.buildingName} (Lv ${level})` : `🏷️ DIJUAL: ${plot.name}`,
      sublabel: owned
        ? `Stok ${stock}/${maxStock} • Antre ${queueCount}${activeIssue ? ` • ⚠️ ${activeIssue}` : ' • Klik kelola unit usaha'}`
        : tierLocked
          ? `Tahap ${plot.minLifeTier + 1} • ${formatRp(plot.cost, true)}`
          : `${formatRp(plot.cost, true)} • Klik beli & bangun!`,
    };

    if (!owned) {
      buildForSalePlot(pGroup, plot, tierLocked, mats, pick, pickables, stakeSpecs, legSpecs);
      counterPositions.set(plot.id, new THREE.Vector3(px, py + 1.0, pz));
      if (animateNew) batchStaticGroup(pGroup, `batch_plot_${plot.id}`);
    } else {
      buildOwnedPlotStructure(pGroup, plot, biz, mats, pick, pickables);
      addPlotStateProps(pGroup, plot, biz, mats, pick, pickables);
      addOwnedObstacleBoxes(plot, obstacleBoxes);
      const [cx, cy, cz] = getCounterLocalOffset(plot);
      counterPositions.set(plot.id, new THREE.Vector3(px + cx, py + cy, pz + cz));

      const isPop = animateNew && !prevOwnedPlots.has(plot.id) && plot.id !== skipPopPlotId;
      if (animateNew) batchStaticGroup(pGroup, `batch_plot_${plot.id}`);
      if (isPop) {
        pGroup.scale.set(0.05, 0.05, 0.05);
        popAnimations.push({ obj: pGroup, progress: 0 });
      }
    }

    anchors.set(plot.id, new THREE.Vector3(px, 2.5, pz));
    root.add(pGroup);
  }

  const stakesInst = addInstanced(root, mats.box(0.2, 0.92, 0.2), mats.matWoodDark, stakeSpecs, { castShadow: true });
  if (stakesInst) {
    stakesInst.matrixAutoUpdate = false;
    stakesInst.updateMatrix();
  }
  const legsInst = addInstanced(root, mats.cyl(0.11, 0.12, 1.75, 8), mats.matWoodDark, legSpecs, { castShadow: true });
  if (legsInst) {
    legsInst.matrixAutoUpdate = false;
    legsInst.updateMatrix();
  }
  if (!animateNew) {
    batchStaticGroup(root, 'batch_plots_all');
  }

  return { anchors, counterPositions, obstacleBoxes };
}

function buildForSalePlot(
  group: THREE.Group,
  plot: LandPlotDef,
  tierLocked: boolean,
  mats: MaterialLibrary,
  pick: Interactive3DPick,
  pickables: THREE.Object3D[],
  outStakes: InstSpec[],
  outLegs: InstSpec[],
) {
  const [w, d] = plot.size;
  const [px, py, pz] = plot.position;
  const isBridge = plot.visualType === 'jembatan';
  const isDermaga = plot.visualType === 'dermaga';

  if (!isBridge && !isDermaga) {
    const pad = new THREE.Mesh(mats.box(w, 0.08, d), mats.solid('#729958', 0.94));
    pad.position.y = 0.04;
    pad.receiveShadow = true;
    pad.userData.pick = pick;
    pickables.push(pad);
    group.add(pad);

    const hw = w / 2 - 0.3;
    const hd = d / 2 - 0.3;
    for (const [cx, cz] of [
      [-hw, -hd],
      [hw, -hd],
      [-hw, hd],
      [hw, hd],
    ]) {
      outStakes.push({ pos: [px + cx, py + 0.42, pz + cz] });
    }
    addInstanced(group, mats.box(w - 0.6, 0.08, 0.06), mats.matWood, [
      { pos: [0, 0.62, -hd] },
      { pos: [0, 0.62, hd] },
    ]);
    addInstanced(group, mats.box(0.06, 0.08, d - 0.6), mats.matWood, [
      { pos: [-hw, 0.62, 0] },
      { pos: [hw, 0.62, 0] },
    ]);
  } else if (isBridge) {
    const abutN = new THREE.Mesh(mats.box(w * 0.85, 0.56, 1.35), mats.matStoneWall);
    abutN.position.set(0, 0.22, -d / 2 + 0.55);
    abutN.receiveShadow = true;
    abutN.userData.pick = pick;
    pickables.push(abutN);
    const abutS = new THREE.Mesh(mats.box(w * 0.85, 0.56, 1.35), mats.matStoneWall);
    abutS.position.set(0, 0.22, d / 2 - 0.55);
    abutS.receiveShadow = true;
    group.add(abutN, abutS);
  } else {
    const bankDeck = new THREE.Mesh(mats.box(w * 0.88, 0.14, 1.8), mats.matWood);
    bankDeck.position.set(0, 0.26, 0.65);
    bankDeck.receiveShadow = true;
    bankDeck.userData.pick = pick;
    pickables.push(bankDeck);
    group.add(bankDeck);
  }

  const scale = tierLocked ? 0.64 : 0.92;
  const boardZ = isBridge ? -d / 2 + 0.45 : isDermaga ? 0.65 : 0;
  const boardY = tierLocked ? 1.35 : 2.05;
  const rotY = isBridge || isDermaga ? 0 : 0.22;

  const lockedText = tierLocked ? `TAHAP ${plot.minLifeTier + 1}` : undefined;
  const boardFrame = new THREE.Mesh(mats.box(4.2 * scale, 2.15 * scale, 0.14), mats.matWoodDark);
  boardFrame.position.set(0, boardY, boardZ);
  boardFrame.rotation.y = rotY;
  boardFrame.castShadow = true;

  const board = new THREE.Mesh(
    mats.box(4.0 * scale, 1.98 * scale, 0.18),
    mats.forSaleSign(plot.name, formatRp(plot.cost, true), lockedText),
  );
  board.position.set(0, boardY, boardZ);
  board.rotation.y = rotY;
  board.castShadow = true;
  board.userData.pick = pick;
  pickables.push(board);
  group.add(boardFrame, board);

  for (const lx of [-1.2 * scale, 1.2 * scale]) {
    outLegs.push({
      pos: [px + lx * Math.cos(rotY), py + boardY * 0.45, pz + boardZ - lx * Math.sin(rotY)],
      scale: [0.8, scale, 0.8],
    });
  }
}

function addPlotStateProps(
  group: THREE.Group,
  plot: LandPlotDef,
  biz: PlotBusinessState | undefined,
  mats: MaterialLibrary,
  pick: Interactive3DPick,
  pickables: THREE.Object3D[],
) {
  const [cx, , cz] = getCounterLocalOffset(plot);
  const baseH = plot.visualType === 'jembatan' ? 0.84 : plot.visualType === 'dermaga' ? 0.52 : 0.2;

  // Interactive counter hitbox for reliable raycasting
  const counterHit = new THREE.Mesh(mats.box(2.4, 2.2, 2.2), sharedHitboxMat);
  counterHit.position.set(cx, baseH + 1.05, cz);
  counterHit.userData.pick = pick;
  pickables.push(counterHit);
  group.add(counterHit);

  if (!biz) return;

  // 1. Visual Stock Crates scaled by stock / maxStock
  const stockRatio = Math.min(1, biz.stock / Math.max(1, biz.maxStock));
  const crateCount = biz.stock <= 0 ? 0 : Math.max(1, Math.round(stockRatio * 4));
  if (crateCount > 0) {
    const crateColors = ['#F59E0B', '#2563EB', '#16A34A', '#EA580C'];
    addInstanced(
      group,
      mats.box(0.36, 0.3, 0.36),
      mats.solid('#FFFFFF', 0.62),
      Array.from({ length: crateCount }, (_, i) => ({
        pos: [cx - 0.85 + (i % 2) * 0.4, baseH + 0.16 + Math.floor(i / 2) * 0.31, cz - 0.55] as [
          number,
          number,
          number,
        ],
        color: crateColors[i % crateColors.length],
      })),
      { castShadow: true },
    );
  }

  // 2. Staff Attendant Marker when staffCount > 0
  if (biz.staffCount > 0) {
    const staffGroup = new THREE.Group();
    staffGroup.name = `plot_staff_${plot.id}`;
    staffGroup.position.set(cx + 0.68, baseH, cz - 0.45);
    const body = new THREE.Mesh(mats.cyl(0.18, 0.2, 0.72, 8), mats.solid('#0F766E', 0.72));
    body.position.y = 0.78;
    const apron = new THREE.Mesh(mats.box(0.28, 0.46, 0.08), mats.matWhite);
    apron.position.set(0, 0.76, 0.16);
    const head = new THREE.Mesh(mats.sphere(0.14, 8, 8), mats.solid('#E8BA96', 0.56));
    head.position.y = 1.28;
    const cap = new THREE.Mesh(mats.cyl(0.15, 0.15, 0.09, 8), mats.solid('#F59E0B', 0.5));
    cap.position.y = 1.4;
    staffGroup.add(body, apron, head, cap);
    group.add(staffGroup);
  }

  // 3. Queue Customer Presence Markers when queueCount > 0
  const visQueue = Math.min(3, biz.queueCount);
  if (visQueue > 0) {
    for (let q = 0; q < visQueue; q++) {
      const qx = cx - 0.55 + q * 0.55;
      const qz = cz + 0.75;
      const custBody = new THREE.Mesh(mats.cyl(0.15, 0.17, 0.68, 8), mats.solid('#2563EB', 0.75));
      custBody.position.set(qx, baseH + 0.65, qz);
      const custHead = new THREE.Mesh(mats.sphere(0.13, 8, 6), mats.solid('#DFAC86', 0.56));
      custHead.position.set(qx, baseH + 1.12, qz);
      group.add(custBody, custHead);
    }
  }

  // 4. Level >= 2 Upgrade Trim (Warm LED fascia & gold crest)
  if (biz.level >= 2) {
    const levelLed = new THREE.Mesh(mats.box(2.1, 0.08, 0.08), mats.matLampBulb);
    levelLed.position.set(cx, baseH + 2.2, cz);
    const levelPlaque = new THREE.Mesh(mats.box(0.75, 0.24, 0.08), mats.matGold);
    levelPlaque.position.set(cx, baseH + 2.38, cz);
    group.add(levelLed, levelPlaque);
  }

  // 5. Active Issue Indicator (`!` beacon)
  if (biz.activeIssue) {
    const issueGroup = new THREE.Group();
    issueGroup.name = `plot_issue_${plot.id}`;
    issueGroup.position.set(cx, baseH + 2.75, cz);
    const badge = new THREE.Mesh(mats.cyl(0.28, 0.28, 0.08, 12), mats.solid('#EF4444', 0.35));
    badge.rotation.x = Math.PI / 2;
    const bar = new THREE.Mesh(mats.box(0.08, 0.24, 0.1), mats.solid('#FDE047', 0.25));
    bar.position.y = 0.06;
    const dot = new THREE.Mesh(mats.box(0.08, 0.08, 0.1), mats.solid('#FDE047', 0.25));
    dot.position.y = -0.12;
    issueGroup.add(badge, bar, dot);
    group.add(issueGroup);
  }
}

function buildOwnedPlotStructure(
  group: THREE.Group,
  plot: LandPlotDef,
  biz: PlotBusinessState | undefined,
  mats: MaterialLibrary,
  pick: Interactive3DPick,
  pickables: THREE.Object3D[],
) {
  const [w, d] = plot.size;
  const lv = biz?.level ?? 1;
  const register = (obj: THREE.Object3D) => {
    obj.userData.pick = pick;
    pickables.push(obj);
    group.add(obj);
  };

  const basePad = new THREE.Mesh(mats.box(w, 0.18, d), mats.matCobble);
  basePad.position.y = 0.09;
  basePad.receiveShadow = true;
  register(basePad);

  switch (plot.visualType) {
    case 'gerobak': {
      // Sentra Angkringan & Kaki Lima: Canopy + 3 Angkringan carts + Anglo Arang + Tikar Lesehan
      const awningMat = mats.awning('#C83E3B', '#FFF6E5');
      const roofFront = new THREE.Mesh(mats.box(w - 0.8, 0.16, (d - 1.2) * 0.54), awningMat);
      roofFront.position.set(0, 3.35, (d - 1.2) * 0.24);
      roofFront.rotation.x = 0.18;
      roofFront.castShadow = true;
      register(roofFront);

      const roofBack = new THREE.Mesh(mats.box(w - 0.8, 0.16, (d - 1.2) * 0.54), awningMat);
      roofBack.position.set(0, 3.35, -(d - 1.2) * 0.24);
      roofBack.rotation.x = -0.18;
      roofBack.castShadow = true;
      group.add(roofBack);

      addInstanced(group, mats.cyl(0.085, 0.1, 3.2, 8), mats.matDarkMetal, [
        { pos: [-w / 2 + 0.7, 1.6, -d / 2 + 0.9] },
        { pos: [w / 2 - 0.7, 1.6, -d / 2 + 0.9] },
        { pos: [-w / 2 + 0.7, 1.6, d / 2 - 0.9] },
        { pos: [w / 2 - 0.7, 1.6, d / 2 - 0.9] },
      ]);
      addInstanced(
        group,
        mats.sphere(0.11, 6, 6),
        mats.matLampBulb,
        [-2.8, -1.4, 0, 1.4, 2.8].map((bx) => ({ pos: [bx, 2.95, d / 2 - 1.0] as [number, number, number] })),
      );

      // 3 Angkringan Gerobak (Sate Usus/Telur, Nasi Kucing, Wedang Jahe)
      const cartColors = ['#B45309', '#1F5C4A', '#991B1B'];
      const cartXs = [-2.55, 0, 2.55];
      addInstanced(
        group,
        mats.box(2.05, 1.15, 1.12),
        mats.solid('#FFFFFF', 0.62),
        cartXs.map((cx, i) => ({ pos: [cx, 0.78, -0.45] as [number, number, number], color: cartColors[i] })),
        { castShadow: true, pick, pickables },
      );
      addInstanced(
        group,
        mats.box(1.9, 0.62, 0.92),
        mats.matGlassClear,
        cartXs.map((cx) => ({ pos: [cx, 1.66, -0.45] as [number, number, number] })),
      );
      // Anglo Arang + Cerek Wedang on center angkringan cart
      const anglo = new THREE.Mesh(mats.cyl(0.22, 0.18, 0.28, 10), mats.matTerracotta);
      anglo.position.set(0.6, 1.5, -0.45);
      const embers = new THREE.Mesh(mats.sphere(0.14, 8, 6), mats.solid('#F97316', 0.3));
      embers.position.set(0.6, 1.64, -0.45);
      const cerek = new THREE.Mesh(mats.cyl(0.14, 0.16, 0.24, 10), mats.matChrome);
      cerek.position.set(-0.6, 1.48, -0.45);
      group.add(anglo, embers, cerek);

      // Tikar Lesehan Woven Mat + Low Bamboo Tables + Stools
      const tikar = new THREE.Mesh(mats.box(6.2, 0.04, 2.1), mats.solid('#D9A05B', 0.88));
      tikar.position.set(0, 0.2, 1.65);
      const lowTbl = new THREE.Mesh(mats.box(2.6, 0.28, 0.72), mats.matWoodDark);
      lowTbl.position.set(0, 0.36, 1.65);
      group.add(tikar, lowTbl);

      addInstanced(
        group,
        mats.cyl(0.22, 0.25, 0.42, 8),
        mats.solid('#DC2626', 0.48),
        [-2.8, -1.9, 1.9, 2.8].map((sx) => ({ pos: [sx, 0.34, 1.35] as [number, number, number] })),
      );

      const sign = new THREE.Mesh(
        mats.box(6.0, 1.15, 0.22),
        mats.sign('plot_gerobak_v4', 'SENTRA ANGKRINGAN', `SATE • WEDANG • LV ${lv}`, '#991B1B', '#FFFFFF', '#FFD166'),
      );
      sign.position.set(0, 3.85, d / 2 - 0.8);
      register(sign);
      break;
    }

    case 'parkir': {
      // Pos Parkir Resmi & Cuci Motor Ojol: Tarmac, Steam Wash Bay, Ojol Shelter, Ticket Booth & Boom Gate
      const lot = new THREE.Mesh(mats.box(w - 0.35, 0.2, d - 0.35), mats.solid('#3F4957', 0.88));
      lot.position.y = 0.11;
      lot.receiveShadow = true;
      register(lot);

      // Parking lines & wheel stops
      addInstanced(
        group,
        mats.box(0.14, 0.02, 3.5),
        mats.matWhite,
        [-3.6, -1.1, 1.4].map((lx) => ({ pos: [lx, 0.22, -1.6] as [number, number, number] })),
      );
      // Steam Wash Bay (East Rear Corner: wet blue ceramic pad + compressor tank + spray arch!)
      const washPad = new THREE.Mesh(mats.box(3.2, 0.05, 3.2), mats.matCeramicTile);
      washPad.position.set(2.5, 0.23, -1.65);
      const washArch = new THREE.Mesh(mats.box(2.8, 2.25, 0.14), mats.solid('#0284C7', 0.38, 0.2));
      washArch.position.set(2.5, 1.36, -1.65);
      const compressor = new THREE.Mesh(mats.cyl(0.24, 0.24, 0.65, 10), mats.solid('#DC2626', 0.35, 0.3));
      compressor.rotation.z = Math.PI / 2;
      compressor.position.set(3.6, 0.52, -2.7);
      const foamBucket = new THREE.Mesh(mats.cyl(0.2, 0.16, 0.38, 10), mats.matWhite);
      foamBucket.position.set(1.4, 0.42, -2.6);
      group.add(washPad, washArch, compressor, foamBucket);

      // Parked car & Ojol Shelter with 2 Scooters
      const carBody = new THREE.Mesh(mats.box(1.76, 0.62, 3.25), mats.solid('#2F7CF6', 0.36, 0.24));
      carBody.position.set(-2.35, 0.62, -1.6);
      carBody.castShadow = true;
      register(carBody);
      const cabin = new THREE.Mesh(mats.box(1.52, 0.54, 1.75), mats.solid('#2F7CF6', 0.34, 0.22));
      cabin.position.set(-2.35, 1.14, -1.75);
      group.add(cabin);

      const shelter = new THREE.Mesh(mats.box(3.8, 0.16, 2.2), mats.awning('#16A34A', '#FFFFFF'));
      shelter.position.set(-2.4, 2.42, 2.15);
      shelter.rotation.x = 0.12;
      shelter.castShadow = true;
      addInstanced(group, mats.cyl(0.07, 0.08, 2.35, 8), mats.matDarkMetal, [
        { pos: [-4.1, 1.25, 1.2] },
        { pos: [-0.7, 1.25, 1.2] },
        { pos: [-4.1, 1.25, 3.1] },
        { pos: [-0.7, 1.25, 3.1] },
      ]);
      const ojolBench = new THREE.Mesh(mats.box(2.6, 0.14, 0.46), mats.matWood);
      ojolBench.position.set(-2.4, 0.56, 1.35);
      addInstanced(group, mats.box(0.46, 0.52, 1.15), mats.solid('#16A34A', 0.35, 0.18), [
        { pos: [-3.2, 0.54, 2.35] },
        { pos: [-1.75, 0.54, 2.35] },
      ]);

      // Pos Parkir & Cuci Motor Booth + Boom Barrier
      const booth = new THREE.Mesh(mats.box(1.9, 2.35, 1.9), mats.solid('#1F5C4A', 0.65));
      booth.position.set(3.25, 1.35, 2.15);
      booth.castShadow = true;
      const boothRoof = new THREE.Mesh(mats.cone(1.65, 0.72, 4), mats.matTerracotta);
      boothRoof.rotation.y = Math.PI / 4;
      boothRoof.position.set(3.25, 2.86, 2.15);
      const boothWin = new THREE.Mesh(mats.box(1.3, 0.85, 0.12), mats.matWindowGlow);
      boothWin.position.set(3.25, 1.65, 3.12);
      const gateArm = new THREE.Mesh(mats.box(4.2, 0.12, 0.12), mats.awning('#DC2626', '#FFFFFF'));
      gateArm.position.set(0.45, 1.1, 3.25);
      register(booth);
      group.add(shelter, ojolBench, boothRoof, boothWin, gateArm);

      const sign = new THREE.Mesh(
        mats.box(5.2, 1.15, 0.22),
        mats.sign('plot_parkir_v4', 'PARKIR & CUCI MOTOR', `POS OJOL RESMI • LV ${lv}`, '#1E40AF', '#FFFFFF', '#FCD34D'),
      );
      sign.position.set(0, 3.35, 3.35);
      register(sign);
      break;
    }

    case 'pujasera': {
      // Pujasera Kalibaru & Panggung Akustik: Timber deck, 3 Tenant Stalls, Acoustic Stage & Bistro Tables
      const deck = new THREE.Mesh(mats.box(w - 0.5, 0.32, d - 0.5), mats.matWood);
      deck.position.y = 0.2;
      deck.receiveShadow = true;
      register(deck);

      const stage = new THREE.Mesh(mats.box(6.4, 0.72, 3.1), mats.matDarkMetal);
      stage.position.set(0, 0.6, -2.85);
      stage.castShadow = true;
      register(stage);

      addInstanced(group, mats.cyl(0.08, 0.09, 3.6, 8), mats.matChrome, [
        { pos: [-3.05, 2.6, -4.1] },
        { pos: [3.05, 2.6, -4.1] },
        { pos: [-3.05, 2.6, -1.5] },
        { pos: [3.05, 2.6, -1.5] },
      ]);
      const trussBar = new THREE.Mesh(mats.box(6.3, 0.18, 0.18), mats.matChrome);
      trussBar.position.set(0, 4.35, -1.5);
      group.add(trussBar);
      addInstanced(
        group,
        mats.sphere(0.14, 7, 6),
        mats.matLampBulb,
        [-2.0, -0.7, 0.7, 2.0].map((lx) => ({ pos: [lx, 4.18, -1.5] as [number, number, number] })),
      );
      addInstanced(group, mats.box(0.74, 1.45, 0.68), mats.matRubber, [
        { pos: [-2.65, 1.65, -2.7] },
        { pos: [2.65, 1.65, -2.7] },
      ]);
      const micPole = new THREE.Mesh(mats.cyl(0.025, 0.025, 1.35, 6), mats.matChrome);
      micPole.position.set(0, 1.6, -2.35);
      group.add(micPole);

      // 3 Tenant Food Booths flanking the deck
      const tenantColors = ['#D97706', '#DC2626', '#0D9488'];
      addInstanced(
        group,
        mats.box(1.5, 1.9, 1.4),
        mats.solid('#FFFFFF', 0.65),
        [-4.3, 4.3].map((tx, i) => ({ pos: [tx, 1.3, -2.2] as [number, number, number], color: tenantColors[i] })),
        { castShadow: true },
      );

      const backdrop = new THREE.Mesh(
        mats.box(6.0, 2.75, 0.26),
        mats.sign('plot_pujasera_v4', 'PUJASERA AKUSTIK', `KULINER & MUSIK • LV ${lv}`, '#7C2D12', '#FFFFFF', '#FBBF24'),
      );
      backdrop.position.set(0, 2.38, -4.18);
      register(backdrop);

      const umbColors = ['#E76F51', '#2A9D8F', '#E9C46A', '#457B9D'];
      const umbPos: [number, number][] = [
        [-3.3, 0.85],
        [0, 1.45],
        [3.3, 0.85],
        [-2.6, 3.15],
      ];
      addInstanced(
        group,
        mats.cyl(0.68, 0.68, 0.08, 12),
        mats.matWoodDark,
        umbPos.map(([ux, uz]) => ({ pos: [ux, 1.05, uz] as [number, number, number] })),
      );
      addInstanced(
        group,
        mats.cyl(0.06, 0.07, 2.55, 6),
        mats.matWhite,
        umbPos.map(([ux, uz]) => ({ pos: [ux, 1.55, uz] as [number, number, number] })),
      );
      addInstanced(
        group,
        mats.cone(1.62, 0.72, 10),
        mats.solid('#FFFFFF', 0.68),
        umbPos.map(([ux, uz], i) => ({ pos: [ux, 2.92, uz] as [number, number, number], color: umbColors[i] })),
        { castShadow: true, pick, pickables },
      );
      break;
    }

    case 'minimarket': {
      // Toko Kelontong Modern & Apotek Warga
      const bldg = new THREE.Mesh(mats.box(w - 1.1, 6.2, d - 1.3), mats.solid('#F6F2E9', 0.76));
      bldg.position.y = 3.2;
      bldg.castShadow = true;
      bldg.receiveShadow = true;
      register(bldg);

      const fZ = (d - 1.3) / 2;
      addInstanced(group, mats.box(0.42, 6.2, 0.42), mats.solid('#0F766E', 0.65), [
        { pos: [-(w - 1.1) / 2, 3.2, fZ] },
        { pos: [0, 3.2, fZ] },
        { pos: [(w - 1.1) / 2, 3.2, fZ] },
      ]);
      const stripe = new THREE.Mesh(mats.box(w - 0.8, 0.88, d - 1.0), mats.solid('#0F766E', 0.6));
      stripe.position.y = 3.5;
      const roof = new THREE.Mesh(mats.cone(Math.max(w, d) * 0.62, 1.85, 4), mats.matTerracotta);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = 7.22;
      roof.castShadow = true;
      group.add(stripe, roof);

      const glass = new THREE.Mesh(mats.box(w - 2.3, 2.25, 0.2), mats.matWindowGlow);
      glass.position.set(0, 1.4, fZ + 0.04);
      register(glass);
      addInstanced(group, mats.box(1.75, 1.35, 0.16), mats.matTintedGlass, [
        { pos: [-2.4, 4.9, fZ + 0.06] },
        { pos: [0, 4.9, fZ + 0.06] },
        { pos: [2.4, 4.9, fZ + 0.06] },
      ]);
      // Exterior Galon Air & LPG rack
      addInstanced(group, mats.cyl(0.2, 0.2, 0.48, 10), mats.matGalonBlue, [
        { pos: [-3.8, 0.44, fZ + 0.45] },
        { pos: [-3.3, 0.44, fZ + 0.45] },
      ]);
      addInstanced(group, mats.cyl(0.18, 0.18, 0.4, 10), mats.matLpgGreen, [
        { pos: [3.4, 0.4, fZ + 0.45] },
        { pos: [3.9, 0.4, fZ + 0.45] },
      ]);

      // Glowing Green Pharmacy Cross
      const crossMat = mats.solid('#16A34A', 0.3, 0.1);
      const crossV = new THREE.Mesh(mats.box(0.32, 1.05, 0.18), crossMat);
      crossV.position.set((w - 1.1) / 2 + 0.32, 4.45, fZ - 0.2);
      const crossH = new THREE.Mesh(mats.box(1.05, 0.32, 0.18), crossMat);
      crossH.position.set((w - 1.1) / 2 + 0.32, 4.45, fZ - 0.2);
      group.add(crossV, crossH);

      const sign = new THREE.Mesh(
        mats.box(8.0, 1.48, 0.26),
        mats.sign('plot_minimarket_v4', 'KELONTONG & APOTEK', `SEMBAKO • OBAT 24 JAM • LV ${lv}`, '#0F766E', '#FFFFFF', '#FDE047'),
      );
      sign.position.set(0, 3.55, fZ + 0.25);
      register(sign);
      break;
    }

    case 'dermaga': {
      // Warung Apung & Kafe Tepi Kali: Timber boardwalk pier, Ikan Bakar grill, Pavilion & Perahu Wisata
      basePad.visible = false;
      const pier = new THREE.Mesh(mats.box(w, 0.36, d), mats.matWood);
      pier.position.set(0, 0.34, 0.8);
      pier.castShadow = true;
      pier.receiveShadow = true;
      register(pier);

      const pilingXs = [-w / 2 + 0.65, -w / 4, w / 4, w / 2 - 0.65];
      addInstanced(
        group,
        mats.cyl(0.16, 0.18, 1.8, 8),
        mats.matWoodDark,
        pilingXs.map((px) => ({ pos: [px, -0.42, 2.8] as [number, number, number] })),
      );
      addInstanced(
        group,
        mats.box(0.12, 0.95, 0.12),
        mats.matWoodDark,
        pilingXs.map((px) => ({ pos: [px, 0.98, d / 2 + 0.6] as [number, number, number] })),
      );
      addInstanced(
        group,
        mats.sphere(0.14, 8, 6),
        mats.matLampBulb,
        pilingXs.map((px) => ({ pos: [px, 1.56, d / 2 + 0.6] as [number, number, number] })),
      );
      const railBar = new THREE.Mesh(mats.box(w - 1.2, 0.08, 0.08), mats.matTeakLouver);
      railBar.position.set(0, 1.32, d / 2 + 0.6);
      group.add(railBar);

      // Nusantara Limasan Coffee Pavilion + Ikan Bakar Grill Station
      const cabin = new THREE.Mesh(mats.box(5.0, 3.05, 3.2), mats.solid('#FAF0DC', 0.78));
      cabin.position.set(-2.3, 2.02, 0.15);
      cabin.castShadow = true;
      register(cabin);
      const cabinGlass = new THREE.Mesh(mats.box(3.8, 1.9, 0.14), mats.matWindowGlow);
      cabinGlass.position.set(-2.3, 1.65, 1.78);
      const roof = new THREE.Mesh(mats.cone(4.05, 1.65, 4), mats.matTerracotta);
      roof.rotation.y = Math.PI / 4;
      roof.position.set(-2.3, 4.3, 0.15);
      roof.castShadow = true;
      const grillBase = new THREE.Mesh(mats.box(1.15, 0.85, 0.65), mats.matDarkMetal);
      grillBase.position.set(0.75, 0.92, 0.35);
      const grillCoals = new THREE.Mesh(mats.box(0.95, 0.08, 0.45), mats.solid('#EA580C', 0.4));
      grillCoals.position.set(0.75, 1.36, 0.35);
      group.add(cabinGlass, roof, grillBase, grillCoals);

      // Moored Wooden Perahu Wisata alongside the Pier
      const boatHull = new THREE.Mesh(mats.box(3.4, 0.48, 1.15), mats.matWoodDark);
      boatHull.position.set(2.4, -0.05, d / 2 + 1.85);
      boatHull.rotation.y = 0.08;
      const boatCanopy = new THREE.Mesh(mats.box(1.8, 0.1, 1.05), mats.awning('#0E7490', '#FFF8EC'));
      boatCanopy.position.set(2.4, 1.15, d / 2 + 1.85);
      group.add(boatHull, boatCanopy);

      addInstanced(group, mats.cyl(0.55, 0.55, 0.08, 12), mats.matWoodDark, [
        { pos: [1.8, 1.15, 1.45] },
        { pos: [3.65, 1.15, 1.45] },
      ]);
      const pPole = new THREE.Mesh(mats.cyl(0.05, 0.05, 2.2, 6), mats.matChrome);
      pPole.position.set(2.75, 1.6, 1.45);
      const pTop = new THREE.Mesh(mats.cone(1.55, 0.55, 10), mats.awning('#0E7490', '#FFF8EC'));
      pTop.position.set(2.75, 2.78, 1.45);
      group.add(pPole, pTop);

      const sign = new THREE.Mesh(
        mats.box(5.4, 1.2, 0.22),
        mats.sign('plot_dermaga_v4', 'WARUNG APUNG', `IKAN BAKAR & KOPI • LV ${lv}`, '#0E7490', '#FFFFFF', '#FDE68A'),
      );
      sign.position.set(2.3, 2.85, -0.35);
      register(sign);
      break;
    }

    case 'plasa': {
      // Balai Warga & Pasar Kreatif Kalibaru: Community Hall, UMKM Artisan Booths & Layar Tancap
      const fZ = (d - 1.0) / 2;
      const mainBox = new THREE.Mesh(mats.box(w - 0.8, 8.0, d - 1.0), mats.solid('#223044', 0.58, 0.16));
      mainBox.position.y = 4.1;
      mainBox.castShadow = true;
      mainBox.receiveShadow = true;
      register(mainBox);

      const crown = new THREE.Mesh(mats.box(w - 3.6, 1.25, d - 2.4), mats.solid('#1A2636', 0.55, 0.2));
      crown.position.y = 8.65;
      group.add(crown);
      addInstanced(group, mats.box(0.32, 8.0, 0.34), mats.matGold, [
        { pos: [-(w - 1.2) / 2, 4.1, fZ + 0.06] },
        { pos: [-3.9, 4.1, fZ + 0.06] },
        { pos: [3.9, 4.1, fZ + 0.06] },
        { pos: [(w - 1.2) / 2, 4.1, fZ + 0.06] },
      ]);

      const atrium = new THREE.Mesh(mats.box(7.3, 5.6, 0.36), mats.matWindowGlow);
      atrium.position.set(0, 3.1, fZ + 0.08);
      register(atrium);
      addInstanced(group, mats.box(0.08, 5.6, 0.42), mats.matDarkMetal, [
        { pos: [-2.4, 3.1, fZ + 0.12] },
        { pos: [0, 3.1, fZ + 0.12] },
        { pos: [2.4, 3.1, fZ + 0.12] },
      ]);

      // Artisan UMKM Bazaar Canopy & Craft Booths along the front veranda
      const marquee = new THREE.Mesh(mats.box(10.2, 0.82, 2.2), mats.matGold);
      marquee.position.set(0, 5.15, fZ + 1.02);
      marquee.castShadow = true;
      group.add(marquee);
      addInstanced(
        group,
        mats.sphere(0.13, 6, 6),
        mats.matLampBulb,
        [-4.5, -3.0, -1.5, 0, 1.5, 3.0, 4.5].map((mx) => ({ pos: [mx, 4.72, fZ + 2.08] as [number, number, number] })),
      );
      addInstanced(
        group,
        mats.box(1.5, 1.0, 0.72),
        mats.solid('#FFFFFF', 0.65),
        [
          { pos: [-3.2, 0.7, fZ + 0.9], color: '#B45309' },
          { pos: [3.2, 0.7, fZ + 0.9], color: '#0F766E' },
        ],
      );

      const sign = new THREE.Mesh(
        mats.box(10.0, 1.98, 0.32),
        mats.sign('plot_plasa_v4', 'PASAR KREATIF', `BALAI UMKM & SENI • LV ${lv}`, '#991B1B', '#FFFFFF', '#FBBF24', {
          emissive: '#7C2D12',
          emissiveIntensity: 0.38,
        }),
      );
      sign.position.set(0, 7.25, fZ + 0.25);
      register(sign);
      break;
    }

    case 'jembatan': {
      // Gerbang Niaga & Pos Jembatan Kalibaru: Twin Golden Nusantara Arches + Attached Pos Jaga / Kios Oleh-Oleh!
      basePad.visible = false;
      const deck = new THREE.Mesh(mats.box(w - 0.3, 0.5, d + 1.5), mats.solid('#475569', 0.84));
      deck.position.set(0, 0.58, 0);
      deck.castShadow = true;
      deck.receiveShadow = true;
      register(deck);

      addInstanced(group, mats.box(0.85, 0.2, d + 1.4), mats.matSidewalk, [
        { pos: [-w / 2 + 0.65, 0.9, 0] },
        { pos: [w / 2 - 0.65, 0.9, 0] },
      ]);

      const archGeo = mats.torus(4.95, 0.35, 10, 24, Math.PI);
      addInstanced(
        group,
        archGeo,
        mats.matGold,
        [
          { pos: [-w / 2 + 0.55, 0.62, 0], rotY: Math.PI / 2 },
          { pos: [w / 2 - 0.55, 0.62, 0], rotY: Math.PI / 2 },
        ],
        { castShadow: true, pick, pickables },
      );

      addInstanced(group, mats.cyl(0.11, 0.11, w - 1.1, 8), mats.matGold, [
        { pos: [0, 5.45, 0], rotZ: Math.PI / 2 },
        { pos: [0, 4.95, -2.1], rotZ: Math.PI / 2 },
        { pos: [0, 4.95, 2.1], rotZ: Math.PI / 2 },
      ]);

      const cableSpecs: InstSpec[] = [];
      const lampPostSpecs: InstSpec[] = [];
      const lampBulbSpecs: InstSpec[] = [];
      for (const sideX of [-w / 2 + 0.55, w / 2 - 0.55]) {
        for (const zOff of [-3.4, -1.7, 0, 1.7, 3.4]) {
          const archY = Math.sqrt(Math.max(0.2, 4.95 * 4.95 - zOff * zOff));
          cableSpecs.push({
            pos: [sideX, 0.62 + archY / 2, zOff],
            scale: [1, archY, 1],
          });
        }
        for (const lz of [-4.2, 0, 4.2]) {
          lampPostSpecs.push({ pos: [sideX, 1.95, lz] });
          lampBulbSpecs.push({ pos: [sideX, 3.05, lz] });
        }
      }
      addInstanced(group, mats.cyl(0.038, 0.038, 1, 6), mats.matWhite, cableSpecs);
      addInstanced(group, mats.cyl(0.06, 0.08, 2.1, 6), mats.matDarkMetal, lampPostSpecs);
      addInstanced(group, mats.sphere(0.16, 8, 6), mats.matLampBulb, lampBulbSpecs);

      // Attached Pos Jaga / Kios Oleh-Oleh Kalibaru on North Bridgehead East Side (leaves deck clear!)
      const kiosk = new THREE.Mesh(mats.box(1.85, 2.25, 1.85), mats.solid('#FAF0DC', 0.78));
      kiosk.position.set(3.4, 1.28, -4.15);
      kiosk.castShadow = true;
      register(kiosk);
      const kioskRoof = new THREE.Mesh(mats.cone(1.65, 0.75, 4), mats.matTerracotta);
      kioskRoof.rotation.y = Math.PI / 4;
      kioskRoof.position.set(3.4, 2.75, -4.15);
      const kioskCounter = new THREE.Mesh(mats.box(0.55, 0.9, 1.45), mats.matWoodDark);
      kioskCounter.position.set(2.35, 0.75, -4.15);
      const souvenirRack = new THREE.Mesh(mats.box(0.45, 0.55, 1.2), mats.solid('#F59E0B', 0.55));
      souvenirRack.position.set(2.35, 1.48, -4.15);
      const gantrySign = new THREE.Mesh(
        mats.box(6.4, 1.02, 0.2),
        mats.sign('plot_jembatan_v4', 'GERBANG NIAGA', `POS JEMBATAN & OLEH-OLEH • LV ${lv}`, '#1E3A8A', '#FFFFFF', '#FDE047'),
      );
      gantrySign.position.set(0, 4.95, -2.1);
      register(gantrySign);
      group.add(kioskRoof, kioskCounter, souvenirRack);
      break;
    }
  }
}
