# Game Design & Technical Blueprint — Map 1: Distrik Kalibaru

**Versi Dokumen:** 1.1 (Update: Living Neighborhood & NPC Home Routine)

**Target Area:** Map 1 — Distrik Kalibaru (Fase Awal / Merintis)

**Fokus Utama:** Rutinitas Pagi dari Kamar Tidur, Mekanik Gerobak Keliling (*Mobile Cart*), Pertumbuhan Pelanggan Bertahap & Fluktuatif, serta Sistem Kehidupan Harian NPC di Dalam & Luar Rumah.

---

## 1. Visi & Pilar Desain Map 1

Map 1 dirancang untuk membangun ikatan emosional pemain dengan perjuangan merintis usaha dari nol di lingkungan pemukiman yang terasa hidup. Pemain tidak langsung memiliki warung menetap atau antrean panjang, melainkan merasakan ritme kerja nyata sehari-hari di tengah warga yang punya aktivitas sendiri.

### 4 Pilar Utama:

1. **Grounded Morning Routine:** Setiap hari dimulai dari kamar tidur saat pagi hari. Pemain bangun, bersiap, mengecek modal/stok, lalu berangkat kerja.
2. **Active Hustle (Gerobak Keliling):** Gerobak tidak diam di rumah. Pemain wajib mendorong gerobak ke jalanan, masuk ke gang dan kompleks perumahan, serta aktif memanggil pembeli.
3. **Organic & Gradual Pacing:** Pelanggan tidak langsung ramai. Jumlah pembeli tumbuh bertahap seiring reputasi di distrik, dengan fluktuasi harian yang realistis (**Sepi**, **Lumayan**, **Ramai**).
4. **Living Neighborhood (NPC Punya Kehidupan):** Warga Kalibaru bukan sekadar *spawner* di jalan. Mereka bisa pulang masuk rumah, istirahat, duduk di sofa sambil nonton TV, makan, nongkrong di teras, hingga tidur—dan aktivitas ini memengaruhi apakah mereka mau keluar saat mendengar bunyi gerobak.

---

## 2. Alur Cerita & Progresi Narasi (Hari 1 – Hari 7)

### A. Story Beat Sheet — Hari 1 (Onboarding & Pengenalan Distrik)

| Fase | Lokasi | Trigger Teknis | Narasi & Atmosfer | Objective Pemain |
| :--- | :--- | :--- | :--- | :--- |
| **1. Wake Up** | Kamar Tidur | `OnSceneLoad("House_Interior")` | Layar *fade-in* dari hitam. Cahaya matahari pagi menembus jendela. Suara alarm HP/jam beker & suara ayam/motor dari luar gang. | Bangun dari kasur (`Interact` / gerak). |
| **2. Morning Prep** | Ruang Tengah / Dapur | `OnExitZone("Bedroom")` | Pemain melihat meja persiapan, sisa modal awal, dan catatan target harian. Memberi konteks kenapa harus kerja hari ini. | Cek modal & siapkan bahan ke kotak gerobak. |
| **3. Cart Dispatch** | Teras / Halaman Rumah | `OnInteract("FrontDoor")` | Gerobak terparkir di halaman. Monolog menjelaskan bahwa menunggu di rumah tidak akan menghasilkan pembeli—harus didorong keliling. | Pegang gagang gerobak & dorong keluar pagar. |
| **4. First Route** | Jalan Utama → Kompleks A | `OnZoneEnter("Kompleks_A")` | Jalanan pagi mulai aktif. Terlihat warga keluar rumah, duduk di teras, atau masuk kembali ke rumah. Tutorial dorong gerobak & bunyikan penanda. | Keliling kompleks & bunyikan penanda jualan. |
| **5. Slow Burn Shift** | Distrik Kalibaru | `OnFirstCustomerServed()` | Hari 1 dikunci pada trafik **Sepi** (4–6 pembeli). Sebagian NPC lewat saja atau sedang istirahat di rumah. | Layani pelanggan hingga sore (`17:00`) atau stok habis. |
| **6. Closing & Rest** | Jalan Pulang → Kamar | `Time >= 17:00` atau `Stock == 0` | Matahari mulai turun (*golden hour*). Lampu rumah warga mulai menyala, sebagian NPC masuk rumah nonton TV/istirahat. Pemain pulang & tidur. | Parkir gerobak & tidur untuk melihat rekap harian. |

