'use client';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useBuildProgress } from '@/lib/client/build';
import { BuildProgress } from '../BuildProgress';
import { ArrowLeft } from '../icons';
import { Avatar } from '../classroom/parts';
import { AgentCard } from '../classroom/AgentCard';

const TYPE: Record<string, string> = { slide: 'Slides', quiz: 'Quiz', interactive: 'Interactive' };

export function Generating({ runId }: { runId: string }) {
  const router = useRouter();
  const b = useBuildProgress(runId, {
    courseCreated: (stageId) => setTimeout(() => router.replace(`/classroom/${stageId}`), 500),
  });
  const error = b?.error ?? (b?.lost ? 'This build is no longer running. The server may have restarted.' : null);

  return (
    <div className="min-h-full">
      <nav className="mx-auto flex h-16 max-w-[1080px] items-center px-6">
        <Link href="/" className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[13.5px] text-muted transition-colors hover:bg-surface-2 hover:text-ink">
          <ArrowLeft size={15} /> Rooms
        </Link>
      </nav>
      <main className="mx-auto max-w-[560px] px-6 pt-[8vh]">
        {error ? (
          <div className="pop-in">
            <h1 className="text-[24px] font-semibold tracking-tight">The room could not be built</h1>
            <p className="mt-2 break-words text-[14px] leading-relaxed text-muted">{error}</p>
            <Link href="/" className="mt-6 inline-flex h-9 items-center rounded-lg bg-primary px-4 text-[13.5px] font-semibold text-white">
              Back to rooms
            </Link>
          </div>
        ) : (
          <>
            <h1 className="text-[26px] font-semibold leading-tight tracking-tight">{b?.title || 'Building your room'}</h1>
            <BuildProgress className="mt-6" fraction={b?.fraction ?? 0} label={b?.retry ?? b?.phase ?? 'Starting'} etaMs={b?.etaMs ?? null} />

            {b && b.outline.length > 0 && (
              <ol className="mt-10 space-y-0.5">
                {b.outline.map((o, i) => (
                  <li key={o.id} className="el-in flex items-baseline gap-3 rounded-lg px-1 py-1.5 text-[14px]" style={{ animationDelay: `${i * 45}ms` }}>
                    <span className={`w-5 shrink-0 text-right text-[12px] tabular-nums ${i < b.scenesReady ? 'text-primary-ink' : 'text-muted'}`}>{String(i + 1).padStart(2, '0')}</span>
                    <span className={`min-w-0 flex-1 truncate ${i < b.scenesReady ? 'text-ink' : 'text-ink/75'}`}>{o.title}</span>
                    <span className="shrink-0 text-[12px] text-muted">{TYPE[o.type] ?? o.type}</span>
                  </li>
                ))}
              </ol>
            )}

            {b && b.agents.length > 0 && (
              <div className="mt-8 flex items-center gap-3 border-t border-line pt-6">
                <span className="text-[13px] text-muted">Your class</span>
                <div className="flex gap-1.5">
                  {b.agents.map((a, i) => (
                    <span key={a.id} className="pop-in" style={{ animationDelay: `${i * 70}ms` }}>
                      <AgentCard agent={a} side="bottom" align={i < 2 ? 'start' : 'center'}>
                        <Avatar agent={a} size={30} />
                      </AgentCard>
                    </span>
                  ))}
                </div>
              </div>
            )}
            <p className="mt-8 text-[13px] text-muted">The classroom opens when the first scene is ready.</p>
          </>
        )}
      </main>
    </div>
  );
}
