import type { SessionRecord, TrainingReminder } from '../types.ts';
import { dayKey } from './format.ts';
import { localeFor } from './i18n.ts';

export const DEFAULT_REMINDER: TrainingReminder = {
  enabled: false,
  days: [0, 2, 4],
  time: '18:00',
};

/** How long after the chosen time the nudge still counts as "now". */
export const REMINDER_WINDOW_MIN = 30;

function isWeekday(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 6;
}

/** A reminder arrives from storage and backup files, so it is validated here. */
export function sanitizeReminder(value: unknown): TrainingReminder {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...DEFAULT_REMINDER };
  const item = value as Partial<TrainingReminder>;
  const days = Array.isArray(item.days) ? [...new Set(item.days.filter(isWeekday))].sort((a, b) => a - b) : [];
  const time = typeof item.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(item.time) ? item.time : DEFAULT_REMINDER.time;
  return {
    enabled: item.enabled === true,
    days: days.length ? days : [...DEFAULT_REMINDER.days],
    time,
  };
}

function minutesOfDay(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

/**
 * True inside the reminder window on a chosen day. The window matters: the app
 * only checks every half-minute while it is open, and a phone that was asleep
 * through the exact minute should still get the nudge when it wakes.
 */
export function reminderDue(reminder: TrainingReminder, now: Date = new Date()): boolean {
  if (!reminder.enabled) return false;
  const weekday = (now.getDay() + 6) % 7;
  if (!reminder.days.includes(weekday)) return false;
  const start = minutesOfDay(reminder.time);
  const current = now.getHours() * 60 + now.getMinutes();
  return current >= start && current < start + REMINDER_WINDOW_MIN;
}

/**
 * The whole decision the app makes before showing a nudge: on a chosen day,
 * inside the reminder window, and not already trained that day. Kept here so
 * the same path can be tested without a browser clock.
 */
export function shouldRemind(
  reminder: TrainingReminder,
  sessions: Pick<SessionRecord, 'startedAt'>[],
  now: Date = new Date(),
): boolean {
  if (!reminderDue(reminder, now)) return false;
  const today = dayKey(now);
  return !sessions.some((session) => dayKey(session.startedAt) === today);
}

/** Monday-first short weekday labels in the app's language. */
export function reminderDayLabels(): { index: number; label: string }[] {
  const monday = new Date(2024, 0, 1); // A Monday, so index 0 is Monday.
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    return { index, label: date.toLocaleDateString(localeFor(), { weekday: 'short' }) };
  });
}
