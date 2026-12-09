'use client';

import { ChevronLeft, ChevronRight, Shuffle } from 'lucide-react';
import { useState } from 'react';
import type { Flashcard } from '@/lib/flashcards';

/** One card at a time: click to flip between the term and its meaning. */
export default function Flashcards({ cards, color, tint }: { cards: Flashcard[]; color: string; tint: string }) {
  const [order, setOrder] = useState(() => cards.map((_, i) => i));
  const [position, setPosition] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const card = cards[order[position]];

  const go = (step: number) => {
    setPosition((position + step + order.length) % order.length);
    setFlipped(false);
  };
  const shuffle = () => {
    const next = [...order];
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    setOrder(next);
    setPosition(0);
    setFlipped(false);
  };

  return (
    <div className="mx-auto max-w-xl">
      <p className="mb-3 text-center text-sm text-stone-500">
        Card {position + 1} of {cards.length} · click the card to turn it over
      </p>
      <button
        onClick={() => setFlipped(!flipped)}
        aria-label={flipped ? 'Show the term' : 'Show the meaning'}
        className="flex min-h-64 w-full items-center justify-center rounded-2xl border p-8 text-center shadow-sm transition-colors"
        style={{ backgroundColor: flipped ? tint : '#fff', borderColor: `${color}66` }}
      >
        {flipped ? (
          <span className="text-lg leading-relaxed text-slate-800">{card.definition}</span>
        ) : (
          <span className="font-serif text-3xl font-bold" style={{ color }}>
            {card.term}
          </span>
        )}
      </button>
      <div className="mt-4 flex items-center justify-center gap-3">
        <button onClick={() => go(-1)} className="rounded-xl border border-stone-300 bg-white p-2.5 hover:bg-stone-50" aria-label="Previous card">
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button onClick={shuffle} className="flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium hover:bg-stone-50">
          <Shuffle className="h-4 w-4" aria-hidden /> Shuffle
        </button>
        <button onClick={() => go(1)} className="rounded-xl border border-stone-300 bg-white p-2.5 hover:bg-stone-50" aria-label="Next card">
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
