# Universal 60 FPS Architecture (Rust WASM + Three.js + Zero-Thrash DOM) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate the 11 FPS mobile bottleneck and achieve smooth 50–60 FPS on mobile and 60–120 FPS on tablets, laptops, and desktop PCs with zero loss of visual fidelity across all 3D stages and HUD panels.

**Architecture:** Five-pillar zero-visual-loss overhaul: (1) Rust `#![forbid(unsafe_code)]` zero-copy linear memory telemetry (`step_fast(dt) -> dirty_mask`) replacing 60Hz `JSON.parse` and `0.25s` synchronous `localStorage` thrashing; (2) Pure-Rust `WasmWorldSim` computing pedestrian AI, APILL state machine, LHT vehicles, 80 coin particles, and 132 `f32` `Matrix4` transforms written directly into WASM memory; (3) `StaticBatcher.ts` collapsing 636+ static meshes into `< 55` draw calls with frozen matrices (`matrixAutoUpdate = false`); (4) Single-pass hardware 4× MSAA direct rendering + 1-draw-call `GlowHaloSystem.ts` for default mode (plus 4× MSAA RenderTarget & half-res Bloom in Ultra mode) + Adaptive DPR Governor; (5) Zero-thrash persistent customer order bubble DOM nodes & compositor-friendly frosted HUD gradients replacing `backdrop-filter: blur()`.

**Tech Stack:** Rust (`juragan_core`, `juragan_web_wasm`, `wasm-bindgen 0.2.130`), Three.js r174 WebGL2 (`BufferGeometryUtils`, `InstancedMesh`, `EffectComposer`), TypeScript 5.7, Vite 6.2.

## Global Constraints

- Maintain `#![forbid(unsafe_code)]` in both `rust/juragan_core` and `rust/web-wasm` (use `.as_ptr() as usize` safe slice pointers).
- Zero visual fidelity regression: preserve Procedural HDRI (`Sky` + `PMREMGenerator`), `ACESFilmicToneMapping`, `PCFShadowMap`, wet PBR road reflections, 9 Indonesian storefronts, branching foliage trees, sculpted `AnimationMixer` hero actors, and Live 3D Drama Warga.
- Keep Rust WASM Anti-AFK `sessionPaused` gating and fair 1x simulation untouched.
- Never run `git push`.

---

### Task 1: Upgrade Rust Release Profile & Safe Zero-Copy Telemetry (`juragan_core` + `web-wasm`)

**Files:**
- Modify: `rust/web-wasm/Cargo.toml:18-21`
- Modify: `rust/juragan_core/src/store.rs:106-125, 376-380, 895-1028`
- Modify: `rust/web-wasm/src/lib.rs:65-115`
- Test: `rust/juragan_core/src/store.rs` (built-in unit test module)

**Interfaces:**
- Produces on `WasmGameStore`:
  - `pub fn step_fast(&mut self, dt: f64) -> u32` (returns dirty bitmask: `1=clock/hud`, `2=orders_list`, `4=full_state`, `8=events`, `16=request_save`)
  - `pub fn telemetry_ptr(&self) -> usize`, `pub fn telemetry_len(&self) -> usize` (20 `f64` values: `[hour, cash, reputation, day, month, level, xp, xp_to_next, combo_count, combo_timer, flash_sale_timer, flash_sale_cooldown, viral_boost_timer, session_paused, sound_enabled, story_chapter, property_stage, order_count, unresolved_events, claimable_missions]`)
  - `pub fn order_progress_ptr(&self) -> usize`, `pub fn order_progress_len(&self) -> usize` (`order_count * 4` `f32` values: `[patience_pct, serve_pct, is_serving_flag, slot_index]`)
  - `pub fn take_events_json(&mut self) -> String`, `pub fn take_orders_json(&mut self) -> String`, `pub fn refresh_telemetry(&mut self)`
  - Preserves existing `take_sync_json` and `update_and_sync` for backward compatibility!

