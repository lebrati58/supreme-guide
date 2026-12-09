import type { Question } from '../types';
import type { Profile } from './progression';

/** “Curiosity notebook”: facts the player chose to keep (most recent first). Stays on this device. */
export const MAX_FAVORITES = 200;
export interface Favorite { q: Question; at: number }

export const isFavorite = (p: Profile, id: string) => !!p.favorites?.some((f) => f.q.id === id);

/** Add the question to the notebook, or remove it if it is already there. Returns true when it is now saved. */
export function toggleFavorite(p: Profile, q: Question, now = Date.now()): boolean {
  const list = (p.favorites ?? []).filter((f) => f.q.id !== q.id);
  const adding = list.length === (p.favorites?.length ?? 0);
  if (adding) {
    const { timeLimit: _t, bonus: _b, ...keep } = q;
    list.unshift({ q: keep, at: now });
  }
  p.favorites = list.slice(0, MAX_FAVORITES);
  return adding;
}
