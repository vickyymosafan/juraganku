import * as THREE from 'three';
import type { MaterialLibrary } from '../materials';

interface DustParticle {
  active: boolean;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  baseScale: number;
  isSparkle: boolean;
}

/**
 * Pooled, Zero-GC 3D Construction VFX System for 60 FPS mobile cinematics:
 * - Instanced steel scaffolding posts + striped yellow/black construction planks
 * - 48 pooled volumetric dust & golden celebration sparkle puffs (1 InstancedMesh draw call)
 * - Animated metallic rolling-shutter door for newly unlocked Ruko bays
 * All meshes hide completely (`visible = false`) when idle so normal gameplay adds 0 draw calls!
 */
export class ConstructionVfx {
  public readonly group = new THREE.Group();

  private postInst: THREE.InstancedMesh;
  private plankInst: THREE.InstancedMesh;
  private puffInst: THREE.InstancedMesh;
  private shutterMesh: THREE.Mesh;

  private postGeo: THREE.CylinderGeometry;
  private plankGeo: THREE.BoxGeometry;
  private puffGeo: THREE.IcosahedronGeometry;
  private shutterGeo: THREE.BoxGeometry;

  private postMat: THREE.MeshStandardMaterial;
  private plankMat: THREE.MeshStandardMaterial;
  private puffMat: THREE.MeshStandardMaterial;

  private particles: DustParticle[] = [];
  private scaffoldActive = false;
  private scaffoldCenter = new THREE.Vector3();
  private scaffoldW = 6;
  private scaffoldD = 5;
  private scaffoldH = 4;
  private dustEmitAccum = 0;

  private shutterActive = false;
  private shutterTimer = 0;
  private shutterDuration = 1.35;
  private shutterBasePos = new THREE.Vector3();
  private readonly shutterHeight = 2.04;

  // Scratch transforms (zero per-frame heap allocation)
  private scratchMat = new THREE.Matrix4();
  private scratchPos = new THREE.Vector3();
  private scratchScale = new THREE.Vector3();
  private scratchQuat = new THREE.Quaternion();
  private scratchEuler = new THREE.Euler();
  private scratchCol = new THREE.Color();

