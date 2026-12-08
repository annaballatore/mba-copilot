/**
 * Turns the text saved from a slide file into one card per slide: a heading and bullet points.
 * Fixed rules only (no AI), so no words are added or reworded.
 * Free of React and Next.js imports so `node --test` runs it directly.
 */

export interface SlideCard {
  /** The slide number, only when the file recorded one (PowerPoint); never guessed. */
  number: number | null;
  title: string;
  bullets: string[];
}

const MARKER = /^--- Slide (\d+) ---$/;
const BULLET = /^\s*(?:[•●▪◦‣■□➢➤✓–*-]|o(?=\s))\s*/;

/** Passages overlap their neighbours; this joins them without repeating the shared part. */
export function joinPassages(passages: string[]): string {
  let text = passages[0] ?? '';
  for (const next of passages.slice(1)) {
    let shared = 0;
    for (let size = Math.min(text.length, next.length, 2000); size >= 20; size--) {
      if (text.endsWith(next.slice(0, size))) {
        shared = size;
        break;
      }
    }
    text += shared ? next.slice(shared) : `\n${next}`;
  }
  return text;
}

/** One slide's lines as bullets, with sentences the file broke over several lines rejoined. */
function toBullets(lines: string[]): string[] {
  const bullets: string[] = [];
  let startNew = true;
  let wrapped = false;
  for (const raw of lines) {
    const marked = BULLET.test(raw);
    const text = raw.replace(BULLET, '').replace(/\s+/g, ' ').trim();
    if (marked) startNew = true;
    if (!text) continue;
    const continues = !startNew && bullets.length > 0 && (wrapped || /^[a-z(,;]/.test(text));
    if (continues) bullets[bullets.length - 1] += ` ${text}`;
    else bullets.push(text);
    startNew = false;
    // A line that ends in a space or a comma carries on to the next one.
    wrapped = /[ ,]$/.test(raw);
  }
  // Lone numbers are page numbers or chart axis labels.
  return bullets.filter((b) => !/^[\d\s.,%$]+$/.test(b));
}

export function slideCards(passages: string[]): SlideCard[] {
  const lines = joinPassages(passages).replace(/\r/g, '').split('\n');
  const numbered = lines.some((line) => MARKER.test(line.trim()));
  const blocks: { number: number | null; lines: string[] }[] = [{ number: null, lines: [] }];
  for (const line of lines) {
    const marker = MARKER.exec(line.trim());
    if (marker) blocks.push({ number: Number(marker[1]), lines: [] });
    // Without slide markers, a blank line is the only sign of a new slide.
    else if (!numbered && !line.trim()) blocks.push({ number: null, lines: [] });
    else if (line.trim() !== '[Notes]') blocks[blocks.length - 1].lines.push(line);
  }

  const cards: SlideCard[] = [];
  let last = '';
  for (const block of blocks) {
    const [title, ...bullets] = toBullets(block.lines);
    if (!title) continue;
    const key = [title, ...bullets].join('\n');
    // Slides that build up step by step repeat the same text.
    if (key === last) continue;
    last = key;
    cards.push({ number: block.number, title, bullets });
  }
  return cards;
}

/**
 * A Google Drive search for a file's original, which Afterclass doesn't keep. It finds the copy
 * in the student's own Drive archive; only someone signed in to that Drive sees anything.
 */
export function driveSearchUrl(filename: string): string {
  const name = filename.split('/').pop() ?? filename;
  const words = name.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/\+/g, ' ').replace(/%28/g, '(').replace(/%29/g, ')');
  return `https://drive.google.com/drive/search?q=${encodeURIComponent(words.replace(/\s+/g, ' ').trim())}`;
}
