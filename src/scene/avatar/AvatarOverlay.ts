import type { AvatarCameraMode, AvatarCartHudState, AvatarInputState, AvatarInteractionTarget } from './types';

export interface AvatarOverlayCallbacks {
  onToggleCamera: () => void;
  onJump: () => void;
  onToggleCrouch: () => void;
  onRoll: () => void;
  onInteractOrEmote: () => void;
  onRingBell: () => void;
  onToggleCart: () => void;
}

/**
 * Compact, zero-thrash responsive HUD companion for the Universal Chibi Avatar.
 * - Zero "3D" wording anywhere in labels, hints, or ARIA attributes
 * - Adapts cleanly across Mobile (360/390px), Tablet (768/1024px), Laptop (1280px), and PC (1920px)
 * - Caches every DOM write so `sync()` incurs zero layout/style thrashing per frame
 */
export class AvatarOverlay {
  private readonly root: HTMLDivElement;
  private readonly modeBtn: HTMLButtonElement;
  private readonly modeIcon: HTMLSpanElement;
  private readonly modeText: HTMLSpanElement;
  private readonly hintEl: HTMLDivElement;
  private readonly interactBtn: HTMLButtonElement;
  private readonly interactLabel: HTMLSpanElement;
  private readonly cartRow: HTMLDivElement;
  private readonly cartBellBtn: HTMLButtonElement;
  private readonly cartBellFill: HTMLSpanElement;
  private readonly cartBellText: HTMLSpanElement;
  private readonly cartToggleBtn: HTMLButtonElement;
  private readonly cartToggleText: HTMLSpanElement;
  private readonly touchLayer: HTMLDivElement;
  private readonly joyBase: HTMLDivElement;
  private readonly joyKnob: HTMLDivElement;
  private readonly crouchTouchBtn: HTMLButtonElement;

  private readonly input: AvatarInputState;
  private readonly cb: AvatarOverlayCallbacks;

  private joyPointerId: number | null = null;
  private joyCenterX = 0;
  private joyCenterY = 0;
  private readonly joyMaxRadius = 32;

  // Cached DOM states (zero redundant writes)
  private lastMode: AvatarCameraMode | null = null;
  private lastLocked: boolean | null = null;
  private lastContextKey = '';
  private lastInteractText = '';
  private lastInteractVisible = false;
  private lastCrouching = false;
  private lastHidden = false;
  private lastCartVisible = false;
  private lastCartPushing = false;
  private lastCartCanGrab = false;
  private lastBellReady = true;
  private lastBellFillPct = -1;

