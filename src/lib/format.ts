import { localeFor, t } from './i18n.ts';

export const pad = (n: number) => String(Math.max(0, Math.floor(n))).padStart(2, '0');

export function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  return `${pad(s / 60)}:${pad(s % 60)}`;
}

export function clockMs(ms: number): string {
  return clock(ms / 1000);
}

export function minutesLabel(seconds: number): string {
  return minutes(Math.round(seconds / 60));
}

/**
 * "45 min" with the unit translated, so a Persian screen never reads "45 min".
 * Latin digits are kept on purpose: the timer, the logs and the charts share
 * them, and mixing Persian numerals into a countdown hurts no one but the eye.
 */
export function minutes(count: number): string {
  return t('{count} min', { count: Math.max(0, Math.round(count)) });
}

export function sessionMinutes(seconds: number): number {
  return Math.round(seconds / 60);
}

export function dayKey(d: Date | string = new Date()): string {
  const date = typeof d === 'string' ? new Date(d) : d;
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Monday-based start of week, local time. */
export function startOfWeek(d: Date = new Date()): Date {
  const copy = new Date(d);
  copy.setHours(0, 0, 0, 0);
  const day = (copy.getDay() + 6) % 7;
  copy.setDate(copy.getDate() - day);
  return copy;
}

export function daysBetween(a: Date | string, b: Date | string): number {
  const da = new Date(a);
  const db = new Date(b);
  da.setHours(0, 0, 0, 0);
  db.setHours(0, 0, 0, 0);
  return Math.round((db.getTime() - da.getTime()) / 86400000);
}

export function addDays(d: Date, n: number): Date {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + n);
  return copy;
}

export function shortDate(d: string): string {
  return new Date(d).toLocaleDateString(localeFor(), { weekday: 'short', day: 'numeric', month: 'short' });
}

export function relativeDate(d: string): string {
  const diff = daysBetween(d, new Date());
  if (diff === 0) return t('Today');
  if (diff === 1) return t('Yesterday');
  if (diff < 7) return t('{count} days ago', { count: diff });
  return shortDate(d);
}

/** "Last seen 12 min ago" / "Last seen 14:32" / "Last seen 12 Nov" from a read timestamp. */
export function lastSeenLabel(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const diff = Date.now() - date.getTime();
  if (diff < 60_000) return t('Last seen just now');
  if (diff < 3_600_000) return t('Last seen {count} min ago', { count: Math.max(1, Math.round(diff / 60_000)) });
  const today = new Date();
  if (date.toDateString() === today.toDateString()) {
    return t('Last seen {date}', {
      date: date.toLocaleTimeString(localeFor(), { hour: '2-digit', minute: '2-digit' }),
    });
  }
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return t('Last seen yesterday');
  return t('Last seen {date}', {
    date: date.toLocaleDateString(localeFor(), { day: 'numeric', month: 'short' }),
  });
}

export function todayLabel(): string {
  return new Date().toLocaleDateString(localeFor(), { weekday: 'long', day: 'numeric', month: 'long' });
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export const LEVELS = [
  { min: 0, name: 'White collar' },
  { min: 120, name: 'Prospect' },
  { min: 350, name: 'Journeyman' },
  { min: 700, name: 'Contender' },
  { min: 1200, name: 'Title shot' },
  { min: 1900, name: 'Champion' },
  { min: 2800, name: 'Elite' },
  { min: 4000, name: 'Pound for pound' },
];

/**
 * XP for training time and work. A minute is worth more the longer you keep
 * going: the first hour pays 1.5 XP a minute, the second hour 3, and anything
 * past two hours 4.5, so a 90-minute class is worth far more than three quick
 * half-hours. Rounds add 5 each and logging a session adds 20.
 */
export function xpFor(minutes: number, rounds = 0, sessions = 1): number {
  const time = Math.max(0, Math.min(600, minutes));
  const firstHour = Math.min(time, 60) * 1.5;
  const secondHour = Math.min(Math.max(time - 60, 0), 60) * 3;
  const rest = Math.max(time - 120, 0) * 4.5;
  return Math.round(firstHour + secondHour + rest + Math.max(0, rounds) * 5 + sessions * 20);
}

export function levelFor(xp: number) {
  let index = 0;
  for (let i = 0; i < LEVELS.length; i += 1) if (xp >= LEVELS[i].min) index = i;
  const current = LEVELS[index];
  const next = LEVELS[index + 1];
  const span = next ? next.min - current.min : 1;
  const into = xp - current.min;
  return {
    index: index + 1,
    name: current.name,
    xp,
    next: next?.min ?? null,
    progress: next ? Math.min(1, into / span) : 1,
    toNext: next ? next.min - xp : 0,
  };
}
