'use client';
/**
 * Classroom state and playback engine. Timing constants and the
 * play/pause/interrupt/resume rules follow OpenMAIC's playback engine
 * (MIT, see NOTICE). Speech is read on screen; there is no audio.
 */
import { create } from 'zustand';
import { nanoid } from 'nanoid';
import type { Action, DiscussionAction, QuizQuestion, Scene, Stage } from '../types';
import { applyWhiteboardAction, emptyBoard, type WhiteboardState } from '../whiteboard';
import type { Effects } from '@/components/slide/SlideCanvas';

export const SPEEDS = [1, 1.25, 1.5, 2] as const;
export const T = {
  effectClear: 5000,
  discussionDelay: 3000,
  proactiveAutoSkip: 5000,
  wbOpen: 2000,
  wbClose: 700,
  wbDraw: 800,
  wbEditCode: 600,
  wbDelete: 300,
  widget: 300,
  autoPlayDelay: 1500,
  softClose: 15000,
};

/** Reading time when there is no audio: 240 ms/word (150 ms/CJK char), min 2 s. */
export function readingMs(text: string, speed: number) {
  const cjk = (text.match(/[぀-ヿ㐀-鿿가-힯]/g) ?? []).length;
  const words = text.replace(/[぀-ヿ㐀-鿿가-힯]/g, ' ').split(/\s+/).filter(Boolean).length;
  return Math.max(2000, words * 240 + cjk * 150) / speed;
}

export type Mode = 'idle' | 'playing' | 'paused' | 'live';

export interface Bubble {
  agentId?: string; // undefined = teacher
  text: string;
  source: 'lecture' | 'live' | 'user';
  streaming?: boolean;
  revealMs?: number;
  key: number;
}

export interface LiveMessage {
  id: string;
  role: 'user' | 'agent';
  agentId?: string;
  content: string;
  streaming?: boolean;
  status?: 'ok' | 'silent' | 'failed' | 'interrupted';
  actions: string[];
}

export interface Session {
  id: string;
  type: 'qa' | 'discussion';
  title: string;
  status: 'active' | 'ended';
  messages: LiveMessage[];
  cue?: { prompt?: string; options?: string[] };
  thinking?: { stage: 'director' | 'agent_loading'; agentId?: string } | null;
  busy: boolean;
  topic?: string;
  prompt?: string;
  triggerAgentId?: string;
  sceneId?: string;
  endReason?: string;
}

export interface QuizState {
  phase: 'cover' | 'answering' | 'grading' | 'report';
  answers: Record<string, string | string[]>;
  results: { questionId: string; status: 'correct' | 'incorrect' | 'partial'; earned: number; aiComment?: string }[];
}

interface Resume {
  sceneIndex: number;
  actionIndex: number;
}

interface ClassroomState {
  stage: Stage | null;
  sceneIndex: number;
  actionIndex: number;
  /** Index of the speech currently shown, for notes and resume. */
  speechIndex: number;
  mode: Mode;
  speed: number;
  autoPlay: boolean;
  depth: 'thorough' | 'concise';
  bubble: Bubble | null;
  effects: Effects;
  board: WhiteboardState;
  leaving: Set<string>;
  proactive: { action: DiscussionAction; key: number; paused: boolean } | null;
  sessions: Session[];
  activeSessionId: string | null;
  quiz: Record<string, QuizState>;
  sceneDone: boolean;
  courseEnd: boolean;
  resume: Resume | null;
  consumedDiscussions: Set<string>;
  sidebarOpen: boolean;
  chatOpen: boolean;
  chatTab: 'notes' | 'chat';
  inputOpen: boolean;
  fullscreen: boolean;
  nickname: string;
}

