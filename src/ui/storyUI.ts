import { sfx, type DialoguePersona } from '../game/audio';
import type { StoryMonologueEvent } from '../game/kalibaru/types';
import type { GameStore } from '../game/store';
import type { StoryChapter } from '../game/types';

export type LifeBeatId =
  | 'rumah_warung_awal'
  | 'warung_berkembang'
  | 'usaha_kawasan'
  | 'juragan_kalibaru'
  | 'first_bargain'
  | 'first_kasbon'
  | 'first_pengamen'
  | 'first_kavling';

export interface LifeStoryLine {
  speaker: string;
  role: string;
  emoji: string;
  persona: DialoguePersona;
  text: string;
}

export interface LifeStoryBeatDef {
  id: LifeBeatId;
  badge: string;
  cameraFocus: 'gerobak' | 'warung' | 'ruko' | 'menara' | 'kavling' | 'distrik';
  aliases: string[];
  lines: LifeStoryLine[];
}

export interface StoryCameraTarget {
  focusChapter(focus: 'gerobak' | 'warung' | 'ruko' | 'menara' | 'kavling' | 'distrik'): void;
}

export const LIFE_STORY_BEATS: Record<LifeBeatId, LifeStoryBeatDef> = {
  rumah_warung_awal: {
    id: 'rumah_warung_awal',
    badge: 'Awal Gerobak Kalibaru',
    cameraFocus: 'gerobak',
    aliases: ['stage_0'],
    lines: [
      {
        speaker: 'Juragan Muda',
        role: 'Perintis Kalibaru',
        emoji: '🌅',
        persona: 'player',
        text: 'Pagi di Distrik Kalibaru. Gerobak sederhana sudah terparkir di halaman—waktunya siapkan bahan di meja dapur lalu mulai dorong keliling gang!',
      },
      {
        speaker: 'Pak Harjo',
        role: 'Tetangga Depan Gang',
        emoji: '👴',
        persona: 'npc',
        text: 'Semangat Nak! Dorong gerobakmu pelan-pelan masuk Kompleks Perumahan A & B, bunyikan penanda [Space] supaya warga di teras atau yang lagi nonton TV pada dengar!',
      },
      {
        speaker: 'Juragan Muda',
        role: 'Perintis Kalibaru',
        emoji: '🛒',
        persona: 'player',
        text: 'Siap Pak Harjo! Pelan-pelan yang penting warga kenal dulu. Sore nanti pulang parkir gerobak dan istirahat untuk besok.',
      },
    ],
  },
  warung_berkembang: {
    id: 'warung_berkembang',
    badge: 'Warung Berkembang',
    cameraFocus: 'warung',
    aliases: ['stage_1'],
    lines: [
      {
        speaker: 'Bu Sari',
        role: 'Ketua RT Kalibaru',
        emoji: '👩‍💼',
        persona: 'npc',
        text: 'Wah, warung samping rumahmu makin rapi dan ramai! Mahasiswa kos, warga, sampai driver ojol sekarang mampir tiap hari.',
      },
      {
        speaker: 'Juragan Muda',
        role: 'Pemilik Warung Berkembang',
        emoji: '🧑',
        persona: 'player',
        text: 'Terima kasih Bu RT! Pelan-pelan stok ditambah, pengamen jalanan juga disambut hangat supaya suasana warung tetap akrab.',
      },
      {
        speaker: 'Bu Sari',
        role: 'Ketua RT Kalibaru',
        emoji: '👩‍💼',
        persona: 'npc',
        text: 'Kalau kas sudah cukup, kamu bisa mulai membuka kavling angkringan atau parkir resmi di sisi jalan Kalibaru!',
      },
    ],
  },
  usaha_kawasan: {
    id: 'usaha_kawasan',
    badge: 'Usaha Kawasan',
    cameraFocus: 'ruko',
    aliases: ['stage_2', 'stage_3'],
    lines: [
      {
        speaker: 'Bang Jali',
        role: 'Kepala Kru Kuliner',
        emoji: '🧔',
        persona: 'npc',
        text: 'Bos, antrean makin padat! Sekarang kita bukan cuma jaga warung samping rumah, tapi juga mengelola kru dan unit usaha di kawasan.',
      },
      {
        speaker: 'Mbak Rara',
        role: 'Penggerak Ekonomi Lokal',
        emoji: '👧',
        persona: 'npc',
        text: 'Setiap kavling punya stok, harga, kru, dan cerita warganya sendiri—dari pujasera akustik sampai toko kelontong modern!',
      },
      {
        speaker: 'Juragan Muda',
        role: 'Pengusaha Kawasan',
        emoji: '🧑',
        persona: 'player',
        text: 'Mantap! Kita jaga kualitas layanan, tempo pemasok, dan pembukuan biar seluruh usaha tetap sehat.',
      },
    ],
  },
  juragan_kalibaru: {
    id: 'juragan_kalibaru',
    badge: 'Juragan Kalibaru',
    cameraFocus: 'distrik',
    aliases: ['stage_4', 'stage_5'],
    lines: [
      {
        speaker: 'Pak Harjo',
        role: 'Sesepuh Kalibaru',
        emoji: '👴',
        persona: 'npc',
        text: 'Luar biasa! Dari rumah sederhana dan warung kecil di samping pagar, sekarang usaha rakyatmu menghidupkan seluruh Distrik Kalibaru.',
      },
      {
        speaker: 'Bu Sari',
        role: 'Ketua RT Kalibaru',
        emoji: '👩‍💼',
        persona: 'npc',
        text: 'Kavling demi kavling aktif melayani warga, membuka lapangan kerja, dan menjadi kebanggaan satu kecamatan.',
      },
      {
        speaker: 'Juragan Muda',
        role: 'Juragan Kalibaru',
        emoji: '👑',
        persona: 'player',
        text: 'Semua berawal dari satu cangkir kopi di teras rumah. Ayo terus jaga amanah dan kerukunan bersama warga!',
      },
    ],
  },
  first_bargain: {
    id: 'first_bargain',
    badge: 'Tawar-Menawar',
    cameraFocus: 'warung',
    aliases: [],
    lines: [
      {
        speaker: 'Bu Sari',
        role: 'Tetangga Kalibaru',
        emoji: '👩‍💼',
        persona: 'customer',
        text: 'Namanya belanja di warung tetangga, pasti ada yang menawar harga. Bisa diterima, ditawar tengah, atau tolak dengan sopan.',
      },
      {
        speaker: 'Juragan Muda',
        role: 'Pemilik Warung',
        emoji: '🧑',
        persona: 'player',
        text: 'Siap, yang penting margin tetap aman dan pelanggan pulang dengan senyum.',
      },
    ],
  },
  first_kasbon: {
    id: 'first_kasbon',
    badge: 'Buku Kasbon',
    cameraFocus: 'warung',
    aliases: [],
    lines: [
      {
        speaker: 'Pak Harjo',
        role: 'Tetangga Depan Gang',
        emoji: '👴',
        persona: 'npc',
        text: 'Tetangga kadang butuh kasbon sebelum gajian. Catat rapi di buku kasbon supaya modal warung tetap terkendali.',
      },
      {
        speaker: 'Juragan Muda',
        role: 'Pemilik Warung',
        emoji: '🧑',
        persona: 'player',
        text: 'Baik Pak Harjo, nanti saya tagih baik-baik saat jatuh tempo.',
      },
    ],
  },
  first_pengamen: {
    id: 'first_pengamen',
    badge: 'Pengamen Jalanan',
    cameraFocus: 'gerobak',
    aliases: [],
    lines: [
      {
        speaker: 'Mas Udin',
        role: 'Pengamen Akustik',
        emoji: '🎸',
        persona: 'pengamen',
        text: 'Permisi Juragan, numpang nyanyi lagu kampung sebentar di depan warung biar pembeli makin betah jajan!',
      },
      {
        speaker: 'Juragan Muda',
        role: 'Pemilik Warung',
        emoji: '🧑',
        persona: 'player',
        text: 'Silakan Bang, kalau rezeki lagi lancar pasti disisihkan uang receh buat apresiasi.',
      },
    ],
  },
  first_kavling: {
    id: 'first_kavling',
    badge: 'Kavling Aktif',
    cameraFocus: 'kavling',
    aliases: [],
    lines: [
      {
        speaker: 'Mbak Rara',
        role: 'Penggerak Ekonomi Lokal',
        emoji: '👧',
        persona: 'npc',
        text: 'Selamat! Kavling pertamamu resmi beroperasi. Isi stok, atur harga jual, dan rekrut kru agar usahanya terus berputar.',
      },
      {
        speaker: 'Juragan Muda',
        role: 'Pengusaha Kalibaru',
        emoji: '🧑',
        persona: 'player',
        text: 'Ayo kita kembangkan pelan-pelan bersama warga sekitar!',
      },
    ],
  },
};

