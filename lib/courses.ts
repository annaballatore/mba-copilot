/**
 * Turns the document list into "books": one per course, read from the top folder's name
 * ("Marketing (Kristen Lane) SP2026"). Free of React and Next.js imports so `node --test`
 * runs it directly.
 */

export interface CourseDoc {
  id: string;
  filename: string;
}

export interface BookColor {
  /** Cover colour. */
  cover: string;
  /** Darker edge, for the spine. */
  spine: string;
  /** Light tint, for backgrounds on the course page. */
  tint: string;
}

export interface Course {
  /** The top folder's exact name: what a document's path starts with. */
  folder: string;
  title: string;
  instructor: string | null;
  /** "SP2026", or null when the folder name has no term. */
  term: string | null;
  documentIds: string[];
  color: BookColor;
}

export interface Shelf {
  /** "Fall 2026", or "Other". */
  label: string;
  courses: Course[];
}

export const OTHER_FOLDER = 'Other documents';

const NAME_PATTERN = /^(.*?)\s*\(([^()]*)\)\s*(SP|SU|FA|WI)(\d{4})\s*$/;
const TERM_ONLY_PATTERN = /^(.*?)\s*(SP|SU|FA|WI)(\d{4})\s*$/;
const TERM_NAMES: Record<string, string> = {
  WI: 'Winter',
  SP: 'Spring',
  SU: 'Summer',
  FA: 'Fall',
};
// Later in the calendar year first within a year.
const TERM_ORDER: Record<string, number> = { WI: 0, SP: 1, SU: 2, FA: 3 };

export const BOOK_COLORS: BookColor[] = [
  { cover: '#2563eb', spine: '#1e40af', tint: '#eff6ff' }, // blue
  { cover: '#dc2626', spine: '#991b1b', tint: '#fef2f2' }, // red
  { cover: '#059669', spine: '#065f46', tint: '#ecfdf5' }, // green
  { cover: '#d97706', spine: '#92400e', tint: '#fffbeb' }, // amber
  { cover: '#7c3aed', spine: '#5b21b6', tint: '#f5f3ff' }, // purple
  { cover: '#db2777', spine: '#9d174d', tint: '#fdf2f8' }, // pink
  { cover: '#0891b2', spine: '#155e75', tint: '#ecfeff' }, // teal
  { cover: '#ea580c', spine: '#9a3412', tint: '#fff7ed' }, // orange
  { cover: '#4f46e5', spine: '#3730a3', tint: '#eef2ff' }, // indigo
  { cover: '#65a30d', spine: '#3f6212', tint: '#f7fee7' }, // lime
];

/** The same folder always gets the same colour, however many courses are added later. */
export function colorFor(folder: string): BookColor {
  let hash = 0;
  for (const char of folder) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return BOOK_COLORS[hash % BOOK_COLORS.length];
}

/** "Lead_ People" reads better as "Lead: People" (a colon can't be in a Canvas folder name). */
function tidyTitle(raw: string): string {
  return raw.replace(/_\s+/g, ': ').replace(/\s{2,}/g, ' ').trim();
}

/** Title, instructor and term of a course folder name; whatever isn't there is null. */
export function parseCourseFolder(folder: string): {
  title: string;
  instructor: string | null;
  term: string | null;
} {
  const full = NAME_PATTERN.exec(folder);
  if (full) {
    return {
      title: tidyTitle(full[1]),
      instructor: full[2].trim() || null,
      term: `${full[3]}${full[4]}`,
    };
  }
  const termOnly = TERM_ONLY_PATTERN.exec(folder);
  if (termOnly) {
    return { title: tidyTitle(termOnly[1]), instructor: null, term: `${termOnly[2]}${termOnly[3]}` };
  }
  return { title: tidyTitle(folder), instructor: null, term: null };
}

/** "SP2026" as "Spring 2026". */
export function termLabel(term: string): string {
  return `${TERM_NAMES[term.slice(0, 2)] ?? term.slice(0, 2)} ${term.slice(2)}`;
}

/** The course folder a document belongs to: the first part of its path. */
export function courseFolderOf(filename: string): string {
  const slash = filename.indexOf('/');
  return slash === -1 ? OTHER_FOLDER : filename.slice(0, slash);
}

/** Every course in the documents, newest term first, then by title. */
export function buildCourses(documents: CourseDoc[]): Course[] {
  const byFolder = new Map<string, string[]>();
  for (const doc of documents) {
    const folder = courseFolderOf(doc.filename);
    const ids = byFolder.get(folder);
    if (ids) ids.push(doc.id);
    else byFolder.set(folder, [doc.id]);
  }
  const courses: Course[] = [...byFolder].map(([folder, documentIds]) => ({
    folder,
    ...parseCourseFolder(folder),
    documentIds,
    color: colorFor(folder),
  }));
  return courses.sort(compareCourses);
}

function termRank(term: string | null): number {
  if (!term) return -1;
  return Number(term.slice(2)) * 10 + (TERM_ORDER[term.slice(0, 2)] ?? 0);
}

function compareCourses(a: Course, b: Course): number {
  return termRank(b.term) - termRank(a.term) || a.title.localeCompare(b.title);
}

/** The courses grouped by term, one shelf each, newest first; no-term courses go last. */
export function buildShelves(courses: Course[]): Shelf[] {
  const shelves: Shelf[] = [];
  for (const course of [...courses].sort(compareCourses)) {
    const label = course.term ? termLabel(course.term) : 'Other';
    const last = shelves[shelves.length - 1];
    if (last && last.label === label) last.courses.push(course);
    else shelves.push({ label, courses: [course] });
  }
  return shelves;
}
