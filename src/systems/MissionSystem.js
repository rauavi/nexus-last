import { getMission, MISSIONS, SCORE, DATA_LOGS } from '../data/missions';
import { POINTS, DOORS, zoneAt } from '../data/level';
import { doorState, collisionWorld } from './world';
import { effects } from './effectsBus';
import { audio } from './AudioSystem';
import { playerState } from './playerState';
import { useMissionStore, INITIAL_MISSION } from '../store/useMissionStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { useProgressStore } from '../store/useProgressStore';

// ════════════════════════════════════════════════════════════════════════════
//  MissionSystem — turns gameplay events into mission progress.
//
//  The missions themselves are data (data/missions.js). Each has a list of
//  `steps`; this system:
//    • listens for events: an enemy died, an item was collected, the player
//      pressed E at something, the player moved (zones, areas)
//    • counts progress for every step (so a core picked up early still counts)
//    • completes steps strictly IN ORDER, so a mission can never finish
//      without every objective being met
//    • opens doors, starts enemy waves, saves checkpoints, awards score
//    • on the last step: works out the result and saves it (useProgressStore)
//
//  It has no visuals. The HUD and world objects read useMissionStore.
// ════════════════════════════════════════════════════════════════════════════

const P = POINTS;

/**
 * Everything the player can press E on. `missions` = which missions it exists in.
 * kind: 'objective' (a step target), 'core' / 'key' (collected), 'log' (lore).
 */
export const INTERACTABLES = [
  { id: 'relay', kind: 'objective', pos: P.signalRelay, radius: 3.6, prompt: 'Trace the signal', missions: [1] },
  ...P.energyCores.map((c) => ({ id: c.id, kind: 'core', pos: c, radius: 2.2, prompt: 'Collect energy core', missions: [1] })),
  { id: 'accessKey', kind: 'key', pos: P.accessKey, radius: 2.2, prompt: 'Take the access key', missions: [2] },
  { id: 'restrictedDoor', kind: 'objective', pos: { x: -32.2, z: -62 }, radius: 3.4, prompt: 'Unlock the restricted door', missions: [2] },
  { id: 'mainTerminal', kind: 'objective', pos: { x: 0, z: -80.2 }, radius: 2.8, prompt: 'Activate the main terminal', missions: [3] },
  { id: 'transmitter', kind: 'objective', pos: { x: 0, z: -107.4 }, radius: 3.2, prompt: 'Activate the final transmission', missions: [4] },
  ...P.dataLogs.map((l) => ({ id: l.id, kind: 'log', pos: l, radius: 2, prompt: 'Download data log', missions: [1, 2, 3, 4] })),
];

// Messages shown when key objectives are activated (story beats).
const TRANSMISSIONS = {
  relay: {
    title: 'Relay trace complete',
    text: 'The signal is re-broadcast here, not born here. Its source is due north: the Central Energy Chamber. Uplink needs power: recover three energy cores.',
  },
  mainTerminal: {
    title: 'Kairos core · decrypted',
    text: 'The colony never went silent. The transmitter in the energy chamber has been repeating one message for 41 days, and something keeps it powered. Chamber door released.',
  },
  transmitter: {
    title: 'Final transmission',
    text: 'Uplink engaged. Hold position while the message reaches orbit. Defence drones are waking up.',
  },
};

const KEY_REQUIRED = 'Access key required';
// Why an objective target can't be used yet (otherwise: "First: <current objective>").
const LOCKED_REASON = {
  mainTerminal: 'Guardian lockdown · defeat the Guardians',
  transmitter: 'Sentinel interference · defeat the Heavy Sentinel',
};

function targetOf(step) {
  if (step.type === 'explore') return step.zones.length;
  if (step.type === 'collect' || step.type === 'kill') return step.count;
  if (step.type === 'hold') return step.seconds;
  return 1;
}

class MissionSystem {
  mission = MISSIONS[0];
  elapsed = 0;
  holdTime = 0;
  checkpoint = { x: 0, z: 0, yaw: 0 };
  /** Live enemy list, provided by the EnemyManager (for kill-objective markers). */
  enemies = [];

