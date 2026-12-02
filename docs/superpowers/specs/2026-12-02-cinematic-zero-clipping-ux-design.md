# Design Spec — Juragan Kawasan 3D: Cinematic Experience, Zero-Clipping Physics & 3D-First UX

**Tanggal:** 2026-12-02  
**Proyek:** `juraganku` (*Juragan Kawasan 3D* — Three.js r174 + Rust/WASM)  
**Target Kualitas:** Universal 60 FPS (Mobile, Tablet, Laptop, Desktop), 0% 3D clipping/overlap, ramah pemain awam, dan rasa sinematik ala video game modern.

---

## 1. Ringkasan Masalah & Tujuan

Berdasarkan 5 bukti tangkapan layar dan masukan pengguna, terdapat 4 kelompok masalah yang diselesaikan dalam satu rancangan terpadu:

1. **Bug Visual & Fisika 3D (Clipping & Overlap):**
   - `hoverRing` kuning raksasa (`RingGeometry(1.1, 1.42)`, diameter 2,84 m) di `GameScene3D.ts` serta ring tanah besar pada Ojol dan Drama menumpuk indikator pembeli dan merusak kerapian lantai.
   - Mobil/pickup (`z = 9.05`) dan motor (`z = 8.25`) bersinggungan secara fisik sementara `world_sim.rs` mengabaikan tabrakan jika `|lane_z_a - lane_z_b| > 0.72`; selain itu `WasmWorldSim` tidak mengetahui posisi motor Ojol parkir maupun truk Grosir.
   - Meja, stool Warkop, dan bangku Bakso pada Ruko ditaruh di dalam `bayGroup` (elevasi veranda `y = 0.58m`) padahal posisinya di atas plaza (`y = 0.16m`), sehingga kursi terangkat ke `y = 1.02–1.04m` dan menembus pinggul/perut pelanggan duduk.
   - Penjual & kru Ruko (`crewSlots`) berdiri di luar panel kaca penuh dengan `behindCounter: true` yang memotong kaki/panggul sehingga terlihat melayang dan menembus fasad.
2. **Kurangnya Pengenalan untuk Pemain Awam:**
   - Pemain baru langsung masuk ke layar penuh panel tanpa penjelasan visual tentang tujuan game dan 3 langkah dasar bermain.
3. **Animasi Pembangunan Masih Terasa Kaku:**
   - Upgrade lapak, pembangunan ruko, pembukaan gerai, dan pembelian kavling saat ini hanya memakai `scale` pop-in 0,45 detik — belum terasa seperti potongan video sinematik realistis.
4. **UI/UX & Dialog NPC Terlalu Padat:**
   - Kartu dialog NPC (misal Mbak Rara Bab 3/5) selebar `600px` dengan teks 2–3 baris panjang.
   - Layar utama menampilkan dua panel samping besar sekaligus (Target kiri + Antrean kanan) yang mempersempit ruang pandang 3D.

---

## 2. Arsitektur Terpilih (Pendekatan A)

Memakai arsitektur **Modular In-Engine 3D Cinematic + Rust 2D AABB Physics + Coordinate Anchors**:
- **Zero external dependencies baru** (tidak menambah GSAP; menggunakan `THREE.CatmullRomCurve3` + timeline deterministik zero-GC agar anggaran performa 60 FPS mobile dari optimasi sebelumnya tetap utuh).
- **Batasan unit modular:**
  1. `rust/juragan_core/src/world_sim.rs` + `rust/web-wasm/src/lib.rs`: Fisika lalu lintas 2D AABB + deteksi kendaraan parkir dinamis (Ojol & Truk Grosir) + lane-yield halus.
  2. `src/scene/world/SpatialLayout.ts`: Sumber kebenaran tunggal koordinat jalan 5-koridor non-overlap, elevasi permukaan, dan helper `makeSeatAnchor`.
  3. `src/scene/playerProperty.ts` + `src/scene/characters.ts` + `src/scene/humanRig.ts`: Interior loket Ruko nyata (kedalaman 1,10 m), penjual & kru berkaki utuh di balik konter, serta seluruh kursi/bangku duduk presisi.
  4. `src/scene/cinematic/CinematicDirector.ts` + `src/scene/cinematic/ConstructionVfx.ts`: Mesin kamera sinematik 2 tingkat (Full 3–4 dtk & Mini 1,5 dtk), Intro Video 3D 4-shot, serta efek konstruksi pooled `InstancedMesh` (perancah, debu, kilau, rolling door naik).
  5. `src/ui/onboardingGuide.ts` + `src/ui/storyUI.ts` + `src/ui/hud.ts` + `src/styles.css`: HUD Minimalis "3D-First", panduan pemula 3 langkah otomatis hilang, dan Mini NPC Speech Card (`max-width: 380px`).

