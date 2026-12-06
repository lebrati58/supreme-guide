import { describe, expect, it } from 'vitest';
import { activitySummary, newProfile, trackActivity } from '../../src/game/progression';
import { hashPin, overLimit, validPin } from '../../src/game/parental';

describe('parents’ corner', () => {
  it('tracks activity per day, keeps 14 days, sums the last 7', () => {
    const p = newProfile('Noa', '🦊', true);
    for (let d = 1; d <= 20; d++) trackActivity(p, `2026-11-${String(d).padStart(2, '0')}`, { ms: 60_000, answered: 2, correct: 1, country: d % 2 ? 'FRA' : 'JPN' });
    trackActivity(p, '2026-11-20', { country: 'FRA' });
    expect(Object.keys(p.activity!).length).toBe(14);
    expect(p.activity!['2026-11-20'].countries).toEqual(['JPN', 'FRA']);
    const s = activitySummary(p, '2026-11-20');
    expect(s.ms).toBe(7 * 60_000);
    expect(s.answered).toBe(14);
    expect(s.correct).toBe(7);
    expect(s.countries.sort()).toEqual(['FRA', 'JPN']);
  });

  it('the daily limit only applies to kid profiles, plus extra time granted by a parent', () => {
    const par = { limitMin: 30, extraMs: { '2026-12-06': 15 * 60_000 } };
    expect(overLimit(par, true, 31 * 60_000, '2026-12-05')).toBe(true);
    expect(overLimit(par, true, 31 * 60_000, '2026-12-06')).toBe(false);
    expect(overLimit(par, false, 999 * 60_000, '2026-12-05')).toBe(false);
    expect(overLimit({}, true, 999 * 60_000, '2026-12-05')).toBe(false);
  });

  it('PIN: 4 digits, stored hashed', async () => {
    expect(validPin('1234')).toBe(true);
    expect(validPin('12a4')).toBe(false);
    const h = await hashPin('1234');
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).not.toContain('1234');
    expect(await hashPin('1234')).toBe(h);
  });
});
