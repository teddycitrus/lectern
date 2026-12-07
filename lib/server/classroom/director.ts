import 'server-only';
/**
 * Live classroom loop (OpenMAIC "legacy" runtime, MIT, see NOTICE).
 * A Director model routes the turn with tools (read_scene, call_agent,
 * cue_user, close_session). Each call_agent runs one agent, whose JSON array
 * output is parsed while it streams so speech and board actions reach the
 * client as they are written.
 */
import { parse as parsePartial, Allow } from 'partial-json';
import { nanoid } from 'nanoid';
import { callWithTools, streamLLM, type ToolMessage } from '../llm';
import { parseJsonResponse } from '../json-repair';
import { makeLogger } from '../logger';
import { applyWhiteboardAction, type WhiteboardState } from '../../whiteboard';
import type { Action, Agent } from '../../types';
import {
  allowedActionsFor,
  buildChildPrompt,
  buildChildTurnPrompt,
  buildDirectorPrompt,
  buildDirectorUserPrompt,
  buildSceneEvidence,
  DIRECTOR_TOOLS,
  sanitizeVisibleSpeech,
  type AgentTurnSummary,
  type ClassroomContext,
} from './prompts';

const log = makeLogger('classroom');

export interface ChatTurnMessage {
  role: 'user' | 'agent';
  agentId?: string;
  content: string;
}

export type ClassroomEvent =
  | { type: 'thinking'; stage: 'director' | 'agent_loading'; agentId?: string }
  | { type: 'agent_start'; messageId: string; agentId: string; agentName: string; agentColor: string; agentAvatar: string }
  | { type: 'text_delta'; messageId: string; agentId: string; delta: string }
  | { type: 'action'; messageId: string; agentId: string; action: Action }
  | { type: 'agent_end'; messageId: string; agentId: string; status: 'ok' | 'silent' | 'failed' }
  | { type: 'cue_user'; prompt?: string; options?: string[] }
  | { type: 'done'; endReason?: string; closed: boolean; whiteboard: WhiteboardState }
  | { type: 'error'; error: string };

export interface TurnInput {
  ctx: ClassroomContext;
  history: ChatTurnMessage[];
  emit: (e: ClassroomEvent) => void;
  signal?: AbortSignal;
}

const MAX_DIRECTOR_STEPS = 8;
const MAX_REFUSED_TERMINALS = 3;
const CHILD_TIMEOUT_MS = 120_000;

interface Item {
  type: 'text' | 'action';
  content?: string;
  name?: string;
  params?: Record<string, unknown>;
}

/**
 * Agent output as JSON array text, or null before any JSON appears. The prompt
 * asks for an array, but some models (Mistral) write one object per line with
 * no brackets; those lines are joined into an array.
 */
