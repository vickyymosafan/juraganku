export type WeatherType = 'sunny' | 'cloudy' | 'rain' | 'hot';
export type GraphicsQuality = 'low' | 'balanced' | 'ultra';
export type PropertyStage = 0 | 1 | 2 | 3 | 4;
export type LifeStage =
  | 'rumah_warung_awal'
  | 'warung_berkembang'
  | 'usaha_kawasan'
  | 'juragan_kalibaru';
export type LifeTier = 0 | 1 | 2 | 3;

/** @deprecated Transitional compatibility alias; use `LifeStage` / `LifeTier` instead. */
export type StoryChapter = 0 | 1 | 2 | 3 | 4 | 5;

export interface WorldMutationInfo {
  kind:
    | 'cart_buyout'
    | 'stage_upgrade'
    | 'plot_bought'
    | 'plot_action'
    | 'stall_unlocked'
    | 'stall_upgraded'
    | 'facility_bought'
    | 'partner_hired'
    | 'decor_changed'
    | 'life_stage'
    | 'reset';
  targetId?: string;
  label?: string;
}

export type PanelId =
  | 'pos'
  | 'stalls'
  | 'partners'
  | 'leaderboard'
  | 'facilities'
  | 'finance'
  | 'missions'
  | 'shop'
  | 'decor'
  | 'menu'
  | 'events'
  | 'loans'
  | 'invest'
  | 'stall-detail'
  | 'plot-detail'
  | 'info';

export interface ProductDef {
  id: string;
  stallId: string;
  name: string;
  emoji: string;
  category: 'kuliner' | 'ritel' | 'jasa';
  minStage: PropertyStage;
  wholesaleCost: number;
  basePrice: number;
  minPrice: number;
  maxPrice: number;
  baseDemand: number;
  maxStock: number;
  prepSeconds: number;
  weatherBonus?: Partial<Record<WeatherType, number>>;
}

export interface ProductState {
  id: string;
  stock: number;
  consignedStock: number;
  sellPrice: number;
  soldToday: number;
  soldTotal: number;
  revenueToday: number;
  profitToday: number;
  autoRestock: boolean;
}

export interface StallDef {
  id: string;
  floor: 1 | 2 | 3;
  slotIndex: 0 | 1 | 2;
  minStage: PropertyStage;
  name: string;
  shortName: string;
  emoji: string;
  category: 'kuliner' | 'ritel' | 'jasa';
  unlockCost: number;
  baseUpkeepPerDay: number;
  accentColor: string;
  awningColor: string;
  description: string;
}

export interface StallState {
  id: string;
  unlocked: boolean;
  level: number;
  partnerId: string | null;
  revenueToday: number;
  salesCountToday: number;
}

export interface PropertyStageDef {
  stage: PropertyStage;
  title: string;
  shortName: string;
  emoji: string;
  cost: number;
  /** @deprecated Always 0 (no chapter gate). */
  minChapter: StoryChapter;
  assetValue: number;
  floors: 1 | 2 | 3;
  maxQueueSlots: number;
  description: string;
  visualSummary: string;
}

export interface LandPlotDef {
  id: string;
  name: string;
  buildingName: string;
  businessType: string;
  emoji: string;
  cost: number;
  minLifeTier: LifeTier;
  /** @deprecated Always 0 (no chapter gate). */
  minChapter: StoryChapter;
  minLevel: number;
  activeDividendPerDay: number;
  upkeepPerDay: number;
  unitPrice: number;
  unitWholesale: number;
  staffHireCost: number;
  staffSalaryPerDay: number;
  trafficBonus: number;
  reputationBonus: number;
  assetValue: number;
  description: string;
  position: [number, number, number];
  size: [number, number];
  rotationY?: number;
  visualType: 'gerobak' | 'parkir' | 'pujasera' | 'dermaga' | 'minimarket' | 'plasa' | 'jembatan';
}

export interface PlotBusinessState {
  plotId: string;
  businessType: string;
  owned: boolean;
  level: number;
  stock: number;
  maxStock: number;
  priceMultiplier: number;
  staffCount: number;
  queueCount: number;
  dailyRevenue: number;
  dailyCost: number;
  mood: number;
  storyStage: number;
  activeIssue: string | null;
}

export interface PartnerDef {
  id: string;
  name: string;
  role: string;
  emoji: string;
  specialty: 'kuliner' | 'ritel' | 'jasa';
  hireCost: number;
  salaryPerDay: number;
  serveSpeedBonus: number;
  repBonus: number;
  trait: string;
  stars: number;
  shirtColor: string;
}

export interface FacilityDef {
  id: string;
  name: string;
  emoji: string;
  cost: number;
  upkeepPerDay: number;
  description: string;
  trafficBoost?: number;
  repBoost?: number;
  priceToleranceBoost?: number;
  preventsOutage?: boolean;
  preventsTheft?: boolean;
  stockCapBonus?: number;
}

