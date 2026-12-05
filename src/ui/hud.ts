import { bgm, sfx } from '../game/audio';
import { LAND_PLOTS, MISSIONS } from '../game/catalog';
import type { DailySummaryData } from '../game/kalibaru/types';
import { formatAwayDuration } from '../game/presence';
import type { GameStore } from '../game/store';
import type {
  ActiveDramaEvent,
  AwayReportPayload,
  GraphicsQuality,
  Interactive3DPick,
  LifeStage,
  MissionFocusKind,
  PanelId,
  StoryChapter,
  WeatherType,
} from '../game/types';
import type { CinematicUiSnapshot } from '../scene/cinematic/CinematicDirector';
import type { GameScene3D, SceneDialogueCue } from '../scene/GameScene3D';
import { dialogueController } from './dialogueController';
import { escapeHtml, formatHour, formatRp } from './format';
import { OnboardingGuideController } from './onboardingGuide';
import { getPanelMeta, renderPanelBody } from './panels';
import type { LifeBeatId, StoryUIController } from './storyUI';

const LIFE_STAGE_SHORT: Record<LifeStage, string> = {
  rumah_warung_awal: 'Awal',
  warung_berkembang: 'Berkembang',
  usaha_kawasan: 'Kawasan',
  juragan_kalibaru: 'Juragan',
};

const LIFE_STAGE_TITLE: Record<LifeStage, string> = {
  rumah_warung_awal: 'Rumah & Warung',
  warung_berkembang: 'Warung Berkembang',
  usaha_kawasan: 'Usaha Kawasan',
  juragan_kalibaru: 'Juragan Kalibaru',
};

const WEATHER_ICON: Record<WeatherType, string> = {
  sunny: '☀️',
  cloudy: '⛅',
  hot: '🥵',
  rain: '🌧️',
};

export class HudController {
  private store: GameStore;
  private scene3d: GameScene3D;
  private storyUI: StoryUIController;
  public readonly onboarding: OnboardingGuideController;
  private onConfirmAwayReturn: () => boolean;

  private panelDialog: HTMLDialogElement;
  private eventDialog: HTMLDialogElement;
  private awayDialog: HTMLDialogElement;
  private moreDialog: HTMLDialogElement;
  private daySummaryDialog: HTMLDialogElement | null;
  private panelBody: HTMLDivElement;
  private panelTitle: HTMLElement;
  private panelSubtitle: HTMLElement;
  private panelIcon: HTMLElement;
  private tooltipEl: HTMLDivElement;
  private toastRegion: HTMLDivElement;
  private srAnnouncer: HTMLDivElement;
  private queueListEl: HTMLDivElement;
  private queueConsignEl: HTMLDivElement;
  private offlineBannerEl: HTMLDivElement;
  private cinematicStageEl: HTMLDivElement | null;
  private cinematicSkipBtn: HTMLButtonElement | null;
  private cinematicKickerEl: HTMLElement | null;
  private cinematicTitleEl: HTMLElement | null;
  private cinematicCaptionEl: HTMLElement | null;
  private cinematicDetailsEl: HTMLUListElement | null;
  private cinematicFillEl: HTMLElement | null;
  private lastCinematicDetailsKey = '';
  private sceneShellEl: HTMLElement | null;

  private activePanel: PanelId | null = null;
  private selectedId: string | undefined;
  private posFilter: 'all' | 'kuliner' | 'ritel' | 'jasa' | 'low' | 'log' = 'all';
  private lastPanelRenderAt = 0;
  private lastQueueRenderKey = '';
  private lastQuestPointsKey = '';
  private questCtaFocus: MissionFocusKind | 'claim' | 'consign' = 'queue';
  private currentFps = 60;
  private presenceState: 'live' | 'paused' | 'offline' = 'live';
  private savePulseTimer = 0;
  private elCache = new Map<string, HTMLElement | null>();
  private textCache = new Map<string, string>();
  private lastFastQueueAt = 0;
  private lastClockStr = '';
  private promptedBargainIds = new Set<string>();

  constructor(
    store: GameStore,
    scene3d: GameScene3D,
    storyUI: StoryUIController,
    onConfirmAwayReturn: () => boolean,
  ) {
    this.store = store;
    this.scene3d = scene3d;
    this.storyUI = storyUI;
    this.onConfirmAwayReturn = onConfirmAwayReturn;

    this.panelDialog = document.getElementById('panel-dialog') as HTMLDialogElement;
    this.eventDialog = document.getElementById('event-dialog') as HTMLDialogElement;
    this.awayDialog = document.getElementById('away-report-dialog') as HTMLDialogElement;
    this.moreDialog = document.getElementById('more-menu-dialog') as HTMLDialogElement;
    this.daySummaryDialog = document.getElementById('day-summary-dialog') as HTMLDialogElement | null;
    this.panelBody = document.getElementById('panel-body') as HTMLDivElement;
    this.panelTitle = document.getElementById('panel-title') as HTMLElement;
    this.panelSubtitle = document.getElementById('panel-subtitle') as HTMLElement;
    this.panelIcon = document.getElementById('panel-icon') as HTMLElement;
    this.tooltipEl = document.getElementById('hover-tooltip') as HTMLDivElement;
    this.toastRegion = document.getElementById('toast-region') as HTMLDivElement;
    this.srAnnouncer = document.getElementById('sr-announcer') as HTMLDivElement;
    this.queueListEl = document.getElementById('queue-list') as HTMLDivElement;
    this.queueConsignEl = document.getElementById('queue-consign-slot') as HTMLDivElement;
    this.offlineBannerEl = document.getElementById('offline-banner') as HTMLDivElement;
    this.cinematicStageEl = document.getElementById('cinematic-stage') as HTMLDivElement | null;
    this.cinematicSkipBtn = document.getElementById('btn-cinematic-skip') as HTMLButtonElement | null;
    this.cinematicKickerEl = document.getElementById('cinematic-kicker');
    this.cinematicTitleEl = document.getElementById('cinematic-title');
    this.cinematicCaptionEl = document.getElementById('cinematic-caption');
    this.cinematicDetailsEl = document.getElementById('cinematic-details') as HTMLUListElement | null;
    this.cinematicFillEl = document.getElementById('cinematic-progress-fill');
    this.sceneShellEl = document.querySelector('.scene-shell');

    this.onboarding = new OnboardingGuideController((step) => {
      if (step === 0) {
        this.scene3d.focusOnQueue();
      } else if (step === 1) {
        if (this.store.canTakeConsignment()) this.store.takeConsignmentPack();
        else this.openPanel('shop');
      } else {
        this.openPanel('missions');
      }
      this.syncHud();
    });

    this.installDialogLifecycle();
    this.bindStaticButtons();
    this.bindPanelDelegation();
    this.syncHud();
  }

