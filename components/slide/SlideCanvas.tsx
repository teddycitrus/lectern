'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import katex from 'katex';
import type { CodeElement, LatexElement, LineElement, ShapeElement, SlideBackground, SlideElement, TableElement, TextElement } from '@/lib/types';
import { Chart } from './Chart';

/** Strip scripts and inline handlers from model-written HTML. */
export function safeHtml(html: string): string {
  return html
    .replace(/<\s*(script|iframe|object|embed|style)\b[\s\S]*?<\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|iframe|object|embed)\b[^>]*>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}

/** Fits a fixed design-size box (w x h) into its parent, centered. */
export function Scaled({ w, h, children, className = '', style }: { w: number; h: number; children: ReactNode; className?: string; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => setScale(Math.min(el.clientWidth / w, el.clientHeight / h));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [w, h]);
  return (
    <div ref={ref} className={`relative h-full w-full overflow-hidden ${className}`} style={style}>
      <div className="absolute left-1/2 top-1/2" style={{ width: w * scale, height: h * scale, transform: 'translate(-50%,-50%)' }}>
        <div style={{ width: w, height: h, transform: `scale(${scale})`, transformOrigin: '0 0', position: 'relative' }}>{scale > 0 && children}</div>
      </div>
    </div>
  );
}

function bgStyle(bg?: SlideBackground, fallback = '#ffffff'): CSSProperties {
  if (!bg) return { background: fallback };
  if (bg.type === 'gradient' && bg.gradient?.colors?.length) {
    const stops = bg.gradient.colors.map((c) => `${c.color} ${c.pos}%`).join(', ');
    return { background: bg.gradient.type === 'radial' ? `radial-gradient(${stops})` : `linear-gradient(${bg.gradient.rotate ?? 0}deg, ${stops})` };
  }
  return { background: bg.color || fallback };
}

