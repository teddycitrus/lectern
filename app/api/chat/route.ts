import { loadStage } from '@/lib/server/storage';
import { runClassroomTurn, type ChatTurnMessage, type ClassroomEvent } from '@/lib/server/classroom/director';
import type { AgentTurnSummary, Depth, QuizResults } from '@/lib/server/classroom/prompts';
import { emptyBoard, type WhiteboardState } from '@/lib/whiteboard';

export const maxDuration = 300;

interface ChatBody {
  stageId: string;
  sceneId?: string;
  messages: ChatTurnMessage[];
  whiteboard?: WhiteboardState;
  sessionType?: 'qa' | 'discussion';
  discussionTopic?: string;
  discussionPrompt?: string;
  triggerAgentId?: string;
  agentResponses?: AgentTurnSummary[];
  quizResults?: QuizResults;
  depth?: Depth;
  nickname?: string;
  elementReference?: string;
}

export async function POST(req: Request) {
  let body: ChatBody;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'invalid JSON' }, { status: 400 });
  }
  const stage = body.stageId ? await loadStage(body.stageId) : null;
  if (!stage) return Response.json({ error: 'course not found' }, { status: 404 });
  const scene = stage.scenes.find((s) => s.id === body.sceneId) ?? null;
  const history = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m) => m && (m.role === 'user' || m.role === 'agent') && typeof m.content === 'string')
    .slice(-30);

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (e: ClassroomEvent) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
      };
      const heartbeat = setInterval(() => !closed && controller.enqueue(encoder.encode(': heartbeat\n\n')), 15_000);
      try {
        await runClassroomTurn({
          ctx: {
            stage,
            scene,
            agents: stage.agents,
            whiteboard: body.whiteboard ?? emptyBoard(),
            sessionType: body.sessionType === 'discussion' ? 'discussion' : 'qa',
            discussionTopic: body.discussionTopic,
            discussionPrompt: body.discussionPrompt,
            triggerAgentId: body.triggerAgentId,
            agentResponses: body.agentResponses ?? [],
            quizResults: body.quizResults,
            depth: body.depth === 'concise' ? 'concise' : 'thorough',
            nickname: body.nickname,
            elementReference: body.elementReference,
          },
          history,
          emit: send,
          signal: req.signal,
        });
      } catch (e) {
        send({ type: 'error', error: e instanceof Error ? e.message : String(e) });
      } finally {
        closed = true;
        clearInterval(heartbeat);
        try {
          controller.close();
        } catch {
          /* client went away */
        }
      }
    },
  });

  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' },
  });
}
