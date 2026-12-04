import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { GraphicsQuality } from '../../game/types';
import { UniversalAvatarSystem } from '../../scene/avatar/UniversalAvatarSystem';
import type {
  AvatarInteractionTarget,
  AvatarObstacleBox,
  AvatarObstacleCircle,
  WorldAvatarAdapter,
} from '../../scene/avatar/types';
import { GlowHaloSystem } from '../../scene/engine/GlowHaloSystem';
import { ProceduralHDRI } from '../../scene/engine/ProceduralHDRI';
import { batchStaticGroup } from '../../scene/engine/StaticBatcher';
import { disposeGroupChildren, MaterialLibrary } from '../../scene/materials';
import { PostProcessingPipeline } from '../../scene/postfx/PostProcessingPipeline';
import {
  createSkyDome,
  createSteamEmitter,
  type RiverWaterHandles,
  type SkyDomeHandles,
  type SteamParticleHandles,
} from '../../scene/shaders';
import { SITUBONDO_BUILDINGS } from './catalog';
import { buildSitubondoHeroBuildings } from './SitubondoBuildings';
import { buildSitubondoOuterBuildings } from './SitubondoBuildingsOuter';
import { buildSitubondoRoadsAndCanal } from './SitubondoRoads';
import { SITUBONDO_CAMERA_PRESETS, SITUBONDO_SPATIAL } from './SitubondoSpatial';
import { SitubondoTrafficSystem } from './SitubondoTraffic';
import type { SitubondoStore } from './store';
import type { SitubondoBuildingId, SitubondoPick, SitubondoProjectId } from './types';

export interface SitubondoSceneCallbacks {
  onPick?: (pick: SitubondoPick) => void;
  onHover?: (pick: SitubondoPick | null, clientX: number, clientY: number) => void;
}

/**
 * Dedicated 3D Engine for Map 2: Alun-Alun Situbondo.
 * Implements Context7 Three.js r174+ standards:
 * - Tight cityBounds shadow frustum projection for DirectionalLight + normalBias
 * - Batched static architecture + InstancedMesh foliage/housing
 * - Complete GPU resource disposal on map switch (InstancedMesh.dispose, textures, geometries, renderer)
 * - Window diagnostics (`__SCENE_READY__`, `__SCENE_DIAGNOSTICS__`) for automated per-building visual audit
 */
export class SitubondoScene3D {
  private canvas: HTMLCanvasElement;
  private labelsLayer: HTMLDivElement;
  private store: SitubondoStore;
  private cb: SitubondoSceneCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private mats: MaterialLibrary;
  private hdri: ProceduralHDRI;
  private skyDome: SkyDomeHandles;
  private glowHalos: GlowHaloSystem;
  private postfx: PostProcessingPipeline;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private canalWater: RiverWaterHandles;
  private bundaranFountainJet: THREE.Mesh;
  private promenadeFountainJets: THREE.Mesh[] = [];
  private steam: SteamParticleHandles;
  private steamOrigins: THREE.Vector3[] = [];
  private barberPole: THREE.Object3D | null = null;
  private traffic: SitubondoTrafficSystem;
  private avatar: UniversalAvatarSystem;
  private avatarObstacleBoxes: AvatarObstacleBox[] = [];
  private avatarObstacleCircles: AvatarObstacleCircle[] = [];

  // Cached viewport + zero-allocation atmosphere colors (zero GC churn & 60 FPS stability!)
  private viewportW = 1280;
  private viewportH = 720;
  private lastAtmoHour = -999;
  private lastFestivalActive = false;
  private shadowUpdateTimer = 0;
  private readonly atmoZenithDay = new THREE.Color('#2A80CC');
  private readonly atmoZenithSunset = new THREE.Color('#3B4278');
  private readonly atmoZenithNight = new THREE.Color('#0B1528');
  private readonly atmoHorizonDay = new THREE.Color('#CBEAF9');
  private readonly atmoHorizonSunset = new THREE.Color('#F5A26B');
  private readonly atmoHorizonNight = new THREE.Color('#192A45');
  private readonly atmoSunDay = new THREE.Color('#FFF6DC');
  private readonly atmoSunSunset = new THREE.Color('#FFA95E');
  private readonly atmoSunNight = new THREE.Color('#93C5FD');
  private readonly atmoZenith = new THREE.Color();
  private readonly atmoHorizon = new THREE.Color();
  private readonly atmoSunCol = new THREE.Color();
  private lastNightFactor = 0;

  private worldRoot = new THREE.Group();
  private pickables: THREE.Object3D[] = [];
  private upgradeGroups: Partial<Record<SitubondoProjectId, THREE.Group[]>> = {};
  private festivalGroup: THREE.Group;
  private customDisposables: { dispose: () => void }[] = [];

