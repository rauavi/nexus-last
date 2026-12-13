import { useEffect, useState } from 'react';
import { audio } from '../../systems/AudioSystem';

/**
 * Reveals text one character at a time.
 * `instant` shows everything immediately (used when the player taps to hurry).
 */
export function Typewriter({ text, speed = 32, instant = false, onDone, className = '' }) {
  const [count, setCount] = useState(instant ? text.length : 0);

  useEffect(() => {
    if (instant) setCount(text.length);
  }, [instant, text.length]);

  useEffect(() => {
    if (count >= text.length) {
      onDone?.();
      return;
    }
    const id = setTimeout(() => {
      setCount((c) => c + 1);
      if (count % 2 === 0 && text[count] !== ' ') audio.ui('type');
    }, speed);
    return () => clearTimeout(id);
    // onDone is intentionally excluded: it only fires once when typing ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, text, speed]);

  return (
    <span className={className}>
      {text.slice(0, count)}
      {count < text.length && <span className="caret" aria-hidden="true" />}
    </span>
  );
}
