import { useEffect, useRef, useState } from 'react';
import { Pause, Crosshair, ArrowUp, RotateCcw, Hand, Smartphone, X } from 'lucide-react';
import { input } from '../../systems/InputSystem';
import { usePlayerStore } from '../../store/usePlayerStore';

// On-screen controls for phones and tablets.
//
//   left half   → a "floating" joystick appears wherever your thumb lands
//                 (push it all the way to sprint)
//   right half  → drag to look around
//   buttons     → FIRE (hold; you can also drag on it to aim while firing),
//                 AIM (toggle), JUMP, RELOAD, USE, pause
//
// Everything feeds the same InputSystem actions as the keyboard and mouse, so
// the PlayerController doesn't know (or care) which one you're using.
// Pointer Events + setPointerCapture let several fingers work at once.

const RADIUS = 56; // joystick travel in px

/** Keep receiving this finger's moves even if it slides off the element. */
function capture(e) {
  try {
    e.currentTarget.setPointerCapture(e.pointerId);
  } catch {
    /* pointer already gone — harmless */
  }
}

function useHold(name) {
  // Returns pointer handlers for a press-and-hold button.
  return {
    onPointerDown: (e) => {
      capture(e);
      input.setVirtualHeld(name, true);
    },
    onPointerUp: () => input.setVirtualHeld(name, false),
    onPointerCancel: () => input.setVirtualHeld(name, false),
  };
}

export function TouchControls({ onPause }) {
  const aiming = usePlayerStore((s) => s.aiming);
  const [stick, setStick] = useState(null); // { x, y, dx, dy }
  const [rotateHint, setRotateHint] = useState(true);
  const stickId = useRef(null);
  const stickOrigin = useRef(null); // a ref, so moves in the same frame as the touch still work
  const lookId = useRef(null);
  const last = useRef({ x: 0, y: 0 });
  const fireLook = useRef(null);
  const fire = useHold('fire');

  useEffect(() => {
    input.touchMode = true;
    return () => {
      input.touchMode = false;
      input.setVirtualMove(0, 0);
      ['fire', 'aim'].forEach((n) => input.setVirtualHeld(n, false));
    };
  }, []);

  // ── Joystick ──
  const stickDown = (e) => {
    if (stickId.current !== null) return;
    stickId.current = e.pointerId;
    capture(e);
    stickOrigin.current = { x: e.clientX, y: e.clientY };
    setStick({ x: e.clientX, y: e.clientY, dx: 0, dy: 0 });
  };
  const stickMove = (e) => {
    const origin = stickOrigin.current;
    if (e.pointerId !== stickId.current || !origin) return;
    let dx = e.clientX - origin.x;
    let dy = e.clientY - origin.y;
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) {
      dx = (dx / len) * RADIUS;
      dy = (dy / len) * RADIUS;
    }
    input.setVirtualMove(dx / RADIUS, -dy / RADIUS);
    setStick({ ...origin, dx, dy });
  };
  const stickUp = (e) => {
    if (e.pointerId !== stickId.current) return;
    stickId.current = null;
    stickOrigin.current = null;
    input.setVirtualMove(0, 0);
    setStick(null);
  };

  // ── Look ──
  const lookDown = (e) => {
    if (lookId.current !== null) return;
    lookId.current = e.pointerId;
    capture(e);
    last.current = { x: e.clientX, y: e.clientY };
  };
  const lookMove = (e) => {
    if (e.pointerId !== lookId.current) return;
    input.addLook(e.clientX - last.current.x, e.clientY - last.current.y);
    last.current = { x: e.clientX, y: e.clientY };
  };
  const lookUp = (e) => {
    if (e.pointerId === lookId.current) lookId.current = null;
  };

  const tap = (name) => (e) => {
    e.preventDefault();
    input.tapVirtual(name);
  };

  const sprinting = stick && Math.hypot(stick.dx, stick.dy) > RADIUS * 0.92 && stick.dy < 0;

  return (
    <div className="touch">
      <div
        className="touch__stick-zone"
        onPointerDown={stickDown}
        onPointerMove={stickMove}
        onPointerUp={stickUp}
        onPointerCancel={stickUp}
      >
        {stick ? (
          <div className={`touch__stick ${sprinting ? 'is-sprint' : ''}`} style={{ left: stick.x, top: stick.y }}>
            <div className="touch__knob" style={{ transform: `translate(${stick.dx}px, ${stick.dy}px)` }} />
            {sprinting && <span className="touch__sprint">Sprint</span>}
          </div>
        ) : (
          <div className="touch__stick-ghost" aria-hidden="true">
            Move
          </div>
        )}
      </div>

      <div className="touch__look-zone" onPointerDown={lookDown} onPointerMove={lookMove} onPointerUp={lookUp} onPointerCancel={lookUp} />

      <div className="touch__buttons">
        <button
          className="touch__btn touch__btn--fire"
          aria-label="Fire"
          {...fire}
          onPointerDown={(e) => {
            fire.onPointerDown(e);
            fireLook.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerMove={(e) => {
            if (!fireLook.current) return;
            input.addLook(e.clientX - fireLook.current.x, e.clientY - fireLook.current.y);
            fireLook.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerUp={() => {
            fire.onPointerUp();
            fireLook.current = null;
          }}
          onPointerCancel={() => {
            fire.onPointerCancel();
            fireLook.current = null;
          }}
        >
          <Crosshair size={30} />
          <span>Fire</span>
        </button>
        <button
          className={`touch__btn touch__btn--aim ${aiming ? 'is-on' : ''}`}
          aria-label="Aim"
          aria-pressed={aiming}
          onPointerDown={(e) => {
            e.preventDefault();
            input.setVirtualHeld('aim', !input.virtualHeld.has('aim'));
          }}
        >
          <span>Aim</span>
        </button>
        <button className="touch__btn touch__btn--jump" aria-label="Jump" onPointerDown={tap('jump')}>
          <ArrowUp size={22} />
          <span>Jump</span>
        </button>
        <button className="touch__btn touch__btn--reload" aria-label="Reload" onPointerDown={tap('reload')}>
          <RotateCcw size={18} />
          <span>Reload</span>
        </button>
        <button className="touch__btn touch__btn--use" aria-label="Interact" onPointerDown={tap('interact')}>
          <Hand size={16} />
          <span>Use</span>
        </button>
      </div>

      <button className="icon-btn touch__pause" onClick={onPause} aria-label="Pause">
        <Pause size={18} />
      </button>

      {rotateHint && (
        <div className="touch__rotate" role="note">
          <Smartphone size={16} />
          Rotate to landscape for the best view
          <button onClick={() => setRotateHint(false)} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
