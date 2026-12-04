import { sfx } from '../game/audio';
import { escapeHtml } from '../ui/format';

export type MapId = 'kalibaru' | 'situbondo';

export interface MapCatalogEntry {
  id: MapId;
  name: string;
  region: string;
  badge: string;
  emoji: string;
  genreLabel: string;
  storyHook: string;
  highlights: string[];
  saveKey: string;
  accentColor: string;
}

export interface ActiveMapRuntime {
  mapId: MapId;
  dispose: () => void;
}

export const ACTIVE_MAP_STORAGE_KEY = 'juragan_active_map_v1';

/**
 * Extensible Multi-Map Catalog Registry.
 * New real-world city maps can be registered here without modifying Distrik Kalibaru or Situbondo!
 */
export const MAP_CATALOG: MapCatalogEntry[] = [
  {
    id: 'kalibaru',
    name: 'Distrik Kalibaru',
    region: 'Peta Asli · Kawasan Kampus & Sungai',
    badge: 'Map 1 · Original',
    emoji: '🏡',
    genreLabel: 'Simulasi Kehidupan & Usaha 7 Kavling',
    storyHook: 'Merintis hidup dan usaha nyata dari kas Rp 0: mulai dari rumah dan warung kecil di samping rumah hingga mengelola 7 Kavling aktif Distrik Kalibaru.',
    highlights: ['Rumah & Warung Samping Rumah', 'Kasbon, Tempo, Pengamen & Dialog ID', '7 Kavling Bisnis Aktif & Jembatan Emas'],
    saveKey: 'juragan_kawasan_3d_save_v2',
    accentColor: '#175c48',
  },
  {
    id: 'situbondo',
    name: 'Alun-Alun Situbondo',
    region: 'Kab. Situbondo, Jawa Timur · REA Google Maps',
    badge: 'Map 2 · Baru',
    emoji: '🕌',
    genreLabel: 'Revitalisasi & Festival Kota Santri Pantura',
    storyHook:
      'Ubah Situbondo dari sekadar kota lintasan Jalur Pantura menjadi destinasi singgah ikonik: kelola 22 bangunan nyata, Ex-Stasiun Kota, Masjid Agung Al-Abror & Pendopo (5 Bab).',
    highlights: ['8 Jalan Nyata + Bundaran + Kanal Bantongan', '22 Bangunan Asli Teraudit REA', 'Logic & Story Baru (Pantura & Harmoni Santri)'],
    saveKey: 'juragan_situbondo_save_v1',
    accentColor: '#b45309',
  },
];

export function resolveInitialMapId(): MapId {
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get('map');
  if (fromUrl === 'situbondo' || fromUrl === 'kalibaru') {
    return fromUrl;
  }
  // Preserve QA URLs targeting Distrik Kalibaru (`?qaStage=...`)
  if (params.has('qaStage')) return 'kalibaru';

  try {
    const saved = localStorage.getItem(ACTIVE_MAP_STORAGE_KEY);
    if (saved === 'situbondo' || saved === 'kalibaru') return saved;
  } catch {
    // Ignore storage read errors
  }
  return 'kalibaru';
}

export function persistActiveMapId(mapId: MapId) {
  try {
    localStorage.setItem(ACTIVE_MAP_STORAGE_KEY, mapId);
  } catch {
    // Ignore
  }
}

/**
 * Replaces the `<canvas id="game-canvas">` element cleanly inside `#canvas-wrap`
 * so switching maps always initializes a fresh WebGL context with zero stale GPU state.
 */
export function recreateGameCanvas(ariaLabel: string): HTMLCanvasElement {
  const wrap = document.getElementById('canvas-wrap');
  const existing = document.getElementById('game-canvas');
  if (!wrap) throw new Error('Container #canvas-wrap tidak ditemukan.');

  const fresh = document.createElement('canvas');
  fresh.id = 'game-canvas';
  fresh.className = 'block size-full cursor-grab touch-none outline-none active:cursor-grabbing';
  fresh.tabIndex = 0;
  fresh.setAttribute('aria-label', ariaLabel);

  if (existing) {
    wrap.replaceChild(fresh, existing);
  } else {
    wrap.prepend(fresh);
  }

  const labels = document.getElementById('world-labels');
  const fx = document.getElementById('floating-fx');
  if (labels) labels.innerHTML = '';
  if (fx) fx.innerHTML = '';

  return fresh;
}

/**
 * Modern Web Guidance compliant `<dialog closedby="any">` Map Switcher Modal
 * (with automatic Safari light-dismiss fallback).
 */
export class MapSwitcherController {
  private dialog: HTMLDialogElement;
  private listEl: HTMLDivElement;
  private getActiveMapId: () => MapId;
  private onSelectMap: (id: MapId) => void;

