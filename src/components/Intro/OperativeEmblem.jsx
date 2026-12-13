// Original stylised helmet portrait for the operative dossier (pure SVG).
// The 3D animated operative model arrives in Phase 3.
export function OperativeEmblem() {
  return (
    <div className="emblem" aria-hidden="true">
      <svg viewBox="0 0 200 220" width="200" height="220">
        <defs>
          <linearGradient id="helm" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2b3650" />
            <stop offset="1" stopColor="#0c1120" />
          </linearGradient>
          <linearGradient id="visor" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#3df2ff" stopOpacity="0.2" />
            <stop offset="0.5" stopColor="#3df2ff" />
            <stop offset="1" stopColor="#9b5cff" stopOpacity="0.4" />
          </linearGradient>
        </defs>
        {/* shoulders */}
        <path d="M18 214 L40 168 L76 154 L124 154 L160 168 L182 214 Z" fill="#141b2c" stroke="#3df2ff" strokeOpacity="0.35" />
        <path d="M76 154 L100 176 L124 154" fill="none" stroke="#3df2ff" strokeOpacity="0.6" />
        {/* helmet */}
        <path
          d="M100 22 C140 22 158 52 158 88 L156 124 L138 150 L100 160 L62 150 L44 124 L42 88 C42 52 60 22 100 22 Z"
          fill="url(#helm)"
          stroke="#8fb6ff"
          strokeOpacity="0.5"
        />
        {/* visor */}
        <path d="M56 82 L144 82 L138 108 L100 116 L62 108 Z" fill="url(#visor)" className="emblem__visor" />
        {/* crest & detailing */}
        <path d="M100 26 L100 70" stroke="#3df2ff" strokeOpacity="0.5" strokeWidth="2" />
        <path d="M62 130 L82 140 M138 130 L118 140" stroke="#ff8a3d" strokeWidth="3" strokeLinecap="round" />
        <circle cx="148" cy="96" r="3" fill="#ff8a3d" className="emblem__led" />
      </svg>
      <div className="emblem__scan" />
    </div>
  );
}