  public updateCinematicUi(snap: CinematicUiSnapshot) {
    if (!this.cinematicStageEl) return;
    const isFull = snap.active && snap.tier === 'full';
    const isMini = snap.active && snap.tier === 'mini';

    this.cinematicStageEl.hidden = !snap.active;
    this.cinematicStageEl.classList.toggle('is-mini', isMini);
    this.sceneShellEl?.classList.toggle('is-cinematic-full', isFull);
    if (this.cinematicSkipBtn) this.cinematicSkipBtn.hidden = !isFull;

    if (snap.active) {
      if (this.cinematicKickerEl) this.cinematicKickerEl.textContent = snap.kicker;
      if (this.cinematicTitleEl) this.cinematicTitleEl.textContent = snap.title;
      if (this.cinematicCaptionEl) this.cinematicCaptionEl.textContent = snap.caption;
      if (this.cinematicDetailsEl) {
        const items = snap.details ?? [];
        const dKey = items.join('|');
        if (dKey !== this.lastCinematicDetailsKey) {
          this.lastCinematicDetailsKey = dKey;
          if (items.length > 0) {
            this.cinematicDetailsEl.innerHTML = items
              .map(
                (it) =>
                  `<li class="cinematic-detail-chip rounded-full border border-emerald-400/35 bg-emerald-950/75 px-2.5 py-0.5 text-[0.72rem] font-semibold text-emerald-100">${escapeHtml(it)}</li>`,
              )
              .join('');
            this.cinematicDetailsEl.hidden = false;
          } else {
            this.cinematicDetailsEl.innerHTML = '';
            this.cinematicDetailsEl.hidden = true;
          }
        }
      }
      if (this.cinematicFillEl) {
        this.cinematicFillEl.style.width = `${Math.round(Math.max(0, Math.min(1, snap.progress)) * 100)}%`;
      }
      this.tooltipEl.hidden = true;
    } else if (this.cinematicDetailsEl && this.lastCinematicDetailsKey !== '') {
      this.lastCinematicDetailsKey = '';
      this.cinematicDetailsEl.innerHTML = '';
      this.cinematicDetailsEl.hidden = true;
    }
    this.onboarding.sync(this.store.state, snap.active);
  }

