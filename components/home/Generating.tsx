'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Agent, SceneOutline } from '@/lib/types';
import { ArrowLeft, Check } from '../icons';
import { Avatar } from '../classroom/parts';

const STEPS = [
  { id: 'outline', title: 'Drafting the course outline' },
  { id: 'agents', title: 'Casting the classroom' },
  { id: 'content', title: 'Building the first scene' },
  { id: 'actions', title: 'Writing the lecture' },
];

export function Generating({ runId }: { runId: string }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState('');
  const [outline, setOutline] = useState<SceneOutline[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState<string | null>(null);

  useEffect(() => {
    const es = new EventSource(`/api/generate/${runId}`);
    es.onmessage = (m) => {
      const e = JSON.parse(m.data);
      switch (e.type) {
        case 'step_started':
          if (e.step === 'outline') setStep(0);
          else if (e.step === 'agents') setStep(1);
          else if (/^scene:0:content/.test(e.step)) setStep((s) => Math.max(s, 2));
          else if (/^scene:0:actions/.test(e.step)) setStep(3);
          setRetry(null);
          break;
        case 'step_retry':
          setRetry(`Retrying (${e.attempt}/${e.maxAttempts - 1})`);
          break;
        case 'outline_course_title':
          setTitle(e.data);
          break;
        case 'outline_ready':
          setOutline(e.outline);
          setStep((s) => Math.max(s, 1));
          break;
        case 'agents':
          setAgents(e.agents);
          setStep((s) => Math.max(s, 2));
          break;
        case 'course_created':
          es.close();
          setTimeout(() => router.replace(`/classroom/${e.stageId}`), 600);
          break;
        case 'error':
          setError(e.error);
          es.close();
          break;
      }
    };
    es.onerror = () => {
      // The run map is in memory; a server restart loses it.
      setError((x) => x ?? 'Lost connection to the generator');
      es.close();
    };
    return () => es.close();
  }, [runId, router]);

  return (
    <div className="min-h-full px-5 py-6">
      <Link href="/" className="inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-ink">
        <ArrowLeft size={14} /> Home
      </Link>
      <div className="mx-auto mt-[8vh] max-w-lg rounded-2xl border border-line bg-surface p-7 shadow-xl">
        <div className="mb-6 flex gap-1.5">
          {STEPS.map((s, i) => (
            <span key={s.id} className={`h-1.5 rounded-full transition-all duration-500 ${i < step ? 'w-1.5 bg-primary/35' : i === step ? 'w-8 bg-primary' : 'w-1.5 bg-surface-2'}`} />
          ))}
        </div>
        {error ? (
          <>
            <h1 className="text-xl font-bold text-bad">Generation failed</h1>
            <p className="mt-2 break-words text-sm text-muted">{error}</p>
            <Link href="/" className="mt-5 inline-block rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">
              Back to home
            </Link>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-bold">{STEPS[step].title}</h1>
            {title && <p className="mt-1 text-sm text-muted">{title}</p>}
            {retry && <p className="mt-1 text-xs text-attention">{retry}</p>}

            {outline.length > 0 && (
              <ol className="mt-6 space-y-1.5">
                {outline.map((o, i) => (
                  <li key={o.id} className="flex items-center gap-2.5 text-[13px]" style={{ animation: `wb-in 0.4s ${i * 60}ms both` }}>
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[10px] font-bold text-muted">{i + 1}</span>
                    <span className="truncate">{o.title}</span>
                    <span className="ml-auto shrink-0 text-[11px] capitalize text-muted">{o.type}</span>
                  </li>
                ))}
              </ol>
            )}

            {agents.length > 0 && (
              <div className="mt-6 grid grid-cols-2 gap-2">
                {agents.map((a, i) => (
                  <div key={a.id} className="flex items-center gap-2 rounded-lg border border-line p-2" style={{ animation: `wb-in 0.45s ${i * 120}ms both` }} title={a.persona}>
                    <Avatar agent={a} size={30} />
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-semibold" style={{ color: a.color }}>
                        {a.name}
                      </div>
                      <div className="text-[11px] capitalize text-muted">{a.role}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-7 flex items-center gap-2 text-[11px] font-medium text-muted">
              {step >= 3 ? <Check size={13} className="text-ok" /> : <span className="h-3 w-3 animate-spin rounded-full border-2 border-primary/25 border-t-primary" />}
              The classroom opens as soon as the first scene is ready
            </div>
          </>
        )}
      </div>
    </div>
  );
}
