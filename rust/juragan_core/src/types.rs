use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WeatherType {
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
            Self::Cloudy => "Berawan (Gorengan & Bakso +20%)",
            Self::Hot => "Panas Terik (Es Teh +65%, Galon +45%)",
            Self::Rain => "Hujan Deras (Indomie +75%, Bakso +65%, Laundry +85%)",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GraphicsQuality {
    Low,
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

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum OrderStatus {
    Waiting,
    Serving,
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
    pub min_chapter: u8,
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
    pub emoji: &'static str,
    pub cost: f64,
    pub min_chapter: u8,
    pub min_level: u32,
    pub active_dividend_per_day: f64,
    pub upkeep_per_day: f64,
    pub traffic_bonus: f64,
    pub reputation_bonus: f64,
    pub asset_value: f64,
    pub description: &'static str,
    pub position: [f32; 3],
    pub size: [f32; 2],
    pub visual_type: PlotVisualType,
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
    pub min_chapter: u8,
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
    pub chapter: u8,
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
    pub min_chapter: u8,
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
    ChapterUnlocked(u8),
    RequestSave,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameState {
    pub business_name: String,
    pub owner_title: String,
    pub level: u32,
    pub xp: u32,
    pub xp_to_next: u32,
    pub day: u32,
    pub month: u32,
    pub hour: f64, // Single fair 1x real-time clock (7.0..22.0), NO speed multiplier!
    pub weather: WeatherType,

    pub story_chapter: u8,
    pub property_stage: u8,
    pub cart_owned: bool,
    pub seen_chapters: Vec<u8>,

    pub cash: f64,
    pub reputation: f64,
    pub combo_count: u32,
    pub combo_timer: f64,
    pub flash_sale_timer: f64,
    pub flash_sale_cooldown: f64,
    pub viral_boost_timer: f64,
    pub session_paused: bool,
    pub total_active_seconds: f64,

    pub floors_built: u8,
    pub stalls: BTreeMap<String, StallState>,
    pub products: BTreeMap<String, ProductState>,
    pub active_orders: Vec<ActiveCustomerOrder>,
    pub unlocked_plots: Vec<String>,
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
