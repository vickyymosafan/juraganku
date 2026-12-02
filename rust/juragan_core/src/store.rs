use crate::catalog::{
    CART_BUYOUT_COST, CUSTOMER_NAMES, DECOR_THEMES, DRAMA_EVENTS, FACILITIES, LAND_PLOTS,
    LEVEL_TITLES, LOAN_OFFERS, MARKET_ASSETS, MISSIONS, PARTNERS, PRODUCTS, PROPERTY_STAGES,
    REAL_SECONDS_PER_GAME_HOUR, RIVAL_TYCOONS, STALLS, property_stage_def,
};
use crate::types::{
    ActiveCustomerOrder, ActiveDramaEvent, ActiveLoan, CustomerType, DailyReport,
    DecorFeature, DemandTone, GameState, GraphicsQuality, LeaderboardRow, MarketAssetState,
    MissionMetric, OrderStatus, OutboxEvent, PriceDemandFactor, ProductDef, ProductState,
    QuickOrderOutcome, RushOrderKind, SaleLogEntry, SfxKind, StallState, ToastTone, WeatherType,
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
            save_accumulator: 0.0,
            uid_counter: 100,
            rng,
            unlimited_cash: false,
            needs_ui_sync: true,
            orders_dirty: true,
        };
        // Ensure a fresh zero-start session opens with 2 customers waiting at Pak Harjo's cart
        if store.state.active_orders.is_empty() && store.has_any_sellable_stock() {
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

    /// Fair Zero-Start: every single player begins with Rp 0 cash, Rp 0 owned assets,
    /// Stage 0 borrowed cart (Pak Harjo's cart), and 10 consigned starter portions (5 Es Teh + 5 Gorengan).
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
                "es_teh_jumbo" | "gorengan_mix" => 5,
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

        GameState {
            business_name: "Gerobak Kalibaru".to_string(),
            owner_title: LEVEL_TITLES[0].to_string(),
            level: 1,
            xp: 0,
            xp_to_next: 80,
            day: 1,
            month: 1,
            hour: 7.0,
            weather: WeatherType::Sunny,

            story_chapter: 0,
            property_stage: 0,
            cart_owned: false,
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

            floors_built: 1,
            stalls,
            products,
            active_orders: Vec::new(),
            unlocked_plots: Vec::new(),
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
        self.save_accumulator = 0.0;
        self.unlimited_cash = false;
        self.spawn_customer_order();
        self.spawn_customer_order();
        self.outbox
            .push(OutboxEvent::WorldMutated(WorldMutationReason::Reset));
        self.push_toast(
            "Kisah baru dimulai adil dari Rp 0 di Gerobak Pak Harjo!",
            ToastTone::Info,
        );
        self.emit();
    }

    fn emit(&mut self) {
        if self.unlimited_cash && self.state.cash < UNLIMITED_CASH_FLOOR {
            self.state.cash = UNLIMITED_CASH_FLOOR;
        }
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

    // ==================== ANTI-AFK SESSION PAUSE GATE ====================

    pub fn set_session_paused(&mut self, paused: bool) {
        if self.state.session_paused != paused {
            self.state.session_paused = paused;
            self.emit();
        }
    }

    pub fn mark_chapter_seen(&mut self, chapter: u8) {
        if !self.state.seen_chapters.contains(&chapter) {
            self.state.seen_chapters.push(chapter);
            self.outbox.push(OutboxEvent::RequestSave);
            self.emit();
        }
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

    // ==================== DERIVED METRICS ====================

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
            .map(|p| p.wholesale_cost)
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
        self.push_sfx(SfxKind::Coin);
        self.push_toast(
            "Titipan Agen +3 Es Teh & +2 Gorengan siap dijual! Laba masuk kas setelah laku.",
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

    pub fn get_daily_upkeep(&self) -> f64 {
        // Stage 0 borrowed cart has Rp 0 upkeep so zero-start players never go negative unfairly!
        if self.state.property_stage == 0 && !self.state.cart_owned {
            return 0.0;
        }
        let mut total = 0.0;
        for s_def in &STALLS {
            if let Some(st) = self.state.stalls.get(s_def.id)
                && st.unlocked
            {
                let base = if s_def.id == "warkop" && self.state.property_stage == 0 {
                    10_000.0
                } else {
                    s_def.base_upkeep_per_day
                };
                total += js_round(base * (1.0 + f64::from(st.level - 1) * 0.35));
            }
        }
        for pid in &self.state.unlocked_plots {
            if let Some(p) = LAND_PLOTS.iter().find(|x| x.id == pid) {
                total += p.upkeep_per_day;
            }
        }
        for hid in &self.state.hired_partners {
            if let Some(p) = PARTNERS.iter().find(|x| x.id == hid) {
                total += p.salary_per_day;
            }
        }
        for fid in &self.state.owned_facilities {
            if let Some(f) = FACILITIES.iter().find(|x| x.id == fid) {
                total += f.upkeep_per_day;
            }
        }
        total
    }

    pub fn get_daily_dividend_income(&self) -> f64 {
        let mut total = 0.0;
        for pid in &self.state.unlocked_plots {
            if let Some(p) = LAND_PLOTS.iter().find(|x| x.id == pid) {
                total += p.active_dividend_per_day;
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

    /// Fair Zero-Start Assets: strictly Rp 0 at game start! Only owned property, owned stock,
    /// owned facilities, owned plots, portfolio, and cash count.
    pub fn get_total_assets(&self) -> f64 {
        let mut assets = 0.0;
        if self.state.cart_owned {
            assets += CART_BUYOUT_COST;
        }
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
                assets += f64::from(ps.stock) * p_def.wholesale_cost;
            }
        }
        assets += self.get_investment_portfolio_value();
        assets += self.state.cash;
        let total_debt: f64 = self.state.loans.iter().map(|l| l.remaining_total).sum();
        js_round(assets - total_debt).max(0.0)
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
                    3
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
                m.chapter <= self.state.story_chapter
                    && !self.state.claimed_missions.iter().any(|c| c == m.id)
                    && self.get_mission_progress(m.metric) >= m.target
            })
            .count()
    }

    pub fn get_mission_progress(&self, metric: MissionMetric) -> f64 {
        let s = &self.state;
        match metric {
            MissionMetric::TotalSalesCount => s.total_sales_count as f64,
            MissionMetric::RestockCount => s.restock_count as f64,
            MissionMetric::CartOwned => {
                if s.cart_owned || s.property_stage >= 1 {
                    1.0
                } else {
                    0.0
                }
            }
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
        let day_scale = 1.0 + f64::from(self.state.day - 1 + (self.state.month - 1) * 30) * 0.01;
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
            area: format!("Bab {} • {}", self.state.story_chapter, self.state.owner_title),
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

    // ==================== STORY CHAPTER PROGRESSION ====================

    fn check_story_progression(&mut self) {
        let unlocked_stalls = self.state.stalls.values().filter(|s| s.unlocked).count();
        let has_bridge = self
            .state
            .unlocked_plots
            .iter()
            .any(|p| p == "plot_jembatan");

        let mut target_chapter = self.state.story_chapter;
        if target_chapter == 0 && (self.state.cart_owned || self.state.property_stage >= 1) {
            target_chapter = 1;
        }
        if target_chapter == 1
            && self.state.property_stage >= 1
            && (self.state.property_stage >= 2
                || (self.state.ojol_served_count >= 3 && self.state.resolved_events_count >= 1)
                || self.state.total_sales_count >= 40)
        {
            target_chapter = 2;
        }
        if target_chapter == 2
            && self.state.property_stage >= 2
            && (self.state.property_stage >= 3
                || (unlocked_stalls >= 3 && !self.state.hired_partners.is_empty()))
        {
            target_chapter = 3;
        }
        if target_chapter == 3 && self.state.property_stage >= 4 {
            target_chapter = 4;
        }
        if target_chapter == 4 && (self.state.unlocked_plots.len() >= 4 && has_bridge) {
            target_chapter = 5;
        }

        if target_chapter > self.state.story_chapter {
            self.state.story_chapter = target_chapter;
            self.push_sfx(SfxKind::LevelUp);
            self.outbox.push(OutboxEvent::ChapterUnlocked(target_chapter));
            self.push_ticker(format!(
                "BAB {} TERBUKA! Ikuti kelanjutan cerita Distrik Kalibaru!",
                target_chapter
            ));
            // Trigger first drama soon after entering Bab 1
            if target_chapter == 1 {
                self.event_accumulator = 32.0;
            }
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
    /// NO speed multiplier exists. NO passive money prints while player does nothing in Bab 0-1.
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
        if discrete_changed {
            self.emit();
        }

        // Real-time 1x day clock: 30 real seconds per in-game hour (07:00 -> 22:00 = 7.5 min active)
        self.state.hour += clamped_dt / REAL_SECONDS_PER_GAME_HOUR;
        if self.state.hour >= 22.0 {
            self.finish_day();
        }

        // Advance serving progress & customer patience
        let mut completed_ids: Vec<String> = Vec::new();
        let mut expired_names: Vec<String> = Vec::new();

        for ord in &mut self.state.active_orders {
            match ord.status {
                OrderStatus::Waiting => {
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

        // Remove impatient customers (ZERO cash gained!)
        if !expired_names.is_empty() {
            self.state
                .active_orders
                .retain(|o| !(o.status == OrderStatus::Waiting && o.patience_left <= 0.0));
            let missed = expired_names.len() as u64;
            self.state.missed_customers_count += missed;
            self.state.reputation = (self.state.reputation - 0.35 * (missed as f64)).max(15.0);
            if self.state.story_chapter <= 1 {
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

        // Complete orders that finished prep
        for oid in completed_ids {
            self.finalize_served_order(&oid);
        }

        // Spawn new customers into open queue slots if stock is available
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

        // Crew assistance (Bab 2+ only, strictly while player is online & foreground!)
        if self.state.property_stage >= 2 && !self.state.hired_partners.is_empty() {
            self.crew_accumulator += clamped_dt;
            if self.crew_accumulator >= 2.8 {
                self.crew_accumulator = 0.0;
                self.tick_crew_assistance();
            }
        }

        // Market ticks (Bab 4+ active market, still gently ticks in background while active)
        self.market_accumulator += clamped_dt;
        if self.market_accumulator >= 6.0 {
            self.market_accumulator = 0.0;
            self.tick_market_prices();
        }

        // Drama events (only starting Bab 1+)
        if self.state.story_chapter >= 1 {
            self.event_accumulator += clamped_dt;
            if self.event_accumulator >= 42.0 {
                self.event_accumulator = 0.0;
                if self.get_unresolved_events_count() < 2 && self.rng.next_f64() < 0.78 {
                    self.spawn_random_drama_event();
                }
            }
        }

        // Note: continuous clock/bar updates travel zero-copy via linear memory (no 4Hz full JSON dump!).
        if self.unlimited_cash && self.state.cash < UNLIMITED_CASH_FLOOR {
            self.state.cash = UNLIMITED_CASH_FLOOR;
        }
        self.save_accumulator += clamped_dt;
        if self.save_accumulator >= 18.0 {
            self.save_accumulator = 0.0;
            self.outbox.push(OutboxEvent::RequestSave);
        }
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
        let customer_type = if self.rng.next_f64() < 0.55 {
            CustomerType::Mahasiswa
        } else {
            CustomerType::Warga
        };
        let max_patience = if self.state.story_chapter == 0 {
            36.0
        } else {
            28.0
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
            status: OrderStatus::Waiting,
            serve_progress: 0.0,
            prep_seconds: chosen.prep_seconds,
            served_by_crew: false,
            reserved_owned_qty: 0,
            reserved_consigned_qty: 0,
        });
        self.emit();
    }

    /// Active Selling Action: Player clicks a 3D queued customer or POS queue card to start preparing & serving.
    pub fn serve_order(&mut self, order_id: &str) -> bool {
        self.start_serve_order(order_id, false)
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

        // Auto-restock only if enabled by player & affordable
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

        let owned_rev = f64::from(ord.reserved_owned_qty) * ord.unit_price;
        let consigned_margin_unit = (ord.unit_price - p_def.wholesale_cost).max(500.0);
        let consigned_net = f64::from(ord.reserved_consigned_qty) * consigned_margin_unit;
        let cash_gain = js_round(owned_rev + consigned_net);
        let total_profit = js_round(
            f64::from(ord.reserved_owned_qty) * (ord.unit_price - p_def.wholesale_cost)
                + consigned_net,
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
        self.check_story_progression();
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
            + f64::from(consigned_take) * (sell_price - chosen.wholesale_cost).max(500.0);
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
        self.check_story_progression();
        self.emit();

        QuickOrderOutcome {
            revenue,
            product_name: chosen.name.to_string(),
            combo: combo_mult,
        }
    }

    pub fn finish_day(&mut self) {
        let dividend = self.get_daily_dividend_income();
        let upkeep = self.get_daily_upkeep();
        let mut loan_paid = 0.0;

        for loan in &mut self.state.loans {
            let pay = loan.remaining_total.min(loan.daily_installment);
            loan.remaining_total -= pay;
            loan.days_left = loan.days_left.saturating_sub(1);
            loan_paid += pay;
        }
        self.state.loans.retain(|l| l.remaining_total > 0.0);

        self.state.cash = (self.state.cash + dividend - upkeep - loan_paid).max(0.0);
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
            },
        );
        if self.state.reports.len() > 15 {
            self.state.reports.pop();
        }

        self.state.hour = 7.0;
        self.state.day += 1;
        if self.state.day > 30 {
            self.state.day = 1;
            self.state.month += 1;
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

        let weather_desc = match weather {
            WeatherType::Sunny => "Cerah Semangat",
            WeatherType::Cloudy => "Sejuk Berawan",
            WeatherType::Hot => "Panas Terik (Es Teh & Galon laris!)",
            WeatherType::Rain => "Hujan Deras (Gorengan, Indomie & Bakso laris!)",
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
            if e.min_chapter > self.state.story_chapter {
                continue;
            }
            // Never spawn a duplicate unresolved drama of the same def_id (prevents 3D actor/truck overlap)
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
        let Some(def) = PRODUCTS.iter().find(|x| x.id == product_id) else {
            return;
        };
        let Some(ps) = self.state.products.get_mut(product_id) else {
            return;
        };
        let stepped = js_round(price / 500.0) * 500.0;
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
        let cost = f64::from(qty) * def.wholesale_cost;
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
            let affordable = (self.state.cash / def.wholesale_cost).floor() as u32;
            let qty = need.min(affordable);
            if qty == 0 {
                continue;
            }
            let cost = f64::from(qty) * def.wholesale_cost;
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
        self.push_ticker("PROMO RAMAI 2x! Pelanggan berdatangan lebih cepat ke lapakmu!");
        self.emit();
        true
    }

    pub fn buyout_cart(&mut self) -> bool {
        if self.state.cart_owned {
            return false;
        }
        if self.state.cash < CART_BUYOUT_COST {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                format!(
                    "Butuh {} dari hasil jualan untuk menebus Gerobak Pak Harjo!",
                    rp_compact(CART_BUYOUT_COST)
                ),
                ToastTone::Bad,
            );
            return false;
        }
        self.state.cash -= CART_BUYOUT_COST;
        self.state.cart_owned = true;
        self.state.reputation = (self.state.reputation + 5.0).min(100.0);
        self.add_xp(50);
        self.push_sfx(SfxKind::Build);
        self.push_toast(
            "SELAMAT! Gerobak Pak Harjo kini resmi jadi milikmu sepenuhnya!",
            ToastTone::Good,
        );
        self.outbox
            .push(OutboxEvent::WorldMutated(WorldMutationReason::Stage));
        self.check_story_progression();
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn upgrade_property_stage(&mut self) -> bool {
        if self.state.property_stage >= 4 {
            return false;
        }
        if self.state.property_stage == 0 && !self.state.cart_owned {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                "Tebus dulu kepemilikan Gerobak Pak Harjo (Rp 150rb) sebelum naik kelas!",
                ToastTone::Warn,
            );
            return false;
        }
        let next_stage = self.state.property_stage + 1;
        let def = property_stage_def(next_stage);
        if self.state.story_chapter < def.min_chapter {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                format!(
                    "Selesaikan misi Bab {} dulu untuk membuka {}!",
                    def.min_chapter - 1,
                    def.title
                ),
                ToastTone::Warn,
            );
            return false;
        }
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
        self.state.floors_built = def.floors;
        self.state.reputation = (self.state.reputation + 6.0).min(100.0);
        if next_stage == 2 && self.state.business_name == "Gerobak Kalibaru" {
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
        self.check_story_progression();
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
        // Provide small opening display stock (5 pcs) from the unlock setup cost so stall can immediately serve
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
        self.check_story_progression();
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
        if self.state.story_chapter < plot.min_chapter {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                format!(
                    "Kavling terbuka di Bab {} (bangun Menara 3 Lantai dulu)!",
                    plot.min_chapter
                ),
                ToastTone::Warn,
            );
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
        self.state.reputation = (self.state.reputation + plot.reputation_bonus).min(100.0);
        self.add_xp(120);
        self.push_sfx(SfxKind::Build);
        self.push_toast(
            format!("KAVLING DIBANGUN: {} kini berdiri megah!", plot.building_name),
            ToastTone::Good,
        );
        self.outbox
            .push(OutboxEvent::WorldMutated(WorldMutationReason::Plot));
        self.check_story_progression();
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn hire_partner(&mut self, partner_id: &str) -> bool {
        if self.state.story_chapter < 2 && self.state.property_stage < 2 {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                "Rekrut Kru terbuka mulai Bab 2 setelah Ruko Lantai 1 berdiri!",
                ToastTone::Warn,
            );
            return false;
        }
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
        self.check_story_progression();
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
        if self.state.story_chapter < 4 {
            self.push_sfx(SfxKind::Error);
            self.push_toast("Pasar Modal terbuka mulai Bab 4!", ToastTone::Warn);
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
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn take_loan(&mut self, offer_id: &str) -> bool {
        let Some(offer) = LOAN_OFFERS.iter().find(|l| l.id == offer_id) else {
            return false;
        };
        if self.state.story_chapter < offer.min_chapter {
            self.push_sfx(SfxKind::Error);
            self.push_toast(
                format!(
                    "{} baru tersedia di Bab {} (setelah punya rekam jejak jualan)!",
                    offer.name, offer.min_chapter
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
        if m.chapter > self.state.story_chapter {
            return false;
        }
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
        self.check_story_progression();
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
        self.check_story_progression();
        self.outbox.push(OutboxEvent::RequestSave);
        self.emit();
        true
    }

    pub fn format_full_rp(amount: f64) -> String {
        rp_full(amount)
    }

    pub fn format_compact_rp(amount: f64) -> String {
        rp_compact(amount)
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
        assert_eq!(store.state.story_chapter, 0);
        assert_eq!(store.state.property_stage, 0);
        assert!(!store.state.cart_owned);
        assert_eq!(store.state.business_name, "Gerobak Kalibaru");
        assert!(store.state.stalls["warkop"].unlocked);
        assert!(!store.state.stalls["sembako"].unlocked);
        assert!(!store.state.stalls["bakso"].unlocked);
        assert_eq!(store.state.products["es_teh_jumbo"].stock, 0);
        assert_eq!(store.state.products["es_teh_jumbo"].consigned_stock, 5);
        assert_eq!(store.state.products["gorengan_mix"].consigned_stock, 5);
        assert_eq!(store.state.active_orders.len(), 2);
        assert_eq!(store.get_daily_upkeep(), 0.0);
    }

    #[test]
    fn idle_without_serving_earns_zero_cash() {
        let mut store = GameStore::new_deterministic(7);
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
        let first_id = store.state.active_orders[0].id.clone();
        assert!(store.serve_order(&first_id));
        for _ in 0..20 {
            store.update(0.1);
        }
        assert!(store.state.cash > 0.0);
        assert_eq!(store.state.total_sales_count, 1);

        // Simulate Rp 0 & 0 stock -> consignment must rescue without free cash!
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
    }

    #[test]
    fn session_paused_anti_afk_gate_freezes_completely() {
        let mut store = GameStore::new_deterministic(99);
        store.set_session_paused(true);
        let hour_before = store.state.hour;
        let cash_before = store.state.cash;
        let active_before = store.state.total_active_seconds;
        let patience_before = store.state.active_orders[0].patience_left;

        // Simulate 1000 ticks while paused (e.g. tab hidden 30 minutes)
        for _ in 0..1000 {
            store.update(0.1);
        }
        assert_eq!(store.state.hour, hour_before);
        assert_eq!(store.state.cash, cash_before);
        assert_eq!(store.state.total_active_seconds, active_before);
        assert_eq!(store.state.active_orders[0].patience_left, patience_before);
    }

    #[test]
    fn story_progression_cart_buyout_and_loan_gating() {
        let mut store = GameStore::new_deterministic(123);
        // Loans blocked in Bab 0
        assert!(!store.take_loan("kur_umkm"));
        // Buyout cart requires Rp 150.000
        assert!(!store.buyout_cart());
        store.state.cash = 150_000.0;
        assert!(store.buyout_cart());
        assert!(store.state.cart_owned);
        assert_eq!(store.state.story_chapter, 1);

        // Upgrade to Warung Tenda (Stage 1)
        store.state.cash = 650_000.0;
        assert!(store.upgrade_property_stage());
        assert_eq!(store.state.property_stage, 1);
        assert!(store.is_product_available(
            PRODUCTS.iter().find(|p| p.id == "kopi_aren").unwrap()
        ));

        // Advance to Bab 2 -> build Ruko Lt 1 & unlock loans
        store.state.story_chapter = 2;
        store.state.cash = 3_500_000.0;
        assert!(store.upgrade_property_stage());
        assert_eq!(store.state.property_stage, 2);
        assert!(store.take_loan("kur_umkm"));
        assert_eq!(store.state.loans.len(), 1);
    }

    #[test]
    fn continuous_ticks_do_not_trigger_full_json_ui_sync_until_discrete_event() {
        let mut store = GameStore::new_deterministic(2026);
        store.needs_ui_sync = false;
        store.orders_dirty = false;
        store.outbox.clear();

        // Advance 20 frames (0.33s): previously this forced needs_ui_sync = true every 0.25s!
        for _ in 0..20 {
            store.update(1.0 / 60.0);
        }
        assert!(
            !store.needs_ui_sync,
            "Continuous clock/patience ticks should stay zero-copy without full JSON sync"
        );
        assert!(store.state.hour > 7.0);
    }

    #[test]
    fn spawn_random_drama_event_never_duplicates_active_def_id() {
        let mut store = GameStore::new_deterministic(77);
        store.state.story_chapter = 1; // Only 3 Bab-1 dramas available
        for _ in 0..10 {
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
        assert!(seen.len() >= 2);
    }

    #[test]
    fn dev_unlimited_cash_tops_up_after_purchases_and_resets_cleanly() {
        let mut store = GameStore::new_deterministic(55);
        store.dev_set_unlimited_cash(true);
        assert!(store.state.cash >= UNLIMITED_CASH_FLOOR);
        assert!(store.buyout_cart());
        assert!(store.upgrade_property_stage());
        assert_eq!(store.state.property_stage, 1);
        assert!(store.state.cash >= UNLIMITED_CASH_FLOOR);

        store.dev_set_cash(5_000_000.0);
        assert_eq!(store.state.cash, UNLIMITED_CASH_FLOOR);

        store.dev_set_unlimited_cash(false);
        store.dev_set_cash(2_500_000.0);
        assert_eq!(store.state.cash, 2_500_000.0);

        store.reset_game();
        assert_eq!(store.state.cash, 0.0);
    }
}
