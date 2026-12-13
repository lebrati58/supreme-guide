import type { Question } from '../types';

/**
 * Joker “50/50”, once per game: hides wrong answers so that only the right one and ONE wrong one
 * remain. Only on multiple-choice questions with at least 4 options (never true/false); the right
 * answer then earns half the XP.
 */
export const canUseJoker = (q: Question) =>
  q.kind !== 'truefalse' && q.answer !== undefined && (q.options?.length ?? 0) >= 4 && q.answer < q.options!.length;

/** Indices of the options to hide: every wrong option but one, chosen at random. Never the right one. */
export function fiftyFifty(q: Question, rnd: () => number = Math.random): number[] {
  if (!canUseJoker(q)) return [];
  const wrong = q.options!.map((_, k) => k).filter((k) => k !== q.answer);
  const keep = wrong[Math.floor(rnd() * wrong.length) % wrong.length];
  return wrong.filter((k) => k !== keep);
}

/** XP when the joker was used on the question (half, rounded up). */
export const jokerXp = (xp: number) => Math.ceil(xp / 2);
