import * as THREE from 'three';
import type { MaterialLibrary } from '../materials';
import type { AvatarAnimState } from './types';

interface DustPuff {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  life: number;
  active: boolean;
}

const EMOTE_LINES = ['👋 Halo warga!', '✨ Laris manis!', '☕ Santai dulu!', '🚀 Gas keliling!'];

/**
 * Stylized procedural "Chibi Juragan Nusantara" playable character (~1.38 m tall).
 * Designed to look adorable from behind in TPP camera (reversed golden cap, folded hoodie collar,
 * spring-swaying satchel backpack, chunky sneakers) AND expressive from the front (blinking glossy
 * eyes with catchlights, rosy cheeks, warm smile). Zero per-frame heap allocations!
 */
export class CuteAvatarRig {
  public readonly root = new THREE.Group();
  private readonly squashPivot = new THREE.Group();
  private readonly pelvisGroup = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly backpackGroup = new THREE.Group();
  private readonly leftEyeGroup = new THREE.Group();
  private readonly rightEyeGroup = new THREE.Group();
  private readonly leftArmPivot = new THREE.Group();
  private readonly rightArmPivot = new THREE.Group();
  private readonly leftLegPivot = new THREE.Group();
  private readonly rightLegPivot = new THREE.Group();
  private readonly contactShadow: THREE.Mesh;

  private readonly dustGroup = new THREE.Group();
  private readonly dustPool: DustPuff[] = [];
  private readonly ownDisposables: { dispose: () => void }[] = [];

  // Procedural animation state
  private walkPhase = 0;
  private blinkTimer = 2.4;
  private blinkProgress = 0;
  private squashX = 1;
  private squashY = 1;
  private backpackSway = 0;
  private sprintDustTimer = 0;
  private emoteIndex = 0;
  private emoteBubbleTimer = 0;
  private emoteBubbleVisible = false;
  private readonly emoteEl: HTMLDivElement;
  private readonly scratchProj = new THREE.Vector3();

