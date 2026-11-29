import { beforeAll, describe, expect, it } from 'vitest';
import { loadCities, loadCountries, loadGeoFeatures, loadWorld110, loadWorld50 } from '../../src/data/loaders';
import { buildSession, GENERATORS, makeGameData, type GameData } from '../../src/game/engine';
import { CountryIndex } from '../../src/geo/countryIndex';
import { JOURNEYS } from '../../src/content/journeys';
import { createTrip } from '../../src/transport/trips';
import { buildRouteCtx } from '../../src/game/route';
import { estimateTier, rangeAround, sliderToValue, SLIDER_STEPS, tierCorrect, valueToSlider } from '../../src/game/estimate';
import { mulberry32 } from '../../src/game/rng';
import type { Estimate, Question } from '../../src/types';

let data: GameData, route: ReturnType<typeof buildRouteCtx>;
beforeAll(async () => {
  const [c, w, w50, ci, g] = await Promise.all([loadCountries(), loadWorld110(), loadWorld50(), loadCities(), loadGeoFeatures()]);
  data = makeGameData(c, true, new Set(w.features.map((f) => f.properties.num)));
  const j = JOURNEYS.find((x) => x.id === 'tokaido')!;
  const trip = await createTrip({ mode: j.mode, title: j.title, stops: j.stops, index: new CountryIndex(w50), curatedId: j.id });
  route = { ...buildRouteCtx(trip, ci, new Map(c.map((x) => [x.iso3, x.iso2])), g), progress: 0.4 };
});

const check = (q: Question) => {
  const e = q.estimate!;
  expect(q.kind).toBe('estimate');
  expect(q.source?.url, q.id).toMatch(/^https:\/\//);
  expect(e.min, q.id).toBeLessThan(e.value);
  expect(e.max, q.id).toBeGreaterThan(e.value);
  // The slider ends on the right answer category when placed on the true value.
  expect(tierCorrect(estimateTier(e, sliderToValue(e, valueToSlider(e, e.value)))), q.id).toBe(true);
};

describe('estimation questions', () => {
  it('scores by closeness (relative and absolute)', () => {
    const km: Estimate = { value: 1000, min: 100, max: 5000, unit: 'km', tol: [0.05, 0.2, 0.5] };
    expect(estimateTier(km, 1030)).toBe('bull');
    expect(estimateTier(km, 850)).toBe('close');
    expect(estimateTier(km, 1400)).toBe('order');
    expect(estimateTier(km, 3000)).toBe('miss');
    const yr: Estimate = { value: 1889, min: 1700, max: 2000, unit: 'year', tol: [2, 10, 40], abs: true };
    expect(estimateTier(yr, 1890)).toBe('bull');
    expect(estimateTier(yr, 1880)).toBe('close');
    expect(estimateTier(yr, 1850)).toBe('order');
    expect(tierCorrect('order')).toBe(false);
  });

  it('slider ranges contain the answer without giving it away (not always in the middle)', () => {
    const mids: number[] = [];
    for (let s = 1; s <= 40; s++) {
      for (const log of [false, true]) {
        const r = rangeAround(5000, mulberry32(s), log);
        expect(r.min).toBeLessThan(5000); expect(r.max).toBeGreaterThan(5000);
        const e: Estimate = { value: 5000, ...r, unit: 'km', log, tol: [0.05, 0.2, 0.5] };
        mids.push(valueToSlider(e, 5000));
      }
    }
    expect(new Set(mids.map((m) => Math.round(m / 100))).size).toBeGreaterThan(3);
    expect(mids.every((m) => m > 0 && m < SLIDER_STEPS)).toBe(true);
  });

  it('every generator makes valid, sourced questions', () => {
    for (let s = 1; s <= 30; s++) {
      const rnd = mulberry32(s);
      for (const g of ['estArea', 'estYear']) { const q = GENERATORS[g](data, rnd); if (q) check(q); }
      for (const g of ['rEstDist', 'rEstPeak', 'rEstPop', 'rEstLeft']) { const q = GENERATORS[g](data, rnd, undefined, route); if (q) check(q); }
    }
    expect(GENERATORS.rEstDist(data, mulberry32(1), undefined, route)!.estimate!.value).toBeGreaterThan(350);
    expect(GENERATORS.rEstLeft(data, mulberry32(1), undefined, route)!.estimate!.estimated).toBe(true);
  });

  it('they show up in quizzes now and then, never in live games or learn mode', () => {
    const qs = Array.from({ length: 20 }, (_, s) => buildSession(data, { count: 8, rnd: mulberry32(s + 50) })).flat();
    const share = qs.filter((q) => q.kind === 'estimate').length / qs.length;
    expect(share).toBeGreaterThan(0.03);
    expect(share).toBeLessThan(0.3);
  });
});
