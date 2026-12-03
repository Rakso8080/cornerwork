import type { CalendarEvent, GymPresence } from '../types.ts';
import { currentTrainingStatus, type TrainingStatus } from './classes.ts';

export interface FriendTrainingNow {
  entry: GymPresence;
  friend: { id: string; name: string; avatar?: string };
}

/**
 * Friends whose published status has not run out yet, capped for the Home row.
 * Kept pure so the expired, stranger and ordering rules are testable.
 */
export function friendsTrainingNow(
  friends: { id: string; name: string; avatar?: string }[],
  presence: GymPresence[],
  now: Date = new Date(),
  limit = 4,
): FriendTrainingNow[] {
  const byId = new Map(friends.map((friend) => [friend.id, friend]));
  const rows: FriendTrainingNow[] = [];
  for (const entry of presence) {
    const friend = byId.get(entry.userId);
    if (!friend) continue;
    if (!(new Date(entry.until).getTime() > now.getTime())) continue;
    rows.push({ entry, friend });
  }
  rows.sort((a, b) => new Date(a.entry.until).getTime() - new Date(b.entry.until).getTime());
  return rows.slice(0, Math.max(0, limit));
}

/** What the Circle card says about the calendar-derived status. */
export interface PresenceShare {
  state: 'idle' | 'pending' | 'shared' | 'failed';
  /** Only set when the publish failed; the UI shows it once and offers a retry. */
  message?: string;
}

export type PresenceSyncAction =
  | { type: 'none' }
  | { type: 'clear' }
  | { type: 'publish'; status: TrainingStatus; minutes: number; key: string };

export interface PresenceSyncInput {
  calendar: CalendarEvent[];
  mine: GymPresence | null;
  /** The key of the row this session already published, so a rerender is quiet. */
  publishedKey: string | null;
  now: Date;
}

export function presenceKey(status: TrainingStatus): string {
  return `${status.eventId}|${status.endsAt}|${status.label}|${status.place}`;
}

/**
 * What the auto sync should do right now. Kept pure so the rules that are easy
 * to get wrong — a manual check-in wins, only calendar rows are cleared, an
 * expired manual row no longer blocks — can be tested with a fixed clock.
 */
export interface PublishAttempt {
  state: PresenceShare;
  key: string | null;
}

/**
 * Sends one status to the Circle. Split out of the effect so a failing publish,
 * the retry and the recovery can be exercised without a server.
 */
export async function publishPresenceStatus(
  action: Extract<PresenceSyncAction, { type: 'publish' }>,
  publish: (status: TrainingStatus, minutes: number) => Promise<{ error: string | null }>,
  explain: (raw: string) => string,
): Promise<PublishAttempt> {
  const { error } = await publish(action.status, action.minutes);
  if (error) return { state: { state: 'failed', message: explain(error) }, key: null };
  return { state: { state: 'shared' }, key: action.key };
}

export function presenceSyncAction({ calendar, mine, publishedKey, now }: PresenceSyncInput): PresenceSyncAction {
  const current = currentTrainingStatus(calendar, now);
  if (!current) {
    return mine?.source === 'calendar' ? { type: 'clear' } : { type: 'none' };
  }
  // Someone checked in by hand, on this phone or another one: leave it alone.
  const manualUntil = mine?.source === 'manual' ? new Date(mine.until).getTime() : 0;
  if (Number.isFinite(manualUntil) && manualUntil > now.getTime()) return { type: 'none' };
  const key = presenceKey(current);
  if (publishedKey === key) return { type: 'none' };
  const minutes = Math.max(5, Math.ceil((new Date(current.endsAt).getTime() - now.getTime()) / 60000));
  return { type: 'publish', status: current, minutes, key };
}
