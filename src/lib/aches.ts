import type { Ache, AcheArea } from '../types.ts';

export const ACHE_AREAS: AcheArea[] = ['shoulder', 'elbow', 'wrist', 'lower back', 'hip', 'knee', 'ankle'];

/** Muscles that should be spared while an area is flagged. */
const AREA_MUSCLES: Record<AcheArea, string[]> = {
  shoulder: ['shoulder', 'front delt', 'chest', 'pec'],
  elbow: ['triceps', 'biceps', 'grip'],
  wrist: ['grip', 'forearm', 'wrist'],
  'lower back': ['lower back', 'back', 'core', 'glute'],
  hip: ['hip', 'glute', 'hamstring', 'adductor'],
  knee: ['quad', 'knee', 'hamstring', 'calf'],
  ankle: ['ankle', 'calf', 'quad'],
};

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Niggles whose revisit date has not passed. */
export function activeAches(aches: Ache[] | undefined): Ache[] {
  const today = todayKey();
  return (aches ?? []).filter((ache) => ache.until >= today);
}

export function acheAreas(aches: Ache[] | undefined): AcheArea[] {
  return [...new Set(activeAches(aches).map((ache) => ache.area))];
}

/** True when no flagged area touches this exercise's muscles. */
export function exerciseFitsAches(muscles: string[], areas: AcheArea[]): boolean {
  if (!areas.length) return true;
  const stack = muscles.map((muscle) => muscle.toLowerCase());
  return !areas.some((area) =>
    AREA_MUSCLES[area].some((needle) => stack.some((muscle) => muscle.includes(needle))),
  );
}
