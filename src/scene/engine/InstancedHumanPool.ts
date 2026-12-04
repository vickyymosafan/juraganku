import * as THREE from 'three';
import type { ArticulatedHumanRig, HeadwearKind, HumanRigLibrary } from '../humanRig';

const HEADWEAR_KINDS: HeadwearKind[] = ['short', 'hijab', 'ponytail', 'peci', 'cap', 'bun'];

export const PED_COUNT = 12;
export const PED_HALF_COUNT = PED_COUNT / 2;
export const PED_LIMB_COUNT = PED_COUNT * 2;

export interface PedestrianMatrixSlices {
  torso: Float32Array;
  pelvis: Float32Array;
  head: Float32Array;
  hairShort: Float32Array;
  hairHijab: Float32Array;
  upperArm: Float32Array;
  forearm: Float32Array;
  thigh: Float32Array;
  shin: Float32Array;
  shoe: Float32Array;
}

export interface PedestrianPalettes {
  skin: readonly string[];
  hair: readonly string[];
  hijab: readonly string[];
  shirt: readonly string[];
  pants: readonly string[];
}

function isVisibleInScene(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

function hashStr(h: number, s: string): number {
  let out = h;
  for (let i = 0; i < s.length; i++) {
    out = Math.imul(out ^ s.charCodeAt(i), 16777619);
  }
  return out | 0;
}

/**
 * Unified Instanced Human Renderer combining BOTH:
 * - 12 WASM-driven sidewalk & crosswalk pedestrians (`[0..11]`), copied zero-allocation from WASM slices
 * - Up to 44 AnimationMixer-driven articulated characters (Si Juragan, active customer queue,
 *   hired crew, seated diners, ambient citizens, story NPCs, and Live 3D Drama actors)
 * into a single 11–14 draw-call InstancedMesh batch!
 */
export class InstancedHumanPool {
  public readonly group = new THREE.Group();

  private readonly maxActors: number;
  private readonly torsoInst: THREE.InstancedMesh;
  private readonly pelvisInst: THREE.InstancedMesh;
  private readonly headInst: THREE.InstancedMesh;
  private readonly faceInst: THREE.InstancedMesh;
  private readonly upperArmInst: THREE.InstancedMesh;
  private readonly forearmInst: THREE.InstancedMesh;
  private readonly thighInst: THREE.InstancedMesh;
  private readonly shinInst: THREE.InstancedMesh;
  private readonly shoeInst: THREE.InstancedMesh;
  private readonly hairInsts: Record<HeadwearKind, THREE.InstancedMesh>;

  private readonly cShirt = new THREE.Color();
  private readonly cPants = new THREE.Color();
  private readonly cSkin = new THREE.Color();
  private readonly cHair = new THREE.Color();

  private pedColorsInitialized = false;
  private pedPalettes: PedestrianPalettes | null = null;
  private lastColorHash = 0;
  private lastColorCount = -1;
  private lastHasPeds = false;
  private readonly visibleRigsScratch: ArticulatedHumanRig[] = [];
  private readonly hairCountsScratch: Record<HeadwearKind, number> = {
    short: 0,
    hijab: 0,
    ponytail: 0,
    peci: 0,
    cap: 0,
    bun: 0,
  };

  constructor(scene: THREE.Scene, lib: HumanRigLibrary, maxActors = 56) {
    this.maxActors = maxActors;
    this.group.name = 'instanced_human_actor_pool';
    scene.add(this.group);

    this.torsoInst = new THREE.InstancedMesh(lib.torsoGeo, lib.matInstShirt, maxActors);
    this.pelvisInst = new THREE.InstancedMesh(lib.pelvisGeo, lib.matInstPants, maxActors);
    this.headInst = new THREE.InstancedMesh(lib.headGeo, lib.matInstSkin, maxActors);
    this.faceInst = new THREE.InstancedMesh(lib.faceDetailsGeo, lib.matFaceDetails, maxActors);

    this.upperArmInst = new THREE.InstancedMesh(lib.upperArmGeo, lib.matInstShirt, maxActors * 2);
    this.forearmInst = new THREE.InstancedMesh(lib.forearmHandGeo, lib.matInstSkin, maxActors * 2);
    this.thighInst = new THREE.InstancedMesh(lib.thighGeo, lib.matInstPants, maxActors * 2);
    this.shinInst = new THREE.InstancedMesh(lib.shinGeo, lib.matInstPants, maxActors * 2);
    this.shoeInst = new THREE.InstancedMesh(lib.shoeGeo, lib.matShoe, maxActors * 2);

    this.hairInsts = {
      short: new THREE.InstancedMesh(lib.hairGeos.short, lib.matInstHair, maxActors),
      hijab: new THREE.InstancedMesh(lib.hairGeos.hijab, lib.matInstHair, maxActors),
      ponytail: new THREE.InstancedMesh(lib.hairGeos.ponytail, lib.matInstHair, maxActors),
      peci: new THREE.InstancedMesh(lib.hairGeos.peci, lib.matInstHair, maxActors),
      cap: new THREE.InstancedMesh(lib.hairGeos.cap, lib.matInstHair, maxActors),
      bun: new THREE.InstancedMesh(lib.hairGeos.bun, lib.matInstHair, maxActors),
    };

    const all: THREE.InstancedMesh[] = [
      this.torsoInst,
      this.pelvisInst,
      this.headInst,
      this.faceInst,
      this.upperArmInst,
      this.forearmInst,
      this.thighInst,
      this.shinInst,
      this.shoeInst,
      ...Object.values(this.hairInsts),
    ];

    // Pre-allocate instanceColor on color-tinted layers so shaders bind USE_INSTANCING_COLOR once
    const colored: THREE.InstancedMesh[] = [
      this.torsoInst,
      this.pelvisInst,
      this.headInst,
      this.upperArmInst,
      this.forearmInst,
      this.thighInst,
      this.shinInst,
      ...Object.values(this.hairInsts),
    ];
    const white = new THREE.Color('#FFFFFF');
    for (const m of colored) {
      m.setColorAt(0, white);
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }

    for (const m of all) {
      m.count = 0;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      this.group.add(m);
    }
  }

  public setPedestrianPalettes(palettes: PedestrianPalettes) {
    this.pedPalettes = palettes;
    this.pedColorsInitialized = false;
  }

  private ensurePedColors() {
    if (this.pedColorsInitialized || !this.pedPalettes) return;
    this.pedColorsInitialized = true;
    const pal = this.pedPalettes;
    for (let i = 0; i < PED_COUNT; i++) {
      this.cShirt.set(pal.shirt[i % pal.shirt.length]);
      this.cPants.set(pal.pants[i % pal.pants.length]);
      this.cSkin.set(pal.skin[i % pal.skin.length]);

      this.torsoInst.setColorAt(i, this.cShirt);
      this.pelvisInst.setColorAt(i, this.cPants);
      this.headInst.setColorAt(i, this.cSkin);

      this.upperArmInst.setColorAt(i * 2, this.cShirt);
      this.upperArmInst.setColorAt(i * 2 + 1, this.cShirt);
      this.forearmInst.setColorAt(i * 2, this.cSkin);
      this.forearmInst.setColorAt(i * 2 + 1, this.cSkin);
      this.thighInst.setColorAt(i * 2, this.cPants);
      this.thighInst.setColorAt(i * 2 + 1, this.cPants);
      this.shinInst.setColorAt(i * 2, this.cPants);
      this.shinInst.setColorAt(i * 2 + 1, this.cPants);

      if (i % 2 === 0) {
        this.cHair.set(pal.hair[(i >> 1) % pal.hair.length]);
        this.hairInsts.short.setColorAt(i >> 1, this.cHair);
      } else {
        this.cHair.set(pal.hijab[(i >> 1) % pal.hijab.length]);
        this.hairInsts.hijab.setColorAt(i >> 1, this.cHair);
      }
    }
  }

  public setShadowsEnabled(enabled: boolean) {
    this.torsoInst.castShadow = enabled;
    this.headInst.castShadow = enabled;
    this.upperArmInst.castShadow = enabled;
    this.thighInst.castShadow = enabled;
  }

  public syncCombined(pedSlices: PedestrianMatrixSlices | null, rigs: ArticulatedHumanRig[]) {
    let bodyCount = 0;
    let limbCount = 0;
    let legPairCount = 0;
    let pelvisCount = 0;

    const hairCounts = this.hairCountsScratch;
    hairCounts.short = 0;
    hairCounts.hijab = 0;
    hairCounts.ponytail = 0;
    hairCounts.peci = 0;
    hairCounts.cap = 0;
    hairCounts.bun = 0;

    const pedNeedColorUpload = pedSlices !== null && !this.pedColorsInitialized;
    if (pedSlices) {
      this.ensurePedColors();
      (this.torsoInst.instanceMatrix.array as Float32Array).set(pedSlices.torso, 0);
      (this.pelvisInst.instanceMatrix.array as Float32Array).set(pedSlices.pelvis, 0);
      (this.headInst.instanceMatrix.array as Float32Array).set(pedSlices.head, 0);
      (this.faceInst.instanceMatrix.array as Float32Array).set(pedSlices.head, 0);
      (this.hairInsts.short.instanceMatrix.array as Float32Array).set(pedSlices.hairShort, 0);
      (this.hairInsts.hijab.instanceMatrix.array as Float32Array).set(pedSlices.hairHijab, 0);
      (this.upperArmInst.instanceMatrix.array as Float32Array).set(pedSlices.upperArm, 0);
      (this.forearmInst.instanceMatrix.array as Float32Array).set(pedSlices.forearm, 0);
      (this.thighInst.instanceMatrix.array as Float32Array).set(pedSlices.thigh, 0);
      (this.shinInst.instanceMatrix.array as Float32Array).set(pedSlices.shin, 0);
      (this.shoeInst.instanceMatrix.array as Float32Array).set(pedSlices.shoe, 0);

      bodyCount = PED_COUNT;
      pelvisCount = PED_COUNT;
      limbCount = PED_LIMB_COUNT;
      legPairCount = PED_LIMB_COUNT;
      hairCounts.short = PED_HALF_COUNT;
      hairCounts.hijab = PED_HALF_COUNT;
    }

    const hasPeds = pedSlices !== null;
    let sigHash = hasPeds ? 2166136261 : 16777619;
    const maxRigs = this.maxActors - bodyCount;
    const limit = Math.min(rigs.length, maxRigs);
    const visibleRigs = this.visibleRigsScratch;
    visibleRigs.length = 0;
    for (let i = 0; i < limit; i++) {
      const rig = rigs[i];
      if (!isVisibleInScene(rig.group)) continue;
      visibleRigs.push(rig);
      const a = rig.appearance;
      sigHash = hashStr(sigHash, a.shirtColor);
      sigHash = hashStr(sigHash, a.pantsColor);
      sigHash = hashStr(sigHash, a.skinColor ?? '');
      sigHash = hashStr(sigHash, a.headwear ?? 'short');
      sigHash = hashStr(sigHash, a.headwearColor ?? '');
      sigHash = Math.imul(sigHash ^ (a.behindCounter ? 1 : 0), 16777619) | 0;
    }

    const sigChanged =
      sigHash !== this.lastColorHash ||
      visibleRigs.length !== this.lastColorCount ||
      hasPeds !== this.lastHasPeds;
    const updateColors = pedNeedColorUpload || sigChanged;
    if (sigChanged) {
      this.lastColorHash = sigHash;
      this.lastColorCount = visibleRigs.length;
      this.lastHasPeds = hasPeds;
      if (pedSlices && this.pedPalettes) {
        // Refresh ped colors cleanly in case headwear arrays overlapped
        this.pedColorsInitialized = false;
        this.ensurePedColors();
      }
    }

    for (let i = 0; i < visibleRigs.length; i++) {
      const rig = visibleRigs[i];
      rig.group.updateMatrixWorld(true);
      const opts = rig.appearance;

      this.torsoInst.setMatrixAt(bodyCount, rig.torsoGroup.matrixWorld);
      this.headInst.setMatrixAt(bodyCount, rig.headGroup.matrixWorld);
      this.faceInst.setMatrixAt(bodyCount, rig.headGroup.matrixWorld);

      const hw = opts.headwear ?? 'short';
      const hwSlot = hairCounts[hw]++;
      this.hairInsts[hw].setMatrixAt(hwSlot, rig.headGroup.matrixWorld);

      this.upperArmInst.setMatrixAt(limbCount, rig.leftShoulder.matrixWorld);
      this.upperArmInst.setMatrixAt(limbCount + 1, rig.rightShoulder.matrixWorld);
      this.forearmInst.setMatrixAt(limbCount, rig.leftElbow.matrixWorld);
      this.forearmInst.setMatrixAt(limbCount + 1, rig.rightElbow.matrixWorld);

      if (updateColors) {
        this.cShirt.set(opts.shirtColor);
        this.cSkin.set(opts.skinColor ?? '#E8BA96');
        this.cHair.set(hw === 'peci' ? '#FFFFFF' : opts.headwearColor ?? '#211D1E');

        this.torsoInst.setColorAt(bodyCount, this.cShirt);
        this.headInst.setColorAt(bodyCount, this.cSkin);
        this.hairInsts[hw].setColorAt(hwSlot, this.cHair);

        this.upperArmInst.setColorAt(limbCount, this.cShirt);
        this.upperArmInst.setColorAt(limbCount + 1, this.cShirt);
        this.forearmInst.setColorAt(limbCount, this.cSkin);
        this.forearmInst.setColorAt(limbCount + 1, this.cSkin);
      }

      if (!opts.behindCounter) {
        this.pelvisInst.setMatrixAt(pelvisCount, rig.pelvisAnchor.matrixWorld);
        this.thighInst.setMatrixAt(legPairCount, rig.leftHip.matrixWorld);
        this.thighInst.setMatrixAt(legPairCount + 1, rig.rightHip.matrixWorld);
        this.shinInst.setMatrixAt(legPairCount, rig.leftKnee.matrixWorld);
        this.shinInst.setMatrixAt(legPairCount + 1, rig.rightKnee.matrixWorld);
        this.shoeInst.setMatrixAt(legPairCount, rig.leftAnkleAnchor.matrixWorld);
        this.shoeInst.setMatrixAt(legPairCount + 1, rig.rightAnkleAnchor.matrixWorld);

        if (updateColors) {
          this.cPants.set(opts.pantsColor);
          this.pelvisInst.setColorAt(pelvisCount, this.cPants);
          this.thighInst.setColorAt(legPairCount, this.cPants);
          this.thighInst.setColorAt(legPairCount + 1, this.cPants);
          this.shinInst.setColorAt(legPairCount, this.cPants);
          this.shinInst.setColorAt(legPairCount + 1, this.cPants);
        }

        pelvisCount++;
        legPairCount += 2;
      }

      bodyCount++;
      limbCount += 2;
    }

    this.torsoInst.count = bodyCount;
    this.headInst.count = bodyCount;
    this.faceInst.count = bodyCount;
    this.upperArmInst.count = limbCount;
    this.forearmInst.count = limbCount;
    this.pelvisInst.count = pelvisCount;
    this.thighInst.count = legPairCount;
    this.shinInst.count = legPairCount;
    this.shoeInst.count = legPairCount;

    if (bodyCount > 0) {
      this.torsoInst.instanceMatrix.needsUpdate = true;
      this.headInst.instanceMatrix.needsUpdate = true;
      this.faceInst.instanceMatrix.needsUpdate = true;
      this.upperArmInst.instanceMatrix.needsUpdate = true;
      this.forearmInst.instanceMatrix.needsUpdate = true;
      if (updateColors) {
        if (this.torsoInst.instanceColor) this.torsoInst.instanceColor.needsUpdate = true;
        if (this.headInst.instanceColor) this.headInst.instanceColor.needsUpdate = true;
        if (this.upperArmInst.instanceColor) this.upperArmInst.instanceColor.needsUpdate = true;
        if (this.forearmInst.instanceColor) this.forearmInst.instanceColor.needsUpdate = true;
      }
    }

    if (pelvisCount > 0) {
      this.pelvisInst.instanceMatrix.needsUpdate = true;
      this.thighInst.instanceMatrix.needsUpdate = true;
      this.shinInst.instanceMatrix.needsUpdate = true;
      this.shoeInst.instanceMatrix.needsUpdate = true;
      if (updateColors) {
        if (this.pelvisInst.instanceColor) this.pelvisInst.instanceColor.needsUpdate = true;
        if (this.thighInst.instanceColor) this.thighInst.instanceColor.needsUpdate = true;
        if (this.shinInst.instanceColor) this.shinInst.instanceColor.needsUpdate = true;
      }
    }

    for (const hw of HEADWEAR_KINDS) {
      const m = this.hairInsts[hw];
      m.count = hairCounts[hw];
      if (m.count > 0) {
        m.instanceMatrix.needsUpdate = true;
        if (updateColors && m.instanceColor) m.instanceColor.needsUpdate = true;
      }
    }
  }

  public dispose() {
    for (const child of this.group.children) {
      if (child instanceof THREE.InstancedMesh) child.dispose();
    }
    this.group.clear();
    this.group.parent?.remove(this.group);
  }
}
