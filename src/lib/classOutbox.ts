import type { ClassKind, ClassRsvp } from '../types.ts';

export interface QueuedClassPlan {
  key: string;
  title: string;
  kind: ClassKind;
  startsAt: string;
  location?: string;
  status: ClassRsvp;
  attended: boolean;
  reminderMin?: number;
}

const STORAGE_KEY = 'cornerwork.classOutbox.v1';

export function readClassOutbox(): QueuedClassPlan[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is QueuedClassPlan =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof (item as QueuedClassPlan).key === 'string' &&
            typeof (item as QueuedClassPlan).title === 'string' &&
            typeof (item as QueuedClassPlan).startsAt === 'string' &&
            ['going', 'not-going'].includes((item as QueuedClassPlan).status),
        ),
    );
  } catch {
    return [];
  }
}

function write(items: QueuedClassPlan[]) {
  try {
    if (!items.length) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    /* storage blocked — the answer still lives on the calendar */
  }
}

/** The newest answer for one class wins; the queue never grows duplicates. */
export function enqueueClassPlan(plan: QueuedClassPlan) {
  write([...readClassOutbox().filter((item) => item.key !== plan.key), plan]);
}

export function removeClassPlan(key: string) {
  write(readClassOutbox().filter((item) => item.key !== key));
}

export function hasQueuedClassPlan(key: string): boolean {
  return readClassOutbox().some((item) => item.key === key);
}
