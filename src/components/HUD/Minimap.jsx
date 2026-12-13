import { useEffect, useRef } from 'react';
import { LEVEL, FLOORS, ROADS, WORLD_BOUNDS } from '../../data/level';
import { playerState } from '../../systems/playerState';
import { missions } from '../../systems/MissionSystem';
import { useGameStore } from '../../store/useGameStore';

// Minimap — a small radar in the top-right corner.
//
// How it works:
//   1. Once, the whole level is drawn top-down into an off-screen canvas
//      (roads, paved areas, building and wall footprints). This is the "base map".
//   2. About 30 times a second the visible canvas copies the part of the base
//      map around the player, rotated so the way you face is always "up",
//      then draws live markers on top: enemies, the objective and you.
// Drawing a few hundred pixels 30×/s on a 2D canvas costs almost nothing, and
// none of it touches React — so the minimap never causes re-renders.

const PX = 2; // base-map pixels per metre
const RANGE = 48; // metres from the centre to the edge of the radar
const ENEMY_RANGE = 60; // aware enemies beyond the edge still show as edge ticks

const COLORS = {
  bg: 'rgba(4, 10, 18, 0.78)',
  floor: 'rgba(61, 242, 255, 0.07)',
  road: 'rgba(160, 190, 210, 0.08)',
  solid: 'rgba(150, 190, 215, 0.34)',
  ring: 'rgba(61, 242, 255, 0.45)',
  danger: '#ff3d5a',
  calm: '#ffb347',
  objective: '#ff8a3d',
  player: '#e8fbff',
};

let baseMap = null;

/** Draws the static level once and caches it. */
function getBaseMap() {
  if (baseMap) return baseMap;
  const { minX, maxX, minZ, maxZ } = WORLD_BOUNDS;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((maxX - minX) * PX);
  canvas.height = Math.ceil((maxZ - minZ) * PX);
  const ctx = canvas.getContext('2d');
  const rect = (x0, x1, z0, z1) => ctx.fillRect((x0 - minX) * PX, (z0 - minZ) * PX, (x1 - x0) * PX, (z1 - z0) * PX);

  ctx.fillStyle = COLORS.road;
  ROADS.forEach((r) => rect(r.x0, r.x1, r.z0, r.z1));
  ctx.fillStyle = COLORS.floor;
  FLOORS.forEach((f) => rect(f.x0, f.x1, f.z0, f.z1));
  // Anything taller than knee height blocks movement — show it as solid.
  ctx.fillStyle = COLORS.solid;
  LEVEL.colliders.forEach((c) => {
    if (c.maxY - c.minY < 1.2 || c.tag === 'door') return;
    rect(c.minX, c.maxX, c.minZ, c.maxZ);
  });
  baseMap = canvas;
  return canvas;
}

