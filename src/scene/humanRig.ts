import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { disposeGroupChildren, type MaterialLibrary } from './materials';

export type HeadwearKind = 'short' | 'hijab' | 'ponytail' | 'peci' | 'cap' | 'bun';

export type HumanAnimState =
  | 'idle'
  | 'walk'
  | 'serve_cook'
  | 'handover'
  | 'sit_chill'
  | 'drama_argue'
  | 'drama_film'
  | 'drama_celebrate'
  | 'pengamen_strum'
  | 'eat_drink'
  | 'bargain_talk'
  | 'happy_react'
  | 'annoyed_impatient'
  | 'chat_talk'
  | 'chat_listen'
  | 'sit_sofa_tv'
  | 'lie_sleep'
  | 'wave_call'
  | 'open_door';

export type CarriedPropKind = 'bag' | 'cup' | 'bowl' | 'camera' | 'clipboard' | 'box' | 'ladle' | 'guitar' | null;

export interface HumanAppearance {
  shirtColor: string;
  pantsColor: string;
  skinColor?: string;
  shoeColor?: string;
  headwear?: HeadwearKind;
  headwearColor?: string;
  hasApron?: boolean;
  apronColor?: string;
  hasBackpack?: boolean;
  hasGlasses?: boolean;
  hasShades?: boolean;
  hasMustache?: boolean;
  hasClipboard?: boolean;
  hasBatikVest?: boolean;
  hasShoulderBag?: boolean;
  behindCounter?: boolean;
  instanced?: boolean;
}

export interface ArticulatedHumanRig {
  group: THREE.Group;
  bodyRoot: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  pelvisAnchor: THREE.Group;
  leftAnkleAnchor: THREE.Group;
  rightAnkleAnchor: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  rightHandAnchor: THREE.Group;
  leftHandAnchor: THREE.Group;
  appearance: HumanAppearance;
  currentProp: CarriedPropKind;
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
 * Computes calm, realistic human biomechanical walking kinematics for instanced sidewalk crowds:
 * - Zero hopping/jumping (gentle 1.4cm pelvic mid-stance rise via cosine wave)
 * - Speed-locked stride (calm ~20° hip swing, NOT running kicks)
 * - Natural backward knee flexion during swing phase, extended on heel-strike
 * - Counter-phase arm swing with relaxed slight elbow flexion & subtle torso counter-twist
 */
export function computeWalkPose(phase: number, blend: number, out: WalkPose): WalkPose {
  const b = Math.max(0, Math.min(1, blend));
  const s = Math.sin(phase);

  out.pelvisY = -Math.cos(phase * 2) * 0.014 * b;
  out.torsoTwistY = s * 0.052 * b;
  out.torsoTiltZ = s * 0.016 * b;
  out.torsoPitchX = 0.03 * b;

  // Legs: facing +Z -> negative rotX swings forward, positive rotX swings backward (knee flexes >= 0)
  out.lHipX = -s * 0.34 * b;
  out.lKneeX = (0.04 + Math.max(0, Math.cos(phase + 0.55)) * 0.48) * b;

  out.rHipX = s * 0.34 * b;
  out.rKneeX = (0.04 + Math.max(0, -Math.cos(phase + 0.55)) * 0.48) * b;

  // Arms: counter-phase to legs with relaxed forward elbow bend (rotX <= 0)
  out.lShoulderX = s * 0.24 * b;
  out.lElbowX = (-0.1 - Math.max(0, -s) * 0.21) * b;

  out.rShoulderX = -s * 0.24 * b;
  out.rElbowX = (-0.1 - Math.max(0, s) * 0.21) * b;

  return out;
}

/**
 * Applies a WalkPose onto an ArticulatedHumanRig (fallback for quick direct pose updates).
 */
export function applyWalkPoseToRig(rig: ArticulatedHumanRig, pose: WalkPose, elapsed: number, idleSeed = 0) {
  const breath = Math.sin(elapsed * 2.1 + idleSeed) * 0.007;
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
 * Attaches or swaps a realistic handheld prop onto the rig's right hand (shopping bag, coffee cup,
 * bakso bowl, camera, clipboard, cardboard box, or soup ladle). Zero GPU leak on swap!
 */
export function attachCarriedProp(
  rig: ArticulatedHumanRig,
  kind: CarriedPropKind,
  mats: MaterialLibrary,
) {
  if (rig.currentProp === kind) return;
  disposeGroupChildren(rig.rightHandAnchor);
  rig.currentProp = kind;
  if (!kind) return;

  if (kind === 'bag') {
    const bag = new THREE.Mesh(mats.box(0.22, 0.26, 0.12), mats.solid('#E76F51', 0.72));
    bag.position.set(0, -0.15, 0.02);
    bag.castShadow = true;
    const handle = new THREE.Mesh(mats.torus(0.06, 0.01, 6, 12, Math.PI), mats.matWhite);
    handle.position.set(0, -0.02, 0.02);
    rig.rightHandAnchor.add(bag, handle);
  } else if (kind === 'cup') {
    const cup = new THREE.Mesh(mats.cyl(0.044, 0.032, 0.13, 10), mats.solid('#F8FAFC', 0.28));
    cup.position.set(0, -0.02, 0.05);
    const sleeve = new THREE.Mesh(mats.cyl(0.042, 0.036, 0.055, 10), mats.solid('#92400E', 0.78));
    sleeve.position.set(0, -0.02, 0.05);
    const lid = new THREE.Mesh(mats.cyl(0.047, 0.047, 0.022, 10), mats.matDarkMetal);
    lid.position.set(0, 0.052, 0.05);
    const straw = new THREE.Mesh(mats.cyl(0.005, 0.005, 0.08, 6), mats.solid('#16A34A', 0.4));
    straw.position.set(0.01, 0.085, 0.05);
    straw.rotation.z = -0.16;
    rig.rightHandAnchor.add(cup, sleeve, lid, straw);
  } else if (kind === 'bowl') {
    const bowl = new THREE.Mesh(mats.cyl(0.11, 0.06, 0.075, 12), mats.solid('#F8FAFC', 0.2));
    bowl.position.set(0, 0.01, 0.08);
    const broth = new THREE.Mesh(mats.cyl(0.095, 0.095, 0.015, 10), mats.solid('#D97706', 0.22));
    broth.position.set(0, 0.042, 0.08);
    rig.rightHandAnchor.add(bowl, broth);
  } else if (kind === 'camera') {
    const body = new THREE.Mesh(mats.box(0.16, 0.11, 0.12), mats.matDarkMetal);
    body.position.set(0, 0.02, 0.08);
    const lens = new THREE.Mesh(mats.cyl(0.04, 0.045, 0.1, 10), mats.matRubber);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, 0.02, 0.17);
    const recDot = new THREE.Mesh(mats.sphere(0.014, 6, 6), mats.matBrakelight);
    recDot.position.set(0.055, 0.055, 0.14);
    rig.rightHandAnchor.add(body, lens, recDot);
  } else if (kind === 'clipboard') {
    const board = new THREE.Mesh(mats.box(0.2, 0.26, 0.022), mats.matWood);
    board.position.set(0, 0.04, 0.08);
    board.rotation.x = -0.5;
    const paper = new THREE.Mesh(mats.box(0.16, 0.21, 0.026), mats.matWhite);
    paper.position.set(0, 0.04, 0.082);
    paper.rotation.x = -0.5;
    rig.rightHandAnchor.add(board, paper);
  } else if (kind === 'box') {
    const carton = new THREE.Mesh(mats.box(0.32, 0.24, 0.26), mats.solid('#C68B59', 0.85));
    carton.position.set(-0.14, 0.06, 0.16);
    carton.castShadow = true;
    const tape = new THREE.Mesh(mats.box(0.33, 0.035, 0.06), mats.solid('#FDE68A', 0.5));
    tape.position.set(-0.14, 0.17, 0.16);
    rig.rightHandAnchor.add(carton, tape);
  } else if (kind === 'ladle') {
    const handle = new THREE.Mesh(mats.cyl(0.01, 0.01, 0.34, 6), mats.matChrome);
    handle.rotation.x = Math.PI / 2 - 0.35;
    handle.position.set(0, -0.02, 0.14);
    const scoop = new THREE.Mesh(mats.sphere(0.045, 8, 6), mats.matChrome);
    scoop.scale.set(1, 0.55, 1);
    scoop.position.set(0, -0.08, 0.3);
    rig.rightHandAnchor.add(handle, scoop);
  } else if (kind === 'guitar') {
    const guitarGroup = new THREE.Group();
    guitarGroup.position.set(-0.18, 0.06, 0.16);
    guitarGroup.rotation.set(0.18, 0.15, 0.42);
    const body = new THREE.Mesh(mats.box(0.28, 0.38, 0.09), mats.solid('#9A4A1A', 0.58));
    body.castShadow = true;
    const lowerBout = new THREE.Mesh(mats.cyl(0.16, 0.16, 0.09, 12), mats.solid('#B45309', 0.55));
    lowerBout.rotation.x = Math.PI / 2;
    lowerBout.position.set(0, -0.1, 0);
    const soundHole = new THREE.Mesh(mats.cyl(0.055, 0.055, 0.02, 10), mats.matRubber);
    soundHole.rotation.x = Math.PI / 2;
    soundHole.position.set(0, 0.02, 0.045);
    const neck = new THREE.Mesh(mats.box(0.055, 0.44, 0.035), mats.matWoodDark);
    neck.position.set(0, 0.38, 0.01);
    const headstock = new THREE.Mesh(mats.box(0.08, 0.11, 0.038), mats.matDarkMetal);
    headstock.position.set(0, 0.62, 0.01);
    guitarGroup.add(body, lowerBout, soundHole, neck, headstock);
    rig.rightHandAnchor.add(guitarGroup);
  }
}

