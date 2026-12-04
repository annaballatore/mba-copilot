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

const NOISE = /seating\s?chart|roster|class\s?list|zoom\s?link/i;
const SYLLABUS = /syllabus/i;
const SLIDES =
  /\bslides?\b|\bdeck\b|lecture|presentation|\bppt|^(session|class|week|module|unit|day|chapter|topic|review)[\s_-]*\d/i;
const ASSIGNMENTS =
  /assignment|homework|\bhw\s?\d|problem\s?set|\bpset|\bexam\b|\bquiz|practice|worksheet|\bmemo\b|midterm|\bfinal\b|submission|rubric|instructions|template|\bsurvey\b|case\s?write/i;

/** Which section of the book a file belongs in. */
export function classify(filename: string): FileKind {
  const base = baseName(filename);
  if (base === REVIEW_FILE_NAME) return 'review';
  const name = displayName(filename);
  if (NOISE.test(name)) return 'other';
  if (SYLLABUS.test(name)) return 'syllabus';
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
