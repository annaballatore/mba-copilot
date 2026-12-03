// Pure helpers for push-canvas-env.mjs. No I/O, so `node --test` runs them directly.
import { parseEnv } from 'node:util';

/** The Canvas variables the site reads on Vercel. */
export const CANVAS_ENV_NAMES = ['CANVAS_URL', 'CANVAS_TOKEN', 'CANVAS_EXCLUDE_COURSES'];

/**
 * What to push: the Canvas address (cut down to just the site, whatever page was pasted),
 * the token, and the course words to leave out.
 *
 * @param {string} envText - contents of the Canvas settings file
 * @param {string} exclude - comma-separated words; a course whose name has one is skipped
 * @returns {{ values: Record<string, string>, problems: string[] }}
 */
export function planCanvasPush(envText, exclude) {
  const parsed = parseEnv(envText);
  const problems = [];
  const values = {};

  const rawUrl = (parsed.CANVAS_URL ?? '').trim();
  if (!rawUrl) {
    problems.push('CANVAS_URL is empty');
  } else {
    try {
      const url = new URL(rawUrl);
      if (url.protocol !== 'https:') problems.push('CANVAS_URL must start with https://');
      else values.CANVAS_URL = url.origin;
    } catch {
      problems.push('CANVAS_URL is not a web address');
    }
  }

  const token = (parsed.CANVAS_TOKEN ?? '').trim();
  if (!token) problems.push('CANVAS_TOKEN is empty');
  else values.CANVAS_TOKEN = token;

  const words = exclude
    .split(',')
    .map((word) => word.trim())
    .filter(Boolean);
  if (words.length > 0) values.CANVAS_EXCLUDE_COURSES = words.join(',');

  return { values, problems };
}
