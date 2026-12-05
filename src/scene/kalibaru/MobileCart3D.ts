import * as THREE from 'three';
import type { Vec3Like } from '../../game/kalibaru/types';
import { disposeGroupChildren, type MaterialLibrary } from '../materials';

/**
 * 3D Mobile Cart (`Gerobak Keliling Nusantara`) + Expanding 3D Sound Wave Ring (Blueprint v1.1):
 * - Wooden body, striped canopy, glass gorengan etalase, thermos, rear push handles
 * - Live visual stock indicator inside etalase scaled to remaining stock ratio
 * - Rotating spoked main wheels + front caster driven by travelled distance
 * - Context7 Three.js RingGeometry + ShaderMaterial (AdditiveBlending, depthWrite: false)
 *   expanding cleanly to `bell_sound_radius` (10.5m) on `OnBellRung` with full resource disposal
 */
export class MobileCart3D {
  public readonly group = new THREE.Group();
  private readonly leftWheel = new THREE.Group();
  private readonly rightWheel = new THREE.Group();
  private readonly frontWheel = new THREE.Group();
  private readonly stockItemsGroup = new THREE.Group();
  private readonly cartBeacon: THREE.Mesh;

  // Expanding Sound Wave Ring (Context7 RingGeometry + ShaderMaterial)
  private readonly soundWaveMesh: THREE.Mesh;
  private readonly soundWaveUniforms: {
    uProgress: { value: number };
    uColor: { value: THREE.Color };
  };
  private soundWaveAge = -1;
  private soundWaveDuration = 1.15;
  private soundWaveMaxRadius = 10.5;
  private lastVisibleStockCount = -1;

  private readonly ownDisposables: { dispose: () => void }[] = [];

