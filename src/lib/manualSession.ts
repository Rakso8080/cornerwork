import type { Level, SessionRecord, SessionType } from '../types.ts';
import { clamp, dayKey, uid } from './format.ts';
import { tr } from './i18n.ts';

/** The session types a person can log by hand, in the order the picker shows them. */
export const MANUAL_TYPES: SessionType[] = [
  'boxing',
  'sparring',
  'shadowboxing',
  'combinations',
  'conditioning',
  'strength',
  'recovery',
];

export interface ManualSessionInput {
  type: SessionType;
  /** YYYY-MM-DD, the day it happened. */
  date: string;
  minutes: number;
  rounds: number;
  partner?: string;
  notes?: string;
}

const TITLES: Record<SessionType, string> = {
  boxing: 'Boxing',
  sparring: 'Sparring',
  shadowboxing: 'Shadowboxing',
  combinations: 'Combinations',
  conditioning: 'Conditioning',
  strength: 'Strength',
  recovery: 'Recovery',
};

/**
 * A session done away from the app: pad work at another gym, an open mat, a
 * class the calendar never knew about. It is deliberately a normal
 * SessionRecord, so streaks, XP, the mix and the Circle all treat it like any
 * other session. The clock time is set to midday, because the athlete only
 * knows the day, and a midday start keeps it inside that day in every timezone.
 */
export function manualSessionRecord(input: ManualSessionInput, level: Level): SessionRecord | null {
  const minutes = Math.round(Number(input.minutes));
  if (!Number.isFinite(minutes) || minutes < 1) return null;
  const capped = clamp(minutes, 1, 600);
  const rounds = clamp(Math.round(Number(input.rounds) || 0), 0, 60);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : dayKey();
  const start = new Date(`${date}T12:00:00`);
  if (Number.isNaN(start.getTime())) return null;
  const partner = input.partner?.trim().slice(0, 60) || undefined;
  const notes = input.notes?.trim().slice(0, 500) || undefined;
  const ended = new Date(start.getTime() + capped * 60_000);
  return {
    id: uid('manual'),
    planId: 'manual',
    title: tr(TITLES[input.type]),
    type: input.type,
    startedAt: start.toISOString(),
    endedAt: ended.toISOString(),
    durationSec: capped * 60,
    rounds,
    workSec: 0,
    exercises: partner ? [tr('Sparring · {name}', { name: partner })] : [],
    level,
    notes,
    partner,
    source: 'manual',
  };
}