  private bindLightDismiss(dialog: HTMLDialogElement) {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const outside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = outside(e);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e)) dialog.close();
    });
  }

  private installDialogLifecycle() {
    this.bindLightDismiss(this.panelDialog);
    this.bindLightDismiss(this.moreDialog);

    this.panelDialog.addEventListener('close', () => {
      this.panelDialog.returnValue = '';
      this.activePanel = null;
      this.selectedId = undefined;
      this.syncActiveNavHighlight();
    });

    this.moreDialog.addEventListener('close', () => {
      this.moreDialog.returnValue = '';
    });

    this.eventDialog.addEventListener('close', () => {
      this.eventDialog.returnValue = '';
    });

    // Mandatory Anti-AFK Away Modal: guard cancel fallback where closedby="none" is unsupported
    this.awayDialog.addEventListener('cancel', (e) => {
      e.preventDefault();
    });
    this.awayDialog.addEventListener('close', () => {
      this.awayDialog.returnValue = '';
    });

    this.daySummaryDialog?.addEventListener('cancel', (e) => {
      e.preventDefault();
    });
  }

  public showDaySummaryModal(summary: DailySummaryData) {
    if (!this.daySummaryDialog) return;
    if (this.panelDialog.open) this.panelDialog.close();
    if (this.eventDialog.open) this.eventDialog.close();
    if (this.moreDialog.open) this.moreDialog.close();

    const trafficLabel =
      summary.trafficState === 'BUSY'
        ? '🔥 Ramai'
        : summary.trafficState === 'MODERATE'
          ? '🌤️ Lumayan'
          : '🌥️ Sepi';

    this.setText('day-summary-title', `Rekap Hari ke-${summary.day}`);
    this.setText('day-summary-subtitle', `Distrik Kalibaru · Bulan ${summary.month}`);
    this.setText('day-summary-traffic', trafficLabel);
    this.setText('day-summary-customers', `${summary.customersServed} warga`);
    this.setText('day-summary-revenue', formatRp(summary.grossRevenue, false));
    this.setText('day-summary-cost', formatRp(summary.materialCost, false));
    this.setText('day-summary-profit', formatRp(summary.netProfit, false));
    this.setText('day-summary-cash', formatRp(summary.endingCash, false));

    const note =
      summary.day === 1
        ? 'Hari pertama memang pelan-pelan dulu agar warga mulai kenal gerobakmu. Besok pagi jam 06:00 kita dorong lagi!'
        : summary.trafficState === 'BUSY'
          ? 'Alhamdulillah hari ini ramai dan makin banyak pelanggan tetap di kompleks! Istirahat yang nyenyak.'
          : 'Langkah kecil yang konsisten bikin warga makin akrab. Tidur nyenyak dan mulai hari esok dengan semangat baru!';
    this.setText('day-summary-note', note);

    if (this.store.state.soundEnabled) sfx.levelUp();
    if (!this.daySummaryDialog.open) {
      this.daySummaryDialog.showModal();
    }
  }

  public isAwayModalOpen(): boolean {
    return this.awayDialog.open;
  }

  public markAutoSaved(_ts: number) {
    if (this.presenceState !== 'live') return;
    const pill = document.getElementById('hud-presence-pill');
    const label = document.getElementById('hud-presence-label');
    if (label) label.textContent = 'Tersimpan';
    if (pill) {
      pill.classList.add('is-saved-pulse');
      if (this.savePulseTimer) window.clearTimeout(this.savePulseTimer);
      this.savePulseTimer = window.setTimeout(() => {
        pill.classList.remove('is-saved-pulse');
      }, 950);
    }
  }

  public setPresenceStatus(status: 'live' | 'paused' | 'offline') {
    this.presenceState = status;
    const pill = document.getElementById('hud-presence-pill');
    const label = document.getElementById('hud-presence-label');
    if (pill && label) {
      pill.classList.remove('is-paused', 'is-offline');
      if (status === 'live') {
        label.textContent = 'Tersimpan';
      } else if (status === 'paused') {
        pill.classList.add('is-paused');
        label.textContent = 'Dijeda';
      } else {
        pill.classList.add('is-offline');
        label.textContent = 'Offline';
      }
    }
    this.offlineBannerEl.hidden = status !== 'offline';
  }

  public showAwayReportModal(payload: AwayReportPayload) {
    if (this.panelDialog.open) this.panelDialog.close();
    if (this.eventDialog.open) this.eventDialog.close();
    if (this.moreDialog.open) this.moreDialog.close();

    const reasonText =
      payload.reason === 'offline'
        ? 'Koneksi sempat terputus • Progres tersimpan aman'
        : payload.reason === 'closed'
          ? 'Permainan sempat ditutup • Melanjutkan progres terakhir'
          : 'Tab sempat tidak aktif • Simulasi dijeda otomatis';

    this.setText('away-modal-reason', reasonText);
    this.setText('away-duration-value', formatAwayDuration(payload.durationMs));
    this.setText('away-cash-value', formatRp(payload.cashAfter, false));

    if (!this.awayDialog.open) {
      this.awayDialog.showModal();
    }
  }

  private bindStaticButtons() {
    document.getElementById('btn-day-summary-next')?.addEventListener('click', () => {
      sfx.click();
      this.daySummaryDialog?.close('next-day');
      this.scene3d.advanceToNextDay();
      this.syncHud();
    });

    document.getElementById('btn-quest-hide')?.addEventListener('click', () => {
      sfx.click();
      this.scene3d.setObjectiveTrackerHidden(true);
      this.syncHud();
      this.showToast('📌 Panduan objektif disembunyikan (bisa dilihat lagi lewat tombol Misi).', 'info');
    });

    document.getElementById('btn-away-resume')?.addEventListener('click', () => {
      sfx.click();
      if (this.onConfirmAwayReturn()) {
        this.awayDialog.close('resumed');
        this.showToast('🟢 Lapak kembali buka — selamat melanjutkan!', 'good');
        this.syncHud();
      } else {
        this.showToast('📡 Pastikan perangkat sudah online kembali.', 'warn');
      }
    });

    document.getElementById('panel-close')?.addEventListener('click', () => {
      sfx.click();
      this.panelDialog.close();
    });

    const questAside = document.getElementById('quest-guide');
    const questToggle = document.getElementById('btn-quest-toggle');
    const queueAside = document.getElementById('queue-strip');
    const queueToggle = document.getElementById('btn-queue-toggle');
    const mobileQuestBtn = document.getElementById('btn-mobile-quest');
    const mobileQueueBtn = document.getElementById('btn-mobile-queue');

    const setMobileDrawer = (target: 'quest' | 'queue' | null) => {
      const questOpen = target === 'quest';
      const queueOpen = target === 'queue';
      questAside?.classList.toggle('is-mobile-open', questOpen);
      queueAside?.classList.toggle('is-mobile-open', queueOpen);
      mobileQuestBtn?.setAttribute('aria-expanded', String(questOpen));
      mobileQuestBtn?.classList.toggle('is-active', questOpen);
      mobileQueueBtn?.setAttribute('aria-expanded', String(queueOpen));
      mobileQueueBtn?.classList.toggle('is-active', queueOpen);
      if (questOpen) {
        questAside?.classList.remove('is-collapsed');
        questToggle?.setAttribute('aria-expanded', 'true');
        if (questToggle) questToggle.textContent = '▾';
      }
      if (queueOpen) {
        queueAside?.classList.remove('is-collapsed');
        queueToggle?.setAttribute('aria-expanded', 'true');
        if (queueToggle) queueToggle.textContent = '▾';
      }
    };

    questToggle?.addEventListener('click', () => {
      if (!questAside) return;
      if (window.innerWidth <= 680) {
        setMobileDrawer(null);
      } else {
        const collapsed = questAside.classList.toggle('is-collapsed');
        questToggle.setAttribute('aria-expanded', String(!collapsed));
        questToggle.textContent = collapsed ? '▸' : '▾';
      }
      sfx.click();
    });

    this.cinematicSkipBtn?.addEventListener('click', () => {
      this.scene3d.skipCinematic();
    });

    const toggleQueueDesktop = () => {
      if (!queueAside) return;
      if (window.innerWidth <= 680) {
        setMobileDrawer(null);
      } else {
        const collapsed = queueAside.classList.toggle('is-collapsed');
        queueToggle?.setAttribute('aria-expanded', String(!collapsed));
        if (queueToggle) queueToggle.textContent = collapsed ? '▸' : '▾';
      }
      sfx.click();
    };

    document.getElementById('queue-strip-head')?.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('#btn-queue-toggle')) return;
      toggleQueueDesktop();
    });

    queueToggle?.addEventListener('click', toggleQueueDesktop);

    mobileQuestBtn?.addEventListener('click', () => {
      const alreadyOpen = questAside?.classList.contains('is-mobile-open');
      setMobileDrawer(alreadyOpen ? null : 'quest');
      sfx.click();
    });

    mobileQueueBtn?.addEventListener('click', () => {
      const alreadyOpen = queueAside?.classList.contains('is-mobile-open');
      setMobileDrawer(alreadyOpen ? null : 'queue');
      sfx.click();
    });

    // Unified Quick Menu Sheet ("Menu" 5th slot on all screens!)
    document.getElementById('btn-more-menu')?.addEventListener('click', () => {
      if (this.awayDialog.open) return;
      sfx.click();
      setMobileDrawer(null);
      this.syncHud();
      if (!this.moreDialog.open) this.moreDialog.showModal();
    });

    document.getElementById('more-menu-close')?.addEventListener('click', () => {
      sfx.click();
      this.moreDialog.close();
    });

    this.moreDialog.addEventListener('click', (e) => {
      const panelBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-more-panel]');
      if (panelBtn?.dataset.morePanel) {
        this.moreDialog.close();
        this.openPanel(panelBtn.dataset.morePanel as PanelId);
        return;
      }
      const actionBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-quick-action]');
      if (!actionBtn?.dataset.quickAction) return;
      sfx.click();
      const act = actionBtn.dataset.quickAction;
      if (act === 'flash-sale') {
        this.store.triggerFlashSale();
      } else if (act === 'restock-all') {
        if (this.store.canTakeConsignment()) this.store.takeConsignmentPack();
        else this.store.restockAllLow();
      } else if (act === 'camera-reset') {
        this.scene3d.resetCamera();
      } else if (act === 'replay-intro') {
        this.moreDialog.close();
        this.scene3d.playIntroTrailer();
        return;
      } else if (act === 'toggle-music') {
        const on = bgm.toggle();
        this.showToast(on ? '🎵 Musik latar Nusantara aktif' : '🔇 Musik latar dimatikan', 'info');
      } else if (act === 'toggle-sound') {
        this.store.toggleSound();
        const on = this.store.state.soundEnabled;
        if (on) sfx.click();
        this.showToast(on ? '🔊 Efek suara aktif' : '🔇 Efek suara dimatikan', 'info');
      }
      this.moreDialog.close();
      this.syncHud();
    });

    document.getElementById('btn-quest-cta')?.addEventListener('click', () => {
      if (window.innerWidth <= 680) setMobileDrawer(null);
      if (this.scene3d.isMobileCartActive()) {
        if (this.storyUI.isOpen()) {
          this.storyUI.finish();
        }
        this.scene3d.executeObjectiveAction();
        this.syncHud();
        return;
      }
      this.executeMissionFocus(this.questCtaFocus);
    });

    // Queue Strip delegation (layani langsung atau buka dialog tawar-menawar / kasbon)
    this.queueListEl.addEventListener('click', (e) => {
      const talkBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-talk-order]');
      if (talkBtn?.dataset.talkOrder) {
        const ord = this.store.state.activeOrders.find((o) => o.id === talkBtn.dataset.talkOrder);
        if (ord) {
          sfx.click();
          const resMeta = this.scene3d.getResidentMetaForOrder(ord.id);
          dialogueController.openOrderDialogue(this.store, ord, {
            isRegular: resMeta?.isRegular,
            wasWatchingTv: resMeta?.wasWatchingTv,
            onServed: (servedOrd, paid) => this.scene3d.notifyOrderServedFromUi(servedOrd, paid),
          });
        }
        return;
      }
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-serve-order]');
      if (!btn?.dataset.serveOrder) return;
      const ord = this.store.state.activeOrders.find((o) => o.id === btn.dataset.serveOrder);
      if (ord && ord.status === 'bargaining') {
        const resMeta = this.scene3d.getResidentMetaForOrder(ord.id);
        dialogueController.openOrderDialogue(this.store, ord, {
          isRegular: resMeta?.isRegular,
          wasWatchingTv: resMeta?.wasWatchingTv,
          onServed: (servedOrd, paid) => this.scene3d.notifyOrderServedFromUi(servedOrd, paid),
        });
      } else if (ord) {
        if (this.store.serveOrder(ord.id)) {
          this.scene3d.notifyOrderServedFromUi(ord, ord.unitPrice * ord.qty);
        }
      }
      this.syncHud();
    });

    this.queueConsignEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-quick-consign]');
      if (!btn) return;
      if (btn.dataset.quickConsign === 'take') {
        this.store.takeConsignmentPack();
      } else if (btn.dataset.quickConsign === 'grosir') {
        this.openPanel('shop');
      }
      this.syncHud();
    });

    document.querySelectorAll<HTMLButtonElement>('[data-panel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.panel as PanelId;
        if (id) this.openPanel(id);
      });
    });

    document.getElementById('btn-signboard')?.addEventListener('click', () => this.openPanel('info'));
    document.getElementById('btn-finance-chip')?.addEventListener('click', () => this.openPanel('finance'));
    document.getElementById('btn-rep')?.addEventListener('click', () => this.openPanel('leaderboard'));
    document.getElementById('btn-notif')?.addEventListener('click', () => this.openPanel('events'));

    document.getElementById('btn-music')?.addEventListener('click', () => {
      const on = bgm.toggle();
      sfx.click();
      this.syncHud();
      this.showToast(on ? '🎵 Musik latar aktif' : '🔇 Musik latar mati', 'info');
    });

    document.getElementById('btn-sound')?.addEventListener('click', () => {
      this.store.toggleSound();
      this.syncHud();
    });
  }

  private executeMissionFocus(focus: MissionFocusKind | 'claim' | 'consign') {
    sfx.click();
    switch (focus) {
      case 'claim': {
        const claimed = this.store.claimAllMissions();
        if (claimed.count === 0) {
          this.openPanel('missions');
        } else {
          this.syncHud();
        }
        break;
      }
      case 'consign':
        this.store.takeConsignmentPack();
        break;
      case 'queue':
        this.scene3d.focusOnQueue();
        this.showToast('Klik pembeli di lapak atau tombol Layani di kanan!', 'info');
        break;
      case 'grosir':
        this.openPanel('shop');
        break;
      case 'evolusi':
      case 'stalls':
        this.openPanel('stalls');
        break;
      case 'ojol':
        this.scene3d.resetCamera();
        this.showToast('Klik kurir Ojol 🛵 / VIP 🌟 saat muncul di depan lapak!', 'info');
        break;
      case 'drama':
        this.openPanel('events');
        break;
      case 'partners':
        this.openPanel('partners');
        break;
      case 'facilities':
        this.openPanel('facilities');
        break;
      case 'plot': {
        const nextPlot = LAND_PLOTS.find((p) => !this.store.state.unlockedPlots.includes(p.id));
        if (nextPlot) this.scene3d.focusOnPlot(nextPlot.id);
        break;
      }
      case 'bridge':
        this.scene3d.focusOnPlot('plot_jembatan');
        break;
      case 'leaderboard':
        this.openPanel('leaderboard');
        break;
    }
  }

  private bindPanelDelegation() {
    this.panelBody.addEventListener('click', (e) => {
      const target = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!target) return;
      const action = target.dataset.action;
      const id = target.dataset.id || '';

      switch (action) {
        case 'pos-filter':
          sfx.click();
          this.posFilter = id as HudController['posFilter'];
          this.renderActivePanel(true);
          break;
        case 'take-consignment':
          this.store.takeConsignmentPack();
          this.renderActivePanel(true);
          break;
        case 'buyout-cart':
          if (this.store.buyoutCart()) {
            this.panelDialog.close();
          }
          break;
        case 'upgrade-stage':
          if (this.store.upgradePropertyStage()) {
            this.panelDialog.close();
          }
          break;
        case 'restock':
          this.store.restockProduct(id, Number(target.dataset.qty || 5));
          this.renderActivePanel(true);
          break;
        case 'restock-all':
          this.store.restockAllLow();
          this.renderActivePanel(true);
          break;
        case 'flash-sale':
          this.store.triggerFlashSale();
          this.renderActivePanel(true);
          break;
        case 'unlock-stall':
          if (this.store.unlockStall(id)) {
            this.panelDialog.close();
          }
          break;
        case 'upgrade-stall':
          if (this.store.upgradeStall(id)) {
            this.panelDialog.close();
          }
          break;
        case 'buy-plot':
          if (this.store.buyLandPlot(id)) {
            this.renderActivePanel(true);
            this.syncHud();
          }
          break;
        case 'open-plot-detail':
        case 'inspect-plot':
          this.openPanel('plot-detail', id);
          break;
        case 'restock-plot':
          this.store.restockPlot(id, Number(target.dataset.qty || 10));
          this.renderActivePanel(true);
          this.syncHud();
          break;
        case 'plot-price':
          if (!(target instanceof HTMLInputElement)) {
            this.store.setPlotPrice(id, Number(target.dataset.mult || 1));
            this.renderActivePanel(true);
            this.syncHud();
          }
          break;
        case 'assign-plot-staff':
          this.store.assignPlotStaff(id);
          this.renderActivePanel(true);
          this.syncHud();
          break;
        case 'serve-plot':
          this.store.servePlotCustomer(id);
          this.renderActivePanel(true);
          this.syncHud();
          break;
        case 'resolve-plot-story':
          this.store.resolvePlotStory(id, target.dataset.choice || 'bereskan_kendala');
          this.renderActivePanel(true);
          this.syncHud();
          break;
        case 'open-plot-dialogue': {
          const pDef = LAND_PLOTS.find((p) => p.id === id);
          const pState = this.store.state.plotBusinesses[id];
          if (pDef && pState) {
            this.panelDialog.close();
            dialogueController.openPlotDialogue(this.store, pDef, pState);
          }
          break;
        }
        case 'collect-kasbon':
          this.store.collectKasbon(id);
          this.renderActivePanel(true);
          this.syncHud();
          break;
        case 'restock-tempo':
          this.store.restockOnTempo(id, Number(target.dataset.qty || 10));
          this.renderActivePanel(true);
          this.syncHud();
          break;
        case 'pay-supplier-tempo':
          this.store.paySupplierTempo();
          this.renderActivePanel(true);
          this.syncHud();
          break;
        case 'respond-pengamen':
          this.store.respondToPengamen(id as 'tip_small' | 'tip_generous' | 'decline');
          this.renderActivePanel(true);
          this.syncHud();
          break;
        case 'open-pengamen-dialogue':
          if (this.store.state.activePengamen?.active) {
            this.panelDialog.close();
            dialogueController.openPengamenDialogue(this.store, this.store.state.activePengamen);
          }
          break;
        case 'focus-stall':
          sfx.click();
          this.panelDialog.close();
          this.scene3d.focusOnStall(id);
          break;
        case 'focus-plot':
          sfx.click();
          this.panelDialog.close();
          this.scene3d.focusOnPlot(id);
          break;
        case 'open-panel':
          this.openPanel(id as PanelId);
          break;
        case 'replay-beat':
          this.panelDialog.close();
          this.storyUI.playBeat(id as LifeBeatId, true);
          break;
        case 'replay-chapter':
          this.panelDialog.close();
          this.storyUI.playChapter(Number(id) as StoryChapter, true);
          break;
        case 'hire-partner':
          if (this.store.hirePartner(id)) {
            this.panelDialog.close();
          }
          break;
        case 'buy-facility':
          if (this.store.buyFacility(id)) {
            this.panelDialog.close();
          }
          break;
        case 'trade-market':
          this.store.tradeMarket(id, Number(target.dataset.qty || 1));
          this.renderActivePanel(true);
          break;
        case 'take-loan':
          this.store.takeLoan(id);
          this.renderActivePanel(true);
          break;
        case 'repay-loan':
          this.store.repayLoan(id);
          this.renderActivePanel(true);
          break;
        case 'claim-mission':
          this.store.claimMission(id);
          this.renderActivePanel(true);
          break;
        case 'claim-all-missions': {
          const res = this.store.claimAllMissions();
          if (res.count > 0) this.renderActivePanel(true);
          break;
        }
        case 'resolve-event': {
          // Immediately handle & remove resolved Drama Warga so only new/active dramas remain!
          this.store.resolveDramaEvent(id, Number(target.dataset.choice || 0));
          this.renderActivePanel(true);
          this.syncHud();
          break;
        }
        case 'apply-theme':
          if (this.store.buyOrApplyTheme(id)) {
            this.panelDialog.close();
          }
          break;
        case 'buy-decor':
          if (this.store.buyDecorFeature(id as 'cat' | 'lights' | 'neon')) {
            this.panelDialog.close();
          }
          break;
        case 'rename-biz': {
          const input = document.getElementById('input-biz-name') as HTMLInputElement | null;
          if (input) {
            this.store.renameBusiness(input.value);
            this.renderActivePanel(true);
          }
          break;
        }
        case 'set-quality':
          this.store.setGraphicsQuality(id as GraphicsQuality);
          this.scene3d.applyGraphicsQuality(id as GraphicsQuality);
          this.renderActivePanel(true);
          break;
        case 'cam-preset':
          sfx.click();
          this.panelDialog.close();
          this.scene3d.setCameraPreset(id as 'isometric' | 'front' | 'top' | 'side');
          break;
        case 'manual-save':
          this.store.save();
          sfx.coin();
          this.renderActivePanel(true);
          this.showToast('💾 Progres tersimpan aman!', 'good');
          break;
        case 'toggle-music': {
          bgm.toggle();
          sfx.click();
          this.syncHud();
          this.renderActivePanel(true);
          break;
        }
        case 'toggle-sound':
          this.store.toggleSound();
          this.syncHud();
          this.renderActivePanel(true);
          break;
        case 'reset-game':
          if (window.confirm('Yakin ulang merintis dari awal (Hari 1 · 06:00 di Rumah & Gerobak)?')) {
            this.panelDialog.close();
            dialogueController.close();
            this.store.resetGame();
            this.onboarding.resetForNewGame();
            this.scene3d.syncWorld(false);
            if (this.scene3d.isMobileCartActive()) {
              this.scene3d.beginFreshMorningWakeUp(false);
            } else {
              this.scene3d.resetCamera();
              this.scene3d.playIntroTrailer(() => {
                this.onboarding.markIntroSeen();
                this.onboarding.sync(this.store.state, false);
              });
            }
          }
          break;
      }
    });

    this.panelBody.addEventListener('input', (e) => {
      const target = e.target as HTMLInputElement;
      if (target.dataset.action === 'price-slider' && target.dataset.id) {
        const val = Number(target.value);
        this.store.setProductPrice(target.dataset.id, val);
        const card = target.closest('.product-card');
        if (card) {
          const mono = card.querySelector('.price-labels .mono');
          if (mono) mono.textContent = formatRp(val);
        }
      } else if (target.dataset.action === 'plot-price' && target.dataset.id) {
        const mult = Number(target.value);
        this.store.setPlotPrice(target.dataset.id, mult);
      } else if (target.dataset.action === 'music-volume') {
        const pct = Number(target.value);
        bgm.setVolume(pct / 100);
        this.setText('music-vol-label', `${pct}%`);
      }
    });

    this.panelBody.addEventListener('change', (e) => {
      const target = e.target as HTMLInputElement | HTMLSelectElement;
      if (target.dataset.action === 'price-slider') {
        this.renderActivePanel(true);
      } else if (target.dataset.action === 'plot-price' && target instanceof HTMLInputElement && target.dataset.id) {
        this.store.setPlotPrice(target.dataset.id, Number(target.value));
        this.renderActivePanel(true);
        this.syncHud();
      } else if (target.dataset.action === 'assign-partner' && target.dataset.id) {
        this.store.assignPartner(target.dataset.id, target.value || null);
        this.renderActivePanel(true);
      }
    });
  }

  public openPanel(panelId: PanelId, selectedId?: string) {
    if (this.awayDialog.open) return;
    if (this.moreDialog.open) this.moreDialog.close();
    if (panelId === 'missions') this.onboarding.markMissionsOpened();
    sfx.click();
    this.activePanel = panelId;
    this.selectedId = selectedId;
    this.renderActivePanel(true);
    if (!this.panelDialog.open) {
      this.panelDialog.showModal();
    }
    this.syncActiveNavHighlight();
  }

  public showWorldDialogueCue(cue: SceneDialogueCue) {
    if (!cue.text) return;
    if (cue.persona === 'pengamen') {
      dialogueController.showCustomerReaction('pengamen', cue.speakerName, cue.text);
    } else if (cue.persona === 'customer') {
      dialogueController.showCustomerReaction('happy', cue.speakerName, cue.text);
    } else if (this.store.state.soundEnabled) {
      sfx.playDialoguePop(cue.persona);
    }
  }

  public handle3DPick(pick: Interactive3DPick) {
    if (this.awayDialog.open) return;
    if (pick.kind === 'order') {
      const ord = this.store.state.activeOrders.find((o) => o.id === pick.id);
      if (ord && ord.status === 'bargaining') {
        dialogueController.openOrderDialogue(this.store, ord);
      }
      this.syncHud();
    } else if (pick.kind === 'pengamen') {
      const pg = this.store.state.activePengamen;
      if (pg?.active) {
        dialogueController.openPengamenDialogue(this.store, pg);
      } else {
        this.openPanel('events');
      }
    } else if (pick.kind === 'ojol' || pick.kind === 'vip') {
      this.syncHud();
    } else if (pick.kind === 'stall') {
      this.scene3d.focusOnStall(pick.id);
      if (this.store.state.propertyStage <= 1) {
        this.openPanel('pos');
      } else {
        this.openPanel('stall-detail', pick.id);
      }
    } else if (pick.kind === 'plot') {
      this.scene3d.focusOnPlot(pick.id);
      this.openPanel('plot-detail', pick.id);
    } else if (pick.kind === 'stage-upgrade') {
      this.openPanel('stalls');
    } else if (pick.kind === 'drama') {
      this.openPanel('events');
    } else if (pick.kind === 'npc') {
      if (pick.id === 'bang_tigor' && this.store.getUnresolvedEventsCount() > 0) {
        this.openPanel('events');
      } else {
        dialogueController.openNpcDialogue(pick.id, this.store);
      }
    }
  }

  public handle3DHover(pick: Interactive3DPick | null, x: number, y: number) {
    if (!pick || this.panelDialog.open || this.eventDialog.open || this.awayDialog.open || this.moreDialog.open) {
      this.tooltipEl.hidden = true;
      return;
    }
    this.tooltipEl.hidden = false;
    this.tooltipEl.innerHTML = `<strong>${escapeHtml(pick.label)}</strong>${
      pick.sublabel ? `<span>${escapeHtml(pick.sublabel)}</span>` : ''
    }`;
    const clampedX = Math.min(window.innerWidth - 230, Math.max(16, x + 16));
    const clampedY = Math.min(window.innerHeight - 90, Math.max(76, y - 16));
    this.tooltipEl.style.transform = `translate3d(${clampedX}px, ${clampedY}px, 0)`;
  }

  public showDramaPopup(ev: ActiveDramaEvent) {
    if (this.panelDialog.open || this.eventDialog.open || this.awayDialog.open) {
      return;
    }
    const inner = document.getElementById('event-dialog-inner');
    if (!inner) return;
    inner.innerHTML = `
      <div class="event-popup-head flex items-center gap-3">
        <span class="event-popup-emoji shrink-0 text-[2rem] leading-none">${ev.emoji}</span>
        <div class="min-w-0">
          <span class="mini-badge badge-amber">${escapeHtml(ev.sender)}</span>
          <h1 id="event-title" class="m-0 mt-1 font-[var(--font-display)] text-[1.05rem] font-bold text-[var(--ink)]">${escapeHtml(ev.title)}</h1>
        </div>
      </div>
      <p class="event-popup-body m-0 text-[0.83rem] leading-relaxed text-[var(--ink-muted)]">${escapeHtml(ev.body)}</p>
      <div class="choice-list flex flex-col gap-2">
        ${ev.choices
          .map(
            (c, idx) => `
          <button type="button" class="choice-btn tone-${c.tone}" data-popup-choice="${idx}">
            <strong>${escapeHtml(c.label)}</strong>
            <small>${escapeHtml(c.hint)}</small>
          </button>
        `,
          )
          .join('')}
      </div>
      <button type="button" class="btn btn-xs event-later self-end" data-popup-later="1">Simpan ke 🔔 Drama</button>
    `;

    inner.querySelectorAll<HTMLButtonElement>('[data-popup-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.resolveDramaEvent(ev.uid, Number(btn.dataset.popupChoice || 0));
        this.eventDialog.close();
        this.syncHud();
      });
    });
    inner.querySelector('[data-popup-later]')?.addEventListener('click', () => {
      sfx.click();
      this.eventDialog.close();
    });

    this.eventDialog.showModal();
  }

  public updateFps(fps: number) {
    this.currentFps = fps;
  }

  public showToast(message: string, tone: 'info' | 'good' | 'warn' | 'bad' = 'info') {
    if (this.eventDialog.open || this.awayDialog.open || this.moreDialog.open) return;

    const toastToneCls: Record<'info' | 'good' | 'warn' | 'bad', string> = {
      info: 'border-white/40 bg-[#121c18]/94',
      good: 'border-green-300 bg-[#14532d]',
      warn: 'border-amber-300 bg-[#78350f]',
      bad: 'border-red-300 bg-[#7f1d1d]',
    };
    const toast = document.createElement('div');
    toast.className = `toast-item tone-${tone} pointer-events-auto fixed right-3.5 m-0 flex max-w-[min(360px,calc(100dvw-28px))] items-center gap-2 rounded-xl border-[1.5px] px-3 py-2 text-[0.78rem] font-semibold text-white shadow-[0_10px_26px_rgba(0,0,0,0.28)] ${toastToneCls[tone]}`;
    toast.setAttribute('popover', 'manual');
    toast.innerHTML = `
      <span class="toast-msg leading-snug">${escapeHtml(message)}</span>
      <button type="button" class="toast-close grid min-w-6 min-h-6 shrink-0 cursor-pointer place-items-center rounded-full border-none bg-white/16 text-white pointer-coarse:min-w-10 pointer-coarse:min-h-10" aria-label="Tutup notifikasi">✕</button>
    `;
    this.toastRegion.appendChild(toast);

    const dismiss = () => {
      try {
        if ('hidePopover' in toast) toast.hidePopover();
      } catch {
        // ignore
      }
      toast.remove();
    };
    toast.querySelector<HTMLButtonElement>('.toast-close')?.addEventListener('click', dismiss);

    try {
      if ('showPopover' in toast) toast.showPopover();
    } catch {
      // Fallback flow
    }

    const docAny = document as unknown as { ariaNotify?: (msg: string) => void };
    if (typeof docAny.ariaNotify === 'function') {
      docAny.ariaNotify(message);
    } else {
      this.srAnnouncer.textContent = message;
    }

    while (this.toastRegion.children.length > 2) {
      this.toastRegion.firstElementChild?.remove();
    }
    Array.from(this.toastRegion.children).forEach((el, idx, arr) => {
      (el as HTMLElement).style.setProperty('--toast-index', String(arr.length - 1 - idx));
    });

    window.setTimeout(() => {
      if (toast.isConnected && !toast.contains(document.activeElement)) {
        dismiss();
      }
    }, 3200);
  }

  private syncActiveNavHighlight() {
    document.querySelectorAll<HTMLButtonElement>('[data-panel]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.panel === this.activePanel ? 'true' : 'false');
    });
  }

  /** Lightweight 60Hz tick handler updating ONLY changed clock/cash/stock/stamina/zone (0 DOM rebuild!). */
  public syncFastHud() {
    const s = this.store.state;
    const clockStr = formatHour(s.hour);
    if (clockStr !== this.lastClockStr) {
      this.lastClockStr = clockStr;
      this.setText('hud-clock', clockStr);
    }
    this.setText('hud-cash', formatRp(s.cash, true));
    this.setText('hud-stock-count', String(this.store.getTotalSellableStock()));

    const tel = this.scene3d.getCartTelemetry();
    const stamPct = Math.max(0, Math.min(100, Math.round(tel.stamina)));
    const stamFill = this.getCachedEl('hud-stamina-fill');
    if (stamFill) {
      stamFill.style.width = `${stamPct}%`;
      stamFill.style.backgroundColor = stamPct < 20 ? '#EF4444' : stamPct < 45 ? '#F59E0B' : '#10B981';
    }
    this.setText('hud-stamina-pct', `${stamPct}%`);
    this.getCachedEl('hud-stamina-wrap')?.setAttribute('aria-valuenow', String(stamPct));
    this.setText('hud-zone-label', this.scene3d.isIndoor() ? 'Dalam Rumah' : tel.currentZoneName);

    if (s.activeOrders.length > 0) {
      const now = performance.now();
      if (now - this.lastFastQueueAt >= 200) {
        this.lastFastQueueAt = now;
        this.syncQueueStrip();
      }
    }
  }

  public syncHud() {
    const s = this.store.state;

    this.setText('hud-biz-name', s.businessName);
    this.setText('hud-level', `Lv ${s.level}`);
    const xpFill = this.getCachedEl('hud-xp-fill');
    if (xpFill) xpFill.style.width = `${Math.min(100, Math.round((s.xp / Math.max(1, s.xpToNext)) * 100))}%`;

    this.setText('hud-date', `B${s.month}·H${s.day}`);
    const clockStr = formatHour(s.hour);
    this.lastClockStr = clockStr;
    this.setText('hud-clock', clockStr);
    this.setText('hud-weather-icon', WEATHER_ICON[s.weather]);
    this.setText('hud-rep', String(Math.round(s.reputation)));
    this.setText('hud-cash', formatRp(s.cash, true));
    this.setText('hud-stock-count', String(this.store.getTotalSellableStock()));
    const tel = this.scene3d.getCartTelemetry();
    const stamPct = Math.max(0, Math.min(100, Math.round(tel.stamina)));
    const stamFill = this.getCachedEl('hud-stamina-fill');
    if (stamFill) {
      stamFill.style.width = `${stamPct}%`;
      stamFill.style.backgroundColor = stamPct < 20 ? '#EF4444' : stamPct < 45 ? '#F59E0B' : '#10B981';
    }
    this.setText('hud-stamina-pct', `${stamPct}%`);
    this.getCachedEl('hud-stamina-wrap')?.setAttribute('aria-valuenow', String(stamPct));
    this.setText('hud-zone-label', this.scene3d.isIndoor() ? 'Dalam Rumah' : tel.currentZoneName);

    const musicBtn = document.getElementById('btn-music');
    if (musicBtn) {
      musicBtn.textContent = bgm.enabled ? '🎵' : '🔇';
      musicBtn.classList.toggle('is-on', bgm.enabled);
      musicBtn.setAttribute('aria-pressed', String(bgm.enabled));
    }

    const soundBtn = document.getElementById('btn-sound');
    if (soundBtn) {
      soundBtn.textContent = s.soundEnabled ? '🔊' : '🔇';
      soundBtn.classList.toggle('is-on', s.soundEnabled);
      soundBtn.setAttribute('aria-pressed', String(s.soundEnabled));
    }

    // Quick Menu live labels
    const flashText =
      s.flashSaleTimer > 0
        ? `Promo ${Math.ceil(s.flashSaleTimer)}d`
        : s.flashSaleCooldown > 0
          ? `Promo (${Math.ceil(s.flashSaleCooldown)}d)`
          : 'Promo 2x';
    this.setText('more-flash-label', flashText);

    const lowCount = this.store.getLowStockProducts().length;
    const restockText = this.store.canTakeConsignment()
      ? 'Titipan (+5)'
      : lowCount > 0
        ? `Kulakan (${lowCount})`
        : 'Kulakan Cepat';
    this.setText('more-restock-label', restockText);
    this.setText('more-music-label', bgm.enabled ? '🎵 Musik: Aktif' : '🔇 Musik: Mati');
    this.setText('more-sound-label', s.soundEnabled ? '🔊 Efek Suara: Aktif' : '🔇 Efek Suara: Mati');

    const pengamenAlert = s.activePengamen?.active ? 1 : 0;
    const unresolvedEvents = this.store.getActiveDramaEvents().length + pengamenAlert;
    const partnerHint = s.lifeTier >= 1 && s.hiredPartners.length === 0 ? 1 : 0;
    this.setBadge('badge-lowstock', lowCount);
    this.setBadge('badge-missions', this.store.getClaimableMissionsCount());
    this.setBadge('badge-more-events', unresolvedEvents);
    this.setBadge('hud-notif-badge', unresolvedEvents);
    this.setBadge('badge-more-partners', partnerHint);
    this.setBadge('badge-more-menu', unresolvedEvents + partnerHint);

    document.getElementById('btn-notif')?.classList.toggle('has-alert', unresolvedEvents > 0);

    this.syncQueueStrip();
    this.updateQuestGuide();
    this.onboarding.sync(s, this.scene3d.isCinematicActive());

    if (this.panelDialog.open && this.activePanel) {
      const now = performance.now();
      const focusedTag = document.activeElement?.tagName;
      const editingInput = focusedTag === 'INPUT' || focusedTag === 'SELECT';
      const autoRefresh: PanelId[] = [
        'invest',
        'finance',
        'leaderboard',
        'pos',
        'info',
        'missions',
        'events',
        'plot-detail',
      ];
      if (!editingInput && autoRefresh.includes(this.activePanel) && now - this.lastPanelRenderAt > 1200) {
        this.renderActivePanel(false);
      }
    }
  }

  public syncQueueStrip() {
    const s = this.store.state;
    const hideQueueIndoor = this.scene3d.isMobileCartActive() && this.scene3d.isIndoor();
    const queueAside = this.getCachedEl('queue-strip');
    const mobileQueueBtn = this.getCachedEl('btn-mobile-queue');
    if (queueAside) {
      queueAside.hidden = hideQueueIndoor;
      if (hideQueueIndoor) queueAside.classList.remove('is-mobile-open');
    }
    if (mobileQueueBtn) {
      mobileQueueBtn.hidden = hideQueueIndoor;
      if (hideQueueIndoor) {
        mobileQueueBtn.classList.remove('is-active');
        mobileQueueBtn.setAttribute('aria-expanded', 'false');
      }
    }

    const orders = s.activeOrders;
    this.setText('queue-count-pill', String(orders.length));
    const mobQueueBadge = document.getElementById('mobile-queue-badge');
    if (mobQueueBadge) {
      mobQueueBadge.textContent = String(orders.length);
      mobQueueBadge.classList.toggle('has-orders', orders.length > 0);
    }

    const canConsign = this.store.canTakeConsignment();
    const hasAnyStock = Object.values(s.products).some((p) => p.stock + p.consignedStock > 0);
    const key =
      orders
        .map((o) => `${o.id}:${o.status}:${Math.round(o.patienceLeft)}:${Math.round(o.serveProgress * 10)}`)
        .join('|') + `|c=${canConsign}|st=${hasAnyStock}`;

    if (key === this.lastQueueRenderKey) return;
    this.lastQueueRenderKey = key;

    if (orders.length === 0) {
      this.queueListEl.innerHTML = `<div class="queue-empty rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface)] px-2 py-2.5 text-center text-[0.74rem] text-[var(--ink-muted)]">${
        hasAnyStock ? 'Menunggu pembeli…' : 'Stok habis — isi dulu'
      }</div>`;
    } else {
      this.queueListEl.innerHTML = orders
        .map((o) => {
          const isServing = o.status === 'serving';
          const isBargaining = o.status === 'bargaining';
          const patPct = Math.max(0, Math.min(100, Math.round((o.patienceLeft / Math.max(1, o.maxPatience)) * 100)));
          const fillPct = isServing ? Math.round(o.serveProgress * 100) : patPct;
          const isUrgent = !isServing && patPct < 30;
          return `
            <div class="queue-card flex flex-col gap-1.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-2 shadow-[var(--shadow-card)] ${isServing ? 'is-serving' : isUrgent ? 'is-urgent' : ''}">
              <div class="queue-card-row flex items-center justify-between gap-2">
                <div class="queue-card-info min-w-0 flex-1">
                  <strong class="block truncate text-[0.76rem] text-[var(--ink)]">${o.emoji} ${escapeHtml(o.customerName)} · x${o.qty}</strong>
                  <small class="font-mono text-[0.7rem] text-[var(--ink-muted)]">${isBargaining ? `Tawar ${formatRp(o.offeredPrice, true)}` : formatRp(o.qty * o.unitPrice, true)}</small>
                </div>
                <div class="flex items-center gap-1">
                  ${
                    !isServing
                      ? `<button type="button" class="btn btn-xs" data-talk-order="${o.id}" aria-label="Dialog ${escapeHtml(o.customerName)}">💬</button>`
                      : ''
                  }
                  <button
                    type="button"
                    class="btn ${isServing ? '' : isBargaining ? 'btn-amber' : 'btn-primary'} btn-xs"
                    data-serve-order="${o.id}"
                    ${isServing ? 'disabled' : ''}
                  >${isServing ? 'Racik…' : isBargaining ? 'Nego' : 'Layani'}</button>
                </div>
              </div>
              <div class="queue-patience-track h-1 overflow-hidden rounded-full bg-[var(--paper-warm)]">
                <div class="queue-patience-fill h-full rounded-full transition-[width] duration-150 linear" style="width:${fillPct}%"></div>
              </div>
            </div>
          `;
        })
        .join('');
    }

    const bargainOrder = orders.find(
      (o) => o.status === 'bargaining' && !this.promptedBargainIds.has(o.id),
    );
    if (
      bargainOrder &&
      !dialogueController.isOpen() &&
      !this.storyUI.isOpen() &&
      !this.panelDialog.open &&
      !this.eventDialog.open &&
      !this.awayDialog.open &&
      !this.moreDialog.open &&
      !this.scene3d.isCinematicActive()
    ) {
      this.promptedBargainIds.add(bargainOrder.id);
      dialogueController.openOrderDialogue(this.store, bargainOrder);
    }

    if (canConsign) {
      this.queueConsignEl.innerHTML = `
        <div class="queue-consign-box mt-1 flex items-center justify-between gap-2 rounded-lg border border-amber-400/50 bg-[var(--amber-soft)] px-2 py-1.5 text-[0.72rem]">
          <strong>🤝 Stok Kosong</strong>
          <button type="button" class="btn btn-amber btn-xs" data-quick-consign="take">Ambil Titipan (+5)</button>
        </div>
      `;
    } else if (!hasAnyStock) {
      this.queueConsignEl.innerHTML = `
        <div class="queue-consign-box mt-1 flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-1.5 text-[0.72rem]">
          <strong>📦 Stok Habis</strong>
          <button type="button" class="btn btn-primary btn-xs" data-quick-consign="grosir">Buka Grosir</button>
        </div>
      `;
    } else {
      this.queueConsignEl.innerHTML = '';
    }
  }

  private renderActivePanel(force: boolean) {
    if (!this.activePanel) return;
    if (!force && performance.now() - this.lastPanelRenderAt < 750) return;
    this.lastPanelRenderAt = performance.now();

    const ctx = {
      store: this.store,
      panelId: this.activePanel,
      selectedId: this.selectedId,
      posFilter: this.posFilter,
      fps: this.currentFps,
    };
    const meta = getPanelMeta(ctx);
    this.panelIcon.textContent = meta.icon;
    this.panelTitle.textContent = meta.title;
    this.panelSubtitle.textContent = meta.subtitle;

    const scrollTop = this.panelBody.scrollTop;
    this.panelBody.innerHTML = renderPanelBody(ctx);
    this.panelBody.scrollTop = scrollTop;
  }

  private updateQuestGuide() {
    const s = this.store.state;
    const questAside = this.getCachedEl('quest-guide');
    const hideBtn = this.getCachedEl('btn-quest-hide');

    // Blueprint Map 1 v1.1: Stage 0 Mobile Cart Objective Tracker (auto Day 1-2, hideable Day 3+)
    if (this.scene3d.isMobileCartActive()) {
      const obj = this.scene3d.getKalibaruObjective();
      if (hideBtn) hideBtn.hidden = !obj.canHide;
      if (questAside) {
        questAside.hidden = !obj.visibleByDefault;
      }
      const nextCard = document.querySelector('.quest-next-card');
      const ctaBtn = document.getElementById('btn-quest-cta');
      const fillEl = document.getElementById('quest-next-fill');
      const pointsEl = document.getElementById('quest-points');
      const phaseOrder = ['wake_up', 'morning_prep', 'cart_dispatch', 'first_route', 'slow_burn_shift', 'closing_rest'];
      const phaseIdx = Math.max(0, phaseOrder.indexOf(obj.phase));
      const pct = Math.round(((phaseIdx + 1) / phaseOrder.length) * 100);
      const trafficLabel = this.scene3d.getTrafficStatusLabel();

      nextCard?.classList.toggle('is-urgent', obj.phase === 'wake_up' || obj.phase === 'closing_rest');
      this.setText('quest-chapter-pill', obj.badge);
      this.setText('quest-chapter-title', obj.title);
      this.setText('quest-next-kicker', `🛒 Trafik: ${trafficLabel}`);
      this.setText(
        'quest-next-stat',
        this.scene3d.isIndoor() ? '📍 Dalam Rumah' : `${s.todayCustomersServed} warga`,
      );
      this.setText('mobile-quest-label', `${obj.badge} • ${obj.title}`);
      if (fillEl) fillEl.style.width = `${pct}%`;
      if (ctaBtn) {
        ctaBtn.textContent = obj.ctaLabel;
        ctaBtn.className = 'btn btn-primary quest-cta-full mt-0.5 min-h-[40px] w-full justify-center rounded-xl px-3 py-2 text-[0.84rem] font-extrabold';
      }
      const pKey = `kalibaru_obj:${obj.phase}:${obj.description}`;
      if (pointsEl && pKey !== this.lastQuestPointsKey) {
        this.lastQuestPointsKey = pKey;
        pointsEl.innerHTML = `<li>${escapeHtml(obj.description)}</li>`;
      }
      return;
    }

    if (hideBtn) hideBtn.hidden = true;
    if (questAside) questAside.hidden = false;

    const stageShort = LIFE_STAGE_SHORT[s.lifeStage] ?? 'Awal';
    this.setText('quest-chapter-pill', stageShort);

    const readyMissions = this.store.getClaimableMissions();
    const claimable = readyMissions.length;
    const unresolved = this.store.getActiveDramaEvents().length;
    const hasPengamen = Boolean(s.activePengamen?.active);
    const nextCard = document.querySelector('.quest-next-card');
    const ctaBtn = document.getElementById('btn-quest-cta');
    const fillEl = document.getElementById('quest-next-fill');
    const pointsEl = document.getElementById('quest-points');

    let urgent = false;
    let kicker = '🎯 Rencana Hari Ini';
    let shortTitle = LIFE_STAGE_TITLE[s.lifeStage] ?? 'Rumah & Warung';
    let points: string[] = [];
    let stat = '';
    let pct = 0;
    let ctaLabel = 'Buka Misi';

    if (claimable > 0) {
      const totalCash = readyMissions.reduce((acc, m) => acc + m.rewardCash, 0);
      const totalXp = readyMissions.reduce((acc, m) => acc + m.rewardXp, 0);
      urgent = true;
      kicker = '🎁 Hadiah Siap';
      shortTitle = claimable > 1 ? `${claimable} Target Selesai` : '1 Target Selesai';
      points = [`+${formatRp(totalCash, true)} • +${totalXp} XP`];
      stat = `${claimable} SIAP`;
      pct = 100;
      ctaLabel = claimable > 1 ? `Klaim Semua (${claimable})` : 'Klaim Hadiah';
      this.questCtaFocus = 'claim';
    } else if (this.store.canTakeConsignment()) {
      urgent = true;
      kicker = '🤝 Stok Kosong';
      shortTitle = 'Ambil Titipan Agen';
      points = ['+5 stok tanpa modal awal'];
      stat = '0 stok';
      pct = 100;
      ctaLabel = 'Ambil Titipan';
      this.questCtaFocus = 'consign';
    } else if (hasPengamen && s.activePengamen) {
      urgent = true;
      kicker = '🎸 Pengamen Datang';
      shortTitle = s.activePengamen.name;
      points = [`Menyanyikan "${s.activePengamen.songTitle}"`];
      stat = 'Sapa';
      pct = 100;
      ctaLabel = 'Sambut Pengamen';
      this.questCtaFocus = 'drama';
    } else if (unresolved > 0) {
      urgent = true;
      kicker = '💬 Drama Warga';
      shortTitle = `${unresolved} Drama Aktif`;
      points = ['Tentukan sikapmu sekarang'];
      stat = `${unresolved} baru`;
      pct = 100;
      ctaLabel = 'Tangani Drama';
      this.questCtaFocus = 'drama';
    } else {
      const nextMission = MISSIONS.find((m) => !s.claimedMissions.includes(m.id));
      if (nextMission) {
        const val = this.store.getMissionProgress(nextMission.metric);
        pct = Math.min(100, Math.round((val / nextMission.target) * 100));
        kicker = `${nextMission.emoji} Target Usaha`;
        shortTitle = nextMission.title;
        points = [nextMission.description];
        stat = `${Math.min(Math.round(val), nextMission.target).toLocaleString('id-ID')}/${nextMission.target.toLocaleString('id-ID')}`;
        ctaLabel = nextMission.ctaLabel;
        this.questCtaFocus = nextMission.focusKind;
      } else {
        kicker = '🏆 Legenda';
        shortTitle = 'Semua Target Tuntas';
        points = [`${MISSIONS.length}/${MISSIONS.length} target selesai`];
        stat = `${MISSIONS.length}/${MISSIONS.length}`;
        pct = 100;
        ctaLabel = 'Peringkat';
        this.questCtaFocus = 'leaderboard';
      }
    }

    nextCard?.classList.toggle('is-urgent', urgent);
    this.setText('quest-chapter-title', shortTitle);
    this.setText('quest-next-kicker', kicker);
    this.setText('quest-next-stat', stat);
    this.setText('mobile-quest-label', `${stageShort} • ${stat}`);
    document.getElementById('btn-mobile-quest')?.classList.toggle('is-urgent', urgent);
    if (fillEl) fillEl.style.width = `${pct}%`;
    if (ctaBtn) {
      ctaBtn.textContent = ctaLabel;
      ctaBtn.className = `btn ${urgent ? 'btn-amber' : 'btn-primary'} btn-xs quest-cta-full`;
    }
    const pKey = points.join('|');
    if (pointsEl && pKey !== this.lastQuestPointsKey) {
      this.lastQuestPointsKey = pKey;
      pointsEl.innerHTML = points.map((pt) => `<li>${escapeHtml(pt)}</li>`).join('');
    }
  }

  private getCachedEl(id: string): HTMLElement | null {
    let el = this.elCache.get(id);
    if (el === undefined) {
      el = document.getElementById(id);
      this.elCache.set(id, el);
    }
    return el;
  }

  private setText(id: string, value: string) {
    if (this.textCache.get(id) === value) return;
    this.textCache.set(id, value);
    const el = this.getCachedEl(id);
    if (el && el.textContent !== value) el.textContent = value;
  }

  private setBadge(id: string, count: number) {
    const el = this.getCachedEl(id);
    if (!el) return;
    if (count > 0) {
      el.hidden = false;
      const str = count > 9 ? '9+' : String(count);
      if (el.textContent !== str) el.textContent = str;
    } else {
      el.hidden = true;
    }
  }
}
