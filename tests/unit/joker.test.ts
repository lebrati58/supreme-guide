import { describe, expect, it } from 'vitest';
import { canUseJoker, fiftyFifty, jokerXp } from '../../src/game/joker';
import { mulberry32 } from '../../src/game/rng';
import type { Question } from '../../src/types';

const q = (n: number, answer: number, kind: Question['kind'] = 'capital'): Question => ({
  id: 'x', kind, category: 'geography', difficulty: 2, prompt: '?', options: Array.from({ length: n }, (_, k) => `o${k}`), answer, explanation: '',
});

describe('joker 50/50', () => {
  it('always leaves the right answer and exactly one wrong one', () => {
    const rnd = mulberry32(42);
    for (let t = 0; t < 500; t++) {
      const n = 4 + (t % 2);
      const a = t % n;
      const hide = fiftyFifty(q(n, a), rnd);
      expect(hide).not.toContain(a);
      expect(new Set(hide).size).toBe(hide.length);
      expect(n - hide.length).toBe(2);
      hide.forEach((k) => expect(k >= 0 && k < n).toBe(true));
    }
  });

  it('is never offered on true/false or questions with fewer than 4 options', () => {
    expect(canUseJoker(q(2, 0, 'truefalse'))).toBe(false);
    expect(canUseJoker(q(3, 1))).toBe(false);
    expect(fiftyFifty(q(3, 1))).toEqual([]);
    expect(canUseJoker(q(4, 3))).toBe(true);
    expect(canUseJoker({ ...q(4, 0), answer: undefined })).toBe(false);
  });

  it('halves the XP, rounded up', () => {
    expect(jokerXp(20)).toBe(10);
    expect(jokerXp(25)).toBe(13);
  });
});
