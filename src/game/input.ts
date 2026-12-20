import * as THREE from 'three';
import { CharacterInput } from './physics';
import { BindableAction, KeyBindings } from './settings';
import { GamePhase } from './types';

export interface InputActions {
  onTogglePause: () => void;
  onStartFromTitle: () => void;
  onRespawn: () => void;
  onToggleCameraMode: () => void;
  onToggleGhost: () => void;
  onExitReplay: () => void;
  onToggleReplayPause: () => void;
  onExitPhotoMode: () => void;
  onCapturePhoto: () => void;
  onCameraDrag: (dx: number, dy: number) => void;
  onUnlockAudio: () => void;
}

export interface GamepadLookDelta {
  yawDelta: number;
  pitchDelta: number;
}

const STICK_DEADZONE = 0.16;

function applyDeadzone(value: number, deadzone = STICK_DEADZONE): number {
  const abs = Math.abs(value);
  if (abs <= deadzone) return 0;
  const normalized = (abs - deadzone) / (1 - deadzone);
  return Math.sign(value) * Math.min(1, normalized);
}

/**
 * Manages keyboard bindings, pointer drag camera orbit, touch virtual inputs,
 * and standard Gamepad API polling.
 */
export class InputManager {
  private readonly heldKeys = new Set<string>();
  private jumpJustPressed = false;
  private dashJustPressed = false;
  private draggingCamera = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private virtualMoveX = 0;
  private virtualMoveZ = 0;

  // Previous gamepad button states for edge detection
  private prevPadJump = false;
  private prevPadDash = false;
  private prevPadPause = false;

  private bindings: KeyBindings;
  private readonly actions: InputActions;
  private readonly domElement: HTMLElement;
  private getPhase: () => GamePhase;
  private isPhotoMode: () => boolean;

  private readonly charInput: CharacterInput = {
    moveX: 0,
    moveZ: 0,
    jumpPressed: false,
    jumpHeld: false,
    dashPressed: false,
    sprintHeld: false,
    driftHeld: false,
  };
  private readonly padLook: GamepadLookDelta = { yawDelta: 0, pitchDelta: 0 };

