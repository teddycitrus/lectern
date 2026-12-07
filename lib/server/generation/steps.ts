import 'server-only';
import { Script } from 'node:vm';
import katex from 'katex';
import { nanoid } from 'nanoid';
import { jsonrepair } from 'jsonrepair';
import { parse as parsePartialJson, Allow } from 'partial-json';
import { buildPrompt } from '../../prompts/loader';
import { callLLM } from '../llm';
import { parseJsonResponse } from '../json-repair';
import { makeLogger } from '../logger';
import { AGENT_COLOR_PALETTE, AVATARS, BUILT_IN_AGENTS } from '../../agents';
import { extractHtml, extractWidgetConfig, extractInteractiveElements } from './widget-utils';
import {
  formatAdditionalWidgetRequirements,
  formatWidgetVariables,
  resolveWidgetDesignIdea,
} from './widget-outline-format';
import type {
  Action,
  Agent,
  QuizQuestion,
  SceneContent,
  SceneOutline,
  Slide,
  SlideElement,
  WidgetType,
} from '../../types';
import { CANVAS_H, CANVAS_W } from '../../types';

const log = makeLogger('generation');

/** Hard caps carried over from OpenMAIC. */
export const MAX_PDF_CONTENT_CHARS = 50_000;
const MAX_OUTLINE_SCENES = 100;
export const DEFAULT_LANGUAGE_DIRECTIVE = 'Teach in the language that matches the user requirement.';

export class InvalidModelOutput extends Error {}

async function ai(system: string, user: string, opts: { fast?: boolean; json?: boolean } = {}) {
  return callLLM({ system, messages: [{ role: 'user', content: user }], ...opts });
}

// ---------------------------------------------------------------- outline

export interface OutlineResult {
  languageDirective: string;
  courseTitle: string;
  outlines: SceneOutline[];
}

export async function generateOutline(input: {
  requirement: string;
  pdfText?: string;
  interactiveMode?: boolean;
  userProfile?: { nickname?: string; bio?: string };
}): Promise<OutlineResult> {
  const { requirement, pdfText, interactiveMode, userProfile } = input;
  const userProfileText =
    userProfile?.nickname || userProfile?.bio
      ? `## Student Profile\n\nStudent: ${userProfile.nickname || 'Unknown'}${userProfile.bio ? ` — ${userProfile.bio}` : ''}\n\nConsider this student's background when designing the course. Adapt difficulty, examples, and teaching approach accordingly.\n\n---`
      : '';
  const prompts = buildPrompt(interactiveMode ? 'interactive-outlines' : 'requirements-to-outlines', {
    requirement,
    pdfContent: pdfText ? pdfText.substring(0, MAX_PDF_CONTENT_CHARS) : 'None',
    availableImages: 'No images available',
    userProfile: userProfileText,
    hasSourceImages: false,
    imageEnabled: false,
    videoEnabled: false,
    mediaEnabled: false,
    videoAspectRatios: '"16:9", "4:3", "1:1", "9:16"',
    researchContext: 'None',
    teacherContext: '',
  });
  const raw = await ai(prompts.system, prompts.user, { json: true });
  const parsed = parseJsonResponse<unknown>(raw, { logger: log });
  if (!parsed) throw new InvalidModelOutput('Outline was not valid JSON');

  let directive = DEFAULT_LANGUAGE_DIRECTIVE;
  let title = '';
  let list: unknown[];
  if (Array.isArray(parsed)) list = parsed;
  else {
    const obj = parsed as Record<string, unknown>;
    list = Array.isArray(obj.outlines) ? obj.outlines : [];
    if (typeof obj.languageDirective === 'string' && obj.languageDirective.trim())
      directive = obj.languageDirective.trim();
    if (typeof obj.courseTitle === 'string') title = obj.courseTitle.trim().slice(0, 120);
  }
  const outlines = normalizeOutlines(list);
  if (outlines.length === 0) throw new InvalidModelOutput('Outline had no scenes');
  return { languageDirective: directive, courseTitle: title || requirement.slice(0, 30), outlines };
}

const QUESTION_TYPES = new Set(['single', 'multiple', 'short_answer']);

