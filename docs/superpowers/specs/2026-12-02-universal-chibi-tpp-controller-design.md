# Spesifikasi Desain: Karakter Universal Chibi Juragan Nusantara & Kamera TPP ala GTA VI

- **Tanggal:** 2026-12-02
- **Status:** Draft untuk Review Pengguna
- **Ruang Lingkup:** Modul karakter playable lintas peta (`src/scene/avatar/`) terintegrasi penuh ke **Map 1 (Distrik Kalibaru)**, **Map 2 (Alun-Alun Situbondo)**, dan seluruh peta masa depan di `MapRegistry`.

---

## 1. Tujuan & Pengalaman Pemain

Menghadirkan **1 karakter NPC/avatar lucu universal** (**Chibi Juragan Nusantara**) yang otomatis tersedia di semua peta dan dapat langsung dimainkan layaknya *third-person open-world* (GTA VI-style), tanpa menghilangkan mode kamera manajemen bebas yang sudah ada:

1. **Masuk Peta Langsung di Mode TPP (`tpp-follow`):** Pemain langsung melihat karakter Chibi dari kamera *Third-Person Perspective* (di belakang-atas pundak kanan, bukan POV/First-Person) dan dapat langsung berjalan dengan `WASD`, berlari dengan `Shift`, melompat dengan `Space`, jongkok dengan `C`, berguling/dash dengan `Q`, serta berinteraksi/menyapa dengan `E`.
2. **Toggle Kamera Mulus dengan Tombol `+`:**
   - Menekan `+` (`Equal` / `+` keyboard utama, `NumpadAdd`, atau tombol HUD ringkas) saat berada di **Mode TPP** akan melepas Pointer Lock dan berpindah mulus ke **Kamera Bebas / Orbit (`free-orbit`)** yang dikendalikan mouse seperti biasa.
   - Menekan `+` lagi akan menyimpan posisi Kamera Bebas terakhir dan mengembalikan kamera secara halus ke **Mode TPP** di belakang karakter Chibi.
3. **Pointer Lock ala GTA PC + Dukungan Penuh Mobile/Tablet:**
   - Di desktop pada Mode TPP, klik kanvas mengunci kursor (`canvas.requestPointerLock()`) sehingga gerak mouse langsung memutar kamera 360° mengelilingi karakter tanpa menahan tombol mouse. Tekan `Esc` melepas kursor sementara untuk mengakses HUD; tekan `+` langsung berpindah ke Kamera Bebas sekaligus melepas Pointer Lock.
   - Di layar sentuh (`pointer: coarse`), overlay sentuh ringan (virtual thumbstick kiri + tombol Lompat, Lari, Roll, Interaksi `E`, serta drag area kanan untuk putar kamera) muncul otomatis hanya saat Mode TPP aktif.

---

## 2. Arsitektur Modul (`src/scene/avatar/`)

Seluruh logika karakter, fisika gerak, kamera TPP, dan kontrol sentuh dipusatkan pada satu modul map-agnostic tanpa dependensi pihak ketiga tambahan (`0` package baru, menggunakan `three ^0.174.0` dan `MaterialLibrary` yang sudah ada).

```text
src/scene/avatar/
├── types.ts                # Kontrak tipe: CameraMode, AvatarState, WorldAvatarAdapter, AvatarInteractionTarget
├── CuteAvatarRig.ts        # Mesh prosedural Chibi Juragan Nusantara + animasi prosedural + partikel debu & gelembung emote
├── AvatarLocomotion.ts     # Fisika WASD camera-relative, Shift sprint, Space jump (coyote+buffer), C crouch, Q roll, E interact
├── AvatarCameraRig.ts      # State machine tpp-follow <-> free-orbit (+), Pointer Lock, spring-arm raycast, dynamic FOV, scroll zoom
├── AvatarOverlay.ts        # Badge mode/hint compact + tombol toggle (+) + prompt interaksi [E] + virtual joystick/tombol mobile
└── UniversalAvatarSystem.ts# Fasade orkestrator tunggal yang dipasang di GameScene3D (Map 1) dan SitubondoScene3D (Map 2)
```

### Kontrak Adapter Lintas Peta (`WorldAvatarAdapter`)

Setiap peta cukup menyediakan satu objek adapter ringan (~25–40 baris) tanpa menyalin logika karakter/kamera:

