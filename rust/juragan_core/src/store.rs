use crate::catalog::{
    CUSTOMER_NAMES, DECOR_THEMES, DRAMA_EVENTS, FACILITIES, LAND_PLOTS, LEVEL_TITLES, LOAN_OFFERS,
    MARKET_ASSETS, MISSIONS, PARTNERS, PENGAMEN_ROSTER, PRODUCTS, PROPERTY_STAGES,
    REAL_SECONDS_PER_GAME_HOUR, RIVAL_TYCOONS, STALLS, property_stage_def,
};
use crate::types::{
    ActiveCustomerOrder, ActiveDramaEvent, ActiveLoan, ActivePengamenState, BargainAction,
    Category, CustomerType, DailyReport, DailySummaryPayload, DecorFeature, DemandTone, GameState,
    GraphicsQuality, KasbonEntry, KasbonStatus, LeaderboardRow, LifeStage, MarketAssetState,
    MissionMetric, OperationalCosts, OrderStatus, OutboxEvent, PengamenResponse,
    PlotBusinessState, PriceDemandFactor, ProductDef, ProductState, QuickOrderOutcome,
    RushOrderKind, SaleLogEntry, SfxKind, StallState, SupplierTempoState, ToastTone, WeatherType,
    WorldMutationReason, WorldSaleBurst,
};
use format_rs::port::{format_hour, format_rp};
use std::collections::BTreeMap;
#[cfg(not(target_arch = "wasm32"))]
use std::path::Path;
use std::path::PathBuf;
#[cfg(not(target_arch = "wasm32"))]
use std::time::{SystemTime, UNIX_EPOCH};

/// Deterministic SplitMix64 PRNG so simulations and unit tests stay reproducible.
#[derive(Debug, Clone)]
pub struct DeterministicRng {
    state: u64,
}

impl DeterministicRng {
    pub fn from_seed(seed: u64) -> Self {
        Self { state: seed }
    }

    pub fn from_clock() -> Self {
        #[cfg(target_arch = "wasm32")]
        let seed_bits = (js_sys::Date::now() as u64).wrapping_mul(1_000_000);
        #[cfg(not(target_arch = "wasm32"))]
        let seed_bits = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos() as u64)
            .unwrap_or(0x9E37_79B9_7F4A_7C15);
        Self {
            state: seed_bits ^ 0xA076_1D64_78BD_642F,
        }
    }

    pub fn next_u64(&mut self) -> u64 {
        self.state = self.state.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.state;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    pub fn next_f64(&mut self) -> f64 {
        ((self.next_u64() >> 11) as f64) / ((1u64 << 53) as f64)
    }

    pub fn next_usize(&mut self, len: usize) -> usize {
        if len == 0 {
            return 0;
        }
        (self.next_f64() * (len as f64)).floor() as usize % len
    }
}

fn js_round(x: f64) -> f64 {
    if !x.is_finite() || x == 0.0 || x.abs() >= 4_503_599_627_370_496.0 {
        return x;
    }
    let t = x.trunc();
    let frac = x - t;
    if x >= 0.0 {
        if frac >= 0.5 { t + 1.0 } else { t }
    } else if x >= -0.5 {
        0.0
    } else if frac < -0.5 {
        t - 1.0
    } else {
        t
    }
}

fn round_500(x: f64) -> f64 {
    (js_round(x / 500.0) * 500.0).max(500.0)
}

fn abs_day(month: u32, day: u32) -> u32 {
    (month.max(1) - 1) * 30 + day.clamp(1, 30)
}

fn display_day_from_abs(abs: u32) -> u32 {
    if abs == 0 {
        0
    } else {
        ((abs - 1) % 30) + 1
    }
}

fn effective_kasbon_due_abs(month: u32, day: u32, entry: &KasbonEntry) -> u32 {
    if entry.due_abs_day > 0 {
        return entry.due_abs_day;
    }
    if entry.due_day == 0 {
        return 0;
    }
    let cur_month = month.max(1);
    let cur_day = day.clamp(1, 30);
    let created_month = if entry.day_created > 0 && cur_day < entry.day_created {
        cur_month.saturating_sub(1).max(1)
    } else {
        cur_month
    };
    if entry.due_day > 30 {
        (created_month - 1) * 30 + entry.due_day
    } else if entry.day_created > 0 && entry.due_day < entry.day_created {
        abs_day(created_month + 1, entry.due_day)
    } else {
        abs_day(created_month, entry.due_day)
    }
}

fn effective_tempo_due_abs(month: u32, day: u32, tempo: &SupplierTempoState) -> u32 {
    if tempo.due_abs_day > 0 {
        return tempo.due_abs_day;
    }
    if tempo.due_day == 0 {
        return 0;
    }
    let cur_month = month.max(1);
    let cur_day = day.clamp(1, 30);
    if tempo.due_day > 30 {
        let m = if cur_day >= 29 {
            cur_month
        } else {
            cur_month.saturating_sub(1).max(1)
        };
        (m - 1) * 30 + tempo.due_day
    } else {
        abs_day(cur_month, tempo.due_day)
    }
}

fn rp_compact(val: f64) -> String {
    format_rp(val, Some(true)).unwrap_or_else(|_| format!("Rp {val:.0}"))
}

fn rp_full(val: f64) -> String {
    format_rp(val, Some(false)).unwrap_or_else(|_| format!("Rp {val:.0}"))
}

#[cfg(not(target_arch = "wasm32"))]
pub fn default_save_path() -> PathBuf {
    if let Some(dir) = std::env::var_os("LOCALAPPDATA") {
        let mut p = PathBuf::from(dir);
        p.push("juragan-kawasan-3d");
        p.push("save_v2.json");
        return p;
    }
    PathBuf::from("juragan_save_v2.json")
}

#[cfg(target_arch = "wasm32")]
pub fn default_save_path() -> PathBuf {
    PathBuf::new()
}

pub const UNLIMITED_CASH_FLOOR: f64 = 999_000_000_000.0;

#[derive(Debug, Clone)]
pub struct GameStore {
    pub state: GameState,
    pub outbox: Vec<OutboxEvent>,
    #[allow(dead_code)]
    save_path: Option<PathBuf>,
    sim_accumulator: f64,
    order_spawn_accumulator: f64,
    crew_accumulator: f64,
    market_accumulator: f64,
    event_accumulator: f64,
    pengamen_accumulator: f64,
    plot_accumulator: f64,
    save_accumulator: f64,
    uid_counter: u64,
    rng: DeterministicRng,
    unlimited_cash: bool,
    pub needs_ui_sync: bool,
    pub orders_dirty: bool,
}

impl GameStore {
    fn from_parts(state: GameState, save_path: Option<PathBuf>, rng: DeterministicRng) -> Self {
        let mut store = Self {
            state,
            outbox: Vec::new(),
            save_path,
            sim_accumulator: 0.0,
            order_spawn_accumulator: 0.0,
            crew_accumulator: 0.0,
            market_accumulator: 0.0,
            event_accumulator: 0.0,
            pengamen_accumulator: 0.0,
            plot_accumulator: 0.0,
            save_accumulator: 0.0,
            uid_counter: 100,
            rng,
            unlimited_cash: false,
            needs_ui_sync: true,
            orders_dirty: true,
        };
        store.sync_derived_state();
        if !store.state.mobile_cart_mode
            && store.state.active_orders.is_empty()
            && store.has_any_sellable_stock()
        {
            store.spawn_customer_order();
            store.spawn_customer_order();
        }
        store
    }

    pub fn load_or_create(save_path: Option<PathBuf>) -> Self {
        let mut rng = DeterministicRng::from_clock();
        #[cfg(not(target_arch = "wasm32"))]
        let state = save_path
            .as_ref()
            .and_then(|p| Self::load_from_file(p))
            .unwrap_or_else(|| Self::create_fresh_state(&mut rng));
        #[cfg(target_arch = "wasm32")]
        let state = Self::create_fresh_state(&mut rng);
        Self::from_parts(state, save_path, rng)
    }

    pub fn load_from_json_str(raw: Option<&str>) -> Self {
        let mut rng = DeterministicRng::from_clock();
        let state = raw
            .and_then(Self::parse_and_migrate_state)
            .unwrap_or_else(|| Self::create_fresh_state(&mut rng));
        Self::from_parts(state, None, rng)
    }

    pub fn new_deterministic(seed: u64) -> Self {
        let mut rng = DeterministicRng::from_seed(seed);
        let state = Self::create_fresh_state(&mut rng);
        Self::from_parts(state, None, rng)
    }

    pub fn parse_and_migrate_state(raw: &str) -> Option<GameState> {
        let mut parsed: GameState = serde_json::from_str(raw).ok()?;
        let mut fallback_rng = DeterministicRng::from_clock();
        let fresh = Self::create_fresh_state(&mut fallback_rng);

        for (k, v) in fresh.stalls {
            parsed.stalls.entry(k).or_insert(v);
        }
        for (k, v) in fresh.products {
            parsed.products.entry(k).or_insert(v);
        }
        for (k, v) in fresh.market {
            parsed.market.entry(k).or_insert(v);
        }
        for (k, v) in fresh.plot_businesses {
            parsed.plot_businesses.entry(k).or_insert(v);
        }

        // Sync owned plots from unlocked_plots into plot_businesses
        for pid in &parsed.unlocked_plots {
            if let Some(pb) = parsed.plot_businesses.get_mut(pid) {
                pb.owned = true;
                if pb.stock == 0 && pb.daily_revenue == 0.0 {
                    pb.stock = 15;
                }
            }
        }

        if parsed.property_stage >= 1 {
            parsed.mobile_cart_mode = false;
        }
        if parsed.work_state.trim().is_empty() {
            parsed.work_state = if parsed.mobile_cart_mode {
                "BEDROOM_WAKEUP".to_string()
            } else {
                "OUTSIDE_FREE".to_string()
            };
        }
        if parsed.daily_traffic_state.trim().is_empty() {
            parsed.daily_traffic_state = "SLOW".to_string();
        }
        if !parsed.stamina.is_finite() {
            parsed.stamina = 100.0;
        }
        parsed.stamina = parsed.stamina.clamp(0.0, 100.0);

        // Migrate legacy v2 story_chapter -> continuous life_tier & life_stage
        if parsed.story_chapter > parsed.life_tier {
            parsed.life_tier = parsed.story_chapter.min(3);
            parsed.life_stage = LifeStage::from_tier(parsed.life_tier);
        }
        parsed.story_chapter = parsed.life_tier;
        parsed.cart_owned = true;

        if parsed.sembako_index < 0.5 || !parsed.sembako_index.is_finite() {
            parsed.sembako_index = 1.0;
        }
        if parsed.gas_chili_modifier < 0.5 || !parsed.gas_chili_modifier.is_finite() {
            parsed.gas_chili_modifier = 1.0;
        }
        parsed.day = parsed.day.clamp(1, 30);
        parsed.month = parsed.month.max(1);
        for def in &PRODUCTS {
            if let Some(ps) = parsed.products.get_mut(def.id)
                && (!ps.sell_price.is_finite() || ps.sell_price <= 0.0)
            {
                ps.sell_price = def.base_price;
            }
        }
        for entry in &mut parsed.kasbon_ledger {
            if entry.due_abs_day == 0 && entry.due_day > 0 {
                let due_abs = effective_kasbon_due_abs(parsed.month, parsed.day, entry);
                entry.due_abs_day = due_abs;
                entry.due_day = display_day_from_abs(due_abs);
            }
        }
        if parsed.supplier_tempo.due_abs_day == 0 && parsed.supplier_tempo.due_day > 0 {
            let due_abs = effective_tempo_due_abs(parsed.month, parsed.day, &parsed.supplier_tempo);
            parsed.supplier_tempo.due_abs_day = due_abs;
            parsed.supplier_tempo.due_day = display_day_from_abs(due_abs);
        }
        if parsed.supplier_tempo.credit_limit < 250_000.0 {
            parsed.supplier_tempo.credit_limit = 250_000.0 + f64::from(parsed.life_tier) * 500_000.0;
        }
        for ch in &parsed.seen_chapters {
            let beat = format!("stage_{ch}");
            if !parsed.seen_beats.contains(&beat) {
                parsed.seen_beats.push(beat);
            }
        }

        // Always resume unpaused until PresenceGuard decides based on elapsed time
        parsed.session_paused = false;
        Some(parsed)
    }

    #[cfg(not(target_arch = "wasm32"))]
    fn load_from_file(path: &Path) -> Option<GameState> {
        let raw = std::fs::read_to_string(path).ok()?;
        Self::parse_and_migrate_state(&raw)
    }

    pub fn to_json_string(&self) -> Option<String> {
        serde_json::to_string(&self.state).ok()
    }

    #[cfg(not(target_arch = "wasm32"))]
    pub fn save_to_disk(&self) -> bool {
        let Some(path) = &self.save_path else {
            return false;
        };
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        if let Ok(json) = serde_json::to_string_pretty(&self.state) {
            return std::fs::write(path, json).is_ok();
        }
        false
    }

    #[cfg(target_arch = "wasm32")]
    pub fn save_to_disk(&self) -> bool {
        false
    }

    /// Fair Zero-Start: Player starts at Rumah Tinggal + Warung Samping Rumah
    /// with Rp 0 cash, Rp 0 owned assets, and starter consigned daily items.
    pub fn create_fresh_state(rng: &mut DeterministicRng) -> GameState {
        let mut stalls = BTreeMap::new();
        for s in &STALLS {
            stalls.insert(
                s.id.to_string(),
                StallState {
                    id: s.id.to_string(),
                    unlocked: s.id == "warkop",
                    level: 1,
                    partner_id: None,
                    revenue_today: 0.0,
                    sales_count_today: 0,
                },
            );
        }

        let mut products = BTreeMap::new();
        for p in &PRODUCTS {
            let consigned = match p.id {
                "es_teh_jumbo" | "gorengan_mix" | "kopi_tubruk" => 4,
                "mie_rebus" | "sembako_eceran" => 3,
                _ => 0,
            };
            products.insert(
                p.id.to_string(),
                ProductState {
                    id: p.id.to_string(),
                    stock: 0,
                    consigned_stock: consigned,
                    sell_price: p.base_price,
                    sold_today: 0,
                    sold_total: 0,
                    revenue_today: 0.0,
                    profit_today: 0.0,
                    auto_restock: false,
                },
            );
        }

        let mut market = BTreeMap::new();
        for a in &MARKET_ASSETS {
            let mut history = Vec::with_capacity(20);
            let mut p = a.base_price;
            for _ in 0..20 {
                let step = (rng.next_f64() - 0.49) * a.volatility;
                p = (a.base_price * 0.45).max(js_round(p * (1.0 + step)));
                history.push(p);
            }
            let prev_price = history
                .len()
                .checked_sub(2)
                .and_then(|idx| history.get(idx))
                .copied()
                .unwrap_or(p);
            market.insert(
                a.id.to_string(),
                MarketAssetState {
                    id: a.id.to_string(),
                    price: p,
                    prev_price,
                    history,
                    owned_qty: 0,
                    avg_buy_price: 0.0,
                },
            );
        }

        let mut plot_businesses = BTreeMap::new();
        for plot in &LAND_PLOTS {
            plot_businesses.insert(
                plot.id.to_string(),
                PlotBusinessState {
                    plot_id: plot.id.to_string(),
                    business_type: plot.business_type.to_string(),
                    owned: false,
                    level: 1,
                    stock: 0,
                    max_stock: 40,
                    price_multiplier: 1.0,
                    staff_count: 0,
                    queue_count: 0,
                    daily_revenue: 0.0,
                    daily_cost: 0.0,
                    mood: 75.0,
                    story_stage: 0,
                    active_issue: None,
                },
            );
        }

        GameState {
            business_name: "Gerobak Kalibaru".to_string(),
            owner_title: LEVEL_TITLES[0].to_string(),
            level: 1,
            xp: 0,
            xp_to_next: 80,
            day: 1,
            month: 1,
            hour: 6.0,
            weather: WeatherType::Sunny,

            mobile_cart_mode: true,
            work_state: "BEDROOM_WAKEUP".to_string(),
            daily_traffic_state: "SLOW".to_string(),
            consecutive_slow_days: 1,
            morning_prep_done: false,
            stamina: 100.0,
            today_customers_served: 0,
            today_customers_missed: 0,

            life_stage: LifeStage::RumahWarungAwal,
            life_tier: 0,
            progress_score: 0.0,
            net_worth: 0.0,
            unlocked_milestones: Vec::new(),
            seen_beats: Vec::new(),

            story_chapter: 0,
            property_stage: 0,
            cart_owned: true,
            seen_chapters: Vec::new(),

            cash: 0.0,
            reputation: 50.0,
            combo_count: 0,
            combo_timer: 0.0,
            flash_sale_timer: 0.0,
            flash_sale_cooldown: 0.0,
            viral_boost_timer: 0.0,
            session_paused: false,
            total_active_seconds: 0.0,

            sembako_index: 1.0,
            gas_chili_modifier: 1.0,
            operational_costs: OperationalCosts::default(),
            kasbon_ledger: Vec::new(),
            supplier_tempo: SupplierTempoState::default(),
            active_pengamen: None,

            floors_built: 1,
            stalls,
            products,
            active_orders: Vec::new(),
            unlocked_plots: Vec::new(),
            plot_businesses,
            hired_partners: Vec::new(),
            owned_facilities: Vec::new(),

            market,
            loans: Vec::new(),
            claimed_missions: Vec::new(),
            events: Vec::new(),
            sales_log: Vec::new(),

            today_sales_revenue: 0.0,
            today_dividend_revenue: 0.0,
            today_wholesale_spend: 0.0,
            today_items_sold: 0,
            daily_revenue_peak: 0.0,
            total_sales_count: 0,
            total_revenue_all_time: 0.0,
            ojol_served_count: 0,
            restock_count: 0,
            resolved_events_count: 0,
            missed_customers_count: 0,
            reports: Vec::new(),

            decor_theme_id: DECOR_THEMES[0].id.to_string(),
            owned_themes: vec![DECOR_THEMES[0].id.to_string()],
            has_mascot_cat: false,
            has_fairy_lights: false,
            has_roof_neon: false,
            decor_customized_count: 0,

            sound_enabled: true,
            graphics_quality: GraphicsQuality::Balanced,
        }
    }

    pub fn reset_game(&mut self) {
        #[cfg(not(target_arch = "wasm32"))]
        if let Some(path) = &self.save_path {
            let _ = std::fs::remove_file(path);
        }
        self.state = Self::create_fresh_state(&mut self.rng);
        self.sim_accumulator = 0.0;
        self.order_spawn_accumulator = 0.0;
        self.crew_accumulator = 0.0;
        self.market_accumulator = 0.0;
        self.event_accumulator = 0.0;
        self.pengamen_accumulator = 0.0;
        self.plot_accumulator = 0.0;
        self.save_accumulator = 0.0;
        self.unlimited_cash = false;
        if !self.state.mobile_cart_mode {
            self.spawn_customer_order();
            self.spawn_customer_order();
        }
        self.sync_derived_state();
        self.outbox
            .push(OutboxEvent::WorldMutated(WorldMutationReason::Reset));
        self.push_toast(
            "Hari 1 dimulai pukul 06:00 di kamar tidur Distrik Kalibaru!",
            ToastTone::Info,
        );
        self.emit();
    }

