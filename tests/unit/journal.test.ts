import { describe, expect, it } from 'vitest';
import { MAX_GAMES, logGame, type GameLog } from '../../src/game/journal';
import { newProfile } from '../../src/game/progression';
import { makeBackup, mergeProfile, parseBackup, type Backup } from '../../src/storage/backup';

const g = (at: number, path = '/quiz/quick'): GameLog => ({ at, path, title: 'Quick', correct: 7, total: 8, xp: 42 });

describe('my recent games', () => {
  it('keeps the most recent games first and never more than 20', () => {
    const p = newProfile('t');
    for (let k = 0; k < MAX_GAMES + 5; k++) logGame(p, g(k));
    expect(p.games).toHaveLength(MAX_GAMES);
    expect(p.games![0].at).toBe(MAX_GAMES + 4);
    expect(p.games!.at(-1)!.at).toBe(5);
  });

  it('survives a backup round trip, drops links that are not app routes', () => {
    const p = newProfile('Ana');
    logGame(p, g(10, '/quiz/tour?region=Europe'));
    const bad = { ...g(11), path: 'https://evil.example/x' };
    p.games = [bad, ...p.games!];
    const back = (parseBackup(JSON.stringify(makeBackup([p], []))) as Backup).profiles[0];
    expect(back.games!.map((x) => x.path)).toEqual(['/quiz/tour?region=Europe']);
  });

  it('merges two phones without duplicates, newest first', () => {
    const a = newProfile('A'); const b = structuredClone(a);
    logGame(a, g(1)); logGame(a, g(3));
    logGame(b, g(2)); logGame(b, g(3));
    const m = mergeProfile(a, b);
    expect(m.games!.map((x) => x.at)).toEqual([3, 2, 1]);
  });
});
