import * as THREE from 'three';
import { usePlayerStore, WEAPON } from '../store/usePlayerStore';
import { effects } from './effectsBus';
import { audio } from './AudioSystem';
import { POINTS } from '../data/level';

// Health, ammunition and suit-energy pickups.
//   • fixed pickups placed in the level (POINTS.pickups) come back 40 s after use
//   • enemies sometimes DROP one when destroyed; drops vanish after 30 s
// Walking within 1.5 m collects it — but only if you need it (a full health
// bar doesn't waste a med-cell).

export const PICKUP = {
  ammo: { label: 'Power cells', amount: 60 },
  health: { label: 'Med-cell', amount: 40 },
  energy: { label: 'Suit energy', amount: 50 },
};
export const PICKUP_COLORS = { ammo: '#3df2ff', health: '#4dffb8', energy: '#b98cff' };
const MAX_RESERVE =WEAPON.startReserve + WEAPON.magSize * 4;

class Pickups {
  items = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.items = POINTS.pickups.map((p, i) => ({
      id: `lvl-${i}`,
      type: p.type,
      pos: new THREE.Vector3(p.x, 0.6, p.z),
      active: true,
      respawn: 40,
      expiresAt: Infinity,
      readyAt: 0,
    }));
  }

  drop(type, x, y, z) {
    // Reuse an old, finished drop slot if there is one.
    const now = performance.now() / 1000;
    let slot = this.items.find((i) => i.id.startsWith('drop') && !i.active);
    // The renderer has 24 slots; past that, recycle the oldest drop.
    if (!slot && this.items.length >= 24) slot = this.items.filter((i) => i.id.startsWith('drop')).sort((a, b) => a.expiresAt - b.expiresAt)[0];
    if (!slot) {
      slot = { id: `drop-${this.items.length}`, pos: new THREE.Vector3(), respawn: 0 };
      this.items.push(slot);
    }
    Object.assign(slot, { type, active: true, expiresAt: now + 30, readyAt: now + 0.6 });
    slot.pos.set(x, Math.max(y, 0) + 0.6, z);
  }

  update(playerPos, alive) {
    const now = performance.now() / 1000;
    for (const item of this.items) {
      if (!item.active) {
        if (item.respawn && now >= item.readyAt) item.active = true;
        continue;
      }
      if (now > item.expiresAt) {
        item.active = false;
        continue;
      }
      if (!alive || now < item.readyAt) continue;
      const d = Math.hypot(playerPos.x - item.pos.x, playerPos.z - item.pos.z);
      if (d > 1.5 || Math.abs(playerPos.y + 0.6 - item.pos.y) > 2) continue;
      if (this.collect(item.type)) {
        item.active = false;
        item.readyAt = now + item.respawn;
        effects.emit('impact', { point: item.pos.clone(), normal: { x: 0, y: 1, z: 0 }, color: PICKUP_COLORS[item.type], count: 16 });
      }
    }
  }

  collect(type) {
    const s = usePlayerStore.getState();
    if (type === 'ammo') {
      if (s.reserve >= MAX_RESERVE) return false;
      s.set({ reserve: Math.min(MAX_RESERVE, s.reserve + PICKUP.ammo.amount) });
    } else if (type === 'energy') {
      if (s.energy >= s.maxEnergy) return false;
      s.set({ energy: Math.min(s.maxEnergy, s.energy + PICKUP.energy.amount) });
    } else {
      if (s.health >= s.maxHealth) return false;
      s.set({ health: Math.min(s.maxHealth, s.health + PICKUP.health.amount) });
    }
    audio.ui('pickup');
    effects.emit('toast', { text: `+${PICKUP[type].amount} ${PICKUP[type].label}`, tone: type === 'health' ? 'ok' : 'info' });
    return true;
  }
}

export const pickups = new Pickups();
