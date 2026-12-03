/**
 * The Canvas sync run: walk the courses, add what is new, replace what changed, and keep a
 * summary. Free of React and Next.js imports so `node --test` runs it directly; the page
 * supplies `CanvasApi` (calls to the backend) and stores the result.
 */

/** A file the backend says is new in Canvas, or changed since it was stored. */
export interface PlanItem {
  file_id: number;
  path: string;
  kind: 'new' | 'updated';
  modified_at: string | null;
  replace_ids: string[];
}

export interface CoursePlan {
  course: string;
  items: PlanItem[];
  unchanged?: number;
  locked?: string[];
  unavailable?: boolean;
}

/** One file that could not be added, with what is needed to try it again. */
export interface FailedItem {
  item: PlanItem;
  course: string;
  message: string;
}

/** What one run found and did. */
export interface SyncSummary {
  finishedAt: string;
  added: string[];
  updated: string[];
  failed: FailedItem[];
  unchanged: number;
  /** Files with no readable text (scans, say), left out. */
  noText: string[];
  /** Files Canvas keeps locked, and courses whose files Canvas won't list. */
  locked: string[];
  unavailableCourses: string[];
}

/** What is kept in this browser between visits. */
export interface StoredSync {
  /** When the last run finished with nothing failed. */
  lastSuccessAt: string | null;
  last: SyncSummary | null;
  /** Files known to have no text, by Canvas file ID: the `modified_at` they had then. */
  noText: Record<string, string>;
}

export const SYNC_STORAGE_KEY = 'mba-copilot:canvas-sync';

export const EMPTY_STORED_SYNC: StoredSync = { lastSuccessAt: null, last: null, noText: {} };

/** The calls a run makes; the page implements them against the backend. */
export interface CanvasApi {
  courses(): Promise<{ id: number; name: string }[]>;
  plan(courseId: number): Promise<CoursePlan>;
  /** Adds or replaces one file. Resolves 'no_text' when the file has nothing to read. */
  syncFile(item: PlanItem, onStatus: (status: string) => void): Promise<'done' | 'no_text'>;
}

function message(err: unknown): string {
  return err instanceof Error && err.message ? err.message : 'Something went wrong.';
}

/** The key under which a no-text file is remembered, so an unchanged scan isn't re-read. */
function knownNoText(stored: StoredSync, item: PlanItem): boolean {
  return stored.noText[String(item.file_id)] === (item.modified_at ?? '');
}

/**
 * Sync every course. A file that fails is recorded and the run goes on; a course that
 * can't be read is recorded as a failure with the course's name. Never throws for a
 * single file or course, only when the course list itself can't be had.
 */
export async function runSync(
  api: CanvasApi,
  stored: StoredSync,
  onProgress: (status: string) => void,
  now: () => string = () => new Date().toISOString(),
): Promise<{ summary: SyncSummary; noText: Record<string, string> }> {
  const summary: SyncSummary = {
    finishedAt: '',
    added: [],
    updated: [],
    failed: [],
    unchanged: 0,
    noText: [],
    locked: [],
    unavailableCourses: [],
  };
  const noText = { ...stored.noText };

  onProgress('Reading your Canvas courses…');
  const courses = await api.courses();
  for (const [index, course] of courses.entries()) {
    onProgress(`Checking ${course.name} (${index + 1}/${courses.length})…`);
    let plan: CoursePlan;
    try {
      plan = await api.plan(course.id);
    } catch (err) {
      summary.failed.push({
        item: { file_id: 0, path: course.name, kind: 'new', modified_at: null, replace_ids: [] },
        course: course.name,
        message: `Couldn't check this course. ${message(err)}`,
      });
      continue;
    }
    if (plan.unavailable) summary.unavailableCourses.push(course.name);
    summary.unchanged += plan.unchanged ?? 0;
    summary.locked.push(...(plan.locked ?? []).map((name) => `${plan.course}/${name}`));

    const todo = plan.items.filter((item) => !knownNoText(stored, item));
    for (const [n, item] of todo.entries()) {
      await syncOne(api, item, plan.course, summary, noText, (status) =>
        onProgress(`${plan.course}: file ${n + 1} of ${todo.length}. ${status}`),
      );
    }
  }
  summary.finishedAt = now();
  return { summary, noText };
}

/** Add or replace one file and record the outcome in `summary`. */
async function syncOne(
  api: CanvasApi,
  item: PlanItem,
  course: string,
  summary: SyncSummary,
  noText: Record<string, string>,
  onStatus: (status: string) => void,
): Promise<void> {
  try {
    const outcome = await api.syncFile(item, onStatus);
    if (outcome === 'no_text') {
      summary.noText.push(item.path);
      noText[String(item.file_id)] = item.modified_at ?? '';
    } else {
      (item.kind === 'updated' ? summary.updated : summary.added).push(item.path);
    }
  } catch (err) {
    summary.failed.push({ item, course, message: message(err) });
  }
}

/**
 * Try the failed files again (all of them, or just `only`). Files that now work move into
 * added or updated; the rest stay failed, with their newest message.
 */
export async function retryFailed(
  api: CanvasApi,
  previous: SyncSummary,
  only: FailedItem | null,
  onProgress: (status: string) => void,
  now: () => string = () => new Date().toISOString(),
): Promise<{ summary: SyncSummary; noText: Record<string, string> }> {
  const summary: SyncSummary = {
    ...previous,
    added: [...previous.added],
    updated: [...previous.updated],
    noText: [...previous.noText],
    failed: [],
  };
  const noText: Record<string, string> = {};
  const retry = previous.failed.filter((f) => f.item.file_id !== 0 && (!only || f === only));
  for (const failed of previous.failed) {
    if (!retry.includes(failed)) summary.failed.push(failed);
  }
  for (const [n, failed] of retry.entries()) {
    await syncOne(api, failed.item, failed.course, summary, noText, (status) =>
      onProgress(`Retrying ${n + 1} of ${retry.length}. ${status}`),
    );
  }
  summary.finishedAt = now();
  return { summary, noText };
}

/** What to keep after a run: the summary, the success time, and the no-text files. */
export function afterRun(
  stored: StoredSync,
  result: { summary: SyncSummary; noText: Record<string, string> },
): StoredSync {
  const { summary, noText } = result;
  return {
    lastSuccessAt: summary.failed.length === 0 ? summary.finishedAt : stored.lastSuccessAt,
    last: summary,
    noText: { ...stored.noText, ...noText },
  };
}

/** The stored state from `raw` (localStorage text), or an empty one when missing or invalid. */
export function parseStoredSync(raw: string | null): StoredSync {
  try {
    const value: unknown = JSON.parse(raw ?? 'null');
    if (typeof value !== 'object' || value === null) return EMPTY_STORED_SYNC;
    const v = value as Partial<StoredSync>;
    const last = v.last;
    const validLast =
      last && Array.isArray(last.added) && Array.isArray(last.updated) && Array.isArray(last.failed);
    return {
      lastSuccessAt: typeof v.lastSuccessAt === 'string' ? v.lastSuccessAt : null,
      last: validLast ? last : null,
      noText: v.noText && typeof v.noText === 'object' ? v.noText : {},
    };
  } catch {
    return EMPTY_STORED_SYNC;
  }
}

/** One line for the summary: "3 added · 1 updated · 2 failed". */
export function summaryLine(summary: SyncSummary): string {
  return [
    `${summary.added.length} added`,
    `${summary.updated.length} updated`,
    `${summary.failed.length} failed`,
  ].join(' · ');
}
