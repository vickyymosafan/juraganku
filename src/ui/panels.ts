import { bgm } from '../game/audio';
import {
  CART_BUYOUT_COST,
  DECOR_THEMES,
  FACILITIES,
  LAND_PLOTS,
  LOAN_OFFERS,
  MARKET_ASSETS,
  MISSIONS,
  PARTNERS,
  PRODUCTS,
  PROPERTY_STAGES,
  STALLS,
  STORY_CHAPTERS,
} from '../game/catalog';
import type { GameStore } from '../game/store';
import type { PanelId, WeatherType } from '../game/types';
import { escapeHtml, formatPct, formatRp, formatSignedRp } from './format';

export interface PanelRenderContext {
  store: GameStore;
  panelId: PanelId;
  selectedId?: string;
  posFilter: 'all' | 'kuliner' | 'ritel' | 'jasa' | 'low' | 'log';
  fps?: number;
}

export interface PanelHeaderMeta {
  icon: string;
  title: string;
  subtitle: string;
}

export function getPanelMeta(ctx: PanelRenderContext): PanelHeaderMeta {
  const { store, panelId, selectedId } = ctx;
  const stageDef = PROPERTY_STAGES[store.state.propertyStage] ?? PROPERTY_STAGES[0];
  switch (panelId) {
    case 'pos':
      return {
        icon: '🧾',
        title: 'Kasir & Harga',
        subtitle: 'Atur harga jual, pantau stok & struk',
      };
    case 'stalls':
      return {
        icon: stageDef.emoji,
        title: 'Evolusi & Gerai',
        subtitle: `Tahap aktif: ${stageDef.shortName}`,
      };
    case 'stall-detail': {
      const def = STALLS.find((s) => s.id === selectedId);
      return {
        icon: def?.emoji ?? '🏬',
        title: def?.name ?? 'Detail Gerai',
        subtitle: `Lantai ${def?.floor ?? 1}`,
      };
    }
    case 'plot-detail': {
      const p = LAND_PLOTS.find((x) => x.id === selectedId);
      return {
        icon: p?.emoji ?? '🏗️',
        title: p ? (store.state.unlockedPlots.includes(p.id) ? p.buildingName : p.name) : 'Kavling',
        subtitle: p ? (store.state.unlockedPlots.includes(p.id) ? 'Sudah berdiri' : `Harga ${formatRp(p.cost, true)}`) : '',
      };
    }
    case 'partners':
      return {
        icon: '👨‍🍳',
        title: 'Kru & Mitra',
        subtitle: 'Bantu layani antrean saat kamu aktif',
      };
    case 'facilities':
      return {
        icon: '🛠️',
        title: 'Fasilitas Kawasan',
        subtitle: 'Bonus traffic, reputasi & gudang',
      };
    case 'invest':
      return {
        icon: '📈',
        title: 'Pasar Modal',
        subtitle: `Portofolio: ${formatRp(store.getInvestmentPortfolioValue(), true)}`,
      };
    case 'loans':
      return {
        icon: '💳',
        title: 'Pinjaman UMKM',
        subtitle: 'Modal ekspansi harian (Bab 2+)',
      };
    case 'shop':
      return {
        icon: '🛒',
        title: 'Pasar Grosir',
        subtitle: 'Kulakan stok & pantau 7 kavling',
      };
    case 'decor':
      return {
        icon: '✨',
        title: 'Hias Kawasan',
        subtitle: 'Nama papan, tema ruko & maskot',
      };
    case 'missions':
      return {
        icon: '📖',
        title: 'Misi 6 Bab',
        subtitle: `Bab ${store.state.storyChapter}/5 • ${store.state.claimedMissions.length}/${MISSIONS.length} tuntas`,
      };
    case 'events': {
      const activeCount = store.getActiveDramaEvents().length;
      return {
        icon: '💬',
        title: 'Drama Warga',
        subtitle: activeCount > 0 ? `${activeCount} drama aktif menunggu pilihanmu` : 'Semua drama sudah ditangani',
      };
    }
    case 'leaderboard':
      return {
        icon: '🏆',
        title: 'Peringkat Distrik',
        subtitle: 'Lampaui 6 Taipan Kalibaru',
      };
    case 'finance':
      return {
        icon: '💵',
        title: 'Keuangan & Aset',
        subtitle: `Total aset: ${formatRp(store.getTotalAssets(), true)}`,
      };
    case 'info':
      return {
        icon: '🏪',
        title: store.state.businessName,
        subtitle: `Bab ${store.state.storyChapter}/5 • Lv ${store.state.level} • ${store.state.ownerTitle}`,
      };
    case 'menu':
      return {
        icon: '⚙️',
        title: 'Pengaturan',
        subtitle: 'Musik, suara, grafis, kamera & auto-save',
      };
  }
}

export function renderPanelBody(ctx: PanelRenderContext): string {
  switch (ctx.panelId) {
    case 'pos':
      return renderPosPanel(ctx);
    case 'stalls':
      return renderStallsPanel(ctx.store);
    case 'stall-detail':
      return renderStallDetailPanel(ctx.store, ctx.selectedId || '');
    case 'plot-detail':
      return renderPlotDetailPanel(ctx.store, ctx.selectedId || '');
    case 'partners':
      return renderPartnersPanel(ctx.store);
    case 'facilities':
      return renderFacilitiesPanel(ctx.store);
    case 'invest':
      return renderInvestPanel(ctx.store);
    case 'loans':
      return renderLoansPanel(ctx.store);
    case 'shop':
      return renderShopPanel(ctx.store);
    case 'decor':
      return renderDecorPanel(ctx.store);
    case 'missions':
      return renderMissionsPanel(ctx.store);
    case 'events':
      return renderEventsPanel(ctx.store);
    case 'leaderboard':
      return renderLeaderboardPanel(ctx.store);
    case 'finance':
      return renderFinancePanel(ctx.store);
    case 'info':
      return renderInfoPanel(ctx.store);
    case 'menu':
      return renderMenuPanel(ctx.store, ctx.fps ?? 60);
  }
}

