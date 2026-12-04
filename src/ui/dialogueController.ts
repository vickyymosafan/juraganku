import { sfx } from '../game/audio';
import type { GameStore } from '../game/store';
import type {
  ActiveCustomerOrder,
  ActivePengamenState,
  GameState,
  KasbonEntry,
  LandPlotDef,
  LifeStage,
  PlotBusinessState,
} from '../game/types';
import { voiceEngine, type VoicePersona } from '../game/voice';
import { formatRp } from './format';

export type CustomerReactionKind =
  | 'happy'
  | 'annoyed'
  | 'kasbon'
  | 'bargain_win'
  | 'bargain_fail'
  | 'pengamen';

export interface DialogueChoice {
  id: string;
  label: string;
  hint?: string;
  tone?: 'emerald' | 'amber' | 'rose' | 'neutral';
  onSelect: () => void;
}

export interface DialogueSession {
  id: string;
  kind: 'order' | 'bargain' | 'kasbon' | 'pengamen' | 'npc' | 'plot' | 'reaction';
  speaker: string;
  role: string;
  emoji: string;
  badge: string;
  text: string;
  voicePersona: VoicePersona;
  choices: DialogueChoice[];
}

export interface AmbientChatterLine {
  id: string;
  speakerA: string;
  speakerB: string;
  textA: string;
  textB: string;
  topic: 'harga' | 'ojol' | 'arisan' | 'cuaca' | 'warung';
}

interface PengamenSongCopy {
  verse: string;
  tipSmallReply: string;
  tipGenerousReply: string;
  declineReply: string;
}

const PENGAMEN_SONGS: Record<string, PengamenSongCopy> = {
  'Kopi Dangdut Kalibaru': {
    verse: '🎶 Kala kupandang kerlip kopi pagi, warung tetangga bikin hati berseri... Selamat pagi Juragan!',
    tipSmallReply: 'Matur nuwun Juragan! Recehnya berkah, semoga warungnya makin rame dan laris manis!',
    tipGenerousReply: 'Wah saweran mantap! Doa terbaik biar rezeki Juragan mengalir deras sampai tujuh turunan!',
    declineReply: 'Siap Juragan, nggak apa-apa. Saya geser dulu ya, semangat jualannya!',
  },
  'Senandung Sore Kampung': {
    verse: '🎶 Angin sore lewat gang Kalibaru, mampir jajan gorengan anget dulu... Permisi Bang, numpang ngamen!',
    tipSmallReply: 'Makasih banyak ya Kak! Semoga sore ini pembelinya nggak putus-putus!',
    tipGenerousReply: 'Asyik, dapet bonus gede nih! Lagu spesial buat warung paling ramah sekecamatan!',
    declineReply: 'Oke Kak, santai aja! Lain kali saya mampir lagi pas lagi rame ya.',
  },
  'Kisah Pedagang Kaki Lima': {
    verse: '🎶 Dari subuh menata meja dagangan, senyum ramah jadi kunci pelanggan... Semangat terus Juragan!',
    tipSmallReply: 'Terima kasih banyak Bos! Sesama pejuang jalanan harus saling dukung!',
    tipGenerousReply: 'Luar biasa Bos! Semoga usahanya cepet berkembang sampai punya banyak kavling!',
    declineReply: 'Aman Bos, tetap semangat! Semoga dagangannya habis bersih hari ini.',
  },
  'Rindu Jalanan Nusantara': {
    verse: '🎶 Langkah kaki menyusuri tepi kali, singgah sebentar minum es teh manis sekali... Permisi Juragan!',
    tipSmallReply: 'Hatur nuhun Teh/Kang! Semoga usahanya berkah dan pelanggan betah mampir!',
    tipGenerousReply: 'Alhamdulillah, rezeki anak jalanan! Makin sukses terus warung Kalibaru!',
    declineReply: 'Baik Juragan, terima kasih sudah menyimak. Permisi lanjut jalan dulu ya!',
  },
};

const DEFAULT_PENGAMEN_COPY: PengamenSongCopy = {
  verse: '🎶 Pagi cerah di Kalibaru, minum kopi sambil sapa tetangga baru... Permisi Juragan, numpang nyanyi sebentar!',
  tipSmallReply: 'Terima kasih banyak Juragan! Semoga warungnya makin laris hari ini!',
  tipGenerousReply: 'Wah luar biasa! Terima kasih sawerannya, semoga rezeki Juragan melimpah!',
  declineReply: 'Siap Juragan, terima kasih. Saya izin lanjut jalan dulu ya!',
};

interface NpcProfile {
  speaker: string;
  role: string;
  emoji: string;
  voicePersona: VoicePersona;
  greetingsByStage: Record<LifeStage, string>;
  marketComment: (state?: GameState) => string;
  communityComment: string;
}

