import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MaterialLibrary } from './materials';

export type HeadwearKind = 'short' | 'hijab' | 'ponytail' | 'peci' | 'cap' | 'bun';

export interface HumanAppearance {
  shirtColor: string;
  pantsColor: string;
  skinColor?: string;
  shoeColor?: string;
  headwear?: HeadwearKind;
  headwearColor?: string;
  hasApron?: boolean;
  hasBackpack?: boolean;
  hasGlasses?: boolean;
  hasShades?: boolean;
  hasMustache?: boolean;
  hasClipboard?: boolean;
  hasBatikVest?: boolean;
  behindCounter?: boolean;
}

export interface ArticulatedHumanRig {
  group: THREE.Group;
  bodyRoot: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
}

export interface WalkPose {
  pelvisY: number;
  torsoTwistY: number;
  torsoTiltZ: number;
  torsoPitchX: number;
  lHipX: number;
  lKneeX: number;
  rHipX: number;
  rKneeX: number;
  lShoulderX: number;
  lElbowX: number;
  rShoulderX: number;
  rElbowX: number;
}

/**
 * Computes calm, realistic human biomechanical walking kinematics:
 * - Zero hopping/jumping (gentle 1.5cm pelvic mid-stance rise via cosine wave)
 * - Speed-locked stride (calm ~20° hip swing, NOT running kicks)
 * - Natural backward knee flexion during swing phase, extended on heel-strike
 * - Counter-phase arm swing with relaxed slight elbow flexion & subtle torso counter-twist
 */
export function computeWalkPose(phase: number, blend: number, out: WalkPose): WalkPose {
  const b = Math.max(0, Math.min(1, blend));
  const s = Math.sin(phase);

  out.pelvisY = -Math.cos(phase * 2) * 0.015 * b;
  out.torsoTwistY = s * 0.055 * b;
  out.torsoTiltZ = s * 0.018 * b;
  out.torsoPitchX = 0.032 * b;

  // Legs: facing +Z -> negative rotX swings forward, positive rotX swings backward (knee flexes >= 0)
  out.lHipX = -s * 0.34 * b;
  out.lKneeX = (0.04 + Math.max(0, Math.cos(phase + 0.55)) * 0.5) * b;

  out.rHipX = s * 0.34 * b;
  out.rKneeX = (0.04 + Math.max(0, -Math.cos(phase + 0.55)) * 0.5) * b;

  // Arms: counter-phase to legs with relaxed forward elbow bend (rotX <= 0)
  out.lShoulderX = s * 0.25 * b;
  out.lElbowX = (-0.1 - Math.max(0, -s) * 0.22) * b;

  out.rShoulderX = -s * 0.25 * b;
  out.rElbowX = (-0.1 - Math.max(0, s) * 0.22) * b;

  return out;
}

/**
 * Applies a WalkPose onto an ArticulatedHumanRig (plus optional subtle idle breathing when standing still).
 */
export function applyWalkPoseToRig(rig: ArticulatedHumanRig, pose: WalkPose, elapsed: number, idleSeed = 0) {
  const breath = Math.sin(elapsed * 2.1 + idleSeed) * 0.008;
  rig.bodyRoot.position.y = pose.pelvisY;
  rig.torsoGroup.rotation.set(pose.torsoPitchX, pose.torsoTwistY, pose.torsoTiltZ);
  rig.headGroup.rotation.y = -pose.torsoTwistY * 0.65;
  rig.torsoGroup.position.y = 0.87 + breath;

  rig.leftHip.rotation.x = pose.lHipX;
  rig.leftKnee.rotation.x = pose.lKneeX;
  rig.rightHip.rotation.x = pose.rHipX;
  rig.rightKnee.rotation.x = pose.rKneeX;

  rig.leftShoulder.rotation.x = pose.lShoulderX;
  rig.leftElbow.rotation.x = pose.lElbowX;
  rig.rightShoulder.rotation.x = pose.rShoulderX;
  rig.rightElbow.rotation.x = pose.rElbowX;
}

/**
 * Helper adhering to Three.js BufferGeometryUtils.mergeGeometries schema rules:
 * normalizes every part to non-indexed { position, normal, color } before merging & disposes temp inputs.
 */
