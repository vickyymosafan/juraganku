use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum WeatherType {
    #[default]
    Sunny,
    Cloudy,
    Rain,
    Hot,
}

impl WeatherType {
    pub fn icon(self) -> &'static str {
        match self {
            Self::Sunny => "Cerah",
            Self::Cloudy => "Berawan",
            Self::Rain => "Hujan",
            Self::Hot => "Terik",
        }
    }

    pub fn weather_trend_label(self) -> &'static str {
        match self {
            Self::Sunny => "Cerah (Es Teh & Kopi +15%)",
            Self::Cloudy => "Berawan (Gorengan & Mie +20%)",
            Self::Hot => "Panas Terik (Es Teh +65%, Galon +45%)",
            Self::Rain => "Hujan Deras (Mie Rebus +75%, Bakso +65%, Laundry +85%)",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum GraphicsQuality {
    Low,
    #[default]
    Balanced,
    Ultra,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Category {
    Kuliner,
    Ritel,
    Jasa,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PlotVisualType {
    Gerobak,
    Parkir,
    Pujasera,
    Dermaga,
    Minimarket,
    Plasa,
    Jembatan,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CustomerType {
    Warga,
    Mahasiswa,
    Ojol,
    Vip,
}

impl CustomerType {
    pub fn label(self) -> &'static str {
        match self {
            Self::Warga => "WARGA",
            Self::Mahasiswa => "MAHASISWA",
            Self::Ojol => "OJOL",
            Self::Vip => "VIP",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum LifeStage {
    #[default]
    RumahWarungAwal,
    WarungBerkembang,
    UsahaKawasan,
    JuraganKalibaru,
}

impl LifeStage {
    pub fn tier(self) -> u8 {
        match self {
            Self::RumahWarungAwal => 0,
            Self::WarungBerkembang => 1,
            Self::UsahaKawasan => 2,
            Self::JuraganKalibaru => 3,
        }
    }

    pub fn from_tier(tier: u8) -> Self {
        match tier {
            0 => Self::RumahWarungAwal,
            1 => Self::WarungBerkembang,
            2 => Self::UsahaKawasan,
            _ => Self::JuraganKalibaru,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::RumahWarungAwal => "Rumah & Warung Awal",
            Self::WarungBerkembang => "Warung Berkembang",
            Self::UsahaKawasan => "Usaha Kawasan",
            Self::JuraganKalibaru => "Juragan Kalibaru",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum OrderStatus {
    Waiting,
    Bargaining,
    Serving,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BargainAction {
    Accept,
    Counter,
    Decline,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum KasbonStatus {
    #[default]
    Open,
    Paid,
    Defaulted,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PengamenResponse {
    TipSmall,
    TipGenerous,
    Decline,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MarketAssetCategory {
    Awal,
    Bursa,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ChoiceTone {
    Good,
    Warn,
    Risk,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DemandTone {
    Good,
    Ok,
    Warn,
    Bad,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ToastTone {
    Info,
    Good,
    Warn,
    Bad,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SfxKind {
    Click,
    Coin,
    CashRegister,
    Build,
    LevelUp,
    Alert,
    Error,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RushOrderKind {
    Ojol,
    Vip,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DecorFeature {
    Cat,
    Lights,
    Neon,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WorldMutationReason {
    Stage,
    Floor,
    Plot,
    Decor,
    Stall,
    Crew,
    Reset,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MissionMetric {
    TotalSalesCount,
    RestockCount,
    CartOwned,
    PropertyStage,
    UnlockedStalls,
    UnlockedPlots,
    HasBridge,
    OjolServed,
    ResolvedEventsCount,
    PartnersHired,
    FacilitiesOwned,
    InvestValue,
    Reputation,
    DecorCustomized,
    IsRankOne,
}

#[derive(Debug, Clone)]
pub struct WeatherBonuses {
    pub sunny: f64,
    pub cloudy: f64,
    pub rain: f64,
    pub hot: f64,
}

impl WeatherBonuses {
    pub const fn new() -> Self {
        Self {
            sunny: 1.0,
            cloudy: 1.0,
            rain: 1.0,
            hot: 1.0,
        }
    }

    pub fn for_weather(&self, weather: WeatherType) -> f64 {
        match weather {
            WeatherType::Sunny => self.sunny,
            WeatherType::Cloudy => self.cloudy,
            WeatherType::Rain => self.rain,
            WeatherType::Hot => self.hot,
        }
    }
}

impl Default for WeatherBonuses {
    fn default() -> Self {
        Self::new()
    }
}

#[derive(Debug, Clone, Copy)]
pub struct PropertyStageDef {
    pub stage: u8,
    pub title: &'static str,
    pub cost: f64,
    pub asset_value: f64,
    pub floors: u8,
    pub max_queue_slots: usize,
}

#[derive(Debug, Clone)]
pub struct ProductDef {
    pub id: &'static str,
    pub stall_id: &'static str,
    pub name: &'static str,
    pub emoji: &'static str,
    pub category: Category,
    pub min_stage: u8,
    pub wholesale_cost: f64,
    pub base_price: f64,
    pub min_price: f64,
    pub max_price: f64,
    pub base_demand: f64,
    pub max_stock: u32,
    pub prep_seconds: f64,
    pub weather_bonus: WeatherBonuses,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductState {
    pub id: String,
    pub stock: u32,
    pub consigned_stock: u32,
    pub sell_price: f64,
    pub sold_today: u32,
    pub sold_total: u64,
    pub revenue_today: f64,
    pub profit_today: f64,
    pub auto_restock: bool,
}

#[derive(Debug, Clone)]
pub struct StallDef {
    pub id: &'static str,
    pub floor: u8,
    pub slot_index: u8,
    pub min_stage: u8,
    pub name: &'static str,
    pub short_name: &'static str,
    pub emoji: &'static str,
    pub category: Category,
    pub unlock_cost: f64,
    pub base_upkeep_per_day: f64,
    pub accent_color: &'static str,
    pub awning_color: &'static str,
    pub description: &'static str,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StallState {
    pub id: String,
    pub unlocked: bool,
    pub level: u8,
    pub partner_id: Option<String>,
    pub revenue_today: f64,
    pub sales_count_today: u32,
}

#[derive(Debug, Clone)]
pub struct LandPlotDef {
    pub id: &'static str,
    pub name: &'static str,
    pub building_name: &'static str,
    pub business_type: &'static str,
    pub emoji: &'static str,
    pub cost: f64,
    pub min_life_tier: u8,
    pub min_level: u32,
    pub active_dividend_per_day: f64,
    pub upkeep_per_day: f64,
    pub unit_price: f64,
    pub unit_wholesale: f64,
    pub staff_hire_cost: f64,
    pub staff_salary_per_day: f64,
    pub traffic_bonus: f64,
    pub reputation_bonus: f64,
    pub asset_value: f64,
    pub description: &'static str,
    pub position: [f32; 3],
    pub size: [f32; 2],
    pub visual_type: PlotVisualType,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlotBusinessState {
    #[serde(default)]
    pub plot_id: String,
    #[serde(default)]
    pub business_type: String,
    #[serde(default)]
    pub owned: bool,
    #[serde(default)]
    pub level: u8,
    #[serde(default)]
    pub stock: u32,
    #[serde(default)]
    pub max_stock: u32,
    #[serde(default)]
    pub price_multiplier: f64,
    #[serde(default)]
    pub staff_count: u8,
    #[serde(default)]
    pub queue_count: u8,
    #[serde(default)]
    pub daily_revenue: f64,
    #[serde(default)]
    pub daily_cost: f64,
    #[serde(default)]
    pub mood: f64,
    #[serde(default)]
    pub story_stage: u8,
    #[serde(default)]
    pub active_issue: Option<String>,
}

#[derive(Debug, Clone)]
pub struct PartnerDef {
    pub id: &'static str,
    pub name: &'static str,
    pub role: &'static str,
    pub emoji: &'static str,
    pub specialty: Category,
    pub hire_cost: f64,
    pub salary_per_day: f64,
    pub serve_speed_bonus: f64,
    pub rep_bonus: f64,
    pub trait_desc: &'static str,
    pub stars: u8,
}

#[derive(Debug, Clone)]
pub struct FacilityDef {
    pub id: &'static str,
    pub name: &'static str,
    pub emoji: &'static str,
    pub cost: f64,
    pub upkeep_per_day: f64,
    pub description: &'static str,
    pub traffic_boost: f64,
    pub rep_boost: f64,
    pub price_tolerance_boost: f64,
    pub prevents_outage: bool,
    pub prevents_theft: bool,
    pub stock_cap_bonus: f64,
}

#[derive(Debug, Clone)]
pub struct MarketAssetDef {
    pub id: &'static str,
    pub ticker: &'static str,
    pub name: &'static str,
    pub emoji: &'static str,
    pub category: MarketAssetCategory,
    pub min_tier: u8,
    pub dividend_rate: f64,
    pub base_price: f64,
    pub volatility: f64,
    pub drift: f64,
    pub color: &'static str,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketAssetState {
    pub id: String,
    pub price: f64,
    pub prev_price: f64,
    pub history: Vec<f64>,
    pub owned_qty: u32,
    pub avg_buy_price: f64,
}

#[derive(Debug, Clone)]
pub struct LoanOfferDef {
    pub id: &'static str,
    pub name: &'static str,
    pub emoji: &'static str,
    pub principal: f64,
    pub interest_rate: f64,
    pub term_days: u32,
    pub min_reputation: f64,
    pub min_total_sales: u64,
    pub min_net_worth: f64,
    pub risk_tag: &'static str,
    pub description: &'static str,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveLoan {
    pub id: String,
    pub offer_id: String,
    pub name: String,
    pub remaining_total: f64,
    pub daily_installment: f64,
    pub days_left: u32,
}

#[derive(Debug, Clone)]
pub struct MissionDef {
    pub id: &'static str,
    pub min_life_tier: u8,
    pub title: &'static str,
    pub description: &'static str,
    pub emoji: &'static str,
    pub reward_cash: f64,
    pub reward_xp: u32,
    pub target: f64,
    pub metric: MissionMetric,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DramaChoice {
    pub label: String,
    pub hint: String,
    pub tone: ChoiceTone,
    #[serde(default)]
    pub cash_delta: f64,
    #[serde(default)]
    pub rep_delta: f64,
    #[serde(default)]
    pub xp_delta: u32,
    #[serde(default)]
    pub traffic_boost_sec: f64,
    #[serde(default)]
    pub restock_bonus: u32,
    pub result_text: String,
}

#[derive(Debug, Clone)]
pub struct DramaChoiceDef {
    pub label: &'static str,
    pub hint: &'static str,
    pub tone: ChoiceTone,
    pub cash_delta: f64,
    pub rep_delta: f64,
    pub xp_delta: u32,
    pub traffic_boost_sec: f64,
    pub restock_bonus: u32,
    pub result_text: &'static str,
}

impl DramaChoiceDef {
    pub fn to_owned_choice(&self) -> DramaChoice {
        DramaChoice {
            label: self.label.to_string(),
            hint: self.hint.to_string(),
            tone: self.tone,
            cash_delta: self.cash_delta,
            rep_delta: self.rep_delta,
            xp_delta: self.xp_delta,
            traffic_boost_sec: self.traffic_boost_sec,
            restock_bonus: self.restock_bonus,
            result_text: self.result_text.to_string(),
        }
    }
}

#[derive(Debug, Clone)]
pub struct DramaEventDef {
    pub id: &'static str,
    pub min_life_tier: u8,
    pub title: &'static str,
    pub sender: &'static str,
    pub emoji: &'static str,
    pub body: &'static str,
    pub choices: &'static [DramaChoiceDef],
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveDramaEvent {
    pub uid: String,
    pub def_id: String,
    pub title: String,
    pub sender: String,
    pub emoji: String,
    pub body: String,
    pub choices: Vec<DramaChoice>,
    pub day_created: u32,
    pub resolved: bool,
    pub resolution_text: Option<String>,
}

fn default_bargain_mood() -> f64 {
    0.75
}

fn default_trust_score() -> f64 {
    0.8
}

fn default_tempo_credit_limit() -> f64 {
    250_000.0
}

fn default_pengamen_patience() -> f64 {
    24.0
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveCustomerOrder {
    pub id: String,
    pub slot_index: usize,
    pub customer_name: String,
    pub customer_type: CustomerType,
    pub stall_id: String,
    pub product_id: String,
    pub product_name: String,
    pub emoji: String,
    pub qty: u32,
    pub unit_price: f64,
    pub patience_left: f64,
    pub max_patience: f64,
    pub status: OrderStatus,
    pub serve_progress: f64,
    pub prep_seconds: f64,
    pub served_by_crew: bool,
    #[serde(default)]
    pub reserved_owned_qty: u32,
    #[serde(default)]
    pub reserved_consigned_qty: u32,
    #[serde(default)]
    pub offered_price: f64,
    #[serde(default)]
    pub bargain_rounds: u8,
    #[serde(default = "default_bargain_mood")]
    pub bargain_mood: f64,
    #[serde(default)]
    pub bargain_line: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KasbonEntry {
    pub id: String,
    pub customer_name: String,
    pub product_name: String,
    pub amount: f64,
    pub day_created: u32,
    pub due_day: u32,
    #[serde(default)]
    pub due_abs_day: u32,
    #[serde(default)]
    pub status: KasbonStatus,
    #[serde(default = "default_trust_score")]
    pub trust_score: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SupplierTempoState {
    #[serde(default)]
    pub owed_amount: f64,
    #[serde(default)]
    pub due_day: u32,
    #[serde(default)]
    pub due_abs_day: u32,
    #[serde(default = "default_tempo_credit_limit")]
    pub credit_limit: f64,
    #[serde(default)]
    pub overdue_days: u32,
}

impl Default for SupplierTempoState {
    fn default() -> Self {
        Self {
            owed_amount: 0.0,
            due_day: 0,
            due_abs_day: 0,
            credit_limit: default_tempo_credit_limit(),
            overdue_days: 0,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OperationalCosts {
    #[serde(default)]
    pub listrik: f64,
    #[serde(default)]
    pub gas: f64,
    #[serde(default)]
    pub kebersihan: f64,
    #[serde(default)]
    pub kulakan: f64,
    #[serde(default)]
    pub cicilan: f64,
    #[serde(default)]
    pub gaji_kru: f64,
    #[serde(default)]
    pub sewa_lapak: f64,
}

pub type DailyBillsBreakdown = OperationalCosts;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivePengamenState {
    pub id: String,
    pub name: String,
    pub instrument: String,
    pub song_title: String,
    pub patience: f64,
    #[serde(default = "default_pengamen_patience")]
    pub max_patience: f64,
    pub target_plot_id: Option<String>,
    pub x: f32,
    pub z: f32,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaleLogEntry {
    pub id: String,
    pub time_text: String,
    pub customer_name: String,
    pub customer_type: CustomerType,
    pub stall_id: String,
    pub product_id: String,
    pub product_name: String,
    pub emoji: String,
    pub qty: u32,
    pub unit_price: f64,
    pub total_revenue: f64,
    pub net_profit: f64,
    pub was_consigned: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyReport {
    pub day: u32,
    pub month: u32,
    pub sales_revenue: f64,
    pub dividend_revenue: f64,
    pub wholesale_cost: f64,
    pub upkeep_cost: f64,
    pub loan_cost: f64,
    pub net_profit: f64,
    pub items_sold: u32,
    #[serde(default)]
    pub bills: DailyBillsBreakdown,
}

#[derive(Debug, Clone)]
pub struct DecorTheme {
    pub id: &'static str,
    pub name: &'static str,
    pub cost: f64,
    pub wall_color: &'static str,
    pub trim_color: &'static str,
    pub roof_color: &'static str,
    pub accent_color: &'static str,
}

#[derive(Debug, Clone)]
pub struct RivalTycoonDef {
    pub name: &'static str,
    pub area: &'static str,
    pub base_assets: f64,
    pub emoji: &'static str,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailySummaryPayload {
    pub day: u32,
    pub month: u32,
    pub traffic_state: String,
    pub customers_served: u32,
    pub customers_missed: u32,
    pub gross_revenue: f64,
    pub material_cost: f64,
    pub upkeep_cost: f64,
    pub net_profit: f64,
    pub ending_cash: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LeaderboardRow {
    pub name: String,
    pub area: String,
    pub emoji: String,
    pub assets: f64,
    pub is_player: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PriceDemandFactor {
    pub mult: f64,
    pub tag: &'static str,
    pub tone: DemandTone,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickOrderOutcome {
    pub revenue: f64,
    pub product_name: String,
    pub combo: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldSaleBurst {
    pub stall_id: String,
    pub order_id: Option<String>,
    pub amount: f64,
    pub label: String,
    pub emoji: String,
    pub is_vip: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", content = "data", rename_all = "camelCase")]
pub enum OutboxEvent {
    Toast { message: String, tone: ToastTone },
    Ticker(String),
    Sfx(SfxKind),
    SaleBurst(WorldSaleBurst),
    WorldMutated(WorldMutationReason),
    DramaSpawned(ActiveDramaEvent),
    LifeStageAdvanced { stage: LifeStage, tier: u8 },
    BeatTriggered(String),
    ChapterUnlocked(u8),
    RequestSave,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct GameState {
    pub business_name: String,
    pub owner_title: String,
    pub level: u32,
    pub xp: u32,
    pub xp_to_next: u32,
    pub day: u32,
    pub month: u32,
    pub hour: f64, // Single fair 1x real-time clock (6.0..18.0 mobile cart, 6.0..22.0 late game)
    pub weather: WeatherType,

    // Map 1 Blueprint v1.1 — Grounded Morning Routine, Mobile Cart & Daily Traffic State
    pub mobile_cart_mode: bool,
    pub work_state: String,
    pub daily_traffic_state: String,
    pub consecutive_slow_days: u8,
    pub morning_prep_done: bool,
    pub stamina: f64,
    pub today_customers_served: u32,
    pub today_customers_missed: u32,

    // Organic Indonesian Life-Stage Progression (replaces Bab 0..5)
    pub life_stage: LifeStage,
    pub life_tier: u8,
    pub progress_score: f64,
    pub net_worth: f64,
    pub unlocked_milestones: Vec<String>,
    pub seen_beats: Vec<String>,

    // Transitional save-compat fields synced with life_tier / seen_beats
    pub story_chapter: u8,
    pub property_stage: u8,
    pub cart_owned: bool,
    pub seen_chapters: Vec<u8>,

    // Indonesian Micro-Business Economy & Active Serving
    pub cash: f64,
    pub reputation: f64,
    pub combo_count: u32,
    pub combo_timer: f64,
    pub flash_sale_timer: f64,
    pub flash_sale_cooldown: f64,
    pub viral_boost_timer: f64,
    pub session_paused: bool,
    pub total_active_seconds: f64,

    pub sembako_index: f64,
    pub gas_chili_modifier: f64,
    pub operational_costs: OperationalCosts,
    pub kasbon_ledger: Vec<KasbonEntry>,
    pub supplier_tempo: SupplierTempoState,
    pub active_pengamen: Option<ActivePengamenState>,

    pub floors_built: u8,
    pub stalls: BTreeMap<String, StallState>,
    pub products: BTreeMap<String, ProductState>,
    pub active_orders: Vec<ActiveCustomerOrder>,
    pub unlocked_plots: Vec<String>,
    pub plot_businesses: BTreeMap<String, PlotBusinessState>,
    pub hired_partners: Vec<String>,
    pub owned_facilities: Vec<String>,

    pub market: BTreeMap<String, MarketAssetState>,
    pub loans: Vec<ActiveLoan>,
    pub claimed_missions: Vec<String>,
    pub events: Vec<ActiveDramaEvent>,
    pub sales_log: Vec<SaleLogEntry>,

    pub today_sales_revenue: f64,
    pub today_dividend_revenue: f64,
    pub today_wholesale_spend: f64,
    pub today_items_sold: u32,
    pub daily_revenue_peak: f64,
    pub total_sales_count: u64,
    pub total_revenue_all_time: f64,
    pub ojol_served_count: u64,
    pub restock_count: u64,
    pub resolved_events_count: u64,
    pub missed_customers_count: u64,
    pub reports: Vec<DailyReport>,

    pub decor_theme_id: String,
    pub owned_themes: Vec<String>,
    pub has_mascot_cat: bool,
    pub has_fairy_lights: bool,
    pub has_roof_neon: bool,
    pub decor_customized_count: u32,

    pub sound_enabled: bool,
    pub graphics_quality: GraphicsQuality,
}

impl Default for GameState {
    fn default() -> Self {
        Self {
            business_name: "Gerobak Kalibaru".to_string(),
            owner_title: "Perintis Kalibaru".to_string(),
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
            stalls: BTreeMap::new(),
            products: BTreeMap::new(),
            active_orders: Vec::new(),
            unlocked_plots: Vec::new(),
            plot_businesses: BTreeMap::new(),
            hired_partners: Vec::new(),
            owned_facilities: Vec::new(),

            market: BTreeMap::new(),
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

            decor_theme_id: "cream_emerald".to_string(),
            owned_themes: vec!["cream_emerald".to_string()],
            has_mascot_cat: false,
            has_fairy_lights: false,
            has_roof_neon: false,
            decor_customized_count: 0,

            sound_enabled: true,
            graphics_quality: GraphicsQuality::Balanced,
        }
    }
}