function TextEl({ el }: { el: TextElement }) {
  const html = useMemo(() => safeHtml(el.content), [el.content]);
  return (
    <div
      className="slide-text w-full break-words"
      style={{ color: el.defaultColor || '#333', fontFamily: el.defaultFontName || undefined, lineHeight: el.lineHeight ?? 1.4, opacity: el.opacity ?? 1, background: el.fill || undefined, fontSize: 18 }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function ShapeEl({ el }: { el: ShapeElement }) {
  const [vw, vh] = el.viewBox ?? [1, 1];
  const html = useMemo(() => (el.text?.content ? safeHtml(el.text.content) : ''), [el.text]);
  const align = el.text?.align === 'top' ? 'flex-start' : el.text?.align === 'bottom' ? 'flex-end' : 'center';
  return (
    <div className="relative h-full w-full">
      <svg className="absolute inset-0 overflow-visible" width="100%" height="100%" viewBox={`0 0 ${vw} ${vh}`} preserveAspectRatio="none">
        <path d={el.path} fill={el.fill || 'none'} opacity={el.opacity ?? 1} stroke={el.outline?.color} strokeWidth={el.outline?.width ?? 0} vectorEffect="non-scaling-stroke" strokeDasharray={el.outline?.style === 'dashed' ? '6 4' : undefined} />
      </svg>
      {html && (
        <div className="slide-text absolute inset-0 flex flex-col px-2" style={{ justifyContent: align, color: el.text?.defaultColor || '#333', fontSize: 18 }} dangerouslySetInnerHTML={{ __html: html }} />
      )}
    </div>
  );
}

function LineEl({ el, animate }: { el: LineElement; animate?: boolean }) {
  const [sx, sy] = el.start;
  const [ex, ey] = el.end;
  const w = Math.max(Math.abs(ex - sx), 1);
  const h = Math.max(Math.abs(ey - sy), 1);
  const len = Math.hypot(ex - sx, ey - sy);
  const stroke = el.width || 2;
  const id = `arrow-${el.id}`;
  let d = `M${sx},${sy} L${ex},${ey}`;
  if (el.curve) d = `M${sx},${sy} Q${el.curve[0]},${el.curve[1]} ${ex},${ey}`;
  else if (el.cubic) d = `M${sx},${sy} C${el.cubic[0][0]},${el.cubic[0][1]} ${el.cubic[1][0]},${el.cubic[1][1]} ${ex},${ey}`;
  else if (el.broken) d = `M${sx},${sy} L${el.broken[0]},${el.broken[1]} L${ex},${ey}`;
  return (
    <svg className="absolute overflow-visible" style={{ left: 0, top: 0 }} width={w} height={h}>
      <defs>
        <marker id={id} markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto-start-reverse" markerUnits="strokeWidth">
          <path d="M0,0 L10,5 L0,10 z" fill={el.color} />
        </marker>
      </defs>
      <path
        d={d}
        fill="none"
        stroke={el.color}
        strokeWidth={stroke}
        strokeDasharray={el.style === 'dashed' ? '8 6' : el.style === 'dotted' ? '2 5' : animate ? len : undefined}
        strokeDashoffset={animate && el.style === 'solid' ? len : undefined}
        style={animate && el.style === 'solid' ? { animation: 'draw-line 0.6s ease-out forwards' } : undefined}
        markerStart={el.points?.[0] === 'arrow' ? `url(#${id})` : undefined}
        markerEnd={el.points?.[1] === 'arrow' ? `url(#${id})` : undefined}
      />
      {el.points?.[0] === 'dot' && <circle cx={sx} cy={sy} r={stroke * 2} fill={el.color} />}
      {el.points?.[1] === 'dot' && <circle cx={ex} cy={ey} r={stroke * 2} fill={el.color} />}
    </svg>
  );
}

function LatexEl({ el }: { el: LatexElement }) {
  const html = useMemo(() => {
    if (el.html) return el.html;
    try {
      return katex.renderToString(el.latex, { displayMode: true, throwOnError: false, output: 'html' });
    } catch {
      return el.latex;
    }
  }, [el.html, el.latex]);
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);
  useLayoutEffect(() => {
    if (!box.current || !inner.current) return;
    const sw = inner.current.scrollWidth || 1;
    const sh = inner.current.scrollHeight || 1;
    setFit(Math.min(1.6, el.width / sw, el.height / sh));
  }, [html, el.width, el.height]);
  return (
    <div ref={box} className="flex h-full w-full items-center overflow-visible" style={{ color: el.color || '#000', justifyContent: el.align === 'left' ? 'flex-start' : el.align === 'right' ? 'flex-end' : 'center' }}>
      <div ref={inner} style={{ transform: `scale(${fit})`, transformOrigin: el.align === 'left' ? 'left center' : 'center', fontSize: 22, whiteSpace: 'nowrap' }} className="[&_.katex-display]:m-0" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}

function TableEl({ el }: { el: TableElement }) {
  const theme = el.theme?.color || '#4472c4';
  return (
    <table className="h-full w-full border-collapse text-[15px]" style={{ tableLayout: 'fixed' }}>
      <colgroup>
        {el.colWidths?.map((w, i) => (
          <col key={i} style={{ width: `${w * 100}%` }} />
        ))}
      </colgroup>
      <tbody>
        {el.data.map((row, ri) => (
          <tr key={ri} style={{ minHeight: el.cellMinHeight ?? 36 }}>
            {row.map((c) => {
              const header = (el.theme?.rowHeader ?? true) && ri === 0;
              return (
                <td
                  key={c.id}
                  colSpan={c.colspan || 1}
                  rowSpan={c.rowspan || 1}
                  className="px-2 py-1 align-middle"
                  style={{
                    border: `${el.outline?.width ?? 1}px solid ${el.outline?.color || '#d4d4d8'}`,
                    background: c.style?.backcolor || (header ? theme : ri % 2 ? `${theme}14` : 'transparent'),
                    color: c.style?.color || (header ? '#fff' : '#27272a'),
                    fontWeight: c.style?.bold || header ? 600 : 400,
                    textAlign: (c.style?.align as CSSProperties['textAlign']) || 'left',
                    fontSize: c.style?.fontsize || undefined,
                  }}
                >
                  {c.text}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const KW = /\b(def|return|for|while|in|if|elif|else|import|from|as|class|lambda|and|or|not|None|True|False|const|let|var|function|new|public|private|static|void|int|float|double|bool|boolean|string|struct|fn|pub|impl|match|range|len|print|try|except|finally|raise|with|yield|async|await|break|continue|pass|this|null|undefined|true|false)\b/g;

function highlight(line: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(#.*$|\/\/.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\b\d+(?:\.\d+)?\b)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  const kw = (s: string, k: number) => {
    const parts: ReactNode[] = [];
    let l = 0;
    s.replace(KW, (w, _g, idx: number) => {
      parts.push(s.slice(l, idx), <span key={`${k}-${idx}`} className="text-[#a626a4]">{w}</span>);
      l = idx + w.length;
      return w;
    });
    parts.push(s.slice(l));
    return parts;
  };
  while ((m = re.exec(line))) {
    out.push(...kw(line.slice(last, m.index), last));
    const cls = m[1] ? 'text-[#a0a1a7] italic' : m[2] ? 'text-[#50a14f]' : 'text-[#986801]';
    out.push(
      <span key={`t${m.index}`} className={cls}>
        {m[0]}
      </span>,
    );
    last = m.index + m[0].length;
  }
  out.push(...kw(line.slice(last), last + 1e6));
  return out;
}

function CodeEl({ el, animate }: { el: CodeElement; animate?: boolean }) {
  const fs = el.fontSize ?? 14;
  return (
    <div className="flex h-full w-full flex-col overflow-hidden rounded-lg border border-zinc-200 bg-[#fafafa] shadow-sm">
      <div className="flex h-8 shrink-0 items-center gap-1.5 border-b border-zinc-200 bg-zinc-100 px-3">
        <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
        <span className="ml-2 truncate font-mono text-[12px] text-zinc-500">{el.fileName || el.language}</span>
      </div>
      <pre className="m-0 flex-1 overflow-hidden px-3 py-2 font-mono text-zinc-800" style={{ fontSize: fs, lineHeight: 1.5 }}>
        {el.lines.map((l, i) => (
          <div key={l.id} className="flex" style={animate ? { animation: `code-line 0.3s ease-out ${i * 80}ms both` } : undefined}>
            <span className="mr-3 inline-block w-6 shrink-0 select-none text-right text-zinc-400">{i + 1}</span>
            <span className="whitespace-pre">{highlight(l.content)}</span>
          </div>
        ))}
      </pre>
    </div>
  );
}

export function ElementView({ el, animate, className, extraStyle }: { el: SlideElement; animate?: boolean; className?: string; extraStyle?: CSSProperties }) {
  const h = 'height' in el && el.height != null ? el.height : undefined;
  // Text boxes grow to fit, like OpenMAIC's auto-height text, so nothing is clipped.
  const height = el.type === 'line' ? 1 : el.type === 'text' ? undefined : h;
  const style: CSSProperties = { position: 'absolute', left: el.left, top: el.top, width: el.width, height, minHeight: el.type === 'text' ? h : undefined, rotate: 'rotate' in el && el.rotate ? `${el.rotate}deg` : undefined, ...extraStyle };
  let inner: ReactNode = null;
  switch (el.type) {
    case 'text':
      inner = <TextEl el={el} />;
      break;
    case 'shape':
      inner = <ShapeEl el={el} />;
      break;
    case 'line':
      inner = <LineEl el={el} animate={animate} />;
      break;
    case 'latex':
      inner = <LatexEl el={el} />;
      break;
    case 'chart':
      inner = <Chart el={el} />;
      break;
    case 'table':
      inner = <TableEl el={el} />;
      break;
    case 'code':
      inner = <CodeEl el={el} animate={animate} />;
      break;
    case 'image':
      // eslint-disable-next-line @next/next/no-img-element
      inner = <img src={el.src} alt="" className="h-full w-full object-contain" />;
      break;
  }
  return (
    <div data-el={el.id} className={className} style={style}>
      {inner}
    </div>
  );
}

export interface Effects {
  spotlight?: { elementId: string; dimOpacity?: number; key: number };
  laser?: { elementId: string; color?: string; key: number };
}

function rectOf(elements: SlideElement[], id: string) {
  const el = elements.find((e) => e.id === id);
  if (!el) return null;
  const h = 'height' in el && el.height != null ? el.height : 4;
  return { x: el.left, y: el.top, w: el.width, h };
}

function Spotlight({ elements, fx, W, H }: { elements: SlideElement[]; fx: NonNullable<Effects['spotlight']>; W: number; H: number }) {
  const r = rectOf(elements, fx.elementId);
  const [tight, setTight] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setTight(true));
    return () => cancelAnimationFrame(t);
  }, []);
  if (!r) return null;
  const pad = tight ? 10 : 48;
  const hole = { x: r.x - pad, y: r.y - pad, width: r.w + pad * 2, height: r.h + pad * 2 };
  const trans = 'all 0.7s cubic-bezier(0.16,1,0.3,1)';
  return (
    <svg className="pointer-events-none absolute inset-0 z-20" width={W} height={H}>
      <defs>
        <mask id={`spot-${fx.key}`}>
          <rect width={W} height={H} fill="white" />
          <rect {...hole} rx={14} fill="black" style={{ transition: trans }} />
        </mask>
      </defs>
      <rect width={W} height={H} fill={`rgba(9,9,11,${Math.min(0.55, fx.dimOpacity ?? 0.45)})`} mask={`url(#spot-${fx.key})`} style={{ transition: 'opacity 0.45s ease', opacity: tight ? 1 : 0 }} />
      <rect {...hole} rx={14} fill="none" stroke="rgba(255,255,255,0.85)" strokeWidth={1.5} style={{ transition: trans, opacity: tight ? 1 : 0 }} />
    </svg>
  );
}

function Laser({ elements, fx, W, H }: { elements: SlideElement[]; fx: NonNullable<Effects['laser']>; W: number; H: number }) {
  const r = rectOf(elements, fx.elementId);
  const target = r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : null;
  const corner = target ? { x: target.x < W / 2 ? -20 : W + 20, y: target.y < H / 2 ? -20 : H + 20 } : { x: 0, y: 0 };
  const [pos, setPos] = useState(corner);
  useEffect(() => {
    if (!target) return;
    const t = requestAnimationFrame(() => setPos(target));
    return () => cancelAnimationFrame(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fx.key]);
  if (!target) return null;
  const color = fx.color || '#ff3b30';
  return (
    <div className="pointer-events-none absolute z-30" style={{ left: pos.x, top: pos.y, transition: 'left 0.65s cubic-bezier(0.16,1,0.3,1), top 0.65s cubic-bezier(0.16,1,0.3,1)', animation: 'fade-in 0.2s both' }}>
      <span className="absolute h-3.5 w-3.5 rounded-full border-2 border-white" style={{ background: color, transform: 'translate(-50%,-50%)', boxShadow: `0 0 0 1px ${color}55, 0 0 16px 4px ${color}66` }} />
      <span className="absolute h-3 w-3 rounded-full border-2" style={{ borderColor: color, animation: 'ping-ring 1.5s ease-out infinite' }} />
    </div>
  );
}

export function SlideCanvas({
  elements,
  background,
  width = 1000,
  height = 562.5,
  effects,
  animate,
  leaving,
  enter,
}: {
  elements: SlideElement[];
  background?: SlideBackground;
  width?: number;
  height?: number;
  effects?: Effects;
  /** Whiteboard mode: animate elements in. */
  animate?: boolean;
  /** Ids of elements animating out. */
  leaving?: Set<string>;
  /** Slide mode: elements rise in once, in reading order (top to bottom, left to right). */
  enter?: boolean;
}) {
  const order = useMemo(() => {
    if (!enter) return null;
    const rank = new Map<string, number>();
    [...elements]
      .sort((a, b) => Math.round(a.top / 40) - Math.round(b.top / 40) || a.left - b.left)
      .forEach((el, i) => rank.set(el.id, i));
    return rank;
  }, [enter, elements]);
  return (
    <div className="relative overflow-hidden" style={{ width, height, ...bgStyle(background) }}>
      {elements.map((el, i) => (
        <ElementView
          key={el.id}
          el={el}
          animate={animate}
          className={animate ? (leaving?.has(el.id) ? 'wb-el-out' : 'wb-el') : order ? 'el-in' : undefined}
          extraStyle={
            leaving?.has(el.id)
              ? ({ ['--wb-rot' as string]: `${i % 2 ? -4 : 4}deg`, animationDelay: `${(elements.length - i - 1) * 55}ms` } as CSSProperties)
              : order
                ? { animationDelay: `${120 + Math.min(order.get(el.id) ?? 0, 14) * 55}ms` }
                : undefined
          }
        />
      ))}
      {effects?.spotlight && <Spotlight key={`s${effects.spotlight.key}`} elements={elements} fx={effects.spotlight} W={width} H={height} />}
      {effects?.laser && <Laser key={`l${effects.laser.key}`} elements={elements} fx={effects.laser} W={width} H={height} />}
    </div>
  );
}