const NPC_PROFILES: Record<string, NpcProfile> = {
  pak_harjo: {
    speaker: 'Pak Harjo',
    role: 'Tetangga & Sesepuh Gang',
    emoji: '👴',
    voicePersona: 'npc',
    greetingsByStage: {
      rumah_warung_awal: 'Pagi Nak! Warung samping rumahmu kelihatan rapi nih. Kopi tubruknya sudah seduh?',
      warung_berkembang: 'Wah makin ramai saja teras warungmu! Tetangga sebelah pada senang belanja dekat rumah.',
      usaha_kawasan: 'Sekarang usaha kawasanmu jadi pusat aktivitas warga Kalibaru. Hebat, Nak!',
      juragan_kalibaru: 'Alhamdulillah, dari warung kecil samping rumah sekarang jadi tulang punggung ekonomi Kalibaru!',
    },
    marketComment: (s) =>
      s && s.sembakoIndex > 1.06
        ? 'Harga sembako di pasar induk lagi naik tipis, pintar-pintar atur kulakan dan tempo pemasok ya!'
        : 'Pasokan pasar pagi lagi stabil nih, pas banget buat tambah stok kopi dan gorengan.',
    communityComment: 'Jangan lupa jaga silaturahmi sama tetangga dan catat kasbon dengan tertib biar sama-sama enak.',
  },
  bu_rt: {
    speaker: 'Bu Sari',
    role: 'Ketua RT Kalibaru',
    emoji: '👩‍💼',
    voicePersona: 'npc',
    greetingsByStage: {
      rumah_warung_awal: 'Selamat pagi Mas/Mbak! Bagus nih buka warung di samping rumah, warga jadi gampang cari kebutuhan.',
      warung_berkembang: 'Ibu-ibu arisan tadi muji warungmu lho! Bersih, ramah, dan harganya bersahabat.',
      usaha_kawasan: 'Usahamu makin tertata! Warga juga terbantu karena trotoar dan parkir tetap tertib.',
      juragan_kalibaru: 'Nama usahamu sekarang jadi contoh UMKM percontohan di tingkat kecamatan lho!',
    },
    marketComment: (s) =>
      s && s.gasChiliModifier > 1.08
        ? 'Ibu-ibu di grup WA lagi heboh soal harga cabai rawit dan gas melon 3 kg yang naik!'
        : 'Minggu pagi besok ada kerja bakti RT, lumayan kalau warung siapin minuman dingin dan gorengan.',
    communityComment: 'Kalau ada pengamen atau warga butuh bantuan, hadapi dengan ramah ya—reputasi baik itu aset paling mahal.',
  },
  bang_jali: {
    speaker: 'Bang Jali',
    role: 'Peracik Kopi & Kuliner',
    emoji: '🧔',
    voicePersona: 'npc',
    greetingsByStage: {
      rumah_warung_awal: 'Pagi Bos! Kapan-kapan kalau antrean mulai panjang, ajak saya bantu racik kopi dan mie ya!',
      warung_berkembang: 'Kompor sudah siap ngebul terus Bos! Jangan sampai kehabisan stok pas jam makan siang.',
      usaha_kawasan: 'Kru dapur sudah kompak Bos! Pesanan masuk beruntun langsung beres cepat.',
      juragan_kalibaru: 'Semua lapak kuliner dari teras rumah sampai pujasera nyala terus hari ini, Bos!',
    },
    marketComment: () => 'Stok mie rebus sama tahu isi paling cepat habis pas mendung atau hujan turun!',
    communityComment: 'Pembeli paling senang kalau disapa duluan dan pesanannya cepat diantar hangat.',
  },
  mbak_rara: {
    speaker: 'Mbak Rara',
    role: 'Penggerak Ekonomi & Konten Lokal',
    emoji: '👧',
    voicePersona: 'npc',
    greetingsByStage: {
      rumah_warung_awal: 'Halo Kak! Keren banget merintis usaha dari rumah sendiri. Pelanggan kampus pasti suka nih!',
      warung_berkembang: 'Vibe warung rumahanmu lagi hits di kalangan mahasiswa dan driver ojol lho!',
      usaha_kawasan: 'Setiap kavling baru yang kamu buka bikin kawasan Kalibaru makin hidup dan ramai pengunjung!',
      juragan_kalibaru: 'Kisahmu dari nol sampai jadi juragan kawasan beneran menginspirasi warga muda Kalibaru!',
    },
    marketComment: () => 'Kalau harga jual pas dan reputasi tinggi, pelanggan nggak ragu bawa teman-temannya mampir!',
    communityComment: 'Sisihkan sebagian laba ke tabungan emas atau koperasi warga biar modal usaha makin kokoh.',
  },
  bang_tigor: {
    speaker: 'Bang Tigor',
    role: 'Penjaga Pengkolan Jalan',
    emoji: '🕶️',
    voicePersona: 'npc',
    greetingsByStage: {
      rumah_warung_awal: 'Siang Bos! Jalanan depan lagi ramai motor lewat, hati-hati kalau nyeberang!',
      warung_berkembang: 'Makin banyak motor parkir beli kopi nih Bos. Asal rapi, semua aman terkendali.',
      usaha_kawasan: 'Sekarang saya bantu atur arus parkir depan kavling biar nggak macet, Bos!',
      juragan_kalibaru: 'Kawasan tertib dan ramai terus nih Bos! Warga semua ikut senang.',
    },
    marketComment: () => 'Jam pulang kerja biasanya ojol sama pekerja proyek banyak cari es teh dan gorengan.',
    communityComment: 'Kalau jalan lagi padat, kendaraan suka bunyiin klakson—pastikan trotoar depan warung lega ya.',
  },
};