---

## 3. Rincian Desain 4 Pilar

### Pilar 1 — Nol Tembus & Nol Lingkaran Besar (3D Physics & Pose Overhaul)

#### 1.1 Penghapusan Lingkaran Besar
- Hapus `hoverRing` (`RingGeometry(1.1, 1.42)`) dari `src/scene/GameScene3D.ts`. Feedback hover cukup memakai kursor `pointer` + tooltip ringkas (tanpa lingkaran besar di lantai).
- Hapus lingkaran tanah besar pada Ojol (`rushOrder.ring` di `src/scene/characters.ts`) dan Drama Warga (`DramaStagingSystem.ts`). Pertahankan **hanya** `queueRingsInst` kecil (radius `0.38–0.52m`) tepat di bawah kaki pembeli aktif yang sedang mengantre, plus beacon melayang untuk Ojol/Drama.

#### 1.2 Tata Lajur Jalan 5-Koridor Non-Overlap & Rust 2D AABB
Lebar aspal `Jl. Kalibaru Raya` disesuaikan dari `5.50m` menjadi **`7.20m`** (`z = 7.00 .. 14.20`, garis kuning tengah di `z = 10.85`), tetap aman di utara dinding Sungai Kalibaru (`z = 15.82`):

| Koridor | Arah / Fungsi | Pusat Z | Lebar Bodi (`2 × halfW`) | Rentang Z Fisik | Celah Bebas ke Tetangga |
|---|---|---|---|---|---|
| Trotoar Utara | Pejalan kaki | `5.95` (`curbWait: 6.55`) | — | `5.15 .. 6.95` | `≥ 0.10m` dari tepi jalan |
| Teluk Ojol (`x = -7.6`) | Parkir motor Ojol/VIP | `7.42` | `0.74m` | `7.05 .. 7.79` | `0.39m` ke Motor Timur |
| Teluk Grosir (`x = +7.8`) | Parkir truk bongkar muat | `7.72` | `1.44m` | `7.00 .. 8.44` | Motor Timur otomatis lane-shift |
| Motor Timur | Melaju `+X` (Lajur Kiri) | `8.55` | `0.74m` | `8.18 .. 8.92` | `0.12m` + 2D AABB guard |
| Mobil/Pickup Timur | Melaju `+X` (Lajur Kiri) | `9.85` | `1.62m` | `9.04 .. 10.66` | `0.19m` ke marka tengah |
| Mobil/Angkot Barat | Melaju `-X` (Lajur Kiri) | `11.80` | `1.62m` | `10.99 .. 12.61` | `0.32m` ke Motor Barat |
| Motor Barat | Melaju `-X` (Lajur Kiri) | `13.30` | `0.74m` | `12.93 .. 13.67` | `0.53m` ke tepi selatan |
| Trotoar Selatan | Pejalan kaki | `15.05` (`curbWait: 14.52`) | — | `14.25 .. 15.65` | Aman sebelum sungai `15.82` |

**Perubahan di Rust (`rust/juragan_core/src/world_sim.rs` & `rust/web-wasm/src/lib.rs`):**
- Setiap `Vehicle` menyimpan `half_width: f32` (`0.84` untuk mobil/angkot/pickup, `0.40` untuk motor) dan `current_z: f32` (mendukung lane-shift halus).
- Tambah 2 slot obstacle kendaraan parkir: `parked_obstacles: [ParkedObstacle; 2]` (slot 0 = Ojol/VIP Rush Order, slot 1 = Truk Grosir Drama) yang disinkronkan via method WASM:
  `set_parked_obstacle(slot: u8, active: bool, x: f32, z: f32, half_len: f32, half_w: f32)`.
- Ganti filter 1D `|other.lane_z - v.lane_z| > 0.72` dengan pengecekan **2D AABB overlap**:
  `|other.current_z - v.current_z| < (v.half_width + other.half_width + 0.25)`.
