import { useEffect, useRef, useState } from 'react';
import { Trophy, RotateCcw, Flag, Home, ChevronRight, Crosshair, Gem, Timer, Award } from 'lucide-react';
import { getMission } from '../../data/missions';
import { useMissionStore } from '../../store/useMissionStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useProgressStore } from '../../store/useProgressStore';
import { audio } from '../../systems/AudioSystem';
import { formatTime } from './MissionHUD';

// End-of-mission screens. Both are plain HTML over the (frozen) game.
//   MissionComplete — results, rewards, next mission
//   MissionFailed   — shown when the operative goes down: checkpoint / restart / menu

/** Counts a number up from 0 over ~1.2 s with a soft tick (respects reduced motion). */
function CountUp({ value, pad = 0, delay = 300 }) {
  const [shown, setShown] = useState(() =>
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? value : 0
  );
  useEffect(() => {
    if (shown === value) return undefined;
    let raf;
    let lastTick = 0;
    const start = performance.now() + delay;
    const step = (now) => {
      const t = Math.min(1, Math.max(0, (now - start) / 1200));
      const eased = 1 - (1 - t) ** 3;
      setShown(Math.round(value * eased));
      if (t > 0 && t < 1 && now - lastTick > 70) {
        lastTick = now;
        audio.ui('type');
      }
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // Runs once per value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <>{String(shown).padStart(pad, '0')}</>;
}

const FAIL_TIPS = [
  'Shields recharge a few seconds after you stop taking damage — break line of sight to recover.',
  'Red blips on the minimap are hunting you. Amber ones have not seen you yet.',
  'Guardians telegraph their strike with a glow — sidestep, then punish.',
  'Aim (right mouse / AIM) tightens your spread — glowing weak points take critical hits.',
  'Destroyed enemies can drop ammo, health and suit energy.',
  'Sentinel ground slams can be jumped over.',
];

function Stat({ icon: Icon, label, value, sub }) {
  return (
    <div className="result__stat">
      <Icon size={16} aria-hidden="true" />
      <span className="result__label">{label}</span>
      <strong className="result__value">{value}</strong>
      {sub && <span className="result__sub">{sub}</span>}
    </div>
  );
}

export function MissionComplete({ onNext, onReplay, onMenu }) {
  const result = useMissionStore((s) => s.result);
  const missionId = useMissionStore((s) => s.missionId);
  const xpTotal = useProgressStore((s) => s.xp);
  const best = useProgressStore((s) => s.bestScores[missionId]);
  const first = useRef();
  const m = getMission(missionId);
  useEffect(() => first.current?.focus(), []);
  if (!result) return null;
  const final = !result.nextId;

  return (
    <div className="result" role="dialog" aria-modal="true" aria-label="Mission complete">
      <div className="result__card">
        <div className="eyebrow">
          <Trophy size={13} aria-hidden="true" /> {m.code} · Mission complete
        </div>
        <h2 className="result__title">{final ? 'Signal sent' : m.title}</h2>
        {final && (
          <p className="result__story">
            The final transmission reaches orbit. Meridian-4 is no longer silent — and now Earth knows what is waiting here. Campaign complete.
          </p>
        )}
        <div className="result__grid">
          <Stat icon={Award} label="Score" value={<CountUp value={result.score} pad={6} />}sub={best === result.score ? 'New best' : `Best ${best ?? result.score}`} />
          <Stat icon={Crosshair} label="Enemies defeated" value={result.kills} />
          <Stat icon={Gem} label="Collectibles found" value={result.collectibles} sub="Cores + data logs" />
          <Stat
            icon={Timer}
            label="Time taken"
            value={formatTime(result.time)}
            sub={result.timeBonus > 0 ? `+${result.timeBonus} time bonus` : `Par ${formatTime(result.parTime)}`}
          />
        </div>
        <div className="result__reward">
          <span className="result__label">Reward</span>
          <strong>{result.firstClear ? result.reward : `Replay bonus · ${result.xp} XP`}</strong>
          <span className="result__sub">Total XP {xpTotal}</span>
        </div>
        <div className="result__actions">
          {result.nextId ? (
            <button className="btn btn--primary" ref={first} onClick={() => (audio.ui('confirm'), onNext())}>
              Next mission <ChevronRight size={16} />
            </button>
          ) : (
            <button className="btn btn--primary" ref={first} onClick={() => (audio.ui('confirm'), onMenu())}>
              <Home size={16} /> Return to main menu
            </button>
          )}
          <button className="btn btn--ghost" onClick={() => (audio.ui('select'), onReplay())}>
            <RotateCcw size={16} /> Replay mission
          </button>
          {result.nextId && (
            <button className="btn btn--ghost" onClick={() => (audio.ui('back'), onMenu())}>
              Main menu
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function MissionFailed({ onCheckpoint, onRestart, onMenu }) {
  const missionId = useMissionStore((s) => s.missionId);
  const progress = useMissionStore((s) => s.progress);
  const score = usePlayerStore((s) => s.score);
  const first = useRef();
  const m = getMission(missionId);
  const done = progress.filter((p) => p.done).length;
  const [tip] = useState(() => FAIL_TIPS[Math.floor(Math.random() * FAIL_TIPS.length)]);
  useEffect(() => first.current?.focus(), []);

  return (
    <div className="downed" role="alertdialog" aria-label="Mission failed">
      <div className="downed__card">
        <div className="eyebrow">Vital signs lost · {m.code}</div>
        <h2 className="downed__title">Mission failed</h2>
        <p className="downed__text">
          Final score <strong>{String(score).padStart(6, '0')}</strong> · Objectives {done}/{m.objectives.length}
        </p>
        <p className="downed__tip">Tip: {tip}</p>
        <div className="downed__actions">
          <button className="btn btn--primary" ref={first} onClick={onCheckpoint}>
            <Flag size={16} /> Redeploy at checkpoint
          </button>
          <button className="btn btn--ghost" onClick={onRestart}>
            <RotateCcw size={16} /> Restart mission
          </button>
          <button className="btn btn--ghost" onClick={onMenu}>
            <Home size={16} /> Main menu
          </button>
        </div>
      </div>
    </div>
  );
}
