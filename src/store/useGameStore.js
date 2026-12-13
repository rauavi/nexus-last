import { create } from 'zustand';

// Session state (not saved): which screen is showing, which menu panel is
// open, and the in-game view state.
//
// Screens:
//   boot    – "press any key" splash; the first click also unlocks browser audio
//   menu    – main menu over the animated city
//   intro   – cinematic introduction (New Game)
//   deploy  – drop-pod checklist before entering the world
//   game    – the playable city: the operative, training drones, tactical map

// Default menu-camera shot for each screen (see CameraRig).
const SCREEN_CAMERA = { boot: 'boot', menu: 'menu', intro: 'boot', deploy: 'deploy' };

export const useGameStore = create((set) => ({
  screen: 'boot',
  panel: null, // null | 'missions' | 'settings' | 'controls' | 'about'
  cameraMode: 'boot',

  // In-game
  paused: false,
  viewMode: 'walk', // 'walk' | 'map'
  debug: false,
  zone: 'Drop Zone',

  setScreen: (screen) =>
    set({
      screen,
      panel: null,
      cameraMode: SCREEN_CAMERA[screen] ?? 'menu',
      paused: false,
      viewMode: 'walk',
    }),
  setCameraMode: (cameraMode) => set({ cameraMode }),
  openPanel: (panel) => set({ panel }),
  closePanel: () => set({ panel: null }),

  setPaused: (paused) => set({ paused, panel: null }),
  setViewMode: (viewMode) => set({ viewMode }),
  toggleDebug: () => set((s) => ({ debug: !s.debug })),
  setZone: (zone) => set({ zone }),
}));
