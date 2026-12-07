import 'server-only';

/**
 * Minimal OpenAI-compatible chat client.
 * Works with GLM (Zhipu / z.ai), Mistral, OpenAI, Ollama and any other
 * OpenAI-compatible endpoint. Configured from environment variables.
 */

export type Role = 'system' | 'user' | 'assistant';
export interface ChatMessage {
  role: Role;
  content: string;
}

export type Effort = 'low' | 'high' | 'max';

export interface LLMConfig {
  provider: 'glm' | 'mistral' | 'openai' | 'compatible';
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Faster model for live classroom turns (chat, director). */
  fastModel: string;
}

export function getLLMConfig(): LLMConfig {
  const env = process.env;
  if (env.GLM_API_KEY) {
    return {
      provider: 'glm',
      baseUrl: env.GLM_BASE_URL || 'https://api.z.ai/api/paas/v4',
      apiKey: env.GLM_API_KEY,
      model: env.LLM_MODEL || 'glm-5.3',
      fastModel: env.LLM_FAST_MODEL || env.LLM_MODEL || 'glm-5.3',
    };
  }
  if (env.MISTRAL_API_KEY) {
    return {
      provider: 'mistral',
      baseUrl: env.MISTRAL_BASE_URL || 'https://api.mistral.ai/v1',
      apiKey: env.MISTRAL_API_KEY,
      model: env.LLM_MODEL || 'mistral-large-latest',
      fastModel: env.LLM_FAST_MODEL || 'mistral-small-latest',
    };
  }
  if (env.LLM_BASE_URL) {
    return {
      provider: 'compatible',
      baseUrl: env.LLM_BASE_URL,
      apiKey: env.LLM_API_KEY || '',
      model: env.LLM_MODEL || 'llama3.1',
      fastModel: env.LLM_FAST_MODEL || env.LLM_MODEL || 'llama3.1',
    };
  }
  if (env.OPENAI_API_KEY) {
    return {
      provider: 'openai',
      baseUrl: env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
      apiKey: env.OPENAI_API_KEY,
      model: env.LLM_MODEL || 'gpt-5.5',
      fastModel: env.LLM_FAST_MODEL || 'gpt-5.4-mini',
    };
  }
  throw new Error(
    'No LLM configured. Set GLM_API_KEY, MISTRAL_API_KEY, OPENAI_API_KEY or LLM_BASE_URL in .env.local.',
  );
}

export interface CallOptions {
  system?: string;
  messages: ChatMessage[];
  fast?: boolean;
  effort?: Effort;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  /** Ask the server for a JSON object response when supported. */
  json?: boolean;
}

/**
 * Mistral reasoning depth. Large 4 always reasons and takes low, medium or high;
 * other current models (Small 4) take "none" for plain fast answers.
 */
function mistralEffort(model: string, effort: Effort | undefined): string {
  if (/large/i.test(model)) return effort === 'max' ? 'high' : effort === 'high' ? 'medium' : 'low';
  return 'none';
}

/** Message content as plain text. Mistral reasoning models return an array of thinking and text chunks. */
function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((c) => (c && typeof c === 'object' && (c as { type?: string }).type === 'text' ? String((c as { text?: unknown }).text ?? '') : ''))
    .join('');
}

function buildBody(cfg: LLMConfig, opts: CallOptions, stream: boolean) {
  const messages: ChatMessage[] = [];
  if (opts.system) messages.push({ role: 'system', content: opts.system });
  messages.push(...opts.messages);
  const body: Record<string, unknown> = {
    model: opts.fast ? cfg.fastModel : cfg.model,
    messages,
    stream,
  };
  if (opts.maxTokens) body.max_tokens = opts.maxTokens;
  if (cfg.provider === 'glm') {
    // GLM-5.3 always thinks; only the depth can be set.
    body.thinking = { type: 'enabled' };
    body.reasoning_effort = opts.effort ?? (opts.fast ? 'low' : 'high');
    if (opts.temperature !== undefined) body.temperature = opts.temperature;
  } else if (cfg.provider === 'openai') {
    body.reasoning_effort = opts.effort === 'max' ? 'high' : opts.effort === 'high' ? 'medium' : 'low';
  } else if (cfg.provider === 'mistral') {
    body.reasoning_effort = mistralEffort(body.model as string, opts.effort ?? (opts.fast ? 'low' : 'high'));
    if (opts.temperature !== undefined) body.temperature = opts.temperature;
  } else if (opts.temperature !== undefined) {
    body.temperature = opts.temperature;
  }
  if (opts.json && cfg.provider !== 'compatible') body.response_format = { type: 'json_object' };
  return body;
}