export function normalizeOutlines(list: unknown[]): SceneOutline[] {
  const seen = new Set<string>();
  const out: SceneOutline[] = [];
  for (const item of list.slice(0, MAX_OUTLINE_SCENES)) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    let type = String(o.type || 'slide') as SceneOutline['type'] | 'pbl' | 'procedural-skill';
    const outline: SceneOutline = {
      id: typeof o.id === 'string' && o.id && !seen.has(o.id) ? o.id : `scene_${nanoid(6)}`,
      type: 'slide',
      title: String(o.title || 'Untitled'),
      description: String(o.description || ''),
      keyPoints: Array.isArray(o.keyPoints) ? o.keyPoints.map(String) : [],
      teachingObjective: typeof o.teachingObjective === 'string' ? o.teachingObjective : undefined,
      estimatedDuration: typeof o.estimatedDuration === 'number' ? o.estimatedDuration : undefined,
      order: out.length + 1,
      languageNote: typeof o.languageNote === 'string' ? o.languageNote : undefined,
    };
    seen.add(outline.id);

    // PBL and procedural skills are out of scope; follow OpenMAIC's own fallbacks.
    if (type === 'procedural-skill') {
      type = 'interactive';
      o.widgetType = 'diagram';
      o.widgetOutline = { diagramType: 'flowchart' };
      outline.description += ' Present this as a process or structure diagram.';
    }
    if (type === 'pbl') type = 'slide';

    if (type === 'quiz') {
      const qc = (o.quizConfig ?? {}) as Record<string, unknown>;
      const count = Number(qc.questionCount);
      const types = (Array.isArray(qc.questionTypes) ? qc.questionTypes : ['single'])
        .map((t) => (t === 'text' ? 'short_answer' : String(t)))
        .filter((t) => QUESTION_TYPES.has(t)) as SceneOutline['quizConfig'] extends infer C
        ? C extends { questionTypes: infer T }
          ? T
          : never
        : never;
      outline.type = 'quiz';
      outline.quizConfig = {
        questionCount: Number.isInteger(count) && count > 0 && count <= 100 ? count : 3,
        difficulty: typeof qc.difficulty === 'string' ? qc.difficulty : 'medium',
        questionTypes: types.length ? types : ['single'],
      };
    } else if (type === 'interactive') {
      const wt = o.widgetType as string | undefined;
      const valid = ['simulation', 'diagram', 'code', 'game', 'visualization3d'];
      if (wt && valid.includes(wt) && o.widgetOutline && typeof o.widgetOutline === 'object') {
        outline.type = 'interactive';
        outline.widgetType = wt as WidgetType;
        outline.widgetOutline = o.widgetOutline as Record<string, unknown>;
        if (o.interactiveConfig && typeof o.interactiveConfig === 'object')
          outline.interactiveConfig = o.interactiveConfig as SceneOutline['interactiveConfig'];
      } else if (o.interactiveConfig && typeof o.interactiveConfig === 'object') {
        outline.type = 'interactive';
        outline.interactiveConfig = o.interactiveConfig as SceneOutline['interactiveConfig'];
        outline.widgetType = 'simulation';
        outline.widgetOutline = { concept: outline.interactiveConfig?.conceptName || outline.title };
      }
    }
    out.push(outline);
  }
  return out;
}

// ---------------------------------------------------------------- agents

export async function generateAgentProfiles(input: {
  courseName: string;
  outlines: SceneOutline[];
  languageDirective: string;
}): Promise<Agent[]> {
  const sceneSummary = input.outlines
    .map((s, i) => `${i + 1}. ${s.title}${s.description ? ` — ${s.description}` : ''}`)
    .join('\n');
  const system =
    'You are an expert instructional designer. Generate agent profiles for a multi-agent classroom simulation. Decide the appropriate number of agents (typically 3-5) based on the course content and complexity. Return ONLY valid JSON, no markdown or explanation.';
  const user = `Generate agent profiles for the following course:

Course name: ${input.courseName}

Scene outlines:
${sceneSummary}

Requirements:
- Decide the appropriate number of agents based on the course content (typically 3-5)
- Exactly 1 agent must have role "teacher", the rest can be "assistant" or "student"
- Priority values: teacher=10 (highest), assistant=7, student=4-6
- Each agent needs: name, role, persona (2-3 sentences describing personality and teaching/learning style)
- Language directive for this course: ${input.languageDirective}
  Agent names and personas must follow this language directive.
- Each agent must be assigned one avatar from this list: ${JSON.stringify(AVATARS.map((a) => ({ path: a.path, description: a.desc })))}
  - Pick an avatar that visually matches the agent's personality and role
  - Try to use different avatars for each agent
  - Use the "path" value as the avatar field in the output
- Each agent must be assigned one color from this list: ${JSON.stringify(AGENT_COLOR_PALETTE)}
  - Each agent must have a different color

Return a JSON object with this exact structure:
{
  "agents": [
    {
      "name": "string",
      "role": "teacher" | "assistant" | "student",
      "persona": "string (2-3 sentences)",
      "avatar": "string (from available list)",
      "color": "string (hex color from palette)",
      "priority": number (10 for teacher, 7 for assistant, 4-6 for student)
    }
  ]
}`;
  const raw = await ai(system, user, { fast: true, json: true });
  const parsed = parseJsonResponse<{ agents?: unknown[] }>(raw, { logger: log });
  const list = Array.isArray(parsed?.agents) ? parsed!.agents : [];
  const agents: Agent[] = list
    .filter((a): a is Record<string, unknown> => !!a && typeof a === 'object')
    .map((a, i) => ({
      id: `gen-${i + 1}-${nanoid(4)}`,
      name: String(a.name || `Agent ${i + 1}`),
      role: (['teacher', 'assistant', 'student'].includes(String(a.role)) ? a.role : 'student') as Agent['role'],
      persona: String(a.persona || ''),
      avatar: AVATARS.some((v) => v.path === a.avatar) ? String(a.avatar) : AVATARS[i % AVATARS.length].path,
      color: typeof a.color === 'string' && /^#[0-9a-f]{6}$/i.test(a.color) ? a.color : AGENT_COLOR_PALETTE[i % AGENT_COLOR_PALETTE.length],
      priority: typeof a.priority === 'number' ? a.priority : a.role === 'teacher' ? 10 : 5,
    }));
  if (agents.length < 2 || agents.filter((a) => a.role === 'teacher').length !== 1) {
    throw new InvalidModelOutput('Agent profiles need at least 2 agents and exactly 1 teacher');
  }
  return agents;
}

