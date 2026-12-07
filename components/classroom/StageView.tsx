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
        <div className="flex h-full flex-col justify-end gap-3 bg-surface p-[6%]">
          <span className="h-5 w-2/3 animate-pulse rounded-md bg-surface-2" />
          <span className="h-3 w-1/2 animate-pulse rounded-md bg-surface-2" />
          <div className="mt-4 grid flex-1 grid-cols-3 gap-4">
            {[0, 1, 2].map((i) => (
              <span key={i} className="animate-pulse rounded-lg bg-surface-2" style={{ animationDelay: `${i * 120}ms` }} />
            ))}
          </div>
        </div>
      </Frame>
    );
  if (!scene) return <Frame />;

  if (scene.type === 'quiz')
    return (
      <Frame themed>
        <div key={scene.id} className="scene-in h-full overflow-hidden">
          <QuizView scene={scene} />
        </div>
        <Whiteboard />
        <CourseEnd />
      </Frame>
    );

  if (scene.type === 'interactive')
    return (
      <Frame wide>
        <div key={scene.id} className="scene-in h-full w-full">
          <InteractiveView scene={scene} />
        </div>
        <Whiteboard />
        <CourseEnd />
      </Frame>
    );

  const slide = scene.content.type === 'slide' ? scene.content.canvas : null;
  const showHint = mode !== 'playing' && mode !== 'live' && !boardOpen;
  return (
    <Frame progress>
      <button type="button" className="group absolute inset-0 cursor-pointer" onClick={() => mode !== 'live' && togglePlay()} aria-label={mode === 'playing' ? 'Pause lecture' : 'Play lecture'}>
        {slide && (
          <div key={scene.id} className="scene-in absolute inset-0">
            <Scaled w={CANVAS_W} h={CANVAS_H}>
              <SlideCanvas elements={slide.elements} background={slide.background ?? { type: 'solid', color: slide.theme?.backgroundColor }} effects={effects} enter />
            </Scaled>
          </div>
        )}
        <span
          className={`absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-zinc-950/70 text-white shadow-float backdrop-blur-md transition-[opacity,transform] duration-300 ease-[var(--ease-out-expo)] group-hover:scale-105 group-active:scale-95 ${showHint ? 'opacity-90' : 'pointer-events-none scale-90 opacity-0'}`}
        >
          <Play size={26} className="ml-1" />
        </span>
      </button>
      <Whiteboard />
      <CourseEnd />
    </Frame>
  );
}

/** Slides and widgets are always drawn on white; quizzes are app UI and follow the theme. */
function Frame({ children, wide, progress, themed }: { children?: React.ReactNode; wide?: boolean; progress?: boolean; themed?: boolean }) {
  return (
    <div className="h-full w-full px-5 pb-4 pt-1">
      <div className="flex h-full w-full items-center justify-center" style={{ containerType: 'size' }}>
        <div
          className={`relative overflow-hidden rounded-xl shadow-float ring-1 ring-black/[0.06] dark:ring-white/10 ${themed ? 'bg-bg text-ink' : 'bg-white text-zinc-900'}`}
          style={wide ? { width: '100%', height: '100%' } : { width: 'min(100cqw, calc(100cqh * 16 / 9))', aspectRatio: '16 / 9' }}
        >
          {children}
          {progress && <SceneProgress />}
        </div>
      </div>
    </div>
  );
}

/** Where the lecture is within this scene. */
function SceneProgress() {
  const f = useClassroom((s) => {
    const n = s.stage?.scenes[s.sceneIndex]?.actions.length ?? 0;
    return n ? Math.min(1, (s.sceneDone ? n : s.actionIndex) / n) : 0;
  });
  return (
    <span className="pointer-events-none absolute inset-x-0 bottom-0 z-30 h-[3px] bg-black/[0.04]">
      <span className="absolute inset-0 origin-left bg-primary/80 transition-transform duration-700 ease-[var(--ease-out-expo)]" style={{ transform: `scaleX(${f})` }} />
    </span>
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
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-zinc-950/40 backdrop-blur-sm" style={{ animation: 'fade-in 0.3s both' }}>
      <div className="pop-in w-[min(420px,90%)] rounded-2xl border border-line bg-surface p-7 text-center text-ink shadow-float">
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
