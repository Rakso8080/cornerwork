import type { CalendarEvent, ClassSchedule } from '../types.ts';
import { addDays, dayKey, uid } from './format.ts';

export const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** How far ahead a weekly habit is written into the calendar. */
export const SCHEDULE_HORIZON_DAYS = 56;
/** Past occurrences are kept this long so check-ins remain reachable. */
export const SCHEDULE_PAST_DAYS = 14;

/** Monday = 1 … Sunday = 7, matching the plan's weekday labels. */
export function weekdayOf(date: Date): number {
  return ((date.getDay() + 6) % 7) + 1;
}

export function dateFromKey(key: string): Date {
  return new Date(`${key}T12:00:00`);
}

export function timeFromIso(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** Every date in the window whose weekday the schedule covers. */
export function scheduleDates(schedule: ClassSchedule, from: Date, days: number): string[] {
  if (schedule.paused) return [];
  const weekdays = schedule.weekdays.filter((day) => day >= 1 && day <= 7);
  if (!weekdays.length) return [];
  const start = new Date(from);
  start.setHours(0, 0, 0, 0);
  const dates: string[] = [];
  for (let offset = 0; offset < days; offset += 1) {
    const date = addDays(start, offset);
    const key = dayKey(date);
    // An end date keeps a course or a term from repeating forever.
    if (schedule.endsOn && key > schedule.endsOn) continue;
    if (weekdays.includes(weekdayOf(date))) dates.push(key);
  }
  return dates;
}

export function eventFromSchedule(schedule: ClassSchedule, date: string): CalendarEvent {
  return {
    id: uid('event'),
    scheduleId: schedule.id,
    date,
    title: schedule.title,
    type: schedule.type,
    start: schedule.start,
    duration: schedule.duration,
    location: schedule.location,
    coach: schedule.coach,
    note: schedule.note,
    reminderMin: schedule.reminderMin,
    shared: schedule.shared,
  };
}

/**
 * Fills the calendar from the weekly habits without touching anything the
 * athlete created by hand or checked into. Returns the same array when there is
 * nothing new, so callers can skip a state write.
 */
export function mergeScheduleCalendar(
  schedules: ClassSchedule[],
  calendar: CalendarEvent[],
  now: Date = new Date(),
): CalendarEvent[] {
  if (!schedules.length) return calendar;
  const existing = new Map<string, Set<string>>();
  for (const event of calendar) {
    if (!event.scheduleId) continue;
    const dates = existing.get(event.scheduleId) ?? new Set<string>();
    dates.add(event.date);
    existing.set(event.scheduleId, dates);
  }
  const from = addDays(now, -SCHEDULE_PAST_DAYS);
  const additions: CalendarEvent[] = [];
  for (const schedule of schedules) {
    const skipped = new Set(schedule.skipped ?? []);
    const dates = existing.get(schedule.id) ?? new Set<string>();
    for (const date of scheduleDates(schedule, from, SCHEDULE_HORIZON_DAYS)) {
      if (dates.has(date) || skipped.has(date)) continue;
      additions.push(eventFromSchedule(schedule, date));
    }
  }
  if (!additions.length) return calendar;
  return [...calendar, ...additions].sort((a, b) =>
    `${a.date} ${a.start ?? '00:00'}`.localeCompare(`${b.date} ${b.start ?? '00:00'}`),
  );
}

export function scheduleDayLabel(schedule: ClassSchedule): string {
  const days = [...schedule.weekdays].sort((a, b) => a - b);
  if (!days.length) return 'No days yet';
  return days.map((day) => WEEKDAY_NAMES[day - 1]).join(' · ');
}

export function scheduleSummary(schedule: ClassSchedule): string {
  const time = schedule.start || 'All day';
  return [scheduleDayLabel(schedule), time, schedule.location].filter(Boolean).join(' · ');
}

export interface SkipHint {
  skipped: number;
  total: number;
}

/**
 * Notices when a habit is more skipped than kept, so the app can suggest fewer
 * days or a pause instead of quietly filling a calendar nobody follows.
 * Looks only at the last `weeks` weeks, and stays quiet for new habits.
 */
export function skipAdvice(schedule: ClassSchedule, now: Date = new Date(), weeks = 4): SkipHint | null {
  const skipped = new Set(schedule.skipped ?? []);
  if (!skipped.size) return null;
  const today = dayKey(now);
  const from = addDays(now, -weeks * 7);
  const dates = scheduleDates({ ...schedule, paused: false }, from, weeks * 7).filter(
    (date) => date <= today,
  );
  if (dates.length < 3) return null;
  const count = dates.filter((date) => skipped.has(date)).length;
  if (count < 2 || count / dates.length < 0.4) return null;
  return { skipped: count, total: dates.length };
}

/** The next occurrence of a weekly habit, used by the Home card. */
export function nextScheduleDate(schedule: ClassSchedule, now: Date = new Date()): string | null {
  return scheduleDates(schedule, now, 21)[0] ?? null;
}