```ts
export interface AvatarObstacleBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  label?: string;
}

export interface AvatarObstacleCircle {
  x: number;
  z: number;
  radius: number;
  label?: string;
}

export interface AvatarInteractionTarget {
  id: string;
  label: string;         // Contoh: "Audit Masjid Al-Abror" / "Sambut Bus Pantura" / "Layani Pembeli"
  position: THREE.Vector3;
  kind: 'building' | 'convoy' | 'customer' | 'stall' | 'generic';
  onInteract: () => void;
}

export interface WorldAvatarAdapter {
  mapId: string;
  spawnPosition: THREE.Vector3;
  spawnYaw: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  getGroundY(x: number, z: number): number;
  getObstacleBoxes(): AvatarObstacleBox[];
  getObstacleCircles(): AvatarObstacleCircle[];
  getCameraCollisionMeshes(): THREE.Object3D[];
  findNearestInteraction(pos: THREE.Vector3, maxRadius: number): AvatarInteractionTarget | null;
  getDefaultFreeCamera(): { position: THREE.Vector3; target: THREE.Vector3 };
  isInteractionBlocked(): boolean; // True jika cutscene aktif atau <dialog> terbuka
  onModeChanged?(mode: 'tpp-follow' | 'free-orbit'): void;
}
```

---

## 3. Desain Karakter: Chibi Juragan Nusantara (`CuteAvatarRig.ts`)

### Proporsi & Visual
- **Tinggi total:** `~1.38 m` (skala serasi dengan trotoar, gerobak, mobil, dan bangunan di Map 1 & Map 2).
- **Hierarki Rig:**
  - `root` (posisi dunia & rotasi yaw)
    - `squashPivot` (skala *squash & stretch* saat melompat dan mendarat)
      - `pelvisGroup` (pantulan langkah + *crouch drop* + *roll pitch*)
        - `torsoGroup`: hoodie/rompi kasual Nusantara berwarna emerald `#175c48` dengan strip krem/emas batik di dada + **ransel kecil (`backpackGroup`)** yang memiliki ayunan inersia pegas (*spring sway*).
        - `headGroup`: kepala chibi bulat proporsional besar (`radius ~0.27 m`), rambut gelap rapi, **topi cap balik warna amber/emas**, sepasang **mata besar ekspresif dengan highlight putih yang berkedip otomatis setiap 2.6–4.8 dtk**, **pipi merona pink lembut**, dan senyum imut.
        - `leftArmPivot` & `rightArmPivot`: lengan kapsul pendek dengan manset hoodie & telapak tangan bulat.
        - `leftLegPivot` & `rightLegPivot`: celana pendek/jogger gelap & sepatu sneakers chunky putih-amber.
  - `contactShadow`: lingkaran gelap transparan lembut yang selalu menempel di `groundY + 0.02` dan mengecil/memudar saat karakter melompat tinggi (memberi persepsi kedalaman lompatan yang jernih).
  - `dustPool`: pool kecil 12 partikel bola puff lembut (tanpa alokasi per frame) untuk kepulan debu langkah sprint, takeoff lompat, pendaratan, dan roll.
  - `emoteBubbleEl`: elemen DOM 3D-projected kecil di atas kepala karakter saat menekan `E` (emote sapaan seperti `"👋 Halo!"`, `"✨ Semangat!"`, `"☕ Ngopi yuk!"`) yang otomatis menghilang setelah `1.6 dtk`.

