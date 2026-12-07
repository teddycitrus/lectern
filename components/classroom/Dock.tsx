'use client';
import { useEffect, useRef, useState } from 'react';
import {
  ask,
  cycleSpeed,
  endSession,
  goToScene,
  joinProactive,
  pause,
  skipProactive,
  stopTurn,
  toggleBoard,
  togglePlay,
  toggleProactivePause,
  T,
  ui,
  useClassroom,
} from '@/lib/client/store';
import type { Agent } from '@/lib/types';
import { ChevronLeft, ChevronRight, Hand, Maximize, Minimize, PanelLeft, PanelRight, Pause, Pencil, Play, Repeat, Send, X } from '../icons';
import { Avatar, Dots, findAgent, IconButton, useAgents } from './parts';
import { AgentCard } from './AgentCard';

export function Dock() {
  return (
    <div className="shrink-0 border-t border-line bg-surface">
      <Toolbar />
      <Roundtable />
    </div>
  );
}

function Toolbar() {
  const s = useClassroom();
  const total = s.stage?.scenes.length ?? 0;
  const outlineTotal = Math.max(total, s.stage?.outlines.length ?? 0);
  const sess = s.sessions.find((x) => x.id === s.activeSessionId);
  const live = s.mode === 'live' && sess;
  return (
    <div className="flex h-10 items-center gap-2 border-b border-line/60 px-3">
      <div className="flex w-40 items-center gap-2">
        <IconButton title="Toggle scenes" active={s.sidebarOpen} onClick={() => ui.set({ sidebarOpen: !s.sidebarOpen })}>
          <PanelLeft size={15} />
        </IconButton>
        <span className="text-[11px] tabular-nums text-muted">
          {total ? s.sceneIndex + 1 : 0} / {outlineTotal}
        </span>
      </div>
      <div className="mx-auto flex h-8 items-center gap-0.5 rounded-full border border-line bg-bg/60 px-1.5">
        <IconButton title="Playback speed" onClick={cycleSpeed} active={s.speed !== 1} className="w-11 text-[11px] font-semibold tabular-nums">
          {s.speed}x
        </IconButton>
        <span className="mx-1 h-4 w-px bg-line" />
        <IconButton title="Previous scene" disabled={s.sceneIndex === 0} onClick={() => goToScene(s.sceneIndex - 1)}>
          <ChevronLeft size={16} />
        </IconButton>
        {live ? (
          <button type="button" onClick={() => endSession('user_stopped')} className="mx-1 inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-bad/10 px-2.5 text-[11px] font-semibold text-bad hover:bg-bad/15">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-bad" />
            {sess.type === 'discussion' ? 'End discussion' : 'End Q&A'}
          </button>
        ) : (
          <IconButton title={s.mode === 'playing' ? 'Pause' : 'Play'} active={s.mode === 'playing'} onClick={togglePlay} disabled={!total}>
            {s.mode === 'playing' ? <Pause size={14} /> : <Play size={14} />}
          </IconButton>
        )}
        <IconButton title="Next scene" disabled={!total || (s.sceneIndex >= total - 1 && s.stage?.status === 'generating')} onClick={() => goToScene(s.sceneIndex + 1)}>
          <ChevronRight size={16} />
        </IconButton>
        <span className="mx-1 h-4 w-px bg-line" />
        <IconButton title={s.autoPlay ? 'Stop auto-play' : 'Auto-play'} active={s.autoPlay} onClick={() => ui.set({ autoPlay: !s.autoPlay })}>
          <Repeat size={14} />
        </IconButton>
        <IconButton title="Whiteboard" active={s.board.open} onClick={toggleBoard} className="relative">
          <Pencil size={14} />
          {s.board.elements.length > 0 && !s.board.open && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary" />}
        </IconButton>
      </div>
      <div className="flex w-40 items-center justify-end gap-1">
        <IconButton
          title={s.fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          onClick={() => {
            if (document.fullscreenElement) void document.exitFullscreen();
            else void document.documentElement.requestFullscreen();
          }}
        >
          {s.fullscreen ? <Minimize size={14} /> : <Maximize size={14} />}
        </IconButton>
        <IconButton title="Toggle notes and chat" active={s.chatOpen} onClick={() => ui.set({ chatOpen: !s.chatOpen })}>
          <PanelRight size={15} />
        </IconButton>
      </div>
    </div>
  );
}

/** Reveals lecture text word by word over revealMs; live text streams as-is. */
function RevealText({ text, ms }: { text: string; ms?: number }) {
  const words = text.split(/(\s+)/);
  const [n, setN] = useState(ms ? 0 : words.length);
  const count = words.length;
  useEffect(() => {
    if (!ms) return;
    const step = Math.max(16, ms / Math.max(1, count));
    const t = setInterval(() => setN((x) => (x >= count ? x : x + 1)), step);
    return () => clearInterval(t);
  }, [ms, count]);
  const shown = ms ? n : count;
  return (
    <>
      <span>{words.slice(0, shown).join('')}</span>
      <span className="opacity-0">{words.slice(shown).join('')}</span>
    </>
  );
}

function Bubble() {
  const bubble = useClassroom((s) => s.bubble);
  const agents = useAgents();
  const sess = useClassroom((s) => s.sessions.find((x) => x.id === s.activeSessionId));
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [bubble?.text]);
  const thinking = sess?.busy && sess.thinking;
  if (thinking && (!bubble || bubble.source !== 'live' || !bubble.streaming)) {
    const who = thinking.agentId ? findAgent(agents, thinking.agentId) : undefined;
    return (
      <div className="flex items-center gap-2.5 px-1 py-2 text-[13.5px] text-muted pop-in">
        <Dots />
        {who ? `${who.name} is thinking` : 'Thinking'}
      </div>
    );
  }
  if (!bubble) return null;
  const isUser = bubble.source === 'user';
  const agent = isUser ? undefined : findAgent(agents, bubble.agentId);
  const isTeacher = !isUser && agent?.role === 'teacher';
  return (
    <div key={bubble.key} className={`pop-in flex w-full flex-col ${isUser ? 'items-end' : 'items-start'}`}>
      <span className="mb-1 flex items-center gap-1.5 px-1 text-[12px] font-medium text-muted">
        {!isUser && <span className="h-1.5 w-1.5 rounded-full" style={{ background: agent?.color }} />}
        {isUser ? 'You' : agent?.name}
        {!isUser && !isTeacher && agent && <span className="text-muted/70">{agent.role === 'assistant' ? 'TA' : 'Classmate'}</span>}
      </span>
      <div
        ref={ref}
        className={`scroll-quiet max-h-[118px] max-w-full overflow-y-auto rounded-2xl px-4 py-2.5 text-[15.5px] leading-[1.6] ${
          isUser ? 'rounded-tr-md bg-primary text-white' : isTeacher ? 'rounded-tl-md bg-surface-2/70 text-ink' : 'rounded-tl-md border border-line bg-surface text-ink'
        }`}
        style={!isUser && !isTeacher && agent ? { borderLeft: `3px solid ${agent.color}` } : undefined}
      >
        {bubble.source === 'lecture' ? <RevealText key={bubble.key} text={bubble.text} ms={bubble.revealMs} /> : bubble.text}
        {bubble.streaming && <span className="ml-1 inline-block h-[1.1em] w-[2px] animate-pulse bg-primary align-text-bottom" />}
      </div>
    </div>
  );
}

function AskBox() {
  const [text, setText] = useState('');
  const sess = useClassroom((s) => s.sessions.find((x) => x.id === s.activeSessionId));
  const open = useClassroom((s) => s.inputOpen);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (open) ref.current?.focus();
  }, [open]);
  const busy = !!sess?.busy;
  const send = (t: string) => {
    if (!t.trim() || busy) return;
    ask(t);
    setText('');
  };
  const cue = sess?.cue;
  return (
    <div className="w-full">
      {cue && !busy && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          {cue.options?.map((o, i) => (
            <button key={o} type="button" onClick={() => send(o)} className="pop-in rounded-full border border-primary/25 bg-primary-soft px-3 py-1 text-[12.5px] font-medium text-primary-ink transition-colors hover:border-primary/60 active:scale-[0.98]" style={{ animationDelay: `${i * 40}ms` }}>
              {o}
            </button>
          ))}
          {sess?.type === 'qa' && (
            <button type="button" onClick={() => endSession('back_to_lesson', true)} className="rounded-full border border-line px-3 py-1 text-[12.5px] text-muted transition-colors hover:text-ink active:scale-[0.98]">
              Back to the lesson
            </button>
          )}
        </div>
      )}
      <div className="flex items-end gap-2 rounded-xl border border-line bg-bg/50 px-3 py-1.5 transition-colors focus-within:border-primary/60 focus-within:bg-surface">
        <textarea
          ref={ref}
          rows={1}
          value={text}
          onFocus={() => {
            ui.set({ inputOpen: true });
            if (useClassroom.getState().mode === 'playing') pause();
          }}
          onBlur={() => ui.set({ inputOpen: false })}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send(text);
            }
            if (e.key === 'Escape') (e.target as HTMLTextAreaElement).blur();
          }}
          placeholder={cue?.prompt || 'Ask a question'}
          className="max-h-24 min-h-[28px] flex-1 resize-none bg-transparent py-1 text-[14px] outline-none placeholder:text-muted"
        />
        {busy ? (
          <button type="button" onClick={stopTurn} title="Stop" aria-label="Stop" className="mb-0.5 flex h-7 w-7 items-center justify-center rounded-lg bg-surface-2 text-ink">
            <X size={14} />
          </button>
        ) : (
          <button type="button" onClick={() => send(text)} disabled={!text.trim()} title="Send" aria-label="Send" className="mb-0.5 flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-white transition-[opacity,transform] active:scale-95 disabled:opacity-30">
            <Send size={13} />
          </button>
        )}
      </div>
    </div>
  );
}

