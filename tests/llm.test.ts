import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callLLM, callWithTools, getLLMConfig, streamLLM, type ToolMessage } from '@/lib/server/llm';

const KEYS = ['GLM_API_KEY', 'MISTRAL_API_KEY', 'LLM_BASE_URL', 'OPENAI_API_KEY', 'LLM_MODEL', 'LLM_FAST_MODEL'];

function mockFetch(response: () => Response) {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    return response();
  });
  return calls;
}

describe('Mistral provider', () => {
  beforeEach(() => {
    for (const k of KEYS) vi.stubEnv(k, '');
    vi.stubEnv('MISTRAL_API_KEY', 'test-key');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('picks Mistral defaults from MISTRAL_API_KEY', () => {
    expect(getLLMConfig()).toMatchObject({ provider: 'mistral', baseUrl: 'https://api.mistral.ai/v1', model: 'mistral-large-latest', fastModel: 'mistral-small-latest' });
  });

  it('sends only documented params and reads text out of reasoning chunks', async () => {
    const calls = mockFetch(() =>
      Response.json({ choices: [{ message: { content: [{ type: 'thinking', thinking: [{ type: 'text', text: 'hmm' }] }, { type: 'text', text: '{"a":1}' }] } }] }),
    );
    const out = await callLLM({ system: 's', messages: [{ role: 'user', content: 'u' }], json: true, effort: 'high' });
    expect(out).toBe('{"a":1}');
    expect(calls[0].url).toBe('https://api.mistral.ai/v1/chat/completions');
    expect(calls[0].body).toEqual({
      model: 'mistral-large-latest',
      messages: [{ role: 'system', content: 's' }, { role: 'user', content: 'u' }],
      stream: false,
      reasoning_effort: 'medium',
      response_format: { type: 'json_object' },
    });
  });

  it('turns reasoning off for the fast model', async () => {
    const calls = mockFetch(() => Response.json({ choices: [{ message: { content: 'ok' } }] }));
    await callLLM({ messages: [{ role: 'user', content: 'u' }], fast: true });
    expect(calls[0].body).toMatchObject({ model: 'mistral-small-latest', reasoning_effort: 'none' });
    expect(calls[0].body).not.toHaveProperty('thinking');
  });

  it('names tool results and merges back-to-back user messages', async () => {
    const calls = mockFetch(() => Response.json({ choices: [{ message: { content: '', tool_calls: [] } }] }));
    const messages: ToolMessage[] = [
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'one' },
      { role: 'user', content: 'two' },
      { role: 'assistant', content: null, tool_calls: [{ id: 'abc123XYZ', type: 'function', function: { name: 'read_scene', arguments: '{}' } }] },
      { role: 'tool', tool_call_id: 'abc123XYZ', content: 'loaded' },
    ];
    await callWithTools({ messages, tools: [], fast: true });
    expect(calls[0].body.messages).toEqual([
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'one\n\ntwo' },
      { role: 'assistant', content: '', tool_calls: messages[3].role === 'assistant' ? messages[3].tool_calls : [] },
      { role: 'tool', tool_call_id: 'abc123XYZ', content: 'loaded', name: 'read_scene' },
    ]);
    expect(calls[0].body.reasoning_effort).toBe('none');
  });

  it('streams text deltas and skips thinking chunks', async () => {
    const sse = [
      { choices: [{ delta: { content: [{ type: 'thinking', thinking: [{ type: 'text', text: 'plan' }] }] } }] },
      { choices: [{ delta: { content: [{ type: 'thinking', thinking: [] }, { type: 'text', text: '[{"type":' }] } }] },
      { choices: [{ delta: { content: '"text"}]' } }] },
    ]
      .map((c) => `data: ${JSON.stringify(c)}\n\n`)
      .join('');
    mockFetch(() => new Response(sse + 'data: [DONE]\n\n'));
    let out = '';
    for await (const d of streamLLM({ messages: [{ role: 'user', content: 'u' }] })) out += d;
    expect(out).toBe('[{"type":"text"}]');
  });
});
