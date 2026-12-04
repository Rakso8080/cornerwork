import { localeFor } from './i18n.ts';
import type { AppState, LoggedSet, SessionRecord, SessionType } from '../types.ts';
import { exerciseById, type StrengthCategory } from '../data/strength.ts';
import { addDays, dayKey, daysBetween, levelFor, sessionMinutes, startOfWeek, xpFor } from './format.ts';
import { isClassEvent } from './classes.ts';
import { sessionKcal } from './calories.ts';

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

export interface MonthPoint {
  key: string;
  label: string;
  sessions: number;
  minutes: number;
  rounds: number;
  days: number;
  /** Rough estimate; see lib/calories.ts. */
  kcal: number;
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
  /** Calendar months, oldest first, the current month last. */
  monthly: MonthPoint[];
  thisMonth: MonthPoint;
  lastMonth: MonthPoint;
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
  /** Classes and gym sessions checked in from the calendar. */
  classesAttended: number;
  gymSessions: number;
  /** Consecutive weeks with at least one attended class. */
  classStreakWeeks: number;
  /** Sparring sessions, rounds and distinct partners logged. */
  sparringSessions: number;
  sparringRounds: number;
  sparringPartners: number;
}

const MONTH_LABEL = (d: Date) => d.toLocaleDateString(localeFor(), { month: 'short' });

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

const WEEK_LABEL = (d: Date) =>
  d.toLocaleDateString(localeFor(), { day: 'numeric', month: 'short' });

/**
 * Days the current week plan marks as rest, from the day the plan was made.
 * A generated plan deliberately includes rest days; treating them as missed
 * sessions punishes the athlete for following the plan.
 */
export function plannedRestDays(state: Pick<AppState, 'weekPlan'>): Set<string> {
  const rest = new Set<string>();
  const plan = state.weekPlan;
  if (!plan || !Array.isArray(plan.schedule)) return rest;
  const restWeekdays = new Set(
    plan.schedule.filter((day) => day.type === 'rest').map((day) => day.weekday),
  );
  if (!restWeekdays.size) return rest;
  const created = new Date(plan.createdAt);
  if (Number.isNaN(created.getTime())) return rest;
  const start = new Date(created);
  start.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let day = start; day <= today; day = addDays(day, 1)) {
    if (restWeekdays.has((day.getDay() + 6) % 7)) rest.add(dayKey(day));
  }
  return rest;
}

export interface WeekDot {
  date: string;
  trained: boolean;
  today: boolean;
}

