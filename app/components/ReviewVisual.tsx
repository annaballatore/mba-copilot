import {
  ArrowRight,
  ArrowRightCircle,
  BarChart3,
  Clock,
  Filter,
  GitCompare,
  LayoutGrid,
  RefreshCw,
  Shapes,
  Sigma,
  Table,
  type LucideIcon,
} from 'lucide-react';
import { accentFor, darken } from '@/lib/colors';
import type { Visual } from '@/lib/visuals';

const ICONS: Record<Visual['type'], LucideIcon> = {
  flow: ArrowRightCircle,
  cycle: RefreshCw,
  funnel: Filter,
  venn: Shapes,
  compare: GitCompare,
  formula: Sigma,
  stats: BarChart3,
  timeline: Clock,
  matrix: LayoutGrid,
  table: Table,
};

/** A numbered dot in the item's own shade. */
function Badge({ n, color }: { n: number; color: string }) {
  return (
    <span
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white shadow-sm"
      style={{ backgroundColor: color }}
    >
      {n}
    </span>
  );
}

/** One diagram from a Quick Review, drawn in the class's colors. */
export default function ReviewVisual({ visual, color, tint }: { visual: Visual; color: string; tint: string }) {
  const Icon = ICONS[visual.type];
  const ink = darken(color, 0.35);
  const item = (i: number) => accentFor(color, i);

  return (
    <figure className="not-prose my-6 rounded-2xl border p-5 shadow-sm" style={{ backgroundColor: tint, borderColor: `${color}44` }}>
      <figcaption className="mb-4 flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg text-white" style={{ backgroundColor: color }}>
          <Icon className="h-4 w-4" aria-hidden />
        </span>
        {visual.title && <span className="text-base font-bold" style={{ color: ink }}>{visual.title}</span>}
      </figcaption>

      {visual.type === 'flow' && (
        <ol className="flex flex-wrap items-stretch gap-2">
          {visual.steps.map((step, i) => (
            <li key={i} className="flex items-center gap-2">
              <div className="h-full min-w-[10rem] max-w-[15rem] rounded-xl bg-white p-3 shadow-sm" style={{ borderTop: `4px solid ${item(i)}` }}>
                <div className="flex items-center gap-2">
                  <Badge n={i + 1} color={item(i)} />
                  <p className="text-sm font-semibold leading-tight text-slate-900">{step.label}</p>
                </div>
                {step.detail && <p className="mt-2 text-xs leading-snug text-slate-600">{step.detail}</p>}
              </div>
              {i < visual.steps.length - 1 && <ArrowRight className="h-5 w-5 shrink-0" style={{ color: item(i) }} aria-hidden />}
            </li>
          ))}
        </ol>
      )}

      {visual.type === 'timeline' && (
        <ol className="space-y-3">
          {visual.items.map((entry, i) => (
            <li key={i} className="flex gap-3">
              <div className="flex flex-col items-center">
                <Badge n={i + 1} color={item(i)} />
                {i < visual.items.length - 1 && <span className="mt-1 w-0.5 flex-1" style={{ backgroundColor: `${color}55` }} />}
              </div>
              <div className="pb-1">
                <p className="text-sm font-semibold text-slate-900">{entry.label}</p>
                {entry.detail && <p className="text-xs leading-snug text-slate-600">{entry.detail}</p>}
              </div>
            </li>
          ))}
        </ol>
      )}

      {visual.type === 'matrix' && (
        <div>
          {visual.yAxis && <p className="mb-1 text-xs font-semibold text-slate-500">↑ {visual.yAxis}</p>}
          <div className="grid grid-cols-2 gap-2">
            {visual.quadrants.map((quadrant, i) => (
              <div key={i} className="rounded-xl p-3" style={{ backgroundColor: `${item(i)}1f`, borderLeft: `5px solid ${item(i)}` }}>
                <p className="text-sm font-bold" style={{ color: darken(item(i), 0.25) }}>{quadrant.label}</p>
                {quadrant.detail && <p className="mt-1 text-xs leading-snug text-slate-700">{quadrant.detail}</p>}
              </div>
            ))}
          </div>
          {visual.xAxis && <p className="mt-1 text-right text-xs font-semibold text-slate-500">{visual.xAxis} →</p>}
        </div>
      )}

      {visual.type === 'cycle' && (
        <div className="relative mx-auto aspect-square w-full max-w-lg">
          <div className="absolute inset-[16%] rounded-full border-2 border-dashed" style={{ borderColor: `${color}66` }} />
          <div className="absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-white shadow" style={{ backgroundColor: color }}>
            <RefreshCw className="h-7 w-7" aria-hidden />
          </div>
          {visual.steps.map((step, i) => {
            const angle = -Math.PI / 2 + (i * 2 * Math.PI) / visual.steps.length;
            return (
              <div
                key={i}
                className="absolute w-[36%] -translate-x-1/2 -translate-y-1/2 rounded-xl bg-white p-2.5 text-center shadow-md"
                style={{ left: `${50 + 34 * Math.cos(angle)}%`, top: `${50 + 34 * Math.sin(angle)}%`, borderTop: `4px solid ${item(i)}` }}
              >
                <div className="mx-auto mb-1 w-fit">
                  <Badge n={i + 1} color={item(i)} />
                </div>
                <p className="text-xs font-semibold leading-tight text-slate-900">{step.label}</p>
                {step.detail && <p className="mt-0.5 text-[11px] leading-tight text-slate-600">{step.detail}</p>}
              </div>
            );
          })}
        </div>
      )}

      {visual.type === 'funnel' && (
        <div className="space-y-1">
          {visual.layers.map((layer, i) => (
            <div
              key={i}
              className="mx-auto px-6 py-3 text-center text-white"
              style={{
                width: `${100 - (i * 50) / Math.max(visual.layers.length - 1, 1)}%`,
                backgroundColor: item(i),
                clipPath: 'polygon(0 0, 100% 0, 96% 100%, 4% 100%)',
              }}
            >
              <p className="text-sm font-bold">{layer.label}</p>
              {layer.detail && <p className="text-xs leading-snug text-white/90">{layer.detail}</p>}
            </div>
          ))}
        </div>
      )}

      {visual.type === 'venn' && (
        <div>
          {visual.sets.length === 2 ? (
            <div className="relative mx-auto aspect-[2/1] w-full max-w-xl">
              {[15, 35].map((left, i) => (
                <div key={i} className="absolute top-0 h-full w-1/2 rounded-full" style={{ left: `${left}%`, backgroundColor: `${item(i * 3)}66`, border: `2px solid ${item(i * 3)}` }} />
              ))}
              {[25, 75].map((x, i) => (
                <p key={i} className="absolute top-1/2 w-[22%] -translate-x-1/2 -translate-y-1/2 text-center text-sm font-bold text-slate-900" style={{ left: `${x}%` }}>
                  {visual.sets[i].label}
                </p>
              ))}
            </div>
          ) : (
            <div className="relative mx-auto aspect-square w-full max-w-sm">
              {[
                [22, 0],
                [0, 42],
                [44, 42],
              ].map(([left, top], i) => (
                <div key={i} className="absolute h-[56%] w-[56%] rounded-full" style={{ left: `${left}%`, top: `${top}%`, backgroundColor: `${item(i * 3)}59`, border: `2px solid ${item(i * 3)}` }} />
              ))}
              {[
                [50, 17],
                [20, 74],
                [80, 74],
              ].map(([x, y], i) => (
                <p key={i} className="absolute w-[24%] -translate-x-1/2 -translate-y-1/2 text-center text-sm font-bold text-slate-900" style={{ left: `${x}%`, top: `${y}%` }}>
                  {visual.sets[i].label}
                </p>
              ))}
            </div>
          )}
          <ul className="mt-4 space-y-1 text-sm text-slate-700">
            {visual.sets.map((set, i) => set.detail && (
              <li key={i}>
                <strong style={{ color: darken(item(i * 3), 0.2) }}>{set.label}:</strong> {set.detail}
              </li>
            ))}
            {visual.overlap && (
              <li>
                <strong style={{ color: ink }}>Where they overlap:</strong> {visual.overlap}
              </li>
            )}
          </ul>
        </div>
      )}

      {visual.type === 'compare' && (
        <div className="grid gap-3 sm:grid-cols-2">
          {[visual.left, visual.right].map((side, i) => (
            <div key={i} className="overflow-hidden rounded-xl bg-white shadow-sm">
              <p className="px-4 py-2.5 text-sm font-bold text-white" style={{ backgroundColor: item(i * 4) }}>
                {side.title}
              </p>
              <ul className="space-y-2 p-4 text-sm text-slate-700">
                {side.points.map((point, j) => (
                  <li key={j} className="flex gap-2">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: item(i * 4) }} aria-hidden />
                    {point}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {visual.type === 'formula' && (
        <div>
          <p className="rounded-xl px-5 py-5 text-center font-mono text-xl font-bold text-white shadow-sm" style={{ backgroundColor: ink }}>
            {visual.equation}
          </p>
          <dl className="mt-3 grid gap-2 sm:grid-cols-2">
            {visual.variables.map((variable, i) => (
              <div key={i} className="flex items-center gap-3 rounded-xl bg-white px-3 py-2.5 shadow-sm">
                <dt className="flex h-8 min-w-8 items-center justify-center rounded-lg px-2 font-mono text-sm font-bold text-white" style={{ backgroundColor: item(i) }}>
                  {variable.label}
                </dt>
                <dd className="text-sm text-slate-700">{variable.detail}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {visual.type === 'stats' && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {visual.items.map((entry, i) => (
            <div key={i} className="rounded-xl bg-white p-4 text-center shadow-sm" style={{ borderBottom: `5px solid ${item(i)}` }}>
              <p className="text-3xl font-extrabold leading-none" style={{ color: item(i) }}>
                {entry.label}
              </p>
              {entry.detail && <p className="mt-2 text-xs leading-snug text-slate-600">{entry.detail}</p>}
            </div>
          ))}
        </div>
      )}

      {visual.type === 'table' && (
        <div className="overflow-x-auto rounded-xl shadow-sm">
          <table className="w-full border-collapse overflow-hidden rounded-xl bg-white text-left text-sm">
            <thead>
              <tr>
                {visual.columns.map((column, i) => (
                  <th key={i} className="px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-white" style={{ backgroundColor: item(i) }}>
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visual.rows.map((row, r) => (
                <tr key={r} style={{ backgroundColor: r % 2 === 1 ? tint : undefined }} className="border-t border-slate-100">
                  {row.map((cell, c) => (
                    <td key={c} className={`px-3 py-2.5 align-top text-slate-700 ${c === 0 ? 'font-semibold text-slate-900' : ''}`}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </figure>
  );
}
