/** Static roads for wide bands (dashboard header). Same motif as the login, no animation. */
const ROADS = [
  { d: 'M-40 250 C260 240 420 120 700 130 S1050 40 1260 20', color: 'var(--hero-ok)', at: -900 },
  { d: 'M300 300 C480 220 620 230 820 190 S1100 120 1260 110', color: 'var(--hero-warn)', at: -520 },
  { d: 'M-40 120 C160 110 260 40 420 30 S640 -10 760 -30', color: 'currentColor', at: -700 },
];

export function RoadsBackdrop() {
  return (
    <svg className="roads" viewBox="0 0 1200 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="band-grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M40 0H0V40" fill="none" stroke="currentColor" strokeWidth="1" opacity=".1" />
        </pattern>
      </defs>
      <rect width="1200" height="260" fill="url(#band-grid)" />
      <g fill="none" strokeLinecap="round">
        {ROADS.map(r => (
          <g key={r.d}>
            <path d={r.d} stroke="currentColor" strokeWidth="22" opacity=".08" />
            <path d={r.d} stroke="currentColor" strokeWidth="2" strokeDasharray="8 12" opacity=".3" />
            <path d={r.d} stroke={r.color} strokeWidth="6" strokeDasharray="16 4000" strokeDashoffset={r.at} />
          </g>
        ))}
      </g>
    </svg>
  );
}