function buildMergedColoredGeo(
  parts: { geo: THREE.BufferGeometry; color: string }[],
): THREE.BufferGeometry {
  const prepared: THREE.BufferGeometry[] = [];
  const c = new THREE.Color();

  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    // Strip UV/tangent attributes so all geometries share identical attribute schema
    for (const attrName of Object.keys(g.attributes)) {
      if (attrName !== 'position' && attrName !== 'normal') {
        g.deleteAttribute(attrName);
      }
    }
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }
    const count = g.attributes.position.count;
    const colors = new Float32Array(count * 3);
    c.set(part.color);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    prepared.push(g);
    part.geo.dispose();
  }

  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) {
    throw new Error('Gagal menggabungkan geometri karakter manusia.');
  }
  merged.userData.shared = true;
  return merged;
}

/**
 * Shared Anatomical Human Geometry & Material Library.
 * Pre-bakes realistic ~1.74m human proportions once at startup via BufferGeometryUtils.mergeGeometries,
 * keeping GPU geometry count tiny and enabling both individual articulated rigs AND 10-draw-call instanced crowds.
 */
export class HumanRigLibrary {
  public readonly torsoGeo: THREE.BufferGeometry;
  public readonly pelvisGeo: THREE.BufferGeometry;
  public readonly headGeo: THREE.BufferGeometry;
  public readonly faceDetailsGeo: THREE.BufferGeometry;
  public readonly upperArmGeo: THREE.BufferGeometry;
  public readonly forearmHandGeo: THREE.BufferGeometry;
  public readonly thighGeo: THREE.BufferGeometry;
  public readonly shinGeo: THREE.BufferGeometry;
  public readonly shoeGeo: THREE.BufferGeometry;

  public readonly hairGeos: Record<HeadwearKind, THREE.BufferGeometry>;

  public readonly matFaceDetails: THREE.MeshStandardMaterial;
  public readonly matShoe: THREE.MeshStandardMaterial;
  public readonly matInstShirt: THREE.MeshStandardMaterial;
  public readonly matInstPants: THREE.MeshStandardMaterial;
  public readonly matInstSkin: THREE.MeshStandardMaterial;
  public readonly matInstHair: THREE.MeshStandardMaterial;

  private ownedGeos: THREE.BufferGeometry[] = [];
  private ownedMats: THREE.Material[] = [];
  private vcMatCache = new Map<string, THREE.MeshStandardMaterial>();