  constructor(scene: THREE.Scene, mats: MaterialLibrary, labelsLayer: HTMLElement) {
    this.root.name = 'universal_chibi_avatar';

    // Shared PBR materials via MaterialLibrary (cached + zero duplicate GPU shaders!)
    const matSkin = mats.solid('#F2C29B', 0.56);
    const matHair = mats.solid('#261C18', 0.65);
    const matHoodie = mats.solid('#175C48', 0.68);
    const matHoodieLight = mats.solid('#237C61', 0.64);
    const matCream = mats.solid('#FAF3E3', 0.7);
    const matGold = mats.solid('#F4B83A', 0.42, 0.12);
    const matPants = mats.solid('#27323F', 0.78);
    const matShoe = mats.solid('#FFFDF8', 0.48);
    const matSole = mats.solid('#D97706', 0.6);
    const matBag = mats.solid('#C96A24', 0.72);
    const matBagStrap = mats.solid('#7C3F14', 0.75);
    const matEye = mats.solid('#15191E', 0.14, 0.08);
    const matEyeShine = mats.solid('#FFFFFF', 0.1);
    const matBlush = mats.solid('#F58A94', 0.72);
    const matCap = mats.solid('#E39A1E', 0.52);

    this.root.add(this.squashPivot);
    this.squashPivot.add(this.pelvisGroup);
    this.pelvisGroup.position.y = 0.44;

    // ==================== LEGS & CHUNKY SNEAKERS ====================
    const buildLeg = (pivot: THREE.Group, xOffset: number) => {
      pivot.position.set(xOffset, 0, 0);
      const legMesh = new THREE.Mesh(mats.cyl(0.082, 0.072, 0.28, 10), matPants);
      legMesh.position.y = -0.15;
      legMesh.castShadow = true;

      const shoeUpper = new THREE.Mesh(mats.box(0.145, 0.1, 0.215), matShoe);
      shoeUpper.position.set(0, -0.34, 0.032);
      shoeUpper.castShadow = true;

      const shoeToe = new THREE.Mesh(mats.sphere(0.072, 10, 8), matShoe);
      shoeToe.scale.set(1.0, 0.72, 1.05);
      shoeToe.position.set(0, -0.345, 0.115);

      const shoeSole = new THREE.Mesh(mats.box(0.154, 0.038, 0.238), matSole);
      shoeSole.position.set(0, -0.398, 0.038);

      pivot.add(legMesh, shoeUpper, shoeToe, shoeSole);
      this.pelvisGroup.add(pivot);
    };
    buildLeg(this.leftLegPivot, -0.115);
    buildLeg(this.rightLegPivot, 0.115);

    // ==================== TORSO (NUSANTARA HOODIE + BACKPACK) ====================
    this.torsoGroup.position.y = 0.02;
    this.pelvisGroup.add(this.torsoGroup);

    const torsoBody = new THREE.Mesh(mats.cyl(0.185, 0.215, 0.42, 12), matHoodie);
    torsoBody.position.y = 0.2;
    torsoBody.castShadow = true;
    torsoBody.receiveShadow = true;

    const chestBand = new THREE.Mesh(mats.cyl(0.202, 0.214, 0.1, 12), matCream);
    chestBand.position.y = 0.15;

    const goldTrim = new THREE.Mesh(mats.cyl(0.205, 0.208, 0.028, 12), matGold);
    goldTrim.position.y = 0.21;

    const hemTrim = new THREE.Mesh(mats.cyl(0.216, 0.212, 0.045, 12), matCream);
    hemTrim.position.y = 0.01;

    // Cozy folded hoodie collar visible from TPP back angle!
    const collarGeo = new THREE.TorusGeometry(0.155, 0.052, 8, 14);
    this.ownDisposables.push(collarGeo);
    const hoodCollar = new THREE.Mesh(collarGeo, matHoodieLight);
    hoodCollar.rotation.x = Math.PI / 2 + 0.22;
    hoodCollar.position.set(0, 0.39, -0.025);
    hoodCollar.castShadow = true;

    // Cute hanging backpack on the back (sways with movement in TPP view!)
    this.backpackGroup.position.set(0, 0.28, -0.2);
    const bagMain = new THREE.Mesh(mats.box(0.26, 0.27, 0.13), matBag);
    bagMain.position.set(0, -0.06, -0.045);
    bagMain.castShadow = true;
    const bagFlap = new THREE.Mesh(mats.box(0.275, 0.085, 0.145), matCream);
    bagFlap.position.set(0, 0.045, -0.045);
    const bagPocket = new THREE.Mesh(mats.box(0.18, 0.1, 0.04), matBagStrap);
    bagPocket.position.set(0, -0.11, -0.115);
    const bagClasp = new THREE.Mesh(mats.box(0.055, 0.055, 0.03), matGold);
    bagClasp.position.set(0, 0.008, -0.12);
    this.backpackGroup.add(bagMain, bagFlap, bagPocket, bagClasp);

    this.torsoGroup.add(torsoBody, chestBand, goldTrim, hemTrim, hoodCollar, this.backpackGroup);

    // ==================== CHIBI ARMS ====================
    const buildArm = (pivot: THREE.Group, side: -1 | 1) => {
      pivot.position.set(side * 0.235, 0.34, 0);
      const sleeve = new THREE.Mesh(mats.cyl(0.065, 0.058, 0.24, 10), matHoodie);
      sleeve.position.y = -0.12;
      sleeve.castShadow = true;

      const cuff = new THREE.Mesh(mats.cyl(0.061, 0.058, 0.045, 10), matCream);
      cuff.position.y = -0.245;

      const hand = new THREE.Mesh(mats.sphere(0.058, 10, 8), matSkin);
      hand.position.y = -0.295;
      hand.castShadow = true;

      pivot.add(sleeve, cuff, hand);
      this.torsoGroup.add(pivot);
    };
    buildArm(this.leftArmPivot, -1);
    buildArm(this.rightArmPivot, 1);

    // ==================== GIANT EXPRESSIVE CHIBI HEAD & REVERSED CAP ====================
    this.headGroup.position.set(0, 0.44, 0);
    this.torsoGroup.add(this.headGroup);

    const headSphere = new THREE.Mesh(mats.sphere(0.285, 18, 14), matSkin);
    headSphere.scale.set(1.04, 0.98, 1.0);
    headSphere.position.y = 0.27;
    headSphere.castShadow = true;
    headSphere.receiveShadow = true;
    this.headGroup.add(headSphere);

    // Cute ears
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(mats.sphere(0.058, 8, 8), matSkin);
      ear.position.set(side * 0.285, 0.25, -0.01);
      this.headGroup.add(ear);
    }