  constructor(scene: THREE.Scene, mats: MaterialLibrary) {
    this.group.name = 'mobile_cart_keliling';

    // 1. Cart Wooden Chassis & Counter
    const body = new THREE.Mesh(mats.box(1.06, 0.72, 1.48), mats.matWood);
    body.position.set(0, 0.68, 0);
    body.castShadow = true;
    body.receiveShadow = true;

    const lowerTrim = new THREE.Mesh(mats.box(1.12, 0.1, 1.54), mats.matWoodDark);
    lowerTrim.position.set(0, 0.34, 0);

    const counterTop = new THREE.Mesh(mats.box(1.14, 0.08, 1.56), mats.matWoodDark);
    counterTop.position.set(0, 1.08, 0);
    counterTop.castShadow = true;

    // 4 Canopy Corner Posts + Striped Nusantara Awning
    for (const [px, pz] of [
      [-0.49, -0.68],
      [0.49, -0.68],
      [-0.49, 0.68],
      [0.49, 0.68],
    ]) {
      const post = new THREE.Mesh(mats.box(0.06, 0.92, 0.06), mats.matWoodDark);
      post.position.set(px, 1.54, pz);
      post.castShadow = true;
      this.group.add(post);
    }

    const canopy = new THREE.Mesh(
      mats.box(1.26, 0.09, 1.72),
      mats.awning('#D97706', '#FFF8EC'),
    );
    canopy.position.set(0, 2.02, 0);
    canopy.castShadow = true;

    // Side Signboard ("GEROBAK KALIBARU")
    const signBoard = new THREE.Mesh(
      mats.box(0.06, 0.34, 1.32),
      mats.sign('mobile_cart_side_sign', 'GEROBAK KALIBARU', 'KOPI · GORENGAN · MIE', '#175C48', '#FFFFFF', '#FDE047'),
    );
    signBoard.position.set(0.55, 1.82, 0);

    // Glass Gorengan Etalase + Dynamic Stock Visual Group
    const etalaseGlass = new THREE.Mesh(mats.box(0.52, 0.44, 0.68), mats.matGlassClear);
    etalaseGlass.position.set(0.18, 1.34, 0.28);
    const etalaseTray = new THREE.Mesh(mats.box(0.46, 0.03, 0.62), mats.matChrome);
    etalaseTray.position.set(0.18, 1.14, 0.28);

    // Blue Termos Es + Small Kettle + Kentongan/Bell hanging on front post
    const termos = new THREE.Mesh(mats.cyl(0.15, 0.14, 0.38, 12), mats.solid('#0284C7', 0.32, 0.1));
    termos.position.set(-0.26, 1.31, 0.36);
    termos.castShadow = true;
    const termosLid = new THREE.Mesh(mats.cyl(0.16, 0.16, 0.05, 12), mats.matWhite);
    termosLid.position.set(-0.26, 1.52, 0.36);

    const pot = new THREE.Mesh(mats.cyl(0.18, 0.16, 0.24, 12), mats.matChrome);
    pot.position.set(-0.18, 1.24, -0.34);

    const bellObj = new THREE.Mesh(mats.cyl(0.05, 0.075, 0.14, 10), mats.matBrass);
    bellObj.position.set(0.52, 1.56, 0.64);

    // Rear Push Handles (-Z side, where the avatar stands and pushes toward +Z!)
    const handleL = new THREE.Mesh(mats.cyl(0.028, 0.028, 0.42, 8), mats.matWoodDark);
    handleL.rotation.x = Math.PI / 2;
    handleL.position.set(-0.36, 0.98, -0.92);
    const handleR = new THREE.Mesh(mats.cyl(0.028, 0.028, 0.42, 8), mats.matWoodDark);
    handleR.rotation.x = Math.PI / 2;
    handleR.position.set(0.36, 0.98, -0.92);
    const handleBar = new THREE.Mesh(mats.cyl(0.026, 0.026, 0.78, 8), mats.matBrass);
    handleBar.rotation.z = Math.PI / 2;
    handleBar.position.set(0, 0.98, -1.1);

    // 2. Spoked Main Wheels + Front Support Wheel
    const buildWheel = (target: THREE.Group, radius: number, x: number, y: number, z: number) => {
      target.position.set(x, y, z);
      const tireGeo = new THREE.TorusGeometry(radius, 0.045, 8, 18);
      this.ownDisposables.push(tireGeo);
      const tire = new THREE.Mesh(tireGeo, mats.matRubber);
      tire.rotation.y = Math.PI / 2;
      tire.castShadow = true;

      const hub = new THREE.Mesh(mats.cyl(0.055, 0.055, 0.09, 8), mats.matDarkMetal);
      hub.rotation.z = Math.PI / 2;

      const spokeA = new THREE.Mesh(mats.box(0.025, radius * 1.9, 0.03), mats.matWoodDark);
      const spokeB = new THREE.Mesh(mats.box(0.025, 0.03, radius * 1.9), mats.matWoodDark);
      target.add(tire, hub, spokeA, spokeB);
      this.group.add(target);
    };

    buildWheel(this.leftWheel, 0.34, -0.6, 0.34, -0.05);
    buildWheel(this.rightWheel, 0.34, 0.6, 0.34, -0.05);
    buildWheel(this.frontWheel, 0.16, 0, 0.16, 0.62);

    // Stock Visual Meshes inside Etalase (up to 9 visible pieces)
    const snackMat = mats.solid('#E58E1A', 0.62);
    for (let i = 0; i < 9; i++) {
      const piece = new THREE.Mesh(mats.sphere(0.065, 7, 6), snackMat);
      piece.scale.set(1.2, 0.65, 0.95);
      piece.position.set(
        0.04 + (i % 3) * 0.14,
        1.2 + Math.floor(i / 3) * 0.085,
        0.08 + (i % 2) * 0.24,
      );
      this.stockItemsGroup.add(piece);
    }

    // Floating Indicator Beacon when cart is waiting to be grabbed
    const bGeo = new THREE.OctahedronGeometry(0.18, 0);
    const bMat = new THREE.MeshStandardMaterial({
      color: '#FDE047',
      emissive: new THREE.Color('#D97706'),
      emissiveIntensity: 0.72,
      roughness: 0.25,
    });
    this.ownDisposables.push(bGeo, bMat);
    this.cartBeacon = new THREE.Mesh(bGeo, bMat);
    this.cartBeacon.position.set(0, 2.45, 0);

    this.group.add(
      body,
      lowerTrim,
      counterTop,
      canopy,
      signBoard,
      etalaseGlass,
      etalaseTray,
      termos,
      termosLid,
      pot,
      bellObj,
      handleL,
      handleR,
      handleBar,
      this.stockItemsGroup,
      this.cartBeacon,
    );

    // 3. Expanding 3D Sound Wave Ring (Context7 RingGeometry + ShaderMaterial)
    const ringGeo = new THREE.RingGeometry(0.76, 1.0, 48);
    this.soundWaveUniforms = {
      uProgress: { value: 0 },
      uColor: { value: new THREE.Color('#FDE047') },
    };
    const ringMat = new THREE.ShaderMaterial({
      uniforms: this.soundWaveUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uProgress;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          float fade = (1.0 - smoothstep(0.15, 1.0, uProgress));
          float pulse = 0.65 + 0.35 * sin(uProgress * 18.0);
          gl_FragColor = vec4(uColor, fade * pulse * 0.78);
        }
      `,
    });
    this.ownDisposables.push(ringGeo, ringMat);
    this.soundWaveMesh = new THREE.Mesh(ringGeo, ringMat);
    this.soundWaveMesh.rotation.x = -Math.PI / 2;
    this.soundWaveMesh.visible = false;

    scene.add(this.group, this.soundWaveMesh);
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
    if (!visible) {
      this.soundWaveMesh.visible = false;
    }
  }

  public syncTransform(pos: Vec3Like, yaw: number, wheelRad: number, showGrabBeacon: boolean, elapsed: number): void {
    this.group.position.set(pos.x, pos.y, pos.z);
    this.group.rotation.y = yaw;
    this.leftWheel.rotation.x = wheelRad;
    this.rightWheel.rotation.x = wheelRad;
    this.frontWheel.rotation.x = wheelRad * 2.1;

    this.cartBeacon.visible = showGrabBeacon && this.group.visible;
    if (this.cartBeacon.visible) {
      this.cartBeacon.position.y = 2.45 + Math.sin(elapsed * 3.5) * 0.1;
      this.cartBeacon.rotation.y = elapsed * 1.9;
    }
  }

  public syncStockVisual(totalStock: number, maxRefStock = 18): void {
    const visibleCount = totalStock <= 0 ? 0 : Math.max(1, Math.min(9, Math.round((totalStock / Math.max(1, maxRefStock)) * 9)));
    if (visibleCount === this.lastVisibleStockCount) return;
    this.lastVisibleStockCount = visibleCount;
    this.stockItemsGroup.children.forEach((child, idx) => {
      child.visible = idx < visibleCount;
    });
  }

  public triggerSoundWave(origin: Vec3Like, radius: number): void {
    this.soundWaveMaxRadius = Math.max(4, radius);
    this.soundWaveAge = 0;
    this.soundWaveMesh.position.set(origin.x, origin.y + 0.12, origin.z);
    this.soundWaveMesh.scale.setScalar(0.6);
    this.soundWaveMesh.visible = this.group.visible;
    this.soundWaveUniforms.uProgress.value = 0;
  }

  public updateEffects(dt: number): void {
    if (this.soundWaveAge < 0) return;
    this.soundWaveAge += Math.max(0, dt);
    const p = this.soundWaveAge / this.soundWaveDuration;
    if (p >= 1) {
      this.soundWaveAge = -1;
      this.soundWaveMesh.visible = false;
      return;
    }
    const eased = 1 - Math.pow(1 - p, 2.2);
    const currentRadius = THREE.MathUtils.lerp(0.6, this.soundWaveMaxRadius, eased);
    this.soundWaveMesh.scale.setScalar(currentRadius);
    this.soundWaveUniforms.uProgress.value = p;
  }

  public dispose(scene: THREE.Scene): void {
    for (const d of this.ownDisposables) d.dispose();
    disposeGroupChildren(this.group);
    scene.remove(this.group, this.soundWaveMesh);
  }
}
