import { useId } from 'react';
import { audio } from '../../systems/AudioSystem';

// Small, accessible form controls styled for the NEXUS interface.

export function Slider({ label, value, min = 0, max = 1, step = 0.01, onChange, format }) {
  const id = useId();
  const pct = ((value - min) / (max - min)) * 100;
  const display = format ? format(value) : `${Math.round(value * 100)}%`;
  return (
    <div className="field">
      <label htmlFor={id} className="field__label">
        <span>{label}</span>
        <span className="field__value">{display}</span>
      </label>
      <input
        id={id}
        type="range"
        className="slider"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ '--pct': `${pct}%` }}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </div>
  );
}

export function Toggle({ label, description, checked, onChange }) {
  return (
    <div className="field field--row">
      <div>
        <div className="field__label">{label}</div>
        {description && <div className="field__desc">{description}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={`toggle ${checked ? 'is-on' : ''}`}
        onClick={() => {
          audio.ui('toggle');
          onChange(!checked);
        }}
      >
        <span className="toggle__thumb" />
      </button>
    </div>
  );
}

export function Segmented({ label, options, value, onChange }) {
  return (
    <div className="field">
      <div className="field__label">{label}</div>
      <div className="segmented" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            className={`segmented__opt ${value === o.value ? 'is-active' : ''}`}
            onClick={() => {
              audio.ui('toggle');
              onChange(o.value);
            }}
          >
            <span className="segmented__label">{o.label}</span>
            {o.hint && <span className="segmented__hint">{o.hint}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