    // Hair base + playful front bangs (cleanly nested under cap crown with zero z-overlap seam!)
    const hairBackGeo = new THREE.SphereGeometry(0.292, 16, 12, 0, Math.PI * 2, 0.28, Math.PI * 0.54);
    this.ownDisposables.push(hairBackGeo);
    const hairBack = new THREE.Mesh(hairBackGeo, matHair);
    hairBack.position.set(0, 0.275, -0.015);
    hairBack.rotation.x = -0.18;
    this.headGroup.add(hairBack);

    for (const bx of [-0.12, -0.02, 0.09]) {
      const bang = new THREE.Mesh(mats.sphere(0.084, 8, 8), matHair);
      bang.scale.set(1.05, 0.72, 0.72);
      bang.position.set(bx, 0.425, 0.228);
      this.headGroup.add(bang);
    }

    // Reversed Golden Street Cap (crisp smooth silhouette from TPP back view!)
    const capCrownGeo = new THREE.SphereGeometry(0.314, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.48);
    this.ownDisposables.push(capCrownGeo);
    const capCrown = new THREE.Mesh(capCrownGeo, matCap);
    capCrown.position.set(0, 0.318, 0);
    capCrown.castShadow = true;

    // Subtle dark cap band around base of cap crown so hair-to-cap transition is ultra crisp
    const capBandGeo = new THREE.TorusGeometry(0.304, 0.016, 8, 20);
    this.ownDisposables.push(capBandGeo);
    const capBand = new THREE.Mesh(capBandGeo, matHoodie);
    capBand.rotation.x = Math.PI / 2;
    capBand.position.set(0, 0.33, 0);

    const capRim = new THREE.Mesh(mats.box(0.27, 0.036, 0.2), matCap);
    capRim.position.set(0, 0.335, -0.275);
    capRim.rotation.x = 0.12;
    capRim.castShadow = true;

    const capButton = new THREE.Mesh(mats.sphere(0.036, 8, 6), matHoodie);
    capButton.position.set(0, 0.632, 0);

    const capBadge = new THREE.Mesh(mats.box(0.11, 0.072, 0.03), matHoodie);
    capBadge.position.set(0, 0.46, 0.282);

    this.headGroup.add(capCrown, capBand, capRim, capButton, capBadge);

    // Big Glossy Blinking Eyes + Catchlights + Rosy Cheeks + Cute Smile (+Z front)
    const buildEye = (eyeGroup: THREE.Group, side: -1 | 1) => {
      eyeGroup.position.set(side * 0.108, 0.275, 0.258);
      const pupil = new THREE.Mesh(mats.sphere(0.046, 10, 8), matEye);
      pupil.scale.set(0.92, 1.15, 0.55);
      const shine = new THREE.Mesh(mats.sphere(0.017, 6, 6), matEyeShine);
      shine.position.set(side * 0.014, 0.018, 0.025);
      eyeGroup.add(pupil, shine);
      this.headGroup.add(eyeGroup);

      const cheek = new THREE.Mesh(mats.sphere(0.042, 8, 6), matBlush);
      cheek.scale.set(1.25, 0.62, 0.35);
      cheek.position.set(side * 0.165, 0.205, 0.238);
      this.headGroup.add(cheek);
    };
    buildEye(this.leftEyeGroup, -1);
    buildEye(this.rightEyeGroup, 1);

    const smileGeo = new THREE.TorusGeometry(0.042, 0.011, 6, 12, Math.PI);
    this.ownDisposables.push(smileGeo);
    const smile = new THREE.Mesh(smileGeo, matHair);
    smile.position.set(0, 0.205, 0.276);
    smile.rotation.z = Math.PI;
    this.headGroup.add(smile);

