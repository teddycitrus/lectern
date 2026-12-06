'use client';
import { useEffect, useRef } from 'react';
import { jumpToSpeech, ui, useClassroom, type Session } from '@/lib/client/store';
import { Book, Message } from '../icons';
import { ACTION_LABEL, Avatar, Dots, findAgent, useAgents } from './parts';

export function ChatPanel() {
  const tab = useClassroom((s) => s.chatTab);
  const liveElsewhere = useClassroom((s) => s.chatTab === 'notes' && !!s.activeSessionId);
  return (
    <aside className="flex h-full w-[320px] shrink-0 flex-col border-l border-line bg-surface/80 backdrop-blur-xl">
      <div className="flex h-11 shrink-0 items-stretch border-b border-line px-2">
        {(['notes', 'chat'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => ui.set({ chatTab: t })}
            className={`relative flex items-center gap-1.5 px-3 text-[13px] font-medium ${tab === t ? 'text-ink' : 'text-muted hover:text-ink'}`}
          >
            {t === 'notes' ? <Book size={14} /> : <Message size={14} />}
            {t === 'notes' ? 'Notes' : 'Chat'}
            {t === 'chat' && liveElsewhere && <span className="absolute right-1 top-2.5 h-1.5 w-1.5 animate-ping rounded-full bg-attention" />}
            {tab === t && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-primary" />}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{tab === 'notes' ? <Notes /> : <Chat />}</div>
    </aside>
  );
}

function Notes() {
  const stage = useClassroom((s) => s.stage);
  const sceneIndex = useClassroom((s) => s.sceneIndex);
  const speechIndex = useClassroom((s) => s.speechIndex);
  const agents = useAgents();
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    active.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [speechIndex, sceneIndex]);
  if (!stage?.scenes.length) return <p className="p-6 text-center text-sm text-muted">No scenes yet</p>;
  return (
    <div className="space-y-3 p-3">
      {stage.scenes.map((sc, si) => {
        const lines = sc.actions.map((a, ai) => ({ a, ai })).filter(({ a }) => a.type === 'speech' || a.type === 'discussion');
        if (!lines.length) return null;
        const current = si === sceneIndex;
        return (
          <section key={sc.id} className={`rounded-xl border p-3 ${current ? 'border-primary/30 bg-primary-soft/40' : 'border-line'}`}>
            <h3 className="mb-2 flex items-baseline gap-2 text-[12px] font-semibold">
              <span className="tabular-nums text-muted">{si + 1}</span>
              <span className="truncate">{sc.title}</span>
            </h3>
            <div className="space-y-1">
              {lines.map(({ a, ai }) => {
                if (a.type === 'discussion')
                  return (
                    <div key={a.id} className="rounded-lg border border-attention/30 bg-attention/10 px-2 py-1.5 text-[12px]">
                      <span className="font-semibold text-attention">{findAgent(agents, a.agentId)?.name ?? 'Discussion'}: </span>
                      {a.topic}
                    </div>
                  );
                if (a.type !== 'speech') return null;
                const isActive = current && ai === speechIndex;
                const who = a.agentId ? findAgent(agents, a.agentId) : undefined;
                return (
                  <button
                    key={a.id}
                    ref={isActive ? active : undefined}
                    type="button"
                    onClick={() => jumpToSpeech(si, ai)}
                    className={`block w-full rounded-md px-2 py-1 text-left text-[12.5px] leading-relaxed transition-colors ${isActive ? 'bg-primary text-white' : 'hover:bg-surface-2'}`}
                  >
                    {who && <span className="font-semibold">{who.name}: </span>}
                    {a.text}
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Chat() {
  const sessions = useClassroom((s) => s.sessions);
  const activeId = useClassroom((s) => s.activeSessionId);
  const end = useRef<HTMLDivElement>(null);
  const last = sessions[sessions.length - 1];
  const lastLen = last ? last.messages.reduce((n, m) => n + m.content.length, 0) : 0;
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [sessions.length, lastLen]);
  if (!sessions.length) return <p className="p-6 text-center text-sm text-muted">No conversations yet</p>;
  return (
    <div className="space-y-3 p-3">
      {sessions.map((s) => (
        <SessionCard key={s.id} s={s} active={s.id === activeId} />
      ))}
      <div ref={end} />
    </div>
  );
}

function SessionCard({ s, active }: { s: Session; active: boolean }) {
  const agents = useAgents();
  return (
    <div className={`rounded-xl border ${active ? 'border-primary/40' : 'border-line'}`}>
      <div className="flex items-center gap-2 border-b border-line/70 px-3 py-2">
        <span className={`h-1.5 w-1.5 rounded-full ${active ? 'animate-pulse bg-ok' : 'bg-zinc-400'}`} />
        <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${s.type === 'qa' ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400' : 'bg-attention/15 text-attention'}`}>{s.type === 'qa' ? 'Q&A' : 'Disc'}</span>
        <span className="truncate text-[12px] font-medium">{s.title}</span>
      </div>
      <div className="space-y-2.5 p-3">
        {s.messages.map((m) => {
          const user = m.role === 'user';
          const agent = user ? undefined : findAgent(agents, m.agentId);
          return (
            <div key={m.id} className={`flex gap-2 ${user ? 'flex-row-reverse' : ''}`}>
              <Avatar agent={agent} size={20} className="mt-0.5" />
              <div className={`min-w-0 max-w-[85%] ${user ? 'items-end' : ''} flex flex-col`}>
                <span className="mb-0.5 text-[9px] font-bold uppercase tracking-wider" style={{ color: user ? 'var(--primary)' : agent?.color }}>
                  {user ? 'You' : (agent?.name ?? 'System')}
                </span>
                <div
                  className={`rounded-xl px-3 py-2 text-[12.5px] leading-relaxed ${
                    user ? 'rounded-tr-sm bg-primary text-white' : agent?.role === 'teacher' ? 'rounded-tl-sm border border-line bg-surface' : m.status === 'failed' ? 'bg-bad/10 text-bad' : 'rounded-tl-sm bg-blue-50 text-zinc-900 dark:bg-blue-950/40 dark:text-zinc-100'
                  }`}
                >
                  {m.content || (m.streaming ? <Dots /> : '')}
                  {m.streaming && m.content && <span className="ml-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-primary align-middle" />}
                </div>
                {m.actions.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {[...new Set(m.actions)].map((a) => (
                      <span key={a} className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] text-muted">
                        {ACTION_LABEL[a] ?? a}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {active && s.busy && !s.messages.some((m) => m.streaming) && <Dots className="ml-7" />}
        {s.status === 'ended' && <div className="pt-1 text-center text-[10px] uppercase tracking-wider text-muted">Ended</div>}
      </div>
    </div>
  );
}
