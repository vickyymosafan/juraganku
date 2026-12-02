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
    emoji: '🛒',
    genreLabel: 'Simulator Juragan UMKM & 7 Kavling',
    storyHook: 'Merintis adil dari kas Rp 0 di Gerobak Pak Harjo menuju Menara 3 Lantai & 7 Kavling Kalibaru (6 Bab).',
    highlights: ['Antrean Kasir Aktif & Kru', 'Evolusi Gerobak → Menara 3 Lt', '7 Kavling & Jembatan Emas'],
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
      <div class="map-card-grid">
        ${MAP_CATALOG.map((m) => {
          const isCurrent = m.id === activeId;
          const hasSave = Boolean(localStorage.getItem(m.saveKey));
          return `
            <article class="map-card ${isCurrent ? 'is-current' : ''}">
              <div class="map-card-top">
                <span class="map-card-emoji" aria-hidden="true">${m.emoji}</span>
                <div class="map-card-titles">
                  <div class="map-card-row">
                    <strong>${escapeHtml(m.name)}</strong>
                    <span class="mini-badge ${isCurrent ? 'badge-emerald' : ''}">${escapeHtml(m.badge)}</span>
                  </div>
                  <small>${escapeHtml(m.region)}</small>
                </div>
              </div>
              <div class="map-card-genre">${escapeHtml(m.genreLabel)}</div>
              <p class="map-card-hook">${escapeHtml(m.storyHook)}</p>
              <ul class="map-card-highlights">
                ${m.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join('')}
              </ul>
              <div class="map-card-foot">
                <span class="map-save-status">${hasSave ? '💾 Progres tersimpan' : '✨ Baru · Siap dimainkan'}</span>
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
        <article class="map-card is-upcoming" aria-label="Slot peta kota mendatang">
          <div class="map-card-top">
            <span class="map-card-emoji" aria-hidden="true">🧭</span>
            <div class="map-card-titles">
              <div class="map-card-row">
                <strong>Ekspansi Kota Berikutnya</strong>
                <span class="mini-badge">Multi-Map Ready</span>
              </div>
              <small>Arsitektur MapRegistry siap menambah kota baru tanpa mengubah peta lama</small>
            </div>
          </div>
        </article>
      </div>
    `;
  }
}
