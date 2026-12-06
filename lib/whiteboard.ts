/**
 * Whiteboard model shared by the server (to tell later agents what is on the
 * board) and the client (to render it). Whiteboard actions become ordinary
 * slide elements, so one renderer draws both slides and the board.
 * Defaults follow OpenMAIC's action engine (MIT, see NOTICE).
 */
import type { Action, CodeElement, SlideElement, TableCell } from './types';

export const WB_W = 1000;
export const WB_H = 563;

export interface WhiteboardState {
  open: boolean;
  elements: (SlideElement & { by?: string })[];
}

export const emptyBoard = (): WhiteboardState => ({ open: false, elements: [] });

let counter = 0;
const uid = (p: string) => `${p}_${Date.now().toString(36)}${(counter++).toString(36)}`;

const SHAPE_PATHS: Record<string, string> = {
  rectangle: 'M0 0 L1000 0 L1000 1000 L0 1000 Z',
  circle: 'M1000 500 A500 500 0 1 1 0 500 A500 500 0 1 1 1000 500 Z',
  triangle: 'M500 0 L1000 1000 L0 1000 Z',
};

const looksLikeLatex = (s: string) => /\\(frac|sum|int|sqrt|lim|alpha|beta|theta|log|cdot|times|leq|geq|in|mathbb|Theta|Omega|le|ge)\b|[\^_]\{/.test(s);

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export interface ApplyResult {
  state: WhiteboardState;
  skipped?: string;
  element?: SlideElement;
}

/** Apply one whiteboard action. Pure: returns a new state. */
export function applyWhiteboardAction(prev: WhiteboardState, a: Action, by?: string): ApplyResult {
  const state: WhiteboardState = { open: prev.open, elements: [...prev.elements] };
  const isDraw = a.type.startsWith('wb_draw_');
  const p = a as unknown as Record<string, unknown>;
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const elementId = typeof p.elementId === 'string' && p.elementId ? p.elementId : undefined;

  if (a.type === 'wb_open') {
    if (state.open) return { state, skipped: 'board already open' };
    state.open = true;
    return { state };
  }
  if (a.type === 'wb_close') {
    state.open = false;
    return { state };
  }
  if (a.type === 'wb_clear') {
    if (!state.elements.length) return { state, skipped: 'board already empty' };
    state.elements = [];
    return { state };
  }
  if (a.type === 'wb_delete') {
    const i = state.elements.findIndex((e) => e.id === elementId);
    if (i < 0) return { state, skipped: `no element ${elementId}` };
    state.elements.splice(i, 1);
    return { state };
  }
  if ((a.type as string) === 'wb_edit_code') {
    const i = state.elements.findIndex((e) => e.id === elementId && e.type === 'code');
    if (i < 0) return { state, skipped: `no code block ${elementId}` };
    const code = { ...(state.elements[i] as CodeElement) };
    const lines = [...code.lines];
    const op = String(p.operation);
    const content = typeof p.content === 'string' ? p.content.split('\n') : [];
    let next = lines.length + 1;
    const mk = () => content.map((c) => ({ id: `L${next++}`, content: c }));
    const ids = Array.isArray(p.lineIds) ? (p.lineIds as string[]) : [];
    const at = lines.findIndex((l) => l.id === p.lineId);
    if (op === 'insert_after' || op === 'insert_before') {
      if (at < 0) return { state, skipped: `no line ${String(p.lineId)}` };
      lines.splice(op === 'insert_after' ? at + 1 : at, 0, ...mk());
    } else if (op === 'delete_lines') {
      code.lines = lines.filter((l) => !ids.includes(l.id));
    } else if (op === 'replace_lines') {
      const first = lines.findIndex((l) => ids.includes(l.id));
      if (first < 0) return { state, skipped: 'no matching lines' };
      const kept = lines.filter((l) => !ids.includes(l.id));
      kept.splice(first, 0, ...mk());
      code.lines = kept;
    }
    if (op.startsWith('insert')) code.lines = lines;
    state.elements[i] = code;
    return { state, element: code };
  }
  if (!isDraw) return { state, skipped: 'not a whiteboard action' };
  if (elementId && state.elements.some((e) => e.id === elementId)) return { state, skipped: `element ${elementId} already exists` };
  state.open = true; // any draw auto-opens the board

  let el: SlideElement;
  const x = num(p.x, 60);
  const y = num(p.y, 60);
  switch (a.type) {
    case 'wb_draw_text': {
      const content = String(p.content ?? '');
      if (looksLikeLatex(content) && !/<[a-z]/i.test(content)) {
        el = { id: elementId ?? uid('wb_latex'), type: 'latex', left: x, top: y, width: num(p.width, 400), height: num(p.height, 80), latex: content.replace(/^\$+|\$+$/g, ''), color: (p.color as string) || '#000000' };
      } else {
        const fs = num(p.fontSize, 18);
        const html = /<p[\s>]/i.test(content) ? content : content.split('\n').map((l) => `<p style="font-size:${fs}px">${esc(l)}</p>`).join('');
        el = { id: elementId ?? uid('wb_text'), type: 'text', left: x, top: y, width: num(p.width, 400), height: num(p.height, 100), content: html, defaultColor: (p.color as string) || '#333333', defaultFontName: '' };
      }
      break;
    }
    case 'wb_draw_shape':
      el = { id: elementId ?? uid('wb_shape'), type: 'shape', left: x, top: y, width: num(p.width, 160), height: num(p.height, 100), path: SHAPE_PATHS[String(p.shape)] ?? SHAPE_PATHS.rectangle, viewBox: [1000, 1000], fill: (p.fillColor as string) || '#5b9bd5', fixedRatio: false };
      break;
    case 'wb_draw_latex':
      el = { id: elementId ?? uid('wb_latex'), type: 'latex', left: x, top: y, width: num(p.width, 400), height: num(p.height, 80), latex: String(p.latex ?? ''), color: (p.color as string) || '#000000' };
      break;
    case 'wb_draw_chart': {
      const d = (p.data ?? {}) as { labels?: string[]; legends?: string[]; series?: number[][] };
      el = { id: elementId ?? uid('wb_chart'), type: 'chart', left: x, top: y, width: num(p.width, 400), height: num(p.height, 260), chartType: (p.chartType as never) || 'bar', data: { labels: d.labels ?? [], legends: d.legends ?? [], series: d.series ?? [] }, themeColors: (p.themeColors as string[]) ?? ['#5b9bd5', '#ed7d31', '#a5a5a5', '#ffc000', '#4472c4'] };
      break;
    }
    case 'wb_draw_table': {
      const rows = Array.isArray(p.data) ? (p.data as unknown[][]) : [];
      const cols = Math.max(1, ...rows.map((r) => (Array.isArray(r) ? r.length : 0)));
      const data: TableCell[][] = rows.map((r, ri) => (Array.isArray(r) ? r : []).map((c, ci) => ({ id: `c${ri}_${ci}`, colspan: 1, rowspan: 1, text: String(c ?? ''), style: ri === 0 ? { bold: true } : undefined })));
      el = { id: elementId ?? uid('wb_table'), type: 'table', left: x, top: y, width: num(p.width, 400), height: num(p.height, 36 * Math.max(1, rows.length)), colWidths: Array(cols).fill(1 / cols), data, outline: { width: 1, style: 'solid', color: '#eeece1' }, theme: { color: '#4472c4', rowHeader: true }, cellMinHeight: 36 };
      break;
    }
    case 'wb_draw_line': {
      const sx = num(p.startX, 0), sy = num(p.startY, 0), ex = num(p.endX, 100), ey = num(p.endY, 0);
      const left = Math.min(sx, ex), top = Math.min(sy, ey);
      const pts = Array.isArray(p.points) ? p.points : ['', ''];
      el = { id: elementId ?? uid('wb_line'), type: 'line', left, top, width: num(p.width, 2), start: [sx - left, sy - top], end: [ex - left, ey - top], style: p.style === 'dashed' ? 'dashed' : 'solid', color: (p.color as string) || '#333333', points: [(pts[0] as never) || '', (pts[1] as never) || ''] };
      break;
    }
    case 'wb_draw_code': {
      const lines = String(p.code ?? '').split('\n').map((content, i) => ({ id: `L${i + 1}`, content }));
      el = { id: elementId ?? uid('wb_code'), type: 'code', left: x, top: y, width: num(p.width, 500), height: num(p.height, 300), language: String(p.language || 'python'), lines, fileName: p.fileName as string | undefined, fontSize: 14 };
      break;
    }
    default:
      return { state, skipped: 'unknown draw action' };
  }
  state.elements.push({ ...el, by });
  return { state, element: el };
}

/** One-line descriptions of board elements, with ids, for agent prompts. */
export function summarizeBoard(elements: SlideElement[]): string {
  if (!elements.length) return '  (empty)';
  return elements
    .map((el, i) => {
      const id = `[id:${el.id}]`;
      const pos = `at (${Math.round(el.left)},${Math.round(el.top)})`;
      const size = 'height' in el && el.height != null ? ` size ${Math.round(el.width)}×${Math.round(el.height)}` : '';
      let d: string;
      switch (el.type) {
        case 'text':
          d = `text: "${el.content.replace(/<[^>]*>/g, '').slice(0, 60)}" ${pos}${size}`;
          break;
        case 'latex':
          d = `latex: "${el.latex.slice(0, 40)}" ${pos}${size}`;
          break;
        case 'line':
          d = `line: (${Math.round(el.left + el.start[0])},${Math.round(el.top + el.start[1])}) → (${Math.round(el.left + el.end[0])},${Math.round(el.top + el.end[1])})`;
          break;
        case 'code':
          d = `code (${el.language}, ${el.lines.length} lines) ${pos}${size}\n${el.lines.slice(0, 40).map((l) => `      ${l.id}: ${l.content}`).join('\n')}`;
          break;
        case 'table':
          d = `table: ${el.data.length}x${el.data[0]?.length ?? 0} ${pos}${size}`;
          break;
        case 'chart':
          d = `chart[${el.chartType}] ${pos}${size}`;
          break;
        default:
          d = `${el.type} ${pos}${size}`;
      }
      return `  ${i + 1}. ${id} ${d}`;
    })
    .join('\n');
}

/** Layout conflicts: >=30% overlap of the smaller box, or out of canvas. */
export function boardConflicts(elements: SlideElement[]): string {
  const boxes = elements
    .filter((e) => e.type !== 'line')
    .map((e) => ({ id: e.id, x: e.left, y: e.top, w: e.width, h: (e as { height?: number }).height ?? 40 }));
  const out: string[] = [];
  for (const b of boxes) if (b.x < 0 || b.y < 0 || b.x + b.w > WB_W || b.y + b.h > WB_H) out.push(`- ${b.id} extends outside the 1000x563 canvas`);
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
      const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
      const small = Math.min(a.w * a.h, b.w * b.h) || 1;
      if ((ix * iy) / small >= 0.3) out.push(`- ${a.id} and ${b.id} overlap`);
    }
  return out.length ? `## Whiteboard layout conflicts (fix before adding more)\n${out.join('\n')}\nMove or delete overlapping elements instead of drawing on top of them.` : '';
}