/** Monday-first strip of the current week, for a one-glance consistency row. */
export function weekDots(sessions: SessionRecord[], weekStartDate: Date = startOfWeek()): WeekDot[] {
  const trained = new Set(sessions.map((session) => dayKey(session.startedAt)));
  const today = dayKey();
  return Array.from({ length: 7 }, (_, index) => {
    const date = dayKey(addDays(weekStartDate, index));
    return { date, trained: trained.has(date), today: date === today };
  });
}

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

  // A planned rest day keeps the streak alive without adding to it, so following
  // the week plan never looks like a missed session. Today may be empty (not
  // trained yet) or a rest day; both look back one day for the run.
  const restDays = plannedRestDays(state);
  const trained = new Set(uniqueDays);
  const isTrained = (key: string) => trained.has(key);
  const isRest = (key: string) => restDays.has(key);

  let streak = 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  let cursor = today;
  if (!isTrained(dayKey(cursor)) && !isRest(dayKey(cursor))) cursor = addDays(cursor, -1);
  while (isTrained(dayKey(cursor)) || isRest(dayKey(cursor))) {
    if (isTrained(dayKey(cursor))) streak += 1;
    cursor = addDays(cursor, -1);
  }

  // Rest days join two training weeks for the record too, but only training
  // days are counted, so a rest week cannot inflate the number.
  let longestStreak = 0;
  const calendarDays = [...new Set([...uniqueDays, ...restDays])].sort();
  let run = 0;
  let previous: string | null = null;
  for (const key of calendarDays) {
    if (previous && daysBetween(previous, key) === 1) {
      if (isTrained(key)) run += 1;
    } else {
      run = isTrained(key) ? 1 : 0;
    }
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

  const monthBuckets = new Map<string, { sessions: number; minutes: number; rounds: number; days: Set<string>; kcal: number }>();
  for (const s of sessions) {
    const started = new Date(s.startedAt);
    const key = monthKey(started);
    const bucket = monthBuckets.get(key) ?? { sessions: 0, minutes: 0, rounds: 0, days: new Set<string>(), kcal: 0 };
    bucket.sessions += 1;
    bucket.minutes += minutesOf(s);
    bucket.rounds += s.rounds || 0;
    bucket.days.add(dayKey(started));
    bucket.kcal += sessionKcal(s);
    monthBuckets.set(key, bucket);
  }

  const monthly: MonthPoint[] = [];
  const monthCursor = new Date();
  monthCursor.setDate(1);
  monthCursor.setHours(0, 0, 0, 0);
  monthCursor.setMonth(monthCursor.getMonth() - 5);
  for (let i = 0; i < 6; i += 1) {
    const key = monthKey(monthCursor);
    const bucket = monthBuckets.get(key);
    monthly.push({
      key,
      label: MONTH_LABEL(monthCursor),
      sessions: bucket?.sessions ?? 0,
      minutes: bucket?.minutes ?? 0,
      rounds: bucket?.rounds ?? 0,
      days: bucket?.days.size ?? 0,
      kcal: bucket?.kcal ?? 0,
    });
    monthCursor.setMonth(monthCursor.getMonth() + 1);
  }
  const thisMonth = monthly[monthly.length - 1];
  const lastMonth = monthly[monthly.length - 2];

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
    sparring: 0,
  } as Record<SessionType, number>;
  for (const s of sessions) byType[s.type] = (byType[s.type] ?? 0) + 1;

  const sparringSessions = sessions.filter((session) => session.type === 'sparring');
  const sparringRounds = sparringSessions.reduce((total, session) => total + (session.rounds || 0), 0);
  const sparringPartners = new Set(
    sparringSessions.map((session) => session.partner?.trim()).filter((name): name is string => Boolean(name)),
  ).size;

  const attendedClasses = (state.calendar ?? []).filter((event) => isClassEvent(event) && event.attendedAt);
  const classWeeks = new Set(
    attendedClasses.map((event) => dayKey(startOfWeek(new Date(`${event.date}T12:00:00`)))),
  );
  let classCursor = startOfWeek();
  if (!classWeeks.has(dayKey(classCursor))) classCursor = addDays(classCursor, -7);
  let classStreakWeeks = 0;
  while (classWeeks.has(dayKey(classCursor))) {
    classStreakWeeks += 1;
    classCursor = addDays(classCursor, -7);
  }

  // Sum per session so a long, hard session keeps its higher per-minute rate;
  // totalling the minutes first would flatten the duration curve in xpFor.
  const xp = sessions.reduce((total, session) => total + xpFor(minutesOf(session), session.rounds || 0, 1), 0);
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
    monthly,
    thisMonth,
    lastMonth,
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
    classesAttended: attendedClasses.length,
    gymSessions: attendedClasses.filter((event) => event.type === 'gym').length,
    classStreakWeeks,
    sparringSessions: sparringSessions.length,
    sparringRounds,
    sparringPartners,
  };
}

export interface LoggedSetEntry {
  session: SessionRecord;
  set: LoggedSet;
}

/** Every logged set, newest session first. Skipped sets are kept; callers decide. */
export function allLoggedSets(sessions: SessionRecord[]): LoggedSetEntry[] {
  return [...sessions]
    .filter((session) => Array.isArray(session.sets) && session.sets.length > 0)
    .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())
    .flatMap((session) => (session.sets ?? []).map((set) => ({ session, set })));
}

/** The most recent sets logged for one movement, newest session first. */
export function exerciseHistory(
  sessions: SessionRecord[],
  exerciseId: string,
  limit = 20,
): LoggedSetEntry[] {
  return allLoggedSets(sessions)
    .filter((entry) => entry.set.exerciseId === exerciseId)
    .slice(0, limit);
}

/** The last session that logged this movement, with just those sets. */
export function lastExerciseSession(
  sessions: SessionRecord[],
  exerciseId: string,
): { session: SessionRecord; sets: LoggedSet[] } | null {
  const session = [...sessions]
    .filter((item) => item.sets?.some((set) => set.exerciseId === exerciseId))
    .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())[0];
  if (!session) return null;
  return { session, sets: (session.sets ?? []).filter((set) => set.exerciseId === exerciseId) };
}

