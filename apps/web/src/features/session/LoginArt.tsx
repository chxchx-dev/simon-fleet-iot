/**
 * Decorative roads with "vehicles" (bright dashes) travelling along them. Purely visual.
 * Every road starts and ends well outside the 600x800 canvas (the SVG uses `slice`, so
 * either axis may be cropped): vehicles enter through one edge and leave through another,
 * and no road stops in the middle of the panel.
 */
const ROADS = [
  { d: 'M-120 720 C100 680 200 610 300 595 S480 565 545 470 S650 350 740 330', color: 'var(--hero-ok)', dur: 10, delay: 0 },
  { d: 'M-120 520 C70 545 170 505 250 485 S400 470 455 405 S570 320 740 290', color: 'var(--hero-warn)', dur: 11, delay: 1.5 },
  { d: 'M170 940 C215 820 320 775 365 700 S470 610 530 575 S650 530 740 545', color: 'currentColor', dur: 9, delay: 3 },
];

export function LoginArt() {
  return (
    <svg className="login__art" viewBox="0 0 600 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
          <path d="M48 0H0V48" fill="none" stroke="currentColor" strokeWidth="1" opacity=".12" />
        </pattern>
      </defs>
      <rect width="600" height="800" fill="url(#grid)" />
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {ROADS.map((r) => (
          <g key={r.d}>
            <path d={r.d} stroke="currentColor" strokeWidth="22" opacity=".09" />
            <path d={r.d} stroke="currentColor" strokeWidth="2" strokeDasharray="8 12" opacity=".35" />
            <path d={r.d} pathLength={1000} className="login__car" stroke={r.color} strokeWidth="6" style={{ animationDuration: `${r.dur}s`, animationDelay: `${r.delay}s` }} />
          </g>
        ))}
      </g>
    </svg>
  );
}