### B. Sampel Monolog & Sinyal Naratif (Hari 1 – Hari 3)

* **Hari 1 — Bangun Tidur (06:00):**
  > *"Hoam... udah pagi. Kalau nggak cepet siap-siap dorong gerobak, hari ini mau makan apa? Ayo bangun dulu."*
* **Hari 1 — Keluar Halaman Rumah:**
  > *"Gerobak udah siap. Nggak mungkin nunggu pembeli datang ke rumah, harus didorong keliling ke jalan sama masuk kompleks."*
* **Hari 1 — Saat Beberapa NPC Lewat Tanpa Beli:**
  > *"Belum ada yang mampir... wajar sih, hari pertama. Coba masuk lebih dalam ke kompleks dan bunyiin terus penandanya, siapa tahu yang lagi santai di dalam rumah mau keluar."*
* **Hari 2 — Bangun Tidur (Variasi Cuaca/Trafik):**
  > *"Pagi baru di Kalibaru. Kemarin masih sepi, semoga hari ini lebih lumayan deh."*
* **Hari 3 — Mulai Ada Pelanggan yang Ingat:**
  > *(NPC keluar dari pintu rumah): "Eh, yang jualan kemarin ya? Pas banget lagi nonton TV sambil laper, sini bang beli satu!"*

### C. Kurva Progresi Mingguan (Map 1)

* **Hari 1 (Scripted Slow):** Pengenalan kontrol penuh. Maksimal 4–6 pembeli, antrean maksimal 1–2 orang bersamaan.
* **Hari 2 – 3 (Adaptasi Awal):** Fluktuasi mulai aktif antara **Sepi** dan **Lumayan**. Pemain mulai hafal jam ramai tiap zona dan jam warga santai di rumah.
* **Hari 4 – 7 (Mulai Dikenal):** Status **Ramai** terbuka. Muncul *Regular Customers* (pelanggan langganan di kompleks yang peluang keluar rumahnya lebih tinggi saat mendengar bunyi gerobak).

---

## 3. Level Design & Zoning: Map 1 (Distrik Kalibaru)

Distrik Kalibaru dibagi menjadi 5 zona fungsional agar rute dorong gerobak memiliki nilai strategi (*risk vs reward*).

```
[Zona 0: Rumah Pemain]
       |
       v
[Zona 1: Gang Awal & Jalan Utama] -----> [Zona 3: Pos Ronda & Taman]
       |                                           |
       v                                           v
[Zona 2: Kompleks Perumahan A & B] ----> [Zona 4: Area Ruko / Dekat Sekolah]
```

| Zona | Karakteristik Visual | Jam Potensial | Profil Trafik | Strategi Pemain |
| :--- | :--- | :--- | :--- | :--- |
| **Zona 0: Rumah Pemain** | Kamar tidur, ruang tengah, halaman parkir gerobak. | 06:00–07:00 & 17:00+ | 0% (Safe Zone) | Persiapan pagi, parkir gerobak, tidur/save. |
| **Zona 1: Gang & Jalan Utama** | Aspal sempit, warung kecil, pejalan kaki & motor lewat. | 07:00–09:00 | Rendah–Sedang | Jalur lewat; banyak NPC buru-buru (peluang beli rendah). |
| **Zona 2: Kompleks Perumahan** | Jalan paving, deretan rumah berpagar dengan interior aktif (sofa, TV, kasur). | 09:00–11:30 & 15:00–17:00 | Sedang–Tinggi | **Area inti keliling.** Bunyikan penanda jualan agar NPC yang sedang santai/nonton TV keluar rumah. |
| **Zona 3: Pos Ronda & Taman** | Bangku panjang, bapak-bapak nongkrong, anak bermain. | 11:30–14:00 & 16:00–17:30 | Fluktuatif | Spot bagus untuk berhenti sebentar (*stop & serve*) saat ada kerumunan. |
| **Zona 4: Pinggir Ruko / Sekolah** | Area lebih lebar di ujung Map 1. | 12:00–14:00 | Tinggi | *High reward*, tapi jarak dorong jauh (boros stamina & waktu pulang). |