export interface MarketAssetDef {
  id: string;
  ticker: string;
  name: string;
  emoji: string;
  category: 'awal' | 'bursa';
  minTier: LifeTier;
  dividendRate: number;
  basePrice: number;
  volatility: number;
  drift: number;
  color: string;
}

export interface MarketAssetState {
  id: string;
  price: number;
  prevPrice: number;
  history: number[];
  ownedQty: number;
  avgBuyPrice: number;
}

export interface LoanOfferDef {
  id: string;
  name: string;
  emoji: string;
  principal: number;
  interestRate: number;
  termDays: number;
  minReputation: number;
  minTotalSales: number;
  minNetWorth: number;
  /** @deprecated Always 0 (no chapter gate). */
  minChapter: StoryChapter;
  riskTag: string;
  description: string;
}

export interface ActiveLoan {
  id: string;
  offerId: string;
  name: string;
  remainingTotal: number;
  dailyInstallment: number;
  daysLeft: number;
}

export type MissionMetric =
  | 'totalSalesCount'
  | 'restockCount'
  | 'cartOwned'
  | 'propertyStage'
  | 'unlockedStalls'
  | 'unlockedPlots'
  | 'hasBridge'
  | 'ojolServed'
  | 'resolvedEventsCount'
  | 'partnersHired'
  | 'facilitiesOwned'
  | 'investValue'
  | 'reputation'
  | 'decorCustomized'
  | 'isRankOne';

export type MissionFocusKind =
  | 'queue'
  | 'grosir'
  | 'evolusi'
  | 'ojol'
  | 'drama'
  | 'stalls'
  | 'partners'
  | 'facilities'
  | 'plot'
  | 'bridge'
  | 'leaderboard';

export interface MissionDef {
  id: string;
  minLifeTier: LifeTier;
  /** @deprecated Transitional UI grouping tag; no longer gates mission claim. */
  chapter: StoryChapter;
  title: string;
  description: string;
  storyHint: string;
  emoji: string;
  rewardCash: number;
  rewardXp: number;
  target: number;
  metric: MissionMetric;
  focusKind: MissionFocusKind;
  ctaLabel: string;
}

/** @deprecated Transitional dialogue line type. */
export interface StoryDialogueLine {
  speaker: string;
  role: string;
  emoji: string;
  npcId: 'pak_harjo' | 'bu_rt' | 'bang_jali' | 'mbak_rara' | 'bang_tigor' | 'narrator';
  text: string;
}

/** @deprecated Transitional chapter definition type. */
export interface StoryChapterDef {
  chapter: StoryChapter;
  badge: string;
  title: string;
  subtitle: string;
  premise: string;
  cameraFocus: 'gerobak' | 'warung' | 'ruko' | 'menara' | 'kavling' | 'distrik';
  unlockFeatures: string[];
  dialogues: StoryDialogueLine[];
}

export interface DramaChoice {
  label: string;
  hint: string;
  tone: 'good' | 'warn' | 'risk';
  cashDelta?: number;
  repDelta?: number;
  xpDelta?: number;
  trafficBoostSec?: number;
  restockBonus?: number;
  resultText: string;
}

export interface DramaEventDef {
  id: string;
  minLifeTier: LifeTier;
  /** @deprecated Always 0 (no chapter gate). */
  minChapter: StoryChapter;
  title: string;
  sender: string;
  emoji: string;
  npcId: 'bang_tigor' | 'bu_rt' | 'pak_harjo' | 'mbak_rara';
  body: string;
  choices: DramaChoice[];
}

export interface ActiveDramaEvent {
  uid: string;
  defId: string;
  title: string;
  sender: string;
  emoji: string;
  body: string;
  choices: DramaChoice[];
  dayCreated: number;
  resolved: boolean;
  resolutionText?: string;
}

export interface ActiveCustomerOrder {
  id: string;
  slotIndex: number;
  customerName: string;
  customerType: 'warga' | 'mahasiswa' | 'ojol' | 'vip';
  stallId: string;
  productId: string;
  productName: string;
  emoji: string;
  qty: number;
  unitPrice: number;
  patienceLeft: number;
  maxPatience: number;
  status: 'waiting' | 'bargaining' | 'serving';
  serveProgress: number;
  prepSeconds: number;
  servedByCrew: boolean;
  offeredPrice: number;
  bargainRounds: number;
  bargainMood: number;
  bargainLine?: string;
}

export interface KasbonEntry {
  id: string;
  customerName: string;
  productName: string;
  amount: number;
  dayCreated: number;
  dueDay: number;
  dueAbsDay?: number;
  status: 'open' | 'paid' | 'defaulted';
  trustScore: number;
}

export interface SupplierTempoState {
  owedAmount: number;
  dueDay: number;
  dueAbsDay?: number;
  creditLimit: number;
  overdueDays: number;
}

export interface OperationalCosts {
  listrik: number;
  gas: number;
  kebersihan: number;
  kulakan: number;
  cicilan: number;
  gajiKru: number;
  sewaLapak: number;
}

