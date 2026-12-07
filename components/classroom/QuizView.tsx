'use client';
import { useMemo } from 'react';
import katex from 'katex';
import { ask, gradeQuiz, setQuiz, useClassroom, type QuizState } from '@/lib/client/store';
import type { QuizQuestion, Scene } from '@/lib/types';
import { Check, Refresh, X } from '../icons';

/** Render $...$ and $$...$$ with KaTeX; everything else as escaped text. */
function MathText({ text }: { text: string }) {
  const html = useMemo(() => {
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return text
      .split(/(\$\$[^$]+\$\$|\$[^$\n]+\$)/g)
      .map((part) => {
        const m = part.match(/^\$\$([^$]+)\$\$$/) || part.match(/^\$([^$\n]+)\$$/);
        if (!m) return esc(part);
        try {
          return katex.renderToString(m[1], { throwOnError: false, displayMode: part.startsWith('$$') });
        } catch {
          return esc(part);
        }
      })
      .join('');
  }, [text]);
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

const EMPTY: QuizState = { phase: 'cover', answers: {}, results: [] };

export function QuizView({ scene }: { scene: Scene }) {
  const state = useClassroom((s) => s.quiz[scene.id]) ?? EMPTY;
  if (scene.content.type !== 'quiz') return null;
  const qs = scene.content.questions;
  const total = qs.reduce((a, q) => a + (q.points ?? 1), 0);

  if (state.phase === 'cover')
    return (
      <div className="flex h-full flex-col items-center justify-center gap-5 p-8 text-center">
        <h2 className="text-2xl font-bold">{scene.title}</h2>
        <p className="text-sm text-muted">
          {qs.length} questions, {total} pts
        </p>
        <button type="button" onClick={() => setQuiz(scene.id, { phase: 'answering' })} className="rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-primary/25 transition-transform hover:scale-105">
          Start quiz
        </button>
      </div>
    );

  if (state.phase === 'grading')
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <span className="h-8 w-8 animate-spin rounded-full border-2 border-primary/25 border-t-primary" />
        <p className="text-sm font-medium">Grading</p>
      </div>
    );

  const answered = qs.filter((q) => {
    const a = state.answers[q.id];
    return Array.isArray(a) ? a.length > 0 : !!String(a ?? '').trim();
  }).length;
  const report = state.phase === 'report';
  const byId = new Map(state.results.map((r) => [r.questionId, r]));
  const score = state.results.reduce((a, r) => a + r.earned, 0);
  const pct = total ? Math.round((score / total) * 100) : 0;
  const wrong = state.results.filter((r) => r.status !== 'correct').length;

  return (
    <div className="flex h-full flex-col">
      <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-surface/95 px-5 py-3 backdrop-blur">
        {report ? (
          <>
            <ScoreRing pct={pct} />
            <div>
              <div className="text-lg font-bold tabular-nums">
                {score} / {total}
              </div>
              <div className="text-xs text-muted">
                {state.results.length - wrong} correct, {wrong} to review
              </div>
            </div>
            <div className="ml-auto flex gap-2">
              {wrong > 0 && (
                <button type="button" onClick={() => ask('Can you walk me through the questions I got wrong?')} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white">
                  Go over my mistakes
                </button>
              )}
              <button type="button" onClick={() => setQuiz(scene.id, { phase: 'answering', answers: {}, results: [] })} className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs font-medium hover:bg-surface-2">
                <Refresh size={13} /> Retry
              </button>
            </div>
          </>
        ) : (
          <>
            <span className="text-sm font-semibold tabular-nums">
              {answered} / {qs.length} answered
            </span>
            <button type="button" disabled={answered < qs.length} onClick={() => gradeQuiz(scene)} className="ml-auto rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-40">
              Submit
            </button>
          </>
        )}
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        {qs.map((q, i) => (
          <QuestionCard key={q.id} q={q} index={i} sceneId={scene.id} value={state.answers[q.id]} result={byId.get(q.id)} report={report} />
        ))}
      </div>
    </div>
  );
}

