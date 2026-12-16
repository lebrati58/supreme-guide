import { beforeAll, describe, expect, it } from 'vitest';
import { loadCountries, loadWorld110 } from '../../src/data/loaders';
import { buildSession, makeGameData, validateQuestion, type GameData } from '../../src/game/engine';
import { mulberry32 } from '../../src/game/rng';

let data: GameData;
let dataNoFlags: GameData;
beforeAll(async () => {
  const [c, w] = await Promise.all([loadCountries(), loadWorld110()]);
  const nums = new Set(w.features.map((f) => f.properties.num));
  data = makeGameData(c, true, nums);
  dataNoFlags = makeGameData(c, false, nums);
});

describe('“Flags” and “Capitals” modes', () => {
  it('flags: 10 well-formed flag questions, each with a flag and a source', () => {
    const qs = buildSession(data, { count: 10, rnd: mulberry32(7), weights: { flag: 1 } });
    expect(qs.length).toBe(10);
    for (const q of qs) {
      expect(q.category).toBe('flags');
      expect(q.prompt).toMatch(/\p{Regional_Indicator}|[\u{1F1E6}-\u{1F1FF}]/u);
      expect(q.source?.url).toMatch(/^https:\/\//);
      expect(validateQuestion(q)).toEqual([]);
    }
  });

  it('flags: no questions at all where flag emoji are not shown (the tile is hidden there)', () => {
    expect(buildSession(dataNoFlags, { count: 10, rnd: mulberry32(7), weights: { flag: 1 } })).toEqual([]);
  });

  it('capitals: 10 well-formed questions, both directions', () => {
    const qs = buildSession(data, { count: 10, rnd: mulberry32(11), weights: { capital: 1, capitalReverse: 1 } });
    expect(qs.length).toBe(10);
    for (const q of qs) expect(validateQuestion(q)).toEqual([]);
  });
});