export const useClassroom = create<ClassroomState>(() => ({
  stage: null,
  sceneIndex: 0,
  actionIndex: 0,
  speechIndex: -1,
  mode: 'idle',
  speed: 1,
  autoPlay: false,
  depth: 'thorough',
  bubble: null,
  effects: {},
  board: emptyBoard(),
  leaving: new Set(),
  proactive: null,
  sessions: [],
  activeSessionId: null,
  quiz: {},
  sceneDone: false,
  courseEnd: false,
  resume: null,
  consumedDiscussions: new Set(),
  sidebarOpen: true,
  chatOpen: true,
  chatTab: 'notes',
  inputOpen: false,
  fullscreen: false,
  nickname: '',
}));

const get = () => useClassroom.getState();
const set = (p: Partial<ClassroomState> | ((s: ClassroomState) => Partial<ClassroomState>)) => useClassroom.setState(p);

export const currentScene = (): Scene | null => {
  const s = get();
  return s.stage?.scenes[s.sceneIndex] ?? null;
};
export const activeSession = (): Session | null => {
  const s = get();
  return s.sessions.find((x) => x.id === s.activeSessionId) ?? null;
};

// ---------------------------------------------------------------- timers and tokens

let token = 0;
let effectKey = 0;
let bubbleKey = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let iframeWindow: Window | null = null;
export function registerWidgetFrame(w: Window | null) {
  iframeWindow = w;
}

function setEffect(kind: 'spotlight' | 'laser', payload: { elementId: string; dimOpacity?: number; color?: string }) {
  const key = ++effectKey;
  set((s) => ({ effects: { ...(kind === 'spotlight' ? { laser: s.effects.laser } : { spotlight: s.effects.spotlight }), [kind]: { ...payload, key } } }));
  setTimeout(() => {
    const cur = get().effects[kind];
    if (cur && cur.key === key) set((s) => ({ effects: { ...s.effects, [kind]: undefined } }));
  }, T.effectClear);
}

function speak(text: string, agentId: string | undefined, source: Bubble['source'], revealMs?: number) {
  set({ bubble: { agentId, text, source, revealMs, key: ++bubbleKey } });
}

/** Apply a whiteboard action, with the clear animation. Returns how long to wait. */
export async function applyBoard(action: Action, by?: string): Promise<number> {
  if (action.type === 'wb_clear') {
    const ids = get().board.elements.map((e) => e.id);
    if (!ids.length) return 0;
    set({ leaving: new Set(ids) });
    const ms = Math.min(380 + 55 * ids.length, 1400);
    await sleep(ms);
    set((s) => ({ board: { ...s.board, elements: [] }, leaving: new Set() }));
    return 0;
  }
  const res = applyWhiteboardAction(get().board, action, by);
  if (res.skipped) return 0;
  set({ board: res.state });
  switch (action.type as string) {
    case 'wb_open':
      return T.wbOpen;
    case 'wb_close':
      return T.wbClose;
    case 'wb_delete':
      return T.wbDelete;
    case 'wb_edit_code':
      return T.wbEditCode;
    case 'wb_draw_code': {
      const n = String((action as { code?: string }).code ?? '').split('\n').length;
      return Math.min(800 + 50 * n, 3000);
    }
    default:
      return T.wbDraw;
  }
}

function widgetMessage(a: Action) {
  const w = a as { type: string; target?: string; state?: unknown; content?: string };
  const type = { widget_highlight: 'HIGHLIGHT_ELEMENT', widget_setState: 'SET_WIDGET_STATE', widget_annotation: 'ANNOTATE_ELEMENT', widget_reveal: 'REVEAL_ELEMENT' }[w.type];
  if (type && iframeWindow) iframeWindow.postMessage({ type, target: w.target, state: w.state, content: w.content }, '*');
}

// ---------------------------------------------------------------- lecture playback

