import { bgm, sfx } from '../../game/audio';
import type { GraphicsQuality } from '../../game/types';
import { escapeHtml, formatHour, formatRp } from '../../ui/format';
import {
  getSitubondoTimePhase,
  SITUBONDO_BUILDINGS,
  SITUBONDO_CHAPTERS,
  SITUBONDO_PROJECTS,
} from './catalog';
import type { SitubondoScene3D } from './SitubondoScene3D';
import { SITUBONDO_CAMERA_PRESETS } from './SitubondoSpatial';
import type { SitubondoStore } from './store';
import type {
  SitubondoBuildingId,
  SitubondoChapter,
  SitubondoPick,
  SitubondoProjectId,
  SitubondoZoneId,
} from './types';

type SitubondoPanelId = 'revitalisasi' | 'bangunan' | 'kebijakan' | 'cerita' | 'detail-gedung' | 'pengaturan';

const ZONE_TABS: { id: 'all' | SitubondoZoneId; label: string }[] = [
  { id: 'all', label: 'Semua (22)' },
  { id: 'inti', label: 'Inti Alun-Alun' },
  { id: 'barat', label: 'Barat · Masjid' },
  { id: 'kanal', label: 'Barat Kanal' },
  { id: 'selatan', label: 'Selatan · Pendopo' },
  { id: 'timur', label: 'Timur · Rutan/Stasiun' },
  { id: 'utara', label: 'Utara · Pantura' },
];

function bindDialogLightDismiss(dialog: HTMLDialogElement) {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const inside =
      rect.top <= event.clientY &&
      event.clientY <= rect.top + rect.height &&
      rect.left <= event.clientX &&
      event.clientX <= rect.left + rect.width;
    if (!inside) dialog.close();
  });
}

/**
 * Dedicated HUD, 22-Building Interactive Audit Directory, Revitalization Panel,
 * Civic Policy Decisions & 5-Chapter Story UI for Map 2: Alun-Alun Situbondo.
 */
export class SitubondoHudController {
  private root: HTMLDivElement;
  private dialog: HTMLDialogElement;
  private dialogTitle: HTMLElement;
  private dialogSub: HTMLElement;
  private dialogIcon: HTMLElement;
  private dialogBody: HTMLDivElement;
  private toastRegion: HTMLDivElement;
  private tooltipEl: HTMLDivElement;

  private store: SitubondoStore;
  private scene3d: SitubondoScene3D;
  private onOpenMapSwitcher: () => void;

  private activePanel: SitubondoPanelId | null = null;
  private selectedBuildingId: SitubondoBuildingId = 'B01';
  private zoneFilter: 'all' | SitubondoZoneId = 'all';
  private activeChapter: SitubondoChapter | null = null;
  private storyLineIdx = 0;
  private lastFastSyncAt = 0;

  constructor(
    root: HTMLDivElement,
    dialog: HTMLDialogElement,
    store: SitubondoStore,
    scene3d: SitubondoScene3D,
    onOpenMapSwitcher: () => void,
  ) {
    this.root = root;
    this.dialog = dialog;
    this.store = store;
    this.scene3d = scene3d;
    this.onOpenMapSwitcher = onOpenMapSwitcher;

    this.dialogTitle = document.getElementById('stb-dialog-title') as HTMLElement;
    this.dialogSub = document.getElementById('stb-dialog-subtitle') as HTMLElement;
    this.dialogIcon = document.getElementById('stb-dialog-icon') as HTMLElement;
    this.dialogBody = document.getElementById('stb-dialog-body') as HTMLDivElement;
    this.toastRegion = document.getElementById('toast-region') as HTMLDivElement;
    this.tooltipEl = document.getElementById('hover-tooltip') as HTMLDivElement;

    this.renderShell();
    bindDialogLightDismiss(this.dialog);
    this.bindEvents();
    this.syncHud();
  }

