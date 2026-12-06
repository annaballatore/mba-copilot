/**
 * Sorts a class's files into the sections of its book (slides, readings, assignments,
 * syllabus), guessing from each file's name and type. Free of React and Next.js imports so
 * `node --test` runs it directly.
 */

export type FileKind = 'syllabus' | 'slides' | 'readings' | 'assignments' | 'review' | 'other';

export interface BookFile {
  id: string;
  filename: string;
  chunks: number;
  uploaded_at: string;
}

export const REVIEW_FILE_NAME = 'Quick Review.md';

/** The last part of a path, as stored. */
function baseName(filename: string): string {
  return filename.slice(filename.lastIndexOf('/') + 1);
}

/** A file's name as a person would read it: no extension, `+` and %20 turned into spaces. */
export function displayName(filename: string): string {
  let name = baseName(filename).replace(/\.[A-Za-z0-9]{2,5}$/, '').replace(/\+/g, ' ');
  try {
    name = decodeURIComponent(name);
  } catch {
    // A stray % that isn't an escape: keep the name as it is.
  }
  return name.replace(/\s{2,}/g, ' ').trim();
}

const SOURCE_NOTE = /\(Source:\s*([^\n]*?\.(?:pdf|pptx|docx|md|txt|csv))\)/gi;

/** An answer with its "(Source: Class folder/File+name.pdf)" notes shortened to "(Source: File name)". */
export function prettySources(text: string): string {
  return text.replace(SOURCE_NOTE, (_, file: string) => `(Source: ${displayName(file)})`);
}

const NOISE = /seating\s?chart|roster|class\s?list|zoom\s?link/i;
const SYLLABUS = /syllabus|course[\s_]*at[\s_]*a[\s_]*glance/i;
const SLIDES = new RegExp(
  [
    '\\bslides?\\b|\\bdeck\\b|lecture|presentation|\\bppt',
    // "Session 3", "om_session_3", "Lec 03", "Week 2", "Week Three", "Class 4"...
    '(^|[\\s_-])(session|class|week|module|unit|day|chapter|topic|lec|review)[\\s_-]*(\\d{1,2}(?!\\d)|one\\b|two\\b|three|four|five|six|seven|eight|nine|ten\\b|eleven|twelve)',
    // "01-2026S", "S1 - Case", "TLV3 Public Speaking", "9:8 F26 Conflict Management"
    '^\\d{1,2}[-_\\s]20\\d\\d[a-z]?([\\s_-]?annotated)?$',
    '^(?!hwk?\\d|ps\\d|pset|assignment|ex\\d|q\\d)[a-z]{1,4}(?:[1-9]|1\\d)[\\s_+.-]',
    '^\\d{1,2}:\\d{1,2}\\b',
    // "1 - Intro", "2. Interviews", "Zuckerman 1. Product Discovery", "UXAI 3-1"
    '^\\d{1,2}\\s*-\\s+[a-z]',
    '^(?!case|exhibit|figure|table|appendix|chapter)[a-z]+[\\s_+]\\d{1,2}\\.\\s',
    '^(?!hwk?|ps|pset|assignment|ex|q|case|exhibit|figure|table|appendix)[a-z]{2,6}[\\s_-]\\d{1,2}(?:[-_]\\d{1,2})?$',
  ].join('|'),
  'i',
);
const ASSIGNMENTS =
  /assignment|homework|\bhwk?[\s_-]?\d|\bps[\s_-]?\d|problem\s?set|\bpset|\bexam\b|\bquiz|practice|worksheet|\bmemo\b|midterm|\bfinal\b|submission|rubric|instructions|template|\bsurvey\b|case\s?write/i;

/** Which section of the book a file belongs in. */
export function classify(filename: string): FileKind {
  const base = baseName(filename);
  if (base === REVIEW_FILE_NAME) return 'review';
  const name = displayName(filename);
  if (NOISE.test(name)) return 'other';
  if (SYLLABUS.test(name)) return 'syllabus';
  // A startup's pitch or culture deck is case material, not one of the class's own slides.
  if (/(pitch|culture)[\s_-]*deck/i.test(name)) return 'readings';
  // Templates, exercises and poll questions are things to fill in, not slides.
  if (/template|exercise|activity|poll[\s_-]*everywhere|worksheet/i.test(name)) return 'assignments';
  if (/\.pptx?$/i.test(base) || SLIDES.test(name)) return 'slides';
  if (ASSIGNMENTS.test(name)) return 'assignments';
  return 'readings';
}

/** Exam-review handouts: kept after the numbered sessions they follow. */
export function isStudyAid(filename: string): boolean {
  return /^review\b/i.test(displayName(filename));
}

export interface Sections {
  syllabus: BookFile[];
  slides: BookFile[];
  readings: BookFile[];
  assignments: BookFile[];
  review: BookFile | null;
  other: BookFile[];
}

/** A course's files by section, each in natural order (Session 2 before Session 10). */
export function sectionsOf(files: BookFile[]): Sections {
  const sections: Sections = {
    syllabus: [],
    slides: [],
    readings: [],
    assignments: [],
    review: null,
    other: [],
  };
  const sorted = [...files].sort(
    (a, b) =>
      Number(isStudyAid(a.filename)) - Number(isStudyAid(b.filename)) ||
      displayName(a.filename).localeCompare(displayName(b.filename), undefined, {
        numeric: true,
        sensitivity: 'base',
      }),
  );
  for (const file of sorted) {
    const kind = classify(file.filename);
    if (kind === 'review') sections.review = file;
    else sections[kind].push(file);
  }
  return sections;
}

/**
 * What a session's name is once the copies of it are ignored: "01-2026S_annotated" and
 * "Lec 03 RV Multiples_before_class" are the same session as "01-2026S" and "Lec 03 RV
 * Multiples".
 */
export function sessionKey(filename: string): string {
  let name = displayName(filename).toLowerCase();
  const copy = /[\s_-]*(annotated|before[\s_-]?class|after[\s_-]?class|afterclass|class|handout|updated|v\d+)$/;
  while (copy.test(name)) name = name.replace(copy, '');
  return name.replace(/[\s_-]+/g, ' ').trim();
}

/** One file per session: the shortest name of each group of copies (the original), in order. */
export function uniqueSessions<T extends { filename: string }>(files: T[]): T[] {
  const best = new Map<string, T>();
  for (const file of files) {
    const key = sessionKey(file.filename);
    const current = best.get(key);
    if (!current || displayName(file.filename).length < displayName(current.filename).length) {
      best.set(key, file);
    }
  }
  return files.filter((file) => best.get(sessionKey(file.filename)) === file);
}

/**
 * True when a session's name says nothing about its topic ("01-2026S", "Lec 12", "OM session
 * 3"), so a topic should be added to its heading.
 */
export function needsTopic(name: string): boolean {
  const rest = name
    .replace(/\b(om|session|lecture|lec|class|week|day|annotated|s2026|2026s?|chapter|topic)\b/gi, '')
    .replace(/[\d_\s-]+/g, '');
  return rest.length < 6;
}
