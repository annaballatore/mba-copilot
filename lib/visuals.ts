/**
 * The diagrams a Quick Review can hold. The AI writes each one as a small JSON object inside
 * a ```visual block; this checks it and keeps it to a safe size before anything is drawn.
 * Free of React and Next.js imports so `node --test` runs it directly.
 */

export interface Step {
  label: string;
  detail: string;
}

export type Visual =
  | { type: 'flow'; title: string; steps: Step[] }
  | { type: 'timeline'; title: string; items: Step[] }
  | {
      type: 'matrix';
      title: string;
      xAxis: string;
      yAxis: string;
      /** Top-left, top-right, bottom-left, bottom-right. */
      quadrants: Step[];
    }
  | { type: 'table'; title: string; columns: string[]; rows: string[][] }
  /** A loop that repeats. */
  | { type: 'cycle'; title: string; steps: Step[] }
  /** Stages that narrow, widest first. */
  | { type: 'funnel'; title: string; layers: Step[] }
  /** Two or three ideas that overlap; `overlap` says what they share. */
  | { type: 'venn'; title: string; sets: Step[]; overlap: string }
  /** Two things side by side (A versus B, pros and cons). */
  | { type: 'compare'; title: string; left: Side; right: Side }
  /** An equation, with what each part means. */
  | { type: 'formula'; title: string; equation: string; variables: Step[] }
  /** Key numbers: `label` is the figure, `detail` what it measures. */
  | { type: 'stats'; title: string; items: Step[] };

export interface Side {
  title: string;
  points: string[];
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function steps(value: unknown, min: number, max: number): Step[] | null {
  if (!Array.isArray(value)) return null;
  const list = value
    .map((item): Step => {
      const record = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
      return { label: text(record.label ?? record.name, 80), detail: text(record.detail ?? record.note, 240) };
    })
    .filter((step) => step.label !== '');
  return list.length >= min && list.length <= max ? list : null;
}

/** The diagram in a ```visual block's text, or null when it isn't valid. */
export function parseVisual(source: string): Visual | null {
  let data: unknown;
  try {
    data = JSON.parse(source);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const record = data as Record<string, unknown>;
  const title = text(record.title, 100);

  switch (record.type) {
    case 'flow': {
      const list = steps(record.steps, 2, 10);
      return list ? { type: 'flow', title, steps: list } : null;
    }
    case 'timeline': {
      const list = steps(record.items, 2, 16);
      return list ? { type: 'timeline', title, items: list } : null;
    }
    case 'matrix': {
      const list = steps(record.quadrants, 4, 4);
      if (!list) return null;
      return {
        type: 'matrix',
        title,
        xAxis: text(record.x_axis, 60),
        yAxis: text(record.y_axis, 60),
        quadrants: list,
      };
    }
    case 'table': {
      if (!Array.isArray(record.columns) || !Array.isArray(record.rows)) return null;
      const columns = record.columns.map((c) => text(c, 60)).filter((c) => c !== '');
      if (columns.length < 2 || columns.length > 6) return null;
      const rows = record.rows
        .filter((row): row is unknown[] => Array.isArray(row))
        .slice(0, 12)
        .map((row) => columns.map((_, i) => text(row[i], 160)));
      return rows.length > 0 ? { type: 'table', title, columns, rows } : null;
    }
    case 'cycle': {
      const list = steps(record.steps, 3, 6);
      return list ? { type: 'cycle', title, steps: list } : null;
    }
    case 'funnel': {
      const list = steps(record.layers, 3, 6);
      return list ? { type: 'funnel', title, layers: list } : null;
    }
    case 'venn': {
      const list = steps(record.sets, 2, 3);
      return list ? { type: 'venn', title, sets: list, overlap: text(record.overlap, 120) } : null;
    }
    case 'compare': {
      const left = side(record.left);
      const right = side(record.right);
      return left && right ? { type: 'compare', title, left, right } : null;
    }
    case 'formula': {
      const equation = text(record.equation, 160);
      const list = steps(record.variables, 1, 8);
      return equation && list ? { type: 'formula', title, equation, variables: list } : null;
    }
    case 'stats': {
      const list = steps(record.items, 2, 6);
      return list ? { type: 'stats', title, items: list } : null;
    }
    default:
      return null;
  }
}

function side(value: unknown): Side | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  const points = Array.isArray(record.points)
    ? record.points.map((p) => text(p, 160)).filter((p) => p !== '').slice(0, 6)
    : [];
  const title = text(record.title, 80);
  return title && points.length > 0 ? { title, points } : null;
}
