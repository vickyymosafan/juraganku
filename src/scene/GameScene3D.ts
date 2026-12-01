import * as THREE from 'three';
import { LAND_PLOTS, PARTNERS } from '../game/catalog';
import type { GameStore } from '../game/store';
import type { GraphicsQuality, Interactive3DPick, PropertyStage, StoryChapter, WorldSaleBurst } from '../game/types';
import { formatRp } from '../ui/format';
import { CameraDirector, type ChapterCameraFocus } from './cameraDirector';
import { DistrictCharacters } from './characters';
import { buildDistrictEnvironment, type EnvironmentHandles } from './environment';
import { MaterialLibrary } from './materials';
import { buildDecorExtras, rebuildPlayerProperty } from './playerProperty';
import { rebuildPlots3D } from './plots3d';
import {
  createRainSystem,
  createSkyDome,
  createSteamEmitter,
  type RainSystemHandles,
  type SkyDomeHandles,
  type SteamParticleHandles,
} from './shaders';

export interface SceneCallbacks {
  onPick?: (pick: Interactive3DPick) => void;
  onHover?: (pick: Interactive3DPick | null, clientX: number, clientY: number) => void;
  onFps?: (fps: number) => void;
}

interface FloatingDomFx {
  el: HTMLDivElement;
  worldPos: THREE.Vector3;
  age: number;
  life: number;
}

export class GameScene3D {
  private canvas: HTMLCanvasElement;
  private labelsLayer: HTMLDivElement;
  private fxLayer: HTMLDivElement;
  private store: GameStore;
  private cb: SceneCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camDir: CameraDirector;
  private mats: MaterialLibrary;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;

  private skyDome: SkyDomeHandles;
  private env: EnvironmentHandles;
  private steam: SteamParticleHandles;
  private rain: RainSystemHandles;
  private characters: DistrictCharacters;

  private propertyGroup = new THREE.Group();
  private plotsGroup = new THREE.Group();
  private fairyLightsGroup: THREE.Group;
  private mascotCat: THREE.Group;

  private worldPickables: THREE.Object3D[] = [];
  private stallPositions = new Map<string, THREE.Vector3>();
  private plotAnchors = new Map<string, THREE.Vector3>();
  private queueAnchors: THREE.Vector3[] = [];
  private barberPole: THREE.Object3D | null = null;
  private popAnimations: { obj: THREE.Object3D; progress: number }[] = [];
  private prevOwnedPlots = new Set<string>();
  private prevPropertyStage = 0;

