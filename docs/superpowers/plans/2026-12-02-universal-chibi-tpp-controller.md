# Universal Chibi Avatar & GTA-Style TPP Controller Implementation Plan

> **For agentic workers:** Executing inline in this session task-by-task with verification after every phase and full MCP Craftrig + Context7 checks.

**Goal:** Build one cute procedural chibi character (**Chibi Juragan Nusantara**) usable across all maps (Map 1 Distrik Kalibaru, Map 2 Alun-Alun Situbondo, and future maps) with GTA VI-style third-person controls (`WASD`, `Shift` sprint, `Space` jump, `C` crouch, `Q` roll/dash, `E` world interact/emote), default TPP camera with Pointer Lock, `+` toggle to Free-Orbit mouse camera, responsive touch controls, zero `"3D"` wording in any user-facing UI, and zero-lag 60 FPS performance.

**Architecture:** One map-agnostic module `src/scene/avatar/` (`types.ts`, `CuteAvatarRig.ts`, `AvatarLocomotion.ts`, `AvatarCameraRig.ts`, `AvatarOverlay.ts`, `UniversalAvatarSystem.ts`, `avatar.css`) connected to each map via a lightweight `WorldAvatarAdapter`. All hot loops (`update(dt)`) use pre-allocated scratch vectors/rays/boxes and Context7-verified analytical `THREE.Ray.intersectBox()` camera spring-arm collision (0.002 ms/frame, zero GC churn).

**Tech Stack:** TypeScript 5.7, Three.js `^0.174.0` (`OrbitControls`, `Ray.intersectBox`, `Box3`, `MathUtils.damp`), Vite 6, CSS custom properties + `@container` + `pointer: coarse`, MCP Context7, MCP Craftrig.

## Global Constraints
- **Zero "3D" Copy:** No visible UI label, title, button, hint, modal heading, or `aria-label` may contain the word `"3D"` anywhere in the app (clean existing strings in `SitubondoHud.ts` and `main.ts` too; keep internal class/file names intact).
- **Zero-Lag 60 FPS Performance:** Zero heap allocations inside per-frame `update()` loops; zero per-frame `getBoundingClientRect()` DOM reads; analytical `Ray.intersectBox()` spring-arm instead of full-scene triangle raycasts; throttle atmosphere updates in `SitubondoScene3D`; full GPU `dispose()` on map switch.
- **Responsive Across All 4 Screen Tiers:** Mobile (`360×740`, `390×844`), Tablet (`768×1024`, `1024×768`), Laptop (`1280×800`), PC (`1920×1080`), Light & Dark themes, font size `>= 11.2px`, touch targets `>= 44×44px` on `pointer: coarse`.
- **Default Camera & Toggle `+`:** Maps start in **TPP (`tpp-follow`)** unless explicit QA overview URL (`?qaView=...` without `?qaAvatar=tpp`) is active. Pressing `+` (`+` / `=` / `NumpadAdd` or HUD pill) smoothly switches `tpp-follow` ↔ `free-orbit`, automatically exiting Pointer Lock when leaving TPP and restoring the saved `OrbitControls` viewpoint.

---

## File Map & Responsibilities

