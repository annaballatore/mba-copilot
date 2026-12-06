/**
 * The home page's search and "Continue learning" helpers. Free of React so `node --test`
 * runs it directly.
 */
import { displayName } from './course-files.ts';
import { courseFolderOf, type Course } from './courses.ts';

export const RECENT_KEY = 'afterclass-recent';
const MAX_RECENT = 6;

export interface Recent {
  folder: string;
  at: number;
}

/** The recently opened classes saved in this browser, newest first; anything odd is ignored. */
export function parseRecent(raw: string | null): Recent[] {
  try {
    const data: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(data)) return [];
    return data
      .filter(
        (r): r is Recent =>
          typeof r === 'object' && r !== null && typeof r.folder === 'string' && Number.isFinite(r.at),
      )
      .sort((a, b) => b.at - a.at)
      .slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

/** The list with this class moved to the front. */
export function addRecent(list: Recent[], folder: string, now: number): Recent[] {
  return [{ folder, at: now }, ...list.filter((r) => r.folder !== folder)].slice(0, MAX_RECENT);
}

/** "Just now", "3 hours ago", "Yesterday", "5 days ago", or a date. */
export function ago(at: number, now: number): string {
  const minutes = Math.max(0, Math.round((now - at) / 60000));
  if (minutes < 2) return 'Just now';
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 14) return `${days} days ago`;
  return new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export interface FileHit {
  id: string;
  name: string;
  folder: string;
  course: string;
}

export interface LocalMatches {
  classes: Course[];
  files: FileHit[];
}

function words(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 0);
}

/** Classes and files whose names contain every word typed (the typed words can be part of a word). */
export function findByName(
  query: string,
  courses: Course[],
  documents: { id: string; filename: string }[],
  limit = 8,
): LocalMatches {
  const terms = words(query);
  if (terms.length === 0) return { classes: [], files: [] };
  const has = (haystack: string) => {
    const h = haystack.toLowerCase();
    return terms.every((t) => h.includes(t));
  };
  const byFolder = new Map(courses.map((c) => [c.folder, c]));
  const classes = courses.filter((c) => has(`${c.title} ${c.instructor ?? ''}`)).slice(0, limit);
  const files: FileHit[] = [];
  for (const doc of documents) {
    const folder = courseFolderOf(doc.filename);
    const course = byFolder.get(folder);
    if (!course) continue;
    const name = displayName(doc.filename);
    if (has(name)) files.push({ id: doc.id, name, folder, course: course.title });
    if (files.length === limit) break;
  }
  return { classes, files };
}
