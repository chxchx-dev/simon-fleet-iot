import { useCallback, useEffect, useRef, useState } from 'react';
import type { Alert } from '@simon/contracts';

/** Unread badge + "new alert" toast. Fed by the snapshot that socket invalidations refresh. */
export function useAlertNotifications(active: Alert[], hasSnapshot: boolean) {
  const known = useRef<Set<string> | null>(null);
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const [toastIds, setToastIds] = useState<string[]>([]);
  const key = active.map((a) => a.id).join('|');

  useEffect(() => {
    if (!hasSnapshot) return;
    const ids = key ? key.split('|') : [];
    const now = new Set(ids);
    if (known.current) {
      const prev = known.current;
      const arrived = ids.filter((id) => !prev.has(id));
      if (arrived.length) setToastIds(arrived);
    }
    known.current = now;
    // Resolved alerts are forgotten, so a re-raised one counts as unread again.
    setSeen((s) => new Set([...s].filter((id) => now.has(id))));
  }, [key, hasSnapshot]);

  useEffect(() => {
    if (!toastIds.length) return;
    const t = setTimeout(() => setToastIds([]), 8000);
    return () => clearTimeout(t);
  }, [toastIds]);

  return {
    unread: active.filter((a) => !seen.has(a.id)).length,
    toastIds,
    dismissToast: useCallback(() => setToastIds([]), []),
    markSeen: useCallback(() => setSeen(new Set(active.map((a) => a.id))), [active]),
  };
}
