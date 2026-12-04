import * as THREE from 'three';
import type { ActiveDramaEvent, Interactive3DPick } from '../../game/types';
import type { AvatarDynamicObstacleBox } from '../avatar/types';
import {
  attachCarriedProp,
  type ArticulatedHumanRig,
  type HumanAnimator,
  type HumanAnimState,
  type HumanRigLibrary,
} from '../humanRig';
import { disposeGroupChildren, type MaterialLibrary } from '../materials';
import { getSurfaceHeight, SPATIAL } from '../world/SpatialLayout';

type DramaStageSlot = 'east_grosir' | 'west_plaza' | 'west_outer';

interface StageSlotSpec {
  id: DramaStageSlot;
  x: number;
  z: number;
  secondaryOffsetX: number;
  secondaryOffsetZ: number;
  walkOutDir: number;
  facingShopRotY: number;
}

/**
 * Exclusive, non-overlapping courtyard drama stages — guaranteed >= 1.05m clear of:
 * - All 6 Ruko customer queue slots (`x in [-4.8, +4.85], z = 4.62..4.82`)
 * - Warkop & Bakso outdoor dining tables/stools/benches
 * - All Story NPCs (`pak_harjo`, `bu_rt`, `mbak_rara`, `bang_tigor`)
 * - Ornamental planters (`±8.6, 4.65`), shade trees (`±10.0, 4.2`), and sidewalk walkers (`z = 5.95`)
 */
const DRAMA_SLOTS: Record<DramaStageSlot, StageSlotSpec> = {
  east_grosir: {
    id: 'east_grosir',
    x: 6.45,
    z: 4.76,
    secondaryOffsetX: 0.92,
    secondaryOffsetZ: -0.06,
    walkOutDir: 1,
    facingShopRotY: -Math.PI * 0.78,
  },
  west_plaza: {
    id: 'west_plaza',
    x: -6.85,
    z: 4.8,
    secondaryOffsetX: 0.95,
    secondaryOffsetZ: 0.1,
    walkOutDir: -1,
    facingShopRotY: Math.PI * 0.85,
  },
  west_outer: {
    id: 'west_outer',
    x: -11.95,
    z: 4.55,
    secondaryOffsetX: -0.95,
    secondaryOffsetZ: 0.1,
    walkOutDir: -1,
    facingShopRotY: Math.PI * 0.65,
  },
};

interface StagedActor {
  rig: ArticulatedHumanRig;
  animator: HumanAnimator;
  homePos: THREE.Vector3;
  homeRotY: number;
  activeAnim: HumanAnimState;
  walkOutDir: number; // -1 west, +1 east
}

interface StagedDramaScene {
  uid: string;
  defId: string;
  title: string;
  slotId: DramaStageSlot;
  root: THREE.Group;
  markerGroup: THREE.Group;
  hitbox: THREE.Mesh;
  actors: StagedActor[];
  blinkerMats: THREE.MeshStandardMaterial[];
  phase: 'active' | 'celebrating' | 'departing';
  phaseTimer: number;
  anchorPos: THREE.Vector3;
}

/**
 * Live 3D Drama Warga Staging System (Stage 3 Overhaul).
 * Physically stages ALL 6 `DRAMA_EVENTS` right in front of the player's shop or curbside bay
 * with articulated 3D citizens, props (ring-light tripod, grosir truck & cartons, PLN cone,
 * festival bunting), clickable 3D `!` markers (`kind: 'drama'`), and clean walk-off animations
 * the instant the player resolves the drama!
 */
export class DramaStagingSystem {
  public readonly group = new THREE.Group();
  private mats: MaterialLibrary;
  private humanLib: HumanRigLibrary;

  private staged = new Map<string, StagedDramaScene>();
  private pickables: THREE.Object3D[] = [];
  private previewDefId: string | null = null;
  private currentPropertyStage = 0;