---

## 4. Mekanik Inti Gerobak Keliling (*Mobile Cart Mechanics*)

### 1. Pergerakan & Bobot Gerobak
* Saat masuk mode `PUSHING_CART`, kecepatan gerak pemain turun ke **65%–75%** dari *base walk speed*.
* Animasi karakter berubah menjadi mendorong gagang gerobak, diikuti rotasi roda dan SFX gesekan roda sesuai permukaan (aspal vs paving).
* Pemain bisa melepas gerobak sementara (`Release Cart`) untuk berjalan bebas, namun gerobak tidak bisa ditinggal terlalu jauh saat ada pelanggan.

### 2. Mekanik Panggilan / Bunyi Jualan (*Attention Mechanic*)
* Pemain menekan tombol aksi (`Space` / `E` / tombol UI) untuk membunyikan penanda jualan (bel/kentongan/pukul mangkok).
* Menghasilkan **Sound Wave / Radius Deteksi** sebesar `8m – 12m` dengan *cooldown* `3.5 – 4.0` detik.
* **Efek ke NPC:**
  * NPC pejalan kaki di dalam radius melakukan *interest check*.
  * NPC di dalam rumah (yang sedang duduk di sofa nonton TV, istirahat, atau di teras) menerima *stimulus suara* dan melakukan *exit check* berdasarkan aktivitas yang sedang dilakukan.

### 3. Stop-to-Serve Loop
* Jika NPC tertarik, muncul ikon panggil di atas kepala NPC + SFX (*"Bang! / Mas!"*). Jika dari dalam rumah, NPC berdiri dari sofa/aktivitasnya, membuka pintu, lalu keluar menghampiri gerobak.
* Pemain harus berhenti mendorong untuk masuk ke mode `SERVING_CUSTOMER`.
* Setelah selesai membeli, NPC membawa makanan/barangnya kembali masuk ke rumah (bisa lanjut makan di meja atau kembali duduk di sofa nonton TV).
* Jika pemain terus mendorong menjauh melebihi jarak toleransi (`> 10m`) saat dipanggil, NPC membatalkan niat beli (*Lost Customer*) dan kembali ke aktivitas sebelumnya.

### 4. Manajemen Waktu & Stamina
* **Durasi 1 Hari In-Game:** `06:00 – 18:00` (disarankan **5–8 menit** waktu nyata).
* Mendorong gerobak terus-menerus mengurangi stamina secara perlahan. Berhenti melayani atau istirahat sejenak memulihkan sebagian stamina.

---

## 5. Sistem AI & Rutinitas Harian NPC (*Living Neighborhood & Home Life*)

Setiap NPC penghuni Kompleks Kalibaru memiliki rumah tetap (`HomeID`), kebutuhan dasar sederhana (*Energy / Hunger / Leisure*), dan jadwal harian yang membuat mereka masuk-keluar rumah secara natural.

### A. Aktivitas NPC di Dalam & Sekitar Rumah (*Smart Objects*)

Setiap rumah NPC memiliki titik interaksi (*Smart Object Slots*) yang bisa dipakai NPC:

| Smart Object | Lokasi | Aktivitas NPC | Animasi & Visual | Efek ke Gameplay Pemain |
| :--- | :--- | :--- | :--- | :--- |
| **Pintu Rumah (`FrontDoor`)** | Depan Rumah | Masuk / keluar rumah | Buka-tutup pintu, transisi masuk/keluar | Titik keluar NPC saat terpancing bunyi gerobak. |
| **Sofa + TV (`LivingRoom_Sofa`)** | Ruang Tamu | Duduk santai & menonton TV | Duduk di sofa, layar TV menyala/berkedip + SFX TV pelan | **Peluang beli tinggi!** NPC santai & gampang tergoda jajan saat dengar bunyi gerobak. |
| **Kasur (`Bedroom_Bed`)** | Kamar Tidur | Tidur malam / tidur siang (*nap*) | Berbaring + VFX `Zzz` | **Mengabaikan gerobak** (0%–5% peluang bangun). |
| **Kursi Teras (`Porch_Chair`)** | Teras Depan | Istirahat sore / ngopi / main HP | Duduk santai di luar | **Peluang beli sangat tinggi** & langsung terlihat oleh pemain dari jalan. |
| **Meja Makan (`Dining_Table`)** | Ruang Makan / Dapur | Makan (termasuk makan jajanan yang baru dibeli) | Duduk + animasi makan | Peluang beli rendah saat sedang makan; menjadi tujuan NPC setelah beli dari pemain. |
| **Area Santai / Istirahat (`Rest_Spot`)** | Ruang Tengah | Istirahat sejenak setelah pulang kerja/aktivitas | Duduk/rebahan ringan | Peluang beli sedang–tinggi. |

### B. Jadwal Harian NPC (*Daily Routine Schedule*)

* **06:00 – 08:30 (Pagi):** Bangun tidur (`SLEEPING` → `WAKE_UP`), sarapan, sebagian berangkat kerja/sekolah (keluar rumah jalan ke Jalan Utama), sebagian ibu rumah tangga/warga tetap di rumah atau ke teras.
* **08:30 – 11:30 (Menjelang Siang):** Warga yang di rumah beraktivitas (nonton TV di sofa, istirahat, bersih-bersih teras). Waktu ideal pemain masuk ke **Kompleks Perumahan**.
* **11:30 – 14:00 (Siang):** Sebagian NPC pulang istirahat siang, makan, atau **tidur siang (`NAP`)** di kasur. Area Ruko/Pos Ronda ramai, sementara rumah yang penghuninya tidur siang lebih sulit dipanggil.
* **14:00 – 17:00 (Sore):** NPC bangun dari tidur siang, duduk di sofa nonton TV sore, atau nongkrong di teras/taman. **Jam emas (Peak Hour)** untuk mendorong gerobak keliling kompleks.
* **17:00 – 21:00+ (Malam):** Warga pulang kerja masuk rumah, menyalakan lampu & TV, istirahat di sofa, makan malam, lalu masuk kamar untuk **tidur (`SLEEPING`)**.

### C. Respons NPC Terhadap Bunyi Gerobak (`OnBellRung`)

Saat pemain membunyikan penanda jualan di depan rumah NPC, sistem mengecek `CurrentActivity` NPC tersebut:

| State NPC Saat Itu | Modifier Peluang Beli | Perilaku Jika Tertarik |
| :--- | :--- | :--- |
| `LOUNGING_PORCH` (Duduk di Teras) | `1.3x` | Langsung berdiri, melambaikan tangan, jalan ke pagar. |
| `WATCHING_TV` (Duduk di Sofa Nonton TV) | `1.15x` | Muncul bubble *"Wah ada jualan!"*, berdiri dari sofa, jalan ke pintu, keluar rumah. |
| `RESTING_HOME` (Istirahat di Rumah) | `1.0x` | Berdiri dari tempat istirahat, keluar pintu menghampiri gerobak. |
| `EATING` (Sedang Makan) | `0.1x` | Umumnya mengabaikan karena sedang makan. |
| `SLEEPING` / `NAP` (Tidur di Kasur) | `0.0x` | Tidak merespons bunyi gerobak sama sekali. |