  constructor() {
    // 1. Contoured Anatomical Torso (origin at waist y = 0, extending up to neck base y = 0.56)
    const chest = new THREE.CylinderGeometry(0.172, 0.134, 0.48, 12);
    chest.scale(1.14, 1, 0.67);
    chest.translate(0, 0.27, 0);

    const shoulders = new THREE.CapsuleGeometry(0.072, 0.33, 4, 8);
    shoulders.rotateZ(Math.PI / 2);
    shoulders.scale(1, 0.88, 0.88);
    shoulders.translate(0, 0.49, 0);

    const collar = new THREE.CylinderGeometry(0.072, 0.095, 0.065, 10);
    collar.translate(0, 0.54, 0.005);

    this.torsoGeo = buildMergedColoredGeo([
      { geo: chest, color: '#FFFFFF' },
      { geo: shoulders, color: '#FFFFFF' },
      { geo: collar, color: '#F1F5F9' },
    ]);

    // 2. Pelvis / Hips with subtle dark belt band (origin at hip joint y = 0)
    const hips = new THREE.CylinderGeometry(0.138, 0.144, 0.17, 12);
    hips.scale(1.1, 1, 0.7);
    hips.translate(0, 0.02, 0);

    const belt = new THREE.CylinderGeometry(0.142, 0.142, 0.036, 12);
    belt.scale(1.11, 1, 0.72);
    belt.translate(0, 0.095, 0);

    this.pelvisGeo = buildMergedColoredGeo([
      { geo: hips, color: '#FFFFFF' },
      { geo: belt, color: '#334155' },
    ]);

    // 3. Sculpted Realistic Oval Head + Jawline + Neck + Ears + Nose (origin at base of neck y = 0)
    const neck = new THREE.CylinderGeometry(0.052, 0.06, 0.1, 10);
    neck.translate(0, 0.04, 0);

    const cranium = new THREE.SphereGeometry(0.105, 14, 10);
    cranium.scale(0.92, 1.12, 1.02);
    cranium.translate(0, 0.185, 0.004);

    const jaw = new THREE.SphereGeometry(0.072, 10, 8);
    jaw.scale(0.92, 0.88, 0.94);
    jaw.translate(0, 0.125, 0.026);

    const earL = new THREE.SphereGeometry(0.022, 6, 6);
    earL.scale(0.55, 1.15, 0.8);
    earL.translate(-0.096, 0.17, 0.0);

    const earR = new THREE.SphereGeometry(0.022, 6, 6);
    earR.scale(0.55, 1.15, 0.8);
    earR.translate(0.096, 0.17, 0.0);

    const nose = new THREE.ConeGeometry(0.015, 0.034, 6);
    nose.rotateX(Math.PI * 0.42);
    nose.translate(0, 0.165, 0.108);

    this.headGeo = buildMergedColoredGeo([
      { geo: neck, color: '#FFFFFF' },
      { geo: cranium, color: '#FFFFFF' },
      { geo: jaw, color: '#FFFFFF' },
      { geo: earL, color: '#F5E5DA' },
      { geo: earR, color: '#F5E5DA' },
      { geo: nose, color: '#FAF0E8' },
    ]);

    // 4. Crisp Facial Features (Sclera, Dark Irises, Brows & Subtle Neutral Smile — origin at base of neck y = 0)
    const scleraL = new THREE.SphereGeometry(0.015, 6, 6);
    scleraL.scale(1.15, 0.75, 0.55);
    scleraL.translate(-0.036, 0.186, 0.097);

    const scleraR = new THREE.SphereGeometry(0.015, 6, 6);
    scleraR.scale(1.15, 0.75, 0.55);
    scleraR.translate(0.036, 0.186, 0.097);

    const irisL = new THREE.SphereGeometry(0.009, 6, 6);
    irisL.translate(-0.036, 0.186, 0.103);

    const irisR = new THREE.SphereGeometry(0.009, 6, 6);
    irisR.translate(0.036, 0.186, 0.103);

    const browL = new THREE.BoxGeometry(0.034, 0.007, 0.009);
    browL.rotateZ(0.08);
    browL.translate(-0.036, 0.207, 0.1);

    const browR = new THREE.BoxGeometry(0.034, 0.007, 0.009);
    browR.rotateZ(-0.08);
    browR.translate(0.036, 0.207, 0.1);

    const mouth = new THREE.BoxGeometry(0.032, 0.007, 0.008);
    mouth.translate(0, 0.132, 0.092);

    this.faceDetailsGeo = buildMergedColoredGeo([
      { geo: scleraL, color: '#F8FAFC' },
      { geo: scleraR, color: '#F8FAFC' },
      { geo: irisL, color: '#18181B' },
      { geo: irisR, color: '#18181B' },
      { geo: browL, color: '#27201E' },
      { geo: browR, color: '#27201E' },
      { geo: mouth, color: '#A15A52' },
    ]);

    // 5. Upper Arm with seamless shoulder & elbow caps (origin at shoulder pivot y = 0, down to elbow y = -0.27)
    const shoulderCap = new THREE.SphereGeometry(0.053, 8, 6);
    const uArm = new THREE.CylinderGeometry(0.052, 0.043, 0.27, 9);
    uArm.translate(0, -0.135, 0);
    const elbowCap = new THREE.SphereGeometry(0.043, 8, 6);
    elbowCap.translate(0, -0.27, 0);
    this.upperArmGeo = buildMergedColoredGeo([
      { geo: shoulderCap, color: '#FFFFFF' },
      { geo: uArm, color: '#FFFFFF' },
      { geo: elbowCap, color: '#FFFFFF' },
    ]);

    // 6. Forearm + Sculpted Hand (origin at elbow pivot y = 0, extending down to fingertips y = -0.34)
    const fArm = new THREE.CylinderGeometry(0.041, 0.031, 0.25, 8);
    fArm.translate(0, -0.125, 0);
    const palm = new THREE.BoxGeometry(0.042, 0.082, 0.068);
    palm.translate(0, -0.285, 0.008);
    const thumb = new THREE.CapsuleGeometry(0.011, 0.025, 3, 5);
    thumb.rotateX(0.45);
    thumb.translate(0, -0.268, 0.045);
    this.forearmHandGeo = buildMergedColoredGeo([
      { geo: fArm, color: '#FFFFFF' },
      { geo: palm, color: '#FFFFFF' },
      { geo: thumb, color: '#FFFFFF' },
    ]);

    // 7. Upper Leg / Thigh with seamless hip & knee caps (origin at hip pivot y = 0, down to knee y = -0.40)
    const hipCap = new THREE.SphereGeometry(0.08, 8, 6);
    const thigh = new THREE.CylinderGeometry(0.08, 0.062, 0.4, 10);
    thigh.translate(0, -0.2, 0);
    const kneeCap = new THREE.SphereGeometry(0.061, 8, 6);
    kneeCap.translate(0, -0.4, 0);
    this.thighGeo = buildMergedColoredGeo([
      { geo: hipCap, color: '#FFFFFF' },
      { geo: thigh, color: '#FFFFFF' },
      { geo: kneeCap, color: '#FFFFFF' },
    ]);

    // 8. Lower Leg / Calf (origin at knee pivot y = 0, extending down to ankle y = -0.37)
    const calf = new THREE.CylinderGeometry(0.06, 0.043, 0.37, 10);
    calf.translate(0, -0.185, 0);
    this.shinGeo = buildMergedColoredGeo([{ geo: calf, color: '#FFFFFF' }]);

    // 9. Sculpted Sneaker with Contrasting White Midsole (origin at ankle y = 0 -> sole bottom at y = -0.08)
    const upper = new THREE.BoxGeometry(0.098, 0.056, 0.215);
    upper.translate(0, -0.024, 0.052);
    const toeCap = new THREE.SphereGeometry(0.048, 8, 6);
    toeCap.scale(1.0, 0.58, 1.05);
    toeCap.translate(0, -0.032, 0.145);
    const sole = new THREE.BoxGeometry(0.104, 0.026, 0.235);
    sole.translate(0, -0.065, 0.055);
    this.shoeGeo = buildMergedColoredGeo([
      { geo: upper, color: '#27313F' },
      { geo: toeCap, color: '#27313F' },
      { geo: sole, color: '#F8FAFC' },
    ]);

    // 10. Sculpted Indonesian Hairstyles & Headwear (origin at base of neck y = 0; forehead/face cleanly unobstructed)
    const makeShortHair = () => {
      const top = new THREE.SphereGeometry(0.111, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
      top.scale(0.95, 1.07, 1.04);
      top.rotateX(-0.22);
      top.translate(0, 0.205, -0.008);
      const back = new THREE.SphereGeometry(0.104, 12, 8);
      back.scale(0.96, 1.04, 0.84);
      back.translate(0, 0.186, -0.032);
      return buildMergedColoredGeo([
        { geo: top, color: '#FFFFFF' },
        { geo: back, color: '#FFFFFF' },
      ]);
    };

    const makeHijab = () => {
      // Positioned slightly behind the facial plane (+0.081 max Z) so eyes, brows, nose & mouth stay 100% framed
      const wrap = new THREE.SphereGeometry(0.122, 12, 10);
      wrap.scale(0.96, 1.12, 0.96);
      wrap.translate(0, 0.194, -0.036);
      const neckDrape = new THREE.CylinderGeometry(0.084, 0.155, 0.19, 12);
      neckDrape.scale(1.06, 1, 0.8);
      neckDrape.translate(0, 0.025, -0.012);
      return buildMergedColoredGeo([
        { geo: wrap, color: '#FFFFFF' },
        { geo: neckDrape, color: '#FFFFFF' },
      ]);
    };

    const makeBun = () => {
      const base = makeShortHair();
      const bun = new THREE.SphereGeometry(0.056, 9, 7);
      bun.translate(0, 0.232, -0.125);
      return buildMergedColoredGeo([
        { geo: base, color: '#FFFFFF' },
        { geo: bun, color: '#FFFFFF' },
      ]);
    };

    const makePonytail = () => {
      const base = makeShortHair();
      const tail = new THREE.CapsuleGeometry(0.035, 0.15, 4, 7);
      tail.rotateX(0.32);
      tail.translate(0, 0.132, -0.14);
      return buildMergedColoredGeo([
        { geo: base, color: '#FFFFFF' },
        { geo: tail, color: '#FFFFFF' },
      ]);
    };

    const makePeci = () => {
      const hair = makeShortHair();
      const peci = new THREE.CylinderGeometry(0.1, 0.106, 0.102, 12);
      peci.scale(0.94, 1, 1.14);
      peci.translate(0, 0.296, -0.006);
      return buildMergedColoredGeo([
        { geo: hair, color: '#272324' },
        { geo: peci, color: '#141417' },
      ]);
    };

    const makeCap = () => {
      const crown = new THREE.SphereGeometry(0.113, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.48);
      crown.scale(0.96, 1.04, 1.05);
      crown.rotateX(-0.14);
      crown.translate(0, 0.21, -0.006);
      const brim = new THREE.BoxGeometry(0.172, 0.018, 0.14);
      brim.rotateX(0.1);
      brim.translate(0, 0.236, 0.122);
      return buildMergedColoredGeo([
        { geo: crown, color: '#FFFFFF' },
        { geo: brim, color: '#FFFFFF' },
      ]);
    };

    this.hairGeos = {
      short: makeShortHair(),
      hijab: makeHijab(),
      bun: makeBun(),
      ponytail: makePonytail(),
      peci: makePeci(),
      cap: makeCap(),
    };

    this.ownedGeos.push(
      this.torsoGeo,
      this.pelvisGeo,
      this.headGeo,
      this.faceDetailsGeo,
      this.upperArmGeo,
      this.forearmHandGeo,
      this.thighGeo,
      this.shinGeo,
      this.shoeGeo,
      ...Object.values(this.hairGeos),
    );

    // Shared materials (vertexColors enabled so merged highlights/soles/faces render cleanly)
    const regMat = (m: THREE.MeshStandardMaterial) => {
      m.userData.shared = true;
      this.ownedMats.push(m);
      return m;
    };
    this.matFaceDetails = regMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.05 }));
    this.matShoe = regMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.05 }));
    this.matInstShirt = regMat(new THREE.MeshStandardMaterial({ color: '#FFFFFF', vertexColors: true, roughness: 0.76, metalness: 0.03 }));
    this.matInstPants = regMat(new THREE.MeshStandardMaterial({ color: '#FFFFFF', vertexColors: true, roughness: 0.82, metalness: 0.02 }));
    this.matInstSkin = regMat(new THREE.MeshStandardMaterial({ color: '#FFFFFF', vertexColors: true, roughness: 0.68, metalness: 0.02 }));
    this.matInstHair = regMat(new THREE.MeshStandardMaterial({ color: '#FFFFFF', vertexColors: true, roughness: 0.78, metalness: 0.05 }));
  }

  private getVertexColoredMat(color: string, roughness: number, metalness: number): THREE.MeshStandardMaterial {
    const key = `${color}_${roughness}_${metalness}`;
    let m = this.vcMatCache.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color,
        vertexColors: true,
        roughness,
        metalness,
      });
      m.userData.shared = true;
      this.vcMatCache.set(key, m);
      this.ownedMats.push(m);
    }
    return m;
  }

  /**
   * Builds a full individual 2-segment articulated realistic Nusantara human (Story NPCs, queued customers, crew).
   * Uses 100% shared pre-baked geometries & cached vertex-colored materials from HumanRigLibrary.
   */
  public buildHumanRig(opts: HumanAppearance, mats: MaterialLibrary): ArticulatedHumanRig {
    const group = new THREE.Group();
    const bodyRoot = new THREE.Group();
    group.add(bodyRoot);

    const skinMat = this.getVertexColoredMat(opts.skinColor ?? '#E8BA96', 0.68, 0.02);
    const shirtMat = this.getVertexColoredMat(opts.shirtColor, 0.76, 0.03);
    const pantsMat = this.getVertexColoredMat(opts.pantsColor, 0.82, 0.02);
    const hw = opts.headwear ?? 'short';
    const hairMat = hw === 'peci'
      ? this.getVertexColoredMat('#FFFFFF', 0.82, 0.04)
      : this.getVertexColoredMat(opts.headwearColor ?? '#211D1E', 0.78, 0.05);

    // 1. Pelvis & Articulated 2-Segment Legs (Hip y = 0.85 -> Knee -0.40 -> Ankle -0.37 -> Sole -0.08 = 0.00!)
    const pelvis = new THREE.Mesh(this.pelvisGeo, pantsMat);
    pelvis.position.y = 0.85;
    if (!opts.behindCounter) bodyRoot.add(pelvis);

    const makeLeg = (sideX: number) => {
      const hip = new THREE.Group();
      hip.position.set(sideX, 0.85, 0);
      const knee = new THREE.Group();
      knee.position.set(0, -0.4, 0);
      hip.add(knee);

      if (!opts.behindCounter) {
        const thigh = new THREE.Mesh(this.thighGeo, pantsMat);
        thigh.castShadow = true;
        const shin = new THREE.Mesh(this.shinGeo, pantsMat);
        shin.castShadow = true;
        const shoe = new THREE.Mesh(this.shoeGeo, this.matShoe);
        shoe.position.y = -0.37;
        shoe.castShadow = true;
        hip.add(thigh);
        knee.add(shin, shoe);
      }
      bodyRoot.add(hip);
      return { hip, knee };
    };
    const leftLeg = makeLeg(-0.095);
    const rightLeg = makeLeg(0.095);

    // 2. Contoured Torso Group (origin at waist y = 0.87)
    const torsoGroup = new THREE.Group();
    torsoGroup.position.set(0, 0.87, 0);
    bodyRoot.add(torsoGroup);

    const torsoMesh = new THREE.Mesh(this.torsoGeo, shirtMat);
    torsoMesh.castShadow = true;
    torsoGroup.add(torsoMesh);

    // 3. Articulated 2-Segment Arms (Shoulder -> Elbow -> Forearm + Hand)
    const makeArm = (sideX: number) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(sideX, 0.495, 0);
      const uArm = new THREE.Mesh(this.upperArmGeo, shirtMat);
      uArm.castShadow = true;
      const elbow = new THREE.Group();
      elbow.position.set(0, -0.27, 0);
      const fArm = new THREE.Mesh(this.forearmHandGeo, skinMat);
      fArm.castShadow = true;
      elbow.add(fArm);
      shoulder.add(uArm, elbow);
      torsoGroup.add(shoulder);
      return { shoulder, elbow };
    };
    const leftArm = makeArm(-0.204);
    const rightArm = makeArm(0.204);

    // 4. Sculpted Head, Realistic Face & Indonesian Headwear (origin at neck base y = 0.55 on torsoGroup)
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.55, 0);
    torsoGroup.add(headGroup);

    const headMesh = new THREE.Mesh(this.headGeo, skinMat);
    headMesh.castShadow = true;
    const faceMesh = new THREE.Mesh(this.faceDetailsGeo, this.matFaceDetails);
    const hairMesh = new THREE.Mesh(this.hairGeos[hw], hairMat);
    hairMesh.castShadow = true;
    headGroup.add(headMesh, faceMesh, hairMesh);

    // 5. Optional Character Props (Batik Vest, Apron, Backpack, Glasses/Shades, Mustache, Clipboard)
    if (opts.hasBatikVest) {
      const vest = new THREE.Mesh(mats.cyl(0.176, 0.142, 0.44, 10), mats.solid('#78350F', 0.78));
      vest.scale.set(1.13, 1, 0.69);
      vest.position.set(0, 0.27, 0);
      torsoGroup.add(vest);
    }
    if (opts.hasApron) {
      const apron = new THREE.Mesh(mats.box(0.28, 0.46, 0.03), mats.matWhite);
      apron.position.set(0, 0.17, 0.115);
      torsoGroup.add(apron);
    }
    if (opts.hasBackpack) {
      const pack = new THREE.Mesh(mats.box(0.26, 0.34, 0.14), mats.solid('#334155', 0.78));
      pack.position.set(0, 0.28, -0.155);
      pack.castShadow = true;
      torsoGroup.add(pack);
    }
    if (opts.hasGlasses || opts.hasShades) {
      const frameMat = opts.hasShades ? mats.solid('#0F172A', 0.15, 0.45) : mats.matBrass;
      const glasses = new THREE.Mesh(
        mats.box(0.15, opts.hasShades ? 0.044 : 0.032, 0.025),
        frameMat,
      );
      glasses.position.set(0, 0.186, 0.106);
      headGroup.add(glasses);
    }
    if (opts.hasMustache) {
      const stache = new THREE.Mesh(mats.box(0.068, 0.018, 0.018), mats.solid('#9CA3AF', 0.8));
      stache.position.set(0, 0.148, 0.102);
      headGroup.add(stache);
    }
    if (opts.hasClipboard) {
      const board = new THREE.Mesh(mats.box(0.2, 0.26, 0.024), mats.matWood);
      board.position.set(0, -0.26, 0.08);
      board.rotation.x = -0.5;
      rightArm.elbow.add(board);
    }

    return {
      group,
      bodyRoot,
      torsoGroup,
      headGroup,
      leftHip: leftLeg.hip,
      leftKnee: leftLeg.knee,
      rightHip: rightLeg.hip,
      rightKnee: rightLeg.knee,
      leftShoulder: leftArm.shoulder,
      leftElbow: leftArm.elbow,
      rightShoulder: rightArm.shoulder,
      rightElbow: rightArm.elbow,
    };
  }

  public dispose() {
    for (const g of this.ownedGeos) g.dispose();
    this.ownedGeos.length = 0;
    for (const m of this.ownedMats) m.dispose();
    this.ownedMats.length = 0;
    this.vcMatCache.clear();
  }
}
