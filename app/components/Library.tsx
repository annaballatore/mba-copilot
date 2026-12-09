'use client';

import { BookOpen, Contact, FolderCog, Loader2, MessageCircle, Search, Settings, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { courseFolderOf, buildShelves, type Course } from '@/lib/courses';
import { displayName } from '@/lib/course-files';
import ContactsPanel from './ContactsPanel';
import { ago, findByName, type Recent } from '@/lib/library-search';

interface LibraryProps {
  courses: Course[];
  documents: { id: string; filename: string }[];
  loaded: boolean;
  error: string | null;
  recent: Recent[];
  /** The class opened last: marked on its book. */
  activeFolder: string | null;
  /** Opens a class, and a file in it when given. */
  onOpen: (course: Course, fileId?: string) => void;
  onManage: () => void;
  onSettings: () => void;
  onAskAll: () => void;
}

interface PassageHit {
  document_id: string;
  filename: string;
  text: string;
  passage: number;
  slides: string;
}

type Remote =
  | { state: 'idle' }
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'done'; results: PassageHit[] };

function Book({
  course,
  active,
  onOpen,
}: {
  course: Course;
  active: boolean;
  onOpen: (course: Course) => void;
}) {
  const { cover, tint } = course.color;
  const count = course.documentIds.length;
  return (
    <button
      onClick={() => onOpen(course)}
      aria-label={`Open ${course.title}, ${count} ${count === 1 ? 'file' : 'files'}`}
      aria-current={active ? 'true' : undefined}
      className={`group flex min-h-40 w-full flex-col justify-between rounded-2xl border bg-white p-5 text-left shadow-sm transition-all hover:-translate-y-1 hover:shadow-md focus:outline-none focus-visible:ring-4 focus-visible:ring-stone-300 ${
        active ? 'border-stone-400 ring-2 ring-stone-300' : 'border-stone-200'
      }`}
      style={{ backgroundImage: `linear-gradient(90deg, ${cover} 0, ${cover} 8px, ${tint} 8px, ${tint} 100%)` }}
    >
      <span className="pl-3">
        <span className="block break-words font-serif text-lg font-semibold leading-snug text-stone-800">
          {course.title}
        </span>
        {course.instructor && <span className="mt-1 block text-sm text-stone-600">{course.instructor}</span>}
      </span>
      <span className="mt-4 flex items-center justify-between pl-3 text-xs text-stone-600">
        <span>
          {count} {count === 1 ? 'file' : 'files'}
          {active && <span className="ml-2 rounded-full bg-white/80 px-2 py-0.5 font-medium text-stone-700">Last opened</span>}
        </span>
        <BookOpen className="h-4 w-4 opacity-60 transition-opacity group-hover:opacity-100" aria-hidden />
      </span>
    </button>
  );
}