    // ==================== GROUND CONTACT SHADOW ====================
    const shadowGeo = new THREE.CircleGeometry(0.36, 18);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: '#0D1B16',
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    this.ownDisposables.push(shadowGeo, shadowMat);
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.028;
    scene.add(this.contactShadow);

    // ==================== ZERO-ALLOCATION DUST PUFF POOL ====================
    const dustGeo = new THREE.SphereGeometry(0.11, 7, 6);
    const dustMat = new THREE.MeshBasicMaterial({
      color: '#F5EFE1',
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    this.ownDisposables.push(dustGeo, dustMat);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(dustGeo, dustMat);
      m.visible = false;
      this.dustGroup.add(m);
      this.dustPool.push({ mesh: m, vel: new THREE.Vector3(), age: 0, life: 0.45, active: false });
    }
    scene.add(this.dustGroup);
    scene.add(this.root);

    // ==================== PROJECTED EMOTE BUBBLE ====================
    this.emoteEl = document.createElement('div');
    this.emoteEl.className =
      'avatar-emote-bubble pointer-events-none absolute top-0 left-0 whitespace-nowrap rounded-full border-[1.5px] border-[var(--emerald)] bg-[var(--paper-solid)] px-[11px] py-[5px] font-sans text-[0.76rem] font-extrabold text-[var(--ink)] shadow-[var(--shadow-soft)] will-change-transform';
    this.emoteEl.hidden = true;
    labelsLayer.appendChild(this.emoteEl);
  }

  public triggerSquash(sx: number, sy: number) {
    this.squashX = sx;
    this.squashY = sy;
  }

  /** Immediately sets the rig into the flat sleeping pose on frame 1 (zero pop-in on boot). */
  public snapSleepingPose() {
    this.pelvisGroup.position.y = 0.24;
    this.pelvisGroup.rotation.x = -Math.PI * 0.5;
    this.torsoGroup.rotation.set(0, 0, 0);
    this.headGroup.rotation.set(0, 0, 0.1);
    this.leftLegPivot.rotation.set(0.05, 0, 0);
    this.rightLegPivot.rotation.set(-0.05, 0, 0);
    this.leftArmPivot.rotation.set(-0.24, 0, 0.16);
    this.rightArmPivot.rotation.set(-0.34, 0, -0.16);
    this.leftEyeGroup.scale.y = 0.14;
    this.rightEyeGroup.scale.y = 0.14;
    this.contactShadow.visible = false;
  }

  public spawnDustBurst(worldPos: THREE.Vector3, count = 3, speed = 1.2) {
    let spawned = 0;
    for (let i = 0; i < this.dustPool.length && spawned < count; i++) {
      const p = this.dustPool[i];
      if (p.active) continue;
      p.active = true;
      p.age = 0;
      p.life = 0.34 + Math.random() * 0.18;
      const angle = Math.random() * Math.PI * 2;
      p.mesh.position.set(
        worldPos.x + Math.cos(angle) * 0.16,
        worldPos.y + 0.09,
        worldPos.z + Math.sin(angle) * 0.16,
      );
      p.vel.set(Math.cos(angle) * speed * (0.4 + Math.random() * 0.6), 0.7 + Math.random() * 0.5, Math.sin(angle) * speed * (0.4 + Math.random() * 0.6));
      p.mesh.scale.setScalar(0.55);
      p.mesh.visible = true;
      spawned++;
    }
  }

  public triggerEmoteSpeech(customText?: string) {
    const line = customText ?? EMOTE_LINES[this.emoteIndex++ % EMOTE_LINES.length];
    this.emoteEl.textContent = line;
    this.emoteEl.hidden = false;
    this.emoteBubbleVisible = true;
    this.emoteBubbleTimer = 1.75;
  }

