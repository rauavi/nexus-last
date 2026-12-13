import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { input } from '../../systems/InputSystem';
import { collisionWorld, NOT_BOUNDARY } from '../../systems/world';
import { playerState } from '../../systems/playerState';
import { audio } from '../../systems/AudioSystem';
import { effects } from '../../systems/effectsBus';
import { combat } from '../../systems/CombatSystem';
import { CharacterMotor } from '../../systems/CharacterMotor';
import { Weapon } from '../../systems/Weapon';
import { useGameStore } from '../../store/useGameStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { usePlayerStore, WEAPON } from '../../store/usePlayerStore';
import { LEVEL, zoneAt } from '../../data/level';
import { getMission } from '../../data/missions';
import { useProgressStore } from '../../store/useProgressStore';
import { interactions } from '../../systems/InteractionSystem';
import { buildOperative } from './buildOperative';
import { OperativeAnimator } from './operativeAnimator';

// PlayerController — the operative you control.
//
// Each frame, in this order:
//   1. LOOK     mouse / touch drag turns the camera (yaw = left/right, pitch = up/down)
//   2. MOVE     WASD / joystick → wish velocity relative to the CAMERA, fed to the
//               CharacterMotor (collisions, gravity, jumping)
//   3. FACE     the body turns towards the camera direction when moving or
//               fighting, or towards the run direction when sprinting
//   4. ANIMATE  the procedural animator poses the rig
//   5. CAMERA   over-the-shoulder camera; a ray from the character to the
//               camera pulls the camera in when a wall is in the way
//   6. SHOOT    hitscan: a ray from the camera through the crosshair finds what
//               you aim at; a second ray from the muzzle makes sure the barrel
//               isn't blocked (e.g. aiming past a wall corner)

const { damp, clamp, lerp } = THREE.MathUtils;
const LOOK = 0.0022; // radians per mouse pixel at sensitivity 1
const TOUCH_LOOK = 0.0045; // radians per touch pixel at sensitivity 1
const SPEED = { walk: 2.6, run: 5.2, sprint: 8.5, aim: 2.8 };
const FOV = { base: 70, aim: 52, sprint: 78 };
const NO_MOVE = Object.freeze({ x: 0, y: 0, analog: false });
const playerGone = () => false; // combat.player.alive once the game screen closes
const UP = new THREE.Vector3(0, 1, 0);