### Mesin Status Animasi Prosedural (`AvatarAnimState`)
| Status | Pemicu | Gerak Prosedural |
| :--- | :--- | :--- |
| `idle` | Diam di tanah | Napas lembut, mata berkedip periodik, kepala menengok kanan-kiri perlahan, lengan rileks. |
| `walk` | `WASD` (`3.8 m/s`) | Ayunan kaki-tangan berlawanan ceria, pantulan badan ringan, ransel ikut bergoyang, badan memutar mulus ke arah gerak. |
| `sprint` | `WASD + Shift` (`7.2 m/s`) | Badan condong ke depan (`+0.22 rad`), frekuensi langkah cepat, lengan menekuk enerjik, kepulan debu kaki berkala, FOV kamera melebar halus (`+5°`). |
| `jump_up` / `fall` | `Space` di tanah (`vy = 7.4 m/s`, `g = 21 m/s²`) | *Stretch* vertikal `(0.88, 1.18, 0.88)` saat lepas landas, lutut/kaki menekuk ceria, tangan terangkat; saat mendarat *squash* empuk `(1.18, 0.82, 1.18)` + puff debu. Mendukung *coyote time* `0.12 s` dan *jump buffer* `0.12 s`. |
| `crouch` | `C` (toggle atau tahan — diputuskan **toggle `C`** agar nyaman di keyboard tanpa pegal) | Tinggi badan turun (`-0.24 m`), lutut menekuk, jalan mengendap pelan (`2.1 m/s`), siluet lucu. Otomatis keluar jongkok saat menekan `Shift` atau `Space`. |
| `roll` | `Q` (`0.42 s`, kecepatan dorong `9.5 m/s`, cooldown `1.1 s`) | Guling/dash cepat ke arah gerak (rotasi pitch `360°` penuh pada `pelvisGroup`) + jejak debu singkat, bebas terjebak bangunan berkat resolusi kolisi di tiap sub-step. |
| `emote` | `E` tanpa target interaksi di radius `4.0 m` | Tangan kanan melambai ceria + lompatan kecil + gelembung sapaan selama `1.2 s` (langsung terbatalkan jika pemain menekan `WASD`/`Space`/`Q`). |

---

## 4. Sistem Kamera TPP & Toggle `+` (`AvatarCameraRig.ts`)

### Dua Mode Kamera & Transisi
1. **Mode Awal: `tpp-follow` (Kamera TPP — Default saat masuk peta)**
   - **Posisi Ideal Kamera:** Koordinat sferis mengelilingi titik bahu karakter (`shoulderOffset`: sedikit ke kanan `0.38 m` dan tinggi `1.28 m` ala GTA VI over-the-shoulder, sehingga badan karakter Chibi selalu terlihat utuh di layar dan pandangan ke depan tetap terbuka lebar).
   - **3 Preset Jarak TPP (via Mouse Scroll):** Dekat `4.2 m`, Sedang `5.8 m` (default), Jauh `8.4 m`.
   - **Pitch & Yaw:** Yaw 360° bebas; Pitch dibatasi `[0.12 rad, 1.18 rad]` agar kamera tidak menembus tanah maupun terbalik di atas kepala.
   - **Damping Halus:** Interpolasi posisi kamera dan titik `lookAt` memakai `1 - Math.exp(-lambda * dt)` (frame-rate independent).
   - **Spring-Arm Anti-Tembus Tembok:** Memancarkan `THREE.Raycaster` dari titik bahu karakter ke posisi ideal kamera terhadap `adapter.getCameraCollisionMeshes()`. Jika mengenai tembok/bangunan pada jarak `< idealDistance`, jarak kamera ditarik maju dengan margin aman `0.45 m`.
   - **Dynamic FOV Sprint:** Saat karakter berlari (`sprint`), FOV melebar mulus `+5°` dan kembali normal saat melambat.
   - **Pointer Lock Penuh ala GTA PC:**
     - Pada perangkat desktop di Mode TPP, klik pada `<canvas>` memanggil `canvas.requestPointerLock()` (dan tidak memicu raycast klik bangunan/pembeli pada klik masuk Pointer Lock agar interaksi tetap bersih).
     - Saat `document.pointerLockElement === canvas`, event `mousemove` (`e.movementX`, `e.movementY`) langsung memutar yaw & pitch kamera TPP.
     - Browser memblokir Pointer Lock otomatis sebelum ada klik pengguna; maka saat pertama kali masuk peta, kamera sudah langsung dalam mode TPP + `WASD`/`Space`/`Shift` langsung berfungsi, dan sebuah kapsul petunjuk tipis di HUD menampilkan: `🎮 TPP · Klik kanvas putar kamera · [+] Bebas`.
     - Jika user menekan `Esc`, Pointer Lock lepas sehingga kursor bisa mengklik tombol HUD/modal tanpa keluar dari mode TPP. Klik kanvas lagi akan mengunci mouse kembali.
