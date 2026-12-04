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
  private activePreset: keyof typeof SITUBONDO_CAMERA_PRESETS = 'overview';
  private questCollapsed = false;
  private mobileDrawer: 'none' | 'quest' | 'convoy' | 'camera' = 'none';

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
    const initialPreset = new URLSearchParams(window.location.search).get('qaView') as
      | keyof typeof SITUBONDO_CAMERA_PRESETS
      | null;
    if (initialPreset && initialPreset in SITUBONDO_CAMERA_PRESETS) {
      this.setActiveCameraPreset(initialPreset);
    } else {
      this.setActiveCameraPreset(this.activePreset);
    }
    bindDialogLightDismiss(this.dialog);
    this.bindEvents();
    this.syncHud();
  }

  private renderShell() {
    this.root.innerHTML = `
      <header class="hud-top stb-hud-top pointer-events-none flex min-w-0 flex-col items-center gap-1.5 mobile:gap-[5px]">
        <div class="topbar stb-topbar pointer-events-auto flex w-[min(1040px,100%)] flex-nowrap items-center justify-between gap-x-2.5 gap-y-1.5 rounded-[18px] border-[1.5px] border-[var(--border-strong)] bg-[var(--paper)] px-[9px] py-[5px] shadow-[var(--shadow-soft)] desktop:w-[min(1140px,100%)] desktop:px-3 desktop:py-1.5 tablet:gap-x-[7px] tablet:gap-y-[5px] tablet:px-2 tablet:py-[5px] mobile:flex-wrap mobile:gap-x-1.5 mobile:gap-y-[5px] mobile:rounded-[14px] mobile:px-2 mobile:py-1.5">
          <button type="button" id="stb-btn-map-badge" class="signboard stb-signboard flex min-h-9 shrink-0 cursor-pointer flex-col justify-center gap-0 rounded-[13px] border border-[var(--border)] bg-[var(--surface)] px-[11px] py-[5px] text-[var(--ink)] shadow-[var(--shadow-card)] transition duration-150 hover:-translate-y-px hover:border-[var(--emerald)] tablet:px-[9px] tablet:py-1 mobile:order-1 mobile:px-[9px] mobile:py-1 compact:px-2 compact:py-1" aria-label="Alun-Alun Situbondo — klik untuk ganti peta kota">
            <span class="signboard-row flex items-center gap-1.5">
              <span class="signboard-name stb-name-full font-[var(--font-display)] text-[0.84rem] font-bold whitespace-nowrap text-[var(--ink)] tablet:text-[0.78rem] min-[681px]:max-[820px]:hidden mobile:hidden">🏛️ Alun-Alun Situbondo</span>
              <span class="signboard-name stb-name-short hidden font-[var(--font-display)] text-[0.8rem] font-bold whitespace-nowrap text-[var(--ink)] min-[681px]:max-[820px]:inline mobile:inline" aria-hidden="true">🏛️ Situbondo</span>
              <span id="stb-chapter-badge" class="signboard-lv shrink-0 rounded-md bg-[var(--emerald)] px-1.5 py-0.5 font-mono text-[0.72rem] font-bold text-white">Bab 0</span>
            </span>
          </button>

          <div class="topbar-metrics stb-metrics flex min-w-0 flex-nowrap items-center gap-[5px] tablet:gap-1 mobile:order-3 mobile:w-full mobile:justify-between mobile:gap-1 mobile:border-t mobile:border-[var(--border)] mobile:pt-[5px]">
            <button type="button" id="stb-chip-kas" class="hud-money-btn inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--amber)] bg-[var(--amber-soft)] px-2.5 py-1 text-[var(--ink)] shadow-[var(--shadow-card)] tablet:px-2 tablet:py-[5px] mobile:min-h-8 mobile:gap-1 mobile:px-2 mobile:py-1" title="Kas Koperasi Alun-Alun (klik buka proyek)" aria-label="Kas koperasi">
              <span class="vital-icon" aria-hidden="true">💰</span>
              <span id="stb-kas" class="money-main font-mono text-[0.82rem] font-extrabold whitespace-nowrap text-[var(--ink)] tablet:text-[0.78rem] mobile:text-[0.78rem]">Rp 1,50 jt</span>
            </button>
            <div class="chip-pill stb-pill-pantura inline-flex min-h-[34px] shrink-0 cursor-default items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-[0.78rem] font-bold whitespace-nowrap text-[var(--ink)] shadow-[var(--shadow-card)] tablet:px-[7px] tablet:py-[5px] tablet:text-[0.74rem] mobile:min-h-8 mobile:px-[7px] mobile:py-1 mobile:text-[0.73rem]" title="Indeks Keramaian & Wisatawan Pantura">
              <span aria-hidden="true">🚌</span>
              <span id="stb-keramaian">28</span>
            </div>
            <div class="chip-pill stb-pill-harmoni inline-flex min-h-[34px] shrink-0 cursor-default items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-[0.78rem] font-bold whitespace-nowrap text-[var(--ink)] shadow-[var(--shadow-card)] tablet:px-[7px] tablet:py-[5px] tablet:text-[0.74rem] mobile:min-h-8 mobile:px-[7px] mobile:py-1 mobile:text-[0.73rem]" title="Indeks Harmoni Kota Santri">
              <span aria-hidden="true">🕌</span>
              <span id="stb-harmoni">52</span>
            </div>
            <div class="day-clock inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-[0.78rem] font-bold whitespace-nowrap text-[var(--ink)] shadow-[var(--shadow-card)] tablet:px-[7px] tablet:py-[5px] tablet:text-[0.74rem] mobile:min-h-8 mobile:px-[7px] mobile:py-1 mobile:text-[0.73rem]" title="Ritme Waktu Alun-Alun Situbondo">
              <span id="stb-phase-icon" aria-hidden="true">🌅</span>
              <span id="stb-day" class="hud-date mobile:hidden">H1</span>
              <span class="clock-sep mobile:hidden" aria-hidden="true">·</span>
              <span id="stb-clock" class="day-clock-time">08:30</span>
            </div>
          </div>

          <div class="topbar-right stb-topbar-right flex shrink-0 items-center gap-[5px] mobile:order-2 mobile:ml-auto mobile:gap-1">
            <button type="button" id="stb-btn-switch-map" class="map-switch-pill inline-flex min-h-[var(--target-size)] cursor-pointer items-center gap-1.5 rounded-full border-[1.5px] border-[var(--emerald)] bg-[var(--emerald-soft)] px-[11px] py-[5px] font-sans text-[0.78rem] font-bold whitespace-nowrap text-[var(--emerald-ink)] transition duration-150 hover:-translate-y-px hover:bg-[var(--emerald)] hover:text-white tablet:px-[9px] tablet:py-1 tablet:text-[0.74rem] min-[681px]:max-[820px]:px-2 min-[681px]:max-[820px]:py-[5px] mobile:min-w-10 mobile:min-h-10 mobile:justify-center mobile:px-2 mobile:py-1" title="Pindah Peta Kota" aria-label="Pindah peta kota">
              <span aria-hidden="true">🗺️</span>
              <span class="hide-mobile min-[681px]:max-[820px]:hidden mobile:hidden">Peta</span>
            </button>
            <button type="button" id="stb-btn-music" class="icon-pill is-on grid min-w-[var(--target-size)] min-h-[var(--target-size)] cursor-pointer place-items-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-base text-[var(--ink)] shadow-[var(--shadow-card)] transition duration-150 hover:-translate-y-px hover:border-[var(--emerald)] pointer-coarse:min-w-10 pointer-coarse:min-h-10 mobile:min-w-10 mobile:min-h-10 mobile:text-[0.98rem]" title="Musik Latar" aria-label="Toggle musik latar">🎵</button>
            <button type="button" id="stb-btn-settings" class="icon-pill grid min-w-[var(--target-size)] min-h-[var(--target-size)] cursor-pointer place-items-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-base text-[var(--ink)] shadow-[var(--shadow-card)] transition duration-150 hover:-translate-y-px hover:border-[var(--emerald)] pointer-coarse:min-w-10 pointer-coarse:min-h-10 mobile:min-w-10 mobile:min-h-10 mobile:text-[0.98rem]" title="Pengaturan Situbondo" aria-label="Pengaturan">⚙️</button>
          </div>
        </div>

        <div class="stb-mobile-quick-bar pointer-events-auto hidden w-full gap-1.5 mobile:flex" aria-label="Kontrol cepat layar kecil">
          <button type="button" id="stb-mobile-quest-btn" class="mobile-quick-pill flex flex-[1.26_1_0] min-w-0 min-h-9 cursor-pointer items-center justify-between gap-1 rounded-xl border border-[var(--border-strong)] bg-[var(--paper)] px-2 py-[5px] text-[0.78rem] font-bold text-[var(--ink)] shadow-[var(--shadow-card)]" aria-expanded="false">
            <span aria-hidden="true">🎯</span>
            <span id="stb-mobile-quest-label" class="mobile-quick-text flex-1 text-left leading-tight">Bab 0 · 0/6</span>
            <span class="mobile-quick-chev transition-transform duration-150" aria-hidden="true">▾</span>
          </button>
          <button type="button" id="stb-mobile-convoy-btn" class="mobile-quick-pill flex flex-[0.82_1_0] min-w-0 min-h-9 cursor-pointer items-center justify-between gap-1 rounded-xl border border-[var(--border-strong)] bg-[var(--paper)] px-2 py-[5px] text-[0.78rem] font-bold text-[var(--ink)] shadow-[var(--shadow-card)]" aria-expanded="false">
            <span aria-hidden="true">🚌</span>
            <span class="mobile-quick-text">Bus</span>
            <span id="stb-mobile-convoy-badge" class="mobile-quick-badge grid min-w-[22px] h-[22px] place-items-center rounded-full bg-[var(--paper-warm)] px-1.5 font-mono text-[0.7rem] font-extrabold text-[var(--ink)]">0</span>
          </button>
          <button type="button" id="stb-mobile-cam-btn" class="mobile-quick-pill stb-quick-cam flex flex-[0.92_1_0] min-w-0 min-h-9 cursor-pointer items-center justify-between gap-1 rounded-xl border border-[var(--border-strong)] bg-[var(--paper)] px-2 py-[5px] text-[0.78rem] font-bold text-[var(--ink)] shadow-[var(--shadow-card)]" aria-expanded="false">
            <span aria-hidden="true">🎥</span>
            <span class="mobile-quick-text">Kamera</span>
            <span class="mobile-quick-chev transition-transform duration-150" aria-hidden="true">▾</span>
          </button>
        </div>

        <div id="stb-camera-strip" class="stb-camera-strip pointer-events-auto inline-flex max-w-[min(100%,740px)] flex-wrap items-center justify-center gap-[3px] rounded-full border border-[var(--border-strong)] bg-[var(--paper)]/90 px-1.5 py-1 shadow-[var(--shadow-card)] backdrop-blur-[10px] desktop:max-w-[780px] desktop:gap-1 desktop:p-1 tablet:gap-0.5 tablet:p-[3px] mobile:hidden mobile:w-full mobile:max-w-full mobile:justify-start mobile:gap-[5px] mobile:rounded-[14px] mobile:p-1.5" role="toolbar" aria-label="Sudut pandang kawasan Situbondo">
          <button type="button" class="stb-cam-pill is-active cursor-pointer rounded-full border border-transparent px-2.5 py-1 text-[0.74rem] font-bold whitespace-nowrap text-[var(--ink)] transition duration-150 hover:border-[var(--emerald)] pointer-coarse:min-h-[var(--target-size)] desktop:px-3 desktop:py-[5px] desktop:text-[0.78rem] tablet:px-2 tablet:py-1 tablet:text-[0.72rem] mobile:min-w-[86px] mobile:flex-[1_1_calc(33.333%-6px)] mobile:border-[var(--border)] mobile:bg-[var(--surface)] mobile:p-1.5 mobile:text-center" data-stb-preset="overview" aria-pressed="true" title="Tampilan Penuh Alun-Alun Situbondo">🗺️ Penuh</button>
          <button type="button" class="stb-cam-pill cursor-pointer rounded-full border border-transparent px-2.5 py-1 text-[0.74rem] font-bold whitespace-nowrap text-[var(--ink)] transition duration-150 hover:border-[var(--emerald)] pointer-coarse:min-h-[var(--target-size)] desktop:px-3 desktop:py-[5px] desktop:text-[0.78rem] tablet:px-2 tablet:py-1 tablet:text-[0.72rem] mobile:min-w-[86px] mobile:flex-[1_1_calc(33.333%-6px)] mobile:border-[var(--border)] mobile:bg-[var(--surface)] mobile:p-1.5 mobile:text-center" data-stb-preset="north" aria-pressed="false" title="Koridor Jalur Pantura">🦅 Pantura</button>
          <button type="button" class="stb-cam-pill cursor-pointer rounded-full border border-transparent px-2.5 py-1 text-[0.74rem] font-bold whitespace-nowrap text-[var(--ink)] transition duration-150 hover:border-[var(--emerald)] pointer-coarse:min-h-[var(--target-size)] desktop:px-3 desktop:py-[5px] desktop:text-[0.78rem] tablet:px-2 tablet:py-1 tablet:text-[0.72rem] mobile:min-w-[86px] mobile:flex-[1_1_calc(33.333%-6px)] mobile:border-[var(--border)] mobile:bg-[var(--surface)] mobile:p-1.5 mobile:text-center" data-stb-preset="masjid" aria-pressed="false" title="Masjid Agung Al-Abror">🕌 Masjid</button>
          <button type="button" class="stb-cam-pill cursor-pointer rounded-full border border-transparent px-2.5 py-1 text-[0.74rem] font-bold whitespace-nowrap text-[var(--ink)] transition duration-150 hover:border-[var(--emerald)] pointer-coarse:min-h-[var(--target-size)] desktop:px-3 desktop:py-[5px] desktop:text-[0.78rem] tablet:px-2 tablet:py-1 tablet:text-[0.72rem] mobile:min-w-[86px] mobile:flex-[1_1_calc(33.333%-6px)] mobile:border-[var(--border)] mobile:bg-[var(--surface)] mobile:p-1.5 mobile:text-center" data-stb-preset="pendopo" aria-pressed="false" title="Pendopo Aryo Situbondo">🏯 Pendopo</button>
          <button type="button" class="stb-cam-pill cursor-pointer rounded-full border border-transparent px-2.5 py-1 text-[0.74rem] font-bold whitespace-nowrap text-[var(--ink)] transition duration-150 hover:border-[var(--emerald)] pointer-coarse:min-h-[var(--target-size)] desktop:px-3 desktop:py-[5px] desktop:text-[0.78rem] tablet:px-2 tablet:py-1 tablet:text-[0.72rem] mobile:min-w-[86px] mobile:flex-[1_1_calc(33.333%-6px)] mobile:border-[var(--border)] mobile:bg-[var(--surface)] mobile:p-1.5 mobile:text-center" data-stb-preset="rutan" aria-pressed="false" title="Rutan Kelas IIB Situbondo">🏛️ Rutan</button>
          <button type="button" class="stb-cam-pill cursor-pointer rounded-full border border-transparent px-2.5 py-1 text-[0.74rem] font-bold whitespace-nowrap text-[var(--ink)] transition duration-150 hover:border-[var(--emerald)] pointer-coarse:min-h-[var(--target-size)] desktop:px-3 desktop:py-[5px] desktop:text-[0.78rem] tablet:px-2 tablet:py-1 tablet:text-[0.72rem] mobile:min-w-[86px] mobile:flex-[1_1_calc(33.333%-6px)] mobile:border-[var(--border)] mobile:bg-[var(--surface)] mobile:p-1.5 mobile:text-center" data-stb-preset="stasiun" aria-pressed="false" title="Ex-Stasiun Kota Situbondo">🚂 Stasiun</button>
          <button type="button" class="stb-cam-pill cursor-pointer rounded-full border border-transparent px-2.5 py-1 text-[0.74rem] font-bold whitespace-nowrap text-[var(--ink)] transition duration-150 hover:border-[var(--emerald)] pointer-coarse:min-h-[var(--target-size)] desktop:px-3 desktop:py-[5px] desktop:text-[0.78rem] tablet:px-2 tablet:py-1 tablet:text-[0.72rem] mobile:min-w-[86px] mobile:flex-[1_1_calc(33.333%-6px)] mobile:border-[var(--border)] mobile:bg-[var(--surface)] mobile:p-1.5 mobile:text-center" data-stb-preset="bundaran" aria-pressed="false" title="Bundaran Tugu Situbondo">⭕ Bundaran</button>
        </div>
      </header>

      <div class="hud-mid stb-hud-mid pointer-events-none flex min-w-0 min-h-0 items-start justify-between gap-3 mobile:flex-col mobile:items-stretch mobile:justify-start mobile:gap-1.5">
        <aside id="stb-quest-card" class="quest-guide stb-quest-card pointer-events-auto w-[224px] max-h-full shrink-0 overflow-y-auto rounded-[var(--radius-lg)] border-[1.5px] border-[var(--border-strong)] bg-[var(--paper)] px-2.5 py-2 shadow-[var(--shadow-soft)] desktop:w-[256px] desktop:px-3 desktop:py-2.5 tablet:w-[224px] tablet:px-[9px] tablet:py-2 mobile:hidden mobile:w-full mobile:max-w-full" aria-label="Target Revitalisasi Situbondo">
          <div class="stb-quest-head flex items-center justify-between gap-2">
            <div class="stb-quest-head-left flex min-w-0 flex-wrap items-center gap-1.5">
              <span id="stb-quest-pill" class="quest-chapter-pill shrink-0 rounded-md bg-[var(--emerald)] px-[7px] py-[2px] font-mono text-[0.7rem] font-extrabold text-white">Bab 0</span>
              <span id="stb-quest-compact-stat" class="stb-compact-stat hidden font-mono text-[0.72rem] font-bold text-[var(--ink-muted)]" aria-hidden="true">0/6</span>
              <span id="stb-audit-counter" class="mini-badge badge-emerald" title="Jumlah bangunan teraudit">🔍 0/22</span>
            </div>
            <button type="button" id="stb-quest-toggle" class="quest-toggle grid min-w-[26px] min-h-[26px] shrink-0 cursor-pointer place-items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] font-extrabold text-[var(--ink)] pointer-coarse:min-w-10 pointer-coarse:min-h-10" aria-expanded="true" aria-label="Lipat kartu target">▾</button>
          </div>
          <div class="quest-body stb-quest-body mt-2 flex flex-col gap-1.5">
            <h2 id="stb-quest-title" class="stb-quest-heading m-0 font-[var(--font-display)] text-[0.88rem] font-bold text-[var(--ink)] desktop:text-[0.94rem]">Kota Lintasan</h2>
            <div class="quest-next-card stb-next-card flex flex-col gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-2">
              <div class="quest-top-row flex items-center justify-between gap-1.5 text-[0.72rem] font-bold">
                <span id="stb-phase-label" class="quest-kicker text-[var(--emerald-ink)]">🌅 Pagi Cerah</span>
                <span id="stb-quest-stat" class="quest-mini-stat font-mono text-[var(--ink-muted)]">0 / 6</span>
              </div>
              <div class="quest-mini-bar h-1.5 overflow-hidden rounded-full bg-[var(--paper-warm)]">
                <span id="stb-quest-fill" class="quest-mini-fill block h-full rounded-full bg-[var(--emerald)] transition-[width] duration-250" style="width: 0%"></span>
              </div>
              <p id="stb-quest-desc" class="stb-quest-desc m-0 text-[0.76rem] leading-snug text-[var(--ink-muted)] desktop:text-[0.82rem]"></p>
              <div class="stb-quest-actions grid grid-cols-2 gap-1.5">
                <button type="button" id="stb-btn-focus-target" class="btn btn-primary btn-xs" title="Sorot lokasi target di peta">🎯 Sorot</button>
                <button type="button" id="stb-btn-festival" class="btn btn-xs stb-fest-btn" title="Gelarkan Festival Alun-Alun Situbondo (Biaya Rp 900rb)">🏮 900rb</button>
              </div>
            </div>
          </div>
        </aside>

        <aside id="stb-convoy-stack" class="stb-convoy-stack pointer-events-auto flex w-[256px] max-h-full shrink-0 flex-col gap-1.5 overflow-y-auto desktop:w-[288px] tablet:w-[238px] mobile:hidden mobile:w-full mobile:max-w-full" aria-label="Rombongan Pantura Melintas"></aside>
      </div>

      <div class="hud-bottom pointer-events-none flex min-w-0 flex-col items-center gap-2">
        <section id="stb-story-overlay" class="cutscene-overlay pointer-events-auto flex w-[min(376px,calc(100vw-24px))] flex-col gap-1.5 rounded-2xl border-[1.5px] border-[var(--emerald)] bg-[var(--paper-strong)] px-3 py-[9px] shadow-[0_14px_34px_rgba(14,28,22,0.28)] contain-layout" aria-label="Dialog Cerita Situbondo" hidden>
          <div class="cutscene-head flex items-center gap-2">
            <div id="stb-story-avatar" class="cutscene-avatar grid size-[34px] shrink-0 place-items-center rounded-[10px] border-[1.5px] border-[var(--emerald)] bg-[var(--emerald-soft)] text-[1.15rem]" aria-hidden="true">🧢</div>
            <div class="cutscene-meta flex min-w-0 flex-1 flex-col gap-px">
              <div class="cutscene-title-row flex flex-wrap items-center gap-1.5">
                <strong id="stb-story-speaker" class="cutscene-speaker font-[var(--font-display)] text-[0.9rem] text-[var(--ink)]">Cak Fajar</strong>
                <span id="stb-story-badge" class="cutscene-badge rounded-full bg-[var(--emerald-soft)] px-1.5 py-px font-mono text-[0.72rem] font-extrabold text-[var(--emerald-ink)] uppercase">Bab 0 / 4</span>
              </div>
              <span id="stb-story-role" class="cutscene-role text-[0.7rem] text-[var(--ink-muted)]"></span>
            </div>
            <button type="button" id="stb-story-close" class="cutscene-close-btn grid min-w-[28px] min-h-[28px] shrink-0 cursor-pointer place-items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[0.78rem] font-extrabold text-[var(--ink)]" aria-label="Tutup cerita">✕</button>
          </div>
          <p id="stb-story-text" class="cutscene-text m-0 select-text text-[0.8125rem] leading-[1.4] text-[var(--ink)]"></p>
          <div class="cutscene-footer flex items-center justify-between gap-2">
            <span id="stb-story-step" class="cutscene-step truncate font-mono text-[0.72rem] text-[var(--ink-muted)]">1 / 2</span>
            <button type="button" id="stb-story-next" class="btn btn-primary btn-xs">Lanjut ▸</button>
          </div>
        </section>

        <nav class="dock stb-dock pointer-events-auto flex items-center justify-center gap-2 rounded-[20px] border-[1.5px] border-[var(--border-strong)] bg-[var(--paper-strong)] p-1.5 shadow-[var(--shadow-soft)] mobile:w-full mobile:gap-[5px] mobile:rounded-2xl mobile:px-1.5 mobile:py-[5px]" aria-label="Navigasi Alun-Alun Situbondo">
          <button type="button" class="dock-btn dock-btn-primary relative flex min-w-[78px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[13px] border border-[var(--emerald)] bg-[var(--emerald)] px-3.5 py-1.5 text-white transition duration-150 hover:-translate-y-0.5 hover:bg-[var(--emerald-hover)] active:scale-95 laptop:min-w-[72px] laptop:px-2.5 laptop:py-1.5 mobile:flex-1 mobile:min-w-0 mobile:min-h-[52px] mobile:rounded-xl mobile:px-px mobile:py-[5px]" data-stb-panel="revitalisasi" aria-label="Revitalisasi Kawasan">
            <span class="dock-icon text-[1.22rem] leading-none mobile:text-[1.1rem]" aria-hidden="true">🏗️</span>
            <span class="dock-label text-[0.75rem] font-extrabold tracking-tight whitespace-nowrap mobile:text-[0.7rem]">Proyek</span>
          </button>
          <button type="button" class="dock-btn relative flex min-w-[78px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[13px] border border-transparent bg-transparent px-3.5 py-1.5 text-[var(--ink)] transition duration-150 hover:-translate-y-0.5 hover:border-[var(--emerald)] hover:bg-[var(--emerald-soft)] aria-[pressed=true]:bg-[var(--emerald-soft)] aria-[pressed=true]:border-[var(--emerald)] active:scale-95 laptop:min-w-[72px] laptop:px-2.5 laptop:py-1.5 mobile:flex-1 mobile:min-w-0 mobile:min-h-[52px] mobile:rounded-xl mobile:px-px mobile:py-[5px]" data-stb-panel="bangunan" aria-label="Audit 22 Gedung">
            <span class="dock-icon text-[1.22rem] leading-none mobile:text-[1.1rem]" aria-hidden="true">🏛️</span>
            <span class="dock-label text-[0.75rem] font-extrabold tracking-tight whitespace-nowrap mobile:text-[0.7rem]">22 Gedung</span>
          </button>
          <button type="button" class="dock-btn relative flex min-w-[78px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[13px] border border-transparent bg-transparent px-3.5 py-1.5 text-[var(--ink)] transition duration-150 hover:-translate-y-0.5 hover:border-[var(--emerald)] hover:bg-[var(--emerald-soft)] aria-[pressed=true]:bg-[var(--emerald-soft)] aria-[pressed=true]:border-[var(--emerald)] active:scale-95 laptop:min-w-[72px] laptop:px-2.5 laptop:py-1.5 mobile:flex-1 mobile:min-w-0 mobile:min-h-[52px] mobile:rounded-xl mobile:px-px mobile:py-[5px]" data-stb-panel="kebijakan" aria-label="Kebijakan Kota Santri">
            <span class="dock-icon text-[1.22rem] leading-none mobile:text-[1.1rem]" aria-hidden="true">📜</span>
            <span class="dock-label text-[0.75rem] font-extrabold tracking-tight whitespace-nowrap mobile:text-[0.7rem]">Kebijakan</span>
            <span id="stb-dock-pol-badge" class="dock-badge absolute top-1 right-1 grid min-w-[18px] h-[18px] place-items-center rounded-full border-2 border-[var(--paper-solid)] bg-[var(--red)] px-1 font-mono text-[0.65rem] font-extrabold text-white mobile:top-0.5 mobile:right-0.5" hidden>0</span>
          </button>
          <button type="button" class="dock-btn relative flex min-w-[78px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[13px] border border-transparent bg-transparent px-3.5 py-1.5 text-[var(--ink)] transition duration-150 hover:-translate-y-0.5 hover:border-[var(--emerald)] hover:bg-[var(--emerald-soft)] aria-[pressed=true]:bg-[var(--emerald-soft)] aria-[pressed=true]:border-[var(--emerald)] active:scale-95 laptop:min-w-[72px] laptop:px-2.5 laptop:py-1.5 mobile:flex-1 mobile:min-w-0 mobile:min-h-[52px] mobile:rounded-xl mobile:px-px mobile:py-[5px]" data-stb-panel="cerita" aria-label="Alur Cerita">
            <span class="dock-icon text-[1.22rem] leading-none mobile:text-[1.1rem]" aria-hidden="true">📖</span>
            <span class="dock-label text-[0.75rem] font-extrabold tracking-tight whitespace-nowrap mobile:text-[0.7rem]">Cerita</span>
          </button>
          <button type="button" id="stb-dock-map" class="dock-btn dock-btn-more relative flex min-w-[78px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[13px] border border-transparent bg-[var(--paper-warm)] px-3.5 py-1.5 text-[var(--ink)] transition duration-150 hover:-translate-y-0.5 hover:border-[var(--emerald)] hover:bg-[var(--emerald-soft)] aria-[pressed=true]:bg-[var(--emerald-soft)] aria-[pressed=true]:border-[var(--emerald)] active:scale-95 laptop:min-w-[72px] laptop:px-2.5 laptop:py-1.5 mobile:flex-1 mobile:min-w-0 mobile:min-h-[52px] mobile:rounded-xl mobile:px-px mobile:py-[5px]" aria-label="Ganti Peta Kota">
            <span class="dock-icon text-[1.22rem] leading-none mobile:text-[1.1rem]" aria-hidden="true">🗺️</span>
            <span class="dock-label text-[0.75rem] font-extrabold tracking-tight whitespace-nowrap mobile:text-[0.7rem]">Peta</span>
          </button>
        </nav>
      </div>
    `;
  }

  private setActiveCameraPreset(preset: keyof typeof SITUBONDO_CAMERA_PRESETS) {
    this.activePreset = preset;
    this.root.querySelectorAll<HTMLButtonElement>('[data-stb-preset]').forEach((btn) => {
      const isCurrent = btn.dataset.stbPreset === preset;
      btn.classList.toggle('is-active', isCurrent);
      btn.setAttribute('aria-pressed', String(isCurrent));
    });
  }

  private setMobileDrawer(next: 'none' | 'quest' | 'convoy' | 'camera') {
    this.mobileDrawer = this.mobileDrawer === next ? 'none' : next;
    this.syncDrawerUi();
  }

  private syncDrawerUi() {
    const questCard = this.root.querySelector<HTMLElement>('#stb-quest-card');
    const convoyStack = this.root.querySelector<HTMLElement>('#stb-convoy-stack');
    const camStrip = this.root.querySelector<HTMLElement>('#stb-camera-strip');
    const qBtn = this.root.querySelector<HTMLButtonElement>('#stb-mobile-quest-btn');
    const cBtn = this.root.querySelector<HTMLButtonElement>('#stb-mobile-convoy-btn');
    const camBtn = this.root.querySelector<HTMLButtonElement>('#stb-mobile-cam-btn');

    questCard?.classList.toggle('is-mobile-open', this.mobileDrawer === 'quest');
    convoyStack?.classList.toggle('is-mobile-open', this.mobileDrawer === 'convoy');
    camStrip?.classList.toggle('is-mobile-open', this.mobileDrawer === 'camera');

    qBtn?.classList.toggle('is-active', this.mobileDrawer === 'quest');
    qBtn?.setAttribute('aria-expanded', String(this.mobileDrawer === 'quest'));
    cBtn?.classList.toggle('is-active', this.mobileDrawer === 'convoy');
    cBtn?.setAttribute('aria-expanded', String(this.mobileDrawer === 'convoy'));
    camBtn?.classList.toggle('is-active', this.mobileDrawer === 'camera');
    camBtn?.setAttribute('aria-expanded', String(this.mobileDrawer === 'camera'));
  }

  private syncDockPressed() {
    this.root.querySelectorAll<HTMLButtonElement>('.stb-dock [data-stb-panel]').forEach((btn) => {
      const pressed = this.dialog.open && btn.dataset.stbPanel === this.activePanel;
      btn.setAttribute('aria-pressed', String(pressed));
    });
  }

  private onRootClick = (e: Event) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    const camBtn = target.closest<HTMLElement>('[data-stb-preset]');
    if (camBtn) {
      sfx.click();
      const preset = camBtn.dataset.stbPreset as keyof typeof SITUBONDO_CAMERA_PRESETS;
      this.setActiveCameraPreset(preset);
      this.scene3d.focusPreset(preset);
      if (this.mobileDrawer === 'camera') {
        this.mobileDrawer = 'none';
        this.syncDrawerUi();
      }
      return;
    }

    if (target.closest('#stb-quest-toggle')) {
      sfx.click();
      if (window.matchMedia('(max-width: 680px)').matches) {
        this.mobileDrawer = 'none';
        this.syncDrawerUi();
        return;
      }
      this.questCollapsed = !this.questCollapsed;
      const card = this.root.querySelector<HTMLElement>('#stb-quest-card');
      const toggleBtn = this.root.querySelector<HTMLButtonElement>('#stb-quest-toggle');
      card?.classList.toggle('is-collapsed', this.questCollapsed);
      if (toggleBtn) {
        toggleBtn.textContent = this.questCollapsed ? '▸' : '▾';
        toggleBtn.setAttribute('aria-expanded', String(!this.questCollapsed));
        toggleBtn.setAttribute('aria-label', this.questCollapsed ? 'Buka kartu target' : 'Lipat kartu target');
      }
      return;
    }

    if (target.closest('#stb-mobile-quest-btn')) {
      sfx.click();
      this.setMobileDrawer('quest');
      return;
    }

    if (target.closest('#stb-mobile-convoy-btn')) {
      sfx.click();
      this.setMobileDrawer('convoy');
      return;
    }

    if (target.closest('#stb-mobile-cam-btn')) {
      sfx.click();
      this.setMobileDrawer('camera');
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
      if (id) {
        this.store.welcomeConvoy(id);
        if (this.mobileDrawer === 'convoy' && this.store.state.activeConvoys.length === 0) {
          this.mobileDrawer = 'none';
          this.syncDrawerUi();
        }
      }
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
      if (this.mobileDrawer === 'quest') {
        this.mobileDrawer = 'none';
        this.syncDrawerUi();
      }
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

    const openPanelBtn = target.closest<HTMLElement>('[data-stb-open-panel]');
    if (openPanelBtn) {
      sfx.click();
      this.zoneFilter = 'all';
      this.openPanel(openPanelBtn.dataset.stbOpenPanel as SitubondoPanelId);
      return;
    }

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
    this.syncDockPressed();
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
    const toneCls: Record<'info' | 'good' | 'warn' | 'bad', string> = {
      info: 'border-white/40 bg-[#121c18]/94',
      good: 'border-green-300 bg-[#14532d]',
      warn: 'border-amber-300 bg-[#78350f]',
      bad: 'border-red-300 bg-[#7f1d1d]',
    };
    const el = document.createElement('div');
    el.className = `toast is-${tone} pointer-events-auto mb-1.5 rounded-xl border-[1.5px] px-3 py-2 text-[0.78rem] font-semibold text-white shadow-[0_10px_26px_rgba(0,0,0,0.28)] transition duration-200 ${toneCls[tone]}`;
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
    if (overlay) {
      overlay.hidden = false;
      document.querySelector('.scene-shell')?.classList.add('is-cutscene-open');
    }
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
    document.querySelector('.scene-shell')?.classList.remove('is-cutscene-open');
  }

  public openPanel(panel: SitubondoPanelId) {
    this.activePanel = panel;
    this.renderActivePanel();
    if (!this.dialog.open) this.dialog.showModal();
    this.syncDockPressed();
  }

  private renderActivePanel() {
    if (!this.activePanel) return;
    const s = this.store.state;

    if (this.activePanel === 'revitalisasi') {
      this.dialogIcon.textContent = '🏗️';
      this.dialogTitle.textContent = 'Revitalisasi Alun-Alun Situbondo';
      this.dialogSub.textContent = `Estimasi pemasukan koperasi: ${formatRp(this.store.getEstimatedDailyIncome(), true)}/hari`;
      this.dialogBody.innerHTML = `<div class="stb-project-grid">${SITUBONDO_PROJECTS.map((p) => {
        const lv = s.projects[p.id] ?? 0;
        const locked = s.storyChapter < p.minChapter;
        const maxed = lv >= p.maxLevel;
        const cost = this.store.getProjectCost(p.id);
        const canAfford = s.kasKoperasi >= cost;
        const nextVisual = maxed ? 'Revitalisasi Maksimal!' : p.visualUpgrades[lv];
        return `
          <article class="stb-card ${lv > 0 ? 'is-active' : ''}">
            <div class="stb-card-head">
              <div class="stb-card-head-text">
                <strong>${p.emoji} ${escapeHtml(p.name)}</strong>
                <div class="stb-card-meta">
                  <span class="stb-bldg-code">${p.buildingId}</span>
                  <span>Lv ${lv}/${p.maxLevel}</span>
                  <span>+${formatRp(p.dailyIncomeBase, true)}/hr</span>
                </div>
              </div>
              <button type="button" class="btn btn-xs" data-stb-focus-bldg="${p.buildingId}" title="Sorot lokasi di peta">📍 Lokasi</button>
            </div>
            <p class="stb-card-desc">${escapeHtml(p.description)}</p>
            <div class="stb-card-foot">
              <span class="stb-pill-mini">✨ ${escapeHtml(nextVisual)}</span>
              ${
                maxed
                  ? `<span class="mini-badge badge-emerald">✓ Tuntas</span>`
                  : locked
                    ? `<span class="mini-badge">🔒 Bab ${p.minChapter}</span>`
                    : `<button type="button" class="btn btn-primary btn-xs" data-stb-upgrade="${p.id}" ${canAfford ? '' : 'disabled'}>${lv === 0 ? 'Bangun' : `Lv ${lv + 1}`} · ${formatRp(cost, true)}</button>`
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
            <span>📐 Dimensi: ${b.size[0]} × ${b.size[1]} × ${b.size[2]} m</span>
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
          <div class="stb-card-foot" style="margin-top: 8px;">
            <button type="button" class="btn btn-xs" data-stb-focus-bldg="${b.id}">🎥 Fokus Kamera</button>
            <button type="button" class="btn btn-xs" data-stb-open-panel="bangunan">📋 Semua 22 Gedung</button>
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
            <strong>Kualitas Grafis</strong>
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
        festBtn.textContent = `🏮 ${Math.ceil(s.festivalTimer)}d`;
        festBtn.title = `Festival Alun-Alun aktif (${Math.ceil(s.festivalTimer)} detik tersisa)`;
        festBtn.disabled = true;
      } else if (s.festivalCooldown > 0) {
        festBtn.textContent = `⏳ ${Math.ceil(s.festivalCooldown)}d`;
        festBtn.title = `Masa jeda festival (${Math.ceil(s.festivalCooldown)} detik)`;
        festBtn.disabled = true;
      } else {
        festBtn.textContent = '🏮 900rb';
        festBtn.title = 'Gelarkan Festival Alun-Alun Situbondo (Biaya Rp 900rb)';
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
    set('#stb-quest-compact-stat', `${obj.current}/${obj.target}`);
    set('#stb-mobile-quest-label', `Bab ${s.storyChapter} · ${obj.current}/${obj.target}`);
    set('#stb-quest-title', chDef.title);
    set('#stb-audit-counter', `🔍 ${s.inspectedBuildings.length}/22`);
    set('#stb-quest-stat', `${obj.current} / ${obj.target}`);
    set('#stb-quest-desc', obj.title);

    const fill = this.root.querySelector<HTMLElement>('#stb-quest-fill');
    if (fill) fill.style.width = `${Math.min(100, Math.round((obj.current / Math.max(1, obj.target)) * 100))}%`;

    const dockPolBadge = this.root.querySelector<HTMLElement>('#stb-dock-pol-badge');
    if (dockPolBadge) {
      dockPolBadge.hidden = unresolvedPol === 0;
      dockPolBadge.textContent = String(unresolvedPol);
    }

    // Mobile quick-bar convoy badge & urgent indicator
    const convoyCount = s.activeConvoys.length;
    const mobileConvoyBtn = this.root.querySelector<HTMLElement>('#stb-mobile-convoy-btn');
    const mobileConvoyBadge = this.root.querySelector<HTMLElement>('#stb-mobile-convoy-badge');
    if (mobileConvoyBadge) {
      mobileConvoyBadge.textContent = String(convoyCount);
      mobileConvoyBadge.classList.toggle('has-orders', convoyCount > 0);
    }
    mobileConvoyBtn?.classList.toggle('is-urgent', convoyCount > 0 && this.mobileDrawer !== 'convoy');

    // Active Pantura Convoy Welcome Cards
    const convoyStack = this.root.querySelector<HTMLElement>('#stb-convoy-stack');
    if (convoyStack) {
      convoyStack.classList.toggle('is-empty', convoyCount === 0);
      convoyStack.innerHTML =
        convoyCount > 0
          ? s.activeConvoys
              .map(
                (c) => `
          <button type="button" class="stb-convoy-card pointer-coarse:min-h-[52px] flex w-full cursor-pointer items-center gap-2 rounded-xl border border-[var(--amber)]/65 bg-[var(--paper-strong)] px-2.5 py-2 text-left text-[var(--ink)] shadow-[var(--shadow-card)] transition hover:-translate-y-px hover:border-[var(--emerald)]" data-stb-convoy="${c.id}">
            <span class="stb-convoy-emoji shrink-0 text-xl leading-none" aria-hidden="true">${c.emoji}</span>
            <span class="stb-convoy-body min-w-0 flex-1">
              <strong class="block text-[0.78rem] leading-tight text-[var(--ink)] desktop:text-[0.82rem]">${escapeHtml(c.label)}</strong>
              <small class="block text-[0.7rem] text-[var(--ink-muted)] desktop:text-[0.75rem]">${escapeHtml(c.routeLabel)} · <span class="stb-convoy-reward font-mono font-bold text-[var(--emerald-ink)]">+${formatRp(c.rewardKas, true)}</span></small>
            </span>
            <span class="stb-convoy-cta shrink-0 rounded-full bg-[var(--amber-soft)] px-2 py-0.5 text-[0.7rem] font-extrabold text-[var(--amber-ink)]">Sambut</span>
          </button>
        `,
              )
              .join('')
          : `<div class="stb-convoy-empty rounded-xl border border-dashed border-[var(--border)] bg-[var(--paper)]/85 px-2.5 py-2 text-[0.72rem] leading-snug text-[var(--ink-muted)]">🚌 Belum ada Bus Pantura melintas. Tunggu sebentar atau buka <strong>Proyek</strong> untuk naikkan daya tarik!</div>`;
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
    document.querySelector('.scene-shell')?.classList.remove('is-cutscene-open');
    this.root.innerHTML = '';
    this.tooltipEl.hidden = true;
  }
}
