import { getRun, type RunEvent } from '@/lib/server/generation/run';

/** Server-sent events: replays everything so far, then streams new events. */
export async function GET(req: Request, { params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  const run = getRun(runId);
  if (!run) return Response.json({ error: 'Run not found' }, { status: 404 });
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const send = (e: RunEvent) => controller.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
      run.events.forEach(send);
      if (run.done) return controller.close();
      const listener = (e: RunEvent) => {
        send(e);
        if (e.type === 'completed' || (e.type === 'state' && e.state === 'failed')) {
          cleanup();
          controller.close();
        }
      };
      const hb = setInterval(() => controller.enqueue(enc.encode(': hb\n\n')), 15000);
      run.listeners.add(listener);
      cleanup = () => {
        clearInterval(hb);
        run.listeners.delete(listener);
      };
      req.signal.addEventListener('abort', () => cleanup());
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' } });
}
