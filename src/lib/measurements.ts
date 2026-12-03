import type { MeasurementEntry } from '../types.ts';
import { daysBetween } from './format.ts';

export const MEASUREMENT_FIELDS = ['chest', 'waist', 'hips', 'arm', 'thigh'] as const;
export type MeasurementField = (typeof MEASUREMENT_FIELDS)[number];

/** Sane centimetre ranges; anything outside is a typo, not a measurement. */
const LIMITS: Record<MeasurementField, [number, number]> = {
  chest: [40, 200],
  waist: [40, 200],
  hips: [40, 200],
  arm: [15, 80],
  thigh: [25, 100],
};

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Measurements come from storage and backup files, so they are validated here. */
export function sanitizeMeasurements(value: unknown): MeasurementEntry[] {
  if (!Array.isArray(value)) return [];
  const entries: MeasurementEntry[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const item = raw as Record<string, unknown>;
    if (typeof item.id !== 'string' || typeof item.date !== 'string') continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.date) || seen.has(item.date)) continue;
    const entry: MeasurementEntry = { id: item.id, date: item.date };
    let filled = false;
    for (const field of MEASUREMENT_FIELDS) {
      const number = Number(item[field]);
      const [min, max] = LIMITS[field];
      if (Number.isFinite(number) && number >= min && number <= max) {
        entry[field] = round(number);
        filled = true;
      }
    }
    if (!filled) continue;
    seen.add(item.date);
    entries.push(entry);
  }
  return entries.sort((a, b) => a.date.localeCompare(b.date)).slice(-200);
}

/**
 * One reading per day: saving the same date merges into the existing entry, and
 * clearing every field removes it rather than leaving an empty row behind.
 */
export function upsertMeasurement(
  list: MeasurementEntry[],
  date: string,
  values: Partial<Record<MeasurementField, number | null>>,
): MeasurementEntry[] {
  const existing = list.find((entry) => entry.date === date);
  const merged: MeasurementEntry = existing
    ? { ...existing }
    : { id: `measure_${date}`, date };
  for (const field of MEASUREMENT_FIELDS) {
    const value = values[field];
    if (value === undefined) continue;
    if (value === null || !Number.isFinite(value)) {
      delete merged[field];
      continue;
    }
    const [min, max] = LIMITS[field];
    merged[field] = round(Math.min(max, Math.max(min, value)));
  }
  const rest = list.filter((entry) => entry.date !== date);
  const filled = MEASUREMENT_FIELDS.some((field) => merged[field] !== undefined);
  return (filled ? [...rest, merged] : rest).sort((a, b) => a.date.localeCompare(b.date));
}

export function latestMeasurement(list: MeasurementEntry[]): MeasurementEntry | null {
  return list.length ? list[list.length - 1] : null;
}

/**
 * Change in one measurement over the last N days: the newest reading compared
 * with the newest one that is at least `days` old. Null when there is nothing
 * to compare, so the UI can say so instead of showing a fake zero.
 */
export function measurementChange(
  list: MeasurementEntry[],
  field: MeasurementField,
  days = 28,
): number | null {
  const latest = [...list].reverse().find((entry) => entry[field] !== undefined);
  if (!latest || latest[field] === undefined) return null;
  const baseline = [...list]
    .reverse()
    .find((entry) => entry[field] !== undefined && entry.id !== latest.id && daysBetween(entry.date, latest.date) >= days);
  if (!baseline || baseline[field] === undefined) return null;
  return round((latest[field] as number) - (baseline[field] as number));
}