  // Raycasting & Hover Ring
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };
  private lastPointerDragged = false;
  private hoveredPick: Interactive3DPick | null = null;
  private hoverRing: THREE.Mesh;

  // Scratch vectors & atmospheric colors (zero per-frame heap alloc)
  private scratchVec = new THREE.Vector3();
  private scratchSunDir = new THREE.Vector3();
  private scratchSky = new THREE.Color();
  private scratchZenith = new THREE.Color();
  private scratchSun = new THREE.Color();
  private dummy = new THREE.Object3D();

  private zenithDay = new THREE.Color('#3B97D8');
  private horizonDay = new THREE.Color('#CBEFFB');
  private zenithSunset = new THREE.Color('#6D437A');
  private horizonSunset = new THREE.Color('#F79A60');
  private zenithNight = new THREE.Color('#0B152C');
  private horizonNight = new THREE.Color('#1E3259');
  private horizonRain = new THREE.Color('#8BA4B4');
  private sunDay = new THREE.Color('#FFF8E4');
  private sunSunset = new THREE.Color('#FF9D5C');
  private sunNight = new THREE.Color('#8AB4F8');

  // Projected 3D DOM overlays (Rush Order Pill + Clickable Order Speech Bubbles + Sale Popups)
  private rushLabelEl: HTMLDivElement;
  private lastRushVisible = false;
  private lastRushKind: 'ojol' | 'vip' | null = null;
  private orderBubbleEls = new Map<string, HTMLButtonElement>();
  private floatingFx: FloatingDomFx[] = [];

  // Loop & Performance tracking
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private renderPaused = false;
  private lastHoverRayAt = 0;
  private viewportW = 1280;
  private viewportH = 720;
  private fpsFrames = 0;
  private fpsTimer = 0;
  private currentFps = 60;
  private shadowTimer = 0;
  private shadowUpdateInterval = 0.25;
  private lastSunPos = new THREE.Vector3(0, -999, 0);

  constructor(
    canvas: HTMLCanvasElement,
    labelsLayer: HTMLDivElement,
    fxLayer: HTMLDivElement,
    store: GameStore,
    cb: SceneCallbacks,
  ) {
    this.canvas = canvas;
    this.labelsLayer = labelsLayer;
    this.fxLayer = fxLayer;
    this.store = store;
    this.cb = cb;

    // 1. Renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: store.state.graphicsQuality !== 'low',
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    // 2. Scene, Sky Dome & Atmospheric Fog
    this.scene = new THREE.Scene();
    this.scene.background = this.horizonDay.clone();
    this.scene.fog = new THREE.FogExp2('#CBEFFB', 0.0068);

    this.skyDome = createSkyDome();
    this.scene.add(this.skyDome.mesh);

    // 3. Camera Director & Lighting Rig
    this.camDir = new CameraDirector(canvas, this.scene);

    this.hemiLight = new THREE.HemisphereLight('#FFFDF4', '#6D9361', 1.18);
    this.hemiLight.position.set(0, 42, 0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#FFF8E4', 1.9);
    this.sunLight.position.set(24, 34, 20);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.bias = -0.00025;
    this.sunLight.shadow.normalBias = 0.015;
    this.sunLight.shadow.radius = 1.6;
    const sc = this.sunLight.shadow.camera;
    sc.left = -32;
    sc.right = 32;
    sc.top = 28;
    sc.bottom = -28;
    sc.near = 2;
    sc.far = 90;
    sc.updateProjectionMatrix();
    this.scene.add(this.sunLight);

    // 4. Procedural PBR Materials, Distrik Environment, Dynamic Property, Plots & Characters
    this.mats = new MaterialLibrary();
    this.env = buildDistrictEnvironment(this.scene, this.mats);

    this.propertyGroup.name = 'player_property_root';
    this.plotsGroup.name = 'land_plots_root';
    this.scene.add(this.propertyGroup, this.plotsGroup);

    const extras = buildDecorExtras(this.scene, this.mats);
    this.fairyLightsGroup = extras.fairyLightsGroup;
    this.mascotCat = extras.mascotCat;

    this.steam = createSteamEmitter(48);
    this.scene.add(this.steam.points);
    this.rain = createRainSystem(420);
    this.scene.add(this.rain.points);

    this.characters = new DistrictCharacters(this.scene, this.mats);

    this.hoverRing = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 1.48, 28),
      new THREE.MeshBasicMaterial({ color: '#FFE066', side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
    );
    this.hoverRing.rotation.x = -Math.PI / 2;
    this.hoverRing.visible = false;
    this.scene.add(this.hoverRing);

    // Floating Beacon Pill for Ojol / VIP Rush Order
    this.rushLabelEl = document.createElement('div');
    this.rushLabelEl.className = 'world-rush-tag';
    this.rushLabelEl.textContent = '🛵 ORDER KILAT! KLIK';
    this.labelsLayer.appendChild(this.rushLabelEl);

    this.prevPropertyStage = store.state.propertyStage;
    for (const pid of store.state.unlockedPlots) this.prevOwnedPlots.add(pid);

    this.syncWorld(false);
    this.camDir.resetForStage(store.state.propertyStage);
    this.applyGraphicsQuality(store.state.graphicsQuality);
    this.handleResize();
    this.bindEvents();
    this.exposeDiagnostics();

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public setRenderPaused(paused: boolean) {
    this.renderPaused = paused;
    if (!paused) {
      this.lastTime = performance.now();
    }
  }

  public applyGraphicsQuality(q: GraphicsQuality) {
    const dpr = window.devicePixelRatio || 1;
    if (q === 'low') {
      this.renderer.setPixelRatio(0.75);
      this.renderer.shadowMap.enabled = false;
      this.renderer.shadowMap.autoUpdate = false;
      this.sunLight.castShadow = false;
      this.renderer.toneMapping = THREE.NoToneMapping;
    } else if (q === 'balanced') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.1));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.autoUpdate = false;
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.shadowUpdateInterval = 0.25;
      this.lastSunPos.set(0, -999, 0);
      this.shadowTimer = this.shadowUpdateInterval;
      this.renderer.shadowMap.needsUpdate = true;
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 1.4));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.autoUpdate = false;
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.shadowUpdateInterval = 1 / 30;
      this.shadowTimer = this.shadowUpdateInterval;
      this.renderer.shadowMap.needsUpdate = true;
    }
    const isUltra = q === 'ultra';
    this.characters.setShadowsEnabled(isUltra);
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
    this.handleResize();
  }

  public syncWorld(animateNew = true) {
    const s = this.store.state;
    this.worldPickables.length = 0;

    const stageChanged = animateNew && s.propertyStage > this.prevPropertyStage;
    const propRes = rebuildPlayerProperty(
      this.propertyGroup,
      s,
      this.mats,
      this.worldPickables,
      stageChanged,
      this.popAnimations,
    );
    this.stallPositions = propRes.stallPositions;
    this.queueAnchors = propRes.queueAnchors;
    this.barberPole = propRes.barberPole;
    this.steam.setOrigins(propRes.steamOrigins);

    this.plotAnchors = rebuildPlots3D(
      this.plotsGroup,
      s,
      this.mats,
      this.worldPickables,
      this.prevOwnedPlots,
      animateNew,
      this.popAnimations,
    );

    this.characters.syncCrewAndNpcs(s, propRes.crewSlots);
    this.characters.syncActiveOrders(s.activeOrders, this.queueAnchors);

    this.fairyLightsGroup.visible = s.hasFairyLights;
    this.mascotCat.visible = s.hasMascotCat;

    if (stageChanged) {
      this.camDir.resetForStage(s.propertyStage);
      this.spawnFloatingText(new THREE.Vector3(0, 3.2, 1.0), '🏗️ NAIK KELAS BERHASIL!', 'is-vip');
      this.characters.spawnCoinBurst(new THREE.Vector3(0, 2.0, 1.5), 28);
    }

    this.prevPropertyStage = s.propertyStage;
    this.prevOwnedPlots.clear();
    for (const pid of s.unlockedPlots) this.prevOwnedPlots.add(pid);

    this.updateMissionWaypoint();

    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  private updateMissionWaypoint() {
    const s = this.store.state;
    if (s.propertyStage === 0) {
      this.camDir.setWaypoint(new THREE.Vector3(0, 4.15, 0.5));
    } else if (s.propertyStage === 1) {
      this.camDir.setWaypoint(new THREE.Vector3(0, 4.9, 0.2));
    } else if (s.storyChapter >= 4 && s.unlockedPlots.length < 7) {
      const nextPlot = Array.from(this.plotAnchors.entries()).find(([id]) => !s.unlockedPlots.includes(id));
      if (nextPlot) {
        this.camDir.setWaypoint(new THREE.Vector3(nextPlot[1].x, 5.1, nextPlot[1].z));
        return;
      }
      this.camDir.setWaypoint(null);
    } else {
      this.camDir.setWaypoint(null);
    }
  }

  public focusChapter(focus: ChapterCameraFocus) {
    this.camDir.focusChapter(focus);
  }

  public resetCamera() {
    this.camDir.resetForStage(this.store.state.propertyStage);
  }

  public setCameraPreset(preset: 'isometric' | 'front' | 'top' | 'side') {
    this.camDir.setPreset(preset);
  }

  public focusOnStall(stallId: string) {
    const pos = this.stallPositions.get(stallId) ?? new THREE.Vector3(0, 1.8, 1.2);
    this.camDir.glideTo(pos, new THREE.Vector3(pos.x + 8.5, pos.y + 8.0, pos.z + 12.5));
  }

  public focusOnPlot(plotId: string) {
    const pos = this.plotAnchors.get(plotId);
    if (!pos) return;
    this.camDir.glideTo(pos, new THREE.Vector3(pos.x + 12, pos.y + 12, pos.z + 15));
  }

  public focusOnQueue() {
    const first = this.queueAnchors[0] ?? new THREE.Vector3(0, 1.0, 2.5);
    this.camDir.glideTo(
      new THREE.Vector3(0, 1.4, first.z - 0.6),
      new THREE.Vector3(7.5, 7.2, first.z + 10.5),
    );
  }

  public spawnSaleBurst(burst: WorldSaleBurst) {
    const anchor =
      (burst.orderId ? this.characters.getOrderHeadPosition(burst.orderId) : null) ??
      this.stallPositions.get(burst.stallId) ??
      new THREE.Vector3(0, 2.0, 1.5);
    this.characters.spawnCoinBurst(anchor, burst.isVip ? 18 : 8);
    this.spawnFloatingText(anchor, `${burst.emoji} ${burst.label}`, burst.isVip ? 'is-vip' : 'is-sale');
  }

  public spawnPlotCelebration(plotId: string, label: string) {
    const anchor = this.plotAnchors.get(plotId);
    if (!anchor) return;
    this.characters.spawnCoinBurst(anchor, 26);
    this.spawnFloatingText(anchor, label, 'is-vip');
  }

  public spawnFloatingText(worldPos: THREE.Vector3, text: string, extraClass = 'is-sale') {
    if (this.floatingFx.length > 14) {
      const oldest = this.floatingFx.shift();
      oldest?.el.remove();
    }
    const el = document.createElement('div');
    el.className = `float-tag ${extraClass}`;
    el.textContent = text;
    this.fxLayer.appendChild(el);
    this.floatingFx.push({
      el,
      worldPos: worldPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.1, 0.7, 0)),
      age: 0,
      life: 1.55,
    });
  }

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('click', this.onCanvasClick);
  }

  private handleResize = () => {
    const parent = this.canvas.parentElement;
    const w = parent?.clientWidth || window.innerWidth;
    const h = parent?.clientHeight || window.innerHeight;
    this.viewportW = w;
    this.viewportH = h;
    this.camDir.handleResize(w, h);
    this.renderer.setSize(w, h, false);
  };

  private raycastAt(clientX: number, clientY: number): { pick: Interactive3DPick; point: THREE.Vector3 } | null {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camDir.camera);

    const targets = [...this.characters.getAllPickables(), ...this.worldPickables];
    const hits = this.raycaster.intersectObjects(targets, false);
    for (const hit of hits) {
      let cur: THREE.Object3D | null = hit.object;
      while (cur) {
        if (cur.userData?.pick && cur.visible) {
          let vis = true;
          let p = cur.parent;
          while (p) {
            if (!p.visible) {
              vis = false;
              break;
            }
            p = p.parent;
          }
          if (vis) return { pick: cur.userData.pick as Interactive3DPick, point: hit.point };
        }
        cur = cur.parent;
      }
    }
    return null;
  }

  private onPointerDown = (e: PointerEvent) => {
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
    this.lastPointerDragged = false;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (e.buttons !== 0) {
      if (Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) > 7) {
        this.lastPointerDragged = true;
      }
      if (this.hoveredPick) {
        this.hoveredPick = null;
        this.hoverRing.visible = false;
        this.cb.onHover?.(null, e.clientX, e.clientY);
      }
      return;
    }
    const now = performance.now();
    if (now - this.lastHoverRayAt < 45) return;
    this.lastHoverRayAt = now;
    const res = this.raycastAt(e.clientX, e.clientY);
    if (res) {
      this.canvas.style.cursor = 'pointer';
      this.hoveredPick = res.pick;
      this.hoverRing.position.set(res.point.x, 0.22, res.point.z);
      this.hoverRing.visible = res.pick.kind === 'plot' || res.pick.kind === 'stall' || res.pick.kind === 'order';
      this.cb.onHover?.(res.pick, e.clientX, e.clientY);
    } else {
      this.canvas.style.cursor = 'grab';
      if (this.hoveredPick) {
        this.hoveredPick = null;
        this.hoverRing.visible = false;
        this.cb.onHover?.(null, e.clientX, e.clientY);
      }
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) > 7) {
      this.lastPointerDragged = true;
    }
  };

  private onCanvasClick = (e: MouseEvent) => {
    if (this.lastPointerDragged) return;
    const res = this.raycastAt(e.clientX, e.clientY);
    if (!res) return;

    if (res.pick.kind === 'order') {
      this.store.serveOrder(res.pick.id);
      return;
    }

    if (res.pick.kind === 'ojol' || res.pick.kind === 'vip') {
      const kind = this.characters.claimRushOrder();
      if (kind) {
        const served = this.store.serveQuickOrder(kind);
        if (served.revenue > 0) {
          this.spawnFloatingText(
            this.characters.rushOrder.position,
            `${kind === 'vip' ? '🌟 VIP' : '🛵 KILAT'} +${formatRp(served.revenue, true)} (x${served.combo})`,
            'is-vip',
          );
        }
      }
      return;
    }

    e.stopPropagation();
    const picked = res.pick;
    requestAnimationFrame(() => {
      this.cb.onPick?.(picked);
    });
  };

  private updateAtmosphere(hour: number) {
    const weather = this.store.state.weather;
    let sunsetFactor = 0;
    let nightFactor = 0;
    if (hour >= 16.2 && hour < 19.0) {
      sunsetFactor = (hour - 16.2) / 2.8;
    } else if (hour >= 19.0) {
      sunsetFactor = Math.max(0, 1 - (hour - 19.0) / 1.4);
      nightFactor = Math.min(1, (hour - 18.8) / 1.8);
    } else if (hour < 7.8) {
      sunsetFactor = Math.max(0, (7.8 - hour) / 1.2) * 0.38;
    }

    this.scratchSky.copy(weather === 'rain' ? this.horizonRain : this.horizonDay);
    this.scratchZenith.copy(weather === 'rain' ? this.horizonRain : this.zenithDay);
    if (sunsetFactor > 0) {
      this.scratchSky.lerp(this.horizonSunset, sunsetFactor * 0.85);
      this.scratchZenith.lerp(this.zenithSunset, sunsetFactor * 0.78);
    }
    if (nightFactor > 0) {
      this.scratchSky.lerp(this.horizonNight, nightFactor * 0.94);
      this.scratchZenith.lerp(this.zenithNight, nightFactor * 0.94);
    }

    (this.scene.background as THREE.Color).copy(this.scratchSky);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this.scratchSky);
      this.scene.fog.density = weather === 'rain' ? 0.01 : 0.0062;
    }

    const tDay = Math.max(0, Math.min(1, (hour - 6.5) / 14.0));
    const sunAngle = tDay * Math.PI;
    this.sunLight.position.set(Math.cos(sunAngle) * 34, 12 + Math.sin(sunAngle) * 28, 20);
    this.scratchSunDir.copy(this.sunLight.position).normalize();

    this.scratchSun.copy(this.sunDay);
    if (sunsetFactor > 0) this.scratchSun.lerp(this.sunSunset, sunsetFactor * 0.85);
    if (nightFactor > 0) this.scratchSun.lerp(this.sunNight, nightFactor * 0.9);
    this.sunLight.color.copy(this.scratchSun);

    this.sunLight.intensity = weather === 'rain' ? 1.15 : 1.95 - nightFactor * 1.15;
    this.hemiLight.intensity = 1.18 - nightFactor * 0.52;

    const emissiveBoost = 0.16 + sunsetFactor * 0.58 + nightFactor * 1.25;
    for (const m of this.mats.nightEmissiveMaterials) {
      m.emissiveIntensity = emissiveBoost;
    }

    this.skyDome.update(
      this.elapsed,
      this.scratchSunDir,
      this.scratchZenith,
      this.scratchSky,
      this.scratchSun,
      nightFactor * 0.95,
    );
    this.env.riverWater.update(this.elapsed, this.scratchSunDir, this.scratchSky, this.scratchSun);
  }

  private updateProjectedOverlays(dt: number) {
    const w = this.viewportW;
    const h = this.viewportH;
    const cam = this.camDir.camera;

    // 1. Ojol / VIP Rush Beacon Pill
    const ro = this.characters.rushOrder;
    if (ro.active) {
      this.scratchVec.copy(ro.position);
      this.scratchVec.y += 3.5;
      this.scratchVec.project(cam);
      if (this.scratchVec.z < 1) {
        const sx = (this.scratchVec.x * 0.5 + 0.5) * w;
        const sy = (-this.scratchVec.y * 0.5 + 0.5) * h;
        const inBounds = sx >= 74 && sx <= w - 74 && sy >= 110 && sy <= h - 98;
        if (!inBounds) {
          if (this.lastRushVisible) {
            this.rushLabelEl.style.display = 'none';
            this.lastRushVisible = false;
          }
        } else {
          if (!this.lastRushVisible) {
            this.rushLabelEl.style.display = 'flex';
            this.lastRushVisible = true;
          }
          if (this.lastRushKind !== ro.kind) {
            this.rushLabelEl.className = ro.kind === 'vip' ? 'world-rush-tag is-vip' : 'world-rush-tag';
            this.rushLabelEl.textContent = ro.kind === 'vip' ? '🌟 VIP VLOGGER! KLIK' : '🛵 ORDER KILAT! KLIK';
            this.lastRushKind = ro.kind;
          }
          this.rushLabelEl.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -100%)`;
        }
      } else if (this.lastRushVisible) {
        this.rushLabelEl.style.display = 'none';
        this.lastRushVisible = false;
      }
    } else if (this.lastRushVisible) {
      this.rushLabelEl.style.display = 'none';
      this.lastRushVisible = false;
    }

    // 2. Clickable 3D Customer Order Speech Bubbles!
    const orders = this.store.state.activeOrders;
    const activeIds = new Set(orders.map((o) => o.id));
    for (const [id, btn] of this.orderBubbleEls.entries()) {
      if (!activeIds.has(id)) {
        btn.remove();
        this.orderBubbleEls.delete(id);
      }
    }

    const placedBubbles: { btn: HTMLButtonElement; sx: number; sy: number }[] = [];

    for (const ord of orders) {
      let btn = this.orderBubbleEls.get(ord.id);
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'world-order-bubble';
        btn.dataset.orderId = ord.id;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.store.serveOrder(ord.id);
        });
        this.labelsLayer.appendChild(btn);
        this.orderBubbleEls.set(ord.id, btn);
      }

      const headPos = this.characters.getOrderHeadPosition(ord.id);
      if (!headPos) {
        btn.style.display = 'none';
        continue;
      }
      this.scratchVec.copy(headPos).project(cam);
      if (this.scratchVec.z >= 1) {
        btn.style.display = 'none';
        continue;
      }
      const sx = (this.scratchVec.x * 0.5 + 0.5) * w;
      let sy = (-this.scratchVec.y * 0.5 + 0.5) * h;
      const padX = w < 520 ? 58 : 78;
      const padTop = w < 520 ? 124 : 114;
      const padBot = w < 520 ? 96 : 108;
      if (sx < padX || sx > w - padX || sy < padTop || sy > h - padBot) {
        btn.style.display = 'none';
        continue;
      }

      // De-collide nearby 2D projected customer speech bubbles so none overlap or occlude!
      const minDx = w < 520 ? 116 : 122;
      const minDy = 48;
      for (let pass = 0; pass < 3; pass++) {
        let moved = false;
        for (const prev of placedBubbles) {
          if (Math.abs(sx - prev.sx) < minDx && Math.abs(sy - prev.sy) < minDy) {
            sy = prev.sy - minDy;
            moved = true;
          }
        }
        if (!moved) break;
      }
      if (sy < padTop) {
        btn.style.display = 'none';
        continue;
      }
      placedBubbles.push({ btn, sx, sy });

      const isServing = ord.status === 'serving';
      const patPct = Math.max(0, Math.min(100, Math.round((ord.patienceLeft / Math.max(1, ord.maxPatience)) * 100)));
      const fillPct = isServing ? Math.round(ord.serveProgress * 100) : patPct;
      const isUrgent = !isServing && patPct < 30;

      btn.style.display = 'flex';
      btn.className = `world-order-bubble ${isServing ? 'is-serving' : isUrgent ? 'is-urgent' : ''}`;
      btn.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -100%)`;
      const estTotal = formatRp(ord.qty * ord.unitPrice, true);
      btn.innerHTML = `
        <span class="bubble-top">${ord.emoji} x${ord.qty} <span class="bubble-price">${isServing ? 'Racik...' : estTotal}</span></span>
        <span class="bubble-bar"><span class="bubble-bar-fill" style="width:${fillPct}%"></span></span>
      `;
    }

    // 3. Floating Sale Popups
    for (let i = this.floatingFx.length - 1; i >= 0; i--) {
      const fx = this.floatingFx[i];
      fx.age += dt;
      if (fx.age >= fx.life) {
        fx.el.remove();
        this.floatingFx.splice(i, 1);
        continue;
      }
      const p = fx.age / fx.life;
      this.scratchVec.copy(fx.worldPos);
      this.scratchVec.y += p * 2.5;
      this.scratchVec.project(cam);
      const sx = (this.scratchVec.x * 0.5 + 0.5) * w;
      const sy = (-this.scratchVec.y * 0.5 + 0.5) * h;
      fx.el.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -100%) scale(${0.92 + (1 - p) * 0.16})`;
      fx.el.style.opacity = String(p > 0.72 ? Math.max(0, 1 - (p - 0.72) / 0.28) : 1);
    }
  }

  private loop = (now: number) => {
    this.rafId = requestAnimationFrame(this.loop);
    if (this.renderPaused) return;

    const dt = Math.min((now - this.lastTime) / 1000, 0.1);
    this.lastTime = now;
    this.elapsed += dt;

    // 1. Advance Fair 1x Game Simulation (automatically frozen in Rust when sessionPaused === true!)
    this.store.update(dt);

    // 2. Keep 3D Customer Queue synced with live orders
    this.characters.syncActiveOrders(this.store.state.activeOrders, this.queueAnchors);

    // 3. Camera Director & Mission Waypoint
    this.camDir.update(dt, this.elapsed);

    // 4. Animate Clouds, Fountain Jet, Barber Pole, Steam, Rain & Build Pop-Ins
    for (let i = 0; i < this.env.cloudSeeds.length; i++) {
      const c = this.env.cloudSeeds[i];
      c.x += c.speed * dt;
      if (c.x > 58) c.x = -58;
      this.dummy.position.set(c.x, c.y, c.z);
      this.dummy.scale.set(c.sx, c.sy, c.sz);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.env.cloudsMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.env.cloudsMesh.instanceMatrix.needsUpdate = true;

    this.env.fountainJet.scale.y = 0.85 + Math.sin(this.elapsed * 7.5) * 0.18;
    if (this.barberPole) this.barberPole.rotation.y += dt * 3.2;

    this.steam.update(this.elapsed);
    this.rain.update(dt, this.store.state.weather === 'rain');

    for (let i = this.popAnimations.length - 1; i >= 0; i--) {
      const anim = this.popAnimations[i];
      anim.progress = Math.min(1, anim.progress + dt * 2.2);
      const t = anim.progress;
      const bounce = t >= 1 ? 1 : 1 - Math.pow(2, -8 * t) * Math.cos(t * Math.PI * 2.5);
      const s = Math.max(0.05, bounce);
      anim.obj.scale.set(s, s, s);
      if (anim.progress >= 1) {
        anim.obj.scale.set(1, 1, 1);
        this.popAnimations.splice(i, 1);
        if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
      }
    }

    // 5. Atmosphere & Characters (including real APILL traffic light + crosswalk AI)
    this.updateAtmosphere(this.store.state.hour);
    const hasStock = Object.values(this.store.state.products).some((p) => p.stock + p.consignedStock > 0);
    if (!this.store.state.sessionPaused) {
      this.characters.update(
        dt,
        this.elapsed,
        this.store.getTrafficMultiplier(),
        this.store.state.storyChapter,
        hasStock,
        this.env.trafficLight,
        this.mascotCat,
      );
    }

    // 6. Throttled Shadow Update & Render
    if (this.renderer.shadowMap.enabled) {
      this.shadowTimer += dt;
      if (this.shadowTimer >= this.shadowUpdateInterval) {
        this.shadowTimer = 0;
        if (this.store.state.graphicsQuality === 'ultra') {
          this.renderer.shadowMap.needsUpdate = true;
        } else if (this.lastSunPos.distanceToSquared(this.sunLight.position) > 0.015) {
          this.lastSunPos.copy(this.sunLight.position);
          this.renderer.shadowMap.needsUpdate = true;
        }
      }
    }
    this.renderer.render(this.scene, this.camDir.camera);
    this.updateProjectedOverlays(dt);

    // 7. FPS Counter
    this.fpsFrames++;
    this.fpsTimer += dt;
    if (this.fpsTimer >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsTimer);
      this.cb.onFps?.(this.currentFps);
      this.fpsFrames = 0;
      this.fpsTimer = 0;
    }
  };

  private exposeDiagnostics() {
    const win = window as unknown as Record<string, unknown>;
    win.__SCENE_READY__ = true;
    win.__THREE_INSPECTOR__ = {
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camDir.camera,
      controls: this.camDir.controls,
    };
    win.__THREE_RENDERER__ = this.renderer;
    win.__APP_STATE__ = this.store.state;
    win.__SCENE_DIAGNOSTICS__ = () => {
      const info = this.renderer.info;
      return {
        ready: true,
        fps: this.currentFps,
        drawCalls: info.render.calls,
        triangles: info.render.triangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        storyChapter: this.store.state.storyChapter,
        propertyStage: this.store.state.propertyStage,
        activeOrdersCount: this.store.state.activeOrders.length,
        sessionPaused: this.store.state.sessionPaused,
        cash: this.store.state.cash,
        trafficPhase: this.env.trafficLight.phase,
        roadMetrics: this.characters.getRoadMetrics(),
      };
    };
    win.__SET_CAMERA_PRESET__ = (preset: 'isometric' | 'front' | 'top' | 'side') => {
      this.setCameraPreset(preset);
    };
    win.__SPAWN_OJOL_PREVIEW__ = (kind: 'ojol' | 'vip' = 'ojol', x = 2.6) => {
      this.characters.previewRushOrder(kind, x);
      if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
    };
    win.__PREVIEW_STAGE__ = (
      stage: number,
      opts?: {
        chapter?: number;
        unlockAllStalls?: boolean;
        unlockAllPlots?: boolean;
        hireCrew?: boolean;
        spawnOjol?: 'ojol' | 'vip';
        hour?: number;
        cameraPos?: [number, number, number];
        cameraTarget?: [number, number, number];
      },
    ) => {
      const s = this.store.state;
      s.propertyStage = Math.max(0, Math.min(4, stage)) as PropertyStage;
      s.storyChapter = (opts?.chapter ?? Math.min(5, stage)) as StoryChapter;
      if (stage >= 1) s.cartOwned = true;
      if (opts?.unlockAllStalls) {
        const partnerIds = PARTNERS.map((p) => p.id);
        let pi = 0;
        for (const st of Object.values(s.stalls)) {
          st.unlocked = true;
          st.level = Math.max(st.level, stage >= 4 ? 3 : 2);
          if (opts.hireCrew) {
            st.partnerId = partnerIds[pi % partnerIds.length];
            pi++;
          }
        }
        for (const p of Object.values(s.products)) {
          p.stock = Math.max(p.stock, 20);
        }
      }
      if (stage >= 4) {
        s.hasRoofNeon = true;
        s.hasFairyLights = true;
        s.hasMascotCat = true;
        for (const f of ['genset_auto', 'wifi_fiber', 'ac_central', 'cctv_smart', 'qris_pos']) {
          if (!s.ownedFacilities.includes(f)) s.ownedFacilities.push(f);
        }
      }
      if (opts?.unlockAllPlots) {
        s.unlockedPlots = LAND_PLOTS.map((lp) => lp.id);
      }
      if (typeof opts?.hour === 'number') {
        s.hour = opts.hour;
      }
      this.syncWorld(false);
      this.camDir.resetForStage(s.propertyStage);
      if (opts?.spawnOjol) {
        this.characters.previewRushOrder(opts.spawnOjol, 2.8);
      }
      if (opts?.cameraPos && opts?.cameraTarget) {
        this.camDir.snapTo(
          new THREE.Vector3(opts.cameraTarget[0], opts.cameraTarget[1], opts.cameraTarget[2]),
          new THREE.Vector3(opts.cameraPos[0], opts.cameraPos[1], opts.cameraPos[2]),
        );
      }
      if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
    };

    // Dev-only URL QA stage preview hook (stripped completely from production builds)
    const isDev = Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV);
    if (isDev) {
      const params = new URLSearchParams(window.location.search);
      const qaStageRaw = params.get('qaStage');
      if (qaStageRaw !== null) {
        const stNum = Number(qaStageRaw);
        const qaOjol = params.get('qaOjol') as 'ojol' | 'vip' | null;
        const qaPlots = params.get('qaPlots') === '1';
        const qaTraffic = params.get('qaTraffic') as 'red' | 'green' | null;
        const qaCam = params.get('qaCam');
        let cameraPos: [number, number, number] | undefined;
        let cameraTarget: [number, number, number] | undefined;
        if (qaCam === 'ojol') {
          cameraPos = [7.6, 4.2, 11.4];
          cameraTarget = [1.8, 1.2, 5.2];
        } else if (qaCam === 'road') {
          cameraPos = [12.0, 8.2, 23.6];
          cameraTarget = [0.0, 1.2, 10.0];
        } else if (qaCam === 'human') {
          cameraPos = [-0.6, 2.2, 5.4];
          cameraTarget = [-2.2, 1.15, 2.4];
        } else if (qaCam === 'crosswalk_close') {
          cameraPos = [5.2, 2.8, 15.8];
          cameraTarget = [0.0, 1.05, 9.8];
        } else if (qaCam === 'stage1') {
          cameraPos = [11.0, 8.0, 14.2];
          cameraTarget = [0, 1.8, 0.2];
        } else if (qaCam === 'stage2') {
          cameraPos = [13.5, 8.8, 17.5];
          cameraTarget = [0, 2.2, 0.4];
        } else if (qaCam === 'stage3') {
          cameraPos = [15.5, 11.2, 19.5];
          cameraTarget = [0, 3.6, 0.0];
        } else if (qaCam === 'stage4') {
          cameraPos = [18.5, 13.8, 23.5];
          cameraTarget = [0, 5.2, -0.8];
        } else if (qaCam === 'district') {
          cameraPos = [25.0, 22.0, 34.0];
          cameraTarget = [2.0, 2.5, 6.0];
        }
        (win.__PREVIEW_STAGE__ as (s: number, o?: Record<string, unknown>) => void)(stNum, {
          chapter: Math.min(5, stNum + (qaPlots ? 1 : 0)),
          unlockAllStalls: stNum >= 2,
          unlockAllPlots: qaPlots,
          hireCrew: stNum >= 2,
          spawnOjol: qaOjol ?? undefined,
          hour: 10.5,
          cameraPos,
          cameraTarget,
        });
        if (qaTraffic === 'red') {
          this.characters.setupRoadQaScenario('ped_crossing', this.env.trafficLight);
        } else if (qaTraffic === 'green') {
          this.characters.setupRoadQaScenario('veh_green', this.env.trafficLight);
        }
        // Hide intro cutscene overlay in QA stage preview mode so 3D architecture is unobstructed
        const applyQaOverlayHide = () => {
          const skipBtn = document.getElementById('btn-cutscene-skip');
          if (skipBtn) skipBtn.click();
          const cut = document.getElementById('cutscene-overlay');
          if (cut) cut.hidden = true;
          if (qaTraffic === 'red') {
            this.characters.setupRoadQaScenario('ped_crossing', this.env.trafficLight);
          } else if (qaTraffic === 'green') {
            this.characters.setupRoadQaScenario('veh_green', this.env.trafficLight);
          }
          if (cameraPos && cameraTarget) {
            this.camDir.snapTo(
              new THREE.Vector3(cameraTarget[0], cameraTarget[1], cameraTarget[2]),
              new THREE.Vector3(cameraPos[0], cameraPos[1], cameraPos[2]),
            );
          }
        };
        setTimeout(applyQaOverlayHide, 350);
        setTimeout(applyQaOverlayHide, 1100);
      }
    }
  }

  public dispose() {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('click', this.onCanvasClick);
    this.characters.dispose();
    this.env.trafficLight.dispose();
    this.camDir.dispose();
    this.steam.dispose();
    this.rain.dispose();
    this.mats.dispose();
    this.renderer.dispose();
  }
}
