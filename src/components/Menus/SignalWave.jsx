// Animated oscilloscope-style waveform, drawn as SVG and animated with CSS.
export function SignalWave({ width = 160, height = 28, className = '' }) {
  const points = Array.from({ length: 64 }, (_, i) => {
    const x = (i / 63) * width * 2;
    const env = Math.sin((i / 63) * Math.PI * 4) * 0.5 + 0.5;
    const y = height / 2 + Math.sin(i * 0.9) * env * (height * 0.38) * (i % 7 === 0 ? 1.4 : 1);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  return (
    <svg
      className={`signal-wave ${className}`}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <polyline className="signal-wave__line" points={points} fill="none" />
    </svg>
  );
}