/** Heaviest logged set for a movement; reps break a tie. Bodyweight defaults to most reps. */
export function bestSet(sessions: SessionRecord[], exerciseId: string): LoggedSetEntry | null {
  const entries = exerciseHistory(sessions, exerciseId, 1000).filter((entry) => !entry.set.skipped);
  if (!entries.length) return null;
  return entries.reduce((best, entry) => {
    const bestWeight = best.set.weight ?? 0;
    const weight = entry.set.weight ?? 0;
    if (weight !== bestWeight) return weight > bestWeight ? entry : best;
    const bestWork = best.set.reps ?? best.set.seconds ?? 0;
    const work = entry.set.reps ?? entry.set.seconds ?? 0;
    return work > bestWork ? entry : best;
  });
}

/**
 * Epley estimate of a one-rep max from a single set, rounded to the nearest 0.5.
 * Bodyweight and timed sets carry no load to estimate from, so they return null.
 */
export function estimatedMax(set: LoggedSet): number | null {
  if (set.skipped || !set.weight || !set.reps) return null;
  return Math.round(set.weight * (1 + set.reps / 30) * 2) / 2;
}

export interface EstimatedMaxEntry {
  exerciseId: string;
  name: string;
  value: number;
  unit: 'kg' | 'lb';
  set: LoggedSet;
  at: string;
}

/**
 * Best estimated one-rep max for a movement. Only sets in the unit of the most
 * recent weighted set are compared, so kg and lb are never ranked against each
 * other.
 */
export function bestEstimatedMax(sessions: SessionRecord[], exerciseId: string): EstimatedMaxEntry | null {
  const entries = exerciseHistory(sessions, exerciseId, 1000).filter((entry) => estimatedMax(entry.set) !== null);
  if (!entries.length) return null;
  const unit = entries[0].set.unit;
  let best: EstimatedMaxEntry | null = null;
  for (const { session, set } of entries) {
    if (set.unit !== unit) continue;
    const value = estimatedMax(set);
    if (value === null) continue;
    if (!best || value > best.value) {
      best = { exerciseId, name: set.name, value, unit, set, at: session.startedAt };
    }
  }
  return best;
}

export interface NewPr {
  exerciseId: string;
  name: string;
  value: number;
  unit: 'kg' | 'lb';
}

/**
 * Movements where the session that was just logged has a higher estimated max
 * than every earlier session. A first-ever log is not counted: there is no
 * earlier mark to beat.
 */
export function newPrExercises(
  before: SessionRecord[],
  after: SessionRecord[],
  sessionId: string,
): NewPr[] {
  const session = after.find((item) => item.id === sessionId);
  if (!session?.sets?.length) return [];
  const exerciseIds = [
    ...new Set(session.sets.map((set) => set.exerciseId).filter((id): id is string => Boolean(id))),
  ];
  const prs: NewPr[] = [];
  for (const exerciseId of exerciseIds) {
    const previous = bestEstimatedMax(before, exerciseId);
    if (!previous) continue;
    const current = bestEstimatedMax(after, exerciseId);
    if (!current || current.unit !== previous.unit) continue;
    if (current.value > previous.value) {
      prs.push({ exerciseId, name: current.name, value: current.value, unit: current.unit });
    }
  }
  return prs;
}

/** Weight × reps of every weighted set since a date, split by unit so kg and lb are never mixed. */
export function strengthVolume(sessions: SessionRecord[], since: Date | string): { kg: number; lb: number } {
  const from = new Date(since).getTime();
  const volume = { kg: 0, lb: 0 };
  for (const { session, set } of allLoggedSets(sessions)) {
    if (set.skipped || !set.weight || !set.reps) continue;
    if (new Date(session.startedAt).getTime() < from) continue;
    volume[set.unit] += set.weight * set.reps;
  }
  return volume;
}

export interface WeeklyCategorySets {
  category: StrengthCategory | 'Other';
  sets: number;
}

/** Non-skipped sets since a week start, counted per muscle group. */
export function weeklySetsByCategory(
  sessions: SessionRecord[],
  weekStart: Date | string,
): WeeklyCategorySets[] {
  const from = new Date(weekStart).getTime();
  const counts = new Map<StrengthCategory | 'Other', number>();
  for (const { session, set } of allLoggedSets(sessions)) {
    if (set.skipped) continue;
    if (new Date(session.startedAt).getTime() < from) continue;
    const category: StrengthCategory | 'Other' =
      (set.exerciseId ? exerciseById(set.exerciseId)?.category : undefined) ?? 'Other';
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([category, sets]) => ({ category, sets }))
    .sort((a, b) => b.sets - a.sets || a.category.localeCompare(b.category));
}

