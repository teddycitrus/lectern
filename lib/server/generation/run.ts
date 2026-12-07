import 'server-only';
import { nanoid } from 'nanoid';
import { loadStage, saveStage, updateStage } from '../storage';
import { makeLogger } from '../logger';
import { DEFAULT_AGENT_IDS } from '../../agents';
import {
  generateActions,
  generateAgentProfiles,
  generateInteractiveContent,
  generateOutline,
  generateQuizContent,
  generateSlideContent,
  presetAgents,
  type OutlineResult,
} from './steps';
import type { Agent, Scene, SceneContent, SceneOutline, Stage } from '../../types';

const log = makeLogger('run');

export interface RunInput {
  requirement: string;
  pdfText?: string;
  interactiveMode?: boolean;
  agents: { mode: 'auto' } | { mode: 'preset'; agentIds: string[] };
  userProfile?: { nickname?: string; bio?: string };
  materials?: { name: string; pages?: number }[];
}

export interface ExtendInput {
  stageId: string;
  pdfText: string;
  focus?: string;
  interactiveMode?: boolean;
  materials?: { name: string; pages?: number }[];
  userProfile?: { nickname?: string; bio?: string };
}

type RunEventBody =
  | { type: 'state'; state: 'outlining' | 'generating' | 'completed' | 'failed' }
  | { type: 'step_started' | 'step_completed'; step: string }
  | { type: 'step_retry'; step: string; attempt: number; maxAttempts: number; reason: string }
  | { type: 'step_failed'; step: string; error: string; continuing?: boolean }
  | { type: 'outline_course_title'; data: string }
  | { type: 'outline_ready'; outline: SceneOutline[] }
  | { type: 'agents'; agents: Agent[] }
  | { type: 'course_created'; stageId: string }
  | { type: 'scene_ready'; index: number; sceneId: string }
  | { type: 'completed'; stageId: string }
  | { type: 'error'; error: string };

/** Every event carries its server time so clients can estimate time left. */
export type RunEvent = RunEventBody & { t: number };

interface Run {
  id: string;
  stageId: string;
  events: RunEvent[];
  listeners: Set<(e: RunEvent) => void>;
  done: boolean;
}

// Survives Next.js dev hot reloads.
const g = globalThis as unknown as { __lecternRuns?: Map<string, Run> };
const runs = (g.__lecternRuns ??= new Map());

export function getRun(id: string): Run | undefined {
  return runs.get(id);
}

function emit(run: Run, body: RunEventBody) {
  const e = { ...body, t: Date.now() } as RunEvent;
  run.events.push(e);
  for (const l of run.listeners) l(e);
}

export function isRunLive(id: string | undefined): boolean {
  return !!id && !!runs.get(id) && !runs.get(id)!.done;
}

// Retry policy from OpenMAIC: 2 retries for the first scene, 5 for later scenes,
// exponential backoff 1 s base, 16 s cap, up to 20% jitter.
async function withRetry<T>(run: Run, step: string, maxRetries: number, fn: () => Promise<T>): Promise<T> {
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const fatal = /^LLM 4(0[0-4]|22)/.test(msg) || /No LLM configured/.test(msg);
      if (fatal || attempt >= maxRetries) throw e;
      attempt++;
      emit(run, { type: 'step_retry', step, attempt, maxAttempts: maxRetries + 1, reason: msg.slice(0, 200) });
      const delay = Math.min(16000, 1000 * 2 ** (attempt - 1));
      await new Promise((r) => setTimeout(r, delay + Math.random() * delay * 0.2));
    }
  }
}

async function step<T>(run: Run, name: string, maxRetries: number, fn: () => Promise<T>): Promise<T> {
  emit(run, { type: 'step_started', step: name });
  const out = await withRetry(run, name, maxRetries, fn);
  emit(run, { type: 'step_completed', step: name });
  return out;
}

async function buildContent(outline: SceneOutline, directive: string, agents: Agent[]): Promise<SceneContent> {
  if (outline.type === 'quiz') return { type: 'quiz', questions: await generateQuizContent(outline, directive) };
  if (outline.type === 'interactive') {
    const c = await generateInteractiveContent(outline, directive);
    return { type: 'interactive', html: c.html, widgetType: c.widgetType, widgetConfig: c.widgetConfig };
  }
  return { type: 'slide', canvas: await generateSlideContent(outline, directive, agents) };
}

export function startRun(input: RunInput): Run {
  return launch(nanoid(12), (run) => execute(run, input));
}

/** Adds scenes built from new materials to the end of an existing room. */
export function startExtendRun(input: ExtendInput): Run {
  return launch(input.stageId, (run) => extend(run, input));
}

