/**
 * Local "have they seen this?" flags. Kept out of the training state on purpose:
 * re-reading a tutorial is not a change to your training record.
 */
const KEY = 'cornerwork.learned.v1';

function read(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function hasSeen(id: string): boolean {
  return Boolean(read()[id]);
}

export function markSeen(id: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), [id]: true }));
  } catch {
    /* a blocked storage does not block training */
  }
}