async function runAction(a: Action, idx: number, my: number): Promise<'next' | 'stop'> {
  const s = get();
  switch (a.type) {
    case 'speech': {
      const ms = readingMs(a.text, s.speed);
      set({ speechIndex: idx });
      speak(a.text, a.agentId, 'lecture', ms * 0.75);
      await sleep(ms);
      return 'next';
    }
    case 'spotlight':
      setEffect('spotlight', { elementId: a.elementId, dimOpacity: a.dimOpacity });
      return 'next';
    case 'laser':
      setEffect('laser', { elementId: a.elementId, color: a.color });
      return 'next';
    case 'discussion': {
      const agentOk = !a.agentId || s.stage?.agents.some((x) => x.id === a.agentId);
      if (!agentOk || s.consumedDiscussions.has(a.id)) return 'next';
      await sleep(T.discussionDelay);
      if (my !== token) return 'stop';
      set((st) => ({ proactive: { action: a, key: Date.now(), paused: false }, consumedDiscussions: new Set(st.consumedDiscussions).add(a.id) }));
      return 'stop'; // the card decides: join (live discussion) or skip (resume)
    }
    case 'widget_highlight':
    case 'widget_setState':
    case 'widget_annotation':
    case 'widget_reveal':
      widgetMessage(a);
      await sleep(T.widget);
      return 'next';
    default: {
      const ms = await applyBoard(a);
      if (ms) await sleep(ms);
      return 'next';
    }
  }
}

async function loop(my: number) {
  for (;;) {
    if (my !== token || get().mode !== 'playing') return;
    const s = get();
    const scene = s.stage?.scenes[s.sceneIndex];
    if (!scene) return;
    const a = scene.actions[s.actionIndex];
    if (!a) return sceneFinished(my);
    set({ actionIndex: s.actionIndex + 1 });
    const r = await runAction(a, s.actionIndex, my);
    if (r === 'stop' || my !== token) return;
  }
}

async function sceneFinished(my: number) {
  const s = get();
  set({ mode: 'paused', sceneDone: true });
  const scene = s.stage?.scenes[s.sceneIndex];
  if (!scene || !s.stage) return;
  const isLast = s.sceneIndex >= s.stage.scenes.length - 1;
  if (!s.autoPlay || scene.type !== 'slide') return;
  await sleep(T.autoPlayDelay);
  if (my !== token || get().mode !== 'paused' || !get().sceneDone) return;
  if (isLast) {
    if (get().stage?.status !== 'generating') set({ courseEnd: true });
    return;
  }
  goToScene(s.sceneIndex + 1, true);
}

export function play() {
  const s = get();
  if (!s.stage || s.mode === 'live') return;
  const scene = s.stage.scenes[s.sceneIndex];
  if (!scene) return;
  if (s.proactive) return;
  const restart = s.sceneDone || s.actionIndex >= scene.actions.length;
  if (restart) {
    resetSceneVisuals();
    set({ actionIndex: 0, speechIndex: -1 });
  }
  set({ mode: 'playing', sceneDone: false });
  void loop(++token);
}

export function pause() {
  const s = get();
  if (s.mode !== 'playing') return;
  token++;
  // Replay the interrupted sentence on resume.
  const back = s.speechIndex >= 0 && s.speechIndex === s.actionIndex - 1 ? s.speechIndex : s.actionIndex;
  set({ mode: 'paused', actionIndex: back });
}

export function togglePlay() {
  const s = get();
  if (s.mode === 'playing') pause();
  else play();
}

function resetSceneVisuals() {
  set({ effects: {}, board: emptyBoard(), leaving: new Set(), proactive: null });
}

export function goToScene(i: number, autoplay = false) {
  const s = get();
  if (!s.stage) return;
  if (i < 0) return;
  if (i >= s.stage.scenes.length) {
    if (s.stage.status !== 'generating') set({ courseEnd: true });
    return;
  }
  token++;
  const live = activeSession();
  if (live?.status === 'active') endSession('switched_scene', false);
  resetSceneVisuals();
  const scene = s.stage.scenes[i];
  const first = scene.actions.find((a) => a.type === 'speech') as { text: string; agentId?: string } | undefined;
  set({ sceneIndex: i, actionIndex: 0, speechIndex: -1, mode: 'idle', sceneDone: false, resume: null, bubble: first ? { text: first.text, agentId: first.agentId, source: 'lecture', key: ++bubbleKey } : null });
  if (autoplay) play();
}

