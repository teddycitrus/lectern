import { describe, expect, it } from 'vitest';
import { allowedActionsFor, buildChildPrompt, buildDirectorPrompt, buildSceneEvidence, sanitizeVisibleSpeech, type ClassroomContext } from '@/lib/server/classroom/prompts';
import { readingMs } from '@/lib/client/store';
import { emptyBoard } from '@/lib/whiteboard';
import type { Agent, Scene, Stage } from '@/lib/types';

const teacher: Agent = { id: 't', name: 'Prof', role: 'teacher', persona: 'Kind.', avatar: '', color: '#000', priority: 10 };
const student: Agent = { id: 's', name: 'Ava', role: 'student', persona: 'Curious.', avatar: '', color: '#000', priority: 5 };
const quiz: Scene = {
  id: 'scene_q',
  outlineId: 'o1',
  type: 'quiz',
  title: 'Check',
  order: 1,
  actions: [],
  content: { type: 'quiz', questions: [{ id: 'q1', type: 'single', question: 'Tight bound of 3n+1?', options: [{ value: 'A', label: 'O(n)' }, { value: 'B', label: 'O(1)' }], answer: ['A'], points: 1 }] },
};
const stage: Stage = { id: 'st', name: 'Course', requirement: '', languageDirective: 'English', createdAt: 0, updatedAt: 0, agents: [teacher, student], outlines: [{ id: 'o1', type: 'quiz', title: 'Check', description: 'd', keyPoints: ['k'], order: 1 }], scenes: [quiz], status: 'ready' };
const ctx = (over: Partial<ClassroomContext> = {}): ClassroomContext => ({ stage, scene: quiz, agents: stage.agents, whiteboard: emptyBoard(), sessionType: 'qa', agentResponses: [], depth: 'thorough', ...over });

describe('classroom prompts', () => {
  it('director lists the outline with scene ids and the agents', () => {
    const p = buildDirectorPrompt(ctx());
    expect(p).toContain('sceneId="scene_q"');
    expect(p).toContain('id: "s", name: "Ava", role: student');
  });
  it('guards unsubmitted quizzes and shows results after submission', () => {
    expect(buildChildPrompt(ctx(), teacher, [], [])).toContain('has NOT submitted');
    const after = buildChildPrompt(ctx({ quizResults: { sceneId: 'scene_q', answers: { q1: 'B' }, results: [{ questionId: 'q1', status: 'incorrect', earned: 0 }] } }), teacher, [], []);
    expect(after).toContain('Verdict: INCORRECT');
  });
  it('depth changes the teacher length rules', () => {
    expect(buildChildPrompt(ctx({ depth: 'thorough' }), teacher, [], [])).toContain('Explain bottom-up');
    expect(buildChildPrompt(ctx({ depth: 'concise' }), teacher, [], [])).toContain('1-2 short sentences');
  });
  it('only the teacher on a slide gets pointer actions', () => {
    const slide: Scene = { ...quiz, type: 'slide', content: { type: 'slide', canvas: { id: 'c', viewportSize: 1000, viewportRatio: 0.5625, theme: { backgroundColor: '#fff', themeColors: [], fontColor: '#000', fontName: '' }, elements: [] } } };
    expect(allowedActionsFor(teacher, slide)).toContain('spotlight');
    expect(allowedActionsFor(student, slide)).not.toContain('spotlight');
  });
  it('scene evidence is capped and returns null for unknown ids', () => {
    expect(buildSceneEvidence(ctx(), 'nope')).toBeNull();
    expect(buildSceneEvidence(ctx(), 'scene_q')!.length).toBeLessThanOrEqual(24_000);
  });
  it('strips markdown from visible speech', () => {
    expect(sanitizeVisibleSpeech('## Key\n**Bold** and `code`')).toBe('Key\nBold and code');
  });
});

describe('reading time', () => {
  it('uses 240 ms per word with a 2 s floor, divided by speed', () => {
    expect(readingMs('one two', 1)).toBe(2000);
    expect(readingMs(Array(20).fill('w').join(' '), 1)).toBe(4800);
    expect(readingMs(Array(20).fill('w').join(' '), 2)).toBe(2400);
  });
});
