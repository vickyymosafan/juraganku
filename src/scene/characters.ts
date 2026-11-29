import * as THREE from 'three';
import { PARTNERS } from '../game/catalog';
import type { ActiveCustomerOrder, GameState, Interactive3DPick } from '../game/types';
import type { MaterialLibrary } from './materials';
import { disposeGroupChildren } from './materials';

interface AmbientWalker {
  x: number;
  z: number;
  rotY: number;
  targetX: number;
  targetZ: number;
  speed: number;
  phase: number;
  pauseTimer: number;
}

interface Vehicle {
  group: THREE.Group;
  laneZ: number;
  dir: 1 | -1;
  speed: number;
}

interface CoinParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  rotY: number;
}

export interface ActiveRushOrder {
  kind: 'ojol' | 'vip';
  group: THREE.Group;
  ring: THREE.Mesh;
  beacon: THREE.Mesh;
  active: boolean;
  timer: number;
  cooldown: number;
  position: THREE.Vector3;
}

interface QueuedActorSlot {
  orderId: string;
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  ring: THREE.Mesh;
  hitbox: THREE.Mesh;
  curPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  walkPhase: number;
}

interface StoryNpcRig {
  id: 'pak_harjo' | 'bu_rt' | 'bang_tigor' | 'mbak_rara';
  group: THREE.Group;
  beacon: THREE.Mesh;
}

const AMBIENT_COUNT = 12;

export class DistrictCharacters {
  public readonly group = new THREE.Group();
  public readonly interactivePicks: THREE.Object3D[] = [];
  public readonly rushOrder: ActiveRushOrder;

  private mats: MaterialLibrary;
  private walkers: AmbientWalker[] = [];
  private walkerLegsInst!: THREE.InstancedMesh;
  private walkerBodyInst!: THREE.InstancedMesh;
  private walkerHeadInst!: THREE.InstancedMesh;
  private walkerHairInst!: THREE.InstancedMesh;

  private queueGroup = new THREE.Group();
  private queueActors = new Map<string, QueuedActorSlot>();
  private queueHitboxes: THREE.Object3D[] = [];

  private crewGroup = new THREE.Group();
  private npcGroup = new THREE.Group();
  private storyNpcs: StoryNpcRig[] = [];

  private vehicles: Vehicle[] = [];
  private shadowCasters: THREE.Object3D[] = [];
  private coinsMesh: THREE.InstancedMesh;
  private coins: CoinParticle[] = [];
  private dummy = new THREE.Object3D();
  private catAngle = 0;