  constructor(hostParent: HTMLElement, input: AvatarInputState, cb: AvatarOverlayCallbacks) {
    this.input = input;
    this.cb = cb;

    this.root = document.createElement('div');
    this.root.className = 'avatar-hud-root pointer-events-none absolute inset-0 z-[15]';
    this.root.innerHTML = `
      <div class="avatar-touch-layer pointer-events-none absolute inset-0 hidden pointer-coarse:block" hidden>
        <div
          class="avatar-joy-base pointer-events-auto absolute bottom-[max(78px,calc(72px+env(safe-area-inset-bottom,0px)))] left-[max(12px,env(safe-area-inset-left,0px))] grid size-[94px] touch-none place-items-center rounded-full border-2 border-[var(--border-strong)] bg-[var(--paper)] shadow-[var(--shadow-soft)]"
          role="application"
          aria-label="Joystick gerak karakter"
        >
          <div class="avatar-joy-knob size-[42px] rounded-full border-2 border-[#f4c451] bg-[var(--emerald)] shadow-[0_4px_12px_rgba(15,32,26,0.3)] will-change-transform"></div>
        </div>
        <div
          class="avatar-touch-actions pointer-events-auto absolute right-[max(12px,env(safe-area-inset-right,0px))] bottom-[max(78px,calc(72px+env(safe-area-inset-bottom,0px)))] grid grid-cols-[repeat(2,44px)] gap-2"
          role="group"
          aria-label="Aksi karakter"
        >
          <button
            type="button"
            class="avatar-act-btn avatar-act-jump grid size-11 cursor-pointer touch-manipulation place-items-center rounded-full border-[1.5px] border-[#f4c451] bg-[var(--emerald)] text-[1.05rem] text-white shadow-[var(--shadow-soft)]"
            data-av-act="jump"
            aria-label="Lompat"
          >
            <span aria-hidden="true">⬆️</span>
          </button>
          <button
            type="button"
            class="avatar-act-btn grid size-11 cursor-pointer touch-manipulation place-items-center rounded-full border-[1.5px] border-[var(--border-strong)] bg-[var(--paper-strong)] text-[1.05rem] text-[var(--ink)] shadow-[var(--shadow-soft)]"
            data-av-act="roll"
            aria-label="Berguling cepat"
          >
            <span aria-hidden="true">💨</span>
          </button>
          <button
            type="button"
            class="avatar-act-btn grid size-11 cursor-pointer touch-manipulation place-items-center rounded-full border-[1.5px] border-[var(--border-strong)] bg-[var(--paper-strong)] text-[1.05rem] text-[var(--ink)] shadow-[var(--shadow-soft)]"
            data-av-act="crouch"
            aria-label="Jongkok"
            aria-pressed="false"
          >
            <span aria-hidden="true">🧎</span>
          </button>
          <button
            type="button"
            class="avatar-act-btn avatar-act-interact grid size-11 cursor-pointer touch-manipulation place-items-center rounded-full border-[1.5px] border-yellow-300 bg-[#9a4706] text-[1.05rem] text-white shadow-[var(--shadow-soft)]"
            data-av-act="interact"
            aria-label="Sapa atau interaksi"
          >
            <span aria-hidden="true">✋</span>
          </button>
        </div>
      </div>

      <div class="avatar-bar-wrap pointer-events-none fixed inset-x-0 bottom-[max(82px,calc(76px+env(safe-area-inset-bottom,0px)))] z-[16] flex flex-col items-center gap-2 px-3 mobile:bottom-[max(74px,calc(68px+env(safe-area-inset-bottom,0px)))] desktop:bottom-[max(88px,calc(82px+env(safe-area-inset-bottom,0px)))]">
        <button
          type="button"
          id="avatar-interact-btn"
          class="avatar-interact-pill pointer-events-auto inline-flex min-h-[42px] max-w-[calc(100dvw-24px)] cursor-pointer items-center gap-2 rounded-full border-2 border-yellow-300 bg-[#9a4706] px-4 py-2 font-sans text-[0.86rem] font-extrabold whitespace-nowrap text-white shadow-[0_10px_26px_rgba(15,23,20,0.36)] transition hover:bg-[#7c3504] pointer-coarse:mb-[4px] pointer-coarse:min-h-[44px]"
          hidden
        >
          <span class="avatar-keycap grid min-w-6 min-h-6 place-items-center rounded-md bg-amber-100 px-1.5 font-mono text-[0.76rem] font-black text-amber-900" aria-hidden="true">E</span>
          <span id="avatar-interact-label" class="avatar-interact-label whitespace-nowrap">Interaksi</span>
        </button>

        <div
          id="avatar-cart-row"
          class="pointer-events-auto inline-flex flex-wrap items-center justify-center gap-2"
          hidden
        >
          <button
            type="button"
            id="avatar-cart-bell-btn"
            class="relative inline-flex min-h-[40px] cursor-pointer items-center gap-2 overflow-hidden rounded-full border-[1.5px] border-amber-300 bg-[var(--emerald)] px-3.5 py-2 font-sans text-[0.84rem] font-extrabold whitespace-nowrap text-white shadow-[0_8px_22px_rgba(15,23,20,0.3)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-75 pointer-coarse:min-h-11"
            aria-label="Bunyikan lonceng gerobak untuk memanggil warga"
          >
            <span
              id="avatar-cart-bell-fill"
              class="pointer-events-none absolute inset-y-0 left-0 bg-amber-400/25 transition-[width] duration-100"
              style="width: 100%"
              aria-hidden="true"
            ></span>
            <span class="relative z-[1]" aria-hidden="true">🔔</span>
            <span id="avatar-cart-bell-text" class="relative z-[1]">Bunyikan Penanda</span>
            <kbd class="relative z-[1] grid min-h-[20px] place-items-center rounded-[5px] bg-white/20 px-1.5 font-mono text-[0.72rem] font-black text-amber-100 pointer-coarse:hidden" aria-hidden="true">Space</kbd>
          </button>
          <button
            type="button"
            id="avatar-cart-toggle-btn"
            class="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full border-[1.5px] border-[var(--border-strong)] bg-[var(--paper-strong)] px-3.5 py-2 font-sans text-[0.82rem] font-extrabold whitespace-nowrap text-[var(--ink)] shadow-[var(--shadow-card)] transition hover:border-[var(--emerald)] pointer-coarse:min-h-11"
            aria-label="Dorong atau lepaskan pegangan gerobak"
          >
            <span aria-hidden="true">🛒</span>
            <span id="avatar-cart-toggle-text">Lepas Gerobak</span>
            <kbd class="grid min-w-[20px] min-h-[20px] place-items-center rounded-[5px] bg-[var(--paper-warm)] px-1 font-mono text-[0.72rem] font-black text-[var(--emerald-ink)] pointer-coarse:hidden" aria-hidden="true">F</kbd>
          </button>
        </div>

        <div class="avatar-status-row pointer-events-none inline-flex max-w-[min(100%,760px)] items-center justify-center gap-2">
          <button
            type="button"
            id="avatar-mode-btn"
            class="avatar-mode-pill pointer-events-auto inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border-[1.5px] border-[var(--border-strong)] bg-[var(--paper-strong)] px-3 py-1.5 font-sans text-[0.8rem] font-extrabold leading-[1.15] whitespace-nowrap text-[var(--ink)] shadow-[var(--shadow-card)] transition duration-150 hover:-translate-y-px hover:border-[var(--emerald)] pointer-coarse:min-h-10 pointer-coarse:px-3 pointer-coarse:py-1.5 pointer-coarse:text-[0.82rem]"
            title="Tekan tombol + untuk ganti Kamera Karakter (TPP) dan Kamera Bebas"
            aria-label="Ganti mode kamera dengan tombol plus"
          >
            <span class="avatar-mode-icon" aria-hidden="true">🎮</span>
            <span class="avatar-mode-text">TPP</span>
            <kbd class="avatar-mode-kbd grid min-w-[20px] min-h-[20px] place-items-center rounded-[5px] bg-[var(--paper-warm)] px-1 font-mono text-[0.74rem] font-extrabold text-[var(--emerald-ink)] pointer-coarse:hidden" aria-hidden="true">+</kbd>
          </button>
          <div
            id="avatar-hint-pill"
            class="avatar-hint-pill pointer-events-none inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--paper)] px-3.5 py-1.5 font-sans text-[0.8rem] font-semibold leading-tight whitespace-nowrap text-[var(--ink)] shadow-[var(--shadow-card)] max-[920px]:hidden pointer-coarse:hidden"
            aria-live="off"
          ></div>
        </div>
      </div>
    `;

    hostParent.appendChild(this.root);

    this.modeBtn = this.root.querySelector('#avatar-mode-btn') as HTMLButtonElement;
    this.modeIcon = this.root.querySelector('.avatar-mode-icon') as HTMLSpanElement;
    this.modeText = this.root.querySelector('.avatar-mode-text') as HTMLSpanElement;
    this.hintEl = this.root.querySelector('#avatar-hint-pill') as HTMLDivElement;
    this.interactBtn = this.root.querySelector('#avatar-interact-btn') as HTMLButtonElement;
    this.interactLabel = this.root.querySelector('#avatar-interact-label') as HTMLSpanElement;
    this.cartRow = this.root.querySelector('#avatar-cart-row') as HTMLDivElement;
    this.cartBellBtn = this.root.querySelector('#avatar-cart-bell-btn') as HTMLButtonElement;
    this.cartBellFill = this.root.querySelector('#avatar-cart-bell-fill') as HTMLSpanElement;
    this.cartBellText = this.root.querySelector('#avatar-cart-bell-text') as HTMLSpanElement;
    this.cartToggleBtn = this.root.querySelector('#avatar-cart-toggle-btn') as HTMLButtonElement;
    this.cartToggleText = this.root.querySelector('#avatar-cart-toggle-text') as HTMLSpanElement;
    this.touchLayer = this.root.querySelector('.avatar-touch-layer') as HTMLDivElement;
    this.joyBase = this.root.querySelector('.avatar-joy-base') as HTMLDivElement;
    this.joyKnob = this.root.querySelector('.avatar-joy-knob') as HTMLDivElement;
    this.crouchTouchBtn = this.root.querySelector('[data-av-act="crouch"]') as HTMLButtonElement;

    this.bindEvents();
  }

