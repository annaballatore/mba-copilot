'use client';

import {
  ArrowLeft,
  FileText,
  FolderCog,
  GraduationCap,
  Layers,
  Loader2,
  MessageCircle,
  Presentation,
  Shapes,
  RefreshCw,
  ScrollText,
  Sparkles,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { displayName, isStudyAid, needsTopic, sectionsOf, sessionsOf, type BookFile } from '@/lib/course-files';
import type { Course } from '@/lib/courses';
import ReviewDocument, { Prose } from './ReviewDocument';
import ReviewVisual from './ReviewVisual';
import { parseVisual, type Visual } from '@/lib/visuals';
import { driveSearchUrl, slideCards } from '@/lib/slide-text';
import { flashcardsFrom } from '@/lib/flashcards';
import Flashcards from './Flashcards';
import type { Document } from '../types';

type Tab = 'slides' | 'review' | 'cards' | 'readings' | 'syllabus';

interface CoursePageProps {
  course: Course;
  files: BookFile[];
  onBack: () => void;
  onAsk: () => void;
  /** Opens the materials panel (uploads, folders, Canvas sync). */
  onManage: () => void;
  /** A file to open straight away (from a search result or a source link); null for none. */
  openFileId: string | null;
  /** The file named by `openFileId` has been handled. */
  onFileOpened: () => void;
  /** A new review was saved: add it to the document list (and drop the one it replaced). */
  onReviewSaved: (doc: Document, replacedIds: string[]) => void;
}

interface Reading {
  file: BookFile;
  state: 'loading' | 'ready' | 'error';
  chunks: string[];
}

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'slides', label: 'Slides & sessions', icon: Presentation },
  { id: 'review', label: 'Quick review', icon: GraduationCap },
  { id: 'cards', label: 'Flashcards', icon: Layers },
  { id: 'readings', label: 'Readings & cases', icon: ScrollText },
  { id: 'syllabus', label: 'Syllabus', icon: FileText },
];

async function errorText(res: Response): Promise<string> {
  const data: unknown = await res.json().catch(() => ({}));
  const record = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
  const text = record.detail ?? record.error;
  return typeof text === 'string' && text ? text : 'Something went wrong. Try again.';
}

