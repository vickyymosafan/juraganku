# Design Spec: Multi-Map Architecture & Map Alun-Alun Situbondo (REA + Context7 + Craftrig)

**Date:** 2026-12-02  
**Craftrig Plan ID:** `9f1e6c75-11bc-4721-89c0-341a49055526`  
**Reference Coordinates:** Alun-Alun Situbondo (`-7.70595, 114.0057083`, Kel. Dawuhan, Kab. Situbondo, Jawa Timur)

## 1. Change Boundaries & Zero-Touch Contract

- **Preserved Existing Map (`kalibaru`):** All files powering *Distrik Kalibaru* (`src/game/store.ts`, `src/game/catalog.ts`, `src/scene/GameScene3D.ts`, `src/scene/environment.ts`, `src/scene/playerProperty.ts`, `src/scene/plots3d.ts`, `src/ui/hud.ts`, `src/ui/panels.ts`, `src/ui/storyUI.ts`, `rust/juragan_core/**`, `rust/web-wasm/**`) remain intact with zero gameplay teardown. Save keys `juragan_kawasan_3d_save_v2` and `juragan_kawasan_3d_save_v2_backup` are untouched.
- **Extensible Multi-Map Registry (`src/maps/registry.ts`):** Manages registered city maps (`kalibaru`, `situbondo`, and future maps), handles clean WebGL canvas & GPU disposal when switching maps (Context7: `InstancedMesh.dispose()`, `ResourceTracker`, renderer disposal), and persists selection in `juragan_active_map_v1` (with `?map=<id>` query override).
- **New Map Module (`src/maps/situbondo/`):** Self-contained 3D environment, 8 real roads + Bundaran + Saluran Irigasi Bantongan, 22 REA-audited real buildings (`B01`–`B22`), live LHT Pantura/Bundaran traffic + clickable Pantura tourist buses, dedicated `SitubondoStore` (`juragan_situbondo_save_v1`), 5-chapter *Revitalisasi & Festival Kota Santri Situbondo* story, and dedicated responsive HUD (`#situbondo-hud-layer`).

## 2. Road, Roundabout & Canal Spatial Contract (`SitubondoSpatial.ts`)

Local XZ grid aligned to the Alun-Alun square (True North rotated `-14°`, proportional scale `1 : 1.6`, center `(0, 0, 0)`):
- `R01` Jl. Achmad Yani / Jl. Pantura: `z = -52`, width `10.5m` (4-lane divided LHT arterial)
- `R02` Bundaran Alun-Alun Situbondo: `(48, -52)`, outer diameter `18m`, island `9m`
- `R03` Jl. KH. Wahid Hasyim: `x = -46`, width `6.8m` (West border, `z` from `-52` to `+50`)
- `R04` Jl. A. Jakfar: `x = +46`, width `7.2m` (East border from Bundaran `z = -52` to `z = +50`, then angles SE)
- `R05` Jl. Kartini: `z = +50`, width `7.0m` (South border, fronting Gazebo Upacara & Pendopo)
- `R06` Jl. Sucipto: `x = +48`, `z < -61`, width `6.6m` (North corridor from Bundaran)
- `R07` Jl. Hasanudin: `x > +57`, `z = -43`, width `5.0m` (East frontage along Ex-Stasiun Situbondo Kota)
- `R08` Jl. Cendrawasih: `x = +50`, `z > +54`, width `6.0m` (South-East commercial avenue)
- `W01` Saluran Irigasi Bantongan: `x = -76`, water width `6.5m` (N–S canal with 2 road bridges at `z = -52` and `z = +46`)

## 3. Complete 22-Building Inventory (`B01`–`B22`, REA-Audited)

