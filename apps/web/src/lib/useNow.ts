'use client';
import { useEffect, useState } from 'react';

/** Current time re-rendered every `intervalMs`, so data age labels keep moving offline. */
export function useNow(intervalMs = 5000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
