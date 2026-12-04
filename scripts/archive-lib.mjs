// Pure helpers for `npm run archive`: where each original file goes, and the offline pages
// (an index for the whole library and one "book" per class). No file or network access here,
// so `node --test` runs them directly.
import { classify, displayName } from '../lib/course-files.ts';
import { buildShelves, parseCourseFolder, colorFor } from '../lib/courses.ts';
import { parseVisual } from '../lib/visuals.ts';
import { accentFor, darken } from '../lib/colors.ts';

/** Folder name inside a class for each kind of file. */
export const SECTION_FOLDERS = {
  slides: 'Slides',
  readings: 'Readings',
  assignments: 'Assignments',
  syllabus: 'Syllabus',
  other: 'Other',
};
const SECTION_ORDER = ['slides', 'readings', 'assignments', 'syllabus', 'other'];
const SECTION_TITLES = {
  slides: 'Slides & sessions',
  readings: 'Readings & cases',
  assignments: 'Assignments',
  syllabus: 'Syllabus',
  other: 'Other',
};

/** A name safe on Windows, Mac and Google Drive: no slashes, colons or other path characters. */
export function safeName(name) {
  const cleaned = name
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .replace(/[. ]+$/, '');
  return cleaned.slice(0, 120) || 'file';
}

/** `name.ext`, `name (2).ext`, … : the first not in `taken` (compared ignoring case). */
export function uniqueName(name, taken) {
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  let candidate = name;
  for (let n = 2; taken.has(candidate.toLowerCase()); n += 1) candidate = `${stem} (${n})${ext}`;
  taken.add(candidate.toLowerCase());
  return candidate;
}

/**
 * Where each of a class's files goes: `Section/Readable name.ext`, in order. `files` are the
 * names of the original files (as downloaded, so still `+`-encoded).
 */
export function planClass(courseFolder, files) {
  const taken = new Set();
  return [...files]
    .sort((a, b) => displayName(a).localeCompare(displayName(b), undefined, { numeric: true }))
    .map((file) => {
      const kind = classify(`${courseFolder}/${file}`);
      const ext = /\.[A-Za-z0-9]{2,5}$/.exec(file)?.[0] ?? '';
      const readable = uniqueName(safeName(displayName(file)) + ext.toLowerCase(), taken);
      const section = kind === 'review' ? 'other' : kind;
      return { source: file, section, dest: `${SECTION_FOLDERS[section]}/${readable}`, title: displayName(file) };
    });
}

export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** A relative link: each part of the path encoded, so spaces and symbols survive. */
export function linkTo(path) {
  return path.split('/').map(encodeURIComponent).join('/');
}

function inline(text) {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(?<![*\w])\*(?!\s)(.+?)\*(?![*\w])/g, '<em>$1</em>')
    .replace(/`(.+?)`/g, '<code>$1</code>');
}

const ICON_FOR = {
  flow: '➜', cycle: '↻', funnel: '▽', venn: '◍', compare: '⚖', formula: 'Σ',
  stats: '▮', timeline: '◔', matrix: '▦', table: '▤',
};
const card = (accent) =>
  `background:#fff;border-radius:12px;padding:12px 14px;box-shadow:0 1px 3px rgba(0,0,0,.15);border-top:4px solid ${accent}`;
const dot = (n, accent) =>
  `<span style="display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:50%;background:${accent};color:#fff;font:700 13px system-ui,sans-serif;flex-shrink:0">${n}</span>`;