    fn sync_derived_state(&mut self) {
        self.state.net_worth = self.get_total_assets();
        self.state.operational_costs = self.compute_operational_costs();
        self.state.supplier_tempo.credit_limit =
            250_000.0 + f64::from(self.state.life_tier) * 500_000.0;
        self.state.progress_score = js_round(
            (self.state.total_sales_count as f64) * 2.0
                + (self.state.reputation - 50.0).max(0.0) * 1.5
                + (self.state.net_worth / 100_000.0).min(200.0)
                + (self.state.unlocked_plots.len() as f64) * 25.0
                + (self.state.resolved_events_count as f64) * 8.0,
        );
        self.state.story_chapter = self.state.life_tier;
    }

    fn emit(&mut self) {
        if self.unlimited_cash && self.state.cash < UNLIMITED_CASH_FLOOR {
            self.state.cash = UNLIMITED_CASH_FLOOR;
        }
        self.sync_derived_state();
        self.needs_ui_sync = true;
        self.orders_dirty = true;
    }

    fn push_toast(&mut self, msg: impl Into<String>, tone: ToastTone) {
        self.outbox.push(OutboxEvent::Toast {
            message: msg.into(),
            tone,
        });
    }

    fn push_ticker(&mut self, msg: impl Into<String>) {
        self.outbox.push(OutboxEvent::Ticker(msg.into()));
    }

    fn push_sfx(&mut self, sfx: SfxKind) {
        if self.state.sound_enabled {
            self.outbox.push(OutboxEvent::Sfx(sfx));
        }
    }

    fn next_uid(&mut self, prefix: &str) -> String {
        let id = self.uid_counter;
        self.uid_counter += 1;
        format!("{prefix}_{id}")
    }

    // ==================== ANTI-AFK & LIFE-BEAT TRACKING ====================

    pub fn set_session_paused(&mut self, paused: bool) {
        if self.state.session_paused != paused {
            self.state.session_paused = paused;
            self.emit();
        }
    }

    pub fn mark_beat_seen(&mut self, beat_id: &str) {
        let clean = beat_id.trim();
        if clean.is_empty() {
            return;
        }
        if !self.state.seen_beats.iter().any(|b| b == clean) {
            self.state.seen_beats.push(clean.to_string());
            self.outbox.push(OutboxEvent::RequestSave);
            self.emit();
        }
    }

    pub fn mark_chapter_seen(&mut self, chapter: u8) {
        if !self.state.seen_chapters.contains(&chapter) {
            self.state.seen_chapters.push(chapter);
        }
        let beat = format!("stage_{chapter}");
        if !self.state.seen_beats.iter().any(|b| b == &beat) {
            self.state.seen_beats.push(beat);
        }
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
    }

    pub fn dev_set_cash(&mut self, amount: f64) {
        let safe = if amount.is_finite() {
            amount.max(0.0)
        } else {
            UNLIMITED_CASH_FLOOR
        };
        self.state.cash = safe;
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
    }

    pub fn dev_set_unlimited_cash(&mut self, enabled: bool) {
        self.unlimited_cash = enabled;
        if enabled && self.state.cash < UNLIMITED_CASH_FLOOR {
            self.state.cash = UNLIMITED_CASH_FLOOR;
        }
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
    }

    // ==================== DERIVED METRICS & INDONESIAN ECONOMY ====================

    pub fn effective_wholesale_cost(&self, p: &ProductDef) -> f64 {
        if p.category == Category::Ritel
            || matches!(
                p.id,
                "sembako_eceran" | "beras_5kg" | "galon_air" | "snack_pack" | "paket_belanja"
            )
        {
            return js_round(p.wholesale_cost * self.state.sembako_index).max(500.0);
        }
        if matches!(
            p.id,
            "gorengan_mix"
                | "mie_rebus"
                | "indomie_kornet"
                | "bakso_urat"
                | "mie_ayam"
                | "gas_lpg"
        ) {
            return js_round(p.wholesale_cost * self.state.gas_chili_modifier).max(500.0);
        }
        p.wholesale_cost
    }

    pub fn is_product_available(&self, p: &ProductDef) -> bool {
        if p.min_stage > self.state.property_stage {
            return false;
        }
        self.state
            .stalls
            .get(p.stall_id)
            .map(|st| st.unlocked)
            .unwrap_or(false)
    }

    pub fn product_total_stock(&self, product_id: &str) -> u32 {
        self.state
            .products
            .get(product_id)
            .map(|ps| ps.stock + ps.consigned_stock)
            .unwrap_or(0)
    }

    pub fn has_any_sellable_stock(&self) -> bool {
        PRODUCTS
            .iter()
            .any(|p| self.is_product_available(p) && self.product_total_stock(p.id) > 0)
    }

    /// Anti-softlock helper: true only when player has 0 total sellable stock AND cannot afford cheapest wholesale item.
    pub fn can_take_consignment(&self) -> bool {
        if self.has_any_sellable_stock() {
            return false;
        }
        let cheapest = PRODUCTS
            .iter()
            .filter(|p| self.is_product_available(p))
            .map(|p| self.effective_wholesale_cost(p))
            .fold(f64::INFINITY, f64::min);
        self.state.cash < cheapest
    }

    pub fn take_consignment_pack(&mut self) -> bool {
        if !self.can_take_consignment() {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                "Titipan Agen hanya tersedia saat stok habis total & kas belum cukup kulakan!",
                ToastTone::Warn,
            );
            return false;
        }
        if let Some(p1) = self.state.products.get_mut("es_teh_jumbo") {
            p1.consigned_stock += 3;
        }
        if let Some(p2) = self.state.products.get_mut("gorengan_mix") {
            p2.consigned_stock += 2;
        }
        if let Some(p3) = self.state.products.get_mut("kopi_tubruk") {
            p3.consigned_stock += 2;
        }
        self.push_sfx(SfxKind::Coin);
        self.push_toast(
            "Titipan Agen +3 Es Teh, +2 Gorengan & +2 Kopi Tubruk siap dijual! Laba masuk kas setelah laku.",
            ToastTone::Good,
        );
        self.spawn_customer_order();
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn get_max_stock(&self, p_def: &ProductDef) -> u32 {
        let has_cold = self
            .state
            .owned_facilities
            .iter()
            .any(|id| id == "cold_storage");
        let mult = if has_cold { 1.6 } else { 1.0 };
        js_round(f64::from(p_def.max_stock) * mult) as u32
    }

    pub fn get_price_tolerance_bonus(&self) -> f64 {
        let mut bonus = 0.0;
        for fid in &self.state.owned_facilities {
            if let Some(f) = FACILITIES.iter().find(|x| x.id == fid) {
                bonus += f.price_tolerance_boost;
            }
        }
        bonus
    }

    pub fn get_price_demand_factor(
        &self,
        p_def: &ProductDef,
        sell_price: f64,
    ) -> PriceDemandFactor {
        let tolerance = 1.0 + self.get_price_tolerance_bonus();
        let ratio = sell_price / (p_def.base_price * tolerance);
        if ratio <= 0.88 {
            PriceDemandFactor {
                mult: 1.5,
                tag: "Promo Viral",
                tone: DemandTone::Good,
            }
        } else if ratio <= 1.08 {
            PriceDemandFactor {
                mult: 1.15,
                tag: "Harga Pas",
                tone: DemandTone::Good,
            }
        } else if ratio <= 1.26 {
            PriceDemandFactor {
                mult: 0.78,
                tag: "Agak Mahal",
                tone: DemandTone::Warn,
            }
        } else {
            PriceDemandFactor {
                mult: 0.36,
                tag: "Kemahalan",
                tone: DemandTone::Bad,
            }
        }
    }

    pub fn get_traffic_multiplier(&self) -> f64 {
        let mut m = 1.0 + (self.state.reputation - 45.0) * 0.008;
        for pid in &self.state.unlocked_plots {
            if let Some(plot) = LAND_PLOTS.iter().find(|x| x.id == pid) {
                m += plot.traffic_bonus;
            }
        }
        for fid in &self.state.owned_facilities {
            if let Some(f) = FACILITIES.iter().find(|x| x.id == fid) {
                m += f.traffic_boost;
            }
        }
        if self.state.flash_sale_timer > 0.0 {
            m *= 2.0;
        }
        if self.state.viral_boost_timer > 0.0 {
            m *= 1.8;
        }
        if self.state.combo_count > 0 {
            m *= 1.0 + ((self.state.combo_count as f64) * 0.08).min(0.6);
        }
        let h = self.state.hour;
        if (11.5..=14.0).contains(&h) || (16.5..=20.5).contains(&h) {
            m *= 1.25;
        }
        m.max(0.55)
    }

    pub fn get_combo_multiplier(&self) -> f64 {
        let mut mult = 1.0 + ((self.state.combo_count as f64) * 0.12).min(1.2);
        if self.state.flash_sale_timer > 0.0 {
            mult *= 1.25;
        }
        if self.state.viral_boost_timer > 0.0 {
            mult *= 1.2;
        }
        js_round(mult * 10.0) / 10.0
    }

    pub fn compute_operational_costs(&self) -> OperationalCosts {
        // Stage 0 idle Day 1 players with zero sales owe Rp 0 operational bills!
        if self.state.property_stage == 0 && self.state.total_sales_count == 0 {
            return OperationalCosts::default();
        }

        let mut stall_upkeep = 0.0;
        for s_def in &STALLS {
            if let Some(st) = self.state.stalls.get(s_def.id)
                && st.unlocked
            {
                let base = if s_def.id == "warkop" && self.state.property_stage == 0 {
                    9_000.0
                } else {
                    s_def.base_upkeep_per_day
                };
                stall_upkeep += js_round(base * (1.0 + f64::from(st.level - 1) * 0.35));
            }
        }

        let mut plot_upkeep = 0.0;
        let mut plot_staff_salary = 0.0;
        for plot in &LAND_PLOTS {
            if let Some(pb) = self.state.plot_businesses.get(plot.id)
                && pb.owned
            {
                plot_upkeep += plot.upkeep_per_day;
                plot_staff_salary += f64::from(pb.staff_count) * plot.staff_salary_per_day;
            }
        }

        let mut facility_upkeep = 0.0;
        for fid in &self.state.owned_facilities {
            if let Some(f) = FACILITIES.iter().find(|x| x.id == fid) {
                facility_upkeep += f.upkeep_per_day;
            }
        }

        let mut partner_salary = 0.0;
        for hid in &self.state.hired_partners {
            if let Some(p) = PARTNERS.iter().find(|x| x.id == hid) {
                partner_salary += p.salary_per_day;
            }
        }

        let base_ops = stall_upkeep + facility_upkeep + plot_upkeep;
        let listrik = js_round(base_ops * 0.35);
        let gas = js_round(base_ops * 0.25 * self.state.gas_chili_modifier);
        let kebersihan = js_round(base_ops * 0.15);
        let sewa_lapak = js_round((base_ops - listrik - (base_ops * 0.25) - kebersihan).max(0.0));

        OperationalCosts {
            listrik,
            gas,
            kebersihan,
            kulakan: js_round(self.state.today_wholesale_spend),
            cicilan: js_round(self.get_daily_loan_due()),
            gaji_kru: js_round(partner_salary + plot_staff_salary),
            sewa_lapak,
        }
    }

    pub fn get_daily_upkeep(&self) -> f64 {
        let bills = self.compute_operational_costs();
        bills.listrik + bills.gas + bills.kebersihan + bills.gaji_kru + bills.sewa_lapak
    }

    pub fn get_daily_dividend_income(&self) -> f64 {
        let mut total = 0.0;
        for pid in &self.state.unlocked_plots {
            if let Some(p) = LAND_PLOTS.iter().find(|x| x.id == pid) {
                let level_mult = self
                    .state
                    .plot_businesses
                    .get(pid)
                    .map(|pb| 1.0 + f64::from(pb.level.saturating_sub(1)) * 0.18)
                    .unwrap_or(1.0);
                total += js_round(p.active_dividend_per_day * level_mult);
            }
        }
        total
    }

    pub fn get_daily_loan_due(&self) -> f64 {
        self.state
            .loans
            .iter()
            .map(|l| l.remaining_total.min(l.daily_installment))
            .sum()
    }

    pub fn get_investment_portfolio_value(&self) -> f64 {
        let mut total = 0.0;
        for a in &MARKET_ASSETS {
            if let Some(m) = self.state.market.get(a.id) {
                total += f64::from(m.owned_qty) * m.price;
            }
        }
        js_round(total)
    }

    /// Fair Zero-Start Assets: strictly Rp 0 at game start! Only upgraded stages,
    /// unlocked paid stalls, owned facilities, owned plots, paid stock, portfolio, and cash count.
    pub fn get_total_assets(&self) -> f64 {
        let mut assets = 0.0;
        for st_def in &PROPERTY_STAGES {
            if st_def.stage > 0 && st_def.stage <= self.state.property_stage {
                assets += st_def.asset_value;
            }
        }
        for s_def in &STALLS {
            if let Some(st) = self.state.stalls.get(s_def.id)
                && st.unlocked
            {
                if s_def.unlock_cost > 0.0 {
                    assets += s_def.unlock_cost * 0.85;
                }
                if st.level > 1 {
                    assets += f64::from(st.level - 1) * 1_500_000.0;
                }
            }
        }
        for pid in &self.state.unlocked_plots {
            if let Some(p) = LAND_PLOTS.iter().find(|x| x.id == pid) {
                assets += p.asset_value;
            }
        }
        for fid in &self.state.owned_facilities {
            if let Some(f) = FACILITIES.iter().find(|x| x.id == fid) {
                assets += f.cost * 0.75;
            }
        }
        for p_def in &PRODUCTS {
            if let Some(ps) = self.state.products.get(p_def.id) {
                assets += f64::from(ps.stock) * self.effective_wholesale_cost(p_def);
            }
        }
        assets += self.get_investment_portfolio_value();
        assets += self.state.cash;
        let total_loan_debt: f64 = self.state.loans.iter().map(|l| l.remaining_total).sum();
        let tempo_debt = self.state.supplier_tempo.owed_amount;
        js_round(assets - total_loan_debt - tempo_debt).max(0.0)
    }

    pub fn get_estimated_daily_net(&self) -> f64 {
        let last_sales = self
            .state
            .reports
            .first()
            .map(|r| r.sales_revenue)
            .unwrap_or(0.0);
        let sales_est = self.state.today_sales_revenue.max(last_sales);
        let gross_margin = sales_est * 0.56;
        js_round(
            gross_margin + self.get_daily_dividend_income()
                - self.get_daily_upkeep()
                - self.get_daily_loan_due(),
        )
    }

