'use client';

import { ChevronDown, ChevronRight, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  afterRun,
  parseStoredSync,
  retryFailed,
  runSync,
  summaryLine,
  SYNC_STORAGE_KEY,
  type CanvasApi,
  type CoursePlan,
  type FailedItem,
  type PlanItem,
  type StoredSync,
} from '@/lib/canvas-sync';
import { embedOrDiscard } from '@/lib/uploads';
import type { Document, ExtractResponse } from '../types';

interface CanvasSyncProps {
  /** False while the document list loads or another change (an upload, a move) runs. */
  canStart: boolean;
  /** Starts (with what to show) or ends (null) the sync as the sidebar's one running change. */
  onWorkingChange: (working: string | null) => void;
  /** Indexes an extracted file's chunks (the page's own batch loop). */
  embed: (extracted: ExtractResponse, name: string, onStatus: (status: string) => void) => Promise<void>;
  /** Deletes a half-stored document after indexing failed. */
  discard: (id: string) => Promise<unknown>;
  /** A document was added or replaced: update the list. */
  onDocumentSynced: (doc: Document, replacedIds: string[]) => void;
}

type Connection =
  | { state: 'checking' }
  | { state: 'connected' }
  | { state: 'not-connected'; reason: string }
  | { state: 'unknown' };

/** The text of a backend error, whatever shape it came in. */
async function errorText(res: Response): Promise<string> {
  const data: unknown = await res.json().catch(() => ({}));
  const record = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
  const text = record.detail ?? record.error;
  return typeof text === 'string' && text ? text : 'The request failed.';
}

