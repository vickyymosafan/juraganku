import { sfx } from '../game/audio';
import { LAND_PLOTS, MISSIONS, STORY_CHAPTERS } from '../game/catalog';
import { formatAwayDuration } from '../game/presence';
import type { GameStore } from '../game/store';
import type {
  ActiveDramaEvent,
  AwayReportPayload,
  GraphicsQuality,
  Interactive3DPick,
  MissionFocusKind,
  PanelId,
  StoryChapter,
  WeatherType,
} from '../game/types';
import type { GameScene3D } from '../scene/GameScene3D';
import { escapeHtml, formatHour, formatRp } from './format';
import { getPanelMeta, renderPanelBody } from './panels';
import type { StoryUIController } from './storyUI';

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
  private onConfirmAwayReturn: () => boolean;

  private panelDialog: HTMLDialogElement;
  private eventDialog: HTMLDialogElement;
  private awayDialog: HTMLDialogElement;
  private moreDialog: HTMLDialogElement;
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

  private activePanel: PanelId | null = null;
  private selectedId: string | undefined;
  private posFilter: 'all' | 'kuliner' | 'ritel' | 'jasa' | 'low' | 'log' = 'all';
  private lastPanelRenderAt = 0;
  private lastQueueRenderKey = '';
  private questCtaFocus: MissionFocusKind | 'claim' | 'consign' = 'queue';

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
    this.moreDialog = document.getElementById('mobile-more-dialog') as HTMLDialogElement;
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

    this.installDialogLifecycle();
    this.bindStaticButtons();
    this.bindPanelDelegation();
    this.syncHud();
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

    // Mandatory Anti-AFK Away Modal: block Esc/cancel fallback where closedby="none" is unsupported
    this.awayDialog.addEventListener('cancel', (e) => {
      e.preventDefault();
    });
    this.awayDialog.addEventListener('close', () => {
      this.awayDialog.returnValue = '';
    });
  }

  public isAwayModalOpen(): boolean {
    return this.awayDialog.open;
  }

  public setPresenceStatus(status: 'live' | 'paused' | 'offline') {
    const pill = document.getElementById('hud-presence-pill');
    const label = document.getElementById('hud-presence-label');
    if (pill && label) {
      pill.classList.remove('is-paused', 'is-offline');
      if (status === 'live') {
        label.textContent = 'Online Aktif';
      } else if (status === 'paused') {
        pill.classList.add('is-paused');
        label.textContent = 'Dijeda (AFK)';
      } else {
        pill.classList.add('is-offline');
        label.textContent = 'Offline • +Rp 0';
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
        ? 'Koneksi internet sempat terputus — penjualan dijeda sampai kembali online'
        : payload.reason === 'closed'
          ? 'Website sempat ditutup — tidak ada penghasilan offline (anti-AFK adil)'
          : 'Tab website tidak dibuka — operasional dijeda selama kamu pergi';

    this.setText('away-modal-reason', reasonText);
    this.setText('away-duration-value', formatAwayDuration(payload.durationMs));
    this.setText('away-cash-value', formatRp(payload.cashAfter, false));

    if (!this.awayDialog.open) {
      this.awayDialog.showModal();
    }
  }

  private bindStaticButtons() {
    document.getElementById('btn-away-resume')?.addEventListener('click', () => {
      sfx.click();
      if (this.onConfirmAwayReturn()) {
        this.awayDialog.close('resumed');
        this.showToast('🟢 Kembali online! Lapak dibuka kembali, ayo lanjut berjualan!', 'good');
        this.syncHud();
      } else {
        this.showToast('📡 Pastikan perangkat sudah kembali online untuk melanjutkan jualan.', 'warn');
      }
    });

    document.getElementById('panel-close')?.addEventListener('click', () => {
      sfx.click();
      this.panelDialog.close();
    });

    document.getElementById('btn-story-guide')?.addEventListener('click', () => {
      this.openPanel('missions');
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

    queueToggle?.addEventListener('click', () => {
      if (!queueAside) return;
      if (window.innerWidth <= 680) {
        setMobileDrawer(null);
      } else {
        const collapsed = queueAside.classList.toggle('is-collapsed');
        queueToggle.setAttribute('aria-expanded', String(!collapsed));
        queueToggle.textContent = collapsed ? '▸' : '▾';
      }
      sfx.click();
    });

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

    // Mobile Quick Menu Bottom Sheet ("Menu")
    document.getElementById('btn-mobile-more')?.addEventListener('click', () => {
      if (this.awayDialog.open) return;
      sfx.click();
      setMobileDrawer(null);
      if (!this.moreDialog.open) this.moreDialog.showModal();
    });

    document.getElementById('mobile-more-close')?.addEventListener('click', () => {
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
      const actionBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-mobile-action]');
      if (!actionBtn?.dataset.mobileAction) return;
      sfx.click();
      const act = actionBtn.dataset.mobileAction;
      if (act === 'flash-sale') {
        this.store.triggerFlashSale();
      } else if (act === 'restock-all') {
        if (this.store.canTakeConsignment()) this.store.takeConsignmentPack();
        else this.store.restockAllLow();
      } else if (act === 'camera-reset') {
        this.scene3d.resetCamera();
      } else if (act === 'toggle-sound') {
        this.store.toggleSound();
      }
      this.moreDialog.close();
      this.syncHud();
    });

    document.getElementById('btn-quest-cta')?.addEventListener('click', () => {
      if (window.innerWidth <= 680) setMobileDrawer(null);
      this.executeMissionFocus(this.questCtaFocus);
    });

    // Active Queue Strip delegation (clicking Serve / Consignment directly in right sidebar!)
    this.queueListEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-serve-order]');
      if (!btn?.dataset.serveOrder) return;
      this.store.serveOrder(btn.dataset.serveOrder);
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
    document.getElementById('btn-fps-chip')?.addEventListener('click', () => this.openPanel('menu'));
    document.getElementById('btn-notif')?.addEventListener('click', () => this.openPanel('events'));
    document.getElementById('btn-combo-chip')?.addEventListener('click', () => {
      this.showToast('Klik kurir Ojol 🛵 atau VIP 🌟 di jalan depan lapak untuk menaikkan Kombo Omzet!', 'info');
    });

    document.getElementById('btn-camera-reset')?.addEventListener('click', () => {
      sfx.click();
      this.scene3d.resetCamera();
    });

    document.getElementById('btn-sound')?.addEventListener('click', () => {
      this.store.toggleSound();
    });

    document.getElementById('btn-flash-sale')?.addEventListener('click', () => {
      this.store.triggerFlashSale();
    });

    document.getElementById('btn-restock-all')?.addEventListener('click', () => {
      if (this.store.canTakeConsignment()) {
        this.store.takeConsignmentPack();
      } else {
        this.store.restockAllLow();
      }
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
        this.showToast('Klik pembeli dengan gelembung pesanan di depan lapak atau tombol Layani di kanan!', 'info');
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
        this.showToast('Pantau jalan depan lapak — klik kurir Ojol 🛵 / VIP 🌟 begitu muncul!', 'info');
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
          if (this.store.buyoutCart()) this.renderActivePanel(true);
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
          if (this.store.unlockStall(id)) this.renderActivePanel(true);
          break;
        case 'upgrade-stall':
          if (this.store.upgradeStall(id)) this.renderActivePanel(true);
          break;
        case 'buy-plot':
          if (this.store.buyLandPlot(id)) {
            this.scene3d.spawnPlotCelebration(id, '🏗️ KAVLING BERHASIL DIBANGUN!');
            this.renderActivePanel(true);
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
        case 'replay-chapter':
          this.panelDialog.close();
          this.storyUI.playChapter(Number(id) as StoryChapter, true);
          break;
        case 'hire-partner':
          if (this.store.hirePartner(id)) this.renderActivePanel(true);
          break;
        case 'buy-facility':
          if (this.store.buyFacility(id)) this.renderActivePanel(true);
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
        case 'resolve-event':
          this.store.resolveDramaEvent(id, Number(target.dataset.choice || 0));
          this.renderActivePanel(true);
          break;
        case 'apply-theme':
          this.store.buyOrApplyTheme(id);
          this.renderActivePanel(true);
          break;
        case 'buy-decor':
          this.store.buyDecorFeature(id as 'cat' | 'lights' | 'neon');
          this.renderActivePanel(true);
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
          this.showToast('💾 Progres kawasan berhasil disimpan!', 'good');
          break;
        case 'toggle-sound':
          this.store.toggleSound();
          this.renderActivePanel(true);
          break;
        case 'reset-game':
          if (window.confirm('Yakin ulang dari awal (Bab 0 — Rp 0 di Gerobak Pak Harjo)?')) {
            this.panelDialog.close();
            this.store.resetGame();
            this.scene3d.syncWorld(false);
            this.scene3d.resetCamera();
            this.storyUI.playChapter(0, true);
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
      }
    });

    this.panelBody.addEventListener('change', (e) => {
      const target = e.target as HTMLInputElement | HTMLSelectElement;
      if (target.dataset.action === 'price-slider') {
        this.renderActivePanel(true);
      } else if (target.dataset.action === 'assign-partner' && target.dataset.id) {
        this.store.assignPartner(target.dataset.id, target.value || null);
        this.renderActivePanel(true);
      }
    });
  }

  public openPanel(panelId: PanelId, selectedId?: string) {
    if (this.awayDialog.open) return;
    if (this.moreDialog.open) this.moreDialog.close();
    sfx.click();
    this.activePanel = panelId;
    this.selectedId = selectedId;
    this.renderActivePanel(true);
    if (!this.panelDialog.open) {
      this.panelDialog.showModal();
    }
    this.syncActiveNavHighlight();
  }

  public handle3DPick(pick: Interactive3DPick) {
    if (this.awayDialog.open) return;
    if (pick.kind === 'stall') {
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
    } else if (pick.kind === 'npc') {
      if (pick.id === 'bang_tigor' && this.store.getUnresolvedEventsCount() > 0) {
        this.openPanel('events');
      } else {
        this.storyUI.playChapter(this.store.state.storyChapter, true);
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
    const clampedX = Math.min(window.innerWidth - 240, Math.max(16, x + 16));
    const clampedY = Math.min(window.innerHeight - 90, Math.max(80, y - 16));
    this.tooltipEl.style.transform = `translate3d(${clampedX}px, ${clampedY}px, 0)`;
  }

  public showDramaPopup(ev: ActiveDramaEvent) {
    if (this.panelDialog.open || this.eventDialog.open || this.awayDialog.open) {
      this.showToast(`💬 ${ev.emoji} ${ev.title} — Buka menu Drama!`, 'warn');
      return;
    }
    const inner = document.getElementById('event-dialog-inner');
    if (!inner) return;
    inner.innerHTML = `
      <div class="event-popup-head">
        <span class="event-popup-emoji">${ev.emoji}</span>
        <div>
          <span class="mini-badge badge-amber">${escapeHtml(ev.sender)}</span>
          <h1 id="event-title">${escapeHtml(ev.title)}</h1>
        </div>
      </div>
      <p class="event-popup-body">${escapeHtml(ev.body)}</p>
      <div class="choice-list">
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
      <button type="button" class="btn btn-xs event-later" data-popup-later="1">Tunda ke Kotak Drama</button>
    `;

    inner.querySelectorAll<HTMLButtonElement>('[data-popup-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.resolveDramaEvent(ev.uid, Number(btn.dataset.popupChoice || 0));
        this.eventDialog.close();
      });
    });
    inner.querySelector('[data-popup-later]')?.addEventListener('click', () => {
      sfx.click();
      this.eventDialog.close();
    });

    this.eventDialog.showModal();
  }

  public updateFps(fps: number) {
    this.setText('hud-fps', `${fps} FPS`);
  }

  public setTicker(msg: string) {
    const el = document.getElementById('hud-ticker');
    if (el) el.innerHTML = `<span>${escapeHtml(msg)}</span>`;
  }

  public showToast(message: string, tone: 'info' | 'good' | 'warn' | 'bad' = 'info') {
    // modern-web-guidance: suppress background toasts while a modal dialog is open
    if (this.eventDialog.open || this.awayDialog.open || this.moreDialog.open) return;

    const toast = document.createElement('div');
    toast.className = `toast-item tone-${tone}`;
    toast.setAttribute('popover', 'manual');
    toast.innerHTML = `
      <span class="toast-msg">${escapeHtml(message)}</span>
      <button type="button" class="toast-close" aria-label="Tutup notifikasi">✕</button>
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

    while (this.toastRegion.children.length > 3) {
      this.toastRegion.firstElementChild?.remove();
    }
    Array.from(this.toastRegion.children).forEach((el, idx, arr) => {
      (el as HTMLElement).style.setProperty('--toast-index', String(arr.length - 1 - idx));
    });

    window.setTimeout(() => {
      if (toast.isConnected && !toast.contains(document.activeElement)) {
        dismiss();
      }
    }, 3600);
  }

  private syncActiveNavHighlight() {
    document.querySelectorAll<HTMLButtonElement>('[data-panel]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.panel === this.activePanel ? 'true' : 'false');
    });
  }

  public syncHud() {
    const s = this.store.state;

    this.setText('hud-biz-name', s.businessName);
    this.setText('hud-biz-title', s.ownerTitle);
    this.setText('hud-level', `Lv ${s.level}`);
    const xpFill = document.getElementById('hud-xp-fill');
    if (xpFill) xpFill.style.width = `${Math.min(100, Math.round((s.xp / Math.max(1, s.xpToNext)) * 100))}%`;

    this.setText('hud-date', `Bulan ${s.month}, Hari ${s.day}`);
    this.setText('hud-clock', formatHour(s.hour));
    this.setText('hud-weather-icon', WEATHER_ICON[s.weather]);
    this.setText('hud-rep', String(Math.round(s.reputation)));

    this.setText('hud-cash', formatRp(s.cash, true));
    this.setText('hud-assets', formatRp(this.store.getTotalAssets(), true));
    this.setText('hud-netflow', `🧾 Omzet ${formatRp(s.todaySalesRevenue, true)}`);
    this.setText('hud-combo', `x${this.store.getComboMultiplier().toFixed(1)}`);

    const soundBtn = document.getElementById('btn-sound');
    if (soundBtn) soundBtn.textContent = s.soundEnabled ? '🔊' : '🔇';

    // Progressive Disclosure on Bottom Dock & Mobile More Sheet based on Story Chapter!
    document.querySelectorAll<HTMLButtonElement>('.dock-btn[data-min-chapter], .more-nav-item[data-min-chapter]').forEach((btn) => {
      const req = Number(btn.dataset.minChapter || 0);
      btn.hidden = s.storyChapter < req;
    });

    // Flash sale pill
    const flashBtn = document.getElementById('btn-flash-sale');
    const flashLabel = document.getElementById('flash-sale-label');
    let flashText = 'Promo Ramai 2x';
    if (flashBtn && flashLabel) {
      if (s.flashSaleTimer > 0) {
        flashText = `PROMO 2x! ${Math.ceil(s.flashSaleTimer)}d`;
        flashLabel.textContent = flashText;
        flashBtn.classList.add('is-live');
      } else if (s.flashSaleCooldown > 0) {
        flashText = `Promo (${Math.ceil(s.flashSaleCooldown)}d)`;
        flashLabel.textContent = flashText;
        flashBtn.classList.remove('is-live');
      } else {
        flashLabel.textContent = flashText;
        flashBtn.classList.remove('is-live');
      }
    }
    this.setText('mobile-more-flash-label', flashText);

    const lowCount = this.store.getLowStockProducts().length;
    const restockText = this.store.canTakeConsignment()
      ? 'Ambil Titipan Agen'
      : lowCount > 0
        ? `Kulakan (${lowCount} Tipis!)`
        : 'Kulakan Cepat';
    this.setText('restock-all-label', restockText);
    this.setText('mobile-more-restock-label', restockText);
    this.setText('mobile-more-sound-label', s.soundEnabled ? '🔊 Suara: Aktif' : '🔇 Suara: Mati');

    const unresolvedEvents = this.store.getUnresolvedEventsCount();
    const partnerHint = s.storyChapter >= 2 && s.hiredPartners.length === 0 ? 1 : 0;
    this.setBadge('badge-lowstock', lowCount);
    this.setBadge('badge-missions', this.store.getClaimableMissionsCount());
    this.setBadge('badge-events', unresolvedEvents);
    this.setBadge('badge-more-events', unresolvedEvents);
    this.setBadge('hud-notif-badge', unresolvedEvents);
    this.setBadge('badge-partners', partnerHint);
    this.setBadge('badge-more-partners', partnerHint);
    this.setBadge('badge-mobile-more', unresolvedEvents + partnerHint);

    this.syncQueueStrip();
    this.updateQuestGuide();

    if (this.panelDialog.open && this.activePanel) {
      const now = performance.now();
      const focusedTag = document.activeElement?.tagName;
      const editingInput = focusedTag === 'INPUT' || focusedTag === 'SELECT';
      const autoRefresh: PanelId[] = ['invest', 'finance', 'leaderboard', 'pos', 'info', 'missions'];
      if (!editingInput && autoRefresh.includes(this.activePanel) && now - this.lastPanelRenderAt > 1200) {
        this.renderActivePanel(false);
      }
    }
  }

  private syncQueueStrip() {
    const s = this.store.state;
    const orders = s.activeOrders;
    this.setText('queue-count-pill', `${orders.length} antre`);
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
      this.queueListEl.innerHTML = `<div class="queue-empty">${
        hasAnyStock
          ? 'Menunggu pelanggan berikutnya berjalan ke lapak…'
          : 'Stok dagangan habis! Kulakan atau ambil Titipan Agen agar pembeli kembali antre.'
      }</div>`;
    } else {
      this.queueListEl.innerHTML = orders
        .map((o) => {
          const isServing = o.status === 'serving';
          const patPct = Math.max(0, Math.min(100, Math.round((o.patienceLeft / Math.max(1, o.maxPatience)) * 100)));
          const fillPct = isServing ? Math.round(o.serveProgress * 100) : patPct;
          const isUrgent = !isServing && patPct < 30;
          return `
            <div class="queue-card ${isServing ? 'is-serving' : isUrgent ? 'is-urgent' : ''}">
              <div class="queue-card-row">
                <div class="queue-card-info">
                  <strong>${o.emoji} ${escapeHtml(o.customerName)} (${o.qty}x)</strong>
                  <small>${escapeHtml(o.productName)} • ${formatRp(o.qty * o.unitPrice, true)}</small>
                </div>
                <button
                  type="button"
                  class="btn ${isServing ? '' : 'btn-primary'} btn-xs"
                  data-serve-order="${o.id}"
                  ${isServing ? 'disabled' : ''}
                >${isServing ? 'Racik…' : 'Layani'}</button>
              </div>
              <div class="queue-patience-track">
                <div class="queue-patience-fill" style="width:${fillPct}%"></div>
              </div>
            </div>
          `;
        })
        .join('');
    }

    if (canConsign) {
      this.queueConsignEl.innerHTML = `
        <div class="queue-consign-box">
          <strong>🤝 Stok Habis &amp; Kas Rp 0?</strong>
          <span>Ambil Titipan Agen (+3 Es Teh &amp; +2 Gorengan) lalu jual aktif untuk dapat laba!</span>
          <button type="button" class="btn btn-amber btn-xs" data-quick-consign="take">Ambil Titipan (+5 Stok)</button>
        </div>
      `;
    } else if (!hasAnyStock) {
      this.queueConsignEl.innerHTML = `
        <div class="queue-consign-box">
          <strong>📦 Stok Etalase Habis!</strong>
          <button type="button" class="btn btn-primary btn-xs" data-quick-consign="grosir">Kulakan di Grosir</button>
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
    const chDef = STORY_CHAPTERS[s.storyChapter] ?? STORY_CHAPTERS[0];
    this.setText('quest-chapter-pill', chDef.badge);
    this.setText('quest-chapter-title', chDef.title);

    const totalClaimed = s.claimedMissions.length;
    const arcPct = Math.max(6, Math.min(100, Math.round((totalClaimed / MISSIONS.length) * 100)));
    const arcFill = document.getElementById('quest-arc-fill');
    if (arcFill) arcFill.style.width = `${arcPct}%`;

    const readyMissions = this.store.getClaimableMissions();
    const claimable = readyMissions.length;
    const unresolved = this.store.getUnresolvedEventsCount();
    const nextCard = document.querySelector('.quest-next-card');
    const ctaBtn = document.getElementById('btn-quest-cta');
    const fillEl = document.getElementById('quest-next-fill');

    let urgent = false;
    let kicker = 'Misi Aktif';
    let title = '';
    let desc = '';
    let stat = '';
    let pct = 0;
    let ctaLabel = 'Buka Jurnal';

    if (claimable > 0) {
      const totalCash = readyMissions.reduce((acc, m) => acc + m.rewardCash, 0);
      const totalXp = readyMissions.reduce((acc, m) => acc + m.rewardXp, 0);
      urgent = true;
      kicker = 'Hadiah Misi Siap!';
      title = claimable > 1 ? `${claimable} Misi selesai — Siap Diklaim!` : '1 Misi selesai — Klaim Hadiah';
      desc = `Total +${formatRp(totalCash, true)} & +${totalXp} XP siap masuk kasmu.`;
      stat = `${claimable} SIAP`;
      pct = 100;
      ctaLabel = claimable > 1 ? `Klaim Semua (${claimable})` : 'Klaim Hadiah';
      this.questCtaFocus = 'claim';
    } else if (this.store.canTakeConsignment()) {
      urgent = true;
      kicker = 'Stok Habis!';
      title = 'Ambil Titipan Agen (Konsinyasi)';
      desc = 'Ambil 5 porsi titipan lalu jual secara aktif agar kas terus berputar.';
      stat = '0 stok';
      pct = 100;
      ctaLabel = 'Ambil Titipan';
      this.questCtaFocus = 'consign';
    } else if (unresolved > 0) {
      urgent = true;
      kicker = 'Drama Warga!';
      title = `${unresolved} peristiwa menunggu keputusanmu`;
      desc = 'Tentukan sikapmu untuk menjaga reputasi & arus pembeli.';
      stat = `${unresolved} pesan`;
      pct = 100;
      ctaLabel = 'Tangani Drama';
      this.questCtaFocus = 'drama';
    } else {
      const nextMission = MISSIONS.find(
        (m) => m.chapter <= s.storyChapter && !s.claimedMissions.includes(m.id),
      );
      if (nextMission) {
        const val = this.store.getMissionProgress(nextMission.metric);
        pct = Math.min(100, Math.round((val / nextMission.target) * 100));
        kicker = `Target ${nextMission.emoji}`;
        title = nextMission.title;
        desc = nextMission.storyHint;
        stat = `${Math.min(Math.round(val), nextMission.target).toLocaleString('id-ID')} / ${nextMission.target.toLocaleString('id-ID')}`;
        ctaLabel = nextMission.ctaLabel;
        this.questCtaFocus = nextMission.focusKind;
      } else {
        kicker = 'Legenda Kalibaru';
        title = 'Semua 18 Misi Tuntas!';
        desc = 'Kuasai seluruh distrik dan pertahankan peringkat #1!';
        stat = '18 / 18';
        pct = 100;
        ctaLabel = 'Lihat Peringkat';
        this.questCtaFocus = 'leaderboard';
      }
    }

    nextCard?.classList.toggle('is-urgent', urgent);
    this.setText('quest-next-kicker', kicker);
    this.setText('quest-next-title', title);
    this.setText('quest-next-desc', desc);
    this.setText('quest-next-stat', stat);
    this.setText('mobile-quest-label', `Bab ${s.storyChapter} • ${stat}`);
    document.getElementById('btn-mobile-quest')?.classList.toggle('is-urgent', urgent);
    if (fillEl) fillEl.style.width = `${pct}%`;
    if (ctaBtn) ctaBtn.textContent = ctaLabel;
  }

  private setText(id: string, value: string) {
    const el = document.getElementById(id);
    if (el && el.textContent !== value) el.textContent = value;
  }

  private setBadge(id: string, count: number) {
    const el = document.getElementById(id);
    if (!el) return;
    if (count > 0) {
      el.hidden = false;
      el.textContent = count > 9 ? '9+' : String(count);
    } else {
      el.hidden = true;
    }
  }
}