    pub fn get_low_stock_products(&self) -> Vec<&'static ProductDef> {
        PRODUCTS
            .iter()
            .filter(|p| {
                if !self.is_product_available(p) {
                    return false;
                }
                let total = self.product_total_stock(p.id);
                let thresh = if self.state.property_stage == 0 {
                    2
                } else {
                    (f64::from(self.get_max_stock(p)) * 0.25).ceil() as u32
                };
                total <= thresh
            })
            .collect()
    }

    pub fn get_unresolved_events_count(&self) -> usize {
        self.state.events.iter().filter(|e| !e.resolved).count()
    }

    pub fn get_claimable_missions_count(&self) -> usize {
        MISSIONS
            .iter()
            .filter(|m| {
                !self.state.claimed_missions.iter().any(|c| c == m.id)
                    && self.get_mission_progress(m.metric) >= m.target
            })
            .count()
    }

    pub fn get_mission_progress(&self, metric: MissionMetric) -> f64 {
        let s = &self.state;
        match metric {
            MissionMetric::TotalSalesCount => s.total_sales_count as f64,
            MissionMetric::RestockCount => s.restock_count as f64,
            MissionMetric::CartOwned => 1.0,
            MissionMetric::PropertyStage => f64::from(s.property_stage),
            MissionMetric::UnlockedStalls => {
                s.stalls.values().filter(|x| x.unlocked).count() as f64
            }
            MissionMetric::UnlockedPlots => s.unlocked_plots.len() as f64,
            MissionMetric::HasBridge => {
                if s.unlocked_plots.iter().any(|p| p == "plot_jembatan") {
                    1.0
                } else {
                    0.0
                }
            }
            MissionMetric::OjolServed => s.ojol_served_count as f64,
            MissionMetric::ResolvedEventsCount => s.resolved_events_count as f64,
            MissionMetric::PartnersHired => s.hired_partners.len() as f64,
            MissionMetric::FacilitiesOwned => s.owned_facilities.len() as f64,
            MissionMetric::InvestValue => self.get_investment_portfolio_value(),
            MissionMetric::Reputation => js_round(s.reputation),
            MissionMetric::DecorCustomized => f64::from(s.decor_customized_count),
            MissionMetric::IsRankOne => {
                let top_is_player = self
                    .get_leaderboard()
                    .first()
                    .map(|r| r.is_player)
                    .unwrap_or(false);
                if top_is_player { 1.0 } else { 0.0 }
            }
        }
    }

    pub fn get_leaderboard(&self) -> Vec<LeaderboardRow> {
        let elapsed_days = self.state.day.saturating_sub(1)
            + self.state.month.saturating_sub(1).saturating_mul(30);
        let day_scale = 1.0 + f64::from(elapsed_days) * 0.01;
        let mut rows: Vec<LeaderboardRow> = RIVAL_TYCOONS
            .iter()
            .map(|r| LeaderboardRow {
                name: r.name.to_string(),
                area: r.area.to_string(),
                emoji: r.emoji.to_string(),
                assets: js_round(r.base_assets * day_scale),
                is_player: false,
            })
            .collect();
        rows.push(LeaderboardRow {
            name: self.state.business_name.clone(),
            area: format!(
                "{} • {}",
                self.state.life_stage.label(),
                self.state.owner_title
            ),
            emoji: "🏪".to_string(),
            assets: self.get_total_assets(),
            is_player: true,
        });
        rows.sort_by(|a, b| b.assets.total_cmp(&a.assets));
        rows
    }

    pub fn get_stall_upgrade_cost(&self, stall_id: &str) -> f64 {
        let Some(def) = STALLS.iter().find(|s| s.id == stall_id) else {
            return 0.0;
        };
        let Some(st) = self.state.stalls.get(stall_id) else {
            return 0.0;
        };
        let base = (def.unlock_cost * 0.6).max(450_000.0);
        js_round(base * 1.65f64.powi(i32::from(st.level - 1)))
    }

    // ==================== CONTINUOUS ORGANIC LIFE PROGRESSION ====================

    fn check_life_progression(&mut self) {
        let net_worth = self.get_total_assets();
        let mut target_tier = self.state.life_tier;

        if target_tier == 0
            && (self.state.property_stage >= 1
                || self.state.total_sales_count >= 15
                || net_worth >= 500_000.0)
        {
            target_tier = 1;
        }
        if target_tier == 1
            && (self.state.property_stage >= 2
                || !self.state.unlocked_plots.is_empty()
                || net_worth >= 4_000_000.0)
        {
            target_tier = 2;
        }
        if target_tier == 2
            && (self.state.property_stage >= 3
                || self.state.unlocked_plots.len() >= 4
                || net_worth >= 40_000_000.0)
        {
            target_tier = 3;
        }

        if target_tier > self.state.life_tier {
            let new_stage = LifeStage::from_tier(target_tier);
            self.state.life_tier = target_tier;
            self.state.life_stage = new_stage;
            self.state.story_chapter = target_tier;
            let milestone_id = format!("life_tier_{target_tier}");
            if !self.state.unlocked_milestones.contains(&milestone_id) {
                self.state.unlocked_milestones.push(milestone_id);
            }
            self.push_sfx(SfxKind::LevelUp);
            self.outbox.push(OutboxEvent::LifeStageAdvanced {
                stage: new_stage,
                tier: target_tier,
            });
            self.outbox.push(OutboxEvent::ChapterUnlocked(target_tier));
            self.push_ticker(format!(
                "Tahap Hidup Baru: {}! Usaha rumahanmu semakin dipercaya warga Kalibaru.",
                new_stage.label()
            ));
            self.outbox.push(OutboxEvent::RequestSave);
            self.emit();
        }
    }

    // ==================== PROGRESSION & FAIR 1X REAL-TIME TICK ====================

    pub fn add_xp(&mut self, amount: u32) {
        self.state.xp += amount;
        while self.state.xp >= self.state.xp_to_next {
            self.state.xp -= self.state.xp_to_next;
            self.state.level += 1;
            self.state.xp_to_next =
                js_round(80.0 * 1.42f64.powi((self.state.level - 1) as i32)) as u32;
            let title_idx = ((self.state.level - 1) as usize).min(LEVEL_TITLES.len() - 1);
            self.state.owner_title = LEVEL_TITLES[title_idx].to_string();
            self.push_sfx(SfxKind::LevelUp);
            self.outbox
                .push(OutboxEvent::WorldMutated(WorldMutationReason::Decor));
            self.push_toast(
                format!(
                    "NAIK LEVEL {} — Gelar baru: {}!",
                    self.state.level, self.state.owner_title
                ),
                ToastTone::Good,
            );
            self.push_ticker(format!(
                "Selamat! Kamu naik ke Level {}: {}!",
                self.state.level, self.state.owner_title
            ));
        }
    }

    /// Fair 1x Real-Time update loop. Strictly frozen when `session_paused == true` (Anti-AFK).
    pub fn update(&mut self, dt: f64) {
        if self.state.session_paused {
            return;
        }

        let clamped_dt = dt.clamp(0.0, 0.1);
        if clamped_dt <= 0.0 {
            return;
        }

        self.state.total_active_seconds += clamped_dt;

        let mut discrete_changed = false;
        if self.state.combo_timer > 0.0 {
            self.state.combo_timer = (self.state.combo_timer - clamped_dt).max(0.0);
            if self.state.combo_timer == 0.0 && self.state.combo_count > 0 {
                self.state.combo_count = 0;
                discrete_changed = true;
            }
        }
        if self.state.flash_sale_timer > 0.0 {
            self.state.flash_sale_timer = (self.state.flash_sale_timer - clamped_dt).max(0.0);
            if self.state.flash_sale_timer == 0.0 {
                discrete_changed = true;
            }
        }
        if self.state.flash_sale_cooldown > 0.0 {
            self.state.flash_sale_cooldown = (self.state.flash_sale_cooldown - clamped_dt).max(0.0);
            if self.state.flash_sale_cooldown == 0.0 {
                discrete_changed = true;
            }
        }
        if self.state.viral_boost_timer > 0.0 {
            self.state.viral_boost_timer = (self.state.viral_boost_timer - clamped_dt).max(0.0);
            if self.state.viral_boost_timer == 0.0 {
                discrete_changed = true;
            }
        }
        if let Some(pengamen) = &mut self.state.active_pengamen
            && pengamen.active
        {
            pengamen.patience = (pengamen.patience - clamped_dt).max(0.0);
            if pengamen.patience <= 0.0 {
                let name = pengamen.name.clone();
                self.state.active_pengamen = None;
                self.push_toast(
                    format!("{name} (pengamen) pamit melanjutkan jalan ke gang sebelah."),
                    ToastTone::Info,
                );
                discrete_changed = true;
            }
        }
        if discrete_changed {
            self.emit();
        }

        // Real-time 1x day clock: 30 real seconds per in-game hour (06:00 -> 18:00 = 6.0 min active)
        let clock_frozen_for_bedroom = self.state.mobile_cart_mode
            && (self.state.work_state == "BEDROOM_WAKEUP"
                || self.state.work_state == "DAY_END_SUMMARY");

        if !clock_frozen_for_bedroom {
            self.state.hour += clamped_dt / REAL_SECONDS_PER_GAME_HOUR;
            if self.state.mobile_cart_mode {
                if self.state.hour > 18.0 {
                    self.state.hour = 18.0;
                }
            } else if self.state.hour >= 22.0 {
                self.finish_day();
            }
        }

        // Advance serving progress & customer patience
        let mut completed_ids: Vec<String> = Vec::new();
        let mut expired_names: Vec<String> = Vec::new();

        for ord in &mut self.state.active_orders {
            match ord.status {
                OrderStatus::Waiting | OrderStatus::Bargaining => {
                    ord.patience_left = (ord.patience_left - clamped_dt).max(0.0);
                    if ord.patience_left <= 0.0 {
                        expired_names.push(ord.customer_name.clone());
                    }
                }
                OrderStatus::Serving => {
                    let dur = ord.prep_seconds.max(0.25);
                    ord.serve_progress = (ord.serve_progress + clamped_dt / dur).min(1.0);
                    if ord.serve_progress >= 1.0 {
                        completed_ids.push(ord.id.clone());
                    }
                }
            }
        }

        if !expired_names.is_empty() {
            self.state.active_orders.retain(|o| {
                !(matches!(o.status, OrderStatus::Waiting | OrderStatus::Bargaining)
                    && o.patience_left <= 0.0)
            });
            let missed = expired_names.len() as u64;
            self.state.missed_customers_count += missed;
            self.state.today_customers_missed += expired_names.len() as u32;
            self.state.reputation = (self.state.reputation - 0.35 * (missed as f64)).max(15.0);
            if self.state.life_tier <= 1 {
                self.push_toast(
                    format!(
                        "{} pergi karena terlalu lama menunggu — klik pembeli untuk melayani!",
                        expired_names[0]
                    ),
                    ToastTone::Warn,
                );
            }
            self.emit();
        }

        for oid in completed_ids {
            self.finalize_served_order(&oid);
        }

        // Spawn new customers automatically ONLY when NOT in Stage 0 Mobile Cart mode
        // (In Mobile Cart mode, customers respond organically to OnBellRung & neighborhood routines!)
        if !self.state.mobile_cart_mode {
            let max_slots = property_stage_def(self.state.property_stage).max_queue_slots;
            if self.state.active_orders.len() < max_slots && self.has_any_sellable_stock() {
                let traffic = self.get_traffic_multiplier();
                let spawn_interval = (3.6 / traffic).clamp(1.05, 4.5);
                self.order_spawn_accumulator += clamped_dt;
                if self.order_spawn_accumulator >= spawn_interval {
                    self.order_spawn_accumulator = 0.0;
                    self.spawn_customer_order();
                }
            }
        }

        // Crew assistance (whenever hired partners exist & active!)
        if !self.state.hired_partners.is_empty() {
            self.crew_accumulator += clamped_dt;
            if self.crew_accumulator >= 2.8 {
                self.crew_accumulator = 0.0;
                self.tick_crew_assistance();
            }
        }

        // Active kavling business ticks (queues, staff auto-serve, issues)
        if !self.state.unlocked_plots.is_empty() {
            self.plot_accumulator += clamped_dt;
            if self.plot_accumulator >= 4.0 {
                self.plot_accumulator = 0.0;
                self.tick_plot_businesses();
            }
        }

        // Market ticks (always active, no chapter lock)
        self.market_accumulator += clamped_dt;
        if self.market_accumulator >= 6.0 {
            self.market_accumulator = 0.0;
            self.tick_market_prices();
        }

        // Everyday social dramas & pengamen pause during Day 1 scripted slow burn in mobile cart mode
        let allow_ambient_events = !self.state.mobile_cart_mode || self.state.day >= 2;
        if allow_ambient_events {
            self.event_accumulator += clamped_dt;
            if self.event_accumulator >= 42.0 {
                self.event_accumulator = 0.0;
                if self.get_unresolved_events_count() < 2 && self.rng.next_f64() < 0.78 {
                    self.spawn_random_drama_event();
                }
            }

            if self.state.active_pengamen.is_none() {
                self.pengamen_accumulator += clamped_dt;
                if self.pengamen_accumulator >= 55.0 {
                    self.pengamen_accumulator = 0.0;
                    if self.rng.next_f64() < 0.65 {
                        self.spawn_pengamen();
                    }
                }
            }
        }

        if self.unlimited_cash && self.state.cash < UNLIMITED_CASH_FLOOR {
            self.state.cash = UNLIMITED_CASH_FLOOR;
        }
        self.save_accumulator += clamped_dt;
        if self.save_accumulator >= 18.0 {
            self.save_accumulator = 0.0;
            self.outbox.push(OutboxEvent::RequestSave);
        }
    }

    pub fn spawn_pengamen(&mut self) {
        if self.state.active_pengamen.is_some() {
            return;
        }
        let (name, instrument, song_title) =
            PENGAMEN_ROSTER[self.rng.next_usize(PENGAMEN_ROSTER.len())];
        let target_plot_id = if !self.state.unlocked_plots.is_empty() && self.rng.next_f64() < 0.4 {
            let idx = self.rng.next_usize(self.state.unlocked_plots.len());
            Some(self.state.unlocked_plots[idx].clone())
        } else {
            None
        };
        let id = self.next_uid("pengamen");
        self.state.active_pengamen = Some(ActivePengamenState {
            id,
            name: name.to_string(),
            instrument: instrument.to_string(),
            song_title: song_title.to_string(),
            patience: 24.0,
            max_patience: 24.0,
            target_plot_id,
            x: -2.2,
            z: 5.75,
            active: true,
        });
        self.push_toast(
            format!("🎸 Pengamen {name} ({instrument}) mampir membawakan \"{song_title}\"!"),
            ToastTone::Info,
        );
        self.emit();
    }

    pub fn respond_to_pengamen(&mut self, action: PengamenResponse) -> bool {
        let Some(pengamen) = self.state.active_pengamen.clone() else {
            return false;
        };
        match action {
            PengamenResponse::TipSmall => {
                if self.state.cash < 2_000.0 {
                    self.push_sfx(SfxKind::Error);
                    self.push_toast(
                        "Kas belum cukup memberi uang receh Rp 2.000.",
                        ToastTone::Bad,
                    );
                    return false;
                }
                self.state.cash -= 2_000.0;
                self.state.reputation = (self.state.reputation + 0.8).min(100.0);
                self.state.active_pengamen = None;
                self.push_sfx(SfxKind::Coin);
                self.push_toast(
                    format!("Beri Rp 2.000 ke {} — suasananya bikin pembeli nyaman! (+0.8 Rep)", pengamen.name),
                    ToastTone::Good,
                );
            }
            PengamenResponse::TipGenerous => {
                if self.state.cash < 5_000.0 {
                    self.push_sfx(SfxKind::Error);
                    self.push_toast(
                        "Kas belum cukup memberi saweran Rp 5.000.",
                        ToastTone::Bad,
                    );
                    return false;
                }
                self.state.cash -= 5_000.0;
                self.state.reputation = (self.state.reputation + 2.0).min(100.0);
                self.state.viral_boost_timer = self.state.viral_boost_timer.max(20.0);
                self.state.active_pengamen = None;
                self.add_xp(12);
                self.push_sfx(SfxKind::LevelUp);
                self.push_toast(
                    format!("Sawer Rp 5.000 ke {}! Lagu akustiknya bikin ramai warung 20 detik!", pengamen.name),
                    ToastTone::Good,
                );
            }
            PengamenResponse::Decline => {
                self.state.reputation = (self.state.reputation - 0.4).max(10.0);
                self.state.active_pengamen = None;
                self.push_sfx(SfxKind::Click);
                self.push_toast(
                    format!("{} pamit sopan setelah ditolak baik-baik.", pengamen.name),
                    ToastTone::Info,
                );
            }
        }
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    fn spawn_customer_order(&mut self) {
        let max_slots = property_stage_def(self.state.property_stage).max_queue_slots;
        if self.state.active_orders.len() >= max_slots {
            return;
        }

        let free_slot = (0..max_slots).find(|slot| {
            !self
                .state
                .active_orders
                .iter()
                .any(|o| o.slot_index == *slot)
        });
        let Some(slot_index) = free_slot else {
            return;
        };

        let candidates: Vec<&'static ProductDef> = PRODUCTS
            .iter()
            .filter(|p| self.is_product_available(p) && self.product_total_stock(p.id) > 0)
            .collect();
        if candidates.is_empty() {
            return;
        }

        let mut total_weight = 0.0;
        let mut weights = Vec::with_capacity(candidates.len());
        for p in &candidates {
            let ps = &self.state.products[p.id];
            let st = &self.state.stalls[p.stall_id];
            let price_factor = self.get_price_demand_factor(p, ps.sell_price).mult;
            let weather_factor = p.weather_bonus.for_weather(self.state.weather);
            let level_factor = 1.0 + f64::from(st.level - 1) * 0.25;
            let w = (p.base_demand * price_factor * weather_factor * level_factor).max(0.05);
            weights.push(w);
            total_weight += w;
        }

        let mut r = self.rng.next_f64() * total_weight;
        let mut chosen = candidates[0];
        for (i, &w) in weights.iter().enumerate() {
            r -= w;
            if r <= 0.0 {
                chosen = candidates[i];
                break;
            }
        }

        let avail = self.product_total_stock(chosen.id);
        let sell_price = self.state.products[chosen.id].sell_price;
        let max_qty = if self.state.property_stage == 0 {
            2
        } else if self.state.property_stage == 1 {
            3
        } else {
            4
        };
        let qty = (1 + (self.rng.next_f64() * f64::from(max_qty)).floor() as u32)
            .min(avail)
            .max(1);

        let customer_name = CUSTOMER_NAMES[self.rng.next_usize(CUSTOMER_NAMES.len())].to_string();
        let customer_type = if self.rng.next_f64() < 0.52 {
            CustomerType::Mahasiswa
        } else {
            CustomerType::Warga
        };
        let max_patience = if self.state.life_tier == 0 { 36.0 } else { 28.0 };

        // ~24% of orders after initial setup enter natural Indonesian bargaining (tawar-menawar)
        let should_bargain = self.state.total_sales_count >= 1 && self.rng.next_f64() < 0.24;
        let (status, offered_price, bargain_line) = if should_bargain {
            let disc = 0.80 + self.rng.next_f64() * 0.10;
            let offer = round_500(sell_price * disc).max(chosen.min_price * 0.85);
            (
                OrderStatus::Bargaining,
                offer,
                Some(format!(
                    "Bang, {} boleh {} aja ya per porsi? Langganan nih!",
                    chosen.name,
                    rp_compact(offer)
                )),
            )
        } else {
            (OrderStatus::Waiting, sell_price, None)
        };

        let id = self.next_uid("ord");

        self.state.active_orders.push(ActiveCustomerOrder {
            id,
            slot_index,
            customer_name,
            customer_type,
            stall_id: chosen.stall_id.to_string(),
            product_id: chosen.id.to_string(),
            product_name: chosen.name.to_string(),
            emoji: chosen.emoji.to_string(),
            qty,
            unit_price: sell_price,
            patience_left: max_patience,
            max_patience,
            status,
            serve_progress: 0.0,
            prep_seconds: chosen.prep_seconds,
            served_by_crew: false,
            reserved_owned_qty: 0,
            reserved_consigned_qty: 0,
            offered_price,
            bargain_rounds: 0,
            bargain_mood: 0.78,
            bargain_line,
        });
        self.emit();
    }

    /// Active Selling Action: Player clicks a queued customer or POS queue card to serve.
    pub fn serve_order(&mut self, order_id: &str) -> bool {
        self.start_serve_order(order_id, false)
    }

    pub fn respond_to_bargain(&mut self, order_id: &str, action: BargainAction) -> bool {
        if self.state.session_paused {
            return false;
        }
        let Some(idx) = self
            .state
            .active_orders
            .iter()
            .position(|o| o.id == order_id)
        else {
            return false;
        };
        if self.state.active_orders[idx].status != OrderStatus::Bargaining {
            return false;
        }

        match action {
            BargainAction::Accept => {
                let prev_unit_price = self.state.active_orders[idx].unit_price;
                let prev_status = self.state.active_orders[idx].status;
                let prev_mood = self.state.active_orders[idx].bargain_mood;
                let offered = self.state.active_orders[idx].offered_price;
                if offered > 0.0 {
                    self.state.active_orders[idx].unit_price = offered;
                }
                self.state.active_orders[idx].status = OrderStatus::Waiting;
                self.state.active_orders[idx].bargain_mood =
                    (prev_mood + 0.15).min(1.0);
                let ok = self.start_serve_order(order_id, false);
                if ok {
                    self.state.reputation = (self.state.reputation + 0.4).min(100.0);
                    self.push_toast(
                        "Tawaran diterima! Pembeli senang belanja di warungmu.",
                        ToastTone::Good,
                    );
                    self.emit();
                } else if let Some(o) = self.state.active_orders.iter_mut().find(|o| o.id == order_id) {
                    o.unit_price = prev_unit_price;
                    o.status = prev_status;
                    o.bargain_mood = prev_mood;
                }
                ok
            }
            BargainAction::Counter => {
                let ord = &self.state.active_orders[idx];
                let current_price = ord.unit_price;
                let offered = if ord.offered_price > 0.0 {
                    ord.offered_price
                } else {
                    round_500(current_price * 0.85)
                };
                let counter = round_500((current_price + offered) * 0.5);
                let rounds = ord.bargain_rounds;
                let mood = ord.bargain_mood;
                let accept_prob = (0.70 + (self.state.reputation - 50.0) * 0.004 + (mood - 0.5) * 0.25)
                    .clamp(0.25, 0.95);
                let roll = self.rng.next_f64();

                if rounds < 2 && roll < accept_prob {
                    let prev_unit_price = self.state.active_orders[idx].unit_price;
                    let prev_status = self.state.active_orders[idx].status;
                    let prev_rounds = self.state.active_orders[idx].bargain_rounds;
                    self.state.active_orders[idx].unit_price = counter;
                    self.state.active_orders[idx].status = OrderStatus::Waiting;
                    self.state.active_orders[idx].bargain_rounds += 1;
                    let ok = self.start_serve_order(order_id, false);
                    if ok {
                        self.state.reputation = (self.state.reputation + 0.25).min(100.0);
                        self.push_toast(
                            format!("Deal harga tengah {}! Pesanan langsung diracik.", rp_compact(counter)),
                            ToastTone::Good,
                        );
                        self.emit();
                    } else if let Some(o) = self.state.active_orders.iter_mut().find(|o| o.id == order_id) {
                        o.unit_price = prev_unit_price;
                        o.status = prev_status;
                        o.bargain_rounds = prev_rounds;
                    }
                    ok
                } else if rounds == 0 {
                    let ord_mut = &mut self.state.active_orders[idx];
                    ord_mut.offered_price = round_500(counter * 0.96);
                    ord_mut.bargain_rounds = 1;
                    ord_mut.bargain_mood = (ord_mut.bargain_mood - 0.15).max(0.1);
                    ord_mut.bargain_line = Some(format!(
                        "Wah segitu masih agak tinggi, {} deh ya?",
                        rp_compact(ord_mut.offered_price)
                    ));
                    self.push_sfx(SfxKind::Click);
                    self.emit();
                    true
                } else {
                    let cname = self.state.active_orders[idx].customer_name.clone();
                    self.state.active_orders.remove(idx);
                    self.state.reputation = (self.state.reputation - 0.25).max(10.0);
                    self.push_sfx(SfxKind::Click);
                    self.push_toast(
                        format!("{cname} batal beli karena belum cocok harga."),
                        ToastTone::Warn,
                    );
                    self.emit();
                    true
                }
            }
            BargainAction::Decline => {
                let cname = self.state.active_orders[idx].customer_name.clone();
                self.state.active_orders.remove(idx);
                self.state.reputation = (self.state.reputation - 0.2).max(10.0);
                self.push_sfx(SfxKind::Click);
                self.push_toast(
                    format!("Menolak tawaran {cname} dengan sopan."),
                    ToastTone::Info,
                );
                self.emit();
                true
            }
        }
    }

    pub fn approve_kasbon(&mut self, order_id: &str) -> bool {
        if self.state.session_paused {
            return false;
        }
        let Some(idx) = self
            .state
            .active_orders
            .iter()
            .position(|o| o.id == order_id)
        else {
            return false;
        };
        if self.state.active_orders[idx].status == OrderStatus::Serving {
            return false;
        }
        let open_count = self
            .state
            .kasbon_ledger
            .iter()
            .filter(|k| k.status == KasbonStatus::Open)
            .count();
        if open_count >= 12 {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                "Buku kasbon sedang penuh (maksimal 12 kasbon aktif)! Tagih yang jatuh tempo dulu.",
                ToastTone::Warn,
            );
            return false;
        }

        let ord = self.state.active_orders[idx].clone();
        let Some(ps) = self.state.products.get_mut(&ord.product_id) else {
            return false;
        };
        let avail = ps.stock + ps.consigned_stock;
        if avail == 0 {
            self.push_sfx(SfxKind::Error);
            self.push_toast("Stok produk habis, belum bisa beri kasbon!", ToastTone::Warn);
            return false;
        }
        let actual_qty = ord.qty.min(avail);
        let owned_take = ps.stock.min(actual_qty);
        let consigned_take = actual_qty - owned_take;
        ps.stock -= owned_take;
        ps.consigned_stock -= consigned_take;
        ps.sold_today += actual_qty;
        ps.sold_total += u64::from(actual_qty);

        self.state.active_orders.remove(idx);

        let amount = js_round(f64::from(actual_qty) * ord.unit_price);
        let kasbon_id = self.next_uid("kasbon");
        let trust_score = (0.68 + (self.state.reputation - 50.0) * 0.005).clamp(0.4, 0.98);
        let current_abs = abs_day(self.state.month, self.state.day);
        let due_abs_day = current_abs + 2;
        let due_day = display_day_from_abs(due_abs_day);
        self.state.kasbon_ledger.insert(
            0,
            KasbonEntry {
                id: kasbon_id,
                customer_name: ord.customer_name.clone(),
                product_name: ord.product_name.clone(),
                amount,
                day_created: self.state.day,
                due_day,
                due_abs_day,
                status: KasbonStatus::Open,
                trust_score,
            },
        );
        self.state.today_items_sold += actual_qty;
        self.state.total_sales_count += 1;
        self.state.reputation = (self.state.reputation + 0.8).min(100.0);
        self.add_xp(5);
        self.push_sfx(SfxKind::Coin);
        self.push_toast(
            format!(
                "Kasbon {} dicatat ({}) — jatuh tempo Hari {}.",
                ord.customer_name,
                rp_compact(amount),
                due_day
            ),
            ToastTone::Good,
        );
        self.check_life_progression();
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn collect_kasbon(&mut self, entry_id: &str) -> bool {
        let Some(idx) = self
            .state
            .kasbon_ledger
            .iter()
            .position(|k| k.id == entry_id)
        else {
            return false;
        };
        let entry = self.state.kasbon_ledger[idx].clone();
        if entry.status != KasbonStatus::Open {
            return false;
        }
        let current_abs = abs_day(self.state.month, self.state.day);
        let due_abs = effective_kasbon_due_abs(self.state.month, self.state.day, &entry);
        if current_abs < due_abs && entry.trust_score < 0.75 {
            self.push_sfx(SfxKind::Warn_Fallback());
            self.push_toast(
                format!(
                    "Kasbon {} baru jatuh tempo Hari {}!",
                    entry.customer_name, entry.due_day
                ),
                ToastTone::Warn,
            );
            return false;
        }

        self.state.kasbon_ledger[idx].status = KasbonStatus::Paid;
        self.state.cash += entry.amount;
        self.state.today_sales_revenue += entry.amount;
        self.state.total_revenue_all_time += entry.amount;
        if self.state.today_sales_revenue > self.state.daily_revenue_peak {
            self.state.daily_revenue_peak = self.state.today_sales_revenue;
        }
        self.state.reputation = (self.state.reputation + 0.3).min(100.0);
        self.push_sfx(SfxKind::CashRegister);
        self.outbox.push(OutboxEvent::SaleBurst(WorldSaleBurst {
            stall_id: "warkop".to_string(),
            order_id: None,
            amount: entry.amount,
            label: format!("+{} (Lunasi Kasbon)", rp_compact(entry.amount)),
            emoji: "📒".to_string(),
            is_vip: false,
        }));
        self.push_toast(
            format!(
                "Kasbon {} lunas +{}!",
                entry.customer_name,
                rp_compact(entry.amount)
            ),
            ToastTone::Good,
        );
        self.check_life_progression();
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    fn start_serve_order(&mut self, order_id: &str, by_crew: bool) -> bool {
        if self.state.session_paused {
            return false;
        }
        let Some(idx) = self
            .state
            .active_orders
            .iter()
            .position(|o| o.id == order_id)
        else {
            return false;
        };
        if self.state.active_orders[idx].status == OrderStatus::Serving {
            return false;
        }

        let product_id = self.state.active_orders[idx].product_id.clone();
        let desired_qty = self.state.active_orders[idx].qty;
        let stall_id = self.state.active_orders[idx].stall_id.clone();

        if let Some(ps) = self.state.products.get(&product_id)
            && (ps.stock + ps.consigned_stock) < desired_qty
            && ps.auto_restock
        {
            self.restock_product(&product_id, 12, true);
        }

        let Some(ps) = self.state.products.get_mut(&product_id) else {
            return false;
        };
        let avail = ps.stock + ps.consigned_stock;
        if avail == 0 {
            if !by_crew {
                self.push_sfx(SfxKind::Error);
                self.push_toast(
                    "Stok produk habis! Kulakan di Grosir atau ambil Titipan Agen dulu.",
                    ToastTone::Warn,
                );
            }
            return false;
        }

        let actual_qty = desired_qty.min(avail);
        let owned_take = ps.stock.min(actual_qty);
        let consigned_take = actual_qty - owned_take;
        ps.stock -= owned_take;
        ps.consigned_stock -= consigned_take;

        let crew_speed = self
            .state
            .stalls
            .get(&stall_id)
            .and_then(|st| st.partner_id.as_deref())
            .and_then(|pid| PARTNERS.iter().find(|p| p.id == pid))
            .map(|p| 1.0 + p.serve_speed_bonus)
            .unwrap_or(1.0);

        let ord = &mut self.state.active_orders[idx];
        ord.qty = actual_qty;
        ord.status = OrderStatus::Serving;
        ord.serve_progress = 0.0;
        ord.served_by_crew = by_crew;
        ord.reserved_owned_qty = owned_take;
        ord.reserved_consigned_qty = consigned_take;
        ord.prep_seconds = (ord.prep_seconds / crew_speed).max(0.35);

        if !by_crew {
            self.push_sfx(SfxKind::Click);
        }
        self.emit();
        true
    }

    fn finalize_served_order(&mut self, order_id: &str) {
        let Some(idx) = self
            .state
            .active_orders
            .iter()
            .position(|o| o.id == order_id)
        else {
            return;
        };
        let ord = self.state.active_orders.remove(idx);
        let Some(p_def) = PRODUCTS.iter().find(|p| p.id == ord.product_id) else {
            return;
        };

        let unit_cost = self.effective_wholesale_cost(p_def);
        let owned_rev = f64::from(ord.reserved_owned_qty) * ord.unit_price;
        let consigned_margin_unit = (ord.unit_price - unit_cost).max(500.0);
        let consigned_net = f64::from(ord.reserved_consigned_qty) * consigned_margin_unit;
        let cash_gain = js_round(owned_rev + consigned_net);
        let total_profit = js_round(
            f64::from(ord.reserved_owned_qty) * (ord.unit_price - unit_cost) + consigned_net,
        );
        let was_consigned = ord.reserved_consigned_qty > 0;

        if let Some(ps) = self.state.products.get_mut(p_def.id) {
            ps.sold_today += ord.qty;
            ps.sold_total += u64::from(ord.qty);
            ps.revenue_today += cash_gain;
            ps.profit_today += total_profit;
        }
        if let Some(st) = self.state.stalls.get_mut(&ord.stall_id) {
            st.revenue_today += cash_gain;
            st.sales_count_today += 1;
        }

        self.state.cash += cash_gain;
        self.state.today_sales_revenue += cash_gain;
        self.state.today_items_sold += ord.qty;
        self.state.today_customers_served += 1;
        self.state.total_sales_count += 1;
        self.state.total_revenue_all_time += cash_gain;
        if self.state.today_sales_revenue > self.state.daily_revenue_peak {
            self.state.daily_revenue_peak = self.state.today_sales_revenue;
        }

        let price_tag = self.get_price_demand_factor(p_def, ord.unit_price);
        match price_tag.tone {
            DemandTone::Good => {
                self.state.reputation = (self.state.reputation + 0.3).min(100.0);
            }
            DemandTone::Bad => {
                self.state.reputation = (self.state.reputation - 0.35).max(10.0);
            }
            DemandTone::Ok | DemandTone::Warn => {
                self.state.reputation = (self.state.reputation + 0.1).min(100.0);
            }
        }

        self.add_xp(if ord.served_by_crew { 3 } else { 6 });

        let uid = self.next_uid("sale");
        let time_text = format_hour(self.state.hour).unwrap_or_else(|_| "07:00".to_string());
        let entry = SaleLogEntry {
            id: uid,
            time_text,
            customer_name: ord.customer_name,
            customer_type: ord.customer_type,
            stall_id: ord.stall_id.clone(),
            product_id: ord.product_id.clone(),
            product_name: ord.product_name.clone(),
            emoji: ord.emoji.clone(),
            qty: ord.qty,
            unit_price: ord.unit_price,
            total_revenue: cash_gain,
            net_profit: total_profit,
            was_consigned,
        };
        self.state.sales_log.insert(0, entry);
        if self.state.sales_log.len() > 45 {
            self.state.sales_log.pop();
        }

        self.push_sfx(SfxKind::CashRegister);
        self.outbox.push(OutboxEvent::SaleBurst(WorldSaleBurst {
            stall_id: ord.stall_id,
            order_id: Some(ord.id),
            amount: cash_gain,
            label: if was_consigned {
                format!("+{} (Laba Titipan)", rp_compact(cash_gain))
            } else {
                format!("+{}", rp_compact(cash_gain))
            },
            emoji: ord.emoji,
            is_vip: false,
        }));
        self.check_life_progression();
        self.emit();
    }

    fn tick_crew_assistance(&mut self) {
        let mut to_serve: Vec<String> = Vec::new();
        for st in self.state.stalls.values() {
            if !st.unlocked || st.partner_id.is_none() {
                continue;
            }
            if let Some(ord) = self.state.active_orders.iter().find(|o| {
                o.stall_id == st.id
                    && o.status == OrderStatus::Waiting
                    && o.customer_type != CustomerType::Vip
                    && o.customer_type != CustomerType::Ojol
            }) {
                to_serve.push(ord.id.clone());
            }
        }
        for oid in to_serve {
            self.start_serve_order(&oid, true);
        }
    }

    fn tick_plot_businesses(&mut self) {
        let mut changed = false;
        for plot in &LAND_PLOTS {
            let Some(pb) = self.state.plot_businesses.get_mut(plot.id) else {
                continue;
            };
            if !pb.owned {
                continue;
            }

            let max_q = 4u8.saturating_add(pb.staff_count);
            if pb.stock > 0 && pb.queue_count < max_q && self.rng.next_f64() < 0.55 {
                pb.queue_count += 1;
                changed = true;
            }

            if pb.staff_count > 0 && pb.stock > 0 && pb.queue_count > 0 {
                pb.stock -= 1;
                pb.queue_count -= 1;
                let rev = js_round(plot.unit_price * pb.price_multiplier);
                pb.daily_revenue += rev;
                pb.mood = (pb.mood + 0.5).min(100.0);
                self.state.cash += rev;
                self.state.today_sales_revenue += rev;
                self.state.total_revenue_all_time += rev;
                self.state.total_sales_count += 1;
                self.state.today_items_sold += 1;
                changed = true;
            }

            if pb.active_issue.is_none() && self.rng.next_f64() < 0.06 {
                let issue = if pb.stock <= 4 {
                    "stok_menipis"
                } else if pb.queue_count >= max_q {
                    "antrean_padat"
                } else {
                    "komplain_kebersihan"
                };
                pb.active_issue = Some(issue.to_string());
                changed = true;
            }
        }
        if changed {
            self.check_life_progression();
            self.emit();
        }
    }

    pub fn serve_quick_order(&mut self, kind: RushOrderKind) -> QuickOrderOutcome {
        if self.state.session_paused {
            return QuickOrderOutcome {
                revenue: 0.0,
                product_name: "Dijeda".to_string(),
                combo: 1.0,
            };
        }
        let unlocked_products: Vec<&'static ProductDef> = PRODUCTS
            .iter()
            .filter(|p| self.is_product_available(p) && self.product_total_stock(p.id) > 0)
            .collect();
        let Some(&chosen) = unlocked_products
            .get(self.rng.next_usize(unlocked_products.len().max(1)))
        else {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                "Stok kosong! Kulakan dulu sebelum melayani order kilat Ojol/VIP.",
                ToastTone::Warn,
            );
            return QuickOrderOutcome {
                revenue: 0.0,
                product_name: "Stok Kosong".to_string(),
                combo: self.get_combo_multiplier(),
            };
        };

        self.state.combo_count = (self.state.combo_count + 1).min(12);
        self.state.combo_timer = 22.0;
        self.state.ojol_served_count += 1;

        let base_qty = if kind == RushOrderKind::Vip { 4 } else { 2 };
        let (qty, owned_take, consigned_take, sell_price) =
            if let Some(ps) = self.state.products.get_mut(chosen.id) {
                let avail = ps.stock + ps.consigned_stock;
                let q = avail.min(base_qty).max(1);
                let own = ps.stock.min(q);
                let con = q - own;
                ps.stock -= own;
                ps.consigned_stock -= con;
                ps.sold_today += q;
                ps.sold_total += u64::from(q);
                (q, own, con, ps.sell_price)
            } else {
                (1, 1, 0, chosen.base_price)
            };

        let unit_cost = self.effective_wholesale_cost(chosen);
        let combo_mult = self.get_combo_multiplier();
        let tip_base = if kind == RushOrderKind::Vip {
            if self.state.property_stage == 0 {
                18_000.0
            } else {
                35_000.0 * f64::from(self.state.property_stage + 1)
            }
        } else if self.state.property_stage == 0 {
            8_000.0
        } else {
            16_000.0 * f64::from(self.state.property_stage + 1)
        };

        let base_rev = f64::from(owned_take) * sell_price
            + f64::from(consigned_take) * (sell_price - unit_cost).max(500.0);
        let revenue = js_round((base_rev + tip_base) * combo_mult);
        let profit = js_round(revenue * 0.65);

        self.state.cash += revenue;
        self.state.today_sales_revenue += revenue;
        self.state.today_items_sold += qty;
        self.state.total_sales_count += 1;
        self.state.total_revenue_all_time += revenue;
        if self.state.today_sales_revenue > self.state.daily_revenue_peak {
            self.state.daily_revenue_peak = self.state.today_sales_revenue;
        }

        if let Some(st) = self.state.stalls.get_mut(chosen.stall_id) {
            st.revenue_today += revenue;
            st.sales_count_today += 1;
        }
        if let Some(ps) = self.state.products.get_mut(chosen.id) {
            ps.revenue_today += revenue;
            ps.profit_today += profit;
        }

        let rep_gain = if kind == RushOrderKind::Vip { 1.8 } else { 0.8 };
        self.state.reputation = (self.state.reputation + rep_gain).min(100.0);
        self.add_xp(if kind == RushOrderKind::Vip { 22 } else { 12 });

        let uid = self.next_uid("sale");
        let time_text = format_hour(self.state.hour).unwrap_or_else(|_| "07:00".to_string());
        let entry = SaleLogEntry {
            id: uid,
            time_text,
            customer_name: if kind == RushOrderKind::Vip {
                "Food Vlogger VIP".to_string()
            } else {
                format!("Ojol #{}", 100 + (self.state.ojol_served_count % 899))
            },
            customer_type: if kind == RushOrderKind::Vip {
                CustomerType::Vip
            } else {
                CustomerType::Ojol
            },
            stall_id: chosen.stall_id.to_string(),
            product_id: chosen.id.to_string(),
            product_name: format!(
                "{} ({})",
                chosen.name,
                if kind == RushOrderKind::Vip {
                    "VIP"
                } else {
                    "Kilat"
                }
            ),
            emoji: chosen.emoji.to_string(),
            qty,
            unit_price: sell_price,
            total_revenue: revenue,
            net_profit: profit,
            was_consigned: consigned_take > 0,
        };
        self.state.sales_log.insert(0, entry);
        if self.state.sales_log.len() > 45 {
            self.state.sales_log.pop();
        }

        self.push_sfx(SfxKind::CashRegister);
        self.push_ticker(format!(
            "{} {} +{} (Kombo x{:.1})",
            if kind == RushOrderKind::Vip {
                "VIP Terlayani!"
            } else {
                "Order Ojol Kilat!"
            },
            chosen.name,
            rp_compact(revenue),
            combo_mult
        ));
        self.check_life_progression();
        self.emit();

        QuickOrderOutcome {
            revenue,
            product_name: chosen.name.to_string(),
            combo: combo_mult,
        }
    }

    pub fn finish_day(&mut self) {
        let mut dividend = self.get_daily_dividend_income();
        let mut bills = self.compute_operational_costs();
        let upkeep = bills.listrik + bills.gas + bills.kebersihan + bills.gaji_kru + bills.sewa_lapak;
        let mut loan_paid = 0.0;

        for loan in &mut self.state.loans {
            let pay = loan.remaining_total.min(loan.daily_installment);
            loan.remaining_total -= pay;
            loan.days_left = loan.days_left.saturating_sub(1);
            loan_paid += pay;
        }
        self.state.loans.retain(|l| l.remaining_total > 0.0);
        bills.cicilan = js_round(loan_paid);

        // Daily yield / arisan / SHU dividends from early & bursa investments
        for a in &MARKET_ASSETS {
            if a.dividend_rate > 0.0
                && let Some(m) = self.state.market.get(a.id)
                && m.owned_qty > 0
            {
                let payout = js_round(f64::from(m.owned_qty) * m.price * a.dividend_rate);
                dividend += payout;
            }
        }

        // Settle supplier tempo if due
        let mut tempo_paid = 0.0;
        let current_abs_before_roll = abs_day(self.state.month, self.state.day);
        let tempo_due_abs = effective_tempo_due_abs(
            self.state.month,
            self.state.day,
            &self.state.supplier_tempo,
        );
        if self.state.supplier_tempo.owed_amount > 0.0
            && tempo_due_abs > 0
            && current_abs_before_roll >= tempo_due_abs
        {
            let available = (self.state.cash + dividend - upkeep - loan_paid).max(0.0);
            let owed = self.state.supplier_tempo.owed_amount;
            let pay = owed.min(available);
            tempo_paid = pay;
            self.state.supplier_tempo.owed_amount -= pay;
            if self.state.supplier_tempo.owed_amount <= 0.01 {
                self.state.supplier_tempo.owed_amount = 0.0;
                self.state.supplier_tempo.due_day = 0;
                self.state.supplier_tempo.due_abs_day = 0;
                self.state.supplier_tempo.overdue_days = 0;
            } else {
                self.state.supplier_tempo.overdue_days += 1;
                self.state.reputation = (self.state.reputation - 1.0).max(10.0);
            }
        }

        self.state.cash = (self.state.cash + dividend - upkeep - loan_paid - tempo_paid).max(0.0);
        self.state.today_dividend_revenue = dividend;

        let net_profit = self.state.today_sales_revenue + dividend
            - self.state.today_wholesale_spend
            - upkeep
            - loan_paid;

        self.state.reports.insert(
            0,
            DailyReport {
                day: self.state.day,
                month: self.state.month,
                sales_revenue: self.state.today_sales_revenue,
                dividend_revenue: dividend,
                wholesale_cost: self.state.today_wholesale_spend,
                upkeep_cost: upkeep,
                loan_cost: loan_paid,
                net_profit,
                items_sold: self.state.today_items_sold,
                bills: bills.clone(),
            },
        );
        if self.state.reports.len() > 15 {
            self.state.reports.pop();
        }

        self.state.hour = 6.0;
        self.state.day += 1;
        if self.state.day > 30 {
            self.state.day = 1;
            self.state.month += 1;
        }
        if self.state.mobile_cart_mode {
            self.state.work_state = "BEDROOM_WAKEUP".to_string();
            self.state.morning_prep_done = false;
            self.state.stamina = 100.0;
            self.state.active_orders.clear();
        }
        self.state.today_customers_served = 0;
        self.state.today_customers_missed = 0;

        // Organic Indonesian commodity price shifts on day rollover
        let sembako_delta = (self.rng.next_f64() - 0.48) * 0.08;
        self.state.sembako_index = (self.state.sembako_index + sembako_delta).clamp(0.88, 1.35);
        let gas_delta = (self.rng.next_f64() - 0.47) * 0.10;
        self.state.gas_chili_modifier =
            (self.state.gas_chili_modifier + gas_delta).clamp(0.90, 1.45);

        // Mark overdue kasbon entries older than due_abs + 5 as defaulted if trust is very low
        let current_abs = abs_day(self.state.month, self.state.day);
        let cur_month = self.state.month;
        let cur_day = self.state.day;
        for entry in &mut self.state.kasbon_ledger {
            if entry.status == KasbonStatus::Open {
                let due_abs = effective_kasbon_due_abs(cur_month, cur_day, entry);
                if due_abs > 0 && current_abs > due_abs + 5 && entry.trust_score < 0.45 {
                    entry.status = KasbonStatus::Defaulted;
                }
            }
        }

        let roll = self.rng.next_f64();
        let weather = if roll < 0.45 {
            WeatherType::Sunny
        } else if roll < 0.68 {
            WeatherType::Cloudy
        } else if roll < 0.86 {
            WeatherType::Hot
        } else {
            WeatherType::Rain
        };
        self.state.weather = weather;

        self.state.today_sales_revenue = 0.0;
        self.state.today_dividend_revenue = 0.0;
        self.state.today_wholesale_spend = 0.0;
        self.state.today_items_sold = 0;
        for st in self.state.stalls.values_mut() {
            st.revenue_today = 0.0;
            st.sales_count_today = 0;
        }
        for ps in self.state.products.values_mut() {
            ps.sold_today = 0;
            ps.revenue_today = 0.0;
            ps.profit_today = 0.0;
        }
        for pb in self.state.plot_businesses.values_mut() {
            pb.daily_revenue = 0.0;
            pb.daily_cost = 0.0;
        }

        let weather_desc = match weather {
            WeatherType::Sunny => "Cerah Semangat",
            WeatherType::Cloudy => "Sejuk Berawan",
            WeatherType::Hot => "Panas Terik (Es Teh & Galon laris!)",
            WeatherType::Rain => "Hujan Deras (Gorengan, Mie Rebus & Bakso laris!)",
        };
        self.push_toast(
            format!(
                "Hari {} dimulai! Laba kemarin {} • Cuaca: {}",
                self.state.day,
                rp_compact(net_profit),
                weather_desc
            ),
            if net_profit >= 0.0 {
                ToastTone::Good
            } else {
                ToastTone::Warn
            },
        );
        self.push_ticker(format!(
            "Bulan {}, Hari {} — {}",
            self.state.month, self.state.day, weather_desc
        ));
        self.check_life_progression();
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
    }

    pub fn tick_market_prices(&mut self) {
        for def in &MARKET_ASSETS {
            let Some(m) = self.state.market.get_mut(def.id) else {
                continue;
            };
            m.prev_price = m.price;
            let mean_reversion = ((def.base_price - m.price) / def.base_price) * 0.08;
            let shock = (self.rng.next_f64() - 0.5) * 2.0 * def.volatility;
            let raw_next = js_round(m.price * (1.0 + def.drift + mean_reversion + shock));
            let min_p = js_round(def.base_price * 0.35);
            let max_p = js_round(def.base_price * 2.8);
            let next = min_p.max(max_p.min(raw_next));
            m.price = next;
            m.history.push(next);
            if m.history.len() > 24 {
                m.history.remove(0);
            }
        }
    }

    pub fn spawn_random_drama_event(&mut self) {
        let has_genset = self
            .state
            .owned_facilities
            .iter()
            .any(|id| id == "genset_auto");
        let has_cctv = self
            .state
            .owned_facilities
            .iter()
            .any(|id| id == "cctv_guard");

        let mut pool = Vec::new();
        for e in &DRAMA_EVENTS {
            if e.min_life_tier > self.state.life_tier {
                continue;
            }
            if self
                .state
                .events
                .iter()
                .any(|ev| !ev.resolved && ev.def_id == e.id)
            {
                continue;
            }
            if e.id == "pln_padam" && has_genset && self.rng.next_f64() < 0.7 {
                continue;
            }
            if e.id == "preman_pungli" && has_cctv && self.rng.next_f64() < 0.65 {
                continue;
            }
            pool.push(e);
        }
        if pool.is_empty() {
            return;
        }
        let def = pool[self.rng.next_usize(pool.len())];
        let uid = self.next_uid("ev");
        let ev = ActiveDramaEvent {
            uid,
            def_id: def.id.to_string(),
            title: def.title.to_string(),
            sender: def.sender.to_string(),
            emoji: def.emoji.to_string(),
            body: def.body.to_string(),
            choices: def.choices.iter().map(|c| c.to_owned_choice()).collect(),
            day_created: self.state.day,
            resolved: false,
            resolution_text: None,
        };
        self.state.events.insert(0, ev.clone());
        if self.state.events.len() > 15 {
            self.state.events.pop();
        }
        self.push_sfx(SfxKind::Alert);
        self.outbox.push(OutboxEvent::DramaSpawned(ev.clone()));
        self.push_ticker(format!("Kabar baru: {} — buka menu Drama!", ev.title));
        self.emit();
    }

    // ==================== PLAYER ACTIONS ====================

    pub fn toggle_sound(&mut self) {
        self.state.sound_enabled = !self.state.sound_enabled;
        if self.state.sound_enabled {
            self.push_sfx(SfxKind::Click);
        }
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
    }

    pub fn set_graphics_quality(&mut self, quality: GraphicsQuality) {
        self.state.graphics_quality = quality;
        self.push_sfx(SfxKind::Click);
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
    }

    pub fn rename_business(&mut self, name: &str) {
        let clean: String = name.trim().chars().take(22).collect();
        if clean.is_empty() {
            return;
        }
        self.state.business_name = clean.clone();
        self.state.decor_customized_count += 1;
        self.push_sfx(SfxKind::Click);
        self.outbox
            .push(OutboxEvent::WorldMutated(WorldMutationReason::Decor));
        self.push_toast(
            format!("Papan nama diubah menjadi \"{clean}\"!"),
            ToastTone::Good,
        );
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
    }

    pub fn set_product_price(&mut self, product_id: &str, price: f64) {
        if !price.is_finite() {
            return;
        }
        let Some(def) = PRODUCTS.iter().find(|x| x.id == product_id) else {
            return;
        };
        let Some(ps) = self.state.products.get_mut(product_id) else {
            return;
        };
        let stepped = js_round(price / 500.0) * 500.0;
        if !stepped.is_finite() {
            return;
        }
        ps.sell_price = stepped.clamp(def.min_price, def.max_price);
        self.emit();
    }

    pub fn toggle_auto_restock(&mut self, product_id: &str) {
        if let Some(ps) = self.state.products.get_mut(product_id) {
            ps.auto_restock = !ps.auto_restock;
            self.push_sfx(SfxKind::Click);
            self.emit();
        }
    }

    pub fn restock_product(&mut self, product_id: &str, amount: u32, silent: bool) -> bool {
        let Some(def) = PRODUCTS.iter().find(|x| x.id == product_id) else {
            return false;
        };
        if !self.is_product_available(def) {
            return false;
        }
        let max_cap = self.get_max_stock(def);
        let current_total = self.product_total_stock(product_id);
        let space = max_cap.saturating_sub(current_total);
        let qty = space.min(amount);
        if qty == 0 {
            if !silent {
                self.push_toast(format!("Stok {} sudah penuh!", def.name), ToastTone::Info);
            }
            return false;
        }
        let unit_cost = self.effective_wholesale_cost(def);
        let cost = f64::from(qty) * unit_cost;
        if self.state.cash < cost {
            if !silent {
                self.push_sfx(SfxKind::Error);
                self.push_toast(
                    format!(
                        "Kas belum cukup untuk kulakan {} ({})",
                        def.name,
                        rp_compact(cost)
                    ),
                    ToastTone::Bad,
                );
            }
            return false;
        }
        self.state.cash -= cost;
        self.state.today_wholesale_spend += cost;
        self.state.restock_count += 1;
        if let Some(ps) = self.state.products.get_mut(product_id) {
            ps.stock += qty;
        }
        if !silent {
            self.push_sfx(SfxKind::Coin);
            self.push_toast(
                format!("Kulakan +{qty} {} ({})", def.name, rp_compact(cost)),
                ToastTone::Good,
            );
        }
        if self.state.active_orders.is_empty() {
            self.spawn_customer_order();
        }
        self.outbox
            .push(OutboxEvent::WorldMutated(WorldMutationReason::Decor));
        self.emit();
        true
    }

    pub fn restock_on_tempo(&mut self, product_id: &str, amount: u32) -> bool {
        if amount == 0 {
            return false;
        }
        if self.state.reputation < 45.0 {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                "Agen grosir butuh reputasi minimal 45 untuk belanja tempo!",
                ToastTone::Warn,
            );
            return false;
        }
        let Some(def) = PRODUCTS.iter().find(|x| x.id == product_id) else {
            return false;
        };
        if !self.is_product_available(def) {
            return false;
        }
        let max_cap = self.get_max_stock(def);
        let current_total = self.product_total_stock(product_id);
        let space = max_cap.saturating_sub(current_total);
        let qty = space.min(amount);
        if qty == 0 {
            self.push_toast(format!("Stok {} sudah penuh!", def.name), ToastTone::Info);
            return false;
        }
        let unit_cost = self.effective_wholesale_cost(def);
        let cost = f64::from(qty) * unit_cost;
        let limit = 250_000.0 + f64::from(self.state.life_tier) * 500_000.0;
        self.state.supplier_tempo.credit_limit = limit;
        if self.state.supplier_tempo.owed_amount + cost > limit {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                format!(
                    "Limit tempo grosir penuh (maks {}). Lunasi dulu tagihan tempo!",
                    rp_compact(limit)
                ),
                ToastTone::Bad,
            );
            return false;
        }

        self.state.supplier_tempo.owed_amount += cost;
        let current_abs = abs_day(self.state.month, self.state.day);
        let due_abs = current_abs + 1;
        self.state.supplier_tempo.due_abs_day = due_abs;
        self.state.supplier_tempo.due_day = display_day_from_abs(due_abs);
        self.state.today_wholesale_spend += cost;
        self.state.restock_count += 1;
        if let Some(ps) = self.state.products.get_mut(product_id) {
            ps.stock += qty;
        }
        if self.state.active_orders.is_empty() {
            self.spawn_customer_order();
        }
        self.push_sfx(SfxKind::Coin);
        self.push_toast(
            format!(
                "Kulakan Tempo +{qty} {} ({}) — jatuh tempo Hari {}.",
                def.name,
                rp_compact(cost),
                self.state.supplier_tempo.due_day
            ),
            ToastTone::Good,
        );
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn pay_supplier_tempo(&mut self, amount: Option<f64>) -> bool {
        let owed = self.state.supplier_tempo.owed_amount;
        if owed <= 0.0 {
            return false;
        }
        let pay = match amount {
            None => owed,
            Some(v) if v.is_finite() && v > 0.0 => v.min(owed),
            Some(_) => return false,
        };
        if pay <= 0.0 || self.state.cash < pay {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                format!("Kas belum cukup membayar tempo grosir ({}).", rp_compact(pay)),
                ToastTone::Bad,
            );
            return false;
        }
        self.state.cash -= pay;
        self.state.supplier_tempo.owed_amount = (owed - pay).max(0.0);
        if self.state.supplier_tempo.owed_amount <= 0.01 {
            self.state.supplier_tempo.owed_amount = 0.0;
            self.state.supplier_tempo.due_day = 0;
            self.state.supplier_tempo.due_abs_day = 0;
            self.state.supplier_tempo.overdue_days = 0;
            self.state.reputation = (self.state.reputation + 0.5).min(100.0);
        }
        self.push_sfx(SfxKind::Coin);
        self.push_toast(
            format!("Tagihan tempo grosir terbayar {}!", rp_compact(pay)),
            ToastTone::Good,
        );
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn restock_all_low(&mut self) -> u32 {
        let mut bought_items = 0u32;
        let mut total_cost = 0.0;
        for def in &PRODUCTS {
            if !self.is_product_available(def) {
                continue;
            }
            let max_cap = self.get_max_stock(def);
            let current = self.product_total_stock(def.id);
            let target = (f64::from(max_cap) * 0.65).floor() as u32;
            if current >= target {
                continue;
            }
            let need = target - current;
            let unit_cost = self.effective_wholesale_cost(def);
            let affordable = (self.state.cash / unit_cost).floor() as u32;
            let qty = need.min(affordable);
            if qty == 0 {
                continue;
            }
            let cost = f64::from(qty) * unit_cost;
            self.state.cash -= cost;
            self.state.today_wholesale_spend += cost;
            self.state.restock_count += 1;
            if let Some(ps) = self.state.products.get_mut(def.id) {
                ps.stock += qty;
            }
            bought_items += qty;
            total_cost += cost;
        }
        if bought_items > 0 {
            self.push_sfx(SfxKind::Coin);
            self.push_toast(
                format!(
                    "Kulakan cepat +{bought_items} item ({})",
                    rp_compact(total_cost)
                ),
                ToastTone::Good,
            );
            self.outbox
                .push(OutboxEvent::WorldMutated(WorldMutationReason::Decor));
            self.emit();
        } else {
            self.push_toast(
                "Semua stok masih aman atau kas belum cukup kulakan.",
                ToastTone::Info,
            );
        }
        bought_items
    }

    pub fn trigger_flash_sale(&mut self) -> bool {
        if self.state.flash_sale_timer > 0.0 || self.state.flash_sale_cooldown > 0.0 {
            self.push_toast("Promo Jam Ramai masih cooldown.", ToastTone::Warn);
            return false;
        }
        self.state.flash_sale_timer = 24.0;
        self.state.flash_sale_cooldown = 75.0;
        self.push_sfx(SfxKind::LevelUp);
        self.push_toast("PROMO RAMAI 2x aktif 24 detik!", ToastTone::Good);
        self.push_ticker("PROMO RAMAI 2x! Pelanggan berdatangan lebih cepat ke warungmu!");
        self.emit();
        true
    }

    /// Transitional no-op/compat shim: player already owns Home + Warung from Stage 0.
    pub fn buyout_cart(&mut self) -> bool {
        self.state.cart_owned = true;
        self.check_life_progression();
        self.emit();
        true
    }

    pub fn upgrade_property_stage(&mut self) -> bool {
        if self.state.property_stage >= 4 {
            return false;
        }
        let next_stage = self.state.property_stage + 1;
        let def = property_stage_def(next_stage);
        if self.state.cash < def.cost {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                format!(
                    "Kas kurang untuk membangun {} ({}).",
                    def.title,
                    rp_compact(def.cost)
                ),
                ToastTone::Bad,
            );
            return false;
        }

        self.state.cash -= def.cost;
        self.state.property_stage = next_stage;
        if next_stage >= 1 {
            self.state.mobile_cart_mode = false;
        }
        self.state.floors_built = def.floors;
        self.state.reputation = (self.state.reputation + 6.0).min(100.0);
        if next_stage == 2
            && (self.state.business_name == "Warung Rumah Kalibaru"
                || self.state.business_name == "Gerobak Kalibaru")
        {
            self.state.business_name = "Ruko Kalibaru".to_string();
        }
        self.add_xp(90 + u32::from(next_stage) * 45);
        self.push_sfx(SfxKind::Build);
        self.push_toast(
            format!("NAIK KELAS! {} berhasil dibangun!", def.title),
            ToastTone::Good,
        );
        self.push_ticker(format!("{} kini berdiri megah di Distrik Kalibaru!", def.title));
        self.outbox
            .push(OutboxEvent::WorldMutated(WorldMutationReason::Stage));
        self.check_life_progression();
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn unlock_stall(&mut self, stall_id: &str) -> bool {
        let Some(def) = STALLS.iter().find(|s| s.id == stall_id) else {
            return false;
        };
        if self
            .state
            .stalls
            .get(stall_id)
            .map(|st| st.unlocked)
            .unwrap_or(false)
        {
            return false;
        }
        if self.state.property_stage < def.min_stage {
            let stage_name = property_stage_def(def.min_stage).title;
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                format!("Bangun {} dulu untuk membuka {}!", stage_name, def.name),
                ToastTone::Warn,
            );
            return false;
        }
        if self.state.cash < def.unlock_cost {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                format!(
                    "Kas kurang untuk membuka {} ({}).",
                    def.name,
                    rp_compact(def.unlock_cost)
                ),
                ToastTone::Bad,
            );
            return false;
        }
        self.state.cash -= def.unlock_cost;
        if let Some(st) = self.state.stalls.get_mut(stall_id) {
            st.unlocked = true;
            st.level = 1;
        }
        for p in PRODUCTS.iter().filter(|p| p.stall_id == stall_id) {
            if let Some(ps) = self.state.products.get_mut(p.id) {
                ps.stock = ps.stock.max(8);
            }
        }
        self.state.reputation = (self.state.reputation + 4.0).min(100.0);
        self.add_xp(55);
        self.push_sfx(SfxKind::Build);
        self.push_toast(format!("Gerai {} resmi dibuka!", def.name), ToastTone::Good);
        self.outbox
            .push(OutboxEvent::WorldMutated(WorldMutationReason::Stall));
        self.check_life_progression();
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn upgrade_stall(&mut self, stall_id: &str) -> bool {
        let Some(def) = STALLS.iter().find(|s| s.id == stall_id) else {
            return false;
        };
        let (unlocked, level) = match self.state.stalls.get(stall_id) {
            Some(st) => (st.unlocked, st.level),
            None => return false,
        };
        if !unlocked || level >= 5 {
            return false;
        }
        let cost = self.get_stall_upgrade_cost(stall_id);
        if self.state.cash < cost {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                format!("Kas kurang untuk upgrade {} ({}).", def.name, rp_compact(cost)),
                ToastTone::Bad,
            );
            return false;
        }
        self.state.cash -= cost;
        if let Some(st) = self.state.stalls.get_mut(stall_id) {
            st.level += 1;
        }
        let new_level = level + 1;
        self.state.reputation = (self.state.reputation + 2.0).min(100.0);
        self.add_xp(35);
        self.push_sfx(SfxKind::Build);
        self.push_toast(
            format!("{} naik ke Level {}!", def.name, new_level),
            ToastTone::Good,
        );
        self.outbox
            .push(OutboxEvent::WorldMutated(WorldMutationReason::Stall));
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn buy_land_plot(&mut self, plot_id: &str) -> bool {
        let Some(plot) = LAND_PLOTS.iter().find(|p| p.id == plot_id) else {
            return false;
        };
        if self.state.unlocked_plots.iter().any(|p| p == plot_id) {
            return false;
        }
        if self.state.cash < plot.cost {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                format!("Kas kurang untuk membeli {} ({}).", plot.name, rp_compact(plot.cost)),
                ToastTone::Bad,
            );
            return false;
        }
        self.state.cash -= plot.cost;
        self.state.unlocked_plots.push(plot.id.to_string());
        if let Some(pb) = self.state.plot_businesses.get_mut(plot.id) {
            pb.owned = true;
            pb.level = 1;
            pb.stock = 15;
            pb.max_stock = 40;
            pb.price_multiplier = 1.0;
            pb.queue_count = 1;
            pb.mood = 80.0;
        }
        self.state.reputation = (self.state.reputation + plot.reputation_bonus).min(100.0);
        self.add_xp(120);
        self.push_sfx(SfxKind::Build);
        self.push_toast(
            format!("KAVLING DIBANGUN: {} kini aktif beroperasi!", plot.building_name),
            ToastTone::Good,
        );
        self.outbox
            .push(OutboxEvent::WorldMutated(WorldMutationReason::Plot));
        self.check_life_progression();
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    // ==================== ACTIVE 7 KAVLING ACTIONS ====================

    pub fn restock_plot(&mut self, plot_id: &str, qty: u32) -> bool {
        if qty == 0 {
            return false;
        }
        let Some(plot) = LAND_PLOTS.iter().find(|p| p.id == plot_id) else {
            return false;
        };
        let Some(pb) = self.state.plot_businesses.get(plot_id) else {
            return false;
        };
        if !pb.owned {
            return false;
        }
        let space = pb.max_stock.saturating_sub(pb.stock);
        let actual_qty = space.min(qty);
        if actual_qty == 0 {
            self.push_toast(
                format!("Stok {} sudah penuh!", plot.building_name),
                ToastTone::Info,
            );
            return false;
        }
        let cost = js_round(f64::from(actual_qty) * plot.unit_wholesale * self.state.sembako_index);
        if self.state.cash < cost {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                format!("Kas kurang untuk kulakan {} ({}).", plot.building_name, rp_compact(cost)),
                ToastTone::Bad,
            );
            return false;
        }
        self.state.cash -= cost;
        self.state.today_wholesale_spend += cost;
        if let Some(pb_mut) = self.state.plot_businesses.get_mut(plot_id) {
            pb_mut.stock += actual_qty;
            pb_mut.daily_cost += cost;
            if pb_mut.active_issue.as_deref() == Some("stok_menipis") {
                pb_mut.active_issue = None;
            }
        }
        self.push_sfx(SfxKind::Coin);
        self.push_toast(
            format!("Stok {} +{actual_qty} ({})", plot.building_name, rp_compact(cost)),
            ToastTone::Good,
        );
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn set_plot_price(&mut self, plot_id: &str, mult: f64) -> bool {
        if !mult.is_finite() {
            return false;
        }
        let Some(pb) = self.state.plot_businesses.get_mut(plot_id) else {
            return false;
        };
        if !pb.owned {
            return false;
        }
        let clamped = (js_round(mult * 20.0) / 20.0).clamp(0.7, 1.5);
        pb.price_multiplier = clamped;
        if clamped > 1.25 {
            pb.mood = (pb.mood - 2.0).max(20.0);
        } else if clamped <= 1.0 {
            pb.mood = (pb.mood + 1.5).min(100.0);
        }
        self.push_sfx(SfxKind::Click);
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn assign_plot_staff(&mut self, plot_id: &str) -> bool {
        let Some(plot) = LAND_PLOTS.iter().find(|p| p.id == plot_id) else {
            return false;
        };
        let Some(pb) = self.state.plot_businesses.get(plot_id) else {
            return false;
        };
        if !pb.owned || pb.staff_count >= 3 {
            return false;
        }
        if self.state.cash < plot.staff_hire_cost {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                format!(
                    "Kas kurang merekrut staf {} ({}).",
                    plot.building_name,
                    rp_compact(plot.staff_hire_cost)
                ),
                ToastTone::Bad,
            );
            return false;
        }
        self.state.cash -= plot.staff_hire_cost;
        if let Some(pb_mut) = self.state.plot_businesses.get_mut(plot_id) {
            pb_mut.staff_count += 1;
            pb_mut.daily_cost += plot.staff_hire_cost;
            pb_mut.mood = (pb_mut.mood + 3.0).min(100.0);
        }
        self.add_xp(30);
        self.push_sfx(SfxKind::Coin);
        self.push_toast(
            format!("Staf baru ditempatkan di {}!", plot.building_name),
            ToastTone::Good,
        );
        self.outbox
            .push(OutboxEvent::WorldMutated(WorldMutationReason::Plot));
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn serve_plot_customer(&mut self, plot_id: &str) -> bool {
        let Some(plot) = LAND_PLOTS.iter().find(|p| p.id == plot_id) else {
            return false;
        };
        let Some(pb) = self.state.plot_businesses.get_mut(plot_id) else {
            return false;
        };
        if !pb.owned || pb.stock == 0 {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                format!("Stok {} habis! Isi ulang stok kavling dulu.", plot.building_name),
                ToastTone::Warn,
            );
            return false;
        }
        pb.stock -= 1;
        pb.queue_count = pb.queue_count.saturating_sub(1);
        let rev = js_round(plot.unit_price * pb.price_multiplier);
        pb.daily_revenue += rev;
        pb.mood = (pb.mood + 2.0).min(100.0);
        if pb.active_issue.as_deref() == Some("antrean_padat") {
            pb.active_issue = None;
        }

        self.state.cash += rev;
        self.state.today_sales_revenue += rev;
        self.state.total_revenue_all_time += rev;
        self.state.total_sales_count += 1;
        self.state.today_items_sold += 1;
        if self.state.today_sales_revenue > self.state.daily_revenue_peak {
            self.state.daily_revenue_peak = self.state.today_sales_revenue;
        }
        self.state.reputation = (self.state.reputation + 0.2).min(100.0);
        self.add_xp(8);
        self.push_sfx(SfxKind::CashRegister);
        self.outbox.push(OutboxEvent::SaleBurst(WorldSaleBurst {
            stall_id: plot.id.to_string(),
            order_id: None,
            amount: rev,
            label: format!("+{} ({})", rp_compact(rev), plot.building_name),
            emoji: plot.emoji.to_string(),
            is_vip: false,
        }));
        self.check_life_progression();
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn resolve_plot_story(&mut self, plot_id: &str, choice_id: &str) -> bool {
        let Some(plot) = LAND_PLOTS.iter().find(|p| p.id == plot_id) else {
            return false;
        };
        let Some(pb) = self.state.plot_businesses.get(plot_id) else {
            return false;
        };
        if !pb.owned {
            return false;
        }

        let clean = choice_id.trim();
        if clean == "upgrade_layanan"
            && pb.story_stage >= 3
            && pb.level >= 5
            && pb.active_issue.is_none()
        {
            self.push_toast(
                format!("{} sudah mencapai level & layanan maksimal!", plot.building_name),
                ToastTone::Info,
            );
            return false;
        }
        let (cost, rep_gain, mood_gain, level_up, queue_add, msg) = match clean {
            "upgrade_layanan" => (
                250_000.0,
                2.5,
                8.0,
                true,
                1u8,
                format!("Layanan {} ditingkatkan! Kapasitas & mutu naik.", plot.building_name),
            ),
            "promo_warga" => (
                100_000.0,
                1.5,
                6.0,
                false,
                2u8,
                format!("Promo warga di {} bikin antrean ramai!", plot.building_name),
            ),
            _ => (
                0.0,
                0.6,
                4.0,
                false,
                0u8,
                format!("Kendala operasional {} berhasil dibereskan!", plot.building_name),
            ),
        };

        if cost > 0.0 && self.state.cash < cost {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                format!("Kas tidak cukup ({}).", rp_compact(cost)),
                ToastTone::Bad,
            );
            return false;
        }

        self.state.cash -= cost;
        if let Some(pb_mut) = self.state.plot_businesses.get_mut(plot_id) {
            pb_mut.daily_cost += cost;
            pb_mut.story_stage = (pb_mut.story_stage + 1).min(3);
            pb_mut.active_issue = None;
            pb_mut.mood = (pb_mut.mood + mood_gain).min(100.0);
            pb_mut.queue_count = (pb_mut.queue_count + queue_add).min(8);
            if level_up && pb_mut.level < 5 {
                pb_mut.level += 1;
                pb_mut.max_stock += 15;
            }
        }
        self.state.reputation = (self.state.reputation + rep_gain).min(100.0);
        self.add_xp(25);
        self.push_sfx(SfxKind::Build);
        self.push_toast(msg, ToastTone::Good);
        self.outbox
            .push(OutboxEvent::WorldMutated(WorldMutationReason::Plot));
        self.check_life_progression();
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn hire_partner(&mut self, partner_id: &str) -> bool {
        let Some(p) = PARTNERS.iter().find(|x| x.id == partner_id) else {
            return false;
        };
        if self.state.hired_partners.iter().any(|h| h == partner_id) {
            return false;
        }
        if self.state.cash < p.hire_cost {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                format!("Kas kurang untuk merekrut {} ({}).", p.name, rp_compact(p.hire_cost)),
                ToastTone::Bad,
            );
            return false;
        }
        self.state.cash -= p.hire_cost;
        self.state.hired_partners.push(p.id.to_string());
        self.state.reputation = (self.state.reputation + p.rep_bonus).min(100.0);

        let mut assigned_stall_id: Option<&'static str> = None;
        for s_def in &STALLS {
            if let Some(st) = self.state.stalls.get(s_def.id)
                && st.unlocked
                && st.partner_id.is_none()
                && s_def.category == p.specialty
            {
                assigned_stall_id = Some(s_def.id);
                break;
            }
        }
        if assigned_stall_id.is_none() {
            for s_def in &STALLS {
                if let Some(st) = self.state.stalls.get(s_def.id)
                    && st.unlocked
                    && st.partner_id.is_none()
                {
                    assigned_stall_id = Some(s_def.id);
                    break;
                }
            }
        }
        if let Some(sid) = assigned_stall_id
            && let Some(st) = self.state.stalls.get_mut(sid)
        {
            st.partner_id = Some(p.id.to_string());
        }

        self.add_xp(50);
        self.push_sfx(SfxKind::Coin);
        self.push_toast(
            format!("{} resmi bergabung membantu antrean gerai!", p.name),
            ToastTone::Good,
        );
        self.outbox
            .push(OutboxEvent::WorldMutated(WorldMutationReason::Crew));
        self.check_life_progression();
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn assign_partner(&mut self, partner_id: &str, stall_id: Option<&str>) {
        for st in self.state.stalls.values_mut() {
            if st.partner_id.as_deref() == Some(partner_id) {
                st.partner_id = None;
            }
        }
        if let Some(sid) = stall_id
            && let Some(st) = self.state.stalls.get_mut(sid)
            && st.unlocked
        {
            st.partner_id = Some(partner_id.to_string());
        }
        self.push_sfx(SfxKind::Click);
        self.outbox
            .push(OutboxEvent::WorldMutated(WorldMutationReason::Crew));
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
    }

    pub fn buy_facility(&mut self, facility_id: &str) -> bool {
        let Some(f) = FACILITIES.iter().find(|x| x.id == facility_id) else {
            return false;
        };
        if self.state.owned_facilities.iter().any(|x| x == facility_id) {
            return false;
        }
        if self.state.cash < f.cost {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                format!("Kas kurang untuk {} ({}).", f.name, rp_compact(f.cost)),
                ToastTone::Bad,
            );
            return false;
        }
        self.state.cash -= f.cost;
        self.state.owned_facilities.push(f.id.to_string());
        self.state.reputation = (self.state.reputation + f.rep_boost).min(100.0);
        self.add_xp(55);
        self.push_sfx(SfxKind::Build);
        self.push_toast(format!("Fasilitas {} terpasang!", f.name), ToastTone::Good);
        self.outbox
            .push(OutboxEvent::WorldMutated(WorldMutationReason::Decor));
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn buy_or_apply_theme(&mut self, theme_id: &str) -> bool {
        let Some(theme) = DECOR_THEMES.iter().find(|t| t.id == theme_id) else {
            return false;
        };
        if !self.state.owned_themes.iter().any(|t| t == theme_id) {
            if self.state.cash < theme.cost {
                self.push_sfx(SfxKind::Error);
                self.push_toast(
                    format!("Kas kurang untuk tema {} ({}).", theme.name, rp_compact(theme.cost)),
                    ToastTone::Bad,
                );
                return false;
            }
            self.state.cash -= theme.cost;
            self.state.owned_themes.push(theme.id.to_string());
        }
        self.state.decor_theme_id = theme.id.to_string();
        self.state.decor_customized_count += 1;
        self.state.reputation = (self.state.reputation + 1.5).min(100.0);
        self.push_sfx(SfxKind::Build);
        self.outbox
            .push(OutboxEvent::WorldMutated(WorldMutationReason::Decor));
        self.push_toast(format!("Tema \"{}\" diterapkan!", theme.name), ToastTone::Good);
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn buy_decor_feature(&mut self, feature: DecorFeature) -> bool {
        let (cost, label) = match feature {
            DecorFeature::Cat => (900_000.0, "Kucing Oren Maskot"),
            DecorFeature::Lights => (1_200_000.0, "Lampu Taman Gantung"),
            DecorFeature::Neon => (2_400_000.0, "Neon Sign Atap Glowing"),
        };
        let already = match feature {
            DecorFeature::Cat => self.state.has_mascot_cat,
            DecorFeature::Lights => self.state.has_fairy_lights,
            DecorFeature::Neon => self.state.has_roof_neon,
        };
        if already {
            return false;
        }
        if self.state.cash < cost {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                format!("Kas kurang untuk {} ({}).", label, rp_compact(cost)),
                ToastTone::Bad,
            );
            return false;
        }
        self.state.cash -= cost;
        match feature {
            DecorFeature::Cat => self.state.has_mascot_cat = true,
            DecorFeature::Lights => self.state.has_fairy_lights = true,
            DecorFeature::Neon => self.state.has_roof_neon = true,
        }
        self.state.decor_customized_count += 1;
        self.state.reputation = (self.state.reputation + 3.0).min(100.0);
        self.add_xp(30);
        self.push_sfx(SfxKind::Build);
        self.outbox
            .push(OutboxEvent::WorldMutated(WorldMutationReason::Decor));
        self.push_toast(format!("{label} kini hadir di kawasanmu!"), ToastTone::Good);
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn trade_market(&mut self, asset_id: &str, qty: i32) -> bool {
        if qty == 0 {
            return false;
        }
        let Some(def) = MARKET_ASSETS.iter().find(|a| a.id == asset_id) else {
            return false;
        };
        let Some(m) = self.state.market.get(asset_id).cloned() else {
            return false;
        };

        if qty > 0 {
            let buy_qty = qty as u32;
            let cost = m.price * f64::from(buy_qty);
            if self.state.cash < cost {
                self.push_sfx(SfxKind::Error);
                self.push_toast(
                    format!("Kas tidak cukup membeli {}x {}.", buy_qty, def.ticker),
                    ToastTone::Bad,
                );
                return false;
            }
            let total_qty = m.owned_qty + buy_qty;
            let avg =
                (m.avg_buy_price * f64::from(m.owned_qty) + cost) / f64::from(total_qty.max(1));
            self.state.cash -= cost;
            if let Some(target) = self.state.market.get_mut(asset_id) {
                target.owned_qty = total_qty;
                target.avg_buy_price = avg;
            }
            self.push_sfx(SfxKind::Coin);
            self.push_toast(
                format!("Beli {}x {} ({})", buy_qty, def.ticker, rp_compact(cost)),
                ToastTone::Good,
            );
        } else {
            let sell_qty = (-qty) as u32;
            if m.owned_qty < sell_qty {
                return false;
            }
            let proceeds = m.price * f64::from(sell_qty);
            self.state.cash += proceeds;
            if let Some(target) = self.state.market.get_mut(asset_id) {
                target.owned_qty -= sell_qty;
                if target.owned_qty == 0 {
                    target.avg_buy_price = 0.0;
                }
            }
            self.push_sfx(SfxKind::CashRegister);
            self.push_toast(
                format!("Jual {}x {} (+{})", sell_qty, def.ticker, rp_compact(proceeds)),
                ToastTone::Good,
            );
        }
        self.check_life_progression();
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn take_loan(&mut self, offer_id: &str) -> bool {
        let Some(offer) = LOAN_OFFERS.iter().find(|l| l.id == offer_id) else {
            return false;
        };
        let net_worth = self.get_total_assets();
        if self.state.reputation < offer.min_reputation
            || self.state.total_sales_count < offer.min_total_sales
            || net_worth < offer.min_net_worth
        {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                format!(
                    "{} butuh reputasi ≥ {:.0}, {} transaksi & aset ≥ {}!",
                    offer.name,
                    offer.min_reputation,
                    offer.min_total_sales,
                    rp_compact(offer.min_net_worth)
                ),
                ToastTone::Warn,
            );
            return false;
        }
        if self.state.loans.len() >= 2 {
            self.push_sfx(SfxKind::Error);
            self.push_toast("Maksimal 2 pinjaman aktif sekaligus.", ToastTone::Warn);
            return false;
        }
        let total_repay = js_round(offer.principal * (1.0 + offer.interest_rate));
        let daily_installment = js_round(total_repay / f64::from(offer.term_days));
        let id = self.next_uid("loan");
        self.state.loans.push(ActiveLoan {
            id,
            offer_id: offer.id.to_string(),
            name: offer.name.to_string(),
            remaining_total: total_repay,
            daily_installment,
            days_left: offer.term_days,
        });
        self.state.cash += offer.principal;
        self.push_sfx(SfxKind::CashRegister);
        self.push_toast(
            format!("Pinjaman {} cair +{}!", offer.name, rp_compact(offer.principal)),
            ToastTone::Good,
        );
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn repay_loan(&mut self, loan_id: &str) -> bool {
        let Some(idx) = self.state.loans.iter().position(|l| l.id == loan_id) else {
            return false;
        };
        let remaining = self.state.loans[idx].remaining_total;
        if self.state.cash < remaining {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                format!("Kas kurang untuk melunasi {}.", rp_compact(remaining)),
                ToastTone::Bad,
            );
            return false;
        }
        let loan = self.state.loans.remove(idx);
        self.state.cash -= remaining;
        self.state.reputation = (self.state.reputation + 2.0).min(100.0);
        self.push_sfx(SfxKind::Coin);
        self.push_toast(format!("Pinjaman {} LUNAS!", loan.name), ToastTone::Good);
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn claim_mission(&mut self, mission_id: &str) -> bool {
        let Some(m) = MISSIONS.iter().find(|x| x.id == mission_id) else {
            return false;
        };
        if self.state.claimed_missions.iter().any(|c| c == mission_id) {
            return false;
        }
        if self.get_mission_progress(m.metric) < m.target {
            return false;
        }
        self.state.claimed_missions.push(mission_id.to_string());
        self.state.cash += m.reward_cash;
        self.add_xp(m.reward_xp);
        self.push_sfx(SfxKind::LevelUp);
        self.push_toast(
            format!(
                "Misi \"{}\" selesai! +{} & +{} XP",
                m.title,
                rp_compact(m.reward_cash),
                m.reward_xp
            ),
            ToastTone::Good,
        );
        self.check_life_progression();
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn resolve_drama_event(&mut self, uid: &str, choice_index: usize) -> bool {
        let Some(ev_idx) = self.state.events.iter().position(|e| e.uid == uid) else {
            return false;
        };
        if self.state.events[ev_idx].resolved {
            return false;
        }
        let Some(ch) = self.state.events[ev_idx].choices.get(choice_index).cloned() else {
            return false;
        };

        let mut cash_delta = ch.cash_delta;
        if self.state.events[ev_idx].def_id == "pln_padam"
            && choice_index == 0
            && self
                .state
                .owned_facilities
                .iter()
                .any(|f| f == "genset_auto")
        {
            cash_delta = 0.0;
        }

        if cash_delta < 0.0 && self.state.cash < cash_delta.abs() {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                format!("Kas tidak cukup untuk opsi ini ({}).", rp_compact(cash_delta.abs())),
                ToastTone::Bad,
            );
            return false;
        }

        self.state.cash += cash_delta;
        if ch.rep_delta != 0.0 {
            self.state.reputation = (self.state.reputation + ch.rep_delta).clamp(5.0, 100.0);
        }
        if ch.xp_delta > 0 {
            self.add_xp(ch.xp_delta);
        }
        if ch.traffic_boost_sec > 0.0 {
            self.state.viral_boost_timer = self.state.viral_boost_timer.max(ch.traffic_boost_sec);
        }
        if ch.restock_bonus > 0 {
            for p in &PRODUCTS {
                if self.is_product_available(p) {
                    let max_cap = self.get_max_stock(p);
                    if let Some(ps) = self.state.products.get_mut(p.id) {
                        ps.stock = (ps.stock + ch.restock_bonus).min(max_cap);
                    }
                }
            }
        }

        self.state.events[ev_idx].resolved = true;
        self.state.events[ev_idx].resolution_text = Some(ch.result_text);
        self.state.resolved_events_count += 1;
        self.push_sfx(SfxKind::Coin);
        self.check_life_progression();
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    // ==================== BLUEPRINT v1.1 MOBILE CART & MORNING ROUTINE ====================

    pub fn set_work_state(&mut self, next_state: &str) {
        let clean = next_state.trim();
        if clean.is_empty() || self.state.work_state == clean {
            return;
        }
        self.state.work_state = clean.to_string();
        self.emit();
    }

    pub fn set_stamina(&mut self, val: f64) {
        if !val.is_finite() {
            return;
        }
        self.state.stamina = val.clamp(0.0, 100.0);
    }

    /// Morning Prep at Ruang Tengah/Dapur: ensures the cart box has sellable starter items
    /// (anti soft-lock on slow days) and marks morning prep complete.
    pub fn complete_morning_prep(&mut self) -> u32 {
        let current_total: u32 = PRODUCTS
            .iter()
            .filter(|p| self.is_product_available(p))
            .map(|p| self.product_total_stock(p.id))
            .sum();

        if current_total < 8 {
            for (pid, min_qty) in [
                ("es_teh_jumbo", 4u32),
                ("gorengan_mix", 4u32),
                ("kopi_tubruk", 4u32),
                ("mie_rebus", 3u32),
                ("sembako_eceran", 3u32),
            ] {
                if let Some(ps) = self.state.products.get_mut(pid) {
                    let have = ps.stock + ps.consigned_stock;
                    if have < min_qty {
                        ps.consigned_stock += min_qty - have;
                    }
                }
            }
        }

        self.state.morning_prep_done = true;
        let final_total: u32 = PRODUCTS
            .iter()
            .filter(|p| self.is_product_available(p))
            .map(|p| self.product_total_stock(p.id))
            .sum();

        self.push_sfx(SfxKind::Coin);
        self.push_toast(
            format!("Persiapan pagi beres! {final_total} porsi siap dimuat ke kotak gerobak."),
            ToastTone::Good,
        );
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        final_total
    }

    /// Spawns a customer order triggered organically by OnBellRung (street pedestrian or house resident).
    pub fn spawn_cart_customer(
        &mut self,
        customer_name: &str,
        customer_type: CustomerType,
        max_concurrent: usize,
        is_regular: bool,
    ) -> Option<ActiveCustomerOrder> {
        let cap = max_concurrent.clamp(1, 6);
        if self.state.active_orders.len() >= cap {
            return None;
        }
        let free_slot = (0..cap).find(|slot| {
            !self
                .state
                .active_orders
                .iter()
                .any(|o| o.slot_index == *slot)
        })?;

        let candidates: Vec<&'static ProductDef> = PRODUCTS
            .iter()
            .filter(|p| self.is_product_available(p) && self.product_total_stock(p.id) > 0)
            .collect();
        if candidates.is_empty() {
            return None;
        }

        let chosen = candidates[self.rng.next_usize(candidates.len())];
        let avail = self.product_total_stock(chosen.id);
        let sell_price = self.state.products[chosen.id].sell_price;
        let max_qty = if is_regular { 2 } else { 1 };
        let qty = (1 + (self.rng.next_f64() * f64::from(max_qty)).floor() as u32)
            .min(avail)
            .max(1);

        let clean_name = if customer_name.trim().is_empty() {
            CUSTOMER_NAMES[self.rng.next_usize(CUSTOMER_NAMES.len())].to_string()
        } else {
            customer_name.trim().to_string()
        };

        let max_patience = if is_regular { 52.0 } else { 44.0 };
        let should_bargain =
            self.state.day >= 2 && self.state.total_sales_count >= 2 && self.rng.next_f64() < 0.18;
        let (status, offered_price, bargain_line) = if should_bargain {
            let offer = round_500(sell_price * 0.85).max(chosen.min_price * 0.85);
            (
                OrderStatus::Bargaining,
                offer,
                Some(format!(
                    "Bang, {} boleh {} aja ya? Langganan kompleks nih!",
                    chosen.name,
                    rp_compact(offer)
                )),
            )
        } else {
            (OrderStatus::Waiting, sell_price, None)
        };

        let order = ActiveCustomerOrder {
            id: self.next_uid("cart_ord"),
            slot_index: free_slot,
            customer_name: clean_name,
            customer_type,
            stall_id: chosen.stall_id.to_string(),
            product_id: chosen.id.to_string(),
            product_name: chosen.name.to_string(),
            emoji: chosen.emoji.to_string(),
            qty,
            unit_price: sell_price,
            patience_left: max_patience,
            max_patience,
            status,
            serve_progress: 0.0,
            prep_seconds: chosen.prep_seconds,
            served_by_crew: false,
            reserved_owned_qty: 0,
            reserved_consigned_qty: 0,
            offered_price,
            bargain_rounds: 0,
            bargain_mood: if is_regular { 0.9 } else { 0.78 },
            bargain_line,
        };
        self.state.active_orders.push(order.clone());
        self.emit();
        Some(order)
    }

    /// Cancels an active cart order when the player keeps pushing > 10m away (Lost Customer).
    pub fn cancel_order_lost(&mut self, order_id: &str) -> bool {
        let Some(idx) = self
            .state
            .active_orders
            .iter()
            .position(|o| o.id == order_id)
        else {
            return false;
        };
        let ord = self.state.active_orders.remove(idx);
        // Restore any reserved stock if it was mid-serve
        if ord.status == OrderStatus::Serving
            && let Some(ps) = self.state.products.get_mut(&ord.product_id)
        {
            ps.stock += ord.reserved_owned_qty;
            ps.consigned_stock += ord.reserved_consigned_qty;
        }
        self.state.missed_customers_count += 1;
        self.state.today_customers_missed += 1;
        self.state.reputation = (self.state.reputation - 0.25).max(15.0);
        self.push_toast(
            format!(
                "{} batal beli karena gerobak terus jalan menjauh (> 10 m).",
                ord.customer_name
            ),
            ToastTone::Warn,
        );
        self.emit();
        true
    }

    /// Finishes the current day from Bedroom sleep, captures DailySummaryPayload,
    /// and rolls over cleanly to the next day at 06:00 with the next DailyTrafficState.
    pub fn finish_day_with_traffic(
        &mut self,
        next_traffic_state: &str,
        next_consecutive_slow: u8,
    ) -> DailySummaryPayload {
        let summary_day = self.state.day;
        let summary_month = self.state.month;
        let traffic_state = self.state.daily_traffic_state.clone();
        let customers_served = self.state.today_customers_served;
        let customers_missed = self.state.today_customers_missed;
        let gross_revenue = self.state.today_sales_revenue;
        let material_cost = self.state.today_wholesale_spend;
        let upkeep_cost = self.get_daily_upkeep();

        self.finish_day();

        let net_profit = self
            .state
            .reports
            .first()
            .map(|r| r.net_profit)
            .unwrap_or(gross_revenue - material_cost - upkeep_cost);
        let ending_cash = self.state.cash;

        if !next_traffic_state.trim().is_empty() {
            self.state.daily_traffic_state = next_traffic_state.trim().to_string();
        }
        self.state.consecutive_slow_days = next_consecutive_slow;
        self.state.work_state = "BEDROOM_WAKEUP".to_string();
        self.state.hour = 6.0;
        self.state.morning_prep_done = false;
        self.state.stamina = 100.0;
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();

        DailySummaryPayload {
            day: summary_day,
            month: summary_month,
            traffic_state,
            customers_served,
            customers_missed,
            gross_revenue,
            material_cost,
            upkeep_cost,
            net_profit,
            ending_cash,
        }
    }

    pub fn format_full_rp(amount: f64) -> String {
        rp_full(amount)
    }

    pub fn format_compact_rp(amount: f64) -> String {
        rp_compact(amount)
    }
}

trait SfxKindCompat {
    #[allow(non_snake_case)]
    fn Warn_Fallback() -> Self;
}

impl SfxKindCompat for SfxKind {
    fn Warn_Fallback() -> Self {
        Self::Error
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn initial_state_is_fair_zero_start() {
        let store = GameStore::new_deterministic(42);
        assert_eq!(store.state.cash, 0.0);
        assert_eq!(store.get_total_assets(), 0.0);
        assert_eq!(store.state.life_stage, LifeStage::RumahWarungAwal);
        assert_eq!(store.state.life_tier, 0);
        assert_eq!(store.state.property_stage, 0);
        assert!(store.state.cart_owned);
        assert!(store.state.mobile_cart_mode);
        assert_eq!(store.state.work_state, "BEDROOM_WAKEUP");
        assert_eq!(store.state.daily_traffic_state, "SLOW");
        assert_eq!(store.state.hour, 6.0);
        assert_eq!(store.state.business_name, "Gerobak Kalibaru");
        assert!(store.state.stalls["warkop"].unlocked);
        assert!(!store.state.stalls["sembako"].unlocked);
        assert!(!store.state.stalls["bakso"].unlocked);
        assert_eq!(store.state.products["es_teh_jumbo"].stock, 0);
        assert_eq!(store.state.products["es_teh_jumbo"].consigned_stock, 4);
        assert_eq!(store.state.products["gorengan_mix"].consigned_stock, 4);
        assert_eq!(store.state.products["kopi_tubruk"].consigned_stock, 4);
        assert_eq!(store.state.products["mie_rebus"].consigned_stock, 3);
        assert_eq!(store.state.products["sembako_eceran"].consigned_stock, 3);
        assert_eq!(store.state.plot_businesses.len(), 7);
        assert!(store.state.plot_businesses.values().all(|pb| !pb.owned));
        // Blueprint v1.1: zero auto-spawned stationary warung customers at 06:00 wakeup
        assert!(store.state.active_orders.is_empty());
        assert_eq!(store.get_daily_upkeep(), 0.0);
    }

    #[test]
    fn idle_without_serving_earns_zero_cash() {
        let mut store = GameStore::new_deterministic(7);
        store.set_work_state("PUSHING_CART");
        store.spawn_cart_customer("Ibu Ningsih", CustomerType::Warga, 2, false);
        for _ in 0..500 {
            store.update(0.1);
        }
        assert_eq!(store.state.cash, 0.0);
        assert_eq!(store.state.total_sales_count, 0);
        assert!(store.state.missed_customers_count > 0);
    }

    #[test]
    fn active_serving_earns_profit_and_consignment_prevents_softlock() {
        let mut store = GameStore::new_deterministic(11);
        assert_eq!(store.state.cash, 0.0);
        store.set_work_state("PUSHING_CART");
        let ord = store
            .spawn_cart_customer("Ibu Ningsih", CustomerType::Warga, 2, false)
            .expect("cart order spawned");
        assert!(store.serve_order(&ord.id));
        for _ in 0..20 {
            store.update(0.1);
        }
        assert!(store.state.cash > 0.0);
        assert_eq!(store.state.total_sales_count, 1);
        assert_eq!(store.state.today_customers_served, 1);

        store.state.cash = 0.0;
        for ps in store.state.products.values_mut() {
            ps.stock = 0;
            ps.consigned_stock = 0;
        }
        assert!(store.can_take_consignment());
        assert!(store.take_consignment_pack());
        assert_eq!(store.state.cash, 0.0);
        assert_eq!(store.state.products["es_teh_jumbo"].consigned_stock, 3);
        assert_eq!(store.state.products["gorengan_mix"].consigned_stock, 2);
        assert_eq!(store.state.products["kopi_tubruk"].consigned_stock, 2);
    }

    #[test]
    fn session_paused_anti_afk_gate_freezes_completely() {
        let mut store = GameStore::new_deterministic(99);
        store.set_work_state("PUSHING_CART");
        store.spawn_cart_customer("Pak Bambang", CustomerType::Warga, 2, false);
        store.set_session_paused(true);
        let hour_before = store.state.hour;
        let cash_before = store.state.cash;
        let active_before = store.state.total_active_seconds;
        let patience_before = store.state.active_orders[0].patience_left;

        for _ in 0..1000 {
            store.update(0.1);
        }
        assert_eq!(store.state.hour, hour_before);
        assert_eq!(store.state.cash, cash_before);
        assert_eq!(store.state.total_active_seconds, active_before);
        assert_eq!(store.state.active_orders[0].patience_left, patience_before);
    }

    #[test]
    fn life_progression_home_warung_and_organic_loan_gating() {
        let mut store = GameStore::new_deterministic(123);
        // Loans gated organically on sales/reputation, NOT Bab/chapter
        assert!(!store.take_loan("modal_warung_rt"));
        assert!(!store.take_loan("kur_umkm"));

        // Direct Stage 0 -> Stage 1 upgrade works with cash alone (no cart buyout blocker)
        store.state.cash = 650_000.0;
        assert!(store.upgrade_property_stage());
        assert_eq!(store.state.property_stage, 1);
        assert_eq!(store.state.life_tier, 1);
        assert_eq!(store.state.life_stage, LifeStage::WarungBerkembang);
        assert!(store.is_product_available(
            PRODUCTS.iter().find(|p| p.id == "kopi_aren").unwrap()
        ));

        // Organic loan unlock when sales & reputation requirements met
        store.state.total_sales_count = 16;
        store.state.reputation = 55.0;
        store.state.cash = 500_000.0;
        assert!(store.take_loan("modal_warung_rt"));
        assert!(store.take_loan("kur_umkm"));
        assert_eq!(store.state.loans.len(), 2);

        // Upgrade to Ruko Lt 1 advances life_tier to 2
        store.state.cash = 3_500_000.0;
        assert!(store.upgrade_property_stage());
        assert_eq!(store.state.property_stage, 2);
        assert_eq!(store.state.life_tier, 2);
        assert_eq!(store.state.life_stage, LifeStage::UsahaKawasan);
    }

    #[test]
    fn continuous_ticks_do_not_trigger_full_json_ui_sync_until_discrete_event() {
        let mut store = GameStore::new_deterministic(2026);
        store.set_work_state("HOUSE_ROAM");
        store.needs_ui_sync = false;
        store.orders_dirty = false;
        store.outbox.clear();

        for _ in 0..20 {
            store.update(1.0 / 60.0);
        }
        assert!(
            !store.needs_ui_sync,
            "Continuous clock/patience ticks should stay zero-copy without full JSON sync"
        );
        assert!(store.state.hour > 6.0);
    }

    #[test]
    fn spawn_random_drama_event_never_duplicates_active_def_id() {
        let mut store = GameStore::new_deterministic(77);
        // Stage 0 already has everyday Indonesian dramas available (no Bab 1 lock!)
        for _ in 0..12 {
            store.spawn_random_drama_event();
        }
        let mut seen = std::collections::HashSet::new();
        for ev in &store.state.events {
            if !ev.resolved {
                assert!(
                    seen.insert(ev.def_id.clone()),
                    "Duplicate unresolved drama def_id spawned: {}",
                    ev.def_id
                );
            }
        }
        assert!(seen.len() >= 3);
    }

    #[test]
    fn dev_unlimited_cash_tops_up_after_purchases_and_resets_cleanly() {
        let mut store = GameStore::new_deterministic(55);
        store.dev_set_unlimited_cash(true);
        assert!(store.state.cash >= UNLIMITED_CASH_FLOOR);
        assert!(store.upgrade_property_stage());
        assert_eq!(store.state.property_stage, 1);
        assert!(store.buy_land_plot("plot_gerobak"));
        assert!(store.state.cash >= UNLIMITED_CASH_FLOOR);

        store.dev_set_cash(5_000_000.0);
        assert_eq!(store.state.cash, UNLIMITED_CASH_FLOOR);

        store.dev_set_unlimited_cash(false);
        store.dev_set_cash(2_500_000.0);
        assert_eq!(store.state.cash, 2_500_000.0);

        store.reset_game();
        assert_eq!(store.state.cash, 0.0);
    }

    #[test]
    fn stage0_home_warung_unlocks_daily_items_and_chapter_free_market() {
        let mut store = GameStore::new_deterministic(101);
        for id in [
            "es_teh_jumbo",
            "gorengan_mix",
            "kopi_tubruk",
            "mie_rebus",
            "sembako_eceran",
        ] {
            let def = PRODUCTS.iter().find(|p| p.id == id).unwrap();
            assert!(store.is_product_available(def), "Stage 0 item {id} must be available");
        }

        // Chapter-free early investments work at life_tier == 0
        store.state.cash = 500_000.0;
        assert!(store.trade_market("tabungan_emas", 1));
        assert!(store.trade_market("arisan_warga", 1));
        assert_eq!(store.state.market["tabungan_emas"].owned_qty, 1);
        assert_eq!(store.state.market["arisan_warga"].owned_qty, 1);
        assert!(store.trade_market("tabungan_emas", -1));
        assert_eq!(store.state.market["tabungan_emas"].owned_qty, 0);
    }

    #[test]
    fn bargaining_accept_counter_and_decline_adjusts_price_and_rep() {
        let mut store = GameStore::new_deterministic(202);
        store.spawn_cart_customer("Pembeli 1", CustomerType::Warga, 3, false);
        store.spawn_cart_customer("Pembeli 2", CustomerType::Warga, 3, false);
        store.state.active_orders[0].status = OrderStatus::Bargaining;
        store.state.active_orders[0].offered_price = 4_000.0;
        let id_accept = store.state.active_orders[0].id.clone();
        let rep_before = store.state.reputation;
        assert!(store.respond_to_bargain(&id_accept, BargainAction::Accept));
        let accepted = store
            .state
            .active_orders
            .iter()
            .find(|o| o.id == id_accept)
            .unwrap();
        assert_eq!(accepted.status, OrderStatus::Serving);
        assert_eq!(accepted.unit_price, 4_000.0);
        assert!(store.state.reputation > rep_before);

        store.state.active_orders[1].status = OrderStatus::Bargaining;
        store.state.active_orders[1].offered_price = 3_500.0;
        let id_decline = store.state.active_orders[1].id.clone();
        assert!(store.respond_to_bargain(&id_decline, BargainAction::Decline));
        assert!(!store.state.active_orders.iter().any(|o| o.id == id_decline));

        // Spawn fresh order and test counter
        store.spawn_customer_order();
        let last_id = store.state.active_orders.last().unwrap().id.clone();
        if let Some(o) = store.state.active_orders.iter_mut().find(|o| o.id == last_id) {
            o.status = OrderStatus::Bargaining;
            o.offered_price = 4_000.0;
        }
        assert!(store.respond_to_bargain(&last_id, BargainAction::Counter));
    }

    #[test]
    fn kasbon_approve_and_collect_lifecycle() {
        let mut store = GameStore::new_deterministic(303);
        store.spawn_cart_customer("Tetangga", CustomerType::Warga, 2, false);
        let ord = store.state.active_orders[0].clone();
        let stock_before = store.product_total_stock(&ord.product_id);
        assert!(store.approve_kasbon(&ord.id));
        assert_eq!(store.state.kasbon_ledger.len(), 1);
        assert_eq!(store.state.kasbon_ledger[0].status, KasbonStatus::Open);
        assert_eq!(
            store.product_total_stock(&ord.product_id),
            stock_before - ord.qty
        );

        // Advance to due day & collect kasbon
        let kid = store.state.kasbon_ledger[0].id.clone();
        let expected_amt = store.state.kasbon_ledger[0].amount;
        store.state.day = store.state.kasbon_ledger[0].due_day;
        let cash_before = store.state.cash;
        assert!(store.collect_kasbon(&kid));
        assert_eq!(store.state.kasbon_ledger[0].status, KasbonStatus::Paid);
        assert_eq!(store.state.cash, cash_before + expected_amt);
    }

    #[test]
    fn supplier_tempo_and_commodity_price_shifts_settle_on_day_end() {
        let mut store = GameStore::new_deterministic(404);
        store.state.sembako_index = 1.2;
        store.state.gas_chili_modifier = 1.25;
        let gorengan = PRODUCTS.iter().find(|p| p.id == "gorengan_mix").unwrap();
        let sembako = PRODUCTS.iter().find(|p| p.id == "sembako_eceran").unwrap();
        assert_eq!(store.effective_wholesale_cost(gorengan), 3_125.0);
        assert_eq!(store.effective_wholesale_cost(sembako), 10_800.0);

        assert!(store.restock_on_tempo("es_teh_jumbo", 5));
        assert_eq!(store.state.supplier_tempo.owed_amount, 10_000.0);
        assert_eq!(store.state.supplier_tempo.due_day, 2);
        assert_eq!(store.state.products["es_teh_jumbo"].stock, 5);

        store.state.cash = 100_000.0;
        store.state.total_sales_count = 3;
        store.finish_day();
        assert_eq!(store.state.reports.len(), 1);
        assert!(store.state.reports[0].bills.listrik > 0.0);
        // Due day is Day 2 -> settles at end of Day 2
        assert_eq!(store.state.supplier_tempo.owed_amount, 10_000.0);
        store.finish_day();
        assert_eq!(store.state.supplier_tempo.owed_amount, 0.0);
    }

    #[test]
    fn pengamen_spawn_and_respond_updates_cash_rep_and_boost() {
        let mut store = GameStore::new_deterministic(505);
        store.spawn_pengamen();
        assert!(store.state.active_pengamen.is_some());
        store.state.cash = 20_000.0;
        assert!(store.respond_to_pengamen(PengamenResponse::TipGenerous));
        assert!(store.state.active_pengamen.is_none());
        assert_eq!(store.state.cash, 15_000.0);
        assert!(store.state.viral_boost_timer >= 20.0);

        store.spawn_pengamen();
        let rep_before = store.state.reputation;
        assert!(store.respond_to_pengamen(PengamenResponse::Decline));
        assert!(store.state.reputation < rep_before);
    }

    #[test]
    fn plot_business_state_all_seven_kavling_lifecycle() {
        let mut store = GameStore::new_deterministic(606);
        store.state.cash = 50_000_000.0;
        assert!(store.buy_land_plot("plot_gerobak"));
        assert!(store.state.plot_businesses["plot_gerobak"].owned);
        assert!(store.restock_plot("plot_gerobak", 10));
        assert!(store.set_plot_price("plot_gerobak", 1.2));
        assert_eq!(
            store.state.plot_businesses["plot_gerobak"].price_multiplier,
            1.2
        );
        assert!(store.assign_plot_staff("plot_gerobak"));
        assert_eq!(store.state.plot_businesses["plot_gerobak"].staff_count, 1);

        let cash_before = store.state.cash;
        assert!(store.serve_plot_customer("plot_gerobak"));
        assert!(store.state.cash > cash_before);
        assert!(store.state.plot_businesses["plot_gerobak"].daily_revenue > 0.0);

        assert!(store.resolve_plot_story("plot_gerobak", "upgrade_layanan"));
        assert_eq!(store.state.plot_businesses["plot_gerobak"].story_stage, 1);
        assert_eq!(store.state.plot_businesses["plot_gerobak"].level, 2);
    }

    #[test]
    fn legacy_v2_save_deserializes_safely_with_serde_default() {
        let legacy_json = r#"{
            "businessName": "Ruko Lama",
            "ownerTitle": "Bos Ruko Muda",
            "level": 4,
            "xp": 10,
            "xpToNext": 200,
            "day": 8,
            "month": 1,
            "hour": 10.5,
            "weather": "sunny",
            "storyChapter": 2,
            "propertyStage": 2,
            "cartOwned": true,
            "seenChapters": [0, 1],
            "cash": 2500000,
            "reputation": 62
        }"#;
        let store = GameStore::load_from_json_str(Some(legacy_json));
        assert_eq!(store.state.life_tier, 2);
        assert_eq!(store.state.life_stage, LifeStage::UsahaKawasan);
        assert_eq!(store.state.plot_businesses.len(), 7);
        assert_eq!(store.state.sembako_index, 1.0);
        assert_eq!(store.state.gas_chili_modifier, 1.0);
        assert_eq!(store.state.cash, 2_500_000.0);
        assert!(store.state.seen_beats.contains(&"stage_0".to_string()));
    }

    #[test]
    fn month_rollover_day29_and_day30_kasbon_and_supplier_tempo_settle_cleanly() {
        let mut store = GameStore::new_deterministic(707);
        store.state.day = 29;
        store.state.month = 1;
        store.state.reputation = 50.0; // trust_score = 0.68 (< 0.75)
        store.spawn_cart_customer("Tetangga 29", CustomerType::Warga, 2, false);

        let ord_29 = store.state.active_orders[0].clone();
        assert!(store.approve_kasbon(&ord_29.id));
        assert_eq!(store.state.kasbon_ledger[0].due_day, 1);
        assert_eq!(store.state.kasbon_ledger[0].due_abs_day, 31);

        // Advance to Day 30 and create a Day-30 kasbon & Day-30 supplier tempo
        store.finish_day();
        assert_eq!(store.state.day, 30);
        assert_eq!(store.state.month, 1);

        store.spawn_customer_order();
        let ord_30 = store.state.active_orders[0].clone();
        assert!(store.approve_kasbon(&ord_30.id));
        assert_eq!(store.state.kasbon_ledger[0].due_day, 2);
        assert_eq!(store.state.kasbon_ledger[0].due_abs_day, 32);

        assert!(store.restock_on_tempo("es_teh_jumbo", 5));
        assert_eq!(store.state.supplier_tempo.owed_amount, 10_000.0);
        assert_eq!(store.state.supplier_tempo.due_day, 1);
        assert_eq!(store.state.supplier_tempo.due_abs_day, 31);

        // End of Day 30: rolls to Month 2, Day 1. Tempo is due Month 2 Day 1, so still owed until Day 1 ends.
        store.state.cash = 100_000.0;
        store.state.total_sales_count = 3;
        store.finish_day();
        assert_eq!(store.state.month, 2);
        assert_eq!(store.state.day, 1);
        assert_eq!(store.state.supplier_tempo.owed_amount, 10_000.0);

        // Day 29 kasbon (due_abs 31) is collectible on Month 2 Day 1; Day 30 kasbon (due_abs 32) is not yet due.
        let kid_30 = store.state.kasbon_ledger[0].id.clone();
        let kid_29 = store.state.kasbon_ledger[1].id.clone();
        assert!(store.collect_kasbon(&kid_29));
        assert!(!store.collect_kasbon(&kid_30));

        // End of Month 2 Day 1 -> rolls to Month 2 Day 2 and auto-settles supplier_tempo
        store.finish_day();
        assert_eq!(store.state.month, 2);
        assert_eq!(store.state.day, 2);
        assert_eq!(store.state.supplier_tempo.owed_amount, 0.0);
        assert_eq!(store.state.supplier_tempo.due_abs_day, 0);

        // Day 30 kasbon is now collectible on Month 2 Day 2
        assert!(store.collect_kasbon(&kid_30));

        // Also test kasbon default check across month boundary (current_abs > due_abs + 5)
        store.state.kasbon_ledger.push(KasbonEntry {
            id: "k_default_test".to_string(),
            customer_name: "Test".to_string(),
            product_name: "Kopi".to_string(),
            amount: 5_000.0,
            day_created: 28,
            due_day: 30,
            due_abs_day: 30,
            status: KasbonStatus::Open,
            trust_score: 0.4,
        });
        for _ in 0..4 {
            store.finish_day();
        }
        // Now Month 2 Day 6 (abs = 36 > 30 + 5)
        let def_entry = store
            .state
            .kasbon_ledger
            .iter()
            .find(|k| k.id == "k_default_test")
            .unwrap();
        assert_eq!(def_entry.status, KasbonStatus::Defaulted);

        // Legacy save backfill when due_abs_day == 0 and due_day > 30
        let legacy_rollover_json = r#"{
            "day": 1,
            "month": 2,
            "cash": 100000,
            "kasbonLedger": [{
                "id": "k_leg",
                "customerName": "Pak Budi",
                "productName": "Kopi",
                "amount": 5000,
                "dayCreated": 30,
                "dueDay": 32,
                "status": "open",
                "trustScore": 0.68
            }],
            "supplierTempo": {
                "owedAmount": 10000,
                "dueDay": 31,
                "creditLimit": 250000,
                "overdueDays": 0
            }
        }"#;
        let mut migrated = GameStore::load_from_json_str(Some(legacy_rollover_json));
        assert_eq!(migrated.state.kasbon_ledger[0].due_day, 2);
        assert_eq!(migrated.state.kasbon_ledger[0].due_abs_day, 32);
        assert_eq!(migrated.state.supplier_tempo.due_day, 1);
        assert_eq!(migrated.state.supplier_tempo.due_abs_day, 31);
        migrated.finish_day();
        assert_eq!(migrated.state.supplier_tempo.owed_amount, 0.0);
        assert!(migrated.collect_kasbon("k_leg"));
    }

    #[test]
    fn set_product_price_rejects_non_finite_values() {
        let mut store = GameStore::new_deterministic(808);
        let original = store.state.products["es_teh_jumbo"].sell_price;
        store.set_product_price("es_teh_jumbo", f64::NAN);
        assert_eq!(store.state.products["es_teh_jumbo"].sell_price, original);
        store.set_product_price("es_teh_jumbo", f64::INFINITY);
        assert_eq!(store.state.products["es_teh_jumbo"].sell_price, original);
        store.set_product_price("es_teh_jumbo", f64::NEG_INFINITY);
        assert_eq!(store.state.products["es_teh_jumbo"].sell_price, original);
        assert!(store.state.products["es_teh_jumbo"].sell_price.is_finite());
    }

    #[test]
    fn respond_to_bargain_rejects_waiting_and_zero_stock_accept_without_rep_gain() {
        let mut store = GameStore::new_deterministic(909);
        store.spawn_cart_customer("Pembeli Nego", CustomerType::Warga, 2, false);
        store.state.active_orders[0].status = OrderStatus::Waiting;
        let waiting_id = store.state.active_orders[0].id.clone();
        let rep_before = store.state.reputation;
        assert!(!store.respond_to_bargain(&waiting_id, BargainAction::Accept));
        assert!(!store.respond_to_bargain(&waiting_id, BargainAction::Counter));
        assert!(!store.respond_to_bargain(&waiting_id, BargainAction::Decline));
        assert_eq!(store.state.reputation, rep_before);

        // Zero stock on a Bargaining order must fail cleanly without mutating reputation, status, or price
        let pid = store.state.active_orders[0].product_id.clone();
        if let Some(ps) = store.state.products.get_mut(&pid) {
            ps.stock = 0;
            ps.consigned_stock = 0;
        }
        let orig_price = store.state.active_orders[0].unit_price;
        store.state.active_orders[0].status = OrderStatus::Bargaining;
        store.state.active_orders[0].offered_price = 3_000.0;
        for _ in 0..10 {
            assert!(!store.respond_to_bargain(&waiting_id, BargainAction::Accept));
            assert_eq!(store.state.reputation, rep_before);
            assert_eq!(store.state.active_orders[0].status, OrderStatus::Bargaining);
            assert_eq!(store.state.active_orders[0].unit_price, orig_price);
        }
    }

    #[test]
    fn pay_supplier_tempo_rejects_zero_negative_and_non_finite_amounts() {
        let mut store = GameStore::new_deterministic(1010);
        assert!(store.restock_on_tempo("es_teh_jumbo", 5));
        store.state.cash = 50_000.0;
        for bad in [0.0, -5000.0, f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
            assert!(!store.pay_supplier_tempo(Some(bad)));
            assert_eq!(store.state.cash, 50_000.0);
            assert_eq!(store.state.supplier_tempo.owed_amount, 10_000.0);
        }
        // None pays full owed
        assert!(store.pay_supplier_tempo(None));
        assert_eq!(store.state.cash, 40_000.0);
        assert_eq!(store.state.supplier_tempo.owed_amount, 0.0);
    }

    #[test]
    fn partial_save_zero_day_month_clamps_and_post_max_plot_upgrade_rejected() {
        let mut store = GameStore::load_from_json_str(Some(r#"{"day": 0, "month": 0, "cash": 50000000}"#));
        assert_eq!(store.state.day, 1);
        assert_eq!(store.state.month, 1);
        let board = store.get_leaderboard();
        assert!(board.iter().all(|r| r.assets.is_finite() && r.assets < 1e12));

        assert!(store.buy_land_plot("plot_gerobak"));
        for _ in 0..4 {
            assert!(store.resolve_plot_story("plot_gerobak", "upgrade_layanan"));
        }
        assert_eq!(store.state.plot_businesses["plot_gerobak"].story_stage, 3);
        assert_eq!(store.state.plot_businesses["plot_gerobak"].level, 5);
        let cash_before = store.state.cash;
        assert!(!store.resolve_plot_story("plot_gerobak", "upgrade_layanan"));
        assert_eq!(store.state.cash, cash_before);
    }

    #[test]
    fn resolve_drama_event_returns_false_on_insufficient_cash() {
        let mut store = GameStore::new_deterministic(1111);
        store.state.cash = 0.0;
        store.state.events.push(ActiveDramaEvent {
            uid: "ev_costly".to_string(),
            def_id: "hujan_bocor".to_string(),
            title: "Atap Bocor".to_string(),
            sender: "Pak RT".to_string(),
            emoji: "🌧️".to_string(),
            body: "Perlu biaya tambal atap.".to_string(),
            choices: vec![crate::types::DramaChoice {
                label: "Tambal sekarang".to_string(),
                hint: "-Rp 50.000".to_string(),
                tone: crate::types::ChoiceTone::Warn,
                cash_delta: -50_000.0,
                rep_delta: 2.0,
                xp_delta: 10,
                traffic_boost_sec: 0.0,
                restock_bonus: 0,
                result_text: "Atap beres.".to_string(),
            }],
            day_created: 1,
            resolved: false,
            resolution_text: None,
        });
        assert!(!store.resolve_drama_event("ev_costly", 0));
        assert!(!store.state.events[0].resolved);
    }

    #[test]
    fn blueprint_v1_1_morning_prep_lost_customer_and_daily_summary_rollover() {
        let mut store = GameStore::new_deterministic(202612);
        // Clock freezes while still sleeping in BEDROOM_WAKEUP
        for _ in 0..50 {
            store.update(0.1);
        }
        assert_eq!(store.state.hour, 6.0);

        // Wake up & complete morning prep
        store.set_work_state("HOUSE_ROAM");
        let total = store.complete_morning_prep();
        assert!(total >= 18);
        assert!(store.state.morning_prep_done);

        // Push cart -> spawn 2 cart customers, cancel 1 as Lost Customer, serve 1
        store.set_work_state("PUSHING_CART");
        let o1 = store
            .spawn_cart_customer("Ibu Ningsih", CustomerType::Warga, 2, false)
            .expect("order 1");
        let o2 = store
            .spawn_cart_customer("Mas Dimas", CustomerType::Warga, 2, true)
            .expect("order 2");
        // 3rd blocked by max_concurrent = 2
        assert!(
            store
                .spawn_cart_customer("Pak Bambang", CustomerType::Warga, 2, false)
                .is_none()
        );

        assert!(store.cancel_order_lost(&o2.id));
        assert_eq!(store.state.today_customers_missed, 1);

        assert!(store.serve_order(&o1.id));
        for _ in 0..25 {
            store.update(0.1);
        }
        assert_eq!(store.state.today_customers_served, 1);

        // Clock clamps gently at 18:00 in mobile_cart_mode
        store.state.hour = 17.99;
        for _ in 0..30 {
            store.update(0.1);
        }
        assert_eq!(store.state.hour, 18.0);
        assert_eq!(store.state.day, 1);

        // Sleep -> Daily Summary & Day 2 at 06:00 BEDROOM_WAKEUP
        let summary = store.finish_day_with_traffic("MODERATE", 0);
        assert_eq!(summary.day, 1);
        assert_eq!(summary.customers_served, 1);
        assert_eq!(summary.customers_missed, 1);
        assert!(summary.gross_revenue > 0.0);
        assert_eq!(store.state.day, 2);
        assert_eq!(store.state.hour, 6.0);
        assert_eq!(store.state.work_state, "BEDROOM_WAKEUP");
        assert_eq!(store.state.daily_traffic_state, "MODERATE");
        assert!(!store.state.morning_prep_done);
    }
}
