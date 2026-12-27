/** “My recent games”: one line per finished quiz, most recent first, kept on this phone (max 20). */
export const MAX_GAMES = 20;

export interface GameLog {
  at: number;
  /** Hash route to play the same game again, e.g. /quiz/capitals or /quiz/tour?region=Europe. */
  path: string;
  title: string;
  correct: number;
  total: number;
  xp: number;
}

/** Add a finished game at the top of the journal; the oldest games fall off the end. */
export function logGame(p: { games?: GameLog[] }, g: GameLog) {
  p.games = [g, ...(p.games ?? [])].slice(0, MAX_GAMES);
}
