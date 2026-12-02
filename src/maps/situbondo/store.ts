import { sfx } from '../../game/audio';
import type { GraphicsQuality } from '../../game/types';
import { formatRp } from '../../ui/format';
import {
  getSitubondoTimePhase,
  SITUBONDO_BUILDINGS,
  SITUBONDO_POLICIES,
  SITUBONDO_PROJECTS,
  SITUBONDO_REAL_SECONDS_PER_HOUR,
} from './catalog';
import type {
  ActiveSitubondoPolicy,
  PanturaConvoyOffer,
  SitubondoBuildingId,
  SitubondoChapter,
  SitubondoProjectId,
  SitubondoState,
} from './types';

export const SITUBONDO_SAVE_KEY = 'juragan_situbondo_save_v1';

export interface SitubondoStoreCallbacks {
  onStateChange?: () => void;
  onFastTick?: () => void;
  onToast?: (msg: string, tone?: 'info' | 'good' | 'warn' | 'bad') => void;
  onChapterUnlocked?: (chapter: SitubondoChapter) => void;
  onWorldUpdated?: (buildingId?: SitubondoBuildingId) => void;
  onPolicySpawned?: (policy: ActiveSitubondoPolicy) => void;
}

function createInitialProjects(): Record<SitubondoProjectId, number> {
  return {
    proj_promenade: 0,
    proj_bmx: 0,
    proj_kuliner_barat: 0,
    proj_kuliner_utara: 0,
    proj_stasiun_heritage: 0,
    proj_gazebo_stage: 0,
    proj_perpustakaan: 0,
    proj_pasar_malam: 0,
  };
}

function createDefaultState(): SitubondoState {
  return {
    day: 1,
    hour: 8.5,
    kasKoperasi: 1_500_000,
    keramaianPantura: 28,
    harmoniSantri: 52,
    storyChapter: 0,
    seenChapters: [],
    projects: createInitialProjects(),
    inspectedBuildings: [],
    convoysWelcomed: 0,
    policiesResolved: 0,
    festivalsHeld: 0,
    festivalTimer: 0,
    festivalCooldown: 0,
    activeConvoys: [
      {
        id: 'convoy_init_1',
        kind: 'bus_wisata',
        label: 'Bus Wisata Banyuwangi–Surabaya',
        emoji: '🚌',
        routeLabel: 'Jl. Achmad Yani · Bundaran',
        rewardKas: 550_000,
        rewardKeramaian: 5,
        rewardHarmoni: 2,
        timeLeft: 42,
        maxTime: 42,
      },
    ],
    policies: [],
    totalRevenueAllTime: 0,
    todayRevenue: 0,
    soundEnabled: true,
    graphicsQuality: 'balanced',
    sessionPaused: false,
  };
}

function loadSavedState(): SitubondoState {
  try {
    const raw = localStorage.getItem(SITUBONDO_SAVE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw) as Partial<SitubondoState>;
    const def = createDefaultState();
    return {
      ...def,
      ...parsed,
      projects: { ...def.projects, ...(parsed.projects ?? {}) },
      inspectedBuildings: Array.isArray(parsed.inspectedBuildings) ? parsed.inspectedBuildings : [],
      seenChapters: Array.isArray(parsed.seenChapters) ? parsed.seenChapters : [],
      activeConvoys: Array.isArray(parsed.activeConvoys) ? parsed.activeConvoys : def.activeConvoys,
      policies: Array.isArray(parsed.policies) ? parsed.policies : [],
    };
  } catch {
    return createDefaultState();
  }
}