  constructor(scene: THREE.Scene, mats: MaterialLibrary) {
    this.group.name = 'construction_vfx_pool';

    this.postGeo = new THREE.CylinderGeometry(0.055, 0.06, 1, 6);
    this.postMat = new THREE.MeshStandardMaterial({
      color: '#475569',
      roughness: 0.48,
      metalness: 0.65,
    });
    this.postInst = new THREE.InstancedMesh(this.postGeo, this.postMat, 24);
    this.postInst.frustumCulled = false;
    this.postInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.postInst.visible = false;

    this.plankGeo = new THREE.BoxGeometry(1, 0.16, 0.14);
    this.plankMat = new THREE.MeshStandardMaterial({
      color: '#F59E0B',
      roughness: 0.62,
      metalness: 0.12,
    });
    this.plankInst = new THREE.InstancedMesh(this.plankGeo, this.plankMat, 16);
    this.plankInst.frustumCulled = false;
    this.plankInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.plankInst.visible = false;

    this.puffGeo = new THREE.IcosahedronGeometry(0.42, 1);
    this.puffMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.92,
      metalness: 0.02,
      transparent: true,
      opacity: 0.78,
    });
    this.puffInst = new THREE.InstancedMesh(this.puffGeo, this.puffMat, 48);
    this.puffInst.frustumCulled = false;
    this.puffInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.puffInst.setColorAt(0, new THREE.Color('#F5EFE4'));
    if (this.puffInst.instanceColor) this.puffInst.instanceColor.needsUpdate = true;
    this.puffInst.visible = false;

    this.shutterGeo = new THREE.BoxGeometry(3.92, this.shutterHeight, 0.16);
    this.shutterMesh = new THREE.Mesh(this.shutterGeo, mats.matRollingDoor);
    this.shutterMesh.visible = false;

    this.group.add(this.postInst, this.plankInst, this.puffInst, this.shutterMesh);
    scene.add(this.group);

    for (let i = 0; i < 48; i++) {
      this.particles.push({
        active: false,
        px: 0,
        py: -100,
        pz: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 1,
        baseScale: 0.5,
        isSparkle: false,
      });
    }
  }

  public startScaffolding(center: THREE.Vector3, width: number, depth: number, height: number) {
    this.scaffoldActive = true;
    this.scaffoldCenter.copy(center);
    this.scaffoldW = Math.max(3.2, width);
    this.scaffoldD = Math.max(2.8, depth);
    this.scaffoldH = Math.max(2.6, height);
    this.dustEmitAccum = 0;
    this.postInst.visible = true;
    this.plankInst.visible = true;
    this.updateScaffoldingProgress(0.05);
    this.emitDustRing(center, Math.max(width, depth) * 0.45, 16, false);
  }

  public updateScaffoldingProgress(progress: number) {
    if (!this.scaffoldActive) return;
    // Rise smoothly 0..0.2, hold 0.2..0.78, drop down cleanly 0.78..0.95
    let visFactor = 1;
    if (progress < 0.2) {
      visFactor = Math.max(0.05, progress / 0.2);
    } else if (progress > 0.78) {
      visFactor = Math.max(0, 1 - (progress - 0.78) / 0.16);
    }
    if (visFactor <= 0.02) {
      this.postInst.visible = false;
      this.plankInst.visible = false;
      return;
    }

    const hw = this.scaffoldW * 0.54;
    const hd = this.scaffoldD * 0.54;
    const h = this.scaffoldH * visFactor;
    const cx = this.scaffoldCenter.x;
    const cy = this.scaffoldCenter.y;
    const cz = this.scaffoldCenter.z;

    let pIdx = 0;
    const postCoords: [number, number][] = [
      [-hw, -hd],
      [0, -hd],
      [hw, -hd],
      [-hw, hd],
      [0, hd],
      [hw, hd],
      [-hw, 0],
      [hw, 0],
    ];
    this.scratchQuat.identity();
    for (const [ox, oz] of postCoords) {
      if (pIdx >= 24) break;
      this.scratchPos.set(cx + ox, cy + h * 0.5, cz + oz);
      this.scratchScale.set(1, h, 1);
      this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
      this.postInst.setMatrixAt(pIdx++, this.scratchMat);
    }
    this.postInst.count = pIdx;
    this.postInst.instanceMatrix.needsUpdate = true;

    let bIdx = 0;
    const tiers = h > 5.0 ? [0.35, 0.72] : [0.55];
    for (const tier of tiers) {
      const ty = cy + h * tier;
      // Front & Back horizontal planks
      for (const sz of [-hd, hd]) {
        if (bIdx >= 16) break;
        this.scratchPos.set(cx, ty, cz + sz);
        this.scratchQuat.identity();
        this.scratchScale.set(hw * 2.04, 1, 1);
        this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
        this.plankInst.setMatrixAt(bIdx++, this.scratchMat);
      }
      // Left & Right horizontal planks
      this.scratchEuler.set(0, Math.PI / 2, 0);
      this.scratchQuat.setFromEuler(this.scratchEuler);
      for (const sx of [-hw, hw]) {
        if (bIdx >= 16) break;
        this.scratchPos.set(cx + sx, ty, cz);
        this.scratchScale.set(hd * 2.04, 1, 1);
        this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
        this.plankInst.setMatrixAt(bIdx++, this.scratchMat);
      }
    }
    this.plankInst.count = bIdx;
    this.plankInst.instanceMatrix.needsUpdate = true;
  }

  public stopScaffolding() {
    this.scaffoldActive = false;
    this.postInst.visible = false;
    this.plankInst.visible = false;
  }

  public startRollingDoor(worldDoorCenter: THREE.Vector3) {
    this.shutterActive = true;
    this.shutterTimer = 0;
    this.shutterBasePos.copy(worldDoorCenter);
    this.shutterMesh.visible = true;
    this.shutterMesh.scale.set(1, 1, 1);
    this.shutterMesh.position.copy(worldDoorCenter);
    this.emitDustRing(worldDoorCenter, 1.3, 10, true);
  }

  public burstCelebrate(center: THREE.Vector3, radius = 3.2) {
    this.emitDustRing(center, radius, 20, true);
  }

  public emitDustRing(center: THREE.Vector3, radius: number, count: number, isSparkle: boolean) {
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < count; i++) {
      const p = this.particles[i];
      if (p.active) continue;
      const ang = (spawned / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.45;
      const rad = radius * (0.45 + Math.random() * 0.65);
      p.active = true;
      p.age = 0;
      p.life = isSparkle ? 0.95 + Math.random() * 0.45 : 0.85 + Math.random() * 0.55;
      p.px = center.x + Math.cos(ang) * rad;
      p.py = center.y + (isSparkle ? 1.1 + Math.random() * 1.4 : 0.25 + Math.random() * 0.5);
      p.pz = center.z + Math.sin(ang) * rad;
      p.vx = Math.cos(ang) * (isSparkle ? 1.6 + Math.random() * 1.4 : 0.65 + Math.random() * 0.75);
      p.vy = isSparkle ? 2.4 + Math.random() * 2.2 : 1.05 + Math.random() * 1.15;
      p.vz = Math.sin(ang) * (isSparkle ? 1.6 + Math.random() * 1.4 : 0.65 + Math.random() * 0.75);
      p.baseScale = isSparkle ? 0.34 + Math.random() * 0.22 : 0.68 + Math.random() * 0.65;
      p.isSparkle = isSparkle;
      spawned++;
    }
    if (spawned > 0) this.puffInst.visible = true;
  }

  public clearImmediate() {
    this.stopScaffolding();
    this.shutterActive = false;
    this.shutterMesh.visible = false;
    for (const p of this.particles) p.active = false;
    this.puffInst.visible = false;
    this.puffInst.count = 0;
  }

  public update(dt: number) {
    const clampedDt = Math.min(dt, 0.08);

    // Emit gentle ongoing construction dust while scaffolding stands
    if (this.scaffoldActive && this.postInst.visible) {
      this.dustEmitAccum += clampedDt;
      if (this.dustEmitAccum >= 0.22) {
        this.dustEmitAccum = 0;
        this.emitDustRing(this.scaffoldCenter, Math.max(this.scaffoldW, this.scaffoldD) * 0.42, 4, false);
      }
    }

    // Animate rolling-shutter door rolling upward cleanly into shutter housing
    if (this.shutterActive) {
      this.shutterTimer += clampedDt;
      const t = Math.min(1, this.shutterTimer / this.shutterDuration);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const sy = Math.max(0.04, 1 - eased * 0.96);
      const topY = this.shutterBasePos.y + this.shutterHeight * 0.5;
      this.shutterMesh.scale.set(1, sy, 1);
      this.shutterMesh.position.set(
        this.shutterBasePos.x,
        topY - (this.shutterHeight * sy) * 0.5,
        this.shutterBasePos.z,
      );
      if (t >= 1) {
        this.shutterActive = false;
        this.shutterMesh.visible = false;
      }
    }

    // Update pooled dust & sparkle particles
    if (!this.puffInst.visible) return;
    let activeCount = 0;
    this.scratchQuat.identity();
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.age += clampedDt;
      if (p.age >= p.life) {
        p.active = false;
        continue;
      }
      const norm = p.age / p.life;
      p.px += p.vx * clampedDt;
      p.py += p.vy * clampedDt;
      p.pz += p.vz * clampedDt;
      p.vy += (p.isSparkle ? -4.2 : -0.35) * clampedDt;

      const env = norm < 0.25 ? norm / 0.25 : Math.max(0, 1 - (norm - 0.25) / 0.75);
      const sc = p.baseScale * (p.isSparkle ? env : 0.45 + norm * 1.05) * (env > 0.02 ? env : 0.02);
      this.scratchPos.set(p.px, p.py, p.pz);
      this.scratchScale.set(sc, sc, sc);
      this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
      this.puffInst.setMatrixAt(activeCount, this.scratchMat);
      this.scratchCol.set(p.isSparkle ? '#FDE047' : '#EFE7D8');
      this.puffInst.setColorAt(activeCount, this.scratchCol);
      activeCount++;
    }
    this.puffInst.count = activeCount;
    if (activeCount > 0) {
      this.puffInst.instanceMatrix.needsUpdate = true;
      if (this.puffInst.instanceColor) this.puffInst.instanceColor.needsUpdate = true;
    } else {
      this.puffInst.visible = false;
    }
  }

  public dispose() {
    this.postGeo.dispose();
    this.plankGeo.dispose();
    this.puffGeo.dispose();
    this.shutterGeo.dispose();
    this.postMat.dispose();
    this.plankMat.dispose();
    this.puffMat.dispose();
    this.group.parent?.remove(this.group);
  }
}
