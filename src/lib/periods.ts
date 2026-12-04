import type { Goals, MeasurementEntry, SessionRecord, WeightEntry } from '../types.ts';
import { sessionKcal } from './calories.ts';
import { sessionMinutes } from './format.ts';
import { localeFor, t } from './i18n.ts';
import { weightInUnit } from './nutrition.ts';
import { periodWorkingWeight, type PeriodWorkingWeight } from './workload.ts';

export type PeriodKind = 'month' | 'year';

export interface PeriodRange {
  kind: PeriodKind;
  /** First day included, YYYY-MM-DD. */
  start: string;
  /** First day after the period, YYYY-MM-DD. */
  end: string;
  /** \"December 2026\" or \"2026\". */
  label: string;
}

export interface PeriodTotals {
  sessions: number;
  minutes: number;
  rounds: number;
  days: number;
  /** Rough estimate; see lib/calories.ts. */
  kcal: number;
}

export interface PeriodGoal {
  sessions: number;
  minutes: number;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function keyOf(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The calendar month or year around `date`, as a half-open day range. */
export function periodRange(kind: PeriodKind, date: Date = new Date()): PeriodRange {
  if (kind === 'year') {
    const year = date.getFullYear();
    return { kind, start: `${year}-01-01`, end: `${year + 1}-01-01`, label: String(year) };
  }
  const start = new Date(date.getFullYear(), date.getMonth(), 1);
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 1);
  return {
    kind,
    start: keyOf(start),
    end: keyOf(end),
    label: start.toLocaleDateString(localeFor(), { month: 'long', year: 'numeric' }),
  };
}

/** The period before this one, so a recap can compare like with like. */
export function previousPeriod(range: PeriodRange): PeriodRange {
  const start = new Date(`${range.start}T12:00:00`);
  if (range.kind === 'year') return periodRange('year', new Date(start.getFullYear() - 1, 0, 1));
  return periodRange('month', new Date(start.getFullYear(), start.getMonth() - 1, 1));
}

export function periodTotals(sessions: SessionRecord[], range: PeriodRange): PeriodTotals {
  const totals: PeriodTotals = { sessions: 0, minutes: 0, rounds: 0, days: 0, kcal: 0 };
  const days = new Set<string>();
  for (const session of sessions) {
    const at = new Date(session.startedAt);
    if (Number.isNaN(at.getTime())) continue;
    const key = keyOf(at);
    if (key < range.start || key >= range.end) continue;
    totals.sessions += 1;
    totals.minutes += sessionMinutes(session.durationSec);
    totals.rounds += session.rounds || 0;
    totals.kcal += sessionKcal(session);
    days.add(key);
  }
  totals.days = days.size;
  return totals;
}

export interface BodyChange {
  /** kg, newest reading minus the first in the period. Null when there is nothing to compare. */
  weightKg: number | null;
  /** cm, same rule. */
  waistCm: number | null;
}

const round1 = (value: number) => Math.round(value * 10) / 10;

function sortedWithin<T extends { date: string }>(list: T[], range: PeriodRange): T[] {
  return list
    .filter((entry) => entry.date >= range.start && entry.date < range.end)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Weight and waist change inside the period. Two readings are needed: one
 * reading is a starting point, not a trend, so it reports null instead of 0.
 */
export function bodyChangeWithin(
  range: PeriodRange,
  weights: WeightEntry[],
  measurements: MeasurementEntry[],
): BodyChange {
  const readings = sortedWithin(weights, range);
  const weightKg =
    readings.length >= 2
      ? round1(readings[readings.length - 1].kg - readings[0].kg)
      : null;

  const waists = sortedWithin(measurements, range).filter(
    (entry): entry is MeasurementEntry & { waist: number } => typeof entry.waist === 'number',
  );
  const waistCm = waists.length >= 2 ? round1(waists[waists.length - 1].waist - waists[0].waist) : null;

  return { weightKg, waistCm };
}

export interface PeriodRecap {
  range: PeriodRange;
  previous: PeriodRange;
  totals: PeriodTotals;
  previousTotals: PeriodTotals;
  body: BodyChange;
  /** Working weight logged inside the period, when any session recorded one. */
  load: PeriodWorkingWeight;
  /** Percent change in sessions and minutes; null when the previous period was empty. */
  sessionsChange: number | null;
  minutesChange: number | null;
}

function percentChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export function periodRecap(
  kind: PeriodKind,
  date: Date,
  sessions: SessionRecord[],
  weights: WeightEntry[],
  measurements: MeasurementEntry[],
): PeriodRecap {
  const range = periodRange(kind, date);
  const previous = previousPeriod(range);
  const totals = periodTotals(sessions, range);
  const previousTotals = periodTotals(sessions, previous);
  return {
    range,
    previous,
    totals,
    previousTotals,
    body: bodyChangeWithin(range, weights, measurements),
    load: periodWorkingWeight(sessions, range),
    sessionsChange: percentChange(totals.sessions, previousTotals.sessions),
    minutesChange: percentChange(totals.minutes, previousTotals.minutes),
  };
}

/** The targets a period is measured against, from the athlete's own goals. */
export function periodGoal(kind: PeriodKind, goals: Goals): PeriodGoal {
  return kind === 'year'
    ? { sessions: goals.yearlySessions, minutes: goals.yearlyMinutes }
    : { sessions: goals.monthlySessions, minutes: goals.monthlyMinutes };
}

export interface PeriodPace {
  done: number;
  /** Sessions the goal expects by today, from the days elapsed so far. */
  expected: number;
  ahead: boolean;
}

/**
 * How far through a goal the calendar says the athlete should be. Returns null
 * when there is no target to pace against.
 */
export function periodPace(
  range: PeriodRange,
  done: number,
  target: number,
  date: Date = new Date(),
): PeriodPace | null {
  if (!(target > 0)) return null;
  const start = new Date(`${range.start}T00:00:00`).getTime();
  const end = new Date(`${range.end}T00:00:00`).getTime();
  if (!(end > start)) return null;
  const now = Math.min(Math.max(date.getTime(), start), end);
  const expected = Math.round(target * ((now - start) / (end - start)));
  return { done, expected, ahead: done >= expected };
}

/** Capped at 100 so an overshot goal never draws past the end of its bar. */
export function goalPercent(value: number, target: number): number {
  if (!(target > 0)) return 0;
  return Math.min(100, Math.round((value / target) * 100));
}

function signed(value: number): string {
  return `${value > 0 ? '+' : ''}${value}`;
}

/** Plain text for the clipboard, in the language and weight unit the app is showing. */
export function periodRecapText(recap: PeriodRecap, goal: PeriodGoal, unit: 'kg' | 'lb' = 'kg'): string {
  const lines = [
    `${recap.range.label} · ${t('{sessions} sessions · {minutes} min · {rounds} rounds', {
      sessions: recap.totals.sessions,
      minutes: recap.totals.minutes,
      rounds: recap.totals.rounds,
    })}`,
    t('Session goal: {done} of {target}', {
      done: recap.totals.sessions,
      target: goal.sessions,
    }),
    t('Minute goal: {done} of {target} min', {
      done: recap.totals.minutes,
      target: goal.minutes,
    }),
  ];
  if (recap.body.weightKg !== null) {
    lines.push(
      t('Weight change: {delta} {unit}', {
        delta: signed(weightInUnit(recap.body.weightKg, unit)),
        unit,
      }),
    );
  }
  if (recap.body.waistCm !== null) {
    lines.push(t('Waist change: {delta} cm', { delta: signed(recap.body.waistCm) }));
  }
  if (recap.load.avgKg !== null && recap.load.maxKg !== null) {
    lines.push(
      t('Working weight: {avg} {unit} average · {best} {unit} best', {
        avg: weightInUnit(recap.load.avgKg, unit),
        best: weightInUnit(recap.load.maxKg, unit),
        unit,
      }),
    );
  }
  return lines.join('\n');
}