function ProactiveCard({ agent }: { agent?: Agent }) {
  const p = useClassroom((s) => s.proactive);
  if (!p) return null;
  return <ProactiveCardInner key={p.key} agent={agent} p={p} />;
}

function ProactiveCardInner({ agent, p }: { agent?: Agent; p: NonNullable<ReturnType<typeof useClassroom.getState>['proactive']> }) {
  const [left, setLeft] = useState(T.proactiveAutoSkip);
  useEffect(() => {
    if (p.paused) return;
    const t = setInterval(() => setLeft((x) => x - 100), 100);
    return () => clearInterval(t);
  }, [p.paused]);
  useEffect(() => {
    if (left <= 0) skipProactive();
  }, [left]);
  return (
    <div className="pop-in absolute bottom-full right-0 z-50 mb-3 w-72 overflow-hidden rounded-xl border border-line bg-surface shadow-float">
      <div className="h-[3px] bg-surface-2">
        <div className="h-full origin-left bg-attention transition-transform duration-100 ease-linear" style={{ transform: `scaleX(${Math.max(0, left) / T.proactiveAutoSkip})`, opacity: p.paused ? 0.4 : 1 }} />
      </div>
      <div className="p-3.5">
        <div className="mb-2 flex items-center gap-2">
          <Avatar agent={agent} size={24} />
          <span className="text-[13px] font-semibold">{agent?.name ?? 'A classmate'}</span>
          <span className="inline-flex items-center gap-1 text-[12px] text-attention">
            <Hand size={12} /> has a question
          </span>
          <span className="ml-auto text-[11px] tabular-nums text-muted">{Math.ceil(Math.max(0, left) / 1000)}s</span>
        </div>
        <p className="text-[14px] font-medium leading-snug">{p.action.topic}</p>
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={joinProactive} className="flex-1 rounded-lg bg-primary py-1.5 text-[13px] font-semibold text-white transition-transform active:scale-[0.98]">
            Join
          </button>
          <button type="button" onClick={toggleProactivePause} title={p.paused ? 'Resume countdown' : 'Pause countdown'} aria-label={p.paused ? 'Resume countdown' : 'Pause countdown'} className="flex h-8 w-8 items-center justify-center rounded-lg border border-line">
            {p.paused ? <Play size={12} /> : <Pause size={12} />}
          </button>
          <button type="button" onClick={skipProactive} className="rounded-lg border border-line px-3 text-[13px] text-muted hover:text-ink">
            Skip
          </button>
        </div>
      </div>
    </div>
  );
}

