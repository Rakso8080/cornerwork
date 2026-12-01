const KEY = 'cornerwork.muteSnooze.v1';

/** How long a snooze lasts. */
export const SNOOZE_HOURS = 8;

type Snoozes = Record<string, string>;

function read(): Snoozes {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Snoozes) : {};
  } catch {
    return {};
  }
}

function write(next: Snoozes): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage blocked — the snooze just does not survive a reload */
  }
}

/** Every recorded snooze, including ones that have run out but are still muted on the server. */
export function readMuteSnoozes(): Snoozes {
  return read();
}

export function muteSnoozeUntil(id: string): string | null {
  const until = read()[id];
  if (!until) return null;
  if (new Date(until).getTime() <= Date.now()) {
    clearMuteSnooze(id);
    return null;
  }
  return until;
}

export function isMuteSnoozed(id: string): boolean {
  return Boolean(muteSnoozeUntil(id));
}

/** True once a snooze has run out; the caller lifts the server mute and then clears it. */
export function expiredMuteSnoozed(id: string): boolean {
  const until = read()[id];
  if (!until) return false;
  return new Date(until).getTime() <= Date.now();
}

export function snoozeMute(id: string, hours = SNOOZE_HOURS): string {
  const until = new Date(Date.now() + hours * 3600 * 1000).toISOString();
  write({ ...read(), [id]: until });
  return until;
}

export function clearMuteSnooze(id: string): void {
  const next = read();
  if (!(id in next)) return;
  delete next[id];
  write(next);
}