export function presetAgents(ids: string[]): Agent[] {
  const picked = BUILT_IN_AGENTS.filter((a) => ids.includes(a.id));
  if (!picked.some((a) => a.role === 'teacher')) picked.unshift(BUILT_IN_AGENTS[0]);
  return picked;
}

// ---------------------------------------------------------------- formatters

export interface SceneContext {
  pageIndex: number; // 1-based
  totalPages: number;
  allTitles: string[];
  previousSpeeches: string[];
}

export function buildCourseContext(ctx: SceneContext): string {
  const lines: string[] = ['Course Outline:'];
  ctx.allTitles.forEach((t, i) => lines.push(`  ${i + 1}. ${t}${i === ctx.pageIndex - 1 ? ' ← current' : ''}`));
  lines.push('');
  lines.push(
    'IMPORTANT: All pages belong to the SAME class session. Do NOT greet again after the first page. When referencing content from earlier pages, say "we just covered" or "as mentioned on page N" — NEVER say "last class" or "previous session" because there is no previous session.',
  );
  lines.push('');
  if (ctx.pageIndex === 1) {
    lines.push('Position: This is the FIRST page. Open with a greeting and course introduction.');
  } else if (ctx.pageIndex === ctx.totalPages) {
    lines.push('Position: This is the LAST page. Conclude the course with a summary and closing.');
    lines.push('Transition: Continue naturally from the previous page. Do NOT greet or re-introduce.');
  } else {
    lines.push(`Position: Page ${ctx.pageIndex} of ${ctx.totalPages} (middle of the course).`);
    lines.push('Transition: Continue naturally from the previous page. Do NOT greet or re-introduce.');
  }
  if (ctx.previousSpeeches.length > 0) {
    lines.push('');
    lines.push('Previous page speech (for transition reference):');
    lines.push(`  "...${ctx.previousSpeeches[ctx.previousSpeeches.length - 1].slice(-150)}"`);
  }
  return lines.join('\n');
}

export function formatAgentsForPrompt(agents: Agent[]): string {
  if (agents.length === 0) return '';
  return ['Classroom Agents:', ...agents.map((a) => `- id: "${a.id}", name: "${a.name}", role: ${a.role}${a.persona ? ` — ${a.persona}` : ''}`)].join('\n');
}

function formatTeacherPersona(agents: Agent[]): string {
  const t = agents.find((a) => a.role === 'teacher');
  if (!t?.persona) return '';
  return `Teacher Persona:\nName: ${t.name}\n${t.persona}\n\nAdapt the content style and tone to match this teacher's personality. IMPORTANT: The teacher's name and identity must NOT appear on the slides — no "Teacher ${t.name}'s tips", no "Teacher's message", etc. Slides should read as neutral, professional visual aids.`;
}

function languageText(directive: string, note?: string) {
  return note ? `${directive}\n\nAdditional language note for this scene: ${note}` : directive;
}

const numbered = (pts: string[]) => pts.map((p, i) => `${i + 1}. ${p}`).join('\n');

// ---------------------------------------------------------------- slide content

const DEFAULT_THEME = {
  backgroundColor: '#ffffff',
  themeColors: ['#5b9bd5', '#ed7d31', '#a5a5a5', '#ffc000', '#4472c4'],
  fontColor: '#333333',
  fontName: 'Inter',
};

function stripNulls(el: unknown): unknown {
  if (Array.isArray(el) || typeof el !== 'object' || el === null) return el;
  return Object.fromEntries(
    Object.entries(el)
      .filter(([, v]) => v !== null)
      .map(([k, v]) => [k, stripNulls(v)]),
  );
}

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const isPair = (v: unknown): v is [number, number] =>
  Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'number' && Number.isFinite(x));

