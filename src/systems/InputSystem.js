// InputSystem — one place that listens to keyboard, mouse and touch.
//
// Game code doesn't add its own event listeners. Each frame it ASKS:
//   input.getMove()            movement vector (keyboard or virtual joystick)
//   input.action('fire')       is an action held right now?
//   input.pressed('jump')      was an action pressed since last frame? (consumes it)
//   input.consumeLook()        how far has the mouse / finger moved since last frame?
// Keyboard/mouse and touch feed the SAME actions, so the player controller never
// needs to know which device is being used. This "polling" style suits a game
// loop, and keeps browser quirks (pointer lock, focus loss) in one file.

import { DEFAULT_BINDINGS } from '../config/controls';

// `keys` for rebindable actions are filled in from the player's settings by
// setBindings(). Mouse buttons are fixed.
const ACTIONS = {
  fire: { keys: ['Mouse0'], virtual: 'fire' },
  aim: { keys: ['Mouse2'], virtual: 'aim' },
  sprint: { keys: [], virtual: 'sprint' },
  jump: { keys: [], virtual: 'jump' },
  reload: { keys: [], virtual: 'reload' },
  interact: { keys: [], virtual: 'interact' },
  walk: { keys: [], virtual: 'walk' },
};
// 'v:fire', 'v:jump'… built once instead of on every pressed() call.
const VIRTUAL_KEY = Object.fromEntries(Object.entries(ACTIONS).map(([name, a]) => [name, `v:${a.virtual}`]));

class InputSystem {
  keys = new Set();
  justPressed = new Set();
  look = { x: 0, y: 0 };
  locked = false;
  touchMode = false;
  element = null;
  listeners = [];
  lockListeners = new Set();

  // Virtual (on-screen) controls
  virtualMove = { x: 0, y: 0 };
  virtualHeld = new Set();
  bindings = { ...DEFAULT_BINDINGS };
  moveOut = { x: 0, y: 0, analog: false };
  lookOut = { x: 0, y: 0 };

  constructor() {
    this.setBindings(DEFAULT_BINDINGS);
  }

  /** Applies keyboard bindings (from Settings → Controls). */
  setBindings(bindings) {
    this.bindings = { ...DEFAULT_BINDINGS, ...bindings };
    const b = this.bindings;
    ACTIONS.sprint.keys = b.sprint === 'ShiftLeft' ? ['ShiftLeft', 'ShiftRight'] : [b.sprint];
    ACTIONS.jump.keys = [b.jump];
    ACTIONS.reload.keys = [b.reload];
    ACTIONS.interact.keys = [b.interact];
    ACTIONS.walk.keys = [b.walk];
  }

