'use client';
import { useEffect, useRef, useState } from 'react';
import { uploadFiles } from '@/lib/client/upload';
import { BuildProgress } from '../BuildProgress';
import { Atom, Check, FilePlus, X } from '../icons';

const MAX_FILES = 5;
const ACCEPT = '.pdf,.txt,.md,.markdown,.csv,.json,.html,.tex';

/** Drop zone plus file chips, shared by the home page and the room dialog. */
export function FileDrop({ files, onChange, compact }: { files: File[]; onChange: (f: File[]) => void; compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const add = (list: FileList | null) => list && onChange([...files, ...Array.from(list)].slice(0, MAX_FILES));
  return (
    <div>
      <input ref={input} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => {
          add(e.target.files);
          e.target.value = '';
        }} />
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          add(e.dataTransfer.files);
        }}
        disabled={files.length >= MAX_FILES}
        className={`flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed text-center transition-colors disabled:opacity-50 ${compact ? 'py-5' : 'py-8'} ${over ? 'border-primary bg-primary-soft' : 'border-line hover:border-primary/50 hover:bg-surface-2/50'}`}
      >
        <FilePlus size={22} className="text-muted" />
        <span className="text-[13.5px] font-medium">Drop files or click to browse</span>
        <span className="text-[12px] text-muted">PDF or text, up to {MAX_FILES}</span>
      </button>
      {files.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="pop-in flex items-center gap-2 rounded-lg bg-surface-2/70 px-3 py-1.5 text-[13px]">
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span className="shrink-0 text-[12px] tabular-nums text-muted">{size(f.size)}</span>
              <button type="button" onClick={() => onChange(files.filter((_, k) => k !== i))} aria-label={`Remove ${f.name}`} className="rounded p-0.5 text-muted hover:text-ink">
                <X size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function size(b: number) {
  return b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`;
}

/** Dialog that adds scenes to the current room from new files. */
export function AddMaterials({ stageId, interactiveDefault, onClose, onStarted }: { stageId: string; interactiveDefault?: boolean; onClose: () => void; onStarted: () => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [focus, setFocus] = useState('');
  const [interactive, setInteractive] = useState(!!interactiveDefault);
  const [phase, setPhase] = useState<{ upload: number | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !phase && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, onClose]);

  const submit = async () => {
    if (!files.length) return;
    setError(null);
    setPhase({ upload: 0 });
    abort.current = new AbortController();
    try {
      const up = await uploadFiles(files, (p) => setPhase({ upload: p }), abort.current.signal);
      let nickname = '';
      try {
        nickname = localStorage.getItem('lectern-nickname') ?? '';
      } catch {}
      const r = await fetch(`/api/stages/${stageId}/extend`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pdfText: up.text, focus, interactiveMode: interactive, materials: up.files, userProfile: nickname ? { nickname } : undefined }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Could not add materials');
      onStarted();
      onClose();
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError(e instanceof Error ? e.message : String(e));
      setPhase(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-sm" style={{ animation: 'fade-in 0.2s both' }} onMouseDown={(e) => e.target === e.currentTarget && !phase && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="add-title" className="pop-in w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-float">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="add-title" className="text-[16px] font-semibold">
            Add materials
          </h2>
          <button type="button" onClick={onClose} disabled={!!phase} aria-label="Close" className="rounded-md p-1 text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-40">
            <X size={16} />
          </button>
        </div>
        {phase ? (
          <div className="py-4">
            <BuildProgress
              fraction={phase.upload ?? 1}
              label={phase.upload == null ? 'Reading your files' : `Uploading ${files.length} file${files.length > 1 ? 's' : ''}`}
              indeterminate={phase.upload == null}
            />
            <button type="button" onClick={() => abort.current?.abort()} className="mt-4 text-[12.5px] text-muted hover:text-ink">
              Cancel
            </button>
          </div>
        ) : (
          <>
            <FileDrop files={files} onChange={setFiles} compact />
            <label htmlFor="add-focus" className="mb-1.5 mt-4 block text-[13px] font-medium">
              Focus <span className="font-normal text-muted">(optional)</span>
            </label>
            <input
              id="add-focus"
              value={focus}
              onChange={(e) => setFocus(e.target.value)}
              placeholder="For example: practice problems from week 9"
              className="h-9 w-full rounded-lg border border-line bg-bg/50 px-3 text-[13.5px] outline-none transition-colors placeholder:text-muted focus:border-primary/60 focus:bg-surface"
            />
            {error && <p className="mt-3 rounded-lg bg-bad/10 px-3 py-2 text-[13px] text-bad">{error}</p>}
            <div className="mt-5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setInteractive((v) => !v)}
                aria-pressed={interactive}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-colors ${interactive ? 'border-primary/40 bg-primary-soft text-primary-ink' : 'border-line text-muted hover:text-ink'}`}
              >
                {interactive ? <Check size={13} /> : <Atom size={14} />}
                Interactive
              </button>
              <button type="button" onClick={() => void submit()} disabled={!files.length} className="ml-auto h-9 rounded-lg bg-primary px-4 text-[13.5px] font-semibold text-white transition-[opacity,transform] active:scale-[0.98] disabled:opacity-40">
                Add scenes
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
