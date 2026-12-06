/**
 * Pulls a saved Quick Review (Markdown written by the AI) apart so the page can show it as
 * cards, real tables and a quiz with hidden answers. Free of React so `node --test` runs it.
 */
import { parseVisual, type Visual } from './visuals.ts';

export type Block =
  | { kind: 'md'; text: string }
  | { kind: 'table'; header: string[]; rows: string[][] }
  | { kind: 'visual'; visual: Visual };

const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
// Leftover instructions the AI sometimes echoes into a heading or line.
const INSTRUCTION_ECHO = /\s*\((?:use exactly|exactly this|then \d+|write |one line each)[^)]*\)/gi;

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

/** Text without the instruction fragments the AI sometimes leaves behind. */
export function stripEchoes(text: string): string {
  return text.replace(INSTRUCTION_ECHO, '');
}

/**
 * Splits Markdown into prose, real tables and diagrams. A pipe table becomes a table; a line
 * of diagram JSON that lost its code fence becomes the diagram, or disappears when it isn't
 * valid, so raw JSON never reaches the page.
 */
export function splitBlocks(text: string): Block[] {
  const lines = stripEchoes(text).split('\n');
  const blocks: Block[] = [];
  let prose: string[] = [];
  const flush = () => {
    const joined = prose.join('\n').trim();
    if (joined) blocks.push({ kind: 'md', text: joined });
    prose = [];
  };
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      inFence = !inFence;
      prose.push(line);
      continue;
    }
    if (inFence) {
      prose.push(line);
      continue;
    }
    if (TABLE_ROW.test(line) && i + 1 < lines.length && TABLE_RULE.test(lines[i + 1])) {
      const header = cells(line);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && TABLE_ROW.test(lines[j])) {
        const row = cells(lines[j]);
        rows.push(header.map((_, c) => row[c] ?? ''));
        j++;
      }
      flush();
      blocks.push({ kind: 'table', header, rows });
      i = j - 1;
      continue;
    }
    if (line.trim().startsWith('{') && /"type"\s*:/.test(line)) {
      flush();
      const visual = parseVisual(line);
      if (visual) blocks.push({ kind: 'visual', visual });
      continue;
    }
    prose.push(line);
  }
  flush();
  return blocks;
}

export interface Section {
  title: string;
  body: string;
}

/** A review's opening text, then one section per `## ` heading. Headings in code fences don't count. */
export function splitSections(text: string, level: 2 | 3 = 2): { lead: string; sections: Section[] } {
  const marker = '#'.repeat(level) + ' ';
  const lead: string[] = [];
  const sections: { title: string; lines: string[] }[] = [];
  let inFence = false;
  for (const line of text.split('\n')) {
    if (line.trim().startsWith('```')) inFence = !inFence;
    if (!inFence && line.startsWith(marker)) {
      sections.push({ title: stripEchoes(line.slice(marker.length)).trim(), lines: [] });
    } else if (sections.length > 0) {
      sections[sections.length - 1].lines.push(line);
    } else {
      lead.push(line);
    }
  }
  return {
    lead: lead.join('\n').trim(),
    sections: sections.map((s) => ({ title: s.title, body: s.lines.join('\n').trim() })),
  };
}

export interface QuizItem {
  question: string;
  answer: string;
}

const QUESTION_LINE = /^\s*(?:[-*]\s*)?(?:\*\*)?\d{1,2}[.)]\s*(.+)$/;
const ANSWER_LINE = /^\s*(?:[-*]\s*)?(?:\*\*)?answer(?:\*\*)?\s*:?(?:\*\*)?\s*(.*)$/i;

/** The questions in a "Test yourself" section, each with its answer (kept apart so it can be hidden). */
export function parseQuiz(body: string): QuizItem[] {
  const drafts: { question: string[]; answer: string[] }[] = [];
  let inAnswer = false;
  for (const line of body.split('\n')) {
    const answer = ANSWER_LINE.exec(line);
    const question = QUESTION_LINE.exec(line);
    const current = drafts[drafts.length - 1];
    if (answer && current) {
      inAnswer = true;
      if (answer[1]) current.answer.push(answer[1]);
    } else if (question && !ANSWER_LINE.test(question[1])) {
      drafts.push({ question: [question[1].replace(/\*\*/g, '').trim()], answer: [] });
      inAnswer = false;
    } else if (current && line.trim()) {
      (inAnswer ? current.answer : current.question).push(line.trim());
    }
  }
  return drafts
    .map((d) => ({ question: d.question.join(' ').trim(), answer: d.answer.join(' ').trim() }))
    .filter((item) => item.question !== '');
}

/** The document id in a `source:ID` link, or null for any other link. */
export function sourceIdOf(href: string | undefined): string | null {
  const match = /^source:([\w-]{1,80})$/.exec(href ?? '');
  return match ? match[1] : null;
}