- [ ] **Step 1: Write failing Rust unit test for `GameStore` `update_fast_dirty_flags` (dirty mask separates clock ticks from full-state mutations)**
- [ ] **Step 2: Run `cargo test` inside `rust/juragan_core` to confirm failing test**
- [ ] **Step 3: Upgrade `rust/web-wasm/Cargo.toml` (`opt-level = 3`, `lto = "fat"`, `codegen-units = 1`, `panic = "abort"`), remove `0.25s` forced `self.emit()` in `store.rs`, add `dirty_flags` tracking in `store.rs`, and implement safe linear-memory `telemetry` & `order_progress` buffers in `rust/web-wasm/src/lib.rs`**
- [ ] **Step 4: Run `cargo test` inside `rust/juragan_core` and verify all tests pass with 0 clippy warnings**

---

### Task 2: Build Pure-Rust `WasmWorldSim` Linear-Memory 3D Physics & Matrix Engine

**Files:**
- Create: `rust/juragan_core/src/world_sim.rs`
- Modify: `rust/juragan_core/src/lib.rs:1-11`
- Modify: `rust/web-wasm/src/lib.rs`
- Test: `rust/juragan_core/src/world_sim.rs` (unit tests for crosswalk, LHT stop lines, collision avoidance, coin physics)

**Interfaces:**
- Produces in `juragan_core::world_sim`:
  - `pub struct WorldSim` with `12` pedestrians, `6` LHT vehicles, APILL pelican traffic light state machine, and `80` pooled coins, matching `SpatialLayout.ts` exact coordinates.
  - Pre-allocated `f32` column-major `Matrix4` buffers (`Vec<f32>`): `ped_torso`, `ped_pelvis`, `ped_head`, `ped_hair_short`, `ped_hair_hijab`, `ped_upper_arm`, `ped_forearm`, `ped_thigh`, `ped_shin`, `ped_shoe`, `coins`.
  - Pre-allocated `f32` compact telemetry: `vehicles` (`6 * 6`: `[x, y, wheel_rot_z, speed, is_braking, dir]`), `traffic` (`8`: `[phase_code, phase_timer, ped_waiting, crosswalk_ped, crosswalk_veh, stopped_veh, min_gap, blink_on]`).
  - Methods: `new()`, `step(dt: f32, elapsed: f32)`, `spawn_coin_burst(x, y, z, count)`, `setup_qa_scenario(mode: u8)`, `force_apill_phase(phase: u8)`.
- Exposed via `WasmWorldSim` in `rust/web-wasm/src/lib.rs` with safe `.as_ptr() as usize` getters for every buffer (`0` unsafe code!).

- [ ] **Step 1: Create `rust/juragan_core/src/world_sim.rs` with unit tests for APILL cycle, LHT Eastbound/Westbound separation, curb safety clamp, vehicle safe following gap, and column-major matrix sanity**
- [ ] **Step 2: Run `cargo test` inside `rust/juragan_core` and verify tests fail before completion or pass once module is wired**
- [ ] **Step 3: Expose `WasmWorldSim` in `rust/web-wasm/src/lib.rs`, build `npm run build:wasm` (`cargo build --release` + `wasm-bindgen`)**
- [ ] **Step 4: Verify generated `src/wasm_pkg/juragan_web_wasm.d.ts` exports both `WasmGameStore` zero-copy methods and `WasmWorldSim` pointer getters**

---

### Task 3: Wire Zero-Copy WASM Memory Bridge into `GameStore`, `main.ts` & `DistrictCharacters`

**Files:**
- Create: `src/game/wasmMemory.ts`
- Modify: `src/game/store.ts`
- Modify: `src/main.ts`
- Modify: `src/scene/trafficLight.ts`
- Modify: `src/scene/characters.ts`

