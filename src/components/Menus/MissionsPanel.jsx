import { useState } from 'react';
import { CheckCircle2, Lock, Crosshair } from 'lucide-react';
import { MISSIONS } from '../../data/missions';
import { useProgressStore } from '../../store/useProgressStore';
import { useGameStore } from '../../store/useGameStore';
import { audio } from '../../systems/AudioSystem';
import { formatTime } from '../../utils/format';

export function MissionsPanel() {
  const { unlockedMissions, completedMissions, currentMission, selectMission, bestScores, bestTimes } = useProgressStore();
  const setScreen = useGameStore((s) => s.setScreen);
  const [openId, setOpenId] = useState(currentMission);

  return (
    <ol className="missions">
      {MISSIONS.map((m) => {
        const unlocked = unlockedMissions.includes(m.id);
        const done = completedMissions.includes(m.id);
        const open = openId === m.id && unlocked;
        return (
          <li key={m.id} className={`mission ${unlocked ? '' : 'is-locked'} ${open ? 'is-open' : ''}`}>
            <button
              className="mission__head"
              aria-expanded={open}
              disabled={!unlocked}
              onMouseEnter={() => unlocked && audio.ui('hover')}
              onClick={() => {
                audio.ui('toggle');
                setOpenId(open ? null : m.id);
              }}
            >
              <span className="mission__code">{m.code}</span>
              <span className="mission__title">{m.title}</span>
              <span className="mission__state">
                {done ? (
                  <>
                    <CheckCircle2 size={16} /> Complete
                  </>
                ) : unlocked ? (
                  <>
                    <Crosshair size={16} /> Available
                  </>
                ) : (
                  <>
                    <Lock size={16} /> Locked
                  </>
                )}
              </span>
            </button>

            {open && (
              <div className="mission__body">
                <div className="mission__location">{m.location}</div>
                <p>{m.briefing}</p>
                <div className="mission__cols">
                  <div>
                    <div className="mission__label">Objectives</div>
                    <ul className="objective-list">
                      {m.objectives.map((o) => (
                        <li key={o}>{o}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <div className="mission__label">Hostiles</div>
                    <p className="mission__value">{m.threats.join(', ')}</p>
                    <div className="mission__label">Reward</div>
                    <p className="mission__value">{m.reward}</p>
                    {bestScores[m.id] != null && (
                      <>
                        <div className="mission__label">Best run</div>
                        <p className="mission__value">
                          {String(bestScores[m.id]).padStart(6, '0')} · {formatTime(bestTimes[m.id] ?? 0)}
                        </p>
                      </>
                    )}
                  </div>
                </div>
                <button
                  className="btn btn--primary"
                  onClick={() => {
                    audio.ui('confirm');
                    selectMission(m.id);
                    setScreen('deploy');
                  }}
                >
                  Deploy to {m.code}
                </button>
              </div>
            )}
          </li>
        );
      })}
      <li className="missions__note">Complete a mission to unlock the next operation.</li>
    </ol>
  );
}
