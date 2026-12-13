import { useEffect, useRef, useState } from 'react';
import { Shield, HeartPulse, Zap, TriangleAlert, Timer } from 'lucide-react';
import { getMission } from '../../data/missions';
import { useMissionStore } from '../../store/useMissionStore';
import { MissionTracker, InteractPrompt, WaypointMarker, StoryCard, ObjectiveBanner, formatTime } from './MissionHUD';
import { playerState } from '../../systems/playerState';
import { effects } from '../../systems/effectsBus';
import { useGameStore } from '../../store/useGameStore';
import { usePlayerStore, WEAPON } from '../../store/usePlayerStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { keyLabel } from '../../config/controls';
import { audio } from '../../systems/AudioSystem';
import { Minimap } from './Minimap';

// The in-game HUD.
//
// Two update speeds, so the HUD never slows the game down:
//   • Values that change every frame (crosshair spread, compass, hit marker)
//     are written straight to the DOM from a requestAnimationFrame loop that
//     reads `playerState` — no React re-render at all.
//   • Values that change occasionally (ammo, shield, health, score) come from
//     the Zustand player store, so React re-renders only when they change.

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

function headingDegrees(yaw) {
  // yaw 0 = north (−Z); turning left increases yaw.
  return ((-yaw * 180) / Math.PI + 360 * 10) % 360;
}

function Bar({ icon: Icon, value, max, tone, label, flash }) {
  const pct = Math.max(0, Math.min(1, value / max)) * 100;
  return (
    <div className={`vital vital--${tone} ${flash ? 'is-flash' : ''}`}>
      <Icon size={14} aria-hidden="true" />
      <div className="vital__track" role="meter" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={max}>
        {/* The "ghost" trails behind the real bar, so you can see how much a hit took. */}
        <div className="vital__ghost" style={{ width: `${pct}%` }} />
        <div className="vital__fill" style={{ width: `${pct}%` }} />
      </div>
      <span className="vital__num">{Math.ceil(value)}</span>
    </div>
  );
}

