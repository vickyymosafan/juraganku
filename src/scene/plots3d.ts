import * as THREE from 'three';
import { LAND_PLOTS } from '../game/catalog';
import type { GameState, Interactive3DPick, LandPlotDef } from '../game/types';
import { formatRp } from '../ui/format';
import { addInstanced, disposeGroupChildren, type InstSpec, type MaterialLibrary } from './materials';

export function rebuildPlots3D(
  root: THREE.Group,
  state: GameState,
  mats: MaterialLibrary,
  pickables: THREE.Object3D[],
  prevOwnedPlots: Set<string>,
  animateNew: boolean,
  popAnimations: { obj: THREE.Object3D; progress: number }[],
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
    } else {
      buildOwnedPlotStructure(pGroup, plot, mats, pick, pickables);
      if (animateNew && !prevOwnedPlots.has(plot.id)) {
        pGroup.scale.set(0.05, 0.05, 0.05);
        popAnimations.push({ obj: pGroup, progress: 0 });
      }
    }

    plotAnchors.set(plot.id, new THREE.Vector3(px, 2.5, pz));
    root.add(pGroup);
  }

  addInstanced(root, mats.box(0.2, 0.92, 0.2), mats.matWoodDark, stakeSpecs, { castShadow: true });
  addInstanced(root, mats.cyl(0.11, 0.12, 1.75, 8), mats.matWoodDark, legSpecs, { castShadow: true });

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

  const pad = new THREE.Mesh(
    mats.box(w, 0.14, d),
    mats.solid(isBridge ? '#3B6A82' : '#94BD72', 0.92),
  );
  pad.position.y = isBridge ? -0.14 : 0.07;
  pad.receiveShadow = true;
  pad.userData.pick = pick;
  pickables.push(pad);
  group.add(pad);

  if (!isBridge) {
    const hw = w / 2 - 0.35;
    const hd = d / 2 - 0.35;
    for (const [cx, cz] of [
      [-hw, -hd],
      [hw, -hd],
      [-hw, hd],
      [hw, hd],
    ]) {
      outStakes.push({ pos: [px + cx, py + 0.46, pz + cz] });
    }
  } else {
    addInstanced(group, mats.box(w * 0.86, 0.72, 1.45), mats.matStoneWall, [
      { pos: [0, 0.25, -d / 2 + 0.85] },
      { pos: [0, 0.25, d / 2 - 0.85] },
    ]);
  }

  const lockedText = lockedChapter ? `BAB ${plot.minChapter}` : undefined;
  const boardFrame = new THREE.Mesh(mats.box(4.65, 2.38, 0.18), mats.matWoodDark);
  boardFrame.position.set(0, 2.25, 0);
  boardFrame.rotation.y = 0.28;
  boardFrame.castShadow = true;

  const board = new THREE.Mesh(
    mats.box(4.45, 2.2, 0.24),
    mats.forSaleSign(plot.name, formatRp(plot.cost, true), lockedText),
  );
  board.position.set(0, 2.25, 0);
  board.rotation.y = 0.28;
  board.castShadow = true;
  board.userData.pick = pick;
  pickables.push(board);
  group.add(boardFrame, board);

  for (const lx of [-1.45, 1.45]) {
    outLegs.push({ pos: [px + lx * Math.cos(0.28), py + 0.88, pz - lx * Math.sin(0.28)] });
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
      const tentRoof = new THREE.Mesh(mats.box(w - 1.1, 0.22, d - 1.5), mats.awning('#DC4E3D', '#FFF6E5'));
      tentRoof.position.set(0, 3.15, 0);
      tentRoof.castShadow = true;
      register(tentRoof);

      addInstanced(group, mats.cyl(0.09, 0.11, 3.1, 8), mats.matDarkMetal, [
        { pos: [-3.5, 1.55, -2.9] },
        { pos: [3.5, 1.55, -2.9] },
        { pos: [-3.5, 1.55, 2.9] },
        { pos: [3.5, 1.55, 2.9] },
      ]);

      const cartColors = ['#E8A838', '#36996E', '#D94F4F'];
      addInstanced(
        group,
        mats.box(2.1, 1.22, 1.15),
        mats.solid('#FFFFFF', 0.65),
        [0, 1, 2].map((i) => ({ pos: [-2.5 + i * 2.5, 0.8, -0.4] as [number, number, number], color: cartColors[i] })),
        { castShadow: true, pick, pickables },
      );
      addInstanced(
        group,
        mats.box(1.85, 0.58, 0.92),
        mats.matWindowGlow,
        [0, 1, 2].map((i) => ({ pos: [-2.5 + i * 2.5, 1.68, -0.4] as [number, number, number] })),
      );

      const sign = new THREE.Mesh(
        mats.box(5.4, 1.1, 0.22),
        mats.sign('plot_gerobak_v2', 'SENTRA KAKI LIMA', 'MARTABAK • SATE • ES DOGER', '#C83E3B', '#FFFFFF', '#FFD166'),
      );
      sign.position.set(0, 3.72, d / 2 - 0.8);
      register(sign);
      break;
    }

    case 'parkir': {
      const lot = new THREE.Mesh(mats.box(w - 0.4, 0.2, d - 0.4), mats.solid('#475569', 0.88));
      lot.position.y = 0.11;
      lot.receiveShadow = true;
      register(lot);

      addInstanced(
        group,
        mats.box(0.14, 0.02, 3.4),
        mats.matWhite,
        [-1, 0, 1].map((i) => ({ pos: [i * 2.5, 0.22, -1.5] as [number, number, number] })),
      );
      addInstanced(
        group,
        mats.box(1.78, 0.84, 3.15),
        mats.solid('#FFFFFF', 0.42, 0.15),
        [
          { pos: [-2.4, 0.66, -1.6], color: '#E65C4F' },
          { pos: [0.7, 0.66, -1.6], color: '#3A86FF' },
        ],
        { castShadow: true, pick, pickables },
      );
      addInstanced(group, mats.box(1.48, 0.6, 1.62), mats.matGlassClear, [
        { pos: [-2.4, 1.32, -1.7] },
        { pos: [0.7, 1.32, -1.7] },
      ]);

      // Shelter Ojol Hijau + Pos Jaga
      const shelter = new THREE.Mesh(mats.box(3.4, 0.16, 2.1), mats.awning('#16A34A', '#FFFFFF'));
      shelter.position.set(-2.5, 2.35, 2.2);
      shelter.castShadow = true;
      const booth = new THREE.Mesh(mats.box(1.85, 2.35, 1.85), mats.solid('#1F5C4A', 0.65));
      booth.position.set(3.2, 1.32, 2.2);
      booth.castShadow = true;
      const gate = new THREE.Mesh(mats.box(4.2, 0.14, 0.14), mats.solid('#F59E0B', 0.5));
      gate.position.set(0.3, 1.05, 3.3);
      register(booth);
      group.add(shelter, gate);

      const sign = new THREE.Mesh(
        mats.box(4.8, 1.15, 0.22),
        mats.sign('plot_parkir_v2', 'PARKIR RESMI', 'AMAN • POS OJOL KALIBARU', '#1E40AF', '#FFFFFF', '#FCD34D'),
      );
      sign.position.set(0, 3.2, 3.3);
      register(sign);
      break;
    }

    case 'pujasera': {
      const deck = new THREE.Mesh(mats.box(w - 0.6, 0.3, d - 0.6), mats.matWood);
      deck.position.y = 0.18;
      deck.receiveShadow = true;
      register(deck);

      const stage = new THREE.Mesh(mats.box(6.0, 0.72, 2.9), mats.matDarkMetal);
      stage.position.set(0, 0.56, -2.85);
      stage.castShadow = true;
      register(stage);

      // Stage Speaker Stacks & Warm Overhead Bulbs
      addInstanced(group, mats.box(0.7, 1.35, 0.65), mats.matDarkMetal, [
        { pos: [-2.6, 1.55, -2.7] },
        { pos: [2.6, 1.55, -2.7] },
      ]);
      const backdrop = new THREE.Mesh(
        mats.box(5.8, 2.7, 0.26),
        mats.sign('plot_pujasera_v2', 'PUJASERA LIVE', 'FOODCOURT & MUSIK AKUSTIK', '#7C2D12', '#FFFFFF', '#FBBF24'),
      );
      backdrop.position.set(0, 2.28, -4.1);
      register(backdrop);

      const umbColors = ['#E76F51', '#2A9D8F', '#E9C46A', '#457B9D'];
      const umbPos: [number, number][] = [
        [-3.3, 0.8],
        [0, 1.4],
        [3.3, 0.8],
        [-2.8, 3.1],
      ];
      addInstanced(
        group,
        mats.cyl(0.08, 0.08, 2.45, 6),
        mats.matWhite,
        umbPos.map(([ux, uz]) => ({ pos: [ux, 1.45, uz] as [number, number, number] })),
      );
      addInstanced(
        group,
        mats.cone(1.6, 0.78, 8),
        mats.solid('#FFFFFF', 0.7),
        umbPos.map(([ux, uz], i) => ({ pos: [ux, 2.8, uz] as [number, number, number], color: umbColors[i] })),
        { castShadow: true, pick, pickables },
      );
      break;
    }

    case 'minimarket': {
      const bldg = new THREE.Mesh(mats.box(w - 1.2, 6.0, d - 1.4), mats.solid('#F6F2E9', 0.76));
      bldg.position.y = 3.1;
      bldg.castShadow = true;
      bldg.receiveShadow = true;
      register(bldg);

      const stripe = new THREE.Mesh(mats.box(w - 0.95, 0.92, d - 1.15), mats.solid('#0F766E', 0.65));
      stripe.position.y = 3.45;
      const roofCap = new THREE.Mesh(mats.box(w - 0.8, 0.35, d - 1.0), mats.matTerracotta);
      roofCap.position.y = 6.22;
      group.add(stripe, roofCap);

      const glass = new THREE.Mesh(mats.box(w - 2.6, 2.2, 0.22), mats.matWindowGlow);
      glass.position.set(0, 1.35, (d - 1.4) / 2 + 0.05);
      register(glass);

      const sign = new THREE.Mesh(
        mats.box(7.4, 1.45, 0.26),
        mats.sign('plot_minimarket_v2', 'RUKO BLOK B', 'GROSIR & APOTEK 24 JAM', '#0F766E', '#FFFFFF', '#FDE047'),
      );
      sign.position.set(0, 5.2, (d - 1.4) / 2 + 0.16);
      register(sign);
      break;
    }

    case 'dermaga': {
      basePad.visible = false;
      const pier = new THREE.Mesh(mats.box(w, 0.36, d), mats.matWood);
      pier.position.set(0, 0.32, 0.8);
      pier.castShadow = true;
      pier.receiveShadow = true;
      register(pier);

      // Timber Pilings into River
      addInstanced(group, mats.cyl(0.16, 0.18, 1.6, 8), mats.matWoodDark, [
        { pos: [-w / 2 + 0.6, -0.45, 2.8] },
        { pos: [0, -0.45, 2.8] },
        { pos: [w / 2 - 0.6, -0.45, 2.8] },
      ]);

      const cabin = new THREE.Mesh(mats.box(4.8, 3.0, 3.1), mats.solid('#FAF0DC', 0.78));
      cabin.position.set(-2.2, 1.95, 0.2);
      cabin.castShadow = true;
      register(cabin);

      const roof = new THREE.Mesh(mats.cone(3.85, 1.5, 4), mats.matTerracotta);
      roof.rotation.y = Math.PI / 4;
      roof.position.set(-2.2, 4.15, 0.2);
      roof.castShadow = true;
      group.add(roof);

      const sign = new THREE.Mesh(
        mats.box(5.2, 1.2, 0.22),
        mats.sign('plot_dermaga_v2', 'KAFE DERMAGA', 'KOPI TEPI KALIBARU', '#0E7490', '#FFFFFF', '#FDE68A'),
      );
      sign.position.set(2.3, 2.5, 0.25);
      register(sign);
      break;
    }

    case 'plasa': {
      const mainBox = new THREE.Mesh(mats.box(w - 0.8, 7.8, d - 1.0), mats.solid('#263448', 0.62, 0.12));
      mainBox.position.y = 4.0;
      mainBox.castShadow = true;
      mainBox.receiveShadow = true;
      register(mainBox);

      const atrium = new THREE.Mesh(mats.box(7.2, 5.4, 0.42), mats.matWindowGlow);
      atrium.position.set(0, 3.0, (d - 1.0) / 2 + 0.1);
      register(atrium);

      const marquee = new THREE.Mesh(mats.box(10.0, 0.78, 2.0), mats.matGold);
      marquee.position.set(0, 5.05, (d - 1.0) / 2 + 0.95);
      marquee.castShadow = true;
      group.add(marquee);

      const sign = new THREE.Mesh(
        mats.box(9.6, 1.95, 0.32),
        mats.sign('plot_plasa_v2', 'PLASA & BIOSKOP', 'PUSAT HIBURAN KELUARGA', '#991B1B', '#FFFFFF', '#FBBF24', {
          emissive: '#7C2D12',
          emissiveIntensity: 0.35,
        }),
      );
      sign.position.set(0, 7.05, (d - 1.0) / 2 + 0.25);
      register(sign);
      break;
    }

    case 'jembatan': {
      basePad.visible = false;
      const deck = new THREE.Mesh(mats.box(w - 0.4, 0.48, d + 1.4), mats.solid('#475569', 0.82));
      deck.position.set(0, 0.58, 0);
      deck.castShadow = true;
      deck.receiveShadow = true;
      register(deck);

      // Twin Golden Suspension Arches + Vertical Cable Suspenders!
      const archGeo = new THREE.TorusGeometry(4.9, 0.34, 10, 24, Math.PI);
      archGeo.userData.shared = true;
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

      const cableSpecs: InstSpec[] = [];
      for (const sideX of [-w / 2 + 0.55, w / 2 - 0.55]) {
        for (const zOff of [-3.2, -1.6, 0, 1.6, 3.2]) {
          const archY = Math.sqrt(Math.max(0.2, 4.9 * 4.9 - zOff * zOff));
          cableSpecs.push({
            pos: [sideX, 0.62 + archY / 2, zOff],
            scale: [1, archY, 1],
          });
        }
      }
      addInstanced(group, mats.cyl(0.04, 0.04, 1, 6), mats.matWhite, cableSpecs);
      break;
    }
  }
}
