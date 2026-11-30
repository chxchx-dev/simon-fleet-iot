/**
 * When the safety-net poll should hit REST. Realtime events already trigger a refetch, so with the link up the poll
 * only covers missed events (rare) and runs slowly; without the link it is the only source and runs fast.
 * Nothing is polled while the page/app is hidden: it catches up when it becomes visible again.
 */
export function pollIsDue(input: { hidden: boolean; linkUp: boolean; sinceLastMs: number; fallbackMs: number; idleMs: number }): boolean {
  if (input.hidden) return false;
  const threshold = input.linkUp ? input.idleMs : input.fallbackMs;
  // 10 % slack so a tick that lands just before the threshold is not skipped for a whole extra cycle.
  return input.sinceLastMs >= threshold * 0.9;
}
