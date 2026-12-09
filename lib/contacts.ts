/**
 * Matches Canvas teachers to the professors named in a class folder, and merges their emails
 * with the ones found in the class files. Free of React and Next.js imports so `node --test`
 * runs it directly.
 */

export interface CanvasTeacher {
  name: string;
  email: string | null;
}

export interface CanvasCourse {
  name: string;
  teachers: CanvasTeacher[];
  /** Emails printed on the course's Canvas syllabus page. */
  emails?: string[];
}

const squash = (text: string) =>
  text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z]/g, '');

/** The professors in "Marc de Kuyper and Gaia Marchisio". */
export function professorNames(instructor: string | null): string[] {
  return (instructor ?? '')
    .split(/,|&|\band\b/)
    .map((n) => n.trim())
    .filter((n) => n.split(/\s+/).length >= 2);
}

/** Whether a Canvas teacher is one of the class's professors (same surname and first initial). */
export function isProfessor(teacher: string, professors: string[]): boolean {
  const parts = teacher.split(/\s+/);
  const surname = squash(parts[parts.length - 1] ?? '');
  return professors.some((p) => {
    const words = p.split(/\s+/);
    return squash(words[words.length - 1]) === surname && squash(words[0])[0] === squash(parts[0] ?? '')[0];
  });
}

/** The Canvas teachers who teach this class: those in a Canvas course whose teachers include a professor. */
export function canvasTeachersFor(instructor: string | null, courses: CanvasCourse[]): CanvasTeacher[] {
  const professors = professorNames(instructor);
  const found = new Map<string, CanvasTeacher>();
  for (const course of courses) {
    for (const teacher of course.teachers) {
      if (isProfessor(teacher.name, professors)) found.set(squash(teacher.name), teacher);
    }
  }
  return [...found.values()];
}

/** The emails on the Canvas syllabus page of the course that is this class (same name). */
export function canvasEmailsFor(folder: string, courses: CanvasCourse[]): string[] {
  const wanted = squash(folder);
  return [...new Set(courses.filter((c) => squash(c.name) === wanted).flatMap((c) => c.emails ?? []))];
}

/**
 * Emails the student read off Canvas and asked to have added, by professor. They are the
 * professors' public CBS directory addresses; a professor shows these in every class they teach.
 */
export const ADDED_CONTACTS: Record<string, string[]> = {
  'Marc de Kuyper': ['md4721@columbia.edu'],
  'Gaia Marchisio': ['gm3055@gsb.columbia.edu'],
};

export function addedEmailsFor(instructor: string | null): string[] {
  const professors = professorNames(instructor);
  return Object.entries(ADDED_CONTACTS).flatMap(([name, emails]) => (isProfessor(name, professors) ? emails : []));
}
