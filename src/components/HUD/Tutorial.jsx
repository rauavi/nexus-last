import { useEffect, useMemo, useState } from 'react';
import { Check, GraduationCap } from 'lucide-react';
import { playerState } from '../../systems/playerState';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useProgressStore } from '../../store/useProgressStore';
import { useGameStore } from '../../store/useGameStore';
import { audio } from '../../systems/AudioSystem';

// First-session controls tutorial.
//
// Each step watches a counter in playerState.tutorial (the PlayerController
// increments them). A step remembers the counter's value when it starts, so
// only NEW actions count. When all steps are done — or the player skips — the
// progress store remembers it, and it never shows again (Reset progress in
// Settings brings it back).

const STEPS = [
  { key: 'look', goal: 700, title: 'Look around', desk: 'Move the mouse', touch: 'Drag on the right half of the screen' },
  { key: 'moved', goal: 6, title: 'Move', desk: 'Use W A S D', touch: 'Drag on the left half — a joystick appears' },
  { key: 'sprint', goal: 1.2, title: 'Sprint', desk: 'Hold Shift while moving forward', touch: 'Push the joystick all the way' },
  { key: 'jumps', goal: 1, title: 'Jump', desk: 'Press Space', touch: 'Tap JUMP' },
  { key: 'aim', goal: 0.6, title: 'Aim down sights', desk: 'Hold the right mouse button', touch: 'Tap AIM (tap again to lower)' },
  { key: 'targets', goal: 1, title: 'Destroy a training drone', desk: 'Aim at an orange drone · Left click to fire', touch: 'Aim at an orange drone · Hold FIRE' },
  { key: 'reloads', goal: 1, title: 'Reload', desk: 'Press R', touch: 'Tap RELOAD' },
];

function counter(key) {
  return key === 'targets' ? usePlayerStore.getState().targetsDestroyed : playerState.tutorial[key];
}

export function Tutorial({ touch }) {
  const done = useProgressStore((s) => s.tutorialDone);
  const setDone = useProgressStore((s) => s.setTutorialDone);
  const viewMode = useGameStore((s) => s.viewMode);
  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [cleared, setCleared] = useState(false); // brief tick between steps
  const step = STEPS[index];
  const baseline = useMemo(() => (step ? counter(step.key) : 0), [step]);

  // Poll the counters 8×/s.
  useEffect(() => {
    if (done || !step || cleared) return undefined;
    const id = setInterval(() => {
      const p = Math.min((counter(step.key) - baseline) / step.goal, 1);
      setProgress(p);
      if (p >= 1) {
        audio.ui('toggle');
        setCleared(true);
      }
    }, 125);
    return () => clearInterval(id);
  }, [done, step, baseline, cleared]);

  // After a short "✓", move to the next step (or finish).
  useEffect(() => {
    if (!cleared) return undefined;
    const id = setTimeout(() => {
      setCleared(false);
      setProgress(0);
      if (index + 1 >= STEPS.length) {
        audio.ui('confirm');
        setIndex(STEPS.length);
        setTimeout(() => setDone(true), 2600);
      } else setIndex(index + 1);
    }, 900);
    return () => clearTimeout(id);
  }, [cleared, index, setDone]);

  // Desktop: T skips (you can't click while the mouse is captured).
  useEffect(() => {
    if (done) return undefined;
    const onKey = (e) => {
      if (e.code === 'KeyT') setDone(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [done, setDone]);

  if (done || viewMode !== 'walk') return null;

  if (!step) {
    return (
      <div className="tutorial is-complete" role="status">
        <GraduationCap size={18} />
        <div>
          <div className="tutorial__title">Training complete</div>
          <div className="tutorial__hint">The city is yours to explore. Follow the signal north.</div>
        </div>
      </div>
    );
  }

  return (
    <div className="tutorial" role="status">
      <div className="tutorial__head">
        <span className="eyebrow">
          Training {index + 1}/{STEPS.length}
        </span>
        <button className="tutorial__skip" onClick={() => setDone(true)}>
          {touch ? 'Skip' : 'Skip (T)'}
        </button>
      </div>
      <div className="tutorial__title">
        {cleared && <Check size={16} className="tutorial__check" />}
        {step.title}
      </div>
      <div className="tutorial__hint">{touch ? step.touch : step.desk}</div>
      <div className="tutorial__bar">
        <div style={{ transform: `scaleX(${cleared ? 1 : progress})` }} />
      </div>
    </div>
  );
}
