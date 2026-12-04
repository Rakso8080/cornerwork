import type { LoggedSet } from '../types.ts';

export const RESUME_KEY = 'cornerwork.session.v1';
export const RESUME_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export interface ResumeSnapshot {
  planId: string;
  index: number;
  remainingMs: number;
  elapsedMs: number;
  loggedSets: [number, LoggedSet][];
  /** The load chosen on the start screen, so a reload keeps it. */
  workWeightKg?: number;
  savedAt: string;
}

/**
 * Validates a stored snapshot: same plan, recent enough, and with something
 * worth resuming. Returns null for anything unusable.
 */
export function parseResumeSnapshot(
  raw: string | null,
  planId: string,
  now = Date.now(),
  maxAgeMs = RESUME_MAX_AGE_MS,
): ResumeSnapshot | null {
  if (!raw) return null;
  try {
    const snapshot = JSON.parse(raw) as Partial<ResumeSnapshot>;
    if (!snapshot || snapshot.planId !== planId) return null;
    const savedAt = new Date(String(snapshot.savedAt ?? '')).getTime();
    if (!Number.isFinite(savedAt) || now - savedAt > maxAgeMs) return null;
    const index = Number.isFinite(snapshot.index) ? Math.max(0, Math.floor(Number(snapshot.index))) : 0;
    const remainingMs = Number.isFinite(snapshot.remainingMs) ? Math.max(0, Number(snapshot.remainingMs)) : 0;
    const elapsedMs = Number.isFinite(snapshot.elapsedMs) ? Math.max(0, Number(snapshot.elapsedMs)) : 0;
    const loggedSets = Array.isArray(snapshot.loggedSets) ? snapshot.loggedSets : [];
    if (!elapsedMs && !index && !loggedSets.length) return null;
    const workWeightKg = Number(snapshot.workWeightKg);
    return {
      planId,
      index,
      remainingMs,
      elapsedMs,
      loggedSets,
      ...(Number.isFinite(workWeightKg) && workWeightKg > 0 ? { workWeightKg } : {}),
      savedAt: new Date(savedAt).toISOString(),
    };
  } catch {
    return null;
  }
}

export function readResume(planId: string): ResumeSnapshot | null {
  try {
    return parseResumeSnapshot(localStorage.getItem(RESUME_KEY), planId);
  } catch {
    return null;
  }
}

export function writeResume(snapshot: ResumeSnapshot) {
  try {
    localStorage.setItem(RESUME_KEY, JSON.stringify(snapshot));
  } catch {
    /* resume is best effort */
  }
}

export function clearResume() {
  try {
    localStorage.removeItem(RESUME_KEY);
  } catch {
    /* ignore */
  }
}
