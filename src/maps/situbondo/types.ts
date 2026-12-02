import type { GraphicsQuality } from '../../game/types';

export type SitubondoBuildingId =
  | 'B01'
  | 'B02'
  | 'B03'
  | 'B04'
  | 'B05'
  | 'B06'
  | 'B07'
  | 'B08'
  | 'B09'
  | 'B10'
  | 'B11'
  | 'B12'
  | 'B13'
  | 'B14'
  | 'B15'
  | 'B16'
  | 'B17'
  | 'B18'
  | 'B19'
  | 'B20'
  | 'B21'
  | 'B22';

export type SitubondoZoneId =
  | 'inti'
  | 'barat'
  | 'kanal'
  | 'selatan'
  | 'timur'
  | 'utara';

export type SitubondoTimePhase = 'pagi' | 'siang' | 'sore' | 'malam';

export type SitubondoChapter = 0 | 1 | 2 | 3 | 4;

export type SitubondoProjectId =
  | 'proj_promenade'
  | 'proj_bmx'
  | 'proj_kuliner_barat'
  | 'proj_kuliner_utara'
  | 'proj_stasiun_heritage'
  | 'proj_gazebo_stage'
  | 'proj_perpustakaan'
  | 'proj_pasar_malam';

export interface SitubondoBuildingDef {
  id: SitubondoBuildingId;
  name: string;
  shortName: string;
  emoji: string;
  zone: SitubondoZoneId;
  zoneLabel: string;
  roadRef: string;
  category: 'landmark' | 'ibadah' | 'pemerintahan' | 'heritage' | 'kuliner' | 'pendidikan' | 'komersial' | 'infrastruktur';
  position: [number, number, number];
  size: [number, number, number]; // W, D, H
  cameraOffset: [number, number, number];
  reaObservation: string;
  roleSummary: string;
  linkedProjectId?: SitubondoProjectId;
}

export interface SitubondoProjectDef {
  id: SitubondoProjectId;
  buildingId: SitubondoBuildingId;
  name: string;
  emoji: string;
  minChapter: SitubondoChapter;
  maxLevel: number;
  baseCost: number;
  costMultiplier: number;
  dailyIncomeBase: number;
  keramaianPerLevel: number;
  harmoniPerLevel: number;
  description: string;
  visualUpgrades: [string, string, string];
}

export interface SitubondoStoryLine {
  speaker: string;
  role: string;
  emoji: string;
  text: string;
}

export interface SitubondoChapterDef {
  chapter: SitubondoChapter;
  badge: string;
  title: string;
  subtitle: string;
  focusBuildingId: SitubondoBuildingId;
  objectiveSummary: string;
  dialogues: SitubondoStoryLine[];
}

export interface SitubondoPolicyChoice {
  label: string;
  hint: string;
  tone: 'good' | 'warn' | 'risk';
  kasDelta: number;
  keramaianDelta: number;
  harmoniDelta: number;
  resultText: string;
}

export interface SitubondoPolicyDef {
  id: string;
  buildingId: SitubondoBuildingId;
  minChapter: SitubondoChapter;
  title: string;
  sender: string;
  emoji: string;
  body: string;
  choices: SitubondoPolicyChoice[];
}

export interface ActiveSitubondoPolicy {
  uid: string;
  defId: string;
  buildingId: SitubondoBuildingId;
  title: string;
  sender: string;
  emoji: string;
  body: string;
  choices: SitubondoPolicyChoice[];
  dayCreated: number;
  resolved: boolean;
  resolutionText?: string;
}

export interface PanturaConvoyOffer {
  id: string;
  kind: 'bus_wisata' | 'rombongan_ziarah' | 'komunitas_bmx' | 'pemudik_pantura';
  label: string;
  emoji: string;
  routeLabel: string;
  rewardKas: number;
  rewardKeramaian: number;
  rewardHarmoni: number;
  timeLeft: number;
  maxTime: number;
}

export interface SitubondoPick {
  kind: 'building' | 'convoy';
  id: string;
  label: string;
  sublabel?: string;
}

export interface SitubondoState {
  day: number;
  hour: number; // 6.0 - 22.0
  kasKoperasi: number;
  keramaianPantura: number; // 0 - 100
  harmoniSantri: number; // 0 - 100
  storyChapter: SitubondoChapter;
  seenChapters: number[];
  projects: Record<SitubondoProjectId, number>; // 0 = belum direvitalisasi, 1..3 = level
  inspectedBuildings: SitubondoBuildingId[];
  convoysWelcomed: number;
  policiesResolved: number;
  festivalsHeld: number;
  festivalTimer: number; // seconds active
  festivalCooldown: number;
  activeConvoys: PanturaConvoyOffer[];
  policies: ActiveSitubondoPolicy[];
  totalRevenueAllTime: number;
  todayRevenue: number;
  soundEnabled: boolean;
  graphicsQuality: GraphicsQuality;
  sessionPaused: boolean;
}
