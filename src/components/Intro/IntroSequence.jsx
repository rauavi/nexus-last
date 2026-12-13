import { useCallback, useEffect, useState } from 'react';
import { ChevronsRight } from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { getMission } from '../../data/missions';
import { audio } from '../../systems/AudioSystem';
import { SignalWave } from '../Menus/SignalWave';
import { Typewriter } from './Typewriter';
import { OperativeEmblem } from './OperativeEmblem';

// Cinematic introduction, built as a tiny state machine of stages.
// Each stage decides what's on screen, what the 3D camera does and when to
// move on. Click / Space / Enter hurries the current stage; Esc or "Skip"
// jumps straight to the mission briefing.

const STAGES = ['signal', 'story', 'reveal', 'operative', 'briefing'];

const STORY = [
  'Year 2189.',
  'Humanity reached the stars. Seven colonies. One network.',
  'Forty-one days ago, the colony of Meridian-4 went silent.',
  'Nine hours ago, something in its capital began to transmit.',
];

export function IntroSequence() {
  const setScreen = useGameStore((s) => s.setScreen);
  const setCameraMode = useGameStore((s) => s.setCameraMode);
  const [stage, setStage] = useState(0);
  const [line, setLine] = useState(0); // story line currently typing
  const [hurry, setHurry] = useState(false);
  const name = STAGES[stage];
  const mission = getMission(1);

  const next = useCallback(() => {
    setHurry(false);
    setStage((s) => Math.min(s + 1, STAGES.length - 1));
  }, []);

  const skip = useCallback(() => {
    audio.ui('back');
    setStage(STAGES.indexOf('briefing'));
  }, []);

  // Per-stage side effects: camera, sound, timers.
  useEffect(() => {
    setCameraMode(name === 'signal' || name === 'story' ? 'boot' : 'intro');
    if (name === 'signal') {
      audio.ui('transmission');
      const repeat = setInterval(() => audio.ui('transmission'), 1400);
      const id = setTimeout(next, 4200);
      return () => {
        clearTimeout(id);
        clearInterval(repeat);
      };
    }
    if (name === 'reveal') {
      audio.ui('whoosh');
      const id = setTimeout(next, 8500);
      return () => clearTimeout(id);
    }
    if (name === 'briefing') audio.ui('confirm');
    return undefined;
  }, [name, next, setCameraMode]);

  // After the last story line finishes typing, pause briefly then continue.
  const storyDone = name === 'story' && line >= STORY.length;
  useEffect(() => {
    if (!storyDone) return;
    const id = setTimeout(next, hurry ? 300 : 1800);
    return () => clearTimeout(id);
  }, [storyDone, hurry, next]);

  // Input: advance / hurry / skip.
  const advance = useCallback(() => {
    if (name === 'briefing') return;
    if (name === 'story' && line < STORY.length) {
      setHurry(true);
      setLine(STORY.length);
      return;
    }
    next();
  }, [name, line, next]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') skip();
      else if (e.key === ' ' || e.key === 'Enter') {
        if (name !== 'briefing') {
          e.preventDefault();
          advance();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [advance, skip, name]);

  const dark = name === 'signal' || name === 'story';

  return (
    <div
      className={`layer intro intro--${name} ${dark ? 'is-dark' : ''}`}
      onClick={name === 'briefing' ? undefined : advance}
    >
      <div className="intro__blackout" aria-hidden="true" />
      <div className="intro__letterbox intro__letterbox--top" aria-hidden="true" />
      <div className="intro__letterbox intro__letterbox--bottom" aria-hidden="true" />

      {name !== 'briefing' && (
        <button
          className="intro__skip btn btn--ghost"
          onClick={(e) => {
            e.stopPropagation();
            skip();
          }}
        >
          Skip intro <ChevronsRight size={16} />
        </button>
      )}

      {name === 'signal' && (
        <div className="intro__center" key="signal">
          <div className="eyebrow">
            <span className="dot-live" /> Incoming transmission
          </div>
          <SignalWave width={280} height={48} className="intro__wave" />
          <div className="intro__freq">1420.405 MHz · Origin: Meridian-4 · Encryption: unknown</div>
        </div>
      )}

      {name === 'story' && (
        <div className="intro__story" key="story" aria-live="polite">
          {STORY.map((text, i) =>
            i <= line ? (
              <p key={text} className={`intro__line ${i === 0 ? 'intro__line--year' : ''}`}>
                <Typewriter
                  text={text}
                  instant={hurry || i < line}
                  speed={i === 0 ? 70 : 34}
                  onDone={() => i === line && setTimeout(() => setLine((l) => Math.max(l, i + 1)), 450)}
                />
              </p>
            ) : null
          )}
        </div>
      )}

      {name === 'reveal' && (
        <div className="intro__caption" key="reveal">
          <div className="eyebrow">Meridian-4 · Capital district</div>
          <h2 className="intro__place">Halcyon City</h2>
          <div className="intro__readouts">
            <span>Population: 2.1 million</span>
            <span>Life signs: none detected</span>
            <span className="is-alert">Signal source: 2.4 km</span>
          </div>
        </div>
      )}

      {name === 'operative' && (
        <div className="intro__dossier" key="operative" onClick={(e) => e.stopPropagation()}>
          <OperativeEmblem />
          <div className="dossier">
            <div className="eyebrow">Operative profile</div>
            <h2 className="dossier__name">Callsign: Vantage</h2>
            <div className="dossier__unit">Pathfinder Division · Deep Recon</div>
            <dl className="dossier__stats">
              <div>
                <dt>Suit</dt>
                <dd>AEGIS Mk.IV recon armour</dd>
              </div>
              <div>
                <dt>Weapon</dt>
                <dd>ARC-9 energy rifle</dd>
              </div>
              <div>
                <dt>Support</dt>
                <dd>None. You go in alone.</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd className="is-ok">Cleared for drop</dd>
              </div>
            </dl>
            <button className="btn" onClick={next}>
              Continue <ChevronsRight size={16} />
            </button>
          </div>
        </div>
      )}

      {name === 'briefing' && (
        <div className="intro__briefing" key="briefing">
          <div className="briefing">
            <div className="eyebrow">
              Mission briefing · {mission.code}
            </div>
            <h2 className="briefing__title">{mission.title}</h2>
            <div className="briefing__location">{mission.location}</div>
            <p className="briefing__text">{mission.briefing}</p>
            <div className="briefing__label">Objectives</div>
            <ol className="objective-list objective-list--numbered">
              {mission.objectives.map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ol>
            <div className="briefing__meta">
              <span>Hostiles: {mission.threats.join(', ')}</span>
              <span>Reward: {mission.reward}</span>
            </div>
            <div className="briefing__actions">
              <button
                className="btn btn--primary"
                autoFocus
                onClick={() => {
                  audio.ui('select');
                  setScreen('deploy');
                }}
              >
                Deploy
              </button>
              <button
                className="btn btn--ghost"
                onClick={() => {
                  audio.ui('back');
                  setScreen('menu');
                }}
              >
                Main menu
              </button>
            </div>
          </div>
        </div>
      )}

      {name !== 'briefing' && name !== 'operative' && (
        <div className="intro__hint" aria-hidden="true">
          Click or press Space to continue
        </div>
      )}
    </div>
  );
}