export default function CoursePage({
  course,
  files,
  onBack,
  onAsk,
  onManage,
  openFileId,
  onFileOpened,
  onReviewSaved,
}: CoursePageProps) {
  const sections = useMemo(() => sectionsOf(files), [files]);
  const counts: Record<Tab, number> = {
    slides: sections.slides.length,
    review: sections.review ? 1 : 0,
    cards: 0,
    readings: sections.readings.length,
    syllabus: sections.syllabus.length,
  };
  // Opens on the slides; a class with none opens on its first section that has files.
  const firstTab = (['slides', 'readings', 'syllabus'] as Tab[]).find((t) => counts[t] > 0);
  const [chosenTab, setTab] = useState<Tab | null>(null);
  const tab = chosenTab ?? firstTab ?? 'slides';
  const [reading, setReading] = useState<Reading | null>(null);
  const [review, setReview] = useState<{ fileId: string; text: string } | null>(null);
  const [reviewBusy, setReviewBusy] = useState<'reading' | 'writing' | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewProgress, setReviewProgress] = useState<string | null>(null);
  const { cover, spine, tint } = course.color;

  const openFile = async (file: BookFile) => {
    setReading({ file, state: 'loading', chunks: [] });
    try {
      const res = await fetch(`/api/backend/documents/${encodeURIComponent(file.id)}/text`);
      if (!res.ok) throw new Error(await errorText(res));
      const data = (await res.json()) as { chunks: string[] };
      setReading({ file, state: 'ready', chunks: data.chunks });
    } catch {
      setReading({ file, state: 'error', chunks: [] });
    }
  };

  const openById = (id: string) => {
    const file = files.find((f) => f.id === id);
    if (file) void openFile(file);
  };

  // A search result or source link sends us here with a file to show.
  useEffect(() => {
    if (!openFileId) return;
    const file = files.find((f) => f.id === openFileId);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (file) void openFile(file);
    onFileOpened();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openFileId]);

  const choose = async (next: Tab) => {
    setTab(next);
    const saved = sections.review;
    if ((next !== 'review' && next !== 'cards') || !saved || review?.fileId === saved.id || reviewBusy) return;
    setReviewBusy('reading');
    setReviewError(null);
    try {
      const res = await fetch(`/api/backend/documents/${encodeURIComponent(saved.id)}/text`);
      if (!res.ok) throw new Error(await errorText(res));
      const data = (await res.json()) as { chunks: string[] };
      setReview({ fileId: saved.id, text: data.chunks.join('\n\n') });
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Couldn’t open the review.');
    } finally {
      setReviewBusy(null);
    }
  };

  // Writes the review in two steps: notes on each file (a few at a time, so it shows
  // progress and no single request runs long), then the review itself from those notes.
  const writeReview = async () => {
    if (reviewBusy) return;
    setReviewBusy('writing');
    setReviewError(null);
    setReviewProgress('Starting…');
    // Review handouts repeat the sessions, so they feed the frameworks, terms and quiz but
    // don't get a session of their own.
    const sessions = sessionsOf(sections.slides);
    const handouts = sections.slides.filter((file) => !sessions.includes(file) && isStudyAid(file.filename));
    const picks = [
      ...sections.syllabus.slice(0, 2).map((file) => ({ file, kind: 'syllabus' })),
      ...sessions.slice(0, 30).map((file) => ({ file, kind: 'slides' })),
      ...[...handouts.slice(0, 6), ...sections.readings.slice(0, 12)].map((file) => ({ file, kind: 'readings' })),
    ];
    const results: ({ kind: string; title: string; notes: string; id: string; passages?: number; slides?: string } | null)[] =
      picks.map(() => null);
    let next = 0;
    let finished = 0;
    const worker = async () => {
      while (next < picks.length) {
        const index = next++;
        const { file, kind } = picks[index];
        for (let attempt = 0; attempt < 2 && results[index] === null; attempt++) {
          try {
            const res = await fetch('/api/backend/review/notes', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: file.id, kind, variety: index }),
            });
            if (!res.ok) throw new Error(await errorText(res));
            const data = (await res.json()) as { notes: string; topic?: string; passages?: number; slides?: string };
            const name = displayName(file.filename);
            // A file named only "01-2026S" gets the topic the AI found in its heading.
            const title = data.topic && needsTopic(name) ? `${name}: ${data.topic}` : name;
            results[index] = { kind, title, notes: data.notes, id: file.id, passages: data.passages, slides: data.slides };
          } catch {
            // Tried twice: this file is left out of the review.
          }
        }
        finished += 1;
        setReviewProgress(`Reading your class files… ${finished} of ${picks.length}`);
      }
    };
    try {
      await Promise.all(Array.from({ length: 4 }, worker));
      const notes = results.filter((r) => r !== null);
      if (notes.length === 0) throw new Error('None of this class’s files could be read. Try again in a minute.');
      setReviewProgress('Writing the review from your notes. This takes a minute or two…');
      const res = await fetch('/api/backend/review/compose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folder: course.folder, notes }),
      });
      if (!res.ok) throw new Error(await errorText(res));
      const data = (await res.json()) as {
        document_id: string;
        filename: string;
        chunks: number;
        uploaded_at: string;
        text: string;
        replaced_ids: string[];
      };
      setReview({ fileId: data.document_id, text: data.text });
      onReviewSaved(
        { id: data.document_id, filename: data.filename, chunks: data.chunks, uploaded_at: data.uploaded_at },
        data.replaced_ids,
      );
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'The review couldn’t be written.');
    } finally {
      setReviewBusy(null);
      setReviewProgress(null);
    }
  };

  const cards = useMemo(() => flashcardsFrom(review?.text ?? ''), [review]);
  const list = tab === 'review' || tab === 'cards' ? [] : sections[tab];
  const emptyText: Record<Exclude<Tab, 'review' | 'cards'>, string> = {
    slides: 'No slides or session files found for this class.',
    readings: 'No readings or cases found for this class.',
    syllabus: 'No syllabus found for this class.',
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-cream-100">
      {/* Cover: the class's colour marks where you are */}
      <header className="border-b border-stone-200 bg-cream-50 px-4 pt-4 sm:px-8" style={{ borderTop: `6px solid ${cover}` }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-stone-600 hover:bg-stone-100"
          >
            <ArrowLeft className="h-4 w-4" />
            All classes
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={onManage}
              className="flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
            >
              <FolderCog className="h-4 w-4" />
              <span className="hidden sm:inline">Manage materials</span>
            </button>
            <button
              onClick={onAsk}
              className="flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-sm hover:opacity-90"
              style={{ backgroundColor: spine }}
            >
              <MessageCircle className="h-4 w-4" />
              Ask a question
            </button>
          </div>
        </div>
        <div className="mt-4 max-w-3xl pb-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
            {course.instructor ?? 'Class'}
            {course.term ? ` · ${course.term}` : ''}
          </p>
          <h1 className="mt-1 break-words font-serif text-2xl font-semibold leading-tight text-stone-800 sm:text-3xl">
            {course.title}
          </h1>
        </div>
        <nav className="-mb-px flex gap-1 overflow-x-auto" aria-label="Sections of this class">
          {TABS.map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                onClick={() => void choose(id)}
                aria-current={active ? 'page' : undefined}
                className={`flex shrink-0 items-center gap-2 border-b-4 px-4 py-2.5 text-sm font-medium transition-colors ${
                  active ? 'text-stone-900' : 'border-transparent text-stone-500 hover:text-stone-800'
                }`}
                style={active ? { borderBottomColor: cover } : undefined}
              >
                <Icon className="h-4 w-4" />
                {label}
                {id !== 'review' && id !== 'cards' && (
                  <span className="rounded-full bg-stone-100 px-1.5 text-xs text-stone-600">{counts[id]}</span>
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Page */}
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-4xl px-4 py-6 sm:px-8">
          {tab === 'review' ? (
            <ReviewPage
              hasReview={!!sections.review}
              text={review?.text ?? null}
              busy={reviewBusy}
              error={reviewError}
              fileCount={counts.slides + counts.readings + counts.syllabus}
              progress={reviewProgress}
              color={cover}
              tint={tint}
              onWrite={() => void writeReview()}
              onOpenSource={openById}
            />
          ) : tab === 'cards' ? (
            !sections.review ? (
              <p className="rounded-xl border border-dashed border-slate-300 bg-white/70 p-6 text-center text-slate-500">
                Flashcards come from the Quick Review’s key terms. Write the Quick Review first.
              </p>
            ) : reviewBusy ? (
              <p className="flex items-center justify-center gap-2 py-10 text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Opening…
              </p>
            ) : cards.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 bg-white/70 p-6 text-center text-slate-500">
                {reviewError ?? 'This class’s Quick Review has no key terms to turn into cards.'}
              </p>
            ) : (
              <Flashcards key={review?.fileId} cards={cards} color={cover} tint={tint} />
            )
          ) : list.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white/70 p-6 text-center text-slate-500">
              {emptyText[tab]}
            </p>
          ) : (
            <ul className="space-y-2">
              {list.map((file, i) => (
                <li key={file.id}>
                  <button
                    onClick={() => void openFile(file)}
                    className="flex w-full items-center gap-4 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"
                    style={{ borderLeft: `6px solid ${cover}` }}
                  >
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white"
                      style={{ backgroundColor: cover }}
                    >
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-slate-800">{displayName(file.filename)}</span>
                      <span className="text-xs text-stone-500">
                        <span className="font-medium text-emerald-700">Ready for AI search</span> · {file.chunks}{' '}
                        {file.chunks === 1 ? 'passage' : 'passages'}
                      </span>
                    </span>
                  </button>
                  {tab === 'slides' && <SessionVisual file={file} color={cover} tint={tint} onOpen={() => void openFile(file)} />}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Reader */}
      {reading && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={() => setReading(null)}>
          <aside
            className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            aria-label={displayName(reading.file.filename)}
          >
            <div className="flex items-start justify-between gap-3 border-b-4 p-4" style={{ borderColor: cover }}>
              <div className="min-w-0">
                <h2 className="font-serif text-lg font-bold text-slate-800">{displayName(reading.file.filename)}</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  The text Afterclass saved from this file. The original layout and images aren’t kept.
                </p>
                <a
                  href={driveSearchUrl(reading.file.filename)}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block rounded-lg px-3 py-1.5 text-sm font-medium text-white"
                  style={{ backgroundColor: cover }}
                >
                  Open the original in Google Drive
                </a>
              </div>
              <button onClick={() => setReading(null)} className="rounded p-1 hover:bg-slate-100" aria-label="Close">
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {reading.state === 'loading' && (
                <p className="flex items-center gap-2 text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin" /> Opening…
                </p>
              )}
              {reading.state === 'error' && (
                <p className="text-red-700">Couldn’t open this file. Close it and try again.</p>
              )}
              {reading.state === 'ready' && (
                <ReaderText
                  key={reading.file.id}
                  chunks={reading.chunks}
                  asSlides={sections.slides.some((f) => f.id === reading.file.id)}
                  fileId={reading.file.id}
                  color={cover}
                  tint={tint}
                />
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

interface ReviewPageProps {
  hasReview: boolean;
  text: string | null;
  busy: 'reading' | 'writing' | null;
  error: string | null;
  fileCount: number;
  progress: string | null;
  color: string;
  tint: string;
  onWrite: () => void;
  onOpenSource: (documentId: string) => void;
}

function ReviewPage({
  hasReview,
  text,
  busy,
  error,
  fileCount,
  progress,
  color,
  tint,
  onWrite,
  onOpenSource,
}: ReviewPageProps) {
  return (
    <div>
      {error && (
        <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {busy === 'writing' ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
          <Loader2 className="mx-auto h-8 w-8 animate-spin" style={{ color }} />
          <p className="mt-3 font-medium text-slate-800">Writing your quick review…</p>
          <p className="mt-1 text-sm text-slate-600" aria-live="polite">{progress}</p>
          <p className="mt-1 text-xs text-slate-500">This takes a few minutes. Keep this page open.</p>
        </div>
      ) : text ? (
        <article>
          <ReviewDocument text={text} color={color} tint={tint} onOpenSource={onOpenSource} />
          <div className="mt-6 flex items-center justify-between gap-3 border-t border-stone-200 pt-4">
            <p className="text-xs text-slate-500">
              Written by AI from your class files. It’s saved with the class, so chat can use it too.
            </p>
            <button
              onClick={onWrite}
              className="flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Rewrite
            </button>
          </div>
        </article>
      ) : busy === 'reading' ? (
        <p className="flex items-center gap-2 text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Opening your review…
        </p>
      ) : hasReview ? (
        <p className="text-slate-500">Couldn’t open the saved review. Pick another tab, then come back.</p>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white/70 p-8 text-center">
          <Sparkles className="mx-auto h-10 w-10" style={{ color }} />
          <h2 className="mt-3 font-serif text-xl font-bold text-slate-800">A one-page review of this class</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
            A detailed, session-by-session walkthrough with diagrams: the big picture, each session
            explained, key frameworks drawn out, a glossary, and questions to test yourself. Written from this
            class’s syllabus, slides and readings.
          </p>
          <p className="mt-2 text-xs text-slate-500">
            It reads many files, so it takes a few minutes and uses some of your AI credit, once. After that it’s saved.
          </p>
          <button
            onClick={onWrite}
            disabled={fileCount === 0}
            className="mt-5 rounded-lg px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-50"
            style={{ backgroundColor: color }}
          >
            Write the quick review
          </button>
        </div>
      )}
    </div>
  );
}


const VISUAL_CACHE = 'afterclass-visual-v1-';

/**
 * A "Visual summary" button under a session: the AI draws one diagram from the session's slide
 * text (not the professor's own slide). Drawn on first click and kept in this browser.
 */
function SessionVisual({ file, color, tint, onOpen }: { file: BookFile; color: string; tint: string; onOpen: () => void }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<'idle' | 'loading' | 'error' | 'none'>('idle');
  const [visual, setVisual] = useState<Visual | null>(() => {
    if (typeof window === 'undefined') return null;
    const saved = window.localStorage.getItem(VISUAL_CACHE + file.id);
    return saved ? parseVisual(saved) : null;
  });

  const draw = async () => {
    setState('loading');
    try {
      const res = await fetch('/api/backend/visual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: file.id }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { visual: string };
      const drawn = data.visual ? parseVisual(data.visual) : null;
      if (!drawn) {
        setState('none');
        return;
      }
      window.localStorage.setItem(VISUAL_CACHE + file.id, data.visual);
      setVisual(drawn);
      setState('idle');
    } catch {
      setState('error');
    }
  };

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && !visual && state !== 'loading') void draw();
  };

  return (
    <div className="mt-1 pl-4">
      <button
        onClick={toggle}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium hover:bg-white"
        style={{ color }}
      >
        <Shapes className="h-3.5 w-3.5" aria-hidden /> {open ? 'Hide visual summary' : 'Visual summary'}
      </button>
      {open && (
        <div>
          {state === 'loading' && (
            <p className="flex items-center gap-2 py-3 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Drawing this session…
            </p>
          )}
          {state === 'error' && (
            <p role="alert" className="py-3 text-sm text-red-700">
              Couldn’t draw this one.{' '}
              <button onClick={() => void draw()} className="font-medium underline">Try again</button>
            </p>
          )}
          {state === 'none' && (
            <p className="py-3 text-sm text-slate-500">This session’s text has nothing that draws cleanly.</p>
          )}
          {visual && (
            <>
              <ReviewVisual visual={visual} color={color} tint={tint} />
              <p className="-mt-3 mb-3 text-xs text-stone-500">
                Drawn by AI from the slide text, not the original slide.{' '}
                <button onClick={onOpen} className="underline">Read the slide text</button>
                {' · '}
                <button
                  onClick={() => {
                    window.localStorage.removeItem(VISUAL_CACHE + file.id);
                    setVisual(null);
                    void draw();
                  }}
                  className="underline"
                >
                  Redraw
                </button>
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

const KEYPOINTS_CACHE = 'afterclass-keypoints-v3-';

interface SavedPoints {
  parts: string[];
  total: number;
}

function savedPoints(fileId: string): SavedPoints {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEYPOINTS_CACHE + fileId) ?? '') as SavedPoints;
    if (Array.isArray(saved.parts)) return saved;
  } catch {
    // Nothing saved yet.
  }
  return { parts: [], total: 1 };
}

/**
 * A file's text rewritten by the AI as headings and bullets, a part at a time so each request
 * stays short. Finished parts are kept in this browser, so a retry carries on where it stopped.
 */
function useKeyPoints(fileId: string, wanted: boolean) {
  const [saved, setSaved] = useState<SavedPoints>(() =>
    typeof window === 'undefined' ? { parts: [], total: 1 } : savedPoints(fileId),
  );
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    const fetchPart = async (part: number) => {
      const res = await fetch('/api/backend/keypoints', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: fileId, part }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(100_000)]),
      });
      if (!res.ok) throw new Error(String(res.status));
      return (await res.json()) as { text: string; parts: number };
    };
    const run = async () => {
      let { parts, total } = savedPoints(fileId);
      try {
        while (parts.length < total) {
          // The AI service often fails once and then works, so each part gets a second try.
          const data = await fetchPart(parts.length).catch(() => fetchPart(parts.length));
          parts = [...parts, data.text];
          total = data.parts;
          window.localStorage.setItem(KEYPOINTS_CACHE + fileId, JSON.stringify({ parts, total }));
          setSaved({ parts, total });
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    };
    void run();
    return () => controller.abort();
  }, [fileId, wanted, attempt]);

  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };
  const state = failed ? 'error' : saved.parts.length >= saved.total ? 'done' : 'working';
  return { text: saved.parts.filter(Boolean).join('\n\n'), state, retry };
}

/** The reader's text: slide files as AI-written key points, other files as saved. */
function ReaderText({
  chunks,
  asSlides,
  fileId,
  color,
  tint,
}: {
  chunks: string[];
  asSlides: boolean;
  fileId: string;
  color: string;
  tint: string;
}) {
  const [asSaved, setAsSaved] = useState(false);
  const cards = useMemo(() => (asSlides ? slideCards(chunks) : []), [asSlides, chunks]);
  const points = useKeyPoints(fileId, asSlides);
  // While the AI is down or still on the first part, the tidied slide text stands in.
  const rewritten = asSlides && !asSaved && points.text !== '';
  const bulleted = cards.length > 0 && !asSaved && !rewritten;

  return (
    <>
      {cards.length > 0 && (
        <button onClick={() => setAsSaved(!asSaved)} className="mb-4 text-xs font-medium text-slate-500 underline">
          {asSaved ? 'Show key points' : 'Show the text as saved'}
        </button>
      )}
      {asSlides && !asSaved && (
        <div className="mb-3 text-xs text-stone-500">
          {points.state === 'working' && (
            <p className="flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Writing key points…
            </p>
          )}
          {points.state === 'error' && (
            <p role="alert" className="text-red-700">
              The AI couldn’t finish the key points.{' '}
              <button onClick={points.retry} className="font-medium underline">Try again</button>
            </p>
          )}
          {points.state === 'done' && points.text && <p>Key points written by AI from the slide text. Check anything important.</p>}
        </div>
      )}
      {rewritten ? (
        <div className="markdown-content text-sm">
          <Prose text={points.text} color={color} tint={tint} onOpenSource={() => {}} />
        </div>
      ) : bulleted
        ? cards.map((card, i) => (
            <section key={i} className="mb-3 rounded-xl border border-slate-200 p-4" style={{ borderLeft: `4px solid ${color}` }}>
              {card.number !== null && (
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Slide {card.number}</p>
              )}
              <h3 className="text-sm font-bold text-slate-800">{card.title}</h3>
              {card.bullets.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-slate-700">
                  {card.bullets.map((bullet, j) => (
                    <li key={j}>{bullet}</li>
                  ))}
                </ul>
              )}
            </section>
          ))
        : chunks.map((chunk, i) => (
            <section key={i} className="mb-5">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">
                Passage {i + 1} of {chunks.length}
              </p>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{chunk}</p>
            </section>
          ))}
    </>
  );
}