export function GameHUD({ touch }) {
  const zone = useGameStore((s) => s.zone);
  const viewMode = useGameStore((s) => s.viewMode);
  const debug = useGameStore((s) => s.debug);
  const shield = usePlayerStore((s) => s.shield);
  const maxShield = usePlayerStore((s) => s.maxShield);
  const health = usePlayerStore((s) => s.health);
  const maxHealth = usePlayerStore((s) => s.maxHealth);
  const energy = usePlayerStore((s) => s.energy);
  const ammo = usePlayerStore((s) => s.ammo);
  const reserve = usePlayerStore((s) => s.reserve);
  const reloading = usePlayerStore((s) => s.reloading);
  const score = usePlayerStore((s) => s.score);
  const lastDamageAt = usePlayerStore((s) => s.lastDamageAt);
  const dead = usePlayerStore((s) => s.dead);
  const maxEnergy = usePlayerStore((s) => s.maxEnergy);
  const mission = getMission(useMissionStore((s) => s.missionId));
  const elapsed = useMissionStore((s) => s.elapsed);

  const coords = useRef();
  const heading = useRef();
  const tape = useRef();
  const signal = useRef();
  const stats = useRef();
  const cross = useRef();
  const marker = useRef();
  const reloadBar = useRef();
  const threat = useRef();
  const dirRefs = useRef([]);
  const [toasts, setToasts] = useState([]);
  const [pops, setPops] = useState([]);
  const [shieldFlash, setShieldFlash] = useState(0);
  const showMinimap = useSettingsStore((s) => s.showMinimap);
  const keys = useSettingsStore((s) => s.keyBindings);

  // Score pop-ups ("+250") and shield-break feedback, driven by store changes.
  useEffect(() => {
    let id = 0;
    return usePlayerStore.subscribe((s, prev) => {
      if (s.score > prev.score) {
        const key = ++id;
        setPops((list) => [...list.slice(-2), { key, amount: s.score - prev.score }]);
        setTimeout(() => setPops((list) => list.filter((p) => p.key !== key)), 1300);
      }
      if (prev.shield > 0 && s.shield <= 0 && !s.dead) {
        audio.ui('shieldBreak');
        setShieldFlash(performance.now());
      }
    });
  }, []);

  // Short notifications (pickups, enemy contact, kills) from anywhere in the game.
  useEffect(() => {
    let id = 0;
    return effects.on('toast', ({ text, tone = 'info' }) => {
      const key = ++id;
      setToasts((list) => [...list.slice(-3), { key, text, tone }]);
      setTimeout(() => setToasts((list) => list.filter((t) => t.key !== key)), 2800);
    });
  }, []);

  // Slow text updates (10×/s)
  useEffect(() => {
    const id = setInterval(() => {
      const p = playerState;
      const deg = headingDegrees(p.yaw);
      if (coords.current) coords.current.textContent = `X ${p.x.toFixed(1)}  Z ${p.z.toFixed(1)}  ALT ${p.y.toFixed(1)}`;
      if (heading.current) heading.current.textContent = `${String(Math.round(deg) % 360).padStart(3, '0')}° ${CARDINALS[Math.round(deg / 45) % 8]}`;
      if (signal.current) signal.current.textContent = p.waypoint.visible ? `${Math.round(p.waypoint.dist)} m` : '—';
      if (threat.current) {
        threat.current.parentElement.classList.toggle('is-on', p.threats > 0);
        threat.current.textContent = p.threats === 1 ? '1 hostile engaging' : `${p.threats} hostiles engaging`;
      }
      if (stats.current) {
        stats.current.textContent = `${p.stats.calls} draw calls · ${(p.stats.triangles / 1000).toFixed(0)}k tris · ${p.stats.colliders} colliders · ${p.speed.toFixed(1)} m/s`;
      }
    }, 100);
    return () => clearInterval(id);
  }, []);

  // Per-frame updates: compass tape, crosshair spread, hit marker, reload bar.
  useEffect(() => {
    let raf;
    const tick = () => {
      if (useGameStore.getState().paused) {
        raf = requestAnimationFrame(tick); // nothing moves while paused
        return;
      }
      const p = playerState;
      if (tape.current) tape.current.style.transform = `translateX(${-headingDegrees(p.yaw) * 2}px)`;
      if (cross.current) {
        // Spread (radians) → pixels at the centre of a 70° FOV view.
        const gap = 5 + p.spread * window.innerHeight * 1.2;
        cross.current.style.setProperty('--gap', `${Math.min(gap, 60).toFixed(1)}px`);
        cross.current.style.opacity = p.sprinting ? '0' : '1';
      }
      if (marker.current) {
        const age = (performance.now() - p.hitMarker) / 260;
        marker.current.style.opacity = age < 1 ? String(1 - age) : '0';
        marker.current.classList.toggle('is-kill', p.hitKill);
        marker.current.classList.toggle('is-crit', p.hitCrit && !p.hitKill);
      }
      // Damage direction arrows: point from the screen centre towards whoever hit you.
      const now = performance.now();
      dirRefs.current.forEach((el, i) => {
        if (!el) return;
        const hit = p.damageFrom[p.damageFrom.length - 1 - i];
        const age = hit ? (now - hit.t) / 1400 : 1;
        if (age >= 1) {
          el.style.opacity = '0';
          return;
        }
        const worldYaw = Math.atan2(-(hit.x - p.x), -(hit.z - p.z));
        const rel = worldYaw - p.yaw;
        el.style.opacity = String(1 - age);
        el.style.transform = `rotate(${(-rel * 180) / Math.PI}deg)`;
      });
      if (reloadBar.current) reloadBar.current.style.transform = `scaleX(${Math.max(0, p.reload)})`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const walking = viewMode === 'walk';
  const lowHealth = health / maxHealth < 0.35 && !dead;
  const lowAmmo = ammo <= WEAPON.magSize * 0.2;

  // Heartbeat while health is critical.
  useEffect(() => {
    if (!lowHealth) return undefined;
    audio.ui('heartbeat');
    const id = setInterval(() => {
      if (!useGameStore.getState().paused) audio.ui('heartbeat');
    }, 900);
    return () => clearInterval(id);
  }, [lowHealth]);

  return (
    <div className="hud" aria-live="off">
      {/* Damage flash: re-keyed on every hit so the animation replays */}
      {lastDamageAt > 0 && <div className="hud__damage" key={lastDamageAt} />}
      {lowHealth && <div className="hud__critical" />}

      <div className="hud__tl">
        <div className="eyebrow">
          {mission.code} · {mission.title}
        </div>
        <div className="hud__zone" key={zone}>
          {zone}
        </div>
        <div className="hud__score">
          Score <strong key={score} className="hud__score-num">{String(score).padStart(6, '0')}</strong>
          <span className="hud__pops" aria-hidden="true">
            {pops.map((p) => (
              <span key={p.key} className="score-pop">
                +{p.amount}
              </span>
            ))}
          </span>
          <span className="hud__time">
            <Timer size={11} aria-hidden="true" /> {formatTime(elapsed)}
          </span>
        </div>
        {walking && <MissionTracker touch={touch} />}
        {debug && <div className="hud__coords" ref={coords} />}
      </div>

      {walking && !dead && <WaypointMarker />}
      <ObjectiveBanner />
      <StoryCard />

      <div className="hud__tr">
        <div className="compass" aria-hidden="true">
          <div className="compass__tape" ref={tape}>
            {Array.from({ length: 3 }).flatMap((_, rep) =>
              CARDINALS.map((c, i) => (
                <span key={`${rep}-${c}`} style={{ left: `${(rep * 360 + i * 45) * 2}px` }}>
                  {c}
                </span>
              ))
            )}
          </div>
          <div className="compass__needle" />
        </div>
        <div className="hud__heading" ref={heading} />
        <div className="hud__signal">
          Objective <span ref={signal} />
        </div>
        {walking && showMinimap && <Minimap />}
      </div>

      <div className="hud__threat" aria-hidden="true">
        <TriangleAlert size={13} />
        <span ref={threat} />
      </div>

      <div className="hud__toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.key} className={`toast toast--${t.tone}`}>
            {t.text}
          </div>
        ))}
      </div>

      {walking && !dead && (
        <div className="dmgdirs" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="dmgdir" ref={(el) => (dirRefs.current[i] = el)}>
              <i />
            </div>
          ))}
        </div>
      )}

      {walking && !dead && (
        <>
          <div className="xhair" ref={cross} aria-hidden="true">
            <i className="xhair__t" />
            <i className="xhair__b" />
            <i className="xhair__l" />
            <i className="xhair__r" />
            <i className="xhair__dot" />
          </div>
          <div className="hitmarker" ref={marker} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </div>
          <InteractPrompt touch={touch} />
        </>
      )}

      {walking && (
        <div className={`hud__vitals ${touch ? 'is-touch' : ''}`}>
          <Bar icon={Shield} value={shield} max={maxShield} tone="shield" label="Shield" flash={shieldFlash} key={`s${shieldFlash}`} />
          <Bar icon={HeartPulse} value={health} max={maxHealth} tone={lowHealth ? 'danger' : 'health'} label="Health" />
          <Bar icon={Zap} value={energy} max={maxEnergy} tone="energy" label="Suit energy" />
        </div>
      )}

      {walking && (
        <div className={`hud__ammo ${touch ? 'is-touch' : ''} ${lowAmmo ? 'is-low' : ''}`}>
          <div className="ammo__name">{WEAPON.name} · Energy rifle</div>
          <div className="ammo__count">
            <strong>{String(ammo).padStart(2, '0')}</strong>
            <span>/ {reserve}</span>
          </div>
          <div className="ammo__cells" aria-hidden="true">
            {Array.from({ length: WEAPON.magSize }, (_, i) => (
              <i key={i} className={i < ammo ? 'on' : ''} />
            ))}
          </div>
          <div className={`ammo__reload ${reloading ? 'is-on' : ''}`}>
            <span>{reloading ? 'Reloading' : ammo === 0 ? (reserve > 0 ? 'Press R to reload' : 'No ammo') : ''}</span>
            <div className="ammo__reload-track">
              <div ref={reloadBar} />
            </div>
          </div>
        </div>
      )}

      {!touch && (
        <div className="hud__bl hud__hints">
          {walking ? (
            <>
              <span><kbd className="kbd">{[keys.forward, keys.left, keys.back, keys.right].map(keyLabel).join('')}</kbd> Move</span>
              <span><kbd className="kbd">{keyLabel(keys.sprint)}</kbd> Sprint</span>
              <span><kbd className="kbd">{keyLabel(keys.walk)}</kbd> Walk</span>
              <span><kbd className="kbd">RMB</kbd> Aim</span>
              <span><kbd className="kbd">LMB</kbd> Fire</span>
              <span><kbd className="kbd">{keyLabel(keys.reload)}</kbd> Reload</span>
              <span><kbd className="kbd">{keyLabel(keys.interact)}</kbd> Use</span>
              <span><kbd className="kbd">M</kbd> Map</span>
            </>
          ) : (
            <>
              <span>Drag to rotate · Scroll / pinch to zoom · Right-drag to pan</span>
              <span><kbd className="kbd">M</kbd> Back to the operative</span>
            </>
          )}
        </div>
      )}

      {debug && <div className="hud__debug" ref={stats} />}
    </div>
  );
}