/** Port of the DSL normalizer: fill defaults, derive geometry, drop what cannot be repaired. */
export function normalizeElement(raw: unknown): SlideElement | null {
  const el = stripNulls(raw) as Record<string, unknown>;
  if (!el || typeof el !== 'object' || typeof el.type !== 'string') return null;
  const base = {
    id: `${el.type}_${nanoid(8)}`,
    left: num(el.left, 60),
    top: num(el.top, 60),
    width: Math.max(1, num(el.width, 200)),
    height: Math.max(1, num(el.height, 60)),
    rotate: num(el.rotate, 0),
  };
  switch (el.type) {
    case 'text':
      if (typeof el.content !== 'string' || !el.content.trim()) return null;
      return { ...base, rotate: 0, type: 'text', content: el.content, defaultFontName: String(el.defaultFontName || ''), defaultColor: String(el.defaultColor || '#333333'), lineHeight: typeof el.lineHeight === 'number' ? el.lineHeight : undefined, opacity: typeof el.opacity === 'number' ? el.opacity : undefined, fill: typeof el.fill === 'string' ? el.fill : undefined } as SlideElement;
    case 'shape': {
      const vb: [number, number] = isPair(el.viewBox) ? el.viewBox : [base.width, base.height];
      const path = typeof el.path === 'string' && el.path.trim() ? el.path : `M0 0 L${vb[0]} 0 L${vb[0]} ${vb[1]} L0 ${vb[1]} Z`;
      if (!/^[\sMmLlHhVvCcSsQqTtAaZz0-9.,eE+-]+$/.test(path)) return null;
      return { ...base, type: 'shape', path, viewBox: vb, fill: String(el.fill || '#5b9bd5'), fixedRatio: !!el.fixedRatio, opacity: typeof el.opacity === 'number' ? el.opacity : undefined, outline: el.outline as never, text: el.text as never } as SlideElement;
    }
    case 'line': {
      const start = isPair(el.start) ? el.start : [0, 0];
      const end = isPair(el.end) ? el.end : [base.width, base.height];
      const pts = Array.isArray(el.points) ? el.points : ['', ''];
      return { id: base.id, left: base.left, top: base.top, width: Math.min(Math.max(1, num(el.width, 2)), 8), type: 'line', start, end, style: (['solid', 'dashed', 'dotted'].includes(String(el.style)) ? el.style : 'solid') as 'solid', color: String(el.color || '#333333'), points: [pts[0] || '', pts[1] || ''] as never, broken: isPair(el.broken) ? el.broken : undefined, broken2: isPair(el.broken2) ? el.broken2 : undefined, curve: isPair(el.curve) ? el.curve : undefined, cubic: Array.isArray(el.cubic) && el.cubic.length === 2 && el.cubic.every(isPair) ? (el.cubic as never) : undefined } as unknown as SlideElement;
    }
    case 'chart': {
      const d = (el.data ?? {}) as Record<string, unknown>;
      if (!Array.isArray(d.series)) return null;
      return { ...base, type: 'chart', chartType: String(el.chartType || 'bar') as never, data: { labels: (d.labels as string[]) ?? [], legends: (d.legends as string[]) ?? [], series: (d.series as number[][]).map((r) => (Array.isArray(r) ? r.map(Number) : [])) }, themeColors: Array.isArray(el.themeColors) && el.themeColors.length ? (el.themeColors as string[]) : DEFAULT_THEME.themeColors, options: el.options as never, textColor: el.textColor as never } as SlideElement;
    }
    case 'latex':
      if (typeof el.latex !== 'string' || !el.latex.trim()) return null;
      try {
        const html = katex.renderToString(el.latex, { throwOnError: false, displayMode: true, output: 'html', strict: 'ignore' });
        return { ...base, type: 'latex', latex: el.latex, html, color: String(el.color || '#000000'), align: (['left', 'center', 'right'].includes(String(el.align)) ? el.align : 'center') as 'center' } as SlideElement;
      } catch {
        return null;
      }
    case 'table': {
      if (!Array.isArray(el.data) || el.data.length === 0) return null;
      const rows = (el.data as unknown[][]).map((row) =>
        (Array.isArray(row) ? row : []).map((c) => {
          const cell = (typeof c === 'object' && c ? c : { text: String(c ?? '') }) as Record<string, unknown>;
          return { id: String(cell.id || nanoid(6)), colspan: num(cell.colspan, 1), rowspan: num(cell.rowspan, 1), text: String(cell.text ?? ''), style: cell.style as never };
        }),
      );
      const cols = Math.max(...rows.map((r) => r.reduce((s, c) => s + c.colspan, 0)));
      const cw = Array.isArray(el.colWidths) && el.colWidths.length === cols ? (el.colWidths as number[]) : Array(cols).fill(1 / cols);
      return { ...base, type: 'table', colWidths: cw, data: rows, outline: (el.outline as never) ?? { width: 1, style: 'solid', color: '#d0d7de' }, theme: el.theme as never, cellMinHeight: num(el.cellMinHeight, 36) } as SlideElement;
    }
    case 'code': {
      const lines = Array.isArray(el.lines)
        ? (el.lines as unknown[]).map((l) => ({ id: nanoid(6), content: typeof l === 'string' ? l : String((l as { content?: string })?.content ?? '') }))
        : typeof el.code === 'string'
          ? el.code.split('\n').map((content) => ({ id: nanoid(6), content }))
          : [];
      if (!lines.length) return null;
      return { ...base, type: 'code', language: String(el.language || 'python'), lines, fileName: el.fileName as never, fontSize: num(el.fontSize, 14) } as SlideElement;
    }
    default:
      // image/video/audio need media providers; this build has none.
      return null;
  }
}

