'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { goToScene, loadStage, togglePlay, ui, useClassroom } from '@/lib/client/store';
import type { Stage } from '@/lib/types';
import { ChatPanel } from './ChatPanel';
import { Dock } from './Dock';
import { SceneSidebar } from './SceneSidebar';
import { StageView } from './StageView';
import { ThemeToggle } from '../ThemeToggle';
import { BuildProgress } from '../BuildProgress';
import { FilePlus } from '../icons';
import { AddMaterials } from './AddMaterials';
import { useBuildProgress } from '@/lib/client/build';

export function Classroom({ id }: { id: string }) {
  const [error, setError] = useState<string | null>(null);
  const stage = useClassroom((s) => s.stage);
  const scene = useClassroom((s) => s.stage?.scenes[s.sceneIndex]);
  const sidebarOpen = useClassroom((s) => s.sidebarOpen);
  const chatOpen = useClassroom((s) => s.chatOpen);
  const fullscreen = useClassroom((s) => s.fullscreen);
  const depth = useClassroom((s) => s.depth);
  const status = stage?.id === id ? stage.status : undefined;
  const [addOpen, setAddOpen] = useState(false);
  const [reload, setReload] = useState(0);
  const build = useBuildProgress(status === 'generating' ? stage?.buildRunId : null);

  // Load, then poll while scenes are still being generated.
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const r = await fetch(`/api/stages/${id}`, { cache: 'no-store' });
        if (r.status === 404) return setError('Course not found');
        const s = ((await r.json()) as { stage: Stage }).stage;
        if (stop) return;
        const hadScenes = useClassroom.getState().stage?.id === id ? useClassroom.getState().stage!.scenes.length : 0;
        loadStage(s);
        if (!hadScenes && s.scenes.length && useClassroom.getState().stage?.id === id && useClassroom.getState().mode === 'idle') goToScene(0);
        if (s.status === 'generating') timer = setTimeout(tick, 3000);
      } catch (e) {
        if (!stop) setError(String(e));
      }
    };
    void tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [id, reload]);

  useEffect(() => {
    try {
      const n = localStorage.getItem('lectern-nickname');
      const d = localStorage.getItem('lectern-depth');
      ui.set({ nickname: n ?? '', depth: d === 'concise' ? 'concise' : 'thorough' });
    } catch {
      /* private mode */
    }
    const onFs = () => {
      const fs = !!document.fullscreenElement;
      ui.set(fs ? { fullscreen: true, sidebarOpen: false, chatOpen: false } : { fullscreen: false });
    };
    document.addEventListener('fullscreenchange', onFs);
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable="true"]')) return;
      const s = useClassroom.getState();
      if (e.key === ' ') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'c' || e.key === 'C') ui.set({ chatOpen: !s.chatOpen });
      else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        document.querySelector<HTMLTextAreaElement>('textarea[placeholder]')?.focus();
      } else if (s.fullscreen && e.key === 'ArrowRight') goToScene(s.sceneIndex + 1);
      else if (s.fullscreen && e.key === 'ArrowLeft') goToScene(s.sceneIndex - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  if (error)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <p className="text-lg font-semibold">{error}</p>
        <Link href="/" className="text-sm text-primary-ink hover:underline">
          Back to home
        </Link>
      </div>
    );
  if (!stage || stage.id !== id)
    return (
      <div className="flex h-full items-center justify-center">
        <span className="h-8 w-8 animate-spin rounded-full border-2 border-primary/25 border-t-primary" />
      </div>
    );

  return (
    <div className="flex h-full overflow-hidden bg-bg">
      {sidebarOpen && !fullscreen && <SceneSidebar />}
      <main className="flex min-w-0 flex-1 flex-col">
        {!fullscreen && (
          <header className="flex h-16 shrink-0 items-center gap-4 px-6 lg:gap-6">
            <div className="min-w-24 shrink">
              <h1 key={scene?.id} className="pop-in truncate text-[17px] font-semibold leading-tight tracking-tight">{scene?.title ?? stage.name}</h1>
              <p className="mt-0.5 truncate text-[12.5px] text-muted">{stage.name}</p>
            </div>
            {status === 'generating' && (
              <BuildProgress
                compact
                className="w-40 min-w-16 shrink-[2] lg:w-64"
                fraction={build?.fraction ?? stage.scenes.length / Math.max(1, stage.outlines.length)}
                label={build ? (build.retry ?? build.phase) : 'Starting'}
                etaMs={build && !build.lost ? build.etaMs : undefined}
              />
            )}
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAddOpen(true)}
                disabled={status === 'generating'}
                title={status === 'generating' ? 'Wait for this room to finish building' : 'Add files and build more scenes'}
                aria-label="Add materials"
                className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line px-2.5 text-[12.5px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:pointer-events-none disabled:opacity-40 lg:px-3"
              >
                <FilePlus size={15} /> <span className="hidden lg:inline">Add materials</span>
              </button>
              <div className="flex h-8 items-center rounded-lg bg-surface-2 p-0.5 text-[12px] font-medium" role="radiogroup" aria-label="Answer depth">
                {(['thorough', 'concise'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={depth === d}
                    title={d === 'thorough' ? 'Step-by-step answers built up from basics' : 'Short answers, one or two sentences'}
                    onClick={() => {
                      ui.set({ depth: d });
                      try {
                        localStorage.setItem('lectern-depth', d);
                      } catch {}
                    }}
                    className={`h-7 rounded-md px-3 capitalize transition-colors ${depth === d ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`}
                  >
                    {d}
                  </button>
                ))}
              </div>
              <ThemeToggle />
            </div>
          </header>
        )}
        <div className="relative min-h-0 flex-1">
          <StageView />
        </div>
        <Dock />
      </main>
      {chatOpen && !fullscreen && <ChatPanel />}
      {addOpen && <AddMaterials stageId={id} interactiveDefault={stage.interactiveMode} onClose={() => setAddOpen(false)} onStarted={() => setReload((n) => n + 1)} />}
    </div>
  );
}