**Interfaces:**
- Consumes: `InitOutput.memory` (`WebAssembly.Memory`), `WasmGameStore.step_fast`, `WasmWorldSim` buffer getters.
- Produces: `WasmMemoryHelper` (`f64View(ptr, len)`, `f32View(ptr, len)` safe across WASM buffer growth), `GameStore.update(dt)` using `step_fast` (`0` JSON per normal tick!), `onFastHudTick` lightweight callback, decoupled 15s idle auto-save, `TrafficLightSystem.syncVisualsFromCode()`, and `DistrictCharacters` copying WASM matrices directly via `inst.instanceMatrix.array.set(view)` + 30 Hz ambient `AnimationMixer` step.

- [ ] **Step 1: Create `src/game/wasmMemory.ts` handling buffer detachment detection cleanly**
- [ ] **Step 2: Upgrade `src/game/store.ts` & `src/main.ts` to capture `wasmOutput.memory`, run `step_fast(dt)`, dispatch `onFastHudTick` without `JSON.parse`, and move periodic save to `15s` `requestIdleCallback`**
- [ ] **Step 3: Upgrade `src/scene/trafficLight.ts` & `src/scene/characters.ts` to drive pedestrians, vehicles, APILL lights, and 80 coins directly from `WasmWorldSim` (`DynamicDrawUsage` + `array.set` zero-allocation memcpy), plus 30 Hz throttling on ambient background `AnimationMixer` actors**

---

### Task 4: Three.js Static Material Batcher (`< 55` Draw Calls) & Shader Optimization

**Files:**
- Create: `src/scene/engine/StaticBatcher.ts`
- Modify: `src/scene/materials.ts`
- Modify: `src/scene/environment.ts`
- Modify: `src/scene/playerProperty.ts`
- Modify: `src/scene/plots3d.ts`

**Interfaces:**
- Produces `batchStaticGroup(root: THREE.Object3D, matsToDisposeTracker?: THREE.BufferGeometry[])`: merges static `THREE.Mesh` leaves sharing `(material.uuid, castShadow, receiveShadow, vertexColors)` using `BufferGeometryUtils.mergeGeometries`, preserves `InstancedMesh`, `userData.pick`, `userData.dynamic`, and freezes static `matrixAutoUpdate = false`.
- Optimizes `matAsphalt` and `matAsphaltSide` in `materials.ts` (`MeshStandardMaterial` tuned for identical wet puddle reflections under Procedural HDRI without `MeshPhysicalMaterial` double-BRDF overdraw on 50% of screen pixels) and caches `carPaint(color)` materials.

- [ ] **Step 1: Write `src/scene/engine/StaticBatcher.ts` with attribute normalization (`position`, `normal`, `uv`), index stripping, `mergeGeometries`, group pruning, and `matrixAutoUpdate = false`**
- [ ] **Step 2: Optimize `materials.ts` asphalt & shared vehicle paint cache while preserving wet puddle reflections and HDRI specular sheen**
- [ ] **Step 3: Apply `batchStaticGroup()` inside `environment.ts`, `playerProperty.ts` (before pop scaling), and `plots3d.ts` (on static unowned plots and static built plots)**

---

### Task 5: Single-Pass 4× MSAA Pipeline + `GlowHaloSystem.ts` + Adaptive DPR Governor

**Files:**
- Create: `src/scene/engine/GlowHaloSystem.ts`
- Modify: `src/scene/postfx/PostProcessingPipeline.ts`
- Modify: `src/scene/GameScene3D.ts`

**Interfaces:**
- `GlowHaloSystem`: 1 draw call `THREE.Points` with soft procedural radial gradient canvas/shader sprites placed at PJU streetlamps, Taman bollards, Ruko porch lamps, neon signs, and Fairy Lights (`AdditiveBlending`, `depthWrite: false`), updating opacity/blackout visibility uniformly per frame.
- `PostProcessingPipeline`:
  - `'low'` & `'balanced'` (default for all devices): **1-Pass direct `renderer.render(scene, camera)`** using native WebGL2 4× MSAA (`antialias: true`) + `ACESFilmicToneMapping`.
  - `'ultra'`: WebGL2 `samples: 4` `HalfFloatType` `WebGLRenderTarget` (eliminating 3-pass `SMAAPass`) + Half-Resolution `UnrealBloomPass` + `0.75×` `GTAOPass` + `OutputPass`.
