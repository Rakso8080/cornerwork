import type { SessionPlan, SessionRecord, SessionType } from '../types.ts';

/** Session types whose shape can be rebuilt from the record alone. */
const REPEATABLE: SessionType[] = [
  'boxing',
  'shadowboxing',
  'combinations',
  'conditioning',
  'sparring',
  'recovery',
];

/**
 * Rebuilds a timing plan from a finished session: same rounds and work time,
 * same rest, no cues. Strength plans cannot be rebuilt because the exercise
 * order lives in the plan, not the record, so they return null.
 */
export function repeatPlan(record: SessionRecord): SessionPlan | null {
  if (!REPEATABLE.includes(record.type)) return null;
  const rounds = Math.max(0, Math.floor(record.rounds));
  if (rounds < 1) return null;
  const workSec = Math.max(15, Math.round(record.workSec || 180));
  const restSec = record.type === 'conditioning' ? 30 : 60;
  const blocks: SessionPlan['blocks'] = [{ kind: 'prepare', seconds: 8, label: 'Get ready' }];
  for (let round = 1; round <= rounds; round += 1) {
    blocks.push({
      kind: 'work',
      seconds: workSec,
      label: `Round ${round}`,
      round,
      totalRounds: rounds,
    });
    if (round < rounds) blocks.push({ kind: 'rest', seconds: restSec, label: 'Rest' });
  }
  return {
    id: `repeat-${record.id}`,
    title: record.title,
    type: record.type,
    level: record.level,
    focus: record.focus ?? 'Repeat',
    rounds,
    workSec,
    restSec,
    blocks,
    summary: `${rounds} × ${workSec}s rounds with ${restSec}s rest.`,
  };
}

/** The newest finished session that can be repeated, or null. */
export function lastRepeatable(sessions: SessionRecord[]): SessionRecord | null {
  let best: SessionRecord | null = null;
  for (const session of sessions) {
    if (!repeatPlan(session)) continue;
    if (!best || new Date(session.startedAt).getTime() > new Date(best.startedAt).getTime()) {
      best = session;
    }
  }
  return best;
}