  get state() {
    return useMissionStore.getState();
  }

  get active() {
    return this.state.status === 'active';
  }

  /** Start (or restart) a mission: fresh progress, doors set, checkpoint at the spawn. */
  start(id) {
    const m = getMission(id);
    this.mission = m;
    this.elapsed = 0;
    this.holdTime = 0;
    this.checkpoint = { ...m.spawn };
    useMissionStore.setState({
      ...INITIAL_MISSION,
      missionId: m.id,
      status: 'active',
      progress: m.steps.map((s) => ({ value: 0, target: targetOf(s), done: false })),
      visited: [],
      collected: [],
      activated: [],
    });
    for (const d of DOORS) this.setDoor(d.id, Boolean(m.doors?.[d.id]), true);
    this.onStepStart(0);
  }

  // ─── Events ─────────────────────────────────────────────────────────────

  onKill(enemy) {
    if (!this.active) return;
    const s = this.state;
    const progress = s.progress.map((p, i) => {
      const step = this.mission.steps[i];
      const counts = step.type === 'kill' && step.kind === enemy.kind && (!step.groups || step.groups.includes(enemy.group));
      return counts && !p.done ? { ...p, value: Math.min(p.target, p.value + 1) } : p;
    });
    useMissionStore.setState({ progress, kills: s.kills + 1 });
    this.evaluate();
  }

  /** Called every frame while playing. */
  tick(dt, pos) {
    if (!this.active) return;
    this.elapsed += dt;
    const s = this.state;
    const patch = {};
    if (Math.floor(this.elapsed) !== s.elapsed) patch.elapsed = Math.floor(this.elapsed);

    // Zones visited (explore objectives).
    const zone = zoneAt(pos.x, pos.z).id;
    let progress = s.progress;
    if (!s.visited.includes(zone)) {
      const visited = [...s.visited, zone];
      patch.visited = visited;
      progress = progress.map((p, i) => {
        const step = this.mission.steps[i];
        if (step.type !== 'explore' || p.done) return p;
        return { ...p, value: step.zones.filter((z) => visited.includes(z)).length };
      });
    }

    // The current step may depend on where you stand.
    const i = s.step;
    const step = this.mission.steps[i];
    if (step?.type === 'reach') {
      const inside = Math.hypot(pos.x - step.point.x, pos.z - step.point.z) < step.radius;
      if (inside && progress[i].value === 0) progress = progress.map((p, k) => (k === i ? { ...p, value: 1 } : p));
    } else if (step?.type === 'hold') {
      const inside = Math.hypot(pos.x - step.point.x, pos.z - step.point.z) < step.radius;
      if (inside) this.holdTime += dt;
      const value = Math.min(step.seconds, Math.floor(this.holdTime));
      if (value !== progress[i].value) progress = progress.map((p, k) => (k === i ? { ...p, value } : p));
      if (inside === s.holdOutside) patch.holdOutside = !inside;
    }
    if (progress !== s.progress) patch.progress = progress;
    if (Object.keys(patch).length) useMissionStore.setState(patch);
    if (patch.progress) this.evaluate();
  }

  /** Can the player use this interactable right now? → { visible, locked, reason } */
  availability(item) {
    const s = this.state;
    if (s.status !== 'active' || !item.missions.includes(this.mission.id)) return { visible: false };
    if (item.kind === 'log') return { visible: !useProgressStore.getState().dataLogs.includes(item.id) };
    if (item.kind === 'core' || item.kind === 'key') return { visible: !s.collected.includes(item.id) };
    // Objective targets: usable once every earlier step is done.
    if (s.activated.includes(item.id)) return { visible: false };
    const index = this.mission.steps.findIndex((st) => st.target === item.id);
    if (index < 0) return { visible: false };
    if (item.id === 'restrictedDoor' && !s.collected.includes('accessKey')) return { visible: true, locked: true, reason: KEY_REQUIRED };
    if (s.step < index) {
      return { visible: true, locked: true, reason: LOCKED_REASON[item.id] ?? `First: ${this.mission.objectives[s.step]}` };
    }
    return { visible: true };
  }

