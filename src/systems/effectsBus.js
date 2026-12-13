// A tiny event bus for visual effects.
// Game logic says WHAT happened (effects.emit('impact', {...})); the effects
// components decide how it looks. Neither needs to import the other.
const listeners = new Map();

export const effects = {
  on(type, fn) {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
    return () => listeners.get(type).delete(fn);
  },
  emit(type, payload) {
    listeners.get(type)?.forEach((fn) => fn(payload));
  },
  /** Total live listeners — leak checks (a number that keeps growing = a leak). */
  count() {
    let n = 0;
    listeners.forEach((set) => (n += set.size));
    return n;
  },
};

if (import.meta.env.DEV) window.nexusEffects = effects;