  public sync(
    mode: AvatarCameraMode,
    pointerLocked: boolean,
    nearest: AvatarInteractionTarget | null,
    crouching: boolean,
    hidden: boolean,
    cartState: AvatarCartHudState | null = null,
    contextMode: 'sleeping_in_bed' | 'indoor' | 'pushing_cart' | 'outdoor' = 'outdoor',
  ) {
    if (hidden !== this.lastHidden) {
      this.lastHidden = hidden;
      this.root.hidden = hidden;
    }
    if (hidden) return;

    const effectiveContext =
      contextMode === 'sleeping_in_bed'
        ? 'sleeping_in_bed'
        : cartState?.visible && cartState.isPushing
          ? 'pushing_cart'
          : contextMode;
    const contextKey = `${mode}:${pointerLocked ? 1 : 0}:${effectiveContext}`;
    if (mode !== this.lastMode || pointerLocked !== this.lastLocked || contextKey !== this.lastContextKey) {
      this.lastMode = mode;
      this.lastLocked = pointerLocked;
      this.lastContextKey = contextKey;

      const isTpp = mode === 'tpp-follow';
      this.modeBtn.classList.toggle('is-tpp', isTpp);
      this.modeIcon.textContent = isTpp ? '🎮' : '🎥';
      this.modeText.textContent = isTpp ? 'TPP' : 'Bebas';
      this.modeBtn.setAttribute(
        'aria-label',
        isTpp ? 'Mode kamera TPP aktif — tekan plus untuk Kamera Bebas' : 'Mode kamera bebas aktif — tekan plus untuk Kamera TPP',
      );

      this.touchLayer.hidden = !isTpp;

      const k = (txt: string) =>
        `<kbd class="rounded-[5px] bg-[var(--paper-warm)] px-1.5 py-0.5 font-mono text-[0.72rem] font-extrabold text-[var(--emerald-ink)]">${txt}</kbd>`;

      if (!isTpp) {
        this.hintEl.hidden = true;
      } else {
        this.hintEl.hidden = false;
        if (effectiveContext === 'sleeping_in_bed') {
          this.hintEl.innerHTML = `${k('E')} / ${k('WASD')} <span>Bangun dari Kasur</span>`;
        } else if (effectiveContext === 'indoor') {
          this.hintEl.innerHTML = `${k('WASD')} <span>Jalan</span> · ${k('E')} <span>Interaksi</span> · ${k('Klik')} <span>Putar Kamera</span>`;
        } else if (effectiveContext === 'pushing_cart') {
          this.hintEl.innerHTML = pointerLocked
            ? `${k('WASD')} <span>Dorong</span> · ${k('Space')} <span>Penanda 🔔</span> · ${k('F')} <span>Parkir</span> · ${k('E')} <span>Layani</span> · ${k('Esc')} <span>Lepas</span>`
            : `${k('WASD')} <span>Dorong</span> · ${k('Space')} <span>Penanda 🔔</span> · ${k('F')} <span>Parkir</span> · ${k('E')} <span>Layani</span>`;
        } else {
          this.hintEl.innerHTML = pointerLocked
            ? `${k('WASD')} <span>Jalan</span> · ${k('Shift')} <span>Lari</span> · ${k('E')} <span>Interaksi</span> · ${k('Esc')} <span>Lepas Mouse</span>`
            : `${k('WASD')} <span>Jalan</span> · ${k('Shift')} <span>Lari</span> · ${k('E')} <span>Interaksi</span> · ${k('F')} <span>Gerobak</span>`;
        }
      }
    }

    const showInteract = mode === 'tpp-follow' && nearest !== null;
    if (showInteract !== this.lastInteractVisible) {
      this.lastInteractVisible = showInteract;
      this.interactBtn.hidden = !showInteract;
    }
    if (showInteract && nearest && nearest.label !== this.lastInteractText) {
      this.lastInteractText = nearest.label;
      this.interactLabel.textContent = nearest.label;
    }

    const showCartRow = mode === 'tpp-follow' && Boolean(cartState?.visible && (cartState.isPushing || cartState.canGrab));
    if (showCartRow !== this.lastCartVisible) {
      this.lastCartVisible = showCartRow;
      this.cartRow.hidden = !showCartRow;
    }
    if (showCartRow && cartState) {
      if (cartState.isPushing !== this.lastCartPushing || cartState.canGrab !== this.lastCartCanGrab) {
        this.lastCartPushing = cartState.isPushing;
        this.lastCartCanGrab = cartState.canGrab;
        this.cartBellBtn.hidden = !cartState.isPushing;
        this.cartToggleText.textContent = cartState.isPushing
          ? cartState.isParkedAtHome
            ? 'Parkir Gerobak'
            : 'Lepas Gerobak'
          : 'Dorong Gerobak';
      }
      if (cartState.isPushing) {
        const readyPct = Math.round((1 - Math.max(0, Math.min(1, cartState.bellCooldownRatio))) * 100);
        if (readyPct !== this.lastBellFillPct) {
          this.lastBellFillPct = readyPct;
          this.cartBellFill.style.width = `${readyPct}%`;
        }
        if (cartState.bellReady !== this.lastBellReady) {
          this.lastBellReady = cartState.bellReady;
          this.cartBellBtn.disabled = !cartState.bellReady;
          this.cartBellText.textContent = cartState.bellReady ? 'Bunyikan Penanda' : 'Tunggu Sebentar...';
        }
      }
    } else if (!showCartRow) {
      this.lastCartPushing = false;
    }

    if (crouching !== this.lastCrouching) {
      this.lastCrouching = crouching;
      this.crouchTouchBtn.classList.toggle('is-active', crouching);
      this.crouchTouchBtn.setAttribute('aria-pressed', String(crouching));
    }
  }

