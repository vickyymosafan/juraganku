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
        title: 'Kasir Aktif, Harga & Stok',
        subtitle: 'Layani pesanan, atur harga jual sesuai cuaca, dan pantau struk live',
      };
    case 'stalls':
      return {
        icon: stageDef.emoji,
        title: 'Evolusi Lapak & Gerai',
        subtitle: `Tahap sekarang: ${stageDef.title} • Kembangkan dari Gerobak hingga Menara 3 Lantai`,
      };
    case 'stall-detail': {
      const def = STALLS.find((s) => s.id === selectedId);
      return {
        icon: def?.emoji ?? '🏬',
        title: def?.name ?? 'Detail Gerai',
        subtitle: def?.description ?? '',
      };
    }
    case 'plot-detail': {
      const p = LAND_PLOTS.find((x) => x.id === selectedId);
      return {
        icon: p?.emoji ?? '🏗️',
        title: p ? (store.state.unlockedPlots.includes(p.id) ? p.buildingName : `DIJUAL: ${p.name}`) : 'Kavling Tanah',
        subtitle: p?.description ?? '',
      };
    }
    case 'partners':
      return {
        icon: '👨‍🍳',
        title: 'Kru & Mitra Gerai',
        subtitle: 'Kru berdiri di balik konter & membantu melayani antrean saat kamu aktif online',
      };
    case 'facilities':
      return {
        icon: '🛠️',
        title: 'Fasilitas & Modernisasi Kawasan',
        subtitle: 'Tingkatkan kenyamanan, keamanan, kapasitas gudang & toleransi harga',
      };
    case 'invest':
      return {
        icon: '📈',
        title: 'Pasar Modal Live',
        subtitle: `Portofolio aktif: ${formatRp(store.getInvestmentPortfolioValue(), true)} • Terbuka mulai Bab 4`,
      };
    case 'loans':
      return {
        icon: '💳',
        title: 'Pinjaman Modal UMKM & Bank',
        subtitle: 'Tersedia mulai Bab 2 — jaga arus kas agar cicilan harian lancar',
      };
    case 'shop':
      return {
        icon: '🛒',
        title: 'Pasar Grosir & Titipan Agen',
        subtitle: 'Kulakan stok mandiri pakai untung jualan, atau ambil Titipan Agen saat kas Rp 0',
      };
    case 'decor':
      return {
        icon: '✨',
        title: 'Hias Kawasan & Papan Nama',
        subtitle: 'Ubah warna bangunan, lampu gantung, neon atap & maskot kucing',
      };
    case 'missions':
      return {
        icon: '📖',
        title: 'Jurnal Cerita 6 Bab & 18 Misi',
        subtitle: `Bab ${store.state.storyChapter}/5 • Ikuti alur dari Rp 0 menuju Legenda Distrik Kalibaru`,
      };
    case 'events':
      return {
        icon: '💬',
        title: 'Drama Warga Distrik Kalibaru',
        subtitle: 'Setiap keputusan memengaruhi kas, reputasi, dan arus pengunjung',
      };
    case 'leaderboard':
      return {
        icon: '🏆',
        title: 'Peringkat Juragan Distrik Kalibaru',
        subtitle: 'Semua mulai dari Rp 0 — lampaui 6 Taipan Rival lewat kerja keras!',
      };
    case 'finance':
      return {
        icon: '💵',
        title: 'Laporan Keuangan & Aset',
        subtitle: `Total Aset Bersih: ${formatRp(store.getTotalAssets(), false)}`,
      };
    case 'info':
      return {
        icon: '🏪',
        title: store.state.businessName,
        subtitle: `Bab ${store.state.storyChapter}/5 • Level ${store.state.level} • ${store.state.ownerTitle}`,
      };
    case 'menu':
      return {
        icon: '⚙️',
        title: 'Pengaturan Grafis, Kamera & Save',
        subtitle: 'Optimalkan FPS, atur sudut kamera, dan kelola data permainan',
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
      return renderMenuPanel(ctx.store);
  }
}

