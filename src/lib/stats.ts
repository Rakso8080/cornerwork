import type { AppState, SessionRecord, SessionType } from '../types';
import { addDays, dayKey, daysBetween, levelFor, sessionMinutes, startOfWeek, xpFor } from './format';

export interface WeekPoint {
  label: string;
  minutes: number;
  start: string;
}

export interface DayPoint {
  date: string;
  minutes: number;
  rounds: number;
}

export interface Stats {
  sessions: SessionRecord[];
  count: number;
  totalMinutes: number;
  totalRounds: number;
  streak: number;
  longestStreak: number;
  trainedToday: boolean;
  weekMinutes: number;
  weekSessions: number;
  weekRounds: number;
  weekDays: number;
  monthSessions: number;
  monthMinutes: number;
  xp: number;
  level: ReturnType<typeof levelFor>;
  bestWeekMinutes: number;
  prLongestMin: number;
  prRounds: number;
  byType: Record<SessionType, number>;
  weekly: WeekPoint[];
  last30: DayPoint[];
  programDaysDone: number;
  uniqueDays: string[];
}

const WEEK_LABEL = (d: Date) =>
  d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export function computeStats(state: AppState): Stats {
  const sessions = state.sessions;
  const minutesOf = (s: SessionRecord) => sessionMinutes(s.durationSec);

  const totalMinutes = sessions.reduce((n, s) => n + minutesOf(s), 0);
  const totalRounds = sessions.reduce((n, s) => n + (s.rounds || 0), 0);

  const dayMap = new Map<string, { minutes: number; rounds: number }>();
  for (const s of sessions) {
    const key = dayKey(s.startedAt);
    const prev = dayMap.get(key) ?? { minutes: 0, rounds: 0 };
    dayMap.set(key, { minutes: prev.minutes + minutesOf(s), rounds: prev.rounds + (s.rounds || 0) });
  }
  const uniqueDays = [...dayMap.keys()].sort();

  // Current streak: consecutive days ending today (or yesterday if today is untrained).
  let streak = 0;
  if (uniqueDays.length) {
    const today = new Date();
    const todayKey = dayKey(today);
    const yesterdayKey = dayKey(addDays(today, -1));
    const last = uniqueDays[uniqueDays.length - 1];
    let cursor: Date | null = null;
    if (last === todayKey) cursor = today;
    else if (last === yesterdayKey) cursor = addDays(today, -1);
    if (cursor) {
      let key = dayKey(cursor);
      let i = uniqueDays.length - 1;
      while (i >= 0 && uniqueDays[i] === key) {
        streak += 1;
        cursor = addDays(cursor, -1);
        key = dayKey(cursor);
        i -= 1;
      }
    }
  }

  let longestStreak = 0;
  let run = 0;
  let previous: string | null = null;
  for (const key of uniqueDays) {
    if (previous && daysBetween(previous, key) === 1) run += 1;
    else run = 1;
    longestStreak = Math.max(longestStreak, run);
    previous = key;
  }

  const weekStart = startOfWeek();
  const weekStartKey = dayKey(weekStart);
  const weekSessions = sessions.filter((s) => dayKey(s.startedAt) >= weekStartKey);
  const weekMinutes = weekSessions.reduce((n, s) => n + minutesOf(s), 0);
  const weekRounds = weekSessions.reduce((n, s) => n + (s.rounds || 0), 0);
  const weekDays = new Set(weekSessions.map((s) => dayKey(s.startedAt))).size;

  const monthAgo = addDays(new Date(), -29);
  const month = sessions.filter((s) => new Date(s.startedAt) >= monthAgo);
  const monthMinutes = month.reduce((n, s) => n + minutesOf(s), 0);

  const weekly: WeekPoint[] = [];
  for (let i = 7; i >= 0; i -= 1) {
    const start = addDays(weekStart, -7 * i);
    const end = addDays(start, 7);
    const minutes = sessions
      .filter((s) => {
        const d = new Date(s.startedAt);
        return d >= start && d < end;
      })
      .reduce((n, s) => n + minutesOf(s), 0);
    weekly.push({ label: WEEK_LABEL(start), minutes, start: dayKey(start) });
  }

  const last30: DayPoint[] = [];
  for (let i = 29; i >= 0; i -= 1) {
    const date = addDays(new Date(), -i);
    const entry = dayMap.get(dayKey(date));
    last30.push({ date: dayKey(date), minutes: entry?.minutes ?? 0, rounds: entry?.rounds ?? 0 });
  }

  const byType = {
    boxing: 0,
    shadowboxing: 0,
    combinations: 0,
    conditioning: 0,
    strength: 0,
    recovery: 0,
  } as Record<SessionType, number>;
  for (const s of sessions) byType[s.type] = (byType[s.type] ?? 0) + 1;

  const xp = xpFor(totalMinutes, totalRounds, sessions.length);
  const bestWeekMinutes = Math.max(0, ...weekly.map((w) => w.minutes));
  const prLongestMin = sessions.reduce((n, s) => Math.max(n, minutesOf(s)), 0);
  const prRounds = sessions.reduce((n, s) => Math.max(n, s.rounds || 0), 0);
  const programDaysDone = new Set(
    sessions.filter((s) => s.programId && s.programDay).map((s) => `${s.programId}:${s.programDay}`),
  ).size;

  return {
    sessions,
    count: sessions.length,
    totalMinutes,
    totalRounds,
    streak,
    longestStreak,
    trainedToday: uniqueDays[uniqueDays.length - 1] === dayKey(),
    weekMinutes,
    weekSessions: weekSessions.length,
    weekRounds,
    weekDays,
    monthSessions: month.length,
    monthMinutes,
    xp,
    level: levelFor(xp),
    bestWeekMinutes,
    prLongestMin,
    prRounds,
    byType,
    weekly,
    last30,
    programDaysDone,
    uniqueDays,
  };
}