const LEGACY_CHAPTER_TO_BEAT: Record<StoryChapter, LifeBeatId> = {
  0: 'rumah_warung_awal',
  1: 'warung_berkembang',
  2: 'usaha_kawasan',
  3: 'usaha_kawasan',
  4: 'juragan_kalibaru',
  5: 'juragan_kalibaru',
};

/**
 * Interactive Continuous Life-Story Dialogue Director.
 * Guides the player from Rumah & Warung Samping Rumah to Juragan Kalibaru
 * with natural Indonesian dialogue lines and synchronized sound effects.
 */
export class StoryUIController {
  private store: GameStore;
  private sceneTarget: StoryCameraTarget | null;

  private overlayEl: HTMLDivElement | null = null;
  private avatarEl: HTMLElement | null = null;
  private badgeEl: HTMLElement | null = null;
  private speakerEl: HTMLElement | null = null;
  private roleEl: HTMLElement | null = null;
  private textEl: HTMLElement | null = null;
  private stepEl: HTMLElement | null = null;
  private nextBtn: HTMLButtonElement | null = null;
  private skipBtn: HTMLButtonElement | null = null;

  private activeBeat: LifeStoryBeatDef | null = null;
  private activeLegacyChapter: StoryChapter | null = null;
  private activeCtaLabel: string | null = null;
  private activeOnConfirm: (() => void) | null = null;
  private lineIndex = 0;

