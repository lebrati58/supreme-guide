import { describe, expect, it } from 'vitest';
import { newProfile } from '../../src/game/progression';
import { recapIsEmpty, recapYear, trackYear, yearRecap } from '../../src/game/recap';
import type { Trip } from '../../src/types';

const at = (y: number, m: number, d = 10) => new Date(y, m - 1, d, 12).getTime();
const trip = (mode: Trip['mode'], km: number, createdAt: number, title = 'A → B'): Trip =>
  ({ id: `${mode}${km}`, mode, title, stops: [], geometry: [], geometrySource: 'greatCircle', distanceKm: km, countries: [], createdAt } as unknown as Trip);

describe('my year in travels', () => {
  it('counts only this year’s trips, stamps and badges', () => {
    const p = newProfile('Noa');
    p.createdAt = at(2025, 3);
    p.stamps = { FRA: { iso3: 'FRA', at: at(2025, 8), mode: 'car' }, ITA: { iso3: 'ITA', at: at(2026, 7), mode: 'train' }, JPN: { iso3: 'JPN', at: at(2026, 2), mode: 'quiz' } };
    p.badges = { first: at(2025, 4), globe: at(2026, 5) };
    const trips = [trip('train', 820.4, at(2026, 7), 'Paris → Rome'), trip('car', 300, at(2026, 8)), trip('car', 120, at(2026, 9)), trip('flight', 9000, at(2025, 12))];
    const r = yearRecap(p, trips, 2026);
    expect(r.trips).toBe(3);
    expect(r.km).toBe(1240);
    expect(r.topMode).toBe('car');
    expect(r.longest).toEqual({ title: 'Paris → Rome', km: 820, mode: 'train' });
    expect(r.newCountries).toEqual(['JPN', 'ITA']); // oldest first
    expect(r.badges).toBe(1);
    expect(recapIsEmpty(r)).toBe(false);
  });

  it('never presents all-time answers as this year’s', () => {
    const old = newProfile('Old');
    old.createdAt = at(2024, 1);
    old.stats.answered = 500; old.stats.correct = 400;
    expect(yearRecap(old, [], 2026).answered).toBeNull(); // 2026 can't be told apart
    const fresh = newProfile('New');
    fresh.createdAt = at(2026, 6);
    fresh.stats.answered = 40; fresh.stats.correct = 30;
    expect(yearRecap(fresh, [], 2026).answered).toBe(40); // created this year: all answers are this year's
    trackYear(old, 2027, true); trackYear(old, 2027, false);
    expect(yearRecap(old, [], 2027)).toMatchObject({ answered: 2, correct: 1 });
    expect(yearRecap(old, [], 2028)).toMatchObject({ answered: 0, correct: 0 });
  });

  it('is empty for a player with nothing this year, and offered in December and January', () => {
    const p = newProfile('Zoe');
    p.createdAt = at(2026, 12, 1);
    expect(recapIsEmpty(yearRecap(p, [], 2026))).toBe(true);
    expect(recapYear(new Date(2026, 11, 7))).toBe(2026);
    expect(recapYear(new Date(2027, 0, 15))).toBe(2026);
    expect(recapYear(new Date(2026, 5, 1))).toBeNull();
  });
});