export function jumpToSpeech(sceneIndex: number, actionIndex: number) {
  if (sceneIndex !== get().sceneIndex) goToScene(sceneIndex);
  token++;
  // Rebuild visual state up to the target (board and pointer state), then play from there.
  const scene = get().stage?.scenes[sceneIndex];
  if (!scene) return;
  let board = emptyBoard();
  for (const a of scene.actions.slice(0, actionIndex)) if (a.type.startsWith('wb_')) board = applyWhiteboardAction(board, a).state;
  set({ board, effects: {}, actionIndex, speechIndex: -1, mode: 'playing', sceneDone: false, proactive: null });
  void loop(++token);
}

// ---------------------------------------------------------------- proactive discussion card

export function skipProactive() {
  set({ proactive: null, mode: 'playing' });
  void loop(++token);
}

export function joinProactive() {
  const p = get().proactive;
  if (!p) return;
  set({ proactive: null });
  startDiscussion(p.action);
}

export function toggleProactivePause() {
  set((s) => (s.proactive ? { proactive: { ...s.proactive, paused: !s.proactive.paused } } : {}));
}

// ---------------------------------------------------------------- live sessions (Q&A and discussion)

let abort: AbortController | null = null;

function patchSession(id: string, fn: (s: Session) => Session) {
  set((st) => ({ sessions: st.sessions.map((x) => (x.id === id ? fn(x) : x)) }));
}
function patchMessage(sid: string, mid: string, fn: (m: LiveMessage) => LiveMessage) {
  patchSession(sid, (s) => ({ ...s, messages: s.messages.map((m) => (m.id === mid ? fn(m) : m)) }));
}

function enterLive() {
  const s = get();
  if (s.mode === 'playing' || s.mode === 'paused' || s.mode === 'idle') {
    if (s.mode === 'playing') pause();
    const st = get();
    if (!st.resume) set({ resume: { sceneIndex: st.sceneIndex, actionIndex: st.actionIndex } });
  }
  token++;
  set({ mode: 'live', proactive: null });
}

function newSession(type: Session['type'], extra: Partial<Session> = {}): Session {
  const scene = currentScene();
  const sess: Session = { id: nanoid(8), type, title: extra.topic || (type === 'qa' ? 'Question' : 'Discussion'), status: 'active', messages: [], busy: false, sceneId: scene?.id, ...extra };
  set((st) => ({ sessions: [...st.sessions, sess], activeSessionId: sess.id, chatTab: 'chat' }));
  return sess;
}

export function startDiscussion(a: DiscussionAction) {
  enterLive();
  const sess = newSession('discussion', { topic: a.topic, prompt: a.prompt, triggerAgentId: a.agentId });
  void runTurn(sess.id);
}

export function ask(text: string) {
  const t = text.trim();
  if (!t) return;
  enterLive();
  let sess = activeSession();
  if (!sess || sess.status !== 'active') sess = newSession('qa', { topic: t.slice(0, 60) });
  if (sess.busy) return;
  const msg: LiveMessage = { id: nanoid(8), role: 'user', content: t, actions: [] };
  patchSession(sess.id, (x) => ({ ...x, messages: [...x.messages, msg], cue: undefined }));
  speak(t, 'user', 'user');
  void runTurn(sess.id);
}

export function stopTurn() {
  abort?.abort();
}

/** End the live session. Resume the lecture when the close means "back to the lesson". */
export function endSession(reason = 'user_stopped', resumeLecture = false) {
  abort?.abort();
  const sess = activeSession();
  if (sess) patchSession(sess.id, (x) => ({ ...x, status: 'ended', busy: false, thinking: null, cue: undefined, endReason: reason, messages: x.messages.map((m) => (m.streaming ? { ...m, streaming: false, status: 'interrupted' } : m)) }));
  const { resume } = get();
  set({ activeSessionId: null, mode: 'paused', effects: {} });
  if (resume && resume.sceneIndex === get().sceneIndex) set({ actionIndex: resume.actionIndex, sceneDone: false });
  set({ resume: null });
  if (sess?.type === 'discussion') {
    // Discussions close the board on exit.
    set((st) => ({ board: { ...st.board, open: false } }));
  }
  if (resumeLecture) {
    // The lecture points at slide elements; put the board away (its content stays).
    set((st) => ({ board: { ...st.board, open: false } }));
    setTimeout(() => get().mode === 'paused' && play(), 600);
  }
}

