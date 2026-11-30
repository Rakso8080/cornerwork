export const pad = (n: number) => String(Math.max(0, Math.floor(n))).padStart(2, '0');

export function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  return `${pad(s / 60)}:${pad(s % 60)}`;
}

export function clockMs(ms: number): string {
  return clock(ms / 1000);
}

export function minutesLabel(seconds: number): string {
  const m = Math.round(seconds / 60);
  return `${m} min`;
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
  return new Date(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

export function relativeDate(d: string): string {
  const diff = daysBetween(d, new Date());
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff < 7) return `${diff} days ago`;
  return shortDate(d);
}

/** "Last seen 12 min ago" / "Last seen 14:32" / "Last seen 12 Nov" from a read timestamp. */
export function lastSeenLabel(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const diff = Date.now() - date.getTime();
  if (diff < 60_000) return 'Last seen just now';
  if (diff < 3_600_000) return `Last seen ${Math.max(1, Math.round(diff / 60_000))} min ago`;
  const today = new Date();
  if (date.toDateString() === today.toDateString()) {
    return `Last seen ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  }
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Last seen yesterday';
  return `Last seen ${date.toLocaleDateString([], { day: 'numeric', month: 'short' })}`;
}

export function todayLabel(): string {
  return new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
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

export function xpFor(minutes: number, rounds: number, sessions: number): number {
  return Math.round(minutes * 1.5 + rounds * 4 + sessions * 20);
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