### D. Catatan Optimasi Teknis (Developer Note)
* **Interior Rendering / Culling:** Jika game berperspektif *Top-Down / Isometric* atau *3D*:
  * Gunakan *cutaway roof* atau jendela transparan hanya untuk rumah dalam jarak dekat kamera (atau saat pemain menengok ke dekat pagar), agar pemain bisa melihat sekilas NPC sedang duduk di sofa nonton TV atau tidur.
  * Untuk rumah yang jauh dari kamera, matikan *rendering* interior & animasi, cukup jalankan **Simulated State Timer** (data-only) agar performa CPU/GPU tetap ringan.

---

## 6. Sistem Pacing & Fluktuasi Pelanggan (*Dynamic Demand*)

Setiap pagi saat pemain bangun di kamar, sistem `DailyTrafficController` menentukan kondisi hari itu.

### A. Profil Status Harian (`DailyTrafficState`)

| Status Hari | Multiplier Spawn | Peluang Beli Jalanan | Peluang Keluar Rumah (Kompleks) | Petunjuk Pagi (UI/Monolog) |
| :--- | :--- | :--- | :--- | :--- |
| **`SLOW` (Sepi)** | `0.6x` | `20% – 30%` | `15%` | *"Pagi ini jalanan Kalibaru kelihatan agak sepi..."* |
| **`MODERATE` (Lumayan)** | `1.0x` | `40% – 55%` | `35%` | *"Cuaca cerah, warga mulai beraktivitas seperti biasa."* |
| **`BUSY` (Ramai)** | `1.5x` | `65% – 80%` | `55%` | *"Suasana kompleks ramai banget hari ini, saatnya keliling!"* |

### B. Aturan Anti-Frustrasi (*Anti-Streak & Pacing Guard*)

1. **Hari 1 Terkunci:** Selalu `SLOW` (*scripted*) agar narasi merintis terasa konsisten.
2. **Anti-Streak Sepi:** Sistem melarang status `SLOW` muncul 2 atau 3 hari berturut-turut (`max_consecutive_slow_days = 1` mulai Hari 4).
3. **Concurrent Queue Cap:**
   * Hari 1–3: Maksimal `2` pelanggan mengantre bersamaan.
   * Hari 4–7: Maksimal `3` pelanggan mengantre bersamaan.
   * Hari 8+: Maksimal `4` pelanggan mengantre bersamaan.

---

## 7. Arsitektur Teknis & Skema Data

### A. Player State Machine (`PlayerWorkState`)

```
[BEDROOM_WAKEUP] --(Interact Bed)--> [HOUSE_ROAM]
[HOUSE_ROAM]     --(Exit Door)-----> [OUTSIDE_FREE]
[OUTSIDE_FREE]   --(Grab Cart)-----> [PUSHING_CART]
[PUSHING_CART]   --(Stop & Serve)--> [SERVING_CUSTOMER] --(Done)--> [PUSHING_CART]
[PUSHING_CART]   --(Park at Home)--> [OUTSIDE_FREE]
[HOUSE_ROAM]     --(Interact Bed, Time >= 17:00)--> [DAY_END_SUMMARY] --> Next Day
```

### B. NPC State Machine (`NPCLifeState`)

```
[SLEEPING] --(06:00)--> [HOME_IDLE / EATING] --(Schedule)--> [OUTSIDE_ROAM / WORK]
[HOME_IDLE] <---------> [WATCHING_TV (Sofa)] <-------------> [RESTING_HOME]
[WATCHING_TV / RESTING_HOME / LOUNGING_PORCH] --(OnBellRung & Roll Success)--> [EXITING_HOUSE]
[EXITING_HOUSE] --> [APPROACHING_CART] --> [BUYING] --> [RETURNING_HOME] --> [EATING / WATCHING_TV]
[HOME_IDLE] --(21:00 / Energy Low)--> [SLEEPING (Bed)]
```