async function post(cfg: LLMConfig, body: unknown, signal?: AbortSignal): Promise<Response> {
  const url = cfg.baseUrl.replace(/\/$/, '') + '/chat/completions';
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
        },
        body: JSON.stringify(body),
        signal,
      });
      if (res.ok) return res;
      const text = await res.text();
      // Retry rate limits and server errors; fail fast on client errors.
      if (res.status === 429 || res.status >= 500) {
        lastErr = new Error(`LLM ${res.status}: ${text.slice(0, 300)}`);
      } else {
        throw new Error(`LLM ${res.status}: ${text.slice(0, 500)}`);
      }
    } catch (e) {
      if (signal?.aborted) throw e;
      lastErr = e;
      if (e instanceof Error && /^LLM 4\d\d/.test(e.message) && !e.message.startsWith('LLM 429')) throw e;
    }
    await new Promise((r) => setTimeout(r, 800 * 2 ** attempt + Math.random() * 400));
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/** Non-streaming call. Returns the assistant's text content (reasoning discarded). */
export async function callLLM(opts: CallOptions): Promise<string> {
  const cfg = getLLMConfig();
  const res = await post(cfg, buildBody(cfg, opts, false), opts.signal);
  const data = await res.json();
  const content = textOf(data?.choices?.[0]?.message?.content);
  if (!content) throw new Error('LLM returned no content');
  return content;
}

// ---------- tool calling (used by the classroom Director) ----------

export interface ToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}
export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}
export type ToolMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: unknown; tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[] }
  | { role: 'tool'; tool_call_id: string; content: string };

/**
 * Mistral's tool format: tool results carry the function name, assistant
 * tool-call turns use "" rather than null, and back-to-back user messages merge.
 */
function mistralToolMessages(messages: ToolMessage[]): unknown[] {
  const names = new Map<string, string>();
  const out: Record<string, unknown>[] = [];
  for (const m of messages) {
    if (m.role === 'assistant') {
      for (const c of m.tool_calls ?? []) names.set(c.id, c.function.name);
      out.push({ ...m, content: m.content ?? '' });
    } else if (m.role === 'tool') {
      out.push({ ...m, name: names.get(m.tool_call_id) ?? 'tool' });
    } else if (m.role === 'user' && out.at(-1)?.role === 'user') {
      out[out.length - 1] = { role: 'user', content: `${out.at(-1)!.content}

${m.content}` };
    } else {
      out.push({ ...m });
    }
  }
  return out;
}

/** One assistant step with tools available. Returns text and any tool calls. */
export async function callWithTools(opts: {
  messages: ToolMessage[];
  tools: ToolDef[];
  fast?: boolean;
  effort?: Effort;
  signal?: AbortSignal;
}): Promise<{ content: string; toolCalls: ToolCall[]; raw: ToolMessage }> {
  const cfg = getLLMConfig();
  const model = opts.fast ? cfg.fastModel : cfg.model;
  const body: Record<string, unknown> = {
    model,
    messages: cfg.provider === 'mistral' ? mistralToolMessages(opts.messages) : opts.messages,
    tools: opts.tools.map((t) => ({ type: 'function', function: t })),
    tool_choice: 'auto',
    stream: false,
  };
  if (cfg.provider === 'glm') {
    body.thinking = { type: 'enabled' };
    body.reasoning_effort = opts.effort ?? 'low';
  } else if (cfg.provider === 'openai') {
    // Chat Completions only accepts function tools with reasoning off.
    body.reasoning_effort = 'none';
  } else if (cfg.provider === 'mistral') {
    body.reasoning_effort = mistralEffort(model, opts.effort);
  }
  const res = await post(cfg, body, opts.signal);
  const data = await res.json();
  const msg = data?.choices?.[0]?.message ?? {};
  const calls = (msg.tool_calls ?? []) as { id: string; function: { name: string; arguments: string } }[];
  const toolCalls: ToolCall[] = calls.map((c) => {
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(c.function.arguments || '{}');
    } catch {
      /* leave empty */
    }
    return { id: c.id, name: c.function.name, arguments: args };
  });
  return {
    content: textOf(msg.content),
    toolCalls,
    raw: { role: 'assistant', content: msg.content ?? null, ...(calls.length ? { tool_calls: calls.map((c) => ({ id: c.id, type: 'function' as const, function: c.function })) } : {}) },
  };
}

/** Streaming call. Yields content deltas only (reasoning deltas are skipped). */
export async function* streamLLM(opts: CallOptions): AsyncGenerator<string> {
  const cfg = getLLMConfig();
  const res = await post(cfg, buildBody(cfg, opts, true), opts.signal);
  if (!res.body) throw new Error('LLM stream has no body');
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') return;
      try {
        const json = JSON.parse(payload);
        const delta = textOf(json?.choices?.[0]?.delta?.content);
        if (delta) yield delta;
      } catch {
        // ignore keep-alive or partial lines
      }
    }
  }
}
