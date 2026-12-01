import type { ClassKind } from '../types.ts';

export interface ParsedScheduleDraft {
  title: string;
  type: ClassKind;
  weekdays: number[];
  start?: string;
  duration?: number;
  location?: string;
  /** Last date the habit repeats, from an imported calendar series. */
  endsOn?: string;
}

const DAY_ALIASES: Record<string, number> = {
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  weds: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
  sun: 7,
  sunday: 7,
};

function daysIn(line: string): number[] {
  const found = new Set<number>();
  for (const token of line.toLowerCase().match(/[a-z]+/g) ?? []) {
    const day = DAY_ALIASES[token];
    if (day) found.add(day);
  }
  return [...found].sort((a, b) => a - b);
}

function timeIn(line: string): string | null {
  const match = line.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\b/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  const suffix = match[3]?.toLowerCase();
  if (!suffix && hour > 23) return null;
  if (suffix === 'pm' && hour < 12) hour += 12;
  if (suffix === 'am' && hour === 12) hour = 0;
  if (hour > 23 || minutes > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function kindOf(title: string): ClassKind {
  return /gym|lift|strength|weights|crossfit|conditioning/i.test(title) ? 'gym' : 'class';
}

/** Shared with the .ics importer so both imports label a session the same way. */
export function scheduleKindForTitle(title: string): ClassKind {
  return kindOf(title);
}

function cleanTitle(line: string): string {
  return line
    .replace(/\b\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)?\b/gi, ' ')
    .replace(/\b\d{1,3}\s*(?:min|minutes)\b/gi, ' ')
    .replace(/^[\s|·•\-–—]+|[\s|·•\-–—]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function splitPlace(line: string): { title: string; location?: string } {
  const match = line.match(/^(.*?)(?:\s+[-–—|@]\s+|\s+at\s+)(.+)$/i);
  if (!match) return { title: line.trim() };
  const title = match[1].trim();
  const location = match[2].trim();
  if (!title || !location || /^\d/.test(location)) return { title: line.trim() };
  return { title, location };
}

export interface TimetableReport {
  drafts: ParsedScheduleDraft[];
  /** Lines that could not become a habit, so the import can say what it ignored. */
  skipped: string[];
}

/**
 * Reads a pasted weekly timetable, e.g.
 *
 *   Monday & Wednesday
 *   18:00 Boxing class - The Ring
 *   19:30 Strength 60 min
 *
 * Each line with a time becomes one weekly habit. Lines without a time are
 * treated as day headings for the lines below them. Lines that fit neither
 * shape are returned as skipped instead of disappearing silently.
 */
export function parseTimetableReport(text: string): TimetableReport {
  const drafts: ParsedScheduleDraft[] = [];
  const skipped: string[] = [];
  let currentDays: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const time = timeIn(line);
    const lineDays = daysIn(line);
    if (!time) {
      if (lineDays.length) currentDays = lineDays;
      else skipped.push(line);
      continue;
    }
    const days = lineDays.length && !currentDays.length ? lineDays : currentDays.length ? currentDays : lineDays;
    if (!days.length) {
      skipped.push(line);
      continue;
    }
    const durationMatch = line.match(/\b(\d{1,3})\s*(?:min|minutes)\b/i);
    const duration = durationMatch ? Math.max(5, Math.min(300, Number(durationMatch[1]))) : 60;
    const { title, location } = splitPlace(line);
    const cleaned = cleanTitle(title);
    if (!cleaned) {
      skipped.push(line);
      continue;
    }
    const place = location
      ?.replace(/\b\d{1,3}\s*(?:min|minutes)\b/gi, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
    drafts.push({
      title: cleaned.slice(0, 80),
      type: kindOf(cleaned),
      weekdays: days,
      start: time,
      duration,
      location: place ? place.slice(0, 120) : undefined,
    });
  }
  const seen = new Set<string>();
  return {
    drafts: drafts.filter((draft) => {
      const key = `${draft.title.toLowerCase()}|${draft.weekdays.join(',')}|${draft.start}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }),
    skipped,
  };
}

export function parseTimetable(text: string): ParsedScheduleDraft[] {
  return parseTimetableReport(text).drafts;
}
