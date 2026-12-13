import { usePlayerStore, WEAPON } from '../store/usePlayerStore';

// Weapon logic for the ARC-9 energy rifle: fire-rate cooldown, magazine,
// reserve ammo and timed reloads. No visuals here — the PlayerController
// asks this class whether a shot happens, then spawns effects.

export class Weapon {
  constructor(stats = WEAPON) {
    this.stats = stats;
    this.nextShotAt = 0;
    this.reloadStartedAt = -1;
  }

  get state() {
    return usePlayerStore.getState();
  }

  /** 0…1 while reloading, −1 otherwise. */
  reloadProgress(now) {
    if (this.reloadStartedAt < 0) return -1;
    return Math.min((now - this.reloadStartedAt) / this.stats.reloadTime, 1);
  }

  /** Returns 'fired', 'empty' or null (cooling down / reloading). */
  tryFire(now) {
    const s = this.state;
    if (s.reloading || now < this.nextShotAt) return null;
    if (s.ammo <= 0) {
      this.nextShotAt = now + 0.25;
      return 'empty';
    }
    this.nextShotAt = now + 1 / this.stats.fireRate;
    s.set({ ammo: s.ammo - 1 });
    return 'fired';
  }

  startReload(now) {
    const s = this.state;
    if (s.reloading || s.ammo >= this.stats.magSize || s.reserve <= 0) return false;
    this.reloadStartedAt = now;
    s.set({ reloading: true });
    return true;
  }

  cancelReload() {
    this.reloadStartedAt = -1;
    this.state.set({ reloading: false });
  }

  /** Finishes a reload once its time is up. Returns true on the frame it completes. */
  update(now) {
    if (this.reloadStartedAt < 0 || this.reloadProgress(now) < 1) return false;
    const s = this.state;
    const moved = Math.min(this.stats.magSize - s.ammo, s.reserve);
    s.set({ ammo: s.ammo + moved, reserve: s.reserve - moved, reloading: false });
    this.reloadStartedAt = -1;
    return true;
  }
}
