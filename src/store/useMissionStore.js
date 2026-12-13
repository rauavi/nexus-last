import { create } from 'zustand';

// Live state of the mission being played (session only, not saved — finished
// missions are saved in useProgressStore). The MissionSystem writes here; the
// HUD, overlays and world objects read from here.
export const INITIAL_MISSION = {
  missionId: 1,
  status: 'idle', // 'idle' | 'active' | 'complete' | 'failed'
  step: 0, // index of the objective currently being worked on
  progress: [], // per step: { value, target, done }
  visited: [], // zone ids visited this run (explore objectives)
  collected: [], // item ids picked up this run (energy cores, access key)
  activated: [], // interactables switched on this run (relay, terminal, transmitter)
  logsFound: 0, // data logs found this run
  kills: 0,
  elapsed: 0, // whole seconds of play (pauses and the map don't count)
  holdLeft: 0, // seconds left on a "hold" objective
  holdOutside: false, // player left the hold area
  result: null, // filled on completion: { score, time, kills, … }
};

export const useMissionStore = create((set) => ({
  ...INITIAL_MISSION,
  set: (partial) => set(partial),
}));
