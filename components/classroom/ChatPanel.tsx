'use client';
import { useEffect, useRef } from 'react';
import { jumpToSpeech, ui, useClassroom, type Session } from '@/lib/client/store';
import type { Agent } from '@/lib/types';
import { Book, Hand, Message } from '../icons';
import { ACTION_LABEL, Avatar, Dots, findAgent, useAgents } from './parts';

export function ChatPanel() {
  const tab = useClassroom((s) => s.chatTab);
  const liveElsewhere = useClassroom((s) => s.chatTab === 'notes' && !!s.activeSessionId);
  return (
    <aside className="flex h-full w-[360px] shrink-0 flex-col border-l border-line bg-surface">
      <div className="flex h-12 shrink-0 items-center gap-1 border-b border-line px-3" role="tablist">
        {(['notes', 'chat'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => ui.set({ chatTab: t })}
            className={`relative flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition-colors ${tab === t ? 'bg-surface-2 text-ink' : 'text-muted hover:text-ink'}`}
          >
            {t === 'notes' ? <Book size={15} /> : <Message size={15} />}
            {t === 'notes' ? 'Notes' : 'Chat'}
            {t === 'chat' && liveElsewhere && <span className="ml-0.5 h-1.5 w-1.5 animate-pulse rounded-full bg-attention" aria-label="Live conversation" />}
          </button>
        ))}
      </div>
      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto">{tab === 'notes' ? <Notes /> : <Chat />}</div>
    </aside>
  );
}

function Empty({ icon, title, hint }: { icon: React.ReactNode; title: string; hint: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-10 text-center">
      <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-surface-2 text-muted">{icon}</span>
      <p className="text-[14px] font-medium">{title}</p>
      <p className="mt-1 text-[13px] leading-relaxed text-muted">{hint}</p>
    </div>
  );
}