async function call<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(
    url,
    body === undefined
      ? undefined
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
  );
  if (!res.ok) throw new Error(await errorText(res));
  return (await res.json()) as T;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function FileList({ title, files }: { title: string; files: string[] }) {
  if (files.length === 0) return null;
  return (
    <div className="mt-2">
      <p className="text-xs font-medium text-slate-600">
        {title} ({files.length})
      </p>
      <ul className="mt-1 text-xs text-slate-600 space-y-0.5">
        {files.map((file) => (
          <li key={file} className="break-all" title={file}>
            {file}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function CanvasSync({
  canStart,
  onWorkingChange,
  embed,
  discard,
  onDocumentSynced,
}: CanvasSyncProps) {
  const [connection, setConnection] = useState<Connection>({ state: 'checking' });
  const [stored, setStored] = useState<StoredSync>({ lastSuccessAt: null, last: null, noText: {} });
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    call<{ connected: boolean; reason?: string }>('/api/backend/canvas/status')
      .then((status) => {
        if (cancelled) return;
        try {
          setStored(parseStoredSync(localStorage.getItem(SYNC_STORAGE_KEY)));
        } catch {
          // Storage can be unavailable (private mode): the panel just starts empty.
        }
        setConnection(
          status.connected
            ? { state: 'connected' }
            : { state: 'not-connected', reason: status.reason ?? 'Not connected' },
        );
      })
      .catch(() => {
        if (!cancelled) setConnection({ state: 'unknown' });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const api: CanvasApi = {
    courses: async () =>
      (await call<{ courses: { id: number; name: string }[] }>('/api/backend/canvas/courses')).courses,
    plan: (courseId) => call<CoursePlan>('/api/backend/canvas/plan', { course_id: courseId }),
    syncFile: async (item: PlanItem, onStatus) => {
      const extracted = await call<ExtractResponse & { no_text?: boolean }>(
        '/api/backend/canvas/extract',
        { file_id: item.file_id, path: item.path, replace_ids: item.replace_ids },
      );
      if (extracted.no_text) return 'no_text';
      await embedOrDiscard(
        () => embed(extracted, item.path, onStatus),
        () => discard(extracted.document_id),
      );
      onDocumentSynced(
        {
          id: extracted.document_id,
          filename: extracted.filename,
          chunks: extracted.total_chunks,
          uploaded_at: new Date().toISOString(),
        },
        item.replace_ids,
      );
      return 'done';
    },
  };

  const start = async (retry: FailedItem | 'all' | null) => {
    if (running || !canStart) return;
    setRunning(true);
    setRunError(null);
    onWorkingChange('Syncing Canvas…');
    try {
      const previous = stored.last;
      const result =
        retry === null || !previous
          ? await runSync(api, stored, setProgress)
          : await retryFailed(api, previous, retry === 'all' ? null : retry, setProgress);
      const next = afterRun(stored, result);
      setStored(next);
      try {
        localStorage.setItem(SYNC_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // The summary still shows for this visit.
      }
      setExpanded(next.last !== null && next.last.failed.length > 0);
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'The sync could not run.');
    } finally {
      setRunning(false);
      setProgress(null);
      onWorkingChange(null);
    }
  };

  const last = stored.last;
  const fileFailures = last?.failed.filter((f) => f.item.file_id !== 0) ?? [];

  return (
    <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-slate-800">Canvas sync</span>
        {connection.state === 'connected' ? (
          <span className="text-xs text-green-700">Connected</span>
        ) : connection.state === 'checking' ? (
          <span className="text-xs text-slate-500">Checking…</span>
        ) : (
          <span className="text-xs font-medium text-slate-600">Not connected</span>
        )}
      </div>

      {connection.state === 'not-connected' && (
        <p className="mt-1 text-xs text-slate-500">
          {connection.reason === 'Not connected'
            ? 'Canvas is not set up for this site yet.'
            : connection.reason}
        </p>
      )}
      {connection.state === 'unknown' && (
        <p className="mt-1 text-xs text-slate-500">Couldn&apos;t check the Canvas connection.</p>
      )}

      {connection.state === 'connected' && (
        <>
          <p className="mt-1 text-xs text-slate-600">
            {stored.lastSuccessAt
              ? `Last successful sync: ${formatTime(stored.lastSuccessAt)}`
              : 'No successful sync recorded in this browser yet.'}
          </p>
          <button
            onClick={() => void start(null)}
            disabled={running || !canStart}
            className="mt-2 w-full flex items-center justify-center gap-2 px-3 py-1.5 text-sm font-medium text-columbia-700 border border-columbia-300 hover:bg-columbia-50 rounded-lg transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${running ? 'animate-spin' : ''}`} />
            {running ? 'Syncing…' : 'Sync now'}
          </button>
          {running && progress && (
            <p className="mt-2 text-xs text-slate-600 break-words" aria-live="polite">
              {progress} Keep this page open.
            </p>
          )}
          {runError && (
            <p role="alert" className="mt-2 text-xs text-red-700">
              {runError}
            </p>
          )}

          {last && !running && (
            <div
              className={`mt-2 rounded-lg border p-2 text-xs ${
                last.failed.length > 0 ? 'border-red-200 bg-red-50 text-red-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              <p className="font-medium">
                {last.failed.length > 0
                  ? `${last.failed.length} ${last.failed.length === 1 ? 'file' : 'files'} didn’t import`
                  : 'Everything imported'}
              </p>
              <p className="mt-0.5">
                {last.added.length + last.updated.length} imported · {last.unchanged} already up to date ·{' '}
                {last.failed.length} failed
              </p>
              {fileFailures.length > 0 && (
                <button
                  onClick={() => void start('all')}
                  disabled={!canStart}
                  className="mt-1.5 rounded-md bg-red-600 px-2.5 py-1 font-medium text-white hover:bg-red-700 disabled:opacity-50"
                >
                  Retry failed {fileFailures.length === 1 ? 'file' : 'files'}
                </button>
              )}
              <p className="mt-1.5 text-[11px] opacity-75">
                Sync history is kept in this browser only. Files imported from another computer still show in your classes.
              </p>
            </div>
          )}

          {last && !running && (
            <div className="mt-2 border-t border-slate-200 pt-2">
              <button
                onClick={() => setExpanded((open) => !open)}
                className="w-full flex items-center gap-1 text-xs text-slate-700 text-left"
                aria-expanded={expanded}
              >
                {expanded ? (
                  <ChevronDown className="w-3.5 h-3.5 flex-shrink-0" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 flex-shrink-0" />
                )}
                <span className={last.failed.length > 0 ? 'text-red-700' : ''}>
                  Last sync, {formatTime(last.finishedAt)}: {summaryLine(last)}
                </span>
              </button>
              {expanded && (
                <div className="mt-1 max-h-64 overflow-y-auto">
                  <p className="text-xs text-slate-500">{last.unchanged} files were already up to date.</p>
                  <FileList title="Added" files={last.added} />
                  <FileList title="Updated" files={last.updated} />
                  {last.failed.length > 0 && (
                    <div className="mt-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-medium text-red-700">Failed ({last.failed.length})</p>
                        {fileFailures.length > 1 && (
                          <button
                            onClick={() => void start('all')}
                            disabled={!canStart}
                            className="text-xs underline text-columbia-700 disabled:opacity-50"
                          >
                            Retry all
                          </button>
                        )}
                      </div>
                      <ul className="mt-1 space-y-1.5">
                        {last.failed.map((failure) => (
                          <li key={`${failure.item.file_id}:${failure.item.path}`} className="text-xs">
                            <span className="break-all text-slate-700" title={failure.item.path}>
                              {failure.item.path}
                            </span>
                            <span className="block text-red-700">{failure.message}</span>
                            {failure.item.file_id !== 0 && (
                              <button
                                onClick={() => void start(failure)}
                                disabled={!canStart}
                                className="underline text-columbia-700 disabled:opacity-50"
                              >
                                Retry
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <FileList title="Left out: no readable text" files={last.noText} />
                  <FileList title="Left out: locked in Canvas" files={last.locked} />
                  <FileList title="Courses Canvas won't list files for" files={last.unavailableCourses} />
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
