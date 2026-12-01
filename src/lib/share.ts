import type { AppState, CustomWorkout, RivalSnapshot } from '../types.ts';
import { computeStats } from './stats.ts';
import { workoutFromPayload } from './custom.ts';

/**
 * Rival cards travel as a compact base64url string, either pasted straight in
 * or carried in a link. Only aggregate totals are encoded — never session
 * history, notes or check-ins. Decoding is treated as untrusted input.
 */

const PREFIX = 'CW1.';

export function snapshotForState(state: AppState): RivalSnapshot {
  const stats = computeStats(state);
  return {
    name: (state.profile.name || 'Athlete').slice(0, 24),
    gym: state.athlete.gym?.slice(0, 40) || undefined,
    level: stats.level.index,
    levelName: stats.level.name,
    xp: stats.xp,
    streak: stats.streak,
    longestStreak: stats.longestStreak,
    sessions: stats.count,
    totalMinutes: Math.round(stats.totalMinutes),
    totalRounds: Math.round(stats.totalRounds),
    weekMinutes: Math.round(stats.weekMinutes),
    weekDays: stats.weekDays,
    last30: stats.last30.map((d) => Math.round(d.minutes)),
    at: new Date().toISOString(),
  };
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(code: string): string {
  const normalised = code.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalised + '='.repeat((4 - (normalised.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** Compact wire format: positional array keeps links short enough to text. */
export function encodeSnapshot(snapshot: RivalSnapshot): string {
  const compact = [
    1,
    snapshot.name,
    snapshot.gym ?? '',
    snapshot.level,
    snapshot.levelName,
    snapshot.xp,
    snapshot.streak,
    snapshot.longestStreak,
    snapshot.sessions,
    snapshot.totalMinutes,
    snapshot.totalRounds,
    snapshot.weekMinutes,
    snapshot.weekDays,
    snapshot.last30,
    snapshot.at,
  ];
  return PREFIX + toBase64Url(JSON.stringify(compact));
}

function num(value: unknown, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(max, Math.round(n));
}

function str(value: unknown, max: number): string {
  return typeof value === 'string' ? value.replace(/[<>\n\r]/g, '').trim().slice(0, max) : '';
}

/** Accepts a bare code, a full link, or anything with the code inside it. */
export function decodeSnapshot(input: string): RivalSnapshot | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/CW1\.[A-Za-z0-9_-]+/);
  if (!match) return null;
  try {
    const raw = JSON.parse(fromBase64Url(match[0].slice(PREFIX.length))) as unknown;
    if (!Array.isArray(raw) || raw[0] !== 1) return null;
    const last30 = Array.isArray(raw[13]) ? raw[13].slice(-30) : [];
    const name = str(raw[1], 24);
    if (!name) return null;
    return {
      name,
      gym: str(raw[2], 40) || undefined,
      level: Math.max(1, num(raw[3], 99)),
      levelName: str(raw[4], 24) || 'Athlete',
      xp: num(raw[5], 999999),
      streak: num(raw[6], 3650),
      longestStreak: num(raw[7], 3650),
      sessions: num(raw[8], 100000),
      totalMinutes: num(raw[9], 10000000),
      totalRounds: num(raw[10], 1000000),
      weekMinutes: num(raw[11], 100000),
      weekDays: num(raw[12], 7),
      last30: Array.from({ length: 30 }, (_, i) => num(last30[i], 1440)),
      at: typeof raw[14] === 'string' ? raw[14].slice(0, 40) : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function shareLink(snapshot: RivalSnapshot): string {
  // Keep the hosting path (GitHub Pages serves a project at /repo/), but drop
  // index.html so the hash route is appended to the directory itself.
  let path = window.location.pathname.replace(/index\.html?$/i, '');
  if (!path.endsWith('/')) path += '/';
  const base = `${window.location.origin}${path}`;
  return `${base}#/circle/${encodeSnapshot(snapshot)}`;
}

const WORKOUT_PREFIX = 'CW2.';

/** Compact, account-free workout link payload. */
export function encodeWorkout(workout: CustomWorkout): string {
  const compact = [
    1,
    workout.name,
    workout.note,
    workout.blocks.map((block) => [
      block.label,
      block.seconds,
      block.rounds ?? 1,
      block.restSec ?? 0,
      block.reps,
      block.exerciseId,
    ]),
  ];
  return WORKOUT_PREFIX + toBase64Url(JSON.stringify(compact));
}

/** Accepts a bare code, a full link, or a scanned QR value. */
export function decodeWorkout(input: string): CustomWorkout | null {
  const match = input.trim().match(/CW2\.[A-Za-z0-9_-]+/);
  if (!match) return null;
  try {
    const raw = JSON.parse(fromBase64Url(match[0].slice(WORKOUT_PREFIX.length))) as unknown;
    if (!Array.isArray(raw) || raw[0] !== 1 || !Array.isArray(raw[3])) return null;
    const blocks = raw[3].map((block) => {
      if (!Array.isArray(block)) return null;
      return {
        label: block[0],
        seconds: block[1],
        rounds: block[2],
        restSec: block[3],
        reps: block[4],
        exerciseId: block[5],
      };
    });
    return workoutFromPayload({ name: raw[1], note: raw[2], blocks: blocks.filter(Boolean) });
  } catch {
    return null;
  }
}

export function workoutLink(workout: CustomWorkout): string {
  let path = window.location.pathname.replace(/index\.html?$/i, '');
  if (!path.endsWith('/')) path += '/';
  const base = `${window.location.origin}${path}`;
  return `${base}#/custom/${encodeWorkout(workout)}`;
}

export type CompareMetric = 'weekMinutes' | 'streak' | 'sessions' | 'totalMinutes' | 'totalRounds' | 'level';

export interface CompareRow {
  key: CompareMetric;
  label: string;
  mine: number;
  theirs: number;
  unit: string;
  better: 'higher';
}

export function compareRows(mine: RivalSnapshot, theirs: RivalSnapshot): CompareRow[] {
  return [
    { key: 'weekMinutes', label: 'Minutes this week', mine: mine.weekMinutes, theirs: theirs.weekMinutes, unit: 'm', better: 'higher' },
    { key: 'streak', label: 'Current streak', mine: mine.streak, theirs: theirs.streak, unit: 'days', better: 'higher' },
    { key: 'sessions', label: 'Sessions logged', mine: mine.sessions, theirs: theirs.sessions, unit: '', better: 'higher' },
    { key: 'totalRounds', label: 'Boxing rounds', mine: mine.totalRounds, theirs: theirs.totalRounds, unit: '', better: 'higher' },
    { key: 'totalMinutes', label: 'Total training time', mine: mine.totalMinutes, theirs: theirs.totalMinutes, unit: 'm', better: 'higher' },
    { key: 'level', label: 'Level', mine: mine.level, theirs: theirs.level, unit: '', better: 'higher' },
  ];
}