  private sharedHitboxMat: THREE.MeshBasicMaterial;
  private sharedMarkerRedMat: THREE.MeshStandardMaterial;
  private sharedMarkerGoldMat: THREE.MeshStandardMaterial;
  private sharedRingMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene, mats: MaterialLibrary, humanLib: HumanRigLibrary) {
    this.mats = mats;
    this.humanLib = humanLib;
    this.group.name = 'live_drama_staging';
    scene.add(this.group);

    this.sharedHitboxMat = new THREE.MeshBasicMaterial({ visible: false });
    this.sharedHitboxMat.userData.shared = true;

    this.sharedMarkerRedMat = new THREE.MeshStandardMaterial({
      color: '#EF4444',
      emissive: new THREE.Color('#DC2626'),
      emissiveIntensity: 0.72,
      roughness: 0.25,
    });
    this.sharedMarkerRedMat.userData.shared = true;

    this.sharedMarkerGoldMat = new THREE.MeshStandardMaterial({
      color: '#FDE047',
      emissive: new THREE.Color('#F59E0B'),
      emissiveIntensity: 0.85,
      roughness: 0.22,
    });
    this.sharedMarkerGoldMat.userData.shared = true;

    this.sharedRingMat = new THREE.MeshBasicMaterial({
      color: '#F59E0B',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    this.sharedRingMat.userData.shared = true;
  }

  public getPickables(): THREE.Object3D[] {
    return this.pickables;
  }

  public collectActiveRigs(out: ArticulatedHumanRig[]) {
    for (const st of this.staged.values()) {
      for (const a of st.actors) {
        if (a.rig.group.visible) out.push(a.rig);
      }
    }
  }

  public isPowerOutageActive(): boolean {
    for (const s of this.staged.values()) {
      if (s.defId === 'pln_padam' && s.phase === 'active') return true;
    }
    return false;
  }

  public getActiveDramaDefIds(): string[] {
    const ids: string[] = [];
    for (const s of this.staged.values()) {
      if (s.phase === 'active') ids.push(s.defId);
    }
    return ids;
  }

  public isGrosirTruckParked(): boolean {
    for (const s of this.staged.values()) {
      if (s.defId === 'supplier_cuci_gudang' && s.phase === 'active') return true;
    }
    return false;
  }

  public getNearestActiveDrama(
    pos: THREE.Vector3,
    maxRadius: number,
  ): { uid: string; defId: string; label: string; position: THREE.Vector3 } | null {
    let bestDist = maxRadius;
    let best: StagedDramaScene | null = null;
    for (const s of this.staged.values()) {
      if (s.phase !== 'active') continue;
      const d = Math.hypot(pos.x - s.anchorPos.x, pos.z - s.anchorPos.z);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    if (!best) return null;
    return {
      uid: best.uid,
      defId: best.defId,
      label: best.title,
      position: best.anchorPos,
    };
  }

  public collectActorObstacleBoxes(out: AvatarDynamicObstacleBox[], startIdx: number): number {
    let idx = startIdx;
    for (const st of this.staged.values()) {
      if (st.phase !== 'active') continue;
      for (let i = 0; i < st.actors.length; i++) {
        const a = st.actors[i];
        if (!a.rig.group.visible) continue;
        const p = a.rig.group.position;
        const slot = out[idx];
        if (slot) {
          slot.id = `drama_${st.defId}_${i}`;
          slot.kind = 'npc';
          slot.minX = p.x - 0.3;
          slot.maxX = p.x + 0.3;
          slot.minZ = p.z - 0.3;
          slot.maxZ = p.z + 0.3;
          slot.maxY = 1.75;
          slot.speed = 0;
        }
        idx++;
        if (idx >= out.length) return idx;
      }
    }
    return idx;
  }

  /**
   * Dev/QA helper: deterministically stages any drama defId immediately without mutating gameplay save.
   */
  public previewDrama(defId: string | null, propertyStage = this.currentPropertyStage) {
    this.currentPropertyStage = propertyStage;
    this.previewDefId = defId;
    // Immediately clear previous preview if changed
    for (const [uid, st] of this.staged.entries()) {
      if (uid.startsWith('qa_preview_')) {
        this.teardownScene(uid, st);
      }
    }
    if (defId) {
      const mockEv: ActiveDramaEvent = {
        uid: `qa_preview_${defId}`,
        defId,
        title: `Preview Drama: ${defId}`,
        sender: 'Distrik Kalibaru',
        emoji: '🎭',
        body: 'Preview Drama Warga',
        choices: [],
        dayCreated: 1,
        resolved: false,
      };
      this.spawnDramaScene(mockEv);
      this.rebuildPickables();
    }
  }

  private allocateSlot(defId: string): StageSlotSpec | null {
    const usedSlots = new Set<DramaStageSlot>();
    for (const st of this.staged.values()) {
      usedSlots.add(st.slotId);
    }
    const preferredOrder: DramaStageSlot[] =
      defId === 'supplier_cuci_gudang'
        ? ['east_grosir', 'west_plaza', 'west_outer']
        : ['west_plaza', 'east_grosir', 'west_outer'];
    for (const slotId of preferredOrder) {
      if (!usedSlots.has(slotId)) {
        return DRAMA_SLOTS[slotId];
      }
    }
    return null;
  }

  public sync(
    activeEvents: ActiveDramaEvent[],
    dt: number,
    elapsed: number,
    propertyStage = this.currentPropertyStage,
  ) {
    const stageChanged = propertyStage !== this.currentPropertyStage;
    this.currentPropertyStage = propertyStage;
    const clampedDt = Math.min(dt, 0.08);
    const unresolved = activeEvents.filter((e) => !e.resolved);

    // Combine real active dramas + optional QA preview drama
    const wantedUids = new Set<string>(unresolved.map((e) => e.uid));
    if (this.previewDefId) {
      wantedUids.add(`qa_preview_${this.previewDefId}`);
    }

    let pickablesDirty = false;

    // 1. Spawn any newly active unresolved dramas (limit 2 simultaneous, unique defId, exclusive slot!)
    let activeCount = 0;
    const activeDefIds = new Set<string>();
    for (const s of this.staged.values()) {
      if (s.phase === 'active') {
        activeCount++;
        activeDefIds.add(s.defId);
      }
    }
    for (const ev of unresolved) {
      if (this.staged.has(ev.uid)) continue;
      if (activeDefIds.has(ev.defId)) continue;
      if (activeCount >= 2) break;
      if (this.spawnDramaScene(ev)) {
        activeCount++;
        activeDefIds.add(ev.defId);
        pickablesDirty = true;
      }
    }

    // Re-ground existing active actors cleanly if property stage upgraded while drama is on stage
    if (stageChanged) {
      for (const st of this.staged.values()) {
        for (const a of st.actors) {
          const gy = getSurfaceHeight(a.rig.group.position.x, a.rig.group.position.z, propertyStage);
          a.rig.group.position.y = gy;
          a.homePos.y = gy;
        }
      }
    }

    // 2. Transition resolved dramas cleanly to celebrate -> walk away -> dispose!
    for (const [uid, st] of this.staged.entries()) {
      if (st.phase === 'active' && !wantedUids.has(uid)) {
        st.phase = 'celebrating';
        st.phaseTimer = 0.85;
        st.markerGroup.visible = false;
        st.hitbox.visible = false;
        for (const a of st.actors) {
          a.animator.setState('drama_celebrate', 0.22);
        }
        pickablesDirty = true;
      }
    }

    // 3. Animate all active & departing dramas
    const toRemove: [string, StagedDramaScene][] = [];
    for (const [uid, st] of this.staged.entries()) {
      // Animate floating `!` alert marker
      if (st.phase === 'active') {
        st.markerGroup.position.y = st.anchorPos.y + 2.22 + Math.sin(elapsed * 5.2) * 0.14;
        st.markerGroup.rotation.y = elapsed * 2.1;
      }

      // Blink hazard / recording LEDs
      if (st.blinkerMats.length > 0) {
        const blink = Math.sin(elapsed * 8.0) > 0 ? 1.45 : 0.15;
        for (const bm of st.blinkerMats) {
          bm.emissiveIntensity = blink;
        }
      }

      if (st.phase === 'celebrating') {
        st.phaseTimer -= clampedDt;
        if (st.phaseTimer <= 0) {
          st.phase = 'departing';
          st.phaseTimer = 2.4;
          for (const a of st.actors) {
            a.animator.setState('walk', 0.25);
            a.rig.group.rotation.y = a.walkOutDir > 0 ? Math.PI / 2 : -Math.PI / 2;
          }
        }
      } else if (st.phase === 'departing') {
        st.phaseTimer -= clampedDt;
        for (const a of st.actors) {
          a.rig.group.position.x += a.walkOutDir * 1.45 * clampedDt;
          // Gently steer out toward sidewalk clear of stalls & stay grounded
          a.rig.group.position.z = THREE.MathUtils.lerp(a.rig.group.position.z, SPATIAL.northSidewalkZ, clampedDt * 1.4);
          a.rig.group.position.y = getSurfaceHeight(
            a.rig.group.position.x,
            a.rig.group.position.z,
            this.currentPropertyStage,
          );
        }
        if (st.phaseTimer <= 0) {
          toRemove.push([uid, st]);
        }
      }

      for (const a of st.actors) {
        a.animator.update(clampedDt);
      }
    }

    if (toRemove.length > 0) {
      for (const [uid, st] of toRemove) {
        this.teardownScene(uid, st);
      }
      pickablesDirty = true;
    }

    if (pickablesDirty) {
      this.rebuildPickables();
    }
  }

  private rebuildPickables() {
    this.pickables.length = 0;
    for (const st of this.staged.values()) {
      if (st.phase === 'active') {
        this.pickables.push(st.hitbox);
      }
    }
  }

  private teardownScene(uid: string, st: StagedDramaScene) {
    for (const a of st.actors) {
      a.animator.dispose();
    }
    for (const bm of st.blinkerMats) {
      bm.dispose();
    }
    disposeGroupChildren(st.root);
    this.group.remove(st.root);
    this.staged.delete(uid);
  }

  private buildExclamationMarker(): THREE.Group {
    const mg = new THREE.Group();
    const badge = new THREE.Mesh(this.mats.cyl(0.32, 0.32, 0.08, 16), this.sharedMarkerRedMat);
    badge.rotation.x = Math.PI / 2;
    const bar = new THREE.Mesh(this.mats.box(0.085, 0.28, 0.11), this.sharedMarkerGoldMat);
    bar.position.y = 0.07;
    const dot = new THREE.Mesh(this.mats.box(0.085, 0.085, 0.11), this.sharedMarkerGoldMat);
    dot.position.y = -0.14;
    mg.add(badge, bar, dot);
    return mg;
  }

  private spawnDramaScene(ev: ActiveDramaEvent): boolean {
    const slot = this.allocateSlot(ev.defId);
    if (!slot) return false;

    const root = new THREE.Group();
    root.name = `drama_${ev.defId}`;
    const actors: StagedActor[] = [];
    const blinkerMats: THREE.MeshStandardMaterial[] = [];

    const groundAt = (x: number, z: number) => getSurfaceHeight(x, z, this.currentPropertyStage);

    const addActor = (
      x: number,
      z: number,
      rotY: number,
      anim: HumanAnimState,
      appearance: Parameters<HumanRigLibrary['buildHumanRig']>[0],
      prop: Parameters<typeof attachCarriedProp>[1] = null,
      walkOutDir = slot.walkOutDir,
    ) => {
      const y = groundAt(x, z);
      const rig = this.humanLib.buildHumanRig(appearance, this.mats);
      rig.group.position.set(x, y, z);
      rig.group.rotation.y = rotY;
      if (prop) attachCarriedProp(rig, prop, this.mats);
      const animator = this.humanLib.createAnimator(rig, anim, actors.length * 0.45);
      root.add(rig.group);
      actors.push({
        rig,
        animator,
        homePos: new THREE.Vector3(x, y, z),
        homeRotY: rotY,
        activeAnim: anim,
        walkOutDir,
      });
    };

    const px = slot.x;
    const pz = slot.z;
    const sx = slot.x + slot.secondaryOffsetX;
    const sz = slot.z + slot.secondaryOffsetZ;
    const anchorPos = new THREE.Vector3(px, groundAt(px, pz), pz);

    if (ev.defId === 'preman_pungli') {
      // Bang Tigor confronting the shop + nervous sidekick on exclusive slot
      addActor(
        px,
        pz,
        slot.facingShopRotY,
        'drama_argue',
        {
          shirtColor: '#1F2937',
          pantsColor: '#111827',
          skinColor: '#CE966F',
          headwear: 'cap',
          headwearColor: '#111827',
          hasShades: true,
        },
        null,
        slot.walkOutDir,
      );
      addActor(
        sx,
        sz,
        slot.facingShopRotY * 1.05,
        'idle',
        {
          shirtColor: '#7F1D1D',
          pantsColor: '#1E293B',
          skinColor: '#DFAC86',
          headwear: 'short',
          headwearColor: '#18181B',
        },
        null,
        slot.walkOutDir,
      );
    } else if (ev.defId === 'food_vlogger') {
      // Nex Kuliner Food Vlogger holding camera + glowing tripod ring-light aimed at the shop!
      addActor(
        px,
        pz,
        slot.facingShopRotY,
        'drama_film',
        {
          shirtColor: '#E11D48',
          pantsColor: '#1E293B',
          skinColor: '#F1C7A5',
          headwear: 'cap',
          headwearColor: '#F8FAFC',
          hasGlasses: true,
        },
        'camera',
        slot.walkOutDir,
      );

      // Tripod + Illuminated Ring-Light facing shop (-Z) cleanly separated at secondary offset
      const tripodZ = pz - 0.18;
      const tripod = new THREE.Group();
      tripod.position.set(sx, groundAt(sx, tripodZ), tripodZ);
      const pole = new THREE.Mesh(this.mats.cyl(0.022, 0.028, 1.48, 8), this.mats.matDarkMetal);
      pole.position.y = 0.74;
      tripod.add(pole);
      for (let leg = 0; leg < 3; leg++) {
        const ang = (leg * Math.PI * 2) / 3;
        const lMesh = new THREE.Mesh(this.mats.cyl(0.015, 0.015, 0.72, 6), this.mats.matDarkMetal);
        lMesh.position.set(Math.cos(ang) * 0.22, 0.28, Math.sin(ang) * 0.22);
        lMesh.rotation.z = Math.cos(ang) * 0.45;
        lMesh.rotation.x = -Math.sin(ang) * 0.45;
        tripod.add(lMesh);
      }
      const ringLightMat = new THREE.MeshStandardMaterial({
        color: '#FFFBEB',
        emissive: new THREE.Color('#FEF08A'),
        emissiveIntensity: 1.5,
        roughness: 0.2,
      });
      blinkerMats.push(ringLightMat);
      const ringLight = new THREE.Mesh(this.mats.torus(0.22, 0.028, 8, 18), ringLightMat);
      ringLight.position.y = 1.66;
      ringLight.rotation.y = 0.22;
      const phone = new THREE.Mesh(this.mats.box(0.08, 0.15, 0.02), this.mats.matDarkMetal);
      phone.position.set(0, 1.66, 0.01);
      phone.rotation.y = 0.22;
      tripod.add(ringLight, phone);
      root.add(tripod);
    } else if (ev.defId === 'supplier_cuci_gudang') {
      // Grosir Box Truck cleanly parked in Grosir Loading Bay + Agent with supply cartons (zero Bu RT overlap!)
      addActor(
        px,
        pz,
        slot.facingShopRotY,
        'handover',
        {
          shirtColor: '#D97706',
          pantsColor: '#334155',
          skinColor: '#DFAC86',
          headwear: 'cap',
          headwearColor: '#92400E',
        },
        'box',
        slot.walkOutDir,
      );

      // Stacked wholesale cardboard cartons grounded cleanly beside agent (100% off sidewalk & planter!)
      const cartonY = groundAt(sx, sz);
      const cartonMat = this.mats.solid('#C68B59', 0.85);
      const c1 = new THREE.Mesh(this.mats.box(0.56, 0.44, 0.46), cartonMat);
      c1.position.set(sx, cartonY + 0.22, sz);
      c1.castShadow = true;
      const c2 = new THREE.Mesh(this.mats.box(0.48, 0.38, 0.42), this.mats.solid('#B47B48', 0.85));
      c2.position.set(sx + 0.02, cartonY + 0.63, sz);
      c2.rotation.y = 0.14;
      c2.castShadow = true;
      root.add(c1, c2);

      // Grosir Pickup Truck parked neatly on painted BONGKAR MUAT asphalt bay!
      const truck = new THREE.Group();
      truck.position.set(SPATIAL.grosirBayX, SPATIAL.roadSurfaceY, SPATIAL.grosirBayZ);
      const cab = new THREE.Mesh(this.mats.box(1.38, 1.38, 1.48), this.mats.solid('#F59E0B', 0.3, 0.24));
      cab.position.set(1.02, 1.12, 0);
      cab.castShadow = true;
      const win = new THREE.Mesh(this.mats.box(0.14, 0.56, 1.32), this.mats.matTintedGlass);
      win.position.set(1.72, 1.36, 0);
      win.rotation.z = 0.14;
      const boxCargo = new THREE.Mesh(this.mats.box(2.1, 1.48, 1.54), this.mats.matWhite);
      boxCargo.position.set(-0.74, 1.24, 0);
      boxCargo.castShadow = true;
      const stripe = new THREE.Mesh(this.mats.box(2.14, 0.24, 1.56), this.mats.solid('#D97706', 0.45));
      stripe.position.set(-0.74, 1.16, 0);
      const hazardMat = new THREE.MeshStandardMaterial({
        color: '#FBBF24',
        emissive: new THREE.Color('#F59E0B'),
        emissiveIntensity: 1.2,
        roughness: 0.2,
      });
      blinkerMats.push(hazardMat);
      const hazF = new THREE.Mesh(this.mats.box(0.08, 0.14, 1.28), hazardMat);
      hazF.position.set(1.73, 0.72, 0);
      const hazR = new THREE.Mesh(this.mats.box(0.08, 0.14, 1.34), hazardMat);
      hazR.position.set(-1.81, 0.68, 0);
      truck.add(cab, win, boxCargo, stripe, hazF, hazR);
      for (const [wx, wz] of [
        [-1.08, -0.72],
        [1.06, -0.72],
        [-1.08, 0.72],
        [1.06, 0.72],
      ]) {
        const w = new THREE.Mesh(this.mats.cyl(0.3, 0.3, 0.22, 12), this.mats.matRubber);
        w.rotation.x = Math.PI / 2;
        w.position.set(wx, 0.3, wz);
        truck.add(w);
      }
      root.add(truck);
    } else if (ev.defId === 'emak_arisan') {
      // Bu Sari (Bu RT) + Ibu Arisan chatting excitedly on exclusive slot (zero queue/table clipping!)
      addActor(
        px,
        pz,
        slot.facingShopRotY,
        'drama_argue',
        {
          shirtColor: '#047857',
          pantsColor: '#1E293B',
          skinColor: '#ECC09E',
          headwear: 'hijab',
          headwearColor: '#065F46',
          hasShoulderBag: true,
        },
        'clipboard',
        slot.walkOutDir,
      );
      addActor(
        sx,
        sz,
        slot.facingShopRotY * 0.86,
        'chat_listen',
        {
          shirtColor: '#BE185D',
          pantsColor: '#334155',
          skinColor: '#F1C7A5',
          headwear: 'hijab',
          headwearColor: '#9D174D',
          hasShoulderBag: true,
        },
        'bag',
        slot.walkOutDir,
      );
    } else if (ev.defId === 'pln_padam') {
      // PLN Technician inspecting electrical box with flashing amber safety cone on exclusive slot!
      addActor(
        px,
        pz,
        slot.facingShopRotY,
        'serve_cook',
        {
          shirtColor: '#EA580C',
          pantsColor: '#1E293B',
          skinColor: '#DFAC86',
          headwear: 'cap',
          headwearColor: '#FACC15',
        },
        'clipboard',
        slot.walkOutDir,
      );

      const boxX = sx;
      const boxZ = pz - 0.24;
      const boxY = groundAt(boxX, boxZ);
      const coneX = px + slot.secondaryOffsetX * 0.56;
      const coneZ = pz + 0.26;
      const coneY = groundAt(coneX, coneZ);

      const cone = new THREE.Mesh(this.mats.cone(0.22, 0.56, 10), this.mats.solid('#F97316', 0.5));
      cone.position.set(coneX, coneY + 0.28, coneZ);
      const coneStripe = new THREE.Mesh(this.mats.cyl(0.11, 0.15, 0.12, 10), this.mats.matWhite);
      coneStripe.position.set(coneX, coneY + 0.32, coneZ);
      const box = new THREE.Mesh(this.mats.box(0.55, 1.05, 0.42), this.mats.solid('#64748B', 0.65, 0.25));
      box.position.set(boxX, boxY + 0.52, boxZ);
      box.castShadow = true;
      const sparkMat = new THREE.MeshStandardMaterial({
        color: '#38BDF8',
        emissive: new THREE.Color('#38BDF8'),
        emissiveIntensity: 1.4,
        roughness: 0.2,
      });
      blinkerMats.push(sparkMat);
      const spark = new THREE.Mesh(this.mats.sphere(0.08, 8, 6), sparkMat);
      spark.position.set(boxX, boxY + 0.86, boxZ + 0.23);
      root.add(cone, coneStripe, box, spark);
    } else {
      // festival_jalan — Bazar Kuliner Car Free Day Kalibaru (festive bunting pennants + Karang Taruna!)
      addActor(
        px,
        pz,
        slot.facingShopRotY,
        'drama_celebrate',
        {
          shirtColor: '#DB2777',
          pantsColor: '#1E293B',
          skinColor: '#F2C9A8',
          headwear: 'bun',
          headwearColor: '#2E2320',
        },
        null,
        slot.walkOutDir,
      );
      addActor(
        sx,
        sz,
        slot.facingShopRotY * 1.05,
        'drama_celebrate',
        {
          shirtColor: '#0284C7',
          pantsColor: '#334155',
          skinColor: '#ECC09E',
          headwear: 'cap',
          headwearColor: '#FACC15',
        },
        null,
        slot.walkOutDir,
      );

      // Overhead festive triangular pennants strung across plaza edge (high at y = 3.9m, zero obstruction!)
      const flagColors = ['#EF4444', '#F59E0B', '#10B981', '#3B82F6', '#EC4899'];
      for (const poleX of [-7.6, 7.6]) {
        const poleY = groundAt(poleX, 5.05);
        const pole = new THREE.Mesh(this.mats.cyl(0.045, 0.055, 4.0, 8), this.mats.matDarkMetal);
        pole.position.set(poleX, poleY + 2.0, 5.05);
        root.add(pole);
      }
      for (let f = 0; f < 13; f++) {
        const t = f / 12;
        const fx = -7.2 + t * 14.4;
        const sag = Math.sin(t * Math.PI) * 0.45;
        const pennant = new THREE.Mesh(
          this.mats.cone(0.18, 0.36, 3),
          this.mats.solid(flagColors[f % flagColors.length], 0.6),
        );
        pennant.rotation.x = Math.PI;
        pennant.position.set(fx, SPATIAL.plazaSurfaceY + 3.85 - sag, 5.05);
        root.add(pennant);
      }
    }

    // Floating `!` Drama Marker + Clickable Hitbox (zero oversized ground ring!)
    const markerGroup = this.buildExclamationMarker();
    markerGroup.position.set(anchorPos.x, anchorPos.y + 2.22, anchorPos.z);
    root.add(markerGroup);

    const hitbox = new THREE.Mesh(this.mats.cyl(1.05, 1.05, 2.8, 10), this.sharedHitboxMat);
    hitbox.position.set(anchorPos.x, anchorPos.y + 1.4, anchorPos.z);
    hitbox.userData.pick = {
      kind: 'drama',
      id: ev.uid,
      label: `${ev.emoji} ${ev.title}`,
      sublabel: 'KLIK untuk tangani Drama Warga Distrik Kalibaru!',
    } satisfies Interactive3DPick;
    root.add(hitbox);

    this.group.add(root);
    this.staged.set(ev.uid, {
      uid: ev.uid,
      defId: ev.defId,
      title: `${ev.emoji} ${ev.title}`,
      slotId: slot.id,
      root,
      markerGroup,
      hitbox,
      actors,
      blinkerMats,
      phase: 'active',
      phaseTimer: 0,
      anchorPos,
    });
    return true;
  }

  public dispose() {
    for (const [uid, st] of Array.from(this.staged.entries())) {
      this.teardownScene(uid, st);
    }
    this.pickables.length = 0;
    this.sharedHitboxMat.dispose();
    this.sharedMarkerRedMat.dispose();
    this.sharedMarkerGoldMat.dispose();
    this.sharedRingMat.dispose();
    this.group.parent?.remove(this.group);
  }
}