function ScoreRing({ pct }: { pct: number }) {
  const r = 20;
  const c = 2 * Math.PI * r;
  const color = pct >= 80 ? 'var(--ok)' : pct >= 60 ? 'var(--attention)' : 'var(--bad)';
  return (
    <svg width={52} height={52} className="-rotate-90">
      <circle cx={26} cy={26} r={r} fill="none" stroke="var(--border)" strokeWidth={5} />
      <circle cx={26} cy={26} r={r} fill="none" stroke={color} strokeWidth={5} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} style={{ transition: 'stroke-dashoffset 1s ease-out' }} />
      <text x={26} y={30} textAnchor="middle" fontSize={12} fontWeight={700} fill="currentColor" transform="rotate(90 26 26)">
        {pct}%
      </text>
    </svg>
  );
}

function QuestionCard({
  q,
  index,
  sceneId,
  value,
  result,
  report,
}: {
  q: QuizQuestion;
  index: number;
  sceneId: string;
  value: string | string[] | undefined;
  result?: QuizState['results'][number];
  report: boolean;
}) {
  const setAnswer = (v: string | string[]) => {
    const cur = useClassroom.getState().quiz[sceneId] ?? EMPTY;
    setQuiz(sceneId, { answers: { ...cur.answers, [q.id]: v } });
  };
  const accent = !report ? 'var(--primary)' : result?.status === 'correct' ? 'var(--ok)' : result?.status === 'partial' ? 'var(--attention)' : 'var(--bad)';
  const picked = new Set(Array.isArray(value) ? value : value ? [value] : []);
  const correct = new Set(q.answer ?? []);
  return (
    <div className="relative overflow-hidden rounded-xl border border-line bg-surface p-4 pl-5">
      <span className="absolute inset-y-0 left-0 w-1" style={{ background: accent }} />
      <div className="mb-3 flex gap-3">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-surface-2 text-xs font-bold">{index + 1}</span>
        <div className="flex-1">
          <div className="text-[15px] font-medium leading-relaxed">
            <MathText text={q.question} />
          </div>
          <div className="mt-0.5 text-[11px] text-muted">
            {q.type === 'single' ? 'Single choice' : q.type === 'multiple' ? 'Select all that apply' : 'Short answer'}, {q.points ?? 1} pts
          </div>
        </div>
      </div>
      {q.type === 'short_answer' ? (
        report ? (
          <div className="space-y-2">
            <div className="rounded-lg bg-surface-2 p-3 text-sm">{String(value ?? '')}</div>
            {result?.aiComment && (
              <div className="rounded-lg bg-primary-soft p-3 text-sm">
                <span className="font-semibold text-primary-ink">
                  Feedback ({result.earned}/{q.points ?? 1})
                </span>
                <p className="mt-1">{result.aiComment}</p>
              </div>
            )}
          </div>
        ) : (
          <textarea value={String(value ?? '')} onChange={(e) => setAnswer(e.target.value)} rows={4} className="w-full resize-y rounded-lg border border-line bg-surface p-3 text-sm outline-none focus:border-primary" placeholder="Your answer" />
        )
      ) : (
        <div className="grid gap-2">
          {q.options?.map((o) => {
            const sel = picked.has(o.value);
            const isRight = report && correct.has(o.value);
            const isWrong = report && sel && !correct.has(o.value);
            return (
              <button
                key={o.value}
                type="button"
                disabled={report}
                onClick={() => {
                  if (q.type === 'single') setAnswer(o.value);
                  else setAnswer(sel ? [...picked].filter((v) => v !== o.value) : [...picked, o.value]);
                }}
                className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors ${
                  isRight ? 'border-ok bg-ok/10' : isWrong ? 'border-bad bg-bad/10' : sel ? 'border-primary bg-primary-soft' : report ? 'border-line opacity-60' : 'border-line hover:border-primary/50'
                }`}
              >
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center text-xs font-bold ${q.type === 'single' ? 'rounded-full' : 'rounded-md'} ${sel ? 'bg-primary text-white' : 'bg-surface-2'}`}>
                  {q.type === 'multiple' && sel ? <Check size={13} /> : o.value}
                </span>
                <span className="flex-1">
                  <MathText text={o.label} />
                </span>
                {isRight && <Check size={16} className="text-ok" />}
                {isWrong && <X size={16} className="text-bad" />}
              </button>
            );
          })}
        </div>
      )}
      {report && q.analysis && (
        <div className="mt-3 rounded-lg bg-surface-2 p-3 text-[13px] leading-relaxed">
          <MathText text={q.analysis} />
        </div>
      )}
    </div>
  );
}
