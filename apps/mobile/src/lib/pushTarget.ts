const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Vehicle to open when an admin taps a push. The payload is untrusted input: only a well-formed id is accepted, and the app re-fetches authorized data before showing anything. */
export function vehicleIdFromPushData(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const id = (data as Record<string, unknown>).vehicleId;
  return typeof id === 'string' && UUID.test(id) ? id.toLowerCase() : null;
}
