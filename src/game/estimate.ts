import type { Estimate } from '../types';
import type { Rng } from './rng';

/**
 * Estimation questions (“How far? How high? How many?”): the player answers with a slider and scores
 * by closeness. 🎯 bull's-eye / 👍 close count as right; 🙂 right order of magnitude / ❌ missed don't.
 */
export type EstimateTier = 'bull' | 'close' | 'order' | 'miss';

export function estimateTier(e: Estimate, guess: number): EstimateTier {
  const d = e.abs ? Math.abs(guess - e.value) : Math.abs(guess - e.value) / Math.max(1e-9, Math.abs(e.value));
  return d <= e.tol[0] ? 'bull' : d <= e.tol[1] ? 'close' : d <= e.tol[2] ? 'order' : 'miss';
}
export const tierCorrect = (t: EstimateTier) => t === 'bull' || t === 'close';

/** Slider position (0..1000) ⇄ value, linear or logarithmic. */
export const SLIDER_STEPS = 1000;
export function sliderToValue(e: Estimate, pos: number): number {
  const f = Math.min(1, Math.max(0, pos / SLIDER_STEPS));
  const v = e.log ? Math.exp(Math.log(e.min) + f * (Math.log(e.max) - Math.log(e.min))) : e.min + f * (e.max - e.min);
  return roundNice(v, e.unit === 'year');
}
export function valueToSlider(e: Estimate, v: number): number {
  const f = e.log ? (Math.log(v) - Math.log(e.min)) / (Math.log(e.max) - Math.log(e.min)) : (v - e.min) / (e.max - e.min);
  return Math.round(Math.min(1, Math.max(0, f)) * SLIDER_STEPS);
}

/** 2–3 significant digits (years: exact). */
export function roundNice(v: number, exact = false): number {
  if (exact || Math.abs(v) < 100) return Math.round(v);
  const p = 10 ** (Math.floor(Math.log10(Math.abs(v))) - 2);
  return Math.round(v / p) * p;
}

/**
 * A slider range around the true value that never gives it away: the value sits at a random place
 * inside [min, max] (not in the middle), and bounds are rounded.
 */
export function rangeAround(value: number, rnd: Rng, log: boolean, floor = 0): { min: number; max: number } {
  if (log) {
    const below = 2 + rnd() * 8, above = 2 + rnd() * 8;
    return { min: Math.max(floor || 1, roundNice(value / below)), max: roundNice(value * above) };
  }
  const span = Math.max(Math.abs(value), 1);
  return { min: Math.max(floor, roundNice(value - span * (0.4 + rnd() * 0.5))), max: roundNice(value + span * (0.5 + rnd() * 1.5)) };
}
