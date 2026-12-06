import type { ChartElement } from '@/lib/types';

/** Lightweight SVG charts for the chart types the generator emits. */
export function Chart({ el }: { el: ChartElement }) {
  const { width: W, height: H, chartType } = el;
  const labels = el.data.labels ?? [];
  const series = (el.data.series ?? []).map((s) => (Array.isArray(s) ? s.map((v) => (Number.isFinite(+v) ? +v : 0)) : []));
  const legends = el.data.legends ?? [];
  const colors = el.themeColors?.length ? el.themeColors : ['#5b9bd5', '#ed7d31', '#a5a5a5', '#ffc000', '#4472c4'];
  const text = el.textColor || '#555';
  const fs = Math.max(10, Math.min(14, H / 22));
  const legendH = legends.length > 1 ? fs + 8 : 0;

  if (chartType === 'pie' || chartType === 'ring') {
    const vals = series[0] ?? [];
    const total = vals.reduce((a, b) => a + Math.max(0, b), 0) || 1;
    const r = Math.min(W * 0.32, (H - 8) / 2);
    const cx = W * 0.36;
    const cy = H / 2;
    const starts = vals.map((_, i) => -Math.PI / 2 + (vals.slice(0, i).reduce((a, b) => a + Math.max(0, b), 0) / total) * Math.PI * 2);
    return (
      <svg width={W} height={H}>
        {vals.map((v, i) => {
          const a0 = starts[i];
          const a1 = a0 + (Math.max(0, v) / total) * Math.PI * 2;
          const large = a1 - a0 > Math.PI ? 1 : 0;
          const p = `M${cx},${cy} L${cx + r * Math.cos(a0)},${cy + r * Math.sin(a0)} A${r},${r} 0 ${large} 1 ${cx + r * Math.cos(a1)},${cy + r * Math.sin(a1)} Z`;
          return <path key={i} d={p} fill={colors[i % colors.length]} stroke="#fff" strokeWidth={1.5} />;
        })}
        {chartType === 'ring' && <circle cx={cx} cy={cy} r={r * 0.55} fill="#fff" />}
        {labels.map((l, i) => (
          <g key={i} transform={`translate(${W * 0.72},${cy - (labels.length * (fs + 6)) / 2 + i * (fs + 6)})`}>
            <rect width={fs * 0.8} height={fs * 0.8} fill={colors[i % colors.length]} rx={2} />
            <text x={fs} y={fs * 0.75} fontSize={fs} fill={text}>
              {l} ({vals[i] ?? 0})
            </text>
          </g>
        ))}
      </svg>
    );
  }

  const pad = { l: 40, r: 12, t: 10 + legendH, b: fs + 12 };
  const iw = Math.max(10, W - pad.l - pad.r);
  const ih = Math.max(10, H - pad.t - pad.b);
  const all = series.flat();
  const max = Math.max(1, ...all);
  const min = Math.min(0, ...all);
  const y = (v: number) => pad.t + ih - ((v - min) / (max - min || 1)) * ih;
  const n = Math.max(1, labels.length || series[0]?.length || 1);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => min + t * (max - min));
  const fmt = (v: number) => (Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : `${Math.round(v * 10) / 10}`);

  const axes = (
    <g>
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={pad.l} x2={pad.l + iw} y1={y(t)} y2={y(t)} stroke="#e5e7eb" />
          <text x={pad.l - 6} y={y(t) + fs / 3} fontSize={fs * 0.85} fill={text} textAnchor="end">
            {fmt(t)}
          </text>
        </g>
      ))}
      {labels.map((l, i) => (
        <text key={i} x={pad.l + (iw / n) * (i + 0.5)} y={H - 4} fontSize={fs * 0.9} fill={text} textAnchor="middle">
          {l}
        </text>
      ))}
    </g>
  );
  const legend = legends.length > 1 && (
    <g>
      {legends.map((l, i) => (
        <g key={i} transform={`translate(${pad.l + i * Math.min(140, iw / legends.length)},4)`}>
          <rect width={fs * 0.8} height={fs * 0.8} fill={colors[i % colors.length]} rx={2} />
          <text x={fs} y={fs * 0.75} fontSize={fs * 0.9} fill={text}>
            {l}
          </text>
        </g>
      ))}
    </g>
  );

  if (chartType === 'bar' || chartType === 'column') {
    const groupW = iw / n;
    const bw = (groupW * 0.7) / Math.max(1, series.length);
    return (
      <svg width={W} height={H}>
        {axes}
        {legend}
        {series.map((s, si) =>
          s.map((v, i) => {
            const x = pad.l + groupW * i + groupW * 0.15 + bw * si;
            return <rect key={`${si}-${i}`} x={x} y={Math.min(y(v), y(0))} width={bw} height={Math.abs(y(0) - y(v))} fill={colors[si % colors.length]} rx={2} />;
          }),
        )}
      </svg>
    );
  }

  if (chartType === 'radar') {
    const cx = W / 2;
    const cy = (H + legendH) / 2;
    const r = Math.min(W, H - legendH) / 2 - fs * 2;
    const pt = (i: number, v: number) => {
      const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
      const k = (v / max) * r;
      return [cx + k * Math.cos(a), cy + k * Math.sin(a)];
    };
    return (
      <svg width={W} height={H}>
        {legend}
        {[0.33, 0.66, 1].map((k) => (
          <polygon key={k} points={labels.map((_, i) => pt(i, max * k).join(',')).join(' ')} fill="none" stroke="#e5e7eb" />
        ))}
        {labels.map((l, i) => {
          const [lx, ly] = pt(i, max * 1.15);
          return (
            <text key={i} x={lx} y={ly} fontSize={fs * 0.9} fill={text} textAnchor="middle">
              {l}
            </text>
          );
        })}
        {series.map((s, si) => (
          <polygon key={si} points={s.map((v, i) => pt(i, v).join(',')).join(' ')} fill={colors[si % colors.length]} fillOpacity={0.25} stroke={colors[si % colors.length]} strokeWidth={2} />
        ))}
      </svg>
    );
  }

  const xAt = (i: number) => pad.l + (iw / n) * (i + 0.5);
  return (
    <svg width={W} height={H}>
      {axes}
      {legend}
      {series.map((s, si) => {
        const c = colors[si % colors.length];
        const pts = s.map((v, i) => `${xAt(i)},${y(v)}`).join(' ');
        if (chartType === 'scatter') return s.map((v, i) => <circle key={`${si}-${i}`} cx={xAt(i)} cy={y(v)} r={4} fill={c} />);
        return (
          <g key={si}>
            {chartType === 'area' && <polygon points={`${xAt(0)},${y(0)} ${pts} ${xAt(s.length - 1)},${y(0)}`} fill={c} fillOpacity={0.2} />}
            <polyline points={pts} fill="none" stroke={c} strokeWidth={2.5} strokeLinejoin="round" />
            {s.map((v, i) => (
              <circle key={i} cx={xAt(i)} cy={y(v)} r={3} fill={c} />
            ))}
          </g>
        );
      })}
    </svg>
  );
}
