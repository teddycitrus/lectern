import { describe, expect, it } from 'vitest';
import { applyWhiteboardAction, boardConflicts, emptyBoard, summarizeBoard } from '@/lib/whiteboard';
import type { Action } from '@/lib/types';

const act = (a: Record<string, unknown>) => ({ id: 'x', ...a }) as unknown as Action;

describe('applyWhiteboardAction', () => {
  it('auto-opens on draw and keeps a given element id', () => {
    const { state, element } = applyWhiteboardAction(emptyBoard(), act({ type: 'wb_draw_text', content: 'Hello', x: 100, y: 100, elementId: 'title' }));
    expect(state.open).toBe(true);
    expect(element?.id).toBe('title');
  });
  it('routes LaTeX-looking text to a latex element', () => {
    const { element } = applyWhiteboardAction(emptyBoard(), act({ type: 'wb_draw_text', content: '\\frac{n(n-1)}{2}', x: 0, y: 0 }));
    expect(element?.type).toBe('latex');
  });
  it('skips duplicate ids, empty clears and repeated opens', () => {
    const s1 = applyWhiteboardAction(emptyBoard(), act({ type: 'wb_draw_latex', latex: 'x', x: 0, y: 0, elementId: 'f' })).state;
    expect(applyWhiteboardAction(s1, act({ type: 'wb_draw_latex', latex: 'y', x: 0, y: 0, elementId: 'f' })).skipped).toBeTruthy();
    expect(applyWhiteboardAction(emptyBoard(), act({ type: 'wb_clear' })).skipped).toBeTruthy();
    expect(applyWhiteboardAction(s1, act({ type: 'wb_open' })).skipped).toBeTruthy();
  });
  it('edits code by stable line ids', () => {
    let s = applyWhiteboardAction(emptyBoard(), act({ type: 'wb_draw_code', code: 'a = 1\nb = 2', x: 0, y: 0, elementId: 'c' })).state;
    s = applyWhiteboardAction(s, act({ type: 'wb_edit_code', elementId: 'c', operation: 'insert_after', lineId: 'L1', content: 'x = 3' })).state;
    s = applyWhiteboardAction(s, act({ type: 'wb_edit_code', elementId: 'c', operation: 'replace_lines', lineIds: ['L2'], content: 'b = 4' })).state;
    const code = s.elements[0] as { lines: { id: string; content: string }[] };
    expect(code.lines.map((l) => l.content)).toEqual(['a = 1', 'x = 3', 'b = 4']);
  });
  it('is deterministic when the server pins ids, so client and server boards match', () => {
    const a = act({ type: 'wb_draw_shape', shape: 'circle', x: 10, y: 10, width: 50, height: 50, elementId: 'pin' });
    expect(applyWhiteboardAction(emptyBoard(), a).state).toEqual(applyWhiteboardAction(emptyBoard(), a).state);
  });
});

describe('board summaries', () => {
  it('lists ids and flags overlaps and overflow', () => {
    let s = emptyBoard();
    s = applyWhiteboardAction(s, act({ type: 'wb_draw_text', content: 'A', x: 100, y: 100, width: 200, height: 100, elementId: 'a' })).state;
    s = applyWhiteboardAction(s, act({ type: 'wb_draw_text', content: 'B', x: 120, y: 110, width: 200, height: 100, elementId: 'b' })).state;
    s = applyWhiteboardAction(s, act({ type: 'wb_draw_text', content: 'C', x: 900, y: 500, width: 200, height: 100, elementId: 'c' })).state;
    expect(summarizeBoard(s.elements)).toContain('[id:a]');
    const c = boardConflicts(s.elements);
    expect(c).toContain('a and b overlap');
    expect(c).toContain('c extends outside');
  });
});
