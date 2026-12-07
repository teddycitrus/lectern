'use client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BUILT_IN_AGENTS, DEFAULT_AGENT_IDS } from '@/lib/agents';
import type { StageSummary } from '@/lib/types';
import { uploadFiles } from '@/lib/client/upload';
import { useBuildProgress } from '@/lib/client/build';
import { ArrowUp, Atom, Check, Paperclip, Trash, X } from '../icons';
import { Avatar } from '../classroom/parts';
import { AgentCard } from '../classroom/AgentCard';
import { BuildProgress } from '../BuildProgress';
import { ThemeToggle } from '../ThemeToggle';

const MAX_FILES = 5;

const NICK = 'lectern-nickname';
const nickSubscribe = (cb: () => void) => {
  window.addEventListener('storage', cb);
  window.addEventListener('lectern-nickname', cb);
  return () => {
    window.removeEventListener('storage', cb);
    window.removeEventListener('lectern-nickname', cb);
  };
};
const readNick = () => {
  try {
    return localStorage.getItem(NICK) ?? '';
  } catch {
    return '';
  }
};
function writeNick(v: string) {
  try {
    localStorage.setItem(NICK, v);
  } catch {}
  window.dispatchEvent(new Event('lectern-nickname'));
}

function ago(ts: number) {
  const d = Math.floor((Date.now() - ts) / 86_400_000);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
}