/**
 * Helper: builds a QuaternionKeyframeTrack from Euler XYZ keyframes (Context7 Three.js r174 best practice!).
 */
function makeQuatTrack(
  boneName: string,
  times: number[],
  eulersXYZ: [number, number, number][],
): THREE.QuaternionKeyframeTrack {
  const values: number[] = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (const [rx, ry, rz] of eulersXYZ) {
    e.set(rx, ry, rz, 'XYZ');
    q.setFromEuler(e);
    values.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, times, values);
}

/**
 * Builds the shared AnimationClip library ONCE at startup using QuaternionKeyframeTrack.
 * Every individual hero/customer/crew/drama character binds a lightweight THREE.AnimationMixer
 * to these shared clips and blends states smoothly with crossFadeTo().
 */
function createSharedHumanClips(): Record<HumanAnimState, THREE.AnimationClip> {
  const T_IDLE = [0, 1.5, 3.0];
  const idle = new THREE.AnimationClip('idle', 3.0, [
    new THREE.VectorKeyframeTrack('bodyRoot.position', T_IDLE, [0, 0, 0, 0, 0.008, 0, 0, 0, 0]),
    makeQuatTrack('bodyRoot', [0, 3.0], [[0, 0, 0], [0, 0, 0]]),
    makeQuatTrack('torsoGroup', T_IDLE, [
      [0.01, 0, 0],
      [-0.015, 0.025, 0.008],
      [0.01, 0, 0],
    ]),
    makeQuatTrack('headGroup', T_IDLE, [
      [0, -0.04, 0],
      [-0.03, 0.06, 0],
      [0, -0.04, 0],
    ]),
    makeQuatTrack('leftHip', [0, 3.0], [[0, 0, 0], [0, 0, 0]]),
    makeQuatTrack('leftKnee', [0, 3.0], [[0.03, 0, 0], [0.03, 0, 0]]),
    makeQuatTrack('rightHip', [0, 3.0], [[0, 0, 0], [0, 0, 0]]),
    makeQuatTrack('rightKnee', [0, 3.0], [[0.03, 0, 0], [0.03, 0, 0]]),
    makeQuatTrack('leftShoulder', T_IDLE, [
      [0.04, 0, 0.05],
      [0.01, 0, 0.07],
      [0.04, 0, 0.05],
    ]),
    makeQuatTrack('leftElbow', [0, 3.0], [[-0.14, 0, 0], [-0.14, 0, 0]]),
    makeQuatTrack('rightShoulder', T_IDLE, [
      [0.04, 0, -0.05],
      [0.01, 0, -0.07],
      [0.04, 0, -0.05],
    ]),
    makeQuatTrack('rightElbow', [0, 3.0], [[-0.14, 0, 0], [-0.14, 0, 0]]),
  ]);

  // Calm natural human walking cycle (duration 1.05s, zero hopping!)
  const T_WALK = [0, 0.2625, 0.525, 0.7875, 1.05];
  const walk = new THREE.AnimationClip('walk', 1.05, [
    new THREE.VectorKeyframeTrack('bodyRoot.position', T_WALK, [
      0, -0.012, 0,
      0, 0.014, 0,
      0, -0.012, 0,
      0, 0.014, 0,
      0, -0.012, 0,
    ]),
    makeQuatTrack('bodyRoot', [0, 1.05], [[0, 0, 0], [0, 0, 0]]),
    makeQuatTrack('torsoGroup', T_WALK, [
      [0.032, 0.05, 0.015],
      [0.025, 0, 0],
      [0.032, -0.05, -0.015],
      [0.025, 0, 0],
      [0.032, 0.05, 0.015],
    ]),
    makeQuatTrack('headGroup', T_WALK, [
      [0, -0.03, 0],
      [0, 0, 0],
      [0, 0.03, 0],
      [0, 0, 0],
      [0, -0.03, 0],
    ]),
    makeQuatTrack('leftHip', T_WALK, [
      [-0.34, 0, 0],
      [0.02, 0, 0],
      [0.34, 0, 0],
      [-0.02, 0, 0],
      [-0.34, 0, 0],
    ]),
    makeQuatTrack('leftKnee', T_WALK, [
      [0.06, 0, 0],
      [0.08, 0, 0],
      [0.24, 0, 0],
      [0.52, 0, 0],
      [0.06, 0, 0],
    ]),
    makeQuatTrack('rightHip', T_WALK, [
      [0.34, 0, 0],
      [-0.02, 0, 0],
      [-0.34, 0, 0],
      [0.02, 0, 0],
      [0.34, 0, 0],
    ]),
    makeQuatTrack('rightKnee', T_WALK, [
      [0.24, 0, 0],
      [0.52, 0, 0],
      [0.06, 0, 0],
      [0.08, 0, 0],
      [0.24, 0, 0],
    ]),
    makeQuatTrack('leftShoulder', T_WALK, [
      [0.24, 0, 0.04],
      [0, 0, 0.04],
      [-0.24, 0, 0.04],
      [0, 0, 0.04],
      [0.24, 0, 0.04],
    ]),
    makeQuatTrack('leftElbow', T_WALK, [
      [-0.1, 0, 0],
      [-0.18, 0, 0],
      [-0.3, 0, 0],
      [-0.18, 0, 0],
      [-0.1, 0, 0],
    ]),
    makeQuatTrack('rightShoulder', T_WALK, [
      [-0.24, 0, -0.04],
      [0, 0, -0.04],
      [0.24, 0, -0.04],
      [0, 0, -0.04],
      [-0.24, 0, -0.04],
    ]),
    makeQuatTrack('rightElbow', T_WALK, [
      [-0.3, 0, 0],
      [-0.18, 0, 0],
      [-0.1, 0, 0],
      [-0.18, 0, 0],
      [-0.3, 0, 0],
    ]),
  ]);

  // Active Seller Cooking / Pouring / Preparing Order behind cart or ruko counter!
  const T_SERVE = [0, 0.55, 1.1, 1.65, 2.2];
  const serve_cook = new THREE.AnimationClip('serve_cook', 2.2, [
    new THREE.VectorKeyframeTrack('bodyRoot.position', [0, 2.2], [0, 0, 0, 0, 0, 0]),
    makeQuatTrack('torsoGroup', T_SERVE, [
      [0.12, -0.1, 0],
      [0.16, 0.14, 0.03],
      [0.1, -0.06, -0.02],
      [0.15, 0.1, 0.02],
      [0.12, -0.1, 0],
    ]),
    makeQuatTrack('headGroup', T_SERVE, [
      [0.16, 0.06, 0],
      [0.12, -0.12, 0],
      [0.18, 0.04, 0],
      [0.08, -0.08, 0],
      [0.16, 0.06, 0],
    ]),
    makeQuatTrack('leftShoulder', T_SERVE, [
      [-0.58, 0.18, 0.12],
      [-0.44, 0.12, 0.08],
      [-0.64, 0.22, 0.14],
      [-0.48, 0.14, 0.1],
      [-0.58, 0.18, 0.12],
    ]),
    makeQuatTrack('leftElbow', T_SERVE, [
      [-0.85, 0, 0],
      [-0.68, 0, 0],
      [-0.95, 0, 0],
      [-0.72, 0, 0],
      [-0.85, 0, 0],
    ]),
    makeQuatTrack('rightShoulder', T_SERVE, [
      [-0.66, -0.16, -0.1],
      [-0.92, -0.26, -0.18],
      [-0.58, -0.12, -0.12],
      [-0.84, -0.22, -0.15],
      [-0.66, -0.16, -0.1],
    ]),
    makeQuatTrack('rightElbow', T_SERVE, [
      [-0.72, 0, 0],
      [-1.08, 0, 0],
      [-0.62, 0, 0],
      [-0.96, 0, 0],
      [-0.72, 0, 0],
    ]),
  ]);

  // Handover gesture: leaning forward to hand food/drinks across the counter with a friendly nod!
  const T_HAND = [0, 0.45, 0.95, 1.35];
  const handover = new THREE.AnimationClip('handover', 1.35, [
    new THREE.VectorKeyframeTrack('bodyRoot.position', [0, 1.35], [0, 0, 0, 0, 0, 0]),
    makeQuatTrack('torsoGroup', T_HAND, [
      [0.04, 0, 0],
      [0.2, 0.05, 0],
      [0.18, 0.02, 0],
      [0.04, 0, 0],
    ]),
    makeQuatTrack('headGroup', T_HAND, [
      [0, 0, 0],
      [0.14, 0, 0],
      [-0.04, 0.04, 0],
      [0, 0, 0],
    ]),
    makeQuatTrack('leftShoulder', T_HAND, [
      [-0.2, 0.1, 0.06],
      [-0.75, 0.2, 0.1],
      [-0.7, 0.18, 0.1],
      [-0.2, 0.1, 0.06],
    ]),
    makeQuatTrack('leftElbow', T_HAND, [
      [-0.35, 0, 0],
      [-0.45, 0, 0],
      [-0.42, 0, 0],
      [-0.35, 0, 0],
    ]),
    makeQuatTrack('rightShoulder', T_HAND, [
      [-0.25, -0.1, -0.06],
      [-1.12, -0.14, -0.08],
      [-1.04, -0.12, -0.08],
      [-0.25, -0.1, -0.06],
    ]),
    makeQuatTrack('rightElbow', T_HAND, [
      [-0.45, 0, 0],
      [-0.22, 0, 0],
      [-0.28, 0, 0],
      [-0.45, 0, 0],
    ]),
  ]);

  // Seated Diner / Warkop Hangout Pose (drops pelvis -0.34m so hips rest on wooden bench/stool!)
  const T_SIT = [0, 1.6, 3.2];
  const sit_chill = new THREE.AnimationClip('sit_chill', 3.2, [
    new THREE.VectorKeyframeTrack('bodyRoot.position', [0, 3.2], [0, -0.34, 0, 0, -0.34, 0]),
    makeQuatTrack('bodyRoot', [0, 3.2], [[0, 0, 0], [0, 0, 0]]),
    makeQuatTrack('torsoGroup', T_SIT, [
      [0.06, -0.04, 0],
      [0.1, 0.06, 0.02],
      [0.06, -0.04, 0],
    ]),
    makeQuatTrack('headGroup', T_SIT, [
      [0.04, 0.08, 0],
      [-0.02, -0.12, 0],
      [0.04, 0.08, 0],
    ]),
    makeQuatTrack('leftHip', [0, 3.2], [[-1.42, 0, 0.08], [-1.42, 0, 0.08]]),
    makeQuatTrack('leftKnee', [0, 3.2], [[1.42, 0, 0], [1.42, 0, 0]]),
    makeQuatTrack('rightHip', [0, 3.2], [[-1.42, 0, -0.08], [-1.42, 0, -0.08]]),
    makeQuatTrack('rightKnee', [0, 3.2], [[1.42, 0, 0], [1.42, 0, 0]]),
    makeQuatTrack('leftShoulder', T_SIT, [
      [-0.55, 0.16, 0.12],
      [-0.5, 0.18, 0.14],
      [-0.55, 0.16, 0.12],
    ]),
    makeQuatTrack('leftElbow', T_SIT, [
      [-0.82, 0, 0],
      [-0.78, 0, 0],
      [-0.82, 0, 0],
    ]),
    makeQuatTrack('rightShoulder', T_SIT, [
      [-0.62, -0.16, -0.1],
      [-0.95, -0.22, -0.12],
      [-0.62, -0.16, -0.1],
    ]),
    makeQuatTrack('rightElbow', T_SIT, [
      [-0.85, 0, 0],
      [-1.35, 0, 0],
      [-0.85, 0, 0],
    ]),
  ]);

  // Live 3D Drama: Bang Tigor confronting / gesturing emphatically!
  const T_ARGUE = [0, 0.45, 0.9, 1.35, 1.8];
  const drama_argue = new THREE.AnimationClip('drama_argue', 1.8, [
    new THREE.VectorKeyframeTrack('bodyRoot.position', [0, 1.8], [0, 0, 0, 0, 0, 0]),
    makeQuatTrack('torsoGroup', T_ARGUE, [
      [0.08, -0.12, -0.04],
      [0.14, 0.16, 0.05],
      [0.06, -0.08, -0.03],
      [0.12, 0.12, 0.04],
      [0.08, -0.12, -0.04],
    ]),
    makeQuatTrack('headGroup', T_ARGUE, [
      [0.04, 0.1, 0],
      [-0.08, -0.14, 0.06],
      [0.06, 0.08, -0.05],
      [-0.04, -0.1, 0],
      [0.04, 0.1, 0],
    ]),
    makeQuatTrack('leftShoulder', T_ARGUE, [
      [-0.4, 0.25, 0.32],
      [-0.78, 0.16, 0.24],
      [-0.36, 0.28, 0.35],
      [-0.68, 0.18, 0.22],
      [-0.4, 0.25, 0.32],
    ]),
    makeQuatTrack('leftElbow', T_ARGUE, [
      [-1.12, 0, 0],
      [-0.55, 0, 0],
      [-1.18, 0, 0],
      [-0.64, 0, 0],
      [-1.12, 0, 0],
    ]),
    makeQuatTrack('rightShoulder', T_ARGUE, [
      [-1.08, -0.18, -0.22],
      [-0.52, -0.22, -0.32],
      [-1.22, -0.14, -0.18],
      [-0.6, -0.2, -0.28],
      [-1.08, -0.18, -0.22],
    ]),
    makeQuatTrack('rightElbow', T_ARGUE, [
      [-0.32, 0, 0],
      [-0.95, 0, 0],
      [-0.24, 0, 0],
      [-0.86, 0, 0],
      [-0.32, 0, 0],
    ]),
  ]);

  // Live 3D Drama: Food Vlogger filming the shop & talking enthusiastically to camera!
  const T_FILM = [0, 0.9, 1.8, 2.7];
  const drama_film = new THREE.AnimationClip('drama_film', 2.7, [
    new THREE.VectorKeyframeTrack('bodyRoot.position', [0, 2.7], [0, 0, 0, 0, 0, 0]),
    makeQuatTrack('torsoGroup', T_FILM, [
      [0.04, -0.18, 0],
      [0.08, 0.2, 0.03],
      [0.04, -0.1, -0.02],
      [0.04, -0.18, 0],
    ]),
    makeQuatTrack('headGroup', T_FILM, [
      [0.02, 0.14, 0],
      [-0.04, -0.16, 0.05],
      [0.04, 0.1, -0.04],
      [0.02, 0.14, 0],
    ]),
    makeQuatTrack('leftShoulder', T_FILM, [
      [-0.62, 0.18, 0.28],
      [-0.92, 0.12, 0.36],
      [-0.54, 0.22, 0.22],
      [-0.62, 0.18, 0.28],
    ]),
    makeQuatTrack('leftElbow', T_FILM, [
      [-0.7, 0, 0],
      [-0.45, 0, 0],
      [-0.88, 0, 0],
      [-0.7, 0, 0],
    ]),
    makeQuatTrack('rightShoulder', T_FILM, [
      [-1.18, -0.24, -0.12],
      [-1.24, -0.08, -0.16],
      [-1.14, -0.28, -0.1],
      [-1.18, -0.24, -0.12],
    ]),
    makeQuatTrack('rightElbow', T_FILM, [
      [-0.82, 0, 0],
      [-0.76, 0, 0],
      [-0.86, 0, 0],
      [-0.82, 0, 0],
    ]),
  ]);

  // Live 3D Drama: Cheerful applause / thumbs-up celebration when drama is resolved!
  const T_CELEB = [0, 0.4, 0.8, 1.2];
  const drama_celebrate = new THREE.AnimationClip('drama_celebrate', 1.2, [
    new THREE.VectorKeyframeTrack('bodyRoot.position', T_CELEB, [
      0, 0, 0,
      0, 0.03, 0,
      0, 0, 0,
      0, 0, 0,
    ]),
    makeQuatTrack('torsoGroup', T_CELEB, [
      [-0.04, 0, 0],
      [-0.08, 0.08, 0.03],
      [-0.04, -0.06, -0.02],
      [-0.04, 0, 0],
    ]),
    makeQuatTrack('leftShoulder', T_CELEB, [
      [-2.15, 0.15, 0.36],
      [-2.45, 0.1, 0.48],
      [-2.1, 0.18, 0.32],
      [-2.15, 0.15, 0.36],
    ]),
    makeQuatTrack('leftElbow', T_CELEB, [
      [-0.35, 0, 0],
      [-0.22, 0, 0],
      [-0.4, 0, 0],
      [-0.35, 0, 0],
    ]),
    makeQuatTrack('rightShoulder', T_CELEB, [
      [-2.15, -0.15, -0.36],
      [-2.45, -0.1, -0.48],
      [-2.1, -0.18, -0.32],
      [-2.15, -0.15, -0.36],
    ]),
    makeQuatTrack('rightElbow', T_CELEB, [
      [-0.35, 0, 0],
      [-0.22, 0, 0],
      [-0.4, 0, 0],
      [-0.35, 0, 0],
    ]),
  ]);

  const T_STRUM = [0, 0.3, 0.6, 0.9, 1.2];
  const pengamen_strum = new THREE.AnimationClip('pengamen_strum', 1.2, [
    new THREE.VectorKeyframeTrack('bodyRoot.position', T_STRUM, [0, 0, 0, 0, 0.012, 0, 0, 0, 0, 0, 0.012, 0, 0, 0, 0]),
    makeQuatTrack('torsoGroup', T_STRUM, [
      [0.04, -0.08, -0.04],
      [0.02, 0.08, 0.04],
      [0.05, -0.06, -0.03],
      [0.02, 0.06, 0.03],
      [0.04, -0.08, -0.04],
    ]),
    makeQuatTrack('headGroup', T_STRUM, [
      [0.05, 0.08, -0.04],
      [-0.04, -0.08, 0.04],
      [0.06, 0.06, -0.03],
      [-0.03, -0.06, 0.03],
      [0.05, 0.08, -0.04],
    ]),
    makeQuatTrack('leftShoulder', T_STRUM, [
      [-0.65, 0.35, 0.18],
      [-0.68, 0.38, 0.2],
      [-0.62, 0.32, 0.16],
      [-0.68, 0.36, 0.19],
      [-0.65, 0.35, 0.18],
    ]),
    makeQuatTrack('leftElbow', [0, 1.2], [[-1.08, 0, 0], [-1.08, 0, 0]]),
    makeQuatTrack('rightShoulder', T_STRUM, [
      [-0.52, -0.18, -0.14],
      [-0.78, -0.24, -0.2],
      [-0.48, -0.16, -0.12],
      [-0.76, -0.22, -0.18],
      [-0.52, -0.18, -0.14],
    ]),
    makeQuatTrack('rightElbow', T_STRUM, [
      [-0.68, 0, 0],
      [-1.12, 0, 0],
      [-0.62, 0, 0],
      [-1.08, 0, 0],
      [-0.68, 0, 0],
    ]),
  ]);

  const T_EAT = [0, 0.8, 1.6, 2.4, 3.2];
  const eat_drink = new THREE.AnimationClip('eat_drink', 3.2, [
    new THREE.VectorKeyframeTrack('bodyRoot.position', [0, 3.2], [0, -0.34, 0, 0, -0.34, 0]),
    makeQuatTrack('bodyRoot', [0, 3.2], [[0, 0, 0], [0, 0, 0]]),
    makeQuatTrack('torsoGroup', T_EAT, [
      [0.08, 0, 0],
      [0.14, 0.04, 0.02],
      [0.07, -0.04, 0],
      [0.12, 0.02, -0.02],
      [0.08, 0, 0],
    ]),
    makeQuatTrack('headGroup', T_EAT, [
      [0.04, 0, 0],
      [-0.08, 0.04, 0],
      [0.06, -0.05, 0],
      [0.02, 0.04, 0],
      [0.04, 0, 0],
    ]),
    makeQuatTrack('leftHip', [0, 3.2], [[-1.42, 0, 0.08], [-1.42, 0, 0.08]]),
    makeQuatTrack('leftKnee', [0, 3.2], [[1.42, 0, 0], [1.42, 0, 0]]),
    makeQuatTrack('rightHip', [0, 3.2], [[-1.42, 0, -0.08], [-1.42, 0, -0.08]]),
    makeQuatTrack('rightKnee', [0, 3.2], [[1.42, 0, 0], [1.42, 0, 0]]),
    makeQuatTrack('leftShoulder', [0, 3.2], [[-0.55, 0.16, 0.12], [-0.55, 0.16, 0.12]]),
    makeQuatTrack('leftElbow', [0, 3.2], [[-0.85, 0, 0], [-0.85, 0, 0]]),
    makeQuatTrack('rightShoulder', T_EAT, [
      [-0.65, -0.15, -0.08],
      [-1.12, -0.24, -0.1],
      [-0.68, -0.16, -0.08],
      [-1.08, -0.22, -0.1],
      [-0.65, -0.15, -0.08],
    ]),
    makeQuatTrack('rightElbow', T_EAT, [
      [-0.85, 0, 0],
      [-1.65, 0, 0],
      [-0.9, 0, 0],
      [-1.58, 0, 0],
      [-0.85, 0, 0],
    ]),
  ]);

  const T_BARGAIN = [0, 0.5, 1.0, 1.5, 2.0];
  const bargain_talk = new THREE.AnimationClip('bargain_talk', 2.0, [
    new THREE.VectorKeyframeTrack('bodyRoot.position', [0, 2.0], [0, 0, 0, 0, 0, 0]),
    makeQuatTrack('torsoGroup', T_BARGAIN, [
      [0.08, -0.08, 0],
      [0.14, 0.09, 0.02],
      [0.06, -0.06, -0.02],
      [0.12, 0.08, 0.02],
      [0.08, -0.08, 0],
    ]),
    makeQuatTrack('headGroup', T_BARGAIN, [
      [0.02, 0.06, 0.06],
      [-0.04, -0.08, -0.08],
      [0.04, 0.05, 0.05],
      [-0.02, -0.06, -0.06],
      [0.02, 0.06, 0.06],
    ]),
    makeQuatTrack('leftShoulder', T_BARGAIN, [
      [-0.48, 0.16, 0.18],
      [-0.78, 0.24, 0.28],
      [-0.44, 0.14, 0.16],
      [-0.72, 0.2, 0.24],
      [-0.48, 0.16, 0.18],
    ]),
    makeQuatTrack('leftElbow', T_BARGAIN, [
      [-0.92, 0, 0],
      [-0.58, 0, 0],
      [-0.98, 0, 0],
      [-0.64, 0, 0],
      [-0.92, 0, 0],
    ]),
    makeQuatTrack('rightShoulder', T_BARGAIN, [
      [-0.74, -0.18, -0.22],
      [-0.48, -0.12, -0.16],
      [-0.86, -0.24, -0.26],
      [-0.52, -0.14, -0.18],
      [-0.74, -0.18, -0.22],
    ]),
    makeQuatTrack('rightElbow', T_BARGAIN, [
      [-0.55, 0, 0],
      [-0.95, 0, 0],
      [-0.48, 0, 0],
      [-0.9, 0, 0],
      [-0.55, 0, 0],
    ]),
  ]);

  const T_HAPPY = [0, 0.35, 0.7, 1.05];
  const happy_react = new THREE.AnimationClip('happy_react', 1.05, [
    new THREE.VectorKeyframeTrack('bodyRoot.position', T_HAPPY, [0, 0, 0, 0, 0.045, 0, 0, 0, 0, 0, 0, 0]),
    makeQuatTrack('torsoGroup', T_HAPPY, [
      [-0.02, 0, 0],
      [-0.08, 0.06, 0.03],
      [-0.02, -0.05, -0.02],
      [-0.02, 0, 0],
    ]),
    makeQuatTrack('headGroup', T_HAPPY, [
      [0, 0, 0],
      [-0.1, 0, 0.06],
      [0.08, 0, -0.04],
      [0, 0, 0],
    ]),
    makeQuatTrack('leftShoulder', T_HAPPY, [
      [-0.35, 0.1, 0.14],
      [-1.55, 0.15, 0.32],
      [-1.32, 0.12, 0.25],
      [-0.35, 0.1, 0.14],
    ]),
    makeQuatTrack('rightShoulder', T_HAPPY, [
      [-0.35, -0.1, -0.14],
      [-1.65, -0.15, -0.32],
      [-1.38, -0.12, -0.25],
      [-0.35, -0.1, -0.14],
    ]),
  ]);

  const T_ANNOYED = [0, 0.55, 1.1, 1.65, 2.2];
  const annoyed_impatient = new THREE.AnimationClip('annoyed_impatient', 2.2, [
    new THREE.VectorKeyframeTrack('bodyRoot.position', [0, 2.2], [0, 0, 0, 0, 0, 0]),
    makeQuatTrack('torsoGroup', T_ANNOYED, [
      [0.04, 0.08, 0.03],
      [0.02, -0.08, -0.03],
      [0.05, 0.08, 0.03],
      [0.02, -0.06, -0.02],
      [0.04, 0.08, 0.03],
    ]),
    makeQuatTrack('headGroup', T_ANNOYED, [
      [0.02, -0.12, 0.04],
      [0.02, 0.14, -0.04],
      [0.04, -0.12, 0.04],
      [0.02, 0.1, -0.03],
      [0.02, -0.12, 0.04],
    ]),
    makeQuatTrack('leftShoulder', [0, 2.2], [[-0.42, 0.32, 0.16], [-0.42, 0.32, 0.16]]),
    makeQuatTrack('leftElbow', [0, 2.2], [[-1.35, 0, 0], [-1.35, 0, 0]]),
    makeQuatTrack('rightShoulder', T_ANNOYED, [
      [-0.46, -0.28, -0.16],
      [-0.68, -0.22, -0.2],
      [-0.46, -0.28, -0.16],
      [-0.64, -0.22, -0.18],
      [-0.46, -0.28, -0.16],
    ]),
    makeQuatTrack('rightElbow', [0, 2.2], [[-1.32, 0, 0], [-1.32, 0, 0]]),
  ]);

  const T_CHAT = [0, 0.7, 1.4, 2.1, 2.8];
  const chat_talk = new THREE.AnimationClip('chat_talk', 2.8, [
    new THREE.VectorKeyframeTrack('bodyRoot.position', [0, 2.8], [0, 0, 0, 0, 0, 0]),
    makeQuatTrack('torsoGroup', T_CHAT, [
      [0.03, -0.08, 0],
      [0.06, 0.1, 0.02],
      [0.02, -0.05, -0.02],
      [0.05, 0.08, 0.02],
      [0.03, -0.08, 0],
    ]),
    makeQuatTrack('headGroup', T_CHAT, [
      [0, 0.08, 0.05],
      [-0.04, -0.08, -0.04],
      [0.05, 0.04, 0.03],
      [-0.02, -0.06, -0.03],
      [0, 0.08, 0.05],
    ]),
    makeQuatTrack('leftShoulder', T_CHAT, [
      [-0.36, 0.12, 0.12],
      [-0.58, 0.18, 0.18],
      [-0.32, 0.1, 0.1],
      [-0.52, 0.16, 0.16],
      [-0.36, 0.12, 0.12],
    ]),
    makeQuatTrack('leftElbow', T_CHAT, [
      [-0.78, 0, 0],
      [-0.52, 0, 0],
      [-0.84, 0, 0],
      [-0.58, 0, 0],
      [-0.78, 0, 0],
    ]),
    makeQuatTrack('rightShoulder', T_CHAT, [
      [-0.64, -0.16, -0.16],
      [-0.42, -0.12, -0.12],
      [-0.72, -0.2, -0.2],
      [-0.44, -0.12, -0.12],
      [-0.64, -0.16, -0.16],
    ]),
    makeQuatTrack('rightElbow', T_CHAT, [
      [-0.56, 0, 0],
      [-0.88, 0, 0],
      [-0.48, 0, 0],
      [-0.84, 0, 0],
      [-0.56, 0, 0],
    ]),
  ]);

  const T_LISTEN = [0, 1.0, 2.0, 3.0];
  const chat_listen = new THREE.AnimationClip('chat_listen', 3.0, [
    new THREE.VectorKeyframeTrack('bodyRoot.position', [0, 3.0], [0, 0, 0, 0, 0, 0]),
    makeQuatTrack('torsoGroup', T_LISTEN, [
      [0.02, 0.04, 0],
      [0.04, -0.03, 0.02],
      [0.02, 0.03, -0.02],
      [0.02, 0.04, 0],
    ]),
    makeQuatTrack('headGroup', T_LISTEN, [
      [0.02, -0.04, 0.05],
      [0.12, 0.04, 0.02],
      [-0.02, -0.02, -0.04],
      [0.02, -0.04, 0.05],
    ]),
    makeQuatTrack('leftShoulder', [0, 3.0], [[0.02, 0, 0.08], [0.02, 0, 0.08]]),
    makeQuatTrack('leftElbow', [0, 3.0], [[-0.28, 0, 0], [-0.28, 0, 0]]),
    makeQuatTrack('rightShoulder', [0, 3.0], [[-0.14, -0.06, -0.08], [-0.14, -0.06, -0.08]]),
    makeQuatTrack('rightElbow', [0, 3.0], [[-0.48, 0, 0], [-0.48, 0, 0]]),
  ]);

  // Living Neighborhood v1.1: Relaxed seated pose watching TV on sofa
  const T_TV = [0, 1.4, 2.8, 4.2];
  const sit_sofa_tv = new THREE.AnimationClip('sit_sofa_tv', 4.2, [
    new THREE.VectorKeyframeTrack('bodyRoot.position', [0, 4.2], [0, -0.34, 0, 0, -0.34, 0]),
    makeQuatTrack('bodyRoot', [0, 4.2], [[0, 0, 0], [0, 0, 0]]),
    makeQuatTrack('torsoGroup', T_TV, [
      [-0.08, -0.03, 0],
      [-0.12, 0.04, 0.02],
      [-0.06, -0.04, -0.02],
      [-0.08, -0.03, 0],
    ]),
    makeQuatTrack('headGroup', T_TV, [
      [-0.04, 0.05, 0],
      [0.02, -0.06, 0.03],
      [-0.06, 0.03, -0.02],
      [-0.04, 0.05, 0],
    ]),
    makeQuatTrack('leftHip', [0, 4.2], [[-1.46, 0, 0.1], [-1.46, 0, 0.1]]),
    makeQuatTrack('leftKnee', [0, 4.2], [[1.38, 0, 0], [1.38, 0, 0]]),
    makeQuatTrack('rightHip', [0, 4.2], [[-1.46, 0, -0.1], [-1.46, 0, -0.1]]),
    makeQuatTrack('rightKnee', [0, 4.2], [[1.38, 0, 0], [1.38, 0, 0]]),
    makeQuatTrack('leftShoulder', [0, 4.2], [[-0.45, 0.14, 0.16], [-0.45, 0.14, 0.16]]),
    makeQuatTrack('leftElbow', [0, 4.2], [[-0.95, 0, 0], [-0.95, 0, 0]]),
    makeQuatTrack('rightShoulder', T_TV, [
      [-0.58, -0.1, -0.1],
      [-0.84, -0.14, -0.08],
      [-0.54, -0.08, -0.12],
      [-0.58, -0.1, -0.1],
    ]),
    makeQuatTrack('rightElbow', T_TV, [
      [-0.78, 0, 0],
      [-0.52, 0, 0],
      [-0.82, 0, 0],
      [-0.78, 0, 0],
    ]),
  ]);

  // Living Neighborhood v1.1: Sleeping / afternoon NAP horizontal pose on BEDROOM_BED
  const T_SLEEP = [0, 1.8, 3.6];
  const lie_sleep = new THREE.AnimationClip('lie_sleep', 3.6, [
    new THREE.VectorKeyframeTrack('bodyRoot.position', T_SLEEP, [0, 0.12, -0.45, 0, 0.14, -0.45, 0, 0.12, -0.45]),
    makeQuatTrack('bodyRoot', [0, 3.6], [[-1.52, 0, 0], [-1.52, 0, 0]]),
    makeQuatTrack('torsoGroup', T_SLEEP, [
      [0.02, 0, 0],
      [-0.03, 0, 0.02],
      [0.02, 0, 0],
    ]),
    makeQuatTrack('headGroup', T_SLEEP, [
      [0.06, 0.18, 0.12],
      [0.08, 0.22, 0.14],
      [0.06, 0.18, 0.12],
    ]),
    makeQuatTrack('leftHip', [0, 3.6], [[-0.08, 0, 0.05], [-0.08, 0, 0.05]]),
    makeQuatTrack('leftKnee', [0, 3.6], [[0.14, 0, 0], [0.14, 0, 0]]),
    makeQuatTrack('rightHip', [0, 3.6], [[-0.12, 0, -0.05], [-0.12, 0, -0.05]]),
    makeQuatTrack('rightKnee', [0, 3.6], [[0.18, 0, 0], [0.18, 0, 0]]),
    makeQuatTrack('leftShoulder', [0, 3.6], [[-0.12, 0.1, 0.14], [-0.12, 0.1, 0.14]]),
    makeQuatTrack('leftElbow', [0, 3.6], [[-0.35, 0, 0], [-0.35, 0, 0]]),
    makeQuatTrack('rightShoulder', [0, 3.6], [[-0.16, -0.1, -0.14], [-0.16, -0.1, -0.14]]),
    makeQuatTrack('rightElbow', [0, 3.6], [[-0.4, 0, 0], [-0.4, 0, 0]]),
  ]);

  // Living Neighborhood v1.1: Enthusiastic waving hand to hail the mobile cart ("Bang! Mas!")
  const T_WAVE = [0, 0.32, 0.64, 0.96, 1.28];
  const wave_call = new THREE.AnimationClip('wave_call', 1.28, [
    new THREE.VectorKeyframeTrack('bodyRoot.position', T_WAVE, [0, 0, 0, 0, 0.018, 0, 0, 0, 0, 0, 0.018, 0, 0, 0, 0]),
    makeQuatTrack('bodyRoot', [0, 1.28], [[0, 0, 0], [0, 0, 0]]),
    makeQuatTrack('torsoGroup', T_WAVE, [
      [-0.02, -0.06, 0],
      [-0.05, 0.08, 0.03],
      [-0.02, -0.04, -0.02],
      [-0.05, 0.06, 0.02],
      [-0.02, -0.06, 0],
    ]),
    makeQuatTrack('headGroup', T_WAVE, [
      [-0.04, 0.06, 0.04],
      [-0.06, -0.06, -0.04],
      [-0.04, 0.05, 0.03],
      [-0.06, -0.05, -0.03],
      [-0.04, 0.06, 0.04],
    ]),
    makeQuatTrack('leftHip', [0, 1.28], [[0, 0, 0], [0, 0, 0]]),
    makeQuatTrack('leftKnee', [0, 1.28], [[0.04, 0, 0], [0.04, 0, 0]]),
    makeQuatTrack('rightHip', [0, 1.28], [[0, 0, 0], [0, 0, 0]]),
    makeQuatTrack('rightKnee', [0, 1.28], [[0.04, 0, 0], [0.04, 0, 0]]),
    makeQuatTrack('leftShoulder', [0, 1.28], [[0.04, 0, 0.08], [0.04, 0, 0.08]]),
    makeQuatTrack('leftElbow', [0, 1.28], [[-0.22, 0, 0], [-0.22, 0, 0]]),
    makeQuatTrack('rightShoulder', T_WAVE, [
      [-2.52, -0.1, -0.25],
      [-2.62, -0.1, -0.68],
      [-2.48, -0.1, -0.22],
      [-2.62, -0.1, -0.65],
      [-2.52, -0.1, -0.25],
    ]),
    makeQuatTrack('rightElbow', T_WAVE, [
      [-0.36, 0, 0],
      [-0.18, 0, 0],
      [-0.4, 0, 0],
      [-0.2, 0, 0],
      [-0.36, 0, 0],
    ]),
  ]);

  // Living Neighborhood v1.1: Reaching forward to open/close front door
  const T_DOOR = [0, 0.45, 0.9];
  const open_door = new THREE.AnimationClip('open_door', 0.9, [
    new THREE.VectorKeyframeTrack('bodyRoot.position', [0, 0.9], [0, 0, 0, 0, 0, 0]),
    makeQuatTrack('bodyRoot', [0, 0.9], [[0, 0, 0], [0, 0, 0]]),
    makeQuatTrack('torsoGroup', T_DOOR, [
      [0.04, 0, 0],
      [0.14, -0.14, 0],
      [0.04, 0, 0],
    ]),
    makeQuatTrack('rightShoulder', T_DOOR, [
      [-0.35, -0.08, -0.06],
      [-1.18, -0.12, -0.08],
      [-0.35, -0.08, -0.06],
    ]),
    makeQuatTrack('rightElbow', T_DOOR, [
      [-0.42, 0, 0],
      [-0.24, 0, 0],
      [-0.42, 0, 0],
    ]),
  ]);

  return {
    idle,
    walk,
    serve_cook,
    handover,
    sit_chill,
    drama_argue,
    drama_film,
    drama_celebrate,
    pengamen_strum,
    eat_drink,
    bargain_talk,
    happy_react,
    annoyed_impatient,
    chat_talk,
    chat_listen,
    sit_sofa_tv,
    lie_sleep,
    wave_call,
    open_door,
  };
}

