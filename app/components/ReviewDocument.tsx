'use client';

import { ChevronDown, Eye, EyeOff } from 'lucide-react';
import { isValidElement, useMemo, useState, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import { parseQuiz, sourceIdOf, splitBlocks, splitSections } from '@/lib/review-parse';
import { parseVisual } from '@/lib/visuals';
import ReviewVisual from './ReviewVisual';

interface ReviewDocumentProps {
  text: string;
  color: string;
  tint: string;
  /** A source link was clicked: open that file. */
  onOpenSource: (documentId: string) => void;
}

/** Markdown in the review's own style: diagram blocks are drawn and `source:` links open the file. */
export function Prose({ text, color, tint, onOpenSource }: ReviewDocumentProps) {
  const components: Components = useMemo(
    () => ({
      pre: ({ children }) => {
        const code: ReactNode = Array.isArray(children) ? children[0] : children;
        if (isValidElement(code)) {
          const props = code.props as { className?: string; children?: ReactNode };
          if (props.className?.includes('language-visual')) {
            const visual = parseVisual(String(props.children ?? ''));
            return visual ? <ReviewVisual visual={visual} color={color} tint={tint} /> : null;
          }
        }
        return <pre>{children}</pre>;
      },
      a: ({ href, children }) => {
        const id = sourceIdOf(href);
        if (id) {
          return (
            <button
              onClick={() => onOpenSource(id)}
              className="rounded-md border border-stone-300 bg-white px-2 py-0.5 text-xs font-medium not-italic text-stone-700 underline decoration-dotted hover:bg-stone-50"
              title="Open the original material"
            >
              {children}
            </button>
          );
        }
        return (
          <a href={href} target="_blank" rel="noreferrer" className="underline">
            {children}
          </a>
        );
      },
    }),
    [color, tint, onOpenSource],
  );
  return (
    <>
      {splitBlocks(text).map((block, i) => {
        if (block.kind === 'table') {
          return (
            <div key={i} className="my-4 overflow-x-auto rounded-xl border border-stone-200">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr style={{ backgroundColor: tint }}>
                    {block.header.map((h, c) => (
                      <th key={c} className="border-b border-stone-200 px-3 py-2 text-left font-semibold text-stone-800">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, r) => (
                    <tr key={r} className="odd:bg-white even:bg-stone-50">
                      {row.map((cell, c) => (
                        <td key={c} className="border-t border-stone-100 px-3 py-2 align-top text-stone-700">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (block.kind === 'visual') {
          return <ReviewVisual key={i} visual={block.visual} color={color} tint={tint} />;
        }
        return (
          <div key={i} className="markdown-content text-stone-700">
            <ReactMarkdown components={components} urlTransform={(url) => url}>
              {block.text}
            </ReactMarkdown>
          </div>
        );
      })}
    </>
  );
}

function Quiz({ body, ...rest }: ReviewDocumentProps & { body: string }) {
  const items = useMemo(() => parseQuiz(body), [body]);
  const [shown, setShown] = useState<Set<number>>(new Set());
  if (items.length === 0) return <Prose {...rest} text={body} />;
  const toggle = (i: number) =>
    setShown((prev) => {
      const next = new Set(prev);
      if (!next.delete(i)) next.add(i);
      return next;
    });
  return (
    <ol className="space-y-4">
      {items.map((item, i) => (
        <li key={i} className="rounded-xl border border-stone-200 bg-white p-4">
          <p className="font-medium text-stone-800">
            <span className="mr-2 text-stone-400">{i + 1}.</span>
            {item.question}
          </p>
          {item.answer &&
            (shown.has(i) ? (
              <div className="mt-3 rounded-lg p-3 text-sm text-stone-700" style={{ backgroundColor: rest.tint }}>
                <p>{item.answer}</p>
                <button onClick={() => toggle(i)} className="mt-2 flex items-center gap-1 text-xs text-stone-500 underline">
                  <EyeOff className="h-3 w-3" /> Hide answer
                </button>
              </div>
            ) : (
              <button
                onClick={() => toggle(i)}
                className="mt-3 flex items-center gap-2 rounded-lg border border-stone-300 px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-50"
              >
                <Eye className="h-4 w-4" /> Reveal answer
              </button>
            ))}
        </li>
      ))}
    </ol>
  );
}

function Fold({
  title,
  color,
  defaultOpen,
  children,
}: {
  title: string;
  color: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={defaultOpen} className="group rounded-xl border border-stone-200 bg-white" style={{ borderLeft: `5px solid ${color}` }}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
        <span className="font-serif text-base font-semibold text-stone-800">{title}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-stone-400 transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-stone-100 px-4 py-3">{children}</div>
    </details>
  );
}

/** A saved Quick Review as cards: a table of contents, folding sessions and frameworks, and a quiz with hidden answers. */
export default function ReviewDocument(props: ReviewDocumentProps) {
  const { text, color } = props;
  const { lead: rawLead, sections } = useMemo(() => splitSections(text, 2), [text]);
  // The review's own title line repeats the class name already at the top of the page.
  const lead = rawLead.replace(/^#\s.*\n?/, '').trim();
  const jump = (i: number) => document.getElementById(`review-section-${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className="space-y-6">
      {sections.length > 1 && (
        <nav aria-label="On this page" className="flex flex-wrap gap-2">
          {sections.map((section, i) => (
            <button
              key={i}
              onClick={() => jump(i)}
              className="rounded-full border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              {section.title}
            </button>
          ))}
        </nav>
      )}
      {lead && <Prose {...props} text={lead} />}
      {sections.map((section, i) => {
        const folds = /session by session|frameworks at a glance/i.test(section.title)
          ? splitSections(section.body, 3)
          : null;
        return (
          <section
            key={i}
            id={`review-section-${i}`}
            className="scroll-mt-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6"
            style={{ borderTop: `4px solid ${color}` }}
          >
            <h2 className="font-serif text-xl font-semibold text-stone-800">{section.title}</h2>
            <div className="mt-3">
              {/test yourself/i.test(section.title) ? (
                <Quiz {...props} body={section.body} />
              ) : folds && folds.sections.length > 0 ? (
                <div className="space-y-3">
                  {folds.lead && <Prose {...props} text={folds.lead} />}
                  {folds.sections.map((fold, j) => (
                    <Fold key={j} title={fold.title} color={color} defaultOpen={/frameworks/i.test(section.title) || j === 0}>
                      <Prose {...props} text={fold.body} />
                    </Fold>
                  ))}
                </div>
              ) : (
                <Prose {...props} text={section.body} />
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
