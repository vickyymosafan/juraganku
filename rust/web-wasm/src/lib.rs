//! Thin `wasm-bindgen` adapter over `juragan_core` for the browser Three.js frontend.

#![forbid(unsafe_code)]

use juragan_core::catalog::PRODUCTS;
use juragan_core::world_sim::WorldSim;
use juragan_core::{
    ActiveCustomerOrder, BargainAction, CustomerType, DecorFeature, GameState, GameStore,
    GraphicsQuality, MissionMetric, OutboxEvent, PengamenResponse, RushOrderKind, WeatherType,
};
use serde::Serialize;
use serde::de::DeserializeOwned;
use wasm_bindgen::prelude::*;

fn parse_enum<T: DeserializeOwned>(raw: &str) -> Option<T> {
    serde_json::from_value(serde_json::Value::String(raw.to_string())).ok()
}

fn to_json<T: Serialize>(val: &T) -> String {
    serde_json::to_string(val).unwrap_or_else(|_| "null".to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SyncFrame<'a> {
    has_state: bool,
    state: Option<&'a GameState>,
    events: Vec<OutboxEvent>,
    hour: f64,
    combo_count: u32,
    combo_timer: f64,
    flash_sale_timer: f64,
    flash_sale_cooldown: f64,
    viral_boost_timer: f64,
    session_paused: bool,
    sound_enabled: bool,
    active_orders: &'a [ActiveCustomerOrder],
}

#[wasm_bindgen]
pub fn wasm_format_rp(amount: f64, compact: bool) -> String {
    juragan_core::format_rp(amount, Some(compact)).unwrap_or_else(|_| format!("Rp {amount:.0}"))
}

#[wasm_bindgen]
pub fn wasm_format_hour(hour_float: f64) -> String {
    juragan_core::format_hour(hour_float).unwrap_or_else(|_| "07:00".to_string())
}

#[wasm_bindgen]
pub fn wasm_format_signed_rp(amount: f64, compact: bool) -> String {
    juragan_core::format_signed_rp(amount, Some(compact))
        .unwrap_or_else(|_| format!("Rp {amount:.0}"))
}

#[wasm_bindgen]
pub fn wasm_format_pct(val: f64) -> String {
    juragan_core::format_pct(val).unwrap_or_else(|_| format!("{val:.1}%"))
}

#[wasm_bindgen]
pub fn wasm_escape_html(text: &str) -> String {
    juragan_core::escape_html(text.to_string()).unwrap_or_default()
}

#[wasm_bindgen]
pub struct WasmGameStore {
    inner: GameStore,
    telemetry: [f64; 22],
    order_progress: Vec<f32>,
}

#[wasm_bindgen]
impl WasmGameStore {
    #[wasm_bindgen(constructor)]
    pub fn new(saved_json: Option<String>) -> Self {
        let mut s = Self {
            inner: GameStore::load_from_json_str(saved_json.as_deref()),
            telemetry: [0.0; 22],
            order_progress: Vec::with_capacity(32),
        };
        s.refresh_telemetry();
        s
    }

    fn refresh_telemetry(&mut self) {
        let traffic = self.inner.get_traffic_multiplier();
        let s = &self.inner.state;
        self.telemetry[0] = s.hour;
        self.telemetry[1] = s.cash;
        self.telemetry[2] = s.reputation;
        self.telemetry[3] = f64::from(s.day);
        self.telemetry[4] = f64::from(s.month);
        self.telemetry[5] = f64::from(s.level);
        self.telemetry[6] = f64::from(s.xp);
        self.telemetry[7] = f64::from(s.xp_to_next);
        self.telemetry[8] = f64::from(s.combo_count);
        self.telemetry[9] = s.combo_timer;
        self.telemetry[10] = s.flash_sale_timer;
        self.telemetry[11] = s.flash_sale_cooldown;
        self.telemetry[12] = s.viral_boost_timer;
        self.telemetry[13] = if s.session_paused { 1.0 } else { 0.0 };
        self.telemetry[14] = if s.sound_enabled { 1.0 } else { 0.0 };
        self.telemetry[15] = s.active_orders.len() as f64;
        self.telemetry[16] = f64::from(s.life_tier);
        self.telemetry[17] = f64::from(s.property_stage);
        self.telemetry[18] = match s.weather {
            WeatherType::Sunny => 0.0,
            WeatherType::Cloudy => 1.0,
            WeatherType::Rain => 2.0,
            WeatherType::Hot => 3.0,
        };
        self.telemetry[19] = traffic;
        self.telemetry[20] = s.stamina;
        self.telemetry[21] = f64::from(s.today_customers_served);

        self.order_progress.clear();
        for o in &s.active_orders {
            self.order_progress.push(o.patience_left as f32);
            self.order_progress.push(o.serve_progress as f32);
        }
    }

    pub fn refresh_telemetry_now(&mut self) {
        self.refresh_telemetry();
    }

    /// Zero-copy 60Hz tick. Returns dirty bitmask:
    /// `1` = continuous HUD/telemetry tick, `2` = orders list changed,
    /// `4` = full state sync needed, `8` = outbox events waiting.
    pub fn step_fast(&mut self, dt: f64) -> u32 {
        self.inner.update(dt);
        self.refresh_telemetry();
        let mut flags = 0u32;
        if !self.inner.state.session_paused {
            flags |= 1;
        }
        if self.inner.orders_dirty {
            flags |= 2;
        }
        if self.inner.needs_ui_sync {
            flags |= 4;
        }
        if !self.inner.outbox.is_empty() {
            flags |= 8;
        }
        flags
    }

    pub fn telemetry_ptr(&self) -> usize {
        self.telemetry.as_ptr() as usize
    }

    pub fn telemetry_len(&self) -> usize {
        self.telemetry.len()
    }

    pub fn order_progress_ptr(&self) -> usize {
        self.order_progress.as_ptr() as usize
    }

    pub fn order_progress_len(&self) -> usize {
        self.order_progress.len()
    }

    pub fn take_events_json(&mut self) -> String {
        let events = std::mem::take(&mut self.inner.outbox);
        if events.is_empty() {
            return "[]".to_string();
        }
        to_json(&events)
    }

    pub fn take_orders_json(&mut self) -> String {
        self.inner.orders_dirty = false;
        to_json(&self.inner.state.active_orders)
    }

    pub fn take_state_json(&mut self) -> String {
        self.inner.needs_ui_sync = false;
        self.inner.orders_dirty = false;
        to_json(&self.inner.state)
    }

    pub fn export_state_json(&self) -> String {
        self.inner
            .to_json_string()
            .unwrap_or_else(|| "{}".to_string())
    }

    pub fn take_sync_json(&mut self, force_state: bool) -> String {
        let include_state = force_state || self.inner.needs_ui_sync;
        let events = std::mem::take(&mut self.inner.outbox);
        if include_state {
            self.inner.needs_ui_sync = false;
            self.inner.orders_dirty = false;
        }
        self.refresh_telemetry();
        let s = &self.inner.state;
        let frame = SyncFrame {
            has_state: include_state,
            state: include_state.then_some(s),
            events,
            hour: s.hour,
            combo_count: s.combo_count,
            combo_timer: s.combo_timer,
            flash_sale_timer: s.flash_sale_timer,
            flash_sale_cooldown: s.flash_sale_cooldown,
            viral_boost_timer: s.viral_boost_timer,
            session_paused: s.session_paused,
            sound_enabled: s.sound_enabled,
            active_orders: &s.active_orders,
        };
        to_json(&frame)
    }

    pub fn update_and_sync(&mut self, dt: f64) -> String {
        self.inner.update(dt);
        self.take_sync_json(false)
    }

    pub fn set_session_paused(&mut self, paused: bool) {
        self.inner.set_session_paused(paused);
    }

    pub fn mark_chapter_seen(&mut self, chapter: u8) {
        self.inner.mark_chapter_seen(chapter);
    }

    pub fn mark_beat_seen(&mut self, beat_id: &str) {
        self.inner.mark_beat_seen(beat_id);
    }

    pub fn dev_set_cash(&mut self, amount: f64) {
        self.inner.dev_set_cash(amount);
        self.refresh_telemetry();
    }

    pub fn dev_set_unlimited_cash(&mut self, enabled: bool) {
        self.inner.dev_set_unlimited_cash(enabled);
        self.refresh_telemetry();
    }

    pub fn reset_game(&mut self) {
        self.inner.reset_game();
    }

    pub fn add_xp(&mut self, amount: u32) {
        self.inner.add_xp(amount);
    }

    pub fn can_take_consignment(&self) -> bool {
        self.inner.can_take_consignment()
    }

    pub fn take_consignment_pack(&mut self) -> bool {
        self.inner.take_consignment_pack()
    }

    pub fn serve_order(&mut self, order_id: &str) -> bool {
        self.inner.serve_order(order_id)
    }

    pub fn set_work_state(&mut self, next_state: &str) {
        self.inner.set_work_state(next_state);
    }

    pub fn set_stamina(&mut self, val: f64) {
        self.inner.set_stamina(val);
        self.refresh_telemetry();
    }

    pub fn complete_morning_prep(&mut self) -> u32 {
        self.inner.complete_morning_prep()
    }

    pub fn spawn_cart_customer_json(
        &mut self,
        customer_name: &str,
        customer_type: &str,
        max_concurrent: u32,
        is_regular: bool,
    ) -> String {
        let ctype = parse_enum::<CustomerType>(customer_type).unwrap_or(CustomerType::Warga);
        to_json(&self.inner.spawn_cart_customer(
            customer_name,
            ctype,
            max_concurrent as usize,
            is_regular,
        ))
    }

    pub fn cancel_order_lost(&mut self, order_id: &str) -> bool {
        self.inner.cancel_order_lost(order_id)
    }

    pub fn finish_day_with_traffic_json(
        &mut self,
        next_traffic_state: &str,
        next_consecutive_slow: u8,
    ) -> String {
        to_json(
            &self
                .inner
                .finish_day_with_traffic(next_traffic_state, next_consecutive_slow),
        )
    }

    pub fn buyout_cart(&mut self) -> bool {
        self.inner.buyout_cart()
    }

    pub fn upgrade_property_stage(&mut self) -> bool {
        self.inner.upgrade_property_stage()
    }

    pub fn get_max_stock(&self, product_id: &str) -> u32 {
        PRODUCTS
            .iter()
            .find(|p| p.id == product_id)
            .map(|p| self.inner.get_max_stock(p))
            .unwrap_or(0)
    }

    pub fn get_price_demand_factor_json(&self, product_id: &str, sell_price: f64) -> String {
        let Some(def) = PRODUCTS.iter().find(|p| p.id == product_id) else {
            return r#"{"mult":1.0,"tag":"Normal","tone":"ok"}"#.to_string();
        };
        to_json(&self.inner.get_price_demand_factor(def, sell_price))
    }

    pub fn get_traffic_multiplier(&self) -> f64 {
        self.inner.get_traffic_multiplier()
    }

    pub fn get_combo_multiplier(&self) -> f64 {
        self.inner.get_combo_multiplier()
    }

    pub fn get_daily_upkeep(&self) -> f64 {
        self.inner.get_daily_upkeep()
    }

    pub fn get_daily_dividend_income(&self) -> f64 {
        self.inner.get_daily_dividend_income()
    }

    pub fn get_daily_loan_due(&self) -> f64 {
        self.inner.get_daily_loan_due()
    }

    pub fn get_investment_portfolio_value(&self) -> f64 {
        self.inner.get_investment_portfolio_value()
    }

    pub fn get_total_assets(&self) -> f64 {
        self.inner.get_total_assets()
    }

    pub fn get_estimated_daily_net(&self) -> f64 {
        self.inner.get_estimated_daily_net()
    }

    pub fn get_low_stock_product_ids_json(&self) -> String {
        let ids: Vec<&'static str> = self
            .inner
            .get_low_stock_products()
            .into_iter()
            .map(|p| p.id)
            .collect();
        to_json(&ids)
    }

    pub fn get_unresolved_events_count(&self) -> u32 {
        self.inner.get_unresolved_events_count() as u32
    }

    pub fn get_claimable_missions_count(&self) -> u32 {
        self.inner.get_claimable_missions_count() as u32
    }

    pub fn get_mission_progress(&self, metric: &str) -> f64 {
        parse_enum::<MissionMetric>(metric)
            .map(|m| self.inner.get_mission_progress(m))
            .unwrap_or(0.0)
    }

    pub fn get_leaderboard_json(&self) -> String {
        to_json(&self.inner.get_leaderboard())
    }

    pub fn get_stall_upgrade_cost(&self, stall_id: &str) -> f64 {
        self.inner.get_stall_upgrade_cost(stall_id)
    }

    pub fn serve_quick_order_json(&mut self, kind: &str) -> String {
        let k = parse_enum::<RushOrderKind>(kind).unwrap_or(RushOrderKind::Ojol);
        to_json(&self.inner.serve_quick_order(k))
    }

    pub fn toggle_sound(&mut self) {
        self.inner.toggle_sound();
    }

    pub fn set_graphics_quality(&mut self, quality: &str) {
        if let Some(q) = parse_enum::<GraphicsQuality>(quality) {
            self.inner.set_graphics_quality(q);
        }
    }

    pub fn rename_business(&mut self, name: &str) {
        self.inner.rename_business(name);
    }

    pub fn set_product_price(&mut self, product_id: &str, price: f64) {
        self.inner.set_product_price(product_id, price);
    }

    pub fn toggle_auto_restock(&mut self, product_id: &str) {
        self.inner.toggle_auto_restock(product_id);
    }

    pub fn restock_product(&mut self, product_id: &str, amount: u32, silent: bool) -> bool {
        self.inner.restock_product(product_id, amount, silent)
    }

    pub fn restock_all_low(&mut self) -> u32 {
        self.inner.restock_all_low()
    }

    pub fn trigger_flash_sale(&mut self) -> bool {
        self.inner.trigger_flash_sale()
    }

    pub fn unlock_stall(&mut self, stall_id: &str) -> bool {
        self.inner.unlock_stall(stall_id)
    }

    pub fn upgrade_stall(&mut self, stall_id: &str) -> bool {
        self.inner.upgrade_stall(stall_id)
    }

    pub fn buy_land_plot(&mut self, plot_id: &str) -> bool {
        self.inner.buy_land_plot(plot_id)
    }

    pub fn hire_partner(&mut self, partner_id: &str) -> bool {
        self.inner.hire_partner(partner_id)
    }

    pub fn assign_partner(&mut self, partner_id: &str, stall_id: Option<String>) {
        self.inner.assign_partner(partner_id, stall_id.as_deref());
    }

    pub fn buy_facility(&mut self, facility_id: &str) -> bool {
        self.inner.buy_facility(facility_id)
    }

    pub fn buy_or_apply_theme(&mut self, theme_id: &str) -> bool {
        self.inner.buy_or_apply_theme(theme_id)
    }

    pub fn buy_decor_feature(&mut self, feature: &str) -> bool {
        parse_enum::<DecorFeature>(feature)
            .map(|f| self.inner.buy_decor_feature(f))
            .unwrap_or(false)
    }

    pub fn trade_market(&mut self, asset_id: &str, qty: i32) -> bool {
        self.inner.trade_market(asset_id, qty)
    }

    pub fn take_loan(&mut self, offer_id: &str) -> bool {
        self.inner.take_loan(offer_id)
    }

    pub fn repay_loan(&mut self, loan_id: &str) -> bool {
        self.inner.repay_loan(loan_id)
    }

    pub fn claim_mission(&mut self, mission_id: &str) -> bool {
        self.inner.claim_mission(mission_id)
    }

    pub fn resolve_drama_event(&mut self, uid: &str, choice_index: usize) -> bool {
        self.inner.resolve_drama_event(uid, choice_index)
    }

    pub fn respond_to_bargain(&mut self, order_id: &str, action: &str) -> bool {
        parse_enum::<BargainAction>(action)
            .map(|a| self.inner.respond_to_bargain(order_id, a))
            .unwrap_or(false)
    }

    pub fn approve_kasbon(&mut self, order_id: &str) -> bool {
        self.inner.approve_kasbon(order_id)
    }

    pub fn collect_kasbon(&mut self, entry_id: &str) -> bool {
        self.inner.collect_kasbon(entry_id)
    }

    pub fn restock_on_tempo(&mut self, product_id: &str, qty: u32) -> bool {
        self.inner.restock_on_tempo(product_id, qty)
    }

    pub fn pay_supplier_tempo(&mut self, amount: Option<f64>) -> bool {
        self.inner.pay_supplier_tempo(amount)
    }

    pub fn spawn_pengamen(&mut self) {
        self.inner.spawn_pengamen();
    }

    pub fn respond_to_pengamen(&mut self, action: &str) -> bool {
        parse_enum::<PengamenResponse>(action)
            .map(|a| self.inner.respond_to_pengamen(a))
            .unwrap_or(false)
    }

    pub fn restock_plot(&mut self, plot_id: &str, qty: u32) -> bool {
        self.inner.restock_plot(plot_id, qty)
    }

    pub fn set_plot_price(&mut self, plot_id: &str, mult: f64) -> bool {
        self.inner.set_plot_price(plot_id, mult)
    }

    pub fn assign_plot_staff(&mut self, plot_id: &str) -> bool {
        self.inner.assign_plot_staff(plot_id)
    }

    pub fn serve_plot_customer(&mut self, plot_id: &str) -> bool {
        self.inner.serve_plot_customer(plot_id)
    }

    pub fn resolve_plot_story(&mut self, plot_id: &str, choice_id: &str) -> bool {
        self.inner.resolve_plot_story(plot_id, choice_id)
    }

    pub fn get_effective_wholesale_cost(&self, product_id: &str) -> f64 {
        PRODUCTS
            .iter()
            .find(|p| p.id == product_id)
            .map(|p| self.inner.effective_wholesale_cost(p))
            .unwrap_or(0.0)
    }

    pub fn get_daily_bills_breakdown_json(&self) -> String {
        to_json(&self.inner.compute_operational_costs())
    }

    pub fn finish_day(&mut self) {
        self.inner.finish_day();
        self.refresh_telemetry();
    }
}

/// High-frequency 60 FPS 3D crowd, LHT vehicle traffic, APILL light & coin physics engine.
#[wasm_bindgen]
pub struct WasmWorldSim {
    inner: WorldSim,
}

impl Default for WasmWorldSim {
    fn default() -> Self {
        Self::new()
    }
}

#[wasm_bindgen]
impl WasmWorldSim {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self {
            inner: WorldSim::new(),
        }
    }

    pub fn step(&mut self, dt: f32, elapsed: f32) {
        self.inner.step(dt, elapsed);
    }

    pub fn setup_qa_scenario(&mut self, mode: u8) {
        self.inner.setup_qa_scenario(mode);
    }

    pub fn force_apill_phase(&mut self, phase_code: u8) {
        self.inner.force_apill_phase(phase_code);
    }

    pub fn set_parked_obstacle(
        &mut self,
        slot: u8,
        active: bool,
        x: f32,
        z: f32,
        half_length: f32,
        half_width: f32,
    ) {
        self.inner
            .set_parked_obstacle(slot, active, x, z, half_length, half_width);
    }

    pub fn spawn_coin_burst(&mut self, wx: f32, wy: f32, wz: f32, count: u32) {
        self.inner.spawn_coin_burst(wx, wy, wz, count);
    }

    pub fn take_coins_dirty(&mut self) -> bool {
        let dirty = self.inner.coins_dirty;
        self.inner.coins_dirty = false;
        dirty
    }

    pub fn ped_torso_ptr(&self) -> usize {
        self.inner.ped_torso.as_ptr() as usize
    }
    pub fn ped_torso_len(&self) -> usize {
        self.inner.ped_torso.len()
    }

    pub fn ped_pelvis_ptr(&self) -> usize {
        self.inner.ped_pelvis.as_ptr() as usize
    }
    pub fn ped_pelvis_len(&self) -> usize {
        self.inner.ped_pelvis.len()
    }

    pub fn ped_head_ptr(&self) -> usize {
        self.inner.ped_head.as_ptr() as usize
    }
    pub fn ped_head_len(&self) -> usize {
        self.inner.ped_head.len()
    }

    pub fn ped_hair_short_ptr(&self) -> usize {
        self.inner.ped_hair_short.as_ptr() as usize
    }
    pub fn ped_hair_short_len(&self) -> usize {
        self.inner.ped_hair_short.len()
    }

    pub fn ped_hair_hijab_ptr(&self) -> usize {
        self.inner.ped_hair_hijab.as_ptr() as usize
    }
    pub fn ped_hair_hijab_len(&self) -> usize {
        self.inner.ped_hair_hijab.len()
    }

    pub fn ped_upper_arm_ptr(&self) -> usize {
        self.inner.ped_upper_arm.as_ptr() as usize
    }
    pub fn ped_upper_arm_len(&self) -> usize {
        self.inner.ped_upper_arm.len()
    }

    pub fn ped_forearm_ptr(&self) -> usize {
        self.inner.ped_forearm.as_ptr() as usize
    }
    pub fn ped_forearm_len(&self) -> usize {
        self.inner.ped_forearm.len()
    }

    pub fn ped_thigh_ptr(&self) -> usize {
        self.inner.ped_thigh.as_ptr() as usize
    }
    pub fn ped_thigh_len(&self) -> usize {
        self.inner.ped_thigh.len()
    }

    pub fn ped_shin_ptr(&self) -> usize {
        self.inner.ped_shin.as_ptr() as usize
    }
    pub fn ped_shin_len(&self) -> usize {
        self.inner.ped_shin.len()
    }

    pub fn ped_shoe_ptr(&self) -> usize {
        self.inner.ped_shoe.as_ptr() as usize
    }
    pub fn ped_shoe_len(&self) -> usize {
        self.inner.ped_shoe.len()
    }

    pub fn coins_ptr(&self) -> usize {
        self.inner.coins_mats.as_ptr() as usize
    }
    pub fn coins_len(&self) -> usize {
        self.inner.coins_mats.len()
    }

    pub fn vehicles_ptr(&self) -> usize {
        self.inner.vehicles_buf.as_ptr() as usize
    }
    pub fn vehicles_len(&self) -> usize {
        self.inner.vehicles_buf.len()
    }

    pub fn vehicle_boxes_ptr(&self) -> usize {
        self.inner.vehicle_boxes_buf.as_ptr() as usize
    }
    pub fn vehicle_boxes_len(&self) -> usize {
        self.inner.vehicle_boxes_buf.len()
    }

    pub fn traffic_ptr(&self) -> usize {
        self.inner.traffic_buf.as_ptr() as usize
    }
    pub fn traffic_len(&self) -> usize {
        self.inner.traffic_buf.len()
    }
}
