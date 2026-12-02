import './styles.css';
import initWasm from './wasm_pkg/juragan_web_wasm';
import { bgm } from './game/audio';
import { PresenceGuard } from './game/presence';
import { GameStore } from './game/store';
import { WasmMemoryViews } from './game/wasmMemory';
import { GameScene3D } from './scene/GameScene3D';
import { formatRp } from './ui/format';
import { HudController } from './ui/hud';
import { StoryUIController } from './ui/storyUI';

async function bootstrap() {
  const wasmOut = await initWasm();
  const wasmMem = new WasmMemoryViews(wasmOut.memory);
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const labelsLayer = document.getElementById('world-labels') as HTMLDivElement | null;
  const fxLayer = document.getElementById('floating-fx') as HTMLDivElement | null;
  const splash = document.getElementById('boot-splash') as HTMLDivElement | null;

  if (!canvas || !labelsLayer || !fxLayer) {
    throw new Error('Elemen viewport permainan tidak ditemukan.');
  }

  // Arm autoplay-safe cozy Nusantara background music on first user gesture
  bgm.armAutoStart();

  const store = new GameStore(wasmMem);

  let hud: HudController | null = null;
  let presence: PresenceGuard | null = null;

  const scene3d = new GameScene3D(canvas, labelsLayer, fxLayer, store, {
    onPick: (pick) => hud?.handle3DPick(pick),
    onHover: (pick, x, y) => hud?.handle3DHover(pick, x, y),
    onFps: (fps) => hud?.updateFps(fps),
    onCinematicUi: (snap) => hud?.updateCinematicUi(snap),
  });

  const storyUI = new StoryUIController(store, scene3d);
  if (Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV)) {
    const win = window as unknown as Record<string, unknown>;
    win.__PLAY_CHAPTER__ = (ch: number) => {
      storyUI.playChapter(ch as 0 | 1 | 2 | 3 | 4 | 5, true);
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
    onChapterUnlocked: (chapter) => {
      if (!scene3d.isCinematicActive()) {
        scene3d.syncWorld(true);
      }
      hud?.syncHud();
      if (!hud?.isAwayModalOpen() && !scene3d.isCinematicActive()) {
        storyUI.playChapter(chapter, false);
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

  // Start Strict Anti-AFK Foreground Presence Guard
  presence.start();

  // Hide boot splash smoothly once first frame is ready & launch 3D Intro Trailer for fresh games
  const isQaPreviewUrl = new URLSearchParams(window.location.search).has('qaStage');
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      splash?.classList.add('is-hidden');
      const s = store.state;
      const hasProgress = s.totalSalesCount > 0 || s.cash > 0 || s.day > 1 || s.storyChapter > 0;
      if (store.restoredFromSave && hasProgress && !hud?.isAwayModalOpen()) {
        hud?.onboarding.markIntroSeen();
        hud?.showToast(
          `💾 Melanjutkan progres • Bln ${s.month} Hari ${s.day} • Kas ${formatRp(s.cash, true)}`,
          'good',
        );
      } else if (!isQaPreviewUrl && !hud?.isAwayModalOpen() && hud?.onboarding.shouldPlayIntro(s, store.restoredFromSave)) {
        scene3d.playIntroTrailer(() => {
          hud?.onboarding.markIntroSeen();
          hud?.onboarding.sync(store.state, false);
          if (!store.state.seenChapters.includes(0)) {
            storyUI.playChapter(0, false);
          }
        });
      } else if (!isQaPreviewUrl && !hud?.isAwayModalOpen() && !s.seenChapters.includes(s.storyChapter)) {
        storyUI.playChapter(s.storyChapter, false);
      }
    });
  });

  window.addEventListener('beforeunload', () => {
    store.dispose();
    bgm.dispose();
    presence?.dispose();
    scene3d.dispose();
  });
}

bootstrap().catch((err) => {
  console.error('Gagal memuat simulasi Rust WASM:', err);
});
