import type { AvatarCameraMode, AvatarInputState, AvatarInteractionTarget } from './types';

export interface AvatarOverlayCallbacks {
  onToggleCamera: () => void;
  onJump: () => void;
  onToggleCrouch: () => void;
  onRoll: () => void;
  onInteractOrEmote: () => void;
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
  private lastInteractText = '';
  private lastInteractVisible = false;
  private lastCrouching = false;
  private lastHidden = false;

  constructor(hostParent: HTMLElement, input: AvatarInputState, cb: AvatarOverlayCallbacks) {
    this.input = input;
    this.cb = cb;

    this.root = document.createElement('div');
    this.root.className = 'avatar-hud-root';
    this.root.innerHTML = `
      <div class="avatar-touch-layer" hidden>
        <div class="avatar-joy-base" role="application" aria-label="Joystick gerak karakter">
          <div class="avatar-joy-knob"></div>
        </div>
        <div class="avatar-touch-actions" role="group" aria-label="Aksi karakter">
          <button type="button" class="avatar-act-btn avatar-act-jump" data-av-act="jump" aria-label="Lompat">
            <span aria-hidden="true">⬆️</span>
          </button>
          <button type="button" class="avatar-act-btn" data-av-act="roll" aria-label="Berguling cepat">
            <span aria-hidden="true">💨</span>
          </button>
          <button type="button" class="avatar-act-btn" data-av-act="crouch" aria-label="Jongkok" aria-pressed="false">
            <span aria-hidden="true">🧎</span>
          </button>
          <button type="button" class="avatar-act-btn avatar-act-interact" data-av-act="interact" aria-label="Sapa atau interaksi">
            <span aria-hidden="true">✋</span>
          </button>
        </div>
      </div>

      <div class="avatar-bar-wrap">
        <button type="button" id="avatar-interact-btn" class="avatar-interact-pill" hidden>
          <span class="avatar-keycap" aria-hidden="true">E</span>
          <span id="avatar-interact-label" class="avatar-interact-label">Interaksi</span>
        </button>

        <div class="avatar-status-row">
          <button
            type="button"
            id="avatar-mode-btn"
            class="avatar-mode-pill"
            title="Tekan tombol + untuk ganti Kamera Karakter (TPP) dan Kamera Bebas"
            aria-label="Ganti mode kamera dengan tombol plus"
          >
            <span class="avatar-mode-icon" aria-hidden="true">🎮</span>
            <span class="avatar-mode-text">TPP</span>
            <kbd class="avatar-mode-kbd" aria-hidden="true">+</kbd>
          </button>
          <div id="avatar-hint-pill" class="avatar-hint-pill" aria-live="off">
            WASD Jalan · Shift Lari · Space Lompat · C Jongkok · Q Dash · Klik kanvas putar kamera
          </div>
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
  ) {
    if (hidden !== this.lastHidden) {
      this.lastHidden = hidden;
      this.root.hidden = hidden;
    }
    if (hidden) return;

    if (mode !== this.lastMode || pointerLocked !== this.lastLocked) {
      this.lastMode = mode;
      this.lastLocked = pointerLocked;

      const isTpp = mode === 'tpp-follow';
      this.modeBtn.classList.toggle('is-tpp', isTpp);
      this.modeIcon.textContent = isTpp ? '🎮' : '🎥';
      this.modeText.textContent = isTpp ? 'TPP' : 'Bebas';
      this.modeBtn.setAttribute(
        'aria-label',
        isTpp ? 'Mode kamera TPP aktif — tekan plus untuk Kamera Bebas' : 'Mode kamera bebas aktif — tekan plus untuk Kamera TPP',
      );

      this.touchLayer.hidden = !isTpp;

      if (!isTpp) {
        this.hintEl.hidden = true;
      } else {
        this.hintEl.hidden = false;
        this.hintEl.textContent = pointerLocked
          ? 'Mouse Putar · Scroll Zoom · WASD · Shift Lari · Space Lompat · C Jongkok · Q Dash · Esc Lepas'
          : 'WASD Jalan · Shift Lari · Space Lompat · C Jongkok · Q Dash · Klik kanvas putar kamera';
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

    if (crouching !== this.lastCrouching) {
      this.lastCrouching = crouching;
      this.crouchTouchBtn.classList.toggle('is-active', crouching);
      this.crouchTouchBtn.setAttribute('aria-pressed', String(crouching));
    }
  }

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
    this.touchLayer.addEventListener('click', this.onTouchActionClick);
    this.joyBase.addEventListener('pointerdown', this.onJoyDown);
    window.addEventListener('pointermove', this.onJoyMove);
    window.addEventListener('pointerup', this.onJoyUp);
    window.addEventListener('pointercancel', this.onJoyUp);
  }

  public dispose() {
    this.modeBtn.removeEventListener('click', this.onModeClick);
    this.interactBtn.removeEventListener('click', this.onInteractClick);
    this.touchLayer.removeEventListener('click', this.onTouchActionClick);
    this.joyBase.removeEventListener('pointerdown', this.onJoyDown);
    window.removeEventListener('pointermove', this.onJoyMove);
    window.removeEventListener('pointerup', this.onJoyUp);
    window.removeEventListener('pointercancel', this.onJoyUp);
    this.root.remove();
  }
}
