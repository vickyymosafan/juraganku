# Juragan Kawasan 3D — Cinematic, Zero-Clipping Physics & 3D-First UX Implementation Plan

> **For agentic workers:** Execute task-by-task in dependency order. Verify each stage with fresh test/build output before advancing.

**Goal:** Eliminate all 3D clipping/overlaps (large rings, Ojol/vehicle collisions, seated diners, shopkeeper/crew Ruko counters), add a real-time 3D 4-shot beginner intro video + 3-step auto-dismiss onboarding guide, build a 2-tier 3D cinematic construction engine for every build/upgrade action, and refine the HUD into a clean 3D-First layout with a compact Mini NPC Card.

**Architecture:** Modular zero-dependency Three.js `CinematicDirector` (`CatmullRomCurve3` position+target splines) paired with pooled `InstancedMesh` `ConstructionVfx`, Rust `WorldSim` 2D AABB vehicle & parked-obstacle physics, unified surface/seat anchors, and a clean 3D-First HUD + Mini NPC Speech Card.

**Tech Stack:** Rust (`juragan_core`, `web-wasm`, `#![forbid(unsafe_code)]`), `wasm-pack`, TypeScript, Three.js r174, Vite, Web Audio API, Playwright (CraftRig + Cartoonish Visual QA).

## Global Constraints

- Preserve `#![forbid(unsafe_code)]` across all Rust crates.
- Preserve fair-play Anti-AFK (`sessionPaused` freezes simulation and pauses active cutscene timers).
- Maintain universal 60 FPS mobile budget (`<= 140` draw calls in Balanced mode, zero per-frame JS GC allocations in RAF loop).
- Only report directly observed file paths, symbols, and fresh verification output.

---

### Task 1: Rust `WorldSim` 5-Corridor Road Geometry & 2D AABB Collision with Parked Obstacles

**Files:**
- Modify: `rust/juragan_core/src/world_sim.rs`
- Modify: `rust/web-wasm/src/lib.rs`
- Rebuild: `src/wasm_pkg/*` via `wasm-pack build`

**Interfaces:**
- Produces WASM method: `WasmWorldSim::set_parked_obstacle(&mut self, slot: u8, active: bool, x: f32, z: f32, half_len: f32, half_w: f32)`
- Extends `vehicles_buf` stride from `8` to `9` (adding `current_z` at index `base + 8` so Three.js reads smooth lane-yield Z directly from WASM memory).

**Checklist:**
- [ ] Update road constants in `world_sim.rs` to 5 non-overlapping Z corridors (`ROAD_MIN_Z = 7.0`, `ROAD_MAX_Z = 14.2`, `NORTH_SIDEWALK_Z = 5.95`, `NORTH_CURB_WAIT_Z = 6.55`, `EASTBOUND_MOTOR_Z = 8.55`, `EASTBOUND_CAR_Z = 9.85`, `WESTBOUND_CAR_Z = 11.80`, `WESTBOUND_MOTOR_Z = 13.30`, `SOUTH_CURB_WAIT_Z = 14.52`, `SOUTH_SIDEWALK_Z = 15.05`).
- [ ] Add `half_width: f32` and `current_z: f32` to `Vehicle`, plus `parked_obstacles: [ParkedObstacle; 2]` to `WorldSim`.
- [ ] Replace 1D `lane_z` check with 2D AABB lateral+longitudinal overlap avoidance and smooth lane-yield around parked obstacles.
- [ ] Add 2 Rust unit tests: `parked_ojol_and_grosir_never_overlap_moving_traffic` and `same_direction_cars_and_motors_maintain_2d_clearance`.
- [ ] Run `cargo test` (expect 11/11 pass) and rebuild WASM (`npm run build:wasm` or `wasm-pack build --release`).

---

### Task 2: Sync Roadway Visuals, Remove Giant Rings, Fix Seated Diners & Ruko Recessed Storefront Counters

**Files:**
- Modify: `src/scene/world/SpatialLayout.ts`
- Modify: `src/scene/environment.ts`
- Modify: `src/scene/materials.ts` (asphalt centerline alignment)
- Modify: `src/scene/playerProperty.ts`
- Modify: `src/scene/characters.ts`
- Modify: `src/scene/character/DramaStagingSystem.ts`
- Modify: `src/scene/GameScene3D.ts`