async function runTurn(sid: string) {
  const st = get();
  const sess = st.sessions.find((x) => x.id === sid);
  if (!sess || !st.stage) return;
  abort?.abort();
  const ctrl = new AbortController();
  abort = ctrl;
  patchSession(sid, (x) => ({ ...x, busy: true, thinking: { stage: 'director' }, cue: undefined }));
  const scene = currentScene();
  const quizRes = scene?.type === 'quiz' ? st.quiz[scene.id] : undefined;
  const body = {
    stageId: st.stage.id,
    sceneId: scene?.id,
    messages: sess.messages.filter((m) => m.content).map((m) => ({ role: m.role, agentId: m.agentId, content: m.content })),
    whiteboard: st.board,
    sessionType: sess.type,
    discussionTopic: sess.topic,
    discussionPrompt: sess.prompt,
    triggerAgentId: sess.triggerAgentId,
    depth: st.depth,
    nickname: st.nickname || undefined,
    quizResults: quizRes && quizRes.phase === 'report' ? { sceneId: scene!.id, answers: quizRes.answers, results: quizRes.results } : undefined,
  };
  let closed: { reason?: string } | null = null;
  try {
    const res = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
    if (!res.ok || !res.body) throw new Error(`chat failed (${res.status})`);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    const live = new Map<string, string>(); // messageId -> local id
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const chunk = buf.slice(0, i);
        buf = buf.slice(i + 2);
        const line = chunk.split('\n').find((l) => l.startsWith('data:'));
        if (!line) continue;
        const e = JSON.parse(line.slice(5).trim());
        switch (e.type) {
          case 'thinking':
            patchSession(sid, (x) => ({ ...x, thinking: { stage: e.stage, agentId: e.agentId } }));
            break;
          case 'agent_start': {
            const id = nanoid(8);
            live.set(e.messageId, id);
            patchSession(sid, (x) => ({ ...x, thinking: null, messages: [...x.messages, { id, role: 'agent', agentId: e.agentId, content: '', streaming: true, actions: [] }] }));
            set({ bubble: { agentId: e.agentId, text: '', source: 'live', streaming: true, key: ++bubbleKey } });
            break;
          }
          case 'text_delta': {
            const id = live.get(e.messageId);
            if (id) patchMessage(sid, id, (m) => ({ ...m, content: m.content + e.delta }));
            set((s2) => (s2.bubble?.source === 'live' && s2.bubble.agentId === e.agentId ? { bubble: { ...s2.bubble, text: s2.bubble.text + e.delta } } : {}));
            break;
          }
          case 'action': {
            const a = e.action as Action;
            const id = live.get(e.messageId);
            if (id) patchMessage(sid, id, (m) => ({ ...m, actions: [...m.actions, a.type] }));
            if (a.type === 'spotlight') setEffect('spotlight', { elementId: a.elementId, dimOpacity: a.dimOpacity });
            else if (a.type === 'laser') setEffect('laser', { elementId: a.elementId, color: a.color });
            else void applyBoard(a, e.agentId);
            break;
          }
          case 'agent_end': {
            const id = live.get(e.messageId);
            if (id) patchMessage(sid, id, (m) => ({ ...m, streaming: false, status: e.status }));
            set((s2) => (s2.bubble?.source === 'live' ? { bubble: { ...s2.bubble, streaming: false } } : {}));
            break;
          }
          case 'cue_user':
            patchSession(sid, (x) => ({ ...x, cue: { prompt: e.prompt, options: e.options } }));
            break;
          case 'done':
            if (e.whiteboard) set((s2) => ({ board: { open: s2.board.open || e.whiteboard.open, elements: e.whiteboard.elements } }));
            if (e.closed) closed = { reason: e.endReason };
            break;
          case 'error':
            throw new Error(e.error);
        }
      }
    }
  } catch (err) {
    if (!ctrl.signal.aborted) {
      const msg = err instanceof Error ? err.message : String(err);
      patchSession(sid, (x) => ({ ...x, messages: [...x.messages, { id: nanoid(8), role: 'agent', content: `Something went wrong: ${msg}`, status: 'failed', actions: [] }] }));
    }
  } finally {
    patchSession(sid, (x) => ({ ...x, busy: false, thinking: null, messages: x.messages.map((m) => (m.streaming ? { ...m, streaming: false, status: 'interrupted' } : m)) }));
    if (abort === ctrl) abort = null;
  }
  if (closed) {
    const reason = (closed as { reason?: string }).reason;
    // Let the closing line be read before leaving.
    await sleep(2500);
    if (get().activeSessionId === sid) endSession(reason, reason === 'user_done' || reason === 'back_to_lesson');
  }
}

