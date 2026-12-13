import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { Enemy } from '../../systems/EnemyAI';
import { combat } from '../../systems/CombatSystem';
import { projectiles } from '../../systems/projectiles';
import { pickups } from '../../systems/pickups';
import { effects } from '../../systems/effectsBus';
import { audio } from '../../systems/AudioSystem';
import { playerState } from '../../systems/playerState';
import { useGameStore } from '../../store/useGameStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { ENEMY_TYPES, ENEMY_GROUPS } from '../../data/enemies';
import { PATROLS } from '../../data/level';
import { getMission } from '../../data/missions';
import { missions } from '../../systems/MissionSystem';
import { useProgressStore } from '../../store/useProgressStore';
import { BUILDERS, disposeEnemyAssets } from './enemyModels';

// EnemyManager — spawns every enemy, runs their AI each frame, and turns the
// AI's decisions ("fire now", "strike now") into real game events:
// projectiles, melee hits, shockwaves, explosions, sounds, score and drops.
//
// The AI (systems/EnemyAI.js) only decides; this component makes things happen.

const RESPAWN_AFTER = 45; // seconds — destroyed patrols are replaced while you're far away
const muzzle = new THREE.Vector3();

/** Hides an enemy until a mission wave wakes it (it can't be seen, shot or respawn). */
function sleep(enemy) {
  enemy.state = 'dead';
  enemy.removed = true;
  enemy.dormant = true;
  enemy.respawnAt = Infinity;
}
const vel = new THREE.Vector3();
const aim = new THREE.Vector3();

/** Volume for a sound made `d` metres away (silent beyond ~70 m). */
const falloff = (d) => (d > 70 ? 0 : 1 / (1 + d / 12));

const FAR_UPDATE = 90; // metres — beyond this, unaware enemies update at 1/4 rate
let frame = 0;

