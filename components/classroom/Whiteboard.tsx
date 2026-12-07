'use client';
import { useEffect, useState } from 'react';
import { clearBoard, toggleBoard, useClassroom } from '@/lib/client/store';
import { WB_H, WB_W } from '@/lib/whiteboard';
import { Scaled, SlideCanvas } from '../slide/SlideCanvas';
import { Eraser, Pencil, X } from '../icons';

/** Board overlay over the stage. Opens and closes with OpenMAIC's spring-like motion. */
export function Whiteboard() {
  const board = useClassroom((s) => s.board);
  const leaving = useClassroom((s) => s.leaving);
  const [prevOpen, setPrevOpen] = useState(board.open);
  const [closing, setClosing] = useState(false);
  if (prevOpen !== board.open) {
    setPrevOpen(board.open);
    setClosing(!board.open);
  }
  useEffect(() => {
    if (!closing) return;
    const t = setTimeout(() => setClosing(false), 500);
    return () => clearTimeout(t);
  }, [closing]);

  if (!board.open && !closing) return null;
  return (
    <div
      className="absolute inset-3 z-40 flex flex-col overflow-hidden rounded-2xl border-2 border-primary/25 bg-surface text-ink shadow-2xl ring-4 ring-primary/10"
      style={{ animation: closing ? 'board-out 0.5s ease-in both' : 'board-in 0.7s cubic-bezier(0.22,1.3,0.36,1) both' }}
    >
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-3">
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-primary-soft text-primary-ink">
          <Pencil size={14} />
        </span>
        <span className="text-[13px] font-semibold">Whiteboard</span>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" onClick={clearBoard} disabled={!board.elements.length} className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-35">
            <Eraser size={14} /> Clear
          </button>
          <button type="button" onClick={toggleBoard} title="Close whiteboard" aria-label="Close whiteboard" className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-ink">
            <X size={15} />
          </button>
        </div>
      </div>
      <div className="relative min-h-0 flex-1" style={{ backgroundImage: 'radial-gradient(var(--border) 1px, transparent 1px)', backgroundSize: '24px 24px' }}>
        <Scaled w={WB_W} h={WB_H} className="p-3">
          <div className="rounded-lg bg-white shadow-sm ring-1 ring-black/5">
            <SlideCanvas elements={board.elements} width={WB_W} height={WB_H} animate leaving={leaving} background={{ type: 'solid', color: '#ffffff' }} />
          </div>
          {!board.elements.length && <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[15px] text-zinc-400">Empty board</div>}
        </Scaled>
      </div>
    </div>
  );
}