export interface Achievement {
  id: string;
  name: string;
  description: string;
  tier: 'Bronze' | 'Silver' | 'Gold';
  earned: (s: Stats) => boolean;
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-bell', name: 'First bell', description: 'Complete your first session', tier: 'Bronze', earned: (s) => s.count >= 1 },
  { id: 'three-lines', name: 'Three lines', description: 'Train on 3 days in one week', tier: 'Bronze', earned: (s) => s.weekDays >= 3 },
  { id: 'ten-rounds', name: 'Ten rounds', description: 'Complete 10 boxing rounds', tier: 'Bronze', earned: (s) => s.totalRounds >= 10 },
  {
    id: 'week-streak',
    name: 'Seven straight',
    description: 'Reach a 7-day training streak',
    tier: 'Silver',
    earned: (s) => s.streak >= 7 || s.longestStreak >= 7,
  },
  {
    id: 'engine',
    name: 'Engine room',
    description: 'Complete 10 conditioning sessions',
    tier: 'Silver',
    earned: (s) => s.byType.conditioning >= 10,
  },
  {
    id: 'iron',
    name: 'Iron work',
    description: 'Complete 10 strength sessions',
    tier: 'Silver',
    earned: (s) => s.byType.strength >= 10,
  },
  {
    id: 'combo-artist',
    name: 'Combination artist',
    description: 'Complete 5 combination sessions',
    tier: 'Silver',
    earned: (s) => s.byType.combinations >= 5,
  },
  {
    id: 'hundred-rounds',
    name: 'Hundred rounds',
    description: 'Complete 100 boxing rounds',
    tier: 'Silver',
    earned: (s) => s.totalRounds >= 100,
  },
  {
    id: 'long-session',
    name: 'Full hour',
    description: 'Train for 60 minutes in a single day this month',
    tier: 'Silver',
    earned: (s) => s.last30.some((d) => d.minutes >= 60),
  },
  {
    id: 'camp-regular',
    name: 'Camp regular',
    description: 'Complete 30 sessions',
    tier: 'Gold',
    earned: (s) => s.count >= 30,
  },
  {
    id: 'month-streak',
    name: 'Thirty straight',
    description: 'Reach a 30-day training streak',
    tier: 'Gold',
    earned: (s) => s.streak >= 30 || s.longestStreak >= 30,
  },
  {
    id: 'century',
    name: 'Century',
    description: 'Complete 100 sessions',
    tier: 'Gold',
    earned: (s) => s.count >= 100,
  },
  {
    id: 'graduate',
    name: 'Camp graduate',
    description: 'Complete 20 program days',
    tier: 'Gold',
    earned: (s) => s.programDaysDone >= 20,
  },
];

export function earnedAchievements(stats: Stats): Achievement[] {
  return ACHIEVEMENTS.filter((a) => a.earned(stats));
}
