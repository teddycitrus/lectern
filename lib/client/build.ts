'use client';
import { useEffect, useRef, useState } from 'react';
import type { Agent, SceneOutline } from '@/lib/types';

/**
 * Relative cost of each generation step, from measured runs: scene content
 * dominates, lecture scripts are cheaper, the outline is one long call.
 */
const W = { outline: 3, agents: 0.5, content: 4, actions: 2 };
const GUESS_SCENES = 8;

export interface BuildState {
  fraction: number;
  /** Milliseconds left, or null while there is too little data to estimate. */
  etaMs: number | null;
  phase: string;
  scenesReady: number;
  sceneTotal: number;
  title: string;
  outline: SceneOutline[];
  agents: Agent[];
  retry: string | null;
  error: string | null;
  done: boolean;
  /** The run is gone (server restart or expired). */
  lost: boolean;
}

interface Tally {
  start: number;
  last: number;
  lastSeen: number;
  outline: boolean;
  agents: boolean;
  content: Set<number>;
  actions: Set<number>;
}

const RE = /^scene:(\d+):(content|actions)$/;

export function progressOf(t: Tally, sceneTotal: number) {
  const n = sceneTotal || GUESS_SCENES;
  const total = W.outline + W.agents + n * (W.content + W.actions);
  const units = (t.outline ? W.outline : 0) + (t.agents ? W.agents : 0) + t.content.size * W.content + t.actions.size * W.actions;
  return Math.min(1, units / total);
}

/** Time left extrapolated from the pace so far. */
export function etaOf(fraction: number, start: number, last: number): number | null {
  if (fraction < 0.06 || last <= start) return null;
  return ((last - start) * (1 - fraction)) / fraction;
}

export function formatEta(ms: number | null): string {
  if (ms == null) return 'Estimating time';
  if (ms < 15_000) return 'Almost done';
  if (ms < 60_000) return 'Under a minute left';
  const m = Math.round(ms / 60_000);
  return `About ${m} min left`;
}

/** Follows a generation run's event stream. Pass null to stay idle. */
export function useBuildProgress(runId: string | null | undefined, on?: { courseCreated?: (stageId: string) => void; sceneReady?: () => void }) {
  const [state, setState] = useState<BuildState | null>(null);
  const handlers = useRef(on);
  useEffect(() => {
    handlers.current = on;
  });

  useEffect(() => {
    if (!runId) return;
    const t: Tally = { start: 0, last: 0, lastSeen: 0, outline: false, agents: false, content: new Set(), actions: new Set() };
    let s: BuildState = { fraction: 0, etaMs: null, phase: 'Starting', scenesReady: 0, sceneTotal: 0, title: '', outline: [], agents: [], retry: null, error: null, done: false, lost: false };
    const es = new EventSource(`/api/generate/${runId}`);
    let gotAny = false;
    let base: number | null = null;
    // Replayed events arrive together, so measure from the server's timestamp
    // when the clocks agree (same machine), else from when the event arrived.
    const left = () => {
      if (base == null) return null;
      const sinceServer = Date.now() - t.last;
      const since = sinceServer >= 0 && sinceServer < 15 * 60_000 ? Math.max(sinceServer, Date.now() - t.lastSeen) : Date.now() - t.lastSeen;
      return Math.max(0, base - since);
    };
    es.onmessage = (m) => {
      gotAny = true;
      const e = JSON.parse(m.data) as { type: string; t: number; step?: string; [k: string]: unknown };
      if (!t.start) t.start = e.t;
      let phase = s.phase;
      let retry = s.retry;
      switch (e.type) {
        case 'step_started': {
          retry = null;
          const k = e.step?.match(RE);
          if (e.step === 'outline') phase = 'Planning the scenes';
          else if (e.step === 'agents') phase = 'Casting the class';
          else if (k && k[2] === 'actions') phase = s.sceneTotal ? `Writing lecture ${Number(k[1]) + 1} of ${s.sceneTotal}` : 'Writing the lectures';
          else if (k && s.scenesReady === 0 && Number(k[1]) === 0) phase = s.sceneTotal ? `Building scene 1 of ${s.sceneTotal}` : 'Building the first scene';
          break;
        }
        case 'step_completed':
        case 'step_failed': {
          if (e.step === 'outline') t.outline = true;
          else if (e.step === 'agents') t.agents = true;
          const k = e.step?.match(RE);
          if (k) {
            (k[2] === 'content' ? t.content : t.actions).add(Number(k[1]));
            // A scene whose content failed never gets a script; count both.
            if (e.type === 'step_failed') t.actions.add(Number(k[1]));
          }
          t.last = e.t;
          t.lastSeen = Date.now();
          break;
        }
        case 'step_retry':
          retry = `Retrying a step (${e.attempt} of ${Number(e.maxAttempts) - 1})`;
          break;
        case 'outline_course_title':
          s = { ...s, title: String(e.data) };
          break;
        case 'outline_ready':
          s = { ...s, outline: e.outline as SceneOutline[], sceneTotal: (e.outline as SceneOutline[]).length };
          t.outline = true;
          break;
        case 'agents':
          t.agents = true;
          s = { ...s, agents: e.agents as Agent[] };
          break;
        case 'course_created':
          handlers.current?.courseCreated?.(String(e.stageId));
          break;
        case 'scene_ready':
          s = { ...s, scenesReady: s.scenesReady + 1 };
          phase = s.scenesReady < s.sceneTotal ? `Building scene ${s.scenesReady + 1} of ${s.sceneTotal}` : phase;
          handlers.current?.sceneReady?.();
          break;
        case 'completed':
          s = { ...s, done: true };
          phase = 'Ready';
          es.close();
          break;
        case 'error':
          s = { ...s, error: String(e.error) };
          es.close();
          break;
      }
      const fraction = s.done ? 1 : progressOf(t, s.sceneTotal);
      base = s.done ? 0 : etaOf(fraction, t.start, t.last);
      s = { ...s, phase, retry, fraction, etaMs: left() };
      setState(s);
    };
    es.onerror = () => {
      es.close();
      if (!s.done && !s.error) {
        s = { ...s, lost: true, error: gotAny ? 'Lost connection to the builder' : null };
        setState(s);
      }
    };
    // Count down between events so the estimate does not sit still.
    const iv = setInterval(() => {
      if (base == null || s.done || s.error) return;
      s = { ...s, etaMs: left() };
      setState(s);
    }, 1000);
    return () => {
      es.close();
      clearInterval(iv);
    };
  }, [runId]);

  return runId ? state : null;
}