// ---------------------------------------------------------------- quiz

export function setQuiz(sceneId: string, patch: Partial<QuizState>) {
  set((s) => ({ quiz: { ...s.quiz, [sceneId]: { ...(s.quiz[sceneId] ?? { phase: 'cover', answers: {}, results: [] }), ...patch } } }));
}

export async function gradeQuiz(scene: Scene) {
  if (scene.content.type !== 'quiz') return;
  const qs: QuizQuestion[] = scene.content.questions;
  const state = get().quiz[scene.id];
  if (!state) return;
  setQuiz(scene.id, { phase: 'grading' });
  const results = await Promise.all(
    qs.map(async (q) => {
      const pts = q.points ?? 1;
      const ans = state.answers[q.id];
      if (q.type === 'short_answer') {
        try {
          const r = await fetch('/api/quiz-grade', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q.question, userAnswer: String(ans ?? ''), points: pts, commentPrompt: q.commentPrompt, language: 'en' }) });
          const j = await r.json();
          const earned = Math.max(0, Math.min(pts, Number(j.score) || 0));
          return { questionId: q.id, earned, status: (earned >= pts * 0.8 ? 'correct' : earned > 0 ? 'partial' : 'incorrect') as QuizState['results'][number]['status'], aiComment: j.comment };
        } catch {
          return { questionId: q.id, earned: Math.round(pts / 2), status: 'partial' as const, aiComment: 'Grading failed; half credit given.' };
        }
      }
      const picked = new Set(Array.isArray(ans) ? ans : ans ? [ans] : []);
      const correct = new Set(q.answer ?? []);
      const ok = picked.size === correct.size && [...picked].every((v) => correct.has(v));
      return { questionId: q.id, earned: ok ? pts : 0, status: (ok ? 'correct' : 'incorrect') as 'correct' | 'incorrect' };
    }),
  );
  setQuiz(scene.id, { phase: 'report', results });
}

// ---------------------------------------------------------------- misc

export function cycleSpeed() {
  const i = SPEEDS.indexOf(get().speed as (typeof SPEEDS)[number]);
  set({ speed: SPEEDS[(i + 1) % SPEEDS.length] });
}

export function toggleBoard() {
  set((s) => ({ board: { ...s.board, open: !s.board.open } }));
}

export function clearBoard() {
  void applyBoard({ id: 'manual', type: 'wb_clear' } as Action);
}

export function loadStage(stage: Stage) {
  const prev = get().stage;
  if (prev && prev.id === stage.id) {
    set({ stage });
    return;
  }
  token++;
  set({ stage, sceneIndex: 0, actionIndex: 0, speechIndex: -1, mode: 'idle', sessions: [], activeSessionId: null, quiz: {}, courseEnd: false, sceneDone: false, resume: null });
  if (stage.scenes.length) goToScene(0);
}

export const ui = {
  set,
  get,
};
