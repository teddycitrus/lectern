import { Suspense } from 'react';
import { Classroom } from '@/components/classroom/Classroom';

async function Route({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Classroom id={id} />;
}

export default function Page({ params }: PageProps<'/classroom/[id]'>) {
  return (
    <Suspense>
      <Route params={params} />
    </Suspense>
  );
}
