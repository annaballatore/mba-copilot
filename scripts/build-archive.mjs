#!/usr/bin/env node
// Build a keep-forever archive of your classes: your original files, sorted into one folder
// per class (Slides, Readings, Assignments, Syllabus), plus an offline "book" (index.html)
// for each class and for the whole library. It only reads and copies: your originals stay
// where they are, and a re-run copies only what is new.
//
// Usage:
//   npm run archive -- --from <folder of class folders> --to <archive folder> [--reviews <folder>] [--dry-run]
//
// --reviews is a folder of "<class folder name>.md" files (see scripts/export_reviews.py), so
// each book also holds its saved Quick Review.
import { copyFile, mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { buildCourses } from '../lib/courses.ts';
import { planClass, renderClassPage, renderLibraryPage } from './archive-lib.mjs';

const { values: options } = parseArgs({
  options: {
    from: { type: 'string' },
    to: { type: 'string' },
    reviews: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
  },
});

if (!options.from || !options.to) {
  console.error('Usage: npm run archive -- --from <folder of class folders> --to <archive folder> [--reviews <folder>] [--dry-run]');
  process.exit(1);
}
const source = path.resolve(options.from);
const target = path.resolve(options.to);
const dryRun = options['dry-run'];
if (!existsSync(source)) {
  console.error(`Can't find ${source}.`);
  process.exit(1);
}
if (target === source || target.startsWith(source + path.sep) || source.startsWith(target + path.sep)) {
  console.error('The archive folder must be separate from the folder you are copying from.');
  process.exit(1);
}

const classFolders = (await readdir(source, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

/** True when `dest` already holds a copy of `src` (same size), so a re-run can skip it. */
async function alreadyCopied(src, dest) {
  try {
    return (await stat(dest)).size === (await stat(src)).size;
  } catch {
    return false;
  }
}

/** If an earlier run filed this file under another subfolder, return that path (same name and size). */
async function filedElsewhere(src, to) {
  const classDir = path.dirname(path.dirname(to));
  const name = path.basename(to);
  try {
    for (const entry of await readdir(classDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const candidate = path.join(classDir, entry.name, name);
      if (candidate !== to && (await alreadyCopied(src, candidate))) return candidate;
    }
  } catch {
    // no class folder yet
  }
  return null;
}

let copied = 0;
let moved = 0;
let skipped = 0;
let failed = 0;
const manifest = [];
const courseDocs = [];

for (const folder of classFolders) {
  const files = (await readdir(path.join(source, folder), { withFileTypes: true }))
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => entry.name);
  const plan = planClass(folder, files);
  const done = [];
  for (const item of plan) {
    const from = path.join(source, folder, item.source);
    const to = path.join(target, folder, item.dest);
    try {
      if (await alreadyCopied(from, to)) {
        skipped += 1;
      } else if (!dryRun) {
        await mkdir(path.dirname(to), { recursive: true });
        const old = await filedElsewhere(from, to);
        if (old) {
          await rename(old, to);
          moved += 1;
        } else {
          await copyFile(from, to);
          copied += 1;
        }
      } else {
        copied += 1;
      }
      done.push(item);
      manifest.push({ class: folder, file: `${folder}/${item.dest}`, original: item.source });
    } catch (error) {
      failed += 1;
      console.log(`  ✗ ${folder}/${item.source}: ${error.code ?? error.name}`);
    }
  }
  let review = null;
  if (options.reviews) {
    const reviewFile = path.join(path.resolve(options.reviews), `${folder}.md`);
    if (existsSync(reviewFile)) review = await readFile(reviewFile, 'utf8');
  }
  if (!dryRun) {
    await mkdir(path.join(target, folder), { recursive: true });
    await writeFile(path.join(target, folder, 'index.html'), renderClassPage(folder, done, review));
    if (review) await writeFile(path.join(target, folder, 'Quick Review.md'), review);
  }
  for (const item of done) courseDocs.push({ id: `${folder}/${item.dest}`, filename: `${folder}/${item.dest}` });
  console.log(`${dryRun ? '(dry run) ' : ''}${folder}: ${done.length} files${review ? ' + quick review' : ''}`);
}

if (!dryRun) {
  const today = new Date().toISOString().slice(0, 10);
  await writeFile(path.join(target, 'index.html'), renderLibraryPage(buildCourses(courseDocs), today));
  await writeFile(path.join(target, 'manifest.json'), JSON.stringify({ saved: today, files: manifest }, null, 2));
  await writeFile(
    path.join(target, 'README.txt'),
    [
      'CLASS ARCHIVE',
      '',
      'Open index.html (double-click it) to browse every class like a bookshelf.',
      'Each class folder holds its original files, sorted into Slides, Readings,',
      'Assignments and Syllabus, plus its own index.html and, when saved, a Quick Review.',
      '',
      'Nothing here needs the internet, a website or any account: it is plain files.',
      `Saved ${today}.`,
      '',
    ].join('\n'),
  );
}

console.log(
  `\n${dryRun ? 'Would copy' : 'Copied'} ${copied} files, moved ${moved} to a new subfolder, ${skipped} already there, ${failed} failed. Archive: ${target}`,
);
process.exit(failed === 0 ? 0 : 1);