- Adaptive DPR Governor inside `GameScene3D.ts`: detects device class for crisp default DPR ceiling (`<= 1.25` mobile, `<= 1.35` tablet, `<= 1.5` desktop), steps DPR smoothly down (`min 0.85`) if rolling FPS `< 42`, recovers if `> 55`. Smart shadow throttling (`shadowUpdateInterval = 0.5s` balanced, `1/15s` ultra).

- [ ] **Step 1: Create `src/scene/engine/GlowHaloSystem.ts` and populate halos from `environment.ts` / `playerProperty.ts` coords**
- [ ] **Step 2: Upgrade `PostProcessingPipeline.ts` to 1-pass direct default + 4× MSAA half-res Bloom in Ultra**
- [ ] **Step 3: Enable native `antialias: true` on `WebGLRenderer`, integrate `GlowHaloSystem`, Adaptive DPR Governor, and smart shadow throttling in `GameScene3D.ts`**

---

### Task 6: Zero-Thrash DOM Order Bubbles, Compositor-Safe HUD CSS & Cached HUD Sync

**Files:**
- Modify: `src/scene/GameScene3D.ts:640-725`
- Modify: `src/ui/hud.ts`
- Modify: `src/styles.css`

**Interfaces:**
- `BubbleNode` in `GameScene3D.ts`: persistent DOM nodes updated via dirty integer checks (`lastPosX`, `lastPosY`, `lastPct`, `lastStateKey`, cached `estTotalStr`) — **0 `innerHTML`/sec**.
- `HudController`: cached DOM references + `syncFastHud()` called on `DIRTY_CLOCK_HUD` (updates clock/bars only when minute or integer percentage changes!) vs `syncHud()` only on `DIRTY_FULL_STATE`.
- `src/styles.css`: remove `backdrop-filter: blur(...)` from persistent canvas overlays (`topbar`, `mobile-quick-bar`, `quest-guide`, `queue-strip`, `dock`, `cutscene-overlay`, `missions-summary-bar`) and replace with high-clarity frosted translucent gradient panels (`will-change` only where appropriate).

- [ ] **Step 1: Upgrade `GameScene3D.updateProjectedOverlays()` to persistent `BubbleNode` updates (0 `innerHTML`/sec)**
- [ ] **Step 2: Remove `backdrop-filter: blur` over live WebGL canvas in `src/styles.css` while preserving glassmorphism look**
- [ ] **Step 3: Cache DOM nodes and add `syncFastHud()` in `src/ui/hud.ts`**

---

### Task 7: End-to-End Verification (Rust Tests, Build, Multi-Angle 3D Visual Audit & CraftRig Quality Gate)

- [ ] **Step 1: Run `cargo test` in `rust/juragan_core`, `npm run build:wasm`, and `npm run build` (`0` errors)**
- [ ] **Step 2: Run CraftRig dev server (`localhost_ensure_dev_server` + `localhost_wait_for_ready`)**
- [ ] **Step 3: Run `cartoonish-visual-qa` on multiple stages/cameras (Stage 0 Gerobak, Stage 2 Ruko + Drama, Taman Warga, Sungai Malam + Glow Halos, Stage 4 Menara Ultra) and verify draw calls `< 65`, `0` JSON/innerHTML frame thrashing, and 100% visual fidelity**
- [ ] **Step 4: Run CraftRig `localhost_inspect_responsive` (`360–1440px`), `localhost_audit_visual_a11y` (`light` & `dark`), and `localhost_run_interaction_scenario`**
- [ ] **Step 5: Record evidence, close all CraftRig tasks & checkpoints, evaluate quality gate → `status: pass`**