const CUSTOMER_GREETINGS: Record<ActiveCustomerOrder['customerType'], string[]> = {
  warga: [
    'Permisi Mas/Mbak, mampir beli {qty}x {product} buat di rumah ya.',
    'Pagi! Kebetulan lewat depan rumah, saya pesan {qty}x {product} dong.',
  ],
  mahasiswa: [
    'Halo Kak, mau pesan {qty}x {product} dong, lagi kejar jam kuliah nih!',
    'Kak, ada {product} kan? Saya ambil {qty} porsi buat bareng teman kos.',
  ],
  ojol: [
    'Permisi Juragan, ada orderan masuk nih—minta {qty}x {product} cepat ya!',
    'Siang Mas, sekalian istirahat narik mau pesan {qty}x {product} dulu.',
  ],
  vip: [
    'Selamat siang! Saya dengar warung ini terkenal enak, saya pesan {qty}x {product}.',
    'Halo Juragan, tolong siapkan {qty}x {product} yang paling mantap ya!',
  ],
};

const MAX_WORLD_CHATTER_BUBBLES = 2;
const CHATTER_LIFETIME_MS = 4200;
const AMBIENT_INTERVAL_SEC = 9.5;

const TONE_CLASS_MAP: Record<NonNullable<DialogueChoice['tone']>, string> = {
  emerald: 'border-emerald-700 bg-emerald-600 text-white hover:bg-emerald-700',
  amber: 'border-amber-600 bg-amber-100 text-amber-950 hover:bg-amber-200',
  rose: 'border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100',
  neutral: 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100',
};

/**
 * Natural Indonesian Human Dialogue & Street Chatter Controller.
 * Manages interactive customer orders, tawar-menawar bargaining, kasbon ledger
 * conversations, pengamen interactions, neighbor dialogues, and ambient NPC-to-NPC chatter.
 */
export class DialogueController {
  private activeSession: DialogueSession | null = null;
  private overlayEl: HTMLElement | null = null;
  private ambientTimerSec = 0;
  private ambientIndex = 0;
  private autoLoopId: ReturnType<typeof setInterval> | null = null;
  private bubbleTimers = new Set<ReturnType<typeof setTimeout>>();

  public isOpen(): boolean {
    return this.activeSession !== null;
  }

  public getActiveSession(): DialogueSession | null {
    return this.activeSession;
  }

  public close(stopVoice = true): void {
    this.activeSession = null;
    if (this.overlayEl) {
      this.overlayEl.hidden = true;
      this.overlayEl.innerHTML = '';
    }
    if (stopVoice) {
      voiceEngine.stop();
    }
  }

  public dispose(): void {
    this.stopAmbientLoop();
    for (const tid of this.bubbleTimers) {
      clearTimeout(tid);
    }
    this.bubbleTimers.clear();
    this.close(true);
  }