2. **Mode Kedua: `free-orbit` (Kamera Bebas / Orbit)**
   - Dipicu dengan menekan **`+`** (`e.key === '+'`, `e.code === 'NumpadAdd'`, atau `e.code === 'Equal'` saat tidak mengetik di input) atau klik tombol kapsul kamera di HUD.
   - Otomatis memanggil `document.exitPointerLock()` jika aktif.
   - Mengaktifkan kembali `OrbitControls` (`controls.enabled = true`) dan mengembalikan kamera secara mulus ke posisi bebas terakhir (atau posisi overview peta default pada perpindahan pertama).
   - Di mode ini, mouse sepenuhnya mengendalikan `OrbitControls` (drag putar, klik kanan pan, scroll zoom, klik gedung/pembeli seperti semula), sementara karakter Chibi tetap terlihat di peta dalam animasi *idle* ceria.
   - Menekan **`+`** lagi menyimpan posisi `OrbitControls` saat ini (snapshot `position` & `target`), menonaktifkan `OrbitControls`, dan menggeser kamera kembali mulus ke **Mode TPP** di belakang karakter Chibi!

### Interaksi dengan Cutscene, Modal & QA Mode
- **Modal `<dialog>` terbuka:** Input keyboard avatar otomatis dipause dan Pointer Lock otomatis dilepas (`exitPointerLock()`).
- **Cutscene Map 1 (`isCinematicActive()`):** Selama intro trailer / mutasi bangunan Map 1 aktif, `CinematicDirector` memegang kamera; tepat setelah selesai, kamera mendarat mulus ke mode aktif (`tpp-follow`).
- **QA URL Overrides (`?qaView=...` / `?qaStage=...`):** Jika URL menyertakan `?qaView=...` (dipakai Craftrig audit overview peta), mode awal dapat menghormati preset QA agar pengujian otomatis tetap deterministik, sementara `?qaAvatar=tpp` dan helper `window.__AVATAR_QA__` tersedia khusus untuk audit visual & fungsional mode TPP!

---

## 5. Integrasi Adapter Kedua Peta & Peta Masa Depan