export async function generateSlideContent(outline: SceneOutline, languageDirective: string, agents: Agent[]): Promise<Slide> {
  const prompts = buildPrompt('slide-content', {
    title: outline.title,
    description: outline.description,
    keyPoints: numbered(outline.keyPoints),
    design: '',
    elements: '(auto-generated from key points)',
    assignedImages: 'No images available. Do not insert any image element.',
    teacherContext: formatTeacherPersona(agents),
    languageDirective: languageText(languageDirective, outline.languageNote),
    canvas_width: CANVAS_W,
    canvas_height: CANVAS_H,
    imageElementEnabled: false,
    mediaElementEnabled: false,
    generatedImageEnabled: false,
    generatedVideoEnabled: false,
  });
  const raw = await ai(prompts.system, prompts.user, { json: true });
  const data = parseJsonResponse<{ background?: Slide['background']; elements?: unknown[] }>(raw, { logger: log });
  if (!data || !Array.isArray(data.elements)) throw new InvalidModelOutput('Slide content was not valid JSON');
  const elements = data.elements.map(normalizeElement).filter((e): e is SlideElement => !!e);
  if (elements.length === 0) throw new InvalidModelOutput('Slide had no usable elements');
  const bg = data.background && (data.background.type === 'solid' || data.background.type === 'gradient') ? data.background : { type: 'solid' as const, color: '#ffffff' };
  return {
    id: `slide_${nanoid(8)}`,
    viewportSize: CANVAS_W,
    viewportRatio: CANVAS_H / CANVAS_W,
    theme: DEFAULT_THEME,
    elements,
    background: bg,
    remark: outline.description,
  };
}

// ---------------------------------------------------------------- quiz content

const QUIZ_OPTION_VALUE = /^[A-Z]$/;

export function normalizeQuizOptions(options: unknown): { value: string; label: string }[] | undefined {
  if (!Array.isArray(options)) return undefined;
  return options.map((opt, index) => {
    const letter = String.fromCharCode(65 + index);
    if (typeof opt === 'string') return { value: letter, label: opt };
    if (opt && typeof opt === 'object') {
      const o = opt as Record<string, unknown>;
      return { value: typeof o.value === 'string' ? o.value : letter, label: typeof o.label === 'string' ? o.label : String(o.value || o.text || letter) };
    }
    return { value: letter, label: String(opt) };
  });
}

export function normalizeQuizAnswer(q: Record<string, unknown>, options?: { value: string; label: string }[]): string[] | undefined {
  const raw = q.answer ?? q.correctAnswer ?? q.correct_answer;
  if (!raw) return undefined;
  const answers = (Array.isArray(raw) ? raw : [raw]).map(String);
  if (!options?.length) return answers;
  return answers.map((a) => {
    const c = new Set<string>();
    options.filter((o) => o.value === a || o.label === a).forEach((o) => c.add(o.value));
    return c.size === 1 ? [...c][0] : a;
  });
}

export function findQuizOptionsContractFailure(questions: QuizQuestion[]): string | null {
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (q.type === 'short_answer') continue;
    if (!q.options?.length) return `question ${i + 1}: choice question has no options`;
    const values = new Set<string>();
    for (const o of q.options) {
      if (!QUIZ_OPTION_VALUE.test(o.value)) return `question ${i + 1}: option value ${JSON.stringify(o.value)} is not a single letter A-Z`;
      if (values.has(o.value)) return `question ${i + 1}: repeats value ${o.value}`;
      values.add(o.value);
    }
    if (!q.answer?.length) return `question ${i + 1}: answer key does not reference an option value`;
    for (const a of q.answer) if (!values.has(a)) return `question ${i + 1}: answer ${JSON.stringify(a)} does not match an option value`;
  }
  return null;
}

export async function generateQuizContent(outline: SceneOutline, languageDirective: string): Promise<QuizQuestion[]> {
  const qc = outline.quizConfig ?? { questionCount: 3, difficulty: 'medium', questionTypes: ['single'] };
  const prompts = buildPrompt('quiz-content', {
    title: outline.title,
    description: outline.description,
    keyPoints: numbered(outline.keyPoints),
    questionCount: qc.questionCount,
    difficulty: qc.difficulty,
    questionTypes: qc.questionTypes.join(', '),
    languageDirective: languageText(languageDirective, outline.languageNote),
  });
  const raw = await ai(prompts.system, prompts.user);
  const list = parseJsonResponse<unknown>(raw, { logger: log });
  const arr = Array.isArray(list) ? list : Array.isArray((list as { questions?: unknown[] })?.questions) ? (list as { questions: unknown[] }).questions : null;
  if (!arr) throw new InvalidModelOutput('Quiz was not a JSON array');
  const questions: QuizQuestion[] = (arr as Record<string, unknown>[]).map((q) => {
    const type = (q.type === 'text' ? 'short_answer' : q.type) as QuizQuestion['type'];
    const isText = type === 'short_answer';
    const options = isText ? undefined : normalizeQuizOptions(q.options);
    return {
      id: typeof q.id === 'string' && q.id ? q.id : `q_${nanoid(8)}`,
      type: QUESTION_TYPES.has(type) ? type : 'single',
      question: String(q.question || ''),
      options,
      answer: isText ? undefined : normalizeQuizAnswer(q, options),
      analysis: typeof q.analysis === 'string' ? q.analysis : undefined,
      commentPrompt: typeof q.commentPrompt === 'string' ? q.commentPrompt : undefined,
      hasAnswer: !isText,
      points: typeof q.points === 'number' && q.points > 0 ? q.points : 1,
    };
  });
  const failure = findQuizOptionsContractFailure(questions);
  if (failure) throw new InvalidModelOutput(`Quiz option contract failed: ${failure}`);
  return questions;
}

