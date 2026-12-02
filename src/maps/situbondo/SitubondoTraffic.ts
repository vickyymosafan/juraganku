import * as THREE from 'three';
import type { MaterialLibrary } from '../../scene/materials';
import { SITUBONDO_SPATIAL } from './SitubondoSpatial';
import type { PanturaConvoyOffer, SitubondoPick } from './types';

interface RoadVehicle {
  group: THREE.Group;
  route: 'pantura_east' | 'pantura_west' | 'ring_clockwise' | 'bundaran_loop';
  progress: number;
  speed: number;
  isBus?: boolean;
}

interface ParkWalker {
  group: THREE.Group;
  loopRadiusX: number;
  loopRadiusZ: number;
  centerX: number;
  centerZ: number;
  angle: number;
  speed: number;
}

/**
 * Living Situbondo Traffic & Alun-Alun Crowd System:
 * - Authentic Indonesian Left-Hand Traffic on Jl. Achmad Yani / Pantura (4 lanes)
 * - Smooth roundabout traffic circling Bundaran Alun-Alun Situbondo
 * - Perimeter vehicles cruising Jl. KH. Wahid Hasyim, Jl. Kartini & Jl. A. Jakfar
 * - Clickable Pantura Tourist Bus with glowing beacon whenever a convoy offer is active!
 * - Strolling families & santri along Alun-Alun jogging track & promenade
 */
export class SitubondoTrafficSystem {
  public readonly group = new THREE.Group();
  private vehicles: RoadVehicle[] = [];
  private walkers: ParkWalker[] = [];
  private touristBus: THREE.Group;
  private busBeacon: THREE.Mesh;
  private busAngle = 0;
  private busPos = new THREE.Vector3(48, 0.1, -45);
  private currentConvoyId: string | null = null;
  private disposables: { dispose: () => void }[] = [];

  constructor(scene: THREE.Scene, mats: MaterialLibrary, pickables: THREE.Object3D[]) {
    this.group.name = 'situbondo_traffic_and_crowd';
    scene.add(this.group);

    // 1. Pantura & Ring Road Everyday Indonesian Vehicles (cars, angkot, motorbikes)
    const carColors = ['#F8FAFC', '#1E293B', '#DC2626', '#2563EB', '#D97706', '#059669', '#64748B', '#7C3AED'];
    const routes: RoadVehicle['route'][] = [
      'pantura_east',
      'pantura_east',
      'pantura_west',
      'pantura_west',
      'ring_clockwise',
      'ring_clockwise',
      'ring_clockwise',
      'bundaran_loop',
    ];

    routes.forEach((route, i) => {
      const isMotor = i % 3 === 2;
      const veh = this.createVehicleMesh(mats, carColors[i % carColors.length], isMotor, false);
      this.group.add(veh);
      this.vehicles.push({
        group: veh,
        route,
        progress: (i * 0.27) % 1,
        speed: isMotor ? 0.068 : 0.052 + (i % 3) * 0.008,
      });
    });

    // 2. Hero Clickable Bus Pariwisata Pantura (cruises Jl. Achmad Yani & Bundaran!)
    this.touristBus = this.createVehicleMesh(mats, '#F59E0B', false, true);
    this.touristBus.name = 'situbondo_pantura_bus';
    this.busBeacon = new THREE.Mesh(mats.cone(0.95, 1.8, 6), mats.matLampBulb);
    this.busBeacon.rotation.x = Math.PI;
    this.busBeacon.position.set(0, 4.9, 0);
    this.touristBus.add(this.busBeacon);
    this.touristBus.visible = false;
    this.touristBus.traverse((c) => {
      if (c instanceof THREE.Mesh) {
        c.userData.pick = {
          kind: 'convoy',
          id: 'active_convoy',
          label: '🚌 Bus Wisata Pantura — Klik Sambut!',
          sublabel: 'Undang rombongan singgah ke Alun-Alun Situbondo',
        } satisfies SitubondoPick;
        pickables.push(c);
      }
    });
    this.group.add(this.touristBus);

    // 3. Strolling Alun-Alun Pedestrians (Jogging loop + Promenade + Masjid plaza)
    const shirtColors = ['#F8FAFC', '#15803D', '#2563EB', '#EA580C', '#9333EA', '#E11D48', '#0D9488', '#D97706'];
    for (let i = 0; i < 18; i++) {
      const w = this.createWalkerMesh(mats, shirtColors[i % shirtColors.length], i % 2 === 0);
      this.group.add(w);
      const isPromenade = i < 6;
      const isMasjid = i >= 14;
      this.walkers.push({
        group: w,
        centerX: isMasjid ? -53 : 0,
        centerZ: isMasjid ? 8 : isPromenade ? -37 : 13,
        loopRadiusX: isMasjid ? 4.5 : isPromenade ? 28 : 34,
        loopRadiusZ: isMasjid ? 9.5 : isPromenade ? 2.8 : 18.5,
        angle: (i / 18) * Math.PI * 2,
        speed: 0.08 + (i % 4) * 0.025,
      });
    }
  }