  attach(element) {
    this.detach();
    this.element = element;
    const on = (target, type, fn, opts) => {
      target.addEventListener(type, fn, opts);
      this.listeners.push(() => target.removeEventListener(type, fn, opts));
    };

    on(window, 'keydown', (e) => {
      if (!e.repeat) this.justPressed.add(e.code);
      this.keys.add(e.code);
      // Stop Space / arrows scrolling the page while playing.
      if (this.locked && ['Space', 'ArrowUp', 'ArrowDown', this.bindings.jump].includes(e.code)) e.preventDefault();
    });
    on(window, 'keyup', (e) => this.keys.delete(e.code));
    on(window, 'blur', () => this.keys.clear()); // avoid "stuck" keys after Alt-Tab
    on(document, 'mousemove', (e) => {
      if (!this.locked) return;
      this.look.x += e.movementX;
      this.look.y += e.movementY;
    });
    // Mouse buttons only count while the pointer is locked, so the click that
    // takes control doesn't also fire the weapon.
    on(document, 'mousedown', (e) => {
      if (!this.locked) return;
      const code = `Mouse${e.button}`;
      this.keys.add(code);
      this.justPressed.add(code);
    });
    on(document, 'mouseup', (e) => this.keys.delete(`Mouse${e.button}`));
    on(element, 'contextmenu', (e) => e.preventDefault());
    on(document, 'pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.element;
      if (!this.locked) this.keys.clear();
      this.lockListeners.forEach((fn) => fn(this.locked));
    });
  }

  detach() {
    this.listeners.forEach((off) => off());
    this.listeners = [];
    this.keys.clear();
    this.justPressed.clear();
    this.virtualHeld.clear();
    this.virtualMove = { x: 0, y: 0 };
    if (document.pointerLockElement) document.exitPointerLock();
    this.element = null;
    this.locked = false;
  }

  /** True when the player is allowed to control the operative. */
  get active() {
    return this.locked || this.touchMode;
  }

  isDown(a, b) {
    return this.keys.has(a) || (b !== undefined && this.keys.has(b));
  }

  anyDown(codes) {
    for (let i = 0; i < codes.length; i++) if (this.keys.has(codes[i])) return true;
    return false;
  }

  wasPressed(code) {
    const had = this.justPressed.has(code);
    this.justPressed.delete(code);
    return had;
  }

  /** Movement: x = right, y = forward, each −1…1. `analog` = from a joystick. */
  getMove() {
    const b = this.bindings;
    const kx = (this.isDown(b.right, 'ArrowRight') ? 1 : 0) - (this.isDown(b.left, 'ArrowLeft') ? 1 : 0);
    const ky = (this.isDown(b.forward, 'ArrowUp') ? 1 : 0) - (this.isDown(b.back, 'ArrowDown') ? 1 : 0);
    // One reused object (read it straight away; it changes next call).
    const m = this.moveOut;
    if (kx || ky) {
      m.x = kx;
      m.y = ky;
      m.analog = false;
    } else {
      m.x = this.virtualMove.x;
      m.y = this.virtualMove.y;
      m.analog = true;
    }
    return m;
  }

  action(name) {
    const a = ACTIONS[name];
    return this.anyDown(a.keys) || this.virtualHeld.has(a.virtual);
  }

  pressed(name) {
    const a = ACTIONS[name];
    let key = false;
    for (let i = 0; i < a.keys.length; i++) if (this.wasPressed(a.keys[i])) key = true;
    const virtual = this.wasPressed(VIRTUAL_KEY[name]);
    return key || virtual;
  }

  // ─── Virtual controls (TouchControls.jsx) ──────────────────────────────
  setVirtualMove(x, y) {
    this.virtualMove.x = x;
    this.virtualMove.y = y;
  }

  setVirtualHeld(name, held) {
    if (held) {
      if (!this.virtualHeld.has(name)) this.justPressed.add(`v:${name}`);
      this.virtualHeld.add(name);
    } else this.virtualHeld.delete(name);
  }

  tapVirtual(name) {
    this.justPressed.add(`v:${name}`);
  }

  addLook(dx, dy) {
    this.look.x += dx;
    this.look.y += dy;
  }

  /** Call once per frame; drops presses nobody asked about. */
  endFrame() {
    this.justPressed.clear();
  }

  consumeLook() {
    const out = this.lookOut; // reused; read it straight away
    out.x = this.look.x;
    out.y = this.look.y;
    this.look.x = 0;
    this.look.y = 0;
    return out;
  }

  /** Must be called from a click. Browsers refuse re-locking within ~1s of Esc. */
  requestLock() {
    if (!this.element || this.locked || this.touchMode) return;
    try {
      const result = this.element.requestPointerLock({ unadjustedMovement: true });
      result?.catch?.(() => {
        try {
          this.element.requestPointerLock()?.catch?.(() => {});
        } catch {
          /* ignore */
        }
      });
    } catch {
      /* ignore — the "click to take control" prompt stays visible */
    }
  }

  releaseLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  onLockChange(fn) {
    this.lockListeners.add(fn);
    return () => this.lockListeners.delete(fn);
  }
}

export const input = new InputSystem();