export function EnemyManager() {
  const camera = useThree((s) => s.camera);

  const world = useMemo(() => {
    const shockwaves = []; // active ground-slam rings
    const timers = []; // delayed events (sequenced explosions)
    let lastAlertToast = -10;
    const list = [];

    const hooks = {
      sound(enemy, name) {
        const v = falloff(enemy.distToPlayer);
        if (v <= 0) return;
        const map = {
          alert: 'enemyAlert',
          charge: enemy.kind === 'scoutDrone' ? 'droneCharge' : enemy.kind === 'guardian' ? 'guardianCharge' : 'sentinelCharge',
          slamCharge: 'sentinelCharge',
        };
        if (map[name]) audio.ui(map[name], v);
      },

      // Squad behaviour: one enemy spotting you alerts its neighbours.
      alert(enemy) {
        for (const other of list) {
          if (other === enemy || other.state === 'dead') continue;
          if (other.pos.distanceTo(enemy.pos) < 20) other.notice(true);
        }
        const now = performance.now() / 1000;
        if (now - lastAlertToast > 5) {
          lastAlertToast = now;
          playerState.alertAt = performance.now();
          effects.emit('toast', { text: `Hostile contact · ${enemy.cfg.name}`, tone: 'danger' });
        }
      },

      fire(enemy) {
        const cfg = enemy.cfg;
        const p = combat.player.pos;
        if (enemy.kind === 'heavySentinel') {
          // Mortar: a lobbed plasma ball aimed at where you're standing (keep moving!).
          enemy.side = enemy.side === 1 ? -1 : 1;
          enemy.recoil = enemy.side === 1 ? [1, 0] : [0, 1];
          setTimeout(() => (enemy.recoil = [0, 0]), 120);
          enemy.muzzlePosition(muzzle, enemy.side);
          aim.set(p.x + (Math.random() - 0.5) * 3, p.y, p.z + (Math.random() - 0.5) * 3);
          const dx = aim.x - muzzle.x;
          const dz = aim.z - muzzle.z;
          const flat = Math.hypot(dx, dz);
          const t = THREE.MathUtils.clamp(flat / cfg.projectileSpeed, 0.7, 2.2);
          const g = 9;
          vel.set(dx / t, (aim.y - muzzle.y + 0.5 * g * t * t) / t, dz / t);
          projectiles.spawn({ pos: muzzle, vel, gravity: g, damage: cfg.damage, radius: cfg.projectileSize, splash: cfg.splashRadius, color: '#ff7a2a', life: 5 });
          effects.emit('flash', { point: muzzle.clone(), color: '#ff8a3d', size: 1.1 });
          audio.ui('sentinelShot', falloff(enemy.distToPlayer));
        } else {
          // Drone: a fast bolt at your chest, with a little aim error.
          enemy.muzzlePosition(muzzle);
          aim.set(p.x, p.y + 1.2, p.z).sub(muzzle).normalize();
          aim.x += (Math.random() - 0.5) * 2 * cfg.accuracy;
          aim.y += (Math.random() - 0.5) * 2 * cfg.accuracy;
          aim.z += (Math.random() - 0.5) * 2 * cfg.accuracy;
          vel.copy(aim.normalize()).multiplyScalar(cfg.projectileSpeed);
          projectiles.spawn({ pos: muzzle, vel, damage: cfg.damage, radius: cfg.projectileSize, color: '#ff3d5a' });
          effects.emit('flash', { point: muzzle.clone(), color: '#ff4a5f', size: 0.45 });
          audio.ui('droneShot', falloff(enemy.distToPlayer));
        }
      },

      // Guardian arc-blade: hits everything in a cone in front of it.
      strike(enemy) {
        const cfg = enemy.cfg;
        const p = combat.player.pos;
        const fx = -Math.sin(enemy.yaw);
        const fz = -Math.cos(enemy.yaw);
        const front = new THREE.Vector3(enemy.pos.x + fx * 1.4, enemy.pos.y + 0.1, enemy.pos.z + fz * 1.4);
        effects.emit('shockwave', { point: front, radius: cfg.strikeRadius * 0.8, duration: 0.3, color: '#ff4a2a' });
        effects.emit('impact', { point: front.clone().setY(enemy.pos.y + 1), normal: { x: fx, y: 0.3, z: fz }, color: '#ff7a3d', count: 24, speed: 5 });
        audio.ui('guardianStrike', falloff(enemy.distToPlayer));
        const dx = p.x - enemy.pos.x;
        const dz = p.z - enemy.pos.z;
        const d = Math.hypot(dx, dz);
        const angle = Math.acos(THREE.MathUtils.clamp((dx * fx + dz * fz) / (d || 1), -1, 1));
        if (d < cfg.strikeRadius && angle < ((cfg.strikeArc / 2) * Math.PI) / 180 && Math.abs(p.y - enemy.pos.y) < 2) {
          combat.damagePlayer(cfg.damage, enemy.pos, { shake: 0.7 });
        }
      },

      // Sentinel ground slam: an expanding ring. Jump over it!
      slam(enemy) {
        const center = enemy.pos.clone();
        shockwaves.push({ center, r: 0.5, max: 11, speed: 16, hit: false, damage: enemy.cfg.slamDamage });
        effects.emit('shockwave', { point: center, radius: 11, duration: 11 / 16, color: '#ff8a3d' });
        effects.emit('impact', { point: center.clone().setY(0.2), normal: { x: 0, y: 1, z: 0 }, color: '#ffb05a', count: 40, speed: 6 });
        audio.ui('slam', falloff(enemy.distToPlayer));
        playerState.shake = Math.max(playerState.shake, 1.2 * falloff(enemy.distToPlayer));
      },

      died(enemy) {
        const cfg = enemy.cfg;
        const ps = usePlayerStore.getState();
        ps.set({ score: ps.score + cfg.score, targetsDestroyed: ps.targetsDestroyed + 1 });
        effects.emit('toast', { text: `${cfg.name} destroyed · +${cfg.score}`, tone: 'ok' });
        // Bosses and wave enemies don't come back on their own.
        enemy.respawnAt = enemy.kind === 'heavySentinel' || enemy.wave ? Infinity : performance.now() / 1000 + RESPAWN_AFTER;
        missions.onKill(enemy);
        const v = falloff(enemy.distToPlayer);
        if (enemy.kind === 'scoutDrone') {
          effects.emit('impact', { point: enemy.center.clone(), normal: { x: 0, y: 1, z: 0 }, color: '#ffb05a', count: 20 });
          audio.ui('droneDown', v);
          return; // explodes when it hits the ground (see crashed)
        }
        if (enemy.kind === 'guardian') {
          timers.push({ at: 0.9, enemy, fn: () => world.blowUp(enemy, 1.2) });
          audio.ui('powerDown', v);
          return;
        }
        // Sentinel: a chain of explosions, then a big one.
        audio.ui('powerDown', v);
        [0.2, 0.6, 1.0, 1.3].forEach((at) =>
          timers.push({
            at,
            enemy,
            fn: () => {
              const pt = enemy.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, 1.5 + Math.random() * 1.5, (Math.random() - 0.5) * 3));
              effects.emit('explosion', { point: pt, size: 0.9 });
              audio.ui('explode', falloff(enemy.distToPlayer) * 0.7);
            },
          })
        );
        timers.push({ at: 1.8, enemy, fn: () => world.blowUp(enemy, 2.6) });
      },

      crashed(enemy) {
        world.blowUp(enemy, 0.8);
      },
    };

    // Create the enemies this mission uses (data/missions.js → `enemies`),
    // from the groups in data/enemies.js. Groups listed in `waves` wait,
    // dormant, until the MissionSystem starts that wave.
    const mission = getMission(useProgressStore.getState().currentMission);
    for (const group of ENEMY_GROUPS) {
      if (!mission.enemies.includes(group.patrol)) continue;
      const patrol = PATROLS.find((p) => p.id === group.patrol);
      if (!patrol) continue;
      const kind = patrol.enemy;
      for (let i = 0; i < group.count; i++) {
        const start = Math.floor((i * patrol.points.length) / group.count);
        const enemy = new Enemy(kind, ENEMY_TYPES[kind], patrol, start, hooks);
        enemy.group = patrol.id;
        enemy.wave = mission.waves?.[patrol.id] ?? null;
        enemy.view = BUILDERS[kind]();
        if (enemy.wave) sleep(enemy);
        list.push(enemy);
      }
    }

    const world = {
      list,
      shockwaves,
      timers,
      blowUp(enemy, size) {
        const pt = enemy.cfg.flying ? enemy.pos.clone() : enemy.pos.clone().setY(enemy.pos.y + 1);
        effects.emit('explosion', { point: pt, size });
        const d = combat.player.pos.distanceTo(pt);
        playerState.shake = Math.max(playerState.shake, (size * 0.8) / (1 + d / 6));
        audio.ui('explode', falloff(d));
        // Drops
        const drops = enemy.cfg.drops;
        if (Math.random() < drops.ammo) pickups.drop('ammo', enemy.pos.x + 0.6, 0, enemy.pos.z);
        if (Math.random() < drops.health) pickups.drop('health', enemy.pos.x - 0.6, 0, enemy.pos.z + 0.4);
        if (Math.random() < (drops.energy ?? 0.3)) pickups.drop('energy', enemy.pos.x, 0, enemy.pos.z - 0.6);
      },
    };
    return world;
  }, []);

  useEffect(() => {
    const offs = world.list.map((e) => combat.register(e));
    missions.enemies = world.list; // for kill-objective markers
    pickups.reset();
    projectiles.clear();
    // Dev helpers
    if (import.meta.env.DEV) {
      window.nexusEnemies = {
        list: world.list,
        summary: () => world.list.map((e) => ({ id: e.id, kind: e.kind, state: e.state, hp: Math.round(e.health), pos: e.pos.toArray().map((v) => +v.toFixed(1)) })),
        killAll: () => world.list.forEach((e) => e.state !== 'dead' && e.takeDamage(1e6)),
      };
    }
    return () => {
      offs.forEach((off) => off());
      world.list.forEach((e) => e.view.dispose());
      // Shared state is only reset if a newer EnemyManager hasn't taken over.
      if (missions.enemies === world.list) {
        missions.enemies = [];
        audio.quietLoops();
        projectiles.clear();
        disposeEnemyAssets();
        if (import.meta.env.DEV) delete window.nexusEnemies;
      }
    };
  }, [world]);

  // Redeploying sends surviving enemies back to their patrols so you don't
  // respawn into a fight. A full mission restart brings everything back.
  useEffect(() => {
    const offRespawn = effects.on('respawn', (e = {}) => {
      world.list.forEach((enemy) => {
        if (e.restart) {
          enemy.dormant = false;
          enemy.reset();
          if (enemy.wave) sleep(enemy);
        } else if (!enemy.dormant && enemy.state !== 'dead') {
          enemy.reset();
        }
      });
      world.shockwaves.length = 0;
      projectiles.clear();
      if (e.restart) {
        world.timers.length = 0;
        pickups.reset();
      }
    });
    // A mission wave (e.g. the uplink defence) wakes its dormant enemies.
    const offWave = effects.on('wave', ({ wave }) => {
      world.list.forEach((enemy) => {
        if (enemy.wave !== wave) return;
        enemy.dormant = false;
        enemy.reset();
        enemy.notice(true); // they arrive already hunting you
      });
    });
    return () => {
      offRespawn();
      offWave();
    };
  }, [world]);

  useFrame((state, rawDt) => {
    const { paused, viewMode } = useGameStore.getState();
    const t = state.clock.elapsedTime;
    if (paused || viewMode !== 'walk') {
      audio.quietLoops();
      return;
    }
    const dt = Math.min(rawDt, 0.05);
    const now = performance.now() / 1000;
    const player = combat.player;
    let threats = 0;

    for (const e of world.list) {
      if (e.removed) {
        // Respawn once the player is far away.
        if (now > e.respawnAt && e.pos.distanceTo(player.pos) > 45 && e.home.distanceTo(player.pos) > 45) e.reset();
        e.view.sync(e, dt, t, camera);
        continue;
      }
      // Far-away enemies that haven't noticed you are invisible (distance
      // culling) and can't see you, so they only need an occasional update:
      // every 4th frame, with the time they skipped. Saves ~3/4 of their AI,
      // movement and collision work.
      if (!e.aware && e.state !== 'dead' && Math.hypot(player.pos.x - e.pos.x, player.pos.z - e.pos.z) > FAR_UPDATE) {
        e.farDt = (e.farDt ?? 0) + dt;
        if ((frame + e.id) % 4 !== 0) continue;
        e.update(Math.min(e.farDt, 0.15), now);
        e.farDt = 0;
        continue;
      }
      e.farDt = 0;
      e.update(dt, now);
      if (e.aware && e.state !== 'dead') threats++;
    }
    frame++;

    // Enemy movement sounds: footfalls for walkers, a hover hum for the nearest drone.
    let humLevel = 0;
    let humPitch = 1;
    for (const e of world.list) {
      if (e.removed || e.state === 'dead') continue;
      const d = e.distToPlayer ?? e.pos.distanceTo(player.pos);
      if (e.cfg.flying) {
        const level = d < 32 ? 1 - d / 32 : 0;
        if (level > humLevel) {
          humLevel = level;
          humPitch = e.aware ? 1.25 : 1;
        }
        continue;
      }
      const moved = e._sx === undefined ? 0 : Math.hypot(e.pos.x - e._sx, e.pos.z - e._sz);
      e._sx = e.pos.x;
      e._sz = e.pos.z;
      if (moved > 1) continue; // teleported (reset), not a step
      e._stride = (e._stride ?? 0) + moved;
      const heavy = e.kind === 'heavySentinel';
      if (e._stride > (heavy ? 2.6 : 1.7)) {
        e._stride = 0;
        if (d < (heavy ? 60 : 38)) audio.ui(heavy ? 'heavyStep' : 'enemyStep', falloff(d) * (heavy ? 1 : 0.8));
      }
    }
    audio.setHum(humLevel, humPitch);
    audio.setCombat(threats > 0 && player.alive() ? Math.min(1, 0.55 + threats * 0.15) : 0);

    // Keep enemies from overlapping each other.
    const L = world.list;
    for (let i = 0; i < L.length; i++) {
      const a = L[i];
      if (a.state === 'dead') continue;
      for (let j = i + 1; j < L.length; j++) {
        const b = L[j];
        if (b.state === 'dead') continue;
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const min = a.cfg.radius + b.cfg.radius + 0.3;
        const d2 = dx * dx + dz * dz;
        if (d2 > min * min || d2 < 1e-6 || Math.abs(a.pos.y - b.pos.y) > 2.5) continue;
        const d = Math.sqrt(d2);
        const push = (min - d) / 2;
        const nx = dx / d;
        const nz = dz / d;
        const pa = a.motor ? a.motor.pos : a.pos;
        const pb = b.motor ? b.motor.pos : b.pos;
        pa.x -= nx * push;
        pa.z -= nz * push;
        pb.x += nx * push;
        pb.z += nz * push;
      }
    }

    for (const e of world.list) if (!e.removed) e.view.sync(e, dt, t, camera);

    // Ground-slam rings: damage you as they pass under your feet (unless you're in the air).
    for (let i = world.shockwaves.length - 1; i >= 0; i--) {
      const w = world.shockwaves[i];
      w.r += w.speed * dt;
      if (!w.hit && player.alive()) {
        const d = Math.hypot(player.pos.x - w.center.x, player.pos.z - w.center.z);
        if (Math.abs(d - w.r) < 0.9 && playerState.grounded) {
          w.hit = true;
          combat.damagePlayer(w.damage, w.center, { shake: 1 });
        }
      }
      if (w.r > w.max) world.shockwaves.splice(i, 1);
    }

    // Delayed events (explosion chains)
    for (let i = world.timers.length - 1; i >= 0; i--) {
      const tm = world.timers[i];
      if (tm.enemy.deathTime >= tm.at) {
        tm.fn();
        world.timers.splice(i, 1);
      }
    }

    projectiles.update(dt);
    pickups.update(player.pos, player.alive());
    playerState.threats = threats;
  });

  return (
    <group>
      {world.list.map((e) => (
        <primitive key={e.id} object={e.view.root} />
      ))}
    </group>
  );
}
