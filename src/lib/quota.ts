/** A daily ceiling on AI calls, so a key never burns through unnoticed. */

export interface AiUsage {
  /** Local day key, YYYY-MM-DD. */
  day: string;
  count: number;
}

export const AI_DAILY_CAP = 20;

export function todayKey(now = new Date()): string {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

/** Usage resets itself when the day changes. */
export function rollUsage(usage: AiUsage | null | undefined, day = todayKey()): AiUsage {
  if (!usage || usage.day !== day || !Number.isFinite(usage.count)) return { day, count: 0 };
  return { day, count: Math.max(0, Math.floor(usage.count)) };
}

export function aiCallsLeft(usage: AiUsage | null | undefined, cap = AI_DAILY_CAP): number {
  return Math.max(0, cap - rollUsage(usage).count);
}

/** Adds one call; the caller checks `aiCallsLeft` first. */
export function consumeAiCall(usage: AiUsage | null | undefined, cap = AI_DAILY_CAP): AiUsage {
  const rolled = rollUsage(usage);
  return { day: rolled.day, count: Math.min(cap, rolled.count + 1) };
}