const CONVOY_TEMPLATES: Omit<PanturaConvoyOffer, 'id' | 'timeLeft' | 'maxTime'>[] = [
  {
    kind: 'bus_wisata',
    label: 'Bus Pariwisata Jalur Pantura',
    emoji: '🚌',
    routeLabel: 'Jl. Achmad Yani → Bundaran',
    rewardKas: 620_000,
    rewardKeramaian: 5,
    rewardHarmoni: 2,
  },
  {
    kind: 'rombongan_ziarah',
    label: 'Rombongan Ziarah Wali & Masjid',
    emoji: '🕌',
    routeLabel: 'Jl. KH. Wahid Hasyim · Al-Abror',
    rewardKas: 480_000,
    rewardKeramaian: 4,
    rewardHarmoni: 5,
  },
  {
    kind: 'komunitas_bmx',
    label: 'Rombongan Komunitas BMX Tapal Kuda',
    emoji: '🚲',
    routeLabel: 'Taman BMX · Rasio Kopi',
    rewardKas: 520_000,
    rewardKeramaian: 6,
    rewardHarmoni: 2,
  },
  {
    kind: 'pemudik_pantura',
    label: 'Konvoi Pemudik Kuliner Jl. Sucipto',
    emoji: '🚐',
    routeLabel: 'Depot Sari Asih · RM Padang',
    rewardKas: 760_000,
    rewardKeramaian: 5,
    rewardHarmoni: 1,
  },
];

/**
 * Distinct Civic-Tourism, Heritage Revitalization & Pantura Ecosystem Store for Map Alun-Alun Situbondo.
 * Completely independent from Distrik Kalibaru's WASM retail store.
 */
export class SitubondoStore {
  public state: SitubondoState;
  private cb: SitubondoStoreCallbacks = {};
  private convoySpawnTimer = 14;
  private policySpawnTimer = 24;
  private passiveIncomeAcc = 0;
  private saveTimer = 0;
  private uidCounter = 1;

  constructor() {
    this.state = loadSavedState();
    sfx.enabled = this.state.soundEnabled;
  }

  public setCallbacks(cb: SitubondoStoreCallbacks) {
    this.cb = cb;
  }

