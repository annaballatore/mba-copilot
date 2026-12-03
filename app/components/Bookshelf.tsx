'use client';

import { BookOpen } from 'lucide-react';
import { useMemo } from 'react';
import { buildShelves, type Course } from '@/lib/courses';

interface BookshelfProps {
  courses: Course[];
  loaded: boolean;
  error: string | null;
  onOpen: (course: Course) => void;
}

function Book({ course, onOpen }: { course: Course; onOpen: (course: Course) => void }) {
  const { cover, spine } = course.color;
  const count = course.documentIds.length;
  return (
    <div className="px-2 pt-2">
      <button
        onClick={() => onOpen(course)}
        title={`Open ${course.title}`}
        aria-label={`Open ${course.title}, ${count} ${count === 1 ? 'file' : 'files'}`}
        className="group relative flex h-56 w-36 sm:w-40 flex-col justify-between overflow-hidden rounded-r-lg rounded-l-sm text-left text-white shadow-md transition-all duration-200 hover:-translate-y-2 hover:shadow-xl focus:outline-none focus-visible:ring-4 focus-visible:ring-offset-2"
        style={{
          backgroundColor: cover,
          backgroundImage: 'linear-gradient(135deg, rgba(255,255,255,0.18), rgba(0,0,0,0.12))',
          borderLeft: `14px solid ${spine}`,
        }}
      >
        <span className="px-3 pt-4">
          <span className="block text-[11px] font-semibold uppercase tracking-wider text-white/80">
            {course.instructor ?? 'Course'}
          </span>
          <span className="mt-2 block font-serif text-lg font-bold leading-snug line-clamp-4">
            {course.title}
          </span>
        </span>
        <span className="flex items-center justify-between bg-black/20 px-3 py-2 text-xs font-medium">
          <span>
            {count} {count === 1 ? 'file' : 'files'}
          </span>
          <BookOpen className="h-4 w-4 opacity-80 transition-opacity group-hover:opacity-100" />
        </span>
      </button>
      {/* The shelf board under the book */}
      <div
        className="-mx-2 mt-0 h-3 rounded-sm"
        style={{ background: 'linear-gradient(#b4793d, #8a5a2b)', boxShadow: '0 3px 4px rgba(0,0,0,0.25)' }}
      />
    </div>
  );
}

export default function Bookshelf({ courses, loaded, error, onOpen }: BookshelfProps) {
  const shelves = useMemo(() => buildShelves(courses), [courses]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-8 sm:py-10">
      <h2 className="font-serif text-3xl font-bold text-slate-800">Your library</h2>
      <p className="mt-1 text-slate-600">
        {!loaded
          ? 'Opening your library…'
          : courses.length === 0
            ? 'No classes yet. Add documents or sync Canvas on the left, and each class becomes a book here.'
            : `${courses.length} ${courses.length === 1 ? 'class' : 'classes'}. Pick a book to open it and ask questions about that class.`}
      </p>
      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {shelves.map((shelf) => (
        <section key={shelf.label} className="mt-8" aria-label={shelf.label}>
          <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-500">
            <span className="h-px w-6 bg-slate-300" />
            {shelf.label}
          </h3>
          <div className="flex flex-wrap items-end">
            {shelf.courses.map((course) => (
              <Book key={course.folder} course={course} onOpen={onOpen} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
