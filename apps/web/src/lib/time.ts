// Time helpers. The API always returns ISO-8601 UTC timestamps.

const pad = (n: number) => String(n).padStart(2, '0');

/** "2026-11-28 14:03:22 UTC" — unambiguous, independent of the browser time zone. */
export function formatUtc(iso: string | number | Date): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} UTC`;
}

/** Local wall-clock time including the zone name, e.g. "28/11/2026, 09:03:22 GMT-5". */
export function formatLocal(iso: string | number | Date): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  // dateStyle/timeStyle cannot be combined with timeZoneName, so list fields explicitly.
  return d.toLocaleString('es-CO', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short' });
}

/** Short local time for chart axes. */
export function formatClock(epochMs: number): string {
  return new Date(epochMs).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
}

/**
 * Seconds elapsed since `iso`, measured on the server clock: `clockOffsetMs` is
 * serverTime - clientTime observed at the last sync, so a skewed device clock
 * does not mark fresh data as stale. Future timestamps clamp to 0.
 */
export function ageSeconds(iso: string, nowMs: number, clockOffsetMs = 0): number | null {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((nowMs + clockOffsetMs - t) / 1000));
}

export function isStale(age: number | null, staleAfterSeconds: number): boolean {
  return age === null || age > staleAfterSeconds;
}

/** Human age in Spanish: "hace 12 s", "hace 3 min", "hace 2 h", "hace 4 d". */
export function formatAge(seconds: number | null): string {
  if (seconds === null) return 'sin dato';
  if (seconds < 60) return `hace ${seconds} s`;
  if (seconds < 3600) return `hace ${Math.floor(seconds / 60)} min`;
  if (seconds < 86400) return `hace ${Math.floor(seconds / 3600)} h`;
  return `hace ${Math.floor(seconds / 86400)} d`;
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/**
 * Reader-friendly local date: "hoy, 09:03", "ayer, 23:10" or "28 nov, 09:03"
 * (with the year when it is not the current one). Exact UTC stays in tooltips.
 */
export function formatFriendly(iso: string | number | Date, nowMs: number = Date.now()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const clock = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const dayStart = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((dayStart(new Date(nowMs)) - dayStart(d)) / 86_400_000);
  if (diffDays === 0) return `hoy, ${clock}`;
  if (diffDays === 1) return `ayer, ${clock}`;
  const year = d.getFullYear() === new Date(nowMs).getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${year}, ${clock}`;
}
