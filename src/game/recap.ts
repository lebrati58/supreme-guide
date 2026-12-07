import type { Mode, Trip } from '../types';
import type { Profile } from './progression';

/** Per-year answer counters, kept from v1.21 (December 2026): complete from 2027 on. */
const YEARS_FROM = 2027;
export function trackYear(p: Profile, year: number, correct: boolean) {
  const y = String(year);
  const cur = p.years?.[y] ?? { answered: 0, correct: 0 };
  p.years = { ...(p.years ?? {}), [y]: { answered: cur.answered + 1, correct: cur.correct + (correct ? 1 : 0) } };
}

export interface YearRecap {
  year: number;
  trips: number;
  /** Sum of the trips' route lengths: an estimate (routes are drawn, not measured). */
  km: number;
  topMode?: Mode;
  longest?: { title: string; km: number; mode: Mode };
  /** Countries stamped into the passport for the first time this year, oldest first. */
  newCountries: string[];
  badges: number;
  /** null when this year's answers can't be told apart from earlier ones. */
  answered: number | null;
  correct: number | null;
  /** All-time totals, shown instead when `answered` is null. */
  totalAnswered: number;
  totalCorrect: number;
  bestDaily: number;
  stickers: number;
}

const inYear = (ts: number | undefined, year: number) => ts !== undefined && new Date(ts).getFullYear() === year;

/**
 * Everything the “My year in travels” recap shows, computed only from what is already on this phone.
 * Trips are shared by the players of this phone; stamps, badges and answers belong to the profile.
 */
export function yearRecap(p: Profile, trips: Trip[], year: number): YearRecap {
  const ts = trips.filter((tr) => inYear(tr.createdAt, year));
  const byMode = new Map<Mode, number>();
  ts.forEach((tr) => byMode.set(tr.mode, (byMode.get(tr.mode) ?? 0) + 1));
  const topMode = [...byMode.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const long = [...ts].sort((a, b) => b.distanceKm - a.distanceKm)[0];
  // Per-year counters are complete from YEARS_FROM. Before that, a profile created that year has only
  // answered that year (its totals); otherwise the year's answers can't be told apart (null).
  const y = year >= YEARS_FROM ? p.years?.[String(year)] ?? { answered: 0, correct: 0 } : undefined;
  const createdThisYear = inYear(p.createdAt, year);
  const answered = y ? y.answered : createdThisYear ? p.stats.answered : null;
  const correct = y ? y.correct : createdThisYear ? p.stats.correct : null;
  return {
    year,
    trips: ts.length,
    km: Math.round(ts.reduce((s, tr) => s + (tr.distanceKm || 0), 0)),
    topMode,
    longest: long && long.distanceKm > 0 ? { title: long.title, km: Math.round(long.distanceKm), mode: long.mode } : undefined,
    newCountries: Object.values(p.stamps).filter((s) => inYear(s.at, year)).sort((a, b) => a.at - b.at).map((s) => s.iso3),
    badges: Object.values(p.badges).filter((at) => inYear(at, year)).length,
    answered,
    correct,
    totalAnswered: p.stats.answered,
    totalCorrect: p.stats.correct,
    bestDaily: p.daily.best,
    stickers: p.stickers?.length ?? 0,
  };
}

/** Whether there is anything to show at all. */
export const recapIsEmpty = (r: YearRecap) => !r.trips && !r.newCountries.length && !(r.answered ?? r.totalAnswered);

/** The recap is offered from December to the end of January (for the year just ended). */
export function recapYear(now = new Date()): number | null {
  const m = now.getMonth();
  if (m === 11) return now.getFullYear();
  if (m === 0) return now.getFullYear() - 1;
  return null;
}
