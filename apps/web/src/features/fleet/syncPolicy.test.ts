import { describe, expect, it } from 'vitest';
import { pollIsDue } from './syncPolicy';

const base = { hidden: false, linkUp: true, sinceLastMs: 0, fallbackMs: 5_000, idleMs: 30_000 };

describe('pollIsDue', () => {
  it('never polls while hidden', () => {
    expect(pollIsDue({ ...base, hidden: true, linkUp: false, sinceLastMs: 600_000 })).toBe(false);
  });
  it('polls slowly while the realtime link is up', () => {
    expect(pollIsDue({ ...base, sinceLastMs: 5_000 })).toBe(false);
    expect(pollIsDue({ ...base, sinceLastMs: 29_000 })).toBe(true);
    expect(pollIsDue({ ...base, sinceLastMs: 31_000 })).toBe(true);
  });
  it('polls quickly without the realtime link', () => {
    expect(pollIsDue({ ...base, linkUp: false, sinceLastMs: 1_000 })).toBe(false);
    expect(pollIsDue({ ...base, linkUp: false, sinceLastMs: 4_600 })).toBe(true);
  });
});