function launch(stageId: string, body: (run: Run) => Promise<void>): Run {
  const run: Run = { id: nanoid(10), stageId, events: [], listeners: new Set(), done: false };
  runs.set(run.id, run);
  void body(run).catch((e) => {
    const msg = e instanceof Error ? e.message : String(e);
    log.error(msg);
    emit(run, { type: 'error', error: msg });
    emit(run, { type: 'state', state: 'failed' });
    void updateStage(run.stageId, (s) => {
      s.status = s.scenes.length ? 'ready' : 'failed';
      s.error = msg;
      s.buildRunId = undefined;
      const built = new Set(s.scenes.map((x) => x.outlineId));
      s.outlines = s.outlines.filter((x) => built.has(x.id));
    });
  }).finally(() => {
    run.done = true;
    // Keep finished runs around briefly for late subscribers.
    setTimeout(() => runs.delete(run.id), 10 * 60_000);
  });
  return run;
}

async function execute(run: Run, input: RunInput) {
  emit(run, { type: 'state', state: 'outlining' });
  const outline: OutlineResult = await step(run, 'outline', 2, () =>
    generateOutline({ requirement: input.requirement, pdfText: input.pdfText, interactiveMode: input.interactiveMode, userProfile: input.userProfile }),
  );
  emit(run, { type: 'outline_course_title', data: outline.courseTitle });
  emit(run, { type: 'outline_ready', outline: outline.outlines });

  emit(run, { type: 'state', state: 'generating' });
  let agents: Agent[];
  if (input.agents.mode === 'preset') {
    agents = presetAgents(input.agents.agentIds);
  } else {
    try {
      agents = await step(run, 'agents', 1, () =>
        generateAgentProfiles({ courseName: outline.courseTitle, outlines: outline.outlines, languageDirective: outline.languageDirective }),
      );
    } catch (e) {
      emit(run, { type: 'step_failed', step: 'agents', error: String(e), continuing: true });
      agents = presetAgents(DEFAULT_AGENT_IDS);
    }
  }
  emit(run, { type: 'agents', agents });

  const stage: Stage = {
    id: run.stageId,
    name: outline.courseTitle,
    requirement: input.requirement,
    languageDirective: outline.languageDirective,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    agents,
    outlines: outline.outlines,
    scenes: [],
    status: 'generating',
    interactiveMode: input.interactiveMode,
    buildRunId: run.id,
    materials: input.materials?.map((m) => ({ ...m, addedAt: Date.now() })),
  };
  await saveStage(stage);
  await buildScenes(run, stage, outline.outlines, { startOrder: 0, previousSpeeches: [], userProfile: input.userProfile });
}

async function extend(run: Run, input: ExtendInput) {
  const base = await loadStage(input.stageId);
  if (!base) throw new Error('Room not found');
  if (base.status === 'generating') throw new Error('This room is still building');
  await updateStage(base.id, (s) => {
    s.status = 'generating';
    s.buildRunId = run.id;
    s.error = undefined;
  });
  emit(run, { type: 'state', state: 'outlining' });
  emit(run, { type: 'agents', agents: base.agents });
  const covered = base.outlines.map((o, i) => `${i + 1}. ${o.title}`).join('\n');
  const requirement = [
    base.requirement,
    input.focus?.trim() ? `Focus for this addition: ${input.focus.trim()}` : '',
    `This adds new scenes to the end of an existing course called "${base.name}". It already covers:\n${covered}\n\nPlan only new scenes for material in the new source documents that the existing scenes do not cover. Do not repeat an introduction or the existing topics. Keep it focused: usually 3 to 8 scenes, ending with a short quiz.`,
  ]
    .filter(Boolean)
    .join('\n\n');
  const outline: OutlineResult = await step(run, 'outline', 2, () =>
    generateOutline({ requirement, pdfText: input.pdfText, interactiveMode: input.interactiveMode, userProfile: input.userProfile }),
  );
  emit(run, { type: 'outline_ready', outline: outline.outlines });
  emit(run, { type: 'state', state: 'generating' });
  const stage = await updateStage(base.id, (s) => {
    s.outlines.push(...outline.outlines);
    s.materials = [...(s.materials ?? []), ...(input.materials ?? []).map((m) => ({ ...m, addedAt: Date.now() }))];
  });
  if (!stage) throw new Error('Room not found');
  const last = stage.scenes[stage.scenes.length - 1];
  const previousSpeeches = last ? last.actions.filter((a) => a.type === 'speech').map((a) => (a as { text: string }).text) : [];
  await buildScenes(run, stage, outline.outlines, { startOrder: stage.scenes.length, previousSpeeches, userProfile: input.userProfile, languageDirective: stage.languageDirective });
}

