/**
 * Flashcards from a Quick Review: each "- **Term**: definition" line under "## Key terms" is
 * one card. Fixed rules only, so a card never says more than the review does.
 * Free of React and Next.js imports so `node --test` runs it directly.
 */

export interface Flashcard {
  term: string;
  definition: string;
}

const TERM_LINE = /^\s*[-*]\s+\*\*(.+?)\*\*\s*[:–—-]?\s*(.+)$/;

export function flashcardsFrom(review: string): Flashcard[] {
  const section = /^## Key terms[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(review)?.[1] ?? '';
  const cards: Flashcard[] = [];
  for (const line of section.split('\n')) {
    const match = TERM_LINE.exec(line);
    if (!match) continue;
    const term = match[1].replace(/[:\s]+$/, '').trim();
    const definition = match[2].replace(/^[:\s]+/, '').trim();
    if (term && definition) cards.push({ term, definition });
  }
  return cards;
}

/** Email addresses in a piece of text, lower-cased and without repeats. */
export function emailsIn(text: string): string[] {
  const found = text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/gi) ?? [];
  return [...new Set(found.map((e) => e.toLowerCase()))];
}