  /** The player pressed E at `item` (already checked with availability()). */
  use(item) {
    const s = this.state;
    const burst = (color) =>
      effects.emit('impact', { point: { x: item.pos.x, y: 1.4, z: item.pos.z }, normal: { x: 0, y: 1, z: 0 }, color, count: 28, speed: 4 });

    if (item.kind === 'log') {
      if (!useProgressStore.getState().findDataLog(item.id)) return;
      this.addScore(SCORE.dataLog);
      useMissionStore.setState({ logsFound: s.logsFound + 1 });
      const log = DATA_LOGS[item.id];
      const found = useProgressStore.getState().dataLogs.length;
      effects.emit('datalog', { title: log.title, text: log.text, tag: `Data log ${found}/${Object.keys(DATA_LOGS).length}` });
      audio.ui('collect');
      burst('#4dffb8');
      return;
    }

    if (item.kind === 'core' || item.kind === 'key') {
      const collected = [...s.collected, item.id];
      const type = item.kind === 'core' ? 'core' : 'accessKey';
      const progress = s.progress.map((p, i) => {
        const step = this.mission.steps[i];
        const counts = (step.type === 'collect' && step.item === type) || (step.type === 'interact' && step.target === item.id);
        return counts && !p.done ? { ...p, value: Math.min(p.target, p.value + 1) } : p;
      });
      useMissionStore.setState({ collected, progress });
      audio.ui('collect');
      burst(item.kind === 'core' ? '#3df2ff' : '#b98cff');
      if (item.kind === 'core') {
        this.addScore(SCORE.core);
        const n = collected.filter((c) => c.startsWith('core')).length;
        effects.emit('toast', { text: `Energy core secured · ${n}/${P.energyCores.length}`, tone: 'ok' });
      } else {
        effects.emit('toast', { text: 'Access key acquired', tone: 'ok' });
      }
      this.evaluate();
      return;
    }

    // Objective targets
    const progress = s.progress.map((p, i) => (this.mission.steps[i].target === item.id ? { ...p, value: 1 } : p));
    useMissionStore.setState({ activated: [...s.activated, item.id], progress });
    audio.ui('interact');
    burst('#ff8a3d');
    if (item.id === 'restrictedDoor') this.setDoor('restricted-door', true);
    if (item.id === 'mainTerminal') this.setDoor('chamber-door', true);
    if (TRANSMISSIONS[item.id]) {
      audio.ui('transmission');
      effects.emit('datalog', { ...TRANSMISSIONS[item.id], tag: 'Incoming transmission', tone: 'signal' });
    }
    this.evaluate();
  }

  // ─── Step flow ──────────────────────────────────────────────────────────

  /** Completes steps in order while their conditions are met. */
  evaluate() {
    let s = this.state;
    while (s.status === 'active' && s.step < this.mission.steps.length) {
      const p = s.progress[s.step];
      if (p.value < p.target) break;
      const done = s.step;
      const progress = s.progress.map((q, i) => (i === done ? { ...q, done: true } : q));
      useMissionStore.setState({ progress, step: done + 1 });
      this.onStepComplete(done);
      if (done + 1 >= this.mission.steps.length) {
        this.complete();
        return;
      }
      this.onStepStart(done + 1);
      s = this.state;
    }
  }

  onStepComplete(i) {
    this.addScore(SCORE.objective);
    audio.ui('objective');
    effects.emit('toast', { text: `Objective complete · ${this.mission.objectives[i]}`, tone: 'ok' });
    // Checkpoint: you'll redeploy here if you go down.
    if (playerState.grounded) this.checkpoint = { x: playerState.x, z: playerState.z, yaw: playerState.yaw };
  }

  onStepStart(i) {
    const step = this.mission.steps[i];
    if (!step) return;
    if (step.type === 'hold') {
      this.holdTime = 0;
      useMissionStore.setState({ holdOutside: false });
    }
    if (step.wave) effects.emit('wave', { wave: step.wave });
    if (i > 0) effects.emit('objective', { index: i, text: this.mission.objectives[i] });
  }

