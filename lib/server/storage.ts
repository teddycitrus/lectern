import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Stage, StageSummary } from '../types';

/** Courses are plain JSON files under ./data/stages. No database needed. */
const DIR = path.join(process.cwd(), 'data', 'stages');

const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

function file(id: string) {
  if (!SAFE_ID.test(id)) throw new Error('invalid id');
  return path.join(DIR, `${id}.json`);
}

// Serialize writes per stage so concurrent scene appends never clobber each other.
const locks = new Map<string, Promise<unknown>>();
function withLock<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(id) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  locks.set(
    id,
    next.catch(() => {}),
  );
  return next;
}

export async function saveStage(stage: Stage): Promise<void> {
  await withLock(stage.id, async () => {
    await fs.mkdir(DIR, { recursive: true });
    stage.updatedAt = Date.now();
    const tmp = file(stage.id) + '.tmp';
    await fs.writeFile(tmp, JSON.stringify(stage));
    await fs.rename(tmp, file(stage.id));
  });
}

export async function loadStage(id: string): Promise<Stage | null> {
  try {
    return JSON.parse(await fs.readFile(file(id), 'utf8')) as Stage;
  } catch {
    return null;
  }
}

export async function updateStage(id: string, fn: (s: Stage) => void): Promise<Stage | null> {
  return withLock(id, async () => {
    const s = await loadStage(id);
    if (!s) return null;
    fn(s);
    s.updatedAt = Date.now();
    const tmp = file(id) + '.tmp';
    await fs.writeFile(tmp, JSON.stringify(s));
    await fs.rename(tmp, file(id));
    return s;
  });
}

export async function deleteStage(id: string): Promise<void> {
  await fs.rm(file(id), { force: true });
}

export async function listStages(): Promise<StageSummary[]> {
  await fs.mkdir(DIR, { recursive: true });
  const names = (await fs.readdir(DIR)).filter((n) => n.endsWith('.json'));
  const out: StageSummary[] = [];
  for (const n of names) {
    const s = await loadStage(n.slice(0, -5));
    if (s)
      out.push({
        id: s.id,
        name: s.name,
        createdAt: s.createdAt,
        sceneCount: s.scenes.length,
        outlineCount: s.outlines.length,
        status: s.status,
        buildRunId: s.status === 'generating' ? s.buildRunId : undefined,
        agents: s.agents.map(({ id, name, avatar, color, role }) => ({ id, name, avatar, color, role })),
      });
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}