- Saat kendaraan melaju mendekati `parked_obstacle` dengan proyeksi tabrakan lateral (`|obs.z - v.current_z| < v.half_width + obs.half_w + 0.25`), motor/mobil melakukan **smooth lane-yield** menjauh dari tepi (bila koridor sebelah kosong) atau **mengerem penuh sebelum menyentuh obstacle** (jarak aman longitudinal `>= 1.65m`).
- Tambah unit test Rust baru: `parked_ojol_and_grosir_never_overlap_moving_traffic` dan `same_direction_cars_and_motors_maintain_2d_clearance`.

#### 1.3 Kalibrasi Matematis Semua Karakter Duduk (`sit_chill`)
Berdasarkan geometri `HumanRigLibrary` (`hipY = 0.85m`, `thigh = 0.40m`, `shin = 0.37m`, `shoeBottom = -0.08m`):
- Pada animasi `sit_chill` (`bodyRoot.position.y = -0.34m`, `hipRotX = -1.42`, `kneeRotX = +1.42`):
  - Telapak sepatu berada tepat di `y = floorY + 0.00m`.
  - Permukaan bawah paha/bokong berada di `y = floorY + 0.43m`.
- **Aturan Wajib Semua Kursi/Bangku (`makeSeatAnchor`):**
  - Tinggi permukaan atas dudukan = **`floorY + 0.42m`** (tepat menyentuh bawah bokong tanpa menenggelamkan pinggul).
  - Tinggi daun meja = **`floorY + 0.72m`** dengan kolong bawah meja terbuka (pakai 2 kaki meja kiri-kanan, bukan blok kotak penuh di tengah).
  - Jarak pusat duduk ke tepi daun meja = **`0.38m – 0.44m`** agar lutut masuk rapi di bawah meja.
- **Perbaikan per lokasi:**
  1. **Ruko Warkop Outdoor:** Pindah dari `bayGroup` (`baseY = 0.58`) ke `stageGroup` langsung pada `plazaY = 0.16`. Stool tinggi `0.42m` (`centerY = 0.37`), meja di `y = 0.88`, diner duduk di `y = 0.16`, jarak kursi ke pusat meja `1.08m`.
  2. **Ruko Bakso Outdoor:** Pindah ke `stageGroup` pada `plazaY = 0.16`. Ganti `eatLegs` kotak penuh menjadi 2 kaki meja tepi, tambah 2 kaki bangku menyentuh `y = 0.16`, papan bangku di `y = 0.55` (atas `0.58`), posisi `z = 4.04` (meja di `z = 3.28`, jarak ke antrean `4.68` lega `0.64m`).
  3. **Gerobak (Stage 0), Warung Tenda (Stage 1), & Taman Warga:** Sesuaikan tinggi papan bangku & kaki bangku mengikuti rumus `floorY + 0.42m` sehingga seluruh karakter duduk di distrik 100% menapak lantai dan duduk presisi.

#### 1.4 Penjual & Kru Berdiri Utuh di Dalam Loket (Nol Tembus Kaca/Dinding)
- Hapus flag `behindCounter: true` dari `src/scene/characters.ts` agar semua kru memiliki pelvis, kaki, dan sepatu utuh.
- **Arsitektur Recessed Storefront Ruko (Stage 2–4) di `src/scene/playerProperty.ts`:**
  - Core `shell` bangunan mundur `1.10m` (`shellDepth = 5.70m`, `shellZ = RUKO_Z - 0.55`), sehingga tiap bay gerai memiliki ruang interior nyata sedalam `1.10m` di atas lantai `baseY`.
  - Gerai terbuka (`unlocked`) memakai **kaca sisi kiri & kanan + transom atas + bukaan loket tengah** tepat di atas **konter kasir depan** (`height = 0.92m` di `localZ = +0.02`).
  - `crewSlots` berada di dalam gerai di belakang konter (`bayX, baseY, bayFrontZ - 0.46`) menghadap pembeli (`rotY = 0`).
  - `juraganSlot`:
    - Stage 0 (Gerobak): `(0.15, 0.12, -0.78)` tepat di belakang etalase/termos gerobak.
    - Stage 1 (Warung Tenda): `(-1.35, 0.20, -2.05)` tepat di belakang konter kopi/indomie.
    - Stage 2–4 (Ruko): di dalam loket Warkop (`-4.72, 0.58, bayFrontZ - 0.46`) jika Warkop belum punya kru; jika sudah punya kru, berdiri di loket gerai terbuka pertama tanpa kru atau menyambut di teras veranda terbuka (`-2.40, 0.58, bayFrontZ + 0.72`) tanpa menghalangi siapa pun.