export function Minimap({ size = 168 }) {
  const ref = useRef();

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext('2d');
    const map = getBaseMap();
    const { minX, minZ } = WORLD_BOUNDS;
    const c = size / 2;
    const k = c / RANGE; // screen pixels per metre
    let raf;
    let last = 0;
    // Built once, not every frame.
    const cone = ctx.createRadialGradient(c, c, 0, c, c, c * 0.8);
    cone.addColorStop(0, 'rgba(232, 251, 255, 0.16)');
    cone.addColorStop(1, 'rgba(232, 251, 255, 0)');

    const draw = (now) => {
      raf = requestAnimationFrame(draw);
      // ~30 updates a second is plenty, and nothing moves while paused.
      if (now - last < 33 || useGameStore.getState().paused) return;
      last = now;
      const p = playerState;
      const cos = Math.cos(p.yaw);
      const sin = Math.sin(p.yaw);
      // World point → radar point (rotated so the facing direction is up).
      const toRadar = (wx, wz) => {
        const dx = wx - p.x;
        const dz = wz - p.z;
        return [(dx * cos - dz * sin) * k, (dx * sin + dz * cos) * k];
      };

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.beginPath();
      ctx.arc(c, c, c - 1, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.bg;
      ctx.fill();
      ctx.clip();

      // Base map, rotated around the player.
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(p.yaw);
      ctx.scale(k / PX, k / PX);
      ctx.translate(-(p.x - minX) * PX, -(p.z - minZ) * PX);
      ctx.drawImage(map, 0, 0);
      ctx.restore();

      // Range rings
      ctx.strokeStyle = 'rgba(61, 242, 255, 0.1)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(c, c, c * 0.5, 0, Math.PI * 2);
      ctx.stroke();

      // View cone
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.arc(c, c, c * 0.8, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
      ctx.closePath();
      ctx.fill();

      // Enemies: amber = unaware patrol, red = hunting you (pulses).
      const pulse = 0.65 + Math.sin(now / 120) * 0.35;
      let hunting = 0;
      for (const e of missions.enemies) {
        if (e.removed || e.dormant || e.state === 'dead') continue;
        const d = Math.hypot(e.pos.x - p.x, e.pos.z - p.z);
        if (e.aware) hunting++;
        if (d > (e.aware ? ENEMY_RANGE * 3 : ENEMY_RANGE)) continue;
        let [x, y] = toRadar(e.pos.x, e.pos.z);
        const edge = d > RANGE * 0.94;
        if (edge) {
          if (!e.aware) continue;
          // Aware enemies out of range: a tick on the rim pointing at them.
          const s = ((c - 5) / Math.hypot(x, y)) || 0;
          x *= s;
          y *= s;
        }
        ctx.save();
        ctx.translate(c + x, c + y);
        ctx.fillStyle = e.aware ? COLORS.danger : COLORS.calm;
        ctx.globalAlpha = e.aware ? pulse : 0.9;
        const r = e.kind === 'heavySentinel' ? 5.5 : e.kind === 'guardian' ? 3.6 : 2.8;
        ctx.beginPath();
        if (edge) {
          ctx.rotate(Math.atan2(y, x));
          ctx.moveTo(4, 0);
          ctx.lineTo(-3, -3.5);
          ctx.lineTo(-3, 3.5);
        } else if (e.cfg.flying) {
          // Drones: a small diamond
          ctx.moveTo(0, -r - 1);
          ctx.lineTo(r + 1, 0);
          ctx.lineTo(0, r + 1);
          ctx.lineTo(-r - 1, 0);
        } else {
          ctx.arc(0, 0, r, 0, Math.PI * 2);
        }
        ctx.closePath();
        ctx.fill();
        if (e.kind === 'heavySentinel' && !edge) {
          ctx.strokeStyle = ctx.fillStyle;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(0, 0, r + 3, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Objective: a diamond, or an arrow on the rim when it's out of range.
      const wp = p.waypoint;
      if (wp.visible) {
        let [x, y] = toRadar(wp.wx, wp.wz);
        const len = Math.hypot(x, y);
        const outside = len > c - 10;
        if (outside) {
          x *= (c - 10) / len;
          y *= (c - 10) / len;
        }
        ctx.save();
        ctx.translate(c + x, c + y);
        ctx.strokeStyle = COLORS.objective;
        ctx.fillStyle = COLORS.objective;
        ctx.shadowColor = COLORS.objective;
        ctx.shadowBlur = 8;
        ctx.lineWidth = 2;
        ctx.beginPath();
        if (outside) {
          ctx.rotate(Math.atan2(y, x));
          ctx.moveTo(7, 0);
          ctx.lineTo(-4, -5);
          ctx.lineTo(-1, 0);
          ctx.lineTo(-4, 5);
          ctx.closePath();
          ctx.fill();
        } else {
          const s = 5 + Math.sin(now / 220) * 1;
          ctx.moveTo(0, -s);
          ctx.lineTo(s, 0);
          ctx.lineTo(0, s);
          ctx.lineTo(-s, 0);
          ctx.closePath();
          ctx.stroke();
        }
        ctx.restore();
      }

      // You: an arrow at the centre, always pointing up.
      ctx.fillStyle = COLORS.player;
      ctx.shadowColor = '#3df2ff';
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.moveTo(c, c - 7);
      ctx.lineTo(c + 5, c + 5);
      ctx.lineTo(c, c + 2);
      ctx.lineTo(c - 5, c + 5);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.restore();

      // Rim: turns red while something is hunting you.
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = hunting > 0 ? `rgba(255, 61, 90, ${0.5 + pulse * 0.4})` : COLORS.ring;
      ctx.beginPath();
      ctx.arc(c, c, c - 1, 0, Math.PI * 2);
      ctx.stroke();

      // North marker on the rim (north = −Z).
      const nx = c + sin * (c - 9);
      const ny = c - cos * (c - 9);
      ctx.font = '700 9px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(4, 10, 18, 0.9)';
      ctx.beginPath();
      ctx.arc(nx, ny, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3df2ff';
      ctx.fillText('N', nx, ny + 0.5);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [size]);

  return (
    <div className="minimap" style={{ width: size, height: size }}>
      <canvas ref={ref} style={{ width: size, height: size }} aria-label="Minimap" role="img" />
    </div>
  );
}
