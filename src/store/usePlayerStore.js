import { create } from 'zustand';
import { useProgressStore } from './useProgressStore';
import { perksFor } from '../data/missions';

// Live operative status for the current session (not saved).
// Values that change a few times a second (ammo, health) live here so the HUD
// can react. Values that change every frame (position) live in playerState.
export const WEAPON = {
  name: 'ARC-9',
  magSize: 30,
  startReserve: 240,
  fireRate: 8, // shots per second
  reloadTime: 1.6, // seconds
  damage: 20,
  range: 250,
};

const INITIAL = {
  health: 100,
  maxHealth: 100,
  shield: 100,
  maxShield: 100,
  energy: 100,
  maxEnergy: 100,
  ammo: WEAPON.magSize,
  reserve: WEAPON.startReserve,
  reloading: false,
  aiming: false,
  dead: false,
  score: 0,
  targetsDestroyed: 0,
  lastDamageAt: -10,
};

export const usePlayerStore = create((set, get) => ({
  ...INITIAL,
  damageMult: 1,

  /**
   * Fresh operative. Mission rewards (perks) raise the maxima.
   * `keepScore` is used when redeploying from a checkpoint mid-mission.
   */
  reset: ({ keepScore = false } = {}) => {
    const perks = perksFor(useProgressStore.getState().completedMissions);
    const keep = keepScore ? { score: get().score, targetsDestroyed: get().targetsDestroyed } : {};
    set({
      ...INITIAL,
      maxShield: perks.maxShield,
      shield: perks.maxShield,
      maxHealth: perks.maxHealth,
      health: perks.maxHealth,
      damageMult: perks.damageMult,
      ...keep,
    });
  },
  set: (partial) => set(partial),
  addScore: (n) => set((s) => ({ score: s.score + n })),

  /** Shields absorb damage first, then health. Returns true if this killed the operative. */
  takeDamage: (amount) => {
    const s = get();
    if (s.dead) return false;
    const absorbed = Math.min(s.shield, amount);
    const health = Math.max(0, s.health - (amount - absorbed));
    set({ shield: s.shield - absorbed, health, dead: health <= 0, lastDamageAt: performance.now() });
    return health <= 0;
  },

  refill: () => set({ ammo: WEAPON.magSize, reserve: WEAPON.startReserve, reloading: false }),
}));