  private renderShell() {
    this.root.innerHTML = `
      <header class="hud-top">
        <div class="topbar stb-topbar">
          <button type="button" id="stb-btn-map-badge" class="signboard stb-signboard" aria-label="Ganti peta kota">
            <span class="signboard-row">
              <span class="signboard-name">🏛️ Alun-Alun Situbondo</span>
              <span id="stb-chapter-badge" class="signboard-lv">Bab 0</span>
            </span>
            <span class="stb-sub-tag">Kota Santri · Jalur Pantura</span>
          </button>

          <div class="topbar-metrics stb-metrics">
            <button type="button" id="stb-chip-kas" class="hud-money-btn" title="Kas Koperasi Alun-Alun" aria-label="Kas koperasi">
              <span class="vital-icon" aria-hidden="true">💰</span>
              <span id="stb-kas" class="money-main">Rp 1,50 jt</span>
            </button>
            <div class="chip-pill stb-pill-pantura" title="Indeks Keramaian & Wisatawan Pantura">
              <span aria-hidden="true">🚌</span>
              <span id="stb-keramaian">28</span>
            </div>
            <div class="chip-pill stb-pill-harmoni" title="Indeks Harmoni Kota Santri">
              <span aria-hidden="true">🕌</span>
              <span id="stb-harmoni">52</span>
            </div>
            <div class="day-clock" title="Ritme Waktu Alun-Alun Situbondo">
              <span id="stb-phase-icon" aria-hidden="true">🌅</span>
              <span id="stb-day" class="hud-date">H1</span>
              <span class="clock-sep" aria-hidden="true">·</span>
              <span id="stb-clock" class="day-clock-time">08:30</span>
            </div>
          </div>

          <div class="topbar-right">
            <button type="button" id="stb-btn-switch-map" class="map-switch-pill" title="Pindah Peta Kota">
              🗺️ <span class="hide-mobile">Peta</span>
            </button>
            <button type="button" id="stb-btn-music" class="icon-pill is-on" title="Musik Latar" aria-label="Toggle musik latar">🎵</button>
            <button type="button" id="stb-btn-policies-top" class="icon-pill bell-btn" title="Surat & Kebijakan Daerah" aria-label="Kebijakan daerah">
              📜<span id="stb-policy-badge" class="pill-badge" hidden>0</span>
            </button>
            <button type="button" id="stb-btn-settings" class="icon-pill" title="Pengaturan Situbondo" aria-label="Pengaturan">⚙️</button>
          </div>
        </div>

        <div class="stb-camera-strip" role="toolbar" aria-label="Sudut pandang kawasan Situbondo">
          <button type="button" class="stb-cam-pill" data-stb-preset="overview">🗺️ Penuh</button>
          <button type="button" class="stb-cam-pill" data-stb-preset="north">🦅 Pantura</button>
          <button type="button" class="stb-cam-pill" data-stb-preset="masjid">🕌 Masjid Al-Abror</button>
          <button type="button" class="stb-cam-pill" data-stb-preset="pendopo">🏯 Pendopo</button>
          <button type="button" class="stb-cam-pill" data-stb-preset="rutan">🏛️ Rutan IIB</button>
          <button type="button" class="stb-cam-pill" data-stb-preset="stasiun">🚂 Ex-Stasiun</button>
          <button type="button" class="stb-cam-pill" data-stb-preset="bundaran">⭕ Bundaran</button>
        </div>
      </header>

      <div class="hud-mid">
        <aside class="quest-guide stb-quest-card" aria-label="Target Revitalisasi Situbondo">
          <div class="quest-head">
            <div class="quest-chapter-meta">
              <span id="stb-quest-pill" class="quest-chapter-pill">Bab 0</span>
              <strong id="stb-quest-title" class="quest-chapter-title">Kota Lintasan</strong>
            </div>
            <span id="stb-audit-counter" class="mini-badge badge-emerald">0/22</span>
          </div>
          <div class="quest-body">
            <div class="quest-next-card">
              <div class="quest-top-row">
                <span id="stb-phase-label" class="quest-kicker">🌅 Pagi Cerah</span>
                <span id="stb-quest-stat" class="quest-mini-stat">0 / 6</span>
              </div>
              <div class="quest-mini-bar">
                <span id="stb-quest-fill" class="quest-mini-fill" style="width: 0%"></span>
              </div>
              <p id="stb-quest-desc" class="stb-quest-desc"></p>
              <div class="stb-quest-actions">
                <button type="button" id="stb-btn-focus-target" class="btn btn-primary btn-xs">🎯 Lihat Lokasi</button>
                <button type="button" id="stb-btn-festival" class="btn btn-xs stb-fest-btn">🏮 Festival</button>
              </div>
            </div>
          </div>
        </aside>

        <aside id="stb-convoy-stack" class="stb-convoy-stack" aria-label="Rombongan Pantura Melintas"></aside>
      </div>

      <div class="hud-bottom">
        <section id="stb-story-overlay" class="cutscene-overlay" aria-label="Dialog Cerita Situbondo" hidden>
          <div class="cutscene-head">
            <div id="stb-story-avatar" class="cutscene-avatar" aria-hidden="true">🧢</div>
            <div class="cutscene-meta">
              <div class="cutscene-title-row">
                <strong id="stb-story-speaker" class="cutscene-speaker">Cak Fajar</strong>
                <span id="stb-story-badge" class="cutscene-badge">Bab 0 / 4</span>
              </div>
              <span id="stb-story-role" class="cutscene-role"></span>
            </div>
            <button type="button" id="stb-story-close" class="cutscene-close-btn" aria-label="Tutup cerita">✕</button>
          </div>
          <p id="stb-story-text" class="cutscene-text"></p>
          <div class="cutscene-footer">
            <span id="stb-story-step" class="cutscene-step">1 / 2</span>
            <button type="button" id="stb-story-next" class="btn btn-primary btn-xs">Lanjut ▸</button>
          </div>
        </section>

        <nav class="dock" aria-label="Navigasi Alun-Alun Situbondo">
          <button type="button" class="dock-btn dock-btn-primary" data-stb-panel="revitalisasi">
            <span class="dock-icon" aria-hidden="true">🏗️</span>
            <span class="dock-label">Revitalisasi</span>
          </button>
          <button type="button" class="dock-btn" data-stb-panel="bangunan">
            <span class="dock-icon" aria-hidden="true">🏛️</span>
            <span class="dock-label">22 Gedung</span>
          </button>
          <button type="button" class="dock-btn" data-stb-panel="kebijakan">
            <span class="dock-icon" aria-hidden="true">📜</span>
            <span class="dock-label">Kebijakan</span>
            <span id="stb-dock-pol-badge" class="dock-badge" hidden>0</span>
          </button>
          <button type="button" class="dock-btn" data-stb-panel="cerita">
            <span class="dock-icon" aria-hidden="true">📖</span>
            <span class="dock-label">Cerita</span>
          </button>
          <button type="button" id="stb-dock-map" class="dock-btn dock-btn-more">
            <span class="dock-icon" aria-hidden="true">🗺️</span>
            <span class="dock-label">Ganti Peta</span>
          </button>
        </nav>
      </div>
    `;
  }