// ---------------------------------------------------------------- interactive content

const CJK = /[぀-ヿ㐀-䶿一-鿿가-힯]+/;
const CJK_COURSE = /chinese|mandarin|cantonese|japanese|korean|[぀-ヿ㐀-䶿一-鿿가-힯]/i;

/**
 * The widget templates came from a Chinese project, and models sometimes copy their
 * Chinese button labels into courses in other languages. Returns the first CJK run
 * found in a course whose language directive is not Chinese, Japanese or Korean.
 */
export function findStrayCjk(html: string, languageDirective: string): string | null {
  if (CJK_COURSE.test(languageDirective)) return null;
  const m = html.match(CJK);
  return m ? m[0].slice(0, 20) : null;
}

/** Compile (never run) every classic inline script; a syntax error means an inert widget. */
export function findScriptSyntaxFailure(html: string): string | null {
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(html))) {
    i++;
    const attrs = m[1];
    if (/\bsrc\s*=/.test(attrs)) continue;
    const t = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs)?.[1]?.toLowerCase();
    if (t && t !== 'text/javascript' && t !== 'application/javascript') continue; // module, json, importmap
    try {
      new Script(m[2], { filename: `inline-${i}.js` });
    } catch (e) {
      return `script #${i}: ${(e as Error).message}`;
    }
  }
  return null;
}

const KATEX_MARK = 'data-lectern-katex';