/**
 * Builds and appends scenes for the given outlines. Content is prewarmed in
 * parallel; lecture scripts stay strictly ordered because each page continues
 * from the previous page's speech.
 */
async function buildScenes(
  run: Run,
  stage: Stage,
  outlines: SceneOutline[],
  opts: { startOrder: number; previousSpeeches: string[]; userProfile?: RunInput['userProfile']; languageDirective?: string },
) {
  const agents = stage.agents;
  const directive = opts.languageDirective ?? stage.languageDirective;
  const allTitles = [...stage.outlines.map((o) => o.title)];
  const totalPages = allTitles.length;
  const concurrency = Math.max(1, Math.min(10, Number(process.env.PARALLEL_SCENE_CONCURRENCY ?? 3) || 1));
  const contentPromises: (Promise<SceneContent> | undefined)[] = [];
  const startContent = (i: number) => {
    if (i >= outlines.length || contentPromises[i]) return;
    contentPromises[i] = step(run, `scene:${i}:content`, i === 0 ? 2 : 5, () =>
      buildContent(outlines[i], directive, agents),
    );
    contentPromises[i]!.catch(() => {});
  };
  for (let i = 0; i < concurrency; i++) startContent(i);

  const discussionPoints = planDiscussionPoints(outlines, agents);
  let previousSpeeches = opts.previousSpeeches;
  let created = false;
  for (let i = 0; i < outlines.length; i++) {
    startContent(i);
    let content: SceneContent;
    try {
      content = await contentPromises[i]!;
    } catch (e) {
      emit(run, { type: 'step_failed', step: `scene:${i}:content`, error: String(e), continuing: true });
      startContent(i + concurrency);
      continue;
    }
    startContent(i + concurrency);
    const o = outlines[i];
    const actions = await step(run, `scene:${i}:actions`, i === 0 ? 2 : 5, () =>
      generateActions({
        outline: o,
        content,
        agents,
        languageDirective: directive,
        ctx: { pageIndex: opts.startOrder + i + 1, totalPages, allTitles, previousSpeeches },
        discussionPoint: discussionPoints.has(i),
        userProfile: opts.userProfile?.nickname ? `Student: ${opts.userProfile.nickname}${opts.userProfile.bio ? `. ${opts.userProfile.bio}` : ''}` : '',
      }),
    );
    previousSpeeches = actions.filter((a) => a.type === 'speech').map((a) => (a as { text: string }).text);
    const scene: Scene = { id: `scene_${nanoid(8)}`, outlineId: o.id, type: o.type, title: o.title, order: opts.startOrder + i + 1, content, actions };
    await updateStage(stage.id, (s) => {
      s.scenes.push(scene);
      s.scenes.sort((a, b) => a.order - b.order);
    });
    if (!created) {
      created = true;
      emit(run, { type: 'course_created', stageId: stage.id });
    }
    emit(run, { type: 'scene_ready', index: i, sceneId: scene.id });
  }

  const final = await updateStage(stage.id, (s) => {
    s.status = s.scenes.length ? 'ready' : 'failed';
    s.buildRunId = undefined;
    // Drop outlines whose scenes failed so the room never shows them as queued.
    const built = new Set(s.scenes.map((x) => x.outlineId));
    s.outlines = s.outlines.filter((x) => built.has(x.id));
  });
  if (!final?.scenes.length) throw new Error('No scenes could be generated');
  emit(run, { type: 'state', state: 'completed' });
  emit(run, { type: 'completed', stageId: stage.id });
}

/**
 * OpenMAIC leaves discussions to the model ("at most 1-2"), which often yields
 * none. Lectern plans one student question per ~5 slides (max 2) on slide pages
 * past the intro, so classmates reliably ask something.
 */
export function planDiscussionPoints(outlines: SceneOutline[], agents: Agent[]): Set<number> {
  const out = new Set<number>();
  if (!agents.some((a) => a.role === 'student')) return out;
  const slides = outlines.map((o, i) => ({ o, i })).filter(({ o, i }) => o.type === 'slide' && i > 0);
  if (!slides.length) return out;
  const n = Math.min(2, Math.max(1, Math.round(slides.length / 5)));
  for (let k = 1; k <= n; k++) out.add(slides[Math.min(slides.length - 1, Math.floor((slides.length * k) / (n + 1)))].i);
  return out;
}

export async function stageExists(id: string) {
  return !!(await loadStage(id));
}
