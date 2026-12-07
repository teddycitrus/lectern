'use client';
import { formatEta } from '@/lib/client/build';

/** Thin progress bar with a phase label and time left. */
export function BuildProgress({
  fraction,
  label,
  etaMs,
  indeterminate,
  compact,
  className = '',
}: {
  fraction: number;
  label: string;
  etaMs?: number | null;
  indeterminate?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const pct = Math.round(Math.max(0, Math.min(1, fraction)) * 100);
  return (
    <div className={`${compact ? '@container ' : ''}${className}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={indeterminate ? undefined : pct} aria-label={label}>
      <div className={`flex items-baseline justify-between gap-3 ${compact ? 'mb-1 text-[11px]' : 'mb-2 text-[12.5px]'}`}>
        <span className={`truncate text-muted ${compact ? '@max-[13rem]:hidden' : ''}`}>{label}</span>
        <span className="shrink-0 tabular-nums text-muted">{indeterminate ? '' : etaMs === undefined ? `${pct}%` : formatEta(etaMs)}</span>
      </div>
      <div className={`relative overflow-hidden rounded-full bg-surface-2 ${compact ? 'h-[3px]' : 'h-1'}`}>
        {indeterminate ? (
          <span className="absolute inset-y-0 w-1/3 rounded-full bg-primary" style={{ animation: 'indeterminate 1.3s ease-in-out infinite' }} />
        ) : (
          <span className="absolute inset-0 origin-left rounded-full bg-primary transition-transform duration-700 ease-[var(--ease-out-expo)]" style={{ transform: `scaleX(${Math.max(0.02, fraction)})` }} />
        )}
      </div>
    </div>
  );
}
