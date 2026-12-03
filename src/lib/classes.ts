import { localeFor, t, tr } from './i18n.ts';
import type { CalendarEvent, CalendarEventType, ClassKind, FriendClassPlan, Level, SessionRecord } from '../types.ts';
import { addDays, dayKey, startOfWeek, uid, xpFor } from './format.ts';

export const EVENT_TYPE_LABEL: Record<CalendarEventType, string> = {
  boxing: 'Boxing',
  gym: 'Gym',
  class: 'Boxing class',
  cardio: 'Cardio',
  other: 'Other',
};

export const EVENT_TYPE_OPTIONS: { value: CalendarEventType; label: string; hint: string }[] = [
  { value: 'class', label: 'Boxing class', hint: 'Coach-led session' },
  { value: 'gym', label: 'Gym session', hint: 'Strength or conditioning at the gym' },
  { value: 'boxing', label: 'Boxing', hint: 'Bag, pads or sparring' },
  { value: 'cardio', label: 'Run / cardio', hint: 'Roadwork or intervals' },
  { value: 'other', label: 'Other', hint: 'Anything else' },
];

export function calendarEventTitle(event: Pick<CalendarEvent, 'title' | 'type'>): string {
  return event.title || tr(EVENT_TYPE_LABEL[event.type]);
}

/** Classes and gym sessions are the calendar entries you book and attend. */
export function isClassEvent(event: Pick<CalendarEvent, 'type'>): boolean {
  return event.type === 'class' || event.type === 'gym';
}

export function classKindOf(event: Pick<CalendarEvent, 'type'>): ClassKind {
  return event.type === 'gym' ? 'gym' : 'class';
}