  public save() {
    try {
      localStorage.setItem(SITUBONDO_SAVE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore quota errors
    }
  }

  public resetGame() {
    try {
      localStorage.removeItem(SITUBONDO_SAVE_KEY);
    } catch {
      // Ignore
    }
    this.state = createDefaultState();
    this.convoySpawnTimer = 12;
    this.policySpawnTimer = 22;
    this.cb.onWorldUpdated?.();
    this.cb.onStateChange?.();
    this.save();
  }

  public getProjectCost(projectId: SitubondoProjectId): number {
    const def = SITUBONDO_PROJECTS.find((p) => p.id === projectId);
    if (!def) return 0;
    const lv = this.state.projects[projectId] ?? 0;
    return Math.round((def.baseCost * Math.pow(def.costMultiplier, lv)) / 50_000) * 50_000;
  }

  public getEstimatedDailyIncome(): number {
    const s = this.state;
    let base = 450_000; // Base Koperasi Alun-Alun retribusi
    for (const def of SITUBONDO_PROJECTS) {
      const lv = s.projects[def.id] ?? 0;
      if (lv > 0) base += def.dailyIncomeBase * lv;
    }
    const mult = 0.65 + (s.keramaianPantura / 100) * 0.75 + (s.harmoniSantri / 100) * 0.45;
    const festMult = s.festivalTimer > 0 ? 1.8 : 1.0;
    return Math.round(base * mult * festMult);
  }

  public getActiveProjectCount(): number {
    return Object.values(this.state.projects).filter((lv) => lv > 0).length;
  }

  public getUnresolvedPoliciesCount(): number {
    return this.state.policies.filter((p) => !p.resolved).length;
  }

  public inspectBuilding(buildingId: SitubondoBuildingId): boolean {
    const isNew = !this.state.inspectedBuildings.includes(buildingId);
    if (isNew) {
      this.state.inspectedBuildings.push(buildingId);
      this.state.kasKoperasi += 150_000;
      this.state.todayRevenue += 150_000;
      this.state.totalRevenueAllTime += 150_000;
      const b = SITUBONDO_BUILDINGS.find((x) => x.id === buildingId);
      sfx.coin();
      this.cb.onToast?.(
        `🔍 Audit Lapangan ${buildingId}: ${b?.shortName ?? buildingId} (+Rp 150rb dana riset kawasan!)`,
        'good',
      );
      this.checkChapterProgress();
      this.save();
      this.cb.onStateChange?.();
    }
    return isNew;
  }

  public welcomeConvoy(convoyId: string): boolean {
    const idx = this.state.activeConvoys.findIndex((c) => c.id === convoyId);
    if (idx === -1) return false;
    const offer = this.state.activeConvoys[idx];
    this.state.activeConvoys.splice(idx, 1);

    const festMult = this.state.festivalTimer > 0 ? 1.5 : 1.0;
    const phase = getSitubondoTimePhase(this.state.hour);
    const kasGain = Math.round(offer.rewardKas * phase.panturaFactor * festMult);

    this.state.kasKoperasi += kasGain;
    this.state.todayRevenue += kasGain;
    this.state.totalRevenueAllTime += kasGain;
    this.state.keramaianPantura = Math.min(100, Math.round(this.state.keramaianPantura + offer.rewardKeramaian));
    this.state.harmoniSantri = Math.min(100, Math.round(this.state.harmoniSantri + offer.rewardHarmoni));
    this.state.convoysWelcomed += 1;

    sfx.cashRegister();
    this.cb.onToast?.(
      `${offer.emoji} ${offer.label} singgah di Alun-Alun! +${formatRp(kasGain, true)} · Keramaian +${offer.rewardKeramaian}`,
      'good',
    );
    this.checkChapterProgress();
    this.save();
    this.cb.onStateChange?.();
    return true;
  }

  public upgradeProject(projectId: SitubondoProjectId): boolean {
    const def = SITUBONDO_PROJECTS.find((p) => p.id === projectId);
    if (!def) return false;
    const curLv = this.state.projects[projectId] ?? 0;
    if (curLv >= def.maxLevel) return false;
    if (this.state.storyChapter < def.minChapter) {
      sfx.error();
      this.cb.onToast?.(`Proyek ini terbuka mulai Bab ${def.minChapter}.`, 'warn');
      return false;
    }
    const cost = this.getProjectCost(projectId);
    if (this.state.kasKoperasi < cost) {
      sfx.error();
      this.cb.onToast?.(`Kas Koperasi belum cukup (butuh ${formatRp(cost, true)}).`, 'warn');
      return false;
    }

    this.state.kasKoperasi -= cost;
    const nextLv = curLv + 1;
    this.state.projects[projectId] = nextLv;
    this.state.keramaianPantura = Math.min(100, this.state.keramaianPantura + def.keramaianPerLevel);
    this.state.harmoniSantri = Math.min(100, this.state.harmoniSantri + def.harmoniPerLevel);

    sfx.build();
    const upgradeLabel = def.visualUpgrades[nextLv - 1] ?? `Level ${nextLv}`;
    this.cb.onToast?.(
      `🏗️ ${def.name} → Lv ${nextLv}! (${upgradeLabel} terpasang di ${def.buildingId})`,
      'good',
    );
    this.checkChapterProgress();
    this.cb.onWorldUpdated?.(def.buildingId);
    this.save();
    this.cb.onStateChange?.();
    return true;
  }

  public resolvePolicy(uid: string, choiceIndex: number): boolean {
    const pol = this.state.policies.find((p) => p.uid === uid);
    if (!pol || pol.resolved) return false;
    const choice = pol.choices[choiceIndex];
    if (!choice) return false;

    if (choice.kasDelta < 0 && this.state.kasKoperasi < Math.abs(choice.kasDelta)) {
      sfx.error();
      this.cb.onToast?.(`Kas belum cukup untuk opsi ini (butuh ${formatRp(Math.abs(choice.kasDelta), true)}).`, 'warn');
      return false;
    }

    this.state.kasKoperasi = Math.max(0, this.state.kasKoperasi + choice.kasDelta);
    this.state.keramaianPantura = Math.max(0, Math.min(100, this.state.keramaianPantura + choice.keramaianDelta));
    this.state.harmoniSantri = Math.max(0, Math.min(100, this.state.harmoniSantri + choice.harmoniDelta));
    pol.resolved = true;
    pol.resolutionText = choice.resultText;
    this.state.policiesResolved += 1;

    sfx.levelUp();
    this.cb.onToast?.(`${pol.emoji} ${choice.resultText}`, choice.tone === 'risk' ? 'warn' : 'good');
    this.checkChapterProgress();
    this.save();
    this.cb.onStateChange?.();
    return true;
  }

  public triggerFestival(): boolean {
    if (this.state.festivalTimer > 0) return false;
    if (this.state.festivalCooldown > 0) {
      this.cb.onToast?.(`Festival siap digelar lagi dalam ${Math.ceil(this.state.festivalCooldown)} dtk.`, 'info');
      return false;
    }
    const cost = 900_000;
    if (this.state.kasKoperasi < cost) {
      sfx.error();
      this.cb.onToast?.(`Biaya operasional Festival Kota Santri ${formatRp(cost, true)}.`, 'warn');
      return false;
    }
    this.state.kasKoperasi -= cost;
    this.state.festivalTimer = 45;
    this.state.festivalCooldown = 95;
    this.state.festivalsHeld += 1;
    this.state.keramaianPantura = Math.min(100, this.state.keramaianPantura + 10);
    this.state.harmoniSantri = Math.min(100, this.state.harmoniSantri + 8);
    // Jump clock gently toward vibrant evening if daytime? No, let user enjoy any time, lanterns glow bright!
    sfx.levelUp();
    this.cb.onToast?.('🏮 FESTIVAL KOTA SANTRI AKTIF! Lampion menyala, omzet koperasi & rombongan Pantura 1,8x!', 'good');
    this.checkChapterProgress();
    this.cb.onWorldUpdated?.('B04');
    this.save();
    this.cb.onStateChange?.();
    return true;
  }

  public markChapterSeen(chapter: SitubondoChapter) {
    if (!this.state.seenChapters.includes(chapter)) {
      this.state.seenChapters.push(chapter);
      this.save();
      this.cb.onStateChange?.();
    }
  }

  public toggleSound() {
    this.state.soundEnabled = !this.state.soundEnabled;
    sfx.enabled = this.state.soundEnabled;
    this.save();
    this.cb.onStateChange?.();
  }

  public setGraphicsQuality(q: GraphicsQuality) {
    this.state.graphicsQuality = q;
    this.save();
    this.cb.onStateChange?.();
  }

  public setPaused(paused: boolean) {
    this.state.sessionPaused = paused;
  }

  public getCurrentObjective(): { title: string; current: number; target: number; actionHint: string; focusBuildingId: SitubondoBuildingId } {
    const s = this.state;
    if (s.storyChapter === 0) {
      const done = (s.projects.proj_promenade > 0 ? 1 : 0) + Math.min(2, s.convoysWelcomed) + Math.min(3, s.inspectedBuildings.length);
      return {
        title: 'Sambut 2 Bus Pantura, Audit 3 Gedung & Tata Monumen Garuda',
        current: done,
        target: 6,
        actionHint: s.projects.proj_promenade === 0 ? 'Revitalisasi B01 Monumen Garuda' : 'Klik Bus Pantura / Gedung',
        focusBuildingId: 'B01',
      };
    }
    if (s.storyChapter === 1) {
      const done =
        (s.projects.proj_bmx > 0 ? 1 : 0) +
        (s.projects.proj_kuliner_barat > 0 ? 1 : 0) +
        (s.projects.proj_kuliner_utara > 0 ? 1 : 0);
      return {
        title: 'Hidupkan 2 Zona Sore (BMX / Rasio Kopi / Jl. Sucipto) & Keramaian 45',
        current: Math.min(2, done) + (s.keramaianPantura >= 45 ? 1 : 0),
        target: 3,
        actionHint: 'Buka Panel Revitalisasi',
        focusBuildingId: 'B02',
      };
    }
    if (s.storyChapter === 2) {
      const done =
        (s.projects.proj_stasiun_heritage > 0 ? 1 : 0) +
        Math.min(2, s.policiesResolved) +
        (s.harmoniSantri >= 65 ? 1 : 0);
      return {
        title: 'Restorasi Ex-Stasiun Kota, 2 Kebijakan & Harmoni Santri 65',
        current: done,
        target: 4,
        actionHint: s.projects.proj_stasiun_heritage === 0 ? 'Restorasi B18 Ex-Stasiun' : 'Selesaikan Kebijakan',
        focusBuildingId: 'B18',
      };
    }
    if (s.storyChapter === 3) {
      const done =
        (s.projects.proj_gazebo_stage > 0 ? 1 : 0) +
        (s.projects.proj_perpustakaan > 0 ? 1 : 0) +
        (s.keramaianPantura >= 72 ? 1 : 0) +
        (s.harmoniSantri >= 75 ? 1 : 0);
      return {
        title: 'Gazebo Upacara, Taman Baca Perpus, Keramaian 72 & Harmoni 75',
        current: done,
        target: 4,
        actionHint: 'Tinjau Poros Jl. Kartini & Pendopo',
        focusBuildingId: 'B14',
      };
    }
    const done =
      (s.projects.proj_pasar_malam > 0 ? 1 : 0) +
      (s.festivalsHeld > 0 ? 1 : 0) +
      (s.keramaianPantura >= 85 ? 1 : 0) +
      (s.harmoniSantri >= 85 ? 1 : 0);
    return {
      title: 'Pasar Malam Lampion, Gelar Festival Akbar, Keramaian & Harmoni 85',
      current: done,
      target: 4,
      actionHint: s.projects.proj_pasar_malam === 0 ? 'Bangun Pasar Malam B04' : 'Gelar Festival Kota Santri!',
      focusBuildingId: 'B04',
    };
  }

  private checkChapterProgress() {
    const s = this.state;
    const prev = s.storyChapter;
    if (
      s.storyChapter === 0 &&
      s.projects.proj_promenade >= 1 &&
      s.convoysWelcomed >= 2 &&
      s.inspectedBuildings.length >= 3
    ) {
      s.storyChapter = 1;
    } else if (
      s.storyChapter === 1 &&
      ((s.projects.proj_bmx > 0 ? 1 : 0) +
        (s.projects.proj_kuliner_barat > 0 ? 1 : 0) +
        (s.projects.proj_kuliner_utara > 0 ? 1 : 0) >=
        2) &&
      s.keramaianPantura >= 45
    ) {
      s.storyChapter = 2;
    } else if (
      s.storyChapter === 2 &&
      s.projects.proj_stasiun_heritage >= 1 &&
      s.policiesResolved >= 2 &&
      s.harmoniSantri >= 65
    ) {
      s.storyChapter = 3;
    } else if (
      s.storyChapter === 3 &&
      s.projects.proj_gazebo_stage >= 1 &&
      s.projects.proj_perpustakaan >= 1 &&
      s.keramaianPantura >= 72 &&
      s.harmoniSantri >= 75
    ) {
      s.storyChapter = 4;
    }

    if (s.storyChapter > prev) {
      sfx.levelUp();
      this.cb.onChapterUnlocked?.(s.storyChapter);
    }
  }

  private spawnConvoy() {
    if (this.state.activeConvoys.length >= 2) return;
    const tpl = CONVOY_TEMPLATES[Math.floor(Math.random() * CONVOY_TEMPLATES.length)];
    const offer: PanturaConvoyOffer = {
      ...tpl,
      id: `convoy_${Date.now()}_${this.uidCounter++}`,
      timeLeft: 38,
      maxTime: 38,
    };
    this.state.activeConvoys.push(offer);
    this.cb.onStateChange?.();
  }

  private spawnPolicyIfEligible() {
    if (this.getUnresolvedPoliciesCount() >= 2) return;
    const existingIds = new Set(this.state.policies.map((p) => p.defId));
    const eligible = SITUBONDO_POLICIES.filter(
      (p) => p.minChapter <= this.state.storyChapter && !existingIds.has(p.id),
    );
    if (eligible.length === 0) return;
    const def = eligible[0];
    const active: ActiveSitubondoPolicy = {
      uid: `pol_${Date.now()}_${this.uidCounter++}`,
      defId: def.id,
      buildingId: def.buildingId,
      title: def.title,
      sender: def.sender,
      emoji: def.emoji,
      body: def.body,
      choices: def.choices,
      dayCreated: this.state.day,
      resolved: false,
    };
    this.state.policies.unshift(active);
    sfx.alert();
    this.cb.onPolicySpawned?.(active);
    this.cb.onToast?.(`📜 Surat Baru dari ${def.sender}: ${def.title}`, 'info');
    this.cb.onStateChange?.();
  }

  public update(dt: number) {
    if (this.state.sessionPaused) return;
    const stepDt = Math.min(dt, 0.1);
    const s = this.state;

    // 1. Advance time of day (06:00 -> 22:00)
    const hoursDelta = stepDt / SITUBONDO_REAL_SECONDS_PER_HOUR;
    s.hour += hoursDelta;
    if (s.hour >= 22.0) {
      s.hour = 6.0;
      s.day += 1;
      const dailyBonus = Math.round(this.getEstimatedDailyIncome() * 0.25);
      s.kasKoperasi += dailyBonus;
      s.totalRevenueAllTime += dailyBonus;
      s.todayRevenue = dailyBonus;
      this.cb.onToast?.(`🌅 Hari ${s.day} di Alun-Alun Situbondo! Bagi hasil koperasi +${formatRp(dailyBonus, true)}`, 'good');
      this.save();
      this.cb.onStateChange?.();
    }

    // 2. Smooth passive koperasi trickle every second
    const incomePerSec = this.getEstimatedDailyIncome() / (16 * SITUBONDO_REAL_SECONDS_PER_HOUR);
    this.passiveIncomeAcc += incomePerSec * stepDt;
    if (this.passiveIncomeAcc >= 25_000) {
      const payout = Math.floor(this.passiveIncomeAcc / 5_000) * 5_000;
      this.passiveIncomeAcc -= payout;
      s.kasKoperasi += payout;
      s.todayRevenue += payout;
      s.totalRevenueAllTime += payout;
    }

    // 3. Festival & cooldown timers
    if (s.festivalTimer > 0) {
      s.festivalTimer = Math.max(0, s.festivalTimer - stepDt);
      if (s.festivalTimer === 0) {
        this.cb.onWorldUpdated?.('B04');
        this.cb.onToast?.('🏮 Sesi Festival Kota Santri usai dengan tertib & meriah!', 'info');
        this.cb.onStateChange?.();
      }
    }
    if (s.festivalCooldown > 0) {
      s.festivalCooldown = Math.max(0, s.festivalCooldown - stepDt);
    }

    // 4. Pantura Convoy countdown & spawning
    let convoyChanged = false;
    for (let i = s.activeConvoys.length - 1; i >= 0; i--) {
      s.activeConvoys[i].timeLeft -= stepDt;
      if (s.activeConvoys[i].timeLeft <= 0) {
        s.activeConvoys.splice(i, 1);
        convoyChanged = true;
      }
    }
    this.convoySpawnTimer -= stepDt;
    if (this.convoySpawnTimer <= 0) {
      this.convoySpawnTimer = s.festivalTimer > 0 ? 11 : 18;
      this.spawnConvoy();
    }

    // 5. Civic Policy Decision spawning
    this.policySpawnTimer -= stepDt;
    if (this.policySpawnTimer <= 0) {
      this.policySpawnTimer = 34;
      this.spawnPolicyIfEligible();
    }

    this.saveTimer += stepDt;
    if (this.saveTimer >= 12) {
      this.saveTimer = 0;
      this.save();
    }

    if (convoyChanged) {
      this.cb.onStateChange?.();
    } else {
      this.cb.onFastTick?.();
    }
  }
}