---

### Pilar 2 — Intro Video Sinematik 3D & Panduan Pemula (Orang Awam)

#### 2.1 Intro Video 3D Otomatis (4 Shot Kontinu, ~14 Detik)
Dijalankan otomatis sekali saat permainan baru (sebelum dialog pertama) dan dapat diputar ulang kapan saja via tombol **`🎬 Video Panduan`** di `Menu`:
- **Tampilan:** Bar letterbox sinematik atas-bawah (`8vh`), indikator progres garis tipis di bawah, tombol `Lewati ⏭` di pojok kanan atas, dan kantong caption singkat (maks 1 judul kecil + 1 baris keterangan pendek) di bawah layar. HUD normal disembunyikan sementara agar bersih seperti video.
- **4 Shot Kamera Kontinu (Dual `CatmullRomCurve3` — tanpa cut slide statis):**
  1. `0.0–3.5 dtk` — *Wide Drone Sungai & Jl. Kalibaru:* **"Juragan Kawasan"** · *"Mulai dari Rp 0, bangun kerajaan bisnismu di Distrik Kalibaru."*
  2. `3.5–7.0 dtk` — *Push-in ke Gerobak & Antrean:* **"1. Layani Pembeli"** · *"Klik balon pesanan di depan lapak untuk langsung dapat uang."*
  3. `7.0–10.5 dtk` — *Pan ke Etalase & Stok:* **"2. Kulakan di Grosir"** · *"Isi stok bahan agar antrean terus mengalir lancar."*
  4. `10.5–14.0 dtk` — *Orbit Naik ke Lahan Utama & 7 Kavling:* **"3. Naik Kelas & Ekspansi"** · *"Ubah gerobak jadi Menara 3 Lantai dan kuasai 7 kavling!"*
- Ketika intro selesai atau dilewati, kamera meluncur mulus ke framing default Gerobak (`stage 0`) dan HUD tampil dengan transisi halus.

#### 2.2 Panduan 3 Langkah Interaktif Pemula (`OnboardingGuide`)
Hanya aktif untuk pemain baru (`tutorialStep < 3`, tersimpan di `localStorage`), tampil sebagai **1 pil pemandu melayang kecil** + denyut sorotan lembut pada target:
1. **Langkah 1:** *"👆 Klik balon pembeli di depan gerobak untuk jualan pertama"* → selesai otomatis saat `totalSalesCount >= 1`.
2. **Langkah 2:** *"🛒 Buka Grosir (atau Ambil Titipan) untuk isi stok"* → selesai otomatis saat restock/konsinyasi pertama.
3. **Langkah 3:** *"📖 Cek Misi untuk klaim hadiah & target naik kelas"* → selesai otomatis saat membuka panel Misi atau klaim hadiah pertama, lalu hilang permanen!

---

### Pilar 3 — Universal Cinematic Action Engine ("Animasi Seperti Video")

Dikelola oleh dua modul ringan:
- `src/scene/cinematic/CinematicDirector.ts`: Mengatur antrean cutscene, mengunci `OrbitControls` selama Full Cutscene (dan membatalkan Mini Cutscene segera jika pemain menggeser kamera), mengeksekusi kurva kamera + target, serta mengirim event overlay caption/letterbox ke UI.
- `src/scene/cinematic/ConstructionVfx.ts`: Menyediakan aset efek konstruksi yang 100% **pooled** (dialokasikan sekali di awal, zero runtime GC, maksimal +3 draw call saat aktif):
  - **Perancah Konstruksi (`InstancedMesh`):** Tiang pipa besi + papan proyek yang mengelilingi footprint bangunan yang sedang dibangun.
  - **Kepulan Debu & Percikan (`InstancedMesh` 48 partikel):** Awan debu konstruksi putih-krem yang mengembang saat pembangunan berlangsung + kilau emas saat selesai.
  - **Rolling Door Animator:** Mesh rolling door sementara pada bay ruko yang baru dibuka, menggulung naik (`scale.y: 1 → 0.05`, `position.y` naik ke shutter box) sebelum interior terungkap.
