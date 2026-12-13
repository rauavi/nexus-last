import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { safeStorage } from '../utils/storage';
import { recommendedQuality } from '../utils/device';
import { DEFAULT_BINDINGS } from '../config/controls';

// Player settings, saved to localStorage automatically by Zustand's `persist`
// middleware. Any component can read a single value with
//   const quality = useSettingsStore((s) => s.quality)
// and only re-renders when that value changes.
export const DEFAULT_SETTINGS = {
  quality: recommendedQuality(), // 'low' | 'medium' | 'high'
  performanceMode: false,
  showFps: false,
  mouseSensitivity: 1, // multiplier, 0.2 – 2
  cameraSensitivity: 1,
  invertY: false,
  masterVolume: 0.8,
  musicVolume: 0.6,
  sfxVolume: 0.8,
  muted: false,
  showMinimap: true,
  cameraShake: true,
  keyBindings: { ...DEFAULT_BINDINGS },
};

export const useSettingsStore = create(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      setSetting: (key, value) => set({ [key]: value }),
      resetSettings: () => set({ ...DEFAULT_SETTINGS, keyBindings: { ...DEFAULT_BINDINGS } }),
      /** Binds `code` to `action`. If another action used that key, the two swap. */
      bindKey: (action, code) =>
        set((s) => {
          const next = { ...s.keyBindings };
          const clash = Object.keys(next).find((a) => next[a] === code && a !== action);
          if (clash) next[clash] = next[action];
          next[action] = code;
          return { keyBindings: next };
        }),
      resetBindings: () => set({ keyBindings: { ...DEFAULT_BINDINGS } }),
    }),
    {
      name: 'settings',
      version: 1,
      // Older saves don't have newer keys (e.g. keyBindings): fill them from the defaults.
      merge: (saved, current) => ({
        ...current,
        ...(saved || {}),
        keyBindings: { ...DEFAULT_BINDINGS, ...(saved?.keyBindings || {}) },
      }),
      storage: createJSONStorage(() => safeStorage),
      // Save values only, never functions.
      partialize: (state) =>
        Object.fromEntries(Object.keys(DEFAULT_SETTINGS).map((k) => [k, state[k]])),
    }
  )
);