  public updateVisuals(
    dt: number,
    elapsed: number,
    state: AvatarAnimState,
    speedRatio: number,
    groundY: number,
    rollProgress: number,
    camera: THREE.PerspectiveCamera,
    viewportW: number,
    viewportH: number,
    bedGetUpProgress = 0,
  ) {
    // 1. Recover squash & stretch smoothly
    const rec = 1 - Math.exp(-12 * dt);
    this.squashX += (1 - this.squashX) * rec;
    this.squashY += (1 - this.squashY) * rec;
    this.squashPivot.scale.set(this.squashX, this.squashY, this.squashX);

    // 2. Eye blink / sleeping closed eyelids animation
    if (state === 'sleeping_in_bed') {
      this.leftEyeGroup.scale.y = 0.14;
      this.rightEyeGroup.scale.y = 0.14;
    } else if (state === 'getting_up_from_bed' && bedGetUpProgress < 0.35) {
      const openT = Math.min(1, bedGetUpProgress / 0.35);
      const eyeY = 0.14 + 0.86 * openT;
      this.leftEyeGroup.scale.y = eyeY;
      this.rightEyeGroup.scale.y = eyeY;
    } else {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        this.blinkProgress += dt * 9.5;
        if (this.blinkProgress >= Math.PI) {
          this.blinkProgress = 0;
          this.blinkTimer = 2.6 + Math.random() * 2.2;
        }
        const eyeScaleY = Math.max(0.12, 1 - Math.sin(this.blinkProgress));
        this.leftEyeGroup.scale.y = eyeScaleY;
        this.rightEyeGroup.scale.y = eyeScaleY;
      } else if (this.leftEyeGroup.scale.y !== 1) {
        this.leftEyeGroup.scale.y = 1;
        this.rightEyeGroup.scale.y = 1;
      }
    }

    // 3. Locomotion procedural poses
    let targetPelvisY = 0.44;
    let targetPelvisPitch = 0;
    let targetTorsoPitch = 0;
    let targetTorsoTwist = 0;
    let targetHeadYaw = 0;
    let targetHeadTilt = 0;
    let lLeg = 0;
    let rLeg = 0;
    let lArmX = 0;
    let rArmX = 0;
    let lArmZ = 0.1;
    let rArmZ = -0.1;
    let targetBagSway = 0;