### C. Konfigurasi JSON (`map_01_kalibaru_config.json`)

```json
{
  "map_id": "map_01_kalibaru",
  "map_name": "Distrik Kalibaru",
  "starting_spawn": {
    "scene": "house_interior",
    "spawn_point": "bedroom_bed",
    "initial_state": "BEDROOM_WAKEUP",
    "start_time": "06:00",
    "end_time": "18:00"
  },
  "cart_config": {
    "home_parking_point": "house_yard_slot_01",
    "push_speed_multiplier": 0.7,
    "bell_sound_radius": 10.5,
    "bell_cooldown_sec": 4.0,
    "customer_cancel_distance": 10.0,
    "stamina_drain_per_sec": 1.2
  },
  "npc_home_routine_config": {
    "smart_objects": [
      "FRONT_DOOR",
      "LIVING_ROOM_SOFA_TV",
      "BEDROOM_BED",
      "PORCH_CHAIR",
      "DINING_TABLE"
    ],
    "bell_response_modifiers": {
      "LOUNGING_PORCH": 1.3,
      "WATCHING_TV": 1.15,
      "RESTING_HOME": 1.0,
      "EATING": 0.1,
      "SLEEPING": 0.0
    },
    "post_purchase_behavior": {
      "return_home_chance": 0.85,
      "preferred_next_states": ["EATING", "WATCHING_TV"]
    }
  },
  "daily_traffic_profiles": {
    "SLOW": {
      "spawn_multiplier": 0.6,
      "street_interest_chance": 0.25,
      "house_exit_chance": 0.15,
      "morning_hint_text": "Pagi ini jalanan Kalibaru terlihat agak sepi."
    },
    "MODERATE": {
      "spawn_multiplier": 1.0,
      "street_interest_chance": 0.45,
      "house_exit_chance": 0.35,
      "morning_hint_text": "Cuaca cerah, warga mulai beraktivitas seperti biasa."
    },
    "BUSY": {
      "spawn_multiplier": 1.5,
      "street_interest_chance": 0.70,
      "house_exit_chance": 0.55,
      "morning_hint_text": "Suasana kompleks ramai banget pagi ini, saatnya keliling!"
    }
  },
  "progression_rules": [
    {
      "day_range": [1, 1],
      "forced_profile": "SLOW",
      "max_daily_customers": 6,
      "max_concurrent_queue": 2,
      "story_flags": ["tutorial_wakeup", "tutorial_prep", "tutorial_push_cart", "tutorial_bell"]
    },
    {
      "day_range": [2, 3],
      "weights": { "SLOW": 0.45, "MODERATE": 0.55, "BUSY": 0.0 },
      "max_daily_customers": 10,
      "max_concurrent_queue": 2,
      "max_consecutive_slow_days": 1
    },
    {
      "day_range": [4, 7],
      "weights": { "SLOW": 0.25, "MODERATE": 0.50, "BUSY": 0.25 },
      "max_daily_customers": 18,
      "max_concurrent_queue": 3,
      "max_consecutive_slow_days": 1
    }
  ]
}
```

### D. Event Bus / Trigger Utama
* `OnDayStarted(int dayNumber, TrafficState state)`
* `OnMorningPrepCompleted()`
* `OnCartGrabbed()` / `OnCartReleased()` / `OnCartParkedAtHome()`
* `OnBellRung(Vector3 position, float radius)`
* `OnNPCEnterHouse(NPC npc, HouseID house)` / `OnNPCExitHouse(NPC npc, HouseID house)`
* `OnNPCStateChanged(NPC npc, NPCLifeState newState)`
* `OnCustomerCalled(NPC customer)` / `OnCustomerServed(NPC customer, int payment)`
* `OnDayEnded(DailySummaryData summary)`