  constructor(getActiveMapId: () => MapId, onSelectMap: (id: MapId) => void) {
    this.dialog = document.getElementById('map-switcher-dialog') as HTMLDialogElement;
    this.listEl = document.getElementById('map-switcher-list') as HTMLDivElement;
    this.getActiveMapId = getActiveMapId;
    this.onSelectMap = onSelectMap;

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      this.dialog.addEventListener('click', (event) => {
        if (event.target !== this.dialog) return;
        const rect = this.dialog.getBoundingClientRect();
        const inside =
          rect.top <= event.clientY &&
          event.clientY <= rect.top + rect.height &&
          rect.left <= event.clientX &&
          event.clientX <= rect.left + rect.width;
        if (!inside) this.dialog.close();
      });
    }

    document.getElementById('map-switcher-close')?.addEventListener('click', () => {
      sfx.click();
      this.dialog.close();
    });

    this.listEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-select-map]');
      if (!btn) return;
      const targetId = btn.dataset.selectMap as MapId;
      sfx.click();
      this.dialog.close();
      if (targetId !== this.getActiveMapId()) {
        this.onSelectMap(targetId);
      }
    });
  }

  public open() {
    this.render();
    if (!this.dialog.open) this.dialog.showModal();
  }

  private render() {
    const activeId = this.getActiveMapId();
    this.listEl.innerHTML = `
      <div class="map-card-grid grid grid-cols-1 gap-3 @min-[520px]:grid-cols-2">
        ${MAP_CATALOG.map((m) => {
          const isCurrent = m.id === activeId;
          const hasSave = Boolean(localStorage.getItem(m.saveKey));
          return `
            <article class="map-card flex flex-col gap-2 rounded-2xl border-[1.5px] ${isCurrent ? 'is-current border-[var(--emerald)] bg-[var(--emerald-soft)]/35' : 'border-[var(--border)] bg-[var(--surface)]'} p-3.5 shadow-[var(--shadow-card)]">
              <div class="map-card-top flex items-start gap-2.5">
                <span class="map-card-emoji shrink-0 text-[2rem] leading-none" aria-hidden="true">${m.emoji}</span>
                <div class="map-card-titles min-w-0 flex-1">
                  <div class="map-card-row flex flex-wrap items-center justify-between gap-1.5">
                    <strong class="font-[var(--font-display)] text-[0.95rem] text-[var(--ink)]">${escapeHtml(m.name)}</strong>
                    <span class="mini-badge ${isCurrent ? 'badge-emerald' : ''}">${escapeHtml(m.badge)}</span>
                  </div>
                  <small class="text-[0.72rem] text-[var(--ink-muted)]">${escapeHtml(m.region)}</small>
                </div>
              </div>
              <div class="map-card-genre self-start rounded-full bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[0.72rem] font-bold text-[var(--emerald-ink)]">${escapeHtml(m.genreLabel)}</div>
              <p class="map-card-hook m-0 text-[0.78rem] leading-relaxed text-[var(--ink)]">${escapeHtml(m.storyHook)}</p>
              <ul class="map-card-highlights m-0 list-disc space-y-0.5 pl-4 text-[0.74rem] leading-snug text-[var(--ink-muted)]">
                ${m.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join('')}
              </ul>
              <div class="map-card-foot mt-auto flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2">
                <span class="map-save-status text-[0.72rem] font-semibold text-[var(--ink-muted)]">${hasSave ? '💾 Progres tersimpan' : '✨ Baru · Siap dimainkan'}</span>
                <button
                  type="button"
                  class="btn ${isCurrent ? '' : 'btn-primary'} btn-xs"
                  data-select-map="${m.id}"
                  ${isCurrent ? 'disabled' : ''}
                >
                  ${isCurrent ? '✓ Sedang Aktif' : '▶ Pindah ke Peta Ini'}
                </button>
              </div>
            </article>
          `;
        }).join('')}
        <article class="map-card is-upcoming flex flex-col justify-center rounded-2xl border-[1.5px] border-dashed border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 opacity-85" aria-label="Slot peta kota mendatang">
          <div class="map-card-top flex items-start gap-2.5">
            <span class="map-card-emoji shrink-0 text-[2rem] leading-none" aria-hidden="true">🧭</span>
            <div class="map-card-titles min-w-0 flex-1">
              <div class="map-card-row flex flex-wrap items-center justify-between gap-1.5">
                <strong class="font-[var(--font-display)] text-[0.95rem] text-[var(--ink)]">Ekspansi Kota Berikutnya</strong>
                <span class="mini-badge">Multi-Map Ready</span>
              </div>
              <small class="text-[0.72rem] text-[var(--ink-muted)]">Arsitektur MapRegistry siap menambah kota baru tanpa mengubah peta lama</small>
            </div>
          </div>
        </article>
      </div>
    `;
  }
}
