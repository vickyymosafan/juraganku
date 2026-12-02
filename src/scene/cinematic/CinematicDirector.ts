import * as THREE from 'three';
import { sfx } from '../../game/audio';
import type { CameraDirector } from '../cameraDirector';
import type { ConstructionVfx } from './ConstructionVfx';

export type CinematicTier = 'full' | 'mini';

export interface CinematicUiSnapshot {
  active: boolean;
  tier: CinematicTier;
  kicker: string;
  title: string;
  caption: string;
  details?: string[];
  progress: number; // 0..1
  stepLabel?: string;
}

interface IntroShot {
  kicker: string;
  title: string;
  caption: string;
  details?: string[];
  duration: number;
  camCurve: THREE.CatmullRomCurve3;
  targetCurve: THREE.CatmullRomCurve3;
}

export interface ShowcaseSecondShot {
  kicker: string;
  title: string;
  caption: string;
  details?: string[];
  focusPos: THREE.Vector3;
  camStartOffset: THREE.Vector3;
  camEndOffset: THREE.Vector3;
  duration?: number;
}

interface ActiveCinematic {
  tier: CinematicTier;
  kind: 'intro' | 'construction' | 'rolling_door' | 'upgrade_showcase' | 'mini_focus';
  elapsed: number;
  duration: number;
  buildDuration?: number;
  kicker: string;
  title: string;
  caption: string;
  details?: string[];
  camCurve: THREE.CatmullRomCurve3;
  targetCurve: THREE.CatmullRomCurve3;
  secondShot?: {
    kicker: string;
    title: string;
    caption: string;
    details?: string[];
    camCurve: THREE.CatmullRomCurve3;
    targetCurve: THREE.CatmullRomCurve3;
    duration: number;
  };
  introShots?: IntroShot[];
  targetObj?: THREE.Object3D | null;
  scaffoldCenter?: THREE.Vector3;
  scaffoldDims?: [number, number, number];
  revealCenter?: THREE.Vector3;
  revealFired: boolean;
  buildTickAccum: number;
  returnTarget?: THREE.Vector3;
  returnCamPos?: THREE.Vector3;
  onComplete?: () => void;
  onRevealPeak?: () => void;
}

function smoothstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

/**
 * Real-Time In-Engine 3D Cinematic Director (Context7 Three.js CatmullRomCurve3 pattern):
 * - Drives separate position & target splines for fluid movie-like camera moves
 * - Supports Full Cutscenes (letterbox + skip + staged construction/rolling-door)
 *   and Mini Cutscenes (1.5s snappy glances that auto-cancel on user drag)
 * - Zero per-frame heap allocations; pauses cleanly when Anti-AFK `sessionPaused` triggers.
 */
export class CinematicDirector {
  private camDir: CameraDirector;
  private vfx: ConstructionVfx;
  private onUiChange: (snap: CinematicUiSnapshot) => void;

  private active: ActiveCinematic | null = null;
  private paused = false;
  private scratchCamPos = new THREE.Vector3();
  private scratchTarget = new THREE.Vector3();
  private lastUiEmitAt = 0;
  private lastUiTitle = '';

  constructor(
    camDir: CameraDirector,
    vfx: ConstructionVfx,
    onUiChange: (snap: CinematicUiSnapshot) => void,
  ) {
    this.camDir = camDir;
    this.vfx = vfx;
    this.onUiChange = onUiChange;

    // Auto-cancel Mini Cutscenes the instant player drags/orbits the camera manually
    this.camDir.controls.addEventListener('start', () => {
      if (this.active && this.active.tier === 'mini') {
        this.finish(true);
      }
    });
  }

  public isActive(): boolean {
    return this.active !== null;
  }

  public isFullCutsceneActive(): boolean {
    return this.active !== null && this.active.tier === 'full';
  }

  public setPaused(paused: boolean) {
    this.paused = paused;
  }