  private onCartBellClick = (e: Event) => {
    e.stopPropagation();
    this.cb.onRingBell();
  };

  private onCartToggleClick = (e: Event) => {
    e.stopPropagation();
    this.cb.onToggleCart();
  };

  private onModeClick = (e: Event) => {
    e.stopPropagation();
    this.cb.onToggleCamera();
  };

  private onInteractClick = (e: Event) => {
    e.stopPropagation();
    this.cb.onInteractOrEmote();
  };

  private onTouchActionClick = (e: Event) => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-av-act]');
    if (!btn) return;
    e.stopPropagation();
    const act = btn.dataset.avAct;
    if (act === 'jump') this.cb.onJump();
    else if (act === 'roll') this.cb.onRoll();
    else if (act === 'crouch') this.cb.onToggleCrouch();
    else if (act === 'interact') this.cb.onInteractOrEmote();
  };

  private onJoyDown = (e: PointerEvent) => {
    if (this.joyPointerId !== null) return;
    e.stopPropagation();
    this.joyPointerId = e.pointerId;
    const rect = this.joyBase.getBoundingClientRect();
    this.joyCenterX = rect.left + rect.width * 0.5;
    this.joyCenterY = rect.top + rect.height * 0.5;
    this.joyBase.setPointerCapture?.(e.pointerId);
    this.updateJoystick(e.clientX, e.clientY);
  };

  private onJoyMove = (e: PointerEvent) => {
    if (e.pointerId !== this.joyPointerId) return;
    e.stopPropagation();
    this.updateJoystick(e.clientX, e.clientY);
  };

  private onJoyUp = (e: PointerEvent) => {
    if (e.pointerId !== this.joyPointerId) return;
    this.joyPointerId = null;
    this.input.joyX = 0;
    this.input.joyY = 0;
    this.input.joySprint = false;
    this.joyKnob.style.transform = 'translate3d(0px, 0px, 0)';
  };

  private updateJoystick(clientX: number, clientY: number) {
    let dx = clientX - this.joyCenterX;
    let dy = clientY - this.joyCenterY;
    const dist = Math.hypot(dx, dy);
    if (dist > this.joyMaxRadius) {
      dx = (dx / dist) * this.joyMaxRadius;
      dy = (dy / dist) * this.joyMaxRadius;
    }
    this.joyKnob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    const nx = dx / this.joyMaxRadius;
    const ny = dy / this.joyMaxRadius;
    this.input.joyX = Math.abs(nx) < 0.14 ? 0 : nx;
    this.input.joyY = Math.abs(ny) < 0.14 ? 0 : ny;
    this.input.joySprint = dist >= this.joyMaxRadius * 0.84;
  }

  private bindEvents() {
    this.modeBtn.addEventListener('click', this.onModeClick);
    this.interactBtn.addEventListener('click', this.onInteractClick);
    this.cartBellBtn.addEventListener('click', this.onCartBellClick);
    this.cartToggleBtn.addEventListener('click', this.onCartToggleClick);
    this.touchLayer.addEventListener('click', this.onTouchActionClick);
    this.joyBase.addEventListener('pointerdown', this.onJoyDown);
    window.addEventListener('pointermove', this.onJoyMove);
    window.addEventListener('pointerup', this.onJoyUp);
    window.addEventListener('pointercancel', this.onJoyUp);
  }

  public dispose() {
    this.modeBtn.removeEventListener('click', this.onModeClick);
    this.interactBtn.removeEventListener('click', this.onInteractClick);
    this.cartBellBtn.removeEventListener('click', this.onCartBellClick);
    this.cartToggleBtn.removeEventListener('click', this.onCartToggleClick);
    this.touchLayer.removeEventListener('click', this.onTouchActionClick);
    this.joyBase.removeEventListener('pointerdown', this.onJoyDown);
    window.removeEventListener('pointermove', this.onJoyMove);
    window.removeEventListener('pointerup', this.onJoyUp);
    window.removeEventListener('pointercancel', this.onJoyUp);
    this.root.remove();
  }
}
