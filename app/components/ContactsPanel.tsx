'use client';

import { Loader2, Mail, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { addedEmailsFor, canvasEmailsFor, canvasTeachersFor, type CanvasCourse } from '@/lib/contacts';
import type { Course } from '@/lib/courses';

const FOUND_CACHE = 'afterclass-contacts-found-v4';
const OWN_CACHE = 'afterclass-contacts-own-v1';

type Found = Record<string, string[]>;

interface Saved {
  classes: Found;
  canvas: CanvasCourse[];
}
type Own = Record<string, string>;

function load<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(window.localStorage.getItem(key) ?? '') as T) ?? fallback;
  } catch {
    return fallback;
  }
}

/** Every class with its professor and the emails printed in its syllabus, plus the student's own. */
export default function ContactsPanel({ courses, onClose }: { courses: Course[]; onClose: () => void }) {
  const [saved, setSaved] = useState<Saved>(() => load<Saved>(FOUND_CACHE, { classes: {}, canvas: [] }));
  const found = saved.classes;
  const [state, setState] = useState<'loading' | 'done' | 'error'>(
    Object.keys(load<Saved>(FOUND_CACHE, { classes: {}, canvas: [] }).classes ?? {}).length > 0 ? 'done' : 'loading',
  );
  const [own, setOwn] = useState<Own>(() => load(OWN_CACHE, {}));

  useEffect(() => {
    if (Object.keys(load<Saved>(FOUND_CACHE, { classes: {}, canvas: [] }).classes ?? {}).length > 0) return;
    const controller = new AbortController();
    const get = async <T,>(path: string, fallback: T): Promise<T> => {
      const res = await fetch(path, { signal: controller.signal });
      return res.ok ? ((await res.json()) as T) : fallback;
    };
    Promise.all([
      get<{ classes: Found }>('/api/backend/contacts', { classes: {} }),
      // Canvas may not be connected, or may hide emails: that only means fewer details here.
      get<{ courses: CanvasCourse[] }>('/api/backend/canvas/teachers', { courses: [] }).catch(() => ({ courses: [] })),
    ])
      .then(([files, canvas]) => {
        const next = { classes: files.classes, canvas: canvas.courses };
        window.localStorage.setItem(FOUND_CACHE, JSON.stringify(next));
        setSaved(next);
        setState('done');
      })
      .catch(() => {
        if (!controller.signal.aborted) setState('error');
      });
    return () => controller.abort();
  }, []);

  const saveOwn = (folder: string, value: string) => {
    const next = { ...own, [folder]: value };
    setOwn(next);
    window.localStorage.setItem(OWN_CACHE, JSON.stringify(next));
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={onClose}>
      <aside
        className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        aria-label="Contacts"
      >
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 p-4">
          <div>
            <h2 className="font-serif text-xl font-bold text-stone-800">Contacts</h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Each class’s professors, with the emails printed in its files. Student assistants are left
              out. Your own notes are saved in this browser only.
            </p>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-1 hover:bg-stone-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {state === 'loading' && (
            <p className="flex items-center gap-2 text-sm text-stone-500">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Reading your class files and Canvas (about a minute the first time)…
            </p>
          )}
          {state === 'error' && (
            <p role="alert" className="text-sm text-red-700">Couldn’t read the syllabi. Close this and try again.</p>
          )}
          {courses.map((course) => {
            const teachers = canvasTeachersFor(course.instructor, saved.canvas ?? []);
            const fromCanvas = [
              ...canvasEmailsFor(course.folder, saved.canvas ?? []),
              ...teachers.flatMap((t) => (t.email ? [t.email] : [])),
            ];
            const added = addedEmailsFor(course.instructor);
            const emails = [...new Set([...added, ...fromCanvas, ...(found[course.folder] ?? [])])];
            const hidden = emails.length > 0 ? [] : teachers.filter((t) => !t.email);
            return (
              <section key={course.folder} className="rounded-xl border border-stone-200 p-3">
                <h3 className="text-sm font-bold text-stone-800">{course.title}</h3>
                <p className="text-xs text-stone-500">
                  {course.instructor ?? 'Professor not named'}
                  {course.term ? ` · ${course.term}` : ''}
                </p>
                {emails.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {emails.map((email) => (
                      <li key={email} className="flex items-center gap-2 text-sm">
                        <Mail className="h-3.5 w-3.5 text-stone-400" aria-hidden />
                        <a href={`mailto:${email}`} className="text-blue-700 underline">{email}</a>
                        <span className="text-xs text-stone-400">
                          {added.includes(email) ? 'from Canvas' : fromCanvas.includes(email) ? 'from Canvas' : 'from the class files'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {hidden.length > 0 && (
                  <p className="mt-2 text-xs text-stone-500">
                    Canvas lists {hidden.map((t) => t.name).join(' and ')} as the teacher
                    {hidden.length > 1 ? 's' : ''} but doesn’t share {hidden.length > 1 ? 'their emails' : 'the email'}.
                  </p>
                )}
                {state === 'done' && emails.length === 0 && (
                  <p className="mt-2 text-xs text-stone-500">
                    No email in this class’s files.{' '}
                    <a
                      href="https://business.columbia.edu/faculty"
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-700 underline"
                    >
                      Look {course.instructor ? 'them' : 'the professor'} up in the CBS faculty directory
                    </a>
                  </p>
                )}
                <input
                  value={own[course.folder] ?? ''}
                  onChange={(e) => saveOwn(course.folder, e.target.value)}
                  placeholder="Your own note or email for this professor"
                  aria-label={`Your note for ${course.title}`}
                  className="mt-2 w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-sm"
                />
              </section>
            );
          })}
        </div>
      </aside>
    </div>
  );
}
