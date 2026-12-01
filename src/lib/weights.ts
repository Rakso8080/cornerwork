import type { WeightEntry } from '../types.ts';

/** Weights are stored in kg, one reading per day, oldest first. */

const MIN_KG = 30;
const MAX_KG = 350;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isValidWeight(kg: unknown): kg is number {
  return typeof kg === 'number' && Number.isFinite(kg) && kg >= MIN_KG && kg <= MAX_KG;
}

/** Adds or replaces the reading for one day, keeping the list sorted. */
export function upsertWeight(list: WeightEntry[], date: string, kg: number): WeightEntry[] {
  if (!DAY.test(date) || !isValidWeight(kg)) return list;
  const rounded = Math.round(kg * 10) / 10;
  const rest = list.filter((entry) => entry.date !== date);
  return [...rest, { date, kg: rounded }].sort((a, b) => a.date.localeCompare(b.date));
}

export function sanitizeWeights(value: unknown): WeightEntry[] {
  if (!Array.isArray(value)) return [];
  const byDate = new Map<string, WeightEntry>();
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Partial<WeightEntry>;
    if (typeof entry.date !== 'string' || !DAY.test(entry.date) || !isValidWeight(entry.kg)) continue;
    byDate.set(entry.date, { date: entry.date, kg: Math.round(entry.kg * 10) / 10 });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-1200);
}

export function latestWeight(list: WeightEntry[]): WeightEntry | null {
  return list.length ? list[list.length - 1] : null;
}

/** The last `days` days that actually have a reading. */
export function weightSeries(list: WeightEntry[], days = 90): WeightEntry[] {
  if (!list.length) return [];
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  const key = cutoff.toISOString().slice(0, 10);
  return list.filter((entry) => entry.date >= key);
}

/** Change since roughly `days` ago, in kg; null when there is nothing to compare. */
export function weightChange(list: WeightEntry[], days = 28): number | null {
  if (list.length < 2) return null;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  const key = cutoff.toISOString().slice(0, 10);
  const older = list.filter((entry) => entry.date <= key);
  const start = older.length ? older[older.length - 1] : list[0];
  const end = list[list.length - 1];
  if (start.date === end.date) return null;
  return Math.round((end.kg - start.kg) * 10) / 10;
}