  constructor(
    domElement: HTMLElement,
    bindings: KeyBindings,
    getPhase: () => GamePhase,
    actions: InputActions,
    isPhotoMode: () => boolean = () => false,
  ) {
    this.domElement = domElement;
    this.bindings = { ...bindings };
    this.getPhase = getPhase;
    this.actions = actions;
    this.isPhotoMode = isPhotoMode;

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);
    domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
  }

  public setKeyBindings(bindings: KeyBindings): void {
    this.bindings = { ...bindings };
  }

  public isDraggingCamera(): boolean {
    return this.draggingCamera;
  }

  public isKeyHeld(code: string): boolean {
    return this.heldKeys.has(code);
  }

  private matchesAction(code: string, action: BindableAction): boolean {
    const bound = this.bindings[action];
    if (code === bound) return true;
    // Allow both Shift keys when Shift is bound to an action
    if ((bound === 'ShiftLeft' || bound === 'ShiftRight') && (code === 'ShiftLeft' || code === 'ShiftRight')) {
      return true;
    }
    // Preserve Arrow key ergonomics alongside default WASD bindings
    if (action === 'forward' && bound === 'KeyW' && code === 'ArrowUp') return true;
    if (action === 'backward' && bound === 'KeyS' && code === 'ArrowDown') return true;
    if (action === 'left' && bound === 'KeyA' && code === 'ArrowLeft') return true;
    if (action === 'right' && bound === 'KeyD' && code === 'ArrowRight') return true;
    return false;
  }

  private isActionHeld(action: BindableAction): boolean {
    const bound = this.bindings[action];
    if (this.heldKeys.has(bound)) return true;
    if (bound === 'ShiftLeft' && this.heldKeys.has('ShiftRight')) return true;
    if (bound === 'ShiftRight' && this.heldKeys.has('ShiftLeft')) return true;
    if (action === 'forward' && bound === 'KeyW' && this.heldKeys.has('ArrowUp')) return true;
    if (action === 'backward' && bound === 'KeyS' && this.heldKeys.has('ArrowDown')) return true;
    if (action === 'left' && bound === 'KeyA' && this.heldKeys.has('ArrowLeft')) return true;
    if (action === 'right' && bound === 'KeyD' && this.heldKeys.has('ArrowRight')) return true;
    return false;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
    ) {
      return;
    }
    if (document.querySelector('[role="dialog"]')) {
      return;
    }

    if (
      ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) ||
      this.matchesAction(e.code, 'jump')
    ) {
      e.preventDefault();
    }

    const wasHeld = this.heldKeys.has(e.code);
    this.heldKeys.add(e.code);
    if (wasHeld) return;

    const phase = this.getPhase();
    if (phase === 'replay') {
      if (this.isPhotoMode()) {
        if (e.code === 'Escape') {
          this.actions.onExitPhotoMode();
        } else if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          this.actions.onCapturePhoto();
        }
        return;
      }
      if (e.code === 'Escape') {
        this.actions.onExitReplay();
      } else if (e.code === 'Space' || e.code === 'KeyP') {
        e.preventDefault();
        this.actions.onToggleReplayPause();
      } else if (this.matchesAction(e.code, 'cameraMode')) {
        this.actions.onToggleCameraMode();
      }
      return;
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (phase === 'playing' || phase === 'paused') {
        this.actions.onTogglePause();
      }
      return;
    }

    if ((e.code === 'Enter' || e.code === 'Space') && phase === 'title') {
      this.actions.onStartFromTitle();
      return;
    }

    if (phase !== 'playing') return;

    if (this.matchesAction(e.code, 'jump')) {
      this.jumpJustPressed = true;
    } else if (this.matchesAction(e.code, 'dash')) {
      this.dashJustPressed = true;
    } else if (this.matchesAction(e.code, 'respawn')) {
      this.actions.onRespawn();
    } else if (this.matchesAction(e.code, 'cameraMode')) {
      this.actions.onToggleCameraMode();
    } else if (this.matchesAction(e.code, 'ghost')) {
      this.actions.onToggleGhost();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.heldKeys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.clearAll();
  };

  private handleVisibility = (): void => {
    if (document.hidden) {
      this.clearAll();
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    const phase = this.getPhase();
    if (phase !== 'playing' && phase !== 'replay') return;
    this.actions.onUnlockAudio();
    this.draggingCamera = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const phase = this.getPhase();
    if (!this.draggingCamera || (phase !== 'playing' && phase !== 'replay')) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.actions.onCameraDrag(dx, dy);
  };

  private handlePointerUp = (): void => {
    this.draggingCamera = false;
  };

  public clearAll(): void {
    this.heldKeys.clear();
    this.jumpJustPressed = false;
    this.dashJustPressed = false;
    this.draggingCamera = false;
    this.virtualMoveX = 0;
    this.virtualMoveZ = 0;
  }

  public discardEdgeTriggers(): void {
    this.jumpJustPressed = false;
    this.dashJustPressed = false;
  }

  public setVirtualInput(x: number, z: number): void {
    this.virtualMoveX = THREE.MathUtils.clamp(x, -1, 1);
    this.virtualMoveZ = THREE.MathUtils.clamp(z, -1, 1);
  }

  public triggerVirtualJump(): void {
    this.actions.onUnlockAudio();
    if (this.getPhase() === 'playing') this.jumpJustPressed = true;
  }

  public triggerVirtualDash(): void {
    this.actions.onUnlockAudio();
    if (this.getPhase() === 'playing') this.dashJustPressed = true;
  }

  /**
   * Polls connected standard Gamepads for Start pause edge trigger and camera right-stick deltas.
   */
  public pollGamepadCameraAndSystem(dt: number): GamepadLookDelta {
    this.padLook.yawDelta = 0;
    this.padLook.pitchDelta = 0;

    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return this.padLook;
    }

    const pads = navigator.getGamepads();
    let activePad: Gamepad | null = null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i]!.connected) {
        activePad = pads[i];
        break;
      }
    }
    if (!activePad) {
      this.prevPadJump = false;
      this.prevPadDash = false;
      this.prevPadPause = false;
      return this.padLook;
    }

    const pausePressed = Boolean(activePad.buttons[9]?.pressed);
    if (pausePressed && !this.prevPadPause) {
      const phase = this.getPhase();
      if (phase === 'playing' || phase === 'paused') {
        this.actions.onTogglePause();
      } else if (phase === 'replay') {
        this.actions.onToggleReplayPause();
      }
    }
    this.prevPadPause = pausePressed;

    const activePhase = this.getPhase();
    if ((activePhase === 'playing' || activePhase === 'replay') && activePad.axes.length >= 4) {
      const rx = applyDeadzone(activePad.axes[2] ?? 0);
      const ry = applyDeadzone(activePad.axes[3] ?? 0);
      this.padLook.yawDelta = -rx * 2.4 * dt;
      this.padLook.pitchDelta = ry * 1.6 * dt;
    }

    return this.padLook;
  }

  /**
   * Samples unified Keyboard + Gamepad + Virtual driving controls for one physics step.
   */
  public sampleCharacterInput(): CharacterInput {
    let moveX =
      (this.isActionHeld('right') ? 1 : 0) -
      (this.isActionHeld('left') ? 1 : 0) +
      this.virtualMoveX;
    let moveZ =
      (this.isActionHeld('forward') ? 1 : 0) -
      (this.isActionHeld('backward') ? 1 : 0) +
      this.virtualMoveZ;

    let jumpHeld = this.isActionHeld('jump');
    let sprintHeld = this.isActionHeld('sprint');
    let driftHeld = this.isActionHeld('drift');
    let jumpPressed = this.jumpJustPressed;
    let dashPressed = this.dashJustPressed;

    if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
      const pads = navigator.getGamepads();
      let activePad: Gamepad | null = null;
      for (let i = 0; i < pads.length; i++) {
        if (pads[i] && pads[i]!.connected) {
          activePad = pads[i];
          break;
        }
      }
      if (activePad) {
        const lx = applyDeadzone(activePad.axes[0] ?? 0);
        const ly = applyDeadzone(activePad.axes[1] ?? 0);
        moveX += lx;
        moveZ += -ly; // Stick up (-1) drives forward (+1)

        const padA = Boolean(activePad.buttons[0]?.pressed); // A = jump
        const padB = Boolean(activePad.buttons[1]?.pressed); // B = drift
        const padX = Boolean(activePad.buttons[2]?.pressed); // X = dash
        const padRT =
          Boolean(activePad.buttons[7]?.pressed) || (activePad.buttons[7]?.value ?? 0) > 0.35; // RT = sprint

        if (padA && !this.prevPadJump) jumpPressed = true;
        if (padX && !this.prevPadDash) dashPressed = true;
        this.prevPadJump = padA;
        this.prevPadDash = padX;

        if (padA) jumpHeld = true;
        if (padB) driftHeld = true;
        if (padRT) sprintHeld = true;
      }
    }

    this.jumpJustPressed = false;
    this.dashJustPressed = false;

    this.charInput.moveX = THREE.MathUtils.clamp(moveX, -1, 1);
    this.charInput.moveZ = THREE.MathUtils.clamp(moveZ, -1, 1);
    this.charInput.jumpPressed = jumpPressed;
    this.charInput.jumpHeld = jumpHeld;
    this.charInput.dashPressed = dashPressed;
    this.charInput.sprintHeld = sprintHeld;
    this.charInput.driftHeld = driftHeld;
    return this.charInput;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
  }
}
