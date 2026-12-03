import type { MealEntry, SessionRecord, WeightEntry } from '../types.ts';
import { dayKey } from './format.ts';

/** Quote a cell only when it needs it, and double any quotes inside. */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function row(cells: (string | number | null | undefined)[]): string {
  return cells.map(csvCell).join(',');
}

/** One row per session, with the local date and time it started. */
export function sessionsCsv(sessions: SessionRecord[]): string {
  const head = row([
    'date',
    'time',
    'title',
    'type',
    'minutes',
    'rounds',
    'rpe',
    'partner',
    'reps',
    'punches',
    'notes',
  ]);
  const rows = [...sessions]
    .sort((a, b) => new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime())
    .map((session) => {
      const started = new Date(session.startedAt);
      return row([
        Number.isNaN(started.getTime()) ? '' : dayKey(started),
        Number.isNaN(started.getTime())
          ? ''
          : `${String(started.getHours()).padStart(2, '0')}:${String(started.getMinutes()).padStart(2, '0')}`,
        session.title,
        session.type,
        Math.round(session.durationSec / 60),
        session.rounds || 0,
        session.rpe ?? '',
        session.partner ?? '',
        session.reps ?? '',
        session.punches ?? '',
        session.notes ?? '',
      ]);
    });
  return [head, ...rows].join('\n');
}

export function mealsCsv(meals: MealEntry[]): string {
  const head = row(['date', 'time', 'name', 'grams', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'source']);
  const rows = [...meals]
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())
    .map((meal) => {
      const at = new Date(meal.at);
      return row([
        Number.isNaN(at.getTime()) ? '' : dayKey(at),
        Number.isNaN(at.getTime())
          ? ''
          : `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`,
        meal.name,
        meal.grams ?? '',
        meal.kcal,
        meal.protein,
        meal.carbs,
        meal.fat,
        meal.source,
      ]);
    });
  return [head, ...rows].join('\n');
}

export function weightsCsv(weights: WeightEntry[]): string {
  const head = row(['date', 'kg']);
  const rows = [...weights]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((entry) => row([entry.date, entry.kg]));
  return [head, ...rows].join('\n');
}

/** A filename that sorts by date and says what is inside. */
export function csvFilename(kind: 'sessions' | 'food' | 'weight'): string {
  return `cornerwork-${kind}-${dayKey()}.csv`;
}
