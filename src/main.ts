import './tailwind.css';
import initWasm from './wasm_pkg/juragan_web_wasm';
import { bgm, sfx } from './game/audio';
import { PresenceGuard } from './game/presence';
import { GameStore } from './game/store';
import { WasmMemoryViews } from './game/wasmMemory';
import {
  MapSwitcherController,
  persistActiveMapId,
  recreateGameCanvas,
  resolveInitialMapId,
  type ActiveMapRuntime,
  type MapId,
} from './maps/registry';
import { SitubondoHudController } from './maps/situbondo/SitubondoHud';
import { SitubondoScene3D } from './maps/situbondo/SitubondoScene3D';
import { SitubondoStore } from './maps/situbondo/store';
import { GameScene3D } from './scene/GameScene3D';
import { dialogueController } from './ui/dialogueController';
import { formatRp } from './ui/format';
import { HudController } from './ui/hud';
import { StoryUIController } from './ui/storyUI';

function syncUrlMapParam(mapId: MapId) {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('map', mapId);
    window.history.replaceState(null, '', url.toString());
  } catch {
    // Ignore history API restrictions
  }
}

async function bootstrap() {
  const wasmOut = await initWasm();
  const wasmMem = new WasmMemoryViews(wasmOut.memory);

  const labelsLayer = document.getElementById('world-labels') as HTMLDivElement | null;
  const fxLayer = document.getElementById('floating-fx') as HTMLDivElement | null;
  const splash = document.getElementById('boot-splash') as HTMLDivElement | null;
  const kalibaruHudEl = document.getElementById('hud-layer') as HTMLDivElement | null;
  const situbondoHudEl = document.getElementById('situbondo-hud-layer') as HTMLDivElement | null;
  const situbondoDialog = document.getElementById('situbondo-dialog') as HTMLDialogElement | null;

  if (!labelsLayer || !fxLayer || !kalibaruHudEl || !situbondoHudEl || !situbondoDialog) {
    throw new Error('Elemen viewport permainan tidak ditemukan.');
  }

  // Arm autoplay-safe cozy Nusantara background music on first user gesture
  bgm.armAutoStart();

  let activeRuntime: ActiveMapRuntime | null = null;
  let kalibaruEverMounted = false;

  const mapSwitcher = new MapSwitcherController(
    () => activeRuntime?.mapId ?? 'kalibaru',
    (targetMapId) => switchMap(targetMapId),
  );

  // Wire Kalibaru topbar map-switcher pill without altering Kalibaru's HudController!
  document.getElementById('btn-map-switcher-kalibaru')?.addEventListener('click', () => {
    mapSwitcher.open();
  });

  const mountKalibaruMap = (): ActiveMapRuntime => {
    kalibaruEverMounted = true;
    situbondoHudEl.hidden = true;
    kalibaruHudEl.hidden = false;
    document.title = 'Juragan Kawasan — Merintis dari Rp 0 di Distrik Kalibaru';

    const canvas = recreateGameCanvas(
      'Peta Distrik Kalibaru. Seret putar kamera, gulir zoom, klik pembeli untuk melayani.',
    );

    const store = new GameStore(wasmMem);
    let hud: HudController | null = null;
    let presence: PresenceGuard | null = null;
    let storyUI: StoryUIController | null = null;

    const scene3d = new GameScene3D(canvas, labelsLayer, fxLayer, store, {
      onPick: (pick) => hud?.handle3DPick(pick),
      onHover: (pick, x, y) => hud?.handle3DHover(pick, x, y),
      onFps: (fps) => hud?.updateFps(fps),
      onCinematicUi: (snap) => hud?.updateCinematicUi(snap),
      onDialogueCue: (cue) => {
        hud?.showWorldDialogueCue(cue);
      },
      onMonologue: (m) => {
        if (!hud?.isAwayModalOpen()) {
          if (m.id.endsWith('_wakeup')) {
            storyUI?.playMonologue(m, {
              ctaLabel: 'Bangun dari Kasur 🌅',
              onConfirm: () => {
                scene3d.triggerWakeUpFromUi();
                hud?.syncHud();
              },
            });
          } else {
            storyUI?.playMonologue(m);
          }
        }
      },
      onDaySummaryReady: (summary) => {
        hud?.showDaySummaryModal(summary);
      },
      onKalibaruObjective: () => {
        hud?.syncHud();
      },
      onToast: (msg, tone) => {
        hud?.showToast(msg, tone);
      },
    });

    storyUI = new StoryUIController(store, scene3d);
    if (Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV)) {
      const win = window as unknown as Record<string, unknown>;
      win.__PLAY_CHAPTER__ = (ch: number) => {
        storyUI?.playChapter(ch as 0 | 1 | 2 | 3 | 4 | 5, true);
      };
      win.__DEV__ = {
        unlimitedCash: (on = true) => {
          store.devSetUnlimitedCash(on);
          hud?.syncHud();
          return `Mode Unlimited Cash ${on ? 'AKTIF' : 'NONAKTIF'} (${formatRp(store.state.cash, true)})`;
        },
        setCash: (amount: number) => {
          store.devSetCash(amount);
          hud?.syncHud();
          return `Kas diatur ke ${formatRp(store.state.cash, false)}`;
        },
        addCash: (delta: number) => {
          store.devSetCash(store.state.cash + delta);
          hud?.syncHud();
          return `Kas sekarang ${formatRp(store.state.cash, false)}`;
        },
      };
    }

    hud = new HudController(store, scene3d, storyUI, () => presence?.confirmReturnOnline() ?? true);

    presence = new PresenceGuard(store, {
      onStatusChange: (status) => {
        hud?.setPresenceStatus(status);
        bgm.setPaused(status !== 'live');
      },
      onShowAwayModal: (payload) => {
        bgm.setPaused(true);
        hud?.showAwayReportModal(payload);
      },
      onShortPauseToast: (durText) =>
        hud?.showToast(`⏸️ Dijeda ${durText} • Progres aman tersimpan.`, 'info'),
      onRenderPauseChange: (paused) => {
        scene3d.setRenderPaused(paused);
        bgm.setPaused(paused);
      },
    });

    store.setCallbacks({
      onStateChange: () => hud?.syncHud(),
      onFastHudTick: () => hud?.syncFastHud(),
      onOrdersChanged: () => hud?.syncQueueStrip(),
      onToast: (msg, tone) => hud?.showToast(msg, tone),
      onSaleBurst: (burst) => scene3d.spawnSaleBurst(burst),
      onAutoSaved: (ts) => hud?.markAutoSaved(ts),
      onLifeStageAdvanced: (stage) => {
        if (!scene3d.isCinematicActive()) {
          scene3d.syncWorld(true);
        }
        hud?.syncHud();
        if (!hud?.isAwayModalOpen() && !scene3d.isCinematicActive()) {
          storyUI?.playBeat(stage, false);
        }
      },
      onDramaSpawned: (ev) => {
        hud?.syncHud();
        if (!scene3d.isCinematicActive() && !hud?.isAwayModalOpen()) {
          hud?.showDramaPopup(ev);
        }
        if (store.state.soundEnabled) {
          sfx.playDramaAlert();
        }
      },
      onWorldMutated: (reason) => {
        scene3d.syncWorld(reason !== 'reset');
        hud?.syncHud();
      },
      onCinematicAction: (info) => {
        scene3d.playMutationCinematic(info);
        hud?.syncHud();
      },
    });

    presence.start();
    dialogueController.startAmbientLoop(() => {
      const st = store.state;
      if (scene3d.isIndoor() || (st.mobileCartMode && st.day === 1 && st.totalSalesCount === 0)) {
        return { ...st, sessionPaused: true };
      }
      return st;
    }, 11_000);

    const urlParams = new URLSearchParams(window.location.search);
    const isQaPreviewUrl = urlParams.has('qaStage') || urlParams.has('qaStory');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        splash?.classList.add('is-hidden');
        const s = store.state;
        const hasProgress = s.totalSalesCount > 0 || s.cash > 0 || s.day > 1 || s.lifeTier > 0;
        if (store.restoredFromSave && hasProgress && !hud?.isAwayModalOpen()) {
          hud?.onboarding.markIntroSeen();
          hud?.showToast(
            `💾 Melanjutkan progres • Bln ${s.month} Hari ${s.day} • Kas ${formatRp(s.cash, true)}`,
            'good',
          );
        } else if (!isQaPreviewUrl && !hud?.isAwayModalOpen() && scene3d.isMobileCartActive()) {
          // Blueprint Map 1 v1.1: Grounded 06:00 Bedroom Wake-Up inside House_Interior!
          hud?.onboarding.markIntroSeen();
          scene3d.beginFreshMorningWakeUp(false);
          hud?.syncHud();
        } else if (
          !isQaPreviewUrl &&
          !hud?.isAwayModalOpen() &&
          hud?.onboarding.shouldPlayIntro(s, store.restoredFromSave)
        ) {
          scene3d.playIntroTrailer(() => {
            hud?.onboarding.markIntroSeen();
            hud?.onboarding.sync(store.state, false);
            if (!storyUI?.hasSeenBeat('rumah_warung_awal')) {
              storyUI?.playBeat('rumah_warung_awal', false);
            }
          });
        } else if (!isQaPreviewUrl && !hud?.isAwayModalOpen() && !storyUI?.hasSeenBeat(s.lifeStage)) {
          storyUI?.playBeat(s.lifeStage, false);
        }
      });
    });

    return {
      mapId: 'kalibaru',
      dispose: () => {
        dialogueController.dispose();
        store.dispose();
        presence?.dispose();
        scene3d.dispose();
      },
    };
  };

  const mountSitubondoMap = (): ActiveMapRuntime => {
    kalibaruHudEl.hidden = true;
    situbondoHudEl.hidden = false;
    document.title = 'Alun-Alun Situbondo — Revitalisasi & Festival Kota Santri';

    const canvas = recreateGameCanvas(
      'Peta Alun-Alun Situbondo. Gerakkan karakter dengan WASD, tekan + untuk kamera bebas, klik bangunan atau Bus Pantura.',
    );

    const store = new SitubondoStore();
    let hud: SitubondoHudController | null = null;

    const scene3d = new SitubondoScene3D(canvas, labelsLayer, store, {
      onPick: (pick) => hud?.handle3DPick(pick),
      onHover: (pick, x, y) => hud?.handle3DHover(pick, x, y),
    });

    hud = new SitubondoHudController(situbondoHudEl, situbondoDialog, store, scene3d, () => mapSwitcher.open());

    store.setCallbacks({
      onStateChange: () => {
        scene3d.syncVisualState();
        hud?.syncHud();
      },
      onFastTick: () => hud?.syncFastTick(),
      onToast: (msg, tone) => hud?.showToast(msg, tone),
      onChapterUnlocked: (ch) => {
        scene3d.syncVisualState();
        hud?.syncHud();
        hud?.playChapter(ch, false);
      },
      onWorldUpdated: () => {
        scene3d.syncVisualState();
        hud?.syncHud();
      },
    });

    const params = new URLSearchParams(window.location.search);
    const isQaMode = params.has('qaView') || params.has('qaBuilding') || params.has('qaHour') || params.has('qaAvatar');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        splash?.classList.add('is-hidden');
        if (!isQaMode && !store.state.seenChapters.includes(store.state.storyChapter)) {
          hud?.playChapter(store.state.storyChapter, false);
        }
      });
    });

    return {
      mapId: 'situbondo',
      dispose: () => {
        store.save();
        hud?.dispose();
        scene3d.dispose();
      },
    };
  };

  const switchMap = (targetMapId: MapId) => {
    persistActiveMapId(targetMapId);
    syncUrlMapParam(targetMapId);

    // If returning to Kalibaru after it was already mounted earlier in this tab,
    // reload cleanly so Kalibaru's untouched static HUD listeners never double-bind!
    if (targetMapId === 'kalibaru' && kalibaruEverMounted && activeRuntime?.mapId === 'situbondo') {
      activeRuntime.dispose();
      activeRuntime = null;
      const url = new URL(window.location.href);
      url.searchParams.set('map', 'kalibaru');
      window.location.assign(url.toString());
      return;
    }

    if (activeRuntime) {
      activeRuntime.dispose();
      activeRuntime = null;
    }

    activeRuntime = targetMapId === 'situbondo' ? mountSitubondoMap() : mountKalibaruMap();
  };

  const initialMap = resolveInitialMapId();
  persistActiveMapId(initialMap);
  activeRuntime = initialMap === 'situbondo' ? mountSitubondoMap() : mountKalibaruMap();

  window.addEventListener('beforeunload', () => {
    activeRuntime?.dispose();
    bgm.dispose();
  });
}

bootstrap().catch((err) => {
  console.error('Gagal memuat simulasi Juragan Kawasan:', err);
});