- **Audio Prosedural Konstruksi (`src/game/audio.ts`):** Menambahkan 3 SFX Web Audio ringan: `sfx.buildLoop()` (ketukan palu/konstruksi ritmis lembut), `sfx.shutterOpen()` (suara rolling door naik), dan `sfx.grandReveal()` (fanfare hangat peresmian).

#### Tabel 2 Tingkat Cutscene (Semua Dapat Di-Skip 1 Tap)

| Tingkat | Pemicu Aksi | Durasi | Koreografi Kamera & Animasi 3D |
|---|---|---|---|
| **Full Cutscene** (Letterbox + Banner + Skip) | **Intro Pemula** | ~14 dtk | 4-shot drone spline mengelilingi Distrik Kalibaru + 3 langkah cara main |
| **Full Cutscene** | **Tebus Gerobak** | 3,0 dtk | Orbit close-up gerobak → kanopi & papan nama baru berubah warna emas/hijau → percikan koin & banner `🛒 GEROBAK RESMI MILIKMU!` |
| **Full Cutscene** | **Naik Kelas Properti** (Warung / Ruko Lt 1 / Lt 2 / Menara 3 Lt) | 3,8 dtk | Orbit 3/4 → perancah & debu naik → **konstruksi bertahap 3 tahap** (pondasi/lantai → dinding & pilar → atap, kanopi & billboard menyala) → perancah turun + koin + banner `🏗️ ... BERDIRI!` |
| **Full Cutscene** | **Beli & Bangun 7 Kavling** | 3,6 dtk | Kamera glide langsung ke lokasi kavling → papan `DIJUAL` turun → perancah + debu → struktur kavling naik bertahap → orbit reveal → balik ke kamera semula |
| **Full Cutscene** | **Buka Gerai Baru di Ruko** (Sembako, Bakso, Barber, dll.) | 3,0 dtk | Close-up ke bay gerai → **rolling door logam menggulung naik** → interior & properti khas muncul + lampu etalase menyala → banner `🍜 ... RESMI DIBUKA!` |
| **Mini Cutscene** (Banner mini, tanpa letterbox, batal otomatis jika drag) | **Upgrade Level Gerai** | 1,5 dtk | Fokus singkat ke bay gerai + kilau naik level + burst koin |
| **Mini Cutscene** | **Beli Fasilitas** (Wi-Fi, QRIS, CCTV, Genset, AC) | 1,6 dtk | Kamera melirik ke lokasi alat fisik (atap/halaman) saat alat muncul + pulsa kilau aktif |
| **Mini Cutscene** | **Rekrut Kru Baru** | 1,8 dtk | Kamera fokus ke gerai saat kru baru berjalan masuk ke posisi belakang konter lalu melambai |
| **Mini Cutscene** | **Hias Kawasan** (Tema, Lampu Hias, Kucing Oren, Neon) | 1,5 dtk | Sapuan kamera halus menyorot fasad/lampu/maskot yang baru aktif |

**Integrasi dengan `GameStore` (`src/game/store.ts` & `src/main.ts`):**
- Memperkaya callback `onWorldMutated` menjadi payload berstruktur `WorldMutationEvent` (`kind`: `'cart_buyout' | 'stage_upgrade' | 'plot_bought' | 'stall_unlocked' | 'stall_upgraded' | 'facility_bought' | 'partner_hired' | 'decor_changed' | 'reset'`, `targetId?: string`, `label?: string`), sehingga `GameScene3D` langsung tahu **persis** cutscene apa yang harus diputar!
- Menjaga **Fair-Play Anti-AFK:** Jika tab tidak aktif (`sessionPaused`) selama cutscene, timer cutscene ikut dijeda tanpa merusak state.

---

### Pilar 4 — UI/UX Minimalis "3D-First" & Kartu NPC Super Ringkas