/**
 * Lightweight THREE.AnimationMixer controller for an ArticulatedHumanRig.
 * Smoothly cross-fades between idle, walk, serve_cook, handover, sit_chill, and drama states.
 */
export class HumanAnimator {
  public readonly mixer: THREE.AnimationMixer;
  private actions = new Map<HumanAnimState, THREE.AnimationAction>();
  private currentState: HumanAnimState;
  private currentAction: THREE.AnimationAction;

  constructor(
    rig: ArticulatedHumanRig,
    clips: Record<HumanAnimState, THREE.AnimationClip>,
    initialState: HumanAnimState = 'idle',
    timeOffset = 0,
  ) {
    this.mixer = new THREE.AnimationMixer(rig.group);
    for (const [state, clip] of Object.entries(clips) as [HumanAnimState, THREE.AnimationClip][]) {
      const action = this.mixer.clipAction(clip);
      action.setLoop(THREE.LoopRepeat, Infinity);
      this.actions.set(state, action);
    }
    this.currentState = initialState;
    this.currentAction = this.actions.get(initialState)!;
    this.currentAction.reset().play();
    if (timeOffset > 0) {
      this.mixer.setTime(timeOffset);
    }
  }

  public get state(): HumanAnimState {
    return this.currentState;
  }

  public setState(next: HumanAnimState, fadeDuration = 0.25, timeScale = 1.0) {
    const nextAction = this.actions.get(next);
    if (!nextAction) return;
    nextAction.timeScale = timeScale;
    if (next === this.currentState) return;
    nextAction.reset();
    nextAction.enabled = true;
    nextAction.setEffectiveWeight(1);
    nextAction.play();
    this.currentAction.crossFadeTo(nextAction, fadeDuration, true);
    this.currentAction = nextAction;
    this.currentState = next;
  }