  private createVehicleMesh(mats: MaterialLibrary, color: string, isMotor: boolean, isBus: boolean): THREE.Group {
    const g = new THREE.Group();
    const paint = mats.solid(color, 0.34, 0.28);
    if (isBus) {
      const body = new THREE.Mesh(mats.box(2.4, 2.35, 7.6), paint);
      body.position.y = 1.55;
      body.castShadow = true;
      const stripe = new THREE.Mesh(mats.box(2.46, 0.45, 7.65), mats.solid('#14532D', 0.45));
      stripe.position.y = 1.1;
      const glass = new THREE.Mesh(mats.box(2.44, 0.9, 6.2), mats.matTintedGlass);
      glass.position.set(0, 2.05, 0.2);
      const ac = new THREE.Mesh(mats.box(1.5, 0.32, 2.8), mats.matWhite);
      ac.position.set(0, 2.85, 0);
      g.add(body, stripe, glass, ac);
      for (const [wx, wz] of [
        [-1.15, -2.3],
        [1.15, -2.3],
        [-1.15, 2.3],
        [1.15, 2.3],
      ]) {
        const wheel = new THREE.Mesh(mats.cyl(0.45, 0.45, 0.28, 10), mats.matRubber);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(wx, 0.45, wz);
        g.add(wheel);
      }
      return g;
    }

    if (isMotor) {
      const body = new THREE.Mesh(mats.box(0.58, 0.68, 1.55), paint);
      body.position.y = 0.56;
      body.castShadow = true;
      const rider = new THREE.Mesh(mats.box(0.46, 0.72, 0.42), mats.solid('#1E293B', 0.78));
      rider.position.set(0, 1.12, -0.1);
      const helmet = new THREE.Mesh(mats.sphere(0.2, 8, 6), mats.matWhite);
      helmet.position.set(0, 1.62, -0.05);
      g.add(body, rider, helmet);
      return g;
    }

    const base = new THREE.Mesh(mats.box(1.72, 0.72, 3.85), paint);
    base.position.y = 0.65;
    base.castShadow = true;
    const cabin = new THREE.Mesh(mats.box(1.54, 0.68, 2.05), mats.matTintedGlass);
    cabin.position.set(0, 1.28, -0.15);
    const roof = new THREE.Mesh(mats.box(1.52, 0.14, 1.92), paint);
    roof.position.set(0, 1.65, -0.15);
    g.add(base, cabin, roof);
    return g;
  }

  private createWalkerMesh(mats: MaterialLibrary, shirtColor: string, hasPeciOrHijab: boolean): THREE.Group {
    const g = new THREE.Group();
    const legs = new THREE.Mesh(mats.box(0.34, 0.68, 0.24), mats.solid('#1E293B', 0.85));
    legs.position.y = 0.34;
    const torso = new THREE.Mesh(mats.box(0.42, 0.58, 0.28), mats.solid(shirtColor, 0.78));
    torso.position.y = 0.96;
    torso.castShadow = true;
    const head = new THREE.Mesh(mats.sphere(0.17, 8, 6), mats.solid('#D8A37F', 0.75));
    head.position.y = 1.42;
    g.add(legs, torso, head);
    if (hasPeciOrHijab) {
      const cap = new THREE.Mesh(mats.cyl(0.16, 0.17, 0.12, 8), mats.solid('#111827', 0.85));
      cap.position.y = 1.56;
      g.add(cap);
    }
    return g;
  }

  public syncConvoyOffer(convoys: PanturaConvoyOffer[]) {
    const first = convoys[0] ?? null;
    this.currentConvoyId = first?.id ?? null;
    this.touristBus.visible = Boolean(first);
    if (first) {
      const pick: SitubondoPick = {
        kind: 'convoy',
        id: first.id,
        label: `${first.emoji} ${first.label}`,
        sublabel: 'Klik sambut rombongan singgah ke Alun-Alun!',
      };
      this.touristBus.traverse((c) => {
        if (c instanceof THREE.Mesh) c.userData.pick = pick;
      });
    }
  }

  public getBusWorldPosition(out = new THREE.Vector3()): THREE.Vector3 | null {
    if (!this.currentConvoyId || !this.touristBus.visible) return null;
    return out.copy(this.busPos);
  }

