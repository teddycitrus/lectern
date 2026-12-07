import { deleteStage, loadStage, updateStage } from '@/lib/server/storage';
import { isRunLive } from '@/lib/server/generation/run';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let stage = await loadStage(id).catch(() => null);
  if (!stage) return Response.json({ error: 'Course not found' }, { status: 404 });
  // A server restart ends in-memory runs; settle the room with the scenes it has.
  if (stage.status === 'generating' && !isRunLive(stage.buildRunId)) {
    stage =
      (await updateStage(id, (s) => {
        s.status = s.scenes.length ? 'ready' : 'failed';
        s.buildRunId = undefined;
        const built = new Set(s.scenes.map((x) => x.outlineId));
        s.outlines = s.outlines.filter((x) => built.has(x.id));
      })) ?? stage;
  }
  return Response.json({ stage });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await deleteStage(id);
  return Response.json({ ok: true });
}
