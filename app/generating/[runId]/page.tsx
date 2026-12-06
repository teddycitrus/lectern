import { Suspense } from 'react';
import { Generating } from '@/components/home/Generating';

async function Route({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  return <Generating runId={runId} />;
}

export default function Page({ params }: PageProps<'/generating/[runId]'>) {
  return (
    <Suspense>
      <Route params={params} />
    </Suspense>
  );
}