- Create `src/scene/avatar/types.ts` — Shared contracts (`CameraMode`, `AvatarAnimState`, `AvatarObstacleBox`, `AvatarObstacleCircle`, `AvatarInteractionTarget`, `WorldAvatarAdapter`, `AvatarInputState`, `AvatarQaSnapshot`).
- Create `src/scene/avatar/CuteAvatarRig.ts` — Stylized **Chibi Juragan Nusantara** procedural rig (~1.38 m, blinking eyes, rosy cheeks, reversed cap, emerald-gold Nusantara hoodie, spring-sway backpack, contact shadow, pooled zero-alloc dust puffs, 3D-projected emote bubble) + `updateAnimation()` + `dispose()`.
- Create `src/scene/avatar/AvatarLocomotion.ts` — Camera-relative `WASD`, `Shift` sprint, `Space` jump (coyote time 0.12 s + jump buffer 0.12 s), `C` crouch toggle, `Q` roll/dash (0.42 s + 1.1 s cooldown), `E` interact/emote, circle & AABB collision resolution against `WorldAvatarAdapter`, zero per-frame allocations.
- Create `src/scene/avatar/AvatarCameraRig.ts` — `tpp-follow` ↔ `free-orbit` state machine, Pointer Lock lifecycle (`requestPointerLock` on canvas click in TPP, auto `exitPointerLock` on `+`/`Esc`/dialog), 3-level scroll zoom, dynamic sprint FOV boost, Context7 `THREE.Ray.intersectBox()` analytical spring-arm occlusion clamp, `OrbitControls` state save/restore.
- Create `src/scene/avatar/AvatarOverlay.ts` — Compact responsive HUD controls (camera toggle pill `🎮 TPP (+)` / `🎥 Bebas (+)`, non-blocking interaction prompt `[E] ...`, compact desktop control hint, mobile/tablet virtual joystick + touch action pad shown only on `pointer: coarse` in TPP mode) with cached DOM updates (zero thrashing).
- Create `src/scene/avatar/avatar.css` — Responsive light/dark styling for overlay pill, prompt, hint, emote bubble, and mobile touch controls (`>= 11.2px`, `>= 44px` touch targets, `env(safe-area-inset-*)`).
- Create `src/scene/avatar/UniversalAvatarSystem.ts` — Single facade wiring Rig + Locomotion + CameraRig + Overlay + keyboard/touch listeners + `window.__AVATAR_QA__` + clean `dispose()`.
- Modify `src/main.ts` — Import `./scene/avatar/avatar.css` and remove `"3D"` from canvas `aria-label`.
- Modify `src/maps/situbondo/SitubondoHud.ts` — Remove all `"3D"` words from buttons/titles/settings.
- Modify `src/scene/GameScene3D.ts` — Mount `UniversalAvatarSystem` with Map 1 Kalibaru `WorldAvatarAdapter`, integrate cleanly with `CinematicDirector`, `CameraDirector`, queue/stall `E` interaction, and `dispose()`.
- Modify `src/maps/situbondo/SitubondoScene3D.ts` — Mount `UniversalAvatarSystem` with Map 2 Situbondo `WorldAvatarAdapter`, throttle atmosphere updates + cache viewport dimensions for zero lag, integrate building/convoy `E` interaction, and `dispose()`.

---

## Execution Tasks

- [ ] **Task 1: Create Shared Contracts & Procedural Chibi Rig (`types.ts`, `CuteAvatarRig.ts`)**
  - Define zero-alloc interfaces and build the Chibi Juragan Nusantara character with procedural idle/walk/sprint/jump/fall/crouch/roll/emote animation, eye blinking, backpack spring sway, ground contact shadow, and pooled dust puffs.
- [ ] **Task 2: Build Zero-Lag GTA VI Locomotion & Analytical Spring-Arm TPP Camera (`AvatarLocomotion.ts`, `AvatarCameraRig.ts`)**
  - Implement camera-relative `WASD`, `Shift`, `Space` (coyote + buffer), `C`, `Q`, `E`, circle/AABB collision sliding, `+` toggle (`tpp-follow` ↔ `free-orbit`), Pointer Lock lifecycle, scroll distance presets, sprint FOV boost, and Context7 `Ray.intersectBox()` spring-arm.
- [ ] **Task 3: Build Responsive Overlay, Touch Controls & Facade (`AvatarOverlay.ts`, `avatar.css`, `UniversalAvatarSystem.ts`)**
  - Build compact toggle pill, interaction prompt, desktop hint, and mobile/tablet thumbstick + action buttons with zero `"3D"` wording, high light/dark contrast, and cached DOM writes.
- [ ] **Task 4: Integrate Universal Avatar into Map 1 (Kalibaru) & Map 2 (Situbondo) + Scrub All `"3D"` Copy**
  - Wire `UniversalAvatarSystem` into `GameScene3D.ts` and `SitubondoScene3D.ts`, optimize Situbondo per-frame atmosphere/rect overhead, scrub all visible `"3D"` text in `SitubondoHud.ts` and `main.ts`, and verify `npm run build` passes cleanly.
- [ ] **Task 5: Full MCP Craftrig Verification & Performance Audit Across All 4 Screen Tiers**
  - Run `localhost_inspect_responsive` (Mobile 360/390, Tablet 768/1024, Laptop 1280, PC 1920 on both maps), `localhost_audit_visual_a11y` (light + dark + reduced motion), `localhost_run_interaction_scenario` (toggle `+`, WASD/Space/Shift/Q/C/E, map switch, zero `"3D"` DOM check), visually inspect screenshots, fix any defect, update all Craftrig checkpoints, stop server, and deliver Conventional Commit message.