  complete() {
    const m = this.mission;
    const s = this.state;
    const time = Math.round(this.elapsed);
    const timeBonus = Math.max(0, m.parTime - time) * SCORE.timeBonusPerSecond;
    this.addScore(SCORE.missionBase + timeBonus);
    const score = usePlayerStore.getState().score;
    const { firstClear } = useProgressStore.getState().completeMission(m.id, score, time, m.xp);
    const cores = s.collected.filter((c) => c.startsWith('core')).length;
    useMissionStore.setState({
      status: 'complete',
      result: {
        score,
        time,
        timeBonus,
        parTime: m.parTime,
        kills: s.kills,
        collectibles: cores + s.logsFound,
        xp: firstClear ? m.xp : Math.round(m.xp * 0.2),
        firstClear,
        reward: m.reward,
        nextId: MISSIONS.some((x) => x.id === m.id + 1) ? m.id + 1 : null,
      },
    });
    audio.ui('missionComplete');
  }

  /** The operative went down. */
  fail() {
    if (!this.active) return;
    useMissionStore.setState({ status: 'failed' });
    audio.ui('missionFailed');
  }

  /** Redeploy at the last checkpoint, keeping objectives and score. */
  resumeFromCheckpoint() {
    useMissionStore.setState({ status: 'active' });
    effects.emit('respawn', { at: this.checkpoint, keepScore: true });
    this.onStepStart(this.state.step); // re-arm the current step (e.g. restart a hold)
  }

  /** Start the same mission again from scratch. */
  restart() {
    this.start(this.mission.id);
    effects.emit('respawn', { at: this.mission.spawn, restart: true });
  }

  // ─── Helpers ────────────────────────────────────────────────────────────

  addScore(n) {
    const ps = usePlayerStore.getState();
    ps.set({ score: ps.score + n });
  }

  setDoor(id, open, silent = false) {
    if (!doorState[id]) return;
    const was = doorState[id].open;
    doorState[id].open = open;
    collisionWorld.setEnabled(id, !open);
    if (!silent && open && !was) {
      audio.ui('doorOpen');
      const door = DOORS.find((d) => d.id === id);
      effects.emit('toast', { text: `${door.label} · unlocked`, tone: 'info' });
    }
  }

  /** Where the objective marker should point: { x, y, z } or null. */
  waypoint(pos) {
    const s = this.state;
    if (s.status !== 'active') return null;
    const step = this.mission.steps[s.step];
    if (!step) return null;
    if (step.type === 'collect') {
      // Nearest core not yet collected.
      let best = null;
      let bestD = Infinity;
      for (const c of P.energyCores) {
        if (s.collected.includes(c.id)) continue;
        const d = Math.hypot(c.x - pos.x, c.z - pos.z);
        if (d < bestD) {
          bestD = d;
          best = { x: c.x, y: 2, z: c.z };
        }
      }
      return best;
    }
    if (step.type === 'kill') {
      let best = null;
      let bestD = Infinity;
      for (const e of this.enemies) {
        if (e.state === 'dead' || e.kind !== step.kind || (step.groups && !step.groups.includes(e.group))) continue;
        const d = e.pos.distanceTo(pos);
        if (d < bestD) {
          bestD = d;
          best = { x: e.pos.x, y: e.pos.y + (e.cfg.flying ? 0.6 : e.cfg.height + 0.5), z: e.pos.z };
        }
      }
      return best;
    }
    if (step.type === 'interact' && step.target === 'restrictedDoor' && !s.collected.includes('accessKey')) {
      return { x: P.accessKey.x, y: 2, z: P.accessKey.z };
    }
    return step.waypoint ? { x: step.waypoint.x, y: 2.2, z: step.waypoint.z } : null;
  }

  /** HUD hint for the current step (e.g. "Return to the transmitter"). */
  hint() {
    const s = this.state;
    const step = this.mission.steps[s.step];
    if (!step) return '';
    if (step.type === 'hold' && s.holdOutside) return 'Return to the transmitter!';
    if (step.type === 'interact' && step.target === 'restrictedDoor' && !s.collected.includes('accessKey')) return 'Find the access key first';
    return step.hint ?? '';
  }
}

export const missions = new MissionSystem();