### Map 1 — Distrik Kalibaru ([GameScene3D.ts](file:///d:/portfolio-project-2026/juraganku/src/scene/GameScene3D.ts))
- **Spawn:** Trotoar utara depan Gerobak/Warung/Ruko (`x = -3.4, z = 6.0`, menghadap jalan `yaw = 0`).
- **Ground Height:** Langsung memakai `getSurfaceHeight(x, z, store.state.propertyStage)` dari [SpatialLayout.ts](file:///d:/portfolio-project-2026/juraganku/src/scene/world/SpatialLayout.ts) (trotoar, jalan aspal, ramp kerb, plaza, beranda ruko).
- **Kolisi & Batas:**
  - Batas kota `x ∈ [-32, 32]`, `z ∈ [-23, 30]`.
  - Zona sungai Kalibaru (`z ∈ [15.7, 26.4]`) diblok kecuali di atas bentang jembatan (`|x| <= 3.6` saat jembatan terbuka, atau pagar tepi sungai saat belum terbuka) agar karakter tidak berjalan di atas air.
  - Kolisi rintangan tiang APILL & planter dari `STATIC_OBSTACLES` + kotak bangunan utama sesuai `propertyStage`.
- **Interaksi `E` terdekat (`radius 4.2 m`):**
  - Pelanggan antrean terdekat → langsung layani pesanan (`serve`).
  - Jika tidak ada antrean dekat dan berada di depan lapak/ruko → buka panel Kasir/Lapak.
  - Selain itu → jalankan emote sapa lucu!

### Map 2 — Alun-Alun Situbondo ([SitubondoScene3D.ts](file:///d:/portfolio-project-2026/juraganku/src/maps/situbondo/SitubondoScene3D.ts))
- **Spawn:** Plaza Promenade Utara dekat Monumen Garuda (`x = 0, z = -43.0`, menghadap Alun-Alun `yaw = 0`).
- **Ground Height:** Elevasi presisi dari [SitubondoSpatial.ts](file:///d:/portfolio-project-2026/juraganku/src/maps/situbondo/SitubondoSpatial.ts) (jalan aspal `0.08`, trotoar & alun-alun `0.16`, lapangan rumput `0.12`).
- **Kolisi & Batas:**
  - Batas kota `x ∈ [-98, 94]`, `z ∈ [-86, 92]`.
  - Kolisi otomatis diturunkan dari seluruh daftar `SITUBONDO_BUILDINGS` (kecuali area terbuka walkable seperti `B01` Promenade Utara — hanya pedestal Monumen Garuda `(0, -37)` yang diberi collider lingkaran `r = 2.6`, `B02` Taman BMX, `B03` Lapangan Sepak Bola, dan `B22` Kanal yang diberi collider kanal air khusus `x ∈ [-80, -72]` kecuali dua jembatan penyeberangan sesuai koordinat `SitubondoRoads.ts`).
  - Kolisi lingkaran pulau tengah Bundaran Situbondo `(48, -52, r = 4.5)`.
- **Interaksi `E` terdekat (`radius 5.5 m`):**
  - Bus Wisata Pantura aktif terdekat → langsung sambut konvoi (`welcomeConvoy`)!
  - Salah satu dari 22 bangunan nyata (`B01`–`B22`) terdekat → langsung audit & buka detail gedung tersebut!
  - Selain itu → emote sapa ramah ke pengunjung Alun-Alun!

---

## 6. Desain UI/UX Compact & Responsif 4 Layar (`AvatarOverlay.ts`)

Menjaga standar hasil audit Craftrig sebelumnya (0 overflow, 0 oklusi, kontras WCAG AA/AAA light & dark, font `>= 11.2px`):

- **Tombol Toggle Kamera Ringkas di HUD (Semua Layar):**
  - Satu pil kecil `🎮 TPP` / `🎥 Bebas` (dengan badge pintasan `+` di desktop) terintegrasi rapi tanpa mengganggu topbar atau memotong judul.
- **Hint & Prompt Interaksi `E`:**
  - Pil mungil non-blokir di atas dock bawah saat ada target interaksi dekat: `[E] Audit Masjid Agung Al-Abror` atau `[E] Sambut Bus Pantura!` (di mobile bisa langsung diketuk!).
  - Saat mode TPP aktif di desktop & Pointer Lock belum aktif, tampilkan bar hint sangat tipis di atas dock: `WASD Jalan · Shift Lari · Space Lompat · C Jongkok · Q Dash · Klik kanvas putar mouse · [+] Kamera Bebas` (otomatis menyusut lebih ringkas setelah Pointer Lock aktif).
- **Kontrol Sentuh Khusus Mobile/Tablet (`pointer: coarse` + Mode TPP aktif):**
  - Kiri bawah (di atas dock): Virtual Joystick transparan (`96×96 px`, deadzone halus, drag jauh otomatis sprint).
  - Kanan bawah (di atas dock): Cluster 3–4 tombol bulat ergonomis (`>= 44×44 px`): **Lompat (`⬆️`)**, **Lari (`⚡`)**, **Dash (`💨`)**, dan tombol **Interaksi (`✋`)** saat dekat objek.
  - Saat berpindah ke Mode Kamera Bebas (`+` / tombol HUD), seluruh kontrol sentuh TPP langsung disembunyikan agar kanvas 3D tetap bersih.

---

## 7. Rencana Pengujian & Verifikasi (MCP Craftrig + Build)

1. **Typecheck & Build:** `npm run build` (`tsc --noEmit && vite build`) wajib exit `0` tanpa warning tipe atau kebocoran memori GPU (`dispose()` bersih saat pindah Map 1 ↔ Map 2).
2. **Audit Responsif MCP Craftrig (`localhost_inspect_responsive`):** Verifikasi **0 overflow & 0 out-of-bounds** pada Mobile (`360×740`, `390×844`), Tablet (`768×1024`, `1024×768`), Laptop (`1280×800`), dan PC (`1920×1080`) di kedua map (baik Mode TPP maupun Kamera Bebas).
3. **Audit Visual & A11y (`localhost_audit_visual_a11y`):** Verifikasi **0 pelanggaran kontras (light + dark)**, **0 axe WCAG**, **0 oklusi**, **0 teks `< 11px`**, dan **reduced-motion**.
4. **Skenario Interaksi (`localhost_run_interaction_scenario`):** Uji tombol `+` berpindah `TPP ↔ Bebas`, gerak `WASD` + `Shift` + `Space` + `C` + `Q` mengubah koordinat & status karakter, interaksi `E` membuka detail gedung/sambut bus, serta perpindahan Map 1 ↔ Map 2 tetap memunculkan karakter Chibi tanpa error konsol.