  constructor(store: GameStore, sceneTarget?: StoryCameraTarget | null) {
    this.store = store;
    this.sceneTarget = sceneTarget ?? null;

    if (typeof document !== 'undefined') {
      this.overlayEl = document.getElementById('cutscene-overlay') as HTMLDivElement | null;
      this.avatarEl = document.getElementById('cutscene-avatar');
      this.badgeEl = document.getElementById('cutscene-badge');
      this.speakerEl = document.getElementById('cutscene-speaker');
      this.roleEl = document.getElementById('cutscene-role');
      this.textEl = document.getElementById('cutscene-text');
      this.stepEl = document.getElementById('cutscene-step');
      this.nextBtn = document.getElementById('btn-cutscene-next') as HTMLButtonElement | null;
      this.skipBtn = document.getElementById('btn-cutscene-skip') as HTMLButtonElement | null;

      this.nextBtn?.addEventListener('click', () => this.advance());
      this.skipBtn?.addEventListener('click', () => this.finish());
    }
  }

  public isOpen(): boolean {
    return this.activeBeat !== null;
  }

  public hasSeenBeat(beatId: string): boolean {
    const seen = this.store.state.seenBeats ?? [];
    if (seen.includes(beatId)) return true;
    const def = LIFE_STORY_BEATS[beatId as LifeBeatId];
    if (!def) return false;
    return def.aliases.some((alias) => seen.includes(alias));
  }

  /**
   * Plays a grounded single-beat or multi-line Blueprint Map 1 v1.1 monologue
   * without hijacking the player's TPP camera.
   */
  public playMonologue(
    event: StoryMonologueEvent,
    opts?: { ctaLabel?: string; onConfirm?: () => void },
  ): void {
    const def: LifeStoryBeatDef = {
      id: 'rumah_warung_awal',
      badge: event.badge,
      cameraFocus: 'gerobak',
      aliases: [],
      lines: [
        {
          speaker: event.speaker,
          role: event.role,
          emoji: event.emoji,
          persona: event.speaker === 'Juragan Muda' ? 'player' : 'narrator',
          text: event.text,
        },
      ],
    };
    this.activeLegacyChapter = null;
    this.activeBeat = def;
    this.activeCtaLabel = opts?.ctaLabel ?? null;
    this.activeOnConfirm = opts?.onConfirm ?? null;
    this.lineIndex = 0;
    this.renderLine();
    if (this.overlayEl) {
      this.overlayEl.hidden = false;
    }
    if (typeof document !== 'undefined') {
      document.querySelector('.scene-shell')?.classList.add('is-cutscene-open');
    }
  }