  public openOrderDialogue(store: GameStore, order: ActiveCustomerOrder): DialogueSession {
    if (order.status === 'bargaining') {
      return this.openBargainSession(store, order);
    }

    const templates = CUSTOMER_GREETINGS[order.customerType] ?? CUSTOMER_GREETINGS.warga;
    const rawTemplate = templates[order.slotIndex % templates.length];
    const greeting = rawTemplate
      .replace('{qty}', String(order.qty))
      .replace('{product}', order.productName);
    const lowPatience =
      order.maxPatience > 0 && order.patienceLeft / order.maxPatience < 0.35;
    const text = lowPatience
      ? `${greeting} Agak buru-buru nih, antreannya bisa diduluin nggak ya?`
      : greeting;

    const totalPrice = order.unitPrice * order.qty;
    const session: DialogueSession = {
      id: `order:${order.id}`,
      kind: 'order',
      speaker: order.customerName,
      role: this.describeCustomerRole(order.customerType),
      emoji: order.emoji,
      badge: 'Pesanan Warung',
      text,
      voicePersona: 'customer',
      choices: [
        {
          id: 'serve',
          label: `Layani Sekarang (${formatRp(totalPrice)})`,
          tone: 'emerald',
          onSelect: () => {
            const ok = store.serveOrder(order.id);
            if (ok) {
              if (store.state.soundEnabled) sfx.playCooking();
              this.showCustomerReaction('happy', order.customerName, order.productName);
              this.close(false);
            } else {
              if (store.state.soundEnabled) sfx.error();
              this.updateText(
                'Stok barangnya lagi kosong nih! Cek menu Kasir atau kulakan di Grosir dulu ya.',
                'player',
              );
            }
          },
        },
        {
          id: 'kasbon',
          label: 'Boleh Kasbon Dulu',
          tone: 'amber',
          onSelect: () => {
            const ok = store.approveKasbon(order.id);
            if (ok) {
              if (store.state.soundEnabled) sfx.playKasbonNote();
              this.showCustomerReaction('kasbon', order.customerName, order.productName);
              this.close(false);
            } else {
              if (store.state.soundEnabled) sfx.error();
              this.updateText(
                'Maaf, kasbon belum bisa dicatat (cek batas buku kasbon atau stok warung).',
                'player',
              );
            }
          },
        },
        {
          id: 'greet',
          label: 'Sapa Ramah & Tutup',
          tone: 'neutral',
          onSelect: () => {
            if (store.state.soundEnabled) {
              voiceEngine.speakIndonesian(
                `Siap ${order.customerName}, tunggu sebentar ya pesanannya segera dibuat!`,
                'player',
                { interrupt: true },
              );
            }
            this.close(false);
          },
        },
      ],
    };

    return this.presentSession(session, store.state.soundEnabled);
  }

  private openBargainSession(store: GameStore, order: ActiveCustomerOrder): DialogueSession {
    const line =
      order.bargainLine && order.bargainLine.trim().length > 0
        ? order.bargainLine
        : `Mas/Mbak, ${order.productName}-nya boleh tawar ${formatRp(order.offeredPrice)} ya? Langganan nih!`;

    const session: DialogueSession = {
      id: `bargain:${order.id}`,
      kind: 'bargain',
      speaker: order.customerName,
      role: `${this.describeCustomerRole(order.customerType)} • Tawar Harga`,
      emoji: order.emoji,
      badge: 'Tawar-Menawar',
      text: `${line} (Harga normal ${formatRp(order.unitPrice)} → Tawar ${formatRp(order.offeredPrice)})`,
      voicePersona: 'customer',
      choices: [
        {
          id: 'accept',
          label: `Terima Tawaran (${formatRp(order.offeredPrice)})`,
          tone: 'emerald',
          onSelect: () => {
            const ok = store.respondToBargain(order.id, 'accept');
            if (ok) {
              if (store.state.soundEnabled) sfx.playCooking();
              this.showCustomerReaction('bargain_win', order.customerName, order.productName);
              this.close(false);
            } else {
              if (store.state.soundEnabled) sfx.error();
              this.close(true);
            }
          },
        },
        {
          id: 'counter',
          label: 'Tawar Harga Tengah',
          tone: 'amber',
          onSelect: () => {
            if (store.state.soundEnabled) sfx.playBargain();
            const ok = store.respondToBargain(order.id, 'counter');
            const updated = store.state.activeOrders.find((o) => o.id === order.id);
            if (updated && updated.status === 'bargaining') {
              this.openBargainSession(store, updated);
              return;
            }
            if (ok && updated && (updated.status === 'serving' || updated.status === 'waiting')) {
              this.showCustomerReaction('bargain_win', order.customerName, order.productName);
            } else {
              this.showCustomerReaction('bargain_fail', order.customerName, order.productName);
            }
            this.close(false);
          },
        },
        {
          id: 'decline',
          label: 'Tolak Sopan (Harga Pas)',
          tone: 'rose',
          onSelect: () => {
            store.respondToBargain(order.id, 'decline');
            if (store.state.soundEnabled) {
              voiceEngine.speakIndonesian(
                'Maaf ya, harga bahan lagi naik jadi masih harga pas dulu.',
                'player',
                { interrupt: true },
              );
            }
            this.close(false);
          },
        },
      ],
    };

    return this.presentSession(session, store.state.soundEnabled);
  }

