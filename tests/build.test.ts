import { describe, expect, it } from 'vitest';
import { etaOf, formatEta, progressOf } from '@/lib/client/build';

const tally = (o: Partial<Parameters<typeof progressOf>[0]> = {}) => ({
  start: 0,
  last: 0,
  lastSeen: 0,
  outline: false,
  agents: false,
  content: new Set<number>(),
  actions: new Set<number>(),
  ...o,
});

describe('build progress', () => {
  it('starts at zero and reaches one when every step is done', () => {
    expect(progressOf(tally(), 4)).toBe(0);
    const all = new Set([0, 1, 2, 3]);
    expect(progressOf(tally({ outline: true, agents: true, content: all, actions: all }), 4)).toBe(1);
  });

  it('weights scene content above the outline', () => {
    const outlineOnly = progressOf(tally({ outline: true }), 4);
    const oneScene = progressOf(tally({ content: new Set([0]) }), 4);
    expect(oneScene).toBeGreaterThan(outlineOnly);
  });

  it('guesses a scene count before the outline arrives', () => {
    expect(progressOf(tally({ outline: true }), 0)).toBeGreaterThan(0);
    expect(progressOf(tally({ outline: true }), 0)).toBeLessThan(0.1);
  });

  it('waits for enough progress before estimating', () => {
    expect(etaOf(0.03, 0, 10_000)).toBeNull();
    expect(etaOf(0.5, 0, 0)).toBeNull();
    expect(etaOf(0.25, 1_000, 61_000)).toBe(180_000);
  });

  it('formats time left in plain words', () => {
    expect(formatEta(null)).toBe('Estimating time');
    expect(formatEta(5_000)).toBe('Almost done');
    expect(formatEta(40_000)).toBe('Under a minute left');
    expect(formatEta(180_000)).toBe('About 3 min left');
  });
});