const WEATHER_LABELS: Record<WeatherType, string> = {
  sunny: '☀️ Cerah (Es Teh & Kopi +15%)',
  cloudy: '⛅ Berawan (Gorengan & Bakso +20%)',
  hot: '🥵 Panas Terik (Es Teh +65%, Galon +45%)',
  rain: '🌧️ Hujan Deras (Gorengan, Indomie & Bakso laris!)',
};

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
    { id: 'all', label: `Aktif (${availableProducts.length})` },
    { id: 'kuliner', label: '☕ Kuliner' },
    { id: 'ritel', label: '🛒 Ritel' },
    { id: 'jasa', label: '💈 Jasa' },
    { id: 'low', label: `⚠️ Tipis (${lowCount})` },
    { id: 'log', label: `🧾 Struk (${s.salesLog.length})` },
  ];

  const consignHtml = store.canTakeConsignment()
    ? `
      <div class="info-banner" style="background:#fffbeb;border-color:#f59e0b;margin-bottom:12px;">
        <strong>🤝 Stok Habis &amp; Kas Belum Cukup Kulakan?</strong>
        <p style="margin:4px 0 8px;">Ambil paket <b>Titipan Agen (+3 Es Teh &amp; +2 Gorengan)</b> tanpa biaya awal. Saat kamu berhasil menjualnya secara aktif, laba murni langsung masuk kas!</p>
        <button type="button" class="btn btn-amber btn-sm" data-action="take-consignment">Ambil Titipan Agen (+5 Stok)</button>
      </div>
    `
    : '';

  const kpiHtml = `
    ${consignHtml}
    <div class="kpi-grid">
      <div class="kpi-card">
        <span class="kpi-label">Omzet Jual Hari Ini</span>
        <strong class="kpi-val text-green">${formatRp(s.todaySalesRevenue, true)}</strong>
        <span class="kpi-sub">${s.todayItemsSold} porsi terjual aktif</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Laba Bersih Produk</span>
        <strong class="kpi-val text-emerald">${formatRp(todayProfit, true)}</strong>
        <span class="kpi-sub">Traffic x${store.getTrafficMultiplier().toFixed(2)}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Cuaca &amp; Tren Pasar</span>
        <strong class="kpi-val kpi-val-sm">${WEATHER_LABELS[s.weather]}</strong>
        <span class="kpi-sub">Atur harga jual sesuai tren!</span>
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
            ? `⚡ Promo Aktif (${Math.ceil(s.flashSaleTimer)}d)`
            : s.flashSaleCooldown > 0
              ? `⏳ Cooldown (${Math.ceil(s.flashSaleCooldown)}d)`
              : '⚡ Promo Ramai 2x'
        }</button>
      </div>
    </div>
  `;

  if (posFilter === 'log') {
    if (s.salesLog.length === 0) {
      return `${kpiHtml}<div class="empty-box">Belum ada transaksi tercatat. Klik pelanggan yang mengantre di depan lapak atau di panel Antrean Pembeli sebelah kanan!</div>`;
    }
    return `
      ${kpiHtml}
      <div class="log-list">
        ${s.salesLog
          .map(
            (l) => `
          <div class="log-row">
            <span class="log-time">${escapeHtml(l.timeText)}</span>
            <span class="mini-badge badge-${l.customerType === 'vip' ? 'amber' : l.customerType === 'ojol' ? 'green' : 'slate'}">${l.customerType.toUpperCase()}</span>
            <span>${l.emoji} <b>${escapeHtml(l.customerName)}</b> beli ${l.qty}x ${escapeHtml(l.productName)}${l.wasConsigned ? ' <em>(Titipan)</em>' : ''}</span>
            <span class="log-rev">+${formatRp(l.totalRevenue)}</span>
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
            <article class="product-card">
              <div class="card-head">
                <div class="card-title-row">
                  <span class="card-emoji">${p.emoji}</span>
                  <div>
                    <strong>${escapeHtml(p.name)}</strong>
                    <small>Grosir ${formatRp(p.wholesaleCost)} • Laba/pcs <b class="text-green">+${formatRp(margin)}</b></small>
                  </div>
                </div>
                <span class="mini-badge badge-${demand.tone === 'good' ? 'green' : demand.tone === 'warn' ? 'amber' : 'red'}">${demand.tag}</span>
              </div>
              <div class="stock-row">
                <span>Stok: <b>${ps.stock}</b> milik${ps.consignedStock > 0 ? ` + <b>${ps.consignedStock}</b> titipan` : ''} / ${maxCap}</span>
                <span>Laku hari ini: <b>${ps.soldToday}</b></span>
              </div>
              <div class="progress-bar"><span style="width:${stockPct}%"></span></div>
              <div class="price-control">
                <div class="price-labels">
                  <span>Harga Jual</span>
                  <strong class="mono">${formatRp(ps.sellPrice)}</strong>
                </div>
                <input
                  type="range"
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
      <div class="menu-section" style="border-color:#f59e0b;background:#fffbeb;">
        <h3>🛒 Langkah Evolusi 1: Tebus Gerobak Pak Harjo</h3>
        <p class="muted-note">Saat ini kamu masih meminjam gerobak Pak Harjo. Kumpulkan <b>${formatRp(CART_BUYOUT_COST)}</b> dari hasil jualan aktif untuk menebusnya dan membuka <b>Bab 1 (Warung Tenda)</b>!</p>
        <div class="card-actions" style="margin-top:10px;">
          <button type="button" class="btn btn-amber" data-action="buyout-cart" ${canBuy ? '' : 'disabled'}>
            ${canBuy ? `Tebus Gerobak Sekarang (${formatRp(CART_BUYOUT_COST, true)})` : `Kumpulkan ${formatRp(CART_BUYOUT_COST - s.cash, true)} lagi`}
          </button>
        </div>
      </div>
    `;
  } else if (nextStage) {
    const chapterOk = s.storyChapter >= nextStage.minChapter;
    const cashOk = s.cash >= nextStage.cost;
    evolutionHero = `
      <div class="menu-section" style="border-color:#16a34a;background:#f0fdf4;">
        <h3>${nextStage.emoji} Naik Kelas Berikutnya: ${escapeHtml(nextStage.title)}</h3>
        <p class="muted-note">${escapeHtml(nextStage.description)}</p>
        <p class="muted-note" style="margin-top:4px;"><b>Perubahan Tampilan:</b> ${escapeHtml(nextStage.visualSummary)}</p>
        <div class="card-actions" style="margin-top:10px;">
          <button type="button" class="btn btn-primary" data-action="upgrade-stage" ${chapterOk && cashOk ? '' : 'disabled'}>
            ${
              !chapterOk
                ? `🔒 Selesaikan misi Bab ${nextStage.minChapter - 1} dulu`
                : cashOk
                  ? `Bangun ${escapeHtml(nextStage.shortName)} (${formatRp(nextStage.cost, true)}) 🚀`
                  : `Kas kurang ${formatRp(nextStage.cost - s.cash, true)}`
            }
          </button>
        </div>
      </div>
    `;
  } else {
    evolutionHero = `
      <div class="menu-section" style="border-color:#16a34a;background:#ecfdf5;">
        <h3>🏙️ Menara Komersial 3 Lantai Berdiri Megah!</h3>
        <p class="muted-note">Gedung utamamu sudah mencapai tahap puncak (${curStage.title}). Fokus kuasai 7 kavling di sekeliling Distrik Kalibaru!</p>
      </div>
    `;
  }

  return `
    ${evolutionHero}
    <h3 style="margin:12px 0 8px;">Daftar Gerai Gedung Utama (9 Gerai)</h3>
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
                  <small>Lantai ${def.floor} • Min. ${reqStageTitle}</small>
                </div>
              </div>
              <span class="mini-badge badge-${unlocked ? 'green' : 'slate'}">${unlocked ? `Lv ${st.level}` : 'Tutup'}</span>
            </div>
            <p class="muted-note">${escapeHtml(def.description)}</p>
            <div class="card-actions">
              ${
                unlocked
                  ? `
                    <button type="button" class="btn btn-sm" data-action="focus-stall" data-id="${def.id}">🎥 Lihat Lokasi</button>
                    <button type="button" class="btn btn-primary btn-sm" data-action="upgrade-stall" data-id="${def.id}" ${st.level >= 5 ? 'disabled' : ''}>
                      ${st.level >= 5 ? 'MAX' : `Upgrade (${formatRp(upCost, true)})`}
                    </button>
                  `
                  : `
                    <button type="button" class="btn btn-amber btn-sm" data-action="unlock-stall" data-id="${def.id}" ${stageReady ? '' : 'disabled'}>
                      ${stageReady ? `Buka Gerai (${formatRp(def.unlockCost, true)})` : `Bangun ${reqStageTitle} dulu`}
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
      <p class="muted-note">${escapeHtml(def.description)}</p>
      <div class="detail-meta-row">
        <span>Status: <b>${st.unlocked ? `Buka (Lv ${st.level})` : 'Belum Dibuka'}</b></span>
        <span>Omzet Hari Ini: <b>${formatRp(st.revenueToday, true)}</b></span>
      </div>
      <div class="card-actions" style="justify-content:center;margin-bottom:14px;">
        <button type="button" class="btn btn-primary" data-action="open-panel" data-id="pos">🧾 Kelola Harga &amp; Stok</button>
        <button type="button" class="btn btn-amber" data-action="open-panel" data-id="stalls">⛺ Evolusi &amp; Upgrade</button>
      </div>
    </div>
    ${
      prods.length > 0
        ? `<div class="product-grid">${prods
            .map((p) => {
              const ps = store.state.products[p.id];
              return `<div class="info-card"><strong>${p.emoji} ${escapeHtml(p.name)}</strong><small>Stok: ${ps.stock + ps.consignedStock} • Harga: ${formatRp(ps.sellPrice)}</small></div>`;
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
      <p class="muted-note">${escapeHtml(plot.description)}</p>
      <div class="detail-meta-row">
        <span>Harga: <b>${formatRp(plot.cost, true)}</b></span>
        <span>Traffic: <b>+${Math.round(plot.trafficBonus * 100)}%</b></span>
        <span>Bagi Hasil Hari Aktif: <b>+${formatRp(plot.activeDividendPerDay, true)}</b></span>
        <span>Reputasi: <b>+${plot.reputationBonus}</b></span>
      </div>
      ${
        owned
          ? `<div class="event-resolution">✅ Kavling ini sudah aktif berdiri di kawasanmu dan menarik pengunjung!</div>`
          : `
            <button type="button" class="btn btn-amber" data-action="buy-plot" data-id="${plot.id}" ${locked || store.state.cash < plot.cost ? 'disabled' : ''}>
              ${
                locked
                  ? `🔒 Terbuka di Bab ${plot.minChapter} (Bangun Menara 3 Lantai dulu)`
                  : store.state.cash < plot.cost
                    ? `Kas kurang ${formatRp(plot.cost - store.state.cash, true)}`
                    : `Beli & Bangun Sekarang (${formatRp(plot.cost, true)}) 🏗️`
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
      <div class="menu-section" style="border-color:#f59e0b;background:#fffbeb;">
        <h3>🤝 Paket Penyelamat Anti-Softlock: Titipan Agen</h3>
        <p class="muted-note">Kas belum cukup kulakan dan semua stok kosong? Ambil <b>+3 Es Teh &amp; +2 Gorengan</b> secara konsinyasi (tanpa uang muka). Harga pokok dipotong otomatis saat terjual aktif dan labanya masuk kasmu!</p>
        <button type="button" class="btn btn-amber" style="margin-top:8px;" data-action="take-consignment">Ambil Titipan Agen (+5 Stok)</button>
      </div>
    `
    : '';

  return `
    ${consignBanner}
    <div class="menu-section">
      <div class="card-head">
        <h3>📦 Kulakan Stok Grosir</h3>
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
                <small class="muted-note">Grosir ${formatRp(p.wholesaleCost)}/pcs • Jual ${formatRp(ps.sellPrice)}/pcs</small>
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
      <h3>🗺️ Daftar 7 Kavling Ekspansi (Terbuka Mulai Bab 4)</h3>
      <div class="card-grid" style="margin-top:10px;">
        ${LAND_PLOTS.map((plot) => {
          const owned = s.unlockedPlots.includes(plot.id);
          return `
            <div class="info-card">
              <div class="card-head">
                <strong>${plot.emoji} ${escapeHtml(owned ? plot.buildingName : plot.name)}</strong>
                <span class="mini-badge badge-${owned ? 'green' : 'amber'}">${owned ? 'Dimiliki' : formatRp(plot.cost, true)}</span>
              </div>
              <small class="muted-note">${escapeHtml(plot.description)}</small>
              <div class="card-actions">
                <button type="button" class="btn btn-sm" data-action="focus-plot" data-id="${plot.id}">🎥 Lihat di Peta</button>
                ${
                  owned
                    ? ''
                    : `<button type="button" class="btn btn-amber btn-sm" data-action="buy-plot" data-id="${plot.id}" ${s.storyChapter < plot.minChapter ? 'disabled' : ''}>${s.storyChapter < plot.minChapter ? `Bab ${plot.minChapter}` : 'Beli & Bangun'}</button>`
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
      <p class="muted-note">Kru yang direkrut akan berdiri <b>langsung</b> di balik konter dan membantu melayani antrean pelanggan reguler <b>hanya selama kamu aktif online &amp; membuka tab</b>. Pastikan stok selalu terisi!</p>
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
            <p class="muted-note">${escapeHtml(p.trait)}</p>
            <small class="muted-note">Gaji harian: <b>${formatRp(p.salaryPerDay, true)}</b> • Kecepatan racik +${Math.round(p.serveSpeedBonus * 100)}%</small>
            ${
              hired
                ? `
                  <label class="assign-label" style="margin-top:6px;">
                    <span>Tugas Gerai:</span>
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
                : `<button type="button" class="btn btn-primary btn-sm" style="margin-top:6px;" data-action="hire-partner" data-id="${p.id}" ${s.storyChapter < 2 && s.propertyStage < 2 ? 'disabled' : ''}>Rekrut (${formatRp(p.hireCost, true)})</button>`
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
        return `
          <article class="info-card">
            <div class="card-head">
              <div class="card-title-row">
                <span class="card-emoji">${f.emoji}</span>
                <div>
                  <strong>${escapeHtml(f.name)}</strong>
                  <small>Perawatan ${formatRp(f.upkeepPerDay, true)}/hari</small>
                </div>
              </div>
              <span class="mini-badge badge-${owned ? 'green' : 'amber'}">${owned ? 'Terpasang' : formatRp(f.cost, true)}</span>
            </div>
            <p class="muted-note">${escapeHtml(f.description)}</p>
            ${
              owned
                ? `<span class="text-emerald" style="font-size:12px;font-weight:700;">✅ Sudah aktif di kawasanmu</span>`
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
      <h3>🪧 Nama Usaha di Papan</h3>
      <div class="rename-row">
        <input type="text" id="input-biz-name" class="text-input" maxlength="22" value="${escapeHtml(s.businessName)}" />
        <button type="button" class="btn btn-primary" data-action="rename-biz">Simpan</button>
      </div>
    </div>
    <div class="menu-section">
      <h3>✨ Ornamen &amp; Maskot</h3>
      <div class="card-grid">
        <div class="info-card">
          <strong>🐈 Kucing Oren Maskot</strong>
          <small class="muted-note">Jalan-jalan lucu di teras &amp; Reputasi +3</small>
          <button type="button" class="btn btn-sm ${s.hasMascotCat ? '' : 'btn-amber'}" data-action="buy-decor" data-id="cat" ${s.hasMascotCat ? 'disabled' : ''}>${s.hasMascotCat ? 'Sudah Hadir' : 'Adopsi (Rp 900rb)'}</button>
        </div>
        <div class="info-card">
          <strong>🏮 Lampu Gantung Taman</strong>
          <small class="muted-note">Menyala hangat saat senja &amp; malam hari</small>
          <button type="button" class="btn btn-sm ${s.hasFairyLights ? '' : 'btn-amber'}" data-action="buy-decor" data-id="lights" ${s.hasFairyLights ? 'disabled' : ''}>${s.hasFairyLights ? 'Terpasang' : 'Pasang (Rp 1,2jt)'}</button>
        </div>
        <div class="info-card">
          <strong>💡 Neon Sign Atap Glowing</strong>
          <small class="muted-note">Papan nama ruko bersinar megah di malam hari</small>
          <button type="button" class="btn btn-sm ${s.hasRoofNeon ? '' : 'btn-amber'}" data-action="buy-decor" data-id="neon" ${s.hasRoofNeon ? 'disabled' : ''}>${s.hasRoofNeon ? 'Terpasang' : 'Pasang (Rp 2,4jt)'}</button>
        </div>
      </div>
    </div>
    <div class="menu-section">
      <h3>🎨 Palet Warna Arsitektur Ruko</h3>
      <div class="theme-grid">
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
                ${active ? 'Aktif' : owned ? 'Pakai Tema' : `Beli (${formatRp(t.cost, true)})`}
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

  const summaryStatus =
    readyCount > 0
      ? `✨ ${readyCount} hadiah misi siap diklaim sekaligus`
      : claimedTotal >= MISSIONS.length
        ? '🏆 Seluruh 18 misi perjalanan 6 Bab sudah tuntas!'
        : 'Belum ada hadiah siap klaim — lanjutkan target Bab aktif.';

  const summaryBarHtml = `
    <div class="missions-summary-bar ${readyCount > 0 ? 'is-has-ready' : ''}">
      <div class="missions-summary-info">
        <div class="missions-summary-head">
          <strong>Progres Jurnal Misi</strong>
          <span class="mini-badge badge-${claimedTotal >= MISSIONS.length ? 'green' : 'emerald'}">${claimedTotal} / ${MISSIONS.length} Tuntas</span>
        </div>
        <p class="missions-summary-sub">${summaryStatus}</p>
        ${
          readyCount > 0
            ? `<span class="missions-summary-reward">Total Hadiah: +${formatRp(totalReadyCash, true)} • +${totalReadyXp} XP</span>`
            : ''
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
          <div>
            <span class="mini-badge badge-${isActive ? 'green' : isDone ? 'emerald' : 'slate'}">${ch.badge}</span>
            <strong style="margin-left:6px;">${escapeHtml(ch.title)}</strong>
          </div>
          ${
            !isLocked
              ? `<button type="button" class="btn btn-xs" data-action="replay-chapter" data-id="${ch.chapter}">🎬 Putar Adegan</button>`
              : `<span class="muted-note">🔒 Belum Terbuka</span>`
          }
        </div>
        <p>${escapeHtml(ch.premise)}</p>
        ${
          !isLocked
            ? `
              <div class="mission-list" style="margin-top:6px;">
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
                          <p>${escapeHtml(m.description)}<br/><em>${escapeHtml(m.storyHint)}</em></p>
                          <div class="progress-bar"><span style="width:${pct}%"></span></div>
                        </div>
                        ${
                          claimed
                            ? `<span class="mini-badge badge-green">✓ Selesai</span>`
                            : ready
                              ? `<button type="button" class="btn btn-primary btn-sm" data-action="claim-mission" data-id="${m.id}" aria-label="Klaim ${escapeHtml(m.title)}">Klaim</button>`
                              : `<span class="mono" style="font-size:11.5px;">${Math.min(Math.round(cur), m.target)}/${m.target}</span>`
                        }
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            `
            : ''
        }
      </section>
    `;
  }).join('');

  return `${summaryBarHtml}<div class="chapter-list">${chaptersHtml}</div>`;
}

function renderEventsPanel(store: GameStore): string {
  const s = store.state;
  if (s.events.length === 0) {
    return `<div class="empty-box">Belum ada Drama Warga aktif. Kabar &amp; peristiwa Distrik Kalibaru mulai bermunculan secara organik sejak Bab 1!</div>`;
  }
  return `
    <div class="event-list">
      ${s.events
        .map(
          (ev) => `
        <article class="menu-section">
          <div class="card-head">
            <div class="card-title-row">
              <span class="card-emoji">${ev.emoji}</span>
              <div>
                <strong>${escapeHtml(ev.title)}</strong>
                <small>${escapeHtml(ev.sender)} • Hari ${ev.dayCreated}</small>
              </div>
            </div>
            <span class="mini-badge badge-${ev.resolved ? 'green' : 'amber'}">${ev.resolved ? 'Selesai' : 'Menunggu'}</span>
          </div>
          <p class="muted-note" style="margin:8px 0;">${escapeHtml(ev.body)}</p>
          ${
            ev.resolved
              ? `<div class="event-resolution">✓ ${escapeHtml(ev.resolutionText || 'Terselesaikan')}</div>`
              : `<div class="choice-list">${ev.choices
                  .map(
                    (c, idx) => `
                  <button type="button" class="choice-btn tone-${c.tone}" data-action="resolve-event" data-id="${ev.uid}" data-choice="${idx}">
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
        .join('')}
    </div>
  `;
}

function renderInvestPanel(store: GameStore): string {
  const s = store.state;
  if (s.storyChapter < 4) {
    return `<div class="empty-box">📈 Pasar Modal terbuka mulai <b>Bab 4 (Tuan Tanah 7 Kavling)</b> setelah usahamu kuat di Menara 3 Lantai.</div>`;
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
              <strong>${a.emoji} ${a.ticker} — ${escapeHtml(a.name)}</strong>
              <div class="market-price">
                <strong class="mono">${formatRp(m.price)}</strong>
                <small class="${diff >= 0 ? 'text-green' : 'text-red'}">${diff >= 0 ? '▲' : '▼'} ${formatPct(Math.abs(pct))}</small>
              </div>
            </div>
            <div class="market-hold">
              <span>Dimiliki: <b>${m.ownedQty}</b></span>
              <span>Nilai: <b>${formatRp(m.ownedQty * m.price, true)}</b></span>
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
            <span><b>${escapeHtml(l.name)}</b> • Sisa ${l.daysLeft} hari (${formatRp(l.dailyInstallment, true)}/hari)</span>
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
            <p class="muted-note">${escapeHtml(o.description)}</p>
            <small class="muted-note">Plafon: <b>${formatRp(o.principal, true)}</b> • Tenor ${o.termDays} hari</small>
            <button type="button" class="btn btn-primary btn-sm" style="margin-top:8px;" data-action="take-loan" data-id="${o.id}" ${locked ? 'disabled' : ''}>
              ${locked ? `🔒 Terbuka di Bab ${o.minChapter}` : `Ajukan (${formatRp(o.principal, true)})`}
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
      <div><span>Kas Tunai Sekarang</span><strong class="mono text-green">${formatRp(s.cash)}</strong></div>
      <div><span>Total Aset Bersih (Dimiliki Sendiri)</span><strong class="mono">${formatRp(store.getTotalAssets())}</strong></div>
      <div><span>Omzet Jualan Aktif Hari Ini</span><strong class="mono">${formatRp(s.todaySalesRevenue)}</strong></div>
      <div><span>Belanja Kulakan Hari Ini</span><strong class="mono text-red">-${formatRp(s.todayWholesaleSpend)}</strong></div>
      <div><span>Bagi Hasil Kavling (Hari Aktif)</span><strong class="mono text-emerald">+${formatRp(store.getDailyDividendIncome())}</strong></div>
      <div><span>Biaya Perawatan &amp; Gaji Kru / Hari</span><strong class="mono text-red">-${formatRp(store.getDailyUpkeep())}</strong></div>
      <div><span>Total Transaksi Aktif Sepanjang Waktu</span><strong class="mono">${s.totalSalesCount} transaksi</strong></div>
    </div>
    ${
      s.reports.length > 0
        ? `
      <h3 style="margin:14px 0 8px;">📊 Riwayat Tutup Buku Harian</h3>
      <div class="log-list">
        ${s.reports
          .map(
            (r) => `
          <div class="log-row">
            <span class="log-time">Bln ${r.month} Hari ${r.day}</span>
            <span>Jual ${r.itemsSold} pcs (${formatRp(r.salesRevenue, true)})</span>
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
      <h3>📖 Ringkasan Perjuanganmu</h3>
      <p class="muted-note"><b>${chDef.badge}: ${escapeHtml(chDef.title)}</b> — ${escapeHtml(chDef.premise)}</p>
      <div class="finance-summary" style="margin-top:10px;">
        <div><span>Tahap Properti</span><strong>${stageDef.emoji} ${escapeHtml(stageDef.title)}</strong></div>
        <div><span>Aturan Waktu</span><strong>Real-Time Adil 1x (Tanpa Speed)</strong></div>
        <div><span>Anti-AFK Fair Play</span><strong>Dijeda Otomatis Saat Tab Tidak Dibuka</strong></div>
        <div><span>Total Waktu Aktif Berjualan</span><strong class="mono">${Math.floor(s.totalActiveSeconds / 60)} menit ${Math.floor(s.totalActiveSeconds % 60)} detik</strong></div>
      </div>
      <div class="card-actions" style="margin-top:12px;">
        <button type="button" class="btn btn-primary" data-action="replay-chapter" data-id="${s.storyChapter}">🎬 Putar Ulang Dialog Bab Ini</button>
        <button type="button" class="btn" data-action="open-panel" data-id="missions">📖 Buka Jurnal 6 Bab</button>
      </div>
    </div>
  `;
}

function renderMenuPanel(store: GameStore): string {
  const q = store.state.graphicsQuality;
  return `
    <div class="menu-section">
      <h3>🖥️ Kualitas Grafis &amp; Bayangan</h3>
      <p class="muted-note">Sesuaikan performa WebGL dengan perangkatmu (tidak mengubah kecepatan waktu permainan).</p>
      <div class="card-actions" style="margin-top:8px;">
        <button type="button" class="btn ${q === 'low' ? 'btn-primary' : ''}" data-action="set-quality" data-id="low">Hemat (Max FPS)</button>
        <button type="button" class="btn ${q === 'balanced' ? 'btn-primary' : ''}" data-action="set-quality" data-id="balanced">Seimbang (Rekomendasi)</button>
        <button type="button" class="btn ${q === 'ultra' ? 'btn-primary' : ''}" data-action="set-quality" data-id="ultra">Ultra HD Shadows</button>
      </div>
    </div>
    <div class="menu-section">
      <h3>🎥 Sudut Kamera</h3>
      <div class="card-actions" style="margin-top:8px;">
        <button type="button" class="btn btn-sm" data-action="cam-preset" data-id="isometric">Isometrik</button>
        <button type="button" class="btn btn-sm" data-action="cam-preset" data-id="front">Depan</button>
        <button type="button" class="btn btn-sm" data-action="cam-preset" data-id="top">Atas Peta</button>
        <button type="button" class="btn btn-sm" data-action="cam-preset" data-id="side">Samping</button>
      </div>
    </div>
    <div class="menu-section">
      <h3>💾 Penyimpanan &amp; Reset Adil dari Rp 0</h3>
      <div class="card-actions" style="margin-top:8px;">
        <button type="button" class="btn btn-primary btn-sm" data-action="manual-save">💾 Simpan Sekarang</button>
        <button type="button" class="btn btn-sm" data-action="toggle-sound">${store.state.soundEnabled ? '🔊 Suara Aktif' : '🔇 Suara Mati'}</button>
        <button type="button" class="btn btn-sm" style="color:#b91c1c;border-color:#fca5a5;" data-action="reset-game">🔄 Ulang Dari Rp 0</button>
      </div>
    </div>
  `;
}