    if (state === 'walk' || state === 'sprint') {
      const isSprint = state === 'sprint';
      const freq = isSprint ? 14.5 : 9.4;
      this.walkPhase += dt * freq * Math.max(0.45, speedRatio);
      const s = Math.sin(this.walkPhase);
      const c = Math.abs(Math.cos(this.walkPhase));
      const amp = isSprint ? 0.85 : 0.54;

      targetPelvisY = 0.44 + c * (isSprint ? 0.085 : 0.048);
      targetTorsoPitch = isSprint ? 0.24 : 0.08;
      targetTorsoTwist = s * (isSprint ? 0.14 : 0.08);
      targetHeadYaw = -targetTorsoTwist * 0.5;
      targetHeadTilt = s * (isSprint ? 0.06 : 0.035);

      lLeg = s * amp;
      rLeg = -s * amp;
      lArmX = -s * amp * 0.92;
      rArmX = s * amp * 0.92;
      lArmZ = isSprint ? 0.18 : 0.12;
      rArmZ = isSprint ? -0.18 : -0.12;
      targetBagSway = (isSprint ? 0.28 : 0.12) + Math.sin(this.walkPhase * 2) * (isSprint ? 0.1 : 0.04);

      if (isSprint) {
        this.sprintDustTimer -= dt;
        if (this.sprintDustTimer <= 0) {
          this.sprintDustTimer = 0.16;
          this.spawnDustBurst(this.root.position, 1, 0.9);
        }
      }
    } else if (state === 'jump_up' || state === 'fall') {
      const rising = state === 'jump_up';
      targetPelvisY = 0.45;
      targetTorsoPitch = rising ? -0.06 : 0.12;
      lLeg = rising ? -0.58 : -0.28;
      rLeg = rising ? 0.36 : 0.18;
      lArmX = rising ? -1.45 : -2.1;
      rArmX = rising ? -1.45 : -2.1;
      lArmZ = 0.38;
      rArmZ = -0.38;
      targetBagSway = rising ? 0.35 : -0.22;
    } else if (state === 'crouch') {
      targetPelvisY = 0.26;
      targetTorsoPitch = 0.28;
      if (speedRatio > 0.05) {
        this.walkPhase += dt * 7.2;
        const s = Math.sin(this.walkPhase);
        lLeg = -0.42 + s * 0.36;
        rLeg = -0.42 - s * 0.36;
        lArmX = -0.25 - s * 0.28;
        rArmX = -0.25 + s * 0.28;
      } else {
        lLeg = -0.45;
        rLeg = -0.45;
        lArmX = -0.22;
        rArmX = -0.22;
      }
      targetBagSway = 0.22;
    } else if (state === 'roll') {
      targetPelvisY = 0.32;
      targetPelvisPitch = rollProgress * Math.PI * 2;
      lLeg = -0.85;
      rLeg = -0.85;
      lArmX = -1.1;
      rArmX = -1.1;
    } else if (state === 'emote') {
      targetPelvisY = 0.44 + Math.abs(Math.sin(elapsed * 8.0)) * 0.09;
      targetTorsoTwist = Math.sin(elapsed * 6.0) * 0.12;
      targetHeadTilt = Math.sin(elapsed * 7.0) * 0.14;
      rArmX = -2.45;
      rArmZ = -0.35 + Math.sin(elapsed * 16.0) * 0.36;
      lArmZ = 0.22;
    } else if (state === 'serve') {
      // Friendly handover forward lean + extending both arms to hand order to customer
      targetPelvisY = 0.43 + Math.sin(elapsed * 6.0) * 0.02;
      targetTorsoPitch = 0.2;
      targetTorsoTwist = Math.sin(elapsed * 4.5) * 0.06;
      targetHeadTilt = Math.sin(elapsed * 8.0) * 0.08;
      lArmX = -0.82;
      rArmX = -1.24 + Math.sin(elapsed * 10.0) * 0.14;
      lArmZ = 0.14;
      rArmZ = -0.14;
      targetBagSway = 0.18;
    } else if (state === 'chat') {
      // Animated conversational gesture pose while talking with NPCs/customers
      targetPelvisY = 0.44 + Math.sin(elapsed * 4.0) * 0.02;
      targetTorsoTwist = Math.sin(elapsed * 4.5) * 0.14;
      targetHeadYaw = Math.sin(elapsed * 3.2) * 0.18;
      targetHeadTilt = Math.cos(elapsed * 4.0) * 0.1;
      rArmX = -0.78 + Math.sin(elapsed * 9.0) * 0.32;
      lArmX = -0.45 + Math.cos(elapsed * 7.0) * 0.22;
      lArmZ = 0.18;
      rArmZ = -0.18;
    } else if (state === 'push_walk' || state === 'push_idle') {
      const moving = state === 'push_walk';
      if (moving) {
        this.walkPhase += dt * 7.4 * Math.max(0.45, speedRatio);
        const s = Math.sin(this.walkPhase);
        const c = Math.abs(Math.cos(this.walkPhase));
        targetPelvisY = 0.42 + c * 0.036;
        targetTorsoPitch = 0.24;
        targetTorsoTwist = s * 0.05;
        targetHeadTilt = s * 0.03;
        lLeg = s * 0.46;
        rLeg = -s * 0.46;
        targetBagSway = 0.16 + Math.sin(this.walkPhase * 2) * 0.04;
      } else {
        targetPelvisY = 0.43 + Math.sin(elapsed * 2.2) * 0.01;
        targetTorsoPitch = 0.14;
        targetHeadYaw = Math.sin(elapsed * 1.1) * 0.12;
        targetBagSway = 0.08;
      }
      // Both arms stretched forward holding gerobak handles
      lArmX = -1.16;
      rArmX = -1.16;
      lArmZ = 0.08;
      rArmZ = -0.08;
    } else if (state === 'ring_bell') {
      // One hand holds cart handle while right hand shakes vendor bell/lonceng!
      targetPelvisY = 0.44 + Math.abs(Math.sin(elapsed * 10.0)) * 0.03;
      targetTorsoPitch = 0.12;
      targetTorsoTwist = -0.14;
      targetHeadTilt = Math.sin(elapsed * 14.0) * 0.09;
      lArmX = -1.1;
      lArmZ = 0.08;
      rArmX = -2.15 + Math.sin(elapsed * 24.0) * 0.35;
      rArmZ = -0.25 + Math.cos(elapsed * 22.0) * 0.22;
    } else if (state === 'sleeping_in_bed') {
      // Lying flat on mattress facing upward, head resting on pillow, gentle breathing!
      targetPelvisY = 0.24 + Math.sin(elapsed * 1.9) * 0.012;
      targetPelvisPitch = -Math.PI * 0.5;
      targetTorsoPitch = Math.sin(elapsed * 1.9) * 0.03;
      targetHeadYaw = Math.sin(elapsed * 0.7) * 0.08;
      targetHeadTilt = 0.1;
      lLeg = 0.05;
      rLeg = -0.05;
      lArmX = -0.24;
      rArmX = -0.34;
      lArmZ = 0.16;
      rArmZ = -0.16;
    } else if (state === 'getting_up_from_bed') {
      if (bedGetUpProgress < 0.42) {
        // Phase 1: Sit up smoothly on mattress from lying down
        const t = bedGetUpProgress / 0.42;
        const s = t * t * (3 - 2 * t);
        targetPelvisY = 0.25 + s * 0.14;
        targetPelvisPitch = -Math.PI * 0.5 * (1 - s);
        targetTorsoPitch = 0.08 * s;
        lLeg = -0.82 * s;
        rLeg = -0.82 * s;
        lArmX = -0.32 - 1.35 * s;
        rArmX = -0.45 - 1.25 * s;
        lArmZ = 0.16 + 0.14 * s;
        rArmZ = -0.16 - 0.14 * s;
      } else if (bedGetUpProgress < 0.84) {
        // Phase 2: Hop gracefully down from mattress onto rug
        const t = (bedGetUpProgress - 0.42) / 0.42;
        targetPelvisY = 0.44;
        targetPelvisPitch = 0;
        targetTorsoPitch = 0.14;
        lLeg = -0.35 + t * 0.35;
        rLeg = 0.22 - t * 0.22;
        lArmX = -0.65;
        rArmX = -0.65;
        lArmZ = 0.3;
        rArmZ = -0.3;
      } else {
        // Phase 3: Big refreshed morning stretch standing beside bed!
        targetPelvisY = 0.44 + Math.sin(elapsed * 3.0) * 0.015;
        targetPelvisPitch = 0;
        targetTorsoPitch = -0.08;
        targetHeadTilt = Math.sin(elapsed * 2.5) * 0.08;
        lArmX = -2.1;
        rArmX = -2.1;
        lArmZ = 0.36;
        rArmZ = -0.36;
      }
    } else if (state === 'wake_up') {
      // Gentle morning stretch beside bed
      targetPelvisY = 0.43 + Math.sin(elapsed * 2.1) * 0.015;
      targetTorsoPitch = -0.06;
      targetHeadYaw = Math.sin(elapsed * 1.4) * 0.16;
      targetHeadTilt = Math.sin(elapsed * 1.8) * 0.08;
      lArmX = -1.75 + Math.sin(elapsed * 2.6) * 0.15;
      rArmX = -1.75 + Math.sin(elapsed * 2.6) * 0.15;
      lArmZ = 0.32;
      rArmZ = -0.32;
    } else if (state === 'startle') {
      // Recoil shock pose on vehicle bump / klakson
      targetPelvisY = 0.44 + Math.abs(Math.sin(elapsed * 18.0)) * 0.07;
      targetTorsoPitch = -0.22;
      targetHeadTilt = Math.sin(elapsed * 20.0) * 0.15;
      lArmX = -1.85;
      rArmX = -1.85;
      lArmZ = 0.48;
      rArmZ = -0.48;
      lLeg = -0.18;
      rLeg = 0.22;
      targetBagSway = -0.35;
    } else {
      // Cozy breathing & curious looking around in Idle
      targetPelvisY = 0.44 + Math.sin(elapsed * 2.6) * 0.015;
      targetHeadYaw = Math.sin(elapsed * 0.9) * 0.14;
      lArmZ = 0.09 + Math.sin(elapsed * 2.2) * 0.03;
      rArmZ = -0.09 - Math.sin(elapsed * 2.2) * 0.03;
    }