const WEATHER_SHORT: Record<WeatherType, string> = {
  sunny: '☀️ Cerah • Minuman +15%',
  cloudy: '⛅ Berawan • Jajanan +20%',
  hot: '🥵 Panas • Es Teh +65%',
  rain: '🌧️ Hujan • Hangat +55%',
};

function formatSavedTime(ts: number): string {
  if (!ts) return 'Baru saja';
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function renderPosPanel(ctx: PanelRenderContext): string {
  const { store, posFilter } = ctx;
  const s = store.state;
  const availableProducts = PRODUCTS.filter(
    (p) => p.minStage <= s.propertyStage && s.stalls[p.stallId]?.unlocked,
  );
  const lowCount = store.getLowStockProducts().length;
  const todayProfit = Object.values(s.products).reduce((sum, ps) => sum + ps.profitToday, 0);

  const filtered =
    posFilter === 'low'
      ? availableProducts.filter((p) => {
          const ps = s.products[p.id];
          return ps.stock + ps.consignedStock <= Math.max(3, Math.ceil(store.getMaxStock(p) * 0.25));
        })
      : posFilter === 'kuliner' || posFilter === 'ritel' || posFilter === 'jasa'
        ? availableProducts.filter((p) => p.category === posFilter)
        : availableProducts;

  const filterTabs = [
    { id: 'all', label: `Semua (${availableProducts.length})` },
    { id: 'kuliner', label: '☕ Kuliner' },
    { id: 'ritel', label: '🛒 Ritel' },
    { id: 'jasa', label: '💈 Jasa' },
    { id: 'low', label: `⚠️ Tipis (${lowCount})` },
    { id: 'log', label: `🧾 Struk (${s.salesLog.length})` },
  ];

  const consignHtml = store.canTakeConsignment()
    ? `
      <div class="callout-card is-amber">
        <div class="callout-body">
          <strong>🤝 Stok Kosong &amp; Kas Rp 0</strong>
          <ul class="point-list compact">
            <li>+3 Es Teh &amp; +2 Gorengan tanpa modal awal</li>
            <li>Laba murni langsung masuk kas saat terjual</li>
          </ul>
        </div>
        <button type="button" class="btn btn-amber btn-sm" data-action="take-consignment">Ambil Titipan (+5)</button>
      </div>
    `
    : '';

  const kpiHtml = `
    ${consignHtml}
    <div class="kpi-grid">
      <div class="kpi-card">
        <span class="kpi-label">Omzet Hari Ini</span>
        <strong class="kpi-val text-green">${formatRp(s.todaySalesRevenue, true)}</strong>
        <span class="kpi-sub">${s.todayItemsSold} porsi terjual</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Laba Bersih</span>
        <strong class="kpi-val text-emerald">${formatRp(todayProfit, true)}</strong>
        <span class="kpi-sub">Ramai x${store.getTrafficMultiplier().toFixed(2)}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Cuaca &amp; Tren</span>
        <strong class="kpi-val kpi-val-sm">${WEATHER_SHORT[s.weather]}</strong>
        <span class="kpi-sub">Kombo x${store.getComboMultiplier().toFixed(1)}</span>
      </div>
    </div>
    <div class="pos-toolbar">
      <div class="tab-strip">
        ${filterTabs
          .map(
            (t) =>
              `<button type="button" class="tab-pill ${posFilter === t.id ? 'is-active' : ''}" data-action="pos-filter" data-id="${t.id}">${t.label}</button>`,
          )
          .join('')}
      </div>
      <div class="pos-quick-btns">
        <button type="button" class="btn btn-primary btn-sm" data-action="restock-all">📦 Kulakan Tipis</button>
        <button type="button" class="btn btn-amber btn-sm" data-action="flash-sale">${
          s.flashSaleTimer > 0
            ? `⚡ Promo ${Math.ceil(s.flashSaleTimer)}d`
            : s.flashSaleCooldown > 0
              ? `⏳ ${Math.ceil(s.flashSaleCooldown)}d`
              : '⚡ Promo 2x'
        }</button>
      </div>
    </div>
  `;

  if (posFilter === 'log') {
    if (s.salesLog.length === 0) {
      return `${kpiHtml}<div class="empty-box"><strong>Belum ada transaksi</strong><p class="muted-note">Klik pembeli di antrean untuk mulai melayani.</p></div>`;
    }
    return `
      ${kpiHtml}
      <div class="log-list">
        ${s.salesLog
          .map(
            (l) => `
          <div class="log-row">
            <span class="log-time">${escapeHtml(l.timeText)}</span>
            <span class="mini-badge badge-${l.customerType === 'vip' ? 'amber' : l.customerType === 'ojol' ? 'green' : 'muted'}">${l.customerType.toUpperCase()}</span>
            <span>${l.emoji} <b>${escapeHtml(l.customerName)}</b> · ${l.qty}x ${escapeHtml(l.productName)}</span>
            <span class="log-rev">+${formatRp(l.totalRevenue, true)}</span>
          </div>
        `,
          )
          .join('')}
      </div>
    `;
  }

  return `
    ${kpiHtml}
    <div class="product-grid">
      ${filtered
        .map((p) => {
          const ps = s.products[p.id];
          const maxCap = store.getMaxStock(p);
          const totalStock = ps.stock + ps.consignedStock;
          const stockPct = Math.min(100, Math.round((totalStock / Math.max(1, maxCap)) * 100));
          const demand = store.getPriceDemandFactor(p, ps.sellPrice);
          const margin = ps.sellPrice - p.wholesaleCost;
          return `
            <article class="product-card ${totalStock === 0 ? 'is-oos' : ''}">
              <div class="card-head">
                <div class="card-title-row">
                  <span class="card-emoji">${p.emoji}</span>
                  <div>
                    <strong>${escapeHtml(p.name)}</strong>
                    <small>Modal ${formatRp(p.wholesaleCost, true)} • Laba <b class="text-green">+${formatRp(margin, true)}</b></small>
                  </div>
                </div>
                <span class="mini-badge badge-${demand.tone === 'good' ? 'green' : demand.tone === 'warn' ? 'amber' : 'red'}">${demand.tag}</span>
              </div>
              <div class="stock-info">
                <span>Stok: <b>${totalStock}</b>/${maxCap}${ps.consignedStock > 0 ? ` (${ps.consignedStock} titipan)` : ''}</span>
                <span>Laku: <b>${ps.soldToday}</b></span>
              </div>
              <div class="progress-bar"><span class="progress-fill ${stockPct < 25 ? 'bar-red' : stockPct < 55 ? 'bar-amber' : 'bar-green'}" style="width:${stockPct}%"></span></div>
              <div class="price-row">
                <div class="price-labels">
                  <span>Harga Jual</span>
                  <strong class="mono">${formatRp(ps.sellPrice)}</strong>
                </div>
                <input
                  type="range"
                  class="price-slider"
                  min="${p.minPrice}"
                  max="${p.maxPrice}"
                  step="500"
                  value="${ps.sellPrice}"
                  data-action="price-slider"
                  data-id="${p.id}"
                  aria-label="Harga jual ${escapeHtml(p.name)}"
                />
              </div>
              <div class="card-actions">
                <button type="button" class="btn btn-sm" data-action="restock" data-id="${p.id}" data-qty="5">+5 (${formatRp(p.wholesaleCost * 5, true)})</button>
                <button type="button" class="btn btn-primary btn-sm" data-action="restock" data-id="${p.id}" data-qty="15">+15 (${formatRp(p.wholesaleCost * 15, true)})</button>
              </div>
            </article>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderStallsPanel(store: GameStore): string {
  const s = store.state;
  const curStage = PROPERTY_STAGES[s.propertyStage] ?? PROPERTY_STAGES[0];
  const nextStage = s.propertyStage < 4 ? PROPERTY_STAGES[s.propertyStage + 1] : null;

  let evolutionHero = '';
  if (s.propertyStage === 0 && !s.cartOwned) {
    const canBuy = s.cash >= CART_BUYOUT_COST;
    evolutionHero = `
      <div class="callout-card is-amber">
        <div class="callout-body">
          <strong>🛒 Tebus Gerobak Pak Harjo</strong>
          <ul class="point-list compact">
            <li>Harga tebus: <b>${formatRp(CART_BUYOUT_COST)}</b></li>
            <li>Membuka Bab 1 (Warung Tenda)</li>
          </ul>
        </div>
        <button type="button" class="btn btn-amber" data-action="buyout-cart" ${canBuy ? '' : 'disabled'}>
          ${canBuy ? `Tebus (${formatRp(CART_BUYOUT_COST, true)})` : `Kurang ${formatRp(CART_BUYOUT_COST - s.cash, true)}`}
        </button>
      </div>
    `;
  } else if (nextStage) {
    const chapterOk = s.storyChapter >= nextStage.minChapter;
    const cashOk = s.cash >= nextStage.cost;
    evolutionHero = `
      <div class="callout-card is-green">
        <div class="callout-body">
          <strong>${nextStage.emoji} Naik Kelas: ${escapeHtml(nextStage.title)}</strong>
          <ul class="point-list compact">
            <li>Biaya: <b>${formatRp(nextStage.cost, true)}</b> • Antrean maks ${nextStage.maxQueueSlots}</li>
            <li>Buka: ${escapeHtml(nextStage.visualSummary)}</li>
          </ul>
        </div>
        <button type="button" class="btn btn-primary" data-action="upgrade-stage" ${chapterOk && cashOk ? '' : 'disabled'}>
          ${
            !chapterOk
              ? `🔒 Selesaikan Bab ${nextStage.minChapter - 1}`
              : cashOk
                ? `Bangun (${formatRp(nextStage.cost, true)}) 🚀`
                : `Kurang ${formatRp(nextStage.cost - s.cash, true)}`
          }
        </button>
      </div>
    `;
  } else {
    evolutionHero = `
      <div class="callout-card is-green">
        <div class="callout-body">
          <strong>🏙️ ${escapeHtml(curStage.title)} (Maksimal)</strong>
          <ul class="point-list compact">
            <li>Gedung utama sudah puncak 3 lantai</li>
            <li>Fokus bangun 7 kavling di sekitar kawasan</li>
          </ul>
        </div>
      </div>
    `;
  }

  return `
    ${evolutionHero}
    <h3 class="section-heading">Daftar Gerai (${STALLS.filter((d) => s.stalls[d.id]?.unlocked).length}/${STALLS.length} Aktif)</h3>
    <div class="card-grid">
      ${STALLS.map((def) => {
        const st = s.stalls[def.id];
        const unlocked = st.unlocked;
        const stageReady = s.propertyStage >= def.minStage;
        const reqStageTitle = PROPERTY_STAGES[def.minStage]?.shortName ?? 'RUKO';
        const upCost = store.getStallUpgradeCost(def.id);
        return `
          <article class="info-card ${unlocked ? '' : 'is-locked'}">
            <div class="card-head">
              <div class="card-title-row">
                <span class="card-emoji">${def.emoji}</span>
                <div>
                  <strong>${escapeHtml(def.name)}</strong>
                  <small>Lt ${def.floor} • Min. ${reqStageTitle}</small>
                </div>
              </div>
              <span class="mini-badge badge-${unlocked ? 'green' : 'muted'}">${unlocked ? `Lv ${st.level}` : 'Tutup'}</span>
            </div>
            <div class="stat-chips">
              <span>Perawatan ${formatRp(def.baseUpkeepPerDay, true)}/hari</span>
              ${unlocked ? `<span>Omzet ${formatRp(st.revenueToday, true)}</span>` : `<span>Buka ${formatRp(def.unlockCost, true)}</span>`}
            </div>
            <div class="card-actions">
              ${
                unlocked
                  ? `
                    <button type="button" class="btn btn-sm" data-action="focus-stall" data-id="${def.id}">🎥 Lokasi</button>
                    <button type="button" class="btn btn-primary btn-sm" data-action="upgrade-stall" data-id="${def.id}" ${st.level >= 5 ? 'disabled' : ''}>
                      ${st.level >= 5 ? 'MAX' : `Upgrade (${formatRp(upCost, true)})`}
                    </button>
                  `
                  : `
                    <button type="button" class="btn btn-amber btn-sm" data-action="unlock-stall" data-id="${def.id}" ${stageReady ? '' : 'disabled'}>
                      ${stageReady ? `Buka (${formatRp(def.unlockCost, true)})` : `Butuh ${reqStageTitle}`}
                    </button>
                  `
              }
            </div>
          </article>
        `;
      }).join('')}
    </div>
  `;
}

function renderStallDetailPanel(store: GameStore, stallId: string): string {
  const def = STALLS.find((s) => s.id === stallId);
  const st = store.state.stalls[stallId];
  if (!def || !st) return `<div class="empty-box">Gerai tidak ditemukan.</div>`;
  const prods = PRODUCTS.filter((p) => p.stallId === stallId && p.minStage <= store.state.propertyStage);
  return `
    <div class="detail-hero">
      <div class="detail-big-emoji">${def.emoji}</div>
      <h2>${escapeHtml(def.name)}</h2>
      <div class="stat-chips centered">
        <span>Status: <b>${st.unlocked ? `Buka Lv ${st.level}` : 'Tutup'}</b></span>
        <span>Omzet Hari Ini: <b>${formatRp(st.revenueToday, true)}</b></span>
      </div>
      <div class="card-actions centered">
        <button type="button" class="btn btn-primary" data-action="open-panel" data-id="pos">🧾 Atur Harga &amp; Stok</button>
        <button type="button" class="btn btn-amber" data-action="open-panel" data-id="stalls">🏗️ Upgrade Gerai</button>
      </div>
    </div>
    ${
      prods.length > 0
        ? `<div class="card-grid">${prods
            .map((p) => {
              const ps = store.state.products[p.id];
              return `<div class="info-card"><strong>${p.emoji} ${escapeHtml(p.name)}</strong><div class="stat-chips"><span>Stok: <b>${ps.stock + ps.consignedStock}</b></span><span>Jual: <b>${formatRp(ps.sellPrice, true)}</b></span></div></div>`;
            })
            .join('')}</div>`
        : ''
    }
  `;
}

function renderPlotDetailPanel(store: GameStore, plotId: string): string {
  const plot = LAND_PLOTS.find((p) => p.id === plotId);
  if (!plot) return `<div class="empty-box">Kavling tidak ditemukan.</div>`;
  const owned = store.state.unlockedPlots.includes(plot.id);
  const locked = store.state.storyChapter < plot.minChapter;
  return `
    <div class="detail-hero">
      <div class="detail-big-emoji">${plot.emoji}</div>
      <h2>${escapeHtml(owned ? plot.buildingName : plot.name)}</h2>
      <div class="stat-chips centered">
        <span>Harga <b>${formatRp(plot.cost, true)}</b></span>
        <span>Ramai <b>+${Math.round(plot.trafficBonus * 100)}%</b></span>
        <span>Dividen <b>+${formatRp(plot.activeDividendPerDay, true)}/hari</b></span>
        <span>Reputasi <b>+${plot.reputationBonus}</b></span>
      </div>
      ${
        owned
          ? `<div class="event-resolution">✅ Kavling aktif menarik pengunjung kawasan</div>`
          : `
            <button type="button" class="btn btn-amber" data-action="buy-plot" data-id="${plot.id}" ${locked || store.state.cash < plot.cost ? 'disabled' : ''}>
              ${
                locked
                  ? `🔒 Terbuka di Bab ${plot.minChapter}`
                  : store.state.cash < plot.cost
                    ? `Kas kurang ${formatRp(plot.cost - store.state.cash, true)}`
                    : `Bangun Sekarang (${formatRp(plot.cost, true)}) 🏗️`
              }
            </button>
          `
      }
    </div>
  `;
}

function renderShopPanel(store: GameStore): string {
  const s = store.state;
  const available = PRODUCTS.filter((p) => p.minStage <= s.propertyStage && s.stalls[p.stallId]?.unlocked);
  const consignBanner = store.canTakeConsignment()
    ? `
      <div class="callout-card is-amber">
        <div class="callout-body">
          <strong>🤝 Titipan Agen (Tanpa Modal)</strong>
          <ul class="point-list compact">
            <li>+3 Es Teh &amp; +2 Gorengan langsung siap jual</li>
            <li>Cocok saat stok habis &amp; kas belum cukup</li>
          </ul>
        </div>
        <button type="button" class="btn btn-amber" data-action="take-consignment">Ambil (+5 Stok)</button>
      </div>
    `
    : '';

  return `
    ${consignBanner}
    <div class="menu-section">
      <div class="card-head">
        <h3>📦 Kulakan Stok</h3>
        <button type="button" class="btn btn-primary btn-sm" data-action="restock-all">Kulakan Semua Tipis</button>
      </div>
      <div class="card-grid" style="margin-top:10px;">
        ${available
          .map((p) => {
            const ps = s.products[p.id];
            const total = ps.stock + ps.consignedStock;
            const max = store.getMaxStock(p);
            return `
              <div class="info-card">
                <div class="card-head">
                  <strong>${p.emoji} ${escapeHtml(p.name)}</strong>
                  <span class="mono">${total}/${max}</span>
                </div>
                <div class="stat-chips">
                  <span>Grosir ${formatRp(p.wholesaleCost, true)}</span>
                  <span>Jual ${formatRp(ps.sellPrice, true)}</span>
                </div>
                <div class="card-actions">
                  <button type="button" class="btn btn-sm" data-action="restock" data-id="${p.id}" data-qty="5">+5 (${formatRp(p.wholesaleCost * 5, true)})</button>
                  <button type="button" class="btn btn-primary btn-sm" data-action="restock" data-id="${p.id}" data-qty="15">+15 (${formatRp(p.wholesaleCost * 15, true)})</button>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    </div>
    <div class="menu-section">
      <h3>🗺️ 7 Kavling Kawasan (Bab 4+)</h3>
      <div class="card-grid" style="margin-top:10px;">
        ${LAND_PLOTS.map((plot) => {
          const owned = s.unlockedPlots.includes(plot.id);
          return `
            <div class="info-card">
              <div class="card-head">
                <strong>${plot.emoji} ${escapeHtml(owned ? plot.buildingName : plot.name)}</strong>
                <span class="mini-badge badge-${owned ? 'green' : 'amber'}">${owned ? 'Dimiliki' : formatRp(plot.cost, true)}</span>
              </div>
              <div class="stat-chips">
                <span>Ramai +${Math.round(plot.trafficBonus * 100)}%</span>
                <span>+${formatRp(plot.activeDividendPerDay, true)}/hari</span>
              </div>
              <div class="card-actions">
                <button type="button" class="btn btn-sm" data-action="focus-plot" data-id="${plot.id}">🎥 Peta</button>
                ${
                  owned
                    ? ''
                    : `<button type="button" class="btn btn-amber btn-sm" data-action="buy-plot" data-id="${plot.id}" ${s.storyChapter < plot.minChapter ? 'disabled' : ''}>${s.storyChapter < plot.minChapter ? `Bab ${plot.minChapter}` : 'Bangun'}</button>`
                }
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function renderPartnersPanel(store: GameStore): string {
  const s = store.state;
  const unlockedStalls = STALLS.filter((def) => s.stalls[def.id]?.unlocked);
  return `
    <div class="menu-section">
      <ul class="point-list compact">
        <li>Kru berdiri di balik gerai &amp; bantu racik antrean otomatis</li>
        <li>Berjalan saat kamu online aktif &amp; stok tersedia</li>
      </ul>
    </div>
    <div class="card-grid">
      ${PARTNERS.map((p) => {
        const hired = s.hiredPartners.includes(p.id);
        const assigned = STALLS.find((st) => s.stalls[st.id]?.partnerId === p.id);
        return `
          <article class="info-card">
            <div class="card-head">
              <div class="card-title-row">
                <span class="card-emoji">${p.emoji}</span>
                <div>
                  <strong>${escapeHtml(p.name)}</strong>
                  <small>${escapeHtml(p.role)} • <span class="stars-inline">${'★'.repeat(p.stars)}</span></small>
                </div>
              </div>
              <span class="mini-badge badge-${hired ? 'green' : 'amber'}">${hired ? 'Aktif' : formatRp(p.hireCost, true)}</span>
            </div>
            <div class="stat-chips">
              <span>Gaji ${formatRp(p.salaryPerDay, true)}/hari</span>
              <span>Racik +${Math.round(p.serveSpeedBonus * 100)}%</span>
              <span>Rep +${p.repBonus}</span>
            </div>
            ${
              hired
                ? `
                  <label class="assign-label">
                    <span>Tugas:</span>
                    <select class="assign-select" data-action="assign-partner" data-id="${p.id}">
                      <option value="">Istirahat</option>
                      ${unlockedStalls
                        .map(
                          (st) =>
                            `<option value="${st.id}" ${assigned?.id === st.id ? 'selected' : ''}>${st.emoji} ${escapeHtml(st.shortName)}</option>`,
                        )
                        .join('')}
                    </select>
                  </label>
                `
                : `<button type="button" class="btn btn-primary btn-sm" data-action="hire-partner" data-id="${p.id}" ${s.storyChapter < 2 && s.propertyStage < 2 ? 'disabled' : ''}>Rekrut (${formatRp(p.hireCost, true)})</button>`
            }
          </article>
        `;
      }).join('')}
    </div>
  `;
}

function renderFacilitiesPanel(store: GameStore): string {
  const s = store.state;
  return `
    <div class="card-grid">
      ${FACILITIES.map((f) => {
        const owned = s.ownedFacilities.includes(f.id);
        const chips: string[] = [`Rawat ${formatRp(f.upkeepPerDay, true)}/hr`];
        if (f.trafficBoost) chips.push(`Ramai +${Math.round(f.trafficBoost * 100)}%`);
        if (f.repBoost) chips.push(`Rep +${f.repBoost}`);
        if (f.priceToleranceBoost) chips.push(`Toleransi +${Math.round(f.priceToleranceBoost * 100)}%`);
        if (f.stockCapBonus) chips.push(`Stok +${Math.round(f.stockCapBonus * 100)}%`);
        if (f.preventsTheft) chips.push('Anti Pungli');
        if (f.preventsOutage) chips.push('Anti Mati Lampu');
        return `
          <article class="info-card">
            <div class="card-head">
              <div class="card-title-row">
                <span class="card-emoji">${f.emoji}</span>
                <strong>${escapeHtml(f.name)}</strong>
              </div>
              <span class="mini-badge badge-${owned ? 'green' : 'amber'}">${owned ? 'Aktif' : formatRp(f.cost, true)}</span>
            </div>
            <div class="stat-chips">
              ${chips.map((c) => `<span>${c}</span>`).join('')}
            </div>
            ${
              owned
                ? `<span class="text-emerald" style="font-size:12px;font-weight:700;">✓ Terpasang di kawasan</span>`
                : `<button type="button" class="btn btn-primary btn-sm" data-action="buy-facility" data-id="${f.id}">Pasang (${formatRp(f.cost, true)})</button>`
            }
          </article>
        `;
      }).join('')}
    </div>
  `;
}

function renderDecorPanel(store: GameStore): string {
  const s = store.state;
  return `
    <div class="menu-section">
      <h3>🪧 Nama Papan Usaha</h3>
      <div class="rename-row">
        <input type="text" id="input-biz-name" class="text-input" maxlength="22" value="${escapeHtml(s.businessName)}" aria-label="Nama papan usaha" />
        <button type="button" class="btn btn-primary" data-action="rename-biz">Simpan</button>
      </div>
    </div>
    <div class="menu-section">
      <h3>✨ Ornamen &amp; Maskot</h3>
      <div class="card-grid" style="margin-top:8px;">
        <div class="info-card">
          <strong>🐈 Kucing Oren Maskot</strong>
          <div class="stat-chips"><span>Reputasi +3</span><span>Aktif di teras</span></div>
          <button type="button" class="btn btn-sm ${s.hasMascotCat ? '' : 'btn-amber'}" data-action="buy-decor" data-id="cat" ${s.hasMascotCat ? 'disabled' : ''}>${s.hasMascotCat ? '✓ Aktif' : 'Adopsi (Rp 900rb)'}</button>
        </div>
        <div class="info-card">
          <strong>🏮 Lampu Gantung</strong>
          <div class="stat-chips"><span>Menyala sore–malam</span></div>
          <button type="button" class="btn btn-sm ${s.hasFairyLights ? '' : 'btn-amber'}" data-action="buy-decor" data-id="lights" ${s.hasFairyLights ? 'disabled' : ''}>${s.hasFairyLights ? '✓ Aktif' : 'Pasang (Rp 1,2jt)'}</button>
        </div>
        <div class="info-card">
          <strong>💡 Neon Sign Atap</strong>
          <div class="stat-chips"><span>Papan neon menyala malam</span></div>
          <button type="button" class="btn btn-sm ${s.hasRoofNeon ? '' : 'btn-amber'}" data-action="buy-decor" data-id="neon" ${s.hasRoofNeon ? 'disabled' : ''}>${s.hasRoofNeon ? '✓ Aktif' : 'Pasang (Rp 2,4jt)'}</button>
        </div>
      </div>
    </div>
    <div class="menu-section">
      <h3>🎨 Tema Warna Ruko</h3>
      <div class="theme-grid" style="margin-top:8px;">
        ${DECOR_THEMES.map((t) => {
          const owned = s.ownedThemes.includes(t.id);
          const active = s.decorThemeId === t.id;
          return `
            <div class="theme-card ${active ? 'is-active' : ''}">
              <strong>${escapeHtml(t.name)}</strong>
              <div class="theme-swatches">
                <span style="background:${t.wallColor}"></span>
                <span style="background:${t.trimColor}"></span>
                <span style="background:${t.roofColor}"></span>
                <span style="background:${t.accentColor}"></span>
              </div>
              <button type="button" class="btn btn-sm ${active ? '' : 'btn-primary'}" data-action="apply-theme" data-id="${t.id}" ${active ? 'disabled' : ''}>
                ${active ? '✓ Aktif' : owned ? 'Pakai' : `Beli (${formatRp(t.cost, true)})`}
              </button>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function renderMissionsPanel(store: GameStore): string {
  const s = store.state;
  const readyMissions = store.getClaimableMissions();
  const readyCount = readyMissions.length;
  const totalReadyCash = readyMissions.reduce((acc, m) => acc + m.rewardCash, 0);
  const totalReadyXp = readyMissions.reduce((acc, m) => acc + m.rewardXp, 0);
  const claimedTotal = s.claimedMissions.length;

  const summaryBarHtml = `
    <div class="missions-summary-bar ${readyCount > 0 ? 'is-has-ready' : ''}">
      <div class="missions-summary-info">
        <div class="missions-summary-head">
          <strong>Progres Misi</strong>
          <span class="mini-badge badge-${claimedTotal >= MISSIONS.length ? 'green' : 'emerald'}">${claimedTotal}/${MISSIONS.length} Tuntas</span>
        </div>
        ${
          readyCount > 0
            ? `<span class="missions-summary-reward">Siap klaim: +${formatRp(totalReadyCash, true)} • +${totalReadyXp} XP</span>`
            : `<span class="missions-summary-sub">${claimedTotal >= MISSIONS.length ? '🏆 Semua misi tuntas!' : 'Selesaikan target Bab aktif'}</span>`
        }
      </div>
      <button
        type="button"
        class="btn ${readyCount > 0 ? 'btn-amber' : ''} missions-claim-all-btn"
        data-action="claim-all-missions"
        ${readyCount === 0 ? 'disabled' : ''}
      >
        ${readyCount > 0 ? `🎁 Klaim Semua (${readyCount})` : 'Klaim Semua (0)'}
      </button>
    </div>
  `;

  const chaptersHtml = STORY_CHAPTERS.map((ch) => {
    const isDone = ch.chapter < s.storyChapter;
    const isActive = ch.chapter === s.storyChapter;
    const isLocked = ch.chapter > s.storyChapter;
    const chMissions = MISSIONS.filter((m) => m.chapter === ch.chapter);

    return `
      <section class="chapter-card ${isActive ? 'is-active' : isDone ? 'is-done' : 'is-locked'}">
        <div class="chapter-head">
          <div class="chapter-head-title">
            <span class="mini-badge badge-${isActive ? 'green' : isDone ? 'emerald' : 'muted'}">${ch.badge}</span>
            <strong>${escapeHtml(ch.title)}</strong>
          </div>
          ${
            !isLocked
              ? `<button type="button" class="btn btn-xs" data-action="replay-chapter" data-id="${ch.chapter}">🎬 Dialog</button>`
              : `<span class="muted-note">🔒 Terkunci</span>`
          }
        </div>
        ${
          !isLocked
            ? `
              <div class="mission-list">
                ${chMissions
                  .map((m) => {
                    const claimed = s.claimedMissions.includes(m.id);
                    const cur = store.getMissionProgress(m.metric);
                    const ready = !claimed && cur >= m.target;
                    const pct = Math.min(100, Math.round((cur / m.target) * 100));
                    return `
                      <div class="mission-row ${ready ? 'is-ready' : ''} ${claimed ? 'is-claimed' : ''}">
                        <span class="card-emoji">${m.emoji}</span>
                        <div class="mission-body">
                          <div class="mission-top">
                            <strong>${escapeHtml(m.title)}</strong>
                            <span class="mission-reward">+${formatRp(m.rewardCash, true)} • +${m.rewardXp} XP</span>
                          </div>
                          <p>${escapeHtml(m.description)}</p>
                          <div class="progress-bar"><span class="progress-fill bar-green" style="width:${pct}%"></span></div>
                        </div>
                        ${
                          claimed
                            ? `<span class="mini-badge badge-green">✓</span>`
                            : ready
                              ? `<button type="button" class="btn btn-primary btn-sm" data-action="claim-mission" data-id="${m.id}" aria-label="Klaim ${escapeHtml(m.title)}">Klaim</button>`
                              : `<span class="mono mission-ratio">${Math.min(Math.round(cur), m.target)}/${m.target}</span>`
                        }
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            `
            : `<p class="muted-note">${escapeHtml(ch.subtitle)}</p>`
        }
      </section>
    `;
  }).join('');

  return `${summaryBarHtml}<div class="chapter-list">${chaptersHtml}</div>`;
}

/**
 * Drama Warga Distrik Kalibaru — Auto-Clear Resolved Dramas!
 * Displays ONLY active unresolved dramas (newest first). The moment a player resolves one,
 * it disappears immediately so new dramas stand out cleanly at the top.
 */
function renderEventsPanel(store: GameStore): string {
  const activeEvents = store.getActiveDramaEvents();
  if (activeEvents.length === 0) {
    return `
      <div class="empty-box empty-drama">
        <div class="empty-emoji" aria-hidden="true">✨</div>
        <strong>Semua Drama Warga Beres!</strong>
        <ul class="point-list compact centered-points">
          <li>Drama yang sudah ditangani otomatis dibersihkan</li>
          <li>Kabar baru dari warga Kalibaru langsung tampil di sini</li>
        </ul>
      </div>
    `;
  }

  return `
    <div class="event-list">
      ${activeEvents
        .map(
          (ev) => `
        <article class="menu-section drama-card">
          <div class="card-head">
            <div class="card-title-row">
              <span class="card-emoji">${ev.emoji}</span>
              <div>
                <strong>${escapeHtml(ev.title)}</strong>
                <small>${escapeHtml(ev.sender)} • Hari ${ev.dayCreated}</small>
              </div>
            </div>
            <span class="mini-badge badge-amber">Baru</span>
          </div>
          <p class="drama-body">${escapeHtml(ev.body)}</p>
          <div class="choice-list">
            ${ev.choices
              .map(
                (c, idx) => `
              <button type="button" class="choice-btn tone-${c.tone}" data-action="resolve-event" data-id="${ev.uid}" data-choice="${idx}">
                <strong>${escapeHtml(c.label)}</strong>
                <small>${escapeHtml(c.hint)}</small>
              </button>
            `,
              )
              .join('')}
          </div>
        </article>
      `,
        )
        .join('')}
    </div>
  `;
}

function renderInvestPanel(store: GameStore): string {
  const s = store.state;
  if (s.storyChapter < 4) {
    return `<div class="empty-box"><strong>📈 Terbuka Mulai Bab 4</strong><p class="muted-note">Bangun Menara 3 Lantai untuk membuka Pasar Modal.</p></div>`;
  }
  return `
    <div class="card-grid">
      ${MARKET_ASSETS.map((a) => {
        const m = s.market[a.id];
        const diff = m.price - m.prevPrice;
        const pct = m.prevPrice > 0 ? (diff / m.prevPrice) * 100 : 0;
        return `
          <article class="info-card">
            <div class="card-head">
              <strong>${a.emoji} ${a.ticker}</strong>
              <div class="market-price">
                <strong class="mono">${formatRp(m.price, true)}</strong>
                <small class="${diff >= 0 ? 'text-green' : 'text-red'}">${diff >= 0 ? '▲' : '▼'} ${formatPct(Math.abs(pct))}</small>
              </div>
            </div>
            <div class="stat-chips">
              <span>${escapeHtml(a.name)}</span>
              <span>Milik: <b>${m.ownedQty}</b> (${formatRp(m.ownedQty * m.price, true)})</span>
            </div>
            <div class="card-actions">
              <button type="button" class="btn btn-primary btn-sm" data-action="trade-market" data-id="${a.id}" data-qty="1">Beli 1</button>
              <button type="button" class="btn btn-sm" data-action="trade-market" data-id="${a.id}" data-qty="-1" ${m.ownedQty < 1 ? 'disabled' : ''}>Jual 1</button>
            </div>
          </article>
        `;
      }).join('')}
    </div>
  `;
}

function renderLoansPanel(store: GameStore): string {
  const s = store.state;
  return `
    ${
      s.loans.length > 0
        ? `
      <div class="menu-section">
        <h3>📋 Pinjaman Aktif</h3>
        ${s.loans
          .map(
            (l) => `
          <div class="log-row" style="margin-top:6px;">
            <span><b>${escapeHtml(l.name)}</b> • Sisa ${l.daysLeft} hr (${formatRp(l.dailyInstallment, true)}/hr)</span>
            <button type="button" class="btn btn-primary btn-sm" data-action="repay-loan" data-id="${l.id}">Lunasi (${formatRp(l.remainingTotal, true)})</button>
          </div>
        `,
          )
          .join('')}
      </div>
    `
        : ''
    }
    <div class="card-grid">
      ${LOAN_OFFERS.map((o) => {
        const locked = s.storyChapter < o.minChapter;
        return `
          <article class="info-card">
            <div class="card-head">
              <strong>${o.emoji} ${escapeHtml(o.name)}</strong>
              <span class="mini-badge badge-amber">${escapeHtml(o.riskTag)}</span>
            </div>
            <div class="stat-chips">
              <span>Plafon <b>${formatRp(o.principal, true)}</b></span>
              <span>Tenor <b>${o.termDays} hari</b></span>
            </div>
            <button type="button" class="btn btn-primary btn-sm" data-action="take-loan" data-id="${o.id}" ${locked ? 'disabled' : ''}>
              ${locked ? `🔒 Bab ${o.minChapter}` : `Ajukan (${formatRp(o.principal, true)})`}
            </button>
          </article>
        `;
      }).join('')}
    </div>
  `;
}

function renderLeaderboardPanel(store: GameStore): string {
  const rows = store.getLeaderboard();
  return `
    <div class="rank-list">
      ${rows
        .map(
          (r, i) => `
        <div class="rank-row ${r.isPlayer ? 'is-player' : ''}">
          <span class="rank-num">#${i + 1}</span>
          <span class="card-emoji">${r.emoji}</span>
          <div class="rank-info">
            <strong>${escapeHtml(r.name)} ${r.isPlayer ? '(KAMU)' : ''}</strong>
            <small>${escapeHtml(r.area)}</small>
          </div>
          <strong class="mono">${formatRp(r.assets, true)}</strong>
        </div>
      `,
        )
        .join('')}
    </div>
  `;
}

function renderFinancePanel(store: GameStore): string {
  const s = store.state;
  return `
    <div class="finance-summary">
      <div><span>Kas Tunai</span><strong class="mono text-green">${formatRp(s.cash)}</strong></div>
      <div><span>Total Aset Bersih</span><strong class="mono">${formatRp(store.getTotalAssets())}</strong></div>
      <div><span>Omzet Hari Ini</span><strong class="mono">${formatRp(s.todaySalesRevenue)}</strong></div>
      <div><span>Kulakan Hari Ini</span><strong class="mono text-red">-${formatRp(s.todayWholesaleSpend)}</strong></div>
      <div><span>Dividen Kavling / Hari</span><strong class="mono text-emerald">+${formatRp(store.getDailyDividendIncome())}</strong></div>
      <div><span>Perawatan &amp; Gaji / Hari</span><strong class="mono text-red">-${formatRp(store.getDailyUpkeep())}</strong></div>
      <div><span>Total Transaksi</span><strong class="mono">${s.totalSalesCount}x</strong></div>
    </div>
    ${
      s.reports.length > 0
        ? `
      <h3 class="section-heading">📊 Riwayat Harian</h3>
      <div class="log-list">
        ${s.reports
          .map(
            (r) => `
          <div class="log-row">
            <span class="log-time">B${r.month}·H${r.day}</span>
            <span>${r.itemsSold} pcs (${formatRp(r.salesRevenue, true)})</span>
            <span class="${r.netProfit >= 0 ? 'log-rev' : 'text-red mono'}">${formatSignedRp(r.netProfit, true)}</span>
          </div>
        `,
          )
          .join('')}
      </div>
    `
        : ''
    }
  `;
}

function renderInfoPanel(store: GameStore): string {
  const s = store.state;
  const stageDef = PROPERTY_STAGES[s.propertyStage] ?? PROPERTY_STAGES[0];
  const chDef = STORY_CHAPTERS[s.storyChapter] ?? STORY_CHAPTERS[0];
  return `
    <div class="menu-section">
      <h3>📖 ${chDef.badge}: ${escapeHtml(chDef.title)}</h3>
      <div class="finance-summary" style="margin-top:8px;">
        <div><span>Tahap Properti</span><strong>${stageDef.emoji} ${escapeHtml(stageDef.shortName)}</strong></div>
        <div><span>Reputasi</span><strong>⭐ ${Math.round(s.reputation)}</strong></div>
        <div><span>Waktu Aktif</span><strong class="mono">${Math.floor(s.totalActiveSeconds / 60)}m ${Math.floor(s.totalActiveSeconds % 60)}d</strong></div>
        <div><span>Auto-Save</span><strong class="text-emerald">✓ Aktif (Lanjut kapan saja)</strong></div>
      </div>
      <div class="card-actions" style="margin-top:12px;">
        <button type="button" class="btn btn-primary btn-sm" data-action="replay-chapter" data-id="${s.storyChapter}">🎬 Dialog Bab Ini</button>
        <button type="button" class="btn btn-sm" data-action="open-panel" data-id="missions">📖 Misi 6 Bab</button>
      </div>
    </div>
  `;
}

function renderMenuPanel(store: GameStore, fps: number): string {
  const q = store.state.graphicsQuality;
  const musicVolPct = Math.round(bgm.volume * 100);
  return `
    <div class="menu-section">
      <h3>🎵 Musik &amp; Suara</h3>
      <div class="card-actions" style="margin-top:8px;">
        <button type="button" class="btn btn-sm ${bgm.enabled ? 'btn-primary' : ''}" data-action="toggle-music">
          ${bgm.enabled ? '🎵 Musik: Aktif' : '🔇 Musik: Mati'}
        </button>
        <button type="button" class="btn btn-sm ${store.state.soundEnabled ? 'btn-primary' : ''}" data-action="toggle-sound">
          ${store.state.soundEnabled ? '🔊 Efek Suara: Aktif' : '🔇 Efek Suara: Mati'}
        </button>
      </div>
      <div class="price-row" style="margin-top:10px;">
        <div class="price-labels">
          <span>Volume Musik Nusantara</span>
          <strong class="mono" id="music-vol-label">${musicVolPct}%</strong>
        </div>
        <input
          type="range"
          class="price-slider"
          min="0"
          max="100"
          step="5"
          value="${musicVolPct}"
          data-action="music-volume"
          aria-label="Volume musik latar"
        />
      </div>
    </div>
    <div class="menu-section">
      <div class="card-head">
        <h3>🖥️ Grafis</h3>
        <span class="mini-badge badge-emerald">⚡ ${fps} FPS</span>
      </div>
      <div class="card-actions" style="margin-top:8px;">
        <button type="button" class="btn btn-sm ${q === 'low' ? 'btn-primary' : ''}" data-action="set-quality" data-id="low">Hemat</button>
        <button type="button" class="btn btn-sm ${q === 'balanced' ? 'btn-primary' : ''}" data-action="set-quality" data-id="balanced">Seimbang</button>
        <button type="button" class="btn btn-sm ${q === 'ultra' ? 'btn-primary' : ''}" data-action="set-quality" data-id="ultra">Ultra</button>
      </div>
    </div>
    <div class="menu-section">
      <h3>🎥 Kamera</h3>
      <div class="card-actions" style="margin-top:8px;">
        <button type="button" class="btn btn-sm" data-action="cam-preset" data-id="isometric">Isometrik</button>
        <button type="button" class="btn btn-sm" data-action="cam-preset" data-id="front">Depan</button>
        <button type="button" class="btn btn-sm" data-action="cam-preset" data-id="top">Atas</button>
        <button type="button" class="btn btn-sm" data-action="cam-preset" data-id="side">Samping</button>
      </div>
    </div>
    <div class="menu-section">
      <div class="card-head">
        <h3>💾 Penyimpanan Otomatis</h3>
        <span class="mini-badge badge-green">✓ Tersimpan ${formatSavedTime(store.lastSavedAt)}</span>
      </div>
      <ul class="point-list compact" style="margin:6px 0 10px;">
        <li>Progres tersimpan otomatis setiap aksi &amp; tiap 8 detik</li>
        <li>Buka lagi besok langsung lanjut dari progres terakhir</li>
      </ul>
      <div class="card-actions">
        <button type="button" class="btn btn-primary btn-sm" data-action="manual-save">💾 Simpan Sekarang</button>
        <button type="button" class="btn btn-danger btn-sm" data-action="reset-game">🔄 Ulang Rp 0</button>
      </div>
    </div>
  `;
}