export function eventStartsAt(event: Pick<CalendarEvent, 'date' | 'start'>): Date | null {
  if (!event.date) return null;
  const date = new Date(`${event.date}T${event.start || '00:00'}:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function classMinutes(event: Pick<CalendarEvent, 'duration'>): number {
  const minutes = Math.round(event.duration ?? 0);
  if (!minutes) return 60;
  return Math.max(5, Math.min(300, minutes));
}

/** Showing up earns the same duration-aware XP as a logged session. */
export function xpForClass(minutes: number): number {
  return xpFor(Math.max(5, Math.min(300, minutes)), 0, 1);
}

export function classTimeLabel(start?: string): string {
  if (!start) return t('All day');
  const [h, m] = start.split(':').map(Number);
  if (Number.isNaN(h)) return start;
  const suffix = h >= 12 ? 'pm' : 'am';
  const hour = h % 12 || 12;
  return `${hour}:${String(m || 0).padStart(2, '0')}${suffix}`;
}

function startOfDay(date: Date): number {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy.getTime();
}

export function classWhenLabel(event: CalendarEvent, now: Date = new Date()): string {
  const time = classTimeLabel(event.start);
  const start = eventStartsAt(event);
  if (!start) return time;
  const diff = Math.round((startOfDay(start) - startOfDay(now)) / 86400000);
  if (diff === 0) return t('{when} · {time}', { when: t('Today'), time });
  if (diff === 1) return t('{when} · {time}', { when: t('Tomorrow'), time });
  if (diff === -1) return t('{when} · {time}', { when: t('Yesterday'), time });
  return `${start.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · ${time}`;
}

export function countdownLabel(ms: number): string {
  if (ms <= 0) return t('Starting now');
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return t('In {n} min', { n: Math.max(1, minutes) });
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 24) return rest ? t('In {h}h {m}m', { h: hours, m: rest }) : t('In {h}h', { h: hours });
  const days = Math.round(hours / 24);
  return days === 1 ? t('Tomorrow') : t('In {n} days', { n: days });
}

/** The next class or gym session you have not said no to. */
export function nextClassEvent(events: CalendarEvent[], now: Date = new Date()): CalendarEvent | null {
  const upcoming = events
    .filter((event) => isClassEvent(event) && !event.attendedAt && event.rsvp !== 'not-going')
    .map((event) => ({ event, start: eventStartsAt(event) }))
    .filter((entry): entry is { event: CalendarEvent; start: Date } => entry.start !== null && entry.start.getTime() >= now.getTime())
    .sort((a, b) => a.start.getTime() - b.start.getTime());
  return upcoming[0]?.event ?? null;
}

/** A class whose reminder window is open right now and that has not been checked in. */
export function dueClassReminder(events: CalendarEvent[], now: Date = new Date()): CalendarEvent | null {
  for (const event of events) {
    if (!isClassEvent(event) || !event.reminderMin || event.attendedAt || event.rsvp === 'not-going') continue;
    const start = eventStartsAt(event);
    if (!start) continue;
    const remindAt = start.getTime() - event.reminderMin * 60000;
    if (now.getTime() >= remindAt && now.getTime() < start.getTime()) return event;
  }
  return null;
}

export interface TrainingStatus {
  eventId: string;
  label: string;
  place: string;
  kind: ClassKind;
  /** ISO timestamp for when the class or gym session ends. */
  endsAt: string;
}

/**
 * The label a friend reads. A booked class keeps its name, because that is the
 * class they could join; a free-form entry only shares its type, so a private
 * note like a physio address never leaves the device.
 */
export function isBookedClass(event: CalendarEvent): boolean {
  return Boolean(event.coach?.trim() || event.scheduleId);
}

/**
 * What a friend reads. Only a booked class shares its name and place; a hand-typed
 * entry shares its type, so a private note like an address never leaves the device.
 */
export function presenceLabelFor(event: CalendarEvent): string {
  const title = event.title.trim();
  if (event.type === 'class' && isBookedClass(event) && title) return title.slice(0, 60);
  return t(event.type === 'gym' ? 'Gym session' : 'Boxing class');
}

/**
 * What the athlete is doing right now, taken from a shared class or gym entry
 * that is inside its own time window. All-day notes, private entries and
 * sessions the athlete said no to never become a status.
 */
export function currentTrainingStatus(
  events: CalendarEvent[],
  now: Date = new Date(),
): TrainingStatus | null {
  const time = now.getTime();
  let best: { event: CalendarEvent; start: number; end: number } | null = null;
  for (const event of events) {
    if (!isClassEvent(event) || event.shared === false || event.rsvp === 'not-going') continue;
    if (!event.start) continue;
    const start = eventStartsAt(event);
    if (!start) continue;
    const startMs = start.getTime();
    const end = startMs + classMinutes(event) * 60000;
    if (time < startMs || time >= end) continue;
    // Two overlapping entries: the one that started first is the one you are in.
    if (!best || startMs < best.start) best = { event, start: startMs, end };
  }
  if (!best) return null;
  return {
    eventId: best.event.id,
    label: presenceLabelFor(best.event),
    // An unbooked entry's location is private too; friends only need the type.
    place: isBookedClass(best.event) ? best.event.location?.trim() ?? '' : '',
    kind: classKindOf(best.event),
    endsAt: new Date(best.end).toISOString(),
  };
}

export function classReminderBody(event: CalendarEvent): string {
  const time = classTimeLabel(event.start);
  const place = event.location?.trim();
  const coach = event.coach?.trim();
  return [time, place, coach ? `with ${coach}` : ''].filter(Boolean).join(' · ');
}

/** Friends who said they are going to the same session (within 20 minutes). */
export function friendsAt(event: CalendarEvent, friends: FriendClassPlan[]): FriendClassPlan[] {
  const start = eventStartsAt(event);
  if (!start) return [];
  const kind = classKindOf(event);
  return friends.filter((friend) => {
    if (friend.kind !== kind || friend.status !== 'going') return false;
    const theirs = new Date(friend.startsAt).getTime();
    if (Number.isNaN(theirs)) return false;
    return Math.abs(theirs - start.getTime()) <= 20 * 60000;
  });
}

export function sharesWithFriends(event: Pick<CalendarEvent, 'shared'>): boolean {
  return event.shared !== false;
}

/**
 * A class you already trained through, found by overlapping the logged session
 * with the class window. Ten minutes of overlap is the floor, so walking past a
 * class does not count; the longest overlap wins when two things run at once.
 */
export function overlappingClass(
  session: Pick<SessionRecord, 'startedAt' | 'endedAt' | 'durationSec'>,
  events: CalendarEvent[],
  minOverlapMin = 10,
): CalendarEvent | null {
  const start = new Date(session.startedAt).getTime();
  if (Number.isNaN(start)) return null;
  const ended = new Date(session.endedAt).getTime();
  const end = Number.isNaN(ended) ? start + Math.max(1, session.durationSec) * 1000 : ended;
  if (end <= start) return null;
  let best: { event: CalendarEvent; overlap: number } | null = null;
  for (const event of events) {
    if (!isClassEvent(event) || event.attendedAt || event.rsvp === 'not-going') continue;
    const classStart = eventStartsAt(event);
    if (!classStart) continue;
    const classEnd = classStart.getTime() + classMinutes(event) * 60000;
    const overlap = Math.min(end, classEnd) - Math.max(start, classStart.getTime());
    if (overlap < minOverlapMin * 60000) continue;
    if (!best || overlap > best.overlap) best = { event, overlap };
  }
  return best?.event ?? null;
}

/** How an attended class reads when it has no XP of its own (auto-linked session). */
export function attendanceLabel(event: CalendarEvent): string {
  if (!event.attendedAt) return '';
  return event.xpEarned ? `Attended · +${event.xpEarned} XP` : 'Attended · from your session';
}

/**
 * The first class you probably went to but never checked in. Only recent ones
 * are prompted, so an old calendar does not nag.
 */
export function pendingClassCheckin(
  events: CalendarEvent[],
  now: Date = new Date(),
  withinHours = 36,
): CalendarEvent | null {
  const oldest = now.getTime() - withinHours * 3600 * 1000;
  const candidates = events
    .filter((event) => isClassEvent(event) && !event.attendedAt && !event.checkinDismissed && event.rsvp !== 'not-going')
    .map((event) => ({ event, start: eventStartsAt(event) }))
    .filter(
      (entry): entry is { event: CalendarEvent; start: Date } =>
        entry.start !== null && entry.start.getTime() <= now.getTime() && entry.start.getTime() >= oldest,
    )
    .sort((a, b) => b.start.getTime() - a.start.getTime());
  return candidates[0]?.event ?? null;
}

export interface AttendanceInsight {
  attended: number;
  last30: number;
  minutes: number;
  upcoming: number;
  /** Share of past "I'm going" answers that were checked in, 0–100. */
  showRate: number | null;
  topPlace?: string;
  topCoach?: string;
  /** Consecutive weeks ending this week (or last week) with at least one class. */
  streakWeeks: number;
}

export function attendanceInsight(events: CalendarEvent[], now: Date = new Date()): AttendanceInsight {
  const classes = events.filter(isClassEvent);
  const done = classes.filter((event) => {
    if (!event.attendedAt) return false;
    const start = eventStartsAt(event);
    return Boolean(start && start.getTime() <= now.getTime());
  });
  const answered = classes.filter((event) => {
    if (event.rsvp !== 'going') return false;
    const start = eventStartsAt(event);
    return Boolean(start && start.getTime() <= now.getTime());
  });
  const shownForAnswer = answered.filter((event) => event.attendedAt).length;
  const monthAgo = now.getTime() - 30 * 86400000;
  const weeks = new Set(
    done.map((event) => dayKey(startOfWeek(new Date(`${event.date}T12:00:00`)))),
  );
  let cursor = startOfWeek(now);
  if (!weeks.has(dayKey(cursor))) cursor = addDays(cursor, -7);
  let streakWeeks = 0;
  while (weeks.has(dayKey(cursor))) {
    streakWeeks += 1;
    cursor = addDays(cursor, -7);
  }
  const top = (values: (string | undefined)[]): string | undefined => {
    const counts = new Map<string, number>();
    for (const value of values) {
      const key = value?.trim();
      if (!key) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
  };
  return {
    attended: done.length,
    last30: done.filter((event) => (eventStartsAt(event)?.getTime() ?? 0) >= monthAgo).length,
    minutes: done.reduce((total, event) => total + classMinutes(event), 0),
    upcoming: classes.filter((event) => {
      const start = eventStartsAt(event);
      return Boolean(start && start.getTime() > now.getTime()) && event.rsvp === 'going';
    }).length,
    showRate: answered.length ? Math.round((shownForAnswer / answered.length) * 100) : null,
    topPlace: top(done.map((event) => event.location)),
    topCoach: top(done.map((event) => event.coach)),
    streakWeeks,
  };
}

/**
 * Attending a class is a session like any other: it keeps the streak, counts in
 * Progress and earns XP through the normal stats. The calendar entry keeps the
 * link so the check-in stays tied to the class you booked.
 */
export function classSessionRecord(event: CalendarEvent, level: Level): SessionRecord {
  const start = eventStartsAt(event) ?? new Date();
  const minutes = classMinutes(event);
  const ended = new Date(start.getTime() + minutes * 60000);
  const coach = event.coach?.trim();
  return {
    id: uid('class'),
    planId: `class:${event.id}`,
    title: event.title,
    type: event.type === 'gym' ? 'strength' : 'boxing',
    startedAt: start.toISOString(),
    endedAt: ended.toISOString(),
    durationSec: minutes * 60,
    rounds: 0,
    workSec: minutes * 60,
    exercises: [coach ? `${event.title} with ${coach}` : event.title],
    level,
    focus: event.type === 'gym' ? 'Gym session' : 'Boxing class',
    notes: event.location?.trim() ? `Attended at ${event.location.trim()}.` : 'Attended class.',
    source: 'custom',
  };
}
