import type { LoggedSet, SessionRecord } from '../types.ts';

/**
 * Small coaching helpers that only look at what the athlete already logged.
 * Pure on purpose: the Strength screen renders them and the tests pin them.
 */

export const PLATE_STEP = { kg: 2.5, lb: 5 } as const;
export const BAR_WEIGHT = { kg: 20, lb: 45 } as const;
const PLATES: Record<'kg' | 'lb', number[]> = {
  kg: [25, 20, 15, 10, 5, 2.5, 1.25],
  lb: [45, 35, 25, 10, 5, 2.5],
};

export function roundToStep(weight: number, unit: 'kg' | 'lb'): number {
  const step = PLATE_STEP[unit];
  return Math.round(weight / step) * step;
}

export interface LoadSuggestion {
  /** What to put on the bar next time. */
  weight: number;
  unit: 'kg' | 'lb';
  /** What was lifted last time. */
  from: number;
  /** `progress` means every set cleared eight reps, so a step up is earned. */
  reason: 'progress' | 'hold';
}

function loggedFor(sessions: SessionRecord[], exerciseId: string): { sets: LoggedSet[]; at: string } | null {
  const ordered = [...sessions].sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
  for (const session of ordered) {
    const sets = (session.sets ?? []).filter(
      (set) => set.exerciseId === exerciseId && !set.skipped && (set.weight ?? 0) > 0,
    );
    if (sets.length) return { sets, at: session.startedAt };
  }
  return null;
}

/**
 * The next load for a movement: a step up once every set in the last session
 * reached eight reps, otherwise the same weight again. Null until the movement
 * has been logged with a weight at least once.
 */
export function suggestNextLoad(sessions: SessionRecord[], exerciseId: string): LoadSuggestion | null {
  const last = loggedFor(sessions, exerciseId);
  if (!last) return null;
  const unit = last.sets[0].unit;
  const from = Math.max(...last.sets.map((set) => set.weight ?? 0));
  const reps = last.sets.map((set) => set.reps ?? 0);
  const earned = reps.every((value) => value >= 8);
  const weight = earned ? roundToStep(from + PLATE_STEP[unit], unit) : from;
  return { weight, unit, from, reason: earned ? 'progress' : 'hold' };
}

export interface PlateLoad {
  bar: number;
  /** Plates for one side of the bar, heaviest first. */
  perSide: number[];
  /** Weight that cannot be made with the plates available. */
  left: number;
  unit: 'kg' | 'lb';
}

/** What to hang on each side of the bar for a given total. */
export function platesPerSide(total: number, unit: 'kg' | 'lb'): PlateLoad {
  const bar = BAR_WEIGHT[unit];
  const plates = PLATES[unit];
  let left = Math.max(0, total - bar);
  const perSide: number[] = [];
  for (const plate of plates) {
    while (left >= plate * 2 - 0.001) {
      perSide.push(plate);
      left -= plate * 2;
    }
  }
  return { bar, perSide, left: Math.round(left * 100) / 100, unit };
}

/** Three ramp-up sets before the working weight, rounded to real plates. */
export function warmupSets(work: number, unit: 'kg' | 'lb'): number[] {
  const bar = BAR_WEIGHT[unit];
  const sets = [0.4, 0.6, 0.8].map((share) => roundToStep(work * share, unit));
  return [...new Set(sets)].filter((weight) => weight > bar && weight < work);
}

/** Rest after a working set. Heavy compounds get longer than isolation work. */
export function restSecondsFor(exerciseId?: string): number {
  if (!exerciseId) return 90;
  const heavy = ['squat', 'deadlift', 'bench', 'row', 'press', 'clean', 'snatch'];
  return heavy.some((word) => exerciseId.toLowerCase().includes(word)) ? 120 : 75;
}
