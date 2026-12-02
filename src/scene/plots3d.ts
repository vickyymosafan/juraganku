import * as THREE from 'three';
import { LAND_PLOTS } from '../game/catalog';
import type { GameState, Interactive3DPick, LandPlotDef } from '../game/types';
import { formatRp } from '../ui/format';
import { batchStaticGroup } from './engine/StaticBatcher';
import { addInstanced, disposeGroupChildren, type InstSpec, type MaterialLibrary } from './materials';

export function rebuildPlots3D(
  root: THREE.Group,
  state: GameState,
  mats: MaterialLibrary,
  pickables: THREE.Object3D[],
  prevOwnedPlots: Set<string>,
  animateNew: boolean,
  popAnimations: { obj: THREE.Object3D; progress: number }[],
  skipPopPlotId?: string,
): Map<string, THREE.Vector3> {
  disposeGroupChildren(root);
  const plotAnchors = new Map<string, THREE.Vector3>();
  const stakeSpecs: InstSpec[] = [];
  const legSpecs: InstSpec[] = [];

  for (const plot of LAND_PLOTS) {
    const owned = state.unlockedPlots.includes(plot.id);
    const [px, py, pz] = plot.position;
    const pGroup = new THREE.Group();
    pGroup.name = `plot_${plot.id}`;
    pGroup.position.set(px, py, pz);

    const lockedChapter = state.storyChapter < plot.minChapter;
    const pick: Interactive3DPick = {
      kind: 'plot',
      id: plot.id,
      label: owned ? `${plot.emoji} ${plot.buildingName}` : `🏷️ DIJUAL: ${plot.name}`,
      sublabel: owned
        ? `Aktif • Bagi Hasil +${formatRp(plot.activeDividendPerDay, true)}/hari aktif`
        : lockedChapter
          ? `Terbuka di Bab ${plot.minChapter} • ${formatRp(plot.cost, true)}`
          : `${formatRp(plot.cost, true)} • Klik beli & bangun!`,
    };

    if (!owned) {
      buildForSalePlot(pGroup, plot, lockedChapter, mats, pick, pickables, stakeSpecs, legSpecs);
      if (animateNew) batchStaticGroup(pGroup, `batch_plot_${plot.id}`);
    } else {
      buildOwnedPlotStructure(pGroup, plot, mats, pick, pickables);
      const isPop = animateNew && !prevOwnedPlots.has(plot.id) && plot.id !== skipPopPlotId;
      if (animateNew) batchStaticGroup(pGroup, `batch_plot_${plot.id}`);
      if (isPop) {
        pGroup.scale.set(0.05, 0.05, 0.05);
        popAnimations.push({ obj: pGroup, progress: 0 });
      }
    }

    plotAnchors.set(plot.id, new THREE.Vector3(px, 2.5, pz));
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

  return plotAnchors;
}

function buildForSalePlot(
  group: THREE.Group,
  plot: LandPlotDef,
  lockedChapter: boolean,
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

  // Clean subtle ground pad — NEVER float a giant grey slab over the river before purchase!
  if (!isBridge && !isDermaga) {
    const pad = new THREE.Mesh(mats.box(w, 0.08, d), mats.solid('#729958', 0.94));
    pad.position.y = 0.04;
    pad.receiveShadow = true;
    pad.userData.pick = pick;
    pickables.push(pad);
    group.add(pad);

    // Neat low perimeter boundary rail + corner posts (replaces ugly bare sticks)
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
    // Clean stone bridge abutments on BOTH riverbanks (water stays 100% open & unobstructed!)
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
    // Dermaga sits neatly along the stone river edge, ZERO overlap with south pedestrian sidewalk!
    const bankDeck = new THREE.Mesh(mats.box(w * 0.88, 0.14, 1.8), mats.matWood);
    bankDeck.position.set(0, 0.26, 0.65);
    bankDeck.receiveShadow = true;
    bankDeck.userData.pick = pick;
    pickables.push(bankDeck);
    group.add(bankDeck);
  }

  // During Bab 0–3 (lockedChapter), keep sign compact & unobtrusive so it never photobombs Gerobak/Ruko!
  // Once Bab 4 unlocks, show full high-visibility DIJUAL KAVLING board!
  const scale = lockedChapter ? 0.56 : 0.92;
  const boardZ = isBridge ? -d / 2 + 0.45 : isDermaga ? 0.65 : 0;
  const boardY = lockedChapter ? 1.25 : 2.05;
  const rotY = isBridge || isDermaga ? 0 : 0.22;

  const lockedText = lockedChapter ? `BAB ${plot.minChapter}` : undefined;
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

function buildOwnedPlotStructure(
  group: THREE.Group,
  plot: LandPlotDef,
  mats: MaterialLibrary,
  pick: Interactive3DPick,
  pickables: THREE.Object3D[],
) {
  const [w, d] = plot.size;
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
      // Sentra Kaki Lima: Steel truss canopy + pitched striped roof + warm string lights + 3 sculpted carts + stools
      const awningMat = mats.awning('#DC4E3D', '#FFF6E5');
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
      // Overhead Warm Bulbs
      addInstanced(
        group,
        mats.sphere(0.11, 6, 6),
        mats.matLampBulb,
        [-2.8, -1.4, 0, 1.4, 2.8].map((bx) => ({ pos: [bx, 2.95, d / 2 - 1.0] as [number, number, number] })),
      );

      // 3 Sculpted Street Food Carts (Martabak, Sate, Es Doger)
      const cartColors = ['#E8A838', '#2A9D8F', '#D94F4F'];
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
      addInstanced(
        group,
        mats.box(1.75, 0.45, 0.68),
        mats.matWindowGlow,
        cartXs.map((cx) => ({ pos: [cx, 1.64, -0.52] as [number, number, number] })),
      );
      // Plastic dining stools in front
      addInstanced(
        group,
        mats.cyl(0.22, 0.25, 0.42, 8),
        mats.solid('#DC2626', 0.48),
        [-2.8, -1.9, -0.35, 0.45, 2.2, 2.95].map((sx) => ({
          pos: [sx, 0.34, 1.35] as [number, number, number],
        })),
      );

      const sign = new THREE.Mesh(
        mats.box(5.6, 1.12, 0.22),
        mats.sign('plot_gerobak_v3', 'SENTRA KAKI LIMA', 'MARTABAK • SATE • ES DOGER', '#C83E3B', '#FFFFFF', '#FFD166'),
      );
      sign.position.set(0, 3.85, d / 2 - 0.8);
      register(sign);
      break;
    }

    case 'parkir': {
      // Parkiran & Pangkalan Ojol: Tarmac lot, bay striping, sculpted parked cars, green Ojol shelter + parked scooters, security booth & boom arm
      const lot = new THREE.Mesh(mats.box(w - 0.35, 0.2, d - 0.35), mats.solid('#3F4957', 0.88));
      lot.position.y = 0.11;
      lot.receiveShadow = true;
      register(lot);

      // Crisp Parking Bay Lines + Yellow Wheel-Stops
      addInstanced(
        group,
        mats.box(0.14, 0.02, 3.5),
        mats.matWhite,
        [-3.6, -1.1, 1.4, 3.8].map((lx) => ({ pos: [lx, 0.22, -1.6] as [number, number, number] })),
      );
      addInstanced(
        group,
        mats.box(1.6, 0.12, 0.18),
        mats.solid('#FACC15', 0.55),
        [-2.35, 0.15, 2.6].map((wx) => ({ pos: [wx, 0.26, -3.15] as [number, number, number] })),
      );

      // 2 Sculpted Parked Cars (body, cabin, tinted windshield, headlights, 4 wheels)
      const carPositions: [number, string][] = [
        [-2.35, '#E05344'],
        [0.15, '#2F7CF6'],
      ];
      const wheelSpecs: InstSpec[] = [];
      for (const [cx, col] of carPositions) {
        const carBody = new THREE.Mesh(mats.box(1.76, 0.62, 3.25), mats.solid(col, 0.36, 0.24));
        carBody.position.set(cx, 0.62, -1.6);
        carBody.castShadow = true;
        register(carBody);
        const cabin = new THREE.Mesh(mats.box(1.52, 0.54, 1.75), mats.solid(col, 0.34, 0.22));
        cabin.position.set(cx, 1.14, -1.75);
        const windshield = new THREE.Mesh(mats.box(1.56, 0.44, 1.62), mats.matTintedGlass);
        windshield.position.set(cx, 1.14, -1.75);
        const hl = new THREE.Mesh(mats.box(1.4, 0.14, 0.08), mats.matHeadlight);
        hl.position.set(cx, 0.68, 0.04);
        group.add(cabin, windshield, hl);
        for (const wx of [-0.88, 0.88]) {
          for (const wz of [-2.6, -0.6]) {
            wheelSpecs.push({ pos: [cx + wx, 0.38, wz], rotZ: Math.PI / 2 });
          }
        }
      }
      addInstanced(group, mats.cyl(0.28, 0.28, 0.18, 12), mats.matRubber, wheelSpecs);

      // Green Ojol Shelter Canopy + Support Poles + Wooden Bench + 2 Parked Ojol Scooters!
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
      // 2 Parked Mini Ojol Scooters
      addInstanced(group, mats.box(0.46, 0.52, 1.15), mats.solid('#16A34A', 0.35, 0.18), [
        { pos: [-3.2, 0.54, 2.35] },
        { pos: [-1.75, 0.54, 2.35] },
      ]);
      addInstanced(group, mats.box(0.42, 0.42, 0.44), mats.solid('#15803D', 0.4), [
        { pos: [-3.2, 0.96, 1.98] },
        { pos: [-1.75, 0.96, 1.98] },
      ]);

      // Security Gatehouse (Pos Jaga) with Pitched Roof, Glowing Window & Striped Boom Barrier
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
        mats.box(4.8, 1.15, 0.22),
        mats.sign('plot_parkir_v3', 'PARKIR RESMI', 'AMAN • POS OJOL KALIBARU', '#1E40AF', '#FFFFFF', '#FCD34D'),
      );
      sign.position.set(0, 3.35, 3.35);
      register(sign);
      break;
    }

    case 'pujasera': {
      // Pujasera & Panggung Live: Elevated timber deck, acoustic truss stage canopy, speakers, colorful parasols + bistro tables
      const deck = new THREE.Mesh(mats.box(w - 0.5, 0.32, d - 0.5), mats.matWood);
      deck.position.y = 0.2;
      deck.receiveShadow = true;
      register(deck);

      // Stage Platform + Overhead Steel Lighting Truss Arch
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

      // Speaker Stacks + Acoustic Mic Stand
      addInstanced(group, mats.box(0.74, 1.45, 0.68), mats.matRubber, [
        { pos: [-2.65, 1.65, -2.7] },
        { pos: [2.65, 1.65, -2.7] },
      ]);
      const micPole = new THREE.Mesh(mats.cyl(0.025, 0.025, 1.35, 6), mats.matChrome);
      micPole.position.set(0, 1.6, -2.35);
      group.add(micPole);

      const backdrop = new THREE.Mesh(
        mats.box(6.0, 2.75, 0.26),
        mats.sign('plot_pujasera_v3', 'PUJASERA LIVE', 'FOODCOURT & MUSIK AKUSTIK', '#7C2D12', '#FFFFFF', '#FBBF24'),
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
      // Bistro Tabletops + Poles + Colorful Parasols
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
      // Ruko Blok B (Grosir & Apotek 24 Jam): 2-story sculpted corner shophouse + pitched terracotta roof + glowing green cross + mullions
      const bldg = new THREE.Mesh(mats.box(w - 1.1, 6.2, d - 1.3), mats.solid('#F6F2E9', 0.76));
      bldg.position.y = 3.2;
      bldg.castShadow = true;
      bldg.receiveShadow = true;
      register(bldg);

      // Corner Pilasters + Teal Commercial Band + Pitched Terracotta Roof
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

      // Recessed Illuminated Storefront + Upper Windows + Glowing Green Pharmacy Cross!
      const glass = new THREE.Mesh(mats.box(w - 2.3, 2.25, 0.2), mats.matWindowGlow);
      glass.position.set(0, 1.4, fZ + 0.04);
      register(glass);
      addInstanced(group, mats.box(1.75, 1.35, 0.16), mats.matTintedGlass, [
        { pos: [-2.4, 4.9, fZ + 0.06] },
        { pos: [0, 4.9, fZ + 0.06] },
        { pos: [2.4, 4.9, fZ + 0.06] },
      ]);
      // Glowing Green Pharmacy Cross on right corner
      const crossMat = mats.solid('#16A34A', 0.3, 0.1);
      const crossV = new THREE.Mesh(mats.box(0.32, 1.05, 0.18), crossMat);
      crossV.position.set((w - 1.1) / 2 + 0.32, 4.45, fZ - 0.2);
      const crossH = new THREE.Mesh(mats.box(1.05, 0.32, 0.18), crossMat);
      crossH.position.set((w - 1.1) / 2 + 0.32, 4.45, fZ - 0.2);
      group.add(crossV, crossH);

      const sign = new THREE.Mesh(
        mats.box(7.8, 1.48, 0.26),
        mats.sign('plot_minimarket_v3', 'RUKO BLOK B', 'GROSIR & APOTEK 24 JAM', '#0F766E', '#FFFFFF', '#FDE047'),
      );
      sign.position.set(0, 3.55, fZ + 0.25);
      register(sign);
      break;
    }

    case 'dermaga': {
      // Kafe Dermaga: Timber boardwalk pier over pilings, waterfront railings + lanterns, Nusantara limasan coffee pavilion, riverfront tables
      basePad.visible = false;
      const pier = new THREE.Mesh(mats.box(w, 0.36, d), mats.matWood);
      pier.position.set(0, 0.34, 0.8);
      pier.castShadow = true;
      pier.receiveShadow = true;
      register(pier);

      // Timber Pilings into River + Safety Railing Posts + Waterfront Warm Lanterns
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

      // Nusantara Limasan Coffee Pavilion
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
      group.add(cabinGlass, roof);

      // Waterfront Bistro Tables + Parasol on East Pier Deck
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
        mats.box(5.2, 1.2, 0.22),
        mats.sign('plot_dermaga_v3', 'KAFE DERMAGA', 'KOPI TEPI KALIBARU', '#0E7490', '#FFFFFF', '#FDE68A'),
      );
      sign.position.set(2.3, 2.85, -0.35);
      register(sign);
      break;
    }

    case 'plasa': {
      // Plasa & Bioskop Rakyat: Art-Deco stepped crown, golden vertical pilasters, glowing atrium, bulb-lined marquee & grand roof sign
      const fZ = (d - 1.0) / 2;
      const mainBox = new THREE.Mesh(mats.box(w - 0.8, 8.0, d - 1.0), mats.solid('#223044', 0.58, 0.16));
      mainBox.position.y = 4.1;
      mainBox.castShadow = true;
      mainBox.receiveShadow = true;
      register(mainBox);

      // Art-Deco Stepped Upper Crown + Golden Vertical Pilasters
      const crown = new THREE.Mesh(mats.box(w - 3.6, 1.25, d - 2.4), mats.solid('#1A2636', 0.55, 0.2));
      crown.position.y = 8.65;
      group.add(crown);
      addInstanced(group, mats.box(0.32, 8.0, 0.34), mats.matGold, [
        { pos: [-(w - 1.2) / 2, 4.1, fZ + 0.06] },
        { pos: [-3.9, 4.1, fZ + 0.06] },
        { pos: [3.9, 4.1, fZ + 0.06] },
        { pos: [(w - 1.2) / 2, 4.1, fZ + 0.06] },
      ]);

      // Glazed Illuminated Atrium + Aluminum Mullions
      const atrium = new THREE.Mesh(mats.box(7.3, 5.6, 0.36), mats.matWindowGlow);
      atrium.position.set(0, 3.1, fZ + 0.08);
      register(atrium);
      addInstanced(group, mats.box(0.08, 5.6, 0.42), mats.matDarkMetal, [
        { pos: [-2.4, 3.1, fZ + 0.12] },
        { pos: [0, 3.1, fZ + 0.12] },
        { pos: [2.4, 3.1, fZ + 0.12] },
      ]);

      // Golden Cinema Marquee Canopy lined with Glowing Bulbs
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

      const sign = new THREE.Mesh(
        mats.box(9.8, 1.98, 0.32),
        mats.sign('plot_plasa_v3', 'PLASA & BIOSKOP', 'PUSAT HIBURAN KELUARGA', '#991B1B', '#FFFFFF', '#FBBF24', {
          emissive: '#7C2D12',
          emissiveIntensity: 0.38,
        }),
      );
      sign.position.set(0, 7.25, fZ + 0.25);
      register(sign);
      break;
    }

    case 'jembatan': {
      // Jembatan Emas Nusantara: Asphalt deck, raised pedestrian sidewalks + railings, cached twin golden arches, cross-struts, cables & lampposts!
      basePad.visible = false;
      const deck = new THREE.Mesh(mats.box(w - 0.3, 0.5, d + 1.5), mats.solid('#475569', 0.84));
      deck.position.set(0, 0.58, 0);
      deck.castShadow = true;
      deck.receiveShadow = true;
      register(deck);

      // Raised Pedestrian Sidewalks & Safety Rails
      addInstanced(group, mats.box(0.85, 0.2, d + 1.4), mats.matSidewalk, [
        { pos: [-w / 2 + 0.65, 0.9, 0] },
        { pos: [w / 2 - 0.65, 0.9, 0] },
      ]);

      // Twin Golden Suspension Arches (using CACHED torus from MaterialLibrary — zero leaks!)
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

      // Overhead Transverse Golden Arch Bracing Struts
      addInstanced(group, mats.cyl(0.11, 0.11, w - 1.1, 8), mats.matGold, [
        { pos: [0, 5.45, 0], rotZ: Math.PI / 2 },
        { pos: [0, 4.95, -2.1], rotZ: Math.PI / 2 },
        { pos: [0, 4.95, 2.1], rotZ: Math.PI / 2 },
      ]);

      // Vertical White Suspender Cables + Warm Bridge Lampposts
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
      break;
    }
  }
}
