import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Circle, Lock, Radio, FileText } from 'lucide-react';
import { getMission, DATA_LOGS } from '../../data/missions';
import { useMissionStore } from '../../store/useMissionStore';
import { useProgressStore } from '../../store/useProgressStore';
import { missions } from '../../systems/MissionSystem';
import { playerState } from '../../systems/playerState';
import { effects } from '../../systems/effectsBus';

// Mission parts of the HUD:
//   MissionTracker   top-left list of objectives with live progress
//   InteractPrompt   "E · Collect energy core" under the crosshair
//   WaypointMarker   diamond over the current objective (sticks to the screen edge)
//   StoryCard        data logs and transmissions
//   ObjectiveBanner  "New objective" flash when a step starts
//
// Progress comes from useMissionStore (React re-renders only on change).
// The prompt and waypoint move every frame, so they write to the DOM directly
// from requestAnimationFrame, like the crosshair.

export { formatTime } from '../../utils/format';

export function MissionTracker({ touch }) {
  const missionId = useMissionStore((s) => s.missionId);
  const step = useMissionStore((s) => s.step);
  const progress = useMissionStore((s) => s.progress);
  const status = useMissionStore((s) => s.status);
  const holdOutside = useMissionStore((s) => s.holdOutside);
  const collected = useMissionStore((s) => s.collected);
  const logs = useProgressStore((s) => s.dataLogs.length);
  const mission = getMission(missionId);
  if (status === 'idle') return null;
  // The hint depends on holdOutside / collected, which are subscribed above,
  // so this re-renders whenever it could change.
  void collected;
  const hint = missions.hint();

  return (
    <div className={`tracker ${touch ? 'is-touch' : ''}`} aria-label="Mission objectives">
      <ol className="tracker__list">
        {mission.objectives.map((label, i) => {
          const p = progress[i];
          if (!p) return null;
          const state = p.done ? 'done' : i === step ? 'current' : 'next';
          const Icon = p.done ? CheckCircle2 : i === step ? Circle : Lock;
          const showCount = p.target > 1 && !p.done;
          const isHold = mission.steps[i].type === 'hold';
          return (
            <li key={i} className={`tracker__item is-${state}`}>
              <Icon size={13} aria-hidden="true" />
              <span className="tracker__label">
                {label}
                {showCount && (
                  <span className="tracker__count">
                    {' '}
                    {isHold ? `${p.target - p.value}s` : `${p.value}/${p.target}`}
                  </span>
                )}
              </span>
              {state === 'current' && showCount && (
                <span className="tracker__bar" aria-hidden="true">
                  <span style={{ width: `${(p.value / p.target) * 100}%` }} />
                </span>
              )}
              {state === 'current' && hint && <span className={`tracker__hint ${holdOutside ? 'is-warn' : ''}`}>{hint}</span>}
            </li>
          );
        })}
      </ol>
      <div className="tracker__foot">
        <FileText size={11} aria-hidden="true" /> Data logs {logs}/{Object.keys(DATA_LOGS).length}
      </div>
    </div>
  );
}

/** "E · Trace the signal" — or the reason it's locked. */
export function InteractPrompt({ touch }) {
  const el = useRef();
  const key = useRef();
  const text = useRef();
  useEffect(() => {
    let raf;
    let last = undefined;
    const tick = () => {
      const it = playerState.interact;
      if (it !== last && el.current) {
        last = it;
        el.current.classList.toggle('is-on', Boolean(it));
        el.current.classList.toggle('is-locked', Boolean(it?.locked));
        if (it) {
          key.current.textContent = it.locked ? 'Locked' : touch ? 'USE' : 'E';
          text.current.textContent = it.locked ? it.reason : it.prompt;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [touch]);
  return (
    <div className="interact" ref={el} aria-live="polite">
      <kbd className="interact__key" ref={key} />
      <span ref={text} />
    </div>
  );
}

/** Diamond over the objective with its distance; clamps to the screen edge when off-screen. */
export function WaypointMarker() {
  const el = useRef();
  const dist = useRef();
  const arrow = useRef();
  useEffect(() => {
    let raf;
    const tick = () => {
      const w = playerState.waypoint;
      const node = el.current;
      if (node) {
        node.style.opacity = w.visible ? '1' : '0';
        if (w.visible) {
          node.style.left = `${((w.x + 1) / 2) * 100}%`;
          node.style.top = `${((1 - w.y) / 2) * 100}%`;
          node.classList.toggle('is-edge', !w.onScreen);
          dist.current.textContent = `${Math.round(w.dist)} m`;
          arrow.current.style.transform = `rotate(${w.edgeAngle}rad)`;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="waypoint" ref={el} aria-hidden="true">
      <i className="waypoint__arrow" ref={arrow} />
      <i className="waypoint__diamond" />
      <span className="waypoint__dist" ref={dist} />
    </div>
  );
}

/** Lore logs and story transmissions, shown for a few seconds. */
export function StoryCard() {
  const [card, setCard] = useState(null);
  useEffect(() => {
    let timer;
    const off = effects.on('datalog', (c) => {
      setCard({ ...c, key: performance.now() });
      clearTimeout(timer);
      timer = setTimeout(() => setCard(null), Math.max(6000, c.text.length * 55));
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, []);
  if (!card) return null;
  const Icon = card.tone === 'signal' ? Radio : FileText;
  return (
    <div className={`story story--${card.tone ?? 'log'}`} key={card.key} role="status">
      <div className="story__tag">
        <Icon size={13} aria-hidden="true" /> {card.tag}
      </div>
      <div className="story__title">{card.title}</div>
      <p className="story__text">{card.text}</p>
    </div>
  );
}

/** Big "New objective" flash at the top of the screen. */
export function ObjectiveBanner() {
  const missionId = useMissionStore((s) => s.missionId);
  const status = useMissionStore((s) => s.status);
  const [banner, setBanner] = useState(null);
  // Mission start
  useEffect(() => {
    if (status !== 'active') return;
    const m = getMission(missionId);
    if (useMissionStore.getState().step !== 0) return;
    setBanner({ eyebrow: `${m.code} · Mission start`, text: m.title, key: performance.now() });
  }, [missionId, status]);
  useEffect(
    () => effects.on('objective', ({ text }) => setBanner({ eyebrow: 'New objective', text, key: performance.now() })),
    []
  );
  useEffect(() => {
    if (!banner) return;
    const id = setTimeout(() => setBanner(null), 3200);
    return () => clearTimeout(id);
  }, [banner]);
  if (!banner) return null;
  return (
    <div className="objbanner" key={banner.key} role="status">
      <div className="objbanner__eyebrow">{banner.eyebrow}</div>
      <div className="objbanner__text">{banner.text}</div>
    </div>
  );
}