    const poseBlend = 1 - Math.exp(-16 * dt);
    this.pelvisGroup.position.y += (targetPelvisY - this.pelvisGroup.position.y) * poseBlend;
    if (state === 'roll' || state === 'sleeping_in_bed' || state === 'getting_up_from_bed') {
      this.pelvisGroup.rotation.x =
        state === 'roll'
          ? targetPelvisPitch
          : this.pelvisGroup.rotation.x + (targetPelvisPitch - this.pelvisGroup.rotation.x) * (1 - Math.exp(-12 * dt));
    } else {
      this.pelvisGroup.rotation.x *= 1 - poseBlend;
    }
    this.torsoGroup.rotation.x += (targetTorsoPitch - this.torsoGroup.rotation.x) * poseBlend;
    this.torsoGroup.rotation.y += (targetTorsoTwist - this.torsoGroup.rotation.y) * poseBlend;
    this.headGroup.rotation.y += (targetHeadYaw - this.headGroup.rotation.y) * poseBlend;
    this.headGroup.rotation.z += (targetHeadTilt - this.headGroup.rotation.z) * poseBlend;
    this.leftLegPivot.rotation.x += (lLeg - this.leftLegPivot.rotation.x) * poseBlend;
    this.rightLegPivot.rotation.x += (rLeg - this.rightLegPivot.rotation.x) * poseBlend;
    this.leftArmPivot.rotation.x += (lArmX - this.leftArmPivot.rotation.x) * poseBlend;
    this.rightArmPivot.rotation.x += (rArmX - this.rightArmPivot.rotation.x) * poseBlend;
    this.leftArmPivot.rotation.z += (lArmZ - this.leftArmPivot.rotation.z) * poseBlend;
    this.rightArmPivot.rotation.z += (rArmZ - this.rightArmPivot.rotation.z) * poseBlend;