**Checklist:**
- [ ] Update `SpatialLayout.ts` & `environment.ts` to match 5-corridor road (`width 7.20m`, `roadCenterZ = 10.60`, yellow divider at `z = 10.85`, Ojol bay at `(-7.6, 7.42)`, Grosir bay at `(7.8, 7.72)`).
- [ ] Remove `hoverRing` from `GameScene3D.ts`, `rushOrder.ring` from `characters.ts`, and ground ring from `DramaStagingSystem.ts` — keep ONLY compact `queueRingsInst` (`0.38–0.52m`) under active customers.
- [ ] Sync `WasmWorldSim.set_parked_obstacle` every frame for active Ojol/VIP rush order (slot 0) and active Grosir drama truck (slot 1), and read `veh[base + 8]` as live `v.group.position.z` & wheel Z.
- [ ] Fix ALL seated diners: move Ruko Warkop & Bakso outdoor furniture out of `bayGroup` (`0.58m`) onto plaza `y = 0.16m`, add open leg frames under Bakso table + bench legs, standardize seat top at `floorY + 0.42m` across Gerobak, Warung Tenda, Ruko Warkop/Bakso, and Taman Warga (`y = 0.185`).
- [ ] Fix ALL sellers & crew: remove `behindCounter: true`; recess Ruko core `shell` by `1.10m` (`shellDepth = 5.70m`) so every unlocked bay has a real interior counter + open service window; place `crewSlots` and `juraganSlot` standing full-bodied behind counters with zero glass/wall clipping.

---

### Task 3: Universal 2-Tier Cinematic Action Engine, 3D Intro Video & Construction VFX

**Files:**
- Create: `src/scene/cinematic/ConstructionVfx.ts`
- Create: `src/scene/cinematic/CinematicDirector.ts`
- Modify: `src/game/audio.ts` (add `buildLoop`, `shutterOpen`, `grandReveal` Web Audio SFX)
- Modify: `src/scene/playerProperty.ts` (expose `stageLayers` & `bayAnchors` for staged construction + rolling door open animation)
- Modify: `src/scene/plots3d.ts` (expose built plot group for staged construction reveal)
- Modify: `src/scene/GameScene3D.ts` (integrate `CinematicDirector`, `ConstructionVfx`, `playIntroTrailer()`, `playActionCinematic()`, QA hook)
- Modify: `src/game/store.ts` & `src/main.ts` (structured `WorldMutationEvent` triggering exact Full/Mini cinematics)

**Checklist:**
- [ ] Implement pooled `ConstructionVfx` (scaffolding `InstancedMesh` + 48 pooled dust/sparkle spheres + animated rolling-shutter door mesh, 0 runtime allocations, clean `dispose()`).
- [ ] Implement `CinematicDirector` using dual `THREE.CatmullRomCurve3` (camera position + look target), smoothstep easing, `OrbitControls` lock/release, auto-cancel Mini Cutscene on pointer drag, and `pause` sync with `sessionPaused`.
- [ ] Wire 4-shot ~14s Intro Video 3D (`playIntroTrailer`) + Full Cutscenes (Cart Buyout, Stage Upgrade 1–4, Buy Plot 1–7, Unlock Stall with rolling door) + Mini Cutscenes (Upgrade Stall, Buy Facility, Hire Crew walk-in, Decor/Theme).

---

### Task 4: HUD 3D-First Declutter, Mini NPC Speech Card & 3-Step Beginner Onboarding

**Files:**
- Modify: `src/game/catalog.ts` (shorten all `STORY_CHAPTERS` dialogues into crisp 1-sentence lines, including Mbak Rara)
- Create: `src/ui/onboardingGuide.ts` (3-step beginner guide pill with auto-dismiss & `localStorage` persistence)
- Modify: `index.html` (cinematic letterbox/caption overlay, beginner guide pill, collapsed-by-default Queue pill, `🎬 Video Panduan` button in Menu)
- Modify: `src/ui/storyUI.ts` (Mini NPC Speech Card layout + direct NPC speaker line on NPC click)
- Modify: `src/ui/hud.ts` (HUD 3D-First behavior, queue default collapsed toggle, close panel on build/unlock/facility/crew so player immediately watches 3D cinematic, onboarding hooks)
- Modify: `src/styles.css` (Mini NPC Card `max-width: 380px`, slim left target card `212px`, collapsed Queue pill, cinematic letterbox & caption bar, zero `backdrop-filter` regressions)

---

### Task 5: Full Verification (Rust Tests, Production Build, 3D Visual QA & CraftRig Playwright QA)

**Checklist:**
- [ ] `cargo test` -> 11/11 pass.
- [ ] `npx tsc --noEmit` & `npm run build` -> exit 0.
- [ ] Start local dev server -> run `cartoonish-visual-qa` screenshots & performance audit covering all 6 test scenarios (hover buyer without giant ring, road & Ojol non-overlap, seated diners Warkop/Bakso/Taman, Ruko sellers/crew behind counters, Mini Mbak Rara card + 3D-First HUD, Intro/Construction cinematic).
- [ ] Close visual QA browser -> run CraftRig `localhost_inspect_responsive`, `localhost_audit_visual_a11y`, and `localhost_run_interaction_scenario` -> confirm 0 errors, 0 contrast violations, 0 layout overflows -> stop dev server.