  /**
   * 4-Shot Continuous Real-Time 3D Intro Trailer (~14s) for first-time players (skippable 1 tap!).
   */
  public playIntroTrailer(onComplete?: () => void) {
    this.stopCurrent(true);

    const shots: IntroShot[] = [
      {
        kicker: 'SELAMAT DATANG · 1/4',
        title: 'Juragan Kawasan',
        caption: 'Mulai dari Rp 0, bangun kerajaan bisnismu di Distrik Kalibaru.',
        duration: 3.5,
        camCurve: new THREE.CatmullRomCurve3([
          new THREE.Vector3(-24, 15.5, 29),
          new THREE.Vector3(-6, 13.5, 25),
          new THREE.Vector3(12, 12.2, 22),
        ]),
        targetCurve: new THREE.CatmullRomCurve3([
          new THREE.Vector3(-4, 1.8, 8.0),
          new THREE.Vector3(0, 1.8, 4.5),
          new THREE.Vector3(0, 1.5, 1.5),
        ]),
      },
      {
        kicker: 'LANGKAH 1 · 2/4',
        title: 'Klik Pembeli di Antrean',
        caption: 'Klik balon pesanan di depan gerobak untuk langsung dapat uang tunai.',
        duration: 3.5,
        camCurve: new THREE.CatmullRomCurve3([
          new THREE.Vector3(9.5, 7.2, 12.2),
          new THREE.Vector3(4.2, 5.2, 10.6),
          new THREE.Vector3(-4.2, 5.6, 10.8),
        ]),
        targetCurve: new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.0, 1.4, 2.2),
          new THREE.Vector3(0.0, 1.3, 2.4),
          new THREE.Vector3(0.0, 1.3, 2.0),
        ]),
      },
      {
        kicker: 'LANGKAH 2 · 3/4',
        title: 'Kulakan Stok di Grosir',
        caption: 'Isi stok bahan di menu Grosir agar lapak selalu ramai & siap melayani.',
        duration: 3.5,
        camCurve: new THREE.CatmullRomCurve3([
          new THREE.Vector3(-7.8, 5.8, 8.8),
          new THREE.Vector3(-2.4, 4.4, 6.8),
          new THREE.Vector3(5.6, 5.4, 8.2),
        ]),
        targetCurve: new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.3, 1.6, 0.35),
          new THREE.Vector3(0.2, 1.6, 0.35),
          new THREE.Vector3(1.2, 1.3, 0.35),
        ]),
      },
      {
        kicker: 'LANGKAH 3 · 4/4',
        title: 'Naik Kelas & Kuasai Kawasan',
        caption: 'Ubah gerobak jadi Menara 3 Lantai dan bangun 7 kavling Distrik Kalibaru!',
        duration: 3.5,
        camCurve: new THREE.CatmullRomCurve3([
          new THREE.Vector3(8.5, 7.8, 13.5),
          new THREE.Vector3(19.5, 16.5, 24.5),
          new THREE.Vector3(10.5, 9.8, 15.2),
        ]),
        targetCurve: new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 1.8, 0.5),
          new THREE.Vector3(0, 2.5, 2.0),
          new THREE.Vector3(0, 1.4, 1.4),
        ]),
      },
    ];

    const totalDuration = shots.reduce((acc, s) => acc + s.duration, 0);
    this.camDir.controls.enabled = false;
    this.active = {
      tier: 'full',
      kind: 'intro',
      elapsed: 0,
      duration: totalDuration,
      kicker: shots[0].kicker,
      title: shots[0].title,
      caption: shots[0].caption,
      camCurve: shots[0].camCurve,
      targetCurve: shots[0].targetCurve,
      introShots: shots,
      revealFired: false,
      buildTickAccum: 0,
      returnTarget: new THREE.Vector3(0, 1.4, 1.4),
      returnCamPos: new THREE.Vector3(9.8, 9.0, 14.5),
      onComplete,
    };
    this.emitUi(true);
  }

  /**
   * Full Construction Cutscene (1-shot or 2-shot with close-up detail reveal!)
   * Used for Cart Buyout, Stage Upgrade (Naik Kelas 1–4), and Land Plot Build (Kavling 1–7).
   */
  public playConstructionCutscene(opts: {
    kicker: string;
    title: string;
    caption: string;
    details?: string[];
    center: THREE.Vector3;
    footprint: [number, number, number]; // width, depth, height
    targetObj?: THREE.Object3D | null;
    duration?: number;
    useScaffolding?: boolean;
    returnAfter?: boolean;
    showcaseShot?: ShowcaseSecondShot;
    onRevealPeak?: () => void;
    onComplete?: () => void;
  }) {
    this.stopCurrent(true);

    const prevTarget = this.camDir.controls.target.clone();
    const prevCamPos = this.camDir.camera.position.clone();
    const c = opts.center;
    const [w, d, h] = opts.footprint;
    const radius = Math.max(10.5, Math.hypot(w, d) * 1.18 + h * 0.55);

    const camCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(c.x - radius * 0.62, c.y + h * 0.72 + 5.2, c.z + radius * 0.84),
      new THREE.Vector3(c.x + radius * 0.14, c.y + h * 0.85 + 6.4, c.z + radius * 0.96),
      new THREE.Vector3(c.x + radius * 0.72, c.y + h * 0.92 + 7.2, c.z + radius * 0.92),
    ]);
    const targetCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(c.x, c.y + h * 0.35, c.z),
      new THREE.Vector3(c.x, c.y + h * 0.5, c.z),
      new THREE.Vector3(c.x, c.y + h * 0.48, c.z),
    ]);

    const buildDuration = opts.duration ?? 2.8;
    let secondShot: ActiveCinematic['secondShot'];
    if (opts.showcaseShot) {
      const sh = opts.showcaseShot;
      const sDur = sh.duration ?? 2.4;
      const startCam = sh.focusPos.clone().add(sh.camStartOffset);
      const endCam = sh.focusPos.clone().add(sh.camEndOffset);
      const midCam = startCam.clone().lerp(endCam, 0.5);
      midCam.y += 0.45;
      secondShot = {
        kicker: sh.kicker,
        title: sh.title,
        caption: sh.caption,
        details: sh.details,
        duration: sDur,
        camCurve: new THREE.CatmullRomCurve3([startCam, midCam, endCam]),
        targetCurve: new THREE.CatmullRomCurve3([
          sh.focusPos.clone(),
          sh.focusPos.clone().add(new THREE.Vector3(0, 0.2, 0)),
          sh.focusPos.clone(),
        ]),
      };
    }

    if (opts.useScaffolding !== false) {
      this.vfx.startScaffolding(new THREE.Vector3(c.x, Math.max(0.08, c.y), c.z), w, d, h);
    } else {
      this.vfx.emitDustRing(c, Math.max(w, d) * 0.42, 16, true);
    }

    if (opts.targetObj) {
      opts.targetObj.scale.set(0.96, 0.08, 0.96);
    }

    this.camDir.controls.enabled = false;
    this.active = {
      tier: 'full',
      kind: 'construction',
      elapsed: 0,
      duration: buildDuration + (secondShot?.duration ?? 0),
      buildDuration,
      kicker: opts.kicker,
      title: opts.title,
      caption: opts.caption,
      details: opts.details,
      camCurve,
      targetCurve,
      secondShot,
      targetObj: opts.targetObj ?? null,
      scaffoldCenter: new THREE.Vector3(c.x, Math.max(0.08, c.y), c.z),
      scaffoldDims: opts.footprint,
      revealCenter: new THREE.Vector3(c.x, c.y + h * 0.45, c.z),
      revealFired: false,
      buildTickAccum: 0,
      returnTarget: opts.returnAfter ? prevTarget : undefined,
      returnCamPos: opts.returnAfter ? prevCamPos : undefined,
      onRevealPeak: opts.onRevealPeak,
      onComplete: opts.onComplete,
    };
    sfx.buildTick();
    this.emitUi(true);
  }

  /**
   * Full Rolling-Door Grand Opening Cutscene (3.2s) when unlocking a Ruko stall!
   */
  public playRollingDoorOpening(opts: {
    kicker: string;
    title: string;
    caption: string;
    details?: string[];
    doorWorldPos: THREE.Vector3;
    onRevealPeak?: () => void;
    onComplete?: () => void;
  }) {
    this.stopCurrent(true);
    const p = opts.doorWorldPos;

    const camCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(p.x - 3.6, p.y + 2.8, p.z + 9.2),
      new THREE.Vector3(p.x + 0.3, p.y + 2.2, p.z + 7.6),
      new THREE.Vector3(p.x + 4.2, p.y + 3.6, p.z + 10.4),
    ]);
    const targetCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(p.x, p.y + 0.1, p.z - 0.2),
      new THREE.Vector3(p.x, p.y + 0.15, p.z - 0.35),
      new THREE.Vector3(p.x, p.y + 0.3, p.z - 0.2),
    ]);

    this.vfx.startRollingDoor(p);
    sfx.shutterOpen();

    this.camDir.controls.enabled = false;
    this.active = {
      tier: 'full',
      kind: 'rolling_door',
      elapsed: 0,
      duration: 3.2,
      kicker: opts.kicker,
      title: opts.title,
      caption: opts.caption,
      details: opts.details,
      camCurve,
      targetCurve,
      revealCenter: p.clone(),
      revealFired: false,
      buildTickAccum: 0,
      onRevealPeak: opts.onRevealPeak,
      onComplete: opts.onComplete,
    };
    this.emitUi(true);
  }

  /**
   * Full Close-Up Cinematic Video Showcase (3.2–3.6s, letterbox + skip + detail chips!)
   * Used for Stall Level Upgrade, Facility Install, Crew Walk-In, and Decor/Theme Upgrade
   * so players literally SEE what changed in 3D + read every upgraded stat cleanly!
   */
  public playUpgradeShowcase(opts: {
    kicker: string;
    title: string;
    caption: string;
    details: string[];
    focusPos: THREE.Vector3;
    camStartOffset: THREE.Vector3;
    camEndOffset: THREE.Vector3;
    highlightObj?: THREE.Object3D | null;
    duration?: number;
    returnAfter?: boolean;
    onRevealPeak?: () => void;
    onComplete?: () => void;
  }) {
    this.stopCurrent(true);

    const prevTarget = this.camDir.controls.target.clone();
    const prevCamPos = this.camDir.camera.position.clone();
    const startCam = opts.focusPos.clone().add(opts.camStartOffset);
    const endCam = opts.focusPos.clone().add(opts.camEndOffset);
    const midCam = startCam.clone().lerp(endCam, 0.52);
    midCam.y += 0.48;

    const camCurve = new THREE.CatmullRomCurve3([startCam, midCam, endCam]);
    const targetCurve = new THREE.CatmullRomCurve3([
      opts.focusPos.clone().add(new THREE.Vector3(0, -0.15, 0)),
      opts.focusPos.clone().add(new THREE.Vector3(0, 0.12, 0)),
      opts.focusPos.clone(),
    ]);

    if (opts.highlightObj) {
      opts.highlightObj.scale.set(0.05, 0.05, 0.05);
    }

    this.vfx.emitDustRing(opts.focusPos, 1.5, 16, true);
    sfx.buildTick();

    this.camDir.controls.enabled = false;
    this.active = {
      tier: 'full',
      kind: 'upgrade_showcase',
      elapsed: 0,
      duration: opts.duration ?? 3.4,
      kicker: opts.kicker,
      title: opts.title,
      caption: opts.caption,
      details: opts.details,
      camCurve,
      targetCurve,
      targetObj: opts.highlightObj ?? null,
      revealCenter: opts.focusPos.clone(),
      revealFired: false,
      buildTickAccum: 0,
      returnTarget: opts.returnAfter ? prevTarget : undefined,
      returnCamPos: opts.returnAfter ? prevCamPos : undefined,
      onRevealPeak: opts.onRevealPeak,
      onComplete: opts.onComplete,
    };
    this.emitUi(true);
  }

  /**
   * Snappy Mini Cutscene (1.5–1.8s) for Upgrade Level, Facility, Crew Walk-In, or Decor!
   * Automatically cancels if the player manually drags/orbits the camera.
   */
  public playMiniFocus(opts: {
    title: string;
    caption: string;
    focusPos: THREE.Vector3;
    camOffset?: THREE.Vector3;
    duration?: number;
    onRevealPeak?: () => void;
  }) {
    // Never interrupt an active Full Cutscene with a Mini Cutscene
    if (this.active && this.active.tier === 'full') return;
    this.stopCurrent(true);

    const startCam = this.camDir.camera.position.clone();
    const startTarget = this.camDir.controls.target.clone();
    const off = opts.camOffset ?? new THREE.Vector3(6.8, 6.2, 10.8);
    const endCam = opts.focusPos.clone().add(off);
    const midCam = startCam.clone().lerp(endCam, 0.65);
    midCam.y += 0.9;

    const camCurve = new THREE.CatmullRomCurve3([startCam, midCam, endCam]);
    const targetCurve = new THREE.CatmullRomCurve3([
      startTarget,
      startTarget.clone().lerp(opts.focusPos, 0.72),
      opts.focusPos.clone(),
    ]);

    this.vfx.burstCelebrate(opts.focusPos, 1.8);
    sfx.coin();

    this.active = {
      tier: 'mini',
      kind: 'mini_focus',
      elapsed: 0,
      duration: opts.duration ?? 1.6,
      kicker: 'SELESAI DIPASANG',
      title: opts.title,
      caption: opts.caption,
      camCurve,
      targetCurve,
      revealCenter: opts.focusPos.clone(),
      revealFired: false,
      buildTickAccum: 0,
      onRevealPeak: opts.onRevealPeak,
    };
    this.emitUi(true);
  }

  public skip() {
    if (!this.active) return;
    sfx.click();
    this.finish(true);
  }

  private stopCurrent(silent: boolean) {
    if (!this.active) return;
    if (this.active.targetObj) {
      this.active.targetObj.scale.set(1, 1, 1);
    }
    this.vfx.clearImmediate();
    this.camDir.controls.enabled = true;
    const prev = this.active;
    this.active = null;
    if (!silent) {
      this.emitUi(true);
      prev.onComplete?.();
    }
  }

  private finish(wasSkipped: boolean) {
    if (!this.active) return;
    const cur = this.active;
    if (cur.targetObj) {
      cur.targetObj.scale.set(1, 1, 1);
    }
    if (!cur.revealFired && cur.kind !== 'intro') {
      cur.revealFired = true;
      cur.onRevealPeak?.();
    }
    this.vfx.stopScaffolding();
    if (wasSkipped) {
      this.vfx.clearImmediate();
    }
    this.camDir.controls.enabled = true;
    if (cur.returnTarget && cur.returnCamPos) {
      this.camDir.glideTo(cur.returnTarget, cur.returnCamPos);
    }
    this.active = null;
    this.emitUi(true);
    cur.onComplete?.();
  }

  public update(dt: number) {
    this.vfx.update(dt);
    if (!this.active || this.paused) return;

    const cur = this.active;
    const clampedDt = Math.min(dt, 0.08);
    cur.elapsed += clampedDt;
    const totalProgress = Math.min(1, cur.elapsed / Math.max(0.1, cur.duration));

    if (cur.kind === 'intro' && cur.introShots) {
      // Find active shot in continuous 4-shot sequence
      let acc = 0;
      let shot = cur.introShots[cur.introShots.length - 1];
      let shotT = 1;
      for (let i = 0; i < cur.introShots.length; i++) {
        const s = cur.introShots[i];
        if (cur.elapsed <= acc + s.duration || i === cur.introShots.length - 1) {
          shot = s;
          shotT = smoothstep((cur.elapsed - acc) / Math.max(0.1, s.duration));
          break;
        }
        acc += s.duration;
      }
      cur.kicker = shot.kicker;
      cur.title = shot.title;
      cur.caption = shot.caption;
      shot.camCurve.getPoint(shotT, this.scratchCamPos);
      shot.targetCurve.getPoint(shotT, this.scratchTarget);
      this.camDir.camera.position.copy(this.scratchCamPos);
      this.camDir.controls.target.copy(this.scratchTarget);
      this.camDir.controls.update();
    } else if (cur.kind === 'construction') {
      const buildDur = cur.buildDuration ?? cur.duration;
      if (cur.elapsed <= buildDur || !cur.secondShot) {
        const buildProgress = Math.min(1, cur.elapsed / Math.max(0.1, buildDur));
        const easedT = smoothstep(buildProgress);
        cur.camCurve.getPoint(easedT, this.scratchCamPos);
        cur.targetCurve.getPoint(easedT, this.scratchTarget);
        this.camDir.camera.position.copy(this.scratchCamPos);
        this.camDir.controls.target.copy(this.scratchTarget);
        this.camDir.controls.update();

        this.vfx.updateScaffoldingProgress(buildProgress);
        if (cur.targetObj) {
          const riseT = Math.min(1, buildProgress / 0.82);
          const easedRise = 1 - Math.pow(1 - riseT, 3);
          const sx = 0.94 + easedRise * 0.06;
          const sy = Math.max(0.06, easedRise);
          cur.targetObj.scale.set(sx, sy, sx);
        }
        if (buildProgress < 0.8) {
          cur.buildTickAccum += clampedDt;
          if (cur.buildTickAccum >= 0.42) {
            cur.buildTickAccum = 0;
            sfx.buildTick();
          }
        }
        if (!cur.revealFired && buildProgress >= 0.84) {
          cur.revealFired = true;
          if (cur.targetObj) cur.targetObj.scale.set(1, 1, 1);
          this.vfx.stopScaffolding();
          if (cur.revealCenter) this.vfx.burstCelebrate(cur.revealCenter, 3.6);
          sfx.grandReveal();
          cur.onRevealPeak?.();
        }
      } else {
        // Shot 2: Close-Up Detail Showcase Pan highlighting exactly what rose/unlocked!
        if (!cur.revealFired) {
          cur.revealFired = true;
          if (cur.targetObj) cur.targetObj.scale.set(1, 1, 1);
          this.vfx.stopScaffolding();
          if (cur.revealCenter) this.vfx.burstCelebrate(cur.revealCenter, 3.6);
          sfx.grandReveal();
          cur.onRevealPeak?.();
        }
        const sh = cur.secondShot;
        const shotT = smoothstep((cur.elapsed - buildDur) / Math.max(0.1, sh.duration));
        cur.kicker = sh.kicker;
        cur.title = sh.title;
        cur.caption = sh.caption;
        if (sh.details) cur.details = sh.details;
        sh.camCurve.getPoint(shotT, this.scratchCamPos);
        sh.targetCurve.getPoint(shotT, this.scratchTarget);
        this.camDir.camera.position.copy(this.scratchCamPos);
        this.camDir.controls.target.copy(this.scratchTarget);
        this.camDir.controls.update();
      }
    } else {
      const easedT = smoothstep(totalProgress);
      cur.camCurve.getPoint(easedT, this.scratchCamPos);
      cur.targetCurve.getPoint(easedT, this.scratchTarget);
      this.camDir.camera.position.copy(this.scratchCamPos);
      this.camDir.controls.target.copy(this.scratchTarget);
      this.camDir.controls.update();

      if (cur.kind === 'upgrade_showcase') {
        if (cur.targetObj) {
          const popT = Math.min(1, totalProgress / 0.52);
          // Smooth overshoot elastic pop so new 3D upgrade props visibly materialize!
          const s =
            popT < 0.78
              ? 0.05 + (1.07 - 0.05) * (1 - Math.pow(1 - popT / 0.78, 3))
              : 1.07 - 0.07 * ((popT - 0.78) / 0.22);
          cur.targetObj.scale.set(s, s, s);
        }
        if (totalProgress < 0.45) {
          cur.buildTickAccum += clampedDt;
          if (cur.buildTickAccum >= 0.36) {
            cur.buildTickAccum = 0;
            sfx.buildTick();
          }
        }
        if (!cur.revealFired && totalProgress >= 0.48) {
          cur.revealFired = true;
          if (cur.targetObj) cur.targetObj.scale.set(1, 1, 1);
          if (cur.revealCenter) this.vfx.burstCelebrate(cur.revealCenter, 2.2);
          sfx.grandReveal();
          cur.onRevealPeak?.();
        }
      } else if (cur.kind === 'rolling_door') {
        if (!cur.revealFired && totalProgress >= 0.56) {
          cur.revealFired = true;
          if (cur.revealCenter) this.vfx.burstCelebrate(cur.revealCenter, 2.2);
          sfx.grandReveal();
          cur.onRevealPeak?.();
        }
      } else if (cur.kind === 'mini_focus') {
        if (!cur.revealFired && totalProgress >= 0.45) {
          cur.revealFired = true;
          cur.onRevealPeak?.();
        }
      }
    }

    this.emitUi(false);

    if (totalProgress >= 1) {
      this.finish(false);
    }
  }

  private emitUi(force: boolean) {
    const now = performance.now();
    if (!force && this.active && this.active.title === this.lastUiTitle && now - this.lastUiEmitAt < 80) {
      return;
    }
    this.lastUiEmitAt = now;
    if (!this.active) {
      this.lastUiTitle = '';
      this.onUiChange({
        active: false,
        tier: 'full',
        kicker: '',
        title: '',
        caption: '',
        progress: 0,
      });
      return;
    }
    this.lastUiTitle = this.active.title;
    this.onUiChange({
      active: true,
      tier: this.active.tier,
      kicker: this.active.kicker,
      title: this.active.title,
      caption: this.active.caption,
      details: this.active.details,
      progress: Math.min(1, this.active.elapsed / Math.max(0.1, this.active.duration)),
    });
  }
}
