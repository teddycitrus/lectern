'use client';
/* eslint-disable @next/next/no-img-element */
import type { Agent } from '@/lib/types';
import { useClassroom } from '@/lib/client/store';

export function useAgents() {
  return useClassroom((s) => s.stage?.agents ?? []);
}

export function findAgent(agents: Agent[], id?: string): Agent | undefined {
  if (!id) return agents.find((a) => a.role === 'teacher') ?? agents[0];
  return agents.find((a) => a.id === id);
}

export function Avatar({ agent, size = 36, ring, dim, className = '' }: { agent?: Agent; size?: number; ring?: string; dim?: boolean; className?: string }) {
  const src = agent?.avatar || '/avatars/user.png';
  return (
    <span
      className={`relative inline-block shrink-0 overflow-hidden rounded-full bg-surface-2 transition-all duration-300 ${dim ? 'opacity-50 grayscale' : ''} ${className}`}
      style={{ width: size, height: size, boxShadow: ring ? `0 0 0 2px var(--surface), 0 0 0 4px ${ring}` : undefined }}
    >
      {src.startsWith('/') || src.startsWith('http') || src.startsWith('data:') ? (
        <img src={src} alt={agent?.name ?? 'You'} className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full w-full items-center justify-center" style={{ fontSize: size * 0.55 }}>
          {src}
        </span>
      )}
    </span>
  );
}

export function IconButton({
  onClick,
  title,
  active,
  disabled,
  children,
  className = '',
}: {
  onClick?: () => void;
  title: string;
  active?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-7 min-w-7 items-center justify-center rounded-md px-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:pointer-events-none disabled:opacity-35 ${active ? 'bg-primary-soft text-primary-ink hover:bg-primary-soft hover:text-primary-ink' : ''} ${className}`}
    >
      {children}
    </button>
  );
}

export function Dots({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      {[0, 1, 2].map((i) => (
        <span key={i} className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" style={{ animationDelay: `${i * 150}ms` }} />
      ))}
    </span>
  );
}

export const ACTION_LABEL: Record<string, string> = {
  spotlight: 'Spotlight',
  laser: 'Laser',
  wb_open: 'Board',
  wb_close: 'Board closed',
  wb_clear: 'Board cleared',
  wb_delete: 'Erase',
  wb_draw_text: 'Text',
  wb_draw_shape: 'Shape',
  wb_draw_chart: 'Chart',
  wb_draw_latex: 'Formula',
  wb_draw_table: 'Table',
  wb_draw_line: 'Arrow',
  wb_draw_code: 'Code',
  wb_edit_code: 'Code edit',
};