  private onRootClick = (e: Event) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    const camBtn = target.closest<HTMLElement>('[data-stb-preset]');
    if (camBtn) {
      sfx.click();
      const preset = camBtn.dataset.stbPreset as keyof typeof SITUBONDO_CAMERA_PRESETS;
      this.scene3d.focusPreset(preset);
      return;
    }

    const panelBtn = target.closest<HTMLElement>('[data-stb-panel]');
    if (panelBtn) {
      sfx.click();
      this.openPanel(panelBtn.dataset.stbPanel as SitubondoPanelId);
      return;
    }

    const convoyBtn = target.closest<HTMLElement>('[data-stb-convoy]');
    if (convoyBtn) {
      const id = convoyBtn.dataset.stbConvoy;
      if (id) this.store.welcomeConvoy(id);
      return;
    }

    if (target.closest('#stb-btn-switch-map') || target.closest('#stb-dock-map') || target.closest('#stb-btn-map-badge')) {
      sfx.click();
      this.onOpenMapSwitcher();
      return;
    }

    if (target.closest('#stb-chip-kas')) {
      sfx.click();
      this.openPanel('revitalisasi');
      return;
    }

    if (target.closest('#stb-btn-policies-top')) {
      sfx.click();
      this.openPanel('kebijakan');
      return;
    }

    if (target.closest('#stb-btn-settings')) {
      sfx.click();
      this.openPanel('pengaturan');
      return;
    }

    if (target.closest('#stb-btn-music')) {
      const next = bgm.toggle();
      const btn = this.root.querySelector('#stb-btn-music');
      btn?.classList.toggle('is-on', next);
      return;
    }

    if (target.closest('#stb-btn-focus-target')) {
      sfx.click();
      const obj = this.store.getCurrentObjective();
      this.scene3d.focusBuilding(obj.focusBuildingId);
      this.showToast(`🎯 Menyorot ${obj.focusBuildingId} — ${obj.actionHint}`, 'info');
      return;
    }

    if (target.closest('#stb-btn-festival')) {
      this.store.triggerFestival();
      return;
    }

    if (target.closest('#stb-story-next')) {
      sfx.click();
      this.advanceStory();
      return;
    }