  constructor(scene: THREE.Scene, mats: MaterialLibrary) {
    this.mats = mats;
    this.group.name = 'district_characters';
    scene.add(this.group);

    this.queueGroup.name = 'active_customer_queue';
    this.crewGroup.name = 'hired_crew_actors';
    this.npcGroup.name = 'story_npcs';
    this.group.add(this.queueGroup, this.crewGroup, this.npcGroup);

    this.initAmbientWalkers();
    this.initVehicles();
    this.rushOrder = this.initRushOrderActor();
    this.initStoryNpcs();

    // Pooled 3D Golden Coin Particles
    const coinCount = 80;
    const coinGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.08, 10);
    coinGeo.rotateX(Math.PI / 2);
    const coinMat = new THREE.MeshStandardMaterial({
      color: '#FFD43B',
      emissive: new THREE.Color('#D97706'),
      emissiveIntensity: 0.48,
      roughness: 0.28,
      metalness: 0.65,
    });
    this.coinsMesh = new THREE.InstancedMesh(coinGeo, coinMat, coinCount);
    this.coinsMesh.frustumCulled = false;
    for (let i = 0; i < coinCount; i++) {
      this.coins.push({
        active: false,
        pos: new THREE.Vector3(0, -100, 0),
        vel: new THREE.Vector3(),
        age: 0,
        life: 1,
        rotY: 0,
      });
      this.dummy.position.set(0, -100, 0);
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.coinsMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.coinsMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.coinsMesh);
  }

  public getAllPickables(): THREE.Object3D[] {
    return [...this.interactivePicks, ...this.queueHitboxes];
  }

  private buildStylizedHuman(
    shirtColor: string,
    pantsColor: string,
    hasPeci = false,
    hasApron = false,
  ): { group: THREE.Group; leftLeg: THREE.Mesh; rightLeg: THREE.Mesh } {
    const g = new THREE.Group();
    const skinMat = this.mats.solid('#F3C6A5', 0.78);
    const hairMat = this.mats.solid('#262122', 0.85);
    const shirtMat = this.mats.solid(shirtColor, 0.74);
    const pantsMat = this.mats.solid(pantsColor, 0.8);

    const leftLeg = new THREE.Mesh(this.mats.cyl(0.085, 0.08, 0.48, 8), pantsMat);
    leftLeg.position.set(-0.11, 0.24, 0);
    leftLeg.castShadow = true;

    const rightLeg = new THREE.Mesh(this.mats.cyl(0.085, 0.08, 0.48, 8), pantsMat);
    rightLeg.position.set(0.11, 0.24, 0);
    rightLeg.castShadow = true;

    const torso = new THREE.Mesh(this.mats.box(0.46, 0.58, 0.28), shirtMat);
    torso.position.set(0, 0.77, 0);
    torso.castShadow = true;

    const leftArm = new THREE.Mesh(this.mats.cyl(0.065, 0.06, 0.44, 6), shirtMat);
    leftArm.position.set(-0.3, 0.75, 0);
    const rightArm = new THREE.Mesh(this.mats.cyl(0.065, 0.06, 0.44, 6), shirtMat);
    rightArm.position.set(0.3, 0.75, 0);

    const head = new THREE.Mesh(this.mats.sphere(0.24, 12, 10), skinMat);
    head.position.set(0, 1.28, 0);
    head.castShadow = true;

    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.255, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat,
    );
    hair.position.set(0, 1.31, 0);

    g.add(leftLeg, rightLeg, torso, leftArm, rightArm, head, hair);

    if (hasPeci) {
      const peci = new THREE.Mesh(this.mats.cyl(0.2, 0.22, 0.16, 12), this.mats.solid('#18181B', 0.85));
      peci.position.set(0, 1.5, 0);
      g.add(peci);
    }
    if (hasApron) {
      const apron = new THREE.Mesh(this.mats.box(0.38, 0.52, 0.06), this.mats.matWhite);
      apron.position.set(0, 0.68, 0.15);
      g.add(apron);
    }

    return { group: g, leftLeg, rightLeg };
  }

  private initStoryNpcs() {
    const defs: {
      id: StoryNpcRig['id'];
      name: string;
      sub: string;
      pos: [number, number, number];
      rotY: number;
      shirt: string;
      pants: string;
      peci?: boolean;
    }[] = [
      {
        id: 'pak_harjo',
        name: '👴 Pak Harjo (Mentor)',
        sub: 'Klik untuk baca cerita & misi Bab aktif',
        pos: [-3.1, 0.14, 1.4],
        rotY: 0.65,
        shirt: '#92400E',
        pants: '#334155',
        peci: true,
      },
      {
        id: 'bu_rt',
        name: '👩‍💼 Bu Sari (Bu RT)',
        sub: 'Klik untuk info izin & drama warga Kalibaru',
        pos: [4.2, 0.14, 4.4],
        rotY: -0.6,
        shirt: '#047857',
        pants: '#1E293B',
      },
      {
        id: 'bang_tigor',
        name: '🕶️ Bang Tigor',
        sub: 'Ada Drama Warga menunggu keputusanmu!',
        pos: [-7.2, 0.14, 5.4],
        rotY: 0.45,
        shirt: '#1F2937',
        pants: '#111827',
      },
      {
        id: 'mbak_rara',
        name: '👩‍🎨 Mbak Rara',
        sub: 'Barista & Kreator Distrik Kalibaru',
        pos: [6.8, 0.14, 4.4],
        rotY: -0.8,
        shirt: '#DB2777',
        pants: '#334155',
      },
    ];

    for (const d of defs) {
      const rig = this.buildStylizedHuman(d.shirt, d.pants, d.peci);
      rig.group.position.set(d.pos[0], d.pos[1], d.pos[2]);
      rig.group.rotation.y = d.rotY;

      const beacon = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.24, 0),
        new THREE.MeshStandardMaterial({
          color: '#FDE047',
          emissive: new THREE.Color('#F59E0B'),
          emissiveIntensity: 0.6,
          roughness: 0.3,
        }),
      );
      beacon.position.y = 2.1;
      rig.group.add(beacon);

      const hitbox = new THREE.Mesh(
        this.mats.cyl(0.65, 0.65, 2.2, 8),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hitbox.position.y = 1.1;
      hitbox.userData.pick = {
        kind: 'npc',
        id: d.id,
        label: d.name,
        sublabel: d.sub,
      } satisfies Interactive3DPick;
      rig.group.add(hitbox);
      this.interactivePicks.push(hitbox);

      this.npcGroup.add(rig.group);
      this.storyNpcs.push({ id: d.id, group: rig.group, beacon });
    }
  }

  public syncCrewAndNpcs(state: GameState, crewSlots: Map<string, THREE.Vector3>) {
    // 1. Update Story NPC visibility based on active chapter & unresolved drama
    const hasDrama = state.events.some((e) => !e.resolved);
    for (const npc of this.storyNpcs) {
      if (npc.id === 'pak_harjo') {
        npc.group.visible = state.storyChapter <= 1 || state.storyChapter >= 4;
        npc.beacon.visible = state.storyChapter === 0 || state.storyChapter === 4;
      } else if (npc.id === 'bu_rt') {
        npc.group.visible = state.storyChapter >= 1;
        npc.beacon.visible = state.storyChapter === 1 || state.storyChapter === 5;
      } else if (npc.id === 'bang_tigor') {
        npc.group.visible = hasDrama;
        npc.beacon.visible = hasDrama;
      } else if (npc.id === 'mbak_rara') {
        npc.group.visible = state.storyChapter >= 3;
        npc.beacon.visible = state.storyChapter === 3;
      }
    }

    // 2. Rebuild Physical 3D Crew standing behind assigned stalls!
    disposeGroupChildren(this.crewGroup);
    for (const [stallId, pos] of crewSlots.entries()) {
      const st = state.stalls[stallId];
      if (!st?.unlocked || !st.partnerId) continue;
      const pDef = PARTNERS.find((p) => p.id === st.partnerId);
      if (!pDef) continue;
      const crewRig = this.buildStylizedHuman(pDef.shirtColor, '#1E293B', false, true);
      crewRig.group.position.copy(pos);
      crewRig.group.rotation.y = 0; // Face customers
      this.crewGroup.add(crewRig.group);
    }
  }

  /**
   * Synchronizes 3D queued customer rigs with `state.activeOrders`!
   * Clicking any queued customer in 3D triggers active serving!
   */
  public syncActiveOrders(orders: ActiveCustomerOrder[], queueAnchors: THREE.Vector3[]) {
    const activeIds = new Set(orders.map((o) => o.id));
    const shirtColors = ['#E76F51', '#2A9D8F', '#3B82F6', '#8B5CF6', '#EC4899', '#D97706'];

    // Remove finished / departed customers
    for (const [id, slot] of this.queueActors.entries()) {
      if (!activeIds.has(id)) {
        this.queueGroup.remove(slot.group);
        this.queueActors.delete(id);
      }
    }

    // Create or update active queued customers
    for (const ord of orders) {
      const anchor = queueAnchors[ord.slotIndex % Math.max(1, queueAnchors.length)] ?? new THREE.Vector3(0, 0.14, 2.7);
      let slot = this.queueActors.get(ord.id);
      if (!slot) {
        const color = shirtColors[ord.slotIndex % shirtColors.length];
        const human = this.buildStylizedHuman(color, '#334155');
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.48, 0.68, 20),
          new THREE.MeshBasicMaterial({
            color: '#16A34A',
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.9,
          }),
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.04;
        human.group.add(ring);

        const hitbox = new THREE.Mesh(
          this.mats.cyl(0.68, 0.68, 2.3, 8),
          new THREE.MeshBasicMaterial({ visible: false }),
        );
        hitbox.position.y = 1.15;
        human.group.add(hitbox);

        // Spawn at sidewalk edge so customer visibly walks up to the cart/stall!
        const startPos = new THREE.Vector3(anchor.x + (ord.slotIndex % 2 === 0 ? -3.2 : 3.2), anchor.y, 6.1);
        human.group.position.copy(startPos);
        this.queueGroup.add(human.group);

        slot = {
          orderId: ord.id,
          group: human.group,
          leftLeg: human.leftLeg,
          rightLeg: human.rightLeg,
          ring,
          hitbox,
          curPos: startPos,
          targetPos: anchor.clone(),
          walkPhase: ord.slotIndex * 1.4,
        };
        this.queueActors.set(ord.id, slot);
      } else {
        slot.targetPos.copy(anchor);
      }

      const ringMat = slot.ring.material as THREE.MeshBasicMaterial;
      const pct = ord.patienceLeft / Math.max(1, ord.maxPatience);
      if (ord.status === 'serving') {
        ringMat.color.set('#F59E0B');
      } else if (pct < 0.3) {
        ringMat.color.set('#EF4444');
      } else {
        ringMat.color.set('#16A34A');
      }

      slot.hitbox.userData.pick = {
        kind: 'order',
        id: ord.id,
        label: `${ord.emoji} ${ord.customerName} pesan ${ord.qty}x ${ord.productName}`,
        sublabel: ord.status === 'serving' ? 'Sedang diracik...' : 'KLIK UNTUK MELAYANI & DAPAT UANG!',
      } satisfies Interactive3DPick;
    }

    this.queueHitboxes = Array.from(this.queueActors.values()).map((s) => s.hitbox);
  }

  public getOrderHeadPosition(orderId: string): THREE.Vector3 | null {
    const slot = this.queueActors.get(orderId);
    if (!slot) return null;
    return new THREE.Vector3(slot.curPos.x, slot.curPos.y + 1.95, slot.curPos.z);
  }

  private initAmbientWalkers() {
    const shirtPalette = [
      new THREE.Color('#E76F51'),
      new THREE.Color('#2A9D8F'),
      new THREE.Color('#3B82F6'),
      new THREE.Color('#F4A261'),
      new THREE.Color('#8B5CF6'),
      new THREE.Color('#EC4899'),
    ];
    const skinMat = this.mats.solid('#F3C6A5', 0.8);
    const hairMat = this.mats.solid('#272324', 0.85);
    const pantsMat = this.mats.solid('#334155', 0.82);
    const shirtMat = this.mats.solid('#FFFFFF', 0.78);

    this.walkerLegsInst = new THREE.InstancedMesh(this.mats.cyl(0.11, 0.1, 0.44, 6), pantsMat, AMBIENT_COUNT);
    this.walkerBodyInst = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.24, 0.45, 4, 8), shirtMat, AMBIENT_COUNT);
    this.walkerHeadInst = new THREE.InstancedMesh(this.mats.sphere(0.24, 10, 8), skinMat, AMBIENT_COUNT);
    this.walkerHairInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.25, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
      hairMat,
      AMBIENT_COUNT,
    );

    this.walkerBodyInst.castShadow = true;
    this.walkerHeadInst.castShadow = true;
    this.shadowCasters.push(this.walkerBodyInst, this.walkerHeadInst);
    this.walkerLegsInst.frustumCulled = false;
    this.walkerBodyInst.frustumCulled = false;
    this.walkerHeadInst.frustumCulled = false;
    this.walkerHairInst.frustumCulled = false;

    for (let i = 0; i < AMBIENT_COUNT; i++) {
      const startX = -24 + i * 4.2;
      const startZ = i % 2 === 0 ? 6.2 : 14.1;
      const target = this.pickAmbientWaypoint();
      this.walkers.push({
        x: startX,
        z: startZ,
        rotY: 0,
        targetX: target[0],
        targetZ: target[1],
        speed: 1.55 + (i % 4) * 0.25,
        phase: i * 1.1,
        pauseTimer: 0,
      });
      this.walkerBodyInst.setColorAt(i, shirtPalette[i % shirtPalette.length]);
    }
    if (this.walkerBodyInst.instanceColor) this.walkerBodyInst.instanceColor.needsUpdate = true;

    this.group.add(this.walkerLegsInst, this.walkerBodyInst, this.walkerHeadInst, this.walkerHairInst);
    this.syncAmbientMatrices();
  }

  private pickAmbientWaypoint(): [number, number] {
    const spots: [number, number][] = [
      [-22, 6.2],
      [-9, 6.2],
      [9, 6.2],
      [22, 6.2],
      [-18, 14.1],
      [0, 14.1],
      [18, 14.1],
    ];
    const [bx, bz] = spots[Math.floor(Math.random() * spots.length)];
    return [bx + (Math.random() - 0.5) * 3.0, bz + (Math.random() - 0.5) * 0.7];
  }

  private syncAmbientMatrices() {
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i];
      const bob = w.pauseTimer > 0 ? 0 : Math.abs(Math.sin(w.phase)) * 0.1;
      const baseY = 0.16 + bob;
      this.dummy.scale.set(1, 1, 1);
      this.dummy.rotation.set(0, w.rotY, 0);

      this.dummy.position.set(w.x, baseY + 0.22, w.z);
      this.dummy.updateMatrix();
      this.walkerLegsInst.setMatrixAt(i, this.dummy.matrix);

      this.dummy.position.set(w.x, baseY + 0.78, w.z);
      this.dummy.updateMatrix();
      this.walkerBodyInst.setMatrixAt(i, this.dummy.matrix);

      this.dummy.position.set(w.x, baseY + 1.32, w.z);
      this.dummy.updateMatrix();
      this.walkerHeadInst.setMatrixAt(i, this.dummy.matrix);

      this.dummy.position.set(w.x, baseY + 1.35, w.z);
      this.dummy.updateMatrix();
      this.walkerHairInst.setMatrixAt(i, this.dummy.matrix);
    }
    this.walkerLegsInst.instanceMatrix.needsUpdate = true;
    this.walkerBodyInst.instanceMatrix.needsUpdate = true;
    this.walkerHeadInst.instanceMatrix.needsUpdate = true;
    this.walkerHairInst.instanceMatrix.needsUpdate = true;
  }

  private initVehicles() {
    const carConfigs: {
      color: string;
      isAngkot?: boolean;
      isMotor?: boolean;
      laneZ: number;
      dir: 1 | -1;
      startX: number;
      speed: number;
    }[] = [
      { color: '#38BDF8', isAngkot: true, laneZ: 8.75, dir: -1, startX: 28, speed: 6.2 },
      { color: '#EF4444', laneZ: 11.25, dir: 1, startX: -32, speed: 7.3 },
      { color: '#22C55E', isMotor: true, laneZ: 8.45, dir: -1, startX: 8, speed: 8.8 },
      { color: '#F59E0B', laneZ: 11.25, dir: 1, startX: -6, speed: 6.5 },
      { color: '#10B981', isMotor: true, laneZ: 11.55, dir: 1, startX: 24, speed: 9.1 },
      { color: '#6366F1', laneZ: 8.75, dir: -1, startX: -18, speed: 7.0 },
    ];

    const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.22, 8);
    wheelGeo.rotateX(Math.PI / 2);

    for (const cfg of carConfigs) {
      const g = new THREE.Group();
      const paint = this.mats.solid(cfg.color, 0.42, 0.16);
      if (cfg.isMotor) {
        const bike = new THREE.Mesh(this.mats.box(1.42, 0.54, 0.52), this.mats.matDarkMetal);
        bike.position.y = 0.44;
        bike.castShadow = true;
        const rider = new THREE.Mesh(new THREE.CapsuleGeometry(0.23, 0.44, 4, 8), paint);
        rider.position.set(-0.1, 1.04, 0);
        rider.castShadow = true;
        const helmet = new THREE.Mesh(this.mats.sphere(0.26, 8, 8), paint);
        helmet.position.set(-0.05, 1.54, 0);
        this.shadowCasters.push(bike, rider);
        g.add(bike, rider, helmet);
      } else {
        const body = new THREE.Mesh(this.mats.box(cfg.isAngkot ? 3.55 : 3.2, 0.82, 1.66), paint);
        body.position.y = 0.65;
        body.castShadow = true;
        const cabin = new THREE.Mesh(
          this.mats.box(cfg.isAngkot ? 2.85 : 1.88, 0.72, 1.5),
          cfg.isAngkot ? paint : this.mats.matGlassClear,
        );
        cabin.position.set(-0.15, 1.32, 0);
        cabin.castShadow = true;
        const headlight = new THREE.Mesh(this.mats.box(0.08, 0.18, 1.2), this.mats.matLampBulb);
        headlight.position.set(cfg.isAngkot ? 1.78 : 1.61, 0.66, 0);
        this.shadowCasters.push(body, cabin);
        g.add(body, cabin, headlight);
        for (const [wx, wz] of [
          [-1.0, -0.82],
          [1.0, -0.82],
          [-1.0, 0.82],
          [1.0, 0.82],
        ]) {
          const w = new THREE.Mesh(wheelGeo, this.mats.matDarkMetal);
          w.position.set(wx, 0.3, wz);
          g.add(w);
        }
      }
      g.position.set(cfg.startX, 0.08, cfg.laneZ);
      g.rotation.y = cfg.dir === 1 ? 0 : Math.PI;
      this.group.add(g);
      this.vehicles.push({ group: g, laneZ: cfg.laneZ, dir: cfg.dir, speed: cfg.speed });
    }
  }

  private initRushOrderActor(): ActiveRushOrder {
    const g = new THREE.Group();
    g.name = 'interactive_rush_order';

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.88, 1.28, 24),
      new THREE.MeshBasicMaterial({ color: '#10B981', side: THREE.DoubleSide, transparent: true, opacity: 0.88 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    g.add(ring);

    const jacketMat = this.mats.solid('#16A34A', 0.6);
    const bike = new THREE.Mesh(this.mats.box(0.68, 0.6, 1.58), this.mats.matDarkMetal);
    bike.position.y = 0.48;
    bike.castShadow = true;
    const rider = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.5, 4, 8), jacketMat);
    rider.position.set(0, 1.14, -0.05);
    rider.castShadow = true;
    const helmet = new THREE.Mesh(this.mats.sphere(0.29, 10, 8), jacketMat);
    helmet.position.set(0, 1.7, -0.05);
    const box = new THREE.Mesh(this.mats.box(0.7, 0.58, 0.7), this.mats.solid('#22C55E', 0.45));
    box.position.set(0, 1.12, -0.68);
    box.castShadow = true;

    const beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshStandardMaterial({
        color: '#FFD43B',
        emissive: new THREE.Color('#F59E0B'),
        emissiveIntensity: 0.72,
        roughness: 0.25,
      }),
    );
    beacon.position.y = 2.75;

    const hitbox = new THREE.Mesh(
      this.mats.cyl(1.2, 1.2, 3.2, 10),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitbox.position.y = 1.6;
    hitbox.userData.pick = {
      kind: 'ojol',
      id: 'rush_order',
      label: '🛵 Order Kilat Ojol!',
      sublabel: 'KLIK SEKARANG untuk bonus tunai + Kombo!',
    } satisfies Interactive3DPick;
    this.interactivePicks.push(hitbox);

    this.shadowCasters.push(bike, rider, box);
    g.add(bike, rider, helmet, box, beacon, hitbox);
    const pos = new THREE.Vector3(3.2, 0.16, 5.5);
    g.position.copy(pos);
    g.visible = false;
    this.group.add(g);

    return {
      kind: 'ojol',
      group: g,
      ring,
      beacon,
      active: false,
      timer: 0,
      cooldown: 14,
      position: pos,
    };
  }

  public setShadowsEnabled(enabled: boolean) {
    for (const obj of this.shadowCasters) obj.castShadow = enabled;
  }

  public spawnCoinBurst(worldPos: THREE.Vector3, count = 14) {
    let spawned = 0;
    for (const c of this.coins) {
      if (c.active) continue;
      c.active = true;
      c.age = 0;
      c.life = 0.75 + Math.random() * 0.45;
      c.pos.set(worldPos.x, worldPos.y + 0.65, worldPos.z);
      const angle = Math.random() * Math.PI * 2;
      const spd = 1.8 + Math.random() * 2.8;
      c.vel.set(Math.cos(angle) * spd, 4.9 + Math.random() * 3.0, Math.sin(angle) * spd);
      c.rotY = Math.random() * Math.PI;
      spawned++;
      if (spawned >= count) break;
    }
  }

  public claimRushOrder(): 'ojol' | 'vip' | null {
    if (!this.rushOrder.active) return null;
    const kind = this.rushOrder.kind;
    this.spawnCoinBurst(this.rushOrder.position, 22);
    this.rushOrder.active = false;
    this.rushOrder.group.visible = false;
    this.rushOrder.cooldown = 16 + Math.random() * 8;
    return kind;
  }

  public update(
    dt: number,
    elapsed: number,
    trafficSpeedMult: number,
    storyChapter: number,
    hasStock: boolean,
    mascotCat?: THREE.Group,
  ) {
    const clampedDt = Math.min(dt, 0.08);
    const moveMult = Math.min(2.0, 0.8 + trafficSpeedMult * 0.3);

    // 1. Animate Active Queued Customers walking smoothly to counter & waiting!
    for (const slot of this.queueActors.values()) {
      const dx = slot.targetPos.x - slot.curPos.x;
      const dz = slot.targetPos.z - slot.curPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.08) {
        const step = Math.min(dist, 2.8 * clampedDt);
        slot.curPos.x += (dx / dist) * step;
        slot.curPos.z += (dz / dist) * step;
        slot.walkPhase += clampedDt * 11;
        slot.group.rotation.y = Math.atan2(dx, dz);
        slot.leftLeg.rotation.x = Math.sin(slot.walkPhase) * 0.5;
        slot.rightLeg.rotation.x = -Math.sin(slot.walkPhase) * 0.5;
        slot.group.position.set(slot.curPos.x, slot.curPos.y + Math.abs(Math.sin(slot.walkPhase)) * 0.06, slot.curPos.z);
      } else {
        // Arrived at counter -> face north (-Z) toward cart/stalls & gentle waiting pulse
        slot.group.rotation.y = Math.PI;
        slot.leftLeg.rotation.x = 0;
        slot.rightLeg.rotation.x = 0;
        slot.group.position.set(slot.curPos.x, slot.curPos.y, slot.curPos.z);
        const pulse = 1 + Math.sin(elapsed * 5.0 + slot.walkPhase) * 0.1;
        slot.ring.scale.set(pulse, pulse, 1);
      }
    }

    // 2. Story NPC Beacons bobbing
    for (const npc of this.storyNpcs) {
      if (npc.group.visible && npc.beacon.visible) {
        npc.beacon.position.y = 2.08 + Math.sin(elapsed * 4.5) * 0.18;
        npc.beacon.rotation.y = elapsed * 2.4;
      }
    }

    // 3. Ambient Walkers
    for (const w of this.walkers) {
      if (w.pauseTimer > 0) {
        w.pauseTimer -= clampedDt;
        continue;
      }
      const dx = w.targetX - w.x;
      const dz = w.targetZ - w.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.35) {
        w.pauseTimer = 0.8 + Math.random() * 2.0;
        const [nx, nz] = this.pickAmbientWaypoint();
        w.targetX = nx;
        w.targetZ = nz;
      } else {
        const step = w.speed * moveMult * clampedDt;
        w.x += (dx / dist) * step;
        w.z += (dz / dist) * step;
        w.phase += clampedDt * 10 * moveMult;
        w.rotY = Math.atan2(dx, dz);
      }
    }
    this.syncAmbientMatrices();

    // 4. Vehicles
    for (const v of this.vehicles) {
      v.group.position.x += v.dir * v.speed * clampedDt;
      if (v.dir === 1 && v.group.position.x > 48) v.group.position.x = -48;
      if (v.dir === -1 && v.group.position.x < -48) v.group.position.x = 48;
    }

    // 5. Rush Order (Ojol/VIP) — starts arriving smoothly once player has stock (faster from Bab 1+)
    const ro = this.rushOrder;
    if (ro.active) {
      ro.timer -= clampedDt;
      const pulse = 1 + Math.sin(elapsed * 6.2) * 0.16;
      ro.ring.scale.set(pulse, pulse, 1);
      ro.beacon.position.y = 2.75 + Math.sin(elapsed * 5.0) * 0.24;
      ro.beacon.rotation.y = elapsed * 2.8;
      if (ro.timer <= 0) {
        ro.active = false;
        ro.group.visible = false;
        ro.cooldown = storyChapter >= 1 ? 12 : 22;
      }
    } else if (hasStock) {
      ro.cooldown -= clampedDt;
      if (ro.cooldown <= 0) {
        const isVip = storyChapter >= 1 && Math.random() < 0.28;
        ro.kind = isVip ? 'vip' : 'ojol';
        const spots = [-4.6, -1.6, 2.8, 5.4];
        ro.position.set(spots[Math.floor(Math.random() * spots.length)], 0.16, 5.55);
        ro.group.position.copy(ro.position);
        (ro.ring.material as THREE.MeshBasicMaterial).color.set(isVip ? '#F59E0B' : '#10B981');
        const hitbox = this.interactivePicks[0];
        if (hitbox) {
          hitbox.userData.pick = {
            kind: ro.kind,
            id: 'rush_order',
            label: isVip ? '🌟 VIP Food Vlogger Datang!' : '🛵 Order Kilat Ojol!',
            sublabel: isVip ? 'KLIK SEKARANG — Bonus VIP + Reputasi!' : 'KLIK SEKARANG untuk bonus tunai + Kombo!',
          } satisfies Interactive3DPick;
        }
        ro.active = true;
        ro.timer = 26;
        ro.group.visible = true;
      }
    }

    // 6. Pooled Golden Coin Particles
    let coinsDirty = false;
    for (let i = 0; i < this.coins.length; i++) {
      const c = this.coins[i];
      if (!c.active) continue;
      coinsDirty = true;
      c.age += clampedDt;
      if (c.age >= c.life) {
        c.active = false;
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.coinsMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      c.vel.y -= 13.5 * clampedDt;
      c.pos.addScaledVector(c.vel, clampedDt);
      if (c.pos.y < 0.2) {
        c.pos.y = 0.2;
        c.vel.y *= -0.45;
      }
      c.rotY += clampedDt * 9;
      const s = 1 - (c.age / c.life) * 0.45;
      this.dummy.position.copy(c.pos);
      this.dummy.rotation.set(0, c.rotY, 0);
      this.dummy.scale.set(s, s, s);
      this.dummy.updateMatrix();
      this.coinsMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (coinsDirty) this.coinsMesh.instanceMatrix.needsUpdate = true;

    // 7. Mascot Cat
    if (mascotCat && mascotCat.visible) {
      this.catAngle += clampedDt * 0.55;
      const cx = Math.cos(this.catAngle) * 5.2;
      const cz = 3.2 + Math.sin(this.catAngle * 2) * 1.1;
      const nextX = Math.cos(this.catAngle + 0.05) * 5.2;
      const nextZ = 3.2 + Math.sin((this.catAngle + 0.05) * 2) * 1.1;
      mascotCat.position.set(cx, 0.16 + Math.abs(Math.sin(elapsed * 8)) * 0.05, cz);
      mascotCat.rotation.y = Math.atan2(nextX - cx, nextZ - cz);
      const tail = mascotCat.getObjectByName('cat_tail');
      if (tail) tail.rotation.z = Math.sin(elapsed * 7) * 0.35;
    }
  }
}