    this.backpackSway += (targetBagSway - this.backpackSway) * (1 - Math.exp(-10 * dt));
    this.backpackGroup.rotation.x = this.backpackSway;

    // 4. Ground Contact Shadow tracking height above ground (hidden cleanly while lying on mattress!)
    this.contactShadow.visible = state !== 'sleeping_in_bed';
    const heightAboveGround = Math.max(0, this.root.position.y - groundY);
    this.contactShadow.position.set(this.root.position.x, groundY + 0.025, this.root.position.z);
    const shadowScale = Math.max(0.42, 1 - heightAboveGround * 0.24);
    this.contactShadow.scale.set(shadowScale, shadowScale, 1);
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.08, 0.32 - heightAboveGround * 0.1);

    // 5. Update pooled dust puffs (zero alloc!)
    for (let i = 0; i < this.dustPool.length; i++) {
      const p = this.dustPool[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const t = p.age / p.life;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(Math.max(0, 1 - 4.5 * dt));
      const s = 0.55 + t * 1.15;
      p.mesh.scale.setScalar(s * (1 - t * 0.65));
    }

    // 6. Update floating emote speech bubble (only when active)
    if (this.emoteBubbleVisible) {
      this.emoteBubbleTimer -= dt;
      if (this.emoteBubbleTimer <= 0) {
        this.emoteEl.hidden = true;
        this.emoteBubbleVisible = false;
      } else {
        this.scratchProj.set(this.root.position.x, this.root.position.y + 1.62, this.root.position.z);
        this.scratchProj.project(camera);
        if (this.scratchProj.z < 1) {
          const sx = (this.scratchProj.x * 0.5 + 0.5) * viewportW;
          const sy = (-this.scratchProj.y * 0.5 + 0.5) * viewportH;
          this.emoteEl.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -100%)`;
        }
      }
    }
  }

  public dispose(scene: THREE.Scene) {
    scene.remove(this.root, this.contactShadow, this.dustGroup);
    for (const d of this.ownDisposables) d.dispose();
    this.ownDisposables.length = 0;
    this.emoteEl.remove();
  }
}
