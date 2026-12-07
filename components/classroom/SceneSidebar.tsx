'use client';
import Link from 'next/link';
import { goToScene, useClassroom } from '@/lib/client/store';
import { CANVAS_H, CANVAS_W, type Scene } from '@/lib/types';
import { Scaled, SlideCanvas } from '../slide/SlideCanvas';
import { ArrowLeft, Atom, Plus } from '../icons';

function Thumb({ scene }: { scene: Scene }) {
  if (scene.content.type === 'slide') {
    const c = scene.content.canvas;
    return (
      <Scaled w={CANVAS_W} h={CANVAS_H}>
        <SlideCanvas elements={c.elements} background={c.background ?? { type: 'solid', color: c.theme?.backgroundColor }} />
      </Scaled>
    );
  }
  if (scene.content.type === 'quiz')
    return (
      <div className="flex h-full flex-col gap-1.5 bg-zinc-50 p-2.5">
        <div className="h-1.5 w-1/2 rounded-full bg-zinc-300" />
        <div className="grid flex-1 grid-cols-2 gap-1.5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="rounded border border-zinc-200 bg-white" />
          ))}
        </div>
        <span className="text-right text-[9px] font-medium text-zinc-500">Quiz</span>
      </div>
    );
  return (
    <div className="flex h-full flex-col items-center justify-center gap-1 bg-zinc-900 text-zinc-400">
      <Atom size={18} />
      <span className="text-[10px] font-medium capitalize">{scene.content.type === 'interactive' ? scene.content.widgetType : ''}</span>
    </div>
  );
}

export function SceneSidebar() {
  const stage = useClassroom((s) => s.stage);
  const current = useClassroom((s) => s.sceneIndex);
  if (!stage) return null;
  const pending = stage.status === 'generating' ? stage.outlines.slice(stage.scenes.length) : [];
  return (
    <aside className="flex h-full w-[232px] shrink-0 flex-col border-r border-line bg-surface">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-line px-2">
        <Link href="/" className="flex h-8 items-center gap-2 rounded-lg px-2 text-[13.5px] font-semibold transition-colors hover:bg-surface-2">
          <ArrowLeft size={15} /> Rooms
        </Link>
        <Link href="/?new=1" title="New room" aria-label="New room" className="flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink">
          <Plus size={16} />
        </Link>
      </div>
      <div className="scroll-quiet min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
        {stage.scenes.map((sc, i) => (
          <button
            key={sc.id}
            type="button"
            onClick={() => goToScene(i)}
            aria-current={i === current ? 'true' : undefined}
            className={`group block w-full rounded-xl p-2 text-left transition-colors ${i === current ? 'bg-primary-soft' : 'hover:bg-surface-2/70'}`}
          >
            <div className="mb-1.5 flex items-baseline gap-2 px-0.5">
              <span className={`text-[11px] font-medium tabular-nums ${i === current ? 'text-primary-ink' : 'text-muted'}`}>{String(i + 1).padStart(2, '0')}</span>
              <span className={`truncate text-[12.5px] font-medium ${i === current ? 'text-ink' : 'text-ink/80'}`}>{sc.title}</span>
            </div>
            <div className={`aspect-video overflow-hidden rounded-md bg-white ring-1 transition-shadow ${i === current ? 'ring-primary/50' : 'ring-black/[0.06] dark:ring-white/10'}`}>
              <Thumb scene={sc} />
            </div>
          </button>
        ))}
        {pending.map((o, k) => (
          <div key={o.id} className="rounded-xl p-2">
            <div className="mb-1.5 flex items-baseline gap-2 px-0.5">
              <span className="text-[11px] font-medium tabular-nums text-muted">{String(stage.scenes.length + k + 1).padStart(2, '0')}</span>
              <span className="truncate text-[12.5px] text-muted">{o.title}</span>
            </div>
            <div className="relative aspect-video overflow-hidden rounded-md bg-surface-2">
              {k === 0 && <span className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent dark:via-white/[0.06]" style={{ animation: 'shimmer 1.8s infinite' }} />}
              <span className="absolute inset-0 flex items-center justify-center text-[11px] text-muted">{k === 0 ? 'Building' : 'Queued'}</span>
            </div>
          </div>
        ))}
        {stage.status === 'failed' && stage.error && <p className="px-2 text-[11px] text-bad">{stage.error}</p>}
      </div>
    </aside>
  );
}