export function agentArrayText(raw: string, final = false): string | null {
  const s = raw.replace(/^\s*```(?:json)?\s*/i, '');
  const at = s.search(/[[{]/);
  if (at < 0) return null;
  if (s[at] === '[') return s.slice(at);
  // Strings cannot hold a raw newline, so "}" newline "{" only occurs between objects.
  const body = s.slice(at).replace(/\}\s*,?\s*\n\s*\{/g, '},{');
  return final ? `[${body.replace(/\s*```\s*$/, '')}]` : `[${body}`;
}

/**
 * A question is not a sign the student is done. Some Director models (Mistral
 * Small) close Q&A right after answering a fresh question; refuse that.
 */
export function closeRefusal(latestUser: string | undefined, endReason: string): string | null {
  if (endReason === 'user_done' && latestUser?.includes('?')) {
    return 'refused: the student just asked a question and has not said they are done. Call cue_user instead.';
  }
  return null;
}

function transcript(history: ChatTurnMessage[], agents: Agent[], nickname?: string): string {
  const name = (id?: string) => agents.find((a) => a.id === id)?.name ?? 'Agent';
  const recent = history.slice(-14);
  if (!recent.length) return '';
  return ['# Conversation so far', ...recent.map((m) => `${m.role === 'user' ? (nickname || 'Student (the user)') : name(m.agentId)}: ${m.content.slice(0, 600)}`)].join('\n');
}

/** Run one child agent turn, streaming its items out as events. */
async function runAgent(
  input: TurnInput,
  agent: Agent,
  instruction: string,
  roundResponses: AgentTurnSummary[],
  evidence: string | undefined,
): Promise<{ summary: AgentTurnSummary; status: 'ok' | 'silent' | 'failed'; error?: string }> {
  const { ctx, emit } = input;
  const actionsAllowed = allowedActionsFor(agent, ctx.scene);
  const messageId = `msg_${nanoid(8)}`;
  emit({ type: 'thinking', stage: 'agent_loading', agentId: agent.id });

  const system = buildChildPrompt(ctx, agent, roundResponses, actionsAllowed);
  const user = [transcript(input.history, ctx.agents, ctx.nickname), buildChildTurnPrompt(instruction, agent.role, ctx.depth, { scene: evidence, element: ctx.elementReference })]
    .filter(Boolean)
    .join('\n\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CHILD_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  input.signal?.addEventListener('abort', onAbort);

  let raw = '';
  let started = false;
  const texts: string[] = [];
  let actionCount = 0;
  // Per item index: emitted text length, or whether the action was emitted.
  const emittedText = new Map<number, number>();
  const emittedAction = new Set<number>();

  const start = () => {
    if (started) return;
    started = true;
    emit({ type: 'agent_start', messageId, agentId: agent.id, agentName: agent.name, agentColor: agent.color, agentAvatar: agent.avatar });
  };

  const emitAction = (item: Item) => {
    const name = String(item.name ?? '');
    if (!actionsAllowed.includes(name)) return;
    const params = item.params && typeof item.params === 'object' ? item.params : {};
    let action = { id: `act_${nanoid(6)}`, type: name, ...params } as unknown as Action;
    if (name === 'spotlight' || name === 'laser') {
      const els = ctx.scene?.content.type === 'slide' ? ctx.scene.content.canvas.elements : [];
      if (!els.some((e) => e.id === (params as { elementId?: string }).elementId)) return;
    } else {
      const res = applyWhiteboardAction(ctx.whiteboard, action, agent.id);
      if (res.skipped) {
        log.info(`skip ${name}: ${res.skipped}`);
        return;
      }
      ctx.whiteboard = res.state;
      // Pin generated ids so the client reproduces the exact same board.
      if (res.element) action = { ...action, elementId: res.element.id } as Action;
    }
    start();
    actionCount++;
    emit({ type: 'action', messageId, agentId: agent.id, action });
  };

  const emitTextUpTo = (i: number, content: string) => {
    const clean = sanitizeVisibleSpeech(content);
    const prev = emittedText.get(i) ?? 0;
    if (clean.length <= prev) return;
    start();
    let delta = clean.slice(prev);
    // Separate consecutive text items with a space.
    if (prev === 0 && texts.length && !/^\s/.test(delta)) delta = ` ${delta}`;
    if (prev === 0) texts.push('');
    texts[texts.length - 1] += clean.slice(prev);
    emittedText.set(i, clean.length);
    emit({ type: 'text_delta', messageId, agentId: agent.id, delta });
  };

  /** Emit everything parseable so far. Only the last item may be incomplete. */
  const flush = (items: Item[], final: boolean) => {
    items.forEach((it, i) => {
      if (!it || typeof it !== 'object') return;
      const complete = final || i < items.length - 1;
      if (it.type === 'text' && typeof it.content === 'string') emitTextUpTo(i, it.content);
      else if (it.type === 'action' && complete && !emittedAction.has(i)) {
        emittedAction.add(i);
        emitAction(it);
      }
    });
  };

  try {
    for await (const delta of streamLLM({
      system,
      messages: [{ role: 'user', content: user }],
      fast: !(ctx.depth === 'thorough' && agent.role !== 'student'),
      effort: 'low',
      signal: controller.signal,
    })) {
      raw += delta;
      const arr = agentArrayText(raw);
      if (!arr) continue;
      try {
        const items = parsePartial(arr, Allow.ALL) as Item[];
        if (Array.isArray(items)) flush(items, false);
      } catch {
        /* wait for more tokens */
      }
    }
    const finalArr = agentArrayText(raw, true);
    const finalItems = finalArr ? (parseJsonResponse<Item[]>(finalArr) ?? null) : null;
    if (Array.isArray(finalItems)) flush(finalItems, true);
    else if (!texts.length && raw.trim() && !finalArr) emitTextUpTo(0, raw.trim());
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    log.error(`agent ${agent.id} failed: ${msg}`);
    if (started) emit({ type: 'agent_end', messageId, agentId: agent.id, status: 'failed' });
    return { summary: { agentId: agent.id, agentName: agent.name, contentPreview: texts.join(' ').slice(0, 160), actionCount }, status: 'failed', error: msg };
  } finally {
    clearTimeout(timer);
    input.signal?.removeEventListener('abort', onAbort);
  }

  const text = texts.join(' ').trim();
  const status = text ? 'ok' : 'silent';
  if (started) emit({ type: 'agent_end', messageId, agentId: agent.id, status });
  if (text) input.history.push({ role: 'agent', agentId: agent.id, content: text });
  return { summary: { agentId: agent.id, agentName: agent.name, contentPreview: text.slice(0, 160), actionCount }, status };
}

/** Run one classroom turn: Director loop plus agent turns. */
export async function runClassroomTurn(input: TurnInput): Promise<void> {
  const { ctx, emit } = input;
  const latestUser = [...input.history].reverse().find((m) => m.role === 'user')?.content;
  const messages: ToolMessage[] = [
    { role: 'system', content: buildDirectorPrompt(ctx) },
    {
      role: 'user',
      content: [transcript(input.history.slice(0, -1), ctx.agents, ctx.nickname), buildDirectorUserPrompt(ctx, ctx.sessionType === 'discussion' && !latestUser ? undefined : latestUser)]
        .filter(Boolean)
        .join('\n\n'),
    },
  ];

  const round: AgentTurnSummary[] = [];
  const spoken = new Set<string>();
  let pendingEvidence: string[] = [];
  let visibleAnswer = false; // a teacher/assistant gave a visible answer (or failed trying)
  let anyVisible = false;
  let refused = 0;
  let terminal: ClassroomEvent | null = null;
  let endReason: string | undefined;

  const callAgent = async (agentId: string, instruction: string): Promise<string> => {
    const agent = ctx.agents.find((a) => a.id === agentId);
    if (!agent) return `error: unknown agentId "${agentId}". Use one of: ${ctx.agents.map((a) => a.id).join(', ')}`;
    const evidence = pendingEvidence.length ? pendingEvidence.join('\n\n') : undefined;
    pendingEvidence = [];
    const res = await runAgent(input, agent, instruction || 'Respond to the latest user message.', round, evidence);
    spoken.add(agent.id);
    if (res.status === 'ok') {
      round.push(res.summary);
      anyVisible = true;
      if (agent.role !== 'student') visibleAnswer = true;
      return `${agent.name} (${agent.role}) said: "${res.summary.contentPreview}" [${res.summary.actionCount} actions]`;
    }
    if (agent.role !== 'student') visibleAnswer = true; // rule 10: cue_user allowed after a failed teacher/assistant call
    return res.status === 'silent' ? `${agent.name} stayed silent.` : `${agent.name} failed: ${res.error?.slice(0, 200)}`;
  };

  // Discussion opened by a student: the initiator asks first (routing rule 1),
  // enforced here so the question is never skipped or answered by the teacher first.
  const initiator = ctx.sessionType === 'discussion' && !latestUser ? ctx.agents.find((a) => a.id === ctx.triggerAgentId && a.role !== 'teacher') : undefined;
  if (initiator) {
    const topic = ctx.discussionTopic ?? 'the current slide';
    const said = await callAgent(
      initiator.id,
      `You raised your hand. Ask the class this question in your own voice, as a genuine question you are unsure about (do not answer it): "${topic}". At most two short sentences.`,
    );
    messages.push({ role: 'user', content: `Already this turn: ${said}
Now route the answer. The teacher should answer ${initiator.name}'s question bottom-up.` });
  }

  for (let stepNo = 0; stepNo < MAX_DIRECTOR_STEPS && !terminal; stepNo++) {
    if (input.signal?.aborted) return;
    emit({ type: 'thinking', stage: 'director' });
    let step;
    try {
      step = await callWithTools({ messages, tools: DIRECTOR_TOOLS, fast: true, effort: 'low', signal: input.signal });
    } catch (e) {
      log.error(`director failed: ${e instanceof Error ? e.message : String(e)}`);
      break;
    }
    if (!step.toolCalls.length) break;
    messages.push(step.raw);
    for (const call of step.toolCalls) {
      let result: string;
      if (terminal) {
        result = 'ignored: a terminal tool was already called this loop.';
      } else if (call.name === 'read_scene') {
        const id = String(call.arguments.sceneId ?? '');
        const ev = buildSceneEvidence(ctx, id);
        if (ev) pendingEvidence.push(ev);
        result = ev ? `Scene ${id} loaded (${ev.length} chars). It will be attached to the next call_agent.` : `error: no scene with sceneId "${id}".`;
      } else if (call.name === 'call_agent') {
        result = await callAgent(String(call.arguments.agentId ?? ''), String(call.arguments.instruction ?? ''));
      } else if (call.name === 'cue_user') {
        if (!visibleAnswer) {
          refused++;
          result = 'refused: no teacher or assistant has given a visible answer this turn. Call call_agent first.';
        } else {
          const options = Array.isArray(call.arguments.options)
            ? [...new Set((call.arguments.options as unknown[]).map((o) => String(o ?? '').trim().slice(0, 60)).filter(Boolean))].slice(0, 4)
            : [];
          const prompt = typeof call.arguments.prompt === 'string' ? call.arguments.prompt.slice(0, 240) : undefined;
          terminal = { type: 'cue_user', prompt, options: options.length >= 2 ? options : undefined };
          result = 'ok';
        }
      } else if (call.name === 'close_session') {
        const reason = String(call.arguments.endReason ?? 'user_done');
        const refusal = closeRefusal(latestUser, reason);
        if (!anyVisible) {
          refused++;
          result = 'refused: no classroom agent has spoken this turn. Call the teacher for one short closing line first.';
        } else if (refusal) {
          refused++;
          result = refusal;
        } else {
          endReason = reason;
          terminal = { type: 'done', endReason, closed: true, whiteboard: ctx.whiteboard };
          result = 'ok';
        }
      } else {
        result = `error: unknown tool ${call.name}`;
      }
      messages.push({ role: 'tool', tool_call_id: call.id, content: result });
    }
    if (refused >= MAX_REFUSED_TERMINALS) break;
  }

  // Fallback: the Director never got a visible answer out. Let the teacher answer.
  if (!anyVisible && !input.signal?.aborted) {
    const teacher = ctx.agents.find((a) => a.role === 'teacher') ?? ctx.agents[0];
    if (teacher) await callAgent(teacher.id, latestUser ? `Answer the student's latest message: "${latestUser}"` : 'Open the discussion with one short question for the class.');
  }

  if (terminal?.type === 'done') {
    emit(terminal);
    return;
  }
  emit(terminal ?? { type: 'cue_user' });
  emit({ type: 'done', closed: false, whiteboard: ctx.whiteboard });
}