function Roundtable() {
  const agents = useAgents();
  const bubble = useClassroom((s) => s.bubble);
  const mode = useClassroom((s) => s.mode);
  const proactive = useClassroom((s) => s.proactive);
  const sess = useClassroom((s) => s.sessions.find((x) => x.id === s.activeSessionId));
  const teacher = agents.find((a) => a.role === 'teacher') ?? agents[0];
  const others = agents.filter((a) => a !== teacher);
  const speakingId = bubble && bubble.source !== 'user' && (mode === 'playing' || bubble.streaming) ? (bubble.agentId ?? teacher?.id) : undefined;
  const thinkingId = sess?.busy ? sess.thinking?.agentId : undefined;
  const cued = !!sess?.cue && !sess.busy;
  return (
    <div className="flex items-stretch gap-4 px-4 py-3" style={{ minHeight: 150 }}>
      <div className="flex w-20 shrink-0 flex-col items-center justify-center gap-1.5">
        <AgentCard agent={teacher} align="start" status={speakingId === teacher?.id ? 'Speaking' : undefined}>
          <span className="relative">
            <Avatar agent={teacher} size={52} ring={speakingId === teacher?.id ? 'var(--primary)' : undefined} className={speakingId === teacher?.id ? 'scale-105' : ''} />
            {speakingId === teacher?.id && <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-surface bg-ok" />}
          </span>
        </AgentCard>
        <span className="max-w-full truncate text-[11.5px] font-medium text-muted">{teacher?.name}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
        <div className="min-h-[60px]">
          <Bubble />
        </div>
        <AskBox />
      </div>
      <div className="relative flex w-36 shrink-0 flex-col justify-between lg:w-56">
        <ProactiveCard agent={proactive ? findAgent(agents, proactive.action.agentId) : undefined} />
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {others.map((a) => {
            const speaking = speakingId === a.id;
            const thinking = thinkingId === a.id;
            const raising = proactive?.action.agentId === a.id;
            return (
              <AgentCard key={a.id} agent={a} align="end" status={speaking ? 'Speaking' : thinking ? 'Thinking' : raising ? 'Hand raised' : undefined}>
                <span className="relative">
                  <Avatar agent={a} size={36} dim={!speaking && !thinking && !raising} ring={speaking ? 'var(--primary)' : raising ? 'var(--attention)' : undefined} className={`hover:opacity-100 hover:grayscale-0 ${speaking ? 'scale-110' : ''}`} />
                  {thinking && <span className="absolute -inset-1 animate-spin rounded-full border-2 border-transparent border-t-primary" />}
                  {speaking && <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-surface bg-ok" />}
                  {raising && (
                    <span className="absolute -right-1 -top-2 flex h-4 w-4 items-center justify-center rounded-full bg-surface text-attention">
                      <Hand size={11} />
                    </span>
                  )}
                </span>
              </AgentCard>
            );
          })}
        </div>
        <div className="flex items-center justify-end gap-2">
          {cued && <span className="text-[12px] font-medium text-attention">Your turn</span>}
          <button type="button" onClick={() => ui.set({ inputOpen: true })} title="Ask a question" aria-label="Ask a question" className="rounded-full">
            <Avatar size={44} ring={cued ? 'var(--attention)' : undefined} className={cued ? 'animate-pulse' : ''} />
          </button>
        </div>
      </div>
    </div>
  );
}
