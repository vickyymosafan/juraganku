import './styles.css';
import initWasm from './wasm_pkg/juragan_web_wasm';
import { PresenceGuard } from './game/presence';
import { GameStore } from './game/store';
import { GameScene3D } from './scene/GameScene3D';
import { HudController } from './ui/hud';
import { StoryUIController } from './ui/storyUI';

async function bootstrap() {
  await initWasm();
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const labelsLayer = document.getElementById('world-labels') as HTMLDivElement | null;
  const fxLayer = document.getElementById('floating-fx') as HTMLDivElement | null;
  const splash = document.getElementById('boot-splash') as HTMLDivElement | null;

  if (!canvas || !labelsLayer || !fxLayer) {
    throw new Error('Elemen viewport 3D tidak ditemukan.');
  }

  const store = new GameStore();

  let hud: HudController | null = null;
  let presence: PresenceGuard | null = null;

  const scene3d = new GameScene3D(canvas, labelsLayer, fxLayer, store, {
    onPick: (pick) => hud?.handle3DPick(pick),
    onHover: (pick, x, y) => hud?.handle3DHover(pick, x, y),
    onFps: (fps) => hud?.updateFps(fps),
  });

  const storyUI = new StoryUIController(store, scene3d);

  hud = new HudController(store, scene3d, storyUI, () => presence?.confirmReturnOnline() ?? true);

  presence = new PresenceGuard(store, {
    onStatusChange: (status) => hud?.setPresenceStatus(status),
    onShowAwayModal: (payload) => hud?.showAwayReportModal(payload),
    onShortPauseToast: (durText) =>
      hud?.showToast(`⏸️ Tab dijeda ${durText} — uang tidak bertambah saat di latar belakang.`, 'info'),
    onRenderPauseChange: (paused) => scene3d.setRenderPaused(paused),
  });

  store.setCallbacks({
    onStateChange: () => hud?.syncHud(),
    onToast: (msg, tone) => hud?.showToast(msg, tone),
    onTicker: (msg) => hud?.setTicker(msg),
    onSaleBurst: (burst) => scene3d.spawnSaleBurst(burst),
    onDramaSpawned: (ev) => {
      hud?.showToast(`💬 ${ev.emoji} ${ev.title} — Buka menu Drama di bawah!`, 'warn');
    },
    onChapterUnlocked: (chapter) => {
      scene3d.syncWorld(true);
      hud?.syncHud();
      if (!hud?.isAwayModalOpen()) {
        storyUI.playChapter(chapter, false);
      }
    },
    onWorldMutated: (reason) => {
      scene3d.syncWorld(reason !== 'reset');
      hud?.syncHud();
    },
  });

  // Start Strict Anti-AFK Foreground Presence Guard
  presence.start();

  // Hide boot splash smoothly once first frame is ready & launch Bab 0 Opening Cutscene if fresh
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      splash?.classList.add('is-hidden');
      if (!hud?.isAwayModalOpen() && !store.state.seenChapters.includes(store.state.storyChapter)) {
        storyUI.playChapter(store.state.storyChapter, false);
      }
    });
  });

  window.addEventListener('beforeunload', () => {
    store.save();
    presence?.dispose();
    scene3d.dispose();
  });
}

bootstrap().catch((err) => {
  console.error('Gagal memuat simulasi Rust WASM:', err);
});
