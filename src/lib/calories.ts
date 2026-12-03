import type { SessionRecord, SessionType } from '../types.ts';
import { sessionMinutes } from './format.ts';

/**
 * Rough MET values per session type (Compendium of Physical Activities bands):
 * heavy bag and pad work sit near 9.5, shadowboxing lower, strength work lower
 * still because so much of it is standing between sets.
 */
const MET: Record<SessionType, number> = {
  boxing: 9.5,
  shadowboxing: 7,
  combinations: 8,
  conditioning: 8.5,
  strength: 5,
  recovery: 2.5,
  sparring: 10.5,
};

/**
 * Reference body weight for the estimate. The app does not ask for a body
 * weight, so one honest reference value is used everywhere and shown to the
 * user rather than guessed per session.
 */
export const REFERENCE_WEIGHT_KG = 75;

/** kcal ≈ MET × kg × hours. Rounded to whole kcal; never presented as exact. */
export function estimateKcal(
  minutes: number,
  type: SessionType,
  weightKg: number = REFERENCE_WEIGHT_KG,
): number {
  if (!(minutes > 0)) return 0;
  const met = MET[type] ?? 6;
  return Math.round((met * weightKg * minutes) / 60);
}

export function sessionKcal(session: SessionRecord, weightKg: number = REFERENCE_WEIGHT_KG): number {
  return estimateKcal(sessionMinutes(session.durationSec), session.type, weightKg);
}

export function totalKcal(sessions: SessionRecord[], weightKg: number = REFERENCE_WEIGHT_KG): number {
  return sessions.reduce((sum, session) => sum + sessionKcal(session, weightKg), 0);
}