export default function Library({
  courses,
  documents,
  loaded,
  error,
  recent,
  activeFolder,
  onOpen,
  onManage,
  onSettings,
  onAskAll,
}: LibraryProps) {
  const shelves = useMemo(() => buildShelves(courses), [courses]);
  const byFolder = useMemo(() => new Map(courses.map((c) => [c.folder, c])), [courses]);
  const [query, setQuery] = useState('');
  const [contactsOpen, setContactsOpen] = useState(false);
  const [remote, setRemote] = useState<Remote>({ state: 'idle' });
  const [now] = useState(() => Date.now());
  const trimmed = query.trim();
  const searching = trimmed.length >= 2;
  const local = useMemo(
    () => (searching ? findByName(trimmed, courses, documents) : { classes: [], files: [] }),
    [searching, trimmed, courses, documents],
  );

  // Searches the passages a moment after typing stops, so a fast typist sends one request.
  useEffect(() => {
    if (!searching) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRemote({ state: 'idle' });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setRemote({ state: 'loading' });
      // A stalled AI service must not leave the spinner running: give up after 45 seconds.
      const limit = AbortSignal.timeout(45_000);
      try {
        const res = await fetch('/api/backend/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: trimmed }),
          signal: AbortSignal.any([controller.signal, limit]),
        });
        if (!res.ok) throw new Error('Searching inside your files needs the AI service, which isn’t answering right now. Names and classes are still matched above. Try again in a minute.');
        const data = (await res.json()) as { results: PassageHit[] };
        setRemote({ state: 'done', results: data.results });
      } catch (err) {
        if (controller.signal.aborted) return;
        const message = limit.aborted
          ? 'The AI service isn’t answering, so searching inside your files is unavailable for now. Try again in a few minutes. Your classes, slides and reviews still open.'
          : err instanceof Error ? err.message : 'The search didn’t work.';
        setRemote({ state: 'error', message });
      }
    }, 450);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searching, trimmed]);

  const continueCourses = recent
    .map((r) => ({ course: byFolder.get(r.folder), at: r.at }))
    .filter((r): r is { course: Course; at: number } => r.course !== undefined)
    .slice(0, 3);

  const passageResults = remote.state === 'done' ? remote.results : [];
  const nothingFound =
    searching &&
    remote.state === 'done' &&
    local.classes.length === 0 &&
    local.files.length === 0 &&
    passageResults.length === 0;

  return (
    <div className="mx-auto max-w-5xl px-5 py-8 sm:px-8 sm:py-12">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-serif text-4xl font-semibold tracking-tight text-stone-800">Afterclass</h1>
          <p className="mt-2 max-w-md text-base text-stone-600">
            Your classes. Your notes. Knowledge you can come back to.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onAskAll}
            disabled={courses.length === 0}
            className="flex items-center gap-2 rounded-xl bg-stone-800 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-stone-700 disabled:opacity-50"
          >
            <MessageCircle className="h-4 w-4" aria-hidden />
            Ask all your classes
          </button>
          <button
            onClick={onManage}
            className="flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-700 shadow-sm hover:bg-stone-50"
          >
            <FolderCog className="h-4 w-4" aria-hidden />
            Manage materials
          </button>
          <button
            onClick={() => setContactsOpen(true)}
            className="flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-700 shadow-sm hover:bg-stone-50"
          >
            <Contact className="h-4 w-4" aria-hidden />
            Contacts
          </button>
          <button
            onClick={onSettings}
            className="rounded-xl border border-stone-300 bg-white p-2.5 text-stone-600 shadow-sm hover:bg-stone-50"
            title="Settings"
            aria-label="Settings"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="relative mt-8">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-400" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find a concept, class, or reading"
          aria-label="Find a concept, class, or reading"
          className="w-full rounded-2xl border border-stone-300 bg-white py-4 pl-12 pr-12 text-base shadow-sm placeholder:text-stone-400 focus:border-stone-500 focus:outline-none focus:ring-4 focus:ring-stone-200"
        />
        {query && (
          <button
            onClick={() => setQuery('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-stone-400 hover:bg-stone-100"
            aria-label="Clear search"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {searching ? (
        <section className="mt-6" aria-live="polite" aria-label="Search results">
          {local.classes.length > 0 && (
            <div className="mb-6">
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-stone-500">Classes</h2>
              <ul className="space-y-2">
                {local.classes.map((c) => (
                  <li key={c.folder}>
                    <button
                      onClick={() => onOpen(c)}
                      className="flex w-full items-center gap-3 rounded-xl border border-stone-200 bg-white px-4 py-3 text-left hover:border-stone-400"
                    >
                      <span className="h-8 w-2 shrink-0 rounded-full" style={{ backgroundColor: c.color.cover }} />
                      <span className="font-serif font-semibold text-stone-800">{c.title}</span>
                      {c.instructor && <span className="text-sm text-stone-500">{c.instructor}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {local.files.length > 0 && (
            <div className="mb-6">
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-stone-500">Files</h2>
              <ul className="space-y-2">
                {local.files.map((f) => {
                  const course = byFolder.get(f.folder);
                  return (
                    <li key={f.id}>
                      <button
                        onClick={() => course && onOpen(course, f.id)}
                        className="w-full rounded-xl border border-stone-200 bg-white px-4 py-3 text-left hover:border-stone-400"
                      >
                        <span className="block break-words font-medium text-stone-800">{f.name}</span>
                        <span className="text-xs text-stone-500">{f.course}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <div>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-stone-500">
              Inside your materials
            </h2>
            {remote.state === 'loading' && (
              <p className="flex items-center gap-2 text-sm text-stone-500">
                <Loader2 className="h-4 w-4 animate-spin" /> Searching what’s inside your files (this can take a while if the AI service is slow)…
              </p>
            )}
            {remote.state === 'error' && (
              <p role="alert" className="text-sm text-red-700">
                {remote.message}
              </p>
            )}
            <ul className="space-y-2">
              {passageResults.map((hit) => {
                const course = byFolder.get(courseFolderOf(hit.filename));
                const where = hit.slides ? `Slide ${hit.slides}` : `Passage ${hit.passage}`;
                return (
                  <li key={hit.document_id}>
                    <button
                      onClick={() => course && onOpen(course, hit.document_id)}
                      className="w-full rounded-xl border border-stone-200 bg-white px-4 py-3 text-left hover:border-stone-400"
                    >
                      <span className="block text-xs font-medium text-stone-500">
                        {course?.title ?? 'Your materials'} · {displayName(hit.filename)} · {where}
                      </span>
                      <span className="mt-1 block text-sm leading-relaxed text-stone-700">
                        {hit.text.replace(/--- Slide \d+ ---/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220)}…
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {nothingFound && (
              <p className="text-sm text-stone-600">
                Nothing in your materials matches “{trimmed}”. Try other words, or ask a class directly.
              </p>
            )}
          </div>
        </section>
      ) : (
        <>
          {continueCourses.length > 0 && (
            <section className="mt-10" aria-label="Continue learning">
              <h2 className="font-serif text-xl font-semibold text-stone-800">Continue learning</h2>
              <ul className="mt-3 grid gap-3 sm:grid-cols-3">
                {continueCourses.map(({ course, at }) => (
                  <li key={course.folder}>
                    <button
                      onClick={() => onOpen(course)}
                      className="flex h-full w-full flex-col rounded-2xl border border-stone-200 bg-white p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"
                      style={{ borderTop: `5px solid ${course.color.cover}` }}
                    >
                      <span className="break-words font-serif font-semibold text-stone-800">{course.title}</span>
                      <span className="mt-auto pt-3 text-xs text-stone-500">Opened {ago(at, now).toLowerCase()}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="mt-10" aria-label="Your classes">
            <h2 className="font-serif text-xl font-semibold text-stone-800">Your classes</h2>
            <p className="mt-1 text-sm text-stone-600">
              {!loaded
                ? 'Opening your library…'
                : courses.length === 0
                  ? 'No classes yet. Choose Manage materials to add documents or sync Canvas, and each class appears here.'
                  : `${courses.length} ${courses.length === 1 ? 'class' : 'classes'}. Open one to see its slides, readings, and Quick Review.`}
            </p>
            {shelves.map((shelf) => (
              <div key={shelf.label} className="mt-7" role="group" aria-label={shelf.label}>
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-stone-500">{shelf.label}</h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {shelf.courses.map((course) => (
                    <Book key={course.folder} course={course} active={course.folder === activeFolder} onOpen={onOpen} />
                  ))}
                </div>
              </div>
            ))}
          </section>
        </>
      )}
      {contactsOpen && <ContactsPanel courses={courses} onClose={() => setContactsOpen(false)} />}
    </div>
  );
}