  public openKasbonDialogue(store: GameStore, entry: KasbonEntry): DialogueSession {
    const session: DialogueSession = {
      id: `kasbon:${entry.id}`,
      kind: 'kasbon',
      speaker: entry.customerName,
      role: 'Catatan Buku Kasbon',
      emoji: '📒',
      badge: 'Kasbon Warga',
      text: `Halo Juragan, kemarin saya ambil ${entry.productName} (${formatRp(entry.amount)}). Mau dibereskan sekarang atau besok?`,
      voicePersona: 'customer',
      choices: [
        {
          id: 'collect',
          label: `Tagih Kasbon Lunas (${formatRp(entry.amount)})`,
          tone: 'emerald',
          onSelect: () => {
            const ok = store.collectKasbon(entry.id);
            if (ok) {
              if (store.state.soundEnabled) sfx.playKasbonNote();
              this.showCustomerReaction('happy', entry.customerName, 'kasbon lunas');
              this.close(false);
            } else {
              if (store.state.soundEnabled) sfx.error();
              this.updateText(
                `Maaf Juragan, saya baru gajian hari ke-${entry.dueDay}. Nanti pasti langsung saya lunasi ya!`,
                'customer',
                store.state.soundEnabled,
              );
            }
          },
        },
        {
          id: 'defer',
          label: 'Ingatkan Besok Saja',
          tone: 'neutral',
          onSelect: () => {
            if (store.state.soundEnabled) {
              voiceEngine.speakIndonesian(
                `Santai ${entry.customerName}, dicatat dulu ya di buku kasbon.`,
                'player',
                { interrupt: true },
              );
            }
            this.close(false);
          },
        },
      ],
    };

    return this.presentSession(session, store.state.soundEnabled);
  }

  public openPengamenDialogue(store: GameStore, pengamen: ActivePengamenState): DialogueSession {
    if (store.state.soundEnabled) {
      sfx.playPengamenStrum();
    }
    const songCopy = PENGAMEN_SONGS[pengamen.songTitle] ?? DEFAULT_PENGAMEN_COPY;

    const session: DialogueSession = {
      id: `pengamen:${pengamen.id}`,
      kind: 'pengamen',
      speaker: pengamen.name,
      role: `Pengamen • ${pengamen.instrument} ("${pengamen.songTitle}")`,
      emoji: '🎸',
      badge: 'Pengamen Jalanan',
      text: songCopy.verse,
      voicePersona: 'pengamen',
      choices: [
        {
          id: 'tip_small',
          label: 'Beri Receh (Rp 2.000)',
          tone: 'amber',
          onSelect: () => {
            const ok = store.respondToPengamen('tip_small');
            if (ok) {
              if (store.state.soundEnabled) sfx.coin();
              this.showCustomerReaction('pengamen', pengamen.name, songCopy.tipSmallReply);
              this.close(false);
            } else {
              if (store.state.soundEnabled) sfx.error();
              this.updateText(
                'Kas belum cukup untuk saweran ini—pilih cara halus atau kumpulkan kas dulu.',
                'player',
                store.state.soundEnabled,
              );
            }
          },
        },
        {
          id: 'tip_generous',
          label: 'Sawer Meriah (Rp 5.000)',
          tone: 'emerald',
          onSelect: () => {
            const ok = store.respondToPengamen('tip_generous');
            if (ok) {
              if (store.state.soundEnabled) sfx.playPengamenStrum();
              this.showCustomerReaction('pengamen', pengamen.name, songCopy.tipGenerousReply);
              this.close(false);
            } else {
              if (store.state.soundEnabled) sfx.error();
              this.updateText(
                'Kas belum cukup untuk saweran ini—pilih cara halus atau kumpulkan kas dulu.',
                'player',
                store.state.soundEnabled,
              );
            }
          },
        },
        {
          id: 'decline',
          label: 'Maaf, Lagi Sepi Bang',
          tone: 'neutral',
          onSelect: () => {
            store.respondToPengamen('decline');
            if (store.state.soundEnabled) {
              voiceEngine.speakIndonesian(songCopy.declineReply, 'pengamen', { interrupt: true });
            }
            this.close(false);
          },
        },
      ],
    };

    return this.presentSession(session, store.state.soundEnabled);
  }

  public openNpcDialogue(npcId: string, store?: GameStore): DialogueSession {
    const profile = NPC_PROFILES[npcId] ?? NPC_PROFILES.pak_harjo;
    const stage: LifeStage = store?.state.lifeStage ?? 'rumah_warung_awal';
    const soundOn = store ? store.state.soundEnabled : true;
    const greeting = profile.greetingsByStage[stage] ?? profile.greetingsByStage.rumah_warung_awal;

    const session: DialogueSession = {
      id: `npc:${npcId}`,
      kind: 'npc',
      speaker: profile.speaker,
      role: profile.role,
      emoji: profile.emoji,
      badge: 'Obrolan Warga',
      text: greeting,
      voicePersona: profile.voicePersona,
      choices: [
        {
          id: 'ask_market',
          label: 'Tanya Kabar Harga Pasar',
          tone: 'amber',
          onSelect: () => {
            this.updateText(profile.marketComment(store?.state), profile.voicePersona, soundOn);
          },
        },
        {
          id: 'ask_community',
          label: 'Ngobrol Soal Warga',
          tone: 'emerald',
          onSelect: () => {
            this.updateText(profile.communityComment, profile.voicePersona, soundOn);
          },
        },
        {
          id: 'close',
          label: 'Siap, Lanjut Jualan!',
          tone: 'neutral',
          onSelect: () => {
            if (soundOn) {
              voiceEngine.speakIndonesian(
                `Makasih ${profile.speaker}, saya lanjut jaga warung dulu ya!`,
                'player',
                { interrupt: true },
              );
            }
            this.close(false);
          },
        },
      ],
    };

    return this.presentSession(session, soundOn);
  }

