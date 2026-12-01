import { dayKey, pad } from './format.ts';
import { scheduleKindForTitle, type ParsedScheduleDraft } from './timetable.ts';

interface CalendarEvent {
  id: string;
  title: string;
  startsAt: string;
  location?: string;
  durationMin?: number;
  description?: string;
  reminderMin?: number;
}

function stamp(date: Date) {
  return `${date.toISOString().replace(/[-:]/g, '').split('.')[0]}Z`;
}

function escapeText(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

const ICS_WEEKDAYS: Record<string, number> = { MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6, SU: 7 };

export interface IcsImportReport {
  drafts: ParsedScheduleDraft[];
  /** Events that could not become a weekly habit, so the import can say so. */
  skipped: string[];
}

function unescapeIcs(value: string): string {
  return value.replace(/\\([\\;,nN])/g, (_, ch: string) => (ch === 'n' || ch === 'N' ? '\n' : ch)).trim();
}

function propertyOf(line: string): { key: string; value: string } {
  const colon = line.indexOf(':');
  if (colon === -1) return { key: line.toUpperCase(), value: '' };
  return { key: line.slice(0, colon).split(';')[0].toUpperCase(), value: line.slice(colon + 1) };
}

function startOfIcs(value: string): { date?: string; time?: string } {
  const match = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?(Z)?$/);
  if (!match) return {};
  const [, year, month, day, hour, minute, , utc] = match;
  if (hour === undefined) return { date: `${year}-${month}-${day}` };
  if (!utc) return { date: `${year}-${month}-${day}`, time: `${hour}:${minute}` };
  // A UTC timestamp is converted to the phone's own wall clock, like the rest of the app.
  const date = new Date(
    Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute)),
  );
  return { date: dayKey(date), time: `${pad(date.getHours())}:${pad(date.getMinutes())}` };
}

function minutesOfIcs(value?: string): number | null {
  const match = value?.match(/T(\d{2})(\d{2})/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function durationOfIcs(record: Record<string, string>): number {
  const start = minutesOfIcs(record.DTSTART);
  const end = minutesOfIcs(record.DTEND);
  if (start !== null && end !== null && end > start) return Math.max(5, Math.min(300, end - start));
  const span = record.DURATION?.match(/PT(?:(\d+)H)?(?:(\d+)M)?/i);
  if (span) {
    const minutes = Number(span[1] ?? 0) * 60 + Number(span[2] ?? 0);
    if (minutes > 0) return Math.max(5, Math.min(300, minutes));
  }
  return 60;
}

function weekdaysOfIcs(record: Record<string, string>): number[] {
  const rule = record.RRULE ?? '';
  if (/FREQ=DAILY/i.test(rule)) return [1, 2, 3, 4, 5, 6, 7];
  const byday = rule.match(/BYDAY=([^;]+)/i)?.[1];
  if (byday) {
    const days = new Set<number>();
    for (const token of byday.split(',')) {
      const day = ICS_WEEKDAYS[token.trim().slice(-2).toUpperCase()];
      if (day) days.add(day);
    }
    if (days.size) return [...days].sort((a, b) => a - b);
  }
  // A one-off event still repeats on its own weekday, which is what a weekly habit means.
  const date = startOfIcs(record.DTSTART ?? '').date;
  if (!date) return [];
  const parsed = new Date(`${date}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return [];
  return [((parsed.getDay() + 6) % 7) + 1];
}

function endsOnOfIcs(record: Record<string, string>): string | undefined {
  const until = record.RRULE?.match(/UNTIL=(\d{8})/)?.[1];
  if (!until) return undefined;
  return `${until.slice(0, 4)}-${until.slice(4, 6)}-${until.slice(6, 8)}`;
}

/**
 * Reads a pasted .ics calendar export into weekly habits. Every VEVENT becomes
 * one habit on the weekday of its DTSTART (or its RRULE BYDAY days), with the
 * time, duration, place and end date kept. Used when the import box holds a
 * calendar file instead of a plain timetable.
 */
export function parseIcsSchedules(text: string): IcsImportReport {
  const drafts: ParsedScheduleDraft[] = [];
  const skipped: string[] = [];
  let record: Record<string, string> | null = null;

  const finishEvent = () => {
    if (!record) return;
    const summary = unescapeIcs(record.SUMMARY ?? '').replace(/\s+/g, ' ');
    if (!summary) {
      skipped.push(record.DTSTART ? 'Untitled event' : 'Empty event');
      record = null;
      return;
    }
    const start = startOfIcs(record.DTSTART ?? '');
    const weekdays = weekdaysOfIcs(record);
    if (!start.date || !weekdays.length) {
      skipped.push(summary);
      record = null;
      return;
    }
    const location = record.LOCATION
      ? unescapeIcs(record.LOCATION).replace(/\s+/g, ' ').slice(0, 120)
      : undefined;
    drafts.push({
      title: summary.slice(0, 80),
      type: scheduleKindForTitle(summary),
      weekdays,
      start: start.time,
      duration: durationOfIcs(record),
      location: location || undefined,
      endsOn: endsOnOfIcs(record),
    });
    record = null;
  };

  // Long lines in a .ics file are folded with a leading space; glue them back first.
  for (const raw of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (/^BEGIN:VEVENT$/i.test(line)) {
      record = {};
      continue;
    }
    if (/^END:VEVENT$/i.test(line)) {
      finishEvent();
      continue;
    }
    if (!record) continue;
    const { key, value } = propertyOf(line);
    if (!(key in record)) record[key] = value;
  }
  finishEvent();

  const seen = new Set<string>();
  return {
    drafts: drafts.filter((draft) => {
      const key = `${draft.title.toLowerCase()}|${draft.weekdays.join(',')}|${draft.start ?? ''}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }),
    skipped,
  };
}

/** True when pasted text is a calendar file rather than a plain timetable. */
export function looksLikeIcs(text: string): boolean {
  return /BEGIN:VCALENDAR/i.test(text);
}

/**
 * Downloads a single-session .ics file, so the plan survives outside the app.
 * Passing `reminderMin` adds a real calendar alarm, which is what wakes the
 * phone when CORNERWORK is closed.
 */
export function downloadEventIcs(event: CalendarEvent) {
  const start = new Date(event.startsAt);
  if (Number.isNaN(start.getTime())) return;
  const minutes = Math.max(5, Math.min(300, Math.round(event.durationMin ?? 90)));
  const end = new Date(start.getTime() + minutes * 60 * 1000);
  const description = event.description ?? 'Private session from CORNERWORK.';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CORNERWORK//Crew session//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.id}@cornerwork`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${escapeText(event.title)}`,
    event.location ? `LOCATION:${escapeText(event.location)}` : '',
    `DESCRIPTION:${escapeText(description)}`,
    event.reminderMin
      ? [
          'BEGIN:VALARM',
          'ACTION:DISPLAY',
          `TRIGGER:-PT${Math.max(0, Math.round(event.reminderMin))}M`,
          `DESCRIPTION:${escapeText(event.title)}`,
          'END:VALARM',
        ].join('\r\n')
      : '',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${event.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'crew-session'}.ics`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
