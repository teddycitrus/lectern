'use client';
import type { Agent } from '@/lib/types';
import { Avatar } from './parts';

const ROLE: Record<Agent['role'], string> = { teacher: 'Teacher', assistant: 'Teaching assistant', student: 'Classmate' };

/** First sentence of a persona, capped, so the card stays a glance. */
export function personaLine(persona: string, max = 110): string {
  const first = persona.trim().split(/(?<=[.!?])\s+/)[0] ?? '';
  return first.length > max ? `${first.slice(0, first.lastIndexOf(' ', max - 1))}...` : first;
}

/**
 * Wraps an avatar (or any anchor) with a small info card on hover or focus.
 * align picks which edge the card lines up with so it stays on screen.
 */
export function AgentCard({
  agent,
  children,
  align = 'center',
  side = 'top',
  status,
  focusable = true,
}: {
  focusable?: boolean;
  agent?: Agent;
  children: React.ReactNode;
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'bottom';
  status?: string;
}) {
  if (!agent) return <>{children}</>;
  const pos =
    (side === 'top' ? 'bottom-full mb-2.5 ' : 'top-full mt-2.5 ') +
    (align === 'start' ? 'left-0' : align === 'end' ? 'right-0' : 'left-1/2 -translate-x-1/2');
  return (
    <span className="agent-anchor relative inline-flex rounded-full outline-none focus-visible:ring-2 focus-visible:ring-primary/60" tabIndex={focusable ? 0 : undefined} aria-label={focusable ? `${agent.name}, ${ROLE[agent.role]}` : undefined}>
      {children}
      <span role="tooltip" className={`agent-card absolute z-40 w-60 ${pos}`}>
        <span className="block rounded-xl border border-line bg-surface p-3 text-left shadow-float">
          <span className="flex items-center gap-2.5">
            <Avatar agent={agent} size={32} />
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-semibold text-ink">{agent.name}</span>
              <span className="flex items-center gap-1.5 text-[11.5px] text-muted">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: agent.color }} />
                {ROLE[agent.role]}
                {status && <span className="text-primary-ink">{status}</span>}
              </span>
            </span>
          </span>
          {agent.persona && <span className="mt-2 line-clamp-2 block text-[12px] leading-snug text-muted">{personaLine(agent.persona)}</span>}
        </span>
      </span>
    </span>
  );
}
