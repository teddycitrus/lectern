import { describe, expect, it } from 'vitest';
import { findQuizOptionsContractFailure, findStrayCjk, normalizeOutlines, parseActions } from '@/lib/server/generation/steps';
import { planDiscussionPoints } from '@/lib/server/generation/run';
import type { Agent, QuizQuestion, SceneOutline } from '@/lib/types';

const q = (over: Partial<QuizQuestion>): QuizQuestion => ({ id: 'q1', type: 'single', question: 'Q?', options: [{ value: 'A', label: 'x' }, { value: 'B', label: 'y' }], answer: ['A'], ...over });

describe('quiz option contract', () => {
  it('accepts letter values with a matching answer', () => {
    expect(findQuizOptionsContractFailure([q({}), q({ type: 'short_answer', options: undefined, answer: undefined })])).toBeNull();
  });
  it('rejects non-letter values', () => {
    expect(findQuizOptionsContractFailure([q({ options: [{ value: 'opt1', label: 'x' }], answer: ['opt1'] })])).toMatch(/single letter/);
  });
  it('rejects answers that do not reference an option', () => {
    expect(findQuizOptionsContractFailure([q({ answer: ['C'] })])).toMatch(/does not match/);
  });
  it('rejects duplicate values', () => {
    expect(findQuizOptionsContractFailure([q({ options: [{ value: 'A', label: 'x' }, { value: 'A', label: 'y' }] })])).toMatch(/repeats/);
  });
});

describe('parseActions', () => {
  it('turns text items into speech and keeps allowed actions in order', () => {
    const raw = '```json\n[{"type":"action","name":"spotlight","params":{"elementId":"t1"}},{"type":"text","content":"Look here."},{"type":"action","name":"laser","params":{"elementId":"t2"}}]\n```';
    const out = parseActions(raw, 'slide', ['spotlight']);
    expect(out.map((a) => a.type)).toEqual(['spotlight', 'speech']);
    expect(out[1]).toMatchObject({ type: 'speech', text: 'Look here.' });
  });
  it('drops everything after the first discussion', () => {
    const raw = JSON.stringify([
      { type: 'text', content: 'Before.' },
      { type: 'action', name: 'discussion', params: { topic: 'Why?' } },
      { type: 'text', content: 'After.' },
    ]);
    const out = parseActions(raw, 'slide', ['discussion']);
    expect(out.map((a) => a.type)).toEqual(['speech', 'discussion']);
  });
  it('recovers from truncated output', () => {
    const out = parseActions('[{"type":"text","content":"One."},{"type":"text","content":"Tw', 'slide', []);
    expect(out[0]).toMatchObject({ type: 'speech', text: 'One.' });
  });
});

describe('normalizeOutlines', () => {
  it('maps unsupported scene types onto supported ones', () => {
    const out = normalizeOutlines([
      { id: 'a', type: 'pbl', title: 'Project', description: '', keyPoints: [], order: 1 },
      { id: 'b', type: 'slide', title: 'Intro', description: '', keyPoints: ['x'], order: 2 },
    ]);
    expect(out.map((o) => o.type)).toEqual(['slide', 'slide']);
  });
});

describe('planDiscussionPoints', () => {
  const agents = (roles: Agent['role'][]) => roles.map((role, i) => ({ id: `a${i}`, name: `A${i}`, role, persona: '', avatar: '', color: '', priority: 1 }));
  const outlines = (types: SceneOutline['type'][]) => types.map((type, i) => ({ id: `o${i}`, type, title: `S${i}`, description: '', keyPoints: [], order: i + 1 }));
  it('plans none without students', () => {
    expect(planDiscussionPoints(outlines(['slide', 'slide', 'slide']), agents(['teacher', 'assistant'])).size).toBe(0);
  });
  it('picks slide pages after the intro, at most two', () => {
    const pts = planDiscussionPoints(outlines(['slide', 'slide', 'slide', 'quiz', 'slide', 'slide', 'slide', 'slide', 'slide', 'slide', 'slide', 'quiz']), agents(['teacher', 'student']));
    expect(pts.size).toBe(2);
    for (const i of pts) expect(i).toBeGreaterThan(0);
  });
});

describe('findStrayCjk', () => {
  const html = '<button>启动</button>';
  it('flags Chinese labels in an English course', () => {
    expect(findStrayCjk(html, 'Teach in English.')).toBe('启动');
  });
  it('allows CJK when the course is in Chinese, Japanese or Korean', () => {
    expect(findStrayCjk(html, 'Teach in Chinese (Simplified).')).toBeNull();
    expect(findStrayCjk(html, '请用中文授课')).toBeNull();
  });
  it('passes plain English widgets', () => {
    expect(findStrayCjk('<button>Start</button>', 'Teach in English.')).toBeNull();
  });
});
