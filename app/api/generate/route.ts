import { startRun, type RunInput } from '@/lib/server/generation/run';

export async function POST(req: Request) {
  const body = (await req.json()) as Partial<RunInput>;
  const requirement = String(body.requirement ?? '').trim();
  if (!requirement) return Response.json({ error: 'Please enter course requirements' }, { status: 400 });
  const run = startRun({
    requirement,
    pdfText: typeof body.pdfText === 'string' ? body.pdfText : undefined,
    interactiveMode: !!body.interactiveMode,
    agents:
      body.agents && body.agents.mode === 'preset' && Array.isArray(body.agents.agentIds)
        ? { mode: 'preset', agentIds: body.agents.agentIds.map(String) }
        : { mode: 'auto' },
    userProfile: body.userProfile,
    materials: Array.isArray(body.materials) ? body.materials.slice(0, 5).map((m) => ({ name: String(m.name).slice(0, 200), pages: typeof m.pages === 'number' ? m.pages : undefined })) : undefined,
  });
  return Response.json({ runId: run.id, stageId: run.stageId });
}