function Notes() {
  const stage = useClassroom((s) => s.stage);
  const sceneIndex = useClassroom((s) => s.sceneIndex);
  const speechIndex = useClassroom((s) => s.speechIndex);
  const agents = useAgents();
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    active.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [speechIndex, sceneIndex]);
  if (!stage?.scenes.length) return <Empty icon={<Book size={18} />} title="No notes yet" hint="The lecture transcript shows up here as scenes are built." />;
  return (
    <div className="pb-10">
      {stage.scenes.map((sc, si) => {
        const lines = sc.actions.map((a, ai) => ({ a, ai })).filter(({ a }) => a.type === 'speech' || a.type === 'discussion');
        if (!lines.length) return null;
        const current = si === sceneIndex;
        let lastSpeaker: string | undefined;
        return (
          <section key={sc.id} aria-current={current ? 'true' : undefined}>
            <h3 className="sticky top-0 z-10 flex items-baseline gap-2.5 border-b border-line/60 bg-surface/95 px-5 py-2.5 backdrop-blur">
              <span className={`text-[12px] font-medium tabular-nums ${current ? 'text-primary-ink' : 'text-muted'}`}>{String(si + 1).padStart(2, '0')}</span>
              <span className={`truncate text-[13.5px] font-semibold ${current ? 'text-ink' : 'text-ink/80'}`}>{sc.title}</span>
            </h3>
            <div className="space-y-0.5 px-2.5 py-2">
              {lines.map(({ a, ai }) => {
                if (a.type === 'discussion') {
                  const who = findAgent(agents, a.agentId);
                  lastSpeaker = undefined;
                  return (
                    <div key={a.id} className="mx-2.5 my-2 flex gap-2.5 rounded-lg bg-attention/[0.08] px-3 py-2.5 text-[13.5px] leading-relaxed">
                      <Hand size={14} className="mt-1 shrink-0 text-attention" />
                      <span>
                        <span className="font-medium">{who?.name ?? 'A classmate'} asks </span>
                        <span className="text-ink/85">{a.topic}</span>
                      </span>
                    </div>
                  );
                }
                if (a.type !== 'speech') return null;
                const isActive = current && ai === speechIndex;
                const who = a.agentId ? findAgent(agents, a.agentId) : undefined;
                const showName = who && who.id !== lastSpeaker;
                lastSpeaker = who?.id ?? lastSpeaker;
                return (
                  <button
                    key={a.id}
                    ref={isActive ? active : undefined}
                    type="button"
                    onClick={() => jumpToSpeech(si, ai)}
                    aria-current={isActive ? 'true' : undefined}
                    className={`relative block w-full rounded-lg py-2 pl-5 pr-3 text-left text-[14px] leading-[1.65] transition-colors ${isActive ? 'bg-primary-soft text-ink' : 'text-ink/85 hover:bg-surface-2/70'}`}
                  >
                    <span className={`absolute bottom-2 left-2 top-2 w-[3px] rounded-full transition-colors ${isActive ? 'bg-primary' : 'bg-transparent'}`} />
                    {showName && <span className="mb-0.5 block text-[12px] font-medium" style={{ color: who.color }}>{who.name}</span>}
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
  if (!sessions.length) return <Empty icon={<Message size={18} />} title="No questions yet" hint="Type a question under the slide. The answer and any board work land here." />;
  return (
    <div className="pb-6">
      {sessions.map((s) => (
        <Thread key={s.id} s={s} active={s.id === activeId} />
      ))}
      <div ref={end} />
    </div>
  );
}

function Thread({ s, active }: { s: Session; active: boolean }) {
  const agents = useAgents();
  return (
    <section className="border-b border-line/60 last:border-b-0">
      <header className="flex items-center gap-2 px-5 pb-1 pt-4">
        <span className={`text-[12px] font-medium ${s.type === 'qa' ? 'text-primary-ink' : 'text-attention'}`}>{s.type === 'qa' ? 'Question' : 'Discussion'}</span>
        <span className="min-w-0 truncate text-[12px] text-muted">{s.title}</span>
        {active && <span className="ml-auto h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-ok" aria-label="Live" />}
      </header>
      <div className="space-y-4 px-5 py-3">
        {s.messages.map((m) => (m.role === 'user' ? <UserMsg key={m.id} text={m.content} /> : <AgentMsg key={m.id} agent={findAgent(agents, m.agentId)} m={m} />))}
        {active && s.busy && !s.messages.some((m) => m.streaming) && <Dots className="ml-8" />}
      </div>
      {s.status === 'ended' && (
        <div className="flex items-center gap-3 px-5 pb-4 text-[11.5px] text-muted">
          <span className="h-px flex-1 bg-line" />
          Ended
          <span className="h-px flex-1 bg-line" />
        </div>
      )}
    </section>
  );
}

function UserMsg({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <p className="max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-[14px] leading-[1.55] text-white">{text}</p>
    </div>
  );
}

function AgentMsg({ agent, m }: { agent?: Agent; m: Session['messages'][number] }) {
  const actions = [...new Set(m.actions)];
  return (
    <div className="flex gap-2.5">
      <Avatar agent={agent} size={24} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <div className="mb-0.5 text-[12.5px] font-medium" style={{ color: agent?.color }}>
          {agent?.name ?? 'Class'}
        </div>
        <div className={`whitespace-pre-wrap text-[14px] leading-[1.65] ${m.status === 'failed' ? 'text-bad' : 'text-ink/90'}`}>
          {m.content || (m.streaming ? <Dots /> : '')}
          {m.streaming && m.content && <span className="ml-0.5 inline-block h-[1.05em] w-[2px] animate-pulse bg-primary align-text-bottom" />}
        </div>
        {actions.length > 0 && (
          <div className="mt-1.5 text-[11.5px] text-muted">
            On the board: {actions.map((a) => ACTION_LABEL[a] ?? a).filter((l) => l !== 'Board').join(', ') || 'opened'}
          </div>
        )}
      </div>
    </div>
  );
}