  public playBeat(beatId: LifeBeatId | string, force = false): boolean {
    const def = LIFE_STORY_BEATS[beatId as LifeBeatId];
    if (!def || def.lines.length === 0) return false;
    if (!force && this.hasSeenBeat(def.id)) return false;

    this.activeLegacyChapter = null;
    this.activeBeat = def;
    this.activeCtaLabel = null;
    this.activeOnConfirm = null;
    this.lineIndex = 0;
    try {
      this.sceneTarget?.focusChapter(def.cameraFocus);
    } catch {
      // Ignore camera focus issues in non-visual test harnesses
    }
    this.renderLine();
    if (this.overlayEl) {
      this.overlayEl.hidden = false;
    }
    if (typeof document !== 'undefined') {
      document.querySelector('.scene-shell')?.classList.add('is-cutscene-open');
    }
    return true;
  }

  /** @deprecated Use `playBeat(beatId, force)` instead. */
  public playChapter(chapter: StoryChapter, force = false): void {
    const beatId = LEGACY_CHAPTER_TO_BEAT[chapter] ?? 'rumah_warung_awal';
    const seenChapters = this.store.state.seenChapters ?? [];
    if (!force && (seenChapters.includes(chapter) || this.hasSeenBeat(beatId))) {
      return;
    }
    const opened = this.playBeat(beatId, true);
    this.activeLegacyChapter = opened ? chapter : null;
  }

  public advance(): void {
    sfx.click();
    if (!this.activeBeat) return;
    this.lineIndex += 1;
    if (this.lineIndex >= this.activeBeat.lines.length) {
      const onConfirm = this.activeOnConfirm;
      this.finish();
      onConfirm?.();
    } else {
      this.renderLine();
    }
  }

  public finish(): void {
    sfx.click();
    if (this.activeBeat) {
      this.store.markBeatSeen(this.activeBeat.id);
      if (this.activeLegacyChapter !== null) {
        this.store.markChapterSeen(this.activeLegacyChapter);
      }
    }
    this.activeBeat = null;
    this.activeLegacyChapter = null;
    this.activeCtaLabel = null;
    this.activeOnConfirm = null;
    if (this.overlayEl) {
      this.overlayEl.hidden = true;
    }
    if (typeof document !== 'undefined') {
      document.querySelector('.scene-shell')?.classList.remove('is-cutscene-open');
    }
  }

  private renderLine(): void {
    if (!this.activeBeat) return;
    const line = this.activeBeat.lines[this.lineIndex];
    if (!line) {
      this.finish();
      return;
    }

    if (this.avatarEl) this.avatarEl.textContent = line.emoji;
    if (this.badgeEl) this.badgeEl.textContent = this.activeBeat.badge;
    if (this.speakerEl) this.speakerEl.textContent = line.speaker;
    if (this.roleEl) {
      this.roleEl.textContent = line.role;
      this.roleEl.hidden = !line.role;
    }
    if (this.textEl) this.textEl.textContent = line.text;
    if (this.stepEl) {
      const multi = this.activeBeat.lines.length > 1;
      this.stepEl.hidden = !multi;
      if (multi) {
        this.stepEl.textContent = `${this.lineIndex + 1} / ${this.activeBeat.lines.length}`;
      }
    }
    if (this.nextBtn) {
      const isLast = this.lineIndex >= this.activeBeat.lines.length - 1;
      this.nextBtn.textContent = isLast ? (this.activeCtaLabel ?? 'Lanjut · Siap! 🚀') : 'Lanjut ▸';
    }

    if (this.store.state.soundEnabled) {
      sfx.playDialoguePop(line.persona);
    }
  }
}
