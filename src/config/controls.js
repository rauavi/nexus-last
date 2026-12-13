// Keyboard bindings that players can change (Settings → Controls).
// Values are KeyboardEvent.code strings, which name the physical key, so the
// layout works the same on QWERTY, AZERTY, etc. Mouse buttons, Esc (pause),
// M (map) and the arrow keys (always move) are fixed.

export const DEFAULT_BINDINGS = {
  forward: 'KeyW',
  back: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  sprint: 'ShiftLeft',
  jump: 'Space',
  reload: 'KeyR',
  interact: 'KeyE',
  walk: 'KeyC',
};

export const BINDING_LABELS = {
  forward: 'Move forward',
  back: 'Move back',
  left: 'Strafe left',
  right: 'Strafe right',
  sprint: 'Sprint',
  jump: 'Jump',
  reload: 'Reload',
  interact: 'Interact / use',
  walk: 'Walk toggle',
};

/** Keys that can't be bound because the game or browser already uses them. */
export const RESERVED_KEYS = new Set(['Escape', 'KeyM', 'F3', 'Backquote', 'Tab', 'F11', 'F5', 'MetaLeft', 'MetaRight']);

/** Short readable name for a key code: 'KeyW' → 'W', 'ShiftLeft' → 'L-Shift'. */
export function keyLabel(code = '') {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  const named = {
    Space: 'Space',
    ShiftLeft: 'L-Shift',
    ShiftRight: 'R-Shift',
    ControlLeft: 'L-Ctrl',
    ControlRight: 'R-Ctrl',
    AltLeft: 'L-Alt',
    AltRight: 'R-Alt',
    CapsLock: 'Caps',
    Enter: 'Enter',
    Backspace: 'Bksp',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Minus: '-',
    Equal: '=',
  };
  return named[code] ?? code;
}