  public openPlotDialogue(
    store: GameStore,
    plotDef: LandPlotDef,
    plotState: PlotBusinessState,
  ): DialogueSession {
    const issueText =
      plotState.activeIssue ??
      `${plotDef.buildingName} siap beroperasi! Stok tersisa ${plotState.stock}/${plotState.maxStock} porsi.`;

    const session: DialogueSession = {
      id: `plot:${plotDef.id}`,
      kind: 'plot',
      speaker: plotDef.buildingName,
      role: `${plotDef.name} • Lv.${plotState.level}`,
      emoji: plotDef.emoji,
      badge: 'Usaha Kavling',
      text: issueText,
      voicePersona: 'npc',
      choices: [
        {
          id: 'serve_plot',
          label: 'Layani Pengunjung Kavling',
          tone: 'emerald',
          onSelect: () => {
            const ok = store.servePlotCustomer(plotDef.id);
            if (ok && store.state.soundEnabled) sfx.playCashRegister();
            else if (!ok && store.state.soundEnabled) sfx.error();
            this.close();
          },
        },
        {
          id: 'resolve_story',
          label: 'Berikan Solusi & Promo Warga',
          tone: 'amber',
          onSelect: () => {
            const ok = store.resolvePlotStory(plotDef.id, 'promo_warga');
            if (ok && store.state.soundEnabled) sfx.playDialoguePop();
            this.close();
          },
        },
        {
          id: 'close',
          label: 'Tutup',
          tone: 'neutral',
          onSelect: () => this.close(),
        },
      ],
    };

    return this.presentSession(session, store.state.soundEnabled);
  }

  public showCustomerReaction(
    kind: CustomerReactionKind,
    customerName = 'Pelanggan',
    detail = '',
  ): string {
    const text = this.pickReactionLine(kind, customerName, detail);
    const persona: VoicePersona = kind === 'pengamen' ? 'pengamen' : 'customer';
    this.renderWorldBubble(customerName, text, 'reaction');
    if (sfx.enabled) {
      voiceEngine.speakIndonesian(text, persona, { interrupt: false });
    }
    return text;
  }

  public buildAmbientChatter(state?: Partial<GameState>): AmbientChatterLine {
    const pool = this.getAmbientPool(state);
    const chosen = pool[this.ambientIndex % pool.length];
    this.ambientIndex += 1;
    return chosen;
  }

  public triggerAmbientChatter(state?: Partial<GameState>): AmbientChatterLine {
    const line = this.buildAmbientChatter(state);
    this.renderWorldBubble(line.speakerA, line.textA, 'chatter');
    if (sfx.enabled) {
      sfx.playDialoguePop();
    }
    return line;
  }

  public tickAmbientChatter(dtSeconds: number, state?: Partial<GameState>): AmbientChatterLine | null {
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return null;
    if (state?.sessionPaused || this.isOpen()) return null;
    this.ambientTimerSec += Math.min(dtSeconds, 1.0);
    if (this.ambientTimerSec < AMBIENT_INTERVAL_SEC) {
      return null;
    }
    this.ambientTimerSec = 0;
    return this.triggerAmbientChatter(state);
  }

  public startAmbientLoop(getState: () => GameState, intervalMs = 9500): void {
    this.stopAmbientLoop();
    const safeMs = Math.max(2500, intervalMs);
    this.autoLoopId = setInterval(() => {
      const state = getState();
      if (!state.sessionPaused && !this.isOpen()) {
        this.triggerAmbientChatter(state);
      }
    }, safeMs);
  }

  public stopAmbientLoop(): void {
    if (this.autoLoopId !== null) {
      clearInterval(this.autoLoopId);
      this.autoLoopId = null;
    }
  }

