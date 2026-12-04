import type { SessionRecord } from '../types.ts';

/** The working weight of the most recent session that recorded one. */
export interface WorkingWeight {
  kg: number;
  at: string;
  title: string;
  rounds: number;
}

function hasWeight(session: SessionRecord): boolean {
  return typeof session.workWeightKg === 'number' && session.workWeightKg > 0;
}

/**
 * The load to offer before the next session: the latest one of the same type,
 * so a strength day does not borrow the bag day's number.
 */
export function lastWorkingWeight(
  sessions: SessionRecord[],
  type?: SessionRecord['type'] | SessionRecord['type'][],
): WorkingWeight | null {
  const types = type === undefined ? null : Array.isArray(type) ? type : [type];
  let best: WorkingWeight | null = null;
  for (const session of sessions) {
    if (!hasWeight(session)) continue;
    if (types && !types.includes(session.type)) continue;
    if (!best || new Date(session.startedAt).getTime() > new Date(best.at).getTime()) {
      best = {
        kg: session.workWeightKg as number,
        at: session.startedAt,
        title: session.title,
        rounds: session.rounds,
      };
    }
  }
  return best;
}

export interface PeriodWorkingWeight {
  /** Sessions inside the period that recorded a working weight. */
  sessions: number;
  avgKg: number | null;
  maxKg: number | null;
}

/** Average and heaviest working weight inside a half-open day range. */
export function periodWorkingWeight(
  sessions: SessionRecord[],
  range: { start: string; end: string },
): PeriodWorkingWeight {
  const values: number[] = [];
  for (const session of sessions) {
    if (!hasWeight(session)) continue;
    const at = new Date(session.startedAt);
    if (Number.isNaN(at.getTime())) continue;
    const key = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
    if (key < range.start || key >= range.end) continue;
    values.push(session.workWeightKg as number);
  }
  if (!values.length) return { sessions: 0, avgKg: null, maxKg: null };
  const total = values.reduce((sum, value) => sum + value, 0);
  return {
    sessions: values.length,
    avgKg: Math.round((total / values.length) * 10) / 10,
    maxKg: Math.max(...values),
  };
}
