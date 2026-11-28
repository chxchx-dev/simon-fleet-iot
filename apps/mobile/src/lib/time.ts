/** Seconds elapsed since an ISO timestamp, never negative. */
export function ageSeconds(iso: string, nowMs: number): number {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? Infinity : Math.max(0, (nowMs - t) / 1000);
}

export function isStale(iso: string | undefined, nowMs: number, afterSeconds: number): boolean {
  return !iso || ageSeconds(iso, nowMs) > afterSeconds;
}

/** "2026-11-28 14:03:09 UTC" */
export function formatUtc(iso: string | number): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : `${d.toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

export function formatAge(seconds: number): string {
  if (!Number.isFinite(seconds)) return 'sin datos';
  if (seconds < 60) return `hace ${Math.floor(seconds)} s`;
  if (seconds < 3600) return `hace ${Math.floor(seconds / 60)} min`;
  return `hace ${Math.floor(seconds / 3600)} h`;
}

/** Cache entries are trusted only if written in the past and within maxAge. */
export function isFresh(savedAt: number, nowMs: number, maxAgeMs: number): boolean {
  return savedAt <= nowMs && nowMs - savedAt <= maxAgeMs;
}