export function Home() {
  const router = useRouter();
  const [requirement, setRequirement] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [interactive, setInteractive] = useState(false);
  const [agentMode, setAgentMode] = useState<'auto' | 'preset'>('auto');
  const [picked, setPicked] = useState<string[]>(DEFAULT_AGENT_IDS);
  const [rosterOpen, setRosterOpen] = useState(false);
  const nickname = useSyncExternalStore(nickSubscribe, readNick, () => '');
  const [busy, setBusy] = useState(false);
  const [upload, setUpload] = useState<{ p: number | null } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<StageSummary[] | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const prompt = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    fetch('/api/stages', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => setRecent(j.stages ?? []))
      .catch(() => setRecent([]));
    if (new URLSearchParams(window.location.search).has('new')) prompt.current?.focus();
  }, []);

  const addFiles = (list: FileList | null) => list && setFiles((fs) => [...fs, ...Array.from(list)].slice(0, MAX_FILES));

  const submit = async () => {
    if (!requirement.trim()) return setError('Enter a topic or what you want to learn');
    setBusy(true);
    setError(null);
    try {
      let pdfText: string | undefined;
      let materials: { name: string; pages?: number }[] | undefined;
      if (files.length) {
        setUpload({ p: 0 });
        const up = await uploadFiles(files, (p) => setUpload({ p }));
        pdfText = up.text;
        materials = up.files;
      }
      const r = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requirement,
          pdfText,
          interactiveMode: interactive,
          agents: agentMode === 'auto' ? { mode: 'auto' } : { mode: 'preset', agentIds: picked },
          userProfile: nickname.trim() ? { nickname: nickname.trim() } : undefined,
          materials,
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Could not start generation');
      router.push(`/generating/${j.runId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
      setUpload(null);
    }
  };

  const togglePick = (id: string) => {
    const a = BUILT_IN_AGENTS.find((x) => x.id === id);
    if (a?.role === 'teacher') return; // the teacher is always in class
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  };

  const shown = agentMode === 'preset' ? BUILT_IN_AGENTS.filter((a) => picked.includes(a.id)) : [];

  return (
    <div className="min-h-full">
      <nav className="mx-auto flex h-16 max-w-[1080px] items-center justify-between px-6">
        <span className="text-[17px] font-semibold tracking-tight">Lectern</span>
        <ThemeToggle />
      </nav>
      <div className="mx-auto max-w-[1080px] px-6 pb-24">
        <section className="mx-auto max-w-[720px] pt-[7vh]">
          <h1 className="mb-6 text-[32px] font-semibold leading-tight tracking-tight md:text-[40px]">What do you want to learn?</h1>

          <div
            className={`rounded-2xl border bg-surface shadow-soft transition-[border-color,box-shadow] focus-within:border-primary/40 ${dragging ? 'border-primary' : 'border-line'}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              addFiles(e.dataTransfer.files);
            }}
          >
            <textarea
              ref={prompt}
              value={requirement}
              onChange={(e) => setRequirement(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void submit();
              }}
              aria-label="Topic or what you want to learn"
              placeholder="Big-O and running-time analysis for my CSC110 final"
              className="block max-h-[300px] min-h-[120px] w-full resize-none rounded-t-2xl bg-transparent px-5 pb-2 pt-4 text-[15px] leading-relaxed outline-none placeholder:text-muted"
            />

            {files.length > 0 && (
              <div className="flex flex-wrap gap-1.5 px-5 pb-3">
                {files.map((f, i) => (
                  <span key={`${f.name}-${i}`} className="pop-in inline-flex items-center gap-1.5 rounded-lg bg-surface-2 py-1 pl-2.5 pr-1.5 text-[12.5px]">
                    <span className="max-w-[220px] truncate">{f.name}</span>
                    <button type="button" onClick={() => setFiles((fs) => fs.filter((_, k) => k !== i))} aria-label={`Remove ${f.name}`} disabled={busy} className="rounded p-0.5 text-muted hover:text-ink">
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {upload ? (
              <div className="border-t border-line/70 px-5 py-4">
                <BuildProgress fraction={upload.p ?? 1} indeterminate={upload.p == null} label={upload.p == null ? 'Reading your files' : `Uploading ${files.length} file${files.length > 1 ? 's' : ''}`} />
              </div>
            ) : (
              <div className="flex items-center gap-1.5 border-t border-line/70 px-3 py-2.5">
                <input
                  ref={fileInput}
                  type="file"
                  multiple
                  accept=".pdf,.txt,.md,.markdown,.csv,.json,.html,.tex"
                  className="hidden"
                  onChange={(e) => {
                    addFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                <button type="button" onClick={() => fileInput.current?.click()} disabled={files.length >= MAX_FILES} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-40">
                  <Paperclip size={15} /> Files
                </button>
                <button
                  type="button"
                  onClick={() => setInteractive((v) => !v)}
                  aria-pressed={interactive}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] transition-colors ${interactive ? 'bg-primary-soft font-medium text-primary-ink' : 'text-muted hover:bg-surface-2 hover:text-ink'}`}
                >
                  {interactive ? <Check size={13} /> : <Atom size={15} />}
                  Interactive
                </button>
                <button type="button" onClick={() => setRosterOpen((o) => !o)} aria-expanded={rosterOpen} className="inline-flex h-8 items-center gap-2 rounded-lg px-2.5 text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-ink">
                  {agentMode === 'auto' ? (
                    'Class: matched to topic'
                  ) : (
                    <span className="flex -space-x-1.5">
                      {shown.slice(0, 5).map((a) => (
                        <Avatar key={a.id} agent={a} size={20} className="ring-2 ring-surface" />
                      ))}
                    </span>
                  )}
                </button>
                <button type="button" onClick={() => void submit()} disabled={busy || !requirement.trim()} className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-4 text-[13.5px] font-semibold text-white transition-[opacity,transform] active:scale-[0.98] disabled:opacity-40">
                  {busy ? 'Starting' : 'Build room'}
                  {!busy && <ArrowUp size={14} />}
                </button>
              </div>
            )}

            {rosterOpen && !upload && (
              <div className="border-t border-line/70 px-5 py-4">
                <div className="mb-3 flex items-center gap-3">
                  <div className="inline-flex rounded-lg bg-surface-2 p-0.5 text-[12.5px] font-medium">
                    {(['auto', 'preset'] as const).map((m) => (
                      <button key={m} type="button" onClick={() => setAgentMode(m)} className={`h-7 rounded-md px-3 transition-colors ${agentMode === m ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`}>
                        {m === 'auto' ? 'Match the topic' : 'Pick'}
                      </button>
                    ))}
                  </div>
                  <input
                    value={nickname}
                    onChange={(e) => writeNick(e.target.value)}
                    placeholder="Your name"
                    aria-label="Your name"
                    className="ml-auto h-8 w-40 rounded-lg border border-line bg-bg/50 px-3 text-[13px] outline-none placeholder:text-muted focus:border-primary/60"
                  />
                </div>
                {agentMode === 'preset' && (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {BUILT_IN_AGENTS.map((a) => {
                      const on = picked.includes(a.id);
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => togglePick(a.id)}
                          aria-pressed={on}
                          className={`flex items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left text-[12.5px] transition-colors ${on ? 'border-primary/40 bg-primary-soft' : 'border-line hover:border-primary/30'}`}
                        >
                          <AgentCard agent={a} side="bottom" align="start" focusable={false}>
                            <Avatar agent={a} size={28} />
                          </AgentCard>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{a.name}</span>
                            <span className="block capitalize text-muted">{a.role}</span>
                          </span>
                          {on && <Check size={13} className="text-primary-ink" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {error && <p className="rounded-b-2xl border-t border-bad/20 bg-bad/10 px-5 py-2.5 text-[13px] text-bad">{error}</p>}
          </div>
        </section>

        {recent && recent.length > 0 && (
          <section className="mt-20">
            <h2 className="mb-4 text-[15px] font-semibold">Rooms</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {recent.map((s, i) => (
                <RoomCard key={s.id} s={s} index={i} onDelete={() => setRecent((r) => r?.filter((x) => x.id !== s.id) ?? null)} />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function RoomCard({ s, index, onDelete }: { s: StageSummary; index: number; onDelete: () => void }) {
  const build = useBuildProgress(s.status === 'generating' ? s.buildRunId : null);
  const building = s.status === 'generating' && !!build && !build.done && !build.lost;
  return (
    <div className="group pop-in relative rounded-2xl border border-line bg-surface transition-[border-color,box-shadow] hover:border-primary/30 hover:shadow-soft" style={{ animationDelay: `${Math.min(index, 8) * 30}ms` }}>
      <Link href={`/classroom/${s.id}`} className="flex h-full flex-col p-4 pr-11">
        <span className="line-clamp-2 text-[14.5px] font-semibold leading-snug">{s.name}</span>
        <span className="mt-1 text-[12.5px] text-muted">
          {s.sceneCount} {s.sceneCount === 1 ? 'scene' : 'scenes'}, {ago(s.createdAt)}
          {s.status === 'failed' && <span className="text-bad"> (failed)</span>}
        </span>
        {building ? (
          <BuildProgress compact className="mt-4" fraction={build.fraction} label={`${build.scenesReady} of ${build.sceneTotal || s.outlineCount || '?'} built`} etaMs={build.etaMs} />
        ) : (
          <span className="mt-4 flex -space-x-1.5">
            {s.agents.slice(0, 6).map((a) => (
              <Avatar key={a.id} agent={{ ...a, persona: '', priority: 0 }} size={22} className="ring-2 ring-surface" />
            ))}
          </span>
        )}
      </Link>
      <button
        type="button"
        title="Delete room"
        aria-label={`Delete ${s.name}`}
        onClick={async () => {
          if (!confirm(`Delete "${s.name}"? This cannot be undone.`)) return;
          await fetch(`/api/stages/${s.id}`, { method: 'DELETE' });
          onDelete();
        }}
        className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-lg text-muted opacity-0 transition-opacity hover:bg-bad/10 hover:text-bad focus-visible:opacity-100 group-hover:opacity-100"
      >
        <Trash size={14} />
      </button>
    </div>
  );
}
