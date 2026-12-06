'use client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BUILT_IN_AGENTS, DEFAULT_AGENT_IDS } from '@/lib/agents';
import type { StageSummary } from '@/lib/types';
import { ArrowUp, Atom, Check, Paperclip, Trash, X } from '../icons';
import { Avatar } from '../classroom/parts';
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
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<StageSummary[] | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/stages', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => setRecent(j.stages ?? []))
      .catch(() => setRecent([]));
  }, []);

  const submit = async () => {
    if (!requirement.trim()) return setError('Enter a topic or what you want to learn');
    setBusy(true);
    setError(null);
    try {
      let pdfText: string | undefined;
      if (files.length) {
        const fd = new FormData();
        files.forEach((f) => fd.append('files', f));
        const up = await fetch('/api/upload', { method: 'POST', body: fd });
        const uj = await up.json();
        if (!up.ok) throw new Error(uj.error || 'Upload failed');
        pdfText = uj.text;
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
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Could not start generation');
      router.push(`/generating/${j.runId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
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
      <div className="fixed right-4 top-4 z-10">
        <ThemeToggle />
      </div>
      <div className="mx-auto max-w-[760px] px-5 pb-20 pt-[12vh]">
        <h1 className="mb-8 text-center text-4xl font-bold tracking-tight">Lectern</h1>

        <div className="rounded-2xl border border-line bg-surface shadow-xl shadow-black/[0.03] transition-shadow focus-within:shadow-2xl focus-within:shadow-primary/[0.08]">
          <div className="flex items-center gap-3 border-b border-line/70 px-4 py-2.5">
            <input
              value={nickname}
              onChange={(e) => writeNick(e.target.value)}
              placeholder="Your name"
              aria-label="Your name"
              className="w-36 bg-transparent text-[13px] outline-none placeholder:text-muted"
            />
            <button type="button" onClick={() => setRosterOpen((o) => !o)} className="ml-auto flex items-center gap-2 rounded-lg px-2 py-1 text-[12px] text-muted hover:bg-surface-2 hover:text-ink">
              {agentMode === 'auto' ? (
                'Classmates: auto'
              ) : (
                <span className="flex -space-x-2">
                  {shown.slice(0, 5).map((a) => (
                    <Avatar key={a.id} agent={a} size={22} className="ring-2 ring-surface" />
                  ))}
                </span>
              )}
            </button>
          </div>

          {rosterOpen && (
            <div className="border-b border-line/70 px-4 py-3">
              <div className="mb-3 inline-flex rounded-lg bg-surface-2 p-0.5 text-[12px] font-medium">
                {(['auto', 'preset'] as const).map((m) => (
                  <button key={m} type="button" onClick={() => setAgentMode(m)} className={`h-7 rounded-md px-3 ${agentMode === m ? 'bg-surface text-ink shadow-sm' : 'text-muted'}`}>
                    {m === 'auto' ? 'Generate for this topic' : 'Choose'}
                  </button>
                ))}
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
                        title={a.persona}
                        className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-[12px] ${on ? 'border-primary/50 bg-primary-soft' : 'border-line hover:border-primary/30'}`}
                      >
                        <Avatar agent={a} size={26} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{a.name}</span>
                          <span className="block capitalize text-muted">{a.role}</span>
                        </span>
                        {on && <Check size={14} className="text-primary" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <textarea
            value={requirement}
            onChange={(e) => setRequirement(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void submit();
            }}
            placeholder="What do you want to learn? For example: Big-O and running-time analysis for my CSC110 final"
            className="block max-h-[300px] min-h-[140px] w-full resize-y bg-transparent px-4 py-3 text-[14px] leading-relaxed outline-none placeholder:text-muted"
          />

          {files.length > 0 && (
            <div className="flex flex-wrap gap-1.5 px-4 pb-2">
              {files.map((f, i) => (
                <span key={`${f.name}-${i}`} className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-2 py-1 text-[12px]">
                  {f.name}
                  <button type="button" onClick={() => setFiles((fs) => fs.filter((_, k) => k !== i))} aria-label={`Remove ${f.name}`} className="text-muted hover:text-ink">
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2 px-3 pb-3">
            <input
              ref={fileInput}
              type="file"
              multiple
              accept=".pdf,.txt,.md,.markdown,.csv,.json,.html,.tex"
              className="hidden"
              onChange={(e) => {
                const add = Array.from(e.target.files ?? []);
                setFiles((fs) => [...fs, ...add].slice(0, MAX_FILES));
                e.target.value = '';
              }}
            />
            <button type="button" onClick={() => fileInput.current?.click()} disabled={files.length >= MAX_FILES} title="Attach course material (PDF or text, up to 5)" className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-40">
              <Paperclip size={15} /> Materials
            </button>
            <button
              type="button"
              onClick={() => setInteractive((v) => !v)}
              aria-pressed={interactive}
              title="Favor hands-on simulations, diagrams and code playgrounds"
              className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors ${interactive ? 'border-primary/40 bg-primary-soft text-primary' : 'border-line text-muted hover:text-ink'}`}
            >
              {interactive ? <Check size={14} /> : <Atom size={14} />}
              Interactive
            </button>
            <button type="button" onClick={() => void submit()} disabled={busy || !requirement.trim()} className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[13px] font-semibold text-white disabled:opacity-40">
              {busy ? (
                <>
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" /> Starting
                </>
              ) : (
                <>
                  Enter classroom <ArrowUp size={14} />
                </>
              )}
            </button>
          </div>
          {error && <p className="border-t border-bad/20 bg-bad/10 px-4 py-2 text-[13px] text-bad">{error}</p>}
        </div>

        {recent && recent.length > 0 && (
          <section className="mt-12">
            <h2 className="mb-3 text-[13px] font-semibold text-muted">Recent</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {recent.map((s) => (
                <div key={s.id} className="group relative rounded-xl border border-line bg-surface transition-colors hover:border-primary/40">
                  <Link href={`/classroom/${s.id}`} className="block p-3.5 pr-10">
                    <div className="truncate text-[14px] font-semibold">{s.name}</div>
                    <div className="mt-0.5 text-[12px] text-muted">
                      {s.sceneCount} scenes · {ago(s.createdAt)}
                      {s.status === 'generating' && ' · generating'}
                      {s.status === 'failed' && ' · failed'}
                    </div>
                  </Link>
                  <button
                    type="button"
                    title="Delete"
                    aria-label={`Delete ${s.name}`}
                    onClick={async () => {
                      if (!confirm(`Delete "${s.name}"?`)) return;
                      await fetch(`/api/stages/${s.id}`, { method: 'DELETE' });
                      setRecent((r) => r?.filter((x) => x.id !== s.id) ?? null);
                    }}
                    className="absolute right-2 top-1/2 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted hover:bg-bad/10 hover:text-bad group-hover:flex"
                  >
                    <Trash size={14} />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