export interface BestLift {
  exerciseId: string;
  name: string;
  set: LoggedSet;
  at: string;
}

/** The heaviest set per trained movement, most recently trained first. */
export function bestLifts(sessions: SessionRecord[], limit = 4): BestLift[] {
  const names = new Map<string, string>();
  for (const { set } of allLoggedSets(sessions)) {
    if (set.exerciseId && !set.skipped && !names.has(set.exerciseId)) names.set(set.exerciseId, set.name);
  }
  const lifts: BestLift[] = [];
  for (const [exerciseId, name] of names) {
    const best = bestSet(sessions, exerciseId);
    if (best) lifts.push({ exerciseId, name, set: best.set, at: best.session.startedAt });
  }
  return lifts.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, limit);
}

export interface ExercisePoint {
  sessionId: string;
  at: string;
  volume: number;
  totalReps: number;
  unit: 'kg' | 'lb';
  bestWeight: number;
  bestReps?: number;
  sets: number;
}

/** One point per session that logged this movement, newest first. */
export function exerciseProgress(
  sessions: SessionRecord[],
  exerciseId: string,
  limit = 8,
): ExercisePoint[] {
  const groups = new Map<string, { at: string; sets: LoggedSet[] }>();
  for (const { session, set } of allLoggedSets(sessions)) {
    if (set.exerciseId !== exerciseId || set.skipped) continue;
    const group = groups.get(session.id) ?? { at: session.startedAt, sets: [] };
    group.sets.push(set);
    groups.set(session.id, group);
  }
  const points = [...groups.entries()].map(([sessionId, group]) => {
    const reference = group.sets.reduce((a, b) => {
      const aWeight = a.weight ?? 0;
      const bWeight = b.weight ?? 0;
      if (bWeight !== aWeight) return bWeight > aWeight ? b : a;
      return (b.reps ?? 0) > (a.reps ?? 0) ? b : a;
    });
    const unit = reference.unit;
    const weighted = group.sets.filter((set) => set.unit === unit && set.weight && set.reps);
    return {
      sessionId,
      at: group.at,
      unit,
      volume: weighted.reduce((n, set) => n + (set.weight ?? 0) * (set.reps ?? 0), 0),
      totalReps: group.sets.reduce((n, set) => n + (set.reps ?? 0), 0),
      bestWeight: reference.weight ?? 0,
      bestReps: reference.reps,
      sets: group.sets.length,
    };
  });
  return points
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .slice(0, limit);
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
    id: 'first-class',
    name: 'First class',
    description: 'Attend your first class or gym session',
    tier: 'Bronze',
    earned: (s) => s.classesAttended >= 1,
  },
  {
    id: 'class-month',
    name: 'Class month',
    description: 'Attend a class four weeks in a row',
    tier: 'Silver',
    earned: (s) => s.classStreakWeeks >= 4,
  },
  {
    id: 'class-regular',
    name: 'Class regular',
    description: 'Attend 12 classes or gym sessions',
    tier: 'Silver',
    earned: (s) => s.classesAttended >= 12,
  },
  {
    id: 'gym-rat',
    name: 'Gym local',
    description: 'Check in to 12 gym sessions',
    tier: 'Silver',
    earned: (s) => s.gymSessions >= 12,
  },
  {
    id: 'class-devoted',
    name: 'Part of the furniture',
    description: 'Attend 40 classes or gym sessions',
    tier: 'Gold',
    earned: (s) => s.classesAttended >= 40,
  },
  {
    id: 'combo-artist',
    name: 'Combination artist',
    description: 'Complete 5 combination sessions',
    tier: 'Silver',
    earned: (s) => s.byType.combinations >= 5,
  },
  {
    id: 'first-sparring',
    name: 'Under the lights',
    description: 'Log your first sparring session',
    tier: 'Bronze',
    earned: (s) => s.byType.sparring >= 1,
  },
  {
    id: 'sparring-ten',
    name: 'Ten live rounds',
    description: 'Log 10 sparring rounds',
    tier: 'Silver',
    earned: (s) => s.sparringRounds >= 10,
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