/** Eases an angle towards a target along the shortest way round. */
function dampAngle(current, target, lambda, dt) {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

// Scratch vectors
const camFwd = new THREE.Vector3();
const camRight = new THREE.Vector3();
const pivot = new THREE.Vector3();
const shoulderPoint = new THREE.Vector3();
const muzzlePos = new THREE.Vector3();
const shotDir = new THREE.Vector3();
const shotOrigin = new THREE.Vector3();
const toHit = new THREE.Vector3();

export function PlayerController() {
  const camera = useThree((s) => s.camera);
  const rig = useMemo(() => buildOperative(), []);

  const c = useMemo(
    () => ({
      motor: new CharacterMotor(collisionWorld),
      animator: new OperativeAnimator(rig),
      weapon: new Weapon(),
      yaw: LEVEL.spawn.yaw,
      pitch: -0.08,
      kick: 0, // temporary camera kick from recoil
      facing: LEVEL.spawn.yaw,
      camDist: 3.4,
      aimT: 0,
      sprintT: 0,
      fov: FOV.base,
      bloom: 0,
      lastFireAt: -10,
      walkToggle: false,
      regenAcc: 0,
      energyAcc: 0, // pending energy change, written to the store in whole points
      energyIdle: 0, // seconds since energy was last used
    }),
    [rig]
  );

  // Spawn, dev helpers, reactions to damage, respawn.
  useEffect(() => {
    camera.rotation.order = 'YXZ';
    usePlayerStore.getState().reset();
    // Each mission has its own drop point (data/missions.js).
    const spawn = (at = getMission(useProgressStore.getState().currentMission).spawn ?? LEVEL.spawn) => {
      c.motor.teleport(at.x, at.z);
      c.yaw = c.facing = at.yaw ?? 0;
      c.pitch = -0.08;
      c.weapon.cancelReload();
      c.energyIdle = 0;
    };
    spawn();
    // Let enemies find (and hurt) the operative.
    combat.player.pos = c.motor.pos;
    combat.player.alive = () => !usePlayerStore.getState().dead;

    // Redeploy: from a checkpoint (keeps score) or a full mission restart.
    const offRespawn = effects.on('respawn', (e = {}) => {
      usePlayerStore.getState().reset({ keepScore: Boolean(e.keepScore) });
      spawn(e.at);
    });
    const unsub = usePlayerStore.subscribe((s, prev) => {
      if (s.lastDamageAt !== prev.lastDamageAt) {
        c.animator.flinch();
        audio.ui('hurt');
      }
      if (s.dead && !prev.dead) {
        audio.ui('down');
        c.weapon.cancelReload();
      }
    });

    if (import.meta.env.DEV) {
      window.nexus = {
        teleport: (x, z, yawDeg = 0) => {
          c.motor.teleport(x, z);
          c.yaw = c.facing = (-yawDeg * Math.PI) / 180;
        },
        refill: () => usePlayerStore.getState().refill(),
        hit: (n = 25) => usePlayerStore.getState().takeDamage(n),
        die: () => usePlayerStore.getState().takeDamage(1000),
        revive: () => effects.emit('respawn'),
        god: (on = true) => (combat.godMode = on), // take no damage (testing only)
        state: () => ({ ...usePlayerStore.getState(), pos: c.motor.pos.toArray(), yaw: c.yaw, pitch: c.pitch }),
        look: (yawDeg, pitchDeg = 0) => {
          c.yaw = (-yawDeg * Math.PI) / 180;
          c.pitch = (pitchDeg * Math.PI) / 180;
        },
        /** Point the camera at a world position (for automated tests). */
        aimAt: (x, y, z) => {
          const dx = x - camera.position.x;
          const dy = y - camera.position.y;
          const dz = z - camera.position.z;
          c.yaw = Math.atan2(-dx, -dz);
          c.pitch = Math.atan2(dy, Math.hypot(dx, dz));
        },
        input, // lets automated tests drive virtual controls
        playerState,
        owner: c,
      };
    }
    return () => {
      offRespawn();
      unsub();
      // Memory leak fix: `combat` lives for the whole app. The alive() closure
      // above shares its scope with closures that use `c`, so leaving it in
      // place kept the old operative — and through it the whole old 3D scene —
      // in memory after every mission. Replace both with fresh values.
      // (Only if it's still ours: a re-created canvas may have registered its own player.)
      if (combat.player.pos === c.motor.pos) {
        combat.player.pos = new THREE.Vector3();
        combat.player.alive = playerGone;
      }
      // Only remove the helpers if they're still ours (a re-created canvas may
      // already have installed its own).
      if (import.meta.env.DEV && window.nexus?.owner === c) delete window.nexus;
    };
  }, [camera, c]);

  useEffect(() => () => rig.dispose(), [rig]);

  const fire = (aiming, speed, grounded) => {
    const ps = usePlayerStore.getState();
    // Spread: tight when aiming, wider when moving / airborne / firing fast.
    const spread = (aiming ? 0.002 : 0.012) + clamp(speed / 8.5, 0, 1) * 0.02 + (grounded ? 0 : 0.03) + c.bloom;

    camera.getWorldDirection(shotDir);
    shotDir.x += (Math.random() - 0.5) * 2 * spread;
    shotDir.y += (Math.random() - 0.5) * 2 * spread;
    shotDir.z += (Math.random() - 0.5) * 2 * spread;
    shotDir.normalize();

    // Start the camera ray level with the muzzle, so nothing BETWEEN the camera
    // and the operative (a crate beside you) can catch the shot.
    rig.root.updateMatrixWorld(true);
    rig.muzzle.getWorldPosition(muzzlePos);
    const ahead = Math.max(0, toHit.subVectors(muzzlePos, camera.position).dot(shotDir));
    shotOrigin.copy(camera.position).addScaledVector(shotDir, ahead);
    let hit = combat.fireRay(shotOrigin, shotDir, WEAPON.range);

    // Is the barrel's own path blocked?
    toHit.subVectors(hit.point, muzzlePos);
    const d = toHit.length();
    if (d > 0.3) {
      toHit.divideScalar(d);
      const block = collisionWorld.raycast(muzzlePos, toHit, d - 0.05, NOT_BOUNDARY);
      if (block) {
        hit = {
          kind: 'world',
          normal: block.normal,
          distance: block.distance,
          point: muzzlePos.clone().addScaledVector(toHit, block.distance),
        };
      }
    }

    const result = combat.applyHit(hit, WEAPON.damage * ps.damageMult, shotDir);
    if (hit.kind === 'target') {
      playerState.hitMarker = performance.now();
      playerState.hitKill = Boolean(result?.destroyed);
      playerState.hitCrit = Boolean(result?.crit);
      audio.ui(result?.destroyed ? 'targetBreak' : result?.crit ? 'hitCrit' : 'hitTarget');
    }
    effects.emit('shot', {
      from: muzzlePos.clone(),
      to: hit.point.clone(),
      normal: hit.normal,
      kind: hit.kind,
      metal: hit.target?.metal,
    });

    c.animator.kick(aiming ? 0.6 : 1);
    c.kick += aiming ? 0.006 : 0.012;
    c.pitch += aiming ? 0.003 : 0.006; // a little permanent climb
    c.yaw += (Math.random() - 0.5) * (aiming ? 0.003 : 0.008);
    c.bloom = Math.min(c.bloom + 0.005, 0.035);
    c.lastFireAt = performance.now() / 1000;
    playerState.tutorial.shots++;
    audio.ui('shot');
    return ps;
  };

  useFrame((_, rawDt) => {
    const { paused, viewMode } = useGameStore.getState();
    if (paused || viewMode !== 'walk') {
      input.consumeLook();
      input.endFrame();
      return;
    }
    const dt = Math.min(rawDt, 0.05);
    const now = performance.now() / 1000;
    const ps = usePlayerStore.getState();
    const dead = ps.dead;
    const control = input.active && !dead;
    const tut = playerState.tutorial;

    // ── 1. Look ──
    const look = input.consumeLook();
    if (control) {
      const { mouseSensitivity, cameraSensitivity, invertY } = useSettingsStore.getState();
      const k = input.touchMode ? TOUCH_LOOK * cameraSensitivity : LOOK * mouseSensitivity;
      const zoom = lerp(1, 0.55, c.aimT); // slower turning while aiming
      c.yaw -= look.x * k * zoom;
      c.pitch -= look.y * k * zoom * (invertY ? -1 : 1);
      c.pitch = clamp(c.pitch, -1.15, 1.05);
      tut.look += Math.abs(look.x) + Math.abs(look.y);
    }

    // ── 2. Move ──
    const move = control ? input.getMove() : NO_MOVE;
    if (control && input.pressed('walk')) c.walkToggle = !c.walkToggle;
    const amount = Math.min(Math.hypot(move.x, move.y), 1);
    const aiming = control && input.action('aim');
    const firing = control && input.action('fire');
    const sprintInput = input.action('sprint') || (move.analog && amount > 0.92);
    // Sprinting burns suit energy; with an empty tank you can only run.
    const sprinting = control && sprintInput && !aiming && !firing && move.y > 0.3 * amount && amount > 0.3 && ps.energy > 0;
    let speed = sprinting ? SPEED.sprint : aiming ? SPEED.aim : c.walkToggle ? SPEED.walk : SPEED.run;
    if (move.analog && !sprinting) speed *= clamp(amount * 1.15, 0, 1);

    const sin = Math.sin(c.yaw);
    const cos = Math.cos(c.yaw);
    let wx = -sin * move.y + cos * move.x;
    let wz = -cos * move.y - sin * move.x;
    const len = Math.hypot(wx, wz);
    if (len > 1e-3) {
      wx = (wx / len) * speed * Math.min(len, 1);
      wz = (wz / len) * speed * Math.min(len, 1);
    }
    const wantJump = control && input.pressed('jump');
    const ev = c.motor.update(dt, wx, wz, wantJump);
    if (ev.jumped) {
      audio.ui('jump');
      tut.jumps++;
    }
    if (ev.landed > 4) {
      c.animator.land(ev.landed);
      audio.ui('land');
    }
    const m = c.motor;
    const hSpeed = m.horizontalSpeed;
    if (m.grounded) tut.moved += hSpeed * dt;
    if (sprinting && hSpeed > 4) tut.sprint += dt;
    if (aiming) tut.aim += dt;

    // ── 3. Face ──
    const combatStance = aiming || firing || now - c.lastFireAt < 0.8;
    if (!dead) {
      if (sprinting && hSpeed > 1) c.facing = dampAngle(c.facing, Math.atan2(-m.vel.x, -m.vel.z), 10, dt);
      else if (combatStance) c.facing = dampAngle(c.facing, c.yaw, 22, dt);
      else if (hSpeed > 0.5) c.facing = dampAngle(c.facing, c.yaw, 9, dt);
    }
    rig.root.position.copy(m.pos);
    rig.root.rotation.y = c.facing;

    // ── 4. Animate ──
    const fs = Math.sin(c.facing);
    const fc = Math.cos(c.facing);
    c.animator.update({
      dt,
      speed: hSpeed,
      forward: -fs * m.vel.x - fc * m.vel.z,
      right: fc * m.vel.x - fs * m.vel.z,
      grounded: m.grounded,
      vy: m.vel.y,
      aiming: aiming || (firing && !sprinting),
      sprinting: sprinting && hSpeed > 3,
      reload: c.weapon.reloadProgress(now),
      pitch: c.pitch,
      dead,
    });
    if (c.animator.consumeStep()) audio.ui(sprinting ? 'stepHard' : 'step');

    // ── 5. Camera ──
    c.aimT = damp(c.aimT, aiming ? 1 : 0, 12, dt);
    c.sprintT = damp(c.sprintT, sprinting && hSpeed > 3 ? 1 : 0, 5, dt);
    c.kick = damp(c.kick, 0, 14, dt);
    const deadT = c.animator.death;
    const dist = lerp(3.3, 2.0, c.aimT) + c.sprintT * 0.6 + deadT * 2;
    const shoulder = lerp(0.62, 0.72, c.aimT) * (1 - deadT);
    pivot.set(m.pos.x, m.pos.y + lerp(1.55, 0.9, deadT), m.pos.z);
    const camPitch = c.pitch + c.kick + deadT * -0.5;
    const cp = Math.cos(camPitch);
    camFwd.set(-sin * cp, Math.sin(camPitch), -cos * cp);
    camRight.set(cos, 0, -sin);

    // Shoulder offset, shortened if a wall is right beside you.
    const sideHit = collisionWorld.raycast(pivot, camRight, shoulder + 0.25);
    const side = sideHit ? Math.max(0, sideHit.distance - 0.25) : shoulder;
    shoulderPoint.copy(pivot).addScaledVector(camRight, side).addScaledVector(UP, lerp(0.22, 0.12, c.aimT));
    // Pull the camera in front of anything between it and the character.
    camFwd.negate();
    const backHit = collisionWorld.raycast(shoulderPoint, camFwd, dist + 0.3);
    const allowed = backHit ? Math.max(0.2, backHit.distance - 0.3) : dist;
    // Snap IN instantly (never see through a wall), ease back OUT smoothly.
    c.camDist = allowed < c.camDist ? allowed : damp(c.camDist, allowed, 5, dt);
    camera.position.copy(shoulderPoint).addScaledVector(camFwd, c.camDist);
    camera.position.y = Math.max(camera.position.y, 0.3);
    // Camera shake from explosions and heavy hits (random jitter that fades out).
    playerState.shake = damp(playerState.shake, 0, 5, dt);
    // Settings → "Camera shake" off keeps a faint hint of impact only.
    const shake = playerState.shake * playerState.shake * (useSettingsStore.getState().cameraShake ? 1 : 0.15);
    camera.position.x += (Math.random() - 0.5) * 0.25 * shake;
    camera.position.y += (Math.random() - 0.5) * 0.25 * shake;
    camera.rotation.set(camPitch + (Math.random() - 0.5) * 0.03 * shake, c.yaw, (Math.random() - 0.5) * 0.04 * shake, 'YXZ');
    camera.updateMatrixWorld();
    rig.root.visible = c.camDist > 0.55; // too close: hide the body instead of clipping into it

    const fov = sprinting && hSpeed > 3 ? FOV.sprint : lerp(FOV.base, FOV.aim, c.aimT);
    c.fov = damp(c.fov, fov, 8, dt);
    if (Math.abs(camera.fov - c.fov) > 0.02) {
      camera.fov = c.fov;
      camera.updateProjectionMatrix();
    }

    // ── 6. Weapon ──
    const w = c.weapon;
    if (w.update(now)) {
      audio.ui('reloadEnd');
      tut.reloads++;
    }
    if (control && input.pressed('reload') && w.startReload(now)) audio.ui('reloadStart');
    if (firing) {
      const result = w.tryFire(now);
      if (result === 'fired') fire(aiming, hSpeed, m.grounded);
      else if (result === 'empty') {
        audio.ui('dry');
        if (w.startReload(now)) audio.ui('reloadStart');
      }
    }
    c.bloom = damp(c.bloom, 0, 4, dt);
    playerState.spread =
      (aiming ? 0.002 : 0.012) + clamp(hSpeed / 8.5, 0, 1) * 0.02 + (m.grounded ? 0 : 0.03) + c.bloom;

    // Shields recharge after 4 s without taking damage.
    if (!dead && ps.shield < ps.maxShield && performance.now() - ps.lastDamageAt > 4000) {
      c.regenAcc += dt;
      if (c.regenAcc > 0.1) {
        ps.set({ shield: Math.min(ps.maxShield, ps.shield + 25 * c.regenAcc) });
        c.regenAcc = 0;
      }
    }
    // Suit energy: drains 12/s while sprinting, refills 15/s after 1.2 s of rest.
    // Changes are batched into whole points so the HUD doesn't re-render every frame.
    if (!dead) {
      if (sprinting && hSpeed > 3) {
        c.energyAcc -= 12 * dt;
        c.energyIdle = 0;
      } else if ((c.energyIdle += dt) > 1.2 && ps.energy < ps.maxEnergy) {
        c.energyAcc += 15 * dt;
      }
      if (Math.abs(c.energyAcc) >= 1) {
        const step = Math.trunc(c.energyAcc);
        c.energyAcc -= step;
        ps.set({ energy: clamp(ps.energy + step, 0, ps.maxEnergy) });
      }
    }
    if (ps.aiming !== aiming) ps.set({ aiming });

    // ── 7. Interact (E / USE) ──
    interactions.update(m.pos, !dead);
    if (input.pressed('interact') && control) interactions.use();

    // ── Publish for HUD / map / tutorial ──
    playerState.x = m.pos.x;
    playerState.y = m.pos.y;
    playerState.z = m.pos.z;
    playerState.yaw = c.yaw;
    playerState.speed = hSpeed;
    playerState.grounded = m.grounded;
    playerState.sprinting = sprinting;
    playerState.reload = w.reloadProgress(now);
    const zone = zoneAt(m.pos.x, m.pos.z).name;
    if (zone !== useGameStore.getState().zone) useGameStore.getState().setZone(zone);

    input.endFrame();
  });

  return <primitive object={rig.root} />;
}
