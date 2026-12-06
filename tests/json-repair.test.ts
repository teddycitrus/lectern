import { describe, expect, it } from 'vitest';
import { parseJsonResponse } from '@/lib/server/json-repair';

describe('parseJsonResponse', () => {
  it('parses plain JSON', () => {
    expect(parseJsonResponse<{ a: number }>('{"a":1}')).toEqual({ a: 1 });
  });
  it('strips reasoning before </think>', () => {
    expect(parseJsonResponse<number[]>('let me think [1]</think>[1,2,3]')).toEqual([1, 2, 3]);
  });
  it('reads fenced blocks with surrounding prose', () => {
    expect(parseJsonResponse<{ ok: boolean }>('Here you go:\n```json\n{"ok": true}\n```\nDone.')).toEqual({ ok: true });
  });
  it('repairs trailing commas and single quotes', () => {
    expect(parseJsonResponse<{ a: number[] }>("{'a': [1, 2,],}")).toEqual({ a: [1, 2] });
  });
  it('never turns prose into an array (agent replies fall back to plain text)', () => {
    expect(Array.isArray(parseJsonResponse('no json here at all'))).toBe(false);
  });
});