#### 4.1 Mini NPC Speech Card (`storyUI.ts`, `catalog.ts`, `styles.css`)
- Memperkecil `.cutscene-overlay` menjadi kartu mini ramping:
  - `inline-size: min(380px, calc(100vw - 24px))` (sebelumnya `600px`).
  - Padding `10px 12px`, avatar `36px`, 1 baris header kompak (`👩‍🎨 Mbak Rara · Bab 3/5`) + tombol `✕` kecil di kanan atas.
  - Teks isi dibatasi 1 kalimat pendek langsung pada aksi (maks ~12–15 kata), tombol lanjut kompak (`Lanjut ▸` / `OK 🚀`).
- Seluruh naskah dialog di `STORY_CHAPTERS` (`src/game/catalog.ts`) — termasuk Pak Harjo, Bu Sari, Bang Jali, dan Mbak Rara — dipangkas menjadi **kalimat singkat, padat, dan langsung bisa dipraktikkan**. Contoh Mbak Rara (Bab 3/5):
  > *"Pasang QRIS & Wi-Fi, lalu bangun Lantai 2–3 biar anak muda makin ramai!"*

#### 4.2 HUD Layar Utama "3D-First" (`index.html`, `hud.ts`, `styles.css`)
- **Topbar:** Tetap 1 baris bersih; nama usaha + kas + reputasi + cuaca/jam + status simpan + tombol ikon ringkas.
- **Kiri (Target Aktif Slim):** Diperkecil dari `248px` menjadi `212px`, default menampilkan 1 baris progres + 1 baris sasaran singkat + tombol arah cepat (tanpa daftar kalimat panjang).
- **Kanan (Antrean Terlipat Default):** Di semua ukuran layar, panel daftar antrean default dimulai dalam keadaan **terlipat menjadi pil ringkas `🧾 Antrean (N)`** (berwarna hijau saat ada pesanan menunggu, merah berkedip bila ada yang hampir habis sabarnya). Pembeli tetap paling utama dilayani dengan **klik langsung balon 3D di atas kepalanya**, atau klik pil jika ingin melihat daftar antrean.
- **Menu Kawasan:** Tambah tombol **`🎬 Video Panduan`** pada aksi cepat di `Menu` agar pemain bisa menonton ulang intro 3D kapan saja.
- **Responsif 4 Layar:** Tetap bersih tanpa overflow di Mobile (`320px–430px`), Tablet (`768px`), Laptop (`1280px`), dan Desktop (`1920px`), dengan target sentuh ≥ `44px` dan kontras WCAG AA.

---

## 4. Rencana Pengujian & Kriteria Keberhasilan

1. **Unit Test Rust (`cargo test`):**
   - Seluruh 9 test lama tetap lulus + 2 test baru memverifikasi **2D AABB clearance** (mobil vs motor searah tidak pernah overlap) dan **deteksi obstacle Ojol/Grosir parkir** (kendaraan melaju tidak pernah menembus Ojol parkir).
2. **Build & Type Check:**
   - `wasm-pack` rebuild + `npx tsc --noEmit` + `npm run build` tanpa error maupun warning fatal.
3. **Verifikasi Visual 3D & Performa (Browser QA):**
   - **Screenshot Uji 1 (Pembeli & Hover):** Nol lingkaran kuning besar; hanya ring kecil di kaki pembeli.
   - **Screenshot Uji 2 (Jalan & Ojol Drop-Off):** Ojol parkir di teluk utara, truk/mobil & motor melaju mulus tanpa tumpang tindih atau tembus.
   - **Screenshot Uji 3 (Warkop, Bakso, Gerobak & Taman):** Semua karakter duduk menempel rapi di atas stool/bangku dengan telapak kaki menyentuh lantai.
   - **Screenshot Uji 4 (Penjual & Kru Ruko):** Si Juragan dan kru berdiri berkaki utuh di belakang konter dalam loket terbuka tanpa tembus kaca/dinding.
   - **Screenshot Uji 5 (Kartu NPC Mbak Rara & HUD 3D-First):** Kartu Mbak Rara mini & singkat; HUD kiri ramping, kanan pil Antrean terlipat rapi di Mobile, Tablet, dan Desktop.
   - **Screenshot Uji 6 (Intro Video 3D & Cutscene Konstruksi):** Intro 4-shot berjalan mulus dengan tombol `Lewati`; uji Naik Kelas Ruko, Buka Gerai (rolling door naik), Beli Kavling, dan Mini Cutscene berjalan halus dengan `0` console error dan `render.calls` tetap dalam anggaran 60 FPS (`<= 140` draw calls di Balanced).