  public update(dt: number, elapsed: number) {
    const S = SITUBONDO_SPATIAL;
    const stepDt = Math.min(dt, 0.05);

    // Update regular vehicles
    for (const v of this.vehicles) {
      v.progress = (v.progress + v.speed * stepDt) % 1;
      if (v.route === 'pantura_east') {
        const x = -112 + v.progress * 224;
        // Swings smoothly north of Bundaran island when passing x in [38, 58]
        let z = S.panturaEastboundZ;
        if (Math.abs(x - S.bundaranX) < 10) {
          const t = (x - (S.bundaranX - 10)) / 20;
          z = S.panturaEastboundZ - Math.sin(t * Math.PI) * 3.8;
        }
        v.group.position.set(x, S.roadY, z);
        v.group.rotation.y = Math.PI / 2;
      } else if (v.route === 'pantura_west') {
        const x = 112 - v.progress * 224;
        let z = S.panturaWestboundZ;
        if (Math.abs(x - S.bundaranX) < 10) {
          const t = (x - (S.bundaranX - 10)) / 20;
          z = S.panturaWestboundZ + Math.sin(t * Math.PI) * 3.8;
        }
        v.group.position.set(x, S.roadY, z);
        v.group.rotation.y = -Math.PI / 2;
      } else if (v.route === 'bundaran_loop') {
        // Indonesian LHT roundabout moves CLOCKWISE!
        const a = v.progress * Math.PI * 2;
        const r = S.bundaranRingRoadR;
        v.group.position.set(S.bundaranX + Math.cos(a) * r, S.roadY, S.bundaranZ + Math.sin(a) * r);
        v.group.rotation.y = -a;
      } else {
        // Rectangular perimeter cruise around Alun-Alun Situbondo (Jl. Achmad Yani -> A. Jakfar -> Kartini -> KH. Wahid Hasyim)
        const p = v.progress * 4;
        if (p < 1) {
          // East along Jl. Achmad Yani
          const x = S.wahidHasyimX + p * (S.jakfarX - S.wahidHasyimX);
          v.group.position.set(x, S.roadY, S.panturaEastboundZ);
          v.group.rotation.y = Math.PI / 2;
        } else if (p < 2) {
          // South along Jl. A. Jakfar
          const z = S.panturaZ + (p - 1) * (S.kartiniZ - S.panturaZ);
          v.group.position.set(S.jakfarSouthboundX, S.roadY, z);
          v.group.rotation.y = 0;
        } else if (p < 3) {
          // West along Jl. Kartini
          const x = S.jakfarX - (p - 2) * (S.jakfarX - S.wahidHasyimX);
          v.group.position.set(x, S.roadY, S.kartiniWestboundZ);
          v.group.rotation.y = -Math.PI / 2;
        } else {
          // North along Jl. KH. Wahid Hasyim
          const z = S.kartiniZ - (p - 3) * (S.kartiniZ - S.panturaZ);
          v.group.position.set(S.wahidNorthboundX, S.roadY, z);
          v.group.rotation.y = Math.PI;
        }
      }
    }

    // Update clickable Pantura Tourist Bus gliding slowly along North Promenade & Bundaran!
    if (this.touristBus.visible) {
      this.busAngle = (this.busAngle + stepDt * 0.24) % (Math.PI * 2);
      const bx = -10 + Math.sin(this.busAngle) * 34;
      const goingEast = Math.cos(this.busAngle) >= 0;
      const bz = goingEast ? S.panturaEastboundZ : S.panturaWestboundZ;
      this.touristBus.position.set(bx, S.roadY, bz);
      this.touristBus.rotation.y = goingEast ? Math.PI / 2 : -Math.PI / 2;
      this.busPos.set(bx, 3.8, bz);
      this.busBeacon.position.y = 4.6 + Math.sin(elapsed * 5.2) * 0.45;
      this.busBeacon.rotation.y = elapsed * 2.8;
    }

    // Update strolling Alun-Alun pedestrians
    for (const w of this.walkers) {
      w.angle += w.speed * stepDt;
      const nx = w.centerX + Math.cos(w.angle) * w.loopRadiusX;
      const nz = w.centerZ + Math.sin(w.angle) * w.loopRadiusZ;
      const dx = -Math.sin(w.angle) * w.loopRadiusX;
      const dz = Math.cos(w.angle) * w.loopRadiusZ;
      w.group.position.set(nx, S.sidewalkY, nz);
      w.group.rotation.y = Math.atan2(dx, dz);
      w.group.position.y = S.sidewalkY + Math.abs(Math.sin(elapsed * 5.5 + w.angle * 3)) * 0.05;
    }
  }

  public dispose() {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.group.parent?.remove(this.group);
  }
}
