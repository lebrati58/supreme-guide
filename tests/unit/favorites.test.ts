import { describe, expect, it } from 'vitest';
import { MAX_FAVORITES, isFavorite, toggleFavorite } from '../../src/game/favorites';
import { newProfile } from '../../src/game/progression';
import { makeBackup, mergeProfile, parseBackup, type Backup } from '../../src/storage/backup';
import type { Question } from '../../src/types';

const q = (id: string, url = 'https://example.org/x'): Question => ({
  id, kind: 'mcq', category: 'geography', difficulty: 1, prompt: `Q ${id}`, options: ['a', 'b'], answer: 1,
  explanation: 'because', source: { label: 'Src', url }, timeLimit: 10, bonus: true,
});

describe('curiosity notebook', () => {
  it('toggles a fact in and out, most recent first, without timer/bonus, capped', () => {
    const p = newProfile('t');
    expect(toggleFavorite(p, q('a'), 1)).toBe(true);
    expect(toggleFavorite(p, q('b'), 2)).toBe(true);
    expect(p.favorites!.map((f) => f.q.id)).toEqual(['b', 'a']);
    expect(p.favorites![0].q.timeLimit).toBeUndefined();
    expect(p.favorites![0].q.bonus).toBeUndefined();
    expect(isFavorite(p, 'a')).toBe(true);
    expect(toggleFavorite(p, q('a'), 3)).toBe(false);
    expect(isFavorite(p, 'a')).toBe(false);
    for (let k = 0; k < MAX_FAVORITES + 5; k++) toggleFavorite(p, q(`k${k}`), 10 + k);
    expect(p.favorites).toHaveLength(MAX_FAVORITES);
    expect(p.favorites![0].q.id).toBe(`k${MAX_FAVORITES + 4}`);
  });

  it('survives a backup round trip and a merge; unsafe links are dropped', () => {
    const p = newProfile('Ana');
    toggleFavorite(p, q('a'), 5);
    toggleFavorite(p, q('evil', 'javascript:alert(1)'), 6);
    const b = parseBackup(JSON.stringify(makeBackup([p], []))) as Backup;
    const back = b.profiles[0];
    expect(back.favorites!.map((f) => f.q.id)).toEqual(['evil', 'a']);
    expect(back.favorites![1].q.source?.url).toBe('https://example.org/x');
    expect(back.favorites![0].q.source).toBeUndefined();

    const other = structuredClone(p);
    other.favorites = [];
    toggleFavorite(other, q('c'), 9);
    const merged = mergeProfile(p, other);
    expect(merged.favorites!.map((f) => f.q.id)).toEqual(['c', 'evil', 'a']);
  });
});