  private getAmbientPool(state?: Partial<GameState>): AmbientChatterLine[] {
    const lines: AmbientChatterLine[] = [
      {
        id: 'chatter_pagi_kopi',
        speakerA: 'Pak Harjo',
        speakerB: 'Bu Sari',
        textA: 'Pagi Bu RT, apa kabar? Warung samping rumah kopi tubruknya wangi banget nih!',
        textB: 'Alhamdulillah baik Pak! Ayo mampir, gorengannya juga masih hangat.',
        topic: 'warung',
      },
      {
        id: 'chatter_ojol',
        speakerA: 'Driver Ojol',
        speakerB: 'Bang Jali',
        textA: 'Mas, lagi rame orderan nih! Es teh jumbo sama mie rebus paling laris siang ini.',
        textB: 'Siap Bang, mampir dulu aja kalau lagi nunggu orderan di pengkolan!',
        topic: 'ojol',
      },
      {
        id: 'chatter_arisan',
        speakerA: 'Bu Sari',
        speakerB: 'Mbak Rara',
        textA: 'Sore ini arisan warga sekaligus bahas kerja bakti minggu depan ya, Mbak.',
        textB: 'Siap Bu, nanti snack sama minumnya kita pesan di warung Kalibaru aja!',
        topic: 'arisan',
      },
    ];

    if (state && ((state.sembakoIndex ?? 1) > 1.06 || (state.gasChiliModifier ?? 1) > 1.06)) {
      lines.unshift({
        id: 'chatter_harga_cabai',
        speakerA: 'Bu Sari',
        speakerB: 'Pak Harjo',
        textA: 'Pak, harga cabai rawit sama gas LPG 3kg lagi naik di pasar pagi!',
        textB: 'Iya Bu, untung warung sini harganya masih masuk akal buat warga.',
        topic: 'harga',
      });
    }

    if (state?.weather === 'rain') {
      lines.unshift({
        id: 'chatter_hujan',
        speakerA: 'Mbak Dini',
        speakerB: 'Driver Ojol',
        textA: 'Hujan sore gini paling pas makan gorengan hangat sama mie rebus, yuk mampir!',
        textB: 'Betul banget Mbak, sambil berteduh sebentar di teras warung!',
        topic: 'cuaca',
      });
    } else if (state?.weather === 'hot') {
      lines.unshift({
        id: 'chatter_panas',
        speakerA: 'Mahasiswa Kos',
        speakerB: 'Bang Jali',
        textA: 'Siang ini terik banget ya Mas, es teh jumbo pasti laris manis!',
        textB: 'Langsung mampir aja Dek, es batunya baru datang dari grosir!',
        topic: 'cuaca',
      });
    }

    return lines;
  }

  private pickReactionLine(kind: CustomerReactionKind, name: string, detail: string): string {
    switch (kind) {
      case 'happy': {
        if (detail && (detail.length > 28 || /[.!?]/.test(detail))) {
          return `${detail} — ${name}`;
        }
        return `Makasih banyak ya, ${detail ? `${detail}-nya` : 'layanannya'} mantap! — ${name}`;
      }
      case 'annoyed':
        return `Aduh lama banget nih antreannya, keburu dingin deh... — ${name}`;
      case 'kasbon':
        return `Makasih sudah boleh kasbon dulu ya Juragan, gajian nanti langsung dilunasi! — ${name}`;
      case 'bargain_win':
        return `Asyik, cocok harganya! Besok saya ajak tetangga mampir ke sini lagi. — ${name}`;
      case 'bargain_fail':
        return `Wah belum ketemu harganya nih, lain kali saya mampir lagi ya. — ${name}`;
      case 'pengamen':
        return detail || `Terima kasih Juragan, semoga usahanya makin berkah! — ${name}`;
    }
  }

  private describeCustomerRole(type: ActiveCustomerOrder['customerType']): string {
    switch (type) {
      case 'ojol':
        return 'Driver Ojol Kalibaru';
      case 'mahasiswa':
        return 'Mahasiswa Kos';
      case 'vip':
        return 'Pelanggan Spesial';
      default:
        return 'Warga Kalibaru';
    }
  }

  private presentSession(session: DialogueSession, soundEnabled: boolean): DialogueSession {
    this.activeSession = session;
    this.renderOverlay(session);
    if (soundEnabled) {
      sfx.playDialoguePop();
      voiceEngine.speakIndonesian(session.text, session.voicePersona, { interrupt: true });
    }
    return session;
  }

  private updateText(nextText: string, persona: VoicePersona, soundEnabled = true): void {
    if (!this.activeSession) return;
    this.activeSession = { ...this.activeSession, text: nextText };
    if (this.overlayEl) {
      const textEl = this.overlayEl.querySelector<HTMLElement>('[data-dialogue-text]');
      if (textEl) textEl.textContent = nextText;
    }
    if (soundEnabled) {
      voiceEngine.speakIndonesian(nextText, persona, { interrupt: true });
    }
  }