    if (target.closest('#stb-story-close')) {
      sfx.click();
      this.closeStory();
    }
  };

  private onDialogClick = (e: Event) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    const zoneBtn = target.closest<HTMLElement>('[data-stb-zone]');
    if (zoneBtn) {
      sfx.click();
      this.zoneFilter = (zoneBtn.dataset.stbZone ?? 'all') as 'all' | SitubondoZoneId;
      this.renderActivePanel();
      return;
    }

    const focusBtn = target.closest<HTMLElement>('[data-stb-focus-bldg]');
    if (focusBtn) {
      sfx.click();
      const bid = focusBtn.dataset.stbFocusBldg as SitubondoBuildingId;
      this.selectedBuildingId = bid;
      this.store.inspectBuilding(bid);
      this.scene3d.focusBuilding(bid);
      this.dialog.close();
      return;
    }

    const inspectBtn = target.closest<HTMLElement>('[data-stb-inspect-bldg]');
    if (inspectBtn) {
      sfx.click();
      const bid = inspectBtn.dataset.stbInspectBldg as SitubondoBuildingId;
      this.selectedBuildingId = bid;
      this.store.inspectBuilding(bid);
      this.scene3d.focusBuilding(bid);
      this.openPanel('detail-gedung');
      return;
    }

    const upgBtn = target.closest<HTMLElement>('[data-stb-upgrade]');
    if (upgBtn) {
      const pid = upgBtn.dataset.stbUpgrade as SitubondoProjectId;
      if (this.store.upgradeProject(pid)) {
        const proj = SITUBONDO_PROJECTS.find((p) => p.id === pid);
        if (proj) this.scene3d.focusBuilding(proj.buildingId);
        this.renderActivePanel();
      }
      return;
    }

    const polBtn = target.closest<HTMLElement>('[data-stb-pol-uid]');
    if (polBtn) {
      const uid = polBtn.dataset.stbPolUid!;
      const idx = Number(polBtn.dataset.stbPolIdx ?? 0);
      if (this.store.resolvePolicy(uid, idx)) {
        this.renderActivePanel();
      }
      return;
    }

    const playChBtn = target.closest<HTMLElement>('[data-stb-play-chapter]');
    if (playChBtn) {
      const ch = Number(playChBtn.dataset.stbPlayChapter ?? 0) as SitubondoChapter;
      this.dialog.close();
      this.playChapter(ch, true);
      return;
    }

    const qualBtn = target.closest<HTMLElement>('[data-stb-quality]');
    if (qualBtn) {
      const q = qualBtn.dataset.stbQuality as GraphicsQuality;
      this.store.setGraphicsQuality(q);
      this.scene3d.applyGraphicsQuality(q);
      this.renderActivePanel();
      return;
    }

    if (target.closest('[data-stb-toggle-sound]')) {
      this.store.toggleSound();
      this.renderActivePanel();
      return;
    }

    if (target.closest('[data-stb-reset]')) {
      this.store.resetGame();
      this.dialog.close();
      this.playChapter(0, true);
    }
  };

  private onDialogCloseBtn = () => {
    sfx.click();
    this.dialog.close();
  };

  private onDialogClosed = () => {
    this.activePanel = null;
  };

  private bindEvents() {
    this.root.addEventListener('click', this.onRootClick);
    this.dialogBody.addEventListener('click', this.onDialogClick);
    document.getElementById('stb-dialog-close')?.addEventListener('click', this.onDialogCloseBtn);
    this.dialog.addEventListener('close', this.onDialogClosed);
  }

  public handle3DPick(pick: SitubondoPick) {
    if (pick.kind === 'convoy') {
      const offer = this.store.state.activeConvoys.find((c) => c.id === pick.id) ?? this.store.state.activeConvoys[0];
      if (offer) this.store.welcomeConvoy(offer.id);
      return;
    }
    const bid = pick.id as SitubondoBuildingId;
    this.selectedBuildingId = bid;
    this.store.inspectBuilding(bid);
    this.scene3d.focusBuilding(bid);
    this.openPanel('detail-gedung');
  }

  public handle3DHover(pick: SitubondoPick | null, clientX: number, clientY: number) {
    if (!pick) {
      this.tooltipEl.hidden = true;
      return;
    }
    this.tooltipEl.innerHTML = `<strong>${escapeHtml(pick.label)}</strong>${pick.sublabel ? `<span>${escapeHtml(pick.sublabel)}</span>` : ''}`;
    this.tooltipEl.hidden = false;
    const x = Math.min(window.innerWidth - 260, clientX + 14);
    const y = Math.max(12, clientY - 48);
    this.tooltipEl.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
  }

  public showToast(msg: string, tone: 'info' | 'good' | 'warn' | 'bad' = 'info') {
    const el = document.createElement('div');
    el.className = `toast is-${tone}`;
    el.textContent = msg;
    this.toastRegion.appendChild(el);
    window.setTimeout(() => {
      el.classList.add('is-leaving');
      window.setTimeout(() => el.remove(), 260);
    }, 3400);
  }

  public playChapter(chapter: SitubondoChapter, force = false) {
    if (!force && this.store.state.seenChapters.includes(chapter)) return;
    const def = SITUBONDO_CHAPTERS.find((c) => c.chapter === chapter);
    if (!def || def.dialogues.length === 0) return;
    this.activeChapter = chapter;
    this.storyLineIdx = 0;
    this.scene3d.focusBuilding(def.focusBuildingId);
    this.renderStoryLine();
    const overlay = this.root.querySelector<HTMLElement>('#stb-story-overlay');
    if (overlay) overlay.hidden = false;
  }

  private renderStoryLine() {
    if (this.activeChapter === null) return;
    const def = SITUBONDO_CHAPTERS.find((c) => c.chapter === this.activeChapter);
    if (!def) return;
    const line = def.dialogues[this.storyLineIdx];
    if (!line) {
      this.closeStory();
      return;
    }
    const set = (sel: string, text: string) => {
      const el = this.root.querySelector(sel);
      if (el) el.textContent = text;
    };
    set('#stb-story-avatar', line.emoji);
    set('#stb-story-speaker', line.speaker);
    set('#stb-story-badge', def.badge);
    set('#stb-story-role', line.role);
    set('#stb-story-text', line.text);
    set('#stb-story-step', `${this.storyLineIdx + 1} / ${def.dialogues.length}`);
    set('#stb-story-next', this.storyLineIdx >= def.dialogues.length - 1 ? 'Siap! 🚀' : 'Lanjut ▸');
  }

  private advanceStory() {
    if (this.activeChapter === null) return;
    const def = SITUBONDO_CHAPTERS.find((c) => c.chapter === this.activeChapter);
    if (!def) return;
    this.storyLineIdx += 1;
    if (this.storyLineIdx >= def.dialogues.length) this.closeStory();
    else this.renderStoryLine();
  }

  private closeStory() {
    if (this.activeChapter !== null) {
      this.store.markChapterSeen(this.activeChapter);
    }
    this.activeChapter = null;
    const overlay = this.root.querySelector<HTMLElement>('#stb-story-overlay');
    if (overlay) overlay.hidden = true;
  }

  public openPanel(panel: SitubondoPanelId) {
    this.activePanel = panel;
    this.renderActivePanel();
    if (!this.dialog.open) this.dialog.showModal();
  }

  private renderActivePanel() {
    if (!this.activePanel) return;
    const s = this.store.state;

    if (this.activePanel === 'revitalisasi') {
      this.dialogIcon.textContent = '🏗️';
      this.dialogTitle.textContent = 'Revitalisasi Alun-Alun Situbondo';
      this.dialogSub.textContent = `Estimasi pemasukan koperasi: ${formatRp(this.store.getEstimatedDailyIncome(), true)}/hari`;
      this.dialogBody.innerHTML = `<div class="stb-card-list">${SITUBONDO_PROJECTS.map((p) => {
        const lv = s.projects[p.id] ?? 0;
        const locked = s.storyChapter < p.minChapter;
        const maxed = lv >= p.maxLevel;
        const cost = this.store.getProjectCost(p.id);
        const canAfford = s.kasKoperasi >= cost;
        const nextVisual = maxed ? 'Revitalisasi Maksimal!' : p.visualUpgrades[lv];
        return `
          <article class="stb-card ${lv > 0 ? 'is-active' : ''}">
            <div class="stb-card-head">
              <div>
                <strong>${p.emoji} ${escapeHtml(p.name)}</strong>
                <div class="stb-card-meta">Lokasi: ${p.buildingId} · Lv ${lv}/${p.maxLevel} · +${formatRp(p.dailyIncomeBase, true)}/hari</div>
              </div>
              <button type="button" class="btn btn-xs" data-stb-focus-bldg="${p.buildingId}">📍 Cek 3D</button>
            </div>
            <p class="stb-card-desc">${escapeHtml(p.description)}</p>
            <div class="stb-card-foot">
              <span class="stb-pill-mini">✨ ${escapeHtml(nextVisual)}</span>
              ${
                maxed
                  ? `<span class="mini-badge badge-emerald">✓ Tuntas</span>`
                  : locked
                    ? `<span class="mini-badge">🔒 Bab ${p.minChapter}</span>`
                    : `<button type="button" class="btn btn-primary btn-xs" data-stb-upgrade="${p.id}" ${canAfford ? '' : 'disabled'}>${lv === 0 ? 'Bangun' : 'Naik Lv'} · ${formatRp(cost, true)}</button>`
              }
            </div>
          </article>
        `;
      }).join('')}</div>`;
      return;
    }

    if (this.activePanel === 'bangunan') {
      this.dialogIcon.textContent = '🏛️';
      this.dialogTitle.textContent = `Audit 22 Bangunan Alun-Alun Situbondo`;
      this.dialogSub.textContent = `Teraudit lapangan: ${s.inspectedBuildings.length} / ${SITUBONDO_BUILDINGS.length} bangunan (berbasis REA Google Maps)`;
      const filtered =
        this.zoneFilter === 'all'
          ? SITUBONDO_BUILDINGS
          : SITUBONDO_BUILDINGS.filter((b) => b.zone === this.zoneFilter);

      this.dialogBody.innerHTML = `
        <div class="stb-filter-row">
          ${ZONE_TABS.map(
            (z) => `<button type="button" class="stb-filter-pill ${this.zoneFilter === z.id ? 'is-active' : ''}" data-stb-zone="${z.id}">${z.label}</button>`,
          ).join('')}
        </div>
        <div class="stb-bldg-grid">
          ${filtered
            .map((b) => {
              const audited = s.inspectedBuildings.includes(b.id);
              const projLv = b.linkedProjectId ? s.projects[b.linkedProjectId] ?? 0 : null;
              return `
                <article class="stb-bldg-item ${audited ? 'is-audited' : ''}">
                  <div class="stb-bldg-top">
                    <span class="stb-bldg-code">${b.id}</span>
                    <strong>${b.emoji} ${escapeHtml(b.shortName)}</strong>
                    ${audited ? '<span class="mini-badge badge-emerald">✓</span>' : ''}
                  </div>
                  <small class="stb-bldg-road">${escapeHtml(b.roadRef)}</small>
                  <p class="stb-bldg-obs">${escapeHtml(b.reaObservation)}</p>
                  <div class="stb-card-foot">
                    ${projLv !== null ? `<span class="stb-pill-mini">🏗️ Lv ${projLv}/3</span>` : `<span class="stb-pill-mini">${b.category}</span>`}
                    <div class="stb-btn-group">
                      <button type="button" class="btn btn-xs" data-stb-focus-bldg="${b.id}">🎥 Sorot</button>
                      <button type="button" class="btn btn-primary btn-xs" data-stb-inspect-bldg="${b.id}">Detail</button>
                    </div>
                  </div>
                </article>
              `;
            })
            .join('')}
        </div>
      `;
      return;
    }

    if (this.activePanel === 'detail-gedung') {
      const b = SITUBONDO_BUILDINGS.find((x) => x.id === this.selectedBuildingId) ?? SITUBONDO_BUILDINGS[0];
      const linkedProj = b.linkedProjectId ? SITUBONDO_PROJECTS.find((p) => p.id === b.linkedProjectId) : null;
      const projLv = linkedProj ? s.projects[linkedProj.id] ?? 0 : 0;
      const cost = linkedProj ? this.store.getProjectCost(linkedProj.id) : 0;
      this.dialogIcon.textContent = b.emoji;
      this.dialogTitle.textContent = `${b.id} · ${b.name}`;
      this.dialogSub.textContent = `${b.zoneLabel} · ${b.roadRef}`;
      this.dialogBody.innerHTML = `
        <div class="stb-detail-box">
          <div class="stb-detail-meta">
            <span>📐 Dimensi 3D: ${b.size[0]} × ${b.size[1]} × ${b.size[2]} m</span>
            <span>📍 Koordinat: (${b.position[0]}, ${b.position[2]})</span>
          </div>
          <div class="stb-detail-section">
            <h3>🛰️ Hasil Audit REA Google Maps</h3>
            <p>${escapeHtml(b.reaObservation)}</p>
          </div>
          <div class="stb-detail-section">
            <h3>🧭 Peran di Ekosistem Situbondo</h3>
            <p>${escapeHtml(b.roleSummary)}</p>
          </div>
          ${
            linkedProj
              ? `
            <div class="stb-detail-section stb-linked-proj">
              <h3>🏗️ Proyek Revitalisasi Terhubung (${linkedProj.emoji} Lv ${projLv}/${linkedProj.maxLevel})</h3>
              <p>${escapeHtml(linkedProj.description)}</p>
              <div class="stb-card-foot">
                <span class="stb-pill-mini">Keramaian +${linkedProj.keramaianPerLevel} · Harmoni +${linkedProj.harmoniPerLevel}</span>
                ${
                  projLv >= linkedProj.maxLevel
                    ? `<span class="mini-badge badge-emerald">✓ Revitalisasi Maksimal</span>`
                    : s.storyChapter < linkedProj.minChapter
                      ? `<span class="mini-badge">🔒 Terbuka Bab ${linkedProj.minChapter}</span>`
                      : `<button type="button" class="btn btn-primary btn-xs" data-stb-upgrade="${linkedProj.id}" ${s.kasKoperasi >= cost ? '' : 'disabled'}>${projLv === 0 ? 'Mulai Revitalisasi' : `Upgrade Lv ${projLv + 1}`} · ${formatRp(cost, true)}</button>`
                }
              </div>
            </div>`
              : ''
          }
          <div class="stb-card-foot" style="margin-top: 12px;">
            <button type="button" class="btn btn-xs" data-stb-focus-bldg="${b.id}">🎥 Fokus Kamera 3D</button>
            <button type="button" class="btn btn-xs" data-stb-zone="all" onclick="document.querySelector('[data-stb-panel=bangunan]')?.click()">📋 Semua 22 Gedung</button>
          </div>
        </div>
      `;
      return;
    }

    if (this.activePanel === 'kebijakan') {
      this.dialogIcon.textContent = '📜';
      this.dialogTitle.textContent = 'Kebijakan & Koordinasi Kota Santri';
      this.dialogSub.textContent = 'Keputusan bersama Pendopo, Masjid Al-Abror, SATPOL-PP, Rutan & Bank BRI';
      if (s.policies.length === 0) {
        this.dialogBody.innerHTML = `<p class="stb-empty">Belum ada surat koordinasi masuk. Tetap jalankan revitalisasi dan sambut rombongan Pantura!</p>`;
        return;
      }
      this.dialogBody.innerHTML = `<div class="stb-card-list">${s.policies
        .map(
          (pol) => `
          <article class="stb-card ${pol.resolved ? 'is-resolved' : 'is-pending'}">
            <div class="stb-card-head">
              <div>
                <strong>${pol.emoji} ${escapeHtml(pol.title)}</strong>
                <div class="stb-card-meta">Dari: ${escapeHtml(pol.sender)} (${pol.buildingId}) · Hari ${pol.dayCreated}</div>
              </div>
              <button type="button" class="btn btn-xs" data-stb-focus-bldg="${pol.buildingId}">📍 Lokasi</button>
            </div>
            <p class="stb-card-desc">${escapeHtml(pol.body)}</p>
            ${
              pol.resolved
                ? `<div class="stb-pol-result">✓ ${escapeHtml(pol.resolutionText ?? 'Selesai')}</div>`
                : `<div class="stb-pol-choices">${pol.choices
                    .map(
                      (c, idx) => `
                      <button type="button" class="stb-choice-btn is-${c.tone}" data-stb-pol-uid="${pol.uid}" data-stb-pol-idx="${idx}">
                        <strong>${escapeHtml(c.label)}</strong>
                        <small>${escapeHtml(c.hint)}</small>
                      </button>
                    `,
                    )
                    .join('')}</div>`
            }
          </article>
        `,
        )
        .join('')}</div>`;
      return;
    }

    if (this.activePanel === 'cerita') {
      this.dialogIcon.textContent = '📖';
      this.dialogTitle.textContent = 'Alur Cerita: Revitalisasi Kota Santri';
      this.dialogSub.textContent = `Progres saat ini: Bab ${s.storyChapter} / 4`;
      this.dialogBody.innerHTML = `<div class="stb-card-list">${SITUBONDO_CHAPTERS.map((ch) => {
        const unlocked = ch.chapter <= s.storyChapter;
        return `
          <article class="stb-card ${unlocked ? 'is-active' : ''}">
            <div class="stb-card-head">
              <div>
                <strong>${ch.badge} · ${escapeHtml(ch.title)}</strong>
                <div class="stb-card-meta">${escapeHtml(ch.subtitle)}</div>
              </div>
              ${
                unlocked
                  ? `<button type="button" class="btn btn-primary btn-xs" data-stb-play-chapter="${ch.chapter}">▶ Putar</button>`
                  : `<span class="mini-badge">🔒 Terkunci</span>`
              }
            </div>
            <p class="stb-card-desc">${escapeHtml(ch.objectiveSummary)}</p>
          </article>
        `;
      }).join('')}</div>`;
      return;
    }

    if (this.activePanel === 'pengaturan') {
      this.dialogIcon.textContent = '⚙️';
      this.dialogTitle.textContent = 'Pengaturan Map Alun-Alun Situbondo';
      this.dialogSub.textContent = 'Simpanan Situbondo terpisah penuh dari Distrik Kalibaru';
      this.dialogBody.innerHTML = `
        <div class="stb-card-list">
          <article class="stb-card">
            <strong>Kualitas Grafis 3D</strong>
            <div class="stb-btn-group" style="margin-top:8px;">
              ${(['low', 'balanced', 'ultra'] as GraphicsQuality[])
                .map(
                  (q) => `<button type="button" class="btn btn-xs ${s.graphicsQuality === q ? 'btn-primary' : ''}" data-stb-quality="${q}">${q.toUpperCase()}</button>`,
                )
                .join('')}
            </div>
          </article>
          <article class="stb-card">
            <div class="stb-card-head">
              <strong>Efek Suara</strong>
              <button type="button" class="btn btn-xs" data-stb-toggle-sound>${s.soundEnabled ? '🔊 Aktif' : '🔇 Mati'}</button>
            </div>
          </article>
          <article class="stb-card">
            <div class="stb-card-head">
              <div>
                <strong>Reset Progres Map Situbondo</strong>
                <div class="stb-card-meta">Tidak memengaruhi simpanan Distrik Kalibaru</div>
              </div>
              <button type="button" class="btn btn-xs stb-danger-btn" data-stb-reset>↺ Reset Situbondo</button>
            </div>
          </article>
        </div>
      `;
    }
  }

  public syncFastTick() {
    const now = performance.now();
    if (now - this.lastFastSyncAt < 350) return;
    this.lastFastSyncAt = now;
    const s = this.store.state;
    const phase = getSitubondoTimePhase(s.hour);
    const set = (sel: string, text: string) => {
      const el = this.root.querySelector(sel);
      if (el && el.textContent !== text) el.textContent = text;
    };
    set('#stb-kas', formatRp(s.kasKoperasi, true));
    set('#stb-clock', formatHour(s.hour));
    set('#stb-phase-icon', phase.emoji);
    set('#stb-phase-label', `${phase.emoji} ${phase.label}`);
    const festBtn = this.root.querySelector<HTMLButtonElement>('#stb-btn-festival');
    if (festBtn) {
      if (s.festivalTimer > 0) {
        festBtn.textContent = `🏮 Aktif ${Math.ceil(s.festivalTimer)}d`;
        festBtn.disabled = true;
      } else if (s.festivalCooldown > 0) {
        festBtn.textContent = `⏳ ${Math.ceil(s.festivalCooldown)}d`;
        festBtn.disabled = true;
      } else {
        festBtn.textContent = '🏮 Festival (900rb)';
        festBtn.disabled = s.kasKoperasi < 900_000;
      }
    }
  }

  public syncHud() {
    const s = this.store.state;
    const phase = getSitubondoTimePhase(s.hour);
    const chDef = SITUBONDO_CHAPTERS.find((c) => c.chapter === s.storyChapter) ?? SITUBONDO_CHAPTERS[0];
    const obj = this.store.getCurrentObjective();
    const unresolvedPol = this.store.getUnresolvedPoliciesCount();

    const set = (sel: string, text: string) => {
      const el = this.root.querySelector(sel);
      if (el) el.textContent = text;
    };
    set('#stb-chapter-badge', `Bab ${s.storyChapter}`);
    set('#stb-kas', formatRp(s.kasKoperasi, true));
    set('#stb-keramaian', String(s.keramaianPantura));
    set('#stb-harmoni', String(s.harmoniSantri));
    set('#stb-day', `H${s.day}`);
    set('#stb-clock', formatHour(s.hour));
    set('#stb-phase-icon', phase.emoji);
    set('#stb-phase-label', `${phase.emoji} ${phase.label}`);
    set('#stb-quest-pill', `Bab ${s.storyChapter}`);
    set('#stb-quest-title', chDef.title);
    set('#stb-audit-counter', `🔍 ${s.inspectedBuildings.length}/22`);
    set('#stb-quest-stat', `${obj.current} / ${obj.target}`);
    set('#stb-quest-desc', obj.title);

    const fill = this.root.querySelector<HTMLElement>('#stb-quest-fill');
    if (fill) fill.style.width = `${Math.min(100, Math.round((obj.current / Math.max(1, obj.target)) * 100))}%`;

    for (const sel of ['#stb-policy-badge', '#stb-dock-pol-badge']) {
      const b = this.root.querySelector<HTMLElement>(sel);
      if (b) {
        b.hidden = unresolvedPol === 0;
        b.textContent = String(unresolvedPol);
      }
    }

    // Active Pantura Convoy Welcome Cards
    const convoyStack = this.root.querySelector<HTMLElement>('#stb-convoy-stack');
    if (convoyStack) {
      convoyStack.innerHTML = s.activeConvoys
        .map(
          (c) => `
          <button type="button" class="stb-convoy-card" data-stb-convoy="${c.id}">
            <span class="stb-convoy-emoji">${c.emoji}</span>
            <span class="stb-convoy-body">
              <strong>${escapeHtml(c.label)}</strong>
              <small>${escapeHtml(c.routeLabel)} · +${formatRp(c.rewardKas, true)}</small>
            </span>
            <span class="stb-convoy-cta">Sambut!</span>
          </button>
        `,
        )
        .join('');
    }

    this.syncFastTick();
    if (this.activePanel && this.dialog.open) {
      this.renderActivePanel();
    }
  }

  public dispose() {
    this.root.removeEventListener('click', this.onRootClick);
    this.dialogBody.removeEventListener('click', this.onDialogClick);
    document.getElementById('stb-dialog-close')?.removeEventListener('click', this.onDialogCloseBtn);
    this.dialog.removeEventListener('close', this.onDialogClosed);
    if (this.dialog.open) this.dialog.close();
    this.root.innerHTML = '';
    this.tooltipEl.hidden = true;
  }
}