/** Convert $..$ / $$..$$ in text to \( \) / \[ \] and inject KaTeX auto-render when math is present. */
export function postProcessInteractiveHtml(html: string): string {
  let hasMath = false;
  const protectedRe = /(<(script|style|pre|code|textarea|noscript|title)\b[\s\S]*?<\/\2>)|(<[^>]+>)/gi;
  let out = '';
  let last = 0;
  const convert = (text: string) =>
    text
      .replace(/\$\$([\s\S]+?)\$\$/g, (_m, b) => ((hasMath = true), `\\[${b}\\]`))
      .replace(/(^|[^\\$])\$([^$\n]+?)\$/g, (_m, pre, b) => ((hasMath = true), `${pre}\\(${b}\\)`));
  let m: RegExpExecArray | null;
  while ((m = protectedRe.exec(html))) {
    out += convert(html.slice(last, m.index)) + m[0];
    last = m.index + m[0].length;
  }
  out += convert(html.slice(last));
  if (!hasMath && !/\\\(|\\\[/.test(out)) return out;
  const cdn = 'https://cdn.jsdelivr.net/npm/katex@0.16.38/dist';
  const inject = `<link ${KATEX_MARK}="1" rel="stylesheet" href="${cdn}/katex.min.css"><script ${KATEX_MARK}="1" defer src="${cdn}/katex.min.js"></script><script ${KATEX_MARK}="1" defer src="${cdn}/contrib/auto-render.min.js"></script><script ${KATEX_MARK}="1">(function(){var opts={delimiters:[{left:'\\\\[',right:'\\\\]',display:true},{left:'\\\\(',right:'\\\\)',display:false}],throwOnError:false};function run(n){try{window.renderMathInElement&&window.renderMathInElement(n||document.body,opts)}catch(e){}}window.addEventListener('load',function(){run();var t;new MutationObserver(function(){clearTimeout(t);t=setTimeout(function(){run()},50)}).observe(document.body,{childList:true,subtree:true,characterData:true})});})();</script>`;
  return /<head[^>]*>/i.test(out) ? out.replace(/<head[^>]*>/i, (h) => h + inject) : inject + out;
}

export async function generateInteractiveContent(outline: SceneOutline, languageDirective: string) {
  const wt = outline.widgetType ?? 'simulation';
  const wo = (outline.widgetOutline ?? {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const kp = outline.keyPoints.join('\n');
  const lang = languageText(languageDirective, outline.languageNote);
  let id: string;
  let vars: Record<string, unknown>;
  switch (wt) {
    case 'diagram': {
      const nodes = wo.nodes ?? [];
      id = 'diagram-content';
      vars = { title: outline.title, diagramType: wo.diagramType || 'flowchart', description: outline.description, keyPoints: kp, nodeCount: wo.nodeCount ?? nodes.length, prescribedNodes: nodes, hasNodeCount: typeof wo.nodeCount === 'number' && wo.nodeCount > 0, hasPrescribedNodes: nodes.length > 0 };
      break;
    }
    case 'code':
      id = 'code-content';
      vars = { title: outline.title, programmingLanguage: wo.language || 'python', description: outline.description, keyPoints: kp, starterCode: '', testCases: '', hints: '' };
      break;
    case 'game':
      id = 'game-content';
      vars = { title: outline.title, gameType: wo.gameType || 'quiz', description: outline.description, keyPoints: kp, scoring: { correctPoints: 10, speedBonus: 5 } };
      break;
    case 'visualization3d':
      id = 'visualization3d-content';
      vars = { title: outline.title, visualizationType: wo.visualizationType || 'custom', description: outline.description, keyPoints: kp, objects: wo.objects || [], interactions: wo.interactions || [] };
      break;
    default:
      id = 'simulation-content';
      vars = { conceptName: wo.concept || outline.title, conceptOverview: outline.description, keyPoints: kp, variables: formatWidgetVariables(wo.keyVariables), designIdea: resolveWidgetDesignIdea(outline) };
  }
  // Lectern addition: OpenMAIC's widget templates show Chinese UI examples, which leak into
  // other-language courses. State the rule for every visible string explicitly.
  vars.languageDirective = `${lang}
Write every visible UI string (buttons, labels, status text, hints, tooltips) in this language.`;
  vars.additionalRequirements = formatAdditionalWidgetRequirements(outline, wt);
  const prompts = buildPrompt(id, vars);
  const raw = await ai(prompts.system, prompts.user);
  const html = extractHtml(raw);
  if (!html) throw new InvalidModelOutput('Widget response had no HTML document');
  const syntax = findScriptSyntaxFailure(html);
  if (syntax) throw new InvalidModelOutput(`Widget has invalid inline JavaScript (${syntax})`);
  const stray = findStrayCjk(html, lang);
  if (stray) throw new InvalidModelOutput(`Widget contains CJK text in a non-CJK course ("${stray}")`);
  return { html: postProcessInteractiveHtml(html), widgetType: wt, widgetConfig: extractWidgetConfig(html, wt) };
}

// ---------------------------------------------------------------- actions

function stripCodeFences(text: string) {
  return text.replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?\s*```\s*$/i, '');
}

export function parseActions(response: string, sceneType: string, allowed?: string[]): Action[] {
  const cleaned = stripCodeFences(response.replace(/^[\s\S]*<\/(?:think|thinking|reasoning)>/i, '').trim());
  const s = cleaned.indexOf('[');
  const e = cleaned.lastIndexOf(']');
  if (s === -1) return [];
  const json = e > s ? cleaned.slice(s, e + 1) : cleaned.slice(s);
  let items: unknown;
  try {
    items = JSON.parse(json);
  } catch {
    try {
      items = JSON.parse(jsonrepair(json));
    } catch {
      try {
        items = parsePartialJson(json, Allow.ARR | Allow.OBJ | Allow.STR | Allow.NUM | Allow.BOOL | Allow.NULL);
      } catch {
        return [];
      }
    }
  }
  if (!Array.isArray(items)) return [];
  const actions: Action[] = [];
  for (const it of items as Record<string, unknown>[]) {
    if (!it || typeof it !== 'object') continue;
    if (it.type === 'text') {
      const text = String(it.content || '').trim();
      if (text) actions.push({ id: `action_${nanoid(8)}`, type: 'speech', text });
    } else if (it.type === 'action') {
      const name = (it.name || it.tool_name) as string;
      const params = (it.params || it.parameters || {}) as Record<string, unknown>;
      const a = { id: `action_${nanoid(8)}`, type: name, ...params } as unknown as Action;
      if (a.type === 'widget_setState' && a.state == null) a.state = {};
      actions.push(a);
    }
  }
  const d = actions.findIndex((a) => a.type === 'discussion');
  if (d !== -1) actions.splice(d + 1);
  let result = actions;
  if (sceneType !== 'slide') result = result.filter((a) => a.type !== 'spotlight' && a.type !== 'laser');
  if (allowed) result = result.filter((a) => a.type === 'speech' || allowed.includes(a.type));
  return result;
}

const SLIDE_ALLOWED = ['spotlight', 'laser', 'discussion'];
const QUIZ_ALLOWED: string[] = [];
const INTERACTIVE_ALLOWED = ['widget_highlight', 'widget_setState', 'widget_annotation', 'widget_reveal', 'discussion'];

function processActions(actions: Action[], elements: { id: string }[], agents: Agent[]): Action[] {
  const ids = new Set(elements.map((e) => e.id));
  const students = agents.filter((a) => a.role === 'student');
  const nonTeacher = agents.filter((a) => a.role !== 'teacher');
  return actions.map((a) => {
    if ((a.type === 'spotlight' || a.type === 'laser') && !ids.has(a.elementId) && elements.length) a.elementId = elements[0].id;
    if (a.type === 'discussion' && agents.length && !(a.agentId && agents.some((x) => x.id === a.agentId))) {
      const pool = students.length ? students : nonTeacher;
      if (pool.length) a.agentId = pool[Math.floor(Math.random() * pool.length)].id;
    }
    return a;
  });
}

function formatElementsForPrompt(elements: SlideElement[]): string {
  return elements
    .map((el) => {
      let summary: string;
      if (el.type === 'text') {
        const t = el.content.replace(/<[^>]*>/g, '').substring(0, 50);
        summary = `Content summary: "${t}${t.length >= 50 ? '...' : ''}"`;
      } else if (el.type === 'chart') summary = `Chart type: ${el.chartType}`;
      else if (el.type === 'latex') summary = `Formula: ${el.latex.substring(0, 30)}`;
      else if (el.type === 'shape') summary = `Shape: ${el.text?.content ? el.text.content.replace(/<[^>]*>/g, '').slice(0, 30) : 'unknown'}`;
      else summary = `${el.type} element`;
      return `- id: "${el.id}", type: "${el.type}", ${summary}`;
    })
    .join('\n');
}

function formatQuestionsForPrompt(qs: QuizQuestion[]): string {
  return qs
    .map((q, i) => `Q${i + 1} (${q.type}): ${q.question}\n${q.options ? `Options: ${q.options.map((o) => `${o.value}. ${o.label}`).join(', ')}` : ''}`)
    .join('\n\n');
}

function defaultActions(outline: SceneOutline, content: SceneContent): Action[] {
  const speech = (text: string): Action => ({ id: `action_${nanoid(8)}`, type: 'speech', text });
  if (content.type === 'slide') {
    const texts = content.canvas.elements.filter((e) => e.type === 'text');
    const out: Action[] = [];
    if (texts[0]) out.push({ id: `action_${nanoid(8)}`, type: 'spotlight', elementId: texts[0].id });
    out.push(speech(`Let's look at ${outline.title}. ${outline.description}`));
    return out;
  }
  if (content.type === 'quiz') return [speech("Now let's check what you've understood. Take your time with these questions.")];
  return [speech(`Let's explore ${outline.title} hands-on. Try adjusting the controls and watch what changes.`)];
}

export async function generateActions(input: {
  outline: SceneOutline;
  content: SceneContent;
  agents: Agent[];
  ctx: SceneContext;
  languageDirective: string;
  userProfile?: string;
  /** Planned student question point (Lectern addition, see PARITY.md). */
  discussionPoint?: boolean;
}): Promise<Action[]> {
  const { outline, content, agents, ctx } = input;
  const common = {
    title: outline.title,
    keyPoints: numbered(outline.keyPoints),
    description: outline.description,
    courseContext: buildCourseContext(ctx),
    agents: formatAgentsForPrompt(agents),
    languageDirective: languageText(input.languageDirective, outline.languageNote),
  };
  let prompts: { system: string; user: string };
  let allowed: string[];
  if (content.type === 'slide') {
    prompts = buildPrompt('slide-actions', { ...common, elements: formatElementsForPrompt(content.canvas.elements), userProfile: input.userProfile ?? '' });
    allowed = SLIDE_ALLOWED;
  } else if (content.type === 'quiz') {
    prompts = buildPrompt('quiz-actions', { ...common, questions: formatQuestionsForPrompt(content.questions) });
    allowed = QUIZ_ALLOWED;
  } else {
    prompts = buildPrompt('interactive-actions', {
      ...common,
      conceptName: (outline.widgetOutline?.concept as string) || outline.title,
      designIdea: resolveWidgetDesignIdea(outline),
      widgetType: content.widgetType,
      widgetConfig: JSON.stringify(content.widgetConfig ?? {}),
      elementInventory: extractInteractiveElements(content.html) || '(none found)',
    });
    allowed = INTERACTIVE_ALLOWED;
  }
  const student = agents.find((a) => a.role === 'student');
  if (input.discussionPoint && student && allowed.includes('discussion')) {
    prompts.user += `

## Planned Student Question (REQUIRED for this page)
This page is one of the course's planned discussion points. End the action array with exactly one \`discussion\` action. Set \`agentId\` to the student whose personality fits best (for example "${student.id}"). Write \`topic\` as the question that student would genuinely ask here: one that exposes the most common misconception or the subtle "but why?" step on this page, phrased in the student's own voice. Set \`prompt\` to a short note for the teacher on what the answer must build up from first principles.`;
  }
  const raw = await ai(prompts.system, prompts.user);
  let actions = parseActions(raw, content.type, allowed);
  const elements = content.type === 'slide' ? content.canvas.elements : [];
  actions = processActions(actions, elements, agents);
  if (!actions.some((a) => a.type === 'speech')) {
    log.warn(`No usable actions for "${outline.title}", using defaults`);
    actions = defaultActions(outline, content);
  }
  return actions;
}