export type DailyBillsBreakdown = OperationalCosts;

export interface ActivePengamenState {
  id: string;
  name: string;
  instrument: string;
  songTitle: string;
  patience: number;
  maxPatience: number;
  targetPlotId: string | null;
  x: number;
  z: number;
  active: boolean;
}

export interface SaleLogEntry {
  id: string;
  timeText: string;
  customerName: string;
  customerType: 'warga' | 'mahasiswa' | 'ojol' | 'vip';
  stallId: string;
  productId: string;
  productName: string;
  emoji: string;
  qty: number;
  unitPrice: number;
  totalRevenue: number;
  netProfit: number;
  wasConsigned: boolean;
}

export interface DailyReport {
  day: number;
  month: number;
  salesRevenue: number;
  dividendRevenue: number;
  wholesaleCost: number;
  upkeepCost: number;
  loanCost: number;
  netProfit: number;
  itemsSold: number;
  bills?: DailyBillsBreakdown;
}

export interface DecorTheme {
  id: string;
  name: string;
  cost: number;
  wallColor: string;
  trimColor: string;
  roofColor: string;
  accentColor: string;
}

export interface GameState {
  businessName: string;
  ownerTitle: string;
  level: number;
  xp: number;
  xpToNext: number;
  day: number;
  month: number;
  hour: number; // 6.0 to 18.0 (mobile cart) or 6.0 to 22.0 (late game)
  weather: WeatherType;

  // Map 1 Blueprint v1.1 — Morning Routine, Mobile Cart & Daily Traffic State
  mobileCartMode: boolean;
  workState: string;
  dailyTrafficState: 'SLOW' | 'MODERATE' | 'BUSY';
  consecutiveSlowDays: number;
  morningPrepDone: boolean;
  stamina: number;
  todayCustomersServed: number;
  todayCustomersMissed: number;

  // Continuous Organic Life-Stage Progression
  lifeStage: LifeStage;
  lifeTier: LifeTier;
  progressScore: number;
  netWorth: number;
  unlockedMilestones: string[];
  seenBeats: string[];

  /** @deprecated Transitional mirror of `lifeTier`; use `lifeStage` / `lifeTier`. */
  storyChapter: StoryChapter;
  propertyStage: PropertyStage;
  /** @deprecated Transitional compatibility flag (always true from Home + Warung start). */
  cartOwned: boolean;
  /** @deprecated Transitional mirror; use `seenBeats`. */
  seenChapters: number[];

  // Indonesian Micro-Business Economy & Active Serving
  cash: number;
  reputation: number; // 0 to 100
  comboCount: number;
  comboTimer: number;
  flashSaleTimer: number;
  flashSaleCooldown: number;
  viralBoostTimer: number;
  sessionPaused: boolean;
  totalActiveSeconds: number;

  sembakoIndex: number;
  gasChiliModifier: number;
  operationalCosts: OperationalCosts;
  kasbonLedger: KasbonEntry[];
  supplierTempo: SupplierTempoState;
  activePengamen: ActivePengamenState | null;

  floorsBuilt: 1 | 2 | 3;
  stalls: Record<string, StallState>;
  products: Record<string, ProductState>;
  activeOrders: ActiveCustomerOrder[];
  unlockedPlots: string[];
  plotBusinesses: Record<string, PlotBusinessState>;
  hiredPartners: string[];
  ownedFacilities: string[];

  market: Record<string, MarketAssetState>;
  loans: ActiveLoan[];
  claimedMissions: string[];
  events: ActiveDramaEvent[];
  salesLog: SaleLogEntry[];

  // Accumulators & Milestones
  todaySalesRevenue: number;
  todayDividendRevenue: number;
  todayWholesaleSpend: number;
  todayItemsSold: number;
  dailyRevenuePeak: number;
  totalSalesCount: number;
  totalRevenueAllTime: number;
  ojolServedCount: number;
  restockCount: number;
  resolvedEventsCount: number;
  missedCustomersCount: number;
  reports: DailyReport[];

  // Visual Customization
  decorThemeId: string;
  ownedThemes: string[];
  hasMascotCat: boolean;
  hasFairyLights: boolean;
  hasRoofNeon: boolean;
  decorCustomizedCount: number;

  // Settings
  soundEnabled: boolean;
  graphicsQuality: GraphicsQuality;
}

export interface WorldSaleBurst {
  stallId: string;
  orderId?: string;
  amount: number;
  label: string;
  emoji: string;
  isVip?: boolean;
}

export interface Interactive3DPick {
  kind: 'order' | 'stall' | 'plot' | 'ojol' | 'vip' | 'npc' | 'stage-upgrade' | 'drama' | 'pengamen';
  id: string;
  label: string;
  sublabel?: string;
}

export type AwayReason = 'tab_hidden' | 'offline' | 'closed';

export interface AwayReportPayload {
  durationMs: number;
  reason: AwayReason;
  cashBefore: number;
  cashAfter: number;
  returnedAt: number;
}
