import { store } from '../storage/db';

/**
 * Parents' corner settings, kept on this device only (never in backups or online):
 * a 4-digit PIN (stored as a SHA-256 hash) and an optional daily time limit for kid profiles.
 */
export interface Parental { pinHash?: string; limitMin?: number; extraMs?: Record<string, number> }
const KEY = 'parental';

export const loadParental = async (): Promise<Parental> => (await store.get<Parental>(KEY)) ?? {};
export const saveParental = (p: Parental) => store.set(KEY, p);

export async function hashPin(pin: string): Promise<string> {
  const data = new TextEncoder().encode(`supreme-guide:${pin}`);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export const validPin = (pin: string) => /^\d{4}$/.test(pin);

/** Whether a kid profile has used up today's time (the limit plus any extra time a parent granted). */
export function overLimit(par: Parental, kidMode: boolean, todayMs: number, day: string): boolean {
  if (!kidMode || !par.limitMin) return false;
  return todayMs >= par.limitMin * 60_000 + (par.extraMs?.[day] ?? 0);
}