---

## 8. Checklist Kebutuhan Aset, Audio & UI/UX

### Environment & Props
* [ ] **Interior Rumah Pemain:** Kasur, meja persiapan, jendela dengan *morning light shaft*, pintu keluar.
* [ ] **Interior Rumah NPC (Modular):** Sofa, TV (dengan state nyala/mati), kasur tidur, meja makan, kursi teras, pintu rumah beranimasi.
* [ ] **Eksterior Kalibaru:** Halaman parkir gerobak, jalan gang, deretan rumah kompleks, pos ronda, area ruko.
* [ ] **Gerobak:** Model/sprite utama, animasi roda berputar, indikator visual stok.

### Karakter & Animasi
* [ ] **Pemain:** Bangun tidur (*wake up*), mendorong gerobak (*push idle* & *push walk*), membunyikan penanda, melayani pelanggan.
* [ ] **NPC:** Jalan kaki, buka/tutup pintu masuk rumah, **duduk di sofa menonton TV**, **berbaring tidur di kasur**, duduk istirahat/makan, melambaikan tangan memanggil gerobak.

### Audio / SFX
* [ ] Ambience pagi (alarm lembut, burung, suara gang pagi hari).
* [ ] SFX roda gerobak di aspal dan paving kompleks.
* [ ] SFX khas penanda jualan (ikonik & jelas).
* [ ] SFX kehidupan rumah warga: suara TV pelan dari dalam rumah, bunyi pintu dibuka/ditutup, suara panggilan NPC.

### UI / HUD
* [ ] HUD Ringkas: Jam in-game, Hari ke-X, Uang, Stok, Bar Stamina.
* [ ] Objective Tracker (aktif di Hari 1–2, bisa disembunyikan setelahnya).
* [ ] Indikator visual *Sound Wave* saat membunyikan penanda jualan & ikon status kecil (misal `Zzz` jika NPC tidur, ikon kaget/lapar saat NPC nonton TV dengar bel).
* [ ] Layar Rekap Harian (*Daily Summary*: Total Pelanggan, Pendapatan Kotor, Biaya Bahan, Laba Bersih).

---

## 9. Roadmap Implementasi (Milestone Plan)

| Milestone | Fokus Pekerjaan | Kriteria Selesai (Definition of Done) |
| :--- | :--- | :--- |
| **M1: Core Loop & Scene** | Scene `House_Interior` (spawn kamar) + transisi ke `Map_01_Kalibaru` + ambil/parkir gerobak. | Pemain bisa bangun, persiapan, keluar rumah, dorong gerobak, pulang, dan tidur. |
| **M2: Cart & Bell System** | Fisika/kecepatan dorong gerobak, tombol bunyi penanda, deteksi radius ke NPC & rumah. | Bunyi gerobak memicu NPC di jalan dan di dalam rumah untuk mendekat. |
| **M3: NPC Home Life & AI** | Sistem *Smart Objects* (pintu, sofa+TV, kasur, meja makan), jadwal harian NPC, dan modifier respons bel. | NPC bisa masuk rumah, duduk di sofa nonton TV, istirahat, tidur, dan keluar beli saat dipanggil lalu pulang lagi. |
| **M4: Traffic & Pacing** | Implementasi `DailyTrafficController`, profil `SLOW/MODERATE/BUSY`, kurva Hari 1–7, dan *anti-streak*. | Jumlah pembeli terasa bertahap dan fluktuatif sesuai konfigurasi JSON. |
| **M5: Narrative & Polish** | Integrasi monolog Hari 1–3, UI rekap harian, optimasi *interior culling*, SFX atmosfer, dan *playtest balancing*. | Durasi 1 hari nyaman (5–8 menit), performa stabil meski banyak NPC di rumah, ekonomi hari sepi tetap *playable*. |