  // Selection highlight ring around currently focused building
  private highlightRing: THREE.Mesh;

  // Smooth camera glide targets
  private glideTarget: THREE.Vector3 | null = null;
  private glidePos: THREE.Vector3 | null = null;

  // Floating Pantura Bus Pill
  private busPillEl: HTMLButtonElement;
  private scratchVec = new THREE.Vector3();

  // Raycasting
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };
  private dragged = false;
  private lastHoverAt = 0;

  // Loop
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private renderPaused = false;
  private qaHourOverride: number | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    labelsLayer: HTMLDivElement,
    store: SitubondoStore,
    cb: SitubondoSceneCallbacks,
  ) {
    this.canvas = canvas;
    this.labelsLayer = labelsLayer;
    this.store = store;
    this.cb = cb;

    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;

    // 1. Renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    // 2. Scene, SkyDome & Crisp Atmospheric Horizon Fog (calibrated for 110m Situbondo overview!)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#C9EAFA');
    this.scene.fog = new THREE.FogExp2('#C9EAFA', 0.00125);

    this.skyDome = createSkyDome();
    this.skyDome.mesh.scale.setScalar(2.4);
    this.scene.add(this.skyDome.mesh);

    // 3. Camera & OrbitControls
    const aspect = w / Math.max(1, h);
    this.camera = new THREE.PerspectiveCamera(aspect < 0.75 ? 52 : 42, aspect, 0.8, 520);
    const ov = SITUBONDO_CAMERA_PRESETS.overview;
    this.camera.position.set(ov.pos[0], ov.pos[1], ov.pos[2]);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 14;
    this.controls.maxDistance = 165;
    this.controls.minPolarAngle = 0.22;
    this.controls.maxPolarAngle = Math.PI / 2.22;
    this.controls.target.set(ov.target[0], ov.target[1], ov.target[2]);
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.glideTarget = null;
      this.glidePos = null;
    });

    // 4. Lighting + Procedural HDRI (Context7 cityBounds dynamic shadow frustum!)
    this.hdri = new ProceduralHDRI(this.renderer);
    this.hemiLight = new THREE.HemisphereLight('#FFFDF4', '#6E8A5E', 0.88);
    this.hemiLight.position.set(0, 80, 0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#FFF5DC', 2.4);
    this.sunLight.position.set(58, 76, 46);
    this.sunLight.castShadow = true;
    // Context7 city generator best practice: crisp grounded shadows matching Map 1 Distrik Kalibaru!
    this.sunLight.shadow.normalBias = 0.024;
    this.sunLight.shadow.bias = -0.0002;
    this.sunLight.shadow.radius = 1.75;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.scene.add(this.sunLight);
    this.fitSunShadowFrustum();

    // 5. Build Real-World Situbondo Roads, Bundaran, Canal & All 22 Audited Buildings!
    this.mats = new MaterialLibrary();
    this.worldRoot.name = 'alun_alun_situbondo_world';
    this.scene.add(this.worldRoot);

    const roadsRes = buildSitubondoRoadsAndCanal(this.worldRoot, this.mats, this.pickables);
    this.canalWater = roadsRes.canalWater;
    this.bundaranFountainJet = roadsRes.bundaranFountainJet;
    this.customDisposables.push(...roadsRes.disposables);

    const heroRes = buildSitubondoHeroBuildings(this.worldRoot, this.mats, this.pickables);
    this.festivalGroup = heroRes.festivalGroup;
    this.promenadeFountainJets = heroRes.promenadeFountainJets;
    this.steamOrigins.push(...heroRes.steamOrigins);
    this.customDisposables.push(...heroRes.disposables);

    const outerRes = buildSitubondoOuterBuildings(this.worldRoot, this.mats, this.pickables);
    this.steamOrigins.push(...outerRes.steamOrigins);
    this.barberPole = outerRes.barberPole;

    // Live Rising Culinary Steam Emitter (Pentol Bakar Arief, Seblak Rakyat, RM Padang, Depot Sari Asih!)
    this.steam = createSteamEmitter(40);
    this.steam.setOrigins(this.steamOrigins);
    this.scene.add(this.steam.points);

    // Merge project upgrade groups from Hero & Outer builders
    for (const src of [heroRes.upgradeGroups, outerRes.upgradeGroups]) {
      for (const [k, list] of Object.entries(src)) {
        const pid = k as SitubondoProjectId;
        if (!this.upgradeGroups[pid]) this.upgradeGroups[pid] = [];
        if (list) this.upgradeGroups[pid]!.push(...list);
      }
    }

    // Batch non-dynamic static geometry for silky 60 FPS!
    batchStaticGroup(this.worldRoot, 'batch_situbondo_city');

    // Glow Halos for Streetlamps, Masjid Minarets, Bundaran & Monumen Garuda
    this.glowHalos = new GlowHaloSystem();
    this.glowHalos.addMany(roadsRes.lampGlowHalos);
    this.glowHalos.addMany(heroRes.lampGlowHalos);
    this.glowHalos.rebuildIfNeeded();
    this.scene.add(this.glowHalos.points);

    // Living LHT Pantura/Bundaran Traffic & Alun-Alun Pedestrians
    this.traffic = new SitubondoTrafficSystem(this.scene, this.mats, this.pickables);

    // Selection Highlight Ring
    const ringGeo = new THREE.RingGeometry(4.8, 5.8, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#FDE047',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    this.customDisposables.push(ringGeo, ringMat);
    this.highlightRing = new THREE.Mesh(ringGeo, ringMat);
    this.highlightRing.rotation.x = -Math.PI / 2;
    this.highlightRing.position.y = 0.28;
    this.highlightRing.visible = false;
    this.scene.add(this.highlightRing);

    // Floating Clickable Pill over Pantura Tourist Bus
    this.busPillEl = document.createElement('button');
    this.busPillEl.type = 'button';
    this.busPillEl.className = 'world-rush-tag situbondo-bus-tag';
    this.busPillEl.textContent = '🚌 Sambut Bus!';
    this.busPillEl.setAttribute('aria-label', 'Sambut Bus Wisata Pantura');
    this.busPillEl.style.pointerEvents = 'auto';
    this.busPillEl.style.cursor = 'pointer';
    this.busPillEl.addEventListener('click', () => {
      const offer = this.store.state.activeConvoys[0];
      if (offer) this.cb.onPick?.({ kind: 'convoy', id: offer.id, label: offer.label });
    });
    this.labelsLayer.appendChild(this.busPillEl);

    // Post-processing
    this.postfx = new PostProcessingPipeline(this.renderer, this.scene, this.camera);

    // Universal Playable Chibi Avatar (default TPP on entry; honors explicit ?qaView for aerial QA captures)
    const urlParams = new URLSearchParams(window.location.search);
    const hasExplicitAerialQa = urlParams.has('qaView') || urlParams.has('qaBuilding');
    this.avatar = new UniversalAvatarSystem({
      scene: this.scene,
      camera: this.camera,
      controls: this.controls,
      canvas: this.canvas,
      mats: this.mats,
      labelsLayer: this.labelsLayer,
      overlayHost: this.canvas.parentElement ?? document.body,
      adapter: this.createAvatarAdapter(),
      initialMode: hasExplicitAerialQa ? 'free-orbit' : 'tpp-follow',
    });

    this.applyGraphicsQuality(store.state.graphicsQuality);
    this.syncVisualState();
    this.updateAtmosphere(store.state.hour, true);
    this.handleResize();
    this.bindEvents();
    this.exposeQaAndDiagnostics();

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  /**
   * Context7 official Three.js cityBounds shadow camera fitting:
   * Projects all 8 corners of the Situbondo city bounds into light space so shadows stay crisp across 200m!
   */
  private fitSunShadowFrustum() {
    const lightSpace = new THREE.Quaternion()
      .setFromRotationMatrix(
        new THREE.Matrix4().lookAt(this.sunLight.position, new THREE.Vector3(0, 0, 0), THREE.Object3D.DEFAULT_UP),
      )
      .invert();

    const fit = new THREE.Box3();
    const corner = new THREE.Vector3();
    const min = SITUBONDO_SPATIAL.boundsMin;
    const max = SITUBONDO_SPATIAL.boundsMax;

    for (let i = 0; i < 8; i++) {
      corner
        .set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z)
        .sub(this.sunLight.position)
        .applyQuaternion(lightSpace);
      fit.expandByPoint(corner);
    }

    const pad = 4;
    const cam = this.sunLight.shadow.camera;
    cam.left = fit.min.x - pad;
    cam.right = fit.max.x + pad;
    cam.bottom = fit.min.y - pad;
    cam.top = fit.max.y + pad;
    cam.near = Math.max(1, -fit.max.z - pad);
    cam.far = -fit.min.z + pad;
    cam.updateProjectionMatrix();
  }

  public setRenderPaused(paused: boolean) {
    this.renderPaused = paused;
    if (!paused) this.lastTime = performance.now();
  }

  public applyGraphicsQuality(q: GraphicsQuality) {
    const dpr = window.devicePixelRatio || 1;
    if (q === 'low') {
      this.renderer.setPixelRatio(0.8);
      this.renderer.shadowMap.enabled = false;
      this.renderer.shadowMap.autoUpdate = false;
      this.sunLight.castShadow = false;
    } else if (q === 'balanced') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.15));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.autoUpdate = false;
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 1.4));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.autoUpdate = false;
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
    }
    this.postfx.setQuality(q);
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.handleResize();
  }

  public syncVisualState() {
    const s = this.store.state;
    for (const [projId, tiers] of Object.entries(this.upgradeGroups)) {
      const lv = s.projects[projId as SitubondoProjectId] ?? 0;
      tiers?.forEach((tierObj, idx) => {
        tierObj.visible = lv >= idx + 1;
      });
    }
    this.festivalGroup.visible = s.festivalTimer > 0;
    this.traffic.syncConvoyOffer(s.activeConvoys);
    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  private createAvatarAdapter(): WorldAvatarAdapter {
    const S = SITUBONDO_SPATIAL;
    const boxes: AvatarObstacleBox[] = [];
    const circles: AvatarObstacleCircle[] = [
      // Monumen Garuda pedestal (surrounding Promenade stays walkable!)
      { x: 0, z: -37, radius: 2.6, maxY: 8.0, label: 'monumen_garuda' },
      // Bundaran Alun-Alun Situbondo central fountain island
      { x: S.bundaranX, z: S.bundaranZ, radius: S.bundaranIslandR + 0.35, maxY: 6.5, label: 'bundaran_island' },
    ];

    // Canal water segments (leaving both PU bridges at z=-52 & z=+50 walkable!)
    const canalMinX = S.canalX - S.canalWaterWidth * 0.5 - 0.4;
    const canalMaxX = S.canalX + S.canalWaterWidth * 0.5 + 0.4;
    boxes.push(
      // Monument signboard wall ("ALUN-ALUN SITUBONDO") so Chibi walks cleanly around it
      { minX: -6.8, maxX: 6.8, minZ: -41.5, maxZ: -39.3, maxY: 4.4, label: 'alun_signboard' },
      { minX: canalMinX, maxX: canalMaxX, minZ: -105, maxZ: S.panturaZ - (S.panturaWidth + 3.4) * 0.5, maxY: 1.0, label: 'canal_north' },
      { minX: canalMinX, maxX: canalMaxX, minZ: S.panturaZ + (S.panturaWidth + 3.4) * 0.5, maxZ: S.kartiniZ - (S.kartiniWidth + 2.8) * 0.5, maxY: 1.0, label: 'canal_mid' },
      { minX: canalMinX, maxX: canalMaxX, minZ: S.kartiniZ + (S.kartiniWidth + 2.8) * 0.5, maxZ: 105, maxY: 1.0, label: 'canal_south' },
    );

    // Solid building footprint colliders from all 22 audited buildings (skip open walkable park spaces)
    const walkableIds = new Set(['B01', 'B02', 'B03', 'B11', 'B22']);
    for (const b of SITUBONDO_BUILDINGS) {
      if (walkableIds.has(b.id)) continue;
      const halfW = b.size[0] * 0.48;
      const halfD = b.size[1] * 0.48;
      boxes.push({
        minX: b.position[0] - halfW,
        maxX: b.position[0] + halfW,
        minZ: b.position[2] - halfD,
        maxZ: b.position[2] + halfD,
        maxY: b.size[2],
        label: b.id,
      });
    }
    this.avatarObstacleBoxes = boxes;
    this.avatarObstacleCircles = circles;

    return {
      mapId: 'situbondo',
      // Scenic sunlit spawn on Alun-Alun promenade facing diagonally across green lawn, Masjid Al-Abror & Pendopo!
      spawnPosition: new THREE.Vector3(13.5, S.sidewalkY, -31.5),
      spawnYaw: -0.36,
      bounds: { minX: -96, maxX: 92, minZ: -86, maxZ: 90 },
      getGroundY: (x, z) => {
        // Road corridors
        if (Math.abs(z - S.panturaZ) <= S.panturaWidth * 0.52) return S.roadY;
        if (Math.abs(z - S.kartiniZ) <= S.kartiniWidth * 0.52) return S.roadY;
        if (Math.abs(x - S.wahidHasyimX) <= S.wahidHasyimWidth * 0.52 && z >= S.panturaZ - 6 && z <= S.kartiniZ + 6) return S.roadY;
        if (Math.abs(x - S.jakfarX) <= S.jakfarWidth * 0.52 && z >= S.panturaZ - 6 && z <= S.kartiniZ + 6) return S.roadY;
        // Central Alun-Alun park plaza & grass field
        if (x >= S.parkMinX && x <= S.parkMaxX && z >= S.parkMinZ && z <= S.parkMaxZ) {
          if (Math.abs(x) <= 22 && z >= -10 && z <= 32) return 0.12;
          return S.sidewalkY;
        }
        return 0.08;
      },
      getObstacleBoxes: () => this.avatarObstacleBoxes,
      getObstacleCircles: () => this.avatarObstacleCircles,
      findNearestInteraction: (pos, maxRadius): AvatarInteractionTarget | null => {
        // 1. Prioritize welcoming nearby active Pantura Tourist Bus
        const activeOffer = this.store.state.activeConvoys[0];
        if (activeOffer) {
          const busPos = this.traffic.getBusWorldPosition(this.scratchVec);
          if (busPos && Math.hypot(pos.x - busPos.x, pos.z - busPos.z) <= 9.5) {
            return {
              id: activeOffer.id,
              label: 'Sambut Bus Pantura!',
              position: busPos.clone(),
              kind: 'convoy',
              onInteract: () => this.cb.onPick?.({ kind: 'convoy', id: activeOffer.id, label: activeOffer.label }),
            };
          }
        }
        // 2. Nearest of 22 real-world buildings (measured from footprint edge so large landmarks trigger cleanly)
        let bestDist = maxRadius;
        let bestBldg: (typeof SITUBONDO_BUILDINGS)[number] | null = null;
        for (let i = 0; i < SITUBONDO_BUILDINGS.length; i++) {
          const b = SITUBONDO_BUILDINGS[i];
          if (b.id === 'B22') continue;
          const halfW = b.size[0] * 0.5;
          const halfD = b.size[1] * 0.5;
          const dx = Math.max(0, Math.abs(pos.x - b.position[0]) - halfW);
          const dz = Math.max(0, Math.abs(pos.z - b.position[2]) - halfD);
          const edgeDist = Math.hypot(dx, dz);
          if (edgeDist < bestDist) {
            bestDist = edgeDist;
            bestBldg = b;
          }
        }
        if (bestBldg) {
          const chosen = bestBldg;
          return {
            id: chosen.id,
            label: `Audit ${chosen.shortName}`,
            position: new THREE.Vector3(chosen.position[0], 1.8, chosen.position[2]),
            kind: 'building',
            onInteract: () => this.cb.onPick?.({ kind: 'building', id: chosen.id, label: chosen.name }),
          };
        }
        return null;
      },
      getDefaultFreeCamera: () => {
        const ov = SITUBONDO_CAMERA_PRESETS.overview;
        return {
          position: new THREE.Vector3(ov.pos[0], ov.pos[1], ov.pos[2]),
          target: new THREE.Vector3(ov.target[0], ov.target[1], ov.target[2]),
        };
      },
      isInteractionBlocked: () => {
        if (document.querySelector('dialog[open]')) return true;
        const story = document.getElementById('stb-story-overlay');
        return Boolean(story && !story.hidden);
      },
    };
  }

  public focusBuilding(buildingId: SitubondoBuildingId, snap = false) {
    this.avatar?.setCameraMode('free-orbit', snap);
    const def = SITUBONDO_BUILDINGS.find((b) => b.id === buildingId);
    if (!def) return;
    const target = new THREE.Vector3(def.position[0], Math.min(def.size[2] * 0.35, 4.5), def.position[2]);
    const pos = new THREE.Vector3(
      def.position[0] + def.cameraOffset[0],
      def.cameraOffset[1],
      def.position[2] + def.cameraOffset[2],
    );
    const ringRadius = Math.max(4.5, Math.min(18, Math.max(def.size[0], def.size[1]) * 0.48));
    this.highlightRing.scale.set(ringRadius / 5.3, ringRadius / 5.3, 1);
    this.highlightRing.position.set(def.position[0], 0.32, def.position[2]);
    this.highlightRing.visible = buildingId !== 'B22';

    if (snap) {
      this.glideTarget = null;
      this.glidePos = null;
      this.controls.target.copy(target);
      this.camera.position.copy(pos);
      this.controls.update();
    } else {
      this.glideTarget = target;
      this.glidePos = pos;
    }
  }

  public focusPreset(name: keyof typeof SITUBONDO_CAMERA_PRESETS, snap = false) {
    this.avatar?.setCameraMode('free-orbit', snap);
    const p = SITUBONDO_CAMERA_PRESETS[name];
    if (!p) return;
    this.highlightRing.visible = false;
    const target = new THREE.Vector3(p.target[0], p.target[1], p.target[2]);
    const pos = new THREE.Vector3(p.pos[0], p.pos[1], p.pos[2]);
    if (snap) {
      this.glideTarget = null;
      this.glidePos = null;
      this.controls.target.copy(target);
      this.camera.position.copy(pos);
      this.controls.update();
    } else {
      this.glideTarget = target;
      this.glidePos = pos;
    }
  }

  private updateAtmosphere(hour: number, force = false) {
    const h = this.qaHourOverride ?? hour;
    const festivalActive = this.store.state.festivalTimer > 0;
    const needsHeavyAtmo = force || Math.abs(h - this.lastAtmoHour) >= 0.018 || festivalActive !== this.lastFestivalActive;

    if (needsHeavyAtmo) {
      this.lastAtmoHour = h;
      this.lastFestivalActive = festivalActive;

      const tDay = THREE.MathUtils.clamp((h - 6) / 14, 0, 1);
      const sunElev = Math.sin(tDay * Math.PI);
      const nightFactor = THREE.MathUtils.clamp((h - 17.4) / 2.2, 0, 1);
      this.lastNightFactor = nightFactor;

      const sunAz = (tDay - 0.5) * Math.PI * 0.85;
      const sunY = Math.max(16, sunElev * 86);
      this.sunLight.position.set(Math.sin(sunAz) * 78, sunY, Math.cos(sunAz) * 58);

      const sunsetBand = Math.exp(-Math.pow((h - 17.3) / 1.35, 2));
      this.atmoZenith.copy(this.atmoZenithDay).lerp(this.atmoZenithSunset, sunsetBand * 0.78).lerp(this.atmoZenithNight, nightFactor);
      this.atmoHorizon.copy(this.atmoHorizonDay).lerp(this.atmoHorizonSunset, sunsetBand * 0.85).lerp(this.atmoHorizonNight, nightFactor);
      this.atmoSunCol.copy(this.atmoSunDay).lerp(this.atmoSunSunset, sunsetBand * 0.75).lerp(this.atmoSunNight, nightFactor * 0.65);

      this.scene.background = this.atmoHorizon;
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.copy(this.atmoHorizon);
      }

      this.sunLight.color.copy(this.atmoSunCol);
      this.sunLight.intensity = THREE.MathUtils.lerp(2.42, 0.65, nightFactor);
      this.hemiLight.intensity = THREE.MathUtils.lerp(0.74, 0.36, nightFactor);
      this.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.06, 0.94, nightFactor);

      const atmo = this.hdri.update(this.scene, this.sunLight, this.hemiLight, h, 'sunny', false);
      this.sunLight.position.set(Math.sin(sunAz) * 78, sunY, Math.cos(sunAz) * 58);
      this.fitSunShadowFrustum();

      const glowBoost = Math.max(nightFactor, festivalActive ? 0.88 : 0);
      this.glowHalos.setLighting(glowBoost, this.renderer.getPixelRatio(), false);
      this.postfx.setBloomAtmosphere(nightFactor, atmo.sunsetFactor);

      // Warm window, shopfront & lamp emission at dusk/night or during Festival!
      for (const m of this.mats.nightEmissiveMaterials) {
        m.emissiveIntensity = THREE.MathUtils.lerp(0.22, 1.45, glowBoost);
      }
      for (const m of this.mats.neighborhoodLampMaterials) {
        m.emissiveIntensity = THREE.MathUtils.lerp(0.16, 1.55, glowBoost);
      }
      this.mats.matLampBulb.emissiveIntensity = THREE.MathUtils.lerp(0.4, 2.2, glowBoost);
      if (this.renderer.shadowMap.enabled) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    }

    // Silky 60 FPS animated clouds & canal water ripples (zero heap allocations!)
    this.skyDome.update(this.elapsed, this.sunLight.position, this.atmoZenith, this.atmoHorizon, this.atmoSunCol, this.lastNightFactor * 0.9, 0.36);
    this.canalWater.update(this.elapsed, this.sunLight.position, this.atmoHorizon, this.atmoSunCol, this.lastNightFactor);
  }

  private exposeQaAndDiagnostics() {
    const win = window as unknown as Record<string, unknown>;
    win.__SCENE_READY__ = true;
    win.__SITUBONDO_SCENE__ = this;
    win.__THREE_SCENE__ = this.scene;
    win.__THREE_RENDERER__ = this.renderer;
    win.__THREE_CAMERA__ = this.camera;
    win.__SCENE__ = this.scene;
    win.__RENDERER__ = this.renderer;
    win.__CAMERA__ = this.camera;

    const getBuildingAuditSnapshot = () => {
      const box = new THREE.Box3();
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      return SITUBONDO_BUILDINGS.map((b) => {
        const obj = this.worldRoot.getObjectByName(`building_${b.id}`);
        if (!obj) return { id: b.id, name: b.name, present: false };
        box.setFromObject(obj);
        box.getSize(size);
        box.getCenter(center);
        return {
          id: b.id,
          name: b.name,
          present: true,
          boundsCenter: [Number(center.x.toFixed(1)), Number(center.y.toFixed(1)), Number(center.z.toFixed(1))],
          boundsSize: [Number(size.x.toFixed(1)), Number(size.y.toFixed(1)), Number(size.z.toFixed(1))],
        };
      });
    };

    win.__SCENE_DIAGNOSTICS__ = () => ({
      mapId: 'situbondo',
      ready: true,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      buildings: getBuildingAuditSnapshot(),
      state: {
        day: this.store.state.day,
        hour: Number(this.store.state.hour.toFixed(2)),
        kasKoperasi: this.store.state.kasKoperasi,
        keramaianPantura: this.store.state.keramaianPantura,
        harmoniSantri: this.store.state.harmoniSantri,
        storyChapter: this.store.state.storyChapter,
        projects: this.store.state.projects,
      },
    });

    win.__SITUBONDO_QA__ = (opts: {
      building?: SitubondoBuildingId;
      view?: keyof typeof SITUBONDO_CAMERA_PRESETS;
      hour?: number;
      upgradeAllLevel?: number;
      festival?: boolean;
    }) => {
      if (typeof opts.hour === 'number') this.qaHourOverride = opts.hour;
      if (typeof opts.upgradeAllLevel === 'number') {
        for (const k of Object.keys(this.store.state.projects) as SitubondoProjectId[]) {
          this.store.state.projects[k] = opts.upgradeAllLevel;
        }
      }
      if (opts.festival) this.store.state.festivalTimer = 40;
      this.syncVisualState();
      this.updateAtmosphere(this.store.state.hour);
      if (opts.building) this.focusBuilding(opts.building, true);
      else if (opts.view) this.focusPreset(opts.view, true);
      return (win.__SCENE_DIAGNOSTICS__ as () => unknown)();
    };

    // URL query QA triggers (`?map=situbondo&qaView=masjid&qaHour=10.5&qaUpgrade=3`)
    const params = new URLSearchParams(window.location.search);
    const qaView = params.get('qaView') as keyof typeof SITUBONDO_CAMERA_PRESETS | null;
    const qaBuilding = params.get('qaBuilding') as SitubondoBuildingId | null;
    const qaHour = params.get('qaHour');
    const qaUpgrade = params.get('qaUpgrade');
    const qaFestival = params.get('qaFestival') === '1';
    if (qaView || qaBuilding || qaHour || qaUpgrade || qaFestival) {
      (win.__SITUBONDO_QA__ as (o: Record<string, unknown>) => void)({
        view: qaView ?? undefined,
        building: qaBuilding ?? undefined,
        hour: qaHour !== null ? Number(qaHour) : undefined,
        upgradeAllLevel: qaUpgrade !== null ? Number(qaUpgrade) : undefined,
        festival: qaFestival,
      });
    }
  }

  private handleResize = () => {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.viewportW = w;
    this.viewportH = h;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.fov = this.camera.aspect < 0.75 ? 52 : 42;
    this.camera.updateProjectionMatrix();
    this.avatar?.syncBaseFov(this.camera.fov);
    this.renderer.setSize(w, h, false);
    this.postfx.setSize(w, h, this.renderer.getPixelRatio());
  };

  private raycastPick(clientX: number, clientY: number): SitubondoPick | null {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    for (const hit of hits) {
      let cur: THREE.Object3D | null = hit.object;
      while (cur) {
        if (cur.userData?.pick) return cur.userData.pick as SitubondoPick;
        cur = cur.parent;
      }
    }
    return null;
  }

  private onPointerDown = (e: PointerEvent) => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.dragged = false;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.avatar?.shouldBlockWorldPick()) {
      this.cb.onHover?.(null, e.clientX, e.clientY);
      return;
    }
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (dx * dx + dy * dy > 36) this.dragged = true;

    const now = performance.now();
    if (now - this.lastHoverAt < 90) return;
    this.lastHoverAt = now;
    const pick = this.raycastPick(e.clientX, e.clientY);
    this.canvas.style.cursor = pick ? 'pointer' : 'grab';
    this.cb.onHover?.(pick, e.clientX, e.clientY);
  };

  private onClick = (e: MouseEvent) => {
    if (this.avatar?.shouldBlockWorldPick()) return;
    if (this.dragged) return;
    const pick = this.raycastPick(e.clientX, e.clientY);
    if (pick) this.cb.onPick?.(pick);
  };

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('click', this.onClick);
  }

  private updateProjectedBusPill() {
    const pos = this.traffic.getBusWorldPosition(this.scratchVec);
    if (!pos) {
      this.busPillEl.style.display = 'none';
      return;
    }
    pos.project(this.camera);
    if (pos.z > 1 || pos.x < -0.95 || pos.x > 0.95 || pos.y < -0.92 || pos.y > 0.92) {
      this.busPillEl.style.display = 'none';
      return;
    }
    const w = this.viewportW;
    const h = this.viewportH;
    const rawX = (pos.x * 0.5 + 0.5) * w;
    const rawY = (-pos.y * 0.5 + 0.5) * h;
    const halfW = 74;
    const pillH = 34;
    const padX = 12;
    const minY = Math.min(h - 136, (w <= 680 ? 158 : 138) + pillH);
    const maxY = Math.max(minY, h - 136);
    const x = THREE.MathUtils.clamp(rawX, halfW + padX, Math.max(halfW + padX, w - halfW - padX));
    const y = THREE.MathUtils.clamp(rawY - 24, minY, maxY);

    // Hide projected world bus pill whenever it would overlap desktop/tablet side HUD cards.
    if (w > 680) {
      const leftSafe = w >= 1440 ? 280 : 252;
      const rightSafe = w - (w >= 1440 ? 316 : 278);
      if (y - pillH < 380 && (x - halfW < leftSafe || x + halfW > rightSafe)) {
        this.busPillEl.style.display = 'none';
        return;
      }
    }

    this.busPillEl.style.display = 'inline-flex';
    this.busPillEl.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) translate(-50%, -100%)`;
  }

  private loop = (now: number) => {
    this.rafId = requestAnimationFrame(this.loop);
    if (this.renderPaused) return;

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    this.store.update(dt);
    this.traffic.syncConvoyOffer(this.store.state.activeConvoys);
    this.traffic.update(dt, this.elapsed);

    // Animate Bundaran & Promenade Dancing Fountain Jets + Culinary Steam + Zibond Barber Pole!
    const jetPulse = 1 + Math.sin(this.elapsed * 5.2) * 0.14;
    this.bundaranFountainJet.scale.set(1, jetPulse, 1);
    this.bundaranFountainJet.rotation.y += dt * 0.9;
    this.promenadeFountainJets.forEach((jet, idx) => {
      const p = 1 + Math.sin(this.elapsed * 6.0 + idx * 1.4) * 0.22;
      jet.scale.set(1, p, 1);
      jet.rotation.y -= dt * 1.1;
    });
    if (this.barberPole) this.barberPole.rotation.y += dt * 3.2;
    this.steam.update(this.elapsed);

    if (!this.avatar.isTppActive()) {
      if (this.glideTarget && this.glidePos) {
        const a = 1 - Math.exp(-5.0 * dt);
        this.controls.target.lerp(this.glideTarget, a);
        this.camera.position.lerp(this.glidePos, a);
        if (this.controls.target.distanceTo(this.glideTarget) < 0.15 && this.camera.position.distanceTo(this.glidePos) < 0.25) {
          this.glideTarget = null;
          this.glidePos = null;
        }
      }

      this.controls.target.x = THREE.MathUtils.clamp(this.controls.target.x, -95, 95);
      this.controls.target.z = THREE.MathUtils.clamp(this.controls.target.z, -88, 92);
      this.controls.target.y = THREE.MathUtils.clamp(this.controls.target.y, 0.5, 16);
      this.controls.update();
    }

    this.avatar.update(dt, this.elapsed, this.viewportW, this.viewportH, false);

    if (this.highlightRing.visible) {
      const pulse = 1 + Math.sin(this.elapsed * 4.2) * 0.06;
      this.highlightRing.scale.z = 1;
      (this.highlightRing.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(this.elapsed * 4.2) * 0.28;
      this.highlightRing.position.y = 0.28 + (pulse - 1) * 0.2;
    }

    // Throttled dynamic shadow refresh (keeps character + bus shadows crisp with zero lag!)
    if (this.renderer.shadowMap.enabled) {
      this.shadowUpdateTimer += dt;
      if (this.shadowUpdateTimer >= 0.16) {
        this.shadowUpdateTimer = 0;
        this.renderer.shadowMap.needsUpdate = true;
      }
    }

    this.updateAtmosphere(this.store.state.hour);
    this.updateProjectedBusPill();
    this.postfx.render();
  };

  public dispose() {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('click', this.onClick);
    this.busPillEl.remove();
    this.avatar.dispose();

    const win = window as unknown as Record<string, unknown>;
    delete win.__SITUBONDO_SCENE__;
    delete win.__SITUBONDO_QA__;

    // Complete Context7-verified GPU cleanup!
    this.postfx.dispose();
    this.glowHalos.dispose();
    this.hdri.dispose();
    this.traffic.dispose();
    this.steam.dispose();
    this.scene.remove(this.steam.points);
    disposeGroupChildren(this.worldRoot);
    this.scene.remove(this.worldRoot);
    for (const d of this.customDisposables) d.dispose();
    this.customDisposables.length = 0;
    this.skyDome.mesh.geometry.dispose();
    this.skyDome.material.dispose();
    this.controls.dispose();
    this.mats.dispose();
    this.renderer.dispose();
  }
}
