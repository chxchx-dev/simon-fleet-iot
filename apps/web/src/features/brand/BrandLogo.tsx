/** Fleet mark (same as mobile): a route (S-curve) with origin and destination points. */
export function BrandLogo({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <svg className={className ? `brandlogo ${className}` : 'brandlogo'} width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <rect width="48" height="48" rx="15" fill="var(--logo-bg)" />
      <path d="M32 14 C18 11 13 22 24 24 S31 37 16 34" fill="none" stroke="var(--logo-fg)" strokeWidth="4.5" strokeLinecap="round" />
      <circle cx="32" cy="14" r="4" fill="var(--hero-ok)" stroke="var(--logo-bg)" strokeWidth="2" />
      <circle cx="16" cy="34" r="4" fill="var(--hero-warn)" stroke="var(--logo-bg)" strokeWidth="2" />
    </svg>
  );
}
