import type { CalendarEvent, CalendarEventType, ClassKind, FriendClassPlan, Level, SessionRecord } from '../types';
import { uid } from './format.ts';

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
  return event.title || EVENT_TYPE_LABEL[event.type];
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

/** Showing up earns the same shape of XP as a logged session: minutes × 1.5 + 20. */
export function xpForClass(minutes: number): number {
  return Math.round(Math.max(5, Math.min(300, minutes)) * 1.5) + 20;
}

export function classTimeLabel(start?: string): string {
  if (!start) return 'All day';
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
  if (diff === 0) return `Today · ${time}`;
  if (diff === 1) return `Tomorrow · ${time}`;
  if (diff === -1) return `Yesterday · ${time}`;
  return `${start.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · ${time}`;
}

export function countdownLabel(ms: number): string {
  if (ms <= 0) return 'Starting now';
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `In ${Math.max(1, minutes)} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 24) return rest ? `In ${hours} h ${rest} min` : `In ${hours} h`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'Tomorrow' : `In ${days} days`;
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