/** One diagram from a Quick Review as plain HTML, so the offline book needs no scripts. */
export function visualToHtml(visual, color = '#2563eb', tint = '#eff6ff') {
  const item = (i) => accentFor(color, i);
  const ink = darken(color, 0.35);
  const label = (step) =>
    `<strong>${escapeHtml(step.label)}</strong>${step.detail ? `<br><span class="muted">${escapeHtml(step.detail)}</span>` : ''}`;
  let inner = '';
  if (visual.type === 'flow') {
    inner = `<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:stretch">${visual.steps
      .map(
        (step, i) =>
          `<div style="display:flex;align-items:center;gap:8px"><div style="${card(item(i))};min-width:160px;max-width:240px"><div style="display:flex;align-items:center;gap:8px">${dot(i + 1, item(i))}<strong style="font-family:system-ui,sans-serif;font-size:14px">${escapeHtml(step.label)}</strong></div>${step.detail ? `<div class="muted" style="margin-top:8px;font-size:12px">${escapeHtml(step.detail)}</div>` : ''}</div>${i < visual.steps.length - 1 ? `<span style="color:${item(i)};font-size:20px">→</span>` : ''}</div>`,
      )
      .join('')}</div>`;
  } else if (visual.type === 'timeline') {
    inner = visual.items
      .map(
        (entry, i) =>
          `<div style="display:flex;gap:12px;margin-bottom:10px">${dot(i + 1, item(i))}<div>${label(entry)}</div></div>`,
      )
      .join('');
  } else if (visual.type === 'matrix') {
    inner = `${visual.yAxis ? `<p class="muted" style="margin:0 0 4px"><b>↑ ${escapeHtml(visual.yAxis)}</b></p>` : ''}<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">${visual.quadrants
      .map(
        (q, i) =>
          `<div style="background:${item(i)}1f;border-left:5px solid ${item(i)};border-radius:10px;padding:10px 12px;font-family:system-ui,sans-serif;font-size:14px">${label(q)}</div>`,
      )
      .join('')}</div>${visual.xAxis ? `<p class="muted" style="margin:4px 0 0;text-align:right"><b>${escapeHtml(visual.xAxis)} →</b></p>` : ''}`;
  } else if (visual.type === 'cycle') {
    const n = visual.steps.length;
    inner = `<div style="position:relative;width:100%;max-width:500px;aspect-ratio:1;margin:0 auto"><div style="position:absolute;inset:16%;border:2px dashed ${color}66;border-radius:50%"></div><div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:56px;height:56px;border-radius:50%;background:${color};color:#fff;display:flex;align-items:center;justify-content:center;font-size:28px">↻</div>${visual.steps
      .map((step, i) => {
        const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
        return `<div style="${card(item(i))};position:absolute;width:36%;box-sizing:border-box;text-align:center;left:${50 + 34 * Math.cos(angle)}%;top:${50 + 34 * Math.sin(angle)}%;transform:translate(-50%,-50%);padding:8px;font-size:12px">${dot(i + 1, item(i))}<br>${label(step)}</div>`;
      })
      .join('')}</div>`;
  } else if (visual.type === 'funnel') {
    const n = Math.max(visual.layers.length - 1, 1);
    inner = visual.layers
      .map(
        (layer, i) =>
          `<div style="margin:0 auto 4px;width:${100 - (i * 50) / n}%;background:${item(i)};color:#fff;clip-path:polygon(0 0,100% 0,96% 100%,4% 100%);padding:12px 24px;text-align:center;box-sizing:border-box"><strong style="font-family:system-ui,sans-serif">${escapeHtml(layer.label)}</strong>${layer.detail ? `<br><span style="font:12px system-ui,sans-serif">${escapeHtml(layer.detail)}</span>` : ''}</div>`,
      )
      .join('');
  } else if (visual.type === 'venn') {
    const sets = visual.sets;
    const circle = (left, top, w, h, i, alpha) =>
      `<div style="position:absolute;left:${left}%;top:${top}%;width:${w}%;height:${h}%;border-radius:50%;background:${item(i * 3)}${alpha};border:2px solid ${item(i * 3)};box-sizing:border-box"></div>`;
    const name = (x, y, w, text) =>
      `<div style="position:absolute;left:${x}%;top:${y}%;width:${w}%;transform:translate(-50%,-50%);text-align:center;font:700 14px system-ui,sans-serif">${escapeHtml(text)}</div>`;
    const drawing =
      sets.length === 2
        ? `<div style="position:relative;width:100%;max-width:560px;aspect-ratio:2/1;margin:0 auto">${circle(15, 0, 50, 100, 0, '66')}${circle(35, 0, 50, 100, 1, '66')}${name(25, 50, 22, sets[0].label)}${name(75, 50, 22, sets[1].label)}</div>`
        : `<div style="position:relative;width:100%;max-width:400px;aspect-ratio:1;margin:0 auto">${circle(22, 0, 56, 56, 0, '59')}${circle(0, 42, 56, 56, 1, '59')}${circle(44, 42, 56, 56, 2, '59')}${name(50, 17, 24, sets[0].label)}${name(20, 74, 24, sets[1].label)}${name(80, 74, 24, sets[2].label)}</div>`;
    const legend = sets
      .filter((set) => set.detail)
      .map(
        (set, i) =>
          `<li><strong style="color:${darken(item(i * 3), 0.2)}">${escapeHtml(set.label)}:</strong> ${escapeHtml(set.detail)}</li>`,
      )
      .join('');
    inner = `${drawing}<ul class="muted" style="margin:14px 0 0;padding-left:18px">${legend}${visual.overlap ? `<li><strong style="color:${ink}">Where they overlap:</strong> ${escapeHtml(visual.overlap)}</li>` : ''}</ul>`;
  } else if (visual.type === 'compare') {
    inner = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${[visual.left, visual.right]
      .map(
        (side, i) =>
          `<div style="background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.15)"><div style="background:${item(i * 4)};color:#fff;padding:10px 14px;font:700 14px system-ui,sans-serif">${escapeHtml(side.title)}</div><ul style="margin:0;padding:12px 14px 12px 30px;font:14px system-ui,sans-serif">${side.points.map((point) => `<li style="margin:6px 0">${escapeHtml(point)}</li>`).join('')}</ul></div>`,
      )
      .join('')}</div>`;
  } else if (visual.type === 'formula') {
    inner = `<div style="background:${ink};color:#fff;border-radius:12px;text-align:center;font:700 20px ui-monospace,Menlo,monospace;padding:20px">${escapeHtml(visual.equation)}</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px">${visual.variables
      .map(
        (v, i) =>
          `<div style="background:#fff;border-radius:10px;padding:10px 12px;box-shadow:0 1px 3px rgba(0,0,0,.15);display:flex;gap:12px;align-items:center;font:14px system-ui,sans-serif"><span style="background:${item(i)};color:#fff;border-radius:8px;padding:4px 10px;font:700 14px ui-monospace,Menlo,monospace">${escapeHtml(v.label)}</span>${escapeHtml(v.detail)}</div>`,
      )
      .join('')}</div>`;
  } else if (visual.type === 'stats') {
    inner = `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px">${visual.items
      .map(
        (entry, i) =>
          `<div style="background:#fff;border-radius:12px;padding:16px;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,.15);border-bottom:5px solid ${item(i)}"><div style="font:800 30px system-ui,sans-serif;color:${item(i)}">${escapeHtml(entry.label)}</div>${entry.detail ? `<div class="muted" style="margin-top:6px">${escapeHtml(entry.detail)}</div>` : ''}</div>`,
      )
      .join('')}</div>`;
  } else if (visual.type === 'table') {
    inner = `<table style="width:100%;border-collapse:collapse;background:#fff;font-family:system-ui,sans-serif;font-size:14px;border-radius:12px;overflow:hidden"><thead><tr>${visual.columns
      .map(
        (c, i) =>
          `<th style="background:${item(i)};color:#fff;text-align:left;padding:10px 12px;font-size:12px;text-transform:uppercase;letter-spacing:.05em">${escapeHtml(c)}</th>`,
      )
      .join('')}</tr></thead><tbody>${visual.rows
      .map(
        (row, r) =>
          `<tr${r % 2 === 1 ? ` style="background:${tint}"` : ''}>${row.map((cell, c) => `<td style="padding:10px 12px;border-top:1px solid #f1f5f9;vertical-align:top${c === 0 ? ';font-weight:600' : ''}">${escapeHtml(cell)}</td>`).join('')}</tr>`,
      )
      .join('')}</tbody></table>`;
  }
  const head = `<div style="display:flex;align-items:center;gap:10px;margin-bottom:14px"><span style="background:${color};color:#fff;width:32px;height:32px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;font-size:16px">${ICON_FOR[visual.type] ?? '◆'}</span>${visual.title ? `<span style="color:${ink};font:700 16px system-ui,sans-serif">${escapeHtml(visual.title)}</span>` : ''}</div>`;
  return `<figure style="margin:22px 0;padding:18px;border-radius:16px;background:${tint};border:1px solid ${color}44;box-shadow:0 1px 3px rgba(0,0,0,.08)">${head}${inner}</figure>`;
}

/** The small part of Markdown a Quick Review uses: headings, lists, bold, paragraphs, diagrams. */
export function markdownToHtml(markdown, color, tint) {
  const out = [];
  let list = null;
  let fence = null;
  const close = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };
  for (const raw of markdown.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    if (fence) {
      if (line.trim().startsWith('```')) {
        const source = fence.lines.join('\n');
        const visual = fence.lang === 'visual' ? parseVisual(source) : null;
        if (visual) out.push(visualToHtml(visual, color, tint));
        else if (fence.lang !== 'visual') out.push(`<pre>${escapeHtml(source)}</pre>`);
        fence = null;
      } else {
        fence.lines.push(line);
      }
      continue;
    }
    const opening = /^\s*```\s*(\w*)/.exec(line);
    if (opening) {
      close();
      fence = { lang: opening[1], lines: [] };
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (heading) {
      close();
      out.push(`<h${heading[1].length + 1}>${inline(heading[2])}</h${heading[1].length + 1}>`);
    } else if (bullet || numbered) {
      const tag = bullet ? 'ul' : 'ol';
      if (list !== tag) {
        close();
        out.push(`<${tag}>`);
        list = tag;
      }
      out.push(`<li>${inline((bullet ?? numbered)[1])}</li>`);
    } else if (line.trim() === '') {
      close();
    } else {
      close();
      out.push(`<p>${inline(line)}</p>`);
    }
  }
  close();
  return out.join('\n');
}

const STYLE = `
  body{font-family:Georgia,'Times New Roman',serif;margin:0;color:#1e293b;background:#f8fafc}
  a{color:inherit} .wrap{max-width:900px;margin:0 auto;padding:24px}
  h1,h2,h3{line-height:1.25} ul.files{list-style:none;padding:0}
  ul.files li{background:#fff;border:1px solid #e2e8f0;border-radius:10px;margin:8px 0}
  ul.files a{display:block;padding:12px 16px;text-decoration:none;font-family:system-ui,sans-serif}
  ul.files a:hover{background:#f1f5f9;border-radius:10px}
  .muted{color:#64748b;font-family:system-ui,sans-serif;font-size:14px}
  .review{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:8px 28px;font-family:system-ui,sans-serif;line-height:1.6}
`;

function page(title, body, head = '') {
  return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style>${STYLE}${head}</style></head><body>${body}</body></html>\n`;
}

/**
 * One class's offline book. `entries` come from planClass (only those actually copied);
 * `review` is the Quick Review's Markdown, or null.
 */
export function renderClassPage(courseFolder, entries, review) {
  const { title, instructor, term } = parseCourseFolder(courseFolder);
  const { cover, spine, tint } = colorFor(courseFolder);
  const sections = SECTION_ORDER.map((section) => {
    const items = entries.filter((e) => e.section === section);
    if (items.length === 0) return '';
    const list = items
      .map((e) => `<li><a href="${linkTo(e.dest)}">${escapeHtml(e.title)}</a></li>`)
      .join('\n');
    return `<h2 id="${section}">${SECTION_TITLES[section]} <span class="muted">(${items.length})</span></h2><ul class="files">${list}</ul>`;
  }).join('\n');
  const reviewBlock = review
    ? `<h2 id="review">Quick review</h2><div class="review">${markdownToHtml(review, cover, tint)}</div>`
    : '';
  const nav = [
    ...(review ? ['<a href="#review">Quick review</a>'] : []),
    ...SECTION_ORDER.filter((s) => entries.some((e) => e.section === s)).map(
      (s) => `<a href="#${s}">${SECTION_TITLES[s]}</a>`,
    ),
  ].join(' · ');
  const body = `
  <header style="background:${cover};background-image:linear-gradient(135deg,rgba(255,255,255,.15),rgba(0,0,0,.15));color:#fff">
    <div class="wrap"><p class="muted" style="color:rgba(255,255,255,.85)"><a href="../index.html">← Library</a></p>
    <p class="muted" style="color:rgba(255,255,255,.85);text-transform:uppercase;letter-spacing:.08em;margin:0">${escapeHtml(instructor ?? 'Class')}${term ? ` · ${escapeHtml(term)}` : ''}</p>
    <h1 style="margin:.2em 0 .4em">${escapeHtml(title)}</h1>
    <p class="muted" style="color:#fff">${nav}</p></div></header>
  <div style="background:${tint};border-top:4px solid ${spine}"><div class="wrap">${reviewBlock}${sections}</div></div>`;
  return page(title, body);
}

/** The library page: one shelf per term, a coloured book per class. */
export function renderLibraryPage(courses, generatedOn) {
  const shelves = buildShelves(courses);
  const body = `<div class="wrap"><h1>Class archive</h1>
  <p class="muted">Open a class to see its slides, readings, assignments and syllabus. Everything here works offline. Saved ${escapeHtml(generatedOn)}.</p>
  ${shelves
    .map(
      (shelf) => `<h2>${escapeHtml(shelf.label)}</h2><div style="display:flex;flex-wrap:wrap;gap:14px">${shelf.courses
        .map(
          (c) => `<a href="${linkTo(c.folder)}/index.html" style="text-decoration:none;color:#fff;background:${c.color.cover};border-left:12px solid ${c.color.spine};border-radius:4px 10px 10px 4px;width:170px;height:200px;padding:14px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;box-shadow:0 2px 6px rgba(0,0,0,.25)"><span class="muted" style="color:rgba(255,255,255,.85);text-transform:uppercase;font-size:11px;letter-spacing:.06em">${escapeHtml(c.instructor ?? 'Class')}</span><strong style="font-size:18px;line-height:1.25">${escapeHtml(c.title)}</strong><span class="muted" style="color:#fff;font-size:12px">${c.documentIds.length} files</span></a>`,
        )
        .join('')}</div>`,
    )
    .join('\n')}</div>`;
  return page('Class archive', body);
}