- **Zona 1 (Alun-Alun Inti):** `B01` Promenade Utara & Monumen Garuda Pancasila, `B02` Taman BMX & Lapangan Terbuka Utara, `B03` Taman Rindang Timur Laut, `B04` Lapangan Rumput Utama (upgradeable Pasar Malam & Lampion), `B05` Gazebo Situbondo / Panggung Upacara, `B06` Tugu Bundaran Alun-Alun.
- **Zona 2 (Sisi Barat / Jl. KH. Wahid Hasyim):** `B07` Masjid Agung Al-Abror Situbondo (kubah hijau `LatheGeometry` + pola bintang hijau-putih atap + 2 menara), `B08` SD Islam Al-Abror, `B09` Rasio Kopi Situbondo & Pentol Bakar Arief, `B10` Kompleks DGR Canary, TradiSea & Pos PAUD Matahari.
- **Zona 3 (Barat Kanal Bantongan):** `B11` Jembatan & Talud Saluran Irigasi Bantongan, `B12` Bank BRI KC Situbondo (skylight atap paralel + fasad biru BRI), `B13` Kantor SATPOL-PP Kab. Situbondo & SDN 6 Dawuhan.
- **Zona 4 (Sisi Selatan / Jl. Kartini):** `B14` Pendopo Kabupaten Situbondo (driveway melengkung `ShapeGeometry` + taman bundar + Joglo Tajug 2 tingkat), `B15` Dinas Perpustakaan & Kearsipan, `B16` Blok Tenggara (`Es Teh Indonesia`, `Rocket Chicken`, `Apotek Cendrawasih`, `Apotek Diponegoro`).
- **Zona 5 (Sisi Timur / Jl. A. Jakfar & Jl. Hasanudin):** `B17` Rumah Tahanan Negara Klas IIB Situbondo (4 sayap persegi kolonial + courtyard lapangan biru-oranye + menara sudut), `B18` Ex-Stasiun Situbondo Kota (gaya Indische Staatsspoorwegen + rel heritage + `Seblak Rakyat`), `B19` Rusibon Car Wash & Belikopi Situbondo.
- **Zona 6 (Sisi Utara / Pantura & Jl. Sucipto + Lingkar Luar):** `B20` Pegadaian Situbondo & Deret Kios Pantura (`Ayam Geprek Cendrawasih`, `Toko Kue LANA/Fortun`, `Umayumcha Situbondo`), `B21` Blok Kuliner Jl. Sucipto (`Depot Sari Asih`, `RM Padang Pagi Sore`, `Tea Break`, `Zibond Barbershop`, `Seblak PapaNdut`), `B22` Permukiman Dawuhan Lingkar Luar (`InstancedMesh`) + Horizon Gunung Ringgit/Baluran.

## 4. Distinct Gameplay Logic & 5-Chapter Story (Option A Approved)

- **3 Core Metrics:** `kasKoperasi` (Rp), `keramaianPantura` (0–100), `harmoniSantri` (0–100).
- **Interactive Loops:**
  1. Welcome incoming **Bus Wisata / Konvoi Pantura** (3D clickable buses on Jl. Achmad Yani / Bundaran) to bring tourist inflows & koperasi revenue.
  2. Click any of the **22 real buildings** in 3D (or via the 22-Building Audit/Directory panel) to inspect its real-world role and fund/upgrade **8 Revitalization Projects** (visible 3D architectural upgrades on Promenade, Taman BMX, Gazebo Stage, Pantura Culinary Corridor, Rasio Kopi/Pentol Bakar corner, Ex-Stasiun Heritage Gallery, Perpustakaan Outdoor Reading Park, and Lapangan Pasar Malam Lantern Festival).
  3. Respond to **8 Situbondo Civic & Policy Decisions** (Pendopo permits, Masjid Al-Abror prayer-time acoustic harmony, SATPOL-PP Pantura parking order, Rutan Klas IIB UMKM craft showcase, Perpustakaan literacy festival, etc.).
  4. Dynamic **Time-of-Day Rhythm** (Pagi / Siang / Sore / Magrib–Malam) affecting lighting, Masjid dome/minaret lights, streetlamp halos, and visitor surges + triggerable **Festival Kota Santri**!
- **5 Story Chapters:** Bab 0 (*Kota Lintasan Pantura*) → Bab 1 (*Denyut Sore Taman BMX & Kuliner*) → Bab 2 (*Harmoni Kota Santri & Jejak Stasiun*) → Bab 3 (*Poros Budaya Jl. Kartini & Izin Pendopo*) → Bab 4 (*Festival Akbar Kota Santri Pancasila*).
