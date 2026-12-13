import { useEffect, useState } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { useProgressStore } from '../../store/useProgressStore';
import { getMission } from '../../data/missions';
import { audio } from '../../systems/AudioSystem';

// Hand-off point into gameplay: a short drop-pod checklist and the mission's
// objectives, then into the world. The mission played is progress.currentMission.
const CHECKS = ['Suit integrity', 'Shield emitter', 'ARC-9 power cell', 'Drop-pod guidance'];

export function DeployScreen() {
  const setScreen = useGameStore((s) => s.setScreen);
  const currentMission = useProgressStore((s) => s.currentMission);
  const mission = getMission(currentMission);
  const bestScore = useProgressStore((s) => s.bestScores[currentMission]);
  const [done, setDone] = useState(0);

  useEffect(() => {
    if (done > CHECKS.length) return;
    const id = setTimeout(() => {
      setDone((d) => d + 1);
      audio.ui(done === CHECKS.length ? 'confirm' : 'toggle');
    }, 550);
    return () => clearTimeout(id);
  }, [done]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && setScreen('menu');
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setScreen]);

  const ready = done > CHECKS.length;

  return (
    <div className="layer deploy">
      <div className="deploy__card">
        <div className="eyebrow">
          <span className="dot-live" /> Drop pod · {mission.code}
        </div>
        <h2 className="deploy__title">{mission.title}</h2>
        <div className="briefing__location">{mission.location}</div>

        <ul className="deploy__checks">
          {CHECKS.map((c, i) => (
            <li key={c} className={i < done ? 'is-done' : ''}>
              <span>{c}</span>
              <span className="deploy__state">{i < done ? 'OK' : '···'}</span>
            </li>
          ))}
        </ul>

        <div className="deploy__bar" aria-hidden="true">
          <span style={{ width: `${Math.min(done / CHECKS.length, 1) * 100}%` }} />
        </div>

        {ready && (
          <div className="deploy__notice" role="status">
            <strong>Objectives:</strong> {mission.objectives.join(' · ')}.
            <br />
            <strong>Reward:</strong> {mission.reward}
            {bestScore ? ` · Best score ${String(bestScore).padStart(6, '0')}` : ''}
          </div>
        )}

        <div className="briefing__actions">
          <button
            className="btn btn--primary"
            disabled={!ready}
            onClick={() => {
              audio.ui('uplink');
              setScreen('game');
            }}
          >
            Begin mission
          </button>
          <button className="btn btn--ghost" onClick={() => setScreen('menu')}>
            Main menu
          </button>
        </div>
      </div>
    </div>
  );
}