  private ensureOverlayElement(): HTMLElement | null {
    if (typeof document === 'undefined') return null;
    if (this.overlayEl && this.overlayEl.isConnected) return this.overlayEl;

    const existing = document.getElementById('dialogue-overlay');
    if (existing) {
      this.overlayEl = existing;
      return existing;
    }

    const section = document.createElement('section');
    section.id = 'dialogue-overlay';
    section.hidden = true;
    section.setAttribute('aria-label', 'Dialog Warga Kalibaru');
    section.className =
      'pointer-events-auto relative z-30 mx-auto mb-14 w-full max-w-md rounded-2xl border border-emerald-800/75 bg-amber-50/95 p-3.5 text-slate-900 shadow-xl backdrop-blur-md';

    const parent =
      document.querySelector('#hud-layer .hud-bottom') ??
      document.getElementById('hud-layer') ??
      document.body;
    if (!parent) return null;

    const dock = parent.querySelector('.dock');
    if (dock) {
      parent.insertBefore(section, dock);
    } else {
      parent.appendChild(section);
    }
    this.overlayEl = section;
    return section;
  }

  private renderOverlay(session: DialogueSession): void {
    const root = this.ensureOverlayElement();
    if (!root) return;

    root.innerHTML = '';

    const header = document.createElement('div');
    header.className = 'flex items-start gap-2.5';

    const avatar = document.createElement('div');
    avatar.className =
      'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-300 bg-white text-xl shadow-xs';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.textContent = session.emoji;

    const meta = document.createElement('div');
    meta.className = 'min-w-0 flex-1';

    const titleRow = document.createElement('div');
    titleRow.className = 'flex flex-wrap items-center gap-1.5';

    const speakerEl = document.createElement('strong');
    speakerEl.className = 'text-sm font-bold text-slate-900';
    speakerEl.textContent = session.speaker;

    const badgeEl = document.createElement('span');
    badgeEl.className =
      'rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900';
    badgeEl.textContent = session.badge;

    titleRow.append(speakerEl, badgeEl);

    const roleEl = document.createElement('div');
    roleEl.className = 'text-xs text-slate-600';
    roleEl.textContent = session.role;

    meta.append(titleRow, roleEl);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className =
      'rounded-lg px-2 py-1 text-xs font-bold text-slate-500 hover:bg-amber-200/70 hover:text-slate-900';
    closeBtn.setAttribute('aria-label', 'Tutup percakapan');
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', () => {
      sfx.click();
      this.close();
    });

    header.append(avatar, meta, closeBtn);

    const body = document.createElement('p');
    body.setAttribute('data-dialogue-text', 'true');
    body.className = 'mt-2 text-sm leading-relaxed text-slate-800';
    body.textContent = session.text;

    const actions = document.createElement('div');
    actions.className = 'mt-3 flex flex-wrap gap-2';

    for (const choice of session.choices) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.choiceId = choice.id;
      if (session.kind === 'bargain') {
        btn.dataset.action = 'bargain';
        btn.dataset.choice = choice.id;
      }
      const toneClasses = TONE_CLASS_MAP[choice.tone ?? 'neutral'];
      btn.className = `choice-btn rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${toneClasses}`;
      btn.textContent = choice.label;
      btn.addEventListener('click', () => {
        sfx.click();
        choice.onSelect();
      });
      actions.appendChild(btn);
    }

    root.append(header, body, actions);
    root.hidden = false;
  }

  private renderWorldBubble(
    speaker: string,
    text: string,
    kind: 'chatter' | 'reaction',
  ): void {
    if (typeof document === 'undefined') return;
    const labelsLayer = document.getElementById('world-labels');
    if (!labelsLayer) return;

    const existing = labelsLayer.querySelectorAll('.npc-chat-bubble.chatter-bubble');
    if (existing.length >= MAX_WORLD_CHATTER_BUBBLES) {
      existing[0]?.remove();
    }

    const bubble = document.createElement('div');
    bubble.className =
      'npc-chat-bubble chatter-bubble pointer-events-none max-w-[240px] rounded-xl border border-amber-300/90 bg-white/95 px-2.5 py-1.5 text-xs text-slate-900 shadow-md';
    bubble.dataset.chatterKind = kind;

    const slotOffset = existing.length % 2 === 0 ? 18 : 54;
    bubble.style.position = 'absolute';
    bubble.style.left = `${slotOffset}%`;
    bubble.style.top = kind === 'chatter' ? '18%' : '28%';
    bubble.style.transform = 'translate3d(0, 0, 0)';

    const who = document.createElement('strong');
    who.className = 'mr-1 font-bold text-emerald-800';
    who.textContent = `${speaker}:`;

    const msg = document.createElement('span');
    msg.textContent = text;

    bubble.append(who, msg);
    labelsLayer.appendChild(bubble);

    const timerId = setTimeout(() => {
      this.bubbleTimers.delete(timerId);
      bubble.remove();
    }, CHATTER_LIFETIME_MS);
    this.bubbleTimers.add(timerId);
  }
}

export const dialogueController = new DialogueController();
