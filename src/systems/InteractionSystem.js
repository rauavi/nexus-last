import { missions, INTERACTABLES } from './MissionSystem';
import { playerState } from './playerState';
import { audio } from './AudioSystem';
import { effects } from './effectsBus';

// InteractionSystem — "Press E to …".
//
// Every frame the PlayerController calls update(): it finds the closest
// interactable within reach that the MissionSystem says is visible, and
// publishes it in playerState.interact for the HUD prompt. When E (or the
// touch USE button) is pressed, use() asks the MissionSystem to act on it.
//
// Locked things still show a prompt — with the reason — so the player always
// knows what to do next ("Access key required").

const REACH_HEIGHT = 2.5; // can't use things on a different floor

class InteractionSystem {
  focus = null; // { item, locked, reason }
  lastDenied = 0;

  update(pos, alive) {
    let best = null;
    let bestD = Infinity;
    if (alive) {
      for (const item of INTERACTABLES) {
        const d = Math.hypot(pos.x - item.pos.x, pos.z - item.pos.z);
        if (d > item.radius || d >= bestD || Math.abs(pos.y) > REACH_HEIGHT) continue;
        const a = missions.availability(item);
        if (!a.visible) continue;
        best = { item, locked: Boolean(a.locked), reason: a.reason ?? '' };
        bestD = d;
      }
    }
    this.focus = best;
    const prev = playerState.interact;
    // Only replace the object when something changed, so the HUD can compare cheaply.
    if (!best) playerState.interact = null;
    else if (!prev || prev.id !== best.item.id || prev.locked !== best.locked || prev.reason !== best.reason) {
      playerState.interact = { id: best.item.id, prompt: best.item.prompt, locked: best.locked, reason: best.reason };
    }
  }

  /** E pressed. Returns true if something happened. */
  use() {
    const f = this.focus;
    if (!f) return false;
    if (f.locked) {
      const now = performance.now();
      if (now - this.lastDenied > 600) {
        this.lastDenied = now;
        audio.ui('denied');
        effects.emit('toast', { text: f.reason, tone: 'danger' });
      }
      return false;
    }
    missions.use(f.item);
    playerState.tutorial.interacts = (playerState.tutorial.interacts ?? 0) + 1;
    this.focus = null;
    playerState.interact = null;
    return true;
  }
}

export const interactions = new InteractionSystem();
