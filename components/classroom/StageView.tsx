'use client';
import { useClassroom, togglePlay, goToScene, ui } from '@/lib/client/store';
import { CANVAS_H, CANVAS_W } from '@/lib/types';
import { Scaled, SlideCanvas } from '../slide/SlideCanvas';
import { Play } from '../icons';
import { QuizView } from './QuizView';
import { InteractiveView } from './InteractiveView';
import { Whiteboard } from './Whiteboard';
import { useRouter } from 'next/navigation';

export function StageView() {
  const scene = useClassroom((s) => s.stage?.scenes[s.sceneIndex]);
  const pending = useClassroom((s) => !s.stage?.scenes.length && s.stage?.status === 'generating');
  const effects = useClassroom((s) => s.effects);
  const mode = useClassroom((s) => s.mode);
  const boardOpen = useClassroom((s) => s.board.open);

  if (pending)
    return (
      <Frame>
        <div className="flex h-full flex-col items-center justify-center gap-3 text-muted">
          <span className="h-8 w-8 animate-spin rounded-full border-2 border-primary/25 border-t-primary" />
          <span className="text-sm">Generating the first scene</span>
        </div>
      </Frame>
    );
  if (!scene) return <Frame />;

  if (scene.type === 'quiz')
    return (
      <Frame>
        <div className="h-full overflow-hidden">
          <QuizView scene={scene} />
        </div>
        <Whiteboard />
        <CourseEnd />
      </Frame>
    );

  if (scene.type === 'interactive')
    return (
      <Frame wide>
        <InteractiveView scene={scene} />
        <Whiteboard />
        <CourseEnd />
      </Frame>
    );

  const slide = scene.content.type === 'slide' ? scene.content.canvas : null;
  const showHint = mode !== 'playing' && mode !== 'live' && !boardOpen;
  return (
    <Frame>
      <button type="button" className="group absolute inset-0 cursor-pointer" onClick={() => mode !== 'live' && togglePlay()} aria-label={mode === 'playing' ? 'Pause lecture' : 'Play lecture'}>
        {slide && (
          <Scaled w={CANVAS_W} h={CANVAS_H}>
            <SlideCanvas elements={slide.elements} background={slide.background ?? { type: 'solid', color: slide.theme?.backgroundColor }} effects={effects} />
          </Scaled>
        )}
        {showHint && (
          <span className="absolute left-1/2 top-1/2 flex h-20 w-20 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-primary opacity-60 shadow-[0_0_40px_rgba(114,46,209,0.35)] transition-opacity group-hover:opacity-100" style={{ animation: 'breathe 2s ease-in-out infinite' }}>
            <Play size={30} className="ml-1" />
          </span>
        )}
      </button>
      <Whiteboard />
      <CourseEnd />
    </Frame>
  );
}

function Frame({ children, wide }: { children?: React.ReactNode; wide?: boolean }) {
  return (
    <div className="h-full w-full p-3">
      <div className="flex h-full w-full items-center justify-center" style={{ containerType: 'size' }}>
        <div
          className="relative overflow-hidden rounded-lg bg-white text-zinc-900 shadow-2xl ring-1 ring-black/5 dark:ring-white/10"
          style={wide ? { width: '100%', height: '100%' } : { width: 'min(100cqw, calc(100cqh * 16 / 9))', aspectRatio: '16 / 9' }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

function CourseEnd() {
  const open = useClassroom((s) => s.courseEnd);
  const stage = useClassroom((s) => s.stage);
  const quiz = useClassroom((s) => s.quiz);
  const router = useRouter();
  if (!open || !stage) return null;
  let earned = 0;
  let total = 0;
  for (const sc of stage.scenes) {
    if (sc.content.type !== 'quiz') continue;
    const q = quiz[sc.id];
    if (q?.phase !== 'report') continue;
    earned += q.results.reduce((a, r) => a + r.earned, 0);
    total += sc.content.questions.reduce((a, x) => a + (x.points ?? 1), 0);
  }
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="w-[min(420px,90%)] rounded-2xl bg-surface p-7 text-center text-ink shadow-2xl">
        <h2 className="text-xl font-bold">Class complete</h2>
        <p className="mt-1 text-sm text-muted">{stage.name}</p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-surface-2 p-3">
            <div className="text-2xl font-bold tabular-nums">{stage.scenes.length}</div>
            <div className="text-xs text-muted">scenes</div>
          </div>
          <div className="rounded-xl bg-surface-2 p-3">
            <div className="text-2xl font-bold tabular-nums">{total ? `${Math.round((earned / total) * 100)}%` : 'n/a'}</div>
            <div className="text-xs text-muted">quiz score</div>
          </div>
        </div>
        <div className="mt-6 flex justify-center gap-2">
          <button type="button" onClick={() => router.push('/')} className="rounded-lg border border-line px-4 py-2 text-sm font-medium hover:bg-surface-2">
            New class
          </button>
          <button
            type="button"
            onClick={() => {
              ui.set({ courseEnd: false });
              goToScene(0);
            }}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white"
          >
            Start over
          </button>
        </div>
        <button type="button" onClick={() => ui.set({ courseEnd: false })} className="mt-3 text-xs text-muted hover:text-ink">
          Close
        </button>
      </div>
    </div>
  );
}
