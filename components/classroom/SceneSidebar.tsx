'use client';
import Link from 'next/link';
import { goToScene, useClassroom } from '@/lib/client/store';
import { CANVAS_H, CANVAS_W, type Scene } from '@/lib/types';
import { Scaled, SlideCanvas } from '../slide/SlideCanvas';
import { ArrowLeft } from '../icons';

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
      <div className="flex h-full flex-col gap-1.5 bg-amber-50 p-2.5">
        <div className="h-2 w-3/4 rounded bg-amber-300" />
        <div className="grid flex-1 grid-cols-2 gap-1.5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="rounded bg-amber-200/70" />
          ))}
        </div>
      </div>
    );
  return (
    <div className="flex h-full flex-col bg-emerald-50">
      <div className="flex h-3 items-center gap-0.5 bg-emerald-200/70 px-1">
        <span className="h-1 w-1 rounded-full bg-red-400" />
        <span className="h-1 w-1 rounded-full bg-amber-400" />
        <span className="h-1 w-1 rounded-full bg-green-500" />
      </div>
      <div className="flex flex-1 items-center justify-center text-[10px] font-semibold uppercase tracking-wider text-emerald-700">{scene.content.type === 'interactive' ? scene.content.widgetType : ''}</div>
    </div>
  );
}

export function SceneSidebar() {
  const stage = useClassroom((s) => s.stage);
  const current = useClassroom((s) => s.sceneIndex);
  if (!stage) return null;
  const pending = stage.status === 'generating' ? stage.outlines.slice(stage.scenes.length) : [];
  return (
    <aside className="flex h-full w-[220px] shrink-0 flex-col border-r border-line bg-surface/80 backdrop-blur-xl">
      <Link href="/" className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-3 text-[13px] font-semibold hover:text-primary">
        <ArrowLeft size={15} /> Lectern
      </Link>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
        {stage.scenes.map((sc, i) => (
          <button
            key={sc.id}
            type="button"
            onClick={() => goToScene(i)}
            className={`block w-full rounded-lg p-1.5 text-left transition-colors ${i === current ? 'bg-primary-soft ring-1 ring-primary/30' : 'hover:bg-surface-2'}`}
          >
            <div className="mb-1 flex items-center gap-1.5 px-0.5">
              <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-black ${i === current ? 'bg-primary text-white' : 'bg-surface-2 text-muted'}`}>{i + 1}</span>
              <span className="truncate text-[11.5px] font-semibold">{sc.title}</span>
            </div>
            <div className="aspect-video overflow-hidden rounded-md bg-white ring-1 ring-black/5">
              <Thumb scene={sc} />
            </div>
          </button>
        ))}
        {pending.map((o, k) => (
          <div key={o.id} className="rounded-lg p-1.5 opacity-70">
            <div className="mb-1 flex items-center gap-1.5 px-0.5">
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-surface-2 text-[9px] font-black text-muted">{stage.scenes.length + k + 1}</span>
              <span className="truncate text-[11.5px] font-medium text-muted">{o.title}</span>
            </div>
            <div className="relative aspect-video overflow-hidden rounded-md bg-surface-2">
              {k === 0 && <span className="absolute inset-0 bg-gradient-to-r from-transparent via-white/40 to-transparent" style={{ animation: 'shimmer 2s infinite' }} />}
              <span className="absolute inset-0 flex items-center justify-center text-[10px] text-muted">{k === 0 ? 'Generating' : 'Queued'}</span>
            </div>
          </div>
        ))}
        {stage.status === 'failed' && stage.error && <p className="px-2 text-[11px] text-bad">{stage.error}</p>}
      </div>
    </aside>
  );
}