  public setTimeScale(scale: number) {
    this.currentAction.timeScale = scale;
  }

  public update(dt: number) {
    this.mixer.update(dt);
  }

  public dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
    this.actions.clear();
  }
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
 * Shared Sculpted Anatomical Human Geometry, Physical Skin & AnimationClip Library (Stage 3 Overhaul).
 * - Sculpted LatheGeometry torso with natural shoulder slope & subtle waist contour
 * - MeshPhysicalMaterial skin with warm subsurface sheen (`sheen: 0.36`, `sheenColor: #FFE0C4`)
 * - MeshPhysicalMaterial clearcoat eyes (`clearcoat: 0.85`) that glint under Procedural HDRI
 * - Shared QuaternionKeyframeTrack AnimationClips for THREE.AnimationMixer smooth crossFadeTo()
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
  public readonly clips: Record<HumanAnimState, THREE.AnimationClip>;

  public readonly matFaceDetails: THREE.MeshStandardMaterial;
  public readonly matShoe: THREE.MeshStandardMaterial;
  public readonly matInstShirt: THREE.MeshStandardMaterial;
  public readonly matInstPants: THREE.MeshStandardMaterial;
  public readonly matInstSkin: THREE.MeshStandardMaterial;
  public readonly matInstHair: THREE.MeshStandardMaterial;

  private ownedGeos: THREE.BufferGeometry[] = [];
  private ownedMats: THREE.Material[] = [];
  private vcMatCache = new Map<string, THREE.MeshStandardMaterial>();
  private skinMatCache = new Map<string, THREE.MeshStandardMaterial>();

  constructor() {
    // 1. Sculpted Organic Torso via LatheGeometry (origin at waist y = 0 -> neck base y = 0.56)
    const torsoProfile = [
      new THREE.Vector2(0.01, 0.0),
      new THREE.Vector2(0.132, 0.01),
      new THREE.Vector2(0.128, 0.14),
      new THREE.Vector2(0.158, 0.3),
      new THREE.Vector2(0.178, 0.44),
      new THREE.Vector2(0.15, 0.51),
      new THREE.Vector2(0.088, 0.545),
      new THREE.Vector2(0.01, 0.555),
    ];
    const chest = new THREE.LatheGeometry(torsoProfile, 14);
    chest.scale(1.14, 1, 0.67);

    const shoulders = new THREE.CapsuleGeometry(0.068, 0.34, 5, 10);
    shoulders.rotateZ(Math.PI / 2);
    shoulders.scale(1, 0.86, 0.88);
    shoulders.translate(0, 0.485, 0);

    const collar = new THREE.CylinderGeometry(0.072, 0.095, 0.062, 12);
    collar.translate(0, 0.54, 0.005);

    this.torsoGeo = buildMergedColoredGeo([
      { geo: chest, color: '#FFFFFF' },
      { geo: shoulders, color: '#FFFFFF' },
      { geo: collar, color: '#F1F5F9' },
    ]);

    // 2. Contoured Pelvis / Hips with Leather Belt & Subtle Buckle (origin at hip joint y = 0)
    const hips = new THREE.CylinderGeometry(0.136, 0.144, 0.175, 14);
    hips.scale(1.11, 1, 0.7);
    hips.translate(0, 0.02, 0);

    const belt = new THREE.CylinderGeometry(0.141, 0.141, 0.036, 14);
    belt.scale(1.12, 1, 0.72);
    belt.translate(0, 0.095, 0);

    const buckle = new THREE.BoxGeometry(0.044, 0.034, 0.018);
    buckle.translate(0, 0.095, 0.104);

    this.pelvisGeo = buildMergedColoredGeo([
      { geo: hips, color: '#FFFFFF' },
      { geo: belt, color: '#27272A' },
      { geo: buckle, color: '#D4AF37' },
    ]);

    // 3. Sculpted Realistic Oval Head + Jawline + Cheek Contour + Neck + Ears + Nose
    const neck = new THREE.CylinderGeometry(0.051, 0.06, 0.105, 12);
    neck.translate(0, 0.042, 0);

    const cranium = new THREE.SphereGeometry(0.105, 16, 12);
    cranium.scale(0.92, 1.12, 1.02);
    cranium.translate(0, 0.186, 0.004);

    const jaw = new THREE.SphereGeometry(0.072, 12, 8);
    jaw.scale(0.92, 0.88, 0.94);
    jaw.translate(0, 0.125, 0.026);

    const earL = new THREE.SphereGeometry(0.022, 8, 6);
    earL.scale(0.55, 1.15, 0.8);
    earL.translate(-0.096, 0.17, 0.0);

    const earR = new THREE.SphereGeometry(0.022, 8, 6);
    earR.scale(0.55, 1.15, 0.8);
    earR.translate(0.096, 0.17, 0.0);

    const nose = new THREE.ConeGeometry(0.015, 0.035, 8);
    nose.rotateX(Math.PI * 0.42);
    nose.translate(0, 0.166, 0.108);

    this.headGeo = buildMergedColoredGeo([
      { geo: neck, color: '#FFFFFF' },
      { geo: cranium, color: '#FFFFFF' },
      { geo: jaw, color: '#FFFFFF' },
      { geo: earL, color: '#F5E5DA' },
      { geo: earR, color: '#F5E5DA' },
      { geo: nose, color: '#FAF0E8' },
    ]);

    // 4. Crisp Glossy Clearcoat Facial Features (Sclera, Dark Irises, Catchlights, Brows & Warm Neutral Smile)
    const scleraL = new THREE.SphereGeometry(0.015, 8, 6);
    scleraL.scale(1.15, 0.75, 0.55);
    scleraL.translate(-0.036, 0.186, 0.097);

    const scleraR = new THREE.SphereGeometry(0.015, 8, 6);
    scleraR.scale(1.15, 0.75, 0.55);
    scleraR.translate(0.036, 0.186, 0.097);

    const irisL = new THREE.SphereGeometry(0.009, 8, 6);
    irisL.translate(-0.036, 0.186, 0.103);

    const irisR = new THREE.SphereGeometry(0.009, 8, 6);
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
    const uArm = new THREE.CylinderGeometry(0.052, 0.043, 0.27, 10);
    uArm.translate(0, -0.135, 0);
    const elbowCap = new THREE.SphereGeometry(0.043, 8, 6);
    elbowCap.translate(0, -0.27, 0);
    this.upperArmGeo = buildMergedColoredGeo([
      { geo: shoulderCap, color: '#FFFFFF' },
      { geo: uArm, color: '#FFFFFF' },
      { geo: elbowCap, color: '#FFFFFF' },
    ]);

    // 6. Forearm + Sculpted Hand (origin at elbow pivot y = 0, down to fingertips y = -0.34)
    const fArm = new THREE.CylinderGeometry(0.041, 0.031, 0.25, 10);
    fArm.translate(0, -0.125, 0);
    const palm = new THREE.BoxGeometry(0.04, 0.082, 0.068);
    palm.translate(0, -0.285, 0.008);
    const thumb = new THREE.CapsuleGeometry(0.011, 0.025, 3, 6);
    thumb.rotateX(0.45);
    thumb.translate(0, -0.268, 0.045);
    this.forearmHandGeo = buildMergedColoredGeo([
      { geo: fArm, color: '#FFFFFF' },
      { geo: palm, color: '#FFFFFF' },
      { geo: thumb, color: '#FFFFFF' },
    ]);

    // 7. Upper Leg / Thigh with seamless hip & knee caps
    const hipCap = new THREE.SphereGeometry(0.08, 8, 6);
    const thigh = new THREE.CylinderGeometry(0.08, 0.062, 0.4, 12);
    thigh.translate(0, -0.2, 0);
    const kneeCap = new THREE.SphereGeometry(0.061, 8, 6);
    kneeCap.translate(0, -0.4, 0);
    this.thighGeo = buildMergedColoredGeo([
      { geo: hipCap, color: '#FFFFFF' },
      { geo: thigh, color: '#FFFFFF' },
      { geo: kneeCap, color: '#FFFFFF' },
    ]);

    // 8. Lower Leg / Calf
    const calf = new THREE.CylinderGeometry(0.06, 0.043, 0.37, 12);
    calf.translate(0, -0.185, 0);
    this.shinGeo = buildMergedColoredGeo([{ geo: calf, color: '#FFFFFF' }]);

    // 9. Sculpted Sneaker with Contrasting White Midsole (sole bottom at y = -0.08)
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

    // 10. Sculpted Indonesian Hairstyles & Headwear
    const makeShortHair = () => {
      const top = new THREE.SphereGeometry(0.111, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
      top.scale(0.95, 1.07, 1.04);
      top.rotateX(-0.22);
      top.translate(0, 0.205, -0.008);
      const back = new THREE.SphereGeometry(0.104, 14, 8);
      back.scale(0.96, 1.04, 0.84);
      back.translate(0, 0.186, -0.032);
      return buildMergedColoredGeo([
        { geo: top, color: '#FFFFFF' },
        { geo: back, color: '#FFFFFF' },
      ]);
    };

    const makeHijab = () => {
      const wrap = new THREE.SphereGeometry(0.122, 14, 10);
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
      const bun = new THREE.SphereGeometry(0.056, 10, 7);
      bun.translate(0, 0.232, -0.125);
      return buildMergedColoredGeo([
        { geo: base, color: '#FFFFFF' },
        { geo: bun, color: '#FFFFFF' },
      ]);
    };

    const makePonytail = () => {
      const base = makeShortHair();
      const tail = new THREE.CapsuleGeometry(0.035, 0.15, 4, 8);
      tail.rotateX(0.32);
      tail.translate(0, 0.132, -0.14);
      return buildMergedColoredGeo([
        { geo: base, color: '#FFFFFF' },
        { geo: tail, color: '#FFFFFF' },
      ]);
    };

    const makePeci = () => {
      const hair = makeShortHair();
      const peci = new THREE.CylinderGeometry(0.1, 0.106, 0.102, 14);
      peci.scale(0.94, 1, 1.14);
      peci.translate(0, 0.296, -0.006);
      return buildMergedColoredGeo([
        { geo: hair, color: '#272324' },
        { geo: peci, color: '#141417' },
      ]);
    };

    const makeCap = () => {
      const crown = new THREE.SphereGeometry(0.113, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.48);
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

    this.clips = createSharedHumanClips();

    // Shared Physical PBR Materials (Warm Skin Sheen + Clearcoat Eyes!)
    const regMat = <T extends THREE.Material>(m: T): T => {
      m.userData.shared = true;
      this.ownedMats.push(m);
      return m;
    };

    this.matFaceDetails = regMat(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.24,
        metalness: 0.04,
      }),
    );
    this.matShoe = regMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.05 }));
    this.matInstShirt = regMat(new THREE.MeshStandardMaterial({ color: '#FFFFFF', vertexColors: true, roughness: 0.78, metalness: 0.02 }));
    this.matInstPants = regMat(new THREE.MeshStandardMaterial({ color: '#FFFFFF', vertexColors: true, roughness: 0.84, metalness: 0.02 }));
    this.matInstSkin = regMat(
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        vertexColors: true,
        roughness: 0.54,
        metalness: 0.01,
      }),
    );
    this.matInstHair = regMat(new THREE.MeshStandardMaterial({ color: '#FFFFFF', vertexColors: true, roughness: 0.66, metalness: 0.08 }));
  }

  private getSkinMat(color: string): THREE.MeshStandardMaterial {
    let m = this.skinMatCache.get(color);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color,
        vertexColors: true,
        roughness: 0.54,
        metalness: 0.01,
      });
      m.userData.shared = true;
      this.skinMatCache.set(color, m);
      this.ownedMats.push(m);
    }
    return m;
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

  public createAnimator(rig: ArticulatedHumanRig, initialState: HumanAnimState = 'idle', timeOffset = 0): HumanAnimator {
    return new HumanAnimator(rig, this.clips, initialState, timeOffset);
  }

  /**
   * Builds a full individual 2-segment articulated realistic Nusantara human (Juragan, Story NPCs,
   * queued customers, seated diners, hired crew, & Live 3D Drama actors).
   */
  public buildHumanRig(opts: HumanAppearance, mats: MaterialLibrary): ArticulatedHumanRig {
    const useInstanced = opts.instanced !== false;
    const group = new THREE.Group();
    const bodyRoot = new THREE.Group();
    bodyRoot.name = 'bodyRoot';
    group.add(bodyRoot);

    const hw = opts.headwear ?? 'short';
    const pelvisAnchor = new THREE.Group();
    pelvisAnchor.position.y = 0.85;
    if (!opts.behindCounter) bodyRoot.add(pelvisAnchor);

    if (!useInstanced) {
      const pantsMat = this.getVertexColoredMat(opts.pantsColor, 0.84, 0.02);
      const pelvis = new THREE.Mesh(this.pelvisGeo, pantsMat);
      pelvisAnchor.add(pelvis);
    }

    const makeLeg = (sideX: number, prefix: 'left' | 'right') => {
      const hip = new THREE.Group();
      hip.name = `${prefix}Hip`;
      hip.position.set(sideX, 0.85, 0);
      const knee = new THREE.Group();
      knee.name = `${prefix}Knee`;
      knee.position.set(0, -0.4, 0);
      const ankle = new THREE.Group();
      ankle.position.set(0, -0.37, 0);
      knee.add(ankle);
      hip.add(knee);

      if (!useInstanced && !opts.behindCounter) {
        const pantsMat = this.getVertexColoredMat(opts.pantsColor, 0.84, 0.02);
        const thigh = new THREE.Mesh(this.thighGeo, pantsMat);
        thigh.castShadow = true;
        const shin = new THREE.Mesh(this.shinGeo, pantsMat);
        shin.castShadow = true;
        const shoe = new THREE.Mesh(this.shoeGeo, this.matShoe);
        shoe.castShadow = true;
        hip.add(thigh);
        knee.add(shin);
        ankle.add(shoe);
      }
      bodyRoot.add(hip);
      return { hip, knee, ankle };
    };
    const leftLeg = makeLeg(-0.095, 'left');
    const rightLeg = makeLeg(0.095, 'right');

    // 2. Sculpted Organic Torso Group (origin at waist y = 0.87)
    const torsoGroup = new THREE.Group();
    torsoGroup.name = 'torsoGroup';
    torsoGroup.position.set(0, 0.87, 0);
    bodyRoot.add(torsoGroup);

    if (!useInstanced) {
      const shirtMat = this.getVertexColoredMat(opts.shirtColor, 0.78, 0.02);
      const torsoMesh = new THREE.Mesh(this.torsoGeo, shirtMat);
      torsoMesh.castShadow = true;
      torsoGroup.add(torsoMesh);
    }

    // 3. Articulated 2-Segment Arms + Hand Prop Anchors
    const makeArm = (sideX: number, prefix: 'left' | 'right') => {
      const shoulder = new THREE.Group();
      shoulder.name = `${prefix}Shoulder`;
      shoulder.position.set(sideX, 0.495, 0);
      const elbow = new THREE.Group();
      elbow.name = `${prefix}Elbow`;
      elbow.position.set(0, -0.27, 0);
      const handAnchor = new THREE.Group();
      handAnchor.name = `${prefix}HandAnchor`;
      handAnchor.position.set(0, -0.29, 0.02);
      elbow.add(handAnchor);
      if (!useInstanced) {
        const skinMat = this.getSkinMat(opts.skinColor ?? '#E8BA96');
        const shirtMat = this.getVertexColoredMat(opts.shirtColor, 0.78, 0.02);
        const uArm = new THREE.Mesh(this.upperArmGeo, shirtMat);
        uArm.castShadow = true;
        const fArm = new THREE.Mesh(this.forearmHandGeo, skinMat);
        fArm.castShadow = true;
        shoulder.add(uArm);
        elbow.add(fArm);
      }
      shoulder.add(elbow);
      torsoGroup.add(shoulder);
      return { shoulder, elbow, handAnchor };
    };
    const leftArm = makeArm(-0.204, 'left');
    const rightArm = makeArm(0.204, 'right');

    // 4. Sculpted Head, Glossy Eyes & Indonesian Headwear
    const headGroup = new THREE.Group();
    headGroup.name = 'headGroup';
    headGroup.position.set(0, 0.55, 0);
    torsoGroup.add(headGroup);

    if (!useInstanced) {
      const skinMat = this.getSkinMat(opts.skinColor ?? '#E8BA96');
      const hairMat =
        hw === 'peci'
          ? this.getVertexColoredMat('#FFFFFF', 0.82, 0.04)
          : this.getVertexColoredMat(opts.headwearColor ?? '#211D1E', 0.68, 0.08);
      const headMesh = new THREE.Mesh(this.headGeo, skinMat);
      headMesh.castShadow = true;
      const faceMesh = new THREE.Mesh(this.faceDetailsGeo, this.matFaceDetails);
      const hairMesh = new THREE.Mesh(this.hairGeos[hw], hairMat);
      hairMesh.castShadow = true;
      headGroup.add(headMesh, faceMesh, hairMesh);
    }

    // 5. Optional Character Props (Batik Vest, Apron, Shoulder Bag, Backpack, Glasses/Shades, Mustache)
    if (opts.hasBatikVest) {
      const vest = new THREE.Mesh(mats.cyl(0.178, 0.142, 0.44, 12), mats.solid('#78350F', 0.78));
      vest.scale.set(1.13, 1, 0.69);
      vest.position.set(0, 0.27, 0);
      torsoGroup.add(vest);
    }
    if (opts.hasApron) {
      const apron = new THREE.Mesh(
        mats.box(0.28, 0.48, 0.03),
        opts.apronColor ? mats.solid(opts.apronColor, 0.8) : mats.matWhite,
      );
      apron.position.set(0, 0.16, 0.118);
      torsoGroup.add(apron);
    }
    if (opts.hasBackpack) {
      const pack = new THREE.Mesh(mats.box(0.25, 0.33, 0.13), mats.solid('#334155', 0.8));
      pack.position.set(0, 0.28, -0.15);
      pack.castShadow = true;
      torsoGroup.add(pack);
    }
    if (opts.hasShoulderBag) {
      const sling = new THREE.Mesh(mats.box(0.14, 0.18, 0.07), mats.solid('#92400E', 0.72));
      sling.position.set(-0.2, 0.04, 0.04);
      torsoGroup.add(sling);
    }
    if (opts.hasGlasses || opts.hasShades) {
      const frameMat = opts.hasShades ? mats.solid('#0F172A', 0.12, 0.48) : mats.matBrass;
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

    const rig: ArticulatedHumanRig = {
      group,
      bodyRoot,
      torsoGroup,
      headGroup,
      pelvisAnchor,
      leftAnkleAnchor: leftLeg.ankle,
      rightAnkleAnchor: rightLeg.ankle,
      leftHip: leftLeg.hip,
      leftKnee: leftLeg.knee,
      rightHip: rightLeg.hip,
      rightKnee: rightLeg.knee,
      leftShoulder: leftArm.shoulder,
      leftElbow: leftArm.elbow,
      rightShoulder: rightArm.shoulder,
      rightElbow: rightArm.elbow,
      rightHandAnchor: rightArm.handAnchor,
      leftHandAnchor: leftArm.handAnchor,
      appearance: opts,
      currentProp: null,
    };

    if (opts.hasClipboard) {
      attachCarriedProp(rig, 'clipboard', mats);
    }

    return rig;
  }

  public dispose() {
    for (const g of this.ownedGeos) g.dispose();
    this.ownedGeos.length = 0;
    for (const m of this.ownedMats) m.dispose();
    this.ownedMats.length = 0;
    this.vcMatCache.clear();
    this.skinMatCache.clear();
  }
}
