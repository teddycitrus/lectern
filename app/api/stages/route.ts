import { listStages } from '@/lib/server/storage';

export async function GET() {
  return Response.json({ stages: await listStages() });
}
