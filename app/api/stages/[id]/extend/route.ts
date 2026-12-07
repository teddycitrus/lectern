import { startExtendRun } from '@/lib/server/generation/run';
import { loadStage } from '@/lib/server/storage';

/** Adds scenes built from newly uploaded materials to an existing room. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const stage = await loadStage(id).catch(() => null);
  if (!stage) return Response.json({ error: 'Room not found' }, { status: 404 });
  if (stage.status === 'generating') return Response.json({ error: 'This room is still building' }, { status: 409 });
  const body = (await req.json().catch(() => ({}))) as { pdfText?: unknown; focus?: unknown; interactiveMode?: unknown; materials?: unknown; userProfile?: { nickname?: string } };
  const pdfText = typeof body.pdfText === 'string' ? body.pdfText : '';
  if (!pdfText.trim()) return Response.json({ error: 'Add at least one file' }, { status: 400 });
  const run = startExtendRun({
    stageId: id,
    pdfText,
    focus: typeof body.focus === 'string' ? body.focus.slice(0, 500) : undefined,
    interactiveMode: !!body.interactiveMode,
    materials: Array.isArray(body.materials) ? (body.materials as { name: string; pages?: number }[]).slice(0, 5).map((m) => ({ name: String(m.name).slice(0, 200), pages: typeof m.pages === 'number' ? m.pages : undefined })) : undefined,
    userProfile: body.userProfile?.nickname ? { nickname: String(body.userProfile.nickname).slice(0, 60) } : undefined,
  });
  return Response.json({ runId: run.id });
}
