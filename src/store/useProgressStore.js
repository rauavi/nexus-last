import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { safeStorage } from '../utils/storage';
import { MISSIONS } from '../data/missions';

// Campaign progress (saved locally). Only game data is stored — nothing personal.
const INITIAL_PROGRESS = {
  hasSave: false,
  currentMission: 1,
  unlockedMissions: [1],
  completedMissions: [],
  highScore: 0,
  xp: 0,
  bestScores: {}, // { [missionId]: best score }
  bestTimes: {}, // { [missionId]: fastest time in seconds }
  dataLogs: [], // ids of lore logs found (collectibles)
};

export const useProgressStore = create(
  persist(
    (set, get) => ({
      ...INITIAL_PROGRESS,

      startNewGame: () => set({ ...INITIAL_PROGRESS, hasSave: true }),

      /**
       * Called by the MissionSystem when every objective is met. Unlocks the
       * next mission, adds XP (only the first time) and keeps best score/time.
       */
      completeMission: (id, score, time, xp) => {
        const s = get();
        const next = id + 1;
        const hasNext = MISSIONS.some((m) => m.id === next);
        const firstClear = !s.completedMissions.includes(id);
        set({
          completedMissions: [...new Set([...s.completedMissions, id])],
          unlockedMissions: hasNext ? [...new Set([...s.unlockedMissions, next])] : s.unlockedMissions,
          currentMission: hasNext ? next : id,
          highScore: Math.max(s.highScore, score),
          xp: s.xp + (firstClear ? xp : Math.round(xp * 0.2)), // replays still give a little
          bestScores: { ...s.bestScores, [id]: Math.max(s.bestScores[id] ?? 0, score) },
          bestTimes: { ...s.bestTimes, [id]: Math.min(s.bestTimes[id] ?? Infinity, time) },
        });
        return { firstClear };
      },

      /** Returns true if this log was new. */
      findDataLog: (id) => {
        if (get().dataLogs.includes(id)) return false;
        set({ dataLogs: [...get().dataLogs, id] });
        return true;
      },

      selectMission: (id) => {
        if (get().unlockedMissions.includes(id)) set({ currentMission: id, hasSave: true });
      },

      resetProgress: () => set({ ...INITIAL_PROGRESS, tutorialDone: false }),

      // The controls tutorial is about the player, not the campaign, so starting
      // a new game doesn't bring it back. "Reset progress" does.
      tutorialDone: false,
      setTutorialDone: (tutorialDone) => set({ tutorialDone }),
    }),
    {
      name: 'progress',
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({
        ...Object.fromEntries(Object.keys(INITIAL_PROGRESS).map((k) => [k, state[k]])),
        tutorialDone: state.tutorialDone,
      }),
    }
  )
);
