import { deleteStage, loadStage } from '@/lib/server/storage';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const stage = await loadStage(id).catch(() => null);
  if (!stage) return Response.json({ error: 'Course not found' }, { status: 404 });
  return Response.json({ stage });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await deleteStage(id);
  return Response.json({ ok: true });
}
